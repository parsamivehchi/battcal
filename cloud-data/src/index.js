// BattCal D1 data API. Bound to prsa-data as DATA_DB. Every route requires
// Authorization: Bearer <BATTCAL_API_TOKEN>. The Mac pusher writes; the hosted
// dashboard (via cloud/ Next routes) reads and enqueues commands.
import { bearerMatches } from './auth.js';
import { toD1Time, utcNowD1 } from './time.js';

const DOC_TABLES = {
  status: 'battcal_status',
  cycles: 'battcal_cycles',
  log: 'battcal_log',
  evidence: 'battcal_evidence',
};

const TELEMETRY_COLS = [
  'ts', 'state', 'pct', 'charging', 'raw_current_mah', 'raw_max_mah',
  'voltage_mv', 'amperage_ma', 'battery_w', 'adapter_w', 'temp_c',
];

const MAX_BODY = 2_000_000;
const MAX_TELEMETRY_ROWS = 500;
const MAX_TELEMETRY_READ = 3000;
const BATCH = 50;

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });

function parsePayload(raw) {
  if (raw == null) return null;
  if (typeof raw === 'object') return raw;
  if (typeof raw !== 'string') return raw;
  try { return JSON.parse(raw); } catch { return raw; }
}

function numOrNull(v) {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

async function readJson(request) {
  const len = Number(request.headers.get('content-length') || 0);
  if (len > MAX_BODY) throw Object.assign(new Error('body too large'), { status: 413 });
  const text = await request.text();
  if (text.length > MAX_BODY) throw Object.assign(new Error('body too large'), { status: 413 });
  if (!text) return null;
  try { return JSON.parse(text); } catch {
    throw Object.assign(new Error('invalid json'), { status: 400 });
  }
}

async function getDoc(db, table) {
  const row = await db.prepare(`SELECT payload, updated_at FROM ${table} WHERE id = 1`).first();
  if (!row) return null;
  return { payload: parsePayload(row.payload), updatedAt: row.updated_at ?? null };
}

async function putDoc(db, table, body) {
  if (body == null || typeof body !== 'object' || Array.isArray(body)) {
    throw Object.assign(new Error('expected { payload }'), { status: 400 });
  }
  if (!('payload' in body)) throw Object.assign(new Error('missing payload'), { status: 400 });
  const updated = toD1Time(body.updated_at) || utcNowD1();
  const payload = typeof body.payload === 'string' ? body.payload : JSON.stringify(body.payload);
  await db.prepare(
    `INSERT INTO ${table} (id, payload, updated_at) VALUES (1, ?, ?)
     ON CONFLICT(id) DO UPDATE SET payload = excluded.payload, updated_at = excluded.updated_at`,
  ).bind(payload, updated).run();
  return { ok: true, updatedAt: updated };
}

async function getTelemetry(db, url) {
  const hoursRaw = url.searchParams.get('hours');
  const hours = hoursRaw == null || hoursRaw === ''
    ? 0
    : Math.min(Math.max(Number(hoursRaw) || 0, 0), 2160);
  let stmt;
  if (hours > 0) {
    const cutoff = toD1Time(new Date(Date.now() - hours * 3600e3).toISOString());
    stmt = db.prepare(
      `SELECT ${TELEMETRY_COLS.join(', ')} FROM battcal_telemetry WHERE ts >= ? ORDER BY ts ASC LIMIT ?`,
    ).bind(cutoff, MAX_TELEMETRY_READ);
  } else {
    stmt = db.prepare(
      `SELECT ${TELEMETRY_COLS.join(', ')} FROM battcal_telemetry ORDER BY ts ASC LIMIT ?`,
    ).bind(MAX_TELEMETRY_READ);
  }
  const { results } = await stmt.all();
  return results ?? [];
}

async function putTelemetry(db, body) {
  const rows = Array.isArray(body) ? body : (body && Array.isArray(body.rows) ? body.rows : null);
  if (!rows) throw Object.assign(new Error('expected telemetry row array'), { status: 400 });
  if (rows.length > MAX_TELEMETRY_ROWS) {
    throw Object.assign(new Error(`at most ${MAX_TELEMETRY_ROWS} rows per request`), { status: 400 });
  }
  const sql = `INSERT INTO battcal_telemetry (${TELEMETRY_COLS.join(', ')})
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(ts) DO UPDATE SET
      state = excluded.state, pct = excluded.pct, charging = excluded.charging,
      raw_current_mah = excluded.raw_current_mah, raw_max_mah = excluded.raw_max_mah,
      voltage_mv = excluded.voltage_mv, amperage_ma = excluded.amperage_ma,
      battery_w = excluded.battery_w, adapter_w = excluded.adapter_w, temp_c = excluded.temp_c`;
  const stmts = [];
  for (const r of rows) {
    const ts = toD1Time(r?.ts);
    if (!ts) throw Object.assign(new Error('telemetry row missing ts'), { status: 400 });
    stmts.push(db.prepare(sql).bind(
      ts,
      r.state ?? null,
      numOrNull(r.pct),
      r.charging ?? null,
      numOrNull(r.raw_current_mah),
      numOrNull(r.raw_max_mah),
      numOrNull(r.voltage_mv),
      numOrNull(r.amperage_ma),
      numOrNull(r.battery_w),
      numOrNull(r.adapter_w),
      numOrNull(r.temp_c),
    ));
  }
  for (let i = 0; i < stmts.length; i += BATCH) {
    await db.batch(stmts.slice(i, i + BATCH));
  }
  return { ok: true, upserted: rows.length };
}

async function purgeTelemetry(db, url) {
  const before = toD1Time(url.searchParams.get('before'));
  if (!before) throw Object.assign(new Error('before is required'), { status: 400 });
  const result = await db.prepare('DELETE FROM battcal_telemetry WHERE ts < ?').bind(before).run();
  return { ok: true, deleted: result.meta?.changes ?? 0 };
}

function commandRow(row) {
  if (!row) return null;
  return {
    id: row.id,
    created_at: row.created_at,
    command: row.command,
    arg: row.arg ?? null,
    status: row.status,
    executed_at: row.executed_at ?? null,
    result: row.result ?? null,
  };
}

async function listCommands(db, url) {
  const status = url.searchParams.get('status');
  const order = (url.searchParams.get('order') || (status === 'pending' ? 'id.asc' : 'id.desc')).toLowerCase();
  const dir = order.endsWith('.asc') || order === 'asc' ? 'ASC' : 'DESC';
  const defLimit = status === 'pending' ? 5 : 10;
  const limit = Math.min(Math.max(Number(url.searchParams.get('limit')) || defLimit, 1), 50);
  let sql = 'SELECT id, created_at, command, arg, status, executed_at, result FROM battcal_commands';
  const binds = [];
  if (status) {
    sql += ' WHERE status = ?';
    binds.push(status);
  }
  sql += ` ORDER BY id ${dir} LIMIT ?`;
  binds.push(limit);
  const { results } = await db.prepare(sql).bind(...binds).all();
  return (results ?? []).map(commandRow);
}

async function insertCommand(db, body) {
  if (body == null || typeof body !== 'object') {
    throw Object.assign(new Error('invalid command'), { status: 400 });
  }
  const command = String(body.command ?? '');
  const arg = body.arg == null || body.arg === '' ? null : String(body.arg);
  if (!command) throw Object.assign(new Error('invalid command'), { status: 400 });
  const created = toD1Time(body.created_at) || utcNowD1();
  const row = await db.prepare(
    `INSERT INTO battcal_commands (created_at, command, arg, status)
     VALUES (?, ?, ?, 'pending')
     RETURNING id, created_at, command, arg, status`,
  ).bind(created, command, arg).first();
  return commandRow(row);
}

async function claimCommand(db, id, body) {
  if (!Number.isInteger(id) || id < 1) throw Object.assign(new Error('invalid id'), { status: 400 });
  if (body == null || typeof body !== 'object') {
    throw Object.assign(new Error('invalid patch'), { status: 400 });
  }
  const status = String(body.status ?? '');
  if (!['done', 'rejected', 'expired'].includes(status)) {
    throw Object.assign(new Error('status must be done, rejected, or expired'), { status: 400 });
  }
  const executed = toD1Time(body.executed_at) || utcNowD1();
  const result = body.result == null ? null : String(body.result);
  const row = await db.prepare(
    `UPDATE battcal_commands
     SET status = ?, executed_at = ?, result = ?
     WHERE id = ? AND status = 'pending'
     RETURNING id, created_at, command, arg, status, executed_at, result`,
  ).bind(status, executed, result, id).first();
  return row ? [commandRow(row)] : [];
}

async function route(request, env) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '') || '/';
  const method = request.method.toUpperCase();
  const db = env.DATA_DB;

  if (method === 'GET' && path === '/health') return json({ ok: true });

  const docMatch = path.match(/^\/v1\/docs\/(status|cycles|log|evidence)$/);
  if (docMatch) {
    const table = DOC_TABLES[docMatch[1]];
    if (method === 'GET') {
      const doc = await getDoc(db, table);
      if (!doc) return json({ error: 'no data yet' }, 404);
      return json(doc);
    }
    if (method === 'PUT') return json(await putDoc(db, table, await readJson(request)));
  }

  if (path === '/v1/telemetry') {
    if (method === 'GET') return json(await getTelemetry(db, url));
    if (method === 'PUT') return json(await putTelemetry(db, await readJson(request)));
    if (method === 'DELETE') return json(await purgeTelemetry(db, url));
  }

  if (path === '/v1/commands' && method === 'GET') return json(await listCommands(db, url));
  if (path === '/v1/commands' && method === 'POST') {
    return json(await insertCommand(db, await readJson(request)), 201);
  }
  const claim = path.match(/^\/v1\/commands\/(\d+)$/);
  if (claim && method === 'PATCH') {
    return json(await claimCommand(db, Number(claim[1]), await readJson(request)));
  }

  return json({ error: 'not found' }, 404);
}

export default {
  async fetch(request, env) {
    try {
      if (!env.BATTCAL_API_TOKEN) return json({ error: 'api token not configured' }, 503);
      if (!(await bearerMatches(request.headers.get('authorization'), env.BATTCAL_API_TOKEN))) {
        return json({ error: 'unauthorized' }, 401);
      }
      if (!env.DATA_DB) return json({ error: 'DATA_DB not bound' }, 503);
      return await route(request, env);
    } catch (e) {
      const status = Number(e?.status) || 500;
      const message = status === 500 ? 'internal error' : String(e?.message || e);
      if (status === 500) console.error(JSON.stringify({ err: String(e?.message || e) }));
      return json({ error: message }, status);
    }
  },
};
