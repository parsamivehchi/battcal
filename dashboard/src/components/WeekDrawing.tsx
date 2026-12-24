// When the engine may cycle: seven days across 24 hours. Press a day to read it.
import { useState } from 'react';
import type { Schedule } from '../data/types';
import { weekOf, type WeekDay } from '../lib/week';

const clock = (h: number) => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.round((h % 1) * 60)).padStart(2, '0')}`;

const say = (d: WeekDay) =>
  d.from == null ? `${d.name}: no cycling, charges to 100% like a stock Mac.`
    : d.from === 0 && d.to === 24 ? `${d.name}: cycling may run all day.`
      : `${d.name}: cycling ${clock(d.from)} to ${clock(d.to!)}, normal charging the rest of the day.`;

export function WeekDrawing({ schedule }: { schedule?: Schedule }) {
  const [on, setOn] = useState<number | null>(null);
  const week = weekOf(schedule);
  if (!week) return null;
  return (
    <div className="draw-figures">
      {week.map((d, i) => (
        <button
          key={d.name}
          type="button"
          onClick={() => setOn(i)}
          onPointerEnter={() => setOn(i)}
          onFocus={() => setOn(i)}
          aria-label={say(d)}
          className="touch-tall flex min-h-7 w-full items-center gap-3 rounded-md px-1 text-[12.5px] hover:bg-card-hover"
          style={{ color: on === i ? 'var(--tx)' : 'var(--tx-3)' }}
        >
          <span className="w-8 text-left">{d.name}</span>
          <span className="relative h-3 flex-1 rounded-full" style={{ background: 'var(--card-hover)' }}>
            {d.from != null && (
              <span className="absolute inset-y-0 rounded-full"
                style={{ left: `${(d.from / 24) * 100}%`, width: `${((d.to! - d.from) / 24) * 100}%`, background: 'var(--accent)', opacity: on == null || on === i ? 1 : 0.5 }} />
            )}
          </span>
        </button>
      ))}
      <div className="flex justify-between pl-[48px] pr-1 text-[12.5px]" style={{ color: 'var(--tx-3)' }} aria-hidden>
        <span>00:00</span><span>06:00</span><span>12:00</span><span>18:00</span><span>24:00</span>
      </div>
      <p className="mt-2 text-[13.5px]" style={{ color: 'var(--tx-2)' }} aria-live="polite">
        {on != null ? say(week[on]) : schedule?.enabled
          ? (schedule.inWindow == null ? 'Times are on the Mac’s clock.' : schedule.inWindow ? 'Inside work hours now.' : 'Off hours now: charging normally.')
          : 'No work schedule is set.'}
      </p>
    </div>
  );
}
