// Unified input: keyboard + mouse (pointer lock with graceful fallback), touch controls and gamepad.
// Keyboard and mouse are the primary scheme (laptops included: arrow keys turn and tilt the camera on foot, aim can be
// a toggle for trackpads); touch adapts its buttons to the situation. The gamepad (standard / XInput layout) is a full
// scheme of its own: per-context bindings that can be remapped, a context-sensitive d-pad, per-stick dead zones and
// response curves, trigger thresholds, sprint toggle, tap-or-hold weapon wheel and pad-tuned aim assist. The device
// used last drives the on-screen prompts (glyphs.js) and the focus highlight in menus (padnav.js).
import * as THREE from 'three';
import { G } from '../g.js';
import { clamp, el, wrapAngle } from '../util.js';

const KEYMAP = {
  forward: ['KeyW'], back: ['KeyS'], left: ['KeyA'], right: ['KeyD'], turnL: ['ArrowLeft'], turnR: ['ArrowRight'],
  sprint: ['ShiftLeft', 'ShiftRight'], jump: ['Space'], handbrake: ['Space'], action: ['KeyF', 'KeyE', 'Enter'],
  fire: ['KeyK'], aim: ['KeyX'], reload: ['KeyR'], next: [], horn: ['KeyH'], radio: ['KeyT'],
  cover: ['KeyQ'], wheel: ['Tab'], dodge: ['KeyZ'], phone: ['KeyN'], hail: ['KeyH'],
  lookBack: ['KeyC'], camera: ['KeyV'], map: ['KeyM'], pause: ['Escape', 'KeyP'], sub: ['KeyG'], skip: ['Backspace'], lights: ['KeyL'],
  w1: ['Digit1'], w2: ['Digit2'], w3: ['Digit3'], w4: ['Digit4'], w5: ['Digit5'], w6: ['Digit6'], w7: ['Digit7'], w8: ['Digit8'],
};
export { KEYMAP };
// ---- gamepad layout (standard mapping button indices)
export const PAD_BTN = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, BACK: 8, START: 9, L3: 10, R3: 11, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 };
export const PAD_BINDABLE = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'L3', 'R3'];
// remappable actions per context. The d-pad, Start (pause) and Back (map) are fixed; see dpadMap().
export const PAD_DEFAULTS = {
  foot: { jump: 'A', dodge: 'B', reload: 'X', action: 'Y', wheel: 'LB', cover: 'RB', aim: 'LT', fire: 'RT', sprint: 'L3', lookBack: 'R3' },
  car: { handbrake: 'A', horn: 'B', camera: 'X', action: 'Y', fire: 'RB', brake: 'LT', gas: 'RT', sprint: 'L3', lookBack: 'R3' },
};
export const PAD_LABELS = {
  foot: { jump: 'Jump · vault · roll while aiming', dodge: 'Dodge roll', reload: 'Reload', action: 'Enter a vehicle · interact', wheel: 'Weapon wheel (hold) · next weapon (tap)', cover: 'Take / leave cover', aim: 'Aim', fire: 'Fire · punch', sprint: 'Sprint (click to toggle)', lookBack: 'Look behind · shout in a shop' },
  car: { handbrake: 'Handbrake', horn: 'Horn · siren', camera: 'Camera view', action: 'Exit the vehicle', fire: 'Drive-by', brake: 'Brake · reverse', gas: 'Gas', sprint: 'Wheelie (bike)', lookBack: 'Look behind' },
};
// d-pad and stick-click actions, as the HUD legend names them
export const PAD_ACT_NAMES = { phone: 'Phone', radio: 'Radio', radioPrev: 'Radio', sub: 'Side job', camera: 'Camera', mask: 'Mask', jam: 'Jam', scout: 'Scout', shout: 'Shout', hail: 'Hail cab' };
// stick response: exponent on the deflection past the dead zone (1 = linear)
export const PAD_CURVES = { linear: 1, smooth: 1.7, precise: 2.4, fast: 0.72 };
const NBTN = 17;
const NO_DEFAULT = new Set(['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab', 'Backspace', 'AltLeft']);

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set(); this.hitKeys = new Set();
    this.mdx = 0; this.mdy = 0; this.mouseDown = [false, false, false]; this.mouseHit = [false, false, false]; this.wheel = 0;
    this.locked = false; this.lockFailed = false; this.mouseX = 0.5; this.mouseY = 0.5; this.mouseInside = false;
    this.t = { jx: 0, jy: 0, lookId: -1, joyId: -1, lx: 0, ly: 0, btn: {}, hit: {}, sprint: false, wheelHeld: false, wheelId: -1 };
    this.pad = { mx: 0, my: 0, lx: 0, ly: 0, btn: {}, prev: {}, hit: {} };
    // raw controller state (menus read this; it is kept while a menu has the pad): buttons, analog values, axes
    this.raw = { down: new Array(NBTN).fill(false), prev: new Array(NBTN).fill(false), val: new Array(NBTN).fill(0), held: new Array(NBTN).fill(0), axes: [0, 0, 0, 0] };
    this.gp = null; this.padId = ''; this.padSeen = false; this.padEvent = false; this.padBlocked = false; this.padPolicyDenied = false; this.padCtx = 'foot'; this.aimFriction = 1; this._mapV = 0; this._maps = {};
    this.keymap = KEYMAP;
    this.enabled = true; this.uiMode = false; this.lastDevice = G.isTouch ? 'touch' : 'kbm';
    this.anyHit = false; this.aimLatch = false; this.aimToggle = false; this._lastRmb = 0;
    // settings this module owns (loaded saves keep their values)
    const S = G.settings; S.aimAssist ??= 'auto'; S.aimSens ??= 0.8; S.aimToggle ??= /\bCrOS\b/.test(navigator.userAgent || ''); /* a Chromebook's trackpad cannot hold a right-click: a two-finger tap toggles the aim there */ S.padSens ??= 1; S.touchSens ??= 1; S.fov ??= 60;
    S.padSensY ??= 1; S.padInvertY ??= false; S.padDzL ??= 0.15; S.padDzR ??= 0.12; S.padCurveL ??= 'linear'; S.padCurveR ??= 'smooth'; S.padTrig ??= 0.3; S.padGlyphs ??= 'auto'; S.rumble ??= 1; S.padMap ??= {};
    // embedded pages: a cross-origin frame may not be allowed to read controllers (see padnav's notice)
    try { this.embedded = window.self !== window.top; } catch (e) { this.embedded = true; }
    try { const pol = document.permissionsPolicy || document.featurePolicy; if (pol && pol.allowsFeature && !pol.allowsFeature('gamepad')) this.padPolicyDenied = true; } catch (e) { /* ignore */ }
    window.addEventListener('gamepadconnected', () => { this.padEvent = true; });
    this._bind();
    if (G.isTouch) this._buildTouch();
  }
  _bind() {
    const c = this.canvas;
    window.addEventListener('keydown', (e) => {
      if (e.repeat) { if (NO_DEFAULT.has(e.code)) e.preventDefault(); return; }
      this.keys.add(e.code); this.hitKeys.add(e.code); this.anyHit = true; this.lastDevice = 'kbm';
      if ((NO_DEFAULT.has(e.code)) && !(e.target && /INPUT|TEXTAREA/.test(e.target.tagName))) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => { this.keys.delete(e.code); if (e.code === 'AltLeft') e.preventDefault(); });
    window.addEventListener('blur', () => { this.keys.clear(); this.mouseDown = [false, false, false]; this.aimLatch = false; });
    c.addEventListener('mousedown', (e) => {
      this.lastDevice = 'kbm'; this.anyHit = true;
      if (!this.uiMode && !this.locked && !this.lockFailed) this.requestLock();
      this.mouseDown[e.button] = true; this.mouseHit[e.button] = true; e.preventDefault();
      if (e.button === 2 && G.settings.aimToggle) this.aimLatch = !this.aimLatch;
    });
    window.addEventListener('mouseup', (e) => { this.mouseDown[e.button] = false; });
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('mousemove', (e) => {
      // a real mouse movement (not a twitch of a handheld's touchpad) hands the prompts back to keyboard and mouse
      if (this.lastDevice === 'pad') { const t = performance.now(); if (t - (this._mvT || 0) > 400) { this._mvT = t; this._mvA = 0; } this._mvA += Math.abs(e.movementX || 0) + Math.abs(e.movementY || 0); if (this._mvA > 90) this.lastDevice = 'kbm'; }
      if (this.uiMode) return;
      this.mdx += e.movementX || 0; this.mdy += e.movementY || 0;
      this.mouseX = e.clientX / window.innerWidth; this.mouseY = e.clientY / window.innerHeight; this.mouseInside = true;
    });
    document.addEventListener('mouseleave', () => { this.mouseInside = false; });
    // One notch of a mouse wheel is one step. A trackpad's two-finger scroll is a stream of small moves: they have to add
    // up to a notch, and steps come at most five a second, or a brush of the pad spins through every weapon.
    c.addEventListener('wheel', (e) => {
      const dy = e.deltaMode === 1 ? e.deltaY * 40 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY, now = performance.now();
      if (now - (this._whT || 0) > 400) this._whAcc = 0;
      this._whT = now; this._whAcc = (this._whAcc || 0) + dy;
      if (Math.abs(this._whAcc) >= 90 && now - (this._whStep || 0) > 180) { this.wheel += Math.sign(this._whAcc); this._whAcc = 0; this._whStep = now; }
      this.lastDevice = 'kbm'; e.preventDefault();
    }, { passive: false });
    window.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse' && this.lastDevice === 'pad') this.lastDevice = 'kbm'; }, true);
    document.addEventListener('pointerlockchange', () => { const was = this.locked; this.locked = document.pointerLockElement === c; if (this.locked) this.lockFailed = false; if (was && !this.locked && !this.uiMode && G.mode === 'play' && G.menus && !G.menus.open) G.menus.pause(); });
    document.addEventListener('pointerlockerror', () => { this.lockFailed = true; this.locked = false; });
  }
  // the device used last: switches prompts, glyphs and the menu focus highlight the moment it changes
  get lastDevice() { return this._dev; }
  set lastDevice(v) {
    if (v === this._dev) return; this._dev = v;
    try { const de = document.documentElement; de.classList.remove('dev-kbm', 'dev-pad', 'dev-touch'); de.classList.add('dev-' + v); window.dispatchEvent(new CustomEvent('soc-device', { detail: v })); } catch (e) { /* ignore */ }
  }
  requestLock() {
    if (G.isTouch && this.lastDevice === 'touch') return;
    try {
      // unadjustedMovement: raw mouse counts, no OS acceleration (where the browser supports it)
      let p = null;
      try { p = this.canvas.requestPointerLock && this.canvas.requestPointerLock({ unadjustedMovement: true }); } catch (e) { p = null; }
      if (p && p.catch) p.catch(() => { try { const q = this.canvas.requestPointerLock(); if (q && q.catch) q.catch(() => { this.lockFailed = true; }); } catch (e2) { this.lockFailed = true; } });
      else if (!p && !document.pointerLockElement) { /* older API: result arrives as an event */ }
    } catch (e) { this.lockFailed = true; }
  }
  exitLock() { try { if (document.pointerLockElement) document.exitPointerLock(); } catch (e) { /* ignore */ } }
  setUiMode(on) { this.uiMode = on; if (on) { this.exitLock(); this.aimLatch = false; this.aimToggle = false; } this.mdx = this.mdy = 0; if (this.touchRoot) this.touchRoot.style.display = on ? 'none' : ''; }
  // does the game want the player to click to capture the mouse?
  needsCapture() { return !G.isTouch && this.lastDevice === 'kbm' && !this.locked && !this.lockFailed && !this.uiMode; }

  // ---------------------------------------------------------------- touch
  _buildTouch() {
    const root = this.touchRoot = el('div', 'touch', '', document.getElementById('ui'));
    this.joyBase = el('div', 'joy-base', '<div class="joy-knob"></div>', root);
    this.joyKnob = this.joyBase.firstChild;
    const mk = (id, label, cls = '') => { const b = el('div', 'tbtn ' + cls + ' tb-' + id, label, root); b.dataset.b = id; return b; };
    this.tb = {
      fire: mk('fire', '<i class="ti-fire"></i>', 'lg red'), aim: mk('aim', 'AIM', 'aimb'), jump: mk('jump', 'JUMP'), sprint: mk('sprint', 'RUN'), cover: mk('cover', 'COVER'),
      action: mk('action', 'ENTER', 'wide'), next: mk('next', 'WPN'), gas: mk('gas', 'GAS', 'lg green'), brake: mk('brake', 'BRAKE', 'lg'), handbrake: mk('handbrake', 'DRIFT'),
      horn: mk('horn', 'HORN'), radio: mk('radio', 'RADIO'), camera: mk('camera', 'CAM', 'small'), pause: mk('pause', 'II', 'small'), map: mk('map', 'MAP', 'small'), phone: mk('phone', '☎', 'small'), sub: mk('sub', 'JOB', 'small'), lookBack: mk('lookBack', 'REAR', 'small'),
    };
    const T = this.t;
    const press = (b, down) => {
      const id = b.dataset.b;
      if (id === 'aim') { if (down) { this.aimToggle = !this.aimToggle; b.classList.toggle('on', this.aimToggle); this.anyHit = true; } return; }
      if (id === 'next') { // tap: next weapon; hold: weapon wheel
        if (down) { T.wpnT = performance.now(); T.btn.next = true; b.classList.add('on'); this.anyHit = true; }
        else { T.btn.next = false; b.classList.remove('on'); if (!T.wheelHeld && performance.now() - T.wpnT < 300) T.hit.next = true; T.wheelHeld = false; }
        return;
      }
      if (down) { if (!T.btn[id]) T.hit[id] = true; T.btn[id] = true; b.classList.add('on'); this.anyHit = true; }
      else { T.btn[id] = false; b.classList.remove('on'); }
    };
    root.addEventListener('touchstart', (e) => {
      this.lastDevice = 'touch'; e.preventDefault();
      for (const t of e.changedTouches) {
        const b = t.target.closest && t.target.closest('.tbtn');
        if (b) { b._tid = t.identifier; press(b, true); if (b.dataset.b === 'next') T.wheelId = t.identifier; continue; }
        if (t.clientX < window.innerWidth * 0.42 && t.clientY > window.innerHeight * 0.3 && T.joyId < 0) {
          T.joyId = t.identifier; T.ox = t.clientX; T.oy = t.clientY;
          this.joyBase.style.left = (t.clientX - 60) + 'px'; this.joyBase.style.top = (t.clientY - 60) + 'px'; this.joyBase.classList.add('on');
        } else if (T.lookId < 0) { T.lookId = t.identifier; T.px = t.clientX; T.py = t.clientY; T.tapT = performance.now(); T.moved = 0; }
      }
    }, { passive: false });
    root.addEventListener('touchmove', (e) => {
      e.preventDefault();
      for (const t of e.changedTouches) {
        if (t.identifier === T.joyId) {
          let dx = (t.clientX - T.ox) / 55, dy = (t.clientY - T.oy) / 55; const m = Math.hypot(dx, dy); if (m > 1) { dx /= m; dy /= m; }
          T.jx = dx; T.jy = -dy; this.joyKnob.style.transform = `translate(${dx * 42}px,${dy * 42}px)`;
        } else if (t.identifier === T.lookId) {
          const dx = t.clientX - T.px, dy = t.clientY - T.py, sp = Math.hypot(dx, dy), acc = 1 + clamp((sp - 6) / 40, 0, 0.7); // flicks travel further
          T.lx += dx * acc; T.ly += dy * acc; T.moved += Math.abs(dx) + Math.abs(dy); T.px = t.clientX; T.py = t.clientY;
        } else if (t.identifier === T.wheelId && T.wheelHeld && G.combat && G.combat.wheelOpen) {
          // drag from the WPN button toward a weapon on the wheel (centred on screen)
          const cx = window.innerWidth / 2, cy = window.innerHeight / 2, ax = t.clientX - cx, ay = t.clientY - cy;
          if (Math.hypot(ax, ay) > 40) { const a = Math.atan2(ax, -ay); G.combat.wheelPoint(((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8); }
        }
      }
    }, { passive: false });
    const end = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === T.joyId) { T.joyId = -1; T.jx = T.jy = 0; this.joyKnob.style.transform = ''; this.joyBase.classList.remove('on'); }
        else if (t.identifier === T.lookId) { T.lookId = -1; }
        if (t.identifier === T.wheelId) T.wheelId = -1;
        for (const k in this.tb) { const b = this.tb[k]; if (b._tid === t.identifier) { b._tid = null; press(b, false); } }
      }
    };
    root.addEventListener('touchend', end); root.addEventListener('touchcancel', end);
  }
  // per frame: long-press on WPN opens the wheel
  _touchFrame() {
    const T = this.t; if (!this.touchRoot) return;
    if (T.btn.next && !T.wheelHeld && performance.now() - T.wpnT > 300) T.wheelHeld = true;
  }
  // show the right cluster of touch buttons for the situation
  setTouchContext(ctx, opts = {}) {
    if (!this.touchRoot) return;
    const key = ctx + (opts.action || '') + (opts.sub ? 's' : '') + (opts.cover ? 'c' : '') + (opts.aim ? 'a' : '') + (opts.armed ? 'g' : '');
    if (this._tctx === key) return;
    this._tctx = key;
    this.touchRoot.className = 'touch ctx-' + ctx + (opts.aim ? ' aiming' : '') + (opts.cover ? ' incover' : '');
    const show = (ids) => { for (const k in this.tb) this.tb[k].style.display = ids.includes(k) ? '' : 'none'; };
    if (ctx === 'foot') show(['fire', 'jump', 'next', 'pause', 'map', 'phone', 'cover'].concat(opts.armed ? ['aim'] : [], opts.cover || opts.aim ? [] : ['sprint'], opts.action ? ['action'] : []));
    else if (ctx === 'car') show(['gas', 'brake', 'handbrake', 'action', 'horn', 'radio', 'pause', 'map', 'phone', 'fire', 'lookBack', 'camera'].concat(opts.sub ? ['sub'] : []));
    else if (ctx === 'wheel') show(['next']);
    else show(['pause']);
    if (opts.action) this.tb.action.textContent = opts.action;
    this.tb.jump.textContent = opts.aim ? 'ROLL' : 'JUMP';
    this.tb.cover.textContent = opts.cover ? 'LEAVE' : 'COVER';
    this.tb.cover.classList.toggle('on', !!opts.cover);
    this.tb.aim.classList.toggle('on', this.aimToggle);
    this.tb.fire.classList.toggle('carfire', ctx === 'car');
    if (!opts.armed && this.aimToggle) this.aimToggle = false;
  }

  // ---------------------------------------------------------------- gamepad
  _findPad() {
    let pads = [];
    if (!this.padBlocked) { try { pads = navigator.getGamepads ? navigator.getGamepads() : []; } catch (e) { this.padBlocked = true; } } // refused in some embedded frames
    let gp = null, alt = null;
    for (const p of pads || []) { if (!p || !p.connected) continue; if (p.mapping === 'standard') { gp = p; break; } if (!alt && p.buttons && p.buttons.length >= 12 && p.axes && p.axes.length >= 4) alt = p; }
    return gp || alt; // a pad without the standard mapping is read with the standard indices (shown with generic glyphs)
  }
  // remappable bindings for a context, merged over the defaults
  padMap(ctx = this.padCtx) {
    const c = this._maps[ctx]; if (c && c.v === this._mapV) return c.m;
    const m = Object.assign({}, PAD_DEFAULTS[ctx] || PAD_DEFAULTS.foot, (G.settings.padMap || {})[ctx] || {});
    this._maps[ctx] = { v: this._mapV, m }; return m;
  }
  // what the d-pad does right now: inside a shop it runs the shop's tools; outside it does the defaults
  dpadMap(ctx = this.padCtx) {
    if (ctx === 'car') { const job = G.activities && G.activities.subAvailable && G.activities.subAvailable(); return { UP: 'phone', DOWN: job ? 'sub' : 'camera', LEFT: 'radioPrev', RIGHT: 'radio' }; }
    if (G.shops && G.shops.inside) return { UP: 'phone', LEFT: 'scout', RIGHT: 'mask', DOWN: 'jam' };
    const tk = ctx === 'foot' && G.social && G.social.padOn; // somebody to talk to: the sides are for him (game/social.js)
    return { UP: 'phone', LEFT: tk ? 'provoke' : 'camera', RIGHT: tk ? 'talk' : 'mask', DOWN: G.taxi && G.taxi.padHail && G.taxi.padHail() ? 'hail' : 'jam' }; // down whistles for a cab (game/taxi.js) unless a jammer has a back door to work on
  }
  // the controller button an action is on (for prompts): context bindings, then fixed buttons, then the d-pad
  padButtonFor(action, ctx = null) {
    const fixed = { pause: 'START', map: 'BACK', confirm: 'A', back: 'B', skip: 'B' }; if (fixed[action]) return fixed[action];
    const c = ctx || this.padCtx, m = this.padMap(c);
    if (action === 'next') return m.wheel || null;
    if (action === 'shout') return this.padMap('foot').lookBack || 'R3';
    if (m[action]) return m[action];
    const dp = this.dpadMap(c); for (const k in dp) if (dp[k] === action) return k;
    if (action === 'radio' || action === 'radioPrev' || action === 'sub') { const d2 = this.dpadMap('car'); for (const k in d2) if (d2[k] === action) return k; }
    const o = this.padMap(c === 'car' ? 'foot' : 'car'); return o[action] || null;
  }
  // remap: give `action` the button `btn` in `ctx`; whatever had that button takes this action's old one
  setPadBinding(ctx, action, btn) {
    const S = G.settings, cur = this.padMap(ctx), old = cur[action]; if (!old || old === btn) return;
    const user = Object.assign({}, (S.padMap || {})[ctx] || {});
    for (const a in cur) if (a !== action && cur[a] === btn) user[a] = old;
    user[action] = btn;
    for (const a in user) if (user[a] === PAD_DEFAULTS[ctx][a]) delete user[a]; // keep only what differs from the default
    S.padMap = Object.assign({}, S.padMap, { [ctx]: user }); this._mapV++;
    if (G.save) G.save.saveSettings();
    try { window.dispatchEvent(new CustomEvent('soc-device', { detail: this.lastDevice })); } catch (e) { /* ignore */ }
  }
  resetPadBindings() { G.settings.padMap = {}; this._mapV++; if (G.save) G.save.saveSettings(); try { window.dispatchEvent(new CustomEvent('soc-device', { detail: this.lastDevice })); } catch (e) { /* ignore */ } }
  rawHit(i) { return this.raw.down[i] && !this.raw.prev[i]; }
  _pollPad(dt = 0.016) {
    const P = this.pad, R = this.raw; P.hit = {};
    const gp = this.gp = this._findPad();
    { const t = R.prev; R.prev = R.down; R.down = t; }
    if (!gp) { R.down.fill(false); R.val.fill(0); R.held.fill(0); R.axes[0] = R.axes[1] = R.axes[2] = R.axes[3] = 0; P.mx = P.my = P.lx = P.ly = 0; P.btn = {}; P.prev = {}; return; }
    if (gp.id !== this.padId) { this.padId = gp.id; this.padSeen = true; try { window.dispatchEvent(new CustomEvent('soc-device', { detail: this.lastDevice })); } catch (e) { /* ignore */ } }
    const S = G.settings, trig = S.padTrig ?? 0.3;
    let fresh = false;
    for (let i = 0; i < NBTN; i++) {
      const b = gp.buttons[i], v = b ? (typeof b === 'object' ? +b.value || 0 : +b || 0) : 0, pr = !!(b && b.pressed);
      R.val[i] = v; R.down[i] = i === 6 || i === 7 ? v > trig || (pr && !(v > 0)) : pr || v > 0.5; // triggers: the threshold setting
      R.held[i] = R.down[i] ? R.held[i] + dt : 0;
      if (R.down[i] && !R.prev[i]) fresh = true;
    }
    const ax = gp.axes; for (let i = 0; i < 4; i++) R.axes[i] = +ax[i] || 0;
    // radial dead zone with a response curve per stick: fine control near the centre, full speed at the rim
    const stick = (x, y, dzn, curve) => { const m = Math.hypot(x, y); if (m < dzn) return [0, 0]; const k = Math.pow(Math.min(1, (m - dzn) / Math.max(0.05, 0.97 - dzn)), curve) / m; return [x * k, y * k]; };
    const [mx, my] = stick(R.axes[0], R.axes[1], S.padDzL ?? 0.15, PAD_CURVES[S.padCurveL] || 1), [lx, ly] = stick(R.axes[2], R.axes[3], S.padDzR ?? 0.12, PAD_CURVES[S.padCurveR] || 1.7);
    if (fresh || Math.hypot(mx, my) > 0.5 || Math.hypot(lx, ly) > 0.5) { this.lastDevice = 'pad'; if (fresh) this.anyHit = true; }
    const Pl = G.player, ctx = this.padCtx = Pl && Pl.state === 'vehicle' ? 'car' : 'foot';
    const map = this.padMap(ctx), now = {}, dn = (name) => { const i = PAD_BTN[name]; return i !== undefined && R.down[i]; };
    for (const a in map) now[a] = now[a] || dn(map[a]);
    // analog pedals: the bound trigger's travel (a face button gives all or nothing)
    const an = (name) => { const i = PAD_BTN[name]; if (i === undefined) return 0; return i === 6 || i === 7 ? clamp((R.val[i] - 0.04) / 0.96, 0, 1) : (R.down[i] ? 1 : 0); };
    if (ctx === 'car') { now.gasV = an(map.gas); now.brakeV = an(map.brake); }
    // fixed buttons: Start pauses, Back opens the map, B skips a line, A confirms
    now.pause = R.down[9]; now.map = R.down[8]; now.skip = R.down[1]; now.confirm = R.down[0];
    // the d-pad by context
    const dp = this.dpadMap(ctx); for (const k in dp) if (dp[k]) now[dp[k]] = now[dp[k]] || dn(k);
    if (ctx === 'foot') {
      // in a shop the look-behind click shouts at the clerk instead
      if (G.shops && G.shops.inside) { now.shout = now.lookBack; now.lookBack = false; }
      // sprint: click to toggle, released when the stick comes back to the centre
      const si = PAD_BTN[map.sprint]; if (si !== undefined && R.down[si] && !R.prev[si]) this._sprint = !this._sprint;
      if (Math.hypot(mx, my) < 0.3 || (Pl && (Pl.aiming || Pl.cover))) this._sprint = false;
      now.sprint = !!this._sprint;
      // weapon button: a tap picks the next weapon, a hold opens the wheel
      const wi = PAD_BTN[map.wheel];
      if (wi !== undefined && R.down[wi]) { this._wDown = true; if (G.combat && G.combat.wheelOpen) this._wUsed = true; }
      else if (this._wDown) { this._wDown = false; if (!this._wUsed) now.next = true; this._wUsed = false; }
    } else { this._sprint = false; this._wDown = false; this._wUsed = false; }
    for (const k in now) if (now[k] && !P.prev[k] && k !== 'gasV' && k !== 'brakeV') P.hit[k] = true;
    P.prev = now; now.next = false;
    // the pause map (worldmap.js) reads this state itself: triggers zoom, the d-pad steps its filters, R3 / RB switch view
    if (G.worldmap && G.worldmap.wantsPad && G.worldmap.wantsPad()) { const e = (k) => this.rawHit(k); now.gasV = an('RT'); now.brakeV = an('LT'); if (e(12) || e(14)) P.hit.camera = true; if (e(13) || e(15)) P.hit.sub = true; if (e(11)) P.hit.horn = true; P.btn = now; P.mx = mx; P.my = -my; P.lx = lx; P.ly = ly; return; }
    // a menu, the phone or a dialog has the pad: the game sees nothing (the raw state stays for the menu)
    if (G.padnav && G.padnav.capturing()) { P.btn = {}; P.hit = {}; P.mx = P.my = P.lx = P.ly = 0; return; }
    P.btn = now; P.mx = mx; P.my = -my; P.lx = lx; P.ly = ly;
  }

  // ---------------------------------------------------------------- queries
  down(a) {
    if (!this.enabled) return false;
    const m = KEYMAP[a]; if (m) for (let i = 0; i < m.length; i++) if (this.keys.has(m[i])) return true;
    if (a === 'fire' && this.mouseDown[0] && !this.uiMode) return true;
    if (a === 'aim') { if (G.settings.aimToggle ? this.aimLatch : this.mouseDown[2]) return true; if (this.aimToggle && this.lastDevice === 'touch') return true; }
    if (this.t.btn[a]) return true;
    if (a === 'sprint' && this.t.sprint) return true;
    if (this.pad.btn[a]) return true;
    return false;
  }
  hit(a) {
    if (!this.enabled) return false;
    const m = KEYMAP[a]; if (m) for (let i = 0; i < m.length; i++) if (this.hitKeys.has(m[i])) return true;
    if (a === 'fire' && this.mouseHit[0] && !this.uiMode) return true;
    if (this.t.hit[a]) return true;
    if (this.pad.hit[a]) return true;
    return false;
  }
  // movement vector: x right, y forward
  move(out) {
    let x = 0, y = 0;
    if (this.enabled) {
      if (this.down('forward')) y += 1; if (this.down('back')) y -= 1; if (this.down('right')) x += 1; if (this.down('left')) x -= 1;
      x += this.t.jx + this.pad.mx; y += this.t.jy + this.pad.my;
    }
    const m = Math.hypot(x, y); if (m > 1) { x /= m; y /= m; }
    out.x = x; out.y = y; return out;
  }
  // vehicle controls (arrow keys drive too)
  steerAxis() {
    if (!this.enabled) return 0;
    let s = 0; if (this.down('left') || this.keys.has('ArrowLeft')) s -= 1; if (this.down('right') || this.keys.has('ArrowRight')) s += 1;
    s += this.t.jx * 1.15 + this.pad.mx;
    return clamp(s, -1, 1);
  }
  // did this frame's steering / throttle come from keys or buttons (all or nothing) rather than a stick or a trigger?
  // The car shapes a key press into a ramp; an analog input keeps its travel (vehphys.js)
  steerIsDigital() { return Math.abs(this.t.jx) < 0.04 && Math.abs(this.pad.mx) < 0.04; }
  throttleIsDigital() { return !((this.pad.btn.gasV || 0) > 0.02 || (this.pad.btn.brakeV || 0) > 0.02); }
  throttleAxis() {
    if (!this.enabled) return 0;
    let t = 0; if (this.down('forward') || this.keys.has('ArrowUp')) t += 1; if (this.down('back') || this.keys.has('ArrowDown')) t -= 1;
    if (this.t.btn.gas) t += 1; if (this.t.btn.brake) t -= 1;
    t += (this.pad.btn.gasV || 0) - (this.pad.btn.brakeV || 0);
    return clamp(t, -1, 1);
  }
  // camera look delta (pixels-ish), consumed each frame
  look(out, dt) {
    let dx = 0, dy = 0;
    if (this.enabled && !this.uiMode) {
      dx += this.mdx; dy += this.mdy;
      const ts = G.settings.touchSens || 1; dx += this.t.lx * 2.2 * ts; dy += this.t.ly * 2.2 * ts;
      // pad: look speed per axis, its own invert, aim-assist slow-down near a target, and a turn boost held at the rim
      { const S = G.settings, ps = S.padSens || 1, fr = this.aimFriction ?? 1, lx = this.pad.lx;
        this._turnT = Math.abs(lx) > 0.92 && !(G.player && G.player.aiming) ? (this._turnT || 0) + dt : 0;
        const boost = 1 + clamp((this._turnT - 0.25) / 0.35, 0, 1) * 0.45;
        dx += lx * 1000 * dt * ps * fr * boost; dy += this.pad.ly * 640 * dt * ps * (S.padSensY ?? 1) * fr * (S.padInvertY ? -1 : 1); }
      this.lastFriction = this.aimFriction ?? 1; this.aimFriction = 1; // (lastFriction: what this frame used)
      // keyboard camera for trackpads: arrows turn (and tilt) the view on foot, Shift-free
      if (!this.arrowsSteer) {
        if (this.keys.has('ArrowLeft')) dx -= 760 * dt; if (this.keys.has('ArrowRight')) dx += 760 * dt;
        if (this.keys.has('ArrowUp')) dy -= 420 * dt; if (this.keys.has('ArrowDown')) dy += 420 * dt;
      }
      // without pointer lock the cursor runs out of room: keep turning while it rests against the screen edge
      if (!this.locked && this.lockFailed && this.mouseInside && this.lastDevice === 'kbm' && !G.isTouch) {
        if (this.mouseX < 0.04) dx -= 520 * dt; else if (this.mouseX > 0.96) dx += 520 * dt;
      }
    }
    this.mdx = this.mdy = 0; this.t.lx = this.t.ly = 0;
    out.x = dx; out.y = dy; return out;
  }
  weaponSlot() { for (let i = 1; i <= 8; i++) if (this.hit('w' + i)) return i - 1; return -1; }
  takeWheel() { const w = this.wheel; this.wheel = 0; return w; }
  takeAny() { const a = this.anyHit; this.anyHit = false; return a; }
  beginFrame(dt) { this._pollPad(dt); this._touchFrame(); }
  endFrame() { this.hitKeys.clear(); this.mouseHit[0] = this.mouseHit[1] = this.mouseHit[2] = false; this.t.hit = {}; this.anyHit = false; }
}

