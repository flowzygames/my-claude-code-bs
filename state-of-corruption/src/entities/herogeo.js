// Hero heads, part 2: the mesh. The sculpt (herosdf.js) is sampled by a grid of rays fired from inside the skull.
// Columns crowd onto the face and rows onto the eyes and mouth; the eye apertures and the mouth are real slits in the
// topology, so lids can close over the eyeballs and the lips can part. Lid margins, inner lips, the mouth bag, teeth,
// tongue, ears and lashes are added around the slits. Every expression / viseme shape is produced by re-running the
// same builder with different lid / deformation settings, so all shapes share one topology (morph targets).
import { sculpt } from './herosdf.js';

const D2R = Math.PI / 180;
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

// inverse-CDF warp: n+1 samples between a and b whose spacing is proportional to 1 / density(x)
function warp(density, a, b, n) {
  const S = 2048, cdf = new Float64Array(S + 1); let acc = 0;
  for (let i = 0; i <= S; i++) { const x = a + (b - a) * i / S; if (i > 0) acc += density(x - (b - a) / S / 2); cdf[i] = acc; }
  const out = new Float64Array(n + 1); let k = 0;
  for (let i = 0; i <= n; i++) {
    const want = acc * i / n; while (k < S && cdf[k + 1] < want) k++;
    const c0 = cdf[k], c1 = cdf[Math.min(S, k + 1)], f = c1 > c0 ? (want - c0) / (c1 - c0) : 0;
    out[i] = a + (b - a) * (k + f) / S;
  }
  out[0] = a; out[n] = b; return out;
}
const gauss = (x, c, s) => Math.exp(-((x - c) * (x - c)) / (2 * s * s));
// linear interpolation in a monotonic table
function interp(xs, ys, x) {
  const n = xs.length; if (x <= xs[0]) return ys[0]; if (x >= xs[n - 1]) return ys[n - 1];
  let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (xs[m] <= x) lo = m; else hi = m; }
  const f = (x - xs[lo]) / (xs[hi] - xs[lo]); return ys[lo] + (ys[hi] - ys[lo]) * f;
}

export const GRID = { NU: 96, NV: 74 };

// The ray from the head centre for direction angles (theta azimuth from +z toward +x, phi elevation)
function dirOf(th, ph, out) { const c = Math.cos(ph); out[0] = Math.sin(th) * c; out[1] = Math.sin(ph); out[2] = Math.cos(th) * c; return out; }
function angOf(C, x, y, z) { const dx = x - C[0], dy = y - C[1], dz = z - C[2]; return [Math.atan2(dx, dz), Math.atan2(dy, Math.sqrt(dx * dx + dz * dz))]; }

