// Engine log lines ("YYYY-MM-DD HH:MM:SS text", local time of the Mac) to events.
export type EventKind = 'drain' | 'charge' | 'control' | 'other';

export interface LogEvent { id: number; t: number; time: string; day: string; text: string; kind: EventKind }

export const EVENT_WORD: Record<EventKind, string> = { drain: 'Drain', charge: 'Charge', control: 'Controls', other: 'Other' };

export function eventKind(text: string): EventKind {
  // Pauses, schedule and start-up lines also say "charging" or "drain", so they are read first.
  if (/PAUSED|RESUMED|^schedule|^mode switched|engine started|^benchmark break/.test(text)) return 'control';
  if (/drain/i.test(text)) return 'drain';
  if (/charg|hold/i.test(text)) return 'charge';
  return 'other';
}

// Oldest first, as the log is written. A line without a date is dropped.
export function parseLog(lines: string[]): LogEvent[] {
  const out: LogEvent[] = [];
  lines.forEach((line, id) => {
    const m = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}(?::\d{2})?) (.*)$/.exec(line);
    if (!m) return;
    const t = new Date(`${m[1]}T${m[2]}`).getTime();
    if (!Number.isFinite(t)) return;
    out.push({ id, t, day: m[1], time: m[2].slice(0, 5), text: m[3], kind: eventKind(m[3]) });
  });
  return out;
}