// ---------------------------------------------------------------- aim assist, tuned for sticks
// Called by Combat while aiming with a pad, honouring the Aim assist setting (light / strong): a snap toward the
// nearest threat when the gun comes up, slow-down (friction) while the reticle is on or near a target, and a gentle
// pull that only works while the player is steering or something is moving, so it never fights a deliberate flick.
const _ad = new THREE.Vector3();
export function padAimAssist(cb, P, w, fresh, mode) {
  const C = G.cam, cam = G.camera, inp = G.input, strong = mode === 'strong', rdt = Math.min(0.1, G.dt || 0.016);
  C.dir(_ad);
  const t = cb._assistTarget(cam.position.x, cam.position.y, cam.position.z, _ad, Math.min(w.range, 75), fresh ? (strong ? 0.4 : 0.22) : (strong ? 0.17 : 0.1), true);
  if (!t) return null;
  const ty = t.y + (t.vehicle ? 1.0 : (t.aimY || 1.25)), dx = t.x - cam.position.x, dy = ty - cam.position.y, dz = t.z - cam.position.z, hd = Math.hypot(dx, dz);
  const ey = wrapAngle(Math.atan2(dx, dz) - C.yaw), ep = -Math.atan2(dy, hd) - C.pitch, err = Math.hypot(ey, ep);
  if (fresh) { const k = strong ? 0.85 : 0.5; C.yaw += ey * k; C.pitch += ep * k; return t; }
  // slow-down: strongest dead on the target, fading out across a few degrees (wider for a close target)
  const zone = (strong ? 0.12 : 0.08) * clamp(12 / Math.max(4, hd), 0.6, 1.6), near = clamp(1 - err / zone, 0, 1);
  inp.aimFriction = Math.min(inp.aimFriction ?? 1, 1 - near * (strong ? 0.55 : 0.35));
  // gentle magnetism
  const steer = Math.hypot(inp.pad.lx, inp.pad.ly), moving = Math.hypot(P.vx || 0, P.vz || 0) > 0.6 || Math.hypot(t.vx || 0, t.vz || 0) > 0.6;
  if ((steer > 0.05 && steer < 0.9) || moving) { const k = 1 - Math.exp(-(strong ? 1.8 : 0.8) * rdt); C.yaw += ey * k; C.pitch += ep * k; }
  return t;
}
