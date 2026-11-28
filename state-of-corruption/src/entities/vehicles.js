// Vehicles: arcade-sim physics, collisions, damage and instanced rendering.
import * as THREE from 'three';
import { G } from '../g.js';
import { clamp, damp, sign, obbOverlap, closestOnObb, pick, rand, TAU } from '../util.js';
import { VT, buildVehicleGeometry, wheelGeometry, occupantGeometry } from './vehicleTypes.js';
import { groundHeight, isWater, WATER_Y, surfaceAt } from '../world/map.js';
import { TEX } from '../world/textures.js';

const CAP = 30, MAXV = 100;
const GEAR_F = [0, 0.17, 0.33, 0.52, 0.74, 1.02];
const _o = { nx: 0, nz: 0, depth: 0 }, _cp = { x: 0, z: 0, inside: false, lf: 0, lr: 0 };
const _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _m3 = new THREE.Matrix4(), _m2b = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _c = new THREE.Color(), _c2 = new THREE.Color();
let NEXT_ID = 1;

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
  }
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
    this.vy = 6; this.onGround = false; this.angVel += rand(-2, 2);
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
    if (this.ai && this.ai.onHit) this.ai.onHit(imp, other);
  }

  update(dt) {
    const s = this.s;
    this.age += dt;
    if (this.hornT > 0) this.hornT -= dt;
    if (!this.awake) { this.speed = 0; this.vf = 0; this.slip = 0; this.screech = 0; return; }
    let fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    const surf = surfaceAt(this.x, this.z);
    const wet = G.sky ? G.sky.wetness : 0;
    let mu = (surf === 2 ? 0.62 : surf === 3 ? 0.72 : 1) * (1 - wet * 0.2);
    let thr = this.engineOn && !this.dead ? this.throttle : 0, steerIn = this.dead ? 0 : this.steerIn;
    const dmgK = this.health < this.maxHealth * 0.3 ? 0.62 : this.health < this.maxHealth * 0.55 ? 0.85 : 1;
    if (this.inWater) { thr = 0; }
    this.speed = Math.hypot(this.vx, this.vz);

    if (this.onGround && !this.inWater) {
      // ---- steering & yaw
      const spd = this.speed;
      const steerMax = s.steer / (1 + (spd / 21) * (spd / 21));
      const tgt = steerIn * steerMax;
      this.steer = damp(this.steer, tgt, Math.abs(tgt) > Math.abs(this.steer) ? 9 : 13, dt);
      let yawRate = this.vf * Math.tan(this.steer) / s.wb;
      const hb = this.handbrake && spd > 2;
      let maxYaw = s.gripG * mu / Math.max(Math.abs(this.vf), 5);
      if (hb) { yawRate *= 1.45; maxYaw *= 1.7; }
      yawRate = clamp(yawRate, -maxYaw, maxYaw);
      this.angVel = damp(this.angVel, yawRate, hb ? 6 : 11, dt);
      this.yaw += this.angVel * dt;
      fx = Math.sin(this.yaw); fz = Math.cos(this.yaw);
      const lx = fz, lz = -fx; // left
      let vf = this.vx * fx + this.vz * fz, vl = this.vx * lx + this.vz * lz;
      // ---- longitudinal
      let acc = 0;
      const top = s.top * (surf === 2 ? 0.6 : surf === 3 ? 0.75 : 1);
      if (thr > 0) {
        if (vf < -0.8) acc = s.brake * thr;
        else { const r = clamp(vf / top, 0, 1.2); acc = s.accel * thr * Math.max(0, 1 - r * r * 0.92) * dmgK * (0.55 + 0.45 * mu); if (vf < 6) acc *= 0.82 + 0.18 * (vf / 6); }
      } else if (thr < 0) {
        if (vf > 0.8) acc = s.brake * thr * mu;
        else { const r = clamp(-vf / (s.top * 0.3), 0, 1); acc = s.accel * 0.75 * thr * (1 - r * r) * dmgK; }
      }
      if (this.brakeIn > 0 && Math.abs(vf) > 0.05) acc -= sign(vf) * s.brake * this.brakeIn * mu;
      acc -= vf * Math.abs(vf) * s.drag;
      acc -= sign(vf) * (thr === 0 ? 1.5 : 0.25) * Math.min(1, Math.abs(vf));
      if (this.handbrake) acc -= sign(vf) * s.brake * 0.5 * Math.min(1, Math.abs(vf) * 0.5);
      if (this.parked) acc -= sign(vf) * 8 * Math.min(1, Math.abs(vf));
      this.braking = (thr < 0 && vf > 0.8) || (thr > 0 && vf < -0.8) || this.brakeIn > 0.1 || this.handbrake;
      const nvf = vf + acc * dt;
      if ((thr === 0 || this.parked) && Math.abs(nvf) < 0.12) vf = 0; else vf = nvf;
      // ---- lateral grip
      let grip = s.grip * mu;
      const aslip = Math.abs(vl);
      let sliding = false;
      if (hb) { grip *= 0.2; sliding = true; }
      else if (aslip > s.slip) { grip *= 0.42; sliding = true; }
      if (s.rwd && thr > 0.7 && Math.abs(this.steer) > steerMax * 0.55 && spd > 4 && spd < 26) { grip *= 0.6; }
      if (this.parked) grip = 12;
      vl *= Math.exp(-grip * dt);
      this.slip = aslip; this.vl = vl;
      const spin = s.rwd && thr > 0.9 && vf >= 0 && vf < 5 && s.accel > 9;
      this.screech = damp(this.screech, (sliding && aslip > 2.2) || spin || (this.braking && this.brakeIn > 0.9 && spd > 14) ? clamp(aslip / 8 + (spin ? 0.6 : 0), 0.25, 1) : 0, 12, dt);
      this.vx = fx * vf + lx * vl; this.vz = fz * vf + lz * vl; this.vf = vf;
      // visual body dynamics
      this.bodyRoll = damp(this.bodyRoll, clamp(this.angVel * vf * 0.0042, -0.085, 0.085) * (s.kind === 'bike' ? -6 : 1), 6, dt);
      this.bodyPitch = damp(this.bodyPitch, clamp(-acc * 0.0035, -0.045, 0.05), 6, dt);
      this.wheelSpin += (spin ? 30 : vf / s.wr) * dt;
      if (thr === 0 && this.steerIn === 0 && spd < 0.02 && Math.abs(this.angVel) < 0.01 && !this.isPlayer && !this.ai) { this.stillT = (this.stillT || 0) + dt; if (this.stillT > 1.5) { this.awake = false; this.vx = this.vz = 0; } } else this.stillT = 0;
    } else {
      this.yaw += this.angVel * dt; this.angVel *= Math.exp(-0.4 * dt);
      this.vf = this.vx * fx + this.vz * fz; this.screech = 0; this.braking = false;
      this.wheelSpin += (thr > 0 ? 40 : this.vf / s.wr) * dt;
      if (this.inWater) { const k = Math.exp(-2.2 * dt); this.vx *= k; this.vz *= k; }
    }
    // ---- integrate
    this.x += this.vx * dt; this.z += this.vz * dt; this.dist += this.speed * dt;
    // ---- ground following / flight
    const hF = groundHeight(this.x + fx * s.wb * 0.5, this.z + fz * s.wb * 0.5), hR = groundHeight(this.x - fx * s.wb * 0.5, this.z - fz * s.wb * 0.5);
    const gh = Math.max((hF + hR) / 2, Math.min(hF, hR));
    const water = gh < WATER_Y - 0.9; // deep enough to flood the engine
    if (this.onGround) {
      if (gh < this.y - 0.42) {
        this.onGround = false; this.vy = this.groundVy; this.airTime = 0; this.jumpFrom = { x: this.x, z: this.z };
      } else {
        this.y += (gh - this.y) * Math.min(1, dt * 26);
        this.groundVy = clamp(this.vf * (hF - hR) / s.wb, -4, 14);
        const tp = Math.atan2(hF - hR, s.wb); this.pitch = damp(this.pitch, -tp, 14, dt);
        const lx = fz, lz = -fx, hL = groundHeight(this.x + lx * this.hw * 0.8, this.z + lz * this.hw * 0.8), hRt = groundHeight(this.x - lx * this.hw * 0.8, this.z - lz * this.hw * 0.8);
        this.roll = damp(this.roll, -clamp(Math.atan2(hRt - hL, this.hw * 1.6), -0.3, 0.3), 12, dt);
        if (gh < WATER_Y - 0.15 && this.speed > 3 && G.particles && Math.random() < dt * 20) G.particles.burst('splash', this.x + fx * this.hl * 0.6, WATER_Y + 0.05, this.z + fz * this.hl * 0.6, 3, 3);
        if (gh < WATER_Y - 0.15) { const k = Math.exp(-1.2 * dt); this.vx *= k; this.vz *= k; }
      }
      if (water) this.enterWater();
    } else {
      this.vy -= 21 * dt; this.y += this.vy * dt; this.airTime += dt;
      this.pitch = damp(this.pitch, 0.12, 0.8, dt);
      if (water && this.y <= WATER_Y) {
        if (!this.inWater) this.enterWater();
        this.vy = damp(this.vy, -0.8, 5, dt);
        const floor = Math.max(gh, WATER_Y - 2.4); if (this.y < floor) { this.y = floor; this.vy = 0; }
      } else if (this.y <= gh) {
        this.y = gh; const imp = -this.vy; this.vy = 0; this.onGround = true; this.lastAir = this.airTime; this.landedT = G.time;
        if (imp > 7.5) { this.impact((imp - 4) * 1.1, this.x, this.z, null); }
        else if (imp > 3 && G.audio) G.audio.playAt('bump', this.x, this.y, this.z, clamp(imp / 12, 0.2, 0.8));
        this.bodyPitch = clamp(imp * 0.012, 0, 0.08);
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
    this.rpm = damp(this.rpm, clamp(0.22 + 0.78 * (av - lo) / (hi - lo), 0.18, 1) * (0.75 + 0.25 * Math.abs(thr)) + (!this.onGround && thr > 0 ? 0.3 : 0), 7, dt);
    // ---- damage states
    if (this.burning > 0 && !this.exploded) { this.burning += dt; if (this.burning > 5.5) this.explode(); }
    if (this.removeT > 0) { this.removeT -= dt; if (this.removeT <= 0) this.remove = true; }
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
      if (y > v.y + v.s.H + 0.2 || y + 1.7 < v.y) continue;
      const d2 = closestOnObb(p.x, p.z, v.x, v.z, v.hw, v.hl, v.yaw, _cp);
      if (!_cp.inside && d2 >= r * r) continue;
      let nx, nz, depth;
      if (_cp.inside) { // exit through the nearest side
        const fxv = Math.sin(v.yaw), fzv = Math.cos(v.yaw), lx = fzv, lz = -fxv;
        const pf = v.hl - Math.abs(_cp.lf), pl = v.hw - Math.abs(_cp.lr);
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
    const sub = dt > 1 / 40 ? 2 : 1, h = dt / sub;
    for (let k = 0; k < sub; k++) {
      for (let i = 0; i < this.list.length; i++) this.list[i].update(h);
      this._collidePairs();
    }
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
  _collidePairs() {
    const L = this.list, n = L.length;
    for (let i = 0; i < n; i++) {
      const a = L[i];
      for (let j = i + 1; j < n; j++) {
        const b = L[j];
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
        a.angVel += clamp((raz * nx - rax * nz) * imp * 0.035 * ib / tot * 2, -2.5, 2.5);
        b.angVel -= clamp((rbz * nx - rbx * nz) * imp * 0.035 * ia / tot * 2, -2.5, 2.5);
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
      // chassis matrix (ground pitch/roll) and body matrix (adds weight transfer and suspension heave)
      _e.set(v.pitch, v.yaw, v.roll); _q.setFromEuler(_e); _p.set(v.x, v.y, v.z); _s.set(1, 1, 1); _m.compose(_p, _q, _s);
      const lt = v.landedT !== undefined ? T - v.landedT : 9, heave = (lt < 0.8 ? -0.07 * Math.exp(-6 * lt) * Math.cos(17 * lt) : 0) + (v.onGround ? 0 : 0.04);
      _e.set(v.pitch + v.bodyPitch, v.yaw, v.roll + v.bodyRoll); _q.setFromEuler(_e);
      _s.set(1, v.exploded ? 0.86 : 1, 1); _p.set(v.x, v.y + (v.exploded ? -0.06 : heave), v.z); _m2.compose(_p, _q, _s);
      if (bike) _m.copy(_m2);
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
        for (let k = 0; k < g.wheels.length; k++) {
          if (ws.n >= cap) break; const w = g.wheels[k];
          _m3.makeTranslation(w[0], r - drop, w[1]); _m3.premultiply(_m);
          if (w[2] && v.steer !== 0) { _m2b.makeRotationY(v.steer); _m3.multiply(_m2b); }
          _m2b.makeRotationX(spin); _m3.multiply(_m2b);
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
