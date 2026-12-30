'use strict';
/* The station, declared as rooms on a grid. One cell is C metres. Ramps join the two levels;
   the lamp room at the top of the tower sits off to one side of the grid and is joined by a link. */
const C = 1.4, GW = 48, GH = 32;

const ROOMS = [
  { id: 'bunk',   name: 'Bunkroom',      r: [1, 1, 7, 6],    y: 0, h: 2.8, floor: 'plank', tint: [1.0, 0.95, 0.86], amb: [0.05, 0.054, 0.064] },
  { id: 'galley', name: 'Galley',        r: [9, 1, 8, 6],    y: 0, h: 2.8, floor: 'tile',  tint: [0.94, 0.98, 0.88], amb: [0.066, 0.058, 0.047] },
  { id: 'store',  name: 'Oil store',     r: [18, 1, 6, 6],   y: 0, h: 3.0, floor: 'slate', tint: [0.92, 0.84, 0.76], amb: [0.056, 0.052, 0.046] },
  { id: 'hall',   name: 'Long passage',  r: [1, 8, 23, 2],   y: 0, h: 2.7, floor: 'plank', tint: [0.86, 0.95, 0.88], amb: [0.05, 0.055, 0.054] },
  { id: 'wash',   name: 'Wash house',    r: [1, 11, 5, 5],   y: 0, h: 2.7, floor: 'tile',  tint: [0.90, 1.0, 0.97], amb: [0.046, 0.062, 0.066] },
  { id: 'radio',  name: 'Radio room',    r: [7, 11, 6, 5],   y: 0, h: 2.7, floor: 'plank', tint: [0.82, 0.92, 0.88], amb: [0.046, 0.052, 0.056] },
  { id: 'office', name: "Keeper's office", r: [14, 11, 6, 5], y: 0, h: 2.8, floor: 'plank', tint: [1.0, 0.88, 0.78], amb: [0.064, 0.055, 0.045] },
  { id: 'engine', name: 'Engine house',  r: [21, 11, 8, 8],  y: 0, h: 4.0, floor: 'plate', tint: [0.84, 0.88, 0.86], amb: [0.054, 0.056, 0.054] },
  { id: 'yard',   name: 'Yard',          r: [25, 1, 12, 9],  y: 0, h: 3.4, floor: 'slate', tint: [0.9, 0.96, 0.94], amb: [0.1, 0.122, 0.128], open: true },
  { id: 'tower',  name: 'Tower foot',    r: [38, 2, 7, 7],   y: 0, h: 4.6, floor: 'slate', tint: [1.0, 0.98, 0.94], amb: [0.052, 0.058, 0.062] },
  { id: 'pump',   name: 'Pump landing',  r: [26, 20, 3, 7],  y: 0, h: 2.7, floor: 'plate', tint: [0.86, 0.86, 0.80], amb: [0.05, 0.055, 0.053] },
  { id: 'stairA', name: 'Boat stairs',   r: [2, 17, 2, 5],   ramp: 'z', y0: 0, y1: -2.8, h: 2.7, floor: 'slate', tint: [0.8, 0.88, 0.85], amb: [0.044, 0.054, 0.058] },
  { id: 'boat',   name: 'Boathouse',     r: [1, 22, 14, 8],  y: -2.8, h: 4.2, floor: 'slate', tint: [0.76, 0.86, 0.84], amb: [0.056, 0.072, 0.078] },
  { id: 'tunnel', name: 'Pipe tunnel',   r: [16, 25, 6, 2],  y: -2.8, h: 2.4, floor: 'rock', wall: 'rock', tint: [1.5, 1.6, 1.5], amb: [0.05, 0.058, 0.058] },
  { id: 'stairB', name: 'Tunnel stairs', r: [22, 25, 4, 2],  ramp: 'x', y0: -2.8, y1: 0, h: 2.7, floor: 'slate', tint: [0.8, 0.88, 0.85], amb: [0.046, 0.054, 0.054] },
  { id: 'lamp',   name: 'Lamp room',     r: [39, 14, 7, 7],  y: 14, h: 3.6, floor: 'plate', tint: [0.95, 0.95, 0.92], amb: [0.085, 0.105, 0.112], glass: true }
];
/* x,z is the doorway cell. ax is the direction you walk through it. */
const DOORS = [
  { id: 'd_bunk_hall',     c: [4, 7],   ax: 'z', sign: [0, 1, 'BUNKS'] },
  { id: 'd_bunk_galley',   c: [8, 3],   ax: 'x' },
  { id: 'd_galley_hall',   c: [12, 7],  ax: 'z', sign: [0, 1, 'GALLEY'] },
  { id: 'd_galley_store',  c: [17, 4],  ax: 'x' },
  { id: 'd_store_hall',    c: [20, 7],  ax: 'z', sign: [0, 1, 'OIL STORE'] },
  { id: 'd_store_yard',    c: [24, 3],  ax: 'x', sign: [1, 0, 'OIL STORE'] },
  { id: 'd_hall_yard',     c: [24, 8],  ax: 'x', sign: [1, 0, 'QUARTERS'] },
  { id: 'd_hall_wash',     c: [3, 10],  ax: 'z', sign: [0, -1, 'WASH HOUSE'] },
  { id: 'd_hall_radio',    c: [9, 10],  ax: 'z', sign: [0, -1, 'RADIO'] },
  { id: 'd_hall_office',   c: [16, 10], ax: 'z', sign: [0, -1, 'KEEPER'], lock: 'key' },
  { id: 'd_wash_radio',    c: [6, 13],  ax: 'x' },
  { id: 'd_office_engine', c: [20, 13], ax: 'x', lock: 'bolt', boltFrom: 'office' },
  { id: 'd_yard_engine',   c: [27, 10], ax: 'z', sign: [0, -1, 'ENGINE HOUSE'] },
  { id: 'd_yard_tower',    c: [37, 5],  ax: 'x', sign: [-1, 0, 'TOWER'], lock: 'flags' },
  { id: 'd_wash_stair',    c: [3, 16],  ax: 'z', sign: [0, -1, 'BOATS'] },
  { id: 'd_boat_tunnel',   c: [15, 25], ax: 'x' },
  { id: 'd_engine_pump',   c: [27, 19], ax: 'z', sign: [0, -1, 'PUMPS'] }
];
const LINK = { a: [41, 7], b: [44, 18] };   // tower foot <-> lamp room

