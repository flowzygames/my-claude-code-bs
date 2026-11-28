// Heads-up display: radar/minimap with GPS, vitals, wanted stars, objectives, subtitles, notifications and screen effects.
import * as THREE from 'three';
import { G } from '../g.js';
import { clamp, el, fmtMoney, fmtTime, dist2, damp } from '../util.js';
import * as M from '../world/map.js';
import { WEAPONS } from '../entities/combat.js';

const DCOL = { CROWN: '#4a5262', MIDTOWN: '#4b4d52', AZURE: '#5a5648', NARROWS: '#4a4038', IRONSIDE: '#3e434a', DOCKS: '#3a4048', VISTA: '#3d5238', EASTBROOK: '#3f5040', AIRPORT: '#454a52' };
export const BLIP = {
  safe: { g: '⌂', c: '#6fd08c', n: 'Safehouse' }, gun: { g: '✦', c: '#ffb03d', n: 'Iron Sights Armory' }, clothes: { g: '☗', c: '#ff7ab8', n: 'Clothing' }, store: { g: '$', c: '#8fd0ff', n: '24/7 Store' },
  hospital: { g: '+', c: '#ff5a5a', n: 'Hospital' }, police: { g: '★', c: '#5a9bff', n: 'Police' }, food: { g: '♨', c: '#ffd9a0', n: 'Diner' }, club: { g: '♫', c: '#ff5af0', n: 'Nightclub' },
  car: { g: '◈', c: '#ff5a4a', n: 'Apex Motors' }, spray: { g: '✚', c: '#ff8a3d', n: 'Wrench Works' }, biz: { g: '▣', c: '#b8e06a', n: 'Business' }, garage: { g: '⚙', c: '#9ab0c8', n: 'Garage' }, air: { g: '✈', c: '#cfe6ff', n: 'Airport' },
  mission: { g: '!', c: '#ffd23d', n: 'Mission' }, side: { g: '◆', c: '#7ad0ff', n: 'Side job' }, race: { g: '⚑', c: '#ff9a3d', n: 'Street race' }, target: { g: '✖', c: '#ff4a4a', n: 'Target' }, dest: { g: '●', c: '#ffd23d', n: 'Destination' }, way: { g: '◎', c: '#c98bff', n: 'Waypoint' }, enemy: { g: '', c: '#ff3b3b', n: 'Hostile' }, ally: { g: '', c: '#5ac8ff', n: 'Ally' }, cop: { g: '', c: '#5a9bff', n: 'Police' }, pickup: { g: '', c: '#6fd08c', n: 'Pickup' }, phone: { g: '☎', c: '#d0d0d0', n: 'Payphone' },
};
const _v = new THREE.Vector3();

