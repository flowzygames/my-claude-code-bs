// Pedestrians and NPC AI: civilians with sidewalk routines and reactions, armed hostiles, allies and vehicle occupants.
import { G } from '../g.js';
import { clamp, damp, dampAngle, wrapAngle, rand, randInt, pick, chance, dist2, TAU } from '../util.js';
import { Character, randomLook } from './character.js';
import { WEAPONS } from './combat.js';
import * as M from '../world/map.js';

const _p = { x: 0, z: 0 }, _d = { x: 0, z: 0 };
export const BARKS = {
  bump: ['Hey! Watch it!', 'Excuse you!', 'You blind?', 'Easy, pal.', 'Personal space!', 'Seriously?', 'Watch where you\'re going!'],
  flee: ['He\'s got a gun!', 'Run!', 'Oh my god!', 'Somebody call the cops!', 'Get down!', 'Not again!', 'Move, move!'],
  jack: ['My car!', 'Take it! Just don\'t hurt me!', 'Hey! That\'s mine!', 'Are you serious?!', 'I\'m still paying that off!'],
  nearmiss: ['Maniac!', 'Learn to drive!', 'Whoa!', 'Watch the road!', 'You trying to kill somebody?'],
  fight: ['You picked the wrong guy!', 'Come on then!', 'Big mistake!', 'You want some?'],
  cop: ['PVPD! Freeze!', 'Hands where I can see them!', 'Drop it!', 'Suspect on foot!', 'Stop right there!', 'On the ground, now!'],
  copShoot: ['Shots fired! Shots fired!', 'Take him down!', 'Officer needs backup!', 'Suspect is armed!'],
  hale: ['Saint sends his regards!', 'That\'s Cross! Get him!', 'Waste him!', 'You should\'ve stayed gone!', 'Nobody walks out on Saint!'],
  kozak: ['Wrong docks, friend!', 'Petrov wants his head!', 'Kill him!', 'You are far from home!'],
  thug: ['Run your pockets!', 'This is our block!', 'Get him!'],
  chat: ['...and the rent goes up again.', 'Aldane\'s a crook. Everybody knows it.', 'You see the game last night?', 'Meridian bought the whole block.', 'The Ledger\'s onto something, I\'m telling you.', 'Nice day for it.', 'They\'re tearing down the old cannery.', 'My cousin got a job on the Harbor project.', 'Can\'t park anywhere in this city.', 'I heard Elysium waters the drinks.', 'Third blackout this month in the Narrows.', 'Traffic on the Halloran was murder.'],
  rain: ['Perfect. Rain.', 'Should\'ve brought an umbrella.', 'This weather...'],
  dead: ['Is he... dead?', 'Somebody help!', 'Oh no, oh no...'],
  thanks: ['Thank you!', 'You saved me!', 'I owe you one.'],
  horn: ['Alright, alright!', 'I\'m walking here!', 'Relax!'],
  cower: ['Please don\'t!', 'I have kids!', 'Take whatever you want!'],
};
const KIND_BY_DISTRICT = { CROWN: ['suit', 'suit', 'civ', 'suit', 'civ'], MIDTOWN: ['civ', 'civ', 'suit', 'civ', 'poor'], AZURE: ['beach', 'club', 'civ', 'beach', 'club'], NARROWS: ['poor', 'poor', 'civ', 'poor', 'worker'], IRONSIDE: ['worker', 'worker', 'poor', 'civ'], DOCKS: ['worker', 'worker', 'worker'], VISTA: ['civ', 'suit', 'civ', 'beach'], EASTBROOK: ['civ', 'civ', 'poor', 'worker'], AIRPORT: ['civ', 'suit', 'civ'] };