const roomById = {}, grid = new Int16Array(GW * GH).fill(-1), REGIONS = [];
ROOMS.forEach(R => { roomById[R.id] = R; R.idx = REGIONS.push(R) - 1; carve(R); });
DOORS.forEach(d => {
  const [x, z] = d.c, back = regionAtCell(d.ax === 'x' ? x - 1 : x, d.ax === 'x' ? z : z - 1);
  const y = back.ramp ? 0 : back.y;
  d.region = { id: d.id, name: '', r: [x, z, 1, 1], y, h: 2.3, floor: 'slate', tint: [0.7, 0.74, 0.7], amb: [0.05, 0.055, 0.054], door: d };
  d.region.idx = REGIONS.push(d.region) - 1; carve(d.region);
  d.x = (x + 0.5) * C; d.z = (z + 0.5) * C; d.y = y;
});
function carve(R) { const [x, z, w, h] = R.r; for (let j = z; j < z + h; j++) for (let i = x; i < x + w; i++) grid[j * GW + i] = R.idx; }
function regionAtCell(i, j) { return i < 0 || j < 0 || i >= GW || j >= GH ? null : REGIONS[grid[j * GW + i]] || null; }
function regionAt(x, z) { return regionAtCell(Math.floor(x / C), Math.floor(z / C)); }
/* Name of the room you are standing in; doorways count as the room behind you. */
function floorIn(R, x, z) {
  if (!R) return 0;
  if (!R.ramp) return R.y;
  const [rx, rz, rw, rh] = R.r;
  const t = R.ramp === 'z' ? (z / C - rz) / rh : (x / C - rx) / rw;
  return lerp(R.y0, R.y1, clamp(t, 0, 1));
}
const floorAt = (x, z) => floorIn(regionAt(x, z), x, z);
const cellCentre = (i, j) => ({ x: (i + 0.5) * C, z: (j + 0.5) * C });

