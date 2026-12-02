// Hand-authored landmarks and the edges of the map: coast, bridge, airport island, port, hills.
import * as THREE from 'three';
import { G } from '../g.js';
import { RNG, TAU, clamp } from '../util.js';
import { Builder, WHITE } from './geo.js';
import * as M from './map.js';
import { FX } from './facade.js';

const { CURB, SIDEWALK, POI } = M;
let C, B, lin, world;
const S = SIDEWALK;

export const platforms = M.platforms;

function ring(b, y = CURB) { return { x0: b.x0 + S, z0: b.z0 + S, x1: b.x1 - S, z1: b.z1 - S, y }; }
function wallBox(bd, x0, z0, x1, z1, h, col, mat = 'concrete', noCam = false) {
  bd.box(mat, x0, CURB, z0, x1, CURB + h, z1, { col, tileW: 4, tileH: 4 });
  G.col.addBox(x0, z0, x1, z1, 0, CURB + h, noCam ? { noCam: true } : null);
}
function lightMast(x, z, h = 22, hex = 0xfff0d0) {
  const bd = B(x, z);
  bd.beam('flat', x, CURB, z, x, CURB + h, z, 0.45, lin(0x5a5e64));
  bd.box('flat', x - 1.6, CURB + h, z - 0.4, x + 1.6, CURB + h + 0.6, z + 0.4, { col: lin(0x3a3e44) });
  G.props.addGlow(x, CURB + h + 0.2, z, hex, 16, true);
  G.col.addBox(x - 0.3, z - 0.3, x + 0.3, z + 0.3, 0, h);
}

// ---------------------------------------------------------------- Meridian Tower
function meridian() {
  const b = POI.meridian.block, r = new RNG(888);
  C.blockSlab(b, 'concrete', lin(0xc8c4bc, 1.3), 4);
  const cx = (b.x0 + b.x1) / 2, bd = B(cx, (b.z0 + b.z1) / 2);
  const zS = b.z1 - 14, zN = b.z0 + 10;
  const tint = 0x2c3848, gold = [2.6, 2.0, 1.0];
  let R = { x0: cx - 27, z0: zN, x1: cx + 27, z1: zS };
  C.building({ ...R, h: 15, style: 'glass', tint: 0x3a4658, r, block: b, roof: false });
  C.signQuad(bd, 'MERIDIAN', cx, zS, CURB + 9.5, 0, 1, 20, 0.25);
  const tiers = [[4, 150], [9, 214], [14, 258]];
  let y = CURB + 15;
  for (const [ins, top] of tiers) {
    const T = { x0: R.x0 + ins, z0: R.z0 + ins, x1: R.x1 - ins, z1: R.z1 - ins };
    C.building({ ...T, y0: y, h: top - y, style: 'glass', tint, r, rect: false, roof: false });
    bd.flat('roof', T.x0, T.z0, T.x1, T.z1, top, 8, lin(0x55585e));
    // glowing corner fins
    for (const [fx, fz] of [[T.x0, T.z0], [T.x1, T.z0], [T.x1, T.z1], [T.x0, T.z1]]) bd.box('nightglow', fx - 0.35, y, fz - 0.35, fx + 0.35, top + 3, fz + 0.35, { col: gold });
    bd.box('nightglow', T.x0 - 0.15, top - 1.2, T.z0 - 0.15, T.x1 + 0.15, top - 0.5, T.z1 + 0.15, { noTop: true, col: gold });
    y = top;
  }
  C.signQuad(bd, 'MERIDIAN', cx, R.z1 - 4, 132, 0, 1, 30, 0.3);
  C.signQuad(bd, 'MERIDIAN', cx, R.z0 + 4, 132, 0, -1, 30, 0.3);
  // spire
  bd.cyl('shiny', cx, (zN + zS) / 2, 3.2, 0.4, y, y + 46, 8, [0.5, 0.52, 0.56]);
  world.beacons.push({ x: cx, y: y + 47, z: (zN + zS) / 2, big: true });
  G.props.addGlow(cx, y + 20, (zN + zS) / 2, 0xffd89a, 40);
  // plaza: fountain, planters, flagpoles
  const fz = b.z1 - 8;
  for (const sx of [-1, 1]) {
    const px = cx + sx * 26;
    bd.cyl('concrete', px, fz, 3.4, 3.4, CURB, CURB + 0.6, 12, lin(0xb0aca4)); bd.cyl('pool', px, fz, 3.0, 3.0, CURB + 0.5, CURB + 0.52, 12, WHITE);
    G.col.addBox(px - 3, fz - 3, px + 3, fz + 3, 0, CURB + 0.7, { noCam: true });
    world.emitters.push({ type: 'fountain', x: px, y: CURB + 0.6, z: fz });
    bd.beam('flat', cx + sx * 8, CURB, fz + 2, cx + sx * 8, CURB + 11, fz + 2, 0.16, lin(0xc8c8c8));
  }
  for (const sx of [-34, -18, 18, 34]) { G.props.add('tree2', cx + sx, b.z0 + 6, 0, 1.1); }
  C.doorway(POI.meridian, 4, 3.2);
  world.doors.push(POI.meridian);
}

// ---------------------------------------------------------------- City Hall
function cityhall() {
  const b = POI.cityhall.block, r = new RNG(889);
  C.blockSlab(b, 'grass', WHITE, 5);
  const cx = (b.x0 + b.x1) / 2, zS = b.z1 - 16, bd = B(cx, (b.z0 + b.z1) / 2);
  const stone = 0xd8d0bc, sc = lin(stone, 1.5);
  const R = { x0: cx - 30, z0: b.z0 + 12, x1: cx + 30, z1: zS };
  C.building({ ...R, h: 16, style: 'stone', tint: stone, r, block: b, roof: false, dress: false, variant: 3 });
  bd.flat('roof', R.x0, R.z0, R.x1, R.z1, CURB + 16, 8, lin(0x8a8880));
  // portico
  bd.flat('concreteOv', cx - 18, zS, cx + 18, zS + 8, CURB + 0.03, 3, lin(0xd0ccc0, 1.3));
  for (let k = 0; k < 8; k++) { const x = cx - 15.75 + k * 4.5; bd.cyl('concrete', x, zS + 5.5, 0.75, 0.65, CURB, CURB + 12, 10, sc); G.col.addBox(x - 0.6, zS + 4.9, x + 0.6, zS + 6.1, 0, 12, { noCam: true }); }
  bd.box('concrete', cx - 18, CURB + 12, zS, cx + 18, CURB + 13.4, zS + 7, { col: sc, tileW: 6, tileH: 6 });
  bd.gable('concrete', cx - 18, zS, cx + 18, zS + 7, CURB + 13.4, 4.2, 'z', sc, null, sc, 0);
  bd.tri('concrete', cx - 18, CURB + 13.4, zS + 7, cx + 18, CURB + 13.4, zS + 7, cx, CURB + 17.6, zS + 7, 0, 0, 1, sc[0], sc[1], sc[2]);
  // dome
  const dz = (R.z0 + R.z1) / 2, gold = lin(0xc8a040, 1.6);
  bd.cyl('office', cx, dz, 11, 11, CURB + 16, CURB + 24, 16, sc, 24, 28);
  let pr = 11, py = CURB + 24;
  for (let k = 1; k <= 6; k++) { const a = (k / 6) * Math.PI / 2, nr = 11 * Math.cos(a), ny = CURB + 24 + 10 * Math.sin(a); bd.cyl('shiny', cx, dz, pr, nr, py, ny, 16, gold, 6, 6, false); pr = nr; py = ny; }
  bd.cyl('concrete', cx, dz, 1.2, 1.0, py, py + 4, 8, sc); bd.beam('flat', cx, py + 4, dz, cx, py + 11, dz, 0.18, lin(0xc8c8c8));
  world.beacons.push({ x: cx, y: py + 11.3, z: dz });
  G.props.addGlow(cx, CURB + 30, dz + 12, 0xffe6b8, 30);
  C.signQuad(bd, 'CITY HALL', cx, zS + 7, CURB + 12.1, 0, 1, 5, 0.1);
  for (const sx of [-1, 1]) { for (let k = 0; k < 3; k++) G.props.add('tree', cx + sx * (26 + k * 5), b.z1 - 9, k, 1.1); G.props.add('lampDeco', cx + sx * 20, zS + 10, 0); G.props.add('bench', cx + sx * 12, zS + 12, Math.PI); }
  // flags
  for (const sx of [-22, 22]) { bd.beam('flat', cx + sx, CURB, zS + 9, cx + sx, CURB + 13, zS + 9, 0.16, lin(0xd0d0d0)); bd.quad('flat2', cx + sx, CURB + 10.5, zS + 9, cx + sx + 3.4, CURB + 10.5, zS + 9, cx + sx + 3.4, CURB + 12.8, zS + 9, cx + sx, CURB + 12.8, zS + 9, 0, 0, 1, 0, 0, 1, 1, ...lin(sx < 0 ? 0x1a4a9a : 0xc83a32, 1.3)); }
  world.doors.push(POI.cityhall);
}

// ---------------------------------------------------------------- Founders Park
function park() {
  const b = POI.park.block, r = new RNG(890);
  C.blockSlab(b, 'grass', WHITE, 5);
  const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, bd = B(cx, cz);
  const pc = lin(0xc8c0b0, 1.3);
  bd.flat('concreteOv', b.x0 + S, cz - 1.6, b.x1 - S, cz + 1.6, CURB + 0.03, 3, pc);
  bd.flat('concreteOv', cx - 1.6, b.z0 + S, cx + 1.6, b.z1 - S, CURB + 0.03, 3, pc);
  bd.flat('concreteOv', cx - 9, cz - 9, cx + 9, cz + 9, CURB + 0.035, 3, pc);
  bd.cyl('concrete', cx, cz, 5.5, 5.5, CURB, CURB + 0.7, 16, lin(0xb8b4a8, 1.3)); bd.cyl('pool', cx, cz, 5.0, 5.0, CURB + 0.6, CURB + 0.62, 16, WHITE);
  bd.cyl('concrete', cx, cz, 0.8, 0.5, CURB, CURB + 2.4, 8, lin(0xb8b4a8, 1.3));
  G.col.addBox(cx - 4.6, cz - 4.6, cx + 4.6, cz + 4.6, 0, CURB + 0.8, { noCam: true });
  world.emitters.push({ type: 'fountain', x: cx, y: CURB + 2.4, z: cz, big: true });
  // founder statue
  const sx = cx - 50;
  bd.box('concrete', sx - 1.5, CURB, cz - 1.5, sx + 1.5, CURB + 2.2, cz + 1.5, { col: lin(0xa8a498, 1.3), tileW: 3, tileH: 3 });
  bd.box('shiny', sx - 0.45, CURB + 2.2, cz - 0.3, sx + 0.45, CURB + 4.6, cz + 0.3, { col: [0.25, 0.35, 0.3] }); bd.cyl('shiny', sx, cz, 0.32, 0.3, CURB + 4.6, CURB + 5.2, 8, [0.25, 0.35, 0.3]);
  bd.beam('shiny', sx + 0.45, CURB + 4.2, cz, sx + 1.3, CURB + 5.0, cz, 0.2, [0.25, 0.35, 0.3]);
  G.col.addBox(sx - 1.5, cz - 1.5, sx + 1.5, cz + 1.5, 0, 5);
  // bandstand
  const gx = cx + 52;
  bd.cyl('wood', gx, cz, 5, 5, CURB, CURB + 0.5, 10, lin(0xa88860, 1.3));
  for (let k = 0; k < 8; k++) { const a = k / 8 * TAU; bd.beam('flat', gx + Math.cos(a) * 4.5, CURB + 0.5, cz + Math.sin(a) * 4.5, gx + Math.cos(a) * 4.5, CURB + 3.6, cz + Math.sin(a) * 4.5, 0.18, lin(0xf0f0e8)); }
  bd.cyl('roof', gx, cz, 5.6, 0.2, CURB + 3.6, CURB + 5.6, 10, lin(0x3a6a5a, 1.3), 6, 6, false);
  platforms.push({ x0: gx - 4.2, x1: gx + 4.2, z0: cz - 4.2, z1: cz + 4.2, h: CURB + 0.5 });
  // a loop path inside the railings, a playground, picnic tables, flower beds round the fountain
  const L0 = { x0: b.x0 + 12, z0: b.z0 + 12, x1: b.x1 - 12, z1: b.z1 - 12 }, lw = 1.4;
  bd.flat('concreteOv', L0.x0, L0.z0 - lw, L0.x1, L0.z0 + lw, CURB + 0.032, 3, pc); bd.flat('concreteOv', L0.x0, L0.z1 - lw, L0.x1, L0.z1 + lw, CURB + 0.032, 3, pc);
  bd.flat('concreteOv', L0.x0 - lw, L0.z0, L0.x0 + lw, L0.z1, CURB + 0.032, 3, pc); bd.flat('concreteOv', L0.x1 - lw, L0.z0, L0.x1 + lw, L0.z1, CURB + 0.032, 3, pc);
  for (let x = L0.x0 + 14; x < L0.x1 - 6; x += 28) { if (Math.abs(x - cx) < 6) continue; G.props.add('lampDeco', x, L0.z0 + 2.2, 0); G.props.add('lampDeco', x + 14, L0.z1 - 2.2, 0); G.props.add('bench', x + 7, L0.z0 + 2.4, Math.PI); G.props.add('bench', x + 7, L0.z1 - 2.4, 0); G.props.add('trash', x + 9.5, L0.z1 - 2.2, 0); }
  const play = { x: cx + 26, z: cz + 22 };
  { const px = play.x, pz = play.z, sc = lin(0xd8c8a0, 1.2); bd.flat('sand', px - 9, pz - 6, px + 9, pz + 6, CURB + 0.03, 3, sc);
    const red = lin(0xc83a32, 1.3), blu = lin(0x2a6ab8, 1.3), yel = lin(0xe8c028, 1.3);
    for (const sx of [-1, 1]) { bd.beam('flat', px - 6 + sx * 1.6, CURB, pz - 3.5, px - 6, CURB + 2.6, pz - 3.5, 0.1, red); bd.beam('flat', px - 6 + sx * 1.6, CURB, pz + 3.5, px - 6, CURB + 2.6, pz + 3.5, 0.1, red); }
    bd.beam('flat', px - 6, CURB + 2.6, pz - 3.5, px - 6, CURB + 2.6, pz + 3.5, 0.12, red);
    for (const sz of [-1.6, 1.6]) { bd.ribbon('flat2', px - 6, CURB + 2.6, pz + sz - 0.25, px - 6, CURB + 0.6, pz + sz - 0.25, 0.02, lin(0x8a8e94)); bd.ribbon('flat2', px - 6, CURB + 2.6, pz + sz + 0.25, px - 6, CURB + 0.6, pz + sz + 0.25, 0.02, lin(0x8a8e94)); bd.box('flat', px - 6.2, CURB + 0.55, pz + sz - 0.3, px - 5.8, CURB + 0.6, pz + sz + 0.3, { col: lin(0x1c1c1e) }); }
    bd.box('flat', px + 1, CURB, pz - 3, px + 3, CURB + 2.2, pz - 1, { col: blu, noTop: false }); bd.box('flat', px + 0.8, CURB + 2.2, pz - 3.2, px + 3.2, CURB + 2.35, pz - 0.8, { col: yel });
    bd.slope('flat2', px + 3, CURB + 2.0, pz - 2.6, px + 3, CURB + 2.0, pz - 1.4, px + 7, CURB + 0.2, pz - 1.4, px + 7, CURB + 0.2, pz - 2.6, yel);
    for (let k = 0; k < 4; k++) bd.beam('flat', px + 1 + (k % 2) * 2, CURB, pz - 3 + Math.floor(k / 2) * 2, px + 1 + (k % 2) * 2, CURB + 2.2, pz - 3 + Math.floor(k / 2) * 2, 0.12, red);
    bd.cyl('flat', px + 2, pz + 3, 2.2, 2.2, CURB, CURB + 0.25, 12, blu); bd.cyl('flat', px + 2, pz + 3, 0.1, 0.1, CURB + 0.25, CURB + 1.0, 6, yel);
    for (let k = 0; k < 4; k++) G.props.add('bench', px - 8.5 + k * 0.0, pz - 4.5 + k * 3, Math.PI / 2);
    G.col.addBox(px + 1, pz - 3, px + 3, pz - 1, 0, CURB + 2.35); }
  for (const [tx, tz] of [[cx - 30, cz - 24], [cx - 22, cz - 28], [cx - 36, cz - 30], [cx - 28, cz + 26]]) { const wc = lin(0x8a6a48, 1.2); bd.box('wood', tx - 1.0, CURB + 0.72, tz - 0.4, tx + 1.0, CURB + 0.78, tz + 0.4, { col: wc }); for (const s of [-1, 1]) bd.box('wood', tx - 1.0, CURB + 0.42, tz + s * 0.65 - 0.15, tx + 1.0, CURB + 0.47, tz + s * 0.65 + 0.15, { col: wc }); for (const s of [-1, 1]) bd.box('flat', tx + s * 0.8 - 0.05, CURB, tz - 0.8, tx + s * 0.8 + 0.05, CURB + 0.72, tz + 0.8, { col: lin(0x5a4a3a) }); G.col.addBox(tx - 1, tz - 0.8, tx + 1, tz + 0.8, 0, CURB + 0.8, { noCam: true }); }
  for (let k = 0; k < 16; k++) { const a = k / 16 * TAU; G.props.add('flowers', cx + Math.cos(a) * 7.2, cz + Math.sin(a) * 7.2, a, 1.3); }
  for (let k = 0; k < 70; k++) {
    const x = r.range(b.x0 + 6, b.x1 - 6), z = r.range(b.z0 + 6, b.z1 - 6);
    if (Math.abs(z - cz) < 3.5 || Math.abs(x - cx) < 3.5 || Math.hypot(x - cx, z - cz) < 12 || Math.hypot(x - gx, z - cz) < 8 || Math.hypot(x - sx, z - cz) < 4) continue;
    if (Math.abs(x - play.x) < 11 && Math.abs(z - play.z) < 8) continue; if (Math.abs(x - (cx - 29)) < 10 && Math.abs(z - (cz - 27)) < 7) continue; if (Math.abs(x - (cx - 28)) < 3 && Math.abs(z - (cz + 26)) < 3) continue;
    if (Math.abs(z - L0.z0) < 2.6 || Math.abs(z - L0.z1) < 2.6 || Math.abs(x - L0.x0) < 2.6 || Math.abs(x - L0.x1) < 2.6) continue;
    G.props.add(r.pick(['tree', 'oak', 'tree2', 'pine', 'bush', 'oak', 'cypress']), x, z, r.range(0, 6.28), r.range(0.85, 1.35));
  }
  for (let k = -3; k <= 3; k++) { if (k === 0) continue; G.props.add('bench', cx + k * 20, cz - 2.6, 0); G.props.add('lampDeco', cx + k * 20 + 8, cz + 2.4, 0); }
  const r2 = new RNG(8901);
  for (let k = 0; k < 260; k++) {
    const x = r2.range(b.x0 + 5, b.x1 - 5), z = r2.range(b.z0 + 5, b.z1 - 5);
    if (Math.abs(z - cz) < 2.4 || Math.abs(x - cx) < 2.4 || Math.hypot(x - cx, z - cz) < 10.5 || Math.hypot(x - gx, z - cz) < 6.5 || Math.hypot(x - sx, z - cz) < 3) continue;
    if ((Math.abs(x - play.x) < 10 && Math.abs(z - play.z) < 7) || Math.abs(z - L0.z0) < 1.6 || Math.abs(z - L0.z1) < 1.6 || Math.abs(x - L0.x0) < 1.6 || Math.abs(x - L0.x1) < 1.6) continue;
    G.props.add(r2.pick(['tuft', 'tuft', 'tuft', 'flowers', 'flowers', 'rock', 'bush']), x, z, r2.range(0, 6.28), r2.range(0.8, 1.4));
  }
  for (const sg of [-1, 1]) for (let x = b.x0 + 10; x < b.x1 - 10; x += 2.0) { if (Math.abs(x - cx) < 11 || Math.abs(x - gx) < 7 || Math.abs(x - sx) < 4) continue; if (((x * 7) | 0) % 9 < 6) G.props.add('hedge', x, cz + sg * 2.9, 0, 1.05); }
  world.pickupSpots.push({ x: gx, z: cz, y: CURB + 0.5 });
}

