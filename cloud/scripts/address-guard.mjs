// Fails when an email address is in anything this site sends to a browser: the built scripts,
// pages and data, public/, and what the built server answers on its public routes.
// Run after the build: node scripts/address-guard.mjs   (npm run guard:addresses builds first)
// Server-only code is not scanned on purpose: it never leaves the server.
import { spawn } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { join } from 'node:path';

const ROOT = process.env.GUARD_ROOT || '.';
const allowed = () => false;
const ROUTES = ['/battcal', '/battcal/login', '/battcal/robots.txt', '/battcal/manifest.webmanifest', '/battcal/this-page-is-not-there'];
const REDIRECTS = {};

const ADDRESS = /[A-Za-z0-9._+-]+@(?:[A-Za-z0-9-]+\.)+[A-Za-z]{2,24}/g;
const TEXT = /\.(html|rsc|body|meta|js|mjs|css|json|txt|xml|svg|webmanifest|map|md)$/;

function addresses(raw) {
  const text = raw
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)))
    .replace(/\\u0040|\\x40|%40|&commat;/gi, '@');
  // React puts comment marks between {name}@{domain}, and inline tags can split one the same way.
  // Both readings are searched: stripping alone could swallow one inside minified code.
  const joined = text.replace(/<!--[^<>]{0,40}-->|<\/?(?:span|b|i|em|strong|wbr)\b[^<>]{0,200}>/g, '');
  return [...(text.match(ADDRESS) || []), ...(joined.match(ADDRESS) || [])].filter((a) => {
    const domain = a.split('@')[1].toLowerCase();
    if (/^(\d|(.*\.)?example\.(com|org|net)$)/.test(domain)) return false;
    if (/\.(png|jpe?g|svg|webp|avif|js|mjs|css|woff2?)$/.test(domain)) return false;
    return !allowed(a.toLowerCase());
  });
}

const bad = [];
let read = 0;
function check(where, text) {
  read += 1;
  // The address itself is not printed: a test log must not become one more place that holds it.
  for (const a of new Set(addresses(text))) bad.push(`${where}: an address at @${a.split('@')[1]}`);
}

function walk(dir, keep) {
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, keep);
    else if (keep.test(name)) check(path, readFileSync(path, 'utf8'));
  }
}

if (!existsSync(join(ROOT, '.next/BUILD_ID'))) {
  console.error('address-guard: no build found, run next build first');
  process.exit(2);
}
walk(join(ROOT, '.next/static'), TEXT);
walk(join(ROOT, '.next/server/app'), /\.(html|rsc|body|meta)$/);
walk(join(ROOT, '.next/server/pages'), /\.(html|json)$/);
walk(join(ROOT, 'public'), TEXT);

// What the server writes at request time is not in those folders, so ask it.
const port = await new Promise((resolve) => {
  const s = createServer().listen(0, () => {
    const { port: p } = s.address();
    s.close(() => resolve(p));
  });
});
const server = spawn(process.execPath, [createRequire(join(process.cwd(), ROOT, 'package.json')).resolve('next/dist/bin/next'), 'start', '-p', String(port)], {
  cwd: ROOT,
  stdio: 'ignore',
});
// Ask as a browser does, so that private pages answer with their real redirects and sign-in cards.
const BROWSER = { accept: 'text/html,application/xhtml+xml,*/*;q=0.8' };
const failures = [];
const statuses = [];
try {
  const base = `http://localhost:${port}`;
  let up = false;
  for (let i = 0; i < 100 && !up; i += 1) {
    up = await fetch(`${base}/robots.txt`, { redirect: 'manual' }).then(() => true, () => false);
    if (!up) await new Promise((r) => setTimeout(r, 200));
  }
  if (!up) throw new Error('the built server did not start');
  for (const route of ROUTES) {
    const res = await fetch(base + route, { redirect: 'manual', headers: BROWSER, signal: AbortSignal.timeout(20000) });
    check(`served ${route} (headers)`, [...res.headers].join('\n'));
    check(`served ${route}`, await res.text());
    // An error page proves nothing about the page that should be there.
    if (res.status >= 500) failures.push(`${route} answers ${res.status}, so it was not checked`);
    statuses.push(`${route} ${res.status}`);
  }
  for (const [route, target] of Object.entries(REDIRECTS)) {
    const res = await fetch(base + route, { redirect: 'manual', headers: BROWSER, signal: AbortSignal.timeout(20000) });
    if (res.status !== 307 || res.headers.get('location') !== target) {
      failures.push(`${route} answers ${res.status} and does not lead to ${target}`);
    }
  }
} finally {
  server.kill();
}

console.log(`address-guard: ${statuses.join(', ')}`);
for (const line of [...failures, ...bad]) console.error(line);
console.log(`address-guard: ${read} files and answers read, ${bad.length} with an address`);
process.exit(bad.length || failures.length ? 1 : 0);
