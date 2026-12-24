#!/usr/bin/env node
// Serves the built dashboard with made-up battery data, for screenshots. It reads nothing from
// this Mac, writes nothing and controls nothing: every non-GET request is refused.
//   npm run build --prefix dashboard && node scripts/demo-server.mjs   # http://localhost:4461
import { createServer } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const PORT = Number(process.env.BATTCAL_DEMO_PORT || 4461);
const DIST = fileURLToPath(new URL('../dashboard/dist', import.meta.url));
const DESIGN = 6000;
const pad = (n) => String(n).padStart(2, '0');
const stamp = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;

// Twelve hours of a 10-90% band: 3 h down, 1.5 h up, ending on the way down at 62%.
function telemetry() {
  const rows = [], now = Date.now(), period = 270, drain = 180;
  for (let back = 720; back >= 0; back -= 2) {
    const t = (((drain * 28) / 80 - back) % period + period) % period;
    const down = t < drain;
    const pct = Math.round(down ? 90 - (80 * t) / drain : 10 + (80 * (t - drain)) / (period - drain));
    const w = down ? -(17 + 3 * Math.sin(back / 23)) : 46 - pct * 0.2;
    rows.push({
      ts: stamp(new Date(now - back * 60e3)), state: down ? 'drain' : 'charge', pct,
      charging: down ? 'no' : 'yes', raw_current_mAh: Math.round((5100 * pct) / 100), raw_max_mAh: 5100,
      voltage_mV: 11400, amperage_mA: Math.round((w / 11.4) * 1000), battery_W: +w.toFixed(1),
      adapter_W: 96, temp_C: +(30 + Math.sin(back / 90)).toFixed(1),
    });
  }
  return rows;
}

function cycles() {
  const raw = [4980, 5010, 4995, 5040, 5120, 5105, 5110, 5095, 5100];
  return raw.map((mah, i) => {
    const d = new Date(Date.now() - (raw.length - i) * 9 * 3600e3);
    const cal = i === 4;
    return {
      date: stamp(d).replace('T', ' ').slice(0, 16), cycle_count: 204 + i, raw_mAh: mah, nominal_mAh: mah + 150,
      apple_health: '91%', mode: cal ? 'calibration' : 'longevity', band_low: cal ? 5 : 10,
      band_high: cal ? 100 : 90, duration_min: cal ? 340 : 262 + (i % 3) * 14,
    };
  });
}

const status = () => ({
  state: 'drain', paused: false, breakUntil: null, pausedBy: null, schedule: { enabled: false, inWindow: null },
  namespace: 'com.battcal.calibrate', namespaceConflict: false, engineLoaded: true, mode: 'longevity',
  band: { low: 10, high: 90 }, condition: 'Normal', prep: null, pct: 62, charging: false, plugged: true,
  adapterCut: true, adapterW: 96, batteryW: -17.8, amperageMa: -1561, onBatteryMin: 63,
  rawCurrentMah: 3162, tempC: 30.4, rawMah: 5100, nominalMah: 5250, designMah: DESIGN, rawHealthPct: 85,
  nominalHealthPct: 87.5, cycles: 212, designCycles: 1000, appleHealth: '91%', updatedAt: new Date().toISOString(),
});

const LOG = ['reached 90% - longevity turnaround (never charging to 100%), switching to DRAIN'];
const API = {
  '/api/health': () => ({ ok: true }),
  '/api/status': status,
  '/api/telemetry': telemetry,
  '/api/cycles': cycles,
  '/api/log': () => LOG.map((l) => `${stamp(new Date()).replace('T', ' ')} ${l}`),
  '/api/evidence': () => ({
    macos: { capacity: '91%', condition: 'Normal' }, raw: { pct: 85, mah: 5100, designMah: DESIGN, note: 'Sample data.' },
    cycles: 212, runtime: null, resistanceMohm: null, resistanceElevated: false, shutdowns: [], tempRange: null,
    projection: null, symptomsFound: false, startedTracking: null, generatedAt: new Date().toISOString(),
  }),
};
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml' };

createServer((req, res) => {
  if (req.method !== 'GET') { res.writeHead(405); return res.end(); }
  const path = new URL(req.url, 'http://x').pathname;
  if (API[path]) {
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify(API[path]()));
  }
  let file = normalize(join(DIST, path));
  if (!file.startsWith(DIST + sep) || !existsSync(file) || !statSync(file).isFile()) file = join(DIST, 'index.html');
  if (!existsSync(file)) { res.writeHead(503); return res.end('Build first: npm run build --prefix dashboard'); }
  res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream' });
  res.end(readFileSync(file));
}).listen(PORT, 'localhost', () => console.log(`BattCal demo (sample data): http://localhost:${PORT}`));
