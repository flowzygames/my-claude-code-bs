// Things worn on a body: hair styles, beards, hats, glasses and garment shells (collars, lapels, ties, skirts,
// coat tails, hoods, armour). Each is a small skinned mesh fitted to the sculpted head (sampled from its distance
// field) or to the body surface (ray cast against the mid-detail body), carrying the same female / heavy / belly
// morphs so it follows every body shape. Strand direction rides along as a tangent for anisotropic hair light.
import * as THREE from 'three';
import { NB, BN, FP, HEAD_BASE, HEAD_SHAPES, headPoint, faceWeights, OW, K } from './charmesh.js';

const TAU = Math.PI * 2;
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const vnoise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g); return lerp(lerp(hash(i, j), hash(i + 1, j), u), lerp(hash(i, j + 1), hash(i + 1, j + 1), u), v); };

// ---- attachment mesh builder -----------------------------------------------------------------------------
class AB {
  constructor() { this.P = [[], [], [], []]; this.uv = []; this.tan = []; this.att = []; this.si = []; this.sw = []; this.idx = []; }
  // pts: 4 positions (base, female, heavy, belly) in body space; w: array of [bone, weight]
  v(pts, uv, tan, att, w) {
    for (let k = 0; k < 4; k++) this.P[k].push(pts[k][0], pts[k][1], pts[k][2]);
    this.uv.push(uv[0], uv[1]); this.tan.push(tan[0], tan[1], tan[2]); this.att.push(att[0], att[1], att[2], att[3]);
    const ws = w.slice().sort((a, b) => b[1] - a[1]).slice(0, 4); let t = 0; for (const x of ws) t += x[1];
    for (let k = 0; k < 4; k++) { this.si.push(k < ws.length ? ws[k][0] : 0); this.sw.push(k < ws.length ? ws[k][1] / (t || 1) : 0); }
    return this.P[0].length / 3 - 1;
  }
  q(a, b, c, d) { this.idx.push(a, b, c, a, c, d); }
  t(a, b, c) { this.idx.push(a, b, c); }
  // a grid of (nu+1) x (nv+1) vertices from fn(u, v) -> [pts, uv, tan, att, w]; faces wound to face away from `centre`
  grid(nu, nv, wrap, fn, centre) {
    const cols = wrap ? nu : nu + 1, s0 = this.P[0].length / 3;
    for (let j = 0; j <= nv; j++) for (let i = 0; i < cols; i++) { const r = fn(i / nu, j / nv); this.v(...r); }
    const f0 = this.idx.length;
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = s0 + j * cols + i, b = s0 + j * cols + (wrap ? (i + 1) % nu : i + 1), c = b + cols, d = a + cols; this.q(a, b, c, d); }
    if (centre) this.orientFrom(f0, centre);
  }
  orientFrom(f0, centre) { // majority vote: normals away from centre (a point or a function of the point)
    const P = this.P[0], I = this.idx; let vote = 0;
    for (let t = f0; t < I.length; t += 3) { const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3; const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2]; const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const C = typeof centre === 'function' ? centre(P[a], P[a + 1], P[a + 2]) : centre; vote += Math.sign(nx * (P[a] - C[0]) + ny * (P[a + 1] - C[1]) + nz * (P[a + 2] - C[2])); }
    if (vote < 0) for (let t = f0; t < I.length; t += 3) { const x = I[t + 1]; I[t + 1] = I[t + 2]; I[t + 2] = x; }
  }
  geo() {
    const g = new THREE.BufferGeometry(), n = this.P[0].length / 3;
    const P0 = new Float32Array(this.P[0]);
    g.setAttribute('position', new THREE.BufferAttribute(P0, 3));
    const d = (k) => { const a = new Float32Array(n * 3), s = this.P[k]; for (let i = 0; i < n * 3; i++) a[i] = s[i] - P0[i]; return a; };
    g.setAttribute('aFem', new THREE.BufferAttribute(d(1), 3)); g.setAttribute('aFat', new THREE.BufferAttribute(d(2), 3)); g.setAttribute('aBelly', new THREE.BufferAttribute(d(3), 3));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(this.uv), 2));
    g.setAttribute('aTan', new THREE.BufferAttribute(new Float32Array(this.tan), 3));
    g.setAttribute('aAtt', new THREE.BufferAttribute(new Float32Array(this.att), 4));
    g.setAttribute('aSkinI', new THREE.BufferAttribute(new Uint8Array(this.si), 4));
    g.setAttribute('aSkinW', new THREE.BufferAttribute(new Float32Array(this.sw), 4));
    g.setIndex(n > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    g.computeVertexNormals();
    return g;
  }
}

