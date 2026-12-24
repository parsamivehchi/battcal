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

export function Key({ color, shape = 'line', children }: { color: string; shape?: 'line' | 'solid' | 'hollow' | 'hair'; children: ReactNode }) {
  const look =
    shape === 'solid' ? { height: 8, background: color }
      : shape === 'hollow' ? { height: 8, border: `1.5px solid ${color}` }
        : shape === 'hair' ? { height: 2, background: color }
          : { height: 3, borderRadius: 2, background: color };
  return (
    <span className="inline-flex items-center gap-1.5">
      <span aria-hidden style={{ width: 14, display: 'inline-block', ...look }} />
      {children}
    </span>
  );
}
