// Rigid-body physics for the city: oriented boxes with full 3D rotation, a sequential-impulse contact solver with
// friction and restitution, speculative contacts (no tunnelling at 250 km/h), and sleeping.
// Pure JavaScript: no WebAssembly, no eval, so it runs under a strict Content Security Policy.
// The world is the game's own data, not a mesh copy: the terrain function groundHeight() and the static boxes in G.col.
//
// Conventions: +x east, +z south, +y up. A body's local frame is the vehicle's: +x left, +y up, +z forward.
// The rotation matrix r0..r8 is row-major; its columns are the local axes in world space:
//   local X (left) = (r0, r3, r6), local Y (up) = (r1, r4, r7), local Z (forward) = (r2, r5, r8).
import { G } from '../g.js';
import { groundHeight } from '../world/map.js';

export const STEP = 1 / 120;   // fixed physics step (s)
export const GRAV = 9.81;
const ITERS = 8, SLOP = 0.006, BETA = 0.22, MAXPUSH = 2.5;
let BID = 1;

export class Body {
  constructor(o = {}) {
    this.id = BID++;
    this.x = o.x || 0; this.y = o.y || 0; this.z = o.z || 0;           // centre of mass
    this.qx = 0; this.qy = 0; this.qz = 0; this.qw = 1;
    this.vx = 0; this.vy = 0; this.vz = 0; this.wx = 0; this.wy = 0; this.wz = 0;
    this.fx = 0; this.fy = 0; this.fz = 0; this.tx = 0; this.ty = 0; this.tz = 0; // force / torque accumulators (world)
    this.m = 1; this.im = 1; this.iIx = 1; this.iIy = 1; this.iIz = 1;
    this.hx = 0.5; this.hy = 0.5; this.hz = 0.5; this.ox = 0; this.oy = 0; this.oz = 0; // collision box: half extents, centre offset (local, from the COM)
    this.r0 = 1; this.r1 = 0; this.r2 = 0; this.r3 = 0; this.r4 = 1; this.r5 = 0; this.r6 = 0; this.r7 = 0; this.r8 = 1;
    this.i0 = 1; this.i1 = 0; this.i2 = 0; this.i4 = 1; this.i5 = 0; this.i8 = 1; // world inverse inertia (symmetric)
    this.mu = o.mu ?? 0.5; this.e = o.e ?? 0.1; this.linDamp = o.linDamp ?? 0.02; this.angDamp = o.angDamp ?? 0.08; this.gScale = 1;
    this.sleeping = false; this.sleepT = 0; this.canSleep = o.canSleep ?? true;
    this.owner = o.owner || null; this.kind = o.kind || 'prop';
    this.terrain = o.terrain ?? 1;  // 0 none, 1 corners, 2 corners + edge midpoints
    this.skipTerrain = false;       // a vehicle on its wheels does its own ground contact
    this.statics = true;            // collides with G.col boxes
    this.cache = []; this.cacheX = 1e9; this.cacheZ = 1e9; this.cacheY = 1e9;
    this.px = this.x; this.py = this.y; this.pz = this.z; this.pqx = 0; this.pqy = 0; this.pqz = 0; this.pqw = 1; // pose at the start of the last step (render interpolation)
    this.hits = null;               // impulses gathered this frame: [other, J, px, py, pz, nx, ny, nz, kind] flat
    this.touchT = 0; this.groundT = 0; this.lastJ = 0;
    this.bound = 1; this.Ix = 1; this.Iy = 1; this.Iz = 1;
    this.hitRec = null; this.inWorld = false; this.onImpact = null; this.onWake = null; this.onSleep = null; this.noCollide = null;
    // against the static world: friction and restitution (null = derived from mu / e), and the most separation speed a
    // penetration may be pushed out with (vehicles keep it low so overlap is not turned into a launch)
    this.muW = o.muW ?? null; this.eW = o.eW ?? null; this.maxPush = o.maxPush ?? MAXPUSH;
  }
  setBox(hx, hy, hz, ox = 0, oy = 0, oz = 0) { this.hx = hx; this.hy = hy; this.hz = hz; this.ox = ox; this.oy = oy; this.oz = oz; this.bound = Math.hypot(hx, hy, hz) + Math.hypot(ox, oy, oz); return this; }
  // mass (kg) and principal moments about the local axes (kg m^2); 0 mass = immovable
  setMass(m, Ix, Iy, Iz) {
    this.m = m; this.im = m > 0 ? 1 / m : 0;
    if (Ix === undefined) { const a = this.hx * 2, b = this.hy * 2, c = this.hz * 2; Ix = m * (b * b + c * c) / 12; Iy = m * (a * a + c * c) / 12; Iz = m * (a * a + b * b) / 12; }
    this.Ix = Ix; this.Iy = Iy; this.Iz = Iz; this.iIx = Ix > 0 ? 1 / Ix : 0; this.iIy = Iy > 0 ? 1 / Iy : 0; this.iIz = Iz > 0 ? 1 / Iz : 0;
    this.updateFrame(); return this;
  }
  setYPR(yaw, pitch = 0, roll = 0) { // Euler order YXZ, the same as the renderer
    const cy = Math.cos(yaw / 2), sy = Math.sin(yaw / 2), cp = Math.cos(pitch / 2), sp = Math.sin(pitch / 2), cr = Math.cos(roll / 2), sr = Math.sin(roll / 2);
    // q = qy * qx * qz
    this.qx = cy * sp * cr + sy * cp * sr; this.qy = sy * cp * cr - cy * sp * sr; this.qz = cy * cp * sr - sy * sp * cr; this.qw = cy * cp * cr + sy * sp * sr;
    this.updateFrame(); return this;
  }
  updateFrame() {
    const x = this.qx, y = this.qy, z = this.qz, w = this.qw;
    const xx = x * x, yy = y * y, zz = z * z, xy = x * y, xz = x * z, yz = y * z, wx = w * x, wy = w * y, wz = w * z;
    const r0 = this.r0 = 1 - 2 * (yy + zz), r1 = this.r1 = 2 * (xy - wz), r2 = this.r2 = 2 * (xz + wy);
    const r3 = this.r3 = 2 * (xy + wz), r4 = this.r4 = 1 - 2 * (xx + zz), r5 = this.r5 = 2 * (yz - wx);
    const r6 = this.r6 = 2 * (xz - wy), r7 = this.r7 = 2 * (yz + wx), r8 = this.r8 = 1 - 2 * (xx + yy);
    const a = this.iIx, b = this.iIy, c = this.iIz;
    this.i0 = r0 * r0 * a + r1 * r1 * b + r2 * r2 * c; this.i1 = r0 * r3 * a + r1 * r4 * b + r2 * r5 * c; this.i2 = r0 * r6 * a + r1 * r7 * b + r2 * r8 * c;
    this.i4 = r3 * r3 * a + r4 * r4 * b + r5 * r5 * c; this.i5 = r3 * r6 * a + r4 * r7 * b + r5 * r8 * c; this.i8 = r6 * r6 * a + r7 * r7 * b + r8 * r8 * c;
  }
  // world point of a local offset from the COM
  wpx(lx, ly, lz) { return this.x + this.r0 * lx + this.r1 * ly + this.r2 * lz; }
  wpy(lx, ly, lz) { return this.y + this.r3 * lx + this.r4 * ly + this.r5 * lz; }
  wpz(lx, ly, lz) { return this.z + this.r6 * lx + this.r7 * ly + this.r8 * lz; }
  // velocity of a world point
  pvx(px, py, pz) { return this.vx + this.wy * (pz - this.z) - this.wz * (py - this.y); }
  pvy(px, py, pz) { return this.vy + this.wz * (px - this.x) - this.wx * (pz - this.z); }
  pvz(px, py, pz) { return this.vz + this.wx * (py - this.y) - this.wy * (px - this.x); }
  // impulse (N s) at a world point
  applyImpulse(jx, jy, jz, px, py, pz) {
    const im = this.im; this.vx += jx * im; this.vy += jy * im; this.vz += jz * im;
    const rx = px - this.x, ry = py - this.y, rz = pz - this.z;
    const tx = ry * jz - rz * jy, ty = rz * jx - rx * jz, tz = rx * jy - ry * jx;
    this.wx += this.i0 * tx + this.i1 * ty + this.i2 * tz; this.wy += this.i1 * tx + this.i4 * ty + this.i5 * tz; this.wz += this.i2 * tx + this.i5 * ty + this.i8 * tz;
  }
  // force (N) at a world point, integrated over the next step
  addForce(fx, fy, fz, px, py, pz) {
    this.fx += fx; this.fy += fy; this.fz += fz;
    const rx = px - this.x, ry = py - this.y, rz = pz - this.z;
    this.tx += ry * fz - rz * fy; this.ty += rz * fx - rx * fz; this.tz += rx * fy - ry * fx;
  }
  addTorque(tx, ty, tz) { this.tx += tx; this.ty += ty; this.tz += tz; }
  // effective mass of a point along a direction (for impulse caps)
  effMass(px, py, pz, dx, dy, dz) {
    const rx = px - this.x, ry = py - this.y, rz = pz - this.z;
    const cx = ry * dz - rz * dy, cy = rz * dx - rx * dz, cz = rx * dy - ry * dx;
    const ix = this.i0 * cx + this.i1 * cy + this.i2 * cz, iy = this.i1 * cx + this.i4 * cy + this.i5 * cz, iz = this.i2 * cx + this.i5 * cy + this.i8 * cz;
    const k = this.im + cx * ix + cy * iy + cz * iz; return k > 1e-12 ? 1 / k : 0;
  }
  wake() { if (this.sleeping) { this.sleeping = false; this.sleepT = 0; if (this.onWake) this.onWake(); } this.sleepT = 0; }
  speed() { return Math.hypot(this.vx, this.vy, this.vz); }
}

