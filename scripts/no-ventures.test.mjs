// This repository is public: no commercial side-venture name or domain in any tracked
// file, or in the built public page / hosted login output. Run:
//   node --test scripts/no-ventures.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { ventureHits } from './venture-patterns.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));

function leaks(files) {
  return files.flatMap((f) => {
    const buf = readFileSync(join(root, f));
    if (buf.subarray(0, 4000).includes(0)) return [];
    return ventureHits(buf.toString('utf8')).map((p) => `${f}: matched /${p}/`);
  });
}

function walk(dir) {
  if (!existsSync(join(root, dir))) return [];
  return readdirSync(join(root, dir)).flatMap((n) => {
    const p = join(dir, n);
    return statSync(join(root, p)).isDirectory() ? walk(p) : [p];
  });
}

test('no venture name or domain in any tracked file', () => {
  const files = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' })
    .split('\0')
    .filter((f) => f && !f.endsWith('package-lock.json') && existsSync(join(root, f)));
  assert.deepEqual(leaks(files), []);
});

test('no venture name or domain in the built public page', () => {
  execFileSync('npm', ['--workspace', 'site', 'run', 'build'], { cwd: root, stdio: 'ignore' });
  assert.deepEqual(leaks(walk('site/dist')), []);
});

test('no venture name or domain in the built dashboard', () => {
  execFileSync('npm', ['run', 'build', '--prefix', 'dashboard'], { cwd: root, stdio: 'ignore' });
  assert.deepEqual(leaks(walk('dashboard/dist')), []);
});