/* ---- furniture ----------------------------------------------------------
   W(type, room, side, along, opts) stands a piece against a wall.
   P(type, cx, cz, rot, opts) stands it free. rot 0 faces south, 1 east, 2 north, 3 west. */
const PROPS = [], propById = {};
/* footprint: width along the front, depth, height; tall pieces block sight, low ones hide you when crouched */
const SIZE = {
  bunkbed: [2.0, 0.95, 1.85], trunk: [0.95, 0.5, 0.52], locker: [0.8, 0.62, 2.05], table: [1.1, 0.7, 0.76],
  sealed: [0.9, 0.7, 0.7], range: [1.5, 0.75, 0.95], counter: [1.8, 0.62, 0.92], dresser: [1.2, 0.48, 1.9],
  barrel: [0.66, 0.66, 0.95], longtable: [2.4, 0.95, 0.78], rack: [2.3, 0.55, 2.1], drums: [1.4, 0.7, 0.95],
  tidy: [1.7, 0.4, 1.7], hooks: [1.4, 0.25, 0], crates: [1.2, 0.8, 1.3], bench: [1.7, 0.6, 0.86], pew: [1.5, 0.4, 0.46],
  tub: [1.75, 0.85, 0.62], basins: [1.6, 0.5, 0.9], sheet: [2.2, 0.1, 0], radiodesk: [1.8, 0.7, 1.5], chart: [1.5, 0.8, 0.9],
  cabinet: [0.9, 0.45, 1.35], desk: [1.6, 0.8, 0.8], bookcase: [1.4, 0.42, 2.1], lenscase: [0.9, 0.5, 1.5],
  compressor: [3.0, 1.5, 2.1], generator: [2.3, 1.1, 1.35], mast: [0.3, 0.3, 0], cistern: [1.7, 1.7, 1.0], lowwall: [2.6, 0.4, 1.05],
  coal: [1.9, 1.1, 1.1], shed: [1.6, 1.0, 2.1], oarrack: [1.2, 0.3, 0], cart: [1.7, 0.95, 1.0], spiral: [2.3, 2.3, 4.6],
  shears: [1.6, 0.2, 0], lens: [2.1, 2.1, 3.0], pump: [1.5, 0.7, 1.4], boat: [4.6, 1.7, 1.1], hoist: [0.9, 0.5, 1.3], nets: [1.9, 0.5, 1.9],
  pipes: [0, 0, 0]
};
function addProp(type, x, z, rot, o) {
  const [w, d, h] = SIZE[type], odd = rot % 2, p = Object.assign({ type, x, z, rot, w, d, h, y: floorAt(x, z) }, o);
  p.hx = (odd ? d : w) / 2; p.hz = (odd ? w : d) / 2;
  p.region = regionAt(x, z);
  p.solid = p.solid !== false && h > 0;
  p.cover = h > 1.35 ? 2 : h >= 0.7 ? 1 : 0;          // 2 blocks sight, 1 blocks it only if you crouch
  if (type === 'sheet') { p.cover = 2; p.solid = false; }
  if (p.id) propById[p.id] = p;
  PROPS.push(p); return p;
}
const P = (type, cx, cz, rot = 0, o = {}) => addProp(type, cx * C, cz * C, rot, o);
function W(type, room, side, along, o = {}) {
  const [rx, rz, rw, rh] = roomById[room].r, d = SIZE[type][1] / 2 + 0.05;
  if (side === 'n') return addProp(type, along * C, rz * C + d, 0, o);
  if (side === 's') return addProp(type, along * C, (rz + rh) * C - d, 2, o);
  if (side === 'w') return addProp(type, rx * C + d, along * C, 1, o);
  return addProp(type, (rx + rw) * C - d, along * C, 3, o);
}
W('bunkbed', 'bunk', 'w', 2.2, { hide: 'bunk' }); W('bunkbed', 'bunk', 'w', 5.0); W('bunkbed', 'bunk', 'n', 5.0, { hide: 'bunk' });
W('trunk', 'bunk', 's', 6.6); W('sealed', 'bunk', 's', 2.4, { id: 'crate0' }); P('table', 4.6, 4.0, 0, { id: 'bunkTable' }); W('locker', 'bunk', 'n', 7.5, { hide: 'locker' });

