// Handheld mode (Legion Go, Steam Deck, ROG Ally and friends): detection, interface size and the "Handheld" graphics
// preset with dynamic resolution. Kept apart from renderer.js on purpose: the preset is added to QUALITY from here and
// the resolution controller only moves G.quality.pixelRatio and calls the renderer's own resize().
//   G.settings.handheld  'auto' | 'on' | 'off'     interface and HUD sizing for a small screen held at arm's length
//   G.settings.uiScale   'auto' | 0.9 | 1 | 1.2 | 1.4   extra interface size on top (any mode)
//   G.settings.quality   'handheld' picks the preset explicitly; 'auto' picks it on a detected handheld
import { G } from '../g.js';
import { clamp } from '../util.js';
import { QUALITY, resize, presetPickers } from './renderer.js';

// The Handheld preset (Z1 Extreme / 780M, Steam Deck): judged on a 2560x1600 panel held at arm's length, so it favours a
// sharp, steady picture over a blurry 60. The scene renders at a resolution set by the frame-rate mode (Settings > Frame
// rate) and is upscaled edge-adaptively to the panel and sharpened there (renderer.js, postfx.js FS_EASU / FS_RCAS).
// Cheap half-resolution ambient occlusion, screen-space contact shadows, a 2048 shadow map over 70 m with a coarse far
// cascade redrawn every 8th frame, cloud shadows, light shafts, a small reflection probe for car paint, wet-street
// reflections only while the ground is wet, depth of field in cutscenes. No motion blur, no heat haze.
QUALITY.handheld = { ...QUALITY.medium, id: 'handheld', level: 1, name: 'Handheld', pixelRatio: 2, budget: 2.0e6, tex: 1024, aniso: 8, shadows: true, shadowMap: 2048, shadowRange: 70, shadowSoft: 1.5, cascade: 1024, cascadeRange: 420, post: true, bloom: true, ao: 1, ssr: 1, ssrWet: true, shafts: true, dof: true, mb: '', clouds: true, haze: false, contact: true, probe: 32, far: 1300, fog: 0.0014, rain: 900, traffic: 18, peds: 18, parked: 12, msaa: 0, handheld: true, upscale: true, outBudget: 4.2e6, rcas: 0.85, dynRes: true };
// Settings > Frame rate on the Handheld preset: the frame rate the resolution controller holds, the render budget at full
// scale and the lowest scale it may drop to (the floor stays sharp: 0.8 x 2.0 MP is still 1430x895 on a 16:10 panel).
export const HH_MODES = {
  performance: { target: 60, budget: 1.3e6, min: 0.75, label: 'Performance (60)' },
  balanced: { target: 40, budget: 2.0e6, min: 0.8, label: 'Balanced (40)' },
  quality: { target: 30, budget: 2.9e6, min: 0.85, label: 'Quality (30)' },
};
export function hhMode() { const m = G.settings && G.settings.perfMode; return HH_MODES[m] ? m : 'balanced'; }
// the table the resolution controller reads: the preset's own (Lite: lite.js) or the handheld one
export function dynModes() { const q = G.quality; return (q && q.dynModes) || HH_MODES; }

// native panels of the common handhelds (physical pixels, either orientation)
const PANELS = [[1280, 800], [2560, 1600], [1920, 1200], [1920, 1080]];
function physical() { const d = window.devicePixelRatio || 1; const w = Math.round(screen.width * d), h = Math.round(screen.height * d); return [Math.max(w, h), Math.min(w, h)]; }
// a handheld-like device: a touch screen at a handheld panel size, and (for the panels laptops share) a controller
export function looksHandheld() {
  try {
    if (/\bCrOS\b/.test(navigator.userAgent || '')) return false; // a touch Chromebook at 1280x800 is not a gaming handheld
    const [w, h] = physical(), touch = navigator.maxTouchPoints > 0, pad = !!(G.input && G.input.padSeen) || !!G.settings.hhSeen;
    const panel = PANELS.findIndex(([a, b]) => Math.abs(w - a) < 8 && Math.abs(h - b) < 8);
    if (panel < 0 || !touch) return false;
    return panel <= 1 || pad; // 1280x800 and 2560x1600 touch panels are Deck / Legion Go; 1920-wide ones need a pad too
  } catch (e) { return false; }
}
export function handheldOn() { const m = G.settings.handheld || 'auto'; return m === 'on' || (m === 'auto' && looksHandheld()); }
// graphics on Auto: a handheld gets the Handheld preset (the renderer's platform-preset hook)
presetPickers.unshift(() => (handheldOn() ? QUALITY.handheld : null));

