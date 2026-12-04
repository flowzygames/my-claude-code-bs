// PORT VALENCIA — master layout: road grid, districts, terrain height, road graph and points of interest.
// Coordinates: +x = east, +z = south (north is -z). Units are meters.
import { clamp, TAU } from '../util.js';

export const PITCH = 100;
export const NX = 21;   // vertical (N-S) road lines, x = i * PITCH
export const NZ = 26;   // horizontal (E-W) road lines, z = j * PITCH
export const CURB = 0.15;
export const WATER_Y = -0.6;
export const SIDEWALK = 4;
export const ROAD_W = [0, 12, 18, 26];
export const INTERIOR_X = 5000; // interiors live far to the east

export const V_CLASS = new Array(NX).fill(1);
V_CLASS[0] = 2; V_CLASS[5] = 2; V_CLASS[9] = 2; V_CLASS[13] = 3; V_CLASS[17] = 2;
export const H_CLASS = new Array(NZ).fill(1);
H_CLASS[4] = 2; H_CLASS[8] = 2; H_CLASS[12] = 3; H_CLASS[16] = 2; H_CLASS[19] = 2; H_CLASS[22] = 2;

export const V_NAMES = ['Ocean Drive', 'Coral St', 'Palmetto St', 'Marina St', 'Delmar St', 'Sterling Ave', 'Hudson St', 'Bishop St', 'Laurel St', 'Valencia Blvd', 'Castellan St', 'Monroe St', 'Garnet St', 'Halloran Expressway', 'Foundry St', 'Kessler St', 'Ashby St', 'Ironside Ave', 'Tanner St', 'Pier St', 'Harbor Rd'];
export const H_NAMES = ['Ridgeline Rd', 'Summit St', 'Overlook St', 'Magnolia St', 'Vista Ave', 'Founders St', 'Liberty St', 'Commerce St', 'Crown Ave', 'Meridian St', 'Exchange St', 'Granite St', 'Crosstown Expressway', 'Dolores St', 'Calle Sol', 'Hawthorne St', 'Mercy Ave', 'Tillman St', 'Wharf St', 'Bayfront Blvd', '', '', 'Airport Rd', 'Terminal Way', '', ''];

export const vHalf = (i) => ROAD_W[V_CLASS[i]] / 2;
export const hHalf = (j) => ROAD_W[H_CLASS[j]] / 2;

// Superblocks: merged blocks with no interior streets
export const SUPERBLOCKS = [
  { id: 'estate', bi0: 2, bj0: 0, bi1: 3, bj1: 1 },
  { id: 'park', bi0: 7, bj0: 5, bi1: 8, bj1: 5 },
  { id: 'arena', bi0: 15, bj0: 2, bi1: 16, bj1: 3 },
  { id: 'yard', bi0: 18, bj0: 10, bi1: 19, bj1: 14 },
  { id: 'plant', bi0: 15, bj0: 14, bi1: 16, bj1: 15 },
  { id: 'terminal', bi0: 10, bj0: 22, bi1: 15, bj1: 22 },
];

function superInteriorV(i, j) {
  for (const s of SUPERBLOCKS) if (i > s.bi0 && i <= s.bi1 && j >= s.bj0 && j <= s.bj1) return true;
  return false;
}
function superInteriorH(i, j) {
  for (const s of SUPERBLOCKS) if (j > s.bj0 && j <= s.bj1 && i >= s.bi0 && i <= s.bi1) return true;
  return false;
}
function _segV(i, j) {
  if (i < 0 || i >= NX || j < 0 || j >= NZ - 1) return false;
  if (j <= 18) return !superInteriorV(i, j);
  if (i === 13 && j >= 19 && j <= 21) return true; // Halloran Bridge
  if (j === 22 && (i === 10 || i === 16)) return true; // airport loop
  return false;
}
function _segH(i, j) {
  if (i < 0 || i >= NX - 1 || j < 0 || j >= NZ) return false;
  if (j <= 19) return !superInteriorH(i, j);
  if ((j === 22 || j === 23) && i >= 10 && i <= 15) return true;
  return false;
}
const SEGV = new Uint8Array(NX * NZ), SEGH = new Uint8Array(NX * NZ);
for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { SEGV[i + j * NX] = _segV(i, j) ? 1 : 0; SEGH[i + j * NX] = _segH(i, j) ? 1 : 0; }
export function segV(i, j) { return i >= 0 && i < NX && j >= 0 && j < NZ && SEGV[i + j * NX] === 1; }
export function segH(i, j) { return i >= 0 && i < NX && j >= 0 && j < NZ && SEGH[i + j * NX] === 1; }
export function nodeV(i, j) { return segV(i, j - 1) || segV(i, j); }
export function nodeH(i, j) { return segH(i - 1, j) || segH(i, j); }

// ---------------------------------------------------------------- terrain
export const BRIDGE_X = 1300, BRIDGE_Z0 = 1915, BRIDGE_Z1 = 2175, BRIDGE_H = 10, BRIDGE_HW = 15;
export const ISLAND = { x0: 560, x1: 2040, z0: 2160, z1: 2545 };
export const MAIN = { x0: -9, x1: 2006, z0: -6, z1: 1909 };
export const BOUNDS = { x0: -260, x1: 2260, z0: -60, z1: 2700 };
export const ramps = []; // {x0,x1,z0,z1, axis:'x'|'z', dir:1|-1, h}
export const platforms = []; // {x0,x1,z0,z1,h} raised walkable decks (pier, bandstand)

