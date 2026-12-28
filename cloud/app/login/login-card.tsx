"use client";

// The sign-in card. Fully self-contained (inline <style>, no Tailwind, no @prsa/ui) so it renders
// identically in every host app regardless of that app's CSS.
//
// THEME (owner decision 2026-08-23, superseding the 2026-08-11 committed-dark exception): the card
// follows the SAME three-mode contract as the fleet - system default, explicit light/dark wins.
// No bootstrap of its own: every host app's root layout already runs the vendored themeInitScript,
// which stamps `.dark` on <html> from the stored mode + OS pre-paint, so the token block
// below just keys its dark values off `html.dark`. The corner toggle cycles the mode and writes
// the SAME storage key the host app reads, so a choice made at the door carries into the app.
// Keep the toggle's resolution in LOCKSTEP with the vendored @prsa/theme.
//
// Client component on purpose:
//   - Behind a path rewrite (mivehchi.net/investments -> investments-*.vercel.app) the SERVER sees
//     the child's host, so the domain chip must come from location.hostname in the browser.
//   - The clock is local-timezone.
//   - Anything the page writes into the DOM before hydration gets reset by React, so both must be
//     rendered from state after mount.
//
// Generated from templates/relying-party by scripts/sync-rp-login.mjs. Edit the TEMPLATE, not the copies.
import { Geist } from "next/font/google";
import { useEffect, useState } from "react";

import { LoginMesh } from "./login-mesh";

// Self-contained font load: this card renders identically in every host app regardless of that
// app's own typeface, so it binds its own Geist the same way the prsa.me hub login does.
const geist = Geist({ subsets: ["latin"], variable: "--font-geist", display: "swap" });

function formatNow(now: Date): string {
  const date = now.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
  const time = now.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  return `${date} · ${time}`;
}

// --- Theme toggle (three modes, matching the vendored @prsa/theme contract) ------------------
// Substituted per target by sync-rp-login.mjs: prsa-theme for in-repo apps, pm-theme for the
// external fleet - each app's vendored themeInitScript reads the same key.
const THEME_KEY = "pm-theme";
const MODES = ["system", "light", "dark"] as const;
type Mode = (typeof MODES)[number];
const MODE_LABEL: Record<Mode, string> = { system: "System", light: "Light", dark: "Dark" };
const MODE_SWATCH: Record<Mode, string> = {
  system: "linear-gradient(135deg, #ffffff 0 50%, #26282e 50% 100%)",
  light: "#ffffff",
  dark: "#26282e",
};

function readMode(): Mode {
  try {
    const v = localStorage.getItem(THEME_KEY);
    if (v === "light" || v === "dark") return v;
  } catch {
    /* storage blocked - system */
  }
  return "system";
}

function applyMode(mode: Mode) {
  const dark =
    mode === "dark" ||
    (mode === "system" && !!window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches);
  const d = document.documentElement;
  d.classList.toggle("dark", dark);
  if (dark) d.setAttribute("data-theme", "dark");
  else d.removeAttribute("data-theme");
  try {
    let meta = document.querySelector('meta[name="theme-color"]');
    if (!meta) {
      meta = document.createElement("meta");
      meta.setAttribute("name", "theme-color");
      document.head.appendChild(meta);
    }
    meta.setAttribute("content", dark ? "#111216" : "#f3f3f4");
  } catch {
    /* chrome tint is never load-bearing */
  }
}

