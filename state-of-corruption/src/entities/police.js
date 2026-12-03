// PVPD: wanted level, witnesses, pursuit units that box in, PIT and search, arrests, roadblocks with spike strips,
// the air unit, patrols answering other people's crimes, and ambulances.
import * as THREE from 'three';
import { G } from '../g.js';
import { copLoadout } from './weapons.js';
import { clamp, rand, randInt, pick, chance, dist2, damp, dampAngle, TAU } from '../util.js';
import * as M from '../world/map.js';
import { Driver, inView } from './traffic.js';
import { BARKS } from './peds.js';

// stars: minimum wanted level the crime sets when reported; heat: added heat; witness: chance a bystander reports it
const CRIMES = {
  hitCar: { stars: 0, heat: 0.25, witness: 0, copOnly: true, label: 'Reckless driving' },
  hitPed: { stars: 1, heat: 0.8, witness: 0.55, label: 'Hit and run' },
  assault: { stars: 1, heat: 0.6, witness: 0.5, label: 'Assault' },
  brandish: { stars: 1, heat: 0.4, witness: 0.45, label: 'Brandishing a weapon' },
  theft: { stars: 1, heat: 0.5, witness: 0.3, label: 'Vehicle theft' },
  carjack: { stars: 1, heat: 0.9, witness: 0.75, label: 'Carjacking' },
  shooting: { stars: 1, heat: 0.35, witness: 0.6, label: 'Shots fired' },
  robbery: { stars: 2, heat: 2.2, witness: 1, label: 'Armed robbery' },
  murder: { stars: 2, heat: 1.6, witness: 0.85, label: 'Homicide' },
  gangKill: { stars: 1, heat: 0.5, witness: 0.25, label: 'Gang violence' },
  hitCop: { stars: 2, heat: 1.2, witness: 1, label: 'Assaulting an officer' },
  stealCop: { stars: 2, heat: 1.5, witness: 1, label: 'Stolen police vehicle' },
  shootCop: { stars: 3, heat: 1.2, witness: 1, label: 'Firing on officers' },
  killCop: { stars: 3, heat: 2.6, witness: 1, label: 'Officer down' },
  explosion: { stars: 3, heat: 2.5, witness: 1, label: 'Explosion' },
  trespass: { stars: 2, heat: 1.5, witness: 1, label: 'Restricted area' },
};
const HEAT_LEVEL = [0, 0.01, 3, 6.5, 11, 17];
const _d = { x: 0, z: 0 };

