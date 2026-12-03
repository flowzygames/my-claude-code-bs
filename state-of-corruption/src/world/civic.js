// Exteriors for the civic buildings and roadside businesses (points of interest with `civic` or `shopKind` in map.js):
// a church with a steeple and stained glass, a brick fire station with its engine bays, a multi-storey car park, gas
// stations with a canopy over the pumps, and a used-car lot with a glass showroom. Built with the city's own toolkit
// (ctx from city.js); what is inside lives in bldgint.js and the shop generator.
import { G } from '../g.js';

export function buildCivic(C, p, r) {
  const fn = { church, firehouse, parking, gas, carlot }[p.style]; if (!fn) return null;
  const R = p.rect, b = C.B((R.x0 + R.x1) / 2, (R.z0 + R.z1) / 2), CURB = C.M.CURB, dx = p.dir.x, dz = p.dir.z;
  const g = { ax: p.door.x, az: p.door.z, tx: dz, tz: -dx, dx, dz, len: 0 }; // t along the front, u out to the street (inside is u < 0)
  const out = fn(C, p, r, b, g, CURB);
  C.world.doors.push(p);
  return out;
}
const lin = (C, hex, m = 1.2) => C.lin(hex, m);
const solidBox = (C, b, mat, x0, y0, z0, x1, y1, z1, col, collide = true, tile = 3) => { b.box(mat, Math.min(x0, x1), y0, Math.min(z0, z1), Math.max(x0, x1), y1, Math.max(z0, z1), { col, tileW: tile, tileH: tile }); if (collide) G.col.addBox(Math.min(x0, x1), Math.min(z0, z1), Math.max(x0, x1), Math.max(z0, z1), 0, y1); };
const P = (C, g, t, u) => [C.PX(g, t, u), C.PZ(g, t, u)];
// an oriented box between (t0,u0) and (t1,u1) in the door frame
function obx(C, b, mat, g, t0, t1, u0, u1, y0, y1, col, collide = false) { C.obox(b, mat, g, t0, t1, u0, u1, y0, y1, col, false, 3); if (collide) { const [ax, az] = P(C, g, t0, u0), [bx, bz] = P(C, g, t1, u1); G.col.addBox(Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz), 0, y1); } }

