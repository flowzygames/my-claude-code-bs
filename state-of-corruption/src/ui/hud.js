// Heads-up display: radar/minimap with a GPS route that follows the roads, vitals and stamina, wanted stars, objectives
// with distance, subtitles, notifications, a phone (messages and calls), speedometer, weapon wheel, hit/kill markers,
// damage direction, low-health heartbeat, mouse-capture prompt and screen effects. Scales with the window.
import * as THREE from 'three';
import { G } from '../g.js';
import { clamp, el, fmtMoney, fmtTime, dist2, damp } from '../util.js';
import * as M from '../world/map.js';
import { WEAPONS } from '../entities/combat.js';
import { Radar } from './radar.js';
import { paintMap } from './mapmodel.js';
import { WHEEL } from '../entities/weapons.js';
import { weaponIconHTML } from '../entities/weaponmodels.js';
import * as GL from './glyphs.js';

export const BLIP = {
  safe: { g: '⌂', c: '#6fd08c', n: 'Safehouse' }, gun: { g: '✦', c: '#ffb03d', n: 'Iron Sights Armory' }, clothes: { g: '☗', c: '#ff7ab8', n: 'Clothing' }, store: { g: '$', c: '#8fd0ff', n: '24/7 Store' },
  hospital: { g: '+', c: '#ff5a5a', n: 'Hospital' }, police: { g: '★', c: '#5a9bff', n: 'Police' }, food: { g: '♨', c: '#ffd9a0', n: 'Diner' }, club: { g: '♫', c: '#ff5af0', n: 'Nightclub' },
  car: { g: '◈', c: '#ff5a4a', n: 'Apex Motors' }, spray: { g: '✚', c: '#ff8a3d', n: 'Wrench Works' }, biz: { g: '▣', c: '#b8e06a', n: 'Business' }, garage: { g: '⚙', c: '#9ab0c8', n: 'Garage' }, mod: { g: '⚒', c: '#ff5ad0', n: 'Mod shop' }, pv: { g: '❖', c: '#5ad0ff', n: 'Your car' }, air: { g: '✈', c: '#cfe6ff', n: 'Airport' },
  mission: { g: '!', c: '#ffd23d', n: 'Mission' }, side: { g: '◆', c: '#7ad0ff', n: 'Side job' }, race: { g: '⚑', c: '#ff9a3d', n: 'Street race' }, target: { g: '✖', c: '#ff4a4a', n: 'Target' }, dest: { g: '●', c: '#ffd23d', n: 'Destination' }, way: { g: '◎', c: '#c98bff', n: 'Waypoint' }, enemy: { g: '', c: '#ff3b3b', n: 'Hostile' }, ally: { g: '', c: '#5ac8ff', n: 'Ally' }, cop: { g: '', c: '#5a9bff', n: 'Police' }, pickup: { g: '', c: '#6fd08c', n: 'Pickup' }, phone: { g: '☎', c: '#d0d0d0', n: 'Payphone' },
};
// weapon silhouettes (original, drawn as single paths in a 64x24 box)
export const WICON = {
  fists: 'M14 6h22c4 0 6 2 6 5v3c0 4-3 6-7 6H18c-3 0-6-2-6-5V9c0-2 1-3 2-3zM20 6v5M26 6v5M32 6v5',
  bat: 'M4 15l38-9c5-1 13-2 17-1 2 1 2 4 0 5-4 1-12 2-17 3L6 19c-2 0-3-3-2-4z',
  knife: 'M6 13h18v4H6zM24 11h3v8h-3zM27 12h20c5 0 9 1 12 3-3 1-7 2-12 2H27z',
  pistol: 'M8 6h40v6H24l-2 2v2l-3 6h-8l3-8H10l-2-2zM24 12h5v3h-5z',
  smg: 'M4 7h46v6H34v3h-5v-3h-4l-2 4v5h-7v-5l2-4H12l-3 3H4zM50 9h8v2h-8zM30 16v5h4v-5',
  shotgun: 'M2 8h50v4H2zM14 12h18v3H14zM40 12l-4 9h-8l3-9zM52 9h8v2h-8z',
  rifle: 'M2 9h8l2-2h30v6H32v4l-3 5h-6l2-5v-4h-5l-6 3-4 4H4l2-5H2zM42 9h18v2H42zM28 7v-3h5v3',
  grenade: 'M26 6h10v3H26zM31 2h6v3h-6zM31 9c7 0 11 4 11 8 0 4-5 6-11 6s-11-2-11-6c0-4 4-8 11-8z',
};
WICON.melee = WICON.bat; WICON.thrown = WICON.grenade; WICON.precision = WICON.rifle; WICON.heavy = WICON.rifle;
export const wsvg = (id, cls = '') => `<svg class="wsvg ${cls}" viewBox="0 0 64 24"><path d="${WICON[id] || WICON.fists}"/></svg>`;
const _v = new THREE.Vector3();
const ICONS = { msg: '✉', police: '★', hospital: '+', money: '$', biz: '▣', rep: '▲', phone: '☎', save: '⬇', info: 'i', warn: '!' };

