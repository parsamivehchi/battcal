// Battery health, one point per completed band cycle, on its own time axis.
import { useMemo } from 'react';
import type { HealthPt } from '../data/types';
import { steppedScale } from '../chartUtils';
import { TimeChart, type Line, type Ref } from './draw/TimeChart';
import { day } from './draw/bits';

export const HEALTH_SERIES = [
  { id: 'raw', name: 'True (gauge)', color: 'var(--chart-1)' },
  { id: 'nominal', name: 'Nominal (gauge)', color: 'var(--chart-2)' },
  { id: 'apple', name: 'Apple', color: 'var(--chart-3)' },
] as const;

export type HealthKey = (typeof HEALTH_SERIES)[number]['id'];

export function HealthCurve({ pts, show, line80 = false, className }: {
  pts: HealthPt[];
  show: readonly HealthKey[];
  line80?: boolean;
  className: string;
}) {
  const sorted = useMemo(() => [...pts].sort((a, b) => a.t - b.t), [pts]);
  const scale = useMemo(() => {
    const values = sorted.flatMap((h) => show.map((k) => h[k])).filter((v): v is number => v != null);
    if (line80) values.push(80);
    const lo = Math.min(...values), hi = Math.max(...values);
    const step = hi - lo > 12 ? 5 : hi - lo > 4 ? 2 : 1;
    return steppedScale(values, step, { clampMax: 110 });
  }, [sorted, show, line80]);
  if (!sorted.length) return null;
  const first = sorted[0].t, last = sorted[sorted.length - 1].t;
  const pad = first === last ? 86400e3 : (last - first) * 0.02;
  const lines: Line[] = HEALTH_SERIES.filter((s) => show.includes(s.id)).map((s) => ({
    id: s.id,
    color: s.color,
    dots: sorted.length < 40,
    runs: [sorted.filter((h) => h[s.id] != null).map((h) => ({ t: h.t, v: h[s.id] as number }))].filter((r) => r.length),
  }));
  const refs: Ref[] = line80 ? [{ v: 80, label: '80%: AppleCare threshold', color: 'var(--st-error)' }] : [];
  const newest = sorted[sorted.length - 1];
  return (
    <TimeChart
      className={className}
      from={first - pad}
      to={last + pad}
      y={scale}
      yFmt={(v) => `${v}`}
      lines={lines}
      refs={refs}
      samples={sorted.map((h) => h.t)}
      label={`Battery health in percent of design capacity, ${sorted.length} snapshots from ${day(first)} to ${day(last)}, newest true health ${newest.raw ?? 'not read'}.`}
      card={(i) => {
        const h = sorted[i];
        return (
          <>
            <div className="font-semibold">{day(h.t)}</div>
            {HEALTH_SERIES.filter((s) => show.includes(s.id)).map((s) => (
              <div key={s.id} className="flex justify-between gap-3">
                <span style={{ color: 'var(--tx-2)' }}>{s.name}</span>
                <b>{h[s.id] != null ? `${h[s.id]}%` : 'not read'}</b>
              </div>
            ))}
            <div style={{ color: 'var(--tx-3)' }}>cycle {h.cycle}, {h.mode}</div>
          </>
        );
      }}
    />
  );
}
