// Procedural weapon models: side profiles extruded with chamfered edges, lathed barrels and optics, rails, magazines,
// stocks and sights, in polymer, steel, wood and rubber, with a shader that wears the edges and applies finishes.
// Also the held-weapon views (player and nearby NPCs, drawn at the rig's hand socket), muzzle flash, ejected casings,
// dropped magazines, the flashlight cone and laser, and icons rendered from the real models for the wheel and HUD.
// Frame: origin in the palm, +Z down the barrel, +Y up, +X the gun's left side. Metres.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { G } from '../g.js';
import { clamp, rand } from '../util.js';
import { WEAPONS, FINISHES, statsFor, npcMods } from './weapons.js';
import { groundHeight, WATER_Y } from '../world/map.js';

const KIND = { poly: 0, metal: 1, wood: 2, rubber: 3, glass: 4, glow: 5, brass: 6, paint: 7 };
const _c = new THREE.Color(), _m4 = new THREE.Matrix4(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(1, 1, 1);
// palette (sRGB hex)
const C = { poly: 0x1d1e21, polyG: 0x2c2e33, polyT: 0x6a5c44, steel: 0x34373c, blue: 0x22262c, bright: 0x8c9096, alu: 0x4a4d52, walnut: 0x5a3820, oak: 0x7a5530, rub: 0x131314, lens: 0x0e1622, brass: 0xb08a3a, red: 0xff2a1a, olive: 0x4a5034, tan: 0x8a7652, orange: 0xd86a18, yellow: 0xd8b420, grey: 0x6a6e74 };

// ---------------------------------------------------------------- geometry builder
class B {
  constructor() { this.g = { main: [] }; this.cur = 'main'; this.a = {}; }
  grp(n) { this.cur = n; if (!this.g[n]) this.g[n] = []; return this; }
  add(geo, color, kind = 'poly', tint = 1, wear = 0.5) {
    let g = geo.index ? geo.toNonIndexed() : geo;
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    if (!g.attributes.normal) g.computeVertexNormals();
    const n = g.attributes.position.count, col = new Float32Array(n * 3), w = new Float32Array(n * 3);
    _c.set(color); const kk = KIND[kind] ?? kind;
    for (let i = 0; i < n; i++) { col[i * 3] = _c.r; col[i * 3 + 1] = _c.g; col[i * 3 + 2] = _c.b; w[i * 3] = kk; w[i * 3 + 1] = tint; w[i * 3 + 2] = wear; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('aW', new THREE.BufferAttribute(w, 3));
    this.g[this.cur].push(g); return g;
  }
  build() { const o = {}; for (const k in this.g) if (this.g[k].length) { o[k] = mergeGeometries(this.g[k]); o[k].computeBoundingSphere(); } o.anchors = this.a; return o; }
}
const rot = (g, rx = 0, ry = 0, rz = 0) => { if (rx || ry || rz) g.applyMatrix4(_m4.makeRotationFromEuler(_e.set(rx, ry, rz))); return g; };
const box = (w, h, d, x, y, z, rx, ry, rz) => rot(new THREE.BoxGeometry(w, h, d), rx, ry, rz).translate(x, y, z);
// cylinder along +Z: r at the back, r2 at the front
const cyl = (r, len, x, y, z, seg = 14, r2 = r) => new THREE.CylinderGeometry(r2, r, len, seg).rotateX(Math.PI / 2).translate(x, y, z);
const cylX = (r, len, x, y, z, seg = 14) => new THREE.CylinderGeometry(r, r, len, seg).rotateZ(Math.PI / 2).translate(x, y, z);
const cylY = (r, len, x, y, z, seg = 12, r2 = r) => new THREE.CylinderGeometry(r2, r, len, seg).translate(x, y, z);
// lathe along +Z: pts [[radius, z]]
const lathe = (pts, x, y, z, seg = 16) => new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(Math.max(0.0001, p[0]), p[1])), seg).rotateX(Math.PI / 2).translate(x, y, z);
const sph = (r, x, y, z, sx = 1, sy = 1, sz = 1) => new THREE.SphereGeometry(r, 10, 7).scale(sx, sy, sz).translate(x, y, z);
const tor = (r, t, arc, x, y, z, rx, ry, rz) => rot(new THREE.TorusGeometry(r, t, 6, 14, arc), rx, ry, rz).translate(x, y, z);
// a side profile (points [z, y]) extruded across the gun, centred on x, with a small chamfer
function prof(pts, width, x = 0, bevel = 0.0012, holes = null) {
  const sh = new THREE.Shape(pts.map((p) => new THREE.Vector2(p[0], p[1])));
  if (holes) for (const h of holes) sh.holes.push(new THREE.Path(h.map((p) => new THREE.Vector2(p[0], p[1]))));
  const bv = Math.min(bevel, width * 0.3), d = Math.max(0.0005, width - bv * 2);
  const g = new THREE.ExtrudeGeometry(sh, { depth: d, bevelEnabled: bv > 0, bevelThickness: bv, bevelSize: bv, bevelSegments: 1, curveSegments: 5 });
  g.rotateY(-Math.PI / 2); g.translate(x + d / 2, 0, 0); return g;
}
// rounded rectangle profile in (z, y)
function rr(z0, y0, z1, y1, r = 0.004, n = 3) {
  const p = [], cs = [[z1 - r, y1 - r, 0], [z0 + r, y1 - r, 1], [z0 + r, y0 + r, 2], [z1 - r, y0 + r, 3]];
  for (const [cz, cy, q] of cs) for (let i = 0; i <= n; i++) { const a = (q + i / n) * Math.PI / 2; p.push([cz + Math.cos(a) * r, cy + Math.sin(a) * r]); }
  return p;
}
// picatinny rail along z on top (y = base) or side
function rail(b, z0, z1, y, x = 0, w = 0.021, color = C.steel) {
  b.add(box(w, 0.006, z1 - z0, x, y + 0.003, (z0 + z1) / 2), color, 'metal', 1, 0.7);
  const n = Math.floor((z1 - z0) / 0.01); for (let i = 0; i < n; i++) b.add(box(w + 0.004, 0.0035, 0.005, x, y + 0.0078, z0 + 0.005 + i * 0.01), color, 'metal', 1, 0.8);
}
function trigger(b, z, y, big = 1) {
  // guard: a loop under the receiver; trigger blade inside it
  b.add(prof([[z - 0.016 * big, y], [z + 0.03 * big, y], [z + 0.03 * big, y - 0.006], [z + 0.012 * big, y - 0.028 * big], [z - 0.012 * big, y - 0.028 * big], [z - 0.018 * big, y - 0.02 * big]], 0.012, 0, 0.001, [[[z - 0.01 * big, y - 0.004], [z + 0.022 * big, y - 0.004], [z + 0.008 * big, y - 0.022 * big], [z - 0.008 * big, y - 0.022 * big], [z - 0.012 * big, y - 0.016 * big]]]), C.poly, 'poly', 1, 0.4);
  b.add(prof([[z + 0.002, y - 0.002], [z + 0.008, y - 0.002], [z + 0.004, y - 0.016 * big], [z - 0.001, y - 0.017 * big]], 0.005), C.steel, 'metal', 0, 0.4);
}
// a pistol grip, raked back, with stippled panels
function grip(b, z, y, h = 0.085, rake = 0.3, w = 0.028, color = C.poly, kind = 'poly', panels = true) {
  const dz = Math.tan(rake) * h;
  b.add(prof([[z + 0.016, y], [z - 0.02, y + 0.004], [z - 0.028 - dz, y - h + 0.01], [z - 0.022 - dz, y - h], [z + 0.012 - dz, y - h], [z + 0.02 - dz * 0.5, y - h * 0.5], [z + 0.012, y - 0.012]], w, 0, 0.0025), color, kind, 1, 0.5);
  if (panels) for (const s of [-1, 1]) b.add(prof([[z + 0.008, y - 0.012], [z - 0.016, y - 0.008], [z - 0.022 - dz * 0.9, y - h + 0.016], [z + 0.004 - dz, y - h + 0.012]], 0.002, s * (w / 2 + 0.0005), 0.0004), kind === 'wood' ? C.walnut : C.rub, kind === 'wood' ? 'wood' : 'rubber', 0, 0.3);
}
// box magazine (straight or curved) hanging from (z, y), down by len
function mag(b, z, y, len, w = 0.02, d = 0.03, curve = 0, color = C.poly, kind = 'poly') {
  const pts = [], n = 6;
  for (let i = 0; i <= n; i++) { const t = i / n, yy = y - t * len, cz = z + curve * t * t * len; pts.push([cz + d / 2, yy]); }
  for (let i = n; i >= 0; i--) { const t = i / n, yy = y - t * len, cz = z + curve * t * t * len; pts.push([cz - d / 2, yy]); }
  b.add(prof(pts, w, 0, 0.0012), color, kind, 1, 0.6);
  const ez = z + curve * len; b.add(box(w + 0.004, 0.007, d + 0.006, 0, y - len - 0.002, ez), color, kind, 1, 0.7); // base plate
}
function sightPost(b, z, y, h = 0.012) { b.add(box(0.004, h, 0.006, 0, y + h / 2, z), C.steel, 'metal', 0, 0.3); b.add(box(0.0025, 0.0025, 0.0025, 0, y + h - 0.002, z - 0.0032), C.yellow, 'glow', 0, 0); }
function rearNotch(b, z, y) { for (const s of [-1, 1]) b.add(box(0.005, 0.008, 0.007, s * 0.0045, y + 0.004, z), C.steel, 'metal', 0, 0.3); }

