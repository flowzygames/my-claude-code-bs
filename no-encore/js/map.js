'use strict';
/* Vane Manor: ten rooms round a great hall, all on one floor. One cell of the grid is C metres.
   Nearly every room has two ways out, so there is always somewhere to run. */
const C = 1.4, GW = 30, GH = 23;

const ROOMS = [
  { id: 'bedroom', name: 'His bedroom',  r: [1, 1, 6, 5],   h: 3.2, floor: 'carpet',   wall: 'plaster',  tint: [0.20, 0.42, 0.46], amb: [0.030, 0.034, 0.044] },
  { id: 'closet',  name: 'Shoe closet',  r: [8, 1, 6, 5],   h: 3.0, floor: 'parquet',  wall: 'plaster',  tint: [0.80, 0.44, 0.44], amb: [0.036, 0.029, 0.032] },
  { id: 'awards',  name: 'Trophy room',  r: [15, 1, 6, 5],  h: 3.4, floor: 'carpet',   wall: 'plaster',  tint: [0.55, 0.11, 0.13], amb: [0.036, 0.027, 0.027] },
  { id: 'studio',  name: 'Studio',       r: [22, 1, 6, 5],  h: 3.0, floor: 'carpet',   wall: 'plaster',  tint: [0.38, 0.22, 0.38], amb: [0.031, 0.025, 0.038] },
  { id: 'lounge',  name: 'Lounge',       r: [1, 7, 6, 6],   h: 3.2, floor: 'parquet',  wall: 'plaster',  tint: [0.80, 0.58, 0.36], amb: [0.036, 0.029, 0.027] },
  { id: 'hall',    name: 'Great hall',   r: [8, 7, 13, 6],  h: 5.4, floor: 'checker',  wall: 'marble',   tint: [0.92, 0.84, 0.76], amb: [0.036, 0.032, 0.040] },
  { id: 'gym',     name: 'Gym',          r: [22, 7, 6, 6],  h: 3.2, floor: 'rubber',   wall: 'plaster',  tint: [0.78, 0.58, 0.14], amb: [0.034, 0.030, 0.030] },
  { id: 'kitchen', name: 'Kitchen',      r: [1, 14, 6, 6],  h: 3.0, floor: 'checker',  wall: 'mosaic',   tint: [0.50, 0.76, 0.64], amb: [0.030, 0.034, 0.034] },
  { id: 'dining',  name: 'Dining room',  r: [8, 14, 6, 6],  h: 3.2, floor: 'parquet',  wall: 'plaster',  tint: [0.17, 0.23, 0.44], amb: [0.033, 0.028, 0.032] },
  { id: 'cinema',  name: 'Cinema',       r: [15, 14, 6, 6], h: 3.4, floor: 'carpet',   wall: 'plaster',  tint: [0.50, 0.08, 0.17], amb: [0.034, 0.023, 0.030] },
  { id: 'garage',  name: 'Garage',       r: [22, 14, 7, 8], h: 3.8, floor: 'concrete', wall: 'concrete', tint: [0.86, 0.88, 0.95], amb: [0.029, 0.030, 0.042] }
];
/* c is the doorway cell. ax is the direction you walk through it. */
const DOORS = [
  { id: 'd_bed_closet',     c: [7, 3],   ax: 'x' },
  { id: 'd_bed_lounge',     c: [3, 6],   ax: 'z', sign: [0, 1, 'HIS BEDROOM'] },
  { id: 'd_closet_hall',    c: [10, 6],  ax: 'z', sign: [0, 1, 'SHOES'] },
  { id: 'd_closet_awards',  c: [14, 3],  ax: 'x' },
  { id: 'd_awards_hall',    c: [18, 6],  ax: 'z', sign: [0, 1, 'TROPHIES'] },
  { id: 'd_awards_studio',  c: [21, 3],  ax: 'x' },
  { id: 'd_studio_gym',     c: [25, 6],  ax: 'z', sign: [0, 1, 'STUDIO'] },
  { id: 'd_lounge_hall',    c: [7, 10],  ax: 'x', sign: [1, 0, 'LOUNGE'] },
  { id: 'd_hall_gym',       c: [21, 10], ax: 'x', sign: [-1, 0, 'GYM'] },
  { id: 'd_lounge_kitchen', c: [3, 13],  ax: 'z', sign: [0, -1, 'KITCHEN'] },
  { id: 'd_hall_dining',    c: [10, 13], ax: 'z', sign: [0, -1, 'DINING'] },
  { id: 'd_kitchen_dining', c: [7, 16],  ax: 'x' },
  { id: 'd_hall_cinema',    c: [18, 13], ax: 'z', sign: [0, -1, 'CINEMA'] },
  { id: 'd_dining_cinema',  c: [14, 16], ax: 'x' },
  { id: 'd_gym_garage',     c: [25, 13], ax: 'z', sign: [0, -1, 'GARAGE'], lock: 'key' },
  { id: 'd_cinema_garage',  c: [21, 17], ax: 'x', sign: [-1, 0, 'GARAGE'], lock: 'key' }
];
const LAIR = [19.5, 10.4];                 // where he waits while you catch your breath

