import { test } from 'node:test';
import assert from 'node:assert/strict';
import { agoText, durText, gapsIn, kindOf, mergeSeries, nearest, runsOf, spanStats, thin, toPoints } from '../src/lib/band.ts';
import { eventKind, parseLog } from '../src/lib/log.ts';
import { createTelemetryPager } from '../src/data/pager.ts';
import { countStep, lineFinding, percentOf, perCycleText, scaleFloor } from '../src/lib/capacity.ts';
import { weekOf } from '../src/lib/week.ts';
import { readFileSync } from 'node:fs';

const MIN = 60e3;
const pt = (m: number, pct: number, w = 0, temp: number | null = 30) => ({ t: m * MIN, pct, w, temp, state: '' });
const row = (ts: number, pct: number) => ({
  ts: new Date(ts).toISOString(), state: 'drain', pct, charging: 'no', raw_current_mAh: 0, raw_max_mAh: 0,
  voltage_mV: 0, amperage_mA: 0, battery_W: -8, adapter_W: 0, temp_C: 0,
});

test('power, not the state word, says charging or resting', () => {
  assert.equal(kindOf(20), 'charging');
  assert.equal(kindOf(-6), 'draining');
  assert.equal(kindOf(0.3), 'resting');
});

test('a failed read is dropped, never drawn as 0', () => {
  const pts = toPoints([row(2 * MIN, 0), row(MIN, 55), { ...row(0, 50), ts: 'nonsense' }]);
  assert.deepEqual(pts.map((p) => p.pct), [55]);
  assert.equal(pts[0].temp, null);
});

test('live readings only add what is newer than the history', () => {
  const out = mergeSeries([pt(0, 50), pt(10, 48)], [pt(5, 99), pt(11, 47), pt(12, 0)]);
  assert.deepEqual(out.map((p) => p.pct), [50, 48, 47]);
});

test('gaps cover the start, the middle and the end of the window', () => {
  const pts = [pt(20, 50), pt(21, 50), pt(22, 50), pt(60, 49), pt(61, 49)];
  assert.deepEqual(gapsIn(pts, 0, 100 * MIN).map((g) => [g.from / MIN, g.to / MIN]), [[0, 20], [22, 60], [61, 100]]);
  assert.deepEqual(gapsIn([], 0, 5), [{ from: 0, to: 5 }]);
});

test('the line breaks at a gap and changes kind without a hole', () => {
  const runs = runsOf([pt(0, 50, -8), pt(1, 49, -8), pt(2, 50, 30), pt(3, 52, 30), pt(30, 60, 30)], 5 * MIN);
  assert.deepEqual(runs.map((r) => [r.kind, r.pts.map((p) => p.t / MIN)]), [
    ['draining', [0, 1]], ['charging', [1, 2, 3]], ['charging', [30]],
  ]);
});

test('thinning keeps the ends and both sides of a gap', () => {
  const pts = [...Array.from({ length: 200 }, (_, i) => pt(i, 50)), ...Array.from({ length: 200 }, (_, i) => pt(500 + i, 60))];
  const out = thin(pts, 40, 5 * MIN);
  assert.ok(out.length < 60);
  for (const m of [0, 199, 500, 699]) assert.ok(out.some((p) => p.t === m * MIN), `keeps ${m}`);
});

test('nearest reading', () => {
  const pts = [pt(0, 1), pt(10, 2), pt(20, 3)];
  assert.equal(nearest(pts, 4 * MIN), 0);
  assert.equal(nearest(pts, 16 * MIN), 2);
  assert.equal(nearest([], 0), -1);
});

test('a span counts only time that has readings, in either drag direction', () => {
  const pts = [pt(0, 40, 30), pt(1, 41, 30), pt(2, 42, 30), pt(100, 70, -10, 33)];
  const s = spanStats(pts, 100 * MIN, 0, 5 * MIN)!;
  assert.equal(s.startPct, 40);
  assert.equal(s.endPct, 70);
  assert.equal(s.coveredMs, 2 * MIN);
  assert.equal(s.ms.charging, 2 * MIN);
  assert.equal(s.whIn, 1);
  assert.equal(s.whOut, 0);
  assert.equal(s.maxTemp, 33);
  assert.equal(spanStats(pts, 500 * MIN, 600 * MIN), null);
});

