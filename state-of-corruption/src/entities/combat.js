// Weapons, shooting, melee, explosions and thrown grenades.
import * as THREE from 'three';
import { G } from '../g.js';
import { clamp, rand, rayCylinder, wrapAngle, dampAngle, chance } from '../util.js';
import { groundHeight } from '../world/map.js';

export const WEAPONS = {
  fists: { id: 'fists', name: 'Fists', slot: 0, melee: true, dmg: 13, range: 1.55, rate: 0.36, shape: 'none', icon: '✊' },
  bat: { id: 'bat', name: 'Baseball Bat', slot: 1, melee: true, dmg: 34, range: 2.0, rate: 0.55, shape: 'bat', price: 150, icon: '⚾', tier: 1 },
  knife: { id: 'knife', name: 'Switchblade', slot: 1, melee: true, dmg: 46, range: 1.6, rate: 0.4, shape: 'knife', price: 260, icon: '🔪', tier: 1 },
  pistol: { id: 'pistol', name: 'P9 Pistol', slot: 2, ranged: true, dmg: 24, rate: 0.26, clip: 12, reload: 1.25, spread: 0.014, range: 95, auto: false, shape: 'pistol', price: 650, ammoPrice: 70, ammoPack: 48, kick: 0.018, sound: 'pistol', icon: '🔫', tier: 1, driveby: true },
  smg: { id: 'smg', name: 'Viper SMG', slot: 3, ranged: true, dmg: 15, rate: 0.082, clip: 32, reload: 1.7, spread: 0.034, range: 70, auto: true, shape: 'smg', price: 2400, ammoPrice: 120, ammoPack: 96, kick: 0.01, sound: 'smg', icon: '🔫', tier: 2, driveby: true },
  shotgun: { id: 'shotgun', name: 'M12 Pump', slot: 4, ranged: true, dmg: 13, pellets: 8, rate: 0.85, clip: 6, reload: 2.3, spread: 0.075, range: 38, auto: false, shape: 'shotgun', price: 1900, ammoPrice: 90, ammoPack: 24, kick: 0.05, sound: 'shotgun', icon: '💥', tier: 2 },
  rifle: { id: 'rifle', name: 'KR-7 Carbine', slot: 5, ranged: true, dmg: 31, rate: 0.105, clip: 30, reload: 2.0, spread: 0.02, range: 150, auto: true, shape: 'rifle', price: 5600, ammoPrice: 180, ammoPack: 90, kick: 0.014, sound: 'rifle', icon: '🔫', tier: 4 },
  grenade: { id: 'grenade', name: 'Frag Grenade', slot: 6, thrown: true, dmg: 220, radius: 8.5, rate: 1.0, shape: 'grenade', price: 380, ammoPack: 1, icon: '💣', tier: 3 },
};
export const WEAPON_ORDER = ['fists', 'bat', 'knife', 'pistol', 'smg', 'shotgun', 'rifle', 'grenade'];
// street furniture solid enough to hide behind: prop type -> height that stops a bullet
export const PROP_COVER_H = { dumpster: 1.5, busstop: 2.4, phone: 2.3, crate: 1.1, barrier: 1.05, bench: 0.95, mailbox: 1.25, newsbox: 1.15, tree: 3, tree2: 3, pine: 3, palm: 3 };
const _pr = [];
const _dir = new THREE.Vector3(), _mz = { x: 0, y: 0, z: 0 }, _v = new THREE.Vector3(), _wl = { x: 0, y: 0 };

