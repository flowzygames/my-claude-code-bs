// Map model: one simplified description of Port Valencia (land and water, roads by class, blocks, building
// footprints with their real heights, trees, landmarks, label anchors) read once from the live world, and the two
// things made from it: the 3D model the pause map renders, and the 2D painter the minimap's tiles come from.
import * as THREE from 'three';
import { G } from '../g.js';
import * as M from '../world/map.js';

// ---------------------------------------------------------------- palette (sRGB, used as-is by both renderers)
export const PAL = {
  water: '#2c76ab', waterDeep: '#1a4e7e', waterShallow: '#3f9acb', foam: '#cdeeff',
  sand: '#e0c88e', sandWet: '#b79f6c', wood: '#a88560', grass: '#5f9350', grassHi: '#82b065', park: '#4e9a48', lawn: '#5aa250',
  ground: '#2c3038', quay: '#8a9098', tarmac: '#5b6169', runway: '#33373d', apron: '#737a83', rock: '#7d7b74', plaza: '#a9a59b',
  sidewalk: '#8b9199', road: ['#2c3038', '#d4d9e1', '#f6f3e9', '#ffbd3f'], casing: '#16191e', bridge: '#d0563a',
  block: { CROWN: '#36435e', MIDTOWN: '#423f58', AZURE: '#574f40', NARROWS: '#4a3a31', IRONSIDE: '#46423d', DOCKS: '#36454f', VISTA: '#43573f', EASTBROOK: '#4b5741', AIRPORT: '#474d55' },
  bld: { CROWN: '#8aa3cc', MIDTOWN: '#a198c8', AZURE: '#ecd49e', NARROWS: '#d0906c', IRONSIDE: '#b89c7a', DOCKS: '#86b0bd', VISTA: '#e6dfcc', EASTBROOK: '#d2c79c', AIRPORT: '#c9d3de', BRIDGE: '#d0563a', HILLS: '#d2c79c', OCEAN: '#ecd49e', BAY: '#c9d3de' },
  landmark: '#ffd98a', tree: '#3f7d3a', pine: '#2f6a3a', palm: '#5d9a3c',
};
export const DISTRICT_IDS = ['VISTA', 'EASTBROOK', 'AZURE', 'MIDTOWN', 'CROWN', 'NARROWS', 'IRONSIDE', 'DOCKS', 'AIRPORT'];

const hex3 = (h) => { const n = parseInt(h.slice(1), 16); return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };
const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const mul3 = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const css = (c) => `rgb(${Math.round(c[0] * 255)},${Math.round(c[1] * 255)},${Math.round(c[2] * 255)})`;

// ---------------------------------------------------------------- data
let DATA = null;
export function mapData() { if (!DATA) DATA = buildData(); return DATA; }

