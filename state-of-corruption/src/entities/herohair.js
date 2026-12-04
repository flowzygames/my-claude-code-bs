// Hero heads, part 6: hair, brows, beards, hats and glasses. Hair is grown as strands over the sculpt: each strand
// starts on the scalp, follows the style's flow field (side part, slicked back, gathered into a bun or a ponytail,
// falling into a bob, short and messy, tight natural curls ...), is held off the skull by the distance field and pulled
// by gravity once it leaves the head, then becomes a tapered card with the strand texture. Three layers per style
// (a dense inner layer that hides the scalp, then thinner, looser ones) give volume and broken silhouettes. Brow and
// beard hairs are short cards rooted on skin vertices; they copy those vertices' morph deltas, so they follow the face.
import * as THREE from 'three';
import { hairMaterial, shellMaterial, hairVolumeMaterial } from './heroshader.js';
import { hairTexture } from './herotex.js';

const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function rng(seed) { let s = (seed * 2147483647) >>> 0 || 7; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 1000003) / 1000003; }; }
const v3 = { sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], mul: (a, k) => [a[0] * k, a[1] * k, a[2] * k], dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len: (a) => Math.hypot(a[0], a[1], a[2]), norm: (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]] };
const tangent = (d, n) => { const k = v3.dot(d, n); return v3.norm([d[0] - n[0] * k, d[1] - n[1] * k, d[2] - n[2] * k]); };

// the scalp: matches the hairline the skin bake paints (herotex hairCover)
export function hairCover(p, P) {
  const th = Math.atan2(Math.abs(p[0]), p[2] + 0.075);
  let hy = P.hlFront + (P.hlTemple - P.hlFront) * smooth(0, 0.62, th);
  hy += (0.045 - hy) * smooth(0.62, 0.95, th);
  const burn = smooth(1.05, 1.22, th) * smooth(1.6, 1.4, th);
  hy += (-0.012 - hy) * burn * smooth(0.85, 1.15, th);
  hy += (0.012 - hy) * smooth(1.55, 1.85, th);
  hy += (-0.072 - hy) * smooth(1.85, 2.6, th);
  let c = smooth(hy - 0.002, hy + 0.0055, p[1]);
  c *= 1 - (P.bald || 0) * smooth(0.052, 0.07, p[1]) * smooth(2.2, 1.6, th);
  return c;
}
// where a hat sits (head design space): above this line the hair is under the hat
function hatLine(p, P) { if (!P.hat) return 1; const th = Math.atan2(Math.abs(p[0]), p[2] + 0.075); const fr = P.hat === 'beanie' ? 0.042 : P.hat === 'police' ? 0.05 : 0.054; return fr + (0.038 - fr) * smooth(0.3, 1.2, th) + (0.012 - 0.038) * smooth(1.6, 2.6, th); }

// ---------------------------------------------------------------------------------------------------------------
// card builder: strands -> tapered ribbons. Each strand: { pts: [[x,y,z]...], nrm: [[...]...], w0, w1, layer, anchor }
class Cards {
  constructor() { this.pos = []; this.nrm = []; this.uv = []; this.ht = []; this.hr = []; this.idx = []; this.anchor = []; this.n = 0; }
  add(s, R) {
    const M = s.pts.length, base = this.n, u0 = R() * 0.7, uw = s.uw ?? (0.18 + R() * 0.12), rnd = R();
    for (let i = 0; i < M; i++) {
      const p = s.pts[i], d = v3.norm(i < M - 1 ? v3.sub(s.pts[i + 1], p) : v3.sub(p, s.pts[i - 1])), n = s.nrm[i];
      let side = v3.cross(d, n); if (v3.len(side) < 1e-6) side = [1, 0, 0]; side = v3.norm(side);
      if (s.twist) { const a = s.twist * (i / (M - 1)); const c = Math.cos(a), sn = Math.sin(a); side = v3.norm(v3.add(v3.mul(side, c), v3.mul(n, sn))); }
      const t = i / (M - 1), w = (s.w0 + (s.w1 - s.w0) * t) / 2;
      for (const k of [-1, 1]) {
        const q = v3.add(p, v3.mul(side, w * k));
        this.pos.push(q[0], q[1], q[2]); this.nrm.push(n[0], n[1], n[2]); this.ht.push(d[0], d[1], d[2]);
        this.uv.push(u0 + (k > 0 ? uw : 0), t); this.hr.push(s.layer, rnd); this.anchor.push(s.anchor ?? -1);
      }
    }
    for (let i = 0; i < M - 1; i++) { const a = base + i * 2, b = a + 1, c = a + 2, d = a + 3; this.idx.push(a, b, c, b, d, c); }
    this.n += M * 2;
  }
  geometry(H) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2)); g.setAttribute('aHT', new THREE.Float32BufferAttribute(this.ht, 3)); g.setAttribute('aHR', new THREE.Float32BufferAttribute(this.hr, 2));
    g.setIndex(this.idx);
    // follow the face: copy each card vertex's anchor (a skin vertex) morph deltas
    if (H && this.anchor.some((a) => a >= 0)) {
      const mp = H.geo.morphAttributes.position, n = this.n;
      g.morphAttributes.position = mp.map((src) => { const d = new Float32Array(n * 3); for (let v = 0; v < n; v++) { const a = this.anchor[v]; if (a < 0) continue; d[v * 3] = src.array[a * 3]; d[v * 3 + 1] = src.array[a * 3 + 1]; d[v * 3 + 2] = src.array[a * 3 + 2]; } const b = new THREE.BufferAttribute(d, 3); b.name = src.name; return b; });
      g.morphTargetsRelative = true;
    }
    g.computeBoundingSphere(); if (g.boundingSphere) g.boundingSphere.radius += 0.03;
    return g;
  }
}

