// One SVG time drawing that answers the pointer: hover or tap reads a moment, a drag reads
// a span, arrow keys do both (Shift extends), Escape lets go. No chart library.
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { nearest, type Kind, type Span } from '../../lib/band';
import { niceTimeTicks, tickLabels, type Scale } from '../../chartUtils';
import './draw.css';

export const KIND_COLOR: Record<Kind, string> = {
  charging: 'var(--st-success)',
  draining: 'var(--chart-3)',
  resting: 'var(--tx-3)',
};

export interface Line {
  id: string;
  color: string;
  runs: Array<Array<{ t: number; v: number }>>;
  width?: number;
  dash?: string;
  fill?: boolean;
  dots?: boolean;
  step?: boolean;
}

export interface Ref { v: number; label: string; color?: string }

export interface Marker { t: number; v: number; color: string; text?: string }

// The element's size, also when it only appears once the data has arrived.
export function useWidth<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  const [el, setEl] = useState<T | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const set = useCallback((node: T | null) => { ref.current = node; setEl(node); }, []);
  useLayoutEffect(() => {
    if (!el) return;
    const read = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return [set, size, ref] as const;
}

export function TimeChart({
  from, to, y, lines, samples, label, className, card, spanCard,
  band, refs = [], gaps = [], gapLabel = 'no readings', ribbon, end, yFmt = String, axis = true,
}: {
  from: number;
  to: number;
  y: Scale;
  lines: Line[];
  samples: number[];           // the moments the pointer and the keys can stop on
  label: string;               // read out instead of the picture
  className?: string;          // sets the height
  card: (i: number) => ReactNode;
  spanCard?: (a: number, b: number) => ReactNode;
  band?: { low: number; high: number };
  refs?: Ref[];
  gaps?: Span[];
  gapLabel?: string | ((g: Span) => string);
  ribbon?: Array<{ kind: Kind; from: number; to: number }>;
  end?: Marker | null;
  yFmt?: (v: number) => string;
  axis?: boolean;
}) {
  const [setRef, { w, h }, ref] = useWidth<HTMLDivElement>();
  const [at, setAt] = useState<number | null>(null);   // the moment being read
  const [sel, setSel] = useState<number | null>(null); // where a span started
  const drag = useRef<{ x: number; t: number } | null>(null);
  const hatch = useId();
  const root = useRef<HTMLDivElement>(null);
  const away = useRef<{ x: number; y: number } | null>(null); // a press that began elsewhere

  // A tap elsewhere lets go; a scroll does not. It waits until the click has landed, so
  // nothing under the finger moves first when the card below the drawing goes away.
  const reading = at != null;
  useEffect(() => {
    if (!reading) return;
    let timer = 0;
    const press = (e: globalThis.PointerEvent) => {
      away.current = root.current?.contains(e.target as Node) ? null : { x: e.clientX, y: e.clientY };
    };
    const lift = (e: globalThis.PointerEvent) => {
      const a = away.current;
      if (!a) return;
      if (Math.hypot(e.clientX - a.x, e.clientY - a.y) > 8) { away.current = null; return; }
      timer = window.setTimeout(() => { away.current = null; setAt(null); setSel(null); }, 60);
    };
    const scrolled = () => { away.current = null; };
    document.addEventListener('pointerdown', press, true);
    document.addEventListener('pointerup', lift, true);
    document.addEventListener('pointercancel', scrolled, true);
    return () => {
      window.clearTimeout(timer);
      away.current = null;
      document.removeEventListener('pointerdown', press, true);
      document.removeEventListener('pointerup', lift, true);
      document.removeEventListener('pointercancel', scrolled, true);
    };
  }, [reading]);

  const left = 34;
  const right = end ? 46 : 8;
  const ribbonH = ribbon ? 18 : 0;
  const bottom = (axis ? 22 : 4) + ribbonH;
  const top = 10;
  const pw = Math.max(10, w - left - right);
  const ph = Math.max(10, h - top - bottom);
  const span = to - from || 1;
  const x = (t: number) => left + ((t - from) / span) * pw;
  const [lo, hi] = y.domain;
  const yy = (v: number) => top + (1 - (v - lo) / (hi - lo || 1)) * ph;

  // A moment that has scrolled out of the window is let go.
  const shown = at != null && at >= from && at <= to && samples.length ? nearest(samples.map((t) => ({ t })), at) : -1;
  const anchor = sel != null && shown >= 0 ? nearest(samples.map((t) => ({ t })), sel) : -1;
  const spanning = anchor >= 0 && anchor !== shown && !!spanCard;

  const timeAt = (clientX: number) => {
    const box = ref.current!.getBoundingClientRect();
    return from + ((clientX - box.left - left) / pw) * span;
  };
  const snap = (t: number) => (samples.length ? samples[nearest(samples.map((s) => ({ t: s })), t)] : null);

  const down = (e: PointerEvent) => {
    const t = snap(timeAt(e.clientX));
    if (t == null) return;
    drag.current = { x: e.clientX, t };
    setSel(null);
    setAt(t);
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const move = (e: PointerEvent) => {
    const d = drag.current;
    if (!d && (e.pointerType !== 'mouse' || sel != null)) return;
    const t = snap(timeAt(e.clientX));
    if (t == null) return;
    if (d && spanCard && Math.abs(e.clientX - d.x) > 6) setSel(d.t);
    setAt(t);
  };
  const up = () => { drag.current = null; };
  // The browser took the finger for a scroll: nothing was picked, unless a span already was.
  const cancel = () => { drag.current = null; if (sel == null) setAt(null); };
  const leave = (e: PointerEvent) => { if (e.pointerType === 'mouse' && !drag.current && sel == null) setAt(null); };

  const key = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { setAt(null); setSel(null); return; }
    const step = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0;
    const jump = e.key === 'Home' ? 0 : e.key === 'End' ? samples.length - 1 : null;
    if ((!step && jump == null) || !samples.length) return;
    e.preventDefault();
    const cur = shown >= 0 ? shown : samples.length - 1;
    const by = step * Math.max(1, Math.round(samples.length / 120));
    const next = jump ?? Math.min(samples.length - 1, Math.max(0, shown >= 0 ? cur + by : cur));
    if (e.shiftKey && spanCard) { if (sel == null) setSel(samples[cur]); }
    else setSel(null);
    setAt(samples[next]);
  };

  const path = (pts: Array<{ t: number; v: number }>, step?: boolean) =>
    pts.map((p, i) => `${i ? (step ? `H${x(p.t).toFixed(1)}V` : 'L') : 'M'}${i && step ? '' : `${x(p.t).toFixed(1)},`}${yy(p.v).toFixed(1)}`).join('');

  const ticks = niceTimeTicks(from, to);
  const every = Math.max(1, Math.ceil(ticks.length / Math.max(2, Math.floor(pw / 64))));
  const labelled = ticks.filter((_, i) => i % every === 0);
  const tickText = tickLabels(labelled, span);
  const cardX = shown >= 0 ? x(samples[shown]) : 0;
  // On a narrow drawing the span card would cover what was picked, so it sits under it, in
  // the page, and pushes the legend down. Never above: that is where the reading's age is.
  const below = spanning && w < 420;

  const content = shown < 0 ? null
    : spanning ? spanCard!(Math.min(samples[anchor], samples[shown]), Math.max(samples[anchor], samples[shown])) : card(shown);

  return (
    <div ref={root}>
    <div
      ref={setRef}
      className={`draw ${className ?? ''}`}
      tabIndex={0}
      role="group"
      aria-label={`${label} Arrow keys read it; hold Shift to measure a span.`}
      onKeyDown={key}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={cancel}
      onPointerLeave={leave}
      onBlur={() => { if (!away.current) { setAt(null); setSel(null); } }}
    >
      {w > 0 && (
        <svg viewBox={`0 0 ${w} ${h}`} aria-hidden="true">
          <defs>
            <pattern id={hatch} width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <line x1="0" y1="0" x2="0" y2="7" stroke="var(--card-border)" strokeWidth="2" />
            </pattern>
          </defs>
          {band && (
            <rect x={left} width={pw} y={yy(band.high)} height={Math.max(0, yy(band.low) - yy(band.high))}
              fill="color-mix(in srgb, var(--accent) 9%, transparent)" />
          )}
          {gaps.map((g) => {
            const gx = x(g.from);
            const gw = Math.max(0, x(g.to) - gx);
            const text = typeof gapLabel === 'string' ? gapLabel : gapLabel(g);
            return (
              <g key={g.from}>
                <rect x={gx} y={top} width={gw} height={ph} fill={`url(#${hatch})`} opacity={0.55} />
                {gw > text.length * 6.6 + 16 && (
                  <text x={gx + gw / 2} y={top + ph / 2} textAnchor="middle">{text}</text>
                )}
              </g>
            );
          })}
          {y.ticks.map((v) => (
            <g key={v}>
              <line x1={left} x2={left + pw} y1={yy(v)} y2={yy(v)} stroke="var(--card-border)" strokeDasharray="2 4" />
              <text x={left - 6} y={yy(v) + 4} textAnchor="end">{yFmt(v)}</text>
            </g>
          ))}
          {band && [band.high, band.low].map((v, i) => (
            <g key={v}>
              <line x1={left} x2={left + pw} y1={yy(v)} y2={yy(v)} stroke="var(--accent)" strokeWidth={1} />
              <text x={left + 6} y={yy(v) + (i ? 15 : -5)} style={{ fill: 'var(--tx-2)' }}>
                {i ? 'lower' : 'upper'} limit {v}%
              </text>
            </g>
          ))}
          {refs.map((r) => (
            <g key={r.label}>
              <line x1={left} x2={left + pw} y1={yy(r.v)} y2={yy(r.v)} stroke={r.color ?? 'var(--tx-3)'} strokeDasharray="5 4" />
              <text x={left + 6} y={yy(r.v) - 5} style={{ fill: 'var(--tx-2)' }}>{r.label}</text>
            </g>
          ))}
          <g className="draw-first">
            {lines.map((l) => (
              <g key={l.id}>
                {l.runs.map((run) => (
                  <g key={run[0].t}>
                    {l.fill && run.length > 1 && (
                      <path d={`${path(run)}L${x(run[run.length - 1].t).toFixed(1)},${top + ph}L${x(run[0].t).toFixed(1)},${top + ph}Z`}
                        fill={l.color} opacity={0.12} />
                    )}
                    <path d={path(run, l.step)} fill="none" stroke={l.color} strokeWidth={l.width ?? 2}
                      strokeDasharray={l.dash} strokeLinejoin="round" strokeLinecap="round" />
                    {(l.dots || run.length === 1) && run.map((p) => <circle key={p.t} cx={x(p.t)} cy={yy(p.v)} r={3} fill={l.color} />)}
                  </g>
                ))}
              </g>
            ))}
          </g>
          {ribbon?.map((r) => {
            const rx = x(r.from);
            const rw = Math.max(1, x(r.to) - rx);
            const base = top + ph + 6;
            // Filled, hollow and hairline: told apart without colour.
            if (r.kind === 'charging') return <rect key={r.from} x={rx} y={base} width={rw} height={8} fill={KIND_COLOR.charging} />;
            if (r.kind === 'draining') return <rect key={r.from} x={rx} y={base + 0.75} width={rw} height={6.5} fill="none" stroke={KIND_COLOR.draining} strokeWidth={1.5} />;
            return <rect key={r.from} x={rx} y={base + 3} width={rw} height={2} fill={KIND_COLOR.resting} />;
          })}
          {axis && labelled.map((t, i) => (
            <text key={t} x={Math.min(Math.max(x(t), left + 16), left + pw - 16)} y={h - 5} textAnchor="middle">
              {tickText[i]}
            </text>
          ))}
          {end && end.t >= from && (
            <g>
              <circle cx={x(end.t)} cy={yy(end.v)} r={5} fill={end.color} stroke="var(--card)" strokeWidth={2} />
              {end.text && (
                <text x={x(end.t) + 9} y={yy(end.v) + 5} style={{ fill: 'var(--tx)', fontSize: 14, fontWeight: 600 }}>{end.text}</text>
              )}
            </g>
          )}
          {spanning && (
            <rect x={x(Math.min(samples[anchor], samples[shown]))} y={top}
              width={Math.abs(x(samples[shown]) - x(samples[anchor]))} height={ph}
              fill="color-mix(in srgb, var(--accent) 16%, transparent)" stroke="var(--accent)" />
          )}
          {shown >= 0 && (
            <line x1={cardX} x2={cardX} y1={top} y2={top + ph} stroke="var(--tx-2)" strokeWidth={1} />
          )}
          {shown >= 0 && lines.map((l) => {
            const p = l.runs.flat().find((q) => q.t === samples[shown]);
            return p ? <circle key={l.id} cx={cardX} cy={yy(p.v)} r={4} fill={l.color} stroke="var(--card)" strokeWidth={2} /> : null;
          })}
        </svg>
      )}
      <div aria-live="polite">
        {shown >= 0 && !below && (
          <div
            className="draw-card"
            style={cardX > w / 2 ? { right: Math.max(0, w - cardX + 10) } : { left: cardX + 10 }}
          >
            {content}
          </div>
        )}
      </div>
    </div>
    <div aria-live="polite">
      {below && <div className="draw-card draw-card-below">{content}</div>}
    </div>
    </div>
  );
}