let PID = 1;
export class Ped {
  constructor(opts = {}) {
    this.id = PID++;
    this.kind = opts.kind || 'civ';
    this.ch = new Character(opts.look || randomLook(this.kind));
    this.x = opts.x || 0; this.z = opts.z || 0; this.y = opts.y ?? M.groundHeight(this.x, this.z); this.yaw = opts.yaw ?? rand(0, TAU);
    this.vx = 0; this.vz = 0; this.vy = 0; this.air = false;
    this.role = opts.role || 'civ'; this.faction = opts.faction || 'civ';
    this.health = opts.health ?? (this.role === 'civ' ? 60 : 100); this.maxHealth = this.health; this.armor = opts.armor || 0;
    this.dead = false; this.deadT = 0; this.radius = 0.33;
    this.state = opts.state || 'walk'; this.stateT = 0; this.idleAnim = opts.anim || null;
    this.weapon = opts.weapon || 'fists'; this.accuracy = opts.accuracy ?? 0.45; this.aggression = opts.aggression ?? Math.random() * 0.5; this.courage = opts.courage ?? Math.random();
    this.hostile = !!opts.hostile; this.target = null; this.alertRange = opts.alertRange ?? 26; this.guard = !!opts.guard; this.post = null;
    this.persist = !!opts.persist; this.name = opts.name || null; this.invincible = !!opts.invincible; this.cash = opts.cash ?? (this.role === 'civ' ? randInt(8, 70) : randInt(40, 160));
    this.vehicle = null; this.seat = 0; this.hidden = false;
    this.walkSpeed = rand(1.25, 1.75); this.runSpeed = rand(4.6, 5.6);
    this.block = null; this.corner = 0; this.wdir = 1; this.tx = this.x; this.tz = this.z; this.crossing = false;
    this.fireT = rand(0.4, 1.2); this.burst = 0; this.strafe = 1; this.strafeT = 0; this.losT = 0; this.los = false; this.avoidT = 0; this.avoidDir = 1; this.lastX = this.x; this.lastZ = this.z; this.stuckT = 0;
    this.barkT = rand(0, 20); this.fleeX = 0; this.fleeZ = 0; this.goCb = null; this.goRun = true; this.followDist = 3; this.followPlayer = false; this.criminal = false; this.onDeath = null; this.onAlert = null;
    this.meleeT = 0; this.speedMul = 1; this.gotoTol = 0.6; this.noFlee = !!opts.noFlee; this.dropWeapon = opts.dropWeapon ?? (this.role !== 'civ');
    this.ch.weapon = 'none'; this._syncCh();
  }
  get speed() { return Math.hypot(this.vx, this.vz); }
  headY() { return this.y + (this.ch.anim === 'cower' ? 0.95 : 1.62) * this.ch.look.height; }
  _syncCh() { const c = this.ch; c.x = this.x; c.y = this.y; c.z = this.z; c.yaw = this.yaw; }
  say(key, force = false) { if (!G.hud) return; if (!force && this.barkT > 0) return; this.barkT = rand(5, 10); const arr = BARKS[key]; G.hud.bark(this, arr ? pick(arr) : key); }
  setState(s) { this.state = s; this.stateT = 0; }
  showWeapon(on) { this.ch.weapon = on && this.weapon !== 'fists' ? WEAPONS[this.weapon].shape : 'none'; }

  attack(target) { if (this.dead) return; this.target = target; this.hostile = this.hostile || target === G.player; this.setState('attack'); this.showWeapon(true); if (this.vehicle && !this.isDriverAI) this.leaveVehicle(); }
  flee(x, z, time = rand(8, 14)) { if (this.dead || this.noFlee || this.vehicle) return; this.fleeX = x; this.fleeZ = z; this.setState('flee'); this.fleeTime = time; this.showWeapon(false); }
  cower(time = rand(4, 9)) { if (this.dead || this.noFlee || this.vehicle) return; this.setState('cower'); this.fleeTime = time; this.vx = this.vz = 0; }
  goTo(x, z, run = true, cb = null, tol = 0.6) { this.tx = x; this.tz = z; this.goRun = run; this.goCb = cb; this.gotoTol = tol; this.setState('goto'); }
  follow(dist = 3) { this.followDist = dist; this.followPlayer = true; this.setState('follow'); }
  stand(anim = 'idle', yaw = null) { this.setState('stand'); this.idleAnim = anim; if (yaw !== null) this.yaw = yaw; this.vx = this.vz = 0; }
  launch(vx, vy, vz) { if (this.vehicle) return; this.air = true; this.vx = vx; this.vy = vy; this.vz = vz; this.ch.anim = 'ragdoll'; this.ch.actionT = 0; }

  enterVehicle(v, seat = 0) {
    this.vehicle = v; this.seat = seat; this.hidden = v.s.kind !== 'bike' || seat > 0; this.ch.visible = !this.hidden; this.vx = this.vz = 0;
    if (seat === 0) { v.driver = this; v.hadDriver = true; } else if (!v.passengers.includes(this)) v.passengers.push(this);
    this.ch.anim = 'ride';
  }
  leaveVehicle(side = null) {
    const v = this.vehicle; if (!v) return;
    if (v.driver === this) v.driver = null;
    const i = v.passengers.indexOf(this); if (i >= 0) v.passengers.splice(i, 1);
    const s = side ?? (this.seat === 0 ? 1 : -1);
    v.doorPos(s, _d);
    if (G.col.pointBlocked(_d.x, _d.z, 0.3, v.y + 0.4, v.y + 1.6)) v.doorPos(-s, _d);
    this.x = _d.x; this.z = _d.z; this.y = M.groundHeight(this.x, this.z); this.yaw = v.yaw + (s > 0 ? Math.PI / 2 : -Math.PI / 2);
    this.vehicle = null; this.hidden = false; this.ch.visible = true; this.ch.anim = 'idle'; this._syncCh();
  }
  onVehicleRemoved() { this.vehicle = null; if (!this.persist) this.remove = true; else { this.hidden = false; this.ch.visible = true; } }

