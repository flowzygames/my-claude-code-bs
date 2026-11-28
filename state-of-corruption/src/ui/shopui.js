// Shop UI: the counter (browse by category, stock, prices, buy and sell), choice menus, the safe dial, the alarm wiring,
// the lock and the keypad, plus the robbery HUD (meters, recording light, loot) and touch buttons. Its own CSS, its own
// input: mouse, keyboard, gamepad and touch all work everywhere (phone landscape included).
import { G } from '../g.js';
import { el, clamp, fmtMoney } from '../util.js';
import { SFX } from '../game/shopsfx.js';

const CSS = `
.shp-hud{position:absolute;left:50%;top:64px;transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;gap:5px;pointer-events:none;z-index:6;width:min(360px,46vw)}
.shp-m{width:100%;display:flex;align-items:center;gap:8px;padding:4px 10px;background:rgba(9,12,18,.78);border:1px solid rgba(255,255,255,.12);border-radius:8px;font:700 13px var(--body);letter-spacing:.6px;text-transform:uppercase;color:#eef1f5}
.shp-m b{flex:none;min-width:86px}.shp-m .shp-bar{flex:1;height:8px;background:rgba(255,255,255,.12);border-radius:4px;overflow:hidden}.shp-m .shp-bar i{display:block;height:100%;width:0;border-radius:4px;transition:width .12s}
.shp-m span{flex:none;min-width:40px;text-align:right;font-variant-numeric:tabular-nums}.shp-m.pulse{animation:shpPulse .5s infinite alternate}@keyframes shpPulse{to{background:rgba(160,20,16,.82)}}
.shp-rec{position:absolute;right:26px;top:168px;padding:4px 10px;border-radius:6px;background:rgba(9,12,18,.8);border:1px solid rgba(255,80,60,.6);font:700 14px var(--body);letter-spacing:1px;color:#ff5a48;display:none;pointer-events:none;z-index:6}
.shp-rec.on{display:block}.shp-rec i{display:inline-block;width:10px;height:10px;border-radius:50%;background:#ff3a2a;margin-right:6px;animation:shpBlink 1s steps(2) infinite}@keyframes shpBlink{50%{opacity:.15}}.shp-rec small{display:block;font-size:11px;color:#ffb0a0;letter-spacing:.5px}
.shp-loot{position:absolute;left:50%;bottom:9%;transform:translateX(-50%);padding:4px 12px;border-radius:999px;background:rgba(9,12,18,.78);border:1px solid rgba(120,220,120,.35);font:700 13px var(--body);color:#bfe8b0;letter-spacing:.5px;display:none;pointer-events:none;z-index:6;white-space:nowrap}.shp-loot.on{display:block}
.shp-hint{position:absolute;left:50%;bottom:calc(23% + 44px);transform:translateX(-50%);font:600 13px var(--body);color:#dfe5ee;text-shadow:0 1px 3px #000;white-space:nowrap;pointer-events:none;z-index:6;opacity:0;transition:opacity .25s}.shp-hint.on{opacity:1}
.shp-tb{position:absolute;right:200px;bottom:140px;display:none;flex-direction:column-reverse;gap:6px;z-index:7;pointer-events:auto}.shp-tb.on{display:flex}
.shp-tb button{width:56px;height:32px;border-radius:10px;border:1px solid rgba(255,255,255,.3);background:rgba(9,12,18,.72);color:#fff;font:700 12px var(--body);letter-spacing:.8px}.shp-tb button.hot{background:rgba(200,40,30,.8)}
.shp-modal{position:absolute;inset:0;display:none;align-items:center;justify-content:center;background:rgba(3,5,8,.55);pointer-events:auto;z-index:30}.shp-modal.on{display:flex}
.shp-p{width:min(760px,94vw);max-height:92vh;display:flex;flex-direction:column;background:rgba(10,13,19,.96);border:1px solid rgba(255,255,255,.14);border-radius:14px;box-shadow:0 20px 60px rgba(0,0,0,.6);overflow:hidden;color:#eef1f5}
.shp-h{display:flex;align-items:flex-end;gap:12px;padding:14px 18px 10px;border-bottom:1px solid rgba(255,255,255,.08)}.shp-h h2{margin:0;font:400 30px/1 var(--head);letter-spacing:2px}.shp-h .sub{font:600 13px var(--body);color:#9aa3b0;letter-spacing:.6px;text-transform:uppercase;flex:1}.shp-h .cash{font:400 26px/1 var(--head);color:#9fe38a}
.shp-tabs{display:flex;gap:6px;padding:8px 14px 0;flex-wrap:wrap}.shp-tabs button{padding:6px 12px;border-radius:8px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.04);color:#cfd6df;font:700 13px var(--body);letter-spacing:.8px;text-transform:uppercase}.shp-tabs button.on{background:var(--gold,#ffd23d);color:#111;border-color:transparent}
.shp-list{flex:1;overflow:auto;padding:10px 14px;display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:8px;-webkit-overflow-scrolling:touch;touch-action:pan-y}
.shp-it{position:relative;text-align:left;padding:10px 12px;border-radius:10px;border:1px solid rgba(255,255,255,.1);background:rgba(255,255,255,.035);color:#eef1f5;min-height:74px}
.shp-it h4{margin:0 0 3px;font:700 16px var(--body)}.shp-it .wimg{float:right;width:84px;height:32px;margin:14px 0 0 6px}.shp-it p{margin:0;font:500 12.5px/1.25 var(--body);color:#aab3bf}.shp-it .pr{position:absolute;right:10px;top:9px;font:700 15px var(--body);color:#ffd23d}.shp-it .pr.no{color:#ff8a7a}.shp-it .st{display:block;margin-top:5px;font:600 11px var(--body);color:#7a8494;letter-spacing:.6px;text-transform:uppercase}
.shp-it.sel{border-color:var(--gold,#ffd23d);background:rgba(255,210,61,.1)}.shp-it.dis{opacity:.45}.shp-it .tag{position:absolute;right:10px;bottom:8px;font:700 10px var(--body);padding:2px 6px;border-radius:4px;background:rgba(122,208,255,.18);color:#7ad0ff;letter-spacing:.6px}
.shp-it .bar2{height:5px;background:rgba(255,255,255,.1);border-radius:3px;margin-top:4px;overflow:hidden}.shp-it .bar2 i{display:block;height:100%;background:#ffb03d}
.shp-f{display:flex;align-items:center;gap:10px;padding:10px 16px;border-top:1px solid rgba(255,255,255,.08);font:600 12px var(--body);color:#8a94a2}.shp-f .sp{flex:1}.shp-f button,.shp-btn{padding:8px 16px;border-radius:9px;border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.06);color:#fff;font:700 14px var(--body);letter-spacing:.8px;text-transform:uppercase}.shp-btn.pri,.shp-f button.pri{background:var(--gold,#ffd23d);color:#111;border-color:transparent}
.shp-menu{display:flex;flex-direction:column;gap:7px;padding:12px 16px}.shp-menu button{display:flex;align-items:center;gap:10px;text-align:left;padding:10px 12px;border-radius:9px;border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.04);color:#eef1f5;font:700 16px var(--body)}
.shp-menu button .k{flex:none;width:24px;height:24px;border-radius:6px;background:rgba(255,255,255,.1);font:700 13px/24px var(--body);text-align:center}.shp-menu button small{margin-left:auto;font:600 12px var(--body);color:#8a94a2}.shp-menu button.sel{border-color:var(--gold,#ffd23d);background:rgba(255,210,61,.1)}.shp-menu button.dis{opacity:.4}
.shp-game{display:flex;gap:16px;padding:12px 16px;align-items:center;justify-content:center;flex-wrap:wrap}.shp-game canvas{touch-action:none;border-radius:12px;background:#0b0e13;max-width:100%}
.shp-side{min-width:200px;max-width:280px;font:600 14px/1.35 var(--body);color:#cfd6df}.shp-side h3{margin:0 0 6px;font:400 22px var(--head);letter-spacing:1.5px;color:#ffd23d}.shp-side .shp-big{font:400 34px var(--head);letter-spacing:2px;color:#fff}.shp-side kbd{font-size:11px}.shp-side .warn{color:#ff8a7a}
.shp-kp{display:grid;grid-template-columns:repeat(3,64px);gap:8px}.shp-kp button{height:50px;border-radius:10px;border:1px solid rgba(255,255,255,.18);background:#e8e8e0;color:#111;font:700 20px var(--body)}.shp-kp button.sel{outline:3px solid var(--gold,#ffd23d)}
.shp-lcd{font:700 30px monospace;letter-spacing:8px;color:#9aff9a;background:#0c1a10;border-radius:8px;padding:8px 12px;margin-bottom:10px;text-align:center;min-width:220px}
#ui .shp-kp button,#ui .shp-tabs button.on,#ui .shp-btn.pri,#ui .shp-f button.pri{color:#111}#ui .shp-it,#ui .shp-menu button,#ui .shp-tb button,#ui .shp-btn,#ui .shp-f button,#ui .shp-tabs button{color:#eef1f5}#ui .shp-tabs button.on,#ui .shp-btn.pri,#ui .shp-f button.pri{color:#111}
@media (max-height:520px){.shp-hud{top:44px;width:min(300px,40vw)}.shp-m{padding:2px 8px;font-size:11px}.shp-m b{min-width:64px}.shp-rec{top:166px;left:12px;right:auto;bottom:auto;font-size:12px;padding:3px 8px}.shp-p{max-height:96vh}.shp-h{padding:8px 12px 6px}.shp-h h2{font-size:22px}.shp-h .cash{font-size:20px}.shp-list{grid-template-columns:repeat(auto-fill,minmax(190px,1fr));padding:6px 10px;gap:6px}.shp-it{min-height:60px;padding:7px 9px}.shp-it h4{font-size:14px}.shp-it p{font-size:11px}.shp-f{padding:6px 12px}.shp-game{padding:6px 10px;gap:10px}.shp-side{font-size:12.5px;min-width:170px}.shp-side h3{font-size:18px}.shp-side .shp-big{font-size:26px}.shp-kp{grid-template-columns:repeat(3,54px);gap:5px}.shp-kp button{height:38px;font-size:17px}.shp-lcd{font-size:22px;padding:4px 8px;margin-bottom:6px}.shp-menu{padding:8px 12px;gap:5px}.shp-menu button{padding:7px 10px;font-size:14px}.shp-loot{bottom:4%}}
`;