W('range', 'galley', 'n', 10.4); W('counter', 'galley', 'n', 12.3, { id: 'counter' }); W('counter', 'galley', 'n', 14.0, { sink: 1 });
W('dresser', 'galley', 'w', 5.6, { id: 'dresser' }); W('dresser', 'galley', 's', 15.0); W('barrel', 'galley', 'e', 1.6);
P('longtable', 13.0, 4.2, 0, { id: 'longtable' });

P('rack', 20.0, 3.1, 1, { id: 'rack' }); P('rack', 22.3, 2.4, 0); W('drums', 'store', 's', 18.7); W('tidy', 'store', 's', 22.5, { id: 'tidy' });
W('sealed', 'store', 'n', 18.6, { id: 'crate1' }); W('barrel', 'store', 'e', 5.4);

W('locker', 'hall', 'n', 7.4, { hide: 'locker' }); W('locker', 'hall', 's', 13.0, { hide: 'locker' }); W('hooks', 'hall', 'n', 2.2);
W('pew', 'hall', 's', 11.2); W('crates', 'hall', 's', 23.2); W('hooks', 'hall', 'n', 16.0); W('barrel', 'hall', 'w', 9.5);

W('tub', 'wash', 'w', 13.3); W('basins', 'wash', 'n', 5.1, { id: 'basins' }); P('sheet', 4.3, 14.5, 1); P('sheet', 2.6, 12.5, 0);
W('cabinet', 'wash', 'e', 15.2, { id: 'washCabinet' });

W('radiodesk', 'radio', 'e', 13.4, { id: 'radiodesk' }); W('chart', 'radio', 's', 10.6, { id: 'chart' }); W('locker', 'radio', 's', 7.6, { hide: 'locker' });
W('cabinet', 'radio', 'n', 12.0, { id: 'radioCabinet' }); W('cabinet', 'radio', 'w', 11.6);

W('desk', 'office', 's', 16.4, { id: 'desk' }); W('bookcase', 'office', 'w', 12.2); W('bookcase', 'office', 'w', 14.4); W('lenscase', 'office', 'n', 18.7, { id: 'lenscase' });
W('locker', 'office', 's', 19.5, { hide: 'locker' });

P('compressor', 24.4, 13.4, 0); P('generator', 24.0, 16.5, 0, { id: 'generator' }); W('locker', 'engine', 'e', 12.0, { hide: 'locker' });
W('bench', 'engine', 'e', 15.6, { id: 'engineBench' }); W('drums', 'engine', 's', 21.9); W('barrel', 'engine', 'n', 21.6); W('oarrack', 'engine', 's', 24.8, { id: 'rackB' });

P('mast', 31.0, 4.6, 0, { id: 'mast' }); P('cistern', 28.2, 5.2, 0, { id: 'cistern' }); P('lowwall', 33.4, 7.6, 0); P('lowwall', 34.2, 3.0, 1); P('lowwall', 29.0, 8.0, 0);
W('coal', 'yard', 'n', 35.6); W('shed', 'yard', 's', 35.4, { hide: 'locker', label: 'coal shed' }); W('oarrack', 'yard', 'n', 27.4, { id: 'rackA' }); P('cart', 31.4, 8.4, 0); W('barrel', 'yard', 'n', 30.4);

P('spiral', 41.5, 5.2, 0); W('locker', 'tower', 'n', 39.0, { hide: 'locker' }); W('shears', 'tower', 's', 42.6); W('bench', 'tower', 'e', 4.4); W('drums', 'tower', 'w', 8.0);

