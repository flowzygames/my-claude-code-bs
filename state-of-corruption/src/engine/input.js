// Unified input: keyboard + mouse (pointer lock with graceful fallback), touch controls and gamepad.
// Keyboard and mouse are the primary scheme (laptops included: arrow keys turn and tilt the camera on foot, aim can be
// a toggle for trackpads); gamepad mirrors a modern console layout; touch adapts its buttons to the situation.
import { G } from '../g.js';
import { clamp, el } from '../util.js';

const KEYMAP = {
  forward: ['KeyW'], back: ['KeyS'], left: ['KeyA'], right: ['KeyD'], turnL: ['ArrowLeft'], turnR: ['ArrowRight'],
  sprint: ['ShiftLeft', 'ShiftRight'], jump: ['Space'], handbrake: ['Space'], action: ['KeyF', 'KeyE', 'Enter'],
  fire: ['ControlLeft', 'KeyK'], aim: ['KeyX'], reload: ['KeyR'], next: [], horn: ['KeyH'], radio: ['KeyT'],
  cover: ['KeyQ'], wheel: ['Tab'], dodge: ['KeyZ', 'AltLeft'], phone: ['KeyN'],
  lookBack: ['KeyC'], camera: ['KeyV'], map: ['KeyM'], pause: ['Escape', 'KeyP'], sub: ['KeyG'], skip: ['Backspace'], lights: ['KeyL'],
  w1: ['Digit1'], w2: ['Digit2'], w3: ['Digit3'], w4: ['Digit4'], w5: ['Digit5'], w6: ['Digit6'], w7: ['Digit7'], w8: ['Digit8'],
};
const NO_DEFAULT = new Set(['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab', 'Backspace', 'AltLeft']);

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set(); this.hitKeys = new Set();
    this.mdx = 0; this.mdy = 0; this.mouseDown = [false, false, false]; this.mouseHit = [false, false, false]; this.wheel = 0;
    this.locked = false; this.lockFailed = false; this.mouseX = 0.5; this.mouseY = 0.5; this.mouseInside = false;
    this.t = { jx: 0, jy: 0, lookId: -1, joyId: -1, lx: 0, ly: 0, btn: {}, hit: {}, sprint: false, wheelHeld: false, wheelId: -1 };
    this.pad = { mx: 0, my: 0, lx: 0, ly: 0, btn: {}, prev: {}, hit: {} };
    this.enabled = true; this.uiMode = false; this.lastDevice = G.isTouch ? 'touch' : 'kbm';
    this.anyHit = false; this.aimLatch = false; this.aimToggle = false; this._lastRmb = 0;
    // settings this module owns (loaded saves keep their values)
    const S = G.settings; S.aimAssist ??= 'auto'; S.aimSens ??= 0.8; S.aimToggle ??= false; S.padSens ??= 1; S.touchSens ??= 1; S.fov ??= 60;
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
      if (this.uiMode) return;
      this.mdx += e.movementX || 0; this.mdy += e.movementY || 0;
      this.mouseX = e.clientX / window.innerWidth; this.mouseY = e.clientY / window.innerHeight; this.mouseInside = true;
    });
    document.addEventListener('mouseleave', () => { this.mouseInside = false; });
    c.addEventListener('wheel', (e) => { this.wheel += Math.sign(e.deltaY); e.preventDefault(); }, { passive: false });
    document.addEventListener('pointerlockchange', () => { const was = this.locked; this.locked = document.pointerLockElement === c; if (this.locked) this.lockFailed = false; if (was && !this.locked && !this.uiMode && G.mode === 'play' && G.menus && !G.menus.open) G.menus.pause(); });
    document.addEventListener('pointerlockerror', () => { this.lockFailed = true; this.locked = false; });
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

  _pollPad() {
    const P = this.pad; P.hit = {};
    let pads = [];
    if (!this.padBlocked) { try { pads = navigator.getGamepads ? navigator.getGamepads() : []; } catch (e) { this.padBlocked = true; } } // refused in some embedded frames
    let gp = null; for (const p of pads) if (p && p.connected && p.mapping === 'standard') { gp = p; break; }
    if (!gp) { P.mx = P.my = P.lx = P.ly = 0; P.btn = {}; return; }
    // radial dead zone with a response curve: fine control near the centre, full speed at the rim
    const stick = (x, y, dzn, curve) => { const m = Math.hypot(x, y); if (m < dzn) return [0, 0]; const k = Math.pow(Math.min(1, (m - dzn) / (1 - dzn)), curve) / m; return [x * k, y * k]; };
    const [mx, my] = stick(gp.axes[0], gp.axes[1], 0.16, 1.0), [lx, ly] = stick(gp.axes[2], gp.axes[3], 0.14, 1.7);
    P.mx = mx; P.my = -my; P.lx = lx; P.ly = ly;
    const b = (i) => gp.buttons[i] && (gp.buttons[i].pressed || gp.buttons[i].value > 0.4);
    const now = { jump: b(0), handbrake: b(0), reload: b(1), skip: b(1), dodge: false, action: b(3), next: b(2), sprint: b(10), wheel: b(4), fire: b(7), gasV: gp.buttons[7] ? gp.buttons[7].value : 0, brakeV: gp.buttons[6] ? gp.buttons[6].value : 0, aim: b(6), cover: b(5), horn: b(11), radio: b(14) || b(15), pause: b(9), map: b(8), lookBack: b(5), sub: b(13), camera: b(12) };
    for (const k in now) { if (now[k] && !P.prev[k] && k !== 'gasV' && k !== 'brakeV') { P.hit[k] = true; this.anyHit = true; this.lastDevice = 'pad'; } }
    P.prev = now; P.btn = now;
    if (Math.abs(P.mx) + Math.abs(P.my) + Math.abs(P.lx) + Math.abs(P.ly) > 0.5) this.lastDevice = 'pad';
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
      const ps = G.settings.padSens || 1; dx += this.pad.lx * 1000 * dt * ps; dy += this.pad.ly * 640 * dt * ps;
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
  beginFrame(dt) { this._pollPad(); this._touchFrame(); void dt; }
  endFrame() { this.hitKeys.clear(); this.mouseHit[0] = this.mouseHit[1] = this.mouseHit[2] = false; this.t.hit = {}; this.anyHit = false; }
}
