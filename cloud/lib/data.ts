// Hosted-mirror data access. Default path is Supabase (current production). Set
// BATTCAL_DATA_BACKEND=d1 to read/write through the battcal-data Worker instead.
// The browser never sees either credential: both stay in server env.
import { docPayload, supabaseAdmin, supabaseEnabled, T } from '@/lib/supabase';

export type DataBackend = 'supabase' | 'd1';

export function dataBackend(): DataBackend {
  return process.env.BATTCAL_DATA_BACKEND === 'd1' ? 'd1' : 'supabase';
}

const d1Url = () => (process.env.BATTCAL_DATA_API_URL || '').replace(/\/+$/, '');
const d1Token = () => process.env.BATTCAL_API_TOKEN || '';

export const d1Enabled = () => Boolean(d1Url() && d1Token());

export function dataEnabled(): boolean {
  return dataBackend() === 'd1' ? d1Enabled() : supabaseEnabled;
}

export function dataUnconfiguredError(): string {
  return dataBackend() === 'd1' ? 'd1 api not configured' : 'supabase not configured';
}

async function d1Fetch(path: string, init: RequestInit = {}): Promise<Response> {
  const url = d1Url();
  const token = d1Token();
  if (!url || !token) throw new Error('D1 API not configured (BATTCAL_DATA_API_URL / BATTCAL_API_TOKEN)');
  const headers = new Headers(init.headers);
  headers.set('authorization', `Bearer ${token}`);
  if (init.body && !headers.has('content-type')) headers.set('content-type', 'application/json');
  return fetch(`${url}${path}`, { ...init, headers });
}

async function d1Json<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await d1Fetch(path, init);
  if (res.status === 404) return null as T;
  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const body = await res.json() as { error?: string };
      if (body?.error) detail = body.error;
    } catch { /* keep status text */ }
    throw new Error(detail);
  }
  return res.json() as Promise<T>;
}

const DOC_NAME: Record<string, string> = {
  [T.status]: 'status',
  [T.cycles]: 'cycles',
  [T.log]: 'log',
  [T.evidence]: 'evidence',
};

export async function readDoc(table: string): Promise<{ payload: unknown; updatedAt: string | null } | null> {
  if (dataBackend() === 'd1') {
    const name = DOC_NAME[table];
    if (!name) throw new Error(`unknown doc table ${table}`);
    return d1Json(`/v1/docs/${name}`);
  }
  return docPayload(table);
}

export interface TelemetryDbRow {
  ts: string;
  state: string | null;
  pct: number | null;
  charging: string | null;
  raw_current_mah: number | null;
  raw_max_mah: number | null;
  voltage_mv: number | null;
  amperage_ma: number | null;
  battery_w: number | null;
  adapter_w: number | null;
  temp_c: number | null;
}

export async function readTelemetry(hours: number, maxRows: number): Promise<TelemetryDbRow[]> {
  if (dataBackend() === 'd1') {
    const rows = await d1Json<TelemetryDbRow[]>(`/v1/telemetry?hours=${hours}`);
    return (rows ?? []).slice(0, maxRows);
  }
  let q = supabaseAdmin().from(T.telemetry).select('*').order('ts', { ascending: true }).limit(maxRows);
  if (hours > 0) q = q.gte('ts', new Date(Date.now() - hours * 3600e3).toISOString());
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return (data ?? []) as TelemetryDbRow[];
}

export interface CommandInsert {
  command: string;
  arg: string | null;
}

export interface CommandRecord {
  id: number;
  created_at: string;
  command: string;
  arg: string | null;
  status: string;
  executed_at?: string | null;
  result?: string | null;
}

export async function insertCommand(cmd: CommandInsert): Promise<CommandRecord> {
  if (dataBackend() === 'd1') {
    return d1Json<CommandRecord>('/v1/commands', { method: 'POST', body: JSON.stringify(cmd) });
  }
  const { data, error } = await supabaseAdmin().from(T.commands).insert(cmd).select('id,created_at,command,arg,status').single();
  if (error) throw new Error(error.message);
  return data as CommandRecord;
}

export async function listRecentCommands(limit = 10): Promise<CommandRecord[]> {
  if (dataBackend() === 'd1') {
    return (await d1Json<CommandRecord[]>(`/v1/commands?limit=${limit}`)) ?? [];
  }
  const { data, error } = await supabaseAdmin()
    .from(T.commands)
    .select('id,created_at,command,arg,status,executed_at,result')
    .order('id', { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);
  return (data ?? []) as CommandRecord[];
}