export function isRoad(x, z) {
  const i = Math.round(x / PITCH), j = Math.round(z / PITCH);
  const inV = i >= 0 && i < NX && Math.abs(x - i * PITCH) <= ROAD_W[V_CLASS[i]] / 2;
  const inH = j >= 0 && j < NZ && Math.abs(z - j * PITCH) <= ROAD_W[H_CLASS[j]] / 2;
  if (inV && inH && nodeV(i, j) && nodeH(i, j)) return Math.max(V_CLASS[i], H_CLASS[j]);
  if (inV && segV(i, Math.floor(z / PITCH))) return V_CLASS[i];
  if (inH && segH(Math.floor(x / PITCH), j)) return H_CLASS[j];
  return 0;
}

export function bridgeHeight(z) {
  if (z <= BRIDGE_Z0 || z >= BRIDGE_Z1) return 0;
  const t = (z - BRIDGE_Z0) / (BRIDGE_Z1 - BRIDGE_Z0);
  return BRIDGE_H * 0.5 * (1 - Math.cos(TAU * t));
}

let terminalRect = null;
// Interior floors of the buildings loaded in place (world/inworld.js): {x0,z0,x1,z1, h, ramp?:{axis,a0,a1,h0,h1}, hole?}.
// A floor zone is a walkable level inside a building: the ground floor of a shop (hole: it replaces the street level under
// the building), a hotel corridor upstairs, a bank vault underground, a stair ramp between them. Which level a point is on
// depends on the height of whoever is asking: callers pass their own y and get the highest level they can step onto
// (no higher than 0.7 m above them); a ramp under foot always wins. Without a y, the level nearest the street is used.
export const IFLOORS = []; IFLOORS.box = { x0: 1, z0: 1, x1: -1, z1: -1 };
export function floorsChanged() { const b = IFLOORS.box; b.x0 = b.z0 = Infinity; b.x1 = b.z1 = -Infinity; for (const f of IFLOORS) { b.x0 = Math.min(b.x0, f.x0); b.z0 = Math.min(b.z0, f.z0); b.x1 = Math.max(b.x1, f.x1); b.z1 = Math.max(b.z1, f.z1); } }
function floorZoneH(f, x, z) { const r = f.ramp; if (!r) return f.h; const t = Math.max(0, Math.min(1, ((r.axis === 'x' ? x : z) - r.a0) / (r.a1 - r.a0))); return r.h0 + (r.h1 - r.h0) * t; }
function interiorFloor(x, z, y) {
  let best = -Infinity, hole = false, any = false, low = Infinity;
  const yy = y === undefined ? 0.15 : y;
  for (let k = 0; k < IFLOORS.length; k++) {
    const f = IFLOORS[k]; if (x < f.x0 || x > f.x1 || z < f.z0 || z > f.z1) continue;
    any = true; const h = floorZoneH(f, x, z);
    if (f.ramp) { const r = f.ramp; if (h <= yy + 0.7 && h >= yy - (r.dn || 1.2) && (r.below === undefined || yy < r.below)) return h; continue; } // a stair: down as far as dn, and under a floor only from below it
    if (f.hole) hole = true;
    if (h <= yy + 0.7 && h > best) best = h;
    if (h < low) low = h;
  }
  if (!any) return null;
  if (!hole) { const g = baseGround(x, z); if (g <= yy + 0.7 && g > best) best = g; if (g < low) low = g; }
  return best > -Infinity ? best : low;
}
// the sea level where there is sea: inside a building's floors (a vault under the street) there is none
export function waterAt(x, z) { if (IFLOORS.length) { const b = IFLOORS.box; if (x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1) for (let k = 0; k < IFLOORS.length; k++) { const f = IFLOORS[k]; if (x >= f.x0 && x <= f.x1 && z >= f.z0 && z <= f.z1) return -1e9; } } return WATER_Y; }
export function groundHeight(x, z, y) {
  if (IFLOORS.length) { const b = IFLOORS.box; if (x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1) { const h = interiorFloor(x, z, y); if (h !== null) return h; } }
  return baseGround(x, z);
}
function baseGround(x, z) {
  if (x > 3000) return 0;
  for (let k = 0; k < platforms.length; k++) { const p = platforms[k]; if (x >= p.x0 && x <= p.x1 && z >= p.z0 && z <= p.z1) return p.h; }
  for (let k = 0; k < ramps.length; k++) {
    const r = ramps[k];
    if (x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1) {
      let t = r.axis === 'x' ? (x - r.x0) / (r.x1 - r.x0) : (z - r.z0) / (r.z1 - r.z0);
      if (r.dir < 0) t = 1 - t;
      return r.base + t * r.h;
    }
  }
  if (z > BRIDGE_Z0 && z < BRIDGE_Z1 && x > BRIDGE_X - BRIDGE_HW && x < BRIDGE_X + BRIDGE_HW) return bridgeHeight(z);
  if (z <= 1921) {
    if (z < MAIN.z0) { // northern hills
      if (z >= -10) return CURB;
      return Math.min(70, CURB + (-10 - z) * 0.42);
    }
    if (x >= MAIN.x0 && x <= MAIN.x1) {
      if (z > MAIN.z1) return CURB;
      return isRoad(x, z) ? 0 : CURB;
    }
    if (x < MAIN.x0) { // west coast: boardwalk, then beach sloping into the ocean
      if (x >= -24) return CURB;
      const d = -24 - x;
      if (d < 3) return CURB - d * 0.03;
      return d < 26 ? 0.06 : Math.max(-4, 0.06 - (d - 26) * 0.05);
    }
    // east: harbor quay
    if (z >= 500) return x <= 2070 ? CURB : -4;
    const d = x - MAIN.x1;
    return d < 10 ? CURB : Math.max(-4, CURB - (d - 10) * 0.1);
  }
  if (x > ISLAND.x0 && x < ISLAND.x1 && z > ISLAND.z0 && z < ISLAND.z1) {
    const e = Math.min(x - ISLAND.x0, ISLAND.x1 - x, z - ISLAND.z0, ISLAND.z1 - z);
    if (e < 12) return -1.6 + (e / 12) * 1.6;
    const t = terminalRect;
    if (t && x > t.x0 && x < t.x1 && z > t.z0 && z < t.z1) return CURB;
    return 0;
  }
  return -4;
}
export function isWater(x, z) { return groundHeight(x, z) < WATER_Y - 0.25; }
export function isDeepWater(x, z) { return groundHeight(x, z) < WATER_Y - 0.9; }