  damage(amount, from = null, kind = 'hit', dx = 0, dz = 0) {
    if (this.dead || this.invincible) return;
    if (this.armor > 0) { const a = Math.min(this.armor, amount * 0.7); this.armor -= a; amount -= a; }
    this.health -= amount; this.ch.hitT = 0.25;
    const byPlayer = from === G.player || from === 'player';
    if (this.health <= 0) { this.die(from, kind, dx, dz); return; }
    if (kind === 'melee' || kind === 'car') { this.ch.anim = 'stagger'; this.ch.actionT = 0; this.stagT = 0.45; this.vx += dx * 3; this.vz += dz * 3; }
    if (byPlayer) {
      if (this.onAlert) { const f = this.onAlert; this.onAlert = null; f(this); }
      if (this.role === 'civ' && this.state !== 'attack') {
        if ((this.aggression > 0.72 || this.weapon !== 'fists') && kind === 'melee') { this.attack(G.player); this.say('fight', true); }
        else { this.flee(G.player.x, G.player.z); this.say('flee'); }
      } else if (this.role !== 'civ' && this.state !== 'attack' && this.faction !== 'ally') { this.attack(G.player); G.peds.rally(this, G.player); }
    } else if (from && from !== this && from.x !== undefined && this.role !== 'civ' && this.state !== 'attack' && from.faction !== this.faction) this.attack(from);
  }
  die(from, kind, dx = 0, dz = 0) {
    if (this.dead) return;
    this.dead = true; this.health = 0; this.deadT = 0; this.state = 'dead'; this.target = null;
    const byPlayer = from === G.player || from === 'player';
    if (this.vehicle) { const v = this.vehicle; if (v.driver === this) { v.throttle = 0; v.brakeIn = 0.6; v.steerIn = rand(-0.3, 0.3); if (v.ai) { if (v.ai.release) v.ai.release(); v.ai = null; } v.hornT = 0; } }
    else { this.ch.anim = 'dead'; this.ch.deathDir = (dx * Math.sin(this.yaw) + dz * Math.cos(this.yaw)) > 0 ? -1 : 1; this.ch.weapon = 'none'; if (kind === 'explosion' || kind === 'car') { /* launched by caller */ } else { this.vx = dx * 2; this.vz = dz * 2; } }
    if (G.audio && !this.vehicle) G.audio.playAt('grunt', this.x, this.y + 1.5, this.z, 0.7, this.ch.look.female ? 1.5 : 1);
    if (byPlayer) {
      G.combat.stats.kills++;
      if (G.police) G.police.crime(this.role === 'cop' ? 'killCop' : (this.hostile || this.criminal) ? 'gangKill' : 'murder', this.x, this.z);
      if (G.economy && (this.hostile || this.criminal)) G.economy.addRep(this.role === 'cop' ? 0 : 4);
    }
    if (!this.vehicle && G.pickups) {
      if (this.cash > 0 && (this.role !== 'cop')) G.pickups.drop('cash', this.x + rand(-0.5, 0.5), this.z + rand(-0.5, 0.5), this.cash);
      if (this.dropWeapon && this.weapon !== 'fists' && WEAPONS[this.weapon].ranged && chance(0.75)) G.pickups.drop('ammo', this.x + rand(-0.6, 0.6), this.z + rand(-0.6, 0.6), randInt(8, 24), this.weapon);
      if (this.role === 'cop' && chance(0.3)) G.pickups.drop('armor', this.x, this.z, 35);
    }
    if (this.onDeath) { try { this.onDeath(this, from); } catch (e) { console.error(e); } }
    if (G.missions) G.missions.emit('pedDied', this);
    if (byPlayer || kind !== 'car') G.peds.alarm(this.x, this.z, 22, 'body', from);
  }

  // steer toward a point with simple obstacle avoidance; returns distance
  _moveTo(tx, tz, speed, dt, face = true) {
    let dx = tx - this.x, dz = tz - this.z; const d = Math.hypot(dx, dz) || 0.001;
    dx /= d; dz /= d;
    if (this.avoidT > 0) { this.avoidT -= dt; const a = this.avoidDir * 1.25, c = Math.cos(a), s = Math.sin(a); const nx = dx * c - dz * s, nz = dx * s + dz * c; dx = nx; dz = nz; }
    const sp = speed * this.speedMul;
    this.vx = damp(this.vx, dx * sp, 9, dt); this.vz = damp(this.vz, dz * sp, 9, dt);
    if (face) this.yaw = dampAngle(this.yaw, Math.atan2(dx, dz), 9, dt);
    return d;
  }
  _integrate(dt, near) {
    const ox = this.x, oz = this.z;
    let nx = this.x + this.vx * dt, nz = this.z + this.vz * dt;
    if (near) {
      const gh = M.groundHeight(nx, nz);
      if (gh - this.y > 0.62 || gh < M.WATER_Y - 0.5) { nx = this.x; nz = this.z; this.avoidT = 0.7; this.avoidDir = chance(0.5) ? 1 : -1; }
      _p.x = nx; _p.z = nz;
      const hitW = G.col.resolveCircle(_p, this.radius, this.y + 0.4, this.y + 1.7);
      G.props.resolveCircle(_p, this.radius * 0.7);
      const hv = G.vehicles.collideCircle(_p, this.radius, this.y);
      this.x = _p.x; this.z = _p.z;
      if (hv) {
        const s = G.vehicles.hitSpeed;
        if (s > 3.2) { this._runOver(hv, s); return; }
        if (this.avoidT <= 0) { this.avoidT = 0.8; const lx = Math.cos(hv.yaw), lz = -Math.sin(hv.yaw); this.avoidDir = ((this.x - hv.x) * lx + (this.z - hv.z) * lz) > 0 ? -1 : 1; }
      }
      if (hitW && this.avoidT <= 0) { const moved = Math.hypot(this.x - ox, this.z - oz), want = Math.hypot(this.vx, this.vz) * dt; if (moved < want * 0.45) { this.avoidT = rand(0.5, 0.9); this.avoidDir = chance(0.5) ? 1 : -1; } }
      this.y = damp(this.y, M.groundHeight(this.x, this.z), 20, dt);
    } else { this.x = nx; this.z = nz; this.y = M.groundHeight(nx, nz); }
  }
  _runOver(v, s) {
    const byPlayer = v.isPlayer;
    const dmg = (s - 2) * 7 * clamp(v.mass, 0.6, 3);
    const nx = G.vehicles.hitNx, nz = G.vehicles.hitNz;
    this.launch(v.vx * 0.75 + nx * 3, clamp(s * 0.28, 2, 7), v.vz * 0.75 + nz * 3);
    if (G.audio) G.audio.playAt('bodyHit', this.x, this.y + 1, this.z, clamp(s / 14, 0.4, 1));
    if (G.particles) G.particles.burst('puff', this.x, this.y + 1, this.z, 4, 2);
    this.damage(dmg, byPlayer ? G.player : v.driver, 'car', nx, nz);
    v.vx *= 0.96; v.vz *= 0.96; v.damage(4);
    if (byPlayer && G.cam) G.cam.shake(0.25);
    if (byPlayer && G.police && !this.dead) G.police.crime(this.role === 'cop' ? 'hitCop' : 'hitPed', this.x, this.z);
  }