// raw gamepad edges (the d-pad, A, B, shoulders) for menus and minigames
class Pad {
  constructor() { this.prev = {}; this.now = {}; this.ax = 0; this.ay = 0; this.held = {}; this.rep = {}; this.stick = {}; }
  poll(dt) {
    let gp = null; try { for (const p of (navigator.getGamepads ? navigator.getGamepads() : [])) if (p && p.connected) { gp = p; break; } } catch (e) { /* blocked */ }
    this.prev = this.now; this.now = {}; this.ax = this.ay = 0; this.stick = {}; if (!gp) return;
    const b = (i) => gp.buttons[i] && gp.buttons[i].pressed;
    this.now = { a: b(0), b: b(1), x: b(2), y: b(3), lb: b(4), rb: b(5), up: b(12), down: b(13), left: b(14), right: b(15), start: b(9) };
    this.ax = Math.abs(gp.axes[0]) > 0.3 ? gp.axes[0] : 0; this.ay = Math.abs(gp.axes[1]) > 0.3 ? gp.axes[1] : 0;
    // the stick steps like the d-pad, repeating while held
    const dirs = { up: this.ay < -0.5, down: this.ay > 0.5, left: this.ax < -0.5, right: this.ax > 0.5 };
    for (const k in dirs) {
      if (!dirs[k]) { this.held[k] = false; continue; }
      if (!this.held[k]) { this.held[k] = true; this.stick[k] = true; this.rep[k] = 0.35; }
      else { this.rep[k] -= dt; if (this.rep[k] <= 0) { this.stick[k] = true; this.rep[k] = 0.12; } }
    }
  }
  hit(k) { return (this.now[k] && !this.prev[k]) || !!this.stick[k]; }
}