// surface type for audio/particles: 0 road, 1 pavement, 2 sand, 3 grass, 4 water
export function surfaceAt(x, z) {
  if (x > 3000) return 1;
  if (x < -27 && z > MAIN.z0 && z < 1921) return groundHeight(x, z) < WATER_Y ? 4 : 2;
  if (z < -10) return 3;
  if (isRoad(x, z)) return 0;
  const g = groundHeight(x, z);
  if (g < WATER_Y) return 4;
  return 1;
}

// ---------------------------------------------------------------- districts
export const DISTRICTS = {
  VISTA: { id: 'VISTA', name: 'Vista Heights', tag: 'Old money. New fences.' },
  EASTBROOK: { id: 'EASTBROOK', name: 'Eastbrook', tag: 'Quiet streets, loud secrets.' },
  AZURE: { id: 'AZURE', name: 'Azure Beach', tag: 'Sun, sand and laundered cash.' },
  MIDTOWN: { id: 'MIDTOWN', name: 'Midtown', tag: 'The city\'s restless heart.' },
  CROWN: { id: 'CROWN', name: 'Crown District', tag: 'Where the money sleeps.' },
  NARROWS: { id: 'NARROWS', name: 'The Narrows', tag: 'Forgotten, never forgiving.' },
  IRONSIDE: { id: 'IRONSIDE', name: 'Ironside', tag: 'Rust, smoke and overtime.' },
  DOCKS: { id: 'DOCKS', name: 'Port of Valencia', tag: 'Everything has a price per ton.' },
  AIRPORT: { id: 'AIRPORT', name: 'Calloway Island', tag: 'Port Valencia International' },
  BRIDGE: { id: 'BRIDGE', name: 'Halloran Bridge', tag: '' },
  BAY: { id: 'BAY', name: 'Valencia Bay', tag: '' },
  OCEAN: { id: 'OCEAN', name: 'Pacific Shore', tag: '' },
  HILLS: { id: 'HILLS', name: 'Ridgeline Hills', tag: '' },
};

export function districtOfBlock(bi, bj) {
  if (bj >= 20) return DISTRICTS.AIRPORT;
  if (bi <= 3 && bj >= 2 && bj <= 15) return DISTRICTS.AZURE;
  if (bj <= 3) return bi <= 11 ? DISTRICTS.VISTA : DISTRICTS.EASTBROOK;
  if (bi >= 14) {
    if (bj <= 5) return DISTRICTS.EASTBROOK;
    return bi >= 18 ? DISTRICTS.DOCKS : DISTRICTS.IRONSIDE;
  }
  if (bj >= 13) return DISTRICTS.NARROWS;
  if (bi >= 6 && bi <= 11 && bj >= 6 && bj <= 10) return DISTRICTS.CROWN;
  return DISTRICTS.MIDTOWN;
}
export function districtAt(x, z) {
  if (x > 3000) return null;
  if (z > 1921) {
    if (x > ISLAND.x0 && x < ISLAND.x1 && z > ISLAND.z0) return DISTRICTS.AIRPORT;
    if (Math.abs(x - BRIDGE_X) < BRIDGE_HW + 2 && z < BRIDGE_Z1) return DISTRICTS.BRIDGE;
    return DISTRICTS.BAY;
  }
  if (z < -12) return DISTRICTS.HILLS;
  if (x < -60) return DISTRICTS.OCEAN;
  if (x > 2075) return DISTRICTS.BAY;
  const bi = clamp(Math.floor(x / PITCH), 0, NX - 2), bj = clamp(Math.floor(z / PITCH), 0, 18);
  return districtOfBlock(bi, bj);
}
export function streetAt(x, z) {
  const i = Math.round(x / PITCH), j = Math.round(z / PITCH);
  const dv = Math.abs(x - i * PITCH), dh = Math.abs(z - j * PITCH);
  if (dv < dh) { if (i >= 0 && i < NX && segV(i, Math.floor(z / PITCH))) return V_NAMES[i]; }
  if (j >= 0 && j < NZ && segH(Math.floor(x / PITCH), j)) return H_NAMES[j];
  if (i >= 0 && i < NX && segV(i, Math.floor(z / PITCH))) return V_NAMES[i];
  return '';
}

