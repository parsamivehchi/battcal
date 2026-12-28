// The work schedule as seven days of 24 hours. Days are ISO (1 = Monday), times HHMM.
export const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export const hoursOf = (hhmm: string | undefined): number | null => {
  const m = /^(\d{2}):?(\d{2})$/.exec(hhmm ?? '');
  return m ? Number(m[1]) + Number(m[2]) / 60 : null;
};

export interface WeekDay { name: string; from: number | null; to: number | null }

// With no schedule the engine may cycle all day, every day. null hours = outside the window.
export function weekOf(s: { enabled: boolean; days?: number[]; start?: string; end?: string } | undefined): WeekDay[] | null {
  if (!s) return null;
  const from = hoursOf(s.start), to = hoursOf(s.end);
  if (s.enabled && (from == null || to == null)) return null;
  return DAY_NAMES.map((name, i) => {
    if (!s.enabled) return { name, from: 0, to: 24 };
    return (s.days ?? []).includes(i + 1) ? { name, from, to } : { name, from: null, to: null };
  });
}
