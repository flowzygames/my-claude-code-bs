// Menus: main menu, pause menu (map / brief / inventory / stats / settings / controls), shop dialogs, result screens.
import { G } from '../g.js';
import { el, fmtMoney, clamp, dist2 } from '../util.js';
import * as M from '../world/map.js';
import { WorldMap } from './worldmap.js';
import { WEAPONS, WEAPON_ORDER } from '../entities/combat.js';
import { OUTFITS } from '../entities/player.js';
import { STATIONS } from '../engine/audio.js';
import * as GL from './glyphs.js';
import { SaveUI } from './saveui.js';

const CONTROLS = [['Move', 'W A S D'], ['Look / aim', 'Mouse · Arrow keys'], ['Sprint (stamina)', 'Shift'], ['Jump · Vault · Handbrake', 'Space'], ['Dodge roll', 'Z · Space while aiming'], ['Take / leave cover', 'Q'], ['Enter / exit · Interact', 'F or E'], ['Fire · Punch (3-hit combo)', 'Left mouse · K'], ['Aim (hold or toggle)', 'Right mouse · X'], ['Reload', 'R'], ['Weapon wheel (slow motion)', 'Hold Tab'], ['Next weapon', 'Mouse wheel · 1–8'], ['Shoulder swap · Car camera', 'V'], ['Drive', 'W A S D / Arrows'], ['Wheelie (bike)', 'Shift'], ['Horn / Siren', 'H'], ['Radio station · Talk to somebody (on foot)', 'T'], ['Look behind', 'C'], ['Phone', 'N'], ['Start side job · Provoke somebody (on foot)', 'G'], ['Map', 'M'], ['Pause', 'Esc or P'], ['Skip dialogue', 'Enter / Backspace']];

