import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Pause, Play } from 'lucide-react';
import { useData } from '../data/data-context';
import { fmtDur, stateMeta, toneColor } from '../lib/derive';
import { agoText, durText, gapWord, OLD_AFTER_MS, shortOf } from '../lib/band';
import { Card, Segmented, Skeleton } from '../kit/ui';
import { BandDrawing, type Measure } from '../components/BandDrawing';
import { HealthCurve } from '../components/HealthCurve';
import { day, Key, stamp, useNow } from '../components/draw/bits';

const RANGES = [
  { value: '3', label: '3h' },
  { value: '12', label: '12h' },
  { value: '24', label: '24h' },
  { value: '72', label: '3d' },
];
const ALL = { value: '0', label: 'All' };
const MEASURES: { value: Measure; label: string }[] = [
  { value: 'pct', label: 'Charge' },
  { value: 'w', label: 'Power' },
  { value: 'temp', label: 'Heat' },
];
const SMALL_HEALTH = ['raw', 'apple'] as const;
const rangeName = (h: number) => [...RANGES, ALL].find((r) => r.value === String(h))?.label ?? `${h}h`;

export function Overview() {
  const { status, errs, chartPts, rowsHours, healthPts, dayStats, dayTurns, eta, hours, setHours, readOnly, doControl } = useData();
  const now = useNow();
  const [measure, setMeasure] = useState<Measure>('pct');

  // 1s countdown clock, ticking only while a benchmark-break countdown is on screen.
  const [tick, setTick] = useState(() => Date.now());
  // A schedule (off-hours) pause also carries a breakUntil epoch (the next window start)
  // but is NOT a benchmark break - the state word explains it, no countdown banner.
  const breakUntilMs = status?.breakUntil != null && status.pausedBy !== 'schedule' ? status.breakUntil * 1000 : null;
  const breakActive = breakUntilMs != null && breakUntilMs > tick;
  useEffect(() => {
    if (!breakActive) return;
    const id = setInterval(() => setTick(Date.now()), 1000);
    return () => clearInterval(id);
  }, [breakActive]);

  const readAt = status?.updatedAt ? new Date(status.updatedAt).getTime() : NaN;
  const age = Number.isFinite(readAt) ? Math.max(0, now - readAt) : null;
  const old = age != null && age > OLD_AFTER_MS;

  // Throttle banner only when the Mac genuinely runs on battery: adapter software-cut by
  // BattCal (server-reported ground truth) or physically unplugged.
  const discharging = status?.batteryW != null && status.batteryW < -0.5;
  const throttled = !old && discharging && (status?.adapterCut === true || status?.plugged === false);

  const meta = stateMeta(status);
  const band = status?.band;
  const nothing = !chartPts.length && !!errs.data;

  const last = chartPts.length ? chartPts[chartPts.length - 1].t : 0;
  const to = Math.max(now, last);
  const from = hours > 0 ? to - hours * 3600e3 : chartPts[0]?.t ?? to - 24 * 3600e3;
  const loading = rowsHours !== hours;
  const newestHealth = useMemo(() => healthPts.reduce<(typeof healthPts)[number] | null>((a, h) => (!a || h.t > a.t ? h : a), null), [healthPts]);

  const figures = [
    status?.batteryW != null ? `${status.batteryW > 0 ? '+' : ''}${status.batteryW} W` : null,
    status?.tempC != null && status.tempC > 0 ? `${status.tempC} °C` : null,
    status ? (status.plugged ? `${status.adapterW} W charger` : 'on battery') : null,
    eta && !old ? `about ${eta.text} to ${eta.targetPct}%` : null,
  ].filter(Boolean);

  // Said on the hatched stretch: why there is no line there.
  const short = shortOf(rowsHours, hours);
  const gapLabel = (g: { from: number; to: number }) => {
    const word = gapWord(g, { from, to, short, failed: !!errs.data });
    return word === 'no readings' && old && g.to >= to - 1000 && last ? `no readings since ${stamp(last)}` : word;
  };
  const limits = band && status?.mode ? `Limits are today's, ${status.mode} mode.` : 'Limits not read.';
  const readFailed = !errs.data ? null
    : nothing ? ''
      : !loading ? 'Could not read the history; the line may be missing readings.'
        : rowsHours == null ? 'Could not read the history. Only readings since this page opened are drawn.'
          : `Could not read ${rangeName(hours)}. The line shows what was read for ${rangeName(rowsHours)}.`;

  return (
    <div className="animate-page-enter space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-[22px] font-semibold tracking-tight sm:text-[28px]" style={{ color: 'var(--tx)' }}>Overview</h1>
        <div className="flex flex-wrap items-center gap-2">
          {!readOnly && status && (
            <button
              type="button"
              onClick={() => (status.paused ? doControl('resume', 'Resume') : doControl('pause', 'Pause'))}
              className="touch-tall inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold text-white"
              style={{ background: 'var(--accent)' }}
            >
              {status.paused ? <><Play size={13} /> Resume cycling</> : <><Pause size={13} /> Charge full now</>}
            </button>
          )}
          <Segmented label="Time range" options={readOnly ? RANGES : [...RANGES, ALL]} value={String(hours)} onChange={(v) => setHours(Number(v))} />
        </div>
      </div>

      {breakActive ? (
        <Notice action={!readOnly && <NoticeButton onClick={() => doControl('resume', 'Resume')}>Resume calibration now</NoticeButton>}>
          <b>Benchmark break.</b> Full speed now, calibration resumes in <span className="draw-figures">{fmtDur(breakUntilMs! - tick)}</span>.
        </Notice>
      ) : throttled ? (
        <Notice action={!readOnly && <NoticeButton onClick={() => doControl('break', 'Benchmark break', 30)}>Benchmark break (30 min)</NoticeButton>}>
          <b style={{ color: 'var(--st-warning)' }}>The CPU is held back.</b> The Mac is running on battery, so benchmarks score low.
        </Notice>
      ) : null}

      <Card>
        <div className="mb-3 flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
          {status ? (
            <div className="flex min-w-0 items-center gap-3">
              <div className="draw-figures text-[44px] font-semibold leading-none tracking-tight" style={{ color: old ? 'var(--tx-3)' : 'var(--tx)' }}>
                {status.pct != null && status.pct > 0 ? <>{status.pct}<span className="text-[22px]">%</span></> : <span className="text-base">charge not read</span>}
              </div>
              <div className="min-w-0 text-sm leading-5">
                <div className="flex items-center gap-1.5 font-medium" style={{ color: 'var(--tx)' }}>
                  <span aria-hidden className="h-2 w-2 shrink-0 rounded-full" style={{ background: old ? 'var(--tx-3)' : toneColor(meta.tone) }} />
                  {old ? `Last seen: ${meta.label}` : meta.label}
                </div>
                <div className={old || errs.status ? 'text-base font-medium' : ''} style={{ color: old || errs.status ? 'var(--st-warning)' : 'var(--tx-3)' }}>
                  {age == null ? 'time of reading unknown' : `${old ? 'Old: read' : 'read'} ${agoText(age)}`}
                  {old && age != null ? `, ${stamp(readAt)}` : ''}
                </div>
              </div>
            </div>
          ) : errs.status ? (
            <p className="text-base font-medium" style={{ color: 'var(--st-error)' }}>Could not read the Mac's status. No figure is shown.</p>
          ) : (
            <Skeleton height={44} className="w-56" />
          )}
          <div className="draw-figures text-[12.5px]" style={{ color: 'var(--tx-2)' }}>{old && figures.length ? 'Then: ' : ''}{figures.join(' · ')}</div>
        </div>

        {nothing ? (
          <p className="py-10 text-center text-base" style={{ color: 'var(--st-error)' }}>Could not read the history, so no line is drawn.</p>
        ) : rowsHours == null && !chartPts.length ? (
          <Skeleton height={260} />
        ) : (
          <div className="-mx-2 sm:mx-0">
            <BandDrawing
              pts={chartPts}
              from={from}
              to={to}
              band={band}
              measure={measure}
              old={old}
              partial={short}
              gapLabel={gapLabel}
              className="h-[248px] sm:h-[320px] xl:h-[400px]"
            />
          </div>
        )}

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <Segmented label="What the line shows" options={MEASURES} value={measure} onChange={setMeasure} />
          <p className="text-[12.5px]" style={{ color: errs.data ? 'var(--st-error)' : 'var(--tx-3)' }} aria-live="polite">
            {readFailed ?? (loading ? 'Loading this range…' : measure === 'pct' ? `${limits} Drag to measure.` : 'Drag to measure a span.')}
          </p>
        </div>

        <div className="mt-6">
          {newestHealth ? (
            <>
              <div className="draw-figures link-room mb-1 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-[12.5px]" style={{ color: 'var(--tx-2)' }}>
                <h2 className="text-base font-semibold" style={{ color: 'var(--tx)' }}>
                  {status?.rawHealthPct == null ? 'Health' : old ? `Health ${status.rawHealthPct}% when last read` : `Health now ${status.rawHealthPct}%`}
                </h2>
                <span className="flex flex-wrap items-center gap-x-4">
                  <Key color="var(--chart-4)">{newestHealth.raw != null ? 'True (gauge)' : 'Gauge health not read'}</Key>
                  <Key color="var(--chart-5)">Apple{newestHealth.apple != null ? ` ${newestHealth.apple}%` : ' not read'}</Key>
                </span>
                <span style={{ color: 'var(--tx-3)' }}>
                  {status?.cycles != null ? `${status.cycles} cycles · ` : ''}last snapshot {day(newestHealth.t)} ·{' '}
                  <Link to="/health" className="touch-link whitespace-nowrap underline" style={{ color: 'var(--accent-dark)' }}>all of it</Link>
                </span>
              </div>
              <HealthCurve pts={healthPts} show={SMALL_HEALTH} className="h-[112px]" />
            </>
          ) : (
            <p className="text-sm" style={{ color: 'var(--tx-3)' }}>
              {errs.data ? 'Could not read the health history.' : 'No health snapshot yet. One is saved after each completed band cycle.'}
            </p>
          )}
        </div>
      </Card>

      {dayStats && (
        <p className="draw-figures px-1 text-sm leading-6" style={{ color: 'var(--tx-2)' }}>
          <b style={{ color: 'var(--tx)' }}>Last 24 hours</b> ({durText(dayStats.coveredMs)} with readings): {dayTurns} band {dayTurns === 1 ? 'cycle' : 'cycles'},
          charge {dayStats.minPct} to {dayStats.maxPct}%, {dayStats.whOut.toFixed(0)} Wh out of the battery
          {dayStats.maxTemp != null ? `, ${dayStats.minTemp} to ${dayStats.maxTemp} °C` : ''}.
          {errs.data ? ' As last read; the newest read failed.' : ''}
        </p>
      )}

      {readOnly && (
        <p className="px-1 text-[12.5px]" style={{ color: 'var(--tx-3)' }}>
          No direct control here, on purpose: <Link to="/settings" className="touch-link underline" style={{ color: 'var(--accent-dark)' }}>Settings</Link> can only queue a request, and the Mac decides.
        </p>
      )}
    </div>
  );
}

function Notice({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <Card className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm" style={{ color: 'var(--tx)' }} aria-live="polite">{children}</p>
      {action}
    </Card>
  );
}

function NoticeButton({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="touch-tall min-h-9 rounded-lg border px-3 text-xs font-semibold"
      style={{ borderColor: 'var(--card-border)', color: 'var(--tx)' }}>
      {children}
    </button>
  );
}
