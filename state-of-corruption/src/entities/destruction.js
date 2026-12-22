// Vehicle destruction state: per-wheel tyres (hitboxes, blowouts, shredding to the rim), the fuel tank (leak, a trail of
// petrol, fire, explosion), the engine (smoke, fire, stall), glass that cracks and shatters, and what an explosion does to
// every car and prop around it (launch, flip, chain reactions, panels blown off, burnt shells).
// Rigid-body motion belongs to the physics engine (G.phys) when it is present; until then a small tumble fallback rolls
// and settles wrecks so the effects still read.
import * as THREE from 'three';
import { G } from '../g.js';
import { clamp, rand, chance, damp } from '../util.js';
import { groundHeight, WATER_Y } from '../world/map.js';
import { DK } from './decals.js';
import { BURN_T } from './vehicleTypes.js';

const GRIP = { ok: 1, flat: 0.42, gone: 0.26 };
const _e = new THREE.Euler(0, 0, 0, 'YXZ'), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _c = new THREE.Color();
const CORNERS = [[1, 0, 1], [-1, 0, 1], [1, 0, -1], [-1, 0, -1], [1, 1, 1], [-1, 1, 1], [1, 1, -1], [-1, 1, -1]];

// procedural one-shots through the audio engine's synth voices
function synth(x, y, z, vol, f) { const A = G.audio; if (!A || !A.ready || !A._dest) return; const d = A._dest(x, y, z, vol, 16); if (!d) return; try { f(A, A.ctx.currentTime, d); } catch (e) { /* audio is best-effort */ } }
const popSnd = (x, y, z) => synth(x, y, z, 1.1, (A, t, d) => { A._noise(t, 0.18, 'lowpass', 2400, 300, 1.0, d, 0.7); A._tone(t, 0.14, 'sine', 160, 45, 0.9, d, 0.002); A._noise(t + 0.03, 0.9, 'highpass', 5200, 3000, 0.22, d, 0.6); });
const igniteSnd = (x, y, z) => synth(x, y, z, 0.9, (A, t, d) => { A._noise(t, 0.6, 'lowpass', 600, 2400, 0.8, d, 0.7, 'pink'); A._tone(t, 0.4, 'sine', 60, 90, 0.5, d, 0.05); });
const dripSnd = (x, y, z) => synth(x, y, z, 0.35, (A, t, d) => { A._tone(t, 0.06, 'sine', 900, 500, 0.4, d, 0.002); });

