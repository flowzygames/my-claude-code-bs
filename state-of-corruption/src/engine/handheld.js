// Handheld mode (Legion Go, Steam Deck, ROG Ally and friends): detection, interface size and the "Handheld" graphics
// preset with dynamic resolution. Kept apart from renderer.js on purpose: the preset is added to QUALITY from here and
// the resolution controller only moves G.quality.pixelRatio and calls the renderer's own resize().
//   G.settings.handheld  'auto' | 'on' | 'off'     interface and HUD sizing for a small screen held at arm's length
//   G.settings.uiScale   'auto' | 0.9 | 1 | 1.2 | 1.4   extra interface size on top (any mode)
//   G.settings.quality   'handheld' picks the preset explicitly; 'auto' picks it on a detected handheld
import { G } from '../g.js';
import { clamp } from '../util.js';
import { QUALITY, resize, presetPickers } from './renderer.js';

// 60 fps on an integrated AMD APU (Z1 Extreme / 780M, Steam Deck's Van Gogh): the Medium look without ambient
// occlusion, screen-space reflections, light shafts, depth of field or motion blur, a smaller shadow map over a shorter
// range, lighter crowds and traffic, TAA, and a render resolution that follows the frame rate (DynRes below).
QUALITY.handheld = { ...QUALITY.medium, id: 'handheld', level: 1, name: 'Handheld', pixelRatio: 1, budget: 1.15e6, aniso: 4, shadows: true, shadowMap: 1024, shadowRange: 55, shadowSoft: 1.3, cascade: 0, post: true, bloom: true, ao: 0, ssr: 0, shafts: false, dof: false, mb: '', clouds: false, probe: 0, far: 1050, fog: 0.0017, rain: 700, traffic: 18, peds: 18, parked: 11, msaa: 0, handheld: true, dynRes: { budget: 1.15e6, min: 0.6, target: 58 } };

// native panels of the common handhelds (physical pixels, either orientation)
const PANELS = [[1280, 800], [2560, 1600], [1920, 1200], [1920, 1080]];
function physical() { const d = window.devicePixelRatio || 1; const w = Math.round(screen.width * d), h = Math.round(screen.height * d); return [Math.max(w, h), Math.min(w, h)]; }
// a handheld-like device: a touch screen at a handheld panel size, and (for the panels laptops share) a controller
export function looksHandheld() {
  try {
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

// ---------------------------------------------------------------- dynamic resolution (Handheld preset only)
export class DynRes {
  constructor() {
    const q = G.quality; this.on = !!(q && q.handheld); this.k = 1; this.acc = 0; this.n = 0; this.grace = 4; this.up = 0; this.fails = 0;
    if (!this.on) return;
    G.noAdapt = true; // the renderer's own ladder stands down; this controller owns the resolution
    const dpr = window.devicePixelRatio || 1, area = Math.max(1, window.innerWidth * window.innerHeight);
    this.base = Math.min(dpr, Math.sqrt(q.dynRes.budget / area)); this._apply();
    window.addEventListener('resize', () => { const a = Math.max(1, window.innerWidth * window.innerHeight); this.base = Math.min(window.devicePixelRatio || 1, Math.sqrt(q.dynRes.budget / a)); this._apply(); });
  }
  _apply() { const q = G.quality, pr = Math.max(0.35, this.base * this.k); if (Math.abs(pr - q.pixelRatio) > 0.005) { q.pixelRatio = pr; try { resize(); } catch (e) { /* ignore */ } } }
  // real frame time in, once a second: drop resolution quickly when under the target, climb back slowly
  tick(dt) {
    if (!this.on || G.paused || G.noRender || document.hidden) { this.acc = this.n = 0; return; }
    this.acc += dt; this.n++; if (this.acc < 1) return;
    const fps = this.n / this.acc, D = G.quality.dynRes; this.acc = this.n = 0; this.fps = fps;
    if (this.justUp > 0) this.justUp--;
    if (this.grace > 0) { this.grace--; return; }
    if (fps < D.target - 3) { const step = fps < 45 ? 0.12 : 0.06; if (this.k > D.min) { this.k = Math.max(D.min, this.k - step); this._apply(); if (this.justUp > 0) this.fails++; } this.grace = 2; this.up = 0; }
    else if (fps >= D.target && this.k < 1) { this.up++; if (this.up >= 4 + this.fails * 4) { this.k = Math.min(1, this.k + 0.05); this._apply(); this.grace = 2; this.up = 0; this.justUp = 5; } } // a climb that fails soon after makes the next one wait longer
  }
}
