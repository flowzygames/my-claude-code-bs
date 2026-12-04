// Street furniture & vegetation: chunked instanced meshes, light glows, traffic signals and breakable props.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { G } from '../g.js';
import { TEX } from './textures.js';
import { groundHeight, nodeList, lightState, DIRS, vHalf, hHalf, V_CLASS, H_CLASS, SIDEWALK } from './map.js';
import { rand, clamp } from '../util.js';

const CHUNK = 500, CELL = 20;
const gkey = (cx, cz) => (cx + 512) + (cz + 512) * 1024;
void nodeList; void DIRS; void vHalf; void hHalf; void V_CLASS; void H_CLASS; void SIDEWALK;

// ---- geometry helpers. Every part ends up non-indexed with position / normal / uv / color so parts can be merged.
function setUV(geo, fn) { const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) { const [u, v] = fn(uv.getX(i), uv.getY(i), i); uv.setXY(i, u, v); } return geo; }
const PLAIN = () => [0.95, 0.1];                      // white corner of the foliage atlas (for pots, posts, petals)
const LEAF = (u, v) => [u * 0.5, v];                  // left half: leaf clumps
const BARK = (u, v) => [0.52 + u * 0.36, 0.25 + v * 0.72];
function colored(geo, hex, uvFn = null) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  if (uvFn) setUV(g, uvFn);
  return g;
}
// (full-detail set: solid parts get rounded edges that catch a highlight, instead of six razor-sharp faces)
const bevelBox = (w, h, d) => { const m = Math.min(w, h, d); return HI && m >= 0.06 ? new RoundedBoxGeometry(w, h, d, 1, Math.min(0.025, m * 0.2)) : new THREE.BoxGeometry(w, h, d); };
const box = (w, h, d, x, y, z, hex, ry = 0, uvFn = null) => { const g = bevelBox(w, h, d); if (ry) g.rotateY(ry); g.translate(x, y, z); return colored(g, hex, uvFn); };
let HI = false; // full-detail set: round parts get twice the sides (up to 16), so posts, bins and hydrants read round up close
const cyl = (r0, r1, h, x, y, z, hex, seg = 6, uvFn = null) => { const g = new THREE.CylinderGeometry(r0, r1, h, HI ? Math.max(seg, Math.min(16, seg * 2)) : seg); g.translate(x, y, z); return colored(g, hex, uvFn); };
// a tilted cylinder from point a to point b (branches, braces, handles)
function limb(ax, ay, az, bx, by, bz, r0, r1, hex, seg = 5, uvFn = null) {
  const dx = bx - ax, dy = by - ay, dz = bz - az, len = Math.hypot(dx, dy, dz) || 1;
  const g = new THREE.CylinderGeometry(r1, r0, len, seg, 1, true);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(dx / len, dy / len, dz / len)));
  g.translate((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2);
  return colored(g, hex, uvFn);
}
const hsh = (x, y, z) => { const s = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453; return s - Math.floor(s); };
// A lumpy leaf mass with smooth normals and baked shading: dark underneath, sunlit on top.
function blob(r, x, y, z, hex, sy = 1, detail = 1, lump = 0.2) {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const q = g.index ? g.toNonIndexed() : g, p = q.attributes.position, nrm = q.attributes.normal, n = p.count, col = new Float32Array(n * 3), c = new THREE.Color(hex);
  for (let i = 0; i < n; i++) {
    const vx = p.getX(i), vy = p.getY(i), vz = p.getZ(i), k = 1 + (hsh(Math.round(vx * 50), Math.round(vy * 50), Math.round(vz * 50) + r * 7) - 0.5) * 2 * lump;
    nrm.setXYZ(i, vx, vy * 0.8 + 0.2, vz);
    const t = vy * 0.5 + 0.5, sh = 0.5 + 0.62 * t + (k - 1) * 0.6, hue = hsh(Math.round(vx * 20), Math.round(vy * 20), 3) * 0.12;
    col[i * 3] = c.r * sh * (1 + hue); col[i * 3 + 1] = c.g * sh; col[i * 3 + 2] = c.b * sh * (1 - hue);
    p.setXYZ(i, vx * r * k + x, vy * r * sy * k + y, vz * r * k + z);
  }
  q.setAttribute('color', new THREE.BufferAttribute(col, 3));
  q.normalizeNormals();
  return setUV(q, LEAF);
}
// loose triangles (grass blades, petals, palm leaflets): pts = flat list of xyz triples, three per triangle
function tris(pts, hexes, uvFn = PLAIN) {
  const n = pts.length / 3, g = new THREE.BufferGeometry(), col = new Float32Array(n * 3), uv = new Float32Array(n * 2), c = new THREE.Color();
  for (let i = 0; i < n; i++) { c.set(Array.isArray(hexes) ? hexes[Math.floor(i / 3) % hexes.length] : hexes); const sh = Array.isArray(hexes) ? 1 : 0.8 + 0.4 * ((i % 3) === 2 ? 1 : 0); col[i * 3] = c.r * sh; col[i * 3 + 1] = c.g * sh; col[i * 3 + 2] = c.b * sh; const [u, v] = uvFn((i % 3) * 0.5, (i % 3) === 2 ? 1 : 0, i); uv[i * 2] = u; uv[i * 2 + 1] = v; }
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pts), 3));
  g.computeVertexNormals();
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

