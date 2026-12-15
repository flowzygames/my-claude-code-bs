// Draw-call and triangle budget for the static world, applied after the city and props are built.
//
// City: the 500 m chunks from world/city.js (one mesh per material) are re-cut into CELL-sized cells that are drawn at full
// detail only near the camera. Every chunk also gets one merged far version: triangles too small to cover a couple of
// pixels at the switch distance are dropped, materials are baked into vertex colours and windows are drawn procedurally
// (lit rooms at night, glass by day), so a far chunk is one draw. Each cell also gets merged shadow casters (one per face
// culling mode) on a layer only the sun's shadow camera sees, so the shadow pass costs two draws per cell, not one per material.
//
// Props: the per-type, per-chunk instanced meshes from world/props.js become data sources. Each type gets one instanced mesh
// (plus a low-detail one for vegetation) refilled with only the instances inside the camera's widened view and the type's
// draw distance, and a shadow-only set holding the casters inside the shadow box. Knocked-over props (zero matrices written
// by Props.knock) drop out on the next refill, which runs as soon as a source buffer changes.
import * as THREE from 'three';
import { G } from '../g.js';
import { FX } from '../world/facade.js';

const CELL = 250;
export const SHADOW_LAYER = 1;
const SKIP_FAR = new Set(['decal', 'graffiti', 'paint', 'asphaltOv', 'grassOv', 'concreteOv', 'pool']);

// per-preset distances (m): city near radius, prop draw distance, prop hi-detail radius
const TIERS = {
  lite: { near: 62, prop: 58, hi: 1e9, area: 1.3 },
  low: { near: 150, prop: 110, hi: 1e9, area: 0.9 },
  phone: { near: 130, prop: 130, hi: 18, area: 0.7 },
  medium: { near: 190, prop: 200, hi: 45, area: 0.6 },
  high: { near: 240, prop: 280, hi: 80, area: 0.45 },
  ultra: { near: 320, prop: 380, hi: 120, area: 0.3 },
};
export function lodTier(q) { return q.phone ? TIERS.phone : TIERS[q.id] || TIERS.medium; }

// ------------------------------------------------------------------------------------------------------------------------
// baked colours
const _avg = new Map();
const s2l = (v) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
function avgTex(t) {
  if (!t || !t.image) return [1, 1, 1];
  if (_avg.has(t)) return _avg.get(t);
  let out = [0.6, 0.6, 0.6];
  try {
    const img = t.image, srgb = t.colorSpace === THREE.SRGBColorSpace;
    let data = null, step = 4;
    if (img.data && img.width) { data = img.data; step = Math.max(1, Math.round(data.length / (img.width * img.height))); }
    else { const c = document.createElement('canvas'); c.width = c.height = 16; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, 16, 16); data = x.getImageData(0, 0, 16, 16).data; }
    let r = 0, g = 0, b = 0, n = 0; const inc = Math.max(step, Math.floor(data.length / 4096 / step) * step);
    for (let i = 0; i < data.length; i += inc) { const k = data[i] > 1.5 || data.BYTES_PER_ELEMENT === 1 ? 255 : 1; const f = (v) => (srgb ? s2l(v / k) : v / k); r += f(data[i]); g += f(data[i + (step > 1 ? 1 : 0)]); b += f(data[i + (step > 2 ? 2 : 0)]); n++; }
    if (n) out = [r / n, g / n, b / n];
  } catch (e) { /* tainted or exotic image: keep the grey */ }
  _avg.set(t, out); return out;
}

// facade styles for the far shader: (cell w, cell h, window w frac, window h frac), (sill frac, lit prob, mirror, curtain), (glass rgb, band)
const MAX_STY = 24;
const styU = { value: Array.from({ length: MAX_STY * 3 }, () => new THREE.Vector4()) };
const styIdx = new Map();
function styleOf(mat) {
  const u = mat.userData.facade; if (!u) return 0;
  if (styIdx.has(mat)) return styIdx.get(mat);
  const i = styIdx.size; if (i >= MAX_STY) return 0;
  const A = styU.value;
  A[i * 3].set(u.uCell.value.x, u.uCell.value.y, u.uWin.value.x, u.uWin.value.y);
  A[i * 3 + 1].set(u.uWin.value.z, u.uLook.value.x, u.uGlass.value.w, mat.defines && mat.defines.FC_CURTAIN ? 1 : mat.defines && mat.defines.FC_SHOP ? 2 : 0);
  A[i * 3 + 2].set(u.uGlass.value.x, u.uGlass.value.y, u.uGlass.value.z, u.uLook.value.y);
  styIdx.set(mat, i + 1); return i + 1;
}
// what a material looks like from far away: base colour multiplier and how it glows
function bake(name, mat) {
  if (SKIP_FAR.has(name) || mat.transparent || mat.visible === false) return null;
  const fu = mat.userData.facade;
  if (fu) { const a = avgTex(fu.uWall.value); return { col: [a[0] * 0.86, a[1] * 0.86, a[2] * 0.86], mode: 0, sty: styleOf(mat) }; }
  if (mat.isMeshBasicMaterial) { const c = mat.color; return { col: [c.r, c.g, c.b], mode: name === 'nightglow' ? 2 : 1, sty: 0 }; }
  const a = mat.map ? avgTex(mat.map) : [1, 1, 1], c = mat.color || { r: 1, g: 1, b: 1 };
  return { col: [a[0] * c.r, a[1] * c.g, a[2] * c.b], mode: mat.emissiveMap ? 3 : 0, sty: 0, ground: !!(mat.defines && mat.defines.G_PUD) };
}