// ---------------------------------------------------------------- blocks
export const blocks = [];
function superOf(bi, bj) { for (const s of SUPERBLOCKS) if (bi >= s.bi0 && bi <= s.bi1 && bj >= s.bj0 && bj <= s.bj1) return s; return null; }
function blockRect(bi0, bj0, bi1, bj1) {
  return {
    x0: bi0 * PITCH + vHalf(bi0), x1: (bi1 + 1) * PITCH - vHalf(bi1 + 1),
    z0: bj0 * PITCH + hHalf(bj0), z1: (bj1 + 1) * PITCH - hHalf(bj1 + 1),
  };
}
for (let bj = 0; bj <= 18; bj++) for (let bi = 0; bi <= 19; bi++) {
  if (superOf(bi, bj)) continue;
  blocks.push({ bi, bj, ...blockRect(bi, bj, bi, bj), district: districtOfBlock(bi, bj), special: null, lots: [] });
}
for (const s of SUPERBLOCKS) {
  const b = { bi: s.bi0, bj: s.bj0, bi1: s.bi1, bj1: s.bj1, ...blockRect(s.bi0, s.bj0, s.bi1, s.bj1), district: districtOfBlock(s.bi0, s.bj0), special: s.id, lots: [] };
  blocks.push(b); s.block = b;
  if (s.id === 'terminal') terminalRect = b;
}
const blockIndex = new Map();
for (const b of blocks) {
  for (let i = b.bi; i <= (b.bi1 ?? b.bi); i++) for (let j = b.bj; j <= (b.bj1 ?? b.bj); j++) blockIndex.set(i + j * 100, b);
}
export function blockAt(bi, bj) { return blockIndex.get(bi + bj * 100) || null; }
export function blockAtPos(x, z) { return blockAt(Math.floor(x / PITCH), Math.floor(z / PITCH)); }

// ---------------------------------------------------------------- road graph
export const nodes = new Map(); // key = i + j*100
export const nodeList = [];
export const DIRS = [{ x: 0, z: -1 }, { x: 1, z: 0 }, { x: 0, z: 1 }, { x: -1, z: 0 }]; // N E S W
export const LANE_OFFSETS = [[], [1.75], [1.7, 5.1], [2.75, 6.25, 9.75]];
export const PARK_OFFSET = [0, 4.75, 7.85, 0];
export const SPEED_LIMIT = [0, 11, 15, 23]; // m/s by class
export function nkey(i, j) { return i + j * 100; }
for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
  const hv = nodeV(i, j), hh = nodeH(i, j);
  if (!hv && !hh) continue;
  const n = { key: nkey(i, j), i, j, x: i * PITCH, z: j * PITCH, links: [null, null, null, null], nlinks: 0, hasLight: false, isX: hv && hh, hwV: 0, hwH: 0 };
  // extents of the intersection square (zero if the crossing road is absent)
  n.hwV = hv && hh ? vHalf(i) : 0; // half-width of the vertical road here (matters for horizontal travel)
  n.hwH = hv && hh ? hHalf(j) : 0;
  nodes.set(n.key, n); nodeList.push(n);
}
for (const n of nodeList) {
  const { i, j } = n;
  if (segV(i, j - 1)) n.links[0] = { to: nkey(i, j - 1), dir: 0, cls: V_CLASS[i] };
  if (segH(i, j)) n.links[1] = { to: nkey(i + 1, j), dir: 1, cls: H_CLASS[j] };
  if (segV(i, j)) n.links[2] = { to: nkey(i, j + 1), dir: 2, cls: V_CLASS[i] };
  if (segH(i - 1, j)) n.links[3] = { to: nkey(i - 1, j), dir: 3, cls: H_CLASS[j] };
  let maxCls = 0;
  for (const l of n.links) if (l) { n.nlinks++; maxCls = Math.max(maxCls, l.cls); }
  n.hasLight = n.nlinks >= 3 && maxCls >= 2;
  n.maxCls = maxCls;
}
export function getNode(i, j) { return nodes.get(nkey(i, j)) || null; }
export function nearestNode(x, z) {
  const i0 = clamp(Math.round(x / PITCH), 0, NX - 1), j0 = clamp(Math.round(z / PITCH), 0, NZ - 1);
  let best = null, bd = Infinity;
  for (let r = 0; r <= 4 && !best; r++) {
    for (let j = j0 - r; j <= j0 + r; j++) for (let i = i0 - r; i <= i0 + r; i++) {
      const n = nodes.get(nkey(i, j)); if (!n) continue;
      const d = (n.x - x) ** 2 + (n.z - z) ** 2; if (d < bd) { bd = d; best = n; }
    }
  }
  return best;
}
// Traffic light phases. axis 0 = N/S travel, 1 = E/W travel. Returns 0 green, 1 yellow, 2 red
export const LIGHT_CYCLE = 26;
export function lightState(node, axis, t) {
  let p = (t + ((node.i + node.j) & 1) * 13) % LIGHT_CYCLE;
  if (axis === 1) p = (p + 13) % LIGHT_CYCLE;
  if (p < 10) return 0;
  if (p < 12) return 1;
  return 2;
}