export class Hud {
  constructor() {
    const ui = document.getElementById('ui');
    const r = this.root = el('div', 'hud' + (G.isTouch ? ' touchhud' : ''), `
      <div class="vignette"></div><div class="dmg"></div>
      <div class="radar"><canvas width="220" height="220"></canvas><div class="radar-n">N</div>
        <div class="bars"><div class="bar hp"><i></i></div><div class="bar ar"><i></i></div></div></div>
      <div class="tr">
        <div class="stars"></div>
        <div class="money">$0</div><div class="moneyd"></div>
        <div class="weapon"><span class="wicon"></span><span class="wname"></span><span class="wammo"></span></div>
        <div class="clock"></div>
      </div>
      <div class="tl"><div class="mtitle"></div><div class="obj"></div><div class="timer"></div><div class="help"></div></div>
      <div class="notifs"></div>
      <div class="cross"><i></i><i></i><i></i><i></i><b></b></div>
      <div class="prompt"></div>
      <div class="subs"><div class="who"></div><div class="line"></div></div>
      <div class="callchip"><i>☎</i><div><b></b><span></span></div></div>
      <div class="big"><div class="bt"></div><div class="bs"></div></div>
      <div class="toast"><div class="tt"></div><div class="ts"></div></div>
      <div class="pick"></div>
      <div class="veh"><div class="vname"></div><div class="speedo"><span class="spd">0</span><span class="unit">KM/H</span></div><div class="vbar"><i></i></div></div>
      <div class="district"><div class="dn"></div><div class="dt"></div></div>
      <div class="radio"></div>
      <div class="barks"></div>
      <div class="lb lbt"></div><div class="lb lbb"></div>
      <div class="choice"></div>
      <div class="fade"></div>`, ui);
    const q = (s) => r.querySelector(s);
    this.e = { radar: q('.radar'), cv: q('.radar canvas'), hp: q('.hp i'), ar: q('.ar i'), arBar: q('.ar'), stars: q('.stars'), money: q('.money'), moneyd: q('.moneyd'), weapon: q('.weapon'), wicon: q('.wicon'), wname: q('.wname'), wammo: q('.wammo'), clock: q('.clock'), mtitle: q('.mtitle'), obj: q('.obj'), timer: q('.timer'), help: q('.help'), notifs: q('.notifs'), cross: q('.cross'), prompt: q('.prompt'), subs: q('.subs'), who: q('.subs .who'), line: q('.subs .line'), big: q('.big'), bt: q('.bt'), bs: q('.bs'), toast: q('.toast'), tt: q('.tt'), ts: q('.ts'), pick: q('.pick'), veh: q('.veh'), vname: q('.vname'), spd: q('.spd'), vbar: q('.vbar i'), district: q('.district'), dn: q('.dn'), dt: q('.dt'), radio: q('.radio'), barks: q('.barks'), fade: q('.fade'), dmg: q('.dmg'), choice: q('.choice'), lbt: q('.lbt'), lbb: q('.lbb'), call: q('.callchip'), callN: q('.callchip b'), callS: q('.callchip span') };
    this.ctx = this.e.cv.getContext('2d');
    for (let i = 0; i < 5; i++) el('span', 'star', '★', this.e.stars);
    this.shownMoney = 0; this.radarT = 0; this.helpT = 0; this.bigT = 0; this.toastT = 0; this.pickT = 0; this.vnameT = 0; this.districtT = 0; this.lastDistrict = ''; this.hitT = 0; this.radioT = 0;
    this.barkEls = []; this.route = null; this.routeT = 0; this.waypoint = null; this.visible = true; this.fadeV = 0; this.fadeTarget = 0; this.fadeSpeed = 1; this.fadeCb = null; this.cinema = false;
    this.objText = ''; this.timerEnd = null; this.gpsTarget = null; this.zoom = 0.9; this.moneyT = 0; this.subT = 0; this.starFlash = 0; this.lastStars = -1; this.dmgV = 0; this.lowHpT = 0;
    this.setVisible(false);
  }
  setVisible(v) { this.visible = v; this.root.classList.toggle('hidden', !v); }
  setCinema(on) { this.cinema = on; this.root.classList.toggle('cinema', on); const ui = document.getElementById('ui'); if (ui) ui.classList.toggle('cine', !!on); }
  // ---- messages
  help(text, dur = 5) { if (this._helpTxt === text && this.helpT > 0.5) { this.helpT = Math.max(this.helpT, dur); return; } this._helpTxt = text; this.e.help.innerHTML = text; this.e.help.classList.add('on'); this.helpT = dur; }
  objective(text) { this.objText = text || ''; this.e.obj.innerHTML = this.objText; this.e.obj.classList.toggle('on', !!text); if (text) { this.e.obj.classList.remove('pulse'); void this.e.obj.offsetWidth; this.e.obj.classList.add('pulse'); if (G.audio) G.audio.play('objective', 0.35); } }
  missionTitle(t) { this.e.mtitle.textContent = t || ''; this.e.mtitle.classList.toggle('on', !!t); }
  setTimer(seconds, label = '') { this.timerEnd = seconds == null ? null : G.time + seconds; this.timerLabel = label; if (seconds == null) this.e.timer.classList.remove('on'); }
  timeLeft() { return this.timerEnd == null ? Infinity : this.timerEnd - G.time; }
  bigMessage(title, sub = '', color = '#ffd23d', dur = 4) { this.e.bt.textContent = title; this.e.bs.textContent = sub; this.e.bt.style.color = color; this.e.big.classList.remove('on'); void this.e.big.offsetWidth; this.e.big.classList.add('on'); this.bigT = dur; }
  toast(title, sub = '', color = '#ffd23d', dur = 3.5) { this.e.district.classList.remove('on'); this.districtT = 0; this.e.tt.textContent = title; this.e.ts.textContent = sub; this.e.tt.style.color = color; this.e.toast.classList.add('on'); this.toastT = dur; }
  pickupText(t) { this.e.pick.textContent = t; this.e.pick.classList.remove('on'); void this.e.pick.offsetWidth; this.e.pick.classList.add('on'); this.pickT = 2.2; }
  notify(title, text, icon = 'msg', dur = 7) {
    const icons = { msg: '✉', police: '★', hospital: '+', money: '$', biz: '▣', rep: '▲', phone: '☎', save: '⬇', info: 'i', warn: '!' };
    const n = el('div', 'notif', `<div class="ni">${icons[icon] || '✉'}</div><div class="nb"><div class="nt">${title}</div><div class="nx">${text}</div></div>`, this.e.notifs);
    if (G.audio) G.audio.play('notify', 0.4);
    setTimeout(() => n.classList.add('out'), dur * 1000); setTimeout(() => n.remove(), dur * 1000 + 500);
    while (this.e.notifs.children.length > 4) this.e.notifs.firstChild.remove();
  }
  vehicleName(name, cls) { this.e.vname.innerHTML = `<b>${name}</b><span>${cls}</span>`; this.vnameT = 4; this.e.vname.classList.add('on'); }
  radioName(name, track) { this.e.radio.innerHTML = `<b>${name}</b><span>${track || ''}</span>`; this.e.radio.classList.add('on'); this.radioT = 3.5; }
  weaponChanged() { this.e.weapon.classList.remove('bump'); void this.e.weapon.offsetWidth; this.e.weapon.classList.add('bump'); }
  wantedChanged(n, up) { if (up) this.starFlash = 2.5; }
  hitMarker(kill) { this.hitT = 0.14; this.e.cross.classList.toggle('kill', !!kill); this.e.cross.classList.add('hit'); }
  damageFlash(k) { this.dmgV = Math.min(1, this.dmgV + k); }
  moneyDelta(d) { const m = this.e.moneyd; m.textContent = (d > 0 ? '+' : '−') + fmtMoney(Math.abs(d)).slice(0); m.className = 'moneyd on ' + (d > 0 ? 'pos' : 'neg'); this.moneyT = 2.2; }
  subtitle(who, text, color = '#ffd23d', dur = 4) { this.e.who.textContent = who || ''; this.e.who.style.color = color; this.e.line.textContent = text; this.e.subs.classList.add('on'); this.subT = dur; }
  clearSubtitle() { this.e.subs.classList.remove('on'); this.subT = 0; }
  // phone call indicator: name of the caller, ringing or connected. null hides it.
  setCall(name, ringing = false) { const c = this.e.call; if (!name) { c.classList.remove('on', 'ring'); return; } this.e.callN.textContent = name; this.e.callS.textContent = ringing ? 'Incoming call' : 'On the line'; c.classList.add('on'); c.classList.toggle('ring', !!ringing); }
  bark(ped, text) {
    if (this.barkEls.length >= 5) { const o = this.barkEls.shift(); o.el.remove(); }
    const e = el('div', 'bark', text, this.e.barks); this.barkEls.push({ el: e, ped, t: 2.8 });
  }
  fade(target, dur = 0.6, cb = null) { this.fadeTarget = target; this.fadeSpeed = 1 / Math.max(0.01, dur); this.fadeCb = cb; }
  fadeNow(v) { this.fadeV = this.fadeTarget = v; this.e.fade.style.opacity = v; }
  // dialogue choice: returns a promise with the chosen index
  choose(prompt, options) {
    return new Promise((res) => {
      const c = this.e.choice; c.innerHTML = ''; c.classList.add('on');
      el('div', 'cq', prompt, c);
      G.input.setUiMode(true);
      const done = (i) => { c.classList.remove('on'); G.input.setUiMode(false); window.removeEventListener('keydown', key); if (G.audio) G.audio.play('select', 0.5); res(i); };
      options.forEach((o, i) => { const b = el('button', 'co', `<span class="ck">${i + 1}</span><span class="cl">${o.label}</span>${o.hint ? `<span class="ch">${o.hint}</span>` : ''}`, c); b.onclick = () => done(i); });
      const key = (e) => { const n = parseInt(e.key, 10); if (n >= 1 && n <= options.length) done(n - 1); };
      window.addEventListener('keydown', key);
    });
  }
  setWaypoint(x, z) { if (this.waypoint) { G.markers.removeBlip(this.waypoint); this.waypoint = null; } if (x == null) return; this.waypoint = G.markers.addBlip({ x, z, type: 'way', name: 'Waypoint', route: true }); this.routeT = 0; }