// ---- head surface table (azimuth x elevation, for the base, female and heavy heads) --------------------------
let HT = null;
function headTable() {
  if (HT) return HT;
  const NT = 88, NP = 52, P0 = -1.2, P1 = Math.PI / 2 - 0.004;
  const tab = [0, 1, 2].map((v) => { const t = new Float32Array(NT * NP * 3); for (let j = 0; j < NP; j++) for (let i = 0; i < NT; i++) t.set(headPoint(-Math.PI + i / NT * TAU, P0 + j / (NP - 1) * (P1 - P0), HEAD_SHAPES[v]), (j * NT + i) * 3); return t; });
  HT = { tab, NT, NP, P0, P1 }; return HT;
}
function hp(th, ph, v) {
  const T = headTable(); let fi = ((th + Math.PI) / TAU) * T.NT; fi = ((fi % T.NT) + T.NT) % T.NT; const fj = clamp((ph - T.P0) / (T.P1 - T.P0), 0, 1) * (T.NP - 1);
  const i0 = Math.floor(fi) % T.NT, j0 = Math.min(T.NP - 2, Math.floor(fj)), a = fi - Math.floor(fi), b = fj - j0, i1 = (i0 + 1) % T.NT, t = T.tab[v], o = [0, 0, 0];
  for (let k = 0; k < 3; k++) o[k] = (t[(j0 * T.NT + i0) * 3 + k] * (1 - a) + t[(j0 * T.NT + i1) * 3 + k] * a) * (1 - b) + (t[((j0 + 1) * T.NT + i0) * 3 + k] * (1 - a) + t[((j0 + 1) * T.NT + i1) * 3 + k] * a) * b;
  return o;
}
function hn(th, ph, v) { const e = 0.02, a = hp(th + e, ph, v), b = hp(th - e, ph, v), c = hp(th, Math.min(ph + e, 1.56), v), d = hp(th, ph - e, v); const ux = a[0] - b[0], uy = a[1] - b[1], uz = a[2] - b[2], vx = c[0] - d[0], vy = c[1] - d[1], vz = c[2] - d[2]; let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l; const p = hp(th, ph, v); if (nx * p[0] + ny * (p[1] - 0.06) + nz * p[2] < 0) { nx = -nx; ny = -ny; nz = -nz; } if (ph > 1.5) return [0, 1, 0]; return [nx, ny, nz]; }
// elevation at which the head surface (base) reaches height y at azimuth th
const _phc = new Map();
function phAtY(th, y) { const key = Math.round(th * 2000) * 100000 + Math.round(y * 20000); const c = _phc.get(key); if (c !== undefined) return c; let lo = -1.15, hi = 1.55; for (let k = 0; k < 22; k++) { const m = (lo + hi) / 2; if (hpY(th, m) < y) lo = m; else hi = m; } const r = (lo + hi) / 2; _phc.set(key, r); return r; }
function hpY(th, ph) { const T = headTable(); let fi = ((th + Math.PI) / TAU) * T.NT; fi = ((fi % T.NT) + T.NT) % T.NT; const fj = clamp((ph - T.P0) / (T.P1 - T.P0), 0, 1) * (T.NP - 1); const i0 = Math.floor(fi) % T.NT, j0 = Math.min(T.NP - 2, Math.floor(fj)), a = fi - Math.floor(fi), b = fj - j0, i1 = (i0 + 1) % T.NT, t = T.tab[0]; return (t[(j0 * T.NT + i0) * 3 + 1] * (1 - a) + t[(j0 * T.NT + i1) * 3 + 1] * a) * (1 - b) + (t[((j0 + 1) * T.NT + i0) * 3 + 1] * (1 - a) + t[((j0 + 1) * T.NT + i1) * 3 + 1] * a) * b; }
const HB = HEAD_BASE;
const off = (p, n, t) => [p[0] + n[0] * t + HB[0], p[1] + n[1] * t + HB[1], p[2] + n[2] * t + HB[2]];
const W_HEAD = [[BN.head, 1]];