// A* over the road graph. Returns array of nodes (inclusive) or null.
export function findPath(from, to) {
  if (!from || !to) return null;
  if (from === to) return [from];
  const open = [from]; const came = new Map(); const g = new Map(); const f = new Map();
  g.set(from.key, 0); f.set(from.key, 0);
  const closed = new Set();
  while (open.length) {
    let bi = 0; for (let k = 1; k < open.length; k++) if (f.get(open[k].key) < f.get(open[bi].key)) bi = k;
    const cur = open.splice(bi, 1)[0];
    if (cur === to) { const path = [cur]; let c = cur; while (came.has(c.key)) { c = came.get(c.key); path.push(c); } return path.reverse(); }
    closed.add(cur.key);
    for (const l of cur.links) {
      if (!l || closed.has(l.to)) continue;
      const nb = nodes.get(l.to);
      const cost = g.get(cur.key) + PITCH / (0.7 + l.cls * 0.3);
      if (!g.has(nb.key) || cost < g.get(nb.key)) {
        g.set(nb.key, cost); came.set(nb.key, cur);
        f.set(nb.key, cost + (Math.abs(nb.x - to.x) + Math.abs(nb.z - to.z)) / 1.6);
        if (!open.includes(nb)) open.push(nb);
      }
    }
  }
  return null;
}
// Path from an arbitrary point to an arbitrary point: returns [{x,z}...]
export function routeBetween(ax, az, bx, bz) {
  const a = nearestNode(ax, az), b = nearestNode(bx, bz);
  const p = findPath(a, b);
  if (!p) return null;
  const pts = [{ x: ax, z: az }];
  // skip first node if it's behind us relative to the second
  let s = 0;
  if (p.length > 1) { const d0 = (p[1].x - ax) ** 2 + (p[1].z - az) ** 2, dn = (p[1].x - p[0].x) ** 2 + (p[1].z - p[0].z) ** 2; if (d0 < dn) s = 1; }
  let e = p.length;
  if (p.length - s > 1) { const q = p[p.length - 2], l = p[p.length - 1]; if ((q.x - bx) ** 2 + (q.z - bz) ** 2 < (q.x - l.x) ** 2 + (q.z - l.z) ** 2) e--; }
  for (let k = s; k < e; k++) pts.push({ x: p[k].x, z: p[k].z });
  pts.push({ x: bx, z: bz });
  return pts;
}