P('lens', 42.5, 17.5, 0, { id: 'lens' });

W('pump', 'pump', 'e', 24.0); W('locker', 'pump', 'e', 21.0, { hide: 'locker' }); W('trunk', 'pump', 's', 28.2, { id: 'pumpTrunk' });

P('pipes', 18.0, 25.5, 0, { solid: false }); W('barrel', 'tunnel', 'n', 20.6); W('oarrack', 'tunnel', 's', 18.0, { id: 'rackC' });

P('boat', 5.6, 27.4, 0, { id: 'boat' }); W('hoist', 'boat', 'w', 24.6, { id: 'hoist' }); W('bench', 'boat', 'n', 9.0, { id: 'boatBench' }); W('nets', 'boat', 'n', 12.0);
W('locker', 'boat', 'n', 5.4, { hide: 'locker' }); W('sealed', 'boat', 's', 11.8, { id: 'crate2' }); W('barrel', 'boat', 's', 14.3); W('crates', 'boat', 'e', 28.0);

/* Wall lamps the player can light to draw the Trimmer away. */
const LAMPS = [
  ['bunk', 's', 5.4], ['galley', 's', 10.6], ['store', 'w', 2.0], ['hall', 'n', 9.6], ['hall', 's', 19.4], ['wash', 'e', 11.8],
  ['radio', 'w', 14.4], ['office', 'e', 11.8], ['engine', 'n', 25.0], ['yard', 'w', 5.6], ['tower', 'w', 3.4], ['pump', 'w', 21.4], ['boat', 'n', 7.0], ['tunnel', 'n', 17.2]
].map(([room, side, a], i) => {
  const R = roomById[room], [rx, rz, rw, rh] = R.r, d = 0.14, L = { i, room, side };
  L.x = side === 'w' ? rx * C + d : side === 'e' ? (rx + rw) * C - d : a * C;
  L.z = side === 'n' ? rz * C + d : side === 's' ? (rz + rh) * C - d : a * C;
  L.nx = side === 'w' ? 1 : side === 'e' ? -1 : 0; L.nz = side === 'n' ? 1 : side === 's' ? -1 : 0;
  L.y = floorAt(L.x + L.nx * 0.1, L.z + L.nz * 0.1) + 1.72; return L;
});

/* Windows: x or z along the wall. Moonlight is baked in from each. */
const WINDOWS = [
  ['bunk', 'n', 3.2], ['galley', 'n', 13.2], ['store', 'n', 21.0], ['wash', 'w', 15.0], ['radio', 's', 9.0], ['office', 's', 18.0],
  ['engine', 'e', 17.6], ['engine', 's', 23.4], ['pump', 's', 26.8], ['bunk', 'w', 3.6], ['tower', 'n', 41.5], ['tower', 'e', 6.6]
];

/* ---- sight, collision and routes ---------------------------------------- */
const blocked = new Uint8Array(GW * GH);
for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) if (!regionAtCell(i, j)) blocked[j * GW + i] = 1;
PROPS.forEach(p => {
  if (!p.solid) return;
  const m = 0.3;
  for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) {
    const c = cellCentre(i, j);
    if (Math.abs(c.x - p.x) < p.hx + m && Math.abs(c.z - p.z) < p.hz + m) blocked[j * GW + i] = 1;
  }
});

