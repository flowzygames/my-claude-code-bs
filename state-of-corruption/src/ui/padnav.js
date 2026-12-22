// Controller navigation for every DOM screen: a visible focus highlight, spatial movement with the d-pad or left stick
// (wrapping round where it makes sense), A to select, B to go back, LB / RB for tabs, left / right to adjust sliders,
// the right stick to scroll, Start to resume. Also: confirmation dialogs, the button-remapping screen, the controller
// rows in Settings, hold-to-skip for cutscenes, the HUD's d-pad legend, the embedded-page notice, and the per-frame
// upkeep for rumble and the handheld resolution controller.
//
// Registering a screen (the API for any future screen):
//   const h = G.padnav.register({
//     id: 'myscreen', priority: 20,           // higher wins when several are open
//     active: () => el.classList.contains('on'),
//     root: () => el,                          // where focusable items live
//     items: 'button, [data-nav]',             // selector (or a function returning elements); default: buttons and sliders
//     back: () => close(), tabs: (dir) => ..., start: () => ...,   // optional B, LB/RB and Start handlers
//     hints: () => [['A', 'Select'], ['B', 'Back']],               // optional hint bar
//     capture: true,                           // the game ignores the pad while this screen is up (default)
//     self: false, passive: false,             // self: the screen reads the pad itself; passive: no focus movement
//     tick: (dt, nav) => {},                   // optional per-frame hook
//   }); h.remove();
import { G } from '../g.js';
import { el, clamp } from '../util.js';
import * as GL from './glyphs.js';
import { PAD_DEFAULTS, PAD_LABELS, PAD_BINDABLE, PAD_BTN, PAD_ACT_NAMES } from '../engine/input.js';
import { Rumble } from '../engine/rumble.js';
import { DynRes, applyUI, looksHandheld } from '../engine/handheld.js';