export class Combat {
  constructor(scene) {
    this.inv = { fists: { have: true, clip: 0, ammo: 0 } };
    this.cur = 'fists'; this.cool = 0; this.reloadT = 0; this.meleeT = 0; this.meleeHit = false; this.target = null; this.lockT = 0;
    this.grenades = [];
    this.gmesh = [];
    const gg = new THREE.SphereGeometry(0.09, 8, 6), gm = new THREE.MeshLambertMaterial({ color: 0x2a3a22 });
    for (let i = 0; i < 6; i++) { const m = new THREE.Mesh(gg, gm); m.visible = false; scene.add(m); this.gmesh.push(m); }
    this.stats = { shots: 0, hits: 0, kills: 0, headshots: 0 };
    this.combo = 0; this.lastMeleeT = -9; this.meleeHeavy = false; this.bloom = 0; this.hitStopT = 0; this._tsBase = null;
    this.wheelOpen = false; this.wheelSel = -1; this.wheelX = 0; this.wheelY = 0; this.wheelHoldT = 0;
  }
  // ---- time scale: weapon-wheel slow motion and melee hit-stop share one owner, so the base rate always comes back
  _timeScale() {
    let want = 1;
    if (this.wheelOpen) want = 0.25;
    if (this.hitStopT > 0) { this.hitStopT -= G.dt || 0.016; want = Math.min(want, 0.07); }
    if (want < 1) { if (this._tsBase == null) this._tsBase = G.timeScale ?? 1; G.timeScale = this._tsBase * want; }
    else if (this._tsBase != null) { G.timeScale = this._tsBase; this._tsBase = null; }
  }
  // ---- weapon wheel: hold Tab / LB / the WPN button; point with the mouse, right stick or finger; release to equip
  openWheel() { if (this.wheelOpen) return; const P = G.player; if (!P || P.dead || P.inVehicle || P.controlLocked) return; this.wheelOpen = true; P.wheelOpen = true; this.wheelX = this.wheelY = 0; this.wheelSel = WEAPON_ORDER.indexOf(this.cur); if (G.hud && G.hud.wheel) G.hud.wheel(true, this.wheelSel); if (G.audio) G.audio.play('switch', 0.3); }
  closeWheel(apply = true) {
    if (!this.wheelOpen) return; this.wheelOpen = false; if (G.player) G.player.wheelOpen = false;
    const id = WEAPON_ORDER[this.wheelSel]; if (apply && id && this.has(id) && !(WEAPONS[id].thrown && this.inv[id].ammo <= 0)) this.select(id);
    if (G.hud && G.hud.wheel) G.hud.wheel(false, -1);
  }
  wheelPoint(i) { if (i < 0 || i >= WEAPON_ORDER.length) return; if (i !== this.wheelSel) { this.wheelSel = i; if (G.hud && G.hud.wheel) G.hud.wheel(true, i); if (G.audio) G.audio.play('tick', 0.25); } }
  _updateWheel(dt) {
    const inp = G.input, P = G.player;
    const held = inp.down('wheel') || (inp.t && inp.t.wheelHeld);
    if (!this.wheelOpen) { if (held && !P.inVehicle) { this.wheelHoldT += dt; if (this.wheelHoldT > (inp.lastDevice === 'kbm' ? 0 : 0.12)) this.openWheel(); } else this.wheelHoldT = 0; return; }
    if (!held || P.dead || P.inVehicle || P.controlLocked) { this.closeWheel(!P.dead && !P.controlLocked); this.wheelHoldT = 0; return; }
    // pointing: mouse travel or the right stick picks a sector (0 = top, clockwise)
    inp.look(_wl, dt); this.wheelX = clamp(this.wheelX + _wl.x, -160, 160); this.wheelY = clamp(this.wheelY + _wl.y, -160, 160);
    let ax = this.wheelX, ay = this.wheelY, far = Math.hypot(ax, ay) > 28;
    if (inp.pad && Math.hypot(inp.pad.lx, inp.pad.ly) > 0.5) { ax = inp.pad.lx; ay = inp.pad.ly; this.wheelX = ax * 100; this.wheelY = ay * 100; far = true; }
    if (far) { const a = Math.atan2(ax, -ay); this.wheelPoint(((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8); }
    const k = inp.weaponSlot(); if (k >= 0) this.wheelPoint(k);
  }
  current() { return WEAPONS[this.cur]; }
  has(id) { return !!(this.inv[id] && this.inv[id].have); }
  give(id, ammo = 0) {
    const w = WEAPONS[id]; if (!w) return;
    let it = this.inv[id]; const isNew = !it || !it.have;
    if (!it) it = this.inv[id] = { have: true, clip: 0, ammo: 0 };
    it.have = true;
    if (w.ranged) { if (isNew) { it.clip = w.clip; it.ammo += Math.max(0, ammo); } else it.ammo += ammo; it.ammo = Math.min(it.ammo, 999); }
    if (w.thrown) { it.ammo = Math.min(25, it.ammo + Math.max(1, ammo)); }
    if (isNew && this.cur === 'fists' && !G.player.inVehicle) this.select(id);
    return isNew;
  }
  addAmmo(id, n) { const it = this.inv[id]; if (it && it.have) it.ammo = Math.min(999, it.ammo + n); }
  confiscate() { for (const id in this.inv) { if (id !== 'fists') { const it = this.inv[id]; it.ammo = Math.floor(it.ammo * 0.5); } } }
  select(id) { if (!this.has(id) || this.cur === id) return; this.cur = id; this.reloadT = 0; this.cool = Math.max(this.cool, 0.2); this._applyShape(); if (G.audio) G.audio.play('switch', 0.4); if (G.hud) G.hud.weaponChanged(); }
  cycle(dir) {
    const owned = WEAPON_ORDER.filter((w) => this.has(w) && (!WEAPONS[w].thrown || this.inv[w].ammo > 0));
    let i = owned.indexOf(this.cur); i = (i + dir + owned.length) % owned.length; this.select(owned[i]);
  }
  _applyShape() { const P = G.player; if (P && !P.inVehicle) P.ch.weapon = (P.interior && P.interior.noWeapons) ? 'none' : WEAPONS[this.cur].shape; }
  ammoText() { const w = this.current(), it = this.inv[this.cur]; if (w.ranged) return it.clip + ' / ' + it.ammo; if (w.thrown) return 'x' + it.ammo; return ''; }

  // ---------------------------------------------------------------- per-frame (player)
  update(dt) {
    const P = G.player, inp = G.input;
    this.cool -= dt; this.bloom = Math.max(0, this.bloom - dt * 0.09);
    this._updateGrenades(dt);
    if (P) this._updateWheel(dt);
    this._timeScale();
    if (!P || P.dead || P.controlLocked) { this.meleeT = 0; return; }
    const noW = P.interior && P.interior.noWeapons;
    P.interiorNoWeapons = !!noW;
    if (P.state !== 'vehicle') P.ch.weapon = noW ? 'none' : WEAPONS[this.cur].shape;
    // weapon switching
    if (!this.wheelOpen) {
      const slot = inp.weaponSlot(); if (slot >= 0) { const id = WEAPON_ORDER[slot]; if (this.has(id)) this.select(id); }
      const wh = inp.takeWheel(); if (wh) this.cycle(wh > 0 ? 1 : -1);
      if (inp.hit('next')) this.cycle(1);
    } else { inp.takeWheel(); return; }
    const w = this.current(), it = this.inv[this.cur];
    this._aimAssist(P, w);
    // reload
    if (this.reloadT > 0) { this.reloadT -= dt; if (this.reloadT <= 0) { const need = w.clip - it.clip, take = Math.min(need, it.ammo); it.clip += take; it.ammo -= take; if (G.audio) G.audio.play('reloadEnd', 0.5); } }
    if (w.ranged && this.reloadT <= 0 && it.clip < w.clip && it.ammo > 0 && (inp.hit('reload') && !P.inVehicle || it.clip === 0)) { this.reloadT = w.reload; if (G.audio) G.audio.play('reload', 0.5); }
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
      // combo: jab, cross, then a heavy finisher that puts people down. A running punch is heavy too.
      this.combo = G.time - this.lastMeleeT < 0.8 ? (this.combo + 1) % 3 : 0; this.lastMeleeT = G.time;
      const heavy = this.combo === 2 || P.gs > 5.6;
      this.meleeKind = heavy ? (P.gs > 5.6 ? 'run' : 'heavy') : this.combo === 1 ? 'cross' : 'jab'; // how the hit lands on the body (charphys.js)
      this.meleeHeavy = heavy; this.meleeRate = w.rate * (heavy ? 1.3 : this.combo === 1 ? 0.85 : 1);
      this.meleeT = this.meleeRate; this.meleeHit = false; this.meleeW = w; this.cool = this.meleeRate * 0.92; P.ch.anim = 'punch'; P.ch.actionT = 0; P.ch.punchSide *= -1;
      // lunge toward the nearest person in front
      const t = this._nearestInFront(P, 3.4, 1.25);
      if (t) { P.yaw = Math.atan2(t.x - P.x, t.z - P.z); const d = Math.hypot(t.x - P.x, t.z - P.z); if (d > w.range * 0.75) { P.lungeT = 0.16; P.lungeV = clamp((d - w.range * 0.7) / 0.16, 0, 14); } }
      if (G.audio) G.audio.play('whoosh', heavy ? 0.5 : 0.35, heavy ? 0.8 : 1);
      return;
    }
    if (w.thrown) { if (it.ammo > 0) { it.ammo--; this.cool = w.rate; this._throw(P); if (it.ammo <= 0) this.cycle(-1); } return; }
    if (this.reloadT > 0) return;
    if (it.clip <= 0) { this.cool = 0.3; if (G.audio) G.audio.play('empty', 0.5); return; }
    it.clip--; this.cool = w.rate; P.lastShotT = G.time;
    this._playerShoot(P, w);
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
      if (t.ch && t.ch.physHit) { const strike = w.id === 'bat' ? 'bat' : w.id === 'knife' ? 'knife' : isPlayer ? (this.meleeKind || 'jab') : ['jab', 'cross', 'hook', 'body', 'jab'][Math.floor(Math.random() * 5)]; t.ch.physHit({ kind: 'melee', strike, w: w.id, from: att, dx: fx, dy: 0, dz: fz, dmg: w.dmg, flinch: !!t.isPlayer && (strike === 'jab' || strike === 'cross' || strike === 'knife') }); }
      t.damage(w.dmg * rand(0.85, 1.2) * (isPlayer ? (heavy ? 1.75 : 1) : 0.6), att, 'melee', fx, fz); hitAny = true; // brawlers hit the player a little softer, like their bullets
      if (heavy && !t.dead && t.launch && !t.vehicle && !(t.ch && t.ch._rag)) t.launch(fx * 6.5, 3.4, fz * 6.5); // finisher: off their feet (the character physics decides when it can)
      if (isPlayer) { if (G.hud) G.hud.hitMarker(t.dead && !was, false, true); this.hitStopT = heavy ? 0.1 : 0.05; if (G.cam) G.cam.punch(fx * (heavy ? 0.12 : 0.05), 0, fz * (heavy ? 0.12 : 0.05)); if (G.audio && heavy) G.audio.playAt('bodyHit', t.x, t.y + 1, t.z, 0.8); }
      if (G.particles) G.particles.burst(w.id === 'knife' ? 'blood' : 'puff', t.x, t.y + 1.3, t.z, heavy ? 8 : 4, 1.5);
    };
    if (isPlayer) for (const p of G.peds.list) test(p); else test(G.player);
    if (isPlayer && !hitAny) { // dent cars with a bat
      const v = G.vehicles.nearest(att.x + fx, att.z + fz, 2.4); if (v) { v.damage(w.dmg * 0.8, 'player'); hitAny = true; if (v.driver && v.driver !== 'player' && v.ai && v.ai.onHit) v.ai.onHit(6, G.player.vehicle || { isPlayer: true }); }
    }
    if (G.audio) G.audio.playAt(hitAny ? (w.id === 'bat' ? 'batHit' : 'punch') : 'whoosh', att.x, att.y + 1, att.z, hitAny ? 0.8 : 0.25);
    if (hitAny && isPlayer && G.cam) G.cam.shake(this.meleeHeavy ? 0.3 : 0.14);
    if (hitAny && isPlayer && G.police) G.police.crime('assault', att.x, att.z);
  }

