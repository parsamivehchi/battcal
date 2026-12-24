import { useMemo, useState } from 'react';
import { useData } from '../data/data-context';
import { Card, Skeleton } from '../kit/ui';
import { EVENT_WORD, parseLog, type EventKind } from '../lib/log';
import { nearest } from '../lib/band';
import { useWidth } from '../components/draw/TimeChart';
import { day, stamp } from '../components/draw/bits';
import { niceTimeTicks, tickLabels } from '../chartUtils';

const LANES: EventKind[] = ['drain', 'charge', 'control', 'other'];
const COLOR: Record<EventKind, string> = {
  drain: 'var(--chart-3)', charge: 'var(--st-success)', control: 'var(--st-info)', other: 'var(--tx-3)',
};

export function Activity() {
  const { log, errs, rowsHours } = useData();
  const events = useMemo(() => parseLog(log), [log]);
  const [picked, setPicked] = useState<number | null>(null); // event id
  const [setRef, { w }, ref] = useWidth<HTMLDivElement>();

  const lanes = LANES.filter((k) => events.some((e) => e.kind === k));
  const at = events.findIndex((e) => e.id === picked);
  const current = at >= 0 ? events[at] : events[events.length - 1];
  const from = events[0]?.t ?? 0;
  const to = events[events.length - 1]?.t ?? 1;
  const span = to - from || 1;
  const left = 66;
  const pw = Math.max(10, w - left - 8);
  const x = (t: number) => left + ((t - from) / span) * pw;
  const h = lanes.length * 28 + 24;
  const ticks = niceTimeTicks(from, to);
  const every = Math.max(1, Math.ceil(ticks.length / Math.max(2, Math.floor(pw / 70))));
  const labelled = ticks.filter((_, i) => i % every === 0);
  const tickText = tickLabels(labelled, span);

  const pick = (id: number, reveal: boolean) => {
    setPicked(id);
    if (reveal) document.getElementById(`ev-${id}`)?.scrollIntoView({ block: 'nearest' });
  };
  // The nearest event in time, preferring the lane under the pointer.
  const under = (clientX: number, clientY: number) => {
    const box = ref.current!.getBoundingClientRect();
    const lane = lanes[Math.floor((clientY - box.top) / 28)];
    const list = events.filter((e) => e.kind === lane);
    const pool = list.length ? list : events;
    return pool[nearest(pool, from + ((clientX - box.left - left) / pw) * span)]?.id;
  };

  const newestFirst = [...events].reverse();

  return (
    <div className="animate-page-enter space-y-3">
      <h1 className="text-[22px] font-semibold tracking-tight sm:text-[28px]" style={{ color: 'var(--tx)' }}>Activity</h1>

      {!events.length ? (
        <Card>
          {errs.data ? <p className="text-base" style={{ color: 'var(--st-error)' }}>Could not read the engine log.</p>
            : rowsHours == null ? <Skeleton height={160} />
              : <p className="text-sm" style={{ color: 'var(--tx-3)' }}>No events logged yet.</p>}
        </Card>
      ) : (
        <>
          <Card>
            <p className="draw-figures text-base font-semibold" style={{ color: 'var(--tx)' }} aria-live="polite">
              <span style={{ color: COLOR[current.kind] }} aria-hidden>● </span>{current.text}
            </p>
            <p className="mb-3 text-[12.5px]" style={{ color: errs.data ? 'var(--st-error)' : 'var(--tx-3)' }}>
              {/* The log has no time zone, so no age is worked out from it. */}
              {day(current.t)}, {current.time} on the Mac's clock
              {errs.data ? '. The newest read from the Mac failed.' : picked == null ? '. The newest event.' : ''}
            </p>
            <div
              ref={setRef}
              className="draw"
              style={{ height: h }}
              tabIndex={0}
              role="group"
              aria-label={`${events.length} engine events from ${stamp(from)} to ${stamp(to)}. Left and right arrows step through them.`}
              onPointerMove={(e) => { if (e.pointerType === 'mouse') { const id = under(e.clientX, e.clientY); if (id != null) pick(id, false); } }}
              onPointerDown={(e) => { const id = under(e.clientX, e.clientY); if (id != null) pick(id, true); }}
              onKeyDown={(e) => {
                const step = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
                if (e.key === 'Escape') setPicked(null);
                if (!step) return;
                e.preventDefault();
                const next = events[Math.min(events.length - 1, Math.max(0, (at >= 0 ? at : events.length - 1) + step))];
                pick(next.id, true);
              }}
            >
              {w > 0 && (
                <svg viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
                  {lanes.map((k, i) => (
                    <g key={k}>
                      <line x1={left} x2={left + pw} y1={i * 28 + 14} y2={i * 28 + 14} stroke="var(--card-border)" />
                      <text x={0} y={i * 28 + 18} style={{ fill: 'var(--tx-2)' }}>{EVENT_WORD[k]}</text>
                    </g>
                  ))}
                  <g className="draw-first">
                    {events.map((e) => (
                      <rect key={e.id} x={x(e.t) - 1.5} y={lanes.indexOf(e.kind) * 28 + 6} width={3} height={16} rx={1.5} fill={COLOR[e.kind]} />
                    ))}
                  </g>
                  <line x1={x(current.t)} x2={x(current.t)} y1={0} y2={h - 22} stroke="var(--tx-2)" />
                  <rect x={x(current.t) - 3.5} y={lanes.indexOf(current.kind) * 28 + 3} width={7} height={22} rx={3.5} fill={COLOR[current.kind]} stroke="var(--card)" strokeWidth={2} />
                  {labelled.map((t, i) => (
                    <text key={t} x={Math.min(Math.max(x(t), left + 16), left + pw - 16)} y={h - 5} textAnchor="middle">{tickText[i]}</text>
                  ))}
                </svg>
              )}
            </div>
          </Card>

          <Card pad={false} className="overflow-hidden">
            <div className="draw-figures max-h-[55vh] overflow-y-auto scrollbar-slim" tabIndex={0} role="region" aria-label="Events, newest first">
              {newestFirst.map((e, i) => (
                <div key={e.id}>
                  {e.day !== newestFirst[i - 1]?.day && (
                    <h2 className="sticky top-0 px-4 py-2 text-[12.5px] font-semibold sm:px-5" style={{ background: 'var(--card)', color: 'var(--tx-3)' }}>
                      {day(e.t)}
                    </h2>
                  )}
                  <button
                    id={`ev-${e.id}`}
                    type="button"
                    onClick={() => pick(e.id, false)}
                    aria-pressed={e.id === current.id}
                    className="touch-tall flex w-full items-baseline gap-3 px-4 py-1.5 text-left text-[13.5px] hover:bg-card-hover sm:px-5"
                    style={{ color: 'var(--tx)', background: e.id === current.id ? 'color-mix(in srgb, var(--accent) 12%, transparent)' : undefined }}
                  >
                    <span className="shrink-0" style={{ color: 'var(--tx-3)' }}>{e.time}</span>
                    <span aria-hidden className="h-2 w-2 shrink-0 translate-y-[-1px] rounded-full" style={{ background: COLOR[e.kind] }} />
                    <span className="min-w-0 break-words">{e.text}</span>
                  </button>
                </div>
              ))}
            </div>
          </Card>
        </>
      )}
    </div>
  );
}