function church(C, p, r, b, g, CURB) {
  const R = p.rect, w = p.w, d = p.d, h = 10, stone = lin(C, p.color, 1.35), dark = lin(C, 0x3a2a1a, 1.1);
  solidBox(C, b, 'concrete', R.x0, CURB, R.z0, R.x1, CURB + h, R.z1, stone); C.world.buildingRects.push({ x0: R.x0, z0: R.z0, x1: R.x1, z1: R.z1, h: h + 6, block: p.block });
  // the gable roof along the nave, the steeple over the door
  const along = Math.abs(g.dz) > 0.5 ? 'z' : 'x'; b.gable('shingle', R.x0 - 0.4, R.z0 - 0.4, R.x1 + 0.4, R.z1 + 0.4, CURB + h, 5.5, along, lin(C, 0x5a3a30, 1.4), 'concrete', stone);
  obx(C, b, 'concrete', g, -2.4, 2.4, -4.8, 0.2, CURB, CURB + 22, stone, true); obx(C, b, 'flat', g, -2.5, 2.5, -4.9, 0.3, CURB + 22, CURB + 22.4, dark);
  { const [cx, cz] = P(C, g, 0, -2.3); b.hip('shingle', cx - 2.5, cz - 2.5, cx + 2.5, cz + 2.5, CURB + 22.4, 6.5, lin(C, 0x2a3a3a, 1.4), 0.1); b.beam('shiny', cx, CURB + 28.6, cz, cx, CURB + 31.2, cz, 0.12, [1.2, 1.0, 0.5]); b.beam('shiny', cx - 0.7 * g.tx, CURB + 30.3, cz - 0.7 * g.tz, cx + 0.7 * g.tx, CURB + 30.3, cz + 0.7 * g.tz, 0.1, [1.2, 1.0, 0.5]); }
  // belfry openings, the clock, the rose window and doors, tall stained-glass windows down both sides
  for (const s of [-1.2, 1.2]) C.oquad(b, 'flat', g, s - 0.55, s + 0.55, 0.32, CURB + 17, CURB + 20.5, lin(C, 0x101010, 1));
  C.oquad(b, 'nightglow', g, -0.9, 0.9, 0.33, CURB + 14, CURB + 15.8, [1.6, 1.5, 1.2]);
  C.oquad(b, 'neon', g, -1.4, 1.4, 0.33, CURB + 8.6, CURB + 11.4, [1.2, 0.5, 0.9]); C.oquad(b, 'neon', g, -0.8, 0.8, 0.34, CURB + 9.2, CURB + 10.8, [0.4, 0.7, 1.4]);
  C.doorway(p, 2.4, 3.1); obx(C, b, 'concrete', g, -3.4, 3.4, 0.2, 1.6, CURB - 0.05, CURB + 0.18, lin(C, 0xb8b4a8, 1.2));
  for (const side of [-1, 1]) for (let u = -8; u > -d + 2; u -= 4.2) { const t = side * (w / 2); const gs = { ax: C.PX(g, t, u), az: C.PZ(g, t, u), tx: -g.dx, tz: -g.dz, dx: side * g.tx, dz: side * g.tz, len: 0 }; C.oquad(b, 'neon', gs, -0.8, 0.8, 0.05, CURB + 2.6, CURB + 7.2, r.pick([[1.4, 0.3, 0.5], [0.3, 0.6, 1.5], [1.3, 1.0, 0.3], [0.4, 1.1, 0.5]])); C.obox(b, 'flat', gs, -0.95, 0.95, 0, 0.06, CURB + 2.45, CURB + 2.6, stone); }
  G.props.addGlow(C.PX(g, 0, 2.5), CURB + 4, C.PZ(g, 0, 2.5), 0xffd8a0, 7);
  C.signQuad(b, p.name, C.PX(g, 0, 0.35), C.PZ(g, 0, 0.35), CURB + 12.2, g.dx, g.dz, 7, 0.02);
  for (const s of [-1, 1]) { const [x, z] = P(C, g, s * 6.5, 2.2); G.props.add(r.chance(0.5) ? 'cypress' : 'bush', x, z, 0, 1); }
}

function firehouse(C, p, r, b, g, CURB) {
  const R = p.rect, red = lin(C, 0x9a1a14, 1.3);
  C.building({ x0: R.x0, z0: R.z0, x1: R.x1, z1: R.z1, h: p.h, style: 'brick', tint: p.color, r, roof: true, block: p.block, dress: false, door: false });
  // two engine bays with red roll-up doors, the crew door between them, the station number in lights
  for (const s of [-1, 1]) { const t = s * 6.2; obx(C, b, 'concrete', g, t - 3.0, t + 3.0, 0, 0.25, CURB, CURB + 5.2, lin(C, 0xd8d4c8, 1.3)); C.oquad(b, 'metal', g, t - 2.7, t + 2.7, 0.26, CURB, CURB + 4.8, red, [0, 0, 2, 4]); for (let y = 0.6; y < 4.8; y += 0.6) C.oquad(b, 'flat', g, t - 2.7, t + 2.7, 0.27, CURB + y, CURB + y + 0.05, lin(C, 0x5a0a0a, 1)); C.oquad(b, 'nightglow', g, t - 2.4, t + 2.4, 0.27, CURB + 3.9, CURB + 4.4, [1.4, 1.5, 1.6]); }
  C.doorway(p, 1.4, 2.4);
  C.signQuad(b, p.name, C.PX(g, 0, 0.4), C.PZ(g, 0, 0.4), CURB + 5.8, g.dx, g.dz, 9, 0.02);
  for (const s of [-1, 1]) { const [x, z] = P(C, g, s * 1.3, 0.5); b.box('neon', x - 0.12, CURB + 3.0, z - 0.12, x + 0.12, CURB + 3.3, z + 0.12, { col: s < 0 ? [3, 0.3, 0.3] : [3, 0.3, 0.3] }); }
  // the apron in front of the bays and a flagpole
  for (const s of [-1, 1]) { const [x0, z0] = P(C, g, s * 6.2 - 2.8, 0), [x1, z1] = P(C, g, s * 6.2 + 2.8, 4); b.flat('concreteOv', Math.min(x0, x1), Math.min(z0, z1), Math.max(x0, x1), Math.max(z0, z1), CURB + 0.02, 3, lin(C, 0xc8c4b8, 1.2)); }
  const [fx, fz] = P(C, g, p.w / 2 - 0.8, 1.5); b.beam('flat', fx, CURB, fz, fx, CURB + 9, fz, 0.1, lin(C, 0xd0d0d0)); const fc = lin(C, 0x8a1414, 1.3); b.quad('flat2', fx, CURB + 7.4, fz, fx + g.tx * 2, CURB + 7.4, fz + g.tz * 2, fx + g.tx * 2, CURB + 8.8, fz + g.tz * 2, fx, CURB + 8.8, fz, g.dx, 0, g.dz, 0, 0, 1, 1, fc[0], fc[1], fc[2]);
}