// ---------------------------------------------------------------------------------------------------------------
// strand growth over the sculpt
function grower(clay) {
  const gn = [0, 0, 0];
  return function grow(root, rootN, flow, o) {
    const pts = [], nrm = [];
    let p = v3.add(root, v3.mul(rootN, o.off * 0.35)), d = tangent(flow(root, rootN), rootN);
    const M = o.segs, ds = o.len / (M - 1);
    for (let i = 0; i < M; i++) {
      const dist = clay.d(p[0], p[1], p[2]); clay.grad(p[0], p[1], p[2], gn); const n = [gn[0], gn[1], gn[2]];
      // hold the strand at its layer height over the skull (closer at the root)
      const want = o.off * (0.35 + 0.65 * smooth(0, 0.25, i / (M - 1)));
      if (dist < want) p = v3.add(p, v3.mul(n, want - dist)); else if (o.hug && dist < 0.03) p = v3.sub(p, v3.mul(n, (dist - want) * o.hug));
      pts.push(p); nrm.push(o.nrmUp ? v3.norm(v3.add(n, [0, 0.6, 0])) : n);
      if (i === M - 1) break;
      // steer: the flow along the surface while near it, gravity once it has left the head
      const near = smooth(0.03, 0.008, dist), f = flow(p, n);
      let nd = v3.add(v3.mul(d, 1 - o.steer), v3.mul(near > 0.2 ? tangent(f, n) : f, o.steer));
      nd = v3.add(nd, [0, -o.grav * (1 - near * 0.7) * (i / M), 0]);
      if (o.lift) nd = v3.add(nd, v3.mul(n, o.lift * (1 - i / M)));
      if (o.curl) { const c = v3.cross(nd, n); nd = v3.add(nd, v3.mul(c, Math.sin(i * o.curl + o.ph) * 0.9)); }
      d = v3.norm(nd);
      p = v3.add(p, v3.mul(d, ds));
    }
    return { pts, nrm };
  };
}

// roots: skin grid vertices on the scalp, thinned to a spacing
function scalpRoots(H, P, spacing, R, filter) {
  const pos = H.restPos, nrm = H.geo.attributes.normal.array, out = [], grid = new Map(), cell = spacing;
  const n = H.I.nGrid;
  const order = []; for (let v = 0; v < n; v++) order.push(v);
  for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); const t = order[i]; order[i] = order[j]; order[j] = t; }
  for (const v of order) {
    const p = [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]];
    if (hairCover(p, P) < 0.5 || (filter && !filter(p))) continue;
    const key = (x) => Math.floor(x / cell), kx = key(p[0]), ky = key(p[1]), kz = key(p[2]);
    let ok = true;
    for (let a = -1; a <= 1 && ok; a++) for (let b = -1; b <= 1 && ok; b++) for (let c = -1; c <= 1 && ok; c++) { const l = grid.get(`${kx + a},${ky + b},${kz + c}`); if (l) for (const q of l) if (Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2]) < spacing) { ok = false; break; } }
    if (!ok) continue;
    const k = `${kx},${ky},${kz}`; if (!grid.has(k)) grid.set(k, []); grid.get(k).push(p);
    out.push({ p: [p[0] + (R() - 0.5) * spacing * 0.3, p[1] + (R() - 0.5) * spacing * 0.3, p[2] + (R() - 0.5) * spacing * 0.3], n: [nrm[v * 3], nrm[v * 3 + 1], nrm[v * 3 + 2]], v });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