test('ages and durations in words', () => {
  assert.equal(agoText(20e3), 'under a minute ago');
  assert.equal(agoText(MIN), '1 minute ago');
  assert.equal(agoText(125 * MIN), '2 hours ago');
  assert.equal(agoText(3 * 1440 * MIN), '3 days ago');
  assert.equal(durText(45 * MIN), '45 min');
  assert.equal(durText(80 * MIN), '1 h 20 min');
  assert.equal(durText(120 * MIN), '2 h');
});

test('engine log lines', () => {
  assert.equal(eventKind('DRAIN started at 90%'), 'drain');
  assert.equal(eventKind('CHARGE started'), 'charge');
  assert.equal(eventKind('PAUSED by user'), 'control');
  const ev = parseLog(['2026-01-02 03:04:05 CHARGE to 90%', 'noise', '2026-01-02 09:00 hello']);
  assert.deepEqual(ev.map((e) => [e.kind, e.time]), [['charge', '03:04'], ['other', '09:00']]);
});

// A stand-in for the route: oldest first, never more than 1000 rows.
function fakeRoute(nowRef: { t: number }, asked: number[]) {
  return async (hours: number) => {
    asked.push(hours);
    const out = [];
    for (let t = nowRef.t - hours * 3600e3; t <= nowRef.t && out.length < 1000; t += 15e3) out.push(row(t, 50));
    return out;
  };
}

test('the pager reaches the newest reading although the route stops at a row limit', async () => {
  const clock = { t: Date.UTC(2026, 0, 2, 12) };
  const asked: number[] = [];
  const get = createTelemetryPager(fakeRoute(clock, asked), () => clock.t);
  const all = await get(24);
  assert.deepEqual(asked, [24, 20, 16, 12, 8, 4]);
  assert.equal(new Date(all[all.length - 1].ts).getTime(), clock.t);
  for (let i = 1; i < all.length; i++) {
    assert.ok(new Date(all[i].ts).getTime() - new Date(all[i - 1].ts).getTime() <= 15e3, 'no hole');
  }
  asked.length = 0;
  clock.t += 60e3;
  await get(12);
  assert.deepEqual(asked, [4], 'later reads only ask for the newest stretch');
});

test('a failed read is not remembered as loaded', async () => {
  let fail = true;
  const get = createTelemetryPager(async () => { if (fail) throw new Error('down'); return [row(Date.now(), 40)]; });
  await assert.rejects(get(3));
  fail = false;
  assert.equal((await get(3)).length, 1);
});

test('the Genius Bar scale', () => {
  assert.equal(percentOf('91%'), 91);
  assert.equal(percentOf(''), null);
  assert.equal(percentOf(0), null);
  assert.equal(scaleFloor([93, null]), 75);
  assert.equal(scaleFloor([64]), 55);
  assert.match(lineFinding(91), /11 points above/);
  assert.match(lineFinding(78), /2 points under/);
  assert.match(lineFinding(null), /not been read/);
});

test('the work week', () => {
  assert.equal(weekOf(undefined), null);
  assert.equal(weekOf({ enabled: false })![6].to, 24);
  const w = weekOf({ enabled: true, days: [1, 5], start: '0830', end: '1800' })!;
  assert.deepEqual([w[0].from, w[0].to, w[1].from], [8.5, 18, null]);
  assert.equal(weekOf({ enabled: true, days: [1] }), null);
});

// Joining pages is not part of this change: the five addresses and the catch-all stay.
test('every address still resolves', () => {
  const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
  const nav = readFileSync(new URL('../src/nav.ts', import.meta.url), 'utf8');
  for (const path of ['/overview', '/health', '/genius-bar', '/activity', '/settings']) {
    assert.ok(app.includes(`path="${path}"`), path);
    assert.ok(nav.includes(`to: '${path}'`), path);
  }
  assert.ok(app.includes('<Route path="*" element={<Navigate to="/overview" replace />} />'));
});

test('percent per cycle is not multiplied twice, and count axes are round', () => {
  assert.equal(perCycleText(8.3 / 207), '0.040%');
  assert.equal(countStep(27), 10);
  assert.equal(countStep(3), 1);
});
