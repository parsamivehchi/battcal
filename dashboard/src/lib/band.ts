// The arithmetic behind the drawings. Pure, no runtime imports, tested by
// dashboard/test/band.test.ts (node --test).
import type { Pt, TelemetryRow } from '../data/types';

export type Kind = 'charging' | 'draining' | 'resting';

// Same thresholds as flowOf(): measured battery watts decide, not the engine's state word.
export const kindOf = (w: number): Kind => (w > 0.5 ? 'charging' : w < -0.5 ? 'draining' : 'resting');

export const KIND_WORD: Record<Kind, string> = { charging: 'Charging', draining: 'On battery', resting: 'Resting' };

// A reading past this age is old. The Mac pushes its status every 30 s.
export const OLD_AFTER_MS = 5 * 60e3;

// The engine writes each row as the Mac's wall-clock time with no zone. A database column with
// a zone hands it back marked "+00:00", which is not true, so the mark is taken off and the time
// read as the Mac wrote it (the viewer is taken to be in the Mac's time zone).
export const wallTime = (ts: string): number => new Date(ts.replace(' ', 'T').replace(/(Z|[+-]\d\d(:?\d\d)?)$/, '')).getTime();

// Telemetry rows to points. A charge of 0 or less is a failed read (the cloud route turns
// an empty column into 0), so it is dropped rather than drawn as a flat battery.
export function toPoints(rows: TelemetryRow[]): Pt[] {
  const out: Pt[] = [];
  for (const r of rows) {
    const t = wallTime(r.ts);
    if (!Number.isFinite(t) || !(r.pct > 0)) continue;
    out.push({ t, pct: r.pct, w: Number.isFinite(r.battery_W) ? r.battery_W : 0, temp: r.temp_C > 0 ? r.temp_C : null, state: r.state });
  }
  return out.sort((a, b) => a.t - b.t);
}

// History plus the readings taken since this page opened. The live ones only add what is
// newer than the history, so a paused engine never wipes the hours before it.
export function mergeSeries(history: Pt[], live: Pt[]): Pt[] {
  const last = history.length ? history[history.length - 1].t : -Infinity;
  return history.concat(live.filter((p) => p.t > last && p.pct > 0));
}

// Two readings further apart than this are not joined by a line.
export function gapLimit(pts: Pt[]): number {
  if (pts.length < 3) return 5 * 60e3;
  const d = pts.slice(1).map((p, i) => p.t - pts[i].t).sort((a, b) => a - b);
  return Math.max(5 * 60e3, d[Math.floor(d.length / 2)] * 4);
}

export interface Span { from: number; to: number }

export function inDomain(pts: Pt[], from: number, to: number): Pt[] {
  return pts.filter((p) => p.t >= from && p.t <= to);
}

// Stretches of the window with no reading, including before the first and after the last.
export function gapsIn(pts: Pt[], from: number, to: number, limit = gapLimit(pts)): Span[] {
  const inside = inDomain(pts, from, to);
  if (!inside.length) return [{ from, to }];
  const out: Span[] = [];
  let prev = from;
  for (const p of inside) {
    if (p.t - prev > limit) out.push({ from: prev, to: p.t });
    prev = p.t;
  }
  if (to - prev > limit) out.push({ from: prev, to });
  return out;
}

// The loaded history does not reach back over the whole range asked for (0 means all of it).
export const shortOf = (loaded: number | null, asked: number): boolean =>
  loaded == null || (loaded !== 0 && (asked === 0 || loaded < asked));

// What a hatched stretch says. A read that failed is never called a wait or an empty stretch.
export function gapWord(g: Span, c: { from: number; to: number; short: boolean; failed: boolean }): 'loading' | 'not read' | 'no readings' {
  if (c.failed) return g.to >= c.to - 1000 || (c.short && g.from <= c.from + 1000) ? 'not read' : 'no readings';
  return c.short ? 'loading' : 'no readings';
}

// The Mac sends the Genius Bar report every 5 minutes, so two missed sends make it old.
export const REPORT_OLD_AFTER_MS = 12 * 60e3;

