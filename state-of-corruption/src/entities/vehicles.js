// Vehicles: damage, AI-facing state and instanced rendering. Near the player every car is a rigid body (vehphys.js on
// the engine in src/engine/physics.js); far traffic keeps the light kinematic lane model below.
import * as THREE from 'three';
import { G } from '../g.js';
import { clamp, damp, sign, obbOverlap, closestOnObb, pick, rand, TAU } from '../util.js';
import { VT, buildVehicleGeometry, wheelGeometry, hubGeometry, paintVehicleAtlas, paintTreadNormal, paintLiveryAtlas, modPartGeometry, neonGeometry, occupantGeometry, randomMods, RIMS, FINISHES, LIVERIES, MOD_SLOTS, BURN_T } from './vehicleTypes.js';
export { MOD_SLOTS, randomMods } from './vehicleTypes.js';
import { groundHeight, isWater, WATER_Y, surfaceAt } from '../world/map.js';
import { TEX } from '../world/textures.js';
import { installPhysics } from './physapi.js';
import { bikeUpright } from './vehphys.js';
import { PropPhysics } from '../world/propphys.js';

const CAP = 30, MAXV = 100;
const _pmL = new THREE.Matrix4(), _frL = new THREE.Frustum(), _spL = new THREE.Sphere();
const GEAR_F = [0, 0.17, 0.33, 0.52, 0.74, 1.02];
const _o = { nx: 0, nz: 0, depth: 0 }, _cp = { x: 0, z: 0, inside: false, lf: 0, lr: 0 };
const _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _m3 = new THREE.Matrix4(), _m2b = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _c = new THREE.Color(), _c2 = new THREE.Color();
let NEXT_ID = 1;
// lateral tyre force: linear up to the peak slip angle, then a sliding plateau a little below it
// (so a drift holds, and grip comes back as the car straightens)
// TUNE: performance-upgrade multipliers from game/tuning.js (v.tune = { power, topSpeed, gearShift, brake, grip, susp, armour,
// bulletproofTyres, ride }); a missing v.tune or field reads as 1 (ride as 0). Kept to a few marked reads so a new physics model can map them.
const tn = (v, k) => { const t = v.tune; return t && t[k] != null ? t[k] : 1; };
function tyre(al, m, pk) { const x = Math.abs(al) / pk; const f = x < 1 ? x : x < 1.6 ? 1 - (x - 1) * 0.18 : 0.89; return -Math.sign(al) * f * m; }

export class Vehicle {
  constructor(type, x, z, yaw, color) {
    const s = this.s = VT[type]; this.type = type; this.id = NEXT_ID++;
    this.x = x; this.z = z; this.y = groundHeight(x, z); this.yaw = yaw; this.pitch = 0; this.roll = 0;
    this.vx = 0; this.vz = 0; this.vy = 0; this.angVel = 0; this.steer = 0; this.vf = 0; this.vl = 0; this.speed = 0;
    this.throttle = 0; this.steerIn = 0; this.brakeIn = 0; this.handbrake = false;
    this.onGround = true; this.airTime = 0; this.lastAir = 0; this.jumpFrom = null;
    this.health = s.health; this.maxHealth = s.health; this.dead = false; this.burning = 0; this.exploded = false;
    this.color = color ?? pick(s.colors); this.char = 0;
    this.driver = null; this.isPlayer = false; this.ai = null; this.owner = 'traffic'; this.passengers = [];
    this.awake = true; this.parked = false; this.locked = false; this.persist = false; this.mission = false;
    this.lights = false; this.siren = false; this.braking = false; this.hornT = 0;
    this.wheelSpin = 0; this.slip = 0; this.screech = 0; this.rpm = 0.2; this.gear = 1;
    this.crushF = 0; this.crushR = 0; this.bodyRoll = 0; this.bodyPitch = 0; this.susp = 0;
    this.inWater = false; this.waterT = 0; this.lastHitT = -10; this.lastHitBy = null; this.stuckT = 0; this.removeT = 0;
    this.hw = s.hw; this.hl = s.hl; this.mass = s.mass; this.smokeT = 0; this.engineOn = true; this.tireBurst = 0;
    this.age = 0; this.dist = 0; this.wantedCrime = false; this.groundVy = 0; this.stillT = 0;
    this.pitchV = 0; this.rollV = 0; this.stunT = 0; this.lift = 0; this.wheelie = 0; this.ax = 0; this.lockT = 0;
    // full orientation (chassis), per-wheel grip multiplier (0..1, set by tyre damage) and tyre state (0 intact, 1 flat, 2 rim)
    this.q = new THREE.Quaternion().setFromEuler(_e.set(0, yaw, 0)); this.wheelGrip = s.kind === 'bike' ? [1, 1] : [1, 1, 1, 1]; this.tyreState = s.kind === 'bike' ? [0, 0] : [0, 0, 0, 0];
    this.ph = null; // rigid-body state while simulated (vehphys.js)
  }
  get dynamic() { return !!(this.ph && this.ph.on); }
  get fx() { return Math.sin(this.yaw); }
  get fz() { return Math.cos(this.yaw); }
  kmh() { return Math.abs(this.vf) * 3.6; }
  // world position of a local offset (lx = left, lz = forward)
  local(lx, lz, out) { const c = Math.cos(this.yaw), s = Math.sin(this.yaw); out.x = this.x + lx * c + lz * s; out.z = this.z - lx * s + lz * c; return out; }
  doorPos(side, out) { return this.local(side * (this.hw + 0.75), this.s.kind === 'bike' ? 0 : 0.1, out); } // side: +1 = left (driver)
  wake() { this.awake = true; this.parked = false; }

  // A job's own car, parked and waiting to be taken (the blue Atlas in the middle of the yard you have to shoot your way
  // into): crossfire marks it but does not write it off before anybody has sat in it.
  get kept() { return this.mission && !this.hadDriver && !this.ridden && !this.fair; }
  damage(amount, by = null, isBullet = false) {
    if (this.dead || this.exploded) return;
    if (this.kept) amount = Math.min(amount * (isBullet ? 0.08 : 0.2), Math.max(0, this.health - this.maxHealth * 0.55));
    if (this.s.armored) amount *= isBullet ? 0.25 : 0.5;
    amount /= tn(this, 'armour'); // TUNE: armour plating
    if (this.invincible) return;
    const crit = this.maxHealth * 0.2, was = this.health;
    this.health -= amount; this.lastHitT = G.time; if (by) this.lastHitBy = by;
    if (was > crit && this.health <= crit) this.critT = G.time; // the moment it became critical (crashDamage)
    if (this.health <= 0) { this.health = 0; this.ignite(); }
  }
  // ---- how far gone the car is, and the stages a driver can read ----
  // cond(): 1 new .. 0 done for: the worse of the body and (once it has been shot at) the engine.
  // stage(): 0 sound, 1 a wisp of smoke (below 70 %), 2 smoking and down on power (below 45 %), 3 critical: black
  // smoke, a third of the power gone, the next hard knock sets it alight (below 20 %), 4 on fire: BURN_T seconds left.
  cond() { const hr = this.health / this.maxHealth, e = this.wd ? this.wd.engine : 1; return Math.max(0, Math.min(hr, e)); }
  stage() { if (this.burning > 0) return 4; const c = this.cond(); return c > 0.7 ? 0 : c > 0.45 ? 1 : c > 0.2 ? 2 : 3; }
  fuse() { return this.burning > 0 ? Math.max(0, BURN_T - this.burning) : -1; } // seconds until a burning car goes up
  fuseK() { return this.burning > 0 ? clamp(1 - this.burning / BURN_T, 0, 1) : 0; } // the same as a fraction of the whole fuse
  ignite(by = null) { if (this.kept) return; if (this.dead || this.exploded || this.invincible || this.burning > 0) return; this.burning = 0.01; if (by) this.lastHitBy = by; }
  // A crash can wreck a car but cannot set a sound one alight: one hit takes it down to critical at most (8 % left), and
  // for a moment after it turns critical the same pile-up cannot finish it. The fire always follows a stage the driver
  // has seen. (Bullets, explosions and petrol go through damage() / ignite() and are not softened.)
  crashDamage(amount, by = null) {
    if (this.dead || this.exploded) return;
    const M = this.maxHealth;
    if (this.health > M * 0.2) amount = Math.min(amount, this.health - M * 0.08);
    else if (G.time - (this.critT ?? -9) < 1.5) amount = Math.min(amount, this.health - M * 0.03);
    if (amount > 0) this.damage(amount, by);
  }
  explode() {
    if (this.exploded) return;
    this.exploded = true; this.dead = true; this.engineOn = false; this.burning = 0; this.char = 1; this.siren = false; this.lights = false;
    if (G.phys) { // the blast lifts the wreck from underneath, off centre, so it tumbles
      const m = this.mass * 1000, b = G.phys.bodyOf(this);
      if (b) G.phys.impulse(this, rand(-0.8, 0.8) * m, 7.5 * m, rand(-0.8, 0.8) * m, b.x + b.r0 * rand(-0.7, 0.7) + b.r2 * rand(-1, 1), b.y - 0.3, b.z + b.r6 * rand(-0.7, 0.7) + b.r8 * rand(-1, 1));
    } else { this.vy = 6; this.onGround = false; this.angVel += rand(-2, 2); }
    if (G.combat) G.combat.explosion(this.x, this.y + 0.8, this.z, 9, 260, this.lastHitBy, this);
    this.removeT = 70;
    if (this.ai && this.ai.onDestroyed) this.ai.onDestroyed();
    if (G.vehicles.onDestroyed) G.vehicles.onDestroyed(this);
  }
  impact(imp, cx, cz, other) {
    if (imp < 2.2) return;
    const arm = this.tune && this.tune.armour > 0 ? this.tune.armour : 1; // mod-shop armour divides crash damage and crush
    const dmg = Math.pow(imp - 2, 1.45) * 5.5 * (other && other.mass ? clamp(other.mass / this.mass, 0.4, 1.6) : 1) / arm;
    this.crashDamage(dmg, other && other.isPlayer ? 'player' : null);
    const lf = (cx - this.x) * this.fx + (cz - this.z) * this.fz;
    if (lf > 0) this.crushF = Math.min(1, this.crushF + imp * 0.012 / arm); else this.crushR = Math.min(1, this.crushR + imp * 0.012 / arm);
    if (G.audio) G.audio.playAt(imp > 9 ? 'crash' : 'bump', cx, this.y + 0.6, cz, clamp(imp / 18, 0.15, 1));
    if (G.particles && imp > 5) { G.particles.burst('spark', cx, this.y + 0.6, cz, Math.min(14, 3 + imp * 0.6), 5); if (imp > 10) G.particles.burst('debris', cx, this.y + 0.7, cz, 6, 6); }
    if (this.isPlayer && G.cam) G.cam.shake(clamp(imp / 30, 0.05, 0.7));
    if (this.isPlayer && G.rumble) G.rumble.crash(imp); // controller rumble
    // a hard hit unsettles the chassis: less grip, no stability help, so the car spins and slides for a moment
    const st0 = this.isPlayer || (other && other.isPlayer) ? 7 : 11; // AI-on-AI scrapes shouldn't turn into pile-ups
    if (imp > st0) { this.stunT = Math.max(this.stunT || 0, clamp((imp - st0 + 1) * (this.dynamic ? 0.1 : 0.07), 0, this.dynamic ? 1.8 : 1.3)); if (!this.dynamic) { this.rollV += (Math.random() - 0.5) * clamp(imp * 0.05, 0, 1); this.pitchV += clamp(imp * 0.03, 0, 0.6) * (lf > 0 ? 1 : -1); } }
    if (this.ai && this.ai.onHit) this.ai.onHit(imp, other);
  }