// ---------------------------------------------------------------- weapon builders. m = mods. Anchors:
// muzzle [x,y,z], eject [x,y,z], top [y, z0, z1] (optic rail), under [y, z] (grip / pistol light), side [x, y, z] (rail
// light or laser), supp [radius]. A builder puts moving parts in their own groups (slide, pump, bolt, mag, cyl, warhead).
const M = {};
M.pistol = (b, m, o = {}) => {
  const L = o.len || 0.18, sh = o.slide || C.steel, fr = o.frame || C.poly, fk = o.frameKind || 'poly';
  // frame + dust cover with a short accessory rail
  b.add(prof([[-0.04, 0.03], [L - 0.05, 0.03], [L - 0.048, 0.012], [0.03, 0.01], [0.012, 0.004], [-0.03, 0.006], [-0.046, 0.02]], 0.024, 0, 0.0015), fr, fk, 1, 0.5);
  rail(b, 0.055, L - 0.055, 0.004, 0, 0.018, fr);
  grip(b, -0.012, 0.012, o.gripH || 0.08, 0.3, 0.027, o.gripCol || fr, o.gripKind || fk, !o.woodGrip);
  if (o.woodGrip) for (const s of [-1, 1]) b.add(prof([[0.0, 0.0], [-0.03, 0.004], [-0.046, -0.06], [-0.014, -0.064]], 0.003, s * 0.0148, 0.0008), C.walnut, 'wood', 0, 0.4);
  trigger(b, 0.006, 0.01);
  if (o.hammer) b.add(prof([[-0.044, 0.05], [-0.054, 0.062], [-0.06, 0.06], [-0.05, 0.045]], 0.008), C.steel, 'metal', 0, 0.6);
  // the slide: its own group so it can blow back
  b.grp('slide');
  b.add(prof([[-0.046, 0.03], [L - 0.036, 0.03], [L - 0.03, 0.04], [L - 0.034, 0.064], [-0.042, 0.065], [-0.048, 0.058]], 0.026, 0, 0.0018), sh, 'metal', 1, 0.75);
  for (let i = 0; i < 7; i++) for (const s of [-1, 1]) b.add(box(0.0012, 0.022, 0.0022, s * 0.0132, 0.048, -0.036 + i * 0.0045), C.blue, 'metal', 0, 0.2); // serrations
  b.add(box(0.002, 0.012, 0.03, -0.0132, 0.052, 0.045), 0x0b0b0d, 'metal', 0, 0); // ejection port
  b.add(cyl(0.0065, 0.008, 0, 0.046, L - 0.031, 12), 0x0a0a0b, 'metal', 0, 0); // bore
  sightPost(b, L - 0.04, 0.065, 0.006); rearNotch(b, -0.036, 0.065);
  b.grp('mag');
  if (m.mag === 'ext') { mag(b, -0.022, -0.06, 0.06, 0.02, 0.026, -0.1, C.polyG); }
  else b.add(box(0.026, 0.008, 0.036, 0, -0.068 - (o.gripH ? o.gripH - 0.08 : 0), -0.034), fr, fk, 1, 0.6);
  b.grp('main');
  b.a.muzzle = [0, 0.046, L - 0.03]; b.a.eject = [-0.014, 0.054, 0.045]; b.a.top = [0.065, -0.02, 0.06]; b.a.under = [0.004, L - 0.085]; b.a.side = null; b.a.supp = 0.0155; b.a.magAt = [0, -0.05, -0.02];
};
M.pistol45 = (b, m) => M.pistol(b, m, { len: 0.205, slide: C.bright, frame: C.steel, frameKind: 'metal', woodGrip: true, hammer: true, gripH: 0.088 });
M.mpistol = (b, m) => {
  M.pistol(b, { mag: 'std' }, { len: 0.17, slide: C.blue, frame: C.polyG });
  b.grp('mag'); b.g.mag.length = 0; mag(b, -0.02, -0.06, m.mag === 'ext' ? 0.15 : 0.1, 0.019, 0.024, -0.08, C.poly); b.grp('main');
  b.add(lathe([[0.009, 0], [0.011, 0.002], [0.011, 0.034], [0.008, 0.036]], 0, 0.046, 0.14), C.blue, 'metal', 1, 0.6); // compensator
  for (let i = 0; i < 3; i++) b.add(box(0.024, 0.003, 0.004, 0, 0.056, 0.15 + i * 0.008), 0x0a0a0b, 'metal', 0, 0);
  b.add(prof([[0.11, 0.004], [0.13, 0.004], [0.128, -0.04], [0.112, -0.04]], 0.016, 0, 0.002), C.poly, 'poly', 1, 0.4); // folding fore-grip
  b.a.muzzle = [0, 0.046, 0.176]; b.a.under = null;
};
M.revolver = (b, m) => {
  const bz0 = 0.03, bz1 = 0.2;
  b.add(prof([[-0.035, 0.03], [bz0, 0.03], [bz0, 0.072], [-0.03, 0.07], [-0.046, 0.06]], 0.022, 0, 0.0015), C.bright, 'metal', 1, 0.7); // frame
  b.add(prof([[bz0, 0.04], [bz1, 0.046], [bz1, 0.07], [bz0, 0.072]], 0.016, 0, 0.0015), C.bright, 'metal', 1, 0.7); // barrel + underlug
  b.add(box(0.006, 0.006, bz1 - bz0 - 0.01, 0, 0.074, (bz0 + bz1) / 2), C.steel, 'metal', 1, 0.5); // vent rib
  b.add(cyl(0.0058, 0.006, 0, 0.06, bz1 - 0.002), 0x0a0a0b, 'metal', 0, 0);
  sightPost(b, bz1 - 0.012, 0.074, 0.007); rearNotch(b, -0.024, 0.07);
  b.add(prof([[-0.04, 0.05], [-0.06, 0.068], [-0.066, 0.064], [-0.052, 0.044]], 0.008), C.steel, 'metal', 0, 0.6); // hammer
  b.add(prof([[-0.006, 0.03], [-0.04, 0.03], [-0.062, -0.04], [-0.056, -0.07], [-0.03, -0.072], [-0.016, -0.03]], 0.03, 0, 0.004), C.walnut, 'wood', 0, 0.4); // grip
  for (const s of [-1, 1]) b.add(box(0.002, 0.008, 0.008, s * 0.0155, -0.012, -0.032), C.brass, 'brass', 0, 0.2);
  trigger(b, 0.004, 0.03, 0.9);
  b.grp('cyl');
  b.add(cyl(0.019, 0.04, 0, 0.051, 0.008, 18), C.steel, 'metal', 1, 0.6);
  for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; b.add(box(0.004, 0.004, 0.026, Math.cos(a) * 0.0185, 0.051 + Math.sin(a) * 0.0185, 0.008, 0, 0, a), 0x101114, 'metal', 0, 0); b.add(cyl(0.004, 0.002, Math.cos(a + 0.52) * 0.011, 0.051 + Math.sin(a + 0.52) * 0.011, 0.029), C.brass, 'brass', 0, 0.2); }
  b.grp('main');
  b.a.muzzle = [0, 0.06, bz1]; b.a.top = [0.075, -0.015, 0.05]; b.a.under = [0.04, 0.15]; b.a.cylC = [0, 0.051, 0.008]; b.a.supp = 0;
};
M.sawnoff = (b) => {
  for (const s of [-1, 1]) { b.add(cyl(0.0105, 0.29, s * 0.0108, 0.05, 0.175), C.blue, 'metal', 1, 0.65); b.add(cyl(0.0085, 0.004, s * 0.0108, 0.05, 0.32), 0x0a0a0b, 'metal', 0, 0); }
  b.add(box(0.008, 0.004, 0.26, 0, 0.062, 0.18), C.blue, 'metal', 1, 0.5); // rib
  b.add(prof([[-0.02, 0.026], [0.035, 0.026], [0.035, 0.07], [-0.02, 0.07], [-0.03, 0.06]], 0.034, 0, 0.002), C.steel, 'metal', 1, 0.7); // action
  b.add(prof([[0.04, 0.03], [0.17, 0.034], [0.17, 0.046], [0.04, 0.046]], 0.03, 0, 0.003), C.walnut, 'wood', 0, 0.5); // forend
  b.add(prof([[-0.02, 0.06], [-0.07, 0.05], [-0.085, -0.035], [-0.06, -0.05], [-0.034, -0.02], [-0.01, 0.022]], 0.032, 0, 0.004), C.walnut, 'wood', 0, 0.5); // cut-down grip
  b.add(prof([[-0.02, 0.07], [-0.04, 0.08], [-0.044, 0.076], [-0.03, 0.066]], 0.016), C.steel, 'metal', 0, 0.5); // lever
  for (const s of [-1, 1]) b.add(prof([[-0.026, 0.07], [-0.04, 0.078], [-0.042, 0.072], [-0.032, 0.064]], 0.005, s * 0.008), C.steel, 'metal', 0, 0.6); // hammers
  trigger(b, 0.005, 0.026);
  b.a.muzzle = [0, 0.05, 0.322]; b.a.supp = 0;
};
// carbines and rifles share a lower receiver with a pistol grip and trigger at the origin
function lower(b, z0, z1, col = C.alu, kind = 'metal') {
  b.add(prof([[z0, 0.035], [z1, 0.035], [z1, 0.012], [0.06, 0.008], [0.03, 0.002], [-0.01, 0.002], [z0, 0.018]], 0.024, 0, 0.0015), col, kind, 1, 0.6);
  grip(b, -0.006, 0.006, 0.082, 0.36, 0.026);
  trigger(b, 0.012, 0.004);
}
function stockAR(b, z, y, col = C.poly) {
  b.add(cyl(0.014, 0.17, 0, y, z - 0.085, 12), C.alu, 'metal', 1, 0.6); // buffer tube
  b.add(prof([[z - 0.08, y + 0.022], [z - 0.24, y + 0.028], [z - 0.26, y + 0.03], [z - 0.262, y - 0.068], [z - 0.24, y - 0.07], [z - 0.17, y - 0.028], [z - 0.08, y - 0.016]], 0.04, 0, 0.004), col, 'poly', 1, 0.5);
  b.add(box(0.042, 0.1, 0.012, 0, y - 0.02, z - 0.262), C.rub, 'rubber', 0, 0.2); // butt pad
}
function handguard(b, z0, z1, y, r = 0.023, col = C.poly, slots = true) {
  b.add(cyl(r, z1 - z0, 0, y, (z0 + z1) / 2, 8), col, 'poly', 1, 0.6);
  if (slots) for (let i = 0; i < Math.floor((z1 - z0) / 0.03); i++) for (const s of [-1, 1]) b.add(box(0.003, 0.008, 0.016, s * (r - 0.0004), y, z0 + 0.02 + i * 0.03), 0x0b0b0c, 'poly', 0, 0);
}
function flashHider(b, z, y, r = 0.0105) {
  b.add(lathe([[r * 0.9, 0], [r, 0.004], [r, 0.04], [r * 0.85, 0.044]], 0, y, z), C.blue, 'metal', 1, 0.6);
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.78; b.add(box(0.003, 0.003, 0.026, Math.cos(a) * r, y + Math.sin(a) * r, z + 0.026, 0, 0, a), 0x0a0a0b, 'metal', 0, 0); }
}
M.rifle = (b, m, o = {}) => {
  const hz1 = o.hz1 || 0.38, bz1 = o.bz1 || 0.53, y = 0.055;
  lower(b, -0.05, 0.12, o.lowCol || C.alu);
  // upper receiver, ejection port, forward assist, charging handle
  b.add(prof([[-0.06, 0.035], [0.15, 0.035], [0.15, 0.072], [-0.06, 0.072]], 0.026, 0, 0.0015), o.upCol || C.alu, 'metal', 1, 0.7);
  b.add(box(0.002, 0.014, 0.04, -0.0135, 0.054, 0.05), 0x0b0b0c, 'metal', 0, 0);
  b.add(box(0.0015, 0.016, 0.042, -0.0143, 0.054, 0.05), C.steel, 'metal', 1, 0.5); // dust cover
  b.add(cyl(0.006, 0.02, -0.016, 0.06, -0.01), C.steel, 'metal', 0, 0.5);
  b.add(box(0.03, 0.008, 0.014, 0, 0.068, -0.066), C.steel, 'metal', 0, 0.7);
  rail(b, -0.055, hz1 - 0.01, 0.072, 0, 0.021, o.upCol || C.alu);
  handguard(b, 0.15, hz1, y - 0.004, 0.024, o.hgCol || C.poly);
  b.add(cyl(0.008, bz1 - hz1, 0, y, (hz1 + bz1) / 2), C.blue, 'metal', 1, 0.6);
  if (o.gasBlock !== false) b.add(box(0.016, 0.018, 0.02, 0, y + 0.004, hz1 + 0.03), C.blue, 'metal', 1, 0.6);
  flashHider(b, bz1, y);
  if (!m.optic && o.irons !== false) { b.add(box(0.016, 0.022, 0.014, 0, 0.087, hz1 - 0.02), C.poly, 'poly', 1, 0.4); sightPost(b, hz1 - 0.02, 0.09, 0.008); b.add(box(0.018, 0.018, 0.016, 0, 0.085, -0.04), C.poly, 'poly', 1, 0.4); }
  stockAR(b, -0.06, 0.05, o.stockCol);
  b.grp('mag'); const ml = m.mag === 'ext' ? 0.15 : 0.1;
  if (m.mag === 'ext' && o.drum) { b.add(cyl(0.006, 0.04, 0, -0.03, 0.06, 6), C.poly); b.add(cylX(0.06, 0.05, 0, -0.08, 0.06, 20), C.poly, 'poly', 1, 0.5); b.add(cylX(0.02, 0.054, 0, -0.08, 0.06, 10), C.polyG, 'poly', 1, 0.5); }
  else mag(b, 0.06, 0.012, ml, 0.022, 0.032, o.straight ? 0 : 0.16, o.magCol || C.polyG, o.magKind || 'poly');
  b.grp('main');
  b.a.muzzle = [0, y, bz1 + 0.044]; b.a.eject = [-0.015, 0.054, 0.05]; b.a.top = [0.078, -0.04, 0.12]; b.a.under = [y - 0.028, 0.29]; b.a.side = [-0.026, y, hz1 - 0.05]; b.a.supp = 0.017; b.a.magAt = [0, -0.03, 0.06];
};
M.battlerifle = (b, m) => {
  M.rifle(b, m, { hz1: 0.42, bz1: 0.6, lowCol: C.polyT, upCol: C.steel, hgCol: C.polyT, stockCol: C.polyT, straight: true, magCol: C.steel, magKind: 'metal' });
  b.add(lathe([[0.012, 0], [0.016, 0.005], [0.016, 0.06], [0.013, 0.064]], 0, 0.055, 0.6), C.blue, 'metal', 1, 0.6); // big muzzle brake
  for (let i = 0; i < 3; i++) for (const s of [-1, 1]) b.add(box(0.004, 0.008, 0.008, s * 0.0158, 0.055, 0.615 + i * 0.016), 0x0a0a0b, 'metal', 0, 0);
  b.a.muzzle = [0, 0.055, 0.665];
};
M.marksman = (b, m) => {
  M.rifle(b, m, { hz1: 0.46, bz1: 0.68, hgCol: C.polyT, stockCol: C.polyT, straight: true, irons: false });
  b.add(prof([[-0.13, 0.08], [-0.25, 0.082], [-0.25, 0.062], [-0.13, 0.062]], 0.03, 0, 0.004), C.polyT, 'poly', 1, 0.4); // cheek riser
  for (const s of [-1, 1]) b.add(box(0.008, 0.008, 0.2, s * 0.012, 0.022, 0.44, 0.06 * s, 0, 0), C.steel, 'metal', 0, 0.5); // folded bipod legs
  b.a.muzzle = [0, 0.055, 0.724];
};
M.bullpup = (b, m) => {
  // one sculpted body: the magazine sits behind the grip
  b.add(prof([[-0.29, 0.07], [0.2, 0.07], [0.24, 0.058], [0.25, 0.03], [0.1, 0.022], [0.05, 0.006], [0.02, 0.016], [-0.04, 0.022], [-0.22, 0.024], [-0.29, 0.0], [-0.3, -0.035], [-0.27, -0.04]], 0.044, 0, 0.006), C.polyG, 'poly', 1, 0.6);
  b.add(box(0.046, 0.1, 0.012, 0, -0.01, -0.296), C.rub, 'rubber', 0, 0.2);
  grip(b, 0.004, 0.012, 0.08, 0.25, 0.028);
  trigger(b, 0.02, 0.012);
  b.add(prof([[0.03, 0.02], [0.13, 0.02], [0.13, -0.006], [0.03, 0.012]], 0.02), C.poly, 'poly', 1, 0.4); // trigger-guard sweep
  rail(b, -0.15, 0.2, 0.07, 0, 0.021, C.alu);
  b.add(cyl(0.008, 0.2, 0, 0.05, 0.34), C.blue, 'metal', 1, 0.6);
  flashHider(b, 0.44, 0.05);
  b.add(box(0.002, 0.014, 0.04, -0.0225, 0.05, -0.17), 0x0b0b0c, 'metal', 0, 0);
  b.add(cyl(0.006, 0.03, 0.018, 0.058, -0.02), C.steel, 'metal', 0, 0.6); // charging handle
  b.grp('mag'); mag(b, -0.14, 0.022, m.mag === 'ext' ? 0.14 : 0.095, 0.022, 0.032, 0.12, C.poly); b.grp('main');
  b.a.muzzle = [0, 0.05, 0.484]; b.a.eject = [-0.023, 0.05, -0.17]; b.a.top = [0.076, -0.08, 0.1]; b.a.under = [0.022, 0.2]; b.a.side = [-0.024, 0.048, 0.19]; b.a.supp = 0.017; b.a.magAt = [0, -0.02, -0.14];
};
M.smg = (b, m) => {
  b.add(prof(rr(-0.06, 0.012, 0.25, 0.07, 0.008), 0.034, 0, 0.003), C.poly, 'poly', 1, 0.6); // receiver
  b.add(box(0.002, 0.012, 0.036, -0.0172, 0.052, 0.04), 0x0b0b0c, 'poly', 0, 0);
  rail(b, -0.05, 0.22, 0.07, 0, 0.02, C.poly);
  for (let i = 0; i < 4; i++) for (const s of [-1, 1]) b.add(box(0.003, 0.012, 0.018, s * 0.0168, 0.035, 0.14 + i * 0.026), 0x0b0b0c, 'poly', 0, 0);
  grip(b, -0.006, 0.014, 0.08, 0.3, 0.026);
  trigger(b, 0.012, 0.012);
  b.add(cyl(0.0085, 0.05, 0, 0.044, 0.272), C.blue, 'metal', 1, 0.6);
  b.add(cyl(0.006, 0.02, 0.019, 0.06, 0.12), C.steel, 'metal', 0, 0.6); // cocking handle
  // folding wire stock
  for (const s of [-1, 1]) b.add(box(0.005, 0.005, 0.21, s * 0.014, 0.045, -0.16), C.steel, 'metal', 1, 0.6);
  b.add(box(0.034, 0.08, 0.01, 0, 0.012, -0.268), C.poly, 'poly', 1, 0.5);
  if (!m.optic) { b.add(box(0.012, 0.016, 0.012, 0, 0.084, 0.21), C.poly); sightPost(b, 0.21, 0.09, 0.006); b.add(box(0.014, 0.014, 0.012, 0, 0.082, -0.04), C.poly); }
  b.grp('mag'); mag(b, 0.07, 0.014, m.mag === 'ext' ? 0.16 : 0.11, 0.02, 0.03, 0.05, C.polyG); b.grp('main');
  b.a.muzzle = [0, 0.044, 0.297]; b.a.eject = [-0.018, 0.052, 0.04]; b.a.top = [0.076, -0.03, 0.08]; b.a.under = [0.012, 0.2]; b.a.side = [-0.018, 0.045, 0.2]; b.a.supp = 0.016; b.a.magAt = [0, -0.04, 0.07];
};
M.smg2 = (b, m) => {
  // angular PDW with a translucent top-loading magazine
  b.add(prof([[-0.2, 0.06], [0.22, 0.06], [0.25, 0.044], [0.25, 0.022], [0.12, 0.016], [0.07, 0.0], [0.04, 0.012], [-0.03, 0.012], [-0.07, -0.02], [-0.1, -0.06], [-0.18, -0.06], [-0.21, -0.02]], 0.046, 0, 0.007, [[[-0.108, -0.006], [-0.108, -0.04], [-0.165, -0.04], [-0.165, -0.006]]]), C.polyT, 'poly', 1, 0.6);
  grip(b, -0.006, 0.012, 0.075, 0.2, 0.028, C.poly);
  trigger(b, 0.012, 0.012);
  b.add(cyl(0.008, 0.06, 0, 0.04, 0.275), C.blue, 'metal', 1, 0.6);
  b.grp('mag'); const ml = m.mag === 'ext' ? 0.34 : 0.27;
  b.add(prof(rr(-0.14, 0.06, -0.14 + ml, 0.082, 0.006), 0.038, 0, 0.002), 0x2a3442, 'glass', 0, 0); b.add(box(0.03, 0.012, ml - 0.03, 0, 0.068, -0.14 + ml / 2), C.brass, 'brass', 0, 0.2);
  b.grp('main');
  rail(b, -0.04, 0.16, 0.082, 0, 0.018, C.poly);
  b.a.muzzle = [0, 0.04, 0.305]; b.a.eject = [0, -0.06, -0.14]; b.a.top = [0.088, -0.02, 0.1]; b.a.under = [0.016, 0.19]; b.a.side = [-0.024, 0.04, 0.2]; b.a.supp = 0.016; b.a.magAt = [0, 0.07, -0.05]; b.a.ejectDown = true;
};
M.shotgun = (b, m) => {
  b.add(prof(rr(-0.06, 0.016, 0.13, 0.068, 0.005), 0.032, 0, 0.002), C.steel, 'metal', 1, 0.7); // receiver
  b.add(box(0.002, 0.016, 0.05, -0.0162, 0.048, 0.06), 0x0b0b0c, 'metal', 0, 0);
  b.add(cyl(0.0115, 0.48, 0, 0.055, 0.37), C.blue, 'metal', 1, 0.65); b.add(cyl(0.0095, 0.004, 0, 0.055, 0.61), 0x0a0a0b, 'metal', 0, 0);
  const tl = m.mag === 'ext' ? 0.46 : 0.38; b.add(cyl(0.0105, tl, 0, 0.03, 0.13 + tl / 2), C.blue, 'metal', 1, 0.65); b.add(cyl(0.012, 0.012, 0, 0.03, 0.13 + tl), C.steel, 'metal', 1, 0.6);
  b.add(box(0.006, 0.004, 0.44, 0, 0.069, 0.36), C.steel, 'metal', 1, 0.4); sightPost(b, 0.585, 0.067, 0.006);
  b.add(prof([[-0.055, 0.064], [-0.1, 0.05], [-0.33, 0.05], [-0.335, -0.03], [-0.3, -0.032], [-0.1, 0.002], [-0.06, -0.05], [-0.03, -0.054], [-0.02, 0.018]], 0.036, 0, 0.004), C.walnut, 'wood', 0, 0.5); // stock with grip
  b.add(box(0.038, 0.088, 0.012, 0, 0.01, -0.336), C.rub, 'rubber', 0, 0.2);
  trigger(b, 0.008, 0.016);
  b.grp('pump');
  b.add(lathe([[0.0185, 0], [0.021, 0.006], [0.021, 0.13], [0.0185, 0.136]], 0, 0.028, 0.2, 14), C.walnut, 'wood', 0, 0.5);
  for (let i = 0; i < 8; i++) b.add(tor(0.021, 0.0016, Math.PI * 2, 0, 0.028, 0.216 + i * 0.014, 0, 0, 0), 0x3a2414, 'wood', 0, 0.2);
  b.grp('main');
  b.a.muzzle = [0, 0.055, 0.612]; b.a.eject = [-0.017, 0.05, 0.06]; b.a.top = [0.07, -0.04, 0.1]; b.a.under = [0.007, 0.17]; b.a.side = [-0.016, 0.03, 0.44]; b.a.supp = 0;
};
M.autoshotgun = (b, m) => {
  b.add(prof(rr(-0.13, 0.014, 0.33, 0.08, 0.008), 0.044, 0, 0.004), C.olive, 'poly', 1, 0.6);
  for (let i = 0; i < 5; i++) for (const s of [-1, 1]) b.add(box(0.003, 0.02, 0.03, s * 0.0222, 0.06, 0.16 + i * 0.034), 0x0b0b0c, 'poly', 0, 0);
  b.add(cyl(0.0125, 0.08, 0, 0.05, 0.37), C.blue, 'metal', 1, 0.6);
  b.add(lathe([[0.015, 0], [0.018, 0.006], [0.018, 0.05], [0.015, 0.054]], 0, 0.05, 0.4), C.blue, 'metal', 1, 0.6);
  b.add(prof([[-0.13, 0.07], [-0.34, 0.07], [-0.345, -0.02], [-0.3, -0.025], [-0.13, 0.03]], 0.04, 0, 0.004), C.olive, 'poly', 1, 0.5);
  b.add(box(0.042, 0.096, 0.012, 0, 0.025, -0.346), C.rub, 'rubber', 0, 0.2);
  rail(b, -0.1, 0.3, 0.08, 0, 0.021, C.poly);
  grip(b, -0.006, 0.014, 0.08, 0.3, 0.028);
  trigger(b, 0.012, 0.014);
  b.grp('mag');
  if (m.mag === 'ext') { b.add(cylX(0.075, 0.06, 0, -0.07, 0.09, 22), C.poly, 'poly', 1, 0.5); b.add(cylX(0.03, 0.064, 0, -0.07, 0.09, 12), C.polyG); }
  else mag(b, 0.09, 0.014, 0.1, 0.03, 0.05, 0, C.poly);
  b.grp('main');
  b.a.muzzle = [0, 0.05, 0.455]; b.a.eject = [-0.023, 0.06, 0.05]; b.a.top = [0.086, -0.08, 0.1]; b.a.under = [0.014, 0.27]; b.a.side = [-0.023, 0.05, 0.28]; b.a.supp = 0; b.a.magAt = [0, -0.05, 0.09];
};
M.sniper = (b, m) => {
  // thumbhole stock and forend in one long profile
  b.add(prof([[0.46, 0.05], [0.46, 0.022], [0.1, 0.018], [0.04, 0.002], [0.0, 0.012], [-0.02, -0.06], [-0.05, -0.064], [-0.04, 0.0], [-0.09, -0.01], [-0.36, -0.04], [-0.37, 0.07], [-0.12, 0.066], [-0.07, 0.05]], 0.042, 0, 0.005, [[[-0.034, 0.014], [-0.062, 0.008], [-0.075, 0.032], [-0.046, 0.036]]]), C.polyT, 'poly', 1, 0.6);
  b.add(box(0.044, 0.11, 0.014, 0, 0.015, -0.373), C.rub, 'rubber', 0, 0.2);
  b.add(prof([[-0.25, 0.088], [-0.13, 0.088], [-0.12, 0.068], [-0.26, 0.068]], 0.034, 0, 0.004), C.polyT, 'poly', 1, 0.4); // cheek piece
  b.add(cyl(0.017, 0.24, 0, 0.056, 0.03), C.steel, 'metal', 1, 0.6); // receiver
  b.add(box(0.002, 0.012, 0.05, -0.0172, 0.058, 0.06), 0x0b0b0c, 'metal', 0, 0);
  // fluted heavy barrel and brake
  b.add(cyl(0.0125, 0.68, 0, 0.056, 0.48), C.blue, 'metal', 1, 0.55);
  for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; b.add(box(0.003, 0.003, 0.4, Math.cos(a) * 0.0122, 0.056 + Math.sin(a) * 0.0122, 0.5, 0, 0, a), 0x15171a, 'metal', 0, 0); }
  b.add(lathe([[0.014, 0], [0.018, 0.006], [0.018, 0.07], [0.014, 0.075]], 0, 0.056, 0.82), C.steel, 'metal', 1, 0.6);
  for (let i = 0; i < 4; i++) for (const s of [-1, 1]) b.add(box(0.004, 0.01, 0.009, s * 0.0178, 0.056, 0.835 + i * 0.015), 0x0a0a0b, 'metal', 0, 0);
  for (const s of [-1, 1]) b.add(box(0.008, 0.008, 0.22, s * 0.014, 0.018, 0.36), C.steel, 'metal', 0, 0.5); // bipod, folded
  trigger(b, 0.008, 0.018);
  b.grp('mag'); mag(b, 0.06, 0.02, m.mag === 'ext' ? 0.075 : 0.045, 0.024, 0.05, 0, C.steel, 'metal'); b.grp('main');
  b.grp('bolt'); b.add(cyl(0.006, 0.05, -0.022, 0.058, -0.04), C.bright, 'metal', 0, 0.5); b.add(sph(0.009, -0.045, 0.05, -0.05), C.poly, 'poly', 0, 0.3); b.grp('main');
  b.a.muzzle = [0, 0.056, 0.896]; b.a.eject = [-0.018, 0.058, 0.06]; b.a.top = [0.073, -0.07, 0.12]; b.a.under = null; b.a.side = [-0.022, 0.03, 0.4]; b.a.supp = 0.019; b.a.magAt = [0, -0.02, 0.06]; b.a.boltC = [-0.012, 0.058, -0.04];
  b.add(box(0.026, 0.006, 0.22, 0, 0.076, 0.03), C.steel, 'metal', 1, 0.6); // scope base
};
M.lmg = (b, m) => {
  b.add(prof(rr(-0.08, 0.012, 0.2, 0.09, 0.006), 0.05, 0, 0.003), C.steel, 'metal', 1, 0.7); // receiver
  b.add(prof([[-0.06, 0.09], [0.16, 0.09], [0.16, 0.1], [-0.04, 0.104]], 0.052, 0, 0.002), C.steel, 'metal', 1, 0.7); // feed cover
  b.add(cyl(0.018, 0.35, 0, 0.055, 0.37), C.blue, 'metal', 1, 0.6); // heavy barrel
  b.add(cyl(0.027, 0.26, 0, 0.055, 0.33, 10), C.steel, 'metal', 1, 0.6); // heat shield
  for (let i = 0; i < 7; i++) for (const s of [-1, 1]) b.add(cylX(0.006, 0.004, s * 0.0262, 0.06, 0.22 + i * 0.034, 8), 0x0b0b0c, 'metal', 0, 0);
  flashHider(b, 0.545, 0.055, 0.014);
  b.add(tor(0.05, 0.006, Math.PI, 0, 0.11, 0.3, 0, Math.PI / 2, 0), C.poly, 'poly', 1, 0.4); // carry handle
  b.add(prof([[-0.08, 0.08], [-0.36, 0.06], [-0.37, -0.04], [-0.33, -0.05], [-0.08, 0.02]], 0.044, 0, 0.004), C.poly, 'poly', 1, 0.5);
  b.add(box(0.046, 0.1, 0.012, 0, 0.012, -0.372), C.rub, 'rubber', 0, 0.2);
  grip(b, -0.008, 0.012, 0.085, 0.3, 0.028);
  trigger(b, 0.012, 0.012);
  for (const s of [-1, 1]) b.add(box(0.009, 0.009, 0.26, s * 0.016, 0.03, 0.44), C.steel, 'metal', 0, 0.5); // bipod
  b.grp('mag');
  const big = m.mag === 'ext';
  b.add(prof(rr(0.0, -0.11 - (big ? 0.04 : 0), 0.13, 0.012, 0.008), 0.07, 0.04, 0.003), C.olive, 'poly', 1, 0.6); // ammo box
  b.add(box(0.005, 0.03, 0.08, 0.077, -0.04, 0.065), C.steel, 'metal', 0, 0.5);
  for (let i = 0; i < 6; i++) b.add(cyl(0.004, 0.014, 0.012 - i * 0.004, 0.02 + i * 0.012, 0.02 + i * 0.002), C.brass, 'brass', 0, 0.1); // belt into the gun
  b.grp('main');
  b.a.muzzle = [0, 0.055, 0.59]; b.a.eject = [-0.026, 0.05, 0.03]; b.a.top = [0.104, -0.05, 0.1]; b.a.under = [0.03, 0.27]; b.a.side = [-0.03, 0.06, 0.24]; b.a.supp = 0; b.a.magAt = [0.04, -0.05, 0.065]; b.a.ejectDown = true;
};
M.gl = (b) => {
  b.add(prof(rr(-0.05, 0.02, 0.06, 0.07, 0.005), 0.04, 0, 0.003), C.olive, 'poly', 1, 0.6);
  b.add(cyl(0.032, 0.26, 0, 0.065, 0.3, 16), C.olive, 'metal', 1, 0.5); b.add(cyl(0.024, 0.006, 0, 0.065, 0.432), 0x0a0a0b, 'metal', 0, 0);
  for (let i = 0; i < 5; i++) b.add(tor(0.033, 0.003, Math.PI * 2, 0, 0.065, 0.2 + i * 0.05, 0, 0, 0), C.steel, 'metal', 0, 0.5);
  b.add(box(0.012, 0.03, 0.03, 0, 0.11, 0.36), C.steel, 'metal', 0, 0.5); // ladder sight
  for (const s of [-1, 1]) b.add(box(0.005, 0.008, 0.2, s * 0.03, 0.065, 0.08), C.steel, 'metal', 0, 0.6); // frame rails
  b.add(cyl(0.012, 0.16, 0, 0.055, -0.13), C.steel, 'metal', 1, 0.6);
  b.add(prof([[-0.18, 0.08], [-0.33, 0.08], [-0.335, -0.03], [-0.3, -0.035], [-0.2, 0.03]], 0.04, 0, 0.004), C.poly, 'poly', 1, 0.5);
  grip(b, -0.006, 0.02, 0.08, 0.3, 0.028);
  trigger(b, 0.012, 0.02);
  b.add(prof([[0.23, 0.033], [0.25, 0.033], [0.248, -0.04], [0.232, -0.04]], 0.024, 0, 0.003), C.poly, 'poly', 1, 0.4); // front grip
  b.grp('cyl');
  b.add(cyl(0.07, 0.13, 0, 0.065, 0.12, 20), C.olive, 'metal', 1, 0.6);
  for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; b.add(cyl(0.022, 0.004, Math.cos(a) * 0.044, 0.065 + Math.sin(a) * 0.044, 0.186), 0x14161a, 'metal', 0, 0); b.add(box(0.012, 0.012, 0.1, Math.cos(a + 0.52) * 0.07, 0.065 + Math.sin(a + 0.52) * 0.07, 0.12, 0, 0, a + 0.52), 0x2a2e22, 'metal', 0, 0); }
  b.grp('main');
  b.a.muzzle = [0, 0.065, 0.435]; b.a.top = [0.1, -0.02, 0.06]; b.a.cylC = [0, 0.065, 0.12]; b.a.supp = 0;
};
M.rpg = (b) => {
  b.add(cyl(0.045, 1.0, 0, 0.09, 0.02, 18), C.olive, 'metal', 1, 0.6);
  b.add(lathe([[0.045, 0], [0.06, 0.05], [0.06, 0.07]], 0, 0.09, -0.54), C.olive, 'metal', 1, 0.6); // exhaust bell
  b.add(cyl(0.04, 0.004, 0, 0.09, -0.47), 0x0a0a0b, 'metal', 0, 0);
  for (const z of [-0.2, 0.25]) b.add(cyl(0.048, 0.04, 0, 0.09, z), C.steel, 'metal', 1, 0.6); // bands
  b.add(box(0.046, 0.05, 0.16, 0, 0.12, -0.25), C.rub, 'rubber', 0, 0.3); // shoulder pad
  b.add(prof(rr(-0.03, 0.03, 0.08, 0.05, 0.004), 0.03), C.poly, 'poly', 1, 0.5);
  grip(b, 0, 0.032, 0.08, 0.25, 0.028);
  trigger(b, 0.016, 0.03);
  b.add(prof([[0.23, 0.05], [0.25, 0.05], [0.248, -0.03], [0.232, -0.03]], 0.024, 0, 0.003), C.poly, 'poly', 1, 0.4);
  b.add(box(0.03, 0.04, 0.09, 0.06, 0.13, 0.05), C.poly, 'poly', 1, 0.4); b.add(cyl(0.012, 0.1, 0.06, 0.14, 0.05), C.poly, 'poly', 1, 0.4); b.add(cyl(0.01, 0.002, 0.06, 0.14, 0.101), C.lens, 'glass', 0, 0); // side optic
  b.grp('warhead');
  b.add(lathe([[0.02, 0], [0.042, 0.02], [0.062, 0.1], [0.062, 0.15], [0.04, 0.22], [0.012, 0.27], [0.002, 0.28]], 0, 0.09, 0.52, 16), C.olive, 'paint', 1, 0.4);
  b.add(cyl(0.006, 0.02, 0, 0.09, 0.8), C.steel, 'metal', 0, 0.3);
  b.grp('main');
  b.a.muzzle = [0, 0.09, 0.82]; b.a.supp = 0;
};
M.stungun = (b) => {
  b.add(prof([[-0.05, 0.035], [0.1, 0.035], [0.11, 0.07], [-0.046, 0.072], [-0.056, 0.06]], 0.03, 0, 0.004), C.yellow, 'poly', 1, 0.5);
  b.add(prof([[0.1, 0.03], [0.14, 0.032], [0.14, 0.074], [0.1, 0.072]], 0.034, 0, 0.003), C.poly, 'poly', 0, 0.4); // cartridge
  for (const yy of [0.042, 0.062]) b.add(cyl(0.004, 0.002, 0, yy, 0.141), C.bright, 'metal', 0, 0);
  grip(b, -0.01, 0.034, 0.085, 0.3, 0.028, C.poly);
  trigger(b, 0.008, 0.034);
  b.add(box(0.02, 0.003, 0.03, 0, 0.073, 0.01), 0x40ff60, 'glow', 0, 0);
  b.a.muzzle = [0, 0.052, 0.142]; b.a.top = null; b.a.under = [0.03, 0.08]; b.a.supp = 0;
};
// melee
M.bat = (b) => { b.add(lathe([[0.019, -0.075], [0.022, -0.07], [0.014, -0.064], [0.0135, 0.22], [0.022, 0.4], [0.033, 0.62], [0.035, 0.74], [0.028, 0.762], [0.001, 0.765]], 0, 0, 0, 16), C.oak, 'wood', 1, 0.6); for (let i = 0; i < 9; i++) b.add(tor(0.0145, 0.0018, Math.PI * 2, 0, 0, -0.05 + i * 0.016), C.rub, 'rubber', 0, 0.2); b.a.tip = [0, 0, 0.74]; };
M.golf = (b) => { b.add(cyl(0.0055, 0.9, 0, 0, 0.4, 8, 0.0045), C.bright, 'metal', 1, 0.3); b.add(cyl(0.0105, 0.26, 0, 0, 0.04, 10, 0.008), C.rub, 'rubber', 0, 0.3); b.add(box(0.012, 0.05, 0.08, 0, -0.015, 0.86, 0.3, 0, 0), C.bright, 'metal', 1, 0.6); b.a.tip = [0, -0.02, 0.86]; };
M.crowbar = (b) => { b.add(cyl(0.0115, 0.6, 0, 0, 0.26, 6), 0x9a1a16, 'metal', 1, 0.8); b.add(tor(0.035, 0.0105, Math.PI, 0, -0.035, 0.56, 0, Math.PI / 2, Math.PI / 2), 0x9a1a16, 'metal', 1, 0.8); b.add(box(0.026, 0.006, 0.04, 0, 0.01, -0.055, 0.35, 0, 0), C.steel, 'metal', 1, 0.6); b.a.tip = [0, -0.05, 0.56]; };
M.knife = (b) => { b.add(prof(rr(-0.05, -0.011, 0.055, 0.011, 0.008), 0.016, 0, 0.003), C.poly, 'poly', 1, 0.4); b.add(box(0.018, 0.026, 0.006, 0, 0, 0.058), C.steel, 'metal', 1, 0.6); b.add(prof([[0.06, -0.008], [0.16, -0.006], [0.175, 0.004], [0.06, 0.01]], 0.003, 0, 0.0008), C.bright, 'metal', 0, 0.3); b.a.tip = [0, 0, 0.17]; };
M.machete = (b) => { b.add(prof(rr(-0.06, -0.013, 0.065, 0.013, 0.008), 0.022, 0, 0.004), C.walnut, 'wood', 1, 0.5); for (const z of [-0.03, 0.0, 0.03]) b.add(cylX(0.003, 0.024, 0, 0, z, 8), C.brass, 'brass', 0, 0.2); b.add(prof([[0.065, -0.016], [0.4, -0.03], [0.53, -0.012], [0.56, 0.012], [0.5, 0.025], [0.065, 0.014]], 0.003, 0, 0.0008), C.steel, 'metal', 1, 0.8); b.a.tip = [0, 0, 0.53]; };
M.knuckles = (b) => { b.add(prof([[0.02, 0.045], [0.04, 0.045], [0.044, -0.05], [0.024, -0.05], [0.006, 0.0]], 0.024, 0, 0.003), C.brass, 'brass', 1, 0.4); for (let i = 0; i < 4; i++) b.add(sph(0.009, 0, 0.032 - i * 0.024, 0.046, 1.2, 1, 0.8), C.brass, 'brass', 1, 0.4); };
// throwables, as held
M.grenade = (b) => { b.add(lathe([[0.001, -0.045], [0.026, -0.038], [0.032, -0.01], [0.03, 0.025], [0.016, 0.042], [0.012, 0.05]], 0, 0.0, 0.0, 14).rotateX(-Math.PI / 2), C.olive, 'paint', 1, 0.4); b.add(box(0.012, 0.07, 0.008, 0, 0.018, -0.034), C.grey, 'metal', 0, 0.5); b.add(tor(0.011, 0.0015, Math.PI * 2, 0.018, 0.055, 0.0, 0, Math.PI / 2, 0), C.bright, 'metal', 0, 0.3); };
M.sticky = (b) => { b.add(prof(rr(-0.04, -0.025, 0.06, 0.025, 0.006), 0.04, 0, 0.004), 0x8a7a5a, 'poly', 1, 0.4); for (const z of [-0.015, 0.035]) b.add(box(0.044, 0.054, 0.012, 0, 0, z), 0x2a2a2e, 'rubber', 0, 0.2); b.add(box(0.02, 0.012, 0.02, 0, 0.03, 0.01), C.poly); b.add(box(0.006, 0.006, 0.006, 0, 0.038, 0.016), C.red, 'glow', 0, 0); b.add(cylY(0.0015, 0.06, 0.006, 0.065, 0.0), C.poly); };
M.molotov = (b) => { b.add(lathe([[0.001, 0], [0.032, 0.004], [0.034, 0.15], [0.02, 0.2], [0.012, 0.24], [0.013, 0.26]], 0, 0, -0.06, 14), 0x2e5a2a, 'glass', 0, 0); b.add(cyl(0.009, 0.06, 0.0, 0.0, 0.22, 6, 0.016), 0xc8b890, 'rubber', 0, 0); b.a.tip = [0, 0, 0.25]; };
M.smoke = (b) => { b.add(cyl(0.03, 0.12, 0, 0, 0.0, 16), C.grey, 'paint', 1, 0.4); b.add(cyl(0.031, 0.02, 0, 0, 0.03, 16), 0x3a7a3a, 'paint', 0, 0.2); b.add(box(0.012, 0.008, 0.1, 0, 0.034, 0.0), C.grey, 'metal', 0, 0.5); b.add(tor(0.011, 0.0015, Math.PI * 2, 0.018, 0.04, 0.06, Math.PI / 2, 0, 0), C.bright, 'metal', 0, 0.3); };
M.detonator = (b) => { b.add(prof(rr(-0.035, -0.014, 0.05, 0.014, 0.006), 0.03, 0, 0.003), C.poly, 'poly', 1, 0.5); b.add(cylY(0.0022, 0.075, -0.009, 0.05, 0.035, 6), C.poly, 'poly', 0, 0.2); b.add(sph(0.004, -0.009, 0.088, 0.035), C.poly); b.add(cylY(0.007, 0.006, 0, 0.016, 0.0, 12), C.red, 'glow', 0, 0); b.add(box(0.016, 0.004, 0.012, 0, 0.015, -0.022), 0x40ff60, 'glow', 0, 0); };
M.mine = (b) => { b.add(cylY(0.07, 0.03, 0, 0, 0.03, 20), C.olive, 'paint', 1, 0.4); b.add(cylY(0.03, 0.014, 0, 0.022, 0.03, 14), C.poly); b.add(box(0.008, 0.006, 0.008, 0.0, 0.03, 0.03), C.red, 'glow', 0, 0); };

