// The gun-store counter's arsenal tabs, and the workshop behind it: pick an owned gun, turn it on the bench, buy and fit
// suppressors, magazines, optics, grips, lights and lasers, and refinish it. Prices go through the economy; everything
// fitted lives on the weapon in the combat inventory, which the save file carries.
import { G } from '../g.js';
import { el, clamp, fmtMoney } from '../util.js';
import { WEAPONS, ATTACH, SLOT_NAMES, FINISHES, FINISH_ORDER, statsFor, statBars } from '../entities/weapons.js';
import { renderWeapon, weaponIconHTML } from '../entities/weaponmodels.js';
import { GUN_STOCK, GUN_ARMOR } from '../game/shopdata.js';
import { SFX } from '../game/shopsfx.js';
import * as GL from './glyphs.js';

const CSS = `
.wks{width:min(980px,97vw)!important}
.wks .wk-b{display:flex;gap:12px;padding:10px 14px;min-height:0;flex:1;overflow:hidden}
.wks .wk-l{flex:none;width:210px;display:flex;flex-direction:column;gap:5px;overflow:auto;-webkit-overflow-scrolling:touch}
.wks .wk-l button{display:flex;align-items:center;gap:8px;text-align:left;padding:5px 8px;border-radius:9px;border:1px solid rgba(255,255,255,.1);background:rgba(255,255,255,.035);color:#eef1f5;font:700 13px var(--body)}
.wks .wk-l button.sel{border-color:var(--gold,#ffd23d);background:rgba(255,210,61,.1)}.wks .wk-l .wimg{width:64px;height:24px;flex:none}
.wks .wk-m{flex:1;display:flex;flex-direction:column;gap:8px;min-width:0;overflow:auto;-webkit-overflow-scrolling:touch}
.wks .wk-pv{position:relative;border-radius:12px;background:radial-gradient(ellipse at 50% 60%,#2a3038 0,#14171c 70%);height:190px;flex:none;touch-action:none;cursor:grab}
.wks .wk-pv canvas{width:100%;height:100%;display:block}
.wks .wk-pv .nm{position:absolute;left:12px;top:8px;font:400 24px/1 var(--head);letter-spacing:1.5px}.wks .wk-pv .mk{position:absolute;left:12px;top:34px;font:600 12px var(--body);color:#9aa3b0;letter-spacing:.6px;text-transform:uppercase}
.wks .wk-st{display:grid;grid-template-columns:repeat(3,1fr);gap:4px 14px;font:600 11px var(--body);color:#8a94a2;text-transform:uppercase;letter-spacing:.5px}
.wks .wk-st .bar2{height:5px;background:rgba(255,255,255,.1);border-radius:3px;margin-top:2px;overflow:hidden;position:relative}.wks .wk-st .bar2 i{display:block;height:100%;background:#ffb03d}.wks .wk-st .bar2 b{position:absolute;top:0;height:100%;background:#7ae07a}
.wks .wk-sl{display:flex;flex-direction:column;gap:6px}
.wks .wk-row{display:flex;align-items:center;gap:6px;flex-wrap:wrap}.wks .wk-row>span{flex:none;width:92px;font:700 12px var(--body);color:#9aa3b0;letter-spacing:.6px;text-transform:uppercase}
.wks .wk-c{padding:5px 9px;border-radius:8px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.04);color:#eef1f5;font:700 12.5px var(--body);display:flex;align-items:center;gap:6px}
.wks .wk-c small{font:600 11px var(--body);color:#ffd23d}.wks .wk-c.fit{background:rgba(122,224,122,.16);border-color:#7ae07a}.wks .wk-c.fit small{color:#7ae07a}.wks .wk-c.sel{outline:2px solid var(--gold,#ffd23d)}.wks .wk-c.no small{color:#ff8a7a}
.wks .wk-c i{width:14px;height:14px;border-radius:4px;display:inline-block;border:1px solid rgba(255,255,255,.3)}
.wks .wk-d{font:500 12.5px/1.3 var(--body);color:#aab3bf;min-height:32px}
@media (max-height:520px){.wks .wk-pv{height:120px}.wks .wk-l{width:150px}.wks .wk-l .wimg{width:44px;height:17px}.wks .wk-b{padding:6px 10px}}
`;
let _css = false;
const css = () => { if (_css) return; _css = true; const s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s); };