const CSS = `
html.dev-pad body{cursor:none}
html.dev-pad .pn-focus{outline:3px solid #ffd23d!important;outline-offset:3px;box-shadow:0 0 0 7px rgba(255,210,61,.22),0 0 22px rgba(255,210,61,.55)!important;border-radius:8px;position:relative;z-index:1}
html.dev-pad .mi.pn-focus{color:#fff!important;transform:translateX(18px);outline-offset:6px}html.dev-pad .mi.pn-focus::before{width:14px}
html.dev-pad .tab.pn-focus{color:#fff!important}
html.dev-pad .row:has(.pn-focus){border-color:rgba(255,210,61,.55);background:rgba(255,210,61,.07)}
html.dev-pad input[type=range].pn-focus{outline-offset:6px}
html.dev-pad .ph-row.pn-focus{outline-offset:-2px;background:rgba(255,210,61,.08)}
html.dev-pad .shp-it.sel,html.dev-pad .shp-menu button.sel,html.dev-pad .shp-kp button.sel{outline:3px solid #ffd23d!important;outline-offset:2px;box-shadow:0 0 18px rgba(255,210,61,.5)!important}
html.dev-pad .touch,html.dev-kbm .touch{display:none!important}
.gl{display:inline-block;height:1.5em;width:auto;vertical-align:-.42em;margin:0 .1em;filter:drop-shadow(0 1px 1px rgba(0,0,0,.55))}
.gl.gl-wide,.gl.gl-pill{height:1.35em;vertical-align:-.34em}.gl.gl-trig{height:1.45em}.gl.gl-mouse{height:1.4em;vertical-align:-.36em}
.gl-touch{display:inline-block;padding:0 .45em;border-radius:5px;background:rgba(255,255,255,.14);border:1px solid rgba(255,255,255,.4);font-size:.85em;letter-spacing:1px}
.gl-pair{display:inline-flex;align-items:center;gap:6px;margin:0 9px;white-space:nowrap}.gl-pair .gl{margin:0}
.prompt .gl{height:1.6em}.help .gl{height:1.45em}
.keys.padkeys b{display:flex;align-items:center;gap:2px}.keys.padkeys .gl{height:1.6em}
.pn-bar{position:absolute;left:50%;bottom:14px;transform:translateX(-50%);padding:6px 10px;border-radius:999px;background:rgba(6,8,12,.82);border:1px solid rgba(255,255,255,.14);font:700 15px var(--body);letter-spacing:.8px;text-transform:uppercase;color:#e8ecf1;pointer-events:none;z-index:60;opacity:0;transition:opacity .2s;white-space:nowrap}
.pn-bar.on{opacity:1}
/* while the hint bar shows, a pause / settings / shop panel leaves room for it at the bottom */
html.pn-bar-on .modal{padding-bottom:calc(58px * var(--uik,1));box-sizing:border-box}
html.pn-bar-on .modal>.panel:not(.wide){max-height:calc(100vh - 116px)}
html.pn-bar-on.uiz .modal>.panel:not(.wide){max-height:calc((100vh - 116px * var(--uik)) / var(--uik))}
.pn-dpad{position:absolute;left:24px;bottom:calc(22px + 282px * var(--hs));display:grid;grid-template-columns:auto auto auto;grid-template-rows:auto auto auto;align-items:center;justify-items:center;gap:1px 4px;font:700 12px var(--body);letter-spacing:.8px;text-transform:uppercase;color:#eef1f5;text-shadow:0 1px 3px #000;pointer-events:none;opacity:0;transition:opacity .35s;transform:scale(var(--hs));transform-origin:left bottom}
.pn-dpad.on{opacity:.92}.pn-dpad .c{grid-area:2/2}.pn-dpad .c .gl{height:30px}.pn-dpad .u{grid-area:1/2}.pn-dpad .d{grid-area:3/2}.pn-dpad .l{grid-area:2/1;justify-self:end}.pn-dpad .r{grid-area:2/3;justify-self:start}
.pn-dpad span{padding:1px 6px;border-radius:4px;background:rgba(6,8,12,.62)}.pn-dpad span:empty{display:none}
.touchhud .pn-dpad{display:none}
.pn-layer{position:absolute;inset:0;display:none;align-items:center;justify-content:center;background:rgba(3,5,8,.7);pointer-events:auto;z-index:70;backdrop-filter:blur(2px)}
.pn-layer.on{display:flex}
.pn-box{width:min(560px,92vw);max-height:90vh;display:flex;flex-direction:column;background:linear-gradient(180deg,rgba(18,22,30,.98),rgba(9,11,16,.99));border:1px solid var(--line);border-radius:14px;box-shadow:0 30px 90px rgba(0,0,0,.7);overflow:hidden}
.pn-box h2{margin:0;padding:16px 22px 8px;font:400 30px var(--head);letter-spacing:3px;color:#fff}
.pn-box p{margin:0;padding:0 22px 14px;font:500 17px/1.4 var(--body);color:#cfd5dd}
.pn-box .pf{display:flex;gap:10px;justify-content:flex-end;padding:12px 22px;border-top:1px solid var(--line)}
.pn-remap .pn-box{width:min(940px,96vw)}
.pn-rmcols{display:grid;grid-template-columns:1fr 1fr;gap:6px 22px;padding:4px 22px 12px;overflow:auto}
.pn-rmcols h3{grid-column:span 1;margin:6px 0 2px;font:400 20px var(--head);letter-spacing:3px;color:var(--amber)}
.pn-rm{display:flex;width:100%;margin-bottom:5px;align-items:center;justify-content:space-between;gap:10px;padding:7px 12px;background:rgba(255,255,255,.04);border:1px solid var(--line);border-radius:8px;font:600 15px var(--body);text-align:left;color:#e8ecf1}
.pn-rm b{display:flex;align-items:center;min-width:44px;justify-content:flex-end}.pn-rm b .gl{height:1.7em}
.pn-rm.listen{border-color:#ffd23d;background:rgba(255,210,61,.14);animation:pnBlink .7s infinite alternate}@keyframes pnBlink{to{background:rgba(255,210,61,.04)}}
.pn-rmnote{padding:0 22px 10px;font:600 14px var(--body);color:var(--dim)}
.skip .pn-skip{position:relative;display:inline-flex;align-items:center;justify-content:center;width:2.5em;height:2.5em;vertical-align:middle;margin-right:8px}
.skip .pn-skip svg.ring{position:absolute;inset:0;width:100%;height:100%;transform:rotate(-90deg)}
.skip .pn-skip .gl{height:1.45em;margin:0;vertical-align:0}
.skip .ring circle{fill:none;stroke-width:3.6}.skip .ring .bg{stroke:rgba(255,255,255,.18)}.skip .ring .fg{stroke:#ffd23d;stroke-dasharray:100;stroke-dashoffset:calc(100 - var(--p,0) * 100)}
html.dev-pad .skip{padding:4px 14px 4px 6px!important}
.pn-note{margin-top:8px;max-width:460px;margin-left:auto;padding:8px 12px;border-radius:8px;background:rgba(255,176,61,.12);border:1px solid rgba(255,176,61,.45);color:#ffe3b0;font:600 13px/1.35 var(--body);letter-spacing:.3px;text-align:left;pointer-events:auto}
.pn-cont{margin-top:4px;font:700 15px var(--body);letter-spacing:2px;text-transform:uppercase;color:#dfe4ea;opacity:0;animation:nin .4s 1.2s forwards}
html:not(.dev-pad) .pn-cont{display:none}
/* interface size (handheld mode or the Interface size setting): menus are zoomed, with their viewport-relative sizes
   divided back so they still fit the screen; the HUD grows through --hs */
html.uiz .modal>.panel:not(.wide){zoom:var(--uik);width:min(980px,calc(96vw / var(--uik)));max-height:calc(94vh / var(--uik))}
html.uiz .shp-p{zoom:var(--uik);width:min(760px,calc(96vw / var(--uik)));max-height:calc(94vh / var(--uik))}
html.uiz .mm-wrap{zoom:var(--uik);left:calc(clamp(22px,7vw,110px) / var(--uik));width:min(560px,calc(86vw / var(--uik)))}
html.uiz .mm-wrap .logo .l2{font-size:clamp(64px,calc(12.5vw / var(--uik)),168px)}html.uiz .mm-wrap .logo .l1{font-size:clamp(26px,calc(4.4vw / var(--uik)),52px)}
html.uiz .mm-wrap .mi{font-size:clamp(24px,calc(3.6vw / var(--uik)),40px)!important}
html.uiz .mm-hint,html.uiz .mm-foot{zoom:var(--uik);right:calc(4vw / var(--uik));bottom:calc(3.5vh / var(--uik))}html.uiz .mm-foot{right:auto;left:calc(clamp(22px,7vw,110px) / var(--uik))}
html.uiz .choice{zoom:var(--uik);width:min(620px,calc(92vw / var(--uik)));bottom:calc(16vh / var(--uik))}
html.uiz .result .rn,html.uiz .result .rr,html.uiz .result .rbtns,html.uiz .result .pn-cont{zoom:var(--uik)}html.uiz .result .rn{max-width:calc(80vw / var(--uik))}
html.uiz .pn-box{zoom:var(--uik);width:min(560px,calc(92vw / var(--uik)));max-height:calc(92vh / var(--uik))}html.uiz .pn-remap .pn-box{width:min(940px,calc(96vw / var(--uik)))}
html.uiz .pn-bar,html.uiz .skip{zoom:var(--uik)}
html.handheld .hud .prompt,html.handheld .hud .pick,html.handheld .hud .callchip,html.handheld .hud .radio,html.handheld .hud .toast,html.handheld .hud .vlabel,html.handheld .bark,html.handheld .shp-hint,html.handheld .shp-loot,html.handheld .shp-rec{zoom:var(--hs)}
html.handheld .shp-hud{zoom:var(--hs);width:min(360px,calc(46vw / var(--hs)))}
`;