// ------------------------------------------------------------------------------------------------------------------------
// the far material: Lambert lighting + fog, baked albedo, procedural windows and glows
let farMat = null;
function farMaterial() {
  if (farMat) return farMat;
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uSty = styU; sh.uniforms.uNight = FX.uNight; sh.uniforms.uWet = FX.uWet; sh.uniforms.uDayK = FX.uDayK; sh.uniforms.uSkyH = FX.uSkyH; sh.uniforms.uSkyZ = FX.uSkyZ;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aF; varying vec4 vF; varying vec3 vFarW; varying vec3 vFarN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvF = aF; vFarW = (modelMatrix * vec4(transformed, 1.0)).xyz; vFarN = normalize(mat3(modelMatrix) * objectNormal);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
uniform vec4 uSty[${MAX_STY * 3}]; uniform float uNight, uWet, uDayK; uniform vec3 uSkyH, uSkyZ;
varying vec4 vF; varying vec3 vFarW; varying vec3 vFarN;
vec3 farEmi = vec3(0.0);
float farH(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float farBox(float x, float a, float b, float w) { return clamp((min(x - a, b - x)) / max(w, 1.0e-4) + 0.5, 0.0, 1.0); }`)
      .replace('#include <color_fragment>', `
  vec3 alb = vColor.rgb * vColor.rgb;
  float mode = floor(vF.y * 255.0 + 0.5), emk = vF.z * 16.0;
  int sty = int(vF.x * 255.0 + 0.5);
  vec3 N = normalize(vFarN);
  if (mode > 0.5 && mode < 2.5) { farEmi = alb * emk * (mode > 1.5 ? 0.03 + 0.97 * uNight : 1.0); alb *= 0.15; }
  else if (mode > 2.5) farEmi = alb * (0.15 + 0.85 * uNight) * 0.9;
  if (sty > 0 && abs(N.y) < 0.5) {
    int b = (sty - 1) * 3; vec4 A = uSty[b], B = uSty[b + 1], C = uSty[b + 2];
    vec3 T = normalize(vec3(N.z, 0.0, -N.x));
    vec2 g = vec2(dot(vFarW, T), vFarW.y - 0.15) / A.xy;
    vec2 cell = floor(g), f = g - cell, fw = fwidth(g);
    float seed = floor(vF.w * 255.0 + 0.5);
    float x0 = 0.5 - A.z * 0.5, x1 = 0.5 + A.z * 0.5, y0 = B.x, y1 = min(B.x + A.w, 0.98);
    float win = farBox(f.x, x0, x1, fw.x) * farBox(f.y, y0, y1, fw.y);
    float blur = smoothstep(0.35, 0.9, max(fw.x, fw.y));
    win = mix(win, A.z * (y1 - y0), blur);
    if (B.w > 0.5 && B.w < 1.5) win = mix(0.86, win, 0.3);                 // curtain wall: mostly glass
    if (B.w > 1.5) win = vFarW.y < 4.6 ? 0.8 : 0.0;                        // shop fronts: one glazed storey
    // the same habits as the near facade: whole floors busier than others, rooms lit in runs of three
    float litP = B.y * (0.3 + 0.9 * step(0.55, farH(vec2(cell.y, seed + 2.0))));
    float lit = step(farH(vec2(floor(cell.x / 3.0), cell.y) + seed + 2.2), litP) * step(0.12, farH(cell + seed + 2.9)) * smoothstep(0.1, 0.55, uNight + 0.3 * (farH(cell + seed + 6.1) - 0.5));
    lit = mix(lit, B.y * 0.5 * smoothstep(0.1, 0.55, uNight), blur) * (B.w > 0.5 && B.w < 1.5 ? 0.45 : 1.0);
    vec3 V = normalize(vFarW - cameraPosition);
    float fres = pow(1.0 - clamp(-dot(V, N), 0.0, 1.0), 4.0);
    // glass mostly mirrors a darker skyline and street at these angles; only grazing views catch the sky
    vec3 glass = mix(alb * 0.14, mix(uSkyH * 0.42, mix(uSkyH, uSkyZ, 0.35), fres) * (0.3 + 0.5 * fres), clamp(B.z + 0.25, 0.0, 1.0)) * mix(vec3(1.0), C.rgb, 0.5);
    vec3 lamp = mix(vec3(1.0, 0.76, 0.48), vec3(0.85, 0.9, 1.0), step(0.72, farH(cell + seed + 9.0)));
    alb = mix(alb, glass * (0.35 + 0.65 * uDayK), win);
    farEmi += win * (lamp * lit * 0.62 + glass * 0.18 * uDayK);
  }
  if (N.y > 0.9 && vFarW.y < 2.0 && uWet > 0.01) {
    vec3 V = normalize(vFarW - cameraPosition);
    float fres = pow(1.0 - clamp(-V.y, 0.0, 1.0), 5.0);
    alb *= mix(1.0, 0.55, uWet);
    farEmi += mix(uSkyH, uSkyZ, 0.3) * (0.04 + 0.5 * fres) * uWet * 0.6;
  }
  diffuseColor.rgb *= alb;`)
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += farEmi;');
  };
  m.customProgramCacheKey = () => 'socFar';
  farMat = m; return m;
}

// ------------------------------------------------------------------------------------------------------------------------
// geometry cutting helpers
function triArea(p, a, b, c) {
  const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
  const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
  return Math.sqrt(cx * cx + cy * cy + cz * cz) * 0.5;
}
// copy a subset of triangles (index list) of a geometry into a new compacted geometry with every attribute
function subGeometry(src, tris, remap) {
  const ix = src.index.array, A = src.attributes, names = Object.keys(A);
  let nv = 0; const order = [];
  for (let t = 0; t < tris.length; t++) for (let k = 0; k < 3; k++) { const v = ix[tris[t] * 3 + k]; if (remap[v] < 0) { remap[v] = nv++; order.push(v); } }
  const g = new THREE.BufferGeometry();
  for (const n of names) {
    const a = A[n], s = a.itemSize, arr = new a.array.constructor(nv * s), from = a.array;
    for (let i = 0; i < nv; i++) { const o = order[i] * s, d = i * s; for (let k = 0; k < s; k++) arr[d + k] = from[o + k]; }
    g.setAttribute(n, new THREE.BufferAttribute(arr, s, a.normalized));
  }
  const idx = nv > 65535 ? new Uint32Array(tris.length * 3) : new Uint16Array(tris.length * 3);
  for (let t = 0; t < tris.length; t++) for (let k = 0; k < 3; k++) idx[t * 3 + k] = remap[ix[tris[t] * 3 + k]];
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  for (const v of order) remap[v] = -1;
  g.computeBoundingSphere(); g.computeBoundingBox();
  return g;
}
// growable arrays for merged far / shadow geometry
class Grow {
  constructor(T, n = 4096) { this.T = T; this.a = new T(n); this.n = 0; }
  push(v) { if (this.n >= this.a.length) { const b = new this.T(this.a.length * 2); b.set(this.a); this.a = b; } this.a[this.n++] = v; }
  out() { return this.a.slice(0, this.n); }
}

// ------------------------------------------------------------------------------------------------------------------------
export class CityLOD {
  constructor(world, q) {
    this.world = world; this.q = q; this.tier = lodTier(q);
    this.queue = [...world.chunks.entries()];
    this.cells = []; this.chunks = []; this.done = false;
    this.far = new THREE.Group(); this.far.name = 'cityfar'; this.far.matrixAutoUpdate = false; world.root.add(this.far);
    this.shadowMats = { single: new THREE.MeshBasicMaterial({ side: THREE.FrontSide }), double: new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }) };
    this.stats = { near: 0, far: 0, farTris: 0, shadow: 0, ms: 0 };
    // drop triangles smaller than ~1.6 px at the switch distance
    this.areaMin = Math.max(this.tier.area, 0.05);
    this.nearR = this.tier.near;
    this._remap = null;
    // Lite: a cell outside the view or past the far plane draws nothing at all, near or far (lite.js)
    this.cull = !!q.lite; this.farCut = (q.far || 800) + 24;
    // (and the near meshes of cells that are not shown wait under one hidden group, so neither the renderer nor the
    // matrix update walks the few thousand of them every frame)
    this.park = null; if (this.cull) { this.park = new THREE.Group(); this.park.name = 'cityparked'; this.park.visible = false; this.park.matrixAutoUpdate = false; world.root.add(this.park); }
  }
  // cut a few chunks per call (spread over the first frames so start-up does not stall)
  step(budgetMs = 10) {
    const t0 = performance.now();
    while ((this.gen || this.queue.length) && performance.now() - t0 < budgetMs) {
      if (!this.gen) { const [k, g] = this.queue.shift(); this.gen = this._chunk(k, g); this.genKey = k; }
      try { if (this.gen.next().done) this.gen = null; } catch (e) { console.warn('city lod: chunk ' + this.genKey + ' left as built', e); this.gen = null; }
    }
    this.stats.ms += performance.now() - t0;
    if (!this.queue.length && !this.gen) this.done = true;
  }
  // one chunk, yielding after every material mesh so no single frame stalls for long
  *_chunk(key, group) {
    const meshes = group.children.filter((m) => m.isMesh && m.geometry && m.geometry.index && m.geometry.attributes.position);
    if (!meshes.length) return;
    const cells = new Map(); // "ci|cj" -> { box, meshes:[], shadow:{single:{p,i}, double:{p,i}}, far:{...} }
    const cellOf = (ci, cj) => { const k = ci + '|' + cj; let c = cells.get(k); if (!c) { c = { ci, cj, k, x0: ci * CELL, z0: cj * CELL, x1: (ci + 1) * CELL, z1: (cj + 1) * CELL, meshes: [], sh: { single: { p: new Grow(Float32Array), i: new Grow(Uint32Array) }, double: { p: new Grow(Float32Array), i: new Grow(Uint32Array) } }, far: { p: new Grow(Float32Array), n: new Grow(Int8Array), c: new Grow(Uint8Array), f: new Grow(Uint8Array), i: new Grow(Uint32Array), v: 0 }, near: false }; cells.set(k, c); } return c; };
    const nearGroup = new THREE.Group(); nearGroup.name = group.name; nearGroup.matrixAutoUpdate = false;
    for (const m of meshes) {
      const geo = m.geometry, p = geo.attributes.position.array, ix = geo.index.array, nv = p.length / 3;
      if (!this._remap || this._remap.length < nv) { this._remap = new Int32Array(Math.max(nv, 1 << 16)).fill(-1); }
      const remap = this._remap;
      // bucket triangles by cell
      const byCell = new Map();
      for (let t = 0, nt = ix.length / 3; t < nt; t++) {
        const a = ix[t * 3] * 3, b = ix[t * 3 + 1] * 3, c = ix[t * 3 + 2] * 3;
        const ci = Math.floor((p[a] + p[b] + p[c]) / 3 / CELL), cj = Math.floor((p[a + 2] + p[b + 2] + p[c + 2]) / 3 / CELL);
        const k = ci * 4096 + cj; let l = byCell.get(k); if (!l) { l = { ci, cj, t: [] }; byCell.set(k, l); } l.t.push(t);
      }
      const name = m.userData.matName || '', info = bake(name, m.material);
      const col = geo.attributes.color ? geo.attributes.color.array : null, nrm = geo.attributes.normal ? geo.attributes.normal.array : null, aux = geo.attributes.aux ? geo.attributes.aux.array : null;
      const nrmScale = geo.attributes.normal && geo.attributes.normal.normalized ? 1 : 127;
      const casts = m.castShadow, dbl = m.material.side === THREE.DoubleSide;
      for (const [, l] of byCell) {
        const cell = cellOf(l.ci, l.cj);
        if (this.cull) { // the cell's real bounds: a triangle is filed under the cell its centre is in, and a long road or wall quad reaches well into the next one
          const B = cell.bb || (cell.bb = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]);
          for (const t of l.t) for (let k = 0; k < 3; k++) { const v = ix[t * 3 + k] * 3, x = p[v], y = p[v + 1], z = p[v + 2]; if (x < B[0]) B[0] = x; if (y < B[1]) B[1] = y; if (z < B[2]) B[2] = z; if (x > B[3]) B[3] = x; if (y > B[4]) B[4] = y; if (z > B[5]) B[5] = z; }
        }
        // near: the material mesh restricted to this cell
        const sub = new THREE.Mesh(subGeometry(geo, l.t, remap), m.material);
        sub.matrixAutoUpdate = false; sub.castShadow = false; sub.receiveShadow = m.receiveShadow; sub.renderOrder = m.renderOrder; sub.userData.matName = name; sub.visible = false;
        nearGroup.add(sub); cell.meshes.push(sub); this.stats.near++;
        // shadow casters merged per cell
        if (casts && this.q.shadows) { // (no shadow maps: no merged casters, and none of their memory)
          const S = cell.sh[dbl ? 'double' : 'single'], base = S.p.n / 3;
          for (const t of l.t) for (let k = 0; k < 3; k++) { const v = ix[t * 3 + k]; if (remap[v] < 0) { remap[v] = S.p.n / 3 - base; S.p.push(p[v * 3]); S.p.push(p[v * 3 + 1]); S.p.push(p[v * 3 + 2]); } S.i.push(base + remap[v]); }
          for (const t of l.t) for (let k = 0; k < 3; k++) remap[ix[t * 3 + k]] = -1;
        }
        // far: big triangles only, baked colour
        if (info) {
          const F = cell.far, base = F.v, mc = info.col;
          const used = [];
          for (const t of l.t) {
            const a = ix[t * 3], b = ix[t * 3 + 1], c = ix[t * 3 + 2];
            if (triArea(p, a * 3, b * 3, c * 3) < this.areaMin && !info.ground) continue;
            for (const v of [a, b, c]) {
              if (remap[v] < 0) {
                remap[v] = F.v++ - base; used.push(v);
                F.p.push(p[v * 3]); F.p.push(p[v * 3 + 1]); F.p.push(p[v * 3 + 2]);
                if (nrm) { F.n.push(Math.round(nrm[v * 3] * (nrmScale === 1 ? 1 : 127))); F.n.push(Math.round(nrm[v * 3 + 1] * (nrmScale === 1 ? 1 : 127))); F.n.push(Math.round(nrm[v * 3 + 2] * (nrmScale === 1 ? 1 : 127))); } else { F.n.push(0); F.n.push(127); F.n.push(0); }
                let r = mc[0], g = mc[1], bl = mc[2];
                if (col) { r *= col[v * 3]; g *= col[v * 3 + 1]; bl *= col[v * 3 + 2]; }
                let k = 1; const mx = Math.max(r, g, bl);
                if (info.mode === 1 || info.mode === 2) { if (mx > 1e-4) { k = mx; r /= mx; g /= mx; bl /= mx; } else k = 0; }
                F.c.push(Math.round(Math.sqrt(Math.min(1, r)) * 255)); F.c.push(Math.round(Math.sqrt(Math.min(1, g)) * 255)); F.c.push(Math.round(Math.sqrt(Math.min(1, bl)) * 255));
                F.f.push(info.sty); F.f.push(info.mode); F.f.push(Math.min(255, Math.round(k / 16 * 255))); F.f.push(aux ? Math.round(Math.min(1, Math.max(0, aux[v * 4])) * 255) : 0);
              }
              F.i.push(base + remap[v]);
            }
          }
          for (const v of used) remap[v] = -1;
        }
      }
      yield;
    }
    // swap the chunk's material meshes for the per-cell ones
    for (const m of meshes) { group.remove(m); m.geometry.dispose(); }
    for (const c of [...nearGroup.children]) (this.park || group).add(c);
    if (this.park) for (const [, cell] of cells) cell.group = group;
    // shadow casters
    for (const [, cell] of cells) {
      cell.shadow = [];
      for (const side of ['single', 'double']) {
        const S = cell.sh[side]; if (!S.i.n) continue;
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(S.p.out(), 3));
        const iv = S.i.out(); g.setIndex(new THREE.BufferAttribute(S.p.n / 3 > 65535 ? iv : new Uint16Array(iv), 1)); g.computeBoundingSphere();
        const sm = new THREE.Mesh(g, this.shadowMats[side]); sm.castShadow = true; sm.receiveShadow = false; sm.matrixAutoUpdate = false; sm.layers.set(SHADOW_LAYER); sm.name = 'cityshadow';
        group.add(sm); cell.shadow.push(sm); this.stats.shadow++;
      }
      cell.sh = null;
    }
    // far version of the whole chunk, triangles ordered cell by cell so near cells can be skipped with draw groups
    const P = new Grow(Float32Array), Nn = new Grow(Int8Array), Cc = new Grow(Uint8Array), Ff = new Grow(Uint8Array), I = new Grow(Uint32Array);
    const list = [...cells.values()];
    for (const cell of list) {
      const F = cell.far, vb = P.n / 3;
      cell.farStart = I.n;
      const pa = F.p.out(), na = F.n.out(), ca = F.c.out(), fa = F.f.out(), ia = F.i.out();
      for (let i = 0; i < pa.length; i++) P.push(pa[i]);
      for (let i = 0; i < na.length; i++) Nn.push(na[i]);
      for (let i = 0; i < ca.length; i++) Cc.push(ca[i]);
      for (let i = 0; i < fa.length; i++) Ff.push(fa[i]);
      for (let i = 0; i < ia.length; i++) I.push(vb + ia[i]);
      cell.farCount = I.n - cell.farStart; cell.far = null;
    }
    let farMesh = null;
    if (I.n) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(P.out(), 3));
      g.setAttribute('normal', new THREE.BufferAttribute(Nn.out(), 3, true));
      g.setAttribute('color', new THREE.BufferAttribute(Cc.out(), 3, true));
      g.setAttribute('aF', new THREE.BufferAttribute(Ff.out(), 4, true));
      const iv = I.out(); g.setIndex(new THREE.BufferAttribute(P.n / 3 > 65535 ? iv : new Uint16Array(iv), 1));
      g.computeBoundingSphere(); g.computeBoundingBox();
      farMesh = new THREE.Mesh(g, farMaterial()); farMesh.matrixAutoUpdate = false; farMesh.castShadow = false; farMesh.receiveShadow = !!this.q.cascade; farMesh.name = 'far ' + key;
      this.far.add(farMesh); this.stats.far++; this.stats.farTris += I.n / 3;
    }
    this.chunks.push({ key, mesh: farMesh, cells: list, sig: '' });
    for (const c of list) this.cells.push(c);
    this._dirty = true;
  }
  update(cam) {
    if (!this.done) this.step(this._budget || (G.mode === 'play' || G.mode === 'cutscene' ? 6 : 24));
    const cx = cam.position.x, cz = cam.position.z, R = this.nearR, H = 12, cull = this.cull;
    if (cull) { _pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); _fr.setFromProjectionMatrix(_pm); }
    for (const c of this.cells) {
      const dx = Math.max(c.x0 - cx, 0, cx - c.x1), dz = Math.max(c.z0 - cz, 0, cz - c.z1), d = Math.hypot(dx, dz);
      const want = c.near ? d < R + H : d < R - H;
      if (cull) {
        // cut: every triangle filed under this cell is beyond the far plane or outside the view (G.noCull: never, for tests)
        const B = c.bb; let cut = false;
        if (B && !G.noCull) { const ex = Math.max(B[0] - cx, 0, cx - B[3]), ez = Math.max(B[2] - cz, 0, cz - B[5]); cut = Math.hypot(ex, ez) > this.farCut; if (!cut && (ex > 0.5 || ez > 0.5)) { _box.min.set(B[0] - 2, B[1] - 2, B[2] - 2); _box.max.set(B[3] + 2, B[4] + 2, B[5] + 2); cut = !_fr.intersectsBox(_box); } }
        if (want !== c.near || cut !== !!c.cut) { c.near = want; c.cut = cut; const show = want && !cut; if (show !== !!c.shown) { c.shown = show; const to = show ? c.group : this.park; for (const m of c.meshes) { m.visible = show; to.add(m); } } this._dirty = true; }
      } else if (want !== c.near) { c.near = want; for (const m of c.meshes) m.visible = want; this._dirty = true; }
    }
    if (!this._dirty) return;
    this._dirty = false;
    // far chunks: one draw group per run of cells that are not drawn near
    for (const ch of this.chunks) {
      if (!ch.mesh) continue;
      const g = ch.mesh.geometry; let sig = '';
      for (const c of ch.cells) sig += c.near ? '1' : c.cut ? '2' : '0';
      if (sig === ch.sig) continue; ch.sig = sig;
      g.clearGroups();
      let start = -1, end = 0;
      for (const c of ch.cells) {
        if (!c.near && !c.cut && c.farCount) { if (start < 0) start = c.farStart; end = c.farStart + c.farCount; }
        else if ((c.near || c.cut) && start >= 0) { g.addGroup(start, end - start, 0); start = -1; }
      }
      if (start >= 0) g.addGroup(start, end - start, 0);
      ch.mesh.visible = g.groups.length > 0;
      ch.mesh.material = g.groups.length === 1 && g.groups[0].start === 0 && g.groups[0].count === g.index.count ? farMaterial() : [farMaterial()];
      if (!Array.isArray(ch.mesh.material)) g.clearGroups();
    }
  }
}

// ------------------------------------------------------------------------------------------------------------------------
const PROP_BIG = new Set(['tree', 'tree2', 'pine', 'palm']);
const PROP_TALL = new Set(['lamp', 'lampDeco', 'tlight1', 'tlight2', 'tlight3', 'pole', 'busstop', 'scaffold', 'billboard', 'sign']);
const PROP_SMALL = new Set(['tuft', 'flowers', 'rock', 'bags', 'cone', 'meter', 'bollard', 'mailbox2', 'hydrant', 'newsbox', 'trash', 'cafeTable', 'bikerack', 'mailbox', 'bench']);
const _fr = new THREE.Frustum(), _pm = new THREE.Matrix4(), _cam = new THREE.PerspectiveCamera(), _sph = new THREE.Sphere(), _fwd = new THREE.Vector3(), _box = new THREE.Box3();

class PropSet {
  constructor(type, sources, hi, lo, mat, opt) {
    this.type = type; this.sources = sources; this.opt = opt;
    let n = 0; for (const s of sources) n += s.count;
    this.n = n;
    // instance positions and radii
    this.x = new Float32Array(n); this.y = new Float32Array(n); this.z = new Float32Array(n); this.r = new Float32Array(n); this.src = new Int32Array(n); this.idx = new Int32Array(n);
    hi.computeBoundingSphere(); const gr = hi.boundingSphere.radius, gy = hi.boundingSphere.center.y;
    let i = 0;
    sources.forEach((s, si) => { const a = s.instanceMatrix.array; for (let k = 0; k < s.count; k++, i++) { const o = k * 16, sc = Math.hypot(a[o], a[o + 1], a[o + 2]) || 1; this.x[i] = a[o + 12]; this.y[i] = a[o + 13] + gy * sc; this.z[i] = a[o + 14]; this.r[i] = gr * sc; this.src[i] = si; this.idx[i] = k; } });
    const mk = (geo, cap) => { const im = new THREE.InstancedMesh(geo, mat, Math.max(1, cap)); im.count = 0; im.matrixAutoUpdate = false; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); if (sources[0].instanceColor) { im.setColorAt(0, new THREE.Color(1, 1, 1)); im.instanceColor.setUsage(THREE.DynamicDrawUsage); } im.boundingSphere = new THREE.Sphere(); im.name = 'props:' + type; return im; };
    this.hi = mk(hi, n); this.hi.receiveShadow = sources[0].receiveShadow; this.hi.renderOrder = sources[0].renderOrder;
    this.lo = lo && lo !== hi ? mk(lo, n) : null; if (this.lo) { this.lo.receiveShadow = this.hi.receiveShadow; this.lo.renderOrder = this.hi.renderOrder; }
    this.sh = null;
    if (opt.shadow) { this.sh = mk(lo || hi, n); this.sh.castShadow = true; this.sh.layers.set(SHADOW_LAYER); }
    this.ver = sources.map((s) => s.instanceMatrix.version + (s.instanceColor ? s.instanceColor.version * 1e6 : 0));
    for (const s of sources) { s.layers.disableAll(); }
  }
  changed() { let ch = false; this.sources.forEach((s, i) => { const v = s.instanceMatrix.version + (s.instanceColor ? s.instanceColor.version * 1e6 : 0); if (v !== this.ver[i]) { this.ver[i] = v; ch = true; } }); return ch; }
  fill(cx, cz, D, hiR, fr, shx, shz, shR) {
    const D2 = D * D, H2 = hiR * hiR, S2 = shR * shR;
    const hi = this.hi, lo = this.lo || this.hi, sh = this.sh, S = this.sources;
    let nh = 0, nl = 0, ns = 0;
    const bb = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity], bl = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity], bs = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    const grow = (b, i) => { const r = this.r[i]; if (this.x[i] - r < b[0]) b[0] = this.x[i] - r; if (this.y[i] - r < b[1]) b[1] = this.y[i] - r; if (this.z[i] - r < b[2]) b[2] = this.z[i] - r; if (this.x[i] + r > b[3]) b[3] = this.x[i] + r; if (this.y[i] + r > b[4]) b[4] = this.y[i] + r; if (this.z[i] + r > b[5]) b[5] = this.z[i] + r; };
    const put = (im, n, i) => { const s = S[this.src[i]], k = this.idx[i]; im.instanceMatrix.array.set(s.instanceMatrix.array.subarray(k * 16, k * 16 + 16), n * 16); if (im.instanceColor && s.instanceColor) im.instanceColor.array.set(s.instanceColor.array.subarray(k * 3, k * 3 + 3), n * 3); };
    for (let i = 0; i < this.n; i++) {
      const s = S[this.src[i]].instanceMatrix.array, o = this.idx[i] * 16;
      if (s[o] === 0 && s[o + 5] === 0 && s[o + 10] === 0) continue; // knocked over
      const dx = this.x[i] - cx, dz = this.z[i] - cz, d2 = dx * dx + dz * dz;
      if (sh) { const sx = this.x[i] - shx, sz = this.z[i] - shz; if (sx * sx + sz * sz < S2) { put(sh, ns++, i); grow(bs, i); } }
      if (d2 > D2) continue;
      _sph.center.set(this.x[i], this.y[i], this.z[i]); _sph.radius = this.r[i] + 1.5;
      if (!fr.intersectsSphere(_sph)) continue;
      if (d2 < H2 || !this.lo) { put(hi, nh++, i); grow(bb, i); } else { put(lo, nl++, i); grow(bl, i); }
    }
    const done = (im, n, b) => {
      if (!im) return;
      im.count = n; im.visible = n > 0;
      if (n) { // (only the instances in use go to the GPU, not the whole city's worth the buffer was sized for)
        const a = im.instanceMatrix; a.clearUpdateRanges(); a.addUpdateRange(0, n * 16); a.needsUpdate = true;
        const c = im.instanceColor; if (c) { c.clearUpdateRanges(); c.addUpdateRange(0, n * 3); c.needsUpdate = true; }
        im.boundingSphere.center.set((b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2); im.boundingSphere.radius = Math.hypot(b[3] - b[0], b[4] - b[1], b[5] - b[2]) / 2 + 0.01; }
    };
    done(hi, nh, bb); if (this.lo) done(this.lo, nl, bl); done(sh, ns, bs);
    return nh + nl;
  }
}

export class PropCull {
  constructor(props, scene, q) {
    this.q = q; this.tier = lodTier(q); this.sets = []; this.props = props;
    const typeOf = new Map();
    for (const k in props.geos || {}) typeOf.set(props.geos[k], k);
    for (const k in props.lodGeos || {}) if (!typeOf.has(props.lodGeos[k])) typeOf.set(props.lodGeos[k], k);
    const byType = new Map();
    for (const im of props.root ? props.root.children : []) {
      if (!im.isInstancedMesh) continue;
      const t = typeOf.get(im.geometry); if (!t) continue;
      let a = byType.get(t); if (!a) { a = []; byType.set(t, a); } a.push(im);
    }
    this.root = new THREE.Group(); this.root.name = 'propsets'; scene.add(this.root);
    const T = this.tier;
    for (const [type, srcs] of byType) {
      const mat = srcs[0].material;
      if (srcs.some((s) => s.material !== mat)) continue;
      const hi = props.geos[type], lo = props.lodGeos && props.lodGeos[type] && props.lodGeos[type] !== hi ? props.lodGeos[type] : null;
      const D = PROP_BIG.has(type) ? T.prop * 2.6 : PROP_TALL.has(type) ? T.prop * 1.35 : PROP_SMALL.has(type) ? T.prop * 0.5 : T.prop;
      const set = new PropSet(type, srcs, hi, lo, mat, { shadow: srcs.some((s) => s.castShadow) });
      set.D = D; set.hiR = lo ? T.hi : 1e9;
      this.root.add(set.hi); if (set.lo) this.root.add(set.lo); if (set.sh) this.root.add(set.sh);
      this.sets.push(set);
    }
    // traffic signal lamps: every head in the city was one draw of ~80 triangles each
    const sm = props.signalMesh;
    if (sm && sm.count > 0) {
      sm.count = sm.instanceMatrix.count; sm.frustumCulled = true;
      const set = new PropSet('signals', [sm], sm.geometry, new THREE.OctahedronGeometry(0.16, 0), sm.material, { shadow: false });
      set.D = T.prop * 1.7; set.hiR = T.hi * 0.8; this.root.add(set.hi); this.root.add(set.lo); this.sets.push(set);
    }
    // night light pools under lamps (additive quads: overdraw)
    this.pools = null;
    if (props.poolMeshes && props.poolMeshes.length) {
      const pm = props.poolMeshes;
      const set = new PropSet('pools', pm, pm[0].geometry, null, pm[0].material, { shadow: false });
      set.D = T.prop * 1.1; set.hiR = 1e9; set.hi.renderOrder = pm[0].renderOrder; this.root.add(set.hi); this.sets.push(set); this.pools = set;
    }
    this.last = { x: 1e9, z: 1e9, fx: 0, fz: 0, t: 0, sx: 1e9, sz: 1e9 };
    this.drawn = 0;
    // Lite: when every prop source was taken over above, their branch drops out of the scene walk (they are data now)
    if (q.lite && props.root && props.root.children.length && props.root.children.every((im) => im.layers.mask === 0)) props.root.visible = false;
  }
  update(cam, dt) {
    const L = this.last; L.t -= dt;
    cam.getWorldDirection(_fwd);
    const moved = Math.hypot(cam.position.x - L.x, cam.position.z - L.z), turned = _fwd.x * L.fx + _fwd.z * L.fz + _fwd.y * (L.fy || 0);
    const sun = G.sky && G.sky.sun, shx = sun ? sun.target.position.x : cam.position.x, shz = sun ? sun.target.position.z : cam.position.z;
    const shMoved = Math.hypot(shx - L.sx, shz - L.sz);
    const lite = !!this.q.lite; // (Lite: each refill walks every prop in the city; at speed that was seven times a second)
    let force = moved > (lite ? 7 : 3) || turned < 0.985 || L.t <= 0 || (!lite && shMoved > 4);
    const changed = this.sets.map((s) => s.changed());
    if (!force && !changed.some((c) => c)) { if (this.pools) this._poolVis(); return; }
    L.x = cam.position.x; L.z = cam.position.z; L.fx = _fwd.x; L.fz = _fwd.z; L.fy = _fwd.y; L.t = 0.8; L.sx = shx; L.sz = shz;
    // a widened view frustum so a quick turn between refills shows nothing missing
    _cam.position.copy(cam.position); _cam.quaternion.copy(cam.quaternion); _cam.fov = Math.min(cam.fov + 26, 150); _cam.aspect = cam.aspect * 1.25; _cam.near = 0.1; _cam.far = 3000; _cam.updateProjectionMatrix(); _cam.updateMatrixWorld(true);
    _pm.multiplyMatrices(_cam.projectionMatrix, _cam.matrixWorldInverse); _fr.setFromProjectionMatrix(_pm);
    const q = this.q, shR = q.shadows && !q.shadowsOff ? (q.shadowRange || 80) * 1.45 : 0;
    let n = 0;
    for (let i = 0; i < this.sets.length; i++) { const s = this.sets[i]; n += s.fill(cam.position.x, cam.position.z, s.D * (G.lodScale || 1), s.hiR, _fr, shx, shz, shR); }
    this.drawn = n;
    if (this.pools) this._poolVis();
  }
  _poolVis() { const v = this.props.poolMeshes[0].visible; this.pools.hi.visible = v && this.pools.hi.count > 0; }
}