// ---------------------------------------------------------------- attachments, built at a weapon's anchors
function addAttachments(b, id, m) {
  const A = b.a, w = WEAPONS[id];
  // suppressor on the muzzle
  if (m.muzzle === 'supp' && A.muzzle && A.supp) {
    const r = A.supp, L = r > 0.017 ? 0.18 : 0.14, [x, y, z] = A.muzzle;
    b.add(lathe([[r * 0.7, 0], [r, 0.008], [r, L - 0.008], [r * 0.85, L], [r * 0.4, L]], x, y, z, 18), C.poly, 'metal', 1, 0.5);
    for (let i = 0; i < 3; i++) b.add(tor(r + 0.0004, 0.0009, Math.PI * 2, x, y, z + 0.02 + i * 0.012), 0x0d0d0e, 'metal', 0, 0);
    A.muzzle = [x, y, z + L];
  }
  // optic on the top rail (or an integral one)
  const optic = m.optic || w.optic;
  if (optic && A.top) {
    const y = A.top[0], z = A.top[2] > 0.1 ? Math.min(A.top[2], 0.08) : A.top[2] - 0.03;
    if (optic === 'dot') {
      b.add(box(0.022, 0.01, 0.04, 0, y + 0.005, z), C.poly, 'poly', 1, 0.5);
      b.add(prof(rr(z - 0.022, y + 0.008, z + 0.026, y + 0.044, 0.008), 0.026, 0, 0.002, [rr(z - 0.016, y + 0.014, z + 0.02, y + 0.04, 0.006)]), C.poly, 'metal', 1, 0.6);
      b.add(box(0.022, 0.025, 0.002, 0, y + 0.027, z + 0.024), 0x305070, 'glass', 0, 0);
      b.add(box(0.012, 0.012, 0.012, -0.014, y + 0.026, z), C.poly);
      A.sight = [0, y + 0.027, z];
    } else {
      const S = { x2: [0.12, 0.016, 0.019], x4: [0.21, 0.017, 0.024], x8: [0.3, 0.018, 0.03] }[optic] || [0.2, 0.017, 0.024], L = S[0], r = S[1], ro = S[2], h = y + Math.max(0.03, ro + 0.008), z0 = z - L * 0.45;
      b.add(lathe([[r * 1.25, 0], [r * 1.3, 0.008], [r, 0.03], [r, L * 0.62], [ro, L * 0.82], [ro, L], [ro * 0.9, L + 0.003]], 0, h, z0, 20), C.poly, 'metal', 1, 0.55);
      b.add(cyl(ro * 0.86, 0.002, 0, h, z0 + L + 0.002), 0x2a4a6a, 'glass', 0, 0); b.add(cyl(r * 1.1, 0.002, 0, h, z0 + 0.002), 0x22344a, 'glass', 0, 0);
      b.add(cylY(0.008, 0.018, 0, h + r + 0.006, z0 + L * 0.42, 12), C.poly, 'metal', 0, 0.5); b.add(cylX(0.008, 0.018, -(r + 0.006), h, z0 + L * 0.42, 12), C.poly, 'metal', 0, 0.5); // turrets
      for (const zz of [z0 + L * 0.2, z0 + L * 0.62]) { b.add(box(0.024, h - y, 0.016, 0, y + (h - y) / 2, zz), C.steel, 'metal', 1, 0.6); b.add(tor(r + 0.002, 0.003, Math.PI * 2, 0, h, zz), C.steel, 'metal', 1, 0.6); }
      A.sight = [0, h, z0];
    }
  }
  // vertical grip under the handguard
  if (m.under === 'grip' && A.under) { const [y, z] = A.under; b.add(cylY(0.013, 0.075, 0, y - 0.04, z, 10, 0.012), C.poly, 'poly', 1, 0.5); b.add(box(0.016, 0.008, 0.03, 0, y - 0.003, z), C.poly); }
  // flashlight / laser: side rail on long guns, under the dust cover on pistols
  if (m.rail === 'light' || m.rail === 'laser') {
    const P = A.side || (A.under ? [0, A.under[0] - 0.012, A.under[1]] : null);
    if (P) {
      const [x, y, z] = P, sx = A.side ? -0.012 : 0, sy = A.side ? 0 : 0;
      if (m.rail === 'light') {
        b.add(cyl(0.011, 0.07, x + sx, y + sy, z, 14), C.poly, 'metal', 1, 0.5); b.add(cyl(0.014, 0.018, x + sx, y + sy, z + 0.044, 14, 0.015), C.poly, 'metal', 1, 0.5);
        b.add(cyl(0.013, 0.002, x + sx, y + sy, z + 0.054), 0xfff2d8, 'glow', 0, 0);
        A.light = [x + sx, y + sy, z + 0.056];
      } else {
        b.add(box(0.02, 0.018, 0.05, x + sx, y + sy, z), C.poly, 'poly', 1, 0.5); b.add(cyl(0.0035, 0.002, x + sx - 0.004, y + sy, z + 0.026), C.red, 'glow', 0, 0);
        A.laser = [x + sx - 0.004, y + sy, z + 0.027];
      }
    }
  }
}

