// Building interiors that are not shops: apartment blocks (lobby with mailboxes, the stairs and elevator, a corridor of
// numbered doors on the floor you pick, and the flat behind one of them), suburban houses (living room, kitchen, dining
// table, bedrooms, bathroom and the garage with a car in it), warehouses (racking, a forklift, a container, the office
// with its safe), and the civic buildings: a church, a fire station and a parking garage. One building exists at a time,
// generated when you walk in (deterministic for the door, the floor and the flat) and torn down when you leave. They are
// built at x 16000-22000, baked into pooled buffers like the shops, lit by baked light pools and three real-time lights.
import * as THREE from 'three';
import { G } from '../g.js';
import { Builder, lin, WHITE } from './geo.js';
import { RNG } from '../util.js';
import { ShopInterior, tessellateGen, bakeLightGen } from './shopint.js';
import { xformBuilder, xformData, colBox } from './inworld.js';
import { UV } from './shopatlas.js';
import { VUV } from './venueatlas.js';

export const BX = 16500, BZ = 600;
const C = (hex, m = 1.15) => (Array.isArray(hex) ? hex : lin(hex, m));
const TAU = Math.PI * 2;
let B = null, COLS = null, R = null, BL = null, L = null, XF = null;
const inBX = (x, z) => x > BX - 60 && x < BX + 200 && z > BZ - 60 && z < BZ + 200; // a point in the source window
const X = (x) => BX + x, Z = (z) => BZ + z;
// ---- builder helpers in the building's local frame
function box(mat, x0, y0, z0, x1, y1, z1, col, o = {}) { if (x1 < x0) { const t = x0; x0 = x1; x1 = t; } if (z1 < z0) { const t = z0; z0 = z1; z1 = t; } B.box(mat, X(x0), y0, Z(z0), X(x1), y1, Z(z1), { col: C(col), tileW: o.tw || 2, tileH: o.th || 2, noTop: o.noTop, sides: o.sides, bottom: o.bottom }); }
function col(x0, z0, x1, z1, y0 = 0, y1 = 2.5, flags = null) { const a = X(Math.min(x0, x1)), c = Z(Math.min(z0, z1)), b2 = X(Math.max(x0, x1)), d = Z(Math.max(z0, z1)); const b = XF ? colBox(XF, a, c, b2, d, y0, y1, flags || { noCam: y1 < 1.7 }) : G.col.addBox(a, c, b2, d, y0, y1, flags || { noCam: y1 < 1.7 }); COLS.push(b); return b; }
function solid(x0, y0, z0, x1, y1, z1, hex, mat = 'flat', o = {}) { box(mat, x0, y0, z0, x1, y1, z1, hex, o); if (o.collide !== false) col(x0, z0, x1, z1, y0, y1); }
function deco(x0, y0, z0, x1, y1, z1, hex, mat = 'flat', o = {}) { box(mat, x0, y0, z0, x1, y1, z1, hex, o); }
function cyl(mat, x, z, r0, r1, y0, y1, n, hex, cap = true) { B.cyl(mat, X(x), Z(z), r0, r1, y0, y1, n, C(hex), 6, 6, cap); }
function wq(mat, axis, a0, a1, y0, y1, at, n, uv, c = WHITE) { const u = uv || [0, 0, 1, 1]; if (axis === 'x') { const z = Z(at), a = X(a0), b = X(a1); if (n > 0) B.quad(mat, a, y0, z, b, y0, z, b, y1, z, a, y1, z, 0, 0, 1, u[0], u[1], u[2], u[3], c[0], c[1], c[2]); else B.quad(mat, b, y0, z, a, y0, z, a, y1, z, b, y1, z, 0, 0, -1, u[0], u[1], u[2], u[3], c[0], c[1], c[2]); } else { const x = X(at), a = Z(a0), b = Z(a1); if (n > 0) B.quad(mat, x, y0, b, x, y0, a, x, y1, a, x, y1, b, 1, 0, 0, u[0], u[1], u[2], u[3], c[0], c[1], c[2]); else B.quad(mat, x, y0, a, x, y0, b, x, y1, b, x, y1, a, -1, 0, 0, u[0], u[1], u[2], u[3], c[0], c[1], c[2]); } }
function wbox(axis, a0, a1, y0, y1, at, n, d, hex, mat = 'flat', o = {}) { const p0 = at, p1 = at + n * d; if (axis === 'x') (o.collide === false ? deco : solid)(a0, y0, Math.min(p0, p1), a1, y1, Math.max(p0, p1), hex, mat, o); else (o.collide === false ? deco : solid)(Math.min(p0, p1), y0, a0, Math.max(p0, p1), y1, a1, hex, mat, o); }
function light(x, y, z, rgb, k = 0.45, rad = 3.2) { BL.push([X(x), y, Z(z), rgb, k, rad]); }
function lampPanel(x, z, H, rgb = [0.95, 0.96, 1]) { B.quad('neon', X(x - 0.5), H - 0.02, Z(z - 0.2), X(x + 0.5), H - 0.02, Z(z - 0.2), X(x + 0.5), H - 0.02, Z(z + 0.2), X(x - 0.5), H - 0.02, Z(z + 0.2), 0, -1, 0, 0, 0, 1, 1, rgb[0] * 0.8, rgb[1] * 0.8, rgb[2] * 0.8); light(x, H - 0.6, z, rgb, 0.5, 3.6); }
function bulb(x, z, H, rgb = [1, 0.85, 0.6]) { deco(x - 0.005, H - 0.5, z - 0.005, x + 0.005, H, z + 0.005, 0x101010); cyl('neon', x, z, 0.06, 0.05, H - 0.62, H - 0.5, 8, [rgb[0] * 2, rgb[1] * 1.8, rgb[2] * 1.4]); light(x, H - 0.7, z, rgb, 0.45, 3); }
function shade(x, z, H, rgb = [1, 0.82, 0.6], hex = 0xe8dcc0) { deco(x - 0.005, H - 0.6, z - 0.005, x + 0.005, H, z + 0.005, 0x101010); cyl('flat', x, z, 0.28, 0.18, H - 0.85, H - 0.6, 10, hex, false); cyl('neon', x, z, 0.2, 0.2, H - 0.86, H - 0.85, 8, [rgb[0] * 1.6, rgb[1] * 1.4, rgb[2]]); light(x, H - 1.0, z, rgb, 0.5, 3.4); }
function windowView(axis, a0, a1, y0, y1, at, n, frame = 0xe8e4dc) { wq('winview', axis, a0, a1, y0, y1, at + n * 0.01, n, [(a0 + R.next() * 8) / 30, 0.25 + y0 * 0.12, (a1 + R.next() * 8) / 30, 0.25 + y1 * 0.12]); wbox(axis, a0 - 0.07, a1 + 0.07, y0 - 0.08, y0, at, n, 0.14, frame, 'flat', { collide: false }); wbox(axis, a0 - 0.07, a1 + 0.07, y1, y1 + 0.07, at, n, 0.06, frame, 'flat', { collide: false }); for (const u of [a0 - 0.04, a1 - 0.03, (a0 + a1) / 2 - 0.025]) wbox(axis, u, u + 0.06, y0, y1, at, n, 0.06, frame, 'flat', { collide: false }); light(axis === 'x' ? (a0 + a1) / 2 : at + n * 0.8, (y0 + y1) / 2, axis === 'x' ? at + n * 0.8 : (a0 + a1) / 2, [0.75, 0.82, 0.95], 0.3, 2.4); }
function doorLeaf(axis, a0, a1, at, n, hex = 0x5a3a24, h = 2.15) { wbox(axis, a0 - 0.07, a1 + 0.07, 0, h + 0.07, at, n, 0.03, 0xe8e0d0, 'flat', { collide: false }); wbox(axis, a0, a1, 0, h, at, n, 0.05, hex, 'wood', { collide: false }); wbox(axis, a1 - 0.14, a1 - 0.08, 0.98, 1.06, at + n * 0.05, n, 0.04, [0.85, 0.8, 0.6], 'shiny', { collide: false }); }
function plateNum(axis, a, at, n, y, num) { const s = String(num), w = 0.07; wbox(axis, a - s.length * w / 2 - 0.03, a + s.length * w / 2 + 0.03, y - 0.06, y + 0.06, at, n, 0.012, 0xc8a050, 'shiny', { collide: false }); for (let i = 0; i < s.length; i++) { const u = a - s.length * w / 2 + i * w; wq('venueAtlas', axis, u, u + w, y - 0.045, y + 0.045, at + n * 0.016, n, VUV['d' + s[i]]); } }
function chair(x, z, yaw, hex = 0x5a3a22) { const s = Math.sin(yaw), c = Math.cos(yaw); B.rbox('flat', X(x), Z(z), 0.22, 0.21, 0.42, 0.47, yaw, C(hex)); B.rbox('flat', X(x - s * 0.2), Z(z - c * 0.2), 0.21, 0.025, 0.47, 0.93, yaw, C(hex)); for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) B.cyl('flat', X(x + a * 0.17 * c + b * 0.17 * s), Z(z - a * 0.17 * s + b * 0.17 * c), 0.02, 0.02, 0, 0.42, 4, C(0x2a2a2e), 6, 6, false); }
function sofa(x, z, axis, len, n, hex) { const d = 0.85, a0 = (axis === 'x' ? x : z) - len / 2, a1 = a0 + len, u = axis === 'x' ? z : x; const p = (b0, b1, u0, u1, y0, y1) => axis === 'x' ? deco(b0, y0, Math.min(u0, u1), b1, y1, Math.max(u0, u1), hex) : deco(Math.min(u0, u1), y0, b0, Math.max(u0, u1), y1, b1, hex); p(a0, a1, u - n * d / 2, u + n * d / 2, 0.08, 0.45); p(a0, a1, u - n * d / 2, u - n * (d / 2 - 0.22), 0.45, 0.92); p(a0, a0 + 0.18, u - n * d / 2, u + n * d / 2, 0.45, 0.66); p(a1 - 0.18, a1, u - n * d / 2, u + n * d / 2, 0.45, 0.66); if (axis === 'x') col(a0, u - d / 2, a1, u + d / 2, 0, 0.9); else col(u - d / 2, a0, u + d / 2, a1, 0, 0.9); return axis === 'x' ? { x: X(x), z: Z(u - n * 0.05), yaw: n > 0 ? 0 : Math.PI } : { x: X(u - n * 0.05), z: Z(z), yaw: n > 0 ? Math.PI / 2 : -Math.PI / 2 }; }
function bed(x0, z0, x1, z1, headN, sheet, blanket, frame = 0x3a2a1a) { // head against the wall on the -z side when headN > 0
  solid(x0, 0, z0, x1, 0.45, z1, frame, 'wood'); deco(x0 + 0.05, 0.45, z0 + 0.05, x1 - 0.05, 0.58, z1 - 0.05, sheet); const hz = headN > 0 ? z0 : z1;
  deco(x0 + 0.04, 0.5, headN > 0 ? z0 + 0.6 : z0 + 0.05, x1 - 0.04, 0.64, headN > 0 ? z1 - 0.05 : z1 - 0.6, blanket);
  for (const e of (x1 - x0 > 1.2 ? [0.3, 0.7] : [0.5])) { const px = x0 + (x1 - x0) * e; deco(px - 0.28, 0.58, headN > 0 ? z0 + 0.12 : z1 - 0.48, px + 0.28, 0.7, headN > 0 ? z0 + 0.48 : z1 - 0.12, 0xf4f2ec); }
  deco(x0 - 0.02, 0, hz - (headN > 0 ? 0.08 : -0.0), x1 + 0.02, 1.15, hz + (headN > 0 ? 0.0 : 0.08), frame, 'wood');
  return { x: X((x0 + x1) / 2), z: Z((z0 + z1) / 2 + (headN > 0 ? 0.15 : -0.15)), y: 0.62, yaw: headN > 0 ? 0 : Math.PI };
}
function rug(x0, z0, x1, z1, hex, border) { B.flat('paint', X(x0), Z(z0), X(x1), Z(z1), 0.008, 1, C(hex, 1)); if (border) B.flat('paint', X(x0 + 0.15), Z(z0 + 0.15), X(x1 - 0.15), Z(z1 - 0.15), 0.01, 1, C(border, 1)); }
function plant(x, z, s = 1) { cyl('flat', x, z, 0.18 * s, 0.14 * s, 0, 0.38 * s, 8, 0x8a5a3a); for (let k = 0; k < 5; k++) { const a = k * 1.26 + s, r = 0.1 * s; deco(x + Math.cos(a) * r - 0.09 * s, 0.38 * s, z + Math.sin(a) * r - 0.09 * s, x + Math.cos(a) * r + 0.09 * s, (0.75 + (k % 3) * 0.2) * s, z + Math.sin(a) * r + 0.09 * s, k % 2 ? 0x3a7a3a : 0x2f6a2a); } col(x - 0.2 * s, z - 0.2 * s, x + 0.2 * s, z + 0.2 * s, 0, 0.8 * s); }
function tv(axis, a, at, n, y = 0.55) { wbox(axis, a - 0.75, a + 0.75, 0, y, at, n, 0.45, 0x2a2420, 'wood'); wbox(axis, a - 0.6, a + 0.6, y + 0.05, y + 0.75, at, n, 0.06, 0x101014, 'flat', { collide: false }); wq('venueGlow', axis, a - 0.56, a + 0.56, y + 0.08, y + 0.72, at + n * 0.065, n, VUV[R.pick(['film0', 'film1', 'ar_race'])], [0.7, 0.7, 0.75]); light(axis === 'x' ? a : at + n * 0.8, y + 0.4, axis === 'x' ? at + n * 0.8 : a, [0.5, 0.6, 0.9], 0.25, 1.8); return axis === 'x' ? { x: X(a), z: Z(at + n * 0.9) } : { x: X(at + n * 0.9), z: Z(a) }; }
function kitchen(axis, a0, a1, at, n) { wbox(axis, a0, a1, 0, 0.9, at, n, 0.62, 0xe8e4dc); wbox(axis, a0 - 0.02, a1 + 0.02, 0.9, 0.94, at, n, 0.65, 0x3a3a3c, 'flat', { collide: false }); wbox(axis, a0, a1, 1.45, 2.15, at, n, 0.35, 0xe8e4dc, 'flat', { collide: false }); const len = a1 - a0, sk = a0 + len * 0.35, st = a0 + len * 0.72; wbox(axis, sk - 0.3, sk + 0.3, 0.88, 0.95, at + n * 0.1, n, 0.42, [0.75, 0.77, 0.8], 'shiny', { collide: false }); wbox(axis, st - 0.32, st + 0.32, 0.94, 0.96, at + n * 0.05, n, 0.52, 0x101012, 'flat', { collide: false }); for (const e of [-0.15, 0.15]) for (const f of [0.2, 0.42]) { const u = st + e; if (axis === 'x') cyl('flat', u, at + n * f, 0.08, 0.08, 0.96, 0.965, 8, 0x2a2a2e); else cyl('flat', at + n * f, u, 0.08, 0.08, 0.96, 0.965, 8, 0x2a2a2e); } if (len > 2.6) { const fr = a1 - 0.45; wbox(axis, fr - 0.4, fr + 0.4, 0, 1.9, at, n, 0.7, 0xe8e8e4, 'flat'); } return { sink: axis === 'x' ? { x: X(sk), z: Z(at + n * 1.0) } : { x: X(at + n * 1.0), z: Z(sk) }, stove: axis === 'x' ? { x: X(st), z: Z(at + n * 1.0) } : { x: X(at + n * 1.0), z: Z(st) } }; }
function shelfRow(axis, a0, a1, at, n, h, fam, levels = 4, hex = 0x5a3a24) { wbox(axis, a0, a1, 0, h, at, n, 0.36, hex, 'wood'); for (let i = 1; i < levels; i++) { const y = h * i / levels; wq('shopAtlas', axis, a0 + 0.04, a1 - 0.04, y - h / levels + 0.06, y - 0.02, at + n * 0.365, n, UV[fam + (R.int(0, 1) ? '' : '')] || UV[R.pick(Object.keys(UV).filter((k) => k.startsWith(fam)))] || UV.cork); } }
function picture(axis, a0, a1, y0, y1, at, n, uv) { wbox(axis, a0 - 0.04, a1 + 0.04, y0 - 0.04, y1 + 0.04, at, n, 0.025, 0x1c1814, 'flat', { collide: false }); wq(uv === UV.photo || uv === UV.mirror || uv === UV.poster ? 'shopAtlas' : 'venueAtlas', axis, a0, a1, y0, y1, at + n * 0.03, n, uv); }
// a closed room: floor, ceiling, walls with door gaps. doors: [{side:'n'|'s'|'e'|'w', a0, a1, h}]
function room(x0, z0, x1, z1, H, o = {}) {
  const fm = o.floor || 'iwood', t = 0.18, wc = o.wall ?? 0xe8e4dc, wm = o.wallMat || 'iplaster';
  B.flat(fm, X(x0), Z(z0), X(x1), Z(z1), 0, fm.startsWith('i') ? 3 : 4, C(o.floorCol ?? 0xc8b8a0, 1.2));
  B.quad('flat', X(x0), H, Z(z0), X(x1), H, Z(z0), X(x1), H, Z(z1), X(x0), H, Z(z1), 0, -1, 0, 0, 0, 1, 1, ...C(o.ceil ?? 0xf0eee8, 0.95));
  col(x0, z0, x1, z1, H, H + 1);
  const side = (s, a0, a1, at, axis, n) => { const gaps = (o.doors || []).filter((d) => d.side === s).sort((p, q) => p.a0 - q.a0); let a = a0; const seg = (u0, u1, y0, y1) => { if (u1 - u0 < 0.01) return; if (axis === 'x') solid(u0, y0, at - (n > 0 ? t : 0), u1, y1, at + (n > 0 ? 0 : t), wc, wm, { noTop: y1 >= H, tw: 3, th: 3 }); else solid(at - (n > 0 ? t : 0), y0, u0, at + (n > 0 ? 0 : t), y1, u1, wc, wm, { noTop: y1 >= H, tw: 3, th: 3 }); }; for (const g of gaps) { seg(a, g.a0, 0, H); seg(g.a0, g.a1, g.h || 2.2, H); a = g.a1; } seg(a, a1, 0, H); };
  side('n', x0 - t, x1 + t, z0, 'x', 1); side('s', x0 - t, x1 + t, z1, 'x', -1); side('w', z0, z1, x0, 'z', 1); side('e', z0, z1, x1, 'z', -1);
  // skirting
  for (const [axis, a0, a1, at, n] of [['x', x0, x1, z0, 1], ['x', x0, x1, z1, -1], ['z', z0, z1, x0, 1], ['z', z0, z1, x1, -1]]) wbox(axis, a0, a1, 0, 0.09, at, n, 0.02, o.skirt ?? 0xf0ece4, 'flat', { collide: false });
  L.rooms.push({ x0: X(x0), z0: Z(z0), x1: X(x1), z1: Z(z1), y1: H });
  const b = L.bounds; b.x0 = Math.min(b.x0, X(x0) - 1); b.z0 = Math.min(b.z0, Z(z0) - 1); b.x1 = Math.max(b.x1, X(x1) + 1); b.z1 = Math.max(b.z1, Z(z1) + 1); b.y1 = Math.max(b.y1, H);
}
// a partition wall (along axis at `at`) between two parts of a room, with doorways
function partition(axis, a0, a1, at, H, gaps, hex = 0xe8e4dc, mat = 'iplaster') { const t = 0.12; let a = a0; const seg = (u0, u1, y0, y1) => { if (u1 - u0 < 0.01) return; if (axis === 'x') solid(u0, y0, at - t / 2, u1, y1, at + t / 2, hex, mat, { noTop: y1 >= H }); else solid(at - t / 2, y0, u0, at + t / 2, y1, u1, hex, mat, { noTop: y1 >= H }); }; for (const [g0, g1] of gaps.slice().sort((p, q) => p[0] - q[0])) { seg(a, g0, 0, H); seg(g0, g1, 2.15, H); a = g1; } seg(a, a1, 0, H); }
const area = (x0, z0, x1, z1, o) => ({ x0: X(x0), z0: Z(z0), x1: X(x1), z1: Z(z1), ...o });
const spot = (x, z, yaw = 0, extra = {}) => ({ x: X(x), z: Z(z), yaw, ...extra });