const WHORL = [0.012, 0.106, -0.112];
// the hair's mass over the scalp (metres above the skin), by style: fuller on top, a lift at the front
const TOP = (p) => smooth(0.025, 0.105, p[1]), FRONT = (p) => smooth(-0.075, -0.005, p[2]);
const VOL = {
  short: (p) => 0.0042 + 0.0085 * TOP(p) + 0.005 * TOP(p) * FRONT(p),
  slick: (p) => 0.0034 + 0.0062 * TOP(p) + 0.002 * FRONT(p) * TOP(p),
  curly: (p) => 0.0075 + 0.0115 * TOP(p) + 0.003 * FRONT(p),
  natural: (p) => 0.0105 + 0.0125 * TOP(p),
  bob: (p) => 0.0055 + 0.0075 * TOP(p),
  bun: (p) => 0.0032 + 0.0026 * TOP(p),
  ponytail: (p) => 0.0032 + 0.0026 * TOP(p),
  balding: (p) => 0.0018 + 0.001 * TOP(p),
  spiky: (p) => 0.0042 + 0.0035 * TOP(p),
};
function styleOf(P) {
  const s = P.hairStyle, part = P.part ?? 0.025;
  const away = (p) => v3.sub(p, WHORL);
  switch (s) {
    case 'slick': return { layers: [[0.0062, 0.0018, 1.0], [0.0085, 0.0042, 0.75], [0.012, 0.0068, 0.5]], len: (p) => 0.06 + 0.035 * smooth(0.06, 0.0, p[1]), w: [0.016, 0.006], segs: 8, steer: 0.35, grav: 0.4, tex: 'straight',
      flow: (p) => [p[0] * 0.6, -0.25 - 1.5 * Math.max(0, 0.05 - p[1]), -1] };
    case 'buzz': return { layers: [], crop: 0.0055, flow: away };
    case 'bun': { const B = [0, 0.078, -0.152]; return { layers: [[0.006, 0.0018, 1.0], [0.0085, 0.004, 0.7]], len: (p) => Math.min(0.13, v3.len(v3.sub(B, p)) * 1.05), w: [0.014, 0.007], segs: 9, steer: 0.45, grav: 0, tex: 'straight', flow: (p) => v3.sub(B, p), bun: B }; }
    case 'ponytail': { const T = [0, 0.05, -0.162]; return { layers: [[0.006, 0.0018, 1.0], [0.0085, 0.004, 0.7]], len: (p) => Math.min(0.13, v3.len(v3.sub(T, p)) * 1.04), w: [0.014, 0.007], segs: 9, steer: 0.45, grav: 0, tex: 'straight', flow: (p) => v3.sub(T, p), tail: T }; }
    case 'bob': return { layers: [[0.0058, 0.003, 1.0], [0.0075, 0.007, 0.75], [0.0105, 0.011, 0.5]], len: (p) => Math.max(0.03, p[1] - (-0.088)) * 1.25 + 0.02, w: [0.016, 0.008], segs: 12, steer: 0.32, grav: 1.6, tex: 'straight',
      flow: (p) => { if (P.bangs && p[2] > -0.03 && Math.abs(p[0]) < 0.05) return [p[0] * 0.3, -1, 0.35]; const sx = p[0] - part >= 0 ? 1 : -1; return [sx * (p[2] > -0.03 ? 1.1 : 0.55), -1, p[2] > -0.03 ? -0.5 : -0.4]; }, curlIn: true, besideFace: true };
    case 'natural': return { layers: [[0.0048, 0.0022, 1.0], [0.0062, 0.0065, 0.75], [0.0085, 0.011, 0.55]], len: () => 0.022, w: [0.011, 0.007], segs: 6, steer: 0.5, grav: 0, tex: 'curly', lift: 0.6, curl: 1.4,
      flow: (p, n) => v3.add(v3.mul(n, 0.5), v3.norm(away(p))) };
    case 'curly': return { layers: [[0.0052, 0.003, 1.0], [0.0068, 0.0075, 0.75], [0.0095, 0.012, 0.55]], len: (p) => 0.03 + 0.012 * smooth(0.04, 0.09, p[1]), w: [0.013, 0.008], segs: 8, steer: 0.4, grav: 0.3, tex: 'curly', lift: 0.35, curl: 1.1,
      flow: (p) => { const a = away(p); return [a[0] + 0.02, a[1], a[2] + (p[2] > -0.04 ? 0.05 : 0)]; } };
    case 'balding': return { layers: [[0.005, 0.0018, 1.0], [0.007, 0.0038, 0.7]], len: () => 0.018, w: [0.011, 0.005], segs: 5, steer: 0.4, grav: 0.6, tex: 'straight', flow: (p) => [p[0] * 0.2, -0.6, -1] };
    case 'spiky': return { layers: [[0.0055, 0.002, 1.0], [0.0075, 0.005, 0.7]], crop: 0.0045, only: (p) => p[1] > 0.058, len: () => 0.048, w: [0.012, 0.004], segs: 7, steer: 0.4, grav: 0, tex: 'coarse',
      flow: (p) => (p[1] > 0.055 ? [p[0] * 0.5, 0.55, 0.7] : v3.norm(away(p))), lift: 0.45 };
    case 'bald': return null;
    default: return { layers: [[0.0042, 0.0016, 1.0], [0.0052, 0.0036, 0.8], [0.0068, 0.0058, 0.6]], len: (p) => 0.014 + 0.032 * smooth(0.03, 0.09, p[1]) * smooth(-0.15, -0.07, p[2]), w: [0.016, 0.006], segs: 6, steer: 0.4, grav: 0.3, tex: 'straight',
      flow: (p) => { const a = v3.norm(away(p)); return p[2] > -0.04 && p[1] > 0.045 ? [a[0] * 0.4 + 0.3, 0.8, -0.5] : a; }, jitter: 0.35, frontLift: 0.9 };
  }
}