// ---------------------------------------------------------------- material: per-vertex kind, finish tint, edge wear
const _mats = new Map();
export function weaponMaterial(finish = 'factory') {
  let m = _mats.get(finish); if (m) return m;
  const F = FINISHES[finish] || FINISHES.factory;
  m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.5, envMapIntensity: 1.1 });
  const U = { uTint: { value: new THREE.Color(F.c ?? 0xffffff) }, uTintOn: { value: F.c != null ? 1 : 0 }, uTM: { value: F.m ?? 0.3 }, uTR: { value: F.r ?? 0.5 }, uCamo: { value: F.camo || 0 }, uGlow: { value: 1 } };
  m.userData.U = U;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aW; varying vec3 vW; varying vec3 vOP; varying vec3 vON;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vW = aW; vOP = position; vON = normal;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vW; varying vec3 vOP; varying vec3 vON; uniform vec3 uTint; uniform float uTintOn, uTM, uTR, uCamo, uGlow;
float wpH(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float wpN(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(wpH(i), wpH(i + vec3(1, 0, 0)), f.x), mix(wpH(i + vec3(0, 1, 0)), wpH(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(wpH(i + vec3(0, 0, 1)), wpH(i + vec3(1, 0, 1)), f.x), mix(wpH(i + vec3(0, 1, 1)), wpH(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
float wK, wWear, wTint;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
  wK = floor(vW.x + 0.5); wTint = vW.y * uTintOn;
  { vec3 tc = uTint;
    if (uCamo > 0.5) { float cn = wpN(vOP * 34.0) * 0.65 + wpN(vOP * 90.0) * 0.35; tc *= uCamo > 1.5 ? mix(0.72, 1.04, step(0.52, cn)) : mix(0.5, 1.2, step(0.55, cn)); }
    diffuseColor.rgb = mix(diffuseColor.rgb, tc * (0.75 + 2.5 * dot(diffuseColor.rgb, vec3(0.333))), wTint); }
  { vec3 an = abs(normalize(vON)); float edge = 1.0 - pow(max(an.x, max(an.y, an.z)), 12.0);
    float sc = smoothstep(0.66, 0.96, wpN(vec3(vOP.x * 300.0, vOP.y * 300.0, vOP.z * 26.0))) * smoothstep(0.35, 0.75, wpN(vOP * 45.0));
    wWear = clamp(vW.z * (edge * 0.85 + sc * 0.9), 0.0, 1.0) * step(wK, 2.5) * step(0.05, vW.z);
    vec3 bare = wK > 0.5 && wK < 1.5 ? vec3(0.36, 0.37, 0.39) : wK > 1.5 ? diffuseColor.rgb * 1.7 : diffuseColor.rgb * 2.0 + 0.025;
    diffuseColor.rgb = mix(diffuseColor.rgb, bare, wWear * (wTint > 0.5 && uTM > 0.9 ? 0.12 : 0.55)); }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
  { float kr = wK < 0.5 ? 0.62 : wK < 1.5 ? 0.38 : wK < 2.5 ? 0.55 : wK < 3.5 ? 0.92 : wK < 4.5 ? 0.04 : wK < 5.5 ? 0.3 : wK < 6.5 ? 0.26 : 0.55;
    roughnessFactor = mix(mix(kr, uTR, wTint), 0.24, wWear * step(0.5, wK) * step(wK, 1.5)); }`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
  { float km = wK < 0.5 ? 0.0 : wK < 1.5 ? 0.82 : wK < 3.5 ? 0.0 : wK < 4.5 ? 0.5 : wK < 5.5 ? 0.0 : wK < 6.5 ? 1.0 : 0.2;
    metalnessFactor = mix(km, uTM, wTint); }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  if (wK > 4.5 && wK < 5.5) totalEmissiveRadiance += diffuseColor.rgb * 5.0 * uGlow;`);
  };
  m.customProgramCacheKey = () => 'weapon-v1';
  _mats.set(finish, m); return m;
}

// ---------------------------------------------------------------- model cache
const _geo = new Map();
export function weaponModel(id, mods = {}) {
  const w = WEAPONS[id]; if (!w || !w.model || !M[w.model]) return null;
  const m = mods || {}, key = id + '|' + (m.muzzle || '') + (m.mag || '') + (m.optic || '') + (m.under || '') + (m.rail || '');
  let o = _geo.get(key); if (o) return o;
  const b = new B(); M[w.model](b, m); addAttachments(b, id, m);
  o = b.build(); o.id = id; o.key = key;
  // one merged geometry for NPCs and icons
  const all = []; for (const k in o) if (o[k] && o[k].isBufferGeometry) all.push(o[k]); o.merged = all.length > 1 ? mergeGeometries(all) : all[0];
  _geo.set(key, o); return o;
}

// ---------------------------------------------------------------- muzzle flash: crossed flame cards and a star
let _flashGeo = null, _flashMat = null;
function flashAssets() {
  if (_flashGeo) return;
  const c = document.createElement('canvas'); c.width = 128; c.height = 64; const x = c.getContext('2d');
  // left half: a flame side-on (petals from the base); right half: a star seen from the front
  x.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 5; i++) { const g = x.createRadialGradient(6, 32, 0, 6, 32, 60 - i * 8); g.addColorStop(0, 'rgba(255,255,230,0.9)'); g.addColorStop(0.3, 'rgba(255,190,90,0.5)'); g.addColorStop(1, 'rgba(255,90,20,0)'); x.fillStyle = g; x.save(); x.translate(6, 32); x.scale(1, 0.28 + i * 0.05); x.beginPath(); x.arc(0, 0, 60 - i * 8, -1.2, 1.2); x.lineTo(0, 0); x.fill(); x.restore(); }
  for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; x.save(); x.translate(96, 32); x.rotate(a); const g = x.createLinearGradient(0, 0, 30, 0); g.addColorStop(0, 'rgba(255,240,200,1)'); g.addColorStop(1, 'rgba(255,120,30,0)'); x.fillStyle = g; x.beginPath(); x.moveTo(0, -4); x.lineTo(30, 0); x.lineTo(0, 4); x.fill(); x.restore(); }
  { const g = x.createRadialGradient(96, 32, 0, 96, 32, 14); g.addColorStop(0, 'rgba(255,255,240,1)'); g.addColorStop(1, 'rgba(255,160,60,0)'); x.fillStyle = g; x.fillRect(80, 16, 32, 32); }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const pos = [], uv = [], idx = [];
  const quad = (pts, uvs) => { const o = pos.length / 3; for (const p of pts) pos.push(...p); for (const u of uvs) uv.push(...u); idx.push(o, o + 1, o + 2, o, o + 2, o + 3); };
  // side cards (length 1 along +z, height 0.5), u 0..0.5 of the atlas
  quad([[0, -0.25, 0], [0, -0.25, 1], [0, 0.25, 1], [0, 0.25, 0]], [[0, 0], [0.5, 0], [0.5, 1], [0, 1]]);
  quad([[-0.25, 0, 0], [-0.25, 0, 1], [0.25, 0, 1], [0.25, 0, 0]], [[0, 0], [0.5, 0], [0.5, 1], [0, 1]]);
  quad([[-0.3, -0.3, 0.02], [0.3, -0.3, 0.02], [0.3, 0.3, 0.02], [-0.3, 0.3, 0.02]], [[0.5, 0], [1, 0], [1, 1], [0.5, 1]]);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  _flashGeo = g; _flashMat = new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(1, 0.75, 0.45).multiplyScalar(5), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
}

// ---------------------------------------------------------------- casings, dropped magazines
class Brass {
  constructor(scene) {
    const N = this.N = 72; this.list = []; this.i = 0;
    const gb = new THREE.CylinderGeometry(1, 1, 1, 7); gb.rotateX(Math.PI / 2);
    this.brass = new THREE.InstancedMesh(gb, new THREE.MeshStandardMaterial({ color: 0xc09a48, metalness: 1, roughness: 0.28 }), N);
    this.shell = new THREE.InstancedMesh(gb, new THREE.MeshStandardMaterial({ color: 0xa8201a, metalness: 0.1, roughness: 0.45 }), 24);
    for (const im of [this.brass, this.shell]) { im.count = 0; im.frustumCulled = false; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.castShadow = false; scene.add(im); }
    for (let i = 0; i < N + 24; i++) this.list.push({ t: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, q: new THREE.Quaternion(), ax: new THREE.Vector3(1, 0, 0), w: 0, r: 0.004, l: 0.02, shell: false, rest: false, b: 0 });
    this.mags = []; this.magI = 0;
  }
  // kind: p (pistol) r (rifle) s (shotgun)
  eject(kind, x, y, z, rx, ry, rz, fx, fz, vx = 0, vz = 0) {
    const pool = this.list, sh = kind === 's'; let o = null;
    for (let k = 0; k < pool.length; k++) { const c = pool[(this.i + k) % pool.length]; if (c.t <= 0 || (k > 40 && c.rest)) { o = c; this.i = (this.i + k + 1) % pool.length; break; } }
    if (!o) { o = pool[this.i]; this.i = (this.i + 1) % pool.length; }
    o.shell = sh; o.r = sh ? 0.0105 : kind === 'r' ? 0.0048 : 0.0045; o.l = sh ? 0.062 : kind === 'r' ? 0.045 : 0.019;
    const sp = rand(2.2, 3.4);
    o.x = x; o.y = y; o.z = z; o.vx = rx * sp + fx * rand(-0.4, 0.3) + vx; o.vy = ry * sp + rand(1.4, 2.4); o.vz = rz * sp + fz * rand(-0.4, 0.3) + vz;
    o.q.setFromAxisAngle(_v.set(-fz, 0, fx), Math.PI / 2); o.ax.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize(); o.w = rand(18, 34); o.t = 7; o.rest = false; o.b = 0;
  }
  update(dt) {
    let nb = 0, ns = 0;
    for (const o of this.list) {
      if (o.t <= 0) continue; o.t -= dt;
      if (!o.rest) {
        o.vy -= 9.8 * dt; o.x += o.vx * dt; o.y += o.vy * dt; o.z += o.vz * dt;
        if (o.w > 0.1) { _q.setFromAxisAngle(o.ax, o.w * dt); o.q.premultiply(_q); }
        const gh = Math.max(groundHeight(o.x, o.z), WATER_Y - 5) + o.r;
        if (o.y < gh) { o.y = gh; if (o.vy < -0.6) { o.vy = -o.vy * 0.32; o.vx *= 0.55; o.vz *= 0.55; o.w *= 0.6; o.ax.set(rand(-1, 1), rand(-0.2, 0.2), rand(-1, 1)).normalize(); if (o.b++ === 0 && G.audio && G.player && Math.abs(o.x - G.player.x) + Math.abs(o.z - G.player.z) < 10) G.audio.playAt('clink', o.x, o.y, o.z, o.shell ? 0.12 : 0.18, o.shell ? 0.55 : 1.3); } else { o.vy = 0; o.vx *= 0.8; o.vz *= 0.8; o.w *= 0.8; if (Math.abs(o.vx) + Math.abs(o.vz) < 0.05) { o.rest = true; _v.set(0, 0, 1).applyQuaternion(o.q); _v.y = 0; if (_v.lengthSq() < 1e-4) _v.set(1, 0, 0); _v.normalize(); o.q.setFromUnitVectors(_v2.set(0, 0, 1), _v); } } }
      }
      const im = o.shell ? this.shell : this.brass, n = o.shell ? ns++ : nb++; if (n >= (o.shell ? 24 : this.N)) continue;
      const k = clamp(o.t / 1.5, 0, 1); _s.set(o.r * k, o.r * k, o.l * k); _m4.compose(_v.set(o.x, o.y, o.z), o.q, _s); im.setMatrixAt(n, _m4);
    }
    this.brass.count = nb; this.shell.count = ns; if (nb) this.brass.instanceMatrix.needsUpdate = true; if (ns) this.shell.instanceMatrix.needsUpdate = true;
    for (const d of this.mags) {
      if (d.t <= 0) continue; d.t -= dt; const m = d.mesh;
      if (!d.rest) { d.vy -= 9.8 * dt; m.position.x += d.vx * dt; m.position.y += d.vy * dt; m.position.z += d.vz * dt; m.rotateOnAxis(_v.set(1, 0, 0), d.w * dt); const gh = groundHeight(m.position.x, m.position.z) + 0.015; if (m.position.y < gh) { m.position.y = gh; if (d.vy < -1) { d.vy = -d.vy * 0.25; d.vx *= 0.5; d.vz *= 0.5; d.w *= 0.4; if (G.audio) G.audio.playAt('clink', m.position.x, gh, m.position.z, 0.25, 0.5); } else { d.rest = true; } } }
      if (d.t <= 0) m.visible = false;
    }
  }
  dropMag(geo, mat, matrix, vx, vz) {
    let d = this.mags.find((q) => q.t <= 0);
    if (!d) { if (this.mags.length < 6) { const mesh = new THREE.Mesh(geo, mat); mesh.castShadow = false; G.scene.add(mesh); d = { mesh, t: 0 }; this.mags.push(d); } else d = this.mags[this.magI++ % this.mags.length]; }
    d.mesh.geometry = geo; d.mesh.material = mat; d.mesh.visible = true; matrix.decompose(d.mesh.position, d.mesh.quaternion, d.mesh.scale);
    d.vx = vx; d.vy = -0.5; d.vz = vz; d.w = rand(-4, 4); d.t = 14; d.rest = false;
  }
}

// ---------------------------------------------------------------- a held weapon (player gets moving parts, light and laser)
const _M = new THREE.Matrix4(), _M2 = new THREE.Matrix4(), _o = new THREE.Vector3(), ZERO3 = [0, 0, 0.05];
export class HeldWeapon {
  constructor(scene, player = false) {
    this.root = new THREE.Group(); this.root.matrixAutoUpdate = false; this.root.visible = false; scene.add(this.root);
    this.player = player; this.key = ''; this.parts = {}; this.model = null; this.finish = 'factory';
    this.muzzle = new THREE.Vector3(); this.muzzleDir = new THREE.Vector3(0, 0, 1); this.valid = false; this.frame = -1;
    this.kick = 0; this.slideT = 0; this.pumpT = 0; this.boltT = 0; this.cylA = 0; this.cylT = 0; this.reloadK = 0; this.magOut = false;
    if (player) {
      flashAssets();
      this.flash = new THREE.Mesh(_flashGeo, _flashMat); this.flash.matrixAutoUpdate = false; this.flash.visible = false; this.flash.renderOrder = 13; this.flash.frustumCulled = false; scene.add(this.flash); this.flashT = 0; this.flashS = 1;
      // flashlight: a real spot (intensity driven, never hidden) and a faint visible cone
      this.spot = new THREE.SpotLight(0xfff1dc, 0, 38, 0.32, 0.45, 1.3); scene.add(this.spot); scene.add(this.spot.target);
      const cg = new THREE.ConeGeometry(1, 1, 20, 1, true); cg.translate(0, -0.5, 0); cg.rotateX(-Math.PI / 2);
      this.cone = new THREE.Mesh(cg, new THREE.ShaderMaterial({ uniforms: { uA: { value: 0 } }, vertexShader: 'varying float vZ; varying vec3 vN; varying vec3 vV; void main(){ vZ = position.z; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }', fragmentShader: 'uniform float uA; varying float vZ; varying vec3 vN; varying vec3 vV; void main(){ float f = pow(abs(dot(vN, vV)), 1.6); gl_FragColor = vec4(vec3(1.0, 0.95, 0.85) * uA * f * (1.0 - vZ) * (1.0 - vZ), 1.0);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
      this.cone.matrixAutoUpdate = false; this.cone.visible = false; this.cone.frustumCulled = false; this.cone.renderOrder = 11; scene.add(this.cone);
      // laser: a thin bright ribbon and a dot where it lands
      this.beam = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0, 0.5), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 0.25, 0.2), transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      this.beam.matrixAutoUpdate = false; this.beam.visible = false; this.beam.frustumCulled = false; this.beam.renderOrder = 12; scene.add(this.beam);
      const dc = document.createElement('canvas'); dc.width = dc.height = 32; const dx = dc.getContext('2d'), gr = dx.createRadialGradient(16, 16, 0, 16, 16, 16); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,80,60,0.9)'); gr.addColorStop(1, 'rgba(255,0,0,0)'); dx.fillStyle = gr; dx.fillRect(0, 0, 32, 32);
      this.dot = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(dc), color: new THREE.Color(5, 0.6, 0.4), blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true, fog: false })); this.dot.visible = false; this.dot.renderOrder = 12; scene.add(this.dot);
    }
  }
  set(id, mods, finish) {
    const w = WEAPONS[id], model = w && w.model ? weaponModel(id, mods) : null, key = model ? model.key + '|' + finish : '';
    if (key === this.key) return; this.key = key; this.model = model; this.id = id; this.finish = finish || 'factory';
    for (const k in this.parts) { this.root.remove(this.parts[k]); } this.parts = {};
    if (!model) return;
    const mat = weaponMaterial(this.finish);
    if (this.player) { for (const k in model) { const g = model[k]; if (!g || !g.isBufferGeometry || k === 'merged') continue; const mesh = new THREE.Mesh(g, mat); mesh.castShadow = true; mesh.matrixAutoUpdate = false; mesh.frustumCulled = false; this.root.add(mesh); this.parts[k] = mesh; } }
    else { const mesh = new THREE.Mesh(model.merged, mat); mesh.castShadow = false; mesh.matrixAutoUpdate = false; mesh.frustumCulled = false; this.root.add(mesh); this.parts.main = mesh; }
  }
  hide() { this.root.visible = false; this.valid = false; if (this.player) { this.flash.visible = false; this.spot.intensity = 0; this.cone.visible = false; this.beam.visible = false; this.dot.visible = false; } }
  fired(w) {
    this.kick = 1; this.slideT = 0.07; if (w.pump) this.pumpT = 0.55; if (w.bolt) this.boltT = 1.0; if (this.model && this.model.anchors.cylC) this.cylT = 0.12;
    if (this.player) { this.flashT = w.supp ? 0 : 0.045; this.flashS = w.supp ? 0 : w.pellets ? 1.5 : w.cls === 'pistol' ? 0.62 : w.cls === 'heavy' ? 1.3 : w.cls === 'smg' ? 0.8 : 1; this.flashRoll = Math.random() * Math.PI * 2; }
  }
  // place at the hand socket (call after the character batch has drawn this frame)
  update(dt, ch, state) {
    if (!this.model || !ch || ch.handSocketFrame !== G.frame || !ch.visible || state.hidden) { this.hide(); return; }
    const A = this.model.anchors, sock = ch.handSocket();
    // weapon motion on top of the socket: recoil kick, reload dip and roll, pump and slide
    this.kick = Math.max(0, this.kick - dt * 9); this.slideT = Math.max(0, this.slideT - dt); this.pumpT = Math.max(0, this.pumpT - dt); this.boltT = Math.max(0, this.boltT - dt);
    const rk = state.reloadK || 0; this.reloadK = rk;
    const k = this.kick * this.kick, recZ = -k * (state.heavyKick ? 0.045 : 0.025), recP = -k * (state.heavyKick ? 0.14 : 0.08);
    _e.set(recP - Math.sin(rk * Math.PI) * 0.45, Math.sin(rk * Math.PI) * 0.12, Math.sin(rk * Math.PI) * 0.6); _q.setFromEuler(_e);
    _M.compose(_v.set(0, -Math.sin(rk * Math.PI) * 0.03, recZ), _q, _s.set(1, 1, 1));
    _M2.multiplyMatrices(sock, _M); this.root.matrix.copy(_M2); this.root.matrixWorldNeedsUpdate = true; this.root.visible = true;
    for (const n in this.parts) {
      const p = this.parts[n]; p.matrix.identity();
      if (n === 'slide') p.matrix.makeTranslation(0, 0, -Math.sin(clamp(this.slideT / 0.07, 0, 1) * Math.PI) * 0.024 - (state.empty ? 0.024 : 0));
      else if (n === 'pump') { const u = this.pumpT > 0 ? Math.sin(clamp((0.55 - this.pumpT) / 0.4, 0, 1) * Math.PI) : 0; p.matrix.makeTranslation(0, 0, -u * 0.075); }
      else if (n === 'bolt' && A.boltC) { const u = this.boltT > 0 ? Math.sin(clamp((1 - this.boltT) / 0.7, 0, 1) * Math.PI) : 0; _M.makeTranslation(A.boltC[0], A.boltC[1], A.boltC[2]).multiply(_M2.makeRotationZ(-u * 1.3)).multiply(_m4.makeTranslation(-A.boltC[0], -A.boltC[1], -A.boltC[2] + u * 0.07)); p.matrix.copy(_M); }
      else if (n === 'cyl' && A.cylC) { if (this.cylT > 0) { this.cylT -= dt; this.cylA += dt / 0.12 * Math.PI / 3; } _M.makeTranslation(A.cylC[0], A.cylC[1], A.cylC[2]).multiply(_M2.makeRotationZ(this.cylA)).multiply(_m4.makeTranslation(-A.cylC[0], -A.cylC[1], -A.cylC[2])); p.matrix.copy(_M); }
      else if (n === 'mag') p.visible = !(state.magOut);
      else if (n === 'warhead') p.visible = !state.empty;
      p.matrixWorldNeedsUpdate = true;
    }
    // world muzzle and barrel direction
    const e = this.root.matrix.elements, mz = A.muzzle || A.tip || ZERO3;
    this.muzzle.set(mz[0], mz[1], mz[2]).applyMatrix4(this.root.matrix); this.muzzleDir.set(e[8], e[9], e[10]).normalize(); this.valid = true; this.frame = G.frame;
    if (!this.player) return;
    // muzzle flash
    if (this.flashT > 0 && this.flashS > 0) { this.flashT -= dt; const s = this.flashS * 0.34; _M.makeRotationZ(this.flashRoll); _M.scale(_v.set(s, s, s * rand(0.8, 1.3))); _M.setPosition(mz[0], mz[1], mz[2]); this.flash.matrix.multiplyMatrices(this.root.matrix, _M); this.flash.matrixWorldNeedsUpdate = true; this.flash.visible = true; } else this.flash.visible = false;
    // flashlight
    const lt = A.light && state.lightOn;
    if (lt) {
      _o.set(A.light[0], A.light[1], A.light[2]).applyMatrix4(this.root.matrix); this.spot.position.copy(_o); this.spot.target.position.copy(_o).addScaledVector(this.muzzleDir, 10); this.spot.target.updateMatrixWorld(); this.spot.intensity = 160;
      const len = 7; _M.makeScale(Math.tan(0.32) * len, Math.tan(0.32) * len, len); _M.setPosition(A.light[0], A.light[1], A.light[2]); this.cone.matrix.multiplyMatrices(this.root.matrix, _M); this.cone.matrixWorldNeedsUpdate = true; this.cone.visible = true; this.cone.material.uniforms.uA.value = 0.07 * (state.lightK ?? 1);
    } else { this.spot.intensity = 0; this.cone.visible = false; }
    // laser
    if (A.laser && state.laserOn) {
      _o.set(A.laser[0], A.laser[1], A.laser[2]).applyMatrix4(this.root.matrix);
      const d = state.ray ? state.ray(_o.x, _o.y, _o.z, this.muzzleDir.x, this.muzzleDir.y, this.muzzleDir.z, 120) : 60;
      _M.lookAt(_v.set(0, 0, 0), this.muzzleDir, _v2.set(0, 1, 0)); _M.scale(_v.set(0.003, 0.003, -d)); _M.setPosition(_o); this.beam.matrix.copy(_M); this.beam.matrixWorldNeedsUpdate = true; this.beam.visible = true;
      if (d < 119) { this.dot.position.copy(_o).addScaledVector(this.muzzleDir, d - 0.02); this.dot.scale.setScalar(0.05 + d * 0.0016); this.dot.visible = true; } else this.dot.visible = false;
    } else { this.beam.visible = false; this.dot.visible = false; }
  }
}

