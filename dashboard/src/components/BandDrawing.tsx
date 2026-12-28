// The charge line living inside its two band limits. One drawing, three readings of it.
import { useMemo } from 'react';
import type { Pt } from '../data/types';
import { gapLimit, gapsIn, inDomain, kindOf, KIND_WORD, durText, runsOf, spanStats, thin, type Kind } from '../lib/band';
import { powerStep, steppedScale, type Scale } from '../chartUtils';
import { KIND_COLOR, TimeChart, type Line } from './draw/TimeChart';
import { Key, stamp } from './draw/bits';

export type Measure = 'pct' | 'w' | 'temp';

const KINDS: Kind[] = ['charging', 'draining', 'resting'];
const SHAPE = { charging: 'solid', draining: 'hollow', resting: 'hair' } as const;
const signed = (w: number) => `${w > 0 ? '+' : ''}${w.toFixed(1)} W`;

export function BandDrawing({ pts, from, to, band, measure, old, className, gapLabel, partial = false }: {
  pts: Pt[];
  from: number;
  to: number;
  band?: { low: number; high: number };  // absent until the Mac's status is read
  gapLabel: (g: { from: number; to: number }) => string;
  measure: Measure;
  old: boolean;
  className: string;
  partial?: boolean;  // the range is not all read, so no durations are added up
}) {
  const model = useMemo(() => {
    const limit = gapLimit(pts);
    const inside = inDomain(pts, from, to);
    const per = Math.max(60, Math.round(900 / Math.max(1, (to - from) / 3600e3 / 12)));
    // Break at gaps on the real readings first, then thin inside each stretch.
    const runs = runsOf(inside, limit).map((r) => ({
      kind: r.kind,
      pts: thin(r.pts, Math.max(2, Math.ceil((r.pts.length / Math.max(1, inside.length)) * Math.max(900, per))), Infinity),
    }));
    const samples = [...new Set(runs.flatMap((r) => r.pts.map((p) => p.t)))].sort((a, b) => a - b);
    const byTime = new Map(inside.map((p) => [p.t, p]));
    return { limit, inside, runs, samples, byTime, gaps: gapsIn(pts, from, to, limit) };
  }, [pts, from, to]);

  const value = (p: Pt) => (measure === 'pct' ? p.pct : measure === 'w' ? p.w : p.temp);

  const scale: Scale = useMemo(() => {
    if (measure === 'pct') return { domain: [0, 100], ticks: [0, 25, 50, 75, 100] };
    const v = model.inside.map((p) => (measure === 'w' ? p.w : p.temp ?? NaN)).filter(Number.isFinite);
    return measure === 'w'
      ? steppedScale(v, powerStep(v), { includeZero: true })
      : steppedScale(v, v.length && Math.max(...v) - Math.min(...v) > 6 ? 5 : 2);
  }, [model, measure]);

  const lines: Line[] = measure === 'temp'
    ? [{ id: 'temp', color: 'var(--chart-2)', runs: split(model.inside, model.limit) }]
    : KINDS.map((kind) => ({
      id: kind,
      color: KIND_COLOR[kind],
      width: kind === 'resting' ? 2 : 2.5,
      dash: kind === 'resting' ? '1 4' : undefined,
      fill: kind === 'charging' && measure === 'pct',
      runs: model.runs.filter((r) => r.kind === kind).map((r) => r.pts.map((p) => ({ t: p.t, v: value(p) as number }))),
    }));

  // The legend says each word once; the time it has been empty is said on the hatch.
  const hatched = [...new Set(model.gaps.map((g) => gapLabel(g).replace(/ since .*/, '')))];
  const lastPt = model.inside[model.inside.length - 1];
  const lastV = lastPt ? value(lastPt) : null;
  const totals = !partial && model.inside.length > 1 ? spanStats(model.inside, from, to, model.limit) : null;
  const what = measure === 'pct' ? 'Charge in percent' : measure === 'w' ? 'Battery power in watts' : 'Battery temperature';

  return (
    <div>
      <TimeChart
        className={className}
        from={from}
        to={to}
        y={scale}
        lines={lines}
        samples={model.samples}
        band={measure === 'pct' ? band : undefined}
        refs={measure === 'w' ? [{ v: 0, label: 'above 0: into the battery' }] : undefined}
        gaps={model.gaps}
        gapLabel={gapLabel}
        ribbon={model.runs.filter((r) => r.pts.length > 1).map((r) => ({ kind: r.kind, from: r.pts[0].t, to: r.pts[r.pts.length - 1].t }))}
        yFmt={(v) => `${v}`}
        end={lastPt && lastV != null ? {
          t: lastPt.t,
          v: lastV,
          color: old ? 'var(--tx-3)' : KIND_COLOR[kindOf(lastPt.w)],
          text: measure === 'pct' ? `${lastPt.pct}%` : measure === 'w' ? `${lastPt.w.toFixed(0)} W` : `${lastV}°`,
        } : null}
        label={`${what} from ${stamp(from)} to ${stamp(to)}${measure === 'pct' && band ? `, limits ${band.low} and ${band.high} percent` : ''}${lastPt ? `, newest reading ${lastPt.pct} percent at ${stamp(lastPt.t)}` : ', no readings'}.`}
        card={(i) => {
          const p = model.byTime.get(model.samples[i])!;
          return (
            <>
              <div style={{ color: 'var(--tx-3)' }}>{stamp(p.t)}</div>
              <div className="text-base font-semibold">{p.pct}%</div>
              <div>{KIND_WORD[kindOf(p.w)]}, {signed(p.w)}</div>
              <div>{p.temp != null ? `${p.temp.toFixed(1)} °C` : 'temperature not read'}</div>
            </>
          );
        }}
        spanCard={(a, b) => {
          const s = spanStats(model.inside, a, b, model.limit);
          if (!s) return null;
          const d = s.endPct - s.startPct;
          return (
            <>
              <div style={{ color: 'var(--tx-3)' }}>{stamp(s.from)} to {stamp(s.to)}</div>
              <div className="text-base font-semibold">{s.startPct}% to {s.endPct}% ({d > 0 ? '+' : ''}{d})</div>
              <div>{durText(s.to - s.from)}{s.coveredMs < s.to - s.from - 60e3 ? `, ${durText(s.coveredMs)} with readings` : ''}</div>
              <div>{s.whIn.toFixed(1)} Wh in, {s.whOut.toFixed(1)} Wh out</div>
              {s.maxTemp != null && <div>{s.minTemp} to {s.maxTemp} °C</div>}
            </>
          );
        }}
      />
      <div className="draw-figures mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px]" style={{ color: 'var(--tx-2)' }}>
        {measure === 'temp'
          ? <Key color="var(--chart-2)">Temperature{totals?.maxTemp != null ? ` ${totals.minTemp} to ${totals.maxTemp} °C` : ''}</Key>
          : KINDS.map((k) => (
            <Key key={k} color={KIND_COLOR[k]} shape={SHAPE[k]}>
              {KIND_WORD[k]}{totals ? ` ${durText(totals.ms[k])}` : ''}
            </Key>
          ))}
        {hatched.length > 0 && <Key color="var(--tx-3)" shape="hatch">Hatched: {hatched.join(', ')}</Key>}
      </div>
    </div>
  );
}

function split(pts: Pt[], limit: number) {
  const out: Array<Array<{ t: number; v: number }>> = [];
  let prev = -Infinity;
  for (const p of thin(pts, 900, limit)) {
    if (p.temp == null) { prev = -Infinity; continue; }
    // thin() keeps both sides of every gap, so a real gap is wider than a time bucket.
    const step = pts.length ? (pts[pts.length - 1].t - pts[0].t) / 900 : 0;
    if (p.t - prev > Math.max(limit, step * 2.5)) out.push([]);
    out[out.length - 1].push({ t: p.t, v: p.temp });
    prev = p.t;
  }
  return out;
}
