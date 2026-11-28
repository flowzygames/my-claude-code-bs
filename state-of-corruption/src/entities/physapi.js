// G.phys: the physics API other systems use (weapons, explosions, ragdolls, missions).
//   G.phys.impulse(target, ix,iy,iz, px,py,pz)  impulse in N s at a world point (default: centre of mass). target: a
//                                              vehicle (woken to a rigid body), a Body, a prop, or a ped (ragdoll).
//   G.phys.explode(x,y,z, radius, force, opts)  force = N s on a 1500 kg car at the centre, linear fall-off; lifts and
//                                              rolls vehicles, throws props, ragdolls peds (opts.peds === false skips
//                                              them; opts.skip = a vehicle to leave alone).
//   G.phys.query(x, z, r)                       nearby car / prop boxes (pose, extents, velocities, mass) + static boxes.
//   G.phys.pedHit(ped, v, closing, nx, nz)      a car hitting a person: the car takes the bump; returns {vx,vy,vz, opts,
//                                              over}; the caller launches the person, then ch.startRagdoll(opts)
//                                              (kind 'car', speed, bumperH, bonnetH, over, vehicle).
//   G.phys.flip(v, {side, up, push, turns})     a scripted flip that physics lands.
//   G.phys.dynamic(v), bodyOf(t), setVelocity(t, ...), velocityAt(t, x,y,z), stats()
// Per vehicle: v.q (THREE.Quaternion, interpolated chassis orientation) with v.yaw / v.pitch / v.roll (Euler YXZ);
// v.wheelGrip[i] (0..1 grip multiplier) and v.tyreState[i] (0 intact, 1 flat, 2 rim), wheels [FL, FR, RL, RR]
// (bikes [front, rear]); v.wheelY / v.wheelRot / v.wheelSteer for drawing the wheels. The physics also reads
// v.setTyre's state (the worse of the two wins) and v.loseWheel (that corner rides on its hub), and v.tune
// { power, grip, brake, susp, gearShift, topSpeed, armour } (multipliers, 1 = stock) every step.
import { G } from '../g.js';
import { Body, STEP, GRAV } from '../engine/physics.js';
import { VehiclePhysics, specOf } from './vehphys.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const PED_MASS = 80;
const _qOut = { bodies: [], boxes: [] }, _qPool = [];
function qShape(i) { let o = _qPool[i]; if (!o) { o = _qPool[i] = { kind: '', owner: null, body: null, dynamic: false, x: 0, y: 0, z: 0, q: { x: 0, y: 0, z: 0, w: 1 }, hx: 0, hy: 0, hz: 0, comX: 0, comY: 0, comZ: 0, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0, mass: 0 }; } return o; }
export function shapeFromBody(o, b, kind) {
  o.kind = kind; o.owner = b.owner; o.body = b; o.dynamic = true;
  o.x = b.x + b.r0 * b.ox + b.r1 * b.oy + b.r2 * b.oz; o.y = b.y + b.r3 * b.ox + b.r4 * b.oy + b.r5 * b.oz; o.z = b.z + b.r6 * b.ox + b.r7 * b.oy + b.r8 * b.oz;
  o.q.x = b.qx; o.q.y = b.qy; o.q.z = b.qz; o.q.w = b.qw; o.hx = b.hx; o.hy = b.hy; o.hz = b.hz; o.comX = b.x; o.comY = b.y; o.comZ = b.z;
  o.vx = b.vx; o.vy = b.vy; o.vz = b.vz; o.wx = b.wx; o.wy = b.wy; o.wz = b.wz; o.mass = b.m; return o;
}
// the car's surface velocity at a point (rigid body, or the kinematic lane model)
function carVelAt(v, px, py, pz, out) {
  if (v.ph && v.ph.on) { const b = v.ph.body; out.x = b.pvx(px, py, pz); out.y = b.pvy(px, py, pz); out.z = b.pvz(px, py, pz); }
  else { out.x = v.vx + v.angVel * (pz - v.z); out.y = 0; out.z = v.vz - v.angVel * (px - v.x); }
  return out;
}
const _cv = { x: 0, y: 0, z: 0 };
// height of the front bumper and the leading edge of the bonnet above the ground (m)
export function bumperHeights(s) {
  const box = s.kind === 'box', bike = s.kind === 'bike';
  const bumper = bike ? 0.45 : s.gc + (box ? 0.42 : 0.3);
  const bonnet = bike ? 0.8 : box ? (s.bus ? 1.15 : 1.3 + (s.gc - 0.26) - 0.1) : (s.nose || (s.belt ? s.belt * 0.86 : 0.78));
  return { bumper, bonnet };
}

