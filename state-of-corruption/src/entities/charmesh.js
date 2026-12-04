// Procedural, skinned character geometry.
// Bodies are box-modelled cages (torso, arms with hands and fingers, legs) built from shape tables, smoothed by
// Catmull-Clark subdivision and skin-weighted to a 36-bone skeleton. The head is a sculpted signed-distance field
// sampled on a face-dense grid that is stitched to the body's neck, so the surface is one continuous mesh from scalp to
// ankle. Female, heavy, belly and face-shape variations are morph targets of the same topology.
// Everything here runs once at start-up.
import * as THREE from 'three';

export const NB = 36;
export const BN = {
  pelvis: 0, spine: 1, chest: 2, neck: 3, head: 4, jaw: 5,
  uarmL: 6, farmL: 7, handL: 8, fing1L: 9, fing2L: 10, thumbL: 11,
  uarmR: 12, farmR: 13, handR: 14, fing1R: 15, fing2R: 16, thumbR: 17,
  thighL: 18, shinL: 19, footL: 20, thighR: 21, shinR: 22, footR: 23,
  browInL: 24, browOutL: 25, browInR: 26, browOutR: 27, cornerL: 28, cornerR: 29, lidL: 30, lidR: 31, eyeL: 32, eyeR: 33, cheekL: 34, cheekR: 35,
};
const SIDE = (name, s) => BN[name + (s > 0 ? 'L' : 'R')];
// skeleton (metres at height 1); kept in step with the pose code in character.js
export const SK = { pelvY: 0.975, chestY: 0.22, neckY: 0.52, headY: 0.1, shY: 0.47, UARM: 0.3, FARM: 0.27, THIGH: 0.45, SHIN: 0.43, hipY: -0.03, fing1: 0.1, fing2: 0.045, thumb: [0, -0.025, 0.022], A: 0.55, HR: 0.04 };
export function skel(fem, fat) { return { shX: (0.185 - 0.025 * fem) * (1 + 0.09 * fat), hipX: (0.092 + 0.006 * fem) * (1 + 0.07 * fat) }; }
// face rig pivots in the head frame (left side; mirrored in x)
export const FP = { jaw: [0, 0.056, -0.006], browIn: [0.017, 0.106, 0.084], browOut: [0.045, 0.102, 0.072], corner: [0.0245, 0.008, 0.083], eye: [0.0315, 0.085, 0.064], cheek: [0.04, 0.042, 0.074] };
export const EYE_R = 0.0122;

// ---- column-major 4x4 helpers on Float32Array(16)
export function mT(o, a, x, y, z) { if (o !== a) for (let i = 0; i < 12; i++) o[i] = a[i]; o[12] = a[0] * x + a[4] * y + a[8] * z + a[12]; o[13] = a[1] * x + a[5] * y + a[9] * z + a[13]; o[14] = a[2] * x + a[6] * y + a[10] * z + a[14]; o[3] = o[7] = o[11] = 0; o[15] = 1; }
export function mRX(o, a, t) { const c = Math.cos(t), s = Math.sin(t); const y0 = a[4], y1 = a[5], y2 = a[6], z0 = a[8], z1 = a[9], z2 = a[10]; o[0] = a[0]; o[1] = a[1]; o[2] = a[2]; o[4] = y0 * c + z0 * s; o[5] = y1 * c + z1 * s; o[6] = y2 * c + z2 * s; o[8] = -y0 * s + z0 * c; o[9] = -y1 * s + z1 * c; o[10] = -y2 * s + z2 * c; o[12] = a[12]; o[13] = a[13]; o[14] = a[14]; o[3] = o[7] = o[11] = 0; o[15] = 1; }
export function mRY(o, a, t) { const c = Math.cos(t), s = Math.sin(t); const x0 = a[0], x1 = a[1], x2 = a[2], z0 = a[8], z1 = a[9], z2 = a[10]; o[0] = x0 * c - z0 * s; o[1] = x1 * c - z1 * s; o[2] = x2 * c - z2 * s; o[4] = a[4]; o[5] = a[5]; o[6] = a[6]; o[8] = x0 * s + z0 * c; o[9] = x1 * s + z1 * c; o[10] = x2 * s + z2 * c; o[12] = a[12]; o[13] = a[13]; o[14] = a[14]; o[3] = o[7] = o[11] = 0; o[15] = 1; }
export function mRZ(o, a, t) { const c = Math.cos(t), s = Math.sin(t); const x0 = a[0], x1 = a[1], x2 = a[2], y0 = a[4], y1 = a[5], y2 = a[6]; o[0] = x0 * c + y0 * s; o[1] = x1 * c + y1 * s; o[2] = x2 * c + y2 * s; o[4] = -x0 * s + y0 * c; o[5] = -x1 * s + y1 * c; o[6] = -x2 * s + y2 * c; o[8] = a[8]; o[9] = a[9]; o[10] = a[10]; o[12] = a[12]; o[13] = a[13]; o[14] = a[14]; o[3] = o[7] = o[11] = 0; o[15] = 1; }
export function mCopy(o, a) { for (let i = 0; i < 16; i++) o[i] = a[i]; }
export function mIdent(o) { o.fill(0); o[0] = o[5] = o[10] = o[15] = 1; return o; }
export function mMul(o, a, b) { // o = a * b (o may not alias b)
  for (let c = 0; c < 4; c++) { const b0 = b[c * 4], b1 = b[c * 4 + 1], b2 = b[c * 4 + 2], b3 = b[c * 4 + 3]; o[c * 4] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3; o[c * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3; o[c * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3; o[c * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3; }
}
// inverse of a rotation + translation (+ uniform scale) matrix
export function mInvRigid(o, a) {
  const s2 = a[0] * a[0] + a[1] * a[1] + a[2] * a[2], k = 1 / (s2 || 1);
  const r00 = a[0] * k, r01 = a[1] * k, r02 = a[2] * k, r10 = a[4] * k, r11 = a[5] * k, r12 = a[6] * k, r20 = a[8] * k, r21 = a[9] * k, r22 = a[10] * k;
  o[0] = r00; o[1] = r10; o[2] = r20; o[3] = 0; o[4] = r01; o[5] = r11; o[6] = r21; o[7] = 0; o[8] = r02; o[9] = r12; o[10] = r22; o[11] = 0;
  const tx = a[12], ty = a[13], tz = a[14];
  o[12] = -(r00 * tx + r01 * ty + r02 * tz); o[13] = -(r10 * tx + r11 * ty + r12 * tz); o[14] = -(r20 * tx + r21 * ty + r22 * tz); o[15] = 1;
}
const xf = (m, x, y, z) => [m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]];
const xd = (m, x, y, z) => [m[0] * x + m[4] * y + m[8] * z, m[1] * x + m[5] * y + m[9] * z, m[2] * x + m[6] * y + m[10] * z];

// bind pose world matrices (h = 1, standing at the origin facing +z) for a body shape
export function bindPose(fem, fat, out = new Float32Array(NB * 16)) {
  const S = skel(fem, fat), M = (b) => out.subarray(b * 16, b * 16 + 16), t = new Float32Array(16);
  const root = mIdent(new Float32Array(16));
  const pel = M(BN.pelvis); mT(pel, root, 0, SK.pelvY, 0);
  mCopy(M(BN.spine), pel);
  mT(M(BN.chest), pel, 0, SK.chestY, 0);
  const tor = pel; // the torso frame coincides with the pelvis in the bind pose
  mT(M(BN.neck), tor, 0, SK.neckY, 0);
  const head = M(BN.head); mT(head, M(BN.neck), 0, SK.headY, 0);
  for (const s of [1, -1]) {
    const ua = M(SIDE('uarm', s)); mT(t, tor, s * S.shX, SK.shY, 0); mRZ(ua, t, s * SK.A);
    const fa = M(SIDE('farm', s)); mT(fa, ua, 0, -SK.UARM, 0);
    const ha = M(SIDE('hand', s)); mT(ha, fa, 0, -SK.FARM, 0);
    mT(M(SIDE('fing1', s)), ha, 0, -SK.fing1, 0); mT(M(SIDE('fing2', s)), M(SIDE('fing1', s)), 0, -SK.fing2, 0);
    mT(M(SIDE('thumb', s)), ha, s * SK.thumb[0], SK.thumb[1], SK.thumb[2]);
    const th = M(SIDE('thigh', s)); mT(t, pel, s * S.hipX, SK.hipY, 0); mRZ(th, t, s * SK.HR);
    mT(M(SIDE('shin', s)), th, 0, -SK.THIGH, 0); mT(M(SIDE('foot', s)), M(SIDE('shin', s)), 0, -SK.SHIN, 0);
    mT(M(s > 0 ? BN.browInL : BN.browInR), head, s * FP.browIn[0], FP.browIn[1], FP.browIn[2]);
    mT(M(s > 0 ? BN.browOutL : BN.browOutR), head, s * FP.browOut[0], FP.browOut[1], FP.browOut[2]);
    mT(M(s > 0 ? BN.cornerL : BN.cornerR), head, s * FP.corner[0], FP.corner[1], FP.corner[2]);
    mT(M(s > 0 ? BN.lidL : BN.lidR), head, s * FP.eye[0], FP.eye[1], FP.eye[2]);
    mT(M(s > 0 ? BN.eyeL : BN.eyeR), head, s * FP.eye[0], FP.eye[1], FP.eye[2]);
    mT(M(s > 0 ? BN.cheekL : BN.cheekR), head, s * FP.cheek[0], FP.cheek[1], FP.cheek[2]);
  }
  mT(M(BN.jaw), head, FP.jaw[0], FP.jaw[1], FP.jaw[2]);
  return out;
}

// =====================================================================================================
// mesh toolkit: vertices carry a flat Float64 attribute vector so subdivision interpolates everything at once
// =====================================================================================================
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// Catmull-Clark: V array of Float64Array(K), F array of index arrays. New layout: vertex points, edge points, face points.
function subdivide(V, F, K) {
  const nV = V.length, edges = new Map(), eList = [];
  const key = (a, b) => (a < b ? a * 1048576 + b : b * 1048576 + a);
  const fpts = F.map((f) => { const p = new Float64Array(K); for (const i of f) { const v = V[i]; for (let k = 0; k < K; k++) p[k] += v[k]; } for (let k = 0; k < K; k++) p[k] /= f.length; return p; });
  F.forEach((f, fi) => { for (let j = 0; j < f.length; j++) { const a = f[j], b = f[(j + 1) % f.length], k = key(a, b); let e = edges.get(k); if (!e) { e = { a, b, f: [], i: eList.length }; edges.set(k, e); eList.push(e); } e.f.push(fi); } });
  const epts = eList.map((e) => { const p = new Float64Array(K), A = V[e.a], B = V[e.b]; if (e.f.length === 2) { const f0 = fpts[e.f[0]], f1 = fpts[e.f[1]]; for (let k = 0; k < K; k++) p[k] = (A[k] + B[k] + f0[k] + f1[k]) * 0.25; } else for (let k = 0; k < K; k++) p[k] = (A[k] + B[k]) * 0.5; return p; });
  // vertex adjacency
  const vF = Array.from({ length: nV }, () => []), vE = Array.from({ length: nV }, () => []);
  F.forEach((f, fi) => { for (const i of f) vF[i].push(fi); });
  for (const e of eList) { vE[e.a].push(e); vE[e.b].push(e); }
  const vpts = V.map((P, i) => {
    const p = new Float64Array(K), es = vE[i], bnd = es.filter((e) => e.f.length < 2);
    if (bnd.length >= 2) { const a = V[bnd[0].a === i ? bnd[0].b : bnd[0].a], b = V[bnd[1].a === i ? bnd[1].b : bnd[1].a]; for (let k = 0; k < K; k++) p[k] = (a[k] + b[k] + 6 * P[k]) / 8; return p; }
    if (!es.length) { p.set(P); return p; }
    const n = es.length, Q = new Float64Array(K), R = new Float64Array(K);
    for (const fi of vF[i]) { const f = fpts[fi]; for (let k = 0; k < K; k++) Q[k] += f[k] / vF[i].length; }
    for (const e of es) { const A = V[e.a], B = V[e.b]; for (let k = 0; k < K; k++) R[k] += (A[k] + B[k]) * 0.5 / n; }
    for (let k = 0; k < K; k++) p[k] = (Q[k] + 2 * R[k] + (n - 3) * P[k]) / n;
    return p;
  });
  const NV = [...vpts, ...epts, ...fpts], NF = [];
  const eIdx = (a, b) => nV + edges.get(key(a, b)).i;
  F.forEach((f, fi) => { const fpI = nV + eList.length + fi, n = f.length; for (let j = 0; j < n; j++) { const a = f[j], b = f[(j + 1) % n], c = f[(j + n - 1) % n]; NF.push([a, eIdx(a, b), fpI, eIdx(c, a)]); } });
  return { V: NV, F: NF };
}
// make every face wind the same way (BFS over shared edges), outward by signed volume (position at offset 0)
function orient(V, F) {
  const em = new Map(), key = (a, b) => (a < b ? a * 1048576 + b : b * 1048576 + a);
  F.forEach((f, fi) => { for (let j = 0; j < f.length; j++) { const k = key(f[j], f[(j + 1) % f.length]); (em.get(k) || em.set(k, []).get(k)).push(fi); } });
  const done = new Uint8Array(F.length), dir = (f, a, b) => { for (let j = 0; j < f.length; j++) if (f[j] === a && f[(j + 1) % f.length] === b) return 1; return 0; };
  for (let s = 0; s < F.length; s++) {
    if (done[s]) continue; done[s] = 1; const q = [s];
    while (q.length) { const fi = q.pop(), f = F[fi]; for (let j = 0; j < f.length; j++) { const a = f[j], b = f[(j + 1) % f.length]; for (const g of em.get(key(a, b))) { if (done[g]) continue; done[g] = 1; if (dir(F[g], a, b)) F[g].reverse(); q.push(g); } } }
  }
  let vol = 0; for (const f of F) for (let j = 1; j < f.length - 1; j++) { const a = V[f[0]], b = V[f[j]], c = V[f[j + 1]]; vol += a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]); }
  if (vol < 0) for (const f of F) f.reverse();
}
function boundaryLoops(F) {
  const em = new Map(), key = (a, b) => a + ',' + b;
  for (const f of F) for (let j = 0; j < f.length; j++) em.set(key(f[j], f[(j + 1) % f.length]), 1);
  const next = new Map();
  for (const f of F) for (let j = 0; j < f.length; j++) { const a = f[j], b = f[(j + 1) % f.length]; if (!em.has(key(b, a))) next.set(b, a); } // boundary walked opposite to the face winding
  const loops = [], seen = new Set();
  for (const s of next.keys()) { if (seen.has(s)) continue; const L = []; let v = s; while (!seen.has(v)) { seen.add(v); L.push(v); v = next.get(v); if (v === undefined) break; } loops.push(L); }
  return loops;
}

