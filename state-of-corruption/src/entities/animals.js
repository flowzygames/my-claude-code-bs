// Street animals: dogs on leashes, stray cats round the dumpsters, pigeon flocks that scatter, gulls on the beach and
// the quays. Low-poly procedural rigs drawn from a handful of instanced parts, with simple gaits.
import * as THREE from 'three';
import { G } from '../g.js';
import { rand, randInt, pick, chance, clamp, damp, dampAngle, wrapAngle, TAU } from '../util.js';
import * as M from '../world/map.js';
import { handPoint } from './pedprops.js';

const BREEDS = {
  terrier: { s: 0.5, leg: 0.24, len: 0.5, cols: [0xf0ece4, 0xc8a070, 0x2a2a2a, 0xd8c8b0], ears: 'up', tail: 'up' },
  retriever: { s: 0.86, leg: 0.36, len: 0.62, cols: [0xd8a050, 0xe8c890, 0x1c1c1c, 0x5a3a24], ears: 'flop', tail: 'out' },
  shepherd: { s: 1.0, leg: 0.4, len: 0.66, cols: [0x2a2420, 0x6a4a2a, 0x1c1c1c, 0x8a8a8a], ears: 'up', tail: 'down', legCol: 0xb07840 },
};
const _m = new THREE.Matrix4(), _p = new THREE.Matrix4(), _q = new THREE.Matrix4(), _t = new THREE.Matrix4(), _c = new THREE.Color(), _e = new THREE.Vector3(), _f = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _sv = new THREE.Vector3(), _h = { x: 0, y: 0, z: 0 };

