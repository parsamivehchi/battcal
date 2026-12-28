"use client";

// The sign-in door's signature element, fleet-wide: survey contour lines that drift slowly like a
// tide, with a waterline and a flat pale water tone. The land rises gently under the mouse, and the
// tide comes up a little while the sign-in button is pointed at or focused. Canvas 2D, no
// dependency at all: this is the very first screen the owner ever hits.
//
// CANONICAL SOURCE: templates/relying-party/src/app/login/login-mesh.tsx, distributed verbatim
// by scripts/sync-rp-login.mjs to every roster app INCLUDING the prsa.me portal. Edit the
// TEMPLATE, not the copies. Because it lands in external repos that vendor @prsa/theme
// differently, this file may import ONLY React and may use NO Tailwind classes - the RP card is
// deliberately self-contained (inline <style>, no host CSS), so the canvas sizes itself with
// inline styles and every guard below (reduced motion included) is inlined rather than hooked.
// The file and component keep the name "mesh" from the drawing they replaced (a dot network), so
// the sync roster and every page that mounts it did not have to change.
//
// Interaction contract (the part that must never regress): the canvas is pointer-events:none
// and ALL tracking listens passively on window. A full-bleed canvas that swallowed the sign-in
// click would lock the owner out and look perfectly fine until it happened. Any error while
// drawing stops the drawing and nothing else: the page behind it is already complete.
//
// Motion contract: at most about 30 frames a second, nothing at all in a hidden tab, and after
// IDLE_MS without input the drift slows down and the loop ends. Nothing here runs for ever.
// Reduced motion is a REAL branch, not a CSS override: no loop runs, one still drawing is made per
// resize or theme change. It is REACTIVE to the OS setting being changed mid-session.
//
// A sign-in control opts in to raising the tide with the data-prsa-tide attribute, and the tide
// stays up while something on the page carries data-prsa-busy (the sign-in being checked).
import { useEffect, useRef } from "react";

/** Height between two neighbouring contour lines, in field units (the field spans about -1.5 to 1.5). */
const STEP = 0.15;
/** Every fifth line is an index contour, drawn heavier, as on a survey sheet. */
const INDEX_EVERY = 5;
/** Resting sea level. Midway between two contours, so the waterline never doubles one of them. */
const SEA = -0.225;
/** How far the sign-in button lifts the sea: two contours, so it ends midway again. */
const TIDE = 0.3;
/** The rise under the mouse: height, and radius in CSS px. */
const HILL = 0.42;
const HILL_RADIUS = 170;
const FRAME_MS = 1000 / 30;
/** Quiet time before the drift winds down, and how long winding down (or back up) takes. */
const IDLE_MS = 12_000;
const EASE_MS = 3_000;
const TIDE_CONTROL = "[data-prsa-tide]";

// The land: a few long waves added together, [x frequency, y frequency, drift speed, phase,
// height]. No randomness, so the still drawing is the same every time and a resize never
// reshuffles it.
const WAVES = [
  [2.1, 0.35, 0.1, 0, 0.5],
  [-1.1, 2.7, 0.07, 1.57, 0.45],
  [3.4, 3.1, -0.05, 0.4, 0.22],
  [5.2, -4.1, 0.04, 0, 0.1],
  [0.8, -0.9, 0.03, 2.2, 0.3],
] as const;

export interface Hill {
  x: number;
  y: number;
  /** 0 (flat) to 1 (full height). */
  up: number;
}

/**
 * Fill `out` with ground heights at the (nx by ny) grid corners, `cell` CSS px apart, anchored at
 * the top left. Every wave and the hill split into an x part times a y part, so the trigonometry
 * is per row and per column, not per corner.
 */
export function landHeights(
  out: Float32Array,
  nx: number,
  ny: number,
  cell: number,
  unit: number,
  t: number,
  hill: Hill,
): void {
  out.fill(0, 0, nx * ny);
  const sx = new Float32Array(nx);
  const cx = new Float32Array(nx);
  for (const [fx, fy, speed, phase, height] of WAVES) {
    for (let i = 0; i < nx; i++) {
      const a = ((i * cell) / unit) * fx + t * speed + phase;
      sx[i] = Math.sin(a) * height;
      cx[i] = Math.cos(a) * height;
    }
    for (let j = 0; j < ny; j++) {
      const b = ((j * cell) / unit) * fy;
      const sy = Math.sin(b);
      const cy = Math.cos(b);
      const row = j * nx;
      for (let i = 0; i < nx; i++) out[row + i] += sx[i] * cy + cx[i] * sy;
    }
  }
  if (hill.up < 0.001) return;
  const bell = (d: number) => Math.exp(-(d * d) / (HILL_RADIUS * HILL_RADIUS));
  for (let i = 0; i < nx; i++) sx[i] = bell(i * cell - hill.x) * HILL * hill.up;
  for (let j = 0; j < ny; j++) {
    const y = bell(j * cell - hill.y);
    if (y < 0.002) continue;
    const row = j * nx;
    for (let i = 0; i < nx; i++) out[row + i] += sx[i] * y;
  }
}