// ---------------------------------------------------------------- Hale Estate
function estate() {
  const b = POI.estate.block, r = new RNG(891);
  const bd0 = B((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2);
  C.blockSlab(b, 'grass', WHITE, 5);
  const cx = (b.x0 + b.x1) / 2, wc = lin(0xe8e2d4, 1.4), I = 5;
  const X0 = b.x0 + I, X1 = b.x1 - I, Z0 = b.z0 + I, Z1 = b.z1 - I, H = 2.8, T = 0.6;
  // perimeter wall with a south gate
  const wall = (x0, z0, x1, z1) => { const parts = Math.max(1, Math.round(Math.max(x1 - x0, z1 - z0) / 60)); for (let k = 0; k < parts; k++) { const a = k / parts, c = (k + 1) / parts; const px0 = x1 - x0 > z1 - z0 ? x0 + (x1 - x0) * a : x0, px1 = x1 - x0 > z1 - z0 ? x0 + (x1 - x0) * c : x1, pz0 = x1 - x0 > z1 - z0 ? z0 : z0 + (z1 - z0) * a, pz1 = x1 - x0 > z1 - z0 ? z1 : z0 + (z1 - z0) * c; wallBox(B((px0 + px1) / 2, (pz0 + pz1) / 2), px0, pz0, px1, pz1, H, wc); } };
  wall(X0, Z0, X1, Z0 + T); wall(X0, Z0, X0 + T, Z1); wall(X1 - T, Z0, X1, Z1);
  wall(X0, Z1 - T, cx - 6, Z1); wall(cx + 6, Z1 - T, X1, Z1);
  for (const sx of [-1, 1]) { wallBox(bd0, cx + sx * 6 - 0.8, Z1 - 1.2, cx + sx * 6 + 0.8, Z1 + 0.4, 3.8, wc); G.props.addGlow(cx + sx * 6, CURB + 4.2, Z1 - 0.4, 0xffe2b0, 5); }
  POI.estate.gate = { x: cx, z: Z1 };
  // driveway + forecourt
  const dc = lin(0xc8c2b4, 1.3), hz = b.z0 + 40;
  bd0.flat('concreteOv', cx - 4.5, hz + 44, cx + 4.5, b.z1, CURB + 0.03, 3, dc);
  bd0.flat('concreteOv', cx - 22, hz + 34, cx + 22, hz + 58, CURB + 0.03, 3, dc);
  bd0.flat('concreteOv', cx + 22, hz + 36, cx + 66, hz + 50, CURB + 0.03, 3, dc);
  bd0.cyl('concrete', cx, hz + 46, 4, 4, CURB, CURB + 0.7, 14, wc); bd0.cyl('pool', cx, hz + 46, 3.6, 3.6, CURB + 0.6, CURB + 0.62, 14, WHITE);
  G.col.addBox(cx - 3.4, hz + 42.6, cx + 3.4, hz + 49.4, 0, CURB + 0.8, { noCam: true });
  world.emitters.push({ type: 'fountain', x: cx, y: CURB + 0.7, z: hz + 46 });
  // mansion
  const tint = 0xf4efe4, rc = lin(0x8a4a34, 1.3);
  const main = { x0: cx - 30, z0: hz, x1: cx + 30, z1: hz + 30 };
  C.building({ ...main, h: 9, style: 'house', tint, r, roof: false, block: b });
  bd0.hip('roof', main.x0, main.z0, main.x1, main.z1, CURB + 9, 4.5, rc, 0.9);
  for (const sx of [-1, 1]) {
    const w = { x0: sx < 0 ? cx - 30 : cx + 17, z0: hz + 30, x1: sx < 0 ? cx - 17 : cx + 30, z1: hz + 42 };
    C.building({ ...w, h: 9, style: 'house', tint, r, roof: false, block: b });
    bd0.hip('roof', w.x0, w.z0, w.x1, w.z1, CURB + 9, 3.6, rc, 0.8);
  }
  for (let k = 0; k < 6; k++) { const x = cx - 12.5 + k * 5; bd0.cyl('concrete', x, hz + 33, 0.5, 0.45, CURB, CURB + 7, 8, wc); }
  bd0.box('concrete', cx - 15, CURB + 7, hz + 30, cx + 15, CURB + 8, hz + 34, { col: wc, tileW: 5, tileH: 5 });
  const dcol = lin(0x3a2418);
  bd0.quad('flat', cx - 1.2, CURB, hz + 30.08, cx + 1.2, CURB, hz + 30.08, cx + 1.2, CURB + 3, hz + 30.08, cx - 1.2, CURB + 3, hz + 30.08, 0, 0, 1, 0, 0, 1, 1, dcol[0], dcol[1], dcol[2]);
  G.props.addGlow(cx, CURB + 5, hz + 34, 0xffe2b0, 10);
  POI.estate.frontDoor = { x: cx, z: hz + 36 };
  // garage
  const gar = { x0: cx + 44, z0: hz + 16, x1: cx + 68, z1: hz + 34 };
  C.building({ ...gar, h: 5, style: 'house', tint, r, roof: false, block: b });
  bd0.hip('roof', gar.x0, gar.z0, gar.x1, gar.z1, CURB + 5, 2.4, rc);
  for (let k = 0; k < 3; k++) { const gx = gar.x0 + 4 + k * 8; bd0.quad('metal', gx - 3, CURB, gar.z1 + 0.06, gx + 3, CURB, gar.z1 + 0.06, gx + 3, CURB + 3.2, gar.z1 + 0.06, gx - 3, CURB + 3.2, gar.z1 + 0.06, 0, 0, 1, 0, 0, 2, 1.5, ...lin(0xd8d4c8)); world.parked.push({ x: gx, z: gar.z1 + 6, yaw: 0, tier: 'SUPER', fixed: true }); }
  // pool terrace (north)
  bd0.flat('concreteOv', cx - 20, b.z0 + 12, cx + 20, hz - 2, CURB + 0.03, 3, lin(0xe8e0d0, 1.3));
  bd0.flat('pool', cx - 14, b.z0 + 16, cx + 14, hz - 8, CURB + 0.05, 1);
  // tennis court (west)
  const tx0 = b.x0 + 18, tz0 = hz + 4;
  bd0.flat('paint', tx0, tz0, tx0 + 18, tz0 + 36, CURB + 0.03, 1, lin(0x2a6a8a));
  const lc = lin(0xffffff, 1.4);
  for (const [a, c, d, e] of [[0.6, 0.6, 17.4, 0.75], [0.6, 35.25, 17.4, 35.4], [0.6, 0.6, 0.75, 35.4], [17.25, 0.6, 17.4, 35.4], [0.6, 17.9, 17.4, 18.1]]) bd0.flat('paint', tx0 + a, tz0 + c, tx0 + d, tz0 + e, CURB + 0.045, 1, lc);
  bd0.box('flat2', tx0 + 0.4, CURB, tz0 + 17.95, tx0 + 17.6, CURB + 1.0, tz0 + 18.05, { col: lin(0x202020) });
  // gardens
  for (let k = 0; k < 60; k++) {
    const x = r.range(X0 + 3, X1 - 3), z = r.range(Z0 + 3, Z1 - 3);
    if (x > cx - 34 && x < cx + 70 && z > b.z0 + 10 && z < hz + 60) continue;
    if (Math.abs(x - cx) < 7 && z > hz + 40) continue;
    if (x > tx0 - 2 && x < tx0 + 20 && z > tz0 - 2 && z < tz0 + 38) continue;
    G.props.add(r.pick(['tree', 'palm', 'cypress', 'oak', 'bush', 'palm', 'cypress']), x, z, r.range(0, 6.28), r.range(0.9, 1.3));
  }
  for (const sx of [-1, 1]) for (let k = 0; k < 5; k++) G.props.add('lampDeco', cx + sx * 6.5, hz + 62 + k * 16, 0);
  // the gates stand open against the wall; lights in the gardens and under the pool; loungers; two statues by the steps
  for (const sx of [-1, 1]) { const gx = cx + sx * 5.4, ic = lin(0x1c1c1e); for (let k = 0; k <= 10; k++) bd0.beam('flat', gx, CURB, Z1 - 0.6 - k * 0.48, gx, CURB + 2.6 + Math.sin(k / 10 * Math.PI) * 0.5, Z1 - 0.6 - k * 0.48, 0.05, ic); bd0.beam('flat', gx, CURB + 0.3, Z1 - 0.6, gx, CURB + 0.3, Z1 - 5.4, 0.08, ic); bd0.beam('flat', gx, CURB + 2.3, Z1 - 0.6, gx, CURB + 2.3, Z1 - 5.4, 0.08, ic); }
  for (let k = 0; k < 10; k++) { G.props.addGlow(cx - 14 + k * 3.1, CURB + 0.2, b.z0 + 20, 0x5ad8ff, 4); G.props.addGlow(cx - 14 + k * 3.1, CURB + 0.2, hz - 12, 0x5ad8ff, 4); }
  for (let k = 0; k < 6; k++) { G.props.add('umbrella', cx - 18 + k * 7.2, b.z0 + 13.5, k * 1.3); }
  for (const sx of [-1, 1]) { const px = cx + sx * 9, pz = hz + 37.5; bd0.box('concrete', px - 0.7, CURB, pz - 0.7, px + 0.7, CURB + 1.4, pz + 0.7, { col: lin(0xe8e2d4, 1.3), tileW: 2, tileH: 2 }); bd0.box('shiny', px - 0.25, CURB + 1.4, pz - 0.18, px + 0.25, CURB + 3.0, pz + 0.18, { col: [0.75, 0.72, 0.66] }); bd0.cyl('shiny', px, pz, 0.18, 0.16, CURB + 3.0, CURB + 3.4, 8, [0.75, 0.72, 0.66]); G.col.addBox(px - 0.7, pz - 0.7, px + 0.7, pz + 0.7, 0, CURB + 3); }
  for (let z = hz + 62; z < Z1 - 4; z += 8) for (const sx of [-1, 1]) G.props.addGlow(cx + sx * 5.2, CURB + 0.3, z + 4, 0xffe2b0, 2.4);
  for (let k = 0; k < 14; k++) G.props.add('hedge', cx - 24 + (k % 7) * 1.9 + (k > 6 ? 30.6 : 0), hz + 60, 0, 1.1);
  // guard booth
  wallBox(bd0, cx + 8, Z1 - 6, cx + 11, Z1 - 2.5, 2.6, wc);
  POI.estate.court = { x: cx, z: hz + 46 };
}

// ---------------------------------------------------------------- Valencia Arena
function arena() {
  const b = POI.arena.block;
  C.blockSlab(b, 'asphalt', WHITE, 8);
  const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2 - 8, bd = B(cx, cz);
  const rx = 62, rz = 50, H = 26, n = 32, wc = lin(0xc8ccd0, 1.5), rc = lin(0xf0f0f0, 1.3);
  for (let i = 0; i < n; i++) {
    const a0 = i / n * TAU, a1 = (i + 1) / n * TAU;
    const x0 = cx + Math.cos(a0) * rx, z0 = cz + Math.sin(a0) * rz, x1 = cx + Math.cos(a1) * rx, z1 = cz + Math.sin(a1) * rz;
    const ox0 = cx + Math.cos(a0) * (rx + 5), oz0 = cz + Math.sin(a0) * (rz + 5), ox1 = cx + Math.cos(a1) * (rx + 5), oz1 = cz + Math.sin(a1) * (rz + 5);
    const nx = Math.cos((a0 + a1) / 2), nz = Math.sin((a0 + a1) / 2);
    bd.quad('office', x1, CURB, z1, x0, CURB, z0, ox0, CURB + H, oz0, ox1, CURB + H, oz1, nx, -0.15, nz, i * 0.5, 0, i * 0.5 + 0.5, 1, wc[0], wc[1], wc[2]);
    bd.quad('nightglow', ox1, CURB + H, oz1, ox0, CURB + H, oz0, ox0, CURB + H + 1.2, oz0, ox1, CURB + H + 1.2, oz1, nx, 0, nz, 0, 0, 1, 1, 0.6, 1.6, 3.0);
    bd.tri('metal', cx, CURB + H + 12, cz, ox1, CURB + H + 1.2, oz1, ox0, CURB + H + 1.2, oz0, nx * 0.2, 0.97, nz * 0.2, rc[0], rc[1], rc[2]);
  }
  G.col.addBox(cx - 46, cz - 37, cx + 46, cz + 37, 0, H); G.col.addBox(cx - 60, cz - 16, cx + 60, cz + 16, 0, H); G.col.addBox(cx - 22, cz - 49, cx + 22, cz + 49, 0, H);
  world.buildingRects.push({ x0: cx - 55, z0: cz - 44, x1: cx + 55, z1: cz + 44, h: H, block: b });
  C.signQuad(bd, 'VALENCIA ARENA', cx, cz + rz + 2.5, CURB + 9, 0, 1, 24, 0.4);
  G.props.addGlow(cx, CURB + 14, cz + rz + 6, 0x9fd0ff, 22);
  // parking
  const pz = b.z1 - 30, lc = lin(0xe0e0d8);
  for (let x = b.x0 + 12; x < b.x1 - 12; x += 2.9) { bd.flat('paint', x - 0.06, pz, x + 0.06, pz + 5.5, CURB + 0.02, 1, lc); bd.flat('paint', x - 0.06, pz + 12, x + 0.06, pz + 17.5, CURB + 0.02, 1, lc); }
  const r = new RNG(55);
  for (let x = b.x0 + 13.5; x < b.x1 - 14; x += 2.9) { if (r.chance(0.22)) world.parked.push({ x, z: pz + 2.8, yaw: r.chance(0.5) ? 0 : Math.PI, tier: 'EASTBROOK' }); if (r.chance(0.15)) world.parked.push({ x, z: pz + 14.8, yaw: r.chance(0.5) ? 0 : Math.PI, tier: 'MIDTOWN' }); }
  for (const [mx, mz] of [[b.x0 + 10, b.z0 + 10], [b.x1 - 10, b.z0 + 10], [b.x0 + 10, b.z1 - 10], [b.x1 - 10, b.z1 - 10]]) lightMast(mx, mz, 26, 0xdfefff);
}

// ---------------------------------------------------------------- Container terminal, quay, cranes, ship
function port() {
  const b = POI.yard.block, r = new RNG(892);
  C.blockSlab(b, 'tarmac', lin(0xffffff, 1.1), 10);
  const wc = lin(0xa8a8a4, 1.2), cz = (b.z0 + b.z1) / 2, cx = (b.x0 + b.x1) / 2;
  const X0 = b.x0 + S + 1, X1 = b.x1 - S - 1, Z0 = b.z0 + S + 1, Z1 = b.z1 - S - 1;
  // jersey-barrier perimeter, gate on the west, open to the quay on the east
  const seg = (x0, z0, x1, z1) => { const len = Math.max(x1 - x0, z1 - z0), parts = Math.ceil(len / 50); for (let k = 0; k < parts; k++) { const a = k / parts, c = (k + 1) / parts; if (x1 - x0 > z1 - z0) wallBox(B(x0 + (x1 - x0) * (a + c) / 2, z0), x0 + (x1 - x0) * a, z0, x0 + (x1 - x0) * c, z1, 1.1, wc, 'concrete', true); else wallBox(B(x0, z0 + (z1 - z0) * (a + c) / 2), x0, z0 + (z1 - z0) * a, x1, z0 + (z1 - z0) * c, 1.1, wc, 'concrete', true); } };
  seg(X0, Z0, X1, Z0 + 0.6); seg(X0, Z1 - 0.6, X1, Z1); seg(X0, Z0, X0 + 0.6, cz - 9); seg(X0, cz + 9, X0 + 0.6, Z1);
  POI.yard.gate = { x: X0, z: cz };
  POI.yard.clear = { x: cx + 10, z: cz };
  // container rows (leave a clearing in the middle for deals gone wrong)
  for (let x = X0 + 16; x < X1 - 8; x += 21) {
    for (let z = Z0 + 14; z < Z1 - 12; z += 13.4) {
      if (Math.abs(z - cz) < 28 && Math.abs(x - (cx + 10)) < 36) continue;
      if (Math.floor((z - Z0) / 13.4) % 7 === 6) continue; // cross lane
      const bd = B(x, z);
      if (r.chance(0.92)) C.containerStack(bd, x, z, false, r, 4);
      if (r.chance(0.85)) C.containerStack(bd, x + 2.9, z, false, r, 4);
    }
  }
  // a few loose containers & props in the clearing for cover
  const cl = POI.yard.clear;
  for (const [ox, oz, ax] of [[-20, -14, true], [18, 12, true], [-6, 18, false], [22, -16, false], [0, -4, true]]) C.containerStack(B(cl.x + ox, cl.z + oz), cl.x + ox, cl.z + oz, ax, r, 1);
  for (let k = 0; k < 10; k++) G.props.add(r.pick(['crate', 'crate', 'barrier', 'cone']), cl.x + r.range(-28, 28), cl.z + r.range(-22, 22), r.range(0, 6.28));
  for (let z = Z0 + 40; z < Z1; z += 110) { lightMast(X0 + 6, z, 28, 0xfff2d8); lightMast(X1 - 4, z + 50, 28, 0xfff2d8); }
  lightMast(cl.x - 30, cl.z, 28, 0xfff2d8); lightMast(cl.x + 32, cl.z + 6, 28, 0xfff2d8);
  // working machinery: forklifts in the clearing, straddle carriers in the lanes
  const fork = (fx, fz, yaw) => { const fb = new Builder(), yc = lin(0xe8b020, 1.3), dk = lin(0x2a2a2e); fb.box('flat', -0.6, 0.3, -1.1, 0.6, 1.3, 0.9, { col: yc }); fb.box('flat', -0.55, 1.3, -0.9, 0.55, 1.45, 0.2, { col: dk }); for (const sx of [-0.55, 0.55]) for (const sz of [-0.9, 0.2]) fb.beam('flat', sx, 1.3, sz, sx, 2.2, sz, 0.06, dk); fb.box('flat', -0.6, 2.15, -0.95, 0.6, 2.22, 0.25, { col: dk }); for (const sx of [-0.4, 0.4]) fb.beam('flat', sx, 0.1, 1.05, sx, 2.6, 1.05, 0.1, dk); for (const sx of [-0.3, 0.3]) fb.box('flat', sx - 0.06, 0.08, 1.05, sx + 0.06, 0.14, 2.1, { col: dk }); for (const sx of [-0.62, 0.62]) for (const sz of [-0.7, 0.55]) fb.cyl('flat', sx, sz, 0.32, 0.32, 0, 0.12, 8, dk); fb.box('flat', -0.5, 0.9, -1.35, 0.5, 1.4, -1.1, { col: dk }); const g = new THREE.Group(); fb.build(C.MATS, g); g.position.set(fx, CURB, fz); g.rotation.y = yaw; g.updateMatrixWorld(true); world.root.add(g); G.col.addBox(fx - 1.2, fz - 1.2, fx + 1.2, fz + 1.2, 0, 2.2); };
  fork(cl.x - 10, cl.z + 8, 0.7); fork(cl.x + 6, cl.z - 10, 2.6); fork(cl.x + 26, cl.z + 4, -1.2); fork(X0 + 20, cz + 30, 1.6);
  for (const [sxp, szp] of [[X0 + 37, Z0 + 60], [X0 + 58, Z1 - 70], [X0 + 100, Z0 + 140]]) { const bd = B(sxp, szp), sc = lin(0xd8d0c0, 1.3); for (const ox of [-2.6, 2.6]) for (const oz of [-4.5, 4.5]) { bd.box('flat', sxp + ox - 0.25, CURB, szp + oz - 0.25, sxp + ox + 0.25, CURB + 12, szp + oz + 0.25, { col: sc }); G.col.addBox(sxp + ox - 0.3, szp + oz - 0.3, sxp + ox + 0.3, szp + oz + 0.3, 0, CURB + 12); bd.cyl('flat', sxp + ox, szp + oz, 0.5, 0.5, CURB, CURB + 0.3, 8, lin(0x1c1c1e)); } for (const ox of [-2.6, 2.6]) bd.box('flat', sxp + ox - 0.3, CURB + 11, szp - 4.8, sxp + ox + 0.3, CURB + 12.4, szp + 4.8, { col: sc }); bd.box('flat', sxp - 2.9, CURB + 12, szp - 1.2, sxp + 2.9, CURB + 13.2, szp + 1.2, { col: lin(0x3a3e44) }); bd.box('flat', sxp + 1.6, CURB + 10.2, szp + 3.4, sxp + 2.9, CURB + 11.6, szp + 4.8, { col: lin(0x2a3a5a) }); world.beacons.push({ x: sxp, y: CURB + 13.6, z: szp }); }
  // office trailers by the gate
  wallBox(B(X0 + 8, cz - 16), X0 + 4, cz - 22, X0 + 13, cz - 12, 3, lin(0xd8d8d0, 1.3), 'metal');
  // ---- quay east of Harbor Rd
  const qx0 = M.MAIN.x1, qx1 = 2070;
  for (let z = 500; z < 1921; z += 100) {
    const z1 = Math.min(1921, z + 100), bd = B((qx0 + qx1) / 2, z + 50);
    bd.flat('concrete', qx0, z, qx1, z1, CURB, 6, lin(0xa8a8a4, 1.2));
    bd.quad('concrete', qx1, -4, z1, qx1, -4, z, qx1, CURB, z, qx1, CURB, z1, 1, 0, 0, 0, 0, 16, 1, 0.3, 0.3, 0.3);
    bd.flat('paint', qx1 - 1.2, z, qx1 - 0.8, z1, CURB + 0.02, 1, lin(0xd8b028));
    bd.quad('concrete', qx0, 0, z, qx0, 0, z1, qx0, CURB, z1, qx0, CURB, z, -1, 0, 0, 0, 0, 24, 0.04, 0.6, 0.6, 0.6);
    for (let k = 0; k < 4; k++) bd.cyl('flat', qx1 - 2.2, z + 12 + k * 25, 0.3, 0.4, CURB, CURB + 0.6, 6, lin(0x2a2a2e));
  }
  B(qx0 + 30, 500).quad('concrete', qx0, -4, 500, qx1, -4, 500, qx1, CURB, 500, qx0, CURB, 500, 0, 0, -1, 0, 0, 16, 1, 0.3, 0.3, 0.3);
  // crane rails and hazard paint along the quay
  for (const rx of [2031, 2053]) for (let z = 980; z < 1500; z += 100) { B(rx, z + 50).flat('paint', rx - 0.12, z, rx + 0.12, Math.min(1500, z + 100), CURB + 0.02, 1, lin(0x4a4c50)); }
  for (let z = 520; z < 1910; z += 6) { const bdq = B(qx1 - 3, z); bdq.flat('paint', qx1 - 3.4, z, qx1 - 2.6, z + 3, CURB + 0.022, 1, lin(0xd8b028, 1.2)); }
  // gantry cranes
  for (const [z, hex] of [[1040, 0xd86a28], [1170, 0x2f6a9a], [1300, 0xd86a28], [1430, 0x2f6a9a]]) crane(2042, z, hex);
  ship(2098, 1060, 1320);
  // smaller warehouses along the north quay
  for (let z = 540; z < 960; z += 70) {
    const bd = B(2040, z + 25);
    const h = 9 + r.int(0, 4);
    bd.box('industrial', 2018, CURB, z, 2060, CURB + h, z + 50, { col: lin(r.pick([0x7a8a98, 0x9a7a5a, 0x8a9488]), 1.7), tileW: 16, tileH: 16, top: { mat: 'roof', col: lin(0x7a7a78) } });
    for (let sz = z + 4; sz < z + 47; sz += 7) { bd.box('shiny', 2022, CURB + h, sz, 2056, CURB + h + 0.4, sz + 1.4, { col: [0.14, 0.19, 0.26] }); bd.box('flat', 2021.8, CURB + h, sz - 0.08, 2056.2, CURB + h + 0.48, sz, { col: lin(0x8a8e94) }); }
    G.col.addBox(2018, z, 2060, z + 50, 0, h); world.buildingRects.push({ x0: 2018, z0: z, x1: 2060, z1: z + 50, h });
  }
}
function crane(x, z, hex) {
  const bd = B(x, z), c = lin(hex, 1.4), d = lin(0x3a3e44);
  const legs = [[-11, -9], [11, -9], [11, 9], [-11, 9]];
  for (const [lx, lz] of legs) { bd.box('flat', x + lx - 0.9, CURB, z + lz - 0.9, x + lx + 0.9, CURB + 40, z + lz + 0.9, { col: c }); G.col.addBox(x + lx - 0.9, z + lz - 0.9, x + lx + 0.9, z + lz + 0.9, 0, 40); }
  bd.box('flat', x - 12, CURB + 38, z - 10, x + 12, CURB + 41, z - 8, { col: c }); bd.box('flat', x - 12, CURB + 38, z + 8, x + 12, CURB + 41, z + 10, { col: c });
  bd.box('flat', x - 12, CURB + 18, z - 9.6, x + 12, CURB + 19.5, z - 8.4, { col: c }); bd.box('flat', x - 12, CURB + 18, z + 8.4, x + 12, CURB + 19.5, z + 9.6, { col: c });
  // boom over the water
  bd.box('flat', x - 30, CURB + 41, z - 2.2, x + 62, CURB + 43.5, z + 2.2, { col: c });
  bd.box('flat', x - 2, CURB + 41, z - 3.5, x + 2, CURB + 62, z + 3.5, { col: c });
  bd.beam('flat', x, CURB + 62, z, x + 60, CURB + 43.5, z, 0.5, d); bd.beam('flat', x, CURB + 62, z, x - 28, CURB + 43.5, z, 0.5, d);
  bd.box('flat', x + 24, CURB + 37, z - 2.5, x + 30, CURB + 41, z + 2.5, { col: lin(0xe8e8e8) });
  bd.beam('flat', x + 38, CURB + 41, z, x + 38, CURB + 22, z, 0.2, d); bd.box('flat', x + 34, CURB + 20.5, z - 1.4, x + 42, CURB + 22, z + 1.4, { col: lin(0xd8b028) });
  world.beacons.push({ x, y: CURB + 63, z }); world.beacons.push({ x: x + 61, y: CURB + 44.5, z });
  G.props.addGlow(x, CURB + 37.5, z, 0xfff2d8, 18, true);
}
function ship(x, z0, z1) {
  const hw = 17, bd = new Builder();
  const hull = lin(0x1c2430), red = lin(0x7a2a22), wh = lin(0xe8e8e4, 1.3);
  const deck = 9;
  bd.box('flat', x - hw, -3, z0 + 26, x + hw, WATERLINE, z1, { col: red, noTop: true });
  bd.box('flat', x - hw, WATERLINE, z0 + 26, x + hw, deck, z1, { col: hull, top: { mat: 'flat', col: lin(0x6a3a2a) } });
  // bow
  for (const [ya, yb, col] of [[-3, WATERLINE, red], [WATERLINE, deck, hull]]) {
    bd.quad('flat2', x - hw, ya, z0 + 26, x, ya, z0, x, yb, z0 - 4, x - hw, yb, z0 + 26, -0.8, 0, -0.6, 0, 0, 1, 1, col[0], col[1], col[2]);
    bd.quad('flat2', x, ya, z0, x + hw, ya, z0 + 26, x + hw, yb, z0 + 26, x, yb, z0 - 4, 0.8, 0, -0.6, 0, 0, 1, 1, col[0], col[1], col[2]);
  }
  bd.tri('flat', x - hw, deck, z0 + 26, x + hw, deck, z0 + 26, x, deck, z0 - 4, 0, 1, 0, 0.42, 0.23, 0.16);
  // superstructure
  bd.box('flat', x - 13, deck, z1 - 34, x + 13, deck + 20, z1 - 12, { col: wh });
  bd.box('flat', x - 16, deck + 20, z1 - 32, x + 16, deck + 23.5, z1 - 20, { col: wh });
  bd.box('nightglow', x - 16.1, deck + 21, z1 - 32.1, x + 16.1, deck + 22.4, z1 - 31.9, { col: [2.2, 2.0, 1.4], noTop: true });
  bd.cyl('flat', x, z1 - 16, 2.4, 2.0, deck + 20, deck + 30, 10, lin(0xd86a28));
  // containers on deck
  const r = new RNG(77), cols = [0xb8452c, 0x2f6a9a, 0x3a7a4a, 0xc8a028, 0x8a8a8a, 0x5a3a7a, 0xd86a28];
  for (let z = z0 + 34; z < z1 - 50; z += 13) for (let cxo = -13.5; cxo <= 13.5; cxo += 2.7) {
    const n = r.int(2, 5);
    for (let k = 0; k < n; k++) bd.box('metal', x + cxo - 1.25, deck + k * 2.6, z, x + cxo + 1.25, deck + (k + 1) * 2.6, z + 12.2, { col: lin(r.pick(cols), 1.4), tileW: 4, tileH: 2.6, noTop: k < n - 1 });
  }
  const g = new THREE.Group(); bd.build(C.MATS, g); world.root.add(g);
  G.col.addBox(x - hw, z0, x + hw, z1, -4, deck + 6);
  world.beacons.push({ x, y: deck + 31, z: z1 - 16 });
  G.props.addGlow(x, deck + 24, z1 - 36, 0xfff2d8, 14);
}
const WATERLINE = M.WATER_Y + 1.6;

// ---------------------------------------------------------------- Power plant
function plant() {
  const b = M.SUPERBLOCKS[4].block, r = new RNG(893);
  C.blockSlab(b, 'tarmac', lin(0xd8d0c0, 1.1), 10);
  const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, wc = lin(0x9a9a94, 1.2);
  const X0 = b.x0 + S + 1, X1 = b.x1 - S - 1, Z0 = b.z0 + S + 1, Z1 = b.z1 - S - 1;
  const seg = (x0, z0, x1, z1) => wallBox(B((x0 + x1) / 2, (z0 + z1) / 2), x0, z0, x1, z1, 3, wc);
  seg(X0, Z0, X1, Z0 + 0.5); seg(X0, Z1 - 0.5, X1, Z1); seg(X1 - 0.5, Z0, X1, Z1); seg(X0, Z0, X0 + 0.5, cz - 8); seg(X0, cz + 8, X0 + 0.5, Z1);
  const bd = B(cx, cz);
  C.building({ x0: cx - 50, z0: Z0 + 14, x1: cx + 30, z1: Z0 + 54, h: 24, style: 'industrial', tint: 0x7a8a98, r, block: b });
  for (let k = 0; k < 3; k++) {
    const x = cx - 38 + k * 24, z = Z0 + 72;
    let y = CURB;
    for (let s = 0; s < 8; s++) { const r0 = 3.4 - s * 0.14, r1 = 3.4 - (s + 1) * 0.14; bd.cyl('concrete', x, z, r0, r1, y, y + 9, 12, s >= 6 ? (s % 2 ? lin(0xd83a2a, 1.3) : lin(0xf0f0f0, 1.3)) : lin(0xa8a49c, 1.3), 6, 6, s === 7); y += 9; }
    G.col.addBox(x - 3, z - 3, x + 3, z + 3, 0, 72);
    world.emitters.push({ type: 'stack', x, y: y + 1, z, big: true });
    world.beacons.push({ x, y: y + 0.6, z });
  }
  for (const [tx, tz, tr, th] of [[cx + 56, Z0 + 30, 13, 13], [cx + 56, Z0 + 64, 13, 13], [cx + 20, Z1 - 30, 7, 10], [cx + 38, Z1 - 30, 7, 10], [cx + 56, Z1 - 30, 7, 10]]) {
    bd.cyl('metal', tx, tz, tr, tr, CURB, CURB + th, 18, lin(0xe8e8e4, 1.4), 6, 6); bd.cyl('metal', tx, tz, tr, 0.5, CURB + th, CURB + th + 1.6, 18, lin(0xd0d0cc, 1.4), 6, 6, false);
    G.col.addBox(tx - tr * 0.8, tz - tr * 0.8, tx + tr * 0.8, tz + tr * 0.8, 0, th);
    world.buildingRects.push({ x0: tx - tr * 0.8, z0: tz - tr * 0.8, x1: tx + tr * 0.8, z1: tz + tr * 0.8, h: th, block: b });
  }
  // pipe rack
  for (let x = cx - 50; x < cx + 30; x += 12) { bd.beam('flat', x, CURB, Z0 + 60, x, CURB + 6, Z0 + 60, 0.3, lin(0x6a6e74)); }
  for (const dy of [5.2, 5.8]) bd.beam('flat', cx - 52, CURB + dy, Z0 + 60, cx + 44, CURB + dy, Z0 + 60, 0.5, lin(dy > 5.5 ? 0xc8a028 : 0x8a8e94));
  // substation
  for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) { const x = cx - 62 + i * 10, z = Z1 - 36 + j * 14; bd.box('metal', x - 2, CURB, z - 2, x + 2, CURB + 3.5, z + 2, { col: lin(0x7a8a8a, 1.3), tileW: 4, tileH: 4 }); G.col.addBox(x - 2, z - 2, x + 2, z + 2, 0, 3.6); bd.beam('flat', x, CURB + 3.5, z, x, CURB + 9, z, 0.2, lin(0x8a8e94)); }
  lightMast(cx - 70, Z0 + 8, 24); lightMast(cx + 74, Z1 - 8, 24); lightMast(cx - 10, Z1 - 12, 24);
  POI.plant = { id: 'plant', name: 'VALENCIA POWER & LIGHT', door: { x: X0, z: cz }, front: { x: X0 - 3, z: cz }, dir: { x: -1, z: 0 }, yard: { x: cx - 20, z: Z1 - 24 } };
}