// ---------------------------------------------------------------------------------------------------------------
export function buildHair(H, P, o = {}) {
  const clay = H.T.clay, R = rng(P.seed + 0.123), grow = grower(clay);
  const meshes = []; let tris = 0;
  const push = (name, geo, mat, shadow, morph) => { meshes.push({ name, geo, mat, shadow, morph }); tris += geo.index.count / 3; };
  // ---- scalp hair
  const S = styleOf(P);
  if (S) {
    const C = new Cards(), hl = (p) => (!P.hat || p[1] < hatLine(p, P) + 0.004) && (!S.only || S.only(p));
    // the mass: a solid, strand-shaded shell whose edge dissolves into the hairline (hats press it flat)
    const vol = VOL[P.hairStyle] && !S.crop ? (P.hat ? (p) => Math.min(0.003, VOL[P.hairStyle](p)) : VOL[P.hairStyle]) : null;
    if (vol) { const g = volumeGeometry(H, P, vol, (p, n) => v3.norm(S.flow(p, n || [0, 1, 0])), hl); if (g) push('volume', g, hairVolumeMaterial({ color: P.hair, a2c: o.a2c, curly: S.tex === 'curly', specAmt: P.hairSpec ?? (S.tex === 'curly' ? 0.4 : 0.85) }), true, true); }
    const layers = vol ? S.layers.slice(1) : S.layers;
    for (let li = 0; li < layers.length; li++) {
      const [spacing, off, shade] = layers[li];
      const roots = scalpRoots(H, P, spacing * (vol ? 0.85 : 1), R, hl);
      for (const r of roots) {
        let len = S.len(r.p) * (0.85 + R() * 0.3) * (li === 0 && !vol ? 0.92 : 1);
        if (P.hat) len = Math.min(len, 0.03);
        const jit = S.jitter || 0.15, ph = R() * 6;
        const flow = (p, n) => { const f = v3.norm(S.flow(p, n)); return v3.norm([f[0] + (R() - 0.5) * jit * 0.3, f[1] + (R() - 0.5) * jit * 0.2, f[2] + (R() - 0.5) * jit * 0.3]); };
        const front = S.frontLift && r.p[2] > -0.02 && r.p[1] < P.hlFront + 0.016 ? S.frontLift : 0;
        // over a volume the cards ride on its surface (a little inside it, so their roots never show)
        const base = vol ? vol(r.p) * smooth(0.5, 1, hairCover(r.p, P)) * 0.8 : 0;
        const st = grow(r.p, r.n, flow, { off: off * (vol ? 0.5 : 1) + base + li * 0.0008, len, segs: S.segs, steer: S.steer, grav: S.grav, lift: (S.lift || 0) + front, curl: S.curl || 0, ph, hug: front ? 0.15 : S.hug ?? 0.6 });
        if (S.besideFace) for (let i = 1; i < st.pts.length; i++) { const q = st.pts[i]; if (P.bangs && r.p[2] > -0.03 && Math.abs(r.p[0]) < 0.05) { if (q[1] < 0.026) { st.pts.length = Math.max(2, i); st.nrm.length = st.pts.length; break; } continue; } if (q[1] < 0.035 && q[2] > -0.045) { const ax = Math.abs(q[0]), need = 0.07 + 0.006 * (1 - Math.max(0, q[2] + 0.045) / 0.09); if (ax < need) q[0] = Math.sign(q[0] || 1) * need; } }
        if (S.curlIn) { const M = st.pts.length; for (let i = Math.floor(M * 0.7); i < M; i++) { const k = (i - M * 0.7) / (M * 0.3); st.pts[i] = [st.pts[i][0] * (1 - 0.12 * k * k), st.pts[i][1] + 0.004 * k * k, st.pts[i][2] + 0.006 * k * k]; } }
        const w = S.w[0] * (1.15 - 0.2 * li) * (0.8 + R() * 0.4) * (vol ? 0.72 : 1); // finer locks over a volume
        C.add({ pts: st.pts, nrm: st.nrm, w0: w, w1: w * (S.w[1] / S.w[0]), layer: shade, twist: li > 0 ? (R() - 0.5) * 0.8 : 0 }, R);
      }
    }
    // gathered hair: a bun or a ponytail
    if (S.bun && !P.hat) { const B = S.bun; for (let k = 0; k < 46; k++) { const rr = 0.008 + R() * 0.02, a0 = R() * 6.28, tilt = (R() - 0.5) * 1.2, pts = [], nrm = []; for (let i = 0; i < 10; i++) { const a = a0 + i / 9 * 5.2; const c = Math.cos(a), s = Math.sin(a); const x = c * rr, y = s * rr * Math.cos(tilt), z = s * rr * Math.sin(tilt) * 0.7 - 0.004; pts.push([B[0] + x, B[1] + y, B[2] + z]); nrm.push(v3.norm([x, y, z - 0.01])); } C.add({ pts, nrm, w0: 0.012, w1: 0.008, layer: 0.6 + R() * 0.4 }, R); } }
    if (S.tail && !P.hat) { const T = S.tail; for (let k = 0; k < 44; k++) { const pts = [], nrm = []; let p = [T[0] + (R() - 0.5) * 0.012, T[1] + (R() - 0.5) * 0.01, T[2] - R() * 0.006], d = v3.norm([(R() - 0.5) * 0.3, -0.25, -1]); const L = 0.15 + R() * 0.06; for (let i = 0; i < 12; i++) { pts.push(p); nrm.push(v3.norm([p[0] * 3, 0.2, -1])); d = v3.norm(v3.add(d, [0, -0.35, -0.02])); p = v3.add(p, v3.mul(d, L / 11)); const dc = clay.d(p[0], p[1], p[2]); if (dc < 0.012) p = v3.add(p, [0, 0, -(0.012 - dc)]); } C.add({ pts, nrm, w0: 0.014 * (1 - k / 90), w1: 0.004, layer: 0.6 + R() * 0.4, twist: (R() - 0.5) * 1.4 }, R); } }
    if (S.crop) { const len = S.crop, g = shellGeometry(H, (p) => (hairCover(p, P) > 0.5 && (!P.hat || p[1] < hatLine(p, P) + 0.004) ? Math.min(1, hairCover(p, P)) * 0.97 : 0), (p) => v3.norm(S.flow(p)), { layers: 8, len }); if (g) push('crop', g, shellMaterial({ color: P.hair, a2c: o.a2c, cell: 0.4, rad: 0.45, slant: (0.55 * 2 * 0.45 * 0.4 * 8) / (len * 1000), len, specAmt: 0.5 }), false, true); }
    if (C.n) push('scalp', C.geometry(null), hairMaterial({ color: P.hair, kind: S.tex || 'straight', a2c: o.a2c, specAmt: P.hairSpec ?? (S.tex === 'curly' ? 0.45 : 0.9) }), true, false);
  }
  // ---- brows: fur shells over the painted brow, hairs leaning along the brow
  {
    const E = H.L.eye;
    const dens = (p) => {
      const ax = Math.abs(p[0]) - E[0], y = p[1] - E[1], t = (ax + 0.019) / P.browLen; if (t < -0.05 || t > 1.05 || p[2] < -0.014) return 0;
      const cy = P.browY + P.browArch * Math.sin(Math.min(Math.max(t, 0) * 1.25, 1) * Math.PI * 0.85) * 0.006 - t * t * 0.003;
      const th = P.browThick * (1 - 0.64 * t * t) * (0.0075 - 0.002 * t);
      return smooth(th * 0.62, th * 0.25, Math.abs(y - cy)) * smooth(-0.05, 0.06, t) * smooth(1.05, 0.85, t) * 0.95;
    };
    const dir = (p) => { const ax = Math.abs(p[0]) - E[0], t = (ax + 0.019) / P.browLen, d2 = smooth(0.08, 0.45, t), sg = Math.sign(p[0]) || 1; return [(0.3 + 0.7 * d2) * sg, (1 - d2) + d2 * (-0.18 - 0.2 * t), 0]; };
    const g = shellGeometry(H, dens, dir, { layers: 6, len: 0.0022 });
    if (g) push('brows', g, shellMaterial({ color: P.browC ?? hexDarken(P.hair), a2c: o.a2c, cell: 0.38, rad: 0.42, slant: 1.1, len: 0.0022, specAmt: 0.25 }), false, true);
  }
  // ---- beard / goatee / moustache: fur shells, hairs growing down
  if (P.beard > 0.2) {
    const L = H.L, style = P.beardStyle || 'full', shortB = style === 'short';
    const dens = (p, tag) => {
      const ax = Math.abs(p[0]);
      if (tag === 1 && p[1] < L.mouthY + 0.0078 && ax < L.mouthW * 0.5) return 0; // not on the upper lip's red
      const must = smooth(L.mouthY + 0.005, L.mouthY + 0.0085, p[1]) * smooth(L.sub[1] - 0.0005, L.sub[1] - 0.0035, p[1]) * smooth(0.029, 0.024, ax) * smooth(L.mouthZ - 0.018, L.mouthZ - 0.012, p[2]);
      const cheekLine = -0.04 + (-0.012 + 0.04) * smooth(0.03, 0.065, ax);
      let beard = smooth(cheekLine + 0.002, cheekLine - 0.006, p[1]) * smooth(-0.152, -0.138, p[1]) * smooth(-0.098, -0.088, p[2] - 0.02 * smooth(-0.04, -0.13, p[1]));
      beard *= 1 - smooth(L.mouthY - 0.0125, L.mouthY - 0.009, p[1]) * smooth(L.mouthY + 0.006, L.mouthY + 0.003, p[1]) * smooth(L.mouthW * 0.52, L.mouthW * 0.42, ax); // the lower lip
      const around = smooth(0.026, 0.018, ax - 0.006 * smooth(L.mouthY, L.mouthY - 0.03, p[1])) * smooth(L.mouthY - 0.055, L.mouthY - 0.045, p[1]);
      const d = style === 'moustache' ? must : style === 'goatee' ? Math.max(must, beard * around) : Math.max(beard, must);
      return d * (style === 'full' ? 0.95 : 0.9);
    };
    const dir = (p) => { const must = p[1] > L.mouthY + 0.004; return must ? [Math.sign(p[0]) * 0.55, -1, 0.1] : [p[0] * 2.2, -1, 0.12]; };
    const len = shortB ? 0.0045 : style === 'full' ? 0.011 : style === 'moustache' ? 0.0075 : 0.0068;
    const NL = shortB ? 7 : style === "full" ? 10 : 8, g = shellGeometry(H, dens, dir, { layers: NL, len });
    if (g) push('beard', g, shellMaterial({ color: P.beardC ?? P.hair, a2c: o.a2c, cell: shortB ? 0.46 : 0.52, rad: 0.44, slant: (0.55 * 2 * 0.44 * 0.5 * NL) / (len * 1000), len, specAmt: 0.35 }), false, true);
  }
  // ---- hats
  if (P.hat) push('hat', hatGeometry(H, P), new THREE.MeshStandardMaterial({ color: new THREE.Color(P.hatColor), roughness: 0.82, metalness: 0, side: THREE.DoubleSide }), true, false);
  // ---- glasses
  if (P.glasses) for (const g of glassesGeometry(H, P)) push(g.name, g.geo, g.mat, false, false);
  void hairTexture;
  return { meshes, tris };
}

