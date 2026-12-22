// Weapons in use: player and NPC gunfire (recoil patterns, range falloff, penetration, locational damage, suppressors,
// optics and scopes), impacts by surface with decals, melee, thrown weapons (frag, sticky, molotov, smoke, mines),
// launchers (40 mm and rockets), the stun gun, fire, explosions, the weapon wheel and the held-weapon views.
// The catalogue lives in weapons.js, the models in weaponmodels.js, vehicle damage in destruction.js.
import * as THREE from 'three';
import { G } from '../g.js';
import { padAimAssist } from '../engine/input.js';
import { clamp, rand, rayCylinder, wrapAngle, dampAngle, chance } from '../util.js';
import { groundHeight, surfaceAt, districtAt, WATER_Y } from '../world/map.js';
import { WEAPONS, WEAPON_ORDER, WHEEL, ATTACH, OPTICS, FINISHES, statsFor } from './weapons.js';
import { WeaponViews, weaponModel, weaponMaterial } from './weaponmodels.js';
import { Decals, DK } from './decals.js';
import { Destruction } from './destruction.js';
import { PTYPES, ptype } from './particles.js';

export { WEAPONS, WEAPON_ORDER };
// street furniture solid enough to hide behind: prop type -> height that stops a bullet
export const PROP_COVER_H = { dumpster: 1.5, busstop: 2.4, phone: 2.3, crate: 1.1, barrier: 1.05, bench: 0.95, mailbox: 1.25, newsbox: 1.15, tree: 3, tree2: 3, pine: 3, palm: 3 };
// what a bullet sees: height of each prop and what it is made of. Thin ones a strong round goes through.
const PROP_H = { hydrant: 0.8, lamp: 7, lampDeco: 4.5, tlight1: 5, tlight2: 5, tlight3: 5, trash: 1.0, bench: 0.9, mailbox: 1.25, newsbox: 1.15, cone: 0.7, barrier: 1.05, phone: 2.3, meter: 1.4, sign: 2.6, busstop: 2.4, dumpster: 1.5, crate: 1.1, tree: 3, tree2: 3, pine: 3, palm: 3, streetSign: 2.8, bollard: 1.0, bikerack: 0.9, cafeTable: 0.8, cart: 1.2, pole: 6, bags: 0.6, barrel: 1.0, pallet: 0.3, mailbox2: 1.2, planter: 0.8, rock: 0.8 };
const PROP_MAT = { hydrant: 'metal', lamp: 'metal', lampDeco: 'metal', tlight1: 'metal', tlight2: 'metal', tlight3: 'metal', trash: 'metal', bench: 'wood', mailbox: 'metal', newsbox: 'metal', cone: 'dirt', barrier: 'concrete', phone: 'glass', meter: 'metal', sign: 'metal', busstop: 'glass', dumpster: 'metal', crate: 'wood', tree: 'wood', tree2: 'wood', pine: 'wood', palm: 'wood', streetSign: 'metal', bollard: 'metal', bikerack: 'metal', cafeTable: 'metal', cart: 'metal', pole: 'metal', bags: 'dirt', barrel: 'metal', pallet: 'wood', mailbox2: 'wood', planter: 'concrete', rock: 'concrete' };
const PROP_THIN = { bench: 0.25, newsbox: 0.3, mailbox: 0.45, barrier: 0.3, busstop: 0.2, phone: 0.3, crate: 0.35, trash: 0.3, cart: 0.35, cafeTable: 0.1, sign: 0.1, pallet: 0.1, bags: 0.2 };
const ZONE_MUL = { head: 2.6, torso: 1, arm: 0.6, leg: 0.65 };
const DRIVEBY = ['smg2', 'smg', 'mpistol', 'pistol45', 'pistol', 'revolver', 'sawnoff'];
const _pr = [], _pr2 = [];
const _dir = new THREE.Vector3(), _mz = { x: 0, y: 0, z: 0 }, _v = new THREE.Vector3(), _wl = { x: 0, y: 0 }, _m4 = new THREE.Matrix4();

// particles of our own
PTYPES.splinter = ptype({ c0: [0.5, 0.33, 0.17], s0: 0.06, s1: 0.04, life: 0.9, g: 13, drag: 0.6, f0: 10, spin: 14, bounce: 0.3, fin: 0 });
PTYPES.woodDust = ptype({ c0: [0.62, 0.5, 0.36], a: 0.45, s0: 0.12, s1: 0.7, life: 0.6, drag: 2.2, fn: 4, spin: 2 });
PTYPES.smokeScreen = ptype({ c0: [0.86, 0.87, 0.88], c1: [0.78, 0.79, 0.8], a: 0.55, s0: 1.5, s1: 7.5, life: 7, g: -0.18, drag: 1.4, fn: 4, spin: 0.25, fin: 0.25 });
PTYPES.zap = ptype({ add: 1, c0: [1.2, 2.4, 4.6], c1: [0.4, 0.8, 2.6], a: 0.9, s0: 0.18, s1: 0.05, life: 0.12, f0: 6, fin: 0 });
PTYPES.muzzleSmoke = ptype({ c0: [0.8, 0.8, 0.8], a: 0.22, s0: 0.12, s1: 0.75, life: 0.9, g: -0.4, drag: 1.8, fn: 4, spin: 1 });

const CSS = `
.sc-ov{position:absolute;inset:0;pointer-events:none;opacity:0;transition:opacity .07s;z-index:4;--r:44vh}
.sc-ov.on{opacity:1}
.sc-ov .m{position:absolute;inset:0;background:radial-gradient(circle at 50% 50%,rgba(20,40,60,.06) 0,rgba(10,20,30,.12) calc(var(--r) - 30px),rgba(0,0,0,.94) var(--r),#000 calc(var(--r) + 40px))}
.sc-ov svg{position:absolute;left:50%;top:50%;width:calc(var(--r) * 2);height:calc(var(--r) * 2);transform:translate(-50%,-50%)}
.sc-ov .bt{position:absolute;left:50%;top:calc(50% + var(--r) - 46px);transform:translateX(-50%);font:700 12px var(--body);letter-spacing:2px;color:rgba(255,255,255,.55)}
.sc-dot{position:absolute;left:50%;top:50%;width:6px;height:6px;margin:-3px 0 0 -3px;border-radius:50%;background:#ff3a26;box-shadow:0 0 6px 2px rgba(255,40,20,.75);opacity:0;pointer-events:none;z-index:4}
.sc-dot.on{opacity:.95}
.hud.scoped .cross{opacity:0!important}
.wimg{display:block;object-fit:contain;filter:drop-shadow(0 1px 1px rgba(0,0,0,.6))}
.hud .wicon .wimg{width:78px;height:30px}
.wh-s .wimg{width:78px;height:30px}
.wh-s em{position:absolute;right:6px;top:4px;font:700 10px var(--body);font-style:normal;color:rgba(255,255,255,.6)}
.wh-sub{font:600 12px var(--body);color:#cfd6df;margin-top:3px;letter-spacing:.5px}
`;
const RET = {
  x2: '<svg viewBox="-100 -100 200 200"><g stroke="#111" stroke-width="0.8" fill="none"><line x1="-100" y1="0" x2="-6" y2="0"/><line x1="6" y1="0" x2="100" y2="0"/><line x1="0" y1="6" x2="0" y2="100"/><line x1="0" y1="-100" x2="0" y2="-6"/></g><circle r="1.4" fill="#ff3a26"/></svg>',
  x4: '<svg viewBox="-100 -100 200 200"><g stroke="#111" fill="none"><line x1="-100" y1="0" x2="-30" y2="0" stroke-width="2.2"/><line x1="30" y1="0" x2="100" y2="0" stroke-width="2.2"/><line x1="0" y1="30" x2="0" y2="100" stroke-width="2.2"/><line x1="-30" y1="0" x2="-4" y2="0" stroke-width="0.6"/><line x1="4" y1="0" x2="30" y2="0" stroke-width="0.6"/><line x1="0" y1="4" x2="0" y2="30" stroke-width="0.6"/>' + [8, 14, 20, 26].map((y, i) => `<line x1="${-6 + i}" y1="${y}" x2="${6 - i}" y2="${y}" stroke-width="0.6"/>`).join('') + '</g><path d="M-3.5 3.5 L0 0 L3.5 3.5" stroke="#ff3a26" stroke-width="1" fill="none"/></svg>',
  x8: '<svg viewBox="-100 -100 200 200"><g stroke="#0c0c0c" fill="#0c0c0c"><line x1="-100" y1="0" x2="-40" y2="0" stroke-width="3"/><line x1="40" y1="0" x2="100" y2="0" stroke-width="3"/><line x1="0" y1="40" x2="0" y2="100" stroke-width="3"/><line x1="0" y1="-100" x2="0" y2="-40" stroke-width="3"/><line x1="-40" y1="0" x2="40" y2="0" stroke-width="0.4"/><line x1="0" y1="-40" x2="0" y2="40" stroke-width="0.4"/>' + [-32, -24, -16, -8, 8, 16, 24, 32].map((d) => `<circle cx="${d}" cy="0" r="0.9"/><circle cx="0" cy="${d}" r="0.9"/>`).join('') + '</g></svg>',
};

export class Combat {
  constructor(scene) {
    this.inv = { fists: { have: true, clip: 0, ammo: 0 } };
    this.cur = 'fists'; this.cool = 0; this.reloadT = 0; this.reloadDur = 1; this.meleeT = 0; this.meleeHit = false; this.target = null; this.lockT = 0;
    this.stats = { shots: 0, hits: 0, kills: 0, headshots: 0 };
    this.combo = 0; this.lastMeleeT = -9; this.meleeHeavy = false; this.bloom = 0; this.hitStopT = 0; this._tsBase = null;
    this.wheelOpen = false; this.wheelSel = -1; this.wheelX = 0; this.wheelY = 0; this.wheelHoldT = 0; this.wheelPick = [];
    this.sprayN = 0; this.rpPhase = 0; this.lastFireT = -9; this.scopeK = 0; this.scopeOn = false; this.breath = 1; this.swayT = 0; this.sway = { x: 0, y: 0 }; this.lightT = 0;
    this.proj = []; this.fires = []; this.smokes = []; this.stunned = []; this.burning = []; this._pmesh = new Map();
    this.views = new WeaponViews(scene);
    this.decals = G.decals = new Decals(scene);
    this.dest = G.destruction = new Destruction(scene);
    // peds.js runs from live grenades: { x, z, t: seconds left on the fuse }, rebuilt every frame
    this.grenades = [];
    if (typeof document !== 'undefined') {
      const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
      const ui = document.getElementById('ui') || document.body;
      this.scEl = document.createElement('div'); this.scEl.className = 'sc-ov'; this.scEl.innerHTML = '<div class="m"></div><div class="ret"></div><div class="bt"></div>'; ui.appendChild(this.scEl);
      this.dotEl = document.createElement('div'); this.dotEl.className = 'sc-dot'; ui.appendChild(this.dotEl);
    }
    if (G.test) {
      G.test.armAll = (ammo = 400) => { for (const id of WEAPON_ORDER) if (id !== 'fists') this.give(id, WEAPONS[id].thrown ? 10 : ammo, true); G.player.armor = 100; };
      G.test.fit = (id, mods, finish) => { const it = this.item(id); if (!it) return; Object.assign(it.mods, mods); for (const k in mods) if (mods[k]) it.own[mods[k]] = true; if (finish) { it.finish = finish; it.fins[finish] = true; } };
    }
  }
  // ---------------------------------------------------------------- inventory and stats
  item(id) { const it = this.inv[id]; if (!it) return null; if (!it.mods) it.mods = {}; if (!it.own) it.own = {}; if (!it.finish) it.finish = 'factory'; if (!it.fins) it.fins = { factory: true }; return it; }
  statOf(id) { const it = this.item(id); return statsFor(id, it && it.mods); }
  current() { return this.statOf(this.cur); }
  has(id) { return !!(this.inv[id] && this.inv[id].have); }
  give(id, ammo = 0, quiet = false) {
    const w = WEAPONS[id]; if (!w) return;
    let it = this.inv[id]; const isNew = !it || !it.have;
    if (!it) it = this.inv[id] = { have: true, clip: 0, ammo: 0 };
    it.have = true; this.item(id);
    if (w.ranged) { const s = this.statOf(id); if (isNew) { it.clip = s.clip; it.ammo += Math.max(0, ammo); } else it.ammo += ammo; it.ammo = Math.min(it.ammo, 999); }
    if (w.thrown) { it.ammo = Math.min(25, it.ammo + Math.max(1, ammo)); }
    if (isNew && !quiet && this.cur === 'fists' && G.player && !G.player.inVehicle) this.select(id);
    return isNew;
  }
  addAmmo(id, n) { const it = this.inv[id]; if (it && it.have) it.ammo = Math.min(999, it.ammo + n); }
  confiscate() { for (const id in this.inv) { if (id !== 'fists') { const it = this.inv[id]; it.ammo = Math.floor(it.ammo * 0.5); } } }
  select(id) { if (!this.has(id) || this.cur === id) return; this.cur = id; this.reloadT = 0; this.scopeK = 0; this.cool = Math.max(this.cool, 0.2); this.sprayN = 0; this._applyShape(); if (G.audio) G.audio.play('switch', 0.4); if (G.hud) G.hud.weaponChanged(); }
  cycle(dir) {
    const owned = WEAPON_ORDER.filter((w) => this.has(w) && (!WEAPONS[w].thrown || this.inv[w].ammo > 0));
    let i = owned.indexOf(this.cur); i = (i + dir + owned.length) % owned.length; this.select(owned[i]);
  }
  // attachments and finishes (the workshop calls these)
  fit(id, att) { const it = this.item(id), A = ATTACH[att]; if (!it || !A) return; it.mods[A.slot] = it.mods[A.slot] === att ? undefined : att; this._clampClip(id); }
  unfit(id, slot) { const it = this.item(id); if (it) { it.mods[slot] = undefined; this._clampClip(id); } }
  setFinish(id, f) { const it = this.item(id); if (it && FINISHES[f]) it.finish = f; }
  _clampClip(id) { const it = this.inv[id], s = this.statOf(id); if (it && s.clip && it.clip > s.clip) { it.ammo += it.clip - s.clip; it.clip = s.clip; } }
  _applyShape() { const P = G.player; if (P && !P.inVehicle) P.ch.weapon = (P.interior && P.interior.noWeapons) ? 'none' : WEAPONS[this.cur].shape; }
  ammoText() { const w = this.current(), it = this.inv[this.cur]; if (!it) return ''; if (w.ranged) return it.clip + ' / ' + it.ammo; if (w.thrown) return 'x' + it.ammo + (this.cur === 'sticky' && this._stickies() ? '  ·  R detonates' : ''); return ''; }
  // how far the camera zooms when aiming (camera.js), 0..1
  aimZoom() { const w = this.current(); if (!w.ranged) return 0.2; const k = { pistol: 0.25, smg: 0.35, shotgun: 0.15, rifle: 0.9, precision: 1, heavy: 0.55, special: 0.2 }[w.cls] ?? 0.3; return Math.min(1.2, k + (w.opticId === 'dot' ? 0.25 : 0)); }

