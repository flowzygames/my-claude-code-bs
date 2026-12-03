// Hero heads, part 3: everything around the skin grid, and the shapes. Lid margins and inner lips close the slits;
// the ears, mouth bag, teeth, tongue and lashes are added; then every expression / viseme is built as a morph
// target that shares the topology. Lid shapes re-run the projection with the lids moved; mouth, brow and cheek
// shapes are smooth displacement fields evaluated on the rest pose (with per-vertex tags that split the lips).
import * as THREE from 'three';
import { GRID, UV_HEAD, buildTopology, makeIndex, buildSkin } from './herogeo.js';

const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

// vertex tags
export const TAG = { SKIN: 0, ULIP: 1, LLIP: 2, UTEETH: 3, JAW: 4, EAR: 5, LID: 6, BAG: 7 };
// material groups
export const GRP = { SKIN: 0, MOUTH: 1, TEETH: 2, TONGUE: 3, LASH: 4 };
// morph targets: lid shapes are re-projected, the rest are displacement fields
export const SHAPES = ['blinkL', 'blinkR', 'lidUp', 'squint', 'jaw', 'wide', 'pucker', 'press', 'fv', 'upLip', 'loLip', 'smile', 'frown', 'browUp', 'browIn', 'browDown', 'sneer'];
const LID_SHAPES = { blinkL: { lidL: [0, 1.05] }, blinkR: { lidR: [0, 1.05] }, lidUp: { lidL: [1.3, 1], lidR: [1.3, 1] }, squint: { lidL: [0.82, 0.45], lidR: [0.82, 0.45] } };

// ---------------------------------------------------------------------------------------------------------------
// A small mesh builder: positions are recomputed per shape by `fill(pos, skin)`; topology, uvs, masks are fixed.
class Part {
  constructor(name, grp) { this.name = name; this.grp = grp; this.n = 0; this.idx = []; this.uv = []; this.mask = []; this.tag = []; this.anchor = []; }
}