// ---- hair --------------------------------------------------------------------------------------------------
// hairline height (head-local y) by azimuth
function hairline(th, o) {
  const a = Math.abs(th);
  let y = a < 0.55 ? lerp(o.front, o.temple, sm(0.15, 0.55, a)) : a < 1.18 ? lerp(o.temple, o.burn, sm(0.55, 1.15, a)) : a < 1.5 ? lerp(o.burn, o.ear, sm(1.18, 1.32, a)) : lerp(o.ear, o.nape, sm(1.6, 2.6, a));
  return y;
}
const HL = { front: 0.156, temple: 0.142, burn: 0.074, ear: 0.098, nape: 0.004 };
// a cap from the crown to the hairline; thick(th, s, x, y) is the shell thickness (s 0 crown .. 1 hairline)
function hairCap(B, o) {
  const nu = o.nu || 96, nv = o.nv || 20, hl = { ...HL, ...(o.hl || {}) }, top = o.top ?? 9;
  const phTop = (th) => (top < 1 ? phAtY(th, top) : Math.PI / 2 - 0.006);
  B.grid(nu, nv, true, (u, s) => {
    const th = -Math.PI + u * TAU, y0 = hairline(th, hl), p0 = phAtY(th, Math.min(y0, top < 1 ? top : 9)), p1 = phTop(th);
    const ss = Math.pow(s, 0.85), ph = lerp(p1, p0, ss), taper = 0.35 + 0.65 * sm(1.0, 0.7, s);
    const clump = (o.clump ?? 1) * (0.0016 * Math.sin(th * 44 + Math.sin(s * 5 + th * 3) * 1.6) + 0.0012 * Math.sin(th * 97 + s * 7)) * sm(0, 0.3, s);
    const pts = [0, 1, 2, 0].map((v) => { const p = hp(th, ph, v), n = hn(th, ph, v); return off(p, n, Math.max(0.0008, o.thick(th, s, p[0], p[1], v) * taper + 0.0012 + clump)); });
    const pa = hp(th, Math.min(1.55, ph + 0.02), 0), pb = hp(th, ph - 0.02, 0); const tl = Math.hypot(pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]) || 1;
    const edge = Math.max(sm(0.62, 1, s), top < 1 ? sm(0.25, 0, s) : 0);
    return [pts, [th * 0.09, s * 0.14], [(pb[0] - pa[0]) / tl, (pb[1] - pa[1]) / tl, (pb[2] - pa[2]) / tl], [0, edge * (o.tipK ?? 1), 0, 0], W_HEAD];
  }, (x, y, z) => [HB[0], HB[1] + 0.06, HB[2] - 0.01]);
}
// long hair falling from a ring around the head; covers |th| > a0
function curtain(B, o) {
  const nu = o.nu || 36, nv = o.nv || 14, a0 = o.a0, y0 = o.y0, y1 = o.y1;
  B.grid(nu, nv, false, (u, r) => {
    const th = a0 + u * (TAU - 2 * a0), ph = phAtY(th, y0);
    const pts = [0, 1, 2, 0].map((v) => {
      const p = hp(th, ph, v), n = hn(th, ph, v), t0 = o.t0 + 0.002;
      const base = [p[0] + n[0] * t0, p[1] + n[1] * t0, p[2] + n[2] * t0];
      const hx = Math.sin(th), hz = Math.cos(th); // horizontal outward
      const back = Math.max(0, -hz), side = Math.abs(hx);
      const flare = o.flare * sm(0.15, 1, r) + 0.03 * back * sm(0.45, 1, r) * (y1 < -0.05 ? 1 : 0.2) + 0.022 * side * sm(0.5, 1, r) * (y1 < -0.05 ? 1 : 0);
      const yy = lerp(base[1], y1 + 0.02 * Math.cos(th * 2) * o.uneven, r);
      return [base[0] + hx * flare, yy, base[2] + hz * flare + (o.forward || 0) * sm(0.6, 1, r) * Math.max(0, hz)].map((c, i) => c + HB[i]);
    });
    const edge = Math.max(sm(0.82, 1, r), sm(0.12, 0, u), sm(0.88, 1, u));
    const hw = sm(0.0, 0.85, r) * (y1 < -0.04 ? 0.75 : 0.2);
    return [pts, [th * 0.09, 0.14 + r * (y0 - y1)], [0, -1, 0], [0, edge, 0, 0], [[BN.head, 1 - hw], [BN.neck, hw * 0.4], [BN.chest, hw * 0.6]]];
  }, (x, y, z) => [HB[0], y, HB[2] - 0.01]);
}
function tube(B, pts, rads, kind, wfn, nu = 10, tipEnd = true, uvScale = 0.09) {
  const n = pts.length - 1;
  B.grid(nu, n, true, (u, v) => {
    const k = Math.min(n - 1, Math.floor(v * n)), f = v * n - k, a = pts[k], b = pts[k + 1];
    const c = [lerp(a[0], b[0], f), lerp(a[1], b[1], f), lerp(a[2], b[2], f)], r = lerp(rads[k], rads[k + 1], f);
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], dl = Math.hypot(...d) || 1; d[0] /= dl; d[1] /= dl; d[2] /= dl;
    let e1 = [d[1] * 0 - d[2] * 1, d[2] * 0 - d[0] * 0, d[0] * 1 - d[1] * 0]; if (Math.hypot(...e1) < 0.1) e1 = [1, 0, 0]; const el = Math.hypot(...e1); e1 = e1.map((x) => x / el);
    const e2 = [d[1] * e1[2] - d[2] * e1[1], d[2] * e1[0] - d[0] * e1[2], d[0] * e1[1] - d[1] * e1[0]];
    const ang = u * TAU, p = [c[0] + (e1[0] * Math.cos(ang) + e2[0] * Math.sin(ang)) * r, c[1] + (e1[1] * Math.cos(ang) + e2[1] * Math.sin(ang)) * r, c[2] + (e1[2] * Math.cos(ang) + e2[2] * Math.sin(ang)) * r];
    const pw = [p[0] + HB[0], p[1] + HB[1], p[2] + HB[2]];
    return [[pw, pw, pw, pw], [u * uvScale, v * 0.2], d, [0, tipEnd ? sm(0.8, 1, v) : 0, kind, 0], wfn(v)];
  }, (x, y, z) => { // outward from the centreline
    let best = pts[0], bd = 9; for (const q of pts) { const dd = (q[0] + HB[0] - x) ** 2 + (q[1] + HB[1] - y) ** 2 + (q[2] + HB[2] - z) ** 2; if (dd < bd) { bd = dd; best = q; } } return [best[0] + HB[0], best[1] + HB[1], best[2] + HB[2]];
  });
}
function ellipsoid(B, c, r, kind, w, nu = 14, nv = 9) {
  B.grid(nu, nv, true, (u, v) => { const a = u * TAU, b = (v - 0.5) * Math.PI * 0.98; const p = [c[0] + r[0] * Math.cos(b) * Math.sin(a) + HB[0], c[1] + r[1] * Math.sin(b) + HB[1], c[2] + r[2] * Math.cos(b) * Math.cos(a) + HB[2]]; return [[p, p, p, p], [u * 0.25, v * 0.12], [Math.cos(a), 0, -Math.sin(a)], [0, 0, kind, 0], w]; }, [c[0] + HB[0], c[1] + HB[1], c[2] + HB[2]]);
}
function buildHair() {
  const out = {};
  const mk = (key, fn) => { const B = new AB(); fn(B); out[key] = { geo: B.geo(), alpha: true, shadow: true }; };
  const n2 = (x, y) => vnoise(x, y) - 0.5;
  mk('hair_short', (B) => hairCap(B, { thick: (th, s, x, y) => 0.0035 + 0.0095 * Math.pow(1 - s, 0.55) * sm(0.03, 0.1, y) + 0.006 * Math.max(0, Math.cos(th)) * sm(0.25, 0.75, s) * (1 - s) * 2 + 0.0018 * n2(th * 9, s * 6) }));
  mk('hair_buzz', (B) => hairCap(B, { thick: () => 0.0022, tipK: 0.25, clump: 0 }));
  mk('hair_slick', (B) => hairCap(B, { thick: (th, s) => 0.0028 + 0.0058 * (1 - s) + 0.004 * Math.max(0, Math.cos(th)) * (1 - s) }));
  mk('hair_curly', (B) => hairCap(B, { thick: (th, s, x, y) => 0.006 + 0.012 * Math.pow(1 - s, 0.4) + 0.007 * n2(th * 7, s * 7 + y * 40), nv: 22 }));
  mk('hair_afro', (B) => hairCap(B, { thick: (th, s, x, y) => 0.012 + 0.032 * Math.pow(1 - s * s, 0.6) + 0.007 * n2(th * 6, s * 6), hl: { front: 0.15, nape: 0.02 }, nv: 22 }));
  mk('hair_balding', (B) => hairCap(B, { thick: (th, s) => 0.004 + 0.003 * (1 - s), top: 0.122 }));
  mk('hair_sides', (B) => hairCap(B, { thick: (th, s) => 0.004 + 0.003 * (1 - s), top: 0.13 }));
  mk('hair_mohawk', (B) => hairCap(B, { thick: (th, s, x) => 0.0022 + 0.042 * sm(0.03, 0.006, Math.abs(x)) * (1 - sm(0.9, 1, s)), nu: 96, tipK: 0.6 }));
  mk('hair_long', (B) => { hairCap(B, { thick: (th, s) => 0.004 + 0.007 * (1 - s), hl: { burn: 0.1 } }); curtain(B, { a0: 0.98, y0: 0.115, y1: -0.19, t0: 0.006, flare: 0.012, uneven: 0.012 }); });
  mk('hair_bob', (B) => { hairCap(B, { thick: (th, s) => 0.006 + 0.01 * (1 - s) + 0.006 * Math.max(0, Math.cos(th)) * (1 - s), hl: { front: 0.122, temple: 0.12, burn: 0.1 } }); curtain(B, { a0: 1.12, y0: 0.112, y1: -0.008, t0: 0.012, flare: 0.016, uneven: 0.004, forward: 0.01 }); });
  mk('hair_ponytail', (B) => { hairCap(B, { thick: (th, s) => 0.003 + 0.004 * (1 - s), hl: { burn: 0.1 } }); tube(B, [[0, 0.125, -0.103], [0, 0.098, -0.128], [0, 0.04, -0.137], [0, -0.04, -0.128], [0, -0.115, -0.112]], [0.016, 0.024, 0.021, 0.013, 0.004], 0, (v) => { const k = sm(0.2, 0.9, v); return [[BN.head, 1 - k], [BN.neck, k * 0.5], [BN.chest, k * 0.5]]; }, 10, true, 0.06); tube(B, [[0, 0.13, -0.098], [0, 0.124, -0.106]], [0.012, 0.012], 2, () => W_HEAD, 8, false); });
  mk('hair_bun', (B) => { hairCap(B, { thick: (th, s) => 0.003 + 0.004 * (1 - s), hl: { burn: 0.1 } }); ellipsoid(B, [0, 0.148, -0.095], [0.036, 0.03, 0.033], 0, W_HEAD); });
  return out;
}

