// GET /battcal/api/telemetry?hours=N - engine telemetry rows in the window, mapped back to the
// exact TelemetryRow wire shape the SPA consumes (column names are the lowercase mirror).
import { NextResponse } from 'next/server';
import { dataEnabled, dataUnconfiguredError, readTelemetry, type TelemetryDbRow } from '@/lib/data';
import { requireOwner, unauthorized } from '@/lib/auth/guard';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_ROWS = 3000;

export async function GET(req: Request) {
  if (!(await requireOwner()).ok) return unauthorized();
  if (!dataEnabled()) return NextResponse.json({ error: dataUnconfiguredError() }, { status: 503 });
  const hours = Math.min(Math.max(Number(new URL(req.url).searchParams.get('hours')) || 24, 0), 2160);
  let rows: TelemetryDbRow[];
  try {
    rows = await readTelemetry(hours, MAX_ROWS);
  } catch (e) {
    return NextResponse.json({ error: String((e as Error)?.message || e) }, { status: 500 });
  }
  // Downsample like the local server does (<= ~1500 points is plenty for the charts).
  if (rows.length > 1500) {
    const step = Math.ceil(rows.length / 1500);
    rows = rows.filter((_, i) => i % step === 0);
  }
  return NextResponse.json(rows.map((r) => ({
    ts: r.ts,
    state: r.state ?? '',
    pct: r.pct ?? 0,
    charging: r.charging ?? '',
    raw_current_mAh: r.raw_current_mah ?? 0,
    raw_max_mAh: r.raw_max_mah ?? 0,
    voltage_mV: r.voltage_mv ?? 0,
    amperage_mA: r.amperage_ma ?? 0,
    battery_W: r.battery_w ?? 0,
    adapter_W: r.adapter_w ?? 0,
    temp_C: r.temp_c ?? 0,
  })));
}