export function buildHero(P) {
  const T = buildTopology(P), I = makeIndex(T), L = T.L;
  const { NU } = GRID, W = I.W;
  const rest = buildSkin(T);
  const nSkin = I.nVert;
  // ---- per-vertex data for the skin
  const parts = [];
  const skinUv = I.uv;
  // tags on the skin grid: the rows above / below the mouth slit near the lips
  const skinTag = new Uint8Array(nSkin);
  for (let v = 0; v < nSkin; v++) {
    let j, i; if (v < I.nGrid) { j = Math.floor(v / W); i = v % W; } else { j = -1; i = -1; }
    if (v >= I.nGrid) { // a slit copy: upper side
      for (const [vi, k] of I.order) if (I.nGrid + k === v) { j = Math.floor(vi / W); i = vi % W; skinTag[v] = j === T.jm ? TAG.ULIP : TAG.LID; }
      continue;
    }
    if (Math.abs(theta(T, i)) < 0.5 && Math.abs(j - T.jm) <= 9) skinTag[v] = j > T.jm ? TAG.ULIP : j < T.jm ? TAG.LLIP : (T.inM[i] ? TAG.LLIP : TAG.SKIN);
    if (Math.abs(j - T.je) <= 2 && T.inE[i]) skinTag[v] = TAG.LID;
  }
  // ---- eye lid margins: two rows inward from each slit edge
  const E = L.eye, re = L.re;
  const eyeEdges = [];
  for (const sg of [1, -1]) {
    const cols = []; for (let i = 0; i <= NU; i++) { const ii = sg > 0 ? i : NU - i; if (ii >= T.ea && ii <= T.eb) cols.push(i); }
    cols.sort((a, b) => a - b);
    const lower = cols.map((i) => T.je * W + i);
    const upper = cols.map((i) => (T.inE[i] ? I.nGrid + I.order.get(T.je * W + i) : T.je * W + i));
    eyeEdges.push({ sg, cols, lower, upper });
  }
  const mouthCols = []; for (let i = T.ma; i <= T.mb; i++) mouthCols.push(i);
  const mouthLower = mouthCols.map((i) => T.jm * W + i), mouthUpper = mouthCols.map((i) => (T.inM[i] ? I.nGrid + I.order.get(T.jm * W + i) : T.jm * W + i));

  // vertex layout: [skin | eye margins | inner lips | ears | mouth bag | teeth | tongue | lashes]
  let N = nSkin;
  const seg = {};
  const strips = []; // { edge: [skin vertex ids], rows, kind, sg, upper }
  for (const e of eyeEdges) for (const up of [true, false]) { strips.push({ kind: 'lid', sg: e.sg, upper: up, edge: up ? e.upper : e.lower, cols: e.cols, rows: 2, base: N }); N += e.cols.length * 2; }
  for (const up of [true, false]) { strips.push({ kind: 'lip', upper: up, edge: up ? mouthUpper : mouthLower, cols: mouthCols, rows: 3, base: N }); N += mouthCols.length * 3; }
  seg.strips = [nSkin, N];
  // ears
  const EAR = earTemplate(P, T.clay);
  const earBase = N; N += EAR.n * 2; seg.ears = [earBase, N];
  // mouth bag (an ellipsoid seen from inside)
  const BAG = bagTemplate(); const bagBase = N; N += BAG.n; seg.bag = [bagBase, N];
  // teeth
  const TEETH = teethTemplate(P, L); const teethBase = N; N += TEETH.n; seg.teeth = [teethBase, N];
  // tongue
  const TONGUE = tongueTemplate(); const tongueBase = N; N += TONGUE.n; seg.tongue = [tongueBase, N];
  // lashes: a ribbon per lid edge
  const lashStrips = [];
  for (const e of eyeEdges) for (const up of [true, false]) { const r = { sg: e.sg, upper: up, edge: up ? e.upper : e.lower, cols: e.cols, rows: 4, base: N }; lashStrips.push(r); N += e.cols.length * 4; }
  seg.lashes = [lashStrips[0].base, N];

  // ---- index / uv / mask / tag / anchor for everything
  const idxSkin = [], idxMouth = [], idxTeeth = [], idxTongue = [], idxLash = [];
  const uv = new Float32Array(N * 2), mask = new Float32Array(N * 4), tag = new Uint8Array(N), anchor = new Int32Array(N);
  uv.set(skinUv);
  for (let v = 0; v < nSkin; v++) { tag[v] = skinTag[v]; anchor[v] = v; }
  for (let k = 0; k < I.idx.length; k++) idxSkin.push(I.idx[k]);
  // strips: rows continue the lid / lip surface inward. Winding follows the grid (upper edges behave like the bottom of
  // a surface going up, lower edges like the top of one going down).
  for (const s of strips) {
    const nc = s.cols.length, at = (r, c) => (r === 0 ? s.edge[c] : s.base + (r - 1) * nc + c);
    for (let r = 1; r <= s.rows; r++) for (let c = 0; c < nc; c++) {
      const v = at(r, c), e = s.edge[c]; uv[v * 2] = uv[e * 2]; uv[v * 2 + 1] = uv[e * 2 + 1];
      tag[v] = s.kind === 'lid' ? TAG.LID : s.upper ? TAG.ULIP : TAG.LLIP; anchor[v] = e;
      const wet = s.kind === 'lid' ? (r >= 1 ? 1 : 0) : Math.min(1, r / 2);
      mask[v * 4] = wet; // wet
      mask[v * 4 + 3] = s.kind === 'lid' ? 1 : 2; // region: 1 lid margin, 2 inner lip
    }
    for (let r = 0; r < s.rows; r++) for (let c = 0; c < nc - 1; c++) {
      // the strip is a surface whose "row" axis runs from the edge (r=0) inward
      const a = at(r, c), b = at(r, c + 1), cc = at(r + 1, c), d = at(r + 1, c + 1);
      if (s.upper) idxSkin.push(cc, d, a, d, b, a); else idxSkin.push(a, b, cc, b, d, cc);
    }
  }
  // ears
  for (let side = 0; side < 2; side++) {
    const base = earBase + side * EAR.n, mir = side === 1;
    for (let v = 0; v < EAR.n; v++) {
      const o = (base + v) * 2; uv[o] = EAR.uv[v * 2] * 0.125 + (side ? 0.25 : 0) + (EAR.back[v] ? 0.125 : 0); uv[o + 1] = UV_HEAD + 0.01 + EAR.uv[v * 2 + 1] * 0.125;
      tag[base + v] = TAG.EAR; anchor[base + v] = base + v;
      mask[(base + v) * 4 + 1] = EAR.thin[v]; mask[(base + v) * 4 + 3] = 3;
    }
    for (let k = 0; k < EAR.idx.length; k += 3) { const a = base + EAR.idx[k], b = base + EAR.idx[k + 1], c = base + EAR.idx[k + 2]; if (mir) idxSkin.push(a, c, b); else idxSkin.push(a, b, c); }
  }
  // mouth bag
  for (let v = 0; v < BAG.n; v++) { const g = bagBase + v; uv[g * 2] = 0.5; uv[g * 2 + 1] = 0.5; tag[g] = BAG.lower[v] ? TAG.JAW : TAG.BAG; anchor[g] = g; mask[g * 4 + 2] = BAG.depth[v]; }
  for (const k of BAG.idx) idxMouth.push(bagBase + k);
  for (let v = 0; v < TEETH.n; v++) { const g = teethBase + v; uv[g * 2] = TEETH.uv[v * 2]; uv[g * 2 + 1] = TEETH.uv[v * 2 + 1]; tag[g] = TEETH.lower[v] ? TAG.JAW : TAG.UTEETH; anchor[g] = g; mask[g * 4 + 2] = TEETH.depth[v]; }
  for (const k of TEETH.idx) idxTeeth.push(teethBase + k);
  for (let v = 0; v < TONGUE.n; v++) { const g = tongueBase + v; uv[g * 2] = TONGUE.uv[v * 2]; uv[g * 2 + 1] = TONGUE.uv[v * 2 + 1]; tag[g] = TAG.JAW; anchor[g] = g; mask[g * 4 + 2] = TONGUE.depth[v]; }
  for (const k of TONGUE.idx) idxTongue.push(tongueBase + k);
  for (const s of lashStrips) {
    const nc = s.cols.length;
    for (let r = 0; r < s.rows; r++) for (let c = 0; c < nc; c++) { const v = s.base + r * nc + c; uv[v * 2] = c / (nc - 1); uv[v * 2 + 1] = (s.upper ? 0 : 0.5) + r / (s.rows - 1) * 0.5; tag[v] = TAG.LID; anchor[v] = s.edge[c]; }
    for (let r = 0; r < s.rows - 1; r++) for (let c = 0; c < nc - 1; c++) { const a = s.base + r * nc + c, b = a + 1, cc = a + nc, d = cc + 1; idxLash.push(a, b, cc, b, d, cc); }
  }

  // ---- the mouth parts' placement: on the real stomion (the slit row sits below L.mouthY), pushed back so that no
  // tooth or the tongue reaches within GAP of the front of the skin above / below it when the lips are closed
  const MO = fitMouth(rest, I.idx, mouthLower, TEETH, TONGUE);
  // ---- positions for a shape
  const lidPos = (S) => buildSkin(T, S, rest);
  const fill = (skin) => {
    const pos = new Float32Array(N * 3); pos.set(skin);
    const p = (v) => [pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2]];
    // lid margins: from the edge straight in toward the eyeball (a wall), then tucked under the lid
    for (const s of strips) {
      const nc = s.cols.length;
      for (let c = 0; c < nc; c++) {
        const e = p(s.edge[c]);
        if (s.kind === 'lid') {
          const Ec = [E[0] * s.sg, E[1], E[2]], dx = e[0] - Ec[0], dy = e[1] - Ec[1], dz = e[2] - Ec[2], dl = Math.hypot(dx, dy, dz) || 1;
          const corner = c === 0 || c === nc - 1;
          // row 1: on the globe just outside the cornea's sweep; row 2: a little under the lid
          const r1 = re + 0.00025, r2 = re - 0.0006, tuck = (s.upper ? 1 : -1) * 0.0016;
          const q1 = [Ec[0] + dx / dl * r1, Ec[1] + dy / dl * r1, Ec[2] + dz / dl * r1];
          let q2x = Ec[0] + dx / dl * r2, q2y = Ec[1] + dy / dl * r2 + tuck, q2z = Ec[2] + dz / dl * r2 - 0.0008;
          const k1 = s.base + c, k2 = s.base + nc + c;
          if (corner) { pos.set(e, k1 * 3); pos.set([e[0], e[1], e[2] - 0.0012], k2 * 3); continue; }
          pos[k1 * 3] = q1[0]; pos[k1 * 3 + 1] = q1[1]; pos[k1 * 3 + 2] = q1[2];
          pos[k2 * 3] = q2x; pos[k2 * 3 + 1] = q2y; pos[k2 * 3 + 2] = q2z;
        } else {
          // inner lips: roll back into the mouth (wet mucosa), ending inside the mouth bag
          const sgn = s.upper ? 1 : -1, cx = Math.abs(c / (nc - 1) - 0.5) * 2, depth = 1 - 0.55 * cx * cx;
          const offs = [[0, 0.0006, -0.0032], [0, 0.0028, -0.0068], [0, 0.0055, -0.0105]];
          for (let r = 0; r < 3; r++) { const k = s.base + r * nc + c, o = offs[r]; pos[k * 3] = e[0] * (1 - 0.06 * (r + 1) * cx); pos[k * 3 + 1] = e[1] + sgn * o[1] * depth; pos[k * 3 + 2] = e[2] + o[2] * depth; }
        }
      }
    }
    // ears
    for (let side = 0; side < 2; side++) { const base = earBase + side * EAR.n, sg = side === 0 ? 1 : -1; for (let v = 0; v < EAR.n; v++) { pos[(base + v) * 3] = EAR.pos[v * 3] * sg; pos[(base + v) * 3 + 1] = EAR.pos[v * 3 + 1]; pos[(base + v) * 3 + 2] = EAR.pos[v * 3 + 2]; } }
    // mouth parts
    // relative to the stomion (where the lips actually meet), each part set back until it is behind the closed lips
    const my0 = MO.y;
    for (let v = 0; v < BAG.n; v++) { const g = bagBase + v; pos[g * 3] = BAG.pos[v * 3]; pos[g * 3 + 1] = BAG.pos[v * 3 + 1] + my0; pos[g * 3 + 2] = BAG.pos[v * 3 + 2] + MO.bag; }
    for (let v = 0; v < TEETH.n; v++) { const g = teethBase + v; pos[g * 3] = TEETH.pos[v * 3]; pos[g * 3 + 1] = TEETH.pos[v * 3 + 1] + my0; pos[g * 3 + 2] = TEETH.pos[v * 3 + 2] + (TEETH.lower[v] ? MO.lo : MO.up); }
    for (let v = 0; v < TONGUE.n; v++) { const g = tongueBase + v; pos[g * 3] = TONGUE.pos[v * 3]; pos[g * 3 + 1] = TONGUE.pos[v * 3 + 1] + my0; pos[g * 3 + 2] = TONGUE.pos[v * 3 + 2] + MO.tongue; }
    // lashes: rooted on the lid edge, sweeping out from the eye and curling away from the opening
    for (const s of lashStrips) {
      const nc = s.cols.length, Ec = [E[0] * s.sg, E[1], E[2]];
      for (let c = 0; c < nc; c++) {
        const e = p(s.edge[c]), u = c / (nc - 1), inner = s.sg > 0 ? 1 - u : u; // 0 at the inner corner
        const len = (s.upper ? (P.male > 0.5 ? 0.0074 : 0.0088) : 0.0034) * Math.pow(Math.sin(Math.PI * Math.min(1, inner * 0.92 + 0.06)), 0.55) * (0.35 + 0.65 * smooth(0, 0.35, inner)) * (P.lash || 1);
        const ox = e[0] - Ec[0], oy = e[1] - Ec[1], oz = e[2] - Ec[2], ol = Math.hypot(ox, oy, oz) || 1;
        const nx = ox / ol, ny = oy / ol, nz = oz / ol, up = s.upper ? 1 : -1;
        for (let r = 0; r < 4; r++) {
          const t = r / 3, curl = t * t * 0.55;
          const k = s.base + r * nc + c;
          // out along the globe normal, then up (or down) and a little toward the outer corner
          pos[k * 3] = e[0] + nx * len * t * 0.9 + s.sg * len * t * 0.15 * inner;
          pos[k * 3 + 1] = e[1] + ny * len * t * 0.5 + up * len * (t * 0.18 + curl * 0.8);
          pos[k * 3 + 2] = e[2] + nz * len * t * 0.95 + 0.0006 * t - len * curl * 0.25 + 0.0002;
        }
      }
    }
    return pos;
  };
  const restPos = fill(rest);

  // ---- displacement fields (mouth, brows, cheeks), evaluated at each vertex's anchor in the rest pose
  const D = makeFields(P, L, tag, anchor, restPos, N);
  // ---- geometry
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(restPos, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setAttribute('aMask', new THREE.BufferAttribute(mask, 4));
  const all = [];
  const add = (list, g) => { const start = all.length; for (const k of list) all.push(k); geo.addGroup(start, list.length, g); };
  add(idxSkin, GRP.SKIN); add(idxMouth, GRP.MOUTH); add(idxTeeth, GRP.TEETH); add(idxTongue, GRP.TONGUE); add(idxLash, GRP.LASH);
  geo.setIndex(all);
  geo.computeVertexNormals();
  smoothSkinNormals(geo, T, nSkin);
  const restN = geo.attributes.normal.array.slice();
  // morph targets
  const mp = [], mn = [];
  const tmp = new THREE.BufferGeometry(); tmp.setIndex(all); tmp.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
  for (const name of SHAPES) {
    let pos;
    if (LID_SHAPES[name]) pos = fill(lidPos(LID_SHAPES[name]));
    else { pos = restPos.slice(); D.apply(name, pos); }
    tmp.attributes.position.array.set(pos); tmp.attributes.position.needsUpdate = true; tmp.computeVertexNormals();
    const dn = tmp.attributes.normal.array, d = new Float32Array(N * 3), nn = new Float32Array(N * 3);
    let changed = 0;
    for (let k = 0; k < N * 3; k++) { d[k] = pos[k] - restPos[k]; if (Math.abs(d[k]) > 1e-7) changed++; }
    // normal deltas relative to the mesh's own rest normals (restN may be smoother on the skin)
    const rn = restMeshNormals(tmp, restPos);
    for (let k = 0; k < N * 3; k++) nn[k] = (dn[k] - rn[k]);
    const a = new THREE.BufferAttribute(d, 3); a.name = name; mp.push(a);
    const b = new THREE.BufferAttribute(nn, 3); b.name = name; mn.push(b);
    void changed;
  }
  geo.morphAttributes.position = mp; geo.morphAttributes.normal = mn; geo.morphTargetsRelative = true;
  geo.attributes.normal.array.set(restN);
  geo.computeBoundingSphere();
  return { geo, T, I, L, seg, tag, anchor, N, nSkin, restPos, EAR };
}
let _rn = null, _rnKey = null;
function restMeshNormals(tmp, restPos) {
  if (_rnKey === restPos) return _rn;
  const save = tmp.attributes.position.array.slice();
  tmp.attributes.position.array.set(restPos); tmp.computeVertexNormals(); _rn = tmp.attributes.normal.array.slice(); _rnKey = restPos;
  tmp.attributes.position.array.set(save); tmp.computeVertexNormals();
  return _rn;
}
function theta(T, i) { return T.theta[i]; }