// =====================================================================================================
// the body cage
// =====================================================================================================
// attribute layout (per morph build we only take positions; the rest comes from the base build)
export const NM = 4; // morph builds: base(male), female, heavy, belly
export const OW = NM * 3; // weights start
export const OA = OW + NB; // body attributes: cls, limbT, cos, sin, side, hand, head
const KA = 7;
export const K = OA + KA;
const D2R = Math.PI / 180;

function newV() { return new Float64Array(K); }
function wset(v, ...pairs) { for (let i = 0; i < pairs.length; i += 2) v[OW + pairs[i]] += pairs[i + 1]; }

// Builds the body cage for one shape; topology never depends on the shape parameters.
function bodyCage(fem, fat, belly, fingers) {
  const V = [], F = [];
  const S = skel(fem, fat), BP = bindPose(fem, fat);
  const bm = (b) => BP.subarray(b * 16, b * 16 + 16);
  const add = (p, cls, t, ang, side, hand = 0) => { const v = newV(); v[0] = p[0]; v[1] = p[1]; v[2] = p[2]; v[OA] = cls; v[OA + 1] = t; v[OA + 2] = Math.cos(ang); v[OA + 3] = Math.sin(ang); v[OA + 4] = side; v[OA + 5] = hand; V.push(v); return V.length - 1; };
  const quad = (a, b, c, d) => F.push([a, b, c, d]);
  const L = (m, f) => m + (f - m) * fem;
  const fx = 1 + 0.16 * fat, fz = 1 + 0.18 * fat; // heavier builds fill out
  // ---- torso rings: 14 vertices, k = 0 front centre, 1..6 left side front to back, 7 back centre, 8..13 right side
  const SET = [26, 52, 78, 102, 128, 154].map((d) => d * D2R);
  const phiK = (k) => (k === 0 ? 0 : k === 7 ? Math.PI : k < 7 ? SET[k - 1] : -SET[14 - k - 1]);
  const se = (v, n) => Math.sign(v) * Math.pow(Math.abs(v), 2 / n);
  const CCT = 1.035; // compensates the subdivision shrinking a 14-gon
  // [y, rx, rzF, rzB, cz, tiltF, tiltB, n] male / female
  const TR = [
    null, // r0: leg split, built per vertex
    [[0.94, 0.163, 0.097, 0.112, 0, 0, 0, 2.3], [0.94, 0.178, 0.098, 0.124, 0, 0, 0, 2.3]],
    [[1.0, 0.156, 0.097, 0.101, 0, 0, 0, 2.3], [1.0, 0.166, 0.094, 0.108, 0, 0, 0, 2.3]],
    // a male torso tapers from the lats to the waist (a straight tube reads as a barrel in a jacket)
    [[1.06, 0.142, 0.095, 0.09, 0, 0, 0, 2.25], [1.06, 0.142, 0.088, 0.092, 0, 0, 0, 2.2]],
    [[1.12, 0.143, 0.098, 0.089, 0, 0, 0, 2.25], [1.12, 0.126, 0.084, 0.086, 0, 0, 0, 2.2]],
    [[1.19, 0.153, 0.106, 0.094, 0, 0, 0, 2.3], [1.19, 0.13, 0.09, 0.088, 0, 0, 0, 2.25]],
    [[1.26, 0.166, 0.116, 0.102, 0, 0, 0, 2.4], [1.255, 0.137, 0.1, 0.09, 0, 0, 0, 2.3]],
    [[1.33, 0.175, 0.121, 0.107, 0, 0, 0, 2.45], [1.33, 0.147, 0.104, 0.095, 0, 0, 0, 2.35]],
    [[1.405, 0.184, 0.113, 0.108, 0, 0, 0, 2.45], [1.405, 0.155, 0.1, 0.097, 0, 0, 0, 2.35]],
  ];
  // breasts / chest: a two-lobed bulge across the front of rings 5..8
  const bust = [0, 0, 0, 0, 0, 0.3, 0.9, 1.0, 0.35], pec = [0, 0, 0, 0, 0, 0, 0.6, 1, 0.5];
  const bellyK = [0, 0.2, 0.55, 0.95, 1.0, 0.75, 0.3, 0, 0];
  const torso = [];
  const tw = (ri, k, p) => { // weights for torso vertices
    const v = V[p], y = v[1];
    const sp = sm(1.02, 1.13, y), ch = sm(1.14, 1.26, y), nk = sm(1.5, 1.58, y);
    let wp = 1 - sp, ws = sp * (1 - ch), wc = ch * (1 - nk), wn = nk;
    // glutes and hips ride on the thighs a little
    if (ri <= 1 && k !== 0 && k !== 7) { const s = k < 7 ? 1 : -1, back = Math.cos(phiK(k)) < 0 ? 1 : 0.6; const th = (ri === 0 ? 0.42 : 0.16) * back; wp -= th; wset(v, s > 0 ? BN.thighL : BN.thighR, th); }
    else if (ri === 0) { wp -= 0.4; wset(v, BN.thighL, 0.2, BN.thighR, 0.2); }
    wset(v, BN.pelvis, wp, BN.spine, ws, BN.chest, wc, BN.neck, wn);
  };
  for (let ri = 0; ri < 13; ri++) {
    const ring = new Array(14).fill(-1);
    for (let k = 0; k < 14; k++) {
      const s = k === 0 || k === 7 ? 0 : k < 7 ? 1 : -1, kk = k < 7 ? k : 14 - k, phi = phiK(k);
      let p = null;
      if (ri === 0) { // leg split: around both thigh roots, saddle shaped
        const P0 = [[0, 0.888, 0.072], [0.046, 0.9, 0.088], [0.105, 0.915, 0.083], [0.16, 0.925, 0.012], [0.15, 0.905, -0.078], [0.1, 0.882, -0.1], [0.038, 0.872, -0.092], [0, 0.872, -0.074]][kk];
        const Fm = [[0, 0.888, 0.07], [0.048, 0.9, 0.088], [0.113, 0.918, 0.08], [0.172, 0.93, 0.008], [0.162, 0.905, -0.084], [0.108, 0.88, -0.11], [0.04, 0.87, -0.1], [0, 0.87, -0.08]][kk];
        p = [lerp(P0[0], Fm[0], fem) * fx * (s || 1), lerp(P0[1], Fm[1], fem), lerp(P0[2], Fm[2], fem) * fz];
      } else if (ri <= 8 || ri >= 9) {
        const hole = s !== 0 && kk >= 2 && kk <= 5 && ri >= 7 && ri <= 9;
        if (hole) {
          if (ri === 8 && (kk === 3 || kk === 4)) continue; // the arm takes over here
          const X = S.shX;
          const H = { 7: { 2: [X - 0.036, 1.338, 0.084], 3: [X - 0.024, 1.322, 0.028], 4: [X - 0.024, 1.322, -0.032], 5: [X - 0.036, 1.338, -0.088] }, 8: { 2: [X - 0.012, 1.405, 0.083], 5: [X - 0.012, 1.405, -0.09] }, 9: { 2: [X - 0.022, 1.478, 0.064], 3: [X + 0.018, 1.497, 0.027], 4: [X + 0.018, 1.497, -0.03], 5: [X - 0.022, 1.488, -0.074] } }[ri][kk];
          p = [s * H[0] * (1 + 0.04 * fat), H[1], H[2] * fz];
          if (ri === 7) { const b = bust[7] * 0.02 * fem; p[2] += kk === 2 ? b : 0; }
        } else if (ri === 9) { // shoulder line: clavicles in front, shoulder blades behind
          const T = [[0, 1.458, 0.07], [0.082, 1.47, 0.072], null, null, null, null, [0.085, 1.5, -0.088], [0, 1.492, -0.088]][kk];
          p = [s * T[0] * fx * L(1, 0.9), T[1], T[2] * fz * L(1, 0.94)];
        } else if (ri === 10) { // neck base and trapezius
          const T = [[0, 1.5, 0.058], [0.046, 1.506, 0.056], [0.086, 1.517, 0.036], [0.112, 1.528, 0.002], [0.1, 1.533, -0.036], [0.076, 1.535, -0.066], [0.036, 1.536, -0.078], [0, 1.537, -0.08]][kk];
          p = [s * T[0] * (1 + 0.12 * fat) * L(1, 0.86), T[1], T[2] * (1 + 0.12 * fat) * L(1, 0.9)];
        } else if (ri >= 11) { // neck, then the seam to the head
          const nk = ri === 11 ? [1.533, 1.558, 0.06, 0.056, 0.064, -0.006] : [1.556, 1.583, 0.056, 0.053, 0.06, -0.005];
          const r = (1 + 0.14 * fat) * L(1, 0.86) * CCT, c = Math.cos(phi), sn = Math.sin(phi);
          p = [nk[2] * r * se(sn, 2.1), lerp(nk[0], nk[1], 0.5 - 0.5 * c), nk[5] + (c >= 0 ? nk[3] : nk[4]) * r * se(c, 2.1)];
        } else {
          const T = TR[ri], R = T[0].map((m, i) => lerp(m, T[1][i], fem));
          const c = Math.cos(phi), sn = Math.sin(phi);
          let rx = R[1] * CCT, rzF = R[2] * CCT, rzB = R[3] * CCT;
          rx += fat * 0.022 + belly * 0.018 * bellyK[ri]; rzF += fat * 0.02; rzB += fat * 0.012;
          const lobe = Math.exp(-(((Math.abs(phi) - 0.48) / 0.36) ** 2));
          rzF += (bust[ri] * 0.034 * fem + pec[ri] * 0.008 * (1 - fem)) * lobe;
          rzF += belly * 0.075 * bellyK[ri] * Math.pow(Math.max(0, c), 1.3);
          p = [rx * se(sn, R[7]), R[0] + (c > 0 ? R[5] : R[6]) * Math.abs(c), R[4] + (c >= 0 ? rzF : rzB) * se(c, R[7])];
        }
      }
      const i = add(p, 0, 0, phi, s);
      ring[k] = i; tw(ri, k, i);
      if (ri >= 7 && ri <= 9 && s !== 0 && kk >= 2 && kk <= 5) { // arm-hole rim: partly the upper arm
        const a = ri === 9 ? (kk === 3 || kk === 4 ? 0.5 : 0.3) : ri === 8 ? 0.4 : (kk === 3 || kk === 4 ? 0.3 : 0.15);
        const v = V[i]; for (let b = 0; b < NB; b++) v[OW + b] *= 1 - a; wset(v, s > 0 ? BN.uarmL : BN.uarmR, a);
      }
    }
    torso.push(ring);
  }
  // crotch vertex shared by both legs
  const CM = add([0, lerp(0.862, 0.866, fem), lerp(0.0, -0.006, fem)], 0, 0, 0, 0); wset(V[CM], BN.pelvis, 0.5, BN.thighL, 0.25, BN.thighR, 0.25);
  for (let ri = 0; ri < 12; ri++) {
    for (let k = 0; k < 14; k++) {
      const k1 = (k + 1) % 14, a = torso[ri][k], b = torso[ri][k1], c = torso[ri + 1][k1], d = torso[ri + 1][k];
      if (a < 0 || b < 0 || c < 0 || d < 0) continue;
      const kk = k < 7 ? k : 13 - k; // the quad between k and k+1 on the right maps to the left quad 13-k
      if ((ri === 7 || ri === 8) && ((k >= 2 && k <= 4) || (k >= 9 && k <= 11))) continue;
      void kk; quad(a, b, c, d);
    }
  }
  // ---- arms (left side built in its bind frame, mirrored for the right)
  const ARM = [ // [t, rLat, rFront, rBack, latOffset]
    [0.12, 0.054, 0.05, 0.05, 0.004], [0.205, 0.047, 0.051, 0.048, 0.0], [0.27, 0.042, 0.044, 0.043, 0], [0.305, 0.04, 0.037, 0.043, 0],
    [0.35, 0.044, 0.043, 0.042, 0.002], [0.43, 0.036, 0.035, 0.034, 0], [0.515, 0.024, 0.031, 0.03, 0], [0.555, 0.0195, 0.029, 0.028, 0],
  ];
  const CA = 1.065;
  const handW = 0.04 * L(1, 0.9), fingR = L(1, 0.88);
  for (const s of [1, -1]) {
    const T = (ri) => torso[ri];
    const kL = (kk) => (s > 0 ? kk : 14 - kk);
    const hole = [T(7)[kL(2)], T(7)[kL(3)], T(7)[kL(4)], T(7)[kL(5)], T(8)[kL(5)], T(9)[kL(5)], T(9)[kL(4)], T(9)[kL(3)], T(9)[kL(2)], T(8)[kL(2)]];
    const UA = bm(SIDE('uarm', s)), inv = new Float32Array(16); mInvRigid(inv, UA);
    // hole angles around the arm axis (bone frame: x lateral, y back up the arm, z forward)
    const loc = hole.map((i) => xf(inv, V[i][0], V[i][1], V[i][2]));
    let ang = loc.map((p) => Math.atan2(p[2], p[0] * s));
    // the hand ring order: angles decreasing
    const handAng = [];
    { const rx = 0.0195, w = 0.029; const pts = [[0.7, 1], [1, 0.5], [1, 0], [1, -0.5], [0.7, -1], [-0.7, -1], [-1, -0.5], [-1, 0], [-1, 0.5], [-0.7, 1]]; for (const [a, b] of pts) handAng.push(Math.atan2(b * w, a * rx)); }
    const unwrapDec = (A) => { const o = [A[0]]; for (let i = 1; i < A.length; i++) { let a = A[i]; while (a > o[i - 1]) a -= 2 * Math.PI; while (a < o[i - 1] - 2 * Math.PI) a += 2 * Math.PI; o.push(a); } return o; };
    let H = hole.slice();
    { const u = unwrapDec(ang); if (u[9] - u[0] < -2 * Math.PI + 0.01 || u[9] < u[0] - 7) { /* fine */ } }
    // determine winding: if angles increase along the loop, reverse it
    { let inc = 0; for (let i = 0; i < 10; i++) { let d = ang[(i + 1) % 10] - ang[i]; d = Math.atan2(Math.sin(d), Math.cos(d)); inc += d; } if (inc > 0) { H = H.reverse(); ang = ang.reverse(); } }
    // rotate so it lines up with the hand ring
    let best = 0, bd = Infinity; const hu = unwrapDec(handAng);
    for (let o = 0; o < 10; o++) { let d = 0; for (let m = 0; m < 10; m++) { const e = ang[(m + o) % 10] - handAng[m]; d += Math.atan2(Math.sin(e), Math.cos(e)) ** 2; } if (d < bd) { bd = d; best = o; } }
    H = H.map((_, m) => H[(m + best) % 10]); ang = ang.map((_, m) => ang[(m + best) % 10]);
    const au = unwrapDec(ang); const off = Math.round((hu[0] - au[0]) / (2 * Math.PI)) * 2 * Math.PI; for (let m = 0; m < 10; m++) au[m] += off;
    // rings
    const rings = [H];
    const ringAt = (t, rl, rf, rb, lo, wgt, sBlend) => {
      const r = [];
      for (let m = 0; m < 10; m++) {
        const a = lerp(au[m], hu[m], sBlend), c = Math.cos(a), sn = Math.sin(a);
        const lx = lo + rl * CA * (1 + 0.15 * fat) * c, lz = (sn >= 0 ? rf : rb) * CA * (1 + 0.15 * fat) * sn;
        const p = xf(UA, s * lx, -t, lz); // lateral is +x of the bone frame on the left, -x on the right
        const i = add(p, 1, t, a, s); wgt(V[i]); r.push(i);
      }
      return r;
    };
    // first ring: half way between the hole and the deltoid ring, pushed out
    const R2 = ringAt(ARM[0][0], ARM[0][1], ARM[0][2], ARM[0][3], ARM[0][4], (v) => wset(v, SIDE('uarm', s), 1), 0);
    const R1 = H.map((hi, m) => { const a = V[hi], b = V[R2[m]], p = [lerp(a[0], b[0], 0.45), lerp(a[1], b[1], 0.45), lerp(a[2], b[2], 0.45)]; const ax = xf(UA, 0, -0.05, 0), dx = p[0] - ax[0], dy = p[1] - ax[1], dz = p[2] - ax[2], dl = Math.hypot(dx, dy, dz) || 1; p[0] += dx / dl * 0.012; p[1] += dy / dl * 0.012; p[2] += dz / dl * 0.012; const i = add(p, 1, 0.05, au[m], s); wset(V[i], BN.chest, 0.22, SIDE('uarm', s), 0.78); return i; });
    rings.push(R1, R2);
    for (let j = 1; j < ARM.length; j++) {
      const [t, rl, rf, rb, lo] = ARM[j];
      const wf = (v) => { const e = sm(0.25, 0.36, t), w2 = sm(0.5, 0.6, t); wset(v, SIDE('uarm', s), 1 - e, SIDE('farm', s), e * (1 - w2), SIDE('hand', s), e * w2); };
      rings.push(ringAt(t, rl * L(1, 0.88), rf * L(1, 0.88), rb * L(1, 0.88), lo, wf, sm(0.12, 0.3, t)));
    }
    for (let j = 0; j < rings.length - 1; j++) for (let m = 0; m < 10; m++) quad(rings[j][m], rings[j][(m + 1) % 10], rings[j + 1][(m + 1) % 10], rings[j + 1][m]);
    // ---- hand: palm rings in the hand frame (x dorsal for the left hand, y down the fingers, z thumb side)
    const HA = bm(SIDE('hand', s));
    const PALM = [[-0.012, 0.0205, 0.031], [-0.05, 0.0175, handW * 1.05], [-0.094, 0.0155, handW * 1.08]];
    const pr = [rings[rings.length - 1]];
    const pts = [[0.7, 1], [1, 0.5], [1, 0], [1, -0.5], [0.7, -1], [-0.7, -1], [-1, -0.5], [-1, 0], [-1, 0.5], [-0.7, 1]];
    for (const [y, rx, w] of PALM) {
      const r = [];
      for (let m = 0; m < 10; m++) { const [a, b] = pts[m], bulge = a > 0 ? 1.12 : 1; const i = add(xf(HA, s * a * rx * bulge * fingR, y, b * w * fingR), 1, 0.57 - y, hu[m], s, 1); wset(V[i], SIDE('hand', s), 1); r.push(i); }
      pr.push(r);
    }
    for (let j = 0; j < pr.length - 1; j++) for (let m = 0; m < 10; m++) quad(pr[j][m], pr[j][(m + 1) % 10], pr[j + 1][(m + 1) % 10], pr[j + 1][m]);
    const K2 = pr[pr.length - 1];
    // fingers: four tubes from the knuckle row; D0..D4 = K2[0..4], P4..P0 = K2[5..9]
    const D = (i) => K2[i], P = (i) => K2[9 - i];
    const FL = [1.0, 1.08, 1.02, 0.82], FW = [0.0091, 0.0093, 0.0088, 0.0077];
    for (let fi = 0; fi < 4; fi++) {
      const base = [D(fi), D(fi + 1), P(fi + 1), P(fi)];
      if (!fingers) { // mitten: one block for all four
        if (fi === 0) {
          const ring = [D(0), D(1), D(2), D(3), D(4), P(4), P(3), P(2), P(1), P(0)];
          const tip = ring.map((vi, m) => { const [a, b] = pts[m], i = add(xf(HA, s * a * 0.0125 * fingR, -0.165, b * handW * 1.02 * fingR), 1, 0.74, hu[m], s, 1); wset(V[i], SIDE('hand', s), 0.3, SIDE('fing1', s), 0.4, SIDE('fing2', s), 0.3); return i; });
          for (let m = 0; m < 10; m++) quad(ring[m], ring[(m + 1) % 10], tip[(m + 1) % 10], tip[m]);
          for (let q = 0; q < 4; q++) quad(tip[q], tip[q + 1], tip[8 - q], tip[9 - q]);
        }
        continue;
      }
      const zc = ((fi === 0 ? 1 : fi === 1 ? 0.5 : fi === 2 ? -0.03 : -0.55) * handW * 0.98 + (1.5 - fi) * 0.003) * fingR, len = 0.09 * FL[fi] * fingR, w = FW[fi] * fingR;
      const spread = (1.5 - fi) * 0.085;
      const segs = [[0.014, 1.0, 0.5, 0.0], [0.045, 0.94, 0.5, 0.5], [0.068, 0.86, 0, 1], [0.085, 0.74, 0, 1]];
      let prev = base;
      for (const [d, sc, w1f, w2f] of segs) {
        const dd = d * FL[fi] * fingR, yy = -0.094 * 1 - dd * 1.0, zz = zc + Math.sin(spread) * dd;
        const knuckle = d < 0.02 ? 0.0032 : d < 0.05 ? 0.0018 : d < 0.07 ? 0.0008 : 0; const r = [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([a, b]) => { const tw = a > 0 ? 0.86 : 0.8; const i = add(xf(HA, s * (a * w * tw * sc * 1.07 + (a > 0 ? knuckle : -0.0006)), yy, zz + b * w * sc * 1.07), 1, 0.57 + 0.094 + dd, Math.atan2(b, a), s, 1); const wf2 = w2f, wf1 = w1f; wset(V[i], SIDE('hand', s), Math.max(0, 1 - wf1 - wf2) * (d < 0.02 ? 1 : 0), SIDE('fing1', s), d < 0.02 ? wf1 : 1 - wf2, SIDE('fing2', s), wf2); return i; });
        // normalise the weights of this ring
        for (const i of r) { const v = V[i]; let tot = 0; for (let b = 0; b < NB; b++) tot += v[OW + b]; if (tot > 0) for (let b = 0; b < NB; b++) v[OW + b] /= tot; }
        for (let m = 0; m < 4; m++) quad(prev[m], prev[(m + 1) % 4], r[(m + 1) % 4], r[m]);
        prev = r; void len;
      }
      quad(prev[0], prev[1], prev[2], prev[3]);
    }
    // thumb from the palm side, between the wrist ring and the mid-palm ring
    {
      const w0 = pr[1], w1 = pr[2]; const base = [w0[0], w1[0], w1[9], w0[9]];
      const c0 = [0, 0, 0]; for (const i of base) { c0[0] += V[i][0] / 4; c0[1] += V[i][1] / 4; c0[2] += V[i][2] / 4; }
      const dir = xd(HA, s * -0.5, -0.85, 0.16), dl = Math.hypot(...dir); dir[0] /= dl; dir[1] /= dl; dir[2] /= dl;
      // frame across the thumb: u = hand z (thumb width), v = dir x u
      const ux = xd(HA, 0, 0, 1), vx = [dir[1] * ux[2] - dir[2] * ux[1], dir[2] * ux[0] - dir[0] * ux[2], dir[0] * ux[1] - dir[1] * ux[0]];
      const TS = [[0.018, 0.0122], [0.037, 0.0115], [0.055, 0.0102], [0.068, 0.0086]];
      let prev = base;
      const order = base.map((i) => { const v = V[i], d = [v[0] - c0[0], v[1] - c0[1], v[2] - c0[2]]; return Math.atan2(d[0] * vx[0] + d[1] * vx[1] + d[2] * vx[2], d[0] * ux[0] + d[1] * ux[1] + d[2] * ux[2]); });
      for (const [d, r0] of TS) {
        const r = order.map((a) => { const rr = r0 * fingR * 1.07, c = Math.cos(a) * 1.0, sn = Math.sin(a) * 0.85; const p = [c0[0] + dir[0] * d + (ux[0] * c + vx[0] * sn) * rr, c0[1] + dir[1] * d + (ux[1] * c + vx[1] * sn) * rr, c0[2] + dir[2] * d + (ux[2] * c + vx[2] * sn) * rr]; const i = add(p, 1, 0.6 + d, a, s, 1); wset(V[i], SIDE('hand', s), d < 0.03 ? 0.5 : 0, SIDE('thumb', s), d < 0.03 ? 0.5 : 1); return i; });
        for (let m = 0; m < 4; m++) quad(prev[m], prev[(m + 1) % 4], r[(m + 1) % 4], r[m]);
        prev = r;
      }
      quad(prev[0], prev[1], prev[2], prev[3]);
      // the thumb replaces that palm face: remove it
      const kx = (f) => f.length === 4 && base.every((i) => f.includes(i));
      const fi = F.findIndex(kx); if (fi >= 0) F.splice(fi, 1);
    }
  }
  // ---- legs
  const LEG = [ // [t, rLat, rFront, rBack, zOff]
    [0.1, 0.086, 0.088, 0.088, 0.004], [0.21, 0.077, 0.081, 0.078, 0.006], [0.32, 0.066, 0.07, 0.066, 0.004], [0.4, 0.056, 0.058, 0.056, 0.002],
    [0.45, 0.052, 0.057, 0.05, 0.004], [0.5, 0.05, 0.05, 0.054, -0.002], [0.57, 0.05, 0.044, 0.064, -0.006], [0.66, 0.045, 0.04, 0.056, -0.006],
    [0.76, 0.036, 0.034, 0.042, -0.002], [0.83, 0.033, 0.032, 0.036, 0], [0.865, 0.031, 0.032, 0.034, 0.002], [0.9, 0.03, 0.036, 0.033, 0.012],
  ];
  const CL = 1.08;
  for (const s of [1, -1]) {
    const r0 = torso[0], kL = (kk) => (s > 0 ? kk : 14 - kk);
    const top = [r0[0], r0[kL(1)], r0[kL(2)], r0[kL(3)], r0[kL(4)], r0[kL(5)], r0[kL(6)], r0[7], CM];
    const TH = bm(SIDE('thigh', s)), inv = new Float32Array(16); mInvRigid(inv, TH);
    let ang = top.map((i) => { const p = xf(inv, V[i][0], V[i][1], V[i][2]); return Math.atan2(p[2], p[0] * s); });
    let Tp = top.slice();
    { let inc = 0; for (let i = 0; i < 9; i++) { let d = ang[(i + 1) % 9] - ang[i]; d = Math.atan2(Math.sin(d), Math.cos(d)); inc += d; } if (inc > 0) { Tp = Tp.reverse(); ang = ang.reverse(); } }
    const unw = [ang[0]]; for (let i = 1; i < 9; i++) { let a = ang[i]; while (a > unw[i - 1]) a -= 2 * Math.PI; unw.push(a); }
    const uni = unw.map((_, m) => unw[0] - m * 2 * Math.PI / 9);
    const rings = [Tp];
    for (const [t, rl, rf, rb, zo] of LEG) {
      const sb = sm(0.08, 0.34, t), r = [];
      for (let m = 0; m < 9; m++) {
        const a = lerp(unw[m], uni[m], sb), c = Math.cos(a), sn = Math.sin(a), k = CL * (1 + 0.16 * fat * (1 - sm(0.4, 0.8, t))) * L(1, t < 0.4 ? 1.0 : 0.92);
        const p = xf(TH, s * (rl * k * c), -t, zo + (sn >= 0 ? rf : rb) * k * sn);
        const i = add(p, 2, t, a, s);
        const kn = sm(0.4, 0.5, t), an = sm(0.82, 0.9, t);
        wset(V[i], SIDE('thigh', s), (1 - kn) * (1 - sm(0.06, 0.12, t) * 0) - 0.1 * (1 - sm(0.06, 0.14, t)), BN.pelvis, 0.1 * (1 - sm(0.06, 0.14, t)), SIDE('shin', s), kn * (1 - an), SIDE('foot', s), kn * an);
        r.push(i);
      }
      rings.push(r);
    }
    for (let j = 0; j < rings.length - 1; j++) for (let m = 0; m < 9; m++) quad(rings[j][m], rings[j][(m + 1) % 9], rings[j + 1][(m + 1) % 9], rings[j + 1][m]);
  }
  return { V, F };
}