function buildData() {
  const t0 = performance.now(), W = M.WATER_Y, gh = M.groundHeight;
  // where the land meets the water, found by walking outwards from the city
  const toWater = (x, z, dx, dz, max = 500) => { for (let s = 0; s < max; s += 0.5) if (gh(x + dx * s, z + dz * s) < W) return s; return max; };
  const toLand = (x, z, dx, dz, max = 80) => { for (let s = 0; s < max; s += 0.5) if (gh(x + dx * s, z + dz * s) >= W) return s; return 0; };
  const MA = M.MAIN, I = M.ISLAND;
  const westX = MA.x0 - toWater(MA.x0 - 0.5, 1000, -1, 0);
  const eastN = MA.x1 + toWater(MA.x1 + 0.5, 250, 1, 0);
  const eastS = MA.x1 + toWater(MA.x1 + 0.5, 1200, 1, 0);
  const south = MA.z1 + toWater(1000.5, MA.z1 + 0.5, 0, 1);
  const ii = toLand(I.x0 + 0.1, (I.z0 + I.z1) / 2, 1, 0);
  const land = [
    { k: 'hills', x0: -420, z0: -2600, x1: 2440, z1: MA.z0 },
    { k: 'main', x0: westX, z0: MA.z0, x1: MA.x1, z1: south },
    { k: 'bank', x0: MA.x1, z0: MA.z0, x1: eastN, z1: 500 },
    { k: 'quay', x0: MA.x1, z0: 500, x1: eastS, z1: south },
    { k: 'island', x0: I.x0 + ii, z0: I.z0 + ii, x1: I.x1 - ii, z1: I.z1 - ii },
  ];
  // surfaces painted over the land
  const surf = [];
  const S = (k, x0, z0, x1, z1, y = 0) => surf.push({ k, x0, z0, x1, z1, y });
  S('sandWet', westX, MA.z0, westX + 14, south); S('sand', westX + 14, MA.z0, -24, south); S('wood', -24, MA.z0, MA.x0, south);
  S('sidewalk', MA.x0, MA.z1, MA.x1, south); S('sidewalk', MA.x0 - 15, MA.z0 - 4, MA.x1, MA.z0);
  S('grass', MA.x1, MA.z0, eastN, 500); S('quay', MA.x1, 500, eastS, south);
  const il = land[4];
  S('sand', il.x0, il.z0, il.x1, il.z1); S('grass', il.x0 + 22, il.z0 + 22, il.x1 - 22, il.z1 - 22);
  S('apron', il.x0 + 22, 2306, il.x1 - 22, il.z1 - 22); S('apron', 1606, 2200, il.x1 - 22, 2306); S('apron', il.x0 + 22, 2260, 994, 2306);
  S('runway', 640, 2447.5, 1960, 2492.5);
  for (const p of M.platforms) { if (p.x0 > 3000 || p.x1 > -20) continue; S(p.h > 0.5 ? 'rock' : 'wood', p.x0, p.z0, p.x1, p.z1, p.h); }
  // roads: runs of segments along each grid line
  const roads = [], P = M.PITCH;
  for (let i = 0; i < M.NX; i++) {
    let j = 0; while (j < M.NZ) { if (!M.segV(i, j)) { j++; continue; } const j0 = j; while (M.segV(i, j)) j++; const j1 = j; roads.push(mkRoad(true, i, j0, j1)); }
  }
  for (let j = 0; j < M.NZ; j++) {
    let i = 0; while (i < M.NX) { if (!M.segH(i, j)) { i++; continue; } const i0 = i; while (M.segH(i, j)) i++; const i1 = i; roads.push(mkRoad(false, j, i0, i1)); }
  }
  function mkRoad(v, line, a, b) {
    const cls = v ? M.V_CLASS[line] : M.H_CLASS[line], hw = M.ROAD_W[cls] / 2, c = line * P;
    // run past the end nodes by the width of the crossing road, so junctions are filled
    const cross = (k) => (v ? (M.nodeH(line, k) ? M.hHalf(k) : 0) : (M.nodeV(k, line) ? M.vHalf(k) : 0));
    const s0 = a * P - cross(a), s1 = b * P + cross(b);
    return { v, line, cls, hw, c, s0, s1, name: (v ? M.V_NAMES[line] : M.H_NAMES[line]) || '' };
  }
  // blocks
  const blocks = M.blocks.map((b) => ({ x0: b.x0, z0: b.z0, x1: b.x1, z1: b.z1, d: b.district ? b.district.id : 'MIDTOWN', sp: b.special || null }));
  // buildings: the collision boxes of the city are its building footprints with their real heights
  const bld = [], seen = new Set(), skip = [];
  const arena = M.SUPERBLOCKS.find((s) => s.id === 'arena').block, plant = M.SUPERBLOCKS.find((s) => s.id === 'plant').block;
  skip.push({ x0: arena.x0, z0: arena.z0, x1: arena.x1, z1: arena.z1, minH: 8 }); // drawn as a bowl
  skip.push({ x0: 2070, z0: 1000, x1: 2140, z1: 1340, minH: 0 }); // the ship
  skip.push({ x0: -70, z0: 1880, x1: -40, z1: 1906, minH: 10 }); // lighthouse
  skip.push({ x0: 1630, z0: 2252, x1: 1650, z1: 2272, minH: 20 }); // control tower
  skip.push({ x0: plant.x0, z0: plant.z0, x1: plant.x1, z1: plant.z1, minH: 50 }); // chimneys
  const lmBlocks = ['meridian', 'cityhall'].map((id) => M.POI[id] && M.POI[id].block).filter(Boolean);
  if (G.col) {
    for (const a of G.col.grid.values()) for (const b of a) {
      if (seen.has(b)) continue; seen.add(b);
      if (b.dead || b.x0 > 3000 || b.y1 > 280) continue;
      const w = b.x1 - b.x0, d = b.z1 - b.z0, y0 = Math.max(0, b.y0), h = b.y1 - y0;
      if (h < 2.4 || w < 1.6 || d < 1.6 || w * d < 10) continue;
      const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
      if (skip.some((s) => cx > s.x0 && cx < s.x1 && cz > s.z0 && cz < s.z1 && b.y1 >= s.minH)) continue;
      const dist = M.districtAt(cx, cz);
      let did = dist ? dist.id : 'MIDTOWN';
      if (cz > M.BRIDGE_Z0 - 10 && cz < M.BRIDGE_Z1 + 10 && Math.abs(cx - M.BRIDGE_X) < 30) did = 'BRIDGE';
      const lm = lmBlocks.some((k) => cx > k.x0 && cx < k.x1 && cz > k.z0 && cz < k.z1);
      bld.push({ x0: b.x0, z0: b.z0, x1: b.x1, z1: b.z1, y0, y1: b.y1, d: did, lm, seed: (Math.sin(b.x0 * 12.9898 + b.z0 * 78.233) * 43758.5453) % 1 });
    }
  }
  // drop boxes hidden inside a bigger, taller one
  bld.sort((a, b) => (b.x1 - b.x0) * (b.z1 - b.z0) - (a.x1 - a.x0) * (a.z1 - a.z0));
  const grid = new Map(), cell = 50, keep = [];
  for (const b of bld) {
    let hidden = false;
    const c0 = Math.floor(b.x0 / cell), c1 = Math.floor(b.x1 / cell), d0 = Math.floor(b.z0 / cell), d1 = Math.floor(b.z1 / cell);
    for (let j = d0; j <= d1 && !hidden; j++) for (let i = c0; i <= c1 && !hidden; i++) { const L = grid.get(i + j * 1000); if (L) for (const o of L) if (o.x0 <= b.x0 + 0.05 && o.x1 >= b.x1 - 0.05 && o.z0 <= b.z0 + 0.05 && o.z1 >= b.z1 - 0.05 && o.y1 >= b.y1 - 0.05 && o.y0 <= b.y0 + 0.05) { hidden = true; break; } }
    if (hidden) continue;
    keep.push(b);
    for (let j = d0; j <= d1; j++) for (let i = c0; i <= c1; i++) { const k = i + j * 1000; let L = grid.get(k); if (!L) grid.set(k, L = []); L.push(b); }
  }
  // trees
  const trees = [];
  if (G.props) for (const p of G.props.list) { if (p.x > 3000) continue; const t = p.type; if (t === 'tree' || t === 'tree2' || t === 'bush' || t === 'pine' || t === 'palm') trees.push({ x: p.x, z: p.z, y: p.y || 0, s: p.scale || 1, t }); }
  // labels
  const dsum = {};
  for (const b of M.blocks) { const id = b.district && b.district.id; if (!id) continue; const a = (b.x1 - b.x0) * (b.z1 - b.z0), o = dsum[id] || (dsum[id] = { x: 0, z: 0, a: 0, name: b.district.name }); o.x += (b.x0 + b.x1) / 2 * a; o.z += (b.z0 + b.z1) / 2 * a; o.a += a; }
  const districts = Object.entries(dsum).map(([id, o]) => ({ id, name: o.name.toUpperCase(), x: o.x / o.a, z: o.z / o.a }));
  const nudge = { AZURE: [-40, 0], AIRPORT: [0, 140], DOCKS: [30, 0] };
  for (const d of districts) { const n = nudge[d.id]; if (n) { d.x += n[0]; d.z += n[1]; } }
  districts.push({ id: 'HILLS', name: 'RIDGELINE HILLS', x: 1000, z: -150, small: true });
  const bc = (id) => { const p = M.POI[id]; if (!p) return null; const b = p.block; return b ? { x: (b.x0 + b.x1) / 2, z: (b.z0 + b.z1) / 2 } : { x: p.door.x, z: p.door.z }; };
  const landmarks = [];
  const LMK = (name, pos, h = 0, kind = 'lm') => { if (pos) landmarks.push({ name, x: pos.x, z: pos.z, h, kind }); };
  LMK('Meridian Tower', bc('meridian'), 300); LMK('City Hall', bc('cityhall'), 45); LMK('Founders Park', bc('park'), 0); LMK('Hale Estate', bc('estate'), 10);
  LMK('Valencia Arena', bc('arena'), 38); LMK('Container Terminal', bc('yard'), 10); LMK('Power Plant', { x: (plant.x0 + plant.x1) / 2, z: (plant.z0 + plant.z1) / 2 }, 72);
  LMK('PVX Terminal', bc('terminal'), 22); LMK('Hangar 7', { x: 1830, z: 2305 }, 14); LMK('Azure Pier', { x: -150, z: 950 }, 50); LMK('Cape Light', { x: -56, z: 1893 }, 31);
  LMK('Halloran Bridge', { x: M.BRIDGE_X, z: (M.BRIDGE_Z0 + M.BRIDGE_Z1) / 2 }, 64); LMK('Valencia General', M.POI.hospital && M.POI.hospital.door, 30); LMK('Port Cranes', { x: 2042, z: 1235 }, 62);
  const water = [{ name: 'PACIFIC OCEAN', x: -190, z: 1420, rot: -Math.PI / 2 }, { name: 'VALENCIA BAY', x: 560, z: 2075 }, { name: 'HARBOR CHANNEL', x: 2210, z: 1250, rot: Math.PI / 2 }];
  // spatial buckets for the 2D painter
  const BK = 100, bucket = new Map();
  const put = (o, kind) => { const c0 = Math.floor(o.x0 / BK), c1 = Math.floor(o.x1 / BK), d0 = Math.floor(o.z0 / BK), d1 = Math.floor(o.z1 / BK); for (let j = d0; j <= d1; j++) for (let i = c0; i <= c1; i++) { const k = i + j * 1000; let L = bucket.get(k); if (!L) bucket.set(k, L = { b: [], k: [] }); L[kind].push(o); } };
  for (const b of keep) put(b, 'b');
  for (const b of blocks) put(b, 'k');
  // a coarse height field of the rooftops (8 m cells): the pause map uses it to hide street names behind towers
  const HG = { x0: -400, z0: -300, cell: 8, nx: 364, nz: 376 }; HG.h = new Float32Array(HG.nx * HG.nz);
  for (const b of keep) { const i0 = Math.max(0, Math.floor((b.x0 - HG.x0) / 8)), i1 = Math.min(HG.nx - 1, Math.floor((b.x1 - HG.x0) / 8)), j0 = Math.max(0, Math.floor((b.z0 - HG.z0) / 8)), j1 = Math.min(HG.nz - 1, Math.floor((b.z1 - HG.z0) / 8)); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const k = i + j * HG.nx; if (HG.h[k] < b.y1) HG.h[k] = b.y1; } }
  const D = { land, surf, roads, blocks, bld: keep, trees, districts, landmarks, water, bucket, BK, HG, westX, eastN, eastS, south, ms: 0 };
  D.ms = performance.now() - t0;
  return D;
}