  update(dt) {
    const s = this.s;
    this.age += dt;
    if (this.hornT > 0) this.hornT -= dt;
    if (this.ph && this.ph.on) { this._updateDyn(dt); return; }
    if (this.tumble && G.destruction && G.destruction.tumbleStep(this, dt)) return; // [destruction] a wreck rolling over (fallback until G.phys)
    if (!this.awake) { this.speed = 0; this.vf = 0; this.slip = 0; this.screech = 0; return; }
    let fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    const surf = surfaceAt(this.x, this.z);
    const wet = G.sky ? G.sky.wetness : 0;
    const mu = (surf === 2 ? 0.62 : surf === 3 ? 0.72 : 1) * (1 - wet * 0.18);
    let thr = this.engineOn && !this.dead ? this.throttle : 0;
    const steerIn = this.dead ? 0 : this.steerIn;
    const cnd = this.cond(), dmgK = cnd < 0.2 ? 0.62 : cnd < 0.45 ? 0.85 : 1;
    if (this.inWater) { thr = 0; }
    this.speed = Math.hypot(this.vx, this.vz);
    if (this.stunT > 0) this.stunT -= dt;

    if (this.onGround && !this.inWater) {
      // the player's car runs at a fine fixed step (tyre forces are stiff); traffic needs less
      if (this.isPlayer) { const n = Math.min(8, Math.ceil(dt / (1 / 120))), h = dt / n; for (let i = 0; i < n; i++) this._drive(h, thr, steerIn, mu, surf, dmgK); }
      else this._driveKin(dt, thr, steerIn, mu, surf, dmgK); // traffic keeps the handling its AI was tuned on
      fx = Math.sin(this.yaw); fz = Math.cos(this.yaw);
      const vf = this.vf, spd = this.speed;
      // ---- visual body: pitch (squat / dive) and roll on springs, so the car settles with a little overshoot
      const bike = s.kind === 'bike';
      const K = bike ? 90 : 120, C = bike ? 9 : 7.5;
      const soft = clamp(0.75 + (s.H - 1.3) * 0.55 + (s.kind === 'box' ? 0.15 : 0), 0.6, 1.5) / (tn(this, 'susp') ** 2); // tall vans and SUVs wallow, supercars sit flat; TUNE: stiffer suspension rolls less
      let pT = clamp(-this.ax * (bike ? 0.004 : 0.0045 * soft), -0.06, 0.06);
      // motorbike wheelie: full throttle off the line lifts the front wheel
      if (bike) { const wh = this.throttle > 0.85 && vf > 1.5 && vf < 17 && this.ax > 4 && !this.handbrake ? clamp((17 - vf) / 12, 0, 1) * (this.wheelieIn ? 0.46 : 0.07) : 0; this.wheelie = damp(this.wheelie || 0, wh, wh > (this.wheelie || 0) ? 2.2 : 4, dt); pT -= this.wheelie; }
      this.pitchV += ((pT - this.bodyPitch) * K - this.pitchV * C) * dt; this.bodyPitch += this.pitchV * dt;
      const lat = vf * this.angVel; // centripetal acceleration (left turn positive)
      const rT = bike ? clamp(-Math.atan2(lat, 9.81) * 0.8, -0.62, 0.62) : clamp(lat * 0.0052 * soft, -0.11, 0.11);
      if (bike) this.bodyRoll = damp(this.bodyRoll, rT, 7, dt);
      else { this.rollV += ((rT - this.bodyRoll) * 95 - this.rollV * 7) * dt; this.bodyRoll += this.rollV * dt; }
      this.bodyPitch = clamp(this.bodyPitch, -0.6, 0.15); this.bodyRoll = clamp(this.bodyRoll, -0.75, 0.75);
      const spin = s.rwd && thr > 0.9 && vf >= 0 && vf < 5 && s.accel > 9;
      this.wheelSpin += (spin ? 30 : vf / s.wr) * dt;
      // tyre noise: real slide angle, hard braking, wheelspin
      const sl = Math.abs(this.vl), sliding = sl > s.slip * 0.55 || (this.handbrake && spd > 4);
      this.screech = damp(this.screech, sliding && sl > 1.6 || spin || (this.braking && this.brakeIn > 0.9 && spd > 14) || (this.lockT > 0 && spd > 8) ? clamp(sl / 7 + (spin ? 0.6 : 0) + (this.lockT > 0 ? 0.4 : 0), 0.25, 1) : 0, 12, dt);
      this.slip = sl;
      if (thr === 0 && this.steerIn === 0 && spd < 0.02 && Math.abs(this.angVel) < 0.01 && !this.isPlayer && !this.ai) { this.stillT = (this.stillT || 0) + dt; if (this.stillT > 1.5) { this.awake = false; this.vx = this.vz = 0; } } else this.stillT = 0;
    } else {
      this.yaw += this.angVel * dt; this.angVel *= Math.exp(-0.4 * dt);
      this.vf = this.vx * fx + this.vz * fz; this.screech = 0; this.braking = false;
      this.wheelSpin += (thr > 0 ? 40 : this.vf / s.wr) * dt;
      if (this.inWater) { const k = Math.exp(-2.2 * dt); this.vx *= k; this.vz *= k; }
      // in the air: the body pitches with the throttle a touch (rev = nose up), like a game should
      if (!this.inWater) { this.bodyPitch = damp(this.bodyPitch, clamp(-thr * 0.05, -0.05, 0.05), 3, dt); this.pitchV = 0; this.rollV = 0; this.bodyRoll = damp(this.bodyRoll, 0, 3, dt); }
      this.x += this.vx * dt; this.z += this.vz * dt;
    }
    this.dist += this.speed * dt;
    fx = Math.sin(this.yaw); fz = Math.cos(this.yaw);
    // ---- ground following / flight
    const hF = groundHeight(this.x + fx * s.wb * 0.5, this.z + fz * s.wb * 0.5), hR = groundHeight(this.x - fx * s.wb * 0.5, this.z - fz * s.wb * 0.5);
    const gh = Math.max((hF + hR) / 2, Math.min(hF, hR));
    const water = gh < WATER_Y - 0.9; // deep enough to flood the engine
    const lift = s.kind === 'bike' ? Math.max(0, Math.sin(-this.bodyPitch) * s.wb * 0.5) : 0; // a wheelie pivots on the rear tyre
    if (this.onGround) {
      const y0 = this.y - (this.lift || 0);
      if (gh < y0 - 0.42) {
        this.onGround = false; this.vy = this.groundVy; this.airTime = 0; this.jumpFrom = { x: this.x, z: this.z };
      } else {
        const ny = y0 + (gh - y0) * Math.min(1, dt * 26);
        this.y = ny + lift; this.lift = lift;
        this.groundVy = clamp(this.vf * (hF - hR) / s.wb, -4, 14);
        const tp = Math.atan2(hF - hR, s.wb); this.pitch = damp(this.pitch, -tp + (this.tyrePitch || 0), 14, dt); // [destruction] tyrePitch/tyreRoll: a flat corner sits low
        const lx = fz, lz = -fx, hL = groundHeight(this.x + lx * this.hw * 0.8, this.z + lz * this.hw * 0.8), hRt = groundHeight(this.x - lx * this.hw * 0.8, this.z - lz * this.hw * 0.8);
        this.roll = damp(this.roll, -clamp(Math.atan2(hRt - hL, this.hw * 1.6), -0.3, 0.3) + (this.tyreRoll || 0), 12, dt);
        // kerbs and broken ground: a wheel that drops or climbs kicks the suspension
        if (this.isPlayer || this.speed > 3 && this._d2 !== undefined && this._d2 < 900) this._bumps(hF, hR, hL, hRt, dt); // traffic: visual only
        if (gh < WATER_Y - 0.15 && this.speed > 3 && G.particles && Math.random() < dt * 20) G.particles.burst('splash', this.x + fx * this.hl * 0.6, WATER_Y + 0.05, this.z + fz * this.hl * 0.6, 3, 3);
        if (gh < WATER_Y - 0.15) { const k = Math.exp(-1.2 * dt); this.vx *= k; this.vz *= k; }
      }
      if (water) this.enterWater();
    } else {
      this.vy -= 21 * dt; this.y += this.vy * dt; this.airTime += dt; this.lift = 0;
      this.pitch = damp(this.pitch, 0.12, 0.8, dt);
      if (water && this.y <= WATER_Y) {
        if (!this.inWater) this.enterWater();
        this.vy = damp(this.vy, -0.8, 5, dt);
        const floor = Math.max(gh, WATER_Y - 2.4); if (this.y < floor) { this.y = floor; this.vy = 0; }
      } else if (this.y <= gh) {
        this.y = gh; const imp = -this.vy; this.vy = 0; this.onGround = true; this.lastAir = this.airTime; this.landedT = G.time;
        if (imp > 7.5) { this.impact((imp - 4) * 1.1, this.x, this.z, null); }
        else if (imp > 3 && G.audio) G.audio.playAt('bump', this.x, this.y, this.z, clamp(imp / 12, 0.2, 0.8));
        // landing compression: the nose dips on the springs and bounces back
        this.pitchV += clamp(imp * 0.09, 0, 1.4) * (this.pitch > 0.05 ? 1 : 0.6); this.rollV += (Math.random() - 0.5) * clamp(imp * 0.03, 0, 0.4);
        if (this.airTime > 0.6 && imp > 5) this.stunT = Math.max(this.stunT || 0, 0.25); // a big landing unsettles the car
        this.inWater = false;
      }
    }
    if (this.inWater) { this.waterT += dt; if (this.waterT > 1.6 && this.engineOn) { this.engineOn = false; } if (this.waterT > 12 && !this.isPlayer) this.removeT = 0.01; }
    // ---- static world collisions
    this._collideWorld();
    // ---- gears / rpm for audio
    const av = Math.abs(this.vf), top = s.top * tn(this, 'topSpeed'); // TUNE
    let g = 1; while (g < 5 && av > GEAR_F[g] * top * 0.96) g++;
    this.gear = g;
    const lo = GEAR_F[g - 1] * top * 0.8, hi = GEAR_F[g] * top;
    this.rpm = damp(this.rpm, clamp(0.22 + 0.78 * (av - lo) / (hi - lo), 0.18, 1) * (0.75 + 0.25 * Math.abs(thr)) + (!this.onGround && thr > 0 ? 0.3 : 0) + (this.screech > 0.5 && thr > 0.5 ? 0.12 : 0), 7, dt);
    // ---- damage states
    // (the fire's fuse is counted in one place for every car, whatever it is doing: Vehicles.update)
    if (this.removeT > 0) { this.removeT -= dt; if (this.removeT <= 0) this.remove = true; }
  }
  // per frame while a rigid body (the motion itself is stepped in vehphys.js): timers, water, fire
  _updateDyn(dt) {
    if (this.stunT > 0) this.stunT -= dt;
    this.dist += this.speed * dt;
    const ph = this.ph;
    if (this.inWater) { this.waterT += dt; if (this.waterT > 1.6 && this.engineOn) { this.engineOn = false; } if (this.waterT > 12 && !this.isPlayer) this.removeT = 0.01; if (ph.waterT <= 0 && ph.nGround >= 3) this.inWater = false; }
    if (ph.S.bike && ph.down && this.driver && ph.downT > 0.5) bikeUpright(this);
    this.wheelSpin = ph.w[ph.w.length - 1].rot;
    // (the fire's fuse is counted in one place for every car, whatever it is doing: Vehicles.update)
    if (this.removeT > 0) { this.removeT -= dt; if (this.removeT <= 0) this.remove = true; }
  }
  // One driving step on the ground: a two-axle tyre model with weight transfer and friction circles.
  // The player gets the raw car (drifts, countersteer, power oversteer on rear-drive cars); traffic and the AI get
  // a stability system that holds the yaw rate near what the steering asks for, so their lane-following stays tidy.
  _drive(h, thr, steerIn, mu, surf, dmgK) {
    const s = this.s, bike = s.kind === 'bike';
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), lx = fz, lz = -fx; // lx,lz = left
    let vf = this.vx * fx + this.vz * fz, vl = this.vx * lx + this.vz * lz;
    const spd = Math.hypot(vf, vl), avf = Math.abs(vf);
    const stun = this.stunT > 0 ? clamp(this.stunT / 0.8, 0, 1) : 0;
    const hb = this.handbrake && spd > 1.5;
    // ---- steering: speed-sensitive lock, a rate-limited rack, and extra lock while the tail is out (so you can catch it)
    const beta = avf > 2 ? Math.atan2(vl, avf) : 0;
    let steerMax = s.steer / (1 + (spd / (bike ? 26 : 20)) * (spd / (bike ? 26 : 20)) * 1.15);
    steerMax = Math.max(steerMax, Math.min(s.steer * 0.85, Math.abs(beta) * 0.9 + 0.04));
    const tgt = steerIn * steerMax;
    this.steer = damp(this.steer, tgt, Math.abs(tgt) > Math.abs(this.steer) && Math.sign(tgt) === Math.sign(this.steer || tgt) ? (this.isPlayer ? 6.5 : 9) : 11, h);
    // ---- longitudinal: engine, brakes, drag (same curves the traffic AI was tuned on)
    let acc = 0;
    const tPow = tn(this, 'power'), tGear = tn(this, 'gearShift'), tBrk = s.brake * tn(this, 'brake'); // TUNE: engine, transmission, brakes
    const top = s.top * tn(this, 'topSpeed') * (surf === 2 ? 0.6 : surf === 3 ? 0.75 : 1) * (this.tyreTop ?? 1); // [destruction] blown tyres cap the speed
    if (thr > 0) {
      if (vf < -0.8) acc = tBrk * thr;
      else { const r = clamp(vf / top, 0, 1.2), rr = Math.min(1, r); acc = s.accel * tPow * (1 + (tGear - 1) * 4 * rr * (1 - rr)) * thr * Math.max(0, 1 - r * r * 0.92) * dmgK * (0.55 + 0.45 * mu); if (vf < 6) acc *= 0.82 + 0.18 * (vf / 6); }
    } else if (thr < 0) {
      if (vf > 0.8) acc = tBrk * thr * mu;
      else { const r = clamp(-vf / (s.top * 0.3), 0, 1); acc = s.accel * 0.75 * thr * (1 - r * r) * dmgK; }
    }
    const braking = (thr < 0 && vf > 0.8) || (thr > 0 && vf < -0.8);
    if (this.brakeIn > 0 && avf > 0.05) acc -= Math.sign(vf) * tBrk * this.brakeIn * mu;
    acc -= vf * Math.abs(vf) * s.drag;
    acc -= Math.sign(vf) * (thr === 0 ? 1.5 : 0.25) * Math.min(1, avf);
    if (hb) acc -= Math.sign(vf) * tBrk * 0.42 * Math.min(1, avf * 0.5);
    if (this.parked) acc -= Math.sign(vf) * 8 * Math.min(1, avf);
    this.braking = braking || this.brakeIn > 0.1 || this.handbrake;
    // weight transfer: braking loads the nose, acceleration the tail (also drives the body pitch)
    this.ax = damp(this.ax || 0, acc, 10, h);
    const wt = clamp(this.ax / 9.81 * 0.42 / tn(this, 'susp'), -0.32, 0.32); // + = rearward; TUNE: lower, stiffer suspension shifts less weight
    // ---- tyres
    const a = s.wb * 0.5, b = s.wb * 0.5, kz2 = (s.L * s.L + s.W * s.W) / 12 * (bike ? 0.8 : 1.15);
    const muTot = s.gripG * tn(this, 'grip') * mu * (1 - stun * 0.45) * (this.tireBurst ? 0.7 : 1); // TUNE: grip
    let muF = muTot * 0.5 * (1 - wt), muR = muTot * 0.5 * (1 + wt);
    const WG = this.wheelGrip; if (WG) { const gF = WG.length >= 4 ? (WG[0] + WG[1]) * 0.5 : WG[0], gR = WG.length >= 4 ? (WG[2] + WG[3]) * 0.5 : WG[WG.length - 1]; muF *= gF; muR *= gR; } // [destruction] per-wheel grip (0..1)
    // friction circle: drive and brake forces use up grip the corner would want
    const driveF = s.rwd ? 0 : 0.6, axAbs = Math.abs(acc);
    const axR = axAbs * (acc > 0 ? 1 - driveF : 0.4), axF = axAbs * (acc > 0 ? driveF : 0.6);
    muR = Math.sqrt(Math.max(muR * muR * 0.05, muR * muR - axR * axR * 0.25));
    muF = Math.sqrt(Math.max(muF * muF * 0.05, muF * muF - axF * axF * 0.25));
    if (hb) muR *= bike ? 0.78 : 0.36 + clamp((s.wb - 2.5) * 0.1, -0.05, 0.08) * -1; // rear wheels locked: the tail comes round (a bike just scrubs)
    if (this.parked) { muF *= 2; muR *= 2; }
    let fyF = 0, fyR = 0;
    if (spd > 0.3) {
      const vfa = Math.max(avf, 2.5), dir = vf >= 0 ? 1 : -1;
      const aF = Math.atan2(vl + this.angVel * a, vfa) - this.steer * dir, aR = Math.atan2(vl - this.angVel * b, vfa);
      const pkF = 0.13, pkR = bike ? 0.13 : 0.11;
      fyF = tyre(aF, muF, pkF); fyR = tyre(aR, muR, pkR);
      // never apply more sideways impulse than it takes to stop that axle sliding (keeps a coarse step stable)
      const mF = 1 / (1 + a * a / kz2), mR = 1 / (1 + b * b / kz2);
      const vF = vl + this.angVel * a, vR = vl - this.angVel * b;
      if (Math.abs(fyF * h) > Math.abs(vF) * mF * 1.1 && fyF * vF < 0) fyF = -vF * mF * 1.1 / h;
      if (Math.abs(fyR * h) > Math.abs(vR) * mR * 1.1 && fyR * vR < 0) fyR = -vR * mR * 1.1 / h;
    }
    const cs = Math.cos(this.steer), sn = Math.sin(this.steer);
    // lateral and yaw from the tyres; the front force also has a component along the car
    const ay = fyF * cs + fyR, axTy = -fyF * sn;
    let wAcc = (a * fyF * cs - b * fyR) / kz2;
    // ---- stability: AI cars track the steering; the player gets a light touch (none on the handbrake or when stunned)
    const yawK = vf * Math.tan(this.steer) / s.wb, maxYaw = muTot / Math.max(avf, 5);
    const want = clamp(yawK, -maxYaw, maxYaw);
    // player: light help while steering, more when the wheel is centred (the car straightens itself out of a slide)
    const assist = (this.isPlayer ? (hb && !bike ? 0 : (this.assistK ?? 1) * (Math.abs(steerIn) < 0.1 ? 3.2 : 1.8) * (bike ? 2.6 : 1)) * (1 - stun) : 9 * (1 - stun * 0.7)) * (this.parked ? 0 : 1);
    wAcc += (want - this.angVel) * assist;
    if (this.tyrePull) wAcc += this.tyrePull * 2.4 * clamp(vf / 14, -1, 1.6); // [destruction] a flat tyre drags the car toward its side
    // at walking pace tyres don't slip: blend to rolling kinematics
    const lowK = clamp(1 - (spd - 1.5) / 3.5, 0, 1);
    this.angVel += wAcc * h;
    if (lowK > 0) { this.angVel += (yawK - this.angVel) * Math.min(1, lowK * 14 * h); vl *= 1 - Math.min(1, lowK * 10 * h); }
    // integrate in the world frame (the rotation terms come for free)
    const nvf = vf + (acc + axTy) * h;
    vf = ((thr === 0 || this.parked) && Math.abs(nvf) < 0.12 && Math.abs(vf) < 0.5) ? 0 : nvf;
    vl += ay * h;
    this.vx = fx * vf + lx * vl; this.vz = fz * vf + lz * vl;
    this.yaw += this.angVel * h;
    this.x += this.vx * h; this.z += this.vz * h;
    this.angVel *= Math.exp(-(spd < 0.5 ? 8 : 0.25) * h);
    this.vf = vf; this.vl = vl; this.speed = Math.hypot(this.vx, this.vz);
    this.lockT = braking && thr < -0.9 && avf > 12 ? 0.1 : Math.max(0, (this.lockT || 0) - h);
  }
  // AI and parked cars: the original kinematic handling (yaw follows the steering within the grip limit, lateral slip
  // decays), plus the crash stun so a hard hit still spins them.
  _driveKin(h, thr, steerIn, mu, surf, dmgK) {
    const s = this.s, spd = this.speed, stun = this.stunT > 0 ? clamp(this.stunT / 0.8, 0, 1) : 0;
    const steerMax = s.steer / (1 + (spd / 21) * (spd / 21));
    const tgt = steerIn * steerMax;
    this.steer = damp(this.steer, tgt, Math.abs(tgt) > Math.abs(this.steer) ? 9 : 13, h);
    let yawRate = this.vf * Math.tan(this.steer) / s.wb;
    if (this.tyrePull) yawRate += this.tyrePull * 0.32 * clamp(this.vf / 12, -1, 1.5); // [destruction] blown-tyre pull
    const hb = this.handbrake && spd > 2;
    let maxYaw = s.gripG * tn(this, 'grip') * mu / Math.max(Math.abs(this.vf), 5); // TUNE
    if (hb) { yawRate *= 1.45; maxYaw *= 1.7; }
    yawRate = clamp(yawRate, -maxYaw, maxYaw);
    this.angVel = damp(this.angVel, yawRate, (hb ? 6 : 11) * (1 - stun * 0.8), h);
    this.yaw += this.angVel * h;
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), lx = fz, lz = -fx;
    let vf = this.vx * fx + this.vz * fz, vl = this.vx * lx + this.vz * lz;
    let acc = 0;
    const tPow = tn(this, 'power'), tBrk = s.brake * tn(this, 'brake'); // TUNE (AI-driven cars keep their simple handling)
    const top = s.top * tn(this, 'topSpeed') * (surf === 2 ? 0.6 : surf === 3 ? 0.75 : 1) * (this.tyreTop ?? 1); // [destruction] blown tyres cap the speed
    if (thr > 0) {
      if (vf < -0.8) acc = tBrk * thr;
      else { const r = clamp(vf / top, 0, 1.2); acc = s.accel * tPow * thr * Math.max(0, 1 - r * r * 0.92) * dmgK * (0.55 + 0.45 * mu); if (vf < 6) acc *= 0.82 + 0.18 * (vf / 6); }
    } else if (thr < 0) {
      if (vf > 0.8) acc = tBrk * thr * mu;
      else { const r = clamp(-vf / (s.top * 0.3), 0, 1); acc = s.accel * 0.75 * thr * (1 - r * r) * dmgK; }
    }
    if (this.brakeIn > 0 && Math.abs(vf) > 0.05) acc -= Math.sign(vf) * tBrk * this.brakeIn * mu;
    acc -= vf * Math.abs(vf) * s.drag;
    acc -= Math.sign(vf) * (thr === 0 ? 1.5 : 0.25) * Math.min(1, Math.abs(vf));
    if (this.handbrake) acc -= Math.sign(vf) * s.brake * 0.5 * Math.min(1, Math.abs(vf) * 0.5);
    if (this.parked) acc -= Math.sign(vf) * 8 * Math.min(1, Math.abs(vf));
    this.braking = (thr < 0 && vf > 0.8) || (thr > 0 && vf < -0.8) || this.brakeIn > 0.1 || this.handbrake;
    const nvf = vf + acc * h;
    if ((thr === 0 || this.parked) && Math.abs(nvf) < 0.12) vf = 0; else vf = nvf;
    let grip = s.grip * tn(this, 'grip') * mu * (1 - stun * 0.6); // TUNE
    const aslip = Math.abs(vl);
    if (hb) grip *= 0.2; else if (aslip > s.slip) grip *= 0.42;
    if (s.rwd && thr > 0.7 && Math.abs(this.steer) > steerMax * 0.55 && spd > 4 && spd < 26) grip *= 0.6;
    if (this.parked) grip = 12;
    vl *= Math.exp(-grip * h);
    this.vx = fx * vf + lx * vl; this.vz = fz * vf + lz * vl; this.vf = vf; this.vl = vl;
    this.ax = damp(this.ax || 0, acc, 10, h);
    this.x += this.vx * h; this.z += this.vz * h; this.speed = Math.hypot(this.vx, this.vz);
    this.lockT = 0;
  }
  // suspension kicks from kerbs and rough ground (player's car and cars close to it)
  _bumps(hF, hR, hL, hRt, dt) {
    const p = this._bh || (this._bh = [hF, hR, hL, hRt]);
    const dF = hF - p[0], dR = hR - p[1], dL = hL - p[2], dRt = hRt - p[3];
    p[0] = hF; p[1] = hR; p[2] = hL; p[3] = hRt;
    const k = clamp(this.speed / 14, 0.3, 1.6);
    const m = Math.max(Math.abs(dF), Math.abs(dR), Math.abs(dL), Math.abs(dRt));
    if (m > 0.06 && m < 0.6) {
      this.pitchV += (dF - dR) * -9 * k; this.rollV += (dL - dRt) * 7 * k;
      if (m > 0.1 && this.speed > 4 && this.isPlayer) {
        if (G.time - (this._bumpT || 0) > 0.25) { this._bumpT = G.time; if (G.rumble) G.rumble.kerb(m * k); /* controller rumble: kerb strike */ this.landedT = G.time; this.lastAir = 0; if (G.audio) G.audio.playAt('bump', this.x, this.y, this.z, clamp(m * 2.2 * k, 0.15, 0.6)); if (this.isPlayer && G.cam) { G.cam.shake(clamp(m * k * 0.9, 0.05, 0.3)); G.cam.punch(0, -m * 0.5, 0); } }
        const loss = clamp(m * 0.05 * k, 0, 0.04); this.vx *= 1 - loss; this.vz *= 1 - loss;
      }
    }
    // texture of the surface: cobbles, dirt and grass buzz through the body at speed
    const surf = surfaceAt(this.x, this.z), rough = surf === 2 ? 1 : surf === 3 ? 0.6 : 0.12;
    if (this.speed > 3) { const r = rough * clamp(this.speed / 25, 0, 1) * 0.6; this.pitchV += (Math.random() - 0.5) * r; this.rollV += (Math.random() - 0.5) * r; }
    void dt;
  }
  enterWater() {
    if (this.inWater) return; this.inWater = true; this.onGround = false; this.waterT = 0;
    if (G.particles) G.particles.burst('splash', this.x, WATER_Y + 0.1, this.z, 26, 7);
    if (G.audio) G.audio.playAt('splash', this.x, 0, this.z, 1);
    this.vy = Math.min(this.vy, -1);
    if (this.ai && this.ai.onWater) this.ai.onWater();
  }
  _collideWorld() {
    const R = this.hl + 0.8, y0 = this.y + 0.4, y1 = this.y + 1.5;
    const list = G.col.query(this.x - R, this.z - R, this.x + R, this.z + R);
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      if (y1 < b.y0 || y0 > b.y1) continue;
      const bcx = (b.x0 + b.x1) / 2, bcz = (b.z0 + b.z1) / 2;
      if (!obbOverlap(this.x, this.z, this.hw, this.hl, this.yaw, bcx, bcz, (b.x1 - b.x0) / 2, (b.z1 - b.z0) / 2, 0, _o)) continue;
      this.x += _o.nx * _o.depth; this.z += _o.nz * _o.depth;
      const cx = clamp(this.x, b.x0, b.x1), cz = clamp(this.z, b.z0, b.z1);
      this._bounce(_o.nx, _o.nz, cx, cz, null, 0.25);
    }
    // props
    const props = G.props.near(this.x, this.z, R + 1);
    for (let i = 0; i < props.length; i++) {
      const p = props[i]; if (!p.alive) continue;
      if (p.y > this.y + 1.5 || p.y < this.y - 2.5) continue;
      const pr = p.def.r * p.scale;
      const d2 = closestOnObb(p.x, p.z, this.x, this.z, this.hw, this.hl, this.yaw, _cp);
      if (!_cp.inside && d2 > pr * pr) continue;
      if (p.def.breakable && (this.speed > p.def.speed || this.mass > 4)) {
        G.props.knock(p, this.vx, this.vz);
        const loss = clamp(p.def.mass * 0.09 / this.mass, 0, 0.35);
        this.vx *= 1 - loss; this.vz *= 1 - loss;
        if (p.def.mass > 0.4) this.damage(p.def.mass * 18 * clamp(this.speed / 15, 0.3, 1.5));
        if (this.isPlayer && G.cam) G.cam.shake(0.12 * p.def.mass);
      } else if (!p.def.soft) {
        let nx, nz, depth;
        if (_cp.inside) { nx = this.x - p.x; nz = this.z - p.z; const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l; depth = pr + 0.3; }
        else { const d = Math.sqrt(d2) || 0.001; nx = (_cp.x - p.x) / d; nz = (_cp.z - p.z) / d; depth = pr - d; }
        this.x += nx * depth; this.z += nz * depth;
        this._bounce(nx, nz, p.x, p.z, null, 0.2);
      }
    }
  }
  _bounce(nx, nz, cx, cz, other, e) {
    const vn = this.vx * nx + this.vz * nz;
    if (vn >= 0) return 0;
    const imp = -vn, tx = -nz, tz = nx;
    if (this.isPlayer && G.audio && G.audio.scrape) G.audio.scrape(this, Math.abs(this.vx * tx + this.vz * tz));
    let vt = this.vx * tx + this.vz * tz;
    vt *= 1 - Math.min(0.45, imp * 0.03);
    const re = imp > 3 ? e : 0;
    this.vx = tx * vt + nx * imp * re; this.vz = tz * vt + nz * imp * re;
    const rx = cx - this.x, rz = cz - this.z;
    this.angVel += clamp((rz * nx - rx * nz) * imp * 0.03, -2.2, 2.2);
    this.impact(imp, cx, cz, other);
    return imp;
  }
}