export class Animals {
  constructor(scene) {
    const q = G.quality, low = q.level === 0;
    this.max = q.animals || 20; this.list = []; this.flocks = []; this.spawnT = 2; this.enabled = true;
    const mat = low ? new THREE.MeshLambertMaterial({ vertexColors: false }) : new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0, envMapIntensity: 0.3 });
    const mk = (geo, n, shadow = false) => { const im = new THREE.InstancedMesh(geo, mat, n); im.count = 0; im.frustumCulled = false; im.castShadow = shadow && q.shadows; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.setColorAt(0, _c.set(0xffffff)); im.instanceColor.setUsage(THREE.DynamicDrawUsage); scene.add(im); return { im, n: 0, cap: n }; };
    const N = Math.max(40, this.max * 2);
    const leg = new THREE.BoxGeometry(1, 1, 1); leg.translate(0, -0.5, 0);
    const wing = new THREE.BoxGeometry(1, 1, 1); wing.translate(0.5, 0, 0);
    const tail = new THREE.ConeGeometry(0.5, 1, 5); tail.translate(0, 0.5, 0);
    const beak = new THREE.ConeGeometry(0.5, 1, 5); beak.rotateX(Math.PI / 2); beak.translate(0, 0, 0.5);
    const line = new THREE.BoxGeometry(1, 1, 1); line.translate(0, 0, 0.5);
    this.P = { body: mk(new THREE.SphereGeometry(0.5, 10, 7), N, true), head: mk(new THREE.SphereGeometry(0.5, 8, 6), N), box: mk(new THREE.BoxGeometry(1, 1, 1), N * 2), leg: mk(leg, N * 2), tail: mk(tail, N), wing: mk(wing, N * 2), beak: mk(beak, N), leash: mk(line, 24) };
  }
  // ------------------------------------------------------------------ spawning
  addDog(owner, breed = null) {
    if (this.list.filter((a) => a.kind === 'dog').length >= Math.max(3, Math.round(this.max / 5))) return null;
    const b = BREEDS[breed || pick(['terrier', 'retriever', 'shepherd', 'retriever', 'terrier'])];
    const s = b.s * rand(0.9, 1.1), side = chance(0.5) ? 1 : -1;
    const d = { kind: 'dog', b, s, col: pick(b.cols), x: owner.x + side * 0.8, z: owner.z, y: owner.y, yaw: owner.yaw, sp: 0, ph: rand(0, TAU), owner, side, st: 'follow', t: 0, sitT: 0, sniffT: rand(2, 6), ox: side * 0.7, oz: -0.4, wag: 0, name: pick(['Biscuit', 'Rex', 'Lola', 'Max', 'Pepper', 'Duke', 'Rosie']) };
    owner.dog = d; this.list.push(d); return d;
  }
  _spawnFlock(kind, x, z, n) {
    const f = { kind, x, z, birds: [], t: 0, landT: 0 };
    for (let i = 0; i < n; i++) {
      const a = rand(0, TAU), r = rand(0.3, kind === 'gull' ? 4 : 2.4), bx = x + Math.cos(a) * r, bz = z + Math.sin(a) * r;
      const bd = { kind, flock: f, x: bx, z: bz, y: M.groundHeight(bx, bz), yaw: rand(0, TAU), vx: 0, vy: 0, vz: 0, st: 'ground', t: rand(0, 3), ph: rand(0, TAU), peck: rand(0, 2), hopT: rand(1, 4), s: kind === 'gull' ? rand(0.45, 0.55) : rand(0.26, 0.32), col: kind === 'gull' ? 0xf0f0ec : pick([0x8a8e98, 0x8a8e98, 0x5a5e68, 0xc8c4bc, 0x7a6a5a, 0x9a9aa4]) };
      f.birds.push(bd); this.list.push(bd);
    }
    this.flocks.push(f); return f;
  }
  _spawnGlider(x, z) { const g = { kind: 'gull', flock: null, x, z, y: rand(10, 22), cx: x, cz: z, cr: rand(10, 24), ca: rand(0, TAU), cw: rand(0.12, 0.25) * (chance(0.5) ? 1 : -1), st: 'glide', t: 0, ph: rand(0, TAU), yaw: 0, vx: 0, vy: 0, vz: 0, s: rand(0.45, 0.55), col: 0xf0f0ec }; this.list.push(g); return g; }
  _spawnCat(x, z) { const c = { kind: 'cat', x, z, y: M.groundHeight(x, z), yaw: rand(0, TAU), sp: 0, ph: rand(0, TAU), st: 'sit', t: rand(3, 10), s: rand(0.85, 1.05), col: pick([0x2a2a2a, 0xc87a3a, 0x8a8a8a, 0xe8e4dc, 0x5a4a3a, 0x1c1c1c]), tx: x, tz: z, home: { x, z } }; this.list.push(c); return c; }
  _counts() { let birds = 0, cats = 0, gulls = 0; for (const a of this.list) { if (a.kind === 'pigeon') birds++; else if (a.kind === 'cat') cats++; else if (a.kind === 'gull') gulls++; } return { birds, cats, gulls }; }
  _spawn() {
    const P = G.player; if (!P || P.interior) return;
    const d = M.districtAt(P.x, P.z), did = d ? d.id : '', hour = G.sky ? G.sky.hour : 12, rain = G.sky ? G.sky.w.rain : 0, day = hour > 6 && hour < 20;
    const c = this._counts(), budget = this.max;
    const beachy = P.x < 120 && P.z > 0 && P.z < 1910, docky = did === 'DOCKS' || (P.x > 1850 && P.z > 500);
    // gulls over the sand, the pier and the quays
    if ((beachy || docky) && c.gulls < budget * 0.35 && !(rain > 0.6)) {
      if (chance(0.5)) { const z = P.z + rand(-90, 90), x = beachy ? rand(-60, -30) : rand(2010, 2060); if (Math.abs(z - 950) > 14 || !beachy) { const n = randInt(3, 7); if (Math.hypot(x - P.x, z - P.z) > 28) this._spawnFlock('gull', x, beachy ? z : clamp(z, 520, 1880), n); } }
      else this._spawnGlider(P.x + rand(-60, 60), P.z + rand(-60, 60));
      return;
    }
    // pigeons near benches, café tables and bus stops in the busier districts
    if (day && c.birds < budget * 0.55 && (did === 'CROWN' || did === 'MIDTOWN' || did === 'NARROWS' || did === 'AZURE' || did === 'EASTBROOK' || beachy) && rain < 0.5 && this.flocks.filter((f) => f.kind === 'pigeon').length < 6) {
      const PL = G.props.near(P.x + rand(-45, 45), P.z + rand(-45, 45), 30, this._near || (this._near = []));
      const spots = PL.filter((q) => (q.type === 'bench' || q.type === 'cafeTable' || q.type === 'busstop' || q.type === 'trash' || q.type === 'planter') && Math.hypot(q.x - P.x, q.z - P.z) > 24);
      if (spots.length) { const q = pick(spots), a = rand(0, TAU), x = q.x + Math.cos(a) * 2.2, z = q.z + Math.sin(a) * 2.2; if (!G.col.pointBlocked(x, z, 0.3) && !M.isRoad(x, z)) this._spawnFlock('pigeon', x, z, randInt(5, 12)); }
      return;
    }
    // strays round the dumpsters and bin bags, more of them after dark
    if (c.cats < Math.max(2, budget * 0.08) * (day ? 0.6 : 1.2) && (did === 'NARROWS' || did === 'IRONSIDE' || did === 'MIDTOWN' || did === 'DOCKS' || did === 'EASTBROOK') && chance(0.5)) {
      const PL = G.props.near(P.x + rand(-40, 40), P.z + rand(-40, 40), 30, this._near || (this._near = []));
      const spots = PL.filter((q) => (q.type === 'dumpster' || q.type === 'bags' || q.type === 'crate' || q.type === 'barrel') && Math.hypot(q.x - P.x, q.z - P.z) > 18);
      if (spots.length) { const q = pick(spots), a = rand(0, TAU), x = q.x + Math.cos(a) * 1.4, z = q.z + Math.sin(a) * 1.4; if (!G.col.pointBlocked(x, z, 0.25)) this._spawnCat(x, z); }
    }
  }
  // ------------------------------------------------------------------ reactions
  // something loud or close at (x,z): birds take off, cats bolt, dogs pull at the leash
  scare(x, z, r = 30, src = null) {
    for (const a of this.list) {
      const d = Math.hypot(a.x - x, a.z - z); if (d > r) continue;
      if (a.kind === 'pigeon' || a.kind === 'gull') { if (a.st === 'ground') this._takeoff(a, x, z); }
      else if (a.kind === 'cat') { a.st = 'flee'; a.t = rand(3, 6); a.fx = x; a.fz = z; }
      else if (a.kind === 'dog') { a.spook = 1.5; }
    }
    void src;
  }
  _takeoff(b, x, z) {
    if (b.st !== 'ground') return;
    const f = b.flock; if (f && !f.up) { f.up = true; f.t = 0; f.away = Math.atan2(f.x - x, f.z - z) + rand(-0.6, 0.6); for (const o of f.birds) if (o !== b && o.st === 'ground') { o.st = 'up'; o.t = -rand(0, 0.35); } }
    b.st = 'up'; b.t = 0;
  }
  // ------------------------------------------------------------------ update
  update(dt, cam) {
    const P = G.player; if (!P) return;
    if (P.interior || !this.enabled) { if (this.list.length) this.clear(); this._draw(cam); return; }
    this.spawnT -= dt; if (this.spawnT <= 0) { this.spawnT = rand(0.8, 1.6); if (this.list.length < this.max) this._spawn(); }
    const px = P.x, pz = P.z, pv = P.inVehicle ? P.vehicle : null, pspd = pv ? pv.speed : P.speed || 0;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const a = this.list[i];
      const d = Math.hypot(a.x - px, a.z - pz);
      if (a.kind === 'dog') this._dog(a, dt, d);
      else if (a.kind === 'cat') this._cat(a, dt, d, pspd);
      else this._bird(a, dt, d, pspd, pv);
      if (a.gone || (d > 150 && !(a.kind === 'dog' && a.owner && !a.owner.removed))) { this.list.splice(i, 1); if (a.flock) { const k = a.flock.birds.indexOf(a); if (k >= 0) a.flock.birds.splice(k, 1); } if (a.kind === 'dog' && a.owner && a.owner.dog === a) a.owner.dog = null; }
    }
    for (let i = this.flocks.length - 1; i >= 0; i--) if (!this.flocks[i].birds.length) this.flocks.splice(i, 1);
    this._draw(cam);
  }
  clear() { for (const a of this.list) if (a.owner && a.owner.dog === a) a.owner.dog = null; this.list.length = 0; this.flocks.length = 0; }
  _ground(a) { a.y = damp(a.y, M.groundHeight(a.x, a.z), 14, G.dt || 0.016); }
  _dog(a, dt, d) {
    const o = a.owner; a.t += dt; if (a.spook > 0) a.spook -= dt;
    let tx, tz, want = 0, run = false;
    if (!o || o.removed || o.vehicle) { // lost its person: wander off and fade out of the scene
      a.st = 'stray'; if (!a.sx) { a.sx = a.x + rand(-30, 30); a.sz = a.z + rand(-30, 30); } tx = a.sx; tz = a.sz; want = 3; run = true; if (Math.hypot(tx - a.x, tz - a.z) < 1 || a.t > 60) a.gone = true;
    } else if (o.dead) { // stays by the body
      a.st = 'mourn'; tx = o.x + 0.9; tz = o.z + 0.4; want = Math.hypot(tx - a.x, tz - a.z) > 0.6 ? 1.4 : 0; a.mournT = (a.mournT || 0) + dt; if (a.mournT > 25) { a.owner = null; }
    } else {
      const s = Math.sin(o.yaw), c = Math.cos(o.yaw), osp = o.speed;
      a.sniffT -= dt; if (a.sniffT <= 0) { a.sniffT = rand(2.5, 7); a.ox = a.side * rand(0.45, 1.2); a.oz = osp > 0.4 ? rand(-0.5, 0.6) : rand(-1.2, 1.2); if (chance(0.15)) a.side = -a.side; }
      tx = o.x + c * a.ox + s * a.oz; tz = o.z - s * a.ox + c * a.oz;
      const dd = Math.hypot(tx - a.x, tz - a.z);
      want = osp > 0.3 ? clamp(osp * 1.05 + (dd - 0.3) * 1.6, 0, 7) : dd > 0.5 ? clamp(dd * 1.4, 0.6, 2.4) : 0; run = want > 2.6;
      // never further than the leash allows
      const lx = a.x - o.x, lz = a.z - o.z, ll = Math.hypot(lx, lz); if (ll > 1.9) { a.x = o.x + lx / ll * 1.9; a.z = o.z + lz / ll * 1.9; }
      if (a.spook > 0 && osp < 0.5) { want = Math.max(want, 1.2); }
    }
    const dx = tx - a.x, dz = tz - a.z, dd = Math.hypot(dx, dz) || 1;
    if (want > 0.05 && dd > 0.08) { a.yaw = dampAngle(a.yaw, Math.atan2(dx, dz), run ? 8 : 5, dt); a.sp = damp(a.sp, want, 6, dt); }
    else { a.sp = damp(a.sp, 0, 8, dt); if (o && !o.dead) a.yaw = dampAngle(a.yaw, Math.atan2(o.x - a.x, o.z - a.z), 2, dt); }
    const k = Math.min(dd, a.sp * dt); a.x += Math.sin(a.yaw) * k * (a.sp > 0.05 ? 1 : 0) * (dd > 0.08 ? 1 : 0); a.z += Math.cos(a.yaw) * k * (a.sp > 0.05 ? 1 : 0) * (dd > 0.08 ? 1 : 0);
    a.ph += dt * (2.2 + a.sp * 3.4) / a.s;
    a.sitT = a.sp < 0.15 ? a.sitT + dt : 0;
    this._ground(a);
    void d;
  }
  _cat(a, dt, d, pspd) {
    a.t -= dt;
    if (a.st !== 'flee' && (d < (pspd > 3 ? 9 : 4.5))) { a.st = 'flee'; a.t = rand(3, 6); a.fx = G.player.x; a.fz = G.player.z; }
    let want = 0;
    if (a.st === 'flee') {
      const dx = a.x - a.fx, dz = a.z - a.fz, l = Math.hypot(dx, dz) || 1; a.yaw = dampAngle(a.yaw, Math.atan2(dx, dz), 10, dt); want = 5.5;
      if (a.t <= 0) { a.st = 'sit'; a.t = rand(4, 10); if (d > 60) a.gone = true; }
      void l;
    } else if (a.st === 'walk') {
      const dx = a.tx - a.x, dz = a.tz - a.z, l = Math.hypot(dx, dz); a.yaw = dampAngle(a.yaw, Math.atan2(dx, dz), 4, dt); want = 0.6;
      if (l < 0.3 || a.t <= 0) { a.st = 'sit'; a.t = rand(5, 14); }
    } else if (a.t <= 0) { a.st = 'walk'; a.t = rand(4, 8); const ang = rand(0, TAU), r = rand(1, 4); a.tx = a.home.x + Math.cos(ang) * r; a.tz = a.home.z + Math.sin(ang) * r; }
    a.sp = damp(a.sp, want, 7, dt);
    const nx = a.x + Math.sin(a.yaw) * a.sp * dt, nz = a.z + Math.cos(a.yaw) * a.sp * dt;
    if (!G.col.pointBlocked(nx, nz, 0.15, a.y + 0.05, a.y + 0.4)) { a.x = nx; a.z = nz; } else a.yaw += 1.2;
    a.ph += dt * (2 + a.sp * 4.5);
    this._ground(a);
  }
  _bird(a, dt, d, pspd, pv) {
    a.t += dt; a.ph += dt;
    if (a.st === 'ground') {
      // too close: people walking right through, a car rolling up
      if (d < (pv ? 9 : G.player.sprinting ? 6 : 3.4) && (pspd > 0.6 || d < 2.2)) this._takeoff(a, G.player.x, G.player.z);
      a.peck -= dt; if (a.peck < -0.5) a.peck = rand(0.6, 2.4);
      a.hopT -= dt; if (a.hopT <= 0) { a.hopT = rand(1.2, 4); a.yaw += rand(-1.4, 1.4); a.hop = 0.35; }
      if (a.hop > 0) { a.hop -= dt; const sp = a.kind === 'gull' ? 0.9 : 0.6; a.x += Math.sin(a.yaw) * sp * dt; a.z += Math.cos(a.yaw) * sp * dt; }
      this._ground(a); return;
    }
    if (a.st === 'up') { // burst off the ground and away from the threat
      if (a.t < 0) return;
      const f = a.flock, dir = f && f.away !== undefined ? f.away : a.yaw;
      if (!a.vx && !a.vz) { const sp = a.kind === 'gull' ? 6 : 7.5; a.yaw = dir + rand(-0.5, 0.5); a.vx = Math.sin(a.yaw) * sp; a.vz = Math.cos(a.yaw) * sp; a.vy = rand(3.5, 5.5); }
      a.vy = damp(a.vy, 1.2, 1.2, dt); a.x += a.vx * dt; a.y += a.vy * dt; a.z += a.vz * dt;
      if (a.y > M.groundHeight(a.x, a.z) + rand(9, 14) || a.t > 4) { a.st = 'away'; a.t = 0; }
      return;
    }
    if (a.st === 'away') { // fly on and land somewhere quieter, or leave for good
      a.x += a.vx * dt; a.z += a.vz * dt; a.y += Math.sin(a.t * 2 + a.ph) * 0.3 * dt;
      const f = a.flock;
      if (a.t > rand(4, 6) && f) {
        if (!f.land) { f.land = { x: a.x + Math.sin(a.yaw) * 6, z: a.z + Math.cos(a.yaw) * 6 }; }
        const L = f.land, okLand = !G.col.pointBlocked(L.x, L.z, 0.3) && M.groundHeight(L.x, L.z) > M.WATER_Y && Math.hypot(L.x - G.player.x, L.z - G.player.z) > 14 && chance(0.6);
        if (okLand) { a.st = 'land'; a.t = 0; a.lx = L.x + rand(-2.5, 2.5); a.lz = L.z + rand(-2.5, 2.5); } else a.gone = d > 70 || a.t > 14;
      }
      if (a.t > 16) a.gone = true;
      return;
    }
    if (a.st === 'land') {
      const gy = M.groundHeight(a.lx, a.lz), dx = a.lx - a.x, dz = a.lz - a.z, dh = Math.hypot(dx, dz);
      a.yaw = dampAngle(a.yaw, Math.atan2(dx, dz), 3, dt); const sp = clamp(dh * 0.8, 1.5, 6);
      a.x += Math.sin(a.yaw) * sp * dt; a.z += Math.cos(a.yaw) * sp * dt; a.y = damp(a.y, gy, dh < 3 ? 4 : 0.8, dt);
      if (dh < 0.4 && a.y - gy < 0.25) { a.st = 'ground'; a.t = 0; a.vx = a.vy = a.vz = 0; a.y = gy; const f = a.flock; if (f) { f.up = false; f.x = a.lx; f.z = a.lz; f.land = null; } }
      if (a.t > 12) a.gone = true;
      return;
    }
    if (a.st === 'glide') { // gulls circling on the wind
      a.ca += a.cw * dt; const nx = a.cx + Math.cos(a.ca) * a.cr, nz = a.cz + Math.sin(a.ca) * a.cr; a.yaw = Math.atan2(nx - a.x, nz - a.z); a.x = nx; a.z = nz; a.y += Math.sin(a.t * 0.4 + a.ph) * 0.4 * dt;
      if (d > 140) a.gone = true;
    }
  }
  // ------------------------------------------------------------------ drawing
  _e(r, m, hex) { if (r.n >= r.cap) return; r.im.setMatrixAt(r.n, m); r.im.setColorAt(r.n, _c.setHex(hex)); r.n++; }
  // part at local (x,y,z) of root matrix R, rotated (rx, ry, rz), scaled (sx, sy, sz)
  _part(r, R, x, y, z, rx, ry, rz, sx, sy, sz, hex) {
    _t.makeRotationFromEuler(_eu.set(rx, ry, rz)); _t.scale(_sv.set(sx, sy, sz)); _t.elements[12] = x; _t.elements[13] = y; _t.elements[14] = z;
    _q.multiplyMatrices(R, _t); this._e(r, _q, hex);
  }
  _draw(cam) {
    const P = this.P; for (const k in P) P[k].n = 0;
    const cx = cam.position.x, cz = cam.position.z;
    for (const a of this.list) {
      const dx = a.x - cx, dz = a.z - cz; if (dx * dx + dz * dz > 120 * 120) continue;
      if (a.kind === 'dog' || a.kind === 'cat') this._drawQuad(a); else this._drawBird(a, dx * dx + dz * dz);
    }
    for (const k in P) { const r = P[k], im = r.im; im.count = r.n; im.visible = r.n > 0; if (r.n) { im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true; } }
  }
  _drawQuad(a) {
    const P = this.P, cat = a.kind === 'cat', b = cat ? null : a.b, s = cat ? 0.32 * a.s : a.s;
    const legH = cat ? 0.5 : b.leg / b.s, len = cat ? 0.62 : b.len / b.s, col = a.col, legCol = (b && b.legCol) || col;
    const sit = cat ? a.st === 'sit' : a.sitT > 1.5, moving = a.sp > 0.12, run = a.sp > (cat ? 2 : 2.6);
    _m.makeRotationY(a.yaw); _m.scale(_sv.set(s, s, s)); _m.elements[12] = a.x; _m.elements[13] = a.y; _m.elements[14] = a.z;
    const sw = moving ? (run ? 0.75 : 0.45) : 0, ph = a.ph, bob = moving ? Math.abs(Math.sin(ph)) * (run ? 0.05 : 0.02) : 0;
    const pitch = sit ? -0.45 : 0, bodyY = legH * (sit ? 0.78 : 1) + 0.12 + bob;
    // body frame
    _p.makeRotationX(pitch); _p.elements[13] = bodyY; _p.elements[14] = sit ? -len * 0.12 : 0; const B = _bodyM.multiplyMatrices(_m, _p);
    this._part(P.body, B, 0, 0, 0, 0, 0, 0, cat ? 0.22 : 0.26, cat ? 0.22 : 0.27, len, col);
    // legs: diagonal pairs swing together
    const lx = cat ? 0.07 : 0.085, lz = len * 0.34, lw = cat ? 0.05 : 0.07;
    for (let k = 0; k < 4; k++) {
      const front = k < 2, sg = k & 1 ? 1 : -1, phase = (front ? 0 : Math.PI) + (sg > 0 ? Math.PI : 0), sv = Math.sin(ph + phase) * sw;
      if (sit && !front) { this._part(P.leg, B, sg * lx, -0.05, -lz, -1.35, 0, 0, lw, legH * 0.62, lw * 1.4, legCol); continue; }
      const rot = sit && front ? -pitch : sv;
      this._part(P.leg, B, sg * lx, -0.06, front ? lz : -lz, rot, 0, 0, lw, legH + (sit && front ? 0.12 : 0.06), lw, legCol);
    }
    // head and neck
    const hy = cat ? 0.14 : 0.2, hz = len * 0.48, look = Math.sin(a.ph * 0.13) * 0.4 * (moving ? 0.3 : 1), sniff = !cat && !moving && Math.sin(a.ph * 0.5) > 0.6 ? 0.5 : 0;
    _p.makeRotationFromEuler(_eu.set(-pitch * 0.6 + sniff, look, 0)); _p.elements[12] = 0; _p.elements[13] = hy; _p.elements[14] = hz; const H = _headM.multiplyMatrices(B, _p);
    this._part(P.body, H, 0, -0.03, -0.06, 0.6, 0, 0, cat ? 0.12 : 0.15, cat ? 0.12 : 0.18, cat ? 0.12 : 0.18, col); // neck
    this._part(P.head, H, 0, 0.04, 0.02, 0, 0, 0, cat ? 0.2 : 0.2, cat ? 0.18 : 0.2, cat ? 0.18 : 0.24, col);
    if (!cat) this._part(P.box, H, 0, 0.0, 0.14, 0.1, 0, 0, 0.1, 0.09, 0.14, col);
    this._part(P.box, H, 0, cat ? 0.03 : 0.025, cat ? 0.115 : 0.215, 0, 0, 0, 0.03, 0.025, 0.02, 0x141414); // nose
    const up = cat || b.ears === 'up';
    for (const sg of [-1, 1]) this._part(P.box, H, sg * (cat ? 0.06 : 0.07), up ? 0.15 : 0.08, -0.01, up ? 0 : 0.2, 0, up ? sg * -0.25 : sg * 0.35, cat ? 0.05 : 0.06, up ? (cat ? 0.08 : 0.1) : 0.13, 0.03, cat ? col : mix(col, 0x1c1c1c, 0.25));
    // tail: wags when the owner is near and still
    a.wag = (a.wag || 0) + (G.dt || 0.016) * (moving ? 7 : 12);
    const tw = cat ? Math.sin(a.ph * 0.6) * 0.3 : Math.sin(a.wag) * (moving ? 0.35 : 0.6), tu = cat ? 0.9 : b.tail === 'up' ? 0.9 : b.tail === 'down' ? -0.7 : 0.2;
    this._part(P.tail, B, 0, 0.06, -len * 0.48, -Math.PI / 2 + tu + (sit ? 0.5 : 0), tw, 0, cat ? 0.05 : 0.06, cat ? 0.42 : 0.32, cat ? 0.05 : 0.06, col);
    // leash
    if (!cat && a.owner && !a.owner.dead && !a.owner.removed && handPoint(a.owner.ch, 1, _h, 0, -0.09, 0.01)) {
      _e2.set(B.elements[12], B.elements[13], B.elements[14]); _e2.x += Math.sin(a.yaw) * len * 0.45 * s; _e2.z += Math.cos(a.yaw) * len * 0.45 * s; _e2.y += 0.18 * s;
      _f.set(_h.x, _h.y, _h.z); const L = _f.distanceTo(_e2);
      if (L > 0.1 && L < 4) { _t.lookAt(_f, _e2, _up); _t.scale(_sv.set(0.012, 0.012, L)); _t.elements[12] = _f.x; _t.elements[13] = _f.y; _t.elements[14] = _f.z; this._e(P.leash, _t, 0xc83a32); }
    }
  }
  _drawBird(a, d2) {
    const P = this.P, gull = a.kind === 'gull', s = a.s, fly = a.st !== 'ground';
    _m.makeRotationY(a.yaw); _m.scale(_sv.set(s, s, s)); _m.elements[12] = a.x; _m.elements[13] = a.y + (fly ? 0 : 0.0); _m.elements[14] = a.z;
    const peck = !fly && a.peck < 0 ? Math.sin(Math.min(1, -a.peck * 2) * Math.PI) : 0, bob = !fly ? Math.sin(a.ph * 9) * 0.03 * (a.hop > 0 ? 1 : 0.2) : 0;
    const bodyY = fly ? 0 : 0.36 + bob;
    _p.makeRotationX(fly ? 0.1 : -0.25 + peck * 0.4); _p.elements[13] = bodyY; const B = _bodyM.multiplyMatrices(_m, _p);
    const wingC = gull ? 0xa8acb4 : mix(a.col, 0x3a3e48, 0.35);
    this._part(P.body, B, 0, 0, 0, 0, 0, 0, 0.32, 0.3, 0.7, a.col);
    this._part(P.head, B, 0, 0.2, 0.3, 0, 0, 0, 0.22, 0.22, 0.24, gull ? 0xf4f4f0 : mix(a.col, 0x3a3e48, 0.4));
    if (d2 < 900) this._part(P.beak, B, 0, 0.2, 0.4, 0.15, 0, 0, 0.06, 0.06, gull ? 0.18 : 0.1, gull ? 0xe8c030 : 0x3a3a3a);
    this._part(P.box, B, 0, 0.03, -0.38, 0.15, 0, 0, 0.22, 0.03, 0.28, wingC); // tail
    if (!fly && d2 < 1600) for (const sg of [-1, 1]) this._part(P.leg, B, sg * 0.07, -0.12, 0.02, 0, 0, 0, 0.03, 0.26, 0.03, gull ? 0xd8a060 : 0xc85a6a);
    // wings: folded on the ground, flapping in the air, held out when gliding
    const flapR = gull ? 7 : 13, glide = a.st === 'glide' || (a.st === 'away' && Math.sin(a.t * 1.3 + a.ph) > 0.3);
    const ang = !fly ? 0 : glide ? 0.08 + Math.sin(a.t * 2 + a.ph) * 0.05 : Math.sin(a.t * flapR + a.ph) * 0.9 + 0.15;
    const span = gull ? 1.1 : 0.62;
    for (const sg of [-1, 1]) {
      if (!fly) this._part(P.wing, B, sg * 0.12, 0.06, -0.05, 0, sg > 0 ? -1.45 : 1.45 + Math.PI, 0, 0.5, 0.04, 0.24, wingC);
      else { _t.makeRotationFromEuler(_eu.set(0, sg > 0 ? 0 : Math.PI, sg > 0 ? ang : ang)); _t.scale(_sv.set(span, 0.03, 0.3)); _t.elements[12] = sg * 0.1; _t.elements[13] = 0.08; _t.elements[14] = 0.02; _q.multiplyMatrices(B, _t); this._e(P.wing, _q, wingC); }
    }
  }
}
const _eu = new THREE.Euler(), _bodyM = new THREE.Matrix4(), _headM = new THREE.Matrix4(), _e2 = new THREE.Vector3();
function mix(a, b, k) { const ar = a >> 16 & 255, ag = a >> 8 & 255, ab = a & 255, br = b >> 16 & 255, bg = b >> 8 & 255, bb = b & 255; return (Math.round(ar + (br - ar) * k) << 16) | (Math.round(ag + (bg - ag) * k) << 8) | Math.round(ab + (bb - ab) * k); }
void wrapAngle; void _e;