const NAV_ITEMS = 'button:not([disabled]), input[type=range], [data-nav]';
// the pause map (worldmap.js) drives itself from the pad while it is up: menu navigation steps aside
const mapOwnsPad = () => !!(G.worldmap && G.worldmap.wantsPad && G.worldmap.wantsPad());
const isPassive = (s) => (typeof s.passive === 'function' ? !!s.passive() : !!s.passive);
const visible = (e) => { if (!e || !e.isConnected) return false; if (e.checkVisibility && !e.checkVisibility({ visibilityProperty: true })) return false; const r = e.getBoundingClientRect(); return r.width > 2 && r.height > 2; };
const gap = (a0, a1, b0, b1) => Math.max(0, Math.max(a0, b0) - Math.min(a1, b1));

// spatial step: the nearest element in that direction, preferring ones that line up; wraps to the far side of the
// same row or column when nothing is left
function spatial(list, cur, dir, wrap) {
  const a = cur.getBoundingClientRect(), ax = a.left + a.width / 2, ay = a.top + a.height / 2, vert = dir === 'up' || dir === 'down';
  let best = null, bs = Infinity;
  // up / down: the nearest line first (so a short control on the next row is never skipped), then the closest across
  if (vert) {
    const C = [];
    for (const e of list) { if (e === cur) continue; const b = e.getBoundingClientRect(), by = b.top + b.height / 2; if (dir === 'down' ? by <= ay + 2 : by >= ay - 2) continue; C.push([e, b, Math.max(0, dir === 'down' ? b.top - a.bottom : a.top - b.bottom)]); }
    if (C.length) { const dMin = Math.min(...C.map((c) => c[2])); for (const [e, b, d] of C) { if (d > dMin + 10) continue; const s = gap(a.left, a.right, b.left, b.right) * 3 + Math.abs(b.left + b.width / 2 - ax) * 0.12; if (s < bs) { bs = s; best = e; } } return best; }
  }
  for (const e of list) {
    if (e === cur) continue; const b = e.getBoundingClientRect(), bx = b.left + b.width / 2, by = b.top + b.height / 2;
    let d, o;
    if (dir === 'down') { if (by <= ay + 2) continue; d = b.top - a.bottom; o = gap(a.left, a.right, b.left, b.right); }
    else if (dir === 'up') { if (by >= ay - 2) continue; d = a.top - b.bottom; o = gap(a.left, a.right, b.left, b.right); }
    else if (dir === 'right') { if (bx <= ax + 2) continue; d = b.left - a.right; o = gap(a.top, a.bottom, b.top, b.bottom); if (o > 0) continue; } // left / right stay on the row
    else { if (bx >= ax - 2) continue; d = a.left - b.right; o = gap(a.top, a.bottom, b.top, b.bottom); if (o > 0) continue; }
    const s = Math.max(d, -20) + o * 3 + Math.abs(vert ? bx - ax : by - ay) * 0.12;
    if (s < bs) { bs = s; best = e; }
  }
  if (best || !wrap) return best;
  for (const e of list) {
    if (e === cur) continue; const b = e.getBoundingClientRect(), bx = b.left + b.width / 2, by = b.top + b.height / 2;
    const o = vert ? gap(a.left, a.right, b.left, b.right) : gap(a.top, a.bottom, b.top, b.bottom); if (!vert && o > 0) continue; // rows wrap only within the row
    const s = (dir === 'down' ? by : dir === 'up' ? -by : dir === 'right' ? bx : -bx) + o * 3 + Math.abs(vert ? bx - ax : by - ay) * 0.12;
    if (s < bs) { bs = s; best = e; }
  }
  return best;
}
function scrollParent(e) { for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) { const st = getComputedStyle(p); if (/(auto|scroll)/.test(st.overflowY + st.overflowX) && (p.scrollHeight > p.clientHeight + 2 || p.scrollWidth > p.clientWidth + 2)) return p; } return null; }
// the nearest ancestor that scrolls (or would, given more content)
function scrollBox(e) { for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) { if (/(auto|scroll)/.test(getComputedStyle(p).overflowY)) return p; } return null; }
function bringIntoView(e) {
  const p = scrollParent(e); if (!p) return;
  const r = e.getBoundingClientRect(), q = p.getBoundingClientRect(), m = 14;
  if (r.top < q.top + m) p.scrollTop -= q.top + m - r.top; else if (r.bottom > q.bottom - m) p.scrollTop += r.bottom - (q.bottom - m);
  if (r.left < q.left + m) p.scrollLeft -= q.left + m - r.left; else if (r.right > q.right - m) p.scrollLeft += r.right - (q.right - m);
}

