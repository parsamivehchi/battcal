// D1 stores timestamps as UTC ISO text with no timezone suffix
// (e.g. 2026-12-31T10:01:00.000). Clients may send a trailing Z or an offset;
// strip those on write and on query bounds so string comparison stays valid.

export function toD1Time(value) {
  if (value == null || value === '') return null;
  let s = String(value).trim();
  if (!s) return null;
  s = s.replace(/Z$/i, '').replace(/[+-]\d{2}:\d{2}$/, '');
  if (/^\d{4}-\d{2}-\d{2} /.test(s)) s = s.replace(' ', 'T');
  return s;
}

export function utcNowD1() {
  return new Date().toISOString().replace(/Z$/, '');
}

// Parse a stored or inbound timestamp as UTC when it has no zone suffix.
export function parseUtcMs(value) {
  if (value == null || value === '') return NaN;
  const s = String(value).trim();
  if (!s) return NaN;
  if (/Z$/i.test(s) || /[+-]\d{2}:\d{2}$/.test(s)) return new Date(s).getTime();
  const iso = /^\d{4}-\d{2}-\d{2} /.test(s) ? s.replace(' ', 'T') : s;
  return new Date(`${iso}Z`).getTime();
}
