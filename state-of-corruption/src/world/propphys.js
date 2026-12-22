// Dynamic street furniture: a prop hit by a car (or a blast) becomes a rigid body in the physics world and flies,
// tumbles and settles; lamp posts and signals bend under a slow hit and snap at speed; a snapped hydrant sprays.
// Active props are pooled and capped; they sleep when still and go back to their place once the player is far away.
import * as THREE from 'three';
import { G } from '../g.js';
import { Body } from '../engine/physics.js';

const CAP = 44;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
// type: half extents x, y, z (prop local axes, before scale), centre-of-mass height above the base, mass (kg),
//       friction, restitution, kind ('tall' bends and snaps, 'fixed' never moves, else it is knocked loose on contact)
const SH = {
  lamp: [0.13, 3.55, 0.13, 3.0, 180, 0.5, 0.1, 'tall'], lampDeco: [0.12, 2.35, 0.12, 2.0, 120, 0.5, 0.1, 'tall'],
  tlight1: [0.16, 3.2, 0.16, 3.1, 240, 0.5, 0.1, 'tall'], tlight2: [0.16, 3.2, 0.16, 3.2, 260, 0.5, 0.1, 'tall'], tlight3: [0.16, 3.2, 0.16, 3.3, 280, 0.5, 0.1, 'tall'],
  hydrant: [0.18, 0.38, 0.18, 0.32, 90, 0.5, 0.15, 'tall'], meter: [0.09, 0.72, 0.09, 0.65, 25, 0.5, 0.15, 'tall'],
  sign: [0.24, 1.36, 0.06, 1.25, 16, 0.5, 0.15, 'tall'], streetSign: [0.5, 1.62, 0.1, 1.55, 30, 0.5, 0.15, 'tall'], bollard: [0.11, 0.45, 0.11, 0.4, 70, 0.5, 0.1, 'tall'],
  trash: [0.31, 0.53, 0.31, 0.48, 30, 0.5, 0.25], bench: [0.9, 0.46, 0.28, 0.4, 70, 0.55, 0.15], mailbox: [0.26, 0.6, 0.26, 0.62, 60, 0.5, 0.15],
  newsbox: [0.25, 0.55, 0.21, 0.5, 40, 0.5, 0.2], cone: [0.21, 0.33, 0.21, 0.22, 4, 0.7, 0.3], barrier: [1.0, 0.56, 0.26, 0.55, 28, 0.5, 0.2],
  phone: [0.5, 1.17, 0.5, 1.1, 150, 0.5, 0.1], busstop: [1.72, 1.3, 0.82, 1.3, 350, 0.5, 0.1], dumpster: [1.15, 0.72, 0.65, 0.65, 450, 0.45, 0.1],
  crate: [0.52, 0.52, 0.52, 0.5, 40, 0.55, 0.2], umbrella: [1.0, 0.62, 1.0, 0.45, 25, 0.5, 0.2], bikerack: [0.36, 0.42, 0.72, 0.38, 35, 0.5, 0.2],
  cafeTable: [1.1, 0.4, 0.43, 0.38, 30, 0.5, 0.2], cart: [0.92, 0.75, 0.5, 0.7, 120, 0.5, 0.15], bags: [0.5, 0.33, 0.5, 0.28, 15, 0.8, 0.05],
  barrel: [0.3, 0.45, 0.3, 0.44, 40, 0.5, 0.25], pallet: [0.6, 0.3, 0.52, 0.28, 25, 0.6, 0.15], mailbox2: [0.11, 0.63, 0.22, 0.6, 12, 0.5, 0.2],
  fence: [2.0, 1.0, 0.06, 1.0, 45, 0.5, 0.1], picket: [1.0, 0.46, 0.04, 0.45, 14, 0.5, 0.1],
  tree: [0.3, 2.0, 0.3, 2.0, 0, 0.6, 0.05, 'fixed'], tree2: [0.26, 1.6, 0.26, 1.6, 0, 0.6, 0.05, 'fixed'], pine: [0.26, 1.5, 0.26, 1.5, 0, 0.6, 0.05, 'fixed'], palm: [0.24, 3, 0.24, 3, 0, 0.6, 0.05, 'fixed'],
  pole: [0.17, 4.5, 0.17, 4.5, 0, 0.6, 0.05, 'fixed'], planter: [0.68, 0.32, 0.68, 0.3, 0, 0.6, 0.05, 'fixed'], rock: [0.42, 0.3, 0.42, 0.3, 0, 0.7, 0.05, 'fixed'],
};
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _ax = new THREE.Vector3(), _q2 = new THREE.Quaternion();
const _box = { x0: 0, z0: 0, x1: 0, z1: 0, y0: 0, y1: 0, dead: false };