// ---- shading. One material per vehicle type and role, all sharing one program per role; each carries its type's dimensions.
// Vertex aM = (paint mask, lamp channel, shine, part).  Body instances: aTint (paint rgb, finish), aLs (lamp bits, indicator, broken
// lamps, blink phase), aDm (front crush, rear crush, half length, burnt), aDn (corner dents FL FR RL RR), aSt (bonnet, boot, front
// bumper hang, rear bumper hang), aPx (dirt, plate + 8 x plate style, char, doors L + 256 x R), aMod (second colour as 0xRRGGBB,
// livery, part flags, headlight colour).  Glass: aDm, aDn, aGb (windscreen, rear, left, right breakage), aGl (headlamp covers L R,
// doors, part flags), aGt (tint).  Wheels: aWf (tyre 0 ok 1 flat 2 gone, burnt, rim colour, style).  Hubs: aCal (caliper colour).
// Parts: 1 bonnet, 2 boot, 3/4 bumpers, 5 engine bay, 6 stock spoiler, 7/8 doors, 9 interior; fitted parts 11 bonnet dressing,
// 12 skirts, 13/14 bumpers, 19 cage.  Glass parts are window ids (3/4 front door windows, 7/8 rear side windows, 5/6 lamp covers).
// Finishes: 0 gloss, 1 metallic, 2 pearlescent, 3 matte, 4 chrome, 5 satin.  Part flags: 1 stock front bumper off, 2 stock rear
// bumper off, 4 stock spoiler off, 8 bonnet gone, 16/32 door L/R gone, 64/128 front/rear bumper gone, 256 carbon bonnet.
const VU = { uTime: { value: 0 }, uWet: { value: 0 }, uLivery: { value: null } };
const V_COMMON = `
uniform float uTime; uniform vec4 uVa; uniform vec4 uVb; uniform vec4 uVc; uniform vec4 uVd; uniform vec4 uVe;
vec3 vehHash3(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
float vehNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); float a = vehHash3(vec3(i, 1.0)).x, b = vehHash3(vec3(i + vec2(1.0, 0.0), 1.0)).x, c = vehHash3(vec3(i + vec2(0.0, 1.0), 1.0)).x, d = vehHash3(vec3(i + vec2(1.0, 1.0), 1.0)).x; return mix(mix(a, b, f.x), mix(c, d, f.x), f.y); }
vec3 vehUnpack(float c) { float r = floor(c / 65536.0), g = floor(mod(c, 65536.0) / 256.0), b = mod(c, 256.0); return pow(vec3(r, g, b) / 255.0, vec3(2.2)); }
varying float vPaint; varying float vGlow; varying float vShine; varying float vPart; varying float vLampK; varying float vBroken; varying float vDirt; varying float vFlake; varying float vChar; varying float vGB;
varying float vPm; varying float vFinish; varying float vLiv; varying float vFlags; varying float vHl; varying float vWst;
varying vec3 vObj; varying vec3 vObjN; varying vec3 vCol1; varying vec3 vCol2;
`;
const V_VERT = `
attribute vec4 aM;
#ifdef VEH_BODY
attribute vec4 aTint; attribute vec4 aLs; attribute vec4 aDm; attribute vec4 aDn; attribute vec4 aSt; attribute vec4 aPx; attribute vec4 aMod;
#endif
#ifdef VEH_GLASS
attribute vec4 aDm; attribute vec4 aDn; attribute vec4 aGb; attribute vec4 aGl; attribute vec4 aGt;
#endif
#ifdef VEH_WHEEL
attribute vec4 aWf;
#endif
#ifdef VEH_HUB
attribute vec3 aCal;
#endif
vec3 vehRotX(vec3 n, float a) { float c = cos(a), s = sin(a); return vec3(n.x, n.y * c - n.z * s, n.y * s + n.z * c); }
bool vehIs(float p, float k) { return abs(p - k) < 0.5; }
#if defined(VEH_BODY) || defined(VEH_GLASS)
float vehCorner(vec3 p, vec2 c, float amt, inout vec3 push) {
  if (amt <= 0.0) return 0.0;
  float d = length(vec2(p.x - c.x * uVa.y * 0.85, p.z - c.y * uVa.x * 0.95));
  float w = amt * (1.0 - smoothstep(0.1, 1.2, d)) * smoothstep(0.05, 0.5, p.y);
  push += w * vec3(-c.x * 0.1, -0.03, -c.y * 0.14);
  return w;
}
// a door turns about a vertical hinge at its front edge; pk packs both doors' opening (0..255 each)
void vehDoor(inout vec3 p, inout vec3 n, float L, float pk) {
  float ang = (L > 0.0 ? mod(pk, 256.0) : mod(floor(pk / 256.0), 256.0)) / 255.0 * 1.15; if (ang <= 0.0) return;
  vec2 pv = vec2(L * uVd.z, uVc.w), d = p.xz - pv; float th = -L * ang, c = cos(th), s = sin(th);
  p.xz = pv + vec2(d.x * c + d.y * s, -d.x * s + d.y * c); n.xz = vec2(n.x * c + n.z * s, -n.x * s + n.z * c);
}
// a back door (one at a time): the third byte of pk is the side (128 = right) and how far it is open (0..127); the hinge is at the B pillar
void vehDoorR(inout vec3 p, inout vec3 n, float L, float pk) {
  float b = floor(pk / 65536.0); if ((b >= 128.0 ? -1.0 : 1.0) != L) return; float ang = mod(b, 128.0) / 127.0 * 1.12; if (ang <= 0.0) return;
  vec2 pv = vec2(L * uVd.z, uVe.x), d = p.xz - pv; float th = -L * ang, c = cos(th), s = sin(th);
  p.xz = pv + vec2(d.x * c + d.y * s, -d.x * s + d.y * c); n.xz = vec2(n.x * c + n.z * s, -n.x * s + n.z * c);
}
// returns false when the vertex belongs to a part that is gone or replaced
bool vehDeform(inout vec3 p, inout vec3 n) {
  float part = aM.w;
#ifdef VEH_BODY
  int fl = int(aMod.z + 0.5);
  if ((vehIs(part, 3.0) && (fl & 65) != 0) || (vehIs(part, 13.0) && (fl & 64) != 0) || (vehIs(part, 4.0) && (fl & 130) != 0) || (vehIs(part, 14.0) && (fl & 128) != 0) || (vehIs(part, 6.0) && (fl & 4) != 0)
    || ((vehIs(part, 1.0) || vehIs(part, 11.0)) && (fl & 8) != 0) || (vehIs(part, 7.0) && (fl & 16) != 0) || (vehIs(part, 8.0) && (fl & 32) != 0)) return false;
  if ((vehIs(part, 1.0) || vehIs(part, 11.0)) && aSt.x > 0.0) { float a = -aSt.x * 0.62; vec2 d = p.yz - uVa.zw; p.yz = uVa.zw + vec2(d.x * cos(a) - d.y * sin(a), d.x * sin(a) + d.y * cos(a)); n = vehRotX(n, a); }
  else if (vehIs(part, 2.0) && aSt.y > 0.0) { float a = aSt.y * 0.8; vec2 d = p.yz - uVb.xy; p.yz = uVb.xy + vec2(d.x * cos(a) - d.y * sin(a), d.x * sin(a) + d.y * cos(a)); n = vehRotX(n, a); }
  else if (vehIs(part, 3.0) || vehIs(part, 4.0) || vehIs(part, 13.0) || vehIs(part, 14.0)) { bool fr = vehIs(part, 3.0) || vehIs(part, 13.0); float h = fr ? aSt.z : aSt.w; if (h != 0.0) { float sd = sign(h), a = abs(h), th = -sd * a * 0.3, c = cos(th), s = sin(th); vec2 pv = vec2(-sd * uVa.y, fr ? uVc.y : uVc.z), d = p.xy - pv; p.xy = pv + vec2(d.x * c - d.y * s, d.x * s + d.y * c); p.y -= a * 0.03; p.z += sign(p.z) * a * 0.03; n.xy = vec2(n.x * c - n.y * s, n.x * s + n.y * c); } }
  else if (vehIs(part, 7.0) || vehIs(part, 8.0)) vehDoor(p, n, vehIs(part, 7.0) ? 1.0 : -1.0, aPx.w);
  else if (vehIs(part, 17.0) || vehIs(part, 18.0)) vehDoorR(p, n, vehIs(part, 17.0) ? 1.0 : -1.0, aPx.w);
#endif
#ifdef VEH_GLASS
  int fl = int(aGl.w + 0.5);
  if ((vehIs(part, 3.0) && (fl & 16) != 0) || (vehIs(part, 4.0) && (fl & 32) != 0)) return false;
  if (vehIs(part, 3.0) || vehIs(part, 4.0)) vehDoor(p, n, vehIs(part, 3.0) ? 1.0 : -1.0, aGl.z);
  else if (vehIs(part, 17.0) || vehIs(part, 18.0)) vehDoorR(p, n, vehIs(part, 17.0) ? 1.0 : -1.0, aGl.z); // the back door's window (its own glass part, so the quarter glass behind it stays put)
#endif
  float hl = uVa.x, wf = smoothstep(hl - 1.7, hl - 0.1, p.z) * aDm.x, wr = smoothstep(hl - 1.7, hl - 0.1, -p.z) * aDm.y, crush = wf + wr;
  vec3 push = vec3(0.0); float wd = vehCorner(p, vec2(1.0, 1.0), aDn.x, push) + vehCorner(p, vec2(-1.0, 1.0), aDn.y, push) + vehCorner(p, vec2(1.0, -1.0), aDn.z, push) + vehCorner(p, vec2(-1.0, -1.0), aDn.w, push);
  float w = crush + wd + aDm.w * 0.3; vec3 q = p * 4.7, nz = vec3(sin(q.y * 1.7 + q.z * 2.3), sin(q.x * 2.1 + q.z * 1.3 + 1.7), sin(q.x * 1.9 + q.y * 2.7 + 0.5));
  p += nz * 0.05 * w + push; p.z -= sign(p.z) * crush * 0.2 * (0.6 + 0.4 * sin(p.x * 4.3 + 1.0)); p.y -= crush * 0.03;
  vec3 q2 = p * 19.0; n = normalize(n + nz * w * 0.5 + vec3(sin(q2.y + q2.z * 1.3), sin(q2.x * 1.1 + q2.z), sin(q2.x + q2.y * 0.7)) * min(w, 1.0) * 0.3); // broad dents and sharp creases
  return true;
}
#endif
#ifdef VEH_BODY
// lamp level from the instance's lamp bits: 1 lights, 2 brake, 4 reverse, 8 siren, 16 alive, 32 engine running
float vehLamp(float k) {
  int fl = int(aLs.x + 0.5), br = int(aLs.z + 0.5);
  if ((fl & 16) == 0) return 0.0;
  bool lights = (fl & 1) != 0, brake = (fl & 2) != 0, live = (fl & 32) != 0;
  float blink = step(fract(uTime * 1.5 + aLs.w), 0.5), ind = aLs.y;
  if (k < 2.5) { if ((br & (k < 1.5 ? 1 : 2)) != 0) { vBroken = 1.0; return 0.0; } return lights ? 5.0 : 0.0; }
  if (k < 4.5) { if ((br & (k < 3.5 ? 4 : 8)) != 0) { vBroken = 1.0; return 0.0; } return brake ? 4.6 : lights ? 1.0 : 0.0; }
  if (k < 6.5) { bool on = k < 5.5 ? ind > 0.5 : (ind < -0.5 || ind > 1.5); return on ? 4.0 * blink : 0.0; }
  if (k < 7.5) return (fl & 4) != 0 ? 3.0 : 0.0;
  if (k < 8.5) return brake ? 4.6 : 0.0;
  if (k < 11.5) {
    if ((fl & 8) == 0) return 0.0;
    if (k > 10.5) return 6.0 * step(fract(uTime * 4.0 + aLs.w), 0.16);
    float t = fract(uTime * 1.25 + aLs.w), red = k < 9.5 ? 1.0 : 0.0, hf = red > 0.5 ? step(t, 0.5) : step(0.5, t);
    return 7.0 * hf * step(fract(t * 6.0), 0.6) * (0.55 + 0.45 * sin(uTime * 14.0 + position.x * (red > 0.5 ? 7.0 : -7.0)));
  }
  if (k < 12.5) return lights ? 1.3 : 0.0;
  if (k < 13.5) return 1.5;
  if (k < 14.5) return live ? (lights ? 2.2 : 3.2) : 0.0;
  return live || lights ? 1.4 : 0.0;
}
#endif
`;
const V_MAIN = `
  vPaint = aM.x; vPm = aM.x; vShine = aM.z; vPart = aM.w; vLampK = aM.y; vGlow = 0.0; vBroken = 0.0; vDirt = 0.0; vFlake = 0.0; vChar = 0.0; vGB = 0.0; vObj = position; vObjN = normal;
  vFinish = 0.0; vLiv = 0.0; vFlags = 0.0; vHl = 0.0; vWst = 0.0; vCol1 = vec3(1.0); vCol2 = vec3(1.0);
#ifdef VEH_BODY
  vCol1 = aTint.rgb; vCol2 = vehUnpack(aMod.x); vFinish = aTint.w; vFlake = (vFinish > 0.5 && vFinish < 2.5) ? 0.85 : 0.0; vLiv = aMod.y; vFlags = aMod.z; vHl = aMod.w;
  vDirt = aPx.x; vChar = clamp(max(aDm.w, aPx.z), 0.0, 1.0); vPaint *= 1.0 - vChar;
  if (aM.y > 0.5) vGlow = vehLamp(aM.y) * (1.0 - vChar);
#endif
#ifdef VEH_GLASS
  vGB = vPart < 1.5 ? aGb.x : vPart < 2.5 ? aGb.y : vPart < 3.5 ? aGb.z : vPart < 4.5 ? aGb.w : vPart < 5.5 ? aGl.x : vPart < 6.5 ? aGl.y : vPart < 7.5 ? aGb.z : vPart < 8.5 ? aGb.w : vPart < 17.5 ? aGb.z : aGb.w; vChar = aDm.w;
  if (vPart < 4.5 || vPart > 6.5) vPaint = clamp(vPaint + aGt.x, 0.0, 0.97);
#endif
#ifdef VEH_WHEEL
  vChar = aWf.y; vPaint = 0.0; vWst = aWf.w; if (aWf.z > 0.5) vColor.rgb *= mix(vec3(1.0), vehUnpack(aWf.z), aM.x);
#endif
#ifdef VEH_HUB
  vColor.rgb *= mix(vec3(1.0), aCal, aM.x); vPaint = 0.0;
#endif
`;
// position and normal of the vertex (runs before both normal and position stages read them)
const V_POS = `
  vec3 vehP = position; bool vehKeep = true;
#if defined(VEH_BODY) || defined(VEH_GLASS)
  vehKeep = vehDeform(vehP, objectNormal);
#endif
#ifdef VEH_WHEEL
  { float r = length(position.yz), st = mod(aWf.w, 4.0);
    if (aM.w > 0.5) {
      if (aWf.x > 1.5) vehKeep = false;
      else if (aWf.x > 0.0 && r > 0.76) { float rr = mix(r, 0.76 + (r - 0.76) * 0.25 + 0.02 * sin(atan(position.z, position.y) * 9.0), aWf.x); vehP.yz *= rr / r; vehP.x *= mix(1.0, 1.12, aWf.x); }
      if (st > 0.5 && st < 1.5 && r > 0.6) { float r2 = 0.775 + (r - 0.68) * 0.703; vehP.yz *= max(r2, 0.6) / r; }
      if (st > 1.5) vehP.x *= 1.1;
    } else if (st > 0.5 && st < 1.5) vehP.yz *= 1.14; }
#endif
  if (!vehKeep) vehP = vec3(0.0);
`;
const F_DECL = `
uniform float uWet;
#ifdef VEH_BODY
uniform sampler2D uLivery;
#endif
vec3 vehBump(vec3 p, vec3 n, float h) { vec3 sx = dFdx(p), sy = dFdy(p), r1 = cross(sy, n), r2 = cross(n, sx); float det = dot(sx, r1); vec2 dh = vec2(dFdx(h), dFdy(h)); return normalize(abs(det) * n - sign(det) * (dh.x * r1 + dh.y * r2)); }
`;
const F_COLOR = `
#ifdef VEH_BODY
  if (vPm > 0.001) { // paint: finish, pearl flip, livery, carbon bonnet
    vec3 pc = vCol1;
    if (vFinish > 1.5 && vFinish < 2.5) pc = mix(vCol1, vCol2, smoothstep(0.25, 0.95, 1.0 - abs(dot(normalize(vViewPosition), normalize(vNormal)))));
    if (vLiv > 0.5) { float lv = 0.0, li = floor(vLiv + 0.5);
      if (vObjN.y > 0.62) { float ax = abs(vObj.x); lv = li < 1.5 ? step(0.08, ax) * step(ax, 0.22) : li < 2.5 ? step(ax, 0.15) : 0.0; }
      else if (abs(vObjN.x) > 0.3) { float u = clamp(vObj.z / (2.0 * uVa.x) + 0.5, 0.0, 1.0), v = clamp((vObj.y - uVd.y) / max(0.3, uVd.x - uVd.y), 0.0, 1.0), cx = mod(li - 1.0, 2.0), cy = floor((li - 1.0) / 2.0);
        lv = texture2D(uLivery, vec2((cx + u) * 0.5, 1.0 - (cy + 1.0 - v) * 0.5)).r; }
      pc = mix(pc, vCol2, lv); }
    int vfl = int(vFlags + 0.5);
    if ((vfl & 256) != 0 && (abs(vPart - 1.0) < 0.5 || abs(vPart - 11.0) < 0.5)) { vec2 cw = vObj.xz * 55.0; float wv = step(0.5, fract(cw.x + step(0.5, fract(cw.y)) * 0.5)); pc = vec3(mix(0.018, 0.045, wv)); }
    if (vFinish > 3.5 && vFinish < 4.5) pc = mix(pc, vec3(0.92), 0.3);
    diffuseColor.rgb *= mix(vec3(1.0), pc, vPm);
  }
#endif
  vec3 vehBase = diffuseColor.rgb; float vehExt = (vPart > 8.5 && vPart < 9.5) || vPart > 18.5 || (vPart > 4.5 && vPart < 5.5) ? 0.0 : 1.0, vehDirtM = 0.0, vehWet = 0.0, vehCrack = 0.0;
#ifdef VEH_GLASS
  vehExt = 1.0;
#endif
#ifdef VEH_BODY
  if (vBroken > 0.5) { diffuseColor.rgb *= 0.25; vehBase = vec3(0.0); }
  if (vLampK > 0.5 && (vLampK < 2.5 || (vLampK > 13.5 && vLampK < 14.5)) && vHl > 0.5) vehBase *= vHl < 1.5 ? vec3(0.72, 0.86, 1.3) : vec3(1.25, 0.98, 0.42);
  { float wr = uVc.x, arch = max(1.0 - smoothstep(wr + 0.02, wr + 0.5, length(vec2(vObj.y - wr, vObj.z - uVb.z))), 1.0 - smoothstep(wr + 0.02, wr + 0.5, length(vec2(vObj.y - wr, vObj.z - uVb.w))));
    float nz = vehNoise(vObj.xz * 2.2 + vObj.y * 1.5), st = vehNoise(vec2((vObj.z + vObj.x) * 38.0, vObj.y * 2.5));
    vehDirtM = clamp(vDirt * (smoothstep(0.7, 0.1, vObj.y) * (0.7 + 0.3 * st) + arch * 0.75) * (0.6 + 0.5 * nz), 0.0, 1.0) * vehExt * step(vLampK, 0.5);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.21, 0.18, 0.14) * (0.85 + 0.3 * nz), vehDirtM * 0.85); }
#endif
#ifdef VEH_WHEEL
  if (vPart > 0.5 && vWst > 3.5) diffuseColor.rgb = vec3(0.011);
#endif
  if (vChar > 0.0) { float c1 = vehNoise(vObj.xz * 4.0 + vObj.y * 3.0), c2 = vehNoise(vObj.zy * 13.0 + 3.0); vec3 soot = mix(vec3(0.01), vec3(0.07, 0.035, 0.018), smoothstep(0.5, 0.85, c1)); soot = mix(soot, vec3(0.13, 0.12, 0.11), smoothstep(0.75, 0.95, c2) * 0.7); diffuseColor.rgb = mix(diffuseColor.rgb, soot, clamp(vChar, 0.0, 1.0)); vehBase *= 1.0 - clamp(vChar, 0.0, 1.0); }
  vehWet = uWet * vehExt * (1.0 - clamp(vChar, 0.0, 1.0));
  diffuseColor.rgb *= 1.0 - vehWet * 0.3 * (1.0 - vPaint);
#ifdef VEH_GLASS
  if (vGB >= 0.999) discard;
  if (vGB > 0.0) { vec3 an = abs(vObjN); vec2 pc = an.x > max(an.y, an.z) ? vObj.zy : an.y > an.z ? vObj.xz : vObj.xy; vec2 g = pc * mix(5.0, 11.0, vGB), gi = floor(g), gf = fract(g); float f1 = 8.0, f2 = 8.0;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 o = vec2(float(i), float(j)), r = o + vehHash3(vec3(gi + o, vPart)).xy - gf; float d = dot(r, r); if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d; }
    vehCrack = (1.0 - smoothstep(0.0, 0.06, sqrt(f2) - sqrt(f1))) * smoothstep(0.0, 0.25, vGB); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.75), vehCrack); }
#endif
`;
const F_NORMAL = `
#ifdef VEH_HQ
#ifdef VEH_BODY
  if (vPaint > 0.5 && vFlake > 0.02) { float fw = length(fwidth(vObj)) * 240.0; vec3 fl = vehHash3(floor(vObj * 240.0)) - 0.5; normal = normalize(normal + fl * 0.16 * vFlake * (1.0 - smoothstep(0.35, 1.2, fw))); }
#endif
#if defined(VEH_WHEEL) && defined(USE_NORMALMAP)
  if (vPart > 0.5 && mod(vWst, 4.0) > 1.5 && vNormalMapUv.y > 0.1) { vec2 tq = vNormalMapUv * vec2(0.5, 4.0); float h = step(0.42, fract(tq.x + step(0.5, fract(tq.y)) * 0.5)) * step(0.2, fract(tq.y)); normal = vehBump(-vViewPosition, normal, h * 0.004); }
#endif
  if (vehWet > 0.02) { float near = 1.0 - smoothstep(6.0, 18.0, length(vViewPosition)); if (near > 0.0) {
    float up = smoothstep(0.3, 0.7, vObjN.y), h = 0.0;
    vec2 cell = vObj.xz * 34.0, ci = floor(cell), cf = fract(cell) - 0.5; vec3 hr = vehHash3(vec3(ci, 5.0)); vec2 o = (hr.xy - 0.5) * 0.4; float r = 0.14 + 0.2 * hr.z, d = length(cf - o);
    h += up * step(0.55, hr.z) * sqrt(max(0.0, r * r - d * d)) * 2.5;
    vec2 sc = vec2((vObj.x + vObj.z) * 60.0, vObj.y * 3.0 + uTime * 0.6); h += (1.0 - up) * smoothstep(0.62, 0.95, vehNoise(sc)) * smoothstep(0.4, 0.9, vehNoise(vec2(sc.x * 0.37, 1.0))) * 0.12;
    normal = vehBump(-vViewPosition, normal, h * vehWet * near * 0.0035); } }
#endif
`;
function vehPatch(mat, mode, tu) { // mode: 'body' | 'glass' | 'wheel' | 'hub'
  const std = !!mat.isMeshStandardMaterial;
  mat.defines = { ...(mat.defines || {}), ['VEH_' + mode.toUpperCase()]: '', ...(G.quality.level >= 2 && std ? { VEH_HQ: '' } : {}), ...(mode === 'glass' && std ? { VEH_GLASS_PM: '' } : {}) };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, VU, tu || {});
    let vs = sh.vertexShader, fs = sh.fragmentShader;
    vs = vs.replace('#include <common>', '#include <common>\n' + V_COMMON + V_VERT).replace('#include <color_vertex>', '#include <color_vertex>' + V_MAIN)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>' + V_POS)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  transformed = vehP;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\n#if defined(VEH_BODY) && defined(USE_MAP)\n  if (uv.y > 0.92 && uv.y < 0.986 && uv.x < 0.125) { float pq = floor(aPx.y + 0.5), ps = floor(pq / 8.0); vMapUv.x += mod(pq, 8.0) * 0.125; vMapUv.y -= ps > 1.5 ? 0.8125 : ps > 0.5 ? 0.75 : 0.0; }\n#endif');
    fs = fs.replace('#include <common>', '#include <common>\n' + V_COMMON + F_DECL).replace('#include <color_fragment>', '#include <color_fragment>' + F_COLOR)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>' + F_NORMAL)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += vehBase * vGlow;');
    if (std) fs = fs.replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
  float vehPr = vFinish > 2.5 && vFinish < 3.5 ? 0.62 : vFinish > 3.5 && vFinish < 4.5 ? 0.05 : vFinish > 4.5 ? 0.34 : mix(0.42, 0.3, vFlake);
  roughnessFactor = mix(mix(0.95, 0.08, vShine), vehPr, vPaint);
  roughnessFactor = mix(roughnessFactor, 0.95, max(vehDirtM, clamp(vChar, 0.0, 1.0))); roughnessFactor = mix(roughnessFactor, roughnessFactor * 0.3, vehWet);
