// City generator: turns the map layout into static geometry, colliders and props.
import * as THREE from 'three';
import { G } from '../g.js';
import { RNG, hash2, clamp } from '../util.js';
import { Builder, lin, WHITE } from './geo.js';
import { TEX, SIGN_UV, GENERIC_SIGNS, buildSignAtlas, BILLBOARD_COUNT } from './textures.js';
import * as M from './map.js';
import { buildLandmarks } from './landmarks.js';

const { PITCH, NX, NZ, CURB, SIDEWALK, ROAD_W } = M;
const CHUNK = 500;

export const MATS = {};
export const nightMats = []; // {mat, k} emissiveIntensity = k * night
export const world = {
  root: null, chunks: new Map(), parked: [], beacons: [], emitters: [], spinners: [], buildingRects: [],
  doors: [], billboards: [], pickupSpots: [], rampList: M.ramps, glowSigns: [],
};

function makeMaterials(q) {
  const hq = q.level >= 1;
  const lam = (o) => new THREE.MeshLambertMaterial({ vertexColors: true, ...o });
  const std = (o) => (hq ? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0, ...o }) : lam({ map: o.map, emissiveMap: o.emissiveMap, emissive: o.emissive, emissiveIntensity: o.emissiveIntensity, side: o.side }));
  const road = (map) => std({ map, roughness: 0.92 });
  MATS.asphalt = road(TEX.asphalt);
  for (let c = 1; c <= 3; c++) { MATS['road' + c] = road(TEX.roadMid[c]); MATS['cap' + c] = road(TEX.roadCap[c]); }
  world.roadMats = [MATS.asphalt, MATS.road1, MATS.road2, MATS.road3, MATS.cap1, MATS.cap2, MATS.cap3];
  for (const m of world.roadMats) { m.userData.noShadow = true; }
  MATS.sidewalk = lam({ map: TEX.sidewalk }); MATS.sidewalk.userData.noShadow = true;
  const facade = (name, T, o = {}, k = 1) => {
    const m = std({ map: T.map, emissiveMap: T.emissive, emissive: new THREE.Color(0xffffff), emissiveIntensity: 0, ...o });
    MATS[name] = m; nightMats.push({ mat: m, k });
  };
  facade('glass', TEX.glass, { roughness: 0.18, metalness: 0.7 }, 0.95);
  facade('office', TEX.office, { roughness: 0.6, metalness: 0.1 }, 0.9);
  facade('apartment', TEX.apartment, { roughness: 0.9 }, 1.1);
  facade('brick', TEX.brick, { roughness: 0.95 }, 1.0);
  facade('oldbrick', TEX.oldbrick, { roughness: 1 }, 0.9);
  facade('industrial', TEX.industrial, { roughness: 0.7, metalness: 0.2 }, 0.9);
  facade('house', TEX.house, { roughness: 0.9 }, 1.0);
  facade('storefront', TEX.storefront, { roughness: 0.5 }, 0.85);
  MATS.signs = lam({ map: TEX.signs, emissiveMap: TEX.signs, emissive: new THREE.Color(0xffffff), emissiveIntensity: 0.25 });
  MATS.signs.userData.noShadow = true;
  MATS.billboards = lam({ map: TEX.billboards, emissiveMap: TEX.billboards, emissive: new THREE.Color(0xffffff), emissiveIntensity: 0.1 });
  world.signMats = [MATS.signs, MATS.billboards];
  MATS.roof = lam({ map: TEX.roof });
  MATS.concrete = lam({ map: TEX.concrete });
  MATS.metal = std({ map: TEX.metal, roughness: 0.55, metalness: 0.35 });
  MATS.grass = lam({ map: TEX.grass }); MATS.grass.userData.noShadow = true;
  MATS.sand = lam({ map: TEX.sand }); MATS.sand.userData.noShadow = true;
  MATS.dirt = lam({ map: TEX.dirt }); MATS.dirt.userData.noShadow = true;
  MATS.wood = lam({ map: TEX.wood });
  MATS.tarmac = lam({ map: TEX.tarmac }); MATS.tarmac.userData.noShadow = true;
  MATS.flat = lam({});
  MATS.flat2 = lam({ side: THREE.DoubleSide });
  MATS.shiny = std({ roughness: 0.25, metalness: 0.8 });
  MATS.paint = lam({ polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }); MATS.paint.userData.noShadow = true;
  MATS.neon = new THREE.MeshBasicMaterial({ vertexColors: true }); MATS.neon.userData.noShadow = true; MATS.neon.userData.noReceive = true;
  MATS.nightglow = new THREE.MeshBasicMaterial({ vertexColors: true }); MATS.nightglow.userData.noShadow = true; MATS.nightglow.userData.noReceive = true;
  MATS.graffiti = lam({ map: TEX.graffiti, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  MATS.graffiti.userData.noShadow = true;
  const PO = { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 };
  MATS.pool = new THREE.MeshBasicMaterial({ color: 0x3fb6d8, transparent: true, opacity: 0.85, ...PO }); MATS.pool.userData.noShadow = true;
  MATS.asphaltOv = lam({ map: TEX.asphalt, ...PO }); MATS.grassOv = lam({ map: TEX.grass, ...PO }); MATS.concreteOv = lam({ map: TEX.concrete, ...PO });
  for (const k of ['asphaltOv', 'grassOv', 'concreteOv']) MATS[k].userData.noShadow = true;
}

// ---- chunk builders
const builders = new Map();
function B(x, z) {
  const k = Math.floor(x / CHUNK) + '|' + Math.floor(z / CHUNK);
  let b = builders.get(k); if (!b) { b = new Builder(); builders.set(k, b); } return b;
}

const STYLE = {
  glass: { mat: 'glass', tw: 24, th: 30, tints: [0x6f97c0, 0x49525e, 0x5f9f9a, 0xaa8a5e, 0x8fb2d4, 0x3f5a76, 0x7e8f9f, 0x55707e], mul: 1.5 },
  office: { mat: 'office', tw: 24, th: 28, tints: [0xd8d2c4, 0xbfc4c8, 0xc9b79a, 0xa9a9a4, 0xe2ddd0, 0xb8a890], mul: 1.6 },
  apartment: { mat: 'apartment', tw: 24, th: 24, tints: [0xe6ddc8, 0xd9c6a8, 0xcfd6da, 0xe8cdb8, 0xc8b8a0, 0xf0e8dc], mul: 1.6 },
  pastel: { mat: 'apartment', tw: 24, th: 24, tints: [0xf4e4d0, 0xf8d0c0, 0xc8e8e4, 0xfff0d8, 0xe8f0f8, 0xf6c8d4, 0xd0e8c8], mul: 1.7 },
  brick: { mat: 'brick', tw: 24, th: 24, tints: [0xa8503c, 0x8a4434, 0xb86a48, 0x7a5a4a, 0x9a7a5a, 0x6a4a40, 0xb08a6a], mul: 1.9 },
  oldbrick: { mat: 'oldbrick', tw: 24, th: 24, tints: [0x7a4a3c, 0x6a5348, 0x5c4a44, 0x80604c, 0x6e6258, 0x8a5a44], mul: 1.9 },
  industrial: { mat: 'industrial', tw: 16, th: 16, tints: [0x7a8a98, 0x8a9488, 0x9a7a5a, 0x6a7078, 0xa89a80, 0x5a7a8a, 0x8a6a5a], mul: 1.7 },
  house: { mat: 'house', tw: 12, th: 6, tints: [0xf0ece0, 0xe4d8c0, 0xc8d8e0, 0xd8c8b8, 0xb8c8b0, 0xe8d0c0, 0xa8b8c8, 0xe0e0d0], mul: 1.6 },
};
const ROOF_TINTS = [0x5a3a30, 0x3a3a40, 0x6a4a3a, 0x4a5a5a, 0x7a3a2a, 0x2e3438];
const AWNING = [0xc83a32, 0x2a6a8a, 0x2f8a52, 0xd8a028, 0x7a3a8a, 0x1c1c22, 0xd86a28];

const ctx = { B, lin, M, world, MATS, STYLE };

// Generic building. o: {x0,z0,x1,z1,h,style,tint,y0,shop:'nsew',sign:true,roof:true,collide:true,r}
function building(o) {
  const st = STYLE[o.style] || STYLE.office, r = o.r;
  const y0 = o.y0 ?? CURB, y1 = y0 + o.h;
  const b = B((o.x0 + o.x1) / 2, (o.z0 + o.z1) / 2);
  const tint = lin(o.tint ?? r.pick(st.tints), st.mul);
  const uOff = r.int(0, 7) / 8, vOff = r.int(0, 7) / 8;
  const roofCol = lin(o.roofTint ?? 0x8a8a88, 1.3);
  b.box(st.mat, o.x0, y0, o.z0, o.x1, y1, o.z1, { tileW: st.tw, tileH: o.th || st.th, col: tint, uOff, vOff, top: { mat: 'roof', col: roofCol, s: 8 } });
  if (o.collide !== false) G.col.addBox(o.x0, o.z0, o.x1, o.z1, 0, y1);
  if (o.rect !== false) world.buildingRects.push({ x0: o.x0, z0: o.z0, x1: o.x1, z1: o.z1, h: o.h, block: o.block });
  const w = o.x1 - o.x0, d = o.z1 - o.z0;
  // ground-floor shops
  if (o.shop) {
    const sh = 4.2, e = 0.12, base = lin(0xffffff, 1.5);
    const uo = r.int(0, 3) / 4;
    for (const s of o.shop) {
      let ax, az, bx, bz, len;
      if (s === 's') { ax = o.x0; az = o.z1 + e; bx = o.x1; bz = o.z1 + e; len = w; }
      else if (s === 'n') { ax = o.x1; az = o.z0 - e; bx = o.x0; bz = o.z0 - e; len = w; }
      else if (s === 'e') { ax = o.x1 + e; az = o.z1; bx = o.x1 + e; bz = o.z0; len = d; }
      else { ax = o.x0 - e; az = o.z0; bx = o.x0 - e; bz = o.z1; len = d; }
      if (len < 6) continue;
      const tiles = Math.max(1, Math.round(len / 8)) / 2;
      b.wall('storefront', ax, az, bx, bz, y0, y0 + sh, 16, sh, base, 0, 0, [uo, 0, uo + tiles, 1]);
      const dirx = s === 'e' ? 1 : s === 'w' ? -1 : 0, dirz = s === 's' ? 1 : s === 'n' ? -1 : 0;
      const mx = (ax + bx) / 2, mz = (az + bz) / 2;
      if (o.sign !== false && r.chance(0.75)) {
        const sw = Math.min(len - 2, r.range(5, 8.5));
        signQuad(b, o.signName || r.pick(GENERIC_SIGNS), mx + (dirz ? r.range(-(len - sw) / 2, (len - sw) / 2) * 0.6 : 0), mz + (dirx ? r.range(-(len - sw) / 2, (len - sw) / 2) * 0.6 : 0), y0 + sh + 0.15, dirx, dirz, sw, 0.14);
      }
      if (o.awning !== false && r.chance(0.5)) {
        const ac = lin(r.pick(AWNING), 1.2), out = 1.5;
        const tx = dirz ? (bx - ax) / len : 0, tz = dirx ? (bz - az) / len : 0;
        const al = len * 0.86, sx = mx - tx * al / 2, sz = mz - tz * al / 2, ex = mx + tx * al / 2, ez = mz + tz * al / 2;
        b.quad('flat2', sx + dirx * out, y0 + 2.75, sz + dirz * out, ex + dirx * out, y0 + 2.75, ez + dirz * out, ex, y0 + 3.5, ez, sx, y0 + 3.5, sz, dirx * 0.4, 0.9, dirz * 0.4, 0, 0, 1, 1, ac[0], ac[1], ac[2]);
        b.quad('flat2', sx + dirx * out, y0 + 2.45, sz + dirz * out, ex + dirx * out, y0 + 2.45, ez + dirz * out, ex + dirx * out, y0 + 2.75, ez + dirz * out, sx + dirx * out, y0 + 2.75, sz + dirz * out, dirx, 0, dirz, 0, 0, 1, 1, ac[0] * 0.8, ac[1] * 0.8, ac[2] * 0.8);
      }
    }
  }
  // rooftop clutter
  if (o.roof !== false && w > 8 && d > 8) {
    const n = r.int(1, 3 + Math.floor(w * d / 300));
    for (let i = 0; i < n; i++) {
      const cx = r.range(o.x0 + 2.5, o.x1 - 2.5), cz = r.range(o.z0 + 2.5, o.z1 - 2.5), t = r.next();
      if (t < 0.5) { const sx = r.range(1, 2.2), sz = r.range(1, 2.2); b.box('metal', cx - sx, y1, cz - sz, cx + sx, y1 + r.range(0.8, 1.8), cz + sz, { col: lin(0x9a9ea4, 1.2), tileW: 3, tileH: 3 }); }
      else if (t < 0.75) { b.box('concrete', cx - 1.6, y1, cz - 1.6, cx + 1.6, y1 + 2.8, cz + 1.6, { col: lin(0xa8a8a4), tileW: 4, tileH: 4 }); }
      else if (t < 0.9 && o.h < 60) { b.cyl('wood', cx, cz, 1.4, 1.4, y1 + 1.6, y1 + 4.2, 8, lin(0x8a6a4a, 1.2)); b.cyl('wood', cx, cz, 1.5, 0.1, y1 + 4.2, y1 + 5.0, 8, lin(0x5a4a3a)); for (const [ox, oz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) b.beam('flat', cx + ox, y1, cz + oz, cx + ox, y1 + 1.6, cz + oz, 0.15, lin(0x3a3a3a)); }
      else { b.beam('flat', cx, y1, cz, cx, y1 + r.range(4, 9), cz, 0.12, lin(0x5a5a5e)); }
    }
  }
  return { y1, tint };
}

// A sign quad facing (dirx,dirz), centred at x,z, bottom at y. Width w (4:1 aspect).
function signQuad(b, name, x, z, y, dirx, dirz, w, off = 0.1, h = null) {
  const uv = SIGN_UV[name] || SIGN_UV[GENERIC_SIGNS[0]]; if (!uv) return;
  h = h ?? w / 4;
  const cx = x + dirx * off, cz = z + dirz * off;
  // a viewer in front of the sign (at +dir) has right = (dirz, -dirx)
  const lx = cx - dirz * w / 2, lz = cz + dirx * w / 2, rx = cx + dirz * w / 2, rz = cz - dirx * w / 2;
  b.quad('signs', lx, y, lz, rx, y, rz, rx, y + h, rz, lx, y + h, lz, dirx, 0, dirz, uv.u0, uv.v0, uv.u1, uv.v1);
}
ctx.signQuad = signQuad; ctx.building = building;

// Dark doorway + light for enterable buildings
function doorway(p, w = 1.9, h = 2.5) {
  const b = B(p.door.x, p.door.z), dx = p.dir.x, dz = p.dir.z;
  const cx = p.door.x + dx * 0.16, cz = p.door.z + dz * 0.16;
  const lx = cx - dz * w / 2, lz = cz + dx * w / 2, rx = cx + dz * w / 2, rz = cz - dx * w / 2;
  const c = lin(0x1a1c20);
  b.quad('flat', lx, CURB, lz, rx, CURB, rz, rx, CURB + h, rz, lx, CURB + h, lz, dx, 0, dz, 0, 0, 1, 1, c[0], c[1], c[2]);
  const f = lin(0x3a3e46), j = 0.16;
  b.quad('flat', lx - dz * j, CURB, lz + dx * j, lx, CURB, lz, lx, CURB + h + j, lz, lx - dz * j, CURB + h + j, lz + dx * j, dx, 0, dz, 0, 0, 1, 1, f[0], f[1], f[2]);
  b.quad('flat', rx, CURB, rz, rx + dz * j, CURB, rz - dx * j, rx + dz * j, CURB + h + j, rz - dx * j, rx, CURB + h + j, rz, dx, 0, dz, 0, 0, 1, 1, f[0], f[1], f[2]);
  b.quad('nightglow', lx, CURB + h, lz, rx, CURB + h, rz, rx, CURB + h + 0.22, rz, lx, CURB + h + 0.22, lz, dx, 0, dz, 0, 0, 1, 1, 2.2, 1.9, 1.3);
  G.props.addGlow(cx + dx * 0.4, CURB + h + 0.3, cz + dz * 0.4, 0xffe2b0, 3.5);
}
ctx.doorway = doorway;

// ------------------------------------------------------------------ roads
function roadQuad(mat, sx, sz, ex, ez, hw, vS, vE, y = 0) {
  const dx = ex - sx, dz = ez - sz, len = Math.hypot(dx, dz); if (len < 0.01) return;
  const lx = dz / len * hw, lz = -dx / len * hw; // left
  B((sx + ex) / 2, (sz + ez) / 2).quad(mat, sx + lx, y, sz + lz, sx - lx, y, sz - lz, ex - lx, y, ez - lz, ex + lx, y, ez + lz, 0, 1, 0, 0, vS, 1, vE);
}
ctx.roadQuad = roadQuad;
function roadSegment(ax, az, bx, bz, cls, capA, capB) {
  const hw = ROAD_W[cls] / 2, len = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / len, uz = (bz - az) / len;
  const CAP = 9;
  let s = 0, e = len;
  if (capA && len > 2 * CAP + 6) { roadQuad('cap' + cls, ax + ux * CAP, az + uz * CAP, ax, az, hw, 1, 0); s = CAP; }
  if (capB && len > 2 * CAP + 6) { roadQuad('cap' + cls, bx - ux * CAP, bz - uz * CAP, bx, bz, hw, 1, 0); e = len - CAP; }
  // split long runs so they land in the right chunk
  const parts = Math.max(1, Math.round((e - s) / 48));
  for (let k = 0; k < parts; k++) {
    const t0 = s + (e - s) * k / parts, t1 = s + (e - s) * (k + 1) / parts;
    roadQuad('road' + cls, ax + ux * t0, az + uz * t0, ax + ux * t1, az + uz * t1, hw, t0 / 12, t1 / 12);
  }
}
function buildRoads() {
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
    const n = M.getNode(i, j);
    if (M.segV(i, j)) {
      const n2 = M.getNode(i, j + 1);
      if (i === 13 && j >= 19 && j <= 21) { /* bridge deck built in landmarks */ }
      else roadSegment(i * PITCH, j * PITCH + n.hwH, i * PITCH, (j + 1) * PITCH - n2.hwH, M.V_CLASS[i], n.isX, n2.isX);
    }
    if (M.segH(i, j)) {
      const n2 = M.getNode(i + 1, j);
      roadSegment(i * PITCH + n.hwV, j * PITCH, (i + 1) * PITCH - n2.hwV, j * PITCH, M.H_CLASS[j], n.isX, n2.isX);
    }
    if (n && n.isX) B(n.x, n.z).flat('asphalt', n.x - n.hwV, n.z - n.hwH, n.x + n.hwV, n.z + n.hwH, 0, 8);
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
  for (const s of sides) {
    const len = Math.hypot(s.bx - s.ax, s.bz - s.az), n = Math.max(2, Math.round(len / 40));
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) / n, x = s.ax + (s.bx - s.ax) * t, z = s.az + (s.bz - s.az) * t;
      if (nearDoor(b, x, z, 3)) continue;
      G.props.add(lampType, x, z, s.yaw);
      // clutter between lamps
      const t2 = (k + 0.5 + r.range(0.25, 0.75)) / n; if (t2 >= 0.97) continue;
      const cx = s.ax + (s.bx - s.ax) * t2, cz = s.az + (s.bz - s.az) * t2;
      if (nearDoor(b, cx, cz, 3.5)) continue;
      const roll = r.next();
      if (treeType && roll < 0.42) G.props.add(treeType, cx - s.nx * 0.3, cz - s.nz * 0.3, r.range(0, 6.28), r.range(0.8, 1.15));
      else if (roll < 0.52) G.props.add('trash', cx, cz, 0);
      else if (roll < 0.6) G.props.add('hydrant', cx, cz, s.yaw);
      else if (roll < 0.66 && d !== 'VISTA') G.props.add('newsbox', cx, cz, s.yaw);
      else if (roll < 0.72) G.props.add('mailbox', cx, cz, s.yaw);
      else if (roll < 0.78 && (d === 'MIDTOWN' || d === 'CROWN' || d === 'AZURE')) G.props.add('bench', cx - s.nx * 1.6, cz - s.nz * 1.6, s.yaw);
      else if (roll < 0.83 && d !== 'VISTA' && d !== 'EASTBROOK') G.props.add('meter', cx, cz, s.yaw);
      else if (roll < 0.86 && d !== 'VISTA') G.props.add('phone', cx - s.nx * 1.4, cz - s.nz * 1.4, s.yaw);
      else if (roll < 0.9 && (d === 'MIDTOWN' || d === 'NARROWS' || d === 'CROWN')) G.props.add('busstop', cx - s.nx * 1.7, cz - s.nz * 1.7, s.yaw);
    }
  }
}
function nearDoor(b, x, z, rad) {
  for (const p of b.lots) if (Math.abs(p.door.x - x) < rad + 1 && Math.abs(p.door.z - z) < rad + 1) return true;
  return false;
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
  // podium
  const ph = snap(r.range(8, 16), 3.75);
  const pin = r.range(0, 2);
  const P = { x0: l.x0 + pin, z0: l.z0 + pin, x1: l.x1 - pin, z1: l.z1 - pin };
  building({ ...P, h: ph, style: st, tint, r, shop: l.edge, sign: true, roof: false, block: b });
  const inset = Math.min(w, d) * r.range(0.1, 0.2);
  let T = { x0: P.x0 + inset, z0: P.z0 + inset, x1: P.x1 - inset, z1: P.z1 - inset };
  const arche = r.next(), y0 = CURB + ph;
  const glowCol = r.pick([[2.2, 2.0, 1.5], [1.2, 1.9, 2.4], [2.4, 1.3, 0.6], [1.4, 2.4, 1.8], [2.4, 2.4, 2.4]]);
  let top = y0;
  if (arche < 0.35) { // simple shaft
    const o = building({ ...T, y0, h: H - ph, style: st, tint, r, rect: false, roof: true }); top = o.y1;
  } else if (arche < 0.62) { // tiered
    let hLeft = H - ph, yy = y0; const tiers = r.int(2, 3);
    for (let t = 0; t < tiers; t++) {
      const th = snap(hLeft * (t === tiers - 1 ? 1 : r.range(0.4, 0.6)), 3.75);
      const o = building({ ...T, y0: yy, h: th, style: st, tint, r, rect: false, roof: t === tiers - 1 });
      yy = o.y1; hLeft -= th; const s2 = Math.min(T.x1 - T.x0, T.z1 - T.z0) * 0.12; T = { x0: T.x0 + s2, z0: T.z0 + s2, x1: T.x1 - s2, z1: T.z1 - s2 };
      if (hLeft <= 6) break;
    }
    top = yy;
  } else if (arche < 0.8) { // twin slabs with core
    const ax = (T.x1 - T.x0) > (T.z1 - T.z0);
    const g = (ax ? (T.x1 - T.x0) : (T.z1 - T.z0)) * 0.12;
    const A = ax ? { x0: T.x0, z0: T.z0, x1: (T.x0 + T.x1) / 2 - g, z1: T.z1 } : { x0: T.x0, z0: T.z0, x1: T.x1, z1: (T.z0 + T.z1) / 2 - g };
    const Bz = ax ? { x0: (T.x0 + T.x1) / 2 + g, z0: T.z0, x1: T.x1, z1: T.z1 } : { x0: T.x0, z0: (T.z0 + T.z1) / 2 + g, x1: T.x1, z1: T.z1 };
    const o1 = building({ ...A, y0, h: H - ph, style: st, tint, r, rect: false });
    building({ ...Bz, y0, h: snap((H - ph) * r.range(0.7, 0.95), 3.75), style: st, tint, r, rect: false });
    const C = ax ? { x0: A.x1, z0: T.z0 + (T.z1 - T.z0) * 0.3, x1: Bz.x0, z1: T.z1 - (T.z1 - T.z0) * 0.3 } : { x0: T.x0 + (T.x1 - T.x0) * 0.3, z0: A.z1, x1: T.x1 - (T.x1 - T.x0) * 0.3, z1: Bz.z0 };
    building({ ...C, y0, h: (H - ph) * 0.9, style: 'office', tint: 0x6a6e74, r, rect: false, roof: false, collide: false });
    top = o1.y1;
  } else if (arche < 0.92) { // cylinder
    const cx = (T.x0 + T.x1) / 2, cz = (T.z0 + T.z1) / 2, rad = Math.min(T.x1 - T.x0, T.z1 - T.z0) / 2;
    const col = lin(tint, STYLE.glass.mul);
    bd.cyl('glass', cx, cz, rad, rad, y0, y0 + H - ph, 20, col, 24, 30);
    bd.cyl('roof', cx, cz, rad * 0.5, rad * 0.5, y0 + H - ph, y0 + H - ph + 5, 12, lin(0x8a8a88));
    G.col.addBox(cx - rad * 0.75, cz - rad * 0.75, cx + rad * 0.75, cz + rad * 0.75, y0, y0 + H - ph);
    top = y0 + H - ph + 5;
  } else { // wedge top
    const o = building({ ...T, y0, h: H - ph - 14, style: st, tint, r, rect: false, roof: false });
    const col = lin(tint, STYLE[st].mul);
    const yy = o.y1, rise = 14;
    bd.quad(STYLE[st].mat, T.x0, yy, T.z1, T.x1, yy, T.z1, T.x1, yy + rise, T.z1, T.x0, yy + rise, T.z1, 0, 0, 1, 0, 0, (T.x1 - T.x0) / 24, rise / 30, col[0], col[1], col[2]);
    bd.tri(STYLE[st].mat, T.x1, yy, T.z1, T.x1, yy, T.z0, T.x1, yy + rise, T.z1, 1, 0, 0, col[0], col[1], col[2], 0, 0, 1, 0, 0, 0.4);
    bd.tri(STYLE[st].mat, T.x0, yy, T.z0, T.x0, yy, T.z1, T.x0, yy + rise, T.z1, -1, 0, 0, col[0], col[1], col[2], 0, 0, 1, 0, 1, 0.4);
    const hl = Math.hypot(T.z1 - T.z0, rise);
    bd.quad('shiny', T.x1, yy, T.z0, T.x0, yy, T.z0, T.x0, yy + rise, T.z1, T.x1, yy + rise, T.z1, 0, (T.z1 - T.z0) / hl, -rise / hl, 0, 0, 1, 1, 0.5, 0.55, 0.6);
    top = yy + rise;
  }
  // crown glow band + beacon
  if (r.chance(0.7) && arche < 0.8) {
    const e = 0.2;
    bd.box('nightglow', T.x0 - e, top - 1.6, T.z0 - e, T.x1 + e, top - 0.9, T.z1 + e, { noTop: true, col: glowCol });
  }
  if (top > 110) {
    const cx = (T.x0 + T.x1) / 2, cz = (T.z0 + T.z1) / 2, sp = r.range(10, 28);
    bd.beam('flat', cx, top, cz, cx, top + sp, cz, 0.5, lin(0x6a6e74));
    world.beacons.push({ x: cx, y: top + sp + 0.4, z: cz });
  } else if (top > 70 && r.chance(0.5)) world.beacons.push({ x: T.x0 + 1, y: top + 1.2, z: T.z0 + 1 });
}
ctx.tower = tower;

