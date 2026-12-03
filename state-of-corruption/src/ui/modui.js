// The mod shop's screen: a panel of categories and parts on the left, the car on its lift filling the rest of the screen.
// It only draws and reads input; the shop (game/modshop.js) owns the menus, prices and the live preview.
// Keyboard: up/down (W/S) choose, Enter/Space buy or open, Esc/Backspace back, left/right (A/D) or drag to turn the
// camera (left/right move through colour grids), mouse wheel or +/- to zoom, Q/E previous/next part list.
// Gamepad: d-pad or left stick choose, A buy/open, B back, right stick turn, LT/RT zoom, LB/RB previous/next list.
// Every entry is a focusable <button>; the selected one holds focus and a visible ring, so focus-driven pad navigation works too.
import { G } from '../g.js';
import { el, clamp, fmtMoney } from '../util.js';
import * as GL from './glyphs.js';

const CSS = `
.mx-root{position:absolute;inset:0;z-index:28;display:none;pointer-events:auto;font-family:var(--body,"Rajdhani",sans-serif);color:#eef1f5;user-select:none}
.mx-root.on{display:block}
.mx-drag{position:absolute;inset:0;cursor:grab}.mx-drag.dn{cursor:grabbing}
.mx-panel{position:absolute;left:18px;top:18px;bottom:18px;width:min(380px,40vw);display:flex;flex-direction:column;background:linear-gradient(180deg,rgba(10,12,17,.94),rgba(10,12,17,.88));border:1px solid rgba(255,255,255,.12);border-radius:14px;box-shadow:0 18px 50px rgba(0,0,0,.55);overflow:hidden}
.mx-brand{padding:12px 16px 8px;border-bottom:3px solid var(--mx-a,#ffd23d);background:rgba(0,0,0,.35)}
.mx-brand h2{margin:0;font:400 30px/1 var(--head,"Bebas Neue",Impact,sans-serif);letter-spacing:2px;color:var(--mx-a,#ffd23d);text-shadow:0 0 14px var(--mx-g,rgba(255,210,61,.4))}
.mx-brand small{display:block;margin-top:2px;font:600 12px var(--body);letter-spacing:.8px;text-transform:uppercase;color:#9aa3b0}
.mx-car{display:flex;align-items:baseline;gap:8px;padding:8px 16px 6px}.mx-car b{font:700 17px var(--body);letter-spacing:.4px}.mx-car span{flex:1;font:600 12px var(--body);color:#8a94a2;text-transform:uppercase;letter-spacing:.6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.mx-car i{font:400 24px/1 var(--head);font-style:normal;color:#9fe38a}
.mx-crumb{padding:4px 16px 6px;font:700 12px var(--body);letter-spacing:1.4px;text-transform:uppercase;color:var(--mx-a,#ffd23d)}
.mx-list{flex:1;overflow:auto;padding:4px 10px 8px;display:flex;flex-direction:column;gap:4px;scrollbar-width:thin}
.mx-it{all:unset;box-sizing:border-box;display:flex;align-items:center;gap:10px;min-height:40px;padding:7px 12px;border-radius:9px;background:rgba(255,255,255,.035);border:1px solid rgba(255,255,255,.07);cursor:pointer;transition:background .08s}
.mx-it .ic{flex:none;width:26px;height:26px;border-radius:7px;background:rgba(255,255,255,.08);font:700 14px/26px var(--body);text-align:center;color:#cfd6df}
.mx-it .chip{flex:none;width:22px;height:22px;border-radius:50%;border:2px solid rgba(255,255,255,.3)}
.mx-it .nm{flex:1;min-width:0}.mx-it .nm b{display:block;font:700 15.5px/1.15 var(--body);letter-spacing:.3px}.mx-it .nm small{display:block;font:500 12px/1.2 var(--body);color:#8a94a2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.mx-it .pr{flex:none;font:700 14px var(--body);color:#ffd23d;letter-spacing:.3px}.mx-it .pr.no{color:#ff8a7a}.mx-it .pr.in{color:#7ad0ff;font-size:11px;letter-spacing:1px}.mx-it .pr.lk{color:#8a94a2;font-size:11px}
.mx-it.sel,.mx-sw.sel{outline:2px solid var(--mx-a,#ffd23d);outline-offset:1px;background:rgba(255,255,255,.1);box-shadow:0 0 0 5px var(--mx-g,rgba(255,210,61,.18))}
.mx-it:focus-visible,.mx-sw:focus-visible{outline:2px solid var(--mx-a,#ffd23d);outline-offset:1px}
.mx-it.cur .nm b::after{content:" ✓";color:#7ad0ff}.mx-it.dis{opacity:.45}
.mx-grid{display:grid;grid-template-columns:repeat(6,1fr);gap:7px;padding:4px 4px 8px}
.mx-sw{all:unset;box-sizing:border-box;aspect-ratio:1;border-radius:9px;border:2px solid rgba(255,255,255,.18);cursor:pointer;position:relative;box-shadow:inset 0 -8px 14px rgba(0,0,0,.35),inset 0 6px 10px rgba(255,255,255,.18)}
.mx-sw.cur::after{content:"✓";position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font:700 16px var(--body);color:#fff;text-shadow:0 0 4px #000}
.mx-sw.off{background:repeating-linear-gradient(45deg,#2a2c32 0 6px,#16171a 6px 12px)}
.mx-detail{padding:8px 16px;border-top:1px solid rgba(255,255,255,.08);min-height:54px}
.mx-detail .dt{display:flex;align-items:baseline;gap:8px}.mx-detail .dt b{flex:1;font:700 16px var(--body)}.mx-detail .dt span{font:700 15px var(--body);color:#ffd23d}.mx-detail p{margin:3px 0 0;font:500 13px/1.3 var(--body);color:#aab3bf}
.mx-stats{padding:4px 16px 8px;display:none;flex-direction:column;gap:5px}.mx-stats.on{display:flex}
.mx-st{display:grid;grid-template-columns:86px 1fr 92px;align-items:center;gap:8px;font:600 12px var(--body);color:#aab3bf;text-transform:uppercase;letter-spacing:.6px}
.mx-st .br{position:relative;height:8px;border-radius:4px;background:rgba(255,255,255,.1);overflow:hidden}.mx-st .br i{position:absolute;top:0;bottom:0;left:0;border-radius:4px}.mx-st .br .c{background:#e8ecf2}.mx-st .br .up{background:#6fe08a}.mx-st .br .dn{background:#ff6a5a}
.mx-st em{font-style:normal;text-align:right;color:#eef1f5;font-variant-numeric:tabular-nums;white-space:nowrap}.mx-st em s{text-decoration:none;color:#6fe08a}.mx-st em s.dn{color:#ff8a7a}
.mx-keys{padding:7px 14px;border-top:1px solid rgba(255,255,255,.08);font:600 11.5px/1.5 var(--body);color:#7a8494;letter-spacing:.3px}.mx-keys kbd{display:inline-block;min-width:16px;padding:0 4px;border-radius:4px;background:rgba(255,255,255,.1);color:#dfe5ee;font:700 11px/16px var(--body);text-align:center}
.mx-hud{position:absolute;right:22px;top:20px;text-align:right;pointer-events:none}.mx-hud b{display:block;font:400 34px/1 var(--head);letter-spacing:2px;text-shadow:0 2px 8px #000}.mx-hud span{display:block;font:600 13px var(--body);letter-spacing:1px;color:#cfd6df;text-transform:uppercase;text-shadow:0 1px 4px #000}
.mx-say{position:absolute;right:22px;bottom:26px;max-width:min(440px,46vw);padding:10px 14px;border-radius:12px;background:rgba(10,12,17,.86);border:1px solid rgba(255,255,255,.12);border-left:4px solid var(--mx-a,#ffd23d);opacity:0;transform:translateY(8px);transition:opacity .25s,transform .25s;pointer-events:none}
.mx-say.on{opacity:1;transform:none}.mx-say b{display:block;font:700 12px var(--body);letter-spacing:1.4px;color:var(--mx-a,#ffd23d)}.mx-say span{font:600 16px/1.3 var(--body)}
.mx-flash{position:absolute;left:50%;top:18%;transform:translateX(-50%);font:400 44px/1 var(--head);letter-spacing:3px;color:#9fe38a;text-shadow:0 0 18px rgba(80,255,120,.5),0 3px 8px #000;opacity:0;pointer-events:none;transition:opacity .3s}.mx-flash.on{opacity:1}.mx-flash.bad{color:#ff8a7a;text-shadow:0 0 18px rgba(255,80,60,.5),0 3px 8px #000}
.mx-note{margin:0 10px 6px;padding:6px 10px;border-radius:8px;background:rgba(122,208,255,.1);border:1px solid rgba(122,208,255,.25);font:600 12px/1.3 var(--body);color:#bfe4ff;display:none}.mx-note.on{display:block}.mx-note.warn{background:rgba(255,138,122,.1);border-color:rgba(255,138,122,.3);color:#ffc8be}
@media (max-height:560px){.mx-panel{top:8px;bottom:8px;left:8px}.mx-brand{padding:8px 12px 6px}.mx-brand h2{font-size:24px}.mx-it{min-height:32px;padding:4px 10px}.mx-it .nm b{font-size:14px}.mx-detail{padding:5px 12px;min-height:40px}.mx-detail p{font-size:12px}.mx-grid{grid-template-columns:repeat(8,1fr);gap:5px}.mx-keys{padding:4px 12px}.mx-hud b{font-size:26px}}
`;