#ifdef VEH_GLASS
  roughnessFactor = mix(0.04, 0.6, vehCrack);
#endif`).replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
  metalnessFactor = mix(vShine * vShine * 0.9, vFinish > 3.5 && vFinish < 4.5 ? 1.0 : 0.62 * vFlake, vPaint) * (1.0 - vehDirtM) * (1.0 - 0.7 * clamp(vChar, 0.0, 1.0));
#ifdef VEH_GLASS
  metalnessFactor = 0.0;
#endif`).replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
#ifdef USE_CLEARCOAT
  material.clearcoat *= vPaint * (1.0 - vehDirtM * 0.85) * (vFinish > 2.5 && vFinish < 3.5 ? 0.0 : vFinish > 4.5 ? 0.35 : 1.0); material.clearcoat = max(material.clearcoat, vehWet * 0.7); material.clearcoatRoughness = mix(vFinish > 4.5 ? 0.3 : material.clearcoatRoughness, 0.02, vehWet);
#endif`);
    else fs = fs.replace('#include <specularmap_fragment>', '#include <specularmap_fragment>\n  specularStrength *= mix(vShine, vFinish > 2.5 && vFinish < 3.5 ? 0.15 : 1.0, vPaint);');
    if (mode === 'glass') fs = fs.replace('#include <opaque_fragment>', `#ifdef VEH_GLASS_PM
  { float vfr = pow(1.0 - clamp(abs(dot(normalize(vViewPosition), normal)), 0.0, 1.0), 3.0), a = mix(clamp((vPart > 4.5 && vPart < 6.5 ? 0.06 : 0.55) + vPaint, 0.0, 0.97), 0.95, vfr); a = max(a, vehCrack * 0.85);
    gl_FragColor = vec4(totalDiffuse * a * (vPart > 4.5 && vPart < 6.5 ? 0.15 : 1.0) + totalSpecular * (vPart > 4.5 && vPart < 6.5 ? 1.3 : 2.0) + totalEmissiveRadiance, a); }
#else
  { float vfr = pow(1.0 - clamp(abs(dot(normalize(vViewPosition), normal)), 0.0, 1.0), 3.0); diffuseColor.a = max(mix(min(0.96, diffuseColor.a + vPaint), 0.97, vfr), vehCrack * 0.9); }
#include <opaque_fragment>
#endif`);
    sh.vertexShader = vs; sh.fragmentShader = fs;
  };
  mat.customProgramCacheKey = () => 'veh2-' + mode;
  return mat;
}
// material for one role; tu: the type's uniforms (shared by its LODs and fitted parts)
function vehMaterial(mode, tex, tu) {
  const Q = G.quality, env = !!Q.env;
  let m;
  if (mode === 'glass') m = env ? new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0, roughness: 0.05, transparent: true, depthWrite: true, envMapIntensity: 1.5, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor })
    : new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 220, specular: 0xbbbbbb, transparent: true, opacity: 0.66, depthWrite: false });
  else if (!env) m = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 120, specular: 0xa0a0a0, map: tex.atlas });
  else if (mode === 'body' && (Q.level >= 2 || Q.handheld)) m = new THREE.MeshPhysicalMaterial({ vertexColors: true, metalness: 0.3, roughness: 0.4, clearcoat: 1, clearcoatRoughness: 0.045, envMapIntensity: 1.25, map: tex.atlas });
  else m = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.4, roughness: 0.3, envMapIntensity: 1.2, map: tex.atlas, ...(mode === 'wheel' && Q.level >= 1 ? { normalMap: tex.tread, normalScale: new THREE.Vector2(0.9, 0.9) } : {}) });
  return vehPatch(m, mode, tu);
}
function beamTexture() { // low-beam pattern: bright near the car (top of the canvas), fading out ahead, two lobes
  const c = document.createElement('canvas'); c.width = 64; c.height = 128; const x = c.getContext('2d');
  x.globalCompositeOperation = 'lighter';
  for (const [cx, w, a] of [[22, 20, 0.34], [42, 20, 0.34], [32, 30, 0.22]]) { x.save(); x.translate(cx, 34); x.scale(1, 4.6); const g = x.createRadialGradient(0, 0, 0, 0, 0, w); g.addColorStop(0, `rgba(255,255,255,${a})`); g.addColorStop(0.45, `rgba(255,255,255,${a * 0.42})`); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(-w, -w, w * 2, w * 2); x.restore(); }
  x.globalCompositeOperation = 'destination-in'; const g = x.createLinearGradient(0, 0, 0, 128); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.16, 'rgba(0,0,0,1)'); g.addColorStop(0.6, 'rgba(0,0,0,0.5)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const BODY_ATTR = ['aTint', 'aLs', 'aDm', 'aDn', 'aSt', 'aPx', 'aMod'], IV = new Float32Array(28); // one vehicle's body attributes, written to every mesh that draws it
function putBody(mesh, n) { const u = mesh.userData, o = n * 4; for (let k = 0; k < 7; k++) { const a = u[BODY_ATTR[k]].array, b = k * 4; a[o] = IV[b]; a[o + 1] = IV[b + 1]; a[o + 2] = IV[b + 2]; a[o + 3] = IV[b + 3]; } }
const DETACH = { bonnet: 8, doorL: 16, doorR: 32, bumperF: 64, bumperR: 128 }, DETACH_IDS = { bonnet: [1, 11], doorL: [7], doorR: [8], bumperF: [3], bumperR: [4] }, HL_COL = [[1, 1, 1], [0.75, 0.88, 1.3], [1.25, 1.0, 0.45]];
const _q2 = new THREE.Quaternion(), _v3 = new THREE.Vector3(), _c3 = new THREE.Color();
const A4 = (n) => new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage);
const A3 = (n) => new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
const GLOWS = MAXV * 8, OCC = 72;