// ---------------------------------------------------------------- the counter's tabs
export function gunCounter(shops, I, tabs, byTab, price) {
  const P = G.player, cb = G.combat, lvl = G.economy.level();
  tabs.push({ id: 'side', label: 'Sidearms & melee' }, { id: 'long', label: 'Long guns' }, { id: 'heavy', label: 'Heavy & explosives' }, { id: 'a', label: 'Ammo & armour' }, { id: 'wk', label: 'Workshop' });
  const vouched = !!G.economy.flags.gunshop; // heavy weapons and explosives once Jax has vouched for you (story: Loose Threads)
  const item = (id, heavy = false) => {
    const w = WEAPONS[id], own = cb.has(id), story = heavy && !vouched, lock = story || lvl < (w.tier - 1), s = statsFor(id, null);
    const kind = w.melee ? 'Melee' : w.thrown ? 'Throwable' : w.proj ? 'Launcher' : w.stun ? 'Less-lethal' : `${w.clip}-round ${w.auto ? 'automatic' : w.pellets ? (w.pump ? 'pump action' : 'shotgun') : w.bolt ? 'bolt action' : 'semi-auto'}`;
    return { icon: weaponIconHTML(id) || '', name: w.name, desc: `${w.maker ? w.maker + ' · ' : ''}${kind}. ${w.desc || ''}`, price: own && !w.thrown ? 0 : price(w.price), label: own && !w.thrown ? 'OWNED' : story ? 'NEEDS A REFERENCE' : lock ? 'MORE REP' : null, disabled: (own && !w.thrown) || lock, tag: story ? 'Jax can vouch for you' : lock ? 'Rank ' + w.tier : w.thrown && own ? 'Have ' + cb.inv[id].ammo : null, bars: w.ranged ? statBars(s).slice(0, 4) : w.melee ? statBars(s) : null, onBuy: () => { cb.give(id, w.thrown ? 1 : (w.ammoPack || 0) * 2); shops._bought(I); } };
  };
  for (const t of ['side', 'long', 'heavy']) byTab[t] = () => GUN_STOCK[t].map((id) => item(id, t === 'heavy'));
  byTab.a = () => {
    const items = [{ name: 'Body armour', desc: 'Kevlar vest. Absorbs most of what hits your torso.', price: price(GUN_ARMOR.price), disabled: P.armor >= 100, tag: P.armor >= 100 ? 'Full' : null, onBuy: () => { P.armor = 100; shops._bought(I); } }];
    for (const id of Object.keys(WEAPONS)) { const w = WEAPONS[id]; if (!w.ranged || !cb.has(id) || !w.ammoPrice) continue; items.push({ name: `${w.name} ×${w.ammoPack}`, desc: `You have ${cb.inv[id].ammo + cb.inv[id].clip}.`, price: price(w.ammoPrice), onBuy: () => { cb.addAmmo(id, w.ammoPack); shops._bought(I); } }); }
    return items;
  };
  byTab.wk = () => [{ name: 'Open the workshop', desc: 'Suppressors, extended magazines, red dots and scopes, grips, lights, lasers and finishes, fitted on the bench while you wait.', price: 0, label: 'ENTER', close: true, onBuy: () => { setTimeout(() => openWorkshop(shops, I, price), 40); } }];
}

