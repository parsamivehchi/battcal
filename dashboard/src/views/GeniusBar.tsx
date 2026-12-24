import { useEffect, useState } from 'react';
import { Printer } from 'lucide-react';
import { useData } from '../data/data-context';
import type { Evidence } from '../data/types';
import { Card } from '../kit/ui';
import { agoText, REPORT_OLD_AFTER_MS } from '../lib/band';
import { APPLE_LINE, lineFinding, percentOf, perCycleText, scaleFloor } from '../lib/capacity';
import { fullStamp, useNow } from '../components/draw/bits';

// Honest AppleCare evidence + pre-appointment prep. Leads with the macOS number
// (what Apple actually decides on); raw gauge is secondary and labeled. Reports
// "no symptoms" plainly when the data shows none.
export function GeniusBar() {
  const { source, status, readOnly, doControl, errs } = useData();
  const [ev, setEv] = useState<Evidence | null>(null);
  const [failed, setFailed] = useState(false);
  const now = useNow();

  useEffect(() => {
    const read = () => source.getEvidence().then((e) => { setEv(e); setFailed(false); }).catch(() => setFailed(true));
    read();
    const id = setInterval(read, 60000);
    return () => clearInterval(id);
  }, [source]);

  const prepActive = status?.prep?.active === true;
  const made = ev ? new Date(ev.generatedAt).getTime() : NaN;
  const age = Number.isFinite(made) ? Math.max(0, now - made) : null;
  const old = age != null && age > REPORT_OLD_AFTER_MS;
  const madeText = age == null ? 'at an unknown time' : `${agoText(age)}, ${fullStamp(made)}`;
  const readAt = status?.updatedAt ? new Date(status.updatedAt).getTime() : NaN;
  const apple = percentOf(ev?.macos.capacity ?? status?.appleHealth);
  const gauge = percentOf(ev?.raw.pct ?? status?.rawHealthPct);
  const cellBorder = { borderColor: 'var(--card-border)' } as const;

  return (
    <div className="animate-page-enter space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-[22px] font-semibold tracking-tight sm:text-[28px]" style={{ color: 'var(--tx)' }}>Genius Bar</h1>
        <div className="no-print flex items-center gap-2">
          {!readOnly && (
            prepActive ? (
              <button type="button" onClick={() => doControl('endPrep', 'Stop prep')}
                className="touch-tall min-h-9 rounded-lg px-3 text-xs font-semibold text-white" style={{ background: 'var(--accent)' }}>
                Stop prep (back to Longevity)
              </button>
            ) : (
              <button type="button" onClick={() => doControl('startPrep', 'Start prep')}
                className="touch-tall min-h-9 rounded-lg px-3 text-xs font-semibold text-white" style={{ background: 'var(--accent)' }}>
                Start prep cycle
              </button>
            )
          )}
          <button type="button" onClick={() => window.print()}
            className="touch-tall inline-flex min-h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-medium"
            style={{ borderColor: 'var(--card-border)', color: 'var(--tx)' }}>
            <Printer size={13} /> Print / Save PDF
          </button>
        </div>
      </div>

      <Card>
        <p className="draw-figures text-base font-semibold" style={{ color: 'var(--tx)' }}>{lineFinding(apple)}</p>
        <p className={failed || old ? 'text-base font-medium' : 'text-[12.5px]'}
          style={{ color: failed ? 'var(--st-error)' : old ? 'var(--st-warning)' : 'var(--tx-3)' }} aria-live="polite">
          {failed
            ? (ev ? `Could not refresh the report. ${old ? 'Old: made' : 'This one was made'} ${madeText}.` : 'Could not read the report from the Mac.')
            : !ev ? 'Reading the report…'
              : old ? `Old: made ${madeText}.` : `Report made on the Mac ${madeText}.`}
          {ev ? ` Condition: ${ev.macos.condition ?? status?.condition ?? 'not read'}.` : ''}
          {!ev && Number.isFinite(readAt) && apple != null ? ` The figure above is from the Mac's status, read ${agoText(now - readAt)}.` : ''}
        </p>
        <CapacityScale apple={apple} gauge={gauge} />
      </Card>

      <p className="no-print text-xs" style={{ color: 'var(--tx-3)' }}>
        {prepActive
          ? 'Prep running: full 5-100% calibration cycle. Let it finish before your appointment.'
          : 'Run this the evening before an appointment: one full 5-100% cycle so macOS re-estimates capacity (it nudges the real number, it does not fake it).'}
        {errs.action && <span role="alert" style={{ color: 'var(--st-error)' }}> {errs.action}</span>}
      </p>

      {/* The printable report */}
      <Card>
        <h3 className="text-base font-bold" style={{ color: 'var(--tx)' }}>BattCal battery evidence</h3>
        <p className="mt-0.5 text-[12.5px]" style={{ color: 'var(--tx-3)' }}>
          {ev ? `Generated ${Number.isFinite(made) ? fullStamp(made) : 'at an unknown time'} · tracking since ${ev.startedTracking ?? 'not recorded'}` : failed ? 'The report could not be read.' : 'Reading the report…'}
        </p>

        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div className="rounded-lg border p-3" style={cellBorder}>
            <div className="text-[12.5px]" style={{ color: 'var(--tx-3)' }}>macOS Maximum Capacity</div>
            <div className="draw-figures mt-1 text-2xl font-bold" style={{ color: 'var(--tx)' }}>{ev?.macos.capacity ?? status?.appleHealth ?? 'not read'}</div>
            <div className="text-[12.5px]" style={{ color: 'var(--tx-3)' }}>the number Apple decides on</div>
          </div>
          <div className="rounded-lg border p-3" style={cellBorder}>
            <div className="text-[12.5px]" style={{ color: 'var(--tx-3)' }}>macOS Condition</div>
            <div className="mt-1 text-2xl font-bold"
              style={{ color: /service/i.test(String(ev?.macos.condition)) ? 'var(--st-error)' : 'var(--tx)' }}>
              {ev?.macos.condition ?? status?.condition ?? 'not read'}
            </div>
            <div className="text-[12.5px]" style={{ color: 'var(--tx-3)' }}>"Service Recommended" = automatic approval</div>
          </div>
          <div className="rounded-lg border p-3" style={cellBorder}>
            <div className="text-[12.5px]" style={{ color: 'var(--tx-3)' }}>Cycle count</div>
            <div className="draw-figures mt-1 text-2xl font-bold" style={{ color: 'var(--tx)' }}>{ev?.cycles ?? status?.cycles ?? 'not read'}</div>
            <div className="text-[12.5px]" style={{ color: 'var(--tx-3)' }}>
              {ev?.projection?.designCycles ?? status?.designCycles ? `of ${ev?.projection?.designCycles ?? status?.designCycles} rated` : 'rated count not read'}
            </div>
          </div>
        </div>

        {ev?.projection && (
          <p className="mt-4 text-[13.5px] leading-relaxed" style={{ color: 'var(--tx-2)' }}>
            <b>Degradation vs. cycle life:</b> {ev.projection.lostPct}% capacity lost in {ev.projection.cyclesNow} cycles
            ({perCycleText(ev.projection.perCycle)} per cycle so far), against Apple's 80%-at-{ev.projection.designCycles}-cycle
            design spec. Lithium fade is nonlinear (faster early, then it flattens), so this is the measured rate to date,
            not a forward projection. A supporting engineering point for a senior advisor.
          </p>
        )}

        <h4 className="mt-5 text-[13px] font-semibold" style={{ color: 'var(--tx)' }}>Behavioral evidence (the lever that actually works)</h4>
        <div className="overflow-x-auto">
          <table className="mt-2 w-full border-collapse text-xs">
            <tbody>
              {[
                ['Estimated runtime', ev?.runtime ? `~${ev.runtime.hours} h at ${ev.runtime.atWatts} W` : 'not read', ev?.runtime?.note ?? ''],
                ['Internal resistance', ev?.resistanceMohm != null ? `${ev.resistanceMohm} mΩ` : 'not read',
                  ev?.resistanceMohm == null ? '' : ev.resistanceElevated ? 'ELEVATED - a real "not functioning normally" signal' : 'within normal range'],
                ['Possible unmonitored drops (>15%)', ev ? String(ev.shutdowns.length) : 'not read',
                  ev && ev.shutdowns.length
                    ? ev.shutdowns.map((s) => `${s.dropPct}% drop from ${s.pct}% on ${s.at}`).join('; ') + ' (could also be sleeping on battery; shown for context, not asserted as a symptom)'
                    : ev ? 'none detected' : ''],
                ['Battery temperature range', ev?.tempRange ? `${ev.tempRange.min}-${ev.tempRange.max} °C` : 'not read', ev?.tempRange ? 'normal operating range' : ''],
              ].map(([k, v, note]) => (
                <tr key={k}>
                  <td className="border-b px-2 py-1.5 font-medium" style={{ ...cellBorder, color: 'var(--tx)' }}>{k}</td>
                  <td className="border-b px-2 py-1.5 draw-figures" style={{ ...cellBorder, color: 'var(--tx)' }}>{v}</td>
                  <td className="border-b px-2 py-1.5" style={{ ...cellBorder, color: 'var(--tx-3)' }}>{note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {ev && <div className="mt-4 rounded-lg border p-3 text-[13.5px] leading-relaxed"
          style={{
            borderColor: ev?.symptomsFound ? 'var(--st-success)' : 'var(--card-border)',
            color: 'var(--tx-2)',
            background: ev?.symptomsFound ? 'color-mix(in srgb, var(--st-success) 8%, transparent)' : 'var(--card-hover)',
          }}>
          {ev?.symptomsFound
            ? 'Real symptoms detected above. Lead with these at the Genius Bar.'
            : `No behavioral symptoms detected so far. Honest read: with macOS at ${ev?.macos.capacity ?? status?.appleHealth ?? 'its current level'} and Condition "${ev?.macos.condition ?? status?.condition ?? 'unknown'}", a free replacement is unlikely today (~5-15%). Best paths: run prep cycles and watch for macOS to reach 80% or below, or the Condition flag to trip, and open an AppleCare case before it expires.`}
        </div>}

        <p className="mt-3 text-[12.5px]" style={{ color: 'var(--tx-3)' }}>
          Raw gauge (records only): {ev?.raw.pct ?? status?.rawHealthPct ?? 'not read'}% · {ev?.raw.mah ?? 'not read'}/{ev?.raw.designMah ?? 'not read'} mAh. {ev?.raw.note}
        </p>

        <h4 className="mt-5 text-[13px] font-semibold" style={{ color: 'var(--tx)' }}>At the Genius Bar</h4>
        <div className="mt-2 grid gap-4 sm:grid-cols-2">
          <div>
            <div className="text-[12.5px] font-semibold" style={{ color: 'var(--st-success)' }}>Do</div>
            <ul className="mt-1 list-disc space-y-1 pl-4 text-xs" style={{ color: 'var(--tx-2)' }}>
              <li>Lead with behavioral symptoms (runtime, internal resistance, drops).</li>
              <li>{ev?.projection ? `Cite the ${ev.projection.lostPct}%-in-${ev.projection.cyclesNow}-cycles degradation as support.` : 'Cite the measured degradation rate (shown above) as support.'}</li>
              <li>Ask them to run the diagnostic and note the exact reading.</li>
              <li>Ask them to log the case even if they say no today.</li>
              <li>Open an AppleCare case before it expires (preserves coverage).</li>
            </ul>
          </div>
          <div>
            <div className="text-[12.5px] font-semibold" style={{ color: 'var(--st-error)' }}>Don't</div>
            <ul className="mt-1 list-disc space-y-1 pl-4 text-xs" style={{ color: 'var(--tx-2)' }}>
              <li>Lead with coconutBattery / terminal output (dismissed as third-party).</li>
              <li>Say you drained the battery to hit 80%.</li>
              <li>Argue macOS is "inflating" the number.</li>
              <li>Accept the first no without asking for a senior review.</li>
              <li>Conflate iPhone battery policy with MacBook policy.</li>
            </ul>
          </div>
        </div>
      </Card>
    </div>
  );
}

// The two capacity readings on one scale, with the line Apple decides by.
function CapacityScale({ apple, gauge }: { apple: number | null; gauge: number | null }) {
  const [picked, setPicked] = useState<'apple' | 'gauge' | 'line'>('apple');
  const floor = scaleFloor([apple, gauge]);
  const top = Math.max(100, Math.ceil(Math.max(apple ?? 0, gauge ?? 0)));
  const left = (v: number) => `${((v - floor) / (top - floor)) * 100}%`;
  const marks = [
    { id: 'line' as const, v: APPLE_LINE, name: `${APPLE_LINE}% line`, color: 'var(--st-error)', note: 'At this macOS capacity or below, Apple replaces the battery under AppleCare.' },
    ...(gauge != null ? [{ id: 'gauge' as const, v: gauge, name: `Gauge ${gauge}%`, color: 'var(--chart-4)', note: 'The raw gauge reading. Useful as a record; Apple does not decide by it.' }] : []),
    ...(apple != null ? [{ id: 'apple' as const, v: apple, name: `macOS ${apple}%`, color: 'var(--chart-5)', note: 'Maximum Capacity as macOS reports it. This is the number Apple decides on.' }] : []),
  ];
  const on = marks.find((m) => m.id === picked) ?? marks[0];
  return (
    <div className="draw-figures mt-4">
      <div className="relative h-4 rounded-full" style={{ background: 'var(--card-hover)', printColorAdjust: 'exact', WebkitPrintColorAdjust: 'exact' }} aria-hidden>
        <div className="absolute inset-y-0 left-0 rounded-l-full" style={{ width: left(APPLE_LINE), background: 'color-mix(in srgb, var(--st-error) 14%, transparent)' }} />
        {apple != null && <div className="absolute inset-y-1 left-0 rounded-full" style={{ width: left(apple), background: 'var(--chart-5)' }} />}
        {marks.map((m) => (
          <div key={m.id} className="absolute -inset-y-1.5 w-[3px] -translate-x-1/2 rounded-full" style={{ left: left(m.v), background: m.color }} />
        ))}
      </div>
      <div className="mt-2 flex justify-between text-[12.5px]" style={{ color: 'var(--tx-3)' }} aria-hidden>
        <span>{floor}%</span><span>{top}%</span>
      </div>
      {/* Paper has no buttons, so the marks are named in a line. */}
      <p className="mt-1 hidden text-[13.5px] print:block" style={{ color: 'var(--tx)' }}>
        Marks, left to right: {[...marks].sort((a, b) => a.v - b.v).map((m) => m.name).join(', ')}.
      </p>
      <div className="no-print mt-1 flex flex-wrap gap-2">
        {marks.map((m) => (
          <button key={m.id} type="button" aria-pressed={on.id === m.id}
            onClick={() => setPicked(m.id)} onPointerEnter={() => setPicked(m.id)} onFocus={() => setPicked(m.id)}
            className="touch-tall inline-flex min-h-9 items-center gap-2 rounded-lg border px-3 text-[13.5px]"
            style={{ borderColor: on.id === m.id ? m.color : 'var(--card-border)', color: 'var(--tx)' }}>
            <span aria-hidden className="h-3 w-[3px] rounded-full" style={{ background: m.color }} />
            {m.name}
          </button>
        ))}
      </div>
      <p className="no-print mt-2 text-[13.5px]" style={{ color: 'var(--tx-2)' }} aria-live="polite">{on.note}</p>
    </div>
  );
}