const roomById = {}, grid = new Int16Array(GW * GH).fill(-1), REGIONS = [];
ROOMS.forEach(R => { R.y = 0; roomById[R.id] = R; R.idx = REGIONS.push(R) - 1; carve(R); });
DOORS.forEach(d => {
  const [x, z] = d.c;
  d.region = { id: d.id, name: '', r: [x, z, 1, 1], y: 0, h: 2.3, floor: 'marble', wall: 'plaster', tint: [0.5, 0.42, 0.38], amb: [0.030, 0.026, 0.028], door: d };
  d.region.idx = REGIONS.push(d.region) - 1; carve(d.region);
  d.x = (x + 0.5) * C; d.z = (z + 0.5) * C; d.y = 0; d.rooms = (d.ax === 'x' ? [[x - 1, z], [x + 1, z]] : [[x, z - 1], [x, z + 1]]).map(c => REGIONS[grid[c[1] * GW + c[0]]]);
});
function carve(R) { const [x, z, w, h] = R.r; for (let j = z; j < z + h; j++) for (let i = x; i < x + w; i++) grid[j * GW + i] = R.idx; }
function regionAtCell(i, j) { return i < 0 || j < 0 || i >= GW || j >= GH ? null : REGIONS[grid[j * GW + i]] || null; }
function regionAt(x, z) { return regionAtCell(Math.floor(x / C), Math.floor(z / C)); }
const cellCentre = (i, j) => ({ x: (i + 0.5) * C, z: (j + 0.5) * C });

/* ---- furniture ----------------------------------------------------------
   W(type, room, side, along, opts) stands a piece against a wall.
   P(type, cx, cz, rot, opts) stands it free. rot 0 faces south, 1 east, 2 north, 3 west. */