export class PropPhysics {
  constructor(scene) {
    this.scene = scene; this.active = []; this.pool = []; this.near = new Map(); this.bent = new Set();
    for (let i = 0; i < CAP; i++) { const m = new THREE.Mesh(undefined, undefined); m.visible = false; m.castShadow = !!(G.quality && G.quality.shadows); m.matrixAutoUpdate = true; scene.add(m); this.pool.push(m); }
    this.ms = 0;
  }
  shapeOf(p) { return SH[p.type] || [Math.max(0.15, p.def.r * 0.85), 0.5, Math.max(0.15, p.def.r * 0.85), 0.45, (p.def.mass || 0.2) * 150, 0.5, 0.15]; }
  // the prop as a static box (for a hit that does not break it)
  _staticBox(p, sh) {
    const sc = p.scale, c = Math.abs(Math.cos(p.yaw)), s = Math.abs(Math.sin(p.yaw)), hx = sh[0] * sc, hz = sh[2] * sc;
    const ex = hx * c + hz * s, ez = hx * s + hz * c;
    _box.x0 = p.x - ex; _box.x1 = p.x + ex; _box.z0 = p.z - ez; _box.z1 = p.z + ez; _box.y0 = p.y; _box.y1 = p.y + sh[1] * 2 * sc; return _box;
  }
  // per physics step: rigid vehicles against the props in their path
  step(h) {
    const vp = G.vphys, W = vp.world;
    for (let i = 0; i < vp.dyn.length; i++) {
      const v = vp.dyn[i], b = v.ph.body; if (b.sleeping) continue;
      const list = v.ph.props; if (!list || !list.length) continue;
      const sp = Math.hypot(b.vx, b.vz), margin = sp * h * 2 + 0.25;
      const fx = b.r2, fz = b.r8, lx = b.r0, lz = b.r6, hl = b.hz, hw = b.hx; // footprint of the body (box centre)
      const cx = b.x + b.r0 * b.ox + b.r1 * b.oy + b.r2 * b.oz, cz = b.z + b.r6 * b.ox + b.r7 * b.oy + b.r8 * b.oz, cy = b.y + b.r4 * b.oy;
      for (let k = 0; k < list.length; k++) {
        const p = list[k]; if (!p.alive || p.dyn) continue;
        if (p.y > cy + b.hy + 0.5 || p.y + 3 < cy - b.hy - 1) continue;
        const sh = this.shapeOf(p), pr = Math.max(sh[0], sh[2]) * p.scale;
        const dx = p.x - cx, dz = p.z - cz, lf = dx * fx + dz * fz, ll = dx * lx + dz * lz;
        if (Math.abs(lf) > hl + pr + margin || Math.abs(ll) > hw + pr + margin) continue;
        // closing speed of the car's surface toward the prop
        const px = p.x - (dx / (Math.hypot(dx, dz) || 1)) * pr, pz = p.z - (dz / (Math.hypot(dx, dz) || 1)) * pr, py = Math.max(p.y + 0.4, cy - b.hy + 0.2);
        const vx = b.pvx(px, py, pz), vz = b.pvz(px, py, pz), d = Math.hypot(dx, dz) || 1, closing = (vx * dx + vz * dz) / d;
        const kind = sh[7], fixed = kind === 'fixed' || !p.def.breakable;
        // a computer driver who has already backed off from it twice and is up against it again leans on it until it goes over
        if (!fixed && kind === 'tall' && v.ai && v.ai.stuckN >= 2 && G.time - v.ai.stuckAt < 15 && Math.abs(lf) < hl + pr + 0.2 && Math.abs(ll) < hw + pr + 0.1) { this.activate(p, 0, 0, 0); continue; }
        if (!fixed && (kind !== 'tall' || closing > p.def.speed * (p.type === 'bollard' ? 2.4 : 1) || (p.bend || 0) > 0.5)) { this.activate(p, 0, 0, 0); continue; }
        W.staticBox(b, this._staticBox(p, sh), margin, sh[5], sh[6], p);
      }
    }
    // dynamic props poked by the character ragdolls etc. are handled by G.phys.impulse
  }
  // per frame: gather each rigid car's nearby props (the steps reuse the list)
  frame(dt) {
    const t0 = performance.now(), vp = G.vphys, P = G.player;
    for (let i = 0; i < vp.dyn.length; i++) {
      const v = vp.dyn[i], ph = v.ph, b = ph.body;
      if (b.sleeping || (Math.abs(b.vx) + Math.abs(b.vz) < 0.2 && !ph.props)) { if (ph.props) ph.props.length = 0; continue; }
      const sp = Math.hypot(b.vx, b.vz), R = v.hl + 2 + sp * dt * 1.5;
      const out = G.props.near(b.x, b.z, R); ph.props = ph.props || []; ph.props.length = 0; for (let k = 0; k < out.length; k++) ph.props.push(out[k]);
      if (G.props.carOnly) { const o2 = G.props.nearCarOnly(b.x, b.z, R); for (let k = 0; k < o2.length; k++) ph.props.push(o2[k]); }
    }
    this.ms = performance.now() - t0;
  }
  // after the physics steps: draw the active ones (interpolated), put far-away ones back
  draw() {
    const vp = G.vphys, P = G.player, dt = G.dt || 0.016;
    const a = vp.alpha, k1 = 1 - a;
    for (let i = this.active.length - 1; i >= 0; i--) {
      const r = this.active[i], b = r.body, p = r.p; r.t += dt;
      const far = (P.x - b.x) ** 2 + (P.z - b.z) ** 2 > 150 * 150 && (P.x - p.x) ** 2 + (P.z - p.z) ** 2 > 150 * 150;
      if (far || b.y < -30 || r.t > 600 && (P.x - b.x) ** 2 + (P.z - b.z) ** 2 > 60 * 60) { this._reset(i); continue; }
      if (b.sleeping && r.drawn) continue;
      let qx = b.pqx * k1 + b.qx * a, qy = b.pqy * k1 + b.qy * a, qz = b.pqz * k1 + b.qz * a, qw = b.pqw * k1 + b.qw * a; const l = Math.hypot(qx, qy, qz, qw) || 1;
      _q.set(qx / l, qy / l, qz / l, qw / l);
      _p.set(0, -r.cy, 0).applyQuaternion(_q);
      r.mesh.position.set(b.px * k1 + b.x * a + _p.x, b.py * k1 + b.y * a + _p.y, b.pz * k1 + b.z * a + _p.z); r.mesh.quaternion.copy(_q); r.drawn = true;
    }
    // bent poles
    for (const p of this.bent) if (p.alive && p.bendDirty) { this._bendMatrix(p); p.bendDirty = false; }
  }
  // knock a prop loose: it becomes a rigid body (with a starting velocity)
  activate(p, vx = 0, vy = 0, vz = 0) {
    if (p.dyn) return p.dyn.body;
    if (!p.alive || !p.mesh) return null;
    if (this.active.length >= CAP) { let best = -1, bd = -1; for (let i = 0; i < this.active.length; i++) { const r = this.active[i], d = (r.body.x - G.player.x) ** 2 + (r.body.z - G.player.z) ** 2 + (r.body.sleeping ? 1e6 : 0); if (d > bd) { bd = d; best = i; } } if (best >= 0) this._reset(best); }
    const sh = this.shapeOf(p), sc = p.scale, mass = sh[4] > 0 ? sh[4] * sc * sc : 0; if (!mass) return null;
    const b = new Body({ kind: 'prop', mu: sh[5], e: sh[6], linDamp: 0.05, angDamp: 0.25, terrain: 1, canSleep: true });
    const hx = sh[0] * sc, hy = sh[1] * sc, hz = sh[2] * sc, cy = sh[3] * sc;
    b.setBox(hx, hy, hz, 0, hy - cy, 0); b.setMass(mass); b.setYPR(p.yaw, 0, 0);
    b.x = p.x; b.y = p.y + cy; b.z = p.z; b.vx = vx; b.vy = vy; b.vz = vz; b.px = b.x; b.py = b.y; b.pz = b.z; b.pqx = b.qx; b.pqy = b.qy; b.pqz = b.qz; b.pqw = b.qw; b.updateFrame();
    const mesh = this.pool.pop(); if (!mesh) return null;
    mesh.geometry = G.props.geos[p.type]; mesh.material = G.props.matOf(p.type); mesh.scale.setScalar(sc); mesh.visible = true;
    const rec = { p, body: b, mesh, cy, t: 0, drawn: false, isPropBody: true, tall: sh[7] === 'tall' };
    b.owner = rec; p.dyn = rec;
    b.onImpact = (e) => { if (e.J / mass > 3 && G.audio && G.time - (rec.sndT || 0) > 0.25) { rec.sndT = G.time; G.audio.playAt(rec.tall ? 'metalCrash' : 'thud', b.x, b.y, b.z, clamp(e.J / mass / 12, 0.2, 0.8)); } };
    G.vphys.world.add(b); this.active.push(rec);
    // the static instance disappears; its lamp goes dark
    p.alive = false; p.bend = 0; this.bent.delete(p);
    _m.makeScale(0, 0, 0); p.mesh.setMatrixAt(p.index, _m); p.mesh.instanceMatrix.needsUpdate = true;
    if (p.glow) G.props.killGlow(p.glow);
    for (const s of G.props.signals) if (s.prop === p) s.dead = true;
    if (p.def.water && G.particles) G.particles.addEmitter({ type: 'water', x: p.x, y: p.y + 0.2, z: p.z, life: 18 });
    if (G.audio) G.audio.playAt(rec.tall ? 'metalCrash' : 'thud', p.x, p.y + 1, p.z, 0.8);
    if (G.particles && (rec.tall || mass > 60)) G.particles.burst('spark', p.x, p.y + 0.6, p.z, 8, 4);
    return b;
  }
  _reset(i) {
    const r = this.active[i]; this.active.splice(i, 1);
    G.vphys.world.remove(r.body); r.mesh.visible = false; this.pool.push(r.mesh);
    const p = r.p; p.dyn = null; p.alive = true; p.bend = 0; G.props._setMatrix(p); p.mesh.instanceMatrix.needsUpdate = true;
    if (p.glow && G.props.restoreGlow) G.props.restoreGlow(p.glow);
    for (const s of G.props.signals) if (s.prop === p) { s.dead = false; s.state = -1; }
  }
  // a slow hit leans a pole over (it snaps once it has gone far enough)
  onStaticHit(p, J, c, body) {
    const sh = this.shapeOf(p); if (sh[7] !== 'tall' || !p.def.breakable) return;
    const m = body ? body.m : 1500, dv = J / m;
    p.bend = Math.min(0.62, (p.bend || 0) + dv * 0.09);
    if (!p.bendAx) { p.bendAx = 0; p.bendAz = 0; }
    const l = Math.hypot(c.nx, c.nz) || 1; p.bendAx = -c.nz / l; p.bendAz = c.nx / l; // tilt away from the car
    p.bendDirty = true; this.bent.add(p);
    if (p.bend >= 0.6) { const b = this.activate(p, 0, 0, 0); if (b) { b.wx = p.bendAx * 1.2; b.wz = p.bendAz * 1.2; } }
  }
  _bendMatrix(p) {
    _q.setFromAxisAngle(_ax.set(0, 1, 0), p.yaw); _q2.setFromAxisAngle(_ax.set(p.bendAx, 0, p.bendAz), p.bend); _q.premultiply(_q2);
    _s.set(p.scale, p.scale, p.scale); _p.set(p.x, p.y, p.z); p.mesh.setMatrixAt(p.index, _m.compose(_p, _q, _s)); p.mesh.instanceMatrix.needsUpdate = true;
  }
  explode(x, y, z, radius, force) {
    const list = G.props.near(x, z, radius).slice();
    for (const p of list) {
      if (!p.def.breakable) continue; const sh = this.shapeOf(p); if (!sh[4]) continue;
      const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz) || 1; if (d > radius) continue;
      const f = 1 - d / radius, dv = clamp(force / 1500 * f * 1.6 * Math.pow(25 / sh[4], 0.3), 0, 22);
      const b = this.activate(p, dx / d * dv, dv * 0.7, dz / d * dv); if (b) { b.wx = (Math.random() - 0.5) * 8 * f; b.wy = (Math.random() - 0.5) * 6 * f; b.wz = (Math.random() - 0.5) * 8 * f; }
    }
    for (const r of this.active) {
      const b = r.body, dx = b.x - x, dz = b.z - z, d = Math.hypot(dx, dz) || 1; if (d > radius || r.t < 0.05) continue;
      const f = 1 - d / radius, dv = clamp(force / 1500 * f * 1.4, 0, 18); b.wake(); b.vx += dx / d * dv; b.vy += dv * 0.6; b.vz += dz / d * dv;
    }
  }
  // shapes for G.phys.query: active rigid props and the static ones (as boxes)
  query(x, z, r, arr, n, mk, fromBody) {
    for (const rec of this.active) { const b = rec.body; if ((b.x - x) ** 2 + (b.z - z) ** 2 > (r + b.bound) ** 2) continue; arr.push(fromBody(mk(n++), b, 'prop')); }
    const list = G.props.near(x, z, r + 1.5);
    for (const p of list) {
      if (!p.alive) continue; const sh = this.shapeOf(p), o = mk(n++), sc = p.scale, c = Math.cos(p.yaw / 2), s = Math.sin(p.yaw / 2);
      o.kind = 'prop'; o.owner = p; o.body = null; o.dynamic = false; o.q.x = 0; o.q.y = s; o.q.z = 0; o.q.w = c;
      o.x = p.x; o.y = p.y + sh[1] * sc; o.z = p.z; o.hx = sh[0] * sc; o.hy = sh[1] * sc; o.hz = sh[2] * sc; o.comX = p.x; o.comY = p.y + sh[3] * sc; o.comZ = p.z;
      o.vx = o.vy = o.vz = o.wx = o.wy = o.wz = 0; o.mass = sh[4] || 0; arr.push(o);
    }
    return n;
  }
}