/**
 * Marching squares for one cell. Corners run clockwise from the top left: a, b, c, d. Pushes the
 * line pieces where the ground crosses `level` as x1, y1, x2, y2 in grid units. On a saddle the
 * low side stays joined, which is the same choice wetPolygon makes, so the waterline is always
 * exactly the edge of the water.
 */
export function crossCell(
  out: number[],
  i: number,
  j: number,
  a: number,
  b: number,
  c: number,
  d: number,
  level: number,
): void {
  const la = a < level;
  const lb = b < level;
  const lc = c < level;
  const ld = d < level;
  const top = la !== lb;
  const right = lb !== lc;
  const bottom = ld !== lc;
  const left = la !== ld;
  if (!top && !right && !bottom && !left) return;
  const T = () => out.push(i + (level - a) / (b - a), j);
  const R = () => out.push(i + 1, j + (level - b) / (c - b));
  const B = () => out.push(i + (level - d) / (c - d), j + 1);
  const L = () => out.push(i, j + (level - a) / (d - a));
  if (top && right && bottom && left) {
    if (la) {
      T(); R(); B(); L();
    } else {
      T(); L(); R(); B();
    }
    return;
  }
  if (top) T();
  if (right) R();
  if (bottom) B();
  if (left) L();
}

/** The part of one cell that lies below `level`, as x, y pairs in grid units. Empty when dry. */
export function wetPolygon(
  i: number,
  j: number,
  a: number,
  b: number,
  c: number,
  d: number,
  level: number,
): number[] {
  const out: number[] = [];
  const edge = (x0: number, y0: number, v0: number, x1: number, y1: number, v1: number) => {
    if (v0 < level) out.push(x0, y0);
    if (v0 < level !== v1 < level) {
      const m = (level - v0) / (v1 - v0);
      out.push(x0 + (x1 - x0) * m, y0 + (y1 - y0) * m);
    }
  };
  edge(i, j, a, i + 1, j, b);
  edge(i + 1, j, b, i + 1, j + 1, c);
  edge(i + 1, j + 1, c, i, j + 1, d);
  edge(i, j + 1, d, i, j, a);
  return out;
}

