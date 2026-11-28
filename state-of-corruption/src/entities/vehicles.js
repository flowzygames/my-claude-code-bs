// Vehicles: arcade-sim physics, collisions, damage and instanced rendering.
import * as THREE from 'three';
import { G } from '../g.js';
import { clamp, damp, sign, obbOverlap, closestOnObb, pick, rand, TAU } from '../util.js';
import { VT, buildVehicleGeometry, wheelGeometry } from './vehicleTypes.js';
import { groundHeight, isWater, WATER_Y, surfaceAt } from '../world/map.js';
import { TEX } from '../world/textures.js';

const CAP = 30, MAXV = 100;
const GEAR_F = [0, 0.17, 0.33, 0.52, 0.74, 1.02];
const _o = { nx: 0, nz: 0, depth: 0 }, _cp = { x: 0, z: 0, inside: false, lf: 0, lr: 0 };
const _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _m3 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _c = new THREE.Color();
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

export class Vehicles {
  constructor(scene) {
    this.scene = scene; this.list = []; this.byType = {}; this.geo = {};
    const hq = G.quality.level >= 1;
    this.paintMat = hq ? new THREE.MeshStandardMaterial({ metalness: 0.55, roughness: 0.3, envMapIntensity: 1.1 }) : new THREE.MeshPhongMaterial({ shininess: 60, specular: 0x555555 });
    this.detailMat = hq ? new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.4, roughness: 0.35 }) : new THREE.MeshLambertMaterial({ vertexColors: true });
    this.wheelMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    for (const id in VT) {
      const g = this.geo[id] = buildVehicleGeometry(id);
      const mk = (geo, mat) => { const im = new THREE.InstancedMesh(geo, mat, CAP); im.count = 0; im.frustumCulled = false; im.castShadow = G.quality.shadows; im.receiveShadow = true; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(im); return im; };
      const paint = mk(g.paint, this.paintMat); paint.setColorAt(0, _c.set(0xffffff)); paint.instanceColor.setUsage(THREE.DynamicDrawUsage);
      this.byType[id] = { paint, detail: mk(g.detail, this.detailMat), n: 0 };
    }
    this.wheels = new THREE.InstancedMesh(wheelGeometry(), this.wheelMat, MAXV * 4); this.wheels.count = 0; this.wheels.frustumCulled = false; this.wheels.castShadow = G.quality.shadows; this.wheels.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(this.wheels);
    this.lampMat = new THREE.MeshBasicMaterial({});
    this.lamps = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), this.lampMat, MAXV * 6); this.lamps.count = 0; this.lamps.frustumCulled = false; this.lamps.setColorAt(0, _c.set(0xffffff)); this.lamps.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.lamps.instanceColor.setUsage(THREE.DynamicDrawUsage); scene.add(this.lamps);
    // headlight pools on the road
    const pg = new THREE.PlaneGeometry(1, 1); pg.rotateX(-Math.PI / 2); pg.translate(0, 0, 0.5);
    this.beamMat = new THREE.MeshBasicMaterial({ map: TEX.glow, color: 0xfff0d0, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    this.beams = new THREE.InstancedMesh(pg, this.beamMat, MAXV); this.beams.count = 0; this.beams.frustumCulled = false; this.beams.renderOrder = 3; scene.add(this.beams);
    // blob shadows when real shadows are off
    if (!G.quality.shadows) {
      const bg = new THREE.PlaneGeometry(1, 1); bg.rotateX(-Math.PI / 2);
      this.blobMat = new THREE.MeshBasicMaterial({ map: TEX.blob, transparent: true, opacity: 0.8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
      this.blobs = new THREE.InstancedMesh(bg, this.blobMat, MAXV); this.blobs.count = 0; this.blobs.frustumCulled = false; this.blobs.renderOrder = 1; scene.add(this.blobs);
    }
    this.onDestroyed = null;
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

  render(dt, cam) {
    const night = G.sky ? G.sky.lampsOn : 0, T = G.time;
    for (const id in this.byType) this.byType[id].n = 0;
    let wn = 0, ln = 0, bn = 0, sn = 0;
    const W = this.wheels.instanceMatrix.array, cx = cam.position.x, cz = cam.position.z, far2 = (G.quality.far * 0.75) ** 2;
    for (let i = 0; i < this.list.length; i++) {
      const v = this.list[i], bt = this.byType[v.type];
      const d2 = (v.x - cx) ** 2 + (v.z - cz) ** 2;
      if (d2 > far2 || bt.n >= CAP || v.hidden) continue;
      const g = this.geo[v.type], s = v.s;
      // chassis matrix (ground pitch/roll) and body matrix (adds weight transfer)
      _e.set(v.pitch, v.yaw, v.roll); _q.setFromEuler(_e); _p.set(v.x, v.y, v.z); _s.set(1, 1, 1);
      _m.compose(_p, _q, _s);
      _e.set(v.pitch + v.bodyPitch, v.yaw, v.roll + v.bodyRoll); _q.setFromEuler(_e);
      const crush = 1 - (v.crushF + v.crushR) * 0.035;
      _s.set(1, 1 - (v.exploded ? 0.12 : 0), crush); _p.set(v.x, v.y + (v.exploded ? -0.05 : 0), v.z);
      _m2.compose(_p, _q, _s);
      bt.paint.setMatrixAt(bt.n, _m2); bt.detail.setMatrixAt(bt.n, _m2);
      _c.setHex(v.color); if (v.char > 0) _c.lerp(_m3c, 0.93); else { const k = 1 - (1 - v.health / v.maxHealth) * 0.35; _c.multiplyScalar(k); }
      bt.paint.setColorAt(bt.n, _c); bt.n++;
      // wheels
      const near = d2 < 180 * 180;
      if (near) for (let k = 0; k < g.wheels.length; k++) {
        if (wn >= MAXV * 4) break;
        const w = g.wheels[k];
        _m3.makeTranslation(w[0], s.wr, w[1]); _m3.premultiply(_m);
        if (w[2] && v.steer !== 0) { _m2b.makeRotationY(v.steer); _m3.multiply(_m2b); }
        _m2b.makeRotationX(v.wheelSpin % TAU); _m3.multiply(_m2b);
        const e = _m3.elements, ww = g.wheelW, r = s.wr;
        const o = wn * 16;
        W[o] = e[0] * ww; W[o + 1] = e[1] * ww; W[o + 2] = e[2] * ww; W[o + 3] = 0; W[o + 4] = e[4] * r; W[o + 5] = e[5] * r; W[o + 6] = e[6] * r; W[o + 7] = 0; W[o + 8] = e[8] * r; W[o + 9] = e[9] * r; W[o + 10] = e[10] * r; W[o + 11] = 0; W[o + 12] = e[12]; W[o + 13] = e[13]; W[o + 14] = e[14]; W[o + 15] = 1;
        wn++;
      }
      // lamps
      if (near && ln < MAXV * 6 - 6) {
        const on = v.lights && !v.dead, hc = on ? 3.4 : 0.55;
        for (const l of g.lampsF) { _m3.makeTranslation(l[0], l[1], l[2] + 0.02); _m3.premultiply(_m); _m2b.makeScale(0.3, 0.1, 0.05); _m3.multiply(_m2b); this.lamps.setMatrixAt(ln, _m3); this.lamps.setColorAt(ln++, _c.setRGB(hc, hc * 0.95, hc * 0.82)); }
        for (const l of g.lampsR) { _m3.makeTranslation(l[0], l[1], l[2] - 0.02); _m3.premultiply(_m); _m2b.makeScale(0.28, 0.09, 0.05); _m3.multiply(_m2b); this.lamps.setMatrixAt(ln, _m3); const br = v.braking && !v.dead ? 4.5 : on ? 1.3 : 0.28; this.lamps.setColorAt(ln++, _c.setRGB(br, br * 0.04, br * 0.03)); }
        if (g.bar) {
          const ph = v.siren ? Math.floor(T * 7 + v.id) % 2 : -1;
          for (const sx of [-1, 1]) { _m3.makeTranslation(g.bar[0] + sx * 0.3, g.bar[1], g.bar[2]); _m3.premultiply(_m); _m2b.makeScale(0.42, 0.1, 0.2); _m3.multiply(_m2b); this.lamps.setMatrixAt(ln, _m3); const lit = ph >= 0 && ((ph === 0) === (sx > 0)); if (sx > 0) this.lamps.setColorAt(ln++, lit ? _c.setRGB(6, 0.2, 0.15) : _c.setRGB(0.3, 0.02, 0.02)); else this.lamps.setColorAt(ln++, lit ? _c.setRGB(0.25, 0.6, 7) : _c.setRGB(0.02, 0.04, 0.3)); }
        }
        if (on && night > 0.2 && bn < MAXV && d2 < 120 * 120) { _p.set(v.x + Math.sin(v.yaw) * (v.hl + 0.3), v.y + 0.06, v.z + Math.cos(v.yaw) * (v.hl + 0.3)); _e.set(0, v.yaw, 0); _q.setFromEuler(_e); _s.set(5.5, 1, 15); _m3.compose(_p, _q, _s); this.beams.setMatrixAt(bn++, _m3); }
      }
      if (this.blobs && d2 < 90 * 90 && sn < MAXV && v.onGround) { _p.set(v.x, v.y + 0.04, v.z); _e.set(0, v.yaw, 0); _q.setFromEuler(_e); _s.set(v.s.W * 1.5, 1, v.s.L * 1.25); _m3.compose(_p, _q, _s); this.blobs.setMatrixAt(sn++, _m3); }
    }
    for (const id in this.byType) { const bt = this.byType[id]; bt.paint.count = bt.n; bt.detail.count = bt.n; if (bt.n) { bt.paint.instanceMatrix.needsUpdate = true; bt.detail.instanceMatrix.needsUpdate = true; bt.paint.instanceColor.needsUpdate = true; } }
    this.wheels.count = wn; this.wheels.instanceMatrix.needsUpdate = true;
    this.lamps.count = ln; this.lamps.instanceMatrix.needsUpdate = true; if (this.lamps.instanceColor) this.lamps.instanceColor.needsUpdate = true;
    this.beams.count = bn; this.beams.instanceMatrix.needsUpdate = true; this.beamMat.opacity = 0.42 * night;
    if (this.blobs) { this.blobs.count = sn; this.blobs.instanceMatrix.needsUpdate = true; }
  }
}
const _m3c = new THREE.Color(0x0c0c0c), _m2b = new THREE.Matrix4();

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