function genMidtown(b, r) {
  blockSlab(b, 'asphalt', lin(0xffffff, 1.0), 8);
  const S = SIDEWALK, x0 = b.x0 + S, z0 = b.z0 + S, x1 = b.x1 - S, z1 = b.z1 - S;
  const nx = r.int(2, 3), nz = r.int(2, 3);
  const lots = splitLots(x0, z0, x1, z1, nx, nz, r.chance(0.5) ? 4.5 : 1.2);
  for (const l of lots) {
    if (M.lotOverlaps(b, l.x0, l.z0, l.x1, l.z1)) continue;
    if (!l.edge) { if (r.chance(0.5)) parkingLot(b, l, r); continue; }
    const st = r.pick(['brick', 'apartment', 'office', 'brick', 'apartment', 'glass']);
    const tall = b.district.id === 'MIDTOWN' ? r.range(12, 46) : r.range(10, 30);
    const h = snap(tall, 3);
    // setback from the lot's inner sides so there are light wells
    const sh = { x0: l.x0, z0: l.z0, x1: l.x1, z1: l.z1 };
    if (!l.edge.includes('n') && !l.edge.includes('s')) { }
    building({ ...sh, h, style: st, r, shop: l.edge, block: b });
    if (r.chance(0.16)) billboard(b, l, h, r);
  }
}
function parkingLot(b, l, r) {
  const bd = B((l.x0 + l.x1) / 2, (l.z0 + l.z1) / 2);
  bd.flat('asphaltOv', l.x0, l.z0, l.x1, l.z1, CURB + 0.01, 8);
  const n = Math.floor((l.x1 - l.x0 - 2) / 2.8);
  const c = lin(0xe0e0d8);
  for (let i = 0; i <= n; i++) { const x = l.x0 + 1 + i * 2.8; bd.flat('paint', x - 0.06, l.z0 + 1, x + 0.06, l.z0 + 6, CURB + 0.02, 1, c); }
  for (let i = 0; i < n; i++) if (r.chance(0.45)) world.parked.push({ x: l.x0 + 2.4 + i * 2.8, z: l.z0 + 3.5, yaw: r.chance(0.5) ? 0 : Math.PI, tier: b.district.id });
}
ctx.parkingLot = parkingLot;
function billboard(b, l, h, r) {
  const bd = B((l.x0 + l.x1) / 2, (l.z0 + l.z1) / 2);
  const idx = r.int(0, BILLBOARD_COUNT - 1), u0 = (idx % 2) * 0.5, v0 = 1 - (Math.floor(idx / 2) + 1) * 0.25;
  const y = CURB + h + 2.2, w = 12, hh = 6;
  const cx = (l.x0 + l.x1) / 2, cz = (l.z0 + l.z1) / 2;
  const alongX = l.edge.includes('n') || l.edge.includes('s');
  const face = l.edge.includes('s') ? 1 : l.edge.includes('n') ? -1 : l.edge.includes('e') ? 1 : -1;
  const sc = lin(0x2a2c30);
  if (alongX) {
    const z = face > 0 ? l.z1 - 1 : l.z0 + 1;
    if (face > 0) bd.quad('billboards', cx - w / 2, y, z, cx + w / 2, y, z, cx + w / 2, y + hh, z, cx - w / 2, y + hh, z, 0, 0, 1, u0, v0, u0 + 0.5, v0 + 0.25);
    else bd.quad('billboards', cx + w / 2, y, z, cx - w / 2, y, z, cx - w / 2, y + hh, z, cx + w / 2, y + hh, z, 0, 0, -1, u0, v0, u0 + 0.5, v0 + 0.25);
    bd.box('flat', cx - w / 2 - 0.2, y - 0.2, z - face * 0.35 - 0.15, cx + w / 2 + 0.2, y + hh + 0.2, z - face * 0.35 + 0.15, { col: sc });
    bd.beam('flat', cx - 4, CURB + h, z - face * 0.4, cx - 4, y, z - face * 0.4, 0.3, sc); bd.beam('flat', cx + 4, CURB + h, z - face * 0.4, cx + 4, y, z - face * 0.4, 0.3, sc);
    G.props.addGlow(cx, y + hh + 0.6, z + face * 1.2, 0xfff0d8, 9);
  } else {
    const x = face > 0 ? l.x1 - 1 : l.x0 + 1;
    if (face > 0) bd.quad('billboards', x, y, cz + w / 2, x, y, cz - w / 2, x, y + hh, cz - w / 2, x, y + hh, cz + w / 2, 1, 0, 0, u0, v0, u0 + 0.5, v0 + 0.25);
    else bd.quad('billboards', x, y, cz - w / 2, x, y, cz + w / 2, x, y + hh, cz + w / 2, x, y + hh, cz - w / 2, -1, 0, 0, u0, v0, u0 + 0.5, v0 + 0.25);
    bd.box('flat', x - face * 0.35 - 0.15, y - 0.2, cz - w / 2 - 0.2, x - face * 0.35 + 0.15, y + hh + 0.2, cz + w / 2 + 0.2, { col: sc });
    bd.beam('flat', x - face * 0.4, CURB + h, cz - 4, x - face * 0.4, y, cz - 4, 0.3, sc); bd.beam('flat', x - face * 0.4, CURB + h, cz + 4, x - face * 0.4, y, cz + 4, 0.3, sc);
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
      building({ ...l, h, style: 'pastel', r, shop: l.edge, block: b });
      // neon trim along the roofline
      const nc = r.pick([[3, 0.5, 1.6], [0.4, 2.6, 3], [3, 2.2, 0.4], [1.4, 3, 0.8]]);
      bd.box('nightglow', l.x0 - 0.1, CURB + h - 0.5, l.z0, l.x0 + 0.05, CURB + h - 0.25, l.z1, { noTop: true, col: nc });
    } else if (r.chance(0.82)) {
      const m = r.range(3, 7);
      const h = snap(r.range(24, 78), 3), st = r.chance(0.3) ? 'glass' : 'pastel';
      const T = { x0: l.x0 + m, z0: l.z0 + m, x1: l.x1 - m, z1: l.z1 - m };
      const o = building({ ...T, h, style: st, r, block: b, shop: r.chance(0.4) ? l.edge : '' });
      // balcony slabs on the west (ocean) face
      if (st === 'pastel') { const bc = lin(0xf4f0e8, 1.3); for (let y = CURB + 3; y < o.y1 - 2; y += 3) bd.box('flat', T.x0 - 1.3, y, T.z0 + 1, T.x0, y + 0.18, T.z1 - 1, { col: bc }); }
      // pool or palms in the margin
      if (m > 4.5 && r.chance(0.6)) { bd.flat('pool', l.x0 + 0.6, l.z0 + 0.6, l.x0 + m - 0.8, l.z0 + (l.z1 - l.z0) * 0.5, CURB + 0.03, 1); }
      for (let k = 0; k < 3; k++) G.props.add('palm', r.range(l.x0 + 0.5, l.x1 - 0.5), r.chance(0.5) ? l.z0 + r.range(0.5, m - 1) : l.z1 - r.range(0.5, m - 1), r.range(0, 6.28), r.range(0.8, 1.1));
      if (o.y1 > 60) world.beacons.push({ x: T.x0 + 1, y: o.y1 + 1, z: T.z0 + 1 });
    } else { bd.flat('grassOv', l.x0, l.z0, l.x1, l.z1, CURB + 0.02, 5); for (let k = 0; k < 6; k++) G.props.add(r.chance(0.6) ? 'palm' : 'bush', r.range(l.x0 + 1, l.x1 - 1), r.range(l.z0 + 1, l.z1 - 1), r.range(0, 6.28), r.range(0.8, 1.2)); G.props.add('bench', (l.x0 + l.x1) / 2, (l.z0 + l.z1) / 2, r.range(0, 6.28)); }
  }
}