// ---------------------------------------------------------------- interface size
let lastKey = '';
export function applyUI() {
  const W = window.innerWidth, H = window.innerHeight, hh = handheldOn(), us = G.settings.uiScale, mul = us && us !== 'auto' ? +us || 1 : 1;
  // menus: as if laid out on a ~1050x650 screen, so text stays big at arm's length (1.22x on a Deck, 2.4x at 2560x1600)
  const uik = clamp((hh ? clamp(Math.min(W / 1280, H / 800) * 1.22, 1.1, 2.6) : 1) * mul, 0.8, 3);
  G.ui = G.ui || {}; G.ui.handheld = hh; G.ui.k = uik;
  G.ui.hudScale = (w, h, s) => hh ? clamp(Math.min(w / 1280, h / 800) * 1.12, 0.9, 2.8) * mul : clamp(s * mul, 0.5, 2.2);
  const key = hh + ':' + uik.toFixed(3); if (key === lastKey) return; lastKey = key;
  const de = document.documentElement; de.classList.toggle('handheld', hh); de.classList.toggle('uiz', Math.abs(uik - 1) > 0.02); de.style.setProperty('--uik', uik.toFixed(3));
  if (G.hud && G.hud._scale) G.hud._scale();
}
if (typeof window !== 'undefined') window.addEventListener('resize', () => { try { applyUI(); } catch (e) { /* ignore */ } });

// ---------------------------------------------------------------- dynamic resolution (Handheld and Lite presets)
// Holds the mode's frame rate by moving the render scale between the mode's floor and 1; a cutscene renders at full
// scale (depth of field and faces need the pixels; 30 fps is fine there). G.gfx.pinScale(k) pins it (tests, debugging).
export class DynRes {
  constructor() {
    const q = G.quality; this.on = !!(q && (q.handheld || (q.dynRes && q.dynModes))); this.lite = !!(q && q.lite); this.k = 1; this.acc = 0; this.n = 0; this.grace = 4; this.up = 0; this.fails = 0; this.cpuT = 0; this.probeFps = 0; this.probeK = 1; this.pinned = null; this.mode = hhMode(); this.cur = -1;
    G.dynRes = this;
    if (!this.on) return;
    G.noAdapt = true; // the renderer's own ladder stands down; this controller owns the resolution
    this._base(); this._apply();
    window.addEventListener('resize', () => { this._base(); this._apply(); });
  }
  _base() { const M = dynModes()[this.mode], a = Math.max(1, window.innerWidth * window.innerHeight); this.base = Math.min(window.devicePixelRatio || 1, Math.sqrt(M.budget / a)); }
  get scale() { return this.pinned != null ? this.pinned : (G.mode === 'cutscene' && !this.lite ? 1 : this.k); } // (Lite keeps adapting in cutscenes: it has no depth of field to feed)
  _apply() { const q = G.quality, k = this.scale, pr = Math.max(this.lite ? 0.25 : 0.35, this.base * k); this.cur = k; if (Math.abs(pr - q.pixelRatio) > 0.005) { q.pixelRatio = pr; try { resize(); } catch (e) { /* ignore */ } } }
  pin(k) { if (!this.on) return; this.pinned = k == null ? null : clamp(+k, 0.3, 1.5); this._apply(); }
  // real frame time in, once a second: drop resolution quickly when under the target, climb back slowly
  tick(dt) {
    if (!this.on) return;
    const m = hhMode(); if (m !== this.mode) { this.mode = m; this.k = 1; this.fails = 0; this.cpuT = 0; this.probeFps = 0; this.grace = 3; this._base(); this._apply(); }
    if (this.scale !== this.cur) this._apply(); // a cutscene starts or ends
    if (G.paused || G.noRender || document.hidden) { this.acc = this.n = 0; return; }
    this.acc += dt; this.n++; if (this.acc < 1) return;
    const fps = this.n / this.acc, D = dynModes()[this.mode]; this.acc = this.n = 0; this.fps = fps;
    if (this.justUp > 0) this.justUp--;
    if (this.grace > 0) { this.grace--; return; }
    if (this.pinned != null || (G.mode === 'cutscene' && !this.lite)) return;
    // Lite: did the last drop buy anything? On a machine whose processor is the limit, fewer pixels do not make more
    // frames: the scale goes back to where it was and stays there for a while, instead of sitting at the floor for nothing
    if (this.lite && this.probeFps > 0) {
      const was = this.probeFps, wasK = this.probeK; this.probeFps = 0;
      if (fps < was * 1.08 && fps < D.target * 0.92) { this.k = wasK; this._apply(); this.cpuT = 45; this.cpuBound = (this.cpuBound || 0) + 1; this.grace = 2; this.up = 0; return; }
    }
    if (this.cpuT > 0) this.cpuT--;
    if (fps < D.target * 0.92) {
      // (Lite steps down in big steps, so the frame rate before and after can be told apart)
      // (a climb that just failed is simply taken back)
      const back = this.lite && this.justUp > 0, step = this.lite ? (back ? 0.04 : fps < D.target * 0.6 ? 0.2 : 0.14) : fps < D.target * 0.75 ? 0.08 : 0.04;
      if (this.k > D.min && !(this.lite && this.cpuT > 0 && !back)) { if (this.lite && !back) { this.probeFps = fps; this.probeK = this.k; } this.k = Math.max(D.min, this.k - step); this._apply(); if (this.justUp > 0) this.fails++; }
      this.grace = 2; this.up = 0;
    }
    else if (fps >= D.target * 0.97 && this.k < 1) { this.up++; if (this.up >= 4 + this.fails * 4) { this.k = Math.min(1, this.k + 0.04); this._apply(); this.grace = 2; this.up = 0; this.justUp = 5; } } // a climb that fails soon after makes the next one wait longer
  }
}

