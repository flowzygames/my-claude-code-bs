// Vehicle catalogue + procedural body geometry. Local space: +z forward, +x left, y up, origin on the ground at the centre.
// Bodies are lofted shells: cross-sections swept along the length, with wheel arches, a glazed greenhouse and an interior.
import * as THREE from 'three';

// accel m/s^2, top m/s, brake m/s^2, grip (lateral damping 1/s), gripG (max lateral accel), steer rad.  `st` = styling only.
export const VT = {
  brigand: { name: 'Vortex Brigand', cls: 'Muscle', kind: 'car', L: 4.95, W: 1.94, H: 1.30, gc: 0.21, wr: 0.36, wb: 2.9, belt: 0.86, nose: 0.76, tail: 0.86, cowl: 0.6, deck: -1.42, wind: 0.56, rear: 0.86, accel: 10.5, top: 60, brake: 15, grip: 7.2, gripG: 15, steer: 0.6, mass: 1.65, rwd: true, slip: 4.2, health: 1100, price: 42000, scoop: true, tier: 3, colors: [0x15161a, 0x8a1616, 0x1a3566, 0xc8881c, 0x3c3f45, 0x1f5a3a, 0xd8d4c8],
    st: { rcF: 0.13, rxF: 0.1, dnF: 0.03, upF: 0.03, rcR: 0.14, rxR: 0.1, dnR: 0.03, taperF: 0.035, taperR: 0.05, flareF: 0.025, flareR: 0.05, waist: 0.03, beltRise: 0.04, hoodArc: 0.02, tumble: 0.2, doors: 2, bpillar: false, cp: 0.6, rearFrame: true, head: 'quad', tailStyle: 'triple', grille: 'full', rim: 0, stripes: 0xe8e4d8, duck: 0.05, exhaust: 2, archGap: 0.06, chromeBumper: true, rHood: 0.08 } },
  calder: { name: 'Calder', cls: 'Sedan', kind: 'car', L: 4.7, W: 1.84, H: 1.44, gc: 0.2, wr: 0.33, wb: 2.75, belt: 0.9, nose: 0.74, tail: 0.92, cowl: 0.84, deck: -1.34, wind: 0.64, rear: 0.68, accel: 6.4, top: 45, brake: 13, grip: 8.5, gripG: 12.5, steer: 0.6, mass: 1.45, slip: 5, health: 900, price: 14000, tier: 1,
    st: { rcF: 0.26, rxF: 0.2, dnF: 0.08, head: 'rect', tailStyle: 'rect', grille: 'slot', rim: 2, valance: true } },
  okami: { name: 'Okami', cls: 'Compact', kind: 'car', L: 4.0, W: 1.74, H: 1.46, gc: 0.2, wr: 0.31, wb: 2.5, belt: 0.9, nose: 0.78, tail: 0.94, cowl: 0.92, deck: -1.74, wind: 0.58, rear: 0.34, accel: 6.8, top: 43, brake: 13.5, grip: 9.2, gripG: 13.5, steer: 0.64, mass: 1.15, slip: 5, health: 800, price: 9500, tier: 1, colors: [0xd8dadd, 0xc23a2a, 0x2a62b8, 0x3fa06a, 0xe0b428, 0x2a2c32, 0x8fa8b8, 0xe87a2a],
    st: { rcF: 0.3, rxF: 0.24, dnF: 0.1, rcR: 0.14, rxR: 0.12, dnR: 0.03, taperF: 0.07, hoodArc: 0.04, cp: 0.2, head: 'round', tailStyle: 'tall', grille: 'smile', rim: 2, roofSpoiler: true, valance: true, tumble: 0.13, rRoof: 0.12 } },
  vesta: { name: 'Vesta Regent', cls: 'Luxury', kind: 'car', L: 5.05, W: 1.92, H: 1.44, gc: 0.2, wr: 0.36, wb: 3.05, belt: 0.93, nose: 0.82, tail: 0.92, cowl: 0.86, deck: -1.52, wind: 0.66, rear: 0.76, accel: 8.2, top: 56, brake: 14.5, grip: 8.6, gripG: 14.5, steer: 0.58, mass: 1.9, slip: 5, health: 1100, price: 68000, tier: 3, colors: [0x0e0f12, 0xdcdde0, 0x2a2e36, 0x1a2644, 0x5a5e66, 0x3a1518, 0x6a5a44],
    st: { rcF: 0.16, rxF: 0.12, dnF: 0.035, rcR: 0.2, taperF: 0.04, hoodArc: 0.018, head: 'slim', tailStyle: 'slim', grille: 'tall', rim: 1, chrome: true, sunroof: true, int: 0x7a5c40, exhaust: 2, privacy: 0.25 } },
  tempest: { name: 'Tempest GT', cls: 'Sports', kind: 'car', L: 4.45, W: 1.88, H: 1.24, gc: 0.16, wr: 0.35, wb: 2.6, belt: 0.82, nose: 0.62, tail: 0.88, cowl: 0.5, deck: -1.5, wind: 0.7, rear: 1.02, accel: 12, top: 69, brake: 17, grip: 9.6, gripG: 18.5, steer: 0.6, mass: 1.4, rwd: true, slip: 5, health: 900, price: 125000, spoiler: true, tier: 4, colors: [0xc8201c, 0xe8b818, 0x1a4fc8, 0xe8e8ea, 0x101114, 0xe0641a, 0x1f8f4c, 0x6a6e76],
    st: { rcF: 0.42, rxF: 0.3, dnF: 0.13, upF: 0.02, rcR: 0.16, rxR: 0.14, dnR: 0.02, taperF: 0.06, flareF: 0.03, flareR: 0.06, waist: 0.035, ft: 0.04, beltRise: 0.05, tumble: 0.22, doors: 2, bpillar: false, cp: 0.6, rearFrame: true, head: 'slant', tailStyle: 'round', grille: 'mouth', rim: 0, duck: 0.07, vent: true, exhaust: 2, archGap: 0.05, splitter: true, int: 0x2a1416 } },
  vireo: { name: 'Vireo S', cls: 'Super', kind: 'car', L: 4.55, W: 2.0, H: 1.12, gc: 0.13, wr: 0.36, wb: 2.7, belt: 0.74, nose: 0.5, tail: 0.82, cowl: 1.02, deck: -1.2, wind: 0.92, rear: 1.05, accel: 14.5, top: 83, brake: 20, grip: 10.5, gripG: 22, steer: 0.58, mass: 1.35, rwd: true, slip: 5.5, health: 850, price: 340000, spoiler: true, tier: 5, colors: [0xe8b818, 0xd8241c, 0x18b8c8, 0xe8e8ea, 0x7a24c8, 0x24c860, 0x101114, 0xe86a14],
    st: { rcF: 0.55, rxF: 0.34, dnF: 0.12, upF: 0.015, rcR: 0.14, rxR: 0.1, dnR: 0.02, taperF: 0.05, taperR: 0.02, flareF: 0.02, flareR: 0.06, ft: 0.035, fenderW: 0.36, beltRise: 0.07, hoodArc: 0.0, tumble: 0.24, ghTaperR: 0.2, doors: 2, bpillar: false, cp: 0.75, head: 'slit', tailStyle: 'bar', grille: 'none', rim: 0, rimDark: true, wing: true, intake: true, diffuser: true, exhaust: 4, archGap: 0.045, splitter: true, int: 0x3a1214, bowW: 0.2, engineCover: true } },
  mesa: { name: 'Mesa XL', cls: 'SUV', kind: 'car', L: 4.85, W: 1.98, H: 1.8, gc: 0.28, wr: 0.4, wb: 2.9, belt: 1.12, nose: 1.0, tail: 1.1, cowl: 1.04, deck: -2.2, wind: 0.52, rear: 0.3, accel: 7, top: 48, brake: 13, grip: 7.4, gripG: 12, steer: 0.56, mass: 2.2, slip: 4.6, health: 1300, price: 36000, tier: 2, colors: [0xd4d6d9, 0x2a2c32, 0x101114, 0x1c3a2c, 0x6a2018, 0x8a8468, 0x24385a, 0x9aa0a8],
    st: { rcF: 0.15, rxF: 0.12, dnF: 0.04, rcR: 0.12, rxR: 0.1, dnR: 0.03, taperF: 0.03, taperR: 0.03, hoodArc: 0.02, tumble: 0.11, cp: 0.16, head: 'tall', tailStyle: 'tall', grille: 'bar', rim: 3, cladding: true, roofRails: true, quarterGlass: true, privacy: 0.3, ghTaperR: 0.02, rRoof: 0.1 } },
  warden: { name: 'Warden', cls: 'Tactical SUV', kind: 'car', L: 5.0, W: 2.02, H: 1.86, gc: 0.3, wr: 0.42, wb: 3.0, belt: 1.16, nose: 1.05, tail: 1.14, cowl: 1.1, deck: -2.3, wind: 0.5, rear: 0.24, accel: 9.5, top: 58, brake: 15, grip: 8, gripG: 14, steer: 0.56, mass: 2.6, slip: 5, health: 1900, price: 0, tier: 9, colors: [0x0b0c0f], lightbar: 'hidden',
    st: { rcF: 0.1, rxF: 0.08, dnF: 0.025, rcR: 0.1, rxR: 0.08, dnR: 0.02, taperF: 0.02, taperR: 0.02, hoodArc: 0.012, tumble: 0.09, cp: 0.16, head: 'tall', tailStyle: 'tall', grille: 'truck', rim: 3, rimDark: true, quarterGlass: true, privacy: 0.42, bullbar: true, antennas: true, ghTaperR: 0.01, rRoof: 0.07, rHood: 0.07, steps: true } },
  bulldog: { name: 'Bulldog', cls: 'Pickup', kind: 'car', L: 5.4, W: 2.0, H: 1.84, gc: 0.32, wr: 0.42, wb: 3.4, belt: 1.12, nose: 1.04, tail: 1.12, cowl: 1.3, deck: -0.5, wind: 0.46, rear: 0.1, accel: 6.6, top: 44, brake: 12.5, grip: 7, gripG: 11.5, steer: 0.55, mass: 2.3, rwd: true, slip: 4.2, health: 1400, price: 27000, bed: true, tier: 2, colors: [0xc8201c, 0xd4d6d9, 0x101114, 0x24385a, 0x4a4e56, 0x7a5a34, 0x1c3a2c],
    st: { rcF: 0.11, rxF: 0.09, dnF: 0.03, rcR: 0.06, rxR: 0.04, dnR: 0.01, taperF: 0.02, taperR: 0.0, hoodArc: 0.015, tumble: 0.1, doors: 2, cp: 0.14, head: 'tall', tailStyle: 'tall', grille: 'truck', rim: 3, cladding: true, rRoof: 0.08, rHood: 0.07, chromeBumper: true, steps: true, ghTaperR: 0.0 } },
  cabbie: { name: 'Cabbie', cls: 'Taxi', kind: 'car', L: 4.7, W: 1.84, H: 1.44, gc: 0.2, wr: 0.33, wb: 2.75, belt: 0.9, nose: 0.76, tail: 0.92, cowl: 0.84, deck: -1.34, wind: 0.62, rear: 0.64, accel: 7, top: 47, brake: 13.5, grip: 8.6, gripG: 13, steer: 0.6, mass: 1.5, slip: 5, health: 1000, price: 0, taxi: true, tier: 1, colors: [0xe6b214],
    st: { rcF: 0.2, rxF: 0.16, dnF: 0.05, head: 'rect', tailStyle: 'rect', grille: 'bar', rim: 2, valance: true } },
  cruiser: { name: 'PVPD Cruiser', cls: 'Police', kind: 'car', L: 4.95, W: 1.9, H: 1.46, gc: 0.2, wr: 0.35, wb: 2.95, belt: 0.92, nose: 0.8, tail: 0.94, cowl: 0.88, deck: -1.44, wind: 0.64, rear: 0.7, accel: 10.5, top: 63, brake: 16, grip: 9, gripG: 16.5, steer: 0.6, mass: 1.8, rwd: true, slip: 5, health: 1300, price: 0, lightbar: 'bar', police: true, tier: 9, colors: [0xe4e5e8],
    st: { rcF: 0.2, rxF: 0.15, dnF: 0.05, head: 'rect', tailStyle: 'rect', grille: 'bar', rim: 2, rimDark: true, pushbar: true, spot: true, antennas: true } },
  packrat: { name: 'Packrat', cls: 'Van', kind: 'box', L: 5.2, W: 2.0, H: 2.1, gc: 0.26, wr: 0.36, wb: 3.2, hood: 0.62, wsl: 0.7, accel: 5.4, top: 39, brake: 11.5, grip: 7, gripG: 10.5, steer: 0.54, mass: 2.4, slip: 4, health: 1300, price: 18000, tier: 1, colors: [0xdfe0e2, 0x26467a, 0x84888e, 0x562818, 0x1a1b1e, 0xcfc8b0, 0x2c5a3c],
    st: { rim: 2, rRoof: 0.12 } },
  medic: { name: 'Ambulance', cls: 'Emergency', kind: 'box', L: 5.6, W: 2.1, H: 2.5, gc: 0.28, wr: 0.38, wb: 3.4, hood: 0.66, wsl: 0.66, cab: 2.05, accel: 6.5, top: 46, brake: 12.5, grip: 7.2, gripG: 11.5, steer: 0.54, mass: 2.8, slip: 4, health: 1500, price: 0, lightbar: 'bar', stripe: 0xd8421c, tier: 9, colors: [0xeeeeee],
    st: { rim: 2, rRoof: 0.11, module: 'medic' } },
  bastion: { name: 'Bastion', cls: 'Armored', kind: 'box', L: 6.2, W: 2.3, H: 2.7, gc: 0.36, wr: 0.48, wb: 3.7, hood: 1.1, wsl: 0.34, accel: 6.2, top: 44, brake: 12, grip: 7, gripG: 11, steer: 0.5, mass: 4.8, slip: 4, health: 2800, price: 0, lightbar: 'bar', police: true, armored: true, tier: 9, colors: [0x1a1e24],
    st: { rim: 3, rimDark: true, rRoof: 0.05, angular: true } },
  atlas: { name: 'Atlas Hauler', cls: 'Truck', kind: 'box', L: 7.4, W: 2.4, H: 3.2, gc: 0.4, wr: 0.48, wb: 4.4, hood: 0.5, wsl: 0.45, cab: 2.1, accel: 3.9, top: 33, brake: 9.5, grip: 6.4, gripG: 9, steer: 0.5, mass: 5.2, slip: 3.6, health: 1800, price: 31000, tier: 2, colors: [0xdfe0e2, 0x26467a, 0xb8322a, 0x347046, 0xd09a24, 0x2a2c32],
    st: { rim: 3, rRoof: 0.1, module: 'cargo' } },
  metro: { name: 'Metro Bus', cls: 'Bus', kind: 'box', L: 11.2, W: 2.5, H: 3.1, gc: 0.34, wr: 0.48, wb: 6.0, hood: 0.12, wsl: 0.26, bus: true, accel: 3.1, top: 29, brake: 9, grip: 6.2, gripG: 8, steer: 0.5, mass: 9, slip: 3.4, health: 2200, price: 0, tier: 9, colors: [0x2a6a9a, 0xe4e5e8, 0x2c7a54],
    st: { rim: 2, rRoof: 0.16 } },
  wasp: { name: 'Wasp 600', cls: 'Motorcycle', kind: 'bike', L: 2.1, W: 0.72, H: 1.15, gc: 0.2, wr: 0.31, wb: 1.42, accel: 13, top: 71, brake: 16, grip: 10, gripG: 17, steer: 0.5, mass: 0.28, rwd: true, slip: 6, health: 500, price: 16000, tier: 2, colors: [0xd0241c, 0x1a4fc8, 0x101114, 0xe8b818, 0x1f8f4c, 0xe8e8ea, 0xe0641a] },
};
export const COMMON_COLORS = [0xdcdde0, 0xb4b8be, 0x7c8088, 0x2a2c32, 0x101114, 0x1a2848, 0x7a1a1c, 0x1c4636, 0xb4a488, 0x56382a, 0x36568a, 0x86866a, 0xd4ccbc, 0x46182a, 0x4a6a7a, 0xf0f0f2];
for (const k in VT) { const v = VT[k]; v.id = k; v.colors = v.colors || COMMON_COLORS; v.hw = v.W / 2; v.hl = v.L / 2; v.drag = v.accel * 0.08 / (v.top * v.top); }