// ---------------------------------------------------------------------------------------------------------------
// Topology: everything that does not change between shapes (grid angles, slit columns, index buffer, uvs, tags)
export function buildTopology(P) {
  const { clay, L } = sculpt(P);
  const { NU, NV } = GRID, C = L.centre;
  const eyeTh = Math.atan2(L.eye[0], L.eye[2] - C[2]);
  // columns: dense over the face, densest across the eyes and down the midline
  const th = warp((t) => 0.2 + 0.85 * smooth(1.45, 0.75, Math.abs(t)) + 0.9 * gauss(Math.abs(t), eyeTh, 0.13) + 0.55 * gauss(t, 0, 0.17), 0, Math.PI, NU / 2);
  const theta = new Float64Array(NU + 1);
  for (let i = 0; i <= NU; i++) { const k = i - NU / 2; theta[i] = k < 0 ? -th[-k] : th[k]; }
  // rows: neck to crown, densest on the lids and lips
  const eyePh = angOf(C, ...L.eye)[1], mouthPh = angOf(C, 0, L.mouthY, L.mouthZ)[1], nosePh = angOf(C, ...L.noseTip)[1];
  const PH0 = -80 * D2R, PH1 = 86 * D2R;
  const phi0 = warp((p) => 0.28 + 0.85 * smooth(0.55, 0.15, p) * smooth(-1.2, -0.95, p) + 1.6 * gauss(p, eyePh, 0.055) + 1.5 * gauss(p, mouthPh, 0.07) + 0.5 * gauss(p, nosePh, 0.08) + 0.35 * gauss(p, -1.0, 0.08), PH0, PH1, NV);
  const nearestRow = (p) => { let b = 0; for (let j = 1; j <= NV; j++) if (Math.abs(phi0[j] - p) < Math.abs(phi0[b] - p)) b = j; return b; };
  const nearestCol = (t) => { let b = 0; for (let i = 1; i <= NU; i++) if (Math.abs(theta[i] - t) < Math.abs(theta[b] - t)) b = i; return b; };

  // ---- the mouth slit: a curve on the lip parting line, as angles
  const mw = L.mouthW / 2, mouthCurve = (x) => { const k = x / mw; return [x, L.mouthY + 0.0012 * k * k * (P.mouthCurve || 0) - 0.0006 * k * k, L.mouthZ - 0.006 - 0.0125 * k * k * (1 + 0.25 * P.lipProj / 0.005)]; };
  const mT = [], mP = [];
  for (let s = -40; s <= 40; s++) { const p = mouthCurve(mw * s / 40); const a = angOf(C, ...p); mT.push(a[0]); mP.push(a[1]); }
  const jm = nearestRow(mP[40]), ma = nearestCol(mT[0]), mb = nearestCol(mT[80]);
  // ---- the eye slits: the lid margins on the eyeball, as angles (left eye; the right mirrors)
  const E = L.eye, R = L.re + L.lidT;
  const eyeW = P.eyeW, tilt = P.canthal, opn = P.eyeOpen;
  // 2D aperture in the eye's front plane, s from -1 (inner corner) to 1 (outer corner)
  const lidCurves = (open, upOff = 0, loOff = 0) => {
    const up = [], lo = [];
    for (let k = 0; k <= 40; k++) {
      const s = -1 + 2 * k / 40, base = (s + 1) / 2 * tilt * 0.006 + (s < 0 ? 0.0006 * s : 0); // corner heights (tilt)
      const env = Math.pow(Math.max(0, 1 - s * s), 0.62);
      const hu = 0.0047 * open * env * (1 + 0.1 * Math.sin((s + 0.45) * 1.6)) + upOff * env; // the upper peak sits medial
      const hl = 0.0049 * Math.pow(Math.max(0, 1 - s * s), 0.8) * (0.85 + 0.15 * open) * (1 + 0.12 * (s + 0.1)) - loOff * env; // the lower one lateral
      const x = E[0] + s * eyeW / 2 - 0.0008;
      const cy = E[1] + base - 0.0003;
      up.push(onEye(x, cy + hu, E, R)); lo.push(onEye(x, cy - hl, E, R));
    }
    return { up, lo };
  };
  const lc = lidCurves(opn);
  const eTh = lc.up.map((p) => angOf(C, ...p)[0]);
  const ea = nearestCol(eTh[0]), eb = nearestCol(eTh[40]);
  const je = nearestRow(angOf(C, ...E)[1]);

  // per-column bends that make the slit rows follow the curves
  const bendM = new Float64Array(NU + 1), bendE = new Float64Array(NU + 1), inM = new Uint8Array(NU + 1), inE = new Int8Array(NU + 1);
  const eMid = lc.up.map((p, k) => (angOf(C, ...p)[1] + angOf(C, ...lc.lo[k])[1]) / 2);
  for (let i = 0; i <= NU; i++) {
    const t = theta[i];
    // mouth
    { const tc = Math.max(mT[0], Math.min(mT[80], t)), b = interp(mT, mP, tc) - phi0[jm], out = Math.abs(t) - mT[80]; bendM[i] = b * (out > 0 ? Math.exp(-out / 0.08) : 1); }
    if (i > ma && i < mb) inM[i] = 1;
    // eyes (mirrored)
    const at = Math.abs(t), sg = t >= 0 ? 1 : -1;
    const tc = Math.max(eTh[0], Math.min(eTh[40], at)), d = at < eTh[0] ? eTh[0] - at : at > eTh[40] ? at - eTh[40] : 0;
    bendE[i] = (interp(eTh, eMid, tc) - phi0[je]) * Math.exp(-d / 0.07);
    const ii = sg > 0 ? i : NU - i;
    if (ii > ea && ii < eb) inE[i] = sg;
  }
  return { P, clay, L, theta, phi0, jm, ma, mb, je, ea, eb, bendM, bendE, inM, inE, eTh, lidCurves, mouthCurve, nearestRow, nearestCol, open: opn };
}
// project a point onto the lid sphere of the eye, keeping x and y
function onEye(x, y, E, R) { const dx = x - E[0], dy = y - E[1], q = R * R - dx * dx - dy * dy; return [x, y, E[2] + Math.sqrt(Math.max(q, R * R * 0.04))]; }