// ---------------------------------------------------------------- frame cap (even pacing)
// Settings > Frame cap: 'auto' caps the Handheld preset at its mode's frame rate, snapped to a whole number of display
// refreshes where one fits (144 Hz: 48 or 36; 120 Hz: 40; 60 Hz: 30 or 60), so every frame stays on screen equally long.
// main.js asks frameGate(now) at the top of each animation frame; true = skip this one.
let vsync = 1000 / 60, lastRaf = 0, lastShown = 0;
export function capFps() {
  const c = G.settings && G.settings.fpsCap;
  if (c === 'off' || G.noRender) return 0;
  if (c && c !== 'auto') return +c || 0;
  return G.quality && G.quality.handheld ? HH_MODES[hhMode()].target : 0;
}
export function frameGate(now) {
  const d = now - lastRaf; lastRaf = now;
  if (d > 2 && d < 40) vsync += (d - vsync) * 0.05; // the display's refresh interval (the shortest rAF gaps)
  const cap = capFps(); if (!cap) { lastShown = now; return false; }
  const hz = 1000 / vsync, n = Math.max(1, Math.round(hz / cap)), snapped = Math.abs(hz / n - cap) <= cap * 0.22;
  const interval = snapped ? n * vsync : 1000 / cap;
  if (now - lastShown < interval - vsync * 0.5) return true;
  lastShown = now - lastShown > interval * 2.5 ? now : lastShown + interval;
  return false;
}
G.frameGate = frameGate;

// ---------------------------------------------------------------- what the player gets: live numbers
export function rendererLine() {
  const q = G.quality, g = G.gfx; if (!q || !g) return '';
  const [ow, oh] = g.outputSize, d = G.dynRes, cap = capFps();
  let s = `${q.name}${q.auto ? ' (auto)' : ''} · render ${g.renderW}x${g.renderH}${g.upscaling ? ` → screen ${ow}x${oh} (upscaled + sharpened)` : q.lowRes ? ` → window ${window.innerWidth}x${window.innerHeight}` : ''} · ${Math.round(G.fps)} fps`;
  if (d && d.on) s += ` · target ${dynModes()[d.mode].target}${cap ? ', capped' : ''} · scale ${Math.round(d.scale * 100)}%${d.pinned != null ? ' (pinned)' : ''}`;
  // (the draw calls and the graphics chip: with the two times, enough to tell from a photo of the screen what a slow machine is short of)
  let chip = ''; try { chip = String((g.gpu && g.gpu.renderer) || '').replace(/^ANGLE \(/, '').replace(/\)$/, '').replace(/,? ?(Direct3D|OpenGL|Vulkan|Metal)[^,]*/gi, '').slice(0, 44); } catch (e) { /* ignore */ }
  return s + ` · sim ${(G.simMs ?? G.perfStep ?? 0).toFixed(1)} ms · draw ${(G.drawMs ?? G.perfDraw ?? 0).toFixed(1)} ms · ${G.drawCalls || 0} calls` + (chip ? ` · ${chip}` : '');
}
let ovEl = null, ovT = 0;
function overlay() {
  const on = !!(G.settings && G.settings.perfOverlay);
  if (!on) { if (ovEl) ovEl.hidden = true; return; }
  if (!ovEl) { ovEl = document.createElement('div'); ovEl.style.cssText = 'position:fixed;left:8px;top:8px;z-index:9000;padding:4px 8px;border-radius:6px;background:rgba(0,0,0,.55);color:#cfe;font:600 12px/1.3 ui-monospace,monospace;pointer-events:none;white-space:nowrap'; document.body.appendChild(ovEl); }
  ovEl.hidden = false; ovEl.textContent = rendererLine();
}
// Settings rows (menus.js calls this where the renderer line was): frame cap, overlay, and the live renderer line
export function graphicsRows(rows, h) {
  const { seg } = h, s = G.settings;
  if (!s.fpsCap) s.fpsCap = 'auto';
  seg('Frame cap', 'fpsCap', [['auto', 'Auto'], ['off', 'Off'], ['30', '30'], ['40', '40'], ['60', '60']]);
  seg('Performance overlay', 'perfOverlay', [[false, 'Off'], [true, 'On']], () => { overlay(); });
  const r = document.createElement('div'); r.className = 'row'; r.innerHTML = '<label>Renderer</label><span class="val" style="min-width:0;white-space:normal;text-align:right"></span>'; rows.appendChild(r);
  const v = r.querySelector('.val'), up = () => { if (!r.isConnected) { clearInterval(t); return; } v.textContent = rendererLine(); };
  const t = setInterval(up, 500); up();
}
G.gfxRows = graphicsRows;
if (typeof window !== 'undefined') setInterval(() => { if ((G.settings && G.settings.perfOverlay) || ovEl) overlay(); }, 500);
