// The cloud telemetry route answers "the last N hours" oldest first and stops at a row
// limit. The Mac writes a row every 15 s, so one long request returns only the oldest few
// hours and drops everything recent. This asks for the window in 4 hour starting points,
// keeps what it has, and afterwards only asks for the newest 4 hours.
import type { TelemetryRow } from './types';

export const CHUNK_HOURS = 4;
const AT_ONCE = 4;

export function createTelemetryPager(
  fetchHours: (hours: number) => Promise<TelemetryRow[]>,
  now: () => number = Date.now,
) {
  const rows = new Map<string, TelemetryRow>();
  let covered = 0;
  let fetchedAt = 0;
  let queue: Promise<unknown> = Promise.resolve();

  async function load(hours: number): Promise<TelemetryRow[]> {
    const t = now();
    const stale = !fetchedAt || t - fetchedAt > (CHUNK_HOURS - 0.5) * 3600e3;
    const starts: number[] = [];
    if (stale || hours > covered) {
      for (let h = hours; h > 0; h -= CHUNK_HOURS) starts.push(h);
    } else starts.push(Math.min(CHUNK_HOURS, hours));
    // The newest stretch must always be asked for by its own small window.
    const newest = Math.min(CHUNK_HOURS, hours);
    if (!starts.includes(newest)) starts.push(newest);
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
      const at = new Date(ts).getTime();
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