export class BuildingInterior {
  constructor(scene) {
    const si = G.shops.int; this.mats = si.mats; // shared materials (city, interior, shop and venue atlases)
    this.group = new THREE.Group(); this.group.name = 'building interior'; scene.add(this.group);
    this.slots = new Map(); this.cols = []; this.geoCount = 0; this.L = null;
  }
  _bake(b) { ShopInterior.prototype._bake.call(this, b); }
  clear() { if (this.cols.length) { G.col.purge(this.cols); this.cols.length = 0; } for (const s of this.slots.values()) s.mesh.visible = false; this.L = null; }
  // spec: {kind, id, seed, floors, floor, unit, big, rect, district, night}
  build(spec) { if (G.inworld) G.inworld.finish(); const it = this.gen(spec, null, null); let r = it.next(); while (!r.done) r = it.next(); return r.value; }
  // remote (pooled buffers) or, with a plan, moved into its building and baked into the shell's own meshes, in slices
  *gen(spec, plan, shell) {
    if (!shell) this.clear(); B = new Builder(); COLS = shell ? shell.cols : this.cols; BL = []; R = new RNG(spec.seed >>> 0); XF = plan ? plan.regs : null;
    L = this.L = { kind: spec.kind, spec, rooms: [], bounds: { x0: BX, z0: BZ, x1: BX + 1, z1: BZ + 1, y1: 3 }, areas: {}, spots: {}, loot: [], marks: [], people: [], doors: [], amb: [0.58, 0.57, 0.55], inworld: !!plan };
    const fn = { apartment: buildApartment, house: buildHouse, warehouse: buildWarehouse, church: buildChurch, firestation: buildFireStation, garage: buildGarage }[spec.kind];
    fn(spec); yield;
    yield* tessellateGen(B, G.quality && G.quality.level < 1 ? 1.4 : 0.9); yield* bakeLightGen(B, L.rooms, BL, L.amb);
    if (!plan) {
      const bb = L.bounds; this._sphere = new THREE.Sphere(new THREE.Vector3((bb.x0 + bb.x1) / 2, bb.y1 / 2, (bb.z0 + bb.z1) / 2), Math.hypot(bb.x1 - bb.x0, bb.z1 - bb.z0, bb.y1) / 2 + 1);
      this._bake(B); B = null; BL = null; XF = null; const out = L; L = null; return out;
    }
    xformBuilder(B, plan.regs); yield;
    const out = L; xformData(out, plan.regs, inBX); out.frame = plan.regs.main; out.frot = plan.regs.main.th;
    const bk = B; B = null; BL = null; XF = null; L = null;
    yield* ShopInterior.prototype._bakeShell.call(this, bk, shell);
    return out;
  }
}