export class PadNav {
  constructor() {
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    const ui = document.getElementById('ui');
    this.screens = []; this.top = null; this.fEl = null; this.fIdx = 0; this.dir = { up: 0, down: 0, left: 0, right: 0 }; this.skipT = 0; this._capF = -1; this._cap = false;
    this.bar = el('div', 'pn-bar', '', ui);
    this.legend = el('div', 'pn-dpad', `<div class="c">${GL.padGlyph('DPAD')}</div><span class="u"></span><span class="d"></span><span class="l"></span><span class="r"></span>`, G.hud ? G.hud.root : ui);
    this.lg = { u: this.legend.querySelector('.u'), d: this.legend.querySelector('.d'), l: this.legend.querySelector('.l'), r: this.legend.querySelector('.r') }; this.legendKey = ''; this.legendT = 0;
    this.layer = el('div', 'pn-layer pn-confirm', '', ui); this.remapEl = el('div', 'pn-layer pn-remap', '', ui);
    this.rumble = G.rumble = new Rumble();
    this.dyn = new DynRes();
    applyUI();
    this._defaults();
    // a hovered item becomes the focus, so switching back to the pad carries on from where the mouse was
    document.addEventListener('pointerover', (e) => { const s = this.top; if (!s || s.self || isPassive(s) || G.input.lastDevice === 'pad') return; const t = e.target.closest && e.target.closest(NAV_ITEMS); if (t && this._list(s).includes(t)) this._focus(t, false, true); });
    window.addEventListener('soc-device', (e) => {
      if (e.detail === 'pad') {
        if (this.top && !this.fEl) this._ensure(this.top);
        if (G.input && G.input.padSeen) for (const n of document.querySelectorAll('.pn-note.soft')) n.remove(); // the pad works here after all
        // a handheld recognised once (touch panel + controller) starts on the Handheld preset next time (handheld.js)
        if (!G.settings.hhSeen && G.input && G.input.padSeen && looksHandheld()) { G.settings.hhSeen = true; if (G.save) G.save.saveSettings(); }
      }
      try { applyUI(); } catch (err) { /* ignore */ } this.legendKey = '';
    });
    // the cutscene SKIP button: a hold ring for the pad
    if (G.menus && G.menus.skipBtn) GL.bind(G.menus.skipBtn, { kbm: 'SKIP ▸', touch: 'SKIP ▸', pad: `<span class="pn-skip"><svg class="ring" viewBox="0 0 36 36"><circle class="bg" cx="18" cy="18" r="15.5" pathLength="100"/><circle class="fg" cx="18" cy="18" r="15.5" pathLength="100"/></svg>[[B]]</span>HOLD TO SKIP` });
  }
  // ---------------------------------------------------------------- registration
  register(spec) {
    const s = { priority: 0, capture: true, items: NAV_ITEMS, wrap: true, ...spec };
    this.screens.push(s); this.screens.sort((a, b) => b.priority - a.priority);
    return { remove: () => { const i = this.screens.indexOf(s); if (i >= 0) this.screens.splice(i, 1); } };
  }
  _topNow() { for (const s of this.screens) { try { if (s.active()) return s; } catch (e) { /* a screen not built yet */ } } return null; }
  // Input asks this every frame before handing pad presses to the game
  capturing() { if (this._capF !== G.frame) { this._capF = G.frame; const s = this._topNow(); this._cap = !!(s && s.capture) && !mapOwnsPad(); } return this._cap; }
  _list(s) { const r = s.root && s.root(); if (!r) return []; const it = typeof s.items === 'function' ? s.items(r) : r.querySelectorAll(s.items); return [...it].filter(visible); }
  _focus(e, scroll = true, silent = false) {
    if (this.fEl === e) return; if (this.fEl) this.fEl.classList.remove('pn-focus'); this.fEl = e; if (!e) return;
    e.classList.add('pn-focus'); if (G.input.lastDevice === 'pad') { try { if (e.focus) e.focus({ preventScroll: true }); } catch (err) { /* ignore */ } }
    if (scroll) bringIntoView(e);
    if (!silent && G.audio && G.input.lastDevice === 'pad') G.audio.play('hover', 0.4);
    if (this.top) { const L = this._list(this.top); const i = L.indexOf(e); if (i >= 0) this.fIdx = i; }
  }
  // keep a live focus: after a re-render, the item at the same position takes it
  _ensure(s) {
    if (isPassive(s) || s.self) return;
    if (this.fEl && visible(this.fEl) && s.root && s.root() && s.root().contains(this.fEl)) return;
    const L = this._list(s); if (!L.length) { this._focus(null); return; }
    const pick = this._wantInitial && s.initial ? s.initial(L) : null; this._wantInitial = false;
    this._focus(pick && L.includes(pick) ? pick : L[clamp(this.fIdx, 0, L.length - 1)], true, true);
  }
  // d-pad and left stick, with key-repeat while held
  _dirs(dt) {
    const R = G.input.raw, ax = R.axes[0], ay = R.axes[1], out = [];
    const want = { up: R.down[12] || ay < -0.55, down: R.down[13] || ay > 0.55, left: R.down[14] || ax < -0.55, right: R.down[15] || ax > 0.55 };
    for (const k in want) {
      if (!want[k]) { this.dir[k] = 0; continue; }
      const t0 = this.dir[k]; this.dir[k] += dt;
      if (t0 === 0 || (t0 > 0.38 && Math.floor((t0 - 0.38) / 0.085) !== Math.floor((this.dir[k] - 0.38) / 0.085))) out.push(k);
    }
    return out;
  }
  // ---------------------------------------------------------------- per frame
  update(dt) {
    const inp = G.input; if (!inp) return;
    try { this.rumble.update(dt); } catch (e) { /* ignore */ }
    try { this.dyn.tick(dt); } catch (e) { /* ignore */ }
    this._sound(dt);
    const s = this._topNow();
    if (s !== this.top) {
      // a screen covered by another (settings under the remap screen, the title under a dialog) keeps its focus for when it is uncovered
      const was = this.top; if (was) { was._keep = this.fEl; was._keepIdx = this.fIdx; }
      this.top = s; this._focus(null); this.fIdx = 0; this._wantInitial = true; this._openF = G.frame; this.dir = { up: 0, down: 0, left: 0, right: 0 };
      if (s && s._keep && s._keep.isConnected && visible(s._keep) && s.root && s.root() && s.root().contains(s._keep)) { this.fIdx = s._keepIdx || 0; this._wantInitial = false; if (inp.lastDevice === 'pad') this._focus(s._keep, true, true); }
      if (s) s._keep = null;
    }
    this._legend(dt);
    if (mapOwnsPad()) { this._barUpdate(null); return; }
    this._barUpdate(s);
    if (!s) return;
    if (s.tick) { try { s.tick(dt, this); } catch (e) { console.error(e); } }
    if (s.self) return;
    const R = inp.raw, hit = (i) => inp.rawHit(i), fresh = this._openF === G.frame; // the press that opened a screen does not act in it
    if (inp.lastDevice === 'pad') this._ensure(s);
    const dirs = this._dirs(dt);
    if (fresh) return;
    if (hit(1) && s.back) { s.back(); return; }
    if (hit(9) && (s.start || s.back)) { (s.start || s.back)(); return; }
    if (hit(8) && s.view) { s.view(); return; }
    if (s.tabs && (hit(4) || hit(5))) { s.tabs(hit(5) ? 1 : -1); this._focus(null); this._wantInitial = true; if (G.audio) G.audio.play('click', 0.4); return; }
    if (isPassive(s)) return;
    if (!dirs.length && !hit(0) && Math.abs(R.axes[3]) < 0.25) return;
    this._ensure(s);
    const f = this.fEl;
    for (const d of dirs) {
      if (f && f.matches && f.matches('input[type=range]') && (d === 'left' || d === 'right')) { this._adjust(f, d === 'right' ? 1 : -1); continue; }
      const L = this._list(s); if (!L.length) break;
      const cur = this.fEl && L.includes(this.fEl) ? this.fEl : null;
      // inside a scrolling list, stay in it first (rows scrolled out of view sit below the footer on screen)
      let n = null;
      if (cur) { const box = scrollBox(cur); if (box) n = spatial(L.filter((e) => box.contains(e)), cur, d, false); if (!n) n = spatial(L, cur, d, s.wrap); } else n = L[0];
      if (n) this._focus(n);
    }
    // right stick scrolls long text (the brief, the controls, the phone)
    if (Math.abs(R.axes[3]) > 0.25) { const p = (this.fEl && scrollParent(this.fEl)) || (s.root && s.root() && s.root().querySelector('.pb,.ph-list,.pn-rmcols')); if (p) p.scrollTop += R.axes[3] * 900 * dt; }
    if (hit(0) && this.fEl && visible(this.fEl)) { if (s.select) s.select(this.fEl); else if (!this.fEl.matches('input[type=range]')) this.fEl.click(); }
  }
  // sound normally starts on the first click, tap or key; try a controller press too (some browsers allow it, and a
  // kiosk launched with --autoplay-policy=no-user-gesture-required always does). If it stays silent, say how to wake it.
  _sound(dt) {
    const A = G.audio, inp = G.input; if (!A || inp.lastDevice !== 'pad') return;
    const run = A.ctx && A.ctx.state === 'running';
    if (!run && inp.raw.down.some((d, i) => d && !inp.raw.prev[i]) && (this._sndT = (this._sndT || 0)) <= 0) { this._sndT = 0.5; try { A.init(); if (A.ctx && A.ctx.state === 'suspended') { const p = A.ctx.resume(); if (p && p.catch) p.catch(() => {}); } if (A._unmute) A._unmute(); } catch (e) { /* ignore */ } }
    if (this._sndT > 0) this._sndT -= dt;
    if (run) { if (this._sndNote) { this._sndNote.remove(); this._sndNote = null; } return; }
    this._sndWait = A.ctx ? (this._sndWait || 0) + dt : 0;
    if (this._sndWait > 2.5 && !this._sndNote && G.menus && G.menus.open === 'main') this._sndNote = el('div', 'pn-note', '<b>No sound yet?</b> The browser starts audio after one tap on the screen or one key press.', G.menus.main.querySelector('.mm-hint'));
  }
  _adjust(inpEl, d) {
    const st = +inpEl.step || 0.01, mn = +inpEl.min, mx = +inpEl.max, held = Math.max(this.dir.left, this.dir.right);
    const v = clamp(+inpEl.value + d * st * (held > 1.2 ? 3 : 1), mn, mx); if (v === +inpEl.value) return;
    inpEl.value = String(Math.round(v / st) * st); inpEl.dispatchEvent(new Event('input', { bubbles: true })); inpEl.dispatchEvent(new Event('change', { bubbles: true }));
    if (G.audio) G.audio.play('tick', 0.2, 1.4);
  }
  _barUpdate(s) {
    let h = '';
    if (s && !s.self && G.input.lastDevice === 'pad' && s.hints) {
      const f = this.fEl, extra = f && f.matches && f.matches('input[type=range]') ? [['[[LEFT]][[RIGHT]]', 'Adjust']] : [];
      try { h = GL.hintRow([...extra, ...s.hints(f)]); } catch (e) { h = ''; }
    }
    if (h !== this._barH) { this._barH = h; this.bar.innerHTML = h; this.bar.classList.toggle('on', !!h); document.documentElement.classList.toggle('pn-bar-on', !!h); }
  }
  // HUD legend: what the d-pad does right now (inside a shop: the shop's tools)
  _legend(dt) {
    const inp = G.input, P = G.player, H = G.hud;
    const show = inp.lastDevice === 'pad' && P && G.mode === 'play' && H && H.visible && !H.cinema && !H.phoneOpen && !(G.menus && G.menus.open) && !P.dead && !(G.shops && G.shops.ui && G.shops.ui.open) && !(G.taxi && (G.taxi.ride || G.taxi.seq)); // (in the back of a cab the ride panel names the buttons)
    let key = '';
    const lab = { UP: '', DOWN: '', LEFT: '', RIGHT: '' };
    if (show) {
      const dp = inp.dpadMap(), items = P.items || new Set(), inShop = !!(G.shops && G.shops.inside);
      for (const k in dp) {
        const a = dp[k] === 'talk' ? 'mask' : dp[k] === 'provoke' ? 'camera' : dp[k]; let t = PAD_ACT_NAMES[a] || ''; // (the talk prompt is on screen already)
        if (a === 'mask' && !items.has('mask')) t = ''; if (a === 'jam' && !items.has('jammer')) t = ''; if (a === 'hail' && !(G.taxi && G.taxi.hailable())) t = '';
        if (a === 'mask' && items.has('mask')) t = P.ch && P.ch.look && P.ch.look.mask ? 'Mask off' : 'Mask on';
        if (a === 'sub') t = G.missions.active && G.missions.active.id === 'taxi' ? 'End shift' : 'Taxi job';
        if (a === 'camera') t = P.inVehicle ? 'Camera' : 'Shoulder';
        if (a === 'radioPrev') t = 'Radio ◂'; if (a === 'radio') t = 'Radio ▸';
        lab[k] = t;
      }
      key = Object.values(lab).join('|') + (inShop ? 's' : '');
    }
    if (key !== this.legendKey) { this.legendKey = key; this.legendT = key ? 6 : 0; this.lg.u.textContent = lab.UP; this.lg.d.textContent = lab.DOWN; this.lg.l.textContent = lab.LEFT; this.lg.r.textContent = lab.RIGHT; }
    const R = inp.raw; if (show && (R.down[12] || R.down[13] || R.down[14] || R.down[15])) this.legendT = 3;
    if (this.legendT > 0) this.legendT -= dt;
    const on = show && (this.legendT > 0 || (G.shops && G.shops.inside));
    if (on !== this._lgOn) { this._lgOn = on; this.legend.classList.toggle('on', !!on); }
  }