// gamepad edges (d-pad, face buttons, shoulders, triggers) and the right stick
class Pad {
  constructor() { this.prev = {}; this.now = {}; this.rx = 0; this.ry = 0; this.lt = 0; this.rt = 0; this.held = {}; this.rep = {}; this.stick = {}; }
  poll(dt) {
    let gp = null; try { for (const p of (navigator.getGamepads ? navigator.getGamepads() : [])) if (p && p.connected) { gp = p; break; } } catch (e) { /* blocked */ }
    this.prev = this.now; this.now = {}; this.rx = this.ry = 0; this.lt = this.rt = 0; this.stick = {}; if (!gp) return false;
    const b = (i) => gp.buttons[i] && gp.buttons[i].pressed;
    this.now = { a: b(0), b: b(1), x: b(2), y: b(3), lb: b(4), rb: b(5), up: b(12), down: b(13), left: b(14), right: b(15) };
    const dz = (v) => (Math.abs(v) > 0.18 ? v : 0); this.rx = dz(gp.axes[2] || 0); this.ry = dz(gp.axes[3] || 0);
    this.lt = gp.buttons[6] ? gp.buttons[6].value || 0 : 0; this.rt = gp.buttons[7] ? gp.buttons[7].value || 0 : 0;
    const ax = gp.axes[0] || 0, ay = gp.axes[1] || 0, dirs = { up: ay < -0.5, down: ay > 0.5, left: ax < -0.5, right: ax > 0.5 };
    for (const k in dirs) { if (!dirs[k]) { this.held[k] = false; continue; } if (!this.held[k]) { this.held[k] = true; this.stick[k] = true; this.rep[k] = 0.35; } else { this.rep[k] -= dt; if (this.rep[k] <= 0) { this.stick[k] = true; this.rep[k] = 0.11; } } }
    return true;
  }
  hit(k) { return (this.now[k] && !this.prev[k]) || !!this.stick[k]; }
}