export function LoginCard({ authStart, error }: { authStart: string; error: string | null }) {
  const [host, setHost] = useState("");
  const [clock, setClock] = useState("");
  const [mode, setMode] = useState<Mode>("system");

  useEffect(() => {
    // Deliberate mount-only reconcile: host/clock are browser-only values that MUST be written
    // post-hydration (SSR renders them empty), per the fleet login-screen conventions.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setHost(window.location.hostname);
    setMode(readMode());

    const tick = () => setClock(formatNow(new Date()));
    tick();
    const id = window.setInterval(tick, 30_000);
    return () => window.clearInterval(id);
  }, []);

  const cycleMode = () => {
    const next = MODES[(MODES.indexOf(mode) + 1) % MODES.length];
    try {
      if (next === "system") localStorage.removeItem(THEME_KEY);
      else localStorage.setItem(THEME_KEY, next);
    } catch {
      /* storage blocked - still apply for this page's lifetime */
    }
    setMode(next);
    applyMode(next);
  };

  return (
    <main className={`prsa-login ${geist.variable}`}>
      <style>{CSS}</style>

      {/* The fleet-wide survey contours (canonical: login-mesh.tsx in this same dir), mounted
          behind everything. Its wrapper and the canvas itself are both pointer-events:none - the
          sign-in button must always win the click. */}
      <div className="prsa-mesh" aria-hidden="true">
        <LoginMesh />
      </div>

      <button
        type="button"
        className="prsa-theme-btn"
        onClick={cycleMode}
        title={`Theme: ${MODE_LABEL[mode]}. Click to change.`}
        aria-label={`Theme: ${MODE_LABEL[mode]}. Click to change.`}
      >
        <span aria-hidden style={{ background: MODE_SWATCH[mode] }} />
      </button>

      <div className="prsa-body">
        <header className="prsa-head">
          <div className="prsa-brand">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="3" y="11" width="18" height="11" rx="2" />
              <path d="M7 11V7a5 5 0 0 1 10 0v4" />
            </svg>
            <span suppressHydrationWarning>{host}</span>
          </div>
          <h1 className="prsa-title">BattCal</h1>
          <p className="prsa-clock" suppressHydrationWarning>{clock}</p>
        </header>

        <div className="prsa-card">
          {error && (
            <div role="alert" className="prsa-error">
              {error}
            </div>
          )}

          <a href={authStart} className="prsa-btn" data-prsa-tide>
            Sign in with SSO
          </a>
        </div>
      </div>
    </main>
  );
}