function parking(C, p, r, b, g, CURB) {
  const R = p.rect, conc = lin(C, 0xb8b8b0, 1.35), dark = lin(C, 0x16181c, 1);
  // four open decks on columns, parapets, the dark inside, a ramp mouth with a barrier, the big P
  const decks = 4, dh = 3.3;
  b.box('flat', R.x0 + 0.5, CURB, R.z0 + 0.5, R.x1 - 0.5, CURB + decks * dh, R.z1 - 0.5, { col: dark, noTop: true }); G.col.addBox(R.x0, R.z0, R.x1, R.z1, 0, CURB + decks * dh + 1);
  C.world.buildingRects.push({ x0: R.x0, z0: R.z0, x1: R.x1, z1: R.z1, h: decks * dh + 1, block: p.block });
  for (let k = 1; k <= decks; k++) { const y = CURB + k * dh; b.box('concrete', R.x0, y - 0.35, R.z0, R.x1, y + 0.05, R.z1, { col: conc, tileW: 3, tileH: 3, bottom: true }); b.box('concrete', R.x0, y + 0.05, R.z0, R.x1, y + 1.05, R.z0 + 0.25, { col: conc, tileW: 3, tileH: 3 }); b.box('concrete', R.x0, y + 0.05, R.z1 - 0.25, R.x1, y + 1.05, R.z1, { col: conc, tileW: 3, tileH: 3 }); b.box('concrete', R.x0, y + 0.05, R.z0, R.x0 + 0.25, y + 1.05, R.z1, { col: conc, tileW: 3, tileH: 3 }); b.box('concrete', R.x1 - 0.25, y + 0.05, R.z0, R.x1, y + 1.05, R.z1, { col: conc, tileW: 3, tileH: 3 }); }
  b.box('concrete', R.x0, CURB, R.z0, R.x1, CURB + 1.0, R.z1, { col: conc, tileW: 3, tileH: 3, noTop: true });
  for (let x = R.x0 + 0.3; x <= R.x1; x += 8) for (let z = R.z0 + 0.3; z <= R.z1; z += 8) b.box('concrete', x - 0.3, CURB, z - 0.3, x + 0.3, CURB + decks * dh, z + 0.3, { col: conc, tileW: 3, tileH: 3, noTop: true });
  for (let k = 0; k < decks; k++) for (let x = R.x0 + 4; x < R.x1 - 2; x += 8) G.props.addGlow(x, CURB + k * dh + 2.8, (R.z0 + R.z1) / 2, 0xe8f0ff, 5);
  obx(C, b, 'flat', g, -3.6, 3.6, 0, 0.3, CURB, CURB + 3.0, dark); obx(C, b, 'concrete', g, -4, 4, 0, 0.35, CURB + 3.0, CURB + 3.4, conc);
  { const [x, z] = P(C, g, -4.4, 1.0); b.box('flat', x - 0.6, CURB, z - 0.6, x + 0.6, CURB + 2.4, z + 0.6, { col: lin(C, 0xe8e8e0, 1.2) }); b.box('nightglow', x - 0.62, CURB + 1.2, z - 0.62, x + 0.62, CURB + 1.8, z + 0.62, { col: [1.4, 1.5, 1.6], noTop: true }); G.col.addBox(x - 0.6, z - 0.6, x + 0.6, z + 0.6, 0, 2.4); }
  { const [x0, z0] = P(C, g, -3.2, 1.2), [x1, z1] = P(C, g, 0, 1.2); b.beam('flat', x0, CURB + 1.0, z0, x1, CURB + 1.0, z1, 0.08, lin(C, 0xd8b020, 1.3)); }
  C.signQuad(b, p.name, C.PX(g, 0, 0.4), C.PZ(g, 0, 0.4), CURB + 3.6, g.dx, g.dz, 6, 0.02);
  { const [x, z] = P(C, g, 6, 0.5); b.box('flat', x - 0.1, CURB + 5, z - 0.1, x + 0.1, CURB + 12, z + 0.1, { col: dark }); b.box('nightglow', x - 0.08 + g.dx * 0.12, CURB + 9.2, z - 0.08 + g.dz * 0.12, x + 0.08 + g.dx * 0.12 + Math.abs(g.tx) * 1.4, CURB + 11.6, z + 0.08 + g.dz * 0.12 + Math.abs(g.tz) * 1.4, { col: [0.4, 0.9, 3], noTop: true }); G.props.addGlow(x, CURB + 10.4, z, 0x5aa0ff, 8); }
}