// ---------------------------------------------------------------- Halloran Bridge
function bridge() {
  const X = M.BRIDGE_X, z0 = 1909, z1 = 2191, HW = 13, EW = M.BRIDGE_HW;
  const steel = lin(0xb8452c, 1.5), dark = lin(0x3a3e44), conc = lin(0xa8a8a4, 1.2);
  const H = (z) => M.bridgeHeight(z);
  const N = 30;
  for (let k = 0; k < N; k++) {
    const za = z0 + (z1 - z0) * k / N, zb = z0 + (z1 - z0) * (k + 1) / N, ya = H(za), yb = H(zb), bd = B(X, (za + zb) / 2);
    const sl = Math.hypot(zb - za, yb - ya), ny = (zb - za) / sl, nz = -(yb - ya) / sl;
    // deck (road), u across
    bd.quad('road3', X - HW, yb, zb, X + HW, yb, zb, X + HW, ya, za, X - HW, ya, za, 0, ny, nz, 0, zb / 12, 1, za / 12);
    for (const s of [-1, 1]) {
      const xa = X + s * HW, ex = X + s * EW, xi = ex - s * 0.3;
      const sx0 = Math.min(xa, ex), sx1 = Math.max(xa, ex);
      bd.quad('sidewalk', sx0, yb + 0.15, zb, sx1, yb + 0.15, zb, sx1, ya + 0.15, za, sx0, ya + 0.15, za, 0, ny, nz, 0, zb / 4, 0.5, za / 4);
      if (s > 0) {
        bd.quad('concrete', xi, ya, za, xi, yb, zb, xi, yb + 1.1, zb, xi, ya + 1.1, za, -1, 0, 0, 0, 0, 2, 0.3, conc[0], conc[1], conc[2]);
        bd.quad('concrete', ex, yb - 1.6, zb, ex, ya - 1.6, za, ex, ya + 1.1, za, ex, yb + 1.1, zb, 1, 0, 0, 0, 0, 2, 0.6, steel[0], steel[1], steel[2]);
      } else {
        bd.quad('concrete', xi, yb, zb, xi, ya, za, xi, ya + 1.1, za, xi, yb + 1.1, zb, 1, 0, 0, 0, 0, 2, 0.3, conc[0], conc[1], conc[2]);
        bd.quad('concrete', ex, ya - 1.6, za, ex, yb - 1.6, zb, ex, yb + 1.1, zb, ex, ya + 1.1, za, -1, 0, 0, 0, 0, 2, 0.6, steel[0], steel[1], steel[2]);
      }
      const tx0 = Math.min(xi, ex), tx1 = Math.max(xi, ex);
      bd.quad('concrete', tx0, yb + 1.1, zb, tx1, yb + 1.1, zb, tx1, ya + 1.1, za, tx0, ya + 1.1, za, 0, 1, 0, 0, 0, 1, 1, conc[0], conc[1], conc[2]);
      G.col.addBox(ex - 0.4, za, ex + 0.4, zb, Math.min(ya, yb) - 2, Math.max(ya, yb) + 1.3, { noCam: true });
    }
    bd.quad('flat', X - EW, ya - 1.6, za, X + EW, ya - 1.6, za, X + EW, yb - 1.6, zb, X - EW, yb - 1.6, zb, 0, -1, 0, 0, 0, 1, 1, dark[0], dark[1], dark[2]);
    if (k % 3 === 1) { G.props.add('lamp', X - EW + 0.9, (za + zb) / 2, -Math.PI / 2, 1, ya + 0.15); G.props.add('lamp', X + EW - 0.9, (za + zb) / 2, Math.PI / 2, 1, ya + 0.15); }
  }
  // towers
  const tz = [1915 + 260 * 0.27, 1915 + 260 * 0.73], TOP = 64;
  for (const z of tz) {
    const bd = B(X, z);
    for (const s of [-1, 1]) {
      const x = X + s * (EW + 2.2);
      bd.box('flat', x - 1.6, -4, z - 2.2, x + 1.6, TOP, z + 2.2, { col: steel });
      G.col.addBox(x - 1.6, z - 2.2, x + 1.6, z + 2.2, -4, TOP);
      bd.box('concrete', x - 3, -4, z - 4, x + 3, 0.6, z + 4, { col: conc, tileW: 4, tileH: 4 });
      world.beacons.push({ x, y: TOP + 0.8, z });
    }
    for (const y of [H(z) - 3.2, 34, 52, TOP - 3]) bd.box('flat', X - EW - 2, y, z - 1.5, X + EW + 2, y + 2.6, z + 1.5, { col: steel });
    G.props.addGlow(X, TOP - 6, z, 0xffd0a0, 26);
  }
  // main cables + suspenders
  const mid = (tz[0] + tz[1]) / 2, half = (tz[1] - tz[0]) / 2;
  const cy = (z) => {
    if (z >= tz[0] && z <= tz[1]) { const t = (z - mid) / half; return H(mid) + 5 + (TOP - 2 - H(mid) - 5) * t * t; }
    if (z < tz[0]) { const t = (z - (z0 + 2)) / (tz[0] - z0 - 2); return 1.5 + (TOP - 3.5) * Math.pow(clamp(t, 0, 1), 1.5); }
    const t = ((z1 - 2) - z) / (z1 - 2 - tz[1]); return 1.5 + (TOP - 3.5) * Math.pow(clamp(t, 0, 1), 1.5);
  };
  const CN = 44;
  for (const s of [-1, 1]) {
    const x = X + s * (EW + 0.6);
    for (let k = 0; k < CN; k++) {
      const za = z0 + 2 + (z1 - z0 - 4) * k / CN, zb = z0 + 2 + (z1 - z0 - 4) * (k + 1) / CN, bd = B(X, (za + zb) / 2);
      bd.beam('flat', x, cy(za), za, x, cy(zb), zb, 0.7, steel);
      if (k % 2 === 0 && cy(za) > H(za) + 3) bd.beam('flat', x, cy(za), za, x, H(za) + 1.1, za, 0.16, dark);
      if (k % 2 === 0) G.props.addGlow(x, cy(za) + 0.5, za, 0xfff0d0, k % 4 === 0 ? 5 : 3.5);
    }
  }
  // floodlights washing up the towers, an overhead toll gantry where the deck meets the island
  for (const z of tz) for (const s of [-1, 1]) for (const y of [8, 30, 50]) G.props.addGlow(X + s * (EW + 2.2), y, z + 2.6, 0xffd8a0, 9);
  { const gz = 2182, gy = H(gz), bd = B(X, gz), pc = lin(0x5a5e64); for (const s of [-1, 1]) { bd.box('flat', X + s * (EW + 1.2) - 0.3, gy - 2, gz - 0.3, X + s * (EW + 1.2) + 0.3, gy + 7.2, gz + 0.3, { col: pc }); G.col.addBox(X + s * (EW + 1.2) - 0.3, gz - 0.3, X + s * (EW + 1.2) + 0.3, gz + 0.3, gy - 2, gy + 7.2); }
    bd.box('flat', X - EW - 1.5, gy + 6.4, gz - 0.5, X + EW + 1.5, gy + 7.2, gz + 0.5, { col: pc });
    for (let k = 0; k < 6; k++) { const lx = X - EW + 2.2 + k * 5.1; bd.box('flat', lx - 1.6, gy + 5.0, gz - 0.62, lx + 1.6, gy + 6.4, gz - 0.5, { col: lin(0x0c2a18) }); bd.quad('nightglow', lx + 1.4, gy + 5.15, gz - 0.63, lx - 1.4, gy + 5.15, gz - 0.63, lx - 1.4, gy + 6.25, gz - 0.63, lx + 1.4, gy + 6.25, gz - 0.63, 0, 0, -1, 0, 0, 1, 1, k % 3 === 2 ? 2.4 : 0.4, k % 3 === 2 ? 0.6 : 2.4, 0.5); G.props.addGlow(lx, gy + 4.6, gz - 1.2, 0xeaf4ff, 5); }
  }
  // abutments
  B(X, 1912).box('concrete', X - EW - 1, -4, 1909, X + EW + 1, -0.1, 1921, { col: conc, tileW: 4, tileH: 4, noTop: true });
}

