// Small shared pieces of the drawings.
import { useEffect, useState, type ReactNode } from 'react';
import './draw.css';

// The clock behind every "read N minutes ago".
export function useNow(every = 15000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), every);
    return () => clearInterval(id);
  }, [every]);
  return now;
}

export const stamp = (t: number) =>
  new Date(t).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });

export const day = (t: number) =>
  new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });

export const fullStamp = (t: number) =>
  `${day(t)}, ${new Date(t).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', hour12: false })}`;

export function Key({ color, shape = 'line', children }: { color: string; shape?: 'line' | 'solid' | 'hollow' | 'hair' | 'hatch'; children: ReactNode }) {
  const look =
    shape === 'solid' ? { height: 8, background: color }
      : shape === 'hollow' ? { height: 8, border: `1.5px solid ${color}` }
        : shape === 'hair' ? { height: 2, background: color }
          : shape === 'hatch' ? { height: 10, background: `repeating-linear-gradient(45deg, ${color} 0 2px, transparent 2px 5px)` }
          : { height: 3, borderRadius: 2, background: color };
  return (
    <span className="inline-flex items-center gap-1.5">
      <span aria-hidden style={{ width: 14, display: 'inline-block', ...look }} />
      {children}
    </span>
  );
}