// Baked contact shading for street furniture: darker toward the ground and under overhangs, a touch lighter on top, so a
// bin or a bench sits on the pavement instead of floating, even where screen-space occlusion is off.
function bakeContact(g) {
  const p = g.attributes.position, n = g.attributes.normal, c = g.attributes.color; if (!p || !n || !c) return g;
  g.computeBoundingBox(); const y0 = g.boundingBox.min.y;
  for (let i = 0; i < p.count; i++) {
    const h = p.getY(i) - y0, ny = n.getY(i);
    let k = 0.5 + 0.5 * Math.min(1, Math.max(0, h / 0.45)) ** 0.7;
    if (ny < -0.5) k *= 0.72; else if (ny > 0.6) k *= 1.06;
    c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k);
  }
  return g;
}
const NO_BAKE = new Set(['tree', 'tree2', 'oak', 'cypress', 'pine', 'palm', 'bush', 'hedge', 'flowers', 'tuft', 'rock', 'planter', 'picket', 'fence', 'pole', 'lamp', 'lampDeco', 'tlight1', 'tlight2', 'tlight3', 'scaffold']);
function makeGeos(lo) {
  HI = !lo; const g = makeGeos0(lo); HI = false;
  if (!lo) for (const k in g) if (!NO_BAKE.has(k)) bakeContact(g[k]);
  return g;
}
function makeGeos0(lo) {
  const g = {}, d1 = lo ? 0 : 1;
  const PL = PLAIN;
  // ---- street lighting and signals. Lamp arm points along local +z.
  g.lamp = mergeGeometries([cyl(0.07, 0.12, 6.9, 0, 3.45, 0, 0x3a3d42, 6), cyl(0.2, 0.26, 0.6, 0, 0.3, 0, 0x2e3035, 6), limb(0, 6.8, 0, 0, 7.25, 0.9, 0.06, 0.05, 0x3a3d42), limb(0, 7.25, 0.9, 0, 7.2, 1.7, 0.05, 0.05, 0x3a3d42), box(0.36, 0.14, 0.9, 0, 7.14, 1.95, 0x2a2c30), box(0.26, 0.04, 0.7, 0, 7.05, 1.95, 0xfff2d0)]);
  g.lampDeco = mergeGeometries([cyl(0.07, 0.1, 3.9, 0, 1.95, 0, 0x1e2a24, 8), cyl(0.14, 0.2, 0.7, 0, 0.35, 0, 0x1e2a24, 8), cyl(0.16, 0.08, 0.16, 0, 3.95, 0, 0x1e2a24, 8), cyl(0.2, 0.15, 0.5, 0, 4.28, 0, 0xf4ecd0, 8), cyl(0.05, 0.24, 0.2, 0, 4.63, 0, 0x1e2a24, 8), box(0.5, 0.05, 0.05, 0, 3.5, 0, 0x1e2a24)]);
  const tl = (arm) => mergeGeometries([cyl(0.1, 0.15, 6.4, 0, 3.2, 0, 0x2c2e33, 8), cyl(0.22, 0.26, 0.5, 0, 0.25, 0, 0x24262a, 8), box(0.12, 0.12, arm, 0, 6.2, arm / 2, 0x2c2e33), limb(0, 5.2, 0, 0, 6.15, 1.3, 0.04, 0.04, 0x2c2e33), box(0.4, 1.2, 0.36, 0, 5.75, arm - 0.3, 0x18191c), box(0.4, 1.2, 0.36, 0, 5.75, arm * 0.45, 0x18191c), box(0.56, 1.4, 0.04, 0, 5.75, arm - 0.1, 0x101114), box(0.56, 1.4, 0.04, 0, 5.75, arm * 0.45 + 0.2, 0x101114), box(0.3, 0.4, 0.3, 0, 2.6, 0.2, 0x18191c), box(0.44, 0.44, 0.03, 0, 2.2, 0.16, 0xd8b020)]);
  g.tlight1 = tl(4.6); g.tlight2 = tl(7.4); g.tlight3 = tl(10.6);
  // ---- sidewalk furniture
  g.hydrant = mergeGeometries([cyl(0.13, 0.16, 0.6, 0, 0.3, 0, 0xc83228, 6), cyl(0.09, 0.13, 0.16, 0, 0.68, 0, 0xc83228, 6), cyl(0.18, 0.18, 0.06, 0, 0.05, 0, 0xa02820, 6), box(0.46, 0.12, 0.12, 0, 0.42, 0, 0xb02a22)]);
  g.trash = lo ? mergeGeometries([cyl(0.3, 0.26, 0.9, 0, 0.45, 0, 0x2f4a3a, 8), cyl(0.2, 0.33, 0.18, 0, 0.99, 0, 0x22362a, 8), box(0.3, 0.16, 0.02, 0, 0.6, 0.29, 0xd8d8d0)])
    : (() => { // lathe profile: foot, tapered body with two raised bands, rolled rim, domed lid with an open mouth on the side
      const prof = [[0.0, 0.0], [0.255, 0.0], [0.27, 0.03], [0.262, 0.06], [0.268, 0.2], [0.282, 0.22], [0.282, 0.26], [0.272, 0.28], [0.29, 0.6], [0.304, 0.62], [0.304, 0.66], [0.294, 0.68], [0.3, 0.86], [0.318, 0.875], [0.318, 0.905], [0.3, 0.915]].map(([r, y]) => new THREE.Vector2(r, y));
      const body = colored(new THREE.LatheGeometry(prof, 16), 0x2f4a3a);
      const lidP = [[0.31, 0.9], [0.322, 0.93], [0.3, 0.97], [0.24, 1.03], [0.14, 1.07], [0.0, 1.08]].map(([r, y]) => new THREE.Vector2(r, y));
      const lid = colored(new THREE.LatheGeometry(lidP, 16), 0x22362a);
      const mouth = box(0.34, 0.1, 0.06, 0, 0.99, 0.25, 0x0a0d0b), lip = box(0.38, 0.025, 0.08, 0, 1.05, 0.26, 0x1c2c22);
      return mergeGeometries([body, lid, mouth, lip, box(0.24, 0.15, 0.012, 0, 0.45, 0.284, 0xd8d8d0), box(0.18, 0.03, 0.014, 0, 0.48, 0.286, 0x2a6a3a)]);
    })();
  const slats = [box(1.8, 0.05, 0.46, 0, 0.46, 0, 0x7a5230), box(1.8, 0.14, 0.04, 0, 0.66, -0.26, 0x7a5230), box(1.8, 0.14, 0.04, 0, 0.86, -0.3, 0x7a5230)];
  g.bench = mergeGeometries([...slats, box(0.06, 0.45, 0.5, -0.8, 0.22, 0, 0x2a2a2e), box(0.06, 0.45, 0.5, 0.8, 0.22, 0, 0x2a2a2e), box(0.06, 0.5, 0.06, -0.8, 0.72, -0.28, 0x2a2a2e), box(0.06, 0.5, 0.06, 0.8, 0.72, -0.28, 0x2a2a2e), box(0.06, 0.05, 0.4, -0.8, 0.68, -0.02, 0x2a2a2e), box(0.06, 0.05, 0.4, 0.8, 0.68, -0.02, 0x2a2a2e)]);
  g.mailbox = mergeGeometries([box(0.5, 0.6, 0.5, 0, 0.72, 0, 0x2a4a9a), box(0.5, 0.1, 0.4, 0, 1.07, 0, 0x2a4a9a), box(0.5, 0.06, 0.26, 0, 1.15, 0, 0x2a4a9a), box(0.1, 0.42, 0.1, -0.18, 0.21, 0.18, 0x22283a), box(0.1, 0.42, 0.1, 0.18, 0.21, -0.18, 0x22283a), box(0.34, 0.08, 0.02, 0, 0.9, 0.26, 0x16182a)]);
  g.mailbox2 = mergeGeometries([box(0.09, 1.05, 0.09, 0, 0.52, 0, 0x6a5038), box(0.2, 0.2, 0.42, 0, 1.12, 0.06, 0x30343a), box(0.02, 0.14, 0.1, 0.11, 1.18, -0.02, 0xc83228)]);
  g.newsbox = mergeGeometries([box(0.5, 0.9, 0.42, 0, 0.55, 0, 0xc8a020), box(0.4, 0.3, 0.02, 0, 0.75, 0.22, 0x202428), box(0.5, 0.1, 0.42, 0, 0.05, 0, 0x30343a), box(0.36, 0.12, 0.02, 0, 0.42, 0.22, 0xf0f0e8)]);
  g.cone = mergeGeometries([cyl(0.04, 0.2, 0.6, 0, 0.32, 0, 0xff6a1a, 8), box(0.42, 0.04, 0.42, 0, 0.02, 0, 0xff6a1a), cyl(0.09, 0.12, 0.12, 0, 0.36, 0, 0xf0f0f0, 8)]);
  g.barrier = mergeGeometries([box(2.0, 0.24, 0.08, 0, 0.9, 0, 0xf0f0f0), box(2.0, 0.2, 0.08, 0, 0.55, 0, 0xff6a1a), box(0.08, 1.0, 0.5, -0.85, 0.5, 0, 0x8a8a8a), box(0.08, 1.0, 0.5, 0.85, 0.5, 0, 0x8a8a8a), box(0.16, 0.16, 0.1, -0.85, 1.08, 0, 0xffb020)]);
  g.phone = mergeGeometries([box(0.9, 2.2, 0.08, 0, 1.1, -0.42, 0x2a3a5a), box(0.08, 2.2, 0.9, -0.44, 1.1, 0, 0x2a3a5a), box(0.08, 2.2, 0.9, 0.44, 1.1, 0, 0x2a3a5a), box(0.98, 0.14, 0.98, 0, 2.27, 0, 0x1c2840), box(0.3, 0.42, 0.14, 0, 1.3, -0.32, 0x18181c), box(0.7, 0.2, 0.02, 0, 2.05, 0.47, 0x8ab0e8), box(0.5, 0.03, 0.3, 0, 1.0, -0.26, 0x8a8e94)]);
  g.meter = mergeGeometries([cyl(0.04, 0.04, 1.1, 0, 0.55, 0, 0x6a6e74), box(0.16, 0.28, 0.12, 0, 1.22, 0, 0x4a4e54), cyl(0.09, 0.09, 0.12, 0, 1.38, 0, 0x4a4e54, 8), box(0.1, 0.08, 0.01, 0, 1.24, 0.065, 0xd8e8d0)]);
  g.sign = mergeGeometries([cyl(0.035, 0.035, 2.7, 0, 1.35, 0, 0x7a7e84), box(0.46, 0.6, 0.03, 0, 2.3, 0.04, 0xf4f4f0), box(0.4, 0.2, 0.01, 0, 2.44, 0.06, 0xc82828), box(0.3, 0.06, 0.01, 0, 2.18, 0.06, 0x202428)]);
  g.streetSign = mergeGeometries([cyl(0.04, 0.05, 3.2, 0, 1.6, 0, 0x6a6e74), box(1.0, 0.2, 0.03, 0, 3.1, 0, 0x1f6a3c), box(0.7, 0.06, 0.035, 0, 3.1, 0, 0xf0f0e8), box(0.03, 0.2, 1.0, 0, 2.86, 0, 0x1f6a3c), box(0.035, 0.06, 0.7, 0, 2.86, 0, 0xf0f0e8), cyl(0.05, 0.05, 0.06, 0, 3.24, 0, 0x8a8e94, 6)]);
  g.busstop = mergeGeometries([box(3.4, 0.08, 1.6, 0, 2.55, -0.05, 0x2a3a4a), box(3.4, 0.14, 0.06, 0, 2.5, 0.74, 0x1c2834), box(0.08, 2.5, 0.08, -1.6, 1.25, -0.7, 0x5a5e64), box(0.08, 2.5, 0.08, 1.6, 1.25, -0.7, 0x5a5e64), box(0.08, 2.5, 0.08, 1.6, 1.25, 0.6, 0x5a5e64), box(3.1, 1.7, 0.03, 0, 1.45, -0.72, 0x9ac0d8), box(0.03, 1.7, 1.2, 1.6, 1.45, -0.05, 0x9ac0d8), box(0.1, 1.9, 1.1, -1.6, 1.35, -0.1, 0x2a2e34), box(0.02, 1.5, 0.9, -1.54, 1.4, -0.1, 0xf0d8a0), box(2.3, 0.07, 0.4, 0.2, 0.5, -0.4, 0x7a5230), box(0.06, 0.5, 0.06, -0.8, 0.25, -0.4, 0x5a5e64), box(0.06, 0.5, 0.06, 1.2, 0.25, -0.4, 0x5a5e64)]);
  g.dumpster = mergeGeometries([box(2.2, 1.1, 1.2, 0, 0.75, 0, 0x2a5a3a), box(1.12, 0.06, 1.3, -0.56, 1.34, 0, 0x1c3a26, 0), box(1.12, 0.06, 1.3, 0.56, 1.37, 0.04, 0x1c3a26), box(2.3, 0.1, 0.1, 0, 0.9, 0.62, 0x1c3a26), box(0.2, 0.2, 0.2, -0.9, 0.1, 0.4, 0x111111), box(0.2, 0.2, 0.2, 0.9, 0.1, 0.4, 0x111111), box(0.2, 0.2, 0.2, -0.9, 0.1, -0.4, 0x111111), box(0.2, 0.2, 0.2, 0.9, 0.1, -0.4, 0x111111), box(0.5, 0.3, 0.02, 0.5, 0.8, 0.61, 0xe8e8e0)]);
  g.crate = mergeGeometries([box(1.0, 1.0, 1.0, 0, 0.5, 0, 0x8a6a40), box(1.04, 0.1, 1.04, 0, 0.94, 0, 0x6a4e2c), box(1.04, 0.1, 1.04, 0, 0.06, 0, 0x6a4e2c)]);
  g.fence = mergeGeometries([box(4.0, 0.08, 0.06, 0, 1.9, 0, 0x7a7e84), box(4.0, 0.06, 0.06, 0, 0.1, 0, 0x7a7e84), box(0.08, 2.0, 0.08, -2, 1.0, 0, 0x7a7e84), ...[...Array(13)].map((_, i) => box(0.03, 1.8, 0.03, -1.8 + i * 0.3, 1.0, 0, 0x8a8e94)), box(4.0, 0.03, 0.03, 0, 1.3, 0, 0x8a8e94), box(4.0, 0.03, 0.03, 0, 0.7, 0, 0x8a8e94)]);
  g.umbrella = mergeGeometries([cyl(0.03, 0.03, 2.2, 0, 1.1, 0, 0xe8e8e8), cyl(0.05, 1.5, 0.5, 0, 2.2, 0, 0xffffff, 8), box(0.7, 0.05, 1.9, 1.0, 0.25, 0.2, 0xf8f0e0), box(0.7, 0.4, 0.05, 1.0, 0.45, -0.72, 0xf8f0e0), box(0.06, 0.25, 0.06, 0.72, 0.12, 0.9, 0x8a8e94), box(0.06, 0.25, 0.06, 1.28, 0.12, 0.9, 0x8a8e94)]);
  { const pl = (w, h, x, y) => { const q = new THREE.PlaneGeometry(w, h); q.translate(x, y, 0); return colored(q, 0xf4f2ec, PL); }; g.picket = mergeGeometries([pl(2.0, 0.08, 0, 0.26), pl(2.0, 0.08, 0, 0.62), ...[...Array(5)].map((_, i) => pl(0.11, 0.86, -0.8 + i * 0.4, 0.43))]); }
  g.bollard = mergeGeometries([cyl(0.09, 0.1, 0.88, 0, 0.44, 0, 0x4a4e54, 6), cyl(0.11, 0.11, 0.08, 0, 0.7, 0, 0xd8b020, 6)]);
  const hoop = (z) => [box(0.05, 0.8, 0.05, -0.3, 0.4, z, 0x8a8e94), box(0.05, 0.8, 0.05, 0.3, 0.4, z, 0x8a8e94), box(0.65, 0.05, 0.05, 0, 0.8, z, 0x8a8e94)];
  g.bikerack = mergeGeometries([...hoop(-0.6), ...hoop(0), ...hoop(0.6), box(0.7, 0.03, 1.4, 0, 0.015, 0, 0x5a5e64)]);
  const chair = (x, ry) => { const p = [box(0.4, 0.04, 0.4, 0, 0.45, 0, 0x2a2e34), box(0.4, 0.4, 0.04, 0, 0.67, -0.19, 0x2a2e34), box(0.32, 0.44, 0.04, 0, 0.22, 0.16, 0x8a8e94), box(0.32, 0.44, 0.04, 0, 0.22, -0.16, 0x8a8e94)]; const m = mergeGeometries(p); m.rotateY(ry); m.translate(x, 0, 0); return m; };
  g.cafeTable = mergeGeometries([cyl(0.42, 0.42, 0.04, 0, 0.74, 0, 0xe8e4d8, 8), cyl(0.04, 0.2, 0.72, 0, 0.36, 0, 0x4a4e54, 5), chair(-0.75, Math.PI / 2), chair(0.75, -Math.PI / 2)]);
  g.cart = mergeGeometries([box(1.7, 0.8, 0.9, 0, 0.8, 0, 0xc83a32), box(1.8, 0.06, 1.0, 0, 1.22, 0, 0xd8d8d0), box(1.7, 0.2, 0.02, 0, 0.9, 0.46, 0xf4e8c0), box(0.08, 0.5, 0.5, -0.7, 0.25, 0, 0x16181c), box(0.08, 0.5, 0.5, 0.7, 0.25, 0, 0x16181c), cyl(0.03, 0.03, 1.5, 0.5, 1.95, 0, 0xd8d8d8, 6), cyl(0.05, 1.3, 0.45, 0.5, 2.75, 0, 0xf4c830, 8), cyl(1.3, 1.3, 0.05, 0.5, 2.52, 0, 0xc83a32, 8), box(0.4, 0.25, 0.3, -0.5, 1.37, 0.1, 0x8a8e94), box(0.5, 0.04, 0.04, -1.1, 1.0, 0, 0x8a8e94)]);
  const sp = []; for (const x of [-1.95, 1.95]) for (const z of [-0.5, 0.5]) sp.push(box(0.07, 5.5, 0.07, x, 2.75, z, 0x8a8e94));
  g.scaffold = mergeGeometries([...sp, box(4.0, 0.06, 1.1, 0, 2.6, 0, 0x8a6a40), box(4.0, 0.06, 1.1, 0, 5.2, 0, 0x8a6a40), box(4.0, 0.05, 0.05, 0, 3.6, 0.5, 0x8a8e94), box(4.0, 0.05, 0.05, 0, 6.2 - 0.7, 0.5, 0x8a8e94), limb(-1.95, 0.1, 0.5, 1.95, 2.55, 0.5, 0.03, 0.03, 0x8a8e94, 4), limb(1.95, 2.7, 0.5, -1.95, 5.15, 0.5, 0.03, 0.03, 0x8a8e94, 4), box(4.0, 1.0, 0.02, 0, 3.1, 0.54, 0x2a6a4a), box(0.05, 0.05, 1.0, -1.95, 2.55, 0, 0x8a8e94), box(0.05, 0.05, 1.0, 1.95, 2.55, 0, 0x8a8e94)]);
  g.pole = mergeGeometries([cyl(0.1, 0.15, 9.0, 0, 4.5, 0, 0x5a4634, 5), box(0.1, 0.1, 1.7, 0, 8.0, 0, 0x4a3a2c), box(0.08, 0.08, 1.1, 0, 7.3, 0, 0x4a3a2c), box(0.07, 0.14, 0.07, 0, 8.1, -0.7, 0xd8d8d0), box(0.07, 0.14, 0.07, 0, 8.1, 0.7, 0xd8d8d0), cyl(0.22, 0.22, 0.7, 0.3, 6.7, 0, 0x6a6e74, 6)]);
  const bag = (r, x, z, sy) => { const q = new THREE.IcosahedronGeometry(r, 0); q.scale(1, sy, 1); q.translate(x, r * sy * 0.8, z); return colored(q, 0x18191c); };
  g.bags = mergeGeometries([bag(0.34, 0, 0, 0.8), bag(0.3, 0.42, 0.15, 0.75), bag(0.28, -0.1, 0.4, 0.7), box(0.34, 0.26, 0.26, -0.48, 0.13, -0.1, 0x8a6a40)]);
  g.barrel = mergeGeometries([cyl(0.29, 0.29, 0.88, 0, 0.44, 0, 0x2a5a8a, 8), cyl(0.31, 0.31, 0.06, 0, 0.45, 0, 0x1c3a5a, 8)]);
  const pal = []; for (let k = 0; k < 4; k++) { pal.push(box(1.2, 0.03, 1.0, 0, 0.135 + k * 0.15, 0, 0x9a7a4a)); pal.push(box(1.1, 0.1, 0.12, 0, 0.07 + k * 0.15, -0.4, 0x7a5e38)); pal.push(box(1.1, 0.1, 0.12, 0, 0.07 + k * 0.15, 0.4, 0x7a5e38)); }
  g.pallet = mergeGeometries(pal);
  // A-frame sandwich board: two chalkboards leaning together
  { const side = (sg) => { const f = colored(new THREE.BoxGeometry(0.62, 0.98, 0.03), 0x3a2a1c), p = colored(new THREE.BoxGeometry(0.5, 0.66, 0.012), 0x1c2a24); p.translate(0, 0.04, 0.02 * sg); const lines = []; for (let k = 0; k < 4; k++) { const l = colored(new THREE.BoxGeometry(0.18 + (k * 7 % 5) * 0.05, 0.025, 0.004), k === 0 ? 0xf0c840 : 0xe8e8e0); l.translate(-0.06 + (k % 2) * 0.04, 0.26 - k * 0.12, 0.028 * sg); lines.push(l); } const m = mergeGeometries([f, p, ...lines]); m.translate(0, 0.49, 0); m.rotateX(-sg * 0.24); m.translate(0, 0, sg * 0.23); return m; };
    g.aframe = mergeGeometries([side(1), side(-1)]); }
  // ---- vegetation (drawn with the foliage material; uvs pick leaves, bark or plain from the atlas)
  const TRUNK = 0x5a4634;
  if (lo) {
    g.tree = mergeGeometries([cyl(0.16, 0.26, 3.2, 0, 1.6, 0, TRUNK, 5, BARK), blob(2.3, 0, 4.7, 0, 0x4a7a3a, 0.9, 0, 0.12), blob(1.6, 1.0, 5.5, 0.4, 0x558a40, 0.9, 0, 0.12), blob(1.5, -0.9, 5.2, -0.5, 0x3f6c34, 0.9, 0, 0.12)]);
    g.tree2 = mergeGeometries([cyl(0.14, 0.22, 2.4, 0, 1.2, 0, TRUNK, 5, BARK), blob(1.8, 0, 3.7, 0, 0x5f9040, 1.25, 0, 0.12), blob(1.2, 0.3, 5.0, 0.2, 0x6ea048, 1.1, 0, 0.12)]);
  } else {
    g.tree = mergeGeometries([cyl(0.17, 0.3, 3.0, 0, 1.5, 0, TRUNK, 7, BARK), limb(0, 2.6, 0, 1.2, 4.4, 0.4, 0.14, 0.07, TRUNK, 5, BARK), limb(0, 2.8, 0, -1.1, 4.5, -0.6, 0.13, 0.07, TRUNK, 5, BARK), limb(0, 2.9, 0, 0.1, 4.8, 0.9, 0.11, 0.06, TRUNK, 5, BARK),
      blob(2.1, 0.1, 5.0, 0, 0x4a7a3a, 0.85), blob(1.6, 1.5, 5.1, 0.6, 0x558a40, 0.85), blob(1.55, -1.3, 4.9, -0.7, 0x3f6c34, 0.85), blob(1.4, 0.3, 6.1, 0.2, 0x62943f, 0.8)]);
    g.tree2 = mergeGeometries([cyl(0.13, 0.22, 2.6, 0, 1.3, 0, TRUNK, 7, BARK), limb(0, 2.3, 0, 0.5, 3.4, 0.2, 0.1, 0.05, TRUNK, 5, BARK), limb(0, 2.3, 0, -0.5, 3.5, -0.2, 0.1, 0.05, TRUNK, 5, BARK),
      blob(1.6, 0, 3.8, 0, 0x5f9040, 1.15), blob(1.3, 0.35, 5.0, 0.2, 0x6ea048, 1.05), blob(1.0, -0.4, 5.7, -0.3, 0x78aa4e, 1.0)]);
  }
  // broad oak and slim cypress for parks and gardens
  g.oak = lo ? mergeGeometries([cyl(0.22, 0.34, 2.8, 0, 1.4, 0, TRUNK, 5, BARK), blob(2.8, 0, 4.6, 0, 0x3f6a30, 0.62, 0, 0.12), blob(2.0, 1.6, 4.4, 0.8, 0x4a7a38, 0.6, 0, 0.12)])
    : mergeGeometries([cyl(0.24, 0.38, 2.7, 0, 1.35, 0, TRUNK, 7, BARK), limb(0, 2.3, 0, 1.8, 3.8, 0.6, 0.18, 0.09, TRUNK, 5, BARK), limb(0, 2.4, 0, -1.6, 3.9, -0.9, 0.17, 0.08, TRUNK, 5, BARK), limb(0, 2.5, 0, 0.3, 4.0, 1.7, 0.15, 0.07, TRUNK, 5, BARK),
      blob(2.4, 0, 4.9, 0, 0x3f6a30, 0.6), blob(2.0, 2.0, 4.5, 0.7, 0x4a7a38, 0.6), blob(1.9, -1.9, 4.6, -0.9, 0x365e2c, 0.6), blob(1.7, 0.4, 4.4, 2.0, 0x52823c, 0.6), blob(1.6, -0.6, 4.4, -2.0, 0x3a6630, 0.6), blob(1.6, 0.6, 5.8, 0.3, 0x5a8a40, 0.55)]);
  g.cypress = mergeGeometries([cyl(0.1, 0.16, 1.2, 0, 0.6, 0, TRUNK, 5, BARK), blob(0.75, 0, 2.2, 0, 0x2e5230, 1.7, lo ? 0 : 1, 0.16), blob(0.62, 0, 3.8, 0, 0x335a34, 1.6, 0, 0.16), blob(0.42, 0, 5.1, 0, 0x3a6238, 1.5, 0, 0.16)]);
  const cone = (r, h, y, hex) => { const q = new THREE.ConeGeometry(r, h, lo ? 6 : 9, 1, true); q.translate(0, y, 0); const c = colored(q, hex, LEAF), p = c.attributes.position, col = c.attributes.color; for (let i = 0; i < p.count; i++) { const t = (p.getY(i) - (y - h / 2)) / h, sh = 0.55 + 0.6 * t; col.setXYZ(i, col.getX(i) * sh, col.getY(i) * sh, col.getZ(i) * sh); } return c; };
  g.pine = mergeGeometries([cyl(0.12, 0.22, 2.2, 0, 1.1, 0, TRUNK, lo ? 5 : 7, BARK), cone(2.0, 2.8, 2.9, 0x2c5236), cone(1.6, 2.6, 4.4, 0x33603e), cone(1.2, 2.4, 5.8, 0x3a6c46), cone(0.75, 2.0, 7.1, 0x437a50)]);
  g.bush = lo ? mergeGeometries([blob(0.85, 0, 0.5, 0, 0x447236, 0.75, 0, 0.14), blob(0.6, 0.6, 0.42, 0.2, 0x4f8040, 0.75, 0, 0.14)]) : mergeGeometries([blob(0.8, 0, 0.5, 0, 0x447236, 0.75, 1, 0.22), blob(0.6, 0.65, 0.42, 0.2, 0x4f8040, 0.75, 0, 0.2), blob(0.55, -0.5, 0.4, -0.35, 0x3a6630, 0.75, 0, 0.2)]);
  { const q = new THREE.BoxGeometry(1.8, 0.85, 0.7, 4, 2, 2).toNonIndexed(), p = q.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = (hsh(Math.round(x * 30), Math.round(y * 30), Math.round(z * 30)) - 0.5) * 0.12; p.setXYZ(i, x * (1 + k), y + 0.43 + (y > 0 ? k : 0), z * (1 + k * 1.5)); } const c = colored(q, 0x3f6a34, LEAF), col = c.attributes.color; for (let i = 0; i < p.count; i++) { const sh = 0.6 + 0.6 * p.getY(i) / 0.9; col.setXYZ(i, col.getX(i) * sh, col.getY(i) * sh, col.getZ(i) * sh); } c.computeVertexNormals(); g.hedge = c; }
  // palm: bent ringed trunk, drooping V-section fronds, a few coconuts
  const palmParts = [];
  for (let i = 0; i < 7; i++) { const q = new THREE.CylinderGeometry(0.15 - i * 0.01, 0.19 - i * 0.012, 1.34, lo ? 5 : 6, 1, true); q.translate(Math.sin(i * 0.25) * 0.55, 0.65 + i * 1.28, 0); palmParts.push(colored(q, i % 2 ? 0x8a765a : 0x7a6850, BARK)); }
  const top = { x: Math.sin(7 * 0.25) * 0.55, y: 9.1 };
  const nf = lo ? 7 : 9, segs = lo ? 3 : 4;
  for (let i = 0; i < nf; i++) {
    const a = (i / nf) * Math.PI * 2 + (i % 2) * 0.25, len = 3.2 + (i % 3) * 0.35, rise = 0.5 + (i % 2) * 0.45, pts = [];
    for (let s = 0; s < segs; s++) {
      const t0 = s / segs, t1 = (s + 1) / segs;
      const y0 = Math.sin(t0 * 2.2) * rise * 1.6 - t0 * t0 * 2.6, y1 = Math.sin(t1 * 2.2) * rise * 1.6 - t1 * t1 * 2.6;
      const w0 = 0.62 * Math.sin(Math.min(1, t0 * 3 + 0.25) * 1.57) * (1 - t0 * 0.7), w1 = 0.62 * Math.sin(Math.min(1, t1 * 3 + 0.25) * 1.57) * (1 - t1 * 0.75), dr0 = w0 * 0.55, dr1 = w1 * 0.55;
      for (const sg of [-1, 1]) pts.push(0, y0, t0 * len, sg * w0, y0 - dr0, t0 * len, sg * w1, y1 - dr1, t1 * len, 0, y0, t0 * len, sg * w1, y1 - dr1, t1 * len, 0, y1, t1 * len);
    }
    const fg = tris(pts, i % 2 ? 0x4c8a3a : 0x3c7a34, (u, v, k) => [0.1 + (k % 7) * 0.05, 0.2 + (k % 5) * 0.12]);
    fg.rotateY(a); fg.translate(top.x, top.y, 0);
    palmParts.push(fg);
  }
  if (!lo) for (let k = 0; k < 2; k++) { const q = new THREE.IcosahedronGeometry(0.14, 0); q.translate(top.x + Math.cos(k * 2.1) * 0.2, top.y - 0.25, Math.sin(k * 2.1) * 0.2); palmParts.push(colored(q, 0x4a3420, BARK)); }
  g.palm = mergeGeometries(palmParts);
  // planter with a shrub, flower bed, grass tuft, rock
  g.planter = mergeGeometries([box(1.3, 0.5, 1.3, 0, 0.25, 0, 0xa8a49a, 0, PL), box(1.4, 0.08, 1.4, 0, 0.5, 0, 0x8a867c, 0, PL), box(1.14, 0.02, 1.14, 0, 0.55, 0, 0x3a2e22, 0, PL), blob(0.5, 0, 0.95, 0, 0x447236, 0.9, d1, 0.2), blob(0.36, 0.3, 0.8, 0.25, 0x58903e, 0.9, 0, 0.2), blob(0.32, -0.3, 0.78, -0.2, 0x3a6630, 0.9, 0, 0.2)]);
  { const pts = [], cols = [], fc = [0xf4d030, 0xe84a5a, 0xf4f0e8, 0xc86ad8, 0xf08a30]; for (let k = 0; k < (lo ? 6 : 12); k++) { const a = k * 2.4, rr = 0.15 + (k % 4) * 0.13, x = Math.cos(a) * rr, z = Math.sin(a) * rr, y = 0.3 + (k % 3) * 0.06, s = 0.07; pts.push(x - s, y, z - s, x + s, y, z - s, x, y + 0.03, z + s); cols.push(fc[k % fc.length]); pts.push(x - s, y, z + s * 0.3, x + s, y, z + s * 0.3, x, y + 0.03, z - s * 1.2); cols.push(fc[k % fc.length]); } g.flowers = mergeGeometries([blob(0.5, 0, 0.12, 0, 0x4f8a3a, 0.45, 0, 0.15), tris(pts, cols)]); }
  { const pts = [], n = lo ? 5 : 9; for (let k = 0; k < n; k++) { const a = k * 2.399, rr = 0.05 + (k % 3) * 0.07, x = Math.cos(a) * rr, z = Math.sin(a) * rr, h = 0.28 + (k % 4) * 0.09, lx = Math.cos(a + 1.57) * 0.045, lz = Math.sin(a + 1.57) * 0.045, ox = Math.cos(a) * 0.16, oz = Math.sin(a) * 0.16; pts.push(x - lx, 0, z - lz, x + lx, 0, z + lz, x + ox, h, z + oz); } g.tuft = tris(pts, 0x5c9440); }
  { const q = new THREE.IcosahedronGeometry(0.5, 0), p = q.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + (hsh(Math.round(x * 40), Math.round(y * 40), Math.round(z * 40)) - 0.5) * 0.5; p.setXYZ(i, x * k * 1.2, Math.max(0, y * k * 0.7 + 0.12), z * k); } q.computeVertexNormals(); g.rock = colored(q, 0x8a8880, PL); }
  return g;
}