// hair volume: the scalp triangles lifted by the style's thickness, fading to the skin (and to nothing) at the
// hairline. Each vertex carries its rest root (for the strand noise), the flow direction and its coverage; morphs
// follow the skin so the hairline moves with the brows.
function volumeGeometry(H, P, thick, flow, keep) {
  const pos = H.restPos, nrm = H.geo.attributes.normal.array, idx = H.geo.index.array, nV = H.I.nVert, grp = H.geo.groups[0];
  const cov = new Map(), cOf = (v) => { if (!cov.has(v)) { const p = [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]]; cov.set(v, keep(p) ? hairCover(p, P) : 0); } return cov.get(v); };
  const tris = [];
  for (let k = grp.start; k < grp.start + grp.count; k += 3) { const a = idx[k], b = idx[k + 1], c = idx[k + 2]; if (a >= nV || b >= nV || c >= nV) continue; if (Math.max(cOf(a), cOf(b), cOf(c)) > 0.03) tris.push(a, b, c); }
  if (!tris.length) return null;
  const verts = [...new Set(tris)], map = new Map(verts.map((v, i) => [v, i])), n = verts.length;
  const Pp = new Float32Array(n * 3), RT = new Float32Array(n * 3), HT = new Float32Array(n * 3), SH = new Float32Array(n * 2), HR = new Float32Array(n * 2), anchor = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    const v = verts[i], p = [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]], nn = [nrm[v * 3], nrm[v * 3 + 1], nrm[v * 3 + 2]], c = cOf(v);
    const t = 0.0004 + thick(p) * smooth(0.0, 0.75, c);
    Pp.set([p[0] + nn[0] * t, p[1] + nn[1] * t, p[2] + nn[2] * t], i * 3); RT.set(p, i * 3); HT.set(tangent(flow(p, nn), nn), i * 3);
    SH[i * 2] = c; SH[i * 2 + 1] = t; HR[i * 2] = 0.85; HR[i * 2 + 1] = 0.5; anchor[i] = v;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(Pp, 3)); g.setAttribute('aRoot', new THREE.BufferAttribute(RT, 3)); g.setAttribute('aHT', new THREE.BufferAttribute(HT, 3));
  g.setAttribute('aSh', new THREE.BufferAttribute(SH, 2)); g.setAttribute('aHR', new THREE.BufferAttribute(HR, 2)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  g.setIndex(tris.map((v) => map.get(v))); g.computeVertexNormals();
  const mp = H.geo.morphAttributes.position;
  g.morphAttributes.position = mp.map((src) => { const d = new Float32Array(n * 3); for (let k = 0; k < n; k++) { const a = anchor[k]; d[k * 3] = src.array[a * 3]; d[k * 3 + 1] = src.array[a * 3 + 1]; d[k * 3 + 2] = src.array[a * 3 + 2]; } const b = new THREE.BufferAttribute(d, 3); b.name = src.name; return b; });
  g.morphTargetsRelative = true;
  g.computeBoundingSphere(); g.boundingSphere.radius += 0.03;
  return g;
}

