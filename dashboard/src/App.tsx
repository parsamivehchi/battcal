// The shared BattCal dashboard SPA. Host-agnostic: each mount injects a data source
// (local Vite = live server with controls; cloud Next = read-only Supabase mirror),
// an optional router basename (cloud runs under /battcal), and an optional SSO
// sign-out action for the sidebar.
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ThemeProvider } from './kit/ThemeProvider';
import { AppShell } from './kit/shell/AppShell';
import { DataProvider, useData } from './data/data-context';
import type { BattcalDataSource } from './data/data-source';
import type { ExternalNavItem } from './nav';
import { stateMeta, toneColor } from './lib/derive';
import { agoText, OLD_AFTER_MS } from './lib/band';
import { useNow } from './components/draw/bits';
import { Overview } from './views/Overview';
import { Health } from './views/Health';
import { GeniusBar } from './views/GeniusBar';
import { Activity } from './views/Activity';
import { Settings } from './views/Settings';

// Live status mini-block in the sidebar: always-visible state + the two numbers that
// matter at a glance. Refreshes with the 15 s status poll.
function SidebarStatus() {
  const { status, errs } = useData();
  const meta = stateMeta(status);
  const now = useNow();
  const readAt = status?.updatedAt ? new Date(status.updatedAt).getTime() : NaN;
  const age = Number.isFinite(readAt) ? Math.max(0, now - readAt) : null;
  const old = age != null && age > OLD_AFTER_MS;
  if (errs.status && !status) {
    return (
      <div className="text-[11px]" style={{ color: 'var(--st-error)' }}>Engine API unreachable</div>
    );
  }
  if (!status) return <div className="text-[12.5px]" style={{ color: 'var(--tx-3)' }}>Reading…</div>;
  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-1.5 text-[11px] font-medium" style={{ color: 'var(--tx-2)' }}>
        <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: old ? 'var(--tx-3)' : toneColor(meta.tone) }} />
        <span className="truncate" title={meta.label}>{meta.label}</span>
      </div>
      <div className="flex items-baseline gap-2">
        <span className="draw-figures text-lg font-semibold" style={{ color: old ? 'var(--tx-3)' : 'var(--tx)' }}>
          {status.pct != null && status.pct > 0 ? `${status.pct}%` : 'not read'}
        </span>
        <span className="draw-figures text-[12.5px]" style={{ color: old ? 'var(--st-warning)' : 'var(--tx-3)' }}>
          {age == null ? '' : old ? `old: ${agoText(age)}` : agoText(age)}
        </span>
      </div>
    </div>
  );
}

// Global notices rendered above every view: per-source fetch errors and the
// two-installs conflict warning.
function GlobalNotices() {
  const { errs, status } = useData();
  return (
    <>
      {errs.action && (
        <div role="alert" className="mb-3 rounded-lg border px-3 py-2 text-xs"
          style={{ borderColor: 'var(--st-error)', color: 'var(--st-error)', background: 'color-mix(in srgb, var(--st-error) 7%, transparent)' }}>
          {errs.action}
        </div>
      )}
      {(errs.status || errs.data) && (
        <div role="alert" className="mb-3 rounded-lg border px-3 py-2 text-xs"
          style={{ borderColor: 'var(--st-error)', color: 'var(--st-error)', background: 'color-mix(in srgb, var(--st-error) 7%, transparent)' }}>
          Could not read from BattCal just now. {status ? 'What you see is the last reading.' : 'The Mac’s status has not been read yet.'} ({errs.status || errs.data})
        </div>
      )}
      {status?.namespaceConflict && (
        <div role="status" className="mb-3 rounded-lg border px-3 py-2 text-xs"
          style={{ borderColor: 'var(--st-warning)', color: 'var(--tx-2)', background: 'color-mix(in srgb, var(--st-warning) 8%, transparent)' }}>
          <b style={{ color: 'var(--st-warning)' }}>Two BattCal installs detected.</b>{' '}
          Both installs' state files are present, so controls target {status.namespace}. Remove the unused install to avoid ambiguous control.
        </div>
      )}
    </>
  );
}

export interface AppProps {
  source: BattcalDataSource;
  basename?: string;
  signoutAction?: string;
  // Host-owned pages outside this SPA's router (cloud mirror only).
  externalNav?: ExternalNavItem[];
  // Link back to the platform hub (cloud mirror only); absent on the local dashboard.
  hubUrl?: string;
}

export default function App({ source, basename, signoutAction, externalNav, hubUrl }: AppProps) {
  return (
    <ThemeProvider>
      <DataProvider source={source}>
        <BrowserRouter basename={basename}>
          <AppShell sidebarExtras={<SidebarStatus />} signoutAction={signoutAction} externalNav={externalNav} hubUrl={hubUrl}>
            <GlobalNotices />
            <Routes>
              <Route path="/overview" element={<Overview />} />
              <Route path="/health" element={<Health />} />
              <Route path="/genius-bar" element={<GeniusBar />} />
              <Route path="/activity" element={<Activity />} />
              <Route path="/settings" element={<Settings />} />
              <Route path="*" element={<Navigate to="/overview" replace />} />
            </Routes>
          </AppShell>
        </BrowserRouter>
      </DataProvider>
    </ThemeProvider>
  );
}