// ---------------------------------------------------------------- contact storage
class Contact {
  constructor() {
    this.a = null; this.b = null; this.px = 0; this.py = 0; this.pz = 0; this.nx = 0; this.ny = 1; this.nz = 0; this.depth = 0; this.mu = 0.5; this.e = 0;
    this.rax = 0; this.ray = 0; this.raz = 0; this.rbx = 0; this.rby = 0; this.rbz = 0;
    this.t1x = 0; this.t1y = 0; this.t1z = 0; this.t2x = 0; this.t2y = 0; this.t2z = 0;
    this.kn = 0; this.kt1 = 0; this.kt2 = 0; this.bias = 0; this.jn = 0; this.jt1 = 0; this.jt2 = 0; this.kind = 0; this.other = null; this.jmax = Infinity; this.mp = 2.5;
  }
}
const K_WORLD = 1, K_BODY = 2, K_TERRAIN = 3, K_KERB = 4;
export const CONTACT_KIND = { WORLD: K_WORLD, BODY: K_BODY, TERRAIN: K_TERRAIN, KERB: K_KERB };

// ---------------------------------------------------------------- box-box (SAT with face clipping and edge-edge)
// Box layout (Float64Array 15): centre xyz, axis0 xyz, axis1 xyz, axis2 xyz, half extents xyz
const BA = new Float64Array(15), BB = new Float64Array(15);
const PA = new Float64Array(48), PB = new Float64Array(48), OUT = new Float64Array(64); // clip buffers / output (x,y,z,depth)
export function bodyBox(b, o) {
  o[0] = b.x + b.r0 * b.ox + b.r1 * b.oy + b.r2 * b.oz; o[1] = b.y + b.r3 * b.ox + b.r4 * b.oy + b.r5 * b.oz; o[2] = b.z + b.r6 * b.ox + b.r7 * b.oy + b.r8 * b.oz;
  o[3] = b.r0; o[4] = b.r3; o[5] = b.r6; o[6] = b.r1; o[7] = b.r4; o[8] = b.r7; o[9] = b.r2; o[10] = b.r5; o[11] = b.r8;
  o[12] = b.hx; o[13] = b.hy; o[14] = b.hz; return o;
}
function aabbBox(s, o) {
  o[0] = (s.x0 + s.x1) / 2; o[1] = (s.y0 + s.y1) / 2; o[2] = (s.z0 + s.z1) / 2;
  o[3] = 1; o[4] = 0; o[5] = 0; o[6] = 0; o[7] = 1; o[8] = 0; o[9] = 0; o[10] = 0; o[11] = 1;
  o[12] = (s.x1 - s.x0) / 2; o[13] = (s.y1 - s.y0) / 2; o[14] = (s.z1 - s.z0) / 2; return o;
}
// clip polygon (n points in src) against plane d.p <= off; returns count in dst
function clipPoly(src, n, dst, dx, dy, dz, off) {
  let m = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, ax = src[i * 3], ay = src[i * 3 + 1], az = src[i * 3 + 2], bx = src[j * 3], by = src[j * 3 + 1], bz = src[j * 3 + 2];
    const da = dx * ax + dy * ay + dz * az - off, db = dx * bx + dy * by + dz * bz - off;
    if (da <= 0) { dst[m * 3] = ax; dst[m * 3 + 1] = ay; dst[m * 3 + 2] = az; m++; }
    if ((da < 0) !== (db < 0) && Math.abs(da - db) > 1e-12) { const t = da / (da - db); dst[m * 3] = ax + (bx - ax) * t; dst[m * 3 + 1] = ay + (by - ay) * t; dst[m * 3 + 2] = az + (bz - az) * t; m++; }
    if (m >= 15) break;
  }
  return m;
}
const _n = { x: 0, y: 0, z: 0 };
// Writes contact points to OUT (x,y,z,depth), normal to _n (points from B toward A). Returns the count.
function boxBox(A, B, margin) {
  const tx = A[0] - B[0], ty = A[1] - B[1], tz = A[2] - B[2];
  let best = Infinity, bt = 0, bi = 0, bj = 0, bnx = 0, bny = 0, bnz = 0;
  const R = _R, AR = _AR, ta = _ta, tb = _tb;
  for (let i = 0; i < 3; i++) {
    const ax = A[3 + i * 3], ay = A[4 + i * 3], az = A[5 + i * 3];
    ta[i] = tx * ax + ty * ay + tz * az;
    for (let j = 0; j < 3; j++) { const r = ax * B[3 + j * 3] + ay * B[4 + j * 3] + az * B[5 + j * 3]; R[i * 3 + j] = r; AR[i * 3 + j] = Math.abs(r) + 1e-6; }
  }
  for (let j = 0; j < 3; j++) tb[j] = tx * B[3 + j * 3] + ty * B[4 + j * 3] + tz * B[5 + j * 3];
  const ea0 = A[12], ea1 = A[13], ea2 = A[14], eb0 = B[12], eb1 = B[13], eb2 = B[14];
  // faces of A
  for (let i = 0; i < 3; i++) {
    const ra = A[12 + i], rb = eb0 * AR[i * 3] + eb1 * AR[i * 3 + 1] + eb2 * AR[i * 3 + 2], s = ra + rb - Math.abs(ta[i]);
    if (s < -margin) return 0;
    if (s < best) { best = s; bt = 0; bi = i; const sg = ta[i] >= 0 ? 1 : -1; bnx = A[3 + i * 3] * sg; bny = A[4 + i * 3] * sg; bnz = A[5 + i * 3] * sg; }
  }
  // faces of B
  for (let j = 0; j < 3; j++) {
    const ra = ea0 * AR[j] + ea1 * AR[3 + j] + ea2 * AR[6 + j], rb = B[12 + j], s = ra + rb - Math.abs(tb[j]);
    if (s < -margin) return 0;
    if (s < best * 0.999 - 0.0005) { best = s; bt = 1; bj = j; const sg = tb[j] >= 0 ? 1 : -1; bnx = B[3 + j * 3] * sg; bny = B[4 + j * 3] * sg; bnz = B[5 + j * 3] * sg; }
  }
  // edge-edge
  const faceBest = best;
  for (let i = 0; i < 3; i++) {
    const i1 = (i + 1) % 3, i2 = (i + 2) % 3;
    for (let j = 0; j < 3; j++) {
      const j1 = (j + 1) % 3, j2 = (j + 2) % 3, rij = R[i * 3 + j], len = Math.sqrt(Math.max(0, 1 - rij * rij));
      if (len < 1e-3) continue;
      const ra = A[12 + i1] * AR[i2 * 3 + j] + A[12 + i2] * AR[i1 * 3 + j], rb = B[12 + j1] * AR[i * 3 + j2] + B[12 + j2] * AR[i * 3 + j1];
      const d = ta[i2] * R[i1 * 3 + j] - ta[i1] * R[i2 * 3 + j], s = (ra + rb - Math.abs(d)) / len;
      if (s < -margin) return 0;
      if (s < faceBest * 0.95 - 0.01 && s < best) {
        best = s; bt = 2; bi = i; bj = j;
        const ax = A[3 + i * 3], ay = A[4 + i * 3], az = A[5 + i * 3], cx = B[3 + j * 3], cy = B[4 + j * 3], cz = B[5 + j * 3];
        let nx = ay * cz - az * cy, ny = az * cx - ax * cz, nz = ax * cy - ay * cx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
        if (nx * tx + ny * ty + nz * tz < 0) { nx = -nx; ny = -ny; nz = -nz; }
        bnx = nx; bny = ny; bnz = nz;
      }
    }
  }
  _n.x = bnx; _n.y = bny; _n.z = bnz;
  if (bt === 2) { // closest points of the two supporting edges
    let pax = A[0], pay = A[1], paz = A[2], pbx = B[0], pby = B[1], pbz = B[2];
    for (let k = 0; k < 3; k++) {
      if (k !== bi) { const ax = A[3 + k * 3], ay = A[4 + k * 3], az = A[5 + k * 3], sg = (ax * bnx + ay * bny + az * bnz) > 0 ? -1 : 1, e = A[12 + k] * sg; pax += ax * e; pay += ay * e; paz += az * e; }
      if (k !== bj) { const bx = B[3 + k * 3], by = B[4 + k * 3], bz = B[5 + k * 3], sg = (bx * bnx + by * bny + bz * bnz) > 0 ? 1 : -1, e = B[12 + k] * sg; pbx += bx * e; pby += by * e; pbz += bz * e; }
    }
    const ux = A[3 + bi * 3], uy = A[4 + bi * 3], uz = A[5 + bi * 3], vx = B[3 + bj * 3], vy = B[4 + bj * 3], vz = B[5 + bj * 3];
    const wx = pax - pbx, wy = pay - pby, wz = paz - pbz, b = ux * vx + uy * vy + uz * vz, d = ux * wx + uy * wy + uz * wz, e = vx * wx + vy * wy + vz * wz, den = 1 - b * b;
    let s = den > 1e-9 ? (b * e - d) / den : 0, t = den > 1e-9 ? (e - b * d) / den : 0;
    s = Math.max(-A[12 + bi], Math.min(A[12 + bi], s)); t = Math.max(-B[12 + bj], Math.min(B[12 + bj], t));
    OUT[0] = (pax + ux * s + pbx + vx * t) / 2; OUT[1] = (pay + uy * s + pby + vy * t) / 2; OUT[2] = (paz + uz * s + pbz + vz * t) / 2; OUT[3] = best;
    return 1;
  }
  // face contact: reference box Ref with outward face normal m; incident box Inc
  let Ref, Inc, k, mx, my, mz;
  if (bt === 0) { Ref = A; Inc = B; k = bi; mx = -bnx; my = -bny; mz = -bnz; } else { Ref = B; Inc = A; k = bj; mx = bnx; my = bny; mz = bnz; }
  // incident face: the face of Inc whose outward normal is most against m
  let ik = 0, idot = 0;
  for (let q = 0; q < 3; q++) { const d = Inc[3 + q * 3] * mx + Inc[4 + q * 3] * my + Inc[5 + q * 3] * mz; if (Math.abs(d) > Math.abs(idot)) { idot = d; ik = q; } }
  const isg = idot > 0 ? -1 : 1, q1 = (ik + 1) % 3, q2 = (ik + 2) % 3;
  const fcx = Inc[0] + Inc[3 + ik * 3] * Inc[12 + ik] * isg, fcy = Inc[1] + Inc[4 + ik * 3] * Inc[12 + ik] * isg, fcz = Inc[2] + Inc[5 + ik * 3] * Inc[12 + ik] * isg;
  const ux = Inc[3 + q1 * 3] * Inc[12 + q1], uy = Inc[4 + q1 * 3] * Inc[12 + q1], uz = Inc[5 + q1 * 3] * Inc[12 + q1];
  const vx = Inc[3 + q2 * 3] * Inc[12 + q2], vy = Inc[4 + q2 * 3] * Inc[12 + q2], vz = Inc[5 + q2 * 3] * Inc[12 + q2];
  PA[0] = fcx + ux + vx; PA[1] = fcy + uy + vy; PA[2] = fcz + uz + vz;
  PA[3] = fcx - ux + vx; PA[4] = fcy - uy + vy; PA[5] = fcz - uz + vz;
  PA[6] = fcx - ux - vx; PA[7] = fcy - uy - vy; PA[8] = fcz - uz - vz;
  PA[9] = fcx + ux - vx; PA[10] = fcy + uy - vy; PA[11] = fcz + uz - vz;
  let n = 4, src = PA, dst = PB;
  for (let q = 0; q < 3; q++) {
    if (q === k) continue;
    const ax = Ref[3 + q * 3], ay = Ref[4 + q * 3], az = Ref[5 + q * 3], c = ax * Ref[0] + ay * Ref[1] + az * Ref[2], e = Ref[12 + q];
    n = clipPoly(src, n, dst, ax, ay, az, c + e); if (!n) return 0; let t = src; src = dst; dst = t;
    n = clipPoly(src, n, dst, -ax, -ay, -az, -c + e); if (!n) return 0; t = src; src = dst; dst = t;
  }
  const off = mx * Ref[0] + my * Ref[1] + mz * Ref[2] + Ref[12 + k];
  let cnt = 0;
  for (let i = 0; i < n; i++) {
    const px = src[i * 3], py = src[i * 3 + 1], pz = src[i * 3 + 2], d = off - (mx * px + my * py + mz * pz);
    if (d < -margin) continue;
    // contact point halfway between the two surfaces
    const o = cnt * 4; OUT[o] = px + mx * d * 0.5; OUT[o + 1] = py + my * d * 0.5; OUT[o + 2] = pz + mz * d * 0.5; OUT[o + 3] = d; cnt++;
    if (cnt >= 15) break;
  }
  if (cnt > 4) cnt = reduce4(cnt, Ref, k);
  return cnt;
}
const _R = new Float64Array(9), _AR = new Float64Array(9), _ta = new Float64Array(3), _tb = new Float64Array(3), _sel = new Float64Array(16);
// keep the extreme points along the reference face's two in-plane axes (a stable 4-point manifold)
function reduce4(cnt, Ref, k) {
  const q1 = (k + 1) % 3, q2 = (k + 2) % 3, ux = Ref[3 + q1 * 3], uy = Ref[4 + q1 * 3], uz = Ref[5 + q1 * 3], vx = Ref[3 + q2 * 3], vy = Ref[4 + q2 * 3], vz = Ref[5 + q2 * 3];
  const pick = [-1, -1, -1, -1], bestv = [-Infinity, -Infinity, -Infinity, -Infinity];
  for (let i = 0; i < cnt; i++) {
    const x = OUT[i * 4], y = OUT[i * 4 + 1], z = OUT[i * 4 + 2], a = x * ux + y * uy + z * uz, b = x * vx + y * vy + z * vz;
    const s = [a + b, a - b, -a + b, -a - b];
    for (let q = 0; q < 4; q++) if (s[q] > bestv[q]) { bestv[q] = s[q]; pick[q] = i; }
  }
  let m = 0;
  for (let q = 0; q < 4; q++) { const i = pick[q]; let dup = false; for (let r = 0; r < q; r++) if (pick[r] === i) dup = true; if (dup) continue; for (let c = 0; c < 4; c++) _sel[m * 4 + c] = OUT[i * 4 + c]; m++; }
  for (let i = 0; i < m * 4; i++) OUT[i] = _sel[i];
  return m;
}