  // auto-aim: best target near the crosshair
  _assistTarget(ox, oy, oz, dir, range, cone, hostileOnly = false) {
    let best = null, bs = cone;
    for (const p of G.peds.list) {
      if (p.dead || p.hid || (hostileOnly && !p.hostile && !(p.state === 'attack' && p.target === G.player))) continue; // nobody locks on to a man crouched behind a car
      const ty = p.y + (p.vehicle ? 1.0 : (p.aimY || 1.15));
      const dx = p.x - ox, dy = ty - oy, dz = p.z - oz, d = Math.hypot(dx, dy, dz); if (d > range || d < 0.5) continue;
      const dot = (dx * dir.x + dy * dir.y + dz * dir.z) / d; const ang = Math.acos(clamp(dot, -1, 1));
      const w = ang * (p.hostile ? 0.45 : 1.3) + (p.hostile ? 0 : 0.02); if (w < bs && G.col.lineOfSight(ox, oy, oz, p.x, ty, p.z)) { bs = w; best = p; }
    }
    return best;
  }
  // aim assist: a soft snap when you bring the gun up, then a gentle pull toward the hostile nearest the crosshair.
  // Setting: auto (off for a captured mouse, light for an uncaptured mouse/trackpad, strong for pad and touch), off, light, strong.
  _aimAssist(P, w) {
    const inp = G.input, C = G.cam, aiming = P.aiming && w.ranged && !P.inVehicle && !P.wheelOpen;
    const fresh = aiming && !this._aimWas; this._aimWas = aiming;
    if (!aiming || !C) return;
    let mode = G.settings.aimAssist || 'auto';
    if (mode === 'auto') mode = inp.lastDevice === 'kbm' ? (inp.locked ? 'off' : 'light') : 'strong';
    if (mode === 'off') return;
    const strong = mode === 'strong', cam = G.camera, rdt = Math.min(0.1, G.dt || 0.016);
    C.dir(_dir);
    const t = this._assistTarget(cam.position.x, cam.position.y, cam.position.z, _dir, Math.min(w.range, 75), fresh ? (strong ? 0.42 : 0.24) : (strong ? 0.2 : 0.1), true);
    if (!t) return;
    const ty = t.y + (t.vehicle ? 1.0 : (t.aimY || 1.25)), dx = t.x - cam.position.x, dy = ty - cam.position.y, dz = t.z - cam.position.z, hd = Math.hypot(dx, dz);
    const wy = Math.atan2(dx, dz), wp = -Math.atan2(dy, hd);
    const k = fresh ? (strong ? 0.9 : 0.55) : 1 - Math.exp(-(strong ? 3.4 : 1.3) * rdt);
    C.yaw += wrapAngle(wy - C.yaw) * k; C.pitch += (wp - C.pitch) * k;
  }
  _playerShoot(P, w) {
    const cam = G.camera, C = G.cam;
    C.dir(_dir);
    let ox = cam.position.x, oy = cam.position.y, oz = cam.position.z;
    // blind fire from cover: the gun comes up over the top, the rounds go roughly where you're looking
    const blind = !!(P.cover && !P.exposed);
    if (blind) { const cv = P.cover; ox = P.x - cv.nx * 0.45; oy = P.y + Math.max(1.2, Math.min(cv.h, 2.2) + 0.22); oz = P.z - cv.nz * 0.45; }
    // skip the stretch between camera and player
    const startT = blind ? 0 : Math.max(0, (P.x - ox) * _dir.x + (P.headY() - oy) * _dir.y + (P.z - oz) * _dir.z);
    const aaOff = G.settings.aimAssist === 'off', assist = !aaOff && (G.input.lastDevice !== 'kbm' || !G.input.locked || G.settings.aimAssist === 'strong');
    const cone = aaOff ? 0.015 : G.input.lastDevice === 'touch' ? 0.34 : assist ? 0.16 : 0.03;
    const tgt = this._assistTarget(ox, oy, oz, _dir, w.range, cone);
    if (tgt) { const ty = tgt.y + (tgt.vehicle ? 1.0 : (tgt.aimY || 1.2)); _v.set(tgt.x - ox, ty - oy, tgt.z - oz).normalize(); if (assist) { _dir.lerp(_v, G.input.lastDevice === 'touch' ? 1 : 0.8).normalize(); if (G.input.lastDevice === 'touch') { C.yaw = dampAngle(C.yaw, Math.atan2(_v.x, _v.z), 9, 0.016); } } else _dir.lerp(_v, 0.35).normalize(); }
    P.yaw = Math.atan2(_dir.x, _dir.z); P.ch.yaw = P.yaw; P.ch.recoil = 1; P.ch.anim = 'aim';
    P.ch.aimPitch = clamp(Math.asin(clamp(_dir.y, -1, 1)), -0.9, 0.9);
    const mz = P.ch.muzzle(_mz);
    const n = w.pellets || 1;
    this.stats.shots++;
    let anyHit = false;
    for (let i = 0; i < n; i++) {
      const sp = (w.spread + this.bloom) * (P.aiming && G.input.down('aim') ? 0.7 : 1) * (P.speed > 3 ? 1.6 : 1) * (blind ? 3.6 : 1) * (P.crouched && !blind ? 0.85 : 1);
      const dx = _dir.x + rand(-sp, sp), dy = _dir.y + rand(-sp, sp), dz = _dir.z + rand(-sp, sp), l = Math.hypot(dx, dy, dz);
      const r = this.rayAll(ox + dx / l * startT, oy + dy / l * startT, oz + dz / l * startT, dx / l, dy / l, dz / l, w.range, P, null);
      if (G.shops) G.shops.bullet(ox + dx / l * startT, oy + dy / l * startT, oz + dz / l * startT, dx / l, dy / l, dz / l, r); // shop cameras, recorders, alarm panels
      const ex = r.x, ey = r.y, ez = r.z;
      if (G.particles && (i % 2 === 0)) G.particles.tracer(mz.x, mz.y, mz.z, ex, ey, ez);
      if (r.kind === 'char') { const head = ey > r.obj.headY() - 0.2 && !r.obj.vehicle, was = r.obj.dead; r.obj.lastHit = { x: ex, y: ey, z: ez, t: G.time }; if (r.obj.ch && r.obj.ch.physHit) r.obj.ch.physHit({ kind: 'bullet', w: w.id, px: ex, py: ey, pz: ez, dx: dx / l, dy: dy / l, dz: dz / l, dmg: w.dmg, from: P }); r.obj.damage(w.dmg * (head ? 2.6 : 1) * rand(0.9, 1.1), P, 'bullet', dx / l, dz / l); if (head) this.stats.headshots++; anyHit = true; if (G.particles) G.particles.burst('blood', ex, ey, ez, 5, 2); if (G.hud) G.hud.hitMarker(r.obj.dead && !was, head); }
      else if (r.kind === 'veh') { this._hitVehicle(r.obj, w.dmg, ex, ey, ez, 'player'); anyHit = true; }
      else if (r.kind === 'world') { if (G.particles) { G.particles.burst('puff', ex, ey, ez, 3, 1.5); G.particles.burst('spark', ex, ey, ez, 2, 3); } if (i === 0 && G.audio && Math.random() < 0.4) G.audio.playAt('ricochet', ex, ey, ez, 0.35); }
      if (i < 2 && G.audio && G.audio.impact) G.audio.impact(r.kind === 'char' ? 'flesh' : r.kind === 'world' ? 'world' : null, ex, ey, ez);
    }
    if (anyHit) this.stats.hits++;
    if (G.particles) { G.particles.spawn('flash', mz.x, mz.y, mz.z, 0, 0, 0, w.pellets ? 1.5 : 1); G.particles.flash(mz.x, mz.y + 0.2, mz.z, 40, 0.06); }
    if (G.audio) G.audio.gun(w.sound, P.x, P.y + 1.4, P.z, 1);
    const steady = (P.aiming && G.input.down('aim') ? 0.75 : 1) * (P.crouched ? 0.8 : 1);
    C.recoil(w.kick * steady * (w.pellets ? 1.1 : 1.4), rand(-1, 1) * w.kick * 0.45 * steady); C.shake(w.pellets ? 0.26 : w.auto ? 0.05 : 0.09);
    this.bloom = Math.min(w.spread * 2.2, this.bloom + w.spread * (w.auto ? 0.28 : 0.5));
    G.peds.alarm(P.x, P.z, 60, 'gunfire', P);
    if (G.police) G.police.crime('shooting', P.x, P.z);
  }
  _hitVehicle(v, dmg, x, y, z, by) {
    v.damage(dmg * 1.1, by, true); v.wake();
    if (G.particles) G.particles.burst(y > v.y + v.s.H * 0.62 ? 'glass' : 'spark', x, y, z, 4, 3);
    if (G.audio) G.audio.playAt('metalHit', x, y, z, 0.4);
    // bullets reach the driver through the glass
    const d = v.driver;
    if (d && d !== 'player' && y > v.y + v.s.H * 0.55 && Math.random() < 0.45) { d.damage(dmg * 0.9, by === 'player' ? G.player : null, 'bullet', 0, 0); }
    if (v.ai && v.ai.onShot) v.ai.onShot(by);
    if (by === 'player' && v.owner === 'police' && G.police) G.police.crime('shootCop', v.x, v.z);
  }
  _driveBy(P) {
    if (this.cool > 0) return;
    // use the best one-handed gun owned
    const id = this.has('smg') && (this.inv.smg.clip + this.inv.smg.ammo) > 0 ? 'smg' : this.has('pistol') && (this.inv.pistol.clip + this.inv.pistol.ammo) > 0 ? 'pistol' : null;
    if (!id) { this.cool = 0.4; return; }
    const w = WEAPONS[id], it = this.inv[id];
    if (it.clip <= 0) { const take = Math.min(w.clip, it.ammo); it.clip = take; it.ammo -= take; this.cool = w.reload * 0.7; if (G.audio) G.audio.play('reload', 0.4); return; }
    it.clip--; this.cool = w.rate * 1.15; P.lastShotT = G.time;
    const cam = G.camera, v = P.vehicle; G.cam.dir(_dir);
    const ox = cam.position.x, oy = cam.position.y, oz = cam.position.z;
    const tgt = this._assistTarget(ox, oy, oz, _dir, w.range, G.input.lastDevice === 'touch' ? 0.5 : 0.2);
    if (tgt) { _v.set(tgt.x - ox, tgt.y + 1.1 - oy, tgt.z - oz).normalize(); _dir.lerp(_v, 0.85).normalize(); }
    const sp = w.spread * 1.6, dx = _dir.x + rand(-sp, sp), dy = _dir.y + rand(-sp, sp), dz = _dir.z + rand(-sp, sp), l = Math.hypot(dx, dy, dz);
    const startT = Math.max(0, (v.x - ox) * _dir.x + (v.y + 1.2 - oy) * _dir.y + (v.z - oz) * _dir.z) + v.hl * 0.2;
    const r = this.rayAll(ox + dx / l * startT, oy + dy / l * startT, oz + dz / l * startT, dx / l, dy / l, dz / l, w.range, P, v);
    const mx = v.x + (v.fz) * (v.hw + 0.2) * 0, my = v.y + 1.15, mzz = v.z;
    if (G.particles) { G.particles.tracer(mx, my, mzz, r.x, r.y, r.z); G.particles.flash(mx, my + 0.4, mzz, 30, 0.05); }
    if (r.kind === 'char') { r.obj.lastHit = { x: r.x, y: r.y, z: r.z, t: G.time }; if (r.obj.ch && r.obj.ch.physHit) r.obj.ch.physHit({ kind: 'bullet', w: id, px: r.x, py: r.y, pz: r.z, dx: dx / l, dy: dy / l, dz: dz / l, dmg: w.dmg, from: P }); r.obj.damage(w.dmg, P, 'bullet', dx / l, dz / l); if (G.particles) G.particles.burst('blood', r.x, r.y, r.z, 4, 2); if (G.hud) G.hud.hitMarker(r.obj.dead); }
    else if (r.kind === 'veh') this._hitVehicle(r.obj, w.dmg, r.x, r.y, r.z, 'player');
    else if (r.kind === 'world' && G.particles) G.particles.burst('spark', r.x, r.y, r.z, 3, 3);
    if (G.audio) G.audio.gun(w.sound, v.x, v.y + 1.2, v.z, 1);
    G.peds.alarm(P.x, P.z, 60, 'gunfire', P);
    if (G.police) G.police.crime('shooting', P.x, P.z);
  }
  // Ray against world, vehicles and people. Returns {kind,obj,x,y,z,t}
  rayAll(ox, oy, oz, dx, dy, dz, range, shooter, skipVeh) {
    const res = this._res || (this._res = { kind: 'none', obj: null, x: 0, y: 0, z: 0, t: 0 });
    let t = range, kind = 'none', obj = null;
    const h = G.col.raycast(ox, oy, oz, dx, dy, dz, range);
    if (h) { t = h.t; kind = 'world'; }
    // ground plane (approximate with local ground height)
    if (dy < -0.001) { const gy = groundHeight(ox + dx * Math.min(t, 40), oz + dz * Math.min(t, 40)); const tg = (gy - oy) / dy; if (tg > 0 && tg < t) { t = tg; kind = 'world'; } }
    const v = G.vehicles.raycast(ox, oy, oz, dx, dy, dz, t, skipVeh);
    if (v) { t = G.vehicles.rayT; kind = 'veh'; obj = v; }
    const L = G.peds.list;
    for (let i = 0; i < L.length; i++) {
      const p = L[i]; if (p === shooter || p.dead || p.hidden) continue;
      if (p.vehicle && p.vehicle.s.kind !== 'bike') continue;
      const ex = p.x - ox, ez = p.z - oz; if (ex * dx + ez * dz < 0) continue;
      const tt = rayCylinder(ox, oy, oz, dx, dy, dz, p.x, p.z, 0.36, p.y + 0.05, p.y + (p.ch.anim === 'cower' ? 1.0 : p.low ? (p.aimY ? 1.3 : 1.08) : 1.82));
      if (tt >= 0 && tt < t) { t = tt; kind = 'char'; obj = p; }
    }
    if (kind === 'char' && G.props) { // did the shot hit the dumpster they are behind instead?
      const PL = G.props.near(obj.x, obj.z, 2.4, _pr);
      for (let i = 0; i < PL.length; i++) { const q = PL[i], h = PROP_COVER_H[q.type]; if (!h) continue; const r = q.def.r * q.scale; if (r < 0.45) continue; const tt = rayCylinder(ox, oy, oz, dx, dy, dz, q.x, q.z, r, q.y, q.y + h); if (tt >= 0 && tt < t) { t = tt; kind = 'world'; obj = null; } }
    }
    if (shooter !== G.player && !G.player.dead && !G.player.inVehicle) {
      const p = G.player, tt = rayCylinder(ox, oy, oz, dx, dy, dz, p.x, p.z, 0.36, p.y + 0.05, p.y + (p.crouched || p.rolling ? 1.12 : 1.82));
      if (tt >= 0 && tt < t) { t = tt; kind = 'char'; obj = p; }
    }
    res.kind = kind; res.obj = obj; res.t = t; res.x = ox + dx * t; res.y = oy + dy * t; res.z = oz + dz * t;
    return res;
  }