function genNarrows(b, r) {
  blockSlab(b, 'dirt', lin(0x9a8a78, 1.2), 7);
  const S = SIDEWALK, x0 = b.x0 + S, z0 = b.z0 + S, x1 = b.x1 - S, z1 = b.z1 - S;
  const lots = splitLots(x0, z0, x1, z1, 3, r.int(2, 3), r.chance(0.5) ? 3.5 : 1);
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
      continue;
    }
    const projects = roll > 0.9;
    const h = projects ? snap(r.range(24, 36), 3) : snap(r.range(6, 16), 3);
    const st = projects ? 'apartment' : r.pick(['oldbrick', 'oldbrick', 'brick', 'oldbrick']);
    const o = building({ ...l, h, style: st, tint: projects ? r.pick([0xa89a80, 0x9a8a78, 0x8a8478]) : undefined, r, shop: r.chance(0.7) ? l.edge : '', block: b });
    // graffiti on a street-facing wall
    if (r.chance(0.55)) graffiti(bd, l, r);
    void o;
  }
}
function graffiti(bd, l, r) {
  const idx = r.int(0, 7), u0 = (idx % 4) * 0.25, v0 = 1 - (Math.floor(idx / 4) + 1) * 0.5;
  const s = r.pick(l.edge.split('')), w = r.range(3, 5), y = CURB + r.range(4.4, 6.5), e = 0.05;
  if (s === 's') { const x = r.range(l.x0 + w, l.x1 - w); bd.quad('graffiti', x - w / 2, y, l.z1 + e, x + w / 2, y, l.z1 + e, x + w / 2, y + w, l.z1 + e, x - w / 2, y + w, l.z1 + e, 0, 0, 1, u0, v0, u0 + 0.25, v0 + 0.5); }
  else if (s === 'n') { const x = r.range(l.x0 + w, l.x1 - w); bd.quad('graffiti', x + w / 2, y, l.z0 - e, x - w / 2, y, l.z0 - e, x - w / 2, y + w, l.z0 - e, x + w / 2, y + w, l.z0 - e, 0, 0, -1, u0, v0, u0 + 0.25, v0 + 0.5); }
  else if (s === 'e') { const z = r.range(l.z0 + w, l.z1 - w); bd.quad('graffiti', l.x1 + e, y, z + w / 2, l.x1 + e, y, z - w / 2, l.x1 + e, y + w, z - w / 2, l.x1 + e, y + w, z + w / 2, 1, 0, 0, u0, v0, u0 + 0.25, v0 + 0.5); }
  else { const z = r.range(l.z0 + w, l.z1 - w); bd.quad('graffiti', l.x0 - e, y, z - w / 2, l.x0 - e, y, z + w / 2, l.x0 - e, y + w, z + w / 2, l.x0 - e, y + w, z - w / 2, -1, 0, 0, u0, v0, u0 + 0.25, v0 + 0.5); }
}
function fenceAround(l, edge, r) {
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
    const c = lin(r.pick(cols), 1.4);
    if (alongX) bd.box('metal', x - L / 2, CURB + k * Hc, z - W / 2, x + L / 2, CURB + (k + 1) * Hc, z + W / 2, { col: c, tileW: 4, tileH: 2.6 });
    else bd.box('metal', x - W / 2, CURB + k * Hc, z - L / 2, x + W / 2, CURB + (k + 1) * Hc, z + L / 2, { col: c, tileW: 4, tileH: 2.6 });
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
    const o = building({ ...W, h, style: 'industrial', r, block: b, roof: r.chance(0.5) });
    // roll-up doors
    const dc = lin(0x3a3e44);
    const n = Math.floor((W.x1 - W.x0) / 9);
    for (let k = 0; k < n; k++) { const x = W.x0 + 4.5 + k * 9; bd.quad('metal', x - 2.2, CURB, W.z1 + 0.06, x + 2.2, CURB, W.z1 + 0.06, x + 2.2, CURB + 4.4, W.z1 + 0.06, x - 2.2, CURB + 4.4, W.z1 + 0.06, 0, 0, 1, 0, 0, 1.5, 1.5, dc[0], dc[1], dc[2]); }
    if (r.chance(0.5)) { const cx = r.range(W.x0 + 3, W.x1 - 3), cz = r.range(W.z0 + 3, W.z1 - 3); bd.cyl('concrete', cx, cz, 1.2, 0.9, o.y1, o.y1 + r.range(8, 16), 8, lin(0x8a7a70)); world.emitters.push({ type: 'stack', x: cx, y: o.y1 + 16, z: cz }); }
    // clutter in the apron
    for (let k = 0; k < 3; k++) G.props.add(r.pick(['crate', 'crate', 'dumpster', 'barrier', 'cone']), r.range(l.x0 + 1, l.x1 - 1), r.chance(0.5) ? l.z0 + r.range(0.6, m - 0.6) : l.z1 - r.range(0.6, m - 0.6), r.range(0, 6.28));
    if (r.chance(0.5)) world.parked.push({ x: l.x0 + m / 2, z: r.range(l.z0 + 6, l.z1 - 6), yaw: r.chance(0.5) ? 0 : Math.PI, tier: 'IRONSIDE' });
  }
}
function yardLot(b, l, r) {
  const bd = B((l.x0 + l.x1) / 2, (l.z0 + l.z1) / 2);
  const alongX = (l.x1 - l.x0) > (l.z1 - l.z0);
  if (alongX) { for (let z = l.z0 + 3; z < l.z1 - 2; z += 7) for (let x = l.x0 + 8; x < l.x1 - 7; x += 14) if (r.chance(0.6)) containerStack(bd, x, z, true, r); }
  else { for (let x = l.x0 + 3; x < l.x1 - 2; x += 7) for (let z = l.z0 + 8; z < l.z1 - 7; z += 14) if (r.chance(0.6)) containerStack(bd, x, z, false, r); }
}