// ================================================================ apartment block: lobby, the corridor on one floor, one flat
function buildApartment(sp) {
  const H = 3.0, fl = sp.floor || 1, lift = sp.floors >= 5, posh = sp.district === 'CROWN' || sp.district === 'AZURE' || sp.district === 'VISTA', worn = sp.district === 'NARROWS' || sp.district === 'IRONSIDE';
  // ---- the lobby: street door on the south wall, mailboxes, stairs and the elevator on the north wall
  const lw = 9, ld = 10;
  room(0, 0, lw, ld, H, { floor: posh ? 'imarble' : 'itile', floorCol: worn ? 0xa89a88 : 0xe0dcd4, wall: worn ? 0xc8c0a8 : 0xe8e4d8, doors: [{ side: 's', a0: 3.6, a1: 5.4, h: 2.4 }, { side: 'n', a0: 0.9, a1: 2.0 }, ...(lift ? [{ side: 'n', a0: 5.6, a1: 7.0, h: 2.3 }] : [])] });
  wq('winlight', 'x', 3.6, 5.4, 0.05, 2.35, ld + 0.02, -1); doorLeaf('x', 3.65, 4.48, ld, -1, 0x3a3e44, 2.35); L.spots.street = spot(4.5, ld - 1.4, Math.PI);
  wbox('z', 2.0, 7.5, 0.9, 2.1, 0, 1, 0.12, 0x5a5448, 'metal', { collide: false }); for (let a = 2.05; a < 7.4; a += 1.35) wq('venueAtlas', 'z', a, a + 1.3, 0.95, 2.05, 0.125, 1, VUV.mailboxes); wq('venueGlow', 'z', 4.1, 5.4, 2.2, 2.5, 0.02, 1, VUV.vs_mail, [1, 1, 1]);
  doorLeaf('x', 0.92, 1.98, 0, 1, 0x7a2a22); wq('shopGlow', 'x', 1.0, 1.9, 2.3, 2.5, 0.06, 1, UV.sign_exit, [1, 1, 1]); L.spots.stairs = spot(1.45, 1.0, Math.PI);
  if (lift) { wbox('x', 5.55, 7.05, 0, 2.35, 0, 1, 0.06, 0x5a5e64, 'shiny', { collide: false }); wq('venueAtlas', 'x', 5.65, 6.95, 0.02, 2.25, 0.065, 1, VUV.elev); wq('neon', 'x', 7.15, 7.25, 1.1, 1.2, 0.02, 1, [0, 0, 1, 1], [0.6, 1.2, 1.6]); L.spots.lift = spot(6.3, 1.1, Math.PI); }
  picture('z', 3.0, 4.2, 1.3, 2.1, lw, -1, UV.cork); solid(lw - 0.5, 0, 6.2, lw, 0.45, 8.6, 0x5a3a24, 'wood'); plant(lw - 0.4, 9.4, 1.0); if (worn) { deco(0.3, 0, 8.6, 0.8, 0.9, 9.1, 0x3a3a3a); for (let k = 0; k < 3; k++) deco(0.6 + k * 0.25, 0, 7.4, 0.8 + k * 0.25, 0.28, 7.7, 0x1c1c1c); }
  wq('venueGlow', 'x', 2.2, 2.7, 1.2, 1.6, ld - 0.01, -1, VUV.ar_title, [0.3, 0.4, 0.5]); // buzzer panel
  // wainscot, sconces, a console table with a vase, packages waiting for somebody, the doormat, a radiator
  for (const [axis, a0, a1, at, n] of [['x', 0, 3.5, ld, -1], ['x', 5.5, lw, ld, -1], ['z', 0, 1.9, 0, 1], ['z', 7.6, ld, 0, 1], ['z', 0, ld, lw, -1]]) { wbox(axis, a0, a1, 0.09, 1.05, at, n, 0.025, worn ? 0x6a5a48 : posh ? 0x3a2414 : 0x8a7a64, 'wood', { collide: false }); wbox(axis, a0, a1, 1.05, 1.1, at, n, 0.045, worn ? 0x5a4a38 : 0x2a1a10, 'wood', { collide: false }); }
  for (const x of [2.0, 7.0]) { wbox('x', x - 0.12, x + 0.12, 1.9, 2.2, ld, -1, 0.1, 0x2a2420, 'flat', { collide: false }); cyl('neon', x, ld - 0.12, 0.07, 0.06, 2.0, 2.18, 8, [2.4, 1.9, 1.2]); light(x, 2.0, ld - 0.5, [1, 0.8, 0.55], 0.3, 1.8); }
  solid(lw - 0.45, 0, 3.0, lw - 0.05, 0.8, 4.4, worn ? 0x6a5a48 : 0x3a2414, 'wood'); cyl('flat', lw - 0.25, 3.7, 0.08, 0.06, 0.8, 1.1, 8, 0x2a5a8a); if (!worn) for (let k = 0; k < 4; k++) deco(lw - 0.3 + Math.cos(k) * 0.04, 1.1, 3.66 + Math.sin(k) * 0.04, lw - 0.22 + Math.cos(k) * 0.04, 1.22, 3.74 + Math.sin(k) * 0.04, 0xe85a7a);
  for (let k = 0; k < R.int(2, 5); k++) deco(0.25 + (k % 2) * 0.45, Math.floor(k / 2) * 0.3, 8.8 - (k % 3) * 0.1, 0.65 + (k % 2) * 0.45, Math.floor(k / 2) * 0.3 + R.range(0.2, 0.3), 9.2 - (k % 3) * 0.1, R.pick([0xa8845a, 0xb8946a, 0xe8e0d0]));
  B.flat('paint', X(3.7), Z(ld - 1.0), X(5.3), Z(ld - 0.2), 0.008, 1, C(0x3a3028, 1)); wbox('z', 4.7, 5.9, 0.15, 0.75, lw, -1, 0.12, 0xd8d4cc, 'metal', { collide: false }); for (let z = 4.75; z < 5.9; z += 0.09) wbox('z', z, z + 0.04, 0.17, 0.73, lw - 0.12, -1, 0.02, 0xc8c4bc, 'metal', { collide: false });
  lampPanel(4.5, 3, H); lampPanel(4.5, 7.4, H); if (posh) { rug(2.2, 3.5, 6.8, 8.5, 0x7a2a2a, 0xb8905a); shade(4.5, 5.5, H, [1, 0.85, 0.6], 0xd8b040); }
  L.areas.lobby = area(0, 0, lw, ld, { spawn: L.spots.street, tint: 0xfff4e8, level: 1.0, lights: [[X(4.5), H - 0.3, Z(3), 0xfff4e8, 14], [X(4.5), H - 0.3, Z(7.4), 0xfff4e8, 14], [X(lw - 1), 2.0, Z(5), 0xffe8c8, 6]] });
  // ---- the corridor on floor `fl`: eight numbered doors (fewer where a shorter corridor is all the building has room for),
  // a window at the end. In place it exists only upstairs, where it has a frame of its own at its floor's height: a
  // ground-floor plan has no frame for it, and through the lobby's it would stand out of the front door across the
  // pavement and into the road.
  if (sp.inworld && fl < 2) return;
  const cx = 14, cw = 3, cd = sp.hallD || 22, uj = sp.unit != null ? Math.floor((sp.unit - 1) / 2) : -1, uz = 3.6 + 4.4 * uj, uside = sp.unit != null && (sp.unit - 1) % 2 === 0 ? 'w' : 'e';
  room(cx, 0, cx + cw, cd, 2.8, { floor: 'icarpet', floorCol: worn ? 0x6a5a48 : 0x5a3a3a, wall: worn ? 0xd8ccb0 : 0xe8dcc8, wallMat: worn ? 'iplaster' : 'ipaper', doors: sp.inworld && sp.unit != null ? [{ side: uside, a0: uz - 0.5, a1: uz + 0.5 }] : [] });
  if (sp.inworld && sp.unit != null) L.unitDoor = { side: uside, z: uz, at: uside === 'w' ? cx : cx + cw };
  B.flat('paint', X(cx + 0.6), Z(0.3), X(cx + cw - 0.6), Z(cd - 0.3), 0.006, 1, C(worn ? 0x4a3a2a : 0x7a2a2a, 1));
  doorLeaf('x', cx + 0.5, cx + 1.5, 0, 1, 0x7a2a22); L.spots.hallStairs = spot(cx + 1.0, 0.9, 0); if (lift) { wbox('x', cx + 1.8, cx + 2.9, 0, 2.3, 0, 1, 0.06, 0x5a5e64, 'shiny', { collide: false }); wq('venueAtlas', 'x', cx + 1.85, cx + 2.85, 0.02, 2.25, 0.065, 1, VUV.elev); }
  windowView('x', cx + 0.6, cx + cw - 0.6, 0.9, 2.3, cd, -1);
  L.doors = []; let k = 0;
  for (let z = 3.6; z < cd - 1.5; z += 4.4) for (const [at, n] of [[cx, 1], [cx + cw, -1]]) { k++; const num = fl * 100 + k; const lc = R.pick([0x5a3a24, 0x2a4a6a, 0x7a2a22, 0x3a3a3a]); if (!(sp.inworld && k === sp.unit)) doorLeaf('z', z - 0.48, z + 0.48, at, n, lc); plateNum('z', z, at + n * 0.03, n, 1.62, num); deco(at + n * 0.05, 0.003, z - 0.4, at + n * 0.6, 0.012, z + 0.4, R.pick([0x5a3a24, 0x2a2a2a, 0x7a5a3a])); L.doors.push({ x: X(at + n * 0.7), z: Z(z), num, yaw: n > 0 ? -Math.PI / 2 : Math.PI / 2, k }); }
  for (let z = 3; z < cd; z += 6) bulb(cx + cw / 2, z, 2.8, worn ? [1, 0.8, 0.5] : [1, 0.88, 0.7]);
  for (const [at, n] of [[cx, 1], [cx + cw, -1]]) { let a = 0.3; for (const d of L.doors.filter((q) => Math.abs(q.x - X(at + n * 0.7)) < 0.01)) { const z = d.z - BZ; if (z - 0.6 > a) wbox('z', a, z - 0.6, 0.09, 1.0, at, n, 0.02, worn ? 0x7a6a50 : 0x5a3a2a, 'wood', { collide: false }); a = z + 0.6; } if (cd - 0.3 > a) wbox('z', a, cd - 0.3, 0.09, 1.0, at, n, 0.02, worn ? 0x7a6a50 : 0x5a3a2a, 'wood', { collide: false }); }
  if (cd > 11.6) deco(cx + cw - 0.12, 1.0, 10.8, cx + cw - 0.02, 1.6, 11.1, 0xc81c1c); if (worn && cd > 19.4) { deco(cx + 0.1, 0, 18.4, cx + 0.6, 0.5, 18.9, 0x1c1c1c); }
  L.areas.hall = area(cx, 0, cx + cw, cd, { spawn: L.spots.hallStairs, tint: 0xffe8cc, level: worn ? 0.75 : 0.95, lights: [[X(cx + 1.5), 2.5, Z(Math.min(4, cd / 2)), 0xffd8a8, 9], [X(cx + 1.5), 2.5, Z(Math.min(12, cd - 1)), 0xffd8a8, 9], [X(cx + 1.5), 2.5, Z(Math.min(19, cd - 1)), 0xffd8a8, 8]] });
  // ---- the flat behind door `unit`
  if (sp.unit != null) flat(22, 0, sp, posh, worn);
}
// a flat: living room with a TV and a sofa, a kitchenette, a bedroom behind a partition, a small bathroom
function flat(ox, oz, sp, posh, worn) {
  const H = 2.7, w = 8, d = 9, x1 = ox + w, z1 = oz + d;
  room(ox, oz, x1, z1, H, { floor: R.chance(0.6) ? 'iwood' : 'icarpet', floorCol: R.pick([0xb89a78, 0x8a6a48, 0xa8a090]), wall: R.pick([0xe8e0d0, 0xd8e0e4, 0xe8d8c8, 0xd8d0b8]), wallMat: 'iplaster', doors: [{ side: 's', a0: ox + 0.6, a1: ox + 1.6 }] });
  doorLeaf('x', ox + 0.65, ox + 1.55, z1, -1, 0x5a3a24); L.spots.flatDoor = spot(ox + 1.1, z1 - 0.9, Math.PI);
  // bedroom (north-west) and bathroom (north-east) behind a partition at z = oz + 3.6
  const pz = oz + 3.6, bx = ox + w - 2.6; partition('x', ox, x1, pz, H, [[ox + 2.4, ox + 3.3], [bx + 0.9, bx + 1.8]]); partition('z', oz, pz, bx, H, []);
  const bd = bed(ox + 0.4, oz + 0.1, ox + 2.2, oz + 2.2, 1, 0xf0ece4, R.pick([0x2a4a7a, 0x7a2a3a, 0x3a5a3a, 0x8a7a5a])); L.spots.bed = bd;
  solid(ox + 3.4, 0, oz + 0.1, ox + 4.4, 0.8, oz + 0.55, 0x5a3a24, 'wood'); L.loot.push({ type: 'jewelbox', x: X(ox + 3.9), z: Z(oz + 1.05), label: 'jewellery box' }); deco(ox + 3.8, 0.8, oz + 0.25, ox + 4.05, 0.9, oz + 0.45, 0x7a1a2a);
  solid(bx - 1.1, 0, oz + 0.1, bx - 0.15, 2.0, oz + 0.65, 0x6a4a30, 'wood'); windowView('x', ox + 0.6, ox + 2.2, 1.0, 2.2, oz, 1, 0xe8e4dc);
  L.rooms.push({ x0: X(ox), z0: Z(oz), x1: X(bx), z1: Z(pz), y1: H }, { x0: X(bx), z0: Z(oz), x1: X(x1), z1: Z(pz), y1: H });
  B.flat('paint', X(bx + 0.05), Z(oz + 0.05), X(x1 - 0.05), Z(pz - 0.05), 0.006, 1, C(0xe8eef0, 1)); cyl('flat', x1 - 0.5, oz + 0.6, 0.2, 0.22, 0, 0.42, 10, 0xf4f4f4); deco(bx + 0.15, 0, oz + 0.1, bx + 1.1, 0.55, oz + 1.6, 0xf4f4f4); deco(x1 - 0.6, 0.8, pz - 0.6, x1 - 0.1, 0.88, pz - 0.15, 0xf4f4f4); picture('z', pz - 0.6, pz - 0.15, 1.1, 1.7, x1, -1, UV.mirror); bulb(bx + 1.3, oz + 1.8, H, [0.95, 0.97, 1]);
  bulb(ox + 1.6, oz + 1.8, H);
  // living room: sofa facing the TV, coffee table, rug; kitchenette along the east wall with a table
  const sfz = oz + d - 2.3, s = sofa(ox + 2.6, sfz, 'x', 2.0, -1, R.pick([0x5a3a3a, 0x3a4a5a, 0x6a6a5a, 0x3a3a3a])); L.spots.sofa = s;
  const t = tv('x', ox + 2.6, pz + 0.07, 1); L.loot.push({ type: 'tv', x: t.x, z: t.z, label: 'the TV' });
  rug(ox + 1.2, pz + 1.4, ox + 4.0, sfz - 0.3, R.pick([0x8a3a2a, 0x2a4a6a, 0x5a5a3a]), R.pick([0xc8a070, 0x9a8a6a])); solid(ox + 2.0, 0, pz + 1.8, ox + 3.2, 0.42, pz + 2.4, 0x5a3a24, 'wood'); if (!worn) deco(ox + 2.4, 0.42, pz + 1.95, ox + 2.75, 0.44, pz + 2.2, 0x2a2a2e); L.loot.push({ type: 'laptop', x: X(ox + 2.6), z: Z(pz + 2.9), label: 'the laptop' });
  const k = kitchen('z', pz + 0.4, z1 - 1.8, x1, -1); L.spots.kitchen = k.stove; L.loot.push({ type: 'stash', x: k.sink.x, z: k.sink.z, label: 'the coffee tin' });
  solid(ox + 5.0, 0.72, z1 - 1.6, ox + 5.9, 0.76, z1 - 0.9, 0xd8d0c0); for (const [dx, yaw] of [[-0.6, Math.PI / 2], [0.6, -Math.PI / 2]]) chair(ox + 5.45 + dx, z1 - 1.25, yaw, 0x5a3a24);
  windowView('z', pz + 0.6, pz + 2.6, 1.0, 2.2, ox, 1, 0xe8e4dc); if (posh) plant(ox + 0.5, z1 - 0.5, 1.2); if (worn) { for (let q = 0; q < 4; q++) deco(ox + 4.5 + q * 0.3, 0, z1 - 0.5, ox + 4.7 + q * 0.3, 0.3, z1 - 0.3, R.pick([0x1c1c1c, 0x5a4a3a])); }
  picture('z', z1 - 3.2, z1 - 2.2, 1.3, 2.0, ox, 1, UV.photo); shade(ox + 2.6, pz + 2.6, H); bulb(x1 - 1.2, z1 - 1.2, H);
  L.areas.flat = area(ox, oz, x1, z1, { spawn: L.spots.flatDoor, tint: 0xffecd8, level: 0.85, lights: [[X(ox + 2.6), H - 0.3, Z(pz + 2.6), 0xffd8a8, 9], [X(ox + 1.6), H - 0.3, Z(oz + 1.8), 0xffd0a0, 6], [X(x1 - 1.2), H - 0.3, Z(z1 - 1.2), 0xfff0d8, 6]] });
}