// fur shells: the skin triangles where dens > 0, repeated in layers above the skin. Each vertex keeps its rest root
// (for the follicle hash), the growth direction, its shell height and the local density; morphs follow the skin.
function shellGeometry(H, dens, dirFn, o) {
  const pos = H.restPos, nrm = H.geo.attributes.normal.array, idx = H.geo.index.array, nV = H.I.nVert;
  const grp = H.geo.groups[0], dv = new Map(), tris = [];
  const dOf = (v) => { if (!dv.has(v)) dv.set(v, dens([pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]], H.tag[v])); return dv.get(v); };
  for (let k = grp.start; k < grp.start + grp.count; k += 3) {
    const a = idx[k], b = idx[k + 1], c = idx[k + 2]; if (a >= nV || b >= nV || c >= nV) continue;
    if (Math.max(dOf(a), dOf(b), dOf(c)) > 0.02) tris.push(a, b, c);
  }
  if (!tris.length) return null;
  const verts = [...new Set(tris)], map = new Map(verts.map((v, i) => [v, i])), nv = verts.length, NL = o.layers;
  const P = new Float32Array(nv * NL * 3), Nn = new Float32Array(nv * NL * 3), RT = new Float32Array(nv * NL * 3), HT = new Float32Array(nv * NL * 3), SH = new Float32Array(nv * NL * 2), HR = new Float32Array(nv * NL * 2), anchor = new Int32Array(nv * NL), ix = [];
  for (let L = 0; L < NL; L++) {
    const h = (L + 1) / NL;
    for (let i = 0; i < nv; i++) {
      const v = verts[i], k = L * nv + i, n = [nrm[v * 3], nrm[v * 3 + 1], nrm[v * 3 + 2]], p = [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]];
      const d = tangent(dirFn(p), n), off = 0.00015 + h * o.len * 0.62;
      P[k * 3] = p[0] + n[0] * off; P[k * 3 + 1] = p[1] + n[1] * off; P[k * 3 + 2] = p[2] + n[2] * off;
      Nn.set(n, k * 3); RT.set(p, k * 3); HT.set(d, k * 3); SH[k * 2] = h; SH[k * 2 + 1] = dOf(v); HR[k * 2] = 0.9; HR[k * 2 + 1] = 0.5; anchor[k] = v;
    }
    for (const t of tris) ix.push(L * nv + map.get(t));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(Nn, 3)); g.setAttribute('aRoot', new THREE.BufferAttribute(RT, 3));
  g.setAttribute('aHT', new THREE.BufferAttribute(HT, 3)); g.setAttribute('aSh', new THREE.BufferAttribute(SH, 2)); g.setAttribute('aHR', new THREE.BufferAttribute(HR, 2));
  g.setIndex(ix);
  const mp = H.geo.morphAttributes.position, n = nv * NL;
  g.morphAttributes.position = mp.map((src) => { const d = new Float32Array(n * 3); for (let k = 0; k < n; k++) { const a = anchor[k]; d[k * 3] = src.array[a * 3]; d[k * 3 + 1] = src.array[a * 3 + 1]; d[k * 3 + 2] = src.array[a * 3 + 2]; } const b = new THREE.BufferAttribute(d, 3); b.name = src.name; return b; });
  g.morphTargetsRelative = true;
  g.computeBoundingSphere(); g.boundingSphere.radius += 0.03;
  return g;
}
function hexDarken(h) { return (Math.round((h >> 16 & 255) * 0.8) << 16) | (Math.round((h >> 8 & 255) * 0.8) << 8) | Math.round((h & 255) * 0.8); }