function house(b, l, r, faceDir, big) {
  // l = lot rect; faceDir: 'n' or 's' (which way the front door faces)
  const bd = B((l.x0 + l.x1) / 2, (l.z0 + l.z1) / 2);
  const w = l.x1 - l.x0, d = l.z1 - l.z0;
  const hw = big ? Math.min(w - 9, r.range(16, 22)) : Math.min(w - 7, r.range(9, 12)), hd = big ? r.range(12, 16) : r.range(8, 11);
  const front = big ? r.range(8, 11) : r.range(5, 7);
  const hx0 = l.x0 + (big ? 3 : 1.5), hx1 = hx0 + hw;
  const hz0 = faceDir === 's' ? l.z1 - front - hd : l.z0 + front, hz1 = hz0 + hd;
  const floors = big ? 2 : (r.chance(0.4) ? 2 : 1), h = floors * 3;
  const tint = r.pick(STYLE.house.tints), rc = lin(r.pick(ROOF_TINTS), 1.3);
  building({ x0: hx0, z0: hz0, x1: hx1, z1: hz1, h, style: 'house', tint, r, roof: false, block: b });
  const wallCol = lin(tint, STYLE.house.mul);
  if (big || r.chance(0.5)) bd.hip('roof', hx0, hz0, hx1, hz1, CURB + h, big ? 2.6 : 2.0, rc);
  else bd.gable('roof', hx0, hz0, hx1, hz1, CURB + h, 2.2, 'x', rc, 'flat', wallCol);
  // wing for big houses
  if (big) {
    const wz0 = faceDir === 's' ? hz0 - 6 : hz1, wz1 = wz0 + 6;
    building({ x0: hx0, z0: wz0, x1: hx0 + hw * 0.45, z1: wz1, h: 3, style: 'house', tint, r, roof: false, rect: false });
    bd.hip('roof', hx0, wz0, hx0 + hw * 0.45, wz1, CURB + 3, 1.8, rc);
    // pool
    const px0 = hx0 + hw * 0.55, pz0 = faceDir === 's' ? hz0 - 9 : hz1 + 3;
    bd.flat('concreteOv', px0 - 1, pz0 - 1, px0 + 8, pz0 + 6, CURB + 0.03, 3, lin(0xe8e4d8, 1.3));
    bd.flat('pool', px0, pz0, px0 + 7, pz0 + 5, CURB + 0.05, 1);
  }
  // door
  const dz = faceDir === 's' ? hz1 + 0.06 : hz0 - 0.06, dxm = hx0 + hw * 0.5, dcol = lin(r.pick([0x7a2a22, 0x2a4a6a, 0x3a3a3a, 0x5a3a22]));
  if (faceDir === 's') bd.quad('flat', dxm - 0.6, CURB, dz, dxm + 0.6, CURB, dz, dxm + 0.6, CURB + 2.2, dz, dxm - 0.6, CURB + 2.2, dz, 0, 0, 1, 0, 0, 1, 1, dcol[0], dcol[1], dcol[2]);
  else bd.quad('flat', dxm + 0.6, CURB, dz, dxm - 0.6, CURB, dz, dxm - 0.6, CURB + 2.2, dz, dxm + 0.6, CURB + 2.2, dz, 0, 0, -1, 0, 0, 1, 1, dcol[0], dcol[1], dcol[2]);
  // driveway + garage
  const gx0 = hx1 + 0.6, gx1 = Math.min(l.x1 - 0.5, gx0 + (big ? 6.5 : 3.6));
  const edgeZ = faceDir === 's' ? l.z1 : l.z0;
  const dwz0 = Math.min(edgeZ, faceDir === 's' ? hz1 - 5 : hz0 + 5), dwz1 = Math.max(edgeZ, faceDir === 's' ? hz1 - 5 : hz0 + 5);
  bd.flat('concreteOv', gx0, dwz0, gx1, dwz1, CURB + 0.03, 3, lin(0xb8b8b4));
  if (r.chance(big ? 0.85 : 0.6)) world.parked.push({ x: (gx0 + gx1) / 2, z: faceDir === 's' ? hz1 + 2.5 : hz0 - 2.5, yaw: faceDir === 's' ? 0 : Math.PI, tier: big ? 'VISTA' : 'EASTBROOK' });
  // path to door
  bd.flat('concreteOv', dxm - 0.7, Math.min(dz, edgeZ), dxm + 0.7, Math.max(dz, edgeZ), CURB + 0.03, 3, lin(0xc8c8c0));
  // garden
  const n = big ? 5 : 2;
  for (let k = 0; k < n; k++) {
    const tx = r.range(l.x0 + 1, l.x1 - 1), tz = r.range(l.z0 + 1, l.z1 - 1);
    if (tx > hx0 - 1.5 && tx < hx1 + 1.5 && tz > hz0 - 1.5 && tz < hz1 + 1.5) continue;
    if (tx > gx0 - 1 && tx < gx1 + 1) continue;
    G.props.add(r.pick(big ? ['tree', 'palm', 'pine', 'bush'] : ['tree', 'tree2', 'bush', 'pine']), tx, tz, r.range(0, 6.28), r.range(0.8, 1.2));
  }
  // hedge on the side boundary
  const hc = lin(0x3f6a34, 1.3);
  bd.box('grass', l.x1 - 0.5, CURB, l.z0 + 1, l.x1, CURB + (big ? 1.8 : 1.0), l.z1 - 1, { col: hc, tileW: 3, tileH: 3 });
  G.col.addBox(l.x1 - 0.5, l.z0 + 1, l.x1, l.z1 - 1, 0, CURB + (big ? 1.8 : 1.0), { noCam: true });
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
function poiBuilding(p, r) {
  const R = p.rect, b = B((R.x0 + R.x1) / 2, (R.z0 + R.z1) / 2);
  const side = p.side.toLowerCase();
  const styleMap = { diner: 'pastel', brick: 'brick', store: 'pastel', clinic: 'office', police: 'office', office: 'office', boutique: 'glass', showroom: 'glass', apartment: 'apartment', garage: 'industrial', industrial: 'industrial', club: 'office', bar: 'oldbrick', villa: 'house' };
  const st = styleMap[p.style] || 'brick';
  const shop = ['diner', 'store', 'boutique', 'showroom', 'brick', 'bar'].includes(p.style) ? side : '';
  const o = building({ ...R, h: p.h, style: st, tint: p.color, r, shop, sign: false, awning: p.style === 'diner' || p.style === 'store', roof: p.style !== 'villa', block: p.block });
  const dx = p.dir.x, dz = p.dir.z;
  // name sign above the entrance
  const sw = Math.min(p.w - 2, p.style === 'club' ? 16 : 10);
  const sy = shop ? CURB + 4.35 : CURB + Math.min(p.h - sw / 4 - 0.3, 3.4);
  signQuad(b, p.name, p.door.x, p.door.z, sy, dx, dz, sw, 0.2);
  G.props.addGlow(p.door.x + dx * 1.2, sy + sw / 8, p.door.z + dz * 1.2, 0xffe8c8, 6);
  if (p.kind) doorway(p);
  if (p.style === 'garage') {
    // roll-up bay next to the door
    const gc = lin(0x2a2d32), w = 5.5, ox = dz * 6, oz = -dx * 6;
    for (const sgn of [-1, 1]) {
      const cx = p.door.x + ox * sgn + dx * 0.1, cz = p.door.z + oz * sgn + dz * 0.1;
      const lx = cx - dz * w / 2, lz = cz + dx * w / 2, rx = cx + dz * w / 2, rz = cz - dx * w / 2;
      b.quad('metal', lx, CURB, lz, rx, CURB, rz, rx, CURB + 4.2, rz, lx, CURB + 4.2, lz, dx, 0, dz, 0, 0, 2, 2, gc[0], gc[1], gc[2]);
    }
  }
  if (p.style === 'club') {
    const nc = p.id === 'elysium' ? [3.2, 0.5, 2.6] : [0.5, 2.6, 3.2];
    b.box('nightglow', R.x0 - 0.12, CURB + p.h - 0.6, R.z0 - 0.12, R.x1 + 0.12, CURB + p.h - 0.3, R.z1 + 0.12, { noTop: true, col: nc });
    b.box('nightglow', R.x0 - 0.12, CURB + 0.4, R.z0 - 0.12, R.x1 + 0.12, CURB + 0.55, R.z1 + 0.12, { noTop: true, col: nc });
    G.props.addGlow(p.door.x + dx * 3, CURB + 5, p.door.z + dz * 3, p.id === 'elysium' ? 0xff3df0 : 0x3df0ff, 14);
    // velvet rope bollards
    for (const sgn of [-1, 1]) for (let k = 1; k <= 2; k++) { const px = p.door.x + dz * 1.6 * sgn + dx * k * 1.4, pz = p.door.z - dx * 1.6 * sgn + dz * k * 1.4; b.cyl('shiny', px, pz, 0.06, 0.06, CURB, CURB + 1, 6, [1.2, 1.0, 0.5]); }
  }
  if (p.style === 'police') {
    b.box('nightglow', p.door.x - 0.3 + dx * 0.3, CURB + 3.6, p.door.z - 0.3 + dz * 0.3, p.door.x + 0.3 + dx * 0.3, CURB + 4.0, p.door.z + 0.3 + dz * 0.3, { col: [0.4, 0.9, 3] });
    // cruisers parked out front
    for (const sgn of [-1, 1]) world.parked.push({ x: p.park.x + dz * 8 * sgn, z: p.park.z - dx * 8 * sgn, yaw: p.parkYaw, type: 'cruiser', fixed: true });
  }
  if (p.style === 'clinic') {
    const rc = [3, 0.3, 0.3];
    const cx = p.door.x + dx * 0.25, cz = p.door.z + dz * 0.25, y = CURB + Math.min(p.h - 2.4, 7);
    b.box('neon', cx - 0.25 - Math.abs(dz) * 0.5, y, cz - 0.25 - Math.abs(dx) * 0.5, cx + 0.25 + Math.abs(dz) * 0.5, y + 0.5, cz + 0.25 + Math.abs(dx) * 0.5, { col: rc });
    b.box('neon', cx - 0.25, y - 0.5, cz - 0.25, cx + 0.25, y + 1.0, cz + 0.25, { col: rc });
    world.parked.push({ x: p.park.x + dz * 9, z: p.park.z - dx * 9, yaw: p.parkYaw, type: 'medic', fixed: true });
  }
  if (p.style === 'diner') {
    // roadside pylon sign
    const px = p.door.x + dz * (p.w / 2 - 1) + dx * 2.2, pz = p.door.z - dx * (p.w / 2 - 1) + dz * 2.2;
    b.beam('flat', px, CURB, pz, px, CURB + 7.5, pz, 0.3, lin(0x8a8a8a));
    signQuad(b, p.name, px, pz, CURB + 7.4, dx, dz, 5, 0.2); signQuad(b, p.name, px, pz, CURB + 7.4, -dx, -dz, 5, 0.2);
    G.props.addGlow(px, CURB + 8, pz, 0xff6a5a, 8);
  }
  if (p.style === 'showroom') {
    // display cars on the forecourt
    for (const sgn of [-1.5, -0.5, 0.5, 1.5]) world.parked.push({ x: p.door.x + dz * 6.5 * sgn + dx * 1.9, z: p.door.z - dx * 6.5 * sgn + dz * 1.9, yaw: p.faceYaw + 0.5, tier: 'SHOW', fixed: false, showroom: true });
  }
  if (p.style === 'villa') { b.hip('roof', R.x0, R.z0, R.x1, R.z1, CURB + p.h, 3, lin(0x7a3a2a, 1.3)); world.parked.push({ x: p.park.x + dz * 10, z: p.park.z - dx * 10, yaw: p.parkYaw, tier: 'VISTA' }); }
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

export function buildCity(scene) {
  const names = [...new Set(Object.values(M.POI).map((p) => p.name))];
  names.push('MERIDIAN', 'PVX', 'ARRIVALS', 'DEPARTURES', 'HANGAR 7', 'AZURE PIER', 'VALENCIA ARENA', 'HALE', 'TICKETS');
  buildSignAtlas(names);
  makeMaterials(G.quality);
  world.root = new THREE.Group(); world.root.name = 'city'; scene.add(world.root);
  buildRoads();
  buildBlocks();
  buildLandmarks(ctx);
  for (const b of M.blocks) { b.rects = []; }
  for (const rc of world.buildingRects) if (rc.block) rc.block.rects.push(rc);
  buildSignals();
  for (const [k, b] of builders) {
    const g = new THREE.Group(); g.name = 'chunk ' + k; g.matrixAutoUpdate = false;
    b.build(MATS, g);
    world.root.add(g); world.chunks.set(k, g);
  }
  builders.clear();
  return world;
}

// Day/night material response
export function updateCityLighting(night, wet) {
  for (const n of nightMats) n.mat.emissiveIntensity = n.k * night;
  MATS.signs.emissiveIntensity = 0.2 + night * 0.8;
  MATS.billboards.emissiveIntensity = 0.05 + night * 0.7;
  const g = 0.03 + night * 0.97;
  MATS.nightglow.color.setScalar(g);
  if (G.quality.level >= 1) for (const m of world.roadMats) { m.roughness = 0.92 - wet * 0.62; m.metalness = wet * 0.25; }
}
