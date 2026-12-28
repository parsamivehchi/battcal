// The cloud telemetry route answers "the last N hours" oldest first and stops at a row
// limit. The Mac writes a row every 15 s, so one long request returns only the oldest few
// hours and drops everything recent. This asks for the window in 4 hour starting points,
// keeps what it has, and afterwards only asks for the newest 4 hours.
//
// The rows are stamped in the Mac's wall-clock time, and the route compares them with a UTC
// cutoff. West of Greenwich that makes "the last N hours" mean N minus the offset, so the
// starting points are asked both as written and moved by the offset.
import type { TelemetryRow } from './types';

export const CHUNK_HOURS = 4;
const AT_ONCE = 4;

export function createTelemetryPager(
  fetchHours: (hours: number) => Promise<TelemetryRow[]>,
  wallTime: (ts: string) => number,
  now: () => number = Date.now,
  offsetHours: (at: number) => number = (at) => Math.round(new Date(at).getTimezoneOffset() / 60),
) {
  const rows = new Map<string, TelemetryRow>();
  let covered = 0;
  let fetchedAt = 0;
  let queue: Promise<unknown> = Promise.resolve();

  async function load(hours: number): Promise<TelemetryRow[]> {
    const t = now();
    const stale = !fetchedAt || t - fetchedAt > (CHUNK_HOURS - 0.5) * 3600e3;
    const off = offsetHours(t);
    const newest = Math.min(CHUNK_HOURS, hours);
    // The newest stretch must always be asked for by its own small window.
    const wanted = [newest, Math.max(1, newest + off)];
    if (stale || hours > covered) {
      for (let h = hours + Math.max(0, off); h > 0; h -= CHUNK_HOURS) wanted.push(h);
    }
    const starts = [...new Set(wanted)].sort((a, b) => b - a);
    for (let i = 0; i < starts.length; i += AT_ONCE) {
      const got = await Promise.all(starts.slice(i, i + AT_ONCE).map(fetchHours));
      for (const list of got) for (const r of list) rows.set(r.ts, r);
    }
    covered = Math.max(covered, hours);
    fetchedAt = t;
    const oldest = t - covered * 3600e3;
    const from = t - hours * 3600e3;
    const out: Array<[number, TelemetryRow]> = [];
    for (const [ts, r] of rows) {
      const at = wallTime(ts);
      if (at < oldest) rows.delete(ts);
      else if (at >= from) out.push([at, r]);
    }
    return out.sort((a, b) => a[0] - b[0]).map((x) => x[1]);
  }

  // One load at a time: the provider asks for two ranges at once.
  return (hours: number): Promise<TelemetryRow[]> => {
    const next = queue.then(() => load(hours), () => load(hours));
    queue = next;
    return next;
  };
}