  // ---------------------------------------------------------------- NPC gunfire
  npcShoot(npc, target, wid, accuracy = 0.5) {
    const w = WEAPONS[wid] || WEAPONS.pistol;
    const mz = npc.ch.muzzle(_mz);
    const inVeh = target.inVehicle ? target.vehicle : (target.vehicle || null);
    const tx = target.x, ty = target.y + (inVeh ? 1.0 : 1.2), tz = target.z;
    const d = Math.hypot(tx - mz.x, tz - mz.z);
    let p = accuracy * clamp(1.15 - d / (w.range * 0.9), 0.08, 1);
    const tsp = target.speed !== undefined ? (typeof target.speed === 'number' ? target.speed : 0) : 0;
    p *= clamp(1 - tsp / 34, 0.25, 1);
    if (target.isPlayer) p *= target.ch.anim === 'sprint' ? 0.4 : 0.58; // the player gets a fighting chance
    if (target.isPlayer && !inVeh) { // rolling and cover make you hard to hit
      if (target.rolling) p *= 0.25;
      if (target.cover) p *= (target.coverShields && target.coverShields(mz.x, mz.z)) ? 0.06 : target.exposed ? 0.62 : 0.4;
    }
    const n = w.pellets ? 3 : 1;
    npc.ch.recoil = 1;
    if (G.audio) G.audio.gun(w.sound, mz.x, mz.y, mz.z, 0.8);
    if (G.particles) { G.particles.spawn('flash', mz.x, mz.y, mz.z); if (d < 60) G.particles.flash(mz.x, mz.y + 0.2, mz.z, 28, 0.05); }
    for (let i = 0; i < n; i++) {
      const hit = Math.random() < p;
      if (hit) {
        if (G.particles) G.particles.tracer(mz.x, mz.y, mz.z, tx, ty, tz, 1, 0.75, 0.4);
        if (inVeh) { inVeh.damage(w.dmg * 0.9, npc, true); if (G.particles) G.particles.burst('spark', inVeh.x + rand(-1, 1), inVeh.y + 1, inVeh.z + rand(-1, 1), 3, 3); if (G.audio) G.audio.playAt('metalHit', inVeh.x, inVeh.y + 1, inVeh.z, 0.35); if (Math.random() < 0.3) target.damage(w.dmg * 0.5, npc, 'bullet'); }
        else { if (target.ch && target.ch.physHit && !target.dead) target.ch.physHit({ kind: 'bullet', w: wid, px: tx + rand(-0.12, 0.12), py: target.y + rand(0.95, 1.55), pz: tz + rand(-0.12, 0.12), dx: (tx - mz.x) / (d || 1), dy: 0, dz: (tz - mz.z) / (d || 1), dmg: w.dmg, from: npc, flinch: !!target.isPlayer }); target.damage(w.dmg * rand(0.75, 1.05) * (target.isPlayer ? 0.5 : 1), npc, 'bullet', (tx - mz.x) / (d || 1), (tz - mz.z) / (d || 1)); if (G.particles && !target.isPlayer) G.particles.burst('blood', tx, ty, tz, 3, 2); }
      } else {
        const mx = tx + rand(-1.6, 1.6), my = ty + rand(-0.9, 1.1), mzz = tz + rand(-1.6, 1.6);
        if (G.particles) { G.particles.tracer(mz.x, mz.y, mz.z, mx + (mx - mz.x) * 0.25, my, mzz + (mzz - mz.z) * 0.25, 1, 0.75, 0.4); if (Math.random() < 0.5) G.particles.burst('puff', mx, Math.max(groundHeight(mx, mzz) + 0.05, my - 1.1), mzz, 2, 1); }
        if (target.isPlayer && G.audio) { if (G.audio.bulletPass) G.audio.bulletPass(mz.x, mz.y, mz.z, mx, my, mzz); else if (Math.random() < 0.35) G.audio.play('whiz', 0.35); }
      }
    }
    if (npc.faction !== 'police') npc.criminal = true;
    G.peds.alarm(npc.x, npc.z, 45, 'gunfire', npc);
  }