export class ModUI {
  constructor() {
    const ui = document.getElementById('ui'); const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    this.root = el('div', 'mx-root padnav-scope', `<div class="mx-drag"></div><div class="mx-hud"><b></b><span></span></div><div class="mx-flash"></div><div class="mx-say"><b></b><span></span></div>
      <div class="mx-panel" role="menu"><div class="mx-brand"><h2></h2><small></small></div><div class="mx-car"><b></b><span></span><i></i></div><div class="mx-crumb"></div><div class="mx-note"></div><div class="mx-list"></div><div class="mx-detail"></div><div class="mx-stats"></div><div class="mx-keys"></div></div>`, ui);
    const q = (s) => this.root.querySelector(s);
    this.e = { drag: q('.mx-drag'), hudB: q('.mx-hud b'), hudS: q('.mx-hud span'), flash: q('.mx-flash'), say: q('.mx-say'), sayW: q('.mx-say b'), sayT: q('.mx-say span'), h2: q('.mx-brand h2'), tag: q('.mx-brand small'), carN: q('.mx-car b'), carC: q('.mx-car span'), cash: q('.mx-car i'), crumb: q('.mx-crumb'), note: q('.mx-note'), list: q('.mx-list'), detail: q('.mx-detail'), stats: q('.mx-stats'), keys: q('.mx-keys') };
    this.ctl = null; this.menu = null; this.sel = 0; this.pad = new Pad(); this.keys = new Set(); this.sayT = 0; this.flashT = 0; this._dev = '';
    // keys are taken before the game sees them while the screen is up
    window.addEventListener('keydown', (e) => { if (!this.ctl) return; if (/INPUT|TEXTAREA/.test((e.target && e.target.tagName) || '')) return; this._key(e); e.preventDefault(); e.stopImmediatePropagation(); }, true);
    window.addEventListener('keyup', (e) => { if (!this.ctl) return; this.keys.delete(e.code); e.preventDefault(); e.stopImmediatePropagation(); }, true); // (a focused button would click on Space up)
    // drag to turn the camera, wheel to zoom
    const d = this.e.drag; let drag = null;
    d.addEventListener('pointerdown', (e) => { drag = { id: e.pointerId, x: e.clientX, y: e.clientY }; try { d.setPointerCapture(e.pointerId); } catch (er) { /* ignore */ } d.classList.add('dn'); if (this.ctl) this.ctl.touchCam(); });
    d.addEventListener('pointermove', (e) => { if (!drag || drag.id !== e.pointerId || !this.ctl) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY; this.ctl.orbit(-dx * 0.0065, dy * 0.012); });
    const up = () => { drag = null; d.classList.remove('dn'); }; d.addEventListener('pointerup', up); d.addEventListener('pointercancel', up);
    this.root.addEventListener('wheel', (e) => { if (!this.ctl) return; if (e.target.closest && e.target.closest('.mx-list')) return; e.preventDefault(); this.ctl.zoom(Math.sign(e.deltaY) * 0.5); }, { passive: false });
    this.root.addEventListener('contextmenu', (e) => e.preventDefault());
    // a list redrawn under a still mouse must not grab the selection; the next real mouse move re-enables hover
    this.e.list.addEventListener('pointermove', () => { this._noHover = false; });
  }
  get open() { return !!this.ctl; }
  // ctl: { brand:{name,tag,accent}, move(i), pick(i), back(), orbit(dyaw,dh), zoom(d), touchCam(), cycle(d) }
  show(ctl) {
    this.ctl = ctl; this.root.classList.add('on'); this.keys.clear(); this.sayT = 0; this.e.say.classList.remove('on');
    const a = '#' + ctl.brand.accent.toString(16).padStart(6, '0'); this.root.style.setProperty('--mx-a', a); this.root.style.setProperty('--mx-g', a + '40');
    this.e.h2.textContent = ctl.brand.sign; this.e.tag.textContent = ctl.brand.tag; this._hints(true);
    G.input.setUiMode(true);
  }
  hide() { this.ctl = null; this.menu = null; this.root.classList.remove('on'); this.e.list.innerHTML = ''; this.keys.clear(); if (G.input) G.input.setUiMode(false); if (G.menus) G.menus._ate = G.frame; }
  car(name, sub, cash) { const k = name + '|' + sub + '|' + cash; if (k === this._carK) return; this._carK = k; this.e.carN.textContent = name; this.e.carC.textContent = sub; this.e.cash.textContent = fmtMoney(cash); }
  note(text, warn = false) { this.e.note.textContent = text || ''; this.e.note.classList.toggle('on', !!text); this.e.note.classList.toggle('warn', !!warn); }
  hud(big, small) { const k = big + '|' + small; if (k === this._hudK) return; this._hudK = k; this.e.hudB.textContent = big || ''; this.e.hudS.textContent = small || ''; }
  say(who, text, dur = 5.5) { this.e.sayW.textContent = who; this.e.sayT.textContent = text; this.e.say.classList.add('on'); this.sayT = dur; }
  flash(text, bad = false) { const f = this.e.flash; f.textContent = text; f.classList.toggle('bad', bad); f.classList.add('on'); this.flashT = 1.1; }
  // menu: { crumb, grid:bool, items:[{label, sub, price, cur, dis, locked, chip, swatch, off, icon}], sel }
  setMenu(menu, sel = 0) {
    this.menu = menu; this.sel = clamp(sel, 0, Math.max(0, menu.items.length - 1)); this._noHover = true;
    this.e.crumb.textContent = menu.crumb || '';
    const L = this.e.list; L.innerHTML = ''; this.btns = [];
    const host = menu.grid ? el('div', 'mx-grid', '', L) : L;
    menu.items.forEach((it, i) => {
      let b;
      if (menu.grid) { b = el('button', 'mx-sw' + (it.cur ? ' cur' : '') + (it.off ? ' off' : ''), '', host); if (!it.off) b.style.background = it.swatch; b.title = it.label; }
      else {
        const pr = it.locked ? `<span class="pr lk">${it.locked}</span>` : it.cur ? '<span class="pr in">INSTALLED</span>' : it.price == null ? '' : `<span class="pr${it.price > G.player.money ? ' no' : ''}">${it.price ? fmtMoney(it.price) : 'FREE'}</span>`;
        b = el('button', 'mx-it' + (it.cur ? ' cur' : '') + (it.dis ? ' dis' : ''), `${it.icon ? `<span class="ic">${it.icon}</span>` : ''}${it.chip ? `<span class="chip" style="background:${it.chip}"></span>` : ''}<span class="nm"><b></b><small></small></span>${it.arrow ? '<span class="pr lk">›</span>' : pr}`, host);
        b.querySelector('b').textContent = it.label; b.querySelector('small').textContent = it.sub || '';
      }
      b.type = 'button'; b.tabIndex = i === this.sel ? 0 : -1; b.setAttribute('role', 'menuitem'); b.dataset.i = i;
      b.addEventListener('pointerenter', () => { if (this.ctl && this.sel !== i && !this._noHover) this._move(i); });
      b.addEventListener('click', () => { if (!this.ctl) return; if (this.sel !== i) this._move(i); this.ctl.pick(i); });
      b.addEventListener('focus', () => { if (this.ctl && this.sel !== i) this._move(i); });
      this.btns.push(b);
    });
    this._mark(); this._detail();
  }
  _mark() { this.btns.forEach((b, i) => { b.classList.toggle('sel', i === this.sel); b.tabIndex = i === this.sel ? 0 : -1; }); const b = this.btns[this.sel]; if (b) { try { b.focus({ preventScroll: true }); } catch (e) { /* ignore */ } b.scrollIntoView({ block: 'nearest' }); } }
  _move(i) { if (!this.menu || !this.menu.items.length) return; this.sel = clamp(i, 0, this.menu.items.length - 1); this._mark(); if (this.ctl) this.ctl.move(this.sel); this._detail(); if (G.audio) G.audio.play('click', 0.25); }
  // detail line and stat block for the selected entry (the shop fills them in via ctl.detail)
  _detail() {
    const it = this.menu && this.menu.items[this.sel], D = this.e.detail; if (!it) { D.innerHTML = ''; return; }
    const pr = it.locked ? it.locked : it.cur ? 'Installed' : it.price == null ? '' : it.price ? fmtMoney(it.price) : 'Free';
    D.innerHTML = '<div class="dt"><b></b><span></span></div><p></p>'; D.querySelector('b').textContent = it.label; D.querySelector('span').textContent = pr; D.querySelector('p').textContent = it.desc || it.sub || '';
    const S = this.e.stats, st = this.ctl && this.ctl.stats ? this.ctl.stats(this.sel) : null; S.classList.toggle('on', !!st); if (!st) return;
    S.innerHTML = st.map((r) => { const c = clamp(r.cur, 0, 1), n = clamp(r.next, 0, 1), up = n >= c; return `<div class="mx-st"><span>${r.label}</span><div class="br"><i class="${up ? 'up' : 'dn'}" style="width:${(up ? n : c) * 100}%"></i><i class="c" style="width:${(up ? c : n) * 100}%"></i></div><em>${r.text}${r.delta ? ` <s class="${r.better ? '' : 'dn'}">${r.delta}</s>` : ''}</em></div>`; }).join('');
  }
  _hints(force) {
    const dev = G.input ? G.input.lastDevice : 'kbm'; if (!force && dev === this._dev) return; this._dev = dev;
    this.e.keys.innerHTML = GL.fmt({ pad: '[[A]] buy / open · [[B]] back · [[LB]][[RB]] switch list · [[RS]] turn · [[LT]][[RT]] zoom', // glyphs.js
      touch: 'Tap to buy or open · drag the car to turn it · tap outside the list to go back',
      kbm: '[[key:ArrowUp]][[key:ArrowDown]] choose · [[key:Enter]] buy / open · [[key:Escape]] back · [[key:KeyQ]]/[[key:KeyE]] switch list<br>[[key:ArrowLeft]][[key:ArrowRight]] or drag: turn · wheel or [[key:Equal]]/[[key:Minus]]: zoom' }, dev);
  }
  _key(e) {
    const c = e.code, m = this.menu, n = m ? m.items.length : 0, cols = m && m.grid ? (window.innerHeight <= 560 ? 8 : 6) : 1;
    if (G.input) G.input.lastDevice = 'kbm';
    if (!e.repeat || /Arrow|Key[WSAD]/.test(c)) this.keys.add(c);
    if (c === 'Escape' || c === 'Backspace') { if (!e.repeat) this.ctl.back(); return; }
    if (c === 'Enter' || c === 'Space' || c === 'KeyF' || c === 'NumpadEnter') { if (!e.repeat) this.ctl.pick(this.sel); return; }
    if (c === 'ArrowUp' || c === 'KeyW') { if (n) this._move((this.sel - cols + n) % n); return; }
    if (c === 'ArrowDown' || c === 'KeyS') { if (n) this._move((this.sel + cols) % n); return; }
    if (m && m.grid && (c === 'ArrowLeft' || c === 'ArrowRight')) { this._move((this.sel + (c === 'ArrowLeft' ? -1 : 1) + n) % n); return; }
    if (c === 'KeyQ' || c === 'PageUp') { if (!e.repeat && this.ctl.cycle) this.ctl.cycle(-1); return; }
    if (c === 'KeyE' || c === 'PageDown') { if (!e.repeat && this.ctl.cycle) this.ctl.cycle(1); return; }
    if (c === 'Equal' || c === 'NumpadAdd') { this.ctl.zoom(-0.6); return; }
    if (c === 'Minus' || c === 'NumpadSubtract') { this.ctl.zoom(0.6); return; }
    if (c === 'Home') { this._move(0); return; } if (c === 'End') { this._move(n - 1); }
  }
  update(dt) {
    if (!this.ctl) return;
    this._hints(false);
    if (this.sayT > 0) { this.sayT -= dt; if (this.sayT <= 0) this.e.say.classList.remove('on'); }
    if (this.flashT > 0) { this.flashT -= dt; if (this.flashT <= 0) this.e.flash.classList.remove('on'); }
    // held keys turn the camera
    const grid = this.menu && this.menu.grid, k = this.keys; let rot = 0;
    if (k.has('KeyA') || (!grid && k.has('ArrowLeft'))) rot += 1; if (k.has('KeyD') || (!grid && k.has('ArrowRight'))) rot -= 1;
    if (rot) { this.ctl.orbit(rot * 1.6 * dt, 0); this.ctl.touchCam(); }
    // gamepad
    const p = this.pad; if (!p.poll(dt)) return;
    const any = p.hit('a') || p.hit('b') || p.hit('up') || p.hit('down') || p.rx || p.ry || p.lt > 0.1 || p.rt > 0.1;
    if (any && G.input) G.input.lastDevice = 'pad';
    const m = this.menu, n = m ? m.items.length : 0, cols = m && m.grid ? (window.innerHeight <= 560 ? 8 : 6) : 1;
    if (p.hit('b')) { this.ctl.back(); return; }
    if (p.hit('a')) { this.ctl.pick(this.sel); return; }
    if (p.hit('lb') && this.ctl.cycle) this.ctl.cycle(-1); if (p.hit('rb') && this.ctl.cycle) this.ctl.cycle(1);
    if (n) { if (p.hit('up')) this._move((this.sel - cols + n) % n); if (p.hit('down')) this._move((this.sel + cols) % n); if (grid && p.hit('left')) this._move((this.sel - 1 + n) % n); if (grid && p.hit('right')) this._move((this.sel + 1) % n); }
    if (p.rx || p.ry) { this.ctl.orbit(-p.rx * 1.8 * dt, p.ry * 2.2 * dt); this.ctl.touchCam(); }
    if (p.lt > 0.1 || p.rt > 0.1) this.ctl.zoom((p.lt - p.rt) * 5 * dt);
  }
}