export class Vehicles {
  constructor(scene) {
    this.scene = scene; this.list = []; this.byType = {}; this.geo = {};
    const Q = G.quality, sh = !!Q.shadows, ultra = Q.level >= 3;
    // near tier: the hero model on High/Ultra (built on demand), the mid model on Medium/Low; then mid (High+) and far tiers
    this.heroLOD = Q.level >= 2;
    this.lodDist = ultra ? 42 : Q.level >= 2 ? 28 : Q.level === 1 ? 52 : 38; this.maxHi = ultra ? 14 : Q.level >= 2 ? 8 : Q.level === 1 ? 14 : 9;
    if (Q.lite) { this.lodDist = Q.vehLod; this.maxHi = Q.vehHi; } // Lite: the detailed model for the nearest few only (lite.js)
    this.midDist = ultra ? 120 : 90;
    // decal atlas (plates, emblems, grilles, instruments, LED cells, tyre lettering) and the tyre tread normal map
    const tex = this.tex = {};
    { const t = tex.atlas = new THREE.CanvasTexture(paintVehicleAtlas()); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Math.min(Q.aniso || 4, 8); t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; }
    { const t = tex.tread = new THREE.CanvasTexture(paintTreadNormal()); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.channel = 1; t.anisotropy = Math.min(Q.aniso || 4, 8); }
    { const t = VU.uLivery.value = new THREE.CanvasTexture(paintLiveryAtlas()); t.colorSpace = THREE.NoColorSpace; t.anisotropy = Math.min(Q.aniso || 4, 8); }
    this.wheelMat = vehMaterial('wheel', tex); this.hubMat = vehMaterial('hub', tex);
    const mk = this._mk = (geo, mat, cap, mode, add = true) => {
      const im = new THREE.InstancedMesh(geo, mat, cap); im.count = 0; im.frustumCulled = false; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      const at = mode === 'body' ? BODY_ATTR : mode === 'glass' ? ['aDm', 'aDn', 'aGb', 'aGl', 'aGt'] : mode === 'wheel' ? ['aWf'] : [];
      for (const k of at) { const a = A4(cap); geo.setAttribute(k, a); im.userData[k] = a; }
      if (mode === 'hub') { const a = A3(cap); geo.setAttribute('aCal', a); im.userData.aCal = a; }
      im.userData.dm = im.userData.aDm; im.userData.mode = mode;
      if (mode === 'body') { im.castShadow = sh; im.receiveShadow = true; } else if (mode === 'glass') im.renderOrder = 2; else if (mode === 'wheel') im.castShadow = sh;
      if (add) scene.add(im); return im;
    };
    // hero cars cast their shadow through the mid model on a layer only the shadow camera sees
    this.shadowLayer = 5; this._shadowCamDone = false; this._shadowMat = new THREE.MeshBasicMaterial({ colorWrite: false });
    this.tris = 0; this._heroQ = [];
    for (const id in VT) {
      const s = VT[id], g1 = this.geo[id] = buildVehicleGeometry(id, 1), g2 = buildVehicleGeometry(id, 2); this.tris += g1.tris;
      const h = g1.hinge, tu = { uVa: { value: new THREE.Vector4(s.hl, s.hw, h[0], h[1]) }, uVb: { value: new THREE.Vector4(h[2], h[3], g1.axles[0], g1.axles[1]) }, uVc: { value: new THREE.Vector4(s.wr, g1.bumpY[0], g1.bumpY[1], g1.doorZ[0]) }, uVd: { value: new THREE.Vector4(g1.dims[0], g1.dims[1], g1.doorZ[2], 0) }, uVe: { value: new THREE.Vector4(g1.rearDoor ? g1.rearDoor[0] : 0, g1.rearDoor ? g1.rearDoor[1] : 99, 0, 0) } };
      const bodyMat = vehMaterial('body', tex, tu), glassMat = vehMaterial('glass', tex, tu);
      const bt = this.byType[id] = { tu, bodyMat, glassMat, hi: null, glass: null, mid: null, midGlass: null, lo: mk(g2.body, bodyMat, CAP, 'body'), shadow: null, nh: 0, ng: 0, nm: 0, nmg: 0, nl: 0, ns: 0, lod: g2, hero: null, parts: {}, neon: null };
      if (this.heroLOD) {
        bt.mid = mk(g1.body, bodyMat, CAP, 'body'); bt.midGlass = g1.glass ? mk(g1.glass, glassMat, CAP, 'glass') : null;
        if (sh) { bt.shadow = new THREE.InstancedMesh(g1.body, this._shadowMat, CAP); bt.shadow.count = 0; bt.shadow.frustumCulled = false; bt.shadow.castShadow = true; bt.shadow.instanceMatrix.setUsage(THREE.DynamicDrawUsage); bt.shadow.layers.set(this.shadowLayer); scene.add(bt.shadow); }
      } else { bt.hi = mk(g1.body, bodyMat, CAP, 'body'); bt.glass = g1.glass ? mk(g1.glass, glassMat, CAP, 'glass') : null; }
      g1.wheelKey = g1.rim + (g1.rimDark ? 'd' : '');
    }
    this.hubs = this.heroLOD ? mk(hubGeometry(), this.hubMat, 160, 'hub') : null;
    // fitted parts (per type and variant), flying debris, neon underglow
    this.debris = []; this._dGeo = {}; this._partList = [];
    this.neonMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: true });
    { const pg = new THREE.PlaneGeometry(1, 1); pg.rotateX(-Math.PI / 2); this.neonPool = new THREE.InstancedMesh(pg, new THREE.MeshBasicMaterial({ map: TEX.glow, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), MAXV); this.neonPool.count = 0; this.neonPool.frustumCulled = false; this.neonPool.renderOrder = 3; this.neonPool.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.neonPool.setColorAt(0, _c.set(0, 0, 0)); scene.add(this.neonPool); }
    // wheels: one instanced mesh per rim design in use, plus a distant one
    this.wheelSets = {}; for (const id in this.geo) { const g = this.geo[id]; if (!this.wheelSets[g.wheelKey]) this.wheelSets[g.wheelKey] = { im: mk(wheelGeometry(g.rim, g.rimDark, this.heroLOD), this.wheelMat, 160, 'wheel'), n: 0 }; }
    this.wheelSets.lod = { im: mk(wheelGeometry(5), this.wheelMat, MAXV * 4, 'wheel'), n: 0 }; this.wheelSets.lod.im.castShadow = false;
    // seated occupants seen through the glass
    { const og = occupantGeometry(); this.occSkin = A3(OCC); this.occShirt = A3(OCC); this.occHair = A3(OCC); og.setAttribute('aSkin', this.occSkin); og.setAttribute('aShirt', this.occShirt); og.setAttribute('aHair', this.occHair);
      const om = new THREE.MeshLambertMaterial({ vertexColors: true });
      om.onBeforeCompile = (s2) => { s2.vertexShader = s2.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aSkin; attribute vec3 aShirt; attribute vec3 aHair;').replace('#include <color_vertex>', '  vColor = vec4(aSkin * color.r + aShirt * color.g + aHair * color.b, 1.0);'); }; om.customProgramCacheKey = () => 'veh-occ';
      this.occ = new THREE.InstancedMesh(og, om, OCC); this.occ.count = 0; this.occ.frustumCulled = false; this.occ.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(this.occ); }
    // lamp glows (points) — heads, tails, indicators, emergency bars
    { const g = new THREE.BufferGeometry(); this.glowPos = new Float32Array(GLOWS * 3); this.glowCol = new Float32Array(GLOWS * 3); this.glowSize = new Float32Array(GLOWS);
      g.setAttribute('position', new THREE.BufferAttribute(this.glowPos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('color', new THREE.BufferAttribute(this.glowCol, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('size', new THREE.BufferAttribute(this.glowSize, 1).setUsage(THREE.DynamicDrawUsage));
      this.glowMat = new THREE.ShaderMaterial({ uniforms: { map: { value: TEX.glow }, uScale: { value: 600 }, fogDensity: { value: 0.001 } },
        vertexShader: `attribute float size; varying vec3 vC; varying float vFog; uniform float uScale; uniform float fogDensity;
          void main(){ vC=color; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_Position=projectionMatrix*mv; float d=-mv.z; gl_PointSize=clamp(size*uScale/d, 2.0, 110.0); vFog=exp(-fogDensity*fogDensity*d*d*0.3); }`,
        fragmentShader: `uniform sampler2D map; varying vec3 vC; varying float vFog;
          void main(){ vec4 t=texture2D(map,gl_PointCoord); gl_FragColor=vec4(vC*t.a*vFog, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`, vertexColors: true, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
      this.glows = new THREE.Points(g, this.glowMat); this.glows.frustumCulled = false; this.glows.renderOrder = 6; g.setDrawRange(0, 0); scene.add(this.glows); }
    // headlight pools on the road, and red wash behind braking cars
    const pg = new THREE.PlaneGeometry(1, 1); pg.rotateX(-Math.PI / 2); pg.translate(0, 0, 0.5);
    this.beamMat = new THREE.MeshBasicMaterial({ map: beamTexture(), color: 0xfff0d0, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    this.beams = new THREE.InstancedMesh(pg, this.beamMat, MAXV); this.beams.count = 0; this.beams.frustumCulled = false; this.beams.renderOrder = 3; scene.add(this.beams);
    const tg = new THREE.PlaneGeometry(1, 1); tg.rotateX(-Math.PI / 2);
    this.tailMat = new THREE.MeshBasicMaterial({ map: TEX.glow, color: 0xff2010, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    this.tails = new THREE.InstancedMesh(tg, this.tailMat, MAXV); this.tails.count = 0; this.tails.frustumCulled = false; this.tails.renderOrder = 3; scene.add(this.tails);
    // blob shadows when real shadows are off
    if (!G.quality.shadows) {
      const bg = new THREE.PlaneGeometry(1, 1); bg.rotateX(-Math.PI / 2);
      this.blobMat = new THREE.MeshBasicMaterial({ map: TEX.blob, transparent: true, opacity: 0.8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
      this.blobs = new THREE.InstancedMesh(bg, this.blobMat, MAXV); this.blobs.count = 0; this.blobs.frustumCulled = false; this.blobs.renderOrder = 1; scene.add(this.blobs);
    }
    this._near = []; this.onDestroyed = null;
    installPhysics();
    try { G.vphys.warmup((t, x, z, yaw) => new Vehicle(t, x, z, yaw)); } catch (e) { console.warn('physics warmup', e); }
    G.propPhys = new PropPhysics(scene);
    G.vphys.extraPre.push((h) => G.propPhys.step(h));
  }
  spawn(type, x, z, yaw = 0, opts = {}) {
    if (!VT[type]) type = 'calder';
    if (this.list.length >= MAXV - 2) { // evict the furthest ambient car
      let far = null, fd = 0; const px = G.player ? G.player.x : x, pz = G.player ? G.player.z : z;
      for (const v of this.list) { if (v.persist || v.mission || v.isPlayer || v.owner === 'police') continue; const d = (v.x - px) ** 2 + (v.z - pz) ** 2; if (d > fd) { fd = d; far = v; } }
      if (far) this.removeVehicle(far);
    }
    const v = new Vehicle(type, x, z, yaw, opts.color);
    Object.assign(v, opts);
    if (opts.parked) { v.awake = false; v.parked = true; }
    this.list.push(v);
    return v;
  }
  removeVehicle(v) {
    const i = this.list.indexOf(v); if (i >= 0) this.list.splice(i, 1);
    if (G.vphys) G.vphys.remove(v);
    v.removed = true;
    if (v.ai && v.ai.onRemoved) v.ai.onRemoved();
    if (v.driver && v.driver !== 'player' && v.driver.onVehicleRemoved) v.driver.onVehicleRemoved();
  }
  nearest(x, z, maxDist, filter) {
    let best = null, bd = maxDist * maxDist;
    for (const v of this.list) { if (filter && !filter(v)) continue; const d = (v.x - x) ** 2 + (v.z - z) ** 2; if (d < bd) { bd = d; best = v; } }
    return best;
  }
  // Is a spot free of vehicles?
  isClear(x, z, r) { for (const v of this.list) { const d = (v.x - x) ** 2 + (v.z - z) ** 2, rr = r + v.hl; if (d < rr * rr) return false; } return true; }
  // Circle (a person) against vehicles. Pushes p out; returns the vehicle touched (and sets this.hitSpeed = closing speed)
  collideCircle(p, r, y, skip) {
    let hit = null; this.hitSpeed = 0;
    for (let i = 0; i < this.list.length; i++) {
      const v = this.list[i]; if (v === skip) continue;
      const dx = p.x - v.x, dz = p.z - v.z, rr = v.hl + r + 0.5;
      if (dx * dx + dz * dz > rr * rr) continue;
      let ox = v.x, oz = v.z, hw = v.hw, hl = v.hl;
      if (v.ph && v.ph.on) { // the body box as it lies (on its side, on its roof)
        const b = v.ph.body, cy = b.y + b.r3 * b.ox + b.r4 * b.oy + b.r5 * b.oz, ey = Math.abs(b.r3) * b.hx + Math.abs(b.r4) * b.hy + Math.abs(b.r5) * b.hz;
        if (y > cy + ey + 0.2 || y + 1.7 < cy - ey) continue;
        ox = b.x + b.r0 * b.ox + b.r1 * b.oy + b.r2 * b.oz; oz = b.z + b.r6 * b.ox + b.r7 * b.oy + b.r8 * b.oz;
        const fl = Math.hypot(b.r2, b.r8) || 1, f0 = b.r2 / fl, f2 = b.r8 / fl, l0 = f2, l2 = -f0;
        hl = Math.abs(b.r0 * f0 + b.r6 * f2) * b.hx + Math.abs(b.r1 * f0 + b.r7 * f2) * b.hy + Math.abs(b.r2 * f0 + b.r8 * f2) * b.hz;
        hw = Math.abs(b.r0 * l0 + b.r6 * l2) * b.hx + Math.abs(b.r1 * l0 + b.r7 * l2) * b.hy + Math.abs(b.r2 * l0 + b.r8 * l2) * b.hz;
      } else if (y > v.y + v.s.H + 0.2 || y + 1.7 < v.y) continue;
      const d2 = closestOnObb(p.x, p.z, ox, oz, hw, hl, v.yaw, _cp);
      if (!_cp.inside && d2 >= r * r) continue;
      let nx, nz, depth;
      if (_cp.inside) { // exit through the nearest side
        const fxv = Math.sin(v.yaw), fzv = Math.cos(v.yaw), lx = fzv, lz = -fxv;
        const pf = hl - Math.abs(_cp.lf), pl = hw - Math.abs(_cp.lr);
        if (pl < pf) { const sg = _cp.lr >= 0 ? 1 : -1; nx = lx * sg; nz = lz * sg; depth = pl + r; } else { const sg = _cp.lf >= 0 ? 1 : -1; nx = fxv * sg; nz = fzv * sg; depth = pf + r; }
      } else { const d = Math.sqrt(d2) || 0.001; nx = (p.x - _cp.x) / d; nz = (p.z - _cp.z) / d; depth = r - d; }
      p.x += nx * depth; p.z += nz * depth;
      // closing speed of the car surface toward the person
      const rx = p.x - v.x, rz = p.z - v.z;
      const svx = v.vx + v.angVel * rz, svz = v.vz - v.angVel * rx;
      const closing = svx * nx + svz * nz;
      if (closing > this.hitSpeed) { this.hitSpeed = closing; hit = v; this.hitNx = nx; this.hitNz = nz; } else if (!hit) hit = v;
    }
    return hit;
  }
  raycast(ox, oy, oz, dx, dy, dz, maxDist, skip) {
    let best = maxDist, bv = null;
    for (const v of this.list) {
      if (v === skip) continue;
      const ex = v.x - ox, ez = v.z - oz; if (ex * ex + ez * ez > (maxDist + v.hl) * (maxDist + v.hl)) continue;
      const t = rayObbLocal(ox, oy, oz, dx, dy, dz, v);
      if (t >= 0 && t < best) { best = t; bv = v; }
    }
    this.rayT = best; return bv;
  }

  update(dt) {
    const L0 = this.list;
    // far traffic: the kinematic lane model (a couple of substeps at low frame rates)
    const sub = dt > 1 / 40 ? 2 : 1, h = dt / sub;
    for (let k = 0; k < sub; k++) {
      for (let i = 0; i < L0.length; i++) { const v = L0[i]; if (!(v.ph && v.ph.on)) v.update(h); }
      this._collidePairs();
    }
    for (let i = 0; i < L0.length; i++) { const v = L0[i]; if (v.ph && v.ph.on) v.update(dt); }
    // near the player: rigid bodies on a fixed 120 Hz step, drawn interpolated
    if (G.propPhys) G.propPhys.frame(dt);
    G.vphys.update(dt, L0);
    if (G.propPhys) G.propPhys.draw();
    this._underCar();
    const cx = G.camera.position.x, cz = G.camera.position.z;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const v = this.list[i];
      if (v.remove) { this.removeVehicle(v); continue; }
      // smoke & fire
      // the fuse of a burning car: counted here and nowhere else, once a frame, so it always lasts BURN_T seconds (it used
      // to be counted in the car's own update and again for a rolling or parked car, which halved it at random)
      if (v.burning > 0 && !v.exploded) { v.burning += dt; if (v.burning > BURN_T) v.explode(); }
      // one look tells the stage: a thin grey wisp, steady grey smoke, thick black smoke, then flames that grow until it goes up
      const stg = v.stage();
      if (G.particles && stg > 0 && !v.exploded && !v.inWater) {
        const d2 = (v.x - cx) ** 2 + (v.z - cz) ** 2;
        if (d2 < 120 * 120) {
          v.smokeT -= dt;
          if (v.smokeT <= 0) {
            const k = stg === 4 ? clamp(v.burning / BURN_T, 0, 1) : 0; // how far the fire has got
            v.smokeT = stg === 4 ? 0.045 - 0.02 * k : stg === 3 ? 0.06 : stg === 2 ? 0.13 : 0.34;
            const fz = v.s.kind === 'bike' ? 0.2 : v.hl * 0.7, px = v.x + Math.sin(v.yaw) * fz, pz = v.z + Math.cos(v.yaw) * fz;
            if (stg === 4) { const w = 0.35 + 0.65 * k; G.particles.spawn('fire', px + rand(-w, w), v.y + 0.9, pz + rand(-w, w), rand(-0.4, 0.4), rand(1.5, 3) * (0.8 + 0.9 * k), rand(-0.4, 0.4)); if (k > 0.45) G.particles.spawn('fire', v.x + rand(-w, w) * 1.4, v.y + 1.0, v.z + rand(-w, w) * 1.4, rand(-0.3, 0.3), rand(1.5, 3.2), rand(-0.3, 0.3)); }
            G.particles.spawn(stg >= 3 ? 'smokeDark' : 'smoke', px + (stg === 1 ? 0 : rand(-0.15, 0.15)), v.y + 1.0, pz, v.vx * 0.3 + rand(-0.3, 0.3), rand(1.2, 2.2) * (stg === 1 ? 0.7 : 1), v.vz * 0.3 + rand(-0.3, 0.3));
          }
        }
      } else if (v.exploded && G.particles && v.removeT > 50) { v.smokeT -= dt; if (v.smokeT <= 0) { v.smokeT = 0.12; G.particles.spawn('smokeDark', v.x + rand(-0.6, 0.6), v.y + 1.1, v.z + rand(-0.6, 0.6), rand(-0.3, 0.3), rand(1.5, 2.5), rand(-0.3, 0.3)); if (v.removeT > 62) G.particles.spawn('fire', v.x + rand(-0.8, 0.8), v.y + 0.8, v.z + rand(-0.8, 0.8), 0, rand(1.5, 3), 0); } }
      // tyre smoke and rubber on the road: every tyre that slides smokes from its own contact patch and draws its own mark
      // (a far car on the simple model keeps one puff at the rear axle)
      const ph = v.ph;
      if (ph && ph.on && ph.w) {
        if (ph.slip > 1.6 && v.onGround && !v.inWater) {
          v.tsT = (v.tsT || 0) - dt; const puff = v.tsT <= 0 && G.particles, SK = G.skids, hw = ph.S.bike ? 0.06 : 0.135, wet = G.sky ? 1 - 0.55 * (G.sky.wetness || 0) : 1;
          for (let j = 0; j < ph.w.length; j++) {
            const w = ph.w[j], sl = w.contact ? w.sliding : 0; if (sl < 1.6) continue;
            const soft = w.surf >= 2;
            if (SK && !soft) SK.lay(w, w.cx, w.cy, w.cz, clamp((sl - 1.4) / 7, 0, 1) * wet, hw);
            if (puff && sl > 2.2 && Math.random() < clamp(sl / 8, 0.35, 1)) G.particles.spawn(soft ? 'dust' : 'tire', w.cx + rand(-0.15, 0.15), w.cy + 0.15, w.cz + rand(-0.15, 0.15), v.vx * 0.22 + rand(-0.3, 0.3), 0.5 + Math.min(sl, 12) * 0.05, v.vz * 0.22 + rand(-0.3, 0.3));
          }
          if (puff) v.tsT = 0.05;
        }
      } else if (G.particles && v.screech > 0.3 && v.onGround) { v.tsT = (v.tsT || 0) - dt; if (v.tsT <= 0) { v.tsT = 0.05; const bx = v.x - Math.sin(v.yaw) * v.s.wb * 0.5, bz = v.z - Math.cos(v.yaw) * v.s.wb * 0.5; G.particles.spawn(surfaceAt(v.x, v.z) >= 2 ? 'dust' : 'tire', bx + rand(-0.7, 0.7), v.y + 0.15, bz + rand(-0.7, 0.7), v.vx * 0.2, 0.6, v.vz * 0.2); } }
    }
  }
  // a rigid car rolling over someone lying in the road feels the bump
  _underCar() {
    const P = G.player, PL = G.peds ? G.peds.list : null; if (!PL) return;
    for (const v of G.vphys.dyn) {
      const ph = v.ph; if (v.speed < 2.5 || ph.body.sleeping || (v.x - P.x) ** 2 + (v.z - P.z) ** 2 > 3600 || ph.S.bike) continue;
      for (let i = 0; i < PL.length; i++) {
        const p = PL[i]; if (p.vehicle || p.removed || !(p.dead || p.downT > 0) || p.air) continue;
        const dx = p.x - v.x, dz = p.z - v.z; if (dx * dx + dz * dz > (v.hl + 1) ** 2) continue;
        for (let k = 0; k < ph.w.length; k++) {
          const W = ph.w[k]; if (!W.contact) continue; const wx = W.cx - p.x, wz = W.cz - p.z;
          if (wx * wx + wz * wz < 0.3 && G.time - (p._underT || 0) > 0.35) { p._underT = G.time; const b = ph.body; G.phys.impulse(v, 0, ph.S.m * 0.55, 0, W.cx, W.cy, W.cz); b.vx *= 0.985; b.vz *= 0.985; if (G.audio) G.audio.playAt('bodyHit', p.x, p.y + 0.3, p.z, 0.5); if (v.isPlayer && G.cam) G.cam.shake(0.18); if (!p.dead && p.damage) p.damage(v.speed * 2.2, v.isPlayer ? P : v.driver, 'car', 0, 0); }
        }
      }
    }
  }
  _collidePairs() {
    const L = this.list, n = L.length;
    for (let i = 0; i < n; i++) {
      const a = L[i]; if (a.ph && a.ph.on) continue;
      for (let j = i + 1; j < n; j++) {
        const b = L[j]; if (b.ph && b.ph.on) continue;
        if (!a.awake && !b.awake) continue;
        const dx = a.x - b.x, dz = a.z - b.z, rr = a.hl + b.hl + 0.3;
        if (dx * dx + dz * dz > rr * rr) continue;
        if (Math.abs(a.y - b.y) > 1.6) continue;
        if (!obbOverlap(a.x, a.z, a.hw, a.hl, a.yaw, b.x, b.z, b.hw, b.hl, b.yaw, _o)) continue;
        let ma = a.mass, mb = b.mass;
        if (a.parked) ma *= 1.6; if (b.parked) mb *= 1.6;
        const ia = 1 / ma, ib = 1 / mb, tot = ia + ib;
        const nx = _o.nx, nz = _o.nz, dep = _o.depth;
        a.x += nx * dep * ia / tot; a.z += nz * dep * ia / tot; b.x -= nx * dep * ib / tot; b.z -= nz * dep * ib / tot;
        // contact point
        closestOnObb(b.x, b.z, a.x, a.z, a.hw, a.hl, a.yaw, _cp); const c1x = _cp.x, c1z = _cp.z;
        closestOnObb(a.x, a.z, b.x, b.z, b.hw, b.hl, b.yaw, _cp);
        const cx = (c1x + _cp.x) / 2, cz = (c1z + _cp.z) / 2;
        const vr = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
        if (vr >= 0) continue;
        const e = 0.22, jimp = -(1 + e) * vr / tot;
        a.vx += jimp * ia * nx; a.vz += jimp * ia * nz; b.vx -= jimp * ib * nx; b.vz -= jimp * ib * nz;
        const imp = -vr;
        const rax = cx - a.x, raz = cz - a.z, rbx = cx - b.x, rbz = cz - b.z;
        const pk = a.isPlayer || b.isPlayer ? 0.045 : 0.035, pc = a.isPlayer || b.isPlayer ? 3.2 : 2.5; // hits involving the player spin cars harder
        a.angVel += clamp((raz * nx - rax * nz) * imp * pk * ib / tot * 2, -pc, pc);
        b.angVel -= clamp((rbz * nx - rbx * nz) * imp * pk * ia / tot * 2, -pc, pc);
        if (!a.awake) a.wake(); if (!b.awake) b.wake();
        a.awake = true; b.awake = true;
        a.impact(imp * (ib / tot) * 1.6, cx, cz, b); b.impact(imp * (ia / tot) * 1.6, cx, cz, a);
        if (G.police && imp > 4) { if (a.isPlayer && b.owner === 'police') G.police.crime('hitCop', b.x, b.z); else if (b.isPlayer && a.owner === 'police') G.police.crime('hitCop', a.x, a.z); else if ((a.isPlayer && b.driver) || (b.isPlayer && a.driver)) G.police.crime('hitCar', cx, cz); }
      }
    }
  }

  _glow(x, y, z, r, g, b, size) { const n = this.gn; if (n >= GLOWS) return; const P = this.glowPos, C = this.glowCol; P[n * 3] = x; P[n * 3 + 1] = y; P[n * 3 + 2] = z; C[n * 3] = r; C[n * 3 + 1] = g; C[n * 3 + 2] = b; this.glowSize[n] = size; this.gn = n + 1; }
  _occupant(ped, seat, body) {
    if (!ped || this.on >= OCC || !seat) return; const ch = ped.ch; if (!ch || ch.visible) return;
    const lk = ch.look || {}, n = this.on++, dead = !!ped.dead, sc = seat[3] || 1, o = n * 3;
    _e.set(dead ? 0.55 : -0.1 - (1 - sc) * 1.6, 0, dead ? 0.2 : 0); _q.setFromEuler(_e); _p.set(seat[0], seat[1], seat[2] + (1 - sc) * 0.25); _s.set(lk.bulk || 1, sc * (lk.height || 1), 1); _m3.compose(_p, _q, _s); _m3.premultiply(body); this.occ.setMatrixAt(n, _m3);
    let a = this.occSkin.array; _c.setHex(lk.skin ?? 0xc68a5c); a[o] = _c.r; a[o + 1] = _c.g; a[o + 2] = _c.b;
    a = this.occHair.array; _c2.setHex(lk.bald ? (lk.skin ?? 0xc68a5c) : lk.hat ? lk.hat : (lk.hair ?? 0x1a1410)); a[o] = _c2.r; a[o + 1] = _c2.g; a[o + 2] = _c2.b;
    a = this.occShirt.array; _c.setHex(lk.jacket ? lk.jacket : (lk.shirt ?? 0x2a2a2e)); a[o] = _c.r; a[o + 1] = _c.g; a[o + 2] = _c.b;
  }
  render(dt, cam) {
    const sky = G.sky, night = sky ? sky.lampsOn : 0, T = G.time, Q = G.quality;
    const cx = cam.position.x, cz = cam.position.z, far2 = (Q.far * 0.75) ** 2, lod2 = this.lodDist * this.lodDist, mid2 = this.midDist * this.midDist, L = this.list;
    for (const id in this.byType) { const bt = this.byType[id]; bt.nh = bt.ng = bt.nm = bt.nmg = bt.nl = bt.ns = 0; if (bt.neon) bt.neon.n = 0; }
    for (let i = 0; i < this._partList.length; i++) this._partList[i].n = 0;
    for (const k in this.wheelSets) this.wheelSets[k].n = 0;
    this.gn = 0; this.on = 0; this.hn = 0; let bn = 0, tn = 0, sn = 0, pn = 0, wantHero = null;
    const lite = !!Q.lite; if (lite) { _pmL.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); _frL.setFromProjectionMatrix(_pmL); } // Lite: cars outside the view are not drawn (no shadow maps there for them to cast into)
    VU.uTime.value = T; VU.uWet.value = sky && !sky.interior ? sky.wetness || 0 : 0;
    if (!this._shadowCamDone) this._shadowCam();
    // nearest vehicles get the full model
    const near = this._near; near.length = 0;
    for (let i = 0; i < L.length; i++) { const v = L[i]; v._d2 = (v.x - cx) ** 2 + (v.z - cz) ** 2; v._hi = false; if (v._d2 < lod2 && !v.hidden) near.push(v); }
    if (near.length > this.maxHi) near.sort(byDist);
    for (let i = 0; i < near.length && i < this.maxHi; i++) near[i]._hi = true;
    const dayDim = 0.3 + 0.7 * night;
    for (let i = 0; i < L.length; i++) {
      const v = L[i], bt = this.byType[v.type], d2 = v._d2;
      if (d2 > far2 || v.hidden) continue;
      if (lite && !v.isPlayer && d2 > 64) { _spL.center.set(v.x, v.y + 0.8, v.z); _spL.radius = (v.hl || 2.4) + 3 + night * 20; if (!_frL.intersectsSphere(_spL)) { this._vis(v, dt); continue; } } // (wider at night for the beam it throws ahead; its damage state still follows along)
      const nearT = v._hi || v.isPlayer; if (nearT && this.heroLOD && !bt.hi && !wantHero) wantHero = v.type;
      const hi = nearT && !!bt.hi && bt.nh < CAP, mid = !hi && !!bt.mid && (nearT || d2 < mid2) && bt.nm < CAP; if (!hi && !mid && bt.nl >= CAP) continue;
      const g = this.geo[v.type], s = v.s, bike = s.kind === 'bike', vs = this._vis(v, dt), md = vs.md;
      // chassis matrix from the full orientation v.q, and the body matrix on top of it. A rigid car (src/entities/vehphys.js)
      // has real suspension, weight transfer and lost wheels, so its body adds nothing; far kinematic cars build v.q from
      // yaw / ground pitch / roll and add the sprung body pitch and roll, heave and the missing-wheel tilt.
      const dyn = !!(v.ph && v.ph.on);
      if (!dyn) { _e.set(v.pitch, v.yaw, v.roll); v.q.setFromEuler(_e); }
      _q.copy(v.q); _p.set(v.x, v.y, v.z); _s.set(1, 1, 1); _m.compose(_p, _q, _s);
      if (dyn) { _s.set(1, v.exploded ? 0.86 : 1, 1); _p.set(0, v.exploded ? -0.06 : 0, 0).applyQuaternion(_q).add(_v3.set(v.x, v.y, v.z)); _m2.compose(_p, _q, _s); }
      else {
        const wg = vs.wgone, tiltP = bike ? 0 : (wg[0] + wg[1] - wg[2] - wg[3]) * 0.05, tiltR = bike ? 0 : (wg[1] + wg[3] - wg[0] - wg[2]) * 0.06, sink = (wg[0] + wg[1] + wg[2] + wg[3]) * 0.05 + (v.tireBurst && !bike ? s.wr * 0.16 : 0);
        const lt = v.landedT !== undefined ? T - v.landedT : 9, heave = (lt < 0.8 ? -0.07 * Math.exp(-6 * lt) * Math.cos(17 * lt) : 0) + (v.onGround ? 0 : 0.04);
        _e.set(v.bodyPitch + tiltP, 0, v.bodyRoll + tiltR); _q2.setFromEuler(_e); _q.multiply(_q2);
        _s.set(1, v.exploded ? 0.86 : 1, 1); _p.set(0, v.exploded ? -0.06 : heave - sink - (v.tune && v.tune.ride || 0) /* TUNE: lowered suspension */, 0).applyQuaternion(_q).add(_v3.set(v.x, v.y, v.z)); _m2.compose(_p, _q, _s);
        if (bike) _m.copy(_m2);
      }
      const upright = _m2.elements[5] > 0.6;
      // ---- lamp state: the shader works out each lamp from these bits (blink and siren phases match the glow sprites)
      const alive = !v.dead && !v.exploded, on = v.lights && alive, fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
      const brokeF = (vs.dent[0] > 0.45 || v.crushF > 0.85 || (vs.det & 64) ? 1 : 0) | (vs.dent[1] > 0.45 || v.crushF > 0.85 || (vs.det & 64) ? 2 : 0), brokeR = (vs.dent[2] > 0.5 || v.crushR > 0.9 ? 1 : 0) | (vs.dent[3] > 0.5 || v.crushR > 0.9 ? 2 : 0);
      if (brokeF & ~vs.bf && G.particles && d2 < 80 * 80) for (let j = 0; j < 2; j++) if ((brokeF & ~vs.bf) >> j & 1 && g.head[j]) { const l = g.head[j]; _p.set(l[0], l[1], l[2]).applyMatrix4(_m2); G.particles.burst('glass', _p.x, _p.y, _p.z, 7, 2.5); }
      vs.bf = brokeF;
      const tl = alive ? (v.braking ? 4.6 : on ? 1.0 : 0) : 0;
      let ind = v.hazard ? 2 : v.indicator; // set by a driver: 1 left, -1 right, 2 hazards, 0 off; left undefined it is guessed from the steering
      if (ind === undefined) { if (!alive || !v.driver || v.parked) ind = 0; else { if (Math.abs(v.steer) > 0.1 && v.speed < 13 && v.speed > 0.6) { v._ind = v.steer > 0 ? 1 : -1; v._indT = 0.8; } else if (v._indT > 0) { v._indT -= dt; if (v._indT <= 0) v._ind = 0; } ind = v._ind || 0; } }
      const bl = alive && ((T * 1.5 + vs.seed) % 1) < 0.5 ? 4 : 0, rev = alive && v.vf < -0.4 && v.throttle < 0;
      let sA = 0, sB = 0; if (v.siren && alive) { const t = (T * 1.25 + vs.seed) % 1, fl = (t * 6) % 1 < 0.6; sA = t < 0.5 && fl ? 7 : 0; sB = t >= 0.5 && fl ? 7 : 0; }
      // ---- body instance (and every fitted part that moves with it)
      _c.setHex(v.color); const hp = v.health / v.maxHealth; _c.multiplyScalar(1 - (1 - hp) * 0.2);
      const mesh = hi ? bt.hi : mid ? bt.mid : bt.lo, n = hi ? bt.nh++ : mid ? bt.nm++ : bt.nl++, u = mesh.userData, o = n * 4;
      mesh.setMatrixAt(n, _m2);
      const bits = (on ? 1 : 0) | (alive && v.braking ? 2 : 0) | (rev ? 4 : 0) | (v.siren && alive ? 8 : 0) | (alive ? 16 : 0) | (alive && v.engineOn && v.driver ? 32 : 0);
      IV[0] = _c.r; IV[1] = _c.g; IV[2] = _c.b; IV[3] = md.finish;
      IV[4] = bits; IV[5] = ind; IV[6] = brokeF | (brokeR << 2); IV[7] = vs.seed;
      IV[8] = v.crushF; IV[9] = v.crushR; IV[10] = v.hl; IV[11] = v.char > 0 ? 1 : 0;
      IV[12] = vs.dent[0]; IV[13] = vs.dent[1]; IV[14] = vs.dent[2]; IV[15] = vs.dent[3];
      IV[16] = vs.hoodA; IV[17] = vs.bootA; IV[18] = vs.bumpF; IV[19] = vs.bumpR;
      IV[20] = Math.min(1, vs.dirt0 + v.dist / 40000); IV[21] = md.plate; IV[22] = v.burning > 0 ? Math.min(0.75, v.burning / BURN_T * 0.75) : 0; IV[23] = Math.round(vs.doorA[0] * 255) + 256 * Math.round(vs.doorA[1] * 255) + 65536 * vs.rdP;
      IV[24] = md.color2; IV[25] = md.livery; IV[26] = md.flags | vs.det; IV[27] = md.headlight;
      putBody(mesh, n);
      if ((hi || mid || !this.heroLOD) && md.parts.length) for (let k = 0; k < md.parts.length; k++) { const pm = this._part(v.type, md.parts[k]); if (pm && pm.n < CAP) { pm.im.setMatrixAt(pm.n, _m2); putBody(pm.im, pm.n++); } }
      let a;
      vs.lens[0] = brokeF & 1 ? 1 : 0; vs.lens[1] = brokeF & 2 ? 1 : 0;
      if (hi && bt.glass && !v.exploded && bt.ng < CAP) this._glass(bt.glass, bt.ng, vs);
      if (hi && bt.shadow && bt.ns < CAP) bt.shadow.setMatrixAt(bt.ns++, _m2);
      if (mid && bt.midGlass && !v.exploded && bt.nmg < CAP) { const k = bt.nmg++, ga = bt.midGlass.userData.dm.array, go = k * 4; bt.midGlass.setMatrixAt(k, _m2); ga[go] = v.crushF; ga[go + 1] = v.crushR; ga[go + 2] = v.hl; ga[go + 3] = 0; this._glass(bt.midGlass, k, vs); }
      // neon underglow: emissive strips and a pool of light on the road
      if (md.neon >= 0 && alive && (hi || mid || !this.heroLOD)) { const nm = this._neon(v.type), c = _c2.setHex(md.neon); if (nm.n < CAP) { nm.im.setMatrixAt(nm.n, _m2); nm.im.setColorAt(nm.n, _c3.copy(c).multiplyScalar(2.2 + night * 2)); nm.n++; }
        if (upright && pn < MAXV && v.onGround) { _p.set(v.x, v.y + 0.05, v.z); _e.set(0, v.yaw, 0); _q2.setFromEuler(_e); _s.set(s.W * 1.9, 1, s.L * 1.2); _m3.compose(_p, _q2, _s); this.neonPool.setMatrixAt(pn, _m3); this.neonPool.setColorAt(pn, _c3.copy(c).multiplyScalar(0.25 + 0.75 * night)); pn++; } }
      // steam from a holed radiator; the engine-fire smoke below 55% health is Vehicles.update's
      if (alive && G.particles && d2 < 70 * 70 && (vs.hoodA > 0.15 || v.crushF > 0.4 || (vs.det & 8)) && hp >= 0.55) { vs.steam -= dt; if (vs.steam <= 0) { vs.steam = 0.22; const k = s.kind === 'bike' ? 0.2 : v.hl * 0.62; G.particles.spawn('smoke', v.x + fx * k + rand(-0.3, 0.3), v.y + s.H * 0.62, v.z + fz * k + rand(-0.3, 0.3), v.vx * 0.3 + rand(-0.2, 0.2), rand(0.8, 1.4), v.vz * 0.3 + rand(-0.2, 0.2)); } }
      a = u.dm.array; a[o] = v.crushF; a[o + 1] = v.crushR; a[o + 2] = v.hl; a[o + 3] = v.char > 0 ? 1 : 0;
      if (hi && bt.glass && !v.exploded && bt.ng < CAP) { const k = bt.ng++, ga = bt.glass.userData.dm.array, go = k * 4; bt.glass.setMatrixAt(k, _m2); ga[go] = v.crushF; ga[go + 1] = v.crushR; ga[go + 2] = v.hl; ga[go + 3] = 0; }
      // ---- occupants
      if (hi && !bike && (v.driver || v.passengers.length) && !(G.chars && G.chars._seatPass)) { // the character batch seats real bodies when it can
        if (v.driver) this._occupant(v.driver === 'player' ? G.player : v.driver, g.seats[0], _m2);
        for (let k = 0; k < v.passengers.length; k++) { const p = v.passengers[k]; this._occupant(p, g.seats[Math.min(g.seats.length - 1, p.seat || k + 1)], _m2); }
      }
      // ---- wheels
      if (d2 < 200 * 200) {
        const ws = hi ? this._wheelSet(md.rim || g.wheelKey) : this.wheelSets.lod, W = ws.im.instanceMatrix.array, cap = ws.im.instanceMatrix.count, ww = g.wheelW, r = s.wr, drop = v.onGround ? 0 : Math.min(0.08, (v.airTime || 0) * 0.5), spin = v.wheelSpin % TAU;
        const WF = ws.im.userData.aWf.array, hubs = hi && !bike && this.hubs, HB = hubs ? hubs.instanceMatrix.array : null, tw = md.tyreW, wyD = dyn ? v.wheelY : null;
        if (hubs) _c2.setHex(g.caliper);
        for (let k = 0; k < g.wheels.length; k++) {
          if (ws.n >= cap) break; if (vs.wgone[k]) continue;
          // physics wheel wi (twin rear wheels follow their side): its tyre state, suspension travel, steer and spin on a rigid car
          const w = g.wheels[k], wi = k < 4 ? k : (k & 1 ? 3 : 2), ty = Math.max(vs.tyre[k] || 0, v.tyreState ? v.tyreState[wi] || 0 : 0) || ((v.tireBurst && !bike) || v.exploded ? 1 : 0), wy = ty === 2 ? r * 0.7 : ty === 1 ? r * 0.84 : r;
          _m3.makeTranslation(w[0], wyD && wyD[wi] !== undefined ? wyD[wi] : wy - drop, w[1]); _m3.premultiply(_m); // a rigid car's hub is where its suspension put it
          const sa = dyn ? (v.wheelSteer[wi] || 0) : w[2] ? v.steer : 0;
          if (sa !== 0) { _m2b.makeRotationY(sa); _m3.multiply(_m2b); }
          if (hubs && this.hn < 160) { const e = _m3.elements, q = this.hn * 16, ca = hubs.userData.aCal.array, c3 = this.hn * 3; HB[q] = e[0] * ww; HB[q + 1] = e[1] * ww; HB[q + 2] = e[2] * ww; HB[q + 3] = 0; HB[q + 4] = e[4] * r; HB[q + 5] = e[5] * r; HB[q + 6] = e[6] * r; HB[q + 7] = 0; HB[q + 8] = e[8] * r; HB[q + 9] = e[9] * r; HB[q + 10] = e[10] * r; HB[q + 11] = 0; HB[q + 12] = e[12]; HB[q + 13] = e[13]; HB[q + 14] = e[14]; HB[q + 15] = 1; ca[c3] = _c2.r; ca[c3 + 1] = _c2.g; ca[c3 + 2] = _c2.b; this.hn++; }
          _m2b.makeRotationX(dyn ? (v.wheelRot[wi] || 0) % TAU : spin); _m3.multiply(_m2b);
          const e = _m3.elements, q = ws.n * 16;
          W[q] = e[0] * ww; W[q + 1] = e[1] * ww; W[q + 2] = e[2] * ww; W[q + 3] = 0; W[q + 4] = e[4] * r; W[q + 5] = e[5] * r; W[q + 6] = e[6] * r; W[q + 7] = 0; W[q + 8] = e[8] * r; W[q + 9] = e[9] * r; W[q + 10] = e[10] * r; W[q + 11] = 0; W[q + 12] = e[12]; W[q + 13] = e[13]; W[q + 14] = e[14]; W[q + 15] = 1;
          const f4 = ws.n * 4; WF[f4] = ty; WF[f4 + 1] = v.exploded ? 1 : 0; WF[f4 + 2] = md.rimColor; WF[f4 + 3] = tw;
          ws.n++;
        }
      }
      // ---- glows: seen from the side they face
      if (d2 < 320 * 320 && alive) {
        const dist = Math.sqrt(d2) + 0.01, tx = (cx - v.x) / dist, tz = (cz - v.z) / dist, facing = tx * fx + tz * fz, ff = Math.min(1, Math.max(0, facing * 1.6 + 0.3)), fr = Math.min(1, Math.max(0, -facing * 1.6 + 0.3));
        if (on && ff > 0) { const k = ff * dayDim * 1.5, hc = HL_COL[md.headlight]; for (let j = 0; j < g.head.length; j++) { if ((brokeF >> j) & 1) continue; const l = g.head[j]; _p.set(l[0], l[1], l[2]).applyMatrix4(_m2); this._glow(_p.x, _p.y, _p.z, k * hc[0], k * 0.93 * hc[1], k * 0.78 * hc[2], 1.5); } }
        if (tl > 0 && fr > 0) { const k = fr * (v.braking ? 1.5 : 0.55) * dayDim; for (let j = 0; j < g.tail.length; j++) { if ((brokeR >> j) & 1) continue; const l = g.tail[j]; _p.set(l[0], l[1], l[2]).applyMatrix4(_m2); this._glow(_p.x, _p.y, _p.z, k, k * 0.06, k * 0.04, v.braking ? 1.25 : 0.8); } }
        if (bl > 0 && ind !== 0) { const sd = ind === 2 ? 0 : ind > 0 ? 1 : -1, k = 0.9 * dayDim; for (let h = 0; h < 2; h++) { const arr = h ? g.tail : g.head; for (let j = 0; j < arr.length; j++) { const l = arr[j]; if (sd !== 0 && l[0] * sd < 0) continue; _p.set(l[0] + Math.sign(l[0]) * 0.08, l[1] - 0.04, l[2]).applyMatrix4(_m2); this._glow(_p.x, _p.y, _p.z, k, k * 0.5, k * 0.08, 0.7); } } }
        for (let j = 0; j < g.bar.length; j++) { const l = g.bar[j], kind = l[3]; let r0 = 0, g0 = 0, b0 = 0, sz = 2.2;
          if (kind === 9) { if (!sA) continue; r0 = 2.2; g0 = 0.1; b0 = 0.08; } else if (kind === 10) { if (!sB) continue; r0 = 0.12; g0 = 0.3; b0 = 2.4; } else if (kind === 12) { if (!on) continue; r0 = 0.9 * dayDim; g0 = 0.75 * dayDim; b0 = 0.4 * dayDim; sz = 0.9; } else if (kind === 13) { r0 = 0.8 * dayDim; g0 = 0.5 * dayDim; b0 = 0.1 * dayDim; sz = 1.4; } else continue;
          const dk = kind < 11 ? 0.55 + 0.45 * night : 1; _p.set(l[0], l[1], l[2]).applyMatrix4(_m2); this._glow(_p.x, _p.y, _p.z, r0 * dk, g0 * dk, b0 * dk, sz); }
        if (night > 0.2 && d2 < 150 * 150 && v.onGround && upright) {
          if (on && brokeF < 3 && bn < MAXV) { _p.set(v.x + fx * (v.hl + 0.2), v.y + 0.07, v.z + fz * (v.hl + 0.2)); _e.set(0, v.yaw, 0); _q.setFromEuler(_e); _s.set(bike ? 3.4 : 6.4, 1, 17); _m3.compose(_p, _q, _s); this.beams.setMatrixAt(bn++, _m3); }
          if (tl > 0 && tn < MAXV && d2 < 90 * 90) { const k = v.braking ? 5.2 : 3; _p.set(v.x - fx * (v.hl + k * 0.32), v.y + 0.07, v.z - fz * (v.hl + k * 0.32)); _e.set(0, v.yaw, 0); _q.setFromEuler(_e); _s.set(s.W * 1.5, 1, k); _m3.compose(_p, _q, _s); this.tails.setMatrixAt(tn++, _m3); }
        }
      }
      if (this.blobs && d2 < 90 * 90 && sn < MAXV && v.onGround) { _p.set(v.x, v.y + 0.04, v.z); _e.set(0, v.yaw, 0); _q.setFromEuler(_e); _s.set(s.W * 1.5, 1, s.L * 1.25); _m3.compose(_p, _q, _s); this.blobs.setMatrixAt(sn++, _m3); }
    }
    for (const id in this.byType) {
      const bt = this.byType[id];
      flush(bt.hi, bt.nh); flush(bt.mid, bt.nm); flush(bt.lo, bt.nl); flush(bt.glass, bt.ng); flush(bt.midGlass, bt.nmg);
      if (bt.shadow) { bt.shadow.count = bt.ns; if (bt.ns) bt.shadow.instanceMatrix.needsUpdate = true; }
    }
    this._debrisUpdate(dt);
    for (let i = 0; i < this._partList.length; i++) { const pm = this._partList[i]; flush(pm.im, pm.n); }
    for (const id in this.byType) { const nm = this.byType[id].neon; if (nm) { nm.im.count = nm.n; if (nm.n) { nm.im.instanceMatrix.needsUpdate = true; nm.im.instanceColor.needsUpdate = true; } } }
    this.neonPool.count = pn; if (pn) { this.neonPool.instanceMatrix.needsUpdate = true; this.neonPool.instanceColor.needsUpdate = true; }
    for (const k in this.wheelSets) { const ws = this.wheelSets[k]; if (ws.n) ws.im.userData.aWf.needsUpdate = true; }
    flush(this.hubs, this.hn);
    if (wantHero) this._buildHero(wantHero); // at most one hero model per frame, for a type a near car is waiting on
    for (const k in this.wheelSets) { const ws = this.wheelSets[k]; ws.im.count = ws.n; if (ws.n) ws.im.instanceMatrix.needsUpdate = true; }
    this.occ.count = this.on; if (this.on) { this.occ.instanceMatrix.needsUpdate = true; this.occSkin.needsUpdate = this.occShirt.needsUpdate = this.occHair.needsUpdate = true; }
    const gg = this.glows.geometry; gg.setDrawRange(0, this.gn); if (this.gn) { gg.attributes.position.needsUpdate = true; gg.attributes.color.needsUpdate = true; gg.attributes.size.needsUpdate = true; }
    this.glowMat.uniforms.uScale.value = (G.gfx ? G.gfx.renderH : G.renderer.domElement.height) * 0.55; if (G.scene && G.scene.fog && G.scene.fog.density !== undefined) this.glowMat.uniforms.fogDensity.value = G.scene.fog.density;
    const wet = sky ? sky.wetness || 0 : 0;
    this.beams.count = bn; if (bn) this.beams.instanceMatrix.needsUpdate = true; this.beamMat.opacity = (0.26 + wet * 0.2) * night;
    this.tails.count = tn; if (tn) this.tails.instanceMatrix.needsUpdate = true; this.tailMat.opacity = (0.04 + wet * 0.03) * night; // additive in HDR: keep it a faint wash, bloom does the rest
    if (this.blobs) { this.blobs.count = sn; this.blobs.instanceMatrix.needsUpdate = true; }
  }
  // per-vehicle visual state: paint finish, plate, dirt, fitted parts and the damage the body shows (kept apart from the physics)
  _vis(v, dt) {
    let s = v.vis;
    if (!s) {
      const h = (Math.imul(v.id, 2654435761) >>> 0) / 4294967296;
      s = v.vis = { dent: [0, 0, 0, 0], hood: 0, boot: 0, hoodA: 0, bootA: 0, bumpF: 0, bumpR: 0, glass: [0, 0, 0, 0], lens: [0, 0], door: [0, 0], doorA: [0, 0], rd: 0, rdA: 0, rdS: 0, rdP: 0, det: 0, tyre: [0, 0, 0, 0, 0, 0], wgone: [0, 0, 0, 0, 0, 0],
        seed: (v.id * 0.618) % 1, plate: v.id % 8, dirt0: Math.pow(h, 1.8) * 0.5, flakeC: -1, md: null, mdKey: '', steam: 0, bf: 0, wreck: false };
      if (v.mods === undefined && !v.isPlayer && v.owner !== 'player' && !v.mission) { let r = (v.id * 7919) % 2147483647 || 1; v.mods = randomMods(v.type, () => (r = (r * 16807) % 2147483647) / 2147483647); }
    }
    if (s.mdV !== (v._modsV || 0) || s.mdC !== v.color || !s.md) { s.mdV = v._modsV || 0; s.mdC = v.color; s.md = this._decode(v, s); }
    if (v.exploded && !s.wreck) this._wreck(v, s);
    else if (!v.exploded && s.hp !== undefined && s.hp < v.maxHealth && v.health >= v.maxHealth && !v.crushF && !v.crushR) { // repaired (health restored)
      s.dent.fill(0); s.glass.fill(0); s.door.fill(0); s.rd = 0; s.tyre.fill(0); s.wgone.fill(0); s.hood = s.boot = s.hoodA = s.bootA = s.bumpF = s.bumpR = s.det = 0; s.wreck = false; }
    s.hp = v.health;
    const k = Math.min(1, dt * 9); s.hoodA += (s.hood - s.hoodA) * k; s.bootA += (s.boot - s.bootA) * k;
    for (let i = 0; i < 2; i++) { const t = s.door[i] + (s.door[i] > 0.05 && v.speed > 2 ? Math.sin(G.time * 9 + i) * 0.04 : 0); s.doorA[i] += (t - s.doorA[i]) * Math.min(1, dt * 6); }
    if (s.rd > 0 || s.rdA > 0) { s.rdA += (s.rd - s.rdA) * Math.min(1, dt * 7); if (s.rd === 0 && s.rdA < 0.01) s.rdA = 0; s.rdP = s.rdA > 0 ? (s.rdS ? 128 : 0) + Math.round(s.rdA * 127) : 0; } // a back door (setRearDoor)
    return s;
  }
  // mods (plain JSON) -> the numbers the shaders and meshes use
  _decode(v, s) {
    const m = v.mods || {}, st = v.s, slots = MOD_SLOTS[v.type] || {}, ok = (slot, val) => Array.isArray(slots[slot]) && slots[slot].includes(val);
    const hex = (c) => { _c.setHex(c); return Math.round(_c.r ** (1 / 2.2) * 255) * 65536 + Math.round(_c.g ** (1 / 2.2) * 255) * 256 + Math.round(_c.b ** (1 / 2.2) * 255); }; // 0xRRGGBB, sRGB
    let finish = FINISHES.indexOf(m.finish); if (finish < 0) finish = st.taxi || st.police || st.armored || st.bus || v.type === 'medic' || v.type === 'atlas' ? 0 : (Math.imul(v.color | 0, 2246822519) >>> 0) % 10 < 6 ? 1 : 0;
    const c2 = m.color2 != null ? m.color2 : (finish === 2 ? 0x7a3cc8 : (v.color & 0xffffff) > 0x808080 ? 0x14151a : 0xeeeeee);
    const parts = [], flags = 0 | (ok('bumperF', m.bumperF) && m.bumperF !== 'stock' ? 1 : 0) | (ok('bumperR', m.bumperR) && m.bumperR !== 'stock' ? 2 : 0) | (ok('spoiler', m.spoiler) && m.spoiler !== 'stock' ? 4 : 0) | (m.bonnet === 'carbon' ? 256 : 0);
    for (const slot of ['spoiler', 'bumperF', 'bumperR', 'skirts', 'bonnet', 'cage']) { const val = m[slot]; if (ok(slot, val) && val !== 'stock' && val !== 'none' && val !== 'carbon') parts.push(slot + ':' + val); }
    const tyre = ['stock', 'low', 'offroad'].indexOf(m.tyre), rim = m.rim && RIMS[m.rim] !== undefined && st.kind !== 'bike' ? RIMS[m.rim] + (m.rimColor != null ? '' : st.st && st.st.rimDark ? 'd' : '') : null;
    return { finish, color2: hex(c2), livery: Math.max(0, LIVERIES.indexOf(m.livery)), flags, headlight: Math.max(0, ['white', 'xenon', 'yellow'].indexOf(m.headlight)), plate: s.plate + 8 * Math.max(0, ['valencia', 'classic', 'vanity'].indexOf(m.plate)),
      parts, rim, rimColor: m.rimColor != null ? hex(m.rimColor) : 0, tyreW: Math.max(0, tyre) + (m.tyreLetters === 'off' || m.tyreLetters === false ? 4 : 0), tint: [0, 0.18, 0.36, 0.58][Math.max(0, ['none', 'light', 'dark', 'limo'].indexOf(m.tint))], neon: m.neon != null && m.neon !== false ? m.neon : -1 };
  }
  _glass(m, k, s) {
    const U = m.userData, o = k * 4; let a = U.aDn.array; a[o] = s.dent[0]; a[o + 1] = s.dent[1]; a[o + 2] = s.dent[2]; a[o + 3] = s.dent[3];
    a = U.aGb.array; a[o] = s.glass[0]; a[o + 1] = s.glass[1]; a[o + 2] = s.glass[2]; a[o + 3] = s.glass[3];
    a = U.aGl.array; a[o] = s.lens[0]; a[o + 1] = s.lens[1]; a[o + 2] = Math.round(s.doorA[0] * 255) + 256 * Math.round(s.doorA[1] * 255) + 65536 * s.rdP; a[o + 3] = s.det;
    a = U.aGt.array; a[o] = s.md ? s.md.tint : 0;
  }
  // a fitted part's mesh (type + 'slot:variant'), built on first use
  _part(type, key) {
    const bt = this.byType[type]; let p = bt.parts[key];
    if (p === undefined) { const geo = modPartGeometry(type, bt.hero || this.geo[type], key); p = bt.parts[key] = geo ? { im: this._mk(geo, bt.bodyMat, CAP, 'body'), n: 0 } : null; if (p) this._partList.push(p); }
    return p;
  }
  _neon(type) {
    const bt = this.byType[type]; if (!bt.neon) { const im = new THREE.InstancedMesh(neonGeometry(type), this.neonMat, CAP); im.count = 0; im.frustumCulled = false; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.setColorAt(0, _c3.set(0, 0, 0)); this.scene.add(im); bt.neon = { im, n: 0 }; }
    return bt.neon;
  }
  // wheel set for a rim design key ('7', '3d'), built on first use
  _wheelSet(key) {
    let ws = this.wheelSets[key];
    if (!ws) { const dark = String(key).endsWith('d'); ws = this.wheelSets[key] = { im: this._mk(wheelGeometry(parseInt(key, 10), dark, this.heroLOD), this.wheelMat, 160, 'wheel'), n: 0 }; }
    return ws;
  }
  _glass2(v, s, win) { if (s.glass[win] >= 1) return; s.glass[win] = 1; if (G.particles) { const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), lf = win === 0 ? v.hl * 0.25 : win === 1 ? -v.hl * 0.45 : 0, ll = win === 2 ? v.hw : win === 3 ? -v.hw : 0; G.particles.burst('glass', v.x + fx * lf + fz * ll, v.y + v.s.H * 0.72, v.z + fz * lf - fx * ll, 16, 3.2); } }
  // ---- detachable parts: called from damage and by anyone else (gunfire, explosions). Visual only.
  // part: 'bonnet' | 'doorL' | 'doorR' | 'bumperF' | 'bumperR'; impulse: { x, y, z } world velocity added to the piece (optional)
  detach(v, part, impulse) {
    const bit = DETACH[part]; if (!bit || v.s.kind !== 'car') return false;
    const s = this._vis(v, 0); if (s.det & bit) return false;
    const g = this.geo[v.type]; if ((part === 'bonnet' && !(g.hinge[1] > 0)) || (part === 'bumperR' && v.s.bed)) return false;
    s.det |= bit;
    if (part === 'doorL' || part === 'doorR') this._glass2(v, s, part === 'doorL' ? 2 : 3);
    if (part === 'bonnet') s.hood = s.hoodA = 0;
    const variant = part === 'bumperF' || part === 'bumperR' ? s.md && s.md.parts.find((p) => p.startsWith(part + ':')) : null;
    this._spawnDebris(v, s, part, variant, impulse);
    return true;
  }
  loseWheel(v, i, impulse) {
    const g = this.geo[v.type], s = this._vis(v, 0); if (!g.wheels[i] || s.wgone[i] || v.s.kind === 'bike') return false;
    s.wgone[i] = 1; const w = g.wheels[i]; this._bodyMatrix(v, _m3); _p.set(w[0], v.s.wr, w[1]).applyMatrix4(_m3);
    const sd = Math.sign(w[0]) || 1, fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), out = _v3.set(fz * sd, 0, -fx * sd);
    this._addDebris({ wheel: (s.md.rim || g.wheelKey), ww: g.wheelW, r: v.s.wr, rimColor: s.md.rimColor, tyreW: s.md.tyreW, pos: _p.clone(), q: new THREE.Quaternion().setFromRotationMatrix(_m3), vel: new THREE.Vector3(v.vx + out.x * 3 + (impulse ? impulse.x : 0), 2 + (impulse ? impulse.y : 0), v.vz + out.z * 3 + (impulse ? impulse.z : 0)), w: new THREE.Vector3(rand(-6, 6), rand(-2, 2), rand(-6, 6)), rad: v.s.wr * 0.9 });
    if (G.particles) G.particles.burst('spark', _p.x, _p.y, _p.z, 10, 4);
    return true;
  }
  setTyre(v, i, state) { const s = this._vis(v, 0); s.tyre[i] = state === 'gone' ? 2 : state === 'flat' ? 1 : 0; return true; }
  setDoor(v, side, open) { const s = this._vis(v, 0); s.door[side === 'R' || side < 0 ? 1 : 0] = clamp(+open || 0, 0, 1); return true; }
  // a back door of a four-door car (one at a time): side +1 left / -1 right, open 0..1. False when the car has none.
  setRearDoor(v, side, open) { const g = this.geo[v.type]; if (!g || !g.rearDoor) return false; const s = this._vis(v, 0), sd = side === 'R' || side < 0 ? 1 : 0; open = clamp(+open || 0, 0, 1); if (open > 0) s.rdS = sd; else if (sd !== s.rdS) return true; s.rd = open; return true; }
  // the body matrix, as drawn
  _bodyMatrix(v, out) {
    if (v.q) _q.copy(v.q); else { _e.set(v.pitch + (v.bodyPitch || 0), v.yaw, v.roll + (v.bodyRoll || 0)); _q.setFromEuler(_e); }
    return out.compose(_p.set(v.x, v.y, v.z), _q, _s.set(1, 1, 1));
  }
  // geometry of a detached part, in car-local coordinates (the matrix pivots it about its centre)
  _debrisGeo(type, part, variant) {
    const key = type + '|' + part + '|' + (variant || ''); let d = this._dGeo[key];
    if (d !== undefined) return d;
    const bt = this.byType[type], ids = DETACH_IDS[part], src = variant ? (this._part(type, variant) || {}).im : null, geo = src ? src.geometry : (bt.hero || this.geo[type]).body;
    const A = geo.attributes.aM.array, P = geo.attributes.position.array, keep = [];
    for (let t = 0; t < A.length / 12; t++) { const pid = A[t * 12 + 3]; if (variant || ids.includes(pid)) keep.push(t); }
    if (!keep.length) return (this._dGeo[key] = null);
    const g = new THREE.BufferGeometry(), c = new THREE.Vector3();
    for (const [name, size] of [['position', 3], ['normal', 3], ['color', 3], ['uv', 2], ['aM', 4]]) {
      const src2 = geo.attributes[name].array, dst = new Float32Array(keep.length * 3 * size);
      keep.forEach((t, j) => dst.set(src2.subarray(t * 3 * size, (t + 1) * 3 * size), j * 3 * size)); if (name === 'aM') for (let i = 3; i < dst.length; i += 4) dst[i] = 0;
      g.setAttribute(name, new THREE.BufferAttribute(dst, size));
    }
    for (const t of keep) for (let k = 0; k < 3; k++) c.add(_v3.set(P[(t * 3 + k) * 3], P[(t * 3 + k) * 3 + 1], P[(t * 3 + k) * 3 + 2]));
    c.divideScalar(keep.length * 3);
    d = this._dGeo[key] = { im: this._mk(g, bt.bodyMat, 24, 'body'), n: 0, c };
    this._partList.push(d); return d;
  }
  _spawnDebris(v, s, part, variant, impulse) {
    const dg = this._debrisGeo(v.type, part, variant); if (!dg) return;
    this._bodyMatrix(v, _m3); const pos = dg.c.clone().applyMatrix4(_m3), q = new THREE.Quaternion().setFromRotationMatrix(_m3);
    const out = _v3.copy(dg.c).setY(0); if (out.lengthSq() < 1e-4) out.set(0, 0, 1); out.normalize().applyQuaternion(q);
    const kick = part === 'bonnet' ? 2 : 2.5, vel = new THREE.Vector3(v.vx * 0.8 + out.x * kick, (part === 'bonnet' ? 4 : 1.2) + rand(0, 1.5), v.vz * 0.8 + out.z * kick);
    if (impulse) vel.add(_v3.set(impulse.x || 0, impulse.y || 0, impulse.z || 0));
    this._addDebris({ dg, type: v.type, color: v.color, md: s.md, dirt: Math.min(1, s.dirt0 + v.dist / 40000), char: v.char > 0 ? 1 : 0, plate: s.md.plate, pos, q, vel, w: new THREE.Vector3(rand(-4, 4), rand(-3, 3), rand(-4, 4)), rad: part === 'bonnet' ? 0.05 : 0.15 });
    if (G.particles) G.particles.burst('debris', pos.x, pos.y, pos.z, 6, 4);
  }
  _addDebris(d) { d.life = 0; d.rest = false; d.bounces = 0; this.debris.push(d); if (this.debris.length > 40) this.debris.shift(); }
  // flying and settled pieces: simple rigid-body flight, bounces on the ground, then rest
  _debrisUpdate(dt) {
    const D = this.debris;
    for (let i = D.length - 1; i >= 0; i--) {
      const d = D[i]; d.life += dt; if (d.life > 90) { D.splice(i, 1); continue; }
      if (!d.rest && dt > 0) {
        d.vel.y -= 16 * dt; d.pos.addScaledVector(d.vel, dt);
        const wl = d.w.length(); if (wl > 1e-4) { _q2.setFromAxisAngle(_v3.copy(d.w).divideScalar(wl), wl * dt); d.q.premultiply(_q2); }
        const gy = groundHeight(d.pos.x, d.pos.z) + d.rad;
        if (d.pos.y < gy) { d.pos.y = gy; if (d.vel.y < 0) d.vel.y *= -0.28; d.vel.x *= 0.6; d.vel.z *= 0.6; d.w.multiplyScalar(0.55); d.bounces++;
          if (d.bounces > 2 && d.vel.lengthSq() < 1.2) { d.rest = true; _v3.set(0, 1, 0).applyQuaternion(d.q); const up = _v3.y; _e.setFromQuaternion(d.q, 'YXZ'); if (!d.wheel) { _e.set(up < 0 ? Math.PI : 0, _e.y, 0, 'YXZ'); d.q.setFromEuler(_e); } else { _e.set(0, _e.y, Math.PI / 2, 'YXZ'); d.q.setFromEuler(_e); } } }
      }
      if (d.wheel) { // drawn with the wheels of its rim design
        const ws = this._wheelSet(d.wheel); if (ws.n >= ws.im.instanceMatrix.count) continue;
        _m3.compose(d.pos, d.q, _s.set(d.ww, d.r, d.r)); ws.im.setMatrixAt(ws.n, _m3); const WF = ws.im.userData.aWf.array, f4 = ws.n * 4; WF[f4] = 0; WF[f4 + 1] = 0; WF[f4 + 2] = d.rimColor; WF[f4 + 3] = d.tyreW; ws.n++;
      } else {
        const pm = d.dg; if (pm.n >= 24) continue;
        _m3.compose(d.pos, d.q, _s.set(1, 1, 1)); _m2b.makeTranslation(-d.dg.c.x, -d.dg.c.y, -d.dg.c.z); _m3.multiply(_m2b); pm.im.setMatrixAt(pm.n, _m3);
        _c.setHex(d.color); IV.fill(0); IV[0] = _c.r; IV[1] = _c.g; IV[2] = _c.b; IV[3] = d.md.finish; IV[7] = 0; IV[10] = 3; IV[11] = d.char; IV[12] = IV[13] = IV[14] = IV[15] = 0.25; IV[20] = d.dirt; IV[21] = d.plate; IV[22] = d.char; IV[24] = d.md.color2; IV[25] = d.md.livery; IV[26] = d.md.flags & 256;
        putBody(pm.im, pm.n++);
      }
    }
  }
  // an explosion: the bonnet goes up, a door or a bumper may go, glass is gone, the shell is charred
  _wreck(v, s) {
    s.wreck = true; s.hood = Math.max(s.hood, 0.6 + Math.random() * 0.4); s.boot = Math.max(s.boot, 0.3 + Math.random() * 0.4); s.bumpF = s.bumpF || (Math.random() < 0.5 ? 0.7 : -0.7); s.bumpR = s.bumpR || (Math.random() < 0.5 ? 0.5 : -0.5);
    for (let i = 0; i < 4; i++) s.dent[i] = Math.min(1, s.dent[i] + 0.35); s.glass.fill(1);
    if (v.s.kind !== 'car') return;
    if (Math.random() < 0.65) this.detach(v, 'bonnet', { x: rand(-2, 2), y: rand(6, 10), z: rand(-2, 2) });
    for (const d of ['doorL', 'doorR']) if (Math.random() < 0.3) this.detach(v, d, { x: rand(-3, 3), y: rand(2, 5), z: rand(-3, 3) }); else s.door[d === 'doorL' ? 0 : 1] = Math.random() * 0.4;
    for (const b of ['bumperF', 'bumperR']) if (Math.random() < 0.4) this.detach(v, b, { x: rand(-2, 2), y: rand(1, 3), z: rand(-2, 2) });
    if (Math.random() < 0.25) this.loseWheel(v, Math.floor(Math.random() * 4), { x: rand(-3, 3), y: rand(3, 6), z: rand(-3, 3) });
  }
  _buildHero(id) {
    const bt = this.byType[id]; if (bt.hi) return;
    const t0 = performance.now(), g0 = bt.hero = buildVehicleGeometry(id, 0); this.heroMs = (this.heroMs || 0) + performance.now() - t0;
    bt.hi = this._mk(g0.body, bt.bodyMat, CAP, 'body'); if (bt.shadow) bt.hi.castShadow = false;
    bt.glass = g0.glass ? this._mk(g0.glass, bt.glassMat, CAP, 'glass') : null;
  }
  // let the sun's shadow camera see the layer that carries hero cars' low-detail shadow casters
  _shadowCam() {
    if (!G.quality.shadows) { this._shadowCamDone = true; return; }
    this.scene.traverse((o) => { if (o.isDirectionalLight && o.castShadow && !this._shadowCamDone) { o.shadow.camera.layers.enable(this.shadowLayer); this._shadowCamDone = true; } });
    if (!this._shadowCamDone && (this._scTries = (this._scTries || 0) + 1) > 20) { this._shadowCamDone = true; for (const id in this.byType) { const bt = this.byType[id]; if (bt.shadow) { bt.shadow.removeFromParent(); bt.shadow = null; } if (bt.hi) bt.hi.castShadow = true; } }
  }
}
const byDist = (a, b) => a._d2 - b._d2;

// ray vs vehicle box (uses body box from ground clearance to roof)
function rayObbLocal(ox, oy, oz, dx, dy, dz, v) {
  if (v.ph && v.ph.on) { // ray into the body frame, then a slab test on the box
    const b = v.ph.body, cx = b.x + b.r0 * b.ox + b.r1 * b.oy + b.r2 * b.oz, cy = b.y + b.r3 * b.ox + b.r4 * b.oy + b.r5 * b.oz, cz = b.z + b.r6 * b.ox + b.r7 * b.oy + b.r8 * b.oz;
    const px = ox - cx, py = oy - cy, pz = oz - cz;
    const o0 = px * b.r0 + py * b.r3 + pz * b.r6, o1 = px * b.r1 + py * b.r4 + pz * b.r7, o2 = px * b.r2 + py * b.r5 + pz * b.r8;
    const d0 = dx * b.r0 + dy * b.r3 + dz * b.r6, d1 = dx * b.r1 + dy * b.r4 + dz * b.r7, d2 = dx * b.r2 + dy * b.r5 + dz * b.r8;
    let t0 = 0, t1 = Infinity;
    const sl = (o, d, h) => { if (Math.abs(d) < 1e-8) return Math.abs(o) <= h; let a = (-h - o) / d, c = (h - o) / d; if (a > c) { const t = a; a = c; c = t; } if (a > t0) t0 = a; if (c < t1) t1 = c; return t0 <= t1; };
    if (!sl(o0, d0, b.hx) || !sl(o1, d1, b.hy) || !sl(o2, d2, b.hz)) return -1;
    return t0;
  }
  const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), rx = fz, rz = -fx;
  const px = ox - v.x, pz = oz - v.z;
  const lof = px * fx + pz * fz, lor = px * rx + pz * rz, ldf = dx * fx + dz * fz, ldr = dx * rx + dz * rz;
  let tmin = 0, tmax = Infinity;
  const slab = (o, d, h) => { if (Math.abs(d) < 1e-8) return Math.abs(o) <= h; let t1 = (-h - o) / d, t2 = (h - o) / d; if (t1 > t2) { const t = t1; t1 = t2; t2 = t; } tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2); return tmin <= tmax; };
  if (!slab(lof, ldf, v.hl)) return -1; if (!slab(lor, ldr, v.hw)) return -1;
  const y0 = v.y + 0.15, y1 = v.y + v.s.H;
  if (Math.abs(dy) < 1e-8) { if (oy < y0 || oy > y1) return -1; } else { let t1 = (y0 - oy) / dy, t2 = (y1 - oy) / dy; if (t1 > t2) { const t = t1; t1 = t2; t2 = t; } tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2); if (tmin > tmax) return -1; }
  return tmin;
}
void isWater;

// An instanced attribute goes to the GPU again only when the part of it that is drawn changed since the last upload (a
// hash of its words): a street of parked cars, and the paint / damage / mod attributes of nearly every car, are the same
// frame after frame, and each upload is a call into the driver (about seventy a frame before).
function dirty(a, n) {
  const w = a._w || (a._w = new Uint32Array(a.array.buffer, a.array.byteOffset, a.array.length)); let h = 2166136261 ^ n;
  for (let i = 0; i < n; i++) h = Math.imul(h ^ w[i], 16777619);
  if (a._h === h) return false; a._h = h; return true;
}
function flush(m, c) { if (!m) return; m.count = c; if (!c) return; if (dirty(m.instanceMatrix, c * 16)) m.instanceMatrix.needsUpdate = true; const u = m.userData; for (const k in u) { const a = u[k]; if (a && a.isBufferAttribute && dirty(a, c * a.itemSize)) a.needsUpdate = true; } }

// Visible damage. A wrapper around Vehicle.impact records where the body was struck: corner dents, a bonnet or boot torn open,
// a bumper hanging off one end and windows that crack and then go. Purely visual; physics and health are untouched.
const _impact = Vehicle.prototype.impact;
Vehicle.prototype.impact = function (imp, cx, cz, other) { if (imp >= 4 && !this.invincible && !this.exploded) dentAt(this, imp, cx, cz); return _impact.call(this, imp, cx, cz, other); };
function dentAt(v, imp, cx, cz) {
  if (v.s.kind === 'bike') return;
  const s = G.vehicles && G.vehicles._vis ? G.vehicles._vis(v, 0) : null; if (!s) return;
  const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), dx = cx - v.x, dz = cz - v.z, lf = dx * fx + dz * fz, ll = dx * fz - dz * fx;
  const k = Math.min(0.5, (imp - 3) * 0.028) * (v.s.armored ? 0.35 : 1), front = lf > 0, left = ll > 0, side = Math.abs(lf) < v.hl * 0.45;
  const add = (i, a) => { s.dent[i] = Math.min(1, s.dent[i] + a); };
  if (side) { add(left ? 0 : 1, k * 0.6); add(left ? 2 : 3, k * 0.6); } else { const i = (front ? 0 : 2) + (left ? 0 : 1); add(i, k); add(i ^ 1, k * 0.3); }
  if (!side && imp > 9) {
    if (front && (s.dent[0] + s.dent[1] > 0.75 || v.crushF > 0.42)) s.hood = Math.min(1, Math.max(s.hood, 0.35) + Math.random() * 0.35);
    if (!front && (s.dent[2] + s.dent[3] > 0.8 || v.crushR > 0.45)) s.boot = Math.min(1, Math.max(s.boot, 0.3) + Math.random() * 0.4);
  }
  if (!side && imp > 7) { const key = front ? 'bumpF' : 'bumpR', was = Math.abs(s[key]); s[key] = (left ? 1 : -1) * Math.min(1, was + (imp - 6) * 0.045);
    if (was >= 0.9 && imp > 10 && v.s.kind === 'car') G.vehicles.detach(v, front ? 'bumperF' : 'bumperR', { x: (cx - v.x) * -0.5, y: 1, z: (cz - v.z) * -0.5 }); } // a hanging bumper drops off
  if (side && imp > 10 && v.s.kind === 'car') { const di = left ? 0 : 1; if (imp > 26 && s.door[di] > 0.1) G.vehicles.detach(v, left ? 'doorL' : 'doorR', { x: (v.x - cx) * 2, y: 2, z: (v.z - cz) * 2 }); else s.door[di] = Math.min(0.5, Math.max(s.door[di], 0.06 + (imp - 10) * 0.012)); } // sprung, then torn off
  // windows: crack, then shatter into the street
  const win = side ? (left ? 2 : 3) : front ? 0 : 1, before = s.glass[win];
  if (imp > 8) s.glass[win] = Math.min(1, s.glass[win] + (imp - 7) * (imp > 22 ? 0.2 : 0.045));
  if (before < 1 && s.glass[win] >= 1 && G.particles) { const lf2 = win === 0 ? v.hl * 0.25 : win === 1 ? -v.hl * 0.45 : 0, ll2 = win === 2 ? v.hw : win === 3 ? -v.hw : 0; G.particles.burst('glass', v.x + fx * lf2 + fz * ll2, v.y + v.s.H * 0.72, v.z + fz * lf2 - fx * ll2, 16, 3.2); }
}

// ---- the vehicle's visual API (render side; physics untouched). Small calls for customisation and for gunfire / explosion code:
//   v.setMods(mods)           fit parts, wheels, paint, liveries, tint, neon, headlight colour and plate style (plain JSON, see MOD_SLOTS)
//   v.detach(part, impulse)   'bonnet' | 'doorL' | 'doorR' | 'bumperF' | 'bumperR' flies off as a debris piece; impulse { x, y, z } m/s
//   v.loseWheel(i, impulse)   wheel i (order of the type's wheels: FL, FR, RL, RR, ...) comes off and rolls away; the corner sits on its hub
//   v.setTyre(i, state)       'ok' | 'flat' (shredded, on the rim) | 'gone' (rim only)
//   v.setDoor(side, open)     'L' | 'R', 0..1
// A tumbling or flipped wreck can set v.q (a THREE.Quaternion) to replace yaw/pitch/roll when drawn; v.pitch/v.roll work at any angle too.
Vehicle.prototype.setMods = function (mods) { this.mods = mods ? JSON.parse(JSON.stringify(mods)) : null; if (mods && mods.color != null) this.color = mods.color; this._modsV = (this._modsV || 0) + 1; return this; };
Vehicle.prototype.detach = function (part, impulse) { return G.vehicles ? G.vehicles.detach(this, part, impulse) : false; };
Vehicle.prototype.loseWheel = function (i, impulse) { return G.vehicles ? G.vehicles.loseWheel(this, i, impulse) : false; };
Vehicle.prototype.setTyre = function (i, state) { return G.vehicles ? G.vehicles.setTyre(this, i, state) : false; };
Vehicle.prototype.setDoor = function (side, open) { return G.vehicles ? G.vehicles.setDoor(this, side, open) : false; };
Vehicle.prototype.setRearDoor = function (side, open) { return G.vehicles ? G.vehicles.setRearDoor(this, side, open) : false; };
// TUNE: does a tyre shrug off this cause? ('bullet' | 'spike' | 'explosion'). Bulletproof tyres (v.tune.bulletproofTyres) stop all but explosions.
Vehicle.prototype.tyreProof = function (cause = 'bullet') { return !!(this.tune && this.tune.bulletproofTyres) && cause !== 'explosion'; };