// ---- beards ------------------------------------------------------------------------------------------------
function beardPiece(B, o) {
  // rows from the throat up to the beard line; columns across the jaw
  B.grid(o.nu || 40, o.nv || 10, false, (u, s) => {
    const th = lerp(-o.a, o.a, u), a = Math.abs(th);
    const yTop = o.top(a), yBot = o.bot(a);
    const y = lerp(yBot, yTop, s), ph = phAtY(th, y);
    const taper = sm(0, 0.25, s) * sm(1, 0.7, s) * sm(0, 0.15, u) * sm(1, 0.85, u) * 0.75 + 0.25;
    const pts = [0, 1, 2, 0].map((v) => { const p = hp(th, ph, v), n = hn(th, ph, v); return off(p, n, o.thick(a, s, y) * taper + 0.0008); });
    const base = hp(th, ph, 0), w = new Float64Array(K); faceWeights(base, y < 0.006 ? 0 : 1, w); const ws = []; for (let b = 0; b < NB; b++) if (w[OW + b] > 0.01) ws.push([b, w[OW + b]]);
    const edge = Math.max(sm(0.35, 1, s), sm(0.45, 0, s) * 0.9, sm(0.7, 1, u), sm(0.3, 0, u));
    return [pts, [th * 0.09, s * 0.06], [0, -1, 0], [0, edge * 0.9, 1, 0], ws.length ? ws : W_HEAD];
  }, (x, y, z) => [HB[0], HB[1] + 0.04, HB[2] - 0.02]);
}
function buildBeards() {
  const out = {}, mk = (key, fn) => { const B = new AB(); fn(B); out[key] = { geo: B.geo(), alpha: true, shadow: false }; };
  const full = (B) => beardPiece(B, { a: 1.42, top: (a) => (a < 0.2 ? -0.0045 : a < 0.42 ? lerp(-0.0045, 0.012, sm(0.2, 0.42, a)) : lerp(0.03, 0.074, sm(0.55, 1.35, a))), bot: (a) => lerp(-0.058, -0.022, sm(0.3, 1.4, a)), thick: (a, s) => 0.0018 + 0.0035 * Math.sin(Math.PI * Math.min(1, s * 1.15)) + 0.002 * sm(0.4, 0.0, a) });
  const stache = (B, w) => beardPiece(B, { a: w, nu: 20, nv: 5, top: (a) => 0.026 - 0.006 * sm(0.1, w, a), bot: (a) => 0.0125 - 0.008 * sm(w * 0.7, w, a), thick: (a, s) => 0.0015 + 0.0025 * Math.sin(Math.PI * s) });
  mk('beard_full', (B) => { full(B); stache(B, 0.44); });
  mk('beard_goatee', (B) => { beardPiece(B, { a: 0.4, nu: 20, top: (a) => -0.0045 + 0.012 * sm(0.22, 0.4, a), bot: (a) => -0.05 + 0.02 * sm(0.1, 0.4, a), thick: (a, s) => 0.0012 + 0.0022 * Math.sin(Math.PI * Math.min(1, s * 1.2)) }); stache(B, 0.4); });
  mk('beard_moustache', (B) => stache(B, 0.42));
  return out;
}

