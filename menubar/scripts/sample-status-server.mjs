#!/usr/bin/env node
// GET-only sample /api/status + /api/telemetry for menu bar screenshots.
// Reads nothing from this Mac, writes nothing, refuses every non-GET.
import { createServer } from 'node:http';

const PORT = Number(process.env.BATTCAL_DASH_PORT || 4437);

const pad = (n) => String(n).padStart(2, '0');
const stamp = (d) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;

const status = () => ({
  state: 'drain', paused: false, breakUntil: null, pausedBy: null,
  schedule: { enabled: false, inWindow: null },
  namespace: 'com.battcal.calibrate', namespaceConflict: false, engineLoaded: true,
  mode: 'longevity', band: { low: 10, high: 90 }, condition: 'Normal', prep: null,
  pct: 62, charging: false, plugged: true, adapterCut: true, adapterW: 96,
  batteryW: -17.8, amperageMa: -1561, onBatteryMin: 63, rawCurrentMah: 3162,
  rawMah: 5100, nominalMah: 5250, designMah: 6000, rawHealthPct: 85,
  nominalHealthPct: 87.5, cycles: 212, designCycles: 1000, appleHealth: '91%',
});

const telemetry = () => {
  const rows = [];
  const now = Date.now();
  for (let i = 36; i >= 0; i--) {
    rows.push({ ts: stamp(new Date(now - i * 5 * 60e3)), pct: 50 + (i % 20) });
  }
  return rows;
};

createServer((req, res) => {
  if (req.method !== 'GET') {
    res.writeHead(405);
    return res.end();
  }
  const path = new URL(req.url, 'http://x').pathname;
  res.writeHead(200, { 'content-type': 'application/json' });
  if (path === '/api/status') return res.end(JSON.stringify(status()));
  if (path === '/api/telemetry') return res.end(JSON.stringify(telemetry()));
  res.end('{}');
}).listen(PORT, '127.0.0.1', () => {
  console.log(`sample BattCal status server on 127.0.0.1:${PORT}`);
});