// a hat shell over the skull (cap, flat cap, beanie, police) plus its brim
function hatGeometry(H, P) {
  const clay = H.T.clay, NU = 40, NV = 10, pos = [], idx = [], C = [0, 0.03, -0.072];
  const kind = P.hat, off = kind === 'beanie' ? 0.0065 : 0.006;
  const ray = (th, ph) => { const d = [Math.sin(th) * Math.cos(ph), Math.sin(ph), Math.cos(th) * Math.cos(ph)]; const t = clay.hit(C[0], C[1], C[2], d[0], d[1], d[2], 0.3); return v3.add(C, v3.mul(d, t)); };
  for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) {
    const th = i / NU * Math.PI * 2 - Math.PI;
    // bottom edge follows the hat line, rising to the crown
    const edgeP = ray(th, 0.2); const yl = hatLine(edgeP, P);
    const phEdge = Math.asin(Math.max(-0.9, Math.min(0.9, (yl - C[1]) / 0.1))), ph = phEdge + (Math.PI / 2 - 0.02 - phEdge) * (j / NV);
    const p = ray(th, ph), n = v3.norm(v3.sub(p, [0, 0.0, -0.075]));
    let q = v3.add(p, v3.mul(n, off + (kind === 'flat' ? 0.006 * (j / NV) : 0)));
    if (kind === 'flat') { q[1] = Math.min(q[1], 0.125); q[2] += 0.012 * (j / NV) * Math.max(0, Math.cos(th)); }
    if (kind === 'police') { q[1] = Math.min(q[1], 0.118); const r = Math.hypot(q[0], q[2] + 0.075); if (j > 4) { const k = 1 + 0.12 * (j - 4) / 6; q[0] *= k; q[2] = (q[2] + 0.075) * k - 0.075; } void r; }
    pos.push(...q);
  }
  const R = NU + 1;
  for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) { const a = j * R + i, b = a + 1, c = a + R, d = c + 1; idx.push(a, b, c, b, d, c); }
  // brim / visor
  if (kind === 'cap' || kind === 'flat' || kind === 'police') {
    const base = pos.length / 3, len = kind === 'cap' ? 0.068 : kind === 'flat' ? 0.042 : 0.05, span = kind === 'flat' ? 1.0 : 0.85;
    for (let j = 0; j <= 4; j++) for (let i = 0; i <= 16; i++) {
      const th = (i / 16 - 0.5) * span * 2, e = ray(th, 0.2); const yl = hatLine(e, P); const ph = Math.asin(Math.max(-0.9, Math.min(0.9, (yl - C[1]) / 0.1)));
      const p0 = v3.add(ray(th, ph), [0, 0, 0.004]), out = j / 4 * len * Math.cos(th * 0.9) ** 0.6;
      pos.push(p0[0] + Math.sin(th) * out * 0.6, p0[1] - out * (kind === 'cap' ? 0.18 : 0.32), p0[2] + Math.cos(th) * out);
    }
    for (let j = 0; j < 4; j++) for (let i = 0; i < 16; i++) { const a = base + j * 17 + i, b = a + 1, c = a + 17, d = c + 1; idx.push(a, b, c, b, d, c); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); g.computeBoundingSphere();
  return g;
}