// ================================================================ a suburban house: one level of rooms, the garage beside it
function buildHouse(sp) {
  // in place (sp.inworld) the house is fitted to its building (sp.fitW x sp.fitD), its back door is wherever the yard is
  // (sp.backX: the kitchen or the end of the hall, null for none) and there is no garage room: the car is in the carport
  const iw = !!sp.inworld, H = 2.8, big = !!sp.big, w = sp.fitW || (big ? 16 : 11), d = sp.fitD || (big ? 12 : 9.5), hx = w / 2, bx = iw ? sp.backX : 1.5;
  room(0, 0, w, d, H, { floor: 'iwood', floorCol: big ? 0xc8a878 : 0xa8885a, wall: R.pick([0xf0e8d8, 0xe8e0d0, 0xe4e8e0, 0xf0e4d4]), doors: [{ side: 's', a0: hx - 0.55, a1: hx + 0.55 }, ...(bx != null ? [{ side: 'n', a0: bx - 0.5, a1: bx + 0.5 }] : []), ...(iw ? [] : [{ side: 'e', a0: d - 2.4, a1: d - 1.4 }])] });
  if (!iw) doorLeaf('x', hx - 0.5, hx + 0.5, d, -1, 0x7a2a22); L.spots.front = spot(hx, d - 1.0, Math.PI);
  if (bx != null) { if (!iw) doorLeaf('x', bx - 0.45, bx + 0.45, 0, 1, 0x5a3a24); L.spots.back = spot(bx, 0.9, 0); }
  if (!iw) { doorLeaf('z', d - 2.35, d - 1.45, w, -1, 0x6a6a6a); L.spots.garageDoor = spot(w - 0.9, d - 1.9, -Math.PI / 2); }
  // a hall down the middle, rooms either side
  const hl = hx - 0.8, hr = hx + 0.8, mz = d * 0.5;
  const gapsR = [[1.6, 2.5]]; for (const g of [[mz - 1.6, mz - 0.6], [d - 3.3, d - 2.4]]) if (!gapsR.some((q) => g[0] < q[1] + 0.3 && g[1] > q[0] - 0.3)) gapsR.push(g);
  partition('z', 0, d, hl, H, [[mz + 0.4, mz + 1.4], [1.2, 2.2]]); partition('z', 0, d, hr, H, gapsR);
  partition('x', 0, hl, mz - 0.2, H, [[hl - 2.0, hl - 1.0]]); partition('x', hr, w, mz - 0.3, H, []); partition('x', hr, w, d - 4.0, H, []);
  L.rooms.push({ x0: X(0), z0: Z(0), x1: X(hl), z1: Z(mz), y1: H }, { x0: X(0), z0: Z(mz), x1: X(hl), z1: Z(d), y1: H }, { x0: X(hl), z0: Z(0), x1: X(hr), z1: Z(d), y1: H }, { x0: X(hr), z0: Z(0), x1: X(w), z1: Z(mz), y1: H }, { x0: X(hr), z0: Z(mz), x1: X(w), z1: Z(d - 4), y1: H }, { x0: X(hr), z0: Z(d - 4), x1: X(w), z1: Z(d), y1: H });
  // living room (south-west): sofa, armchair, TV, rug, bookcase, window
  const lz0 = mz, lz1 = d; rug(0.6, lz0 + 1.0, hl - 0.6, lz1 - 0.8, R.pick([0x8a3a2a, 0x2a4a6a, 0x6a5a3a]), 0xc8a070);
  const s = sofa(hl / 2, lz1 - 1.0, 'x', Math.min(2.4, hl - 1.4), -1, R.pick([0x5a4a3a, 0x3a4a5a, 0x6a3a3a])); L.spots.sofa = s;
  const t = tv('x', hl / 2, lz0 + 0.05, 1); L.loot.push({ type: 'tv', x: t.x, z: t.z, label: 'the TV' }); solid(hl / 2 - 0.5, 0, lz1 - 2.6, hl / 2 + 0.5, 0.42, lz1 - 2.0, 0x5a3a24, 'wood');
  shelfRow('z', lz0 + 0.6, lz0 + 2.2, 0, 1, 2.0, 'books', 5); windowView('z', lz1 - 2.6, lz1 - 0.8, 0.9, 2.2, 0, 1); shade(hl / 2, (lz0 + lz1) / 2, H); plant(hl - 0.4, lz1 - 0.4, 1.1);
  // kitchen and dining (north-west): counters on the north wall, a table with chairs, the fridge
  const k = kitchen('x', 2.3, hl - 0.3, 0, 1); L.spots.kitchen = k.stove; L.loot.push({ type: 'stash', x: k.sink.x, z: k.sink.z, label: 'the cookie jar' });
  const tx = hl / 2, tz = mz - 1.6; solid(tx - 0.8, 0.72, tz - 0.45, tx + 0.8, 0.76, tz + 0.45, 0x6a4a30, 'wood'); col(tx - 0.8, tz - 0.45, tx + 0.8, tz + 0.45, 0, 0.76); for (const e of [-0.45, 0.45]) { chair(tx + e, tz - 0.8, 0, 0x5a3a24); chair(tx + e, tz + 0.8, Math.PI, 0x5a3a24); } L.spots.table = spot(tx - 0.45, tz - 0.8, 0, { y: 0.05 });
  bulb(tx, tz, H); lampPanel(hl / 2, 1.0, H, [1, 0.96, 0.9]);
  // bedrooms (east): master north, kid's room middle, bathroom by the front
  const bx0 = hr, mb = bed(w - 2.4, 0.1, w - 0.4, 2.3, 1, 0xf4f0e8, R.pick([0x2a3a5a, 0x7a2a2a, 0x5a6a5a])); L.spots.bed = mb; L.spots.bed2 = { ...mb, x: mb.x - 0.45 };
  for (const e of [-0.4, 2.4]) { const nx = w - 2.4 + e - (e < 0 ? 0.1 : 0); solid(nx - 0.22, 0, 0.12, nx + 0.22, 0.55, 0.55, 0x3a2a1a, 'wood'); cyl('flat', nx, 0.33, 0.1, 0.12, 0.55, 0.85, 8, 0xe8dcc0); light(nx, 0.9, 0.4, [1, 0.8, 0.55], 0.25, 1.4); }
  solid(bx0 + 0.2, 0, mz - 1.3, bx0 + 1.4, 1.0, mz - 0.75, 0x5a3a24, 'wood'); L.loot.push({ type: 'jewelbox', x: X(bx0 + 0.8), z: Z(mz - 1.5), label: 'the jewellery box' }); windowView('z', 0.8, 2.6, 1.0, 2.2, w, -1); shade((bx0 + w) / 2, mz / 2, H);
  if (big) { L.safe = { x: X(bx0 + 0.6), z: Z(0.5), yaw: Math.PI / 2, stand: spot(bx0 + 1.6, 0.55, -Math.PI / 2) }; solid(bx0 + 0.2, 0, 0.12, bx0 + 1.0, 0.95, 0.88, 0x2a2e34, 'metal'); deco(bx0 + 1.0, 0.45, 0.4, bx0 + 1.03, 0.6, 0.6, [0.8, 0.8, 0.85], 'shiny'); }
  const kb = bed(w - 1.6, mz + 0.2, w - 0.3, mz + 2.2, 1, 0xf4f0e8, R.pick([0x3a8a5a, 0xd86a8a, 0x3a6ab8])); L.spots.kidBed = kb; screenDeskSimple(bx0 + 0.9, d - 4.6, 0); L.loot.push({ type: 'laptop', x: X(bx0 + 0.9), z: Z(d - 4.0), label: 'the laptop' }); picture('z', mz + 0.6, mz + 1.6, 1.3, 2.0, w, -1, UV.poster); bulb((bx0 + w) / 2, mz + 1.6, H);
  B.flat('paint', X(bx0 + 0.05), Z(d - 3.95), X(w - 0.05), Z(d - 0.05), 0.006, 1, C(0xe8eef0, 1)); cyl('flat', w - 0.5, d - 0.6, 0.2, 0.22, 0, 0.42, 10, 0xf4f4f4); deco(w - 1.7, 0, d - 3.9, w - 0.1, 0.55, d - 3.1, 0xf4f4f4); deco(bx0 + 0.2, 0.8, d - 1.0, bx0 + 0.8, 0.88, d - 0.2, 0xf4f4f4); picture('z', d - 1.0, d - 0.3, 1.1, 1.8, bx0 + 0.06, 1, UV.mirror); bulb((bx0 + w) / 2, d - 2.0, H, [0.95, 0.97, 1]);
  if (big) { L.alarm = { x: X(hx + 0.9), y: 1.45, z: Z(d - 0.05), stand: spot(hx + 0.9, d - 0.8, Math.PI) }; wbox('x', hx + 0.78, hx + 1.02, 1.3, 1.6, d, -1, 0.04, 0xd8d8d0, 'flat', { collide: false }); wq('neon', 'x', hx + 0.82, hx + 0.98, 1.52, 1.57, d - 0.045, -1, [0, 0, 1, 1], [0.3, 1.4, 0.4]); }
  // the hall: a coat rack, family photos, a runner
  B.flat('paint', X(hl + 0.2), Z(0.4), X(hr - 0.2), Z(d - 0.4), 0.006, 1, C(0x7a3a2a, 1)); for (let z = 2; z < d - 2; z += 1.4) picture('z', z, z + 0.5, 1.4, 1.9, hl + 0.06, 1, UV.photo); bulb(hx, d * 0.3, H); bulb(hx, d * 0.75, H);
  L.areas.house = area(0, 0, w, d, { spawn: L.spots.front, tint: 0xffeedc, level: 0.9, lights: [[X(hl / 2), H - 0.4, Z((lz0 + lz1) / 2), 0xffd8a8, 9], [X(tx), H - 0.4, Z(tz), 0xfff0d8, 8], [X((bx0 + w) / 2), H - 0.4, Z(mz / 2), 0xffd0a0, 7]] });
  // ---- the garage: a separate area through the side door, a car, a workbench, the roll-up door
  if (iw) return;
  const gx = w + 6, gw = big ? 7 : 4.6, gd = 6.5; room(gx, 0, gx + gw, gd, 2.8, { floor: 'concrete', floorCol: 0x8a8a84, wall: 0xc8c4b8, wallMat: 'concrete', doors: [{ side: 'w', a0: 0.6, a1: 1.6 }] });
  doorLeaf('z', 0.65, 1.55, gx, 1, 0x6a6a6a); L.spots.garageIn = spot(gx + 0.9, 1.1, Math.PI / 2);
  wbox('x', gx + 0.3, gx + gw - 0.3, 0, 2.4, gd, -1, 0.05, 0x8a8e94, 'metal', { collide: false }); for (let y = 0.2; y < 2.4; y += 0.3) wbox('x', gx + 0.3, gx + gw - 0.3, y, y + 0.03, gd - 0.05, -1, 0.02, 0x5a5e64, 'metal', { collide: false });
  solid(gx + gw - 0.7, 0, 0.3, gx + gw - 0.1, 0.9, 2.6, 0x6a4a30, 'wood'); for (let k = 0; k < 6; k++) deco(gx + gw - 0.12, 1.2 + (k % 2) * 0.35, 0.4 + k * 0.35, gx + gw - 0.08, 1.45 + (k % 2) * 0.35, 0.6 + k * 0.35, R.pick([0xc83a2a, 0x2a2a2e, 0xe8b020]));
  for (let k = 0; k < 3; k++) deco(gx + 0.2, k * 0.42, 0.2, gx + 0.8, k * 0.42 + 0.4, 0.7, 0xa8845a); lampPanel(gx + gw / 2, gd / 2, 2.8, [0.95, 0.97, 1]);
  L.spots.car = spot(gx + gw / 2 - (big ? 1.4 : 0), gd / 2 + 0.3, 0); if (big) L.spots.car2 = spot(gx + gw / 2 + 1.6, gd / 2 + 0.3, 0); L.spots.rollup = spot(gx + gw / 2, gd - 0.8, 0);
  L.areas.garage = area(gx, 0, gx + gw, gd, { spawn: L.spots.garageIn, tint: 0xf0f4ff, level: 0.8, lights: [[X(gx + gw / 2), 2.5, Z(gd / 2), 0xf0f4ff, 12], [X(gx + gw - 0.5), 1.8, Z(1.4), 0xfff0d8, 4], [X(gx + 1), 2, Z(1), 0xf0f4ff, 3]] });
}
function screenDeskSimple(x, z, yaw) { solid(x - 0.6, 0.72, z - 0.3, x + 0.6, 0.76, z + 0.3, 0xe8e4dc); deco(x - 0.55, 0, z - 0.28, x - 0.5, 0.72, z + 0.28, 0x2a2a2e); deco(x + 0.5, 0, z - 0.28, x + 0.55, 0.72, z + 0.28, 0x2a2a2e); deco(x - 0.25, 0.76, z - 0.22, x + 0.25, 0.78, z + 0.05, 0x2a2a2e); chair(x, z + 0.7, Math.PI, 0x3a6ab8); void yaw; }