// ------------------------------------------------------------------ geometry toolkit
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), c01 = (v) => clamp(v, 0, 1), smooth = (t) => { t = c01(t); return t * t * (3 - 2 * t); }, lerp = (a, b, t) => a + (b - a) * t;
const _lin = new Map();
function lin(hex) { let c = _lin.get(hex); if (!c) { const k = new THREE.Color(hex); c = [k.r, k.g, k.b]; _lin.set(hex, c); } return c; }
// vertex material: colour, paint mask (takes the per-car colour), lamp channel, shine (0 matte .. 1 mirror)
const M = (hex, sh = 0.35, lamp = 0) => ({ c: lin(hex), pm: 0, lamp, sh });
const PAINT = { c: [1, 1, 1], pm: 1, lamp: 0, sh: 1 };
const GLASS = { c: lin(0x0b1116), pm: 0, lamp: 0, sh: 1, glass: true };
const DARK = M(0x0b0b0d, 0.15), BLACK = M(0x08080a, 0.9), TRIM = M(0x141518, 0.4), RUBBER = M(0x0a0a0b, 0.1), CHROME = M(0xc4c8ce, 1), STEEL = M(0x8a8e94, 0.75), CLAD = M(0x16171a, 0.3), LINER = M(0x101114, 0.05), WELL = M(0x050506, 0.02);
// lamp channels (see the vehicle shader): 1/2 head L/R, 3/4 tail L/R, 5/6 indicator L/R, 7 reverse, 8 brake, 9/10/11 emergency A/B/C, 12 marker, 13 always on
const L_HEAD = (s) => M(0xdfe6ee, 1, s > 0 ? 1 : 2), L_TAIL = (s) => M(0x7a0a0a, 0.9, s > 0 ? 3 : 4), L_IND = (s) => M(0xc8741a, 0.9, s > 0 ? 5 : 6), L_REV = M(0xd8dce0, 0.9, 7), L_BRAKE = M(0x700808, 0.9, 8), L_MARK = (hex) => M(hex, 0.8, 12);
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _mx = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _sc = new THREE.Vector3(1, 1, 1);
function quadN(a, b, c, d) { // (c-a) x (d-b)
  const ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2], vx = d[0] - b[0], vy = d[1] - b[1], vz = d[2] - b[2];
  return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
}
function norm(n) { const l = Math.hypot(n[0], n[1], n[2]); if (l < 1e-9) return [0, 1, 0]; return [n[0] / l, n[1] / l, n[2] / l]; }

class Soup {
  constructor() { this.p = []; this.n = []; this.c = []; this.m = []; }
  vert(P, N, m) { this.p.push(P[0], P[1], P[2]); this.n.push(N[0], N[1], N[2]); this.c.push(m.c[0], m.c[1], m.c[2]); this.m.push(m.pm, m.lamp, m.sh); }
  tri(a, b, c, na, nb, nc, m) { this.vert(a, na, m); this.vert(b, nb, m); this.vert(c, nc, m); }
  quad(a, b, c, d, na, nb, nc, nd, m) { this.tri(a, b, c, na, nb, nc, m); this.tri(a, c, d, na, nc, nd, m); }
  flat(a, b, c, d, m) { const n = norm(quadN(a, b, c, d)); this.quad(a, b, c, d, n, n, n, n, m); }
  add(geo, m, mat) {
    const g = geo.index ? geo.toNonIndexed() : geo; if (mat) g.applyMatrix4(mat);
    const P = g.attributes.position.array, N = g.attributes.normal.array;
    for (let i = 0; i < P.length; i += 3) { this.p.push(P[i], P[i + 1], P[i + 2]); this.n.push(N[i], N[i + 1], N[i + 2]); this.c.push(m.c[0], m.c[1], m.c[2]); this.m.push(m.pm, m.lamp, m.sh); }
    return this;
  }
  xf(x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) { _e.set(rx, ry, rz, 'YXZ'); _q.setFromEuler(_e); _v1.set(x, y, z); _sc.set(sx, sy, sz); return _mx.compose(_v1, _q, _sc); }
  box(w, h, d, x, y, z, m, rx = 0, ry = 0, rz = 0) { return this.add(new THREE.BoxGeometry(w, h, d), m, this.xf(x, y, z, rx, ry, rz)); }
  // cylinder along an axis ('x' | 'y' | 'z')
  cyl(r0, r1, len, x, y, z, m, axis = 'y', seg = 10, open = false) { const g = new THREE.CylinderGeometry(r0, r1, len, seg, 1, open); if (axis === 'x') g.rotateZ(Math.PI / 2); else if (axis === 'z') g.rotateX(Math.PI / 2); g.translate(x, y, z); return this.add(g, m); }
  ball(rx, ry, rz, x, y, z, m, ws = 10, hs = 7) { const g = new THREE.SphereGeometry(1, ws, hs); return this.add(g, m, this.xf(x, y, z, 0, 0, 0, rx, ry, rz)); }
  // square-section bar between two points
  bar(x0, y0, z0, x1, y1, z1, t, m, t2 = t) {
    const len = Math.hypot(x1 - x0, y1 - y0, z1 - z0), g = new THREE.BoxGeometry(t, t2, len);
    const mm = new THREE.Matrix4().lookAt(_v1.set(x0, y0, z0), _v2.set(x1, y1, z1), new THREE.Vector3(0, 1, 0)); g.applyMatrix4(mm); g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); return this.add(g, m);
  }
  rod(x0, y0, z0, x1, y1, z1, r, m, seg = 6) {
    const len = Math.hypot(x1 - x0, y1 - y0, z1 - z0), g = new THREE.CylinderGeometry(r, r, len, seg); g.rotateX(Math.PI / 2);
    const mm = new THREE.Matrix4().lookAt(_v1.set(x0, y0, z0), _v2.set(x1, y1, z1), new THREE.Vector3(0, 1, 0)); g.applyMatrix4(mm); g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); return this.add(g, m);
  }
  get tris() { return this.p.length / 9; }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.p), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(this.n), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(this.c), 3)); g.setAttribute('aM', new THREE.BufferAttribute(new Float32Array(this.m), 3));
    g.computeBoundingSphere(); return g;
  }
}