export interface Run { kind: Kind; pts: Pt[] }

// Unbroken stretches of one kind. Neighbouring runs share their boundary point, so the line
// is continuous where the readings are, and broken where they are not. The kind of the step
// from a to b is b's: the power measured when it arrived.
export function runsOf(pts: Pt[], limit = gapLimit(pts)): Run[] {
  const runs: Run[] = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const prev = pts[i - 1];
    const cur = runs[runs.length - 1];
    if (!prev || p.t - prev.t > limit) { runs.push({ kind: kindOf(p.w), pts: [p] }); continue; }
    const kind = kindOf(p.w);
    if (cur.pts.length === 1) { cur.kind = kind; cur.pts.push(p); }
    else if (cur.kind === kind) cur.pts.push(p);
    else runs.push({ kind, pts: [prev, p] });
  }
  return runs;
}

// Fewer points for the pen and the keyboard: the last reading in each time bucket, plus
// both sides of every gap so a gap never closes up.
export function thin(pts: Pt[], max: number, limit = gapLimit(pts)): Pt[] {
  if (pts.length <= max || max < 2) return pts;
  const t0 = pts[0].t;
  const step = (pts[pts.length - 1].t - t0) / (max - 1) || 1;
  return pts.filter((p, i) => {
    const prev = pts[i - 1];
    const next = pts[i + 1];
    if (!prev || !next || p.t - prev.t > limit || next.t - p.t > limit) return true;
    return Math.floor((p.t - t0) / step) !== Math.floor((next.t - t0) / step);
  });
}

export function nearest<T extends { t: number }>(items: T[], t: number): number {
  if (!items.length) return -1;
  let lo = 0, hi = items.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (items[mid].t < t) lo = mid; else hi = mid;
  }
  return t - items[lo].t <= items[hi].t - t ? lo : hi;
}

export interface SpanStats {
  from: number; to: number;
  startPct: number; endPct: number; minPct: number; maxPct: number;
  minTemp: number | null; maxTemp: number | null;
  ms: Record<Kind, number>;
  coveredMs: number;
  whIn: number; whOut: number;
}

// What happened between two moments, counting only time that has readings.
export function spanStats(pts: Pt[], from: number, to: number, limit = gapLimit(pts)): SpanStats | null {
  const s = inDomain(pts, Math.min(from, to), Math.max(from, to));
  if (!s.length) return null;
  const out: SpanStats = {
    from: s[0].t, to: s[s.length - 1].t,
    startPct: s[0].pct, endPct: s[s.length - 1].pct,
    minPct: s[0].pct, maxPct: s[0].pct, minTemp: null, maxTemp: null,
    ms: { charging: 0, draining: 0, resting: 0 }, coveredMs: 0, whIn: 0, whOut: 0,
  };
  for (let i = 0; i < s.length; i++) {
    const p = s[i];
    out.minPct = Math.min(out.minPct, p.pct);
    out.maxPct = Math.max(out.maxPct, p.pct);
    if (p.temp != null) {
      out.minTemp = out.minTemp == null ? p.temp : Math.min(out.minTemp, p.temp);
      out.maxTemp = out.maxTemp == null ? p.temp : Math.max(out.maxTemp, p.temp);
    }
    if (!i) continue;
    const dt = p.t - s[i - 1].t;
    if (dt <= 0 || dt > limit) continue;
    out.ms[kindOf(p.w)] += dt;
    out.coveredMs += dt;
    if (p.w > 0) out.whIn += (p.w * dt) / 3600e3;
    else out.whOut += (-p.w * dt) / 3600e3;
  }
  return out;
}

export function durText(ms: number): string {
  const m = Math.round(ms / 60e3);
  if (m < 60) return `${m} min`;
  if (m < 48 * 60) return m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m / 60} h`;
  return `${Math.round(m / 1440)} days`;
}

export function agoText(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return 'under a minute ago';
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} ${m === 1 ? 'minute' : 'minutes'} ago`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h} ${h === 1 ? 'hour' : 'hours'} ago`;
  return `${Math.floor(h / 24)} days ago`;
}
