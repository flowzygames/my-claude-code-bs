// The mod-shop workshop and the safehouse garage: two rooms far east of the city (x 22100+, clear of every other set),
// built the first time they are needed. Static geometry is baked into vertex colours (fixture light pools, contact
// shadows) like the other interiors; what moves or changes per visit (the lift runways, the brand signs, the accent
// neon) is a handful of plain meshes.
//
//   workshop: 26 x 22 m, 7 m high. The bay door is in the south wall; the car rolls north onto the four-post lift in
//             the middle. Tool wall (west), tyre racks and rim wall (east), paint booth (north-east), parts wall and
//             logo (north), office and waiting chairs (south). A second lift holds a customer car in the air.
//   garage:   20 x 14 m, 4.4 m high, four bays along the north wall, the roll-up door and a side door in the south wall.
import * as THREE from 'three';
import { G } from '../g.js';
import { Builder, lin } from './geo.js';
import { MATS } from './city.js';

export const WS = { x: 22100, z: 600, w: 26, d: 22, h: 7 };
export const GR = { x: 22100, z: 900, w: 20, d: 14, h: 4.4 };

let B = null, OX = 0, OZ = 0, L = null;
const C = (hex, m = 1.2) => lin(hex, m);
const col3 = (h, m) => (Array.isArray(h) ? h : C(h, m));
const rnd = (() => { let s = 1234567; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
// axis-aligned box in room-local metres; o.col adds a collider
function bx(mat, x0, y0, z0, x1, y1, z1, hex, o = {}) {
  if (x1 < x0) [x0, x1] = [x1, x0]; if (z1 < z0) [z0, z1] = [z1, z0];
  B.box(mat, OX + x0, y0, OZ + z0, OX + x1, y1, OZ + z1, { col: col3(hex, o.mul), tileW: o.tw || 2, tileH: o.th || 2, noTop: o.noTop, sides: o.sides, bottom: o.bottom });
  if (o.col) G.col.addBox(OX + x0, OZ + z0, OX + x1, OZ + z1, y0, y1, { noCam: y1 < 1.7 });
}
function cy(mat, x, z, r0, r1, y0, y1, n, hex, cap = true) { B.cyl(mat, OX + x, OZ + z, r0, r1, y0, y1, n, col3(hex), 2, 2, cap); }
function bm(mat, ax, ay, az, bx2, by, bz, t, hex) { B.beam(mat, OX + ax, ay, OZ + az, OX + bx2, by, OZ + bz, t, col3(hex)); }
function light(x, y, z, hex, k = 0.6, rad = 6) { const c = new THREE.Color(hex); L.push([OX + x, y, OZ + z, c, k, rad]); }
// a glowing fluorescent tube fitting (and its light pool)
function tube(x, z, y, len, alongX = false, hex = 0xf4f8ff, k = 0.42) {
  const hl = len / 2, w = 0.09;
  if (alongX) { bx('flat', x - hl - 0.03, y, z - w - 0.03, x + hl + 0.03, y + 0.08, z + w + 0.03, 0x3a3c40); bx('neon', x - hl, y - 0.03, z - w, x + hl, y, z + w, C(hex, 1.6)); }
  else { bx('flat', x - w - 0.03, y, z - hl - 0.03, x + w + 0.03, y + 0.08, z + hl + 0.03, 0x3a3c40); bx('neon', x - w, y - 0.03, z - hl, x + w, y, z + hl, C(hex, 1.6)); }
  light(x, y - 0.5, z, hex, k, 4.5 + len);
}
// a tessellated quad (so the baked light varies across it)
function grid(mat, o, U, V, lu, lv, n, col, tu = 2, tv = 2, cell = 0.8) {
  const nu = Math.max(1, Math.round(lu / cell)), nv = Math.max(1, Math.round(lv / cell));
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const a0 = i / nu * lu, a1 = (i + 1) / nu * lu, b0 = j / nv * lv, b1 = (j + 1) / nv * lv;
    const P = (a, b) => [OX + o[0] + U[0] * a + V[0] * b, o[1] + U[1] * a + V[1] * b, OZ + o[2] + U[2] * a + V[2] * b];
    const p0 = P(a0, b0), p1 = P(a1, b0), p2 = P(a1, b1), p3 = P(a0, b1);
    B.quad(mat, p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], p2[0], p2[1], p2[2], p3[0], p3[1], p3[2], n[0], n[1], n[2], a0 / tu, b0 / tv, a1 / tu, b1 / tv, col[0], col[1], col[2]);
  }
}
// a flat decal on the floor (paint lines, oil stains)
function floorPaint(x0, z0, x1, z1, hex, y = 0.012) { B.flat('paint', OX + x0, OZ + z0, OX + x1, OZ + z1, y, 1, col3(hex)); }
// a quad from four points, turned to face n whatever order the points came in
function q4(mat, a, b, c, d, n, col) {
  const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
  if ((uy * vz - uz * vy) * n[0] + (uz * vx - ux * vz) * n[1] + (ux * vy - uy * vx) * n[2] < 0) B.quad(mat, ...d, ...c, ...b, ...a, n[0], n[1], n[2], 0, 0, 1, 1, col[0], col[1], col[2]);
  else B.quad(mat, ...a, ...b, ...c, ...d, n[0], n[1], n[2], 0, 0, 1, 1, col[0], col[1], col[2]);
}
// a tyre with its axis along x or z (stood on a rack), or flat (axis y): tread band, two sidewalls, optional rim face
function tyre(x, y, z, r, w, axis, hex = 0x141416, rim = null) {
  const n = 12, ri = r * 0.62, c = col3(hex, 1.1), cs = col3(0x202024, 1.1), rc = rim ? col3(rim, 1) : null;
  const P = (a, rr, s) => { const ca = Math.cos(a) * rr, sa = Math.sin(a) * rr; return axis === 'x' ? [OX + x + s, y + sa, OZ + z + ca] : axis === 'z' ? [OX + x + ca, y + sa, OZ + z + s] : [OX + x + ca, y + s, OZ + z + sa]; };
  const N = (a) => { const ca = Math.cos(a), sa = Math.sin(a); return axis === 'x' ? [0, sa, ca] : axis === 'z' ? [ca, sa, 0] : [ca, 0, sa]; };
  const ax = axis === 'x' ? [1, 0, 0] : axis === 'z' ? [0, 0, 1] : [0, 1, 0], nax = [-ax[0], -ax[1], -ax[2]];
  for (let i = 0; i < n; i++) {
    const a0 = i / n * Math.PI * 2, a1 = (i + 1) / n * Math.PI * 2;
    q4('flat', P(a0, r, -w / 2), P(a1, r, -w / 2), P(a1, r, w / 2), P(a0, r, w / 2), N((a0 + a1) / 2), c);
    for (const sg of [-1, 1]) q4('flat', P(a0, ri, sg * w / 2), P(a1, ri, sg * w / 2), P(a1, r, sg * w / 2), P(a0, r, sg * w / 2), sg > 0 ? ax : nax, cs);
    if (rc) for (const sg of [-1, 1]) q4('shiny', P(a0, ri * 0.22, sg * w * 0.3), P(a1, ri * 0.22, sg * w * 0.3), P(a1, ri, sg * w * 0.32), P(a0, ri, sg * w * 0.32), sg > 0 ? ax : nax, rc);
  }
}
// a rim hung on a wall facing -x or +x: a dish ring, spokes and a hub
function wallRim(x, y, z, r, face, hex, spokes = 5) {
  const c = col3(hex, 1), n = 14, nf = [face, 0, 0];
  for (let i = 0; i < n; i++) { const a0 = i / n * Math.PI * 2, a1 = (i + 1) / n * Math.PI * 2; const p = (a, rr, dd) => [OX + x + face * dd, y + Math.sin(a) * rr, OZ + z + Math.cos(a) * rr];
    q4('shiny', p(a0, r * 0.8, 0.05), p(a1, r * 0.8, 0.05), p(a1, r, 0.07), p(a0, r, 0.07), nf, c); }
  for (let k = 0; k < spokes; k++) { const a = k / spokes * Math.PI * 2; bm('shiny', x + face * 0.05, y, z, x + face * 0.05, y + Math.sin(a) * r * 0.82, z + Math.cos(a) * r * 0.82, 0.07, hex); }
  bx('shiny', x + Math.min(0, face) * 0.09 + Math.max(0, face) * 0.03, y - r * 0.16, z - r * 0.16, x + Math.min(0, face) * 0.03 + Math.max(0, face) * 0.09, y + r * 0.16, z + r * 0.16, hex);
}
// four-post lift: posts, crossbeams and (optionally baked) runways at height h
function liftPosts(cx, cz, halfW, halfL, h = 2.3, hex = 0x2a5aa8, top = true) {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const x = cx + sx * halfW, z = cz + sz * halfL; bx('metal', x - 0.14, 0, z - 0.14, x + 0.14, h, z + 0.14, hex, { col: true }); bx('flat', x - 0.24, 0, z - 0.24, x + 0.24, 0.03, z + 0.24, 0x2a2c30); bx('flat', x - 0.15, 1.2, z - 0.15, x + 0.15, 1.24, z + 0.15, 0xe8c020); }
  if (top) for (const sz of [-1, 1]) bx('metal', cx - halfW - 0.14, h - 0.24, cz + sz * halfL - 0.12, cx + halfW + 0.14, h, cz + sz * halfL + 0.12, hex);
  else for (const sx of [-1, 1]) for (const sz of [-1, 1]) bx('flat', cx + sx * halfW - 0.17, h, cz + sz * halfL - 0.17, cx + sx * halfW + 0.17, h + 0.06, cz + sz * halfL + 0.17, 0xe8c020);
  // control box with a red mushroom button
  bx('flat', cx + halfW + 0.15, 1.0, cz + halfL - 0.4, cx + halfW + 0.33, 1.45, cz + halfL - 0.1, 0x2a2c30); cy('flat', cx + halfW + 0.36, cz + halfL - 0.25, 0.04, 0.04, 1.3, 1.34, 8, 0xd82020);
}
function runwaysBaked(cx, cz, halfW, len, y) { for (const sx of [-1, 1]) { const x = cx + sx * halfW * 0.48; bx('metal', x - 0.32, y - 0.12, cz - len / 2, x + 0.32, y, cz + len / 2, 0x3a3e46); bx('flat', x - 0.33, y, cz - len / 2, x - 0.28, y + 0.06, cz + len / 2, 0xe8c020); bx('flat', x + 0.28, y, cz - len / 2, x + 0.33, y + 0.06, cz + len / 2, 0xe8c020); } }
// yellow and black hazard stripes on a vertical post face (alternating blocks)
function hazardPost(x0, z0, x1, z1, y0, y1) { const n = Math.round((y1 - y0) / 0.3); for (let i = 0; i < n; i++) bx('flat', x0, y0 + i * (y1 - y0) / n, z0, x1, y0 + (i + 1) * (y1 - y0) / n, z1, i % 2 ? 0x141416 : 0xe8c020); }
// shelving with boxes on it
function shelfWall(x0, z0, x1, z1, levels, h, boxCols) {
  const alongX = Math.abs(x1 - x0) > Math.abs(z1 - z0);
  for (const e of alongX ? [x0, x1] : [z0, z1]) { if (alongX) bx('metal', e - 0.04, 0, z0, e + 0.04, h, z1, 0x3a5a8a); else bx('metal', x0, 0, e - 0.04, x1, h, e + 0.04, 0x3a5a8a); }
  for (let k = 0; k < levels; k++) {
    const y = 0.12 + k * (h - 0.2) / levels; bx('metal', x0, y, z0, x1, y + 0.04, z1, 0x8a8e94);
    let a = alongX ? x0 + 0.08 : z0 + 0.08; const end = alongX ? x1 - 0.08 : z1 - 0.08, dep = alongX ? Math.abs(z1 - z0) : Math.abs(x1 - x0);
    while (a < end - 0.2) { const w = 0.2 + rnd() * 0.45, bh = 0.18 + rnd() * ((h - 0.2) / levels - 0.3), c = boxCols[Math.floor(rnd() * boxCols.length)], dd = dep * (0.55 + rnd() * 0.4);
      if (alongX) bx('flat', a, y + 0.04, z0 + (z1 > z0 ? 0.04 : -0.04), Math.min(end, a + w), y + 0.04 + bh, z0 + (z1 > z0 ? dd : -dd), c); else bx('flat', x0 + (x1 > x0 ? 0.04 : -0.04), y + 0.04, a, x0 + (x1 > x0 ? dd : -dd), y + 0.04 + bh, Math.min(end, a + w), c);
      a += w + 0.03 + rnd() * 0.1; }
  }
}
// rolling tool chest with drawer lines, facing +x / -x / +z / -z
function toolChest(x0, z0, x1, z1, h, face, hex = 0xb8241c) {
  bx('flat', x0, 0.1, z0, x1, h, z1, hex); for (const [ax, az] of [[x0 + 0.08, z0 + 0.08], [x1 - 0.08, z0 + 0.08], [x0 + 0.08, z1 - 0.08], [x1 - 0.08, z1 - 0.08]]) cy('flat', ax, az, 0.05, 0.05, 0, 0.1, 6, 0x101012);
  const n = 6;
  for (let i = 1; i < n; i++) { const y = 0.1 + i * (h - 0.1) / n; if (face === 'x') bx('flat', x1, y - 0.012, z0 + 0.04, x1 + 0.01, y + 0.012, z1 - 0.04, 0x2a0a0a); else if (face === '-x') bx('flat', x0 - 0.01, y - 0.012, z0 + 0.04, x0, y + 0.012, z1 - 0.04, 0x2a0a0a); else if (face === 'z') bx('flat', x0 + 0.04, y - 0.012, z1, x1 - 0.04, y + 0.012, z1 + 0.01, 0x2a0a0a); else bx('flat', x0 + 0.04, y - 0.012, z0 - 0.01, x1 - 0.04, y + 0.012, z0, 0x2a0a0a); }
  for (let i = 0; i < n; i++) { const y = 0.1 + (i + 0.5) * (h - 0.1) / n; if (face === 'x') bx('shiny', x1, y - 0.015, (z0 + z1) / 2 - 0.15, x1 + 0.03, y + 0.015, (z0 + z1) / 2 + 0.15, 0xc8c8cc); else if (face === '-x') bx('shiny', x0 - 0.03, y - 0.015, (z0 + z1) / 2 - 0.15, x0, y + 0.015, (z0 + z1) / 2 + 0.15, 0xc8c8cc); else if (face === 'z') bx('shiny', (x0 + x1) / 2 - 0.15, y - 0.015, z1, (x0 + x1) / 2 + 0.15, y + 0.015, z1 + 0.03, 0xc8c8cc); else bx('shiny', (x0 + x1) / 2 - 0.15, y - 0.015, z0 - 0.03, (x0 + x1) / 2 + 0.15, y + 0.015, z0, 0xc8c8cc); }
  bx('flat', x0 - 0.01, h, z0 - 0.01, x1 + 0.01, h + 0.03, z1 + 0.01, 0x1c1c1e);
}
// a pegboard on the west wall (x = 0) with tools hung on it
function pegboard(z0, z1, y0, y1) {
  bx('flat', 0.02, y0, z0, 0.06, y1, z1, 0xb08a5a);
  for (let z = z0 + 0.25; z < z1 - 0.2; z += 0.32 + rnd() * 0.2) {
    const kind = rnd(), y = y0 + 0.2 + rnd() * (y1 - y0 - 0.9);
    if (kind < 0.45) { const l = 0.25 + rnd() * 0.3; bx('shiny', 0.06, y, z - 0.025, 0.09, y + l, z + 0.025, 0xb8bcc4); bx('shiny', 0.06, y + l, z - 0.06, 0.09, y + l + 0.08, z + 0.06, 0xb8bcc4); } // spanner
    else if (kind < 0.7) { bx('flat', 0.06, y, z - 0.03, 0.1, y + 0.22, z + 0.03, rnd() < 0.5 ? 0xc82820 : 0xe8b818); bx('shiny', 0.06, y + 0.22, z - 0.015, 0.09, y + 0.42, z + 0.015, 0xc8c8cc); } // screwdriver
    else if (kind < 0.85) { bx('flat', 0.06, y, z - 0.025, 0.1, y + 0.3, z + 0.025, 0x5a3a22); bx('flat', 0.06, y + 0.3, z - 0.09, 0.12, y + 0.38, z + 0.09, 0x2a2c30); } // hammer
    else { bx('flat', 0.06, y, z - 0.12, 0.14, y + 0.22, z + 0.12, 0xd86a1a); } // a power-tool case
  }
}
// bake: ambient + light pools + contact shadow where surfaces meet the room shell
const EMIT = new Set(['neon', 'nightglow', 'signs']);
const ss = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function bake(bd, R, lights, amb) {
  const Ls = lights.map(([x, y, z, c, k = 1, rad = 5]) => ({ x, y, z, r: c.r * k, g: c.g * k, b: c.b * k, R2: rad * rad }));
  for (const [name, k] of bd.buckets) {
    if (EMIT.has(name)) continue;
    const p = k.p, n = k.n, c = k.c, nv = p.length / 3;
    for (let i = 0; i < nv; i++) {
      const px = p[i * 3], py = p[i * 3 + 1], pz = p[i * 3 + 2], nx = n[i * 3], ny = n[i * 3 + 1], nz = n[i * 3 + 2];
      let lr = amb[0], lg = amb[1], lb = amb[2];
      for (const l of Ls) { const dx = l.x - px, dy = l.y - py, dz = l.z - pz, d2 = dx * dx + dy * dy + dz * dz + 0.02, d = Math.sqrt(d2), lam = Math.max(0, (dx * nx + dy * ny + dz * nz) / d * 0.7 + 0.3), att = 1 / (1 + d2 / l.R2); lr += l.r * att * lam; lg += l.g * att * lam; lb += l.b * att * lam; }
      const dw = Math.min(px - R.x0, R.x1 - px, pz - R.z0, R.z1 - pz); let ao = 1;
      if (ny > 0.7) ao *= 0.62 + 0.38 * ss(0, 1.2, dw) * (py < 0.05 ? 1 : 0.5 + 0.5 * ss(0, 0.5, dw + 0.3));
      else if (ny < -0.7) ao *= 0.7 + 0.3 * ss(0, 1.0, dw);
      else { ao *= 0.6 + 0.4 * ss(0, 0.9, py - R.y0); ao *= 0.76 + 0.24 * ss(0, 0.7, R.y1 - py); const dc = Math.abs(nx) > 0.5 ? Math.min(pz - R.z0, R.z1 - pz) : Math.min(px - R.x0, R.x1 - px); ao *= 0.74 + 0.26 * ss(0, 0.8, dc); }
      c[i * 3] *= Math.min(1.8, lr) * ao; c[i * 3 + 1] *= Math.min(1.8, lg) * ao; c[i * 3 + 2] *= Math.min(1.8, lb) * ao;
    }
  }
}
// the shell: floor, ceiling, walls with a painted dado, colliders, a gap in the south wall for the bay door
function shell(R0, floorHex, wallHex, dadoHex, ceilHex, doorX0, doorX1, doorH) {
  const { w, d, h } = R0;
  grid('concrete', [0, 0, d], [1, 0, 0], [0, 0, -1], w, d, [0, 1, 0], C(floorHex, 1.1), 3, 3);
  grid('metal', [0, h, 0], [1, 0, 0], [0, 0, 1], w, d, [0, -1, 0], C(ceilHex, 1), 3, 3, 1.4);
  const wall = (o, U, len, n) => { grid('concrete', o, U, [0, 1, 0], len, h, n, C(wallHex, 1.15), 3, 3, 1.0); };
  wall([0, 0, 0], [1, 0, 0], w, [0, 0, 1]); wall([w, 0, 0], [0, 0, 1], d, [-1, 0, 0]); wall([0, 0, d], [0, 0, -1], d, [1, 0, 0]);
  // south wall in two pieces either side of the door, and a header above it
  grid('concrete', [doorX0, 0, d], [-1, 0, 0], [0, 1, 0], doorX0, h, [0, 0, -1], C(wallHex, 1.15), 3, 3);
  grid('concrete', [w, 0, d], [-1, 0, 0], [0, 1, 0], w - doorX1, h, [0, 0, -1], C(wallHex, 1.15), 3, 3);
  grid('concrete', [doorX1, doorH, d], [-1, 0, 0], [0, 1, 0], doorX1 - doorX0, h - doorH, [0, 0, -1], C(wallHex, 1.15), 3, 3);
  // dado band (painted lower wall)
  bx('flat', 0, 0, 0.0, w, 1.2, 0.03, dadoHex, { sides: 's', noTop: true }); bx('flat', w - 0.03, 0, 0, w, 1.2, d, dadoHex, { sides: 'w', noTop: true }); bx('flat', 0, 0, 0, 0.03, 1.2, d, dadoHex, { sides: 'e', noTop: true });
  bx('flat', 0, 0, d - 0.03, doorX0, 1.2, d, dadoHex, { sides: 'n', noTop: true }); bx('flat', doorX1, 0, d - 0.03, w, 1.2, d, dadoHex, { sides: 'n', noTop: true });
  const t = 0.4; G.col.addBox(OX - t, OZ - t, OX + w + t, OZ, 0, h + 1); G.col.addBox(OX - t, OZ + d, OX + w + t, OZ + d + t, 0, h + 1); G.col.addBox(OX - t, OZ, OX, OZ + d, 0, h + 1); G.col.addBox(OX + w, OZ, OX + w + t, OZ + d, 0, h + 1);
  G.col.addBox(OX, OZ, OX + w, OZ + d, h, h + 1.5);
}
// the inside of a roll-up door (slats) in the south wall
function rollDoor(x0, x1, z, h, hex = 0x6a6e74) {
  bx('metal', x0, 0, z - 0.06, x1, h, z - 0.02, hex, { sides: 'n', noTop: true });
  for (let y = 0.3; y < h; y += 0.3) bx('flat', x0, y - 0.02, z - 0.08, x1, y, z - 0.06, 0x3a3e44, { sides: 'n' });
  bx('flat', x0, 0.95, z - 0.1, x1, 1.0, z - 0.06, 0x2a2c30); // handle rail
  hazardPost(x0 - 0.3, z - 0.3, x0, z, 0, h); hazardPost(x1, z - 0.3, x1 + 0.3, z, 0, h);
  bx('metal', x0 - 0.3, h, z - 0.5, x1 + 0.3, h + 0.5, z, 0x3a3e44); // the drum housing
}
function finish(R0, amb, extra = []) {
  bake(B, { x0: OX, z0: OZ, x1: OX + R0.w, z1: OZ + R0.d, y0: 0, y1: R0.h }, [...L, ...extra], amb);
  const g = new THREE.Group(); B.build(MATS, g, { noShadow: true }); g.visible = false; G.scene.add(g); return g;
}