// Sweep cross-sections along z. sec(z) -> { yLow, yC, r, ys[], sx(y), ty(x), xin, bow?(x) }.  Ring order: left sill -> over the top -> right sill.
function buildShell(zs, sec, nC, nT) {
  const n = zs.length, rows = [], secs = []; let K = 0, nS = 0;
  for (let i = 0; i < n; i++) {
    const z = zs[i], p = sec(z), half = []; secs.push(p); nS = p.ys.length;
    for (const y0 of p.ys) { const y = clamp(y0, p.yLow, p.yC); half.push([p.sx(y), y, z]); }
    const cx = p.sx(p.yC) - p.r;
    for (let k = 1; k <= nC; k++) { const a = k / nC * Math.PI / 2; half.push([cx + Math.cos(a) * p.r, p.yC + Math.sin(a) * p.r, z]); }
    const xin = Math.min(p.xin || 0, cx - 0.004);
    for (let k = 1; k <= nT; k++) { const x = xin + (cx - xin) * (1 - k / nT); half.push([x, p.ty(x), z + (p.bow ? p.bow(x) : 0)]); }
    K = half.length; const ring = half.slice(); for (let j = K - 1; j >= 0; j--) ring.push([-half[j][0], half[j][1], half[j][2]]);
    rows.push(ring);
  }
  const R = 2 * K, N = rows.map((r) => r.map(() => [0, 0, 0]));
  for (let i = 0; i < n - 1; i++) {
    if (zs[i + 1] - zs[i] < 0.006) continue; // slivers at arch legs / cut-outs do not bend the shading
    for (let r = 0; r < R - 1; r++) { if (r === K - 1) continue; const q = quadN(rows[i][r], rows[i][r + 1], rows[i + 1][r + 1], rows[i + 1][r]); for (const [a, b] of [[i, r], [i, r + 1], [i + 1, r + 1], [i + 1, r]]) { const t = N[a][b]; t[0] += q[0]; t[1] += q[1]; t[2] += q[2]; } }
  }
  for (let i = 0; i < n; i++) {
    if (!(secs[i].xin > 0)) { const a = N[i][K - 1], b = N[i][K]; const s = [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; N[i][K - 1] = s; N[i][K] = s.slice(); }
    for (let r = 0; r < R; r++) { const t = N[i][r], l = Math.hypot(t[0], t[1], t[2]); if (l < 1e-9) N[i][r] = r < K ? [1, 0, 0] : [-1, 0, 0]; else N[i][r] = [t[0] / l, t[1] / l, t[2] / l]; }
  }
  return { zs, rows, N, K, n, nS, nC, nT, secs };
}
// cls(reg, k, zm, ym, xm, side) -> vertex material or null.  reg: 0 side band k, 1 corner, 2 top band k (0 = outer)
function emitShell(sh, cls, body, glass, o = {}) {
  const { rows, N, K, n, nS, nC } = sh, R = 2 * K;
  for (let i = 0; i < n - 1; i++) for (let r = 0; r < R - 1; r++) {
    if (r === K - 1) continue;
    const j = r < K ? r : R - 2 - r, side = r < K ? 1 : -1;
    const A = rows[i][r], B = rows[i][r + 1], C = rows[i + 1][r + 1], D = rows[i + 1][r];
    const reg = j < nS - 1 ? 0 : j < nS - 1 + nC ? 1 : 2, k = reg === 0 ? j : reg === 1 ? j - (nS - 1) : j - (nS - 1 + nC);
    const zm = (A[2] + B[2] + C[2] + D[2]) / 4, ym = (A[1] + B[1] + C[1] + D[1]) / 4, xm = Math.abs(A[0] + B[0] + C[0] + D[0]) / 4;
    const m = cls(reg, k, zm, ym, xm, side); if (!m) continue;
    const sink = m.glass ? (glass || body) : body, mm = m.glass && !glass ? o.glassAs : m;
    const na = N[i][r], nb = N[i][r + 1], nc = N[i + 1][r + 1], nd = N[i + 1][r];
    sink.quad(A, B, C, D, na, nb, nc, nd, mm);
    if (o.liner && !m.glass && zm > o.liner[0] && zm < o.liner[1]) { // inner skin so the cabin is not see-through
      const t = 0.018, f = (P, Nn) => [P[0] - Nn[0] * t, P[1] - Nn[1] * t, P[2] - Nn[2] * t], g = (Nn) => [-Nn[0], -Nn[1], -Nn[2]];
      body.quad(f(D, nd), f(C, nc), f(B, nb), f(A, na), g(nd), g(nc), g(nb), g(na), o.linerM || LINER);
    }
  }
  const cap = (i, m, front) => { const ring = rows[i], nz = [0, 0, front ? 1 : -1]; for (let r = 0; r < K - 1; r++) { const A = ring[r], B = ring[r + 1], C = ring[R - 2 - r], D = ring[R - 1 - r]; if (front) body.quad(A, B, C, D, nz, nz, nz, nz, m); else body.quad(D, C, B, A, nz, nz, nz, nz, m); } };
  if (o.capF) cap(n - 1, o.capF, true);
  if (o.capR) cap(0, o.capR, false);
}
// a grid of points laid on a surface, pushed out along its normals
function emitGrid(sink, grid, m, off, want) {
  const na = grid.length, nb = grid[0].length, N = grid.map((r) => r.map(() => [0, 0, 0]));
  let sx = 0, sy = 0, sz = 0;
  for (let a = 0; a < na - 1; a++) for (let b = 0; b < nb - 1; b++) { const q = quadN(grid[a][b], grid[a][b + 1], grid[a + 1][b + 1], grid[a + 1][b]); sx += q[0]; sy += q[1]; sz += q[2]; for (const [i, j] of [[a, b], [a, b + 1], [a + 1, b + 1], [a + 1, b]]) { const t = N[i][j]; t[0] += q[0]; t[1] += q[1]; t[2] += q[2]; } }
  const flip = sx * want[0] + sy * want[1] + sz * want[2] < 0, sg = flip ? -1 : 1;
  const P = grid.map((r, a) => r.map((p, b) => { const t = N[a][b], l = Math.hypot(t[0], t[1], t[2]); const nn = l < 1e-9 ? want : [sg * t[0] / l, sg * t[1] / l, sg * t[2] / l]; N[a][b] = nn; return [p[0] + nn[0] * off, p[1] + nn[1] * off, p[2] + nn[2] * off]; }));
  for (let a = 0; a < na - 1; a++) for (let b = 0; b < nb - 1; b++) {
    if (flip) sink.quad(P[a + 1][b], P[a + 1][b + 1], P[a][b + 1], P[a][b], N[a + 1][b], N[a + 1][b + 1], N[a][b + 1], N[a][b], m);
    else sink.quad(P[a][b], P[a][b + 1], P[a + 1][b + 1], P[a + 1][b], N[a][b], N[a][b + 1], N[a + 1][b + 1], N[a + 1][b], m);
  }
}
function surfSide(p, y, z, s) {
  y = clamp(y, p.yLow, p.yC + p.r * 0.985);
  if (y <= p.yC) return [s * p.sx(y), y, z];
  const a = Math.asin((y - p.yC) / p.r); return [s * (p.sx(p.yC) - p.r + p.r * Math.cos(a)), y, z];
}
// patch on the flank between two heights; m may be a function of side (+1 left, -1 right)
function sidePatch(sink, sec, z0, z1, y0, y1, m, o = {}) {
  if (z1 < z0) { const t = z0; z0 = z1; z1 = t; }
  const nz = o.nz || Math.max(1, Math.ceil((z1 - z0) / 0.14)), ny = o.ny || 2, off = o.off ?? 0.006;
  for (const s of (o.side ? [o.side] : [1, -1])) {
    const grid = [];
    for (let a = 0; a <= nz; a++) { const z = z0 + (z1 - z0) * a / nz, p = sec(z), row = []; for (let b = 0; b <= ny; b++) row.push(surfSide(p, y0 + (y1 - y0) * b / ny, z, s)); grid.push(row); }
    emitGrid(sink, grid, typeof m === 'function' ? m(s) : m, off, [s, 0, 0]);
  }
}
function surfTop(p, x, z) { const cx = p.sx(p.yC) - p.r, ax = clamp(Math.abs(x), Math.min(p.xin || 0, cx), cx); return [Math.sign(x) * ax, p.ty(ax), z + (p.bow ? p.bow(ax) : 0)]; }
// patch on the top surface (hood, roof, deck, windshield) between two x positions
function topPatch(sink, sec, z0, z1, x0, x1, m, o = {}) {
  if (z1 < z0) { const t = z0; z0 = z1; z1 = t; }
  const nz = o.nz || Math.max(1, Math.ceil((z1 - z0) / 0.14)), nx = o.nx || Math.max(1, Math.ceil(Math.abs(x1 - x0) / 0.2)), off = o.off ?? 0.006;
  const grid = [];
  for (let a = 0; a <= nz; a++) { const z = z0 + (z1 - z0) * a / nz, p = sec(z), row = []; for (let b = 0; b <= nx; b++) row.push(surfTop(p, x0 + (x1 - x0) * b / nx, z)); grid.push(row); }
  emitGrid(sink, grid, m, off, [0, 1, 0]);
}
// sorted, de-duplicated station list with a maximum gap
function stations(keys, z0, z1, maxGap) {
  const a = keys.filter((z) => z >= z0 - 1e-6 && z <= z1 + 1e-6).concat([z0, z1]).sort((p, q) => p - q), out = [];
  for (const z of a) if (!out.length || z - out[out.length - 1] > 0.0015) out.push(z);
  const res = [out[0]];
  for (let i = 1; i < out.length; i++) { const g = out[i] - out[i - 1], k = Math.ceil(g / maxGap - 1e-6); for (let j = 1; j <= k; j++) res.push(out[i - 1] + g * j / k); }
  return res;
}
function archKeys(zw, ra, n) { const k = [zw - ra - 0.003, zw + ra + 0.003]; for (let i = 0; i <= n; i++) k.push(zw + ra * Math.cos(i / n * Math.PI) * 0.9995); return k; }
function roundKeys(zEnd, rc, dir, n) { const k = []; for (let i = 0; i <= n; i++) k.push(zEnd - dir * rc * (1 - Math.sin(i / n * Math.PI / 2))); return k; }
// wheel housing: dark tub behind the arch opening + a rolled lip on the body side
function wheelWell(body, sec, zw, wr, ra, depth, lod, lipM, yb = 0.2) {
  const seg = lod ? 5 : 12;
  for (const s of [1, -1]) {
    const xo = (a) => { const z = zw + ra * Math.cos(a), y = wr + ra * Math.sin(a), p = sec(z); return p.sx(clamp(y, p.yLow, p.yC)); };
    let wmin = 9; for (let i = 0; i <= seg; i++) wmin = Math.min(wmin, xo(i / seg * Math.PI));
    const x1 = wmin - 0.02, x0 = x1 - depth, rr = ra + 0.004;
    { // legs below the axle line and the lower back wall
      const a = [s * x1, yb, 0], b = [s * x1, wr, 0], c = [s * x0, wr, 0], d = [s * x0, yb, 0], at = (p, z) => [p[0], p[1], z];
      for (const e of [1, -1]) { const z = zw + e * rr, nn = [0, 0, -e]; if (s * e > 0) body.quad(at(a, z), at(b, z), at(c, z), at(d, z), nn, nn, nn, nn, WELL); else body.quad(at(d, z), at(c, z), at(b, z), at(a, z), nn, nn, nn, nn, WELL); }
      const nn = [s, 0, 0], p0 = [s * x0, yb, zw - rr], p1 = [s * x0, wr, zw - rr], p2 = [s * x0, wr, zw + rr], p3 = [s * x0, yb, zw + rr]; if (s > 0) body.quad(p0, p3, p2, p1, nn, nn, nn, nn, WELL); else body.quad(p0, p1, p2, p3, nn, nn, nn, nn, WELL);
    }
    for (let i = 0; i < seg; i++) {
      const a0 = i / seg * Math.PI, a1 = (i + 1) / seg * Math.PI, c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      const A = [s * x1, wr + rr * s0, zw + rr * c0], B = [s * x1, wr + rr * s1, zw + rr * c1], C = [s * x0, wr + rr * s1, zw + rr * c1], D = [s * x0, wr + rr * s0, zw + rr * c0];
      const n0 = [0, -s0, -c0], n1 = [0, -s1, -c1];
      if (s > 0) body.quad(A, D, C, B, n0, n0, n1, n1, WELL); else body.quad(A, B, C, D, n0, n1, n1, n0, WELL);
      const E = [s * x0, wr, zw]; const nn = [s, 0, 0]; if (s > 0) body.tri(E, C, D, nn, nn, nn, WELL); else body.tri(E, D, C, nn, nn, nn, WELL);
      if (!lod && lipM) { // lip
        const p0 = [s * (xo(a0) + 0.012), wr + ra * s0, zw + ra * c0], p1 = [s * (xo(a1) + 0.012), wr + ra * s1, zw + ra * c1], ri = ra - 0.035, q0 = [s * (xo(a0) - 0.02), wr + ri * s0, zw + ri * c0], q1 = [s * (xo(a1) - 0.02), wr + ri * s1, zw + ri * c1];
        const nl0 = norm([s * 0.8, -s0 * 0.6, -c0 * 0.6]), nl1 = norm([s * 0.8, -s1 * 0.6, -c1 * 0.6]);
        if (s > 0) body.quad(p0, q0, q1, p1, nl0, nl0, nl1, nl1, lipM); else body.quad(p0, p1, q1, q0, nl0, nl1, nl1, nl0, lipM);
      }
    }
  }
}
function seat(body, x, y, z, m, w = 0.5, rec = 0.22) {
  body.box(w, 0.13, 0.5, x, y - 0.07, z + 0.06, m);
  body.box(w - 0.03, 0.6, 0.11, x, y + 0.26, z - 0.2 - Math.sin(rec) * 0.26, m, -rec);
  body.box(0.24, 0.17, 0.09, x, y + 0.63, z - 0.24 - Math.sin(rec) * 0.6, m, -rec);
}
function steeringWheel(body, x, y, z) {
  const g = new THREE.TorusGeometry(0.175, 0.02, 5, 14); body.add(g, TRIM, body.xf(x, y, z, 0.42, 0, 0));
  body.bar(x, y, z, x, y - 0.06, z + 0.22, 0.05, TRIM); body.box(0.3, 0.035, 0.03, x, y, z, TRIM, 0.42);
}
function lightBar(body, x, y, z, w, out) {
  body.box(w, 0.045, 0.3, x, y, z, M(0x16171a, 0.5)); body.box(w * 0.2, 0.09, 0.26, x, y + 0.06, z, M(0xd8dce0, 1, 11));
  for (const s of [1, -1]) { const g = new THREE.BoxGeometry(w * 0.38, 0.1, 0.27); body.add(g, M(s > 0 ? 0x7a1010 : 0x10247a, 1, s > 0 ? 9 : 10), body.xf(x + s * w * 0.3, y + 0.065, z)); out.push([x + s * w * 0.3, y + 0.1, z, s > 0 ? 9 : 10]); }
  for (const s of [1, -1]) body.box(0.05, 0.06, 0.24, x + s * w * 0.42, y - 0.04, z, M(0x16171a, 0.5));
}

// ------------------------------------------------------------------ cars
const ST = { rcF: 0.22, rxF: 0.18, dnF: 0.06, upF: 0.04, rcR: 0.2, rxR: 0.16, dnR: 0.05, upR: 0.06, taperF: 0.05, taperR: 0.05, flareF: 0, flareR: 0, waist: 0, hoodArc: 0.025, deckArc: 0.012, crown: 0.028, ft: 0.05, fenderW: 0.42, rHood: 0.1, rBelt: 0.05, ledge: 0.085, tuck: 0.06, lean: 0.03, chin: 0.03, kick: 0.07, beltRise: 0, tumble: 0.16, rRoof: 0.1, roofCrown: 0.03, ghTaperF: 0.02, ghTaperR: 0.07, bowW: 0.13, bowR: 0.08, doors: 4, bpillar: true, cp: 0.34, ap: 0.08, crease: 0.014, head: 'rect', tailStyle: 'rect', grille: 'slot', rim: 1, int: 0x1b1c20, archGap: 0.07, exhaust: 1, privacy: 0 };

function carGeo(s, lod) {
  const st = { ...ST, ...(s.st || {}) }, hl = s.L / 2, W2 = s.W / 2, yb = s.gc + 0.04, wr = s.wr, ra = wr + st.archGap;
  const xf = s.wb / 2 + (s.axle || 0), xr = -s.wb / 2 + (s.axle || 0), roof = s.H - 0.03, belt = s.belt, cowl = s.cowl, deck = s.deck, zWT = cowl - s.wind, zRT = deck + s.rear;
  const beltAt = (z) => belt + st.beltRise * c01((cowl - z) / (cowl - deck)), beltR = belt + st.beltRise, hFull = roof - (belt + beltR) / 2;
  const body = new Soup(), glass = lod ? null : new Soup();
  const bedZ0 = -hl + 0.09, bedZ1 = deck - 0.08;
  const endF = (z) => { const t = (z - (hl - st.rcF)) / st.rcF; return t > 0 ? 1 - Math.sqrt(Math.max(0, 1 - t * t)) : 0; };
  const endR = (z) => { const t = (-hl + st.rcR - z) / st.rcR; return t > 0 ? 1 - Math.sqrt(Math.max(0, 1 - t * t)) : 0; };
  const wAt = (z) => W2 - st.taperF * Math.pow(c01((z - xf) / (hl - st.rcF - xf)), 2) - st.taperR * Math.pow(c01((xr - z) / (xr + hl - st.rcR)), 2) - st.rxF * endF(z) - st.rxR * endR(z)
    + st.flareF * Math.exp(-Math.pow((z - xf) / (ra * 1.15), 2)) + st.flareR * Math.exp(-Math.pow((z - xr) / (ra * 1.2), 2)) - st.waist * Math.exp(-Math.pow((z - (cowl + deck) / 2) / 0.7, 2)) - Math.max(st.flareF, st.flareR);
  const HAt = (z) => {
    if (z >= cowl) { const t = c01((z - cowl) / (hl - st.rcF - cowl)); return belt + (s.nose - belt) * t + st.hoodArc * Math.sin(Math.PI * t) - st.dnF * endF(z); }
    if (z >= deck) return beltAt(z);
    const t = c01((deck - z) / (deck + hl - st.rcR)); return beltR + (s.tail - beltR) * t + st.deckArc * Math.sin(Math.PI * t) - st.dnR * endR(z);
  };
  const ghIn = (z) => st.ledge + st.ghTaperF * Math.pow(c01((z - zWT) / s.wind), 2) + st.ghTaperR * Math.pow(c01((zRT - z) / s.rear), 2);
  const fender = (z, zw) => { const d = z - zw, R = ra + st.ft; return Math.abs(d) < R ? wr + Math.sqrt(R * R - d * d) : 0; };
  const smax = (a, b, k) => { const h = c01(0.5 + 0.5 * (a - b) / k); return lerp(b, a, h) + k * h * (1 - h); };
  const sec = (z) => {
    const kf = endF(z), kr = endR(z), w = wAt(z), H = HAt(z), inCab = z > deck && z < cowl, inBed = s.bed && z > bedZ0 && z < bedZ1;
    const crown = inCab || inBed ? 0 : st.crown * (z >= cowl ? smooth((z - cowl) / 0.3) : smooth((deck - z) / 0.3));
    let ySh = smax(H - crown, Math.max(fender(z, xf), fender(z, xr)) - (st.dnF * kf + st.dnR * kr), 0.04);
    let base = yb + (z > xf + ra ? st.chin * Math.pow(c01((z - xf - ra) / (hl - xf - ra)), 1.5) : 0) + (z < xr - ra ? st.kick * Math.pow(c01((xr - ra - z) / (xr - ra + hl)), 1.5) : 0) + st.upF * kf + st.upR * kr;
    let yLow = base; for (const zw of [xf, xr]) { const d = Math.abs(z - zw); if (d < ra) yLow = Math.max(yLow, wr + Math.sqrt(ra * ra - d * d)); }
    if (ySh < yLow + 0.03) ySh = yLow + 0.03;
    let r = inCab || inBed ? st.rBelt : lerp(st.rBelt, st.rHood, z >= cowl ? smooth((z - cowl) / 0.35) : smooth((deck - z) / 0.35) * 0.8);
    r = Math.max(0.012, Math.min(r, ySh - yLow - 0.012, w * 0.4));
    const yC = ySh - r, yT = base + 0.3, yL = yb + (belt - yb) * 0.5, yCr = beltAt(z) - 0.215;
    const sx = (y) => w - (y < yT ? st.tuck * Math.pow((yT - y) / (yT - base + 1e-6), 2) : 0) - (y > yL ? st.lean * Math.pow((y - yL) / Math.max(0.05, belt - yL), 2) : 0) - st.crease * smooth((y - yCr) / 0.03);
    const cx = sx(yC) - r, xa = Math.max(0, cx - st.fenderW);
    const bulge = s.scoop && !lod ? (x) => 0.045 * smooth((0.3 - Math.abs(x)) / 0.08) * smooth((z - cowl - 0.05) / 0.25) * smooth((hl - st.rcF - 0.25 - z) / 0.3) : null;
    const ty = (x) => H + (ySh - H) * smooth((Math.abs(x) - xa) / Math.max(0.01, cx - xa)) + (bulge ? bulge(x) : 0);
    const xin = lod ? 0 : inCab ? Math.min(w - ghIn(z), cx - 0.004) : inBed ? cx - 0.045 : 0;
    return { z, w, H, ySh, yLow, yC, r, sx, ty, xin, cx, base, ys: lod ? [-9, yb + 0.115, yCr + 0.015, 9] : [-9, yb + 0.115, yb + (belt - yb) * 0.42, yCr, yCr + 0.03, 9] };
  };
  // greenhouse
  const gwAt = (z) => wAt(z) - ghIn(z);
  const RAt = (z) => { const b = beltAt(z); if (z >= zWT) { const t = c01((cowl - z) / s.wind); return b + (roof - b) * (1 - Math.pow(1 - t, 1.3)); } if (z > zRT) return roof + 0.012 * Math.sin(Math.PI * (z - zRT) / (zWT - zRT)); const t = c01((z - deck) / s.rear); return b + (roof - b) * (1 - Math.pow(1 - t, st.engineCover ? 1.05 : 1.22)); };
  const gsec = (z) => {
    const b = beltAt(z), Rz = RAt(z), h = Math.max(0, Rz - b), gw = gwAt(z), slim = 0.42 + 0.58 * smooth(1 - (z - zWT) / (s.wind * 0.8)) * (st.cp > 0.3 ? 1 : smooth(1 - (zRT - z) / (s.rear * 0.8)) * 0.5 + 0.5);
    const r = Math.max(0.004, Math.min(st.rRoof * slim, h * 0.45)), cd = st.roofCrown * h / hFull, ySh = Math.max(b + 0.006, Rz - cd), yC = Math.max(b + 0.002, ySh - r);
    const sx = (y) => gw - st.tumble * (y - b) / hFull, cx = sx(yC) - r;
    const tW = c01((z - zWT) / s.wind), tR = c01((zRT - z) / s.rear), bw = st.bowW * Math.sin(tW * Math.PI / 2) - st.bowR * Math.sin(tR * Math.PI / 2);
    return { z, yLow: b, yC, r, sx, ty: (x) => Rz + (ySh - Rz) * smooth(Math.abs(x) / Math.max(0.01, cx)), xin: 0, cx, bow: (x) => bw * (1 - Math.pow(Math.abs(x) / Math.max(0.01, cx), 2)), ys: [-9, b + 0.028, 9], gw, h };
  };
  // door layout
  const zD0 = Math.min(cowl - 0.03, xf - ra - 0.07), zD2 = Math.max(deck + 0.1, xr + ra + 0.05), zB = st.doors === 4 ? zD0 - (zD0 - zD2) * 0.52 : Math.max(zD2, zD0 - 1.3), zCp = deck + st.cp, zAp = cowl - st.ap;
  // ---- lower body
  const bz = stations([...archKeys(xf, ra, lod ? 4 : 12), ...archKeys(xr, ra, lod ? 4 : 12), ...roundKeys(hl, st.rcF, 1, lod ? 2 : 5), ...roundKeys(-hl, st.rcR, -1, lod ? 2 : 5), cowl - 0.002, cowl + 0.002, deck - 0.002, deck + 0.002, ...(s.bed ? [bedZ0 - 0.002, bedZ0 + 0.002, bedZ1 - 0.002, bedZ1 + 0.002] : []), ...(s.police ? [zD0, zD2] : [])], -hl, hl, lod ? 0.75 : 0.2);
  const shB = buildShell(bz, sec, lod ? 2 : 4, lod ? 2 : 5);
  const ROCK = st.cladding ? CLAD : M(0x101113, 0.3), COP = M(0x0c0d10, 0.95);
  emitShell(shB, (reg, k, zm) => {
    if (s.police && (zm > zD0 || zm < zD2)) return reg === 0 && k === 0 ? ROCK : COP;
    if (reg === 0 && k === 0) return ROCK;
    if (st.cladding && reg === 0 && k === 1 && (Math.abs(zm - xf) < ra + 0.16 || Math.abs(zm - xr) < ra + 0.16)) return CLAD;
    return PAINT;
  }, body, glass, { capF: s.police ? COP : PAINT, capR: s.police ? COP : PAINT, liner: lod ? null : [s.bed ? bedZ0 : deck, cowl], linerM: LINER });
  wheelWell(body, sec, xf, wr, ra, 0.42, lod, st.cladding ? CLAD : DARK, yb); wheelWell(body, sec, xr, wr, ra, 0.42, lod, st.cladding ? CLAD : DARK, yb);
  body.box(s.W - 0.16, 0.05, s.L - 0.5, 0, yb + 0.045, 0, WELL);
  // ---- greenhouse
  const gz = stations([zWT, zRT, zCp, zAp, ...(st.bpillar && !lod ? [zB - 0.045, zB + 0.045] : []), ...(st.quarterGlass && !lod ? [zD2 - 0.04, zD2 + 0.04] : [])], deck, cowl, lod ? 0.6 : 0.17);
  const shG = buildShell(gz, gsec, lod ? 2 : 3, lod ? 2 : 4);
  const roofM = s.police ? PAINT : PAINT, PILLAR = M(0x0c0c0e, 0.8), BELTTRIM = st.chrome ? CHROME : M(0x0c0c0e, 0.5), GL = st.privacy ? { ...GLASS, pm: st.privacy } : GLASS;
  const sun = st.sunroof && !lod ? [zWT - 0.18, zWT - 0.85] : null;
  emitShell(shG, (reg, k, zm, ym, xm) => {
    if (reg === 1) return roofM;
    if (reg === 2) { if (zm < zWT && zm > zRT) return roofM; if (zm >= zWT) return GLASS; if (st.rearFrame && k === 0 && !lod) return roofM; return st.engineCover ? (xm < 0.42 ? GL : roofM) : GL; }
    if (k === 0) return BELTTRIM;
    if (zm > zAp || zm < zCp) return roofM;
    if (st.bpillar && !lod && Math.abs(zm - zB) < 0.045) return PILLAR;
    if (st.quarterGlass && !lod && Math.abs(zm - zD2) < 0.04) return PILLAR;
    return zm < zB ? GL : GLASS;
  }, body, glass, { liner: lod ? null : [deck, cowl], linerM: LINER, glassAs: M(0x0a1016, 1) });
  // lamp anchor points for glow sprites
  const tipF = sec(hl), tipR = sec(-hl), wF = tipF.sx((tipF.yLow + tipF.yC) / 2), wR = tipR.sx((tipR.yLow + tipR.yC) / 2);
  const fy1 = tipF.yC + tipF.r * 0.55, fy0 = tipF.yLow, ry1 = tipR.yC + tipR.r * 0.5, ry0 = tipR.yLow, zf = hl + 0.004, zr = -hl - 0.004;
  const capQ = (x0, x1, y0, y1, z, m, dz = 0) => { const zz = z + Math.sign(z) * dz; if (z > 0) body.flat([x0, y0, zz], [x0, y1, zz], [x1, y1, zz], [x1, y0, zz], m); else body.flat([x1, y0, zz], [x1, y1, zz], [x0, y1, zz], [x0, y0, zz], m); };
  const capBoth = (xa, xb, y0, y1, z, mf, dz) => { for (const sd of [1, -1]) { const a = sd * xa, b = sd * xb; capQ(Math.max(a, b), Math.min(a, b), y0, y1, z, typeof mf === 'function' ? mf(sd) : mf, dz); } };
  // ---- front end
  let hy0, hy1, hw = 0.34, wrap = st.rcF * 0.9;
  const fh = fy1 - fy0;
  if (st.head === 'slim') { hy1 = fy1 - 0.03; hy0 = hy1 - 0.075; hw = 0.46; } else if (st.head === 'slit') { hy1 = fy1 + 0.02; hy0 = hy1 - 0.06; hw = 0.3; wrap = st.rcF * 0.7; } else if (st.head === 'tall') { hy1 = fy1 - 0.02; hy0 = hy1 - 0.2; hw = 0.3; } else if (st.head === 'slant') { hy1 = fy1 + 0.01; hy0 = hy1 - 0.1; hw = 0.3; } else if (st.head === 'quad' || st.head === 'round') { hy1 = fy1 - 0.03; hy0 = hy1 - 0.2; hw = 0.4; } else { hy1 = fy1 - 0.02; hy0 = hy1 - 0.13; }
  const hym = (hy0 + hy1) / 2, headPts = [], tailPts = [], barPts = [];
  if (st.head === 'quad') { // twin round lamps set in a full-width grille
    capQ(wF - 0.03, -(wF - 0.03), hy0 - 0.02, hy1 + 0.02, zf, M(0x070708, 0.1));
    for (const sd of [1, -1]) for (const k of [0, 1]) { const x = sd * (wF - 0.15 - k * 0.2); body.cyl(0.082, 0.082, 0.03, x, hym, hl + 0.012, CHROME, 'z', 12); body.cyl(0.068, 0.068, 0.034, x, hym, hl + 0.014, L_HEAD(sd), 'z', 12); }
    if (!lod) for (let k = 0; k < 6; k++) body.box((wF - 0.56) * 2, 0.012, 0.012, 0, hy0 + 0.015 + k * 0.034, hl + 0.01, M(0x2a2c30, 0.6));
  } else if (st.head === 'round') {
    for (const sd of [1, -1]) { const x = sd * (wF - 0.15); body.cyl(0.115, 0.115, 0.03, x, hym, hl + 0.006, CHROME, 'z', 14); body.cyl(0.098, 0.098, 0.034, x, hym, hl + 0.008, L_HEAD(sd), 'z', 14); }
    if (!lod) sidePatch(body, sec, hl - wrap, hl - 0.01, hym - 0.035, hym + 0.035, L_IND, { off: 0.005, nz: 3, ny: 1 });
  } else {
    const slant = st.head === 'slant' || st.head === 'slit' ? 0.05 : 0;
    for (const sd of [1, -1]) { const xo = sd * (wF + 0.002), xi = sd * (wF - hw); const m = L_HEAD(sd); if (sd > 0) body.flat([xo, hy0, zf], [xo, hy1, zf], [xi, hy1 - slant, zf], [xi, hy0 - slant * 0.4, zf], m); else body.flat([xi, hy0 - slant * 0.4, zf], [xi, hy1 - slant, zf], [xo, hy1, zf], [xo, hy0, zf], m); }
    sidePatch(body, sec, hl - wrap, hl, hy0, hy1, L_HEAD, { off: 0.005, nz: lod ? 1 : 4, ny: 1 });
    if (!lod) { const bz = M(0x09090b, 0.6); capBoth(wF + 0.002, wF - hw - 0.018, hy0 - 0.016 - slant * 0.4, hy1 + 0.014, zf, bz, -0.0015); sidePatch(body, sec, hl - wrap - 0.115, hl, hy0 - 0.016, hy1 + 0.014, bz, { off: 0.003, nz: 5, ny: 1 }); }
    if (!lod) sidePatch(body, sec, hl - wrap - 0.1, hl - wrap, hy0 + (hy1 - hy0) * 0.25, hy1, L_IND, { off: 0.005, nz: 2, ny: 1 });
  }
  for (const sd of [1, -1]) headPts.push([sd * (wF - Math.min(hw, 0.3) * 0.5), hym, hl + 0.03]);
  if (!lod) {
    const gM = M(0x060607, 0.1), barM = st.chrome || st.chromeBumper ? CHROME : M(0x2c2e32, 0.6);
    if (st.grille === 'slot') { capQ(wF - hw - 0.05, -(wF - hw - 0.05), hym - 0.04, hym + 0.04, zf, gM); body.box((wF - hw - 0.08) * 2, 0.014, 0.014, 0, hym, hl + 0.008, barM); capQ(wF * 0.62, -wF * 0.62, fy0 + 0.05, fy0 + 0.05 + fh * 0.2, zf, gM); }
    else if (st.grille === 'bar') { const gw = wF - hw - 0.04; capQ(gw, -gw, hy0 - 0.03, hy1 + 0.01, zf, gM); for (let k = 0; k < 4; k++) body.box(gw * 2 - 0.04, 0.016, 0.014, 0, hy0 - 0.01 + k * (hy1 - hy0 + 0.02) / 3.4, hl + 0.008, barM); capQ(wF * 0.6, -wF * 0.6, fy0 + 0.05, fy0 + 0.05 + fh * 0.18, zf, gM); }
    else if (st.grille === 'tall') { const gw = 0.4, g0 = fy0 + fh * 0.3, g1 = fy1 + 0.0; capQ(gw, -gw, g0, g1, zf, gM, 0.01); for (const sd of [1, -1]) body.box(0.03, g1 - g0 + 0.03, 0.03, sd * gw, (g0 + g1) / 2, hl + 0.014, CHROME); body.box(gw * 2 + 0.03, 0.03, 0.03, 0, g1 + 0.005, hl + 0.014, CHROME); body.box(gw * 2 + 0.03, 0.03, 0.03, 0, g0, hl + 0.014, CHROME); for (let k = 1; k < 7; k++) body.box(gw * 2, 0.01, 0.012, 0, g0 + (g1 - g0) * k / 7, hl + 0.016, CHROME); capBoth(wF * 0.9, wF * 0.5, fy0 + 0.05, fy0 + 0.05 + fh * 0.14, zf, gM); }
    else if (st.grille === 'truck') { const gw = wF - hw - 0.03, g0 = fy0 + fh * 0.34, g1 = fy1 - 0.01; capQ(gw, -gw, g0, g1, zf, gM, 0.006); const fm = s.police || s.id === 'warden' ? M(0x1a1b1e, 0.5) : CHROME; body.box(gw * 2 + 0.04, 0.04, 0.03, 0, g1, hl + 0.014, fm); body.box(gw * 2 + 0.04, 0.04, 0.03, 0, g0, hl + 0.014, fm); for (let k = 1; k < 4; k++) body.box(gw * 2, 0.03, 0.02, 0, g0 + (g1 - g0) * k / 4, hl + 0.016, fm); for (const sd of [1, -1]) body.box(0.035, g1 - g0, 0.03, sd * gw, (g0 + g1) / 2, hl + 0.014, fm); }
    else if (st.grille === 'mouth') { capQ(wF * 0.62, -wF * 0.62, fy0 + 0.03, fy0 + 0.03 + fh * 0.42, zf, gM); body.box(wF * 1.2, 0.012, 0.012, 0, fy0 + 0.03 + fh * 0.21, hl + 0.008, M(0x2c2e32, 0.6)); capBoth(wF * 0.98, wF * 0.72, fy0 + 0.04, fy0 + 0.04 + fh * 0.26, zf, gM); }
    else if (st.grille === 'smile') { capQ(wF * 0.5, -wF * 0.5, fy0 + 0.04, fy0 + 0.04 + fh * 0.22, zf, gM); capQ(0.2, -0.2, hym - 0.02, hym + 0.02, zf, gM); }
    else if (st.grille === 'none') { capBoth(wF * 0.98, wF * 0.42, fy0 + 0.02, fy0 + 0.02 + fh * 0.5, zf, gM); capQ(wF * 0.3, -wF * 0.3, fy0 + 0.02, fy0 + 0.02 + fh * 0.2, zf, gM); }
    if (st.valance) { sidePatch(body, sec, hl - st.rcF, hl, fy0, fy0 + 0.07, TRIM, { nz: 4, ny: 1 }); capQ(wF, -wF, fy0, fy0 + 0.07, zf, TRIM, 0.002); }
    if (!st.chromeBumper) { const yc = fy0 + fh * 0.36, sl = M(0x050506, 0.1); sidePatch(body, sec, Math.max(xf + ra + 0.02, hl - st.rcF - 0.3), hl, yc - 0.005, yc + 0.005, sl, { nz: 5, ny: 1, off: 0.003 }); capQ(wF, -wF, yc - 0.005, yc + 0.005, zf, sl, -0.001);
      const yr = ry0 + (ry1 - ry0) * 0.34; sidePatch(body, sec, -hl, Math.min(xr - ra - 0.02, -hl + st.rcR + 0.3), yr - 0.005, yr + 0.005, sl, { nz: 5, ny: 1, off: 0.003 }); capQ(wR, -wR, yr - 0.005, yr + 0.005, zr, sl, -0.001); }
    if (st.chromeBumper) { body.box(wF * 2 + 0.06, 0.1, 0.09, 0, fy0 + fh * 0.2, hl + 0.03, CHROME); for (const sd of [1, -1]) body.box(0.09, 0.1, st.rcF + 0.12, sd * (wF + st.rxF * 0.55), fy0 + fh * 0.2, hl - st.rcF * 0.5 - 0.02, CHROME, 0, sd * 0.25); }
    if (st.splitter) body.box(wF * 2 + 0.1, 0.025, 0.16, 0, fy0 + 0.0, hl - 0.02, M(0x0a0a0b, 0.5));
    if (st.pushbar) { const pm = M(0x121316, 0.55); for (const sd of [1, -1]) { body.box(0.06, 0.42, 0.06, sd * 0.36, fy0 + 0.26, hl + 0.11, pm); body.bar(sd * 0.36, fy0 + 0.12, hl + 0.1, sd * 0.36, fy0 + 0.1, hl - 0.05, 0.05, pm); } body.box(0.84, 0.06, 0.06, 0, fy0 + 0.44, hl + 0.11, pm); body.box(0.84, 0.06, 0.06, 0, fy0 + 0.2, hl + 0.11, pm); }
    if (st.bullbar) { const pm = M(0x0c0d0f, 0.5); for (const sd of [1, -1]) { body.rod(sd * 0.42, fy0 + 0.04, hl + 0.1, sd * 0.42, fy1 - 0.02, hl + 0.12, 0.032, pm); body.rod(sd * 0.42, fy1 - 0.02, hl + 0.12, sd * (wF - 0.04), fy1 - 0.08, hl + 0.05, 0.028, pm); body.rod(sd * 0.42, fy0 + 0.04, hl + 0.1, sd * 0.42, fy0 + 0.04, hl - 0.06, 0.03, pm); } body.rod(-0.42, fy1 - 0.02, hl + 0.12, 0.42, fy1 - 0.02, hl + 0.12, 0.032, pm); body.rod(-0.42, fy0 + fh * 0.45, hl + 0.11, 0.42, fy0 + fh * 0.45, hl + 0.11, 0.028, pm); body.box(0.9, 0.16, 0.03, 0, fy0 + 0.1, hl + 0.09, pm); }
    // hood shut lines, cowl panel, wipers
    const hx = sec(cowl + 0.3).cx - 0.07, sl = M(0x050506, 0.1);
    topPatch(body, sec, cowl + 0.06, hl - st.rcF - 0.03, hx, hx + 0.012, sl, { nx: 1, off: 0.003 }); topPatch(body, sec, cowl + 0.06, hl - st.rcF - 0.03, -hx - 0.012, -hx, sl, { nx: 1, off: 0.003 });
    topPatch(body, sec, hl - st.rcF - 0.04, hl - st.rcF - 0.028, -hx, hx, sl, { nz: 1, nx: 6, off: 0.003 });
    topPatch(body, sec, cowl + 0.004, cowl + 0.085, -hx - 0.04, hx + 0.04, M(0x0a0a0b, 0.2), { nz: 1, nx: 6, off: 0.004 });
    for (const [a, b] of [[0.06, 0.62], [-0.52, 0.02]]) topPatch(body, gsec, cowl - 0.085, cowl - 0.06, Math.min(a, b), Math.max(a, b), M(0x060607, 0.2), { nz: 1, nx: 4, off: 0.012 });
    if (s.scoop) { const z1 = hl - st.rcF - 0.28; body.box(0.5, 0.04, 0.02, 0, sec(z1).H + 0.035, z1 + 0.02, M(0x040405, 0.05)); }
    if (st.stripes) for (const sd of [1, -1]) { const m = M(st.stripes, 0.9), a = sd * 0.06, b = sd * 0.3, x0 = Math.min(a, b), x1 = Math.max(a, b); topPatch(body, sec, cowl + 0.01, hl - st.rcF * 0.6, x0, x1, m, { nx: 2, off: 0.004 }); topPatch(body, gsec, zRT + 0.02, zWT - 0.02, x0, x1, m, { nx: 1, off: 0.004 }); topPatch(body, sec, -hl + st.rcR * 0.6, deck - 0.01, x0, x1, m, { nx: 2, off: 0.004 }); capQ(x1, x0, fy0 + fh * 0.36, fy1 - 0.24, zf, m, 0.001); }
    if (st.vent) for (const sd of [1, -1]) { const zz = (cowl + hl - st.rcF) / 2; topPatch(body, sec, zz - 0.22, zz + 0.1, sd > 0 ? 0.34 : -0.52, sd > 0 ? 0.52 : -0.34, M(0x050506, 0.1), { off: 0.004, nx: 1 }); }
  }
  // ---- rear end
  let ty0, ty1, tw = 0.36, wrapR = st.rcR * 0.9; const rh = ry1 - ry0;
  if (st.tailStyle === 'slim') { ty1 = ry1 - 0.04; ty0 = ty1 - 0.07; tw = 0.6; } else if (st.tailStyle === 'bar') { ty1 = ry1 - 0.05; ty0 = ty1 - 0.045; tw = wR - 0.02; } else if (st.tailStyle === 'tall') { ty1 = ry1 + 0.04; ty0 = ty1 - 0.34; tw = 0.14; wrapR = Math.max(wrapR, 0.1); } else if (st.tailStyle === 'triple') { ty1 = ry1 - 0.05; ty0 = ty1 - 0.13; tw = 0.62; } else if (st.tailStyle === 'round') { ty1 = ry1 - 0.04; ty0 = ty1 - 0.15; tw = 0.4; } else { ty1 = ry1 - 0.04; ty0 = ty1 - 0.14; tw = 0.4; }
  const tym = (ty0 + ty1) / 2;
  if (st.tailStyle === 'round') { for (const sd of [1, -1]) for (const k of [0, 1]) { const x = sd * (wR - 0.14 - k * 0.19); body.cyl(0.08, 0.08, 0.03, x, tym, -hl - 0.01, M(0x101113, 0.6), 'z', 12); body.cyl(0.066, 0.066, 0.034, x, tym, -hl - 0.012, k ? L_BRAKE : L_TAIL(sd), 'z', 12); } }
  else if (st.tailStyle === 'triple') { capQ(wR - 0.02, -(wR - 0.02), ty0 - 0.02, ty1 + 0.02, zr, M(0x08080a, 0.5)); for (const sd of [1, -1]) for (let k = 0; k < 3; k++) { const xo = sd * (wR - 0.06 - k * 0.2), xi = xo - sd * 0.17; capQ(Math.max(xo, xi), Math.min(xo, xi), ty0, ty1, zr, k === 2 ? L_IND(sd) : L_TAIL(sd), 0.006); } }
  else { capBoth(wR + 0.002, wR - tw, ty0, ty1, zr, L_TAIL, 0.001); sidePatch(body, sec, -hl, -hl + wrapR, ty0, ty1, L_TAIL, { off: 0.005, nz: lod ? 1 : 3, ny: 1 }); if (!lod && st.tailStyle !== 'bar') { capBoth(wR - tw * 0.55, wR - tw, ty0, ty0 + (ty1 - ty0) * 0.45, zr, L_REV, 0.004); if (st.tailStyle === 'tall') sidePatch(body, sec, -hl, -hl + wrapR, ty0, ty0 + 0.08, L_IND, { off: 0.007, nz: 2, ny: 1 }); else capBoth(wR - tw * 0.55, wR - tw, ty0 + (ty1 - ty0) * 0.55, ty1, zr, L_IND, 0.004); } }
  for (const sd of [1, -1]) tailPts.push([sd * (wR - Math.min(tw, 0.3) * 0.5), tym, -hl - 0.03]);
  if (!lod) {
    const py = ry0 + rh * (st.tailStyle === 'bar' ? 0.28 : 0.36); capQ(0.2, -0.2, py - 0.07, py + 0.07, zr, M(0x0a0a0b, 0.3), 0.004); capQ(0.165, -0.165, py - 0.052, py + 0.052, zr, M(0xd0d0c4, 0.4, 12), 0.007);
    if (st.valance || st.diffuser) { sidePatch(body, sec, -hl, -hl + st.rcR, ry0, ry0 + 0.09, TRIM, { nz: 3, ny: 1 }); capQ(wR, -wR, ry0, ry0 + (st.diffuser ? 0.2 : 0.09), zr, st.diffuser ? M(0x08080a, 0.3) : TRIM, 0.002); }
    if (st.diffuser) for (let k = -3; k <= 3; k++) body.box(0.02, 0.14, 0.2, k * 0.2, ry0 + 0.08, -hl + 0.06, M(0x0a0a0b, 0.4));
    if (st.chromeBumper) { body.box(wR * 2 + 0.06, 0.1, 0.09, 0, ry0 + rh * 0.24, -hl - 0.03, CHROME); for (const sd of [1, -1]) body.box(0.09, 0.1, st.rcR + 0.12, sd * (wR + st.rxR * 0.55), ry0 + rh * 0.24, -hl + st.rcR * 0.5 + 0.02, CHROME, 0, -sd * 0.25); }
    const ex = st.exhaust, exM = STEEL; if (ex === 4) { for (const sd of [1, -1]) for (const k of [0, 1]) { body.cyl(0.05, 0.05, 0.12, sd * (0.14 + k * 0.13), ry0 + rh * 0.42, -hl + 0.02, exM, 'z', 10, true); body.cyl(0.042, 0.042, 0.02, sd * (0.14 + k * 0.13), ry0 + rh * 0.42, -hl + 0.05, WELL, 'z', 8); } }
    else for (const sd of ex === 2 ? [1, -1] : [1]) { body.cyl(0.045, 0.045, 0.16, sd * (wR - 0.3), ry0 + 0.02, -hl + 0.04, exM, 'z', 10, true); body.cyl(0.038, 0.038, 0.02, sd * (wR - 0.3), ry0 + 0.02, -hl + 0.06, WELL, 'z', 8); }
    if (!s.bed && !st.engineCover) { const dx = sec(deck - 0.25).cx - 0.06, sl = M(0x050506, 0.1), z0 = -hl + st.rcR + 0.02; if (deck - z0 > 0.3) { topPatch(body, sec, z0, deck - 0.04, dx, dx + 0.012, sl, { nx: 1, off: 0.003 }); topPatch(body, sec, z0, deck - 0.04, -dx - 0.012, -dx, sl, { nx: 1, off: 0.003 }); } }
    if (st.duck) { const z0 = -hl + st.rcR * 0.4, p = sec(z0 + 0.1); body.box(p.cx * 2 + 0.06, st.duck, 0.2, 0, p.H + st.duck * 0.35, z0 + 0.1, PAINT, 0.28); }
    if (st.wing) { const zz = -hl + 0.2, yy = s.tail + 0.2; body.box(s.W - 0.24, 0.03, 0.32, 0, yy, zz, PAINT, 0.1); for (const sd of [1, -1]) { body.box(0.03, 0.2, 0.2, sd * 0.62, yy - 0.1, zz + 0.02, M(0x0a0a0b, 0.6)); body.box(0.025, 0.11, 0.36, sd * (W2 - 0.12), yy - 0.02, zz, PAINT); } }
    if (st.roofSpoiler) topPatch(body, gsec, zRT - 0.04, zRT + 0.1, -gsec(zRT).cx, gsec(zRT).cx, PAINT, { nz: 1, nx: 4, off: 0.03 });
    if (!s.bed) topPatch(body, gsec, zRT - 0.075, zRT - 0.045, -0.2, 0.2, L_BRAKE, { nz: 1, nx: 2, off: 0.007 }); else topPatch(body, gsec, zRT + 0.02, zRT + 0.05, -0.2, 0.2, L_BRAKE, { nz: 1, nx: 2, off: 0.012 });
  }
  // ---- flanks: shut lines, handles, mirrors, trim
  if (!lod) {
    const sl = M(0x050506, 0.1), lines = st.doors === 4 ? [zD0, zB, zD2] : [zD0, zB];
    for (const z of lines) { const p = sec(z); sidePatch(body, sec, z - 0.006, z + 0.006, p.yLow + 0.11, beltAt(z) - 0.02, sl, { nz: 1, ny: 3, off: 0.003 }); }
    const hM = st.chrome ? CHROME : PAINT; for (const z of st.doors === 4 ? [zB + 0.1, zD2 + 0.1] : [zB + 0.1]) sidePatch(body, sec, z, z + 0.17, beltAt(z) - 0.15, beltAt(z) - 0.118, hM, { nz: 1, ny: 1, off: 0.016 });
    if (st.chrome) { sidePatch(body, sec, xr + ra + 0.02, xf - ra - 0.02, yb + 0.125, yb + 0.155, CHROME, { ny: 1, off: 0.008 }); }
    for (const sd of [1, -1]) { const zz = cowl - 0.2, g = gsec(zz), bx = g.gw + 0.02, by = beltAt(zz) + 0.04; body.bar(sd * (bx - 0.03), by, zz, sd * (bx + 0.07), by + 0.03, zz + 0.01, 0.035, TRIM); body.box(0.13, 0.1, 0.07, sd * (bx + 0.13), by + 0.055, zz + 0.01, s.police ? COP : PAINT, 0, sd * 0.12); body.box(0.105, 0.075, 0.008, sd * (bx + 0.13), by + 0.055, zz - 0.028, M(0x9aa4ac, 1), 0, sd * 0.12); }
    sidePatch(body, sec, xf + ra + 0.03, xf + ra + 0.1, sec(xf + ra + 0.06).yC - 0.1, sec(xf + ra + 0.06).yC - 0.065, (sd) => M(0xc8741a, 0.8, sd > 0 ? 5 : 6), { nz: 1, ny: 1, off: 0.005 });
    if (st.intake) for (const sd of [1, -1]) { const z0 = xr + ra + 0.08; sidePatch(body, sec, z0, z0 + 0.5, yb + 0.22, belt - 0.12, M(0x050506, 0.1), { side: sd, off: 0.005, ny: 2 }); body.box(0.03, 0.3, 0.5, sd * (sec(z0 + 0.25).w + 0.012), (yb + belt) / 2 + 0.07, z0 + 0.2, PAINT, 0, sd * 0.1); }
    if (st.steps) for (const sd of [1, -1]) body.box(0.16, 0.035, xf - xr - ra * 2 - 0.12, sd * (W2 - 0.03), yb + 0.02, (xf + xr) / 2, M(0x1a1b1e, 0.4));
    if (s.taxi) { for (let k = 0; k < 12; k++) { const z = zD2 + 0.04 + k * 0.105; if (z > zD0 - 0.1) break; sidePatch(body, sec, z, z + 0.105, belt - 0.33, belt - 0.27, M(k % 2 ? 0x0c0c0e : 0xe8e8e8, 0.7), { nz: 1, ny: 1, off: 0.004 }); sidePatch(body, sec, z, z + 0.105, belt - 0.27, belt - 0.21, M(k % 2 ? 0xe8e8e8 : 0x0c0c0e, 0.7), { nz: 1, ny: 1, off: 0.004 }); } }
    if (s.police) { sidePatch(body, sec, zD2 + 0.02, zD0 - 0.02, belt - 0.36, belt - 0.29, M(0x1a3a8a, 0.8), { ny: 1, off: 0.004 }); sidePatch(body, sec, zB + 0.25, zB + 0.55, belt - 0.27, belt - 0.07, M(0xc8a428, 0.9), { nz: 2, ny: 2, off: 0.004 }); }
  }
  // ---- roof equipment
  const zRoofM = (zWT + zRT) / 2;
  if (s.taxi) { body.box(0.52, 0.035, 0.24, 0, roof + 0.03, zRoofM + 0.05, M(0x16171a, 0.4)); body.box(0.46, 0.14, 0.18, 0, roof + 0.115, zRoofM + 0.05, M(0xe8d8a0, 0.6, 12)); barPts.push([0, roof + 0.13, zRoofM + 0.05, 12]); }
  if (s.lightbar === 'bar') lightBar(body, 0, roof + 0.045, zRoofM + 0.12, 1.16, barPts);
  if (s.lightbar === 'hidden') { for (const sd of [1, -1]) { capQ(sd > 0 ? 0.26 : -0.14, sd > 0 ? 0.14 : -0.26, fy0 + fh * 0.55, fy0 + fh * 0.62, zf, M(sd > 0 ? 0x7a1010 : 0x10247a, 1, sd > 0 ? 9 : 10), 0.02); barPts.push([sd * 0.2, fy0 + fh * 0.58, hl + 0.04, sd > 0 ? 9 : 10]); body.box(0.22, 0.04, 0.04, sd * 0.3, roof - 0.1, zWT - 0.02, M(sd > 0 ? 0x7a1010 : 0x10247a, 1, sd > 0 ? 9 : 10)); barPts.push([sd * 0.3, roof - 0.06, zWT + 0.1, sd > 0 ? 9 : 10]); } }
  if (!lod) {
    if (sun) topPatch(body, gsec, sun[1], sun[0], -0.42, 0.42, M(0x07090c, 1), { off: 0.004 });
    if (st.roofRails) for (const sd of [1, -1]) { const x = sd * (gsec(zRoofM).cx - 0.02); body.bar(x, roof + 0.05, zRT + 0.1, x, roof + 0.05, zWT - 0.12, 0.035, M(0x18191c, 0.6)); for (const z of [zRT + 0.12, zWT - 0.14]) body.box(0.04, 0.05, 0.08, x, roof + 0.02, z, M(0x18191c, 0.6)); }
    if (st.antennas) { body.rod(0.3, roof, zRT + 0.25, 0.3, roof + 0.5, zRT + 0.12, 0.006, DARK, 4); body.rod(-0.25, roof, zRT + 0.4, -0.25, roof + 0.34, zRT + 0.32, 0.006, DARK, 4); } else body.box(0.03, 0.05, 0.14, 0, roof + 0.025, zRT + 0.16, s.police ? DARK : PAINT, -0.3);
    if (st.spot) { body.rod(gsec(zAp - 0.1).gw + 0.03, belt + 0.12, zAp - 0.08, gsec(zAp - 0.1).gw + 0.1, belt + 0.2, zAp - 0.04, 0.012, STEEL, 5); body.cyl(0.05, 0.04, 0.09, gsec(zAp - 0.1).gw + 0.11, belt + 0.21, zAp - 0.0, CHROME, 'z', 10); }
  }
  // ---- cabin
  const floorY = yb + 0.085, roofIn = roof - 0.045, hipY = Math.max(floorY + 0.06, Math.min(floorY + 0.2, roofIn - 0.84)), occ = Math.min(1, (roofIn - hipY) / 0.84), seatZ = cowl - 1.08, seatX = Math.min(0.39, gwAt(seatZ) - 0.3), seats = [[seatX, hipY, seatZ, occ], [-seatX, hipY, seatZ, occ]];
  const rearZ = seatZ - 0.8, hasRear = rearZ - 0.3 > deck + 0.05 && !st.engineCover && RAt(rearZ - 0.05) - 0.06 > hipY + 0.78;
  if (hasRear) { const rx = Math.min(0.36, gwAt(rearZ) - 0.3); seats.push([rx, hipY + 0.02, rearZ, occ], [-rx, hipY + 0.02, rearZ, occ]); }
  if (!lod) {
    const INT = M(st.int, 0.12), INT2 = M(0x111214, 0.1), gw0 = gwAt(seatZ), rec = roofIn - hipY < 0.9 ? 0.5 : 0.22;
    body.box(gw0 * 2 + 0.06, 0.03, cowl - deck - 0.02, 0, floorY, (cowl + deck) / 2, INT2);
    body.box(gw0 * 2 - 0.02, belt - 0.05 - floorY, 0.04, 0, (belt - 0.05 + floorY) / 2, cowl - 0.02, INT2); body.box(gw0 * 2 - 0.04, 0.2, 0.4, 0, belt - 0.14, cowl - 0.22, INT2); body.box(gw0 * 2 - 0.1, 0.03, 0.36, 0, belt - 0.035, cowl - 0.2, M(0x16171a, 0.25));
    body.box(0.34, 0.09, 0.12, seatX, belt + 0.0, cowl - 0.36, INT2); steeringWheel(body, seatX, belt - 0.06, cowl - 0.52);
    body.box(0.2, 0.2, 0.9, 0, floorY + 0.12, seatZ + 0.25, INT2);
    for (const sd of [1, -1]) seat(body, sd * seatX, hipY, seatZ, INT, 0.48, rec);
    if (hasRear) { const hB = clamp(RAt(rearZ - 0.34) - 0.07 - (hipY - 0.02), 0.22, 0.58); body.box(gwAt(rearZ) * 2 - 0.08, 0.14, 0.5, 0, hipY - 0.05, rearZ + 0.06, INT); body.box(gwAt(rearZ) * 2 - 0.1, hB, 0.12, 0, hipY - 0.02 + hB / 2, rearZ - 0.24, INT, -0.22); if (RAt(rearZ - 0.4) - 0.06 > hipY + 0.74) for (const sd of [1, -1]) body.box(0.24, 0.15, 0.09, sd * 0.36, hipY + 0.64, rearZ - 0.34, INT, -0.22); }
    if (!st.engineCover) body.box(gwAt(deck + 0.15) * 2 - 0.02, 0.03, hasRear ? rearZ - 0.34 - deck : 0.4, 0, beltR - 0.03, deck + (hasRear ? (rearZ - 0.34 - deck) / 2 : 0.2), INT2);
    else { body.box(gwAt(deck + 0.3) * 2 - 0.02, 0.5, 0.05, 0, belt - 0.05, seatZ - 0.42, INT2); body.box(1.0, 0.16, 0.7, 0, belt - 0.02, deck + 0.42, M(0x1a1b1e, 0.5)); for (const sd of [1, -1]) body.cyl(0.07, 0.07, 0.6, sd * 0.22, belt + 0.06, deck + 0.42, M(0x8a1c1c, 0.6), 'z', 8); }
    body.box(gw0 * 2 - 0.02, beltR - floorY, 0.04, 0, (beltR + floorY) / 2, deck + 0.02, INT2);
  }
  // ---- pickup bed
  if (s.bed) {
    const p = sec((bedZ0 + bedZ1) / 2), bw = p.cx - 0.05, fy = yb + 0.42, bm = M(0x101113, 0.15);
    body.box(bw * 2 + 0.06, 0.04, bedZ1 - bedZ0 + 0.1, 0, fy, (bedZ0 + bedZ1) / 2, bm);
    if (!lod) { for (let k = 0; k < 9; k++) body.box(0.05, 0.014, bedZ1 - bedZ0, -bw + 0.12 + k * (bw * 2 - 0.24) / 8, fy + 0.026, (bedZ0 + bedZ1) / 2, M(0x18191c, 0.2)); for (const sd of [1, -1]) body.box(0.3, 0.26, 0.9, sd * (bw - 0.13), fy + 0.14, xr, bm); body.box(bw * 2, sec(bedZ1).H - fy, 0.04, 0, (sec(bedZ1).H + fy) / 2, bedZ1 + 0.03, bm); body.box(bw * 2, s.tail - fy - 0.02, 0.04, 0, (s.tail + fy) / 2, bedZ0 - 0.03, bm);
      const tgz = -hl + 0.045; capQ(wR - 0.18, -(wR - 0.18), ry0 + rh * 0.38, ry1 - 0.02, zr, M(0x050506, 0.1), 0.002); capQ(wR - 0.2, -(wR - 0.2), ry0 + rh * 0.4, ry1 - 0.04, zr, PAINT, 0.004); body.box(0.2, 0.03, 0.02, 0, ry1 - 0.1, tgz - 0.06, TRIM);
      body.box(0.07, 0.05, 0.14, W2 - 0.3, yb - 0.02, -hl + 0.02, STEEL); body.box(wR * 2 - 0.3, 0.1, 0.1, 0, ry0 + 0.02, -hl - 0.03, CHROME); }
  }
  const wheelW = clamp(wr * 0.72, 0.21, 0.31), wx = W2 - wheelW * 0.5 - 0.035 - Math.max(st.flareF, st.flareR) * 0.3;
  return { body: body.build(), glass: glass && glass.tris ? glass.build() : null, tris: body.tris + (glass ? glass.tris : 0), wheels: [[wx, xf, true], [-wx, xf, true], [wx, xr, false], [-wx, xr, false]], head: headPts, tail: tailPts, bar: barPts, wheelW, rim: st.rim, rimDark: !!st.rimDark, seats, steer: [seatX, belt - 0.06, cowl - 0.52], kind: 'car', shadowL: s.L, shadowW: s.W };
}

// ------------------------------------------------------------------ vans, trucks, buses (one-box shells)
function boxGeo(s, lod) {
  const st = { rRoof: 0.12, rim: 2, ...(s.st || {}) }, hl = s.L / 2, W2 = s.W / 2, yb = s.gc + 0.04, wr = s.wr, ra = wr + 0.08, ang = !!st.angular;
  const xf = hl - s.hood - 0.75 - (s.bus ? 1.4 : 0), xr = xf - s.wb, top = s.cab && st.module ? Math.min(s.H - 0.5, 2.0 + s.gc) : s.H - 0.05, belt = s.bus ? 1.22 : 1.3 + (s.gc - 0.26), hoodY = belt - (s.bus ? 0.02 : ang ? 0.18 : 0.3);
  const zEnd = s.cab ? hl - s.cab : -hl, rcF = s.bus ? 0.16 : ang ? 0.07 : 0.14, rxF = s.bus ? 0.14 : ang ? 0.05 : 0.12, rcR = s.cab ? 0.02 : s.bus ? 0.14 : 0.08, rxR = s.cab ? 0 : s.bus ? 0.1 : 0.05;
  const zWB = hl - s.hood, zWT = zWB - s.wsl, body = new Soup(), glass = lod ? null : new Soup();
  const endF = (z) => { const t = (z - (hl - rcF)) / rcF; return t > 0 ? 1 - Math.sqrt(Math.max(0, 1 - t * t)) : 0; };
  const endR = (z) => { const t = (zEnd + rcR - z) / rcR; return t > 0 ? 1 - Math.sqrt(Math.max(0, 1 - t * t)) : 0; };
  const HAt = (z) => { if (z >= zWB) { const t = c01((z - zWB) / Math.max(0.05, hl - rcF - zWB)); return lerp(belt, hoodY, t) + 0.015 * Math.sin(Math.PI * t) - 0.06 * endF(z); } if (z >= zWT) { const t = c01((zWB - z) / s.wsl); return belt + (top - belt) * (1 - Math.pow(1 - t, 1.15)); } return top - (s.cab ? 0 : 0.07) * endR(z); };
  const tumble = s.bus ? 0.05 : ang ? 0.12 : 0.07, winTop = top - st.rRoof - (s.bus ? 0.2 : 0.12), winLow = belt + (ang ? 0.12 : 0);
  const sec = (z) => {
    const w = W2 - rxF * endF(z) - rxR * endR(z) - 0.03 * Math.pow(c01((z - xf) / (hl - xf)), 2), H = HAt(z), crown = z < zWT ? 0.035 : 0.02;
    let ySh = H - crown; const base = yb + (z > xf + ra ? 0.05 * c01((z - xf - ra) / (hl - xf - ra)) : 0) + 0.05 * endF(z) + 0.04 * endR(z);
    let yLow = base; for (const zw of s.cab ? [xf] : [xf, xr]) { const d = Math.abs(z - zw); if (d < ra) yLow = Math.max(yLow, wr + Math.sqrt(ra * ra - d * d)); }
    if (ySh < yLow + 0.03) ySh = yLow + 0.03;
    const r = Math.max(0.012, Math.min(z < zWT + 0.2 ? st.rRoof : lerp(0.07, st.rRoof, smooth((zWB - z) / s.wsl)), ySh - yLow - 0.012)), yC = ySh - r, yT = base + 0.3;
    const sx = (y) => w - (y < yT ? 0.05 * Math.pow((yT - y) / (yT - base + 1e-6), 2) : 0) - tumble * smooth((y - belt + 0.15) / (top - belt + 0.15));
    const cx = sx(yC) - r;
    return { z, w, H, ySh, yLow, yC, r, sx, cx, xin: 0, ty: (x) => H + (ySh - H) * smooth(Math.abs(x) / Math.max(0.01, cx)), bow: z > zWT - 0.02 && z < zWB + 0.02 ? (x) => (s.bus ? 0.1 : 0.14) * Math.sin(c01((z - zWT) / s.wsl) * Math.PI / 2) * (1 - Math.pow(Math.abs(x) / Math.max(0.01, cx), 2)) : null, ys: [-9, yb + 0.13, belt - 0.42, winLow, winTop, 9] };
  };
  // side windows as z ranges on the window band
  const wins = [], cabW0 = Math.max(zWT - (s.bus ? 0.0 : 0.98), zEnd + 0.14), cabW1 = zWB - 0.1;
  if (s.bus) { let z = zWT - 0.25; const stepL = 1.26; while (z - stepL > zEnd + 0.5) { wins.push([z - stepL + 0.09, z]); z -= stepL; } } else if (ang) wins.push([zWT - 0.7, zWB - 0.16]); else wins.push([cabW0, cabW1]);
  const doorsR = s.bus ? [[zWT - 0.3, zWT - 1.5], [xr + ra + 1.6, xr + ra + 0.4]] : [];
  const keys = [...archKeys(xf, ra, lod ? 4 : 12), ...(s.cab ? [] : archKeys(xr, ra, lod ? 4 : 12)), ...roundKeys(hl, rcF, 1, lod ? 2 : 4), ...roundKeys(zEnd, rcR, -1, lod ? 1 : 3), zWB, zWT];
  for (const [a, b] of wins) keys.push(a, b);
  const cabBack = s.bus ? zEnd + 0.3 : Math.max(zWT - 1.12, zEnd + 0.03);
  const shB = buildShell(stations(keys, zEnd, hl, lod ? 1.2 : 0.3), sec, lod ? 2 : 3, lod ? 2 : 4);
  const ROCK = M(0x101113, 0.3), inWin = (z) => { for (const [a, b] of wins) if (z > a && z < b) return true; return false; };
  emitShell(shB, (reg, k, zm) => {
    if (reg === 2) return zm < zWB && zm > zWT ? GLASS : PAINT;
    if (reg === 1) return PAINT;
    if (k === 0) return ROCK;
    if (k === 3 && inWin(zm)) return GLASS;
    return PAINT;
  }, body, glass, { capF: PAINT, capR: s.cab ? M(0x16171a, 0.3) : PAINT, liner: lod ? null : [cabBack, hl], linerM: LINER, glassAs: M(0x0a1016, 1) });
  wheelWell(body, sec, xf, wr, ra, 0.46, lod, DARK, yb); if (!s.cab) wheelWell(body, sec, xr, wr, ra, 0.5, lod, DARK, yb);
  body.box(s.W - 0.2, 0.06, (hl - zEnd) - 0.4, 0, yb + 0.05, (hl + zEnd) / 2, WELL);
  const tipF = sec(hl), wF = tipF.sx((tipF.yLow + tipF.yC) / 2), fy0 = tipF.yLow, fy1 = tipF.yC + tipF.r * 0.5, zf = hl + 0.004, fh = fy1 - fy0;
  const capQ = (x0, x1, y0, y1, z, m, dz = 0) => { const zz = z + Math.sign(z) * dz; if (z > 0) body.flat([x0, y0, zz], [x0, y1, zz], [x1, y1, zz], [x1, y0, zz], m); else body.flat([x1, y0, zz], [x1, y1, zz], [x0, y1, zz], [x0, y0, zz], m); };
  const capBoth = (xa, xb, y0, y1, z, mf, dz) => { for (const sd of [1, -1]) { const a = sd * xa, b = sd * xb; capQ(Math.max(a, b), Math.min(a, b), y0, y1, z, typeof mf === 'function' ? mf(sd) : mf, dz); } };
  const headPts = [], tailPts = [], barPts = [];
  // ---- nose
  const hy1 = s.bus ? fy0 + 0.6 : fy1 - 0.03, hy0 = hy1 - (s.bus ? 0.16 : ang ? 0.18 : 0.2), hw = s.bus ? 0.4 : ang ? 0.26 : 0.3;
  capBoth(wF + 0.002, wF - hw, hy0, hy1, zf, L_HEAD, 0.001); if (!ang) sidePatch(body, sec, hl - rcF * 0.9, hl, hy0, hy1, L_HEAD, { off: 0.005, nz: lod ? 1 : 3, ny: 1 });
  for (const sd of [1, -1]) headPts.push([sd * (wF - hw * 0.5), (hy0 + hy1) / 2, hl + 0.03]);
  if (!lod) {
    const gM = M(0x060607, 0.1);
    sidePatch(body, sec, hl - rcF - 0.1, hl - rcF * 0.9, hy0, hy1, L_IND, { off: 0.005, nz: 1, ny: 1 });
    if (s.bus) { capQ(wF - 0.1, -(wF - 0.1), fy0 + 0.06, fy0 + 0.34, zf, M(0x121316, 0.4), 0.004); capQ(0.9, -0.9, top - 0.42, top - 0.2, zf, M(0x050506, 0.3), 0.004); capQ(0.82, -0.82, top - 0.39, top - 0.23, zf, M(0xe8a020, 0.6, 13), 0.008); barPts.push([0, top - 0.31, hl + 0.05, 13]);
      for (const sd of [1, -1]) { body.bar(sd * (wF + 0.02), top - 0.5, hl - 0.2, sd * (wF + 0.24), top - 0.62, hl + 0.06, 0.035, TRIM); body.box(0.06, 0.34, 0.2, sd * (wF + 0.26), top - 0.82, hl + 0.06, TRIM); }
      for (const [a, b] of [[0.1, 0.95], [-0.9, -0.05]]) topPatch(body, sec, zWB - 0.07, zWB - 0.045, a, b, M(0x060607, 0.2), { nz: 1, nx: 3, off: 0.012 }); }
    else {
      const g0 = fy0 + fh * (ang ? 0.2 : 0.14), g1 = hy0 - 0.03, gw = ang ? wF - 0.34 : wF - 0.12; capQ(gw, -gw, g0, Math.max(g0 + 0.1, ang ? hy1 : g1), zf, gM, 0.004);
      for (let k = 0; k < (ang ? 6 : 3); k++) body.box(gw * 2 - 0.04, 0.02, 0.016, 0, g0 + 0.04 + k * (ang ? 0.05 : 0.06), hl + 0.012, M(ang ? 0x1e2228 : 0x3a3c40, 0.5));
      body.box(wF * 2 + 0.05, 0.16, 0.1, 0, fy0 + 0.06, hl + 0.03, ang ? M(0x0c0e12, 0.4) : TRIM);
      if (ang) { body.box(wF * 2 + 0.16, 0.3, 0.08, 0, fy0 + 0.16, hl + 0.1, M(0x0c0e12, 0.45)); for (const sd of [1, -1]) body.box(0.1, 0.5, 0.1, sd * 0.5, fy0 + 0.3, hl + 0.1, M(0x0c0e12, 0.45)); }
      const hx = sec(zWB + 0.2).cx - 0.06; topPatch(body, sec, zWB + 0.005, zWB + 0.07, -hx, hx, M(0x0a0a0b, 0.2), { nz: 1, nx: 5, off: 0.004 });
      for (const [a, b] of [[0.06, 0.66], [-0.56, 0.02]]) topPatch(body, sec, zWB - 0.085, zWB - 0.06, a, b, M(0x060607, 0.2), { nz: 1, nx: 3, off: 0.012 });
      for (const sd of [1, -1]) { const zz = zWB - 0.12, bx = sec(zz).sx(belt + 0.2); body.bar(sd * (bx - 0.02), belt + 0.16, zz, sd * (bx + 0.12), belt + 0.2, zz + 0.02, 0.04, TRIM); body.box(0.07, 0.24, 0.15, sd * (bx + 0.16), belt + 0.26, zz + 0.02, TRIM); body.box(0.01, 0.2, 0.12, sd * (bx + 0.16), belt + 0.26, zz - 0.06, M(0x9aa4ac, 1)); }
      const sl = M(0x050506, 0.1), zd0 = zWB - 0.02, zd1 = Math.min(xf - ra - 0.04, zWT - 0.2), zd2 = zWT - 1.05; for (const z of [zd1 > zd2 + 0.5 ? zd1 : zd0, zd2]) sidePatch(body, sec, z - 0.006, z + 0.006, yb + 0.14, winLow, sl, { nz: 1, ny: 2, off: 0.003 });
      sidePatch(body, sec, zd2 + 0.08, zd2 + 0.24, belt - 0.2, belt - 0.165, TRIM, { nz: 1, ny: 1, off: 0.016 });
    }
  }
  // ---- cab interior
  const floorY = yb + 0.3, hipY = floorY + 0.3, seatZ = zWT - (s.bus ? 0.55 : 0.5), seatX = s.bus ? 0.72 : Math.min(0.5, W2 - 0.48), seats = s.bus ? [[seatX, hipY, seatZ, 1]] : [[seatX, hipY, seatZ, 1], [-seatX, hipY, seatZ, 1]];
  if (!lod) {
    const INT = M(0x1c1d21, 0.12), INT2 = M(0x111214, 0.1), iw = W2 - 0.08;
    body.box(iw * 2, 0.04, hl - cabBack - 0.1, 0, floorY, (hl + cabBack) / 2 - 0.05, INT2);
    body.box(iw * 2 - 0.1, 0.24, 0.42, 0, belt - 0.12, zWB - 0.3, INT2); steeringWheel(body, seatX, belt + 0.02, zWB - 0.62);
    for (const sv of seats) seat(body, sv[0], sv[1], sv[2], INT, 0.5, 0.12);
    if (!s.bus) body.box(iw * 2, top - floorY - 0.1, 0.04, 0, (top + floorY) / 2 - 0.05, cabBack + 0.03, INT2);
    else { const SB = M(0x24507a, 0.2); let z = zWT - 1.9; while (z > zEnd + 1.0) { for (const sd of [1, -1]) { body.box(0.82, 0.1, 0.42, sd * (iw - 0.46), hipY - 0.04, z, SB); body.box(0.82, 0.5, 0.08, sd * (iw - 0.46), hipY + 0.26, z - 0.2, SB); } z -= 0.84; } for (let k = 0; k < 4; k++) body.rod(0.34, floorY, zWT - 1.4 - k * 2.1, 0.34, top - 0.12, zWT - 1.4 - k * 2.1, 0.02, M(0xd8b428, 0.7), 5); }
  }
  // ---- rear of the body / modules
  const zr = zEnd - 0.004;
  if (!s.cab) {
    const tipR = sec(zEnd), wR = tipR.sx((tipR.yLow + tipR.yC) / 2), ry0 = tipR.yLow;
    const ty0 = s.bus ? ry0 + 0.5 : ry0 + 0.34, ty1 = ty0 + (s.bus ? 0.34 : 0.5), tw = s.bus ? 0.22 : 0.12;
    capBoth(wR + 0.002, wR - tw, ty0, ty1, zr, L_TAIL, 0.002); if (!lod) { capBoth(wR + 0.002, wR - tw, ty1 + 0.01, ty1 + 0.1, zr, L_IND, 0.002); capBoth(wR + 0.002, wR - tw, ty0 - 0.1, ty0 - 0.01, zr, L_REV, 0.002); }
    for (const sd of [1, -1]) tailPts.push([sd * (wR - tw * 0.5), (ty0 + ty1) / 2, zEnd - 0.03]);
    if (!lod) {
      body.box(wR * 2 + 0.04, 0.16, 0.1, 0, ry0 + 0.06, zEnd - 0.03, ang ? M(0x0c0e12, 0.4) : TRIM);
      if (s.bus) { capQ(1.0, -1.0, winLow + 0.1, winTop, zr, M(0x0a1016, 1), 0.004); capQ(0.95, -0.95, ry0 + 0.3, ry0 + 0.95, zr, M(0x0c0c0e, 0.2), 0.004); for (let k = 0; k < 7; k++) body.box(1.8, 0.02, 0.015, 0, ry0 + 0.38 + k * 0.08, zEnd - 0.012, M(0x2a2c30, 0.5)); capQ(0.165, -0.165, ry0 + 1.02, ry0 + 1.13, zr, M(0xd0d0c4, 0.4, 12), 0.006); }
      else { const sl = M(0x050506, 0.1); capQ(0.006, -0.006, ry0 + 0.24, top - 0.2, zr, sl, 0.003); for (const sd of [1, -1]) { capQ(Math.max(sd * 0.14, sd * (wR - 0.26)), Math.min(sd * 0.14, sd * (wR - 0.26)), winLow + 0.08, winTop - 0.04, zr, M(0x0a1016, 1), 0.004); body.box(0.03, 0.14, 0.03, sd * 0.07, belt - 0.1, zEnd - 0.02, TRIM); } capQ(0.165, -0.165, ry0 + 0.4, ry0 + 0.51, zr, M(0xd0d0c4, 0.4, 12), 0.006); if (ang) { for (const sd of [1, -1]) body.box(0.5, 0.05, 0.28, sd * 0.5, ry0 + 0.16, zEnd - 0.16, M(0x0c0e12, 0.4)); } }
      topPatch(body, sec, zEnd + 0.06, zEnd + 0.1, -0.3, 0.3, L_BRAKE, { nz: 1, nx: 1, off: 0.01 });
    }
  }
  if (s.bus && !lod) {
    for (const [a, b] of doorsR) { const z0 = Math.min(a, b), z1 = Math.max(a, b), zm = (z0 + z1) / 2; sidePatch(body, sec, z0, z1, yb + 0.16, winTop + 0.02, M(0x0a1016, 1), { side: -1, off: 0.006, ny: 3 }); for (const z of [z0, zm, z1]) sidePatch(body, sec, z - 0.025, z + 0.025, yb + 0.14, winTop + 0.04, M(0x1c1d21, 0.5), { side: -1, off: 0.012, nz: 1, ny: 3 }); }
    const lv = M(0xe8e8ea, 0.9); sidePatch(body, sec, zEnd + 0.4, hl - 0.4, belt - 0.4, belt - 0.26, lv, { ny: 1, off: 0.004 }); sidePatch(body, sec, zEnd + 0.4, hl - 0.4, belt - 0.22, belt - 0.19, M(0xe8a020, 0.9), { ny: 1, off: 0.004 });
    for (const z of [xf - 1.2, xr + 1.6, xr - 0.6]) body.box(1.5, 0.2, 1.4, 0, top + 0.08, z, M(0xcfd2d6, 0.4)); body.box(1.2, 0.12, 0.6, 0, top + 0.05, xf + 0.4, M(0x16171a, 0.4));
  }
  if (ang && !lod) { // armoured truck dressing
    const am = M(0x10141a, 0.35);
    for (let k = 0; k < 3; k++) { const z = zWT - 1.5 - k * 1.05; if (z < zEnd + 0.6) break; sidePatch(body, sec, z - 0.2, z + 0.2, winLow + 0.18, winLow + 0.36, M(0x0a1016, 1), { nz: 1, ny: 1, off: 0.02 }); sidePatch(body, sec, z - 0.26, z + 0.26, winLow + 0.12, winLow + 0.42, am, { nz: 1, ny: 1, off: 0.012 }); }
    for (const sd of [1, -1]) { body.box(0.22, 0.05, xf - xr - ra * 2 - 0.1, sd * (W2 + 0.04), yb + 0.06, (xf + xr) / 2, am); body.box(0.05, 0.05, 2.4, sd * (W2 - 0.2), top + 0.06, -0.6, am); }
    body.cyl(0.46, 0.5, 0.12, 0, top + 0.05, -0.5, am, 'y', 12); body.box(0.5, 0.03, 0.5, 0, top + 0.12, -0.5, M(0x181c22, 0.4));
    sidePatch(body, sec, zEnd + 0.5, zWT - 1.2, belt - 0.35, belt - 0.2, M(0xd8dade, 0.7), { ny: 1, off: 0.004 });
    for (const sd of [1, -1]) body.box(0.12, 0.1, 0.12, sd * (W2 - 0.2), top + 0.04, zWT - 0.15, M(0xd8dce0, 1, 11));
  }
  if (!s.bus && !s.cab && !ang && !lod) { // panel van sides
    const sl = M(0x050506, 0.1), z0 = zWT - 1.1, z1 = z0 - 1.25; for (const z of [z1]) sidePatch(body, sec, z - 0.006, z + 0.006, yb + 0.14, winTop, sl, { nz: 1, ny: 3, off: 0.003 }); sidePatch(body, sec, z1, z0, winTop + 0.02, winTop + 0.032, sl, { ny: 1, off: 0.003 }); sidePatch(body, sec, z1 + 0.06, z1 + 0.22, belt - 0.14, belt - 0.105, TRIM, { nz: 1, ny: 1, off: 0.016 });
    for (let k = 0; k < 3; k++) sidePatch(body, sec, zEnd + 0.3, z0 - 0.1, yb + 0.42 + k * 0.42, yb + 0.435 + k * 0.42, M(0x000000, 0.3), { ny: 1, off: 0.002 });
    for (let k = 0; k < 4; k++) topPatch(body, sec, zEnd + 0.5 + k * 0.8, zEnd + 0.56 + k * 0.8, -W2 + 0.3, W2 - 0.3, PAINT, { nz: 1, nx: 3, off: 0.02 });
  }
  const wheelW = clamp(wr * 0.74, 0.26, 0.36), wx = W2 - wheelW * 0.5 - 0.04;
  const wheels = [[wx, xf, true], [-wx, xf, true], [wx, xr, false], [-wx, xr, false]];
  if (s.lightbar === 'bar') lightBar(body, 0, (s.cab ? top : top) + 0.05, zWT - 0.35, Math.min(1.5, W2 * 1.3), barPts);
  if (s.cab) {
    const z0 = -hl, z1 = hl - s.cab - 0.08, zc = (z0 + z1) / 2, len = z1 - z0, by0 = yb + 0.42, medic = st.module === 'medic', bw = W2 + (medic ? 0.0 : 0.0), bh = s.H - by0;
    const frame = M(0x121316, 0.3), alu = M(0xb8bcc2, 0.7), boxM = medic ? PAINT : M(0xe2e2de, 0.5);
    body.box(bw * 2, bh, len, 0, by0 + bh / 2, zc, boxM);
    body.box(1.0, 0.16, len + s.cab - 1.0, 0, by0 - 0.1, zc + s.cab / 2 - 0.5, frame);
    for (const sd of [1, -1]) { // rear wheel boxes + mudflaps
      const g = new THREE.CylinderGeometry(ra + 0.02, ra + 0.02, 0.5, 12, 1, false, 0, Math.PI); g.rotateZ(Math.PI / 2); g.rotateX(-Math.PI / 2); g.translate(sd * (W2 - 0.25), wr, xr); body.add(g, WELL);
      body.box(0.5, 0.04, ra * 2 + 0.2, sd * (W2 - 0.25), wr + ra + 0.05, xr, frame); body.box(0.44, 0.36, 0.02, sd * (W2 - 0.26), wr + 0.05, xr - ra - 0.06, RUBBER);
    }
    tailPts.push([W2 - 0.2, by0 + 0.14, -hl - 0.03], [-(W2 - 0.2), by0 + 0.14, -hl - 0.03]);
    for (const sd of [1, -1]) { const x0 = sd * (bw - 0.08), x1 = sd * (bw - 0.3); capQ(Math.max(x0, x1), Math.min(x0, x1), by0 + 0.05, by0 + 0.22, -hl - 0.004, L_TAIL(sd), 0.004); }
    if (!lod) {
      for (const sd of [1, -1]) for (const y of [by0 + 0.03, s.H - 0.03]) body.box(0.05, 0.06, len + 0.02, sd * bw, y, zc, medic ? M(0xcfd2d6, 0.6) : alu);
      for (const sd of [1, -1]) for (const z of [z0 + 0.03, z1 - 0.03]) body.box(0.06, bh, 0.06, sd * bw, by0 + bh / 2, z, medic ? M(0xcfd2d6, 0.6) : alu);
      body.box(bw * 2 - 0.1, 0.08, 0.12, 0, yb + 0.16, -hl - 0.02, frame); for (const sd of [1, -1]) body.box(0.06, 0.3, 0.06, sd * 0.7, yb + 0.3, -hl + 0.02, frame);
      if (medic) {
        const sm = M(s.stripe, 0.8), bl = M(0x1c4a8a, 0.8);
        for (const sd of [1, -1]) { const x = sd * (bw + 0.004), q = (za, zb, ya, yb2, m) => { if (sd > 0) body.flat([x, ya, za], [x, yb2, za], [x, yb2, zb], [x, ya, zb], m); else body.flat([x, ya, zb], [x, yb2, zb], [x, yb2, za], [x, ya, za], m); };
          q(z0 + 0.06, z1 - 0.06, by0 + 0.5, by0 + 0.72, sm); q(z0 + 0.06, z1 - 0.06, by0 + 0.76, by0 + 0.8, bl); q(zc - 0.9, zc - 0.3, by0 + 1.1, by0 + 1.55, M(0x0a1016, 1)); q(zc + 0.5, zc + 1.0, by0 + 1.1, by0 + 1.55, M(0x0a1016, 1));
          q(zc - 0.02 + 0.0, zc + 0.14, by0 + 1.0, by0 + 1.6, bl); q(zc - 0.19, zc + 0.31, by0 + 1.22, by0 + 1.38, bl);
          for (const z of [z0 + 0.3, z1 - 0.3]) { body.box(0.04, 0.12, 0.3, sd * (bw + 0.01), s.H - 0.16, z, M(sd > 0 ? 0x7a1010 : 0x10247a, 1, sd > 0 ? 9 : 10)); barPts.push([sd * (bw + 0.05), s.H - 0.16, z, sd > 0 ? 9 : 10]); } }
        const zb = -hl - 0.004; capQ(0.006, -0.006, by0 + 0.06, s.H - 0.1, zb, M(0x050506, 0.1), 0.003); for (let k = 0; k < 6; k++) { const xa = -bw + 0.1 + k * (bw * 2 - 0.2) / 6; body.flat([xa + 0.34, by0 + 0.3, zb - 0.004], [xa + 0.34, by0 + 0.7, zb - 0.004], [xa, by0 + 0.5, zb - 0.004], [xa, by0 + 0.3, zb - 0.004], k % 2 ? sm : M(0xe8d028, 0.8)); }
        for (const sd of [1, -1]) { capQ(Math.max(sd * 0.2, sd * 0.75), Math.min(sd * 0.2, sd * 0.75), by0 + 1.1, by0 + 1.5, zb, M(0x0a1016, 1), 0.004); body.box(0.34, 0.1, 0.05, sd * (bw - 0.3), s.H - 0.14, -hl - 0.02, M(sd > 0 ? 0x7a1010 : 0x10247a, 1, sd > 0 ? 9 : 10)); barPts.push([sd * (bw - 0.3), s.H - 0.14, -hl - 0.06, sd > 0 ? 9 : 10]); }
        body.box(bw * 2 - 0.6, 0.1, 0.3, 0, s.H + 0.03, z1 - 0.3, M(0xd8dce0, 0.9)); body.box(0.5, 0.2, 0.6, 0, s.H + 0.08, zc - 0.3, M(0xcfd2d6, 0.4));
      } else {
        for (const sd of [1, -1]) { const x = sd * (bw + 0.004); if (sd > 0) body.flat([x, by0 + bh * 0.42, z0 + 0.1], [x, by0 + bh * 0.58, z0 + 0.1], [x, by0 + bh * 0.58, z1 - 0.1], [x, by0 + bh * 0.42, z1 - 0.1], PAINT); else body.flat([x, by0 + bh * 0.42, z1 - 0.1], [x, by0 + bh * 0.58, z1 - 0.1], [x, by0 + bh * 0.58, z0 + 0.1], [x, by0 + bh * 0.42, z0 + 0.1], PAINT); for (let k = 1; k < 6; k++) body.box(0.012, bh - 0.12, 0.03, sd * (bw + 0.006), by0 + bh / 2, z0 + k * len / 6, M(0xcacac6, 0.5)); }
        const zb = -hl - 0.004; capQ(bw - 0.1, -(bw - 0.1), by0 + 0.08, s.H - 0.14, zb, M(0xc8c8c4, 0.5), 0.004); for (let k = 0; k < 9; k++) body.box(bw * 2 - 0.22, 0.014, 0.012, 0, by0 + 0.2 + k * (bh - 0.4) / 9, -hl - 0.012, M(0x8a8c90, 0.5)); body.box(0.3, 0.04, 0.03, 0, by0 + 0.14, -hl - 0.02, frame);
        body.cyl(0.26, 0.26, 0.9, W2 - 0.34, yb + 0.28, zc + 0.6, STEEL, 'z', 12); body.box(0.5, 0.4, 0.6, -(W2 - 0.34), yb + 0.3, zc + 0.5, frame);
        body.box(bw * 2 - 0.3, 0.5, 0.5, 0, s.H - 0.36, z1 + 0.3, M(0xd8d8d4, 0.5));
      }
    }
    wheels.push([wx - wheelW * 1.02, xr, false], [-(wx - wheelW * 1.02), xr, false]);
  }
  return { body: body.build(), glass: glass && glass.tris ? glass.build() : null, tris: body.tris + (glass ? glass.tris : 0), wheels, head: headPts, tail: tailPts, bar: barPts, wheelW, rim: st.rim, rimDark: !!st.rimDark, seats, steer: [seatX, belt + 0.02, zWB - 0.62], kind: 'box', shadowL: s.L, shadowW: s.W };
}

// ------------------------------------------------------------------ motorcycle
// curved strip around a wheel (fenders): angles measured from straight ahead (+z) going up
function archStrip(b, cz, cy, R, a0, a1, hw, m, seg = 8, skirt = 0.04) {
  for (let i = 0; i < seg; i++) {
    const t0 = a0 + (a1 - a0) * i / seg, t1 = a0 + (a1 - a0) * (i + 1) / seg, c0 = Math.cos(t0), s0 = Math.sin(t0), c1 = Math.cos(t1), s1 = Math.sin(t1);
    const n0 = [0, s0, c0], n1 = [0, s1, c1], A = [hw, cy + R * s0, cz + R * c0], B = [-hw, cy + R * s0, cz + R * c0], C = [-hw, cy + R * s1, cz + R * c1], D = [hw, cy + R * s1, cz + R * c1];
    b.quad(A, D, C, B, n0, n1, n1, n0, m); b.quad(B, C, D, A, [0, -s0, -c0], [0, -s1, -c1], [0, -s1, -c1], [0, -s0, -c0], m);
    const Ri = R - skirt; for (const sd of [1, -1]) { const P0 = [sd * hw, cy + R * s0, cz + R * c0], P1 = [sd * hw, cy + R * s1, cz + R * c1], Q1 = [sd * hw, cy + Ri * s1, cz + Ri * c1], Q0 = [sd * hw, cy + Ri * s0, cz + Ri * c0], nn = [sd, 0, 0]; if (sd > 0) b.quad(P0, Q0, Q1, P1, nn, nn, nn, nn, m); else b.quad(P0, P1, Q1, Q0, nn, nn, nn, nn, m); }
  }
}
const pl = (z, pts) => { if (z <= pts[0][0]) return pts[0][1]; for (let i = 1; i < pts.length; i++) if (z <= pts[i][0]) { const t = (z - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0]); return lerp(pts[i - 1][1], pts[i][1], smooth(t) * 0.6 + t * 0.4); } return pts[pts.length - 1][1]; };
function bikeGeo(s, lod) {
  const b = new Soup(), g = lod ? null : new Soup(), wr = s.wr, fw = 0.72, rw = -0.7, FR = M(0x26282c, 0.6), EN = M(0x34363c, 0.7), blk = M(0x0b0b0d, 0.3);
  // one sculpted shell: tail cowl, seat, tank, side fairing and nose
  const TOP = [[-0.98, 0.9], [-0.62, 0.92], [-0.44, 0.84], [-0.1, 0.84], [0.06, 0.97], [0.3, 1.0], [0.46, 0.96], [0.62, 1.0], [0.92, 0.82]];
  const BOT = [[-0.98, 0.84], [-0.56, 0.78], [-0.32, 0.72], [-0.2, 0.5], [-0.08, 0.33], [0.3, 0.29], [0.4, 0.42], [0.5, 0.68], [0.92, 0.76]];
  const WID = [[-0.98, 0.04], [-0.82, 0.1], [-0.5, 0.13], [-0.2, 0.15], [0.15, 0.18], [0.4, 0.2], [0.62, 0.18], [0.82, 0.12], [0.92, 0.05]];
  const sec = (z) => { const w = pl(z, WID), yLow = pl(z, BOT), top = pl(z, TOP), ySh = Math.max(yLow + 0.03, top - 0.012), r = Math.max(0.01, Math.min(0.05, w * 0.5, (ySh - yLow) * 0.45)), yC = ySh - r, sx = (y) => w - 0.06 * Math.pow(c01((yLow + 0.22 - y) / 0.22), 2) * (ySh - yLow > 0.3 ? 1 : 0), cx = sx(yC) - r; return { z, yLow, yC, r, sx, cx, xin: 0, ty: (x) => top + (ySh - top) * smooth(Math.abs(x) / Math.max(0.01, cx)), ys: [-9, yLow + (yC - yLow) * 0.35, yLow + (yC - yLow) * 0.7, 9] }; };
  const zs = stations([-0.5, -0.08, -0.32, -0.2, 0.3, 0.4, 0.5, 0.62], -0.98, 0.92, lod ? 0.2 : 0.07);
  const sh = buildShell(zs, sec, lod ? 2 : 3, 2);
  emitShell(sh, (reg, k, zm) => {
    if (reg !== 0 && zm > -0.5 && zm < -0.08) return blk;                      // seat
    if (reg === 0 && k === 0 && zm > -0.2 && zm < 0.42) return M(0x0e0f11, 0.4); // belly pan
    if (reg === 0 && k === 1 && zm > 0.02 && zm < 0.3) return M(0x070708, 0.1);  // side vent
    return PAINT;
  }, b, null, { capF: PAINT, capR: PAINT });
  // engine glimpsed behind the fairing, frame spars, swingarm, chain
  b.box(0.22, 0.3, 0.4, 0, 0.5, 0.1, EN); b.cyl(0.1, 0.1, 0.26, 0, 0.42, -0.1, FR, 'x', 10);
  for (const sd of [1, -1]) { b.bar(sd * 0.13, 0.9, 0.42, sd * 0.13, 0.5, -0.14, 0.04, M(0x9a9ea4, 0.8), 0.07); b.bar(sd * 0.085, 0.47, -0.14, sd * 0.085, wr, rw, 0.035, M(0x9a9ea4, 0.8), 0.075); b.rod(sd * 0.09, 1.0, 0.45, sd * 0.09, wr, fw, 0.026, CHROME, 8); b.rod(sd * 0.09, 0.72, 0.56, sd * 0.09, wr, fw, 0.034, M(0x1a1b1e, 0.6), 8); b.box(0.06, 0.02, 0.07, sd * 0.2, 0.36, -0.12, blk); b.rod(sd * 0.1, 0.4, -0.12, sd * 0.2, 0.36, -0.12, 0.01, FR, 4); }
  b.bar(0.1, wr + 0.09, rw, 0.1, 0.5, -0.12, 0.012, blk, 0.03); b.bar(0.1, wr - 0.07, rw, 0.1, 0.4, -0.12, 0.012, blk, 0.03); b.cyl(0.085, 0.085, 0.012, 0.1, wr, rw, FR, 'x', 12);
  b.bar(0, 0.7, -0.3, 0, 0.45, -0.3, 0.05, M(0xc8a428, 0.6)); // shock
  archStrip(b, fw, wr, wr + 0.035, 0.35, 2.2, 0.065, PAINT, lod ? 4 : 8); archStrip(b, rw, wr, wr + 0.04, 1.0, 2.0, 0.075, blk, lod ? 3 : 5, 0.03);
  // exhaust, bars, mirrors, lamps, plate
  b.rod(-0.12, 0.33, 0.25, -0.15, 0.33, -0.25, 0.03, STEEL, 7); b.rod(-0.15, 0.33, -0.25, -0.17, 0.56, -0.86, 0.058, CHROME, 10); b.cyl(0.04, 0.04, 0.02, -0.172, 0.565, -0.985, WELL, 'z', 8);
  for (const sd of [1, -1]) { b.rod(sd * 0.1, 0.99, 0.44, sd * 0.3, 0.96, 0.36, 0.014, blk, 6); b.rod(sd * 0.22, 0.97, 0.39, sd * 0.31, 0.955, 0.355, 0.02, RUBBER, 6); b.rod(sd * 0.14, 0.98, 0.72, sd * 0.27, 1.1, 0.64, 0.008, blk, 4); b.box(0.09, 0.05, 0.02, sd * 0.28, 1.11, 0.635, PAINT); b.box(0.08, 0.04, 0.006, sd * 0.28, 1.11, 0.622, M(0x9aa4ac, 1)); }
  for (const sd of [1, -1]) { b.box(0.075, 0.035, 0.03, sd * 0.055, 0.82, 0.905, L_HEAD(sd), 0, sd * 0.35); b.box(0.04, 0.02, 0.03, sd * 0.16, 0.84, 0.74, L_IND(sd)); b.box(0.035, 0.02, 0.03, sd * 0.1, 0.8, -0.9, L_IND(sd)); }
  b.box(0.1, 0.03, 0.02, 0, 0.88, -0.985, L_TAIL(1)); b.bar(0, 0.84, -0.88, 0, 0.66, -1.0, 0.02, blk); b.box(0.13, 0.09, 0.008, 0, 0.64, -1.005, M(0xd0d0c4, 0.4, 12));
  if (g) { const ws = new THREE.SphereGeometry(1, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.5); g.add(ws, GLASS, g.xf(0, 0.985, 0.6, -0.95, 0, 0, 0.13, 0.19, 0.16)); } else b.ball(0.12, 0.1, 0.1, 0, 1.03, 0.62, M(0x0a1016, 1), 8, 5);
  return { body: b.build(), glass: g && g.tris ? g.build() : null, tris: b.tris + (g ? g.tris : 0), wheels: [[0, fw, true], [0, rw, false]], head: [[0, 0.82, 0.94]], tail: [[0, 0.88, -1.0]], bar: [], wheelW: 0.13, rim: 4, rimDark: false, seats: [], kind: 'bike', shadowL: s.L, shadowW: s.W * 0.7 };
}