  // ---------------------------------------------------------------- the screens of the game
  _defaults() {
    const M = () => G.menus, H = () => G.hud;
    const modalOn = () => M() && M().modal.classList.contains('on');
    // pause, settings / controls / credits panels, and the menu-style shops
    const mapTab = () => { const m = M(); return !!(m && m.open === 'pause' && m.tab === 'map'); };
    this.register({
      id: 'modal', priority: 20, active: modalOn, root: () => M().panel,
      // the pause map tab belongs to the map's own pad controls: here it only gets tabs, B and Start
      passive: mapTab,
      back: () => { M().close(); },
      start: () => { M().close(); },
      view: () => { if (M().open === 'pause') M().close(); }, // View (the map button) closes the pause screen again
      // LB / RB: the pause tabs, or a shop's categories (clicking the tab keeps whatever each tab does on click)
      tabs: (d) => { const T = [...M().panel.querySelectorAll('.tabs .tab')]; if (T.length < 2) return; const i = Math.max(0, T.findIndex((t) => t.classList.contains('on'))); T[(i + d + T.length) % T.length].click(); },
      initial: (L) => { const m = M(), r = m.panel, pb = r.querySelector('.pb'); if (m.open === 'pause') return L.find((e) => pb && pb.contains(e)) || r.querySelector('[data-a=resume]'); return L.find((e) => pb && pb.contains(e)) || L[0]; },
      hints: () => { const m = M(), t = M().panel.querySelectorAll('.tabs .tab').length > 1; return [mapTab() ? null : ['A', 'Select'], ['B', m.open === 'pause' ? 'Resume' : m.open === 'shop' ? 'Leave' : 'Back'], t ? ['[[LB]][[RB]]', 'Tabs'] : null, mapTab() ? null : ['RS', 'Scroll']]; },
    });
    // title screen
    this.register({ id: 'main', priority: 10, active: () => M() && M().open === 'main' && !modalOn(), root: () => M().main, items: '.mm-items button:not([disabled])' }); // (its own hint line says Move · Select)
    // mission failed: retry or walk away
    this.register({ id: 'failed', priority: 40, active: () => M() && M().result.classList.contains('on') && M().result.classList.contains('fail'), root: () => M().result, items: '.rbtns button', back: () => { const b = M().result.querySelector('[data-a=q]'); if (b) b.click(); }, hints: () => [['A', 'Select'], ['B', 'Walk away']] });
    // mission passed: A clears the banner early (it never takes the pad away from the game)
    this.register({ id: 'passed', priority: 15, capture: false, passive: true, active: () => M() && M().result.classList.contains('on') && M().result.classList.contains('pass'), root: () => M().result,
      tick: () => { const r = M().result; if (!r.querySelector('.pn-cont')) el('div', 'pn-cont', GL.live('[[A]] Continue'), r); if (G.input.rawHit(0) && G.frame - this._openF > 20) M().resultT = 0.01; } });
    // story choices
    this.register({ id: 'choice', priority: 18, active: () => H() && H().e.choice.classList.contains('on'), root: () => H().e.choice, items: '.co', hints: () => [['[[UP]][[DOWN]]', 'Choose'], ['A', 'Confirm']] });
    // the phone: messages and calls
    this.register({ id: 'phone', priority: 30, active: () => H() && H().phoneOpen, root: () => H().e.phone, items: (r) => [...r.querySelectorAll('.ph-tabs button, .ph-list button:not([disabled]), .ph-row, .ph-empty')].filter((e) => !(e.classList.contains('ph-row') && e.querySelector('button'))), // rows with actions (the Car tab) focus their buttons
      back: () => H().togglePhone(false), start: () => H().togglePhone(false),
      tabs: (d) => { const T = [...H().e.phone.querySelectorAll('.ph-tabs button')]; const i = Math.max(0, T.findIndex((b) => b.classList.contains('on'))); if (T.length) T[(i + d + T.length) % T.length].click(); },
      initial: (L) => L.find((e) => e.classList.contains('ph-row')) || L[0],
      hints: (f) => [f && f.closest('.ph-list') && f.matches('button') ? ['A', 'Select'] : null, ['[[LB]][[RB]]', 'Tabs'], ['RS', 'Scroll'], ['B', 'Close']] });
    // the mod shop and the gun workshop read the pad themselves (modui.js, workshop.js through shopui.js)
    this.register({ id: 'modshop', priority: 50, self: true, active: () => !!(G.modshops && G.modshops.ui && G.modshops.ui.open), root: () => G.modshops.ui.root });
    // shop counters and the break-in minigames read the pad themselves (shopui.js)
    this.register({ id: 'shopui', priority: 50, self: true, active: () => G.shops && G.shops.ui && G.shops.ui.open, root: () => G.shops.ui.modal });
    // cutscenes: A next line (missions.js), hold B to skip the scene
    this.register({ id: 'cutscene', priority: 5, capture: false, passive: true, active: () => M() && M().skipBtn.classList.contains('on'), root: () => M().skipBtn,
      tick: (dt) => {
        const b = M().skipBtn, held = G.input.raw.down[1];
        this.skipT = held ? this.skipT + dt : Math.max(0, this.skipT - dt * 3);
        b.style.setProperty('--p', clamp(this.skipT / 0.9, 0, 1).toFixed(3));
        if (this.skipT >= 0.9) { this.skipT = 0; b.style.setProperty('--p', '0'); if (b.onclick) b.onclick(); }
      } });
    // confirmation dialogs and the remap screen (below)
    this.register({ id: 'confirm', priority: 90, active: () => this.layer.classList.contains('on'), root: () => this.layer, back: () => this._confirmDone(false), hints: () => [['A', 'Select'], ['B', 'Cancel']], initial: (L) => L.find((e) => e.dataset.a === 'no') || L[0] });
    this.register({ id: 'remap', priority: 80, active: () => this.remapEl.classList.contains('on'), root: () => this.remapEl, passive: () => !!this._listen,
      back: () => { if (!this._listen) this.closeRemap(); }, start: () => { if (this._listen) this._stopListen(); else this.closeRemap(); },
      tick: (dt) => this._remapTick(dt),
      hints: () => (this._listen ? [['[[START]]', 'Cancel']] : [['A', 'Change'], ['B', 'Done']]) });
  }

