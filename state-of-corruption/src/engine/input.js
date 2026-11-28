// Unified input: keyboard + mouse (pointer lock with graceful fallback), touch controls and gamepad.
import { G } from '../g.js';
import { clamp, el } from '../util.js';

const KEYMAP = {
  forward: ['KeyW', 'ArrowUp'], back: ['KeyS', 'ArrowDown'], left: ['KeyA'], right: ['KeyD'], turnL: ['ArrowLeft'], turnR: ['ArrowRight'],
  sprint: ['ShiftLeft', 'ShiftRight'], jump: ['Space'], handbrake: ['Space'], action: ['KeyF', 'KeyE', 'Enter'],
  fire: ['ControlLeft', 'KeyK'], aim: ['KeyX'], reload: ['KeyR'], next: ['KeyQ'], horn: ['KeyH'], radio: ['KeyT'],
  lookBack: ['KeyC'], camera: ['KeyV'], map: ['KeyM'], pause: ['Escape', 'KeyP'], sub: ['KeyG'], skip: ['Backspace'], lights: ['KeyL'],
  w1: ['Digit1'], w2: ['Digit2'], w3: ['Digit3'], w4: ['Digit4'], w5: ['Digit5'], w6: ['Digit6'], w7: ['Digit7'], w8: ['Digit8'],
};

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set(); this.hitKeys = new Set();
    this.mdx = 0; this.mdy = 0; this.mouseDown = [false, false, false]; this.mouseHit = [false, false, false]; this.wheel = 0;
    this.locked = false; this.lockFailed = false; this.mouseX = 0.5; this.mouseY = 0.5; this.mouseInside = false;
    this.t = { jx: 0, jy: 0, lookId: -1, joyId: -1, lx: 0, ly: 0, btn: {}, hit: {}, sprint: false };
    this.pad = { mx: 0, my: 0, lx: 0, ly: 0, btn: {}, prev: {}, hit: {} };
    this.enabled = true; this.uiMode = false; this.lastDevice = G.isTouch ? 'touch' : 'kbm';
    this.anyHit = false;
    this._bind();
    if (G.isTouch) this._buildTouch();
  }
  _bind() {
    const c = this.canvas;
    window.addEventListener('keydown', (e) => {
      if (e.repeat) { if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault(); return; }
      this.keys.add(e.code); this.hitKeys.add(e.code); this.anyHit = true; this.lastDevice = 'kbm';
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab', 'Backspace'].includes(e.code) && !(e.target && /INPUT|TEXTAREA/.test(e.target.tagName))) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => { this.keys.clear(); this.mouseDown = [false, false, false]; });
    c.addEventListener('mousedown', (e) => {
      this.lastDevice = 'kbm'; this.anyHit = true;
      if (!this.uiMode && !this.locked && !this.lockFailed) this.requestLock();
      this.mouseDown[e.button] = true; this.mouseHit[e.button] = true; e.preventDefault();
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
    document.addEventListener('pointerlockchange', () => { const was = this.locked; this.locked = document.pointerLockElement === c; if (was && !this.locked && !this.uiMode && G.mode === 'play' && G.menus && !G.menus.open) G.menus.pause(); });
    document.addEventListener('pointerlockerror', () => { this.lockFailed = true; this.locked = false; });
  }
  requestLock() {
    if (G.isTouch && this.lastDevice === 'touch') return;
    try {
      const p = this.canvas.requestPointerLock && this.canvas.requestPointerLock();
      if (p && p.catch) p.catch(() => { this.lockFailed = true; });
    } catch (e) { this.lockFailed = true; }
  }
  exitLock() { try { if (document.pointerLockElement) document.exitPointerLock(); } catch (e) { /* ignore */ } }
  setUiMode(on) { this.uiMode = on; if (on) this.exitLock(); this.mdx = this.mdy = 0; if (this.touchRoot) this.touchRoot.style.display = on ? 'none' : ''; }

  // ---------------------------------------------------------------- touch
  _buildTouch() {
    const root = this.touchRoot = el('div', 'touch', '', document.getElementById('ui'));
    this.joyBase = el('div', 'joy-base', '<div class="joy-knob"></div>', root);
    this.joyKnob = this.joyBase.firstChild;
    const mk = (id, label, cls = '') => { const b = el('div', 'tbtn ' + cls + ' tb-' + id, label, root); b.dataset.b = id; return b; };
    this.tb = {
      fire: mk('fire', '●', 'lg red'), jump: mk('jump', 'JUMP'), sprint: mk('sprint', 'RUN'), action: mk('action', 'ENTER', 'wide'),
      next: mk('next', 'WPN'), gas: mk('gas', 'GAS', 'lg green'), brake: mk('brake', 'BRAKE', 'lg'), handbrake: mk('handbrake', 'DRIFT'),
      horn: mk('horn', 'HORN'), radio: mk('radio', 'RADIO'), pause: mk('pause', 'II', 'small'), map: mk('map', 'MAP', 'small'), sub: mk('sub', 'JOB', 'small'), lookBack: mk('lookBack', 'REAR', 'small'),
    };
    const T = this.t;
    const press = (b, down) => {
      const id = b.dataset.b;
      if (down) { if (!T.btn[id]) T.hit[id] = true; T.btn[id] = true; b.classList.add('on'); this.anyHit = true; }
      else { T.btn[id] = false; b.classList.remove('on'); }
    };
    root.addEventListener('touchstart', (e) => {
      this.lastDevice = 'touch'; e.preventDefault();
      for (const t of e.changedTouches) {
        const b = t.target.closest && t.target.closest('.tbtn');
        if (b) { b._tid = t.identifier; press(b, true); continue; }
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
        } else if (t.identifier === T.lookId) { const dx = t.clientX - T.px, dy = t.clientY - T.py; T.lx += dx; T.ly += dy; T.moved += Math.abs(dx) + Math.abs(dy); T.px = t.clientX; T.py = t.clientY; }
      }
    }, { passive: false });
    const end = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === T.joyId) { T.joyId = -1; T.jx = T.jy = 0; this.joyKnob.style.transform = ''; this.joyBase.classList.remove('on'); }
        else if (t.identifier === T.lookId) { T.lookId = -1; }
        for (const k in this.tb) { const b = this.tb[k]; if (b._tid === t.identifier) { b._tid = null; press(b, false); } }
      }
    };
    root.addEventListener('touchend', end); root.addEventListener('touchcancel', end);
  }
  // show the right cluster of touch buttons for the situation
  setTouchContext(ctx, opts = {}) {
    if (!this.touchRoot) return;
    if (this._tctx === ctx + (opts.action || '') + (opts.sub ? 's' : '')) return;
    this._tctx = ctx + (opts.action || '') + (opts.sub ? 's' : '');
    const show = (ids) => { for (const k in this.tb) this.tb[k].style.display = ids.includes(k) ? '' : 'none'; };
    if (ctx === 'foot') show(['fire', 'jump', 'sprint', 'next', 'pause', 'map'].concat(opts.action ? ['action'] : []));
    else if (ctx === 'car') show(['gas', 'brake', 'handbrake', 'action', 'horn', 'radio', 'pause', 'map', 'fire', 'lookBack'].concat(opts.sub ? ['sub'] : []));
    else show(['pause']);
    if (opts.action) this.tb.action.textContent = opts.action;
    this.tb.fire.classList.toggle('carfire', ctx === 'car');
  }

  _pollPad() {
    const P = this.pad; P.hit = {};
    let pads = [];
    if (!this.padBlocked) { try { pads = navigator.getGamepads ? navigator.getGamepads() : []; } catch (e) { this.padBlocked = true; } } // refused in some embedded frames
    let gp = null; for (const p of pads) if (p && p.connected && p.mapping === 'standard') { gp = p; break; }
    if (!gp) { P.mx = P.my = P.lx = P.ly = 0; P.btn = {}; return; }
    const dz = (v) => Math.abs(v) < 0.16 ? 0 : (v - Math.sign(v) * 0.16) / 0.84;
    P.mx = dz(gp.axes[0]); P.my = -dz(gp.axes[1]); P.lx = dz(gp.axes[2]); P.ly = dz(gp.axes[3]);
    const b = (i) => gp.buttons[i] && (gp.buttons[i].pressed || gp.buttons[i].value > 0.4);
    const now = { jump: b(0), handbrake: b(0), reload: b(1), skip: b(1), action: b(3), next: b(2), sprint: b(10) || b(4), fire: b(7), gasV: gp.buttons[7] ? gp.buttons[7].value : 0, brakeV: gp.buttons[6] ? gp.buttons[6].value : 0, aim: b(6), horn: b(11), radio: b(14) || b(15), pause: b(9), map: b(8), lookBack: b(5), sub: b(13), camera: b(12) };
    for (const k in now) { if (now[k] && !P.prev[k] && k !== 'gasV' && k !== 'brakeV') { P.hit[k] = true; this.anyHit = true; this.lastDevice = 'pad'; } }
    P.prev = now; P.btn = now;
    if (Math.abs(P.mx) + Math.abs(P.my) + Math.abs(P.lx) + Math.abs(P.ly) > 0.5) this.lastDevice = 'pad';
  }

  // ---------------------------------------------------------------- queries
  down(a) {
    if (!this.enabled) return false;
    const m = KEYMAP[a]; if (m) for (let i = 0; i < m.length; i++) if (this.keys.has(m[i])) return true;
    if (a === 'fire' && this.mouseDown[0] && !this.uiMode) return true;
    if (a === 'aim' && this.mouseDown[2]) return true;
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
  // vehicle controls
  steerAxis() {
    if (!this.enabled) return 0;
    let s = 0; if (this.down('left') || this.keys.has('ArrowLeft')) s -= 1; if (this.down('right') || this.keys.has('ArrowRight')) s += 1;
    s += this.t.jx * 1.15 + this.pad.mx;
    return clamp(s, -1, 1);
  }
  throttleAxis() {
    if (!this.enabled) return 0;
    let t = 0; if (this.down('forward')) t += 1; if (this.down('back')) t -= 1;
    if (this.t.btn.gas) t += 1; if (this.t.btn.brake) t -= 1;
    t += (this.pad.btn.gasV || 0) - (this.pad.btn.brakeV || 0);
    return clamp(t, -1, 1);
  }
  // camera look delta (pixels-ish), consumed each frame
  look(out, dt) {
    let dx = 0, dy = 0;
    if (this.enabled && !this.uiMode) {
      dx += this.mdx; dy += this.mdy;
      dx += this.t.lx * 2.2; dy += this.t.ly * 2.2;
      dx += this.pad.lx * 900 * dt; dy += this.pad.ly * 600 * dt;
      if (this.keys.has('ArrowLeft') && !this.arrowsSteer) dx -= 700 * dt; if (this.keys.has('ArrowRight') && !this.arrowsSteer) dx += 700 * dt;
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
  beginFrame(dt) { this._pollPad(); void dt; }
  endFrame() { this.hitKeys.clear(); this.mouseHit[0] = this.mouseHit[1] = this.mouseHit[2] = false; this.t.hit = {}; this.anyHit = false; }
}