function fixWinding(g) { // ensure triangles of a surface of revolution about x face outward
  const P = g.attributes.position, I = g.index; if (!I) return; let s = 0;
  for (let t = 0; t < Math.min(I.count, 600); t += 3) { const a = I.getX(t), b = I.getX(t + 1), c = I.getX(t + 2); const q = [P.getX(b) - P.getX(a), P.getY(b) - P.getY(a), P.getZ(b) - P.getZ(a)], r = [P.getX(c) - P.getX(a), P.getY(c) - P.getY(a), P.getZ(c) - P.getZ(a)]; const n = [q[1] * r[2] - q[2] * r[1], q[2] * r[0] - q[0] * r[2], q[0] * r[1] - q[1] * r[0]]; s += n[1] * P.getY(a) + n[2] * P.getZ(a); }
  if (s < 0) { const arr = I.array; for (let t = 0; t < arr.length; t += 3) { const k = arr[t + 1]; arr[t + 1] = arr[t + 2]; arr[t + 2] = k; } const N = g.attributes.normal; if (N) for (let i = 0; i < N.count; i++) N.setXYZ(i, -N.getX(i), -N.getY(i), -N.getZ(i)); }
  else { const N = g.attributes.normal; if (N) { let d = 0; for (let i = 0; i < N.count; i += 7) d += N.getY(i) * P.getY(i) + N.getZ(i) * P.getZ(i); if (d < 0) for (let i = 0; i < N.count; i++) N.setXYZ(i, -N.getX(i), -N.getY(i), -N.getZ(i)); } }
}