  // ---------------------------------------------------------------- per frame
  update(dt) {
    const P = G.player, e = this.e;
    // fade
    if (this.fadeV !== this.fadeTarget) { const s = this.fadeSpeed * dt; this.fadeV = this.fadeV < this.fadeTarget ? Math.min(this.fadeTarget, this.fadeV + s) : Math.max(this.fadeTarget, this.fadeV - s); e.fade.style.opacity = this.fadeV; if (this.fadeV === this.fadeTarget && this.fadeCb) { const cb = this.fadeCb; this.fadeCb = null; cb(); } }
    if (!P) return;
    // timers
    if (this.helpT > 0) { this.helpT -= dt; if (this.helpT <= 0) e.help.classList.remove('on'); }
    if (this.bigT > 0) { this.bigT -= dt; if (this.bigT <= 0) e.big.classList.remove('on'); }
    if (this.toastT > 0) { this.toastT -= dt; if (this.toastT <= 0) e.toast.classList.remove('on'); }
    if (this.pickT > 0) { this.pickT -= dt; if (this.pickT <= 0) e.pick.classList.remove('on'); }
    if (this.vnameT > 0) { this.vnameT -= dt; if (this.vnameT <= 0) e.vname.classList.remove('on'); }
    if (this.radioT > 0) { this.radioT -= dt; if (this.radioT <= 0) e.radio.classList.remove('on'); }
    if (this.moneyT > 0) { this.moneyT -= dt; if (this.moneyT <= 0) e.moneyd.classList.remove('on'); }
    if (this.subT > 0) { this.subT -= dt; if (this.subT <= 0) e.subs.classList.remove('on'); }
    if (this.hitT > 0) { this.hitT -= dt; if (this.hitT <= 0) e.cross.classList.remove('hit', 'kill'); }
    this.dmgV = Math.max(0, this.dmgV - dt * 1.4);
    const low = P.health < 30 && !P.dead ? 0.35 + Math.sin(G.time * 5) * 0.12 : 0;
    e.dmg.style.opacity = Math.max(this.dmgV * 0.75, low);
    if (!this.visible) return;
    // vitals
    e.hp.style.width = clamp(P.health / P.maxHealth * 100, 0, 100) + '%'; e.hp.parentNode.classList.toggle('low', P.health < 30);
    e.ar.style.width = clamp(P.armor, 0, 100) + '%'; e.arBar.style.opacity = P.armor > 0 ? 1 : 0.25;
    // money ticker
    if (this.shownMoney !== P.money) { const d = P.money - this.shownMoney; this.shownMoney = Math.abs(d) < 3 ? P.money : this.shownMoney + d * Math.min(1, dt * 8); e.money.textContent = fmtMoney(this.shownMoney); }
    // wanted
    const pol = G.police, lvl = pol ? pol.level : 0;
    if (this.starFlash > 0) this.starFlash -= dt;
    const blink = pol && lvl > 0 && !pol.seen ? Math.sin(G.time * 9) > 0 : true, fl = this.starFlash > 0 && Math.sin(G.time * 18) > 0;
    const key = lvl + (blink ? 10 : 0) + (fl ? 100 : 0);
    if (key !== this.lastStars) { this.lastStars = key; const st = e.stars.children; for (let i = 0; i < 5; i++) st[i].className = 'star' + (i < lvl ? (blink ? ' on' : ' dim') + (fl ? ' fl' : '') : ''); e.stars.classList.toggle('active', lvl > 0); }
    // weapon
    const cb = G.combat, w = cb.current();
    const wkey = cb.cur + cb.ammoText() + (cb.reloadT > 0 ? 'r' : '');
    if (wkey !== this._wkey) { this._wkey = wkey; e.wname.textContent = w.name; e.wammo.textContent = cb.reloadT > 0 ? 'RELOADING' : cb.ammoText(); e.wicon.textContent = w.icon || ''; }
    // clock
    const ck = G.sky.clock; if (ck !== this._ck) { this._ck = ck; e.clock.innerHTML = `<b>${ck}</b> ${['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'][G.sky.dayCount % 7]} · ${G.sky.weatherName}`; }
    // mission timer
    if (this.timerEnd != null) { const t = this.timerEnd - G.time; e.timer.textContent = (this.timerLabel ? this.timerLabel + '  ' : '') + fmtTime(t); e.timer.classList.add('on'); e.timer.classList.toggle('low', t < 15); }
    // crosshair
    const showCross = !P.inVehicle && !P.dead && w.ranged && !P.controlLocked && !(P.interior && P.interior.noWeapons) && !this.cinema;
    e.cross.classList.toggle('on', showCross); if (showCross) e.cross.classList.toggle('aim', P.aiming);
    // prompt
    let pr = '';
    if (!P.controlLocked && !P.dead && !this.cinema) {
      const kb = G.input.lastDevice === 'kbm', K = (k) => kb ? `<kbd>${k}</kbd>` : '';
      if (P.interact && P.interact.prompt) pr = K('F') + ' ' + (typeof P.interact.prompt === 'function' ? P.interact.prompt() : P.interact.prompt);
      else if (P.state === 'foot' && !P.interior) { const v = P.findVehicle(); if (v) pr = K('F') + (v.driver && v.driver !== 'player' && !v.driver.dead ? ' Jack ' : ' Enter ') + v.s.name; this._nearVeh = v; }
      if (G.isTouch) G.input.setTouchContext(P.inVehicle ? 'car' : 'foot', { action: P.inVehicle ? 'EXIT' : (P.interact && P.interact.prompt) ? 'USE' : (pr ? 'ENTER' : ''), sub: G.activities && G.activities.subAvailable() });
    } else if (G.isTouch) G.input.setTouchContext('none');
    if (pr !== this._pr) { this._pr = pr; e.prompt.innerHTML = pr; e.prompt.classList.toggle('on', !!pr); }
    // vehicle panel
    const v = P.vehicle;
    e.veh.classList.toggle('on', !!v && !this.cinema);
    if (v) { const sp = Math.round(v.kmh()); if (sp !== this._sp) { this._sp = sp; e.spd.textContent = sp; } const hr = clamp(v.health / v.maxHealth, 0, 1); e.vbar.style.width = hr * 100 + '%'; e.vbar.style.background = hr > 0.55 ? '#9ad06a' : hr > 0.25 ? '#ffb03d' : '#ff4a3a'; }
    // district popup
    const d = P.interior ? null : M.districtAt(P.x, P.z);
    const dn = P.interior ? (P.interior.name || '') : d ? d.name : '';
    if (dn !== this.lastDistrict) { this.lastDistrict = dn; if (dn && this.toastT <= 0 && this.bigT <= 0) { e.dn.textContent = dn; e.dt.textContent = P.interior ? '' : (M.streetAt(P.x, P.z) || d.tag || ''); e.district.classList.add('on'); this.districtT = 4.5; } }
    if (this.districtT > 0) { this.districtT -= dt; if (this.districtT <= 0) e.district.classList.remove('on'); }
    // barks follow their speaker
    const cam = G.camera, W = window.innerWidth, H = window.innerHeight;
    for (let i = this.barkEls.length - 1; i >= 0; i--) {
      const b = this.barkEls[i]; b.t -= dt;
      if (b.t <= 0 || b.ped.removed) { b.el.remove(); this.barkEls.splice(i, 1); continue; }
      _v.set(b.ped.x, b.ped.y + 2.05, b.ped.z).project(cam);
      if (_v.z > 1 || _v.z < -1 || dist2(b.ped.x, b.ped.z, P.x, P.z) > 32) { b.el.style.display = 'none'; continue; }
      b.el.style.display = ''; b.el.style.transform = `translate(-50%,-100%) translate(${((_v.x + 1) / 2 * W).toFixed(0)}px,${((1 - _v.y) / 2 * H).toFixed(0)}px)`; b.el.style.opacity = Math.min(1, b.t * 2);
    }
    // radar
    this.radarT -= dt;
    if (this.radarT <= 0) { this.radarT = G.quality.level === 0 ? 0.066 : 0.033; this.drawRadar(dt); }
    // GPS route upkeep
    this.routeT -= dt;
    if (this.routeT <= 0) {
      this.routeT = 0.8; let tgt = null;
      for (const b of G.markers.blips) if (b.route) { tgt = b; if (b !== this.waypoint) break; }
      if (tgt && !P.interior) { const tx = tgt.obj ? tgt.obj.x : tgt.x, tz = tgt.obj ? tgt.obj.z : tgt.z; this.route = dist2(tx, tz, P.x, P.z) > 45 ? M.routeBetween(P.x, P.z, tx, tz) : null; this.routeCol = BLIP[tgt.type] ? BLIP[tgt.type].c : '#ffd23d'; if (tgt === this.waypoint && dist2(tx, tz, P.x, P.z) < 18) { this.setWaypoint(null); if (G.audio) G.audio.play('objective', 0.3); } }
      else this.route = null;
    }
  }