export class Hud {
  constructor() {
    const ui = document.getElementById('ui');
    const r = this.root = el('div', 'hud' + (G.isTouch ? ' touchhud' : ''), `
      <div class="vignette"></div><div class="dmg"></div><div class="lowhp"></div><div class="ddir"></div>
      <div class="radar"><canvas width="240" height="240"></canvas><div class="radar-n">N</div>
        <div class="bars"><div class="bar hp"><i></i></div><div class="bar ar"><i></i></div></div><div class="bar st"><i></i></div></div>
      <div class="tr">
        <div class="stars"></div>
        <div class="mrow"><span class="money">$0</span></div><div class="moneyd"></div>
        <div class="weapon"><span class="wicon"></span><span class="wname"></span><span class="wammo"></span></div>
        <div class="clock"></div>
      </div>
      <div class="tl"><div class="mtitle"></div><div class="obj"></div><div class="odist"><i>▲</i><span></span></div><div class="timer"></div><div class="help"></div></div>
      <div class="notifs"></div>
      <div class="cross"><i></i><i></i><i></i><i></i><b></b><em></em></div>
      <div class="prompt"></div>
      <div class="capture"></div>
      <div class="vlabel"></div>
      <div class="subs"><div class="who"></div><div class="line"></div></div>
      <div class="callchip"><i>☎</i><div><b></b><span></span></div></div>
      <div class="big"><div class="bt"></div><div class="bs"></div></div>
      <div class="toast"><div class="tt"></div><div class="ts"></div></div>
      <div class="pick"></div>
      <div class="veh"><div class="vname"></div>
        <div class="gauge"><svg viewBox="0 0 120 120"><path class="g-bg" d="M23.4 96.6 A52 52 0 1 1 96.6 96.6"/><path class="g-red" d="M96.6 96.6 A52 52 0 0 0 111.6 66.4"/><path class="g-val" d="M23.4 96.6 A52 52 0 1 1 96.6 96.6"/></svg>
          <div class="g-num"><span class="spd">0</span><small class="unit">KM/H</small></div><div class="g-gear">N</div></div>
        <div class="vst"></div><div class="vbar"><i></i></div></div>
      <div class="district"><div class="dn"></div><div class="dt"></div></div>
      <div class="radio"></div>
      <div class="barks"></div>
      <div class="wheel"><div class="wh-ring"></div><div class="wh-c"><div class="wh-n"></div><div class="wh-a"></div></div></div>
      <div class="phone"><div class="ph-top"><b>9:41</b><span>PV-NET</span></div><div class="ph-tabs"><button data-t="msg">Messages</button><button data-t="calls">Calls</button><button data-t="car">Car</button><button data-t="taxi">Taxi</button></div><div class="ph-list"></div><div class="ph-foot">Close · N</div></div>
      <div class="lb lbt"></div><div class="lb lbb"></div>
      <div class="choice"></div>
      <div class="fade"></div>`, ui);
    const q = (s) => r.querySelector(s);
    this.e = { radar: q('.radar'), cv: q('.radar canvas'), hp: q('.hp i'), ar: q('.ar i'), arBar: q('.ar'), st: q('.st i'), stBar: q('.bar.st'), stars: q('.stars'), money: q('.money'), moneyd: q('.moneyd'), weapon: q('.weapon'), wicon: q('.wicon'), wname: q('.wname'), wammo: q('.wammo'), clock: q('.clock'), mtitle: q('.mtitle'), obj: q('.obj'), odist: q('.odist'), odA: q('.odist i'), odT: q('.odist span'), timer: q('.timer'), help: q('.help'), notifs: q('.notifs'), cross: q('.cross'), crossE: q('.cross em'), prompt: q('.prompt'), capture: q('.capture'), vlabel: q('.vlabel'), subs: q('.subs'), who: q('.subs .who'), line: q('.subs .line'), big: q('.big'), bt: q('.bt'), bs: q('.bs'), toast: q('.toast'), tt: q('.tt'), ts: q('.ts'), pick: q('.pick'), veh: q('.veh'), vname: q('.vname'), spd: q('.spd'), gval: q('.g-val'), gear: q('.g-gear'), vbar: q('.vbar i'), vst: q('.vst'), district: q('.district'), dn: q('.dn'), dt: q('.dt'), radio: q('.radio'), barks: q('.barks'), fade: q('.fade'), dmg: q('.dmg'), lowhp: q('.lowhp'), ddir: q('.ddir'), choice: q('.choice'), lbt: q('.lbt'), lbb: q('.lbb'), call: q('.callchip'), callN: q('.callchip b'), callS: q('.callchip span'), wheel: q('.wheel'), whRing: q('.wh-ring'), whN: q('.wh-n'), whA: q('.wh-a'), phone: q('.phone'), phList: q('.ph-list'), phTop: q('.ph-top b') };
    this.ctx = this.e.cv.getContext('2d');
    for (let i = 0; i < 5; i++) el('span', 'star', '★', this.e.stars);
    this.shownMoney = 0; this.radarT = 0; this.helpT = 0; this.bigT = 0; this.toastT = 0; this.pickT = 0; this.vnameT = 0; this.districtT = 0; this.lastDistrict = ''; this.hitT = 0; this.radioT = 0;
    this.barkEls = []; this.route = null; this.routeT = 0; this.waypoint = null; this.visible = true; this.fadeV = 0; this.fadeTarget = 0; this.fadeSpeed = 1; this.fadeCb = null; this.cinema = false;
    this.objText = ''; this.timerEnd = null; this.gpsTarget = null; this.zoom = 0.9; this.moneyT = 0; this.subT = 0; this.starFlash = 0; this.lastStars = -1; this.dmgV = 0; this.lowHpT = 0;
    this.routeLen = 0; this.routeTgt = null; this.beatT = 0; this.vlabelT = 0; this.captureT = 0; this.dash = 0;
    this.msgLog = []; this.callLog = []; this.phoneTab = 'msg'; this.phoneOpen = false; this._callName = null;
    // damage direction indicators (pooled)
    this.ddEls = []; for (let i = 0; i < 4; i++) { const d = el('div', 'dd', '<i></i>', this.e.ddir); this.ddEls.push({ el: d, t: 0, x: 0, z: 0 }); }
    // weapon wheel sectors
    // eight classes (weapons.js WHEEL); each sector shows the weapon picked in it, rendered from its model (combat.js)
    this.whSlots = WHEEL.map((c, i) => { const a = i * Math.PI / 4, s = el('div', 'wh-s', `<div class="wh-i">${wsvg('fists')}</div><em></em><span></span>`, this.e.whRing); s.style.left = (50 + Math.sin(a) * 37) + '%'; s.style.top = (50 - Math.cos(a) * 37) + '%'; s.dataset.i = i; return s; });
    this.e.whRing.addEventListener('pointerdown', (ev) => { const s = ev.target.closest && ev.target.closest('.wh-s'); if (s && G.combat) { G.combat.wheelPoint(+s.dataset.i); if (ev.pointerType !== 'touch') { G.combat.closeWheel(true); } } });
    // phone
    for (const b of r.querySelectorAll('.ph-tabs button')) b.onclick = () => { this.phoneTab = b.dataset.t; this._renderPhone(); };
    this.e.phone.addEventListener('pointerdown', (ev) => ev.stopPropagation());
    window.addEventListener('keydown', (ev) => { if (ev.code === 'Escape' && this.phoneOpen) { this.togglePhone(false); ev.stopImmediatePropagation(); } else if (this.phoneOpen) this._phoneKey(ev); }, true);
    r.querySelector('.ph-foot').onclick = () => this.togglePhone(false);
    GL.bind(r.querySelector('.ph-foot'), { kbm: '[[key:ArrowLeft]][[key:ArrowRight]] Tabs · [[key:ArrowUp]][[key:ArrowDown]] [[key:Enter]] · Close [[key:KeyN]]', pad: '[[B]] Close · [[LB]][[RB]] Tabs', touch: 'Close' }); // glyphs follow the device
    // a touch-screen handheld used with its controller (or a keyboard) gets the regular HUD, not the phone layout
    window.addEventListener('soc-device', (ev) => { this.root.classList.toggle('touchhud', G.isTouch && ev.detail === 'touch'); this._scale(); });
    this.setVisible(false);
    this._scale(); window.addEventListener('resize', () => this._scale());
    this.radar = new Radar(this); // minimap (radar.js)
  }
  // scale the corner clusters with the window (1366x768 laptops up to 2560x1600 panels)
  _scale() { const W = window.innerWidth, H = window.innerHeight, touch = G.isTouch && (!G.input || G.input.lastDevice === 'touch'); let s = touch ? 1 : clamp(Math.min(W / 1600, H / 900), 0.55, 1.55); if (!touch && G.ui && G.ui.hudScale) s = G.ui.hudScale(W, H, s); /* handheld mode and Interface size (handheld.js) */ document.documentElement.style.setProperty('--hs', s.toFixed(3)); }
  setVisible(v) { this.visible = v; this.root.classList.toggle('hidden', !v); if (!v && this.phoneOpen) this.togglePhone(false); }
  setCinema(on) { this.cinema = on; this.root.classList.toggle('cinema', on); const ui = document.getElementById('ui'); if (ui) ui.classList.toggle('cine', !!on); if (on && this.phoneOpen) this.togglePhone(false); }
  // ---- messages
  // text: a string or { kbm, pad, touch } with [[action]] glyph tokens (glyphs.js); it redraws when the device changes
  help(text, dur = 5) { if (this._helpTxt === text && this.helpT > 0.5) { this.helpT = Math.max(this.helpT, dur); return; } this._helpTxt = text; GL.bind(this.e.help, text); this.e.help.classList.add('on'); this.helpT = dur; }
  objective(text) { this.objText = text || ''; this.e.obj.innerHTML = this.objText; this.e.obj.classList.toggle('on', !!text); if (text) { this.e.obj.classList.remove('pulse'); void this.e.obj.offsetWidth; this.e.obj.classList.add('pulse'); if (G.audio) G.audio.play('objective', 0.35); } }
  missionTitle(t) { this.e.mtitle.textContent = t || ''; this.e.mtitle.classList.toggle('on', !!t); }
  setTimer(seconds, label = '') { this.timerEnd = seconds == null ? null : G.time + seconds; this.timerLabel = label; if (seconds == null) this.e.timer.classList.remove('on'); }
  timeLeft() { return this.timerEnd == null ? Infinity : this.timerEnd - G.time; }
  bigMessage(title, sub = '', color = '#ffd23d', dur = 4) { this.e.bt.textContent = title; this.e.bs.textContent = sub; this.e.bt.style.color = color; this.e.big.classList.remove('on'); void this.e.big.offsetWidth; this.e.big.classList.add('on'); this.bigT = dur; }
  toast(title, sub = '', color = '#ffd23d', dur = 3.5) { this.e.district.classList.remove('on'); this.districtT = 0; this.e.tt.textContent = title; this.e.ts.textContent = sub; this.e.tt.style.color = color; this.e.toast.classList.add('on'); this.toastT = dur; }
  pickupText(t) { this.e.pick.textContent = t; this.e.pick.classList.remove('on'); void this.e.pick.offsetWidth; this.e.pick.classList.add('on'); this.pickT = 2.2; }
  notify(title, text, icon = 'msg', dur = 7) {
    const n = el('div', 'notif n-' + icon, `<div class="ni">${ICONS[icon] || '✉'}</div><div class="nb"><div class="nt">${title}</div><div class="nx">${text}</div></div>`, this.e.notifs);
    if (G.audio) G.audio.play('notify', 0.4);
    setTimeout(() => n.classList.add('out'), dur * 1000); setTimeout(() => n.remove(), dur * 1000 + 500);
    while (this.e.notifs.children.length > 4) this.e.notifs.firstChild.remove();
    this.msgLog.push({ title, text, icon, clock: G.sky ? G.sky.clock : '', day: G.sky ? G.sky.dayCount : 0 }); if (this.msgLog.length > 60) this.msgLog.shift();
    if (this.phoneOpen) this._renderPhone();
  }
  vehicleName(name, cls) { this.e.vname.innerHTML = `<b>${name}</b><span>${cls}</span>`; this.vnameT = 4; this.e.vname.classList.add('on'); }
  radioName(name, track) { this.e.radio.innerHTML = `<b>${name}</b><span>${track || ''}</span>`; this.e.radio.classList.add('on'); this.radioT = 3.5; }
  weaponChanged() { this.e.weapon.classList.remove('bump'); void this.e.weapon.offsetWidth; this.e.weapon.classList.add('bump'); }
  wantedChanged(n, up) { if (up) this.starFlash = 2.5; }
  // hit marker: white for a hit, gold for a headshot, red and bigger for a kill (kill confirm plays a tick)
  hitMarker(kill, head = false, melee = false) {
    this.hitT = kill ? 0.42 : 0.16; const c = this.e.cross;
    c.classList.remove('hit', 'kill', 'head'); void c.offsetWidth; c.classList.add('hit'); if (kill) c.classList.add('kill'); else if (head) c.classList.add('head');
    if (kill) { this.e.crossE.textContent = head ? 'HEADSHOT' : melee ? 'KO' : ''; if (G.audio) G.audio.play('tick', 0.55, 0.6); } else if (G.audio && !melee) G.audio.play('tick', 0.18, 1.6);
    if (kill && G.combat && G.combat.stats) { /* kills are counted by peds */ }
  }
  damageFlash(k, from) {
    this.dmgV = Math.min(1, this.dmgV + k);
    if (from && typeof from === 'object' && from.x !== undefined && G.player) { // which way it came from
      let d = this.ddEls.find((x) => x.t <= 0) || this.ddEls.reduce((a, b) => (a.t < b.t ? a : b));
      d.x = from.x; d.z = from.z; d.t = 1.1; d.k = clamp(k, 0.35, 1);
    }
  }
  moneyDelta(d) {
    const m = this.e.moneyd; m.textContent = (d > 0 ? '+' : '−') + fmtMoney(Math.abs(d)); m.className = 'moneyd on ' + (d > 0 ? 'pos' : 'neg'); this.moneyT = 2.2;
    const f = el('div', 'mpop ' + (d > 0 ? 'pos' : 'neg'), (d > 0 ? '+' : '−') + fmtMoney(Math.abs(d)), this.e.money); setTimeout(() => f.remove(), 1700);
    this.e.money.classList.remove('tick'); void this.e.money.offsetWidth; this.e.money.classList.add('tick');
  }
  subtitle(who, text, color = '#ffd23d', dur = 4) {
    this.e.who.textContent = who || ''; this.e.who.style.color = color; this.e.line.textContent = text; this.e.subs.classList.add('on'); this.subT = dur;
    if (this._callName && this.callLog.length) { const c = this.callLog[this.callLog.length - 1]; if (c.lines.length < 40) c.lines.push([who, text]); }
  }
  clearSubtitle() { this.e.subs.classList.remove('on'); this.subT = 0; }
  // phone call indicator: name of the caller, ringing or connected. null hides it. Calls are kept in the phone's log.
  setCall(name, ringing = false) {
    const c = this.e.call; if (!name) { c.classList.remove('on', 'ring'); this._callName = null; return; }
    if (name !== this._callName) { this._callName = name; this.callLog.push({ name, clock: G.sky ? G.sky.clock : '', lines: [] }); if (this.callLog.length > 30) this.callLog.shift(); if (this.phoneOpen) this._renderPhone(); }
    this.e.callN.textContent = name; this.e.callS.textContent = ringing ? 'Incoming call' : 'On the line'; c.classList.add('on'); c.classList.toggle('ring', !!ringing);
  }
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
  setWaypoint(x, z) { if (this.waypoint) { G.markers.removeBlip(this.waypoint); this.waypoint = null; } if (x == null) { this.routeT = 0; return; } this.waypoint = G.markers.addBlip({ x, z, type: 'way', name: 'Waypoint', route: true }); this.routeT = 0; }
  // small label at the top of the screen (camera view names and the like)
  flashLabel(t) { this.e.vlabel.textContent = t; this.e.vlabel.classList.add('on'); this.vlabelT = 1.3; }
  coverHint(on) { void on; this._pr = null; }
  // ---- weapon wheel
  wheel(open, sel) {
    const w = this.e.wheel; w.classList.toggle('on', !!open);
    if (!open) return;
    const cb = G.combat;
    this.whSlots.forEach((s, i) => {
      const f = cb.wheelInfo(i), id = f.id, has = !!id && cb.has(id), it = has ? cb.inv[id] : null, W = id ? WEAPONS[id] : null;
      s.classList.toggle('own', has); s.classList.toggle('sel', i === sel); s.classList.toggle('cur', !!id && WEAPONS[cb.cur].slot === i);
      if (s._id !== id) { s._id = id; s.firstChild.innerHTML = (id && weaponIconHTML(id)) || wsvg(id || WHEEL[i].id); }
      s.children[1].textContent = f.n > 1 ? (f.k + 1) + '/' + f.n : '';
      s.lastChild.textContent = !has ? WHEEL[i].name : W.ranged ? (it.clip + it.ammo) : W.thrown ? 'x' + it.ammo : '';
    });
    const f = cb.wheelInfo(sel), id = f.id, W = id ? WEAPONS[id] : null;
    this.e.whN.textContent = W && cb.has(id) ? W.name : WHEEL[sel] ? WHEEL[sel].name : '—';
    this.e.whA.innerHTML = W && cb.has(id) ? (W.ranged ? cb.inv[id].clip + ' / ' + cb.inv[id].ammo : W.thrown ? cb.inv[id].ammo + ' carried' : 'Melee') + (f.n > 1 ? `<div class="wh-sub">${G.input.lastDevice === 'pad' ? 'Ⓧ' : 'scroll'} · ${f.k + 1} of ${f.n}</div>` : '') : 'Nothing here yet';
  }
  // ---- phone: messages and calls you have had, newest first
  togglePhone(on = !this.phoneOpen) {
    if (on && (!this.visible || this.cinema || (G.player && G.player.dead))) return;
    this.phoneOpen = on; this.e.phone.classList.toggle('on', on);
    G.input.setUiMode(on);
    if (on) { this._renderPhone(); if (G.audio) G.audio.play('select', 0.35); } else if (G.audio) G.audio.play('click', 0.3);
  }
  // the phone by keyboard alone (no mouse needed): left / right change the tab, up / down pick a button, Enter presses it
  _phoneKey(ev) {
    const c = ev.code, tabs = ['msg', 'calls', 'car', 'taxi'], B = [...this.e.phList.querySelectorAll('button:not([disabled])')]; if (ev.repeat && c === 'Enter') return;
    if (c === 'ArrowLeft' || c === 'ArrowRight') { this.phoneTab = tabs[(tabs.indexOf(this.phoneTab) + (c === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length]; this._phSel = 0; this._phKb = true; this._renderPhone(); if (G.audio) G.audio.play('click', 0.3); }
    else if (c === 'ArrowDown' || c === 'ArrowUp') { this._phKb = true; if (B.length) this._phSel = clamp((this._phSel || 0) + (c === 'ArrowDown' ? 1 : -1), 0, B.length - 1); else this.e.phList.scrollTop += c === 'ArrowDown' ? 60 : -60; this._phoneMark(); }
    else if (c === 'Enter') { this._phKb = true; const b = B[clamp(this._phSel || 0, 0, B.length - 1)]; if (b) b.click(); }
    else return;
    ev.preventDefault(); ev.stopImmediatePropagation();
  }
  _phoneMark() { const B = [...this.e.phList.querySelectorAll('button:not([disabled])')]; this._phSel = clamp(this._phSel || 0, 0, Math.max(0, B.length - 1)); B.forEach((b, i) => b.classList.toggle('kbsel', !!this._phKb && i === this._phSel && G.input.lastDevice === 'kbm')); const b = B[this._phSel]; if (b && this._phKb && b.scrollIntoView) b.scrollIntoView({ block: 'nearest' }); }
  _renderPhone() {
    const L = this.e.phList; L.innerHTML = ''; this.e.phTop.textContent = G.sky ? G.sky.clock : '';
    for (const b of this.root.querySelectorAll('.ph-tabs button')) b.classList.toggle('on', b.dataset.t === this.phoneTab);
    if (this.phoneTab === 'msg') {
      if (!this.msgLog.length) el('div', 'ph-empty', 'No messages yet.', L);
      for (let i = this.msgLog.length - 1; i >= 0; i--) { const m = this.msgLog[i]; el('div', 'ph-row', `<i class="n-${m.icon}">${ICONS[m.icon] || '✉'}</i><div><b>${m.title}</b><small>${m.clock}</small><p>${m.text}</p></div>`, L); }
    } else if (this.phoneTab === 'car') { if (G.garage) G.garage.renderPhone(L); // personal vehicles: deliver, locate, insurance (game/garage.js)
    } else if (this.phoneTab === 'taxi') { if (G.taxi) G.taxi.renderPhone(L); // Valencia Cab Co. and the places list (game/taxi.js)
    } else {
      if (G.taxi) G.taxi.renderContacts(L); // people you can ring: the cab firm (game/taxi.js)
      if (!this.callLog.length) el('div', 'ph-empty', 'No calls yet.', L);
      for (let i = this.callLog.length - 1; i >= 0; i--) { const c = this.callLog[i]; el('div', 'ph-row call', `<i>☎</i><div><b>${c.name}</b><small>${c.clock}</small>${c.lines.slice(0, 6).map((l) => `<p><em>${l[0]}</em> ${l[1]}</p>`).join('')}</div>`, L); }
    }
    this._phoneMark();
  }

  // ---------------------------------------------------------------- per frame
  update(dt) {
    const P = G.player, e = this.e;
    // fade
    if (this.fadeV !== this.fadeTarget) { const s = this.fadeSpeed * dt; this.fadeV = this.fadeV < this.fadeTarget ? Math.min(this.fadeTarget, this.fadeV + s) : Math.max(this.fadeTarget, this.fadeV - s); e.fade.style.opacity = this.fadeV; if (this.fadeV === this.fadeTarget && this.fadeCb) { const cb = this.fadeCb; this.fadeCb = null; cb(); } }
    if (!P) return;
    if (G.input.hit('phone') && G.mode === 'play' && !(G.menus && G.menus.open)) this.togglePhone();
    // timers
    if (this.helpT > 0) { this.helpT -= dt; if (this.helpT <= 0) e.help.classList.remove('on'); }
    if (this.bigT > 0) { this.bigT -= dt; if (this.bigT <= 0) e.big.classList.remove('on'); }
    if (this.toastT > 0) { this.toastT -= dt; if (this.toastT <= 0) e.toast.classList.remove('on'); }
    if (this.pickT > 0) { this.pickT -= dt; if (this.pickT <= 0) e.pick.classList.remove('on'); }
    if (this.vnameT > 0) { this.vnameT -= dt; if (this.vnameT <= 0) e.vname.classList.remove('on'); }
    if (this.radioT > 0) { this.radioT -= dt; if (this.radioT <= 0) e.radio.classList.remove('on'); }
    if (this.moneyT > 0) { this.moneyT -= dt; if (this.moneyT <= 0) e.moneyd.classList.remove('on'); }
    if (this.subT > 0) { this.subT -= dt; if (this.subT <= 0) e.subs.classList.remove('on'); }
    if (this.hitT > 0) { this.hitT -= dt; if (this.hitT <= 0) e.cross.classList.remove('hit', 'kill', 'head'); }
    if (this.vlabelT > 0) { this.vlabelT -= dt; if (this.vlabelT <= 0) e.vlabel.classList.remove('on'); }
    // damage: red flash, direction arcs, and a heartbeat when you're nearly done
    this.dmgV = Math.max(0, this.dmgV - dt * 1.4);
    const low = P.health < 30 && !P.dead ? 1 - P.health / 30 : 0;
    if (low > 0 && !G.paused && G.mode === 'play') { this.beatT -= dt; if (this.beatT <= 0) { this.beatT = 1.05 - low * 0.35; this._beat = 1; if (G.audio) { G.audio.play('thud', 0.32 + low * 0.3, 0.8); setTimeout(() => G.audio && G.audio.play('thud', 0.22 + low * 0.2, 0.75), 190); } } }
    this._beat = Math.max(0, (this._beat || 0) - dt * 2.6);
    e.dmg.style.opacity = this.dmgV * 0.75;
    e.lowhp.style.opacity = low > 0 ? (0.5 + low * 0.5) * (0.72 + this._beat * 0.28) : 0;
    { const cy = G.cam ? G.cam.yaw : 0; for (const d of this.ddEls) { if (d.t <= 0) { if (d.on) { d.on = false; d.el.style.opacity = 0; } continue; } d.t -= dt; d.on = true; const a = Math.atan2(d.x - P.x, d.z - P.z) - cy; d.el.style.transform = `rotate(${(-a * 57.2958).toFixed(1)}deg)`; d.el.style.opacity = (Math.min(1, d.t * 2) * d.k).toFixed(2); } }
    if (!this.visible) return;
    // vitals
    e.hp.style.width = clamp(P.health / P.maxHealth * 100, 0, 100) + '%'; e.hp.parentNode.classList.toggle('low', P.health < 30);
    e.ar.style.width = clamp(P.armor, 0, 100) + '%'; e.arBar.style.opacity = P.armor > 0 ? 1 : 0.25;
    const st = P.stamina ?? 1; e.st.style.width = (st * 100).toFixed(1) + '%'; e.stBar.classList.toggle('on', st < 0.99 && !P.inVehicle); e.stBar.classList.toggle('ex', !!P.exhausted);
    // money ticker
    if (this.shownMoney !== P.money) { const d = P.money - this.shownMoney; this.shownMoney = Math.abs(d) < 3 ? P.money : this.shownMoney + d * Math.min(1, dt * 8); e.money.textContent = fmtMoney(this.shownMoney); }
    // wanted: stars blink while they search for you, flash white when the level rises
    const pol = G.police, lvl = pol ? pol.level : 0;
    if (this.starFlash > 0) this.starFlash -= dt;
    const searching = pol && lvl > 0 && !pol.seen, blink = searching ? Math.sin(G.time * 8) > -0.2 : true, fl = this.starFlash > 0 && Math.sin(G.time * 18) > 0;
    const key = lvl + (blink ? 10 : 0) + (fl ? 100 : 0) + (searching ? 1000 : 0);
    if (key !== this.lastStars) { this.lastStars = key; const sts = e.stars.children; for (let i = 0; i < 5; i++) sts[i].className = 'star' + (i < lvl ? (blink ? ' on' : ' dim') + (fl ? ' fl' : '') : ''); e.stars.classList.toggle('active', lvl > 0); e.stars.classList.toggle('search', !!searching); }
    // weapon
    const cb = G.combat, w = cb.current();
    const wkey = cb.cur + cb.ammoText() + (cb.reloadT > 0 ? 'r' : '');
    if (wkey !== this._wkey) { this._wkey = wkey; e.wname.textContent = w.name; e.wammo.textContent = cb.reloadT > 0 ? 'RELOADING' : cb.ammoText(); e.wicon.innerHTML = weaponIconHTML(w.id) || wsvg(w.id); e.weapon.classList.toggle('reload', cb.reloadT > 0); }
    // clock
    const ck = G.sky.clock; if (ck !== this._ck) { this._ck = ck; e.clock.innerHTML = `<b>${ck}</b> ${['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'][G.sky.dayCount % 7]} · ${G.sky.weatherName}`; }
    // mission timer
    if (this.timerEnd != null) { const t = this.timerEnd - G.time; e.timer.textContent = (this.timerLabel ? this.timerLabel + '  ' : '') + fmtTime(t); e.timer.classList.add('on'); e.timer.classList.toggle('low', t < 15); }
    // crosshair: opens with spread, closes when steady
    const resultOn = G.menus && (G.menus.resultT > 0 || G.menus.open === 'result');
    const showCross = !P.inVehicle && !P.dead && w.ranged && !P.controlLocked && !(P.interior && P.interior.noWeapons) && !this.cinema && !P.wheelOpen && !this.phoneOpen && !resultOn;
    e.cross.classList.toggle('on', showCross);
    if (showCross) { e.cross.classList.toggle('aim', P.aiming); const sp = clamp(((w.spread || 0) + (cb.bloom || 0)) * 260 * (P.aiming ? 0.7 : 1) + (P.speed > 3 ? 4 : 0), 0, 18); if (Math.abs(sp - (this._csp || 0)) > 0.4) { this._csp = sp; e.cross.style.setProperty('--cs', sp.toFixed(1) + 'px'); } }
    // prompt
    let pr = '';
    if (!P.controlLocked && !P.dead && !this.cinema && !P.wheelOpen && !resultOn && !this.phoneOpen) { // (no prompt behind the open phone)
      // context prompts: keys, or the controller's own glyphs for the current binding (glyphs.js); touch shows none
      const kb = G.input.lastDevice === 'kbm', pad = G.input.lastDevice === 'pad', K = (a) => (kb || pad ? GL.actGlyph(a, 'foot') : '');
      if (P.interact && P.interact.prompt) { pr = K('action') + ' ' + (typeof P.interact.prompt === 'function' ? P.interact.prompt() : P.interact.prompt); const hp = G.taxi && !P.inVehicle && G.taxi.hailPrompt(K); if (hp) pr += ' · ' + hp; } // (beside a shop door a free cab still gets its hail prompt, game/taxi.js)
      else if (P.cover) { const C = P.cover, T = G.isTouch && !kb && !pad; pr = T ? `${C.low ? 'AIM pops up over cover' : C.edge ? 'AIM leans out' : 'Slide to an edge to lean out'} · FIRE blind-fires` : `${K('cover')} Leave cover · ${K('aim')} ${C.low ? 'Pop up and aim' : C.edge ? 'Peek and aim' : 'Move to an edge to peek'} · ${K('fire')} Blind fire`; }
      else if (P.state === 'foot' && !P.interior) { const v = P.findVehicle(); if (v) pr = (G.taxi && G.taxi.prompt(v, K)) || K('action') + (v.driver && v.driver !== 'player' && !v.driver.dead ? ' Jack ' : ' Enter ') + v.s.name; else if (G.taxi) pr = G.taxi.hailPrompt(K); this._nearVeh = v; this._hailPr = !v && !!pr; const sp = G.social ? G.social.prompt(K) : ''; if (sp) pr = pr ? pr + ' · ' + sp : sp; } // (a free cab in sight: the hail prompt, game/taxi.js)
      if (G.isTouch) G.input.setTouchContext(P.wheelOpen ? 'wheel' : P.inVehicle ? 'car' : 'foot', { action: P.inVehicle ? 'EXIT' : (P.interact && P.interact.prompt) ? 'USE' : (pr && !P.cover ? (this._hailPr ? 'HAIL' : 'ENTER') : ''), sub: G.activities && G.activities.subAvailable(), cover: !!P.cover, aim: !!P.aiming, armed: w.ranged && !P.interiorNoWeapons });
    } else if (G.isTouch) G.input.setTouchContext(P.wheelOpen ? 'wheel' : 'none');
    if (pr !== this._pr) { this._pr = pr; e.prompt.innerHTML = pr; e.prompt.classList.toggle('on', !!pr); }
    // mouse capture prompt (pointer lock needs a click; some embedded frames refuse it)
    { const inp = G.input; let cap = ''; if (G.mode === 'play' && !this.cinema && !(G.menus && G.menus.open) && !this.phoneOpen && !P.controlLocked) { if (inp.needsCapture && inp.needsCapture()) cap = 'Click to capture the mouse'; else if (inp.lockFailed && !G.isTouch && inp.lastDevice === 'kbm' && (this.captureT += dt) < 8) cap = 'Mouse capture is blocked here · move the cursor to a screen edge or use the arrow keys to turn'; } if (cap !== this._cap) { this._cap = cap; e.capture.textContent = cap; e.capture.classList.toggle('on', !!cap); } }
    // vehicle panel: arc gauge, gear, health
    const v = P.vehicle;
    e.veh.classList.toggle('on', !!v && !this.cinema);
    if (v) {
      const sp = Math.round(v.kmh()); if (sp !== this._sp) { this._sp = sp; e.spd.textContent = sp; }
      const frac = clamp(Math.abs(v.vf) / (v.s.top * 1.05), 0, 1); if (Math.abs(frac - (this._gf || 0)) > 0.004) { this._gf = frac; e.gval.style.strokeDashoffset = (245 * (1 - frac)).toFixed(1); }
      const gr = v.vf < -0.5 && v.throttle < 0 ? 'R' : v.speed < 0.3 && Math.abs(v.throttle) < 0.1 ? 'N' : String(v.gear); if (gr !== this._gr) { this._gr = gr; e.gear.textContent = gr; }
      e.veh.classList.toggle('redline', v.rpm > 0.92);
      // the car's condition: a bar that follows the stages (green, yellow, amber, red) and a word for what is happening;
      // once it is alight the bar and the label count the seconds left, with a tick for each
      const stg = v.stage ? v.stage() : 0, cnd = v.cond ? v.cond() : clamp(v.health / v.maxHealth, 0, 1), sec = stg === 4 ? Math.ceil(v.fuse()) : -1;
      e.vbar.style.width = (stg === 4 ? v.fuseK() : cnd) * 100 + '%'; e.vbar.style.background = stg === 0 ? '#9ad06a' : stg === 1 ? '#c8d05a' : stg === 2 ? '#ffb03d' : '#ff4a3a';
      const key = stg * 100 + sec;
      if (key !== this._vk) {
        const st0 = this._vk === undefined ? -1 : Math.floor(this._vk / 100); this._vk = key;
        e.vst.textContent = stg === 4 ? 'ON FIRE · ' + sec : stg === 3 ? 'ENGINE CRITICAL' : stg === 2 ? 'SMOKING' : '';
        e.veh.classList.toggle('crit', stg === 3); e.veh.classList.toggle('fire', stg === 4);
        if (stg === 4 && G.audio) G.audio.play('tick', sec <= 3 ? 0.9 : 0.55);
        if (stg === 3 && st0 < 3 && st0 >= 0) this.help('The engine is failing. One more hard knock and it catches fire.', 4);
      }
    } else this._vk = undefined;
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
    this.radarT -= dt; this.dash += dt;
    if (this.radarT <= 0) { this.radarT = G.quality.radarEvery || (G.quality.level === 0 ? 0.066 : 0.033); this.drawRadar(this._radarDt + dt); this._radarDt = 0; } else this._radarDt = (this._radarDt || 0) + dt;
    // GPS route upkeep
    this.routeT -= dt;
    if (this.routeT <= 0) {
      this.routeT = 0.8; let tgt = null;
      for (const b of G.markers.blips) if (b.route) { tgt = b; if (b !== this.waypoint) break; }
      this.routeTgt = tgt;
      if (tgt && !P.interior) {
        const tx = tgt.obj ? tgt.obj.x : tgt.x, tz = tgt.obj ? tgt.obj.z : tgt.z, dd = dist2(tx, tz, P.x, P.z);
        this.route = dd > 45 ? roadRoute(P.x, P.z, tx, tz) : null; this.routeCol = BLIP[tgt.type] ? BLIP[tgt.type].c : '#ffd23d';
        this.routeLen = this.route ? polyLen(this.route) : dd;
        if (tgt === this.waypoint && dd < 18) { this.setWaypoint(null); if (G.audio) G.audio.play('objective', 0.3); }
      } else { this.route = null; this.routeLen = 0; }
    }
    // distance to the objective, with an arrow that points the way
    { const t = this.routeTgt; let txt = ''; if (t && !P.interior && this.objText) { const tx = t.obj ? t.obj.x : t.x, tz = t.obj ? t.obj.z : t.z, dd = Math.max(dist2(tx, tz, P.x, P.z), this.route ? this.routeLen : 0); txt = dd > 1000 ? (dd / 1000).toFixed(1) + ' km' : Math.round(dd / 5) * 5 + ' m'; const a = Math.atan2(tx - P.x, tz - P.z) - (G.cam ? G.cam.yaw : 0); e.odA.style.transform = `rotate(${(-a * 57.2958).toFixed(0)}deg)`; } if (txt !== this._odt) { this._odt = txt; e.odT.textContent = txt; e.odist.classList.toggle('on', !!txt); } }
  }

  drawRadar(dt = 0.033) { this.radar.draw(dt); }
}
function polyLen(p) { let l = 0; for (let i = 1; i < p.length; i++) l += Math.hypot(p[i].x - p[i - 1].x, p[i].z - p[i - 1].z); return l; }
// nearest point on the road grid (only on segments that exist)
function snapRoad(x, z) {
  const P = M.PITCH, i = Math.round(x / P), j = Math.round(z / P), dv = Math.abs(x - i * P), dh = Math.abs(z - j * P);
  const vOk = M.segV(i, Math.floor(z / P)), hOk = M.segH(Math.floor(x / P), j);
  if (vOk && (dv <= dh || !hOk)) return { x: i * P, z, d: dv };
  if (hOk) return { x, z: j * P, d: dh };
  return null;
}
// GPS route along the roads: snap both ends onto the road grid so the line never cuts through a block
export function roadRoute(ax, az, bx, bz) {
  const r = M.routeBetween(ax, az, bx, bz); if (!r) return null;
  const sa = snapRoad(ax, az), sb = snapRoad(bx, bz);
  const out = [r[0]];
  if (sa && sa.d > 3 && sa.d < 60) out.push({ x: sa.x, z: sa.z });
  for (let i = 1; i < r.length - 1; i++) { const p = r[i], q = out[out.length - 1]; if (Math.hypot(p.x - q.x, p.z - q.z) > 2) out.push(p); }
  if (sb && sb.d > 3 && sb.d < 60) { const q = out[out.length - 1]; if (Math.hypot(sb.x - q.x, sb.z - q.z) > 2) out.push({ x: sb.x, z: sb.z }); }
  out.push(r[r.length - 1]);
  // drop doglegs: if the first road point lies behind the snapped start, skip it
  if (out.length > 3 && sa && sa.d > 3) { const a = out[1], b = out[2], c = out[3]; if ((b.x - a.x) * (c.x - b.x) + (b.z - a.z) * (c.z - b.z) < 0) out.splice(2, 1); }
  return out;
}
// polyline with rounded corners
function routePath(ctx, pts, rad) {
  ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].z);
  for (let i = 1; i < pts.length - 1; i++) { const a = pts[i - 1], b = pts[i], c = pts[i + 1], r = Math.min(rad, Math.hypot(b.x - a.x, b.z - a.z) / 2, Math.hypot(c.x - b.x, c.z - b.z) / 2); ctx.arcTo(b.x, b.z, c.x, c.z, Math.max(0.1, r)); }
  const l = pts[pts.length - 1]; ctx.lineTo(l.x, l.z);
}
export function drawRoute(ctx, pts, col, px, t) {
  ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  routePath(ctx, pts, 14);
  ctx.strokeStyle = 'rgba(8,10,14,0.88)'; ctx.lineWidth = 9 * px; ctx.stroke();
  ctx.strokeStyle = col; ctx.lineWidth = 5.6 * px; ctx.stroke();
  ctx.setLineDash([3 * px, 11 * px]); ctx.lineDashOffset = -t * 26 * px; ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 2.2 * px; ctx.stroke();
  ctx.restore();
}

// Shared map painter, kept for callers of the old API: draws the map model in world units around (px, pz).
export function drawMap(ctx, px, pz, R, z, full) { if (full) paintMap(ctx, -400, -400, 2500, 2700, z); else paintMap(ctx, px - R, pz - R, px + R, pz + R, z); }