// ---------------------------------------------------------------------------------------------------------------
// Build one shape of the skin grid. S: { lidL, lidR: [upper open, lower open] multipliers }
// Returns positions of grid + slit copies, in the vertex order fixed by makeIndex().
export function buildSkin(T, S = {}, base = null) {
  const { NU, NV } = GRID, { clay, L, theta, phi0, jm, je, bendM, bendE, inM, inE, eTh, lidCurves } = T, C = L.centre;
  const W = NU + 1;
  const nGrid = W * (NV + 1) + 1;
  // per-eye lid curves for this shape
  const eyes = {};
  for (const side of [1, -1]) {
    const lid = side > 0 ? (S.lidL || [1, 1]) : (S.lidR || [1, 1]);
    const lc = lidCurves(T.open, 0, 0);
    // upper and lower margin elevations along the eye (as functions of theta)
    const upPh = lc.up.map((p) => angOf(C, ...p)[1]), loPh = lc.lo.map((p) => angOf(C, ...p)[1]);
    const mid = upPh.map((u, k) => (u + loPh[k]) / 2);
    // lid motion: upper lid closes toward a line 25% of the way up from the lower margin; lower lid rises a little
    const closeLine = upPh.map((u, k) => lerp(loPh[k], u, 0.2));
    const U = upPh.map((u, k) => lerp(closeLine[k], u, lid[0]) - mid[k]);
    const Lo = loPh.map((l, k) => mid[k] - lerp(lerp(l, closeLine[k], 0.45), l, Math.min(1, lid[1])));
    eyes[side] = { U, Lo, mid };
  }
  const pos = base ? new Float32Array(base) : new Float32Array((nGrid + 2 * W) * 3);
  const dir = [0, 0, 0];
  const K = 8; // rows each side of the eye slit that are redistributed over the lids
  const nSlit = [];
  let hint = 0;
  const put = (vi, th, ph) => { dirOf(th, ph, dir); const t = clay.hit(C[0], C[1], C[2], dir[0], dir[1], dir[2], 0.3, hint); hint = t; pos[vi * 3] = C[0] + dir[0] * t; pos[vi * 3 + 1] = C[1] + dir[1] * t; pos[vi * 3 + 2] = C[2] + dir[2] * t; };
  const sigM = 5.5, sigE = 5;
  for (let j = 0; j <= NV; j++) {
    for (let i = 0; i <= NU; i++) {
      let ph = phi0[j] + bendM[i] * Math.exp(-((j - jm) * (j - jm)) / (2 * sigM * sigM)) + bendE[i] * Math.exp(-((j - je) * (j - je)) / (2 * sigE * sigE));
      let phUp = null;
      // eye opening: the rows within K of the slit are redistributed between the lid margins and the natural rows
      const at = Math.abs(theta[i]), sg = theta[i] >= 0 ? 1 : -1, e = eyes[sg];
      if (at > eTh[0] - 0.25 && at < eTh[40] + 0.25 && Math.abs(j - je) <= K) {
        const tc = Math.max(eTh[0], Math.min(eTh[40], at)), fall = at < eTh[0] ? Math.exp(-(eTh[0] - at) / 0.02) : at > eTh[40] ? Math.exp(-(at - eTh[40]) / 0.02) : 1;
        const U = interp(eTh, e.U, tc) * fall, Lo = interp(eTh, e.Lo, tc) * fall;
        const nat = (jj) => phi0[jj] + bendM[i] * Math.exp(-((jj - jm) * (jj - jm)) / (2 * sigM * sigM)) + bendE[i] * Math.exp(-((jj - je) * (jj - je)) / (2 * sigE * sigE));
        const base = nat(je);
        if (j > je) ph = lerp(base + U, nat(je + K), Math.pow((j - je) / K, 1.15));
        else if (j < je) ph = lerp(base - Lo, nat(je - K), Math.pow((je - j) / K, 1.1));
        else { phUp = base + U; ph = base - Lo; }
        if (!inE[i]) phUp = null;
      }
      const vi = j * W + i;
      if (base && !(Math.abs(j - je) <= K && at > eTh[0] - 0.25 && at < eTh[40] + 0.25)) continue;
      put(vi, theta[i], ph);
      if (j === je && phUp !== null) nSlit.push([vi, theta[i], phUp]);
      if (j === jm && inM[i]) nSlit.push([vi, theta[i], ph]);
    }
  }
  // crown point
  if (!base) put(nGrid - 1, 0, Math.PI / 2 - 0.0001);
  // slit copies (upper sides): stored after the grid in a fixed order (all slit columns, left to right per slit)
  let k = nGrid;
  const order = T.slitOrder;
  for (const [vi, th, ph] of nSlit) { const idx = order.get(vi); if (!base || T.inE[vi % W]) put(nGrid + idx, th, ph); k++; }
  void k;
  return pos;
}