  drawRadar() {
    const ctx = this.ctx, S = 220, P = G.player, c = S / 2;
    const yaw = G.cam ? G.cam.yaw : 0;
    const sp = P.inVehicle ? P.vehicle.speed : 0;
    this.zoom = damp(this.zoom, P.interior ? 2.2 : P.inVehicle ? clamp(0.72 - sp * 0.006, 0.42, 0.72) : 0.95, 4, 0.05);
    const z = this.zoom, R = S * 0.75 / z;
    ctx.save();
    ctx.clearRect(0, 0, S, S);
    ctx.beginPath(); roundRect(ctx, 3, 3, S - 6, S - 6, 22); ctx.clip();
    ctx.fillStyle = P.interior ? '#14161a' : '#1b3246'; ctx.fillRect(0, 0, S, S);
    ctx.translate(c, c + 28); ctx.rotate(yaw - Math.PI); ctx.scale(z, z); ctx.translate(-P.x, -P.z);
    if (!P.interior) drawMap(ctx, P.x, P.z, R, z, false);
    else { const I = P.interior; ctx.fillStyle = '#2a2e36'; ctx.fillRect(I.x0, I.z0, I.w, I.d); ctx.strokeStyle = '#5a6272'; ctx.lineWidth = 0.4; ctx.strokeRect(I.x0, I.z0, I.w, I.d); }
    // GPS route
    if (this.route && !P.interior) { ctx.strokeStyle = this.routeCol || '#ffd23d'; ctx.lineWidth = 4.2 / z; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.globalAlpha = 0.9; ctx.beginPath(); this.route.forEach((p, i) => (i ? ctx.lineTo(p.x, p.z) : ctx.moveTo(p.x, p.z))); ctx.stroke(); ctx.globalAlpha = 1; }
    // search radius when hiding
    const pol = G.police;
    if (pol && pol.level > 0 && !pol.seen && !P.interior) { ctx.strokeStyle = 'rgba(90,155,255,0.55)'; ctx.fillStyle = 'rgba(90,155,255,0.10)'; ctx.lineWidth = 2 / z; ctx.beginPath(); ctx.arc(pol.lastSeen.x, pol.lastSeen.z, Math.max(20, pol.searchR), 0, 7); ctx.fill(); ctx.stroke(); }
    ctx.restore();
    // blips in screen space
    const ang = yaw - Math.PI, ca = Math.cos(ang), sa = Math.sin(ang);
    const toScreen = (x, zz) => { const dx = (x - P.x) * z, dz = (zz - P.z) * z; return [c + dx * ca - dz * sa, c + 28 + dx * sa + dz * ca]; };
    const edge = (p) => { let [x, y] = p; const m = 14; let out = false; const cx = c, cy = c; const dx = x - cx, dy = y - cy; const kx = dx !== 0 ? (S / 2 - m) / Math.abs(dx) : 99, ky = dy !== 0 ? (S / 2 - m) / Math.abs(dy) : 99, k = Math.min(kx, ky); if (k < 1) { x = cx + dx * k; y = cy + dy * k; out = true; } return [x, y, out]; };
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const draw = (x, zz, type, glyph, size = 8, always = true, col = null) => {
      const B = BLIP[type] || BLIP.dest; const [sx, sy, out] = edge(toScreen(x, zz)); if (out && !always) return;
      ctx.fillStyle = 'rgba(0,0,0,0.65)'; ctx.beginPath(); ctx.arc(sx, sy, size + 1.5, 0, 7); ctx.fill();
      ctx.fillStyle = col || B.c; ctx.beginPath(); ctx.arc(sx, sy, out ? size * 0.75 : size, 0, 7); ctx.fill();
      const g = glyph ?? B.g; if (g && !out) { ctx.fillStyle = '#0c0e12'; ctx.font = `bold ${size * 1.45}px "Rajdhani",system-ui,sans-serif`; ctx.fillText(g, sx, sy + 0.5); }
    };
    if (!P.interior) {
      // services
      for (const m of G.markers.list) { if (!m.blip || (m.when && !m.when())) continue; const d = dist2(m.x, m.z, P.x, P.z); if (d > R * 1.6 && !m.blip.far) continue; draw(m.x, m.z, m.blip.type, m.blip.glyph, m.blip.far ? 8.5 : 7, !!m.blip.far, m.blip.color); }
      // entities
      for (const p of G.peds.list) { if (p.dead || p.hidden && !p.vehicle) continue; if (p.role === 'cop' && (pol.level > 0 || (P.items && P.items.has('scanner')))) { const [sx, sy, out] = edge(toScreen(p.x, p.z)); if (!out) { ctx.fillStyle = Math.sin(G.time * 10) > 0 ? '#5a9bff' : '#ff4a4a'; ctx.beginPath(); ctx.arc(sx, sy, 3.2, 0, 7); ctx.fill(); } } else if (p.hostile && p.blip !== false) { const [sx, sy, out] = edge(toScreen(p.x, p.z)); if (!out) { ctx.fillStyle = '#ff3b3b'; ctx.beginPath(); ctx.arc(sx, sy, 3.4, 0, 7); ctx.fill(); } } }
      if (pol.heli && pol.heli.active) draw(pol.heli.x, pol.heli.z, 'cop', '✈', 7, false);
    }
    for (const b of G.markers.blips) { const x = b.obj ? b.obj.x : b.x, zz = b.obj ? b.obj.z : b.z; if (b.obj && (b.obj.removed)) continue; if (P.interior && !b.interior) continue; draw(x, zz, b.type || 'dest', b.glyph, b.size || 8.5, true, b.color); }
    // player arrow
    const pa = wrap(P.yaw - yaw);
    ctx.save(); ctx.translate(c, c + 28); ctx.rotate(-pa);
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(6.5, 7); ctx.lineTo(0, 3.5); ctx.lineTo(-6.5, 7); ctx.closePath(); ctx.stroke(); ctx.fill(); ctx.restore();
    // north marker rides the rim
    const nr = S / 2 - 13, rn = this._rn || (this._rn = this.e.radar.querySelector('.radar-n'));
    rn.style.left = ((c + sa * nr) / S * 100) + '%'; rn.style.top = ((c - ca * nr) / S * 100) + '%';
  }
}
function wrap(a) { a = (a + Math.PI) % (Math.PI * 2); if (a < 0) a += Math.PI * 2; return a - Math.PI; }
function roundRect(ctx, x, y, w, h, r) { ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }

// Shared map painter (radar + pause map). Draws in world units.
export function drawMap(ctx, px, pz, R, z, full) {
  const inView = (x0, z0, x1, z1) => full || !(x1 < px - R || x0 > px + R || z1 < pz - R || z0 > pz + R);
  // land masses
  ctx.fillStyle = '#23262b';
  if (inView(-9, -6, 2006, 1921)) ctx.fillRect(-9, -6, 2015, 1927);
  ctx.fillStyle = '#c9b98a'; if (inView(-90, -6, -24, 1921)) ctx.fillRect(-88, -6, 64, 1927);
  ctx.fillStyle = '#7a6a52'; if (inView(-24, -6, -9, 1921)) ctx.fillRect(-24, -6, 15, 1927);
  ctx.fillStyle = '#2f3d2c'; if (inView(-300, -300, 2300, -6)) ctx.fillRect(-300, -300, 2600, 294);
  ctx.fillStyle = '#4a4d52'; if (inView(2006, 500, 2070, 1921)) ctx.fillRect(2006, 500, 64, 1421);
  ctx.fillStyle = '#2f3d2c'; if (inView(2006, -6, 2060, 500)) ctx.fillRect(2006, -6, 40, 506);
  const I = M.ISLAND;
  if (inView(I.x0, I.z0, I.x1, I.z1)) {
    ctx.fillStyle = '#c9b98a'; ctx.fillRect(I.x0, I.z0, I.x1 - I.x0, I.z1 - I.z0);
    ctx.fillStyle = '#3a4a34'; ctx.fillRect(I.x0 + 14, I.z0 + 14, I.x1 - I.x0 - 28, I.z1 - I.z0 - 28);
    ctx.fillStyle = '#33363c'; ctx.fillRect(I.x0 + 20, 2306, I.x1 - I.x0 - 40, I.z1 - 2306 - 20); ctx.fillRect(1606, 2200, I.x1 - 1606 - 20, 110);
    ctx.fillStyle = '#1c1e22'; ctx.fillRect(640, 2447.5, 1320, 45); ctx.fillStyle = '#c8c8c0'; for (let x = 700; x < 1900; x += 50) ctx.fillRect(x, 2469.2, 30, 1.6);
    ctx.fillStyle = '#23262b'; ctx.fillRect(1000 - 6, 2191, 612, 18); ctx.fillRect(1000 - 6, 2294, 612, 12); ctx.fillRect(994, 2200, 12, 100); ctx.fillRect(1594, 2200, 12, 100);
  }
  // bridge + pier
  ctx.fillStyle = '#23262b'; if (inView(1285, 1900, 1315, 2200)) { ctx.fillRect(1285, 1905, 30, 290); ctx.fillStyle = '#b8452c'; ctx.fillRect(1282, 1905, 3, 290); ctx.fillRect(1315, 1905, 3, 290); }
  ctx.fillStyle = '#7a6a52'; if (inView(-236, 922, -24, 978)) { ctx.fillRect(-196, 941, 172, 18); ctx.fillRect(-236, 922, 46, 56); }
  // blocks
  const bl = M.blocks;
  for (let i = 0; i < bl.length; i++) {
    const b = bl[i]; if (!inView(b.x0, b.z0, b.x1, b.z1)) continue;
    ctx.fillStyle = b.special === 'park' ? '#3f6a3a' : b.special === 'estate' ? '#3d5a38' : DCOL[b.district.id] || '#444';
    ctx.fillRect(b.x0, b.z0, b.x1 - b.x0, b.z1 - b.z0);
    if (z > 0.3 && b.rects) { ctx.fillStyle = b.district.id === 'CROWN' ? '#7c8698' : '#6e737c'; const rs = b.rects; for (let k = 0; k < rs.length; k++) { const r = rs[k]; ctx.fillRect(r.x0, r.z0, r.x1 - r.x0, r.z1 - r.z0); } }
  }
  if (z > 0.3) { ctx.fillStyle = '#6e737c'; const rs = G.world.buildingRects; for (let k = 0; k < rs.length; k++) { const r = rs[k]; if (r.block) continue; if (inView(r.x0, r.z0, r.x1, r.z1)) ctx.fillRect(r.x0, r.z0, r.x1 - r.x0, r.z1 - r.z0); } }
  // highways tint
  ctx.fillStyle = 'rgba(255,200,90,0.16)';
  if (inView(1287, -6, 1313, 1909)) ctx.fillRect(1291, -6, 18, 1915); if (inView(-9, 1187, 2006, 1213)) ctx.fillRect(-9, 1191, 2015, 18);
}
