// Hero heads, part 1: the sculpt. A head is a signed-distance "clay" model (skull, brow, sockets, cheekbones, nose,
// lips, jaw, neck) built from a few dozen smoothly blended ellipsoids, capsules and cutting planes, every one of them
// driven by the character's parameters. Units are metres; origin is midway between the eye centres, +x is the
// character's left, +y up, +z the way the face looks.

// ---- primitives. Each is { f(x, y, z) -> distance, b: [cx, cy, cz, r] bounding sphere, s: mirrored in x }
function rotM(yaw = 0, pitch = 0, roll = 0) {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll);
  return [cy * cr + sy * sp * sr, -cy * sr + sy * sp * cr, sy * cp, cp * sr, cp * cr, -sp, -sy * cr + cy * sp * sr, sy * sr + cy * sp * cr, cy * cp];
}
export function ell(cx, cy, cz, rx, ry, rz, o = {}) {
  const m = o.yaw || o.pitch || o.roll ? rotM(o.yaw, o.pitch, o.roll) : null, s = !!o.sym;
  const f = (x, y, z) => {
    if (s && x < 0) x = -x;
    let px = x - cx, py = y - cy, pz = z - cz;
    if (m) { const a = m[0] * px + m[3] * py + m[6] * pz, b = m[1] * px + m[4] * py + m[7] * pz, c = m[2] * px + m[5] * py + m[8] * pz; px = a; py = b; pz = c; }
    const X = px / rx, Y = py / ry, Z = pz / rz, k0 = Math.sqrt(X * X + Y * Y + Z * Z);
    const X1 = X / rx, Y1 = Y / ry, Z1 = Z / rz, k1 = Math.sqrt(X1 * X1 + Y1 * Y1 + Z1 * Z1);
    return k1 > 1e-9 ? k0 * (k0 - 1) / k1 : -Math.min(rx, ry, rz);
  };
  return { f, b: [cx, cy, cz, Math.max(rx, ry, rz)], s };
}
export function sph(cx, cy, cz, r, o = {}) {
  const s = !!o.sym;
  return { f: (x, y, z) => { if (s && x < 0) x = -x; const dx = x - cx, dy = y - cy, dz = z - cz; return Math.sqrt(dx * dx + dy * dy + dz * dz) - r; }, b: [cx, cy, cz, r], s };
}
// capsule / round cone from a (radius r1) to b (radius r2)
export function cap(ax, ay, az, bx, by, bz, r1, r2 = r1, o = {}) {
  const s = !!o.sym, ux = bx - ax, uy = by - ay, uz = bz - az, l2 = ux * ux + uy * uy + uz * uz || 1e-9;
  const f = (x, y, z) => {
    if (s && x < 0) x = -x;
    const px = x - ax, py = y - ay, pz = z - az; let t = (px * ux + py * uy + pz * uz) / l2; t = t < 0 ? 0 : t > 1 ? 1 : t;
    const dx = px - ux * t, dy = py - uy * t, dz = pz - uz * t; return Math.sqrt(dx * dx + dy * dy + dz * dz) - (r1 + (r2 - r1) * t);
  };
  return { f, b: [(ax + bx) / 2, (ay + by) / 2, (az + bz) / 2, Math.sqrt(l2) / 2 + Math.max(r1, r2)], s };
}
export function plane(nx, ny, nz, px, py, pz, o = {}) {
  const l = Math.sqrt(nx * nx + ny * ny + nz * nz); nx /= l; ny /= l; nz /= l; const d = nx * px + ny * py + nz * pz, s = !!o.sym;
  return { f: (x, y, z) => { if (s && x < 0) x = -x; return nx * x + ny * y + nz * z - d; }, b: [0, 0, 0, 1e6], s };
}
function smin(a, b, k) { if (k <= 0) return a < b ? a : b; const h = Math.max(k - Math.abs(a - b), 0) / k; return (a < b ? a : b) - h * h * k * 0.25; }
function smax(a, b, k) { return -smin(-a, -b, k); }