  // ---------------------------------------------------------------- confirmation dialog
  // confirm({ title, text, yes, no }) -> Promise<boolean>
  confirm(o = {}) {
    if (this._confirmRes) this._confirmDone(false);
    const L = this.layer; L.innerHTML = `<div class="pn-box"><h2></h2><p></p><div class="pf"><button class="btn" data-a="no"></button><button class="btn pri" data-a="yes"></button></div></div>`;
    L.querySelector('h2').textContent = o.title || 'Are you sure?'; L.querySelector('p').textContent = o.text || '';
    L.querySelector('[data-a=no]').textContent = o.no || 'Cancel'; L.querySelector('[data-a=yes]').textContent = o.yes || 'Confirm';
    L.querySelector('[data-a=no]').onclick = () => this._confirmDone(false); L.querySelector('[data-a=yes]').onclick = () => this._confirmDone(true);
    L.addEventListener('pointerdown', (e) => { if (e.target === L) this._confirmDone(false); }, { once: true });
    L.classList.add('on');
    return new Promise((res) => { this._confirmRes = res; });
  }
  get confirmOpen() { return this.layer.classList.contains('on'); }
  _confirmDone(v) { const r = this._confirmRes; this._confirmRes = null; this.layer.classList.remove('on'); this.layer.innerHTML = ''; if (r) r(v); }