// ---------------------------------------------------------------- interior signs: one painted atlas per visit (the logo changes)
export const SIGN_CELLS = { logo: [0, 0, 1024, 256], booth: [0, 256, 512, 128], smoke: [512, 256, 512, 128], p0: [0, 384, 256, 256], p1: [256, 384, 256, 256], p2: [512, 384, 256, 256], p3: [768, 384, 256, 256], rates: [0, 640, 512, 256], makers: [512, 640, 512, 256], exit: [0, 896, 256, 128], garage: [256, 896, 768, 128] };
export function paintSigns(canvas, brand) {
  const x = canvas.getContext('2d'), H = '"Bebas Neue","Arial Narrow",Impact,sans-serif', BODY = '"Rajdhani","Trebuchet MS",sans-serif';
  x.fillStyle = '#000'; x.fillRect(0, 0, 1024, 1024);
  const cell = (k, bg, fn) => { const [cx, cyy, w, h] = SIGN_CELLS[k]; x.save(); x.beginPath(); x.rect(cx, cyy, w, h); x.clip(); x.fillStyle = bg; x.fillRect(cx, cyy, w, h); x.translate(cx, cyy); fn(w, h); x.restore(); };
  const txt = (t, px, py, size, colr, font = H, align = 'center', glow = 0) => { x.font = `bold ${size}px ${font}`; x.textAlign = align; x.textBaseline = 'middle'; if (glow) { x.shadowColor = colr; x.shadowBlur = glow; } x.fillStyle = colr; x.fillText(t, px, py); x.shadowBlur = 0; };
  const fit = (t, max, size, font = H) => { x.font = `bold ${size}px ${font}`; while (x.measureText(t).width > max && size > 10) { size -= 2; x.font = `bold ${size}px ${font}`; } return size; };
  const a = '#' + brand.accent.toString(16).padStart(6, '0'), b = '#' + brand.accent2.toString(16).padStart(6, '0');
  cell('logo', '#0c0d10', (w, h) => {
    x.fillStyle = a; x.fillRect(0, h - 26, w, 26); x.fillStyle = b; x.fillRect(0, h - 34, w, 8);
    for (let i = 0; i < 9; i++) { x.fillStyle = `rgba(255,255,255,${0.03 + (i % 2) * 0.02})`; x.fillRect(i * 120 - 40, 0, 60, h - 34); }
    const s = fit(brand.sign, w - 80, 150); txt(brand.sign, w / 2, 96, s, a, H, 'center', 18); txt(brand.tag.toUpperCase(), w / 2, 190, fit(brand.tag.toUpperCase(), w - 120, 40, BODY), '#e8eaee', BODY);
  });
  cell('booth', '#f0f0ec', (w, h) => { x.fillStyle = '#1a4fc8'; x.fillRect(0, 0, 18, h); x.fillRect(w - 18, 0, 18, h); txt('PAINT BOOTH', w / 2, 50, 76, '#14161a'); txt('RESPIRATOR REQUIRED · NO SNEEZING', w / 2, 102, 26, '#c82020', BODY); });
  cell('smoke', '#c82020', (w, h) => { txt('NO SMOKING', w / 2, 46, 70, '#ffffff'); txt('WE HAVE ENOUGH FUMES ALREADY', w / 2, 100, 26, '#ffe0d8', BODY); void h; });
  const posters = brand.posters;
  ['p0', 'p1', 'p2', 'p3'].forEach((k, i) => cell(k, ['#1c1e24', '#e8dcc0', '#14281c', '#2a1414'][i], (w, h) => {
    const p = posters[i % posters.length], fg = i === 1 ? '#1c1c1c' : '#f0f0f0';
    x.strokeStyle = i === 1 ? '#1c1c1c' : a; x.lineWidth = 6; x.strokeRect(10, 10, w - 20, h - 20);
    const lines = p.split('|'); lines.forEach((ln, j) => txt(ln, w / 2, h / 2 + (j - (lines.length - 1) / 2) * 44, fit(ln, w - 44, j === 0 ? 46 : 34), j === 0 ? (i === 1 ? '#b8241c' : a) : fg));
  }));
  cell('rates', '#101214', (w, h) => {
    txt('LABOUR RATES', w / 2, 34, 48, a);
    const rows = [['STANDARD', '$90 / HR'], ['IF YOU WATCH', '$120 / HR'], ['IF YOU HELP', '$200 / HR'], ['IF YOU "KNOW A GUY"', 'GO SEE HIM']];
    rows.forEach((r, j) => { txt(r[0], 28, 92 + j * 40, 30, '#e8eaee', BODY, 'left'); txt(r[1], w - 28, 92 + j * 40, 30, b === '#1c1c1e' ? '#ffd23d' : b, BODY, 'right'); });
    void h;
  });
  cell('makers', '#e8e8e4', (w, h) => {
    txt('AUTHORISED DEALER', w / 2, 32, 34, '#1c1c1c', BODY);
    const m = ['VANTOR', 'GEARHAUS', 'CLAMPCO', 'LOWRISE', 'SPOOLWRIGHT', 'PLATELINE', 'ORBITAL', 'HALO-GLO'];
    m.forEach((n, j) => { const cx = 70 + (j % 4) * 124, cyy = 100 + Math.floor(j / 4) * 90; x.fillStyle = ['#1a4fc8', '#c82020', '#1c1c1c', '#2f8a52'][j % 4]; x.fillRect(cx - 58, cyy - 30, 116, 60); txt(n, cx, cyy, fit(n, 104, 30), '#ffffff'); });
    void h;
  });
  cell('exit', '#0c4a1c', (w, h) => txt('EXIT', w / 2, h / 2, 84, '#7dff6a', H, 'center', 10));
  cell('garage', '#101214', (w, h) => { txt(brand.garage || 'PRIVATE GARAGE', w / 2, h / 2 - 8, fit(brand.garage || 'PRIVATE GARAGE', w - 60, 70), '#ffd23d'); txt('RESIDENTS ONLY · TOW-AWAY ZONE', w / 2, h - 22, 22, '#9aa3b0', BODY); });
}
// a plane showing one atlas cell, on a wall facing +x/-x/+z/-z
function signPlane(mat, cell, cx, cy2, cz, w, h, face) {
  const g = new THREE.PlaneGeometry(w, h), [u, v, cw, ch] = SIGN_CELLS[cell], uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (u + uv.getX(i) * cw) / 1024, 1 - (v + (1 - uv.getY(i)) * ch) / 1024);
  const m = new THREE.Mesh(g, mat); m.position.set(cx, cy2, cz);
  m.rotation.y = face === '+x' ? Math.PI / 2 : face === '-x' ? -Math.PI / 2 : face === '-z' ? Math.PI : 0;
  return m;
}

