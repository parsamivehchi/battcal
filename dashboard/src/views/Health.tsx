import { useMemo, useState } from 'react';
import { useData } from '../data/data-context';
import { Card, Segmented, Skeleton } from '../kit/ui';
import { HEALTH_SERIES, HealthCurve, type HealthKey } from '../components/HealthCurve';
import { TimeChart } from '../components/draw/TimeChart';
import { day, Key, stamp } from '../components/draw/bits';
import { steppedScale } from '../chartUtils';
import { countStep } from '../lib/capacity';
import type { CycleRow } from '../data/types';

const WINDOWS = [
  { value: '30', label: '30d' },
  { value: '90', label: '90d' },
  { value: '0', label: 'All' },
];

const durOf = (m: CycleRow['duration_min']) =>
  typeof m === 'number' ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min` : 'not recorded';

export function Health() {
  const { status, cycles, healthPts, impact, errs, rowsHours } = useData();
  const [days, setDays] = useState('0');
  const [show, setShow] = useState<HealthKey[]>(['raw', 'nominal', 'apple']);

  const sorted = useMemo(() => [...healthPts].sort((a, b) => a.t - b.t), [healthPts]);
  const pts = useMemo(
    () => (days === '0' || !sorted.length ? sorted : sorted.filter((h) => h.t >= sorted[sorted.length - 1].t - Number(days) * 86400e3)),
    [sorted, days],
  );
  const first = pts[0];
  const newest = pts[pts.length - 1];
  const change = first?.raw != null && newest?.raw != null ? +(newest.raw - first.raw).toFixed(1) : null;
  const finding = newest?.raw == null
    ? (status ? 'Gauge health not read.' : errs.status ? 'Gauge health not read: the Mac’s status could not be read.' : 'Reading the Mac’s status…')
    : change == null || pts.length < 2
      ? `The gauge reads ${newest.raw}% of design capacity.`
      : `The gauge reads ${newest.raw}% of design capacity, ${change === 0 ? 'the same as' : `${Math.abs(change)} points ${change > 0 ? 'higher' : 'lower'} than`} on ${day(first.t)}.`;
  const toggle = (id: HealthKey) =>
    setShow((s) => (s.includes(id) ? (s.length > 1 ? s.filter((x) => x !== id) : s) : [...s, id]));

  const rows = useMemo(() => [...cycles].reverse(), [cycles]);

  return (
    <div className="animate-page-enter space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-[22px] font-semibold tracking-tight sm:text-[28px]" style={{ color: 'var(--tx)' }}>Health</h1>
        <Segmented label="Snapshots shown" options={WINDOWS} value={days} onChange={setDays} />
      </div>

      <Card>
        {newest ? (
          <>
            <p className="draw-figures text-base font-semibold" style={{ color: 'var(--tx)' }}>{finding}</p>
            <p className="mb-2 text-[12.5px]" style={{ color: 'var(--tx-3)' }}>
              {pts.length} {pts.length === 1 ? 'snapshot' : 'snapshots'}, one per completed band cycle. Last {stamp(newest.t)}
              {status?.designMah ? `, of ${status.designMah} mAh design` : ''}.
            </p>
            <HealthCurve pts={pts} show={show} line80 className="h-[256px] sm:h-[340px]" />
            <div className="draw-figures mt-2 flex flex-wrap gap-x-2 gap-y-1 text-[12.5px]">
              {HEALTH_SERIES.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  aria-pressed={show.includes(s.id)}
                  onClick={() => toggle(s.id)}
                  className="touch-tall min-h-8 rounded-lg px-2 hover:bg-card-hover"
                  style={{ color: 'var(--tx-2)', opacity: show.includes(s.id) ? 1 : 0.45 }}
                >
                  <Key color={s.color}>{s.name}{newest[s.id] != null ? ` ${newest[s.id]}%` : ' not read'}</Key>
                </button>
              ))}
            </div>
          </>
        ) : errs.data ? (
          <p className="text-base" style={{ color: 'var(--st-error)' }}>Could not read the health history.</p>
        ) : rowsHours == null || (cycles.length > 0 && !status) ? (
          <Skeleton height={300} />
        ) : (
          <p className="text-sm" style={{ color: 'var(--tx-3)' }}>
            No health snapshot yet. The curve starts after the first completed band cycle.
          </p>
        )}
      </Card>

      {pts.length > 0 && (
        <Card>
          <h2 className="draw-figures text-base font-semibold" style={{ color: 'var(--tx)' }}>
            {status?.cycles != null ? `${status.cycles} cycles of ${status.designCycles} rated` : 'Cycle count'}
          </h2>
          {impact && (
            <p className="draw-figures mb-2 text-sm leading-6" style={{ color: 'var(--tx-2)' }}>
              {impact.cyclesAdded} added in {Math.round(Number(impact.sinceDays))} days with BattCal, about {impact.perMonth} a month
              ({impact.ratedPctPerMonth}% of rated life).
            </p>
          )}
          <TimeChart
            className="h-[140px]"
            from={first.t - (pts.length > 1 ? (newest.t - first.t) * 0.02 : 86400e3)}
            to={newest.t + (pts.length > 1 ? (newest.t - first.t) * 0.02 : 86400e3)}
            y={steppedScale(pts.map((h) => h.cycle), countStep(newest.cycle - first.cycle))}
            lines={[{ id: 'cycle', color: 'var(--chart-4)', step: true, fill: true, runs: [pts.map((h) => ({ t: h.t, v: h.cycle }))] }]}
            samples={pts.map((h) => h.t)}
            label={`Cycle count, ${first.cycle} on ${day(first.t)} to ${newest.cycle} on ${day(newest.t)}.`}
            card={(i) => (
              <>
                <div style={{ color: 'var(--tx-3)' }}>{stamp(pts[i].t)}</div>
                <div className="text-base font-semibold">cycle {pts[i].cycle}</div>
                <div>{pts[i].mode}</div>
              </>
            )}
          />
          <p className="mt-2 text-[12.5px] leading-5" style={{ color: 'var(--tx-3)' }}>
            One cycle is 100% of discharge, so a 90 to 10 pass adds 0.8. Cycling spends cycles so the battery
            never sits at 100%, which ages lithium cells faster. Judge health by the trend over days.
          </p>
        </Card>
      )}

      {rows.length > 0 && (
        <Card pad={false} className="overflow-hidden">
          <h2 className="px-4 pt-4 text-base font-semibold sm:px-5" style={{ color: 'var(--tx)' }}>Completed cycles</h2>
          <div className="draw-figures mt-2 max-h-[420px] overflow-auto scrollbar-slim" tabIndex={0} role="region" aria-label="Completed cycles">
            <table className="hidden w-full border-collapse text-[13.5px] md:table">
              <thead className="sticky top-0" style={{ background: 'var(--card)' }}>
                <tr style={{ color: 'var(--tx-3)' }} className="text-[12.5px]">
                  {['Completed', 'Mode', 'Band', 'Took', 'Gauge mAh', 'Nominal mAh', 'Apple'].map((h, i) => (
                    <th key={h} className={`px-3 py-2 font-medium first:pl-5 last:pr-5 ${i > 3 ? 'text-right' : 'text-left'}`}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody style={{ color: 'var(--tx-2)' }}>
                {rows.map((c, i) => (
                  <tr key={`${c.date}-${i}`} className="border-t hover:bg-card-hover" style={{ borderColor: 'var(--card-border)' }}>
                    <td className="py-2 pl-5 pr-3" style={{ color: 'var(--tx)' }}>{c.date}</td>
                    <td className="px-3 py-2">{c.mode ?? 'not recorded'}</td>
                    <td className="px-3 py-2">{c.band_low != null ? `${c.band_low} to ${c.band_high}%` : 'not recorded'}</td>
                    <td className="px-3 py-2">{durOf(c.duration_min)}</td>
                    <td className="px-3 py-2 text-right">{c.raw_mAh}</td>
                    <td className="px-3 py-2 text-right">{c.nominal_mAh}</td>
                    <td className="py-2 pl-3 pr-5 text-right">{String(c.apple_health)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <ul className="md:hidden">
              {rows.map((c, i) => (
                <li key={`${c.date}-${i}`} className="border-t px-4 py-2.5" style={{ borderColor: 'var(--card-border)' }}>
                  <div className="flex justify-between gap-3 text-sm" style={{ color: 'var(--tx)' }}>
                    <span>{c.date}</span><span>{c.raw_mAh} mAh</span>
                  </div>
                  <div className="text-[12.5px]" style={{ color: 'var(--tx-3)' }}>
                    {c.mode ?? 'mode not recorded'}{c.band_low != null ? `, ${c.band_low} to ${c.band_high}%` : ''}, {durOf(c.duration_min)}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </Card>
      )}
    </div>
  );
}