// Teeth, tongue and mouth bag placement. The skin's front surface around the mouth is rasterised into a depth map (the
// frontmost z at each x, y); each part's template (built relative to the stomion) is then moved forward or back so its
// nearest vertex stays GAP behind the skin, upper and lower arches separately (the lower lip recedes faster).
const GAP = 0.0028;
function fitMouth(skin, idx, slitLower, TEETH, TONGUE) {
  let sv = slitLower[0]; for (const v of slitLower) if (Math.abs(skin[v * 3]) < Math.abs(skin[sv * 3])) sv = v;
  const sy = skin[sv * 3 + 1], sz = skin[sv * 3 + 2];
  const X0 = -0.05, Y0 = sy - 0.03, R = 0.0006, NX = Math.ceil(0.1 / R), NY = Math.ceil(0.055 / R), zb = new Float32Array(NX * NY).fill(-1);
  for (let t = 0; t < idx.length; t += 3) {
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const ax = skin[a], ay = skin[a + 1], az = skin[a + 2], bx = skin[b], by = skin[b + 1], bz = skin[b + 2], cx = skin[c], cy = skin[c + 1], cz = skin[c + 2];
    if (az < 0 && bz < 0 && cz < 0) continue;
    const i0 = Math.max(0, Math.floor((Math.min(ax, bx, cx) - X0) / R)), i1 = Math.min(NX - 1, Math.ceil((Math.max(ax, bx, cx) - X0) / R));
    const j0 = Math.max(0, Math.floor((Math.min(ay, by, cy) - Y0) / R)), j1 = Math.min(NY - 1, Math.ceil((Math.max(ay, by, cy) - Y0) / R));
    if (i0 > i1 || j0 > j1) continue;
    const d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy); if (Math.abs(d) < 1e-14) continue;
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const x = X0 + (i + 0.5) * R, y = Y0 + (j + 0.5) * R;
      const l1 = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / d, l2 = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / d, l3 = 1 - l1 - l2;
      if (l1 < -1e-4 || l2 < -1e-4 || l3 < -1e-4) continue;
      const z = l1 * az + l2 * bz + l3 * cz, k = j * NX + i; if (z > zb[k]) zb[k] = z;
    }
  }
  // the frontmost skin within a small neighbourhood (a part must clear the lips around it, not just straight ahead)
  const skinZ = (x, y) => { const i = Math.round((x - X0) / R - 0.5), j = Math.round((y - Y0) / R - 0.5); let z = -1; for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) { const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= NX || jj >= NY) continue; const q = zb[jj * NX + ii]; if (q > -1 && (z === -1 || q < z)) z = q; } return z; };
  const fit = (P, n, pick) => { let off = 0.01; for (let v = 0; v < n; v++) { if (pick && !pick(v)) continue; const x = P[v * 3], y = P[v * 3 + 1] + sy, z = P[v * 3 + 2] + sz, f = skinZ(x, y); if (f === -1) continue; off = Math.min(off, f - GAP - z); } return sz + Math.max(-0.02, Math.min(0.004, off)); };
  const up = fit(TEETH.pos, TEETH.n, (v) => !TEETH.lower[v]), lo = Math.min(fit(TEETH.pos, TEETH.n, (v) => TEETH.lower[v]), up - 0.0012);
  const tongue = Math.min(fit(TONGUE.pos, TONGUE.n), lo - 0.0105); // its tip behind the lower incisors
  return { y: sy, up, lo, tongue, bag: Math.min(up, lo) + 0.003, stom: [0, sy, sz] };
}