// A model: a list of ops (0 union, 1 subtract, 2 intersect) with blend radii. A Clay is itself usable as a primitive.
export class Clay {
  constructor() { this.ops = []; this.b = [0, 0, 0, 1e6]; this.s = false; this.f = (x, y, z) => this.d(x, y, z); }
  add(p, k = 0) { this.ops.push({ op: 0, p, k }); return this; }
  sub(p, k = 0) { this.ops.push({ op: 1, p, k }); return this; }
  int(p, k = 0) { this.ops.push({ op: 2, p, k }); return this; }
  bound(cx, cy, cz, r) { this.b = [cx, cy, cz, r]; return this; }
  d(x, y, z) {
    const ops = this.ops; let d = 1e9;
    for (let i = 0; i < ops.length; i++) {
      const o = ops[i], p = o.p, b = p.b;
      if (o.op === 2) { d = smax(d, p.f(x, y, z), o.k); continue; }
      // cheap skip: the primitive's bounding sphere is too far away to change the result
      const bx = (p.s && x < 0 ? -x : x) - b[0], by = y - b[1], bz = z - b[2], lb = Math.sqrt(bx * bx + by * by + bz * bz) - b[3] * 1.3;
      if (o.op === 0) { if (lb > d + o.k) continue; d = smin(d, p.f(x, y, z), o.k); }
      else { if (lb > -d + o.k) continue; d = smax(d, -p.f(x, y, z), o.k); }
    }
    return d;
  }
  grad(x, y, z, out, e = 0.00035) {
    const dx = this.d(x + e, y, z) - this.d(x - e, y, z), dy = this.d(x, y + e, z) - this.d(x, y - e, z), dz = this.d(x, y, z + e) - this.d(x, y, z - e);
    const l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1; out[0] = dx / l; out[1] = dy / l; out[2] = dz / l; return out;
  }
  // outermost surface point along a ray from (ox,oy,oz) in unit direction (dx,dy,dz): march inward from tMax.
  // hint: a neighbouring ray's answer; the march then starts 2 cm outside it (falling back to tMax if that is inside)
  hit(ox, oy, oz, dx, dy, dz, tMax = 0.3, hint = 0) {
    let t = tMax;
    if (hint > 0) { const t0 = hint + 0.02; if (t0 < tMax && this.d(ox + dx * t0, oy + dy * t0, oz + dz * t0) > 0.002) t = t0; }
    let prev = t;
    for (let it = 0; it < 140; it++) {
      const d = this.d(ox + dx * t, oy + dy * t, oz + dz * t);
      if (d < 0.00002) {
        let a = t, b = prev;
        for (let k = 0; k < 9; k++) { const m = (a + b) / 2; if (this.d(ox + dx * m, oy + dy * m, oz + dz * m) < 0) a = m; else b = m; }
        return (a + b) / 2;
      }
      prev = t;
      t -= Math.max(d * 0.85, 0.0003);
      if (t <= 0.001) return 0.001;
    }
    return t;
  }
}