  update(dt, near, pdist) {
    const ch = this.ch, P = G.player;
    this.stateT += dt; if (this.barkT > 0) this.barkT -= dt;
    if (this.vehicle) { const v = this.vehicle; this.x = v.x; this.y = v.y; this.z = v.z; this.yaw = v.yaw; if (!this.hidden) { ch.x = v.x - Math.sin(v.yaw) * 0.32; ch.z = v.z - Math.cos(v.yaw) * 0.32; ch.y = v.y + 0.28; ch.yaw = v.yaw; ch.anim = this.dead ? 'dead' : 'ride'; } else { ch.x = this.x; ch.z = this.z; ch.y = this.y; } if (this.dead) this.deadT += dt; return; }
    if (this.air) {
      this.vy -= 19 * dt; this.x += this.vx * dt; this.z += this.vz * dt; this.y += this.vy * dt;
      _p.x = this.x; _p.z = this.z; if (G.col.resolveCircle(_p, this.radius, this.y + 0.3, this.y + 1.2)) { this.vx *= 0.3; this.vz *= 0.3; } this.x = _p.x; this.z = _p.z;
      const gh = Math.max(M.groundHeight(this.x, this.z), M.WATER_Y - 1.4);
      if (this.y <= gh) { this.y = gh; this.air = false; this.vy = 0; if (!this.dead) { this.downT = 1.2; ch.anim = 'dead'; ch.deathDir = 1; } else { ch.anim = 'dead'; } this.vx *= 0.3; this.vz *= 0.3; }
      this._syncCh(); return;
    }
    if (this.dead) { this.deadT += dt; this.vx = damp(this.vx, 0, 6, dt); this.vz = damp(this.vz, 0, 6, dt); this.x += this.vx * dt; this.z += this.vz * dt; this.y = Math.max(M.groundHeight(this.x, this.z), M.WATER_Y - 1.2); this._syncCh(); return; }
    if (this.downT > 0) { this.downT -= dt; this.vx = this.vz = 0; if (this.downT <= 0) { ch.anim = 'stagger'; ch.actionT = 0; this.stagT = 0.4; if (this.role === 'civ' && this.state !== 'attack') this.flee(P.x, P.z); } this._syncCh(); return; }
    if (this.stagT > 0) { this.stagT -= dt; this.vx = damp(this.vx, 0, 6, dt); this.vz = damp(this.vz, 0, 6, dt); this._integrate(dt, near); this._syncCh(); return; }

    let anim = 'idle';
    switch (this.state) {
      case 'walk': {
        if (!this.block) { this._pickRoute(); }
        const d = this._moveTo(this.tx, this.tz, this.walkSpeed, dt);
        if (d < 1.0) this._nextCorner();
        anim = 'walk';
        if (near && pdist < 5 && chance(dt * 0.02)) this.say('chat');
        if (this.stateT > 1 && near) { const moved = Math.hypot(this.x - this.lastX, this.z - this.lastZ); if (moved < 0.2 * this.stateT && this.stateT > 4) { this._nextCorner(); } if (this.stateT > 4) { this.stateT = 1; this.lastX = this.x; this.lastZ = this.z; } }
        break;
      }
      case 'stand': { this.vx = damp(this.vx, 0, 10, dt); this.vz = damp(this.vz, 0, 10, dt); anim = this.idleAnim || 'idle'; if (this.faceTarget) this.yaw = dampAngle(this.yaw, Math.atan2(this.faceTarget.x - this.x, this.faceTarget.z - this.z), 6, dt); if (this.guard) this._guardLook(dt, pdist); break; }
      case 'scripted': { anim = this.idleAnim || ch.anim; this.vx = this.vz = 0; break; }
      case 'idle': { this.vx = damp(this.vx, 0, 10, dt); this.vz = damp(this.vz, 0, 10, dt); anim = this.idleAnim || 'idle'; if (this.stateT > this.idleTime) { this.setState('walk'); } break; }
      case 'flee': {
        let dx = this.x - this.fleeX, dz = this.z - this.fleeZ; const d = Math.hypot(dx, dz) || 1;
        this._moveTo(this.x + dx / d * 10, this.z + dz / d * 10, this.runSpeed, dt); anim = 'run';
        if (this.stateT > (this.fleeTime || 10) || d > 85) { this.block = null; this.setState('walk'); }
        break;
      }
      case 'cower': { anim = 'cower'; this.vx = this.vz = 0; if (this.stateT > (this.fleeTime || 6)) { this.flee(P.x, P.z, 6); } if (chance(dt * 0.25) && pdist < 6) this.say('cower'); break; }
      case 'goto': {
        const d = this._moveTo(this.tx, this.tz, this.goRun ? this.runSpeed : this.walkSpeed, dt); anim = this.goRun ? 'run' : 'walk';
        if (d < this.gotoTol || (this.stateT > 30)) { const cb = this.goCb; this.goCb = null; this.vx = this.vz = 0; this.setState('stand'); if (cb) cb(this); }
        break;
      }
      case 'follow': {
        const t = this.followTarget || P;
        if (t.inVehicle || t.vehicle) { const v = t.vehicle; if (v && pdist < 9 && v.s.kind !== 'bike') { this.enterVehicle(v, 1); return; } }
        const d = Math.hypot(t.x - this.x, t.z - this.z);
        if (d > this.followDist) { this._moveTo(t.x, t.z, d > 7 ? this.runSpeed * 1.25 : this.walkSpeed * 1.6, dt); anim = d > 7 ? 'run' : 'walk'; } else { this.vx = damp(this.vx, 0, 10, dt); this.vz = damp(this.vz, 0, 10, dt); anim = this.idleAnim || 'idle'; }
        if (d > 60 && this.persist && !G.player.interior) { const a = rand(0, TAU); this.x = t.x + Math.cos(a) * 4; this.z = t.z + Math.sin(a) * 4; this.y = M.groundHeight(this.x, this.z); }
        break;
      }
      case 'attack': anim = this._attack(dt, pdist); break;
      case 'arrest': anim = this._arrest(dt, pdist); break;
      default: break;
    }
    this._integrate(dt, near);
    if (this.dead || this.air) { this._syncCh(); return; }
    if (ch.anim !== 'punch' || ch.actionT > 0.35) ch.anim = anim;
    ch.speed = Math.hypot(this.vx, this.vz);
    this._syncCh();
  }
  _guardLook(dt, pdist) {
    if (!this.hostile) return;
    const P = G.player; if (P.dead) return;
    if (pdist < this.alertRange) { this.losT -= dt; if (this.losT <= 0) { this.losT = 0.4; const facing = Math.abs(wrapAngle(Math.atan2(P.x - this.x, P.z - this.z) - this.yaw)) < 1.9 || pdist < 7; if (facing && G.col.lineOfSight(this.x, this.y + 1.5, this.z, P.x, P.y + 1.2, P.z)) { this.attack(P); G.peds.rally(this, P); this.say(this.faction in BARKS ? this.faction : 'thug', true); if (this.onAlert) { const f = this.onAlert; this.onAlert = null; f(this); } } } }
  }
  _attack(dt, pdist) {
    const t = this.target, ch = this.ch;
    if (!t || t.dead || t.removed) { this.target = null; this.showWeapon(false); if (this.role === 'cop') { this.setState('stand'); } else if (this.persist || this.guard) this.setState('stand'); else { this.block = null; this.setState('walk'); } return 'idle'; }
    const dx = t.x - this.x, dz = t.z - this.z, d = Math.hypot(dx, dz), w = WEAPONS[this.weapon] || WEAPONS.fists;
    const want = Math.atan2(dx, dz);
    this.losT -= dt; if (this.losT <= 0) { this.losT = 0.35; this.los = d < 110 && G.col.lineOfSight(this.x, this.y + 1.5, this.z, t.x, t.y + 1.2, t.z); }
    if (w.melee) {
      this.meleeT -= dt;
      const tv = t.inVehicle ? t.vehicle : null;
      if (d > 1.35 + (tv ? tv.hw + 0.8 : 0)) { this._moveTo(t.x, t.z, this.runSpeed, dt); return 'run'; }
      this.vx = damp(this.vx, 0, 12, dt); this.vz = damp(this.vz, 0, 12, dt); this.yaw = dampAngle(this.yaw, want, 12, dt);
      if (this.meleeT <= 0) { this.meleeT = w.rate + rand(0.25, 0.7); ch.anim = 'punch'; ch.actionT = 0; ch.punchSide *= -1; if (tv) { if (tv.speed < 3 && this.role === 'cop' && G.police) G.police.tryDragOut(this, tv); else tv.damage(8); } else G.combat._meleeStrike(this, w, false); }
      return 'guard';
    }
    // ranged
    const near = 6, far = Math.min(24, w.range * 0.6);
    this.strafeT -= dt; if (this.strafeT <= 0) { this.strafeT = rand(1.2, 3); this.strafe = chance(0.5) ? 1 : -1; if (chance(0.25)) this.strafe = 0; }
    let anim = 'aim';
    if (!this.los || d > far) { if (this.holdPost && d < 45) { this.vx = damp(this.vx, 0, 10, dt); this.vz = damp(this.vz, 0, 10, dt); this.yaw = dampAngle(this.yaw, want, 10, dt); } else { this._moveTo(t.x, t.z, this.runSpeed, dt, true); anim = 'run'; } }
    else {
      const fx = dx / d, fz = dz / d, sx = -fz * this.strafe, sz = fx * this.strafe;
      let mx = sx * 1.6, mz = sz * 1.6;
      if (d < near) { mx -= fx * 2.4; mz -= fz * 2.4; }
      if (this.holdPost) { mx *= 0.3; mz *= 0.3; }
      this.vx = damp(this.vx, mx, 8, dt); this.vz = damp(this.vz, mz, 8, dt); this.yaw = dampAngle(this.yaw, want, 12, dt);
      anim = Math.hypot(mx, mz) > 0.5 ? 'strafe' : 'aim';
      ch.aimPitch = clamp(Math.atan2((t.y + 1.1) - (this.y + 1.4), d), -0.6, 0.6);
      this.fireT -= dt;
      if (this.fireT <= 0 && Math.abs(wrapAngle(want - this.yaw)) < 0.35) {
        G.combat.npcShoot(this, t, this.weapon, this.accuracy);
        if (w.auto) { if (this.burst <= 0) this.burst = randInt(3, 5); this.burst--; this.fireT = this.burst > 0 ? w.rate * 1.3 : rand(1.2, 2.4); }
        else this.fireT = w.rate * rand(2.4, 4.2);
      }
    }
    return anim;
  }
  _arrest(dt, pdist) { // police on foot trying to cuff the player
    const P = G.player; if (P.dead) { this.setState('stand'); return 'idle'; }
    const d = pdist;
    if (P.inVehicle) { const v = P.vehicle; if (d > v.hw + 1.7) { this._moveTo(v.x, v.z, this.runSpeed, dt); return 'run'; } this.vx = this.vz = 0; this.yaw = Math.atan2(v.x - this.x, v.z - this.z); if (v.speed < 2.5) G.police.tryDragOut(this, v); return 'aim'; }
    if (d > 2.2) { this._moveTo(P.x, P.z, this.runSpeed * 1.05, dt); if (d < 12 && chance(dt * 0.4)) this.say('cop'); return d < 7 ? 'run' : 'sprint'; }
    this.vx = damp(this.vx, 0, 12, dt); this.vz = damp(this.vz, 0, 12, dt); this.yaw = dampAngle(this.yaw, Math.atan2(P.x - this.x, P.z - this.z), 12, dt);
    if (G.police) G.police.arresting(this, dt);
    return 'aim';
  }
  // ---- sidewalk routine
  _corner(b, k, out) { const m = 1.9; out.x = (k === 0 || k === 3) ? b.x0 + m : b.x1 - m; out.z = (k === 0 || k === 1) ? b.z0 + m : b.z1 - m; return out; }
  _pickRoute() {
    let b = M.blockAtPos(this.x, this.z);
    if (!b) { const bi = clamp(Math.floor(this.x / M.PITCH), 0, 19), bj = clamp(Math.floor(this.z / M.PITCH), 0, 18); b = M.blockAt(bi, bj); }
    this.block = b; if (!b) { this.setState('stand'); return; }
    let best = 0, bd = Infinity;
    for (let k = 0; k < 4; k++) { this._corner(b, k, _d); const d = dist2(this.x, this.z, _d.x, _d.z); if (d < bd) { bd = d; best = k; } }
    this.wdir = chance(0.5) ? 1 : -1; this.corner = (best + (this.wdir > 0 ? 1 : 0) + 4) % 4;
    if (bd > 30) this.corner = best;
    this._setTarget();
  }
  _setTarget() { this._corner(this.block, this.corner, _d); this.tx = _d.x + rand(-0.9, 0.9); this.tz = _d.z + rand(-0.9, 0.9); this.stateT = 0; this.lastX = this.x; this.lastZ = this.z; }
  _nextCorner() {
    const b = this.block, k = this.corner;
    if (b && chance(0.38)) { // cross the street to a neighbouring block
      const bi = Math.floor((b.x0 + 20) / M.PITCH), bj = Math.floor((b.z0 + 20) / M.PITCH), bi1 = Math.floor((b.x1 - 20) / M.PITCH), bj1 = Math.floor((b.z1 - 20) / M.PITCH);
      const opts = [];
      if (k === 1 || k === 2) opts.push([bi1 + 1, k === 1 ? bj : bj1, k === 1 ? 0 : 3]); // east
      if (k === 0 || k === 3) opts.push([bi - 1, k === 0 ? bj : bj1, k === 0 ? 1 : 2]); // west
      if (k === 0 || k === 1) opts.push([k === 0 ? bi : bi1, bj - 1, k === 0 ? 3 : 2]); // north
      if (k === 2 || k === 3) opts.push([k === 3 ? bi : bi1, bj1 + 1, k === 3 ? 0 : 1]); // south
      const o = pick(opts), nb = o ? M.blockAt(o[0], o[1]) : null;
      if (nb && nb !== b && nb.special !== 'estate' && nb.special !== 'yard' && nb.special !== 'plant' && o[1] <= 18) { this.block = nb; this.corner = o[2]; this.wdir = chance(0.5) ? 1 : -1; this._setTarget(); return; }
    }
    this.corner = (k + this.wdir + 4) % 4; this._setTarget();
  }
}