function gas(C, p, r, b, g, CURB) {
  const R = p.rect, d = p.d, w = p.w, brand = lin(C, p.color, 1.3), white = lin(C, 0xf0f0ec, 1.25), dark = lin(C, 0x16181c, 1);
  // the shop at the back of the lot, the forecourt in front of it
  const sd = 10, su0 = -d, su1 = -d + sd; // the shop's depth band (u)
  const sx0 = Math.min(C.PX(g, -w / 2 + 2, su0), C.PX(g, w / 2 - 2, su1)), sx1 = Math.max(C.PX(g, -w / 2 + 2, su0), C.PX(g, w / 2 - 2, su1)), sz0 = Math.min(C.PZ(g, -w / 2 + 2, su0), C.PZ(g, w / 2 - 2, su1)), sz1 = Math.max(C.PZ(g, -w / 2 + 2, su0), C.PZ(g, w / 2 - 2, su1));
  C.building({ x0: sx0, z0: sz0, x1: sx1, z1: sz1, h: 4.6, style: 'pastel', tint: 0xf0f0ec, r, roof: true, block: p.block, dress: false, door: false, shop: sideOf(g), edge: sideOf(g), single: true, shopKind: 'store', shopName: p.name, sign: false, awning: false });
  obx(C, b, 'flat', g, -w / 2 + 2, w / 2 - 2, su1, su1 + 0.5, CURB + 4.3, CURB + 4.9, brand);
  C.signQuad(b, p.name, C.PX(g, 0, su1 + 0.52), C.PZ(g, 0, su1 + 0.52), CURB + 4.32, g.dx, g.dz, 6, 0.02);
  const [dx0, dz0] = P(C, g, 0, su1 + 0.05); C.registerShop({ id: 'poi_' + p.id, poi: p.id, x: +dx0.toFixed(2), z: +dz0.toFixed(2), dirX: g.dx, dirZ: g.dz, w: 1.9, kind: p.shopKind, name: p.name, district: p.block.district.id, buildingRect: { x0: sx0, z0: sz0, x1: sx1, z1: sz1 }, alley: null, y: CURB }, p.block);
  // the canopy over two pump islands
  const cu0 = su1 + 3.5, cu1 = -1.5, ct = 9;
  obx(C, b, 'flat', g, -ct, ct, cu0, cu1, CURB + 4.8, CURB + 5.4, white); obx(C, b, 'nightglow', g, -ct + 0.3, ct - 0.3, cu0 + 0.3, cu1 - 0.3, CURB + 4.76, CURB + 4.8, [1.6, 1.6, 1.7]); obx(C, b, 'flat', g, -ct, ct, cu1 - 0.02, cu1, CURB + 4.9, CURB + 5.35, brand); obx(C, b, 'flat', g, -ct, ct, cu0, cu0 + 0.02, CURB + 4.9, CURB + 5.35, brand);
  for (const t of [-ct + 1.5, ct - 1.5]) for (const u of [cu0 + 1.5, cu1 - 1.5]) obx(C, b, 'flat', g, t - 0.2, t + 0.2, u - 0.2, u + 0.2, CURB, CURB + 4.8, white, true);
  for (const t of [-4, 4]) { obx(C, b, 'concrete', g, t - 0.7, t + 0.7, (cu0 + cu1) / 2 - 2.6, (cu0 + cu1) / 2 + 2.6, CURB, CURB + 0.2, lin(C, 0xd8d8d0, 1.2), true); for (const u of [(cu0 + cu1) / 2 - 1.3, (cu0 + cu1) / 2 + 1.3]) { obx(C, b, 'flat', g, t - 0.35, t + 0.35, u - 0.25, u + 0.25, CURB + 0.2, CURB + 1.75, brand, true); obx(C, b, 'flat', g, t - 0.3, t + 0.3, u - 0.26, u + 0.26, CURB + 1.2, CURB + 1.55, dark); obx(C, b, 'nightglow', g, t - 0.22, t + 0.22, u - 0.27, u + 0.27, CURB + 1.3, CURB + 1.45, [0.5, 1.4, 0.6]); } }
  for (let k = 0; k < 4; k++) { const [x, z] = P(C, g, -6 + k * 4, (cu0 + cu1) / 2 + r.range(-2, 2)); C.decal(x, z, 2, 2, r.range(0, 6), C.DECAL ? C.DECAL.oil : 0, CURB + 0.02); }
  G.props.addGlow(C.PX(g, 0, (cu0 + cu1) / 2), CURB + 4.2, C.PZ(g, 0, (cu0 + cu1) / 2), 0xf0f4ff, 14);
  // the price pylon on the corner
  const [px, pz] = P(C, g, w / 2 - 1.2, -0.8); b.box('flat', px - 0.25, CURB, pz - 0.25, px + 0.25, CURB + 5.5, pz + 0.25, { col: dark }); b.box('flat', px - 0.9, CURB + 5.5, pz - 0.9, px + 0.9, CURB + 8.4, pz + 0.9, { col: brand }); for (let k = 0; k < 3; k++) b.box('nightglow', px - 0.92, CURB + 5.8 + k * 0.7, pz - 0.92, px + 0.92, CURB + 6.3 + k * 0.7, pz + 0.92, { col: [1.8, 1.4, 0.3], noTop: true }); G.col.addBox(px - 0.25, pz - 0.25, px + 0.25, pz + 0.25, 0, 5.5);
  b.flat('concreteOv', R.x0, R.z0, R.x1, R.z1, CURB + 0.012, 4, lin(C, 0xc8c8c0, 1.2));
  C.world.buildingRects.push({ x0: sx0, z0: sz0, x1: sx1, z1: sz1, h: 5, block: p.block });
}
function sideOf(g) { return g.dz > 0.5 ? 's' : g.dz < -0.5 ? 'n' : g.dx > 0.5 ? 'e' : 'w'; }