// ---------------------------------------------------------------- the world
export class PhysWorld {
  constructor() {
    this.bodies = [];
    this.pool = []; this.nc = 0;
    this.stats = { ms: 0, steps: 0, contacts: 0, awake: 0, bodies: 0, frameMs: 0, nan: 0 };
    this.onContact = null; // (body, other, J, px,py,pz, nx,ny,nz, kind)
    this.terrain = groundHeight;
    this.preStep = null; this.postStep = null;
  }
  add(b) { if (!b.inWorld) { b.inWorld = true; this.bodies.push(b); } return b; }
  remove(b) { if (!b.inWorld) return; b.inWorld = false; const i = this.bodies.indexOf(b); if (i >= 0) this.bodies.splice(i, 1); }
  _c() { let c = this.pool[this.nc]; if (!c) { c = new Contact(); this.pool[this.nc] = c; } this.nc++; c.jn = 0; c.jt1 = 0; c.jt2 = 0; c.jmax = Infinity; c.other = null; return c; }
  // add a contact between a and b (b null = static world). n points from b toward a.
  contact(a, b, px, py, pz, nx, ny, nz, depth, mu, e, kind, other = null) {
    const c = this._c(); c.a = a; c.b = b; c.px = px; c.py = py; c.pz = pz; c.nx = nx; c.ny = ny; c.nz = nz; c.depth = depth; c.mu = mu; c.e = e; c.kind = kind; c.other = other;
    c.mp = b ? Math.max(a.maxPush, b.maxPush) : a.maxPush;
    return c;
  }