// ---------------------------------------------------------------- the workshop
export function buildWorkshop() {
  B = new Builder(); OX = WS.x; OZ = WS.z; L = [];
  const { w, d, h } = WS, cx = 13, cz = 10.5;
  shell(WS, 0x8e9092, 0xb4b6b4, 0x3a4048, 0x2a2c30, 10, 16, 4.6);
  rollDoor(10, 16, d, 4.6);
  // ---- roof trusses and lights
  for (let z = 2; z < d; z += 4) { bx('metal', 0, h - 0.5, z - 0.08, w, h - 0.3, z + 0.08, 0x4a4e56); for (let x2 = 1; x2 < w; x2 += 2) bm('metal', x2, h - 0.3, z, x2 + 1, h - 0.06, z, 0.06, 0x4a4e56); }
  for (const tx of [4, 9, 17, 22]) for (const tz of [4.5, 10.5, 16.5]) tube(tx, tz, h - 0.55, 2.4);
  for (const tz of [7.5, 10.5, 13.5]) tube(cx, tz, h - 0.55, 2.6, true, 0xffffff, 0.55); // over the lift
  light(cx, 4.5, cz, 0xffffff, 0.9, 9);
  // ---- the main lift (runways are separate meshes, see Workshop.lift)
  liftPosts(cx, cz, 1.75, 2.95, 2.6, 0x2a5aa8, false); // no top crossbeams: they would cut across the orbit camera
  floorPaint(cx - 2.3, cz - 3.6, cx + 2.3, cz - 3.5, 0xe8c020); floorPaint(cx - 2.3, cz + 3.5, cx + 2.3, cz + 3.6, 0xe8c020); floorPaint(cx - 2.3, cz - 3.6, cx - 2.2, cz + 3.6, 0xe8c020); floorPaint(cx + 2.2, cz - 3.6, cx + 2.3, cz + 3.6, 0xe8c020);
  for (let z2 = cz - 3.4; z2 < cz + 3.4; z2 += 0.9) floorPaint(cx - 2.25, z2, cx - 2.0, z2 + 0.45, 0xe8c020, 0.013);
  // drain grille and the guide line in from the door
  bx('flat', cx - 2, 0, cz + 4.4, cx + 2, 0.015, cz + 4.75, 0x2a2c30); for (let x2 = cx - 1.9; x2 < cx + 1.9; x2 += 0.12) bx('flat', x2, 0.015, cz + 4.42, x2 + 0.04, 0.02, cz + 4.73, 0x101012);
  for (let z2 = cz + 5; z2 < d - 0.4; z2 += 1.1) floorPaint(cx - 0.06, z2, cx + 0.06, z2 + 0.6, 0xf0f0f0);
  // oil stains
  for (const [sx, sz, r] of [[cx + 0.6, cz - 1, 0.6], [cx - 0.9, cz + 1.8, 0.45], [4.8, 9.5, 0.7], [5.6, 12, 0.4], [21, 14.5, 0.5], [8, 18, 0.35]]) { floorPaint(sx - r, sz - r * 0.7, sx + r, sz + r * 0.7, 0x4a4c4e, 0.011); floorPaint(sx - r * 0.6, sz - r * 0.4, sx + r * 0.6, sz + r * 0.4, 0x2e3032, 0.0115); }
  // ---- second lift with a customer car up in the air (the car is a vehicle spawned per visit)
  liftPosts(5.2, 10, 1.75, 2.95, 2.4, 0xc82020); runwaysBaked(5.2, 10, 1.75, 5.4, 1.8);
  // floor jack and a creeper under it
  bx('flat', 4.6, 0, 11.4, 5.0, 0.2, 12.6, 0xc82020); bm('flat', 4.8, 0.2, 11.6, 4.8, 0.55, 12.3, 0.08, 0xc82020); cy('flat', 4.8, 12.3, 0.1, 0.1, 0.55, 0.6, 8, 0x2a2c30);
  bx('flat', 5.4, 0.08, 8.4, 6.0, 0.13, 9.6, 0x2a2c30); for (const [ax, az] of [[5.45, 8.45], [5.95, 8.45], [5.45, 9.55], [5.95, 9.55]]) cy('flat', ax, az, 0.04, 0.04, 0, 0.08, 6, 0x101012);
  // ---- west wall: pegboard, tool chests, workbench, compressor
  pegboard(2.5, 17.5, 1.35, 3.2);
  toolChest(0.1, 3, 0.75, 5.0, 1.1, 'x'); toolChest(0.1, 3.05, 0.7, 4.95, 1.55, 'x'); bx('flat', 0.12, 1.1, 3.05, 0.68, 1.12, 4.95, 0x2a0a0a);
  toolChest(0.1, 14.6, 0.75, 16.6, 1.1, 'x', 0x1a4fc8);
  bx('wood', 0.08, 0.88, 6.2, 0.95, 0.95, 13.6, 0x8a6a48, { col: true }); for (const z2 of [6.3, 9.9, 13.5]) bx('metal', 0.12, 0, z2 - 0.04, 0.9, 0.88, z2 + 0.04, 0x3a3e44); bx('metal', 0.12, 0.25, 6.3, 0.9, 0.29, 13.5, 0x3a3e44);
  bx('metal', 0.3, 0.95, 7, 0.7, 1.15, 7.4, 0x2a5aa8); bx('metal', 0.42, 1.15, 6.95, 0.58, 1.25, 7.45, 0x3a3e44); // vise
  bx('flat', 0.3, 0.95, 8.4, 0.8, 1.05, 9.2, 0x5a5e66); bx('flat', 0.35, 0.95, 10.2, 0.6, 1.25, 10.45, 0xc82020); bx('flat', 0.3, 0.95, 11.2, 0.75, 1.12, 12.1, 0xd86a1a); // parts, a can, a case
  cy('flat', 1.1, 18.8, 0.32, 0.32, 0.25, 1.05, 12, 0xc82020); bx('flat', 0.7, 0, 18.3, 1.5, 0.25, 19.3, 0x2a2c30); cy('flat', 1.1, 18.8, 0.12, 0.12, 1.05, 1.3, 8, 0x3a3c40); // compressor
  for (let k = 0; k < 6; k++) bm('flat', 1.1, 1.25 - k * 0.002, 18.8, 0.15 + (k % 2) * 0.1, 1.6 + k * 0.25, 18.4 - k * 0.12, 0.03, 0xd8b020); // coiled hose up the wall
  // ---- north wall: parts shelves, the engine on a stand, the logo panel above (sign mesh)
  shelfWall(0.8, 0.05, 14.5, 0.75, 4, 2.6, [0xc82020, 0x1a4fc8, 0x1c1c1e, 0xe8b818, 0xf0f0f0, 0x2f8a52, 0xd86a1a]);
  { const ex = 8.2, ez = 2.6; bm('metal', ex - 0.6, 0.05, ez - 0.4, ex, 0.75, ez, 0.08, 0xc82020); bm('metal', ex + 0.6, 0.05, ez - 0.4, ex, 0.75, ez, 0.08, 0xc82020); bm('metal', ex, 0.05, ez + 0.6, ex, 0.75, ez, 0.08, 0xc82020);
    bx('flat', ex - 0.35, 0.75, ez - 0.32, ex + 0.35, 1.25, ez + 0.32, 0x3a3c40); bx('flat', ex - 0.28, 1.25, ez - 0.34, ex + 0.28, 1.42, ez + 0.34, 0xc82020); for (let k = 0; k < 4; k++) cy('shiny', ex - 0.42, ez - 0.24 + k * 0.16, 0.035, 0.035, 0.9, 1.15, 6, 0xc8c8cc); cy('flat', ex, ez + 0.42, 0.18, 0.18, 0.85, 1.15, 10, 0x2a2c30); }
  // ---- paint booth (north-east corner)
  { const x0 = 15.6, x1 = 25.7, z0 = 0.3, z1 = 7.8, bh = 4.3;
    bx('flat', x0, 0, z0, x1, 0.02, z1, 0x9aa0a8, { noTop: false }); // grated floor tone
    for (let x2 = x0 + 0.3; x2 < x1; x2 += 0.5) bx('flat', x2, 0.02, z0 + 0.2, x2 + 0.04, 0.025, z1 - 0.2, 0x6a7078);
    for (const [px, pz] of [[x0, z1], [x1 - 0.12, z1], [x0, z0], [x0 + (x1 - x0) / 2, z1]]) bx('flat', px, 0, pz - 0.12, px + 0.12, bh, pz, 0xe8e8ea);
    bx('flat', x0, bh - 0.4, z1 - 0.12, x1, bh, z1, 0xe8e8ea); bx('flat', x0, bh - 0.4, z0, x0 + 0.12, bh, z1, 0xe8e8ea);
    bx('flat', x0 + 0.12, bh, z0, x1, bh + 0.08, z1, 0xd8d8d8);
    // glass: a pale lower panel and translucent-looking plastic strips (dense, so the booth reads as closed)
    bx('flat', x0, 0, z1 - 0.1, x0 + 4.2, 1.0, z1 - 0.04, 0xe8e8ea); bx('flat', x0 + 5.4, 0, z1 - 0.1, x1, 1.0, z1 - 0.04, 0xe8e8ea);
    for (let x2 = x0 + 4.25; x2 < x0 + 5.35; x2 += 0.16) bx('flat', x2, 0.3, z1 - 0.06, x2 + 0.13, bh - 0.4, z1 - 0.04, 0xc8d8e0);
    bx('flat', x0 - 0.1, 1.0, z0 + 0.12, x0 + 0.02, bh - 0.4, z1 - 0.12, 0xb8c8d4, { mul: 0.9 }); bx('flat', x0, 1.0, z1 - 0.09, x0 + 4.2, bh - 0.4, z1 - 0.06, 0xb8c8d4, { mul: 0.9 }); bx('flat', x0 + 5.4, 1.0, z1 - 0.09, x1, bh - 0.4, z1 - 0.06, 0xb8c8d4, { mul: 0.9 });
    for (const bz of [1.6, 3.9, 6.2]) { bx('neon', x0 + 1.2, bh - 0.05, bz - 0.3, x1 - 1.2, bh - 0.02, bz + 0.3, C(0xeaf2ff, 1.8)); light((x0 + x1) / 2, bh - 0.6, bz, 0xeaf4ff, 0.5, 5); }
    bx('flat', x1 - 1.4, bh + 0.08, z0 + 0.8, x1 - 0.4, bh + 0.9, z0 + 2.4, 0x8a8e94); // extractor
    light((x0 + x1) / 2, 3.2, 4, 0xeaf4ff, 0.6, 6);
  }
  // ---- east wall: tyre racks and the rim wall above them
  { const x0 = 25.0, x1 = 25.95;
    for (const pz of [9, 12.5, 16, 19.5]) bx('metal', x0, 0, pz - 0.05, x1, 3.0, pz + 0.05, 0x2a5aa8, { col: true });
    for (const ly of [0.1, 1.05, 2.0]) { bx('metal', x0, ly, 9, x1, ly + 0.05, 19.5, 0x8a8e94); let z2 = 9.2; while (z2 < 19.3) { const r = 0.31 + rnd() * 0.05, ww = 0.2 + rnd() * 0.06; tyre((x0 + x1) / 2, ly + 0.05 + r, z2 + ww / 2, r, ww, 'z'); z2 += ww + 0.015; } }
    const rims = [0xd8d8dc, 0x1c1c20, 0xc8a040, 0xd8d8dc, 0x3a3c40, 0xc82020, 0xd8d8dc, 0x1c1c20];
    rims.forEach((rc, i) => wallRim(25.92, 4.0 + (i % 2) * 1.3, 9.6 + Math.floor(i / 2) * 2.6 + (i % 2) * 1.3, 0.42, -1, rc, 5 + (i % 3)));
    // tyre changer and wheel balancer
    bx('flat', 22.4, 0, 14.4, 23.3, 0.9, 15.4, 0xc82020, { col: true }); cy('metal', 22.85, 14.9, 0.42, 0.42, 0.9, 0.98, 14, 0x3a3e44); bm('metal', 23.2, 0.9, 14.9, 23.2, 1.75, 14.9, 0.1, 0x3a3e44); bm('metal', 23.2, 1.75, 14.9, 22.85, 1.6, 14.9, 0.08, 0x3a3e44);
    tyre(22.85, 1.12, 14.9, 0.32, 0.22, 'y', 0x141416, 0xd8d8dc);
    bx('flat', 22.5, 0, 17.6, 23.2, 0.95, 18.4, 0x1a4fc8, { col: true }); bx('flat', 22.55, 0.95, 17.7, 23.15, 1.25, 17.9, 0x2a2c30); bx('neon', 22.6, 1.0, 17.69, 23.1, 1.2, 17.7, C(0x40ff80, 1.4)); bm('metal', 22.85, 0.7, 18.4, 22.85, 0.7, 18.9, 0.06, 0xc8c8cc); tyre(22.85, 0.7, 19.0, 0.3, 0.2, 'z', 0x141416, 0x1c1c20);
    // loose tyres stacked flat
    for (let k = 0; k < 4; k++) tyre(24.2, 0.11 + k * 0.22, 21, 0.33, 0.2, 'y'); for (let k = 0; k < 3; k++) tyre(23.4, 0.11 + k * 0.22, 21.2, 0.31, 0.2, 'y');
  }
  // ---- south wall: office box with a window, waiting chairs, vending machine, drums
  { const x0 = 18.4, z0 = 17.6;
    bx('flat', x0, 0, z0, x0 + 0.12, 2.8, d, 0xd8d4cc, { col: true }); bx('flat', x0, 0, z0, w, 1.0, z0 + 0.12, 0xd8d4cc, { col: true }); bx('flat', x0, 2.2, z0, w, 2.8, z0 + 0.12, 0xd8d4cc); bx('flat', x0, 2.8, z0, w, 2.88, d, 0xc8c4bc);
    for (const px of [x0 + 2.4, x0 + 4.8]) bx('flat', px, 1.0, z0, px + 0.08, 2.2, z0 + 0.12, 0xd8d4cc);
    bx('flat', x0 + 0.12, 1.0, z0 + 0.04, w, 2.2, z0 + 0.08, 0x9ab8c8, { mul: 0.55 }); // glazing (dim, you see the lit office through it)
    bx('flat', x0 + 1.0, 0, z0 + 1.2, x0 + 3.4, 0.76, z0 + 2.0, 0x6a5a48); for (const mx of [x0 + 1.6, x0 + 2.7]) { bx('flat', mx - 0.25, 0.76, z0 + 1.5, mx + 0.25, 1.08, z0 + 1.54, 0x16171a); bx('neon', mx - 0.22, 0.79, z0 + 1.49, mx + 0.22, 1.05, z0 + 1.5, C(0x5a9bff, 0.9)); }
    bx('flat', x0 + 4.4, 0, z0 + 2.9, x0 + 5.0, 1.4, z0 + 3.6, 0x3a3e44); bx('flat', x0 + 4.5, 1.4, z0 + 3.0, x0 + 4.9, 1.65, z0 + 3.5, 0x1c1c1e); // filing + coffee machine
    tube(x0 + 3.6, z0 + 2.2, 2.78, 1.8, true, 0xfff4e0, 0.5);
  }
  for (let k = 0; k < 4; k++) { const sx = 2 + k * 0.7; bx('metal', sx, 0.42, 20.8, sx + 0.55, 0.47, 21.4, 0x2a2c30); bx('metal', sx, 0.47, 21.35, sx + 0.55, 0.95, 21.42, 0x2a2c30); bx('metal', sx + 0.02, 0, 21.0, sx + 0.06, 0.42, 21.04, 0x5a5e66); bx('metal', sx + 0.49, 0, 21.0, sx + 0.53, 0.42, 21.04, 0x5a5e66); }
  bx('flat', 0.1, 0, 19.8, 1.0, 1.9, 21.1, 0x1a4fc8, { col: true }); bx('neon', 1.0, 0.9, 19.95, 1.01, 1.8, 20.95, C(0xb8e0ff, 1.3)); light(1.6, 1.4, 20.4, 0x8ac8ff, 0.3, 2.5);
  for (const [dx2, dz2, c] of [[7.6, 21.2, 0x1a4fc8], [8.4, 21.3, 0xc82020], [8.0, 20.6, 0x2f8a52]]) { cy('metal', dx2, dz2, 0.29, 0.29, 0, 0.88, 12, c); cy('metal', dx2, dz2, 0.3, 0.3, 0.3, 0.33, 12, 0x2a2c30, false); }
  bx('flat', 0.1, 0, 0.1, 0.5, 1.4, 0.5, 0x3a7ac8); cy('flat', 0.3, 0.3, 0.14, 0.14, 1.4, 1.8, 10, 0x9ac8e8); // water cooler
  // hose reels and the drop lead above the lift
  for (const rx of [cx - 2.4, cx + 2.4]) { cy('flat', rx, cz - 3.8, 0.22, 0.22, h - 0.75, h - 0.55, 10, 0xe8b818); bm('flat', rx, h - 0.75, cz - 3.8, rx, 3.4, cz - 3.8, 0.025, 0x1c1c1e); }
  bm('flat', cx + 2.6, h - 0.5, cz + 2.6, cx + 2.6, 2.6, cz + 2.6, 0.03, 0xe8b818); bx('neon', cx + 2.5, 2.25, cz + 2.5, cx + 2.7, 2.6, cz + 2.7, C(0xfff4d0, 1.3)); light(cx + 2.6, 2.4, cz + 2.6, 0xfff0d0, 0.35, 3);
  // traffic cones
  for (const [qx, qz] of [[16.8, 19.8], [17.4, 20.4]]) { cy('flat', qx, qz, 0.16, 0.03, 0.03, 0.62, 8, 0xff6a1a); bx('flat', qx - 0.2, 0, qz - 0.2, qx + 0.2, 0.03, qz + 0.2, 0xff6a1a); cy('flat', qx, qz, 0.11, 0.08, 0.3, 0.4, 8, 0xf0f0f0, false); }
  light(5, 5.6, 12, 0xffe8c8, 0.45, 8); light(21, 5.4, 15, 0xfff4e8, 0.45, 8);
  const group = finish(WS, [0.34, 0.34, 0.35]);
  // ---- dynamic parts: lift runways, accent neon, signs
  const metal = new THREE.MeshStandardMaterial({ color: 0x4a4e56, roughness: 0.5, metalness: 0.5 }), yel = new THREE.MeshStandardMaterial({ color: 0xe8c020, roughness: 0.6 });
  const lift = new THREE.Group(); lift.position.set(OX + cx, 0, OZ + cz);
  const runs = []; for (const sx of [-1, 1]) { const r = new THREE.Group(); const p = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.12, 1), metal); p.position.y = -0.06; r.add(p); for (const e of [-1, 1]) { const lip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.06, 1), yel); lip.position.set(e * 0.31, 0.03, 0); r.add(lip); } r.position.x = sx * 0.8; lift.add(r); runs.push(r); }
  const beams = []; for (const sz of [-1, 1]) { const bmm = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.14, 0.3), metal); bmm.position.set(0, -0.12, sz * 2.95); lift.add(bmm); beams.push(bmm); }
  for (const o of lift.children) o.traverse((m) => { m.castShadow = false; m.receiveShadow = false; });
  group.add(lift);
  const accentMat = new THREE.MeshBasicMaterial({ color: 0xff6a1a });
  const accent = new THREE.Group(); const strip = (x0, y0, z0, x1, y1, z1) => { const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), accentMat); m.position.set(OX + (x0 + x1) / 2, (y0 + y1) / 2, OZ + (z0 + z1) / 2); accent.add(m); };
  strip(0.6, 3.35, 0.04, 15.0, 3.42, 0.1); strip(9.7, 4.75, d - 0.6, 16.3, 4.82, d - 0.5); strip(25.9, 3.35, 8.8, 25.96, 3.42, 20.0); strip(0.04, 3.35, 2.4, 0.1, 3.42, 17.6);
  group.add(accent);
  const cv = document.createElement('canvas'); cv.width = cv.height = 1024; const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const signMat = new THREE.MeshLambertMaterial({ map: tex, emissiveMap: tex, emissive: new THREE.Color(0xffffff), emissiveIntensity: 0.55 });
  const signs = new THREE.Group();
  signs.add(signPlane(signMat, 'logo', OX + 7.7, 4.9, OZ + 0.07, 9.6, 2.4, '+z'));
  signs.add(signPlane(signMat, 'booth', OX + 20.6, 4.75, OZ + 7.84, 3.2, 0.8, '+z'));
  signs.add(signPlane(signMat, 'smoke', OX + 0.07, 3.7, OZ + 10, 2.0, 0.5, '+x'));
  signs.add(signPlane(signMat, 'p0', OX + 0.07, 4.6, OZ + 5.5, 1.2, 1.2, '+x')); signs.add(signPlane(signMat, 'p1', OX + 0.07, 4.6, OZ + 14.5, 1.2, 1.2, '+x'));
  signs.add(signPlane(signMat, 'p2', OX + 25.93, 1.8, OZ + 2.2, 1.1, 1.1, '-x')); signs.add(signPlane(signMat, 'p3', OX + 18.36, 2.2, OZ + 19.6, 1.0, 1.0, '-x'));
  signs.add(signPlane(signMat, 'rates', OX + 22.2, 2.5, OZ + 17.55, 2.4, 1.2, '-z')); signs.add(signPlane(signMat, 'makers', OX + 4.3, 2.6, OZ + 21.93, 2.6, 1.3, '-z'));
  signs.add(signPlane(signMat, 'exit', OX + 17.2, 3.2, OZ + 21.93, 0.6, 0.3, '-z'));
  group.add(signs);
  return { group, lift, runs, beams, accentMat, signCanvas: cv, signTex: tex, center: { x: OX + cx, z: OZ + cz }, door: { x: OX + cx, z: OZ + d - 1.2 }, yaw: Math.PI,
    lights: [[OX + cx, 5.6, OZ + cz + 0.5, 0xffffff, 140], [OX + 20.6, 3.8, OZ + 4, 0xe8f2ff, 60], [OX + 5, 5.2, OZ + 13, 0xffe2c0, 70]],
    spots: { greet: { x: OX + cx - 2.9, z: OZ + cz + 2.6, yaw: 2.2 }, tyre: { x: OX + 22.85, z: OZ + 15.75, yaw: Math.PI }, under: { x: OX + 5.2, z: OZ + 10.4, yaw: 0.4 }, bench: { x: OX + 1.35, z: OZ + 9.2, yaw: -Math.PI / 2 }, booth: { x: OX + 19.2, z: OZ + 5.6, yaw: 2.6 }, office: { x: OX + 21, z: OZ + 19.3, yaw: 0.3 },
      lift2: { x: OX + 5.2, z: OZ + 10, y: 1.8, yaw: Math.PI }, boothCar: { x: OX + 21.5, z: OZ + 4, yaw: Math.PI / 2 } } };
}