// ---------------------------------------------------------------- 3D model
class Buf {
  constructor() { this.p = []; this.n = []; this.c = []; this.f = []; this.i = []; this.v = 0; }
  vert(x, y, z, nx, ny, nz, c, seed, f0, f1, f2, f3) { this.p.push(x, y, z); this.n.push(nx, ny, nz); this.c.push(c[0], c[1], c[2], seed); this.f.push(f0, f1, f2, f3); return this.v++; }
  // a quad given four corners counter-clockwise when seen from the front
  quad(a, b, c, d, n, col, seed = 0, fa = [0, 0, 0, -1], fb = fa, fc = fa, fd = fa) {
    const v0 = this.vert(a[0], a[1], a[2], n[0], n[1], n[2], col, seed, ...fa), v1 = this.vert(b[0], b[1], b[2], n[0], n[1], n[2], col, seed, ...fb);
    const v2 = this.vert(c[0], c[1], c[2], n[0], n[1], n[2], col, seed, ...fc), v3 = this.vert(d[0], d[1], d[2], n[0], n[1], n[2], col, seed, ...fd);
    this.i.push(v0, v1, v2, v0, v2, v3);
  }
  // both faces (thin vertical pieces: rails, cables, the wheel)
  quad2(a, b, c, d, n, col, seed = 0, f = [0, 0, 0, -1]) { this.quad(a, b, c, d, n, col, seed, f); this.quad(b, a, d, c, [-n[0], -n[1], -n[2]], col, seed, f); }
  flat(x0, z0, x1, z1, y, col, kind = -1) { const f = [0, 0, 0, kind]; this.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], [0, 1, 0], col, 0, f); }
  // extruded building: roof with local coords for its outline, walls with local coords for windows and shading
  box(x0, z0, x1, z1, y0, y1, col, seed = 0, roofCol = col) {
    const w = x1 - x0, d = z1 - z0, H = y1 - y0;
    this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], roofCol, seed, [0, d, w, d], [w, d, w, d], [w, 0, w, d], [0, 0, w, d]);
    const wall = (ax, az, bx, bz, nx, nz, len) => this.quad([ax, y0, az], [bx, y0, bz], [bx, y1, bz], [ax, y1, az], [nx, 0, nz], col, seed, [0, y0, len, y1], [len, y0, len, y1], [len, y0, len, y1], [0, y0, len, y1]);
    wall(x0, z1, x1, z1, 0, 1, w); wall(x1, z1, x1, z0, 1, 0, d); wall(x1, z0, x0, z0, 0, -1, w); wall(x0, z0, x0, z1, -1, 0, d);
    void H;
  }
  // a solid of revolution (towers, chimneys, domes): rings of [radius, y]
  lathe(cx, cz, rings, seg, col, kind = 0, seed = 0, cap = true) {
    for (let r = 0; r < rings.length - 1; r++) {
      const [ra, ya] = rings[r], [rb, yb] = rings[r + 1], c = Array.isArray(col[0]) ? col[r] : col;
      for (let k = 0; k < seg; k++) {
        const a0 = k / seg * Math.PI * 2, a1 = (k + 1) / seg * Math.PI * 2, am = (a0 + a1) / 2;
        const sl = Math.atan2(ra - rb, yb - ya), nx = Math.cos(am) * Math.cos(sl), ny = Math.sin(sl), nz = Math.sin(am) * Math.cos(sl);
        const f = kind >= 0 ? [k / seg * 6.28 * ra, ya, 6.28 * ra, yb] : [0, 0, 0, kind];
        this.quad([cx + Math.cos(a1) * ra, ya, cz + Math.sin(a1) * ra], [cx + Math.cos(a0) * ra, ya, cz + Math.sin(a0) * ra], [cx + Math.cos(a0) * rb, yb, cz + Math.sin(a0) * rb], [cx + Math.cos(a1) * rb, yb, cz + Math.sin(a1) * rb], [nx, ny, nz], c, seed, f);
      }
    }
    if (cap) { const [rt, yt] = rings[rings.length - 1]; if (rt > 0.05) { const c = Array.isArray(col[0]) ? col[col.length - 1] : col, f = [0, 0, 0, -1], ctr = this.vert(cx, yt, cz, 0, 1, 0, c, seed, ...f); for (let k = 0; k < seg; k++) { const a0 = k / seg * Math.PI * 2, a1 = (k + 1) / seg * Math.PI * 2; const v1 = this.vert(cx + Math.cos(a0) * rt, yt, cz + Math.sin(a0) * rt, 0, 1, 0, c, seed, ...f), v2 = this.vert(cx + Math.cos(a1) * rt, yt, cz + Math.sin(a1) * rt, 0, 1, 0, c, seed, ...f); this.i.push(ctr, v2, v1); } } }
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('acol', new THREE.Float32BufferAttribute(this.c, 4));
    g.setAttribute('afx', new THREE.Float32BufferAttribute(this.f, 4));
    g.setIndex(this.v > 65535 ? new THREE.Uint32BufferAttribute(this.i, 1) : new THREE.Uint16BufferAttribute(this.i, 1));
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}