// a loose prop built with the same kit (not in the arsenal): the sticky-bomb detonator
const _parts = new Map();
export function partModel(name) { let o = _parts.get(name); if (!o && M[name]) { const b = new B(); M[name](b, {}); o = b.build(); const all = []; for (const k in o) if (o[k] && o[k].isBufferGeometry) all.push(o[k]); o.merged = all.length > 1 ? mergeGeometries(all) : all[0]; _parts.set(name, o); } return o || null; }

// ---------------------------------------------------------------- the views: the player's weapon and a pool for NPCs
export class WeaponViews {
  constructor(scene) {
    this.scene = scene; this.player = new HeldWeapon(scene, true); this.npc = []; this.brass = new Brass(scene);
    for (let i = 0; i < 14; i++) this.npc.push(new HeldWeapon(scene, false));
    this._sel = []; this.leftMesh = null;
  }
  // something small in the player's other hand (the detonator), at the rig's left socket
  left(ch, name) {
    if (!name || !ch || ch.handSocketFrame !== G.frame || !ch.visible) { if (this.leftMesh) this.leftMesh.visible = false; return; }
    if (!this.leftMesh) { const m = partModel(name); if (!m) return; this.leftMesh = new THREE.Mesh(m.merged, weaponMaterial('factory')); this.leftMesh.matrixAutoUpdate = false; this.leftMesh.castShadow = true; this.leftMesh.frustumCulled = false; this.scene.add(this.leftMesh); }
    this.leftMesh.matrix.copy(ch.handSocketL()); this.leftMesh.matrixWorldNeedsUpdate = true; this.leftMesh.visible = true;
  }
  // before the character batch draws: choose which armed NPCs get a modelled weapon (others keep the built-in one)
  pre() {
    const cam = G.camera; if (!cam || !G.peds) return; const cx = cam.position.x, cz = cam.position.z, sel = this._sel; sel.length = 0;
    for (const p of G.peds.list) {
      const ch = p.ch; if (!ch) continue;
      const w = WEAPONS[p.weapon];
      if (ch.weapon === 'none' || !w || !w.model || ch.weapon !== w.shape || p.dead || p.hidden || !ch.visible) { if (ch.drawWeapon === false && !ch._wvKeep) ch.drawWeapon = true; continue; }
      const d2 = (p.x - cx) ** 2 + (p.z - cz) ** 2; if (d2 > 34 * 34) { ch.drawWeapon = true; continue; }
      p._wvD = d2; sel.push(p);
    }
    if (sel.length > this.npc.length) sel.sort((a, b) => a._wvD - b._wvD);
    for (let i = 0; i < sel.length; i++) sel[i].ch.drawWeapon = i >= this.npc.length;
  }
  // after the batch: put each chosen NPC's gun in its hand
  post(dt) {
    const sel = this._sel; let n = 0;
    for (let i = 0; i < sel.length && n < this.npc.length; i++) {
      const p = sel[i], v = this.npc[n++];
      if (!p._wvMods || p._wvMods.id !== p.weapon) p._wvMods = { id: p.weapon, m: npcMods(p.weapon, p.faction) || {} };
      v.set(p.weapon, p._wvMods.m, 'factory'); v.update(dt, p.ch, { reloadK: 0 }); p._wv = v;
      if (p._wvFired) { v.fired(WEAPONS[p.weapon]); p._wvFired = false; }
    }
    for (; n < this.npc.length; n++) this.npc[n].hide();
    this.brass.update(dt);
  }
}