// ---------------------------------------------------------------- Airport island
function airport() {
  const I = M.ISLAND, t = M.SUPERBLOCKS[5].block, r = new RNG(894);
  const tar = lin(0xffffff, 1.0), grass = lin(0xb8c890, 1.0);
  // ground
  for (let x = I.x0; x < I.x1; x += 148) for (let z = I.z0; z < I.z1; z += 96.25) {
    const x1 = Math.min(I.x1, x + 148), z1 = Math.min(I.z1, z + 96.25), bd = B((x + x1) / 2, (z + z1) / 2);
    const airside = z >= 2300 || (x >= 1600 && z >= 2250) || x < 1000 - 6 && z > 2250;
    // skip terminal block & roads (they have their own surfaces)
    const cells = 4;
    for (let a = 0; a < cells; a++) for (let c = 0; c < cells; c++) {
      const qx0 = x + (x1 - x) * a / cells, qx1 = x + (x1 - x) * (a + 1) / cells, qz0 = z + (z1 - z) * c / cells, qz1 = z + (z1 - z) * (c + 1) / cells;
      const P = (px, pz) => M.groundHeight(px, pz) > CURB - 0.01 ? 0 : (M.isRoad(px, pz) ? -0.03 : Math.min(0, M.groundHeight(px, pz)));
      const y00 = P(qx0, qz0) - 0.02, y10 = P(qx1, qz0) - 0.02, y11 = P(qx1, qz1) - 0.02, y01 = P(qx0, qz1) - 0.02;
      const mz = (qz0 + qz1) / 2, mx = (qx0 + qx1) / 2;
      const isTar = mz > 2306 || (mx > 1606 && mz > 2200) || (mx < 994 && mz > 2260);
      const edge = Math.min(mx - I.x0, I.x1 - mx, mz - I.z0, I.z1 - mz) < 30;
      bd.quad(edge ? 'sand' : isTar ? 'tarmac' : 'grass', qx0, y01, qz1, qx1, y11, qz1, qx1, y10, qz0, qx0, y00, qz0, 0, 1, 0, qx0 / 10, -qz1 / 10, qx1 / 10, -qz0 / 10);
    }
    void airside;
  }
  // shore skirt down to the seabed
  const sk = B((I.x0 + I.x1) / 2, (I.z0 + I.z1) / 2), sc = lin(0xd8c8a0);
  sk.quad('sand', I.x0, -1.62, I.z0, I.x1, -1.62, I.z0, I.x1 + 20, -5, I.z0 - 20, I.x0 - 20, -5, I.z0 - 20, 0, 0.9, -0.3, 0, 0, 100, 4, sc[0], sc[1], sc[2]);
  sk.quad('sand', I.x1, -1.62, I.z1, I.x0, -1.62, I.z1, I.x0 - 20, -5, I.z1 + 20, I.x1 + 20, -5, I.z1 + 20, 0, 0.9, 0.3, 0, 0, 100, 4, sc[0], sc[1], sc[2]);
  sk.quad('sand', I.x0, -1.62, I.z1, I.x0, -1.62, I.z0, I.x0 - 20, -5, I.z0 - 20, I.x0 - 20, -5, I.z1 + 20, -0.3, 0.9, 0, 0, 0, 30, 4, sc[0], sc[1], sc[2]);
  sk.quad('sand', I.x1, -1.62, I.z0, I.x1, -1.62, I.z1, I.x1 + 20, -5, I.z1 + 20, I.x1 + 20, -5, I.z0 - 20, 0.3, 0.9, 0, 0, 0, 30, 4, sc[0], sc[1], sc[2]);
  // terminal block
  C.blockSlab(t, 'concrete', lin(0xb8b8b4, 1.2), 5);
  const cx = (t.x0 + t.x1) / 2, zN = POI.terminal.door.z, bd = B(cx, 2250);
  const T = { x0: cx - 200, z0: zN, x1: cx + 200, z1: t.z1 - 8 };
  for (let k = 0; k < 4; k++) C.building({ x0: T.x0 + k * 100, z0: T.z0, x1: T.x0 + (k + 1) * 100, z1: T.z1, h: 15, style: 'glass', tint: 0x7fa6c8, r, block: t, roof: false });
  // sweeping roof + canopy
  const rc = lin(0xe8ecf0, 1.3);
  for (let k = 0; k < 8; k++) {
    const xa = T.x0 - 4 + k * 51, xb = xa + 51, b2 = B((xa + xb) / 2, 2250);
    b2.quad('metal', xa, CURB + 15, T.z1 + 3, xb, CURB + 15, T.z1 + 3, xb, CURB + 21, T.z0 - 12, xa, CURB + 21, T.z0 - 12, 0, 0.99, 0.1, 0, 0, 6, 8, rc[0], rc[1], rc[2]);
    b2.quad('flat', xa, CURB + 20.5, T.z0 - 12, xb, CURB + 20.5, T.z0 - 12, xb, CURB + 14.5, T.z1 + 3, xa, CURB + 14.5, T.z1 + 3, 0, -1, 0, 0, 0, 1, 1, 0.5, 0.52, 0.55);
    b2.beam('flat', xa + 25, CURB, T.z0 - 10, xa + 25, CURB + 20.6, T.z0 - 10, 0.6, lin(0xc8ccd0));
    G.col.addBox(xa + 24.6, T.z0 - 10.4, xa + 25.4, T.z0 - 9.6, 0, 20, { noCam: true });
    G.props.addGlow(xa + 25, CURB + 12, T.z0 - 6, 0xeef4ff, 12, true);
  }
  C.signQuad(bd, 'PVX', cx, T.z0, CURB + 9, 0, -1, 14, 0.3);
  C.signQuad(bd, 'DEPARTURES', cx - 100, T.z0, CURB + 5, 0, -1, 10, 0.3);
  C.signQuad(bd, 'ARRIVALS', cx + 100, T.z0, CURB + 5, 0, -1, 10, 0.3);
  C.doorway(POI.terminal, 5, 3);
  world.doors.push(POI.terminal);
  // parking lots at both ends
  for (const px of [t.x0 + 8, t.x1 - 86]) {
    const lot = { x0: px, z0: t.z0 + 8, x1: px + 78, z1: t.z1 - 8 }, b2 = B(px + 39, 2250), lc = lin(0xe0e0d8);
    b2.flat('asphaltOv', lot.x0, lot.z0, lot.x1, lot.z1, CURB + 0.02, 8);
    for (let row = 0; row < 3; row++) for (let x = lot.x0 + 2; x < lot.x1 - 2; x += 2.9) { const z = lot.z0 + 3 + row * 24; b2.flat('paint', x - 0.06, z, x + 0.06, z + 5.5, CURB + 0.03, 1, lc); if (r.chance(0.2)) world.parked.push({ x: x + 1.45, z: z + 2.75, yaw: r.chance(0.5) ? 0 : Math.PI, tier: 'MIDTOWN' }); }
  }
  // control tower
  const tx = 1640, tz = 2262, tb = B(tx, tz);
  tb.cyl('concrete', tx, tz, 4.5, 3.6, 0, 46, 12, lin(0xd8d8d4, 1.3));
  tb.cyl('glass', tx, tz, 6.5, 8, 46, 51, 12, lin(0x4a6a80, 1.5), 24, 30); tb.cyl('flat', tx, tz, 8.4, 6, 51, 53, 12, lin(0xe8e8e4));
  tb.beam('flat', tx, 53, tz, tx, 62, tz, 0.3, lin(0xd83a2a));
  G.col.addBox(tx - 4, tz - 4, tx + 4, tz + 4, 0, 53); world.beacons.push({ x: tx, y: 62.5, z: tz, big: true });
  world.buildingRects.push({ x0: tx - 5, z0: tz - 5, x1: tx + 5, z1: tz + 5, h: 53 });
  // hangars
  const hx = [1690, 1760, 1830, 1900], hz0 = 2280, hz1 = 2330;
  hx.forEach((x, i) => {
    const b2 = B(x, 2305), col = lin(i === 2 ? 0x8a94a0 : 0xa8acb0, 1.6), w = 28, h = 14;
    if (i === 2) { // Hangar 7: open front, enterable
      b2.box('industrial', x - w, 0, hz0, x + w, h, hz0 + 1, { col, tileW: 16, tileH: 16 });
      b2.box('industrial', x - w, 0, hz0, x - w + 1, h, hz1, { col, tileW: 16, tileH: 16 });
      b2.box('industrial', x + w - 1, 0, hz0, x + w, h, hz1, { col, tileW: 16, tileH: 16 });
      b2.box('industrial', x - w, h - 3, hz1 - 0.8, x + w, h, hz1, { col, tileW: 16, tileH: 16 });
      b2.quad('flat', x - w, h - 0.2, hz0, x + w, h - 0.2, hz0, x + w, h - 0.2, hz1, x - w, h - 0.2, hz1, 0, -1, 0, 0, 0, 1, 1, 0.25, 0.26, 0.28);
      b2.flat('roof', x - w, hz0, x + w, hz1, h, 8, lin(0x7a7e84));
      G.col.addBox(x - w, hz0, x + w, hz0 + 1, 0, h); G.col.addBox(x - w, hz0, x - w + 1, hz1, 0, h); G.col.addBox(x + w - 1, hz0, x + w, hz1, 0, h);
      G.col.addBox(x - w, hz0, x + w, hz1, h - 0.4, h + 1);
      C.signQuad(b2, 'HANGAR 7', x, hz1, h - 2.7, 0, 1, 9, 0.1);
      for (const ox of [-18, 0, 18]) G.props.addGlow(x + ox, h - 1, hz0 + 22, 0xeaf2ff, 14, true);
      jet(x - 4, hz0 + 22, Math.PI * 0.5, 0.62, 0xf0f0f0, 0x1a1a1e);
      for (const [ox, oz] of [[-20, 8], [-22, 30], [16, 6], [20, 34], [8, 40], [-10, 42]]) G.props.add('crate', x + ox, hz0 + oz, r.range(0, 6));
      wallBox(b2, x + 14, hz0 + 14, x + 22, hz0 + 18, 2.4, lin(0x4a5a6a), 'metal');
      // inside: painted guide lines, tool chests and benches along the walls, drums and tyres, a catwalk, lamps under the roof, boarding stairs
      const yl = lin(0xd8b028, 1.2), rd = lin(0xb8261c, 1.3), dk = lin(0x2a2c30);
      b2.flat('paint', x - 24, hz1 - 14.2, x + 24, hz1 - 13.9, 0.02, 1, yl); b2.flat('paint', x - 0.15, hz0 + 4, x + 0.15, hz1, 0.02, 1, yl);
      for (let k = 0; k < 5; k++) b2.flat('paint', x - 26 + k * 0.9, hz1 - 2.2, x - 25.6 + k * 0.9, hz1 - 0.4, 0.021, 1, k % 2 ? dk : yl);
      for (let k = 0; k < 6; k++) { const tz = hz0 + 4 + k * 6.5; if (k === 2) continue; b2.box('flat', x - w + 1.1, 0, tz, x - w + 1.8, 1.0, tz + 1.4, { col: rd }); for (let d = 0; d < 4; d++) b2.box('flat', x - w + 1.79, 0.15 + d * 0.22, tz + 0.1, x - w + 1.81, 0.3 + d * 0.22, tz + 1.3, { col: lin(0x7a1814) }); G.col.addBox(x - w + 1.1, tz, x - w + 1.8, tz + 1.4, 0, 1.0); }
      for (const bz of [hz0 + 6, hz0 + 26]) { b2.box('wood', x + w - 2.2, 0.9, bz, x + w - 1.1, 0.98, bz + 3.2, { col: lin(0x8a6a48, 1.2) }); for (const zz of [bz + 0.1, bz + 3.0]) b2.box('flat', x + w - 2.1, 0, zz, x + w - 1.2, 0.9, zz + 0.1, { col: dk }); b2.box('flat', x + w - 1.15, 1.0, bz, x + w - 1.05, 2.2, bz + 3.2, { col: lin(0x6a6e74) }); G.col.addBox(x + w - 2.2, bz, x + w - 1.1, bz + 3.2, 0, 1.0); }
      for (let k = 0; k < 6; k++) { const dx = x + w - 4.5 + (k % 3) * 0.7, dz = hz0 + 16 + Math.floor(k / 3) * 0.7; b2.cyl('flat', dx, dz, 0.3, 0.3, 0, 0.9, 8, lin(k % 2 ? 0x2a5a8a : 0xb8261c, 1.2)); }
      for (let k = 0; k < 5; k++) b2.cyl('flat', x - w + 4, hz0 + 3, 0.45, 0.45, k * 0.28, k * 0.28 + 0.26, 10, lin(0x141416));
      b2.box('flat', x - w + 1, 4.6, hz0 + 1, x + w - 1, 4.75, hz0 + 3, { col: lin(0x5a5e64) }); for (let xx = x - w + 1; xx <= x + w - 1; xx += 4) { b2.beam('flat', xx, 0, hz0 + 2.9, xx, 4.6, hz0 + 2.9, 0.12, dk); b2.beam('flat', xx, 5.7, hz0 + 3, xx + 4, 5.7, hz0 + 3, 0.05, yl); }
      for (const ox of [-18, -6, 6, 18]) for (const oz of [10, 30]) { b2.beam('flat', x + ox, h - 0.2, hz0 + oz, x + ox, h - 2.4, hz0 + oz, 0.02, dk); b2.cyl('flat', x + ox, hz0 + oz, 0.5, 0.2, h - 2.7, h - 2.4, 10, lin(0x3a3e44)); b2.cyl('neon', x + ox, hz0 + oz, 0.3, 0.3, h - 2.72, h - 2.7, 8, [1.6, 1.7, 1.8]); }
      { const sx = x - 12, sz = hz0 + 17; b2.box('flat', sx - 1.2, 0, sz - 3, sx + 1.2, 0.9, sz + 2, { col: lin(0xf0f0ec, 1.2) }); for (let k = 0; k < 8; k++) b2.box('flat', sx - 0.9, 0.9 + k * 0.28, sz - 2.6 + k * 0.5, sx + 0.9, 1.0 + k * 0.28, sz - 2.1 + k * 0.5, { col: lin(0x8a8e94) }); b2.beam('flat', sx - 0.9, 1.9, sz - 2.6, sx - 0.9, 3.4, sz + 1.4, 0.05, lin(0x8a8e94)); b2.beam('flat', sx + 0.9, 1.9, sz - 2.6, sx + 0.9, 3.4, sz + 1.4, 0.05, lin(0x8a8e94)); G.col.addBox(sx - 1.2, sz - 3, sx + 1.2, sz + 2, 0, 0.9); }
    } else {
      b2.box('industrial', x - w, 0, hz0, x + w, h, hz1, { col, tileW: 16, tileH: 16, top: { mat: 'roof', col: lin(0x7a7e84) } });
      const dc = lin(0x55595f);
      b2.quad('metal', x - w + 4, 0, hz1 + 0.08, x + w - 4, 0, hz1 + 0.08, x + w - 4, h - 3, hz1 + 0.08, x - w + 4, h - 3, hz1 + 0.08, 0, 0, 1, 0, 0, 12, 3, dc[0], dc[1], dc[2]);
      G.col.addBox(x - w, hz0, x + w, hz1, 0, h);
    }
    world.buildingRects.push({ x0: x - w, z0: hz0, x1: x + w, z1: hz1, h });
    G.props.addGlow(x, h + 1, hz1 + 2, 0xfff0d0, 14, true);
  });
  // runway & markings
  const rz = 2470, rw = 22.5, rx0 = 640, rx1 = 1960, wc = lin(0xf0f0ec, 1.2), yc = lin(0xd8b028, 1.2);
  for (let x = rx0; x < rx1; x += 110) { const b2 = B(x + 55, rz); b2.flat('asphaltOv', x, rz - rw, Math.min(rx1, x + 110), rz + rw, 0.012, 8, lin(0x9a9a9a)); b2.flat('paint', x, rz - rw + 0.6, Math.min(rx1, x + 110), rz - rw + 1.3, 0.03, 1, wc); b2.flat('paint', x, rz + rw - 1.3, Math.min(rx1, x + 110), rz + rw - 0.6, 0.03, 1, wc); }
  for (let x = rx0 + 70; x < rx1 - 70; x += 50) B(x, rz).flat('paint', x, rz - 0.45, x + 30, rz + 0.45, 0.03, 1, wc);
  for (const ex of [rx0 + 6, rx1 - 36]) for (let k = -5; k <= 5; k++) { if (k === 0) continue; B(ex, rz).flat('paint', ex, rz + k * 3.6 - 0.9, ex + 30, rz + k * 3.6 + 0.9, 0.03, 1, wc); }
  for (let x = rx0; x <= rx1; x += 60) { G.props.addGlow(x, 0.4, rz - rw - 1, 0xffffff, 3); G.props.addGlow(x, 0.4, rz + rw + 1, 0xffffff, 3); }
  for (let k = -3; k <= 3; k++) { G.props.addGlow(rx0 - 4, 0.4, rz + k * 6, 0x40ff60, 4); G.props.addGlow(rx1 + 4, 0.4, rz + k * 6, 0xff4030, 4); }
  // taxiway
  const tzY = 2410;
  for (let x = rx0 + 20; x < rx1 - 20; x += 110) B(x + 55, tzY).flat('paint', x, tzY - 0.2, Math.min(rx1 - 20, x + 110), tzY + 0.2, 0.03, 1, yc);
  for (const lx of [rx0 + 60, 1300, rx1 - 60]) B(lx, 2440).flat('paint', lx - 0.2, tzY, lx + 0.2, rz - rw, 0.03, 1, yc);
  for (let x = rx0 + 20; x <= rx1 - 20; x += 80) G.props.addGlow(x, 0.3, tzY + 9, 0x4080ff, 3);
  // parked airliners on the apron, facing the terminal
  jet(1130, 2356, Math.PI, 1.0, 0xf4f4f4, 0x1a4a9a); jet(1300, 2356, Math.PI, 1.0, 0xf4f4f4, 0xc83a32); jet(1470, 2356, Math.PI, 1.0, 0xf4f4f4, 0x2a8a6a);
  jet(820, 2372, Math.PI * 0.75, 0.62, 0xe8e8e8, 0x2a2a2e);
  // jet bridges from the terminal to the three gates, and the vehicles that crowd round a turnaround
  for (const jx of [1130, 1300, 1470]) {
    const bx = jx - 3.4, z0 = T.z1 + 0.5, z1 = 2334, bd2 = B(bx, (z0 + z1) / 2), gc = lin(0xb8bcc2, 1.3), dk = lin(0x3a3e44);
    bd2.box('metal', bx - 1.4, 4.2, z0, bx + 1.4, 7.0, z1 - 2, { col: gc, tileW: 3, tileH: 3, bottom: true }); bd2.box('metal', bx - 1.7, 4.0, z1 - 2, bx + 1.7, 7.3, z1, { col: lin(0x8a8e94, 1.2), bottom: true });
    for (let z = z0 + 3; z < z1 - 3; z += 3) bd2.box('flat', bx - 1.42, 4.3, z, bx + 1.42, 6.9, z + 0.12, { col: lin(0x9a9ea4, 1.2), noTop: true });
    for (const sx of [-1.2, 1.2]) { bd2.beam('flat', bx + sx, 0, z1 - 6, bx + sx, 4.2, z1 - 6, 0.3, dk); bd2.cyl('flat', bx + sx, z1 - 6, 0.45, 0.45, 0, 0.5, 8, lin(0x1c1c1e)); G.col.addBox(bx + sx - 0.3, z1 - 6.3, bx + sx + 0.3, z1 - 5.7, 0, 4.2); }
    bd2.cyl('metal', bx, z0 + 1.6, 2.2, 2.2, 3.9, 7.3, 10, gc); bd2.beam('flat', bx, 0, z0 + 1.6, bx, 3.9, z0 + 1.6, 0.6, dk); G.col.addBox(bx - 0.4, z0 + 1.2, bx + 0.4, z0 + 2.0, 0, 3.9);
    G.props.addGlow(bx, 7.6, z1 - 1, 0xfff0d0, 6, true);
    const vx = jx + 7, gv = B(vx, 2350), w2 = lin(0xf0f0ec, 1.3), yv = lin(0xe8b020, 1.3);
    gv.box('flat', vx - 0.8, 0.3, 2340, vx + 0.8, 1.5, 2342.4, { col: yv }); for (let k = 0; k < 3; k++) { const z = 2343.4 + k * 2.6; gv.box('flat', vx - 0.8, 0.4, z, vx + 0.8, 0.55, z + 2.2, { col: lin(0x5a5e64) }); if (k < 2) gv.box('flat', vx - 0.7, 0.55, z + 0.1, vx + 0.7, 1.3, z + 2.1, { col: lin(r.pick([0x2a4a8a, 0x8a2a22, 0x4a4a4a, 0x2a6a3a]), 1.2) }); }
    G.col.addBox(vx - 0.9, 2340, vx + 0.9, 2351, 0, 1.5);
    const fx = jx - 10; gv.box('flat', fx - 1.2, 0.4, 2352, fx + 1.2, 2.6, 2354.6, { col: w2 }); gv.box('metal', fx - 1.3, 0.6, 2354.8, fx + 1.3, 2.8, 2361, { col: lin(0xd8d8d4, 1.2) }); for (const sz of [2353, 2356, 2360]) for (const sx of [-1.2, 1.2]) gv.cyl('flat', fx + sx, sz, 0.5, 0.5, 0, 0.18, 8, lin(0x1c1c1e)); G.col.addBox(fx - 1.3, 2352, fx + 1.3, 2361, 0, 2.8);
  }
  { const wx = 1975, wz = 2440, bw = B(wx, wz); bw.beam('flat', wx, 0, wz, wx, 7, wz, 0.12, lin(0xd0d0d0)); for (let k = 0; k < 4; k++) { const r0 = 0.55 - k * 0.1; bw.box('flat', wx + 0.2 + k * 0.7, 6.6 - r0, wz - r0, wx + 0.9 + k * 0.7, 6.6 + r0, wz + r0, { col: lin(k % 2 ? 0xf0f0f0 : 0xe86a1a, 1.3) }); } G.props.addGlow(wx, 7.2, wz, 0xff3020, 3); }
  for (let k = 1; k <= 8; k++) { G.props.addGlow(rx0 - k * 12, 0.6, rz, 0xffffff, 4); G.props.addGlow(rx1 + k * 12, 0.6, rz, 0xffffff, 4); for (const s of [-1, 1]) { G.props.addGlow(rx0 - k * 12, 0.6, rz + s * 4, 0xfff0c0, 2.5); G.props.addGlow(rx1 + k * 12, 0.6, rz + s * 4, 0xfff0c0, 2.5); } }
  // fuel farm (west)
  for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) { const x = 680 + i * 46, z = 2220 + j * 44, b2 = B(x, z); b2.cyl('metal', x, z, 15, 15, 0, 12, 18, lin(0xe8e8e4, 1.4), 6, 6); b2.cyl('metal', x, z, 15, 0.5, 12, 13.6, 18, lin(0xd0d0cc, 1.4), 6, 6, false); G.col.addBox(x - 12.5, z - 12.5, x + 12.5, z + 12.5, 0, 12); world.buildingRects.push({ x0: x - 12, z0: z - 12, x1: x + 12, z1: z + 12, h: 12 }); }
  for (const [mx, mz] of [[1000, 2340], [1220, 2320], [1420, 2320], [1600, 2350], [900, 2320], [1760, 2380], [1900, 2380]]) lightMast(mx, mz, 24, 0xeef4ff);
  // stunt ramps on the apron
  addRamp(1560, 2392, 'x', 1, 2.4); addRamp(1000, 2395, 'x', -1, 2.4);
}
// Simple low-poly jet. yaw: nose direction (0 = +z). scale 1 = airliner
function jet(x, z, yaw, s, bodyHex, tailHex) {
  const bd = new Builder(), body = lin(bodyHex, 1.3), tail = lin(tailHex, 1.3), dark = lin(0x30343a);
  const L = 38 * s, R = 2.1 * s, gy = 3.6 * s;
  // fuselage along +z, built from rings
  const ring = (zz, rr, yy) => { const pts = []; for (let k = 0; k < 10; k++) { const a = k / 10 * TAU; pts.push([Math.cos(a) * rr, yy + Math.sin(a) * rr, zz]); } return pts; };
  const secs = [[L / 2, 0.15 * R, gy - 0.4 * R], [L / 2 - 2.5 * s, 0.7 * R, gy - 0.1 * R], [L / 2 - 6 * s, R, gy], [-L / 4, R, gy], [-L / 2 + 3 * s, 0.55 * R, gy + 0.35 * R], [-L / 2, 0.15 * R, gy + 0.6 * R]].map((q) => ring(q[0], q[1], q[2]));
  for (let i = 0; i < secs.length - 1; i++) for (let k = 0; k < 10; k++) {
    const a = secs[i][k], b = secs[i][(k + 1) % 10], c = secs[i + 1][(k + 1) % 10], d = secs[i + 1][k];
    const nx = Math.cos((k + 0.5) / 10 * TAU), ny = Math.sin((k + 0.5) / 10 * TAU);
    const col = (ny > -0.3) ? body : lin(0xb8bcc0, 1.3);
    bd.quad('shiny', b[0], b[1], b[2], a[0], a[1], a[2], d[0], d[1], d[2], c[0], c[1], c[2], nx, ny, 0, 0, 0, 1, 1, col[0], col[1], col[2]);
  }
  // window stripe
  for (const sx of [-1, 1]) bd.quad('flat', sx * (R + 0.02), gy + 0.25 * R, sx > 0 ? L / 2 - 7 * s : -L / 4, sx * (R + 0.02), gy + 0.25 * R, sx > 0 ? -L / 4 : L / 2 - 7 * s, sx * (R + 0.02), gy + 0.5 * R, sx > 0 ? -L / 4 : L / 2 - 7 * s, sx * (R + 0.02), gy + 0.5 * R, sx > 0 ? L / 2 - 7 * s : -L / 4, sx, 0, 0, 0, 0, 1, 1, dark[0], dark[1], dark[2]);
  // wings (swept)
  for (const sx of [-1, 1]) {
    const w = 17 * s;
    const p = [[sx * R * 0.8, gy - 0.5 * R, 3 * s], [sx * w, gy - 0.1 * R, -5 * s], [sx * w, gy - 0.1 * R, -7.5 * s], [sx * R * 0.8, gy - 0.5 * R, -5 * s]];
    const up = sx > 0 ? [0, 3, 2, 1] : [0, 1, 2, 3];
    const q = up.map((i) => p[i]);
    bd.quad('flat2', q[0][0], q[0][1], q[0][2], q[1][0], q[1][1], q[1][2], q[2][0], q[2][1], q[2][2], q[3][0], q[3][1], q[3][2], 0, 1, 0, 0, 0, 1, 1, body[0], body[1], body[2]);
    // engine
    const ex = sx * w * 0.36, ez = 0.5 * s, er = 0.9 * s, ey = gy - 1.2 * R;
    for (let k = 0; k < 8; k++) { const a0 = k / 8 * TAU, a1 = (k + 1) / 8 * TAU; bd.quad('flat', ex + Math.cos(a1) * er, ey + Math.sin(a1) * er, ez + 2 * s, ex + Math.cos(a0) * er, ey + Math.sin(a0) * er, ez + 2 * s, ex + Math.cos(a0) * er * 0.8, ey + Math.sin(a0) * er * 0.8, ez - 2 * s, ex + Math.cos(a1) * er * 0.8, ey + Math.sin(a1) * er * 0.8, ez - 2 * s, Math.cos((a0 + a1) / 2), Math.sin((a0 + a1) / 2), 0, 0, 0, 1, 1, tail[0], tail[1], tail[2]); bd.tri('flat', ex, ey, ez + 1.8 * s, ex + Math.cos(a0) * er, ey + Math.sin(a0) * er, ez + 2 * s, ex + Math.cos(a1) * er, ey + Math.sin(a1) * er, ez + 2 * s, 0, 0, 1, dark[0], dark[1], dark[2]); }
    // tailplane
    const tp = [[sx * 0.4 * R, gy + 0.5 * R, -L / 2 + 4.5 * s], [sx * 6.5 * s, gy + 0.7 * R, -L / 2 + 1.5 * s], [sx * 6.5 * s, gy + 0.7 * R, -L / 2 + 0.2 * s], [sx * 0.4 * R, gy + 0.5 * R, -L / 2 + 1 * s]];
    bd.quad('flat2', tp[0][0], tp[0][1], tp[0][2], tp[1][0], tp[1][1], tp[1][2], tp[2][0], tp[2][1], tp[2][2], tp[3][0], tp[3][1], tp[3][2], 0, 1, 0, 0, 0, 1, 1, body[0], body[1], body[2]);
    // gear
    bd.beam('flat', sx * 2.6 * s, gy - R, -1 * s, sx * 2.6 * s, 0.5 * s, -1 * s, 0.3 * s, dark); bd.cyl('flat', sx * 2.6 * s, -1 * s, 0.55 * s, 0.55 * s, 0, 1.1 * s, 8, dark);
  }
  bd.beam('flat', 0, gy - R, L / 2 - 6 * s, 0, 0.5 * s, L / 2 - 6 * s, 0.25 * s, dark); bd.cyl('flat', 0, L / 2 - 6 * s, 0.45 * s, 0.45 * s, 0, 0.9 * s, 8, dark);
  // fin
  bd.quad('flat2', 0, gy + 0.6 * R, -L / 2 + 6 * s, 0, gy + 0.6 * R, -L / 2 + 0.5 * s, 0, gy + 0.6 * R + 6.5 * s, -L / 2 - 0.5 * s, 0, gy + 0.6 * R + 6.5 * s, -L / 2 + 1.8 * s, 1, 0, 0, 0, 0, 1, 1, tail[0], tail[1], tail[2]);
  const g = new THREE.Group(); bd.build(C.MATS, g);
  g.position.set(x, 0, z); g.rotation.y = yaw; g.updateMatrixWorld(true);
  for (const m of g.children) { m.matrixAutoUpdate = false; m.updateMatrix(); }
  g.matrixAutoUpdate = false; g.updateMatrix();
  world.root.add(g);
  // collision: fuselage box (axis-aligned approximation)
  const c = Math.abs(Math.cos(yaw)), sn = Math.abs(Math.sin(yaw));
  const hx = (L / 2) * sn + R * c, hz = (L / 2) * c + R * sn;
  G.col.addBox(x - hx, z - hz, x + hx, z + hz, 0, gy + R);
  return g;
}