export const PROP_DEFS = {
  lamp: { r: 0.2, breakable: true, speed: 6, mass: 0.6, light: [0, 7.0, 1.9] },
  lampDeco: { r: 0.2, breakable: true, speed: 5, mass: 0.5, light: [0, 4.2, 0] },
  tlight1: { r: 0.22, breakable: true, speed: 9, mass: 0.9 }, tlight2: { r: 0.22, breakable: true, speed: 9, mass: 0.9 }, tlight3: { r: 0.22, breakable: true, speed: 9, mass: 0.9 },
  hydrant: { r: 0.25, breakable: true, speed: 7, mass: 0.5, water: true },
  trash: { r: 0.32, breakable: true, speed: 2, mass: 0.15 }, bench: { r: 0.7, breakable: true, speed: 5, mass: 0.4 },
  mailbox: { r: 0.3, breakable: true, speed: 4, mass: 0.3 }, newsbox: { r: 0.3, breakable: true, speed: 3, mass: 0.25 },
  cone: { r: 0.2, breakable: true, speed: 0.5, mass: 0.05, soft: true }, barrier: { r: 0.9, breakable: true, speed: 2, mass: 0.2 },
  phone: { r: 0.6, breakable: true, speed: 8, mass: 0.7 }, meter: { r: 0.12, breakable: true, speed: 3, mass: 0.15 },
  sign: { r: 0.12, breakable: true, speed: 3, mass: 0.15 }, busstop: { r: 1.4, breakable: true, speed: 9, mass: 0.9 },
  dumpster: { r: 1.1, breakable: true, speed: 9, mass: 1.2 }, crate: { r: 0.6, breakable: true, speed: 3, mass: 0.3 },
  fence: { r: 0, breakable: true, speed: 0, mass: 0.2, noCollide: true, carOnly: true }, umbrella: { r: 0.15, breakable: true, speed: 1, mass: 0.1 },
  tree: { r: 0.35, breakable: false, leaf: 1 }, oak: { r: 0.4, breakable: false, leaf: 1 }, cypress: { r: 0.2, breakable: false, leaf: 1 }, tree2: { r: 0.3, breakable: false, leaf: 1 }, pine: { r: 0.3, breakable: false, leaf: 1 }, palm: { r: 0.3, breakable: false, leaf: 2 },
  bush: { r: 0.5, breakable: false, noCollide: true, leaf: 1 },
  // added street furniture and planting
  streetSign: { r: 0.1, breakable: true, speed: 3, mass: 0.15 }, bollard: { r: 0.12, breakable: true, speed: 5, mass: 0.4 },
  bikerack: { r: 0.5, breakable: true, speed: 4, mass: 0.3 }, cafeTable: { r: 0.6, breakable: true, speed: 2, mass: 0.15 },
  cart: { r: 0.95, breakable: true, speed: 6, mass: 0.8 }, scaffold: { r: 0, breakable: false, noCollide: true },
  aframe: { r: 0.32, breakable: true, speed: 1.5, mass: 0.1 },
  pole: { r: 0.2, breakable: false }, bags: { r: 0.45, breakable: true, speed: 1, mass: 0.1, soft: true },
  barrel: { r: 0.32, breakable: true, speed: 2, mass: 0.2 }, pallet: { r: 0.7, breakable: true, speed: 3, mass: 0.3 },
  mailbox2: { r: 0.14, breakable: true, speed: 2, mass: 0.1 }, picket: { r: 0, breakable: true, speed: 0, mass: 0.1, noCollide: true, carOnly: true, leaf: 2 },
  planter: { r: 0.75, breakable: false, leaf: 1 }, hedge: { r: 0.6, breakable: false, noCollide: true, leaf: 1 },
  flowers: { r: 0, breakable: false, noCollide: true, leaf: 2 }, tuft: { r: 0, breakable: false, noCollide: true, leaf: 2 }, rock: { r: 0.45, breakable: false, leaf: 1 },
};
const LOD_TYPES = ['tree', 'tree2', 'oak', 'cypress', 'pine', 'bush', 'palm', 'flowers', 'tuft', 'planter'];
const SMALL = new Set(['tuft', 'flowers', 'rock', 'bags', 'cone', 'meter', 'bollard', 'mailbox2']); // culled beyond a short range

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _e = new THREE.Euler(), _c = new THREE.Color();