export function installPhysics() {
  const vp = G.vphys = new VehiclePhysics();
  const phys = G.phys = {
    world: vp.world, STEP, vp, Body,
    // rigid body for a vehicle (wakes far traffic out of its kinematic lane model)
    dynamic(v) { return v && !v.removed ? vp.makeDynamic(v) : null; },
    bodyOf(t) {
      if (!t) return null; if (t instanceof Body) return t;
      if (t.s && t.type) { const ph = vp.makeDynamic(t); return ph ? ph.body : null; }
      if (t.def && G.propPhys) return G.propPhys.activate(t, 0, 0, 0);
      if (t.body instanceof Body) return t.body; return null;
    },
    // impulse (N s) at a world point (default: the centre of mass) on a vehicle, a Body, a prop, or a person
    impulse(t, ix, iy, iz, px, py, pz) {
      if (!t) return false;
      if (t.ch && !t.s && !t.def) { // a person: hand it to the ragdoll
        const m = PED_MASS;
        if (t.ch.startRagdoll) t.ch.startRagdoll({ ix, iy, iz, px: px ?? t.x, py: py ?? (t.y || 0) + 1, pz: pz ?? t.z, kind: 'impulse' });
        else if (t.launch) t.launch((t.vx || 0) + ix / m, iy / m, (t.vz || 0) + iz / m);
        return true;
      }
      const b = phys.bodyOf(t); if (!b) return false;
      b.wake(); b.applyImpulse(ix, iy, iz, px ?? b.x, py ?? b.y, pz ?? b.z);
      if (b.owner && b.owner.s) { b.owner.awake = true; b.owner.parked = false; }
      return true;
    },
    // set a body's velocity outright (scripts)
    setVelocity(t, vx, vy, vz, wx, wy, wz) { const b = phys.bodyOf(t); if (!b) return; b.wake(); b.vx = vx; b.vy = vy; b.vz = vz; if (wx !== undefined) { b.wx = wx; b.wy = wy; b.wz = wz; } },
    // A blast. Vehicles are lifted and rolled away from it, dynamic props fly, people are thrown (opts.peds === false to skip).
    // force: the impulse (N s) given to a 1500 kg car at the centre; heavier cars take more impulse but move less;
    // it falls off linearly to `radius`. opts.skip: a vehicle to leave alone (the one that exploded).
    explode(x, y, z, radius = 8, force = 20000, opts = {}) {
      const skip = opts.skip || null;
      for (const v of G.vehicles.list) {
        if (v === skip || v.removed || v.hidden) continue;
        const d = Math.hypot(v.x - x, v.z - z, (v.y + 0.8) - y); if (d > radius + v.hl) continue;
        const f = clamp(1 - Math.max(0, d - v.hl * 0.4) / radius, 0, 1); if (f <= 0) continue;
        const ph = vp.makeDynamic(v), b = ph.body, k = Math.sqrt(b.m / 1500);
        let dx = b.x - x, dy = b.y - y, dz = b.z - z; const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
        dy = Math.max(dy, 0) + 0.85; const l2 = Math.hypot(dx, dy, dz); dx /= l2; dy /= l2; dz /= l2;
        let J = force * f * k; if (J / b.m > 11) J = 11 * b.m;
        // pushed on the side nearest the blast, low down, so the car rolls away from it
        const px = b.x - dx * Math.min(b.hx, 0.9), pz = b.z - dz * Math.min(b.hz, 0.9), py = b.y - ph.S.cgH * 0.6;
        b.wake(); b.applyImpulse(dx * J, dy * J, dz * J, px, py, pz);
        const w = Math.hypot(b.wx, b.wy, b.wz); if (w > 6) { const s2 = 6 / w; b.wx *= s2; b.wy *= s2; b.wz *= s2; }
        v.awake = true; v.parked = false; v.lastHitT = G.time;
      }
      if (G.propPhys) G.propPhys.explode(x, y, z, radius, force);
      if (opts.peds !== false && G.peds) {
        for (const p of G.peds.list) {
          if (p.vehicle || p.removed) continue; const d = Math.hypot(p.x - x, p.z - z); if (d > radius) continue;
          const f = 1 - d / radius, dx = (p.x - x) / (d || 1), dz = (p.z - z) / (d || 1), J = PED_MASS * 11 * f;
          if (p.launch) p.launch(dx * 11 * f, 6 * f, dz * 11 * f);
          if (p.ch && p.ch.startRagdoll) p.ch.startRagdoll({ ix: dx * J, iy: PED_MASS * 6 * f, iz: dz * J, px: p.x - dx * 0.2, py: (p.y || 0) + 0.9, pz: p.z - dz * 0.2, kind: 'explosion' });
        }
      }
    },
    // Shapes near (x, z) within r, for ragdolls and anything else that must touch cars and props:
    //   out.bodies: [{ kind 'veh' | 'prop', owner, body (null for kinematic traffic), dynamic, x,y,z (box centre),
    //                  q {x,y,z,w}, hx,hy,hz (half extents on the local x = left, y = up, z = forward axes),
    //                  comX,comY,comZ (centre of mass), vx,vy,vz, wx,wy,wz (rad/s, world), mass (kg) }]
    //   out.boxes:  the static G.col boxes { x0,z0,x1,z1,y0,y1 } overlapping the square around the circle
    // Velocity of any point P on a shape: v + w x (P - com). The arrays and objects are reused: copy what you keep.
    query(x, z, r, out = _qOut) {
      out.bodies.length = 0; let n = 0;
      for (const v of G.vehicles.list) {
        if (v.removed || v.hidden) continue; const dx = v.x - x, dz = v.z - z, rr = r + v.hl + 0.5; if (dx * dx + dz * dz > rr * rr) continue;
        const o = qShape(n++);
        if (v.ph && v.ph.on) shapeFromBody(o, v.ph.body, 'veh');
        else {
          const s = v.s, S = specOf(s), hgt = s.H - s.gc, c = Math.cos(v.yaw / 2), sn = Math.sin(v.yaw / 2);
          o.kind = 'veh'; o.owner = v; o.body = null; o.dynamic = false; o.q.x = 0; o.q.y = sn; o.q.z = 0; o.q.w = c;
          o.x = v.x; o.y = v.y + s.gc + hgt / 2; o.z = v.z; o.hx = s.W / 2; o.hy = hgt / 2; o.hz = s.L / 2;
          o.comX = v.x + Math.sin(v.yaw) * S.comZ; o.comY = v.y + S.cgH; o.comZ = v.z + Math.cos(v.yaw) * S.comZ;
          o.vx = v.vx; o.vy = 0; o.vz = v.vz; o.wx = 0; o.wy = v.angVel; o.wz = 0; o.mass = s.mass * 1000;
        }
        out.bodies.push(o);
      }
      if (G.propPhys) G.propPhys.query(x, z, r, out.bodies, n, qShape, shapeFromBody);
      out.boxes = G.col ? G.col.query(x - r, z - r, x + r, z + r, out.boxes || []) : [];
      return out;
    },
    velocityAt(t, px, py, pz, o = { x: 0, y: 0, z: 0 }) {
      if (t && t.s) return carVelAt(t, px, py, pz, o);
      const b = t instanceof Body ? t : t && t.body instanceof Body ? t.body : null; if (!b) { o.x = o.y = o.z = 0; return o; }
      o.x = b.pvx(px, py, pz); o.y = b.pvy(px, py, pz); o.z = b.pvz(px, py, pz); return o;
    },
    // a mission flips a car: thrown up and sideways with a roll; the landing is physics
    flip(v, o = {}) {
      const ph = vp.makeDynamic(v), b = ph.body, side = o.side ?? (Math.random() < 0.5 ? 1 : -1);
      const up = o.up ?? 8.5, push = o.push ?? 5, T = 2 * up / GRAV, turns = o.turns ?? 1;
      b.wake(); b.vx = b.vx * 0.6 + b.r0 * side * push; b.vz = b.vz * 0.6 + b.r6 * side * push; b.vy = up;
      const w = -side * turns * Math.PI * 2 / Math.max(0.6, T) * 0.92; b.wx = b.r2 * w; b.wy = b.r5 * w + b.wy * 0.5; b.wz = b.r8 * w;
      v.awake = true; v.parked = false; v.lastHitT = G.time;
    },
    // A car meets a person. closing: speed of the car's surface toward them; (nx, nz): horizontal, away from the car.
    // The person takes the car's momentum (over the bonnet for a low front, thrown ahead of a tall one) and the car
    // feels it. Returns { vx, vy, vz } for the person's own ballistic state and opts for the caller to pass to
    // ch.startRagdoll({ ix,iy,iz, px,py,pz, kind:'car', speed, bumperH, bonnetH, over, vehicle }) after launching them.
    pedHit(p, v, closing, nx, nz) {
      const s = v.s, hh = bumperHeights(s), gy = p.y || 0, m = PED_MASS;
      const cv = carVelAt(v, p.x, gy + Math.min(hh.bumper, 0.9), p.z, _cv);
      const spd = Math.hypot(cv.x, cv.z) || closing;
      const over = hh.bonnet < 1.05 && s.kind !== 'bike';
      let vx, vy, vz;
      if (over) { const k = clamp(0.62 + spd * 0.004, 0.62, 0.8); vx = cv.x * k + nx * 1.2; vz = cv.z * k + nz * 1.2; vy = clamp(1.6 + spd * 0.22, 1.8, 9); }
      else { const k = clamp(1.05 + spd * 0.005, 1.05, 1.25); vx = cv.x * k + nx * 0.6; vz = cv.z * k + nz * 0.6; vy = clamp(0.6 + spd * 0.06, 0.6, 3); }
      const ix = m * (vx - (p.vx || 0)), iy = m * vy, iz = m * (vz - (p.vz || 0));
      const opts = { ix, iy, iz, px: p.x - nx * 0.15, py: gy + (over ? Math.min(hh.bumper, 0.75) : Math.min(hh.bonnet, 1.2)), pz: p.z - nz * 0.15, kind: 'car', speed: spd, bumperH: hh.bumper, bonnetH: hh.bonnet, over, vehicle: v };
      // the car feels it: the person's momentum at the bumper, and a body landing on the bonnet
      if (v.ph && v.ph.on) {
        const b = v.ph.body; b.wake(); b.applyImpulse(-ix * 0.9, -iy * (over ? 0.35 : 0.1), -iz * 0.9, opts.px, opts.py, opts.pz);
        if (over && spd > 6) b.applyImpulse(0, -m * 2.2, 0, b.x + b.r2 * 0.6, b.y + 0.5, b.z + b.r8 * 0.6);
      } else { const k = 1 / (s.mass * 1000); v.vx -= ix * k; v.vz -= iz * k; }
      if (v.isPlayer && G.cam) G.cam.shake(clamp(spd / 40, 0.12, 0.45));
      return { vx, vy, vz, opts, over };
    },
    stats() { const w = vp.world; return { ms: vp.ms, msLast: vp.msLast, msMax: vp.msMax, steps: vp.steps, frameSteps: vp.frameSteps, bodies: w.bodies.length, awake: w.stats.awake, contacts: w.stats.contacts, nan: w.stats.nan, dynamicVehicles: vp.dyn.length }; },
  };
  return phys;
}
