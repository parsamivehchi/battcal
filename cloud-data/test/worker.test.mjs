import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { toD1Time, parseUtcMs } from '../src/time.js';
import { memoryD1 } from './d1-memory.mjs';

const TOKEN = 'test-token-not-a-real-secret';

function env() {
  return { DATA_DB: memoryD1(), BATTCAL_API_TOKEN: TOKEN };
}

async function call(e, method, path, body) {
  const headers = { authorization: `Bearer ${TOKEN}` };
  if (body !== undefined) headers['content-type'] = 'application/json';
  const res = await worker.fetch(new Request(`https://battcal-data.test${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  }), e);
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = text; }
  return { status: res.status, json };
}

test('toD1Time strips timezone suffixes', () => {
  assert.equal(toD1Time('2026-12-31T10:01:00.000Z'), '2026-12-31T10:01:00.000');
  assert.equal(toD1Time('2026-12-31 10:01:00'), '2026-12-31T10:01:00');
  assert.equal(toD1Time('2026-12-31T10:01:00+00:00'), '2026-12-31T10:01:00');
});

test('parseUtcMs treats suffix-less stamps as UTC', () => {
  assert.equal(parseUtcMs('2026-12-31T10:01:00.000'), Date.parse('2026-12-31T10:01:00.000Z'));
});

test('rejects missing and wrong bearer tokens', async () => {
  const e = env();
  const noAuth = await worker.fetch(new Request('https://battcal-data.test/health'), e);
  assert.equal(noAuth.status, 401);
  const bad = await worker.fetch(new Request('https://battcal-data.test/health', {
    headers: { authorization: 'Bearer nope' },
  }), e);
  assert.equal(bad.status, 401);
});

test('fails closed when the secret is unset', async () => {
  const res = await worker.fetch(new Request('https://battcal-data.test/health', {
    headers: { authorization: `Bearer ${TOKEN}` },
  }), { DATA_DB: memoryD1() });
  assert.equal(res.status, 503);
});

test('doc upsert and read round-trip', async () => {
  const e = env();
  const put = await call(e, 'PUT', '/v1/docs/status', {
    payload: { state: 'hold', pct: 80 },
    updated_at: '2026-12-31T10:00:00.000Z',
  });
  assert.equal(put.status, 200);
  const get = await call(e, 'GET', '/v1/docs/status');
  assert.equal(get.status, 200);
  assert.deepEqual(get.json.payload, { state: 'hold', pct: 80 });
  assert.equal(get.json.updatedAt, '2026-12-31T10:00:00.000');
});

test('telemetry upsert, hours filter, and purge', async () => {
  const e = env();
  const put = await call(e, 'PUT', '/v1/telemetry', [
    { ts: '2026-12-31T09:00:00Z', state: 'hold', pct: 70, charging: 'no' },
    { ts: '2026-12-01T09:00:00', state: 'drain', pct: 40, charging: 'no' },
  ]);
  assert.equal(put.status, 200);
  const all = await call(e, 'GET', '/v1/telemetry?hours=0');
  assert.equal(all.json.length, 2);
  assert.equal(all.json[0].ts, '2026-12-01T09:00:00');
  const purged = await call(e, 'DELETE', '/v1/telemetry?before=2026-12-15T00:00:00.000Z');
  assert.equal(purged.status, 200);
  const left = await call(e, 'GET', '/v1/telemetry?hours=0');
  assert.equal(left.json.length, 1);
  assert.equal(left.json[0].ts, '2026-12-31T09:00:00');
});

test('command insert, pending list, and compare-and-set claim', async () => {
  const e = env();
  const created = await call(e, 'POST', '/v1/commands', { command: 'pause', arg: null });
  assert.equal(created.status, 201);
  assert.equal(created.json.status, 'pending');
  assert.equal(created.json.command, 'pause');
  assert.ok(!String(created.json.created_at).endsWith('Z'));

  const pending = await call(e, 'GET', '/v1/commands?status=pending&order=id.asc&limit=5');
  assert.equal(pending.json.length, 1);

  const won = await call(e, 'PATCH', `/v1/commands/${created.json.id}`, {
    status: 'done', result: 'paused', executed_at: '2026-12-31T10:05:00.000Z',
  });
  assert.equal(won.json.length, 1);
  assert.equal(won.json[0].status, 'done');

  const lost = await call(e, 'PATCH', `/v1/commands/${created.json.id}`, {
    status: 'done', result: 'paused',
  });
  assert.deepEqual(lost.json, []);

  const recent = await call(e, 'GET', '/v1/commands?limit=10');
  assert.equal(recent.json[0].status, 'done');
});
