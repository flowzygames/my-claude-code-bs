'use strict';
/* Vane Manor, declared as rooms on a grid. One cell is C metres. Ramps join three levels: the basement,
   the ground floor and the bedroom wing. The roof sits off to one side of the grid and is joined by the lift. */
const C = 1.4, GW = 51, GH = 42;

const ROOMS = [
  { id: 'studio',  name: 'Recording studio', r: [2, 1, 8, 7],    y: 0, h: 3.0, floor: 'carpet',   wall: 'plaster', tint: [0.42, 0.26, 0.40], amb: [0.075, 0.060, 0.080] },
  { id: 'closet',  name: 'Shoe closet',      r: [11, 1, 8, 6],   y: 0, h: 3.0, floor: 'parquet',  wall: 'plaster', tint: [1.0, 0.62, 0.62],  amb: [0.085, 0.070, 0.072] },
  { id: 'awards',  name: 'Hall of awards',   r: [20, 1, 12, 6],  y: 0, h: 3.6, floor: 'carpet',   wall: 'plaster', tint: [0.62, 0.13, 0.15], amb: [0.090, 0.070, 0.062] },
  { id: 'bedroom', name: 'Master bedroom',   r: [33, 2, 10, 9],  y: 1.4, h: 3.4, floor: 'carpet', wall: 'plaster', tint: [0.24, 0.50, 0.55], amb: [0.070, 0.074, 0.084] },
  { id: 'lift',    name: 'Private lift',     r: [44, 3, 5, 6],   y: 1.4, h: 3.2, floor: 'marble', wall: 'marble',  tint: [0.95, 0.88, 0.80], amb: [0.080, 0.070, 0.066] },
  { id: 'lounge',  name: 'Lounge',           r: [2, 9, 12, 9],   y: 0, h: 3.6, floor: 'parquet',  wall: 'plaster', tint: [1.0, 0.80, 0.56],  amb: [0.085, 0.072, 0.064] },
  { id: 'atrium',  name: 'Atrium',           r: [15, 8, 14, 11], y: 0, h: 6.6, floor: 'checker',  wall: 'marble',  tint: [1.0, 0.95, 0.88],  amb: [0.105, 0.088, 0.092] },
  { id: 'gym',     name: 'Gym',              r: [30, 13, 13, 7], y: 0, h: 3.2, floor: 'rubber',   wall: 'plaster', tint: [0.98, 0.78, 0.20], amb: [0.080, 0.074, 0.066] },
  { id: 'vault',   name: 'Tape vault',       r: [44, 14, 5, 5],  y: 0, h: 2.8, floor: 'concrete', wall: 'concrete', tint: [0.72, 0.76, 0.82], amb: [0.070, 0.072, 0.080] },
  { id: 'kitchen', name: 'Kitchen',          r: [2, 19, 7, 8],   y: 0, h: 3.0, floor: 'checker',  wall: 'mosaic',  tint: [0.66, 0.95, 0.80], amb: [0.080, 0.082, 0.074] },
  { id: 'dining',  name: 'Dining room',      r: [10, 20, 9, 7],  y: 0, h: 3.4, floor: 'parquet',  wall: 'plaster', tint: [0.20, 0.28, 0.52], amb: [0.078, 0.070, 0.074] },
  { id: 'cinema',  name: 'Private cinema',   r: [20, 20, 13, 7], y: 0, h: 3.6, floor: 'carpet',   wall: 'plaster', tint: [0.60, 0.10, 0.20], amb: [0.080, 0.058, 0.068] },
  { id: 'spa',     name: 'Spa',              r: [34, 21, 8, 6],  y: 0, h: 3.0, floor: 'mosaic',   wall: 'mosaic',  tint: [0.40, 0.86, 0.90], amb: [0.064, 0.086, 0.090] },
  { id: 'stairC',  name: 'Bedroom stairs',   r: [29, 9, 4, 2],   ramp: 'x', y0: 0, y1: 1.4, h: 3.2, floor: 'marble', wall: 'marble', tint: [1.0, 0.94, 0.86], amb: [0.090, 0.076, 0.078] },
  { id: 'stairD',  name: 'Gym stairs',       r: [40, 11, 2, 2],  ramp: 'z', y0: 1.4, y1: 0, h: 2.9, floor: 'marble', wall: 'plaster', tint: [0.98, 0.78, 0.20], amb: [0.076, 0.070, 0.066] },
  { id: 'stairA',  name: 'Cellar stairs',    r: [4, 28, 2, 5],   ramp: 'z', y0: 0, y1: -2.8, h: 2.7, floor: 'concrete', wall: 'brick', tint: [1, 0.95, 0.9], amb: [0.060, 0.050, 0.050] },
  { id: 'cellar',  name: 'Bubbly cellar',    r: [2, 33, 10, 6],  y: -2.8, h: 2.9, floor: 'concrete', wall: 'brick', tint: [1.0, 0.92, 0.86], amb: [0.070, 0.056, 0.052] },
  { id: 'tunnel',  name: 'Service tunnel',   r: [13, 35, 6, 2],  y: -2.8, h: 2.4, floor: 'concrete', wall: 'concrete', tint: [0.9, 0.9, 0.92], amb: [0.060, 0.060, 0.066] },
  { id: 'garage',  name: 'Garage',           r: [20, 30, 14, 10], y: -2.8, h: 4.0, floor: 'concrete', wall: 'concrete', tint: [0.94, 0.95, 1.0], amb: [0.066, 0.068, 0.082] },
  { id: 'service', name: 'Plant room',       r: [35, 33, 5, 4],  y: -2.8, h: 2.8, floor: 'rubber', wall: 'concrete', tint: [0.9, 0.86, 0.8], amb: [0.066, 0.062, 0.062] },
  { id: 'stairB',  name: 'Garage stairs',    r: [37, 28, 2, 5],  ramp: 'z', y0: 0, y1: -2.8, h: 2.7, floor: 'concrete', wall: 'concrete', tint: [0.9, 0.9, 0.95], amb: [0.060, 0.058, 0.064] },
  { id: 'roof',    name: 'Roof stage',       r: [42, 30, 7, 9],  y: 16, h: 3.4, floor: 'rubber', wall: 'marble', tint: [0.95, 0.88, 0.84], amb: [0.135, 0.092, 0.105], open: true, low: 0.95 }
];
/* c is the doorway cell. ax is the direction you walk through it. */
const DOORS = [
  { id: 'd_studio_lounge',  c: [5, 8],   ax: 'z', sign: [0, 1, 'STUDIO'] },
  { id: 'd_studio_closet',  c: [10, 4],  ax: 'x' },
  { id: 'd_closet_awards',  c: [19, 3],  ax: 'x' },
  { id: 'd_closet_atrium',  c: [17, 7],  ax: 'z', sign: [0, 1, 'SHOES'] },
  { id: 'd_awards_atrium',  c: [26, 7],  ax: 'z', sign: [0, 1, 'MY AWARDS'] },
  { id: 'd_lounge_atrium',  c: [14, 11], ax: 'x', sign: [1, 0, 'LOUNGE'] },
  { id: 'd_lounge_atrium2', c: [14, 16], ax: 'x', sign: [1, 0, 'LOUNGE'] },
  { id: 'd_lounge_kitchen', c: [4, 18],  ax: 'z', sign: [0, -1, 'KITCHEN'] },
  { id: 'd_atrium_dining',  c: [17, 19], ax: 'z', sign: [0, -1, 'DINING'] },
  { id: 'd_atrium_cinema',  c: [23, 19], ax: 'z', sign: [0, -1, 'CINEMA'] },
  { id: 'd_atrium_gym',     c: [29, 15], ax: 'x', sign: [-1, 0, 'GYM'] },
  { id: 'd_gym_vault',      c: [43, 16], ax: 'x', sign: [-1, 0, 'VAULT'], lock: 'key' },
  { id: 'd_gym_spa',        c: [36, 20], ax: 'z', sign: [0, -1, 'SPA'] },
  { id: 'd_bed_lift',       c: [43, 5],  ax: 'x', sign: [-1, 0, 'TO THE STAGE'], lock: 'code' },
  { id: 'd_kitchen_dining', c: [9, 22],  ax: 'x' },
  { id: 'd_dining_cinema',  c: [19, 24], ax: 'x' },
  { id: 'd_cinema_spa',     c: [33, 23], ax: 'x' },
  { id: 'd_kitchen_stair',  c: [4, 27],  ax: 'z', sign: [0, -1, 'BUBBLY'] },
  { id: 'd_cellar_tunnel',  c: [12, 35], ax: 'x' },
  { id: 'd_tunnel_garage',  c: [19, 35], ax: 'x', sign: [-1, 0, 'GARAGE'] },
  { id: 'd_garage_service', c: [34, 35], ax: 'x', sign: [-1, 0, 'POWER'] },
  { id: 'd_spa_stair',      c: [37, 27], ax: 'z', sign: [0, -1, 'GARAGE'] }
];
const LINK = { a: [46, 6], b: [46, 37] };   // private lift <-> roof
const START = [30.2, 25.4, Math.PI * 0.5], LAIR = [38.5, 8.5];