// ---------------------------------------------------------------- points of interest
// side: which street the entrance faces (N,S,E,W). w = frontage, d = depth, h = height.
const POI_DEFS = [
  // --- The Narrows
  { id: 'busdepot', name: 'VALENCIA TRANSIT', bi: 5, bj: 17, side: 'E', w: 40, d: 26, h: 8, kind: null, style: 'industrial', color: 0x8a8f96 },
  { id: 'rosa', name: "ROSA'S DINER", bi: 6, bj: 16, side: 'N', w: 22, d: 16, h: 5, off: -12, kind: 'diner', style: 'diner', color: 0xc8463c, blip: 'food' },
  { id: 'safe1', name: 'WALK-UP', bi: 6, bj: 16, side: 'N', w: 12, d: 16, h: 11, off: 9, kind: 'safehouse', style: 'brick', color: 0x9a6a50, blip: 'safe' },
  { id: 'crossauto', name: 'CROSS AUTO', bi: 9, bj: 15, side: 'S', w: 34, d: 22, h: 7, kind: null, style: 'garage', color: 0x3c5a78, blip: 'garage' },
  { id: 'gun1', name: 'IRON SIGHTS', bi: 8, bj: 13, side: 'S', w: 16, d: 14, h: 6, kind: 'gunshop', style: 'brick', color: 0x5a5148, blip: 'gun' },
  { id: 'cloth3', name: 'SECOND SKIN', bi: 7, bj: 17, side: 'N', w: 16, d: 14, h: 6, kind: 'clothes', style: 'brick', color: 0x7a5a8a, blip: 'clothes' },
  { id: 'store1', name: 'QUIKSTOP 24/7', bi: 5, bj: 14, side: 'E', w: 18, d: 14, h: 5, kind: 'store', style: 'store', color: 0x2f8f5a, blip: 'store' },
  { id: 'clinic', name: 'MERCY CLINIC', bi: 4, bj: 15, side: 'E', w: 26, d: 20, h: 9, kind: 'hospital', style: 'clinic', color: 0xd8d8d0, blip: 'hospital' },
  { id: 'pd2', name: 'PVPD 9TH PRECINCT', bi: 10, bj: 17, side: 'N', w: 28, d: 20, h: 9, kind: 'police', style: 'police', color: 0x55606e, blip: 'police' },
  // --- Midtown / Crown
  { id: 'ledger', name: 'VALENCIA LEDGER', bi: 11, bj: 5, side: 'S', w: 30, d: 24, h: 22, kind: 'office', style: 'office', color: 0xb9a888, blip: null },
  { id: 'pd1', name: 'PVPD HEADQUARTERS', bi: 11, bj: 10, side: 'N', w: 40, d: 30, h: 24, kind: 'police', style: 'police', color: 0x55606e, blip: 'police' },
  { id: 'hospital', name: 'VALENCIA GENERAL', bi: 5, bj: 6, side: 'E', w: 46, d: 40, h: 30, kind: 'hospital', style: 'clinic', color: 0xe6e6e0, blip: 'hospital' },
  { id: 'gun2', name: 'IRON SIGHTS', bi: 5, bj: 10, side: 'N', w: 16, d: 14, h: 7, kind: 'gunshop', style: 'brick', color: 0x5a5148, blip: 'gun' },
  { id: 'cloth1', name: 'VOLT ATELIER', bi: 7, bj: 9, side: 'N', w: 22, d: 16, h: 8, kind: 'clothes', style: 'boutique', color: 0x1c1c22, blip: 'clothes' },
  { id: 'store2', name: 'QUIKSTOP 24/7', bi: 10, bj: 4, side: 'S', w: 18, d: 14, h: 5, kind: 'store', style: 'store', color: 0x2f8f5a, blip: 'store' },
  { id: 'dealer', name: 'APEX MOTORS', bi: 4, bj: 8, side: 'E', w: 44, d: 30, h: 8, kind: 'dealer', style: 'showroom', color: 0xe8e8ec, blip: 'car' },
  { id: 'safe2', name: 'CALLOWAY LOFTS', bi: 6, bj: 11, side: 'W', w: 24, d: 22, h: 34, kind: 'safehouse', style: 'apartment', color: 0xa8866a, blip: 'safe' },
  { id: 'cabco', name: 'VALENCIA CAB CO.', bi: 12, bj: 9, side: 'W', w: 30, d: 22, h: 7, kind: null, style: 'garage', color: 0xd8b028, blip: 'biz' },
  { id: 'jewel', name: 'CASTELLAN JEWELERS', bi: 10, bj: 7, side: 'W', w: 18, d: 16, h: 9, kind: null, style: 'boutique', color: 0x2a2630, blip: null },
  { id: 'cafe', name: "DOT'S COFFEE", bi: 12, bj: 6, side: 'S', w: 16, d: 14, h: 6, kind: 'diner', style: 'diner', color: 0x4a7a8a, blip: 'food' },
  // --- Azure Beach
  { id: 'elysium', name: 'CLUB ELYSIUM', bi: 0, bj: 9, side: 'W', w: 44, d: 30, h: 12, kind: 'club', style: 'club', color: 0x1a1024, blip: 'club' },
  { id: 'lotus', name: 'NEON LOTUS', bi: 1, bj: 12, side: 'N', w: 30, d: 24, h: 10, kind: 'club', style: 'club', color: 0x24101c, blip: 'biz' },
  { id: 'safe3', name: 'SEABREEZE TOWERS', bi: 0, bj: 4, side: 'W', w: 30, d: 26, h: 62, kind: 'safehouse', style: 'apartment', color: 0xe8e0d0, blip: 'safe' },
  { id: 'cloth2', name: 'RIVIERA', bi: 1, bj: 6, side: 'E', w: 18, d: 14, h: 7, kind: 'clothes', style: 'boutique', color: 0xd8c8a8, blip: 'clothes' },
  { id: 'store3', name: 'QUIKSTOP 24/7', bi: 2, bj: 11, side: 'S', w: 18, d: 14, h: 5, kind: 'store', style: 'store', color: 0x2f8f5a, blip: 'store' },
  { id: 'pd3', name: 'PVPD BEACH PATROL', bi: 2, bj: 5, side: 'N', w: 24, d: 18, h: 8, kind: 'police', style: 'police', color: 0x55606e, blip: 'police' },
  // --- Vista Heights / Eastbrook
  { id: 'safe4', name: 'RIDGELINE VILLA', bi: 7, bj: 1, side: 'S', w: 30, d: 22, h: 8, kind: 'safehouse', style: 'villa', color: 0xf0ece4, blip: 'safe' },
  { id: 'store4', name: 'QUIKSTOP 24/7', bi: 14, bj: 1, side: 'S', w: 18, d: 14, h: 5, kind: 'store', style: 'store', color: 0x2f8f5a, blip: 'store' },
  { id: 'pd4', name: 'PVPD EASTBROOK', bi: 17, bj: 4, side: 'N', w: 24, d: 18, h: 8, kind: 'police', style: 'police', color: 0x55606e, blip: 'police' },
  { id: 'hospital2', name: 'ST. BRENNAN MEDICAL', bi: 13, bj: 2, side: 'W', w: 34, d: 28, h: 18, kind: 'hospital', style: 'clinic', color: 0xe6e6e0, blip: 'hospital' },
  // --- Ironside / Docks
  { id: 'jax', name: 'WRENCH WORKS', bi: 14, bj: 9, side: 'E', w: 34, d: 24, h: 8, kind: null, style: 'garage', color: 0xb85a28, blip: 'spray' },
  { id: 'gun3', name: 'IRON SIGHTS', bi: 16, bj: 7, side: 'S', w: 16, d: 14, h: 6, kind: 'gunshop', style: 'brick', color: 0x5a5148, blip: 'gun' },
  { id: 'store5', name: 'QUIKSTOP 24/7', bi: 15, bj: 11, side: 'W', w: 18, d: 14, h: 5, kind: 'store', style: 'store', color: 0x2f8f5a, blip: 'store' },
  { id: 'anchor', name: 'THE RUSTY ANCHOR', bi: 17, bj: 12, side: 'E', w: 22, d: 18, h: 7, kind: 'bar', style: 'bar', color: 0x4a3426, blip: null },
  { id: 'storage', name: 'U-LOCK STORAGE', bi: 16, bj: 16, side: 'N', w: 50, d: 30, h: 6, kind: null, style: 'industrial', color: 0xc87a28, blip: null },
  { id: 'freight', name: 'DOCKSIDE FREIGHT', bi: 17, bj: 8, side: 'E', w: 44, d: 34, h: 11, kind: null, style: 'industrial', color: 0x4a6a8a, blip: 'biz' },
  { id: 'halcyon', name: 'HALCYON IMPORTS', bi: 16, bj: 17, side: 'S', w: 54, d: 36, h: 12, kind: null, style: 'industrial', color: 0x6a6f78, blip: null },
  // --- civic buildings and roadside businesses (exteriors in civic.js, interiors in buildings.js / shops.js)
  { id: 'church', name: 'OUR LADY OF THE HARBOR', bi: 7, bj: 15, side: 'S', w: 18, d: 32, h: 10, kind: null, civic: 'church', style: 'church', color: 0xd8ccb4, blip: null },
  { id: 'firehouse', name: 'PVFD ENGINE 12', bi: 12, bj: 11, side: 'N', w: 24, d: 24, h: 9, kind: null, civic: 'firestation', style: 'firehouse', color: 0x9a4a3a, blip: null },
  { id: 'parking', name: 'CENTRAL PARKING', bi: 4, bj: 5, side: 'E', w: 34, d: 42, h: 13, kind: null, civic: 'garage', style: 'parking', color: 0xb8b8b0, blip: null },
  { id: 'gas1', name: 'BAYSIDE FUEL', bi: 15, bj: 13, side: 'W', w: 34, d: 28, h: 5, kind: null, shopKind: 'gas', style: 'gas', color: 0x2a6ab8, blip: null },
  { id: 'gas2', name: 'VOLTA GAS & GO', bi: 14, bj: 4, side: 'S', w: 34, d: 28, h: 5, kind: null, shopKind: 'gas', style: 'gas', color: 0xd83a2a, blip: null },
  { id: 'usedcars', name: 'BARGAIN MOTORS', bi: 11, bj: 14, side: 'N', w: 38, d: 30, h: 7, kind: null, shopKind: 'dealer', style: 'carlot', color: 0xe8e8ec, blip: null },
  // --- the rest of the Iron Sights chain: a gun store in every district (game/shops.js; open 24 hours)
  { id: 'gun4', name: 'IRON SIGHTS', bi: 2, bj: 10, side: 'S', w: 16, d: 14, h: 6, kind: 'gunshop', style: 'brick', color: 0x5a5148, blip: 'gun' },
  { id: 'gun5', name: 'IRON SIGHTS', bi: 10, bj: 9, side: 'S', w: 16, d: 14, h: 7, kind: 'gunshop', style: 'brick', color: 0x4a4440, blip: 'gun' },
  { id: 'gun6', name: 'IRON SIGHTS', bi: 9, bj: 2, side: 'S', w: 16, d: 14, h: 6, kind: 'gunshop', style: 'brick', color: 0x6a5a4c, blip: 'gun' },
  { id: 'gun7', name: 'IRON SIGHTS', bi: 17, bj: 2, side: 'S', w: 16, d: 14, h: 6, kind: 'gunshop', style: 'brick', color: 0x5a5148, blip: 'gun' },
  { id: 'gun8', name: 'IRON SIGHTS', bi: 18, bj: 7, side: 'W', w: 16, d: 14, h: 6, kind: 'gunshop', style: 'brick', color: 0x4e4a46, blip: 'gun' },
  // --- mod shops (game/modshop.js dresses the frontage: bay door, signs, lights; the building is plain industrial)
  { id: 'mod1', name: "SPARKPLUG SAL'S", bi: 8, bj: 15, side: 'S', w: 26, d: 22, h: 8, kind: null, style: 'modshop', color: 0x6a5642, blip: null },
  { id: 'mod2', name: 'TORQUE & TEMPER', bi: 15, bj: 10, side: 'N', w: 28, d: 24, h: 9, kind: null, style: 'modshop', color: 0x4a4e56, blip: null },
  { id: 'mod3', name: 'CHROME COAST CUSTOMS', bi: 2, bj: 8, side: 'E', w: 28, d: 22, h: 8, kind: null, style: 'modshop', color: 0xe4e0d6, blip: null },
];