  // ---------------------------------------------------------------- button remapping
  openRemap() {
    const E = this.remapEl, inp = G.input;
    const col = (ctx, title) => `<div><h3>${title}</h3>${Object.keys(PAD_DEFAULTS[ctx]).map((a) => `<button class="pn-rm" data-ctx="${ctx}" data-act="${a}"><span>${PAD_LABELS[ctx][a]}</span><b></b></button>`).join('')}</div>`;
    E.innerHTML = `<div class="pn-box"><h2>BUTTON LAYOUT</h2><div class="pn-rmnote"></div><div class="pn-rmcols">${col('foot', 'On foot')}${col('car', 'Driving')}</div><div class="pf"><button class="btn" data-a="reset">Reset to defaults</button><button class="btn pri" data-a="done">Done</button></div></div>`;
    E.querySelector('[data-a=done]').onclick = () => this.closeRemap();
    E.querySelector('[data-a=reset]').onclick = () => { inp.resetPadBindings(); this._remapRender(); if (G.audio) G.audio.play('select', 0.5); };
    for (const b of E.querySelectorAll('.pn-rm')) b.onclick = () => this._startListen(b);
    E.classList.add('on'); this._remapRender();
  }
  closeRemap() { this._stopListen(); this.remapEl.classList.remove('on'); this.remapEl.innerHTML = ''; GL.refresh(); }
  _remapRender() {
    const E = this.remapEl, inp = G.input;
    for (const b of E.querySelectorAll('.pn-rm')) { const m = inp.padMap(b.dataset.ctx), k = m[b.dataset.act]; b.classList.toggle('listen', this._listen === b); b.querySelector('b').innerHTML = this._listen === b ? '…' : GL.padGlyph(k); }
    const n = E.querySelector('.pn-rmnote');
    n.innerHTML = this._listen ? `Press the button for <b>${PAD_LABELS[this._listen.dataset.ctx][this._listen.dataset.act]}</b>. ${GL.padGlyph('START')} cancels.` : G.input.gp ? 'Pick an action, then press the button you want for it. Buttons that clash swap over. The d-pad, Start and Back stay fixed.' : 'Connect a controller to change its buttons.';
  }
  _startListen(b) { if (!G.input.gp) { if (G.audio) G.audio.play('deny', 0.5); return; } this._listen = b; this._listenT = 8; this._armed = false; this._remapRender(); }
  _stopListen() { this._listen = null; if (this.remapEl.classList.contains('on')) this._remapRender(); }
  _remapTick(dt) {
    if (!this._listen) return;
    const R = G.input.raw; this._listenT -= dt; if (this._listenT <= 0) { this._stopListen(); return; }
    // wait for every bindable button to be let go (the A that chose the row), then take the next press
    if (!this._armed) { if (!PAD_BINDABLE.some((n) => R.down[PAD_BTN[n]])) this._armed = true; return; }
    for (const n of PAD_BINDABLE) if (G.input.rawHit(PAD_BTN[n])) { const b = this._listen; G.input.setPadBinding(b.dataset.ctx, b.dataset.act, n); this._listen = null; this._remapRender(); if (G.audio) G.audio.play('select', 0.5); this._openF = G.frame; return; }
  }