// =====================================================================================================
// the head: a signed-distance sculpture sampled on a face-dense (azimuth, elevation) grid
// =====================================================================================================
const HC = [0, 0.058, -0.006]; // ray origin inside the skull (head frame)
const smin = (a, b, k) => { const h = clamp(0.5 + 0.5 * (b - a) / k, 0, 1); return lerp(b, a, h) - k * h * (1 - h); };
const smax = (a, b, k) => -smin(-a, -b, k);
const ell = (x, y, z, cx, cy, cz, rx, ry, rz) => { const px = (x - cx) / rx, py = (y - cy) / ry, pz = (z - cz) / rz, k0 = Math.sqrt(px * px + py * py + pz * pz), qx = px / rx, qy = py / ry, qz = pz / rz, k1 = Math.sqrt(qx * qx + qy * qy + qz * qz); return k1 > 1e-9 ? k0 * (k0 - 1) / k1 : -Math.min(rx, ry, rz); };
function capsule(x, y, z, ax, ay, az, bx, by, bz, ra, rb) { const pax = x - ax, pay = y - ay, paz = z - az, bax = bx - ax, bay = by - ay, baz = bz - az; const h = clamp((pax * bax + pay * bay + paz * baz) / (bax * bax + bay * bay + baz * baz), 0, 1); const qx = pax - bax * h, qy = pay - bay * h, qz = paz - baz * h; return Math.sqrt(qx * qx + qy * qy + qz * qz) - lerp(ra, rb, h); }
// a feature only matters when it can come within k of the current distance
const near = (x, y, z, cx, cy, cz, r, d, k) => { const dx = x - cx, dy = y - cy, dz = z - cz, l = r + d + k; return d + k > -r && dx * dx + dy * dy + dz * dz < l * l; };
// eye opening (left eye; x relative to the eye centre, positive outward)
export function lidCurves(dx) { const w = 0.0146, u = clamp(dx / w, -1, 1), m = 1 - u * u; return { up: 0.0044 * Math.pow(Math.max(0, m), 0.65) * (1 - 0.22 * u) + 0.0004, lo: -0.0038 * Math.pow(Math.max(0, m), 0.9) * (1 + 0.12 * u) - 0.0003 }; }
// H: head shape parameters { fem, fat, jaw, nose, open }
function headSDF(x, y, z, H) {
  const fem = H.fem, fat = H.fat, ax = Math.abs(x);
  // cranium
  let d = ell(ax, y, z, 0, 0.091 - 0.003 * fem, -0.013, 0.0775 - 0.004 * fem + 0.003 * fat, 0.099 - 0.004 * fem, 0.097 - 0.004 * fem);
  if (y > 0.1) d = smin(d, ell(ax, y, z, 0, 0.13, -0.03, 0.07 - 0.004 * fem, 0.06, 0.08), 0.02); // fuller crown
  // face mass (maxilla and mandible), the dental arch around the mouth, jaw angles and chin
  const jw = 0.037 - 0.008 * fem + 0.006 * H.jaw + 0.004 * fat;
  d = smin(d, ell(ax, y, z, 0, 0.038 + 0.003 * fem, 0.012, 0.066 - 0.006 * fem + 0.004 * fat, 0.06 - 0.004 * fem, 0.076 - 0.004 * fem), 0.045);
  if (near(ax, y, z, 0.042, 0.036, 0.048, 0.03, d, 0.025)) d = smin(d, ell(ax, y, z, 0.04, 0.04, 0.044, 0.021 + 0.003 * fat, 0.025, 0.027), 0.022); // cheeks
  if (near(ax, y, z, 0, 0.016, 0.05, 0.045, d, 0.02)) d = smin(d, ell(ax, y, z, 0, 0.017, 0.05, 0.031 - 0.002 * fem, 0.026, 0.039), 0.02);
  if (near(ax, y, z, jw, -0.002, -0.01, 0.05, d, 0.025)) d = smin(d, ell(ax, y, z, jw, -0.003 + 0.003 * fem, -0.01, 0.021 - 0.003 * fem + 0.004 * fat, 0.029 - 0.003 * fem, 0.045), 0.025);
  if (near(ax, y, z, 0, -0.016, 0.068, 0.025, d, 0.02)) d = smin(d, ell(ax, y, z, 0, -0.016 - 0.002 * H.jaw + 0.004 * fem, 0.067 - 0.004 * fem, 0.019 - 0.002 * fem + 0.004 * H.jaw, 0.018 - 0.002 * fem, 0.019), 0.022);
  // cheekbones; fuller cheeks on heavier faces
  if (near(ax, y, z, 0.05, 0.068, 0.046, 0.026, d, 0.02)) d = smin(d, ell(ax, y, z, 0.05 - 0.002 * fem, 0.068 + 0.003 * fem, 0.046 + 0.002 * fem, 0.022, 0.0135, 0.024), 0.02);
  if (fat > 0.01 && near(ax, y, z, 0.042, 0.03, 0.05, 0.032, d, 0.03)) d = smin(d, ell(ax, y, z, 0.042, 0.03, 0.05, 0.026, 0.027, 0.027), 0.02 * fat + 0.001);
  // brow ridge
  if (near(ax, y, z, 0.025, 0.103, 0.07, 0.04, d, 0.018)) d = smin(d, capsule(ax, y, z, 0, 0.103, 0.076, 0.048, 0.102, 0.063, 0.011 - 0.003 * fem, 0.009 - 0.002 * fem), 0.018);
  // a soft hollow for the eye, then the lids: a shell just outside the eyeball
  if (near(ax, y, z, 0.031, 0.087, 0.092, 0.021, -d, 0.014)) d = smax(d, -ell(ax, y, z, 0.031, 0.087, 0.092, 0.02, 0.0125, 0.019), 0.014);
  const ex = ax - FP.eye[0], ey = y - FP.eye[1], ez = z - FP.eye[2];
  if (ex * ex + ey * ey + ez * ez < 0.0012) {
    const lid = Math.sqrt(ex * ex + ey * ey + ez * ez) - (EYE_R + 0.0011);
    d = smin(d, lid, 0.005);
    if (H.open) { // the opening: a cut whose floor slopes down behind the eyeball, so the lid line is smooth
      const lc = lidCurves(ex), cut = Math.min(Math.min(ey - lc.lo, lc.up - ey), 0.0146 - Math.abs(ex));
      if (cut > 0 && ez > -0.006) d = Math.max(d, (z - (FP.eye[2] + EYE_R + 0.0011 - 3.2 * cut)) * 0.7);
    }
  }
  // nose: bridge, tip, wings and a fill under the tip so the rays see no overhang
  if (near(ax, y, z, 0, 0.065, 0.1, 0.045, d, 0.014)) {
    const nl = 1 + 0.15 * H.nose - 0.14 * fem, nw = 1 + 0.18 * H.nose - 0.14 * fem, ty = 0.041 - 0.004 * H.nose + 0.002 * fem, tz = 0.092 + 0.012 * nl;
    d = smin(d, capsule(ax, y, z, 0, 0.097, 0.083, 0, ty + 0.007, tz - 0.0045, 0.0076 * nw, 0.0082 * nw), 0.012);
    d = smin(d, ell(ax, y, z, 0, ty, tz - 0.0062, 0.008 * nw, 0.0078, 0.0088), 0.009);
    d = smin(d, ell(ax, y, z, 0.0098 * nw, 0.0378 + 0.001 * fem, 0.0925 + 0.004 * nl, 0.0068 * nw, 0.0068, 0.0082), 0.006);
    d = smin(d, ell(ax, y, z, 0, 0.032 + 0.0015 * fem, 0.094 + 0.004 * nl, 0.0095 * nw, 0.0055, 0.011), 0.007);
  }
  // lips
  if (near(ax, y, z, 0, 0.007, 0.086, 0.03, d, 0.006)) {
    const lp = 1 + 0.1 * fem;
    d = smin(d, ell(ax, y, z, 0, 0.0138, 0.0852, 0.0212 - 0.001 * fem, 0.0054 * lp, 0.0082 * lp), 0.0045);
    d = smin(d, ell(ax, y, z, 0, 0.0006, 0.0834, 0.0192 - 0.001 * fem, 0.0064 * lp, 0.0085 * lp), 0.0045);
  }
  // neck behind and below
  d = smin(d, capsule(x, y, z, 0, -0.14, -0.004, 0, 0.03, -0.024, 0.0575 * (1 + 0.14 * fat) * (1 - 0.13 * fem), 0.05), 0.03);
  if (fat > 0.01) d = smin(d, ell(ax, y, z, 0, -0.03, 0.035, 0.045, 0.022, 0.035), 0.025 * fat + 0.001); // under the chin
  return d;
}
function rayHead(dx, dy, dz, H, t0 = 0.165) { // outermost surface crossing walking in from outside
  let t = t0, prev = headSDF(HC[0] + dx * t, HC[1] + dy * t, HC[2] + dz * t, H);
  if (prev < 0 && t0 < 0.165) return rayHead(dx, dy, dz, H);
  for (let i = 0; i < 300 && t > 0.004; i++) {
    const tn = t - clamp(Math.abs(prev) * 0.85, 0.0012, 0.012);
    const v = headSDF(HC[0] + dx * tn, HC[1] + dy * tn, HC[2] + dz * tn, H);
    if (v < 0) { let a = tn, b = t; for (let j = 0; j < 15; j++) { const m = (a + b) / 2; if (headSDF(HC[0] + dx * m, HC[1] + dy * m, HC[2] + dz * m, H) < 0) a = m; else b = m; } return (a + b) / 2; }
    t = tn; prev = v;
  }
  return t;
}
// azimuth distribution: dense across the face
function azimuths(n, front = 2.6) {
  const N = 2000, cum = [0];
  for (let i = 1; i <= N; i++) { const a = -Math.PI + (i - 0.5) / N * 2 * Math.PI, g = 1 + (front - 1) * Math.exp(-((a / 0.95) ** 2)) + 0.6 * Math.exp(-(((Math.abs(a) - 1.55) / 0.35) ** 2)); cum.push(cum[i - 1] + g); }
  const out = []; let j = 0;
  for (let c = 0; c < n; c++) { const target = (c / n) * cum[N]; while (cum[j + 1] < target) j++; out.push(-Math.PI + (j + (target - cum[j]) / (cum[j + 1] - cum[j])) / N * 2 * Math.PI); }
  return out; // ascending from -PI
}
function elevations(n, phiMin, detail = 1) {
  const N = 2000, cum = [0], lo = phiMin, hi = Math.PI / 2;
  for (let i = 1; i <= N; i++) { const p = lo + (i - 0.5) / N * (hi - lo), g = 1 + detail * (1.6 * Math.exp(-(((p - 0.33) / 0.2) ** 2)) + 1.2 * Math.exp(-(((p + 0.42) / 0.22) ** 2)) + 0.8 * Math.exp(-(((p - 0.05) / 0.2) ** 2))) - 0.45 * sm(0.75, 1.4, p); cum.push(cum[i - 1] + g); }
  const out = []; let j = 0;
  for (let r = 0; r < n; r++) { const target = (r / (n - 1)) * cum[N]; while (j < N - 1 && cum[j + 1] < target) j++; out.push(lo + (j + (target - cum[j]) / (cum[j + 1] - cum[j] || 1)) / N * (hi - lo)); }
  return out;
}