function carlot(C, p, r, b, g, CURB) {
  const R = p.rect, d = p.d, w = p.w;
  // a glass showroom at the back, a lot of cars with prices on the windscreens out front, bunting
  const sd = 15, su0 = -d, su1 = -d + sd;
  const sx0 = Math.min(C.PX(g, -w / 2, su0), C.PX(g, w / 2, su1)), sx1 = Math.max(C.PX(g, -w / 2, su0), C.PX(g, w / 2, su1)), sz0 = Math.min(C.PZ(g, -w / 2, su0), C.PZ(g, w / 2, su1)), sz1 = Math.max(C.PZ(g, -w / 2, su0), C.PZ(g, w / 2, su1));
  C.building({ x0: sx0, z0: sz0, x1: sx1, z1: sz1, h: 7, style: 'glass', tint: 0x8fb2d4, r, roof: true, block: p.block, dress: false, door: false, shop: sideOf(g), edge: sideOf(g), single: true, shopKind: 'lobby', shopName: p.name, sign: false, awning: false });
  C.signQuad(b, p.name, C.PX(g, 0, su1 + 0.6), C.PZ(g, 0, su1 + 0.6), CURB + 5.0, g.dx, g.dz, 10, 0.02);
  const [dx0, dz0] = P(C, g, 0, su1 + 0.4); C.registerShop({ id: 'poi_' + p.id, poi: p.id, x: +dx0.toFixed(2), z: +dz0.toFixed(2), dirX: g.dx, dirZ: g.dz, w: 2.8, kind: p.shopKind, name: p.name, district: p.block.district.id, buildingRect: { x0: sx0, z0: sz0, x1: sx1, z1: sz1 }, alley: null, y: CURB }, p.block);
  b.flat('asphaltOv', R.x0, R.z0, R.x1, R.z1, CURB + 0.012, 8, lin(C, 0x9a9a98, 1.1));
  for (let row = 0; row < 2; row++) for (let k = 0; k < 6; k++) { const t = -w / 2 + 3 + k * ((w - 6) / 5), u = su1 + 3.5 + row * 6; const [x, z] = P(C, g, t, u); C.world.parked.push({ x, z, yaw: Math.atan2(g.dx, g.dz), tier: 'NARROWS', fixed: false }); }
  const rope = (t0, t1, u) => { const [x0, z0] = P(C, g, t0, u), [x1, z1] = P(C, g, t1, u); b.beam('flat', x0, CURB + 3.2, z0, x1, CURB + 3.2, z1, 0.02, lin(C, 0xd8d8d0)); const n = Math.round(Math.hypot(x1 - x0, z1 - z0) / 0.6); for (let k = 0; k < n; k++) { const f = (k + 0.5) / n, x = x0 + (x1 - x0) * f, z = z0 + (z1 - z0) * f, c = lin(C, r.pick([0xd82a2a, 0xf0c828, 0x2a6ab8, 0xf0f0f0]), 1.3); b.tri('flat2', x - g.tx * 0.2, CURB + 3.2, z - g.tz * 0.2, x + g.tx * 0.2, CURB + 3.2, z + g.tz * 0.2, x, CURB + 2.8, z, g.dx, 0, g.dz, c[0], c[1], c[2]); } };
  for (const t of [-w / 2 + 0.5, 0, w / 2 - 0.5]) { const [x, z] = P(C, g, t, -0.6); b.beam('flat', x, CURB, z, x, CURB + 3.4, z, 0.08, lin(C, 0xd0d0d0)); }
  rope(-w / 2 + 0.5, 0, -0.6); rope(0, w / 2 - 0.5, -0.6);
  for (let k = 0; k < 3; k++) G.props.addGlow(C.PX(g, -w / 2 + 6 + k * 12, -6), CURB + 4, C.PZ(g, -w / 2 + 6 + k * 12, -6), 0xfff0d8, 10);
}