// ---------------------------------------------------------------- icons and previews rendered from the models
let _iconR = null; const _icons = new Map(), _cc = new THREE.Color();
function iconRig() {
  if (_iconR) return _iconR;
  const sc = new THREE.Scene(); sc.add(new THREE.HemisphereLight(0xdfe8ff, 0x303030, 2.2)); const k = new THREE.DirectionalLight(0xffffff, 2.6); k.position.set(-1.2, 2.2, 0.8); sc.add(k); const r = new THREE.DirectionalLight(0xbcd4ff, 1.4); r.position.set(-0.5, -0.4, -2); sc.add(r);
  const rt = new THREE.WebGLRenderTarget(64, 64); rt.texture.colorSpace = THREE.SRGBColorSpace;
  _iconR = { sc, ortho: new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 10), persp: new THREE.PerspectiveCamera(30, 2, 0.05, 20), rt, mesh: null, buf: null, tmp: document.createElement('canvas') };
  return _iconR;
}
// render a model into a canvas: side on with the muzzle to the right (view.yaw = 0), or a 3/4 perspective turntable.
// Renders at twice the size and scales down (cheap antialiasing that works everywhere).
export function renderWeapon(id, mods, finish, w = 256, h = 96, view = null, out = null) {
  const r = G.renderer, model = weaponModel(id, mods); if (!r || !model) return null;
  const R = iconRig(), W = w * 2, H = h * 2;
  if (R.rt.width !== W || R.rt.height !== H) { R.rt.setSize(W, H); R.buf = null; }
  if (!R.buf) R.buf = new Uint8Array(W * H * 4);
  if (!R.mesh) { R.mesh = new THREE.Mesh(model.merged, weaponMaterial(finish || 'factory')); R.sc.add(R.mesh); }
  R.mesh.geometry = model.merged; R.mesh.material = weaponMaterial(finish || 'factory');
  const g = model.merged; if (!g.boundingBox) g.computeBoundingBox(); const bb = g.boundingBox;
  const cz = (bb.min.z + bb.max.z) / 2, cy = (bb.min.y + bb.max.y) / 2, len = bb.max.z - bb.min.z, ht = bb.max.y - bb.min.y;
  R.mesh.position.set(0, -cy, -cz); R.mesh.updateMatrixWorld(true);
  let cam;
  if (!view) { const ext = Math.max(len / 2 / (w / h), ht / 2) * 1.08; cam = R.ortho; cam.left = -ext * w / h; cam.right = ext * w / h; cam.top = ext; cam.bottom = -ext; cam.updateProjectionMatrix(); cam.position.set(-3, 0, 0); cam.up.set(0, 1, 0); cam.lookAt(0, 0, 0); }
  else { cam = R.persp; cam.aspect = w / h; cam.fov = 26; cam.updateProjectionMatrix(); const d = Math.max(len * 0.5 / Math.tan(13 * Math.PI / 180) / Math.max(1, w / h) * 1.15, 0.45), yw = view.yaw || 0, pt = view.pitch ?? 0.25; cam.position.set(-Math.cos(yw) * Math.cos(pt) * d, Math.sin(pt) * d, Math.sin(yw) * Math.cos(pt) * d); cam.up.set(0, 1, 0); cam.lookAt(0, 0, 0); }
  const prevT = r.getRenderTarget(), prevA = r.getClearAlpha(); r.getClearColor(_cc); const env = R.sc.environment;
  R.sc.environment = (G.scene && G.scene.environment) || null;
  r.setRenderTarget(R.rt); r.setClearColor(0x000000, 0); r.clear(); r.render(R.sc, cam);
  r.readRenderTargetPixels(R.rt, 0, 0, W, H, R.buf);
  r.setRenderTarget(prevT); r.setClearColor(_cc, prevA); R.sc.environment = env;
  const t = R.tmp; if (t.width !== W || t.height !== H) { t.width = W; t.height = H; }
  const tx = t.getContext('2d'), img = tx.createImageData(W, H), row = W * 4;
  for (let j = 0; j < H; j++) img.data.set(R.buf.subarray((H - 1 - j) * row, (H - j) * row), j * row);
  tx.putImageData(img, 0, 0);
  const c = out || document.createElement('canvas'); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  const x = c.getContext('2d'); x.clearRect(0, 0, w, h); x.imageSmoothingQuality = 'high'; x.drawImage(t, 0, 0, w, h); return c;
}
// a small dark-outlined icon as a data URL (cached)
export function weaponIconURL(id) {
  if (_icons.has(id)) return _icons.get(id);
  let url = null;
  try {
    const src = renderWeapon(id, {}, 'factory', 192, 72);
    if (src) {
      const c = document.createElement('canvas'); c.width = 192; c.height = 72; const x = c.getContext('2d');
      x.filter = 'drop-shadow(0 0 1.5px rgba(0,0,0,0.95)) drop-shadow(0 2px 2px rgba(0,0,0,0.6))'; x.drawImage(src, 0, 0); x.filter = 'none';
      // lift the dark parts so the silhouette reads on the dark wheel
      x.globalCompositeOperation = 'lighter'; x.globalAlpha = 0.22; x.drawImage(src, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
      url = c.toDataURL('image/png');
    }
  } catch (e) { url = null; }
  _icons.set(id, url); return url;
}
export function weaponIconHTML(id, cls = '') { const u = WEAPONS[id] && WEAPONS[id].model ? weaponIconURL(id) : null; return u ? `<img class="wimg ${cls}" src="${u}" alt="">` : null; }
void statsFor;