// Token-based palette: light values on .prsa-login, dark values keyed off html.dark (stamped by the
// host's vendored themeInitScript before paint, and by the corner toggle on change). Every value is
// written here: hosts may carry an older theme, or none of its parts. The map behind and the button
// both take the host app's own accent: one colour per door. The accent is deepened under white text
// in light, and lifted under dark text in dark, so the label stays readable whatever it is. Pure
// class selectors - no data-theme attribute here to fight the host's theme system.
//
// The map is the page. The app's name stands large on a calm patch of it, the card under it (beside
// it when the screen is wide or short). The card's entrance is a short settle with no fade, so the
// text is readable and the button works from the first frame.
const CSS = `
.prsa-login{position:fixed;inset:0;display:grid;place-items:center;padding:72px 16px 32px;overflow-x:hidden;overflow-y:auto;isolation:isolate;
  font-family:var(--font-geist, 'Geist'),-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;
  --lp-bg:#f3f3f4;--lp-tx:#16181d;--lp-tx-2:#474d58;--lp-tx-3:#5c6370;--lp-card:#ffffff;--lp-border:#e4e5e9;
  --lp-btn:color-mix(in srgb,var(--accent,#00AB61) 70%,#000);
  --lp-btn-hover:color-mix(in srgb,var(--accent,#00AB61) 58%,#000);--lp-btn-tx:#ffffff;--lp-focus:#16181d;
  --lp-err:#b3261e;--lp-err-bg:#fbe6e5;
  --lp-rest:0 0 0 1px rgba(0,0,0,.06),0 1px 2px -1px rgba(0,0,0,.1),0 2px 5px rgba(0,0,0,.045);
  --lp-float:0 0 0 1px rgba(0,0,0,.06),0 4px 10px -4px rgba(0,0,0,.1),0 16px 40px -10px rgba(0,0,0,.22);
  background:var(--lp-bg);color:var(--lp-tx);color-scheme:light;-webkit-font-smoothing:antialiased;}
html.dark .prsa-login{
  --lp-bg:#111216;--lp-tx:#eef0f4;--lp-tx-2:#c2c7d1;--lp-tx-3:#9aa0ad;--lp-card:#26282e;--lp-border:#34363e;
  --lp-btn:color-mix(in srgb,var(--accent,#00AB61) 70%,#fff);
  --lp-btn-hover:color-mix(in srgb,var(--accent,#00AB61) 55%,#fff);--lp-btn-tx:#09090b;--lp-focus:#eef0f4;
  --lp-err:#ff9f97;--lp-err-bg:#3b1c1b;
  --lp-rest:0 0 0 1px rgba(255,255,255,.08);
  --lp-float:0 0 0 1px rgba(255,255,255,.1),0 18px 44px -12px rgba(0,0,0,.7);
  color-scheme:dark;}
.prsa-mesh{position:fixed;inset:0;z-index:-2;pointer-events:none;}
.prsa-theme-btn{position:fixed;top:16px;right:16px;z-index:2;width:44px;height:44px;display:grid;
  place-items:center;background:var(--lp-card);border:0;border-radius:999px;box-shadow:var(--lp-rest);
  cursor:pointer;transition:transform var(--motion-quick,150ms) var(--motion-ease-smooth-out,cubic-bezier(.22,1,.36,1));}
.prsa-theme-btn:active{transform:scale(.97);}
.prsa-theme-btn:focus-visible{outline:2px solid var(--lp-focus);outline-offset:2px;}
.prsa-theme-btn span{width:16px;height:16px;border-radius:999px;border:1px solid var(--lp-border);display:block;}
.prsa-body{position:relative;display:grid;justify-items:center;gap:24px;width:100%;max-width:368px;}
.prsa-head::before{content:"";position:absolute;inset:-48px 0;z-index:-1;pointer-events:none;
  background:radial-gradient(closest-side,color-mix(in srgb,var(--lp-bg) 88%,transparent),color-mix(in srgb,var(--lp-bg) 55%,transparent) 55%,transparent);}
.prsa-head{position:relative;width:100%;display:flex;flex-direction:column;align-items:center;gap:8px;text-align:center;min-width:0;max-width:100%;}
.prsa-brand{display:flex;align-items:center;gap:7px;color:var(--lp-tx-2);font-size:13px;
  font-weight:500;min-width:0;max-width:100%;min-height:20px;}
.prsa-brand span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.prsa-title{margin:0;font-size:2.25rem;line-height:1.1;font-weight:600;letter-spacing:-.035em;color:var(--lp-tx);overflow-wrap:anywhere;}
.prsa-clock{margin:0;font-size:14px;color:var(--lp-tx-3);min-height:1.3em;font-variant-numeric:tabular-nums;}
.prsa-card{width:100%;box-sizing:border-box;background:var(--lp-card);border-radius:24px;padding:20px;
  display:flex;flex-direction:column;gap:12px;box-shadow:var(--lp-float);
  animation:prsa-settle var(--motion-fast,250ms) var(--motion-ease-smooth-out,cubic-bezier(.22,1,.36,1));}
@keyframes prsa-settle{from{transform:translateY(-8px);}}
html.dark .prsa-card{background:#05060a;}
.prsa-error{font-size:13px;font-weight:500;color:var(--lp-err);background:var(--lp-err-bg);border-radius:12px;padding:10px 14px;}
.prsa-btn{display:flex;align-items:center;justify-content:center;min-height:44px;background:var(--lp-btn);
  color:var(--lp-btn-tx);border-radius:12px;padding:0 14px;font-weight:500;font-size:15px;text-decoration:none;cursor:pointer;
  transition:background var(--motion-quick,150ms) ease,transform var(--motion-quick,150ms) var(--motion-ease-smooth-out,cubic-bezier(.22,1,.36,1));}
.prsa-btn:hover{background:var(--lp-btn-hover);}
.prsa-btn:active{transform:scale(.97);}
.prsa-btn:focus-visible{outline:2px solid var(--lp-focus);outline-offset:2px;}
@media (min-width:56rem),(min-width:35rem) and (max-height:31.25rem){
  .prsa-login{padding:16px 72px;}
  .prsa-body{grid-template-columns:minmax(0,1fr) minmax(0,352px);align-items:center;gap:clamp(20px,7vw,112px);max-width:960px;}
  .prsa-head{justify-self:start;align-items:flex-start;text-align:left;}
  .prsa-head::before{inset:-140px -120px;}
  .prsa-title{font-size:clamp(1.75rem,5vw,4rem);font-weight:500;}
}
@media (min-width:35rem) and (max-width:56rem) and (max-height:31.25rem){
  .prsa-login{padding:16px 72px 16px 24px;}
  .prsa-body{grid-template-columns:minmax(0,1fr) minmax(0,250px);}
}
@media (forced-colors:active){.prsa-card,.prsa-btn,.prsa-theme-btn{outline:1px solid CanvasText;}}
@media (prefers-reduced-motion:reduce){
  .prsa-card{animation:none;}
  .prsa-btn,.prsa-theme-btn{transition:none;}
  .prsa-btn:active,.prsa-theme-btn:active{transform:none;}}
`;