// ---------------------------------------------------------------------------------------------------------------
// The anatomy. P is a parameter set (heroparams.js). Landmark positions follow adult anthropometric averages.
export function sculpt(P) {
  const C = new Clay();
  const m = P.male, fem = 1 - m, age = P.age, ag = Math.max(0, Math.min(1, (age - 25) / 45)), wt = P.weight;
  const fl = P.faceLen, hw = P.headW, jw = P.jawW, nw = P.noseW, nl = P.noseLen;
  const ex = P.ipd / 2, re = 0.0121, lidT = 0.0016 + 0.0003 * m, eyeZ = -P.eyeDepth, eyeY = P.eyeY;
  const tipY = -0.0395 * nl, tipZ = 0.0398 + P.noseProj, snY = tipY - 0.0125 * nl, snZ = 0.0215 + P.noseProj * 0.3;
  const mouthY = -0.0715 * fl, mouthZ = 0.0195 + P.lipProj, mw = P.mouthW;
  const chinY = -0.106 * fl, chinZ = 0.0185 + 0.003 * m + P.chinProj, mentY = chinY - 0.0135 * P.chinH;
  const L = {
    eye: [ex, eyeY, eyeZ], re, lidT, noseTip: [0, tipY, tipZ], sub: [0, snY, snZ],
    mouthY, mouthZ, mouthW: mw, chin: [0, chinY, chinZ], ment: [0, mentY, chinZ - 0.012],
    ear: [0.0715 * hw, -0.012, -0.079], centre: [0, 0.012, -0.072], gonion: [0.052 * jw, -0.087 * fl, -0.064], neckBot: -0.178,
  };
  // ---- cranium and forehead
  C.add(ell(0, 0.025, -0.082, 0.0742 * hw, 0.0972 * P.headH, 0.0985 * P.headL), 0);
  C.add(ell(0, 0.034 + 0.004 * fem, -0.041, 0.0625 * hw, 0.068 * P.headH, 0.051 - 0.004 * P.foreSlope), 0.024);
  C.add(ell(0, 0.022, -0.118, 0.069 * hw, 0.078, 0.06), 0.03);
  C.sub(ell(0.072 * hw, 0.022, -0.018, 0.009, 0.018, 0.022, { sym: true }), 0.016 + 0.006 * (ag - wt * 0.5));
  // ---- brow ridge (stronger on men)
  const br = P.brow;
  C.add(cap(0.0, 0.0128 + 0.0015 * fem + eyeY, 0.0102 + 0.003 * br - 0.0015 * fem, 0.041, 0.0158 + 0.001 * fem + eyeY, -0.0005 + 0.002 * br, 0.0086 + 0.0012 * br * m, 0.0072, { sym: true }), 0.009);
  // ---- maxilla and cheeks
  C.add(ell(0, -0.04 * fl, -0.025, 0.0565 * hw, 0.043 * fl, 0.0415), 0.02);
  const ck = P.cheek;
  C.add(ell(0.0455 * hw, -0.0175 + eyeY * 0.5, -0.0115 + 0.003 * ck, 0.019, 0.0125, 0.0165, { sym: true, roll: 0.3 }), 0.016 - 0.004 * ck);
  C.add(cap(0.054 * hw, -0.015, -0.022, 0.0695 * hw, -0.016, -0.058, 0.0085 + 0.0015 * ck, 0.0088, { sym: true }), 0.016);
  C.add(ell(0.034 * hw, -0.046 * fl - 0.005 * ag, -0.0125 + 0.004 * wt, 0.022 + 0.006 * wt, 0.022 + 0.003 * wt, 0.02 + 0.004 * wt, { sym: true }), 0.018);
  // masseter and the side of the skull below the temple, so the cheek runs smoothly back to the ear
  C.add(ell(0.048 * jw, -0.052 * fl, -0.05, 0.0135 + 0.004 * wt, 0.034, 0.024, { sym: true, roll: 0.15 }), 0.02);
  C.add(ell(0.056 * hw, -0.012, -0.072, 0.016, 0.03, 0.03, { sym: true }), 0.02);
  // the muzzle (teeth and lip mass)
  C.add(ell(0, -0.0645 * fl, -0.0075 + P.lipProj * 0.6, 0.0302 * mw / 0.05, 0.03 * fl, 0.0265), 0.012);
  // ---- mandible: a rounded mass cut by the jaw-line planes so the lower border is crisp, not lumpy
  const J = new Clay();
  J.add(ell(0, -0.074 * fl, -0.035, 0.0565 * jw, 0.06 * fl, 0.05), 0);
  const g = L.gonion, cb = [0.017 * P.chinW, mentY + 0.002, chinZ - 0.012];
  {
    const d1 = [g[0] - cb[0], g[1] - cb[1], g[2] - cb[2]], d2 = [-1, -0.32, 0.05];
    const n = [d1[1] * d2[2] - d1[2] * d2[1], d1[2] * d2[0] - d1[0] * d2[2], d1[0] * d2[1] - d1[1] * d2[0]];
    if (n[1] > 0) { n[0] = -n[0]; n[1] = -n[1]; n[2] = -n[2]; }
    J.int(plane(n[0], n[1], n[2], cb[0], cb[1], cb[2], { sym: true }), 0.009);
  }
  J.int(plane(0, -1, -0.25, 0, mentY, chinZ - 0.01), 0.011);
  J.bound(0, -0.08, -0.03, 0.09);
  C.add(J, 0.014);
  C.add(ell(0, chinY + 0.001, chinZ - 0.0125, 0.0185 * P.chinW, 0.0125 * P.chinH, 0.0115), 0.016); // a broad chin pad, blended in (a small one read as a ball)
  C.add(cap(0.047 * jw, -0.08 * fl, -0.066, 0.058 * hw, -0.036, -0.072, 0.0095, 0.0095, { sym: true }), 0.014);
  C.add(ell(0, -0.064 * fl, -0.052, 0.047 * jw, 0.04 * fl, 0.046), 0.02);
  // jowls and a soft under-chin with weight and age. The masses grow from inside the jaw as jo rises (a full-size
  // ellipsoid with a tiny blend radius made hard lumps on the jaw line at small jo).
  const jo = Math.min(1, Math.max(0, wt + ag * 0.6 - 0.5));
  if (jo > 0.04) { const k = Math.sqrt(jo); C.add(ell(0.033 * jw, -0.093 * fl, -0.019 - 0.004 * (1 - k), 0.012 + 0.008 * k, 0.009 + 0.006 * k, 0.012 + 0.006 * k, { sym: true }), 0.012 + 0.01 * k); C.add(ell(0, mentY + 0.001, -0.026, 0.02 + 0.01 * k, 0.008 + 0.006 * k, 0.018 + 0.01 * k), 0.014 + 0.012 * k); }
  // ---- eye sockets, then the lids draping over the globes
  C.sub(ell(ex + 0.001, 0.0022 + eyeY, eyeZ + 0.0038, 0.0176, 0.0138 + 0.001 * ag, 0.0112, { sym: true, roll: -0.1 }), 0.014);
  // the medial canthus: a soft hollow between the bridge and the lids, not a pocket
  C.add(ell(ex - 0.0155, eyeY + 0.0025, eyeZ + 0.0062, 0.0055, 0.0075, 0.006, { sym: true }), 0.007);
  // infraorbital fill: the lower lid runs smoothly into the cheek instead of sitting on a bag
  C.add(ell(ex + 0.002, eyeY - 0.0135, eyeZ + 0.0062, 0.0155, 0.0052, 0.0072, { sym: true, roll: -0.12 }), 0.006);
  C.add(sph(ex, eyeY, eyeZ, re + lidT, { sym: true }), 0.0046 + 0.001 * P.hooded);
  if (P.hooded > 0.05) C.add(ell(ex + 0.003, eyeY + 0.0105, eyeZ + 0.0068, 0.014, 0.0042, 0.006, { sym: true }), 0.004 * P.hooded);
  if (ag > 0.1) C.add(ell(ex + 0.001, eyeY - 0.0118, eyeZ + 0.0085, 0.0115, 0.0032, 0.0036, { sym: true, roll: -0.15 }), 0.0045 * ag);
  // ---- nose: a bridge cone blended wide into the cheeks, the tip, the wings, the columella and nostrils
  const nb = P.noseBridge;
  C.add(cap(0, eyeY + 0.003, 0.0105 + nb, 0, tipY + 0.0088, tipZ - 0.0125, 0.0054 * nw, 0.0072 * nw + 0.0008 * P.noseTipW), 0.01);
  if (P.noseHook) C.add(ell(0, eyeY - 0.017 * nl, 0.022 + nb, 0.0042, 0.0062, 0.004), 0.004 * P.noseHook);
  const tr = 0.0098 + 0.0016 * P.noseTipW;
  C.add(sph(0, tipY, tipZ - tr, tr), 0.0055);
  C.add(ell(0.0132 * nw, tipY - 0.0068, tipZ - 0.0215, 0.0074 * P.nostril, 0.0068, 0.0085, { sym: true }), 0.005);
  C.add(ell(0, tipY - 0.0078, tipZ - 0.0128, 0.0052, 0.0044, 0.0098), 0.004);
  C.sub(ell(0.0066 * nw, tipY - 0.0118, tipZ - 0.0148, 0.003 * P.nostril, 0.0022, 0.005, { sym: true, yaw: 0.3 }), 0.0014);
  C.sub(cap(0.0198 * nw, tipY - 0.002, tipZ - 0.0265, 0.018 * nw, tipY - 0.0115, tipZ - 0.023, 0.0005, 0.0005, { sym: true }), 0.0028);
  // ---- philtrum and lips
  const ul = P.lipU, ll = P.lipL;
  C.add(cap(0.0044, snY - 0.001, snZ - 0.0004, 0.005, mouthY + 0.0078 * ul, mouthZ + 0.0026, 0.0012, 0.0015, { sym: true }), 0.0032);
  C.sub(cap(0, snY - 0.0015, snZ + 0.0024, 0, mouthY + 0.0088 * ul, mouthZ + 0.0046, 0.0017, 0.0015), 0.0032);
  C.add(ell(0, mouthY + 0.0036 * ul, mouthZ + 0.0002, mw * 0.4, 0.0043 * ul, 0.0062 * (0.75 + 0.25 * ul), { pitch: -0.35 }), 0.0046);
  C.add(ell(0.0048, mouthY + 0.0078 * ul, mouthZ + 0.0006, 0.0058, 0.0018, 0.0042, { sym: true }), 0.0016);
  C.add(ell(0, mouthY + 0.0018, mouthZ + 0.0006 + 0.001 * ul, 0.0058, 0.0028 * ul, 0.004), 0.0016);
  C.add(ell(0, mouthY - 0.0052 * ll, mouthZ - 0.0024, mw * 0.38, 0.0056 * ll, 0.007 * (0.75 + 0.25 * ll), { pitch: 0.3 }), 0.0046);
  C.sub(ell(0, mouthY, mouthZ + 0.004, mw * 0.48, 0.0004, 0.0048), 0.0014);
  C.sub(sph(mw * 0.5, mouthY + 0.0002, mouthZ - 0.0148 - P.lipProj, 0.0016, { sym: true }), 0.0032);
  C.sub(cap(-0.013, mouthY - 0.0195 * fl, mouthZ - 0.0016, 0.013, mouthY - 0.0195 * fl, mouthZ - 0.0016, 0.0024, 0.0024), 0.0065);
  const nf = 0.0022 + 0.0045 * ag + 0.002 * wt;
  C.sub(cap(0.0205 * nw + 0.0015, tipY - 0.0045, tipZ - 0.0292, 0.0282 * mw / 0.05, mouthY - 0.0035, mouthZ - 0.0168, 0.001, 0.0008, { sym: true }), nf);
  // ---- neck (down to where the body's own neck takes over)
  const nk = P.neckW;
  C.add(cap(0, -0.055, -0.066, 0, -0.205, -0.058, 0.0505 * nk, 0.055 * nk), 0.022);
  C.add(cap(0.052 * hw, -0.05, -0.085, 0.02, -0.2, -0.034, 0.0095 * nk, 0.011 * nk, { sym: true }), 0.022);
  if (m > 0.5 && P.adam > 0) C.add(ell(0, -0.142, -0.0155 + 0.003 * P.adam, 0.0068, 0.0112, 0.0085), 0.008);
  C.add(ell(0.058 * hw, -0.036, -0.093, 0.011, 0.016, 0.013, { sym: true }), 0.015);
  for (const s of P.scars || []) C.sub(cap(s.a[0], s.a[1], s.a[2], s.b[0], s.b[1], s.b[2], s.r || 0.0006, s.r || 0.0006), 0.0012);
  C.int(plane(0, -1, 0, 0, L.neckBot, 0), 0.004);
  return { clay: C, L };
}