export function LoginMesh() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvas.getContext("2d");
    } catch {
      // No canvas: the page is already complete without the drawing.
    }
    // Every browser that can show the drawing has both observers; without them it is left out,
    // because an error thrown here would take the sign-in form down with it.
    if (!ctx || typeof ResizeObserver !== "function" || typeof MutationObserver !== "function") return;

    let width = 0;
    let height = 0;
    let cell = 10;
    let unit = 260;
    let nx = 0;
    let ny = 0;
    let land = new Float32Array(0);

    // Time in seconds, advanced by hand so a hidden tab or a rest never makes the land jump.
    let t = 0;
    let flow = 1; // drift speed, 0 at rest
    let quiet = 0; // ms since the last input
    let tide = 0;
    const hill: Hill = { x: 0, y: 0, up: 0 };
    const mouse = { x: 0, y: 0, over: false };

    // Each door keeps its own identity: the app's --accent (platform green where the token does
    // not reach the login route) and the page's own text colour. The canvas takes any CSS colour
    // and ignores a value it cannot read, so the fallback is set first and nothing is parsed here.
    let accent = "#00AB61";
    let ink = "#15171b";
    let shore = accent;
    // The land's contours lean toward the accent too, so the whole map belongs to the door.
    let contour = ink;
    // Water is fainter on a dark page at the same strength, so it gets a little more there.
    let water = 0.09;
    function readColours() {
      if (!canvas || !ctx) return;
      const usable = (value: string, fallback: string) => {
        if (!value) return fallback;
        ctx.fillStyle = fallback;
        ctx.fillStyle = value;
        return ctx.fillStyle as string;
      };
      const raw = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim();
      accent = usable(raw, "#00AB61");
      ink = usable(getComputedStyle(canvas).color, "#15171b");
      shore = usable(`color-mix(in srgb, ${accent} 66%, ${ink})`, accent);
      contour = usable(`color-mix(in srgb, ${accent} 55%, ${ink})`, ink);
      water = document.documentElement.classList.contains("dark") ? 0.14 : 0.09;
    }

    const thin: number[] = [];
    const index: number[] = [];
    const wetThin: number[] = [];
    const wetIndex: number[] = [];
    const waterline: number[] = [];

    function stroke(lines: number[], colour: string, alpha: number, lineWidth: number) {
      if (!ctx || !lines.length) return;
      ctx.strokeStyle = colour;
      ctx.globalAlpha = alpha;
      ctx.lineWidth = lineWidth;
      ctx.beginPath();
      for (let k = 0; k < lines.length; k += 4) {
        ctx.moveTo(lines[k] * cell, lines[k + 1] * cell);
        ctx.lineTo(lines[k + 2] * cell, lines[k + 3] * cell);
      }
      ctx.stroke();
    }

    function paint() {
      if (!ctx || nx < 2 || ny < 2) return;
      landHeights(land, nx, ny, cell, unit, t, hill);
      const sea = SEA + tide * TIDE + Math.sin(t * 0.35) * 0.03;
      thin.length = index.length = wetThin.length = wetIndex.length = waterline.length = 0;

      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, width, height);
      // The land is a shade off the page, so the card reads as a lighter sheet lying on it.
      ctx.fillStyle = contour;
      ctx.globalAlpha = 0.04;
      ctx.fillRect(0, 0, width, height);
      ctx.beginPath();
      for (let j = 0; j < ny - 1; j++) {
        let wetFrom = -1; // start of a run of fully wet cells, filled as one strip
        for (let i = 0; i < nx - 1; i++) {
          const k = j * nx + i;
          const a = land[k];
          const b = land[k + 1];
          const c = land[k + nx + 1];
          const d = land[k + nx];
          const low = Math.min(a, b, c, d);
          const high = Math.max(a, b, c, d);
          if (high < sea) {
            if (wetFrom < 0) wetFrom = i;
          } else {
            if (wetFrom >= 0) ctx.rect(wetFrom * cell, j * cell, (i - wetFrom) * cell, cell);
            wetFrom = -1;
            if (low < sea) {
              const p = wetPolygon(i, j, a, b, c, d, sea);
              ctx.moveTo(p[0] * cell, p[1] * cell);
              for (let q = 2; q < p.length; q += 2) ctx.lineTo(p[q] * cell, p[q + 1] * cell);
              ctx.closePath();
              crossCell(waterline, i, j, a, b, c, d, sea);
            }
          }
          for (let n = Math.ceil(low / STEP); n * STEP <= high; n++) {
            const level = n * STEP;
            const heavy = n % INDEX_EVERY === 0;
            const into = level < sea ? (heavy ? wetIndex : wetThin) : heavy ? index : thin;
            crossCell(into, i, j, a, b, c, d, level);
          }
        }
        if (wetFrom >= 0) ctx.rect(wetFrom * cell, j * cell, (nx - 1 - wetFrom) * cell, cell);
      }
      ctx.fillStyle = accent;
      ctx.globalAlpha = water;
      ctx.fill();

      // Three weights that read apart at a glance: contour, index contour, shoreline.
      stroke(thin, contour, 0.2, 0.8);
      stroke(index, contour, 0.38, 1.3);
      stroke(wetThin, accent, 0.34, 0.8);
      stroke(wetIndex, accent, 0.54, 1.3);
      stroke(waterline, shore, 0.86, 2.1);
    }

    let raf = 0;
    let last = 0;
    let broken = false;
    // The drawing is decoration on the owner's front door: if it ever throws, it ends quietly.
    function guarded(work: () => void) {
      if (broken) return;
      try {
        work();
      } catch {
        broken = true;
        stopLoop();
      }
    }

    function resize() {
      if (!canvas || !ctx) return;
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.round(rect.width * dpr);
      const h = Math.round(rect.height * dpr);
      width = rect.width;
      height = rect.height;
      canvas.width = w;
      canvas.height = h;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.lineJoin = "round";
      ctx.lineCap = "round";
      // A coarser grid on phones, and a cap on the number of cells on very large screens.
      cell = Math.max(width < 640 ? 10 : 8.5, Math.sqrt((width * height) / 18_000));
      unit = Math.max(185, Math.min(270, width / 5));
      nx = Math.ceil(width / cell) + 1;
      ny = Math.ceil(height / cell) + 1;
      land = new Float32Array(nx * ny);
      // Always redraw here, not only from the loop: setting the size clears the canvas, the first
      // call can still see a 0x0 box, and a resting or reduced-motion page has no next frame.
      paint();
    }

    const rmq =
      typeof window.matchMedia === "function"
        ? window.matchMedia("(prefers-reduced-motion: reduce)")
        : null;
    let reduceMotion = !!rmq?.matches;
    const canHover =
      typeof window.matchMedia === "function" && window.matchMedia("(hover: hover)").matches;

    // Asked of the live page every frame rather than remembered from enter and leave events: the
    // portal swaps its button for a spinner while it is still under the mouse, and a removed
    // element never says goodbye.
    function tideWanted() {
      return !!document.querySelector(
        canHover
          ? `${TIDE_CONTROL}:hover, ${TIDE_CONTROL}:focus-visible, [data-prsa-busy]`
          : `${TIDE_CONTROL}:focus-visible, [data-prsa-busy]`,
      );
    }

    // Move `from` toward `to` with a time constant, independent of the frame rate, and land on it.
    function settle(from: number, to: number, dt: number, constant: number) {
      const next = from + (to - from) * (1 - Math.exp(-dt / constant));
      return Math.abs(to - next) < 0.002 ? to : next;
    }

    function step(ts: number) {
      raf = requestAnimationFrame(step);
      if (last && ts - last < FRAME_MS - 2) return;
      const dt = last ? Math.min(ts - last, 100) : 0;
      last = ts;
      guarded(() => {
        quiet += dt;
        const ramp = dt / EASE_MS;
        flow = quiet < IDLE_MS ? Math.min(1, flow + ramp) : Math.max(0, flow - ramp);
        t += (dt / 1000) * flow * flow * (3 - 2 * flow);
        const wanted = tideWanted() ? 1 : 0;
        tide = settle(tide, wanted, dt, 700);
        const up = mouse.over ? 1 : 0;
        hill.up = settle(hill.up, up, dt, 450);
        hill.x = settle(hill.x, mouse.x, dt, 220);
        hill.y = settle(hill.y, mouse.y, dt, 220);
        paint();
        const still =
          tide === wanted && hill.up === up && (up === 0 || (hill.x === mouse.x && hill.y === mouse.y));
        if (flow === 0 && still) stopLoop();
      });
    }

    function startLoop() {
      if (raf || broken || reduceMotion || document.visibilityState === "hidden") return;
      last = 0;
      raf = requestAnimationFrame(step);
    }
    function stopLoop() {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    }
    function wake() {
      quiet = 0;
      startLoop();
    }

    const onRmChange = () => {
      reduceMotion = !!rmq?.matches;
      if (reduceMotion) {
        stopLoop();
        t = tide = hill.up = 0;
        guarded(paint);
      } else {
        wake();
      }
    };

    // Nothing is drawn in a hidden tab. Coming back redraws once in any case, because a browser
    // may have thrown the canvas away in the meantime.
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        stopLoop();
      } else {
        guarded(paint);
        wake();
      }
    };

    // Mouse only. A finger on the page is about to press something, not to look at the map.
    const onMouse = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      const rect = canvas.getBoundingClientRect();
      mouse.x = e.clientX - rect.left;
      mouse.y = e.clientY - rect.top;
      mouse.over = true;
      // A flat hill has no place yet, so it rises where the mouse is instead of sliding there.
      if (hill.up < 0.01) {
        hill.x = mouse.x;
        hill.y = mouse.y;
      }
      wake();
    };
    const onPageLeave = () => {
      mouse.over = false;
      startLoop();
    };
    const onFocus = (e: Event) => {
      if (e.target instanceof Element && e.target.closest(TIDE_CONTROL)) wake();
    };

    // The theme is a class or attribute on <html>, and a dark accent is its own colour.
    const themed = new MutationObserver(() =>
      guarded(() => {
        readColours();
        if (!raf) paint();
      }),
    );

    const ro = new ResizeObserver(() => guarded(resize));
    guarded(() => {
      readColours();
      resize();
      // The finished drawing is the default; the fade only plays on top of it.
      if (!reduceMotion) canvas.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 500, easing: "ease-out" });
    });
    ro.observe(canvas);
    themed.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "data-theme", "style"] });
    rmq?.addEventListener?.("change", onRmChange);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pointermove", onMouse, { passive: true });
    window.addEventListener("focusin", onFocus);
    window.addEventListener("focusout", onFocus);
    // A press on a sign-in control starts the drawing again, so the tide can follow it on touch.
    window.addEventListener("click", onFocus);
    document.documentElement.addEventListener("pointerleave", onPageLeave);
    startLoop();

    return () => {
      stopLoop();
      ro.disconnect();
      themed.disconnect();
      rmq?.removeEventListener?.("change", onRmChange);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pointermove", onMouse);
      window.removeEventListener("focusin", onFocus);
      window.removeEventListener("focusout", onFocus);
      window.removeEventListener("click", onFocus);
      document.documentElement.removeEventListener("pointerleave", onPageLeave);
    };
  }, []);

  // Inline styles ONLY (no Tailwind - external hosts never scan this file), and
  // pointer-events:none belt-and-suspenders with the wrappers that mount it.
  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      style={{ display: "block", width: "100%", height: "100%", pointerEvents: "none" }}
    />
  );
}
