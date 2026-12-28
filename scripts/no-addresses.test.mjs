// This repository is public: no email address in any tracked file, in the built public page,
// or in what the public contact form answers. Run: node --test scripts/no-addresses.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const root = fileURLToPath(new URL('..', import.meta.url));
const ADDRESS = /[A-Za-z0-9._+-]+@(?:[A-Za-z0-9-]+\.)+[A-Za-z]{2,24}/g;

function addresses(text) {
  return (text.replace(/\\u0040|%40|&#64;|&#x40;/gi, '@').match(ADDRESS) || []).filter((a) => {
    const domain = a.split('@')[1].toLowerCase();
    // Examples, image names such as icon@2x.png, Resend's shared test sender and ssh remotes.
    return !/^(\d|(.*\.)?example\.(com|org|net)$|resend\.dev$)|\.(png|jpe?g|svg|webp|icns)$/.test(domain) && !a.startsWith('git@');
  });
}

// The file and the domain only: a test log must not become one more place that holds the address.
function leaks(files) {
  return files.flatMap((f) => {
    const buf = readFileSync(join(root, f));
    if (buf.subarray(0, 4000).includes(0)) return [];
    return addresses(buf.toString('utf8')).map((a) => `${f}: an address at @${a.split('@')[1]}`);
  });
}

test('no address in any tracked file', () => {
  const files = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' })
    .split('\0')
    .filter((f) => f && !f.endsWith('package-lock.json') && existsSync(join(root, f)));
  assert.deepEqual(leaks(files), []);
});

test('no address in the built public page', () => {
  execFileSync('npm', ['--workspace', 'site', 'run', 'build'], { cwd: root, stdio: 'ignore' });
  const walk = (dir) =>
    readdirSync(join(root, dir)).flatMap((n) => {
      const p = join(dir, n);
      return statSync(join(root, p)).isDirectory() ? walk(p) : [p];
    });
  assert.deepEqual(leaks(walk('site/dist')), []);
});

test('the contact form never passes a mail error on to the visitor', async () => {
  Object.assign(process.env, { RESEND_API_KEY: 're_test', CONTACT_TO: 'owner@example.com', TURNSTILE_SECRET_KEY: 'ts_test' });
  // Resend names the account's own address in some refusals.
  const secret = 'someone' + '@' + 'gmail.com';
  globalThis.fetch = async (url) =>
    String(url).includes('siteverify')
      ? new Response(JSON.stringify({ success: true }))
      : new Response(JSON.stringify({ name: 'validation_error', message: `You can only send to ${secret}` }), {
          status: 403,
          headers: { 'content-type': 'application/json' },
        });
  const { default: handler } = await import('../site/api/contact.ts');
  let answer;
  const res = { status: (code) => ({ json: (body) => (answer = { code, body }) }) };
  const body = { name: 'A', email: 'a@example.com', message: 'Test message, long enough to pass.', t: Date.now() - 10000, token: 'test-token' };
  await handler({ method: 'POST', headers: {}, body }, res);
  assert.equal(answer.code, 502);
  assert.deepEqual(addresses(JSON.stringify(answer.body)), []);
});

test('without a destination set, the form says it is not configured and sends nothing', async () => {
  delete process.env.CONTACT_TO;
  let sent = false;
  globalThis.fetch = async () => ((sent = true), new Response('{}'));
  const { default: handler } = await import('../site/api/contact.ts?unset');
  let answer;
  const res = { status: (code) => ({ json: (body) => (answer = { code, body }) }) };
  const body = { name: 'A', email: 'a@example.com', message: 'Test message, long enough to pass.', t: Date.now() - 10000, token: 'test-token' };
  await handler({ method: 'POST', headers: { 'x-forwarded-for': '192.0.2.2' }, body }, res);
  assert.equal(answer.code, 503);
  assert.equal(sent, false);
});

test('the contact form sends nothing until Cloudflare Turnstile has passed the visitor', async () => {
  const body = { name: 'A', email: 'a@example.com', message: 'Test message, long enough to pass.', t: Date.now() - 10000 };
  const cases = [
    { name: 'no token', secret: 'ts_test', token: '', verdict: true, code: 400 },
    { name: 'refused token', secret: 'ts_test', token: 'bad', verdict: false, code: 400 },
    { name: 'no Turnstile secret', secret: '', token: 'test-token', verdict: true, code: 503 },
  ];
  for (const [i, c] of cases.entries()) {
    Object.assign(process.env, { RESEND_API_KEY: 're_test', CONTACT_TO: 'owner@example.com', TURNSTILE_SECRET_KEY: c.secret });
    let mails = 0;
    globalThis.fetch = async (url) => {
      if (String(url).includes('siteverify')) return new Response(JSON.stringify({ success: c.verdict }));
      mails += 1;
      return new Response(JSON.stringify({ id: 'x' }), { headers: { 'content-type': 'application/json' } });
    };
    const { default: handler } = await import(`../site/api/contact.ts?turnstile${i}`);
    let answer;
    const res = { status: (code) => ({ json: (b) => (answer = { code, b }) }) };
    await handler({ method: 'POST', headers: { 'x-forwarded-for': `192.0.2.${10 + i}` }, body: { ...body, token: c.token } }, res);
    assert.equal(mails, 0, `${c.name}: mail sent`);
    assert.equal(answer.code, c.code, c.name);
  }
});