// The skin grid's seam column (u = 0 / u = 1) and the slit copies get averaged normals so no crease shows.
function smoothSkinNormals(geo, T, nSkin) {
  const { NU, NV } = GRID, W = NU + 1, n = geo.attributes.normal.array;
  for (let j = 0; j <= NV; j++) { const a = j * W, b = j * W + NU; for (let k = 0; k < 3; k++) { const m = (n[a * 3 + k] + n[b * 3 + k]) / 2; n[a * 3 + k] = n[b * 3 + k] = m; } }
  void nSkin; void T;
}

// ---------------------------------------------------------------------------------------------------------------
// Ear: a relief on a flap. Front: helix rim, scapha, Y-shaped antihelix, concha, tragus, antitragus and lobe. Back:
// rolls from the rim to the skull. Built for the left ear (+x) in head space; the right mirrors.
function earTemplate(P, clay) {
  const NA = 44, NR = 16, NB = 5; // angle, front rings, back rings
  const s = (P.earSize || 1) * (P.male > 0.5 ? 1 : 0.92);
  // outline in the ear plane (u back, v up), metres; the front edge is attached to the head
  const OL = [[0.0, 0.016], [0.006, 0.0265], [0.013, 0.0305], [0.021, 0.0285], [0.0272, 0.0205], [0.0295, 0.0095], [0.028, -0.002], [0.0235, -0.013], [0.0185, -0.0225], [0.0145, -0.03], [0.009, -0.0335], [0.0035, -0.0295], [0.0012, -0.021], [-0.0012, -0.011], [-0.0018, -0.002], [-0.0012, 0.007]].map((q) => [q[0] * s, q[1] * s]);
  const c0 = [0.0125 * s, -0.001 * s];
  const angs = OL.map((q) => Math.atan2(q[1] - c0[1], q[0] - c0[0])), rads = OL.map((q) => Math.hypot(q[0] - c0[0], q[1] - c0[1]));
  const outlineR = (a) => { // periodic interpolation of the radius by angle
    let best = 0; const n = OL.length, wrap = (x) => { while (x < 0) x += Math.PI * 2; while (x >= Math.PI * 2) x -= Math.PI * 2; return x; };
    const A = angs.map(wrap), aa = wrap(a); let i0 = -1;
    const order = A.map((v, i) => [v, i]).sort((p, q) => p[0] - q[0]);
    for (let k = 0; k < n; k++) { const cur = order[k], nxt = order[(k + 1) % n]; const span = wrap(nxt[0] - cur[0]) || Math.PI * 2; const d = wrap(aa - cur[0]); if (d <= span) { i0 = k; best = d / span; break; } }
    const r0 = rads[order[i0][1]], r1 = rads[order[(i0 + 1) % n][1]], rm = rads[order[(i0 + n - 1) % n][1]], r2 = rads[order[(i0 + 2) % n][1]], f = best;
    return 0.5 * ((2 * r0) + (-rm + r1) * f + (2 * rm - 5 * r0 + 4 * r1 - r2) * f * f + (-rm + 3 * r0 - 3 * r1 + r2) * f * f * f);
  };
  const g2 = (u, v, cu, cv, su, sv) => Math.exp(-(((u - cu) / su) ** 2) - (((v - cv) / sv) ** 2));
  // distance from a 2D point to a polyline
  const segD = (u, v, pts) => { let d = 1; for (let k = 0; k < pts.length - 1; k++) { const [ax, ay] = pts[k], [bx, by] = pts[k + 1], ux = bx - ax, uy = by - ay, t = Math.max(0, Math.min(1, ((u - ax) * ux + (v - ay) * uy) / (ux * ux + uy * uy))); d = Math.min(d, Math.hypot(u - ax - ux * t, v - ay - uy * t)); } return d; };
  const AH = [[0.0175, -0.0135], [0.0195, -0.004], [0.0185, 0.008], [0.0145, 0.0165], [0.0085, 0.0205]].map((q) => [q[0] * s, q[1] * s]);
  const AH2 = [[0.0185, 0.008], [0.0215, 0.018]].map((q) => [q[0] * s, q[1] * s]);
  const relief = (u, v, r, a) => {
    const front = Math.cos(a) < -0.55 && Math.abs(Math.sin(a)) < 0.75; // the attached front edge: no rim
    const lobe = Math.max(0, Math.min(1, (-0.018 * s - v) / (0.008 * s))) * (u < 0.02 * s ? 1 : 0.4);
    const rimOn = (front ? 0 : 1) * (1 - lobe);
    const rim = rimOn * (0.0032 * Math.exp(-((r - 0.89) ** 2) / 0.0035) - 0.0012 * Math.exp(-((r - 0.75) ** 2) / 0.0025));
    const ah = 0.0026 * Math.exp(-((segD(u, v, AH) / (0.0026 * s)) ** 2)) + 0.002 * Math.exp(-((segD(u, v, AH2) / (0.0022 * s)) ** 2));
    const cq = Math.hypot((u - 0.0075 * s) / (0.0085 * s), (v + 0.003 * s) / (0.0115 * s));
    const concha = -0.0068 * Math.pow(Math.max(0, 1 - cq), 1.2);
    const cymba = -0.0022 * g2(u, v, 0.009 * s, 0.0105 * s, 0.006 * s, 0.003 * s);
    const tragus = 0.0034 * g2(u, v, -0.0004 * s, -0.004 * s, 0.0035 * s, 0.0055 * s);
    const anti = 0.0022 * g2(u, v, 0.0135 * s, -0.0135 * s, 0.0035 * s, 0.003 * s);
    return rim + ah + concha + cymba + tragus + anti + 0.0018 * lobe;
  };
  const out = P.earOut ?? 0.35, tilt = 0.26;
  const O = [0.071, -0.0125, -0.074];
  for (let x = 0.12; x > 0.03; x -= 0.0002) if (clay.d(x, O[1], O[2]) < 0) { O[0] = x - 0.001; break; }
  const ct = Math.cos(tilt), st = Math.sin(tilt);
  const toHead = (u, v, w) => {
    const ww = w + Math.max(0, u - 0.002 * s) * Math.tan(out) + Math.max(0, -v - 0.02 * s) * 0.15;
    return [O[0] + ww, O[1] + v * ct - u * st, O[2] - (u * ct + v * st)];
  };
  const pos = [], uv = [], back = [], thin = [], idx = [];
  for (let k = 0; k <= NR + NB; k++) for (let i = 0; i <= NA; i++) {
    const a = i / NA * Math.PI * 2, R = outlineR(a), ca = Math.cos(a), sa = Math.sin(a);
    const isBack = k > NR;
    let u, v, w;
    if (!isBack) { const r = k / NR; u = c0[0] + ca * R * r; v = c0[1] + sa * R * r; w = relief(u, v, r, a); }
    else {
      const t = (k - NR) / NB, ang = t * Math.PI * 0.55, rr = 1 - 0.05 * Math.sin(ang) - 0.3 * t * t;
      u = c0[0] + ca * R * rr; v = c0[1] + sa * R * rr;
      w = relief(c0[0] + ca * R, c0[1] + sa * R, 1, a) * Math.cos(ang) - 0.0045 * Math.sin(ang) - 0.01 * t * t;
    }
    pos.push(...toHead(u, v, w));
    const rr2 = isBack ? 1 : k / NR;
    uv.push(Math.min(1, Math.max(0, 0.5 + ca * rr2 * 0.48)), Math.min(1, Math.max(0, 0.5 + sa * rr2 * 0.48)));
    back.push(isBack ? 1 : 0);
    thin.push(isBack ? 0.85 : 0.25 + 0.75 * smooth(0.3, 0.9, k / NR));
  }
  const RW = NA + 1;
  for (let k = 0; k < NR + NB; k++) for (let i = 0; i < NA; i++) { const a = k * RW + i, b = a + 1, c = a + RW, d = c + 1; idx.push(a, c, b, b, c, d); }
  return { n: pos.length / 3, pos, uv, back, thin, idx };
}