  // rounds sprayed at a spot nobody can see: noise, tracers and chipped walls, no hit roll
  npcBlindFire(npc, x, y, z, wid) {
    const w = WEAPONS[wid] || WEAPONS.pistol, mz = npc.ch.muzzle(_mz);
    npc.ch.recoil = 1;
    if (G.audio) G.audio.gun(w.sound, mz.x, mz.y, mz.z, 0.7);
    const ex = x + rand(-1.8, 1.8), ey = y + rand(-0.6, 0.9), ez = z + rand(-1.8, 1.8);
    const dx = ex - mz.x, dy = ey - mz.y, dz = ez - mz.z, l = Math.hypot(dx, dy, dz) || 1;
    const h = G.col.raycast(mz.x, mz.y, mz.z, dx / l, dy / l, dz / l, l), t = h ? h.t : l;
    const hx = mz.x + dx / l * t, hy = mz.y + dy / l * t, hz = mz.z + dz / l * t;
    if (G.particles) { G.particles.spawn('flash', mz.x, mz.y, mz.z); G.particles.tracer(mz.x, mz.y, mz.z, hx, hy, hz, 1, 0.75, 0.4); if (h || Math.random() < 0.4) G.particles.burst('puff', hx, hy, hz, 2, 1); }
    if (h && G.audio && G.audio.impact) G.audio.impact('world', hx, hy, hz, 0.6);
    if (npc.faction !== 'police') npc.criminal = true;
    G.peds.alarm(npc.x, npc.z, 45, 'gunfire', npc);
  }