// lod 0 = full model, 1 = distant
export function buildVehicleGeometry(id, lod = 0) {
  const s = VT[id];
  return s.kind === 'car' ? carGeo(s, lod) : s.kind === 'box' ? boxGeo(s, lod) : bikeGeo(s, lod);
}

// ------------------------------------------------------------------ wheels (unit radius, unit width along x; both faces dressed)
// designs: 0 five-spoke, 1 multi-spoke, 2 steel with cap, 3 six-spoke truck, 4 motorcycle, 5 distant
export const RIM_DESIGNS = 6;
export function wheelGeometry(design = 0, dark = false) {
  const w = new Soup(), TY = M(0x0c0c0d, 0.12), alloy = dark ? M(0x1c1d20, 0.8) : M(0xb8bcc2, 0.9), alloy2 = dark ? M(0x101113, 0.7) : M(0x8c9096, 0.8), disc = M(0x4a4c50, 0.7), hub = dark ? M(0x2a2c30, 0.8) : CHROME;
  if (design === 5) { const t = new THREE.CylinderGeometry(1, 1, 1, 10); t.rotateZ(Math.PI / 2); w.add(t, TY); for (const sd of [1, -1]) w.cyl(0.62, 0.62, 0.02, sd * 0.5, 0, 0, M(0x8a8e94, 0.6), 'x', 8); return w.build(); }
  const bike = design === 4, Rr = bike ? 0.74 : design === 2 ? 0.6 : design === 3 ? 0.62 : 0.7, seg = bike ? 18 : 20;
  // tyre: lathe profile (radius, axial)
  const prof = bike ? [[Rr, -0.5], [Rr + 0.1, -0.5], [0.94, -0.36], [1, -0.12], [1, 0.12], [0.94, 0.36], [Rr + 0.1, 0.5], [Rr, 0.5]] : [[Rr, -0.46], [Rr + 0.06, -0.5], [0.93, -0.5], [0.985, -0.42], [1, -0.3], [1, 0.3], [0.985, 0.42], [0.93, 0.5], [Rr + 0.06, 0.5], [Rr, 0.46]];
  const lathe = new THREE.LatheGeometry(prof.map((p) => new THREE.Vector2(p[0], p[1])), seg); lathe.rotateZ(-Math.PI / 2); fixWinding(lathe); w.add(lathe, TY);
  if (!bike) { for (let k = 0; k < 4; k++) { const g = new THREE.CylinderGeometry(1.004, 1.004, 0.03, seg, 1, true); g.rotateZ(Math.PI / 2); g.translate(-0.24 + k * 0.16, 0, 0); w.add(g, M(0x050505, 0.05)); } }
  // barrel + faces
  if (!bike) for (const sd of [1, -1]) w.cyl(Rr + 0.02, Rr + 0.02, 0.02, sd * 0.03, 0, 0, WELL, 'x', seg);
  else { const g = new THREE.TorusGeometry(Rr - 0.03, 0.05, 4, seg); g.rotateY(Math.PI / 2); w.add(g, alloy2); }
  for (const sd of [1, -1]) {
    const fx = sd * (bike ? 0.2 : 0.4), mk = (g, m, x = fx) => { g.rotateZ(-Math.PI / 2); if (sd < 0) g.rotateY(Math.PI); g.translate(x, 0, 0); w.add(g, m); };
    // rim lip
    { const g = new THREE.TorusGeometry(Rr - 0.02, 0.035, 5, seg); g.rotateY(Math.PI / 2); g.translate(sd * (bike ? 0.26 : 0.44), 0, 0); w.add(g, alloy); }
    if (!bike) mk(new THREE.CylinderGeometry(Rr * 0.8, Rr * 0.8, 0.03, 14), disc, sd * 0.2); else { const g = new THREE.RingGeometry(0.3, 0.52, 14); g.rotateY(sd * Math.PI / 2); g.translate(sd * 0.34, 0, 0); w.add(g, M(0x8a8e94, 0.8)); const g2 = new THREE.RingGeometry(0.3, 0.52, 14); g2.rotateY(-sd * Math.PI / 2); g2.translate(sd * 0.33, 0, 0); w.add(g2, M(0x8a8e94, 0.8)); }
    if (design === 2) { // steel wheel with dog-dish cap
      mk(new THREE.CylinderGeometry(Rr - 0.03, Rr - 0.03, 0.05, seg), dark ? M(0x0e0f11, 0.5) : M(0x9a9ea4, 0.7), sd * 0.36); mk(new THREE.CylinderGeometry(0.2, 0.32, 0.1, 14), hub, sd * 0.42);
      for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; w.cyl(0.045, 0.045, 0.02, sd * 0.39, Math.cos(a) * (Rr - 0.16), Math.sin(a) * (Rr - 0.16), WELL, 'x', 6); }
    } else {
      const n = design === 0 ? 5 : design === 1 ? 10 : design === 3 ? 6 : 5, sw = design === 0 ? 0.2 : design === 1 ? 0.075 : design === 3 ? 0.24 : 0.07, st = design === 3 ? 0.14 : bike ? 0.06 : 0.09;
      for (let k = 0; k < n; k++) { const a = k / n * Math.PI * 2, g = new THREE.BoxGeometry(st, Rr - 0.1, sw); g.translate(0, (Rr - 0.1) / 2 + 0.08, 0); g.rotateX(a); g.translate(fx - sd * (bike ? 0.12 : 0.04), 0, 0); w.add(g, alloy); if (design === 0) { const g2 = new THREE.BoxGeometry(st * 0.6, 0.2, sw * 1.9); g2.translate(0, Rr - 0.12, 0); g2.rotateX(a); g2.translate(fx - sd * 0.05, 0, 0); w.add(g2, alloy); } }
      mk(new THREE.CylinderGeometry(design === 3 ? 0.22 : 0.15, design === 3 ? 0.3 : 0.2, 0.12, 12), hub, sd * (bike ? 0.16 : 0.4));
      if (design === 3) for (let k = 0; k < 6; k++) { const a = (k + 0.5) / 6 * Math.PI * 2; w.cyl(0.035, 0.035, 0.04, sd * 0.46, Math.cos(a) * 0.2, Math.sin(a) * 0.2, STEEL, 'x', 6); }
    }
  }
  return w.build();
}