export const POI = {};
const SIDE_DIR = { N: { x: 0, z: -1 }, S: { x: 0, z: 1 }, E: { x: 1, z: 0 }, W: { x: -1, z: 0 } };
for (const d of POI_DEFS) {
  const b = blockAt(d.bi, d.bj);
  const off = d.off || 0;
  const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
  const p = { ...d, block: b, dir: SIDE_DIR[d.side] };
  const S = SIDEWALK;
  if (d.side === 'S') { p.rect = { x0: cx + off - d.w / 2, x1: cx + off + d.w / 2, z0: b.z1 - S - d.d, z1: b.z1 - S }; p.door = { x: cx + off, z: b.z1 - S }; }
  else if (d.side === 'N') { p.rect = { x0: cx + off - d.w / 2, x1: cx + off + d.w / 2, z0: b.z0 + S, z1: b.z0 + S + d.d }; p.door = { x: cx + off, z: b.z0 + S }; }
  else if (d.side === 'E') { p.rect = { x0: b.x1 - S - d.d, x1: b.x1 - S, z0: cz + off - d.w / 2, z1: cz + off + d.w / 2 }; p.door = { x: b.x1 - S, z: cz + off }; }
  else { p.rect = { x0: b.x0 + S, x1: b.x0 + S + d.d, z0: cz + off - d.w / 2, z1: cz + off + d.w / 2 }; p.door = { x: b.x0 + S, z: cz + off }; }
  p.front = { x: p.door.x + p.dir.x * 1.6, z: p.door.z + p.dir.z * 1.6 };
  const roadHalf = (d.side === 'S') ? hHalf(d.bj + 1) : (d.side === 'N') ? hHalf(d.bj) : (d.side === 'E') ? vHalf(d.bi + 1) : vHalf(d.bi);
  // curbside parking spot in front of the entrance, and the heading of traffic on that side
  p.park = { x: p.door.x + p.dir.x * (S + 1.3), z: p.door.z + p.dir.z * (S + 1.3) };
  p.parkYaw = d.side === 'S' ? -Math.PI / 2 : d.side === 'N' ? Math.PI / 2 : d.side === 'E' ? 0 : Math.PI; // right-hand traffic direction along the near lane
  p.street = { x: p.door.x + p.dir.x * (S + roadHalf), z: p.door.z + p.dir.z * (S + roadHalf) };
  p.faceYaw = Math.atan2(p.dir.x, p.dir.z); // yaw facing out of the door
  b.lots.push(p);
  POI[d.id] = p;
}