export class Menus {
  constructor() {
    const ui = document.getElementById('ui');
    this.loading = el('div', 'loading', '<div class="ld1">STATE OF CORRUPTION</div><div class="ld2">Building Port Valencia</div>', ui);
    this.main = el('div', 'screen mainmenu', `<div class="mm-wrap"><div class="logo"><div class="l1">STATE <span>OF</span></div><div class="l2">CORRUPTION</div><div class="l3">Port Valencia · 2026</div></div><div class="mm-items"></div></div><div class="mm-foot">AN ORIGINAL OPEN-WORLD CRIME STORY</div><div class="mm-hint"></div>`, ui);
    this.modal = el('div', 'modal', '<div class="panel"></div>', ui);
    this.panel = this.modal.firstChild;
    this.result = el('div', 'result', '', ui);
    this.card = el('div', 'title-card', '<div class="tc1"></div><div class="tc2"></div>', ui);
    this.credits = el('div', 'credits', '', ui);
    this.mcard = el('div', 'mcard', '<div class="mc0"></div><div class="mc1"></div><div class="mc2"></div>', ui);
    this.skipBtn = el('button', 'skip', 'SKIP ▸', ui);
    // touch: tap anywhere during a cutscene to move to the next line
    ui.addEventListener('pointerdown', (e) => { if (G.mode === 'cutscene' && e.pointerType !== 'mouse' && G.missions && G.missions.ctx && !(e.target.closest && e.target.closest('button'))) G.missions.ctx.tap = true; });
    this.open = null; this.tab = 'map'; this.onClose = null; this.shop = null; this.resultT = 0;
    this.wmap = G.worldmap = new WorldMap(); // pause map (worldmap.js)
    this.saves = G.saveui = new SaveUI(this); // Save Game / Load Game (saveui.js)
    this.modal.addEventListener('pointerdown', (e) => { if (e.target === this.modal && this.open !== 'result') this.close(); });
    window.addEventListener('keydown', (e) => {
      if (e.code !== 'Escape' && e.target && /INPUT|TEXTAREA/.test(e.target.tagName || '')) return; // typing a save code is just typing
      if (e.code === 'Escape' || (e.code === 'KeyP' && this.open === 'pause')) { if (this.open && this.open !== 'main') { this.close(); e.stopImmediatePropagation(); this._ate = G.frame; } }
      if (e.code === 'KeyM' && this.open === 'pause') { this.close(); this._ate = G.frame; }
    }, true);
    document.addEventListener('pointerover', (e) => { if (e.target.closest && e.target.closest('.mi,.btn,.tab,button.item,.co')) { if (this._hov !== e.target && G.audio) G.audio.play('hover', 0.4); this._hov = e.target; } });
    document.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('.mi,.btn,.tab,button.item')) if (G.audio) G.audio.play('click', 0.5); });
  }
  hideLoading() { this.loading.style.opacity = 0; setTimeout(() => this.loading.remove(), 900); }

  // ---------------------------------------------------------------- main menu
  showMain() {
    this.open = 'main'; this.main.classList.add('on'); G.input.setUiMode(true); G.mode = 'menu';
    const items = this.main.querySelector('.mm-items'); items.innerHTML = '';
    const has = G.save && G.save.exists();
    const add = (label, fn, small = '', dis = false) => { const b = el('button', 'mi', label + (small ? `<small>${small}</small>` : ''), items); if (dis) b.disabled = true; b.onclick = fn; return b; };
    if (has) add('CONTINUE', () => { this.hideMain(); G.story.continueGame(); }, G.save.summary());
    add('LOAD GAME', () => this.saves.open('load', 'main'), has ? '' : 'or enter a save code');
    const start = () => { this._confirmNew = false; if (G.padnav && G.padnav.confirmOpen) G.padnav._confirmDone(false); this.hideMain(); G.story.newGame(); };
    add('NEW GAME', () => { if (!has || this._confirmNew) { start(); return; } this._confirmNew = true; if (!G.padnav) { this.showMain(); return; } G.padnav.confirm({ title: 'START A NEW GAME?', text: 'A new story starts from the beginning. Your autosave is replaced as you play; saves in your numbered slots are kept.', yes: 'Start over', no: 'Cancel' }).then((ok) => { if (!this._confirmNew) return; this._confirmNew = false; if (ok) start(); }); }, has && this._confirmNew && !G.padnav ? 'Replaces the autosave — click again' : ''); // confirmation dialog (padnav.js)
    add('SETTINGS', () => this.openPanel('settings', true));
    add('CONTROLS', () => this.openPanel('controls', true));
    add('CREDITS', () => this.openPanel('credits', true));
    this.main.querySelector('.mm-hint').innerHTML = G.padnav ? G.padnav.titleHint() : G.isTouch ? 'Touch controls enabled · Landscape recommended' : 'Keyboard + mouse · Gamepad supported'; // device-aware, with the embedded-page controller notice
    if (G.audio) G.audio.setMusic('menu');
  }
  hideMain() { this.main.classList.remove('on'); this.open = null; G.input.setUiMode(false); }

  // ---------------------------------------------------------------- generic panel
  _show() { this.modal.classList.add('on'); G.input.setUiMode(true); }
  close() {
    if (!this.open || this.open === 'main') return;
    const was = this.open; this.wmap.unmount(); this.saves.on = false; this.modal.classList.remove('on'); this.open = this.fromMain ? 'main' : null;
    if (was === 'pause' || was === 'shop') { G.paused = false; }
    if (!this.fromMain) G.input.setUiMode(false); this.fromMain = false;
    if (this.onClose) { const f = this.onClose; this.onClose = null; f(); }
    if (G.save) G.save.saveSettings();
  }
  pause(tab = null) {
    if (this.open || G.mode !== 'play' || (G.hud && G.hud.fadeV > 0.5)) return;
    if (this._ate === G.frame) return;
    this.open = 'pause'; G.paused = true; if (tab) this.tab = tab; this._show(); this.renderPause();
  }
  openPanel(kind, fromMain = false) { this.panel.classList.remove('wide'); this.fromMain = fromMain; this.open = 'panel'; this._show(); this.panel.innerHTML = `<div class="ph"><h2>${kind.toUpperCase()}</h2></div><div class="pb"></div><div class="pf"><button class="btn pri">Back</button></div>`; this.panel.querySelector('.btn').onclick = () => this.close(); const pb = this.panel.querySelector('.pb'); if (kind === 'settings') this._settings(pb); else if (kind === 'controls') this._controls(pb); else this._credits(pb); }
  renderPause() {
    this.wmap.unmount(); this.saves.on = false; this.panel.classList.remove('wide');
    const tabs = [['map', 'MAP'], ['brief', 'BRIEF'], ['inv', 'INVENTORY'], ['stats', 'STATS'], ['settings', 'SETTINGS'], ['controls', 'CONTROLS']];
    this.panel.innerHTML = `<div class="ph"><h2>PAUSED</h2><div class="sub">${G.economy.title()} · Day ${G.sky.dayCount} · ${G.sky.clock}</div><div class="cash">${fmtMoney(G.player.money)}</div></div><div class="tabs"></div><div class="pb"></div><div class="pf"><button class="btn" data-a="menu">Main menu</button><button class="btn" data-a="load">Load game</button><button class="btn" data-a="save">Save game</button><button class="btn pri" data-a="resume">Resume</button></div>`;
    const tb = this.panel.querySelector('.tabs');
    for (const [id, label] of tabs) { const b = el('button', 'tab' + (this.tab === id ? ' on' : ''), label, tb); b.onclick = () => { this.tab = id; this.renderPause(); }; }
    this.panel.querySelector('[data-a=resume]').onclick = () => this.close();
    this.panel.querySelector('[data-a=save]').onclick = () => this.saves.open('save', 'pause');
    this.panel.querySelector('[data-a=load]').onclick = () => this.saves.open('load', 'pause');
    // leaving for the title screen keeps what was done since the last autosave, when it is safe to save
    this.panel.querySelector('[data-a=menu]').onclick = () => { G.paused = false; const ok = G.save.canAutoQuit(); if (ok) G.save.save(true); this.close(); G.story.quitToMenu(); };
    const pb = this.panel.querySelector('.pb');
    ({ map: () => this._map(pb), brief: () => this._brief(pb), inv: () => this._inv(pb), stats: () => this._stats(pb), settings: () => this._settings(pb), controls: () => this._controls(pb) })[this.tab]();
  }
  // the map tab: a full-screen 3D map under the pause bars (worldmap.js)
  _map(pb) { this.wmap.mount(pb, this.panel, this.modal); }
  _brief(pb) {
    const st = G.story, ms = G.missions;
    let h = '<div class="brief">';
    if (ms.active) h += `<h3 class="sec">Current job — ${ms.active.title}</h3><p class="q">${G.hud.objText || 'In progress.'}</p>`;
    h += `<h3 class="sec">The story so far</h3>`;
    for (const line of st.recap()) h += `<p>${line}</p>`;
    h += `<h3 class="sec">Next lead</h3><p class="q">${st.nextLead()}</p>`;
    if (st.news && st.news.length) { h += `<h3 class="sec">Headlines</h3>`; for (const n of st.news.slice(-4).reverse()) h += `<p class="news"><b>${n[0]}</b> ${n[1]}</p>`; }
    h += `<h3 class="sec">Who trusts you</h3>`;
    for (const [k, name, col] of [['saint', 'SAINT HALE', '#ff5a8a'], ['okafor', 'DET. OKAFOR', '#5a9bff'], ['petrov', 'PETROV', '#b8e06a'], ['rosa', 'ROSA', '#ffd9a0']]) { const v = clamp(st.trust[k] || 0, -100, 100); h += `<div class="trust"><span style="color:${col}">${name}</span><div class="statbar"><i style="width:${(v + 100) / 2}%;background:${col}"></i></div><span>${v > 0 ? '+' : ''}${v}</span></div>`; }
    h += '</div>'; pb.innerHTML = h;
  }
  _inv(pb) {
    const c = G.combat, P = G.player, eco = G.economy;
    let h = '<h3 class="sec">Weapons</h3><div class="grid">';
    for (const id of WEAPON_ORDER) { if (!c.has(id)) continue; const w = WEAPONS[id], it = c.inv[id]; h += `<div class="item owned"><h4>${w.icon || ''} ${w.name}</h4><p>${w.ranged ? `${it.clip} in clip · ${it.ammo} reserve` : w.thrown ? `${it.ammo} carried` : 'Melee'}</p></div>`; }
    h += '</div><h3 class="sec">Wardrobe</h3><div class="grid">';
    for (const id of P.outfits) { const o = OUTFITS[id]; h += `<div class="item ${P.outfit === id ? 'owned' : ''}"><h4>${o.name}</h4><div class="swatch"><i style="background:#${(o.jacket || o.shirt).toString(16).padStart(6, '0')}"></i><i style="background:#${o.shirt.toString(16).padStart(6, '0')}"></i><i style="background:#${o.pants.toString(16).padStart(6, '0')}"></i></div>${P.outfit === id ? '<span class="tag">Wearing</span>' : ''}</div>`; }
    h += '</div><h3 class="sec">Property &amp; business</h3><div class="grid">';
    const owned = eco.ownedList(); if (!owned.length) h += '<div class="item"><p>You own nothing but the clothes on your back. Yet.</p></div>';
    for (const o of owned) h += `<div class="item owned"><h4>${o.name}</h4><p>${o.desc}</p>${o.income ? `<div class="price">+${fmtMoney(o.income)}/day</div>` : ''}</div>`;
    h += '</div><h3 class="sec">Garage</h3><div class="grid">';
    if (!eco.garage.length) h += '<div class="item"><p>No vehicles stored. Buy one at Apex Motors, or park a stolen one at a safehouse.</p></div>';
    for (const g of eco.garage) h += `<div class="item owned"><h4>${g.name}</h4><p>${g.cls}</p></div>`;
    pb.innerHTML = h + '</div>';
  }
  _stats(pb) {
    const S = G.story, E = G.economy, P = G.player, c = G.combat.stats, pol = G.police.stat;
    const rows = [[E.title(), 'Reputation'], [E.rep + ' / ' + E.nextRep(), 'Rep to next rank'], [S.progressPct() + '%', 'Story complete'], [fmtMoney(E.stat.earned), 'Total earned'], [fmtMoney(E.stat.spent), 'Total spent'], [(P.statDist / 1000).toFixed(1) + ' km', 'Distance travelled'], [c.kills, 'Enemies dropped'], [c.shots ? Math.round(c.hits / c.shots * 100) + '%' : '—', 'Accuracy'], [c.headshots, 'Headshots'], [pol.maxStars + ' ★', 'Highest wanted level'], [pol.evaded, 'Times you lost the heat'], [pol.busts, 'Times arrested'], [G.activities.stat.jobs, 'Side jobs done'], [G.activities.ledgersFound() + ' / ' + G.activities.ledgerTotal(), 'Ledger pages found'], [G.activities.stuntsDone() + ' / ' + G.world.stuntRamps.length, 'Stunt jumps'], [E.ownedList().length, 'Properties owned']];
    if (G.shops) rows.push(...G.shops.statRows());
    pb.innerHTML = '<div class="stats">' + rows.map((r) => `<div class="stat"><b>${r[0]}</b><span>${r[1]}</span></div>`).join('') + '</div>';
  }
  _settings(pb) {
    const s = G.settings; const rows = el('div', 'rows', '', pb);
    const slider = (label, key, min, max, step, fmt) => { const r = el('div', 'row', `<label>${label}</label><input type="range" min="${min}" max="${max}" step="${step}" value="${s[key]}"><span class="val">${fmt(s[key])}</span>`, rows); const i = r.querySelector('input'); i.oninput = () => { s[key] = parseFloat(i.value); r.querySelector('.val').textContent = fmt(s[key]); if (G.audio) G.audio.applyVolumes(); }; };
    const seg = (label, key, opts, cb) => { const r = el('div', 'row', `<label>${label}</label><div class="seg"></div>`, rows); const sg = r.querySelector('.seg'); for (const [v, t] of opts) { const b = el('button', s[key] === v ? 'on' : '', t, sg); b.onclick = () => { s[key] = v; [...sg.children].forEach((c) => c.classList.remove('on')); b.classList.add('on'); if (cb) cb(v); }; } };
    const pct = (v) => Math.round(v * 100) + '%';
    seg('Graphics quality', 'quality', [['auto', 'Auto'], ['lite', 'Lite'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['ultra', 'Ultra'], ['handheld', 'Handheld']], () => { note.style.display = ''; });
    if (!s.perfMode) s.perfMode = 'balanced';
    seg('Frame rate', 'perfMode', [['performance', 'Performance'], ['balanced', 'Balanced'], ['quality', 'Quality']], (v) => { if (G.gfx && G.gfx.setPerfMode) G.gfx.setPerfMode(v); });
    const note = el('div', 'row', '<label style="color:var(--amber)">Quality changes apply after a restart.</label><button class="btn">Restart now</button>', rows); note.style.display = 'none'; note.querySelector('button').onclick = () => { G.save.saveSettings(); location.reload(); };
    slider('Master volume', 'master', 0, 1, 0.05, pct); slider('Music &amp; radio', 'music', 0, 1, 0.05, pct); slider('Effects', 'sfx', 0, 1, 0.05, pct); slider('Voices', 'voice', 0, 1, 0.05, pct);
    slider('Look sensitivity', 'sens', 0.3, 2.5, 0.05, (v) => v.toFixed(2) + '×');
    slider('Aim sensitivity (scoped)', 'aimSens', 0.3, 1.5, 0.05, (v) => v.toFixed(2) + '×');
    slider('Field of view', 'fov', 50, 80, 1, (v) => Math.round(v) + '°');
    seg('Aim assist', 'aimAssist', [['auto', 'Auto'], ['off', 'Off'], ['light', 'Light'], ['strong', 'Strong']]);
    seg('Aim button', 'aimToggle', [[false, 'Hold'], [true, 'Toggle']]);
    if (G.isTouch) slider('Touch look speed', 'touchSens', 0.4, 2.5, 0.05, (v) => v.toFixed(2) + '×');
    seg('Minimap', 'radarNorth', [[false, 'Rotating'], [true, 'North up']]); seg('Minimap tilt', 'radarTilt', [[false, 'Flat'], [true, '3D tilt']]);
    seg('Invert vertical look', 'invertY', [[false, 'Off'], [true, 'On']]); seg('Camera shake', 'shake', [[true, 'On'], [false, 'Off']]); seg('Car radio', 'radio', [[true, 'On'], [false, 'Off']]);
    if (G.gfxRows) G.gfxRows(rows, { seg }); // frame cap, performance overlay, live render / screen resolution and fps (handheld.js)
    if (G.padnav) G.padnav.settingsRows(rows, { slider, seg }); // controller, rumble, sticks, remapping, handheld mode
  }
  _controls(pb) {
    let h = '<div class="keys">' + CONTROLS.map((c) => `<div><span>${c[0]}</span><b>${c[1]}</b></div>`).join('') + '</div>';
    h += '<h3 class="sec">Laptop trackpad</h3><p style="color:#cfd5dd;font:500 16px var(--body)">Arrow keys turn and tilt the camera on foot. Set Aim button to Toggle in Settings so a two-finger tap raises the gun; X aims and K fires. Aim assist Auto gives a light pull whenever the mouse is not captured.</p>';
    h += '<h3 class="sec">Touch</h3><p style="color:#cfd5dd;font:500 16px var(--body)">Left thumb moves and steers. Drag anywhere on the right to look. AIM toggles aiming, JUMP becomes ROLL while aiming, COVER snaps you to the nearest wall or car. Tap WPN for the next weapon or hold it for the wheel and slide toward a weapon.</p>';
    h += GL.controlsHTML(); // the controller layout from the current bindings, in the connected pad's glyphs
    if (G.padnav) h += G.padnav.noticeHTML();
    pb.innerHTML = h;
  }
  _credits(pb) { pb.innerHTML = `<div class="brief"><p class="q">STATE OF CORRUPTION is an original work. Port Valencia, its people, brands and radio stations are fictional.</p><p>Every building, vehicle, character, texture and sound in this game is generated procedurally at start-up — there are no image, model or audio files.</p><p>Rendered with three.js. Radio performed live by four tireless oscillators.</p><h3 class="sec">Stations</h3>${STATIONS.map((s) => `<p><b style="color:#7ad0ff">${s.name}</b> — ${s.tracks.join(' · ')}</p>`).join('')}</div>`; }

  // ---------------------------------------------------------------- shops
  // spec: {title, sub, tabs?:[{id,label}], items:(tab)=>[{name,desc,price,owned,locked,tag,stats,swatch,onBuy,label}], onClose}
  openShop(spec) {
    if (this.open) return; this.open = 'shop'; this.shop = spec; this.shopTab = spec.tabs ? spec.tabs[0].id : null; G.paused = true; this._show(); this.onClose = spec.onClose || null; this.renderShop();
  }
  renderShop() {
    const sp = this.shop, P = G.player;
    this.panel.innerHTML = `<div class="ph"><h2>${sp.title}</h2><div class="sub">${sp.sub || ''}</div><div class="cash">${fmtMoney(P.money)}</div></div>${sp.tabs ? '<div class="tabs"></div>' : ''}<div class="pb"><div class="grid"></div></div><div class="pf"><button class="btn pri">Leave</button></div>`;
    this.panel.querySelector('.pf .btn').onclick = () => this.close();
    if (sp.tabs) { const tb = this.panel.querySelector('.tabs'); for (const t of sp.tabs) { const b = el('button', 'tab' + (this.shopTab === t.id ? ' on' : ''), t.label, tb); b.onclick = () => { this.shopTab = t.id; this.renderShop(); }; } }
    const grid = this.panel.querySelector('.grid');
    for (const it of sp.items(this.shopTab)) {
      const can = !it.locked && !it.disabled && (it.price || 0) <= P.money;
      const b = el('button', 'item' + (it.owned ? ' owned' : '') + (it.locked ? ' locked' : ''), `<h4>${it.name}</h4><p>${it.desc || ''}</p>${it.stats ? it.stats.map((s) => `<div class="statrow"><span>${s[0]}</span><div class="statbar"><i style="width:${clamp(s[1], 0, 1) * 100}%"></i></div></div>`).join('') : ''}${it.swatch ? `<div class="swatch">${it.swatch.map((c) => `<i style="background:#${c.toString(16).padStart(6, '0')}"></i>`).join('')}</div>` : ''}<div class="price" style="${!can && !it.owned && !it.locked ? 'color:#ff8a7a' : ''}">${it.label || (it.price ? fmtMoney(it.price) : 'FREE')}</div>${it.locked ? `<span class="tag lock">${it.locked}</span>` : it.tag ? `<span class="tag">${it.tag}</span>` : ''}`, grid);
      b.onclick = () => {
        if (it.locked || it.disabled) { if (G.audio) G.audio.play('deny', 0.5); return; }
        if ((it.price || 0) > P.money) { if (G.audio) G.audio.play('deny', 0.5); b.querySelector('.price').textContent = 'NOT ENOUGH CASH'; return; }
        const r = it.onBuy ? it.onBuy() : true; if (r === false) { if (G.audio) G.audio.play('deny', 0.5); return; }
        if (it.price) { G.economy.spend(it.price); if (G.save) G.save.touch(); } if (G.audio) G.audio.play(it.price ? 'buy' : 'select', 0.6);
        if (it.close) this.close(); else this.renderShop();
      };
    }
  }

  // ---------------------------------------------------------------- results & titles
  passed(title, rewards = {}, note = '') {
    const r = this.result; r.className = 'result pass on'; this.resultT = 6; this.open = this.open || null;
    const rows = []; if (rewards.cash) rows.push(['Payout', rewards.cash, '$', '#9fe38a']); if (rewards.rep) rows.push(['Reputation', rewards.rep, '+', '#ffd23d']);
    r.innerHTML = `<div class="rband"><div class="rk">Mission passed</div><div class="rt">${title}</div></div><div class="rn">${note}</div><div class="rr">${rows.map((w, i) => `<div style="animation-delay:${0.5 + i * 0.25}s"><span>${w[0]}</span><b style="color:${w[3]}" data-v="${w[1]}" data-p="${w[2]}">0</b></div>`).join('')}${rewards.extra ? `<div style="animation-delay:${0.5 + rows.length * 0.25}s"><span>${rewards.extra[1]}</span><b style="color:#7ad0ff">${rewards.extra[0]}</b></div>` : ''}</div>`;
    r.style.pointerEvents = 'none'; if (G.audio) G.audio.play('pass', 0.7);
    // count the rewards up
    const bs = [...r.querySelectorAll('b[data-v]')], t0 = performance.now() + 550;
    const tick = (now) => { const k = clamp((now - t0) / 900, 0, 1), e = 1 - (1 - k) ** 3; for (const b of bs) { const v = Math.round(+b.dataset.v * e); b.textContent = b.dataset.p === '$' ? fmtMoney(v) : '+' + v; } if (k < 1 && r.classList.contains('on')) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  }
  failed(title, reason, onRetry, onQuit) {
    const r = this.result; r.className = 'result fail on'; this.resultT = 0; this.open = 'result'; G.paused = true; G.input.setUiMode(true); r.style.pointerEvents = 'auto';
    r.innerHTML = `<div class="rband"><div class="rk">${title}</div><div class="rt">MISSION FAILED</div></div><div class="rn">${reason}</div><div class="rbtns"><button class="btn pri" data-a="r">Retry ${GL.live({ kbm: '[[key:Enter]]', pad: '', touch: '' })}</button><button class="btn" data-a="q">Walk away ${GL.live({ kbm: '[[key:Escape]]', pad: '[[B]]', touch: '' })}</button></div>`;
    if (G.audio) G.audio.play('fail', 0.6);
    const key = (e) => { if (e.code === 'Enter' || e.code === 'KeyR') { e.preventDefault(); e.stopImmediatePropagation(); done(onRetry); } else if (e.code === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); done(onQuit); } };
    const done = (f) => { window.removeEventListener('keydown', key, true); r.classList.remove('on'); this.open = null; G.paused = false; G.input.setUiMode(false); f(); };
    window.addEventListener('keydown', key, true);
    r.querySelector('[data-a=r]').onclick = () => done(onRetry); r.querySelector('[data-a=q]').onclick = () => done(onQuit);
  }
  titleCard(t1, t2 = '', clear = false) { const c = this.card; c.querySelector('.tc1').textContent = t1; c.querySelector('.tc2').textContent = t2; c.className = 'title-card on' + (clear ? ' clear' : ''); void c.offsetWidth; c.classList.add('show'); clearTimeout(this._tc); this._tc = setTimeout(() => { c.className = 'title-card'; }, 3300); }
  // lower-third mission title, shown over the opening shot of a mission
  missionCard(title, sub = '', act = '') { const c = this.mcard; c.querySelector('.mc0').textContent = act; c.querySelector('.mc1').textContent = title; c.querySelector('.mc2').textContent = sub; c.classList.remove('on'); void c.offsetWidth; c.classList.add('on'); clearTimeout(this._mc); this._mc = setTimeout(() => c.classList.remove('on'), 5200); }
  credit(small, big) { const c = this.credits; if (!big) { c.classList.remove('on'); return; } c.innerHTML = `<small>${small}</small><b>${big}</b>`; c.classList.add('on'); }
  showSkip(on, fn) { this.skipBtn.classList.toggle('on', !!on); this.skipBtn.onclick = on ? fn : null; }
  update(dt) {
    if (this.wmap.active) this.wmap.update(dt); else this.wmap.idle(dt);
    if (G.save) { if (!G.save.onAuto) G.save.onAuto = () => this.saves.chip('Autosaved'); G.save.tick(dt); } // play time and the autosave clock (save.js)
    if (this.resultT > 0) { this.resultT -= dt; if (this.resultT <= 0) this.result.classList.remove('on'); }
    if (G.mode === 'play' && !this.open && !G.player.controlLocked) {
      if (this._ate === G.frame) return;
      // pad: Menu opens the pause tabs (the map tab keeps the pad to itself, so it is View's job), View the map
      if (G.input.hit('pause')) this.pause(G.input.lastDevice === 'pad' && this.tab === 'map' ? 'brief' : null); else if (G.input.hit('map')) this.pause('map');
    }
  }
}