// mouth bag: an ellipsoid (inside faces) with the dark throat at the back. Positions relative to the stomion.
function bagTemplate() {
  const NU = 18, NV = 12, pos = [], idx = [], lower = [], depth = [];
  for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) {
    const u = i / NU * Math.PI * 2, v = j / NV * Math.PI, sx = Math.sin(v) * Math.cos(u), sy = Math.cos(v), sz = Math.sin(v) * Math.sin(u);
    const x = sx * 0.0215 * (1 - 0.25 * Math.max(0, sz)), y = sy * 0.0135 - 0.0045, z = sz * 0.0205 - 0.0235;
    pos.push(x, y, z); lower.push(y < -0.004 ? 1 : 0); depth.push(smooth(0.006, -0.03, z));
  }
  const R = NU + 1;
  for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) { const a = j * R + i, b = a + 1, c = a + R, d = c + 1; idx.push(a, b, c, b, d, c); }
  return { n: pos.length / 3, pos, idx, lower, depth };
}

// teeth: two arches of rounded boxes (incisors, canines, premolars), positions relative to the stomion
function teethTemplate(P) {
  const pos = [], idx = [], uv = [], lower = [], depth = [];
  const tooth = (cx, cy, cz, w, h, d, yaw, low, k) => {
    const nu = 8, nv = 6, base = pos.length / 3;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const a = i / nu * Math.PI * 2, b = (j / nv - 0.5) * Math.PI;
      const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
      const e = 0.45; // superellipse: boxy
      let x = Math.sign(ca) * Math.pow(Math.abs(ca), e) * Math.pow(Math.abs(cb), e) * w / 2;
      let z = Math.sign(sa) * Math.pow(Math.abs(sa), e) * Math.pow(Math.abs(cb), e) * d / 2;
      const yy = Math.sign(sb) * Math.pow(Math.abs(sb), 0.7) * h / 2;
      // incisal edge thinner than the root
      const tipK = low ? smooth(-h / 2, h / 2, yy) : smooth(h / 2, -h / 2, yy); z *= 1 - 0.45 * tipK; x *= 1 - 0.08 * tipK;
      const cy2 = Math.cos(yaw), sy2 = Math.sin(yaw);
      pos.push(cx + x * cy2 + z * sy2, cy + yy, cz - x * sy2 + z * cy2);
      uv.push(k, (yy / h + 0.5)); lower.push(low ? 1 : 0); depth.push(smooth(-0.004, -0.02, cz));
    }
    const R = nu + 1;
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = base + j * R + i, b = a + 1, c = a + R, d = c + 1; idx.push(a, c, b, b, c, d); }
  };
  const widths = [0.0086, 0.0068, 0.0076, 0.0071, 0.007], lw = [0.0054, 0.0058, 0.0068, 0.007, 0.007];
  for (const low of [false, true]) {
    const W = low ? lw : widths; let x = 0;
    for (let k = 0; k < W.length; k++) {
      const w = W[k], cxp = x + w / 2; x += w * 0.96;
      const arch = (q) => -0.0042 - 410 * q * q * q * 0 - 22 * q * q; // parabola behind the lips
      const z = arch(cxp) - (low ? 0.0012 : 0), yaw = Math.atan(44 * cxp);
      const h = (low ? [0.0095, 0.0095, 0.011, 0.0085, 0.008] : [0.0108, 0.0096, 0.0115, 0.0088, 0.0082])[k];
      const top = low ? -0.0034 : -0.0016; // incisal edge heights relative to the stomion: a few mm of the uppers show when the lips part
      const cy = low ? top - h / 2 : top + h / 2 - (k === 0 ? 0.0012 : k === 2 ? 0.0006 : 0);
      const d = k < 2 ? 0.0068 : 0.0085;
      for (const s of [1, -1]) tooth(s * cxp, cy, z - (k > 2 ? 0.001 : 0), w * 0.99, h, d, s * yaw, low, k / 5);
    }
  }
  return { n: pos.length / 3, pos, idx, uv, lower, depth };
}

