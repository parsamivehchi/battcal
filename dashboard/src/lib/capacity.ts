// The Genius Bar scale: where a percentage sits, and what to say about the 80% line.
export const APPLE_LINE = 80;

export function percentOf(v: unknown): number | null {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v.replace('%', '').trim() || NaN) : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function scaleFloor(values: Array<number | null>): number {
  const have = values.filter((v): v is number => v != null);
  return Math.floor((Math.min(APPLE_LINE, ...have) - 5) / 5) * 5;
}

export function lineFinding(apple: number | null): string {
  if (apple == null) return 'macOS capacity has not been read.';
  const d = +(apple - APPLE_LINE).toFixed(1);
  return d > 0
    ? `macOS says ${apple}%, ${d} points above the ${APPLE_LINE}% line.`
    : `macOS says ${apple}%, ${d === 0 ? 'on' : `${-d} points under`} the ${APPLE_LINE}% line.`;
}