export class Peds {
  constructor() { this.list = []; this.spawnT = 0; this.ambientCap = G.quality.peds; this.enabled = true; this.density = 1; }
  spawn(opts) {
    const p = new Ped(opts); this.list.push(p); G.chars.add(p.ch);
    if (opts.weapon && opts.showWeapon) p.showWeapon(true);
    return p;
  }
  // hostile / allied gunman helper
  spawnEnemy(x, z, faction = 'hale', weapon = 'pistol', opts = {}) {
    const tier = { fists: 0.3, bat: 0.3, knife: 0.3, pistol: 0.42, smg: 0.4, shotgun: 0.5, rifle: 0.55 }[weapon] ?? 0.4;
    return this.spawn({ x, z, kind: faction === 'police' ? 'cop' : faction, role: 'gang', faction, weapon, hostile: true, guard: true, persist: true, state: 'stand', accuracy: tier, health: 100, aggression: 1, courage: 1, noFlee: true, showWeapon: true, ...opts });
  }
  remove(p) { const i = this.list.indexOf(p); if (i >= 0) this.list.splice(i, 1); G.chars.remove(p.ch); p.removed = true; if (p.vehicle) { const v = p.vehicle; if (v.driver === p) v.driver = null; const k = v.passengers.indexOf(p); if (k >= 0) v.passengers.splice(k, 1); } }
  clearAround(x, z, r) { for (const p of this.list.slice()) if (!p.persist && !p.vehicle && dist2(p.x, p.z, x, z) < r) this.remove(p); }
  clearAmbient() { for (const p of this.list.slice()) if (!p.persist && !p.vehicle) this.remove(p); }
  // nearby allies of an alerted guard join the fight
  rally(src, target) { for (const p of this.list) { if (p === src || p.dead || p.faction !== src.faction || p.state === 'attack') continue; if (dist2(p.x, p.z, src.x, src.z) < 45 && (p.hostile || p.role === 'cop' || p.role === 'gang')) { p.attack(target); if (p.onAlert) { const f = p.onAlert; p.onAlert = null; f(p); } } } }
  alarm(x, z, radius, kind, source) {
    const P = G.player, byPlayer = source === P || source === 'player';
    for (const p of this.list) {
      if (p.dead || p.vehicle || p.air) continue;
      const d = dist2(p.x, p.z, x, z); if (d > radius) continue;
      if (p.role === 'civ' && p.state !== 'attack' && p.state !== 'scripted' && p.state !== 'follow') {
        if (kind === 'body' && d > 12) continue;
        if (p.state === 'flee' || p.state === 'cower') continue;
        if (byPlayer && p.weapon !== 'fists' && p.aggression > 0.6 && kind === 'gunfire' && d < 25) { p.attack(P); p.say('thug', true); continue; }
        if (d < 9 && p.courage < 0.35 && kind !== 'body') { p.cower(); p.say('cower'); } else { p.flee(x, z); if (chance(0.35)) p.say(kind === 'body' ? 'dead' : 'flee'); }
      } else if (p.guard && p.hostile && p.state === 'stand' && byPlayer && d < 55 && kind !== 'body') { p.attack(P); if (p.onAlert) { const f = p.onAlert; p.onAlert = null; f(p); } }
    }
    if (G.traffic) G.traffic.alarm(x, z, radius * 0.8, kind);
    if (G.police && source && source !== P && source !== 'player' && source.faction && source.faction !== 'police' && kind === 'gunfire') G.police.noteCriminal(source);
  }
  onHorn(v) { for (const p of this.list) { if (p.dead || p.vehicle || p.role !== 'civ') continue; const dx = p.x - v.x, dz = p.z - v.z; if (dx * dx + dz * dz > 144) continue; const f = dx * Math.sin(v.yaw) + dz * Math.cos(v.yaw); if (f > 0 && p.state === 'walk') { p.avoidT = 0.9; p.avoidDir = ((dx * Math.cos(v.yaw) - dz * Math.sin(v.yaw)) > 0) ? -1 : 1; p.speedMul = 1.8; setTimeout(() => { p.speedMul = 1; }, 1500); if (chance(0.3)) p.say('horn'); } } }
  ejectDriver(v, byPlayer) {
    const d = v.driver; if (!d || d === 'player') return null;
    const dead = d.dead;
    d.leaveVehicle(1);
    if (dead) { d.ch.anim = 'dead'; d.deadT = 0; return d; }
    d.ch.anim = 'stagger'; d.ch.actionT = 0; d.stagT = 0.5;
    if (byPlayer) {
      if (d.role === 'cop') { d.attack(G.player); }
      else if (d.aggression > 0.75 || d.role === 'gang') { d.attack(G.player); d.say('fight', true); }
      else { d.flee(v.x, v.z); d.say('jack', true); }
    }
    return d;
  }
  // push a moving circle (the player) out of people; shove them a little
  pushApart(p, r, self) {
    const spd = self.speed;
    for (const o of this.list) {
      if (o.dead || o.vehicle || o.air) continue;
      const dx = p.x - o.x, dz = p.z - o.z, rr = r + o.radius, d2 = dx * dx + dz * dz;
      if (d2 >= rr * rr || d2 < 1e-6 || Math.abs(o.y - self.y) > 1.5) continue;
      const d = Math.sqrt(d2), push = rr - d;
      p.x += dx / d * push * 0.6; p.z += dz / d * push * 0.6; o.x -= dx / d * push * 0.4; o.z -= dz / d * push * 0.4;
      if (spd > 4.5 && o.role === 'civ' && o.state === 'walk') { o.ch.anim = 'stagger'; o.ch.actionT = 0; o.stagT = 0.4; o.vx = -dx / d * 2; o.vz = -dz / d * 2; o.say('bump'); }
    }
  }
  nearest(x, z, maxD, filter) { let b = null, bd = maxD * maxD; for (const p of this.list) { if (filter && !filter(p)) continue; const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < bd) { bd = d; b = p; } } return b; }

  _spawnAmbient() {
    const P = G.player, cam = G.cam;
    const bi0 = Math.floor(P.x / M.PITCH), bj0 = Math.floor(P.z / M.PITCH);
    for (let tries = 0; tries < 6; tries++) {
      const b = M.blockAt(bi0 + randInt(-1, 1), bj0 + randInt(-1, 1));
      if (!b || b.special === 'estate' || b.special === 'yard' || b.special === 'plant' || b.district.id === 'AIRPORT' && b.special !== 'terminal') continue;
      // a point on the sidewalk ring
      const side = randInt(0, 3), t = Math.random(), m = 1.9;
      let x, z;
      if (side === 0) { x = b.x0 + m + t * (b.x1 - b.x0 - 2 * m); z = b.z0 + m; } else if (side === 2) { x = b.x0 + m + t * (b.x1 - b.x0 - 2 * m); z = b.z1 - m; } else if (side === 3) { x = b.x0 + m; z = b.z0 + m + t * (b.z1 - b.z0 - 2 * m); } else { x = b.x1 - m; z = b.z0 + m + t * (b.z1 - b.z0 - 2 * m); }
      const d = dist2(x, z, P.x, P.z); if (d < 34 || d > 115) continue;
      const fx = Math.sin(cam.yaw), fz = Math.cos(cam.yaw), dot = ((x - P.x) * fx + (z - P.z) * fz) / d;
      if (d < 62 && dot > 0.25) continue;
      if (G.col.pointBlocked(x, z, 0.4)) continue;
      const dist = b.district.id, hour = G.sky ? G.sky.hour : 12;
      let kind = pick(KIND_BY_DISTRICT[dist] || ['civ']);
      if (dist === 'AZURE' && (hour > 20 || hour < 4)) kind = 'club';
      const o = { x, z, kind, role: 'civ', state: 'walk' };
      const r = Math.random();
      if (dist === 'NARROWS' && r < 0.14) { o.kind = 'poor'; o.weapon = chance(0.45) ? 'pistol' : chance(0.5) ? 'knife' : 'bat'; o.aggression = rand(0.55, 1); o.courage = 1; o.cash = randInt(60, 220); }
      else if ((dist === 'CROWN' || dist === 'MIDTOWN' || dist === 'AZURE') && r < 0.035) { o.kind = 'cop'; o.role = 'cop'; o.faction = 'police'; o.weapon = 'pistol'; o.health = 110; o.accuracy = 0.45; o.beat = true; }
      else if (r > 0.86) { o.state = 'idle'; o.anim = pick(['phone', 'smoke', 'lean', 'talk', 'idle']); }
      const p = this.spawn(o);
      if (o.state === 'idle') { p.idleTime = rand(12, 40); }
      if (o.beat) p.walkSpeed = 1.3;
      return;
    }
  }

  update(dt) {
    const P = G.player, L = this.list;
    // population control
    this.spawnT -= dt;
    if (this.enabled && this.spawnT <= 0 && !P.interior) {
      this.spawnT = 0.25;
      let ambient = 0; for (const p of L) if (!p.persist && !p.vehicle) ambient++;
      const hour = G.sky ? G.sky.hour : 12, rain = G.sky ? G.sky.w.rain : 0;
      const d = M.districtAt(P.x, P.z), did = d ? d.id : '';
      let dens = (hour > 7 && hour < 21 ? 1 : hour >= 21 || hour < 2 ? 0.55 : 0.3) * (1 - rain * 0.5) * this.density;
      if (did === 'AZURE' && (hour >= 20 || hour < 3)) dens = Math.max(dens, 0.9);
      if (did === 'IRONSIDE' || did === 'DOCKS' || did === 'VISTA' || did === 'EASTBROOK') dens *= 0.55; if (did === 'AIRPORT') dens *= 0.4;
      if (ambient < this.ambientCap * dens) this._spawnAmbient();
    }
    const cyaw = G.cam ? G.cam.yaw : 0, fx = Math.sin(cyaw), fz = Math.cos(cyaw);
    for (let i = L.length - 1; i >= 0; i--) {
      const p = L[i];
      const dx = p.x - P.x, dz = p.z - P.z, d = Math.hypot(dx, dz);
      if (p.remove) { this.remove(p); continue; }
      if (!p.persist && !p.vehicle) {
        if (d > 150 || (d > 95 && (dx * fx + dz * fz) < 0) || (p.dead && p.deadT > 40 && d > 30) || (p.dead && p.deadT > 120)) { this.remove(p); continue; }
        if (P.interior && d > 60) { this.remove(p); continue; }
      } else if (p.dead && p.persist && p.deadT > 60 && d > 60 && !p.keepBody) { this.remove(p); continue; }
      p.update(dt, d < 75, d);
    }
  }
}