// ---- hats and glasses ---------------------------------------------------------------------------------------
function dome(B, o) { // a shell over the head down to a rim height (by azimuth)
  B.grid(o.nu || 48, o.nv || 12, true, (u, s) => {
    const th = -Math.PI + u * TAU, yr = o.rim(th), ph = lerp(Math.PI / 2 - 0.006, phAtY(th, yr), Math.pow(s, 0.9));
    const pts = [0, 1, 2, 0].map((v) => { const p = hp(th, ph, v), n = hn(th, ph, v), q = off(p, n, o.t(th, s)); if (o.squash) q[1] = HB[1] + (q[1] - HB[1] - o.squash.y) * o.squash.k + o.squash.y; return q; });
    return [pts, [th * 0.09, s * 0.12], [0, -1, 0], [0, 0, o.kind, (o.band && s > 1 - o.band) ? 1 : 0], W_HEAD];
  }, (x, y, z) => [HB[0], HB[1] + 0.07, HB[2] - 0.01]);
}
function plate(B, o) { // a flat-ish peak / brim from a ring of points
  B.grid(o.nu || 16, 3, !!o.wrap, (u, v) => { const r = o.at(u, v); const p = [r[0] + HB[0], r[1] + HB[1], r[2] + HB[2]]; return [[p, p, p, p], [u * 0.2, v * 0.05], [1, 0, 0], [0, 0, o.kind, o.flag || 0], W_HEAD]; }, o.centre || [HB[0], HB[1] + 0.3, HB[2]]);
}
function buildHats() {
  const out = {}, mk = (key, fn, shadow = true) => { const B = new AB(); fn(B); out[key] = { geo: B.geo(), alpha: false, shadow }; };
  // peaked cap: crown, then a visor curving out from the front of the band
  mk('hat_cap', (B) => {
    dome(B, { rim: (th) => lerp(0.142, 0.112, sm(0.4, 1.6, Math.abs(th))), t: (th, s) => 0.007 + 0.004 * (1 - s), kind: 2 });
    plate(B, { kind: 2, flag: 1, at: (u, v) => { const th = lerp(-0.95, 0.95, u), p = hp(th, phAtY(th, 0.142), 0), n = hn(th, phAtY(th, 0.142), 0); const R = 0.075 * v * Math.pow(Math.cos(th * 1.05), 0.8); return [p[0] + n[0] * 0.008 + Math.sin(th) * R * 0.4, p[1] + 0.002 - 0.014 * v * v + 0.003 * Math.cos(u * Math.PI), p[2] + n[2] * 0.008 + R]; } });
  });
  mk('hat_beanie', (B) => dome(B, { rim: (th) => lerp(0.118, 0.075, sm(0.6, 2.2, Math.abs(th))), t: (th, s) => 0.009 + 0.005 * sm(0.82, 0.88, s), kind: 2, band: 0.18 }));
  mk('hat_flat', (B) => {
    dome(B, { rim: (th) => lerp(0.14, 0.115, sm(0.4, 1.6, Math.abs(th))), t: (th, s) => 0.008 + 0.008 * (1 - s) * Math.max(0, Math.cos(th)) + 0.004, kind: 2, squash: { y: 0.15, k: 0.7 } });
    plate(B, { kind: 2, flag: 1, at: (u, v) => { const th = lerp(-0.85, 0.85, u), p = hp(th, phAtY(th, 0.14), 0); const R = 0.03 * v * Math.cos(th * 1.1); return [p[0] * 1.06, p[1] + 0.004 - 0.008 * v, p[2] + 0.008 + R]; } });
  });
  mk('hat_hardhat', (B) => {
    dome(B, { rim: () => 0.122, t: (th, s) => 0.016 + 0.006 * (1 - s), kind: 3 });
    plate(B, { kind: 3, wrap: true, nu: 40, at: (u, v) => { const th = -Math.PI + u * TAU, p = hp(th, phAtY(th, 0.122), 0), n = hn(th, phAtY(th, 0.122), 0); const R = 0.016 + v * (0.02 + 0.03 * Math.max(0, Math.cos(th))); return [p[0] + n[0] * 0.016 + Math.sin(th) * R, p[1] + 0.002 - 0.006 * v, p[2] + n[2] * 0.016 + Math.cos(th) * R]; } });
  });
  mk('hat_helmet', (B) => dome(B, { rim: (th) => { const a = Math.abs(th); return a < 0.55 ? 0.128 : a < 1.25 ? lerp(0.128, 0.05, sm(0.55, 1.15, a)) : lerp(0.05, 0.045, sm(1.3, 2.5, a)); }, t: (th, s) => 0.017 + 0.008 * (1 - s), kind: 3 }));
  mk('hat_police', (B) => {
    // band, a wide flat top and a black peak
    B.grid(40, 3, true, (u, v) => { const th = -Math.PI + u * TAU, y = lerp(0.12, 0.165, v), p = hp(th, phAtY(th, Math.min(y, 0.15)), 0), n = hn(th, phAtY(th, 0.13), 0), t = 0.01 + 0.004 * v; const q = [p[0] + n[0] * t * 1.0 + HB[0], y + HB[1], p[2] + n[2] * t + HB[2]]; return [[q, q, q, q], [th * 0.09, v * 0.05], [0, 1, 0], [0, 0, 2, 1], W_HEAD]; }, [HB[0], HB[1] + 0.14, HB[2] - 0.01]);
    B.grid(40, 4, true, (u, v) => { const th = -Math.PI + u * TAU, p = hp(th, phAtY(th, 0.15), 0); const r0 = Math.hypot(p[0], p[2] + 0.012); const R = lerp(r0 + 0.014, r0 + 0.03 + 0.012 * Math.max(0, Math.cos(th)), sm(0, 0.6, v)) * (1 - sm(0.6, 1, v)); const y = 0.165 + 0.018 * sm(0.1, 0.7, v) + 0.008 * Math.max(0, Math.cos(th)) * v; const q = [Math.sin(th) * R + HB[0], y + HB[1], Math.cos(th) * R - 0.012 + HB[2]]; return [[q, q, q, q], [th * 0.09, v * 0.06], [0, 1, 0], [0, 0, 2, 0], W_HEAD]; }, [HB[0], HB[1] + 0.1, HB[2] - 0.012]);
    plate(B, { kind: 13, at: (u, v) => { const th = lerp(-0.85, 0.85, u), p = hp(th, phAtY(th, 0.125), 0); const R = 0.055 * v * Math.pow(Math.cos(th * 1.1), 0.7); return [p[0] * 1.08 + Math.sin(th) * R * 0.3, 0.123 - 0.012 * v, p[2] + 0.012 + R]; } });
    const bp = hp(0, phAtY(0, 0.15), 0); B.grid(4, 1, true, (u, v) => { const a = u * TAU + 0.785, q = [Math.cos(a) * 0.011 + HB[0], 0.145 + Math.sin(a) * 0.011 + HB[1], bp[2] + 0.017 + v * 0.002 + HB[2]]; return [[q, q, q, q], [u, v], [0, 1, 0], [0, 0, 12, 0], W_HEAD]; }, [HB[0], HB[1] + 0.145, HB[2]]);
  });
  mk('hat_hood', (B) => {
    // hood up: a loose shell around the head with an opening for the face, falling onto the shoulders
    B.grid(44, 14, false, (u, s) => {
      const th = lerp(0.62, TAU - 0.62, u), ph = lerp(Math.PI / 2 - 0.01, -0.95, s);
      const pts = [0, 1, 2, 0].map((v) => { const p = hp(th, Math.max(ph, -0.75), v), n = hn(th, Math.max(ph, -0.75), v); const t = 0.02 + 0.012 * sm(0.5, 1, s) + 0.006 * Math.max(0, -Math.cos(th)); const q = off(p, n, t); if (ph < -0.75) { q[1] -= (-0.75 - ph) * 0.12; q[0] *= 1 + (-0.75 - ph) * 0.8; q[2] -= (-0.75 - ph) * 0.03; } if (s < 0.05) q[1] += 0.01; return q; });
      return [pts, [th * 0.09, s * 0.2], [0, -1, 0], [0, 0, 7, 0], [[BN.head, 1 - sm(0.6, 1, s) * 0.7], [BN.neck, sm(0.6, 1, s) * 0.4], [BN.chest, sm(0.6, 1, s) * 0.3]]];
    }, (x, y, z) => [HB[0], HB[1] + 0.05, HB[2]]);
  });
  // glasses: rims around each eye, a bridge and arms to the ears; lenses separate
  const glasses = (B, dark) => {
    for (const s of [1, -1]) {
      const cx = s * 0.0325, cy = 0.087, cz = 0.0965;
      const rim = (u) => { const a = u * TAU; return [cx + Math.cos(a) * 0.022 * (1 + 0.08 * Math.sin(a) * s), cy + Math.sin(a) * 0.016 * (Math.sin(a) < 0 ? 1.08 : 1), cz - 0.004 * Math.cos(a) * s - 0.002 * Math.abs(Math.cos(a))]; };
      B.grid(28, 1, true, (u, v) => { const r = rim(u), a = u * TAU, k = v ? 1 : 0.72; const q = [cx + (r[0] - cx) * (v ? 1.18 : 1), cy + (r[1] - cy) * (v ? 1.18 : 1), r[2] + (dark ? 0.0005 : 0)]; return [[q.map((c, i) => c + HB[i]), q.map((c, i) => c + HB[i]), q.map((c, i) => c + HB[i]), q.map((c, i) => c + HB[i])], [u, v], [0, 1, 0], [0, 0, 4, dark ? 0 : (k > 0.8 ? 0 : 0)], W_HEAD]; }, [cx + HB[0], cy + HB[1], cz - 0.05 + HB[2]]);
      B.grid(14, 2, true, (u, v) => { const r = rim(u); const q = [lerp(cx, r[0], v / 2 * 1.04), lerp(cy, r[1], v / 2 * 1.04), lerp(cz + 0.0015, r[2], v / 2) - 0.0005]; const w = q.map((c, i) => c + HB[i]); return [[w, w, w, w], [u, v], [0, 1, 0], [0, 0, 5, dark ? 1 : 0], W_HEAD]; }, [cx + HB[0], cy + HB[1], cz - 0.05 + HB[2]]);
      tube(B, [[s * 0.055, 0.092, 0.09], [s * 0.072, 0.093, 0.04], [s * 0.074, 0.088, -0.006], [s * 0.07, 0.07, -0.02]], [0.0022, 0.0022, 0.0022, 0.002], 4, () => W_HEAD, 5, false);
    }
    tube(B, [[0.011, 0.09, 0.098], [0, 0.093, 0.1], [-0.011, 0.09, 0.098]], [0.0022, 0.0022, 0.0022], 4, () => W_HEAD, 5, false);
  };
  mk('glasses_clear', (B) => glasses(B, false), false);
  mk('glasses_shades', (B) => glasses(B, true), false);
  mk('glasses_goggles', (B) => { // a frame with thickness around a wide lens, then a strap round the head
    B.grid(64, 5, true, (u, v) => {
      const th = -Math.PI + u * TAU, a = Math.abs(th), k = Math.round(v * 5), lens = sm(1.05, 0.7, a);
      const yc = 0.088, hh = 0.006 + 0.012 * lens, ys = yc + [-1, -1, -0.62, 0.62, 1, 1][k] * hh;
      const ph = phAtY(th, ys), p = hp(th, ph, 0), n = hn(th, ph, 0);
      const t = 0.008 + 0.019 * lens + (k === 0 || k === 5 ? -0.005 : 0) + (k === 2 || k === 3 ? 0.002 * lens : 0);
      const q = [p[0] + n[0] * t + HB[0], ys + HB[1], p[2] + n[2] * t + HB[2]];
      return [[q, q, q, q], [u, v], [0, 1, 0], [0, 0, (k === 2 || k === 3) && a < 0.85 ? 5 : 4, 1], W_HEAD];
    }, [HB[0], HB[1] + 0.087, HB[2] - 0.01]);
  }, false);
  return out;
}