  step(h) {
    const B = this.bodies;
    this.nc = 0;
    // 1. frames, external forces -> velocities
    for (let i = 0; i < B.length; i++) {
      const b = B[i];
      b.px = b.x; b.py = b.y; b.pz = b.z; b.pqx = b.qx; b.pqy = b.qy; b.pqz = b.qz; b.pqw = b.qw;
      if (b.sleeping || b.im === 0) { b.fx = b.fy = b.fz = b.tx = b.ty = b.tz = 0; continue; }
      b.updateFrame();
    }
    if (this.preStep) this.preStep(h);
    for (let i = 0; i < B.length; i++) {
      const b = B[i]; if (b.sleeping || b.im === 0) continue;
      const im = b.im;
      b.vx += b.fx * im * h; b.vy += (b.fy * im - GRAV * b.gScale) * h; b.vz += b.fz * im * h;
      const tx = b.tx, ty = b.ty, tz = b.tz;
      b.wx += (b.i0 * tx + b.i1 * ty + b.i2 * tz) * h; b.wy += (b.i1 * tx + b.i4 * ty + b.i5 * tz) * h; b.wz += (b.i2 * tx + b.i5 * ty + b.i8 * tz) * h;
      const ld = Math.exp(-b.linDamp * h), ad = Math.exp(-b.angDamp * h);
      b.vx *= ld; b.vy *= ld; b.vz *= ld; b.wx *= ad; b.wy *= ad; b.wz *= ad;
      b.fx = b.fy = b.fz = b.tx = b.ty = b.tz = 0;
    }
    // 2. contacts
    this._detect(h);
    // 3. solve
    this._prepare(h);
    for (let it = 0; it < ITERS; it++) this._solve();
    // 4. integrate positions
    let awake = 0;
    for (let i = 0; i < B.length; i++) {
      const b = B[i]; if (b.sleeping || b.im === 0) continue; awake++;
      // guard against a solver blow-up: clamp absurd speeds, catch NaN
      const sp2 = b.vx * b.vx + b.vy * b.vy + b.vz * b.vz;
      if (!(sp2 < 160 * 160)) { if (sp2 !== sp2) { this.stats.nan++; b.vx = b.vy = b.vz = 0; b.wx = b.wy = b.wz = 0; } else { const k = 160 / Math.sqrt(sp2); b.vx *= k; b.vy *= k; b.vz *= k; } }
      const w2 = b.wx * b.wx + b.wy * b.wy + b.wz * b.wz; if (!(w2 < 30 * 30)) { if (w2 !== w2) { this.stats.nan++; b.wx = b.wy = b.wz = 0; } else { const k = 30 / Math.sqrt(w2); b.wx *= k; b.wy *= k; b.wz *= k; } }
      b.x += b.vx * h; b.y += b.vy * h; b.z += b.vz * h;
      const wx = b.wx, wy = b.wy, wz = b.wz, qx = b.qx, qy = b.qy, qz = b.qz, qw = b.qw, hh = h * 0.5;
      let nx = qx + hh * (wx * qw + wy * qz - wz * qy), ny = qy + hh * (wy * qw + wz * qx - wx * qz), nz = qz + hh * (wz * qw + wx * qy - wy * qx), nw = qw + hh * (-wx * qx - wy * qy - wz * qz);
      const l = Math.sqrt(nx * nx + ny * ny + nz * nz + nw * nw); if (!(l > 1e-9)) { this.stats.nan++; nx = 0; ny = 0; nz = 0; nw = 1; } else { nx /= l; ny /= l; nz /= l; nw /= l; }
      b.qx = nx; b.qy = ny; b.qz = nz; b.qw = nw;
      if (!(b.x === b.x && b.y === b.y && b.z === b.z)) { this.stats.nan++; b.x = b.px; b.y = b.py; b.z = b.pz; b.vx = b.vy = b.vz = 0; }
      b.updateFrame();
      // sleeping
      if (b.canSleep && sp2 < 0.02 && w2 < 0.02) { b.sleepT += h; if (b.sleepT > 0.9) { b.sleeping = true; b.vx = b.vy = b.vz = b.wx = b.wy = b.wz = 0; if (b.onSleep) b.onSleep(); } } else b.sleepT = 0;
    }
    if (this.postStep) this.postStep(h);
    this.stats.contacts = this.nc; this.stats.awake = awake; this.stats.bodies = B.length; this.stats.steps++;
  }