const roomById = {}, grid = new Int16Array(GW * GH).fill(-1), REGIONS = [];
ROOMS.forEach(R => { roomById[R.id] = R; R.idx = REGIONS.push(R) - 1; carve(R); });
DOORS.forEach(d => {
  const [x, z] = d.c, back = regionAtCell(d.ax === 'x' ? x - 1 : x, d.ax === 'x' ? z : z - 1);
  const y = back.ramp ? 0 : back.y;
  d.region = { id: d.id, name: '', r: [x, z, 1, 1], y, h: 2.3, floor: 'marble', wall: 'plaster', tint: [0.95, 0.88, 0.80], amb: [0.080, 0.070, 0.068], door: d };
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
  console: [2.6, 0.95, 1.05], speaker: [0.75, 0.6, 1.75], sofa: [2.2, 0.9, 0.85], amps: [0.75, 0.6, 1.6], mic: [0.4, 0.4, 0],
  wardrobe: [0.95, 0.66, 2.15], shoes: [2.2, 0.45, 2.1], island: [2.0, 0.95, 0.95], mirror: [1.3, 0.3, 2.1], rail: [1.8, 0.5, 1.6], sealed: [0.95, 0.7, 0.74],
  trophies: [1.7, 0.5, 2.1], plinth: [0.6, 0.6, 1.2], pouf: [1.6, 0.6, 0.48], bed: [2.8, 2.3, 0.85], nightstand: [0.6, 0.5, 0.6], vanity: [1.6, 0.52, 0.85],
  plant: [0.6, 0.6, 1.9], lift: [2.0, 1.7, 2.9], fireplace: [2.6, 0.6, 1.6], coffee: [1.3, 0.8, 0.42], piano: [1.6, 1.9, 1.05], bar: [2.6, 0.7, 1.12], shelfwall: [2.2, 0.42, 2.2],
  statue: [2.4, 2.4, 5.2], planter: [1.9, 0.7, 1.0], column: [0.8, 0.8, 6.5], chandelier: [0, 0, 0],
  treadmill: [0.85, 1.8, 1.3], weights: [1.9, 0.5, 1.1], benchpress: [1.4, 1.5, 1.05], safe: [1.3, 0.62, 1.7], bullion: [1.2, 0.7, 0.8],
  counter: [2.0, 0.65, 0.93], fridge: [1.3, 0.75, 2.1], kisland: [2.3, 1.0, 0.95], dtable: [4.4, 1.3, 0.8], sideboard: [1.9, 0.5, 0.95],
  screen: [5.4, 0.2, 0], seats: [4.4, 0.9, 1.05], popcorn: [0.8, 0.6, 1.7], sidetable: [1.3, 0.5, 0.8], hottub: [2.4, 2.4, 0.85], massage: [0.85, 1.95, 0.82], basins: [1.6, 0.5, 0.9], divider: [2.0, 0.12, 0],
  generator: [2.3, 1.1, 1.35], buggy: [1.5, 2.6, 1.75], car: [2.0, 4.4, 1.3], hoist: [0.9, 0.5, 1.3], bench: [1.8, 0.62, 0.88], tyres: [0.9, 0.9, 1.0],
  bottles: [3.2, 0.62, 2.1], barrel: [0.7, 0.7, 0.95], desk: [2.2, 1.0, 1.15], stack: [1.0, 0.8, 2.9], pipes: [0, 0, 0]
};
function addProp(type, x, z, rot, o) {
  const [w, d, h] = SIZE[type], odd = rot % 2, p = Object.assign({ type, x, z, rot, w, d, h, y: floorAt(x, z) }, o);
  p.hx = (odd ? d : w) / 2; p.hz = (odd ? w : d) / 2;
  p.region = regionAt(x, z);
  p.solid = p.solid !== false && h > 0;
  p.cover = h > 1.35 ? 2 : h >= 0.7 ? 1 : 0;          // 2 blocks sight, 1 blocks it only if you crouch
  if (type === 'divider') { p.cover = 2; p.solid = false; }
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
W('console', 'studio', 'n', 5.2, { id: 'console' }); W('speaker', 'studio', 'n', 3.3); W('speaker', 'studio', 'n', 7.1); W('sofa', 'studio', 'w', 5.4); W('amps', 'studio', 'e', 2.0); P('mic', 7.6, 5.0); W('wardrobe', 'studio', 's', 8.8, HIDE); W('amps', 'studio', 'n', 9.0);

W('wardrobe', 'closet', 'n', 11.7, HIDE); W('shoes', 'closet', 'n', 13.6); W('shoes', 'closet', 'n', 15.7); P('island', 14.4, 4.0, 0, { id: 'closetIsland' }); W('rail', 'closet', 's', 12.4); W('sealed', 'closet', 'e', 6.2, { id: 'crate0' }); W('mirror', 'closet', 's', 14.8);

W('trophies', 'awards', 'n', 21.6); W('trophies', 'awards', 'n', 24.0); W('trophies', 'awards', 'n', 26.4); W('trophies', 'awards', 'n', 28.8); P('plinth', 22.6, 4.0, 0, { id: 'plinthA' }); P('plinth', 28.6, 4.0, 0, { id: 'plinthB' }); W('pouf', 'awards', 's', 22.6); W('wardrobe', 'awards', 's', 30.4, HIDE); P('plinth', 25.4, 4.6);

W('bed', 'bedroom', 'n', 37.6, { hide: 'bed' }); W('nightstand', 'bedroom', 'n', 35.8, { id: 'nightstand' }); W('nightstand', 'bedroom', 'n', 39.4); W('wardrobe', 'bedroom', 'n', 41.9, HIDE); W('mirror', 'bedroom', 'w', 4.4); W('sofa', 'bedroom', 's', 35.4); W('vanity', 'bedroom', 'e', 8.4, { id: 'vanity' }); W('plant', 'bedroom', 'w', 7.4);
W('lift', 'lift', 'n', 46.5, { id: 'liftCage' }); W('plant', 'lift', 'e', 8.4); W('wardrobe', 'lift', 's', 45.0, HIDE);

W('fireplace', 'lounge', 'w', 13.5, { id: 'fireplace' }); P('sofa', 7.0, 13.5, 3); P('sofa', 5.2, 11.4, 0); P('coffee', 5.2, 13.5, 1, { id: 'coffee' }); P('piano', 11.0, 11.6, 0, { id: 'piano' }); W('bar', 'lounge', 's', 8.8, { id: 'bar' }); W('shelfwall', 'lounge', 'n', 9.0); W('wardrobe', 'lounge', 's', 11.9, HIDE); W('plant', 'lounge', 'w', 9.6); W('plant', 'lounge', 'n', 13.4);

P('statue', 22, 13.4, 0, { id: 'statue' }); for (const [x, z] of [[18.4, 11.4], [25.6, 11.4], [18.4, 15.6], [25.6, 15.6]]) P('planter', x, z); P('column', 16.3, 13.6); P('column', 27.7, 12.6); P('chandelier', 18.6, 13.4); P('chandelier', 25.4, 13.4); W('pouf', 'atrium', 's', 20.0); W('pouf', 'atrium', 'n', 21.6);

W('treadmill', 'gym', 'n', 31.6); W('treadmill', 'gym', 'n', 33.2); W('treadmill', 'gym', 'n', 34.8); W('weights', 'gym', 's', 32.0, { id: 'weights' }); P('benchpress', 38.2, 16.8, 0, { id: 'press' }); W('mirror', 'gym', 'n', 37.4); W('wardrobe', 'gym', 's', 41.4, HIDE); W('weights', 'gym', 's', 38.6);
W('safe', 'vault', 'e', 16.5, { id: 'safe' }); W('bullion', 'vault', 'n', 46.4); W('bullion', 'vault', 's', 46.8); W('wardrobe', 'vault', 'n', 48.2, HIDE);

W('counter', 'kitchen', 'w', 21.0, { id: 'counter' }); W('counter', 'kitchen', 'w', 22.6, { hob: 1 }); W('counter', 'kitchen', 'w', 24.2); W('fridge', 'kitchen', 'n', 7.8); P('kisland', 6.2, 23.4, 1, { id: 'kisland' }); W('sealed', 'kitchen', 's', 7.6, { id: 'crate1' }); W('wardrobe', 'kitchen', 'e', 25.6, HIDE);
P('dtable', 14.2, 23.6, 0, { id: 'dtable' }); W('sideboard', 'dining', 's', 14.6, { id: 'sideboard' }); W('wardrobe', 'dining', 's', 10.8, HIDE); W('plant', 'dining', 'n', 10.6); P('chandelier', 14.2, 23.6, 0, { low: 1 }); W('mirror', 'dining', 'n', 13.4);

W('screen', 'cinema', 's', 26.4, { id: 'screen' }); P('seats', 26.4, 22.4); P('seats', 26.4, 24.0); W('popcorn', 'cinema', 'w', 21.4); W('sidetable', 'cinema', 'e', 25.4, { id: 'sidetable' }); W('wardrobe', 'cinema', 'n', 31.8, HIDE); W('plant', 'cinema', 'w', 26.4);
P('hottub', 39.4, 23.4); W('massage', 'spa', 's', 35.2, { id: 'massage' }); W('basins', 'spa', 'e', 25.6, { id: 'basins' }); P('divider', 36.4, 24.8, 1); W('wardrobe', 'spa', 'n', 41.4, HIDE);

P('bottles', 7.4, 35.4, 0); P('bottles', 5.6, 37.4, 0); W('barrel', 'cellar', 'e', 38.3); W('barrel', 'cellar', 'w', 33.6); W('wardrobe', 'cellar', 'n', 9.4, HIDE); W('sidetable', 'cellar', 's', 9.6, { id: 'cellarTable' });
P('pipes', 15.0, 36.0, 0, { solid: false }); W('barrel', 'tunnel', 'n', 17.6);
P('buggy', 24.0, 37.0, 0, { id: 'buggy' }); W('hoist', 'garage', 's', 27.0, { id: 'hoist' }); P('car', 29.8, 33.2, 0); P('car', 32.2, 37.2, 0, { alt: 1 }); W('bench', 'garage', 'n', 22.4, { id: 'garageBench' }); W('tyres', 'garage', 'w', 38.8); W('sealed', 'garage', 'w', 32.0, { id: 'crate2' }); W('wardrobe', 'garage', 'n', 25.6, HIDE);
W('generator', 'service', 's', 37.6, { id: 'generator' }); W('wardrobe', 'service', 'e', 33.6, HIDE);
P('desk', 45.5, 33.0, 2, { id: 'desk' }); W('stack', 'roof', 'n', 43.0); W('stack', 'roof', 'n', 48.0);

/* Record players. Put on somebody else's song and he has to come and turn it off. */
const LAMPS = [
  ['studio', 'w', 2.6], ['closet', 'w', 5.8], ['awards', 'e', 2.4], ['bedroom', 'e', 3.6], ['lounge', 'e', 13.6], ['atrium', 'n', 19.6], ['atrium', 's', 27.0],
  ['gym', 'w', 18.4], ['kitchen', 'e', 20.2], ['dining', 'e', 21.4], ['cinema', 'w', 22.6], ['spa', 'e', 22.4], ['garage', 'e', 32.0], ['cellar', 'w', 36.0]
].map(([room, side, a], i) => {
  const R = roomById[room], [rx, rz, rw, rh] = R.r, d = 0.24, L = { i, room, side };
  L.x = side === 'w' ? rx * C + d : side === 'e' ? (rx + rw) * C - d : a * C;
  L.z = side === 'n' ? rz * C + d : side === 's' ? (rz + rh) * C - d : a * C;
  L.nx = side === 'w' ? 1 : side === 'e' ? -1 : 0; L.nz = side === 'n' ? 1 : side === 's' ? -1 : 0;
  L.y = R.y + 1.12; return L;
});

/* Windows: x or z along the wall. The dusk is baked in from each. */
const WINDOWS = [
  ['lounge', 'w', 10.9], ['lounge', 'w', 16.4], ['kitchen', 'w', 19.8], ['kitchen', 's', 6.0], ['closet', 'n', 17.8], ['awards', 'n', 30.6], ['bedroom', 'n', 34.4], ['bedroom', 'n', 40.7],
  ['dining', 's', 12.8], ['dining', 's', 16.6], ['spa', 'e', 24.0], ['studio', 'w', 3.9], ['lift', 'e', 5.4]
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