// ================================================================ a warehouse: racks, a forklift, a container, the office with the safe
function buildWarehouse(sp) {
  // in place (sp.inworld) the floor is fitted to the building (sp.fitW x sp.fitD) and you come in under its roll-up door
  // (sp.rollX along the front, a real door in world/inworld.js); the forklift, pallets and container keep out of its lane
  const iw = !!sp.inworld, w = sp.fitW || 24, d = sp.fitD || 30, H = 7.5, rx = iw && sp.rollX != null ? sp.rollX : w / 2;
  room(0, 0, w, d, H, { floor: 'concrete', floorCol: 0x9a9a94, wall: 0xb8b4a8, wallMat: 'concrete', ceil: 0x6a6e74, doors: iw ? [{ side: 's', a0: rx - 2.4, a1: rx + 2.4, h: 4.4 }] : [{ side: 's', a0: w / 2 - 2.4, a1: w / 2 + 2.4, h: 4.4 }, { side: 's', a0: 2.0, a1: 3.0 }] });
  if (!iw) { wbox('x', w / 2 - 2.3, w / 2 + 2.3, 0, 4.4, d, -1, 0.06, 0x3a3e44, 'metal', { collide: false }); for (let y = 0.2; y < 4.4; y += 0.25) wbox('x', w / 2 - 2.3, w / 2 + 2.3, y, y + 0.03, d - 0.06, -1, 0.02, 0x2a2e34, 'metal', { collide: false }); }
  if (!iw) { col(w / 2 - 2.4, d - 0.1, w / 2 + 2.4, d, 0, 4.4); doorLeaf('x', 2.05, 2.95, d, -1, 0x4a5a4a); L.spots.front = spot(2.5, d - 1.0, Math.PI); } else L.spots.front = spot(rx, d - 1.6, Math.PI);
  L.spots.roll = spot(rx, d - 1.2, Math.PI);
  const lane = (x0, x1) => x1 > rx - 2.9 && x0 < rx + 2.9; // keeps things out of the way in from the roll-up door
  B.flat('paint', X(rx - 3), Z(d - 6), X(rx + 3), Z(d - 0.1), 0.005, 1, C(0x6a6a64, 1)); for (let x = rx - 2.9; x < rx + 3; x += 0.6) B.flat('paint', X(x), Z(d - 6.0), X(x + 0.3), Z(d - 5.8), 0.006, 1, C(0xd8b020, 1));
  // racking: tall steel shelves with pallets of boxes
  const rows = [0, 1, 2].filter((r) => r === 0 || 4 + r * 6.5 + 0.62 < d - 9.2).length;
  for (let r = 0; r < rows; r++) { const rz = 4 + r * 6.5; for (const [x0, x1] of [[1.0, 9.5], [12.5, Math.min(21.5, w - 2.5)]]) { for (let x = x0; x <= x1 + 0.01; x += (x1 - x0) / 4) deco(x - 0.05, 0, rz - 0.6, x + 0.05, 5.4, rz + 0.6, 0x2a4a8a, 'metal'); for (const y of [0.15, 1.9, 3.6, 5.3]) { deco(x0, y, rz - 0.62, x1, y + 0.1, rz - 0.52, 0xd86a28, 'metal'); deco(x0, y, rz + 0.52, x1, y + 0.1, rz + 0.62, 0xd86a28, 'metal'); if (y < 5) for (let x = x0 + 0.2; x < x1 - 0.9; x += 1.4) if (R.chance(0.8)) { const hh = R.range(0.6, 1.4); deco(x, y + 0.1, rz - 0.5, x + 1.2, y + 0.24, rz + 0.5, 0x8a6a3a); deco(x + 0.05, y + 0.24, rz - 0.45, x + 1.15, y + 0.24 + hh, rz + 0.45, R.pick([0xa8845a, 0xb8946a, 0x9a7a52, 0xe8e4dc])); wq('shopAtlas', 'x', x + 0.1, x + 1.1, y + 0.3, y + 0.2 + hh, rz + 0.452, 1, UV[R.pick(['cardboard23', 'cardboard24'])] || UV.cork); } } col(x0 - 0.05, rz - 0.62, x1 + 0.05, rz + 0.62, 0, 5.5); } }
  L.loot.push({ type: 'tech', x: X(5), z: Z(4 + 1.4), label: 'a pallet of boxed electronics' }, { type: 'meds', x: X(17), z: Z((rows > 1 ? 10.5 : 4) + 1.4), label: 'a crate of pharmaceuticals' }); if (rows > 2) L.loot.push({ type: 'tech', x: X(16), z: Z(17 + 1.4), label: 'a pallet of boxed electronics' });
  // forklift, a shipping container, pallets by the dock
  const fx = [6, w - 8, 3.5, w - 5].find((x) => !lane(x - 0.7, x + 0.7)) ?? 6, fz = d - 7.5; solid(fx - 0.6, 0.2, fz - 1.0, fx + 0.6, 1.3, fz + 0.8, 0xe8b020); deco(fx - 0.6, 1.3, fz - 0.2, fx + 0.6, 2.3, fz + 0.8, 0x1c1c1c, 'metal', { noTop: true }); deco(fx - 0.62, 2.25, fz - 0.25, fx + 0.62, 2.35, fz + 0.85, 0xe8b020); for (const e of [-0.5, 0.5]) { deco(fx + e - 0.05, 0, fz - 1.1, fx + e + 0.05, 2.6, fz - 1.0, 0x2a2a2e, 'metal'); deco(fx + e - 0.06, 0.08, fz - 2.2, fx + e + 0.06, 0.14, fz - 1.0, 0x2a2a2e, 'metal'); } for (const [e, z] of [[-0.62, fz - 0.6], [0.62, fz - 0.6], [-0.62, fz + 0.6], [0.62, fz + 0.6]]) cyl('flat', fx + e, z, 0.25, 0.25, 0, 0.5, 10, 0x1c1c1c);
  const cx0 = w - 3.2, cz0 = d - 13; if (d >= 24 && !lane(cx0, w - 0.4)) { solid(cx0, 0, cz0, w - 0.4, 2.6, cz0 + 6.1, 0x2a6a8a, 'metal'); for (let z = cz0 + 0.2; z < cz0 + 6; z += 0.3) deco(cx0 - 0.04, 0.1, z, cx0, 2.5, z + 0.12, 0x245a78, 'metal'); }
  const p0 = [15, w - 6, 3.0, 9].find((x) => !lane(x - 0.6, x + 2.0) && (x + 2.0 < fx - 0.8 || x - 0.6 > fx + 0.8)) ?? 15;
  for (let k = 0; k < 4; k++) { const px = p0 + (k % 2) * 1.4, pz = d - 3.5 - Math.floor(k / 2) * 1.4; deco(px - 0.6, 0, pz - 0.6, px + 0.6, 0.14, pz + 0.6, 0x8a6a3a); if (k % 2) deco(px - 0.55, 0.14, pz - 0.55, px + 0.55, 1.0, pz + 0.55, 0xa8845a); col(px - 0.6, pz - 0.6, px + 0.6, pz + 0.6, 0, k % 2 ? 1 : 0.15); }
  // the office in the north-east corner: a desk, cabinets, the safe, a window onto the floor
  const ox0 = w - 7, oz1 = 4.6; partition('z', 0, oz1, ox0, 3.0, [[oz1 - 1.6, oz1 - 0.7]], 0xd8d4c8, 'flat'); solid(ox0, 3.0, 0, w, 3.1, oz1, 0x8a8e94); partition('x', ox0, w, oz1, 3.0, [], 0xd8d4c8, 'flat');
  wq('winlight', 'x', ox0 + 1.0, ox0 + 4.0, 1.1, 2.3, oz1 + 0.07, 1, [0, 0, 1, 1], [0.5, 0.55, 0.6]);
  L.rooms.push({ x0: X(ox0), z0: Z(0), x1: X(w), z1: Z(oz1), y1: 3 });
  solid(ox0 + 2.0, 0.72, 1.0, ox0 + 3.8, 0.76, 1.9, 0x6a5a48, 'wood'); deco(ox0 + 2.6, 0.76, 1.1, ox0 + 3.1, 1.1, 1.15, 0x16171a); chair(ox0 + 2.9, 2.4, Math.PI, 0x2a2a2e); L.spots.officeChair = spot(ox0 + 2.9, 2.45, Math.PI, { y: 0.05 });
  for (let k = 0; k < 3; k++) solid(w - 0.6, 0, 0.3 + k * 0.6, w - 0.1, 1.35, 0.8 + k * 0.6, 0x6a7078, 'metal');
  L.safe = { x: X(ox0 + 0.6), z: Z(0.55), yaw: 0, stand: spot(ox0 + 0.6, 1.6, Math.PI) }; solid(ox0 + 0.2, 0, 0.12, ox0 + 1.0, 1.0, 0.9, 0x2a2e34, 'metal'); deco(ox0 + 0.45, 0.45, 0.9, ox0 + 0.75, 0.6, 0.93, [0.8, 0.8, 0.85], 'shiny');
  lampPanel(ox0 + 3.5, 2.3, 3.0);
  for (let x = 4; x < w; x += 8) for (let z = 5; z < d; z += 8) { deco(x - 0.01, H - 1.0, z - 0.01, x + 0.01, H, z + 0.01, 0x101010); cyl('flat', x, z, 0.45, 0.12, H - 1.3, H - 1.0, 10, 0x5a5e64, false); cyl('neon', x, z, 0.38, 0.38, H - 1.31, H - 1.3, 10, [2, 1.9, 1.6]); light(x, H - 1.6, z, [1, 0.95, 0.85], 0.55, 6.5); }
  L.spots.guard = spot(w / 2, d - 8, Math.PI); L.spots.patrol = [spot(10.8, Math.min(6, d - 4)), spot(10.8, Math.max(6, d * 0.66)), spot(3, d - 4), spot(w - 4, d - 4)]; L.spots.workers = [spot(5, 6.2, 0), spot(16, rows > 1 ? 12.6 : 6.2, 0), spot(fx, fz + 1.8, Math.PI)];
  L.amb = [0.52, 0.52, 0.5];
  L.areas.main = area(0, 0, w, d, { spawn: L.spots.front, tint: 0xf4f0e8, level: 0.9, lights: [[X(w / 2), H - 1.5, Z(8), 0xfff0d8, 30], [X(w / 2), H - 1.5, Z(22), 0xfff0d8, 30], [X(ox0 + 3.5), 2.6, Z(2.3), 0xf4f8ff, 8]] });
}