const VS = `attribute vec4 acol; attribute vec4 afx;
varying vec4 vCol; varying vec4 vFx; varying vec3 vN; varying vec3 vW;
void main(){ vCol = acol; vFx = afx; vN = normal; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const FS = `uniform float uNight, uLow, uTime; uniform vec3 uSun; uniform vec4 uHi; uniform float uHiT;
varying vec4 vCol; varying vec4 vFx; varying vec3 vN; varying vec3 vW;
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
void main(){
  vec3 base = vCol.rgb; vec3 n = normalize(vN); float k = vFx.w;
  float diff = max(dot(n, uSun), 0.0), hemi = 0.5 + 0.5 * n.y;
  vec3 day = base * (0.56 + 0.26 * hemi + 0.34 * diff);
  vec3 night = base * vec3(0.16, 0.19, 0.27) * (0.55 + 0.45 * hemi);
  vec3 emis = vec3(0.0);
  if (k >= 0.0) {
    if (n.y > 0.5) {
      // roof: a crisp dark outline (about half a metre, never under a pixel) and a lit rim at night
      vec2 e = min(vFx.xy, vFx.zw - vFx.xy); float ed = min(e.x, e.y), aa = fwidth(ed);
      float line = 1.0 - smoothstep(0.35, 0.35 + aa * 1.6 + 0.01, ed - aa * 0.4);
      day *= 1.0 - line * 0.42; night = mix(night, night * 1.8 + vec3(0.05, 0.06, 0.09), line);
    } else {
      // walls: ground occlusion and floor bands by day, lit windows at night (averaged out when they get small)
      float hgt = vW.y; float ao = 0.62 + 0.38 * smoothstep(0.0, 9.0, hgt);
      day *= ao;
      vec2 cell = vec2(vFx.x / 3.1, (hgt - vFx.y) / 3.5); vec2 id = floor(cell), f = fract(cell);
      float win = step(0.22, f.x) * step(f.x, 0.78) * step(0.28, f.y) * step(f.y, 0.78);
      float lit = step(0.58, h21(id + vCol.a * 71.0));
      float px = max(fwidth(cell.x), fwidth(cell.y));
      float w = mix(win * lit, 0.42 * 0.3, smoothstep(0.18, 0.5, px)) * step(1.6, hgt - vFx.y) * step(hgt, vFx.w - 0.9);
      emis += vec3(1.0, 0.76, 0.42) * w * (1.0 - uLow) * 0.95;
      day *= 1.0 - 0.05 * step(0.92, fract((hgt - vFx.y) / 3.5)) * (1.0 - smoothstep(0.15, 0.4, px));
    }
  } else if (k > -1.5) {
    // ground
  } else if (k > -2.5) {
    // roads glow at night, the bigger the brighter
    float cls = vFx.z, core = 1.0 - smoothstep(0.35, 1.0, abs(vFx.y));
    vec3 glow = cls > 2.5 ? vec3(1.0, 0.66, 0.24) : cls > 1.5 ? vec3(1.0, 0.84, 0.55) : vec3(0.78, 0.7, 0.56);
    night = glow * (cls > 2.5 ? 0.75 : cls > 1.5 ? 0.58 : 0.4) * (0.55 + 0.45 * core);
    day *= 0.94 + 0.06 * core;
  } else if (k > -3.5) {
    emis += base * 0.9;           // landmark lights
  } else if (k > -4.5) {
    night = base * vec3(0.10, 0.14, 0.13);  // trees
  } else {
    night = base * 0.32 + vec3(0.06, 0.05, 0.03); // sidewalks catch the street lights
  }
  vec3 c = mix(day, night + emis, uNight);
  // highlight a footprint (the building you are inside)
  if (uHiT > 0.0) { vec2 q = vW.xz; float inside = step(uHi.x, q.x) * step(q.x, uHi.z) * step(uHi.y, q.y) * step(q.y, uHi.w); c = mix(c, vec3(1.0, 0.85, 0.35), inside * uHiT * 0.55); }
  gl_FragColor = vec4(c, 1.0);
}`;
const WVS = `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;
const WFS = `uniform vec4 uLand[6]; uniform float uTime, uNight; uniform vec3 uShallow, uDeep, uFoam;
varying vec3 vW;
float sdBox(vec2 p, vec4 r){ vec2 c = (r.xy + r.zw) * 0.5, h = (r.zw - r.xy) * 0.5; vec2 d = abs(p - c) - h; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }
void main(){
  float d = 1e6; for (int i = 0; i < 6; i++) d = min(d, sdBox(vW.xz, uLand[i]));
  float px = fwidth(d) + 0.001;
  float t = clamp(d / 260.0, 0.0, 1.0);
  vec3 c = mix(uShallow, uDeep, sqrt(t));
  float rip = sin(d * 0.16 - uTime * 0.9) * 0.5 + 0.5; c += vec3(0.035, 0.05, 0.06) * rip * (1.0 - t) * smoothstep(5.0, 24.0, d) * (1.0 - smoothstep(1.5, 4.0, px));
  float foam = 1.0 - smoothstep(0.0, 4.0 + px * 2.0, d);
  c = mix(c, uFoam, foam * 0.75);
  vec3 cn = mix(vec3(0.05, 0.10, 0.17), vec3(0.025, 0.05, 0.095), sqrt(t)) + foam * vec3(0.12, 0.16, 0.22);
  gl_FragColor = vec4(mix(c, cn, uNight), 1.0);
}`;