function tongueTemplate() {
  const NU = 14, NV = 8, pos = [], idx = [], uv = [], depth = [];
  for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) {
    const u = i / NU * Math.PI * 2, v = j / NV * Math.PI, sx = Math.sin(v) * Math.cos(u), sy = Math.cos(v), sz = Math.sin(v) * Math.sin(u);
    const z = sz * 0.021 - 0.017, x = sx * 0.0165 * (1 - 0.25 * smooth(-0.01, 0.004, z)), y = sy * 0.0055 - 0.0088 + 0.0025 * smooth(0.0, -0.02, z);
    pos.push(x, y, z); uv.push(i / NU, j / NV); depth.push(smooth(0.0, -0.03, z));
  }
  const R = NU + 1;
  for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) { const a = j * R + i, b = a + 1, c = a + R, d = c + 1; idx.push(a, c, b, b, c, d); }
  return { n: pos.length / 3, pos, idx, uv, depth };
}

// ---------------------------------------------------------------------------------------------------------------
// Displacement fields for the mouth, cheeks and brows.
function makeFields(P, L, tag, anchor, rest, N) {
  const my = L.mouthY, mz = L.mouthZ, hw = L.mouthW / 2, E = L.eye;
  const piv = [0, -0.012, -0.066];
  const rotX = (p, ang, w) => { const y = p[1] - piv[1], z = p[2] - piv[2], c = Math.cos(ang * w), s = Math.sin(ang * w); return [0, piv[1] + y * c - z * s - p[1], piv[2] + y * s + z * c - p[2]]; };
  // how much a point belongs to the jaw
  const jawW = (p, t) => {
    if (t === TAG.LLIP || t === TAG.JAW) return 1; if (t === TAG.ULIP || t === TAG.UTEETH || t === TAG.EAR || t === TAG.LID || t === TAG.BAG) return 0;
    const ax = Math.abs(p[0]), yb = my + 0.004 + 0.3 * Math.max(0, ax - 0.022);
    let w = smooth(yb + 0.004, yb - 0.016, p[1]);
    w *= smooth(-0.088, -0.058, p[2]); // behind the jaw angle
    w *= smooth(-0.165, -0.128, p[1]); // the neck stays
    return w;
  };
  // lips: a soft mask around the mouth
  const lipW = (p, r = 1) => { const dx = p[0] / (hw * 1.25 * r), dy = (p[1] - my) / (0.016 * r), dz = Math.max(0, mz - 0.012 - p[2]) / 0.01; return Math.exp(-(dx * dx + dy * dy + dz * dz) * 1.2); };
  const cornerW = (p, sg) => { const dx = (p[0] - sg * hw) / 0.011, dy = (p[1] - my) / 0.013; return Math.exp(-(dx * dx + dy * dy)); };
  const upper = (t, p) => (t === TAG.ULIP ? 1 : t === TAG.LLIP ? 0 : p[1] > my ? 1 : 0);
  const browW = (p) => { const dy = p[1] - E[1]; return smooth(0.008, 0.017, dy) * smooth(0.07, 0.035, dy) * smooth(0.075, 0.04, Math.abs(p[0])) * smooth(-0.02, 0.0, p[2]); };
  const cheekW = (p) => { const dx = (Math.abs(p[0]) - 0.036) / 0.018, dy = (p[1] - (E[1] - 0.03)) / 0.016, dz = (p[2] - 0.0) / 0.03; return Math.exp(-(dx * dx + dy * dy + dz * dz)); };
  const fn = {
    jaw: (p, t) => rotX(p, 0.3, jawW(p, t)),
    wide: (p, t) => { const sg = p[0] >= 0 ? 1 : -1, c = cornerW(p, sg), lw = lipW(p), u = upper(t, p); return [sg * 0.0045 * c + p[0] * 0.08 * lw, (u ? -0.0007 : 0.0007) * lw, -0.0028 * c - 0.0006 * lw]; },
    pucker: (p, t) => { const lw = lipW(p, 1.1), u = upper(t, p), sg = p[0] >= 0 ? 1 : -1; return [-p[0] * 0.32 * lw - sg * 0.002 * cornerW(p, sg), (u ? -0.0006 : 0.0008) * lw, 0.0052 * lw * (1 - 0.6 * Math.min(1, Math.abs(p[0]) / hw))]; },
    press: (p, t) => { const lw = lipW(p, 0.8), u = upper(t, p); return [0, (u ? -0.0014 : 0.0016) * lw, -0.0012 * lw]; },
    fv: (p, t) => { const lw = lipW(p, 0.9), u = upper(t, p); return u ? [0, 0.0004 * lw, 0.0006 * lw] : [0, 0.0042 * lw, -0.0052 * lw]; },
    upLip: (p, t) => { const lw = lipW(p, 1.0), u = upper(t, p); return u ? [0, 0.0032 * lw * (1 - 0.3 * Math.abs(p[0]) / hw), 0.0012 * lw] : [0, 0, 0]; },
    loLip: (p, t) => { const lw = lipW(p, 1.0), u = upper(t, p); return u ? [0, 0, 0] : [0, -0.0034 * lw, 0.0009 * lw]; },
    smile: (p, t) => { const sg = p[0] >= 0 ? 1 : -1, c = cornerW(p, sg) * (t === TAG.LID ? 0 : 1), ck = cheekW(p) * (t === TAG.LID ? 0.35 : 1), lw = lipW(p); return [sg * 0.0042 * c + p[0] * 0.05 * lw, 0.0058 * c + 0.0032 * ck, -0.0034 * c + 0.0022 * ck]; },
    frown: (p, t) => { const sg = p[0] >= 0 ? 1 : -1, c = cornerW(p, sg), u = upper(t, p), ch = Math.exp(-((p[0] / 0.015) ** 2 + ((p[1] - (my - 0.03)) / 0.012) ** 2)); return [-sg * 0.001 * c, -0.0045 * c + 0.002 * ch, -0.001 * c + 0.0015 * ch + (u ? 0 : 0.001 * lipW(p))]; },
    browUp: (p) => { const w = browW(p); return [0, 0.0052 * w, 0.0006 * w]; },
    browIn: (p) => { const w = browW(p) * smooth(0.038, 0.01, Math.abs(p[0])); return [-Math.sign(p[0]) * 0.0006 * w, 0.0055 * w, 0.0004 * w]; },
    browDown: (p) => { const w = browW(p), inner = smooth(0.045, 0.012, Math.abs(p[0])), mid = Math.exp(-((p[0] / 0.012) ** 2) - (((p[1] - E[1] - 0.014) / 0.01) ** 2)); return [-Math.sign(p[0]) * 0.0028 * w * inner, -0.0042 * w * (0.5 + 0.5 * inner), 0.0018 * w * inner + 0.0015 * mid]; },
    sneer: (p, t) => { const ax = Math.abs(p[0]), nose = Math.exp(-(((ax - 0.014) / 0.008) ** 2) - (((p[1] - L.noseTip[1] + 0.006) / 0.01) ** 2)), u = upper(t, p), lw = lipW(p) * u * smooth(0.0, 0.012, ax); return [0, 0.0028 * nose + 0.0022 * lw, 0.0008 * nose]; },
  };
  return {
    apply(name, pos) {
      const f = fn[name]; if (!f) return;
      for (let v = 0; v < N; v++) {
        const t = tag[v]; if (t === TAG.EAR) continue;
        const a = anchor[v], p = [rest[a * 3], rest[a * 3 + 1], rest[a * 3 + 2]];
        let d;
        if (t === TAG.LID && name !== 'browUp' && name !== 'browIn' && name !== 'browDown' && name !== 'smile') continue;
        if ((t === TAG.UTEETH || t === TAG.BAG) && name !== 'jaw') continue;
        if (t === TAG.JAW && v >= 0 && name !== 'jaw' && isInner(v)) continue;
        if (name === 'jaw') { const own = [rest[v * 3], rest[v * 3 + 1], rest[v * 3 + 2]]; d = f(own, t); }
        else d = f(p, t);
        pos[v * 3] += d[0]; pos[v * 3 + 1] += d[1]; pos[v * 3 + 2] += d[2];
      }
    },
  };
  function isInner(v) { return tag[v] === TAG.JAW && anchor[v] === v && v >= 0; }
}
void lerp;