// ================================================================ the church: pews, the altar, candles, a confessional, stained glass
function buildChurch(sp) {
  const w = 14, d = 26, H = 9;
  room(0, 0, w, d, H, { floor: 'imarble', floorCol: 0xc8c0b0, wall: 0xe8dcc4, wallMat: 'iplaster', ceil: 0x3a2a1a, doors: [{ side: 's', a0: w / 2 - 1.1, a1: w / 2 + 1.1, h: 3.0 }] });
  doorLeaf('x', w / 2 - 1.05, w / 2 - 0.02, d, -1, 0x4a2a14, 2.9); doorLeaf('x', w / 2 + 0.02, w / 2 + 1.05, d, -1, 0x4a2a14, 2.9); L.spots.front = spot(w / 2, d - 1.2, Math.PI);
  B.flat('paint', X(w / 2 - 0.9), Z(1.5), X(w / 2 + 0.9), Z(d - 0.3), 0.006, 1, C(0x7a1420, 1));
  L.seats = [];
  for (let r = 0; r < 9; r++) { const z = 8 + r * 1.65; for (const [x0, x1] of [[0.8, w / 2 - 1.1], [w / 2 + 1.1, w - 0.8]]) { deco(x0, 0.42, z - 0.25, x1, 0.48, z + 0.25, 0x5a3a1e, 'wood'); deco(x0, 0.48, z + 0.22, x1, 1.0, z + 0.3, 0x5a3a1e, 'wood'); deco(x0, 0, z - 0.2, x0 + 0.06, 0.95, z + 0.3, 0x4a2a14, 'wood'); deco(x1 - 0.06, 0, z - 0.2, x1, 0.95, z + 0.3, 0x4a2a14, 'wood'); deco(x0, 0.25, z - 0.6, x1, 0.32, z - 0.48, 0x5a3a1e, 'wood'); col(x0, z - 0.3, x1, z + 0.32, 0, 1.0); for (let x = x0 + 0.4; x < x1 - 0.3; x += 0.75) L.seats.push({ x: X(x), z: Z(z), yaw: Math.PI, y: 0.15, anim: 'sit' }); } }
  // the altar on a step, candles, a cross, the lectern
  solid(1.5, 0, 0.2, w - 1.5, 0.35, 5.0, 0xb8a890, 'imarble'); solid(w / 2 - 1.4, 0.35, 1.2, w / 2 + 1.4, 1.35, 2.0, 0xe8e0d0, 'imarble'); deco(w / 2 - 1.45, 1.33, 1.15, w / 2 + 1.45, 1.36, 2.05, 0xf4f0e8);
  deco(w / 2 - 0.08, 3.0, 0.05, w / 2 + 0.08, 6.2, 0.2, 0x8a6a2a, 'shiny'); deco(w / 2 - 0.9, 5.0, 0.05, w / 2 + 0.9, 5.16, 0.2, 0x8a6a2a, 'shiny');
  for (let k = 0; k < 6; k++) { const x = w / 2 - 1.2 + k * 0.48; cyl('flat', x, 1.6, 0.03, 0.03, 1.36, 1.6 + (k % 2) * 0.1, 6, 0xf0ece0); cyl('neon', x, 1.6, 0.012, 0.0, 1.6 + (k % 2) * 0.1, 1.68 + (k % 2) * 0.1, 4, [3, 1.8, 0.6]); } light(w / 2, 2.0, 2.2, [1, 0.7, 0.35], 0.6, 3.5);
  solid(w / 2 + 2.8, 0.35, 3.4, w / 2 + 3.3, 1.5, 3.9, 0x5a3a1e, 'wood');
  // the votive rack by the door: light a candle
  const vx = 1.0, vz = d - 4.0; solid(vx - 0.4, 0, vz - 0.8, vx + 0.4, 0.95, vz + 0.8, 0x3a2414, 'wood'); for (let k = 0; k < 12; k++) { const cx = vx - 0.25 + (k % 3) * 0.25, cz = vz - 0.65 + Math.floor(k / 3) * 0.42; cyl('flat', cx, cz, 0.04, 0.04, 0.95, 1.02, 6, 0xc81c1c); if (k % 3 !== 1) cyl('neon', cx, cz, 0.01, 0, 1.02, 1.07, 4, [3, 1.8, 0.6]); } light(vx + 0.4, 1.3, vz, [1, 0.7, 0.35], 0.4, 2.2); L.spots.candles = spot(vx + 0.9, vz, -Math.PI / 2);
  // the confessional on the east wall
  const cfz = 12; solid(w - 1.4, 0, cfz - 1.2, w - 0.05, 2.6, cfz + 1.2, 0x4a2a14, 'wood'); for (const e of [-0.6, 0.6]) wq('shopAtlas', 'z', cfz + e - 0.35, cfz + e + 0.35, 0.2, 2.1, w - 1.41, -1, UV.curtain); L.spots.confess = spot(w - 1.9, cfz - 0.6, -Math.PI / 2);
  // stained glass down both walls and over the altar, organ pipes
  for (let z = 6; z < d - 3; z += 4) for (const [at, n] of [[0, 1], [w, -1]]) { wbox('z', z - 0.75, z + 0.75, 2.5, 6.5, at, n, 0.08, 0x2a2420, 'flat', { collide: false }); wq('venueGlow', 'z', z - 0.65, z + 0.65, 2.6, 6.4, at + n * 0.085, n, VUV.stained, [0.95, 0.95, 0.95]); light(at + n * 1.5, 4.5, z, [0.9, 0.7, 0.6], 0.32, 3.4); }
  wq('venueGlow', 'x', w / 2 - 1.6, w / 2 + 1.6, 6.6, 8.6, 0.02, 1, VUV.stained, [1, 1, 1]); light(w / 2, 7, 1.5, [1, 0.8, 0.6], 0.6, 5);
  for (let k = 0; k < 9; k++) cyl('shiny', 1.0 + k * 0.22, 0.5, 0.08, 0.08, 1.0, 2.6 + Math.sin(k * 0.7) * 0.8 + 0.8, 8, [0.85, 0.75, 0.45]); solid(0.6, 0, 0.2, 3.0, 1.0, 1.2, 0x3a2414, 'wood');
  picture('z', d - 6, d - 5, 1.6, 2.3, w, -1, VUV.hymns);
  for (let z = 6; z < d; z += 6) { deco(w / 2 - 0.01, H - 2.5, z - 0.01, w / 2 + 0.01, H, z + 0.01, 0x101010); for (let k = 0; k < 6; k++) { const a = k * TAU / 6; cyl('neon', w / 2 + Math.cos(a) * 0.5, z + Math.sin(a) * 0.5, 0.05, 0.04, H - 2.8, H - 2.6, 6, [2.6, 2, 1.2]); } light(w / 2, H - 3.0, z, [1, 0.8, 0.55], 0.55, 5); }
  L.spots.priest = spot(w / 2, 3.0, 0, { y: 0.35 }); L.spots.poorbox = spot(w - 1.2, d - 2.0, Math.PI / 2); solid(w - 0.7, 0, d - 2.3, w - 0.3, 1.0, d - 1.7, 0x5a3a1e, 'wood');
  L.amb = [0.42, 0.38, 0.34];
  L.areas.main = area(0, 0, w, d, { spawn: L.spots.front, tint: 0xffe8c8, level: 0.7, lights: [[X(w / 2), 6, Z(5), 0xffd8a8, 26], [X(w / 2), 6, Z(16), 0xffd0a0, 22], [X(1.4), 1.4, Z(d - 4), 0xffa050, 6]] });
}