export class Props {
  constructor() {
    this.list = [];
    this.grid = new Map();
    this.carGrid = new Map(); this.carOnly = true; this._outC = []; // fences: only vehicles hit them
    this.debris = [];
    this.glows = [];   // {x,y,z,r,g,b,size,alive,type}
    this.signals = []; // traffic signal heads
    this.payphones = [];
    this.geos = null;
    this._out = [];
    this._lodT = 0;
  }
  add(type, x, z, yaw = 0, scale = 1, y = null) {
    const d = PROP_DEFS[type];
    if (!d) { console.warn('unknown prop', type); return null; }
    const p = { type, x, z, y: y ?? groundHeight(x, z), yaw, scale, alive: true, def: d, mesh: null, index: -1, glow: null };
    this.list.push(p);
    if (!d.noCollide || d.carOnly) {
      const g = d.noCollide ? this.carGrid : this.grid, k = gkey(Math.floor(x / CELL), Math.floor(z / CELL));
      let a = g.get(k); if (!a) { a = []; g.set(k, a); } a.push(p);
    }
    if (d.light) {
      const c = Math.cos(yaw), s = Math.sin(yaw), l = d.light;
      p.glow = this.addGlow(x + l[0] * c + l[2] * s, p.y + l[1], z - l[0] * s + l[2] * c, type === 'lampDeco' ? 0xffd9a0 : 0xffc98a, type === 'lampDeco' ? 5 : 7, true);
    }
    if (type === 'phone') this.payphones.push(p);
    return p;
  }
  addGlow(x, y, z, hex, size = 6, pool = false) {
    const c = new THREE.Color(hex);
    const g = { x, y, z, r: c.r, g: c.g, b: c.b, size, pool, alive: true, index: this.glows.length };
    this.glows.push(g); return g;
  }
  near(x, z, r, out = this._out) {
    out.length = 0;
    const cx0 = Math.floor((x - r) / CELL), cx1 = Math.floor((x + r) / CELL), cz0 = Math.floor((z - r) / CELL), cz1 = Math.floor((z + r) / CELL);
    for (let cz = cz0; cz <= cz1; cz++) for (let cx = cx0; cx <= cx1; cx++) {
      const a = this.grid.get(gkey(cx, cz)); if (!a) continue;
      for (let i = 0; i < a.length; i++) if (a[i].alive) out.push(a[i]);
    }
    return out;
  }
  // props only vehicles collide with (fences)
  nearCarOnly(x, z, r, out = this._outC) {
    out.length = 0;
    const cx0 = Math.floor((x - r) / CELL), cx1 = Math.floor((x + r) / CELL), cz0 = Math.floor((z - r) / CELL), cz1 = Math.floor((z + r) / CELL);
    for (let cz = cz0; cz <= cz1; cz++) for (let cx = cx0; cx <= cx1; cx++) { const a = this.carGrid.get(gkey(cx, cz)); if (!a) continue; for (let i = 0; i < a.length; i++) if (a[i].alive) out.push(a[i]); }
    return out;
  }
  // push a circle out of solid props
  resolveCircle(p, r) {
    const list = this.near(p.x, p.z, r + 1.5);
    let hit = false;
    for (let i = 0; i < list.length; i++) {
      const o = list[i], rr = r + o.def.r * o.scale;
      const dx = p.x - o.x, dz = p.z - o.z, d2 = dx * dx + dz * dz;
      if (d2 < rr * rr && d2 > 1e-6) { const d = Math.sqrt(d2); p.x += dx / d * (rr - d); p.z += dz / d * (rr - d); hit = true; }
    }
    return hit;
  }