// head grid stitched to the body's neck loop. Rows run from just above the seam to the crown pole.
// Returns head vertices (attribute vectors with .hl head-local base position, .extra face-shape deltas) and faces.
function headGrid(neckLoop, bodyV, nCols, nRows, detail, open, variants) {
  const TAU = 2 * Math.PI;
  const az = azimuths(nCols, detail > 0.5 ? 2.8 : 1.7);
  const nLow = detail > 0.5 ? 7 : detail > 0.2 ? 3 : 2;
  const el = elevations(nRows - nLow, -0.7, detail);
  const base = bodyV.length, V = [], F = [], dup = [];
  const headBase = [0, SK.pelvY + SK.neckY + SK.headY, 0];
  const H0 = variants[0];
  let lastT = 0.165; const colT = new Float32Array(nCols).fill(0.165); let curC = -1;
  const hit = (th, ph, Hs) => { const c = Math.cos(ph), dx = Math.sin(th) * c, dy = Math.sin(ph), dz = Math.cos(th) * c; const t = rayHead(dx, dy, dz, Hs, Hs === H0 ? (curC >= 0 ? Math.min(0.165, colT[curC] + 0.022) : 0.165) : Math.min(0.165, lastT + 0.02)); if (Hs === H0) { lastT = t; if (curC >= 0) colT[curC] = t; } return [HC[0] + dx * t, HC[1] + dy * t, HC[2] + dz * t]; };
  const hitAll = (th, ph) => { const out = []; for (let k = 0; k < variants.length; k++) out.push(k === 3 ? out[0].slice() : hit(th, ph, variants[k])); return out; };
  // seam height (head-local) by azimuth
  const lp = neckLoop.map((i) => ({ a: Math.atan2(bodyV[i][0], bodyV[i][2] + 0.005), y: bodyV[i][1] - headBase[1] })).sort((p, q) => p.a - q.a);
  const seamY = (th) => { for (let i = 0; i < lp.length; i++) { const p = lp[i], q = lp[(i + 1) % lp.length]; let qa = q.a; if (i === lp.length - 1) qa += TAU; let t = th; if (t < p.a) t += TAU; if (t >= p.a && t <= qa) return lerp(p.y, q.y, (t - p.a) / (qa - p.a || 1)); } return lp[0].y; };
  const phStart = az.map((th, c) => { const target = seamY(th) + (detail > 0.5 ? 0.009 : 0.012); let lo = -1.5, hi = el[0]; for (let k = 0; k < 24; k++) { const m = (lo + hi) / 2; if (hit(th, m, H0)[1] < target) lo = m; else hi = m; } return Math.min((lo + hi) / 2, el[0] - 0.012); });
  const lipPhi = Math.atan2(0.0075 - HC[1], 0.098 - HC[2]);
  let mRow = -1; if (open) { let bd = 9; el.forEach((p, i) => { if (Math.abs(p - lipPhi) < bd) { bd = Math.abs(p - lipPhi); mRow = i; } }); el[mRow] = lipPhi; }
  const mk = (pts, th, kind) => {
    const v = newV();
    for (let k = 0; k < NM; k++) { const p = pts[k]; v[k * 3] = p[0] + headBase[0]; v[k * 3 + 1] = p[1] + headBase[1]; v[k * 3 + 2] = p[2] + headBase[2]; }
    v.extra = pts.slice(NM).map((p) => [p[0] - pts[0][0], p[1] - pts[0][1], p[2] - pts[0][2]]);
    v.hl = pts[0].slice(); v.kind = kind;
    v[OA] = 0; v[OA + 2] = Math.cos(th); v[OA + 3] = Math.sin(th); v[OA + 4] = pts[0][0] >= 0 ? 1 : -1; v[OA + 6] = 1;
    V.push(v); return v;
  };
  const rowsOut = [];
  const total = nLow + el.length;
  for (let r = 0; r < total; r++) {
    if (r === total - 1) { const v = mk(variants.map((Hs) => hit(0, Math.PI / 2 - 1e-4, Hs)), 0, 0); faceWeights(v.hl, 0, v); rowsOut.push([v]); break; }
    const gi = r - nLow;
    const row = az.map((th, c) => { const ph = gi >= 0 ? el[gi] : lerp(phStart[c], el[0], r / nLow); curC = c; const v = mk(hitAll(th, ph), th, 0); curC = -1; return v; });
    if (gi === mRow) { // the lip line: lower-lip edge, mouth interior and upper-lip edge share the line when closed
      const lower = [], inner = [];
      row.forEach((up, c) => {
        const hl = up.hl, k = (1 - sm(0.0165, 0.0245, Math.abs(hl[0]))) * (hl[2] > 0.06 ? 1 : 0);
        const ptsOf = (dz, sx) => [0, 1, 2, 3, 4, 5].map((vi) => { const p = vi < NM ? [up[vi * 3] - headBase[0], up[vi * 3 + 1] - headBase[1], up[vi * 3 + 2] - headBase[2]] : [hl[0] + up.extra[vi - NM][0], hl[1] + up.extra[vi - NM][1], hl[2] + up.extra[vi - NM][2]]; return [p[0] * (1 - sx), p[1], p[2] - dz]; });
        const lo = mk(ptsOf(0, 0), az[c], 3), inB = mk(ptsOf(0.013 * k, 0.1 * k), az[c], 2), inT = mk(ptsOf(0.013 * k, 0.1 * k), az[c], 2);
        // weights: the upper lip and the top of the mouth ride the skull, the lower lip and the bottom of it the jaw;
        // when the jaw drops the two inner rows part and show the dark back of the mouth. Identical outside the mouth.
        const wu = newV(), wl = newV(); faceWeights(hl, 1, wu); faceWeights(hl, 3, wl);
        for (let b = 0; b < NB; b++) { const u = wu[OW + b], l = wl[OW + b]; up[OW + b] = u; lo[OW + b] = lerp(u, l, k); inB[OW + b] = lerp(u, l, k); inT[OW + b] = u; }
        lo.mouth = 0; inB.mouth = k; inT.mouth = k; up.mouth = 0;
        lower.push(lo); inner.push([inB, inT]); dup.push([up, lo, k]);
      });
      rowsOut.push(lower, inner.map((x) => x[0]), inner.map((x) => x[1]), row);
    } else { for (const v of row) faceWeights(v.hl, 0, v); rowsOut.push(row); }
  }
  // ambient occlusion baked from the distance field (eye sockets, nostrils, mouth corners, under the brow)
  if (detail > 0.2) {
    const Hs = { ...H0, open: false };
    for (const v of V) {
      const p = v.hl, e = 0.0008;
      let gx = headSDF(p[0] + e, p[1], p[2], Hs) - headSDF(p[0] - e, p[1], p[2], Hs), gy = headSDF(p[0], p[1] + e, p[2], Hs) - headSDF(p[0], p[1] - e, p[2], Hs), gz = headSDF(p[0], p[1], p[2] + e, Hs) - headSDF(p[0], p[1], p[2] - e, Hs);
      const gl = Math.hypot(gx, gy, gz) || 1; gx /= gl; gy /= gl; gz /= gl;
      let occ = 0, w = 0.5;
      for (let i = 1; i <= 5; i++) { const hh = 0.0035 * i; occ += w * Math.max(0, hh - headSDF(p[0] + gx * hh, p[1] + gy * hh, p[2] + gz * hh, Hs)); w *= 0.6; }
      v.ao = clamp(occ * 95, 0, 1);
    }
  }
  // indices
  const idxOf = new Map(); V.forEach((v, i) => idxOf.set(v, base + i));
  const ix = (v) => idxOf.get(v);
  const loopAng = neckLoop.map((i) => Math.atan2(bodyV[i][0], bodyV[i][2] + 0.005));
  let L = neckLoop.slice(), LA = loopAng.slice();
  { let inc = 0; for (let i = 0; i < L.length; i++) { let d = LA[(i + 1) % L.length] - LA[i]; d = Math.atan2(Math.sin(d), Math.cos(d)); inc += d; } if (inc < 0) { L.reverse(); LA.reverse(); } }
  zipper(F, L, LA, rowsOut[0].map(ix), az);
  for (let r = 0; r < rowsOut.length - 1; r++) {
    const A = rowsOut[r].map(ix), B = rowsOut[r + 1].map(ix);
    if (B.length === 1) { for (let c = 0; c < A.length; c++) F.push([A[c], A[(c + 1) % A.length], B[0]]); continue; }
    for (let c = 0; c < A.length; c++) F.push([A[c], A[(c + 1) % A.length], B[(c + 1) % B.length], B[c]]);
  }
  return { V, F, headBase, dup: dup.map(([u, l, k]) => [ix(u), ix(l), k]) };
}
function zipper(F, A, aAng, B, bAng) {
  const TAU = 2 * Math.PI, n = A.length, m = B.length, b0 = bAng[0];
  const Bu = []; for (let j = 0; j <= m; j++) { let a = j === m ? b0 + TAU : bAng[j]; while (a < b0 - 1e-9) a += TAU; if (j > 0 && j < m) while (a < Bu[j - 1]) a += TAU; Bu.push(a); }
  let ia = 0, bestD = 99; for (let i = 0; i < n; i++) { const d = (((b0 - aAng[i]) % TAU) + TAU) % TAU; if (d < bestD) { bestD = d; ia = i; } }
  const Au = []; for (let i = 0; i <= n; i++) { let a = aAng[(ia + i) % n]; if (i === 0) { a = b0 - bestD; } else { while (a < Au[i - 1]) a += TAU; } if (i === n) a = Au[0] + TAU; Au.push(a); }
  let i = 0, j = 0;
  while (i < n || j < m) {
    if (j >= m || (i < n && Au[i + 1] <= Bu[j + 1])) { F.push([A[(ia + i) % n], A[(ia + i + 1) % n], B[j % m]]); i++; }
    else { F.push([A[(ia + i) % n], B[(j + 1) % m], B[j % m]]); j++; }
  }
}
// face rig weights for a head vertex (head-local bind position p, left/right by sign of x)
export function faceWeights(p, kind, out) {
  const s = p[0] >= 0 ? 1 : -1, ax = Math.abs(p[0]), y = p[1], z = p[2];
  const g = (cx, cy, cz, r) => Math.exp(-(((ax - cx) ** 2 + (y - cy) ** 2 + (z - cz) ** 2) / (r * r)));
  let wJaw = 0;
  // jaw: everything below the lip line at the front, fading toward the ears and the neck
  if (kind === 3 || (y < 0.0075 && kind !== 1)) {
    const front = sm(-0.04, 0.03, z), below = kind === 3 ? 1 : sm(0.0082, 0.0068, y), neck = sm(-0.045, -0.012, y);
    wJaw = front * below * (0.25 + 0.75 * sm(0.07, 0.03, ax)) * neck;
  }
  if (kind === 2) wJaw = 0.5;
  const corner = g(FP.corner[0], FP.corner[1], FP.corner[2], 0.015) * (z > 0.05 ? 1 : 0);
  const cheek = g(FP.cheek[0], FP.cheek[1], FP.cheek[2], 0.02) * 0.7 * (1 - corner);
  const browZone = sm(0.093, 0.1, y) * sm(0.135, 0.112, y) * sm(0.05, 0.075, z);
  const bIn = browZone * Math.exp(-(((ax - FP.browIn[0]) / 0.018) ** 2)), bOut = browZone * Math.exp(-(((ax - FP.browOut[0]) / 0.02) ** 2));
  // upper lid: on the lid shell above the opening, or inside the upper half of the opening
  const ex = ax - FP.eye[0], ey = y - FP.eye[1], ez = z - FP.eye[2], er = Math.hypot(ex, ey, ez);
  let lid = 0; if (er < EYE_R + 0.004 && ez > -0.004) { const lc = lidCurves(ex); if (ey > lc.lo * 0.2) lid = sm(lc.up + 0.0075, lc.up + 0.0025, ey) * sm(0.0175, 0.0145, Math.abs(ex)); }
  let rest = 1 - wJaw;
  const take = (b, w) => { w = Math.min(w, rest); if (w > 0) { out[OW + b] += w; rest -= w; } };
  take(s > 0 ? BN.lidL : BN.lidR, lid);
  take(s > 0 ? BN.cornerL : BN.cornerR, corner * (kind === 3 ? 0.6 : 1) * 0.9);
  take(s > 0 ? BN.cheekL : BN.cheekR, cheek);
  take(s > 0 ? BN.browInL : BN.browInR, bIn * 0.9);
  take(s > 0 ? BN.browOutL : BN.browOutR, bOut * 0.9);
  out[OW + BN.jaw] += wJaw;
  // neck / head split
  const nk = sm(-0.03, -0.08, y) * sm(0.02, -0.03, z + 0.03 * sm(0.0, -0.05, y)), hn = sm(-0.11, -0.06, y);
  out[OW + BN.neck] += rest * Math.max(nk, 1 - hn); out[OW + BN.head] += rest * (1 - Math.max(nk, 1 - hn));
}