// ---------------------------------------------------------------- the safehouse garage
export const GARAGE_BAYS = [{ x: 2.9, z: 4.9 }, { x: 7.7, z: 4.9 }, { x: 12.3, z: 4.9 }, { x: 17.1, z: 4.9 }];
export function buildGarage() {
  B = new Builder(); OX = GR.x; OZ = GR.z; L = [];
  const { w, d, h } = GR;
  shell(GR, 0x9a9c9e, 0xc8c4bc, 0x4a5058, 0x3a3c40, 7, 13, 3.4);
  rollDoor(7, 13, d, 3.4, 0x8a8e94);
  // painted bays with wheel stops and numbers
  GARAGE_BAYS.forEach((b, i) => {
    for (const s of [-1, 1]) floorPaint(b.x + s * 2.25 - 0.06, 1.6, b.x + s * 2.25 + 0.06, 8.6, 0xf0f0f0);
    bx('flat', b.x - 0.9, 0, 1.9, b.x + 0.9, 0.14, 2.15, 0xe8c020);
    for (let k = 0; k <= i; k++) floorPaint(b.x - 0.4 + k * 0.28, 8.0, b.x - 0.28 + k * 0.28, 8.45, 0xf0f0f0, 0.013);
    tube(b.x, 4.6, h - 0.1, 1.8, false, 0xf4f8ff, 0.45);
  });
  // north wall: tool chest, pegboard strip, shelves; corners: tyres and drums
  toolChest(0.2, 0.1, 1.6, 0.75, 1.1, 'z'); bx('flat', 1.8, 1.3, 0.02, 9.0, 2.6, 0.06, 0xb08a5a);
  for (let x2 = 2; x2 < 8.8; x2 += 0.34) bx('shiny', x2, 1.5 + (Math.floor(x2 * 7) % 3) * 0.25, 0.06, x2 + 0.05, 1.85 + (Math.floor(x2 * 7) % 3) * 0.25, 0.09, 0xb8bcc4);
  shelfWall(10.5, 0.05, 19.6, 0.65, 3, 2.3, [0xc82020, 0x1a4fc8, 0x1c1c1e, 0xe8b818, 0xf0f0f0, 0x2f8a52]);
  for (let k = 0; k < 4; k++) tyre(0.6, 0.11 + k * 0.22, 9.5, 0.33, 0.2, 'y'); for (let k = 0; k < 3; k++) tyre(0.65, 0.11 + k * 0.22, 10.3, 0.31, 0.2, 'y');
  for (const [dx2, dz2, c] of [[19.4, 9.2, 0x1a4fc8], [19.4, 9.9, 0xc82020]]) cy('metal', dx2, dz2, 0.29, 0.29, 0, 0.88, 12, c);
  // a sagging sofa and a fridge by the side door (somebody lives in here, a bit)
  bx('flat', 15.6, 0, 12.6, 18.2, 0.45, 13.6, 0x5a3a2a, { col: true }); bx('flat', 15.6, 0.45, 13.3, 18.2, 0.95, 13.6, 0x5a3a2a); bx('flat', 15.6, 0.45, 12.6, 15.85, 0.7, 13.6, 0x5a3a2a); bx('flat', 17.95, 0.45, 12.6, 18.2, 0.7, 13.6, 0x5a3a2a);
  bx('flat', 18.6, 0, 12.8, 19.6, 1.7, 13.7, 0xe8e8e4, { col: true }); bx('flat', 18.58, 1.05, 12.78, 19.62, 1.08, 13.72, 0x9a9a98);
  // side door
  bx('metal', 14.2, 0, d - 0.08, 15.2, 2.2, d - 0.03, 0x5a6a7a, { sides: 'n' }); bx('shiny', 14.3, 1.0, d - 0.12, 14.45, 1.05, d - 0.08, 0xc8c8cc);
  light(10, 3.2, 7, 0xfff4e8, 0.5, 9); light(10, 3.0, 11.5, 0xfff0e0, 0.35, 6);
  tube(10, 11.4, h - 0.1, 2.4, true, 0xfff8f0, 0.4);
  const group = finish(GR, [0.36, 0.36, 0.37]);
  const cv = document.createElement('canvas'); cv.width = cv.height = 1024; const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const signMat = new THREE.MeshLambertMaterial({ map: tex, emissiveMap: tex, emissive: new THREE.Color(0xffffff), emissiveIntensity: 0.5 });
  const signs = new THREE.Group(); signs.add(signPlane(signMat, 'garage', OX + 15, 3.0, OZ + 0.08, 6, 1.0, '+z')); signs.add(signPlane(signMat, 'exit', OX + 14.7, 2.5, OZ + d - 0.08, 0.6, 0.3, '-z')); signs.add(signPlane(signMat, 'p1', OX + 0.07, 2.2, OZ + 6.5, 1.0, 1.0, '+x'));
  group.add(signs);
  return { group, signCanvas: cv, signTex: tex, bays: GARAGE_BAYS.map((b) => ({ x: OX + b.x, z: OZ + b.z, yaw: Math.PI })), spawn: { x: OX + 10, z: OZ + 11.6, yaw: Math.PI }, sideDoor: { x: OX + 14.7, z: OZ + d - 0.7 }, carDoor: { x: OX + 10, z: OZ + d - 1.4 },
    lights: [[OX + 10, 3.6, OZ + 6, 0xfff6ec, 70], [OX + 4, 3.4, OZ + 10, 0xffe8d0, 30], [OX + 16, 3.4, OZ + 10, 0xffe8d0, 30]], rect: { x0: OX, z0: OZ, w, d } };
}