// ---------------------------------------------------------------------------------------------------------------
// Index buffer, uvs and slit bookkeeping (computed once per head)
export function makeIndex(T) {
  const { NU, NV } = GRID, W = NU + 1, nGrid = W * (NV + 1) + 1;
  const { jm, je, inM, inE } = T;
  // slit copies: the grid vertex is the lower side; each interior slit column gets an upper copy
  const order = new Map(); let n = 0;
  const slitE = { 1: [], [-1]: [] }, slitM = [];
  for (let i = 0; i <= NU; i++) if (inE[i]) { order.set(je * W + i, n++); slitE[inE[i]].push(i); }
  for (let i = 0; i <= NU; i++) if (inM[i]) { order.set(jm * W + i, n++); slitM.push(i); }
  T.slitOrder = order;
  const up = (j, i) => { const vi = j * W + i; if ((j === je && inE[i]) || (j === jm && inM[i])) return nGrid + order.get(vi); return vi; };
  const idx = [];
  for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) {
    // quads above a slit row take the upper copies of its vertices
    const a = up(j, i), b = up(j, i + 1), c = j * W + W + i, d = j * W + W + i + 1;
    idx.push(a, b, c, b, d, c);
  }
  const top = nGrid - 1;
  for (let i = 0; i < NU; i++) idx.push(NV * W + i, NV * W + i + 1, top);
  const nVert = nGrid + n;
  const uv = new Float32Array(nVert * 2);
  for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) { const v = j * W + i; uv[v * 2] = i / NU; uv[v * 2 + 1] = j / NV * UV_HEAD; }
  uv[top * 2] = 0.5; uv[top * 2 + 1] = UV_HEAD;
  for (const [vi, k] of order) { uv[(nGrid + k) * 2] = uv[vi * 2]; uv[(nGrid + k) * 2 + 1] = uv[vi * 2 + 1]; }
  return { idx, uv, nVert, nGrid, W, slitE, slitM, order };
}
export const UV_HEAD = 0.86; // the head grid uses v in [0, UV_HEAD]; the ears live in the strip above