function segBox(ax, az, bx, bz, p) {
  let t0 = 0, t1 = 1; const dx = bx - ax, dz = bz - az;
  for (const [o, d, lo, hi] of [[ax, dx, p.x - p.hx, p.x + p.hx], [az, dz, p.z - p.hz, p.z + p.hz]]) {
    if (Math.abs(d) < 1e-6) { if (o < lo || o > hi) return false; continue; }
    let a = (lo - o) / d, b = (hi - o) / d; if (a > b) [a, b] = [b, a];
    t0 = Math.max(t0, a); t1 = Math.min(t1, b); if (t0 > t1) return false;
  }
  return true;
}
/* Walks the grid from a to b. Returns the distance reached, or the full length if clear. */
function castGrid(ax, az, bx, bz, doors) {
  const L = Math.hypot(bx - ax, bz - az); if (L < 1e-4) return L;
  const dx = (bx - ax) / L, dz = (bz - az) / L;
  let i = Math.floor(ax / C), j = Math.floor(az / C);
  const si = dx > 0 ? 1 : -1, sj = dz > 0 ? 1 : -1;
  let tx = Math.abs(dx) < 1e-9 ? 1e9 : ((i + (dx > 0 ? 1 : 0)) * C - ax) / dx, tz = Math.abs(dz) < 1e-9 ? 1e9 : ((j + (dz > 0 ? 1 : 0)) * C - az) / dz;
  const ux = Math.abs(C / (dx || 1e-9)), uz = Math.abs(C / (dz || 1e-9));
  let t = 0;
  for (let n = 0; n < 200; n++) {
    const R = regionAtCell(i, j); if (!R) return t;
    if (doors && R.door) {
      const st = doors[R.door.id];
      if (st && st.a < 0.55) {            // shut leaf across the middle of the doorway
        const d = R.door, tt = d.ax === 'x' ? (d.x - ax) / (dx || 1e-9) : (d.z - az) / (dz || 1e-9);
        if (tt > 0 && tt < L && tt >= t - 0.01 && tt <= Math.min(tx, tz) + 0.01) return tt;
      }
    }
    t = Math.min(tx, tz); if (t >= L) return L;
    if (tx < tz) { i += si; tx += ux; } else { j += sj; tz += uz; }
  }
  return t;
}
function clearSight(ax, az, bx, bz, low, doors) {
  const L = Math.hypot(bx - ax, bz - az);
  if (castGrid(ax, az, bx, bz, doors) < L - 0.02) return false;
  for (const p of PROPS) if (p.cover === 2 || (low && p.cover === 1)) if (segBox(ax, az, bx, bz, p)) return false;
  return true;
}
/* Pushes a circle out of walls, furniture and shut doors. */
function collide(pos, r, doors) {
  for (let k = 0; k < 3; k++) {
    const ci = Math.floor(pos.x / C), cj = Math.floor(pos.z / C);
    for (let j = cj - 1; j <= cj + 1; j++) for (let i = ci - 1; i <= ci + 1; i++) if (!regionAtCell(i, j)) pushOut(pos, r, (i + 0.5) * C, (j + 0.5) * C, C / 2, C / 2);
    for (const d of DOORS) {
      if (Math.abs(d.x - pos.x) > 2 || Math.abs(d.z - pos.z) > 2) continue;
      for (const s of [-1, 1]) d.ax === 'x' ? pushOut(pos, r, d.x, d.z + s * 0.6, 0.12, 0.1) : pushOut(pos, r, d.x + s * 0.6, d.z, 0.1, 0.12);
      if (doors && doors[d.id].a < 0.6) d.ax === 'x' ? pushOut(pos, r, d.x, d.z, 0.06, 0.6) : pushOut(pos, r, d.x, d.z, 0.6, 0.06);
    }
    for (const p of PROPS) if (p.solid && Math.abs(p.x - pos.x) < p.hx + r && Math.abs(p.z - pos.z) < p.hz + r) pushOut(pos, r, p.x, p.z, p.hx, p.hz);
  }
}
function pushOut(pos, r, x, z, hx, hz) {
  const dx = pos.x - x, dz = pos.z - z, qx = clamp(dx, -hx, hx), qz = clamp(dz, -hz, hz), ex = dx - qx, ez = dz - qz, d2 = ex * ex + ez * ez;
  if (d2 >= r * r) return;
  if (d2 > 1e-8) { const d = Math.sqrt(d2), k = (r - d) / d; pos.x += ex * k; pos.z += ez * k; }
  else { const px = hx + r - Math.abs(dx), pz = hz + r - Math.abs(dz); if (px < pz) pos.x += dx < 0 ? -px : px; else pos.z += dz < 0 ? -pz : pz; }
}

