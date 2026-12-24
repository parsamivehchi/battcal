// DataProvider owns every poll and shared derivation the old App.tsx inlined:
// status every 15 s, telemetry/cycles/log every 60 s, the live status ring buffer
// (charts stay populated while the engine is paused and writes no telemetry), and
// the derived series (chartPts, healthPts, story, impact, eta). Both mounts (local
// Vite with controls, cloud Next read-only) share this provider; only the injected
// BattcalDataSource differs.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { BattcalDataSource } from './data-source';
import type { CycleRow, HealthPt, Mode, Pt, Status, TelemetryRow } from './types';
import { csvDateMs, flowTargetOf, pos } from '../lib/derive';
import { mergeSeries, spanStats, toPoints, type SpanStats } from '../lib/band';

export interface Errs { status?: string; data?: string; action?: string }

export interface Impact {
  sinceDays: string; startCycle: number; cyclesAdded: number; perDay: string; perMonth: number;
  ratedPctPerMonth: string; rawStartPct: number | null; rawNowPct: number | null; rawDelta: string | null;
  appleStart: number | null; appleNow: number | null;
}

interface DataCtx {
  source: BattcalDataSource;
  readOnly: boolean;
  status: Status | null;
  cycles: CycleRow[];
  log: string[];
  errs: Errs;
  hours: number;
  setHours: (h: number) => void;
  refreshStatus: () => void;
  // Control helper: runs a control fn, surfaces failure in errs.action, refreshes.
  // No-op when the source has no controls (read-only mount).
  doControl: (fn: string, label: string, arg?: number | Mode | object) => void;
  // Derived series
  chartPts: Pt[];             // history plus the readings taken since the page opened
  rowsHours: number | null;   // the window the history was loaded for; null until it arrives
  healthPts: HealthPt[];
  dayStats: SpanStats | null; // the last 24 hours, counting only time with readings
  dayTurns: number;           // band cycles finished in the last 24 hours
  impact: Impact | null;
  eta: { text: string; targetPct: number } | null;
}

const Ctx = createContext<DataCtx | null>(null);

