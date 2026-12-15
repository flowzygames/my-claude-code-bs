// Pause map. A dedicated 3D model of Port Valencia (mapmodel.js) is rendered with the game's own renderer, its own
// scene and camera, straight to the canvas while the map tab is open (the paused game is not drawn meanwhile);
// labels, icons, the cursor and cards are a 2D overlay above it. The camera opens tilted over you, rotates, tilts,
// pans and zooms, eases toward top-down as you zoom out, and snaps to a flat classic view. Mouse, keyboard, touch and
// gamepad all drive it. If the 3D model cannot be built or drawn, the same overlay runs over the flat 2D painter.
import * as THREE from 'three';
import { G } from '../g.js';
import { clamp, el, dist2 } from '../util.js';
import * as M from '../world/map.js';
import { BLIP, roadRoute } from './hud.js';
import { buildMapModel, prebuildMapModel, mapData, mapModel, paintMap, PAL } from './mapmodel.js';
import { CATS, collectBlips, blipCard, drawBadge, catOf, kindOf, lighten, glyphHTML, ensureTypes } from './mapicons.js';
import { KINDS } from '../game/shopdata.js';
import * as GL from './glyphs.js';

const MAPB = { x0: -330, z0: -260, x1: 2400, z1: 2640 };
const DMIN = 60, DMAX = 4200, FOV = 36;
const D2R = Math.PI / 180;
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const wrapA = (a) => { a = (a + Math.PI) % (Math.PI * 2); if (a < 0) a += Math.PI * 2; return a - Math.PI; };
const fmtDist = (d) => (d >= 1000 ? (d / 1000).toFixed(1) + ' km' : Math.max(5, Math.round(d / 5) * 5) + ' m');
const polyLen = (p) => { let l = 0; if (p) for (let i = 1; i < p.length; i++) l += Math.hypot(p[i].x - p[i - 1].x, p[i].z - p[i - 1].z); return l; };
const FONT = 'Rajdhani, "Arial Narrow", "Segoe UI", system-ui, sans-serif';
const _v = new THREE.Vector3(), _ndc = new THREE.Vector2(), _ray = new THREE.Raycaster(), _plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), _hit = new THREE.Vector3(), _col = new THREE.Color();