// ---------------------------------------------------------------- the workshop
export function openWorkshop(shops, I, price = (p) => p) {
  css();
  const ui = shops.ui, cb = G.combat;
  const guns = () => Object.keys(WEAPONS).filter((id) => cb.has(id) && WEAPONS[id].ranged && WEAPONS[id].model);
  let list = guns(); if (!list.length) { if (G.hud) G.hud.help('Buy a gun first. The workshop fits what you own.', 4); return; }
  let wi = Math.max(0, list.indexOf(cb.cur)), sel = 0, opts = [], yaw = 0.55, pitch = 0.22, drag = null, spin = 0, t = 0;
  if (I) I.shopping = true;
  const ctl = { pause: true, done: () => { if (I) I.shopping = false; }, onBack: () => ui._close() };
  const root = ui._show('shp-store wks', `<div class="shp-h"><h2>WORKSHOP</h2><div class="sub">${I && I.shop ? I.shop.name : 'Gunsmith'} · fitted while you wait</div><div class="cash"></div></div><div class="wk-b"><div class="wk-l"></div><div class="wk-m"><div class="wk-pv"><canvas width="560" height="190"></canvas><div class="nm"></div><div class="mk"></div></div><div class="wk-st"></div><div class="wk-sl"></div><div class="wk-d"></div></div></div><div class="shp-f"><span class="sp">${GL.live({ pad: '[[LB]][[RB]] weapon · [[DPAD]] choose · [[A]] buy / fit · [[B]] back', touch: 'Tap to buy or fit · drag the gun to turn it', kbm: '[[key:KeyQ]]/[[key:KeyE]] weapon · [[key:ArrowUp]][[key:ArrowDown]][[key:ArrowLeft]][[key:ArrowRight]] choose · [[key:Enter]] buy / fit · drag to turn · [[key:Escape]] back' })}</span><button class="pri">Done</button></div>`, ctl);
  root.querySelector('.shp-f button').onclick = () => ui._close();
  const L = root.querySelector('.wk-l'), cash = root.querySelector('.cash'), cv = root.querySelector('canvas'), st = root.querySelector('.wk-st'), sl = root.querySelector('.wk-sl'), desc = root.querySelector('.wk-d'), pv = root.querySelector('.wk-pv');
  const id = () => list[wi], it = () => cb.item(id());
  // turntable: drag to turn
  pv.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, yaw, pitch }; pv.setPointerCapture && pv.setPointerCapture(e.pointerId); });
  pv.addEventListener('pointermove', (e) => { if (!drag) return; yaw = drag.yaw + (e.clientX - drag.x) * 0.012; pitch = clamp(drag.pitch + (e.clientY - drag.y) * 0.008, -0.6, 0.9); spin = 0; });
  const up = () => { drag = null; }; pv.addEventListener('pointerup', up); pv.addEventListener('pointercancel', up);
  const draw = () => { const r = pv.getBoundingClientRect(), w = Math.max(200, Math.round(r.width || 560)), h = Math.max(100, Math.round(r.height || 190)); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; } const x = it(); renderWeapon(id(), x.mods, x.finish, w, h, { yaw, pitch }, cv); };
  const act = (o) => {
    const x = it();
    if (o.fin) { if (!x.fins[o.fin]) { const p = price(FINISHES[o.fin].price); if (p > G.player.money) { SFX.bad(); return; } G.economy.spend(p); x.fins[o.fin] = true; if (G.audio) G.audio.play('buy', 0.6); } else if (G.audio) G.audio.play('select', 0.5); cb.setFinish(id(), o.fin); render(); return; }
    const A = ATTACH[o.att];
    if (!x.own[o.att]) { const p = price(A.price); if (p > G.player.money) { SFX.bad(); return; } G.economy.spend(p); x.own[o.att] = true; if (G.audio) G.audio.play('buy', 0.6); }
    else if (G.audio) G.audio.play(x.mods[A.slot] === o.att ? 'switch' : 'select', 0.5);
    cb.fit(id(), o.att); render();
  };
  const render = () => {
    list = guns(); wi = clamp(wi, 0, list.length - 1); cash.textContent = fmtMoney(G.player.money);
    const W = WEAPONS[id()], x = it();
    L.innerHTML = ''; list.forEach((g, i) => { const b = el('button', i === wi ? 'sel' : '', `${weaponIconHTML(g) || ''}<span></span>`, L); b.lastChild.textContent = WEAPONS[g].name; b.onclick = () => { wi = i; sel = 0; render(); }; });
    root.querySelector('.nm').textContent = W.name; root.querySelector('.mk').textContent = (W.maker || '') + (x.finish !== 'factory' ? ' · ' + FINISHES[x.finish].name : '');
    // stats: fitted against bare
    const base = statBars(statsFor(id(), null)), now = statBars(cb.statOf(id()));
    st.innerHTML = now.map((b, i) => { const d = b[1] - base[i][1]; return `<div>${b[0]}<div class="bar2"><i style="width:${clamp(Math.min(b[1], base[i][1]), 0, 1) * 100}%"></i>${d > 0.005 ? `<b style="left:${clamp(base[i][1], 0, 1) * 100}%;width:${clamp(d, 0, 1) * 100}%"></b>` : d < -0.005 ? `<b style="left:${clamp(b[1], 0, 1) * 100}%;width:${clamp(-d, 0, 1) * 100}%;background:#ff7a6a"></b>` : ''}</div></div>`; }).join('');
    // slots and finishes as a flat list of options (keyboard and pad walk it)
    opts = []; sl.innerHTML = '';
    const att = W.attach || {};
    for (const slot of ['muzzle', 'mag', 'optic', 'under', 'rail']) {
      const ids = att[slot]; if (!ids || !ids.length) continue;
      const row = el('div', 'wk-row', `<span>${SLOT_NAMES[slot]}</span>`, sl);
      if (slot === 'optic' && W.optic) el('div', 'wk-c', `Built-in ${ATTACH[W.optic].name}`, row).style.opacity = 0.6;
      for (const a of ids) { if (slot === 'optic' && a === W.optic) continue; const o = { att: a, slot }, owned = x.own[a], fitted = x.mods[slot] === a, p = price(ATTACH[a].price), i = opts.length; opts.push(o); const c = el('button', 'wk-c' + (fitted ? ' fit' : '') + (i === sel ? ' sel' : '') + (!owned && p > G.player.money ? ' no' : ''), `${ATTACH[a].name}<small></small>`, row); c.lastChild.textContent = fitted ? 'FITTED' : owned ? 'FIT' : fmtMoney(p); c.onclick = () => { sel = i; act(o); }; c.onpointerenter = () => { desc.textContent = ATTACH[a].desc; }; }
    }
    const fr = el('div', 'wk-row', '<span>Finish</span>', sl);
    for (const f of FINISH_ORDER) { const F = FINISHES[f], o = { fin: f }, owned = x.fins[f], on = x.finish === f, p = price(F.price), i = opts.length; opts.push(o); const c = el('button', 'wk-c' + (on ? ' fit' : '') + (i === sel ? ' sel' : '') + (!owned && p > G.player.money ? ' no' : ''), `<i style="background:${F.c != null ? '#' + F.c.toString(16).padStart(6, '0') : 'linear-gradient(135deg,#222,#555)'}"></i>${F.name}<small></small>`, fr); c.lastChild.textContent = on ? 'ON' : owned || !F.price ? '' : fmtMoney(p); c.onclick = () => { sel = i; act(o); }; }
    if (!Object.keys(att).length) el('div', 'wk-d', 'Nothing bolts onto this one. A finish, though.', sl);
    const o = opts[sel]; desc.textContent = o ? (o.att ? ATTACH[o.att].desc : FINISHES[o.fin].name + (FINISHES[o.fin].price ? ' finish.' : ' — as it left the factory.')) : W.desc || '';
    draw();
  };
  ctl.tick = (dt, keys, pad) => {
    t += dt; if (!drag) { spin += dt; if (spin > 2.5) yaw += dt * 0.35; }
    if (Math.floor(t * 20) !== Math.floor((t - dt) * 20)) draw();
    const n = opts.length, step = (d) => { wi = (wi + d + list.length) % list.length; sel = 0; render(); if (G.audio) G.audio.play('tick', 0.3); };
    for (const k of keys) { const c = k.code; if (c === 'Escape' || c === 'Backspace') return ui._close(); if (c === 'KeyQ' || c === 'PageUp') step(-1); else if (c === 'KeyE' || c === 'Tab' || c === 'PageDown') step(1); else if (c === 'ArrowRight' || c === 'KeyD') { sel = Math.min(n - 1, sel + 1); render(); } else if (c === 'ArrowLeft' || c === 'KeyA') { sel = Math.max(0, sel - 1); render(); } else if (c === 'ArrowDown' || c === 'KeyS') { sel = Math.min(n - 1, sel + 3); render(); } else if (c === 'ArrowUp' || c === 'KeyW') { sel = Math.max(0, sel - 3); render(); } else if (c === 'Enter' || c === 'Space' || c === 'KeyF') { if (opts[sel]) act(opts[sel]); } }
    if (pad.hit('b')) return ui._close(); if (pad.hit('a') && opts[sel]) act(opts[sel]); if (pad.hit('rb')) step(1); if (pad.hit('lb')) step(-1);
    if (pad.hit('right')) { sel = Math.min(n - 1, sel + 1); render(); } if (pad.hit('left')) { sel = Math.max(0, sel - 1); render(); } if (pad.hit('down')) { sel = Math.min(n - 1, sel + 3); render(); } if (pad.hit('up')) { sel = Math.max(0, sel - 3); render(); }
  };
  render();
  return ctl;
}
// playtests: open the bench without walking into a store
G.openWorkshop = (I = null) => openWorkshop(G.shops, I);