// frames, bridge and arms; clear lenses or shades
function glassesGeometry(H, P) {
  const E = H.L.eye, shades = P.glasses === 'shades', zf = E[2] + 0.0215, w = shades ? 0.026 : 0.024, h = shades ? 0.02 : 0.018;
  const rim = [], lens = [], ri = [], li = [];
  const ringPts = (cx) => { const pts = []; for (let k = 0; k < 24; k++) { const a = k / 24 * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); const x = cx + Math.sign(c) * Math.pow(Math.abs(c), 0.75) * w / 2, y = E[1] - 0.001 + Math.sign(s) * Math.pow(Math.abs(s), 0.8) * h / 2 * (s > 0 ? 1 : 1.08); pts.push([x, y, zf - 0.004 * ((x - cx) / (w / 2)) ** 2 * 1 - 0.003 * Math.abs(x) / 0.05]); } return pts; };
  const tube = (pts, r, closed) => { const base = rim.length / 3, M = pts.length, S = 6; for (let i = 0; i < M; i++) { const p = pts[i], q = pts[(i + 1) % M], d = v3.norm(v3.sub(q, p)), a = v3.norm(v3.cross(d, [0, 0, 1])), b = v3.cross(d, a); for (let k = 0; k < S; k++) { const t = k / S * Math.PI * 2; rim.push(...v3.add(p, v3.add(v3.mul(a, Math.cos(t) * r), v3.mul(b, Math.sin(t) * r)))); } } const n = closed ? M : M - 1; for (let i = 0; i < n; i++) for (let k = 0; k < S; k++) { const a = base + i * S + k, b = base + i * S + (k + 1) % S, c = base + ((i + 1) % M) * S + k, d = base + ((i + 1) % M) * S + (k + 1) % S; ri.push(a, c, b, b, c, d); } };
  for (const sg of [1, -1]) {
    const cx = sg * E[0], pts = ringPts(cx); tube(pts, shades ? 0.0011 : 0.0008, true);
    const base = lens.length / 3; lens.push(cx, E[1] - 0.001, zf - 0.0005); for (const p of pts) lens.push(p[0], p[1], p[2] - 0.0004);
    for (let k = 0; k < 24; k++) li.push(base, base + 1 + k, base + 1 + (k + 1) % 24);
    // arm back to the ear
    const ex = sg * (E[0] + w / 2), arm = [[ex, E[1] + 0.003, zf - 0.006], [sg * (E[0] + w / 2 + 0.012), E[1] + 0.004, zf - 0.02], [sg * 0.071, E[1] - 0.002, -0.06], [sg * 0.068, E[1] - 0.016, -0.082]];
    tube(arm, 0.0009, false);
  }
  tube([[E[0] - w / 2, E[1] + 0.004, zf], [0.004, E[1] + 0.006, zf + 0.003], [-0.004, E[1] + 0.006, zf + 0.003], [-E[0] + w / 2, E[1] + 0.004, zf]], 0.0009, false);
  const mk = (p, i) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(i); g.computeVertexNormals(); g.computeBoundingSphere(); return g; };
  const frameMat = new THREE.MeshStandardMaterial({ color: shades ? 0x0c0c0e : 0x2a2420, roughness: 0.35, metalness: shades ? 0.2 : 0 });
  const lensMat = new THREE.MeshPhysicalMaterial({ color: shades ? 0x05060a : 0xffffff, roughness: 0.04, metalness: 0, transparent: true, opacity: shades ? 0.88 : 0.12, side: THREE.DoubleSide, depthWrite: false, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.6 });
  return [{ name: 'frames', geo: mk(rim, ri), mat: frameMat }, { name: 'lenses', geo: mk(lens, li), mat: lensMat }];
}