export function DataProvider({ source, children }: { source: BattcalDataSource; children: ReactNode }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [rows, setRows] = useState<TelemetryRow[]>([]);
  const [rowsHours, setRowsHours] = useState<number | null>(null);
  const ask = useRef(0); // only the newest request may set the history
  const [dayRows, setDayRows] = useState<TelemetryRow[]>([]);
  const [cycles, setCycles] = useState<CycleRow[]>([]);
  const [log, setLog] = useState<string[]>([]);
  const [liveBuf, setLiveBuf] = useState<Pt[]>([]);
  const [hours, setHours] = useState(12);
  // Per-source errors: a status-poll success must not clear a data-fetch failure, and a
  // control failure must not be wiped by the refresh that follows it.
  const [errs, setErrs] = useState<Errs>({});

  const refreshStatus = useCallback(async () => {
    try { setStatus(await source.getStatus()); setErrs((p) => ({ ...p, status: undefined })); }
    catch (e) { setErrs((p) => ({ ...p, status: String(e) })); }
  }, [source]);

  const refreshData = useCallback(async (h: number) => {
    const mine = ++ask.current;
    // Cycles and the log are one request each: shown as they arrive, not after the paged history.
    const show = <T,>(read: Promise<T>, set: (v: T) => void) => read.then((v) => { if (mine === ask.current) set(v); });
    try {
      const [t, d] = await Promise.all([
        source.getTelemetry(h), source.getTelemetry(24), show(source.getCycles(), setCycles), show(source.getLog(), setLog),
      ]);
      if (mine !== ask.current) return;
      setRows(t); setRowsHours(h); setDayRows(d); setErrs((p) => ({ ...p, data: undefined }));
    } catch (e) { if (mine === ask.current) setErrs((p) => ({ ...p, data: String(e) })); }
  }, [source]);

  useEffect(() => {
    refreshStatus();
    const id = setInterval(refreshStatus, 15000);
    return () => clearInterval(id);
  }, [refreshStatus]);
  useEffect(() => {
    setErrs((p) => ({ ...p, data: undefined })); // a new range has not failed yet
    refreshData(hours);
    const id = setInterval(() => refreshData(hours), 60000);
    return () => clearInterval(id);
  }, [hours, refreshData]);

  // Live chart buffer: the engine writes telemetry only while cycling, so when paused the
  // charts would go blank. Status reads live hardware every poll regardless, so mirror each
  // sample into a small ring buffer and fall back to it when engine telemetry is stale.
  useEffect(() => {
    if (!status || status.pct == null) return;
    const t = status.updatedAt ? new Date(status.updatedAt).getTime() : Date.now();
    if (!Number.isFinite(t)) return;
    setLiveBuf((buf) => {
      if (buf.length && buf[buf.length - 1].t === t) return buf; // same sample, skip
      const next = buf.concat({ t, pct: status.pct as number, w: status.batteryW ?? 0, temp: pos(status.tempC), state: status.state });
      return next.length > 240 ? next.slice(next.length - 240) : next;
    });
  }, [status]);

  // Control dispatcher. Checks res.ok and surfaces a failed action instead of silently
  // refreshing as if it worked.
  const doControl = useCallback(async (fn: string, label: string, arg?: number | Mode | object) => {
    const controls = source.controls;
    if (!controls) return;
    try {
      let res: Response;
      switch (fn) {
        case 'pause': res = await controls.pause(); break;
        case 'resume': res = await controls.resume(); break;
        case 'break': res = await controls.benchmarkBreak(arg as number); break;
        case 'mode': res = await controls.setMode(arg as Mode); break;
        case 'startPrep': res = await controls.startPrep(); break;
        case 'endPrep': res = await controls.endPrep(); break;
        case 'quitEngine': res = await controls.quitEngine(); break;
        case 'startEngine': res = await controls.startEngine(); break;
        case 'schedule': res = await controls.writeSchedule(arg as { enabled: boolean }); break;
        default: return;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setErrs((p) => ({ ...p, action: undefined }));
    } catch (e) { setErrs((p) => ({ ...p, action: `${label} failed: ${String(e)}` })); }
    refreshStatus();
  }, [source, refreshStatus]);

  const pts = useMemo(() => toPoints(rows), [rows]);
  // A paused engine writes no history, so the live readings are added after it, never instead.
  const chartPts = useMemo(() => mergeSeries(pts, liveBuf), [pts, liveBuf]);

  const healthPts = useMemo(() => cycles.map((c) => ({
    t: csvDateMs(c.date),
    cycle: c.cycle_count,
    mode: c.mode ?? '-',
    raw: status?.designMah ? pos(+(100 * c.raw_mAh / status.designMah).toFixed(1)) : null,
    nominal: status?.designMah ? pos(+(100 * c.nominal_mAh / status.designMah).toFixed(1)) : null,
    apple: pos(typeof c.apple_health === 'string' ? Number(String(c.apple_health).replace('%', '')) : c.apple_health),
  })).filter((h) => Number.isFinite(h.t)), [cycles, status?.designMah]);

  const dayStats = useMemo(() => {
    const day = toPoints(dayRows);
    return day.length > 1 ? spanStats(day, day[0].t, day[day.length - 1].t) : null;
  }, [dayRows]);
  const dayTurns = useMemo(() => cycles.filter((c) => Date.now() - csvDateMs(c.date) < 24 * 3600e3).length, [cycles]);

  // How is BattCal affecting the cycle counter and the health numbers?
  const impact = useMemo<Impact | null>(() => {
    if (!healthPts.length || !status?.cycles) return null;
    const first = healthPts[0];
    const days = Math.max((Date.now() - first.t) / 86400e3, 0.25);
    const cyclesAdded = status.cycles - first.cycle;
    const perDay = cyclesAdded / days;
    const perMonth = perDay * 30;
    const ratedPctPerMonth = (perMonth / status.designCycles) * 100;
    const appleNow = pos(typeof status.appleHealth === 'string' ? Number(String(status.appleHealth).replace('%', '')) : status.appleHealth);
    return {
      sinceDays: days.toFixed(1),
      startCycle: first.cycle,
      cyclesAdded,
      perDay: perDay.toFixed(1),
      perMonth: Math.round(perMonth),
      ratedPctPerMonth: ratedPctPerMonth.toFixed(1),
      rawStartPct: first.raw,
      rawNowPct: status.rawHealthPct,
      rawDelta: first.raw != null && status.rawHealthPct != null ? (status.rawHealthPct - first.raw).toFixed(1) : null,
      appleStart: first.apple,
      appleNow,
    };
  }, [healthPts, status]);

  // Time to band edge at CURRENT draw (gauge math, like the OS's estimate).
  const eta = useMemo(() => {
    const s = status;
    if (!s || s.paused || !s.rawCurrentMah || !s.rawMah || !s.amperageMa || Math.abs(s.amperageMa) < 50) return null;
    const targetPct = flowTargetOf(s);
    if (targetPct === null) return null;
    const targetMah = (targetPct / 100) * s.rawMah;
    const deltaMah = targetMah - s.rawCurrentMah;
    // Direction sanity: the draw sign must match the heading, else it's a transition.
    if (deltaMah * s.amperageMa <= 0) return null;
    const mins = (deltaMah / s.amperageMa) * 60;
    if (!Number.isFinite(mins) || mins <= 0 || mins > 48 * 60) return null;
    const m = Math.round(mins);
    return { text: m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`, targetPct };
  }, [status]);

  const value: DataCtx = {
    source,
    readOnly: source.readOnly,
    status, cycles, log, errs, hours, setHours, refreshStatus, doControl,
    chartPts, rowsHours, healthPts, dayStats, dayTurns, impact, eta,
  };

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useData(): DataCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('useData must be used within DataProvider');
  return c;
}