// Hand-placed landmarks (door/fronts filled in by the city generator where relevant)
function manualPOI(id, name, x, z, dirx, dirz, extra = {}) {
  const p = { id, name, door: { x, z }, dir: { x: dirx, z: dirz }, front: { x: x + dirx * 1.6, z: z + dirz * 1.6 }, park: { x: x + dirx * 7, z: z + dirz * 7 }, parkYaw: 0, faceYaw: Math.atan2(dirx, dirz), kind: null, ...extra };
  p.street = { x: x + dirx * 12, z: z + dirz * 12 };
  POI[id] = p; return p;
}
{
  const m = blockAt(8, 8); // Meridian Tower occupies its whole block
  manualPOI('meridian', 'MERIDIAN TOWER', (m.x0 + m.x1) / 2, m.z1 - 14, 0, 1, { kind: 'meridian', blip: null, block: m });
  m.special = 'meridian';
  const c = blockAt(9, 6);
  manualPOI('cityhall', 'CITY HALL', (c.x0 + c.x1) / 2, c.z1 - 16, 0, 1, { blip: null, block: c });
  c.special = 'cityhall';
  const e = SUPERBLOCKS[0].block; // Saint's estate; gate on the south wall
  manualPOI('estate', 'HALE ESTATE', (e.x0 + e.x1) / 2, e.z1 - 2, 0, 1, { blip: null, block: e });
  POI.estate.house = { x: (e.x0 + e.x1) / 2, z: e.z0 + 62 };
  const t = SUPERBLOCKS[5].block;
  manualPOI('terminal', 'PVX TERMINAL', (t.x0 + t.x1) / 2, t.z0 + 20, 0, -1, { blip: 'air', block: t });
  manualPOI('hangar', 'HANGAR 7', 1830, 2330, 0, 1, { blip: null });
  POI.hangar.inside = { x: 1830, z: 2306 };
  const y = SUPERBLOCKS[3].block;
  manualPOI('yard', 'CONTAINER TERMINAL', y.x0 + 2, (y.z0 + y.z1) / 2, -1, 0, { blip: null, block: y });
  const pk = SUPERBLOCKS[1].block;
  manualPOI('park', 'FOUNDERS PARK', (pk.x0 + pk.x1) / 2, (pk.z0 + pk.z1) / 2, 0, 1, { blip: null, block: pk });
  manualPOI('pier', 'AZURE PIER', -30, 950, 1, 0, { blip: null });
  manualPOI('lighthouse', 'CAPE LIGHT', -52, 1880, 1, 0, { blip: null });
  const ar = SUPERBLOCKS[2].block;
  manualPOI('arena', 'VALENCIA ARENA', (ar.x0 + ar.x1) / 2, ar.z1 - 6, 0, 1, { blip: null, block: ar });
}

// Is the point inside any reserved POI lot of the block?
export function lotOverlaps(block, x0, z0, x1, z1, pad = 1) {
  for (const p of block.lots) {
    const r = p.rect;
    if (x0 < r.x1 + pad && x1 > r.x0 - pad && z0 < r.z1 + pad && z1 > r.z0 - pad) return p;
  }
  return null;
}

// Sample a random drivable lane position near a point (used by traffic & parked cars)
export function roadYawForDir(dir) { return [Math.PI, Math.PI / 2, 0, -Math.PI / 2][dir]; }