// ---------------------------------------------------------------- West coast: boardwalk, beach, pier
function coast() {
  const r = new RNG(895), wood = lin(0xffffff, 1.2);
  for (let z = -6; z < 1921; z += 96.35) {
    const z1 = Math.min(1921, z + 96.35), bd = B(-16, (z + z1) / 2);
    bd.flat('wood', -24, z, M.MAIN.x0, z1, CURB, 4, wood);
    bd.quad('concrete', M.MAIN.x0, 0, z1, M.MAIN.x0, 0, z, M.MAIN.x0, CURB, z, M.MAIN.x0, CURB, z1, 1, 0, 0, 0, 0, 24, 0.04, 0.6, 0.6, 0.6);
    // sand: strips following the slope
    const xs = [-24, -27, -50, -70, -90, -115, -160, -260];
    for (let k = 0; k < xs.length - 1; k++) {
      const xa = xs[k + 1], xb = xs[k], ya = Math.max(-5, M.groundHeight(xa, 900)), yb = M.groundHeight(xb, 900);
      const wetc = k === 2 ? 0.74 : k > 2 ? 0.62 : 1;
      bd.quad('sand', xa, ya, z1, xb, yb, z1, xb, yb, z, xa, ya, z, 0, 1, 0, xa / 8, -z1 / 8, xb / 8, -z / 8, wetc, wetc * 0.98, wetc * 0.94);
    }
    bd.quad('paint', -64.2, M.WATER_Y + 0.05, z1, -62.6, M.WATER_Y + 0.13, z1, -62.6, M.WATER_Y + 0.13, z, -64.2, M.WATER_Y + 0.05, z, 0, 1, 0, 0, 0, 1, 1, 1.5, 1.5, 1.5);
  }
  for (let z = 6; z < 1900; z += 17) {
    if (Math.abs(z - 950) < 14) continue;
    const roll = r.next();
    G.props.add('palm', -22 + r.range(-0.6, 0.6), z, r.range(0, 6.28), r.range(0.9, 1.2));
    if (roll < 0.45) G.props.add('lampDeco', -11, z + 8, 0);
    if (roll > 0.6) G.props.add('bench', -20, z + 5, -Math.PI / 2);
    if (roll > 0.8) G.props.add('trash', -12, z + 4, 0);
  }
  // dune grass along the boardwalk, rocks and driftwood on the sand
  { const r3 = new RNG(8951); for (let k = 0; k < 420; k++) { const z = r3.range(4, 1890); if (Math.abs(z - 950) < 16) continue; const roll = r3.next(); if (roll < 0.7) G.props.add('tuft', r3.range(-30.5, -26.5), z, r3.range(0, 6.28), r3.range(1.2, 2.0)); else if (roll < 0.9) G.props.add('rock', r3.range(-60, -28), z, r3.range(0, 6.28), r3.range(0.5, 1.3)); else G.props.add('bush', r3.range(-29.5, -27), z, r3.range(0, 6.28), r3.range(0.6, 0.9)); } }
  // beach life
  for (let k = 0; k < 150; k++) { const x = r.range(-58, -30), z = r.range(10, 1870); if (Math.abs(z - 950) < 16) continue; G.props.add('umbrella', x, z, r.range(0, 6.28), r.range(0.9, 1.15)); }
  { const r4 = new RNG(8960), cols = [0xc83a32, 0x2a6ab8, 0xe8c028, 0x2f9a6a, 0xe86aa0, 0xf0f0e8, 0x7a3a9a, 0xe8802a];
    const rq = (bd, x, z, hx, hz, yaw, y, col) => { const c = Math.cos(yaw), s2 = Math.sin(yaw), P = (lx, lz) => [x + lx * c + lz * s2, z - lx * s2 + lz * c]; const a = P(-hx, hz), b2 = P(hx, hz), cc = P(hx, -hz), d = P(-hx, -hz); bd.quad('paint', a[0], y, a[1], b2[0], y, b2[1], cc[0], y, cc[1], d[0], y, d[1], 0, 1, 0, 0, 0, 1, 1, col[0], col[1], col[2]); };
    for (let k = 0; k < 240; k++) { const x = r4.range(-49, -29), z = r4.range(10, 1880); if (Math.abs(z - 950) < 18) continue; const bd = B(x, z), yaw = r4.range(-0.4, 0.4), c1 = lin(r4.pick(cols), 1.2), c2 = lin(r4.pick(cols), 1.2); rq(bd, x, z, 0.45, 0.9, yaw, 0.072, c1); rq(bd, x, z, 0.45, 0.18, yaw, 0.074, c2); }
    for (let z = 120; z < 1880; z += 380) { if (Math.abs(z - 950) < 40) continue; const x = -39, bd = B(x, z), wc = lin(0xe8e8e0, 1.3); for (const s of [-1, 1]) { bd.beam('flat', x, 0, z + s * 4.6, x, 2.5, z + s * 4.6, 0.1, wc); } bd.ribbon('flat2', x, 2.45, z - 4.6, x, 2.45, z + 4.6, 0.9, lin(0x1c1c1e)); bd.ribbon('flat2', x, 2.47, z - 4.6, x, 2.47, z + 4.6, 0.06, wc); for (const [ax, az, bx2, bz2] of [[-4, -8, 4, -8], [-4, 8, 4, 8], [-4, -8, -4, 8], [4, -8, 4, 8]]) bd.flat('paint', x + Math.min(ax, bx2) - 0.05, z + Math.min(az, bz2) - 0.05, x + Math.max(ax, bx2) + 0.05, z + Math.max(az, bz2) + 0.05, 0.07, 1, lin(0x2a6ab8, 1.2)); G.col.addBox(x - 0.1, z - 4.7, x + 0.1, z - 4.5, 0, 2.5); G.col.addBox(x - 0.1, z + 4.5, x + 0.1, z + 4.7, 0, 2.5); }
    for (let k = 0; k < 40; k++) { const x = r4.range(-50, -32), z = r4.range(20, 1870); if (Math.abs(z - 950) < 18) continue; B(x, z).rbox('flat', x, z, 0.27, 0.04, -0.2, 1.9, r4.range(0, 6.28), lin(r4.pick(cols), 1.2), 1); }
    const kiosk = ['SURF SHACK', 'DONUTS', 'EL REY TACOS', 'SALT & LIME', 'GRIND HOUSE', 'BURGER BARN', 'DAILY CRUMB'];
    for (let k = 0; k < 9; k++) { const z = 6 + 17 * (6 + k * 6) + 8.5; if (z > 1890 || Math.abs(z - 950) < 20) continue; const x0k = -21, bd = B(x0k, z), c = lin(r4.pick([0x2a8aa8, 0xe8c028, 0xc83a32, 0x3a9a6a]), 1.2);
      bd.box('wood', x0k - 1.4, CURB, z - 1.25, x0k + 1.4, CURB + 2.5, z + 1.25, { col: lin(0xe8dcc8, 1.2), tileW: 2, tileH: 2 }); bd.hip('flat', x0k - 1.4, z - 1.25, x0k + 1.4, z + 1.25, CURB + 2.5, 0.7, c, 0.5);
      bd.quad('flat', x0k + 1.42, CURB + 1.0, z + 1.0, x0k + 1.42, CURB + 1.0, z - 1.0, x0k + 1.42, CURB + 2.1, z - 1.0, x0k + 1.42, CURB + 2.1, z + 1.0, 1, 0, 0, 0, 0, 1, 1, 0.08, 0.07, 0.06);
      bd.box('flat', x0k + 1.4, CURB + 0.95, z - 1.1, x0k + 1.8, CURB + 1.02, z + 1.1, { col: lin(0xd8c8a8) }); C.signQuad(bd, kiosk[k % kiosk.length], x0k + 1.43, z, CURB + 2.15, 1, 0, 2.2, 0.02);
      G.props.addGlow(x0k + 2, CURB + 2.2, z, 0xffe2b0, 4); G.col.addBox(x0k - 1.4, z - 1.25, x0k + 1.4, z + 1.25, 0, CURB + 2.5); }
  }
  for (let z = 180; z < 1900; z += 360) { // lifeguard towers
    const x = -46, bd = B(x, z), c = lin(0xf0e8d8, 1.3);
    for (const [ox, oz] of [[-1.2, -1.2], [1.2, -1.2], [1.2, 1.2], [-1.2, 1.2]]) bd.beam('wood', x + ox, 0, z + oz, x + ox, 2.4, z + oz, 0.2, wood);
    bd.box('wood', x - 1.6, 2.4, z - 1.6, x + 1.6, 2.6, z + 1.6, { col: wood, tileW: 3, tileH: 3 });
    bd.box('flat', x - 1.3, 2.6, z - 1.3, x + 1.3, 4.6, z + 1.3, { col: c }); bd.hip('flat', x - 1.3, z - 1.3, x + 1.3, z + 1.3, 4.6, 0.9, lin(0xc83a32, 1.3), 0.4);
    G.col.addBox(x - 1.4, z - 1.4, x + 1.4, z + 1.4, 0, 4.6);
    bd.beam('flat', x + 2.2, 0, z, x + 2.2, 6, z, 0.1, lin(0xd0d0d0)); bd.quad('flat2', x + 2.2, 5, z, x + 3.6, 5, z, x + 3.6, 5.9, z, x + 2.2, 5.9, z, 0, 0, 1, 0, 0, 1, 1, ...lin(0xd8b028, 1.4));
  }
  // ---- Azure Pier
  const pz0 = 941, pz1 = 959, px1 = -24, px0 = -196, py = CURB;
  platforms.push({ x0: px0, x1: px1, z0: pz0, z1: pz1, h: py });
  platforms.push({ x0: -236, x1: -190, z0: 922, z1: 978, h: py });
  for (let x = px0; x < px1; x += 43) { const bd = B(x + 21, 950); bd.box('wood', x, py - 0.5, pz0, Math.min(px1, x + 43), py, pz1, { col: wood, tileW: 4, tileH: 4, bottom: true, top: { mat: 'wood', col: wood, s: 4 } }); }
  const pe = B(-213, 950); pe.box('wood', -236, py - 0.5, 922, -190, py, 978, { col: wood, tileW: 4, tileH: 4, bottom: true, top: { mat: 'wood', col: wood, s: 4 } });
  for (let x = px0 + 6; x < px1 - 30; x += 14) for (const z of [pz0 + 1, pz1 - 1]) B(x, z).cyl('wood', x, z, 0.4, 0.4, -5, py - 0.5, 6, lin(0x8a7a6a));
  for (const [x, z] of [[-232, 926], [-232, 974], [-194, 926], [-194, 974], [-213, 926], [-213, 974]]) pe.cyl('wood', x, z, 0.5, 0.5, -5, py - 0.5, 6, lin(0x8a7a6a));
  // rails
  const rail = (x0, z0, x1, z1) => { const bd = B((x0 + x1) / 2, (z0 + z1) / 2); bd.beam('flat', x0, py + 1.05, z0, x1, py + 1.05, z1, 0.1, lin(0xe8e8e8)); bd.beam('flat', x0, py + 0.55, z0, x1, py + 0.55, z1, 0.06, lin(0xe8e8e8)); const n = Math.round(Math.hypot(x1 - x0, z1 - z0) / 3); for (let k = 0; k <= n; k++) bd.beam('flat', x0 + (x1 - x0) * k / n, py, z0 + (z1 - z0) * k / n, x0 + (x1 - x0) * k / n, py + 1.05, z0 + (z1 - z0) * k / n, 0.08, lin(0xe8e8e8)); G.col.addBox(Math.min(x0, x1) - 0.1, Math.min(z0, z1) - 0.1, Math.max(x0, x1) + 0.1, Math.max(z0, z1) + 0.1, 0, py + 1.15, { noCam: true }); };
  rail(-190, pz0, -62, pz0); rail(-190, pz1, -62, pz1); rail(-236, 922, -190, 922); rail(-236, 978, -190, 978); rail(-236, 922, -236, 978); rail(-190, 922, -190, pz0); rail(-190, pz1, -190, 978);
  for (let x = -180; x < -30; x += 24) { G.props.add('lampDeco', x, pz0 + 1.2, 0, 1, py); G.props.add('bench', x + 10, pz1 - 1.4, Math.PI, 1, py); }
  // stalls
  for (const [x, hex, name] of [[-150, 0xc83a32, 'DONUTS'], [-110, 0x2a6a8a, 'TICKETS'], [-78, 0xd8a028, 'EL REY TACOS']]) {
    const bd = B(x, 945);
    bd.box('flat', x - 3, py, pz0 + 0.6, x + 3, py + 3, pz0 + 4, { col: lin(hex, 1.3) }); bd.hip('flat', x - 3, pz0 + 0.6, x + 3, pz0 + 4, py + 3, 1, lin(0xf0f0e8, 1.3), 0.6);
    C.signQuad(bd, name, x, pz0 + 4, py + 2.1, 0, 1, 3.2, 0.06); G.col.addBox(x - 3, pz0 + 0.6, x + 3, pz0 + 4, 0, py + 3.5);
    G.props.addGlow(x, py + 2.6, pz0 + 5, 0xffe8c0, 5);
  }
  C.signQuad(B(-26, 950), 'AZURE PIER', -30, 950, py + 5.2, 1, 0, 12, 0);
  B(-30, 950).beam('flat', -30, py, pz0, -30, py + 8.4, pz0, 0.4, lin(0xe8e8e8)); B(-30, 950).beam('flat', -30, py, pz1, -30, py + 8.4, pz1, 0.4, lin(0xe8e8e8));
  B(-30, 950).box('nightglow', -30.2, py + 8.2, pz0, -29.8, py + 8.5, pz1, { col: [3, 0.6, 2.2] });
  ferris(-213, 950, py);
  // a drop tower at the end of the pier
  { const tx = -229, tzz = 970, bd = B(tx, tzz), tc = lin(0xd8d8d0, 1.3); for (const [ox, oz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) bd.beam('flat', tx + ox * 0.9, py, tzz + oz * 0.9, tx + ox * 0.6, py + 38, tzz + oz * 0.6, 0.18, tc); for (let y = py + 3; y < py + 38; y += 3) bd.box('flat', tx - 0.95, y, tzz - 0.95, tx + 0.95, y + 0.12, tzz + 0.95, { col: tc, noTop: true });
    bd.box('flat', tx - 2.2, py + 9, tzz - 2.2, tx + 2.2, py + 10.4, tzz + 2.2, { col: lin(0xc83a32, 1.3) }); for (let k = 0; k < 12; k++) G.props.addGlow(tx, py + 4 + k * 3, tzz + 1.0, k % 2 ? 0xff5ad0 : 0x5ad8ff, 3); world.beacons.push({ x: tx, y: py + 38.6, z: tzz }); G.col.addBox(tx - 1, tzz - 1, tx + 1, tzz + 1, 0, py + 38); }
  // ---- Cape Light (lighthouse) on a rock at the south-west corner
  const lx = -56, lz = 1893;
  platforms.push({ x0: lx - 12, x1: lx + 12, z0: lz - 12, z1: lz + 12, h: 0.8 });
  const lb = B(lx, lz);
  lb.cyl('concrete', lx, lz, 17, 15, -5, 0.8, 12, lin(0x8a8a84));
  lb.cyl('flat', lx, lz, 4.2, 2.9, 0.8, 26, 14, lin(0xf4f4f0, 1.3), 6, 6, false);
  lb.cyl('flat', lx, lz, 3.9, 3.6, 9, 14, 14, lin(0xc83a32, 1.3), 6, 6, false);
  lb.cyl('flat', lx, lz, 3.8, 3.8, 26, 26.5, 14, lin(0x2a2a2e)); lb.cyl('neon', lx, lz, 2.0, 2.0, 26.5, 29, 10, [3, 2.8, 2.2], 6, 6, false); lb.cyl('flat', lx, lz, 2.8, 0.2, 29, 31, 10, lin(0xc83a32, 1.3), 6, 6, false);
  G.col.addBox(lx - 3.4, lz - 3.4, lx + 3.4, lz + 3.4, 0, 30);
  world.lighthouse = { x: lx, y: 27.8, z: lz };
  world.buildingRects.push({ x0: lx - 3, z0: lz - 3, x1: lx + 3, z1: lz + 3, h: 30 });
}
function ferris(x, z, py) {
  const R = 24, ay = py + R + 4, bd = new Builder(), wh = lin(0xf0f0f0, 1.3), st = B(x, z);
  // supports
  for (const s of [-1, 1]) for (const fz of [-9, 9]) { st.beam('flat', x + s * 3.2, py, z + fz, x + s * 1.2, ay, z, 0.6, wh); }
  st.box('flat', x - 4.2, py, z - 11, x + 4.2, py + 0.8, z + 11, { col: lin(0x3a3e44) });
  G.col.addBox(x - 4.2, z - 11, x + 4.2, z + 11, 0, py + 1.5);
  // wheel in the Y-Z plane, centred on origin
  const N = 16;
  for (let k = 0; k < N; k++) {
    const a0 = k / N * TAU, a1 = (k + 1) / N * TAU;
    for (const s of [-1, 1]) {
      bd.beam('flat', s * 0.9, Math.cos(a0) * R, Math.sin(a0) * R, s * 0.9, Math.cos(a1) * R, Math.sin(a1) * R, 0.3, wh);
      bd.beam('flat', s * 0.9, 0, 0, s * 0.9, Math.cos(a0) * R, Math.sin(a0) * R, 0.14, wh);
      bd.beam('nightglow', s * 1.0, Math.cos(a0) * R * 0.25, Math.sin(a0) * R * 0.25, s * 1.0, Math.cos(a0) * R * 0.97, Math.sin(a0) * R * 0.97, 0.12, k % 2 ? [3, 0.5, 2.0] : [0.5, 2.4, 3]);
    }
    bd.beam('flat', -0.9, Math.cos(a0) * R, Math.sin(a0) * R, 0.9, Math.cos(a0) * R, Math.sin(a0) * R, 0.2, wh);
  }
  bd.cyl('flat', 0, 0, 1.4, 1.4, -0.2, 0.2, 10, wh);
  const g = new THREE.Group(); bd.build(C.MATS, g); g.position.set(x, ay, z); world.root.add(g);
  // gondolas stay upright
  const gg = new THREE.BoxGeometry(1.5, 1.7, 1.9); gg.translate(0, -1.3, 0);
  const cols = [0xc83a32, 0x2a6a8a, 0xd8a028, 0x2f8a52, 0x7a3a8a, 0xd86a28];
  const im = new THREE.InstancedMesh(gg, new THREE.MeshLambertMaterial(), N);
  const col = new THREE.Color();
  for (let k = 0; k < N; k++) im.setColorAt(k, col.setHex(cols[k % cols.length]));
  im.frustumCulled = false; world.root.add(im);
  const m = new THREE.Matrix4();
  world.updaters.push((dt, t) => {
    const ang = t * 0.11; g.rotation.x = ang;
    for (let k = 0; k < N; k++) { const a = k / N * TAU; const yy = Math.cos(a) * R, zz = Math.sin(a) * R; const c = Math.cos(ang), s = Math.sin(ang); m.makeTranslation(x, ay + yy * c - zz * s, z + yy * s + zz * c); im.setMatrixAt(k, m); }
    im.instanceMatrix.needsUpdate = true;
  });
  G.props.addGlow(x, ay, z, 0xff7ad8, 46);
  world.buildingRects.push({ x0: x - 2, z0: z - R, x1: x + 2, z1: z + R, h: 50 });
}

// ---------------------------------------------------------------- north hills, south promenade, east bank
function edges() {
  const r = new RNG(896);
  // south promenade
  for (let x = M.MAIN.x0; x < M.MAIN.x1; x += 100.75) {
    const x1 = Math.min(M.MAIN.x1, x + 100.75), bd = B((x + x1) / 2, 1915), cc = lin(0xb8b4ac, 1.2);
    const onBridge = x1 > M.BRIDGE_X - M.BRIDGE_HW && x < M.BRIDGE_X + M.BRIDGE_HW;
    if (!onBridge) {
      bd.flat('sidewalk', x, 1909, x1, 1921, CURB, 4);
      bd.quad('concrete', x1, 0, 1909, x, 0, 1909, x, CURB, 1909, x1, CURB, 1909, 0, 0, -1, 0, 0, 24, 0.04, 0.6, 0.6, 0.6);
      bd.box('concrete', x, CURB, 1920.4, x1, CURB + 1.0, 1921, { col: cc, tileW: 4, tileH: 4 });
      G.col.addBox(x, 1920.4, x1, 1921, 0, CURB + 1.05, { noCam: true });
      if (r.chance(0.8)) G.props.add('lampDeco', x + 30, 1919.4, 0); if (r.chance(0.6)) G.props.add('bench', x + 60, 1918.6, Math.PI);
    } else {
      // split around the bridge mouth
      const a = M.BRIDGE_X - M.BRIDGE_HW - 1, c = M.BRIDGE_X + M.BRIDGE_HW + 1;
      if (x < a) { bd.flat('sidewalk', x, 1909, a, 1921, CURB, 4); bd.box('concrete', x, CURB, 1920.4, a, CURB + 1.0, 1921, { col: cc, tileW: 4, tileH: 4 }); G.col.addBox(x, 1920.4, a, 1921, 0, CURB + 1.05, { noCam: true }); }
      if (x1 > c) { bd.flat('sidewalk', c, 1909, x1, 1921, CURB, 4); bd.box('concrete', c, CURB, 1920.4, x1, CURB + 1.0, 1921, { col: cc, tileW: 4, tileH: 4 }); G.col.addBox(c, 1920.4, x1, 1921, 0, CURB + 1.05, { noCam: true }); }
      bd.flat('asphalt', a, 1909, c, 1916, 0, 8);
    }
    bd.quad('concrete', x, -5, 1921, x1, -5, 1921, x1, CURB, 1921, x, CURB, 1921, 0, 0, 1, 0, 0, 24, 1.2, 0.5, 0.5, 0.5);
  }
  // north: sidewalk strip + hills
  const hc = (x, z) => { const n = Math.sin(x * 0.013) * Math.cos(z * 0.021 + x * 0.004) * 0.5 + 0.5; return [0.55 + n * 0.3, 0.75 + n * 0.25, 0.5 + n * 0.2]; };
  const zs = [-6, -10, -22, -40, -70, -110, -170, -260];
  const hy = (x, z) => { if (z >= -10) return CURB; const base = M.groundHeight(x, z); const far = clamp((-z - 40) / 100, 0, 1); return base * (0.6 + 0.4 * Math.sin(x * 0.006 + 1) * Math.sin(x * 0.0023)) * (1 - far * 0.35) + far * Math.sin(x * 0.02) * 6; };
  for (let x = -300; x < 2300; x += 65) {
    const x1 = x + 65, bd = B(clamp((x + x1) / 2, 0, 1999), 0);
    for (let k = 0; k < zs.length - 1; k++) {
      const za = zs[k], zb = zs[k + 1];
      if (k === 0) { if (x >= -24 && x < 2006) bd.flat('sidewalk', Math.max(x, -24), -10, Math.min(x1, 2006), -6, CURB, 4); continue; }
      const c = hc(x, za);
      bd.quad('grass', x, hy(x, za), za, x1, hy(x1, za), za, x1, hy(x1, zb), zb, x, hy(x, zb), zb, 0, 0.9, 0.4, x / 9, -za / 9, x1 / 9, -zb / 9, c[0], c[1], c[2]);
    }
  }
  B(1000, -6).quad('concrete', -9, 0, -6, 2006, 0, -6, 2006, CURB, -6, -9, CURB, -6, 0, 0, 1, 0, 0, 400, 0.04, 0.6, 0.6, 0.6);
  for (let k = 0; k < 420; k++) {
    const x = r.range(-200, 2200), z = -r.range(12, 140);
    G.props.add(r.pick(['pine', 'pine', 'oak', 'tree2', 'bush', 'cypress']), x, z, r.range(0, 6.28), r.range(0.9, 1.9), hy(x, z) - 0.2);
  }
  // a lane winding along the hillside, houses with lit windows either side of it
  // heights as the terrain quads above actually draw them (two triangles per cell), so nothing sinks into the hillside
  const terrY = (x, z) => { const x0 = -300 + 65 * Math.floor((x + 300) / 65), x1 = x0 + 65; let k = 1; while (k < zs.length - 2 && z < zs[k + 1]) k++; const za = zs[k], zb = zs[k + 1], u = (x - x0) / 65, v = clamp((z - za) / (zb - za), 0, 1); const ya = hy(x0, za), yb = hy(x1, za), yc = hy(x1, zb), yd = hy(x0, zb); return u >= v ? ya + u * (yb - ya) + v * (yc - yb) : ya + v * (yd - ya) + u * (yc - yd); };
  { const lane = (x) => -78 + 26 * Math.sin(x / 170) + 8 * Math.sin(x / 47), r5 = new RNG(8970), hy = terrY;
    for (let x = -180; x < 2180; x += 6) { const z0 = lane(x), z1 = lane(x + 6), bd = B(clamp(x + 3, 0, 1999), 0), hw = 3.2, e = 0.22; bd.quad('asphaltOv', x, hy(x, z0 + hw) + e, z0 + hw, x + 6, hy(x + 6, z1 + hw) + e, z1 + hw, x + 6, hy(x + 6, z1 - hw) + e, z1 - hw, x, hy(x, z0 - hw) + e, z0 - hw, 0, 1, 0, x / 8, (z0 + hw) / 8, (x + 6) / 8, (z0 - hw) / 8, 0.8, 0.8, 0.8); if (Math.round(x / 6) % 10 === 0) G.props.addGlow(x, hy(x, z0) + 6, z0 + 3.6, 0xffc98a, 6); }
    for (let k = 0; k < 34; k++) { const x = r5.range(-150, 2150), side = r5.sign(), zc = lane(x) + side * r5.range(14, 24), y = hy(x, zc), w = r5.range(9, 14), d = r5.range(8, 11);
      const hh = r5.chance(0.5) ? 6.6 : 3.6, hb = B(clamp(x, 0, 1999), 0);
      C.building({ x0: x - w / 2, z0: zc - d / 2, x1: x + w / 2, z1: zc + d / 2, y0: y - 0.6, h: hh, style: 'house', r: r5, roof: false, rect: false, collide: false, dress: false });
      hb.hip('shingle', x - w / 2, zc - d / 2, x + w / 2, zc + d / 2, y - 0.6 + hh, 2.0, lin(r5.pick([0x5a3a30, 0x3a3a40, 0x6a4a3a, 0x7a3a2a]), 1.5)); G.props.addGlow(x, y + 2.2, zc + side * -(d / 2 + 0.8), 0xffdca0, 3); }
  }
  // radio mast on the ridge
  const tx = 1120, tz = -92, ty = hy(tx, tz), tb = B(tx, 0), rc = lin(0xd83a2a, 1.3), wcol = lin(0xf0f0f0, 1.3);
  for (let s = 0; s < 8; s++) { const y0 = ty + s * 9, w0 = 3.2 - s * 0.36, w1 = 3.2 - (s + 1) * 0.36, c = s % 2 ? wcol : rc; for (const [ax, az] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) tb.beam('flat', tx + ax * w0, y0, tz + az * w0, tx + ax * w1, y0 + 9, tz + az * w1, 0.3, c); tb.beam('flat', tx - w0, y0, tz - w0, tx + w1, y0 + 9, tz + w1, 0.16, c); tb.beam('flat', tx + w0, y0, tz - w0, tx - w1, y0 + 9, tz + w1, 0.16, c); }
  world.beacons.push({ x: tx, y: ty + 73, z: tz, big: true }); world.beacons.push({ x: tx, y: ty + 37, z: tz });
  // east bank north of the port
  for (let z = -6; z < 500; z += 101.2) {
    const z1 = Math.min(500, z + 101.2), bd = B(2020, (z + z1) / 2);
    bd.flat('grass', 2006, z, 2016, z1, CURB, 5);
    bd.quad('grass', 2016, CURB, z1, 2062, -4.4, z1, 2062, -4.4, z, 2016, CURB, z, 0.1, 0.99, 0, 0, 0, 5, 12);
    bd.quad('concrete', 2006, 0, z, 2006, 0, z1, 2006, CURB, z1, 2006, CURB, z, -1, 0, 0, 0, 0, 24, 0.04, 0.6, 0.6, 0.6);
    for (let k = 0; k < 4; k++) G.props.add(r.pick(['tree', 'tree2', 'bush']), 2011 + r.range(-2, 3), r.range(z + 4, z1 - 4), r.range(0, 6), r.range(0.9, 1.3));
  }
  // invisible limits of the world
  const BD = M.BOUNDS;
  G.col.addBox(BD.x0, -50, BD.x1, -46, -10, 300, { noCam: true });
  G.col.addBox(BD.x0 - 4, BD.z0, BD.x0, BD.z1, -10, 300, { noCam: true });
  G.col.addBox(BD.x1, BD.z0, BD.x1 + 4, BD.z1, -10, 300, { noCam: true });
  G.col.addBox(BD.x0, BD.z1, BD.x1, BD.z1 + 4, -10, 300, { noCam: true });
  // sailboats off the beach
  for (const [bx, bz, yaw] of [[-150, 420, 0.4], [-175, 700, 2.2], [-140, 1240, 1.1], [-190, 1500, 3.6], [-120, 1720, 5.0], [1010, 2040, 1.9], [1620, 2060, 0.3]]) boat(bx, bz, yaw, r);
}
function boat(x, z, yaw, r) {
  const bd = new Builder(), wh = lin(0xf4f4f0, 1.3), y = M.WATER_Y;
  bd.rbox('flat', 0, 0, 1.5, 4.2, y - 0.3, y + 0.9, 0, wh);
  bd.tri('flat', -1.5, y + 0.9, 4.2, 1.5, y + 0.9, 4.2, 0, y + 0.9, 7, 0, 1, 0, wh[0], wh[1], wh[2]);
  bd.tri('flat2', -1.5, y - 0.3, 4.2, 0, y + 0.9, 7, -1.5, y + 0.9, 4.2, -1, 0, 0.3, wh[0], wh[1], wh[2]); bd.tri('flat2', 1.5, y - 0.3, 4.2, 1.5, y + 0.9, 4.2, 0, y + 0.9, 7, 1, 0, 0.3, wh[0], wh[1], wh[2]);
  bd.rbox('flat', 0, -1, 1.1, 1.8, y + 0.9, y + 1.7, 0, lin(r.pick([0x2a4a7a, 0xf0f0f0, 0x7a2a22])));
  bd.beam('flat', 0, y + 0.9, 1, 0, y + 12, 1, 0.14, lin(0xd0d0d0));
  bd.tri('flat2', 0, y + 2.2, 0.9, 0, y + 11.6, 1, 0, y + 2.2, -3.6, 1, 0, 0, wh[0], wh[1], wh[2]);
  bd.tri('flat2', 0, y + 2.0, 1.2, 0, y + 2.0, 6.4, 0, y + 10.5, 1.1, 1, 0, 0, wh[0], wh[1], wh[2]);
  const g = new THREE.Group(); bd.build(C.MATS, g); g.position.set(x, 0, z); g.rotation.y = yaw; world.root.add(g);
  const ph = r.range(0, 6);
  world.updaters.push((dt, t) => { g.position.y = Math.sin(t * 0.9 + ph) * 0.12; g.rotation.z = Math.sin(t * 0.7 + ph) * 0.04; g.rotation.x = Math.sin(t * 0.5 + ph * 2) * 0.02; });
}

// A drivable stunt ramp. axis 'x'|'z', dir = travel direction (+1/-1)
function addRamp(x, z, axis, dir, h = 2.2, len = 10, w = 5) {
  const base = M.groundHeight(x, z);
  const x0 = axis === 'x' ? x - len / 2 : x - w / 2, x1 = axis === 'x' ? x + len / 2 : x + w / 2;
  const z0 = axis === 'x' ? z - w / 2 : z - len / 2, z1 = axis === 'x' ? z + w / 2 : z + len / 2;
  const rmp = { x0, x1, z0, z1, axis, dir, h, base };
  const bd = B(x, z), c = lin(0xd8a028, 1.3), d = lin(0x2a2a2e);
  const hy = (px, pz) => { let t = axis === 'x' ? (px - x0) / (x1 - x0) : (pz - z0) / (z1 - z0); if (dir < 0) t = 1 - t; return base + t * h; };
  bd.quad('wood', x0, hy(x0, z1), z1, x1, hy(x1, z1), z1, x1, hy(x1, z0), z0, x0, hy(x0, z0), z0, 0, 1, 0, 0, 0, 2, 1, 1.3, 1.1, 0.8);
  const corners = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
  for (let k = 0; k < 4; k++) {
    const [ax, az] = corners[k], [bx, bz] = corners[(k + 1) % 4], ya = hy(ax, az), yb = hy(bx, bz);
    if (ya <= base + 0.01 && yb <= base + 0.01) continue;
    const col = (ya > base + 0.01 && yb > base + 0.01) ? d : c;
    bd.quad('flat2', ax, base, az, bx, base, bz, bx, yb, bz, ax, ya, az, 0, 0, 1, 0, 0, 1, 1, col[0], col[1], col[2]);
  }
  M.ramps.push(rmp);
  world.stuntRamps.push({ x, z, axis, dir, done: false, id: world.stuntRamps.length });
}

// ---------------------------------------------------------------- distant skyline
// Cities, suburbs and mountains beyond the play area: one mesh of plain boxes and ridge curtains whose vertices are pulled in
// along the view ray to just inside the far plane (so they draw on every quality preset without changing what is on screen).
// The shader hazes them into the horizon by day and strings them with window lights and beacons at night.
const SKY_VS = /* glsl */`
uniform float uFar; attribute vec4 aB; varying vec4 vB; varying float vD; varying float vY;
void main() {
  vB = aB; vY = position.y;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float d = length(mv.xyz); vD = d;
  float tgt = aB.w > 0.5 ? uFar * min(0.993, 0.972 + 0.006 * aB.w) : uFar * (0.9 + 0.065 * clamp((d - 600.0) / 6000.0, 0.0, 1.0));
  if (d > tgt) mv.xyz *= tgt / d;
  gl_Position = projectionMatrix * mv;
}`;
const SKY_FS = /* glsl */`
uniform vec3 uSkyH; uniform float uNight; uniform float uDayK;
varying vec4 vB; varying float vD; varying float vY;
float h2(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
void main() {
  float seed = vB.x, kind = vB.w; vec2 uv = vB.yz;
  float haze = clamp(0.42 + 0.4 * smoothstep(900.0, 7000.0, vD) + 0.25 * (1.0 - smoothstep(0.0, 60.0, vY)), 0.0, 0.93);
  vec3 base = kind > 0.5 ? mix(vec3(0.20, 0.26, 0.24), vec3(0.42, 0.44, 0.48), smoothstep(80.0, 500.0, vY)) : mix(vec3(0.36, 0.40, 0.47), vec3(0.62, 0.62, 0.62), h2(vec2(seed, 1.0)));
  base *= uDayK * 0.9 + 0.08;
  vec3 col = mix(base, uSkyH, haze * (1.0 - 0.8 * uNight));
  if (kind < 0.5 && uv.y >= 0.0) {
    vec2 c = floor(uv / vec2(3.2, 3.6)); vec2 f = fract(uv / vec2(3.2, 3.6));
    float win = step(0.25, f.x) * step(f.x, 0.8) * step(0.3, f.y) * step(f.y, 0.8);
    float lit = step(h2(c + seed * 17.0), 0.06 + 0.3 * h2(vec2(c.y, seed))) * win;
    vec3 wc = mix(vec3(1.0, 0.78, 0.48), vec3(0.75, 0.85, 1.0), step(0.75, h2(c + seed)));
    col += wc * lit * smoothstep(0.15, 0.7, uNight) * (1.0 - haze * 0.55) * 0.9;
    col += vec3(0.04, 0.05, 0.06) * win * uDayK * (1.0 - haze);
  }
  if (kind > 0.5 && uNight > 0.1) { vec2 c = floor(vec2(uv.x / 9.0, vY / 6.0)); float l = step(0.985, h2(c + 3.1)) * step(vY, 140.0); col += vec3(1.0, 0.8, 0.5) * l * uNight * 0.7; }
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor = vec4(col, 1.0);
}`;
function skyline() {
  const r = new RNG(4242), pos = [], aux = [], idx = [];
  const quad = (a, b, c, d, A, Bq, Cq, Dq) => { const v = pos.length / 3; pos.push(...a, ...b, ...c, ...d); aux.push(...A, ...Bq, ...Cq, ...Dq); idx.push(v, v + 1, v + 2, v, v + 2, v + 3); };
  const queue = [];
  const bld = (cx, cz, hw, hd, h, seed) => queue.push([cx, cz, hw, hd, h, seed]);
  const bldNow = (cx, cz, hw, hd, h, seed) => {
    const x0 = cx - hw, x1 = cx + hw, z0 = cz - hd, z1 = cz + hd;
    for (const [ax, az, bx, bz] of [[x0, z1, x1, z1], [x1, z1, x1, z0], [x1, z0, x0, z0], [x0, z0, x0, z1]]) { const L = Math.hypot(bx - ax, bz - az); quad([ax, 0, az], [bx, 0, bz], [bx, h, bz], [ax, h, az], [seed, 0, 0, 0], [seed, L, 0, 0], [seed, L, h, 0], [seed, 0, h, 0]); }
    quad([x0, h, z1], [x1, h, z1], [x1, h, z0], [x0, h, z0], [seed, 0, -1, 0], [seed, 0, -1, 0], [seed, 0, -1, 0], [seed, 0, -1, 0]);
    if (h > 90 && r.chance(0.5)) beacons.push({ x: cx, y: h + 4, z: cz });
  };
  const beacons = [];
  // a town around (cx, cz): low blocks out to radius R, a cluster of towers in the middle
  const town = (cx, cz, R, n, tall, sx = 1, sz = 1) => { for (let i = 0; i < n; i++) { const a = r.next() * TAU, d = Math.sqrt(r.next()) * R, x = cx + Math.cos(a) * d * sx, z = cz + Math.sin(a) * d * sz, core = 1 - d / R, h = Math.max(6, (8 + r.next() * 22) * (1 + core * core * tall * r.next())); bld(x, z, r.range(6, 18) * (h > 60 ? 0.8 : 1), r.range(6, 18), h, r.next() * 200); } };
  town(3300, 900, 700, 170, 9, 0.6, 1.4);   // East Bay, across the water
  town(3100, -500, 500, 70, 3);
  town(900, -1500, 1400, 160, 1.5, 1.3, 0.4); // the valley north of the ridge
  town(1500, 3500, 900, 90, 2, 1.2, 0.5);   // the south shore beyond the airport
  town(-200, 3300, 500, 40, 1);
  // mountain ridges: curtains with jagged tops
  const ridge = (ax, az, bx, bz, n, hmin, hmax, seed, layer) => { let prev = null; for (let k = 0; k <= n; k++) { const t = k / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t, h = hmin + (hmax - hmin) * (0.5 + 0.5 * Math.sin(t * 9.0 + seed) * Math.sin(t * 3.7 + seed * 2.0)) * (0.7 + 0.3 * r.next()); if (prev) { const L = Math.hypot(x - prev.x, z - prev.z); quad([prev.x, 0, prev.z], [x, 0, z], [x, h, z], [prev.x, prev.h, prev.z], [seed, prev.u, 0, layer], [seed, prev.u + L, 0, layer], [seed, prev.u + L, h, layer], [seed, prev.u, prev.h, layer]); prev = { x, z, h, u: prev.u + L }; } else prev = { x, z, h, u: 0 }; } };
  // far to near: ridges first, then the buildings by distance from the middle of the city
  ridge(-3500, -3200, 4300, -3500, 60, 180, 620, 1.3, 3); ridge(4700, -2600, 4400, 4200, 50, 120, 420, 2.7, 2); ridge(-2600, 4800, 4200, 5200, 40, 80, 300, 4.1, 2);
  ridge(-1800, -2200, 3600, -2400, 40, 60, 220, 3.3, 1);
  queue.sort((a, b2) => Math.hypot(b2[0] - 1000, b2[1] - 950) - Math.hypot(a[0] - 1000, a[1] - 950));
  for (const q of queue) bldNow(...q);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aB', new THREE.Float32BufferAttribute(aux, 4)); g.setIndex(idx);
  const mat = new THREE.ShaderMaterial({ uniforms: { uFar: { value: G.camera ? G.camera.far : 2000 }, uSkyH: FX.uSkyH, uNight: FX.uNight, uDayK: FX.uDayK }, vertexShader: SKY_VS, fragmentShader: SKY_FS, side: THREE.DoubleSide, fog: false, depthWrite: false });
  const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.renderOrder = -5; m.name = 'skyline'; m.matrixAutoUpdate = false;
  world.root.add(m); world.skyline = m;
  // beacons on the tall ones, pulled in the same way (as points)
  const bp = new THREE.BufferGeometry(); bp.setAttribute('position', new THREE.Float32BufferAttribute(beacons.flatMap((b) => [b.x, b.y, b.z]), 3));
  const bmat = new THREE.ShaderMaterial({ uniforms: { uFar: mat.uniforms.uFar, uNight: FX.uNight, uT: { value: 0 } }, vertexShader: 'uniform float uFar; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); float d = length(mv.xyz); float tgt = uFar * 0.9; if (d > tgt) mv.xyz *= tgt / d; gl_Position = projectionMatrix * mv; gl_PointSize = 3.0; }', fragmentShader: 'uniform float uNight; uniform float uT; void main(){ float b = step(0.5, fract(uT * 0.6)); gl_FragColor = vec4(vec3(1.0, 0.12, 0.08) * (0.3 + 0.7 * b) * smoothstep(0.1, 0.6, uNight) * 2.0, 1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}', depthWrite: false, transparent: true, blending: THREE.AdditiveBlending });
  const pts = new THREE.Points(bp, bmat); pts.frustumCulled = false; pts.renderOrder = -4; world.root.add(pts);
  world.updaters.push((dt, t) => { const vis = !(G.sky && G.sky.interior); m.visible = vis; pts.visible = vis; if (G.camera) mat.uniforms.uFar.value = G.camera.far; bmat.uniforms.uT.value = t; });
}

export function buildLandmarks(ctx) {
  C = ctx; B = ctx.B; lin = ctx.lin; world = ctx.world;
  world.updaters = []; world.stuntRamps = [];
  meridian(); cityhall(); park(); estate(); arena(); port(); plant(); bridge(); airport(); coast(); edges(); skyline();
  // more stunt ramps around town
  addRamp(-44, 600, 'z', 1, 2.2); addRamp(-44, 1400, 'z', -1, 2.2);
  addRamp(2040, 1560, 'z', 1, 2.4); addRamp(1250, 1915, 'x', 1, 2.6, 10, 4.5);
  addRamp(POI.arena.block.x0 + 30, POI.arena.block.z1 - 44, 'x', 1, 2.2);
  addRamp(POI.yard.clear.x - 34, POI.yard.clear.z + 20, 'x', 1, 2.0);
}
