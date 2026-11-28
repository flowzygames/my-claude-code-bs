// Menus: main menu, pause menu (map / brief / inventory / stats / settings / controls), shop dialogs, result screens.
import { G } from '../g.js';
import { el, fmtMoney, clamp, dist2 } from '../util.js';
import * as M from '../world/map.js';
import { drawMap, BLIP } from './hud.js';
import { WEAPONS, WEAPON_ORDER } from '../entities/combat.js';
import { OUTFITS } from '../entities/player.js';
import { STATIONS } from '../engine/audio.js';

const MAPB = { x0: -280, z0: -150, x1: 2340, z1: 2810 };
const CONTROLS = [['Move', 'W A S D'], ['Look / aim', 'Mouse'], ['Sprint', 'Shift'], ['Jump · Handbrake', 'Space'], ['Enter / exit · Interact', 'F or E'], ['Fire · Punch', 'Left mouse'], ['Aim', 'Right mouse'], ['Reload', 'R'], ['Switch weapon', 'Q · Wheel · 1–8'], ['Drive', 'W A S D / Arrows'], ['Horn / Siren', 'H'], ['Radio station', 'T'], ['Look behind', 'C'], ['Camera distance', 'V'], ['Start side job', 'G'], ['Map', 'M'], ['Pause', 'Esc or P'], ['Skip dialogue', 'Enter / Backspace']];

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
    this.modal.addEventListener('pointerdown', (e) => { if (e.target === this.modal && this.open !== 'result') this.close(); });
    window.addEventListener('keydown', (e) => {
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
    add('NEW GAME', () => { if (has && !this._confirmNew) { this._confirmNew = true; this.showMain(); return; } this._confirmNew = false; this.hideMain(); G.story.newGame(); }, has && this._confirmNew ? 'Overwrites your save — click again' : '');
    add('SETTINGS', () => this.openPanel('settings', true));
    add('CONTROLS', () => this.openPanel('controls', true));
    add('CREDITS', () => this.openPanel('credits', true));
    this.main.querySelector('.mm-hint').innerHTML = G.isTouch ? 'Touch controls enabled · Landscape recommended' : 'Keyboard + mouse · Gamepad supported';
    if (G.audio) G.audio.setMusic('menu');
  }
  hideMain() { this.main.classList.remove('on'); this.open = null; G.input.setUiMode(false); }

  // ---------------------------------------------------------------- generic panel
  _show() { this.modal.classList.add('on'); G.input.setUiMode(true); }
  close() {
    if (!this.open || this.open === 'main') return;
    const was = this.open; this.modal.classList.remove('on'); this.open = this.fromMain ? 'main' : null;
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
  openPanel(kind, fromMain = false) { this.fromMain = fromMain; this.open = 'panel'; this._show(); this.panel.innerHTML = `<div class="ph"><h2>${kind.toUpperCase()}</h2></div><div class="pb"></div><div class="pf"><button class="btn pri">Back</button></div>`; this.panel.querySelector('.btn').onclick = () => this.close(); const pb = this.panel.querySelector('.pb'); if (kind === 'settings') this._settings(pb); else if (kind === 'controls') this._controls(pb); else this._credits(pb); }
  renderPause() {
    const tabs = [['map', 'MAP'], ['brief', 'BRIEF'], ['inv', 'INVENTORY'], ['stats', 'STATS'], ['settings', 'SETTINGS'], ['controls', 'CONTROLS']];
    this.panel.innerHTML = `<div class="ph"><h2>PAUSED</h2><div class="sub">${G.economy.title()} · Day ${G.sky.dayCount} · ${G.sky.clock}</div><div class="cash">${fmtMoney(G.player.money)}</div></div><div class="tabs"></div><div class="pb"></div><div class="pf"><button class="btn" data-a="menu">Main menu</button><button class="btn" data-a="save">Save game</button><button class="btn pri" data-a="resume">Resume</button></div>`;
    const tb = this.panel.querySelector('.tabs');
    for (const [id, label] of tabs) { const b = el('button', 'tab' + (this.tab === id ? ' on' : ''), label, tb); b.onclick = () => { this.tab = id; this.renderPause(); }; }
    this.panel.querySelector('[data-a=resume]').onclick = () => this.close();
    const sv = this.panel.querySelector('[data-a=save]'); sv.onclick = () => { if (G.missions.active) { G.hud.notify('SAVE', 'Finish or abandon the current job first.', 'warn'); sv.textContent = 'Not during a job'; return; } G.save.save(); sv.textContent = 'Saved ✓'; };
    this.panel.querySelector('[data-a=menu]').onclick = () => { this.close(); G.story.quitToMenu(); };
    const pb = this.panel.querySelector('.pb');
    ({ map: () => this._map(pb), brief: () => this._brief(pb), inv: () => this._inv(pb), stats: () => this._stats(pb), settings: () => this._settings(pb), controls: () => this._controls(pb) })[this.tab]();
  }
  _map(pb) {
    const wrap = el('div', 'maplay', '', pb), mw = el('div', 'mapwrap', '', wrap), side = el('div', 'mapside', '', wrap);
    const cv = el('canvas', '', null, mw), W = 900, H = Math.round(W * (MAPB.z1 - MAPB.z0) / (MAPB.x1 - MAPB.x0)); cv.width = W; cv.height = H;
    const ctx = cv.getContext('2d'), s = W / (MAPB.x1 - MAPB.x0), P = G.player;
    const px = P.interior ? P.interior.exitX : P.x, pz = P.interior ? P.interior.exitZ : P.z;
    const paint = () => {
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#1b3246'; ctx.fillRect(0, 0, W, H);
      ctx.setTransform(s, 0, 0, s, -MAPB.x0 * s, -MAPB.z0 * s);
      drawMap(ctx, 0, 0, 1e9, 0.35, true);
      if (G.hud.route) { ctx.strokeStyle = G.hud.routeCol || '#ffd23d'; ctx.lineWidth = 9; ctx.lineJoin = 'round'; ctx.beginPath(); G.hud.route.forEach((p, i) => (i ? ctx.lineTo(p.x, p.z) : ctx.moveTo(p.x, p.z))); ctx.stroke(); }
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const dot = (x, z, type, glyph, r = 9, col = null) => { const B = BLIP[type] || BLIP.dest, sx = (x - MAPB.x0) * s, sy = (z - MAPB.z0) * s; ctx.fillStyle = 'rgba(0,0,0,.7)'; ctx.beginPath(); ctx.arc(sx, sy, r + 2, 0, 7); ctx.fill(); ctx.fillStyle = col || B.c; ctx.beginPath(); ctx.arc(sx, sy, r, 0, 7); ctx.fill(); const g = glyph ?? B.g; if (g) { ctx.fillStyle = '#0c0e12'; ctx.font = `bold ${r * 1.5}px Rajdhani,system-ui,sans-serif`; ctx.fillText(g, sx, sy + 1); } };
      for (const m of G.markers.list) { if (!m.blip || (m.when && !m.when())) continue; if (m.x > 3000) continue; dot(m.x, m.z, m.blip.type, m.blip.glyph, m.blip.far ? 11 : 8, m.blip.color); }
      for (const b of G.markers.blips) { const x = b.obj ? b.obj.x : b.x, z = b.obj ? b.obj.z : b.z; if (x > 3000) continue; dot(x, z, b.type || 'dest', b.glyph, 11, b.color); }
      // district labels
      ctx.font = '600 15px Rajdhani,system-ui,sans-serif'; ctx.fillStyle = 'rgba(255,255,255,.55)';
      for (const [n, x, z] of [['VISTA HEIGHTS', 750, 200], ['EASTBROOK', 1650, 110], ['AZURE BEACH', 190, 760], ['MIDTOWN', 480, 520], ['CROWN DISTRICT', 900, 860], ['THE NARROWS', 800, 1560], ['IRONSIDE', 1600, 1010], ['PORT OF VALENCIA', 1900, 1250], ['CALLOWAY ISLAND · PVX', 1300, 2380], ['VALENCIA BAY', 600, 2060], ['HALLORAN BRIDGE', 1420, 2050]]) ctx.fillText(n, (x - MAPB.x0) * s, (z - MAPB.z0) * s);
      // player
      const sx = (px - MAPB.x0) * s, sy = (pz - MAPB.z0) * s; ctx.save(); ctx.translate(sx, sy); ctx.rotate(Math.PI - P.yaw); ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, -13); ctx.lineTo(9, 10); ctx.lineTo(0, 5); ctx.lineTo(-9, 10); ctx.closePath(); ctx.stroke(); ctx.fill(); ctx.restore();
    };
    paint();
    cv.addEventListener('pointerdown', (e) => { const r = cv.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * W / s + MAPB.x0, z = (e.clientY - r.top) / r.height * H / s + MAPB.z0; if (G.hud.waypoint && dist2(x, z, G.hud.waypoint.x, G.hud.waypoint.z) < 40) G.hud.setWaypoint(null); else G.hud.setWaypoint(x, z); G.hud.routeT = 0; G.hud.route = M.routeBetween(px, pz, x, z); G.hud.routeCol = BLIP.way.c; if (!G.hud.waypoint) G.hud.route = null; if (G.audio) G.audio.play('select', 0.4); paint(); });
    const d = M.districtAt(px, pz);
    side.innerHTML = `<h3 class="sec">${d ? d.name : 'Port Valencia'}</h3><div style="color:var(--dim)">${M.streetAt(px, pz) || (d && d.tag) || ''}</div><div style="margin:8px 0;color:#cfd5dd">${G.isTouch ? 'Tap' : 'Click'} the map to set a GPS waypoint.</div><h3 class="sec">Legend</h3><div class="legend"></div>`;
    const lg = side.querySelector('.legend');
    for (const k of ['mission', 'safe', 'gun', 'clothes', 'store', 'food', 'hospital', 'police', 'car', 'spray', 'club', 'biz', 'side', 'race', 'way', 'air']) { const B = BLIP[k]; el('div', '', `<i style="background:${B.c}">${B.g}</i>${B.n}`, lg); }
  }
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
    pb.innerHTML = '<div class="stats">' + rows.map((r) => `<div class="stat"><b>${r[0]}</b><span>${r[1]}</span></div>`).join('') + '</div>';
  }
  _settings(pb) {
    const s = G.settings; const rows = el('div', 'rows', '', pb);
    const slider = (label, key, min, max, step, fmt) => { const r = el('div', 'row', `<label>${label}</label><input type="range" min="${min}" max="${max}" step="${step}" value="${s[key]}"><span class="val">${fmt(s[key])}</span>`, rows); const i = r.querySelector('input'); i.oninput = () => { s[key] = parseFloat(i.value); r.querySelector('.val').textContent = fmt(s[key]); if (G.audio) G.audio.applyVolumes(); }; };
    const seg = (label, key, opts, cb) => { const r = el('div', 'row', `<label>${label}</label><div class="seg"></div>`, rows); const sg = r.querySelector('.seg'); for (const [v, t] of opts) { const b = el('button', s[key] === v ? 'on' : '', t, sg); b.onclick = () => { s[key] = v; [...sg.children].forEach((c) => c.classList.remove('on')); b.classList.add('on'); if (cb) cb(v); }; } };
    const pct = (v) => Math.round(v * 100) + '%';
    seg('Graphics quality', 'quality', [['auto', 'Auto'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['ultra', 'Ultra']], () => { note.style.display = ''; });
    if (!s.perfMode) s.perfMode = 'balanced';
    seg('Frame rate', 'perfMode', [['performance', 'Performance'], ['balanced', 'Balanced'], ['quality', 'Quality']], (v) => { if (G.gfx && G.gfx.setPerfMode) G.gfx.setPerfMode(v); });
    const note = el('div', 'row', '<label style="color:var(--amber)">Quality changes apply after a restart.</label><button class="btn">Restart now</button>', rows); note.style.display = 'none'; note.querySelector('button').onclick = () => { G.save.saveSettings(); location.reload(); };
    slider('Master volume', 'master', 0, 1, 0.05, pct); slider('Music &amp; radio', 'music', 0, 1, 0.05, pct); slider('Effects', 'sfx', 0, 1, 0.05, pct); slider('Voices', 'voice', 0, 1, 0.05, pct);
    slider('Look sensitivity', 'sens', 0.3, 2.5, 0.05, (v) => v.toFixed(2) + '×');
    seg('Invert vertical look', 'invertY', [[false, 'Off'], [true, 'On']]); seg('Camera shake', 'shake', [[true, 'On'], [false, 'Off']]); seg('Car radio', 'radio', [[true, 'On'], [false, 'Off']]);
    el('div', 'row', `<label>Renderer</label><span class="val" style="min-width:0">${G.quality.name} · ${Math.round(G.fps)} fps · sim ${(G.perfStep || 0).toFixed(1)} ms</span>`, rows);
  }
  _controls(pb) {
    let h = '<div class="keys">' + CONTROLS.map((c) => `<div><span>${c[0]}</span><b>${c[1]}</b></div>`).join('') + '</div>';
    h += '<h3 class="sec">Touch</h3><p style="color:#cfd5dd;font:500 16px var(--body)">Left thumb moves and steers. Drag anywhere on the right to look. On-screen buttons change between on-foot and driving. Aim assist is on for touch and gamepad.</p>';
    h += '<h3 class="sec">Gamepad</h3><p style="color:#cfd5dd;font:500 16px var(--body)">Left stick move / steer · Right stick look · RT gas / fire · LT brake / aim · A jump / handbrake · Y enter / exit · X switch weapon · Start pause.</p>';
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
        if (it.price) G.economy.spend(it.price); if (G.audio) G.audio.play(it.price ? 'buy' : 'select', 0.6);
        if (it.close) this.close(); else this.renderShop();
      };
    }
  }

  // ---------------------------------------------------------------- results & titles
  passed(title, rewards = {}, note = '') {
    const r = this.result; r.className = 'result pass on'; this.resultT = 5.5; this.open = this.open || null;
    r.innerHTML = `<div class="rk">Mission passed</div><div class="rt">${title}</div><div class="rn">${note}</div><div class="rr">${rewards.cash ? `<div><b>+${fmtMoney(rewards.cash)}</b>Payout</div>` : ''}${rewards.rep ? `<div><b style="color:#ffd23d">+${rewards.rep}</b>Reputation</div>` : ''}${rewards.extra ? `<div><b style="color:#7ad0ff">${rewards.extra[0]}</b>${rewards.extra[1]}</div>` : ''}</div>`;
    r.style.pointerEvents = 'none'; if (G.audio) G.audio.play('pass', 0.7);
  }
  failed(title, reason, onRetry, onQuit) {
    const r = this.result; r.className = 'result fail on'; this.resultT = 0; this.open = 'result'; G.paused = true; G.input.setUiMode(true); r.style.pointerEvents = 'auto';
    r.innerHTML = `<div class="rk">${title}</div><div class="rt">MISSION FAILED</div><div class="rn">${reason}</div><div style="display:flex;gap:12px"><button class="btn pri" data-a="r">Retry</button><button class="btn" data-a="q">Walk away</button></div>`;
    if (G.audio) G.audio.play('fail', 0.6);
    const done = (f) => { r.classList.remove('on'); this.open = null; G.paused = false; G.input.setUiMode(false); f(); };
    r.querySelector('[data-a=r]').onclick = () => done(onRetry); r.querySelector('[data-a=q]').onclick = () => done(onQuit);
  }
  titleCard(t1, t2 = '', clear = false) { const c = this.card; c.querySelector('.tc1').textContent = t1; c.querySelector('.tc2').textContent = t2; c.className = 'title-card on' + (clear ? ' clear' : ''); void c.offsetWidth; c.classList.add('show'); clearTimeout(this._tc); this._tc = setTimeout(() => { c.className = 'title-card'; }, 3300); }
  // lower-third mission title, shown over the opening shot of a mission
  missionCard(title, sub = '', act = '') { const c = this.mcard; c.querySelector('.mc0').textContent = act; c.querySelector('.mc1').textContent = title; c.querySelector('.mc2').textContent = sub; c.classList.remove('on'); void c.offsetWidth; c.classList.add('on'); clearTimeout(this._mc); this._mc = setTimeout(() => c.classList.remove('on'), 5200); }
  credit(small, big) { const c = this.credits; if (!big) { c.classList.remove('on'); return; } c.innerHTML = `<small>${small}</small><b>${big}</b>`; c.classList.add('on'); }
  showSkip(on, fn) { this.skipBtn.classList.toggle('on', !!on); this.skipBtn.onclick = on ? fn : null; }
  update(dt) {
    if (this.resultT > 0) { this.resultT -= dt; if (this.resultT <= 0) this.result.classList.remove('on'); }
    if (G.mode === 'play' && !this.open && !G.player.controlLocked) {
      if (this._ate === G.frame) return;
      if (G.input.hit('pause')) this.pause(); else if (G.input.hit('map')) this.pause('map');
    }
  }
}