// ---- eyes, teeth, ears, shoes: small closed parts merged into the body geometry
function sphereParts(V, F, cx, cy, cz, r, nu, nv, fn) { // fn(v, u, w, p) assigns attrs
  const s0 = V.length;
  for (let j = 0; j <= nv; j++) for (let i = 0; i < nu; i++) { const a = j / nv * Math.PI, b = i / nu * 2 * Math.PI; const p = [cx + r * Math.sin(a) * Math.sin(b), cy + r * Math.sin(a) * Math.cos(b), cz + r * Math.cos(a)]; const v = newV(); fn(v, i / nu, j / nv, p); V.push(v); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = s0 + j * nu + i, b = s0 + j * nu + (i + 1) % nu, c = s0 + (j + 1) * nu + (i + 1) % nu, d = s0 + (j + 1) * nu + i; F.push([a, d, c, b]); }
}

// =====================================================================================================
// assembly
// =====================================================================================================
// morph slot order for positions: 0 base male, 1 female, 2 heavy, 3 belly; head-only extras: 4 jaw, 5 nose
const SHAPES = [{ fem: 0, fat: 0, belly: 0 }, { fem: 1, fat: 0, belly: 0 }, { fem: 0, fat: 1, belly: 0 }, { fem: 0, fat: 0, belly: 1 }];
function headVariants(open) { return [...SHAPES.map((s) => ({ fem: s.fem, fat: s.fat, jaw: 0, nose: 0, open })), { fem: 0, fat: 0, jaw: 1, nose: 0, open }, { fem: 0, fat: 0, jaw: 0, nose: 1, open }]; }