  // ---- time scale: weapon-wheel slow motion and melee hit-stop share one owner, so the base rate always comes back
  _timeScale() {
    let want = 1;
    if (this.wheelOpen) want = 0.25;
    if (this.hitStopT > 0) { this.hitStopT -= G.dt || 0.016; want = Math.min(want, 0.07); }
    if (want < 1) { if (this._tsBase == null) this._tsBase = G.timeScale ?? 1; G.timeScale = this._tsBase * want; }
    else if (this._tsBase != null) { G.timeScale = this._tsBase; this._tsBase = null; }
  }
  // ---- weapon wheel: eight classes, each holding every owned weapon of that class. Point at a class; scroll (or the
  // next-weapon button) picks within it; release to equip.
  wheelList(i) { return WEAPON_ORDER.filter((id) => WEAPONS[id].slot === i && this.has(id) && !(WEAPONS[id].thrown && this.inv[id].ammo <= 0)); }
  wheelInfo(i) { const L = this.wheelList(i), p = this.wheelPick[i]; const id = p && L.includes(p) ? p : L.includes(this.cur) ? this.cur : L[L.length - 1] || null; return { id, list: L, n: L.length, k: L.indexOf(id), name: WHEEL[i].name }; }
  openWheel() { if (this.wheelOpen) return; const P = G.player; if (!P || P.dead || P.inVehicle || P.controlLocked) return; this.wheelOpen = true; P.wheelOpen = true; this.wheelX = this.wheelY = 0; this.wheelSel = WEAPONS[this.cur].slot; this.wheelPick[this.wheelSel] = this.cur; if (G.hud && G.hud.wheel) G.hud.wheel(true, this.wheelSel); if (G.audio) G.audio.play('switch', 0.3); }
  closeWheel(apply = true) {
    if (!this.wheelOpen) return; this.wheelOpen = false; if (G.player) G.player.wheelOpen = false;
    const info = this.wheelSel >= 0 ? this.wheelInfo(this.wheelSel) : null, id = info && info.id;
    if (apply && id && this.has(id) && !(WEAPONS[id].thrown && this.inv[id].ammo <= 0)) this.select(id);
    if (G.hud && G.hud.wheel) G.hud.wheel(false, -1);
  }
  wheelPoint(i) { if (i < 0 || i >= WHEEL.length) return; if (i !== this.wheelSel) { this.wheelSel = i; if (G.hud && G.hud.wheel) G.hud.wheel(true, i); if (G.audio) G.audio.play('tick', 0.25); } }
  wheelCycle(d) { const i = this.wheelSel; if (i < 0) return; const f = this.wheelInfo(i); if (f.n < 2) return; this.wheelPick[i] = f.list[(f.k + d + f.n) % f.n]; if (G.hud && G.hud.wheel) G.hud.wheel(true, i); if (G.audio) G.audio.play('tick', 0.3); }
  _updateWheel(dt) {
    const inp = G.input, P = G.player;
    const held = inp.down('wheel') || (inp.t && inp.t.wheelHeld);
    if (!this.wheelOpen) { if (held && !P.inVehicle) { this.wheelHoldT += dt; if (this.wheelHoldT > (inp.lastDevice === 'kbm' ? 0 : inp.lastDevice === 'pad' ? 0.22 : 0.12)) this.openWheel(); /* pad: a tap under 0.22 s is next weapon (input.js) */ } else this.wheelHoldT = 0; return; }
    if (!held || P.dead || P.inVehicle || P.controlLocked) { this.closeWheel(!P.dead && !P.controlLocked); this.wheelHoldT = 0; return; }
    inp.look(_wl, dt); this.wheelX = clamp(this.wheelX + _wl.x, -160, 160); this.wheelY = clamp(this.wheelY + _wl.y, -160, 160);
    let ax = this.wheelX, ay = this.wheelY, far = Math.hypot(ax, ay) > 28;
    if (inp.pad && Math.hypot(inp.pad.lx, inp.pad.ly) > 0.5) { ax = inp.pad.lx; ay = inp.pad.ly; this.wheelX = ax * 100; this.wheelY = ay * 100; far = true; }
    if (far) { const a = Math.atan2(ax, -ay); this.wheelPoint(((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8); }
    const k = inp.weaponSlot(); if (k >= 0) { if (k === this.wheelSel) this.wheelCycle(1); else this.wheelPoint(k); }
    const wh = inp.takeWheel(); if (wh) this.wheelCycle(wh > 0 ? 1 : -1);
    if (inp.hit('next')) this.wheelCycle(1);
  }
  // number keys pick a class; pressing it again steps through that class
  _slotKey(k) {
    const f = this.wheelInfo(k); if (!f.n) return;
    if (WEAPONS[this.cur].slot === k && f.n > 1) { const i = f.list.indexOf(this.cur); this.select(f.list[(i + 1) % f.n]); this.wheelPick[k] = this.cur; }
    else this.select(f.id);
  }

  // ---------------------------------------------------------------- per-frame (player)
  update(dt) {
    const P = G.player, inp = G.input;
    this.cool -= dt; this.bloom = Math.max(0, this.bloom - dt * 0.09);
    this._updateProj(dt); this._updateFire(dt); this._updateStun(dt);
    if (P) this._updateWheel(dt);
    this._timeScale();
    this.views.pre();
    this._scope(dt, P);
    if (!P || P.dead || P.controlLocked) { this.meleeT = 0; this._playerViewPre(P); return; }
    const noW = P.interior && P.interior.noWeapons;
    P.interiorNoWeapons = !!noW;
    if (P.state !== 'vehicle') P.ch.weapon = noW ? 'none' : WEAPONS[this.cur].shape;
    this._playerViewPre(P);
    if (!this.wheelOpen) {
      const slot = inp.weaponSlot(); if (slot >= 0) this._slotKey(slot);
      const wh = inp.takeWheel(); if (wh) this.cycle(wh > 0 ? 1 : -1);
      if (inp.hit('next')) this.cycle(1);
    } else { inp.takeWheel(); return; }
    const w = this.current(), it = this.item(this.cur);
    this._aimAssist(P, w);
    // reload
    if (this.reloadT > 0) {
      this.reloadT -= dt;
      if (this.reloadT <= 0) { const need = w.clip - it.clip, take = Math.min(need, it.ammo); it.clip += take; it.ammo -= take; if (G.audio) G.audio.play('reloadEnd', 0.5); }
    }
    if (this.cur === 'sticky' && inp.hit('reload') && !P.inVehicle) { this.detonate(); }
    else if (w.ranged && this.reloadT <= 0 && it.clip < w.clip && it.ammo > 0 && (inp.hit('reload') && !P.inVehicle || it.clip === 0)) this._startReload(P, w, it);
    // melee swing progress
    if (this.meleeT > 0) {
      this.meleeT -= dt;
      const wm = this.meleeW || w;
      if (!this.meleeHit && this.meleeT < (this.meleeRate || wm.rate) * 0.55) { this.meleeHit = true; this._meleeStrike(P, wm, true); }
      if (this.meleeT <= 0) { P.ch.anim = 'idle'; }
    }
    if (noW) return;
    const firing = w.auto ? inp.down('fire') : inp.hit('fire') || (G.isTouch && inp.down('fire') && this.cool <= 0);
    if (P.state === 'vehicle') { if (inp.down('fire')) this._driveBy(P); return; }
    if (P.state !== 'foot' || P.rolling || P.vault) return;
    if (!firing || this.cool > 0) { if (!inp.down('fire')) this.lockT = 0; return; }
    if (w.melee) {
      if (P.cover) return;
      this.combo = G.time - this.lastMeleeT < 0.8 ? (this.combo + 1) % 3 : 0; this.lastMeleeT = G.time;
      const heavy = this.combo === 2 || P.gs > 5.6 || (w.fist && this.combo === 1);
      this.meleeKind = heavy ? (P.gs > 5.6 ? 'run' : 'heavy') : this.combo === 1 ? 'cross' : 'jab'; // how the hit lands on the body (charphys.js)
      this.meleeHeavy = heavy; this.meleeRate = w.rate * (heavy ? 1.3 : this.combo === 1 ? 0.85 : 1);
      this.meleeT = this.meleeRate; this.meleeHit = false; this.meleeW = w; this.cool = this.meleeRate * 0.92; P.ch.anim = 'punch'; P.ch.actionT = 0; P.ch.punchSide *= -1;
      const t = this._nearestInFront(P, 3.4, 1.25);
      if (t) { P.yaw = Math.atan2(t.x - P.x, t.z - P.z); const d = Math.hypot(t.x - P.x, t.z - P.z); if (d > w.range * 0.75) { P.lungeT = 0.16; P.lungeV = clamp((d - w.range * 0.7) / 0.16, 0, 14); } }
      if (G.audio) G.audio.play('whoosh', heavy ? 0.5 : 0.35, heavy ? 0.8 : 1);
      return;
    }
    if (w.thrown) { if (it.ammo > 0) { it.ammo--; this.cool = w.rate; this._throw(P, w); if (it.ammo <= 0 && !(this.cur === 'sticky' && this._stickies())) this.cycle(-1); } else if (this.cur === 'sticky') this.detonate(); return; }
    if (this.reloadT > 0) return;
    if (it.clip <= 0) { this.cool = 0.3; if (G.audio) G.audio.play('empty', 0.5); return; }
    it.clip--; this.cool = w.rate; P.lastShotT = G.time;
    this._playerShoot(P, w);
  }
  _startReload(P, w, it) {
    this.reloadT = this.reloadDur = w.reload; if (G.audio) G.audio.play('reload', 0.5);
    const V = this.views.player;
    if (V.valid && V.model) {
      const A = V.model.anchors;
      // revolvers and break-actions dump their empties; magazines fall out
      if (w.dumpShells) { const n = Math.min(w.clip - it.clip, w.clip); for (let i = 0; i < n; i++) { _v.set(0, A.muzzle[1] - 0.01, 0.01).applyMatrix4(V.root.matrix); this.views.brass.eject(w.dumpShells, _v.x, _v.y, _v.z, rand(-0.3, 0.3), -0.4, rand(-0.3, 0.3), 0, 0); } }
      else if (V.parts.mag) { _m4.multiplyMatrices(V.root.matrix, V.parts.mag.matrix); this.views.brass.dropMag(V.model.mag, weaponMaterial(it.finish), _m4, P.vx * 0.5, P.vz * 0.5); }
    }
  }
  _playerViewPre(P) {
    if (!P) return; const V = this.views.player;
    const it = this.item(this.cur), w = WEAPONS[this.cur];
    // only when the hand holds this weapon's pose (a story scene may have put a phone or a bag in it)
    const show = P.state !== 'vehicle' && !P.dead && !(P.interior && P.interior.noWeapons) && w.model && !this.scopeOn && P.ch.weapon !== 'none' && P.ch.weapon === w.shape || (w.fist && P.state === 'foot' && !this.scopeOn && P.ch.weapon === 'none');
    P.ch.drawWeapon = !(show && w.model);
    if (show && w.model) V.set(this.cur, it ? it.mods : {}, it ? it.finish : 'factory');
    this._viewShow = show;
  }
  // after the character batch has drawn: guns into hands, decals, scope camera
  lateUpdate(dt) {
    const P = G.player; if (!P) return;
    const V = this.views.player, w = this.current(), it = this.item(this.cur);
    const night = G.sky ? Math.max(G.sky.lampsOn || 0, G.sky.interior ? 1 : 0) : 0;
    if (P.aiming || G.time - P.lastShotT < 2) this.lightT = 2.5; else this.lightT -= dt;
    const st = this._vs || (this._vs = { ray: (ox, oy, oz, dx, dy, dz, m) => this.rayAll(ox, oy, oz, dx, dy, dz, m, G.player, G.player.vehicle).t });
    st.hidden = !this._viewShow; st.reloadK = this.reloadT > 0 ? 1 - this.reloadT / this.reloadDur : 0; st.magOut = this.reloadT > 0 && st.reloadK > 0.12 && st.reloadK < 0.62; st.empty = it && w.ranged && it.clip <= 0;
    st.heavyKick = w.cls === 'heavy' || w.cls === 'precision' || w.cls === 'shotgun';
    st.lightOn = !!w.light && night > 0.3 && this.lightT > 0 && !P.inVehicle; st.lightK = 1;
    st.laserOn = !!w.laser && !P.inVehicle && !P.sprinting && P.state === 'foot';
    V.update(dt, P.ch, st);
    this.views.left(P.ch, this.cur === 'sticky' && this._viewShow && (this._stickies() || (it && it.ammo > 0)) ? 'detonator' : null);
    // a hot barrel smokes for a moment after a long burst
    this.heat = Math.max(0, (this.heat || 0) - dt * 0.35);
    if (this.heat > 0.6 && G.time - this.lastFireT > 0.25 && V.valid && G.particles) { this._hsT = (this._hsT || 0) - dt; if (this._hsT <= 0) { this._hsT = 0.07; G.particles.spawn('muzzleSmoke', V.muzzle.x, V.muzzle.y, V.muzzle.z, rand(-0.1, 0.1), rand(0.3, 0.6), rand(-0.1, 0.1), 0.5 + Math.min(1, this.heat - 0.6)); } }
    // a lit rag on the molotov in your hand
    if (this.cur === 'molotov' && V.valid && V.model && V.model.anchors.tip && G.particles) { this._ragT = (this._ragT || 0) - dt; if (this._ragT <= 0) { this._ragT = 0.05; const tp = V.model.anchors.tip; _v.set(tp[0], tp[1], tp[2]).applyMatrix4(V.root.matrix); G.particles.spawn('fire', _v.x, _v.y, _v.z, rand(-0.1, 0.1), rand(0.4, 0.9), rand(-0.1, 0.1), 0.22); } }
    this.views.post(dt);
    this.decals.update(dt);
    // scope: the view moves to the eye, narrows and sways
    if (this.scopeOn) {
      const cam = G.camera, C = G.cam, h = P.ch.look.height || 1, ey = P.y + (P.crouched || (P.cover && !P.exposed) ? 1.1 : 1.58) * h;
      const fx = Math.sin(C.vYaw), fz = Math.cos(C.vYaw);
      cam.position.set(P.x + fx * 0.25, ey, P.z + fz * 0.25);
      cam.rotation.set(-C.vPitch - this.sway.y, C.vYaw + Math.PI + this.sway.x, 0, 'YXZ');
      const fov = w.opticDef.fov || 20; if (Math.abs(cam.fov - fov) > 0.01) { cam.fov = fov; cam.updateProjectionMatrix(); }
    }
  }
  // scoped optics: overlay, hide the body, hold breath to steady an 8x
  _scope(dt, P) {
    const w = this.current(), od = w.ranged && w.opticDef;
    const want = !!(P && od && od.scope && P.aiming && G.input.down('aim') && P.state === 'foot' && !P.rolling && !this.wheelOpen && G.mode === 'play' && G.cam && G.cam.aimK > 0.55);
    this.scopeK = clamp(this.scopeK + (want ? dt * 8 : -dt * 10), 0, 1);
    const on = want && this.scopeK > 0.5;
    if (on !== this.scopeOn) {
      this.scopeOn = on; if (this.scEl) this.scEl.classList.toggle('on', on);
      if (G.hud && G.hud.root) G.hud.root.classList.toggle('scoped', on);
      if (P && P.ch) { if (on) { this._chWas = P.ch.visible; P.ch.visible = false; } else if (!(G.cam && G.cam._hidP)) P.ch.visible = true; }
      if (!on && G.cam) G.cam.first = false;
    }
    if (on && this.scEl && this._ret !== w.opticId) { this._ret = w.opticId; this.scEl.querySelector('.ret').innerHTML = RET[w.opticId] || RET.x4; } // each optic its own reticle
    // red dot: a small HUD dot while aimed through it
    if (this.dotEl) this.dotEl.classList.toggle('on', !!(P && w.opticId === 'dot' && P.aiming && G.cam && G.cam.aimK > 0.7 && !this.scopeOn));
    // sway: stronger with magnification, calmer crouched; sprint key holds the breath for a few seconds
    if (on) {
      const mag = od.fov ? 60 / od.fov : 1, hold = G.input.down('sprint') && this.breath > 0;
      this.breath = clamp(this.breath + (hold ? -dt / 4 : dt / 6), 0, 1); this.swayT += dt * (hold ? 0.3 : 1);
      const a = (od.sway ? 0.0042 : 0.0016) * (P.crouched ? 0.55 : 1) * (hold ? 0.12 : 1) * Math.min(1, mag / 4);
      this.sway.x = Math.sin(this.swayT * 0.9) * a + Math.sin(this.swayT * 2.3) * a * 0.3; this.sway.y = Math.sin(this.swayT * 1.3 + 1) * a * 0.7;
      if (this.scEl) this.scEl.querySelector('.bt').textContent = od.sway ? (hold ? 'HOLDING BREATH' : this.breath < 0.2 ? '' : (G.input.lastDevice === 'pad' ? 'L3' : 'SHIFT') + ' · HOLD BREATH') : '';
    } else { this.sway.x = this.sway.y = 0; }
  }

  _nearestInFront(P, range, cone, hostileOnly = false) {
    let best = null, bs = Infinity;
    for (const p of G.peds.list) {
      if (p.dead || p.vehicle) continue; if (hostileOnly && !p.hostile) continue;
      const dx = p.x - P.x, dz = p.z - P.z, d = Math.hypot(dx, dz); if (d > range || Math.abs(p.y - P.y) > 2) continue;
      const a = Math.abs(wrapAngle(Math.atan2(dx, dz) - P.yaw)); if (a > cone) continue;
      const s = d + a * 2; if (s < bs) { bs = s; best = p; }
    }
    return best;
  }
  _meleeStrike(att, w, isPlayer) {
    const fx = Math.sin(att.yaw), fz = Math.cos(att.yaw);
    let hitAny = false;
    const test = (t) => {
      if (t === att || t.dead || (t.inVehicle) || t.vehicle) return;
      const dx = t.x - att.x, dz = t.z - att.z, d = Math.hypot(dx, dz); if (d > w.range || Math.abs(t.y - att.y) > 1.5) return;
      if (d > 0.3 && (dx * fx + dz * fz) / d < 0.35) return;
      const heavy = isPlayer && this.meleeHeavy, was = t.dead;
      if (t.ch && t.ch.physHit) { const strike = w.blade ? 'knife' : (w.melee && !w.fist && w.id !== 'fists') ? 'bat' : isPlayer ? (this.meleeKind || 'jab') : ['jab', 'cross', 'hook', 'body', 'jab'][Math.floor(Math.random() * 5)]; t.ch.physHit({ kind: 'melee', strike, w: w.id, from: att, dx: fx, dy: 0, dz: fz, dmg: w.dmg, flinch: !!t.isPlayer && (strike === 'jab' || strike === 'cross' || strike === 'knife') }); }
      // a blade in the back of someone who has not seen you coming
      const back = w.blade && isPlayer && t.state !== 'attack' && (Math.sin(t.yaw) * fx + Math.cos(t.yaw) * fz) > 0.5;
      t.damage(w.dmg * rand(0.85, 1.2) * (isPlayer ? (heavy ? 1.75 : 1) * (back ? 3 : 1) : 0.6), att, 'melee', fx, fz); hitAny = true;
      if (heavy && !t.dead && t.launch && !t.vehicle && !(t.ch && t.ch._rag)) { /* the character physics decides when it can */ const L = w.heavyLaunch || 6.5; t.launch(fx * L, 3.4 * (L / 6.5), fz * L, 'melee'); }
      if (isPlayer) { if (G.hud) G.hud.hitMarker(t.dead && !was, false, true); this.hitStopT = heavy ? 0.1 : 0.05; if (G.cam) G.cam.punch(fx * (heavy ? 0.12 : 0.05), 0, fz * (heavy ? 0.12 : 0.05)); if (G.audio && heavy) G.audio.playAt('bodyHit', t.x, t.y + 1, t.z, 0.8); }
      if (G.particles) G.particles.burst(w.blade ? 'blood' : 'puff', t.x, t.y + 1.3, t.z, heavy ? 6 : 3, 1.5);
      if (w.blade && G.decals && chance(0.35)) { const gy = groundHeight(t.x, t.z, t.y); G.decals.add(DK.blood, t.x + rand(-0.4, 0.4), gy, t.z + rand(-0.4, 0.4), 0, 1, 0, { size: rand(0.25, 0.4), alpha: 0.8 }); }
    };
    if (isPlayer) for (const p of G.peds.list) test(p); else test(G.player);
    if (isPlayer && !hitAny) { // dent cars, smash glass
      const v = G.vehicles.nearest(att.x + fx, att.z + fz, 2.4);
      if (v) { v.damage(w.dmg * 0.8, 'player'); hitAny = true; if (w.metal || w.id === 'bat' || w.id === 'golf') { const wd = this.dest.st(v); if (++wd.glass >= 2) this.dest.shatter(v, att.x + fx * 1.2, att.y + 1.3, att.z + fz * 1.2); } if (v.driver && v.driver !== 'player' && v.ai && v.ai.onHit) v.ai.onHit(6, G.player.vehicle || { isPlayer: true }); }
    }
    if (G.audio) G.audio.playAt(hitAny ? (w.id === 'bat' || w.id === 'golf' || w.id === 'crowbar' ? 'batHit' : 'punch') : 'whoosh', att.x, att.y + 1, att.z, hitAny ? 0.8 : 0.25);
    if (hitAny && isPlayer && G.cam) G.cam.shake(this.meleeHeavy ? 0.3 : 0.14);
    if (hitAny && isPlayer && G.police) G.police.crime('assault', att.x, att.z);
  }

  // auto-aim: best target near the crosshair
  _assistTarget(ox, oy, oz, dir, range, cone, hostileOnly = false) {
    let best = null, bs = cone;
    for (const p of G.peds.list) {
      if (p.dead || p.hid || (hostileOnly && !p.hostile && !(p.state === 'attack' && p.target === G.player))) continue;
      const ty = p.y + (p.vehicle ? 1.0 : (p.aimY || 1.15));
      const dx = p.x - ox, dy = ty - oy, dz = p.z - oz, d = Math.hypot(dx, dy, dz); if (d > range || d < 0.5) continue;
      const dot = (dx * dir.x + dy * dir.y + dz * dir.z) / d; const ang = Math.acos(clamp(dot, -1, 1));
      const w = ang * (p.hostile ? 0.45 : 1.3) + (p.hostile ? 0 : 0.02); if (w < bs && G.col.lineOfSight(ox, oy, oz, p.x, ty, p.z) && !this.smokeBlocks(ox, oz, p.x, p.z)) { bs = w; best = p; }
    }
    return best;
  }
  _aimAssist(P, w) {
    const inp = G.input, C = G.cam, aiming = P.aiming && w.ranged && !P.inVehicle && !P.wheelOpen;
    const fresh = aiming && !this._aimWas; this._aimWas = aiming;
    if (!aiming || !C || this.scopeOn) return;
    let mode = G.settings.aimAssist || 'auto';
    if (mode === 'auto') mode = inp.lastDevice === 'kbm' ? (inp.locked ? 'off' : 'light') : 'strong';
    if (mode === 'off') return;
    if (inp.lastDevice === 'pad') { padAimAssist(this, P, w, fresh, mode); return; } // sticks: snap, slow-down and a gentle pull (input.js)
    const strong = mode === 'strong', cam = G.camera, rdt = Math.min(0.1, G.dt || 0.016);
    C.dir(_dir);
    const t = this._assistTarget(cam.position.x, cam.position.y, cam.position.z, _dir, Math.min(w.range, 75), fresh ? (strong ? 0.42 : 0.24) : (strong ? 0.2 : 0.1), true);
    if (!t) return;
    const ty = t.y + (t.vehicle ? 1.0 : (t.aimY || 1.25)), dx = t.x - cam.position.x, dy = ty - cam.position.y, dz = t.z - cam.position.z, hd = Math.hypot(dx, dz);
    const wy = Math.atan2(dx, dz), wp = -Math.atan2(dy, hd);
    const k = fresh ? (strong ? 0.9 : 0.55) : 1 - Math.exp(-(strong ? 3.4 : 1.3) * rdt);
    C.yaw += wrapAngle(wy - C.yaw) * k; C.pitch += (wp - C.pitch) * k;
  }
  // world muzzle of a shooter: the modelled gun when it was drawn last frame, else the rig's estimate
  _muzzle(who, out) { const V = who === G.player ? this.views.player : who._wv; if (V && V.valid && V.frame >= G.frame - 2) { out.x = V.muzzle.x; out.y = V.muzzle.y; out.z = V.muzzle.z; return out; } return who.ch.muzzle(out); }
  _eject(who, w) {
    if (!w.shell) return; const V = who === G.player ? this.views.player : who._wv; if (!V || !V.valid || !V.model) return;
    const A = V.model.anchors, e = A.eject; if (!e) return; const M = V.root.matrix.elements;
    _v.set(e[0], e[1], e[2]).applyMatrix4(V.root.matrix);
    const sx = A.ejectDown ? -M[4] : -M[0], sy = A.ejectDown ? -M[5] : -M[1] + 0.3, sz = A.ejectDown ? -M[6] : -M[2];
    this.views.brass.eject(w.shell, _v.x, _v.y, _v.z, sx, sy, sz, M[8], M[10], who.vx || 0, who.vz || 0);
  }

  // ---------------------------------------------------------------- the player's shot
  _playerShoot(P, w) {
    const cam = G.camera, C = G.cam;
    C.dir(_dir);
    if (this.scopeOn && (this.sway.x || this.sway.y)) { const yw = C.vYaw + this.sway.x, pt = C.vPitch + this.sway.y, cp = Math.cos(pt); _dir.set(Math.sin(yw) * cp, -Math.sin(pt), Math.cos(yw) * cp); }
    let ox = cam.position.x, oy = cam.position.y, oz = cam.position.z;
    const blind = !!(P.cover && !P.exposed);
    if (blind) { const cv = P.cover; ox = P.x - cv.nx * 0.45; oy = P.y + Math.max(1.2, Math.min(cv.h, 2.2) + 0.22); oz = P.z - cv.nz * 0.45; }
    const startT = blind ? 0 : Math.max(0, (P.x - ox) * _dir.x + (P.headY() - oy) * _dir.y + (P.z - oz) * _dir.z);
    const aaOff = G.settings.aimAssist === 'off', assist = !aaOff && !this.scopeOn && (G.input.lastDevice !== 'kbm' || !G.input.locked || G.settings.aimAssist === 'strong');
    const cone = this.scopeOn ? 0 : aaOff ? 0.015 : G.input.lastDevice === 'touch' ? 0.34 : assist ? 0.16 : 0.03;
    const tgt = cone > 0 ? this._assistTarget(ox, oy, oz, _dir, w.range, cone) : null;
    if (tgt) { const ty = tgt.y + (tgt.vehicle ? 1.0 : (tgt.aimY || 1.2)); _v.set(tgt.x - ox, ty - oy, tgt.z - oz).normalize(); if (assist) { _dir.lerp(_v, G.input.lastDevice === 'touch' ? 1 : 0.8).normalize(); if (G.input.lastDevice === 'touch') { C.yaw = dampAngle(C.yaw, Math.atan2(_v.x, _v.z), 9, 0.016); } } else _dir.lerp(_v, 0.35).normalize(); }
    P.yaw = Math.atan2(_dir.x, _dir.z); P.ch.yaw = P.yaw; P.ch.recoil = 1; P.ch.anim = 'aim';
    P.ch.aimPitch = clamp(Math.asin(clamp(_dir.y, -1, 1)), -0.9, 0.9);
    const mz = this._muzzle(P, _mz), mzx = mz.x, mzy = mz.y, mzz = mz.z;
    this.stats.shots++;
    // spray: rounds in quick succession walk the recoil pattern
    if (G.time - this.lastFireT > w.rate * 2.2 + 0.14) { this.sprayN = 0; this.rpPhase = rand(-0.6, 0.6); } else this.sprayN++;
    this.lastFireT = G.time;
    this.views.player.fired(w); this._eject(P, w); if (w.auto && !w.supp) this.heat = Math.min(2, (this.heat || 0) + (w.cls === 'heavy' ? 0.06 : 0.035));
    if (w.proj) { this._launch(P, w, mzx, mzy, mzz, _dir); this._afterShot(P, w); return; }
    if (w.stun) { this._stunShot(P, w, ox, oy, oz, startT, mzx, mzy, mzz); this._afterShot(P, w); return; }
    const n = w.pellets || 1, aimed = P.aiming && G.input.down('aim');
    const base = aimed ? w.spread * (w.aimSpread || 1) * 0.7 : (w.hipSpread || w.spread) * (w.hipMul || 1);
    let anyHit = false;
    for (let i = 0; i < n; i++) {
      const sp = (base + this.bloom * (this.scopeOn ? 0.2 : 1)) * (P.speed > 3 ? 1.6 : 1) * (blind ? 3.6 : 1) * (P.crouched && !blind ? 0.85 : 1);
      const dx = _dir.x + rand(-sp, sp), dy = _dir.y + rand(-sp, sp), dz = _dir.z + rand(-sp, sp), l = Math.hypot(dx, dy, dz);
      const r = this._trace(ox + dx / l * startT, oy + dy / l * startT, oz + dz / l * startT, dx / l, dy / l, dz / l, w, P, true, i, startT);
      if (r.hit) anyHit = true;
      if (G.particles && (n === 1 || i % 2 === 0) && !(w.supp && i > 0)) G.particles.tracer(mzx, mzy, mzz, r.x, r.y, r.z, w.supp ? 0.7 : 1, w.supp ? 0.7 : 0.85, w.supp ? 0.6 : 0.5);
    }
    if (anyHit) this.stats.hits++;
    if (G.particles) {
      if (!w.supp) { G.particles.flash(mzx, mzy + 0.15, mzz, w.cls === 'heavy' || w.pellets ? 55 : 40, 0.06); if (!this.views.player.valid) G.particles.spawn('flash', mzx, mzy, mzz, 0, 0, 0, w.pellets ? 1.5 : 1); }
      G.particles.spawn('muzzleSmoke', mzx, mzy, mzz, _dir.x * 0.6, 0.2, _dir.z * 0.6, w.pellets ? 1.4 : w.supp ? 0.6 : 1);
    }
    this._afterShot(P, w);
  }
  // sound, recoil, bloom, who hears it
  _afterShot(P, w) {
    const C = G.cam;
    if (G.audio && w.sound) G.audio.gun(w.sound[0], P.x, P.y + 1.4, P.z, w.sound[2] || 1, { rate: w.sound[1] || 1, supp: !!w.supp });
    if (G.rumble) G.rumble.fire(w); // controller rumble per weapon class
    if (w.stun && G.audio) this._zapSnd(P.x, P.y + 1.3, P.z, 0.6);
    const steady = (P.aiming && G.input.down('aim') ? 0.75 : 1) * (P.crouched ? 0.8 : 1) * (this.scopeOn ? 0.85 : 1);
    const rp = w.rp || { climb: 0.2, sway: 0.5, freq: 1, rnd: 0.4 }, nn = Math.min(this.sprayN, 8);
    const vert = w.kick * (1 + rp.climb * nn) * steady * (w.pellets ? 1.1 : 1.35);
    const hor = (w.kickH || w.kick * 0.4) * (Math.sin(this.sprayN * rp.freq + this.rpPhase) * rp.sway + rand(-1, 1) * rp.rnd) * steady;
    C.recoil(vert, hor); C.shake(w.pellets ? 0.26 : w.cls === 'heavy' || w.cls === 'precision' ? 0.16 : w.auto ? 0.05 : 0.09);
    this.bloom = Math.min((w.hipSpread || w.spread) * 2.2, this.bloom + w.spread * (w.auto ? 0.28 : 0.5) * (w.gripped ? 0.7 : 1));
    const loud = !w.supp && !w.quiet;
    G.peds.alarm(P.x, P.z, loud ? (w.cls === 'precision' || w.cls === 'heavy' ? 90 : 60) : 11, 'gunfire', P);
    if (G.police) { if (loud) G.police.crime('shooting', P.x, P.z); else if (this._witnessNear(P.x, P.z, 13)) G.police.crime('shooting', P.x, P.z); }
  }
  _witnessNear(x, z, r) { for (const p of G.peds.list) { if (p.dead || p.hostile) continue; if ((p.x - x) ** 2 + (p.z - z) ** 2 < r * r) return true; } return false; }

  // one round along its path: hits, impacts, decals, and through whatever it is strong enough to go through
  _trace(ox, oy, oz, dx, dy, dz, w, shooter, byPlayer, pellet, travelled = 0) {
    const out = this._tr || (this._tr = { hit: false, x: 0, y: 0, z: 0 });
    out.hit = false;
    let pen = w.pen || 0, dmgK = 1, t0 = 0, skipV = shooter && shooter.vehicle ? shooter.vehicle : null, fx = ox + dx * w.range, fy = oy + dy * w.range, fz = oz + dz * w.range, sound = 0;
    const range = w.range;
    for (let seg = 0; seg < 4 && t0 < range; seg++) {
      const sx = ox + dx * t0, sy = oy + dy * t0, sz = oz + dz * t0;
      const r = this.rayAll(sx, sy, sz, dx, dy, dz, range - t0, shooter, skipV, byPlayer);
      if (seg === 0 && byPlayer && G.shops) G.shops.bullet(sx, sy, sz, dx, dy, dz, r);
      const dist = travelled + t0 + r.t, fall = w.fall ? (dist <= w.fall[0] ? 1 : dist >= w.fall[1] ? w.fall[2] : 1 - (1 - w.fall[2]) * (dist - w.fall[0]) / (w.fall[1] - w.fall[0])) : 1;
      const dmg = w.dmg * fall * dmgK, ex = r.x, ey = r.y, ez = r.z;
      fx = ex; fy = ey; fz = ez;
      const quiet = sound >= 2 || (pellet > 1 && pellet % 3 !== 0); sound++;
      if (r.kind === 'none' || r.kind === 'shop') break;
      if (r.kind === 'char') {
        const p = r.obj, zone = this._zone(p, ex, ey, ez), was = p.dead;
        p.lastHit = { x: ex, y: ey, z: ez, t: G.time };
        if (p.ch && p.ch.physHit && !p.dead) p.ch.physHit({ kind: 'bullet', w: w.id, px: ex, py: ey, pz: ez, dx, dy, dz, dmg, from: byPlayer ? G.player : shooter, flinch: !!p.isPlayer }); // the body reacts where it was hit (charphys.js)
        this._damageChar(p, dmg * ZONE_MUL[zone] * (zone === 'head' && (p.helmet || p.kind === 'swat') ? 0.6 : 1) * rand(0.9, 1.1), zone, w, byPlayer ? G.player : shooter, dx, dz);
        out.hit = true;
        if (byPlayer && zone === 'head') this.stats.headshots++;
        this._impact('flesh', ex, ey, ez, -dx, -dy, -dz, w, quiet, byPlayer);
        if (byPlayer && G.hud) G.hud.hitMarker(p.dead && !was, zone === 'head');
        if (pen >= 0.6) { pen -= 0.45; dmgK *= 0.55; t0 += r.t + 0.75; continue; }
        break;
      }
      if (r.kind === 'veh') {
        const v = r.obj;
        if (r.wheel != null) { this.dest.hitTyre(v, r.wheel, dmg, byPlayer ? 'player' : shooter, ex, ey, ez); this._impact('tyre', ex, ey, ez, -dx, -dy, -dz, w, quiet, byPlayer); v.wake(); if (v.ai && v.ai.onShot) v.ai.onShot(byPlayer ? 'player' : shooter); if (byPlayer && v.owner === 'police' && G.police) G.police.crime('shootCop', v.x, v.z); out.hit = true; break; }
        // the exact panel on the real body for the decal, the box for the rules
        const S = byPlayer && pellet < 2 && G.decals ? G.decals.carSurface(v, sx, sy, sz, dx, dy, dz, r.t + 2.5) : null;
        const hx = S ? S.x : ex, hy = S ? S.y : ey, hz = S ? S.z : ez;
        const surf = this._hitVehicle(v, dmg, hx, hy, hz, byPlayer ? 'player' : shooter, w, dx, dy, dz, S ? S.glass : undefined);
        if (S) { this._impact(surf === 'glass' ? 'glass' : 'metal', hx, hy, hz, S.nx, S.ny, S.nz, w, quiet, byPlayer, v); fx = hx; fy = hy; fz = hz; }
        else this._impact(surf === 'glass' ? 'glass' : 'metal', ex, ey, ez, -dx, -dy, -dz, w, quiet, byPlayer, v, pellet >= 2);
        out.hit = true;
        if (pen >= 0.3 && !v.s.armored) { const exitT = obbExit(sx, sy, sz, dx, dy, dz, v); if (exitT > r.t) { this._cabinHit(v, sx + dx * (r.t + exitT) * 0.5, sy + dy * (r.t + exitT) * 0.5, sz + dz * (r.t + exitT) * 0.5, dmg * 0.7, byPlayer ? G.player : shooter, dx, dz); pen -= 0.3; dmgK *= 0.6; t0 += exitT + 0.02; skipV = null; continue; } }
        break;
      }
      if (r.kind === 'prop') {
        const p = r.obj, mat = PROP_MAT[p.type] || 'concrete';
        if (r.glow) { this._shootLight(p, ex, ey, ez); break; }
        this._impact(mat, ex, ey, ez, r.nx, r.ny, r.nz, w, quiet, byPlayer);
        if (byPlayer && p.def.breakable && p.def.mass <= 0.3 && dmg * (w.pellets || 1) > 14 && G.props) G.props.knock(p, dx * 5, dz * 5, 0.6);
        const thin = PROP_THIN[p.type]; if (thin != null && pen >= thin) { pen -= thin; dmgK *= 0.7; t0 += r.t + 0.7; continue; }
        break;
      }
      // world: walls, floors, the ground
      this._lastShop = null; const surf = this._surface(r, ex, ey, ez);
      this._impact(surf, ex, ey, ez, r.nx, r.ny, r.nz, w, quiet, byPlayer);
      if (surf === 'glass' && this._lastShop) this._shopPane(this._lastShop, ex, ey, ez);
      if (!r.ground && r.box && pen > 0.2) { const th = boxExit(r.box, ex, ey, ez, dx, dy, dz); if (th < pen * 0.32) { pen -= th / 0.32 + 0.1; dmgK *= 0.65; t0 += r.t + th + 0.02; this._impact(surf, ex + dx * th, ey + dy * th, ez + dz * th, dx, dy, dz, w, true, byPlayer); continue; } }
      break;
    }
    out.x = fx; out.y = fy; out.z = fz; return out;
  }
  // which part of a person a round hit
  _zone(p, x, y, z) {
    if (p.vehicle) return 'torso';
    if (y > p.headY() - 0.2) return 'head';
    const h = (p.ch && p.ch.look && p.ch.look.height) || 1, rel = (y - p.y) / h, low = p.low || p.crouched || (p.ch && p.ch.anim === 'cower');
    if (!low && rel < 0.86) return 'leg';
    const lat = Math.hypot(x - p.x, z - p.z); if (lat > 0.22 && rel < 1.45) return 'arm';
    return 'torso';
  }
  // armour covers the torso; armour-piercing rounds go through it
  _damageChar(p, amount, zone, w, from, dx, dz, kind = 'bullet') {
    if (p.isPlayer) { p.damage(amount, from, kind); return; }
    const a = p.armor || 0;
    if (zone === 'torso' && a > 0) { const absorb = Math.min(a, amount * 0.72 * (1 - (w.ap || 0))); p.armor = a - absorb; amount -= absorb; if (G.particles && absorb > 4) G.particles.burst('puff', p.x, p.y + 1.25, p.z, 2, 1); }
    const keep = p.armor; p.armor = 0; p.damage(amount, from, kind, dx, dz); if (!p.dead) p.armor = keep;
  }
  // the occupants of a car a round went straight through
  _cabinHit(v, x, y, z, dmg, by, dx, dz) {
    const occ = []; if (v.driver && v.driver !== 'player') occ.push(v.driver); if (v.passengers) for (const p of v.passengers) occ.push(p);
    if (v.driver === 'player' || v === G.player.vehicle) { if (by !== G.player && Math.random() < 0.35) G.player.damage(dmg * 0.5, by, 'bullet'); return; }
    if (y < v.y + 0.35 || y > v.y + v.s.H * 0.95) return;
    for (const p of occ) if (!p.dead && typeof p.damage === 'function' && Math.random() < 0.6) { p.damage(dmg, by, 'bullet', dx, dz); if (G.particles) G.particles.burst('blood', x, y, z, 2, 1.5); break; }
  }
  _surface(r, x, y, z) {
    if (r.ground) { const s = surfaceAt(x, z); return s === 4 || y < WATER_Y + 0.05 ? 'water' : s === 2 || s === 3 ? 'dirt' : 'concrete'; }
    if (this._shopGlass(x, y, z, r.nx, r.nz)) return 'glass';
    const b = r.box, hsh = b ? (Math.abs(Math.sin(b.x0 * 12.9898 + b.z0 * 78.233) * 43758.5453) % 1) : 0.5;
    if (x > 3000) return hsh < 0.4 ? 'wood' : 'concrete';
    const d = districtAt(x, z), id = d ? d.id : ''; if ((id === 'DOCKS' || id === 'IRONSIDE') && hsh < 0.45) return 'metal';
    return 'concrete';
  }
  _shopGlass(x, y, z, nx, nz) {
    if (!G.shops || !G.shops.nearby) return false; const gy = groundHeight(x, z, y); if (y - gy < 0.3 || y - gy > 2.9) return false;
    const L = G.shops.nearby(x, z, 12, _pr2);
    for (const e of L) { const rx = x - e.x, rz = z - e.z, dep = rx * e.dirX + rz * e.dirZ, lat = Math.abs(rx * e.dirZ - rz * e.dirX); if (dep > -0.7 && dep < 0.5 && lat < 5.5 && lat > 0.9 && nx * e.dirX + nz * e.dirZ > 0.6) { if ((e['_gh' + Math.round((x * e.dirZ - z * e.dirX) / 1.8)] || 0) >= 4) return false; this._lastShop = e; return true; } }
    return false;
  }
  // a shop window takes a few rounds, then comes down in a sheet
  _shopPane(e, x, y, z) {
    const k = Math.round((x * e.dirZ - z * e.dirX) / 1.8), key = '_gh' + k; e[key] = (e[key] || 0) + 1;
    if (e[key] !== 4) return;
    if (G.particles) { G.particles.burst('glass', x, y, z, 36, 5); G.particles.burst('glass', x, y + 0.8, z, 20, 3); }
    if (G.audio) { G.audio.playAt('glass', x, y, z, 1); G.audio.playAt('crash', x, y, z, 0.35); }
    if (this.decals) for (const d of this.decals.list) if (d.k === DK.glass && !d.v && (d.x - x) ** 2 + (d.z - z) ** 2 < 2.5 * 2.5) d.life = Math.min(d.life, d.t + 0.15);
    if (G.peds) G.peds.alarm(x, z, 25, 'gunfire', G.player);
  }
  _shootLight(p, x, y, z) {
    if (G.props && p.glow) { G.props.killGlow(p.glow); p.glow = null; }
    if (G.particles) { G.particles.burst('glass', x, y, z, 12, 3); G.particles.burst('spark', x, y, z, 10, 3); G.particles.flash(x, y, z, 30, 0.08, 0xfff0d0, 14); }
    if (G.audio) G.audio.playAt('glass', x, y, z, 0.7);
  }
  // what a round does when it lands: particles by surface, the impact sound, a hole
  _impact(kind, x, y, z, nx, ny, nz, w, quiet, byPlayer, veh = null, noDecal = false) {
    const P = G.particles, cal = w.pellets ? 0.6 : w.cls === 'precision' ? 1.4 : w.cls === 'rifle' || w.cls === 'heavy' ? 1.15 : 0.9;
    const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
    const near = (x - G.camera.position.x) ** 2 + (z - G.camera.position.z) ** 2 < 90 * 90;
    if (P && near) {
      switch (kind) {
        case 'metal': case 'tyre': {
          if (kind === 'tyre') { P.burst('tire', x, y, z, 2, 1.2); P.burst('debris', x, y, z, 2, 3); break; }
          for (let i = 0; i < (w.pellets ? 2 : 6); i++) P.spawn('spark', x, y, z, nx * rand(2, 6) + rand(-2.5, 2.5), ny * rand(2, 6) + rand(0, 3), nz * rand(2, 6) + rand(-2.5, 2.5), 1.1);
          P.spawn('puff', x, y, z, nx, ny + 0.4, nz, 0.5); break;
        }
        case 'glass': P.burst('glass', x, y, z, w.pellets ? 3 : 7, 3); P.spawn('puff', x, y, z, nx * 0.5, 0.3, nz * 0.5, 0.4); break;
        case 'wood': for (let i = 0; i < 5; i++) P.spawn('splinter', x, y, z, nx * rand(1.5, 4) + rand(-1.5, 1.5), ny * rand(1, 3) + rand(1, 3), nz * rand(1.5, 4) + rand(-1.5, 1.5)); P.spawn('woodDust', x, y, z, nx * 0.8, 0.3, nz * 0.8, 0.8); break;
        case 'water': P.burst('splash', x, Math.max(y, WATER_Y + 0.02), z, 5, 3.5, 0.7); break;
        case 'dirt': P.spawn('dust', x, y + 0.05, z, nx * 0.5, 1.2, nz * 0.5, 0.45); P.burst('debris', x, y + 0.05, z, 2, 3, 0.5); break;
        case 'flesh': P.burst('blood', x, y, z, w.pellets ? 2 : 4, 1.6, 0.8); break;
        default: P.burst('puff', x, y, z, w.pellets ? 1 : 3, 1.5); if (Math.random() < 0.3) P.spawn('spark', x, y, z, nx * 3 + rand(-1, 1), ny * 3 + rand(0, 2), nz * 3 + rand(-1, 1));
      }
    }
    if (!quiet && G.audio && G.audio.impact) G.audio.impact(kind === 'tyre' ? 'dirt' : kind === 'concrete' ? 'concrete' : kind, x, y, z, w.pellets ? 0.6 : 1);
    if (kind === 'concrete' && !quiet && G.audio && Math.random() < 0.12) G.audio.playAt('ricochet', x, y, z, 0.3);
    // decals
    const D = this.decals; if (!D || !near || noDecal) return;
    if (kind === 'flesh') { if (Math.random() < 0.22) { const gy = groundHeight(x, z, y); if (y - gy < 2.2) D.add(DK.blood, x + rand(-0.5, 0.5), gy, z + rand(-0.5, 0.5), 0, 1, 0, { size: rand(0.2, 0.4), alpha: 0.75, life: 60 }); } return; }
    if (kind === 'water' || kind === 'tyre' || kind === 'dirt' && Math.random() < 0.6) return;
    if (veh && kind === 'glass' && veh.vis) return; // the vehicle draws its own cracked windows
    const k = kind === 'metal' ? DK.metal : kind === 'wood' ? DK.wood : kind === 'glass' ? DK.glass : DK.concrete;
    const size = (k === DK.glass ? 0.26 : k === DK.concrete ? 0.12 : 0.085) * cal * rand(0.85, 1.15);
    D.add(k, x, y, z, nx, ny, nz, { size, v: veh, life: veh ? 200 : 110, alpha: kind === 'dirt' ? 0.5 : 1 });
    // suppressed rounds landing next to someone who has not noticed you yet
    if (byPlayer && w.supp && G.peds) G.peds.alarm(x, z, 4.5, 'gunfire', G.player);
  }
  _hitVehicle(v, dmg, x, y, z, by, w = WEAPONS.pistol, dx = 0, dy = 0, dz = 0, glass) {
    v.damage(dmg * 1.1 * ((v.tune && v.tune.armour) ?? 1), by, true); v.wake(); if (by) v.lastHitBy = by; // mod-shop armour multiplier
    const surf = this.dest.bullet(v, x, y, z, dmg, w, by, glass);
    const d = v.driver; // rounds reach the driver through the glass
    if (d && d !== 'player' && typeof d.damage === 'function' && y > v.y + v.s.H * 0.55 && Math.random() < 0.45) { d.damage(dmg * 0.9, by === 'player' ? G.player : null, 'bullet', dx, dz); }
    if (v.ai && v.ai.onShot) v.ai.onShot(by);
    if (by === 'player' && v.owner === 'police' && G.police) G.police.crime('shootCop', v.x, v.z);
    if (v.wd && v.wd.leak > 0 && !v.wd.tankFire && Math.random() < 0.18) this.dest.igniteTank(v); // sparks near spilled fuel
    void dy;
    return surf;
  }
  _driveBy(P) {
    if (this.cool > 0) return;
    const pick = (id) => this.has(id) && WEAPONS[id].driveby && (this.inv[id].clip + this.inv[id].ammo) > 0;
    const id = pick(this.cur) ? this.cur : DRIVEBY.find(pick);
    if (!id) { this.cool = 0.4; return; }
    const w = this.statOf(id), it = this.item(id);
    if (it.clip <= 0) { const take = Math.min(w.clip, it.ammo); it.clip = take; it.ammo -= take; this.cool = w.reload * 0.7; if (G.audio) G.audio.play('reload', 0.4); return; }
    it.clip--; this.cool = w.rate * 1.15; P.lastShotT = G.time; this.lastFireT = G.time;
    const cam = G.camera, v = P.vehicle; G.cam.dir(_dir);
    const ox = cam.position.x, oy = cam.position.y, oz = cam.position.z;
    const tgt = this._assistTarget(ox, oy, oz, _dir, w.range, G.input.lastDevice === 'touch' ? 0.5 : 0.2);
    if (tgt) { _v.set(tgt.x - ox, tgt.y + 1.1 - oy, tgt.z - oz).normalize(); _dir.lerp(_v, 0.85).normalize(); }
    const startT = Math.max(0, (v.x - ox) * _dir.x + (v.y + 1.2 - oy) * _dir.y + (v.z - oz) * _dir.z) + v.hl * 0.2;
    const n = w.pellets || 1, mx = v.x, my = v.y + 1.15, mzz = v.z;
    for (let i = 0; i < n; i++) {
      const sp = w.spread * 1.6, dx = _dir.x + rand(-sp, sp), dy = _dir.y + rand(-sp, sp), dz = _dir.z + rand(-sp, sp), l = Math.hypot(dx, dy, dz);
      const r = this._trace(ox + dx / l * startT, oy + dy / l * startT, oz + dz / l * startT, dx / l, dy / l, dz / l, w, P, true, i, startT);
      if (G.particles && i % 2 === 0) G.particles.tracer(mx, my, mzz, r.x, r.y, r.z);
    }
    if (G.particles && !w.supp) G.particles.flash(mx, my + 0.4, mzz, 30, 0.05);
    if (G.audio && w.sound) G.audio.gun(w.sound[0], v.x, v.y + 1.2, v.z, w.sound[2] || 1, { rate: w.sound[1], supp: !!w.supp });
    if (G.rumble) G.rumble.fire(w); // controller rumble
    G.peds.alarm(P.x, P.z, w.supp ? 12 : 60, 'gunfire', P);
    if (G.police && !w.supp) G.police.crime('shooting', P.x, P.z);
  }
  // Ray against world, vehicles (and their wheels), people and, for the player, street furniture.
  // Returns {kind, obj, x, y, z, t, nx, ny, nz, box, ground, wheel, glow}
  rayAll(ox, oy, oz, dx, dy, dz, range, shooter, skipVeh, props = false) {
    const res = this._res || (this._res = { kind: 'none', obj: null, x: 0, y: 0, z: 0, t: 0, nx: 0, ny: 1, nz: 0, box: null, ground: false, wheel: null, glow: false });
    let t = range, kind = 'none', obj = null, nx = -dx, ny = -dy, nz = -dz, box = null, ground = false, wheel = null, glow = false;
    const h = G.col.raycast(ox, oy, oz, dx, dy, dz, range);
    if (h) { t = h.t; kind = 'world'; nx = h.nx; ny = h.ny; nz = h.nz; box = h.box; }
    if (dy < -0.001) { const gy = groundHeight(ox + dx * Math.min(t, 40), oz + dz * Math.min(t, 40)); const tg = (gy - oy) / dy; if (tg > 0 && tg < t) { t = tg; kind = 'world'; nx = 0; ny = 1; nz = 0; box = null; ground = true; } }
    const v = G.vehicles.raycast(ox, oy, oz, dx, dy, dz, t, skipVeh);
    if (v) { t = G.vehicles.rayT; kind = 'veh'; obj = v; nx = -dx; ny = -dy; nz = -dz; ground = false; }
    if (this.dest) { const W = this.dest.rayWheels(ox, oy, oz, dx, dy, dz, t + 0.25, skipVeh); if (W && (kind !== 'veh' || W.v === obj || W.t < t)) { t = Math.min(t, W.t); kind = 'veh'; obj = W.v; wheel = W.i; ground = false; } }
    const L = G.peds.list;
    for (let i = 0; i < L.length; i++) {
      const p = L[i]; if (p === shooter || p.dead || p.hidden) continue;
      if (p.vehicle && p.vehicle.s.kind !== 'bike') continue;
      const ex = p.x - ox, ez = p.z - oz; if (ex * dx + ez * dz < 0) continue;
      const tt = rayCylinder(ox, oy, oz, dx, dy, dz, p.x, p.z, 0.36, p.y + 0.05, p.y + (p.ch.anim === 'cower' ? 1.0 : p.low ? (p.aimY ? 1.3 : 1.08) : 1.82));
      if (tt >= 0 && tt < t) { t = tt; kind = 'char'; obj = p; wheel = null; }
    }
    if (kind === 'char' && G.props) { // did the shot hit the dumpster they are behind instead?
      const PL = G.props.near(obj.x, obj.z, 2.4, _pr);
      for (let i = 0; i < PL.length; i++) { const q = PL[i], hh = PROP_COVER_H[q.type]; if (!hh) continue; const r = q.def.r * q.scale; if (r < 0.45) continue; const tt = rayCylinder(ox, oy, oz, dx, dy, dz, q.x, q.z, r, q.y, q.y + hh); if (tt >= 0 && tt < t) { t = tt; kind = 'prop'; obj = q; nx = -dx; ny = 0; nz = -dz; } }
    }
    if (props && G.props) { const q = this._propRay(ox, oy, oz, dx, dy, dz, t); if (q) { t = q.t; kind = 'prop'; obj = q.p; glow = q.glow; nx = q.nx; ny = 0; nz = q.nz; wheel = null; } }
    if (shooter !== G.player && !G.player.dead && !G.player.inVehicle) {
      const p = G.player, tt = rayCylinder(ox, oy, oz, dx, dy, dz, p.x, p.z, 0.36, p.y + 0.05, p.y + (p.crouched || p.rolling ? 1.12 : 1.82));
      if (tt >= 0 && tt < t) { t = tt; kind = 'char'; obj = p; wheel = null; }
    }
    res.kind = kind; res.obj = obj; res.t = t; res.x = ox + dx * t; res.y = oy + dy * t; res.z = oz + dz * t; res.nx = nx; res.ny = ny; res.nz = nz; res.box = box; res.ground = ground; res.wheel = wheel; res.glow = glow;
    return res;
  }
  // street furniture along a ray: poles, hydrants, benches, trees, and the lamp heads you can shoot out
  _propRay(ox, oy, oz, dx, dy, dz, maxT) {
    let best = null, bt = maxT; const stamp = (this._ps = (this._ps || 0) + 1), lim = Math.min(maxT, 110);
    for (let s = 0; s <= lim; s += 9) {
      const L = G.props.near(ox + dx * s, oz + dz * s, 6.5, _pr);
      for (let i = 0; i < L.length; i++) {
        const q = L[i]; if (q._ps === stamp) continue; q._ps = stamp; const hh = PROP_H[q.type]; if (!hh || q.def.noCollide) continue;
        const r = Math.max(0.09, q.def.r * q.scale * (q.type.startsWith('lamp') || q.type === 'pole' || q.type.startsWith('tlight') ? 0.5 : 1));
        const tt = rayCylinder(ox, oy, oz, dx, dy, dz, q.x, q.z, r, q.y, q.y + hh * q.scale);
        if (tt >= 0 && tt < bt) { bt = tt; const hx = ox + dx * tt - q.x, hz = oz + dz * tt - q.z, hl = Math.hypot(hx, hz) || 1; best = { p: q, t: tt, glow: false, nx: hx / hl, nz: hz / hl }; }
        if (q.glow && q.glow.alive) { const g = q.glow, ex = g.x - ox, ey = g.y - oy, ez = g.z - oz, tt2 = ex * dx + ey * dy + ez * dz; if (tt2 > 0 && tt2 < bt) { const qx = ex - dx * tt2, qy = ey - dy * tt2, qz = ez - dz * tt2; if (qx * qx + qy * qy + qz * qz < 0.45 * 0.45) { bt = tt2; best = { p: q, t: tt2, glow: true, nx: -dx, nz: -dz }; } } }
      }
    }
    return best;
  }

  // ---------------------------------------------------------------- NPC gunfire
  npcShoot(npc, target, wid, accuracy = 0.5) {
    if (!target || typeof target.damage !== 'function') return; // a target that can't be hurt (a stale or non-person target)
    const w = WEAPONS[wid] && WEAPONS[wid].ranged && !WEAPONS[wid].proj ? WEAPONS[wid] : WEAPONS[wid] && WEAPONS[wid].proj ? WEAPONS.rifle : WEAPONS.pistol;
    const mz = npc.ch && npc._wv !== undefined ? this._muzzle(npc, _mz) : npc.ch.muzzle(_mz);
    const inVeh = target.inVehicle ? target.vehicle : (target.vehicle || null);
    const tx = target.x, ty = target.y + (inVeh ? 1.0 : 1.2), tz = target.z;
    const d = Math.hypot(tx - mz.x, tz - mz.z);
    let p = accuracy * clamp(1.15 - d / (w.range * 0.9), 0.08, 1);
    const tsp = target.speed !== undefined ? (typeof target.speed === 'number' ? target.speed : 0) : 0;
    p *= clamp(1 - tsp / 34, 0.25, 1);
    if (target.isPlayer) p *= target.ch.anim === 'sprint' ? 0.4 : 0.58;
    if (target.isPlayer && !inVeh) {
      if (target.rolling) p *= 0.25;
      if (target.cover) p *= (target.coverShields && target.coverShields(mz.x, mz.z)) ? 0.06 : target.exposed ? 0.62 : 0.8; // flanked: the cover is no help
    }
    if (this.smokeBlocks(mz.x, mz.z, tx, tz)) p *= 0.12;
    const n = w.pellets ? 3 : 1, near = (mz.x - G.camera.position.x) ** 2 + (mz.z - G.camera.position.z) ** 2 < 60 * 60;
    if (npc.ch) npc.ch.recoil = 1; npc._wvFired = true;
    if (G.audio && w.sound) G.audio.gun(w.sound[0], mz.x, mz.y, mz.z, 0.8 * (w.sound[2] || 1), { rate: w.sound[1] || 1 });
    if (G.particles) { G.particles.spawn('flash', mz.x, mz.y, mz.z, 0, 0, 0, w.pellets ? 1.3 : w.cls === 'pistol' ? 0.75 : 1); if (d < 60) G.particles.flash(mz.x, mz.y + 0.2, mz.z, 28, 0.05); }
    if (near && npc._wv && npc._wv.valid) this._eject(npc, w);
    for (let i = 0; i < n; i++) {
      const hit = Math.random() < p;
      if (hit) {
        if (G.particles) G.particles.tracer(mz.x, mz.y, mz.z, tx, ty, tz, 1, 0.75, 0.4);
        if (inVeh) {
          inVeh.damage(w.dmg * 0.9, npc, true);
          const hx = inVeh.x + rand(-1, 1) * inVeh.hw, hy = inVeh.y + rand(0.4, 1.2), hz = inVeh.z + rand(-1, 1) * inVeh.hw;
          const S = near && this.decals ? this.decals.carSurface(inVeh, mz.x, mz.y, mz.z, (hx - mz.x) / (d || 1), (hy - mz.y) / (d || 1), (hz - mz.z) / (d || 1), d + 4) : null;
          if (S) { const surf = this.dest.bullet(inVeh, S.x, S.y, S.z, w.dmg, w, npc, S.glass); this._impact(surf === 'glass' ? 'glass' : 'metal', S.x, S.y, S.z, S.nx, S.ny, S.nz, w, i > 0, false, inVeh); }
          else { if (G.particles) G.particles.burst('spark', hx, hy, hz, 3, 3); if (G.audio) G.audio.playAt('metalHit', hx, hy, hz, 0.35); }
          if (Math.random() < 0.3) target.damage(w.dmg * 0.5, npc, 'bullet');
        } else {
          if (target.ch && target.ch.physHit && !target.dead) target.ch.physHit({ kind: 'bullet', w: wid, px: tx + rand(-0.12, 0.12), py: target.y + rand(0.95, 1.55), pz: tz + rand(-0.12, 0.12), dx: (tx - mz.x) / (d || 1), dy: 0, dz: (tz - mz.z) / (d || 1), dmg: w.dmg, from: npc, flinch: !!target.isPlayer });
          target.damage(w.dmg * rand(0.75, 1.05) * (target.isPlayer ? 0.5 : 1), npc, 'bullet', (tx - mz.x) / (d || 1), (tz - mz.z) / (d || 1));
          if (G.particles && !target.isPlayer) G.particles.burst('blood', tx, ty, tz, 3, 2);
        }
      } else {
        // a miss you can read: wide while the shooter is still finding his aim (peds.js _aimK), then cracking past close,
        // never straight through you; some land at your feet or in the wall behind
        const ak = npc.aimKv !== undefined ? clamp(npc.aimKv, 0, 1) : 0.5, spr = 2.3 - 1.6 * ak, hx = (tx - mz.x) / (d || 1), hz = (tz - mz.z) / (d || 1), sd = Math.random() < 0.5 ? -1 : 1;
        const lat = sd * (0.45 + Math.random() * spr), along = rand(-0.6, 2.2) * (0.5 + spr * 0.5);
        const mx = tx - hz * lat + hx * along, my = ty + (Math.random() < 0.3 ? rand(-1.15, -0.7) : rand(-0.5, 0.35 + spr * 0.35)), mzz = tz + hx * lat + hz * along;
        // where the miss lands: walls and cars get holes
        let ex = mx + (mx - mz.x) * 0.25, ey = my, ez = mzz + (mzz - mz.z) * 0.25;
        if (near) {
          const ddx = mx - mz.x, ddy = my - mz.y, ddz = mzz - mz.z, l = Math.hypot(ddx, ddy, ddz) || 1;
          const r = this.rayAll(mz.x, mz.y, mz.z, ddx / l, ddy / l, ddz / l, Math.min(w.range, l * 1.6 + 10), npc, npc.vehicle || null, false);
          if (r.kind === 'world') { ex = r.x; ey = r.y; ez = r.z; this._impact(this._surface(r, ex, ey, ez), ex, ey, ez, r.nx, r.ny, r.nz, w, true, false); }
          else if (r.kind === 'veh' && r.wheel == null) { ex = r.x; ey = r.y; ez = r.z; this._hitVehicle(r.obj, w.dmg * 0.6, ex, ey, ez, npc, w, ddx / l, ddy / l, ddz / l); this._impact('metal', ex, ey, ez, -ddx / l, -ddy / l, -ddz / l, w, true, false); }
          else if (r.kind === 'prop') { ex = r.x; ey = r.y; ez = r.z; this._impact(PROP_MAT[r.obj.type] || 'concrete', ex, ey, ez, r.nx, r.ny, r.nz, w, true, false); }
        }
        if (G.particles) G.particles.tracer(mz.x, mz.y, mz.z, ex, ey, ez, 1, 0.75, 0.4);
        if (target.isPlayer && G.audio) { if (G.audio.bulletPass) G.audio.bulletPass(mz.x, mz.y, mz.z, mx, my, mzz); else if (Math.random() < 0.35) G.audio.play('whiz', 0.35); }
      }
    }
    if (npc.faction !== 'police') npc.criminal = true;
    if (G.peds) G.peds.alarm(npc.x, npc.z, 45, 'gunfire', npc);
  }
  // rounds sprayed at a spot nobody can see: noise, tracers and chipped walls, no hit roll
  npcBlindFire(npc, x, y, z, wid) {
    const w = WEAPONS[wid] && WEAPONS[wid].ranged && !WEAPONS[wid].proj ? WEAPONS[wid] : WEAPONS.pistol, mz = this._muzzle(npc, _mz);
    if (npc.ch) npc.ch.recoil = 1; npc._wvFired = true;
    if (G.audio && w.sound) G.audio.gun(w.sound[0], mz.x, mz.y, mz.z, 0.7 * (w.sound[2] || 1), { rate: w.sound[1] || 1 });
    const ex = x + rand(-1.8, 1.8), ey = y + rand(-0.6, 0.9), ez = z + rand(-1.8, 1.8);
    const dx = ex - mz.x, dy = ey - mz.y, dz = ez - mz.z, l = Math.hypot(dx, dy, dz) || 1;
    const h = G.col.raycast(mz.x, mz.y, mz.z, dx / l, dy / l, dz / l, l), t = h ? h.t : l;
    const hx = mz.x + dx / l * t, hy = mz.y + dy / l * t, hz = mz.z + dz / l * t;
    if (G.particles) { G.particles.spawn('flash', mz.x, mz.y, mz.z); G.particles.tracer(mz.x, mz.y, mz.z, hx, hy, hz, 1, 0.75, 0.4); }
    if (h) this._impact('concrete', hx, hy, hz, h.nx, h.ny, h.nz, w, false, false);
    else if (G.particles && Math.random() < 0.4) G.particles.burst('puff', hx, hy, hz, 2, 1);
    if (npc.faction !== 'police') npc.criminal = true;
    G.peds.alarm(npc.x, npc.z, 45, 'gunfire', npc);
  }

  // ---------------------------------------------------------------- explosions
  explosion(x, y, z, radius = 8, dmg = 220, by = null, source = null) {
    if (G.particles) G.particles.explosion(x, y, z, radius / 8);
    if (G.audio) G.audio.explosion(x, y, z);
    if (G.rumble) G.rumble.explosion(x, z); // controller rumble, fading with distance
    const P = G.player, dp = Math.hypot(P.x - x, P.z - z);
    if (G.cam) { G.cam.shake(clamp(1.3 - dp / 45, 0, 1.2)); if (dp < radius * 2.2) G.cam.punch((P.x - x) / (dp || 1) * 0.15, 0.05, (P.z - z) / (dp || 1) * 0.15); }
    const fall = (d) => clamp(1 - d / radius, 0, 1);
    for (const p of G.peds.list.slice()) {
      const d = Math.hypot(p.x - x, p.z - z); if (d >= radius || p.dead || p.hidden && p.vehicle) continue;
      if (d > 1.5 && !G.col.lineOfSight(x, y + 0.6, z, p.x, p.y + 1, p.z)) { if (d < radius * 0.5) p.damage(dmg * fall(d) * 0.3, by === 'player' ? P : by, 'explosion'); continue; } // walls take most of it
      const f = fall(d); p.damage(dmg * f, by === 'player' ? P : by, 'explosion', (p.x - x) / (d || 1), (p.z - z) / (d || 1));
      if (p.launch && !p.vehicle) p.launch((p.x - x) / (d || 1) * 10 * f, 4 + 6 * f, (p.z - z) / (d || 1) * 10 * f, 'explosion');
      if (f > 0.35) this._setOnFire(p, 2.5, by);
    }
    if (dp < radius && !P.inVehicle) { const f = fall(dp); P.damage(dmg * f * 0.6, by, 'explosion'); if (f > 0.25 && !P.dead) P.knockDown((P.x - x) / (dp || 1) * 9 * f, (P.z - z) / (dp || 1) * 9 * f, 0, by, 'explosion'); }
    this.dest.explosion(x, y, z, radius, dmg, by, source);
    if (G.props) G.props.explodeNear(x, z, radius * 0.8);
    // mines and stickies nearby go up too
    for (const q of this.proj) if ((q.kind === 'mine' || q.kind === 'sticky') && !q.dead && (q.x - x) ** 2 + (q.z - z) ** 2 < radius * radius * 0.5) q.fuse = Math.min(q.fuse ?? 9, rand(0.05, 0.25));
    G.peds.alarm(x, z, 110, 'explosion', by);
    if (by === 'player' && G.police) G.police.crime('explosion', x, z);
  }

  // ---------------------------------------------------------------- thrown weapons and launchers
  _projMesh(kind) {
    let pool = this._pmesh.get(kind); if (!pool) this._pmesh.set(kind, pool = []);
    let m = pool.find((q) => !q.visible);
    if (!m) {
      let geo = null; const src = { frag: 'grenade', sticky: 'sticky', molotov: 'molotov', smoke: 'smoke', mine: 'mine' }[kind];
      if (src) { const mo = weaponModel(src, {}); geo = mo && mo.merged; }
      else if (kind === 'rocket') { const mo = weaponModel('rpg', {}); geo = mo && mo.warhead ? mo.warhead.clone().translate(0, -0.09, -0.52) : null; }
      if (!geo) geo = new THREE.CylinderGeometry(0.02, 0.02, 0.09, 8).rotateX(Math.PI / 2);
      m = new THREE.Mesh(geo, kind === 'gren40' ? new THREE.MeshStandardMaterial({ color: 0x4a5034, metalness: 0.3, roughness: 0.6 }) : weaponMaterial('factory'));
      m.castShadow = true; m.matrixAutoUpdate = true; G.scene.add(m); pool.push(m);
    }
    m.visible = true; return m;
  }
  _throw(P, w) {
    G.cam.dir(_dir);
    const kind = w.thrown, mine = kind === 'mine';
    const sp = mine ? 6 : kind === 'molotov' ? 15 : 17, up = mine ? 2.5 : 6;
    const q = { kind, w, x: P.x + _dir.x * 0.5, y: P.y + 1.6, z: P.z + _dir.z * 0.5, vx: _dir.x * sp + P.vx, vy: _dir.y * sp + up, vz: _dir.z * sp + P.vz, t: 0, fuse: w.fuse ?? (kind === 'frag' ? 2.3 : null), by: 'player', mesh: this._projMesh(kind), spin: rand(6, 12), stuck: null, armed: false, dead: false };
    this.proj.push(q); P.ch.anim = 'punch'; P.ch.actionT = 0; this.meleeT = 0.35; this.meleeHit = true; P.yaw = Math.atan2(_dir.x, _dir.z);
    if (G.audio) G.audio.play('whoosh', 0.4);
    if (kind === 'sticky' && G.hud && G.hud.help && !this._stickyTip) { this._stickyTip = true; G.hud.help({ kbm: '[[key:KeyR]] detonates your sticky bombs.', pad: '[[foot:reload]] detonates your sticky bombs.', touch: 'Reload detonates your sticky bombs.' }, 4); }
  }
  // an NPC's grenade or molotov, already on its arc (peds.js picks the arc); the thrower's own body does not stop it
  npcThrow(npc, kind, x, y, z, vx, vy, vz) {
    const molo = kind === 'molotov', w = WEAPONS[molo ? 'molotov' : 'grenade'];
    this.proj.push({ kind: molo ? 'molotov' : 'frag', w, x, y, z, vx, vy, vz, t: 0, fuse: molo ? null : 2.4, by: npc, ignore: npc, mesh: this._projMesh(molo ? 'molotov' : 'frag'), spin: rand(6, 12), stuck: null, armed: false, dead: false });
    if (G.audio) G.audio.playAt('whoosh', x, y, z, 0.45);
  }
  throwGrenade(x, y, z, vx, vy, vz, by) { this.proj.push({ kind: 'frag', w: WEAPONS.grenade, x, y, z, vx, vy, vz, t: 0, fuse: 2.3, by, mesh: this._projMesh('frag'), spin: 8, stuck: null, dead: false }); }
  _stickies() { let n = 0; for (const q of this.proj) if (q.kind === 'sticky' && !q.dead) n++; return n; }
  detonate() { let n = 0; for (const q of this.proj) if (q.kind === 'sticky' && !q.dead && q.by === 'player') { q.fuse = 0.05 + n * 0.06; n++; } if (n && G.audio) G.audio.play('tick', 0.5); return n; }
  _launch(P, w, x, y, z, dir) {
    const rocket = w.proj === 'rocket', sp = w.speed;
    const q = { kind: w.proj, w, x, y, z, vx: dir.x * sp + P.vx * 0.5, vy: dir.y * sp + (rocket ? 0 : 1.2), vz: dir.z * sp + P.vz * 0.5, t: 0, fuse: rocket ? 7 : 9, by: 'player', mesh: this._projMesh(w.proj), spin: rocket ? 10 : 0, stuck: null, dead: false };
    this.proj.push(q);
    if (G.particles) { G.particles.flash(x, y, z, rocket ? 90 : 45, 0.08); for (let i = 0; i < (rocket ? 14 : 5); i++) G.particles.spawn('smoke', x - dir.x * (rocket ? 1.1 : 0), y, z - dir.z * (rocket ? 1.1 : 0), -dir.x * rand(1, rocket ? 8 : 2) + rand(-0.6, 0.6), rand(0, 1), -dir.z * rand(1, rocket ? 8 : 2) + rand(-0.6, 0.6), rocket ? 0.9 : 0.5); }
    if (G.audio && rocket) G.audio.playAt('whoosh', x, y, z, 1, 0.55);
  }
  _updateProj(dt) {
    const L = this.proj, GR = this.grenades; GR.length = 0;
    for (const q of L) if (!q.dead && q.fuse != null && (q.kind === 'frag' || q.kind === 'sticky' || q.kind === 'mine')) GR.push({ x: q.x, z: q.z, t: q.fuse });
    for (let i = L.length - 1; i >= 0; i--) {
      const q = L[i]; q.t += dt;
      if (q.dead) { L.splice(i, 1); if (q.mesh) q.mesh.visible = false; continue; }
      if (q.fuse != null) { q.fuse -= dt; if (q.fuse <= 0) { this._detonate(q); continue; } }
      if (q.stuck) { this._followStuck(q, dt); this._place(q); continue; }
      const px = q.x, py = q.y, pz = q.z, air = q.kind === 'rocket';
      q.vy -= (air ? 1.2 : 18) * dt;
      if (air) { const s = Math.hypot(q.vx, q.vy, q.vz), k = Math.min(1 + dt * 0.8, 85 / Math.max(1, s)); q.vx *= k; q.vy *= k; q.vz *= k; q.trail = (q.trail || 0) - dt; if (q.trail <= 0 && G.particles) { q.trail = 0.016; G.particles.spawn('smoke', q.x, q.y, q.z, rand(-0.3, 0.3), rand(0.2, 0.6), rand(-0.3, 0.3), 0.55); G.particles.spawn('fire', q.x - q.vx * 0.012, q.y, q.z - q.vz * 0.012, -q.vx * 0.05, 0, -q.vz * 0.05, 0.35); } }
      const nx = q.x + q.vx * dt, ny = q.y + q.vy * dt, nz = q.z + q.vz * dt;
      const sx = nx - px, sy = ny - py, sz = nz - pz, sl = Math.hypot(sx, sy, sz) || 1e-6, ux = sx / sl, uy = sy / sl, uz = sz / sl;
      // what it hits on the way
      const impactKinds = q.kind === 'rocket' || q.kind === 'gren40' || q.kind === 'molotov' || q.kind === 'sticky';
      let hitT = sl + 1, hitWhat = null, hn = null;
      const h = G.col.raycast(px, py, pz, ux, uy, uz, sl); if (h) { hitT = h.t; hitWhat = 'world'; hn = [h.nx, h.ny, h.nz]; }
      const v = G.vehicles.raycast(px, py, pz, ux, uy, uz, Math.min(hitT, sl), null); if (v) { hitT = G.vehicles.rayT; hitWhat = v; hn = [-ux, -uy, -uz]; }
      if (impactKinds) for (const p of G.peds.list) { if (p.dead || p.hidden || p === q.ignore) continue; const tt = rayCylinder(px, py, pz, ux, uy, uz, p.x, p.z, 0.45, p.y, p.y + 1.85); if (tt >= 0 && tt < hitT && tt <= sl) { hitT = tt; hitWhat = p; hn = [-ux, -uy, -uz]; } }
      const gh = groundHeight(nx, nz, q.y) + (q.kind === 'mine' ? 0.015 : 0.06);
      if (hitWhat && hitT <= sl) {
        const hx = px + ux * hitT, hy = py + uy * hitT, hz = pz + uz * hitT;
        if (impactKinds && !(q.kind === 'gren40' && q.t < 0.06)) { q.x = hx - ux * 0.05; q.y = hy - uy * 0.05; q.z = hz - uz * 0.05; if (q.kind === 'sticky') this._stick(q, hitWhat, hn); else this._detonate(q, hitWhat); continue; }
        // bounce off walls and cars
        const n = hn; const vn = q.vx * n[0] + q.vy * n[1] + q.vz * n[2]; q.vx -= 1.6 * vn * n[0]; q.vy -= 1.6 * vn * n[1]; q.vz -= 1.6 * vn * n[2]; q.vx *= 0.55; q.vz *= 0.55;
        q.x = hx + n[0] * 0.05; q.y = hy + n[1] * 0.05; q.z = hz + n[2] * 0.05; if (G.audio && Math.abs(vn) > 2) G.audio.playAt('clink', q.x, q.y, q.z, 0.4);
      } else { q.x = nx; q.y = ny; q.z = nz; }
      if (q.y < gh) {
        if (gh < WATER_Y + 0.07 && q.kind !== 'rocket') { if (G.particles) G.particles.burst('splash', q.x, WATER_Y, q.z, 6, 3); if (q.kind === 'molotov' || q.kind === 'mine' || q.kind === 'sticky') { q.dead = true; continue; } }
        if (impactKinds && q.kind !== 'sticky' && !(q.kind === 'gren40' && q.t < 0.06)) { q.y = gh; this._detonate(q); continue; }
        if (q.kind === 'sticky') { q.y = gh; this._stick(q, 'ground', [0, 1, 0]); continue; }
        q.y = gh; if (q.vy < -1.2) { q.vy = Math.abs(q.vy) * 0.33; if (G.audio) G.audio.playAt('clink', q.x, q.y, q.z, 0.4); } else q.vy = 0; q.vx *= q.kind === 'mine' ? 0.3 : 0.6; q.vz *= q.kind === 'mine' ? 0.3 : 0.6;
        if (q.kind === 'mine' && Math.hypot(q.vx, q.vz) < 0.4) { q.vx = q.vz = 0; q.landed = true; q.spin = 0; }
      }
      q.spin *= q.y <= gh + 0.01 ? Math.exp(-4 * dt) : 1;
      this._place(q);
      // smoke grenades pop on their fuse, mines arm on the ground and wait
      if (q.kind === 'mine' && q.landed) this._mineTick(q, dt);
    }
  }
  _place(q) {
    const m = q.mesh; if (!m) return; m.position.set(q.x, q.y, q.z);
    if (q.kind === 'rocket' || q.kind === 'gren40') { _v.set(q.x + q.vx, q.y + q.vy, q.z + q.vz); m.lookAt(_v); m.rotateZ(q.t * q.spin); }
    else if (q.kind === 'mine' && (q.landed || q.stuck)) { m.rotation.set(0, q.yaw || 0, 0); }
    else { m.rotation.x += q.spin * 0.016; m.rotation.y += q.spin * 0.011; }
  }
  _stick(q, what, n) {
    q.vx = q.vy = q.vz = 0; q.spin = 0; q.stuck = { what, n }; if (G.audio) G.audio.playAt('thud', q.x, q.y, q.z, 0.4);
    if (what && what !== 'world' && what !== 'ground') {
      if (what.hl) { const v = what, fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), dx = q.x - v.x, dz = q.z - v.z; q.stuck.lf = dx * fx + dz * fz; q.stuck.ll = dx * fz - dz * fx; q.stuck.ly = q.y - v.y; q.stuck.yaw = v.yaw; }
      else { q.stuck.dx = q.x - what.x; q.stuck.dz = q.z - what.z; q.stuck.dy = q.y - what.y; }
    }
    q.fuse = null;
  }
  _followStuck(q, dt) {
    const s = q.stuck, w = s.what;
    if (w && w.hl) { if (w.removed) { q.stuck = null; return; } const fx = Math.sin(w.yaw), fz = Math.cos(w.yaw); q.x = w.x + fx * s.lf + fz * s.ll; q.z = w.z + fz * s.lf - fx * s.ll; q.y = w.y + s.ly; }
    else if (w && w.ch) { q.x = w.x + s.dx; q.z = w.z + s.dz; q.y = w.y + s.dy; }
    // blink
    q.blink = (q.blink || 0) - dt; if (q.blink <= 0) { q.blink = 0.8; if (G.particles) G.particles.spawn('glow', q.x, q.y + 0.04, q.z, 0, 0, 0, 0.04); }
  }
  _mineTick(q, dt) {
    if (!q.armed) { q.armT = (q.armT || 0) + dt; if (q.armT > 1.8) { q.armed = true; if (G.audio) G.audio.playAt('tick', q.x, q.y, q.z, 0.6); } return; }
    q.blink = (q.blink || 0) - dt; if (q.blink <= 0) { q.blink = 1.1; if (G.particles) G.particles.spawn('glow', q.x, q.y + 0.05, q.z, 0, 0, 0, 0.035); }
    for (const v of G.vehicles.list) { if ((v.x - q.x) ** 2 + (v.z - q.z) ** 2 < (v.hl * 0.8 + 0.8) ** 2 && Math.abs(v.y - q.y) < 1.5 && (v.speed > 0.5 || v.isPlayer === false)) { if (v.speed > 0.3) { q.fuse = 0.08; return; } } }
    for (const p of G.peds.list) { if (p.dead || p.hidden) continue; if ((p.x - q.x) ** 2 + (p.z - q.z) ** 2 < 1.7 * 1.7 && Math.abs(p.y - q.y) < 1.2) { q.fuse = 0.15; if (G.audio) G.audio.playAt('tick', q.x, q.y, q.z, 0.8); return; } }
  }
  _detonate(q, hitWhat = null) {
    q.dead = true; if (q.mesh) q.mesh.visible = false;
    const w = q.w || WEAPONS.grenade;
    switch (q.kind) {
      case 'molotov': return this._molotov(q, hitWhat);
      case 'smoke': return this._smokePop(q);
      default: {
        if (hitWhat && hitWhat.hl && q.kind === 'rocket') { hitWhat.damage(w.dmg * 1.5, q.by, false); }
        if (hitWhat && hitWhat.ch && !hitWhat.isPlayer) hitWhat.damage(w.dmg, q.by === 'player' ? G.player : q.by, 'explosion');
        this.explosion(q.x, q.y + 0.25, q.z, w.radius || 8, w.dmg || 220, q.by);
      }
    }
  }
  // ---- fire: molotov patches, burning people, the cars and petrol they touch
  _molotov(q) {
    const w = q.w || WEAPONS.molotov, gy = groundHeight(q.x, q.z, q.y), y = Math.max(gy, Math.min(q.y, gy + 0.2));
    if (G.particles) { G.particles.burst('glass', q.x, y + 0.2, q.z, 12, 3); G.particles.burst('fire', q.x, y + 0.3, q.z, 14, 4, 1.4); G.particles.flash(q.x, y + 1, q.z, 120, 0.25, 0xff9040, 30); }
    if (G.audio) { G.audio.playAt('glass', q.x, y, q.z, 0.9); G.audio.playAt('whoosh', q.x, y, q.z, 0.9, 0.6); }
    this.fires.push({ x: q.x, y, z: q.z, r: w.radius || 3.6, t: 0, life: w.burn || 9, by: q.by, acc: 0 });
    if (G.decals) G.decals.add(DK.scorch, q.x, gy, q.z, 0, 1, 0, { size: (w.radius || 3.6) * 1.6, life: 120, alpha: 0.7, grow: 2 });
    this.dest.ignite(q.x, q.z, (w.radius || 3.6) + 0.5);
    G.peds.alarm(q.x, q.z, 30, 'explosion', q.by);
    if (q.by === 'player' && G.police) G.police.crime('explosion', q.x, q.z);
  }
  _setOnFire(p, t, by) { if (p.dead || p.vehicle) return; if (!this.burning.includes(p)) this.burning.push(p); p._fireT = Math.max(p._fireT || 0, t); p._fireBy = by; }
  // anyone within r of (x,z) takes fire damage; cars catch
  burnAt(x, z, r, dps, by) {
    const dt = G.dt || 0.016;
    for (const p of G.peds.list) { if (p.dead || p.vehicle) continue; if ((p.x - x) ** 2 + (p.z - z) ** 2 < r * r) this._setOnFire(p, 3, by); }
    const P = G.player; if (!P.dead && !P.inVehicle && (P.x - x) ** 2 + (P.z - z) ** 2 < r * r) P.damage(dps * dt * 0.6, by === 'player' ? null : by, 'fire');
    for (const v of G.vehicles.list) { if (v.exploded || v.invincible) continue; if ((v.x - x) ** 2 + (v.z - z) ** 2 < (r + v.hl * 0.5) ** 2 && !v.burning) v.ignite(by); }
  }
  _updateFire(dt) {
    for (let i = this.fires.length - 1; i >= 0; i--) {
      const f = this.fires[i]; f.t += dt; if (f.t > f.life) { this.fires.splice(i, 1); continue; }
      const k = clamp(Math.min(f.t / 0.3, (f.life - f.t) / 2), 0, 1); f.acc += dt * 46 * k;
      while (f.acc > 1 && G.particles) { f.acc--; const a = Math.random() * 6.283, rr = Math.sqrt(Math.random()) * f.r; G.particles.spawn('fire', f.x + Math.cos(a) * rr, f.y + 0.05, f.z + Math.sin(a) * rr, rand(-0.3, 0.3), rand(1.4, 3), rand(-0.3, 0.3), rand(0.7, 1.3)); if (Math.random() < 0.15) G.particles.spawn('smokeDark', f.x + Math.cos(a) * rr, f.y + 1.2, f.z + Math.sin(a) * rr, 0, rand(1.5, 2.5), 0, 1.2); }
      if (k > 0.3) this.burnAt(f.x, f.z, f.r * k, 26, f.by);
      if (f.t < 0.5) this.dest.ignite(f.x, f.z, f.r);
    }
    for (let i = this.burning.length - 1; i >= 0; i--) {
      const p = this.burning[i]; p._fireT -= dt;
      if (p._fireT <= 0 || p.removed || p.vehicle) { this.burning.splice(i, 1); continue; }
      if (G.particles && Math.random() < dt * 30) G.particles.spawn('fire', p.x + rand(-0.25, 0.25), p.y + rand(0.3, 1.6), p.z + rand(-0.25, 0.25), rand(-0.3, 0.3), rand(1, 2), rand(-0.3, 0.3), 0.55);
      if (!p.dead) { p.damage(dt * 30, p._fireBy === 'player' ? G.player : p._fireBy, 'fire'); if (!p.dead && p.state !== 'flee' && p.flee && !p.noFlee) p.flee(p.x + rand(-5, 5), p.z + rand(-5, 5), 4); }
    }
    for (let i = this.smokes.length - 1; i >= 0; i--) {
      const s = this.smokes[i]; s.t += dt; if (s.t > s.life) { this.smokes.splice(i, 1); continue; }
      s.r = Math.min(s.max, 1 + s.t * 2.4) * (s.t > s.life - 4 ? (s.life - s.t) / 4 : 1);
      s.acc += dt * (s.t < s.life - 3 ? 9 : 2); while (s.acc > 1 && G.particles) { s.acc--; const a = Math.random() * 6.283, rr = Math.random() * s.r * 0.7; G.particles.spawn('smokeScreen', s.x + Math.cos(a) * rr, s.y + rand(0.3, 1.4), s.z + Math.sin(a) * rr, Math.cos(a) * rand(0.3, 1.2), rand(0.1, 0.5), Math.sin(a) * rand(0.3, 1.2), rand(0.8, 1.3)); }
    }
  }
  _smokePop(q) {
    const w = q.w || WEAPONS.smoke, gy = groundHeight(q.x, q.z, q.y);
    this.smokes.push({ x: q.x, y: gy, z: q.z, r: 1, max: w.radius || 6, t: 0, life: w.burn || 18, acc: 0 });
    if (G.audio) G.audio.playAt('spray', q.x, gy, q.z, 0.9);
    if (G.audio) G.audio.playAt('whoosh', q.x, gy, q.z, 0.6, 0.5);
  }
  // does a smoke cloud sit between two points on the ground plane?
  smokeBlocks(ax, az, bx, bz) {
    for (const s of this.smokes) {
      if (s.r < 1.5) continue; const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1, u = clamp(((s.x - ax) * dx + (s.z - az) * dz) / l2, 0, 1);
      const px = ax + dx * u - s.x, pz = az + dz * u - s.z; if (px * px + pz * pz < s.r * s.r * 0.8) return true;
    }
    return false;
  }
  // ---- the stun gun
  _stunShot(P, w, ox, oy, oz, startT, mx, my, mz) {
    const r = this.rayAll(ox + _dir.x * startT, oy + _dir.y * startT, oz + _dir.z * startT, _dir.x, _dir.y, _dir.z, w.range, P, null, false);
    if (G.particles) { G.particles.tracer(mx, my, mz, r.x, r.y, r.z, 0.45, 0.75, 1.6); for (let i = 0; i < 6; i++) G.particles.spawn('zap', mx, my, mz, rand(-1, 1), rand(-1, 1), rand(-1, 1)); }
    if (r.kind === 'char' && !r.obj.isPlayer) {
      const p = r.obj; p.damage(w.dmg, P, 'stun', _dir.x, _dir.z);
      if (!p.dead) { p.launch(_dir.x * 1.4, 1.2, _dir.z * 1.4, 'fall'); p._stunT = w.stun || 4.5; if (!this.stunned.includes(p)) this.stunned.push(p); if (p.say) p.say('cower'); }
      this._zapSnd(r.x, r.y, r.z, 0.9);
      if (G.hud) G.hud.hitMarker(false, false);
      if (G.police) G.police.crime('assault', p.x, p.z);
    } else if (r.kind !== 'none') { this._impact('concrete', r.x, r.y, r.z, r.nx, r.ny, r.nz, w, true, true); }
  }
  _updateStun(dt) {
    for (let i = this.stunned.length - 1; i >= 0; i--) {
      const p = this.stunned[i]; p._stunT -= dt;
      if (p._stunT <= 0 || p.dead || p.removed) { this.stunned.splice(i, 1); continue; }
      if (p.downT !== undefined && p.downT < 0.35 && !p.air) p.downT = 0.35; // stay down while the current runs
      if (G.particles && Math.random() < dt * 14) G.particles.spawn('zap', p.x + rand(-0.4, 0.4), p.y + rand(0.1, 0.5), p.z + rand(-0.4, 0.4), rand(-1, 1), rand(0, 1), rand(-1, 1));
      if (Math.random() < dt * 3) this._zapSnd(p.x, p.y + 0.3, p.z, 0.35);
    }
  }
  _zapSnd(x, y, z, vol) { const A = G.audio; if (!A || !A.ready || !A._dest) return; const d = A._dest(x, y, z, vol, 10); if (!d) return; try { const t = A.ctx.currentTime; A._noise(t, 0.22, 'bandpass', 3400, 5200, 0.6, d, 4); A._tone(t, 0.2, 'sawtooth', 120, 95, 0.25, d, 0.002); } catch (e) { /* best-effort */ } }
}

// how far a ray travels inside a box from its entry point (wall thickness along the shot)
function boxExit(b, x, y, z, dx, dy, dz) {
  let t = Infinity;
  if (Math.abs(dx) > 1e-9) t = Math.min(t, ((dx > 0 ? b.x1 : b.x0) - x) / dx); if (Math.abs(dz) > 1e-9) t = Math.min(t, ((dz > 0 ? b.z1 : b.z0) - z) / dz); if (Math.abs(dy) > 1e-9) t = Math.min(t, ((dy > 0 ? b.y1 : b.y0) - y) / dy);
  return Math.max(0, t);
}
// far side of a car's body box along a ray (for rounds that go through)
function obbExit(ox, oy, oz, dx, dy, dz, v) {
  const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), rx = fz, rz = -fx, px = ox - v.x, pz = oz - v.z;
  const lof = px * fx + pz * fz, lor = px * rx + pz * rz, ldf = dx * fx + dz * fz, ldr = dx * rx + dz * rz;
  let tmax = Infinity;
  const slab = (o, d, h) => { if (Math.abs(d) < 1e-8) return; const t1 = (-h - o) / d, t2 = (h - o) / d; tmax = Math.min(tmax, Math.max(t1, t2)); };
  slab(lof, ldf, v.hl); slab(lor, ldr, v.hw); if (Math.abs(dy) > 1e-8) { const t1 = (v.y + 0.15 - oy) / dy, t2 = (v.y + v.s.H - oy) / dy; tmax = Math.min(tmax, Math.max(t1, t2)); }
  return tmax;
}
void chance; void OPTICS; void _m4;