// ================================================================ the fire station: two engines, gear racks, the kitchen, bunks
function buildFireStation(sp) {
  const w = 20, d = 22, H = 6, iw = !!sp.inworld, dx = iw ? w / 2 - 0.2 : 1.5; // in place the crew door is between the engine bays, as on the street
  room(0, 0, w, d, H, { floor: 'concrete', floorCol: 0xa8a8a0, wall: 0xd8ccb8, wallMat: 'ibrick', ceil: 0xc8c8c4, doors: [{ side: 's', a0: dx - 0.5, a1: dx + 0.5 }] });
  for (const x0 of [4, 11]) { wbox('x', x0, x0 + 4.6, 0, 4.6, d, -1, 0.06, 0x8a1414, 'metal', { collide: true }); for (let y = 0.3; y < 4.6; y += 0.4) wbox('x', x0 + 0.1, x0 + 4.5, y, y + 0.03, d - 0.06, -1, 0.02, 0x5a0a0a, 'metal', { collide: false }); }
  if (!iw) doorLeaf('x', 1.05, 1.95, d, -1, 0x8a1414); L.spots.front = spot(dx, d - 1.0, Math.PI);
  const engine = (x, z) => { solid(x - 1.2, 0.5, z - 4.2, x + 1.2, 3.0, z + 3.6, 0xb81414); deco(x - 1.22, 0.5, z + 1.6, x + 1.22, 3.3, z + 3.7, 0xb81414); deco(x - 1.1, 2.0, z + 3.6, x + 1.1, 3.0, z + 3.72, 0x1c2a3a); deco(x - 1.25, 1.2, z - 4.2, x + 1.25, 1.35, z + 3.6, 0xe8e8e8, 'shiny'); for (const e of [-1, 1]) for (const zz of [z - 2.8, z + 2.4]) cyl('flat', x + e * 1.15, zz, 0.5, 0.5, 0, 1.0, 12, 0x1c1c1c); deco(x - 0.9, 3.0, z - 3.8, x + 0.9, 3.15, z + 1.4, 0x8a8e94, 'metal'); cyl('neon', x - 0.8, z + 3.5, 0.1, 0.1, 3.3, 3.45, 8, [3, 0.3, 0.3]); cyl('neon', x + 0.8, z + 3.5, 0.1, 0.1, 3.3, 3.45, 8, [0.3, 0.6, 3]); wq('venueGlow', 'x', x - 0.6, x + 0.6, 2.4, 2.7, z + 3.73, 1, VUV.vs_station, [1, 1, 1]); };
  engine(6.3, d - 7.5); engine(13.3, d - 7.5);
  for (let x = 0.4; x < 3.4; x += 0.55) { deco(x, 0, 6, x + 0.5, 0.45, 6.5, 0x3a3a30); deco(x + 0.05, 0.6, 6.1, x + 0.45, 1.6, 6.4, 0xd8b030); deco(x + 0.1, 1.65, 6.15, x + 0.4, 1.95, 6.35, 0x1c1c1c); } col(0.4, 6, 3.4, 6.5, 0, 2);
  L.spots.gear = spot(1.9, 7.4, Math.PI);
  // kitchen and mess (north-west), bunk room (north-east)
  partition('x', 0, w, 5.0, H, [[3.0, 4.2], [14.0, 15.2]], 0xd8ccb8, 'ibrick');
  kitchen('x', 0.4, 6, 0, 1); solid(2.0, 0.72, 2.2, 6.0, 0.76, 3.2, 0x6a4a30, 'wood'); for (let k = 0; k < 4; k++) { chair(2.4 + k * 1.0, 1.7, 0, 0x2a2a2e); chair(2.4 + k * 1.0, 3.7, Math.PI, 0x2a2a2e); } L.spots.mess = [spot(2.4, 1.75, 0, { y: 0.05 }), spot(4.4, 3.65, Math.PI, { y: 0.05 }), spot(5.4, 1.75, 0, { y: 0.05 })];
  partition('z', 0, 5.0, 10, H, [[1.4, 2.4]], 0xd8ccb8, 'ibrick');
  for (let k = 0; k < 4; k++) { const bx = 11 + k * 2.2; bed(bx, 0.2, bx + 1.0, 2.2, 1, 0xf0ece4, 0x2a3a5a, 0x5a5e64); } L.spots.bunk = spot(12.5, 1.2, Math.PI, { y: 0.62 });
  L.rooms.push({ x0: X(0), z0: Z(0), x1: X(10), z1: Z(5), y1: H }, { x0: X(10), z0: Z(0), x1: X(w), z1: Z(5), y1: H });
  wq('venueGlow', 'x', 7, 10, 4.6, 5.3, 5.07, 1, VUV.vs_station, [1, 1, 1]);
  for (let x = 3; x < w; x += 5) for (let z = 8; z < d; z += 6) lampPanel(x, z, H); lampPanel(3, 2.5, H); lampPanel(15, 2.5, H);
  L.spots.axe = spot(w - 0.8, 9, -Math.PI / 2); deco(w - 0.12, 1.2, 8.6, w - 0.05, 2.0, 9.4, 0xc81c1c); deco(w - 0.15, 1.4, 8.8, w - 0.11, 1.9, 9.2, 0x8a8e94, 'shiny');
  L.areas.main = area(0, 0, w, d, { spawn: L.spots.front, tint: 0xf4f0e8, level: 1.0, lights: [[X(w / 2), H - 0.5, Z(14), 0xf4f8ff, 28], [X(3), H - 0.5, Z(2.5), 0xfff0d8, 10], [X(15), H - 0.5, Z(2.5), 0xf0f0ff, 8]] });
}