// parts (eyes, teeth, ears, shoes) are separate shells merged into the body geometry
function addPart(M, verts, faces, part) {
  // orient by majority vote against the part centroid
  let cx = 0, cy = 0, cz = 0; for (const v of verts) { cx += v[0]; cy += v[1]; cz += v[2]; } cx /= verts.length; cy /= verts.length; cz /= verts.length;
  let vote = 0;
  for (const f of faces) { const a = verts[f[0]], b = verts[f[1]], c = verts[f[2]]; const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2]; const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; vote += Math.sign(nx * (a[0] - cx) + ny * (a[1] - cy) + nz * (a[2] - cz)); }
  const flip = vote < 0, base = M.V.length;
  for (const v of verts) { M.V.push(v); M.extra.push(null); M.partOf.set(M.V.length - 1, part); }
  for (const f of faces) { const g = f.map((i) => i + base); if (flip) g.reverse(); M.F.push(g); }
}
const setPos = (v, p) => { for (let k = 0; k < NM; k++) { v[k * 3] = p[0]; v[k * 3 + 1] = p[1]; v[k * 3 + 2] = p[2]; } };
function gridFaces(faces, s0, nu, nv, wrap) { const cols = wrap ? nu : nu + 1; for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = s0 + j * cols + i, b = s0 + j * cols + (wrap ? (i + 1) % nu : i + 1), c = b + cols, d = a + cols; faces.push([a, b, c, d]); } }