  _detect(h) {
    const B = this.bodies, col = G.col;
    for (let i = 0; i < B.length; i++) {
      const a = B[i]; if (a.sleeping || a.im === 0) continue;
      const sp = Math.sqrt(a.vx * a.vx + a.vy * a.vy + a.vz * a.vz) + a.bound * Math.sqrt(a.wx * a.wx + a.wy * a.wy + a.wz * a.wz) * 0.5;
      const margin = sp * h + 0.02;
      // ---- terrain
      if (a.terrain && !a.skipTerrain) this._terrain(a, h, margin);
      // ---- static boxes (cached query around the body)
      if (a.statics && col) {
        const R = a.bound + 3;
        if (Math.abs(a.x - a.cacheX) > 2.5 || Math.abs(a.z - a.cacheZ) > 2.5 || Math.abs(a.y - a.cacheY) > 4) {
          a.cacheX = a.x; a.cacheZ = a.z; a.cacheY = a.y; const out = col.query(a.x - R, a.z - R, a.x + R, a.z + R); a.cache.length = 0; for (let k = 0; k < out.length; k++) a.cache.push(out[k]);
        }
        const cache = a.cache;
        if (cache.length) {
          // world AABB of the body box
          const bx = a.x + a.r0 * a.ox + a.r1 * a.oy + a.r2 * a.oz, by = a.y + a.r3 * a.ox + a.r4 * a.oy + a.r5 * a.oz, bz = a.z + a.r6 * a.ox + a.r7 * a.oy + a.r8 * a.oz;
          const ex = Math.abs(a.r0) * a.hx + Math.abs(a.r1) * a.hy + Math.abs(a.r2) * a.hz + margin, ey = Math.abs(a.r3) * a.hx + Math.abs(a.r4) * a.hy + Math.abs(a.r5) * a.hz + margin, ez = Math.abs(a.r6) * a.hx + Math.abs(a.r7) * a.hy + Math.abs(a.r8) * a.hz + margin;
          let built = false;
          for (let k = 0; k < cache.length; k++) {
            const s = cache[k]; if (s.dead) continue;
            if (bx + ex < s.x0 || bx - ex > s.x1 || bz + ez < s.z0 || bz - ez > s.z1 || by + ey < s.y0 || by - ey > s.y1) continue;
            if (!built) { bodyBox(a, BA); built = true; }
            aabbBox(s, BB);
            const n = boxBox(BA, BB, margin);
            for (let q = 0; q < n; q++) { const c = this.contact(a, null, OUT[q * 4], OUT[q * 4 + 1], OUT[q * 4 + 2], _n.x, _n.y, _n.z, OUT[q * 4 + 3], a.muW ?? a.mu * 0.8, a.eW ?? a.e, K_WORLD, s); void c; }
          }
        }
      }
      // ---- other bodies: awake pairs once, and every sleeping / immovable body (they do not run this loop themselves)
      for (let j = 0; j < B.length; j++) { if (j === i) continue; const b = B[j]; if (j > i ? true : (b.sleeping || b.im === 0)) this._pair(a, b, h); }
    }
  }
  // body against one extra immovable box ({x0,z0,x1,z1,y0,y1}, e.g. a lamp post or a tree trunk); returns the contact count
  staticBox(a, s, margin, mu, e, other) {
    bodyBox(a, BA); aabbBox(s, BB);
    const n = boxBox(BA, BB, margin);
    for (let q = 0; q < n; q++) this.contact(a, null, OUT[q * 4], OUT[q * 4 + 1], OUT[q * 4 + 2], _n.x, _n.y, _n.z, OUT[q * 4 + 3], mu, e, K_WORLD, other);
    return n;
  }
  _pair(a, b, h) {
    if ((b.sleeping || b.im === 0) && (a.sleeping || a.im === 0)) return;
    if (a.noCollide && a.noCollide(b) || b.noCollide && b.noCollide(a)) return;
    const dx = a.x - b.x, dy = a.y - b.y, dz = a.z - b.z, rvx = a.vx - b.vx, rvy = a.vy - b.vy, rvz = a.vz - b.vz;
    const margin = Math.sqrt(rvx * rvx + rvy * rvy + rvz * rvz) * h + 0.02, rr = a.bound + b.bound + margin;
    if (dx * dx + dy * dy + dz * dz > rr * rr) return;
    bodyBox(a, BA); bodyBox(b, BB);
    const n = boxBox(BA, BB, margin);
    if (!n) return;
    const mu = Math.sqrt(a.mu * b.mu), e = Math.max(a.e, b.e);
    if (a.kind === 'veh' && b.kind === 'veh' && n > 1) {
      // car against car: one contact at the depth-weighted centre of the patch. Two flat rigid panels would otherwise
      // lock together face to face; real bodywork crumples, so a hit off the centre of mass spins the car it lands on.
      let sx = 0, sy = 0, sz = 0, sw = 0, dm = -Infinity;
      for (let q = 0; q < n; q++) { const d = OUT[q * 4 + 3], w = Math.max(0.02, d + 0.05); sx += OUT[q * 4] * w; sy += OUT[q * 4 + 1] * w; sz += OUT[q * 4 + 2] * w; sw += w; if (d > dm) dm = d; }
      // at bumper height rather than half way up the doors (a side hit shoves a car more than it rolls it)
      const cy = Math.min(sy / sw, Math.min(a.y, b.y) + 0.12);
      this.contact(a, b, sx / sw, cy, sz / sw, _n.x, _n.y, _n.z, dm, mu, e, K_BODY, b);
      return;
    }
    for (let q = 0; q < n; q++) this.contact(a, b, OUT[q * 4], OUT[q * 4 + 1], OUT[q * 4 + 2], _n.x, _n.y, _n.z, OUT[q * 4 + 3], mu, e, K_BODY, b);
  }
  // box corners (and edge midpoints) against the terrain; steps taller than a kerb act as walls
  _terrain(a, h, margin) {
    const T = this.terrain, n = a.terrain === 2 ? 20 : 8;
    // quick reject: lowest point of the box well above the ground under the body
    const cy = a.y + a.r3 * a.ox + a.r4 * a.oy + a.r5 * a.oz, ey = Math.abs(a.r3) * a.hx + Math.abs(a.r4) * a.hy + Math.abs(a.r5) * a.hz;
    const g0 = T(a.x, a.z); if (cy - ey > g0 + 3.2) return;
    for (let k = 0; k < n; k++) {
      let lx, ly, lz;
      if (k < 8) { lx = k & 1 ? a.hx : -a.hx; ly = k & 2 ? a.hy : -a.hy; lz = k & 4 ? a.hz : -a.hz; }
      else { const e = k - 8, ax = e >> 2, s1 = e & 1 ? 1 : -1, s2 = e & 2 ? 1 : -1; if (ax === 0) { lx = 0; ly = a.hy * s1; lz = a.hz * s2; } else if (ax === 1) { lx = a.hx * s1; ly = 0; lz = a.hz * s2; } else { lx = a.hx * s1; ly = a.hy * s2; lz = 0; } }
      lx += a.ox; ly += a.oy; lz += a.oz;
      const px = a.x + a.r0 * lx + a.r1 * ly + a.r2 * lz, py = a.y + a.r3 * lx + a.r4 * ly + a.r5 * lz, pz = a.z + a.r6 * lx + a.r7 * ly + a.r8 * lz;
      const gh = T(px, pz), vy = a.vy + a.wz * (px - a.x) - a.wx * (pz - a.z);
      const m = Math.max(0.01, -vy * h + 0.01);
      if (py > gh + m) continue;
      const depth = gh - py;
      if (depth > 0.32) { // a wall: ramp side, platform edge, quay
        const sx = stepNormal(T, px, pz, py + 0.05);
        if (sx) { this.contact(a, null, px, py, pz, _sn.x, 0, _sn.z, 0.02, a.mu * 0.7, a.e, K_TERRAIN, null); continue; }
      }
      this.contact(a, null, px, py, pz, 0, 1, 0, Math.min(depth, 0.25), a.mu, a.e * 0.5, K_TERRAIN, null);
    }
  }
  _prepare(h) {
    const C = this.pool, n = this.nc;
    for (let i = 0; i < n; i++) {
      const c = C[i], a = c.a, b = c.b;
      if (b && b.sleeping) b.wake(); if (a.sleeping) a.wake();
      c.rax = c.px - a.x; c.ray = c.py - a.y; c.raz = c.pz - a.z;
      const nx = c.nx, ny = c.ny, nz = c.nz;
      // tangents
      if (Math.abs(nx) < 0.57) { c.t1x = 0; c.t1y = nz; c.t1z = -ny; } else { c.t1x = -nz; c.t1y = 0; c.t1z = nx; }
      let l = Math.hypot(c.t1x, c.t1y, c.t1z); c.t1x /= l; c.t1y /= l; c.t1z /= l;
      c.t2x = ny * c.t1z - nz * c.t1y; c.t2y = nz * c.t1x - nx * c.t1z; c.t2z = nx * c.t1y - ny * c.t1x;
      let kn = kTerm(a, c.rax, c.ray, c.raz, nx, ny, nz), k1 = kTerm(a, c.rax, c.ray, c.raz, c.t1x, c.t1y, c.t1z), k2 = kTerm(a, c.rax, c.ray, c.raz, c.t2x, c.t2y, c.t2z);
      let vn = rel(c, a, b, nx, ny, nz);
      if (b) { c.rbx = c.px - b.x; c.rby = c.py - b.y; c.rbz = c.pz - b.z; kn += kTerm(b, c.rbx, c.rby, c.rbz, nx, ny, nz); k1 += kTerm(b, c.rbx, c.rby, c.rbz, c.t1x, c.t1y, c.t1z); k2 += kTerm(b, c.rbx, c.rby, c.rbz, c.t2x, c.t2y, c.t2z); }
      c.kn = kn > 1e-12 ? 1 / kn : 0; c.kt1 = k1 > 1e-12 ? 1 / k1 : 0; c.kt2 = k2 > 1e-12 ? 1 / k2 : 0;
      const d = c.depth;
      if (d < 0) c.bias = d / h; // speculative: may close the gap, no more
      else { const push = Math.min(c.mp, BETA * Math.max(0, d - SLOP) / h); c.bias = vn < -1.2 ? Math.max(-c.e * vn, push) : push; }
      void l;
    }
  }
  _solve() {
    const C = this.pool, n = this.nc;
    for (let i = 0; i < n; i++) {
      const c = C[i], a = c.a, b = c.b;
      // normal
      const vn = rel(c, a, b, c.nx, c.ny, c.nz);
      let dj = c.kn * (c.bias - vn), j0 = c.jn, j1 = Math.min(c.jmax, Math.max(0, j0 + dj)); dj = j1 - j0; c.jn = j1;
      if (dj !== 0) push(c, a, b, c.nx * dj, c.ny * dj, c.nz * dj);
      // friction (circle)
      const lim = c.mu * c.jn;
      const v1 = rel(c, a, b, c.t1x, c.t1y, c.t1z), v2 = rel(c, a, b, c.t2x, c.t2y, c.t2z);
      let n1 = c.jt1 - c.kt1 * v1, n2 = c.jt2 - c.kt2 * v2; const m = Math.hypot(n1, n2);
      if (m > lim) { const k = lim / m; n1 *= k; n2 *= k; }
      const d1 = n1 - c.jt1, d2 = n2 - c.jt2; c.jt1 = n1; c.jt2 = n2;
      if (d1 !== 0 || d2 !== 0) push(c, a, b, c.t1x * d1 + c.t2x * d2, c.t1y * d1 + c.t2y * d2, c.t1z * d1 + c.t2z * d2);
    }
  }
  // after solving: report impulses per contact (damage, sound, wake-ups)
  report() {
    const C = this.pool, n = this.nc, f = this.onContact; if (!f) return;
    for (let i = 0; i < n; i++) { const c = C[i]; if (c.jn > 0) f(c); }
  }
}
function kTerm(b, rx, ry, rz, nx, ny, nz) {
  const cx = ry * nz - rz * ny, cy = rz * nx - rx * nz, cz = rx * ny - ry * nx;
  const ix = b.i0 * cx + b.i1 * cy + b.i2 * cz, iy = b.i1 * cx + b.i4 * cy + b.i5 * cz, iz = b.i2 * cx + b.i5 * cy + b.i8 * cz;
  return b.im + cx * ix + cy * iy + cz * iz;
}
// relative velocity of a over b at the contact, along (dx,dy,dz)
function rel(c, a, b, dx, dy, dz) {
  let vx = a.vx + a.wy * c.raz - a.wz * c.ray, vy = a.vy + a.wz * c.rax - a.wx * c.raz, vz = a.vz + a.wx * c.ray - a.wy * c.rax;
  if (b) { vx -= b.vx + b.wy * c.rbz - b.wz * c.rby; vy -= b.vy + b.wz * c.rbx - b.wx * c.rbz; vz -= b.vz + b.wx * c.rby - b.wy * c.rbx; }
  return vx * dx + vy * dy + vz * dz;
}
function push(c, a, b, jx, jy, jz) {
  let rx = c.rax, ry = c.ray, rz = c.raz, tx = ry * jz - rz * jy, ty = rz * jx - rx * jz, tz = rx * jy - ry * jx;
  a.vx += jx * a.im; a.vy += jy * a.im; a.vz += jz * a.im;
  a.wx += a.i0 * tx + a.i1 * ty + a.i2 * tz; a.wy += a.i1 * tx + a.i4 * ty + a.i5 * tz; a.wz += a.i2 * tx + a.i5 * ty + a.i8 * tz;
  if (b && b.im !== 0) {
    rx = c.rbx; ry = c.rby; rz = c.rbz; tx = ry * jz - rz * jy; ty = rz * jx - rx * jz; tz = rx * jy - ry * jx;
    b.vx -= jx * b.im; b.vy -= jy * b.im; b.vz -= jz * b.im;
    b.wx -= b.i0 * tx + b.i1 * ty + b.i2 * tz; b.wy -= b.i1 * tx + b.i4 * ty + b.i5 * tz; b.wz -= b.i2 * tx + b.i5 * ty + b.i8 * tz;
  }
}
// horizontal direction away from a step in the terrain at (x,z) for a point at height y (writes _sn, returns false if none)
const _sn = { x: 0, z: 0 };
export function stepNormal(T, x, z, y, d = 0.45) {
  let sx = 0, sz = 0;
  if (T(x + d, z) < y) sx += 1; if (T(x - d, z) < y) sx -= 1; if (T(x, z + d) < y) sz += 1; if (T(x, z - d) < y) sz -= 1;
  if (!sx && !sz) { const e = d * 2.2; if (T(x + e, z) < y) sx += 1; if (T(x - e, z) < y) sx -= 1; if (T(x, z + e) < y) sz += 1; if (T(x, z - e) < y) sz -= 1; }
  if (!sx && !sz) return false;
  const l = Math.hypot(sx, sz); _sn.x = sx / l; _sn.z = sz / l; return true;
}
export { _sn };