// ================================================================ the parking garage: three decks you drive between, numbered bays, parked cars
function buildGarage(sp) {
  const w = 30, d = 40, H = 3.2;
  for (let lv = 0; lv < 3; lv++) {
    const ox = lv * 40; room(ox, 0, ox + w, d, H, { floor: 'concrete', floorCol: 0x8a8a86, wall: 0xb8b8b0, wallMat: 'concrete', ceil: 0x9a9a94, doors: lv === 0 ? [{ side: 's', a0: w / 2 - 3.5, a1: w / 2 + 3.5, h: 2.8 }] : [] });
    for (let z = 4; z < d - 4; z += 2.8) for (const x of [0.2, w - 5.4]) { B.flat('paint', X(ox + x), Z(z - 0.04), X(ox + x + 5.2), Z(z + 0.04), 0.005, 1, C(0xe8e8e0, 1)); }
    for (let k = 0; k < 6; k++) { const z = 6 + k * 5.6; for (const x of [9.5, w - 9.5]) { solid(ox + x - 0.3, 0, z - 0.3, ox + x + 0.3, H, z + 0.3, 0xb8b8b0, 'concrete'); deco(ox + x - 0.31, 0, z - 0.31, ox + x + 0.31, 0.8, z + 0.31, 0xd8b020); } }
    B.flat('paint', X(ox + w / 2 - 0.08), Z(2), X(ox + w / 2 + 0.08), Z(d - 2), 0.005, 1, C(0xd8b020, 1));
    for (let z = 4; z < d; z += 6) for (const x of [5, w / 2, w - 5]) lampPanel(ox + x, z, H, [0.9, 0.95, 1]);
    wq('venueGlow', 'z', d / 2 - 1.2, d / 2 + 1.2, 2.0, 2.55, ox + 0.02, 1, VUV.vs_parking, [1, 1, 1]); for (const [at, n] of [[ox, 1], [ox + w, -1]]) windowView('z', 6, d - 6, 1.0, 2.6, at, n, 0x8a8a86);
    L.areas['deck' + lv] = area(ox, 0, ox + w, d, { spawn: spot(ox + w / 2, d - 3, Math.PI), tint: 0xe8f0ff, level: 0.85, lights: [[X(ox + w / 2), H - 0.3, Z(10), 0xe8f0ff, 20], [X(ox + w / 2), H - 0.3, Z(28), 0xe8f0ff, 20], [X(ox + 5), H - 0.3, Z(20), 0xe8f0ff, 10]] });
    L.spots['ramp' + lv] = { up: spot(ox + w / 2 + 3.5, 3.0, Math.PI), down: spot(ox + w / 2 - 3.5, 3.0, Math.PI) };
    // ramps up and down at the north end, painted arrows
    B.flat('paint', X(ox + w / 2 + 1.5), Z(0.3), X(ox + w / 2 + 5.5), Z(5), 0.006, 1, C(0x5a5a56, 1)); B.flat('paint', X(ox + w / 2 - 5.5), Z(0.3), X(ox + w / 2 - 1.5), Z(5), 0.006, 1, C(0x5a5a56, 1));
    L.bays = L.bays || []; for (let z = 5.4; z < d - 4; z += 2.8) for (const [x, yaw] of [[2.6, Math.PI / 2], [w - 2.6, -Math.PI / 2]]) L.bays.push({ lv, ...spot(ox + x, z, yaw) });
  }
  L.spots.front = spot(w / 2, d - 2.5, Math.PI); L.spots.exitDrive = spot(w / 2, d - 3, 0);
  L.areas.main = L.areas.deck0;
}
