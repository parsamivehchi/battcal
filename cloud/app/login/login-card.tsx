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
import { Geist, Geist_Mono } from "next/font/google";
import { useEffect, useState } from "react";

import { LoginMesh } from "./login-mesh";

// Self-contained font load: this card renders identically in every host app regardless of that
// app's own typeface, so it binds its own Geist pair the same way the prsa.me hub login does.
const geist = Geist({ subsets: ["latin"], variable: "--font-geist", display: "swap" });
const geistMono = Geist_Mono({ subsets: ["latin"], variable: "--font-geist-mono", display: "swap" });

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
  system: "linear-gradient(135deg, #f8fafc 0 50%, #18181b 50% 100%)",
  light: "#f8fafc",
  dark: "#18181b",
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
    meta.setAttribute("content", dark ? "#09090b" : "#f8fafc");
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
    <main className={`prsa-login ${geist.variable} ${geistMono.variable}`}>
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

      <div className="prsa-card">
        <div className="prsa-brand">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="3" y="11" width="18" height="11" rx="2" />
            <path d="M7 11V7a5 5 0 0 1 10 0v4" />
          </svg>
          <span suppressHydrationWarning>{host}</span>
        </div>

        <h1 className="prsa-title">BattCal</h1>
        <p className="prsa-clock" suppressHydrationWarning>{clock}</p>

        {error && (
          <div role="alert" className="prsa-error">
            {error}
          </div>
        )}

        <a href={authStart} className="prsa-btn" data-prsa-tide>
          Sign in with SSO
        </a>
      </div>
    </main>
  );
}

// Token-based palette: light defaults on .prsa-login, dark values keyed off html.dark (stamped by
// the host's vendored themeInitScript pre-paint, and by the corner toggle on change). The map
// behind the card and the button both take the host app's own accent: one colour per door. The
// accent is deepened under white text in light, and lifted under dark text in dark, so the label
// stays readable whatever it is. Pure class selectors - no data-theme attribute here to fight the
// host's theme system.
//
// The card is a solid sheet of paper resting on the map: a soft shadow, no blur, no glow. Its
// entrance is a short settle with no fade, so the text is readable and the button works from the
// first frame, and the resting place is the default if the animation never runs.
const CSS = `
.prsa-login{position:fixed;inset:0;display:grid;place-items:center;padding:24px;overflow:auto;
  font-family:var(--font-geist, 'Geist'),-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;
  --lp-bg:#f8fafc;--lp-tx:#09090b;--lp-tx-2:rgba(9,9,11,.66);--lp-tx-3:rgba(9,9,11,.62);
  --lp-card:#ffffff;--lp-border:rgba(9,9,11,.12);
  --lp-btn:color-mix(in srgb,var(--accent,#00AB61) 70%,#000);
  --lp-btn-hover:color-mix(in srgb,var(--accent,#00AB61) 58%,#000);--lp-btn-tx:#ffffff;--lp-focus:#09090b;
  --lp-err:#b91c1c;--lp-err-bg:rgba(220,38,38,.08);--lp-err-border:rgba(220,38,38,.25);
  --lp-shadow:0 1px 1px rgba(15,23,42,.06),0 8px 14px -6px rgba(15,23,42,.14),0 30px 50px -20px rgba(15,23,42,.3);
  background:var(--lp-bg);color:var(--lp-tx);color-scheme:light;-webkit-font-smoothing:antialiased;}
html.dark .prsa-login{
  --lp-bg:#08090c;--lp-tx:#fafafa;--lp-tx-2:rgba(255,255,255,.64);--lp-tx-3:rgba(255,255,255,.58);
  --lp-card:#17181c;--lp-border:rgba(255,255,255,.14);
  --lp-btn:color-mix(in srgb,var(--accent,#00AB61) 70%,#fff);
  --lp-btn-hover:color-mix(in srgb,var(--accent,#00AB61) 55%,#fff);--lp-btn-tx:#09090b;--lp-focus:#fafafa;
  --lp-err:#fca5a5;--lp-err-bg:rgba(239,68,68,.10);--lp-err-border:rgba(239,68,68,.30);
  --lp-shadow:0 1px 1px rgba(0,0,0,.4),0 8px 14px -6px rgba(0,0,0,.5),0 30px 50px -20px rgba(0,0,0,.8);
  color-scheme:dark;}
.prsa-mesh{position:absolute;inset:0;pointer-events:none;}
.prsa-theme-btn{position:fixed;top:16px;right:16px;z-index:2;width:36px;height:36px;display:grid;
  place-items:center;background:var(--lp-card);border:1px solid var(--lp-border);border-radius:3px;
  cursor:pointer;transition:border-color var(--motion-quick,150ms) ease,transform var(--motion-quick,150ms) var(--motion-ease-smooth-out,cubic-bezier(.22,1,.36,1));}
.prsa-theme-btn:hover{border-color:var(--lp-tx-3);}
.prsa-theme-btn:active{transform:scale(.97);}
.prsa-theme-btn:focus-visible{outline:2px solid var(--lp-focus);outline-offset:2px;}
.prsa-theme-btn span{width:14px;height:14px;border-radius:999px;border:1px solid var(--lp-border);display:block;}
.prsa-card{position:relative;z-index:1;width:100%;max-width:352px;
  background:var(--lp-card);border:1px solid var(--lp-border);border-radius:4px;
  padding:24px 26px 26px;display:flex;flex-direction:column;gap:10px;
  box-shadow:var(--lp-shadow);
  animation:prsa-settle var(--motion-fast,250ms) var(--motion-ease-smooth-out,cubic-bezier(.22,1,.36,1));}
@keyframes prsa-settle{from{transform:translateY(-8px);}}
.prsa-brand{display:flex;align-items:center;gap:7px;color:var(--lp-tx-2);font-size:12px;
  font-weight:600;letter-spacing:.02em;min-width:0;min-height:20px;}
.prsa-brand span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.prsa-title{margin:8px 0 0;font-size:20px;font-weight:650;letter-spacing:-.01em;color:var(--lp-tx);}
.prsa-clock{margin:0;font-size:12px;color:var(--lp-tx-3);min-height:1.1em;
  font-family:var(--font-geist-mono, 'Geist Mono'),ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;
  font-variant-numeric:tabular-nums;}
.prsa-error{margin-top:4px;font-size:13px;color:var(--lp-err);background:var(--lp-err-bg);
  border:1px solid var(--lp-err-border);border-radius:3px;padding:9px 11px;}
.prsa-btn{margin-top:10px;background:var(--lp-btn);color:var(--lp-btn-tx);border:1px solid transparent;border-radius:3px;
  padding:11px 14px;font-weight:600;font-size:14px;text-align:center;text-decoration:none;
  cursor:pointer;transition:background var(--motion-quick,150ms) ease,transform var(--motion-quick,150ms) var(--motion-ease-smooth-out,cubic-bezier(.22,1,.36,1));}
.prsa-btn:hover{background:var(--lp-btn-hover);}
.prsa-btn:active{transform:scale(.97);}
.prsa-btn:focus-visible{outline:2px solid var(--lp-focus);outline-offset:2px;}
@media (prefers-reduced-motion:reduce){
  .prsa-card{animation:none;}
  .prsa-btn,.prsa-theme-btn{transition:none;}
  .prsa-btn:active,.prsa-theme-btn:active{transform:none;}}
`;
