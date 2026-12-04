// City generator: turns the map layout into static geometry, colliders and props.
import * as THREE from 'three';
import { G } from '../g.js';
import { RNG, hash2, clamp } from '../util.js';
import { Builder, lin, WHITE } from './geo.js';
import { TEX, SIGN_UV, GENERIC_SIGNS, buildSignAtlas, BILLBOARD_COUNT, DECAL, SHOP_NAMES, SIGN_KIND, TOWER_LOGOS } from './textures.js';
import { FX, facadeMaterial, patchGround, SHOP_KIND, holeOnly, floorCut } from './facade.js';
import { buildCivic } from './civic.js';
import * as M from './map.js';
import { buildLandmarks } from './landmarks.js';

const { PITCH, NX, NZ, CURB, SIDEWALK, ROAD_W } = M;
const CHUNK = 500;

export const MATS = {};
export const nightMats = []; // kept for compatibility: {mat, k} emissiveIntensity = k * night
export const world = {
  root: null, chunks: new Map(), parked: [], beacons: [], emitters: [], spinners: [], buildingRects: [],
  doors: [], billboards: [], pickupSpots: [], rampList: M.ramps, glowSigns: [],
};

function makeMaterials(q) {
  const hq = q.level >= 1;
  FX.uNoise.value = TEX.noise;
  const lam = (o) => new THREE.MeshLambertMaterial({ vertexColors: true, ...o });
  const nm = (t, rx = 1, ry = rx, k = 1) => { if (!hq || !t) return {}; const n = t.clone(); n.repeat.set(rx, ry); n.needsUpdate = true; return { normalMap: n, normalScale: new THREE.Vector2(k, k) }; };
  const std = (o) => (hq ? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0, ...o }) : lam({ map: o.map, side: o.side }));
  // ---- ground
  MATS.asphalt = patchGround(std({ map: TEX.asphalt, roughness: 0.9, ...nm(TEX.asphaltN, 2, 2, 0.5) }));
  for (let c = 1; c <= 3; c++) {
    const W = ROAD_W[c];
    MATS['road' + c] = patchGround(std({ map: TEX.roadMid[c], roughness: 0.9, ...nm(TEX.asphaltN, W / 4, 3, 0.5) }));
    MATS['cap' + c] = patchGround(std({ map: TEX.roadCap[c], roughness: 0.9, ...nm(TEX.asphaltN, W / 4, 2.25, 0.5) }));
    MATS['capb' + c] = patchGround(std({ map: TEX.roadCapB[c], roughness: 0.9, ...nm(TEX.asphaltN, W / 4, 2.25, 0.5) }));
  }
  world.roadMats = [MATS.asphalt, MATS.road1, MATS.road2, MATS.road3, MATS.cap1, MATS.cap2, MATS.cap3, MATS.capb1, MATS.capb2, MATS.capb3];
  for (const m of world.roadMats) { m.userData.noShadow = true; }
  MATS.sidewalk = patchGround(std({ map: TEX.sidewalk, roughness: 0.88, ...nm(TEX.sidewalkN, 1, 1, 0.9) }), { puddles: 0.45, vary: 0.2 }); MATS.sidewalk.userData.noShadow = true;
  // ---- facades (see facade.js)
  const W = TEX.wall;
  const fac = (name, o) => { MATS[name] = facadeMaterial(q, o); Builder.AUX.add(name); };
  fac('glass', { wall: W.panel, mode: 'curtain', grid: [8, 8], cell: [3, 3.75], win: [1, 1, 0.22, 0.06], glass: [0xffffff, 0.42], frame: [0x2a2c30, 0.055], lit: 0.4, rough: 0.3, grime: 0 });
  fac('office', { wall: W.panel, grid: [8, 8], cell: [3, 3.5], win: [0.84, 0.5, 0.27, 0.16], glass: [0xcfe4f0, 0.3], trim: [0xbfc2c6, 0], frame: [0x30343a, 0.05], lit: 0.32, pier: 0.44, panes: [2, 1], rough: 0.75, grime: 0.18 });
  fac('apartment', { wall: W.stucco, grid: [8, 8], cell: [3, 3], win: [0.5, 0.5, 0.27, 0.18], glass: [0xd8ecf4, 0.12], trim: [0xe8e6e0, 0.07], frame: [0xf0f0ec, 0.045], lit: 0.55, ac: 0.14, panes: [2, 1], rough: 0.92, grime: 0.3 });
  fac('deco', { wall: W.stucco, grid: [8, 8], cell: [3, 3], win: [0.62, 0.5, 0.26, 0.14], glass: [0xcff0f0, 0.18], trim: [0xffffff, 0], frame: [0xf4f4f0, 0.04], lit: 0.55, band: 0.22, panes: [3, 1], rough: 0.85, grime: 0.12 });
  fac('brick', { wall: W.brick, mortar: true, grid: [8, 8], cell: [3, 3], win: [0.42, 0.56, 0.24, 0.24], trim: [0xd6d0c4, 0.09], frame: [0xe8e4dc, 0.045], lit: 0.5, ac: 0.1, panes: [1, 2], rough: 0.95, grime: 0.3, nrm: 1.2 });
  fac('oldbrick', { wall: W.oldbrick, mortar: true, derelict: true, grid: [8, 8], cell: [3, 3], win: [0.42, 0.56, 0.24, 0.24], trim: [0xb0a898, 0.09], frame: [0x4a4038, 0.05], lit: 0.36, ac: 0.16, panes: [1, 2], rough: 1, grime: 0.5, nrm: 1.2 });
  fac('industrial', { wall: W.corrugated, tile: 4, grid: [4, 4], cell: [4, 4], win: [0.8, 0.42, 0.3, 0.1], glass: [0xc8dcd8, 0.2], trim: [0x555a5e, 0.06], frame: [0x3a3e42, 0.05], lit: 0.5, panes: [4, 2], rows: 4, rough: 0.6, grime: 0.32 });
  fac('house', { wall: W.siding, shutters: true, grid: [4, 2], cell: [3, 3], win: [0.36, 0.44, 0.28, 0.1], trim: [0xf6f6f2, 0.07], frame: [0xf6f6f2, 0.04], lit: 0.6, panes: [2, 2], rough: 0.85, grime: 0.08 });
  fac('stone', { wall: W.stone, grid: [8, 8], cell: [3.2, 3.6], win: [0.46, 0.58, 0.22, 0.3], trim: [0xe0dccf, 0.1], frame: [0x2a2c30, 0.05], lit: 0.38, band: 0.2, panes: [2, 3], rough: 0.85, grime: 0.22 });
  fac('loft', { wall: W.brick, mortar: true, grid: [8, 8], cell: [4, 4], win: [0.74, 0.62, 0.2, 0.22], trim: [0x8a8478, 0.08], frame: [0x24272b, 0.045], lit: 0.5, panes: [4, 3], rough: 0.95, grime: 0.35, nrm: 1.2 });
  fac('brutal', { wall: W.panel, grid: [8, 8], cell: [3, 3.2], win: [0.4, 0.46, 0.3, 0.4], glass: [0xb8ccd4, 0.2], trim: [0xa8a8a4, 0], frame: [0x2a2c30, 0.05], lit: 0.44, band: 0.3, panes: [1, 1], rough: 0.9, grime: 0.3 });
  fac('storefront', { wall: W.panel, mode: 'shop', decal: TEX.shopDecals, grid: [1, 1], cell: [6, 4.2], glass: [0xd8ecf4, 0.05], trim: [0x1c1e22, 0], rough: 0.6, grime: 0.2 });
  // ---- everything else
  MATS.signs = lam({ map: TEX.signs, emissiveMap: TEX.signs, emissive: new THREE.Color(0xffffff), emissiveIntensity: 0.25 });
  MATS.signs.userData.noShadow = true;
  MATS.billboards = lam({ map: TEX.billboards, emissiveMap: TEX.billboards, emissive: new THREE.Color(0xffffff), emissiveIntensity: 0.1 });
  world.signMats = [MATS.signs, MATS.billboards];
  MATS.roof = std({ map: TEX.roof, roughness: 0.95, ...nm(TEX.roof.userData.normal) });
  MATS.shingle = std({ map: TEX.shingle, roughness: 0.9, ...nm(TEX.shingle.userData.normal) });
  MATS.concrete = floorCut(std({ map: TEX.concrete, roughness: 0.9, ...nm(TEX.concrete.userData.normal, 1, 1, 0.8) }), 'conc' + (hq ? 's' : 'l')); // block slabs: gives way to the floor of a room loaded in place
  MATS.metal = std({ map: TEX.metal, roughness: 0.55, metalness: 0.35, ...nm(TEX.metal.userData.normal) });
  MATS.grass = patchGround(lam({ map: TEX.grass }), { puddles: 0, vary: 0.42, refl: 0 }); MATS.grass.userData.noShadow = true;
  MATS.sand = patchGround(lam({ map: TEX.sand }), { puddles: 0, vary: 0.2, refl: 0 }); MATS.sand.userData.noShadow = true;
  MATS.dirt = patchGround(lam({ map: TEX.dirt }), { puddles: 0.8, vary: 0.4, refl: 0.6 }); MATS.dirt.userData.noShadow = true;
  MATS.wood = std({ map: TEX.wood, roughness: 0.85, ...nm(TEX.wood.userData.normal) });
  MATS.tarmac = patchGround(std({ map: TEX.tarmac, roughness: 0.9, ...nm(TEX.tarmac.userData.normal) })); MATS.tarmac.userData.noShadow = true;
  MATS.flat = lam({});
  MATS.flat2 = lam({ side: THREE.DoubleSide });
  MATS.shiny = std({ roughness: 0.25, metalness: 0.8 });
  // doors a room loaded in place opens up (facade holes, world/inworld.js): a house's front door, a warehouse's roll-up door
  MATS.doorpanel = holeOnly(lam({}), 'door' + (hq ? 's' : 'l')); MATS.rolldoor = holeOnly(std({ map: TEX.metal, roughness: 0.55, metalness: 0.35, ...nm(TEX.metal.userData.normal) }), 'roll' + (hq ? 's' : 'l'));
  MATS.paint = lam({ polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }); MATS.paint.userData.noShadow = true;
  MATS.neon = new THREE.MeshBasicMaterial({ vertexColors: true }); MATS.neon.userData.noShadow = true; MATS.neon.userData.noReceive = true;
  MATS.nightglow = new THREE.MeshBasicMaterial({ vertexColors: true }); MATS.nightglow.userData.noShadow = true; MATS.nightglow.userData.noReceive = true;
  MATS.graffiti = lam({ map: TEX.graffiti, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  MATS.graffiti.userData.noShadow = true;
  MATS.decal = lam({ map: TEX.decals, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  MATS.decal.userData.noShadow = true;
  const PO = { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 };
  MATS.pool = new THREE.MeshBasicMaterial({ color: 0x3fb6d8, transparent: true, opacity: 0.85, ...PO }); MATS.pool.userData.noShadow = true;
  MATS.asphaltOv = patchGround(lam({ map: TEX.asphalt, ...PO }), { puddles: 0.8 }); MATS.grassOv = patchGround(lam({ map: TEX.grass, ...PO }), { puddles: 0, vary: 0.42, refl: 0 }); MATS.concreteOv = patchGround(lam({ map: TEX.concrete, ...PO }), { puddles: 0.3, vary: 0.16 });
  for (const k of ['asphaltOv', 'grassOv', 'concreteOv']) MATS[k].userData.noShadow = true;
}

// ---- chunk builders
const builders = new Map();
function B(x, z) {
  const k = Math.floor(x / CHUNK) + '|' + Math.floor(z / CHUNK);
  let b = builders.get(k); if (!b) { b = new Builder(); builders.set(k, b); } return b;
}

// Facade families. tw/th are kept for older callers (a tile is 8 window cells; 4 for industrial and house).
const STYLE = {
  glass: { mat: 'glass', gx: 8, gy: 8, cw: 3, ch: 3.75, tints: [0x6f97c0, 0x49525e, 0x5f9f9a, 0xaa8a5e, 0x8fb2d4, 0x3f5a76, 0x7e8f9f, 0x55707e, 0x8a6a48, 0x2a3038, 0x4a7a6a, 0xa8b4bc, 0x6a7a9a], mul: 1.5, variants: [0, 0, 1, 2, 3, 4, 4, 5, 6, 7, 8], crown: 'screen' },
  office: { mat: 'office', gx: 8, gy: 8, cw: 3, ch: 3.5, tints: [0xd8d2c4, 0xbfc4c8, 0xc9b79a, 0xa9a9a4, 0xe2ddd0, 0xb8a890], mul: 1.6, variants: [0, 0, 1, 2], crown: 'slab' },
  apartment: { mat: 'apartment', gx: 8, gy: 8, cw: 3, ch: 3, tints: [0xe6ddc8, 0xd9c6a8, 0xcfd6da, 0xe8cdb8, 0xc8b8a0, 0xf0e8dc], mul: 1.6, variants: [0, 0, 1, 2], crown: 'slab', balcony: 0.45 },
  pastel: { mat: 'deco', gx: 8, gy: 8, cw: 3, ch: 3, tints: [0xf4e4d0, 0xf8d0c0, 0xc8e8e4, 0xfff0d8, 0xe8f0f8, 0xf6c8d4, 0xd0e8c8], mul: 1.7, variants: [0, 1, 1, 2], crown: 'deco', balcony: 0.5 },
  brick: { mat: 'brick', gx: 8, gy: 8, cw: 3, ch: 3, tints: [0xa8503c, 0x8a4434, 0xb86a48, 0x7a5a4a, 0x9a7a5a, 0x6a4a40, 0xb08a6a], mul: 1.9, variants: [0, 0, 2, 3, 1], crown: 'cornice', escape: 0.5 },
  oldbrick: { mat: 'oldbrick', gx: 8, gy: 8, cw: 3, ch: 3, tints: [0x7a4a3c, 0x6a5348, 0x5c4a44, 0x80604c, 0x6e6258, 0x8a5a44], mul: 1.9, variants: [0, 0, 2, 3], crown: 'cornice', escape: 0.7 },
  industrial: { mat: 'industrial', gx: 4, gy: 4, cw: 4, ch: 4, tints: [0x7a8a98, 0x8a9488, 0x9a7a5a, 0x6a7078, 0xa89a80, 0x5a7a8a, 0x8a6a5a], mul: 1.7, variants: [0, 0, 1], crown: 'gutter' },
  house: { mat: 'house', gx: 4, gy: 2, cw: 3, ch: 3, tints: [0xf0ece0, 0xe4d8c0, 0xc8d8e0, 0xd8c8b8, 0xb8c8b0, 0xe8d0c0, 0xa8b8c8, 0xe0e0d0], mul: 1.6, variants: [0, 0, 1], crown: 'none' },
  stone: { mat: 'stone', gx: 8, gy: 8, cw: 3.2, ch: 3.6, tints: [0xd8d0bc, 0xc8c0b0, 0xbfb8a8, 0xd0c8c0, 0xb8b0a0], mul: 1.5, variants: [0, 3, 3, 1], crown: 'cornice' },
  loft: { mat: 'loft', gx: 8, gy: 8, cw: 4, ch: 4, tints: [0x9a5a44, 0x7a4a3c, 0x8a6a54, 0x6a5348, 0xa87058], mul: 1.9, variants: [0, 0, 1], crown: 'cornice', escape: 0.35 },
  concrete: { mat: 'brutal', gx: 8, gy: 8, cw: 3, ch: 3.2, tints: [0xb8b4ac, 0xa8a8a4, 0xc4bcb0, 0x9a9c9e], mul: 1.5, variants: [0, 2, 1], crown: 'slab' },
};
for (const k in STYLE) { STYLE[k].tw = STYLE[k].cw * STYLE[k].gx; STYLE[k].th = STYLE[k].ch * STYLE[k].gy; }
const ROOF_COLS = [0x8a8a88, 0x4a4a4e, 0xd8d8d2, 0x9a8a76, 0x6a7468, 0x5a5048, 0xb8b4ac];
const ROOF_TINTS = [0x5a3a30, 0x3a3a40, 0x6a4a3a, 0x4a5a5a, 0x7a3a2a, 0x2e3438];
const AWNING = [0xc83a32, 0x2a6a8a, 0x2f8a52, 0xd8a028, 0x7a3a8a, 0x1c1c22, 0xd86a28];
const IRON = lin(0x24262a), STONE = lin(0xd8d2c4, 1.25), DARK = lin(0x16181c);
const mulc = (c, k, a = 0) => [c[0] * k + a, c[1] * k + a, c[2] * k + a];

const ctx = { B, lin, M, world, MATS, STYLE };

// ---- oriented helpers: a wall face is a start point a, the direction of travel (tx,tz) and the outward normal (dx,dz).
// t runs along the face, u runs out from it.
function sideGeom(o, s) {
  if (s === 's') return { ax: o.x0, az: o.z1, len: o.x1 - o.x0, tx: 1, tz: 0, dx: 0, dz: 1 };
  if (s === 'n') return { ax: o.x1, az: o.z0, len: o.x1 - o.x0, tx: -1, tz: 0, dx: 0, dz: -1 };
  if (s === 'e') return { ax: o.x1, az: o.z1, len: o.z1 - o.z0, tx: 0, tz: -1, dx: 1, dz: 0 };
  return { ax: o.x0, az: o.z0, len: o.z1 - o.z0, tx: 0, tz: 1, dx: -1, dz: 0 };
}
const PX = (g, t, u) => g.ax + g.tx * t + g.dx * u, PZ = (g, t, u) => g.az + g.tz * t + g.dz * u;
// A blade sign standing out from the wall: a dark panel framed by a neon tube, with a couple of strokes of lettering in
// tube across it, rather than a solid block of light.
function bladeNeon(b, g, t, ya, yb, nc, dr) {
  obox(b, 'flat', g, t - 0.06, t + 0.06, 0.36, 1.3, ya, yb, DARK, true);
  const c = mulc(nc, 0.55), T = 0.032, u0 = 0.44, u1 = 1.22, y0 = ya + 0.08, y1 = yb - 0.08, tb = (ua, ub, za, zb) => obox(b, 'neon', g, t - 0.075, t + 0.075, ua, ub, za, zb, c, false, 4);
  tb(u0, u1, y1 - T, y1); tb(u0, u1, y0, y0 + T); tb(u0, u0 + T, y0, y1); tb(u1 - T, u1, y0, y1);
  // (its own hash, not the block's random stream: the city's layout must not shift)
  let hs = Math.abs(Math.sin(PX(g, t, 0) * 12.9898 + PZ(g, t, 0) * 78.233 + ya * 3.1)) * 43758.5453; const rnd = () => { hs = (hs * 9301 + 49297) % 233280; return hs / 233280; };
  const rows = rnd() < 0.5 ? 2 : 1; void dr;
  for (let r = 0; r < rows; r++) { const yc = rows === 1 ? (y0 + y1) / 2 : y0 + (y1 - y0) * (r ? 0.66 : 0.34), n = 2 + Math.floor(rnd() * 3); let u = u0 + 0.1; for (let k = 0; k < n && u < u1 - 0.14; k++) { const w = 0.1 + rnd() * 0.1; tb(u, Math.min(u + w, u1 - 0.1), yc - T / 2, yc + T / 2); tb(u, u + T, yc - 0.07, yc + 0.07); u += w + 0.06; } }
}
function obox(b, mat, g, t0, t1, u0, u1, ya, yb, col = WHITE, slab = false, tile = 4, o = null) {
  const xa = PX(g, t0, u0), xb = PX(g, t1, u1), za = PZ(g, t0, u0), zb = PZ(g, t1, u1);
  const x0 = Math.min(xa, xb), x1 = Math.max(xa, xb), z0 = Math.min(za, zb), z1 = Math.max(za, zb);
  if (slab) b.slab(mat, x0, ya, z0, x1, yb, z1, col, tile); else b.box(mat, x0, ya, z0, x1, yb, z1, { col, tileW: tile, tileH: tile, ...o });
}
// box faces seen from the street for something standing against face g: the front and the two ends, no top
const FRONT3 = (g) => ({ sides: g.dz > 0 ? 'sew' : g.dz < 0 ? 'new' : g.dx > 0 ? 'ens' : 'wns', noTop: true });
function oquad(b, mat, g, t0, t1, u, ya, yb, col = WHITE, uv = null, tile = 4) {
  b.wall(mat, PX(g, t0, u), PZ(g, t0, u), PX(g, t1, u), PZ(g, t1, u), ya, yb, tile, tile, col, 0, 0, uv);
}
function obeam(b, g, t0, u0, y0, t1, u1, y1, th = 0.07, col = IRON, mat = 'flat') {
  b.beam(mat, PX(g, t0, u0), y0, PZ(g, t0, u0), PX(g, t1, u1), y1, PZ(g, t1, u1), th, col);
}
function orib(b, g, t0, u0, y0, t1, u1, y1, h = 0.06, col = IRON) {
  b.ribbon('flat2', PX(g, t0, u0), y0, PZ(g, t0, u0), PX(g, t1, u1), y1, PZ(g, t1, u1), h, col);
}
Object.assign(ctx, { sideGeom, obox, oquad, obeam, PX, PZ });

// The four walls of a volume, with window bays and floors that divide evenly so no window is cut at a corner or the roofline.
function facadeWalls(b, st, x0, z0, x1, z1, y0, y1, tint, seed, variant, sides = 'nsew') {
  const h = y1 - y0, floors = Math.max(1, Math.round(h / st.ch)), cellH = h / floors, info = { floors, cellH };
  for (const s of sides) {
    const g = sideGeom({ x0, z0, x1, z1 }, s), len = g.len; if (len < 0.05) continue;
    const bays = Math.max(1, Math.round(len / st.cw)), cellW = len / bays;
    b.setAux(seed, cellW, cellH, len < 1.7 ? 9 : variant);
    b.wall(st.mat, g.ax, g.az, g.ax + g.tx * len, g.az + g.tz * len, y0, y1, 1, 1, tint, 0, 0, [0, 0, bays / st.gx, floors / st.gy]);
    info[s] = { bays, cellW };
  }
  b.clearAux();
  return info;
}
ctx.facadeWalls = facadeWalls;

// A sign quad facing (dirx,dirz), centred at x,z, bottom at y. Width w (4:1 aspect).
function signQuad(b, name, x, z, y, dirx, dirz, w, off = 0.1, h = null) {
  const uv = SIGN_UV[name] || SIGN_UV[GENERIC_SIGNS[0]]; if (!uv) return;
  h = h ?? w / 4;
  const cx = x + dirx * off, cz = z + dirz * off;
  // a viewer in front of the sign (at +dir) has right = (dirz, -dirx)
  const lx = cx - dirz * w / 2, lz = cz + dirx * w / 2, rx = cx + dirz * w / 2, rz = cz - dirx * w / 2;
  b.quad('signs', lx, y, lz, rx, y, rz, rx, y + h, rz, lx, y + h, lz, dirx, 0, dirz, uv.u0, uv.v0, uv.u1, uv.v1);
}
// A sign on a backing box with neon edge strips, mounted on face g at distance t along it.
const NEON = [[3, 0.5, 1.6], [0.4, 2.6, 3], [3, 2.2, 0.4], [1.4, 3, 0.8], [3, 0.9, 0.3], [2.4, 2.4, 2.6]];
function signBoard(b, g, name, t, y, w, dr, u = 0) {
  const h = w / 4;
  oquad(b, 'flat', g, t - w / 2 - 0.1, t + w / 2 + 0.1, u + 0.05, y - 0.1, y + h + 0.1, DARK);
  signQuad(b, name, PX(g, t, u), PZ(g, t, u), y, g.dx, g.dz, w, 0.07);
  if (dr && dr.chance(0.55)) { const nc = dr.pick(NEON); oquad(b, 'nightglow', g, t - w / 2 - 0.1, t + w / 2 + 0.1, u + 0.07, y + h + 0.03, y + h + 0.09, nc); oquad(b, 'nightglow', g, t - w / 2 - 0.1, t + w / 2 + 0.1, u + 0.07, y - 0.09, y - 0.03, nc); }
}
ctx.signQuad = signQuad; ctx.signBoard = signBoard;

function awning(b, g, t0, t1, y0, col, dr) {
  const type = dr.next(), u0 = 0.36;
  if (type < 0.68) { // sloped fabric with a valance and closed sides; a third are striped
    const out = dr.range(1.2, 1.7), yh = y0 + 3.42, yl = y0 + 2.72, u1 = u0 + out, dark = mulc(col, 0.78);
    const striped = dr.chance(0.35), n = striped ? Math.min(7, Math.max(3, Math.round((t1 - t0) / 0.8)) | 1) : 1, wc = lin(0xf0ece0, 1.2);
    for (let k = 0; k < n; k++) {
      const a = t0 + (t1 - t0) * k / n, c = t0 + (t1 - t0) * (k + 1) / n, cc = striped && k % 2 ? wc : col;
      b.slope('flat2', PX(g, a, u1), yl, PZ(g, a, u1), PX(g, c, u1), yl, PZ(g, c, u1), PX(g, c, u0), yh, PZ(g, c, u0), PX(g, a, u0), yh, PZ(g, a, u0), cc);
    }
    b.slope('flat2', PX(g, t0, u1), yl - 0.26, PZ(g, t0, u1), PX(g, t1, u1), yl - 0.26, PZ(g, t1, u1), PX(g, t1, u1), yl, PZ(g, t1, u1), PX(g, t0, u1), yl, PZ(g, t0, u1), dark);
    for (const t of [t0, t1]) { const sg = t === t0 ? -1 : 1; b.tri('flat2', PX(g, t, u0), yh, PZ(g, t, u0), PX(g, t, u1), yl, PZ(g, t, u1), PX(g, t, u0), yl, PZ(g, t, u0), g.tx * sg, 0, g.tz * sg, dark[0], dark[1], dark[2]); }
  } else { // flat metal canopy on tie rods
    const out = dr.range(1.1, 1.5), y = y0 + 3.0;
    obox(b, 'flat', g, t0, t1, u0, u0 + out, y, y + 0.12, mulc(col, 0.5), true);
    for (const t of [t0 + 0.3, t1 - 0.3]) obeam(b, g, t, u0 + out - 0.1, y + 0.1, t, u0, y + 0.95, 0.04, IRON);
  }
}

// Street entrance on face g centred at tc. u0 is how far the face treatment already stands out from the wall.
function entrance(b, g, tc, cellW, cellH, y0, tint, dr, grand, u0 = 0) {
  const dw = Math.min(cellW - 0.5, grand ? 2.8 : 1.9) / 2, ph = Math.min(cellH, 3.4);
  const sc = mulc(tint, 0.8, 0.1);
  // the surround is two jambs and a lintel, so the doorway itself is open: the door is a pane of the glass facade material,
  // which gives way to the lobby behind it when that room is built in place (world/inworld.js facade holes)
  obox(b, 'concrete', g, tc - cellW / 2 + 0.05, tc - dw, 0, u0 + 0.16, y0, y0 + ph, sc, false, 3);
  obox(b, 'concrete', g, tc + dw, tc + cellW / 2 - 0.05, 0, u0 + 0.16, y0, y0 + ph, sc, false, 3);
  obox(b, 'concrete', g, tc - dw, tc + dw, 0, u0 + 0.16, y0 + 2.5, y0 + ph, sc, false, 3, { sides: FRONT3(g).sides, bottom: true });
  b.setAux(0.37, dw * 2, 2.5, 1); oquad(b, 'glass', g, tc - dw, tc + dw, u0 + 0.1, y0, y0 + 2.5, lin(0x3a4a58, 1.1), [0, 0, 1 / 8, 1 / 8]); b.clearAux();
  for (const sg of [-1, 1]) obox(b, 'shiny', g, tc + sg * 0.16 - 0.02, tc + sg * 0.16 + 0.02, u0 + 0.1, u0 + 0.16, y0 + 0.9, y0 + 1.5, [1.2, 1.1, 0.8]);
  oquad(b, 'nightglow', g, tc - dw, tc + dw, u0 + 0.18, y0 + 2.5, y0 + 2.7, [2.2, 1.9, 1.3]);
  const cw = grand ? Math.min(cellW * 0.7, 4.6) : dw + 0.5, out = grand ? 3.0 : 1.3, cy = y0 + (grand ? 3.3 : 2.85);
  obox(b, grand ? 'shiny' : 'flat', g, tc - cw, tc + cw, 0, u0 + out, cy, cy + 0.16, grand ? [0.3, 0.32, 0.36] : DARK, true);
  if (grand) {
    for (const sg of [-1, 1]) b.cyl('shiny', PX(g, tc + sg * (cw - 0.3), u0 + out - 0.3), PZ(g, tc + sg * (cw - 0.3), u0 + out - 0.3), 0.09, 0.09, y0, cy, 6, [0.7, 0.72, 0.76], 2, 2, false);
    obox(b, 'nightglow', g, tc - cw + 0.3, tc + cw - 0.3, u0 + 0.3, u0 + out - 0.3, cy - 0.03, cy, [1.6, 1.4, 1.0], true);
  }
  G.props.addGlow(PX(g, tc, u0 + out * 0.6), cy - 0.2, PZ(g, tc, u0 + out * 0.6), 0xffe2b0, grand ? 7 : 3.5);
}

// Ground-floor shop fronts: one shader-drawn bay per business, separated by piers, with a fascia ledge, awnings, a sign
// over every open shop and a real door frame. Each open bay is recorded in world.shopDoors (see registerShop()).
// o.lobby === s swaps the shops on that side for a glazed lobby with a canopy; o.single keeps one business across all bays
// (POI shops: o.shopKind says what the windows show).
const SHOP_MIX = {
  NARROWS: ['liquor', 'liquor', 'pawn', 'pawn', 'tattoo', 'laundromat', 'laundromat', 'bodega', 'bodega', 'bodega', 'restaurant', 'restaurant', 'barber', 'barber', 'pharmacy', 'office', 'office', 'salon', 'electronics', 'hardware', 'diner', 'bar', 'books'],
  MIDTOWN: ['cafe', 'cafe', 'cafe', 'restaurant', 'restaurant', 'restaurant', 'clothes', 'clothes', 'books', 'electronics', 'electronics', 'pharmacy', 'barber', 'bar', 'office', 'office', 'florist', 'gym', 'arcade', 'lobby', 'jeweller', 'bodega', 'salon', 'diner', 'tattoo', 'pawn', 'laundromat', 'liquor'],
  CROWN: ['cafe', 'cafe', 'jeweller', 'jeweller', 'clothes', 'clothes', 'clothes', 'office', 'office', 'restaurant', 'restaurant', 'lobby', 'florist', 'books', 'electronics', 'bar', 'pharmacy', 'gym'],
  AZURE: ['cafe', 'cafe', 'bar', 'bar', 'restaurant', 'restaurant', 'clothes', 'clothes', 'lobby', 'salon', 'arcade', 'florist', 'tattoo', 'liquor', 'bodega', 'gym'],
  IRONSIDE: ['bodega', 'liquor', 'hardware', 'hardware', 'diner', 'restaurant', 'bar', 'pawn', 'laundromat'],
  OTHER: ['cafe', 'pharmacy', 'bodega', 'restaurant', 'florist', 'salon', 'hardware', 'books', 'office', 'barber'],
};
world.shopDoors = [];
// every other street door that leads somewhere (buildings.js decides what is behind it): apartment and office-block
// doors, glazed tower lobbies, house front doors, warehouse roll-up doors
world.entrances = [];
function registerEntrance(e) { e.id = e.id || 'door_' + e.kind[0] + '_' + Math.round(e.x * 4) + '_' + Math.round(e.z * 4); world.entrances.push(e); return e; }
ctx.registerEntrance = registerEntrance; ctx.registerShop = registerShop; ctx.DECAL = DECAL;
const AFRAME = { cafe: 0.75, diner: 0.6, restaurant: 0.65, bar: 0.5, florist: 0.5, books: 0.35, barber: 0.4, salon: 0.4, bodega: 0.3, liquor: 0.25, laundromat: 0.3, tattoo: 0.35, clothes: 0.3, pharmacy: 0.2, electronics: 0.3, pawn: 0.2, arcade: 0.3 };
function shopDistrict(o) { const blk = o.block || M.blockAtPos((o.x0 + o.x1) / 2, (o.z0 + o.z1) / 2); return { blk, id: blk ? blk.district.id : 'OTHER' }; }
function registerShop(e, blk) { world.shopDoors.push(e); if (blk) (blk.shopDoors || (blk.shopDoors = [])).push(e); return e; }
function shopfront(b, o, st, s, y0, r, dr, tint) {
  const g = sideGeom(o, s), len = g.len;
  if (len < 6) return;
  const sh = 4.2, e = 0.14, lobby = o.lobby === s;
  const bays = Math.max(1, Math.round(len / dr.range(5.2, 7.4))), bw = len / bays, uo = dr.int(0, 60);
  const pc = mulc(tint, 0.62, 0.05);
  const seed = (1 + dr.int(0, 250)) / 255;
  const { blk, id: did } = shopDistrict(o);
  const mix = SHOP_MIX[did === 'DOCKS' ? 'IRONSIDE' : did] || SHOP_MIX.OTHER;
  // (these r draws mirror the old generator so the rest of each block keeps its layout)
  let sign = null, aw = null;
  if (o.sign !== false && r.chance(0.75)) { const sw = Math.min(len - 2, r.range(5, 8.5)), name = o.signName || r.pick(GENERIC_SIGNS), off = r.range(-(len - sw) / 2, (len - sw) / 2) * 0.6; sign = { sw, t: len / 2 + off, name }; }
  if (o.awning !== false && r.chance(0.5)) aw = lin(r.pick(AWNING), 1.2);
  if (lobby) {
    const lst = STYLE.glass, lb = Math.max(2, Math.round(len / 1.6));
    b.setAux(seed, len / lb, sh, 1);
    oquad(b, 'glass', g, 0, len, e, y0, y0 + sh, lin(0x6f8ea8, lst.mul), [0, 0, lb / 8, 1 / 8]);
    b.clearAux();
  }
  // which business is behind each bay: the big sign names one of them, the rest come from the district's mix
  const plan = [];
  const signBay = sign ? clamp(Math.floor(sign.t / bw), 0, bays - 1) : -1;
  const closedP = did === 'NARROWS' ? 0.16 : did === 'IRONSIDE' || did === 'DOCKS' ? 0.2 : 0.07;
  for (let k = 0; k < bays; k++) {
    if (o.single) { plan.push({ kind: o.shopKind || 'store', name: o.shopName || '', door: 0, closed: false }); continue; }
    let kind, name;
    if (k === signBay && SIGN_KIND[sign.name]) { kind = SIGN_KIND[sign.name]; name = sign.name; }
    else { kind = dr.pick(mix); name = dr.pick(SHOP_NAMES[kind]); }
    const closed = k !== signBay && dr.chance(closedP);
    plan.push({ kind, name, door: closed ? 3 : (dr.chance(0.5) ? 1 : 2), closed });
  }
  if (!lobby) {
    for (let k = 0; k < bays; k++) {
      const pk = plan[k], code = (o.single ? 1 : 0) + pk.door * 2 + (SHOP_KIND[pk.kind] ?? 0) * 8;
      b.setAux(seed, bw, sh, code);
      oquad(b, 'storefront', g, k * bw, (k + 1) * bw, e, y0, y0 + sh, tint, [uo + k, 0, uo + k + 1, 1]);
    }
    b.clearAux();
  }
  const f3 = FRONT3(g);
  for (let k = 0; k <= bays; k++) obox(b, 'concrete', g, k * bw - 0.24, k * bw + 0.24, 0, 0.36, y0, y0 + sh + 0.02, pc, false, 3, f3);
  obox(b, 'concrete', g, -0.12, len + 0.12, 0, 0.44, y0 + sh, y0 + sh + 0.24, mulc(pc, 1.15), false, 3, { sides: FRONT3(g).sides, bottom: true });
  if (sign && !lobby) signBoard(b, g, sign.name, sign.t, y0 + sh + 0.36, sign.sw, dr);
  if (lobby) { const mid = Math.floor(bays / 2); entrance(b, g, (mid + 0.5) * bw, bw - 0.5, sh, y0, tint, dr, true, 0.2); registerEntrance({ kind: 'lobby', grand: true, style: o.style, x: +PX(g, (mid + 0.5) * bw, 0.4).toFixed(2), z: +PZ(g, (mid + 0.5) * bw, 0.4).toFixed(2), dirX: g.dx, dirZ: g.dz, w: 2.8, district: did, buildingRect: { x0: o.x0, z0: o.z0, x1: o.x1, z1: o.z1 }, h: o.h, y: y0 }); return; }
  const fc = lin(dr.pick([0x1c1d20, 0x2a2622, 0x3a3e44, 0x14161a]), 1.1), sc = lin(0xb8b6b0, 1.2);
  for (let k = 0; k < bays; k++) {
    const t0 = k * bw, tc = t0 + bw / 2, pk = plan[k];
    if (aw ? dr.chance(0.75) : (o.awning !== false && dr.chance(0.22))) awning(b, g, t0 + 0.3, t0 + bw - 0.3, y0, aw || lin(dr.pick(AWNING), 1.2), dr);
    // a sign over every open shop the big sign doesn't already name (a blade sign where there is no room)
    if (o.sign !== false && !pk.closed && k !== signBay) {
      const sw = Math.min(bw - 1.2, dr.range(2.8, 4.2));
      if (sw > 2 && (!sign || Math.abs(tc - sign.t) > (sw + sign.sw) / 2 + 0.4)) signBoard(b, g, pk.name, tc, y0 + sh + 0.36, sw, dr);
      else if (sign && dr.chance(0.6)) bladeNeon(b, g, t0 + 0.5, y0 + 2.95, y0 + 3.75, dr.pick(NEON), dr);
    }
    if (o.sign !== false && dr.chance(0.1)) bladeNeon(b, g, t0 + 0.02, y0 + 2.95, y0 + 3.75, dr.pick(NEON), dr);
    if (dr.chance(0.3)) G.props.addGlow(PX(g, tc, 0.7), y0 + 3.2, PZ(g, tc, 0.7), dr.chance(0.7) ? 0xffe2b8 : 0xdcecff, 4.5);
    if (o.single || pk.closed) continue;
    // the door: a metal frame standing proud of the glass, a header and a worn concrete threshold
    const d0 = pk.door === 1 ? t0 + 0.3 : t0 + bw - 0.3 - 1.1, d1 = d0 + 1.1, dt = (d0 + d1) / 2;
    if (G.quality.level >= 2 || G.quality.handheld) {
      obox(b, 'flat', g, d0 - 0.07, d0 + 0.02, e, e + 0.1, y0, y0 + 2.46, fc, false, 4, FRONT3(g));
      obox(b, 'flat', g, d1 - 0.02, d1 + 0.07, e, e + 0.1, y0, y0 + 2.46, fc, false, 4, FRONT3(g));
      obox(b, 'flat', g, d0 - 0.07, d1 + 0.07, e, e + 0.12, y0 + 2.4, y0 + 2.52, fc, false, 4, { sides: FRONT3(g).sides, bottom: true });
      obox(b, 'concrete', g, d0 - 0.12, d1 + 0.12, 0, 0.42, y0 - 0.04, y0 + 0.045, sc, false, 2, { sides: FRONT3(g).sides });
    } else {
      oquad(b, 'flat', g, d0 - 0.07, d0 + 0.02, e + 0.1, y0, y0 + 2.46, fc); oquad(b, 'flat', g, d1 - 0.02, d1 + 0.07, e + 0.1, y0, y0 + 2.46, fc);
      oquad(b, 'flat', g, d0 - 0.07, d1 + 0.07, e + 0.12, y0 + 2.4, y0 + 2.52, fc);
      obox(b, 'concrete', g, d0 - 0.12, d1 + 0.12, 0, 0.42, y0 - 0.04, y0 + 0.045, sc, false, 2, { sides: FRONT3(g).sides[0] });
    }
    const ex = PX(g, dt, e), ez = PZ(g, dt, e);
    // a chalkboard on the pavement beside the door, tables outside the cafés and bars, blade neon in the Narrows and on the beach
    const side = pk.door === 1 ? d1 + 0.9 : d0 - 0.9, yawOut = Math.atan2(g.dx, g.dz);
    if (dr.chance(AFRAME[pk.kind] ?? 0.15)) G.props.add('aframe', PX(g, side, 1.35), PZ(g, side, 1.35), yawOut + dr.range(-0.25, 0.25));
    if ((pk.kind === 'cafe' || pk.kind === 'restaurant' || pk.kind === 'bar') && dr.chance(0.55)) { const tt = pk.door === 1 ? t0 + bw * 0.72 : t0 + bw * 0.28; G.props.add('cafeTable', PX(g, tt, 2.0), PZ(g, tt, 2.0), yawOut + Math.PI / 2 + dr.range(-0.3, 0.3)); }
    if ((did === 'NARROWS' || did === 'AZURE') && dr.chance(0.3)) { const nc = dr.pick(NEON), t = pk.door === 1 ? t0 + bw - 0.35 : t0 + 0.35; bladeNeon(b, g, t, y0 + 3.0, y0 + 3.9, nc, dr); G.props.addGlow(PX(g, t, 0.9), y0 + 3.45, PZ(g, t, 0.9), 0xffffff, 2.5); }
    registerShop({
      id: 'shop_' + (blk ? blk.bi + '_' + blk.bj : 'x') + '_' + Math.round(o.x0) + '_' + Math.round(o.z0) + '_' + s + k,
      x: +ex.toFixed(2), z: +ez.toFixed(2), dirX: g.dx, dirZ: g.dz, w: +bw.toFixed(2), kind: pk.kind, name: pk.name, district: did,
      buildingRect: { x0: o.x0, z0: o.z0, x1: o.x1, z1: o.z1 }, alley: null, y: y0,
      bay: { x0: +PX(g, t0, e).toFixed(2), z0: +PZ(g, t0, e).toFixed(2), x1: +PX(g, t0 + bw, e).toFixed(2), z1: +PZ(g, t0 + bw, e).toFixed(2) },
    }, blk);
  }
}
ctx.shopfront = shopfront;

// Iron fire escape hung on face g, centred at t.
function fireEscape(b, g, t, y0, floors, cellH) {
  const hw = 1.7, out = 1.05;
  for (let f = 1; f < floors; f++) {
    const y = y0 + f * cellH + 0.55;
    obox(b, 'flat', g, t - hw, t + hw, 0.02, out, y - 0.07, y, IRON, true);
    orib(b, g, t - hw, out, y + 1.0, t + hw, out, y + 1.0, 0.07); orib(b, g, t - hw, out, y + 0.55, t + hw, out, y + 0.55, 0.05);
    for (const tt of [t - hw, t + hw]) { orib(b, g, tt, 0.02, y + 1.0, tt, out, y + 1.0, 0.07); oquad(b, 'flat2', g, tt - 0.035, tt + 0.035, out, y, y + 1.0, IRON); }
    if (f < floors - 1) { orib(b, g, t + hw * 0.55, 0.3, y + 0.3, t - hw * 0.55, 0.3, y + cellH + 0.3, 0.32); orib(b, g, t + hw * 0.55, 0.8, y + 0.3, t - hw * 0.55, 0.8, y + cellH + 0.3, 0.32); }
  }
  const y1 = y0 + cellH + 0.55;
  for (const tt of [t - hw * 0.7 - 0.2, t - hw * 0.7 + 0.2]) oquad(b, 'flat2', g, tt - 0.03, tt + 0.03, 0.55, y0 + 2.6, y1, IRON);
}
// Continuous balconies on face g: slab plus a solid or glass front.
function balconies(b, g, y0, floors, cellH, tint, glass, m = 0.9) {
  const rc = glass ? [0.34, 0.42, 0.48] : mulc(tint, 1.06, 0.02), sc = mulc(tint, 0.9), f3 = FRONT3(g);
  for (let f = 1; f < floors; f++) {
    const y = y0 + f * cellH;
    obox(b, 'flat', g, m, g.len - m, 0, 1.25, y - 0.14, y, sc, false, 4, { sides: f3.sides, bottom: true });
    oquad(b, glass ? 'shiny' : 'flat2', g, m, g.len - m, 1.22, y, y + 1.0, rc);
  }
}
ctx.fireEscape = fireEscape; ctx.balconies = balconies; ctx.entrance = entrance;

// Roof edge treatment. Returns the parapet thickness used (0 = none) so the roof surface can sit inside it.
function crown(b, st, o, y1, tint, dr) {
  const { x0, z0, x1, z1 } = o, w = x1 - x0, d = z1 - z0, kind = st.crown;
  if (w < 4.5 || d < 4.5 || kind === 'none') return 0;
  const tcol = mulc(tint, 0.82);
  // parapet as a hollow ring: outer faces, inner faces, coping
  const par = (h, t, col, mat = 'concrete') => {
    const ya = y1, yb = y1 + h, oo = { x0, z0, x1, z1 }, i = { x0: x0 + t, z0: z0 + t, x1: x1 - t, z1: z1 - t };
    for (const s of 'nsew') { const g = sideGeom(oo, s); oquad(b, mat, g, 0, g.len, 0, ya, yb, col); }
    b.wall(mat, i.x1, i.z1, i.x0, i.z1, ya, yb, 4, 4, col); b.wall(mat, i.x0, i.z0, i.x1, i.z0, ya, yb, 4, 4, col); b.wall(mat, i.x1, i.z0, i.x1, i.z1, ya, yb, 4, 4, col); b.wall(mat, i.x0, i.z1, i.x0, i.z0, ya, yb, 4, 4, col);
    b.flat(mat, x0, z0, x1, z0 + t, yb, 4, col); b.flat(mat, x0, z1 - t, x1, z1, yb, 4, col); b.flat(mat, x0, z0 + t, x0 + t, z1 - t, yb, 4, col); b.flat(mat, x1 - t, z0 + t, x1, z1 - t, yb, 4, col);
  };
  if (kind === 'cornice') {
    const col = dr.chance(0.5) ? STONE : tcol;
    b.box('concrete', x0 - 0.18, y1 - 0.85, z0 - 0.18, x1 + 0.18, y1 - 0.5, z1 + 0.18, { col: mulc(col, 0.92), tileW: 3, tileH: 3, noTop: true, bottom: true });
    b.slab('concrete', x0 - 0.4, y1 - 0.5, z0 - 0.4, x1 + 0.4, y1 - 0.14, z1 + 0.4, col, 3);
    par(dr.range(0.5, 0.9), 0.34, col); return 0.34;
  }
  if (kind === 'slab') { b.slab('concrete', x0 - 0.22, y1 - 0.3, z0 - 0.22, x1 + 0.22, y1, z1 + 0.22, STONE, 3); par(dr.range(0.7, 1.1), 0.3, tcol); return 0.3; }
  if (kind === 'screen') { par(dr.range(1.0, 1.8), 0.25, lin(0x3a3e44), 'metal'); return 0.25; }
  if (kind === 'gutter') { b.slab('metal', x0 - 0.12, y1 - 0.16, z0 - 0.12, x1 + 0.12, y1 + 0.1, z1 + 0.12, lin(0x4a4e54), 3); return 0; }
  if (kind === 'deco') {
    b.slab('concrete', x0 - 0.2, y1 - 0.26, z0 - 0.2, x1 + 0.2, y1, z1 + 0.2, lin(0xfaf6ee, 1.3), 3);
    par(0.8, 0.3, tcol);
    // stepped centrepiece and coloured fins on the faces that look onto a street
    const ac = lin(dr.pick([0xf08a7a, 0x6ad0c8, 0xf0c060, 0xf4a0c0, 0x8ab8f0]), 1.3);
    for (const s of (o.edge || '')) {
      const g = sideGeom(o, s); if (g.len < 9) continue;
      const tc = g.len / 2, hw = Math.min(g.len * 0.22, 4.5);
      obox(b, 'concrete', g, tc - hw, tc + hw, -0.3, 0.06, y1, y1 + 1.5, tcol); obox(b, 'concrete', g, tc - hw * 0.6, tc + hw * 0.6, -0.3, 0.1, y1 + 1.5, y1 + 2.3, tcol); obox(b, 'concrete', g, tc - hw * 0.25, tc + hw * 0.25, -0.3, 0.14, y1 + 2.3, y1 + 3.0, tcol);
      for (const k of [-1, 0, 1]) obox(b, 'flat', g, tc + k * hw * 0.42 - 0.09, tc + k * hw * 0.42 + 0.09, 0, 0.3, y1 - Math.min(o.h - 4.6, 7), y1 + 2.0 + (k === 0 ? 1.4 : 0), ac);
    }
    return 0.3;
  }
  return 0;
}

function roofClutter(b, o, y1, r, dr, inset) {
  // (draw order mirrors the old generator)
  const n = r.int(1, 3 + Math.floor((o.x1 - o.x0) * (o.z1 - o.z0) / 300));
  for (let i = 0; i < n; i++) {
    const cx = r.range(o.x0 + 2.5, o.x1 - 2.5), cz = r.range(o.z0 + 2.5, o.z1 - 2.5), t = r.next();
    if (t < 0.5) {
      const sx = r.range(1, 2.2), sz = r.range(1, 2.2), hh = r.range(0.8, 1.8);
      b.box('metal', cx - sx, y1 + 0.12, cz - sz, cx + sx, y1 + hh, cz + sz, { col: lin(0x9a9ea4, 1.2), tileW: 3, tileH: 3 });
      b.cyl('flat', cx, cz, Math.min(sx, sz) * 0.62, Math.min(sx, sz) * 0.62, y1 + hh, y1 + hh + 0.07, 6, lin(0x2a2c30));
    } else if (t < 0.75) {
      b.box('concrete', cx - 1.6, y1, cz - 1.6, cx + 1.6, y1 + 2.8, cz + 1.6, { col: lin(0xa8a8a4), tileW: 4, tileH: 4 });
      b.quad('flat', cx - 0.5, y1, cz + 1.62, cx + 0.5, y1, cz + 1.62, cx + 0.5, y1 + 2.1, cz + 1.62, cx - 0.5, y1 + 2.1, cz + 1.62, 0, 0, 1, 0, 0, 1, 1, 0.12, 0.13, 0.15);
    } else if (t < 0.9 && o.h < 60) {
      b.cyl('wood', cx, cz, 1.4, 1.4, y1 + 1.6, y1 + 4.2, 8, lin(0x8a6a4a, 1.2)); b.cyl('wood', cx, cz, 1.5, 0.1, y1 + 4.2, y1 + 5.0, 8, lin(0x5a4a3a));
      for (const [ox, oz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) b.beam('flat', cx + ox, y1, cz + oz, cx + ox, y1 + 1.6, cz + oz, 0.15, lin(0x3a3a3a));
    } else { const hh = r.range(4, 9), ac = lin(0x5a5a5e); b.beam('flat', cx, y1, cz, cx, y1 + hh, cz, 0.12, ac); b.beam('flat', cx - 0.8, y1 + hh * 0.7, cz, cx + 0.8, y1 + hh * 0.7, cz, 0.06, ac); b.beam('flat', cx, y1 + hh * 0.85, cz - 0.5, cx, y1 + hh * 0.85, cz + 0.5, 0.06, ac); }
  }
  // extra small plant: vents, pipe runs, skylights, solar arrays
  const x0 = o.x0 + inset + 0.8, x1 = o.x1 - inset - 0.8, z0 = o.z0 + inset + 0.8, z1 = o.z1 - inset - 0.8;
  if (x1 - x0 < 3 || z1 - z0 < 3) return;
  const m = dr.int(0, 2);
  for (let i = 0; i < m; i++) { const vx = dr.range(x0, x1), vz = dr.range(z0, z1); b.cyl('metal', vx, vz, 0.22, 0.22, y1, y1 + dr.range(0.5, 1.0), 5, lin(0xb0b4b8, 1.2), 2, 2); }
  if (dr.chance(0.4)) { const pz = dr.range(z0, z1); b.box('metal', x0, y1 + 0.12, pz - 0.12, x1, y1 + 0.36, pz + 0.12, { col: lin(0x8a8e94, 1.1), tileW: 3, tileH: 3 }); }
  if (dr.chance(0.22) && x1 - x0 > 7 && z1 - z0 > 4) { const sz = dr.range(z0, z1 - 2.4), nn = Math.min(6, Math.floor((x1 - x0) / 1.25)); for (let k = 0; k < nn; k++) { const sx = x0 + k * 1.25; b.slope('shiny', sx, y1 + 0.25, sz + 2.0, sx + 1.1, y1 + 0.25, sz + 2.0, sx + 1.1, y1 + 1.1, sz, sx, y1 + 1.1, sz, [0.05, 0.08, 0.2]); } }
  if (dr.chance(0.18) && x1 - x0 > 4 && z1 - z0 > 3) { const sx = dr.range(x0, x1 - 3), sz = dr.range(z0, z1 - 1.6); b.box('shiny', sx, y1, sz, sx + 3, y1 + 0.3, sz + 1.6, { col: [0.25, 0.32, 0.38] }); }
}

// Generic building. o: {x0,z0,x1,z1,h,style,tint,y0,shop:'nsew',edge:'nsew',sign,awning,roof,collide,r,variant,lobby,single,door,dress}
function building(o) {
  const st = STYLE[o.style] || STYLE.office, r = o.r;
  const y0 = o.y0 ?? CURB, y1 = y0 + o.h;
  const b = B((o.x0 + o.x1) / 2, (o.z0 + o.z1) / 2);
  const tint = lin(o.tint ?? r.pick(st.tints), st.mul);
  const u1 = r.int(0, 7), u2 = r.int(0, 7);
  const dr = new RNG(hash2((o.x0 * 7 + y0 * 3) | 0, (o.z0 * 5 + o.h) | 0) + u1 * 8 + u2);
  const seed = (1 + ((u1 * 8 + u2 + dr.int(0, 180)) % 250)) / 255;
  const variant = o.variant ?? dr.pick(st.variants);
  const roofCol = lin(o.roofTint ?? ROOF_COLS[hash2((o.x0 * 3) | 0, (o.z1 * 7) | 0) % ROOF_COLS.length], 1.3);
  const w = o.x1 - o.x0, d = o.z1 - o.z0;
  const F = facadeWalls(b, st, o.x0, o.z0, o.x1, o.z1, y0, y1, tint, seed, variant);
  const bcol = o.collide !== false ? G.col.addBox(o.x0, o.z0, o.x1, o.z1, 0, y1) : null;
  if (o.rect !== false) world.buildingRects.push({ x0: o.x0, z0: o.z0, x1: o.x1, z1: o.z1, h: o.h, block: o.block, col: bcol, y1, style: o.style });
  const edge = o.edge ?? o.shop ?? '';
  // ground-floor shops
  if (o.shop) { r.int(0, 3); for (const s of o.shop) shopfront(b, o, st, s, y0, r, dr, tint); }
  // roof
  const hasRoof = o.roof !== false;
  const inset = hasRoof ? crown(b, st, { ...o, edge }, y1, tint, dr) : 0;
  b.flat('roof', o.x0 + inset, o.z0 + inset, o.x1 - inset, o.z1 - inset, y1, 8, roofCol);
  if (hasRoof && w > 8 && d > 8) roofClutter(b, o, y1, r, dr, inset);
  // dressing that depends on the style: plinth, fire escapes, balconies, a street door
  if (o.dress !== false && y0 < 1 && o.h >= 5.5) {
    let door = o.door === false, esc = false, balc = 0;
    for (const s of edge) {
      const g = sideGeom(o, s), fs = F[s]; if (!fs || g.len < 7) continue;
      const shop = !!(o.shop && o.shop.includes(s));
      if (st.escape && !esc && F.floors >= 3 && F.floors <= 8 && dr.chance(st.escape)) { const bay = dr.int(0, fs.bays - 1); fireEscape(b, g, clamp((bay + 0.5) * fs.cellW, 2, g.len - 2), y0, F.floors, F.cellH); esc = true; }
      else if (st.balcony && o.balcony !== false && balc < 2 && F.floors >= 3 && F.floors <= 16 && dr.chance(st.balcony)) { balconies(b, g, y0 + (shop ? F.cellH : 0), F.floors - (shop ? 1 : 0), F.cellH, tint, st.mat === 'deco' && dr.chance(0.6)); balc++; }
      if (!shop && !door && dr.chance(0.8)) { const bay = Math.floor(fs.bays / 2); entrance(b, g, (bay + 0.5) * fs.cellW, fs.cellW, F.cellH, y0, tint, dr, false); door = true; registerEntrance({ kind: 'street', style: o.style, x: +PX(g, (bay + 0.5) * fs.cellW, 0.2).toFixed(2), z: +PZ(g, (bay + 0.5) * fs.cellW, 0.2).toFixed(2), dirX: g.dx, dirZ: g.dz, w: 1.9, district: shopDistrict(o).id, buildingRect: { x0: o.x0, z0: o.z0, x1: o.x1, z1: o.z1 }, h: o.h, floors: F.floors, y: y0 }); }
    }
  }
  return { y1, tint, F, dr, seed, variant };
}
ctx.building = building;

// Entrance for enterable buildings: stone portal, glass doors, a lit transom.
function doorway(p, w = 1.9, h = 2.5) {
  const b = B(p.door.x, p.door.z), dx = p.dir.x, dz = p.dir.z;
  const g = { ax: p.door.x, az: p.door.z, tx: dz, tz: -dx, dx, dz, len: 0 };
  const big = w > 3;
  // a stone portal round an open doorway; the doors are a pane of the glass facade material, which gives way to the place's
  // room behind when it is built in place (world/inworld.js facade holes, game/inpoi.js)
  const pc = lin(big ? 0x2a2e36 : 0x4a4e56, 1.2);
  obox(b, 'concrete', g, -w / 2 - 0.45, -w / 2, 0.1, 0.4, CURB, CURB + h + 0.62, pc, false, 3); obox(b, 'concrete', g, w / 2, w / 2 + 0.45, 0.1, 0.4, CURB, CURB + h + 0.62, pc, false, 3);
  obox(b, 'concrete', g, -w / 2, w / 2, 0.1, 0.4, CURB + h, CURB + h + 0.62, pc, false, 3, { sides: FRONT3(g).sides, bottom: true });
  b.setAux(0.61, w, h, 1); oquad(b, 'glass', g, -w / 2, w / 2, 0.3, CURB, CURB + h, lin(0x3a4a58, 1.1), [0, 0, 1 / 8, 1 / 8]); b.clearAux();
  const n = big ? 4 : 2, lw = w / n;
  for (let k = 0; k < n; k++) { const t0 = -w / 2 + k * lw; const ht = k % 2 ? t0 + 0.14 : t0 + lw - 0.14; obox(b, 'shiny', g, ht - 0.02, ht + 0.02, 0.3, 0.36, CURB + 0.9, CURB + 1.5, [1.2, 1.1, 0.8]); }
  oquad(b, 'nightglow', g, -w / 2, w / 2, 0.42, CURB + h, CURB + h + 0.22, [2.2, 1.9, 1.3]);
  G.props.addGlow(PX(g, 0, 0.7), CURB + h + 0.3, PZ(g, 0, 0.7), 0xffe2b0, 3.5);
}
ctx.doorway = doorway;

// ------------------------------------------------------------------ roads
function roadQuad(mat, sx, sz, ex, ez, hw, vS, vE, y = 0) {
  const dx = ex - sx, dz = ez - sz, len = Math.hypot(dx, dz); if (len < 0.01) return;
  const lx = dz / len * hw, lz = -dx / len * hw; // left
  B((sx + ex) / 2, (sz + ez) / 2).quad(mat, sx + lx, y, sz + lz, sx - lx, y, sz - lz, ex - lx, y, ez - lz, ex + lx, y, ez + lz, 0, 1, 0, 0, vS, 1, vE);
}
ctx.roadQuad = roadQuad;
// A flat decal from the atlas (see textures.js DECAL). rot turns it about the vertical; its local +z runs along (sin rot, cos rot).
function decal(x, z, sx, sz, rot, idx, y = 0.012, col = WHITE) {
  const c = Math.cos(rot), s = Math.sin(rot), hx = sx / 2, hz = sz / 2;
  const P = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];
  const [ax, az] = P(-hx, hz), [bx, bz] = P(hx, hz), [cx, cz] = P(hx, -hz), [dx, dz] = P(-hx, -hz);
  const u0 = (idx % 4) / 4, v0 = 1 - (Math.floor(idx / 4) + 1) / 4;
  B(x, z).quad('decal', ax, y, az, bx, y, bz, cx, y, cz, dx, y, dz, 0, 1, 0, u0, v0, u0 + 0.25, v0 + 0.25, col[0], col[1], col[2]);
}
ctx.decal = decal;
function roadSegment(ax, az, bx, bz, cls, capA, capB, altA, altB, rr) {
  const hw = ROAD_W[cls] / 2, len = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / len, uz = (bz - az) / len;
  const CAP = 9;
  let s = 0, e = len;
  if (capA && len > 2 * CAP + 6) { roadQuad((altA ? 'capb' : 'cap') + cls, ax + ux * CAP, az + uz * CAP, ax, az, hw, 1, 0); s = CAP; }
  if (capB && len > 2 * CAP + 6) { roadQuad((altB ? 'capb' : 'cap') + cls, bx - ux * CAP, bz - uz * CAP, bx, bz, hw, 1, 0); e = len - CAP; }
  // split long runs so they land in the right chunk
  const parts = Math.max(1, Math.round((e - s) / 48));
  for (let k = 0; k < parts; k++) {
    const t0 = s + (e - s) * k / parts, t1 = s + (e - s) * (k + 1) / parts;
    roadQuad('road' + cls, ax + ux * t0, az + uz * t0, ax + ux * t1, az + uz * t1, hw, t0 / 12, t1 / 12);
  }
  // wear and ironwork: manholes, drains, stains, patches, skid marks, litter
  const rot = Math.atan2(ux, uz), at = (t, lat) => [ax + ux * t + uz * lat, az + uz * t - ux * lat];
  const d = M.districtAt((ax + bx) / 2, (az + bz) / 2), did = d ? d.id : '';
  for (let t = rr.range(12, 30); t < len - 12; t += rr.range(34, 70)) { const [x, z] = at(t, rr.range(-hw * 0.6, hw * 0.6)); decal(x, z, 1.15, 1.15, rr.next() * 6.28, rr.chance(0.8) ? DECAL.manhole : DECAL.cover); }
  for (let t = rr.range(10, 22); t < len - 10; t += rr.range(30, 55)) for (const sg of [-1, 1]) if (rr.chance(0.7)) { const [x, z] = at(t, sg * (hw - 0.34)); decal(x, z, 1.1, 1.1, rot + Math.PI / 2, DECAL.grate); }
  const n = Math.round(len / 13);
  for (let k = 0; k < n; k++) {
    const t = rr.range(s + 1, e - 1), lat = rr.range(-hw + 1.2, hw - 1.2), roll = rr.next(), [x, z] = at(t, lat);
    if (roll < 0.26) { const q = rr.range(1.6, 3.2); decal(x, z, q, q, rr.next() * 6.28, DECAL.oil); }
    else if (roll < 0.44) decal(x, z, rr.range(2, 4.2), rr.range(1.6, 3), rot + (rr.chance(0.5) ? Math.PI / 2 : 0), DECAL.patch);
    else if (roll < 0.62) { const q = rr.range(2.6, 5); decal(x, z, q, q, rr.next() * 6.28, DECAL.cracks); }
    else if (roll < 0.76) { const q = rr.range(3, 6); decal(x, z, q, q, rr.next() * 6.28, DECAL.tar); }
    else if (roll < 0.88) { const q = rr.range(2, 4.5); decal(x, z, q, q, rr.next() * 6.28, DECAL.stain); }
    else decal(x, z, 1.9, rr.range(5, 9), rot + (rr.chance(0.5) ? Math.PI : 0) + rr.range(-0.12, 0.12), DECAL.skid);
  }
  const lit = did === 'NARROWS' || did === 'IRONSIDE' || did === 'DOCKS' ? 0.6 : did === 'MIDTOWN' ? 0.25 : 0, leaf = did === 'VISTA' || did === 'EASTBROOK' ? 0.5 : did === 'AZURE' ? 0.15 : 0;
  for (let t = rr.range(4, 12); t < len - 4; t += rr.range(9, 22)) {
    const sg = rr.sign(), [x, z] = at(t, sg * (hw - rr.range(0.5, 1.1))), roll = rr.next();
    if (roll < lit) decal(x, z, 1.6, 1.6, rr.next() * 6.28, DECAL.litter); else if (roll < lit + leaf) decal(x, z, 1.8, 1.8, rr.next() * 6.28, DECAL.leaves);
  }
}
function buildRoads() {
  const alt = (n) => (hash2(n.i * 3 + 1, n.j * 5 + 2) % 3) === 0;
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
    const n = M.getNode(i, j), rr = new RNG(hash2(i * 31 + 7, j * 17 + 3));
    if (M.segV(i, j)) {
      const n2 = M.getNode(i, j + 1);
      if (i === 13 && j >= 19 && j <= 21) { /* bridge deck built in landmarks */ }
      else roadSegment(i * PITCH, j * PITCH + n.hwH, i * PITCH, (j + 1) * PITCH - n2.hwH, M.V_CLASS[i], n.isX, n2.isX, alt(n), alt(n2), rr);
    }
    if (M.segH(i, j)) {
      const n2 = M.getNode(i + 1, j);
      roadSegment(i * PITCH + n.hwV, j * PITCH, (i + 1) * PITCH - n2.hwV, j * PITCH, M.H_CLASS[j], n.isX, n2.isX, alt(n), alt(n2), rr);
    }
    if (n && n.isX) {
      B(n.x, n.z).flat('asphalt', n.x - n.hwV, n.z - n.hwH, n.x + n.hwV, n.z + n.hwH, 0, 8);
      if (rr.chance(0.6)) decal(n.x + rr.range(-2, 2), n.z + rr.range(-2, 2), 1.15, 1.15, rr.next() * 6.28, DECAL.manhole);
      if (rr.chance(0.5)) { const q = rr.range(4, 7); decal(n.x + rr.range(-2, 2), n.z + rr.range(-2, 2), q, q, rr.next() * 6.28, DECAL.cracks); }
      // tactile pads on the sidewalk corners
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const px = n.x + sx * (n.hwV + 0.85), pz = n.z + sz * (n.hwH + 0.85); if (Math.abs(M.groundHeight(px, pz) - CURB) < 0.02 && px > M.MAIN.x0 + 1 && px < M.MAIN.x1 - 1 && pz > M.MAIN.z0 + 1 && pz < M.MAIN.z1 - 1) decal(px, pz, 1.25, 1.25, 0, DECAL.tactile, CURB + 0.012); }
    }
  }
}

// street lamps, signals and sidewalk clutter around a block
function blockStreetFurniture(b, r) {
  const d = b.district.id;
  const lampType = (d === 'VISTA' || d === 'AZURE') ? 'lampDeco' : 'lamp';
  const edge = 0.9;
  const treeType = d === 'AZURE' ? 'palm' : d === 'VISTA' || d === 'EASTBROOK' ? 'tree' : d === 'CROWN' || d === 'MIDTOWN' ? 'tree2' : null;
  const sides = [
    { ax: b.x0, az: b.z0 + edge, bx: b.x1, bz: b.z0 + edge, yaw: Math.PI, nx: 0, nz: -1 }, // north edge, lamp arm points north (toward road)
    { ax: b.x0, az: b.z1 - edge, bx: b.x1, bz: b.z1 - edge, yaw: 0, nx: 0, nz: 1 },
    { ax: b.x0 + edge, az: b.z0, bx: b.x0 + edge, bz: b.z1, yaw: -Math.PI / 2, nx: -1, nz: 0 },
    { ax: b.x1 - edge, az: b.z0, bx: b.x1 - edge, bz: b.z1, yaw: Math.PI / 2, nx: 1, nz: 0 },
  ];
  const used = [], bd = B((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2);
  for (const s of sides) {
    const len = Math.hypot(s.bx - s.ax, s.bz - s.az), n = Math.max(2, Math.round(len / 40));
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n, x = s.ax + (s.bx - s.ax) * t, z = s.az + (s.bz - s.az) * t;
      if (nearDoor(b, x, z, 3)) continue;
      G.props.add(lampType, x, z, s.yaw); used.push(x, z);
      // clutter between lamps
      const t2 = (k + 0.5 + r.range(0.25, 0.75)) / n; if (t2 >= 0.97) continue;
      const cx = s.ax + (s.bx - s.ax) * t2, cz = s.az + (s.bz - s.az) * t2;
      if (nearDoor(b, cx, cz, 3.5)) continue;
      const roll = r.next(); used.push(cx, cz);
      if (treeType && roll < 0.42) { G.props.add(treeType, cx - s.nx * 0.3, cz - s.nz * 0.3, r.range(0, 6.28), r.range(0.8, 1.15)); if (d !== 'VISTA' && d !== 'EASTBROOK') { const tx = cx - s.nx * 0.3, tz = cz - s.nz * 0.3; bd.flat('concreteOv', tx - 0.75, tz - 0.75, tx + 0.75, tz + 0.75, CURB + 0.006, 1.5, lin(0x3a3028)); } }
      else if (roll < 0.52) G.props.add('trash', cx, cz, 0);
      else if (roll < 0.6) { G.props.add('hydrant', cx, cz, s.yaw); const hx = cx + s.nx * 0.8, hz = cz + s.nz * 0.8, al = s.nx ? 0 : 1.6, ac = s.nx ? 1.6 : 0; bd.flat('paint', hx - Math.max(al, 0.1), hz - Math.max(ac, 0.1), hx + Math.max(al, 0.1), hz + Math.max(ac, 0.1), CURB + 0.008, 1, lin(0xb8261c)); }
      else if (roll < 0.66 && d !== 'VISTA') G.props.add('newsbox', cx, cz, s.yaw);
      else if (roll < 0.72) G.props.add('mailbox', cx, cz, s.yaw);
      else if (roll < 0.78 && (d === 'MIDTOWN' || d === 'CROWN' || d === 'AZURE')) { if (!nearShop(b, cx - s.nx * 1.6, cz - s.nz * 1.6, 1.4)) G.props.add('bench', cx - s.nx * 1.6, cz - s.nz * 1.6, s.yaw); }
      else if (roll < 0.83 && d !== 'VISTA' && d !== 'EASTBROOK') G.props.add('meter', cx, cz, s.yaw);
      else if (roll < 0.86 && d !== 'VISTA') { if (!nearShop(b, cx - s.nx * 1.4, cz - s.nz * 1.4, 1.2)) G.props.add('phone', cx - s.nx * 1.4, cz - s.nz * 1.4, s.yaw); }
      else if (roll < 0.9 && (d === 'MIDTOWN' || d === 'NARROWS' || d === 'CROWN') && !nearShop(b, cx - s.nx * 1.7, cz - s.nz * 1.7, 2.2)) { G.props.add('busstop', cx - s.nx * 1.7, cz - s.nz * 1.7, s.yaw); decal(cx + s.nx * 3.0, cz + s.nz * 3.0, 2.2, 2.2, s.nx ? Math.PI / 2 : 0, DECAL.bus); }
    }
  }
  streetExtras(b, sides, used, bd);
}
// is (x,z) in the way of a shop door? (within rad of the 2.6 m path straight out of it)
function nearShop(b, x, z, rad = 1.1) {
  if (!b.shopDoors) return false;
  for (const d of b.shopDoors) { const dx = x - d.x, dz = z - d.z, t = clamp(dx * d.dirX + dz * d.dirZ, 0, 2.6), px = dx - d.dirX * t, pz = dz - d.dirZ * t; if (px * px + pz * pz < rad * rad) return true; }
  return false;
}
function nearDoor(b, x, z, rad) {
  for (const p of b.lots) if (Math.abs(p.door.x - x) < rad + 1 && Math.abs(p.door.z - z) < rad + 1) return true;
  return false;
}
// Second pass of street furniture with its own random stream: curb stones, bollards, racks, planters, café tables, carts,
// scaffolding, street signs, utility poles and their wires.
function streetExtras(b, sides, used, bd) {
  const d = b.district.id, dr = new RNG(hash2(b.bi * 13 + 5, b.bj * 29 + 11));
  const free = (x, z, rad = 1.7) => { for (let i = 0; i < used.length; i += 2) if (Math.abs(used[i] - x) < rad && Math.abs(used[i + 1] - z) < rad) return false; return !nearDoor(b, x, z, rad + 1.2) && !nearShop(b, x, z, 1.3); };
  const put = (type, x, z, yaw, sc = 1) => { if (!free(x, z)) return null; used.push(x, z); return G.props.add(type, x, z, yaw, sc); };
  // curb stones: a lighter strip along the outer edge of the sidewalk
  const cs = lin(0xc4c2bc, 1.15), cw = 0.32;
  bd.flat('concreteOv', b.x0, b.z0, b.x1, b.z0 + cw, CURB + 0.004, 2, cs); bd.flat('concreteOv', b.x0, b.z1 - cw, b.x1, b.z1, CURB + 0.004, 2, cs);
  bd.flat('concreteOv', b.x0, b.z0 + cw, b.x0 + cw, b.z1 - cw, CURB + 0.004, 2, cs); bd.flat('concreteOv', b.x1 - cw, b.z0 + cw, b.x1, b.z1 - cw, CURB + 0.004, 2, cs);
  if (b.special === 'estate' || b.special === 'yard') return;
  const urban = d === 'MIDTOWN' || d === 'CROWN' || d === 'AZURE', gritty = d === 'NARROWS' || d === 'IRONSIDE' || d === 'DOCKS', suburb = d === 'VISTA' || d === 'EASTBROOK';
  // corners: bollards on busy corners, a street sign on one of them
  const corners = [[b.x0, b.z0, 1, 1], [b.x1, b.z0, -1, 1], [b.x1, b.z1, -1, -1], [b.x0, b.z1, 1, -1]];
  corners.forEach(([x, z, sx, sz], i) => {
    if (i === ((b.bi + b.bj) & 3)) put('streetSign', x + sx * 0.75, z + sz * 0.75, dr.int(0, 3) * Math.PI / 2);
    if (urban && dr.chance(0.5)) for (const k of [1.9, 3.1]) { put('bollard', x + sx * k, z + sz * 0.7, 0); put('bollard', x + sx * 0.7, z + sz * k, 0); }
  });
  for (const s of sides) {
    const len = Math.hypot(s.bx - s.ax, s.bz - s.az), ux = (s.bx - s.ax) / len, uz = (s.bz - s.az) / len;
    const inner = (t, off) => [s.ax + ux * t - s.nx * off, s.az + uz * t - s.nz * off];
    for (let t = dr.range(8, 16); t < len - 8; t += dr.range(7, 15)) {
      const roll = dr.next();
      if (urban) {
        if (roll < 0.16) { const [x, z] = inner(t, 0.2); put('planter', x, z, s.yaw); }
        else if (roll < 0.26) { const [x, z] = inner(t, 0.1); put('bikerack', x, z, s.yaw + Math.PI / 2); }
        else if (roll < 0.40 && !b.special) { const [x, z] = inner(t, 2.35); put('cafeTable', x, z, s.yaw + dr.range(-0.3, 0.3)); }
        else if (roll < 0.44) { const [x, z] = inner(t, 0.5); put('cart', x, z, s.yaw + Math.PI); }
        else if (roll < 0.50) { const [x, z] = inner(t, 0.05); put('bollard', x, z, 0); }
        else if (roll < 0.54 && d !== 'AZURE') { const [x, z] = inner(t, 0.15); put('sign', x, z, s.yaw); }
      } else if (gritty) {
        if (roll < 0.14) { const [x, z] = inner(t, 0.25); put('bags', x, z, dr.range(0, 6.28)); }
        else if (roll < 0.20) { const [x, z] = inner(t, 2.5); put('crate', x, z, dr.range(0, 6.28)); }
        else if (roll < 0.26) { const [x, z] = inner(t, 0.15); put('sign', x, z, s.yaw); }
        else if (roll < 0.30 && d === 'NARROWS') { const [x, z] = inner(t, 0.2); put('cone', x, z, 0); }
        else if (roll < 0.34) { const [x, z] = inner(t, 0.2); put('barrel', x, z, 0); }
      } else if (suburb) {
        if (roll < 0.12) { const [x, z] = inner(t, 0.1); put('sign', x, z, s.yaw); }
      }
    }
    // scaffolding against a building face now and then
    if ((d === 'MIDTOWN' || d === 'NARROWS' || d === 'CROWN') && !b.special && dr.chance(0.07)) { const t0 = dr.range(10, len - 26); for (let k = 0; k < 3; k++) { const [x, z] = inner(t0 + k * 4, 2.55); if (free(x, z, 2.2)) G.props.add('scaffold', x, z, s.yaw); } }
  }
  // overhead lines on wooden poles along the north and south sidewalks
  if (gritty || d === 'EASTBROOK') {
    for (const s of [sides[0], sides[1]]) {
      const len = Math.hypot(s.bx - s.ax, s.bz - s.az), n = Math.max(2, Math.round(len / 44)); let prev = null;
      for (let k = 0; k <= n; k++) {
        const t = clamp(k / n, 0.04, 0.96), x = s.ax + (s.bx - s.ax) * t, z = s.az + (s.bz - s.az) * t - s.nz * 0.25;
        if (!free(x, z, 1.1)) { prev = null; continue; }
        used.push(x, z); G.props.add('pole', x, z, 0);
        if (prev) for (const off of [-0.7, 0.7]) { const y = CURB + 8.05, mx = (prev.x + x) / 2, sag = 0.55; const bb = B(mx, z); bb.ribbon('flat2', prev.x, y, z + off, mx, y - sag, z + off, 0.045, DARK); bb.ribbon('flat2', mx, y - sag, z + off, x, y, z + off, 0.045, DARK); }
        prev = { x, z };
      }
    }
  }
}

function buildSignals() {
  for (const n of M.nodeList) {
    if (!n.hasLight) continue;
    // one mast per approach, on the far-right corner, arm reaching back over the approach lanes
    for (let dir = 0; dir < 4; dir++) {
      const back = n.links[(dir + 2) % 4]; if (!back) continue; // traffic travelling in `dir` arrives from the opposite link
      const d = M.DIRS[dir], rx = -d.z, rz = d.x; // right of travel
      const hwAlong = (dir % 2 === 0) ? n.hwH : n.hwV; // half-size of the square along travel
      const hwSide = (dir % 2 === 0) ? n.hwV : n.hwH;
      const px = n.x + d.x * (hwAlong + 0.8) + rx * (hwSide + 0.8), pz = n.z + d.z * (hwAlong + 0.8) + rz * (hwSide + 0.8);
      const cls = (dir % 2 === 0) ? M.V_CLASS[n.i] : M.H_CLASS[n.j];
      const arm = [0, 4.6, 7.4, 10.6][cls];
      // arm points left of travel (toward road centre): yaw so local +z = -right
      const yaw = Math.atan2(-rx, -rz);
      const prop = G.props.add('tlight' + cls, px, pz, yaw);
      const hx = px - rx * (arm - 0.3) - d.x * 0.25, hz = pz - rz * (arm - 0.3) - d.z * 0.25;
      G.props.addSignal(hx, CURB + 5.75, hz, n, dir % 2, prop);
      const hx2 = px - rx * (arm * 0.45) - d.x * 0.25, hz2 = pz - rz * (arm * 0.45) - d.z * 0.25;
      G.props.addSignal(hx2, CURB + 5.75, hz2, n, dir % 2, prop);
    }
  }
}

// ------------------------------------------------------------------ blocks
function blockSlab(b, innerMat, innerCol, innerScale = 6) {
  const bd = B((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2), S = SIDEWALK;
  const sc = WHITE;
  // sidewalk ring
  bd.flat('sidewalk', b.x0, b.z0, b.x1, b.z0 + S, CURB, 4, sc);
  bd.flat('sidewalk', b.x0, b.z1 - S, b.x1, b.z1, CURB, 4, sc);
  bd.flat('sidewalk', b.x0, b.z0 + S, b.x0 + S, b.z1 - S, CURB, 4, sc);
  bd.flat('sidewalk', b.x1 - S, b.z0 + S, b.x1, b.z1 - S, CURB, 4, sc);
  bd.flat(innerMat, b.x0 + S, b.z0 + S, b.x1 - S, b.z1 - S, CURB, innerScale, innerCol);
  // curb faces
  const cc = lin(0x9a9a96);
  bd.box('concrete', b.x0, 0, b.z0, b.x1, CURB, b.z1, { noTop: true, col: cc, tileW: 4, tileH: 4 });
}
ctx.blockSlab = blockSlab;

function splitLots(x0, z0, x1, z1, nx, nz, gap) {
  const lots = [], w = (x1 - x0 - gap * (nx - 1)) / nx, d = (z1 - z0 - gap * (nz - 1)) / nz;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const lx = x0 + i * (w + gap), lz = z0 + j * (d + gap);
    let shop = '';
    if (j === 0) shop += 'n'; if (j === nz - 1) shop += 's'; if (i === 0) shop += 'w'; if (i === nx - 1) shop += 'e';
    lots.push({ x0: lx, z0: lz, x1: lx + w, z1: lz + d, edge: shop, i, j });
  }
  return lots;
}
const snap = (v, m = 3) => Math.max(m, Math.round(v / m) * m);
ctx.splitLots = splitLots; ctx.snap = snap;

function genCrown(b, r) {
  blockSlab(b, 'concrete', lin(0xb8b8b4, 1.2), 5);
  const S = SIDEWALK, x0 = b.x0 + S, z0 = b.z0 + S, x1 = b.x1 - S, z1 = b.z1 - S;
  const cxb = (b.bi + 0.5), czb = (b.bj + 0.5);
  const dist = Math.hypot(cxb - 9.0, czb - 8.5);
  const two = r.chance(0.42);
  const lots = two ? (r.chance(0.5) ? splitLots(x0, z0, x1, z1, 2, 1, 6) : splitLots(x0, z0, x1, z1, 1, 2, 6)) : splitLots(x0, z0, x1, z1, 1, 1, 0);
  for (const l of lots) {
    if (M.lotOverlaps(b, l.x0, l.z0, l.x1, l.z1)) {
      // shrink away from POI lots: just try the halves
      const halves = splitLots(l.x0, l.z0, l.x1, l.z1, 2, 2, 3).filter((h) => !M.lotOverlaps(b, h.x0, h.z0, h.x1, h.z1, 2));
      for (const h of halves) tower(b, h, r, clamp(1 - dist / 4.2, 0.15, 1) * 0.7);
      continue;
    }
    tower(b, l, r, clamp(1 - dist / 4.2, 0.15, 1));
  }
}
function tower(b, l, r, f) {
  const bd = B((l.x0 + l.x1) / 2, (l.z0 + l.z1) / 2);
  const st = r.chance(0.72) ? 'glass' : 'office';
  const tint = r.pick(STYLE[st].tints);
  const H = snap((60 + f * 150) * r.range(0.7, 1.2), 3.75);
  const w = l.x1 - l.x0, d = l.z1 - l.z0;
  const dr = new RNG(hash2((l.x0 * 3) | 0, (l.z0 * 3) | 0) + 77);
  // podium
  const ph = snap(r.range(8, 16), 3.75);
  const pin = r.range(0, 2);
  const P = { x0: l.x0 + pin, z0: l.z0 + pin, x1: l.x1 - pin, z1: l.z1 - pin };
  const pst = st === 'office' && dr.chance(0.6) ? 'stone' : st;
  building({ ...P, h: ph, style: pst, tint: pst === st ? tint : dr.pick(STYLE.stone.tints), r, shop: l.edge, edge: l.edge, lobby: l.edge ? l.edge[dr.int(0, l.edge.length - 1)] : null, sign: true, roof: false, block: b });
  bd.slab('concrete', P.x0 - 0.3, CURB + ph - 0.35, P.z0 - 0.3, P.x1 + 0.3, CURB + ph + 0.25, P.z1 + 0.3, STONE, 3);
  const inset = Math.min(w, d) * r.range(0.1, 0.2);
  let T = { x0: P.x0 + inset, z0: P.z0 + inset, x1: P.x1 - inset, z1: P.z1 - inset };
  const arche = r.next(), y0 = CURB + ph;
  const glowCol = r.pick([[2.2, 2.0, 1.5], [1.2, 1.9, 2.4], [2.4, 1.3, 0.6], [1.4, 2.4, 1.8], [2.4, 2.4, 2.4]]);
  const variant = dr.pick(STYLE[st].variants);
  let top = y0, flatTop = null;
  if (arche < 0.2) { // simple shaft
    const o = building({ ...T, y0, h: H - ph, style: st, tint, r, rect: false, roof: true, variant }); top = o.y1; flatTop = T;
  } else if (arche < 0.62) { // tiered
    let hLeft = H - ph, yy = y0; const tiers = r.int(2, 3);
    for (let t = 0; t < tiers; t++) {
      const th = snap(hLeft * (t === tiers - 1 ? 1 : r.range(0.4, 0.6)), 3.75);
      const o = building({ ...T, y0: yy, h: th, style: st, tint, r, rect: false, roof: t === tiers - 1, variant });
      bd.slab('concrete', T.x0 - 0.25, o.y1 - 0.3, T.z0 - 0.25, T.x1 + 0.25, o.y1 + 0.02, T.z1 + 0.25, mulc(STONE, 0.8), 3);
      flatTop = T;
      yy = o.y1; hLeft -= th; const s2 = Math.min(T.x1 - T.x0, T.z1 - T.z0) * 0.12; T = { x0: T.x0 + s2, z0: T.z0 + s2, x1: T.x1 - s2, z1: T.z1 - s2 };
      if (hLeft <= 6) break;
    }
    top = yy;
  } else if (arche < 0.8) { // twin slabs with core
    const ax = (T.x1 - T.x0) > (T.z1 - T.z0);
    const g = (ax ? (T.x1 - T.x0) : (T.z1 - T.z0)) * 0.12;
    const A = ax ? { x0: T.x0, z0: T.z0, x1: (T.x0 + T.x1) / 2 - g, z1: T.z1 } : { x0: T.x0, z0: T.z0, x1: T.x1, z1: (T.z0 + T.z1) / 2 - g };
    const Bz = ax ? { x0: (T.x0 + T.x1) / 2 + g, z0: T.z0, x1: T.x1, z1: T.z1 } : { x0: T.x0, z0: (T.z0 + T.z1) / 2 + g, x1: T.x1, z1: T.z1 };
    const o1 = building({ ...A, y0, h: H - ph, style: st, tint, r, rect: false, variant });
    building({ ...Bz, y0, h: snap((H - ph) * r.range(0.7, 0.95), 3.75), style: st, tint, r, rect: false, variant });
    const C = ax ? { x0: A.x1, z0: T.z0 + (T.z1 - T.z0) * 0.3, x1: Bz.x0, z1: T.z1 - (T.z1 - T.z0) * 0.3 } : { x0: T.x0 + (T.x1 - T.x0) * 0.3, z0: A.z1, x1: T.x1 - (T.x1 - T.x0) * 0.3, z1: Bz.z0 };
    building({ ...C, y0, h: (H - ph) * 0.9, style: 'concrete', tint: 0x6a6e74, r, rect: false, roof: false, collide: false, variant: 9 });
    top = o1.y1;
  } else if (arche < 0.92) { // cylinder
    const cx = (T.x0 + T.x1) / 2, cz = (T.z0 + T.z1) / 2, rad = Math.min(T.x1 - T.x0, T.z1 - T.z0) / 2;
    const col = lin(tint, STYLE.glass.mul);
    const hh = H - ph, fl = Math.round(hh / 3.75), seg = 24, cellW = Math.PI * 2 * rad / seg;
    bd.setAux((1 + dr.int(0, 250)) / 255, cellW, hh / fl, variant === 2 ? 2 : 0);
    for (let i = 0; i < seg; i++) { const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2; bd.wall('glass', cx + Math.cos(a1) * rad, cz + Math.sin(a1) * rad, cx + Math.cos(a0) * rad, cz + Math.sin(a0) * rad, y0, y0 + hh, 1, 1, col, 0, 0, [i / 8, 0, (i + 1) / 8, fl / 8]); }
    bd.clearAux();
    { const rc = lin(0x6a6c70), yt = y0 + hh; for (let i = 0; i < seg; i++) { const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2; bd.tri('roof', cx, yt, cz, cx + Math.cos(a1) * rad, yt, cz + Math.sin(a1) * rad, cx + Math.cos(a0) * rad, yt, cz + Math.sin(a0) * rad, 0, 1, 0, rc[0], rc[1], rc[2]); } }
    bd.cyl('metal', cx, cz, rad * 0.5, rad * 0.5, y0 + hh, y0 + hh + 5, 12, lin(0x8a8a88));
    bd.cyl('metal', cx, cz, rad + 0.25, rad + 0.25, y0 + hh - 0.3, y0 + hh + 0.9, seg, lin(0x3a3e44), 6, 6, false);
    G.col.addBox(cx - rad * 0.75, cz - rad * 0.75, cx + rad * 0.75, cz + rad * 0.75, y0, y0 + hh);
    top = y0 + hh + 5;
  } else { // wedge top
    const o = building({ ...T, y0, h: H - ph - 14, style: st, tint, r, rect: false, roof: false, variant });
    const col = lin(tint, STYLE[st].mul);
    const yy = o.y1, rise = 14, S2 = STYLE[st];
    bd.setAux(o.seed, (T.x1 - T.x0) / Math.max(1, Math.round((T.x1 - T.x0) / S2.cw)), rise / 4, o.variant);
    bd.quad(S2.mat, T.x0, yy, T.z1, T.x1, yy, T.z1, T.x1, yy + rise, T.z1, T.x0, yy + rise, T.z1, 0, 0, 1, 0, 0, Math.max(1, Math.round((T.x1 - T.x0) / S2.cw)) / S2.gx, 4 / S2.gy, col[0], col[1], col[2]);
    bd.setAux(o.seed, 3, rise / 4, 9);
    bd.tri(S2.mat, T.x1, yy, T.z1, T.x1, yy, T.z0, T.x1, yy + rise, T.z1, 1, 0, 0, col[0], col[1], col[2], 0, 0, 1, 0, 0, 0.4);
    bd.tri(S2.mat, T.x0, yy, T.z0, T.x0, yy, T.z1, T.x0, yy + rise, T.z1, -1, 0, 0, col[0], col[1], col[2], 0, 0, 1, 0, 1, 0.4);
    bd.clearAux();
    const hl = Math.hypot(T.z1 - T.z0, rise);
    bd.quad('shiny', T.x1, yy, T.z0, T.x0, yy, T.z0, T.x0, yy + rise, T.z1, T.x1, yy + rise, T.z1, 0, (T.z1 - T.z0) / hl, -rise / hl, 0, 0, 1, 1, 0.5, 0.55, 0.6);
    top = yy + rise;
  }
  // rooftop plant room, crown glow band, spire. (`top` drives the old generator's draws, so the plant room height is tracked apart.)
  let mh = 0;
  if (flatTop && flatTop.x1 - flatTop.x0 > 12 && flatTop.z1 - flatTop.z0 > 12) {
    const q = flatTop, mx = (q.x1 - q.x0) * 0.26, mz = (q.z1 - q.z0) * 0.26; mh = dr.range(3, 5.5);
    bd.box('metal', q.x0 + mx, top, q.z0 + mz, q.x1 - mx, top + mh, q.z1 - mz, { col: lin(0x7a7e84, 1.1), tileW: 2, tileH: 2 });
    bd.box('flat', q.x0 + mx - 0.1, top + mh - 0.5, q.z0 + mz - 0.1, q.x1 - mx + 0.1, top + mh - 0.3, q.z1 - mz + 0.1, { col: IRON, noTop: true });
  }
  if (r.chance(0.7) && arche < 0.8) {
    const e = 0.2, q = flatTop || T;
    bd.box('nightglow', q.x0 - e, top - 1.6, q.z0 - e, q.x1 + e, top - 0.9, q.z1 + e, { noTop: true, col: glowCol });
  }
  towerCrown(bd, T, flatTop, top, mh, arche, dr);
  if (top > 110) {
    const cx = (T.x0 + T.x1) / 2, cz = (T.z0 + T.z1) / 2, sp = r.range(10, 28), yb = top + mh;
    bd.beam('flat', cx, yb, cz, cx, yb + sp, cz, 0.5, lin(0x6a6e74));
    bd.beam('flat', cx, yb, cz, cx, yb + sp * 0.45, cz, 1.1, lin(0x5a5e64));
    world.beacons.push({ x: cx, y: yb + sp + 0.4, z: cz });
  } else if (top > 70 && r.chance(0.5)) world.beacons.push({ x: T.x0 + 1, y: top + 1.2 + (flatTop ? 1.8 : 0), z: T.z0 + 1 });
}
ctx.tower = tower;
// The top of a tower: a helipad, an open lit frame or a cluster of masts, and often the name of the company that owns it.
function towerCrown(bd, T, flatTop, top, mh, arche, dr) {
  const q = flatTop || T, qw = q.x1 - q.x0, qd = q.z1 - q.z0, cx = (q.x0 + q.x1) / 2, cz = (q.z0 + q.z1) / 2, roll = dr.next(), yt = top + mh;
  const steel = lin(0x3a3e44), flat = arche < 0.62 || arche >= 0.92;
  if (flat && roll < 0.3 && qw > 16 && qd > 16 && top > 55) {
    const hs = Math.min(qw, qd) * 0.24, y = yt + 0.4;
    for (const [ox, oz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) bd.beam('flat', cx + ox * hs * 0.7, yt, cz + oz * hs * 0.7, cx + ox * hs * 0.7, y, cz + oz * hs * 0.7, 0.3, steel);
    bd.slab('concrete', cx - hs, y, cz - hs, cx + hs, y + 0.25, cz + hs, lin(0x4a4c50), 3);
    const yc = lin(0xd8b028, 1.3), wc = lin(0xf0f0ec, 1.3), yy = y + 0.255, k = hs / 8;
    for (let i = 0; i < 20; i++) { const a = i / 20 * TAU2; const px = cx + Math.cos(a) * hs * 0.78, pz = cz + Math.sin(a) * hs * 0.78; bd.flat('paint', px - k * 0.5, pz - k * 0.5, px + k * 0.5, pz + k * 0.5, yy, 1, yc); }
    bd.flat('paint', cx - 2.2 * k, cz - 3 * k, cx - 1.2 * k, cz + 3 * k, yy + 0.002, 1, wc); bd.flat('paint', cx + 1.2 * k, cz - 3 * k, cx + 2.2 * k, cz + 3 * k, yy + 0.002, 1, wc); bd.flat('paint', cx - 1.2 * k, cz - 0.5 * k, cx + 1.2 * k, cz + 0.5 * k, yy + 0.002, 1, wc);
    for (let i = 0; i < 8; i++) { const a = i / 8 * TAU2; G.props.addGlow(cx + Math.cos(a) * hs * 0.95, yy + 0.2, cz + Math.sin(a) * hs * 0.95, i % 2 ? 0x40ff70 : 0xffffff, 2.2); }
    for (const s of [-1, 1]) { bd.ribbon('flat2', cx - hs - 0.6, yy + 0.4, cz + s * (hs + 0.6), cx + hs + 0.6, yy + 0.4, cz + s * (hs + 0.6), 0.4, steel); bd.ribbon('flat2', cx + s * (hs + 0.6), yy + 0.4, cz - hs - 0.6, cx + s * (hs + 0.6), yy + 0.4, cz + hs + 0.6, 0.4, steel); }
    G.col.addBox(cx - hs, cz - hs, cx + hs, cz + hs, yt, y + 0.25);
  } else if (flat && roll < 0.58 && top > 45) {
    // an open steel lantern standing on the roof, lit along its top ring
    const m = Math.min(qw, qd) * 0.12, x0 = q.x0 + m, x1 = q.x1 - m, z0 = q.z0 + m, z1 = q.z1 - m, H = dr.range(6, 12), gc = dr.pick([[2.2, 2.0, 1.5], [1.2, 1.9, 2.4], [2.4, 1.3, 0.6], [2.4, 2.4, 2.4]]);
    for (const [x, z] of [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]) bd.beam('flat', x, top, z, x, top + H, z, 0.45, steel);
    for (const yy of [top + H * 0.5, top + H]) { bd.beam('flat', x0, yy, z0, x1, yy, z0, 0.35, steel); bd.beam('flat', x1, yy, z0, x1, yy, z1, 0.35, steel); bd.beam('flat', x1, yy, z1, x0, yy, z1, 0.35, steel); bd.beam('flat', x0, yy, z1, x0, yy, z0, 0.35, steel); }
    for (let x = x0 + 3; x < x1 - 1; x += 3) { bd.beam('flat', x, top, z0, x, top + H, z0, 0.12, steel); bd.beam('flat', x, top, z1, x, top + H, z1, 0.12, steel); }
    bd.box('nightglow', x0 - 0.25, top + H - 0.1, z0 - 0.25, x1 + 0.25, top + H + 0.35, z1 + 0.25, { noTop: true, col: gc });
    world.beacons.push({ x: x0, y: top + H + 0.6, z: z0 }, { x: x1, y: top + H + 0.6, z: z1 });
  } else if (roll < 0.85) {
    const n = dr.int(2, 4);
    for (let i = 0; i < n; i++) { const x = dr.range(q.x0 + 2, q.x1 - 2), z = dr.range(q.z0 + 2, q.z1 - 2), H = dr.range(7, 22); bd.beam('flat', x, yt, z, x, yt + H, z, 0.18 + H * 0.008, lin(0x8a8e94)); bd.beam('flat', x - 0.9, yt + H * 0.6, z, x + 0.9, yt + H * 0.6, z, 0.08, lin(0x8a8e94)); if (dr.chance(0.5)) bd.cyl('flat', x, z, 0.7, 0.7, yt + H * 0.35, yt + H * 0.35 + 0.3, 8, lin(0xd8d8d4)); world.beacons.push({ x, y: yt + H + 0.3, z }); }
  }
  // the owner's name near the top, on the faces that look over the streets
  if (top > 70 && arche < 0.62 && dr.chance(0.6)) {
    const name = dr.pick(TOWER_LOGOS), yl = (arche < 0.35 ? top : top) - 7.5;
    const faces = [[cx, q.z1, 0, 1, qw], [cx, q.z0, 0, -1, qw], [q.x1, cz, 1, 0, qd], [q.x0, cz, -1, 0, qd]];
    const pickF = dr.int(0, 3);
    for (const k of [pickF, (pickF + 2) % 4]) { const [x, z, dx, dz, L] = faces[k], w = Math.min(L * 0.62, 24); if (w < 8) continue; signQuad(bd, name, x, z, yl - w / 4, dx, dz, w, 0.35); }
  }
}
const TAU2 = Math.PI * 2;

function genMidtown(b, r) {
  blockSlab(b, 'asphalt', lin(0xffffff, 1.0), 8);
  const S = SIDEWALK, x0 = b.x0 + S, z0 = b.z0 + S, x1 = b.x1 - S, z1 = b.z1 - S;
  const nx = r.int(2, 3), nz = r.int(2, 3);
  const lots = splitLots(x0, z0, x1, z1, nx, nz, r.chance(0.5) ? 4.5 : 1.2);
  const cr = new RNG(hash2(b.bi * 7 + 3, b.bj * 11 + 5)); let site = cr.chance(0.3) ? cr.int(0, lots.length - 1) : -1;
  for (const l of lots) {
    if (M.lotOverlaps(b, l.x0, l.z0, l.x1, l.z1)) continue;
    if (!l.edge) { if (r.chance(0.5)) parkingLot(b, l, r); continue; }
    if (lots.indexOf(l) === site && l.x1 - l.x0 > 18 && l.z1 - l.z0 > 18) { constructionSite(b, l, cr); site = -1; continue; }
    const st = r.pick(b.district.id === 'MIDTOWN' ? ['brick', 'apartment', 'office', 'stone', 'loft', 'glass', 'apartment', 'brick', 'concrete'] : ['brick', 'apartment', 'office', 'brick', 'apartment', 'glass']);
    const tall = b.district.id === 'MIDTOWN' ? r.range(12, 46) : r.range(10, 30);
    const h = snap(tall, 3);
    const o = building({ x0: l.x0, z0: l.z0, x1: l.x1, z1: l.z1, h, style: st, r, shop: l.edge, edge: l.edge, block: b });
    if (r.chance(0.16)) billboard(b, l, h, r);
    else if (b.district.id === 'MIDTOWN' && o.dr.chance(0.07)) marquee(b, l, o.dr);
  }
}
// A building site: plywood hoarding plastered with posters, an unfinished concrete frame, a tower crane, a site office
function constructionSite(b, l, r) {
  const cx = (l.x0 + l.x1) / 2, cz = (l.z0 + l.z1) / 2, bd = B(cx, cz), wood = lin(0x9a7a50, 1.2), conc = lin(0xa8a49c, 1.3), steel = lin(0xd8b020, 1.3);
  bd.flat('asphaltOv', l.x0, l.z0, l.x1, l.z1, CURB + 0.015, 8, lin(0x8a7a62));
  let gate = true;
  for (const s of l.edge) {
    const g = sideGeom(l, s), n = Math.max(1, Math.floor(g.len / 2.4));
    for (let k = 0; k < n; k++) {
      const t0 = k * g.len / n, t1 = (k + 1) * g.len / n;
      if (gate && k === Math.floor(n / 2)) { gate = false; obox(bd, 'flat', g, t0, t0 + 0.12, -0.05, 0.05, CURB, CURB + 2.6, wood); obox(bd, 'flat', g, t1 - 0.12, t1, -0.05, 0.05, CURB, CURB + 2.6, wood); continue; }
      obox(bd, 'wood', g, t0, t1, -0.06, 0.0, CURB, CURB + 2.4, mulc(wood, 0.9 + (k % 2) * 0.1), false, 2);
      if (r.chance(0.55)) { const idx = r.int(0, BILLBOARD_COUNT - 1), u0 = (idx % 2) * 0.5, v0 = 1 - (Math.floor(idx / 2) + 1) * 0.25, tm = (t0 + t1) / 2; oquad(bd, 'billboards', g, tm - 0.95, tm + 0.95, 0.01, CURB + 0.7, CURB + 1.65, WHITE, [u0, v0, u0 + 0.5, v0 + 0.25]); }
      G.col.addBox(Math.min(PX(g, t0, -0.06), PX(g, t1, 0)), Math.min(PZ(g, t0, -0.06), PZ(g, t1, 0)), Math.max(PX(g, t0, -0.06), PX(g, t1, 0)), Math.max(PZ(g, t0, -0.06), PZ(g, t1, 0)), 0, CURB + 2.4);
    }
  }
  // the frame: columns on a 6 m grid, floor slabs, the top floor still bare
  const F = { x0: l.x0 + 4, z0: l.z0 + 4, x1: l.x1 - 4, z1: l.z1 - 4 }, floors = r.int(3, 7), fh = 3.4, nx = Math.max(2, Math.round((F.x1 - F.x0) / 6)), nz = Math.max(2, Math.round((F.z1 - F.z0) / 6));
  for (let f = 0; f < floors; f++) {
    const y = CURB + f * fh;
    if (f > 0) bd.slab('concrete', F.x0 - 0.3, y - 0.3, F.z0 - 0.3, F.x1 + 0.3, y, F.z1 + 0.3, conc, 3);
    for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) {
      const x = F.x0 + (F.x1 - F.x0) * i / nx, z = F.z0 + (F.z1 - F.z0) * j / nz;
      if (f === floors - 1 && r.chance(0.4)) { bd.beam('flat', x, y, z, x, y + 1.4, z, 0.05, lin(0x6a4a3a)); continue; }
      bd.box('concrete', x - 0.25, y, z - 0.25, x + 0.25, y + fh - 0.3, z + 0.25, { col: conc, tileW: 3, tileH: 3 });
      if (f === 0) G.col.addBox(x - 0.25, z - 0.25, x + 0.25, z + 0.25, 0, CURB + fh);
    }
    if (f > 0 && f < floors - 1) for (const s of 'nsew') { const g = sideGeom(F, s); bd.ribbon('flat2', PX(g, 0, 0.3), y + 1.05, PZ(g, 0, 0.3), PX(g, g.len, 0.3), y + 1.05, PZ(g, g.len, 0.3), 0.08, lin(0xe86a1a, 1.2)); }
  }
  G.col.addBox(F.x0 - 0.3, F.z0 - 0.3, F.x1 + 0.3, F.z1 + 0.3, CURB + fh - 0.3, CURB + fh);
  // tower crane in a corner, jib swinging out over the street
  const mx = F.x1 - 2, mz = F.z0 + 2, H = CURB + floors * fh + r.range(14, 22), mw = 1.0, ang = r.range(0, Math.PI * 2);
  for (const [ox, oz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) bd.beam('flat', mx + ox * mw, CURB, mz + oz * mw, mx + ox * mw, H, mz + oz * mw, 0.14, steel);
  for (let y = CURB; y < H - 2; y += 3) { bd.beam('flat', mx - mw, y, mz - mw, mx + mw, y + 3, mz - mw, 0.07, steel); bd.beam('flat', mx + mw, y, mz + mw, mx - mw, y + 3, mz + mw, 0.07, steel); bd.beam('flat', mx - mw, y, mz + mw, mx - mw, y + 3, mz - mw, 0.07, steel); bd.beam('flat', mx + mw, y, mz - mw, mx + mw, y + 3, mz + mw, 0.07, steel); }
  G.col.addBox(mx - mw, mz - mw, mx + mw, mz + mw, 0, H);
  const ca = Math.cos(ang), sa = Math.sin(ang), J = 34, CJ = 11, Pj = (d) => [mx + ca * d, mz + sa * d];
  bd.box('flat', mx - 1.3, H, mz - 1.3, mx + 1.3, H + 1.2, mz + 1.3, { col: steel });
  const [ax, az] = Pj(J), [bx, bz] = Pj(-CJ);
  bd.beam('flat', bx, H + 1.4, bz, ax, H + 1.4, az, 0.6, steel); bd.beam('flat', mx, H + 6, mz, ax, H + 1.7, az, 0.12, steel); bd.beam('flat', mx, H + 6, mz, bx, H + 1.7, bz, 0.12, steel); bd.beam('flat', mx, H + 1.2, mz, mx, H + 6.5, mz, 0.5, steel);
  for (let d = 2; d < J; d += 2.5) { const [px, pz] = Pj(d); bd.beam('flat', px, H + 1.1, pz, px, H + 2.1, pz, 0.06, steel); }
  { const [px, pz] = Pj(-CJ + 1.5); bd.box('concrete', px - 1.2, H + 0.2, pz - 1.2, px + 1.2, H + 1.8, pz + 1.2, { col: lin(0x8a8a86) }); }
  { const [px, pz] = Pj(2.5); bd.box('flat', px - 0.9, H - 1.6, pz - 0.9, px + 0.9, H, pz + 0.9, { col: lin(0xf0f0ec, 1.2) }); }
  { const hd = r.range(12, 26), [px, pz] = Pj(hd), hy = r.range(CURB + 6, H - 6); bd.beam('flat', px, H + 1.0, pz, px, hy, pz, 0.03, DARK); bd.box('flat', px - 0.3, hy - 0.6, pz - 0.3, px + 0.3, hy, pz + 0.3, { col: steel }); }
  world.beacons.push({ x: ax, y: H + 2.2, z: az }, { x: mx, y: H + 7, z: mz });
  // site office, materials, a work light
  bd.box('metal', l.x0 + 1.0, CURB, l.z1 - 3.6, l.x0 + 7.0, CURB + 2.6, l.z1 - 1.2, { col: lin(0xe8e8e0, 1.2), tileW: 3, tileH: 3 }); G.col.addBox(l.x0 + 1.0, l.z1 - 3.6, l.x0 + 7.0, l.z1 - 1.2, 0, CURB + 2.6);
  for (let k = 0; k < 7; k++) G.props.add(r.pick(['pallet', 'pallet', 'barrel', 'cone', 'crate', 'barrier']), r.range(l.x0 + 1.5, l.x1 - 1.5), r.chance(0.5) ? r.range(l.z0 + 1, F.z0 - 0.6) : r.range(F.z1 + 0.6, l.z1 - 1), r.range(0, 6.28));
  for (let k = 0; k < 3; k++) bd.box('wood', F.x0 + 1 + k * 0.4, CURB, F.z1 + 1.2, F.x0 + 1.3 + k * 0.4, CURB + 0.25, F.z1 + 3.4, { col: wood });
  G.props.addGlow(cx, CURB + 7, cz, 0xfff2d8, 10, true);
  world.buildingRects.push({ x0: F.x0, z0: F.z0, x1: F.x1, z1: F.z1, h: floors * fh, block: b });
}
ctx.constructionSite = constructionSite;

// Theatre marquee over the sidewalk: a lit canopy with a vertical blade sign.
function marquee(b, l, dr) {
  const s = l.edge[0], g = sideGeom(l, s); if (g.len < 14) return;
  const bd = B((l.x0 + l.x1) / 2, (l.z0 + l.z1) / 2), tc = g.len / 2, hw = 5.5, y = CURB + 4.5, nc = dr.pick(NEON);
  obox(bd, 'flat', g, tc - hw, tc + hw, 0.3, 3.2, y, y + 1.3, DARK, true);
  obox(bd, 'nightglow', g, tc - hw + 0.2, tc + hw - 0.2, 0.5, 3.0, y - 0.04, y, [2.2, 2.0, 1.4], true);
  for (const yy of [y + 0.08, y + 1.14]) { obox(bd, 'nightglow', g, tc - hw - 0.03, tc + hw + 0.03, 3.2, 3.24, yy, yy + 0.08, nc); for (const t of [tc - hw - 0.04, tc + hw]) obox(bd, 'nightglow', g, t, t + 0.04, 0.3, 3.2, yy, yy + 0.08, nc); }
  signQuad(bd, 'CINEMA', PX(g, tc, 3.2), PZ(g, tc, 3.2), y + 0.22, g.dx, g.dz, 3.4, 0.03);
  obox(bd, 'flat', g, tc - 0.18, tc + 0.18, 0.2, 1.5, y + 1.3, y + 9, DARK, true);
  obox(bd, 'neon', g, tc - 0.22, tc + 0.22, 0.4, 1.3, y + 1.8, y + 8.6, mulc(nc, 0.5), true);
  G.props.addGlow(PX(g, tc, 2.2), y - 0.4, PZ(g, tc, 2.2), 0xffe6b0, 10);
}
function parkingLot(b, l, r) {
  const bd = B((l.x0 + l.x1) / 2, (l.z0 + l.z1) / 2);
  bd.flat('asphaltOv', l.x0, l.z0, l.x1, l.z1, CURB + 0.01, 8);
  const n = Math.floor((l.x1 - l.x0 - 2) / 2.8);
  const c = lin(0xe0e0d8);
  for (let i = 0; i <= n; i++) { const x = l.x0 + 1 + i * 2.8; bd.flat('paint', x - 0.06, l.z0 + 1, x + 0.06, l.z0 + 6, CURB + 0.02, 1, c); }
  for (let i = 0; i < n; i++) if (r.chance(0.45)) world.parked.push({ x: l.x0 + 2.4 + i * 2.8, z: l.z0 + 3.5, yaw: r.chance(0.5) ? 0 : Math.PI, tier: b.district.id });
  // wheel stops and oil under the bays
  for (let i = 0; i < n; i++) { const x = l.x0 + 2.4 + i * 2.8; bd.box('concrete', x - 0.8, CURB, l.z0 + 0.9, x + 0.8, CURB + 0.14, l.z0 + 1.1, { col: lin(0xc8c4b8), tileW: 2, tileH: 2 }); if (i % 2) decal(x, l.z0 + 3.4, 1.8, 1.8, i, DECAL.oil, CURB + 0.022); }
}
ctx.parkingLot = parkingLot;
function billboard(b, l, h, r) {
  const bd = B((l.x0 + l.x1) / 2, (l.z0 + l.z1) / 2);
  const idx = r.int(0, BILLBOARD_COUNT - 1), u0 = (idx % 2) * 0.5, v0 = 1 - (Math.floor(idx / 2) + 1) * 0.25;
  const y = CURB + h + 2.6, w = 12, hh = 6;
  const cx = (l.x0 + l.x1) / 2, cz = (l.z0 + l.z1) / 2;
  const alongX = l.edge.includes('n') || l.edge.includes('s');
  const face = l.edge.includes('s') ? 1 : l.edge.includes('n') ? -1 : l.edge.includes('e') ? 1 : -1;
  const sc = lin(0x2a2c30);
  if (alongX) {
    const z = face > 0 ? l.z1 - 1.2 : l.z0 + 1.2;
    if (face > 0) bd.quad('billboards', cx - w / 2, y, z, cx + w / 2, y, z, cx + w / 2, y + hh, z, cx - w / 2, y + hh, z, 0, 0, 1, u0, v0, u0 + 0.5, v0 + 0.25);
    else bd.quad('billboards', cx + w / 2, y, z, cx - w / 2, y, z, cx - w / 2, y + hh, z, cx + w / 2, y + hh, z, 0, 0, -1, u0, v0, u0 + 0.5, v0 + 0.25);
    bd.box('flat', cx - w / 2 - 0.2, y - 0.2, z - face * 0.35 - 0.15, cx + w / 2 + 0.2, y + hh + 0.2, z - face * 0.35 + 0.15, { col: sc });
    for (const ox of [-4, 4]) { bd.beam('flat', cx + ox, CURB + h, z - face * 0.4, cx + ox, y, z - face * 0.4, 0.3, sc); bd.beam('flat', cx + ox, CURB + h, z - face * 2.6, cx + ox, y + hh * 0.7, z - face * 0.5, 0.16, sc); }
    bd.box('flat', cx - w / 2, y - 0.5, z + face * 0.1, cx + w / 2, y - 0.4, z + face * 1.0, { col: sc });
    for (let k = 0; k < 4; k++) { const lx = cx - w / 2 + 1.5 + k * 3; bd.beam('flat', lx, y - 0.45, z + face * 0.5, lx, y - 0.2, z + face * 1.5, 0.06, sc); bd.box('nightglow', lx - 0.25, y - 0.32, z + face * 1.45 - 0.1, lx + 0.25, y - 0.2, z + face * 1.45 + 0.1, { col: [2.6, 2.4, 2.0] }); G.props.addGlow(lx, y + 0.4, z + face * 1.2, 0xfff0d8, 5); }
    G.props.addGlow(cx, y + hh + 0.6, z + face * 1.2, 0xfff0d8, 9);
  } else {
    const x = face > 0 ? l.x1 - 1.2 : l.x0 + 1.2;
    if (face > 0) bd.quad('billboards', x, y, cz + w / 2, x, y, cz - w / 2, x, y + hh, cz - w / 2, x, y + hh, cz + w / 2, 1, 0, 0, u0, v0, u0 + 0.5, v0 + 0.25);
    else bd.quad('billboards', x, y, cz - w / 2, x, y, cz + w / 2, x, y + hh, cz + w / 2, x, y + hh, cz - w / 2, -1, 0, 0, u0, v0, u0 + 0.5, v0 + 0.25);
    bd.box('flat', x - face * 0.35 - 0.15, y - 0.2, cz - w / 2 - 0.2, x - face * 0.35 + 0.15, y + hh + 0.2, cz + w / 2 + 0.2, { col: sc });
    for (const oz of [-4, 4]) { bd.beam('flat', x - face * 0.4, CURB + h, cz + oz, x - face * 0.4, y, cz + oz, 0.3, sc); bd.beam('flat', x - face * 2.6, CURB + h, cz + oz, x - face * 0.5, y + hh * 0.7, cz + oz, 0.16, sc); }
    bd.box('flat', x + face * 0.1 - (face < 0 ? 0.9 : 0), y - 0.5, cz - w / 2, x + face * 0.1 + (face > 0 ? 0.9 : 0), y - 0.4, cz + w / 2, { col: sc });
    for (let k = 0; k < 4; k++) { const lz = cz - w / 2 + 1.5 + k * 3; bd.beam('flat', x + face * 0.5, y - 0.45, lz, x + face * 1.5, y - 0.2, lz, 0.06, sc); bd.box('nightglow', x + face * 1.45 - 0.1, y - 0.32, lz - 0.25, x + face * 1.45 + 0.1, y - 0.2, lz + 0.25, { col: [2.6, 2.4, 2.0] }); G.props.addGlow(x + face * 1.2, y + 0.4, lz, 0xfff0d8, 5); }
    G.props.addGlow(x + face * 1.2, y + hh + 0.6, cz, 0xfff0d8, 9);
  }
}
ctx.billboard = billboard;

function genAzure(b, r) {
  blockSlab(b, 'concrete', lin(0xd8d0c0, 1.3), 5);
  const S = SIDEWALK, x0 = b.x0 + S, z0 = b.z0 + S, x1 = b.x1 - S, z1 = b.z1 - S;
  const strip = b.bi === 0; // Ocean Drive frontage: low art-deco strip
  const lots = strip ? splitLots(x0, z0, x1, z1, 2, 3, 2) : splitLots(x0, z0, x1, z1, 2, 2, 9);
  for (const l of lots) {
    if (M.lotOverlaps(b, l.x0, l.z0, l.x1, l.z1)) continue;
    const bd = B((l.x0 + l.x1) / 2, (l.z0 + l.z1) / 2);
    if (strip && l.i === 0) {
      const h = snap(r.range(7, 13), 3);
      const o = building({ ...l, h, style: 'pastel', r, shop: l.edge, edge: l.edge, block: b, balcony: false });
      // neon trim along the roofline
      const nc = r.pick([[3, 0.5, 1.6], [0.4, 2.6, 3], [3, 2.2, 0.4], [1.4, 3, 0.8]]);
      bd.box('nightglow', l.x0 - 0.24, CURB + h - 0.5, l.z0 - 0.02, l.x0 - 0.2, CURB + h - 0.32, l.z1 + 0.02, { noTop: true, col: nc });
      bd.box('nightglow', l.x0 - 0.24, CURB + 4.5, l.z0 - 0.02, l.x0 - 0.2, CURB + 4.62, l.z1 + 0.02, { noTop: true, col: nc });
      if (o.dr.chance(0.5)) { const g = sideGeom(l, 'w'); signBoard(bd, { ...g, ax: g.ax, az: g.az }, o.dr.pick(['HOTEL MIRAMAR', 'COCKTAILS', 'MOTEL', 'CAFE AURA']), g.len / 2, CURB + h + 1.0, Math.min(g.len - 3, 9), o.dr, -0.2); for (const t of [g.len / 2 - 3, g.len / 2 + 3]) obeam(bd, g, t, -0.14, CURB + h, t, -0.14, CURB + h + 1.0, 0.12, DARK); }
    } else if (r.chance(0.82)) {
      const m = r.range(3, 7);
      const h = snap(r.range(24, 78), 3), st = r.chance(0.3) ? 'glass' : 'pastel';
      const T = { x0: l.x0 + m, z0: l.z0 + m, x1: l.x1 - m, z1: l.z1 - m };
      const o = building({ ...T, h, style: st, r, block: b, shop: r.chance(0.4) ? l.edge : '', edge: l.edge, balcony: false });
      // balconies on the ocean face and one more
      if (st === 'pastel') { const glass = o.dr.chance(0.6); balconies(bd, sideGeom(T, 'w'), CURB, o.F.floors, o.F.cellH, o.tint, glass, 1); if (o.dr.chance(0.6)) balconies(bd, sideGeom(T, o.dr.pick(['s', 'n'])), CURB, o.F.floors, o.F.cellH, o.tint, glass, 1); }
      // pool or palms in the margin
      if (m > 4.5 && r.chance(0.6)) { const px0 = l.x0 + 0.6, pz0 = l.z0 + 0.6, px1 = l.x0 + m - 0.8, pz1 = l.z0 + (l.z1 - l.z0) * 0.5; bd.flat('concreteOv', px0 - 0.5, pz0 - 0.5, px1 + 0.5, pz1 + 0.5, CURB + 0.02, 2, lin(0xf0ebe0, 1.3)); bd.flat('pool', px0, pz0, px1, pz1, CURB + 0.035, 1); G.props.add('umbrella', px1 + 0.2, pz1 + 1.2, o.dr.range(0, 6.28)); }
      for (let k = 0; k < 3; k++) G.props.add('palm', r.range(l.x0 + 0.5, l.x1 - 0.5), r.chance(0.5) ? l.z0 + r.range(0.5, m - 1) : l.z1 - r.range(0.5, m - 1), r.range(0, 6.28), r.range(0.8, 1.1));
      if (o.y1 > 60) world.beacons.push({ x: T.x0 + 1, y: o.y1 + 1, z: T.z0 + 1 });
      // hedge planters along the margin and a rooftop sign on some hotels
      for (let k = 0; k < 4; k++) G.props.add(o.dr.chance(0.5) ? 'hedge' : 'flowers', o.dr.range(l.x0 + 1, l.x1 - 1), o.dr.chance(0.5) ? l.z0 + 0.9 : l.z1 - 0.9, 0);
      if (st === 'pastel' && o.dr.chance(0.35)) { const g = sideGeom(T, 'w'), wv = Math.min(g.len - 2, 12); signBoard(bd, g, o.dr.pick(['HOTEL MIRAMAR', 'MOTEL']), g.len / 2, o.y1 + 2.2, wv, o.dr, -0.6); for (const t of [g.len / 2 - wv / 3, g.len / 2 + wv / 3]) obeam(bd, g, t, -0.55, o.y1, t, -0.55, o.y1 + 2.2, 0.16, DARK); }
    } else { bd.flat('grassOv', l.x0, l.z0, l.x1, l.z1, CURB + 0.02, 5); for (let k = 0; k < 6; k++) G.props.add(r.chance(0.6) ? 'palm' : 'bush', r.range(l.x0 + 1, l.x1 - 1), r.range(l.z0 + 1, l.z1 - 1), r.range(0, 6.28), r.range(0.8, 1.2)); G.props.add('bench', (l.x0 + l.x1) / 2, (l.z0 + l.z1) / 2, r.range(0, 6.28)); const dr = new RNG(hash2(l.x0 | 0, l.z0 | 0)); for (let k = 0; k < 14; k++) G.props.add(dr.pick(['tuft', 'tuft', 'flowers', 'rock']), dr.range(l.x0 + 1, l.x1 - 1), dr.range(l.z0 + 1, l.z1 - 1), dr.range(0, 6.28), dr.range(0.8, 1.3)); }
  }
}

function genNarrows(b, r) {
  blockSlab(b, 'dirt', lin(0x9a8a78, 1.2), 7);
  const S = SIDEWALK, x0 = b.x0 + S, z0 = b.z0 + S, x1 = b.x1 - S, z1 = b.z1 - S;
  const nz = r.int(2, 3), gap = r.chance(0.5) ? 3.5 : 1;
  const lots = splitLots(x0, z0, x1, z1, 3, nz, gap);
  for (const l of lots) { l.gap = gap; l.nx = 3; }
  for (const l of lots) {
    if (M.lotOverlaps(b, l.x0, l.z0, l.x1, l.z1)) continue;
    const bd = B((l.x0 + l.x1) / 2, (l.z0 + l.z1) / 2);
    const roll = r.next();
    if (!l.edge || roll < 0.2) { // vacant lot with junk
      if (r.chance(0.5)) bd.flat('asphaltOv', l.x0, l.z0, l.x1, l.z1, CURB + 0.01, 8, lin(0xb0b0b0));
      const n = r.int(1, 4);
      for (let k = 0; k < n; k++) G.props.add(r.pick(['dumpster', 'crate', 'crate', 'trash', 'bush', 'barrier']), r.range(l.x0 + 2, l.x1 - 2), r.range(l.z0 + 2, l.z1 - 2), r.range(0, 6.28));
      if (r.chance(0.35)) world.parked.push({ x: (l.x0 + l.x1) / 2, z: (l.z0 + l.z1) / 2, yaw: r.range(0, 6.28), tier: 'NARROWS' });
      if (l.edge && r.chance(0.6)) fenceAround(l, l.edge, r);
      const dr = new RNG(hash2(l.x0 | 0, l.z0 | 0) + 3);
      for (let k = 0; k < 7; k++) G.props.add(dr.pick(['tuft', 'tuft', 'bags', 'rock', 'barrel', 'tuft']), dr.range(l.x0 + 1.5, l.x1 - 1.5), dr.range(l.z0 + 1.5, l.z1 - 1.5), dr.range(0, 6.28), dr.range(0.8, 1.3));
      for (let k = 0; k < 3; k++) { const q = dr.range(2, 4); decal(dr.range(l.x0 + 3, l.x1 - 3), dr.range(l.z0 + 3, l.z1 - 3), q, q, dr.range(0, 6.28), dr.pick([DECAL.litter, DECAL.stain, DECAL.oil]), CURB + 0.02); }
      continue;
    }
    const projects = roll > 0.9;
    const h = projects ? snap(r.range(24, 36), 3) : snap(r.range(6, 16), 3);
    const st = projects ? 'apartment' : r.pick(['oldbrick', 'oldbrick', 'brick', 'oldbrick']);
    const o = building({ ...l, h, style: projects ? 'concrete' : st, tint: projects ? r.pick([0xa89a80, 0x9a8a78, 0x8a8478]) : undefined, r, shop: r.chance(0.7) ? l.edge : '', edge: l.edge, block: b });
    // graffiti on a street-facing wall
    if (r.chance(0.55)) graffiti(bd, l, r);
    const dr = o.dr;
    if (dr.chance(0.4)) graffiti(bd, l, dr);
    if (dr.chance(0.5)) graffiti(bd, l, dr, true);
    // washing strung across the alley to the next building east
    if (l.gap > 2 && l.i < l.nx - 1 && dr.chance(0.45)) {
      const z = dr.range(l.z0 + 2, l.z1 - 2), y = CURB + 5.3, xa = l.x1, xb = l.x1 + l.gap;
      bd.beam('flat', xa, y, z, xb, y - 0.05, z, 0.03, lin(0xd8d8d0));
      const n = dr.int(3, 5);
      for (let k = 0; k < n; k++) { const x = xa + (k + 0.5) * (xb - xa) / n, ww = dr.range(0.3, 0.5), hh = dr.range(0.45, 0.85), c = lin(dr.pick([0xe8e8e0, 0xc83a32, 0x2a6a8a, 0xd8c060, 0x7aa8d0, 0xe0a0b0, 0x404448]), 1.2); bd.quad('flat2', x - ww / 2, y - hh, z, x + ww / 2, y - hh, z, x + ww / 2, y - 0.02, z, x - ww / 2, y - 0.02, z, 0, 0, 1, 0, 0, 1, 1, c[0], c[1], c[2]); }
    }
    // bins and bags by the wall
    if (dr.chance(0.5) && l.edge) { const g = sideGeom(l, l.edge[0]); const t = dr.range(1.5, g.len - 1.5); const x = PX(g, t, 0.7), z = PZ(g, t, 0.7); if (!nearDoor(b, x, z, 3)) G.props.add(dr.pick(['bags', 'trash', 'crate']), x, z, dr.range(0, 6.28)); }
  }
}
function graffiti(bd, l, r, low = false) {
  const idx = r.int(0, 7), u0 = (idx % 4) * 0.25, v0 = 1 - (Math.floor(idx / 4) + 1) * 0.5;
  const s = r.pick(l.edge.split('')), w = low ? r.range(1.6, 2.6) : r.range(3, 5), y = low ? CURB + 4.45 : CURB + r.range(4.6, 6.5), e = low ? 0.06 : 0.05;
  if (s === 's') { const x = r.range(l.x0 + w, l.x1 - w); bd.quad('graffiti', x - w / 2, y, l.z1 + e, x + w / 2, y, l.z1 + e, x + w / 2, y + w, l.z1 + e, x - w / 2, y + w, l.z1 + e, 0, 0, 1, u0, v0, u0 + 0.25, v0 + 0.5); }
  else if (s === 'n') { const x = r.range(l.x0 + w, l.x1 - w); bd.quad('graffiti', x + w / 2, y, l.z0 - e, x - w / 2, y, l.z0 - e, x - w / 2, y + w, l.z0 - e, x + w / 2, y + w, l.z0 - e, 0, 0, -1, u0, v0, u0 + 0.25, v0 + 0.5); }
  else if (s === 'e') { const z = r.range(l.z0 + w, l.z1 - w); bd.quad('graffiti', l.x1 + e, y, z + w / 2, l.x1 + e, y, z - w / 2, l.x1 + e, y + w, z - w / 2, l.x1 + e, y + w, z + w / 2, 1, 0, 0, u0, v0, u0 + 0.25, v0 + 0.5); }
  else { const z = r.range(l.z0 + w, l.z1 - w); bd.quad('graffiti', l.x0 - e, y, z - w / 2, l.x0 - e, y, z + w / 2, l.x0 - e, y + w, z + w / 2, l.x0 - e, y + w, z - w / 2, -1, 0, 0, u0, v0, u0 + 0.25, v0 + 0.5); }
}
function fenceAround(l, edge, r) {
  void r;
  for (const s of edge) {
    if (s === 'n' || s === 's') { const z = s === 'n' ? l.z0 + 0.3 : l.z1 - 0.3; for (let x = l.x0 + 2; x < l.x1 - 5; x += 4) G.props.add('fence', x, z, 0); }
    else { const x = s === 'w' ? l.x0 + 0.3 : l.x1 - 0.3; for (let z = l.z0 + 2; z < l.z1 - 5; z += 4) G.props.add('fence', x, z, Math.PI / 2); }
  }
}
ctx.fenceAround = fenceAround;

function containerStack(bd, x, z, alongX, r, maxH = 3) {
  const cols = [0xb8452c, 0x2f6a9a, 0x3a7a4a, 0xc8a028, 0x8a8a8a, 0x5a3a7a, 0xd86a28, 0x1c4a5a];
  const L = 12.2, W = 2.5, Hc = 2.6, n = r.int(1, maxH);
  for (let k = 0; k < n; k++) {
    const c = lin(r.pick(cols), 1.4), y = CURB + k * Hc, dk = mulc(c, 0.55);
    if (alongX) {
      bd.box('metal', x - L / 2, y, z - W / 2, x + L / 2, y + Hc, z + W / 2, { col: c, tileW: 4, tileH: 2.6 });
      // corner posts and door bars
      bd.box('flat', x - L / 2 - 0.03, y + 0.15, z - W / 2 + 0.2, x + L / 2 + 0.03, y + Hc - 0.15, z + W / 2 - 0.2, { col: dk, noTop: true, sides: 'ew' });
    } else {
      bd.box('metal', x - W / 2, y, z - L / 2, x + W / 2, y + Hc, z + L / 2, { col: c, tileW: 4, tileH: 2.6 });
      bd.box('flat', x - W / 2 + 0.2, y + 0.15, z - L / 2 - 0.03, x + W / 2 - 0.2, y + Hc - 0.15, z + L / 2 + 0.03, { col: dk, noTop: true, sides: 'ns' });
    }
  }
  if (alongX) G.col.addBox(x - L / 2, z - W / 2, x + L / 2, z + W / 2, 0, CURB + n * Hc);
  else G.col.addBox(x - W / 2, z - L / 2, x + W / 2, z + L / 2, 0, CURB + n * Hc);
  return n * Hc;
}
ctx.containerStack = containerStack;

function genIronside(b, r) {
  blockSlab(b, 'tarmac', lin(0xffffff, 1.1), 10);
  const S = SIDEWALK, x0 = b.x0 + S, z0 = b.z0 + S, x1 = b.x1 - S, z1 = b.z1 - S;
  const lots = r.chance(0.5) ? splitLots(x0, z0, x1, z1, 2, 1, 10) : splitLots(x0, z0, x1, z1, 1, 2, 10);
  for (const l of lots) {
    if (M.lotOverlaps(b, l.x0, l.z0, l.x1, l.z1, 3)) {
      for (const h of splitLots(l.x0, l.z0, l.x1, l.z1, 2, 2, 5)) if (!M.lotOverlaps(b, h.x0, h.z0, h.x1, h.z1, 3) && r.chance(0.6)) yardLot(b, h, r);
      continue;
    }
    if (r.chance(0.28)) { yardLot(b, l, r); continue; }
    const m = r.range(3, 9), h = snap(r.range(8, 16), 4);
    const W = { x0: l.x0 + m, z0: l.z0 + m, x1: l.x1 - m, z1: l.z1 - m };
    const bd = B((W.x0 + W.x1) / 2, (W.z0 + W.z1) / 2);
    const flatRoof = r.chance(0.5);
    const o = building({ ...W, h, style: 'industrial', r, block: b, roof: flatRoof, edge: l.edge, door: false });
    const dr = o.dr;
    // roll-up doors with frames, hazard posts and a dock number
    const dc = lin(0x3a3e44), fc = lin(0xd8b020, 1.2);
    const n = Math.floor((W.x1 - W.x0) / 9);
    for (let k = 0; k < n; k++) {
      const x = W.x0 + 4.5 + k * 9, z = W.z1;
      // the frame is two jambs and a head round an open doorway; the roll-up door gives way to the real one of the warehouse
      // loaded in place behind it (world/inworld.js facade holes, game/inbldg.js)
      const frc = lin(0x8a8c8e); for (const [a, c] of [[x - 2.5, x - 2.2], [x + 2.2, x + 2.5]]) bd.box('concrete', a, CURB, z, c, CURB + 4.7, z + 0.12, { col: frc, tileW: 3, tileH: 3 });
      bd.box('concrete', x - 2.2, CURB + 4.4, z, x + 2.2, CURB + 4.7, z + 0.12, { col: frc, tileW: 3, tileH: 3, bottom: true });
      bd.quad('rolldoor', x - 2.2, CURB, z + 0.13, x + 2.2, CURB, z + 0.13, x + 2.2, CURB + 4.4, z + 0.13, x - 2.2, CURB + 4.4, z + 0.13, 0, 0, 1, 0, 0, 1.5, 3, dc[0], dc[1], dc[2]);
      for (const sx of [-2.6, 2.6]) bd.cyl('flat', x + sx, z + 0.6, 0.09, 0.09, CURB, CURB + 1.0, 6, fc, 2, 2);
      registerEntrance({ kind: 'warehouse', roll: true, x: x, z: z + 0.15, dirX: 0, dirZ: 1, w: 4.4, district: b.district.id, buildingRect: { ...W }, h, y: CURB, group: 'wh_' + Math.round(W.x0) + '_' + Math.round(W.z0) });
    }
    // flat roofs get rows of skylights and ventilators
    if (flatRoof && W.x1 - W.x0 > 12 && W.z1 - W.z0 > 10) { for (let z = W.z0 + 3; z < W.z1 - 3; z += 6) { bd.box('shiny', W.x0 + 2.5, o.y1, z, W.x1 - 2.5, o.y1 + 0.35, z + 1.3, { col: [0.14, 0.19, 0.26] }); bd.box('flat', W.x0 + 2.4, o.y1, z - 0.06, W.x1 - 2.4, o.y1 + 0.42, z, { col: lin(0x8a8e94), noTop: false }); } for (let k = 0; k < 3; k++) { const vx = dr.range(W.x0 + 2, W.x1 - 2), vz = dr.range(W.z0 + 2, W.z1 - 2); bd.cyl('metal', vx, vz, 0.45, 0.45, o.y1, o.y1 + 0.9, 8, lin(0xb0b4b8, 1.2), 2, 2); bd.cyl('metal', vx, vz, 0.6, 0.15, o.y1 + 0.9, o.y1 + 1.2, 8, lin(0x8a8e94, 1.2), 2, 2); } }
    // sawtooth north-light roof on the sheds without flat-roof plant
    if (!flatRoof && W.x1 - W.x0 > 14 && dr.chance(0.7)) {
      const y = o.y1, bays = Math.max(2, Math.round((W.z1 - W.z0) / 7)), bz = (W.z1 - W.z0) / bays, rise = 2.2, mc = lin(0x6a7078, 1.2);
      for (let k = 0; k < bays; k++) {
        const za = W.z0 + k * bz, zb = za + bz, hl = Math.hypot(bz, rise);
        bd.quad('shiny', W.x1, y, za, W.x0, y, za, W.x0, y + rise, za, W.x1, y + rise, za, 0, 0, -1, 0, 0, 1, 1, 0.2, 0.28, 0.32);
        bd.quad('roof', W.x0, y, zb, W.x1, y, zb, W.x1, y + rise, za, W.x0, y + rise, za, 0, bz / hl, rise / hl, 0, 0, (W.x1 - W.x0) / 6, hl / 6, mc[0], mc[1], mc[2]);
        bd.tri('concrete', W.x1, y, zb, W.x1, y, za, W.x1, y + rise, za, 1, 0, 0, mc[0], mc[1], mc[2]); bd.tri('concrete', W.x0, y, za, W.x0, y, zb, W.x0, y + rise, za, -1, 0, 0, mc[0], mc[1], mc[2]);
      }
    }
    if (r.chance(0.5)) { const cx = r.range(W.x0 + 3, W.x1 - 3), cz = r.range(W.z0 + 3, W.z1 - 3), sh = r.range(8, 16); bd.cyl('concrete', cx, cz, 1.2, 0.9, o.y1, o.y1 + sh, 8, lin(0x8a7a70)); bd.cyl('flat', cx, cz, 1.0, 0.95, o.y1 + sh - 1.6, o.y1 + sh - 0.8, 8, lin(0xb8261c), 2, 2, false); world.emitters.push({ type: 'stack', x: cx, y: o.y1 + 16, z: cz }); }
    // clutter in the apron
    for (let k = 0; k < 3; k++) G.props.add(r.pick(['crate', 'crate', 'dumpster', 'barrier', 'cone']), r.range(l.x0 + 1, l.x1 - 1), r.chance(0.5) ? l.z0 + r.range(0.6, m - 0.6) : l.z1 - r.range(0.6, m - 0.6), r.range(0, 6.28));
    if (r.chance(0.5)) world.parked.push({ x: l.x0 + m / 2, z: r.range(l.z0 + 6, l.z1 - 6), yaw: r.chance(0.5) ? 0 : Math.PI, tier: 'IRONSIDE' });
    // pipe run along the east wall, a loading dock on the north side, silos where the yard is wide enough
    const py = CURB + dr.range(3, 5.5), pc = lin(dr.pick([0x8a8e94, 0xb8a020, 0x6a8a9a]), 1.2);
    bd.beam('metal', W.x1 + 0.35, py, W.z0 + 1, W.x1 + 0.35, py, W.z1 - 1, 0.32, pc); bd.beam('metal', W.x1 + 0.35, py + 0.5, W.z0 + 1, W.x1 + 0.35, py + 0.5, W.z1 - 1, 0.2, pc);
    for (let z = W.z0 + 2; z < W.z1 - 1; z += 6) bd.beam('flat', W.x1 + 0.35, CURB, z, W.x1 + 0.35, py, z, 0.1, IRON);
    if (m > 4.2) { const dx0 = W.x0 + 2, dx1 = Math.min(W.x1 - 2, W.x0 + 16); bd.box('concrete', dx0, CURB, W.z0 - 2.2, dx1, CURB + 1.15, W.z0, { col: lin(0xa8a8a2), tileW: 3, tileH: 3 }); G.col.addBox(dx0, W.z0 - 2.2, dx1, W.z0, 0, CURB + 1.15, { noCam: true }); bd.slab('metal', dx0 - 0.3, CURB + 4.6, W.z0 - 2.8, dx1 + 0.3, CURB + 4.75, W.z0, lin(0x5a6068, 1.1), 3); for (let x = dx0 + 0.3; x < dx1; x += 5) bd.beam('flat', x, CURB + 4.6, W.z0 - 2.7, x, CURB + 5.6, W.z0, 0.06, IRON); }
    if (m > 6.4 && dr.chance(0.6)) { const sx = l.x1 - m / 2, cnt = dr.int(2, 3); for (let k = 0; k < cnt; k++) { const sz = l.z0 + m + 3 + k * 5.2, hh = dr.range(9, 13), sc = lin(0xc8ccd0, 1.2); bd.cyl('metal', sx, sz, 2.2, 2.2, CURB + 1.4, CURB + hh, 12, sc, 4, 4, false); bd.cyl('metal', sx, sz, 2.2, 0.3, CURB + hh, CURB + hh + 1.4, 12, mulc(sc, 0.85), 4, 4, false); bd.cyl('metal', sx, sz, 0.5, 2.2, CURB + 0.4, CURB + 1.4, 12, mulc(sc, 0.8), 4, 4, false); for (const [ox, oz] of [[-1.5, -1.5], [1.5, -1.5], [1.5, 1.5], [-1.5, 1.5]]) bd.beam('flat', sx + ox, CURB, sz + oz, sx + ox, CURB + 2, sz + oz, 0.16, IRON); G.col.addBox(sx - 1.8, sz - 1.8, sx + 1.8, sz + 1.8, 0, CURB + hh); } }
    for (let k = 0; k < 4; k++) { const px = dr.range(l.x0 + 1, l.x1 - 1), pz = dr.chance(0.5) ? l.z0 + dr.range(0.6, m - 0.6) : l.z1 - dr.range(0.6, m - 0.6); G.props.add(dr.pick(['barrel', 'barrel', 'pallet', 'pallet', 'tuft', 'bags']), px, pz, dr.range(0, 6.28)); }
    for (let k = 0; k < 4; k++) { const q = dr.range(2, 5); decal(dr.range(l.x0 + 2, l.x1 - 2), dr.chance(0.5) ? l.z0 + dr.range(1, m - 1) : l.z1 - dr.range(1, m - 1), q, q, dr.range(0, 6.28), dr.pick([DECAL.oil, DECAL.stain, DECAL.cracks, DECAL.tar]), CURB + 0.02); }
  }
}
function yardLot(b, l, r) {
  const bd = B((l.x0 + l.x1) / 2, (l.z0 + l.z1) / 2);
  const alongX = (l.x1 - l.x0) > (l.z1 - l.z0);
  if (alongX) { for (let z = l.z0 + 3; z < l.z1 - 2; z += 7) for (let x = l.x0 + 8; x < l.x1 - 7; x += 14) if (r.chance(0.6)) containerStack(bd, x, z, true, r); }
  else { for (let x = l.x0 + 3; x < l.x1 - 2; x += 7) for (let z = l.z0 + 8; z < l.z1 - 7; z += 14) if (r.chance(0.6)) containerStack(bd, x, z, false, r); }
  const dr = new RNG(hash2(l.x0 | 0, l.z0 | 0) + 9);
  for (let k = 0; k < 5; k++) { const q = dr.range(2.5, 6); decal(dr.range(l.x0 + 3, l.x1 - 3), dr.range(l.z0 + 3, l.z1 - 3), q, q, dr.range(0, 6.28), dr.pick([DECAL.oil, DECAL.stain, DECAL.cracks, DECAL.tar, DECAL.skid]), CURB + 0.02); }
}

function house(b, l, r, faceDir, big) {
  // l = lot rect; faceDir: 'n' or 's' (which way the front door faces)
  const bd = B((l.x0 + l.x1) / 2, (l.z0 + l.z1) / 2);
  const w = l.x1 - l.x0;
  const hw = big ? Math.min(w - 9, r.range(16, 22)) : Math.min(w - 7, r.range(9, 12)), hd = big ? r.range(12, 16) : r.range(8, 11);
  const front = big ? r.range(8, 11) : r.range(5, 7);
  const hx0 = l.x0 + (big ? 3 : 1.5), hx1 = hx0 + hw;
  const hz0 = faceDir === 's' ? l.z1 - front - hd : l.z0 + front, hz1 = hz0 + hd;
  const floors = big ? 2 : (r.chance(0.4) ? 2 : 1), h = floors * 3;
  const tint = r.pick(STYLE.house.tints), rc = lin(r.pick(ROOF_TINTS), 1.5);
  const o = building({ x0: hx0, z0: hz0, x1: hx1, z1: hz1, h, style: 'house', tint, r, roof: false, block: b, dress: false });
  const dr = o.dr, wallCol = lin(tint, STYLE.house.mul), trim = lin(0xf4f2ec, 1.3), fs = faceDir === 's' ? 1 : -1;
  const hipped = big || r.chance(0.5);
  if (hipped) bd.hip('shingle', hx0, hz0, hx1, hz1, CURB + h, big ? 2.6 : 2.0, rc);
  else bd.gable('shingle', hx0, hz0, hx1, hz1, CURB + h, 2.2, 'x', rc, 'flat', wallCol);
  // eaves board, gutters and downspouts, chimney
  bd.slab('flat', hx0 - 0.42, CURB + h - 0.16, hz0 - 0.42, hx1 + 0.42, CURB + h + 0.02, hz1 + 0.42, trim);
  { const gc = lin(dr.chance(0.6) ? 0xe8e8e4 : 0x5a4a3a, 1.2); for (const gz of [hz0 - 0.52, hz1 + 0.4]) bd.box('flat', hx0 - 0.5, CURB + h - 0.26, gz, hx1 + 0.5, CURB + h - 0.12, gz + 0.12, { col: gc, bottom: true }); for (const [gx, gz] of [[hx0 - 0.42, hz0 - 0.46], [hx1 + 0.36, hz0 - 0.46], [hx0 - 0.42, hz1 + 0.4], [hx1 + 0.36, hz1 + 0.4]]) bd.box('flat', gx, CURB, gz, gx + 0.07, CURB + h - 0.2, gz + 0.07, { col: gc }); }
  const chx = hx0 + hw * dr.range(0.2, 0.8), chz = (hz0 + hz1) / 2 + dr.range(-1, 1);
  bd.box('concrete', chx - 0.4, CURB + h, chz - 0.4, chx + 0.4, CURB + h + (big ? 3.6 : 3.0), chz + 0.4, { col: lin(0x8a5a48, 1.4), tileW: 1.5, tileH: 1.5 });
  // wing for big houses
  if (big) {
    const wz0 = faceDir === 's' ? hz0 - 6 : hz1, wz1 = wz0 + 6;
    building({ x0: hx0, z0: wz0, x1: hx0 + hw * 0.45, z1: wz1, h: 3, style: 'house', tint, r, roof: false, rect: false, dress: false });
    bd.hip('shingle', hx0, wz0, hx0 + hw * 0.45, wz1, CURB + 3, 1.8, rc);
    // pool with coping, a lounger umbrella
    const px0 = hx0 + hw * 0.55, pz0 = faceDir === 's' ? hz0 - 9 : hz1 + 3;
    bd.flat('concreteOv', px0 - 1, pz0 - 1, px0 + 8, pz0 + 6, CURB + 0.03, 3, lin(0xe8e4d8, 1.3));
    bd.flat('pool', px0, pz0, px0 + 7, pz0 + 5, CURB + 0.05, 1);
    G.props.add('umbrella', px0 + 7.6, pz0 + 2.5, dr.range(0, 6.28));
    for (let k = 0; k < 3; k++) G.props.addGlow(px0 + 1.2 + k * 2.3, CURB + 0.1, pz0 + 2.5, 0x5ad8ff, 3.2);
  }
  // front door with a porch: step, posts and a small roof
  const dz = faceDir === 's' ? hz1 + 0.06 : hz0 - 0.06, dxm = hx0 + hw * 0.5, dcol = lin(r.pick([0x7a2a22, 0x2a4a6a, 0x3a3a3a, 0x5a3a22]));
  const zf = faceDir === 's' ? hz1 : hz0, g = { ax: dxm, az: zf, tx: fs, tz: 0, dx: 0, dz: fs, len: 0 };
  // the door surround is two jambs and a head, so the doorway is open behind the painted door, which gives way to the real
  // door of the house when its rooms are loaded in place (world/inworld.js facade holes, game/inbldg.js)
  obox(bd, 'flat', g, -0.78, -0.6, 0, 0.09, CURB, CURB + 2.4, trim); obox(bd, 'flat', g, 0.6, 0.78, 0, 0.09, CURB, CURB + 2.4, trim); obox(bd, 'flat', g, -0.6, 0.6, 0, 0.09, CURB + 2.2, CURB + 2.4, trim, false, 4, { sides: FRONT3(g).sides, bottom: true });
  oquad(bd, 'doorpanel', g, -0.6, 0.6, 0.1, CURB, CURB + 2.2, dcol);
  obox(bd, 'doorpanel', g, 0.38, 0.44, 0.1, 0.16, CURB + 1.0, CURB + 1.12, [1.2, 1.0, 0.6]);
  const pw = big ? 3.2 : 2.0, pd = big ? 2.4 : 1.6;
  obox(bd, 'concrete', g, -pw, pw, 0, pd, CURB - 0.1, CURB + 0.22, lin(0xc0bcb0, 1.2), false, 2);
  obox(bd, 'flat', g, -pw - 0.2, pw + 0.2, 0, pd + 0.25, CURB + 2.7, CURB + 2.86, trim, true);
  b_slopePorch(bd, g, pw + 0.2, pd + 0.25, CURB + 2.86, rc);
  for (const t of [-pw + 0.12, pw - 0.12]) obox(bd, 'flat', g, t - 0.07, t + 0.07, pd - 0.14, pd, CURB + 0.22, CURB + 2.7, trim);
  G.props.addGlow(dxm, CURB + 2.5, zf + fs * 0.8, 0xffdca0, 3);
  registerEntrance({ kind: 'house', big, x: +dxm.toFixed(2), z: +(zf + fs * 0.12).toFixed(2), dirX: 0, dirZ: fs, w: 1.2, district: b.district.id, buildingRect: { x0: hx0, z0: hz0, x1: hx1, z1: hz1 }, floors, h, y: CURB });
  void dz;
  // driveway + garage door
  const gx0 = hx1 + 0.6, gx1 = Math.min(l.x1 - 0.5, gx0 + (big ? 6.5 : 3.6));
  const edgeZ = faceDir === 's' ? l.z1 : l.z0;
  const dwz0 = Math.min(edgeZ, faceDir === 's' ? hz1 - 5 : hz0 + 5), dwz1 = Math.max(edgeZ, faceDir === 's' ? hz1 - 5 : hz0 + 5);
  bd.flat('concreteOv', gx0, dwz0, gx1, dwz1, CURB + 0.03, 3, lin(0xb8b8b4));
  if (r.chance(big ? 0.85 : 0.6)) world.parked.push({ x: (gx0 + gx1) / 2, z: faceDir === 's' ? hz1 + 2.5 : hz0 - 2.5, yaw: faceDir === 's' ? 0 : Math.PI, tier: big ? 'VISTA' : 'EASTBROOK' });
  // a carport roof on posts beside the house
  { const cz0 = faceDir === 's' ? hz1 - 5 : hz0, cz1 = cz0 + 5; bd.slab('flat', gx0 - 0.1, CURB + 2.5, cz0, gx1 + 0.1, CURB + 2.66, cz1, trim); for (const z of [cz0 + 0.15, cz1 - 0.15]) bd.beam('flat', gx1 - 0.05, CURB, z, gx1 - 0.05, CURB + 2.5, z, 0.12, trim); const gz = faceDir === 's' ? cz0 + 0.1 : cz1 - 0.1; bd.box('flat', gx0, CURB, gz - 0.05, gx1, CURB + 2.5, gz + 0.05, { col: mulc(trim, 0.92), noTop: true }); }
  // path to door
  bd.flat('concreteOv', dxm - 0.7, Math.min(zf, edgeZ), dxm + 0.7, Math.max(zf, edgeZ), CURB + 0.03, 3, lin(0xc8c8c0));
  // garden
  const n = big ? 5 : 2;
  for (let k = 0; k < n; k++) {
    const tx = r.range(l.x0 + 1, l.x1 - 1), tz = r.range(l.z0 + 1, l.z1 - 1);
    if (tx > hx0 - 1.5 && tx < hx1 + 1.5 && tz > hz0 - 1.5 && tz < hz1 + 1.5) continue;
    if (tx > gx0 - 1 && tx < gx1 + 1) continue;
    G.props.add(r.pick(big ? ['oak', 'palm', 'cypress', 'bush'] : ['tree', 'tree2', 'bush', 'oak']), tx, tz, r.range(0, 6.28), r.range(0.8, 1.2));
  }
  // hedge on the side boundary
  const hc = lin(0x3f6a34, 1.3);
  bd.box('grass', l.x1 - 0.5, CURB, l.z0 + 1, l.x1, CURB + (big ? 1.8 : 1.0), l.z1 - 1, { col: hc, tileW: 3, tileH: 3 });
  G.col.addBox(l.x1 - 0.5, l.z0 + 1, l.x1, l.z1 - 1, 0, CURB + (big ? 1.8 : 1.0), { noCam: true });
  // front boundary: picket fence or low hedge with gaps for the path and drive, a mailbox, flower beds under the windows
  const fz = faceDir === 's' ? l.z1 - 0.35 : l.z0 + 0.35, picket = dr.chance(0.5);
  for (const [fa, fb] of [[l.x0 + 0.4, dxm - 1.1], [dxm + 1.1, gx0 - 0.3]]) {
    if (fb - fa < 1) continue;
    if (picket) { const nn = Math.max(1, Math.round((fb - fa) / 2)); for (let k = 0; k < nn; k++) G.props.add('picket', fa + (k + 0.5) * (fb - fa) / nn, fz, 0, (fb - fa) / nn / 2); }
    else bd.box('grass', fa, CURB, fz - 0.3, fb, CURB + 0.7, fz + 0.3, { col: hc, tileW: 3, tileH: 3 });
  }
  G.props.add('mailbox2', dxm + 1.5, fz + fs * 0.1, faceDir === 's' ? 0 : Math.PI);
  if (big) for (let k = 1; k < 4; k++) { const zz = zf + (fz - zf) * k / 4; G.props.addGlow(dxm - 0.9, CURB + 0.35, zz, 0xffe2b0, 1.8); G.props.addGlow(dxm + 0.9, CURB + 0.35, zz, 0xffe2b0, 1.8); }
  for (const t of [-hw * 0.3, hw * 0.3]) if (Math.abs(t) > pw + 0.6) G.props.add('flowers', dxm + t, zf + fs * 0.6, 0, dr.range(0.9, 1.2));
  { const bz0 = Math.min(zf, zf + fs * 1.1), bz1 = Math.max(zf, zf + fs * 1.1), mc = lin(0x3a2a1c); if (hx0 + 0.3 < dxm - pw - 0.4) bd.flat('paint', hx0 + 0.3, bz0, dxm - pw - 0.4, bz1, CURB + 0.012, 1, mc); if (dxm + pw + 0.4 < hx1 - 0.3) bd.flat('paint', dxm + pw + 0.4, bz0, hx1 - 0.3, bz1, CURB + 0.012, 1, mc); for (let k = 0; k < (big ? 6 : 3); k++) G.props.add(dr.chance(0.5) ? 'bush' : 'flowers', dr.range(hx0 + 0.6, hx1 - 0.6), (bz0 + bz1) / 2, dr.range(0, 6.28), dr.range(0.5, 0.8)); }
  for (let k = 0; k < (big ? 10 : 5); k++) { const tx = dr.range(l.x0 + 1, l.x1 - 1), tz = dr.range(l.z0 + 1, l.z1 - 1); if (tx > hx0 - 1 && tx < hx1 + 1 && tz > hz0 - 1 && tz < hz1 + 1) continue; if (tx > gx0 - 0.6 && tx < gx1 + 0.6) continue; if (Math.abs(tx - dxm) < 1.2) continue; G.props.add(dr.pick(['tuft', 'tuft', 'flowers', 'bush', 'rock']), tx, tz, dr.range(0, 6.28), dr.range(0.7, 1.2)); }
}
// small lean-to roof over a porch (face g, half width hw, depth d)
function b_slopePorch(bd, g, hw, d, y, col) {
  bd.slope('shingle', PX(g, -hw, d), y, PZ(g, -hw, d), PX(g, hw, d), y, PZ(g, hw, d), PX(g, hw, 0), y + 0.7, PZ(g, hw, 0), PX(g, -hw, 0), y + 0.7, PZ(g, -hw, 0), col, hw / 2, 0.5);
  for (const sg of [-1, 1]) bd.tri('flat', PX(g, sg * hw, 0), y, PZ(g, sg * hw, 0), PX(g, sg * hw, d), y, PZ(g, sg * hw, d), PX(g, sg * hw, 0), y + 0.7, PZ(g, sg * hw, 0), g.tx * sg, 0, g.tz * sg, col[0] * 0.8, col[1] * 0.8, col[2] * 0.8);
}
ctx.house = house;

function genSuburb(b, r, big) {
  blockSlab(b, 'grass', WHITE, 5);
  const S = SIDEWALK, x0 = b.x0 + S, z0 = b.z0 + S, x1 = b.x1 - S, z1 = b.z1 - S;
  const n = big ? 2 : 4, zm = (z0 + z1) / 2, w = (x1 - x0) / n;
  for (let k = 0; k < n; k++) {
    for (const side of ['n', 's']) {
      const l = { x0: x0 + k * w, x1: x0 + (k + 1) * w, z0: side === 'n' ? z0 : zm, z1: side === 'n' ? zm : z1 };
      if (M.lotOverlaps(b, l.x0, l.z0, l.x1, l.z1, 1)) continue;
      house(b, l, r, side, big);
    }
  }
}

// ---- points of interest (generic exterior)
// POI shops and the business their windows show (they are also listed in world.shopDoors with poi: id)
const POI_SHOP = { rosa: 'diner', cafe: 'cafe', jewel: 'jeweller', store1: 'store', store2: 'store', store3: 'store', store4: 'store', store5: 'store', gun1: 'gunshop', gun2: 'gunshop', gun3: 'gunshop', gun4: 'gunshop', gun5: 'gunshop', gun6: 'gunshop', gun7: 'gunshop', gun8: 'gunshop', cloth1: 'clothes', cloth2: 'clothes', cloth3: 'clothes' };
function poiBuilding(p, r) {
  if (p.civic || p.shopKind) return buildCivic(ctx, p, r); // church, fire station, car park, gas stations, car lot (civic.js)
  const R = p.rect, b = B((R.x0 + R.x1) / 2, (R.z0 + R.z1) / 2);
  const side = p.side.toLowerCase();
  const styleMap = { diner: 'pastel', brick: 'brick', store: 'pastel', clinic: 'office', police: 'stone', office: 'office', boutique: 'glass', showroom: 'glass', apartment: 'apartment', garage: 'industrial', industrial: 'industrial', club: 'concrete', bar: 'oldbrick', villa: 'house', modshop: 'industrial' };
  const st = styleMap[p.style] || 'brick';
  const shop = ['diner', 'store', 'boutique', 'showroom', 'brick', 'bar'].includes(p.style) ? side : '';
  const shopKind = POI_SHOP[p.id] || { diner: 'diner', store: 'store', boutique: 'clothes', showroom: 'lobby', bar: 'bar' }[p.style] || (p.kind === 'safehouse' ? 'laundromat' : 'store');
  const o = building({ ...R, h: p.h, style: st, tint: p.color, r, shop, edge: side, single: true, shopKind, shopName: p.name, door: false, balcony: false, variant: p.style === 'club' ? 9 : undefined, sign: false, awning: p.style === 'diner' || p.style === 'store', roof: p.style !== 'villa', block: p.block });
  if (POI_SHOP[p.id]) registerShop({ id: 'poi_' + p.id, poi: p.id, x: p.door.x, z: p.door.z, dirX: p.dir.x, dirZ: p.dir.z, w: p.w, kind: POI_SHOP[p.id], name: p.name, district: p.block.district.id, buildingRect: { ...p.rect }, alley: null, y: CURB }, p.block);
  const dx = p.dir.x, dz = p.dir.z;
  // name sign above the entrance
  const sw = Math.min(p.w - 2, p.style === 'club' ? 16 : 10);
  const sy = shop ? CURB + 4.6 : CURB + Math.min(p.h - sw / 4 - 0.3, 3.4);
  const gs = { ax: p.door.x, az: p.door.z, tx: dz, tz: -dx, dx, dz, len: 0 };
  if (p.style !== 'modshop') { // mod shops hang their own branded signs (game/modshop.js)
    obox(b, 'flat', gs, -sw / 2 - 0.12, sw / 2 + 0.12, 0, 0.46, sy - 0.1, sy + sw / 4 + 0.1, DARK);
    signQuad(b, p.name, p.door.x, p.door.z, sy, dx, dz, sw, 0.48);
    G.props.addGlow(p.door.x + dx * 1.2, sy + sw / 8, p.door.z + dz * 1.2, 0xffe8c8, 6);
  }
  if (p.kind || POI_SHOP[p.id]) doorway(p);
  if (p.style === 'garage') {
    // roll-up bays either side of the door
    const gc = lin(0x2a2d32), w = 5.5;
    for (const sgn of [-1, 1]) {
      obox(b, 'concrete', gs, sgn * 6 - w / 2 - 0.3, sgn * 6 + w / 2 + 0.3, 0, 0.14, CURB, CURB + 4.5, lin(0x8a8c8e), false, 3);
      oquad(b, 'metal', gs, sgn * 6 - w / 2, sgn * 6 + w / 2, 0.15, CURB, CURB + 4.2, gc, [0, 0, 2, 3]);
      for (const e of [-1, 1]) b.cyl('flat', PX(gs, sgn * 6 + e * (w / 2 + 0.4), 0.7), PZ(gs, sgn * 6 + e * (w / 2 + 0.4), 0.7), 0.09, 0.09, CURB, CURB + 1.0, 6, lin(0xd8b020, 1.2), 2, 2);
    }
  }
  if (p.style === 'club') {
    const nc = p.id === 'elysium' ? [3.2, 0.5, 2.6] : [0.5, 2.6, 3.2];
    b.box('nightglow', R.x0 - 0.12, CURB + p.h - 0.6, R.z0 - 0.12, R.x1 + 0.12, CURB + p.h - 0.3, R.z1 + 0.12, { noTop: true, col: nc });
    b.box('nightglow', R.x0 - 0.12, CURB + 0.4, R.z0 - 0.12, R.x1 + 0.12, CURB + 0.55, R.z1 + 0.12, { noTop: true, col: nc });
    // vertical light fins up the front and a canopy over the door
    for (let t = -sw / 2; t <= sw / 2 + 0.01; t += sw / 6) { if (Math.abs(t) < 2) continue; obox(b, 'nightglow', gs, t - 0.06, t + 0.06, 0, 0.1, CURB + 0.8, CURB + p.h - 1.2, mulc(nc, 0.8)); }
    obox(b, 'flat', gs, -3, 3, 0, 3.4, CURB + 3.1, CURB + 3.3, DARK, true); obox(b, 'nightglow', gs, -2.8, 2.8, 0.3, 3.2, CURB + 3.06, CURB + 3.1, nc, true);
    G.props.addGlow(p.door.x + dx * 3, CURB + 5, p.door.z + dz * 3, p.id === 'elysium' ? 0xff3df0 : 0x3df0ff, 14);
    // velvet rope bollards
    for (const sgn of [-1, 1]) for (let k = 1; k <= 2; k++) { const px = p.door.x + dz * 1.6 * sgn + dx * k * 1.4, pz = p.door.z - dx * 1.6 * sgn + dz * k * 1.4; b.cyl('shiny', px, pz, 0.06, 0.06, CURB, CURB + 1, 6, [1.2, 1.0, 0.5]); b.cyl('shiny', px, pz, 0.16, 0.16, CURB, CURB + 0.04, 8, [1.2, 1.0, 0.5]); if (k === 1) b.beam('flat', px, CURB + 0.9, pz, px + dx * 1.4, CURB + 0.9, pz + dz * 1.4, 0.05, lin(0x8a1420, 1.3)); }
  }
  if (p.style === 'police') {
    b.box('nightglow', p.door.x - 0.3 + dx * 0.5, CURB + 3.6, p.door.z - 0.3 + dz * 0.5, p.door.x + 0.3 + dx * 0.5, CURB + 4.0, p.door.z + 0.3 + dz * 0.5, { col: [0.4, 0.9, 3] });
    // steps, flag and cruisers parked out front
    obox(b, 'concrete', gs, -3, 3, 0.4, 1.6, CURB - 0.05, CURB + 0.12, lin(0xb8b4a8, 1.2), false, 3);
    const fx = PX(gs, -4.2, 1.2), fz = PZ(gs, -4.2, 1.2); b.beam('flat', fx, CURB, fz, fx, CURB + 8, fz, 0.1, lin(0xd0d0d0)); const fc = lin(0x1a3a8a, 1.3); b.quad('flat2', fx, CURB + 6.4, fz, fx + dz * 2.2, CURB + 6.4, fz - dx * 2.2, fx + dz * 2.2, CURB + 7.8, fz - dx * 2.2, fx, CURB + 7.8, fz, dx, 0, dz, 0, 0, 1, 1, fc[0], fc[1], fc[2]);
    for (const sgn of [-1, 1]) world.parked.push({ x: p.park.x + dz * 8 * sgn, z: p.park.z - dx * 8 * sgn, yaw: p.parkYaw, type: 'cruiser', fixed: true });
  }
  if (p.style === 'clinic') {
    const rc = [3, 0.3, 0.3];
    const cx = p.door.x + dx * 0.5, cz = p.door.z + dz * 0.5, y = CURB + Math.min(p.h - 2.4, 7);
    b.box('neon', cx - 0.25 - Math.abs(dz) * 0.5, y, cz - 0.25 - Math.abs(dx) * 0.5, cx + 0.25 + Math.abs(dz) * 0.5, y + 0.5, cz + 0.25 + Math.abs(dx) * 0.5, { col: rc });
    b.box('neon', cx - 0.25, y - 0.5, cz - 0.25, cx + 0.25, y + 1.0, cz + 0.25, { col: rc });
    obox(b, 'flat', gs, -4, 4, 0, 3.6, CURB + 3.2, CURB + 3.4, lin(0xe8e8e4, 1.2), true); for (const t of [-3.7, 3.7]) b.cyl('flat', PX(gs, t, 3.3), PZ(gs, t, 3.3), 0.1, 0.1, CURB, CURB + 3.2, 6, lin(0xe8e8e4, 1.2), 2, 2, false);
    world.parked.push({ x: p.park.x + dz * 9, z: p.park.z - dx * 9, yaw: p.parkYaw, type: 'medic', fixed: true });
  }
  if (p.style === 'diner') {
    // roadside pylon sign
    const px = p.door.x + dz * (p.w / 2 - 1) + dx * 2.2, pz = p.door.z - dx * (p.w / 2 - 1) + dz * 2.2;
    b.beam('flat', px, CURB, pz, px, CURB + 7.5, pz, 0.3, lin(0x8a8a8a));
    b.box('flat', px - 0.14 - Math.abs(dz) * 2.6, CURB + 7.3, pz - 0.14 - Math.abs(dx) * 2.6, px + 0.14 + Math.abs(dz) * 2.6, CURB + 8.75, pz + 0.14 + Math.abs(dx) * 2.6, { col: DARK });
    signQuad(b, p.name, px, pz, CURB + 7.4, dx, dz, 5, 0.2); signQuad(b, p.name, px, pz, CURB + 7.4, -dx, -dz, 5, 0.2);
    G.props.addGlow(px, CURB + 8, pz, 0xff6a5a, 8);
    // chrome trim band and red neon along the roofline
    b.box('shiny', R.x0 - 0.08, CURB + 4.44, R.z0 - 0.08, R.x1 + 0.08, CURB + 4.56, R.z1 + 0.08, { noTop: true, col: [0.8, 0.8, 0.84] });
    b.box('nightglow', R.x0 - 0.45, CURB + p.h - 0.42, R.z0 - 0.45, R.x1 + 0.45, CURB + p.h - 0.34, R.z1 + 0.45, { noTop: true, col: [3, 0.6, 0.5] });
  }
  if (p.style === 'showroom') {
    // display cars on the forecourt
    for (const sgn of [-1.5, -0.5, 0.5, 1.5]) world.parked.push({ x: p.door.x + dz * 6.5 * sgn + dx * 1.9, z: p.door.z - dx * 6.5 * sgn + dz * 1.9, yaw: p.faceYaw + 0.5, tier: 'SHOW', fixed: false, showroom: true });
  }
  if (p.style === 'villa') { b.hip('shingle', R.x0, R.z0, R.x1, R.z1, CURB + p.h, 3, lin(0x7a3a2a, 1.5)); b.slab('flat', R.x0 - 0.45, CURB + p.h - 0.18, R.z0 - 0.45, R.x1 + 0.45, CURB + p.h + 0.02, R.z1 + 0.45, lin(0xf4f2ec, 1.3)); world.parked.push({ x: p.park.x + dz * 10, z: p.park.z - dx * 10, yaw: p.parkYaw, tier: 'VISTA' }); }
  world.doors.push(p);
  return o;
}
ctx.poiBuilding = poiBuilding;

function buildBlocks() {
  for (const b of M.blocks) {
    const r = new RNG(hash2(b.bi + 7, b.bj + 13));
    b.rectStart = world.buildingRects.length;
    if (b.special) { /* landmarks.js */ }
    else {
      for (const p of b.lots) poiBuilding(p, r);
      const d = b.district.id;
      if (d === 'CROWN') genCrown(b, r);
      else if (d === 'MIDTOWN') genMidtown(b, r);
      else if (d === 'AZURE') genAzure(b, r);
      else if (d === 'NARROWS') genNarrows(b, r);
      else if (d === 'IRONSIDE' || d === 'DOCKS') genIronside(b, r);
      else if (d === 'VISTA') genSuburb(b, r, true);
      else genSuburb(b, r, false);
    }
    if (b.special !== 'estate' && b.special !== 'yard') blockStreetFurniture(b, r);
  }
}

// A back or side exit for every registered shop: a free spot on the ground just outside the building's rear or side wall.
function findAlleys() {
  const free = (x, z) => {
    if (M.isRoad(x, z) || Math.abs(M.groundHeight(x, z) - CURB) > 0.05) return false;
    for (const bx of G.col.query(x - 0.4, z - 0.4, x + 0.4, z + 0.4)) if (bx.y0 < 1.8 && bx.y1 > 0.4) return false;
    return true;
  };
  for (const e of world.shopDoors) {
    const R = e.buildingRect, cx = (R.x0 + R.x1) / 2, cz = (R.z0 + R.z1) / 2, cands = [];
    for (const off of [1.4, 0.8]) {
      if (e.dirZ) { const bz = e.dirZ > 0 ? R.z0 - off : R.z1 + off; cands.push([clamp(e.x, R.x0 + 1, R.x1 - 1), bz], [cx, bz], [R.x0 - off, cz], [R.x1 + off, cz], [R.x0 - off, (cz + (e.dirZ > 0 ? R.z0 : R.z1)) / 2], [R.x1 + off, (cz + (e.dirZ > 0 ? R.z0 : R.z1)) / 2]); }
      else { const bx = e.dirX > 0 ? R.x0 - off : R.x1 + off; cands.push([bx, clamp(e.z, R.z0 + 1, R.z1 - 1)], [bx, cz], [cx, R.z0 - off], [cx, R.z1 + off], [(cx + (e.dirX > 0 ? R.x0 : R.x1)) / 2, R.z0 - off], [(cx + (e.dirX > 0 ? R.x0 : R.x1)) / 2, R.z1 + off]); }
    }
    for (const [x, z] of cands) if (free(x, z)) { e.alley = { x: +x.toFixed(2), z: +z.toFixed(2) }; break; }
  }
}

// Contact shadow where things stand on the ground: vertical faces darken towards their foot (facades do this in their shader).
const NO_AO = new Set(['neon', 'nightglow', 'signs', 'billboards', 'graffiti', 'decal', 'paint', 'pool', 'sidewalk', 'asphalt', 'asphaltOv', 'grassOv', 'concreteOv', 'grass', 'sand', 'dirt', 'tarmac']);
function groundAO(b) {
  for (const [name, k] of b.buckets) {
    if (NO_AO.has(name) || Builder.AUX.has(name) || name.startsWith('road') || name.startsWith('cap')) continue;
    const p = k.p, n = k.n, c = k.c;
    for (let i = 0, nv = p.length / 3; i < nv; i++) {
      if (Math.abs(n[i * 3 + 1]) > 0.5) continue;
      const y = p[i * 3 + 1]; if (y > 2.8) continue;
      const x = p[i * 3], z = p[i * 3 + 2], g = (x > M.MAIN.x0 && x < M.MAIN.x1 && z > M.MAIN.z0 && z < M.MAIN.z1) ? (y < CURB - 0.01 ? 0 : CURB) : M.groundHeight(x, z), h = y - Math.max(g, 0);
      if (h > 1.3 || h < -0.5) continue;
      const f = 0.58 + 0.42 * Math.min(1, Math.max(0, h / 1.3));
      c[i * 3] *= f; c[i * 3 + 1] *= f; c[i * 3 + 2] *= f;
    }
  }
}

export function buildCity(scene) {
  const names = [...new Set(Object.values(M.POI).filter((p) => p.style !== 'modshop').map((p) => p.name))]; // mod shops paint their own signs
  names.push('MERIDIAN', 'PVX', 'ARRIVALS', 'DEPARTURES', 'HANGAR 7', 'AZURE PIER', 'VALENCIA ARENA', 'HALE', 'TICKETS');
  const dbg = typeof window !== 'undefined' && window.__TEST, t0 = performance.now(), lap = [];
  buildSignAtlas(names);
  makeMaterials(G.quality);
  world.root = new THREE.Group(); world.root.name = 'city'; scene.add(world.root);
  buildRoads(); lap.push(performance.now());
  buildBlocks(); lap.push(performance.now());
  buildLandmarks(ctx); lap.push(performance.now());
  findAlleys();
  for (const b of M.blocks) { b.rects = []; }
  for (const rc of world.buildingRects) if (rc.block) rc.block.rects.push(rc);
  buildSignals();
  let tris = 0, meshes = 0;
  for (const [k, b] of builders) {
    groundAO(b);
    const g = new THREE.Group(); g.name = 'chunk ' + k; g.matrixAutoUpdate = false;
    b.build(MATS, g);
    for (const m of g.children) { meshes++; tris += m.geometry.index.count / 3; }
    world.root.add(g); world.chunks.set(k, g);
  }
  builders.clear();
  world.stats = { tris, meshes };
  if (dbg) console.log('[t] city roads ' + (lap[0] - t0).toFixed(0) + ' blocks ' + (lap[1] - lap[0]).toFixed(0) + ' landmarks ' + (lap[2] - lap[1]).toFixed(0) + ' meshes ' + (performance.now() - lap[2]).toFixed(0) + ' ms, ' + tris + ' tris in ' + meshes + ' meshes');
  return world;
}

// Day/night and weather response of the city's materials
export function updateCityLighting(night, wet) {
  FX.uNight.value = night; FX.uWet.value = wet;
  const fog = G.scene && G.scene.fog;
  if (fog && fog.color) {
    const c = fog.color, lum = c.r * 0.3 + c.g * 0.5 + c.b * 0.2;
    FX.uSkyH.value.copy(c); FX.uSkyZ.value.setRGB(c.r * 0.5, c.g * 0.68, c.b * 1.02);
    FX.uDayK.value = clamp(lum / 0.45, 0.02, 1);
  } else FX.uDayK.value = clamp(1 - night * 0.95, 0.02, 1);
  MATS.signs.emissiveIntensity = 0.2 + night * 0.8;
  MATS.billboards.emissiveIntensity = 0.05 + night * 0.7;
  const g = 0.03 + night * 0.97;
  MATS.nightglow.color.setScalar(g);
}