export class Police {
  constructor(scene) {
    this.level = 0; this.heat = 0; this.unseenT = 0; this.seen = false; this.lastSeen = { x: 0, z: 0 }; this.searchR = 0;
    this.units = []; this.foot = []; this.spawnT = 0; this.bustT = 0; this.lockLevel = null; this.disabled = false; this.blockT = 20; this.flash = 0;
    this.heli = null; this.heliT = 0; this.lastCrime = ''; this.crimeCool = {}; this.evadeMsgT = 0; this.maxLevel = 5; this.stat = { evaded: 0, busts: 0, maxStars: 0 };
    this.reportT = 0; this.lastVel = { x: 0, z: 0 }; this.unitN = 0; this.callCool = 0; this.tipCool = 0; this.medicCool = 0; this.strips = []; this.stripPool = [];
    this.tacT = 0; this.contactT = 0; this.lostAt = 0; this.searchBark = false; this.backup = 0; this.backupT = 0; this.downSeen = new Set(); this.wantT = 0;
    this._buildHeli(scene); this._buildStrips(scene);
  }
  get wanted() { return this.level; }
  setLevel(n, silent = false) {
    n = clamp(Math.round(n), 0, this.maxLevel); if (n === this.level) return;
    const up = n > this.level; this.level = n; this.heat = Math.max(this.heat, HEAT_LEVEL[n]);
    if (n === 0) { this.heat = 0; }
    if (up) { this.reportT = Math.max(this.reportT, 6); this.unseenT = 0; this.seen = true; this.lastSeen.x = G.player.x; this.lastSeen.z = G.player.z; this.flash = 1; this.stat.maxStars = Math.max(this.stat.maxStars, n); if (!silent && G.audio) G.audio.play('wanted', 0.6); if (n >= 2 && !silent) this._radio(n >= 3 ? 'copShoot' : 'copChase'); }
    if (n > 0 && this.wantT === 0) this.wantT = G.time; if (n === 0) this.wantT = 0;
    if (G.hud) G.hud.wantedChanged(n, up);
    if (G.missions) G.missions.emit('wanted', n);
  }
  clear(evaded = false) {
    if (this.level > 0 && evaded) { this.stat.evaded++; if (G.hud) G.hud.toast('HEAT LOST', 'The PVPD has lost your trail.', '#6fd08c'); if (G.economy) G.economy.addRep(this.level * 3); if (G.audio) G.audio.play('evade', 0.6); }
    this.level = 0; this.heat = 0; this.unseenT = 0; this.bustT = 0; this.wantT = 0; this.backup = 0; this.searchBark = false;
    if (G.hud) G.hud.wantedChanged(0, false);
    for (const u of this.units) if (!u.kind) this._standDown(u);
    for (const p of G.peds.list) if (p.role === 'cop' && !p.dead && (p.state === 'attack' || p.state === 'arrest') && p.target === G.player) { p.target = null; p._dropCover(); p.cs = null; p.setState(p.vehicle ? 'stand' : p.leader ? 'group' : 'walk'); p.showWeapon(false); p.block = null; }
    if (G.missions) G.missions.emit('wanted', 0);
  }
  _standDown(u) { u.standDown = true; if (u.drv) { u.drv.mode = 'cruise'; u.drv.tactic = null; u.drv.cap = null; u.drv.target = null; u.drv.follow = null; u.drv.matchV = null; u.v.siren = false; u.drv.maxSpeed = null; if (!u.drv.rejoin()) { const n = M.nearestNode(u.v.x, u.v.z); let dir = 0; for (let d = 0; d < 4; d++) if (n.links[d]) { dir = d; break; } u.drv.startOn(n, dir, 0); } u.v.persist = false; } } // back on patrol, the way the car is facing
  // What an officer can see: a cone ahead (longer from a car, wider on foot), everything close by, and a clear line.
  // Darkness shortens the cone unless the suspect's car has its lights on. A loud crime is heard and looked at.
  eyes(p, x, y, z, loud = false) {
    const v = p.vehicle, ox = v ? v.x : p.x, oz = v ? v.z : p.z, oy = v ? v.y + 1.3 : p.y + 1.6, dx = x - ox, dz = z - oz, d = Math.hypot(dx, dz);
    const P = G.player, night = G.sky ? G.sky.lampsOn : 0, lit = P.inVehicle && P.vehicle && (P.vehicle.lights || P.vehicle.siren);
    const range = (v ? 92 : 72) * (night > 0.5 && !lit ? 0.68 : 1), near = loud ? range : (v ? 18 : 13) + (P.inVehicle && P.vehicle && P.vehicle.speed > 16 ? 14 : 0);
    if (d > range) return false;
    if (d > near) { const yaw = v ? v.yaw : p.yaw, c = (dx * Math.sin(yaw) + dz * Math.cos(yaw)) / (d || 1); if (c < (v ? 0.57 : 0.42)) return false; }
    return d < 4 || G.col.lineOfSight(ox, oy, oz, x, y, z);
  }
  // the cone for the radar: { x, z, yaw, half, range }
  coneOf(p, out = {}) { const v = p.vehicle, night = G.sky ? G.sky.lampsOn : 0, P = G.player, lit = P.inVehicle && P.vehicle && P.vehicle.lights; out.x = v ? v.x : p.x; out.z = v ? v.z : p.z; out.yaw = v ? v.yaw : p.yaw; out.half = v ? 0.96 : 1.13; out.range = (v ? 92 : 72) * (night > 0.5 && !lit ? 0.68 : 1); return out; }
  // Does any officer see this spot?
  copSees(x, z, range = 70, loud = false) {
    for (const p of G.peds.list) { if (p.role !== 'cop' || p.dead) continue; const d = dist2(p.x, p.z, x, z); if (d < range && this.eyes(p, x, 1.4, z, loud)) return p; }
    if (this.heli && this.heli.active && !this.heli.down && dist2(this.heli.sx, this.heli.sz, x, z) < 24) return this.heli;
    return null;
  }
  // a line over the radio from an officer near the action (subtitled, voiced when close)
  _radio(cat) { const P = G.player; let best = null, bd = 1e9; for (const p of G.peds.list) { if (p.role !== 'cop' || p.dead) continue; const d = dist2(p.x, p.z, P.x, P.z); if (d < bd) { bd = d; best = p; } } if (best && bd < 120 && best.say) best.say(cat, true); }
  crime(type, x, z) {
    if (this.disabled || G.player.dead) return;
    const c = CRIMES[type]; if (!c) return;
    if (this.lockLevel !== null) return;
    const now = G.time; if (this.crimeCool[type] && now - this.crimeCool[type] < (type === 'shooting' ? 0.6 : 0.25)) return; this.crimeCool[type] = now;
    const cop = this.copSees(x, z, 70, c.heat >= 1 || type === 'shooting' || type === 'explosion' || type === 'shootCop');
    let reported = !!cop;
    if (!reported && !c.copOnly) {
      // any bystander nearby?
      let wit = 0; for (const p of G.peds.list) { if (p.dead || p.role !== 'civ' || p.hostile) continue; if (dist2(p.x, p.z, x, z) < 34) wit++; }
      if (this.level > 0) reported = true; else if (wit > 0 && Math.random() < c.witness * Math.min(1, 0.5 + wit * 0.2)) reported = true;
    }
    if (!reported) return;
    this.heat += c.heat * (this.level >= 3 ? 0.7 : 1); this.lastCrime = c.label;
    let lvl = Math.max(this.level, c.stars);
    while (lvl < this.maxLevel && this.heat >= HEAT_LEVEL[lvl + 1]) lvl++;
    if (lvl > this.level) this.setLevel(lvl);
    if (this.level > 0) { this.seen = true; this.unseenT = Math.min(this.unseenT, 2); this.lastSeen.x = x; this.lastSeen.z = z; this.reportT = cop ? 3 : 8; } // whoever phoned it in is still watching
    // officers who saw it react immediately
    if (cop && cop.role === 'cop' && this.level > 0) this._engage(cop);
  }
  // an armed criminal who is not the player: officers nearby open up, and a patrol car answers the call
  noteCriminal(ped) {
    let near = false;
    for (const p of G.peds.list) { if (p.role !== 'cop' || p.dead || p.vehicle) continue; if (dist2(p.x, p.z, ped.x, ped.z) < 60) { near = true; if (p.state !== 'attack' && !(p.state === 'arrest' && this.level > 0)) { p.attack(ped); p.say('copGang'); } } }
    if (!near && ped.faction !== 'ally') this._callOut(ped);
  }
  _engage(cop) {
    if (cop.dead) return; const P = G.player;
    if (cop.vehicle && cop.vehicle.driver === cop) return; // handled by unit logic
    if (this.level >= 2 || (P.aiming && this.level >= 1 && G.combat.current().ranged)) { if (cop.state !== 'attack' || cop.target !== P) { cop.attack(P); cop.say(this.level >= 2 ? 'copShoot' : 'cop'); } }
    else if (cop.state !== 'arrest') { cop.target = P; cop.arr = 'approach'; cop.arrT = 0; cop._dropCover(); cop.setState('arrest'); cop.showWeapon(true); cop.say('cop'); }
  }
  arresting(cop, dt) {
    const P = G.player; if (this.level > 2 || P.dead || P.inVehicle) return;
    if (P.state === 'ragdoll') return; // a tackled suspect gets the chance to get up and run
    if (P.speed < 2.2) { this.bustT += dt; if (this.bustT > 1.1) { this.stat.busts++; P.bust(); this.bustT = 0; } }
    else this.bustT = Math.max(0, this.bustT - dt * 0.5);
  }
  tryDragOut(cop, v) {
    const P = G.player; if (!v.isPlayer || P.dead) return;
    this.bustT += G.dt * 1.4;
    if (this.bustT > 1.3) { this.bustT = 0; P.leaveVehicle(true); if (this.level <= 2) { this.stat.busts++; P.bust(); } else { P.ch.anim = 'stagger'; P.ch.actionT = 0; } }
  }
  // where an officer on foot should look while the suspect is out of sight: a ring that widens around the last sighting
  searchPoint(cop, out) {
    const a = cop.id * 2.399 + this.unseenT * 0.06, r = Math.min(this.searchR * 0.55, 6 + this.unseenT * 1.3);
    out.x = this.lastSeen.x + Math.cos(a) * r; out.z = this.lastSeen.z + Math.sin(a) * r; return out;
  }
  // a citizen phoned something in
  tip(x, z) {
    if (this.disabled || G.player.dead) return;
    if (this.level > 0) { if (!this.seen && dist2(x, z, G.player.x, G.player.z) < 60) { this.lastSeen.x = G.player.x; this.lastSeen.z = G.player.z; this.unseenT = Math.max(0, this.unseenT - 8); } return; }
    if (this.tipCool > 0 || (G.missions && G.missions.active) || G.player.interior) return;
    const n = this._pickNode(x, z, 100, 260); if (!n) return;
    this.tipCool = 45;
    const u = this._makeUnit('cruiser', 2, n, Math.atan2(x - n.x, z - n.z), 'tip'); u.tx = x; u.tz = z; u.v.siren = false;
    u.drv.mode = 'route'; if (!u.drv.driveTo(x, z, 19)) { this._finish(u); }
    this.units.push(u);
  }

  // an alarm or a call from a known address: after `delay` seconds the wanted level rises, the search starts at (x,z)
  // and a cruiser pulls up at o.park {x,z,yaw} with its crew out (shops.js)
  respondTo(x, z, delay = 0, stars = 2, o = {}) { (this.pending || (this.pending = [])).push({ x, z, t: delay, stars, o }); }
  _respond(p) {
    if (this.disabled || G.player.dead) return;
    if (this.level < p.stars) this.setLevel(p.stars);
    if (!this.seen || this.reportT > 0) { this.lastSeen.x = p.x; this.lastSeen.z = p.z; this.seen = false; this.unseenT = 0; this.reportT = 0; }
    const k = p.o.park, inside = G.player.interior && !G.player.interior.shop; // story interiors keep the street empty
    if (k && !inside) {
      const v = G.vehicles.spawn('cruiser', k.x, k.z, k.yaw, { owner: 'police', persist: true, siren: true, lights: true, parked: true }); const cops = [];
      const ux = p.x - k.x, uz = p.z - k.z, ul = Math.hypot(ux, uz) || 1, fx = Math.sin(k.yaw), fz = Math.cos(k.yaw);
      for (const s of [-1, 1]) { const c = G.peds.spawn({ x: k.x + ux / ul * 1.9 + fx * 1.3 * s, z: k.z + uz / ul * 1.9 + fz * 1.3 * s, kind: 'cop', role: 'cop', faction: 'police', weapon: s > 0 ? 'shotgun' : 'pistol', health: 110, accuracy: 0.42, persist: true, noFlee: true, state: 'stand' }); c.yaw = Math.atan2(p.x - c.x, p.z - c.z); c.showWeapon(true); c.coverBias = v; cops.push(c); }
      this.units.push({ v, drv: null, cops, state: 'block', t: 0, type: 'cruiser', kind: null, idx: this.unitN++, scene: true });
      setTimeout(() => { if (!v.removed) v.siren = false; }, 20000);
    }
    if (p.o.onArrive) p.o.onArrive();
  }