// ---------------------------------------------------------------- route ribbon (glowing, animated, follows the roads)
const RVS = `attribute float aSide; attribute vec2 aDir; attribute float aAlong; uniform float uWidth;
varying float vSide; varying float vAlong;
void main(){ vSide = aSide; vAlong = aAlong; vec3 p = position; p.xz += aDir * aSide * uWidth; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`;
const RFS = `uniform vec3 uCol; uniform float uTime, uWidth, uAlpha, uNight; varying float vSide; varying float vAlong;
void main(){
  float s = abs(vSide);
  float core = 1.0 - smoothstep(0.5, 0.62, s);
  float edge = 1.0 - smoothstep(0.86, 1.0, s);
  float sp = uWidth * 3.2, ph = fract((vAlong - uTime * uWidth * 5.0) / sp + s * 0.32);
  float chev = smoothstep(0.0, 0.08, ph) * (1.0 - smoothstep(0.22, 0.3, ph)) * (1.0 - smoothstep(0.38, 0.5, s));
  vec3 cas = mix(vec3(0.05, 0.06, 0.08), uCol * 0.5, uNight * 0.6);
  vec3 c = mix(cas, uCol * (1.0 + uNight * 0.35), core);
  c = mix(c, vec3(1.0), chev * 0.85);
  gl_FragColor = vec4(c, edge * uAlpha);
}`;
// a slim beam over the waypoint
const BVS = `varying float vY; void main(){ vY = position.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const BFS = `uniform vec3 uCol; uniform float uA; varying float vY; void main(){ gl_FragColor = vec4(uCol, (1.0 - vY) * uA); }`;

export class WorldMap {
  constructor() {
    const S = G.settings;
    S.mapFilters ??= { missions: true, shops: true, services: true, activities: true, events: true };
    S.mapView ??= '3d'; S.radarNorth ??= false; S.radarTilt ??= false;
    this.active = false; this.flat = false; this.model = null;
    this.cam = new THREE.PerspectiveCamera(FOV, 1, 1, 12000);
    this.v = { tx: 0, tz: 0, dist: 520, gdist: 520, yaw: 0, el: 50, k2d: 0 };
    this.cursor = { x: 0, y: 0, on: false, pad: false };
    this.icons = []; this.clusters = []; this.labels = []; this.hover = null; this.sel = null;
    this.ptrs = new Map(); this.drag = null; this.filterFocus = -1;
    this._blips = []; this._shopSeen = new Set(); this._tw = new Map(); this._camKey = ''; this._t = 0;
    this.stats = { builds: 0, opens: 0, buildMs: 0 };
  }
  // the controller worker's menu navigation steps aside while the map owns the pad
  wantsPad() { return this.active; }
  // every frame, open or not: after a few seconds of play the model is built in idle slices and its shaders are
  // compiled in the background, so even the first open is instant
  idle(dt) {
    if (this.model || this.flat || this._pre === 'done') return;
    if (G.quality && G.quality.lite) return; // Lite: no building behind the game on a two-core machine; the model is made the first time the map is opened
    if (G.mode !== 'play' || G.paused) return;
    this._playT = (this._playT || 0) + dt; if (this._playT < 6) return;
    if (!this._pre) { this._pre = 'building'; try { prebuildMapModel(G.quality ? G.quality.level : 1); } catch (e) { this._pre = 'done'; } return; }
    const Md = mapModel(); if (!Md) return;
    this.model = Md; this._pre = 'done'; this.stats.builds++; this.stats.buildMs = Md.ms; this.stats.prebuilt = true;
    try { this.W = this.W || window.innerWidth; this.H = this.H || window.innerHeight; this._camUpdate(); const r = G.renderer; if (r.compileAsync) r.compileAsync(Md.scene, this.cam).catch(() => {}); } catch (e) { /* compiled on first open instead */ }
  }

  // ---------------------------------------------------------------- open / close
  mount(pb, panel, modal) {
    if (!this.dom) this._buildDom();
    this.panel = panel; this.modal = modal; pb.appendChild(this.dom.root);
    panel.classList.add('mapfull'); modal.classList.add('mapmode'); document.getElementById('ui').classList.add('mapopen');
    this.active = true; this.stats.opens++; this._mountF = G.frame;
    if (!this.model && !this.flat) {
      const t0 = performance.now();
      try { this.model = buildMapModel(G.quality ? G.quality.level : 1); this.stats.builds++; } catch (e) { console.warn('3D map unavailable, using the flat map', e); this.flat = true; }
      this.stats.buildMs = performance.now() - t0;
    }
    const P = G.player, me = this._me();
    const v = this.v;
    v.tx = me.x; v.tz = me.z; v.dist = v.gdist = this._lastDist || (P.inVehicle ? 1000 : 760);
    v.yaw = G.settings.mapView === '2d' ? 0 : (this._lastYaw ?? 0); v.el = this._lastEl || 52; v.k2d = G.settings.mapView === '2d' ? 1 : 0;
    this.fly = null; this.sel = null; this.hover = null; this.filterFocus = -1; this.zoomAnchor = null;
    this.cursor.x = window.innerWidth / 2; this.cursor.y = window.innerHeight / 2; this.cursor.pad = G.input.lastDevice === 'pad';
    this._routeRef = undefined; this._routeKey = null;
    this._resize(); this._side(); this._legend(); this._help(); this._syncButtons();
    // phones: the map gets the whole screen; the panel is a button away
    if (this._sideSet === undefined) this.dom.root.classList.toggle('noside', this.small);
    { const tb = panel.querySelector('.tabs'); this.dom.root.style.setProperty('--wm-top', Math.round(tb ? tb.getBoundingClientRect().bottom : 0) + 'px'); }
    this._key = (e) => this._onKey(e); window.addEventListener('keydown', this._key);
    this._rs = () => this._resize(); window.addEventListener('resize', this._rs);
  }
  unmount() {
    if (!this.active) return;
    this.active = false; this._lastDist = this.v.gdist; this._lastYaw = this.v.yaw; this._lastEl = this.v.el;
    window.removeEventListener('keydown', this._key); window.removeEventListener('resize', this._rs);
    for (const id of this.ptrs.keys()) { try { this.dom.cv.releasePointerCapture(id); } catch (e) { /* ignore */ } }
    this.ptrs.clear(); this.drag = null;
    this.dom.root.remove(); this.dom.card.classList.remove('on');
    if (this.panel) this.panel.classList.remove('mapfull'); if (this.modal) this.modal.classList.remove('mapmode'); document.getElementById('ui').classList.remove('mapopen');
    if (this.model) this.model.uni.uHiT.value = 0;
    this.panel = this.modal = null;
    if (G.save) G.save.saveSettings();
  }
  _me() {
    const P = G.player, I = P.interior;
    if (I && I.inworld) return { x: P.x, z: P.z, yaw: P.yaw, inside: I };
    if (I && I.exitX !== undefined) { const R = this._insideRect(I); return { x: R ? (R.x0 + R.x1) / 2 : I.exitX, z: R ? (R.z0 + R.z1) / 2 : I.exitZ, yaw: I.exitYaw ?? P.yaw, inside: I }; }
    return { x: P.x, z: P.z, yaw: P.inVehicle && P.vehicle ? P.vehicle.yaw : P.yaw, inside: null };
  }

  // ---------------------------------------------------------------- DOM
  _buildDom() {
    const root = el('div', 'wmap', `
      <canvas class="wm-cv"></canvas>
      <div class="wm-card"></div>
      <div class="wm-ctrl">
        <button data-a="in" title="Zoom in (+)">+</button><button data-a="out" title="Zoom out (−)">−</button>
        <button data-a="rotl" title="Rotate (Q)">⟲</button><button data-a="rotr" title="Rotate (E)">⟳</button>
        <button data-a="view" class="wm-view" title="Classic top-down view (V)">2D</button>
        <button data-a="me" title="Centre on you (C)">⌖</button><button data-a="clear" title="Clear waypoint (Del)">✕</button>
        <button data-a="side" class="wm-sidebtn" title="Filters and legend (L)">☰</button>
      </div>
      <div class="wm-scale"><i></i><span></span></div>
      <div class="wm-compass" title="Face north"><b>N</b></div>
      <div class="wm-side">
        <div class="wm-loc"><h3></h3><div class="wm-st"></div></div>
        <div class="wm-tgt"></div>
        <h4>Show on map</h4><div class="wm-filters"></div>
        <details class="wm-leg"><summary>Legend</summary><div class="legend"></div></details>
        <div class="wm-help"></div>
      </div>`);
    const q = (s) => root.querySelector(s);
    this.dom = { root, cv: q('.wm-cv'), card: q('.wm-card'), ctrl: q('.wm-ctrl'), scale: q('.wm-scale'), scaleBar: q('.wm-scale i'), scaleT: q('.wm-scale span'), compass: q('.wm-compass'), side: q('.wm-side'), loc: q('.wm-loc h3'), st: q('.wm-st'), tgt: q('.wm-tgt'), filters: q('.wm-filters'), legend: q('.legend'), help: q('.wm-help'), view: q('.wm-view') };
    this.ctx = this.dom.cv.getContext('2d');
    const cv = this.dom.cv;
    cv.addEventListener('pointerdown', (e) => this._down(e));
    cv.addEventListener('pointermove', (e) => this._move(e));
    cv.addEventListener('pointerup', (e) => this._up(e));
    cv.addEventListener('pointercancel', (e) => { this.ptrs.delete(e.pointerId); this.drag = null; });
    cv.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && !this.ptrs.size) this.cursor.on = false; });
    cv.addEventListener('wheel', (e) => { e.preventDefault(); const r = cv.getBoundingClientRect(); const dy = e.deltaMode === 1 ? e.deltaY * 30 : e.deltaY; this._zoomBy(Math.exp(clamp(dy, -240, 240) * 0.0016), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
    cv.addEventListener('contextmenu', (e) => e.preventDefault());
    this.dom.ctrl.addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) this._action(b.dataset.a); });
    this.dom.compass.addEventListener('click', () => { this.v.yaw = wrapA(this.v.yaw); this.fly = { yaw: 0 }; });
    for (const c of CATS) {
      const b = el('button', 'wm-f', `<i style="background:${c.c}">${glyphHTML(c.g)}</i><span>${c.n}</span><em></em>`, this.dom.filters); b.dataset.c = c.id;
      b.onclick = () => this._toggleFilter(c.id);
    }
  }
  _resize() {
    const cv = this.dom.cv, W = window.innerWidth, H = window.innerHeight, dpr = Math.min(2, window.devicePixelRatio || 1) * (G.quality && G.quality.level === 0 ? 0.85 : 1);
    this.W = W; this.H = H; this.dpr = dpr; cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    this.small = Math.min(W, H) < 560; this.dom.root.classList.toggle('small', this.small);
    this._camKey = ''; this._aC = null;
  }
  // the free part of the screen (right panel and top bars excluded): the map centres on it
  _area() {
    if (this._aF === G.frame && this._aC) return this._aC;
    if (!this.dom || !this.active) return { x0: 0, y0: 0, x1: this.W || window.innerWidth, y1: this.H || window.innerHeight, sw: 0 };
    const side = this.dom.side, sw = side.offsetParent && !this.dom.root.classList.contains('noside') ? side.offsetWidth + 24 : 0;
    const top = this.panel ? (this.panel.querySelector('.tabs') ? this.panel.querySelector('.tabs').getBoundingClientRect().bottom : 0) : 0;
    const bot = this.panel && this.panel.querySelector('.pf') ? this.H - this.panel.querySelector('.pf').getBoundingClientRect().top : 0;
    this._aF = G.frame; return (this._aC = { x0: 0, y0: top, x1: this.W - sw, y1: this.H - Math.min(bot, this.H * 0.2), sw });
  }

  // ---------------------------------------------------------------- per frame (called from the UI update while paused)
  update(dt) {
    if (!this.active) return;
    this._t += dt; const v = this.v, inp = G.input, pad = inp.pad, k = inp.keys;
    // keyboard: pan, rotate, tilt, zoom (held keys)
    let px = 0, pz = 0, rot = 0, tilt = 0, zoom = 0;
    if (k.has('KeyW') || k.has('ArrowUp')) pz -= 1; if (k.has('KeyS') || k.has('ArrowDown')) pz += 1;
    if (k.has('KeyA') || k.has('ArrowLeft')) px -= 1; if (k.has('KeyD') || k.has('ArrowRight')) px += 1;
    if (k.has('KeyQ')) rot -= 1; if (k.has('KeyE')) rot += 1; if (k.has('KeyR')) tilt += 1; if (k.has('KeyF')) tilt -= 1;
    if (k.has('Equal') || k.has('NumpadAdd') || k.has('PageUp')) zoom -= 1; if (k.has('Minus') || k.has('NumpadSubtract') || k.has('PageDown')) zoom += 1;
    // gamepad: left stick moves the cursor (pushing the map at the edges), right stick rotates and tilts, triggers zoom
    const usePad = Math.abs(pad.mx) + Math.abs(pad.my) + Math.abs(pad.lx) + Math.abs(pad.ly) > 0.05 || (pad.btn.gasV || 0) + (pad.btn.brakeV || 0) > 0.05 || Object.keys(pad.hit).length > 0;
    if (usePad) { if (!this.cursor.pad) { this.cursor.pad = true; this._help(); } this.cursor.on = true; }
    if (this.cursor.pad && this.filterFocus < 0) {
      const A = this._area(), slow = this.hover ? 0.55 : 1, sp = 760 * slow * (this.small ? 0.8 : 1);
      this.cursor.x = clamp(this.cursor.x + pad.mx * sp * dt, A.x0 + 8, A.x1 - 8); this.cursor.y = clamp(this.cursor.y - pad.my * sp * dt, A.y0 + 8, A.y1 - 8);
      const ex = (A.x1 - A.x0) * 0.1, ey = (A.y1 - A.y0) * 0.1;
      const ox = this.cursor.x < A.x0 + ex ? -1 : this.cursor.x > A.x1 - ex ? 1 : 0, oy = this.cursor.y < A.y0 + ey ? -1 : this.cursor.y > A.y1 - ey ? 1 : 0;
      if (ox && Math.abs(pad.mx) > 0.2) px += ox * Math.abs(pad.mx); if (oy && Math.abs(pad.my) > 0.2) pz += oy * Math.abs(pad.my);
      rot += pad.lx * 1.2; tilt -= pad.ly * 1.2;
      zoom += (pad.btn.brakeV || 0) - (pad.btn.gasV || 0);
    }
    if (px || pz) { const s = v.dist * 1.1 * dt, c = Math.cos(v.yaw), sn = Math.sin(v.yaw); v.tx += (px * c + pz * sn) * s; v.tz += (-px * sn + pz * c) * s; this.fly = null; }
    if (rot) { v.yaw = wrapA(v.yaw + rot * 1.6 * dt); if (v.k2d > 0.5 && G.settings.mapView === '2d') { /* rotating leaves the classic view */ G.settings.mapView = '3d'; this._syncButtons(); } }
    if (tilt) v.el = clamp(v.el + tilt * 40 * dt, 28, 89);
    if (zoom) { const ax = this.cursor.pad ? this.cursor.x : null; this._zoomBy(Math.exp(zoom * 1.7 * dt), ax ?? this.W / 2, ax == null ? this.H / 2 : this.cursor.y, true); }
    // gamepad buttons (not on the frame the map opened: that press opened it)
    if (this._mountF === G.frame) return this._camUpdate();
    if (pad.hit.jump) { if (this.filterFocus >= 0) this._toggleFilter(CATS[this.filterFocus].id); else this._click(this.cursor.x, this.cursor.y); }
    if (pad.hit.action) this._action('me');
    if (pad.hit.next) { this.filterFocus = this.filterFocus >= 0 ? -1 : 0; this._focusFilters(); }
    if (this.filterFocus >= 0) { if (pad.hit.camera) { this.filterFocus = (this.filterFocus + CATS.length - 1) % CATS.length; this._focusFilters(); } if (pad.hit.sub) { this.filterFocus = (this.filterFocus + 1) % CATS.length; this._focusFilters(); } }
    if (pad.hit.horn || pad.hit.cover) this._action('view');
    if (pad.hit.reload || pad.hit.skip) { if (this.filterFocus >= 0) { this.filterFocus = -1; this._focusFilters(); } else if (G.menus) G.menus.close(); }
    if (pad.hit.pause || pad.hit.map) { if (G.menus) G.menus.close(); return; }
    // fly-to (centre on you, compass) and smooth zoom
    if (this.fly) { const f = this.fly; let done = true; if (f.x !== undefined) { v.tx = damp(v.tx, f.x, 9, dt); v.tz = damp(v.tz, f.z, 9, dt); if (Math.hypot(v.tx - f.x, v.tz - f.z) > 0.5) done = false; } if (f.yaw !== undefined) { v.yaw = damp(v.yaw, f.yaw, 9, dt); if (Math.abs(v.yaw - f.yaw) > 0.002) done = false; else v.yaw = f.yaw; } if (done) this.fly = null; }
    const want = G.settings.mapView === '2d' ? 1 : 0; v.k2d = damp(v.k2d, want, 10, dt); if (Math.abs(v.k2d - want) < 0.002) v.k2d = want;
    if (Math.abs(v.dist - v.gdist) > 0.05) {
      const a = this.zoomAnchor, before = a ? this._ground(a.x, a.y) : null;
      v.dist = damp(v.dist, v.gdist, 14, dt); this._camUpdate();
      if (before) { const after = this._ground(a.x, a.y); if (after) { v.tx += before.x - after.x; v.tz += before.z - after.z; } }
    } else { v.dist = v.gdist; this.zoomAnchor = null; }
    v.tx = clamp(v.tx, MAPB.x0, MAPB.x1); v.tz = clamp(v.tz, MAPB.z0, MAPB.z1);
    this._camUpdate();
    // side panel every so often
    if ((this._sideT = (this._sideT || 0) - dt) <= 0) { this._sideT = 0.5; this._side(); }
  }

  _camUpdate() {
    const v = this.v, cam = this.cam;
    const zt = sstep(560, 2600, v.dist);
    let elv = v.el + (88.5 - v.el) * zt; elv += (89.95 - elv) * v.k2d;
    const fov = FOV + (8 - FOV) * v.k2d;
    const D = v.dist * Math.tan(FOV / 2 * D2R) / Math.tan(fov / 2 * D2R);
    const ce = Math.cos(elv * D2R), se = Math.sin(elv * D2R), sy = Math.sin(v.yaw), cy = Math.cos(v.yaw);
    cam.fov = fov; cam.aspect = this.W / Math.max(1, this.H);
    cam.position.set(v.tx + sy * ce * D, se * D, v.tz + cy * ce * D);
    cam.up.set(-sy, 0, -cy); cam.lookAt(v.tx, 0, v.tz);
    cam.near = Math.max(1, D * 0.08); cam.far = D * 3.2 + 3000;
    const A = this._area(), ox = -((A.x0 + A.x1) / 2 - this.W / 2), oy = -((A.y0 + A.y1) / 2 - this.H / 2);
    if (Math.abs(ox) > 1 || Math.abs(oy) > 1) cam.setViewOffset(this.W, this.H, ox, oy, this.W, this.H); else cam.clearViewOffset();
    cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    this.elv = elv;
  }
  _proj(x, y, z, out) {
    _v.set(x, y, z).project(this.cam); out.x = (_v.x + 1) / 2 * this.W; out.y = (1 - _v.y) / 2 * this.H; out.z = _v.z; out.ok = _v.z < 1 && _v.z > -1; return out;
  }
  _ground(sx, sy) {
    _ndc.set(sx / this.W * 2 - 1, -(sy / this.H) * 2 + 1); _ray.setFromCamera(_ndc, this.cam);
    const h = _ray.ray.intersectPlane(_plane, _hit); if (!h) return null;
    return { x: h.x, z: h.z };
  }
  _zoomBy(f, sx, sy, instant = false) {
    const v = this.v; v.gdist = clamp(v.gdist * f, DMIN, DMAX); this.zoomAnchor = sx == null ? null : { x: sx, y: sy };
    if (instant) { const b = this.zoomAnchor ? this._ground(sx, sy) : null; v.dist = v.gdist; this._camUpdate(); if (b) { const a = this._ground(sx, sy); if (a) { v.tx += b.x - a.x; v.tz += b.z - a.z; } } }
  }

  // ---------------------------------------------------------------- render (replaces the game's frame while open)
  render(dt) {
    const r = G.renderer; r.info.reset();
    if (!this.dom) return;
    const night = G.sky ? clamp(Math.max(G.sky.night || 0, (G.sky.lampsOn || 0) * 0.6), 0, 1) : 0;
    this.night = night;
    if (this.model && !this.flat) {
      try {
        const Md = this.model, u = Md.uni; u.uNight.value = night; u.uTime.value = this._t;
        this._dynamic(night);
        if (r.getContext().isContextLost()) throw new Error('context lost');
        const prevTarget = r.getRenderTarget(), prevAuto = r.autoClear, prevAlpha = r.getClearAlpha(); r.getClearColor(_col);
        const prevSM = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false;
        r.setRenderTarget(null); r.autoClear = true;
        r.setClearColor(night > 0.5 ? 0x060d18 : 0x1a4e7e, 1);
        r.render(Md.scene, this.cam);
        r.setClearColor(_col, prevAlpha); r.autoClear = prevAuto; r.setRenderTarget(prevTarget); r.shadowMap.autoUpdate = prevSM;
        G.drawCalls = r.info.render.calls; G.tris = r.info.render.triangles;
      } catch (e) { console.warn('3D map failed, switching to the flat map', e); this.flat = true; }
    }
    this._overlay(dt || 0.016);
  }

  // things that move: player arrow, view cone, route ribbon, waypoint beam, building highlight
  _dynamic(night) {
    const Md = this.model, sc = Md.scene, v = this.v, me = this._me(), P = G.player;
    if (!this.dyn) {
      const g = new THREE.Group(); g.name = 'map dynamic'; sc.add(g);
      // view cone: a soft fan in the camera's direction
      const cg = new THREE.CircleGeometry(1, 24, -0.55, 1.1); cg.rotateX(-Math.PI / 2);
      const cc = cg.attributes.position, ca = new Float32Array(cc.count); for (let i = 0; i < cc.count; i++) ca[i] = Math.hypot(cc.getX(i), cc.getZ(i)) < 0.01 ? 0.42 : 0; cg.setAttribute('aA', new THREE.BufferAttribute(ca, 1));
      const cm = new THREE.ShaderMaterial({ vertexShader: 'attribute float aA; varying float vA; void main(){ vA = aA; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }', fragmentShader: 'varying float vA; void main(){ gl_FragColor = vec4(1.0, 1.0, 1.0, vA); }', transparent: true, depthTest: false, depthWrite: false, toneMapped: false });
      const cone = new THREE.Mesh(cg, cm); cone.renderOrder = 19;
      // waypoint beam
      const bg = new THREE.CylinderGeometry(1, 1, 1, 12, 1, true); bg.translate(0, 0.5, 0);
      const bm = new THREE.ShaderMaterial({ vertexShader: BVS, fragmentShader: BFS, uniforms: { uCol: { value: new THREE.Color(1, 1, 1) }, uA: { value: 0.5 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false });
      const beam = new THREE.Mesh(bg, bm); beam.renderOrder = 15;
      // route: one geometry, drawn twice (lit where visible, faint through buildings)
      const ru = { uCol: { value: new THREE.Color(1, 0.8, 0.2) }, uTime: { value: 0 }, uWidth: { value: 4 }, uAlpha: { value: 1 }, uNight: { value: 0 } };
      const rm = new THREE.ShaderMaterial({ vertexShader: RVS, fragmentShader: RFS, uniforms: ru, transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 });
      const rm2 = new THREE.ShaderMaterial({ vertexShader: RVS, fragmentShader: RFS, uniforms: { ...ru, uAlpha: { value: 0.32 } }, transparent: true, depthWrite: false, depthTest: false, toneMapped: false, side: THREE.DoubleSide });
      const route = new THREE.Mesh(new THREE.BufferGeometry(), rm), route2 = new THREE.Mesh(route.geometry, rm2); route.renderOrder = 12; route2.renderOrder = 11; route.frustumCulled = route2.frustumCulled = false; route.visible = route2.visible = false;
      g.add(cone, beam, route, route2);
      this.dyn = { g, cone, beam, route, route2, ru, rm, rm2, cm, bm };
    }
    const D = this.dyn, k = Math.max(0.6, v.dist * 0.026) * (this.small ? 1.15 : 1);
    const gy = (x, z) => Math.max(0.2, M.groundHeight(x, z)) + 0.5;
    D.cone.visible = !me.inside; D.cone.position.set(me.x, gy(me.x, me.z), me.z); D.cone.rotation.y = (G.cam ? G.cam.yaw : me.yaw) - Math.PI / 2; D.cone.scale.setScalar(k * 2.8);
    // building you are inside: the model lights its footprint
    const hi = this.model.uni; if (me.inside) { const R = this._insideRect(me.inside); if (R) { hi.uHi.value.set(R.x0, R.z0, R.x1, R.z1); hi.uHiT.value = 0.78 + Math.sin(this._t * 4) * 0.22; } else hi.uHiT.value = 0; } else hi.uHiT.value = 0;
    // waypoint beam
    const w = G.hud.waypoint; D.beam.visible = !!w;
    if (w) { D.beam.position.set(w.x, gy(w.x, w.z) - 0.5, w.z); D.beam.scale.set(k * 0.35, Math.min(600, 40 + v.dist * 0.18), k * 0.35); D.bm.uniforms.uCol.value.set(BLIP.way.c); D.bm.uniforms.uA.value = 0.55 + night * 0.3; }
    // route
    const R = G.hud.route;
    if (R !== this._routeRef) { this._routeRef = R; const key = R ? R.map((q) => Math.round(q.x) + ',' + Math.round(q.z)).join(';') : ''; if (key !== this._routeKey) { this._routeKey = key; this._buildRoute(R); } }
    const on = !!(R && R.length > 1); D.route.visible = D.route2.visible = on;
    if (on) { D.ru.uCol.value.set(G.hud.routeCol || '#ffd23d'); D.ru.uTime.value = this._t; D.ru.uWidth.value = clamp(v.dist * 0.0085, 2.6, 30) * (this.small ? 1.2 : 1); D.ru.uNight.value = night; }
  }
  _insideRect(I) {
    if (I.poi && I.poi.rect) return I.poi.rect;
    if (I.shop && G.shops && G.shops.cur && G.shops.cur.shop && G.shops.cur.shop.buildingRect) return G.shops.cur.shop.buildingRect;
    return { x0: I.exitX - 8, z0: I.exitZ - 8, x1: I.exitX + 8, z1: I.exitZ + 8 };
  }
  _buildRoute(R) {
    // a fresh geometry each time; disposing the old one frees its GPU buffers
    const D = this.dyn, old = D.route.geometry, geo = new THREE.BufferGeometry();
    D.route.geometry = D.route2.geometry = geo; old.dispose();
    if (!R || R.length < 2) return;
    // rounded corners, then a ribbon whose width is set per frame in the shader
    const pts = [], rad = 16;
    pts.push(R[0]);
    for (let i = 1; i < R.length - 1; i++) {
      const a = R[i - 1], b = R[i], c = R[i + 1], l1 = Math.hypot(b.x - a.x, b.z - a.z), l2 = Math.hypot(c.x - b.x, c.z - b.z); if (l1 < 0.01 || l2 < 0.01) continue;
      const r = Math.min(rad, l1 / 2, l2 / 2), p = { x: b.x - (b.x - a.x) / l1 * r, z: b.z - (b.z - a.z) / l1 * r }, q = { x: b.x + (c.x - b.x) / l2 * r, z: b.z + (c.z - b.z) / l2 * r };
      for (let k = 0; k <= 6; k++) { const t = k / 6, u = 1 - t; pts.push({ x: u * u * p.x + 2 * u * t * b.x + t * t * q.x, z: u * u * p.z + 2 * u * t * b.z + t * t * q.z }); }
    }
    pts.push(R[R.length - 1]);
    // densify along long straights so the deck of the bridge is followed
    const dense = [pts[0]];
    for (let i = 1; i < pts.length; i++) { const a = dense[dense.length - 1], b = pts[i], l = Math.hypot(b.x - a.x, b.z - a.z), n = Math.ceil(l / 12); for (let k = 1; k <= n; k++) dense.push({ x: a.x + (b.x - a.x) * k / n, z: a.z + (b.z - a.z) * k / n }); }
    const n = dense.length, pos = new Float32Array(n * 6), side = new Float32Array(n * 2), dir = new Float32Array(n * 4), along = new Float32Array(n * 2), idx = [];
    let s = 0;
    for (let i = 0; i < n; i++) {
      const p = dense[i], a = dense[Math.max(0, i - 1)], b = dense[Math.min(n - 1, i + 1)];
      let dx = b.x - a.x, dz = b.z - a.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      if (i > 0) s += Math.hypot(p.x - dense[i - 1].x, p.z - dense[i - 1].z);
      const y = Math.max(0.25, M.groundHeight(p.x, p.z) > 0.6 ? M.groundHeight(p.x, p.z) + 0.3 : 0.25);
      for (let k = 0; k < 2; k++) { const o = i * 2 + k; pos[o * 3] = p.x; pos[o * 3 + 1] = y; pos[o * 3 + 2] = p.z; side[o] = k ? 1 : -1; dir[o * 2] = -dz; dir[o * 2 + 1] = dx; along[o] = s; }
      if (i < n - 1) { const o = i * 2; idx.push(o, o + 2, o + 1, o + 1, o + 2, o + 3); }
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('aSide', new THREE.BufferAttribute(side, 1)); geo.setAttribute('aDir', new THREE.BufferAttribute(dir, 2)); geo.setAttribute('aAlong', new THREE.BufferAttribute(along, 1));
    geo.setIndex(idx);
  }

  // ---------------------------------------------------------------- overlay: labels, icons, cursor, card
  _overlay(dt) {
    const ctx = this.ctx, W = this.W, H = this.H, dpr = this.dpr, v = this.v, night = this.night || 0;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
    if (this.flat || !this.model) this._paintFlat(ctx);
    const placed = []; // screen boxes already taken
    const me = this._me(), mp = this._P(me.x, Math.max(0.3, M.groundHeight(me.x, me.z)), me.z, {});
    if (mp.ok) placed.push({ x: mp.x, y: mp.y, w: 34, h: 34, a: 0 });
    // district names sit under everything; icons own their space; then the smaller labels
    const dl = this.labels; dl.length = 0;
    this._labelDistricts(placed, dl, night);
    this._gatherIcons();
    this._layoutIcons(placed);
    this._labelLandmarks(placed, dl, night); this._labelStreets(placed, dl, night); this._labelWater(placed, dl, night);
    for (const L of dl) this._drawLabel(ctx, L);
    this._drawIcons(ctx);
    if (mp.ok) this._drawMe(ctx, me, mp);
    // cursor (pad and keys) and the card
    this._hoverPick();
    if (this.cursor.pad && this.cursor.on) this._drawCursor(ctx);
    this._card();
    this._chrome();
    void dt;
  }
  _paintFlat(ctx) {
    // flat fallback: the same painter as the minimap, under a 2D view of the camera's footprint
    const v = this.v, W = this.W, H = this.H, s = H / (2 * v.dist * Math.tan(FOV / 2 * D2R));
    ctx.save(); ctx.translate(W / 2, H / 2); ctx.rotate(-v.yaw); ctx.scale(s, s); ctx.translate(-v.tx, -v.tz);
    const R = Math.hypot(W, H) / s / 2 + 20; paintMap(ctx, v.tx - R, v.tz - R, v.tx + R, v.tz + R, s);
    ctx.restore();
    this._flatS = s;
  }
  _P(x, y, z, out = {}) {
    if (this.flat || !this.model) { const v = this.v, s = this._flatS || 0.5, c = Math.cos(-v.yaw), sn = Math.sin(-v.yaw), dx = (x - v.tx) * s, dz = (z - v.tz) * s; out.x = this.W / 2 + dx * c - dz * sn; out.y = this.H / 2 + dx * sn + dz * c; out.ok = true; out.z = 0; return out; }
    return this._proj(x, y, z, out);
  }
  _G(sx, sy) {
    if (this.flat || !this.model) { const v = this.v, s = this._flatS || 0.5, dx = (sx - this.W / 2) / s, dy = (sy - this.H / 2) / s, c = Math.cos(v.yaw), sn = Math.sin(v.yaw); return { x: v.tx + dx * c - dy * sn, z: v.tz + dx * sn + dy * c }; }
    return this._ground(sx, sy);
  }

  _gatherIcons() {
    const F = G.settings.mapFilters, list = this.icons; list.length = 0;
    const seen = this._shopSeen; seen.clear();
    const bl = collectBlips({ out: this._blips, ignoreInterior: true, shopSeen: seen });
    for (const o of bl) { if (o.x > 3000) continue; if (!o.route && o.type !== 'way' && F[o.cat] === false) continue; list.push(o); }
    // the whole shop registry when zoomed in (the radar only gets the nearest few)
    const S = G.shops, v = this.v;
    if (S && S.nearby && F.shops !== false && v.dist < 330) {
      const r = v.dist * 0.9, L = S.nearby(v.tx, v.tz, r, this._sl || (this._sl = []));
      let pool = this._shopPool || (this._shopPool = []), n = 0;
      if (L.length > 28) L.sort((a, b) => Math.abs(a.x - v.tx) + Math.abs(a.z - v.tz) - Math.abs(b.x - v.tx) - Math.abs(b.z - v.tz)), L.length = 28;
      for (const e of L) { if (seen.has(e)) continue; if (S._hasPoiMarker && S._hasPoiMarker(e)) continue; const K = KINDS[e.kind]; if (!K) continue; let f; try { f = S.front(e); } catch (err) { continue; } let open = true; try { open = S.isOpen(e); } catch (err) { /* ignore */ }
        const o = pool[n] || (pool[n] = {}); n++; o.x = f.x; o.z = f.z; o.y = 0; o.type = 'store'; o.glyph = K.glyph; o.color = open ? K.color : '#6a6e74'; o.cat = 'shops'; o.prio = 8; o.far = false; o.minor = true; o.route = false; o.src = null; o.key = e; o.shop = e; o.label = null; o.sub = null; list.push(o); }
    }
    // police and the helicopter while you are wanted
    const pol = G.police;
    if (pol && pol.level > 0 && F.events !== false) {
      let pool = this._copPool || (this._copPool = []), n = 0;
      for (const p of G.peds.list) { if (p.role !== 'cop' || p.dead || p.x > 3000) continue; const o = pool[n] || (pool[n] = {}); n++; Object.assign(o, { x: p.x, z: p.z, y: 0, type: 'cop', glyph: '', color: '#5a9bff', cat: 'events', prio: 64, route: false, src: null, key: p, shop: null, dot: true, label: 'Police officer', sub: 'Wanted level ' + pol.level }); list.push(o); }
      if (pol.heli && pol.heli.active) list.push({ x: pol.heli.x, z: pol.heli.z, y: 0, type: 'cop', glyph: '✈', color: '#5a9bff', cat: 'events', prio: 66, key: pol.heli, label: 'Police helicopter', sub: 'Searching from the air' });
    }
    // indoors: the exits of the building you are in
    const me = this._me();
    if (me.inside) {
      const I = me.inside; list.push({ x: I.exitX, z: I.exitZ, y: 0, type: 'safe', glyph: '⇥', color: '#6fd08c', cat: 'services', prio: 92, key: 'exitF', label: 'Front door', sub: 'Way out to the street', route: false });
      const sh = me.inside.shop && G.shops && G.shops.cur ? G.shops.cur.shop : null;
      if (sh && G.shops.back) { let b = null; try { b = G.shops.back(sh); } catch (e) { b = null; } if (b) list.push({ x: b.ex, z: b.ez, y: 0, type: 'garage', glyph: '⇥', color: '#9ab0c8', cat: 'services', prio: 91, key: 'exitB', label: 'Back door', sub: 'Out to the alley', route: false }); }
    }
  }
  _layoutIcons(placed) {
    const v = this.v, cl = this.clusters; cl.length = 0;
    const base = clamp(15.5 - Math.log2(Math.max(1, v.dist / 250)) * 1.7, 10, 15.5) * (this.small ? 0.92 : 1);
    const lift = (1 - sstep(70, 88, this.elv || 90)) * 16;
    const A = this._area();
    const list = this.icons.slice().sort((a, b) => b.prio - a.prio);
    const p = {};
    for (const o of list) {
      this._P(o.x, Math.max(0, M.groundHeight(o.x, o.z)), o.z, p);
      let sx = p.x, sy = p.y, edge = false;
      const vis = p.ok && sx > A.x0 - 20 && sx < A.x1 + 20 && sy > A.y0 - 20 && sy < A.y1 + 20;
      if (!vis) {
        if (!(o.route || o.type === 'way' || o.far && o.type === 'mission')) continue;
        // off-screen objective: pin it to the edge with an arrow
        const cx = (A.x0 + A.x1) / 2, cy = (A.y0 + A.y1) / 2; let dx = sx - cx, dy = sy - cy; if (!p.ok) { dx = -dx; dy = -dy; }
        const kx = (A.x1 - A.x0) / 2 - 34, ky = (A.y1 - A.y0) / 2 - 34, k = Math.min(kx / Math.max(1e-3, Math.abs(dx)), ky / Math.max(1e-3, Math.abs(dy)));
        sx = cx + dx * k; sy = cy + dy * k; edge = Math.atan2(dy, dx);
      }
      const size = o.dot ? 4.5 : (base + (o.route || o.type === 'way' ? 3 : o.type === 'mission' ? 2 : 0)) * (o.minor ? 0.82 : 1);
      const ly = edge === false && !o.dot ? lift : 0;
      // join a cluster when overlapping a more important icon (objectives never cluster)
      let c = null;
      if (!o.route && o.type !== 'way' && edge === false && !o.dot) for (const q of cl) { if (q.edge !== false || q.lock) continue; const kk = o.minor ? 1.25 : 0.82; if (Math.abs(q.sx - sx) < (q.size + size) * kk && Math.abs(q.sy - (sy - ly)) < (q.size + size) * kk) { c = q; break; } }
      if (c) { c.items.push(o); continue; }
      cl.push({ sx, sy: sy - ly, gx: p.x, gy: p.y, size, items: [o], edge, lock: !!(o.route || o.type === 'way'), lift: ly, dot: !!o.dot });
    }
    for (const c of cl) if (!c.dot) placed.push({ x: c.sx, y: c.sy, w: c.size * 2 + 4, h: c.size * 2 + 4, a: 0 });
  }
  _drawIcons(ctx) {
    const t = this._t, cl = this.clusters;
    // stems and ground dots first (tilted view), then badges from least to most important
    ctx.lineWidth = 1.5;
    for (const c of cl) { if (!c.lift || c.edge !== false) continue; ctx.strokeStyle = 'rgba(10,12,16,0.75)'; ctx.beginPath(); ctx.moveTo(c.gx, c.gy); ctx.lineTo(c.sx, c.sy + c.size * 0.8); ctx.stroke(); ctx.fillStyle = 'rgba(10,12,16,0.55)'; ctx.beginPath(); ctx.ellipse(c.gx, c.gy, 4, 2, 0, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = c.items[0].color; ctx.beginPath(); ctx.ellipse(c.gx, c.gy, 2.2, 1.1, 0, 0, Math.PI * 2); ctx.fill(); }
    for (let i = cl.length - 1; i >= 0; i--) {
      const c = cl[i], o = c.items[0], hov = this.hover === c;
      if (c.dot) { ctx.fillStyle = '#0b0d11'; ctx.beginPath(); ctx.arc(c.sx, c.sy, 5.5, 0, 7); ctx.fill(); ctx.fillStyle = Math.sin(t * 10) > 0 ? '#5a9bff' : '#ff4a4a'; ctx.beginPath(); ctx.arc(c.sx, c.sy, 4, 0, 7); ctx.fill(); continue; }
      let s = c.size * (hov ? 1.18 : 1);
      if (c.lock) s *= 1 + Math.sin(t * 4) * 0.06;
      if (c.edge !== false) {
        // pointer toward the off-screen target
        const a = c.edge; ctx.save(); ctx.translate(c.sx, c.sy); ctx.rotate(a); ctx.fillStyle = '#0b0d11'; ctx.beginPath(); ctx.moveTo(s + 11, 0); ctx.lineTo(s - 1, -8); ctx.lineTo(s - 1, 8); ctx.closePath(); ctx.fill(); ctx.fillStyle = o.color; ctx.beginPath(); ctx.moveTo(s + 8, 0); ctx.lineTo(s, -5.5); ctx.lineTo(s, 5.5); ctx.closePath(); ctx.fill(); ctx.restore();
      }
      if (c.lock) { ctx.strokeStyle = o.color; ctx.globalAlpha = 0.5 + Math.sin(t * 4) * 0.25; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(c.sx, c.sy, s + 5 + (t * 8) % 6, 0, 7); ctx.stroke(); ctx.globalAlpha = 1; }
      drawBadge(ctx, o.color, o.glyph, c.sx, c.sy, s, { ring: hov || c.lock, square: o.type === 'mission' && o.far });
      if (c.items.length > 1) { const n = c.items.length, bx = c.sx + s * 0.78, by = c.sy - s * 0.78; ctx.fillStyle = '#0b0d11'; ctx.beginPath(); ctx.arc(bx, by, 8.5, 0, 7); ctx.fill(); ctx.fillStyle = '#fff'; ctx.font = `700 11px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(n > 9 ? '9+' : '+' + (n - 1), bx, by + 0.5); }
    }
  }
  // you: a white arrow (gold indoors) with a dark outline and a soft pulse, always on top
  _drawMe(ctx, me, p) {
    const q = this._P(me.x + Math.sin(me.yaw) * 12, Math.max(0.3, M.groundHeight(me.x, me.z)), me.z + Math.cos(me.yaw) * 12, {});
    const a = Math.atan2(q.x - p.x, -(q.y - p.y)), t = this._t, s = this.small ? 1.05 : 1.15;
    ctx.save(); ctx.translate(p.x, p.y);
    const pr = 14 + (t * 18) % 16; ctx.strokeStyle = me.inside ? 'rgba(255,210,61,' : 'rgba(255,255,255,'; ctx.strokeStyle += (0.6 * (1 - (pr - 14) / 16)).toFixed(2) + ')'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, pr, 0, 7); ctx.stroke();
    ctx.fillStyle = 'rgba(10,12,16,0.35)'; ctx.beginPath(); ctx.ellipse(0, 3, 12 * s, 6 * s, 0, 0, 7); ctx.fill();
    ctx.rotate(a); ctx.scale(s, s);
    ctx.beginPath(); ctx.moveTo(0, -13); ctx.lineTo(9.5, 10); ctx.lineTo(0, 5); ctx.lineTo(-9.5, 10); ctx.closePath();
    ctx.lineJoin = 'round'; ctx.lineWidth = 4; ctx.strokeStyle = '#0b0d11'; ctx.stroke(); ctx.fillStyle = me.inside ? '#ffd23d' : '#ffffff'; ctx.fill();
    ctx.restore();
  }
  _drawCursor(ctx) {
    const x = this.cursor.x, y = this.cursor.y, r = this.hover ? 20 : 15;
    ctx.save(); ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,0.7)'; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.stroke();
    ctx.lineWidth = 1.6; ctx.strokeStyle = '#ffd23d'; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.stroke();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { ctx.beginPath(); ctx.moveTo(x + dx * (r - 5), y + dy * (r - 5)); ctx.lineTo(x + dx * (r + 6), y + dy * (r + 6)); ctx.stroke(); }
    ctx.fillStyle = '#ffd23d'; ctx.beginPath(); ctx.arc(x, y, 2, 0, 7); ctx.fill(); ctx.restore();
  }

  // ---------------------------------------------------------------- labels
  _measure(text, font) { const k = font + '|' + text; let w = this._tw.get(k); if (w === undefined) { this.ctx.font = font; w = this.ctx.measureText(text).width; if (this._tw.size > 3000) this._tw.clear(); this._tw.set(k, w); } return w; }
  _fits(placed, b) {
    const A = this._area(); if (b.x < A.x0 - 10 || b.x > A.x1 + 10 || b.y < A.y0 + b.h / 2 || b.y > A.y1 - b.h / 2) return false;
    // oriented boxes, separating axis test
    const ax = [[Math.cos(b.a), Math.sin(b.a)], [-Math.sin(b.a), Math.cos(b.a)]];
    for (const o of placed) {
      if (Math.abs(o.x - b.x) > (o.w + o.h + b.w + b.h) / 2) continue;
      if (Math.abs(o.y - b.y) > (o.w + o.h + b.w + b.h) / 2) continue;
      const axes = ax.concat([[Math.cos(o.a), Math.sin(o.a)], [-Math.sin(o.a), Math.cos(o.a)]]);
      let sep = false;
      for (const [ux, uy] of axes) {
        const pr = (q) => { const c = Math.abs(Math.cos(q.a) * ux + Math.sin(q.a) * uy), s = Math.abs(-Math.sin(q.a) * ux + Math.cos(q.a) * uy); return (q.w * c + q.h * s) / 2; };
        const d = Math.abs((o.x - b.x) * ux + (o.y - b.y) * uy); if (d > pr(o) + pr(b)) { sep = true; break; }
      }
      if (!sep) return false;
    }
    return true;
  }
  _labelDistricts(placed, out, night) {
    const v = this.v, a = sstep(380, 900, v.dist); if (a <= 0.02) return;
    const D = mapData(), sz = clamp(20 + (v.dist - 600) * 0.006, 20, 30) * (this.small ? 0.8 : 1), p = {};
    for (const d of D.districts) {
      const s = d.small ? sz * 0.62 : sz, font = `400 ${(s * 1.12).toFixed(0)}px "Bebas Neue", ${FONT}`;
      this._P(d.x, 0, d.z, p); if (!p.ok) continue;
      const w = this._measure(d.name, font) + d.name.length * s * 0.16, b = { x: p.x, y: p.y, w: w + 36, h: s + 10, a: 0 };
      if (!this._fits(placed, b)) continue; placed.push(b);
      out.push({ t: d.name, x: p.x, y: p.y, a: 0, font, sp: s * 0.16, fill: night > 0.5 ? `rgba(255,226,170,${a * 0.92})` : `rgba(255,255,255,${a * 0.94})`, stroke: `rgba(8,10,16,${a * 0.75})`, lw: Math.max(3, s * 0.2) });
    }
  }
  _labelLandmarks(placed, out, night) {
    const v = this.v; if (v.dist > 1900) return; const a = 1 - sstep(1300, 1900, v.dist);
    const D = mapData(), s = this.small ? 12 : 13.5, font = `700 ${s}px ${FONT}`, p = {};
    for (const l of D.landmarks) {
      const y = l.h ? l.h + 4 : 2; this._P(l.x, y, l.z, p); if (!p.ok) continue;
      const t = l.name.toUpperCase(), w = this._measure(t, font) + t.length * 0.8, b = { x: p.x, y: p.y - 10, w: w + 10, h: s + 6, a: 0 };
      if (!this._fits(placed, b)) continue; placed.push(b);
      out.push({ t, x: p.x, y: p.y - 10, a: 0, font, sp: 0.8, fill: `rgba(255,224,150,${a})`, stroke: `rgba(8,10,16,${a * 0.85})`, lw: 3.5, mark: { x: p.x, y: p.y } });
    }
    void night;
  }
  _labelStreets(placed, out, night) {
    const v = this.v; if (v.dist > 900) return; const a = 1 - sstep(650, 900, v.dist);
    const D = mapData(), s = this.small ? 10.5 : 11.5, font = `600 ${s}px ${FONT}`, p = {}, q = {};
    const R = v.dist * 1.5;
    for (const r of D.roads) {
      if (!r.name || Math.abs(r.v ? r.c - v.tx : r.c - v.tz) > R) continue;
      const t = r.name.toUpperCase(), tw = this._measure(t, font) + t.length * 1.1, ctr = r.v ? v.tz : v.tx;
      const lo = Math.max(r.s0, ctr - R), hi = Math.min(r.s1, ctr + R);
      let n = 0, lx = -1e9, ly = -1e9;
      for (let st = Math.floor(lo / 100) * 100 + 50; st < hi; st += 100) {
        if (st < r.s0 + 20 || st > r.s1 - 20) continue;
        const x = r.v ? r.c : st, z = r.v ? st : r.c;
        this._P(x, 0.2, z, p); if (!p.ok || p.x < 0 || p.y < 0 || p.x > this.W || p.y > this.H) continue;
        this._P(r.v ? x : x + 40, 0.2, r.v ? z + 40 : z, q); if (!q.ok) continue;
        const dx = q.x - p.x, dy = q.y - p.y, len = Math.hypot(dx, dy); if (len * 2.2 < tw) continue; // no room between junctions
        if (Math.hypot(p.x - lx, p.y - ly) < Math.max(tw * 4, 320)) continue; // the same name, spaced out
        if (this._occluded(x, 0.2, z)) continue; // behind a tower
        let ang = Math.atan2(dy, dx); if (ang > Math.PI / 2) ang -= Math.PI; else if (ang < -Math.PI / 2) ang += Math.PI;
        const b = { x: p.x, y: p.y, w: tw + 6, h: s + 3, a: ang };
        if (!this._fits(placed, b)) continue; placed.push(b); lx = p.x; ly = p.y;
        out.push({ t, x: p.x, y: p.y, a: ang, font, sp: 1.1, fill: night > 0.5 ? `rgba(255,236,200,${a * 0.95})` : `rgba(238,242,248,${a * 0.95})`, stroke: `rgba(10,12,18,${a * 0.85})`, lw: 3 });
        if (++n > 4) break;
      }
    }
  }
  _labelWater(placed, out) {
    const v = this.v, a = sstep(500, 1100, v.dist); if (a < 0.05) return;
    const D = mapData(), s = 15, font = `italic 600 ${s}px ${FONT}`, p = {}, q = {};
    for (const w of D.water) {
      this._P(w.x, 0, w.z, p); if (!p.ok) continue;
      let ang = 0; if (w.rot) { this._P(w.x + Math.cos(w.rot + Math.PI / 2) * 50, 0, w.z + Math.sin(w.rot + Math.PI / 2) * 50, q); ang = Math.atan2(q.y - p.y, q.x - p.x); if (ang > Math.PI / 2) ang -= Math.PI; else if (ang < -Math.PI / 2) ang += Math.PI; }
      const tw = this._measure(w.name, font) + w.name.length * 3, b = { x: p.x, y: p.y, w: tw, h: s + 2, a: ang };
      if (!this._fits(placed, b)) continue; placed.push(b);
      out.push({ t: w.name, x: p.x, y: p.y, a: ang, font, sp: 3, fill: `rgba(190,228,255,${a * 0.85})`, stroke: `rgba(10,30,60,${a * 0.6})`, lw: 3 });
    }
  }
  // is a ground point hidden from the camera by a building? (walks the rooftop height field toward the camera)
  _occluded(x, y, z) {
    const HG = mapData().HG, c = this.cam.position, dx = c.x - x, dz = c.z - z, L = Math.hypot(dx, dz); if (L < 1 || this.flat) return false;
    const ux = dx / L, uz = dz / L, rise = (c.y - y) / L, top = 320, maxT = Math.min(L, (top - y) / Math.max(rise, 1e-3));
    for (let t = 6; t < maxT; t += 6) {
      const i = Math.floor((x + ux * t - HG.x0) / HG.cell), j = Math.floor((z + uz * t - HG.z0) / HG.cell); if (i < 0 || j < 0 || i >= HG.nx || j >= HG.nz) return false;
      if (HG.h[i + j * HG.nx] > y + rise * t + 1.5) return true;
    }
    return false;
  }
  _drawLabel(ctx, L) {
    ctx.save(); ctx.translate(L.x, L.y); if (L.a) ctx.rotate(L.a);
    ctx.font = L.font; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if ('letterSpacing' in ctx) ctx.letterSpacing = L.sp.toFixed(1) + 'px';
    if (L.mark) { ctx.fillStyle = '#0b0d11'; ctx.beginPath(); ctx.moveTo(0, 14); ctx.lineTo(4.5, 9.5); ctx.lineTo(0, 5); ctx.lineTo(-4.5, 9.5); ctx.closePath(); ctx.fill(); ctx.fillStyle = '#ffd98a'; ctx.beginPath(); ctx.moveTo(0, 12.5); ctx.lineTo(3, 9.5); ctx.lineTo(0, 6.5); ctx.lineTo(-3, 9.5); ctx.closePath(); ctx.fill(); }
    ctx.lineJoin = 'round'; ctx.strokeStyle = L.stroke; ctx.lineWidth = L.lw; ctx.strokeText(L.t, 0, 0); ctx.fillStyle = L.fill; ctx.fillText(L.t, 0, 0);
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
    ctx.restore();
  }

  // ---------------------------------------------------------------- hover, card, click
  _hoverPick() {
    let best = null, bd = 1e9;
    if (this.cursor.on) for (const c of this.clusters) { if (c.dot && !c.items[0].label) continue; const d = Math.hypot(c.sx - this.cursor.x, c.sy - this.cursor.y), r = c.size + (this.cursor.pad ? 14 : 6); if (d < r && d < bd) { bd = d; best = c; } }
    // the player arrow answers too
    if (!best && this.cursor.on) { const me = this._me(), p = this._P(me.x, 1, me.z, {}); if (p.ok && Math.hypot(p.x - this.cursor.x, p.y - this.cursor.y) < 18) best = { me: true, sx: p.x, sy: p.y, size: 14, items: [] }; }
    this.hover = best;
  }
  _card() {
    const c = this.hover, card = this.dom.card;
    if (!c || !this.cursor.on) { if (card.classList.contains('on')) card.classList.remove('on'); this._cardKey = null; return; }
    const pad = this.cursor.pad, touch = G.input.lastDevice === 'touch';
    const act = pad ? GL.padGlyph('A') : touch ? 'Tap' : 'Click'; // glyphs.js
    let key, html;
    if (c.me) {
      const me = this._me(), d = M.districtAt(me.x, me.z);
      key = 'me' + (me.inside ? me.inside.name : '');
      html = `<div class="c-h"><i style="background:#fff">▲</i><div><b>${me.inside ? 'Inside ' + me.inside.name : 'You'}</b><span>${M.streetAt(me.x, me.z) || ''}${d ? ' · ' + d.name : ''}</span></div></div>`;
    } else if (c.items.length === 1) {
      const o = c.items[0], cd = o.label ? { title: o.label, sub: o.sub } : blipCard(o), me = this._me(), dd = Math.hypot(o.x - me.x, o.z - me.z), isWay = o.type === 'way';
      key = 'o' + (o.key ? (o.key.id || o.key.name || '') : '') + cd.title + (cd.sub || '') + Math.round(dd / 50);
      html = `<div class="c-h"><i style="background:${o.color}">${glyphHTML(o.glyph)}</i><div><b>${cd.title}</b>${cd.sub ? `<span>${cd.sub}</span>` : ''}</div></div>${cd.note ? `<div class="c-n">${cd.note}</div>` : ''}<div class="c-f"><em>${fmtDist(dd)}${M.streetAt(o.x, o.z) ? ' · ' + M.streetAt(o.x, o.z) : ''}</em><small>${act} ${isWay ? 'to clear' : 'to set waypoint'}</small></div>`;
    } else {
      const it = c.items.slice(0, 6);
      key = 'c' + c.items.length + it.map((o) => o.type).join();
      html = `<div class="c-l">${it.map((o) => { const cd = o.label ? { title: o.label, sub: o.sub } : blipCard(o); return `<div><i style="background:${o.color}">${glyphHTML(o.glyph)}</i><b>${cd.title}</b><span>${cd.sub || ''}</span></div>`; }).join('')}${c.items.length > 6 ? `<div class="more">+${c.items.length - 6} more</div>` : ''}</div><div class="c-f"><small>${act} to zoom in</small></div>`;
    }
    if (key !== this._cardKey) { this._cardKey = key; card.innerHTML = html; }
    card.classList.add('on');
    // beside the icon, kept on screen
    const A = this._area(), cw = card.offsetWidth || 240, ch = card.offsetHeight || 80;
    let x = c.sx + c.size + 14, y = c.sy - ch / 2; if (x + cw > A.x1 - 8) x = c.sx - c.size - 14 - cw; x = clamp(x, 8, this.W - cw - 8); y = clamp(y, A.y0 + 8, A.y1 - ch - 8);
    card.style.transform = `translate(${x.toFixed(0)}px,${y.toFixed(0)}px)`;
  }
  _click(sx, sy) {
    this.cursor.x = sx; this.cursor.y = sy; this.cursor.on = true; this._hoverPick();
    const c = this.hover, H = G.hud, me = this._me();
    if (c && c.me) { this._action('me'); return; }
    if (c && c.items.length > 1) { const g = this._G(c.sx, c.sy + c.lift); if (g) { this.fly = { x: g.x, z: g.z }; this.v.gdist = clamp(this.v.gdist * 0.45, DMIN, DMAX); this.zoomAnchor = null; } if (G.audio) G.audio.play('click', 0.4); return; }
    let x, z;
    if (c && !c.me && c.items.length === 1) { const o = c.items[0]; if (o.type === 'way') { H.setWaypoint(null); H.route = null; this._afterWaypoint(); return; } x = o.x; z = o.z; }
    else { const g = this._G(sx, sy); if (!g) return; x = g.x; z = g.z; if (H.waypoint && dist2(x, z, H.waypoint.x, H.waypoint.z) < Math.max(12, this.v.dist * 0.02)) { H.setWaypoint(null); H.route = null; this._afterWaypoint(); return; } }
    x = clamp(x, MAPB.x0, MAPB.x1); z = clamp(z, MAPB.z0, MAPB.z1);
    H.setWaypoint(x, z); H.route = roadRoute(me.x, me.z, x, z); H.routeCol = BLIP.way.c; H.routeLen = H.route ? polyLen(H.route) : dist2(x, z, me.x, me.z); H.routeTgt = H.waypoint; H.routeT = 0.8;
    this._afterWaypoint();
  }
  _afterWaypoint() { if (G.audio) G.audio.play('select', 0.4); this._cardKey = null; this._side(); }

  // ---------------------------------------------------------------- pointer input
  _down(e) {
    const cv = this.dom.cv; try { cv.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    this.ptrs.set(e.pointerId, { x, y, x0: x, y0: y, t: performance.now(), type: e.pointerType });
    this.cursor.pad = false; this.cursor.on = true; this.cursor.x = x; this.cursor.y = y;
    if (this.ptrs.size === 1) {
      const rot = e.button === 2 || e.button === 1 || e.shiftKey || e.ctrlKey || e.altKey;
      this.drag = { mode: rot ? 'rot' : 'pan', anchor: rot ? null : this._G(x, y), moved: 0, btn: e.button };
      this.fly = null;
    } else if (this.ptrs.size === 2) {
      const [a, b] = [...this.ptrs.values()];
      this.drag = { mode: 'two', d0: Math.hypot(a.x - b.x, a.y - b.y), a0: Math.atan2(b.y - a.y, b.x - a.x), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, dist0: this.v.dist, yaw0: this.v.yaw, el0: this.v.el, moved: 99, g: null, kind: null, sumY: 0 };
      this.drag.g = this._G(this.drag.mx, this.drag.my);
    }
  }
  _move(e) {
    const cv = this.dom.cv, r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    if (e.pointerType === 'mouse') { this.cursor.x = x; this.cursor.y = y; this.cursor.on = true; if (this.cursor.pad) { this.cursor.pad = false; this._help(); } }
    const p = this.ptrs.get(e.pointerId); if (!p) return;
    const dx = x - p.x, dy = y - p.y; p.x = x; p.y = y;
    const d = this.drag; if (!d) return;
    const v = this.v;
    if (d.mode === 'pan') {
      d.moved += Math.abs(dx) + Math.abs(dy); if (d.moved < 5) return;
      if (!d.anchor) d.anchor = this._G(x - dx, y - dy);
      const g = this._G(x, y); if (d.anchor && g) { v.tx += d.anchor.x - g.x; v.tz += d.anchor.z - g.z; v.tx = clamp(v.tx, MAPB.x0, MAPB.x1); v.tz = clamp(v.tz, MAPB.z0, MAPB.z1); this._camUpdate(); }
      this.cursor.on = e.pointerType === 'mouse';
    } else if (d.mode === 'rot') {
      d.moved += Math.abs(dx) + Math.abs(dy);
      v.yaw = wrapA(v.yaw - dx * 0.006); v.el = clamp(v.el + dy * 0.22, 28, 89);
      if (G.settings.mapView === '2d' && Math.abs(dx) > 2) { G.settings.mapView = '3d'; this._syncButtons(); }
      this._camUpdate();
    } else if (d.mode === 'two' && this.ptrs.size >= 2) {
      const [a, b] = [...this.ptrs.values()], dd = Math.hypot(a.x - b.x, a.y - b.y), ang = Math.atan2(b.y - a.y, b.x - a.x), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      // decide once: two fingers sliding up or down together tilt; anything else pans, pinches and twists
      if (!d.kind) { d.sumY += my - d.my; const pinch = Math.abs(dd - d.d0), twist = Math.abs(wrapA(ang - d.a0)) * 60; if (Math.abs(d.sumY) > 18 && pinch < 14 && twist < 10 && Math.abs(mx - (a.x0 + b.x0) / 2) < 14) d.kind = 'tilt'; else if (pinch > 14 || twist > 10 || Math.hypot(mx - (a.x0 + b.x0) / 2, my - (a.y0 + b.y0) / 2) > 18) d.kind = 'xf'; }
      if (d.kind === 'tilt') { v.el = clamp(d.el0 - (my - (a.y0 + b.y0) / 2) * 0.25, 28, 89); this._camUpdate(); }
      else if (d.kind === 'xf') {
        v.dist = v.gdist = clamp(d.dist0 * d.d0 / Math.max(10, dd), DMIN, DMAX);
        v.yaw = wrapA(d.yaw0 - wrapA(ang - d.a0)); if (Math.abs(wrapA(ang - d.a0)) > 0.06 && G.settings.mapView === '2d') { G.settings.mapView = '3d'; this._syncButtons(); }
        this._camUpdate();
        const g = this._G(mx, my); if (d.g && g) { v.tx += d.g.x - g.x; v.tz += d.g.z - g.z; v.tx = clamp(v.tx, MAPB.x0, MAPB.x1); v.tz = clamp(v.tz, MAPB.z0, MAPB.z1); this._camUpdate(); }
      }
      this.cursor.on = false;
    }
  }
  _up(e) {
    const p = this.ptrs.get(e.pointerId), d = this.drag, was = this.ptrs.size; this.ptrs.delete(e.pointerId);
    try { this.dom.cv.releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    if (!p) return;
    if (was === 1 && d && d.mode === 'pan' && d.moved < 6 && d.btn === 0) {
      if (e.pointerType !== 'mouse') { this.cursor.x = p.x; this.cursor.y = p.y; }
      this._click(p.x, p.y);
      if (e.pointerType !== 'mouse') this.cursor.on = !!this.hover;
    } else if (was === 1 && d && d.mode === 'rot' && d.moved < 4 && d.btn === 2) { G.hud.setWaypoint(null); G.hud.route = null; this._afterWaypoint(); }
    if (this.ptrs.size === 0) this.drag = null; else if (this.ptrs.size === 1) { const q = [...this.ptrs.values()][0]; this.drag = { mode: 'pan', anchor: this._G(q.x, q.y), moved: 99, btn: 0 }; }
  }
  _onKey(e) {
    if (!this.active) return; const k = e.code;
    if (k === 'KeyV') { e.preventDefault(); this._action('view'); }
    else if (k === 'KeyC' || k === 'Home' || k === 'Space') { e.preventDefault(); this._action('me'); }
    else if (k === 'Delete' || k === 'Backspace') { e.preventDefault(); this._action('clear'); }
    else if (k === 'Enter' || k === 'NumpadEnter') { e.preventDefault(); this._click(this.cursor.on ? this.cursor.x : (this._area().x0 + this._area().x1) / 2, this.cursor.on ? this.cursor.y : (this._area().y0 + this._area().y1) / 2); }
    else if (k === 'KeyL') this._action('side');
    else if (k === 'KeyN') { this.fly = { yaw: 0 }; }
    else if (/^Digit[1-6]$/.test(k)) this._toggleFilter(CATS[+k.slice(5) - 1].id);
  }
  _action(a) {
    const v = this.v, A = this._area(), cx = (A.x0 + A.x1) / 2, cy = (A.y0 + A.y1) / 2;
    if (a === 'in') this._zoomBy(1 / 1.6, cx, cy);
    else if (a === 'out') this._zoomBy(1.6, cx, cy);
    else if (a === 'rotl') this.fly = { yaw: wrapA(v.yaw - Math.PI / 4) };
    else if (a === 'rotr') this.fly = { yaw: wrapA(v.yaw + Math.PI / 4) };
    else if (a === 'view') { const two = G.settings.mapView !== '2d'; G.settings.mapView = two ? '2d' : '3d'; if (two) this.fly = { ...(this.fly || {}), yaw: Math.abs(wrapA(v.yaw)) < Math.PI ? 0 : 0 }; this._syncButtons(); if (G.audio) G.audio.play('click', 0.4); }
    else if (a === 'me') { const me = this._me(); this.fly = { x: me.x, z: me.z }; if (v.gdist > 1400) v.gdist = 700; this.zoomAnchor = null; }
    else if (a === 'clear') { G.hud.setWaypoint(null); G.hud.route = null; this._afterWaypoint(); }
    else if (a === 'side') { this.dom.root.classList.toggle('noside'); this._sideSet = true; this._camKey = ''; this._aC = null; }
  }
  _toggleFilter(id) {
    const F = G.settings.mapFilters; F[id] = F[id] === false; this._syncButtons(); if (G.audio) G.audio.play('click', 0.35);
  }
  _focusFilters() { [...this.dom.filters.children].forEach((b, i) => b.classList.toggle('focus', i === this.filterFocus)); this.dom.root.classList.toggle('padfilters', this.filterFocus >= 0); if (this.filterFocus >= 0) this.dom.root.classList.remove('noside'); }
  _syncButtons() {
    const F = G.settings.mapFilters; for (const b of this.dom.filters.children) b.classList.toggle('off', F[b.dataset.c] === false);
    this.dom.view.textContent = G.settings.mapView === '2d' ? '3D' : '2D'; this.dom.view.title = G.settings.mapView === '2d' ? 'Tilted 3D view (V)' : 'Classic top-down view (V)';
  }

  // ---------------------------------------------------------------- side panel, legend, help, scale, compass
  _side() {
    const me = this._me(), d = M.districtAt(me.x, me.z), H = G.hud;
    this.dom.loc.textContent = me.inside ? me.inside.name : d ? d.name : 'Port Valencia';
    this.dom.st.textContent = me.inside ? 'Inside · exits shown on the map' : (M.streetAt(me.x, me.z) || (d && d.tag) || '');
    const t = H.waypoint || H.routeTgt; let h = '';
    if (t) {
      const tx = t.obj ? t.obj.x : t.x, tz = t.obj ? t.obj.z : t.z, R = H.route, len = R ? polyLen(R) : Math.hypot(tx - me.x, tz - me.z), B = BLIP[t.type] || BLIP.dest;
      const mins = Math.max(1, Math.round(len / 13 / 60));
      h = `<div class="mi-t"><i style="background:${t.color || B.c}">${glyphHTML(t.glyph ?? B.g)}</i>${t === H.waypoint ? 'Waypoint' : (t.name || 'Objective')}</div><div class="mi-d"><b>${fmtDist(len)}</b> by road · about ${mins} min driving</div><div class="mi-s">${M.streetAt(tx, tz) || ''}${M.districtAt(tx, tz) ? ' · ' + M.districtAt(tx, tz).name : ''}</div>`;
    }
    if (h !== this._tgtH) { this._tgtH = h; this.dom.tgt.innerHTML = h; this.dom.tgt.classList.toggle('on', !!h); }
    // counts per category
    const cnt = {}; for (const c of CATS) cnt[c.id] = 0;
    for (const o of this._blips) cnt[o.cat] = (cnt[o.cat] || 0) + 1;
    for (const b of this.dom.filters.children) { const n = cnt[b.dataset.c] || 0, em = b.querySelector('em'); if (em.textContent !== String(n)) em.textContent = n; }
  }
  _legend() {
    if (this._legendDone) return; this._legendDone = true;
    ensureTypes(); const lg = this.dom.legend, groups = {};
    for (const k of ['mission', 'dest', 'way', 'target', 'side', 'race', 'phone', 'taxi', 'safe', 'hospital', 'police', 'garage', 'air', 'biz', 'gun', 'clothes', 'store', 'food', 'car', 'spray', 'club']) { const c = catOf(k); (groups[c] = groups[c] || []).push(k); }
    for (const c of CATS) { const ks = groups[c.id]; if (!ks) continue; el('div', 'lg-h', c.n, lg); for (const k of ks) { const B = BLIP[k]; el('div', '', `<i style="background:${B.c}">${glyphHTML(B.g)}</i>${['mission', 'dest', 'way', 'target'].includes(k) ? B.n : kindOf(k)}`, lg); } }
    el('div', 'lg-h', 'Roads', lg);
    el('div', 'lg-road', `<b style="background:${PAL.road[3]}"></b>Expressway`, lg); el('div', 'lg-road', `<b style="background:${PAL.road[2]}"></b>Avenue`, lg); el('div', 'lg-road', `<b style="background:${PAL.road[1]}"></b>Street`, lg);
  }
  _help() {
    const pad = this.cursor.pad, touch = G.isTouch && G.input.lastDevice === 'touch';
    const h = pad ? GL.fmt('[[LS]] cursor · [[RS]] rotate / tilt · [[LT]][[RT]] zoom · [[A]] waypoint · [[LB]] filters ([[LEFT]][[RIGHT]] pick) · [[Y]] find me · [[RB]] 2D/3D · [[B]] back', 'pad') // glyphs.js; buttons as input.js maps them while the map has the pad
      : touch ? 'Drag to move · pinch to zoom · twist to rotate · two fingers up or down to tilt · tap to set a waypoint'
        : GL.fmt('Drag to move · wheel to zoom · right-drag or [[key:KeyQ]][[key:KeyE]] rotate, [[key:KeyR]][[key:KeyF]] tilt · click to set a waypoint · [[key:KeyV]] 2D/3D · [[key:KeyC]] find me · [[key:Digit1]]–[[key:Digit6]] filters', 'kbm');
    if (h !== this._helpH) { this._helpH = h; this.dom.help.innerHTML = h; }
  }
  _chrome() {
    // scale bar: a round length that is 60 to 150 px long at the centre of the view
    const A = this._area(), cx = (A.x0 + A.x1) / 2, cy = (A.y0 + A.y1) / 2, a = this._G(cx - 50, cy), b = this._G(cx + 50, cy);
    if (a && b) {
      const mpp = Math.hypot(b.x - a.x, b.z - a.z) / 100; let L = 10; for (const s of [10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000]) { if (s / mpp > 150) break; L = s; }
      const px = Math.round(L / mpp), t = L >= 1000 ? L / 1000 + ' km' : L + ' m';
      if (px !== this._spx || t !== this._st) { this._spx = px; this._st = t; this.dom.scaleBar.style.width = px + 'px'; this.dom.scaleT.textContent = t; }
    }
    const deg = (-this.v.yaw * 180 / Math.PI).toFixed(1); if (deg !== this._cdeg) { this._cdeg = deg; this.dom.compass.style.transform = `rotate(${deg}deg)`; }
    this.dom.root.classList.toggle('night', (this.night || 0) > 0.5);
  }
}
void lighten; void mapModel;