  // ---------------------------------------------------------------- Settings: the controller rows
  status() {
    const inp = G.input;
    if (inp.padBlocked) return 'Blocked on this embedded page';
    if (inp.gp) return `${GL.padTypeName()} controller connected`;
    return inp.padPolicyDenied ? 'Not allowed on this embedded page' : 'No controller seen yet · press a button';
  }
  settingsRows(rows, h) {
    const { slider, seg } = h, S = G.settings;
    el('h3', 'sec', 'Controller &amp; handheld', rows).style.margin = '10px 0 0';
    el('div', 'row', `<label>Controller</label><span class="val" style="min-width:0">${this.status()}</span>`, rows);
    seg('Button prompts', 'padGlyphs', [['auto', 'Auto'], ['xbox', 'Xbox'], ['ps', 'PlayStation'], ['switch', 'Switch'], ['generic', 'Generic']], () => { try { window.dispatchEvent(new CustomEvent('soc-device', { detail: G.input.lastDevice })); } catch (e) { /* ignore */ } });
    seg('Vibration', 'rumble', [[0, 'Off'], [0.5, 'Low'], [1, 'Full']], (v) => { if (v > 0 && G.rumble) G.rumble.pulse(0.5, 0.7, 180); });
    slider('Look speed', 'padSens', 0.4, 2, 0.05, (v) => v.toFixed(2) + '×');
    slider('Vertical look speed', 'padSensY', 0.4, 2, 0.05, (v) => v.toFixed(2) + '×');
    seg('Invert vertical look (controller)', 'padInvertY', [[false, 'Off'], [true, 'On']]);
    slider('Left stick dead zone', 'padDzL', 0.02, 0.4, 0.01, (v) => Math.round(v * 100) + '%');
    slider('Right stick dead zone', 'padDzR', 0.02, 0.4, 0.01, (v) => Math.round(v * 100) + '%');
    seg('Left stick response', 'padCurveL', [['linear', 'Linear'], ['smooth', 'Smooth'], ['precise', 'Precise'], ['fast', 'Fast']]);
    seg('Right stick response', 'padCurveR', [['linear', 'Linear'], ['smooth', 'Smooth'], ['precise', 'Precise'], ['fast', 'Fast']]);
    slider('Trigger threshold', 'padTrig', 0.05, 0.8, 0.05, (v) => Math.round(v * 100) + '%');
    const r = el('div', 'row', '<label>Button layout</label><button class="btn" data-a="remap">Remap buttons</button>', rows); r.querySelector('button').onclick = () => this.openRemap();
    seg('Handheld mode', 'handheld', [['auto', 'Auto'], ['on', 'On'], ['off', 'Off']], () => applyUI());
    seg('Interface size', 'uiScale', [['auto', 'Auto'], [0.9, 'S'], [1, 'M'], [1.2, 'L'], [1.4, 'XL']], () => applyUI());
    void S;
  }
  // the title screen's hint line, with the embedded-page notice when it applies
  titleHint() { return GL.live({ kbm: 'Keyboard + mouse · Gamepad supported', pad: '[[UP]][[DOWN]] Move · [[A]] Select', touch: 'Touch controls enabled · Landscape recommended' }) + this.noticeHTML(); }
  // a short, friendly note for pages embedded in another site, where the browser may hide controllers
  noticeHTML() {
    const inp = G.input; if (!inp) return '';
    const blocked = inp.padBlocked || inp.padPolicyDenied || (inp.padEvent && !inp.padSeen);
    if (!blocked && !(inp.embedded && !inp.padSeen)) return '';
    return `<div class="pn-note${blocked ? '' : ' soft'}">${blocked ? '<b>Controllers are blocked on this embedded page.</b>' : '<b>Controller not responding?</b> Embedded pages can hide gamepads from the game.'} To play with one, open <b>state-of-corruption-standalone.html</b> in Edge or Chrome (see the README).</div>`;
  }
}