export class ShopUI {
  constructor() {
    const ui = document.getElementById('ui'); const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    this.hudEl = el('div', 'shp-hud', '', ui); this.rec = el('div', 'shp-rec', '<i></i>REC<small></small>', ui); this.lootEl = el('div', 'shp-loot', '', ui); this.hintEl = el('div', 'shp-hint', '', ui);
    this.tb = el('div', 'shp-tb', '', ui); this.tbtn = {};
    for (const [id, label] of [['shout', 'SHOUT'], ['mask', 'MASK'], ['jam', 'JAM'], ['scout', 'SCOUT']]) { const b = el('button', '', label, this.tb); b.dataset.k = id; b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); this.touchHit[id] = true; }); this.tbtn[id] = b; }
    this.touchHit = {};
    this.modal = el('div', 'shp-modal', '', ui); this.modal.addEventListener('pointerdown', (e) => { if (e.target === this.modal && this.cur && this.cur.onBack) this.cur.onBack(); });
    this.meters = new Map(); this.cur = null; this.pad = new Pad(); this.keyQ = [];
    window.addEventListener('keydown', (e) => { if (!this.cur) return; this.keyQ.push({ code: e.code, key: e.key, shift: e.shiftKey, repeat: e.repeat }); if (/Arrow|Space|Tab|Enter|Escape|Backspace|Key[A-Z]|Digit/.test(e.code)) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
  }
  get open() { return !!this.cur; }
  // ---------------------------------------------------------------- modal plumbing
  _show(cls, html, ctl) {
    if (this.cur) this._close(true);
    this.modal.innerHTML = `<div class="shp-p ${cls}">${html}</div>`; this.modal.classList.add('on'); this.cur = ctl; this.keyQ.length = 0;
    G.input.setUiMode(true); this._wasLocked = G.player.controlLocked; G.player.controlLocked = true; if (ctl.pause) G.paused = true;
    return this.modal.firstChild;
  }
  _close(silent = false) {
    const c = this.cur; if (!c) return; this.cur = null; this.modal.classList.remove('on'); this.modal.innerHTML = '';
    if (c.pause) G.paused = false; G.player.controlLocked = false; G.input.setUiMode(false); if (G.menus) G.menus._ate = G.frame;
    if (!silent && c.done) c.done(c.result);
  }
  update(dt) {
    this.pad.poll(dt);
    const c = this.cur; if (c && c.tick) { const keys = this.keyQ.splice(0); c.tick(dt, keys, this.pad); }
    this._hud(dt);
  }

  // ---------------------------------------------------------------- the counter: browse, buy, sell
  // spec: {title, sub, tabs:[{id,label}], items:(tab)=>[{name,desc,price,label,stock,disabled,tag,bars,onBuy,sell}], onClose}
  store(spec) {
    return new Promise((res) => {
      let tab = spec.tabs[0].id, sel = 0, items = [];
      const ctl = { pause: true, done: () => { if (spec.onClose) spec.onClose(); res(); }, onBack: () => this._close() };
      const root = this._show('shp-store', `<div class="shp-h"><h2></h2><div class="sub"></div><div class="cash"></div></div><div class="shp-tabs"></div><div class="shp-list"></div><div class="shp-f"><span class="sp">${G.input.lastDevice === 'pad' ? 'Ⓐ buy · Ⓑ leave · LB/RB category' : G.input.lastDevice === 'touch' ? 'Tap to buy' : '<kbd>↑↓←→</kbd> choose · <kbd>Enter</kbd> buy · <kbd>Q</kbd>/<kbd>E</kbd> category · <kbd>Esc</kbd> leave'}</span><button class="pri">Leave</button></div>`, ctl);
      root.querySelector('h2').textContent = spec.title; root.querySelector('.sub').textContent = spec.sub || '';
      root.querySelector('.shp-f button').onclick = () => this._close();
      const tabsEl = root.querySelector('.shp-tabs'), list = root.querySelector('.shp-list'), cash = root.querySelector('.cash');
      const render = () => {
        cash.textContent = fmtMoney(G.player.money);
        tabsEl.innerHTML = ''; for (const t of spec.tabs) { const b = el('button', t.id === tab ? 'on' : '', t.label, tabsEl); b.onclick = () => { tab = t.id; sel = 0; render(); }; }
        items = spec.items(tab); list.innerHTML = ''; sel = clamp(sel, 0, Math.max(0, items.length - 1));
        items.forEach((it, i) => {
          const afford = it.sell || !it.price || it.price <= G.player.money, dis = it.disabled || (it.stock !== undefined && it.stock <= 0);
          const b = el('button', 'shp-it' + (i === sel ? ' sel' : '') + (dis ? ' dis' : ''), `${it.icon || ''}<h4></h4><p></p>${it.bars ? it.bars.map((x) => `<div class="statrow" style="font:600 11px var(--body);color:#8a94a2">${x[0]}<div class="bar2"><i style="width:${clamp(x[1], 0, 1) * 100}%"></i></div></div>`).join('') : ''}<span class="st"></span><span class="pr${afford ? '' : ' no'}"></span>${it.tag ? '<span class="tag"></span>' : ''}`, list);
          b.querySelector('h4').textContent = it.name; b.querySelector('p').textContent = it.desc || ''; b.querySelector('.pr').textContent = it.label || (it.sell ? '+' + fmtMoney(it.price) : it.price ? fmtMoney(it.price) : 'FREE');
          b.querySelector('.st').textContent = it.stock === undefined ? '' : it.stock <= 0 ? 'Sold out' : it.stock >= 99 ? '' : it.stock + ' in stock'; if (it.tag) b.querySelector('.tag').textContent = it.tag;
          b.onclick = () => { sel = i; buy(); };
        });
        const s = list.children[sel]; if (s && s.scrollIntoView) s.scrollIntoView({ block: 'nearest' });
      };
      const buy = () => {
        const it = items[sel]; if (!it) return;
        if (it.disabled || (it.stock !== undefined && it.stock <= 0)) { SFX.bad(); return; }
        if (!it.sell && it.price > G.player.money) { SFX.bad(); const p = list.children[sel] && list.children[sel].querySelector('.pr'); if (p) p.textContent = 'NOT ENOUGH CASH'; return; }
        const r = it.onBuy ? it.onBuy() : true; if (r === false) { SFX.bad(); return; }
        if (!it.sell && it.price) G.economy.spend(it.price); if (G.audio) G.audio.play(it.sell || it.price ? 'buy' : 'select', 0.6);
        if (it.close) this._close(); else render();
      };
      ctl.tick = (dt, keys, pad) => {
        const cols = Math.max(1, Math.round(list.clientWidth / 228)); const n = items.length;
        const tabStep = (d) => { const i = spec.tabs.findIndex((t) => t.id === tab); tab = spec.tabs[(i + d + spec.tabs.length) % spec.tabs.length].id; sel = 0; render(); };
        for (const k of keys) { const c = k.code; if (c === 'Escape' || c === 'Backspace') return this._close(); if (c === 'ArrowDown' || c === 'KeyS') { sel = Math.min(n - 1, sel + cols); render(); } else if (c === 'ArrowUp' || c === 'KeyW') { sel = Math.max(0, sel - cols); render(); } else if (c === 'ArrowRight' || c === 'KeyD') { sel = Math.min(n - 1, sel + 1); render(); } else if (c === 'ArrowLeft' || c === 'KeyA') { sel = Math.max(0, sel - 1); render(); } else if (c === 'Enter' || c === 'Space' || c === 'KeyF') buy(); else if (c === 'Tab' || c === 'KeyE') tabStep(1); else if (c === 'KeyQ') tabStep(-1); }
        if (pad.hit('b')) return this._close(); if (pad.hit('a')) buy(); if (pad.hit('rb')) tabStep(1); if (pad.hit('lb')) tabStep(-1);
        if (pad.hit('down')) { sel = Math.min(n - 1, sel + cols); render(); } if (pad.hit('up')) { sel = Math.max(0, sel - cols); render(); } if (pad.hit('right')) { sel = Math.min(n - 1, sel + 1); render(); } if (pad.hit('left')) { sel = Math.max(0, sel - 1); render(); }
      };
      render();
    });
  }

  // ---------------------------------------------------------------- a short list of choices. resolves to an index or -1
  menu(title, sub, opts) {
    return new Promise((res) => {
      let sel = Math.max(0, opts.findIndex((o) => !o.disabled));
      const ctl = { pause: false, result: -1, done: (r) => res(r ?? -1), onBack: () => { ctl.result = -1; this._close(); } };
      const root = this._show('shp-menuw', `<div class="shp-h"><h2></h2><div class="sub"></div></div><div class="shp-menu"></div><div class="shp-f"><span class="sp">${G.input.lastDevice === 'pad' ? 'Ⓐ choose · Ⓑ back' : G.input.lastDevice === 'touch' ? '' : '<kbd>1</kbd>–<kbd>9</kbd> or <kbd>↑↓</kbd> <kbd>Enter</kbd> · <kbd>Esc</kbd> back'}</span><button>Back</button></div>`, ctl);
      root.querySelector('h2').textContent = title; root.querySelector('.sub').innerHTML = sub || ''; root.querySelector('.shp-f button').onclick = () => ctl.onBack();
      const m = root.querySelector('.shp-menu');
      const pickIt = (i) => { const o = opts[i]; if (!o || o.disabled) { SFX.bad(); return; } ctl.result = i; if (G.audio) G.audio.play('select', 0.5); this._close(); };
      const render = () => { m.innerHTML = ''; opts.forEach((o, i) => { const b = el('button', (i === sel ? 'sel' : '') + (o.disabled ? ' dis' : ''), `<span class="k">${i + 1}</span><span></span><small></small>`, m); b.children[1].textContent = o.label; b.children[2].textContent = o.hint || ''; b.onclick = () => pickIt(i); }); };
      ctl.tick = (dt, keys, pad) => {
        for (const k of keys) { if (k.code === 'Escape' || k.code === 'Backspace') return ctl.onBack(); if (k.code === 'ArrowDown' || k.code === 'KeyS') { sel = (sel + 1) % opts.length; render(); } else if (k.code === 'ArrowUp' || k.code === 'KeyW') { sel = (sel - 1 + opts.length) % opts.length; render(); } else if (k.code === 'Enter' || k.code === 'Space' || k.code === 'KeyF') pickIt(sel); else if (/^Digit[1-9]$/.test(k.code)) pickIt(+k.code.slice(5) - 1); }
        if (pad.hit('b')) return ctl.onBack(); if (pad.hit('a')) pickIt(sel); if (pad.hit('down')) { sel = (sel + 1) % opts.length; render(); } if (pad.hit('up')) { sel = (sel - 1 + opts.length) % opts.length; render(); }
      };
      render();
    });
  }

  // ---------------------------------------------------------------- safe dial. o: {combo:[n..], tol, auto, onTick}
  dial(o) {
    return new Promise((res) => {
      const combo = o.combo, N = combo.length; let num = Math.floor(Math.random() * 100), step = 0, lastDir = 0, fb = 0, set = [], fails = 0, drag = null, autoT = 0, autoStep = 0, flash = 0, gateHit = -1, accum = 0;
      const dirFor = (i) => (i % 2 === 0 ? 1 : -1); // 1 = turn right (clockwise), -1 = left
      const ctl = { pause: false, result: false, done: (r) => res(r), onBack: () => { ctl.result = false; this._close(); } };
      const sz = Math.min(300, Math.floor(window.innerHeight * (window.innerHeight < 520 ? 0.62 : 0.5)));
      const root = this._show('shp-dialw', `<div class="shp-h"><h2>SAFE DIAL</h2><div class="sub">${o.sub || ''}</div></div><div class="shp-game"><canvas width="${sz * 2}" height="${sz * 2}" style="width:${sz}px;height:${sz}px"></canvas><div class="shp-side"><h3></h3><div class="shp-big"></div><p class="tip"></p><p style="color:#8a94a2;font-size:12px">${G.input.lastDevice === 'pad' ? 'Stick or ◀▶ turns the dial · Ⓐ set the number · Ⓑ step away' : G.input.lastDevice === 'touch' ? 'Drag around the dial. Tap SET when it bites.' : 'Drag the dial, or <kbd>←</kbd><kbd>→</kbd> (<kbd>Shift</kbd> for big turns). <kbd>Space</kbd> sets the number. <kbd>Esc</kbd> steps away.'}</p><div style="display:flex;gap:8px"><button class="shp-btn pri" data-a="set">SET</button><button class="shp-btn" data-a="x">Step away</button></div></div></div>`, ctl);
      const cv = root.querySelector('canvas'), g = cv.getContext('2d'), h3 = root.querySelector('h3'), big = root.querySelector('.shp-big'), tip = root.querySelector('.tip');
      root.querySelector('[data-a=set]').onclick = () => setNum(); root.querySelector('[data-a=x]').onclick = () => ctl.onBack();
      const circ = (a, b) => { const d = Math.abs(a - b) % 100; return Math.min(d, 100 - d); };
      const turn = (d) => { // d > 0: clockwise (numbers at the index go down)
        const dir = d > 0 ? 1 : -1; lastDir = dir; num = (num - dir + 100) % 100;
        const right = dir === dirFor(step), diff = circ(num, combo[step]);
        const near = right ? clamp(1 - diff / 9, 0, 1) : 0; fb = Math.max(fb * 0.6, near);
        if (right && diff === 0) { SFX.gate(); gateHit = step; flash = 1; } else SFX.tick(near * 0.9);
        if (o.onTick) o.onTick();
      };
      const setNum = () => {
        if (circ(num, combo[step]) <= (o.tol || 0) && lastDir === dirFor(step)) { set.push(num); step++; SFX.pin(); flash = 1; if (step >= N) { SFX.safeOpen(); ctl.result = true; setTimeout(() => this._close(), 450); } }
        else { fails++; set = []; step = 0; SFX.slip(); flash = -1; }
      };
      const draw = () => {
        const W = cv.width, c = W / 2, R2 = W * 0.42; g.clearRect(0, 0, W, W);
        g.fillStyle = '#16181c'; g.beginPath(); g.arc(c, c, W * 0.49, 0, 7); g.fill();
        const rot = -num / 100 * Math.PI * 2; g.save(); g.translate(c, c); g.rotate(rot);
        g.fillStyle = flash > 0 ? `rgba(255,210,61,${0.15 + flash * 0.25})` : '#20242a'; g.beginPath(); g.arc(0, 0, R2, 0, 7); g.fill(); g.strokeStyle = '#c8ccd0'; g.lineWidth = W * 0.012; g.stroke();
        for (let k = 0; k < 100; k++) { const a = k / 100 * Math.PI * 2 - Math.PI / 2, l = k % 10 === 0 ? 0.13 : k % 5 === 0 ? 0.08 : 0.045; g.strokeStyle = '#e8e8e8'; g.lineWidth = k % 10 === 0 ? 3 : 1.5; g.beginPath(); g.moveTo(Math.cos(a) * R2 * 0.97, Math.sin(a) * R2 * 0.97); g.lineTo(Math.cos(a) * R2 * (0.97 - l), Math.sin(a) * R2 * (0.97 - l)); g.stroke(); if (k % 10 === 0) { g.save(); g.translate(Math.cos(a) * R2 * 0.72, Math.sin(a) * R2 * 0.72); g.rotate(a + Math.PI / 2); g.fillStyle = '#e8e8e8'; g.font = `bold ${W * 0.05}px Arial`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(k), 0, 0); g.restore(); } }
        g.fillStyle = '#8a8e94'; g.beginPath(); g.arc(0, 0, R2 * 0.28, 0, 7); g.fill(); g.fillStyle = '#5a5e64'; g.fillRect(-R2 * 0.05, -R2 * 0.42, R2 * 0.1, R2 * 0.3); g.restore();
        g.fillStyle = '#ffd23d'; g.beginPath(); g.moveTo(c, c - R2 - 4); g.lineTo(c - 12, c - R2 - 24); g.lineTo(c + 12, c - R2 - 24); g.fill();
        // contact meter (the stethoscope): a ring of bars that light up as the wheel pack nears a gate
        for (let k = 0; k < 24; k++) { const a = -Math.PI * 0.85 + k / 23 * Math.PI * 0.7, on = k / 23 <= fb; g.strokeStyle = on ? (fb > 0.97 ? '#6aff7a' : '#ffb03d') : 'rgba(255,255,255,.1)'; g.lineWidth = 6; g.beginPath(); g.arc(c, c, W * 0.475, a, a + 0.04); g.stroke(); }
        h3.textContent = (dirFor(step) > 0 ? 'TURN RIGHT ↻' : 'TURN LEFT ↺') + `  ·  ${step + 1} / ${N}`; big.textContent = String(num).padStart(2, '0');
        tip.innerHTML = set.map((s) => `<b style="color:#6aff7a">${String(s).padStart(2, '0')}</b>`).join(' – ') + (set.length < N ? (set.length ? ' – ' : '') + '<b style="color:#555">??</b>' : '') + (lastDir && lastDir !== dirFor(step) && !o.auto ? '<br><span class="warn">Wrong way — the wheels won\'t talk.</span>' : fails ? `<br><span style="color:#8a94a2">Slipped ${fails}×. Feel for the clunk.</span>` : '');
      };
      cv.addEventListener('pointerdown', (e) => { cv.setPointerCapture(e.pointerId); const r = cv.getBoundingClientRect(); drag = Math.atan2(e.clientY - r.top - r.height / 2, e.clientX - r.left - r.width / 2); });
      cv.addEventListener('pointermove', (e) => { if (drag === null || o.auto) return; const r = cv.getBoundingClientRect(), a = Math.atan2(e.clientY - r.top - r.height / 2, e.clientX - r.left - r.width / 2); let d = a - drag; if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; drag = a; accum += d / (Math.PI * 2) * 100; while (Math.abs(accum) >= 1) { const s = Math.sign(accum); turn(s); accum -= s; } });
      cv.addEventListener('pointerup', () => { drag = null; }); cv.addEventListener('pointercancel', () => { drag = null; });
      ctl.tick = (dt, keys, pad) => {
        flash = flash > 0 ? Math.max(0, flash - dt * 2.5) : Math.min(0, flash + dt * 2.5); fb = Math.max(0, fb - dt * 0.6);
        if (o.auto) { // the known combination: spin it in
          autoT -= dt; if (autoT <= 0 && autoStep < N) { const tgt = combo[autoStep], dir = dirFor(autoStep); if (circ(num, tgt) === 0 && lastDir === dir) { setNum(); autoStep++; autoT = 0.25; } else { turn(dir); autoT = 0.012; } }
          for (const k of keys) if (k.code === 'Escape') return ctl.onBack(); draw(); return;
        }
        for (const k of keys) { const c = k.code; if (c === 'Escape' || c === 'Backspace') return ctl.onBack(); if (c === 'ArrowRight' || c === 'KeyD') for (let i = 0; i < (k.shift ? 5 : 1); i++) turn(1); else if (c === 'ArrowLeft' || c === 'KeyA') for (let i = 0; i < (k.shift ? 5 : 1); i++) turn(-1); else if (c === 'Space' || c === 'Enter' || c === 'KeyF') setNum(); }
        if (pad.hit('b')) return ctl.onBack(); if (pad.hit('a')) setNum(); if (pad.hit('right')) turn(1); if (pad.hit('left')) turn(-1);
        if (pad.ax) { accum += pad.ax * dt * 40; while (Math.abs(accum) >= 1) { const s = Math.sign(accum); turn(s); accum -= s; } }
        draw();
      };
      ctl._state = () => ({ num, step, set: set.slice(), fails }); this._dialCtl = ctl; this._dialTurn = turn; this._dialSet = setNum;
      draw();
    });
  }

  // ---------------------------------------------------------------- alarm wiring. o: {wires:[{col,label}], perm, cut:[labels], bad:[labels]}
  wires(o) {
    return new Promise((res) => {
      const n = o.wires.length; let sel = 0; const cut = new Set();
      const ctl = { pause: false, result: null, done: (r) => res(r), onBack: () => { ctl.result = null; this._close(); } };
      const Wd = Math.min(520, Math.floor(window.innerWidth * 0.62)), Hd = Math.min(300, Math.floor(window.innerHeight * (window.innerHeight < 520 ? 0.6 : 0.46)));
      const root = this._show('shp-wiresw', `<div class="shp-h"><h2>ALARM PANEL</h2><div class="sub">Cover off. Trace the wires.</div></div><div class="shp-game"><canvas width="${Wd * 2}" height="${Hd * 2}" style="width:${Wd}px;height:${Hd}px"></canvas><div class="shp-side"><h3>BYPASS</h3><p>Cut <b style="color:#ffd23d">${o.cut.join('</b> and <b style="color:#ffd23d">')}</b>.<br><span class="warn">Never cut ${o.bad.join(' or ')}.</span></p><p class="st2"></p><p style="color:#8a94a2;font-size:12px">${G.input.lastDevice === 'pad' ? '▲▼ choose · Ⓐ cut · Ⓑ back off' : G.input.lastDevice === 'touch' ? 'Tap a wire to cut it.' : 'Click a wire, or <kbd>↑</kbd><kbd>↓</kbd> and <kbd>Space</kbd>. <kbd>1</kbd>–<kbd>6</kbd> by left terminal.'}</p><button class="shp-btn">Back off</button></div></div>`, ctl);
      const cv = root.querySelector('canvas'), g = cv.getContext('2d'), st = root.querySelector('.st2'); root.querySelector('.shp-side button').onclick = () => ctl.onBack();
      const W = cv.width, H = cv.height, ly = (i) => H * (0.12 + 0.76 * i / (n - 1)), lx = W * 0.1, rx = W * 0.86;
      // each wire wanders through two random control columns so the paths cross
      const paths = o.wires.map((w, i) => { const j = o.perm[i]; return { a: [lx, ly(i)], b: [rx, ly(j)], c1: [W * (0.3 + Math.random() * 0.12), ly((i + 2 + Math.floor(Math.random() * (n - 2))) % n)], c2: [W * (0.56 + Math.random() * 0.12), ly((j + 1 + Math.floor(Math.random() * (n - 1))) % n)] }; });
      const bez = (p, t) => { const u = 1 - t; return [u * u * u * p.a[0] + 3 * u * u * t * p.c1[0] + 3 * u * t * t * p.c2[0] + t * t * t * p.b[0], u * u * u * p.a[1] + 3 * u * u * t * p.c1[1] + 3 * u * t * t * p.c2[1] + t * t * t * p.b[1]]; };
      const doCut = (i) => { if (i < 0 || cut.has(i) || ctl.result) return; cut.add(i); SFX.snip(); const L2 = o.labels[o.perm[i]];
        if (o.bad.includes(L2)) { ctl.result = 'bad'; st.innerHTML = `<span class="warn">${L2} — tamper loop broken!</span>`; setTimeout(() => this._close(), 600); return; }
        const need = o.cut.every((c) => [...cut].some((k) => o.labels[o.perm[k]] === c)); if (need) { ctl.result = 'ok'; SFX.good(); st.innerHTML = '<b style="color:#6aff7a">Panel bypassed.</b>'; setTimeout(() => this._close(), 600); } };
      const draw = () => {
        g.clearRect(0, 0, W, H); g.fillStyle = '#c8c8be'; g.fillRect(0, 0, W, H); g.fillStyle = '#2a3a2a'; g.fillRect(W * 0.18, H * 0.04, W * 0.62, H * 0.92);
        for (let i = 0; i < n; i++) { g.fillStyle = '#5a5e64'; g.fillRect(lx - 30, ly(i) - 9, 30, 18); g.fillRect(rx, ly(i) - 9, 34, 18); g.fillStyle = '#f0f0e8'; g.font = `bold ${H * 0.05}px monospace`; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText(o.labels[i], rx + 40, ly(i)); g.textAlign = 'right'; g.fillStyle = '#202020'; g.fillText(String(i + 1), lx - 36, ly(i)); }
        paths.forEach((p, i) => { const w = o.wires[i]; g.strokeStyle = i === sel ? '#ffffff' : 'rgba(0,0,0,.6)'; g.lineWidth = i === sel ? 16 : 13; g.lineCap = 'round'; const draw1 = (t0, t1) => { g.beginPath(); for (let k = 0; k <= 30; k++) { const t = t0 + (t1 - t0) * k / 30, q = bez(p, t); if (k) g.lineTo(q[0], q[1]); else g.moveTo(q[0], q[1]); } g.stroke(); };
          const segs = cut.has(i) ? [[0, 0.47], [0.53, 1]] : [[0, 1]]; for (const s of segs) draw1(s[0], s[1]); g.strokeStyle = w.col; g.lineWidth = 9; for (const s of segs) draw1(s[0], s[1]); });
      };
      const pickAt = (mx, my) => { let best = -1, bd = 1e9; paths.forEach((p, i) => { for (let k = 0; k <= 40; k++) { const q = bez(p, k / 40), d = Math.hypot(q[0] - mx, q[1] - my); if (d < bd) { bd = d; best = i; } } }); return bd < W * 0.035 ? best : -1; };
      cv.addEventListener('pointerdown', (e) => { const r = cv.getBoundingClientRect(), i = pickAt((e.clientX - r.left) / r.width * W, (e.clientY - r.top) / r.height * H); if (i >= 0) { sel = i; doCut(i); draw(); } });
      cv.addEventListener('pointermove', (e) => { const r = cv.getBoundingClientRect(), i = pickAt((e.clientX - r.left) / r.width * W, (e.clientY - r.top) / r.height * H); if (i >= 0 && i !== sel) { sel = i; draw(); } });
      ctl.tick = (dt, keys, pad) => {
        for (const k of keys) { const c = k.code; if (c === 'Escape' || c === 'Backspace') return ctl.onBack(); if (c === 'ArrowDown' || c === 'KeyS') sel = (sel + 1) % n; else if (c === 'ArrowUp' || c === 'KeyW') sel = (sel - 1 + n) % n; else if (c === 'Space' || c === 'Enter' || c === 'KeyF') doCut(sel); else if (/^Digit[1-9]$/.test(c) && +c.slice(5) <= n) { sel = +c.slice(5) - 1; doCut(sel); } }
        if (pad.hit('b')) return ctl.onBack(); if (pad.hit('a')) doCut(sel); if (pad.hit('down')) sel = (sel + 1) % n; if (pad.hit('up')) sel = (sel - 1 + n) % n;
        if (o.timer) st.innerHTML = st.innerHTML.includes('bypassed') || st.innerHTML.includes('tamper') ? st.innerHTML : `<span class="warn">${o.timer()}</span>`;
        draw();
      };
      this._wireCut = (label) => { const i = o.perm.findIndex((j) => o.labels[j] === label); doCut(i); };
      draw();
    });
  }

  // ---------------------------------------------------------------- lock pins. o: {pins, picks():n, onBreak()}
  lockpick(o) {
    return new Promise((res) => {
      const N = o.pins; let pin = 0, t = Math.random() * 3, setH = [], miss = 0, flash = 0; const win = []; for (let i = 0; i < N; i++) win.push(0.25 + Math.random() * 0.5);
      const ctl = { pause: false, result: false, done: (r) => res(r), onBack: () => { ctl.result = false; this._close(); } };
      const Wd = Math.min(420, Math.floor(window.innerWidth * 0.55)), Hd = Math.min(250, Math.floor(window.innerHeight * (window.innerHeight < 520 ? 0.55 : 0.4)));
      const root = this._show('shp-lockw', `<div class="shp-h"><h2>BACK DOOR LOCK</h2><div class="sub">Tension on. Set each pin at the shear line.</div></div><div class="shp-game"><canvas width="${Wd * 2}" height="${Hd * 2}" style="width:${Wd}px;height:${Hd}px"></canvas><div class="shp-side"><h3></h3><p class="pk"></p><p style="color:#8a94a2;font-size:12px">${G.input.lastDevice === 'pad' ? 'Ⓐ lift the pin when it lines up · Ⓑ stop' : G.input.lastDevice === 'touch' ? 'Tap when the pin crosses the green line.' : '<kbd>Space</kbd> or click when the pin crosses the green line. <kbd>Esc</kbd> stops.'}</p><button class="shp-btn">Stop</button></div></div>`, ctl);
      const cv = root.querySelector('canvas'), g = cv.getContext('2d'), h3 = root.querySelector('h3'), pk = root.querySelector('.pk'); root.querySelector('.shp-side button').onclick = () => ctl.onBack();
      const W = cv.width, H = cv.height, pos = () => 0.5 + 0.45 * Math.sin(t * (2.2 + pin * 0.35));
      const press = () => {
        if (ctl.result) return; const p = pos();
        if (Math.abs(p - win[pin]) < 0.075) { setH.push(win[pin]); pin++; SFX.pin(); flash = 1; if (pin >= N) { ctl.result = true; SFX.good(); setTimeout(() => this._close(), 350); } }
        else { miss++; SFX.slip(); flash = -1; if (setH.length) { setH.pop(); pin--; } if (Math.random() < 0.3) { SFX.pickBreak(); if (o.onBreak) o.onBreak(); if (o.picks() <= 0) { ctl.result = false; pk.innerHTML = '<span class="warn">Last pick snapped.</span>'; setTimeout(() => this._close(), 700); } } }
      };
      cv.addEventListener('pointerdown', () => press());
      const draw = () => {
        g.clearRect(0, 0, W, H); g.fillStyle = '#b8a060'; g.fillRect(0, H * 0.12, W, H * 0.76); g.fillStyle = '#8a7440'; g.fillRect(0, H * 0.5, W, H * 0.38);
        const sw = W / (N + 1);
        for (let i = 0; i < N; i++) { const x = sw * (i + 0.8), y0 = H * 0.16, y1 = H * 0.84; g.fillStyle = '#2a2420'; g.fillRect(x, y0, sw * 0.5, y1 - y0); const sh = y0 + (y1 - y0) * win[i]; g.fillStyle = i === pin ? 'rgba(106,255,122,.9)' : 'rgba(106,255,122,.25)'; g.fillRect(x - 4, sh - (y1 - y0) * 0.075, sw * 0.5 + 8, (y1 - y0) * 0.15);
          const py = i < pin ? sh : i === pin ? y0 + (y1 - y0) * pos() : y1 - 20; g.fillStyle = i < pin ? '#ffd23d' : '#d8d8d0'; g.fillRect(x + 4, py - 8, sw * 0.5 - 8, 16); g.fillStyle = '#8a8e94'; g.fillRect(x + 6, py + 8, sw * 0.5 - 12, y1 - py - 8); }
        if (flash) { g.fillStyle = flash > 0 ? `rgba(106,255,122,${flash * 0.25})` : `rgba(255,60,40,${-flash * 0.3})`; g.fillRect(0, 0, W, H); }
        h3.textContent = `PIN ${Math.min(pin + 1, N)} / ${N}`; pk.textContent = `Picks left: ${o.picks()}` + (miss ? ` · slipped ${miss}×` : '');
      };
      ctl.tick = (dt, keys, pad) => { t += dt; flash = flash > 0 ? Math.max(0, flash - dt * 3) : Math.min(0, flash + dt * 3); for (const k of keys) { if (k.code === 'Escape' || k.code === 'Backspace') return ctl.onBack(); if (!k.repeat && (k.code === 'Space' || k.code === 'Enter' || k.code === 'KeyF' || k.code === 'ArrowUp')) press(); } if (pad.hit('b')) return ctl.onBack(); if (pad.hit('a')) press(); draw(); };
      this._lockState = () => ({ pin, pos: pos(), win: win[pin] }); this._lockPress = press;
      draw();
    });
  }

  // ---------------------------------------------------------------- keypad. o: {known, len, onKey}. resolves to the typed code or null
  keypad(o) {
    return new Promise((res) => {
      let code = '', sel = 4; const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', 'OK'];
      const ctl = { pause: false, result: null, done: (r) => res(r), onBack: () => { ctl.result = null; this._close(); } };
      const root = this._show('shp-kpw', `<div class="shp-h"><h2>ALARM KEYPAD</h2><div class="sub"></div></div><div class="shp-game"><div><div class="shp-lcd"></div><div class="shp-kp"></div></div><div class="shp-side"><h3>DISARM</h3><p class="kn"></p><p style="color:#8a94a2;font-size:12px">${G.input.lastDevice === 'pad' ? '✚ choose · Ⓐ press · Ⓑ back' : G.input.lastDevice === 'touch' ? '' : 'Type the digits, <kbd>Enter</kbd> to confirm, <kbd>Esc</kbd> to back away.'}</p><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="shp-btn pri" data-a="known" style="display:none"></button><button class="shp-btn" data-a="x">Back</button></div></div></div>`, ctl);
      root.querySelector('.sub').textContent = o.sub || ''; const lcd = root.querySelector('.shp-lcd'), kp = root.querySelector('.shp-kp'), kn = root.querySelector('.kn');
      kn.innerHTML = o.known ? `You know the code: <b style="color:#ffd23d;font-size:20px;letter-spacing:3px">${o.known}</b>` : 'You don\'t know the code. Three wrong tries and it goes off.';
      const kb = root.querySelector('[data-a=known]'); if (o.known) { kb.style.display = ''; kb.textContent = 'ENTER ' + o.known; kb.onclick = () => { code = o.known; submit(); }; }
      root.querySelector('[data-a=x]').onclick = () => ctl.onBack();
      const render = () => { lcd.textContent = (code + '____').slice(0, o.len || 4).split('').map((c) => (c === '_' ? '_' : '•')).join(''); kp.innerHTML = ''; keys.forEach((k, i) => { const b = el('button', i === sel ? 'sel' : '', k, kp); b.onclick = () => press(k); }); };
      const submit = () => { ctl.result = code; this._close(); };
      const press = (k) => { SFX.key(); if (o.onKey) o.onKey(); if (k === 'C') code = ''; else if (k === 'OK') { if (code.length) submit(); return; } else if (code.length < (o.len || 4)) { code += k; if (code.length === (o.len || 4)) { render(); setTimeout(submit, 220); return; } } render(); };
      ctl.tick = (dt, keysIn, pad) => {
        for (const k of keysIn) { if (k.code === 'Escape') return ctl.onBack(); if (/^Digit\d$/.test(k.code) || /^Numpad\d$/.test(k.code)) press(k.code.slice(-1)); else if (k.code === 'Backspace') { code = code.slice(0, -1); render(); } else if (k.code === 'Enter') press('OK'); else if (k.code === 'ArrowRight') { sel = (sel + 1) % 12; render(); } else if (k.code === 'ArrowLeft') { sel = (sel + 11) % 12; render(); } else if (k.code === 'ArrowDown') { sel = (sel + 3) % 12; render(); } else if (k.code === 'ArrowUp') { sel = (sel + 9) % 12; render(); } else if (k.code === 'Space') press(keys[sel]); }
        if (pad.hit('b')) return ctl.onBack(); if (pad.hit('a')) press(keys[sel]); if (pad.hit('right')) { sel = (sel + 1) % 12; render(); } if (pad.hit('left')) { sel = (sel + 11) % 12; render(); } if (pad.hit('down')) { sel = (sel + 3) % 12; render(); } if (pad.hit('up')) { sel = (sel + 9) % 12; render(); }
      };
      this._kpPress = press;
      render();
    });
  }
  close() { this._close(); }

  // ---------------------------------------------------------------- robbery HUD
  meter(id, label, v, text = '', col = '#ffb03d', pulse = false) { this.meters.set(id, { label, v, text, col, pulse, seen: true }); }
  _hud() {
    const P = G.player, show = G.hud && G.hud.visible && !G.hud.cinema && G.mode === 'play';
    // meters: rebuild only when the set of ids changes, patch values every frame
    const ids = []; for (const [id, m] of this.meters) { if (!m.seen) { this.meters.delete(id); continue; } ids.push(id); }
    const key = show ? ids.join('|') : '';
    if (key !== this._mk) { this._mk = key; this.hudEl.innerHTML = ''; this._mEls = {}; if (show) for (const id of ids) { const e = el('div', 'shp-m', '<b></b><div class="shp-bar"><i></i></div><span></span>', this.hudEl); this._mEls[id] = { e, b: e.firstChild, i: e.children[1].firstChild, s: e.children[2] }; } }
    if (show) for (const id of ids) { const m = this.meters.get(id), q = this._mEls[id]; if (!q) continue; if (q._l !== m.label) { q.b.textContent = m.label; q._l = m.label; } q.i.style.width = clamp(m.v, 0, 1) * 100 + '%'; q.i.style.background = m.col; if (q._t !== m.text) { q.s.textContent = m.text; q._t = m.text; } q.e.classList.toggle('pulse', !!m.pulse); }
    for (const m of this.meters.values()) m.seen = false;
    this.rec.classList.toggle('on', show && !!this.recOn); if (this.recOn && this._recTxt !== this.recOn) { this._recTxt = this.recOn; this.rec.lastChild.textContent = this.recOn; }
    this.lootEl.classList.toggle('on', show && !!this.lootTxt); if (this.lootTxt && this._lt !== this.lootTxt) { this._lt = this.lootTxt; this.lootEl.textContent = this.lootTxt; }
    const hint = show && !this.cur ? this.hint || '' : ''; if (hint !== this._h) { this._h = hint; this.hintEl.innerHTML = hint; this.hintEl.classList.toggle('on', !!hint); }
    const tset = show && G.isTouch && !this.cur ? this.touchSet || '' : ''; if (tset !== this._ts) { this._ts = tset; this.tb.classList.toggle('on', !!tset); for (const k in this.tbtn) this.tbtn[k].style.display = tset.includes(k) ? '' : 'none'; }
    void P;
  }
  takeTouch(id) { const v = !!this.touchHit[id]; this.touchHit[id] = false; return v; }
}