// detail tiers: 'hero' (close-ups), 'near', 'mid', 'far'
export const TIERS = {
  hero: { cc: 2, fingers: true, cols: 92, rows: 86, detail: 1, open: true, ears: 2, shoe: 18 },
  near: { cc: 1, fingers: true, cols: 68, rows: 60, detail: 1, open: true, ears: 2, shoe: 14 },
  mid: { cc: 0, fingers: false, cols: 30, rows: 20, detail: 0.4, open: false, ears: 1, shoe: 10 },
  far: { cc: 0, fingers: false, cols: 16, rows: 11, detail: 0, open: false, ears: 0, shoe: 6 },
};
const CAGES = new Map(); // subdivision histories per cage kind, shared by the tiers
function cageHistory(fingers) {
  let h = CAGES.get(fingers); if (h) return h;
  const cages = SHAPES.map((sh) => bodyCage(sh.fem, sh.fat, sh.belly, fingers));
  const V0 = cages[0].V.map((v, i) => { const o = new Float64Array(K); o.set(v); for (let m = 1; m < NM; m++) { const u = cages[m].V[i]; o[m * 3] = u[0]; o[m * 3 + 1] = u[1]; o[m * 3 + 2] = u[2]; } return o; });
  const F0 = cages[0].F.map((f) => f.slice()); orient(V0, F0);
  h = [{ V: V0, F: F0 }]; for (let l = 0; l < 2; l++) h.push(subdivide(h[l].V, h[l].F, K));
  CAGES.set(fingers, h); return h;
}
export function buildBody(tierName) {
  const T = typeof tierName === 'string' ? TIERS[tierName] : TIERS[['near', 'mid', 'far'][tierName] || 'near'];
  const lod = T.open ? 0 : T.cc > 0 ? 1 : 2;
  const hist = cageHistory(T.fingers), top = hist[T.cc], fine = hist[2];
  // coarse topology, positions pulled to the smooth surface (vertex points keep their indices across levels)
  let V = top.V.map((v, i) => { const o = new Float64Array(K); o.set(v); const f = fine.V[i]; for (let k = 0; k < NM * 3; k++) o[k] = f[k]; return o; });
  let F = top.F.map((f) => f.slice());
  const loops = boundaryLoops(F); let neck = null, ny = -9;
  for (const Lp of loops) { const y = Lp.reduce((a, i) => a + V[i][1], 0) / Lp.length; if (y > ny) { ny = y; neck = Lp; } }
  const open = T.open;
  const HG = headGrid(neck, V, T.cols, T.rows, T.detail, open, headVariants(open));
  const nBody = V.length, extra = new Array(nBody).fill(null);
  for (const v of HG.V) { V.push(v); extra.push(v.extra); }
  for (const f of HG.F) F.push(f);
  orient(V, F); // body and head as one surface
  const M = { V, F, extra, partOf: new Map() };
  const hb = HG.headBase;
  if (T.open) {
    for (const s of [1, -1]) { // eyeballs; uv = (polar angle from the gaze axis / pi, azimuth / 2pi)
      const verts = [], faces = [], nu = T.cc > 1 ? 22 : 14, nv = T.cc > 1 ? 16 : 10, c = [s * FP.eye[0], FP.eye[1] + hb[1], FP.eye[2]];
      for (let j = 0; j <= nv; j++) for (let i = 0; i < nu; i++) {
        const a = j / nv * Math.PI, b = i / nu * 2 * Math.PI, bulge = a < 0.56 ? 1 + 0.075 * Math.cos(a / 0.56 * Math.PI / 2) : 1;
        const v = newV(); setPos(v, [c[0] + EYE_R * bulge * Math.sin(a) * Math.sin(b), c[1] + EYE_R * bulge * Math.sin(a) * Math.cos(b), c[2] + EYE_R * bulge * Math.cos(a)]);
        v[OW + (s > 0 ? BN.eyeL : BN.eyeR)] = 1; v[OA + 4] = s; v[OA + 6] = 1; v.uv = [j / nv, i / nu]; verts.push(v);
      }
      gridFaces(faces, 0, nu, nv, true);
      addPart(M, verts, faces, 2);
    }
    for (const lower of [0, 1]) { // teeth: arcs behind the lips (upper on the skull, lower on the jaw)
      const verts = [], faces = [], nu = 16, nv = 3;
      for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
        const a = (i / nu - 0.5) * 1.8, r = 0.0232, f = j / nv, y = lower ? lerp(-0.0004, -0.0088, f) : lerp(0.0114, 0.0032, f), inset = (j === 0 ? 0.0025 : 0) + (j === nv ? 0.0008 : 0);
        const v = newV(); setPos(v, [Math.sin(a) * (r - inset), y + hb[1], 0.0585 + Math.cos(a) * (r - inset)]);
        v[OW + (lower ? BN.jaw : BN.head)] = 1; v[OA + 6] = 1; v.uv = [i / nu, f]; verts.push(v);
      }
      gridFaces(faces, 0, nu, nv, false);
      addPart(M, verts, faces, 4);
    }
  }
  if (T.ears) {
    for (const s of [1, -1]) { // ears: a cupped disc with a rolled rim, closed behind
      const verts = [], faces = [], nu = T.ears > 1 ? 18 : 10, nv = T.ears > 1 ? 6 : 3;
      const ex0 = headPoint(s * Math.PI / 2, Math.atan2(0.066 - HC[1], 0.075), HEAD_SHAPES[0])[0] * s; // head surface at the ear
      const P = (rr, a) => {
        const ca = Math.cos(a), sa = Math.sin(a); // a = 0 top, PI/2 front
        const ry = 0.03 * (ca < 0 ? 0.9 : 1), rz = 0.0175 * (ca < -0.5 ? 0.85 : 1);
        const back = sm(0.3, -1, sa); // the free edge is at the back
        const rim = sm(0.78, 0.97, rr), bowl = Math.exp(-(((rr - 0.38) / 0.22) ** 2)) * sm(-0.2, 0.6, -ca * 0.3 + sa * 0.6 + 0.2);
        const lift = 0.0015 + (0.004 + 0.013 * back) * sm(0.1, 0.8, rr) - 0.0028 * bowl + 0.0018 * rim * (1 - sm(0.97, 1, rr) * 2.2);
        const ly = ca * ry * rr, lz = sa * rz * rr;
        return [s * (ex0 - 0.0015 + lift), 0.066 + ly, -0.014 + lz - ly * 0.22 - 0.005 * rr * back];
      };
      for (let j = 0; j <= nv; j++) for (let i = 0; i < nu; i++) { const p = P(j / nv, i / nu * 2 * Math.PI), v = newV(); setPos(v, [p[0], p[1] + hb[1], p[2]]); v[OW + BN.head] = 1; v[OA + 6] = 1; v[OA + 4] = s; v.hl = p; v.uv = [j / nv, i / nu]; verts.push(v); }
      gridFaces(faces, 0, nu, nv, true);
      const b0 = verts.length;
      for (let i = 0; i < nu; i++) { const p = P(0.96, i / nu * 2 * Math.PI); p[0] -= s * 0.0055; const v = newV(); setPos(v, [p[0], p[1] + hb[1], p[2]]); v[OW + BN.head] = 1; v[OA + 6] = 1; v[OA + 4] = s; v.hl = p; v.uv = [1, i / nu]; verts.push(v); }
      for (let i = 0; i < nu; i++) faces.push([nv * nu + i, nv * nu + (i + 1) % nu, b0 + (i + 1) % nu, b0 + i]);
      const ci = verts.length; { const p = [s * (ex0 - 0.004), 0.066, -0.016], v = newV(); setPos(v, [p[0], p[1] + hb[1], p[2]]); v[OW + BN.head] = 1; v[OA + 6] = 1; v[OA + 4] = s; v.hl = p; v.uv = [1, 0]; verts.push(v); }
      for (let i = 0; i < nu; i++) faces.push([b0 + i, b0 + (i + 1) % nu, ci]);
      addPart(M, verts, faces, 5);
    }
  }
  // shoes (part 6) and a shaft that is a boot leg or collapses into the collar (part 7)
  const BP = bindPose(0, 0);
  for (const s of [1, -1]) {
    const FT = BP.subarray(SIDE('foot', s) * 16, SIDE('foot', s) * 16 + 16), SH = BP.subarray(SIDE('shin', s) * 16, SIDE('shin', s) * 16 + 16);
    const nu = T.shoe;
    const PROF = [[-0.08, 0.018, 0.042], [-0.074, 0.035, 0.066], [-0.045, 0.043, 0.074], [0.0, 0.044, 0.062], [0.05, 0.047, 0.041], [0.1, 0.051, 0.031], [0.15, 0.05, 0.023], [0.185, 0.041, 0.017], [0.204, 0.021, 0.011]];
    const verts = [], faces = [], yb = -0.064;
    for (let j = 0; j < PROF.length; j++) {
      const [z, w, top] = PROF[j];
      for (let i = 0; i < nu; i++) {
        const a = i / nu * 2 * Math.PI, c = Math.cos(a), sn = Math.sin(a);
        const y = sn >= 0 ? lerp(yb + 0.013, yb + 0.013 + top, Math.pow(sn, 0.65)) : yb + 0.013 * (1 + sn * 0.98);
        const xx = s * w * Math.sign(c) * Math.pow(Math.abs(c), 0.6) * (sn < 0.1 ? 1.05 : 1);
        const v = newV(); setPos(v, xf(FT, xx, y, z));
        v[OW + SIDE('foot', s)] = 1; v[OA + 4] = s; v[OA] = 3; v.uv = [i / nu, j / (PROF.length - 1)]; v.sole = y - yb < 0.016 ? 1 : 0; v.yl = y - yb; verts.push(v);
      }
    }
    gridFaces(faces, 0, nu, PROF.length - 1, true);
    for (const j of [0, PROF.length - 1]) { // heel and toe caps
      const ci = verts.length, v = newV(); let sx = 0, sy = 0, sz = 0;
      for (let i = 0; i < nu; i++) { const u = verts[j * nu + i]; sx += u[0]; sy += u[1]; sz += u[2]; }
      setPos(v, [sx / nu, sy / nu, sz / nu]); v[OW + SIDE('foot', s)] = 1; v[OA] = 3; v[OA + 4] = s; v.uv = [0, j ? 1 : 0]; v.yl = 0.03; verts.push(v);
      for (let i = 0; i < nu; i++) faces.push(j ? [j * nu + i, j * nu + (i + 1) % nu, ci] : [(i + 1) % nu, i, ci]);
    }
    addPart(M, verts, faces, 6);
    const sv = [], sf = [], SHAFT = [[0.4, 0.046, 0.05], [0.37, 0.047, 0.051], [0.31, 0.048, 0.053], [0.25, 0.05, 0.055], [0.235, 0.051, 0.056]];
    for (let j = 0; j < SHAFT.length; j++) {
      const [t, rx, rz] = SHAFT[j];
      for (let i = 0; i < nu; i++) { const a = i / nu * 2 * Math.PI, v = newV(); setPos(v, xf(SH, s * rx * Math.cos(a), -t, 0.004 + rz * Math.sin(a))); const wf = j === 0 ? 0.65 : 0.05; v[OW + SIDE('foot', s)] = wf; v[OW + SIDE('shin', s)] = 1 - wf; v[OA] = 3; v[OA + 4] = s; v.uv = [i / nu, j / (SHAFT.length - 1)]; v.shaft = j; v.collapse = xf(SH, s * 0.046 * Math.cos(a), -0.4, 0.004 + 0.05 * Math.sin(a)); sv.push(v); }
    }
    gridFaces(sf, 0, nu, SHAFT.length - 1, true);
    addPart(M, sv, sf, 7);
  }
  return finish(M, HG.dup, nBody, lod);
}

