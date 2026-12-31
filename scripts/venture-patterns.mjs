// Patterns for commercial side ventures that must not appear in this public repo
// or in anything it ships to a browser. Names are assembled from fragments so this
// file itself is not a directory of those ventures.
const tok = (...parts) => parts.join('');

export const VENTURE_PATTERNS = [
  new RegExp(tok('pr', 'sa'), 'i'),
  new RegExp(tok('pm', 'cdn\\.me'), 'i'),
  new RegExp(tok('squar', 'ed'), 'i'),
  new RegExp(tok('heat', 'map\\s*fin', 'ance'), 'i'),
  new RegExp(tok('heat', 'mapfin', 'ance'), 'i'),
  new RegExp(tok('san', 'key\\.it'), 'i'),
  new RegExp(tok('san', 'key\\s+it'), 'i'),
  new RegExp(tok('three', 'nplus', 'one'), 'i'),
  new RegExp(tok('3n', '\\+1')),
  new RegExp(tok('bmp\\.', 'engineering'), 'i'),
  new RegExp(tok('bmp\\s+', 'engineering'), 'i'),
  new RegExp(tok('tesla', 'pnw\\.com'), 'i'),
  new RegExp(tok('tesla', 'fsd\\.ca'), 'i'),
  new RegExp(tok('rela', 'ted\\.ca'), 'i'),
];

const BASE64_DATA = /data:[^;]+;base64,[A-Za-z0-9+/=\s]+/g;

export function ventureHits(text) {
  const cleaned = String(text).replace(BASE64_DATA, '');
  const hits = [];
  for (const re of VENTURE_PATTERNS) {
    re.lastIndex = 0;
    if (re.test(cleaned)) hits.push(re.source);
  }
  return hits;
}