const PROPS = [], propById = {};
/* footprint: width along the front, depth, height; tall pieces block sight, low ones hide you when crouched */
const SIZE = {
  console: [2.6, 0.95, 1.05], speaker: [0.75, 0.6, 1.75], sofa: [2.2, 0.9, 0.85], amps: [0.75, 0.6, 1.6], mic: [0.4, 0.4, 0],
  wardrobe: [0.95, 0.66, 2.15], shoes: [2.2, 0.45, 2.1], island: [2.0, 0.95, 0.95], mirror: [1.3, 0.3, 2.1], rail: [1.8, 0.5, 1.6], sealed: [0.95, 0.7, 0.74],
  trophies: [1.7, 0.5, 2.1], pouf: [1.6, 0.6, 0.48], bed: [2.8, 2.3, 0.85], nightstand: [0.6, 0.5, 0.6], vanity: [1.6, 0.52, 0.85],
  plant: [0.6, 0.6, 1.9], fireplace: [2.6, 0.6, 1.6], coffee: [1.3, 0.8, 0.42], piano: [1.6, 1.9, 1.05], bar: [2.6, 0.7, 1.12], shelfwall: [2.2, 0.42, 2.2],
  statue: [2.0, 2.0, 5.0], planter: [1.9, 0.7, 1.0], figure: [0.7, 0.7, 2.4], disc: [0, 0, 0], chandelier: [0, 0, 0],
  treadmill: [0.85, 1.8, 1.3], weights: [1.9, 0.5, 1.1], benchpress: [1.4, 1.5, 1.05],
  counter: [2.0, 0.65, 0.93], fridge: [1.3, 0.75, 2.1], kisland: [2.3, 1.0, 0.95], dtable: [4.4, 1.3, 0.8], sideboard: [1.9, 0.5, 0.95],
  screen: [5.4, 0.2, 0], seats: [4.4, 0.9, 1.05], popcorn: [0.8, 0.6, 1.7], sidetable: [1.3, 0.5, 0.8],
  buggy: [1.5, 2.6, 1.75], car: [2.0, 4.4, 1.3], hoist: [0.9, 0.5, 1.3], bench: [1.8, 0.62, 0.88], tyres: [0.9, 0.9, 1.0]
};
function addProp(type, x, z, rot, o) {
  const [w, d, h] = SIZE[type], odd = rot % 2, p = Object.assign({ type, x, z, rot, w, d, h, y: 0 }, o);
  p.hx = (odd ? d : w) / 2; p.hz = (odd ? w : d) / 2;
  p.region = regionAt(x, z);
  p.solid = p.solid !== false && h > 0;
  p.cover = h > 1.35 ? 2 : h >= 0.7 ? 1 : 0;          // 2 blocks sight, 1 blocks it only if you crouch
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
const HIDE = { hide: 'closet' };
W('bed', 'bedroom', 'n', 3.7, { hide: 'bed' }); W('nightstand', 'bedroom', 'n', 5.05, { id: 'nightstand' }); W('nightstand', 'bedroom', 'n', 2.3); W('wardrobe', 'bedroom', 'w', 4.9, HIDE); W('vanity', 'bedroom', 's', 5.4, { id: 'vanity' }); W('plant', 'bedroom', 'n', 6.6); W('mirror', 'bedroom', 'w', 2.6);

W('wardrobe', 'closet', 'n', 11.0, { hide: 'closet', id: 'start' }); W('shoes', 'closet', 'n', 9.3); W('shoes', 'closet', 'n', 12.8); P('island', 11.6, 4.3, 0, { id: 'closetIsland' }); W('rail', 'closet', 's', 12.8); W('mirror', 'closet', 's', 8.8);

W('trophies', 'awards', 'n', 16.3); W('trophies', 'awards', 'n', 19.7); W('sealed', 'awards', 'n', 18.0, { id: 'case1' }); W('wardrobe', 'awards', 's', 20.2, HIDE); W('pouf', 'awards', 's', 16.6); P('figure', 18.0, 3.9, 0, { pose: 'star' });

W('console', 'studio', 'n', 25.0, { id: 'console' }); W('speaker', 'studio', 'n', 23.6); W('speaker', 'studio', 'n', 26.4); W('sofa', 'studio', 'w', 5.0); W('sealed', 'studio', 'e', 2.5, { id: 'case0' }); W('wardrobe', 'studio', 'e', 5.2, HIDE); W('amps', 'studio', 'e', 3.7); P('mic', 26.2, 3.9);

W('fireplace', 'lounge', 'w', 10.0, { id: 'fireplace' }); P('sofa', 4.7, 10.2, 3); P('coffee', 3.2, 10.0, 1, { id: 'coffee' }); P('piano', 5.7, 8.1, 0, { id: 'piano' }); W('shelfwall', 'lounge', 'n', 2.0); W('bar', 'lounge', 's', 5.4, { id: 'bar' }); W('wardrobe', 'lounge', 'w', 12.4, HIDE);

P('statue', 14.5, 10, 0, { id: 'statue' }); for (const [x, z, r, pose] of [[8.75, 7.75, 0, 'bow'], [16.3, 7.75, 0, 'star'], [20.25, 7.75, 0, 'reach'], [8.75, 12.25, 2, 'glam'], [12.7, 12.25, 2, 'reach'], [20.25, 12.25, 2, 'bow']]) P('figure', x, z, r, { pose });
P('planter', 11.5, 10, 1); P('planter', 17.5, 10, 1); P('chandelier', 11.5, 10); P('chandelier', 17.5, 10); W('pouf', 'hall', 'n', 14.5); W('pouf', 'hall', 's', 14.6);

W('treadmill', 'gym', 'n', 22.8); W('treadmill', 'gym', 'n', 23.9); W('weights', 'gym', 'e', 11.4, { id: 'weights' }); P('benchpress', 26.5, 9.1, 0, { id: 'press' }); W('wardrobe', 'gym', 'w', 12.3, HIDE); W('mirror', 'gym', 'e', 8.2); W('plant', 'gym', 's', 27.5);

W('counter', 'kitchen', 'w', 15.2, { id: 'counter' }); W('counter', 'kitchen', 'w', 16.7, { hob: 1 }); W('counter', 'kitchen', 'w', 18.2); W('fridge', 'kitchen', 'n', 5.4); P('kisland', 4.5, 17.3, 1, { id: 'kisland' }); W('wardrobe', 'kitchen', 's', 5.9, HIDE);

P('dtable', 11.1, 17.7, 0, { id: 'dtable' }); W('sideboard', 'dining', 's', 11.1, { id: 'sideboard' }); W('wardrobe', 'dining', 'w', 18.6, HIDE); W('plant', 'dining', 'n', 8.6); P('chandelier', 11.1, 17.7, 0, { low: 1 }); P('figure', 13.35, 19.3, 3, { pose: 'glam' });

W('screen', 'cinema', 's', 18.0, { id: 'screen' }); P('seats', 18.0, 17.3); W('popcorn', 'cinema', 'n', 15.7); W('sidetable', 'cinema', 'w', 18.3, { id: 'sidetable' }); W('wardrobe', 'cinema', 'n', 20.3, HIDE);

P('buggy', 25.5, 18.4, 0, { id: 'buggy' }); W('hoist', 'garage', 's', 27.6, { id: 'hoist' }); P('car', 28.0, 17.4, 0); W('bench', 'garage', 'n', 27.6, { id: 'garageBench' }); W('tyres', 'garage', 'w', 20.8); W('wardrobe', 'garage', 'n', 22.7, HIDE); W('wardrobe', 'garage', 'e', 20.1, HIDE);

/* Empty gold discs. He likes to stand on one, put his light out, and pass for a statue. */
const DISCS = [[12.7, 7.75, 0, 'star'], [16.3, 12.25, 2, 'glam'], [20.3, 4.4, 3, 'bow'], [13.3, 14.7, 3, 'reach'], [15.7, 19.3, 1, 'star'], [24.3, 5.3, 2, 'glam'], [1.8, 8.5, 1, 'bow']].map(([x, z, r, pose]) => { P('disc', x, z, r); return { x: x * C, z: z * C, yaw: r * Math.PI / 2, pose }; });

/* ---- things on the walls: [room, side, along] ---- */
const onWall = ([room, side, a, extra], d) => { const [rx, rz, rw, rh] = roomById[room].r; return { room, side, extra, x: side === 'w' ? rx * C + d : side === 'e' ? (rx + rw) * C - d : a * C, z: side === 'n' ? rz * C + d : side === 's' ? (rz + rh) * C - d : a * C, nx: side === 'w' ? 1 : side === 'e' ? -1 : 0, nz: side === 'n' ? 1 : side === 's' ? -1 : 0 }; };
/* Record players. Put on somebody else's song and he has to come and turn it off. */
const LAMPS = [['bedroom', 'e', 4.9], ['studio', 'w', 1.8], ['kitchen', 'e', 18.4], ['cinema', 'e', 15.4], ['gym', 's', 23.6]].map((a, i) => Object.assign(onWall(a, 0.24), { i, y: 1.12 }));
const WINDOWS = [['bedroom', 'w', 3.75], ['closet', 'n', 8.2], ['lounge', 'w', 8.2], ['kitchen', 's', 3.2], ['dining', 's', 9.2], ['awards', 'n', 18.0], ['studio', 'e', 1.6], ['gym', 'e', 9.8]].filter(w => w[0] !== 'closet').map(a => onWall(a, 0));
const SCONCES = [['closet', 'e', 2.0], ['closet', 'w', 5.2], ['awards', 'w', 1.8], ['awards', 'e', 5.2], ['studio', 's', 23.6], ['lounge', 'e', 8.6], ['lounge', 's', 1.9], ['hall', 'n', 12.0], ['hall', 'n', 17.0], ['hall', 's', 12.0], ['hall', 's', 17.0], ['hall', 'w', 8.4], ['hall', 'e', 11.7], ['gym', 'w', 9.3], ['gym', 's', 26.6], ['kitchen', 'n', 2.0], ['dining', 'e', 18.2], ['dining', 'n', 12.4], ['cinema', 'w', 15.1], ['cinema', 'e', 18.6]].map(a => onWall(a, 0));
const FUSE = onWall(['gym', 'n', 27.0], 0.1);              // the breakers
const PICTURES = [['bedroom', 'e', 2.0, 0], ['awards', 'w', 4.8, 1], ['studio', 's', 27.0, 2], ['lounge', 'e', 12.0, 3], ['hall', 'w', 11.8, 0], ['hall', 'e', 8.3, 4], ['kitchen', 'e', 15.0, 5], ['dining', 'w', 14.8, 0], ['gym', 'w', 8.2, 0], ['garage', 'w', 15.0, 3]].map(a => onWall(a, 0));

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
  }
  return { dist, prev };
}
function route(ax, az, bx, bz) {
  const a = nearestFree(cellIndex(ax, az)), b = nearestFree(cellIndex(bx, bz)), f = flood(b);
  if (f.dist[a] > 1e8) return null;
  const out = []; let c = a;
  while (c !== b && out.length < 400) { const n = f.prev[c]; if (n < 0) break; out.push({ c: n, x: (n % GW + 0.5) * C, z: (((n / GW) | 0) + 0.5) * C }); c = n; }
  return { pts: out, len: f.dist[a] * C };
}
/* pockets walled in by furniture are not places anyone can go */
{ const f = flood(10 * GW + 10); for (let c = 0; c < GW * GH; c++) if (!blocked[c] && f.dist[c] > 1e8) blocked[c] = 1; }