// to a BufferGeometry: base positions, normals, morph deltas, skin indices / weights, body attributes
function finish(M, dup, nBody, lod) {
  const { V, F, extra, partOf } = M, n = V.length;
  const idx = [];
  for (const f of F) for (let j = 1; j < f.length - 1; j++) idx.push(f[0], f[j], f[j + 1]);
  const posOf = (m) => { const a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = V[i][m * 3]; a[i * 3 + 1] = V[i][m * 3 + 1]; a[i * 3 + 2] = V[i][m * 3 + 2]; } return a; };
  const normals = (P) => {
    const N = new Float32Array(n * 3);
    for (let t = 0; t < idx.length; t += 3) {
      const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
      const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      for (const o of [a, b, c]) { N[o] += nx; N[o + 1] += ny; N[o + 2] += nz; }
    }
    for (const [u, l] of dup) for (let k = 0; k < 3; k++) { const s = N[u * 3 + k] + N[l * 3 + k]; N[u * 3 + k] = N[l * 3 + k] = s; }
    for (let i = 0; i < n; i++) { const l = Math.hypot(N[i * 3], N[i * 3 + 1], N[i * 3 + 2]) || 1; N[i * 3] /= l; N[i * 3 + 1] /= l; N[i * 3 + 2] /= l; }
    return N;
  };
  const P0 = posOf(0), N0 = normals(P0), PF = posOf(1), NF = normals(PF), PFat = posOf(2), PB = posOf(3);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P0, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(N0, 3));
  const dF = new Float32Array(n * 3), dN = new Float32Array(n * 3), dFat = new Float32Array(n * 3), dB = new Float32Array(n * 3), dJ = new Float32Array(n * 3), dNo = new Float32Array(n * 3);
  for (let i = 0; i < n * 3; i++) { dF[i] = PF[i] - P0[i]; dN[i] = NF[i] - N0[i]; dFat[i] = PFat[i] - P0[i]; dB[i] = PB[i] - P0[i]; }
  for (let i = 0; i < n; i++) {
    const e = extra[i], v = V[i];
    if (e) { dJ[i * 3] = e[0][0]; dJ[i * 3 + 1] = e[0][1]; dJ[i * 3 + 2] = e[0][2]; dNo[i * 3] = e[1][0]; dNo[i * 3 + 1] = e[1][1]; dNo[i * 3 + 2] = e[1][2]; }
    if (v.collapse) { dJ[i * 3] = v.collapse[0] - v[0]; dJ[i * 3 + 1] = v.collapse[1] - v[1]; dJ[i * 3 + 2] = v.collapse[2] - v[2]; } // boot shaft folds down for low shoes
  }
  g.setAttribute('aFem', new THREE.BufferAttribute(dF, 3));
  g.setAttribute('aFemN', new THREE.BufferAttribute(dN, 3));
  g.setAttribute('aFat', new THREE.BufferAttribute(dFat, 3));
  g.setAttribute('aBelly', new THREE.BufferAttribute(dB, 3));
  g.setAttribute('aJaw', new THREE.BufferAttribute(dJ, 3));
  g.setAttribute('aNose', new THREE.BufferAttribute(dNo, 3));
  const si = new Uint8Array(n * 4), sw = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const v = V[i], ws = [];
    for (let b = 0; b < NB; b++) if (v[OW + b] > 0.003) ws.push([b, v[OW + b]]);
    ws.sort((a, b) => b[1] - a[1]); if (!ws.length) ws.push([BN.pelvis, 1]);
    let tot = 0; for (let k = 0; k < 4 && k < ws.length; k++) tot += ws[k][1];
    for (let k = 0; k < 4; k++) if (k < ws.length) { si[i * 4 + k] = ws[k][0]; sw[i * 4 + k] = ws[k][1] / tot; }
  }
  g.setAttribute('aSkinI', new THREE.BufferAttribute(si, 4));
  g.setAttribute('aSkinW', new THREE.BufferAttribute(sw, 4));
  // aBody: body (bind y, around-angle, limb t, limb class 0 torso 1 arm 2 leg 3 shoe)
  //        head (bind y, head-local z, mouth interior, 0)        shoe (bind y, sole, height above the sole, 3)
  // aPart: (part, headness, handness, side)  part: 0 skin/cloth surface, 2 eye, 4 teeth, 5 ear, 6 shoe, 7 boot shaft
  // uv:    body fabric coordinates; head-local (x, y) on the head; part uv on eyes, teeth, ears, shoes
  const ab = new Float32Array(n * 4), ap = new Float32Array(n * 4), uv = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const v = V[i], part = partOf.get(i) || 0, head = v[OA + 6] > 0.5 || (i >= nBody && part === 0);
    const cls = v[OA], ang = Math.atan2(v[OA + 3], v[OA + 2]);
    ab[i * 4] = v[1]; ab[i * 4 + 1] = ang; ab[i * 4 + 2] = v[OA + 1]; ab[i * 4 + 3] = cls;
    ap[i * 4] = part; ap[i * 4 + 1] = head ? 1 : v[OA + 6]; ap[i * 4 + 2] = v[OA + 5]; ap[i * 4 + 3] = v[OA + 4] || (v[0] >= 0 ? 1 : -1);
    if (part === 6 || part === 7) { ab[i * 4 + 1] = v.sole ? 1 : 0; ab[i * 4 + 2] = part === 7 ? 0.08 + v.uv[1] * 0.15 : v.yl || 0; ab[i * 4 + 3] = 3; }
    if (v.uv) { uv[i * 2] = v.uv[0]; uv[i * 2 + 1] = v.uv[1]; }
    if (part === 0 && head && v.hl) { uv[i * 2] = v.hl[0]; uv[i * 2 + 1] = v.hl[1]; ab[i * 4 + 1] = v.hl[2]; ab[i * 4 + 2] = v.mouth || 0; ab[i * 4 + 3] = -(v.ao || 0); ap[i * 4 + 2] = lod > 0 ? 1 : 0; }
    else if (part === 5) { ab[i * 4 + 1] = v.hl[2]; ab[i * 4 + 2] = 0; ab[i * 4 + 3] = 0; }
    else if (part === 0 && !v.uv) {
      if (cls > 0.01) ab[i * 4 + 1] = Math.atan2(v[0], v[2] + 0.005); // body angle everywhere (continuous across shoulders and hips); limbs keep theirs in uv
      if (cls < 0.5) { uv[i * 2] = ang * 0.15; uv[i * 2 + 1] = v[1]; }
      else if (cls < 1.5) { uv[i * 2] = ang * 0.045; uv[i * 2 + 1] = -v[OA + 1]; }
      else { uv[i * 2] = ang * 0.075; uv[i * 2 + 1] = v[1]; }
    }
  }
  g.setAttribute('aBody', new THREE.BufferAttribute(ab, 4));
  g.setAttribute('aPart', new THREE.BufferAttribute(ap, 4));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(n > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1));
  g.userData = { tris: idx.length / 3, verts: n, lod };
  return g;
}

// head surface for the attachment builders: head-local point at azimuth th / elevation ph for a shape
export const HEAD_BASE = [0, SK.pelvY + SK.neckY + SK.headY, 0];
export const HEAD_SHAPES = [{ fem: 0, fat: 0, jaw: 0, nose: 0, open: false }, { fem: 1, fat: 0, jaw: 0, nose: 0, open: false }, { fem: 0, fat: 1, jaw: 0, nose: 0, open: false }, { fem: 0, fat: 0, jaw: 0, nose: 0, open: false }];
export function headPoint(th, ph, H) { const c = Math.cos(ph), dx = Math.sin(th) * c, dy = Math.sin(ph), dz = Math.cos(th) * c; const t = rayHead(dx, dy, dz, H); return [HC[0] + dx * t, HC[1] + dy * t, HC[2] + dz * t]; }
export const HEAD_C = HC;