  // ---------------------------------------------------------------- units
  // a road node near (tx,tz) that the player cannot see being used as a spawn point
  _pickNode(tx, tz, minP = 110, maxP = 290, spread = 3) {
    const P = G.player;
    const i0 = Math.round(tx / M.PITCH), j0 = Math.round(tz / M.PITCH);
    for (let t = 0; t < 10; t++) {
      const n = M.getNode(i0 + randInt(-spread, spread), j0 + randInt(-spread, spread)); if (!n) continue;
      const d = dist2(n.x, n.z, P.x, P.z); if (d < minP || d > maxP) continue;
      if (inView(n.x, M.groundHeight(n.x, n.z), n.z, 330)) continue; // never appear in front of the player
      if (!G.vehicles.isClear(n.x, n.z, 9)) continue;
      return n;
    }
    return null;
  }
  _makeUnit(type, crew, n, yaw, kind = null) {
    const v = G.vehicles.spawn(type, n.x, n.z, yaw, { owner: 'police', persist: true, siren: true, lights: true });
    const heavy = type !== 'cruiser', pk = heavy ? 'swat' : 'cop', cops = [];
    for (let k = 0; k < crew; k++) {
      const c = G.peds.spawn({ x: n.x, z: n.z, kind: pk, role: 'cop', faction: 'police', weapon: copLoadout(this.level, heavy ? (type === 'warden' ? 'fed' : 'swat') : 'patrol'), health: heavy ? 170 : 110, armor: heavy ? 60 : 0, accuracy: heavy ? 0.55 : 0.42, persist: true, noFlee: true, state: 'stand', aggression: 1, courage: 1 });
      c.enterVehicle(v, k); c.coverBias = v; cops.push(c);
    }
    const drv = new Driver(v, 'pursuit'); G.traffic.drivers.push(drv); drv.noRam = true;
    return { v, drv, cops, state: 'pursue', t: 0, type, deployT: 0, kind, idx: this.unitN++ };
  }
  _spawnCar(type = 'cruiser', crew = 2) {
    // units come in from where the suspect is heading (and from the sides), not from behind a car they are tracking
    const P = G.player, pv = P.inVehicle ? P.vehicle : null, lead = this.seen && pv ? clamp(pv.speed * 0.45, 0, 9) : 0;
    const tx = this.lastSeen.x + (pv ? pv.vx * lead : 0), tz = this.lastSeen.z + (pv ? pv.vz * lead : 0);
    const n = this._pickNode(tx, tz, 110, 290, lead ? 2 : 3) || this._pickNode(this.lastSeen.x, this.lastSeen.z, 120, 320, 3); if (!n) return null;
    const u = this._makeUnit(type, crew, n, Math.atan2(this.lastSeen.x - n.x, this.lastSeen.z - n.z));
    u.drv.pursue(G.player); u.drv.tactic = 'tail';
    this.units.push(u); this.tacT = 0; return u;
  }
  // who does what: the closest car tails or goes for the PIT, the next boxes in or cuts across ahead, rams at four stars
  _assignTactics() {
    const P = G.player, pv = P.inVehicle ? P.vehicle : null, L = this.level, list = [];
    if (!(this.seen || this.unseenT < 2.5)) return; // nobody knows where the suspect is: tactics wait for a sighting
    for (const u of this.units) if (!u.kind && u.drv && u.state === 'pursue' && !u.standDown && !u.v.dead && !u.searching) list.push(u);
    list.sort((a, b) => dist2(a.v.x, a.v.z, P.x, P.z) - dist2(b.v.x, b.v.z, P.x, P.z));
    const chaseT = this.contactT; // how long they have had a car on the suspect
    list.forEach((u, k) => {
      let t = 'tail';
      if (pv) {
        if (L >= 4) t = ['ram', 'pit', 'block', 'box', 'tail'][k % 5];
        else if (L === 3) t = ['pit', 'box', 'block', 'tail'][k % 4];
        else if (L === 2) t = chaseT > 6 ? ['pit', 'tail', 'box'][k % 3] : 'tail';
        else t = chaseT > 20 && k === 0 ? 'pit' : 'tail';
        if (u.failT > G.time && t !== 'tail' && t !== 'block') t = 'tail'; // just tried and missed: drop back and let another car try
      }
      if (t === 'block' && !u.block) { if (!this._intercept(u)) t = 'tail'; }
      if (t !== 'block' && u.block) { u.block = null; u.drv.haltT = 0; u.drv.pursue(P); }
      u.drv.tactic = t === 'block' ? 'ram' : t; u.drv.slot = k; // the slot spaces out cars that tail
    });
  }
  // cut across ahead of a fleeing car: a junction on its way, reached before it gets there
  _intercept(u) {
    const P = G.player, pv = P.vehicle; if (!pv || pv.speed < 9) return false;
    const fx = Math.sin(pv.yaw), fz = Math.cos(pv.yaw);
    for (const ahead of [160, 120, 210]) {
      const n = M.nearestNode(pv.x + fx * ahead, pv.z + fz * ahead); if (!n || !n.isX) continue;
      const tThem = dist2(n.x, n.z, pv.x, pv.z) / Math.max(8, pv.speed), tUs = dist2(n.x, n.z, u.v.x, u.v.z) / Math.max(10, u.v.s.top * 0.55);
      if ((n.x - pv.x) * fx + (n.z - pv.z) * fz < 60 || tUs > tThem * 0.85) continue;
      const proxy = { x: n.x, z: n.z, y: M.groundHeight(n.x, n.z), vx: 0, vz: 0, speed: 0 };
      u.block = { n, t: 0, proxy }; u.drv.pursue(proxy); return true;
    }
    return false;
  }
  // everybody out, on the side of the car away from the suspect
  _deploy(u, target = G.player) {
    if (u.state === 'deployed') return; u.state = 'deployed'; u.drv.halt(9999); u.v.throttle = 0; u.v.brakeIn = 1;
    const v = u.v, side = ((target.x - v.x) * Math.cos(v.yaw) - (target.z - v.z) * Math.sin(v.yaw)) > 0 ? -1 : 1;
    let k = 0;
    for (const c of u.cops) {
      if (c.dead || !c.vehicle) continue;
      c.leaveVehicle(side); c.x += Math.sin(v.yaw) * (k - 0.5) * 1.5; c.z += Math.cos(v.yaw) * (k - 0.5) * 1.5; k++;
      c.persist = true; c.coverBias = v;
      if (target === G.player) this._engage(c); else { c.attack(target); if (k === 1) c.say('copGang', true); }
    }
  }
  // crew back into the car. Returns true once it is ready to drive off (everyone aboard, or the stragglers have had long enough)
  _mount(u, chase = true) {
    const v = u.v; let inN = 0, outN = 0;
    if (!u.mountAt) u.mountAt = G.time;
    for (const c of u.cops) {
      if (c.dead || c.removed) continue;
      if (!c.vehicle) {
        if (dist2(c.x, c.z, v.x, v.z) < 9) { c.enterVehicle(v, u.cops.indexOf(c)); c.showWeapon(false); c.target = null; c._dropCover(); c.cs = null; c.setState('stand'); }
        else if (c.state !== 'goto') { c.target = null; c._dropCover(); c.cs = null; c.showWeapon(false); c.goTo(v.x + rand(-2, 2), v.z + rand(-2, 2), true, null, 2.5); }
      }
      if (c.vehicle === v) inN++; else outN++;
    }
    const drv = u.cops.find((c) => !c.dead && c.vehicle === v);
    if (drv && !v.driver) { drv.seat = 0; v.driver = drv; }
    const ready = inN > 0 && (outN === 0 || G.time - u.mountAt > 7) && v.driver && v.driver !== 'player' && !v.driver.dead;
    if (!ready) return false;
    u.mountAt = 0;
    // anyone who did not make it carries on as a beat officer
    for (const c of u.cops) if (!c.dead && !c.removed && c.vehicle !== v) { c.persist = false; c.beat = true; c.block = null; c.setState('walk'); }
    u.cops = u.cops.filter((c) => c.dead || c.removed || c.vehicle === v);
    if (chase) { u.state = 'pursue'; u.searching = false; u.drv.haltT = 0; u.drv.pursue(G.player); }
    return true;
  }
  // cars across the road ahead of a fleeing driver, with a spike strip in front at four stars
  _roadblock() {
    const P = G.player; if (!P.inVehicle || P.vehicle.speed < 12) return false;
    const v = P.vehicle, fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
    let n = null;
    for (const ahead of [200, 170, 240]) { const q = M.nearestNode(v.x + fx * ahead, v.z + fz * ahead); if (!q || !q.isX) continue; const d = dist2(q.x, q.z, P.x, P.z); if (d < 130 || d > 270 || (q.x - v.x) * fx + (q.z - v.z) * fz < 110) continue; if (inView(q.x, M.groundHeight(q.x, q.z), q.z, 330, 0.3)) continue; n = q; break; }
    if (!n) return false;
    // block the approach the player is likely to use
    const horiz = Math.abs(fx) > Math.abs(fz), hw = horiz ? n.hwH : n.hwV; let cls = 0; for (const l of n.links) if (l) cls = Math.max(cls, l.cls);
    const sx = n.x - (horiz ? Math.sign(fx) * (n.hwV + 7) : 0), sz = n.z - (horiz ? 0 : Math.sign(fz) * (n.hwH + 7));
    const cars = cls >= 3 ? 3 : 2; let made = 0;
    for (let k = 0; k < cars; k++) {
      const off = (k - (cars - 1) / 2) * (hw * 2 / cars) * 0.95;
      const x = sx + (horiz ? 0 : off), z = sz + (horiz ? off : 0);
      if (!G.vehicles.isClear(x, z, 4)) continue;
      const cv = G.vehicles.spawn('cruiser', x, z, (horiz ? 0 : Math.PI / 2) + rand(-0.25, 0.25), { owner: 'police', persist: true, siren: true, lights: true, parked: true });
      // the officer waits on the far side of the car, using it as cover
      const c = G.peds.spawn({ x: x + (horiz ? Math.sign(fx) * 2.2 : rand(-1, 1)), z: z + (horiz ? rand(-1, 1) : Math.sign(fz) * 2.2), kind: 'cop', role: 'cop', faction: 'police', weapon: copLoadout(this.level, 'block'), health: 110, accuracy: 0.45, persist: true, noFlee: true, state: 'stand' });
      c.holdPost = true; c.coverBias = cv; c.attack(P);
      this.units.push({ v: cv, drv: null, cops: [c], state: 'block', t: 0, type: 'cruiser', kind: null, idx: this.unitN++ }); made++;
    }
    if (!made) return false;
    if (this.level >= 4 || chance(0.35)) this._layStrip(sx - (horiz ? Math.sign(fx) * 16 : 0), sz - (horiz ? 0 : Math.sign(fz) * 16), horiz, hw);
    if (G.hud) G.hud.help('Roadblock ahead!', 3);
    return true;
  }
  // ---------------------------------------------------------------- spike strips
  _buildStrips(scene) {
    const mat = new THREE.MeshLambertMaterial({ color: 0x1a1c20 }), teeth = new THREE.MeshLambertMaterial({ color: 0xc8ccd4 });
    for (let i = 0; i < 3; i++) {
      const g = new THREE.Group(), base = new THREE.Mesh(new THREE.BoxGeometry(1, 0.04, 0.34), mat); g.add(base);
      for (let k = -9; k <= 9; k++) { const t = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.09, 4), teeth); t.position.set(k / 19, 0.06, (k & 1) * 0.12 - 0.06); t.scale.x = 1 / 12; g.add(t); }
      g.visible = false; scene.add(g); this.stripPool.push(g);
    }
  }
  _layStrip(x, z, horiz, hw) {
    const g = this.stripPool.find((m) => !m.visible); if (!g) return;
    const s = { x, z, horiz, hw: hw - 0.6, t: 75, g };
    g.visible = true; g.position.set(x, M.groundHeight(x, z) + 0.03, z); g.rotation.y = horiz ? Math.PI / 2 : 0; g.scale.set(s.hw * 2, 1, 1);
    this.strips.push(s);
  }
  _updateStrips(dt) {
    const P = G.player, v = P.inVehicle ? P.vehicle : null;
    for (let i = this.strips.length - 1; i >= 0; i--) {
      const s = this.strips[i]; s.t -= dt;
      if (v && !v.tireBurst && v.onGround && v.s.kind !== 'bike') {
        const along = s.horiz ? v.x - s.x : v.z - s.z, across = s.horiz ? v.z - s.z : v.x - s.x;
        if (Math.abs(along) < v.hl && Math.abs(across) < s.hw + v.hw && v.tune && v.tune.bulletproofTyres) { // TUNE: bulletproof tyres roll over the spikes
          if (!s.proofT) { s.proofT = 1; if (G.hud) G.hud.help('Spike strip! Your <b>bulletproof tyres</b> shrug it off.', 3); if (G.audio) G.audio.playAt('bump', v.x, v.y + 0.3, v.z, 0.5); }
        } else if (Math.abs(along) < v.hl && Math.abs(across) < s.hw + v.hw) {
          v.tireBurst = 1; v.burstH = v.health; v.damage(40);
          if (G.audio) G.audio.playAt('crash', v.x, v.y + 0.3, v.z, 0.6); if (G.particles) G.particles.burst('spark', v.x, v.y + 0.2, v.z, 14, 5);
          if (G.hud) G.hud.help('Spike strip! Your tyres are gone.', 4); if (G.cam) G.cam.shake(0.4);
        }
      }
      if (s.t <= 0 || dist2(s.x, s.z, P.x, P.z) > 320) { s.g.visible = false; this.strips.splice(i, 1); }
    }
    // a car on its rims: slow, loud and hard to keep straight (a repair fixes it)
    if (v && v.tireBurst) {
      if (v.health > (v.burstH || 0) + 60) { v.tireBurst = 0; return; }
      const sp = v.speed, k = clamp(sp / 16, 0, 1);
      const drag = 1 - (0.25 + k * 0.5) * dt; v.vx *= drag; v.vz *= drag;
      v.angVel += Math.sin(G.time * 6.5) * 1.1 * k * dt;
      if (G.particles && sp > 6 && chance(dt * 14)) G.particles.burst('spark', v.x - Math.sin(v.yaw) * v.hl * 0.6, v.y + 0.12, v.z - Math.cos(v.yaw) * v.hl * 0.6, 2, 3);
    }
  }

  // ---------------------------------------------------------------- patrols answering calls, and ambulances
  _serviceBusy(kind) { for (const u of this.units) if (u.kind === kind) return true; return false; }
  _callOut(ped) {
    if (this.callCool > 0 || this.disabled || this.level > 0 || (G.missions && G.missions.active) || this._serviceBusy('call')) return;
    const n = this._pickNode(ped.x, ped.z, 90, 250); if (!n) return;
    this.callCool = 25;
    const u = this._makeUnit('cruiser', 2, n, Math.atan2(ped.x - n.x, ped.z - n.z), 'call'); u.target = ped; u.drv.pursue(ped); u.drv.tactic = null;
    this.units.push(u);
  }
  medicCall(body) {
    if (this.medicCool > 0 || this.disabled || body.persist || (G.missions && G.missions.active) || this._serviceBusy('medic')) return false;
    const n = this._pickNode(body.x, body.z, 95, 250); if (!n) return false;
    this.medicCool = 40;
    const v = G.vehicles.spawn('medic', n.x, n.z, Math.atan2(body.x - n.x, body.z - n.z), { owner: 'medic', persist: true, siren: true, lights: true });
    const drvPed = G.traffic.addDriverPed(v, 'medic', { role: 'medic', persist: true, noFlee: true });
    const drv = new Driver(v, 'route'); G.traffic.drivers.push(drv); drv.ignoreTraffic = false;
    const u = { v, drv, cops: [drvPed], state: 'enroute', t: 0, type: 'medic', kind: 'medic', body, crew: [], idx: this.unitN++ };
    if (!drv.driveTo(body.x, body.z, 21)) { u.state = 'leave'; }
    else { // stop at the kerb rather than driving up onto the sidewalk after the casualty
      const w = drv.wps, last = w[w.length - 1], prev = w.length > 1 ? w[w.length - 2] : v;
      if (!M.isRoad(last.x, last.z)) { const dx = prev.x - last.x, dz = prev.z - last.z, l = Math.hypot(dx, dz) || 1; for (let k = 1; k < 30; k++) { const x = last.x + dx / l * k, z = last.z + dz / l * k; if (M.isRoad(x, z)) { last.x = x + dx / l * 2.5; last.z = z + dz / l * 2.5; break; } } }
    }
    this.units.push(u); return true;
  }
  // wrap up a service call: crew back in, drive off as ordinary traffic
  _finish(u) { u.state = 'leave'; u.t = 0; }
  _updateService(u, dt) {
    const v = u.v;
    if (u.kind === 'medic') {
      const b = u.body;
      if (u.state === 'enroute') {
        v.siren = true;
        const gone = !b || b.removed;
        if (gone || u.t > 70) { this._finish(u); return; }
        const lw = u.drv.wps[u.drv.wps.length - 1]; u.stillT = v.speed < 0.6 ? (u.stillT || 0) + dt : 0;
        if (!lw || dist2(v.x, v.z, lw.x, lw.z) < 7 || dist2(v.x, v.z, b.x, b.z) < 9 || (u.stillT > 6 && dist2(v.x, v.z, b.x, b.z) < 70)) { // park up, two medics to the casualty
          u.state = 'treat'; u.t = 0; u.drv.halt(9999); v.siren = false;
          for (const s of [1, -1]) { v.doorPos(s, _d); const m = G.peds.spawn({ x: _d.x, z: _d.z, kind: 'medic', role: 'medic', faction: 'civ', persist: true, noFlee: true, state: 'stand' }); u.crew.push(m); m.goTo(b.x + s * 0.75, b.z + 0.2, true, (p) => { p.stand('kneel', Math.atan2(b.x - p.x, b.z - p.z)); }, 0.9); }
          u.crew[0].say('medic', true);
        }
      } else if (u.state === 'treat') {
        if (u.t > 16 || (u.t > 5 && u.crew.every((m) => m.dead || m.state === 'stand'))) { u.treatT = (u.treatT || 0) + dt; }
        if ((u.treatT || 0) > 6 || u.t > 30) {
          if (b && !b.removed && !b.persist) G.peds.remove(b);
          for (const m of u.crew) { if (m.dead || m.removed) continue; v.doorPos(1, _d); m.goTo(_d.x, _d.z, true, (p) => G.peds.remove(p), 1.4); }
          this._finish(u);
        }
      }
    } else if (u.kind === 'call') {
      let t = u.target;
      if (u.state !== 'leave' && (!t || t.dead || t.removed)) { // anyone else there still shooting?
        t = null; for (const p of G.peds.list) { if (p.dead || p.vehicle || !p.criminal || p.role === 'cop' || p.faction === 'ally' || p.faction === 'police' || p.state !== 'attack') continue; if (dist2(p.x, p.z, v.x, v.z) < 70) { t = p; break; } }
        u.target = t; if (!t) { this._finish(u); return; }
        if (u.state === 'pursue') u.drv.pursue(t); else for (const c of u.cops) if (!c.dead && !c.vehicle) c.attack(t);
      }
      if (u.state === 'pursue') { v.siren = true; if (u.t > 60) { this._finish(u); return; } if (dist2(v.x, v.z, t.x, t.z) < 26 && v.speed < 9) this._deploy(u, t); }
      else if (u.state === 'deployed') { for (const c of u.cops) if (!c.dead && !c.vehicle && c.state !== 'attack') c.attack(t); if (u.t > 120) this._finish(u); }
    } else if (u.kind === 'tip') {
      if (u.state === 'pursue') { // rolling up quietly to have a look
        if (u.t > 70) { this._finish(u); return; }
        u.stillT = v.speed < 0.6 ? (u.stillT || 0) + dt : 0;
        if (dist2(v.x, v.z, u.tx, u.tz) < 18 || u.drv.wps.length === 0 || (u.stillT > 5 && u.t > 6)) {
          u.state = 'deployed'; u.t = 0; u.drv.halt(9999); let k = 0;
          for (const c of u.cops) { if (c.dead || !c.vehicle) continue; c.leaveVehicle(k % 2 === 0 ? 1 : -1); const a = rand(0, TAU); c.goTo(u.tx + Math.cos(a) * 4, u.tz + Math.sin(a) * 4, false, (p) => p.stand('idle'), 1.5); k++; }
        }
      } else if (u.state === 'deployed') { if (u.t > 22 || this.level > 0) { if (this.level > 0) { u.kind = null; u.state = 'deployed'; for (const c of u.cops) if (!c.dead && !c.vehicle) this._engage(c); return; } this._finish(u); } }
    }
    if (u.state === 'leave') {
      const crewBack = !u.crew || u.crew.every((m) => m.dead || m.removed);
      const copsIn = u.kind === 'medic' ? true : this._mount(u, false);
      if ((crewBack && copsIn && u.t > 0.5) || u.t > 25) {
        for (const m of u.crew || []) if (!m.removed) G.peds.remove(m);
        for (const c of u.cops) { c.persist = false; if (!c.vehicle && !c.dead) { c.target = null; c.block = null; c.setState('walk'); } }
        u.drv.haltT = 0; this._standDown(u); u.gone = true;
      }
    }
  }

  // ---------------------------------------------------------------- helicopter
  _buildHeli(scene) {
    const g = new THREE.Group(), dark = new THREE.MeshLambertMaterial({ color: 0x14181e }), white = new THREE.MeshLambertMaterial({ color: 0xe8e8ec });
    const body = new THREE.Mesh(new THREE.SphereGeometry(1.5, 10, 8), dark); body.scale.set(1, 0.95, 1.9); g.add(body);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.4, 5), dark); tail.position.set(0, 0.3, -4.4); g.add(tail);
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.4, 0.8), white); fin.position.set(0, 0.9, -6.6); g.add(fin);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(3.1, 0.3, 2.2), white); stripe.position.set(0, -0.2, -0.4); g.add(stripe);
    for (const s of [-1, 1]) { const sk = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 4), dark); sk.position.set(s * 1.2, -1.7, 0.2); g.add(sk); }
    const rotor = new THREE.Mesh(new THREE.BoxGeometry(11, 0.06, 0.4), new THREE.MeshBasicMaterial({ color: 0x0a0a0c, transparent: true, opacity: 0.7 })); rotor.position.y = 1.6; g.add(rotor);
    const r2 = rotor.clone(); r2.rotation.y = Math.PI / 2; rotor.add(r2);
    const cone = new THREE.Mesh(new THREE.ConeGeometry(7, 46, 14, 1, true), new THREE.MeshBasicMaterial({ color: 0xdfeaff, transparent: true, opacity: 0.07, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
    cone.geometry.translate(0, -23, 0); g.add(cone);
    g.visible = false; scene.add(g);
    const spot = new THREE.SpotLight(0xdfeaff, 0, 120, 0.2, 0.5, 1.2); scene.add(spot); scene.add(spot.target);
    this.heli = { g, rotor, cone, spot, active: false, x: 0, y: 60, z: 0, yaw: 0, health: 700, fireT: 2, ang: 0, down: false, vy: 0, cool: 0, faction: 'police', role: 'heli', sx: 0, sz: 0, sees: false, barkT: 6 };
  }
  _updateHeli(dt) {
    const H = this.heli, P = G.player;
    if (H.cool > 0) H.cool -= dt;
    const want = this.level >= 3 && !P.interior && !this.disabled && H.cool <= 0;
    if (want && !H.active && !H.down) { H.active = true; H.health = 700; const a = rand(0, TAU); H.x = P.x + Math.cos(a) * 260; H.z = P.z + Math.sin(a) * 260; H.y = 85; H.sx = this.lastSeen.x; H.sz = this.lastSeen.z; H.g.visible = true; if (G.hud) G.hud.help('Air unit inbound.', 3); }
    if (!H.active) { H.spot.intensity = 0; H.sees = false; return; }
    if (H.down) {
      H.sees = false;
      H.vy -= 14 * dt; H.y += H.vy * dt; H.yaw += dt * 6; H.x += H.dvx * dt; H.z += H.dvz * dt;
      if (G.particles && chance(dt * 30)) G.particles.spawn('smokeDark', H.x, H.y, H.z, 0, 1, 0, 1.5);
      if (H.y <= M.groundHeight(H.x, H.z) + 1.5) { H.down = false; H.active = false; H.g.visible = false; H.cool = 70; G.combat.explosion(H.x, H.y, H.z, 11, 300, 'heli'); }
    } else {
      const away = !want;
      H.ang += dt * 0.32;
      const tx = away ? H.x + (H.x - P.x) * 0.5 : this.lastSeen.x + Math.cos(H.ang) * 34, tz = away ? H.z + (H.z - P.z) * 0.5 : this.lastSeen.z + Math.sin(H.ang) * 34;
      const k = 1 - Math.exp(-dt * 0.9); H.x += (tx - H.x) * k; H.z += (tz - H.z) * k;
      const gy = Math.max(M.groundHeight(H.x, H.z), 0) + 46; H.y = damp(H.y, away ? 120 : gy, 0.8, dt);
      // the searchlight: locked on while they have you, sweeping an opening spiral around the last sighting when they do not
      let lx, lz;
      if (this.seen || this.unseenT < 1) { lx = P.x; lz = P.z; }
      else { const a = this.unseenT * 0.85, r = Math.min(this.searchR * 0.8, 6 + this.unseenT * 2.4); lx = this.lastSeen.x + Math.cos(a) * r; lz = this.lastSeen.z + Math.sin(a) * r; }
      const ks = 1 - Math.exp(-dt * 3.2); H.sx += (lx - H.sx) * ks; H.sz += (lz - H.sz) * ks;
      H.yaw = dampAngle(H.yaw, Math.atan2(H.sx - H.x, H.sz - H.z), 2, dt);
      // can the crew see the suspect? only in the beam, or while tracking with a clear view down
      const dh = Math.hypot(P.x - H.x, P.z - H.z), inBeam = Math.hypot(P.x - H.sx, P.z - H.sz) < 15;
      H.sees = !away && !P.interior && dh < 130 && (inBeam || (this.seen && this.unseenT < 0.6 && dh < 95)) && G.col.lineOfSight(H.x, H.y - 2, H.z, P.x, P.y + 1.4, P.z);
      if (away && dist2(H.x, H.z, P.x, P.z) > 330) { H.active = false; H.g.visible = false; }
      H.barkT -= dt; if (H.barkT <= 0 && H.sees && dh < 60) { H.barkT = rand(9, 16); const tx2 = pick(BARKS.heli); if (G.hud) G.hud.bark(H, tx2); G.voice?.bark(H, tx2); }
      // gunner
      if (this.level >= 4 && H.sees && !P.dead) { H.fireT -= dt; if (H.fireT <= 0) { H.fireT = H.burst > 0 ? 0.11 : rand(1.8, 3.2); H.burst = H.burst > 0 ? H.burst - 1 : 5; const d = Math.hypot(P.x - H.x, P.z - H.z); if (d < 90) { const fake = { x: H.x, y: H.y - 1.5, z: H.z, faction: 'police', ch: { muzzle: (o) => { o.x = H.x; o.y = H.y - 1.4; o.z = H.z; return o; }, recoil: 0 } }; G.combat.npcShoot(fake, P, copLoadout(this.level, 'heli'), 0.2); } } }
    }
    H.g.position.set(H.x, H.y, H.z); H.g.rotation.set(H.down ? 0.5 : 0.12, H.yaw, H.down ? 0.4 : 0); H.rotor.rotation.y += dt * 38;
    const night = G.sky ? G.sky.lampsOn : 0;
    H.cone.visible = night > 0.2 && !H.down; H.cone.rotation.x = 0; H.cone.material.opacity = 0.03 + 0.07 * night;
    H.spot.position.set(H.x, H.y - 1, H.z); H.spot.target.position.set(H.sx, 0, H.sz); H.spot.target.updateMatrixWorld(); H.spot.intensity = H.down ? 0 : 5000 * night;
    // aim the visible beam where the crew is looking
    H.cone.lookAt(H.sx, 0, H.sz); H.cone.rotateX(-Math.PI / 2);
    if (G.audio) G.audio.heli(H.x, H.y, H.z, true);
  }
  // bullets can bring the helicopter down
  hitHeli(dmg) { const H = this.heli; if (!H.active || H.down) return; H.health -= dmg; if (H.health <= 0) { H.down = true; H.vy = 0; H.dvx = rand(-6, 6); H.dvz = rand(-6, 6); this.crime('killCop', H.x, H.z); if (G.hud) G.hud.toast('AIR UNIT DOWN', '', '#ffb03d'); } }

  update(dt) {
    const P = G.player;
    this.flash = Math.max(0, this.flash - dt);
    if (this.reportT > 0) this.reportT -= dt;
    if (this.callCool > 0) this.callCool -= dt; if (this.tipCool > 0) this.tipCool -= dt; if (this.medicCool > 0) this.medicCool -= dt;
    if (this.pending && this.pending.length) for (let i = this.pending.length - 1; i >= 0; i--) { const q = this.pending[i]; q.t -= dt; if (q.t <= 0) { this.pending.splice(i, 1); this._respond(q); } }
    this._updateHeli(dt);
    this._updateStrips(dt);
    if (this.lockLevel !== null && this.level !== this.lockLevel) this.setLevel(this.lockLevel, true);
    // who can see the suspect right now? (sight cones: see eyes())
    if (this.level > 0 && !P.dead) {
      this.scanT = (this.scanT || 0) - dt;
      if (this.scanT <= 0) {
        this.scanT = 0.4; let seen = false, closeCar = false;
        for (const p of G.peds.list) {
          if (p.role !== 'cop' || p.dead) continue;
          const d = dist2(p.x, p.z, P.x, P.z); if (d > 95) continue;
          if (this.eyes(p, P.x, P.y + 1.3, P.z)) { seen = true; if (p.vehicle && d < 60) closeCar = true; if (!p.vehicle && (p.state !== 'attack' && p.state !== 'arrest' || (this.level >= 2 && p.state === 'arrest') || (p.state === 'attack' && p.target !== P))) this._engage(p); }
        }
        if (this.heli.sees || this.reportT > 0) seen = true;
        if (seen && !this.seen && this.unseenT > 5) { const c = this.copSees(P.x, P.z, 95, true); if (c && c.say) c.say('copFound', true); }
        if (!seen && this.seen) { this.lostAt = G.time; this.searchBark = false; }
        this.seen = seen; this.closeCar = closeCar;
        if (this._downCheck()) this._backup();
      }
      if (this.seen) { this.unseenT = 0; this.lastSeen.x = P.x; this.lastSeen.z = P.z; this.searchR = 0; const pv = P.inVehicle ? P.vehicle : P; this.lastVel.x = pv.vx || 0; this.lastVel.z = pv.vz || 0; }
      else {
        // out of a cone, the timer runs faster: GTA's "get out of the search area and stay hidden"
        const out = dist2(P.x, P.z, this.lastSeen.x, this.lastSeen.z) > Math.max(60, this.searchR);
        this.unseenT += dt * (out ? 1.35 : 1); this.searchR = Math.min(220, 40 + this.unseenT * 7);
        // "last seen heading north on the expressway": for a few seconds the search follows the way the suspect was going
        if (this.unseenT < 9) { this.lastSeen.x += this.lastVel.x * dt * 0.8; this.lastSeen.z += this.lastVel.z * dt * 0.8; }
        if (!this.searchBark && G.time - this.lostAt > 2.5) { this.searchBark = true; this._radio('copSearch'); }
      }
      this.contactT = this.closeCar ? this.contactT + dt : Math.max(0, this.contactT - dt * 0.5);
      const evadeTime = 16 + this.level * 7;
      if (this.unseenT > evadeTime && this.lockLevel === null) { this.clear(true); }
      this.heat = Math.max(HEAT_LEVEL[this.level], this.heat - dt * 0.02);
    }
    // dispatch: more cars the higher it goes, a couple more after an officer goes down
    if (this.backupT > 0) { this.backupT -= dt; if (this.backupT <= 0) this.backup = 0; }
    if (this.level > 0 && !this.disabled && !P.interior) {
      this.spawnT -= dt;
      const wantCars = [0, 1, 2, 3, 4, 5][this.level] + this.backup;
      // patrol cars already in the area answer first
      this.adoptT = (this.adoptT || 0) - dt; if (this.adoptT <= 0) { this.adoptT = 1; this._adoptPatrols(wantCars); }
      let active = 0; for (const u of this.units) if (!u.kind && !u.standDown && u.state !== 'block' && !u.v.dead && u.cops.some((c) => !c.dead)) active++;
      if (active < wantCars && this.spawnT <= 0) {
        this.spawnT = this.level >= 4 ? 2.2 : this.level >= 2 ? 3.2 : 4;
        const r = Math.random();
        const type = this.level >= 5 ? (r < 0.5 ? 'warden' : r < 0.75 ? 'bastion' : 'cruiser') : this.level >= 4 ? (r < 0.4 ? 'bastion' : 'cruiser') : 'cruiser';
        if (!this._spawnCar(type, type === 'bastion' ? 4 : this.level >= 3 ? 3 : 2)) this.spawnT = 0.4;
      }
      if (this.level >= 3 && (this.seen || this.unseenT < 2.5)) { this.blockT -= dt; if (this.blockT <= 0) { this.blockT = this._roadblock() ? rand(22, 40) : 4; } } // only ahead of a suspect they can see
      this.tacT -= dt; if (this.tacT <= 0) { this.tacT = 1.5; this._assignTactics(); }
    }
    // unit behaviour
    const searchers = this._searchers || (this._searchers = []); searchers.length = 0;
    for (let i = this.units.length - 1; i >= 0; i--) {
      const u = this.units[i], v = u.v; u.t += dt;
      const d = dist2(v.x, v.z, P.x, P.z);
      if (u.kind) { // patrols on a call, tip-offs, ambulances
        if (v.removed || u.gone || d > 420) { if (!u.gone) { for (const c of u.cops) if (!c.removed) G.peds.remove(c); for (const m of u.crew || []) if (!m.removed) G.peds.remove(m); if (!v.removed) { if (u.drv) u.drv.release(); G.vehicles.removeVehicle(v); } } this.units.splice(i, 1); continue; }
        this._updateService(u, dt); continue;
      }
      const alive = u.cops.some((c) => !c.dead);
      // a car that is hopelessly stuck or left far behind is quietly recalled out of sight (dispatch sends a fresh one)
      const hopeless = u.drv && u.state === 'pursue' && !u.block && ((u.drv.stuckN >= 3 && G.time - u.drv.stuckAt < 20) || (d > 280 && u.t > 25)) && !inView(v.x, v.y, v.z, 340);
      if (v.removed || (!alive && d > 80) || (u.standDown && d > 200) || (this.level === 0 && d > 160) || d > 420 || hopeless) {
        for (const c of u.cops) { if (!c.removed) { if (c.dead && d < 100) { c.persist = false; } else G.peds.remove(c); } }
        if (!v.removed) { if (d > 150 || u.standDown || hopeless) { if (u.drv) u.drv.release(); G.vehicles.removeVehicle(v); } else v.persist = false; }
        this.units.splice(i, 1); continue;
      }
      if (u.standDown || this.level === 0) { if (u.state === 'deployed') { if (this._mount(u)) this._standDown(u); } continue; }
      if (u.state === 'block') continue;
      const knows = this.seen || this.unseenT < 2.5;
      if (u.state === 'pursue') {
        v.siren = true;
        if (u.block) { // waiting across a junction ahead of the suspect
          const b = u.block; b.t += dt; const dn = dist2(v.x, v.z, b.n.x, b.n.z);
          if (dn < 14 && !b.at) { b.at = true; u.drv.halt(9); }
          const passed = P.inVehicle && dist2(P.x, P.z, b.n.x, b.n.z) < 30 || b.t > 25 || !knows;
          if (passed || (b.at && u.drv.haltT <= 0)) { u.block = null; u.drv.haltT = 0; u.drv.pursue(P); u.failT = G.time + 4; }
        } else if (knows) { u.reachedAt = 0; if (u.searching) { u.searching = false; u.drv.cap = null; u.drv.pursue(P); } }
        else searchers.push(u);
        const slowTarget = !P.inVehicle || P.vehicle.speed < 5;
        if (knows && d < 22 + (u.drv.slot || 0) * 5 && slowTarget && v.speed < 9) { u.deployT += dt; if (u.deployT > 0.5 || d < 12) this._deploy(u); } else u.deployT = 0;
        if (v.dead || v.inWater) this._deploy(u);
        // a PIT or box that is going nowhere: hand it to another car for a while
        if (u.drv.tactic === 'pit' && u.drv.pit && u.drv.pit.phase === 'line' && u.drv.pit.t > 9) { u.drv.pit.t = 0; u.failT = G.time + 6; }
        if (knows && P.inVehicle && d < 55) {
          // loudspeaker first; gunfire from the passenger seat at three stars
          if (this.level <= 2) { u.megT = (u.megT ?? rand(1.5, 4)) - dt; if (u.megT <= 0) { u.megT = rand(7, 12); const c = u.cops[0]; if (c && !c.dead) c.say('megaphone', true); } }
          if (this.level >= 3 && d < 45) { u.fireT = (u.fireT || 1) - dt; if (u.fireT <= 0) { u.fireT = rand(0.6, 1.4); const c = u.cops[1] || u.cops[0]; if (c && !c.dead && G.col.lineOfSight(v.x, v.y + 1.3, v.z, P.x, P.y + 1.2, P.z)) { c.x = v.x; c.z = v.z; c.y = v.y; c.ch.x = v.x; c.ch.z = v.z; c.ch.y = v.y; G.combat.npcShoot(c, P, c.weapon === 'fists' ? 'pistol' : c.weapon, c.accuracy * 0.55); } } }
        }
      } else if (u.state === 'deployed') {
        // the suspect drove off, or vanished: get back in and chase or search
        const close = !P.inVehicle && u.cops.some((c) => !c.dead && !c.vehicle && dist2(c.x, c.z, P.x, P.z) < 30); // officers on a foot chase do not turn back for the car
        const far = knows ? ((d > 55 && !close) || (P.inVehicle && P.vehicle.speed > 9 && d > 25)) : this.unseenT > 8 && !u.cops.some((c) => !c.dead && !c.vehicle && dist2(c.x, c.z, P.x, P.z) < 95 && this.eyes(c, P.x, P.y + 1.3, P.z));
        if (far && !v.dead) {
          // left behind out of sight (people that far off are not simulated on foot): the crew is back in the car
          if (d > 130 && !inView(v.x, v.y, v.z, 340)) { for (const c of u.cops) if (!c.dead && !c.removed && !c.vehicle) { c.target = null; c._dropCover(); c.cs = null; c.showWeapon(false); c.enterVehicle(v, u.cops.indexOf(c)); c.setState('stand'); } }
          u.remountT = (u.remountT || 0) + dt; if (u.remountT > 0.6) { u.remountT = 0; this._mount(u); }
        }
      }
    }
    if (searchers.length) this._search(searchers, dt);
    if (this.bustT > 0 && this.level === 0) this.bustT = 0;
  }
  // Nobody has eyes on the suspect: every car races to the last sighting, then each takes a line fanning out along the
  // roads from it - the way the suspect was heading first - widening as time passes. No car knows where the player is.
  _search(list, dt) {
    const L = this.lastSeen, el = this.unseenT, sp = Math.hypot(this.lastVel.x, this.lastVel.z), head = sp > 3 ? Math.atan2(this.lastVel.x, this.lastVel.z) : (this._sHead ?? (this._sHead = rand(0, TAU)));
    list.sort((a, b) => a.idx - b.idx);
    list.forEach((u, k) => {
      const v = u.v;
      if (!u.reachedAt && dist2(v.x, v.z, L.x, L.z) < 30) u.reachedAt = G.time;
      u.searchT = (u.searchT || 0) - dt;
      const pr = u.proxy || (u.proxy = { x: 0, y: 0, z: 0, vx: 0, vz: 0, speed: 0 });
      const arrived = u.searching && dist2(v.x, v.z, pr.x, pr.z) < 22;
      if (!u.searching || u.searchT <= 0 || arrived) {
        if (!u.searching) { u.legs = 0; this._sHead = null; }
        u.searching = true; u.searchT = 9;
        if (!u.reachedAt && el < 6) { pr.x = L.x; pr.z = L.z; }
        else {
          if (arrived) u.legs = (u.legs || 0) + 1;
          const n = list.length, spread = n > 1 ? Math.min(1.2, 2.8 / (n - 1)) : 0, a = head + (k - (n - 1) / 2) * spread + Math.sin(u.idx * 1.7 + (u.legs || 0)) * 0.45;
          const r = clamp(30 + el * 5.5 + (u.legs || 0) * 30, 30, 230), nd = M.nearestNode(L.x + Math.sin(a) * r, L.z + Math.cos(a) * r);
          if (nd) { pr.x = nd.x; pr.z = nd.z; }
        }
        pr.y = M.groundHeight(pr.x, pr.z);
        if (u.drv.target !== pr) u.drv.pursue(pr);
      }
      u.drv.cap = u.reachedAt ? 15 : null;
    });
  }
  // an ordinary patrol car near the trouble joins the chase (lights and siren on, it becomes a pursuit unit)
  _adoptPatrols(want) {
    const P = G.player; if (!(this.seen || this.unseenT < 2.5)) return; // nobody knows where the suspect is: patrols carry on until one sees him
    const mine = new Set(); let active = 0;
    for (const u of this.units) { if (u.v) mine.add(u.v); if (!u.kind && !u.standDown && u.state !== 'block') active++; }
    // a unit that stood down a moment ago and is still close by: back on it
    for (const u of this.units) {
      if (active >= want + 1) return;
      if (u.kind || !u.standDown || !u.drv || u.drv.released || u.v.removed || u.v.dead || !u.cops.some((c) => !c.dead && c.vehicle === u.v) || dist2(u.v.x, u.v.z, P.x, P.z) > 200) continue;
      u.standDown = false; u.state = 'pursue'; u.searching = false; u.block = null; u.v.persist = true; u.v.siren = true; u.drv.pursue(P); u.drv.tactic = 'tail'; active++;
    }
    for (const d of G.traffic.drivers) {
      if (active >= want + 1) return;
      const v = d.v, cop = v.driver; if (mine.has(v) || d.mode !== 'cruise' || v.owner !== 'police' || v.persist || v.mission || !cop || cop === 'player' || cop.role !== 'cop' || cop.dead || d.out) continue;
      if (dist2(v.x, v.z, P.x, P.z) > 170) continue;
      v.persist = true; v.siren = true; v.lights = true; cop.persist = true; cop.noFlee = true; cop.coverBias = v;
      d.noRam = true; d.pursue(P); d.tactic = 'tail';
      this.units.push({ v, drv: d, cops: [cop], state: 'pursue', t: 0, type: v.type, deployT: 0, kind: null, idx: this.unitN++, patrol: true });
      active++;
    }
  }
  // officers down: the others call it in, and dispatch sends more
  _downCheck() { let n = 0; for (const c of this.downSeen) if (c.removed) this.downSeen.delete(c); for (const u of this.units) for (const c of u.cops) if (c.dead && !this.downSeen.has(c)) { this.downSeen.add(c); n++; } return n > 0; }
  _backup() { if (this.level === 0) return; this.backup = Math.min(2, this.backup + 1); this.backupT = 60; this.spawnT = Math.min(this.spawnT, 1.5); this._radio(chance(0.5) ? 'copDown' : 'copShoot'); }
}
void _d;
