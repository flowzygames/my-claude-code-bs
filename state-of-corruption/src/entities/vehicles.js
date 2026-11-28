// Vehicles: damage, AI-facing state and instanced rendering. Near the player every car is a rigid body (vehphys.js on
// the engine in src/engine/physics.js); far traffic keeps the light kinematic lane model below.
import * as THREE from 'three';
import { G } from '../g.js';
import { clamp, damp, sign, obbOverlap, closestOnObb, pick, rand, TAU } from '../util.js';
import { VT, buildVehicleGeometry, wheelGeometry, occupantGeometry } from './vehicleTypes.js';
import { groundHeight, isWater, WATER_Y, surfaceAt } from '../world/map.js';
import { TEX } from '../world/textures.js';
import { installPhysics } from './physapi.js';
import { bikeUpright } from './vehphys.js';
import { PropPhysics } from '../world/propphys.js';

const CAP = 30, MAXV = 100;
const GEAR_F = [0, 0.17, 0.33, 0.52, 0.74, 1.02];
const _o = { nx: 0, nz: 0, depth: 0 }, _cp = { x: 0, z: 0, inside: false, lf: 0, lr: 0 };
const _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _m3 = new THREE.Matrix4(), _m2b = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _c = new THREE.Color(), _c2 = new THREE.Color();
let NEXT_ID = 1;
// lateral tyre force: linear up to the peak slip angle, then a sliding plateau a little below it
// (so a drift holds, and grip comes back as the car straightens)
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

  damage(amount, by = null, isBullet = false) {
    if (this.dead || this.exploded) return;
    if (this.s.armored) amount *= isBullet ? 0.25 : 0.5;
    if (this.invincible) return;
    this.health -= amount; this.lastHitT = G.time; if (by) this.lastHitBy = by;
    if (this.health <= 0) { this.health = 0; if (!this.burning) this.burning = 0.01; }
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
    const dmg = Math.pow(imp - 2, 1.45) * 5.5 * (other && other.mass ? clamp(other.mass / this.mass, 0.4, 1.6) : 1);
    this.damage(dmg, other && other.isPlayer ? 'player' : null);
    const lf = (cx - this.x) * this.fx + (cz - this.z) * this.fz;
    if (lf > 0) this.crushF = Math.min(1, this.crushF + imp * 0.012); else this.crushR = Math.min(1, this.crushR + imp * 0.012);
    if (G.audio) G.audio.playAt(imp > 9 ? 'crash' : 'bump', cx, this.y + 0.6, cz, clamp(imp / 18, 0.15, 1));
    if (G.particles && imp > 5) { G.particles.burst('spark', cx, this.y + 0.6, cz, Math.min(14, 3 + imp * 0.6), 5); if (imp > 10) G.particles.burst('debris', cx, this.y + 0.7, cz, 6, 6); }
    if (this.isPlayer && G.cam) G.cam.shake(clamp(imp / 30, 0.05, 0.7));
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
    if (!this.awake) { this.speed = 0; this.vf = 0; this.slip = 0; this.screech = 0; return; }
    let fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    const surf = surfaceAt(this.x, this.z);
    const wet = G.sky ? G.sky.wetness : 0;
    const mu = (surf === 2 ? 0.62 : surf === 3 ? 0.72 : 1) * (1 - wet * 0.18);
    let thr = this.engineOn && !this.dead ? this.throttle : 0;
    const steerIn = this.dead ? 0 : this.steerIn;
    const dmgK = this.health < this.maxHealth * 0.3 ? 0.62 : this.health < this.maxHealth * 0.55 ? 0.85 : 1;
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
      const soft = clamp(0.75 + (s.H - 1.3) * 0.55 + (s.kind === 'box' ? 0.15 : 0), 0.6, 1.5); // tall vans and SUVs wallow, supercars sit flat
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
        const tp = Math.atan2(hF - hR, s.wb); this.pitch = damp(this.pitch, -tp, 14, dt);
        const lx = fz, lz = -fx, hL = groundHeight(this.x + lx * this.hw * 0.8, this.z + lz * this.hw * 0.8), hRt = groundHeight(this.x - lx * this.hw * 0.8, this.z - lz * this.hw * 0.8);
        this.roll = damp(this.roll, -clamp(Math.atan2(hRt - hL, this.hw * 1.6), -0.3, 0.3), 12, dt);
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
    const av = Math.abs(this.vf), top = s.top;
    let g = 1; while (g < 5 && av > GEAR_F[g] * top * 0.96) g++;
    this.gear = g;
    const lo = GEAR_F[g - 1] * top * 0.8, hi = GEAR_F[g] * top;
    this.rpm = damp(this.rpm, clamp(0.22 + 0.78 * (av - lo) / (hi - lo), 0.18, 1) * (0.75 + 0.25 * Math.abs(thr)) + (!this.onGround && thr > 0 ? 0.3 : 0) + (this.screech > 0.5 && thr > 0.5 ? 0.12 : 0), 7, dt);
    // ---- damage states
    if (this.burning > 0 && !this.exploded) { this.burning += dt; if (this.burning > 5.5) this.explode(); }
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
    if (this.burning > 0 && !this.exploded) { this.burning += dt; if (this.burning > 5.5) this.explode(); }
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
    const top = s.top * (surf === 2 ? 0.6 : surf === 3 ? 0.75 : 1);
    if (thr > 0) {
      if (vf < -0.8) acc = s.brake * thr;
      else { const r = clamp(vf / top, 0, 1.2); acc = s.accel * thr * Math.max(0, 1 - r * r * 0.92) * dmgK * (0.55 + 0.45 * mu); if (vf < 6) acc *= 0.82 + 0.18 * (vf / 6); }
    } else if (thr < 0) {
      if (vf > 0.8) acc = s.brake * thr * mu;
      else { const r = clamp(-vf / (s.top * 0.3), 0, 1); acc = s.accel * 0.75 * thr * (1 - r * r) * dmgK; }
    }
    const braking = (thr < 0 && vf > 0.8) || (thr > 0 && vf < -0.8);
    if (this.brakeIn > 0 && avf > 0.05) acc -= Math.sign(vf) * s.brake * this.brakeIn * mu;
    acc -= vf * Math.abs(vf) * s.drag;
    acc -= Math.sign(vf) * (thr === 0 ? 1.5 : 0.25) * Math.min(1, avf);
    if (hb) acc -= Math.sign(vf) * s.brake * 0.42 * Math.min(1, avf * 0.5);
    if (this.parked) acc -= Math.sign(vf) * 8 * Math.min(1, avf);
    this.braking = braking || this.brakeIn > 0.1 || this.handbrake;
    // weight transfer: braking loads the nose, acceleration the tail (also drives the body pitch)
    this.ax = damp(this.ax || 0, acc, 10, h);
    const wt = clamp(this.ax / 9.81 * 0.42, -0.32, 0.32); // + = rearward
    // ---- tyres
    const a = s.wb * 0.5, b = s.wb * 0.5, kz2 = (s.L * s.L + s.W * s.W) / 12 * (bike ? 0.8 : 1.15);
    const muTot = s.gripG * mu * (1 - stun * 0.45) * (this.tireBurst ? 0.7 : 1);
    let muF = muTot * 0.5 * (1 - wt), muR = muTot * 0.5 * (1 + wt);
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
    const hb = this.handbrake && spd > 2;
    let maxYaw = s.gripG * mu / Math.max(Math.abs(this.vf), 5);
    if (hb) { yawRate *= 1.45; maxYaw *= 1.7; }
    yawRate = clamp(yawRate, -maxYaw, maxYaw);
    this.angVel = damp(this.angVel, yawRate, (hb ? 6 : 11) * (1 - stun * 0.8), h);
    this.yaw += this.angVel * h;
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), lx = fz, lz = -fx;
    let vf = this.vx * fx + this.vz * fz, vl = this.vx * lx + this.vz * lz;
    let acc = 0;
    const top = s.top * (surf === 2 ? 0.6 : surf === 3 ? 0.75 : 1);
    if (thr > 0) {
      if (vf < -0.8) acc = s.brake * thr;
      else { const r = clamp(vf / top, 0, 1.2); acc = s.accel * thr * Math.max(0, 1 - r * r * 0.92) * dmgK * (0.55 + 0.45 * mu); if (vf < 6) acc *= 0.82 + 0.18 * (vf / 6); }
    } else if (thr < 0) {
      if (vf > 0.8) acc = s.brake * thr * mu;
      else { const r = clamp(-vf / (s.top * 0.3), 0, 1); acc = s.accel * 0.75 * thr * (1 - r * r) * dmgK; }
    }
    if (this.brakeIn > 0 && Math.abs(vf) > 0.05) acc -= Math.sign(vf) * s.brake * this.brakeIn * mu;
    acc -= vf * Math.abs(vf) * s.drag;
    acc -= Math.sign(vf) * (thr === 0 ? 1.5 : 0.25) * Math.min(1, Math.abs(vf));
    if (this.handbrake) acc -= Math.sign(vf) * s.brake * 0.5 * Math.min(1, Math.abs(vf) * 0.5);
    if (this.parked) acc -= Math.sign(vf) * 8 * Math.min(1, Math.abs(vf));
    this.braking = (thr < 0 && vf > 0.8) || (thr > 0 && vf < -0.8) || this.brakeIn > 0.1 || this.handbrake;
    const nvf = vf + acc * h;
    if ((thr === 0 || this.parked) && Math.abs(nvf) < 0.12) vf = 0; else vf = nvf;
    let grip = s.grip * mu * (1 - stun * 0.6);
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
        if (G.time - (this._bumpT || 0) > 0.25) { this._bumpT = G.time; this.landedT = G.time; this.lastAir = 0; if (G.audio) G.audio.playAt('bump', this.x, this.y, this.z, clamp(m * 2.2 * k, 0.15, 0.6)); if (this.isPlayer && G.cam) { G.cam.shake(clamp(m * k * 0.9, 0.05, 0.3)); G.cam.punch(0, -m * 0.5, 0); } }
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