  build(scene) {
    const lowQ = G.quality.level < 1;
    const geos = this.geos = makeGeos(lowQ);
    const lod = this.lodGeos = lowQ ? null : makeGeos(true);
    // painted metal, wood and plastic: a soft specular and the sky's reflection instead of flat Lambert (Low keeps Lambert)
    const pm = (side) => (lowQ ? new THREE.MeshLambertMaterial({ vertexColors: true, side }) : new THREE.MeshStandardMaterial({ vertexColors: true, side, roughness: 0.62, metalness: 0.05, envMapIntensity: 0.6 }));
    this.mat = pm(THREE.FrontSide);
    this.matDS = pm(THREE.DoubleSide);
    // foliage: leaf / bark atlas, baked shading in vertex colours and a gentle sway in the wind
    this.leafU = { uTime: { value: 0 }, uWind: { value: 1 } };
    const leafMat = (side) => {
      const m = new THREE.MeshLambertMaterial({ vertexColors: true, map: TEX.foliage, side });
      m.onBeforeCompile = (sh) => {
        sh.uniforms.uTime = this.leafU.uTime; sh.uniforms.uWind = this.leafU.uWind;
        sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime; uniform float uWind;').replace('#include <begin_vertex>', `#include <begin_vertex>
        #ifdef USE_INSTANCING
        vec3 swp = instanceMatrix[3].xyz;
        #else
        vec3 swp = vec3(0.0);
        #endif
        float swk = max(position.y - 1.0, 0.0) * 0.02 * uWind;
        transformed.x += sin(uTime * 1.6 + swp.x * 0.7 + swp.z * 0.3 + position.y * 0.4) * swk;
        transformed.z += cos(uTime * 1.25 + swp.z * 0.6 + position.y * 0.35) * swk;`);
      };
      m.customProgramCacheKey = () => 'leaf' + side;
      return m;
    };
    this.matLeaf = leafMat(THREE.FrontSide); this.matLeafDS = leafMat(THREE.DoubleSide);
    const matOf = this.matOf = (type) => { const l = PROP_DEFS[type].leaf; return l === 2 ? this.matLeafDS : l === 1 ? this.matLeaf : this.mat; };
    const groups = new Map();
    for (const p of this.list) {
      const k = p.type + '|' + Math.floor(p.x / CHUNK) + '|' + Math.floor(p.z / CHUNK);
      let a = groups.get(k); if (!a) { a = []; groups.set(k, a); } a.push(p);
    }
    this.root = new THREE.Group(); this.root.name = 'props'; scene.add(this.root);
    const shadowTypes = new Set(['tree', 'tree2', 'oak', 'cypress', 'pine', 'palm', 'lamp', 'busstop', 'dumpster', 'phone', 'cart', 'pole', 'planter', 'scaffold', 'hedge']);
    // street furniture at the eye's level casts too (one instanced draw per kind and chunk in the shadow pass)
    if (!lowQ) for (const t of ['trash', 'bench', 'hydrant', 'mailbox', 'newsbox', 'bollard', 'cafeTable', 'aframe', 'barrel', 'crate', 'bikerack', 'lampDeco', 'tlight1', 'tlight2', 'tlight3', 'sign', 'streetSign', 'meter', 'umbrella', 'barrier', 'pallet', 'bags']) shadowTypes.add(t);
    this.lodMeshes = []; this.lodNear = G.quality.level >= 3 ? 170 : G.quality.level >= 2 ? 95 : 1; this.smallFar = G.quality.level >= 3 ? 280 : G.quality.level >= 2 ? 190 : 150;
    for (const [k, arr] of groups) {
      const type = k.split('|')[0];
      const im = new THREE.InstancedMesh(geos[type], matOf(type), arr.length);
      im.castShadow = shadowTypes.has(type) && G.quality.shadows; im.receiveShadow = false;
      const leafy = PROP_DEFS[type].leaf && type !== 'rock' && type !== 'planter' && type !== 'picket';
      arr.forEach((p, i) => {
        p.mesh = im; p.index = i; this._setMatrix(p);
        if (leafy) { const h = (Math.sin(p.x * 12.9898 + p.z * 78.233) * 43758.5453) % 1, v = 0.86 + Math.abs(h) * 0.3, w = (Math.sin(p.x * 3.7 + p.z * 9.1) * 0.5 + 0.5) * 0.14; im.setColorAt(i, _c.setRGB(v * (1 + w), v, v * (1 - w * 0.6))); }
      });
      im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.computeBoundingSphere(); im.computeBoundingBox();
      im.matrixAutoUpdate = false;
      this.root.add(im);
      const small = SMALL.has(type);
      if (small || (lod && LOD_TYPES.includes(type))) this.lodMeshes.push({ im, hi: geos[type], lo: lod && LOD_TYPES.includes(type) ? lod[type] : null, small, box: im.boundingBox });
    }
    this._buildGlows(scene);
    this._buildSignals(scene);
    // debris pool
    for (let i = 0; i < 24; i++) {
      const m = new THREE.Mesh(geos.trash, this.mat); m.visible = false; m.castShadow = G.quality.shadows; scene.add(m);
      this.debris.push({ mesh: m, active: false, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, rz: 0, life: 0, rest: 0 });
    }
  }
  _setMatrix(p) {
    _q.setFromEuler(_e.set(0, p.yaw, 0)); _s.set(p.scale, p.scale, p.scale); _p.set(p.x, p.y, p.z);
    p.mesh.setMatrixAt(p.index, _m.compose(_p, _q, _s));
  }
  _buildGlows(scene) {
    const n = this.glows.length;
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), size = new Float32Array(n);
    this.glows.forEach((g, i) => { pos[i * 3] = g.x; pos[i * 3 + 1] = g.y; pos[i * 3 + 2] = g.z; col[i * 3] = g.r; col[i * 3 + 1] = g.g; col[i * 3 + 2] = g.b; size[i] = g.size; });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('size', new THREE.BufferAttribute(size, 1));
    this.glowMat = new THREE.ShaderMaterial({
      uniforms: { map: { value: TEX.glow }, uNight: { value: 0 }, uScale: { value: 600 }, fogColor: { value: new THREE.Color() }, fogDensity: { value: 0.001 } },
      vertexShader: `attribute float size; varying vec3 vC; varying float vFog; uniform float uScale; uniform float fogDensity;
        // halos are a distance cue: smaller than before (bloom now does the near glow) and fading out as you walk up to the lamp
        void main(){ vC=color; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_Position=projectionMatrix*mv; float d=-mv.z; gl_PointSize=clamp(size*uScale/d*0.6, 1.5, 48.0); vFog=exp(-fogDensity*fogDensity*d*d*0.35)*smoothstep(8.0, 26.0, d); }`,
      fragmentShader: `uniform sampler2D map; uniform float uNight; varying vec3 vC; varying float vFog;
        void main(){ vec4 t=texture2D(map,gl_PointCoord); gl_FragColor=vec4(vC*t.a*uNight*1.6*vFog, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
      vertexColors: true, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
    });
    this.glowPoints = new THREE.Points(geo, this.glowMat);
    this.glowPoints.frustumCulled = false; this.glowPoints.renderOrder = 5;
    scene.add(this.glowPoints);
    // light pools on the ground under street lamps
    const pg = new THREE.PlaneGeometry(1, 1); pg.rotateX(-Math.PI / 2);
    this.poolMat = new THREE.MeshBasicMaterial({ map: TEX.glow, color: 0xffc27a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const byChunk = new Map();
    for (const g of this.glows) { if (!g.pool) continue; const k = Math.floor(g.x / CHUNK) + '|' + Math.floor(g.z / CHUNK); let a = byChunk.get(k); if (!a) { a = []; byChunk.set(k, a); } a.push(g); }
    this.poolMeshes = [];
    for (const [, arr] of byChunk) {
      const im = new THREE.InstancedMesh(pg, this.poolMat, arr.length);
      arr.forEach((g, i) => { _p.set(g.x, groundHeight(g.x, g.z) + 0.04, g.z); _s.set(15, 1, 15); _q.identity(); im.setMatrixAt(i, _m.compose(_p, _q, _s)); g.poolMesh = im; g.poolIndex = i; });
      im.computeBoundingSphere(); im.matrixAutoUpdate = false; im.renderOrder = 2; im.visible = false;
      scene.add(im); this.poolMeshes.push(im);
    }
  }
  restoreGlow(g) {
    if (!g || g.alive) return; g.alive = true;
    const a = this.glowPoints.geometry.attributes.position; a.setY(g.index, g.y); a.needsUpdate = true;
    if (g.poolMesh) { _p.set(g.x, groundHeight(g.x, g.z) + 0.04, g.z); _s.set(15, 1, 15); _q.identity(); g.poolMesh.setMatrixAt(g.poolIndex, _m.compose(_p, _q, _s)); g.poolMesh.instanceMatrix.needsUpdate = true; }
  }
  killGlow(g) {
    if (!g || !g.alive) return; g.alive = false;
    const a = this.glowPoints.geometry.attributes.position; a.setY(g.index, -9999); a.needsUpdate = true;
    if (g.poolMesh) { _m.makeScale(0, 0, 0); g.poolMesh.setMatrixAt(g.poolIndex, _m); g.poolMesh.instanceMatrix.needsUpdate = true; }
  }
  // Traffic signals: a lamp triple per approach
  _buildSignals(scene) {
    const heads = this.signals;
    const n = heads.length * 3;
    // a short lens disc facing the approaching traffic (24 triangles instead of a 80-triangle sphere: there are thousands)
    const geo = new THREE.CylinderGeometry(0.15, 0.15, 0.06, 6); geo.rotateX(Math.PI / 2);
    this.signalMat = new THREE.MeshBasicMaterial({ toneMapped: false });
    const im = this.signalMesh = new THREE.InstancedMesh(geo, this.signalMat, Math.max(1, n));
    heads.forEach((h, i) => {
      for (let k = 0; k < 3; k++) { _p.set(h.x, h.y + 0.36 - k * 0.36, h.z); _q.setFromEuler(_e.set(0, h.axis ? Math.PI / 2 : 0, 0)); _s.set(1, 1, 1); im.setMatrixAt(i * 3 + k, _m.compose(_p, _q, _s)); im.setColorAt(i * 3 + k, _c.setRGB(0.05, 0.05, 0.05)); }
    });
    im.frustumCulled = false; im.matrixAutoUpdate = false;
    scene.add(im);
    this._sigPhase = -1;
  }
  addSignal(x, y, z, node, axis, prop) { this.signals.push({ x, y, z, node, axis, prop, state: -1 }); }

  // Knock a breakable prop over (hit by a vehicle or explosion)
  knock(p, vx, vz, power = 1) {
    if (!p.alive || !p.def.breakable) return false;
    if (G.propPhys) { const sp = Math.hypot(vx, vz), b = G.propPhys.activate(p, vx * 0.8, Math.min(7, 1.5 + sp * 0.18) * power, vz * 0.8); if (b) return true; } // a rigid body (src/world/propphys.js)
    p.alive = false;
    _m.makeScale(0, 0, 0); p.mesh.setMatrixAt(p.index, _m); p.mesh.instanceMatrix.needsUpdate = true;
    if (p.glow) this.killGlow(p.glow);
    for (const s of this.signals) if (s.prop === p) s.dead = true;
    let d = this.debris.find((q) => !q.active);
    if (!d) { d = this.debris.reduce((a, b) => (a.life > b.life ? a : b)); }
    d.active = true; d.life = 0; d.rest = 0;
    d.mesh.geometry = this.geos[p.type]; d.mesh.visible = true; d.mesh.material = this.matOf(p.type);
    d.mesh.position.set(p.x, p.y + 0.05, p.z); d.mesh.rotation.set(0, p.yaw, 0); d.mesh.scale.setScalar(p.scale);
    const light = 1 / Math.max(0.2, p.def.mass);
    const sp = Math.hypot(vx, vz);
    d.vx = vx * 0.55 * Math.min(1.4, light * 0.6) + rand(-1, 1); d.vz = vz * 0.55 * Math.min(1.4, light * 0.6) + rand(-1, 1);
    d.vy = Math.min(7, 1.5 + sp * 0.18 * Math.min(2, light)) * power;
    const tall = p.type.startsWith('lamp') || p.type.startsWith('tlight') || p.type === 'sign' || p.type === 'meter' || p.type === 'streetSign';
    d.tall = tall; d.fall = 0; d.maxFall = tall && sp < 12 && power <= 1 ? rand(0.3, 0.7) : Math.PI / 2 - 0.03; // a slow hit bends the pole, a fast one fells it
    d.fallAxisX = sp > 0.1 ? vz / sp : 1; d.fallAxisZ = sp > 0.1 ? -vx / sp : 0;
    d.rx = tall ? 0 : rand(-6, 6); d.rz = tall ? 0 : rand(-6, 6); d.ry = rand(-3, 3);
    if (tall) { d.vx *= 0.25; d.vz *= 0.25; d.vy = 0; }
    if (p.def.water && G.particles) G.particles.addEmitter({ type: 'water', x: p.x, y: p.y + 0.2, z: p.z, life: 18 });
    if (G.audio) G.audio.playAt(tall ? 'metalCrash' : 'thud', p.x, p.y + 1, p.z, 0.8);
    if (G.particles) G.particles.burst('spark', p.x, p.y + 0.6, p.z, 8, 4);
    return true;
  }
  explodeNear(x, z, r) {
    if (G.propPhys) { G.propPhys.explode(x, 1, z, r, 24000); return; }
    const list = this.near(x, z, r).slice();
    for (const p of list) { const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz) || 1; if (d < r) this.knock(p, dx / d * 12, dz / d * 12, 1.4); }
  }

  update(dt, night, traffT) {
    // debris physics
    for (const d of this.debris) {
      if (!d.active) continue;
      d.life += dt;
      const m = d.mesh;
      if (d.tall) {
        // topple like a felled pole
        if (d.fall < (d.maxFall ?? Math.PI / 2 - 0.03) - 0.01) { d.fallV = (d.fallV || 1.2) + dt * 5 * Math.sin(Math.max(0.15, d.fall)); d.fall = Math.min(d.maxFall ?? Math.PI / 2 - 0.03, d.fall + d.fallV * dt); if (d.fall >= Math.PI / 2 - 0.04 && G.audio) G.audio.playAt('metalCrash', m.position.x, 1, m.position.z, 0.6); }
        _q.setFromAxisAngle(_p.set(d.fallAxisX, 0, d.fallAxisZ).normalize(), d.fall);
        m.quaternion.copy(_q);
        m.position.x += d.vx * dt; m.position.z += d.vz * dt; d.vx *= 0.96; d.vz *= 0.96;
      } else {
        d.vy -= 20 * dt;
        m.position.x += d.vx * dt; m.position.y += d.vy * dt; m.position.z += d.vz * dt;
        m.rotation.x += d.rx * dt; m.rotation.y += d.ry * dt; m.rotation.z += d.rz * dt;
        const gh = groundHeight(m.position.x, m.position.z) + 0.25;
        if (m.position.y < gh) { m.position.y = gh; if (Math.abs(d.vy) > 2.5 && G.audio) G.audio.playAt('thud', m.position.x, 1, m.position.z, 0.4); d.vy = -d.vy * 0.35; d.vx *= 0.7; d.vz *= 0.7; d.rx *= 0.6; d.rz *= 0.6; d.ry *= 0.6; if (Math.abs(d.vy) < 0.8) { d.vy = 0; d.rx *= 0.5; d.rz *= 0.5; } }
      }
      if (d.life > 40) { d.active = false; m.visible = false; d.fallV = 0; }
    }
    // foliage sway, level of detail and small-prop culling by distance to each chunk
    this.leafU.uTime.value = G.time || 0; this.leafU.uWind.value = 1 + (G.sky ? (G.sky.wetness || 0) * 1.6 : 0);
    this._lodT -= dt;
    if (this._lodT <= 0 && G.camera) {
      this._lodT = 0.4;
      const c = G.camera.position;
      for (const l of this.lodMeshes) {
        const b = l.box, dx = Math.max(b.min.x - c.x, 0, c.x - b.max.x), dz = Math.max(b.min.z - c.z, 0, c.z - b.max.z), d = Math.hypot(dx, dz);
        if (l.lo) { const want = d < this.lodNear ? l.hi : l.lo; if (l.im.geometry !== want) l.im.geometry = want; }
        if (l.small) l.im.visible = d < this.smallFar;
      }
    }
    // night lighting
    const n = clamp(night, 0, 1);
    this.glowMat.uniforms.uNight.value = n;
    if (G.scene.fog) { this.glowMat.uniforms.fogDensity.value = G.scene.fog.density || 0.001; }
    this.glowMat.uniforms.uScale.value = (G.gfx ? G.gfx.renderH : G.renderer.domElement.height) * 0.55;
    this.poolMat.opacity = n * (0.34 + (G.sky ? G.sky.wetness * 0.3 : 0));
    const pv = n > 0.02;
    for (const pm of this.poolMeshes) pm.visible = pv;
    // traffic signals: refresh colours when the phase changes
    const ph = Math.floor(traffT * 2);
    if (ph !== this._sigPhase && this.signalMesh) {
      this._sigPhase = ph;
      const im = this.signalMesh; let dirty = false;
      for (let i = 0; i < this.signals.length; i++) {
        const s = this.signals[i]; const st = s.dead ? 3 : lightState(s.node, s.axis, traffT);
        if (st === s.state) continue; s.state = st; dirty = true;
        im.setColorAt(i * 3, st === 2 ? _c.setRGB(3.2, 0.12, 0.08) : _c.setRGB(0.1, 0.02, 0.02));
        im.setColorAt(i * 3 + 1, st === 1 ? _c.setRGB(3.0, 1.9, 0.1) : _c.setRGB(0.1, 0.07, 0.01));
        im.setColorAt(i * 3 + 2, st === 0 ? _c.setRGB(0.15, 3.0, 0.5) : _c.setRGB(0.01, 0.1, 0.03));
      }
      if (dirty) im.instanceColor.needsUpdate = true;
    }
  }
}