let MODEL = null, BUILD = null, WORK = 0;
export function mapModel() { return MODEL; }
// Built once and kept: the pause map opens instantly after the first time. The build is a generator so it can also
// run ahead of time in small idle slices (prebuildMapModel); a call to buildMapModel finishes whatever is left.
export function buildMapModel(quality = 1) {
  if (MODEL) return MODEL;
  const it = BUILD || buildSteps(quality); BUILD = null;
  const t0 = performance.now(); while (!it.next().done) { /* finish */ } WORK += performance.now() - t0;
  MODEL.ms = WORK; return MODEL;
}
export function prebuildMapModel(quality = 1, sliceMs = 4) {
  if (MODEL || BUILD) return;
  BUILD = buildSteps(quality);
  const idle = typeof requestIdleCallback === 'function' ? (f) => requestIdleCallback(f, { timeout: 400 }) : (f) => setTimeout(f, 16);
  const step = () => {
    if (MODEL || !BUILD) return;
    const t0 = performance.now(); let done = false;
    while (performance.now() - t0 < sliceMs) { if (BUILD.next().done) { done = true; break; } }
    WORK += performance.now() - t0;
    if (done) { BUILD = null; MODEL.ms = WORK; } else idle(step);
  };
  idle(step);
}
function* buildSteps(quality) {
  const D = mapData(), low = quality <= 0;
  const B = new Buf(), C = (h) => hex3(h);
  // land and surfaces
  const cMain = C(PAL.ground), cHill = C(PAL.grass), cHi = C(PAL.grassHi);
  B.flat(D.land[1].x0, D.land[1].z0, D.land[1].x1, D.land[1].z1, -0.05, cMain);
  B.flat(D.land[2].x0, D.land[2].z0, D.land[2].x1, D.land[2].z1, -0.05, C(PAL.grass));
  B.flat(D.land[3].x0, D.land[3].z0, D.land[3].x1, D.land[3].z1, -0.05, C(PAL.quay));
  B.flat(D.land[4].x0, D.land[4].z0, D.land[4].x1, D.land[4].z1, -0.05, C(PAL.sand));
  // the hills rise north of the city: a height field shaded by slope
  { const xs = []; for (let x = -420; x <= 2440; x += 40) xs.push(x); const zs = [-6, -10, -16, -24, -34, -48, -66, -90, -120, -160, -210, -280, -400, -700, -2600];
    const hy = (x, z) => { if (z >= -10) return M.CURB; const base = M.groundHeight(Math.max(-9, Math.min(2005, x)), Math.max(z, -400)); const far = Math.max(0, Math.min(1, (-z - 40) / 100)); return base * (0.6 + 0.4 * Math.sin(x * 0.006 + 1) * Math.sin(x * 0.0023)) * (1 - far * 0.35) + far * Math.sin(x * 0.02) * 6; };
    const H = zs.map((z) => xs.map((x) => hy(x, z)));
    for (let a = 0; a < zs.length - 1; a++) for (let b = 0; b < xs.length - 1; b++) {
      const x0 = xs[b], x1 = xs[b + 1], z0 = zs[a], z1 = zs[a + 1];
      const y00 = H[a][b], y10 = H[a][b + 1], y01 = H[a + 1][b], y11 = H[a + 1][b + 1];
      const ux = x1 - x0, uy = (y10 - y00 + y11 - y01) / 2, vz = z1 - z0, vy = (y01 - y00 + y11 - y10) / 2;
      let nx = -uy * vz, ny = ux * vz, nz = -ux * vy; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l; if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
      const nse = Math.sin(x0 * 0.013) * Math.cos(z0 * 0.021 + x0 * 0.004) * 0.5 + 0.5, col = mix3(cHill, cHi, nse * 0.7);
      const f = [0, 0, 0, -1];
      const v0 = B.vert(x0, y00, z0, nx, ny, nz, col, 0, ...f), v1 = B.vert(x1, y10, z0, nx, ny, nz, col, 0, ...f), v2 = B.vert(x1, y11, z1, nx, ny, nz, col, 0, ...f), v3 = B.vert(x0, y01, z1, nx, ny, nz, col, 0, ...f);
      B.i.push(v0, v1, v2, v0, v2, v3);
    }
  }
  // later surfaces sit a hair above earlier ones (beach on land, grass on sand, apron on grass, runway on apron)
  D.surf.forEach((s, n) => { const k = s.k === 'sidewalk' ? -5 : -1; B.flat(s.x0, s.z0, s.x1, s.z1, (s.y || 0) + 0.005 + n * 0.0025, C(PAL[s.k] || PAL.ground), k); });
  // runway markings
  { const wc = C('#f2f2ee'); for (let x = 710; x < 1890; x += 50) B.flat(x, 2469.3, x + 30, 2470.7, 0.04, wc, -1); B.flat(640, 2449, 1960, 2450.2, 0.04, wc, -1); B.flat(640, 2489.8, 1960, 2491, 0.04, wc, -1); }
  yield;
  // blocks: a sidewalk rim and a district-tinted interior
  const cSide = C(PAL.sidewalk);
  for (const b of D.blocks) {
    B.flat(b.x0, b.z0, b.x1, b.z1, M.CURB, cSide, -5);
    const sp = b.sp, col = sp === 'park' || sp === 'estate' || sp === 'cityhall' ? C(PAL.park) : sp === 'meridian' ? C(PAL.plaza) : sp === 'yard' || sp === 'plant' || sp === 'arena' ? C(PAL.tarmac) : sp === 'terminal' ? C(PAL.apron) : C(PAL.block[b.d] || PAL.block.MIDTOWN);
    B.flat(b.x0 + 4, b.z0 + 4, b.x1 - 4, b.z1 - 4, M.CURB + 0.02, col, -1);
  }
  // park paths and the fountain plaza
  { const pk = M.POI.park && M.POI.park.block; if (pk) { const cx = (pk.x0 + pk.x1) / 2, cz = (pk.z0 + pk.z1) / 2, pc = C(PAL.plaza); B.flat(pk.x0 + 4, cz - 1.6, pk.x1 - 4, cz + 1.6, M.CURB + 0.04, pc, -5); B.flat(cx - 1.6, pk.z0 + 4, cx + 1.6, pk.z1 - 4, M.CURB + 0.04, pc, -5); B.flat(cx - 9, cz - 9, cx + 9, cz + 9, M.CURB + 0.05, pc, -5); B.lathe(cx, cz, [[5.5, M.CURB], [5.5, 0.9], [5, 0.9]], 16, C('#6fc3e8'), -1); } }
  // estate pool
  { const e = M.POI.estate; if (e && e.house) B.flat(e.house.x - 12, e.house.z - 40, e.house.x + 12, e.house.z - 28, M.CURB + 0.05, C('#5fc6ea'), -1); }
  yield;
  // roads: brighter and wider by class, raised in that order so junctions read
  for (const r of D.roads) {
    const col = C(PAL.road[r.cls]), y = 0.04 + r.cls * 0.02, hw = r.hw;
    const seg = (s0, s1, ya, yb) => {
      if (r.v) B.quad([r.c - hw, ya, s0], [r.c - hw, yb, s1], [r.c + hw, yb, s1], [r.c + hw, ya, s0], [0, 1, 0], col, 0, [s0, -1, r.cls, -2], [s1, -1, r.cls, -2], [s1, 1, r.cls, -2], [s0, 1, r.cls, -2]);
      else B.quad([s0, ya, r.c + hw], [s1, yb, r.c + hw], [s1, yb, r.c - hw], [s0, ya, r.c - hw], [0, 1, 0], col, 0, [s0, 1, r.cls, -2], [s1, 1, r.cls, -2], [s1, -1, r.cls, -2], [s0, -1, r.cls, -2]);
    };
    // follow the ground where it leaves the city plane (the bridge deck)
    const hAt = (s) => { const x = r.v ? r.c : s, z = r.v ? s : r.c; const g = M.groundHeight(x, z); return g > 0.6 ? g + 0.1 : y; };
    let elevated = false; for (let s = r.s0; s <= r.s1; s += 10) if (hAt(s) > 0.6) { elevated = true; break; }
    if (!elevated) seg(r.s0, r.s1, y, y);
    else { const st = 6; for (let s = r.s0; s < r.s1; s += st) { const e = Math.min(r.s1, s + st); seg(s, e, hAt(s), hAt(e)); } }
  }
  // bridge: red steel sides and the cables between the towers
  { const X = M.BRIDGE_X, EW = M.BRIDGE_HW, steel = C(PAL.bridge), z0 = M.BRIDGE_Z0 - 6, z1 = M.BRIDGE_Z1 + 16;
    for (let z = z0; z < z1; z += 6) { const za = z, zb = Math.min(z1, z + 6), ya = M.bridgeHeight(za), yb = M.bridgeHeight(zb); for (const s of [-1, 1]) { const x = X + s * EW; B.quad2([x, ya - 1.6, za], [x, yb - 1.6, zb], [x, yb + 1.2, zb], [x, ya + 1.2, za], [-1, 0, 0], steel, 0); B.quad([x - 0.6, yb + 1.2, zb], [x + 0.6, yb + 1.2, zb], [x + 0.6, ya + 1.2, za], [x - 0.6, ya + 1.2, za], [0, 1, 0], steel, 0, [0, 0, 0, -1]); } }
    const tz = [1915 + 260 * 0.27, 1915 + 260 * 0.73], TOP = 64, mid = (tz[0] + tz[1]) / 2, half = (tz[1] - tz[0]) / 2, H = M.bridgeHeight;
    for (const z of tz) for (const y of [34, 52, TOP - 3]) B.box(X - EW - 2, z - 1.5, X + EW + 2, z + 1.5, y, y + 2.6, steel, 0);
    const cy = (z) => { if (z >= tz[0] && z <= tz[1]) { const t = (z - mid) / half; return H(mid) + 5 + (TOP - 2 - H(mid) - 5) * t * t; } if (z < tz[0]) { const t = (z - 1911) / (tz[0] - 1911); return 1.5 + (TOP - 3.5) * Math.pow(Math.max(0, Math.min(1, t)), 1.5); } const t = (2189 - z) / (2189 - tz[1]); return 1.5 + (TOP - 3.5) * Math.pow(Math.max(0, Math.min(1, t)), 1.5); };
    const glow = C('#ffe6b0');
    for (const s of [-1, 1]) { const x = X + s * (EW + 0.6); for (let z = 1911; z < 2189; z += 6.5) { const za = z, zb = Math.min(2189, z + 6.5); B.quad([x - 0.5, cy(za), za], [x - 0.5, cy(zb), zb], [x + 0.5, cy(zb), zb], [x + 0.5, cy(za), za], [0, 1, 0], low ? steel : glow, 0, [0, 0, 0, -3]); B.quad2([x, cy(za) - 0.5, za], [x, cy(zb) - 0.5, zb], [x, cy(zb) + 0.5, zb], [x, cy(za) + 0.5, za], [-1, 0, 0], steel, 0); } }
  }
  yield;
  // buildings (on Low, the small sheds and kiosks go)
  const cLm = C(PAL.landmark); let nb = 0;
  for (const b of D.bld) {
    if (++nb % 300 === 0) yield;
    const h = b.y1 - b.y0; if (low && h < 5 && (b.x1 - b.x0) * (b.z1 - b.z0) < 60) continue;
    let col = C(PAL.bld[b.d] || PAL.bld.MIDTOWN);
    const tall = Math.max(0, Math.min(1, (b.y1 - 20) / 160));
    col = mix3(col, [1, 1, 1], tall * 0.18);
    const r1 = ((b.seed * 7.3) % 1 + 1) % 1, r2 = ((b.seed * 13.7) % 1 + 1) % 1;
    col = mul3(col, 0.86 + r1 * 0.2); col = mix3(col, [col[1], col[2], col[0]], (r2 - 0.5) * 0.12); // a little hue drift, building to building
    if (b.lm) col = mix3(col, cLm, 0.55);
    const roof = mix3(col, [0.93, 0.92, 0.9], 0.3);
    B.box(b.x0, b.z0, b.x1, b.z1, b.y0 + (b.y0 < 0.2 ? M.CURB : 0), b.y1 + (b.y0 < 0.2 ? M.CURB : 0), col, Math.abs(b.seed), roof);
  }
  yield;
  // landmarks drawn as recognisable shapes
  { const gold = C('#f0c060'), white = C('#f4f1ea'), red = C('#d8452f');
    const mb = M.POI.meridian && M.POI.meridian.block; if (mb) { const cx = (mb.x0 + mb.x1) / 2, cz = (mb.z0 + 10 + mb.z1 - 14) / 2; B.lathe(cx, cz, [[3.2, 258], [0.4, 304]], 8, gold, -3); }
    const ch = M.POI.cityhall && M.POI.cityhall.block; if (ch) { const cx = (ch.x0 + ch.x1) / 2, R0 = ch.z0 + 12, R1 = ch.z1 - 16, dz = (R0 + R1) / 2, y = M.CURB + 16; const rings = [[11, y], [11, y + 8]]; for (let k = 1; k <= 6; k++) { const a = k / 6 * Math.PI / 2; rings.push([11 * Math.cos(a) + 0.01, y + 8 + 10 * Math.sin(a)]); } B.lathe(cx, dz, rings, 16, gold, -1, 0.3); }
    const ar = M.POI.arena && M.POI.arena.block; if (ar) { const cx = (ar.x0 + ar.x1) / 2, cz = (ar.z0 + ar.z1) / 2 - 8, n = 40, rx = 62, rz = 50, Hh = 26, wc = C('#dfe4ea'), rc = C('#f6f6f4');
      for (let i = 0; i < n; i++) { const a0 = i / n * Math.PI * 2, a1 = (i + 1) / n * Math.PI * 2, am = (a0 + a1) / 2; const p = (a, k, y) => [cx + Math.cos(a) * (rx + k), y, cz + Math.sin(a) * (rz + k)];
        B.quad(p(a1, 0, M.CURB), p(a0, 0, M.CURB), p(a0, 5, M.CURB + Hh), p(a1, 5, M.CURB + Hh), [Math.cos(am), 0.2, Math.sin(am)], wc, 0.5, [(i + 1) * 9.8, M.CURB, 392, M.CURB + Hh], [i * 9.8, M.CURB, 392, M.CURB + Hh], [i * 9.8, M.CURB, 392, M.CURB + Hh], [(i + 1) * 9.8, M.CURB, 392, M.CURB + Hh]);
        B.quad(p(a1, 5, M.CURB + Hh), p(a0, 5, M.CURB + Hh), p(a0, 5, M.CURB + Hh + 1.2), p(a1, 5, M.CURB + Hh + 1.2), [Math.cos(am), 0, Math.sin(am)], C('#8fd0ff'), 0, [0, 0, 0, -3]);
        const top = [cx, M.CURB + Hh + 12, cz], v0 = B.vert(...top, 0, 1, 0, rc, 0, 0, 0, 0, -1), v1 = B.vert(...p(a0, 5, M.CURB + Hh + 1.2), Math.cos(am) * 0.3, 0.95, Math.sin(am) * 0.3, rc, 0, 0, 0, 0, -1), v2 = B.vert(...p(a1, 5, M.CURB + Hh + 1.2), Math.cos(am) * 0.3, 0.95, Math.sin(am) * 0.3, rc, 0, 0, 0, 0, -1); B.i.push(v0, v2, v1); } }
    B.lathe(-56, 1893, [[17, -0.6], [15, 0.8], [0.1, 0.8]], 12, C(PAL.rock), -1, 0, false);
    B.lathe(-56, 1893, [[4.2, 0.8], [3.6, 9], [3.6, 14], [3.2, 26], [3.8, 26.5], [2.0, 29], [2.8, 29], [0.2, 31]], 14, [white, red, white, C('#2a2a2e'), C('#ffe9b0'), red, red], -1);
    const pl = M.SUPERBLOCKS.find((s) => s.id === 'plant').block, Z0 = pl.z0 + 4 + 1, pcx = (pl.x0 + pl.x1) / 2;
    for (let k = 0; k < 3; k++) B.lathe(pcx - 38 + k * 24, Z0 + 72, [[3.4, M.CURB], [2.6, 54], [2.5, 63], [2.4, 72]], 12, [C('#b7b2a8'), red, white], -1);
    B.lathe(1640, 2262, [[4.5, 0], [3.6, 46], [6.5, 46], [8, 51], [6, 53]], 12, [C('#e2e2de'), C('#e2e2de'), C('#4f7da0'), C('#e8e8e4')], -1);
    B.box(1119, -93, 1121, -91, 60, 133, red, 0);
    // port cranes
    for (const [z, hx] of [[1040, '#e2702a'], [1170, '#2f74ad'], [1300, '#e2702a'], [1430, '#2f74ad']]) { const x = 2042, c = C(hx); for (const [lx, lz] of [[-11, -9], [11, -9], [11, 9], [-11, 9]]) B.box(x + lx - 0.9, z + lz - 0.9, x + lx + 0.9, z + lz + 0.9, M.CURB, M.CURB + 40, c, 0); B.box(x - 12, z - 10, x + 12, z + 10, M.CURB + 38, M.CURB + 41, c, 0); B.box(x - 30, z - 2.2, x + 62, z + 2.2, M.CURB + 41, M.CURB + 43.5, c, 0); B.box(x - 2, z - 3.5, x + 2, z + 3.5, M.CURB + 41, M.CURB + 62, c, 0); }
    // the ship at the quay
    { const x = 2098, z0 = 1060, z1 = 1320, hw = 17, hull = C('#27303d'), deckC = C('#7a4632'), wh = C('#eeeeea'); B.box(x - hw, z0 + 26, x + hw, z1, -0.6, 9, hull, 0, deckC);
      const bow = [[x - hw, 9, z0 + 26], [x + hw, 9, z0 + 26], [x, 9, z0 - 4]], f = [0, 0, 0, -1]; const v0 = B.vert(...bow[0], 0, 1, 0, deckC, 0, ...f), v1 = B.vert(...bow[1], 0, 1, 0, deckC, 0, ...f), v2 = B.vert(...bow[2], 0, 1, 0, deckC, 0, ...f); B.i.push(v0, v1, v2);
      B.quad2([x - hw, -0.6, z0 + 26], [x, -0.6, z0 - 4], [x, 9, z0 - 4], [x - hw, 9, z0 + 26], [-0.8, 0, -0.6], hull, 0, f); B.quad2([x, -0.6, z0 - 4], [x + hw, -0.6, z0 + 26], [x + hw, 9, z0 + 26], [x, 9, z0 - 4], [0.8, 0, -0.6], hull, 0, f);
      B.box(x - 13, z1 - 34, x + 13, z1 - 12, 9, 29, wh, 0.2); B.box(x - 16, z1 - 32, x + 16, z1 - 20, 29, 32.5, wh, 0.2);
      const cols = ['#c0482e', '#2f6fa3', '#3c8150', '#d0a42c', '#8e8e8e', '#5d3d80', '#e0702c']; let q = 0;
      for (let z = z0 + 34; z < z1 - 50; z += 13) for (let ox = -13.5; ox <= 13.5; ox += 5.4) { const nH = 2 + ((q * 7) % 4); B.box(x + ox - 2.5, z, x + ox + 2.5, z + 12.2, 9, 9 + nH * 2.6, C(cols[q % cols.length]), 0); q++; } }
    // the terminal's sweeping roof
    { const t = M.SUPERBLOCKS.find((s) => s.id === 'terminal').block, cx = (t.x0 + t.x1) / 2, zN = M.POI.terminal.door.z, Tz1 = t.z1 - 8, xa = cx - 204, xb = cx - 204 + 8 * 51, rc = C('#eef1f4'), f = [0, 0, 0, -1];
      B.quad([xa, M.CURB + 15, Tz1 + 3], [xb, M.CURB + 15, Tz1 + 3], [xb, M.CURB + 21, zN - 12], [xa, M.CURB + 21, zN - 12], [0, 0.99, 0.1], rc, 0, f); }
    // ferris wheel on the pier
    { const x = -213, z = 950, R = 24, ay = M.CURB + R + 4, c = C('#f2f2f2'), n = 32, Pw = (a, r, dx) => [x + dx, ay + Math.sin(a) * r, z + Math.cos(a) * r];
      for (let k = 0; k < n; k++) { const a0 = k / n * Math.PI * 2, a1 = (k + 1) / n * Math.PI * 2;
        B.quad2(Pw(a0, R, 0), Pw(a1, R, 0), Pw(a1, R - 1.6, 0), Pw(a0, R - 1.6, 0), [1, 0, 0], c, 0);
        B.quad2(Pw(a0, R, -1.2), Pw(a1, R, -1.2), Pw(a1, R, 1.2), Pw(a0, R, 1.2), [0, 1, 0], k % 2 ? C('#ff6ad5') : C('#6ad8ff'), 0, [0, 0, 0, -3]); }
      for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; B.quad2(Pw(a, 0, -0.35), Pw(a, R, -0.35), Pw(a, R, 0.35), Pw(a, 0, 0.35), [0, 1, 0], c, 0); }
      B.box(x - 1, z - 6, x + 1, z + 6, M.CURB, ay, c, 0); }
  }
  yield;
  // trees: little low-poly crowns (skipped on Low)
  if (!low) {
    const tc = C(PAL.tree), pc = C(PAL.pine), lc = C(PAL.palm), f = [0, 0, 0, -4]; let nt = 0;
    for (const t of D.trees) {
      if (++nt % 500 === 0) yield;
      const pine = t.t === 'pine', palm = t.t === 'palm', s = t.s * (t.t === 'bush' ? 0.55 : 1), r = (pine ? 2.6 : palm ? 3.2 : 3.6) * s, y0 = t.y + (palm ? 6 : pine ? 1.5 : 2.2) * s, y1 = y0 + (pine ? 9 : palm ? 1.6 : 5.2) * s;
      const col = mul3(pine ? pc : palm ? lc : tc, 0.86 + ((t.x * 0.37 + t.z * 0.91) % 1 + 1) % 1 * 0.28);
      const ym = pine ? y0 + 0.3 : (y0 + y1) / 2, top = [t.x, y1, t.z], bot = [t.x, y0, t.z];
      const ring = [[t.x + r, ym, t.z], [t.x, ym, t.z + r], [t.x - r, ym, t.z], [t.x, ym, t.z - r]];
      for (let k = 0; k < 4; k++) { const a = ring[k], b = ring[(k + 1) % 4], nx = (a[0] + b[0]) / 2 - t.x, nz = (a[2] + b[2]) / 2 - t.z, l = Math.hypot(nx, nz) || 1;
        const n1 = [nx / l * 0.7, 0.7, nz / l * 0.7], v0 = B.vert(...top, ...n1, col, 0, ...f), v1 = B.vert(...a, ...n1, col, 0, ...f), v2 = B.vert(...b, ...n1, col, 0, ...f); B.i.push(v0, v2, v1);
        if (!pine) { const n2 = [nx / l * 0.7, -0.5, nz / l * 0.7], w0 = B.vert(...bot, ...n2, mul3(col, 0.8), 0, ...f), w1 = B.vert(...a, ...n2, mul3(col, 0.8), 0, ...f), w2 = B.vert(...b, ...n2, mul3(col, 0.8), 0, ...f); B.i.push(w0, w1, w2); } }
    }
  }
  yield;
  const geo = B.geometry();
  yield;
  const uni = { uNight: { value: 0 }, uLow: { value: low ? 1 : 0 }, uTime: { value: 0 }, uSun: { value: new THREE.Vector3(-0.45, 0.8, 0.35).normalize() }, uHi: { value: new THREE.Vector4(0, 0, 0, 0) }, uHiT: { value: 0 } };
  const mat = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, uniforms: uni, toneMapped: false, fog: false });
  const mesh = new THREE.Mesh(geo, mat); mesh.matrixAutoUpdate = false; mesh.frustumCulled = false; mesh.name = 'map city';
  // water: one quad, coloured by distance to the shore
  const wl = D.land.map((l) => new THREE.Vector4(l.x0, l.z0, l.x1, l.z1)); while (wl.length < 6) wl.push(new THREE.Vector4(1e5, 1e5, 1e5 + 1, 1e5 + 1));
  const wuni = { uLand: { value: wl }, uTime: uni.uTime, uNight: uni.uNight, uShallow: { value: new THREE.Color(PAL.waterShallow) }, uDeep: { value: new THREE.Color(PAL.waterDeep) }, uFoam: { value: new THREE.Color(PAL.foam) } };
  for (const k of ['uShallow', 'uDeep', 'uFoam']) { const c = hex3(PAL[k === 'uShallow' ? 'waterShallow' : k === 'uDeep' ? 'waterDeep' : 'foam']); wuni[k].value.setRGB(c[0], c[1], c[2]); }
  const wgeo = new THREE.PlaneGeometry(9000, 9000); wgeo.rotateX(-Math.PI / 2); wgeo.translate(1000, M.WATER_Y, 1200);
  const wmat = new THREE.ShaderMaterial({ vertexShader: WVS, fragmentShader: WFS, uniforms: wuni, toneMapped: false, fog: false });
  const water = new THREE.Mesh(wgeo, wmat); water.matrixAutoUpdate = false; water.frustumCulled = false; water.name = 'map water';
  const scene = new THREE.Scene(); scene.name = 'world map'; scene.matrixWorldAutoUpdate = true;
  scene.add(water); scene.add(mesh);
  MODEL = { scene, mesh, water, uni, geo, mat, wgeo, wmat, verts: B.v, tris: B.i.length / 3, ms: 0, dataMs: D.ms };
}
export function disposeMapModel() { BUILD = null; if (!MODEL) return; MODEL.geo.dispose(); MODEL.mat.dispose(); MODEL.wgeo.dispose(); MODEL.wmat.dispose(); MODEL = null; WORK = 0; }