// ---- shading: one material covers paint, trim, lamps and interior. Per-vertex aM = (paint mask, lamp channel, shine);
// per-instance aTint (rgb paint, a marker lamps), aLa/aLb/aLc lamp levels, aDm (front crush, rear crush, half length, burnt).
const LAMP_GLSL = `
  { float k = aM.y; float g = 0.0;
    if (k > 0.5) {
      if (k < 1.5) g = aLa.x; else if (k < 2.5) g = aLa.y; else if (k < 3.5) g = aLa.z; else if (k < 4.5) g = aLa.w;
      else if (k < 5.5) g = aLb.x; else if (k < 6.5) g = aLb.y; else if (k < 7.5) g = aLb.z; else if (k < 8.5) g = aLb.w;
      else if (k < 9.5) g = aLc.x; else if (k < 10.5) g = aLc.y; else if (k < 11.5) g = aLc.z; else if (k < 12.5) g = aTint.a; else g = aLc.w;
    }
    vGlow = g * (1.0 - aDm.w); }`;
const CRUSH_GLSL = `
  { float wf = smoothstep(aDm.z - 1.7, aDm.z - 0.1, position.z) * aDm.x, wr = smoothstep(aDm.z - 1.7, aDm.z - 0.1, -position.z) * aDm.y;
    vehC = wf + wr; vehW = vehC + aDm.w * 0.3; vec3 q = position * 4.7;
    vehN = vec3(sin(q.y * 1.7 + q.z * 2.3), sin(q.x * 2.1 + q.z * 1.3 + 1.7), sin(q.x * 1.9 + q.y * 2.7 + 0.5)); }`;
