// PVPD: wanted level, witnesses, pursuit units, arrests, roadblocks and the air unit.
import * as THREE from 'three';
import { G } from '../g.js';
import { clamp, rand, randInt, pick, chance, dist2, damp, dampAngle, TAU } from '../util.js';
import * as M from '../world/map.js';
import { Driver } from './traffic.js';

// stars: minimum wanted level the crime sets when reported; heat: added heat; witness: chance a bystander reports it
const CRIMES = {
  hitCar: { stars: 0, heat: 0.25, witness: 0, copOnly: true, label: 'Reckless driving' },
  hitPed: { stars: 1, heat: 0.8, witness: 0.55, label: 'Hit and run' },
  assault: { stars: 1, heat: 0.6, witness: 0.5, label: 'Assault' },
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
    this._buildHeli(scene);
  }
  get wanted() { return this.level; }
  setLevel(n, silent = false) {
    n = clamp(Math.round(n), 0, this.maxLevel); if (n === this.level) return;
    const up = n > this.level; this.level = n; this.heat = Math.max(this.heat, HEAT_LEVEL[n]);
    if (n === 0) { this.heat = 0; }
    if (up) { this.unseenT = 0; this.seen = true; this.lastSeen.x = G.player.x; this.lastSeen.z = G.player.z; this.flash = 1; this.stat.maxStars = Math.max(this.stat.maxStars, n); if (!silent && G.audio) G.audio.play('wanted', 0.6); }
    if (G.hud) G.hud.wantedChanged(n, up);
    if (G.missions) G.missions.emit('wanted', n);
  }
  clear(evaded = false) {
    if (this.level > 0 && evaded) { this.stat.evaded++; if (G.hud) G.hud.toast('HEAT LOST', 'The PVPD has lost your trail.', '#6fd08c'); if (G.economy) G.economy.addRep(this.level * 3); if (G.audio) G.audio.play('evade', 0.6); }
    this.level = 0; this.heat = 0; this.unseenT = 0; this.bustT = 0;
    if (G.hud) G.hud.wantedChanged(0, false);
    for (const u of this.units) this._standDown(u);
    for (const p of G.peds.list) if (p.role === 'cop' && !p.dead && (p.state === 'attack' || p.state === 'arrest') && p.target === G.player) { p.target = null; p.setState(p.vehicle ? 'stand' : 'walk'); p.showWeapon(false); p.block = null; }
    if (G.missions) G.missions.emit('wanted', 0);
  }
  _standDown(u) { u.standDown = true; if (u.drv) { u.drv.mode = 'cruise'; u.v.siren = false; const n = M.nearestNode(u.v.x, u.v.z); let dir = 0; for (let d = 0; d < 4; d++) if (n.links[d]) { dir = d; break; } u.drv.startOn(n, dir, 0); u.drv.maxSpeed = null; u.v.persist = false; } }
  // Does any officer see this spot?
  copSees(x, z, range = 70) {
    for (const p of G.peds.list) { if (p.role !== 'cop' || p.dead) continue; const d = dist2(p.x, p.z, x, z); if (d < range && (d < 12 || G.col.lineOfSight(p.x, p.y + 1.6, p.z, x, 1.4, z))) return p; }
    if (this.heli && this.heli.active && dist2(this.heli.x, this.heli.z, x, z) < 120) return this.heli;
    return null;
  }
  crime(type, x, z) {
    if (this.disabled || G.player.dead) return;
    const c = CRIMES[type]; if (!c) return;
    if (this.lockLevel !== null) return;
    const now = G.time; if (this.crimeCool[type] && now - this.crimeCool[type] < (type === 'shooting' ? 0.6 : 0.25)) return; this.crimeCool[type] = now;
    const cop = this.copSees(x, z);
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
    if (this.level > 0) { this.seen = true; this.unseenT = Math.min(this.unseenT, 2); this.lastSeen.x = x; this.lastSeen.z = z; }
    // officers who saw it react immediately
    if (cop && cop.role === 'cop' && this.level > 0) this._engage(cop);
  }
  noteCriminal(ped) { for (const p of G.peds.list) { if (p.role !== 'cop' || p.dead || p.state === 'attack' || p.vehicle) continue; if (dist2(p.x, p.z, ped.x, ped.z) < 60) { p.attack(ped); p.say('copShoot'); } } }
  _engage(cop) {
    if (cop.dead) return; const P = G.player;
    if (cop.vehicle && cop.vehicle.driver === cop) return; // handled by unit logic
    if (this.level >= 2 || (P.aiming && this.level >= 1 && G.combat.current().ranged)) { if (cop.state !== 'attack') { cop.attack(P); cop.say(this.level >= 2 ? 'copShoot' : 'cop'); } }
    else if (cop.state !== 'arrest') { cop.target = P; cop.setState('arrest'); cop.showWeapon(true); cop.say('cop'); }
  }
  arresting(cop, dt) {
    const P = G.player; if (this.level > 2 || P.dead || P.inVehicle) return;
    if (P.speed < 2.2) { this.bustT += dt; if (this.bustT > 1.1) { this.stat.busts++; P.bust(); this.bustT = 0; } }
    else this.bustT = Math.max(0, this.bustT - dt * 0.5);
  }
  tryDragOut(cop, v) {
    const P = G.player; if (!v.isPlayer || P.dead) return;
    this.bustT += G.dt * 1.4;
    if (this.bustT > 1.3) { this.bustT = 0; P.leaveVehicle(true); if (this.level <= 2) { this.stat.busts++; P.bust(); } else { P.ch.anim = 'stagger'; P.ch.actionT = 0; } }
  }

  // ---------------------------------------------------------------- units
  _spawnCar(type = 'cruiser', crew = 2) {
    const P = G.player, tx = this.lastSeen.x, tz = this.lastSeen.z;
    const i0 = Math.round(tx / M.PITCH), j0 = Math.round(tz / M.PITCH);
    for (let t = 0; t < 8; t++) {
      const n = M.getNode(i0 + randInt(-3, 3), j0 + randInt(-3, 3)); if (!n) continue;
      const d = dist2(n.x, n.z, P.x, P.z); if (d < 110 || d > 290) continue;
      const cam = G.cam, fx = Math.sin(cam.yaw), fz = Math.cos(cam.yaw);
      if (d < 170 && ((n.x - P.x) * fx + (n.z - P.z) * fz) / d > 0.5 && G.col.lineOfSight(P.x, P.y + 2, P.z, n.x, 2, n.z)) continue;
      if (!G.vehicles.isClear(n.x, n.z, 9)) continue;
      const yaw = Math.atan2(tx - n.x, tz - n.z);
      const v = G.vehicles.spawn(type, n.x, n.z, yaw, { owner: 'police', persist: true, siren: true, lights: true });
      const kind = type === 'bastion' ? 'swat' : type === 'warden' ? 'swat' : 'cop', heavy = type !== 'cruiser';
      const mk = () => G.peds.spawn({ x: n.x, z: n.z, kind, role: 'cop', faction: 'police', weapon: heavy ? pick(['smg', 'rifle', 'shotgun']) : (this.level >= 3 && chance(0.4) ? 'shotgun' : 'pistol'), health: heavy ? 170 : 110, armor: heavy ? 60 : 0, accuracy: heavy ? 0.55 : 0.42, persist: true, noFlee: true, state: 'stand', aggression: 1, courage: 1 });
      const driver = mk(); driver.enterVehicle(v, 0);
      const cops = [driver]; for (let k = 1; k < crew; k++) { const c = mk(); c.enterVehicle(v, k); cops.push(c); }
      const drv = new Driver(v, 'pursuit'); G.traffic.drivers.push(drv); drv.pursue(P);
      const u = { v, drv, cops, state: 'pursue', t: 0, type, deployT: 0 };
      this.units.push(u); return u;
    }
    return null;
  }
  _deploy(u) {
    if (u.state === 'deployed') return; u.state = 'deployed'; u.drv.halt(9999); u.v.throttle = 0; u.v.brakeIn = 1;
    for (const c of u.cops) { if (c.dead || !c.vehicle) continue; c.leaveVehicle(c.seat % 2 === 0 ? 1 : -1); c.persist = true; this._engage(c); }
  }
  _mount(u) {
    let any = false; for (const c of u.cops) { if (c.dead) continue; if (!c.vehicle) { if (dist2(c.x, c.z, u.v.x, u.v.z) < 9) { c.enterVehicle(u.v, u.cops.indexOf(c)); c.showWeapon(false); c.target = null; c.setState('stand'); } else { c.goTo(u.v.x + rand(-2, 2), u.v.z + rand(-2, 2), true, null, 2.5); } } if (c.vehicle) any = true; }
    const drv = u.cops.find((c) => !c.dead && c.vehicle === u.v);
    if (drv && !u.v.driver) { drv.seat = 0; u.v.driver = drv; }
    if (u.v.driver && u.v.driver !== 'player' && !u.v.driver.dead) { u.state = 'pursue'; u.drv.haltT = 0; u.drv.pursue(G.player); }
    return any;
  }
  _roadblock() {
    const P = G.player; if (!P.inVehicle || P.vehicle.speed < 12) return;
    const v = P.vehicle, fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
    const n = M.nearestNode(v.x + fx * 190, v.z + fz * 190); if (!n || !n.isX) return;
    const d = dist2(n.x, n.z, P.x, P.z); if (d < 130 || d > 260) return;
    // block the approach the player is likely to use
    const horiz = Math.abs(fx) > Math.abs(fz), hw = horiz ? n.hwH : n.hwV, cls = n.maxCls;
    const sx = n.x - (horiz ? Math.sign(fx) * (n.hwV + 7) : 0), sz = n.z - (horiz ? 0 : Math.sign(fz) * (n.hwH + 7));
    const cars = cls >= 3 ? 3 : 2;
    for (let k = 0; k < cars; k++) {
      const off = (k - (cars - 1) / 2) * (hw * 2 / cars) * 0.95;
      const x = sx + (horiz ? 0 : off), z = sz + (horiz ? off : 0);
      if (!G.vehicles.isClear(x, z, 4)) continue;
      const cv = G.vehicles.spawn('cruiser', x, z, (horiz ? 0 : Math.PI / 2) + rand(-0.25, 0.25), { owner: 'police', persist: true, siren: true, lights: true, parked: true });
      const c = G.peds.spawn({ x: x + (horiz ? -Math.sign(fx) * 3.5 : rand(-1, 1)), z: z + (horiz ? rand(-1, 1) : -Math.sign(fz) * 3.5), kind: 'cop', role: 'cop', faction: 'police', weapon: chance(0.5) ? 'shotgun' : 'pistol', health: 110, accuracy: 0.45, persist: true, noFlee: true, state: 'stand' });
      c.holdPost = true; c.attack(P);
      this.units.push({ v: cv, drv: null, cops: [c], state: 'block', t: 0, type: 'cruiser' });
    }
    if (G.hud) G.hud.help('Roadblock ahead!', 3);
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
    this.heli = { g, rotor, cone, spot, active: false, x: 0, y: 60, z: 0, yaw: 0, health: 700, fireT: 2, ang: 0, down: false, vy: 0, cool: 0, faction: 'police', role: 'heli' };
  }
  _updateHeli(dt) {
    const H = this.heli, P = G.player;
    if (H.cool > 0) H.cool -= dt;
    const want = this.level >= 3 && !P.interior && !this.disabled && H.cool <= 0;
    if (want && !H.active && !H.down) { H.active = true; H.health = 700; const a = rand(0, TAU); H.x = P.x + Math.cos(a) * 260; H.z = P.z + Math.sin(a) * 260; H.y = 85; H.g.visible = true; if (G.hud) G.hud.help('Air unit inbound.', 3); }
    if (!H.active) { H.spot.intensity = 0; return; }
    if (H.down) {
      H.vy -= 14 * dt; H.y += H.vy * dt; H.yaw += dt * 6; H.x += H.dvx * dt; H.z += H.dvz * dt;
      if (G.particles && chance(dt * 30)) G.particles.spawn('smokeDark', H.x, H.y, H.z, 0, 1, 0, 1.5);
      if (H.y <= M.groundHeight(H.x, H.z) + 1.5) { H.down = false; H.active = false; H.g.visible = false; H.cool = 70; G.combat.explosion(H.x, H.y, H.z, 11, 300, 'heli'); }
    } else {
      const away = !want;
      H.ang += dt * 0.32;
      const tx = away ? H.x + (H.x - P.x) * 0.5 : this.lastSeen.x + Math.cos(H.ang) * 34, tz = away ? H.z + (H.z - P.z) * 0.5 : this.lastSeen.z + Math.sin(H.ang) * 34;
      const k = 1 - Math.exp(-dt * 0.9); H.x += (tx - H.x) * k; H.z += (tz - H.z) * k;
      const gy = Math.max(M.groundHeight(H.x, H.z), 0) + 46; H.y = damp(H.y, away ? 120 : gy, 0.8, dt);
      H.yaw = dampAngle(H.yaw, Math.atan2(P.x - H.x, P.z - H.z), 2, dt);
      if (away && dist2(H.x, H.z, P.x, P.z) > 330) { H.active = false; H.g.visible = false; }
      // gunner
      if (this.level >= 4 && this.seen && !P.dead) { H.fireT -= dt; if (H.fireT <= 0) { H.fireT = H.burst > 0 ? 0.11 : rand(1.8, 3.2); H.burst = H.burst > 0 ? H.burst - 1 : 5; const d = Math.hypot(P.x - H.x, P.z - H.z); if (d < 90) { const fake = { x: H.x, y: H.y - 1.5, z: H.z, faction: 'police', ch: { muzzle: (o) => { o.x = H.x; o.y = H.y - 1.4; o.z = H.z; return o; }, recoil: 0 } }; G.combat.npcShoot(fake, P, 'rifle', 0.2); } } }
    }
    H.g.position.set(H.x, H.y, H.z); H.g.rotation.set(H.down ? 0.5 : 0.12, H.yaw, H.down ? 0.4 : 0); H.rotor.rotation.y += dt * 38;
    const night = G.sky ? G.sky.lampsOn : 0;
    H.cone.visible = night > 0.2 && !H.down; H.cone.rotation.x = 0; H.cone.material.opacity = 0.03 + 0.07 * night;
    H.spot.position.set(H.x, H.y - 1, H.z); H.spot.target.position.set(this.lastSeen.x, 0, this.lastSeen.z); H.spot.target.updateMatrixWorld(); H.spot.intensity = H.down ? 0 : 5000 * night;
    // aim the visible beam at the player
    H.cone.lookAt(this.lastSeen.x, 0, this.lastSeen.z); H.cone.rotateX(-Math.PI / 2);
    if (G.audio) G.audio.heli(H.x, H.y, H.z, true);
  }
  // bullets can bring the helicopter down
  hitHeli(dmg) { const H = this.heli; if (!H.active || H.down) return; H.health -= dmg; if (H.health <= 0) { H.down = true; H.vy = 0; H.dvx = rand(-6, 6); H.dvz = rand(-6, 6); this.crime('killCop', H.x, H.z); if (G.hud) G.hud.toast('AIR UNIT DOWN', '', '#ffb03d'); } }

  update(dt) {
    const P = G.player;
    this.flash = Math.max(0, this.flash - dt);
    this._updateHeli(dt);
    if (this.lockLevel !== null && this.level !== this.lockLevel) this.setLevel(this.lockLevel, true);
    // ambient officers react to an active wanted level
    if (this.level > 0 && !P.dead) {
      this.scanT = (this.scanT || 0) - dt;
      if (this.scanT <= 0) {
        this.scanT = 0.5; let seen = false;
        for (const p of G.peds.list) {
          if (p.role !== 'cop' || p.dead) continue;
          const d = dist2(p.x, p.z, P.x, P.z);
          if (d < 75 && (d < 14 || G.col.lineOfSight(p.x, p.y + 1.6, p.z, P.x, P.y + 1.3, P.z))) { seen = true; if (!p.vehicle && (p.state !== 'attack' && p.state !== 'arrest' || (this.level >= 2 && p.state === 'arrest'))) this._engage(p); }
        }
        if (this.heli.active && !this.heli.down && dist2(this.heli.x, this.heli.z, P.x, P.z) < 110 && !P.interior) seen = true;
        this.seen = seen;
      }
      if (this.seen) { this.unseenT = 0; this.lastSeen.x = P.x; this.lastSeen.z = P.z; this.searchR = 0; }
      else { this.unseenT += dt; this.searchR = Math.min(220, 40 + this.unseenT * 9); }
      const evadeTime = 14 + this.level * 8;
      if (this.unseenT > evadeTime && this.lockLevel === null) { this.clear(true); }
      this.heat = Math.max(HEAT_LEVEL[this.level], this.heat - dt * 0.02);
    }
    // dispatch
    if (this.level > 0 && !this.disabled && !P.interior) {
      this.spawnT -= dt;
      const wantCars = [0, 1, 2, 3, 4, 5][this.level];
      let active = 0; for (const u of this.units) if (!u.standDown && u.state !== 'block' && !u.v.dead && u.cops.some((c) => !c.dead)) active++;
      if (active < wantCars && this.spawnT <= 0) {
        this.spawnT = this.level >= 4 ? 2.2 : 4;
        const r = Math.random();
        const type = this.level >= 5 ? (r < 0.5 ? 'warden' : r < 0.75 ? 'bastion' : 'cruiser') : this.level >= 4 ? (r < 0.4 ? 'bastion' : 'cruiser') : 'cruiser';
        if (!this._spawnCar(type, type === 'bastion' ? 4 : this.level >= 3 ? 3 : 2)) this.spawnT = 0.4;
      }
      if (this.level >= 3) { this.blockT -= dt; if (this.blockT <= 0) { this.blockT = rand(22, 40); this._roadblock(); } }
    }
    // unit behaviour
    for (let i = this.units.length - 1; i >= 0; i--) {
      const u = this.units[i], v = u.v; u.t += dt;
      const d = dist2(v.x, v.z, P.x, P.z);
      const alive = u.cops.some((c) => !c.dead);
      if (v.removed || (!alive && d > 80) || (u.standDown && d > 200) || (this.level === 0 && d > 160) || d > 420) {
        for (const c of u.cops) { if (!c.removed) { if (c.dead && d < 100) { c.persist = false; } else G.peds.remove(c); } }
        if (!v.removed) { if (d > 150 || u.standDown) { if (u.drv) u.drv.release(); G.vehicles.removeVehicle(v); } else v.persist = false; }
        this.units.splice(i, 1); continue;
      }
      if (u.standDown || this.level === 0) { if (u.state === 'deployed') { if (this._mount(u)) this._standDown(u); } continue; }
      if (u.state === 'block') continue;
      if (u.state === 'pursue') {
        v.siren = true;
        const slowTarget = !P.inVehicle || P.vehicle.speed < 5;
        if (d < 22 && slowTarget && v.speed < 9) { u.deployT += dt; if (u.deployT > 0.5 || d < 12) this._deploy(u); } else u.deployT = 0;
        if (v.dead || v.inWater) this._deploy(u);
        // box-in: ramming is implicit in pursuit; shoot from the car at 3+
        if (this.level >= 3 && d < 45 && P.inVehicle) { u.fireT = (u.fireT || 1) - dt; if (u.fireT <= 0) { u.fireT = rand(0.6, 1.4); const c = u.cops[1] || u.cops[0]; if (c && !c.dead && G.col.lineOfSight(v.x, v.y + 1.3, v.z, P.x, P.y + 1.2, P.z)) { c.x = v.x; c.z = v.z; c.y = v.y; c.ch.x = v.x; c.ch.z = v.z; c.ch.y = v.y; G.combat.npcShoot(c, P, c.weapon === 'fists' ? 'pistol' : c.weapon, c.accuracy * 0.55); } } }
      } else if (u.state === 'deployed') {
        // the suspect drove off: get back in and chase
        if ((d > 55 || (P.inVehicle && P.vehicle.speed > 9 && d > 25)) && !v.dead) { u.remountT = (u.remountT || 0) + dt; if (u.remountT > 0.6) { u.remountT = 0; this._mount(u); } }
      }
    }
    if (this.bustT > 0 && this.level === 0) this.bustT = 0;
  }
}
void _d;