// seated occupant (bust) — vertex colour channels: r skin, g shirt, b hair
export function occupantGeometry() {
  const o = new Soup(), SK = { c: [1, 0, 0], pm: 0, lamp: 0, sh: 0 }, SH = { c: [0, 1, 0], pm: 0, lamp: 0, sh: 0 }, HR = { c: [0, 0, 1], pm: 0, lamp: 0, sh: 0 };
  o.ball(0.19, 0.27, 0.13, 0, 0.27, -0.03, SH, 8, 6); o.ball(0.21, 0.09, 0.13, 0, 0.44, -0.05, SH, 8, 5);
  o.cyl(0.045, 0.05, 0.1, 0, 0.56, -0.04, SK, 'y', 6); o.ball(0.098, 0.118, 0.108, 0, 0.7, -0.03, SK, 9, 7);
  { const g = new THREE.SphereGeometry(1, 9, 5, 0, Math.PI * 2, 0, Math.PI * 0.55); o.add(g, HR, o.xf(0, 0.715, -0.04, -0.25, 0, 0, 0.104, 0.118, 0.115)); }
  for (const sd of [1, -1]) { o.rod(sd * 0.2, 0.44, -0.04, sd * 0.24, 0.24, 0.12, 0.05, SH, 5); o.rod(sd * 0.24, 0.24, 0.12, sd * 0.14, 0.3, 0.4, 0.04, SK, 5); }
  o.box(0.3, 0.12, 0.42, 0, 0.02, 0.18, SH);
  const g = o.build(); g.deleteAttribute('aM'); return g;
}