function vehPatch(mat, mode) { // mode: 'body' | 'glass' | 'wheel'
  mat.onBeforeCompile = (sh) => {
    let vs = sh.vertexShader, fs = sh.fragmentShader;
    const decl = 'attribute vec3 aM;\n' + (mode === 'body' ? 'attribute vec4 aTint; attribute vec4 aLa; attribute vec4 aLb; attribute vec4 aLc; attribute vec4 aDm;\n' : mode === 'glass' ? 'attribute vec4 aDm;\n' : '') + 'varying float vPaint; varying float vGlow; varying float vShine; vec3 vehN; float vehW; float vehC;\n';
    let col = '\n  vPaint = aM.x; vShine = aM.z; vGlow = 0.0; vehW = 0.0; vehC = 0.0; vehN = vec3(0.0);\n';
    if (mode === 'body') col += '  vColor.rgb *= mix(vec3(1.0), aTint.rgb, aM.x); vColor.rgb *= mix(1.0, 0.05, aDm.w); vPaint *= 1.0 - aDm.w; vShine *= 1.0 - aDm.w * 0.9;\n' + LAMP_GLSL + CRUSH_GLSL;
    else if (mode === 'glass') col += CRUSH_GLSL; else col += '  vPaint = 0.0;\n';
    vs = vs.replace('#include <common>', '#include <common>\n' + decl).replace('#include <color_vertex>', '#include <color_vertex>' + col);
    if (mode !== 'wheel') vs = vs.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n  objectNormal = normalize(objectNormal + vehN * vehW * 0.5);')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  transformed += vehN * 0.055 * vehW; transformed.z -= sign(position.z) * vehC * 0.2 * (0.6 + 0.4 * sin(position.x * 4.3 + 1.0)); transformed.y -= vehC * 0.03;');
    fs = fs.replace('#include <common>', '#include <common>\nvarying float vPaint; varying float vGlow; varying float vShine;');
    if (mode === 'glass') {
      fs = fs.replace('#include <opaque_fragment>', '  { float vfr = pow(1.0 - clamp(abs(dot(normalize(vViewPosition), normal)), 0.0, 1.0), 3.0); diffuseColor.a = mix(min(0.96, diffuseColor.a + vPaint), 0.97, vfr); }\n#include <opaque_fragment>');
    } else {
      fs = fs.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += vColor.rgb * vGlow;');
      if (mat.isMeshStandardMaterial) fs = fs.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = mix(mix(0.95, 0.08, vShine), roughnessFactor, vPaint);')
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n  metalnessFactor = mix(vShine * vShine * 0.9, metalnessFactor, vPaint);')
        .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\n  material.clearcoat *= vPaint;\n#endif');
      else fs = fs.replace('#include <specularmap_fragment>', '#include <specularmap_fragment>\n  specularStrength *= mix(vShine, 1.0, vPaint);');
    }
    sh.vertexShader = vs; sh.fragmentShader = fs;
  };
  mat.customProgramCacheKey = () => 'veh-' + mode;
  return mat;
}
function beamTexture() { // low-beam pattern: bright near the car (top of the canvas), fading out ahead, two lobes
  const c = document.createElement('canvas'); c.width = 64; c.height = 128; const x = c.getContext('2d');
  x.globalCompositeOperation = 'lighter';
  for (const [cx, w, a] of [[22, 20, 0.34], [42, 20, 0.34], [32, 30, 0.22]]) { x.save(); x.translate(cx, 34); x.scale(1, 4.6); const g = x.createRadialGradient(0, 0, 0, 0, 0, w); g.addColorStop(0, `rgba(255,255,255,${a})`); g.addColorStop(0.45, `rgba(255,255,255,${a * 0.42})`); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(-w, -w, w * 2, w * 2); x.restore(); }
  x.globalCompositeOperation = 'destination-in'; const g = x.createLinearGradient(0, 0, 0, 128); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.16, 'rgba(0,0,0,1)'); g.addColorStop(0.6, 'rgba(0,0,0,0.5)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const A4 = (n) => new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage);
const A3 = (n) => new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
const GLOWS = MAXV * 8, OCC = 72;

export class Vehicles {
  constructor(scene) {
    this.scene = scene; this.list = []; this.byType = {}; this.geo = {};
    const Q = G.quality, env = !!Q.env, sh = !!Q.shadows;
    this.lodDist = Q.level >= 2 ? 70 : Q.level === 1 ? 52 : 38; this.maxHi = Q.level >= 2 ? 22 : Q.level === 1 ? 14 : 9;
    // paint + everything opaque
    this.paintMat = vehPatch(!env ? new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 120, specular: 0xa0a0a0 })
      : Q.level >= 2 ? new THREE.MeshPhysicalMaterial({ vertexColors: true, metalness: 0.32, roughness: 0.5, clearcoat: 1, clearcoatRoughness: 0.07, envMapIntensity: 1.2 })
        : new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.42, roughness: 0.22, envMapIntensity: 1.25 }), 'body');
    this.detailMat = this.paintMat;
    this.glassMat = vehPatch(env ? new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0, roughness: 0.09, transparent: true, opacity: 0.64, depthWrite: false, envMapIntensity: 3.2 })
      : new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 220, specular: 0xbbbbbb, transparent: true, opacity: 0.66, depthWrite: false }), 'glass');
    this.wheelMat = vehPatch(env ? new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.5, roughness: 0.4 }) : new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 70, specular: 0x777777 }), 'wheel');
    const mk = (geo, mat, cap, mode) => {
      const im = new THREE.InstancedMesh(geo, mat, cap); im.count = 0; im.frustumCulled = false; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      if (mode !== 'wheel') { im.userData.dm = A4(cap); geo.setAttribute('aDm', im.userData.dm); }
      if (mode === 'body') { for (const k of ['aTint', 'aLa', 'aLb', 'aLc']) { const a = A4(cap); geo.setAttribute(k, a); im.userData[k] = a; } im.castShadow = sh; im.receiveShadow = true; }
      else if (mode === 'glass') im.renderOrder = 2; else im.castShadow = sh;
      scene.add(im); return im;
    };
    this.tris = 0;
    for (const id in VT) {
      const g0 = this.geo[id] = buildVehicleGeometry(id, 0), g1 = buildVehicleGeometry(id, 1); this.tris += g0.tris;
      this.byType[id] = { hi: mk(g0.body, this.paintMat, CAP, 'body'), glass: g0.glass ? mk(g0.glass, this.glassMat, CAP, 'glass') : null, lo: mk(g1.body, this.paintMat, CAP, 'body'), nh: 0, ng: 0, nl: 0, lod: g1 };
      g0.wheelKey = g0.rim + (g0.rimDark ? 'd' : '');
    }
    // wheels: one instanced mesh per rim design in use, plus a distant one
    this.wheelSets = {}; for (const id in this.geo) { const g = this.geo[id]; if (!this.wheelSets[g.wheelKey]) this.wheelSets[g.wheelKey] = { im: mk(wheelGeometry(g.rim, g.rimDark), this.wheelMat, 160, 'wheel'), n: 0 }; }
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
      const hr = v.health / v.maxHealth;
      if (G.particles && (hr < 0.55 || v.burning > 0) && !v.exploded && !v.inWater) {
        const d2 = (v.x - cx) ** 2 + (v.z - cz) ** 2;
        if (d2 < 120 * 120) {
          v.smokeT -= dt;
          if (v.smokeT <= 0) {
            v.smokeT = v.burning > 0 ? 0.04 : hr < 0.25 ? 0.07 : 0.16;
            const fz = v.s.kind === 'bike' ? 0.2 : v.hl * 0.7, px = v.x + Math.sin(v.yaw) * fz, pz = v.z + Math.cos(v.yaw) * fz;
            if (v.burning > 0) G.particles.spawn('fire', px + rand(-0.4, 0.4), v.y + 0.9, pz + rand(-0.4, 0.4), rand(-0.4, 0.4), rand(1.5, 3), rand(-0.4, 0.4));
            G.particles.spawn(hr < 0.25 || v.burning > 0 ? 'smokeDark' : 'smoke', px, v.y + 1.0, pz, v.vx * 0.3 + rand(-0.3, 0.3), rand(1.2, 2.2), v.vz * 0.3 + rand(-0.3, 0.3));
          }
        }
      } else if (v.exploded && G.particles && v.removeT > 50) { v.smokeT -= dt; if (v.smokeT <= 0) { v.smokeT = 0.12; G.particles.spawn('smokeDark', v.x + rand(-0.6, 0.6), v.y + 1.1, v.z + rand(-0.6, 0.6), rand(-0.3, 0.3), rand(1.5, 2.5), rand(-0.3, 0.3)); if (v.removeT > 62) G.particles.spawn('fire', v.x + rand(-0.8, 0.8), v.y + 0.8, v.z + rand(-0.8, 0.8), 0, rand(1.5, 3), 0); } }
      // tyre smoke
      if (G.particles && v.screech > 0.3 && v.onGround) { v.tsT = (v.tsT || 0) - dt; if (v.tsT <= 0) { v.tsT = 0.05; const bx = v.x - Math.sin(v.yaw) * v.s.wb * 0.5, bz = v.z - Math.cos(v.yaw) * v.s.wb * 0.5; G.particles.spawn(surfaceAt(v.x, v.z) >= 2 ? 'dust' : 'tire', bx + rand(-0.7, 0.7), v.y + 0.15, bz + rand(-0.7, 0.7), v.vx * 0.2, 0.6, v.vz * 0.2); } }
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
    const cx = cam.position.x, cz = cam.position.z, far2 = (Q.far * 0.75) ** 2, lod2 = this.lodDist * this.lodDist, L = this.list;
    for (const id in this.byType) { const bt = this.byType[id]; bt.nh = bt.ng = bt.nl = 0; }
    for (const k in this.wheelSets) this.wheelSets[k].n = 0;
    this.gn = 0; this.on = 0; let bn = 0, tn = 0, sn = 0;
    // nearest vehicles get the full model
    const near = this._near; near.length = 0;
    for (let i = 0; i < L.length; i++) { const v = L[i]; v._d2 = (v.x - cx) ** 2 + (v.z - cz) ** 2; v._hi = false; if (v._d2 < lod2 && !v.hidden) near.push(v); }
    if (near.length > this.maxHi) near.sort(byDist);
    for (let i = 0; i < near.length && i < this.maxHi; i++) near[i]._hi = true;
    const dayDim = 0.3 + 0.7 * night, blinkOn = (T * 1.5) % 1 < 0.5;
    for (let i = 0; i < L.length; i++) {
      const v = L[i], bt = this.byType[v.type], d2 = v._d2;
      if (d2 > far2 || v.hidden) continue;
      const hi = (v._hi || v.isPlayer) && bt.nh < CAP; if (!hi && bt.nl >= CAP) continue;
      const g = this.geo[v.type], s = v.s, bike = s.kind === 'bike';
      // chassis matrix from the full orientation v.q (a rigid body: the suspension and weight transfer are real); far
      // kinematic cars build v.q from yaw / ground pitch / roll and add the old sprung body pitch and roll on top
      const dyn = !!(v.ph && v.ph.on);
      if (!dyn) { _e.set(v.pitch, v.yaw, v.roll); v.q.setFromEuler(_e); }
      _p.set(v.x, v.y, v.z); _s.set(1, 1, 1); _m.compose(_p, v.q, _s);
      if (dyn) { _s.set(1, v.exploded ? 0.86 : 1, 1); _m2.compose(_p, v.q, _s); }
      else {
        const lt = v.landedT !== undefined ? T - v.landedT : 9, heave = (lt < 0.8 ? -0.07 * Math.exp(-6 * lt) * Math.cos(17 * lt) : 0) + (v.onGround ? 0 : 0.04);
        _e.set(v.pitch + v.bodyPitch, v.yaw, v.roll + v.bodyRoll); _q2.setFromEuler(_e);
        _s.set(1, v.exploded ? 0.86 : 1, 1); _p.set(v.x, v.y + (v.exploded ? -0.06 : heave), v.z); _m2.compose(_p, _q2, _s);
        if (bike) _m.copy(_m2);
      }
      // ---- lamp state
      const alive = !v.dead && !v.exploded, on = v.lights && alive, fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
      const brokeF = v.crushF > 0.55 ? (v.crushF > 0.9 ? 3 : 1 + (v.id & 1)) : 0, brokeR = v.crushR > 0.6 ? (v.crushR > 0.92 ? 3 : 1 + (v.id & 1)) : 0;
      const hL = on && !(brokeF & 1) ? 5 : 0, hR = on && !(brokeF & 2) ? 5 : 0, tl = alive ? (v.braking ? 4.6 : on ? 1.0 : 0) : 0, tL = brokeR & 1 ? 0 : tl, tR = brokeR & 2 ? 0 : tl;
      let ind = v.indicator; // set by a driver: 1 left, -1 right, 2 hazards, 0 off; left undefined it is guessed from the steering
      if (ind === undefined) { if (!alive || !v.driver || v.parked) ind = 0; else { if (Math.abs(v.steer) > 0.1 && v.speed < 13 && v.speed > 0.6) { v._ind = v.steer > 0 ? 1 : -1; v._indT = 0.8; } else if (v._indT > 0) { v._indT -= dt; if (v._indT <= 0) v._ind = 0; } ind = v._ind || 0; } }
      const bl = alive && blinkOn ? 4 : 0, iL = ind > 0 ? bl : 0, iR = ind < 0 || ind === 2 ? bl : 0, rev = alive && v.vf < -0.4 && v.throttle < 0 ? 3 : 0;
      let sA = 0, sB = 0, sC = 0; if (v.siren && alive) { const ph = Math.floor(T * 7 + v.id * 0.5) % 4; sA = ph < 2 ? 7 : 0; sB = ph >= 2 ? 7 : 0; sC = (Math.floor(T * 14 + v.id) & 3) === 0 ? 5 : 0; }
      // ---- body instance
      _c.setHex(v.color); const hp = v.health / v.maxHealth; _c.multiplyScalar(1 - (1 - hp) * 0.28);
      const mesh = hi ? bt.hi : bt.lo, n = hi ? bt.nh++ : bt.nl++, u = mesh.userData, o = n * 4;
      mesh.setMatrixAt(n, _m2);
      let a = u.aTint.array; a[o] = _c.r; a[o + 1] = _c.g; a[o + 2] = _c.b; a[o + 3] = on ? 1.3 : 0;
      a = u.aLa.array; a[o] = hL; a[o + 1] = hR; a[o + 2] = tL; a[o + 3] = tR;
      a = u.aLb.array; a[o] = iL; a[o + 1] = iR; a[o + 2] = rev; a[o + 3] = alive && v.braking ? 4.6 : 0;
      a = u.aLc.array; a[o] = sA; a[o + 1] = sB; a[o + 2] = sC; a[o + 3] = alive ? 1.5 : 0;
      a = u.dm.array; a[o] = v.crushF; a[o + 1] = v.crushR; a[o + 2] = v.hl; a[o + 3] = v.char > 0 ? 1 : 0;
      if (hi && bt.glass && !v.exploded && bt.ng < CAP) { const k = bt.ng++, ga = bt.glass.userData.dm.array, go = k * 4; bt.glass.setMatrixAt(k, _m2); ga[go] = v.crushF; ga[go + 1] = v.crushR; ga[go + 2] = v.hl; ga[go + 3] = 0; }
      // ---- occupants
      if (hi && !bike && (v.driver || v.passengers.length)) {
        if (v.driver) this._occupant(v.driver === 'player' ? G.player : v.driver, g.seats[0], _m2);
        for (let k = 0; k < v.passengers.length; k++) { const p = v.passengers[k]; this._occupant(p, g.seats[Math.min(g.seats.length - 1, p.seat || k + 1)], _m2); }
      }
      // ---- wheels
      if (d2 < 200 * 200) {
        const ws = hi ? this.wheelSets[g.wheelKey] : this.wheelSets.lod, W = ws.im.instanceMatrix.array, cap = ws.im.instanceMatrix.count, ww = g.wheelW, r = s.wr, drop = v.onGround ? 0 : Math.min(0.08, (v.airTime || 0) * 0.5), spin = v.wheelSpin % TAU;
        const wy = dyn ? v.wheelY : null;
        for (let k = 0; k < g.wheels.length; k++) {
          if (ws.n >= cap) break; const w = g.wheels[k];
          // a rigid car: each wheel at its own suspension travel, steer and spin (twin rear wheels follow their side)
          const wi = k < 4 ? k : (k & 1 ? 3 : 2), ts = v.tyreState ? v.tyreState[wi] || 0 : 0, rr = ts ? r * (ts >= 2 ? 0.55 : 0.72) : r;
          _m3.makeTranslation(w[0], wy && wy[wi] !== undefined ? wy[wi] - (r - rr) : r - drop, w[1]); _m3.premultiply(_m);
          const sa = dyn ? (v.wheelSteer[wi] || 0) : w[2] ? v.steer : 0;
          if (sa !== 0) { _m2b.makeRotationY(sa); _m3.multiply(_m2b); }
          _m2b.makeRotationX(dyn ? (v.wheelRot[wi] || 0) % TAU : spin); _m3.multiply(_m2b);
          const e = _m3.elements, q = ws.n * 16;
          W[q] = e[0] * ww; W[q + 1] = e[1] * ww; W[q + 2] = e[2] * ww; W[q + 3] = 0; W[q + 4] = e[4] * r; W[q + 5] = e[5] * r; W[q + 6] = e[6] * r; W[q + 7] = 0; W[q + 8] = e[8] * r; W[q + 9] = e[9] * r; W[q + 10] = e[10] * r; W[q + 11] = 0; W[q + 12] = e[12]; W[q + 13] = e[13]; W[q + 14] = e[14]; W[q + 15] = 1;
          ws.n++;
        }
      }
      // ---- glows: seen from the side they face
      if (d2 < 320 * 320 && alive) {
        const dist = Math.sqrt(d2) + 0.01, tx = (cx - v.x) / dist, tz = (cz - v.z) / dist, facing = tx * fx + tz * fz, ff = Math.min(1, Math.max(0, facing * 1.6 + 0.3)), fr = Math.min(1, Math.max(0, -facing * 1.6 + 0.3));
        if (on && ff > 0) { const k = ff * dayDim * 1.5; for (let j = 0; j < g.head.length; j++) { if ((brokeF >> j) & 1) continue; const l = g.head[j]; _p.set(l[0], l[1], l[2]).applyMatrix4(_m2); this._glow(_p.x, _p.y, _p.z, k, k * 0.93, k * 0.78, 1.5); } }
        if (tl > 0 && fr > 0) { const k = fr * (v.braking ? 1.5 : 0.55) * dayDim; for (let j = 0; j < g.tail.length; j++) { if ((brokeR >> j) & 1) continue; const l = g.tail[j]; _p.set(l[0], l[1], l[2]).applyMatrix4(_m2); this._glow(_p.x, _p.y, _p.z, k, k * 0.06, k * 0.04, v.braking ? 1.25 : 0.8); } }
        if (bl > 0 && ind !== 0) { const sd = ind === 2 ? 0 : ind > 0 ? 1 : -1, k = 0.9 * dayDim; for (let h = 0; h < 2; h++) { const arr = h ? g.tail : g.head; for (let j = 0; j < arr.length; j++) { const l = arr[j]; if (sd !== 0 && l[0] * sd < 0) continue; _p.set(l[0] + Math.sign(l[0]) * 0.08, l[1] - 0.04, l[2]).applyMatrix4(_m2); this._glow(_p.x, _p.y, _p.z, k, k * 0.5, k * 0.08, 0.7); } } }
        for (let j = 0; j < g.bar.length; j++) { const l = g.bar[j], kind = l[3]; let r0 = 0, g0 = 0, b0 = 0, sz = 2.2;
          if (kind === 9) { if (!sA) continue; r0 = 2.2; g0 = 0.1; b0 = 0.08; } else if (kind === 10) { if (!sB) continue; r0 = 0.12; g0 = 0.3; b0 = 2.4; } else if (kind === 12) { if (!on) continue; r0 = 0.9 * dayDim; g0 = 0.75 * dayDim; b0 = 0.4 * dayDim; sz = 0.9; } else if (kind === 13) { r0 = 0.8 * dayDim; g0 = 0.5 * dayDim; b0 = 0.1 * dayDim; sz = 1.4; } else continue;
          const dk = kind < 11 ? 0.55 + 0.45 * night : 1; _p.set(l[0], l[1], l[2]).applyMatrix4(_m2); this._glow(_p.x, _p.y, _p.z, r0 * dk, g0 * dk, b0 * dk, sz); }
        if (night > 0.2 && d2 < 150 * 150 && v.onGround) {
          if (on && brokeF < 3 && bn < MAXV) { _p.set(v.x + fx * (v.hl + 0.2), v.y + 0.07, v.z + fz * (v.hl + 0.2)); _e.set(0, v.yaw, 0); _q.setFromEuler(_e); _s.set(bike ? 3.4 : 6.4, 1, 17); _m3.compose(_p, _q, _s); this.beams.setMatrixAt(bn++, _m3); }
          if (tl > 0 && tn < MAXV && d2 < 90 * 90) { const k = v.braking ? 5.2 : 3; _p.set(v.x - fx * (v.hl + k * 0.32), v.y + 0.07, v.z - fz * (v.hl + k * 0.32)); _e.set(0, v.yaw, 0); _q.setFromEuler(_e); _s.set(s.W * 1.5, 1, k); _m3.compose(_p, _q, _s); this.tails.setMatrixAt(tn++, _m3); }
        }
      }
      if (this.blobs && d2 < 90 * 90 && sn < MAXV && v.onGround) { _p.set(v.x, v.y + 0.04, v.z); _e.set(0, v.yaw, 0); _q.setFromEuler(_e); _s.set(s.W * 1.5, 1, s.L * 1.25); _m3.compose(_p, _q, _s); this.blobs.setMatrixAt(sn++, _m3); }
    }
    for (const id in this.byType) {
      const bt = this.byType[id];
      bt.hi.count = bt.nh; if (bt.nh) { bt.hi.instanceMatrix.needsUpdate = true; const u = bt.hi.userData; u.aTint.needsUpdate = u.aLa.needsUpdate = u.aLb.needsUpdate = u.aLc.needsUpdate = u.dm.needsUpdate = true; }
      bt.lo.count = bt.nl; if (bt.nl) { bt.lo.instanceMatrix.needsUpdate = true; const u = bt.lo.userData; u.aTint.needsUpdate = u.aLa.needsUpdate = u.aLb.needsUpdate = u.aLc.needsUpdate = u.dm.needsUpdate = true; }
      if (bt.glass) { bt.glass.count = bt.ng; if (bt.ng) { bt.glass.instanceMatrix.needsUpdate = true; bt.glass.userData.dm.needsUpdate = true; } }
    }
    for (const k in this.wheelSets) { const ws = this.wheelSets[k]; ws.im.count = ws.n; if (ws.n) ws.im.instanceMatrix.needsUpdate = true; }
    this.occ.count = this.on; if (this.on) { this.occ.instanceMatrix.needsUpdate = true; this.occSkin.needsUpdate = this.occShirt.needsUpdate = this.occHair.needsUpdate = true; }
    const gg = this.glows.geometry; gg.setDrawRange(0, this.gn); if (this.gn) { gg.attributes.position.needsUpdate = true; gg.attributes.color.needsUpdate = true; gg.attributes.size.needsUpdate = true; }
    this.glowMat.uniforms.uScale.value = G.renderer.domElement.height * 0.55; if (G.scene && G.scene.fog && G.scene.fog.density !== undefined) this.glowMat.uniforms.fogDensity.value = G.scene.fog.density;
    const wet = sky ? sky.wetness || 0 : 0;
    this.beams.count = bn; if (bn) this.beams.instanceMatrix.needsUpdate = true; this.beamMat.opacity = (0.26 + wet * 0.2) * night;
    this.tails.count = tn; if (tn) this.tails.instanceMatrix.needsUpdate = true; this.tailMat.opacity = (0.04 + wet * 0.03) * night; // additive in HDR: keep it a faint wash, bloom does the rest
    if (this.blobs) { this.blobs.count = sn; this.blobs.instanceMatrix.needsUpdate = true; }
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