// ---------------------------------------------------------------- 2D painter (minimap tiles, flat fallback)
// ctx is already transformed to world units. Draws everything that overlaps [x0,z0]-[x1,z1].
export function paintMap(ctx, x0, z0, x1, z1, px) {
  const D = mapData(), inV = (a, b, c, d) => !(c < x0 || a > x1 || d < z0 || b > z1);
  const fill = (c, a, b, cc, d) => { ctx.fillStyle = c; ctx.fillRect(a, b, cc - a, d - b); };
  // water, with a lighter band along every shore
  fill(PAL.waterDeep, x0, z0, x1, z1);
  ctx.save(); ctx.fillStyle = PAL.waterShallow; ctx.shadowColor = PAL.waterShallow; ctx.shadowBlur = Math.max(2, 70 * px); ctx.globalAlpha = 0.85;
  for (const l of D.land) if (inV(l.x0 - 120, l.z0 - 120, l.x1 + 120, l.z1 + 120)) ctx.fillRect(l.x0 - 28, l.z0 - 28, l.x1 - l.x0 + 56, l.z1 - l.z0 + 56);
  ctx.restore();
  ctx.save(); ctx.strokeStyle = 'rgba(210,240,255,0.7)'; ctx.lineWidth = Math.max(1 / px, 3);
  for (const l of D.land) if (inV(l.x0 - 4, l.z0 - 4, l.x1 + 4, l.z1 + 4)) ctx.strokeRect(l.x0 - 1.5, l.z0 - 1.5, l.x1 - l.x0 + 3, l.z1 - l.z0 + 3);
  ctx.restore();
  // land
  const lc = { hills: PAL.grass, main: PAL.ground, bank: PAL.grass, quay: PAL.quay, island: PAL.sand };
  for (const l of D.land) if (inV(l.x0, l.z0, l.x1, l.z1)) fill(lc[l.k], l.x0, l.z0, l.x1, l.z1);
  if (inV(-420, -400, 2440, -6)) { const g = ctx.createLinearGradient(0, -6, 0, -260); g.addColorStop(0, PAL.grass); g.addColorStop(1, '#4b7a40'); ctx.fillStyle = g; ctx.fillRect(Math.max(x0, -420), Math.max(z0, -2600), Math.min(x1, 2440) - Math.max(x0, -420), -6 - Math.max(z0, -2600)); }
  for (const s of D.surf) if (inV(s.x0, s.z0, s.x1, s.z1)) fill(PAL[s.k] || PAL.ground, s.x0, s.z0, s.x1, s.z1);
  // runway centre line
  if (inV(640, 2447, 1960, 2493)) { ctx.fillStyle = '#e8e8e4'; for (let x = 710; x < 1890; x += 50) ctx.fillRect(x, 2469.3, 30, 1.4); }
  const BK = D.BK, c0 = Math.floor(x0 / BK), c1 = Math.floor(x1 / BK), d0 = Math.floor(z0 / BK), d1 = Math.floor(z1 / BK);
  const seen = new Set(), bks = [], bls = [];
  for (let j = d0; j <= d1; j++) for (let i = c0; i <= c1; i++) { const L = D.bucket.get(i + j * 1000); if (!L) continue; for (const k of L.k) if (!seen.has(k)) { seen.add(k); bks.push(k); } for (const b of L.b) if (!seen.has(b)) { seen.add(b); bls.push(b); } }
  // blocks
  for (const b of bks) {
    fill(PAL.sidewalk, b.x0, b.z0, b.x1, b.z1);
    const sp = b.sp; fill(sp === 'park' || sp === 'estate' || sp === 'cityhall' ? PAL.park : sp === 'meridian' ? PAL.plaza : sp === 'yard' || sp === 'plant' || sp === 'arena' ? PAL.tarmac : sp === 'terminal' ? PAL.apron : PAL.block[b.d] || PAL.block.MIDTOWN, b.x0 + 4, b.z0 + 4, b.x1 - 4, b.z1 - 4);
  }
  // roads: dark casing, then the fill, widest class last
  ctx.fillStyle = PAL.casing; const ce = Math.max(1.4, 1.6 / px);
  for (const r of D.roads) { if (r.v ? !inV(r.c - r.hw, r.s0, r.c + r.hw, r.s1) : !inV(r.s0, r.c - r.hw, r.s1, r.c + r.hw)) continue; if (r.v) ctx.fillRect(r.c - r.hw - ce, r.s0, r.hw * 2 + ce * 2, r.s1 - r.s0); else ctx.fillRect(r.s0, r.c - r.hw - ce, r.s1 - r.s0, r.hw * 2 + ce * 2); }
  for (let cls = 1; cls <= 3; cls++) { ctx.fillStyle = PAL.road[cls]; for (const r of D.roads) { if (r.cls !== cls) continue; if (r.v) { if (inV(r.c - r.hw, r.s0, r.c + r.hw, r.s1)) ctx.fillRect(r.c - r.hw, r.s0, r.hw * 2, r.s1 - r.s0); } else if (inV(r.s0, r.c - r.hw, r.s1, r.c + r.hw)) ctx.fillRect(r.s0, r.c - r.hw, r.s1 - r.s0, r.hw * 2); } }
  // the bridge's red rails
  if (inV(M.BRIDGE_X - 20, M.BRIDGE_Z0, M.BRIDGE_X + 20, M.BRIDGE_Z1)) { ctx.fillStyle = PAL.bridge; ctx.fillRect(M.BRIDGE_X - M.BRIDGE_HW - 2, M.BRIDGE_Z0 - 4, 2.5, M.BRIDGE_Z1 - M.BRIDGE_Z0 + 8); ctx.fillRect(M.BRIDGE_X + M.BRIDGE_HW - 0.5, M.BRIDGE_Z0 - 4, 2.5, M.BRIDGE_Z1 - M.BRIDGE_Z0 + 8); }
  // buildings: a soft shadow by height, the footprint, a darker rim
  if (px > 0.25) {
    ctx.fillStyle = 'rgba(8,10,16,0.32)';
    for (const b of bls) { const h = Math.min(40, (b.y1 - b.y0) * 0.22); ctx.fillRect(b.x0 + h * 0.35, b.z0 + h * 0.55, b.x1 - b.x0, b.z1 - b.z0); }
    for (const b of bls) { ctx.fillStyle = b.lm ? PAL.landmark : PAL.bld[b.d] || PAL.bld.MIDTOWN; ctx.fillRect(b.x0, b.z0, b.x1 - b.x0, b.z1 - b.z0); }
    if (px > 0.7) { ctx.strokeStyle = 'rgba(15,18,26,0.45)'; ctx.lineWidth = 1 / px; for (const b of bls) ctx.strokeRect(b.x0 + 0.5 / px, b.z0 + 0.5 / px, b.x1 - b.x0 - 1 / px, b.z1 - b.z0 - 1 / px); }
  } else {
    for (const b of bls) { if (b.y1 - b.y0 < 6) continue; ctx.fillStyle = PAL.bld[b.d] || PAL.bld.MIDTOWN; ctx.fillRect(b.x0, b.z0, b.x1 - b.x0, b.z1 - b.z0); }
  }
  // round landmarks the boxes do not show
  const disc = (x, z, r, c) => { if (!inV(x - r, z - r, x + r, z + r)) return; ctx.fillStyle = c; ctx.beginPath(); ctx.arc(x, z, r, 0, Math.PI * 2); ctx.fill(); };
  const ar = M.POI.arena && M.POI.arena.block; if (ar && inV(ar.x0, ar.z0, ar.x1, ar.z1)) { ctx.fillStyle = '#dfe4ea'; ctx.beginPath(); ctx.ellipse((ar.x0 + ar.x1) / 2, (ar.z0 + ar.z1) / 2 - 8, 67, 55, 0, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = '#9fb0c0'; ctx.beginPath(); ctx.ellipse((ar.x0 + ar.x1) / 2, (ar.z0 + ar.z1) / 2 - 8, 40, 30, 0, 0, Math.PI * 2); ctx.fill(); }
  disc(-56, 1893, 16, PAL.rock); disc(-56, 1893, 4.2, '#f4f1ea');
  const pl = M.SUPERBLOCKS.find((s) => s.id === 'plant').block; for (let k = 0; k < 3; k++) disc((pl.x0 + pl.x1) / 2 - 38 + k * 24, pl.z0 + 77, 3.4, '#d8452f');
  if (inV(2080, 1050, 2116, 1320)) { ctx.fillStyle = '#27303d'; ctx.beginPath(); ctx.moveTo(2081, 1086); ctx.lineTo(2098, 1056); ctx.lineTo(2115, 1086); ctx.lineTo(2115, 1320); ctx.lineTo(2081, 1320); ctx.closePath(); ctx.fill(); }
  void css;
}