export class Destruction {
  constructor(scene) {
    this.scene = scene; this.flips = 0; this.rolls = 0; this.stats = { tyres: 0, leaks: 0, tankFires: 0, chains: 0, flips: 0, detached: 0 };
    // fallback debris: body panels thrown off by explosions (when the vehicle system cannot detach its own)
    this.panels = []; this._pg = new THREE.BoxGeometry(1, 1, 1);
    for (let i = 0; i < 14; i++) { const m = new THREE.Mesh(this._pg, new THREE.MeshStandardMaterial({ color: 0x333333, metalness: 0.4, roughness: 0.55 })); m.visible = false; m.castShadow = true; scene.add(m); this.panels.push({ m, t: 0, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0, rest: false }); }
    this.pi = 0; this.pending = []; this._near = [];
  }
  // ---- per-vehicle state, made on first use
  st(v) {
    if (v.wd) return v.wd;
    const geo = G.vehicles.geo && G.vehicles.geo[v.type], W = geo ? geo.wheels : [], n = W.length || 4;
    const wd = v.wd = { wheels: W, ww: geo ? geo.wheelW : 0.25, tyre: [], tyreHP: [], shred: [], engine: 1, leak: 0, leakT: 0, ign: 0, tankFire: false, glass: 0, glassBroken: false, dropT: 0, px: v.x, pz: v.z, swerve: null, sparkT: 0, fireFx: 0 };
    for (let i = 0; i < n; i++) { wd.tyre.push('ok'); wd.tyreHP.push(v.s.armored ? 3 : 1); wd.shred.push(0); }
    v.tyreState = wd.tyre; v.wheelGrip = new Float32Array(n).fill(1); v.tyrePull = 0; v.tyreTop = 1; v.tyreRoll = 0; v.tyrePitch = 0;
    return wd;
  }
  // ---- ray against every wheel (local boxes): { v, i, t } or null
  rayWheels(ox, oy, oz, dx, dy, dz, maxT, skip) {
    let best = null, bt = maxT;
    for (const v of G.vehicles.list) {
      if (v === skip || v.tumble || v.removed) continue;
      const ex = v.x - ox, ez = v.z - oz, along = ex * dx + ez * dz; if (along < -v.hl || along > bt + v.hl) continue;
      const px = ox + dx * along - v.x, pz = oz + dz * along - v.z; if (px * px + pz * pz > (v.hl + 1) * (v.hl + 1)) continue;
      const geo = G.vehicles.geo[v.type]; if (!geo || !geo.wheels) continue;
      const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), lx = fz, lz = -fx, r = v.s.wr, ww = (geo.wheelW || 0.25) * 0.5 + 0.03;
      const rx = ox - v.x, ry = oy - v.y, rz = oz - v.z, olx = rx * lx + rz * lz, olf = rx * fx + rz * fz, dlx = dx * lx + dz * lz, dlf = dx * fx + dz * fz;
      for (let i = 0; i < geo.wheels.length; i++) {
        const w = geo.wheels[i];
        let t0 = 0, t1 = bt;
        const slab = (o, d, a, b) => { if (Math.abs(d) < 1e-9) return o >= a && o <= b; let u0 = (a - o) / d, u1 = (b - o) / d; if (u0 > u1) { const q = u0; u0 = u1; u1 = q; } t0 = Math.max(t0, u0); t1 = Math.min(t1, u1); return t0 <= t1; };
        if (!slab(olx, dlx, w[0] - ww, w[0] + ww) || !slab(olf, dlf, w[1] - r, w[1] + r) || !slab(ry, dy, 0.0, r * 2)) continue;
        if (t0 < bt) { bt = t0; best = { v, i, t: t0 }; }
      }
    }
    return best;
  }
  repair(v) {
    const wd = v.wd; if (!wd) return;
    for (let i = 0; i < wd.tyre.length; i++) { wd.tyre[i] = 'ok'; wd.tyreHP[i] = v.s.armored ? 3 : 1; wd.shred[i] = 0; v.wheelGrip[i] = 1; if (v.setTyre) v.setTyre(i, 'ok'); }
    wd.engine = 1; wd.leak = 0; wd.leakT = 0; wd.tankFire = false; wd.glass = 0; wd.glassBroken = false; v.glassBroken = false; wd.swerve = null; wd.minHp = v.health; wd.detached = false;
    v.tyrePull = 0; v.tyreTop = 1; v.tyreRoll = 0; v.tyrePitch = 0; if (!v.engineOn && !v.inWater) v.engineOn = true; if (v.tumble) { v.tumble = null; v.q = null; v.roll = v.pitch = 0; }
    if (G.decals) G.decals.removeFor(v);
  }
  // ---- a bullet reached a tyre
  hitTyre(v, i, dmg, by, x, y, z) {
    const wd = this.st(v); if (wd.tyre[i] !== 'ok' || (v.tune && v.tune.bulletproofTyres)) { if (G.particles) G.particles.burst('spark', x, y, z, 3, 3); return; } // run-flats from the mod shop shrug it off
    wd.tyreHP[i] -= dmg >= 12 ? 1 : 0.5; if (wd.tyreHP[i] > 0) { if (G.particles) G.particles.burst('tire', x, y, z, 1, 1); return; }
    this.blowTyre(v, i, by);
  }
  blowTyre(v, i, by) {
    const wd = this.st(v); if (wd.tyre[i] !== 'ok') return;
    wd.tyre[i] = 'flat'; v.wheelGrip[i] = GRIP.flat; this.stats.tyres++; v.wake(); if (by) v.lastHitBy = by;
    if (v.setTyre) v.setTyre(i, 'flat');
    const w = wd.wheels[i] || [0, 0], p = v.local(w[0], w[1], { x: 0, z: 0 });
    popSnd(p.x, v.y + 0.4, p.z);
    if (G.particles) { G.particles.burst('tire', p.x, v.y + 0.35, p.z, 6, 3, 1.3); G.particles.burst('debris', p.x, v.y + 0.3, p.z, 5, 5); G.particles.burst('dust', p.x, v.y + 0.1, p.z, 3, 2); }
    // a front tyre going at speed: the car snaps toward that side and may trip over
    const front = w[2], spd = Math.hypot(v.vx, v.vz);
    if (front && spd > 13 && v.onGround && !v.tumble) wd.swerve = { t: 0, side: Math.sign(w[0]) || 1, spd, dur: 0.9 + Math.random() * 0.4 };
    else if (spd > 8) v.stunT = Math.max(v.stunT || 0, 0.35);
    if (v.ai && v.ai.onShot) v.ai.onShot(by);
  }
  // ---- a bullet hit the body: work out what it hit from where it went in
  bullet(v, x, y, z, dmg, w, by, glassHit) {
    const wd = this.st(v), s = v.s, fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), dx = x - v.x, dz = z - v.z;
    const lf = dx * fx + dz * fz, ll = dx * fz - dz * fx, ly = y - v.y, H = s.H;
    if (v.exploded) return 'metal';
    const glass = glassHit ?? (ly > H * 0.6 && Math.abs(lf) < v.hl * 0.75);
    if (glass) {
      // the vehicle system draws each window cracking (0..1) and gone (1): front, rear, left, right
      const vs = G.vehicles._vis ? G.vehicles._vis(v, 0) : null, win = Math.abs(ll) / v.hw > Math.abs(lf) / v.hl ? (ll > 0 ? 2 : 3) : lf > 0 ? 0 : 1;
      if (vs && vs.glass) {
        const was = vs.glass[win]; if (was >= 1) return 'metal';
        vs.glass[win] = Math.min(1, was + (w && w.pellets ? 0.22 : w && w.dmg > 60 ? 1 : 0.34));
        if (vs.glass[win] >= 1) { if (G.particles) G.particles.burst('glass', x, y, z, 14, 3.5); if (G.audio) G.audio.playAt('glass', x, y, z, 0.8); }
        wd.glassBroken = vs.glass[0] >= 1 && vs.glass[1] >= 1 && vs.glass[2] >= 1 && vs.glass[3] >= 1; v.glassBroken = wd.glassBroken;
        return 'glass';
      }
      wd.glass++;
      if (!wd.glassBroken && (wd.glass >= (w && w.pellets ? 2 : 4) || (w && w.dmg > 60))) this.shatter(v, x, y, z);
      return wd.glassBroken ? 'metal' : 'glass';
    }
    // fuel tank: low in the rear quarter (either side or the back)
    const tank = lf < -v.hl * 0.3 && ly < H * 0.58 && ly > 0.12 && (Math.abs(ll) > v.hw * 0.4 || lf < -v.hl * 0.78) && s.kind !== 'bike';
    if (v.kept) return 'metal'; // (waiting for the player: no holes in the tank or the engine yet)
    // The car the player is in, or has to bring home: shots at it wear it down like any other, but one lucky round in the tank
    // or the radiator does not doom a sound car. A leak needs it below a third, the engine goes with the body.
    const his = by !== 'player' && this.his(v), hr = v.health / v.maxHealth;
    if (tank && !v.s.armored && !(his && hr > 0.35)) {
      if (wd.leak <= 0) { wd.leak = 0.6; wd.leakT = 0; this.stats.leaks++; dripSnd(x, y, z); if (G.particles) G.particles.burst('splash', x, y - 0.1, z, 2, 1.2, 0.5); if (by === 'player' && G.hud && G.hud.help && !this._tip) { this._tip = true; G.hud.help('Fuel leak — the tank will catch.', 2.5); } }
      else { wd.leak = Math.min(1, wd.leak + 0.25); if (!wd.tankFire && chance(w && w.dmg > 40 ? 0.6 : 0.3)) this.igniteTank(v); }
    } else if (lf > v.hl * 0.42 && ly < H * 0.8) { // engine bay
      wd.engine = Math.max(his ? Math.max(0, Math.min(wd.engine, hr - 0.25)) : 0, wd.engine - dmg / Math.max(250, v.maxHealth * 0.55));
    }
    return 'metal';
  }
  shatter(v, x, y, z) {
    const wd = this.st(v); if (wd.glassBroken) return; wd.glassBroken = true; v.glassBroken = true;
    const vs = G.vehicles._vis ? G.vehicles._vis(v, 0) : null; if (vs && vs.glass) vs.glass.fill(1);
    if (G.particles) { G.particles.burst('glass', x, y, z, 16, 4); G.particles.burst('glass', v.x, v.y + v.s.H * 0.8, v.z, 10, 3); }
    if (G.audio) G.audio.playAt('glass', x, y, z, 0.9);
    if (G.decals) G.decals.clearGlassFor(v);
  }
  his(v) { return v === G.player.vehicle || !!(v.mission && v.ridden); }
  igniteTank(v) {
    const wd = this.st(v); if (wd.tankFire || v.exploded) return;
    wd.tankFire = true; this.stats.tankFires++; v.wake();
    v.ignite(); // the same fuse as any other fire (BURN_T): a burning tank no longer shortens it by a random amount
    const p = v.local(0, -v.hl * 0.65, { x: 0, z: 0 }); igniteSnd(p.x, v.y + 0.5, p.z);
    if (G.particles) G.particles.burst('fire', p.x, v.y + 0.5, p.z, 8, 3, 1.2);
  }
  // fire, sparks or an explosion near spilled petrol
  ignite(x, z, r) {
    if (!G.decals) return; for (const d of G.decals.puddles) { if (d.burnT > 0 || d.t > d.life) continue; if ((d.x - x) ** 2 + (d.z - z) ** 2 < r * r) d.burnT = 0.001; }
  }
  // ---- explosion response (Combat.explosion calls this). Returns nothing; everything happens to the world.
  explosion(x, y, z, radius, dmg, by, source) {
    const fall = (d) => clamp(1 - d / radius, 0, 1);
    // the blast's push: force is N s on a 1500 kg car at the centre (physapi.js); the exploding car launches itself in Vehicle.explode
    if (G.phys && G.phys.explode) { try { G.phys.explode(x, y, z, radius, dmg * 92, { skip: source, peds: false }); } catch (e) { /* physics is optional */ } }
    for (const v of G.vehicles.list) {
      const d = Math.hypot(v.x - x, v.z - z); if (d > radius + v.hl) continue;
      const f = v === source ? 1 : fall(Math.max(0, d - v.hl * 0.5)); if (f <= 0) continue;
      v.wake(); const wd = this.st(v);
      if (v !== source) v.damage(dmg * 3.2 * f * ((v.tune && v.tune.armour) ?? 1), by, false); // mod-shop armour scales what gets through
      if (f > 0.18) this.shatter(v, v.x, v.y + v.s.H * 0.7, v.z);
      // tyres pop in a big blast
      for (let i = 0; i < wd.tyre.length; i++) if (wd.tyre[i] === 'ok' && Math.random() < f * 0.7) { wd.tyre[i] = 'flat'; v.wheelGrip[i] = GRIP.flat; if (v.setTyre) v.setTyre(i, 'flat'); }
      // chain reaction: close cars go up after a beat, further ones catch and burn
      if (v !== source && !v.exploded && !v.invincible && !(by !== 'player' && this.his(v) && v.health > v.maxHealth * 0.2)) { // (his car, still sound after the blast: battered, not doomed)
        if (f > 0.5) { this.pending.push({ v, t: rand(0.35, 1.5) * (1.3 - f) * 1.6 }); this.stats.chains++; }
        else if (f > 0.22) { if (wd.leak <= 0) wd.leak = 0.5; this.igniteTank(v); }
      }
      // panels off and a launch; the physics engine does the motion when it exists
      if (f > 0.42 || (v === source && !v.detach)) this.detachParts(v, x, y, z, f);
      if (!G.phys) {
        const ux = (v.x - x) / (d || 1), uz = (v.z - z) / (d || 1), m = Math.sqrt(v.mass), k = (v === source ? 3 : 13 * f) / m;
        v.vx += ux * k; v.vz += uz * k; v.angVel += rand(-1.6, 1.6) * f;
        if ((f > 0.32 || v === source) && v.s.kind !== 'bike' && v.mass < 9) {
          const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), ul = ux * fz - uz * fx, uf = ux * fx + uz * fz;
          const kick = (v === source ? rand(0.6, 1.1) : f) * 7.5 / m;
          this.startTumble(v, { wr: -ul * kick * rand(0.8, 1.25) + rand(-0.6, 0.6), wp: uf * kick * 0.55, vy: (v === source ? 6.5 : 4 + 8 * f) / m });
        } else if (f > 0.2) { v.vy = Math.max(v.vy, 3 * f / m); v.onGround = false; }
      }
    }
    this.ignite(x, z, radius * 0.8);
    if (G.decals && y - groundHeight(x, z) < 2.5 && groundHeight(x, z) > WATER_Y + 0.05) G.decals.add(DK.scorch, x, groundHeight(x, z), z, 0, 1, 0, { size: radius * 0.95, life: 160, alpha: 0.9 });
  }
  // doors, bonnet and boot: through the vehicle system when it can, otherwise loose panels from our pool
  detachParts(v, x, y, z, f) {
    const wd = this.st(v); if (wd.detached) return; wd.detached = true; this.stats.detached++;
    const v2 = !!v.detach, parts = v.s.kind === 'bike' ? [] : v2 ? ['bonnet', 'doorL', 'doorR', 'bumperF', 'bumperR'] : ['bonnet', 'doorL', 'doorR', 'boot'];
    for (const part of parts) {
      if (v === G.player.vehicle && part !== 'bonnet') continue;
      // the side facing the blast loses its door; the bonnet goes up in anything big
      const lz = part === 'bonnet' || part === 'bumperF' ? v.hl * 0.6 : part === 'boot' || part === 'bumperR' ? -v.hl * 0.7 : 0.15, lx = part === 'doorL' ? v.hw : part === 'doorR' ? -v.hw : 0;
      const pp = v.local(lx, lz, { x: 0, z: 0 }), facing = (x - pp.x) * (pp.x - v.x) + (z - pp.z) * (pp.z - v.z) > 0;
      if (!chance(part === 'bonnet' ? 0.85 * f + 0.15 : (facing ? 0.75 : 0.25) * f)) continue;
      const p = pp, py = v.y + v.s.H * (part.startsWith('door') ? 0.5 : 0.78);
      const ux = p.x - x, uz = p.z - z, ul = Math.hypot(ux, uz) || 1, sp = 8 + 10 * f;
      const imp = { x: ux / ul * sp, y: rand(6, 11) * f + 3, z: uz / ul * sp };
      if (v2) { try { v.detach(part, imp); continue; } catch (e) { /* fall through to our panels */ } }
      const P = this.panels[this.pi++ % this.panels.length], m = P.m;
      const door = part.startsWith('door');
      m.scale.set(door ? 0.06 : v.hw * 1.6, door ? v.s.H * 0.42 : 0.05, door ? v.hl * 0.55 : v.hl * 0.42);
      m.position.set(p.x, py, p.z); m.rotation.set(0, v.yaw, 0);
      _c.setHex(v.color); _c.multiplyScalar(0.35); m.material.color.copy(_c); m.visible = true;
      P.vx = imp.x + v.vx * 0.5; P.vy = imp.y; P.vz = imp.z + v.vz * 0.5; P.wx = rand(-8, 8); P.wy = rand(-5, 5); P.wz = rand(-8, 8); P.t = 30; P.rest = false;
    }
    // a big enough blast tears a wheel off the corner nearest to it
    if (v2 && v.loseWheel && f > 0.7 && v !== G.player.vehicle && chance(0.35)) { const wd2 = this.st(v); let bi = 0, bd = Infinity; (wd2.wheels || []).forEach((w, i) => { const p = v.local(w[0], w[1], { x: 0, z: 0 }), d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < bd) { bd = d; bi = i; } }); const p = v.local((wd2.wheels[bi] || [0, 0])[0], (wd2.wheels[bi] || [0, 0])[1], { x: 0, z: 0 }), ul = Math.hypot(p.x - x, p.z - z) || 1; if (v.loseWheel(bi, { x: (p.x - x) / ul * 6, y: 4 + 4 * f, z: (p.z - z) / ul * 6 })) { wd2.tyre[bi] = 'gone'; v.wheelGrip[bi] = 0.1; } }
  }
  // ---- tumbling wrecks (fallback until the physics engine exists)
  startTumble(v, o = {}) {
    if (G.phys) return false;
    if (v.tumble && !v.tumble.settled) { const T = v.tumble; T.wr += o.wr || 0; T.wp += o.wp || 0; T.vy = Math.max(T.vy, o.vy || 0); return true; }
    v.tumble = { wr: o.wr || 0, wp: o.wp || 0, vy: o.vy ?? 3, cy: 0, cx: 0, cz: 0, total: 0, rolls: 0, settled: false, t: 0, quiet: 0, hits: 0 };
    v.y += 0.05;
    v.onGround = false; v.bodyPitch = 0; v.bodyRoll = 0; v.pitchV = v.rollV = 0; v.stunT = 2; this.stats.flips++;
    if (v.driver && v.driver !== 'player' && v.ai && v.ai.release) { /* the driver is along for the ride */ }
    return true;
  }
  _R(v) { _e.set(v.pitch, v.yaw, v.roll); _q.setFromEuler(_e); return this._m4 ? this._m4.makeRotationFromQuaternion(_q) : (this._m4 = new THREE.Matrix4().makeRotationFromQuaternion(_q)); }
  // one step for a tumbling car; returns true when it handled the vehicle (Vehicle.update returns early)
  tumbleStep(v, dt) {
    const T = v.tumble; if (!T) return false;
    v.speed = Math.hypot(v.vx, v.vz); v.vf = 0; v.screech = 0; v.braking = false; v.throttle = 0; v.engineOn = v.engineOn && !T.flipped;
    if (v.removeT > 0) { v.removeT -= dt; if (v.removeT <= 0) v.remove = true; }
    if (T.settled) { // a wreck at rest: let it be pushed, nothing else
      if (Math.hypot(v.vx, v.vz) > 0.05) { v.x += v.vx * dt; v.z += v.vz * dt; const k = Math.exp(-4 * dt); v.vx *= k; v.vz *= k; v._collideWorld(); }
      return true;
    }
    T.t += dt;
    const H = v.s.H, hw = v.hw, hl = v.hl;
    // the car's own position is the authority (collisions push it); recover the centre of mass from it
    { const R0 = this._R(v); _v.set(0, H * 0.5, 0).applyMatrix4(R0); T.cx = v.x + _v.x; T.cy = v.y + _v.y; T.cz = v.z + _v.z; }
    // integrate: ballistic centre of mass, roll and pitch rates
    T.vy -= 21 * dt; T.cx += v.vx * dt; T.cz += v.vz * dt; T.cy += T.vy * dt;
    v.roll += T.wr * dt; v.pitch += T.wp * dt; v.yaw += v.angVel * dt; v.angVel *= Math.exp(-0.8 * dt);
    T.total += Math.abs(T.wr * dt) + Math.abs(T.wp * dt) * 0.5;
    // the lowest corner against the ground
    const R = this._R(v); let minY = Infinity, mi = 0;
    for (let i = 0; i < 8; i++) { const c = CORNERS[i]; _v.set(c[0] * hw, c[1] * H - H * 0.5, c[2] * hl).applyMatrix4(R); if (_v.y < minY) { minY = _v.y; mi = i; } }
    const gh = Math.max(groundHeight(T.cx, T.cz), WATER_Y - 1.5);
    if (T.cy + minY <= gh + 0.04) {
      const touching = T.cy + minY <= gh; if (touching) T.cy = gh - minY; const imp = touching ? -T.vy : 0;
      if (touching && T.vy < 0) T.vy = imp > 3.2 ? imp * 0.26 : 0;
      // contact friction (sliding metal on tarmac): slide slows, spin bleeds off, a rolling car keeps rolling with its sideways speed
      { const sp = Math.hypot(v.vx, v.vz), dec = (7.5 + 1.9 * sp) * dt, k = sp > 1e-4 ? Math.max(0, sp - dec) / sp : 0; v.vx *= k; v.vz *= k; v.angVel *= Math.exp(-2.5 * dt); }
      const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), vl = v.vx * fz - v.vz * fx, roll = -vl / Math.max(0.6, H * 0.55);
      T.wr = damp(T.wr, Math.abs(roll) > Math.abs(T.wr) * 0.6 && Math.abs(vl) > 2 ? roll : T.wr * 0.4, 2.4, dt); T.wp = damp(T.wp, 0, 3, dt);
      if (imp > 4) {
        T.hits++; v.crashDamage(imp * 6, v.lastHitBy); v.crushF = Math.min(1, v.crushF + 0.08); v.crushR = Math.min(1, v.crushR + 0.06);
        const c = CORNERS[mi]; _v.set(c[0] * hw, c[1] * H - H * 0.5, c[2] * hl).applyMatrix4(R);
        if (G.particles) { G.particles.burst('spark', T.cx + _v.x, gh + 0.1, T.cz + _v.z, 10, 6); G.particles.burst('debris', T.cx + _v.x, gh + 0.2, T.cz + _v.z, 4, 4); if (imp > 7) G.particles.burst('glass', T.cx, gh + 0.5, T.cz, 6, 3); }
        if (G.audio) G.audio.playAt(imp > 8 ? 'crash' : 'metalCrash', T.cx, gh + 0.5, T.cz, clamp(imp / 14, 0.3, 1));
        if (imp > 6) this.shatter(v, T.cx, gh + H * 0.6, T.cz);
        if (G.cam && v.isPlayer) G.cam.shake(clamp(imp / 20, 0.1, 0.7));
      }
      // settle: once slow, ease onto the nearest face (wheels, side or roof)
      const spin = Math.abs(T.wr) + Math.abs(T.wp);
      if (spin < 2.2 && Math.abs(T.vy) < 1.2 && T.t > 0.4) {
        const tr = Math.round(v.roll / (Math.PI / 2)) * (Math.PI / 2), tp = 0;
        v.roll = damp(v.roll, tr, 5, dt); v.pitch = damp(v.pitch, tp, 5, dt); T.wr *= Math.exp(-6 * dt); T.wp *= Math.exp(-6 * dt);
        if (Math.abs(v.roll - tr) < 0.02 && Math.abs(v.pitch) < 0.02 && Math.hypot(v.vx, v.vz) < 0.4) {
          v.roll = tr; v.pitch = 0; T.settled = true; T.rolls = T.total / (Math.PI * 2); this.rolls += T.rolls; this.lastRolls = T.rolls;
          const k = ((Math.round(tr / (Math.PI / 2)) % 4) + 4) % 4;
          T.face = k === 0 ? 'wheels' : k === 2 ? 'roof' : 'side';
          if (k === 0) { v.tumble = null; v.q = null; v.onGround = true; v.angVel = 0; this._place(v, T); return false; }
          T.flipped = true; v.engineOn = false; if (v.ai && v.ai.onDestroyed && !v.exploded) { /* a flipped car is out of the chase */ v.ai.stuck = true; }
        }
      }
    }
    this._place(v, T);
    v._collideWorld();
    if (!v.q) v.q = new THREE.Quaternion(); v.q.setFromEuler(_e.set(v.pitch, v.yaw, v.roll)); // the vehicle system draws v.q when set
    return true;
  }
  _place(v, T) { const R = this._R(v); _v.set(0, v.s.H * 0.5, 0).applyMatrix4(R); v.x = T.cx - _v.x; v.y = T.cy - _v.y; v.z = T.cz - _v.z; }
  // ---- per frame, after vehicles have moved
  update(dt) {
    const P = G.player, cx = G.camera.position.x, cz = G.camera.position.z;
    for (let i = this.pending.length - 1; i >= 0; i--) { const q = this.pending[i]; q.t -= dt; if (q.t <= 0) { this.pending.splice(i, 1); if (!q.v.exploded && !q.v.removed) { q.v.health = 0; q.v.explode(); } } }
    for (const v of G.vehicles.list) {
      // a parked car asleep still burns down to the explosion (Vehicle.update skips sleeping cars)
      const wd = v.wd; if (!wd) continue;
      // a repair (respray, the garage) puts everything back
      wd.minHp = Math.min(wd.minHp ?? v.health, v.health);
      if (!v.exploded && v.health >= v.maxHealth * 0.98 && v.health > wd.minHp + 100) { this.repair(v); continue; }
      const near = (v.x - cx) ** 2 + (v.z - cz) ** 2 < 140 * 140, spd = Math.hypot(v.vx, v.vz);
      // ---- tyres: grip, pull, top speed, sag, rim sparks, shredding
      let pull = 0, top = 1, sagR = 0, sagP = 0, bad = 0;
      for (let i = 0; i < wd.tyre.length; i++) {
        const s = wd.tyre[i]; if (s === 'ok') continue; bad++;
        const w = wd.wheels[i] || [0, 0, false];
        if (s === 'flat' && v.onGround && spd > 6) { wd.shred[i] += spd * dt; if (wd.shred[i] > 260) { wd.tyre[i] = 'gone'; if (v.setTyre) v.setTyre(i, 'gone'); if (G.particles && near) G.particles.burst('debris', v.x, v.y + 0.3, v.z, 6, 4); } }
        v.wheelGrip[i] = GRIP[wd.tyre[i]];
        pull += (1 - v.wheelGrip[i]) * Math.sign(w[0]) * (w[2] ? 1 : 0.55);
        top *= wd.tyre[i] === 'gone' ? 0.6 : 0.76;
        const drop = wd.tyre[i] === 'gone' ? 0.12 : 0.07; sagR += Math.sign(w[0]) * drop / Math.max(0.5, v.hw); sagP += (w[2] ? 1 : -1) * drop / Math.max(1, v.s.wb || 2.6);
        // sparks off the rim
        if (near && v.onGround && spd > (wd.tyre[i] === 'gone' ? 2.5 : 11) && !v.tumble) {
          wd.sparkT -= dt;
          if (wd.sparkT <= 0 && G.particles) { wd.sparkT = wd.tyre[i] === 'gone' ? 0.03 : 0.08; const p = v.local(w[0], w[1], { x: 0, z: 0 }); for (let k = 0; k < (wd.tyre[i] === 'gone' ? 3 : 1); k++) G.particles.spawn('spark', p.x, v.y + 0.06, p.z, -v.vx * rand(0.15, 0.4) + rand(-1.5, 1.5), rand(0.8, 2.6), -v.vz * rand(0.15, 0.4) + rand(-1.5, 1.5), 1.2); if (wd.tyre[i] === 'flat' && Math.random() < 0.3) G.particles.spawn('tire', p.x, v.y + 0.2, p.z, v.vx * 0.2, 0.4, v.vz * 0.2, 0.6); }
        }
      }
      v.tyrePull = pull; v.tyreTop = top; v.tyreRoll = -sagR * 0.5; v.tyrePitch = sagP * 0.5;
      // ---- blowout swerve: a fast car with a front tyre gone snaps toward it and trips if it slides sideways
      const S = wd.swerve;
      if (S && !v.tumble) {
        S.t += dt; const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), vl = v.vx * fz - v.vz * fx, vf = v.vx * fx + v.vz * fz;
        if (!v.isPlayer) { const k = clamp(S.spd / 30, 0.5, 1.3) * Math.min(1, S.t / 0.18), b = v.ph && v.ph.on && G.phys ? G.phys.bodyOf(v) : null; if (b) { b.wake(); b.wy += (S.side * 1.7 * k - b.wy) * Math.min(1, dt * 6); } else v.yaw += S.side * 1.7 * k * dt; v.stunT = Math.max(v.stunT || 0, 0.9); v.steerIn = S.side * 0.4; }
        // AI cars at highway speed always go over once the nose has swung (a pursuit cruiser that loses a front tyre rolls);
        // the player's car trips when it is sliding sideways hard under steering
        const dev = Math.abs(Math.atan2(vl, Math.max(1, Math.abs(vf)))), spd2 = Math.hypot(vl, vf);
        const trip = v.onGround && (v.isPlayer ? Math.abs(vl) > 7 && spd2 > 12 && Math.abs(v.steerIn) > 0.35 : spd2 > 12 && (Math.abs(vl) > 5.5 || (S.spd > 19 && (dev > 0.38 || S.t > 0.62))));
        if (trip && v.s.kind !== 'bike') {
          wd.swerve = null; const sp = Math.max(Math.abs(vl), Math.min(9, 3 + spd2 * 0.16)), rs = Math.abs(vl) > 1.2 ? Math.sign(vl) : -S.side;
          if (G.phys && G.phys.flip) { try { G.phys.flip(v, { side: rs, up: clamp(3.5 + sp * 0.3, 4, 7.5), push: clamp(sp * 0.4, 1.5, 4), turns: sp > 7 ? 2 : 1 }); } catch (e) { /* optional */ } } // physics lands the roll
          else this.startTumble(v, { wr: -rs * clamp(sp * 0.85, 4.5, 9.5), wp: rand(-0.4, 0.4), vy: 3.2 + sp * 0.22 });
          v.crashDamage(v.maxHealth * 0.15, v.lastHitBy);
        } else if (S.t > S.dur) wd.swerve = null;
      }
      // ---- fuel: a leak leaves a trail of petrol, catches after a few seconds of sparks, then the tank goes
      if (wd.leak > 0 && !v.exploded) {
        wd.leakT += dt; wd.dropT -= dt;
        if (near && G.particles && Math.random() < dt * 14 * wd.leak) { const p = v.local((Math.random() - 0.5) * v.hw, -v.hl * 0.62, { x: 0, z: 0 }); G.particles.spawn('splash', p.x, v.y + 0.35, p.z, rand(-0.2, 0.2), -1, rand(-0.2, 0.2), 0.35); }
        const moved = Math.hypot(v.x - wd.px, v.z - wd.pz);
        if (G.decals && (wd.dropT <= 0 || moved > 0.9)) { wd.dropT = spd > 1 ? 0.12 : 1.4; wd.px = v.x; wd.pz = v.z; const p = v.local(rand(-0.2, 0.2), -v.hl * 0.6, { x: 0, z: 0 }), gy = groundHeight(p.x, p.z); if (gy > WATER_Y) G.decals.puddle(p.x, p.z, gy, spd > 1 ? rand(0.3, 0.5) : Math.min(1.6, 0.5 + wd.leakT * 0.08), v); }
        if (!wd.tankFire && wd.leakT > 2.6 + (1 - wd.leak) * 3) this.igniteTank(v);
      }
      if (wd.tankFire && !v.exploded && near && G.particles) { wd.fireFx -= dt; if (wd.fireFx <= 0) { wd.fireFx = 0.035; const p = v.local(rand(-0.5, 0.5) * v.hw, -v.hl * rand(0.4, 0.85), { x: 0, z: 0 }); G.particles.spawn('fire', p.x, v.y + rand(0.3, 0.9), p.z, rand(-0.4, 0.4) + v.vx * 0.3, rand(1.8, 3.4), rand(-0.4, 0.4) + v.vz * 0.3, 1.15); if (Math.random() < 0.3) G.particles.spawn('smokeDark', p.x, v.y + 1.2, p.z, v.vx * 0.3, rand(1.5, 2.5), v.vz * 0.3, 1.2); } }
      // ---- engine: smoke, then fire and a stall
      if (wd.engine < 0.45 && !v.exploded) {
        if (near && G.particles && Math.random() < dt * (wd.engine < 0.2 ? 16 : 7)) { const p = v.local(0, v.hl * 0.55, { x: 0, z: 0 }); G.particles.spawn(wd.engine < 0.2 ? 'smokeDark' : 'smoke', p.x + rand(-0.3, 0.3), v.y + v.s.H * 0.75, p.z + rand(-0.3, 0.3), v.vx * 0.3, rand(1.2, 2), v.vz * 0.3, 0.9); }
        if (wd.engine < 0.12 && v.engineOn) { v.engineOn = false; if (G.audio) G.audio.playAt('bump', v.x, v.y + 0.6, v.z, 0.4); }
        if (wd.engine <= 0.02) v.ignite();
      }
    }
    // burning petrol: spreads along the trail and reaches the tank it came from
    if (G.decals) for (const d of G.decals.puddles) {
      if (!(d.burnT > 0)) continue; d.burnT += dt;
      if (G.particles && Math.random() < dt * 22) G.particles.spawn('fire', d.x + rand(-0.3, 0.3) * d.size, d.y + 0.05, d.z + rand(-0.3, 0.3) * d.size, rand(-0.2, 0.2), rand(1.2, 2.4), rand(-0.2, 0.2), 0.7 + d.size * 0.4);
      if (d.burnT > 0.22 && !d.spread) { d.spread = true; for (const e of G.decals.puddles) if (!(e.burnT > 0) && (e.x - d.x) ** 2 + (e.z - d.z) ** 2 < 2.2) e.burnT = 0.001; if (d.src && !d.src.exploded && !d.src.removed && (d.src.x - d.x) ** 2 + (d.src.z - d.z) ** 2 < 16) this.igniteTank(d.src); }
      if (G.combat && G.combat.burnAt && Math.random() < dt * 4) G.combat.burnAt(d.x, d.z, 0.9, 5, null);
      if (d.burnT > 7) { d.life = Math.min(d.life, d.t + 2); d.burnT = -1; d.k = DK.scorch; d.size *= 1.2; }
    }
    // loose panels
    for (const p of this.panels) {
      if (p.t <= 0) continue; p.t -= dt; const m = p.m;
      if (!p.rest) {
        p.vy -= 18 * dt; m.position.x += p.vx * dt; m.position.y += p.vy * dt; m.position.z += p.vz * dt; m.rotation.x += p.wx * dt; m.rotation.y += p.wy * dt; m.rotation.z += p.wz * dt;
        const gh = groundHeight(m.position.x, m.position.z) + 0.04;
        if (m.position.y < gh) { m.position.y = gh; if (p.vy < -3) { p.vy = -p.vy * 0.25; p.vx *= 0.5; p.vz *= 0.5; p.wx *= 0.4; p.wz *= 0.4; if (G.audio) G.audio.playAt('metalHit', m.position.x, gh, m.position.z, 0.5); if (G.particles) G.particles.burst('spark', m.position.x, gh, m.position.z, 4, 3); } else { p.rest = true; m.rotation.x = Math.round(m.rotation.x / Math.PI) * Math.PI; m.rotation.z = Math.round(m.rotation.z / Math.PI) * Math.PI; } }
      }
      if (p.t <= 0) m.visible = false;
    }
    void P; void dt;
  }
}