// ---- garments fitted to the body ----------------------------------------------------------------------------
// probe(y, ang, m): outermost torso surface point on a horizontal ray from the body axis (morph m), its normal,
// and the skin weights of the nearest vertex
function bodyProbe(geo) {
  const P = geo.attributes.position.array, ab = geo.attributes.aBody.array, ap = geo.attributes.aPart.array, I = geo.index.array;
  const D = [null, geo.attributes.aFem.array, geo.attributes.aFat.array, geo.attributes.aBelly.array];
  const si = geo.attributes.aSkinI.array, sw = geo.attributes.aSkinW.array;
  const slabs = new Map(), SL = 0.02;
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t], b = I[t + 1], c = I[t + 2];
    if (ap[a * 4] !== 0 || ab[a * 4 + 3] > 0.5) continue; // torso, neck and head skin surface only
    const y0 = Math.min(P[a * 3 + 1], P[b * 3 + 1], P[c * 3 + 1]) - 0.06, y1 = Math.max(P[a * 3 + 1], P[b * 3 + 1], P[c * 3 + 1]) + 0.06;
    for (let s = Math.floor(y0 / SL); s <= Math.floor(y1 / SL); s++) { let L = slabs.get(s); if (!L) slabs.set(s, L = []); L.push(t); }
  }
  const pos = (i, m) => { const o = i * 3; return m === 0 ? [P[o], P[o + 1], P[o + 2]] : [P[o] + D[m][o], P[o + 1] + D[m][o + 1], P[o + 2] + D[m][o + 2]]; };
  const memo = new Map();
  return (y, ang, m) => {
    const ka = Math.round(((ang % TAU) + TAU) % TAU * 120), ky = Math.round(y * 500), key = (m * 4096 + ky) * 1024 + ka;
    let r = memo.get(key);
    if (!r) { r = probe1(ky / 500, ka / 120, m); r.rad = Math.hypot(r.p[0], r.p[2] + 0.005); memo.set(key, r); }
    const dx = Math.sin(ang), dz = Math.cos(ang);
    return { p: [dx * r.rad, y, -0.005 + dz * r.rad], n: r.n, w: r.w };
  };
  function probe1(y, ang, m) {
    const ox = 0, oy = y, oz = -0.005, dx = Math.sin(ang), dz = Math.cos(ang), Dm = D[m], nearest = y > 1.44;
    let best = -1, bt = null, bu = 0, bv = 0;
    const L = slabs.get(Math.floor(y / SL)) || [];
    for (let li = 0; li < L.length; li++) {
      const t = L[li], ia = I[t] * 3, ib = I[t + 1] * 3, ic = I[t + 2] * 3;
      let ax = P[ia], ay = P[ia + 1], az = P[ia + 2], bx = P[ib], by = P[ib + 1], bz = P[ib + 2], cx = P[ic], cy = P[ic + 1], cz = P[ic + 2];
      if (Dm) { ax += Dm[ia]; ay += Dm[ia + 1]; az += Dm[ia + 2]; bx += Dm[ib]; by += Dm[ib + 1]; bz += Dm[ib + 2]; cx += Dm[ic]; cy += Dm[ic + 1]; cz += Dm[ic + 2]; }
      const e1x = bx - ax, e1y = by - ay, e1z = bz - az, e2x = cx - ax, e2y = cy - ay, e2z = cz - az;
      const px = -dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y;
      const det = e1x * px + e1y * py + e1z * pz; if (Math.abs(det) < 1e-12) continue;
      const tx = ox - ax, ty = oy - ay, tz = oz - az, u = (tx * px + ty * py + tz * pz) / det; if (u < 0 || u > 1) continue;
      const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x, v = (dx * qx + dz * qz) / det; if (v < 0 || u + v > 1) continue;
      const d = (e2x * qx + e2y * qy + e2z * qz) / det; if (d <= 0) continue;
      if (nearest ? (best < 0 || d < best) : d > best) { best = d; bt = t; bu = u; bv = v; }
    }
    if (bt === null) return { p: [dx * 0.12, y, oz + dz * 0.1], n: [dx, 0, dz], w: [[BN.chest, 1]] };
    const A = pos(I[bt], m), B = pos(I[bt + 1], m), C = pos(I[bt + 2], m);
    const e1 = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], e2 = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
    let n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]; const nl = Math.hypot(...n) || 1; n = n.map((x) => x / nl); if (n[0] * dx + n[2] * dz < 0) n = n.map((x) => -x);
    const vi = bu + bv < 0.5 ? I[bt] : bu > bv ? I[bt + 1] : I[bt + 2], w = [];
    for (let k = 0; k < 4; k++) if (sw[vi * 4 + k] > 0.01) w.push([si[vi * 4 + k], sw[vi * 4 + k]]);
    return { p: [ox + dx * best, oy, oz + dz * best], n, w };
  }
}
function buildGarments(probe) {
  const out = {}, mk = (key, fn, shadow = true) => { const B = new AB(); fn(B); out[key] = { geo: B.geo(), alpha: false, shadow }; };
  const M4 = [0, 1, 2, 3];
  const surf = (y, ang, t) => M4.map((m) => { const r = probe(y, ang, m); return [r.p[0] + r.n[0] * t, r.p[1] + r.n[1] * t, r.p[2] + r.n[2] * t]; });
  const axisOut = (x, y, z) => [0, y, -0.005];
  // skirt / dress / coat tails: hug the hips, then hang as a flared cone; legs pull the hem along
  const hang = (B, o) => {
    B.grid(o.nu || 40, o.nv || 12, !o.open, (u, v) => {
      const ang = o.open ? lerp(o.open, TAU - o.open, u) : -Math.PI + u * TAU;
      const y = lerp(o.y0, o.y1, v), hug = y >= 0.9;
      let pts;
      if (hug) pts = surf(y, ang, o.t);
      else { const r9 = M4.map((m) => probe(0.9, ang, m)); pts = r9.map((r) => { const R = Math.hypot(r.p[0], r.p[2] + 0.005) + o.t + (0.9 - y) * o.flare + (0.9 - y) * 0.06 * Math.max(0, Math.abs(Math.sin(ang)) - 0.5); return [Math.sin(ang) * R, y, -0.005 + Math.cos(ang) * R]; }); }
      const side = Math.sin(ang), legW = sm(0.9, 0.62, y) * o.legs;
      const wTop = probe(Math.max(0.9, Math.min(y, 1.0)), ang, 0).w;
      const w = wTop.map(([b, x]) => [b, x * (1 - legW)]);
      const l = clamp(0.5 + side * 1.1, 0, 1); w.push([BN.thighL, legW * l], [BN.thighR, legW * (1 - l)]);
      return [pts, [ang * 0.15, y], [0, -1, 0], [0, 0, o.kind, o.flag || 0], w];
    }, axisOut);
  };
  mk('garm_skirt', (B) => hang(B, { y0: 1.0, y1: 0.6, t: 0.009, flare: 0.26, legs: 0.55, kind: 8 }));
  mk('garm_dress', (B) => hang(B, { y0: 0.96, y1: 0.56, t: 0.005, flare: 0.26, legs: 0.5, kind: 8, flag: 1 }));
  mk('garm_coat', (B) => hang(B, { y0: 0.95, y1: 0.5, t: 0.026, flare: 0.19, legs: 0.6, kind: 7, open: 0.3, nv: 12 })); // flared enough that a standing thigh never pokes through the front panels
  // shirt collar: a stand around the neck that folds over, with points at the front
  mk('garm_collar', (B) => { // stand + fall built from the neck, so it never reaches for the shoulders
    B.grid(36, 3, false, (u, v) => {
      const ang = lerp(0.22, TAU - 0.22, u), a = Math.abs(Math.atan2(Math.sin(ang), Math.cos(ang)));
      const nb = 1.496 + 0.036 * sm(0, 2.4, a), tip = 0.03 * sm(0.85, 0.25, a), k = Math.round(v * 3);
      const yS = nb + 0.004, yT = nb + 0.026; // a shirt collar, not a cowl
      const pts = M4.map((m) => {
        const r = probe(Math.min(k === 0 ? yS : yT, 1.528), ang, m), hx = Math.sin(ang), hz = Math.cos(ang); // below the jaw, or it flares out to it
        const R = Math.hypot(r.p[0], r.p[2] + 0.005);
        if (k === 0) return [hx * (R + 0.003), yS, -0.005 + hz * (R + 0.003)];
        if (k === 1) return [hx * (R + 0.004), yT, -0.005 + hz * (R + 0.004)];
        if (k === 2) return [hx * (R + 0.0065), yT + 0.0015, -0.005 + hz * (R + 0.0065)];
        return [hx * (R + 0.0085 + tip * 0.2), yS - tip * 0.8 - 0.002, -0.005 + hz * (R + 0.0085 + tip * 0.2)];
      });
      return [pts, [ang * 0.08, v * 0.05], [0, -1, 0], [0, 0, 6, 0], probe(1.5, ang, 0).w];
    }, axisOut);
  }, false);
  // casual jacket collar
  mk('garm_jcollar', (B) => { // a stand collar
    B.grid(36, 2, false, (u, v) => {
      const ang = lerp(0.32, TAU - 0.32, u), a = Math.abs(Math.atan2(Math.sin(ang), Math.cos(ang)));
      const y = [1.5 + 0.035 * sm(0.3, 2.4, a), 1.536 + 0.014 * sm(0.3, 2.4, a), 1.539 + 0.014 * sm(0.3, 2.4, a)][Math.round(v * 2)], t = [0.012, 0.016, 0.012][Math.round(v * 2)];
      const pts = surf(Math.min(y, 1.53), ang, t).map((p) => [p[0], y, p[2]]);
      return [pts, [ang * 0.08, v * 0.05], [0, -1, 0], [0, 0, 7, 0], probe(1.5, ang, 0).w];
    }, axisOut);
  }, false);
  // lapels: folded flaps along the opening of a suit or coat, and the collar behind the neck
  mk('garm_lapels', (B) => {
    // each lapel is the front of the jacket folded back along the opening: a flap with a rolled edge, widest across the
    // chest, cut by the notch under the collar
    for (const s of [1, -1]) {
      B.grid(4, 18, false, (u, v) => {
        const y = lerp(1.13, 1.465, v), g = 0.26 * sm(1.13, 1.42, y) + 0.065;
        const w = (0.004 + 0.31 * Math.sin(Math.PI * 0.5 * sm(1.13, 1.37, y)) * (1 - 0.15 * sm(1.37, 1.43, y))) * (y > 1.432 && y < 1.452 ? 0.45 : 1) * (y > 1.452 ? 0.7 : 1);
        const k = Math.round(u * 4), ang = s * (g + [0, 0.012, 0.35, 0.8, 1][k] * w), t = [0.0105, 0.0175, 0.018, 0.0165, 0.0125][k];
        const pts = M4.map((m) => { const r = probe(Math.min(y, 1.47), ang, m); const R = Math.hypot(r.p[0], r.p[2] + 0.005) + t; return [Math.sin(ang) * R, y, -0.005 + Math.cos(ang) * R]; });
        return [pts, [u, y], [0, -1, 0], [0, 0, 7, 2], probe(Math.min(y, 1.45), ang, 0).w];
      }, axisOut);
    }
    // the collar behind the neck, rolled over
    B.grid(28, 3, false, (u, v) => { const ang = lerp(0.95, TAU - 0.95, u), a = Math.abs(Math.atan2(Math.sin(ang), Math.cos(ang))); const nb = 1.5 + 0.042 * sm(0, 2.4, a), lo = sm(0.95, 1.6, a); const k = Math.round(v * 3), y = [nb - 0.006, nb + 0.004 + 0.012 * lo, nb + 0.006 + 0.012 * lo, nb - 0.002][k], t = [0.009, 0.01, 0.012, 0.013][k]; /* a low rolled collar round the back (a tall funnel read as a hood) */ const pts = M4.map((m) => { const r = probe(Math.min(y, 1.528), ang, m); const R = Math.hypot(r.p[0], r.p[2] + 0.005) + t; return [Math.sin(ang) * R, y, -0.005 + Math.cos(ang) * R]; }); return [pts, [u, v], [0, -1, 0], [0, 0, 7, 2], probe(1.49, ang, 0).w]; }, axisOut);
  });
  // tie: knot under the collar and a blade down the shirt front
  mk('garm_tie', (B) => {
    B.grid(4, 16, false, (u, v) => {
      const y = lerp(1.505, 1.085, v), w = v < 0.06 ? 0.016 : lerp(0.02, 0.043, sm(0.06, 0.9, v)), point = v > 0.94 ? (v - 0.94) / 0.06 : 0;
      const x = (u - 0.5) * 2 * w * (1 - point * (1 - Math.abs(u - 0.5) * 2)) ;
      const yy = y - point * 0 - (v > 0.94 ? 0.02 * (1 - Math.abs(u - 0.5) * 2) * point : 0);
      const ang = x / 0.12;
      const pts = surf(yy, ang, 0.006 + (v < 0.06 ? 0.008 : 0.002) + 0.003 * sm(0.3, 0.9, v) * 0);
      return [pts, [u * 0.08, v * 0.4], [0, -1, 0], [0, 0, 9, 0], probe(yy, 0, 0).w];
    }, axisOut);
  }, false);
  // hood lying on the shoulders behind the neck
  // a hood worn down: a flattened fold of fabric lying across the back of the shoulders, from beside the neck round the
  // back (never in front of it: a ring all the way round read as an inflatable collar in close-ups)
  mk('garm_hood', (B) => {
    B.grid(26, 8, true, (u, v) => {
      const ang = lerp(1.25, TAU - 1.25, u), a = v * TAU, mid = Math.sin(Math.PI * u), r = 0.012 + 0.014 * mid, sq = 0.45 + 0.25 * mid;
      const yc = 1.49 - 0.025 * mid, out = 0.012 + 0.012 * mid;
      const pts = M4.map((m) => { const c = probe(yc, ang, m); const e = out + r * (1 + Math.cos(a)) * 0.9; return [c.p[0] + c.n[0] * e, yc + r * Math.sin(a) * sq, c.p[2] + c.n[2] * e]; });
      return [pts, [u * 0.4, v * 0.1], [0, -1, 0], [0, 0, 7, 0], probe(1.48, ang, 0).w];
    }, (x, y, z) => [0, 1.49, -0.005]);
  });
  // armour carrier: front and back plates with pouches
  mk('garm_armor', (B) => {
    for (const back of [0, 1]) {
      B.grid(16, 8, false, (u, v) => {
        const a0 = back ? Math.PI : 0, ang = a0 + lerp(-1.15, 1.15, u), y = lerp(1.04, back ? 1.46 : 1.42, v);
        const pts = surf(y, ang, 0.034 + 0.004 * Math.sin(Math.PI * u));
        return [pts, [u * 0.3, y], [0, -1, 0], [0, 0, 10, 0], probe(y, ang, 0).w];
      }, axisOut);
    }
    for (const [ang, y, w, h] of [[-0.55, 1.12, 0.055, 0.07], [0, 1.12, 0.06, 0.07], [0.55, 1.12, 0.055, 0.07], [0.45, 1.34, 0.04, 0.08]]) {
      B.grid(4, 4, true, (u, v) => {
        const k = u * TAU + Math.PI / 4, ex = Math.cos(k) * Math.SQRT2, ey = Math.sin(k) * Math.SQRT2; const yy = y + clamp(ey, -1, 1) * h / 2, aa = ang + clamp(ex, -1, 1) * w / 2 / 0.16;
        const pts = surf(yy, aa, 0.036 + 0.024 * (v > 0.5 ? 1 : 0) * (v < 1 ? 1 : 0.9));
        return [pts, [u * 0.2, v * 0.1], [0, -1, 0], [0, 0, 11, 0], probe(yy, aa, 0).w];
      }, axisOut);
    }
  });
  return out;
}

export const ATT = {};
export function buildAttachments(Q, midBody) {
  const out = { ...buildHair(), ...buildBeards(), ...buildHats() };
  if (midBody) Object.assign(out, buildGarments(bodyProbe(midBody)));
  for (const k in out) ATT[k] = true;
  return out;
}