  // ---------------------------------------------------------------- explosions & grenades
  explosion(x, y, z, radius = 8, dmg = 220, by = null, source = null) {
    if (G.particles) G.particles.explosion(x, y, z, radius / 8);
    if (G.audio) G.audio.explosion(x, y, z);
    const P = G.player, dp = Math.hypot(P.x - x, P.z - z);
    if (G.cam) G.cam.shake(clamp(1.3 - dp / 45, 0, 1.2));
    const fall = (d) => clamp(1 - d / radius, 0, 1);
    for (const p of G.peds.list.slice()) { const d = Math.hypot(p.x - x, p.z - z); if (d < radius && !p.dead) { const f = fall(d); p.damage(dmg * f, by === 'player' ? P : by, 'explosion', (p.x - x) / (d || 1), (p.z - z) / (d || 1)); if (p.launch) p.launch((p.x - x) / (d || 1) * 9 * f, 6 * f, (p.z - z) / (d || 1) * 9 * f, 'explosion'); } }
    if (dp < radius && !P.inVehicle) { const f = fall(dp); P.damage(dmg * f * 0.6, by, 'explosion'); if (f > 0.25 && !P.dead) P.knockDown((P.x - x) / (dp || 1) * 8 * f, (P.z - z) / (dp || 1) * 8 * f, 0, by, 'explosion'); }
    for (const v of G.vehicles.list) {
      if (v === source) continue; const d = Math.hypot(v.x - x, v.z - z); if (d > radius + v.hl) continue;
      const f = fall(Math.max(0, d - v.hl * 0.5)); v.wake(); v.damage(dmg * 3.2 * f, by, false);
      const k = 9 * f / Math.sqrt(v.mass); v.vx += (v.x - x) / (d || 1) * k; v.vz += (v.z - z) / (d || 1) * k; v.angVel += rand(-1.5, 1.5) * f; if (f > 0.5 && v.onGround) { v.vy = 5 * f / Math.sqrt(v.mass); v.onGround = false; }
    }
    G.props.explodeNear(x, z, radius * 0.8);
    G.peds.alarm(x, z, 110, 'explosion', by);
    if (by === 'player' && G.police) G.police.crime('explosion', x, z);
  }
  _throw(P) {
    G.cam.dir(_dir);
    const g = { x: P.x + _dir.x * 0.5, y: P.y + 1.6, z: P.z + _dir.z * 0.5, vx: _dir.x * 17 + P.vx, vy: _dir.y * 17 + 6, vz: _dir.z * 17 + P.vz, t: 2.3, by: 'player' };
    this.grenades.push(g); P.ch.anim = 'punch'; P.ch.actionT = 0; this.meleeT = 0.35; this.meleeHit = true; P.yaw = Math.atan2(_dir.x, _dir.z);
    if (G.audio) G.audio.play('whoosh', 0.4);
  }
  throwGrenade(x, y, z, vx, vy, vz, by) { this.grenades.push({ x, y, z, vx, vy, vz, t: 2.3, by }); }
  _updateGrenades(dt) {
    for (let i = this.grenades.length - 1; i >= 0; i--) {
      const g = this.grenades[i]; g.t -= dt; g.vy -= 18 * dt;
      const nx = g.x + g.vx * dt, nz = g.z + g.vz * dt;
      if (G.col.pointBlocked(nx, nz, 0.1, g.y, g.y + 0.1)) { g.vx *= -0.35; g.vz *= -0.35; } else { g.x = nx; g.z = nz; }
      g.y += g.vy * dt; const gh = groundHeight(g.x, g.z) + 0.09;
      if (g.y < gh) { g.y = gh; g.vy = Math.abs(g.vy) * 0.35; g.vx *= 0.6; g.vz *= 0.6; if (g.vy > 1 && G.audio) G.audio.playAt('clink', g.x, g.y, g.z, 0.4); }
      const m = this.gmesh[i]; if (m) { m.visible = true; m.position.set(g.x, g.y, g.z); }
      if (g.t <= 0) { this.grenades.splice(i, 1); this.explosion(g.x, g.y + 0.3, g.z, WEAPONS.grenade.radius, WEAPONS.grenade.dmg, g.by); }
    }
    for (let i = this.grenades.length; i < this.gmesh.length; i++) this.gmesh[i].visible = false;
  }
}
void chance;