const cellIndex = (x, z) => clamp(Math.floor(z / C), 0, GH - 1) * GW + clamp(Math.floor(x / C), 0, GW - 1);
const LINK_A = LINK.a[1] * GW + LINK.a[0], LINK_B = LINK.b[1] * GW + LINK.b[0];
function nearestFree(c) {
  if (!blocked[c]) return c;
  const ci = c % GW, cj = (c / GW) | 0, home = grid[c]; let best = -1, bd = 1e9;
  for (let r = 1; r < 6 && best < 0; r++) for (let j = cj - r; j <= cj + r; j++) for (let i = ci - r; i <= ci + r; i++) {
    if (i < 0 || j < 0 || i >= GW || j >= GH || blocked[j * GW + i]) continue;
    const d = (i - ci) ** 2 + (j - cj) ** 2 + (grid[j * GW + i] === home ? 0 : 30);
    if (d < bd) { bd = d; best = j * GW + i; }
  }
  return best < 0 ? c : best;
}
const DIRS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];
/* Steps that would clip furniture standing across the line between two cells. */
const edgeShut = new Uint8Array(GW * GH * 8);
for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) {
  if (blocked[j * GW + i]) continue;
  DIRS.forEach(([dx, dz], k) => {
    const a = cellCentre(i, j), b = cellCentre(i + dx, j + dz);
    for (const p of PROPS) if (p.solid && Math.abs(p.x - a.x) < p.hx + 2 && Math.abs(p.z - a.z) < p.hz + 2 && segBox(a.x, a.z, b.x, b.z, { x: p.x, z: p.z, hx: p.hx + 0.27, hz: p.hz + 0.27 })) { edgeShut[(j * GW + i) * 8 + k] = 1; break; }
  });
}
/* Dijkstra over the grid from one cell. Good enough at this size, and gives distances to everywhere at once. */
function flood(from) {
  const dist = new Float64Array(GW * GH).fill(1e9), prev = new Int32Array(GW * GH).fill(-1), heap = [[0, from]];
  dist[from] = 0;
  while (heap.length) {
    const top = heap[0], last = heap.pop();
    if (heap.length) {
      let i = 0; heap[0] = last;
      for (;;) { let l = 2 * i + 1, m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; l++; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (m === i) break; [heap[i], heap[m]] = [heap[m], heap[i]]; i = m; }
    }
    const [d, c] = top; if (d > dist[c]) continue;
    const ci = c % GW, cj = (c / GW) | 0;
    const relax = (n, w) => {
      if (d + w >= dist[n]) return;
      dist[n] = d + w; prev[n] = c; heap.push([d + w, n]);
      let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; }
    };
    for (let k = 0; k < 8; k++) {
      if (edgeShut[c * 8 + k]) continue;
      const [dx, dz, w] = DIRS[k], i = ci + dx, j = cj + dz; if (i < 0 || j < 0 || i >= GW || j >= GH) continue;
      const n = j * GW + i; if (blocked[n]) continue;
      if (dx && dz && (blocked[cj * GW + i] || blocked[j * GW + ci])) continue;
      relax(n, w);
    }
    if (c === LINK_A) relax(LINK_B, 6); if (c === LINK_B) relax(LINK_A, 6);
  }
  return { dist, prev };
}
function route(ax, az, bx, bz) {
  const a = nearestFree(cellIndex(ax, az)), b = nearestFree(cellIndex(bx, bz)), f = flood(b);
  if (f.dist[a] > 1e8) return null;
  const out = []; let c = a;
  while (c !== b && out.length < 400) { const n = f.prev[c]; if (n < 0) break; out.push({ c: n, x: (n % GW + 0.5) * C, z: (((n / GW) | 0) + 0.5) * C, link: (c === LINK_A && n === LINK_B) || (c === LINK_B && n === LINK_A) }); c = n; }
  return { pts: out, len: f.dist[a] * C };
}
