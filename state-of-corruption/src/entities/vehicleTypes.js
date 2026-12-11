// Vehicle catalogue + procedural body geometry. Local space: +z forward, +x left, y up, origin on the ground at the centre.
// Bodies are lofted shells: cross-sections swept along the length, with wheel arches, a glazed greenhouse, sculpted bumpers,
// engineered lamp clusters and an interior. Three detail levels: 0 hero (close range on High/Ultra), 1 mid, 2 far.
// Every vertex carries a material: colour, paint mask, lamp channel, shine, part (hinged panels and damage) and an atlas uv
// (number plates, emblems, grille mesh, instruments, LED cells, tyre lettering; everything else samples a white texel).
import * as THREE from 'three';

// accel m/s^2, top m/s, brake m/s^2, grip (lateral damping 1/s), gripG (max lateral accel), steer rad.  `st` = styling only.
// A car that has caught fire burns for this long (seconds) and then goes up: the same for every cause of the fire.
export const BURN_T = 8;
export const VT = {
  brigand: { name: 'Vortex Brigand', cls: 'Muscle', kind: 'car', L: 4.95, W: 1.94, H: 1.33, gc: 0.21, wr: 0.36, wb: 2.9, belt: 0.86, nose: 0.76, tail: 0.86, cowl: 0.7, deck: -1.74, wind: 0.56, rear: 0.5, accel: 10.5, top: 60, brake: 15, grip: 7.2, gripG: 15, steer: 0.6, mass: 1.65, rwd: true, slip: 4.2, health: 1100, price: 42000, scoop: true, tier: 3, colors: [0x15161a, 0x8a1616, 0x1a3566, 0xc8881c, 0x3c3f45, 0x1f5a3a, 0xd8d4c8],
    st: { rcF: 0.13, rxF: 0.1, dnF: 0.03, upF: 0.03, rcR: 0.14, rxR: 0.1, dnR: 0.03, taperF: 0.035, taperR: 0.05, flareF: 0.025, flareR: 0.05, waist: 0.03, beltRise: 0.04, hoodArc: 0.02, tumble: 0.2, doors: 2, bpillar: false, cp: 0.6, rearFrame: true, head: 'quad', tailStyle: 'triple', grille: 'full', rim: 0, stripes: 0xe8e4d8, duck: 0.05, exhaust: 2, archGap: 0.06, chromeBumper: true, rHood: 0.08 } },
  calder: { name: 'Calder', cls: 'Sedan', kind: 'car', L: 4.7, W: 1.84, H: 1.44, gc: 0.2, wr: 0.33, wb: 2.75, belt: 0.9, nose: 0.74, tail: 0.92, cowl: 0.84, deck: -1.56, wind: 0.64, rear: 0.42, accel: 6.4, top: 45, brake: 13, grip: 8.5, gripG: 12.5, steer: 0.6, mass: 1.45, slip: 5, health: 900, price: 14000, tier: 1,
    st: { rcF: 0.26, rxF: 0.2, dnF: 0.08, head: 'rect', tailStyle: 'rect', grille: 'slot', rim: 2, valance: true } },
  okami: { name: 'Okami', cls: 'Compact', kind: 'car', L: 4.0, W: 1.74, H: 1.46, gc: 0.2, wr: 0.31, wb: 2.5, belt: 0.9, nose: 0.78, tail: 0.94, cowl: 0.92, deck: -1.74, wind: 0.58, rear: 0.34, accel: 6.8, top: 43, brake: 13.5, grip: 9.2, gripG: 13.5, steer: 0.64, mass: 1.15, slip: 5, health: 800, price: 9500, tier: 1, colors: [0xd8dadd, 0xc23a2a, 0x2a62b8, 0x3fa06a, 0xe0b428, 0x2a2c32, 0x8fa8b8, 0xe87a2a],
    st: { rcF: 0.3, rxF: 0.24, dnF: 0.1, rcR: 0.14, rxR: 0.12, dnR: 0.03, taperF: 0.07, hoodArc: 0.04, cp: 0.2, head: 'round', tailStyle: 'tall', grille: 'smile', rim: 2, roofSpoiler: true, valance: true, tumble: 0.13, rRoof: 0.12 } },
  vesta: { name: 'Vesta Regent', cls: 'Luxury', kind: 'car', L: 5.05, W: 1.92, H: 1.44, gc: 0.2, wr: 0.36, wb: 3.05, belt: 0.93, nose: 0.82, tail: 0.92, cowl: 0.86, deck: -1.66, wind: 0.66, rear: 0.5, accel: 8.2, top: 56, brake: 14.5, grip: 8.6, gripG: 14.5, steer: 0.58, mass: 1.9, slip: 5, health: 1100, price: 68000, tier: 3, colors: [0x0e0f12, 0xdcdde0, 0x2a2e36, 0x1a2644, 0x5a5e66, 0x3a1518, 0x6a5a44],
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
  cabbie: { name: 'Cabbie', cls: 'Taxi', kind: 'car', L: 4.7, W: 1.84, H: 1.44, gc: 0.2, wr: 0.33, wb: 2.75, belt: 0.9, nose: 0.76, tail: 0.92, cowl: 0.84, deck: -1.56, wind: 0.62, rear: 0.4, accel: 7, top: 47, brake: 13.5, grip: 8.6, gripG: 13, steer: 0.6, mass: 1.5, slip: 5, health: 1000, price: 0, taxi: true, tier: 1, colors: [0xe6b214],
    st: { rcF: 0.2, rxF: 0.16, dnF: 0.05, head: 'rect', tailStyle: 'rect', grille: 'bar', rim: 2, valance: true } },
  cruiser: { name: 'PVPD Cruiser', cls: 'Police', kind: 'car', L: 4.95, W: 1.9, H: 1.46, gc: 0.2, wr: 0.35, wb: 2.95, belt: 0.92, nose: 0.8, tail: 0.94, cowl: 0.88, deck: -1.6, wind: 0.64, rear: 0.46, accel: 10.5, top: 63, brake: 16, grip: 9, gripG: 16.5, steer: 0.6, mass: 1.8, rwd: true, slip: 5, health: 1300, price: 0, lightbar: 'bar', police: true, tier: 9, colors: [0xe4e5e8],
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

// fictional makes: [make, emblem index in the atlas, model script on the tail]
export const MAKES = {
  brigand: ['VORTEX', 0, 'BRIGAND'], calder: ['CALDER', 1, 'CALDER'], okami: ['OKAMI', 2, 'OKAMI'], vesta: ['VESTA', 3, 'REGENT'], tempest: ['TEMPEST', 4, 'GT'], vireo: ['VIREO', 5, 'VIREO S'],
  mesa: ['MESA', 6, 'MESA XL'], warden: ['WARDEN', 7, 'WARDEN'], bulldog: ['BULLDOG', 8, 'BULLDOG'], cabbie: ['CALDER', 1, 'CABBIE'], cruiser: ['CALDER', 1, 'INTERCEPTOR'], packrat: ['PACKRAT', 9, 'PACKRAT'],
  medic: ['PACKRAT', 9, 'RESCUE'], bastion: ['BASTION', 10, 'BASTION'], atlas: ['ATLAS', 11, 'HAULER'], metro: ['METRO', 12, 'CITYLINE'], wasp: ['WASP', 13, '600'],
};
const SCRIPT = Object.fromEntries(Object.keys(MAKES).map((k, i) => [k, i]));

// ------------------------------------------------------------------ decal atlas layout (1024 px; v = 1 at the top of the canvas)
const AT = 1024;
const RC = (x, y, w, h) => ({ u0: (x + 0.5) / AT, u1: (x + w - 0.5) / AT, v0: 1 - (y + h - 0.5) / AT, v1: 1 - (y + 0.5) / AT });
export const ATLAS = {
  size: AT, white: RC(8, 968, 48, 48), plate: RC(0, 16, 128, 64), plates: 8,
  badge: (i) => RC((i % 16) * 64, 80, 64, 64), script: (i) => RC((i % 4) * 256, 144 + Math.floor(i / 4) * 32, 256, 32),
  grille: (i) => RC(i * 256, 304, 256, 128), gauge: (i) => RC(i * 256, 432, 256, 96), led: (i) => RC(i * 256, 528, 256, 64),
  tyre: RC(0, 592, 1024, 64), text: (i) => RC((i % 4) * 256, 656 + Math.floor(i / 4) * 64, 256, 64),
};
const WU = (ATLAS.white.u0 + ATLAS.white.u1) / 2, WV = (ATLAS.white.v0 + ATLAS.white.v1) / 2;
const PLATE_TXT = ['4KD 219', 'PV 7731', '8GT 442', '2MX 905', '6LQ 338', 'CRX 417', '5HB 760', '1NV 092'];

// ------------------------------------------------------------------ geometry toolkit
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), c01 = (v) => clamp(v, 0, 1), smooth = (t) => { t = c01(t); return t * t * (3 - 2 * t); }, lerp = (a, b, t) => a + (b - a) * t;
const _lin = new Map();
function lin(hex) { let c = _lin.get(hex); if (!c) { const k = new THREE.Color(hex); c = [k.r, k.g, k.b]; _lin.set(hex, c); } return c; }
// vertex material: colour, paint mask (takes the per-car colour), lamp channel, shine (0 matte .. 1 mirror), optional part and atlas rect
const M = (hex, sh = 0.35, lamp = 0) => ({ c: lin(hex), pm: 0, lamp, sh });
const MR = (hex, sh, rect, lamp = 0, pm = 0) => ({ c: lin(hex), pm, lamp, sh, rect });
const PAINT = { c: [1, 1, 1], pm: 1, lamp: 0, sh: 1 };
const GLASS = { c: lin(0x0b1116), pm: 0, lamp: 0, sh: 1, glass: true };
const GW = (part, base = GLASS) => ({ ...base, part });
const LENS = { c: lin(0xb4bec8), pm: 0, lamp: 0, sh: 1, glass: true };
const DARK = M(0x0b0b0d, 0.15), BLACK = M(0x08080a, 0.9), TRIM = M(0x141518, 0.4), RUBBER = M(0x0a0a0b, 0.1), CHROME = M(0xc4c8ce, 1), STEEL = M(0x8a8e94, 0.75), CLAD = M(0x16171a, 0.3), LINER = M(0x101114, 0.05), WELL = M(0x050506, 0.02);
const SATIN = M(0x1a1b1e, 0.55), HOUSING = M(0x2a2d33, 0.95), SEAM = M(0x050506, 0.1);
// lamp channels (see the vehicle shader): 1/2 head L/R, 3/4 tail L/R, 5/6 indicator L/R, 7 reverse, 8 brake, 9/10/11 emergency red/blue/white,
// 12 marker (with the lights), 13 always on, 14 daytime running, 15 instruments
const L_HEAD = (s) => M(0xdfe6ee, 1, s > 0 ? 1 : 2), L_TAIL = (s) => M(0x7a0a0a, 0.9, s > 0 ? 3 : 4), L_IND = (s) => M(0xc8741a, 0.9, s > 0 ? 5 : 6), L_REV = M(0xd8dce0, 0.9, 7), L_BRAKE = M(0x700808, 0.9, 8), L_MARK = (hex) => M(hex, 0.8, 12);
const L_DRL = M(0xe4ecf4, 1, 14), L_HEADR = (s) => MR(0xdfe6ee, 1, ATLAS.led(2), s > 0 ? 1 : 2), L_TAILLED = (s) => MR(0x8a0c0c, 0.9, ATLAS.led(0), s > 0 ? 3 : 4);
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _mx = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _sc = new THREE.Vector3(1, 1, 1);
function quadN(a, b, c, d) { // (c-a) x (d-b)
  const ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2], vx = d[0] - b[0], vy = d[1] - b[1], vz = d[2] - b[2];
  return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
}
function norm(n) { const l = Math.hypot(n[0], n[1], n[2]); if (l < 1e-9) return [0, 1, 0]; return [n[0] / l, n[1] / l, n[2] / l]; }
const rectUV = (r, a, b) => [r.u0 + (r.u1 - r.u0) * a, r.v0 + (r.v1 - r.v0) * b];

// Triangle soup in growable typed arrays: position, normal, colour, atlas uv, aM = (paint mask, lamp channel, shine, part)
class Soup {
  constructor(cap = 8192) { this.n = 0; this.cap = 0; this.part = 0; this.grow(cap); }
  grow(cap) {
    const n = this.n, f = (o, k) => { const a = new Float32Array(cap * k); if (o) a.set(o.subarray(0, n * k)); return a; };
    this.P = f(this.P, 3); this.N = f(this.N, 3); this.C = f(this.C, 3); this.U = f(this.U, 2); this.A = f(this.A, 4); this.cap = cap;
  }
  vert(P, N, m, uv) {
    if (this.n >= this.cap) this.grow(this.cap * 2);
    const i = this.n++, a = i * 3, b = i * 2, d = i * 4, c = m.c;
    this.P[a] = P[0]; this.P[a + 1] = P[1]; this.P[a + 2] = P[2]; this.N[a] = N[0]; this.N[a + 1] = N[1]; this.N[a + 2] = N[2];
    this.C[a] = c[0]; this.C[a + 1] = c[1]; this.C[a + 2] = c[2];
    if (uv) { this.U[b] = uv[0]; this.U[b + 1] = uv[1]; } else { this.U[b] = WU; this.U[b + 1] = WV; }
    this.A[d] = m.pm; this.A[d + 1] = m.lamp; this.A[d + 2] = m.sh; this.A[d + 3] = m.part ?? this.part;
  }
  tri(a, b, c, na, nb, nc, m, ua, ub, uc) { this.vert(a, na, m, ua); this.vert(b, nb, m, ub); this.vert(c, nc, m, uc); }
  quad(a, b, c, d, na, nb, nc, nd, m, ua, ub, uc, ud) { this.tri(a, b, c, na, nb, nc, m, ua, ub, uc); this.tri(a, c, d, na, nc, nd, m, ua, uc, ud); }
  flat(a, b, c, d, m, uvs) { const n = norm(quadN(a, b, c, d)); if (uvs) this.quad(a, b, c, d, n, n, n, n, m, uvs[0], uvs[1], uvs[2], uvs[3]); else this.quad(a, b, c, d, n, n, n, n, m); }
  add(geo, m, mat) {
    const g = geo.index ? geo.toNonIndexed() : geo; if (mat) g.applyMatrix4(mat);
    const P = g.attributes.position.array, N = g.attributes.normal.array, r = m.rect, UV = r && g.attributes.uv ? g.attributes.uv.array : null;
    for (let i = 0, k = 0; i < P.length; i += 3, k += 2) this.vert([P[i], P[i + 1], P[i + 2]], [N[i], N[i + 1], N[i + 2]], m, UV ? rectUV(r, UV[k], UV[k + 1]) : null);
    return this;
  }
  xf(x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) { _e.set(rx, ry, rz, 'YXZ'); _q.setFromEuler(_e); _v1.set(x, y, z); _sc.set(sx, sy, sz); return _mx.compose(_v1, _q, _sc); }
  box(w, h, d, x, y, z, m, rx = 0, ry = 0, rz = 0) { return this.add(new THREE.BoxGeometry(w, h, d), m, this.xf(x, y, z, rx, ry, rz)); }
  // rounded box: seg even (4 = one segment per edge arc, 6 = two)
  rbox(w, h, d, rad, x, y, z, m, rx = 0, ry = 0, rz = 0, seg = 4) {
    const g = new THREE.BoxGeometry(1, 1, 1, seg, seg, seg), P = g.attributes.position, N = g.attributes.normal, H = [w / 2, h / 2, d / 2], rr = Math.min(rad, w / 2, h / 2, d / 2) * 0.999, I = H.map((v) => v - rr), mh = seg / 2;
    const f = (t, a) => { const k = Math.round((t + 0.5) * seg) - mh, j = Math.abs(k); return Math.sign(k) * (j === 0 ? 0 : j === 1 ? I[a] : I[a] + rr * (j - 1) / Math.max(1, mh - 1)); };
    for (let i = 0; i < P.count; i++) {
      const p = [f(P.getX(i), 0), f(P.getY(i), 1), f(P.getZ(i), 2)], c = [clamp(p[0], -I[0], I[0]), clamp(p[1], -I[1], I[1]), clamp(p[2], -I[2], I[2])];
      let nx = p[0] - c[0], ny = p[1] - c[1], nz = p[2] - c[2]; const l = Math.hypot(nx, ny, nz);
      if (l < 1e-7) { nx = N.getX(i); ny = N.getY(i); nz = N.getZ(i); P.setXYZ(i, p[0], p[1], p[2]); } else { nx /= l; ny /= l; nz /= l; P.setXYZ(i, c[0] + nx * rr, c[1] + ny * rr, c[2] + nz * rr); }
      N.setXYZ(i, nx, ny, nz);
    }
    return this.add(g, m, this.xf(x, y, z, rx, ry, rz));
  }
  // cylinder along an axis ('x' | 'y' | 'z')
  cyl(r0, r1, len, x, y, z, m, axis = 'y', seg = 10, open = false) { const g = new THREE.CylinderGeometry(r0, r1, len, seg, 1, open); if (axis === 'x') g.rotateZ(Math.PI / 2); else if (axis === 'z') g.rotateX(Math.PI / 2); g.translate(x, y, z); return this.add(g, m); }
  ball(rx, ry, rz, x, y, z, m, ws = 10, hs = 7) { const g = new THREE.SphereGeometry(1, ws, hs); return this.add(g, m, this.xf(x, y, z, 0, 0, 0, rx, ry, rz)); }
  // square-section bar between two points
  bar(x0, y0, z0, x1, y1, z1, t, m, t2 = t, up = null) {
    const len = Math.hypot(x1 - x0, y1 - y0, z1 - z0), g = new THREE.BoxGeometry(t, t2, len);
    const mm = new THREE.Matrix4().lookAt(_v1.set(x0, y0, z0), _v2.set(x1, y1, z1), (up ? new THREE.Vector3(up[0], up[1], up[2]) : new THREE.Vector3(0, 1, 0))); g.applyMatrix4(mm); g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); return this.add(g, m);
  }
  rod(x0, y0, z0, x1, y1, z1, r, m, seg = 6) {
    const len = Math.hypot(x1 - x0, y1 - y0, z1 - z0), g = new THREE.CylinderGeometry(r, r, len, seg); g.rotateX(Math.PI / 2);
    const mm = new THREE.Matrix4().lookAt(_v1.set(x0, y0, z0), _v2.set(x1, y1, z1), new THREE.Vector3(0, 1, 0)); g.applyMatrix4(mm); g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); return this.add(g, m);
  }
  // textured quad: centre, screen-right and up axes as seen by someone looking at it
  decal(c, r, u, w, h, m, rect, lift = 0) {
    const n = norm([r[1] * u[2] - r[2] * u[1], r[2] * u[0] - r[0] * u[2], r[0] * u[1] - r[1] * u[0]]);
    const P = (sx, sy) => [c[0] + (r[0] * sx * w + u[0] * sy * h) / 2 + n[0] * lift, c[1] + (r[1] * sx * w + u[1] * sy * h) / 2 + n[1] * lift, c[2] + (r[2] * sx * w + u[2] * sy * h) / 2 + n[2] * lift];
    this.quad(P(-1, -1), P(1, -1), P(1, 1), P(-1, 1), n, n, n, n, m, [rect.u0, rect.v0], [rect.u1, rect.v0], [rect.u1, rect.v1], [rect.u0, rect.v1]);
  }
  // flat disc facing +-z (badges, lamps): uv maps the disc into rect
  disc(x, y, z, r, dir, m, rect, seg = 16) {
    const nn = [0, 0, dir], c = [x, y, z], cu = rect ? rectUV(rect, 0.5, 0.5) : null;
    for (let i = 0; i < seg; i++) {
      const a0 = i / seg * Math.PI * 2, a1 = (i + 1) / seg * Math.PI * 2, p0 = [x + Math.cos(a0) * r, y + Math.sin(a0) * r, z], p1 = [x + Math.cos(a1) * r, y + Math.sin(a1) * r, z];
      const u0 = rect ? rectUV(rect, 0.5 + 0.5 * Math.cos(a0) * dir, 0.5 + 0.5 * Math.sin(a0)) : null, u1 = rect ? rectUV(rect, 0.5 + 0.5 * Math.cos(a1) * dir, 0.5 + 0.5 * Math.sin(a1)) : null;
      if (dir > 0) this.tri(c, p0, p1, nn, nn, nn, m, cu, u0, u1); else this.tri(c, p1, p0, nn, nn, nn, m, cu, u1, u0);
    }
  }
  get tris() { return this.n / 3; }
  build() {
    const g = new THREE.BufferGeometry(), n = this.n;
    g.setAttribute('position', new THREE.BufferAttribute(this.P.slice(0, n * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(this.N.slice(0, n * 3), 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.C.slice(0, n * 3), 3)); g.setAttribute('uv', new THREE.BufferAttribute(this.U.slice(0, n * 2), 2));
    g.setAttribute('aM', new THREE.BufferAttribute(this.A.slice(0, n * 4), 4));
    this.P = this.N = this.C = this.U = this.A = null; this.cap = 0; // the scratch arrays go now: closures kept for mod parts hold this soup's scope alive (tens of MB over all types)
    g.computeBoundingSphere(); return g;
  }
}

// Sweep cross-sections along z. sec(z) -> { yLow, yC, r, ys[], sx(y), ty(x), xin, tf?[], bow?(x) }.  Ring order: left sill -> over the top -> right sill.
// hard: half-ring indices where the shading is not smoothed across (feature lines)
function buildShell(zs, sec, nC, nT, hard = []) {
  const n = zs.length, rows = [], secs = []; let K = 0, nS = 0;
  for (let i = 0; i < n; i++) {
    const z = zs[i], p = sec(z), half = []; secs.push(p); nS = p.ys.length;
    for (const y0 of p.ys) { const y = clamp(y0, p.yLow, p.yC); half.push([p.sx(y), y, z]); }
    const cx = p.sx(p.yC) - p.r;
    for (let k = 1; k <= nC; k++) { const a = k / nC * Math.PI / 2; half.push([cx + Math.cos(a) * p.r, p.yC + Math.sin(a) * p.r, z]); }
    const xin = Math.min(p.xin || 0, cx - 0.004);
    for (let k = 1; k <= nT; k++) { const f = p.tf ? p.tf[k - 1] : k / nT, x = cx - (cx - xin) * f; half.push([x, p.ty(x), z + (p.bow ? p.bow(x) : 0)]); }
    K = half.length; const ring = half.slice(); for (let j = K - 1; j >= 0; j--) ring.push([-half[j][0], half[j][1], half[j][2]]);
    rows.push(ring);
  }
  const R = 2 * K, z3 = () => rows.map((r) => r.map(() => [0, 0, 0])), NL = z3(), NU = z3();
  for (let i = 0; i < n - 1; i++) {
    if (zs[i + 1] - zs[i] < 0.006) continue; // slivers at arch legs / cut-outs do not bend the shading
    for (let r = 0; r < R - 1; r++) {
      if (r === K - 1) continue; const q = quadN(rows[i][r], rows[i][r + 1], rows[i + 1][r + 1], rows[i + 1][r]);
      for (const [a, b, T] of [[i, r, NU], [i + 1, r, NU], [i, r + 1, NL], [i + 1, r + 1, NL]]) { const t = T[a][b]; t[0] += q[0]; t[1] += q[1]; t[2] += q[2]; }
    }
  }
  const hardR = new Uint8Array(R); for (const h of hard) if (h > 0 && h < K - 1) { hardR[h] = 1; hardR[R - 1 - h] = 1; }
  const NS = z3(), nrm = (t, r) => { const l = Math.hypot(t[0], t[1], t[2]); return l < 1e-9 ? (r < K ? [1, 0, 0] : [-1, 0, 0]) : [t[0] / l, t[1] / l, t[2] / l]; };
  for (let i = 0; i < n; i++) {
    if (!(secs[i].xin > 0)) { for (const T of [NL, NU]) { const a = T[i][K - 1], b = T[i][K]; const s = [a[0] + b[0], a[1] + b[1], a[2] + b[2]]; T[i][K - 1] = s; T[i][K] = s.slice(); } }
    for (let r = 0; r < R; r++) { const l = NL[i][r], u = NU[i][r]; NS[i][r] = nrm([l[0] + u[0], l[1] + u[1], l[2] + u[2]], r); if (hardR[r]) { NL[i][r] = nrm(l, r); NU[i][r] = nrm(u, r); } }
  }
  return { zs, rows, NS, NL, NU, hardR, K, n, nS, nC, nT, secs };
}
// cls(reg, k, zm, ym, xm, side) -> vertex material or null.  reg: 0 side band k, 1 corner, 2 top band k (0 = outer).  o.part(reg, k, zm, xm, side) -> part id
function emitShell(sh, cls, body, glass, o = {}) {
  const { rows, NS, NL, NU, hardR, K, n, nS, nC } = sh, R = 2 * K;
  const vn = (i, r, upper) => (hardR[r] ? (upper ? NL[i][r] : NU[i][r]) : NS[i][r]);
  for (let i = 0; i < n - 1; i++) for (let r = 0; r < R - 1; r++) {
    if (r === K - 1) continue;
    const j = r < K ? r : R - 2 - r, side = r < K ? 1 : -1;
    const A = rows[i][r], B = rows[i][r + 1], C = rows[i + 1][r + 1], D = rows[i + 1][r];
    const reg = j < nS - 1 ? 0 : j < nS - 1 + nC ? 1 : 2, k = reg === 0 ? j : reg === 1 ? j - (nS - 1) : j - (nS - 1 + nC);
    const zm = (A[2] + B[2] + C[2] + D[2]) / 4, ym = (A[1] + B[1] + C[1] + D[1]) / 4, xm = Math.abs(A[0] + B[0] + C[0] + D[0]) / 4;
    const m = cls(reg, k, zm, ym, xm, side); if (!m) continue;
    const sink = m.glass ? (glass || body) : body, mm = m.glass && !glass ? o.glassAs : m;
    const na = vn(i, r, 0), nb = vn(i, r + 1, 1), nc = vn(i + 1, r + 1, 1), nd = vn(i + 1, r, 0);
    sink.part = o.part ? o.part(reg, k, zm, xm, side) || 0 : 0;
    sink.quad(A, B, C, D, na, nb, nc, nd, mm);
    if (o.under && (sink.part === 1 || sink.part === 2)) { // the underside of an opening panel (seen when it is torn open)
      const t = 0.012, f = (P, Nn) => [P[0] - Nn[0] * t, P[1] - Nn[1] * t, P[2] - Nn[2] * t], g = (Nn) => [-Nn[0], -Nn[1], -Nn[2]];
      body.quad(f(D, nd), f(C, nc), f(B, nb), f(A, na), g(nd), g(nc), g(nb), g(na), o.under);
    }
    if (o.liner && !m.glass && zm > o.liner[0] && zm < o.liner[1]) { // inner skin so the cabin is not see-through
      const t = 0.018, f = (P, Nn) => [P[0] - Nn[0] * t, P[1] - Nn[1] * t, P[2] - Nn[2] * t], g = (Nn) => [-Nn[0], -Nn[1], -Nn[2]];
      body.part = sink.part === 7 || sink.part === 8 || sink.part === 17 || sink.part === 18 ? sink.part : 9; body.quad(f(D, nd), f(C, nc), f(B, nb), f(A, na), g(nd), g(nc), g(nb), g(na), o.linerM || LINER);
    }
  }
  body.part = 0; if (glass) glass.part = 0;
  const cap = (i, m, front) => { const ring = rows[i], nz = [0, 0, front ? 1 : -1]; for (let r = 0; r < K - 1; r++) { const A = ring[r], B = ring[r + 1], C = ring[R - 2 - r], D = ring[R - 1 - r]; if (front) body.quad(A, B, C, D, nz, nz, nz, nz, m); else body.quad(D, C, B, A, nz, nz, nz, nz, m); } };
  if (o.capF) cap(n - 1, o.capF, true);
  if (o.capR) cap(0, o.capR, false);
}
// a grid of points laid on a surface, pushed out along its normals; uvf(a, b) -> atlas uv for grid node a, b
function emitGrid(sink, grid, m, off, want, uvf) {
  const na = grid.length, nb = grid[0].length, N = grid.map((r) => r.map(() => [0, 0, 0]));
  let sx = 0, sy = 0, sz = 0;
  for (let a = 0; a < na - 1; a++) for (let b = 0; b < nb - 1; b++) { const q = quadN(grid[a][b], grid[a][b + 1], grid[a + 1][b + 1], grid[a + 1][b]); sx += q[0]; sy += q[1]; sz += q[2]; for (const [i, j] of [[a, b], [a, b + 1], [a + 1, b + 1], [a + 1, b]]) { const t = N[i][j]; t[0] += q[0]; t[1] += q[1]; t[2] += q[2]; } }
  const flip = sx * want[0] + sy * want[1] + sz * want[2] < 0, sg = flip ? -1 : 1;
  const P = grid.map((r, a) => r.map((p, b) => { const t = N[a][b], l = Math.hypot(t[0], t[1], t[2]); const nn = l < 1e-9 ? want : [sg * t[0] / l, sg * t[1] / l, sg * t[2] / l]; N[a][b] = nn; return [p[0] + nn[0] * off, p[1] + nn[1] * off, p[2] + nn[2] * off]; }));
  const U = uvf ? (a, b) => uvf(a / (na - 1), b / (nb - 1)) : () => undefined;
  for (let a = 0; a < na - 1; a++) for (let b = 0; b < nb - 1; b++) {
    if (flip) sink.quad(P[a + 1][b], P[a + 1][b + 1], P[a][b + 1], P[a][b], N[a + 1][b], N[a + 1][b + 1], N[a][b + 1], N[a][b], m, U(a + 1, b), U(a + 1, b + 1), U(a, b + 1), U(a, b));
    else sink.quad(P[a][b], P[a][b + 1], P[a + 1][b + 1], P[a + 1][b], N[a][b], N[a][b + 1], N[a + 1][b + 1], N[a + 1][b], m, U(a, b), U(a, b + 1), U(a + 1, b + 1), U(a + 1, b));
  }
}
function surfSide(p, y, z, s) {
  y = clamp(y, p.yLow, p.yC + p.r * 0.985);
  if (y <= p.yC) return [s * p.sx(y), y, z];
  const a = Math.asin((y - p.yC) / p.r); return [s * (p.sx(p.yC) - p.r + p.r * Math.cos(a)), y, z];
}
// patch on the flank between two heights; m may be a function of side (+1 left, -1 right).  o.uv: atlas rect, read front-to-back on either side
function sidePatch(sink, sec, z0, z1, y0, y1, m, o = {}) {
  if (z1 < z0) { const t = z0; z0 = z1; z1 = t; }
  const nz = o.nz || Math.max(1, Math.ceil((z1 - z0) / 0.14)), ny = o.ny || 2, off = o.off ?? 0.006;
  for (const s of (o.side ? [o.side] : [1, -1])) {
    const grid = [];
    for (let a = 0; a <= nz; a++) { const z = z0 + (z1 - z0) * a / nz, p = sec(z), row = []; for (let b = 0; b <= ny; b++) row.push(surfSide(p, y0 + (y1 - y0) * b / ny, z, s)); grid.push(row); }
    const r = o.uv; emitGrid(sink, grid, typeof m === 'function' ? m(s) : m, off, [s, 0, 0], r ? (a, b) => rectUV(r, s > 0 ? 1 - a : a, b) : null);
  }
}
function surfTop(p, x, z) { const cx = p.sx(p.yC) - p.r, ax = clamp(Math.abs(x), Math.min(p.xin || 0, cx), cx); return [Math.sign(x) * ax, p.ty(ax), z + (p.bow ? p.bow(ax) : 0)]; }
// patch on the top surface (hood, roof, deck, windshield) between two x positions
function topPatch(sink, sec, z0, z1, x0, x1, m, o = {}) {
  if (z1 < z0) { const t = z0; z0 = z1; z1 = t; }
  const nz = o.nz || Math.max(1, Math.ceil((z1 - z0) / 0.14)), nx = o.nx || Math.max(1, Math.ceil(Math.abs(x1 - x0) / 0.2)), off = o.off ?? 0.006;
  const grid = [];
  for (let a = 0; a <= nz; a++) { const z = z0 + (z1 - z0) * a / nz, p = sec(z), row = []; for (let b = 0; b <= nx; b++) row.push(surfTop(p, x0 + (x1 - x0) * b / nx, z)); grid.push(row); }
  emitGrid(sink, grid, m, off, [0, 1, 0], o.uv ? (a, b) => rectUV(o.uv, o.uvFlip ? 1 - b : b, o.uvFlip ? 1 - a : a) : null);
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
  const seg = lod === 2 ? 5 : lod === 0 ? 20 : 12;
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
      if (lod !== 2 && lipM) { // rolled lip: an outer rounded edge and an inner return
        const p0 = [s * (xo(a0) + 0.012), wr + ra * s0, zw + ra * c0], p1 = [s * (xo(a1) + 0.012), wr + ra * s1, zw + ra * c1], ri = ra - 0.035, q0 = [s * (xo(a0) - 0.02), wr + ri * s0, zw + ri * c0], q1 = [s * (xo(a1) - 0.02), wr + ri * s1, zw + ri * c1];
        const nl0 = norm([s * 0.8, -s0 * 0.6, -c0 * 0.6]), nl1 = norm([s * 0.8, -s1 * 0.6, -c1 * 0.6]);
        if (s > 0) body.quad(p0, q0, q1, p1, nl0, nl0, nl1, nl1, lipM); else body.quad(p0, p1, q1, q0, nl0, nl1, nl1, nl0, lipM);
        if (lod === 0) { const ro = ra + 0.018, r0 = [s * (xo(a0) + 0.004), wr + ro * s0, zw + ro * c0], r1 = [s * (xo(a1) + 0.004), wr + ro * s1, zw + ro * c1], no0 = norm([s * 0.5, s0, c0]), no1 = norm([s * 0.5, s1, c1]); if (s > 0) body.quad(r0, p0, p1, r1, no0, nl0, nl1, no1, lipM); else body.quad(r0, r1, p1, p0, no0, no1, nl1, nl0, lipM); }
      }
    }
  }
}
// a function of (x, z) sampled on a 2 cm grid as it is asked for and read back bilinearly (the seated-head check asks
// for the same few spots every frame)
function gridded(f, xr, z0, z1) {
  const R = 0.02, nx = Math.ceil(2 * xr / R) + 2, nz = Math.ceil((z1 - z0) / R) + 2, T = new Float32Array(nx * nz).fill(NaN);
  const at = (i, j) => { const k = j * nx + i; let v = T[k]; if (v !== v) v = T[k] = f(-xr + i * R, z0 + j * R); return v; };
  return (x, z) => {
    const fx = (x + xr) / R, fz = (z - z0) / R, i = Math.floor(fx), j = Math.floor(fz);
    if (i < 0 || j < 0 || i >= nx - 1 || j >= nz - 1) return f(x, z);
    const u = fx - i, v = fz - j;
    return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
  };
}
function seat(body, x, y, z, m, w = 0.5, rec = 0.22, hero = false) {
  if (!hero) {
    body.box(w, 0.13, 0.5, x, y - 0.07, z + 0.06, m);
    body.box(w - 0.03, 0.6, 0.11, x, y + 0.26, z - 0.2 - Math.sin(rec) * 0.26, m, -rec);
    body.box(0.24, 0.17, 0.09, x, y + 0.63, z - 0.24 - Math.sin(rec) * 0.6, m, -rec);
    return;
  }
  const by = y + 0.27, bz = z - 0.2 - Math.sin(rec) * 0.26, st = M(0x101113, 0.2);
  body.rbox(w - 0.08, 0.1, 0.48, 0.04, x, y - 0.075, z + 0.05, m, -0.06, 0, 0, 4);
  for (const sd of [1, -1]) body.rbox(0.08, 0.13, 0.46, 0.035, x + sd * (w / 2 - 0.045), y - 0.055, z + 0.05, m, -0.06, 0, sd * 0.22, 4);
  body.rbox(w - 0.1, 0.58, 0.09, 0.04, x, by, bz, m, -rec, 0, 0, 4);
  for (const sd of [1, -1]) body.rbox(0.085, 0.52, 0.13, 0.035, x + sd * (w / 2 - 0.05), by - 0.02, bz + 0.025, m, -rec, -sd * 0.3, 0, 4);
  const hy = y + 0.65, hz = z - 0.24 - Math.sin(rec) * 0.6; body.rbox(0.25, 0.16, 0.09, 0.04, x, hy, hz, m, -rec, 0, 0, 4);
  for (const sd of [1, -1]) body.rod(x + sd * 0.07, hy - 0.06, hz + 0.01, x + sd * 0.07, hy - 0.16, hz + 0.03, 0.007, STEEL, 5);
  body.box(w - 0.06, 0.05, 0.42, x, y - 0.15, z + 0.02, st);
}
function steeringWheel(body, x, y, z, hero = false, badge = 0) {
  if (!hero) { const g = new THREE.TorusGeometry(0.175, 0.02, 5, 14); body.add(g, TRIM, body.xf(x, y, z, 0.42, 0, 0)); body.bar(x, y, z, x, y - 0.06, z + 0.22, 0.05, TRIM); body.box(0.3, 0.035, 0.03, x, y, z, TRIM, 0.42); return; }
  const tilt = 0.42, g = new THREE.TorusGeometry(0.18, 0.019, 8, 32); body.add(g, M(0x121315, 0.3), body.xf(x, y, z, tilt, 0, 0));
  const ca = Math.cos(tilt), sa = Math.sin(tilt), P = (lx, ly, lz = 0) => [x + lx, y + ly * ca - lz * sa, z + ly * sa + lz * ca]; // wheel plane: x across, y up (tilted back)
  for (const [ax, ay] of [[1, -0.05], [-1, -0.05], [0, -1]]) { const a = P(ax * 0.05, ay * 0.04, 0.01), b = P(ax * 0.165, ay * 0.165, 0); body.bar(a[0], a[1], a[2], b[0], b[1], b[2], 0.04, M(0x16171a, 0.4), 0.014); }
  const h = P(0, 0, 0.0); body.cyl(0.055, 0.06, 0.05, h[0], h[1], h[2], M(0x16171a, 0.4), 'z', 14); const hb = P(0, 0, -0.03);
  const d = new THREE.CylinderGeometry(0.028, 0.028, 0.004, 14); d.rotateX(-Math.PI / 2); d.applyMatrix4(body.xf(0, 0, 0, tilt, 0, 0)); d.translate(hb[0], hb[1], hb[2]); body.add(d, MR(0xc4c8ce, 1, ATLAS.badge(badge)));
  const c0 = P(0, 0, 0.03), c1 = P(0, -0.04, 0.3); body.rod(c0[0], c0[1], c0[2], c1[0], c1[1], c1[2], 0.035, M(0x101113, 0.3), 8);
  for (const sd of [1, -1]) { const s0 = P(sd * 0.06, -0.02, 0.06), s1 = P(sd * 0.15, -0.0, 0.07); body.rod(s0[0], s0[1], s0[2], s1[0], s1[1], s1[2], 0.007, M(0x202124, 0.4), 4); }
}
// police / medic light bar: a frame with red and blue modules and white takedown lamps (the shader sweeps and strobes them)
function lightBar(body, x, y, z, w, out, hero = false) {
  body.box(w, 0.045, 0.3, x, y, z, M(0x16171a, 0.5)); body.box(w * 0.2, 0.09, 0.26, x, y + 0.06, z, M(0xd8dce0, 1, 11));
  if (hero) {
    for (const sd of [1, -1]) for (let k = 0; k < 4; k++) { const xx = x + sd * (w * 0.14 + k * w * 0.088); body.rbox(w * 0.078, 0.085, 0.24, 0.02, xx, y + 0.067, z, M(sd > 0 ? 0x8a1010 : 0x1028a0, 1, sd > 0 ? 9 : 10), 0, 0, 0, 4); body.box(w * 0.05, 0.05, 0.005, xx, y + 0.067, z + 0.124, MR(0xd0d4d8, 1, ATLAS.led(2), sd > 0 ? 9 : 10)); }
    for (const sd of [1, -1]) { out.push([x + sd * w * 0.3, y + 0.1, z, sd > 0 ? 9 : 10]); }
  } else for (const s of [1, -1]) { const g = new THREE.BoxGeometry(w * 0.38, 0.1, 0.27); body.add(g, M(s > 0 ? 0x7a1010 : 0x10247a, 1, s > 0 ? 9 : 10), body.xf(x + s * w * 0.3, y + 0.065, z)); out.push([x + s * w * 0.3, y + 0.1, z, s > 0 ? 9 : 10]); }
  for (const s of [1, -1]) body.box(0.05, 0.06, 0.24, x + s * w * 0.42, y - 0.04, z, M(0x16171a, 0.5));
}
// Sculpted bumper: a profile swept around one end of the body following its plan outline, tapering into the flanks.
// prof: [[d, t], ...] bottom -> top (d outward offset in m, t 0..1 from y0 to y1); mats[j] material for segment j; hard: profile indices with crisp edges.
// Returns at(x, t) -> [point, normal] on the face, for decals and lamps set into it.
function bumper(body, sec, o) {
  const { end, zTip, zFlank, rc, y0, y1, prof, mats, bulge = 0.03, nS = 6, nR = 6, nF = 6, hard = [], part = 0, xMin = 0 } = o, ym = y0 + (y1 - y0) * 0.55;
  const outline = (z) => Math.abs(surfSide(sec(z), ym, z, 1)[0]), uT = end * zTip, uc = uT - rc, uF = end * zFlank, path = [];
  if (uF < uc - 0.01) for (let i = 0; i < nS; i++) { const u = lerp(uF, uc, i / nS); path.push([outline(end * u), end * u, 0]); }
  const th0 = uF > uc ? Math.asin(c01((uF - uc) / rc)) : 0;
  for (let i = 0; i <= nR; i++) { const a = lerp(th0, Math.PI / 2, i / nR), u = uc + rc * Math.sin(a) * 0.999; path.push([outline(end * u), end * u, 0]); }
  const faceStart = path.length - 1, xe = path[faceStart][0]; for (let i = 1; i <= nF; i++) { const x = lerp(xe, xMin, i / nF); path.push([x, zTip, 1 - (x / xe) * (x / xe)]); }
  let L = 0; const acc = path.map((p, i) => (i ? (L += Math.hypot(p[0] - path[i - 1][0], p[1] - path[i - 1][1])) : 0));
  const rowsL = path.map((p, i) => {
    const a = path[Math.max(0, i - 1)], b = path[Math.min(path.length - 1, i + 1)], tx = b[0] - a[0], tz = b[1] - a[1], tl = Math.hypot(tx, tz) || 1;
    let nx = end * tz / tl, nz = -end * tx / tl; if (i === path.length - 1 && xMin === 0) { nx = 0; nz = end; }
    const taper = smooth(acc[i] / 0.32), bl = p[2] * bulge;
    return prof.map(([d, t]) => { const dd = (d + bl) * taper - (1 - taper) * 0.01; return [p[0] + nx * dd, y0 + (y1 - y0) * t, p[1] + nz * dd]; });
  });
  const rows = rowsL.concat(rowsL.slice(0, xMin === 0 ? -1 : undefined).reverse().map((r) => r.map((q) => [-q[0], q[1], q[2]])));
  const nr = rows.length, np = prof.length, hardS = new Set(hard), zz = () => rows.map((r) => r.map(() => [0, 0, 0])), NA = zz(), NB = zz();
  const mid = rowsL.length - 1, qm = quadN(rows[mid - 1][1], rows[mid - 1][2], rows[mid][2], rows[mid][1]), flip = qm[2] * end < 0;
  for (let i = 0; i < nr - 1; i++) for (let j = 0; j < np - 1; j++) { const q = quadN(rows[i][j], rows[i][j + 1], rows[i + 1][j + 1], rows[i + 1][j]); for (const [a, b, T] of [[i, j, NA], [i + 1, j, NA], [i, j + 1, NB], [i + 1, j + 1, NB]]) { const t = T[a][b]; t[0] += q[0]; t[1] += q[1]; t[2] += q[2]; } }
  const nn = (t) => { const v = norm(t); return flip ? [-v[0], -v[1], -v[2]] : v; }, sm = (i, j) => nn([NA[i][j][0] + NB[i][j][0], NA[i][j][1] + NB[i][j][1], NA[i][j][2] + NB[i][j][2]]);
  const vn = (i, j, upper) => (hardS.has(j) ? nn(upper ? NB[i][j] : NA[i][j]) : sm(i, j));
  body.part = part;
  for (let i = 0; i < nr - 1; i++) for (let j = 0; j < np - 1; j++) {
    const A = rows[i][j], B = rows[i][j + 1], C = rows[i + 1][j + 1], D = rows[i + 1][j], m = mats[j] || mats[0];
    const na = vn(i, j, 0), nb = vn(i, j + 1, 1), nc = vn(i + 1, j + 1, 1), nd = vn(i + 1, j, 0);
    if (flip) body.quad(D, C, B, A, nd, nc, nb, na, m); else body.quad(A, B, C, D, na, nb, nc, nd, m);
  }
  body.part = 0;
  const face = rowsL.slice(faceStart), at = (x, t) => { // on the left half's face rows (x >= 0), mirrored for x < 0
    const ax = Math.abs(x); let i = 0; while (i < face.length - 2 && face[i + 1][0][0] > ax + 1e-6 && face[i + 1][Math.floor(np / 2)][0] > ax) i++;
    const pick = (row) => { let j = 0; const y = y0 + (y1 - y0) * t; while (j < np - 2 && row[j + 1][1] < y) j++; const a = row[j], b = row[j + 1], k = c01((y - a[1]) / Math.max(1e-6, b[1] - a[1])); return [lerp(a[0], b[0], k), y, lerp(a[2], b[2], k), norm([b[0] - a[0], b[1] - a[1], b[2] - a[2]])]; };
    const r0 = face[i], r1 = face[Math.min(face.length - 1, i + 1)], p0 = pick(r0), p1 = pick(r1), x0 = r0[Math.floor(np / 2)][0], x1 = r1[Math.floor(np / 2)][0], k = c01((x0 - ax) / Math.max(1e-6, x0 - x1));
    const P = [lerp(p0[0], p1[0], k), lerp(p0[1], p1[1], k), lerp(p0[2], p1[2], k)], tg = p0[3]; // profile tangent: up the face
    const ac = [p1[0] - p0[0], 0, p1[2] - p0[2]], al = Math.hypot(ac[0], ac[2]) || 1, across = [ac[0] / al, 0, ac[2] / al];
    let N = norm([across[1] * tg[2] - across[2] * tg[1], across[2] * tg[0] - across[0] * tg[2], across[0] * tg[1] - across[1] * tg[0]]); if (N[2] * end < 0) N = [-N[0], -N[1], -N[2]];
    if (x < 0) { P[0] = -P[0]; N[0] = -N[0]; } return [P, N];
  };
  return { at, xe, part };
}
// decal laid on a bumper face: a small grid following the surface
function bumperPatch(body, bp, xa, xb, ta, tb, m, rect, end, lift = 0.003, nx = 4, nt = 2) {
  const was = body.part; body.part = bp.part || 0;
  const grid = []; for (let a = 0; a <= nx; a++) { const row = [], x = lerp(xa, xb, a / nx); for (let b = 0; b <= nt; b++) { const [P, N] = bp.at(x, lerp(ta, tb, b / nt)); row.push([P[0] + N[0] * lift, P[1] + N[1] * lift, P[2] + N[2] * lift]); } grid.push(row); }
  emitGrid(body, grid, m, 0, [0, 0, end], rect ? (a, b) => rectUV(rect, end > 0 ? 1 - a : a, b) : null); body.part = was;
}
// bumper cross-sections
const PROF = {
  modern: [[-0.05, 0], [0.0, 0], [0.03, 0.05], [0.04, 0.2], [0.05, 0.45], [0.048, 0.7], [0.036, 0.88], [0.012, 0.97], [-0.02, 1]],
  sport: [[-0.05, 0], [0.04, 0], [0.065, 0.04], [0.04, 0.12], [0.045, 0.4], [0.055, 0.68], [0.04, 0.9], [0.01, 0.98], [-0.02, 1]],
  chrome: [[-0.04, 0], [0.02, 0], [0.06, 0.12], [0.075, 0.4], [0.075, 0.62], [0.055, 0.9], [0.0, 1]],
  truck: [[-0.05, 0], [0.04, 0], [0.07, 0.06], [0.085, 0.3], [0.085, 0.75], [0.07, 0.94], [0.0, 1]],
  rear: [[-0.05, 0], [0.0, 0], [0.025, 0.06], [0.035, 0.3], [0.045, 0.62], [0.042, 0.84], [0.02, 0.96], [-0.02, 1]],
};

// ------------------------------------------------------------------ cars
const ST = { rcF: 0.22, rxF: 0.18, dnF: 0.06, upF: 0.04, rcR: 0.2, rxR: 0.16, dnR: 0.05, upR: 0.06, taperF: 0.05, taperR: 0.05, flareF: 0, flareR: 0, waist: 0, hoodArc: 0.025, deckArc: 0.012, crown: 0.028, ft: 0.05, fenderW: 0.42, rHood: 0.1, rBelt: 0.05, ledge: 0.085, tuck: 0.06, lean: 0.03, chin: 0.03, kick: 0.07, beltRise: 0, tumble: 0.16, rRoof: 0.1, roofCrown: 0.03, ghTaperF: 0.02, ghTaperR: 0.07, bowW: 0.13, bowR: 0.08, doors: 4, bpillar: true, cp: 0.34, ap: 0.08, crease: 0.014, head: 'rect', tailStyle: 'rect', grille: 'slot', rim: 1, int: 0x1b1c20, archGap: 0.07, exhaust: 1, privacy: 0 };
const GRILLE_TEX = { slot: 3, bar: 1, tall: 2, truck: 1, mouth: 0, smile: 3, none: 0, full: 1 };
const CALIPER = { brigand: 0x1a1b1e, tempest: 0xb01818, vireo: 0xd8a018, vesta: 0x5a5e66, warden: 0x1a1b1e, cruiser: 0x2a2c30, wasp: 0xb8bcc2 };

function carGeo(s, lod) {
  const hero = lod === 0, far = lod === 2, st = { ...ST, ...(s.st || {}) }, hl = s.L / 2, W2 = s.W / 2, yb = s.gc + 0.04, wr = s.wr, ra = wr + st.archGap;
  const RS = hero ? { gap: 0.07, arch: 20, round: 9, nC: 6, nT: 9, ggap: 0.07, gC: 5, gT: 7 } : far ? { gap: 0.75, arch: 4, round: 2, nC: 2, nT: 2, ggap: 0.6, gC: 2, gT: 2 } : { gap: 0.2, arch: 12, round: 5, nC: 4, nT: 5, ggap: 0.17, gC: 3, gT: 4 };
  const xf = s.wb / 2 + (s.axle || 0), xr = -s.wb / 2 + (s.axle || 0), roof = s.H - 0.03, belt = s.belt, cowl = s.cowl, deck = s.deck, zWT = cowl - s.wind, zRT = deck + s.rear;
  const beltAt = (z) => belt + st.beltRise * c01((cowl - z) / (cowl - deck)), beltR = belt + st.beltRise, hFull = roof - (belt + beltR) / 2;
  const body = new Soup(hero ? 98304 : far ? 4096 : 24576), glass = far ? null : new Soup(hero ? 12288 : 4096);
  const bedZ0 = -hl + 0.09, bedZ1 = deck - 0.08, mk = MAKES[s.id] || MAKES.calder;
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
  const hoodZ0 = cowl + 0.06, hoodZ1 = hl - st.rcF - 0.04, bootZ0 = -hl + st.rcR + 0.02, bootZ1 = deck - 0.04, hasBoot = !s.bed && !st.engineCover && bootZ1 - bootZ0 > 0.3;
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
    const bulge = s.scoop && !far ? (x) => 0.045 * smooth((0.3 - Math.abs(x)) / 0.08) * smooth((z - cowl - 0.05) / 0.25) * smooth((hl - st.rcF - 0.25 - z) / 0.3) : null;
    // fender-to-hood: a crisp ramp on the hero model (a real crease), a smooth blend otherwise
    const ty = hero && !inCab && !inBed ? (x) => { const t = c01((Math.abs(x) - xa) / Math.max(0.01, cx - xa)); return H + (ySh - H) * t * (1.35 - 0.35 * t) + (bulge ? bulge(x) : 0); } : (x) => H + (ySh - H) * smooth((Math.abs(x) - xa) / Math.max(0.01, cx - xa)) + (bulge ? bulge(x) : 0);
    const xin = far ? 0 : inCab ? Math.min(w - ghIn(z), cx - 0.004) : inBed ? cx - 0.045 : 0;
    const span = Math.max(0.02, cx - xin), f1 = clamp(0.07 / span, 0.02, 0.3), f2 = clamp((cx - xa) / span, f1 + 0.08, 0.78);
    const tf = far ? null : hero ? [f1, f1 + (f2 - f1) / 3, f1 + (f2 - f1) * 2 / 3, f2, f2 + (1 - f2) * 0.2, f2 + (1 - f2) * 0.4, f2 + (1 - f2) * 0.6, f2 + (1 - f2) * 0.8, 1] : [f1, f2, f2 + (1 - f2) / 3, f2 + (1 - f2) * 2 / 3, 1];
    const ys = far ? [-9, yb + 0.115, yCr + 0.015, 9] : hero ? [-9, yb + 0.06, yb + 0.115, yb + (belt - yb) * 0.3, yb + (belt - yb) * 0.5, yCr - 0.07, yCr, yCr + 0.03, yCr + 0.03 + Math.max(0, yC - yCr - 0.03) * 0.5, 9] : [-9, yb + 0.115, yb + (belt - yb) * 0.42, yCr, yCr + 0.03, 9];
    return { z, w, H, ySh, yLow, yC, r, sx, ty, xin, cx, base, tf, ys };
  };
  const nYS = far ? 4 : hero ? 10 : 6, topI = (k) => nYS + RS.nC + k - 1, HARD = far ? [] : hero ? [2, 6, 7, topI(4)] : [1, 3, 4, topI(2)];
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
  // back doors that open (four-door cars; a cab's fare gets in through one): the door runs from the B pillar to zD2, its window to zDR
  const rearDoor = st.doors === 4 && !far && !s.bed && zB - zD2 > 0.5, zDR = Math.max(zD2, zCp);
  // ---- lower body
  const bz = stations([...archKeys(xf, ra, RS.arch), ...archKeys(xr, ra, RS.arch), ...roundKeys(hl, st.rcF, 1, RS.round), ...roundKeys(-hl, st.rcR, -1, RS.round), cowl - 0.002, cowl + 0.002, deck - 0.002, deck + 0.002, ...(s.bed ? [bedZ0 - 0.002, bedZ0 + 0.002, bedZ1 - 0.002, bedZ1 + 0.002] : []), ...(s.police ? [zD0, zD2] : []), ...(far ? [] : [hoodZ0, hoodZ1, zD0, zB, ...(hasBoot ? [bootZ0, bootZ1] : [])])], -hl, hl, RS.gap);
  const shB = buildShell(bz, sec, RS.nC, RS.nT, HARD);
  const ROCK = st.cladding ? CLAD : M(0x101113, 0.3), COP = M(0x0c0d10, 0.95);
  emitShell(shB, (reg, k, zm) => {
    if (s.police && (zm > zD0 || zm < zD2)) return reg === 0 && k <= (hero ? 1 : 0) ? ROCK : COP;
    if (reg === 0 && k <= (hero ? 1 : 0)) return ROCK;
    if (st.cladding && reg === 0 && k === (hero ? 2 : 1) && (Math.abs(zm - xf) < ra + 0.16 || Math.abs(zm - xr) < ra + 0.16)) return CLAD;
    return PAINT;
  }, body, glass, { capF: s.police ? COP : PAINT, capR: s.police ? COP : PAINT, liner: far ? null : [s.bed ? bedZ0 : deck, cowl], linerM: LINER, under: far ? null : M(0x2a2b2e, 0.2),
    part: far ? null : (reg, k, zm, xm, side) => (reg === 2 && k >= 1 && zm > hoodZ0 && zm < hoodZ1 ? 1 : hasBoot && reg === 2 && k >= 1 && zm > bootZ0 && zm < bootZ1 ? 2 : zm > zB && zm < zD0 && !(reg === 0 && k <= (hero ? 1 : 0)) ? (side > 0 ? 7 : 8) : rearDoor && zm > zD2 && zm < zB && !(reg === 0 && k <= (hero ? 1 : 0)) ? (side > 0 ? 17 : 18) : 0) });
  wheelWell(body, sec, xf, wr, ra, 0.42, lod, st.cladding ? CLAD : DARK, yb); wheelWell(body, sec, xr, wr, ra, 0.42, lod, st.cladding ? CLAD : DARK, yb);
  body.box(s.W - 0.16, 0.05, s.L - 0.5, 0, yb + 0.045, 0, WELL);
  // ---- greenhouse
  const gz = stations([zWT, zRT, zCp, zAp, ...(far ? [] : [zB]), ...(st.bpillar && !far ? [zB - 0.045, zB + 0.045] : []), ...(st.quarterGlass && !far ? [zD2 - 0.04, zD2 + 0.04] : []), ...(rearDoor && !st.quarterGlass && zD2 > zCp + 0.08 ? [zD2] : [])], deck, cowl, RS.ggap);
  const shG = buildShell(gz, gsec, RS.gC, RS.gT);
  const roofM = PAINT, PILLAR = M(0x0c0c0e, 0.8), BELTTRIM = st.chrome ? CHROME : M(0x0c0c0e, 0.5), GL = st.privacy ? { ...GLASS, pm: st.privacy } : GLASS;
  const sun = st.sunroof && !far ? [zWT - 0.18, zWT - 0.85] : null;
  emitShell(shG, (reg, k, zm, ym, xm, side) => {
    if (reg === 1) return roofM;
    if (reg === 2) { if (zm < zWT && zm > zRT) return roofM; if (zm >= zWT) return GW(1); if (st.rearFrame && k === 0 && !far) return roofM; return st.engineCover ? (xm < 0.42 ? GW(2, GL) : roofM) : GW(2, GL); }
    if (k === 0) return BELTTRIM;
    if (zm > zAp || zm < zCp) return roofM;
    if (st.bpillar && !far && Math.abs(zm - zB) < 0.045) return PILLAR;
    if (st.quarterGlass && !far && Math.abs(zm - zD2) < 0.04) return PILLAR;
    return GW(zm > zB && zm < zAp ? (side > 0 ? 3 : 4) : rearDoor && zm > zDR && zm < zB ? (side > 0 ? 17 : 18) : (side > 0 ? 7 : 8), zm < zB ? GL : GLASS); // 17/18: the back door's window (swings with it)
  }, body, glass, { liner: far ? null : [deck, cowl], linerM: LINER, glassAs: M(0x0a1016, 1), part: far ? null : (reg, k, zm, xm, side) => (reg === 0 && zm > zB + 0.05 && zm < zAp ? (side > 0 ? 7 : 8) : rearDoor && reg === 0 && zm > zDR && zm < zB - 0.05 ? (side > 0 ? 17 : 18) : 0) });
  // lamp anchor points for glow sprites
  const tipF = sec(hl), tipR = sec(-hl), wF = tipF.sx((tipF.yLow + tipF.yC) / 2), wR = tipR.sx((tipR.yLow + tipR.yC) / 2);
  const fy1 = tipF.yC + tipF.r * 0.55, fy0 = tipF.yLow, ry1 = tipR.yC + tipR.r * 0.5, ry0 = tipR.yLow, zf = hl + 0.004, zr = -hl - 0.004;
  const capQ = (x0, x1, y0, y1, z, m, dz = 0, sink = body, uvr = null) => { const zz = z + Math.sign(z) * dz, u = uvr ? (a, b) => rectUV(uvr, a, b) : null;
    if (z > 0) sink.flat([x0, y0, zz], [x0, y1, zz], [x1, y1, zz], [x1, y0, zz], m, u && [u(1, 0), u(1, 1), u(0, 1), u(0, 0)]); else sink.flat([x1, y0, zz], [x1, y1, zz], [x0, y1, zz], [x0, y0, zz], m, u && [u(1, 0), u(1, 1), u(0, 1), u(0, 0)]); };
  const capBoth = (xa, xb, y0, y1, z, mf, dz, uvr) => { for (const sd of [1, -1]) { const a = sd * xa, b = sd * xb; capQ(Math.max(a, b), Math.min(a, b), y0, y1, z, typeof mf === 'function' ? mf(sd) : mf, dz, body, uvr); } };
  // a shut line following a panel edge set dx in from the shoulder
  const edgeLine = (z0, z1, dx, w, m) => { const nz = Math.max(2, Math.ceil((z1 - z0) / (hero ? 0.06 : 0.14))); for (const sd of [1, -1]) { const grid = []; for (let a = 0; a <= nz; a++) { const z = lerp(z0, z1, a / nz), p = sec(z), x = p.cx - dx; grid.push([surfTop(p, sd * x, z), surfTop(p, sd * (x + w), z)]); } emitGrid(body, grid, m, 0.003, [0, 1, 0]); } };
  // ---- front end
  let hy0, hy1, hw = 0.34, wrap = st.rcF * 0.9;
  const fh = fy1 - fy0;
  if (st.head === 'slim') { hy1 = fy1 - 0.03; hy0 = hy1 - 0.075; hw = 0.46; } else if (st.head === 'slit') { hy1 = fy1 + 0.02; hy0 = hy1 - 0.06; hw = 0.3; wrap = st.rcF * 0.7; } else if (st.head === 'tall') { hy1 = fy1 - 0.02; hy0 = hy1 - 0.2; hw = 0.3; } else if (st.head === 'slant') { hy1 = fy1 + 0.01; hy0 = hy1 - 0.1; hw = 0.3; } else if (st.head === 'quad' || st.head === 'round') { hy1 = fy1 - 0.03; hy0 = hy1 - 0.2; hw = 0.4; } else { hy1 = fy1 - 0.02; hy0 = hy1 - 0.13; }
  const hym = (hy0 + hy1) / 2, headPts = [], tailPts = [], barPts = [];
  // front bumper first: lamps, grille and intakes sit above and on it
  const bumpChrome = !far && st.chromeBumper, bumpTop = Math.min(fy0 + fh * (bumpChrome ? 0.32 : 0.46), hy0 - 0.03), bumpBot = bumpChrome ? fy0 + fh * 0.08 : fy0 - 0.012;
  let bpF = null;
  if (!far) {
    const prof = bumpChrome ? PROF.chrome : st.splitter ? PROF.sport : st.grille === 'truck' ? PROF.truck : PROF.modern, nP = prof.length - 1;
    const low = s.police ? COP : st.cladding ? CLAD : TRIM, mats = prof.slice(0, -1).map((p, j) => (bumpChrome ? CHROME : st.grille === 'truck' && !s.police && s.id !== 'warden' ? (j < 1 ? low : CHROME) : j < (st.splitter ? 2 : 1) ? low : s.police ? COP : PAINT));
    bpF = bumper(body, sec, { end: 1, zTip: hl, zFlank: Math.max(xf + ra + 0.04, hl - st.rcF - 0.32), rc: st.rcF, y0: bumpBot, y1: bumpTop, prof, mats, bulge: hero ? 0.03 : 0.02, nS: hero ? 6 : 3, nR: hero ? 12 : 4, nF: hero ? 12 : 4, hard: hero ? [2, nP - 1] : [], part: 3 });
  }
  const headM = (sd) => (far ? L_HEAD(sd) : HOUSING);
  if (st.head === 'quad') { // twin round lamps set in a full-width grille
    capQ(wF - 0.03, -(wF - 0.03), hy0 - 0.02, hy1 + 0.02, zf, far ? M(0x070708, 0.1) : MR(0x4a4e56, 0.7, ATLAS.grille(1)), 0, body, far ? null : ATLAS.grille(1));
    for (const sd of [1, -1]) for (const k of [0, 1]) { const x = sd * (wF - 0.15 - k * 0.2); body.cyl(0.082, 0.082, 0.03, x, hym, hl + 0.012, CHROME, 'z', hero ? 24 : 12); if (far) body.cyl(0.068, 0.068, 0.034, x, hym, hl + 0.014, L_HEAD(sd), 'z', 12); else { body.disc(x, hym, hl + 0.03, 0.068, 1, L_HEADR(sd), ATLAS.led(2), hero ? 24 : 12); body.cyl(0.02, 0.02, 0.02, x, hym, hl + 0.04, L_HEAD(sd), 'z', 10); const g = new THREE.SphereGeometry(1, hero ? 20 : 10, 6, 0, Math.PI * 2, 0, Math.PI / 2); g.rotateX(Math.PI / 2); g.scale(0.07, 0.07, 0.025); g.translate(x, hym, hl + 0.026); glass.add(g, GW(sd > 0 ? 5 : 6, LENS)); } }
    if (!far) for (let k = 0; k < 6; k++) body.box((wF - 0.56) * 2, 0.012, 0.012, 0, hy0 + 0.015 + k * 0.034, hl + 0.01, M(0x2a2c30, 0.6));
  } else if (st.head === 'round') {
    for (const sd of [1, -1]) { const x = sd * (wF - 0.15); body.cyl(0.115, 0.115, 0.03, x, hym, hl + 0.006, CHROME, 'z', hero ? 28 : 14); if (far) body.cyl(0.098, 0.098, 0.034, x, hym, hl + 0.008, L_HEAD(sd), 'z', 14); else { body.disc(x, hym, hl + 0.024, 0.098, 1, L_HEADR(sd), ATLAS.led(2), hero ? 28 : 14); body.cyl(0.028, 0.03, 0.03, x, hym, hl + 0.03, L_HEAD(sd), 'z', 12); const ring = new THREE.TorusGeometry(0.06, 0.007, 6, hero ? 28 : 12); ring.translate(x, hym, hl + 0.026); body.add(ring, L_DRL); const g = new THREE.SphereGeometry(1, hero ? 24 : 12, 6, 0, Math.PI * 2, 0, Math.PI / 2); g.rotateX(Math.PI / 2); g.scale(0.1, 0.1, 0.03); g.translate(x, hym, hl + 0.02); glass.add(g, GW(sd > 0 ? 5 : 6, LENS)); } }
    if (!far) sidePatch(body, sec, hl - wrap, hl - 0.01, hym - 0.035, hym + 0.035, L_IND, { off: 0.005, nz: 3, ny: 1 });
  } else if (st.head === 'slit' && !far) { // a supercar's eyes: LED blades set into the top of the nose, following its curve
    const za = hl - st.rcF * 0.86, zb = hl - st.rcF * 0.14, nz = hero ? 12 : 5;
    const strip = (sink, d0, d1, m, off, sd, uvr, z0 = za, z1 = zb) => { const grid = []; for (let a = 0; a <= nz; a++) { const z = lerp(z0, z1, a / nz), p = sec(z); grid.push([surfTop(p, sd * (p.cx - d0), z), surfTop(p, sd * (p.cx - d1), z)]); } emitGrid(sink, grid, m, off, [0, 1, 0], uvr ? (u, v) => rectUV(uvr, v, u) : null); };
    for (const sd of [1, -1]) {
      strip(body, 0.015, 0.27, M(0x09090b, 0.6), 0.003, sd); strip(body, 0.03, 0.255, HOUSING, 0.005, sd, ATLAS.led(2));
      strip(body, 0.08, 0.19, MR(0xdfe6ee, 1, ATLAS.led(1), sd > 0 ? 1 : 2), 0.008, sd, ATLAS.led(1), za + 0.06, zb - 0.02); strip(body, 0.04, 0.055, L_DRL, 0.009, sd);
      strip(body, 0.21, 0.245, L_IND(sd), 0.009, sd, null, zb - 0.14, zb - 0.01);
      for (let k = 0; k < 3; k++) { const z = lerp(za + 0.1, zb - 0.08, k / 2), p = sec(z), q = surfTop(p, sd * (p.cx - 0.135), z); body.ball(0.024, 0.012, 0.024, q[0], q[1] + 0.006, q[2], L_HEAD(sd), hero ? 14 : 8, 5); }
      strip(glass, 0.01, 0.275, GW(sd > 0 ? 5 : 6, LENS), 0.018, sd);
    }
  } else {
    const slant = st.head === 'slant' || st.head === 'slit' ? 0.05 : 0;
    for (const sd of [1, -1]) { const xo = sd * (wF + 0.002), xi = sd * (wF - hw); const m = headM(sd), u = far ? undefined : [rectUV(ATLAS.led(2), 1, 0), rectUV(ATLAS.led(2), 1, 1), rectUV(ATLAS.led(2), 0, 1), rectUV(ATLAS.led(2), 0, 0)]; if (sd > 0) body.flat([xo, hy0, zf], [xo, hy1, zf], [xi, hy1 - slant, zf], [xi, hy0 - slant * 0.4, zf], far ? m : { ...m, c: lin(0x6a6e76) }, u); else body.flat([xi, hy0 - slant * 0.4, zf], [xi, hy1 - slant, zf], [xo, hy1, zf], [xo, hy0, zf], far ? m : { ...m, c: lin(0x6a6e76) }, u); }
    sidePatch(body, sec, hl - wrap, hl, hy0, hy1, far ? headM : { ...HOUSING, c: lin(0x6a6e76) }, { off: 0.005, nz: far ? 1 : hero ? 8 : 4, ny: 1, uv: far ? null : ATLAS.led(2) });
    if (!far) {
      const bzM = M(0x09090b, 0.6); capBoth(wF + 0.002, wF - hw - 0.018, hy0 - 0.016 - slant * 0.4, hy1 + 0.014, zf, bzM, -0.0015); sidePatch(body, sec, hl - wrap - 0.115, hl, hy0 - 0.016, hy1 + 0.014, bzM, { off: 0.003, nz: hero ? 8 : 5, ny: 1 });
      sidePatch(body, sec, hl - wrap - 0.1, hl - wrap, hy0 + (hy1 - hy0) * 0.25, hy1, L_IND, { off: 0.006, nz: 2, ny: 1 });
      // engineered lamp: projector units in chrome reflector cups, a daytime-running strip, an amber segment and a clear cover
      const lh = hy1 - hy0, pr = clamp(lh * 0.3, 0.018, 0.042), nPj = st.head === 'slit' ? 3 : hw > 0.38 ? 2 : st.head === 'tall' ? 2 : 1;
      for (const sd of [1, -1]) {
        for (let k = 0; k < nPj; k++) {
          const tx = st.head === 'tall' ? 0.5 : (k + 0.6) / (nPj + 0.4), x = sd * (wF - 0.02 - (hw - 0.07) * tx), y = st.head === 'tall' ? hy0 + lh * (k ? 0.3 : 0.7) : hym + (slant ? -slant * 0.3 * tx : 0) + (st.head === 'tall' ? 0 : 0.004);
          const seg = hero ? 22 : 10; body.cyl(pr * 1.45, pr * 1.2, 0.02, x, y, hl + 0.012, CHROME, 'z', seg, true); body.disc(x, y, hl + 0.006, pr * 1.45, 1, MR(0xb8bec6, 1, ATLAS.led(2)), ATLAS.led(2), seg);
          body.cyl(pr, pr, 0.014, x, y, hl + 0.02, L_HEAD(sd), 'z', seg); if (hero) { const g = new THREE.SphereGeometry(pr * 0.95, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2); g.rotateX(Math.PI / 2); g.scale(1, 1, 0.55); g.translate(x, y, hl + 0.027); body.add(g, L_HEAD(sd)); }
        }
        const xo = sd * (wF + 0.001), xi = sd * (wF - hw + 0.065); capQ(Math.max(xo, xi), Math.min(xo, xi), hy0 + 0.006, hy0 + 0.017, zf, L_DRL, 0.01);
        sidePatch(body, sec, hl - wrap, hl, hy0 + 0.006, hy0 + 0.017, L_DRL, { side: sd, off: 0.012, nz: hero ? 6 : 3, ny: 1 });
        const ia = sd * (wF - hw + 0.012), ib = sd * (wF - hw + 0.055); capQ(Math.max(ia, ib), Math.min(ia, ib), hy0 + 0.024 - slant * 0.3, hy1 - 0.012 - slant * 0.8, zf, L_IND(sd), 0.008);
        // the cover
        const ca = sd * (wF + 0.004), cb = sd * (wF - hw - 0.006); capQ(Math.max(ca, cb), Math.min(ca, cb), hy0 - 0.006 - slant * 0.4, hy1 + 0.008, zf, GW(sd > 0 ? 5 : 6, LENS), 0.032, glass);
        sidePatch(glass, sec, hl - wrap - 0.01, hl, hy0 - 0.006, hy1 + 0.008, GW(sd > 0 ? 5 : 6, LENS), { side: sd, off: 0.03, nz: hero ? 6 : 3, ny: 1 });
      }
    }
  }
  if (st.head === 'slit' && !far) { const zm = hl - st.rcF * 0.5, p = sec(zm); for (const sd of [1, -1]) { const q = surfTop(p, sd * (p.cx - 0.135), zm); headPts.push([q[0], q[1] + 0.03, q[2]]); } }
  else for (const sd of [1, -1]) headPts.push([sd * (wF - Math.min(hw, 0.3) * 0.5), hym, hl + 0.08]);
  if (!far) {
    const gM = M(0x060607, 0.1), grM = MR(0x5a5e66, 0.8, ATLAS.grille(GRILLE_TEX[st.grille] ?? 1)), barM = st.chrome || st.chromeBumper ? CHROME : M(0x2c2e32, 0.6), gr = ATLAS.grille(GRILLE_TEX[st.grille] ?? 1);
    const gq = (x0, x1, y0, y1, dz = 0) => capQ(x0, x1, y0, y1, zf, grM, dz, body, gr), gqB = (xa, xb, y0, y1) => { for (const sd of [1, -1]) { const a = sd * xa, b = sd * xb; gq(Math.max(a, b), Math.min(a, b), y0, y1); } };
    const lowY0 = bpF ? 0.18 : 0, lowY1 = bpF ? 0.62 : 0; // intake band on the bumper face (fraction of its height)
    if (st.grille === 'slot') { gq(wF - hw - 0.05, -(wF - hw - 0.05), hym - 0.04, hym + 0.04); body.box((wF - hw - 0.08) * 2, 0.014, 0.014, 0, hym, hl + 0.008, barM); if (bpF) bumperPatch(body, bpF, -wF * 0.55, wF * 0.55, lowY0, lowY1, grM, gr, 1); else capQ(wF * 0.62, -wF * 0.62, fy0 + 0.05, fy0 + 0.05 + fh * 0.2, zf, gM); }
    else if (st.grille === 'bar') { const gw = wF - hw - 0.04; gq(gw, -gw, Math.max(hy0 - 0.03, bumpTop + 0.01), hy1 + 0.01); for (let k = 0; k < 4; k++) body.box(gw * 2 - 0.04, 0.016, 0.014, 0, Math.max(hy0 - 0.01, bumpTop + 0.02) + k * (hy1 - Math.max(hy0, bumpTop + 0.02) + 0.02) / 3.4, hl + 0.008, barM); if (bpF) bumperPatch(body, bpF, -wF * 0.5, wF * 0.5, lowY0, lowY1 * 0.9, grM, gr, 1); else capQ(wF * 0.6, -wF * 0.6, fy0 + 0.05, fy0 + 0.05 + fh * 0.18, zf, gM); }
    else if (st.grille === 'tall') { const gw = 0.4, g0 = Math.max(fy0 + fh * 0.3, bumpTop + 0.012), g1 = fy1 + 0.0; capQ(gw, -gw, g0, g1, zf, grM, 0.01, body, ATLAS.grille(2)); for (const sd of [1, -1]) body.box(0.03, g1 - g0 + 0.03, 0.03, sd * gw, (g0 + g1) / 2, hl + 0.014, CHROME); body.box(gw * 2 + 0.03, 0.03, 0.03, 0, g1 + 0.005, hl + 0.014, CHROME); body.box(gw * 2 + 0.03, 0.03, 0.03, 0, g0, hl + 0.014, CHROME); for (let k = 1; k < 7; k++) body.box(gw * 2, 0.01, 0.012, 0, g0 + (g1 - g0) * k / 7, hl + 0.016, CHROME); if (bpF) { for (const sd of [1, -1]) bumperPatch(body, bpF, sd * wF * 0.92, sd * wF * 0.55, 0.22, 0.5, grM, gr, 1, 0.003, 2, 1); } else capBoth(wF * 0.9, wF * 0.5, fy0 + 0.05, fy0 + 0.05 + fh * 0.14, zf, gM); }
    else if (st.grille === 'truck') { const gw = wF - hw - 0.03, g0 = Math.max(fy0 + fh * 0.34, bumpTop + 0.01), g1 = fy1 - 0.01; capQ(gw, -gw, g0, g1, zf, grM, 0.006, body, ATLAS.grille(1)); const fm = s.police || s.id === 'warden' ? M(0x1a1b1e, 0.5) : CHROME; body.box(gw * 2 + 0.04, 0.04, 0.03, 0, g1, hl + 0.014, fm); body.box(gw * 2 + 0.04, 0.04, 0.03, 0, g0, hl + 0.014, fm); for (let k = 1; k < 4; k++) body.box(gw * 2, 0.03, 0.02, 0, g0 + (g1 - g0) * k / 4, hl + 0.016, fm); for (const sd of [1, -1]) body.box(0.035, g1 - g0, 0.03, sd * gw, (g0 + g1) / 2, hl + 0.014, fm); }
    else if (st.grille === 'mouth') { if (bpF) { bumperPatch(body, bpF, -wF * 0.6, wF * 0.6, 0.16, 0.78, grM, gr, 1, 0.003, 6, 3); for (const sd of [1, -1]) bumperPatch(body, bpF, sd * wF * 0.95, sd * wF * 0.7, 0.2, 0.6, grM, gr, 1, 0.003, 2, 2); } else { capQ(wF * 0.62, -wF * 0.62, fy0 + 0.03, fy0 + 0.03 + fh * 0.42, zf, gM); capBoth(wF * 0.98, wF * 0.72, fy0 + 0.04, fy0 + 0.04 + fh * 0.26, zf, gM); } body.box(wF * 1.2, 0.012, 0.012, 0, bpF ? bumpTop + 0.012 : fy0 + 0.03 + fh * 0.21, hl + 0.008, M(0x2c2e32, 0.6)); }
    else if (st.grille === 'smile') { if (bpF) bumperPatch(body, bpF, -wF * 0.5, wF * 0.5, 0.2, 0.62, grM, gr, 1, 0.003, 4, 2); else capQ(wF * 0.5, -wF * 0.5, fy0 + 0.04, fy0 + 0.04 + fh * 0.22, zf, gM); gq(0.2, -0.2, hym - 0.02, hym + 0.02); }
    else if (st.grille === 'none') { if (bpF) { for (const sd of [1, -1]) bumperPatch(body, bpF, sd * wF * 0.97, sd * wF * 0.45, 0.14, 0.8, grM, gr, 1, 0.003, 3, 3); bumperPatch(body, bpF, -wF * 0.3, wF * 0.3, 0.12, 0.5, grM, gr, 1, 0.003, 3, 2); } else { capBoth(wF * 0.98, wF * 0.42, fy0 + 0.02, fy0 + 0.02 + fh * 0.5, zf, gM); capQ(wF * 0.3, -wF * 0.3, fy0 + 0.02, fy0 + 0.02 + fh * 0.2, zf, gM); } }
    else if (st.grille === 'full' && st.head !== 'quad') gq(wF - 0.05, -(wF - 0.05), hy0, hy1);
    // fog lamps set into the bumper
    if (bpF && hero && st.grille !== 'none' && st.grille !== 'mouth' && !bumpChrome) for (const sd of [1, -1]) { body.part = 3; const [P, N] = bpF.at(sd * bpF.xe * 0.78, 0.42); body.cyl(0.038, 0.034, 0.03, P[0], P[1], P[2] - 0.006, M(0x121316, 0.6), 'z', 14); body.disc(P[0], P[1], P[2] + 0.009, 0.03, 1, MR(0xc8ccd2, 1, ATLAS.led(2), 12), ATLAS.led(2), 14); void N; body.part = 0; }
    if (st.valance && !bpF) { sidePatch(body, sec, hl - st.rcF, hl, fy0, fy0 + 0.07, TRIM, { nz: 4, ny: 1 }); capQ(wF, -wF, fy0, fy0 + 0.07, zf, TRIM, 0.002); }
    if (!st.chromeBumper && !bpF) { const yc = fy0 + fh * 0.36; sidePatch(body, sec, Math.max(xf + ra + 0.02, hl - st.rcF - 0.3), hl, yc - 0.005, yc + 0.005, SEAM, { nz: 5, ny: 1, off: 0.003 }); capQ(wF, -wF, yc - 0.005, yc + 0.005, zf, SEAM, -0.001); }
    if (st.splitter) { const y = bpF ? bumpBot : fy0; body.rbox(wF * 2 + 0.1, 0.022, 0.18, 0.01, 0, y + 0.0, hl + (bpF ? 0.02 : -0.02), M(0x0a0a0b, 0.5), 0, 0, 0, 4); }
    if (st.pushbar) { const pm = M(0x121316, 0.55); for (const sd of [1, -1]) { body.box(0.06, 0.42, 0.06, sd * 0.36, fy0 + 0.26, hl + 0.11, pm); body.bar(sd * 0.36, fy0 + 0.12, hl + 0.1, sd * 0.36, fy0 + 0.1, hl - 0.05, 0.05, pm); } body.box(0.84, 0.06, 0.06, 0, fy0 + 0.44, hl + 0.11, pm); body.box(0.84, 0.06, 0.06, 0, fy0 + 0.2, hl + 0.11, pm); if (hero) body.box(0.7, 0.16, 0.02, 0, fy0 + 0.32, hl + 0.11, MR(0x2a2c30, 0.5, ATLAS.grille(3))); }
    if (st.bullbar) { const pm = M(0x0c0d0f, 0.5); for (const sd of [1, -1]) { body.rod(sd * 0.42, fy0 + 0.04, hl + 0.1, sd * 0.42, fy1 - 0.02, hl + 0.12, 0.032, pm); body.rod(sd * 0.42, fy1 - 0.02, hl + 0.12, sd * (wF - 0.04), fy1 - 0.08, hl + 0.05, 0.028, pm); body.rod(sd * 0.42, fy0 + 0.04, hl + 0.1, sd * 0.42, fy0 + 0.04, hl - 0.06, 0.03, pm); } body.rod(-0.42, fy1 - 0.02, hl + 0.12, 0.42, fy1 - 0.02, hl + 0.12, 0.032, pm); body.rod(-0.42, fy0 + fh * 0.45, hl + 0.11, 0.42, fy0 + fh * 0.45, hl + 0.11, 0.028, pm); body.box(0.9, 0.16, 0.03, 0, fy0 + 0.1, hl + 0.09, pm); }
    // number plate and badge
    body.part = 0; if (s.id !== 'vireo') { const py = bpF && !bumpChrome ? null : fy0 + fh * 0.12; if (py === null) { const [P, N] = bpF.at(0, 0.5); body.part = 3; body.decal([P[0], P[1], P[2] + 0.004], [1, 0, 0], [0, 1, 0], 0.4, 0.11, M(0xe8e8e2, 0.4), ATLAS.plate); body.part = 0; void N; } else if (!st.pushbar) body.decal([0, py + 0.04, hl + (bumpChrome ? 0.09 : 0.012)], [1, 0, 0], [0, 1, 0], 0.4, 0.11, M(0xe8e8e2, 0.4), ATLAS.plate); }
    { const by = st.grille === 'tall' ? fy1 - 0.05 : st.head === 'quad' ? hym : Math.min(hy1 - 0.02, Math.max(hym, bumpTop + 0.05)), bzz = st.grille === 'tall' ? hl + 0.032 : hl + 0.02; body.cyl(0.042, 0.042, 0.012, 0, by, bzz - 0.004, CHROME, 'z', hero ? 20 : 10); body.disc(0, by, bzz + 0.003, 0.036, 1, MR(0xd8dce0, 1, ATLAS.badge(mk[1])), ATLAS.badge(mk[1]), hero ? 20 : 10); }
    // hood shut lines, cowl panel, wipers
    const hx = sec(cowl + 0.3).cx - 0.07, hxF = sec(hoodZ1).cx - 0.07;
    edgeLine(hoodZ0, hoodZ1 + 0.012, 0.07, 0.012, SEAM);
    topPatch(body, sec, hoodZ1, hoodZ1 + 0.012, -hxF, hxF, SEAM, { nz: 1, nx: 6, off: 0.003 });
    topPatch(body, sec, cowl + 0.004, cowl + 0.085, -hx - 0.04, hx + 0.04, MR(0x0a0a0b, 0.2, ATLAS.grille(1)), { nz: 1, nx: 6, off: 0.004, uv: ATLAS.grille(1) });
    if (hero) { for (const [x0, x1] of [[0.62, 0.04], [-0.02, -0.56]]) { const zz = cowl - 0.075, y0 = gsec(zz).ty(x0) + 0.016, y1 = gsec(zz).ty(x1) + 0.016; body.bar(x0, y0, zz, x1, y1, zz - 0.02, 0.012, M(0x0a0a0b, 0.35), 0.02); const pz = Math.min(cowl + 0.05, hoodZ0 - 0.01), px = x0 > 0 ? 0.5 : -0.12; body.bar(px, sec(pz).H + 0.02, pz, (x0 + x1) / 2, (y0 + y1) / 2 + 0.01, zz - 0.01, 0.014, M(0x0a0a0b, 0.35)); } }
    else for (const [a, b] of [[0.06, 0.62], [-0.52, 0.02]]) topPatch(body, gsec, cowl - 0.085, cowl - 0.06, Math.min(a, b), Math.max(a, b), M(0x060607, 0.2), { nz: 1, nx: 4, off: 0.012 });
    body.part = 1;
    if (s.scoop) { const z1 = hl - st.rcF - 0.28; body.box(0.5, 0.04, 0.02, 0, sec(z1).H + 0.035, z1 + 0.02, M(0x040405, 0.05)); }
    if (st.stripes) for (const sd of [1, -1]) { const m = M(st.stripes, 0.9), a = sd * 0.06, b = sd * 0.3, x0 = Math.min(a, b), x1 = Math.max(a, b); body.part = 1; topPatch(body, sec, hoodZ0, hoodZ1, x0, x1, m, { nx: 2, off: 0.004 }); body.part = 0; topPatch(body, sec, hoodZ1, hl - st.rcF * 0.6, x0, x1, m, { nx: 2, off: 0.004 }); topPatch(body, sec, cowl + 0.01, hoodZ0, x0, x1, m, { nx: 2, off: 0.004 }); topPatch(body, gsec, zRT + 0.02, zWT - 0.02, x0, x1, m, { nx: 1, off: 0.004 }); body.part = hasBoot ? 2 : 0; topPatch(body, sec, bootZ0, bootZ1, x0, x1, m, { nx: 2, off: 0.004 }); body.part = 0; topPatch(body, sec, -hl + st.rcR * 0.6, bootZ0, x0, x1, m, { nx: 2, off: 0.004 }); capQ(x1, x0, Math.max(fy0 + fh * 0.36, bumpTop + 0.01), fy1 - 0.24, zf, m, 0.001); }
    body.part = 1;
    if (st.vent) for (const sd of [1, -1]) { const zz = (cowl + hl - st.rcF) / 2; topPatch(body, sec, zz - 0.22, zz + 0.1, sd > 0 ? 0.34 : -0.52, sd > 0 ? 0.52 : -0.34, MR(0x2a2c30, 0.5, ATLAS.grille(1)), { off: 0.004, nx: 1, uv: ATLAS.grille(1) }); }
    body.part = 0;
    // engine bay under the bonnet (seen when it is torn open)
    if (!st.engineCover) { const zA = hoodZ0 + 0.04, zB2 = hoodZ1 - 0.04, ex = hx - 0.03; let top = 9; for (let k = 0; k <= 6; k++) { const z = lerp(zA, zB2, k / 6); top = Math.min(top, sec(z).ty(ex) - 0.06); } const by = yb + 0.25, eh = Math.max(0.1, top - by);
      body.part = 5; body.box(ex * 2, 0.02, zB2 - zA, 0, by, (zA + zB2) / 2, M(0x0c0c0e, 0.2)); body.box(ex * 2, eh, 0.02, 0, by + eh / 2, zA, M(0x0c0c0e, 0.2)); body.rbox(Math.min(0.62, ex * 1.3), eh * 0.75, Math.min(0.55, (zB2 - zA) * 0.6), 0.04, 0, by + eh * 0.38, (zA + zB2) / 2 - 0.03, M(0x2a2c30, 0.6), 0, 0, 0, 4);
      body.rbox(0.42, 0.05, 0.3, 0.02, 0, by + eh * 0.78, (zA + zB2) / 2 - 0.03, M(0x6a1414, 0.5), 0, 0, 0, 4); body.box(0.22, eh * 0.6, 0.18, ex - 0.16, by + eh * 0.3, zA + 0.15, M(0x101113, 0.3)); body.cyl(0.05, 0.05, eh * 0.4, -(ex - 0.15), by + eh * 0.5, zB2 - 0.12, M(0xc8a428, 0.4), 'y', 8); body.part = 0; }
  }
  // ---- rear end
  let ty0, ty1, tw = 0.36, wrapR = st.rcR * 0.9; const rh = ry1 - ry0;
  if (st.tailStyle === 'slim') { ty1 = ry1 - 0.04; ty0 = ty1 - 0.07; tw = 0.6; } else if (st.tailStyle === 'bar') { ty1 = ry1 - 0.05; ty0 = ty1 - 0.045; tw = wR - 0.02; } else if (st.tailStyle === 'tall') { ty1 = ry1 + 0.04; ty0 = ty1 - 0.34; tw = 0.14; wrapR = Math.max(wrapR, 0.1); } else if (st.tailStyle === 'triple') { ty1 = ry1 - 0.05; ty0 = ty1 - 0.13; tw = 0.62; } else if (st.tailStyle === 'round') { ty1 = ry1 - 0.04; ty0 = ty1 - 0.15; tw = 0.4; } else { ty1 = ry1 - 0.04; ty0 = ty1 - 0.14; tw = 0.4; }
  const tym = (ty0 + ty1) / 2, TL = far ? L_TAIL : L_TAILLED, bumpTopR = Math.min(ry0 + rh * (st.chromeBumper ? 0.3 : 0.42), ty0 - 0.03);
  let bpR = null;
  if (!far && !s.bed) {
    const prof = st.chromeBumper ? PROF.chrome : PROF.rear, nP = prof.length - 1, low = s.police ? COP : st.cladding ? CLAD : TRIM;
    const mats = prof.slice(0, -1).map((p, j) => (st.chromeBumper ? CHROME : j < (st.diffuser ? 2 : 1) || (st.valance && j < 2) ? low : s.police ? COP : PAINT));
    bpR = bumper(body, sec, { end: -1, zTip: -hl, zFlank: Math.min(xr - ra - 0.04, -hl + st.rcR + 0.3), rc: st.rcR, y0: st.chromeBumper ? ry0 + rh * 0.08 : ry0 - 0.012, y1: bumpTopR, prof, mats, bulge: hero ? 0.025 : 0.015, nS: hero ? 6 : 3, nR: hero ? 12 : 4, nF: hero ? 12 : 4, hard: hero ? [2, nP - 1] : [], part: 4 });
  }
  if (st.tailStyle === 'round') { for (const sd of [1, -1]) for (const k of [0, 1]) { const x = sd * (wR - 0.14 - k * 0.19); body.cyl(0.08, 0.08, 0.03, x, tym, -hl - 0.01, M(0x101113, 0.6), 'z', hero ? 22 : 12); if (far) body.cyl(0.066, 0.066, 0.034, x, tym, -hl - 0.012, k ? L_BRAKE : L_TAIL(sd), 'z', 12); else { body.disc(x, tym, -hl - 0.026, 0.066, -1, k ? MR(0x700808, 0.9, ATLAS.led(0), 8) : L_TAILLED(sd), ATLAS.led(0), hero ? 22 : 12); if (k === 0) { const g = new THREE.TorusGeometry(0.045, 0.006, 5, hero ? 20 : 10); g.translate(x, tym, -hl - 0.03); body.add(g, L_TAIL(sd)); } else body.disc(x, tym, -hl - 0.03, 0.022, -1, L_REV, null, 10); } } }
  else if (st.tailStyle === 'triple') { capQ(wR - 0.02, -(wR - 0.02), ty0 - 0.02, ty1 + 0.02, zr, M(0x08080a, 0.5)); for (const sd of [1, -1]) for (let k = 0; k < 3; k++) { const xo = sd * (wR - 0.06 - k * 0.2), xi = xo - sd * 0.17; capQ(Math.max(xo, xi), Math.min(xo, xi), ty0, ty1, zr, k === 2 ? L_IND(sd) : TL(sd), 0.006, body, far || k === 2 ? null : ATLAS.led(1)); if (!far && k === 1) capQ(Math.max(xo, xi) - 0.05, Math.min(xo, xi) + 0.05, ty0 + 0.01, ty0 + 0.04, zr, L_REV, 0.009); } }
  else {
    capBoth(wR + 0.002, wR - tw, ty0, ty1, zr, TL, 0.001, far ? null : ATLAS.led(st.tailStyle === 'bar' ? 1 : 0)); sidePatch(body, sec, -hl, -hl + wrapR, ty0, ty1, TL, { off: 0.005, nz: far ? 1 : hero ? 6 : 3, ny: 1, uv: far ? null : ATLAS.led(0) });
    if (!far && st.tailStyle !== 'bar') { capBoth(wR - tw * 0.55, wR - tw, ty0, ty0 + (ty1 - ty0) * 0.45, zr, L_REV, 0.004); if (st.tailStyle === 'tall') sidePatch(body, sec, -hl, -hl + wrapR, ty0, ty0 + 0.08, L_IND, { off: 0.007, nz: 2, ny: 1 }); else capBoth(wR - tw * 0.55, wR - tw, ty0 + (ty1 - ty0) * 0.55, ty1, zr, L_IND, 0.004); }
    if (!far && st.tailStyle === 'bar') { capBoth(wR - 0.02, wR - 0.16, ty0 - 0.03, ty0 - 0.008, zr, L_IND, 0.004); capBoth(0.3, 0.12, ty0 - 0.03, ty0 - 0.008, zr, L_REV, 0.004); }
    if (!far) { const fr = M(0x0a0a0c, 0.8); capBoth(wR + 0.003, wR - tw - 0.014, ty0 - 0.012, ty1 + 0.012, zr, fr, -0.0005); if (st.tailStyle !== 'bar') capBoth(wR - tw * 0.55 + 0.004, wR - tw * 0.55 - 0.004, ty0, ty1, zr, fr, 0.006); }
  }
  for (const sd of [1, -1]) tailPts.push([sd * (wR - Math.min(tw, 0.3) * 0.5), tym, -hl - 0.03]);
  if (!far) {
    const py = bpR ? Math.max(bumpTopR + 0.075, ry0 + rh * 0.36) : ry0 + rh * (st.tailStyle === 'bar' ? 0.28 : 0.36);
    if (!s.bed) { capQ(0.22, -0.22, py - 0.075, py + 0.07, zr, M(0x0a0a0b, 0.3), 0.003); body.decal([0, py, zr - 0.007], [-1, 0, 0], [0, 1, 0], 0.4, 0.11, M(0xe8e8e2, 0.4), ATLAS.plate); capQ(0.1, -0.1, py + 0.064, py + 0.07, zr, L_MARK(0xf0ecd8), 0.008);
      const by = Math.min(ty1 - 0.02, py + 0.13); body.cyl(0.04, 0.04, 0.012, 0, by, -hl - 0.006, CHROME, 'z', hero ? 20 : 10); body.disc(0, by, -hl - 0.013, 0.034, -1, MR(0xd8dce0, 1, ATLAS.badge(mk[1])), ATLAS.badge(mk[1]), hero ? 20 : 10);
      body.decal([-wR * 0.52, Math.min(ty0 - 0.03, py + 0.04), zr - 0.006], [-1, 0, 0], [0, 1, 0], 0.32, 0.04, { ...PAINT, sh: 0.6, rect: null }, ATLAS.script(SCRIPT[s.id] || 0)); }
    if (st.diffuser) { capQ(wR, -wR, ry0, ry0 + 0.2, zr, M(0x08080a, 0.3), 0.004); for (let k = -3; k <= 3; k++) body.box(0.02, 0.14, 0.2, k * 0.2, ry0 + 0.08, -hl + 0.06, M(0x0a0a0b, 0.4)); }
    else if (st.valance && !bpR) { sidePatch(body, sec, -hl, -hl + st.rcR, ry0, ry0 + 0.09, TRIM, { nz: 3, ny: 1 }); capQ(wR, -wR, ry0, ry0 + 0.09, zr, TRIM, 0.002); }
    if (!st.chromeBumper && !bpR) { const yr = ry0 + rh * 0.34; sidePatch(body, sec, -hl, Math.min(xr - ra - 0.02, -hl + st.rcR + 0.3), yr - 0.005, yr + 0.005, SEAM, { nz: 5, ny: 1, off: 0.003 }); capQ(wR, -wR, yr - 0.005, yr + 0.005, zr, SEAM, -0.001); }
    if (bpR && hero) for (const sd of [1, -1]) { const [P] = bpR.at(sd * bpR.xe * 0.86, 0.3); body.part = 4; body.decal([P[0], P[1], P[2] - 0.004], [-1, 0, 0], [0, 1, 0], 0.09, 0.022, M(0x6a0808, 0.9), ATLAS.led(1)); body.part = 0; }
    const ex = st.exhaust, exM = CHROME, tipR2 = (x, y, z, r) => { body.cyl(r, r, 0.14, x, y, z, exM, 'z', hero ? 18 : 10, true); body.cyl(r * 0.84, r * 0.84, 0.02, x, y, z - 0.05, WELL, 'z', hero ? 14 : 8); if (hero) { const g = new THREE.TorusGeometry(r * 0.94, r * 0.08, 6, 18); g.translate(x, y, z - 0.07); body.add(g, exM); } };
    const ey = bpR ? ry0 + 0.03 : ry0 + 0.02;
    if (ex === 4) { for (const sd of [1, -1]) for (const k of [0, 1]) tipR2(sd * (0.14 + k * 0.13), ry0 + rh * 0.42, -hl + 0.0, 0.05); }
    else for (const sd of ex === 2 ? [1, -1] : [1]) tipR2(sd * (wR - 0.3), ey, -hl - 0.01, 0.045);
    if (hasBoot) { const dx = sec(bootZ0).cx - 0.07; edgeLine(bootZ0 - 0.012, bootZ1, 0.07, 0.012, SEAM); topPatch(body, sec, bootZ0 - 0.012, bootZ0, -dx, dx, SEAM, { nz: 1, nx: 6, off: 0.003 }); }
    body.part = 6;
    if (st.duck) { const z0 = -hl + st.rcR * 0.4, p = sec(z0 + 0.1); body.box(p.cx * 2 + 0.06, st.duck, 0.2, 0, p.H + st.duck * 0.35, z0 + 0.1, PAINT, 0.28); }
    body.part = 0;
    body.part = 6;
    if (st.wing) { const zz = -hl + 0.2, yy = s.tail + 0.2; body.rbox(s.W - 0.24, 0.03, 0.32, 0.012, 0, yy, zz, PAINT, 0.1, 0, 0, 4); for (const sd of [1, -1]) { body.box(0.03, 0.2, 0.2, sd * 0.62, yy - 0.1, zz + 0.02, M(0x0a0a0b, 0.6)); body.rbox(0.025, 0.11, 0.36, 0.01, sd * (W2 - 0.12), yy - 0.02, zz, PAINT, 0, 0, 0, 4); } }
    if (st.roofSpoiler) topPatch(body, gsec, zRT - 0.04, zRT + 0.1, -gsec(zRT).cx, gsec(zRT).cx, PAINT, { nz: 1, nx: 4, off: 0.03 });
    body.part = 0;
    if (!s.bed) topPatch(body, gsec, zRT - 0.075, zRT - 0.045, -0.2, 0.2, MR(0x700808, 0.9, ATLAS.led(1), 8), { nz: 1, nx: 2, off: 0.007, uv: ATLAS.led(1) }); else topPatch(body, gsec, zRT + 0.02, zRT + 0.05, -0.2, 0.2, L_BRAKE, { nz: 1, nx: 2, off: 0.012 });
  }
  // ---- flanks: shut lines, handles, mirrors, trim
  if (!far) {
    const lines = st.doors === 4 ? [zD0, zB, zD2] : [zD0, zB];
    for (const z of lines) { const p = sec(z); sidePatch(body, sec, z - 0.005, z + 0.005, p.yLow + 0.11, beltAt(z) - 0.02, SEAM, { nz: 1, ny: hero ? 6 : 3, off: 0.003 }); }
    const hM = st.chrome ? CHROME : PAINT;
    for (const z of st.doors === 4 ? [zB + 0.1, zD2 + 0.1] : [zB + 0.1]) {
      if (hero) for (const sd of [1, -1]) { body.part = z === zB + 0.1 ? (sd > 0 ? 7 : 8) : rearDoor ? (sd > 0 ? 17 : 18) : 0; const y = beltAt(z) - 0.135, p0 = surfSide(sec(z + 0.085), y, z + 0.085, sd); sidePatch(body, sec, z, z + 0.17, y - 0.024, y + 0.02, M(0x08080a, 0.3), { side: sd, nz: 2, ny: 1, off: 0.003 }); body.rbox(0.035, 0.03, 0.16, 0.012, p0[0] + sd * 0.008, y, z + 0.085, hM, 0, sd * 0.02, 0, 4); }
      else for (const sd of [1, -1]) { body.part = z === zB + 0.1 ? (sd > 0 ? 7 : 8) : rearDoor ? (sd > 0 ? 17 : 18) : 0; sidePatch(body, sec, z, z + 0.17, beltAt(z) - 0.15, beltAt(z) - 0.118, hM, { side: sd, nz: 1, ny: 1, off: 0.016 }); }
      body.part = 0;
    }
    if (st.chrome) { sidePatch(body, sec, xr + ra + 0.02, xf - ra - 0.02, yb + 0.125, yb + 0.155, CHROME, { ny: 1, off: 0.008 }); }
    for (const sd of [1, -1]) { const zz = cowl - 0.2, g = gsec(zz), bx = g.gw + 0.02, by = beltAt(zz) + 0.04, mm = s.police ? COP : PAINT; body.part = zz > zB && zz < zD0 ? (sd > 0 ? 7 : 8) : 0;
      if (hero) { body.rbox(0.06, 0.05, 0.09, 0.015, sd * (bx + 0.01), by + 0.01, zz + 0.005, M(0x0e0f11, 0.4), 0, 0, 0, 4); body.bar(sd * (bx + 0.02), by + 0.02, zz + 0.01, sd * (bx + 0.08), by + 0.045, zz + 0.012, 0.024, mm, 0.05); body.rbox(0.15, 0.105, 0.085, 0.03, sd * (bx + 0.14), by + 0.055, zz + 0.012, mm, 0, sd * 0.12, 0, 4); body.box(0.12, 0.078, 0.006, sd * (bx + 0.142), by + 0.055, zz - 0.033, M(0x9aa4ac, 1), 0, sd * 0.12, 0); body.box(0.1, 0.012, 0.01, sd * (bx + 0.15), by + 0.03, zz + 0.055, L_IND(sd), 0, sd * 0.12, 0); }
      else { body.bar(sd * (bx - 0.03), by, zz, sd * (bx + 0.07), by + 0.03, zz + 0.01, 0.035, TRIM); body.box(0.13, 0.1, 0.07, sd * (bx + 0.13), by + 0.055, zz + 0.01, mm, 0, sd * 0.12); body.box(0.105, 0.075, 0.008, sd * (bx + 0.13), by + 0.055, zz - 0.028, M(0x9aa4ac, 1), 0, sd * 0.12); } }
    body.part = 0; sidePatch(body, sec, xf + ra + 0.03, xf + ra + 0.1, sec(xf + ra + 0.06).yC - 0.1, sec(xf + ra + 0.06).yC - 0.065, (sd) => M(0xc8741a, 0.8, sd > 0 ? 5 : 6), { nz: 1, ny: 1, off: 0.005 });
    if (hero && !s.police) { const z = xr + ra + 0.16, y = beltAt(z) - 0.12, p = surfSide(sec(z), y, z, -1); sidePatch(body, sec, z - 0.075, z + 0.075, y - 0.07, y + 0.07, SEAM, { side: -1, nz: 2, ny: 2, off: 0.002 }); body.cyl(0.064, 0.064, 0.008, p[0] - 0.004, y, z, PAINT, 'x', 16); }
    if (st.intake) for (const sd of [1, -1]) { const z0 = xr + ra + 0.08; sidePatch(body, sec, z0, z0 + 0.5, yb + 0.22, belt - 0.12, MR(0x2a2c30, 0.5, ATLAS.grille(0)), { side: sd, off: 0.005, ny: 2, uv: ATLAS.grille(0) }); body.box(0.03, 0.3, 0.5, sd * (sec(z0 + 0.25).w + 0.012), (yb + belt) / 2 + 0.07, z0 + 0.2, PAINT, 0, sd * 0.1); }
    if (st.steps) for (const sd of [1, -1]) body.box(0.16, 0.035, xf - xr - ra * 2 - 0.12, sd * (W2 - 0.03), yb + 0.02, (xf + xr) / 2, M(0x1a1b1e, 0.4));
    if (s.taxi) { for (let k = 0; k < 12; k++) { const z = zD2 + 0.04 + k * 0.105; if (z > zD0 - 0.1) break; sidePatch(body, sec, z, z + 0.105, belt - 0.33, belt - 0.27, M(k % 2 ? 0x0c0c0e : 0xe8e8e8, 0.7), { nz: 1, ny: 1, off: 0.004 }); sidePatch(body, sec, z, z + 0.105, belt - 0.27, belt - 0.21, M(k % 2 ? 0xe8e8e8 : 0x0c0c0e, 0.7), { nz: 1, ny: 1, off: 0.004 }); } }
    if (s.police) { sidePatch(body, sec, zD2 + 0.02, zD0 - 0.02, belt - 0.36, belt - 0.29, M(0x1a3a8a, 0.8), { ny: 1, off: 0.004 }); sidePatch(body, sec, zB + 0.25, zB + 0.55, belt - 0.27, belt - 0.07, M(0xc8a428, 0.9), { nz: 2, ny: 2, off: 0.004 }); if (hero) sidePatch(body, sec, zD2 + 0.1, zB - 0.05, belt - 0.27, belt - 0.13, MR(0xe8e8ea, 0.6, ATLAS.text(1)), { nz: 4, ny: 1, off: 0.005, uv: ATLAS.text(1) }); }
  }
  // ---- roof equipment
  const zRoofM = (zWT + zRT) / 2;
  if (s.taxi) { body.box(0.52, 0.035, 0.24, 0, roof + 0.03, zRoofM + 0.05, M(0x16171a, 0.4)); body.box(0.46, 0.14, 0.18, 0, roof + 0.115, zRoofM + 0.05, M(0xe8d8a0, 0.6, 12)); if (!far) for (const sd of [1, -1]) body.decal([0, roof + 0.115, zRoofM + 0.05 + sd * 0.092], [sd, 0, 0], [0, 1, 0], 0.4, 0.1, MR(0xf0e0a0, 0.6, ATLAS.text(0), 12), ATLAS.text(0)); barPts.push([0, roof + 0.13, zRoofM + 0.05, 12]); }
  if (s.lightbar === 'bar') lightBar(body, 0, roof + 0.045, zRoofM + 0.12, 1.16, barPts, hero);
  if (s.lightbar === 'hidden') { for (const sd of [1, -1]) { capQ(sd > 0 ? 0.26 : -0.14, sd > 0 ? 0.14 : -0.26, Math.max(fy0 + fh * 0.55, bumpTop + 0.012), Math.max(fy0 + fh * 0.62, bumpTop + 0.04), zf, M(sd > 0 ? 0x7a1010 : 0x10247a, 1, sd > 0 ? 9 : 10), 0.02); barPts.push([sd * 0.2, fy0 + fh * 0.58, hl + 0.04, sd > 0 ? 9 : 10]); body.box(0.22, 0.04, 0.04, sd * 0.3, roof - 0.1, zWT - 0.02, M(sd > 0 ? 0x7a1010 : 0x10247a, 1, sd > 0 ? 9 : 10)); barPts.push([sd * 0.3, roof - 0.06, zWT + 0.1, sd > 0 ? 9 : 10]); } }
  if (!far) {
    if (sun) topPatch(body, gsec, sun[1], sun[0], -0.42, 0.42, M(0x07090c, 1), { off: 0.004 });
    if (st.roofRails) for (const sd of [1, -1]) { const x = sd * (gsec(zRoofM).cx - 0.02); if (hero) body.rbox(0.035, 0.035, zWT - zRT - 0.22, 0.012, x, roof + 0.05, (zWT + zRT) / 2 - 0.01, M(0x18191c, 0.7), 0, 0, 0, 4); else body.bar(x, roof + 0.05, zRT + 0.1, x, roof + 0.05, zWT - 0.12, 0.035, M(0x18191c, 0.6)); for (const z of [zRT + 0.12, zWT - 0.14]) body.box(0.04, 0.05, 0.08, x, roof + 0.02, z, M(0x18191c, 0.6)); }
    if (st.antennas) { body.rod(0.3, roof, zRT + 0.25, 0.3, roof + 0.5, zRT + 0.12, 0.006, DARK, 4); body.rod(-0.25, roof, zRT + 0.4, -0.25, roof + 0.34, zRT + 0.32, 0.006, DARK, 4); }
    else if (hero) { const g = new THREE.SphereGeometry(1, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2); g.scale(0.032, 0.06, 0.11); g.translate(0, roof - 0.005, zRT + 0.18); body.add(g, s.police ? DARK : PAINT); }
    else body.box(0.03, 0.05, 0.14, 0, roof + 0.025, zRT + 0.16, s.police ? DARK : PAINT, -0.3);
    if (st.spot) { body.rod(gsec(zAp - 0.1).gw + 0.03, belt + 0.12, zAp - 0.08, gsec(zAp - 0.1).gw + 0.1, belt + 0.2, zAp - 0.04, 0.012, STEEL, 5); body.cyl(0.05, 0.04, 0.09, gsec(zAp - 0.1).gw + 0.11, belt + 0.21, zAp - 0.0, CHROME, 'z', 10); }
  }
  // ---- cabin
  // seats: the hip point sits low on the floor pan and far enough forward that the head lands under the high part of
  // the roof (seated, a grown man's crown is ~0.85 m above his hip). Rear benches where the roof still clears a head.
  const floorY = yb + 0.035, roofIn = roof - 0.045, hipY = Math.max(floorY + 0.06, Math.min(floorY + 0.2, roofIn - 0.9)), occ = Math.min(1, (roofIn - hipY) / 0.84), seatZ = cowl - 1.0, seatX = Math.min(0.39, gwAt(seatZ) - 0.3), seats = [[seatX, hipY, seatZ, occ], [-seatX, hipY, seatZ, occ]];
  const rearZ = seatZ - 0.76, hipR = hipY - 0.01, hasRear = rearZ - 0.26 > deck && !st.engineCover && RAt(rearZ - 0.2) - 0.03 > hipR + 0.86;
  // the seat back's rake (drawn, and the lean the occupants start from): more in low cars
  const seatRec = clamp(0.62 - (roofIn - hipY - 0.8) * 3, 0.24, 0.55); for (const q of seats) q.push(seatRec);
  if (hasRear) { const rx = Math.min(0.36, gwAt(rearZ) - 0.3); seats.push([rx, hipR, rearZ, occ, 0.3], [-rx, hipR, rearZ, occ, 0.3]); }
  // the cabin's inside roof (the liner, 18 mm under the skin) at any x, z: what a seated head must stay under
  const roofSkin = (x, z) => {
    if (z <= deck || z >= cowl) return beltAt(z);
    const g = gsec(z), ax = Math.abs(x);
    if (ax <= g.cx) return g.ty(ax);
    if (ax <= g.cx + g.r) return g.yC + Math.sqrt(Math.max(0, g.r * g.r - (ax - g.cx) * (ax - g.cx)));
    return st.tumble > 0 ? Math.min(g.yC, g.yLow + (g.gw - ax) * hFull / st.tumble) : g.yLow; // out on the tumblehome: the side glass
  };
  const cabin = { roofIn: gridded((x, z) => roofSkin(x, z) - 0.018, 1.2, deck - 0.05, cowl + 0.05), front: cowl - 0.25, back: deck + 0.02 };
  if (!far) {
    body.part = 9;
    const INT = M(st.int, 0.12), INT2 = M(0x111214, 0.1), gw0 = gwAt(seatZ), rec = seatRec;
    body.box(gw0 * 2 + 0.06, 0.03, cowl - deck - 0.02, 0, floorY, (cowl + deck) / 2, INT2);
    body.box(gw0 * 2 - 0.02, belt - 0.05 - floorY, 0.04, 0, (belt - 0.05 + floorY) / 2, cowl - 0.02, INT2);
    if (hero) { // dashboard: a padded top, a hooded cluster, a centre screen, vents and a console
      body.rbox(gw0 * 2 - 0.04, 0.22, 0.42, 0.06, 0, belt - 0.13, cowl - 0.22, INT2, 0, 0, 0, 4); body.rbox(gw0 * 2 - 0.12, 0.04, 0.36, 0.015, 0, belt - 0.03, cowl - 0.2, M(0x16171a, 0.3), 0, 0, 0, 4);
      body.rbox(0.36, 0.1, 0.16, 0.04, seatX, belt + 0.0, cowl - 0.36, INT2, 0, 0, 0, 4);
      body.decal([seatX, belt - 0.03, cowl - 0.44], [-1, 0, 0], [0, 0.88, 0.47], 0.3, 0.11, MR(0xe0e4ea, 0.6, ATLAS.gauge(st.engineCover || s.cls === 'Super' ? 1 : 0), 15), ATLAS.gauge(st.engineCover || s.cls === 'Super' ? 1 : 0));
      body.decal([0, belt - 0.07, cowl - 0.43], [-1, 0, 0], [0, 0.94, 0.34], 0.22, 0.13, MR(0xc8d0dc, 1, ATLAS.gauge(2), 15), ATLAS.gauge(2), 0.004);
      for (const x of [-0.4, -0.08, 0.08, 0.4]) body.decal([x * gw0 / 0.6, belt - 0.11, cowl - 0.431], [-1, 0, 0], [0, 1, 0], 0.12, 0.04, MR(0x3a3c40, 0.4, ATLAS.grille(1)), ATLAS.grille(1));
      body.rbox(0.2, 0.18, 0.75, 0.04, 0, floorY + 0.1, seatZ + 0.3, INT2, 0, 0, 0, 4); body.rbox(0.16, 0.04, 0.5, 0.02, 0, floorY + 0.2, seatZ + 0.15, M(0x18191c, 0.3), 0, 0, 0, 4);
      body.rod(0, floorY + 0.21, seatZ + 0.42, 0, floorY + 0.31, seatZ + 0.38, 0.012, STEEL, 6); body.ball(0.028, 0.03, 0.028, 0, floorY + 0.32, seatZ + 0.375, M(0x101113, 0.6), 10, 7);
      steeringWheel(body, seatX, belt - 0.06, cowl - 0.52, true, mk[1]);
      const rz = zWT - 0.06, ry = RAt(rz) - 0.09; body.rbox(0.22, 0.06, 0.025, 0.02, 0, ry, rz - 0.06, M(0x101113, 0.4), -0.1, 0, 0, 4); body.box(0.19, 0.045, 0.004, 0, ry, rz - 0.074, M(0x9aa4ac, 1), -0.1); body.rod(0, ry + 0.03, rz - 0.05, 0, ry + 0.07, rz - 0.03, 0.008, M(0x101113, 0.4), 5);
      for (const sd of [1, -1]) { const x = sd * (gwAt(seatZ) - 0.01); body.part = sd > 0 ? 7 : 8; body.box(0.03, belt - floorY - 0.12, zD0 - zB - 0.1, x, (belt + floorY) / 2 + 0.02, (zD0 + zB) / 2, M(0x18191c, 0.2)); body.box(0.05, 0.03, zD0 - zB - 0.3, x - sd * 0.02, belt - 0.12, (zD0 + zB) / 2, INT); body.part = 9; }
    } else { body.box(gw0 * 2 - 0.04, 0.2, 0.4, 0, belt - 0.14, cowl - 0.22, INT2); body.box(gw0 * 2 - 0.1, 0.03, 0.36, 0, belt - 0.035, cowl - 0.2, M(0x16171a, 0.25)); body.box(0.34, 0.09, 0.12, seatX, belt + 0.0, cowl - 0.36, INT2); steeringWheel(body, seatX, belt - 0.06, cowl - 0.52); body.box(0.2, 0.2, 0.9, 0, floorY + 0.12, seatZ + 0.25, INT2); }
    for (const sd of [1, -1]) seat(body, sd * seatX, hipY, seatZ, INT, 0.48, rec, hero);
    if (hasRear) { const hB = clamp(RAt(rearZ - 0.34) - 0.07 - (hipR - 0.02), 0.22, 0.58), rw2 = gwAt(rearZ) * 2;
      if (hero) { body.rbox(rw2 - 0.1, 0.14, 0.5, 0.05, 0, hipR - 0.07, rearZ + 0.06, INT, -0.05, 0, 0, 4); body.rbox(rw2 - 0.12, hB, 0.12, 0.05, 0, hipR - 0.02 + hB / 2, rearZ - 0.24, INT, -0.22, 0, 0, 4); body.box(0.008, hB * 0.8, 0.13, 0, hipR + hB / 2, rearZ - 0.23, M(0x0a0a0b, 0.1), -0.22); }
      else { body.box(rw2 - 0.08, 0.14, 0.5, 0, hipR - 0.07, rearZ + 0.06, INT); body.box(rw2 - 0.1, hB, 0.12, 0, hipR - 0.02 + hB / 2, rearZ - 0.24, INT, -0.22); }
      if (RAt(rearZ - 0.4) - 0.06 > hipR + 0.74) for (const sd of [1, -1]) { if (hero) body.rbox(0.24, 0.15, 0.09, 0.04, sd * 0.36, hipR + 0.64, rearZ - 0.34, INT, -0.22, 0, 0, 4); else body.box(0.24, 0.15, 0.09, sd * 0.36, hipR + 0.64, rearZ - 0.34, INT, -0.22); } }
    if (!st.engineCover) body.box(gwAt(deck + 0.15) * 2 - 0.02, 0.03, hasRear ? rearZ - 0.34 - deck : 0.4, 0, beltR - 0.03, deck + (hasRear ? (rearZ - 0.34 - deck) / 2 : 0.2), INT2);
    else { body.box(gwAt(deck + 0.3) * 2 - 0.02, 0.5, 0.05, 0, belt - 0.05, seatZ - 0.42, INT2); body.box(1.0, 0.16, 0.7, 0, belt - 0.02, deck + 0.42, M(0x1a1b1e, 0.5)); for (const sd of [1, -1]) body.cyl(0.07, 0.07, 0.6, sd * 0.22, belt + 0.06, deck + 0.42, M(0x8a1c1c, 0.6), 'z', 8); }
    body.box(gw0 * 2 - 0.02, beltR - floorY, 0.04, 0, (beltR + floorY) / 2, deck + 0.02, INT2);
    body.part = 0;
  }
  // ---- pickup bed
  if (s.bed) {
    const p = sec((bedZ0 + bedZ1) / 2), bw = p.cx - 0.05, fy = yb + 0.42, bm = M(0x101113, 0.15);
    body.box(bw * 2 + 0.06, 0.04, bedZ1 - bedZ0 + 0.1, 0, fy, (bedZ0 + bedZ1) / 2, bm);
    if (!far) { for (let k = 0; k < 9; k++) body.box(0.05, 0.014, bedZ1 - bedZ0, -bw + 0.12 + k * (bw * 2 - 0.24) / 8, fy + 0.026, (bedZ0 + bedZ1) / 2, M(0x18191c, 0.2)); for (const sd of [1, -1]) body.box(0.3, 0.26, 0.9, sd * (bw - 0.13), fy + 0.14, xr, bm); body.box(bw * 2, sec(bedZ1).H - fy, 0.04, 0, (sec(bedZ1).H + fy) / 2, bedZ1 + 0.03, bm); body.box(bw * 2, s.tail - fy - 0.02, 0.04, 0, (s.tail + fy) / 2, bedZ0 - 0.03, bm);
      const tgz = -hl + 0.045; capQ(wR - 0.18, -(wR - 0.18), ry0 + rh * 0.38, ry1 - 0.02, zr, M(0x050506, 0.1), 0.002); capQ(wR - 0.2, -(wR - 0.2), ry0 + rh * 0.4, ry1 - 0.04, zr, PAINT, 0.004); body.box(0.2, 0.03, 0.02, 0, ry1 - 0.1, tgz - 0.06, TRIM);
      body.decal([0, ry0 + rh * 0.68, zr - 0.006], [-1, 0, 0], [0, 1, 0], 0.7, 0.09, { ...PAINT, sh: 0.6 }, ATLAS.script(SCRIPT[s.id] || 0));
      body.box(0.07, 0.05, 0.14, W2 - 0.3, yb - 0.02, -hl + 0.02, STEEL); body.box(wR * 2 - 0.3, 0.1, 0.1, 0, ry0 + 0.02, -hl - 0.03, CHROME); body.decal([0, ry0 + 0.13, -hl - 0.012], [-1, 0, 0], [0, 1, 0], 0.36, 0.1, M(0xe8e8e2, 0.4), ATLAS.plate); }
  }
  const wheelW = clamp(wr * 0.72, 0.21, 0.31), wx = W2 - wheelW * 0.5 - 0.035 - Math.max(st.flareF, st.flareR) * 0.3;
  return { body: body.build(), glass: glass && glass.n ? glass.build() : null, tris: body.tris + (glass ? glass.tris : 0), wheels: [[wx, xf, true], [-wx, xf, true], [wx, xr, false], [-wx, xr, false]], head: headPts, tail: tailPts, bar: barPts, wheelW, rim: st.rim, rimDark: !!st.rimDark, seats, cabin, steer: [seatX, belt - 0.06, cowl - 0.52], kind: 'car', shadowL: s.L, shadowW: s.W,
    hinge: [HAt(hoodZ0) - 0.01, hoodZ0, HAt(bootZ1) - 0.01, bootZ1], axles: [xf, xr], caliper: CALIPER[s.id] ?? 0x3a3c40, bumpY: [(bumpBot + bumpTop) / 2, ry0 + 0.1], doorZ: [zD0, zB, wAt(zD0) - 0.03], rearDoor: rearDoor ? [zB, zDR - 0.01, zD2] : null, dims: [s.H, yb],
    frame: { s, st, hl, W2, yb, wr, ra, xf, xr, cowl, deck, zWT, zRT, roof, belt, beltAt, sec, gsec, gwAt, RAt, HAt, fy0, fy1, fh, ry0, ry1, rh, wF, wR, hy0, ty0, bumpTop, bumpBot, bumpTopR, hoodZ0, hoodZ1, bootZ0, bootZ1, hasBoot, zD0, zB, floorY, seatZ, hipY, roofIn } };
}

// ------------------------------------------------------------------ vans, trucks, buses (one-box shells)
function boxGeo(s, lod) {
  const hero = lod === 0, far = lod === 2, st = { rRoof: 0.12, rim: 2, ...(s.st || {}) }, hl = s.L / 2, W2 = s.W / 2, yb = s.gc + 0.04, wr = s.wr, ra = wr + 0.08, ang = !!st.angular, mk = MAKES[s.id] || MAKES.packrat;
  const xf = hl - s.hood - 0.75 - (s.bus ? 1.4 : 0), xr = xf - s.wb, top = s.cab && st.module ? Math.min(s.H - 0.5, 2.0 + s.gc) : s.H - 0.05, belt = s.bus ? 1.22 : 1.3 + (s.gc - 0.26), hoodY = belt - (s.bus ? 0.02 : ang ? 0.18 : 0.3);
  const zEnd = s.cab ? hl - s.cab : -hl, rcF = s.bus ? 0.16 : ang ? 0.07 : 0.14, rxF = s.bus ? 0.14 : ang ? 0.05 : 0.12, rcR = s.cab ? 0.02 : s.bus ? 0.14 : 0.08, rxR = s.cab ? 0 : s.bus ? 0.1 : 0.05;
  const zWB = hl - s.hood, zWT = zWB - s.wsl, body = new Soup(hero ? 65536 : far ? 4096 : 16384), glass = far ? null : new Soup(hero ? 8192 : 4096);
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
    return { z, w, H, ySh, yLow, yC, r, sx, cx, xin: 0, ty: (x) => H + (ySh - H) * smooth(Math.abs(x) / Math.max(0.01, cx)), bow: z > zWT - 0.02 && z < zWB + 0.02 ? (x) => (s.bus ? 0.1 : 0.14) * Math.sin(c01((z - zWT) / s.wsl) * Math.PI / 2) * (1 - Math.pow(Math.abs(x) / Math.max(0.01, cx), 2)) : null,
      ys: hero ? [-9, yb + 0.13, yb + 0.3, belt - 0.42, belt - 0.2, winLow, winTop, 9] : [-9, yb + 0.13, belt - 0.42, winLow, winTop, 9] };
  };
  // side windows as z ranges on the window band
  const wins = [], cabW0 = Math.max(zWT - (s.bus ? 0.0 : 0.98), zEnd + 0.14), cabW1 = zWB - 0.1;
  if (s.bus) { let z = zWT - 0.25; const stepL = 1.26; while (z - stepL > zEnd + 0.5) { wins.push([z - stepL + 0.09, z]); z -= stepL; } } else if (ang) wins.push([zWT - 0.7, zWB - 0.16]); else wins.push([cabW0, cabW1]);
  const doorsR = s.bus ? [[zWT - 0.3, zWT - 1.5], [xr + ra + 1.6, xr + ra + 0.4]] : [];
  const keys = [...archKeys(xf, ra, far ? 4 : hero ? 20 : 12), ...(s.cab ? [] : archKeys(xr, ra, far ? 4 : hero ? 20 : 12)), ...roundKeys(hl, rcF, 1, far ? 2 : hero ? 8 : 4), ...roundKeys(zEnd, rcR, -1, far ? 1 : hero ? 6 : 3), zWB, zWT];
  for (const [a, b] of wins) keys.push(a, b);
  const cabBack = s.bus ? zEnd + 0.3 : Math.max(zWT - 1.12, zEnd + 0.03);
  const shB = buildShell(stations(keys, zEnd, hl, far ? 1.2 : hero ? 0.1 : 0.3), sec, far ? 2 : hero ? 6 : 3, far ? 2 : hero ? 8 : 4, hero ? [1] : []);
  const ROCK = M(0x101113, 0.3), inWin = (z) => { for (const [a, b] of wins) if (z > a && z < b) return true; return false; };
  emitShell(shB, (reg, k, zm, ym, xm, side) => {
    if (reg === 2) return zm < zWB && zm > zWT ? GW(1) : PAINT;
    if (reg === 1) return PAINT;
    if (k === 0) return ROCK;
    if (k === (hero ? 5 : 3) && inWin(zm)) return GW(side > 0 ? 3 : 4);
    return PAINT;
  }, body, glass, { capF: PAINT, capR: s.cab ? M(0x16171a, 0.3) : PAINT, liner: far ? null : [cabBack, hl], linerM: LINER, glassAs: M(0x0a1016, 1) });
  wheelWell(body, sec, xf, wr, ra, 0.46, lod, DARK, yb); if (!s.cab) wheelWell(body, sec, xr, wr, ra, 0.5, lod, DARK, yb);
  body.box(s.W - 0.2, 0.06, (hl - zEnd) - 0.4, 0, yb + 0.05, (hl + zEnd) / 2, WELL);
  const tipF = sec(hl), wF = tipF.sx((tipF.yLow + tipF.yC) / 2), fy0 = tipF.yLow, fy1 = tipF.yC + tipF.r * 0.5, zf = hl + 0.004, fh = fy1 - fy0;
  const capQ = (x0, x1, y0, y1, z, m, dz = 0, sink = body, uvr = null) => { const zz = z + Math.sign(z) * dz, u = uvr ? (a, b) => rectUV(uvr, a, b) : null;
    if (z > 0) sink.flat([x0, y0, zz], [x0, y1, zz], [x1, y1, zz], [x1, y0, zz], m, u && [u(1, 0), u(1, 1), u(0, 1), u(0, 0)]); else sink.flat([x1, y0, zz], [x1, y1, zz], [x0, y1, zz], [x0, y0, zz], m, u && [u(1, 0), u(1, 1), u(0, 1), u(0, 0)]); };
  const capBoth = (xa, xb, y0, y1, z, mf, dz, uvr) => { for (const sd of [1, -1]) { const a = sd * xa, b = sd * xb; capQ(Math.max(a, b), Math.min(a, b), y0, y1, z, typeof mf === 'function' ? mf(sd) : mf, dz, body, uvr); } };
  const headPts = [], tailPts = [], barPts = [];
  // ---- nose
  const hy1 = s.bus ? fy0 + 0.6 : fy1 - 0.03, hy0 = hy1 - (s.bus ? 0.16 : ang ? 0.18 : 0.2), hw = s.bus ? 0.4 : ang ? 0.26 : 0.3;
  if (far) { capBoth(wF + 0.002, wF - hw, hy0, hy1, zf, L_HEAD, 0.001); if (!ang) sidePatch(body, sec, hl - rcF * 0.9, hl, hy0, hy1, L_HEAD, { off: 0.005, nz: 1, ny: 1 }); }
  else { // housings with projectors, a running-light strip and a clear cover
    capBoth(wF + 0.002, wF - hw, hy0, hy1, zf, HOUSING, 0.001); if (!ang) sidePatch(body, sec, hl - rcF * 0.9, hl, hy0, hy1, HOUSING, { off: 0.005, nz: hero ? 5 : 3, ny: 1 });
    const pr = clamp((hy1 - hy0) * 0.3, 0.025, 0.05), seg = hero ? 20 : 10;
    for (const sd of [1, -1]) {
      for (let k = 0; k < 2; k++) { const x = sd * (wF - 0.06 - k * (hw - 0.1) * 0.55 - pr), y = (hy0 + hy1) / 2 + 0.01; body.cyl(pr * 1.4, pr * 1.15, 0.02, x, y, hl + 0.012, CHROME, 'z', seg, true); body.disc(x, y, hl + 0.006, pr * 1.4, 1, MR(0xb8bec6, 1, ATLAS.led(2)), ATLAS.led(2), seg); body.cyl(pr, pr, 0.014, x, y, hl + 0.02, L_HEAD(sd), 'z', seg); }
      const xo = sd * (wF + 0.001), xi = sd * (wF - hw + 0.02); capQ(Math.max(xo, xi), Math.min(xo, xi), hy0 + 0.008, hy0 + 0.022, zf, L_DRL, 0.01);
      const ca = sd * (wF + 0.004), cb = sd * (wF - hw - 0.006); capQ(Math.max(ca, cb), Math.min(ca, cb), hy0 - 0.006, hy1 + 0.008, zf, GW(sd > 0 ? 5 : 6, LENS), 0.03, glass);
      if (!ang) sidePatch(glass, sec, hl - rcF * 0.9, hl, hy0 - 0.006, hy1 + 0.008, GW(sd > 0 ? 5 : 6, LENS), { side: sd, off: 0.028, nz: hero ? 5 : 3, ny: 1 });
    }
    capBoth(wF + 0.004, wF - hw - 0.016, hy0 - 0.014, hy1 + 0.014, zf, M(0x09090b, 0.6), -0.0015);
  }
  for (const sd of [1, -1]) headPts.push([sd * (wF - hw * 0.5), (hy0 + hy1) / 2, hl + 0.08]);
  if (!far) {
    const gM = M(0x060607, 0.1), grM = MR(0x4a4e56, 0.7, ATLAS.grille(ang ? 3 : 1));
    sidePatch(body, sec, hl - rcF - 0.1, hl - rcF * 0.9, hy0, hy1, L_IND, { off: 0.005, nz: 1, ny: 1 });
    if (s.bus) { capQ(wF - 0.1, -(wF - 0.1), fy0 + 0.06, fy0 + 0.34, zf, M(0x121316, 0.4), 0.004); capQ(0.9, -0.9, top - 0.42, top - 0.2, zf, M(0x050506, 0.3), 0.004); capQ(0.82, -0.82, top - 0.39, top - 0.23, zf, MR(0xe8a020, 0.6, ATLAS.text(4), 13), 0.008, body, ATLAS.text(4)); barPts.push([0, top - 0.31, hl + 0.05, 13]);
      for (const sd of [1, -1]) { body.bar(sd * (wF + 0.02), top - 0.5, hl - 0.2, sd * (wF + 0.24), top - 0.62, hl + 0.06, 0.035, TRIM); body.box(0.06, 0.34, 0.2, sd * (wF + 0.26), top - 0.82, hl + 0.06, TRIM); }
      for (const [a, b] of [[0.1, 0.95], [-0.9, -0.05]]) topPatch(body, sec, zWB - 0.07, zWB - 0.045, a, b, M(0x060607, 0.2), { nz: 1, nx: 3, off: 0.012 });
      body.decal([0, fy0 + 0.2, zf + 0.006], [1, 0, 0], [0, 1, 0], 0.4, 0.11, M(0xe8e8e2, 0.4), ATLAS.plate); }
    else {
      const g0 = fy0 + fh * (ang ? 0.2 : 0.14), g1 = hy0 - 0.03, gw = ang ? wF - 0.34 : wF - 0.12; capQ(gw, -gw, g0, Math.max(g0 + 0.1, ang ? hy1 : g1), zf, grM, 0.004, body, ATLAS.grille(ang ? 3 : 1));
      for (let k = 0; k < (ang ? 6 : 3); k++) body.box(gw * 2 - 0.04, 0.02, 0.016, 0, g0 + 0.04 + k * (ang ? 0.05 : 0.06), hl + 0.012, M(ang ? 0x1e2228 : 0x3a3c40, 0.5));
      if (hero) body.rbox(wF * 2 + 0.05, 0.17, 0.12, 0.04, 0, fy0 + 0.06, hl + 0.03, ang ? M(0x0c0e12, 0.4) : TRIM, 0, 0, 0, 4); else body.box(wF * 2 + 0.05, 0.16, 0.1, 0, fy0 + 0.06, hl + 0.03, ang ? M(0x0c0e12, 0.4) : TRIM);
      body.decal([0, fy0 + 0.07, hl + 0.092], [1, 0, 0], [0, 1, 0], 0.4, 0.11, M(0xe8e8e2, 0.4), ATLAS.plate);
      { const by = Math.min(g1, Math.max(g0 + 0.1, ang ? hy1 : g1)) + 0.04; body.cyl(0.05, 0.05, 0.012, 0, by, hl + 0.006, CHROME, 'z', hero ? 20 : 10); body.disc(0, by, hl + 0.013, 0.043, 1, MR(0xd8dce0, 1, ATLAS.badge(mk[1])), ATLAS.badge(mk[1]), hero ? 20 : 10); }
      if (ang) { body.box(wF * 2 + 0.16, 0.3, 0.08, 0, fy0 + 0.16, hl + 0.1, M(0x0c0e12, 0.45)); for (const sd of [1, -1]) body.box(0.1, 0.5, 0.1, sd * 0.5, fy0 + 0.3, hl + 0.1, M(0x0c0e12, 0.45)); }
      const hx = sec(zWB + 0.2).cx - 0.06; topPatch(body, sec, zWB + 0.005, zWB + 0.07, -hx, hx, MR(0x0a0a0b, 0.2, ATLAS.grille(1)), { nz: 1, nx: 5, off: 0.004, uv: ATLAS.grille(1) });
      for (const [a, b] of [[0.06, 0.66], [-0.56, 0.02]]) topPatch(body, sec, zWB - 0.085, zWB - 0.06, a, b, M(0x060607, 0.2), { nz: 1, nx: 3, off: 0.012 });
      for (const sd of [1, -1]) { const zz = zWB - 0.12, bx = sec(zz).sx(belt + 0.2); body.bar(sd * (bx - 0.02), belt + 0.16, zz, sd * (bx + 0.12), belt + 0.2, zz + 0.02, 0.04, TRIM); if (hero) body.rbox(0.08, 0.26, 0.16, 0.03, sd * (bx + 0.16), belt + 0.26, zz + 0.02, TRIM, 0, 0, 0, 4); else body.box(0.07, 0.24, 0.15, sd * (bx + 0.16), belt + 0.26, zz + 0.02, TRIM); body.box(0.01, 0.2, 0.12, sd * (bx + 0.16 + sd * 0.0), belt + 0.26, zz - 0.065, M(0x9aa4ac, 1)); }
      const zd0 = zWB - 0.02, zd1 = Math.min(xf - ra - 0.04, zWT - 0.2), zd2 = zWT - 1.05; for (const z of [zd1 > zd2 + 0.5 ? zd1 : zd0, zd2]) sidePatch(body, sec, z - 0.006, z + 0.006, yb + 0.14, winLow, SEAM, { nz: 1, ny: 2, off: 0.003 });
      sidePatch(body, sec, zd2 + 0.08, zd2 + 0.24, belt - 0.2, belt - 0.165, TRIM, { nz: 1, ny: 1, off: 0.016 });
    }
  }
  // ---- cab interior
  // upright cab seats, far enough from the cab's back wall that a head never goes through it
  const floorY = yb + 0.3, hipY = floorY + 0.3, seatZ = Math.max(zWT - (s.bus ? 0.55 : 0.5), s.bus ? -9 : cabBack + 0.38), seatX = s.bus ? 0.72 : Math.min(0.5, W2 - 0.48), seats = s.bus ? [[seatX, hipY, seatZ, 1, 0.2]] : [[seatX, hipY, seatZ, 1, 0.2], [-seatX, hipY, seatZ, 1, 0.2]];
  const cabin = { roofIn: gridded((x, z) => { const g = sec(z), ax = Math.abs(x); return (ax <= g.cx ? g.ty(ax) : g.yC + Math.sqrt(Math.max(0, g.r * g.r - Math.min(g.r, ax - g.cx) ** 2))) - 0.018; }, W2, cabBack - 0.2, hl), front: zWT, back: cabBack + 0.04 };
  if (!far) {
    body.part = 9;
    const INT = M(0x1c1d21, 0.12), INT2 = M(0x111214, 0.1), iw = W2 - 0.08;
    body.box(iw * 2, 0.04, hl - cabBack - 0.1, 0, floorY, (hl + cabBack) / 2 - 0.05, INT2);
    body.box(iw * 2 - 0.1, 0.24, 0.42, 0, belt - 0.12, zWB - 0.3, INT2); steeringWheel(body, seatX, belt + 0.02, zWB - 0.62, hero, mk[1]);
    if (hero) body.decal([seatX, belt + 0.03, zWB - 0.5], [-1, 0, 0], [0, 0.9, 0.44], 0.3, 0.11, MR(0xe0e4ea, 0.6, ATLAS.gauge(0), 15), ATLAS.gauge(0));
    for (const sv of seats) seat(body, sv[0], sv[1], sv[2], INT, 0.5, 0.12, hero);
    if (!s.bus) body.box(iw * 2, top - floorY - 0.1, 0.04, 0, (top + floorY) / 2 - 0.05, cabBack + 0.03, INT2);
    else { const SB = M(0x24507a, 0.2); let z = zWT - 1.9; while (z > zEnd + 1.0) { for (const sd of [1, -1]) { body.box(0.82, 0.1, 0.42, sd * (iw - 0.46), hipY - 0.04, z, SB); body.box(0.82, 0.5, 0.08, sd * (iw - 0.46), hipY + 0.26, z - 0.2, SB); } z -= 0.84; } for (let k = 0; k < 4; k++) body.rod(0.34, floorY, zWT - 1.4 - k * 2.1, 0.34, top - 0.12, zWT - 1.4 - k * 2.1, 0.02, M(0xd8b428, 0.7), 5); }
    body.part = 0;
  }
  // ---- rear of the body / modules
  const zr = zEnd - 0.004;
  if (!s.cab) {
    const tipR = sec(zEnd), wR = tipR.sx((tipR.yLow + tipR.yC) / 2), ry0 = tipR.yLow;
    const ty0 = s.bus ? ry0 + 0.5 : ry0 + 0.34, ty1 = ty0 + (s.bus ? 0.34 : 0.5), tw = s.bus ? 0.22 : 0.12;
    capBoth(wR + 0.002, wR - tw, ty0, ty1, zr, far ? L_TAIL : L_TAILLED, 0.002, far ? null : ATLAS.led(0)); if (!far) { capBoth(wR + 0.002, wR - tw, ty1 + 0.01, ty1 + 0.1, zr, L_IND, 0.002); capBoth(wR + 0.002, wR - tw, ty0 - 0.1, ty0 - 0.01, zr, L_REV, 0.002); capBoth(wR + 0.008, wR - tw - 0.01, ty0 - 0.11, ty1 + 0.11, zr, M(0x0a0a0c, 0.8), -0.0005); }
    for (const sd of [1, -1]) tailPts.push([sd * (wR - tw * 0.5), (ty0 + ty1) / 2, zEnd - 0.03]);
    if (!far) {
      if (hero) body.rbox(wR * 2 + 0.04, 0.17, 0.12, 0.04, 0, ry0 + 0.06, zEnd - 0.03, ang ? M(0x0c0e12, 0.4) : TRIM, 0, 0, 0, 4); else body.box(wR * 2 + 0.04, 0.16, 0.1, 0, ry0 + 0.06, zEnd - 0.03, ang ? M(0x0c0e12, 0.4) : TRIM);
      if (s.bus) { capQ(1.0, -1.0, winLow + 0.1, winTop, zr, M(0x0a1016, 1), 0.004); capQ(0.95, -0.95, ry0 + 0.3, ry0 + 0.95, zr, MR(0x2a2c30, 0.5, ATLAS.grille(1)), 0.004, body, ATLAS.grille(1)); for (let k = 0; k < 7; k++) body.box(1.8, 0.02, 0.015, 0, ry0 + 0.38 + k * 0.08, zEnd - 0.012, M(0x2a2c30, 0.5)); body.decal([0, ry0 + 1.075, zr - 0.007], [-1, 0, 0], [0, 1, 0], 0.4, 0.11, M(0xe8e8e2, 0.4), ATLAS.plate); capQ(0.12, -0.12, ry0 + 1.135, ry0 + 1.145, zr, L_MARK(0xf0ecd8), 0.008); }
      else { capQ(0.006, -0.006, ry0 + 0.24, top - 0.2, zr, SEAM, 0.003); for (const sd of [1, -1]) { capQ(Math.max(sd * 0.14, sd * (wR - 0.26)), Math.min(sd * 0.14, sd * (wR - 0.26)), winLow + 0.08, winTop - 0.04, zr, M(0x0a1016, 1), 0.004); body.box(0.03, 0.14, 0.03, sd * 0.07, belt - 0.1, zEnd - 0.02, TRIM); } body.decal([0, ry0 + 0.455, zr - 0.007], [-1, 0, 0], [0, 1, 0], 0.4, 0.11, M(0xe8e8e2, 0.4), ATLAS.plate); capQ(0.12, -0.12, ry0 + 0.515, ry0 + 0.525, zr, L_MARK(0xf0ecd8), 0.008); if (ang) { for (const sd of [1, -1]) body.box(0.5, 0.05, 0.28, sd * 0.5, ry0 + 0.16, zEnd - 0.16, M(0x0c0e12, 0.4)); } else { body.cyl(0.045, 0.045, 0.012, wR * 0.5, ry0 + 0.62, zEnd - 0.006, CHROME, 'z', hero ? 20 : 10); body.disc(wR * 0.5, ry0 + 0.62, zEnd - 0.013, 0.038, -1, MR(0xd8dce0, 1, ATLAS.badge(mk[1])), ATLAS.badge(mk[1]), hero ? 20 : 10); } }
      topPatch(body, sec, zEnd + 0.06, zEnd + 0.1, -0.3, 0.3, MR(0x700808, 0.9, ATLAS.led(1), 8), { nz: 1, nx: 1, off: 0.01, uv: ATLAS.led(1) });
      for (const sd of [1, -1]) { body.cyl(0.04, 0.04, 0.14, sd * (wR - 0.35), ry0 + 0.0, zEnd + 0.04, CHROME, 'z', hero ? 14 : 8, true); body.cyl(0.034, 0.034, 0.02, sd * (wR - 0.35), ry0 + 0.0, zEnd - 0.02, WELL, 'z', 8); if (s.bus || ang) break; }
    }
  }
  if (s.bus && !far) {
    for (const [a, b] of doorsR) { const z0 = Math.min(a, b), z1 = Math.max(a, b), zm = (z0 + z1) / 2; sidePatch(body, sec, z0, z1, yb + 0.16, winTop + 0.02, M(0x0a1016, 1), { side: -1, off: 0.006, ny: 3 }); for (const z of [z0, zm, z1]) sidePatch(body, sec, z - 0.025, z + 0.025, yb + 0.14, winTop + 0.04, M(0x1c1d21, 0.5), { side: -1, off: 0.012, nz: 1, ny: 3 }); }
    const lv = M(0xe8e8ea, 0.9); sidePatch(body, sec, zEnd + 0.4, hl - 0.4, belt - 0.4, belt - 0.26, lv, { ny: 1, off: 0.004 }); sidePatch(body, sec, zEnd + 0.4, hl - 0.4, belt - 0.22, belt - 0.19, M(0xe8a020, 0.9), { ny: 1, off: 0.004 });
    if (hero) sidePatch(body, sec, xr + 1.0, xf - 1.6, belt - 0.4, belt - 0.26, MR(0xf0f0f0, 0.8, ATLAS.text(6)), { nz: 6, ny: 1, off: 0.006, uv: ATLAS.text(6) });
    for (const z of [xf - 1.2, xr + 1.6, xr - 0.6]) body.box(1.5, 0.2, 1.4, 0, top + 0.08, z, M(0xcfd2d6, 0.4)); body.box(1.2, 0.12, 0.6, 0, top + 0.05, xf + 0.4, M(0x16171a, 0.4));
  }
  if (ang && !far) { // armoured truck dressing
    const am = M(0x10141a, 0.35);
    for (let k = 0; k < 3; k++) { const z = zWT - 1.5 - k * 1.05; if (z < zEnd + 0.6) break; sidePatch(body, sec, z - 0.2, z + 0.2, winLow + 0.18, winLow + 0.36, M(0x0a1016, 1), { nz: 1, ny: 1, off: 0.02 }); sidePatch(body, sec, z - 0.26, z + 0.26, winLow + 0.12, winLow + 0.42, am, { nz: 1, ny: 1, off: 0.012 }); }
    for (const sd of [1, -1]) { body.box(0.22, 0.05, xf - xr - ra * 2 - 0.1, sd * (W2 + 0.04), yb + 0.06, (xf + xr) / 2, am); body.box(0.05, 0.05, 2.4, sd * (W2 - 0.2), top + 0.06, -0.6, am); }
    body.cyl(0.46, 0.5, 0.12, 0, top + 0.05, -0.5, am, 'y', 12); body.box(0.5, 0.03, 0.5, 0, top + 0.12, -0.5, M(0x181c22, 0.4));
    sidePatch(body, sec, zEnd + 0.5, zWT - 1.2, belt - 0.35, belt - 0.2, M(0xd8dade, 0.7), { ny: 1, off: 0.004 });
    for (const sd of [1, -1]) body.box(0.12, 0.1, 0.12, sd * (W2 - 0.2), top + 0.04, zWT - 0.15, M(0xd8dce0, 1, 11));
  }
  if (!s.bus && !s.cab && !ang && !far) { // panel van sides
    const z0 = zWT - 1.1, z1 = z0 - 1.25; for (const z of [z1]) sidePatch(body, sec, z - 0.006, z + 0.006, yb + 0.14, winTop, SEAM, { nz: 1, ny: 3, off: 0.003 }); sidePatch(body, sec, z1, z0, winTop + 0.02, winTop + 0.032, SEAM, { ny: 1, off: 0.003 }); sidePatch(body, sec, z1 + 0.06, z1 + 0.22, belt - 0.14, belt - 0.105, TRIM, { nz: 1, ny: 1, off: 0.016 });
    for (let k = 0; k < 3; k++) sidePatch(body, sec, zEnd + 0.3, z0 - 0.1, yb + 0.42 + k * 0.42, yb + 0.435 + k * 0.42, M(0x000000, 0.3), { ny: 1, off: 0.002 });
    for (let k = 0; k < 4; k++) topPatch(body, sec, zEnd + 0.5 + k * 0.8, zEnd + 0.56 + k * 0.8, -W2 + 0.3, W2 - 0.3, PAINT, { nz: 1, nx: 3, off: 0.02 });
    if (hero) { const z = xr + ra + 0.2, y = belt - 0.25, p = surfSide(sec(z), y, z, -1); sidePatch(body, sec, z - 0.07, z + 0.07, y - 0.07, y + 0.07, SEAM, { side: -1, nz: 2, ny: 2, off: 0.002 }); body.cyl(0.06, 0.06, 0.008, p[0] - 0.004, y, z, PAINT, 'x', 16); }
  }
  const wheelW = clamp(wr * 0.74, 0.26, 0.36), wx = W2 - wheelW * 0.5 - 0.04;
  const wheels = [[wx, xf, true], [-wx, xf, true], [wx, xr, false], [-wx, xr, false]];
  if (s.lightbar === 'bar') lightBar(body, 0, (s.cab ? top : top) + 0.05, zWT - 0.35, Math.min(1.5, W2 * 1.3), barPts, hero);
  if (s.cab) {
    const z0 = -hl, z1 = hl - s.cab - 0.08, zc = (z0 + z1) / 2, len = z1 - z0, by0 = yb + 0.42, medic = st.module === 'medic', bw = W2 + (medic ? 0.0 : 0.0), bh = s.H - by0;
    const frame = M(0x121316, 0.3), alu = M(0xb8bcc2, 0.7), boxM = medic ? PAINT : M(0xe2e2de, 0.5);
    if (hero) body.rbox(bw * 2, bh, len, 0.05, 0, by0 + bh / 2, zc, boxM, 0, 0, 0, 4); else body.box(bw * 2, bh, len, 0, by0 + bh / 2, zc, boxM);
    body.box(1.0, 0.16, len + s.cab - 1.0, 0, by0 - 0.1, zc + s.cab / 2 - 0.5, frame);
    for (const sd of [1, -1]) { // rear wheel boxes + mudflaps
      const g = new THREE.CylinderGeometry(ra + 0.02, ra + 0.02, 0.5, 12, 1, false, 0, Math.PI); g.rotateZ(Math.PI / 2); g.rotateX(-Math.PI / 2); g.translate(sd * (W2 - 0.25), wr, xr); body.add(g, WELL);
      body.box(0.5, 0.04, ra * 2 + 0.2, sd * (W2 - 0.25), wr + ra + 0.05, xr, frame); body.box(0.44, 0.36, 0.02, sd * (W2 - 0.26), wr + 0.05, xr - ra - 0.06, RUBBER);
    }
    tailPts.push([W2 - 0.2, by0 + 0.14, -hl - 0.03], [-(W2 - 0.2), by0 + 0.14, -hl - 0.03]);
    for (const sd of [1, -1]) { const x0 = sd * (bw - 0.08), x1 = sd * (bw - 0.3); capQ(Math.max(x0, x1), Math.min(x0, x1), by0 + 0.05, by0 + 0.22, -hl - 0.004, far ? L_TAIL(sd) : L_TAILLED(sd), 0.004, body, far ? null : ATLAS.led(0)); if (!far) { capQ(Math.max(x0, x1), Math.min(x0, x1), by0 + 0.23, by0 + 0.3, -hl - 0.004, L_IND(sd), 0.004); capQ(Math.max(x0, x1) - (sd > 0 ? 0.12 : 0), Math.min(x0, x1) + (sd < 0 ? 0.12 : 0), by0 - 0.04, by0 + 0.04, -hl - 0.004, L_REV, 0.004); } }
    if (!far) {
      for (const sd of [1, -1]) for (const y of [by0 + 0.03, s.H - 0.03]) body.box(0.05, 0.06, len + 0.02, sd * bw, y, zc, medic ? M(0xcfd2d6, 0.6) : alu);
      for (const sd of [1, -1]) for (const z of [z0 + 0.03, z1 - 0.03]) body.box(0.06, bh, 0.06, sd * bw, by0 + bh / 2, z, medic ? M(0xcfd2d6, 0.6) : alu);
      body.box(bw * 2 - 0.1, 0.08, 0.12, 0, yb + 0.16, -hl - 0.02, frame); for (const sd of [1, -1]) body.box(0.06, 0.3, 0.06, sd * 0.7, yb + 0.3, -hl + 0.02, frame);
      body.decal([0, yb + 0.27, -hl - 0.024], [-1, 0, 0], [0, 1, 0], 0.36, 0.1, M(0xe8e8e2, 0.4), ATLAS.plate);
      if (medic) {
        const sm = M(s.stripe, 0.8), bl = M(0x1c4a8a, 0.8);
        for (const sd of [1, -1]) { const x = sd * (bw + 0.004), q = (za, zb, ya, yb2, m, r) => { const u = r ? (a, b) => rectUV(r, a, b) : null; if (sd > 0) body.flat([x, ya, za], [x, yb2, za], [x, yb2, zb], [x, ya, zb], m, u && [u(1, 0), u(1, 1), u(0, 1), u(0, 0)]); else body.flat([x, ya, zb], [x, yb2, zb], [x, yb2, za], [x, ya, za], m, u && [u(1, 0), u(1, 1), u(0, 1), u(0, 0)]); };
          q(z0 + 0.06, z1 - 0.06, by0 + 0.5, by0 + 0.72, sm); q(z0 + 0.06, z1 - 0.06, by0 + 0.76, by0 + 0.8, bl); q(zc - 0.9, zc - 0.3, by0 + 1.1, by0 + 1.55, M(0x0a1016, 1)); q(zc + 0.5, zc + 1.0, by0 + 1.1, by0 + 1.55, M(0x0a1016, 1));
          q(zc - 0.02 + 0.0, zc + 0.14, by0 + 1.0, by0 + 1.6, bl); q(zc - 0.19, zc + 0.31, by0 + 1.22, by0 + 1.38, bl);
          if (hero) q(zc - 1.1, zc + 1.3, by0 + 0.28, by0 + 0.46, MR(0xf4f4f4, 0.8, ATLAS.text(2)), ATLAS.text(2));
          for (const z of [z0 + 0.3, z1 - 0.3]) { body.box(0.04, 0.12, 0.3, sd * (bw + 0.01), s.H - 0.16, z, M(sd > 0 ? 0x7a1010 : 0x10247a, 1, sd > 0 ? 9 : 10)); barPts.push([sd * (bw + 0.05), s.H - 0.16, z, sd > 0 ? 9 : 10]); } }
        const zb = -hl - 0.004; capQ(0.006, -0.006, by0 + 0.06, s.H - 0.1, zb, SEAM, 0.003); for (let k = 0; k < 6; k++) { const xa = -bw + 0.1 + k * (bw * 2 - 0.2) / 6; body.flat([xa + 0.34, by0 + 0.3, zb - 0.004], [xa + 0.34, by0 + 0.7, zb - 0.004], [xa, by0 + 0.5, zb - 0.004], [xa, by0 + 0.3, zb - 0.004], k % 2 ? sm : M(0xe8d028, 0.8)); }
        for (const sd of [1, -1]) { capQ(Math.max(sd * 0.2, sd * 0.75), Math.min(sd * 0.2, sd * 0.75), by0 + 1.1, by0 + 1.5, zb, M(0x0a1016, 1), 0.004); body.box(0.34, 0.1, 0.05, sd * (bw - 0.3), s.H - 0.14, -hl - 0.02, M(sd > 0 ? 0x7a1010 : 0x10247a, 1, sd > 0 ? 9 : 10)); barPts.push([sd * (bw - 0.3), s.H - 0.14, -hl - 0.06, sd > 0 ? 9 : 10]); }
        body.box(bw * 2 - 0.6, 0.1, 0.3, 0, s.H + 0.03, z1 - 0.3, M(0xd8dce0, 0.9)); body.box(0.5, 0.2, 0.6, 0, s.H + 0.08, zc - 0.3, M(0xcfd2d6, 0.4));
      } else {
        for (const sd of [1, -1]) { const x = sd * (bw + 0.004); if (sd > 0) body.flat([x, by0 + bh * 0.42, z0 + 0.1], [x, by0 + bh * 0.58, z0 + 0.1], [x, by0 + bh * 0.58, z1 - 0.1], [x, by0 + bh * 0.42, z1 - 0.1], PAINT); else body.flat([x, by0 + bh * 0.42, z1 - 0.1], [x, by0 + bh * 0.58, z1 - 0.1], [x, by0 + bh * 0.58, z0 + 0.1], [x, by0 + bh * 0.42, z0 + 0.1], PAINT); for (let k = 1; k < 6; k++) body.box(0.012, bh - 0.12, 0.03, sd * (bw + 0.006), by0 + bh / 2, z0 + k * len / 6, M(0xcacac6, 0.5));
          if (hero) { const xx = sd * (bw + 0.008), r = ATLAS.text(5), u = (a, b) => rectUV(r, a, b), za = zc - 1.4, zb = zc + 1.4, ya = by0 + bh * 0.43, yb2 = by0 + bh * 0.57, mm = MR(0xf0f0f0, 0.6, r); if (sd > 0) body.flat([xx, ya, za], [xx, yb2, za], [xx, yb2, zb], [xx, ya, zb], mm, [u(1, 0), u(1, 1), u(0, 1), u(0, 0)]); else body.flat([xx, ya, zb], [xx, yb2, zb], [xx, yb2, za], [xx, ya, za], mm, [u(1, 0), u(1, 1), u(0, 1), u(0, 0)]); } }
        const zb = -hl - 0.004; capQ(bw - 0.1, -(bw - 0.1), by0 + 0.08, s.H - 0.14, zb, M(0xc8c8c4, 0.5), 0.004); for (let k = 0; k < 9; k++) body.box(bw * 2 - 0.22, 0.014, 0.012, 0, by0 + 0.2 + k * (bh - 0.4) / 9, -hl - 0.012, M(0x8a8c90, 0.5)); body.box(0.3, 0.04, 0.03, 0, by0 + 0.14, -hl - 0.02, frame);
        body.cyl(0.26, 0.26, 0.9, W2 - 0.34, yb + 0.28, zc + 0.6, STEEL, 'z', 12); body.box(0.5, 0.4, 0.6, -(W2 - 0.34), yb + 0.3, zc + 0.5, frame);
        body.box(bw * 2 - 0.3, 0.5, 0.5, 0, s.H - 0.36, z1 + 0.3, M(0xd8d8d4, 0.5));
      }
    }
    wheels.push([wx - wheelW * 1.02, xr, false], [-(wx - wheelW * 1.02), xr, false]);
  }
  return { body: body.build(), glass: glass && glass.n ? glass.build() : null, tris: body.tris + (glass ? glass.tris : 0), wheels, head: headPts, tail: tailPts, bar: barPts, wheelW, rim: st.rim, rimDark: !!st.rimDark, seats, cabin, steer: [seatX, belt + 0.02, zWB - 0.62], kind: 'box', shadowL: s.L, shadowW: s.W,
    hinge: [0, 0, 0, 0], axles: [xf, xr], caliper: s.armored ? 0x1a1b1e : 0x3a3c40, bumpY: [fy0 + 0.06, yb + 0.1], doorZ: [0, 0, 0], dims: [s.H, yb], frame: { s, kind: "box", hl, W2, yb, wr, ra, xf, xr, top, belt, sec, zWT, zWB, zEnd } };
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
  const hero = lod === 0, far = lod === 2, b = new Soup(hero ? 32768 : 8192), g = far ? null : new Soup(1024), wr = s.wr, fw = 0.72, rw = -0.7, FR = M(0x26282c, 0.6), EN = M(0x34363c, 0.7), blk = M(0x0b0b0d, 0.3);
  // one sculpted shell: tail cowl, seat, tank, side fairing and nose
  const TOP = [[-0.98, 0.9], [-0.62, 0.92], [-0.44, 0.84], [-0.1, 0.84], [0.06, 0.97], [0.3, 1.0], [0.46, 0.96], [0.62, 1.0], [0.92, 0.82]];
  const BOT = [[-0.98, 0.84], [-0.56, 0.78], [-0.32, 0.72], [-0.2, 0.5], [-0.08, 0.33], [0.3, 0.29], [0.4, 0.42], [0.5, 0.68], [0.92, 0.76]];
  const WID = [[-0.98, 0.04], [-0.82, 0.1], [-0.5, 0.13], [-0.2, 0.15], [0.15, 0.18], [0.4, 0.2], [0.62, 0.18], [0.82, 0.12], [0.92, 0.05]];
  const sec = (z) => { const w = pl(z, WID), yLow = pl(z, BOT), top = pl(z, TOP), ySh = Math.max(yLow + 0.03, top - 0.012), r = Math.max(0.01, Math.min(0.05, w * 0.5, (ySh - yLow) * 0.45)), yC = ySh - r, sx = (y) => w - 0.06 * Math.pow(c01((yLow + 0.22 - y) / 0.22), 2) * (ySh - yLow > 0.3 ? 1 : 0), cx = sx(yC) - r; return { z, yLow, yC, r, sx, cx, xin: 0, ty: (x) => top + (ySh - top) * smooth(Math.abs(x) / Math.max(0.01, cx)), ys: hero ? [-9, yLow + (yC - yLow) * 0.2, yLow + (yC - yLow) * 0.35, yLow + (yC - yLow) * 0.55, yLow + (yC - yLow) * 0.7, yLow + (yC - yLow) * 0.85, 9] : [-9, yLow + (yC - yLow) * 0.35, yLow + (yC - yLow) * 0.7, 9] }; };
  const zs = stations([-0.5, -0.08, -0.32, -0.2, 0.3, 0.4, 0.5, 0.62], -0.98, 0.92, far ? 0.2 : hero ? 0.03 : 0.07);
  const sh = buildShell(zs, sec, far ? 2 : hero ? 6 : 3, hero ? 4 : 2);
  const kV0 = hero ? 2 : 1;
  emitShell(sh, (reg, k, zm) => {
    if (reg !== 0 && zm > -0.5 && zm < -0.08) return blk;   // seat
    if (reg === 0 && k < kV0 && zm > -0.2 && zm < 0.42) return M(0x0e0f11, 0.4);                        // belly pan
    if (reg === 0 && k === kV0 && zm > 0.02 && zm < 0.3) return M(0x070708, 0.1); // side vent
    return PAINT;
  }, b, null, { capF: PAINT, capR: PAINT });
  // engine glimpsed behind the fairing, frame spars, swingarm, chain
  if (hero) { b.rbox(0.22, 0.3, 0.4, 0.04, 0, 0.5, 0.1, EN, 0, 0, 0, 4); for (let k = 0; k < 4; k++) b.box(0.24, 0.008, 0.3, 0, 0.42 + k * 0.05, 0.12, M(0x4a4c52, 0.8)); b.cyl(0.1, 0.1, 0.26, 0, 0.42, -0.1, FR, 'x', 18); b.cyl(0.07, 0.07, 0.28, 0, 0.42, -0.1, M(0x6a6e74, 0.85), 'x', 16); }
  else { b.box(0.22, 0.3, 0.4, 0, 0.5, 0.1, EN); b.cyl(0.1, 0.1, 0.26, 0, 0.42, -0.1, FR, 'x', 10); }
  for (const sd of [1, -1]) { b.bar(sd * 0.13, 0.9, 0.42, sd * 0.13, 0.5, -0.14, 0.04, M(0x9a9ea4, 0.8), 0.07); b.bar(sd * 0.085, 0.47, -0.14, sd * 0.085, wr, rw, 0.035, M(0x9a9ea4, 0.8), 0.075); b.rod(sd * 0.09, 1.0, 0.45, sd * 0.09, wr, fw, 0.026, CHROME, hero ? 14 : 8); b.rod(sd * 0.09, 0.72, 0.56, sd * 0.09, wr, fw, 0.034, M(0x1a1b1e, 0.6), hero ? 14 : 8); b.box(0.06, 0.02, 0.07, sd * 0.2, 0.36, -0.12, blk); b.rod(sd * 0.1, 0.4, -0.12, sd * 0.2, 0.36, -0.12, 0.01, FR, 4); }
  b.bar(0.1, wr + 0.09, rw, 0.1, 0.5, -0.12, 0.012, blk, 0.03); b.bar(0.1, wr - 0.07, rw, 0.1, 0.4, -0.12, 0.012, blk, 0.03); b.cyl(0.085, 0.085, 0.012, 0.1, wr, rw, FR, 'x', hero ? 24 : 12);
  if (hero) { b.cyl(0.045, 0.045, 0.014, 0.1, 0.42, -0.12, FR, 'x', 14); for (let k = 0; k < 18; k++) { const a = k / 18 * Math.PI * 2; b.box(0.012, 0.012, 0.012, 0.1, wr + Math.sin(a) * 0.088, rw + Math.cos(a) * 0.088, M(0x6a6e74, 0.9)); } }
  b.bar(0, 0.7, -0.3, 0, 0.45, -0.3, 0.05, M(0xc8a428, 0.6)); // shock
  if (hero) for (let k = 0; k < 7; k++) { const t = k / 6, y = lerp(0.47, 0.68, t); b.cyl(0.032, 0.032, 0.008, 0, y, -0.3, M(0xc8a428, 0.7), 'y', 10); }
  archStrip(b, fw, wr, wr + 0.035, 0.35, 2.2, 0.065, PAINT, far ? 4 : hero ? 16 : 8); archStrip(b, rw, wr, wr + 0.04, 1.0, 2.0, 0.075, blk, far ? 3 : hero ? 10 : 5, 0.03);
  // exhaust, bars, mirrors, lamps, plate
  b.rod(-0.12, 0.33, 0.25, -0.15, 0.33, -0.25, 0.03, STEEL, 7); b.rod(-0.15, 0.33, -0.25, -0.17, 0.56, -0.86, 0.058, CHROME, hero ? 18 : 10); b.cyl(0.04, 0.04, 0.02, -0.172, 0.565, -0.985, WELL, 'z', 8);
  if (hero) { const gt = new THREE.TorusGeometry(0.05, 0.008, 6, 18); gt.translate(-0.172, 0.565, -0.98); b.add(gt, CHROME); b.rod(-0.15, 0.33, -0.25, -0.16, 0.45, -0.55, 0.062, M(0x1a1b1e, 0.6), 14); }
  for (const sd of [1, -1]) { b.rod(sd * 0.1, 0.99, 0.44, sd * 0.3, 0.96, 0.36, 0.014, blk, 6); b.rod(sd * 0.22, 0.97, 0.39, sd * 0.31, 0.955, 0.355, 0.02, RUBBER, hero ? 10 : 6); b.rod(sd * 0.14, 0.98, 0.72, sd * 0.27, 1.1, 0.64, 0.008, blk, 4); b.box(0.09, 0.05, 0.02, sd * 0.28, 1.11, 0.635, PAINT); b.box(0.08, 0.04, 0.006, sd * 0.28, 1.11, 0.622, M(0x9aa4ac, 1)); }
  for (const sd of [1, -1]) { b.box(0.075, 0.035, 0.03, sd * 0.055, 0.82, 0.905, L_HEAD(sd), 0, sd * 0.35); b.box(0.04, 0.02, 0.03, sd * 0.16, 0.84, 0.74, L_IND(sd)); b.box(0.035, 0.02, 0.03, sd * 0.1, 0.8, -0.9, L_IND(sd)); if (!far) b.box(0.09, 0.008, 0.02, sd * 0.06, 0.845, 0.902, L_DRL, 0, sd * 0.35); }
  b.box(0.1, 0.03, 0.02, 0, 0.88, -0.985, far ? L_TAIL(1) : MR(0x8a0c0c, 0.9, ATLAS.led(0), 3)); b.bar(0, 0.84, -0.88, 0, 0.66, -1.0, 0.02, blk);
  if (far) b.box(0.13, 0.09, 0.008, 0, 0.64, -1.005, M(0xd0d0c4, 0.4, 12)); else { b.decal([0, 0.64, -1.01], [-1, 0, 0], [0, 1, 0], 0.16, 0.08, M(0xe8e8e2, 0.4), ATLAS.plate); b.box(0.06, 0.008, 0.012, 0, 0.69, -1.0, L_MARK(0xf0ecd8)); }
  if (hero) { b.decal([0.0, 0.93, 0.38], [-1, 0, 0], [0, 0.5, 0.86], 0.12, 0.045, MR(0xe0e4ea, 0.6, ATLAS.gauge(1), 15), ATLAS.gauge(1)); for (const sd of [1, -1]) { const p = surfSide(sec(0.2), 0.86, 0.2, sd); b.decal([p[0] + sd * 0.004, 0.86, 0.2], [0, 0, sd > 0 ? -1 : 1], [0, 1, 0], 0.16, 0.02, { ...PAINT, sh: 0.6 }, ATLAS.script(SCRIPT.wasp)); } }
  if (g) { const ws = new THREE.SphereGeometry(1, hero ? 18 : 10, hero ? 10 : 6, 0, Math.PI * 2, 0, Math.PI * 0.5); g.add(ws, GW(1), g.xf(0, 0.985, 0.6, -0.95, 0, 0, 0.13, 0.19, 0.16)); } else b.ball(0.12, 0.1, 0.1, 0, 1.03, 0.62, M(0x0a1016, 1), 8, 5);
  return { body: b.build(), glass: g && g.n ? g.build() : null, tris: b.tris + (g ? g.tris : 0), wheels: [[0, fw, true], [0, rw, false]], head: [[0, 0.82, 0.94]], tail: [[0, 0.88, -1.0]], bar: [], wheelW: 0.13, rim: 4, rimDark: false, seats: [], kind: 'bike', shadowL: s.L, shadowW: s.W * 0.7,
    hinge: [0, 0, 0, 0], axles: [fw, rw], caliper: CALIPER.wasp, bumpY: [0.4, 0.4], doorZ: [0, 0, 0], dims: [s.H, 0.2], frame: null };
}

// lod 0 = hero (close range on High/Ultra), 1 = mid, 2 = far
export function buildVehicleGeometry(id, lod = 1) {
  const s = VT[id];
  return s.kind === 'car' ? carGeo(s, lod) : s.kind === 'box' ? boxGeo(s, lod) : bikeGeo(s, lod);
}

// ------------------------------------------------------------------ wheels (unit radius, unit width along x; both faces dressed)
// designs: 0 five-spoke, 1 multi-spoke, 2 steel with cap, 3 six-spoke truck, 4 motorcycle, 5 distant.  aM.w = 1 marks tyre rubber (it can go flat).
// uv: atlas (sidewall lettering, centre-cap emblem); uv1: tread normal map.
export const RIM_DESIGNS = 13;
// rim catalogue for customisation: name -> design
export const RIMS = { five: 0, multi: 1, steel: 2, truck: 3, mesh: 6, deep: 7, turbine: 8, beadlock: 9, race: 10, split: 11, aero: 12 };
export function wheelGeometry(design = 0, dark = false, hq = true) {
  const w = new Soup(4096), TY = M(0x0c0c0d, 0.12), SW = M(0x6a6a6c, 0.16), alloy = { ...(dark ? M(0x1c1d20, 0.8) : M(0xb8bcc2, 0.9)), pm: 1 }, alloy2 = dark ? M(0x101113, 0.7) : M(0x8c9096, 0.8), face = { ...(dark ? M(0x24262a, 0.85) : M(0xd0d4d8, 0.95)), pm: 1 }, hub = dark ? M(0x2a2c30, 0.8) : CHROME;
  const T1 = [], tyre = (m) => ({ ...m, part: 1 }), sbar = (x0, y0, z0, x1, y1, z1, thick, m, width = thick) => w.bar(x0, y0, z0, x1, y1, z1, width, m, thick, [1, 0, 0]);
  if (design === 5) { const t = new THREE.CylinderGeometry(1, 1, 1, 14); t.rotateZ(Math.PI / 2); w.add(t, tyre(TY)); for (const sd of [1, -1]) { w.cyl(0.64, 0.64, 0.02, sd * 0.5, 0, 0, M(0x8a8e94, 0.6), 'x', 12); w.cyl(0.42, 0.42, 0.024, sd * 0.5, 0, 0, M(0x2a2c30, 0.4), 'x', 10); } return finishWheel(w, T1); }
  const bike = design === 4, Rr = bike ? 0.74 : design === 2 ? 0.6 : design === 3 ? 0.62 : 0.7, seg = hq ? 40 : 20;
  // tyre: hand-built lathe so each band gets its own uv (sidewall lettering, tread)
  const prof = bike ? [[Rr, -0.5], [Rr + 0.1, -0.5], [0.88, -0.44], [0.94, -0.36], [0.985, -0.22], [1, -0.08], [1, 0.08], [0.985, 0.22], [0.94, 0.36], [0.88, 0.44], [Rr + 0.1, 0.5], [Rr, 0.5]]
    : [[Rr, -0.44], [Rr + 0.03, -0.5], [0.8, -0.505], [0.88, -0.5], [0.94, -0.475], [0.975, -0.43], [0.995, -0.36], [1, -0.3], [1, 0.3], [0.995, 0.36], [0.975, 0.43], [0.94, 0.475], [0.88, 0.5], [0.8, 0.505], [Rr + 0.03, 0.5], [Rr, 0.44]];
  const PN = prof.map((p, j) => { const a = prof[Math.max(0, j - 1)], b = prof[Math.min(prof.length - 1, j + 1)], dr = b[0] - a[0], dx = b[1] - a[1], l = Math.hypot(dr, dx) || 1; return [dr / l, -dx / l]; }); // (axial, radial) normal
  const swR0 = Rr + 0.06, swR1 = 0.97, tr = ATLAS.tyre;
  for (let j = 0; j < prof.length - 1; j++) {
    const [r0, x0] = prof[j], [r1, x1] = prof[j + 1], isSide = Math.abs(x0) > 0.45 && Math.abs(x1) > 0.45 && Math.min(r0, r1) >= swR0 - 0.02, isTread = Math.abs(x0) <= 0.36 && Math.abs(x1) <= 0.36 && r0 > 0.99;
    const m = tyre(isSide ? SW : TY);
    for (let i = 0; i < seg; i++) {
      const a0 = i / seg * Math.PI * 2, a1 = (i + 1) / seg * Math.PI * 2, P = (r, x, a) => [x, Math.cos(a) * r, Math.sin(a) * r], N = (k, a) => { const n = PN[k]; return [n[0], Math.cos(a) * n[1], Math.sin(a) * n[1]]; };
      let ua, ub, uc, ud;
      if (isSide) { const h = seg / 2, f0 = (i % h) / h, f1 = (i % h + 1) / h, s0 = x0 > 0 ? 1 - f0 : f0, s1 = x0 > 0 ? 1 - f1 : f1, v = (r) => c01((r - swR0) / (swR1 - swR0)); ua = rectUV(tr, s0, v(r0)); ub = rectUV(tr, s0, v(r1)); uc = rectUV(tr, s1, v(r1)); ud = rectUV(tr, s1, v(r0)); }
      const A = P(r0, x0, a0), B = P(r1, x1, a0), C = P(r1, x1, a1), D = P(r0, x0, a1), base = w.n;
      w.quad(A, B, C, D, N(j, a0), N(j + 1, a0), N(j + 1, a1), N(j, a1), m, ua, ub, uc, ud);
      const t = (x) => 0.12 + 0.86 * c01((x + 0.36) / 0.72), tu = (a) => a / (Math.PI * 2) * 36;
      const q = isTread ? [[tu(a0), t(x0)], [tu(a0), t(x1)], [tu(a1), t(x1)], [tu(a0), t(x0)], [tu(a1), t(x1)], [tu(a1), t(x0)]] : null;
      for (let k = 0; k < 6; k++) T1[base + k] = q ? q[k] : null;
    }
  }
  if (!bike) for (const sd of [1, -1]) { const g = new THREE.CylinderGeometry(Rr - 0.015, Rr - 0.015, 0.88, seg, 1, true); g.rotateZ(Math.PI / 2); const N = g.attributes.normal; for (let i = 0; i < N.count; i++) N.setXYZ(i, -N.getX(i), -N.getY(i), -N.getZ(i)); const I = g.index.array; for (let i = 0; i < I.length; i += 3) { const k = I[i + 1]; I[i + 1] = I[i + 2]; I[i + 2] = k; } w.add(g, alloy2); break; } // barrel (inside)
  else { const g = new THREE.TorusGeometry(Rr - 0.03, 0.05, 6, seg); g.rotateY(Math.PI / 2); w.add(g, alloy2); }
  for (const sd of [1, -1]) {
    const fx = sd * (bike ? 0.2 : 0.4), mk = (g, m, x = fx) => { g.rotateZ(-Math.PI / 2); if (sd < 0) g.rotateY(Math.PI); g.translate(x, 0, 0); w.add(g, m); };
    { const g = new THREE.TorusGeometry(Rr - 0.02, 0.035, hq ? 6 : 4, seg); g.rotateY(Math.PI / 2); g.translate(sd * (bike ? 0.26 : 0.44), 0, 0); w.add(g, face); } // rim lip
    if (bike) { const g = new THREE.RingGeometry(0.3, 0.52, 20); g.rotateY(sd * Math.PI / 2); g.translate(sd * 0.34, 0, 0); w.add(g, M(0x8a8e94, 0.8)); }
    if (design === 2) { // steel wheel with dog-dish cap
      mk(new THREE.CylinderGeometry(Rr - 0.03, Rr - 0.03, 0.05, seg, 1, true), dark ? M(0x0e0f11, 0.5) : M(0x9a9ea4, 0.7), sd * 0.36);
      { const g = new THREE.RingGeometry(0.2, Rr - 0.03, seg, 1); g.rotateY(sd * Math.PI / 2); g.translate(sd * 0.385, 0, 0); w.add(g, dark ? M(0x0e0f11, 0.5) : M(0x9a9ea4, 0.7)); }
      mk(new THREE.CylinderGeometry(0.2, 0.32, 0.1, 24), hub, sd * 0.42);
      for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; w.cyl(0.045, 0.045, 0.02, sd * 0.39, Math.cos(a) * (Rr - 0.16), Math.sin(a) * (Rr - 0.16), WELL, 'x', 8); }
    } else if (design >= 6) { // customisation rims
      const TAU = Math.PI * 2, hx = fx + sd * 0.03, rx = fx - sd * 0.05, r0 = 0.15, r1 = Rr - 0.04;
      const spoke = (a0, a1, rA, rB, t, wd, m = alloy, xa = hx, xb = rx) => sbar(xa, Math.cos(a0) * rA, Math.sin(a0) * rA, xb, Math.cos(a1) * rB, Math.sin(a1) * rB, t, m, wd);
      if (design === 6) { for (let k = 0; k < 14; k++) for (const dir of [1, -1]) { const a = k / 14 * TAU; spoke(a, a + dir * 0.45, r0 + 0.04, r1, 0.045, 0.03); } }
      else if (design === 7) { const dx = fx - sd * 0.17; for (let k = 0; k < 8; k++) { const a = k / 8 * TAU; spoke(a, a, r0, r1 - 0.1, 0.05, 0.05, alloy, dx, fx - sd * 0.14); } const g = new THREE.RingGeometry(r1 - 0.12, Rr - 0.01, seg, 1); g.rotateY(sd * Math.PI / 2); g.translate(sd * 0.43, 0, 0); w.add(g, face); const g2 = new THREE.CylinderGeometry(r1 - 0.12, r1 - 0.12, 0.3, seg, 1, true); g2.rotateZ(Math.PI / 2); g2.translate(sd * 0.29, 0, 0); w.add(g2, alloy2); }
      else if (design === 8) { for (let k = 0; k < 18; k++) { const a = k / 18 * TAU, rm = (r0 + r1) / 2; spoke(a, a + 0.16, r0, rm, 0.04, 0.085); spoke(a + 0.16, a + 0.38, rm, r1, 0.04, 0.085); } }
      else if (design === 9) { for (let k = 0; k < 6; k++) { const a = k / 6 * TAU; spoke(a, a, r0, r1, 0.12, 0.16); } const g = new THREE.TorusGeometry(Rr - 0.06, 0.03, 6, seg); g.rotateY(Math.PI / 2); g.translate(sd * 0.45, 0, 0); w.add(g, alloy2); if (hq) for (let k = 0; k < 16; k++) { const a = k / 16 * TAU; w.cyl(0.018, 0.018, 0.03, sd * 0.47, Math.cos(a) * (Rr - 0.06), Math.sin(a) * (Rr - 0.06), STEEL, 'x', 6); } }
      else if (design === 10) { for (let k = 0; k < 3; k++) { const a = k / 3 * TAU + 0.5; spoke(a, a, r0, r1, 0.1, 0.24); } }
      else if (design === 11) { for (let k = 0; k < 7; k++) for (const off of [-0.09, 0.09]) { const a = k / 7 * TAU; spoke(a + off * 0.3, a + off, r0, r1, 0.08, 0.055); } }
      else { mk(new THREE.CylinderGeometry(r1, r1, 0.03, seg), face, sd * 0.4); for (let k = 0; k < 5; k++) { const a = k / 5 * TAU; w.cyl(0.07, 0.07, 0.034, sd * 0.4, Math.cos(a) * 0.4, Math.sin(a) * 0.4, M(0x08080a, 0.2), 'x', 12); } }
      mk(new THREE.CylinderGeometry(0.17, 0.21, 0.12, 24), hub, sd * 0.4);
      if (hq) for (let k = 0; k < 5; k++) { const a = (k + 0.5) / 5 * TAU; w.cyl(0.03, 0.03, 0.05, sd * 0.46, Math.cos(a) * 0.13, Math.sin(a) * 0.13, STEEL, 'x', 6); }
    } else {
      const n = design === 0 ? 5 : design === 1 ? 10 : design === 3 ? 6 : 5, sw = design === 0 ? 0.17 : design === 1 ? 0.07 : design === 3 ? 0.22 : 0.07, stk = design === 3 ? 0.14 : bike ? 0.06 : 0.09;
      for (let k = 0; k < n; k++) {
        const a = k / n * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a), hx = fx + sd * 0.03, rx = fx - sd * 0.05, r0 = bike ? 0.1 : 0.14, r1 = Rr - 0.04;
        if (design === 0) for (const off of [-0.11, 0.11]) { const b2 = a + off, cb = Math.cos(b2), sb = Math.sin(b2), a2 = a + off * 0.35, c2 = Math.cos(a2), s2 = Math.sin(a2); sbar(hx, c2 * r0, s2 * r0, rx, cb * r1, sb * r1, stk, alloy, sw * 0.45); if (hq) sbar(hx + sd * 0.012, c2 * r0, s2 * r0, rx + sd * 0.012, cb * (r1 - 0.02), sb * (r1 - 0.02), stk * 0.3, face, sw * 0.3); }
        else { sbar(hx, ca * r0, sa * r0, rx, ca * r1, sa * r1, stk, alloy, sw); if (!bike && hq) sbar(hx + sd * 0.012, ca * r0, sa * r0, rx + sd * 0.012, ca * (r1 - 0.02), sa * (r1 - 0.02), stk * 0.3, face, sw * 0.55); }
      }
      mk(new THREE.CylinderGeometry(design === 3 ? 0.22 : 0.17, design === 3 ? 0.3 : 0.21, 0.12, 24), hub, sd * (bike ? 0.16 : 0.4));
      const nl = hq ? (design === 3 ? 6 : 5) : 0; for (let k = 0; k < nl; k++) { const a = (k + 0.5) / nl * Math.PI * 2; w.cyl(0.03, 0.03, 0.05, sd * (bike ? 0.22 : 0.46), Math.cos(a) * (design === 3 ? 0.2 : 0.13), Math.sin(a) * (design === 3 ? 0.2 : 0.13), STEEL, 'x', 6); }
    }
    if (!bike && hq) { const g = new THREE.CylinderGeometry(0.075, 0.075, 0.01, 18); g.rotateZ(-sd * Math.PI / 2); g.translate(sd * 0.47, 0, 0); w.add(g, MR(0xd8dce0, 1, ATLAS.badge(15))); w.cyl(0.012, 0.012, 0.06, sd * 0.43, (Rr - 0.06), 0, M(0x1a1b1e, 0.4), 'x', 6); }
  }
  return finishWheel(w, T1);
}
function finishWheel(w, T1) {
  const g = w.build(), n = w.n, a = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) { const t = T1[i]; if (t) { a[i * 2] = t[0]; a[i * 2 + 1] = t[1]; } else { a[i * 2] = 0.5; a[i * 2 + 1] = 0.02; } }
  g.setAttribute('uv1', new THREE.BufferAttribute(a, 2)); return g;
}
// brake disc, dust shield and caliper: does not spin with the wheel (unit radius like the wheel). Paint mask marks the caliper (per-instance colour).
export function hubGeometry() {
  const h = new Soup(2048), disc = M(0x6a6c70, 0.7), hat = M(0x2a2c30, 0.5);
  h.cyl(0.6, 0.6, 0.12, 0, 0, 0, disc, 'x', 28); h.cyl(0.36, 0.36, 0.13, 0, 0, 0, hat, 'x', 16); h.cyl(0.66, 0.66, 0.02, 0, 0, 0, M(0x0a0a0b, 0.1), 'x', 20); h.cyl(0.5, 0.5, 0.122, 0, 0, 0, M(0x8a8c90, 0.85), 'x', 28, true);
  const cal = { c: [1, 1, 1], pm: 1, lamp: 0, sh: 0.6 }, th = -0.9; // behind and above the axle
  for (const sd of [1, -1]) h.rbox(0.09, 0.3, 0.18, 0.04, sd * 0.1, Math.cos(th) * 0.5, Math.sin(th) * 0.5, cal, th + Math.PI / 2, 0, 0, 4);
  h.rbox(0.3, 0.3, 0.1, 0.04, 0, Math.cos(th) * 0.65, Math.sin(th) * 0.65, cal, th + Math.PI / 2, 0, 0, 4);
  return h.build();
}

// seated occupant (bust) — vertex colour channels: r skin, g shirt, b hair
export function occupantGeometry() {
  const o = new Soup(), SK = { c: [1, 0, 0], pm: 0, lamp: 0, sh: 0 }, SH = { c: [0, 1, 0], pm: 0, lamp: 0, sh: 0 }, HR = { c: [0, 0, 1], pm: 0, lamp: 0, sh: 0 };
  o.ball(0.19, 0.27, 0.13, 0, 0.27, -0.03, SH, 8, 6); o.ball(0.21, 0.09, 0.13, 0, 0.44, -0.05, SH, 8, 5);
  o.cyl(0.045, 0.05, 0.1, 0, 0.56, -0.04, SK, 'y', 6); o.ball(0.098, 0.118, 0.108, 0, 0.7, -0.03, SK, 9, 7);
  { const g = new THREE.SphereGeometry(1, 9, 5, 0, Math.PI * 2, 0, Math.PI * 0.55); o.add(g, HR, o.xf(0, 0.715, -0.04, -0.25, 0, 0, 0.104, 0.118, 0.115)); }
  for (const sd of [1, -1]) { o.rod(sd * 0.2, 0.44, -0.04, sd * 0.24, 0.24, 0.12, 0.05, SH, 5); o.rod(sd * 0.24, 0.24, 0.12, sd * 0.14, 0.3, 0.4, 0.04, SK, 5); }
  o.box(0.3, 0.12, 0.42, 0, 0.02, 0.18, SH);
  const g = o.build(); g.deleteAttribute('aM'); g.deleteAttribute('uv'); return g;
}

// ------------------------------------------------------------------ textures (browser only)
function rr(x, X, Y, W, H, R) { x.beginPath(); x.moveTo(X + R, Y); x.arcTo(X + W, Y, X + W, Y + H, R); x.arcTo(X + W, Y + H, X, Y + H, R); x.arcTo(X, Y + H, X, Y, R); x.arcTo(X, Y, X + W, Y, R); x.closePath(); }
// the decal atlas: plates, emblems, model scripts, grille meshes, instruments, LED cells, tyre lettering, livery words
export function paintVehicleAtlas() {
  const c = document.createElement('canvas'); c.width = c.height = AT; const x = c.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, AT, AT);
  const font = (w, px, fam = 'Arial, Helvetica, sans-serif') => `${w} ${px}px ${fam}`, txt = (s, X, Y, px, col, w = 'bold', fam, align = 'center') => { x.font = font(w, px, fam); x.fillStyle = col; x.textAlign = align; x.textBaseline = 'middle'; x.fillText(s, X, Y); };
  // plates
  for (let i = 0; i < 8; i++) { const X = i * 128, Y = 16; x.fillStyle = '#5a5e64'; x.fillRect(X, Y, 128, 64); x.fillStyle = '#ece8dc'; rr(x, X + 2, Y + 2, 124, 60, 7); x.fill(); x.strokeStyle = '#22345c'; x.lineWidth = 2; rr(x, X + 5, Y + 5, 118, 54, 5); x.stroke();
    x.fillStyle = '#c8402a'; x.fillRect(X + 8, Y + 8, 112, 2); txt('PORT VALENCIA', X + 64, Y + 16, 9, '#22345c'); txt(PLATE_TXT[i], X + 64, Y + 38, 26, '#14161c', 'bold', '"Arial Narrow", Arial, sans-serif'); txt('SUNSHINE COAST', X + 64, Y + 55, 7, '#8a3020'); }
  // plate styles 1 (classic: black on yellow) and 2 (vanity: white on black), rows the shader selects per car
  for (let i = 0; i < 8; i++) for (const [Y, bg, fg, rim] of [[784, '#e2b628', '#111214', '#111214'], [848, '#0c0d10', '#f2f2f2', '#b8bcc2']]) { const X = i * 128; x.fillStyle = '#5a5e64'; x.fillRect(X, Y, 128, 64); x.fillStyle = bg; rr(x, X + 2, Y + 2, 124, 60, 7); x.fill(); x.strokeStyle = rim; x.lineWidth = 2.5; rr(x, X + 5, Y + 5, 118, 54, 5); x.stroke(); txt('PORT VALENCIA', X + 64, Y + 15, 8, fg); txt(PLATE_TXT[i], X + 64, Y + 38, 27, fg, 'bold', '"Arial Narrow", Arial, sans-serif'); }
  // emblems: dark enamel disc, chrome ring and a fictional mark
  for (let i = 0; i < 16; i++) {
    const X = i * 64 + 32, Y = 112; x.fillStyle = '#c8ccd2'; x.fillRect(X - 32, Y - 32, 64, 64); x.fillStyle = ['#101826', '#1a1416', '#0c1a14', '#141018', '#1a0c0c', '#0c1420', '#181208', '#101418', '#181010', '#0e1418', '#12141a', '#101820', '#0c1a1a', '#181408', '#14141c', '#16181c'][i];
    x.beginPath(); x.arc(X, Y, 27, 0, Math.PI * 2); x.fill(); x.strokeStyle = '#f4f6f8'; x.lineWidth = 3; x.beginPath(); x.arc(X, Y, 28, 0, Math.PI * 2); x.stroke(); x.lineWidth = 1; x.beginPath(); x.arc(X, Y, 23, 0, Math.PI * 2); x.stroke();
    x.fillStyle = '#f4f6f8'; x.strokeStyle = '#f4f6f8'; x.lineWidth = 3;
    const mark = ['V', 'C', 'O', 'R', 'T', 'V', 'M', 'W', 'B', 'P', 'B', 'A', 'M', 'W', 'X', 'PV'][i];
    if (i === 3) { x.beginPath(); x.moveTo(X - 14, Y + 8); x.lineTo(X - 14, Y - 6); x.lineTo(X - 7, Y + 1); x.lineTo(X, Y - 12); x.lineTo(X + 7, Y + 1); x.lineTo(X + 14, Y - 6); x.lineTo(X + 14, Y + 8); x.closePath(); x.fill(); }
    else if (i === 4) { x.beginPath(); x.moveTo(X + 4, Y - 16); x.lineTo(X - 9, Y + 2); x.lineTo(X - 1, Y + 2); x.lineTo(X - 5, Y + 16); x.lineTo(X + 9, Y - 3); x.lineTo(X + 1, Y - 3); x.closePath(); x.fill(); }
    else if (i === 5) { x.beginPath(); x.moveTo(X - 16, Y - 4); x.quadraticCurveTo(X - 4, Y - 2, X, Y + 12); x.quadraticCurveTo(X + 4, Y - 2, X + 16, Y - 4); x.quadraticCurveTo(X + 2, Y - 12, X, Y + 2); x.quadraticCurveTo(X - 2, Y - 12, X - 16, Y - 4); x.fill(); }
    else if (i === 6) { x.beginPath(); x.moveTo(X - 17, Y + 10); x.lineTo(X - 6, Y - 10); x.lineTo(X, Y - 1); x.lineTo(X + 6, Y - 12); x.lineTo(X + 17, Y + 10); x.closePath(); x.fill(); }
    else if (i === 7) { x.beginPath(); for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, r = k % 2 ? 7 : 17; x.lineTo(X + Math.cos(a) * r, Y + Math.sin(a) * r); } x.closePath(); x.fill(); }
    else if (i === 10) { x.fillRect(X - 13, Y - 4, 26, 18); for (let k = 0; k < 3; k++) x.fillRect(X - 13 + k * 10, Y - 12, 6, 8); }
    else if (i === 11) { x.beginPath(); x.arc(X, Y, 15, 0, Math.PI * 2); x.stroke(); x.beginPath(); x.ellipse(X, Y, 6, 15, 0, 0, Math.PI * 2); x.stroke(); x.beginPath(); x.moveTo(X - 15, Y); x.lineTo(X + 15, Y); x.stroke(); }
    else if (i === 13) { x.beginPath(); for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; x.lineTo(X + Math.cos(a) * 16, Y + Math.sin(a) * 16); } x.closePath(); x.stroke(); x.fillRect(X - 9, Y - 2, 18, 4); x.fillRect(X - 9, Y - 9, 18, 3); x.fillRect(X - 9, Y + 6, 18, 3); }
    else if (i === 15) { x.beginPath(); x.moveTo(X, Y - 16); for (let k = 1; k < 5; k++) { const a = -Math.PI / 2 + k * Math.PI * 2 / 5; x.lineTo(X + Math.cos(a) * 16, Y + Math.sin(a) * 16); } x.closePath(); x.stroke(); }
    else txt(mark, X, Y + 1, mark.length > 1 ? 20 : 30, '#f4f6f8', 'bold', 'Georgia, "Times New Roman", serif');
  }
  // model scripts (dark letters on white: the quad takes the paint colour)
  const names = Object.keys(MAKES); for (let i = 0; i < names.length; i++) { const X = (i % 4) * 256, Y = 144 + Math.floor(i / 4) * 32; x.save(); x.translate(X + 128, Y + 16); x.transform(1, 0, -0.18, 1, 0, 0); txt(MAKES[names[i]][2], 0, 1, 24, '#1a1b1e', 'bold italic', 'Arial, Helvetica, sans-serif'); x.restore(); }
  // grilles: 0 honeycomb, 1 slats, 2 vertical bars, 3 mesh
  { let X = 0, Y = 304; x.fillStyle = '#060607'; x.fillRect(X, Y, 256, 128); x.strokeStyle = '#d8dce0'; x.lineWidth = 2.2; const r = 7; for (let row = 0; row < 12; row++) for (let col = 0; col < 22; col++) { const cx = X + col * r * 1.75 + (row % 2) * r * 0.875, cy = Y + row * r * 1.5 + 4; x.beginPath(); for (let k = 0; k < 6; k++) { const a = Math.PI / 6 + k * Math.PI / 3; x.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); } x.closePath(); x.stroke(); }
    X = 256; x.fillStyle = '#050506'; x.fillRect(X, Y, 256, 128); for (let k = 0; k < 10; k++) { const g = x.createLinearGradient(0, Y + k * 12.8, 0, Y + k * 12.8 + 8); g.addColorStop(0, '#f0f2f4'); g.addColorStop(0.5, '#8a8e94'); g.addColorStop(1, '#2a2c30'); x.fillStyle = g; x.fillRect(X, Y + k * 12.8 + 2, 256, 7); }
    X = 512; x.fillStyle = '#050506'; x.fillRect(X, Y, 256, 128); for (let k = 0; k < 24; k++) { const g = x.createLinearGradient(X + k * 10.67, 0, X + k * 10.67 + 6, 0); g.addColorStop(0, '#5a5e64'); g.addColorStop(0.4, '#ffffff'); g.addColorStop(1, '#3a3c40'); x.fillStyle = g; x.fillRect(X + k * 10.67 + 2, Y, 6, 128); }
    X = 768; x.fillStyle = '#060607'; x.fillRect(X, Y, 256, 128); x.strokeStyle = '#b8bcc2'; x.lineWidth = 2; x.save(); x.beginPath(); x.rect(X, Y, 256, 128); x.clip(); for (let k = -16; k < 30; k++) { x.beginPath(); x.moveTo(X + k * 12, Y); x.lineTo(X + k * 12 + 128, Y + 128); x.stroke(); x.beginPath(); x.moveTo(X + k * 12 + 128, Y); x.lineTo(X + k * 12, Y + 128); x.stroke(); } x.restore(); }
  // instruments: 0 analogue cluster, 1 digital, 2 centre screen, 3 small display
  { let X = 0, Y = 432; x.fillStyle = '#030405'; x.fillRect(X, Y, 256, 96);
    for (const [cx, lab, mx] of [[64, 'km/h', 260], [192, 'x1000', 8]]) { x.strokeStyle = '#3a3e44'; x.lineWidth = 2; x.beginPath(); x.arc(X + cx, Y + 50, 40, 0, Math.PI * 2); x.stroke(); for (let k = 0; k <= 26; k++) { const a = Math.PI * 0.75 + k / 26 * Math.PI * 1.5, r0 = k % 2 ? 34 : 30; x.strokeStyle = k > 21 && mx === 8 ? '#ff3020' : '#e8eef4'; x.lineWidth = k % 2 ? 1 : 2; x.beginPath(); x.moveTo(X + cx + Math.cos(a) * r0, Y + 50 + Math.sin(a) * r0); x.lineTo(X + cx + Math.cos(a) * 38, Y + 50 + Math.sin(a) * 38); x.stroke(); }
      for (let k = 0; k <= 6; k++) { const a = Math.PI * 0.75 + k / 6 * Math.PI * 1.5; txt(String(Math.round(mx * k / 6)), X + cx + Math.cos(a) * 22, Y + 50 + Math.sin(a) * 22, 7, '#c8d0d8', 'bold'); }
      x.strokeStyle = '#ff4a20'; x.lineWidth = 2.5; x.beginPath(); x.moveTo(X + cx, Y + 50); x.lineTo(X + cx + Math.cos(Math.PI * 0.95) * 33, Y + 50 + Math.sin(Math.PI * 0.95) * 33); x.stroke(); txt(lab, X + cx, Y + 74, 7, '#8a96a2'); }
    txt('D', X + 128, Y + 30, 14, '#58c8ff'); txt('21°', X + 128, Y + 52, 9, '#c8d0d8'); x.fillStyle = '#58c8ff'; x.fillRect(X + 116, Y + 66, 24, 3);
    X = 256; x.fillStyle = '#020306'; x.fillRect(X, Y, 256, 96); txt('0', X + 128, Y + 42, 44, '#e8f4ff', 'bold'); txt('km/h', X + 128, Y + 70, 9, '#7a8a9a'); for (let k = 0; k < 20; k++) { x.fillStyle = k < 13 ? '#2ab8ff' : k < 17 ? '#ffb020' : '#ff3020'; x.fillRect(X + 18 + k * 11, Y + 84, 8, 5); } txt('SPORT', X + 34, Y + 14, 9, '#ff6a20'); txt('12:40', X + 222, Y + 14, 9, '#c8d0d8');
    X = 512; const g = x.createLinearGradient(X, Y, X, Y + 96); g.addColorStop(0, '#0c1a2c'); g.addColorStop(1, '#06101c'); x.fillStyle = g; x.fillRect(X, Y, 256, 96); x.strokeStyle = '#2a5a8a'; x.lineWidth = 6; x.beginPath(); x.moveTo(X + 10, Y + 80); x.lineTo(X + 90, Y + 50); x.lineTo(X + 150, Y + 62); x.lineTo(X + 246, Y + 20); x.stroke(); x.strokeStyle = '#ffb020'; x.lineWidth = 3; x.beginPath(); x.moveTo(X + 90, Y + 50); x.lineTo(X + 120, Y + 10); x.stroke(); x.fillStyle = '#e8f4ff'; x.beginPath(); x.moveTo(X + 128, Y + 60); x.lineTo(X + 120, Y + 74); x.lineTo(X + 136, Y + 74); x.fill(); txt('KX 104.3', X + 50, Y + 12, 9, '#c8d8e8');
    X = 768; x.fillStyle = '#050608'; x.fillRect(X, Y, 256, 96); txt('$ 12.40', X + 128, Y + 40, 30, '#ff5030', 'bold', '"Courier New", monospace'); txt('FOR HIRE', X + 128, Y + 76, 12, '#40ff60'); }
  // LED cells: 0 dots, 1 light lines, 2 reflector rings, 3 strip
  { let X = 0, Y = 528; x.fillStyle = '#6a6a6a'; x.fillRect(X, Y, 256, 64); for (let r = 0; r < 5; r++) for (let k = 0; k < 20; k++) { const gx = X + 7 + k * 12.5, gy = Y + 7 + r * 12.5, gr = x.createRadialGradient(gx, gy, 0, gx, gy, 6); gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.5, '#e0e0e0'); gr.addColorStop(1, '#6a6a6a'); x.fillStyle = gr; x.fillRect(gx - 6, gy - 6, 12, 12); }
    X = 256; x.fillStyle = '#5a5a5a'; x.fillRect(X, Y, 256, 64); for (let k = 0; k < 6; k++) { const gy = Y + 5 + k * 10.5, g = x.createLinearGradient(0, gy, 0, gy + 6); g.addColorStop(0, '#9a9a9a'); g.addColorStop(0.5, '#ffffff'); g.addColorStop(1, '#9a9a9a'); x.fillStyle = g; x.fillRect(X, gy, 256, 6); }
    X = 512; const cx = X + 128, cy = Y + 32; x.fillStyle = '#8a8a8a'; x.fillRect(X, Y, 256, 64); x.save(); x.translate(cx, cy); x.scale(4, 1); for (let r = 32; r > 0; r -= 3) { x.fillStyle = (r / 3) % 2 < 1 ? '#ffffff' : '#a8acb0'; x.beginPath(); x.arc(0, 0, r, 0, Math.PI * 2); x.fill(); } x.restore();
    X = 768; const g = x.createLinearGradient(0, Y, 0, Y + 64); g.addColorStop(0, '#9a9a9a'); g.addColorStop(0.5, '#ffffff'); g.addColorStop(1, '#9a9a9a'); x.fillStyle = g; x.fillRect(X, Y, 256, 64); }
  // tyre sidewall lettering (two repeats around)
  { const Y = 592; x.fillStyle = '#4a4a4a'; x.fillRect(0, Y, 1024, 64); x.save(); x.beginPath(); x.rect(0, Y, 1024, 64); x.clip();
    txt('PORTLINE', 150, Y + 34, 30, '#ffffff', 'bold', 'Arial Black, Arial, sans-serif'); txt('STRADA  GT', 420, Y + 36, 18, '#e8e8e8', 'bold'); txt('245/40 ZR18  97Y', 700, Y + 36, 16, '#d8d8d8', 'bold'); txt('TUBELESS  RADIAL', 920, Y + 38, 11, '#c8c8c8', 'bold');
    x.fillStyle = '#9a9a9a'; for (let k = 0; k < 64; k++) x.fillRect(k * 16, Y + 2, 8, 2); x.restore(); }
  // livery words
  const words = [['TAXI', '#1a1b1e', '#f0e0a0'], ['POLICE', '#1a3a8a', '#e8e8ea'], ['AMBULANCE', '#d8421c', '#ffffff'], ['PVPD 911', '#1a1b1e', '#e8e8ea'], ['12  DOWNTOWN', '#ffb020', '#050506'], ['ATLAS FREIGHT', '#26467a', '#f0f0f0'], ['PORT VALENCIA TRANSIT', '#ffffff', '#1c3a6a'], ['RESCUE', '#d8421c', '#ffffff']];
  words.forEach(([w, fg, bg], i) => { const X = (i % 4) * 256, Y = 656 + Math.floor(i / 4) * 64; x.fillStyle = bg; x.fillRect(X, Y, 256, 64); txt(w, X + 128, Y + 33, w.length > 12 ? 20 : w.length > 8 ? 30 : 40, fg, 'bold', 'Arial Black, Arial, sans-serif'); });
  return c;
}
// tyre tread: height field -> normal map (repeats around the tyre; rows 0..5 are flat for everything that is not tread)
export function paintTreadNormal() {
  const W = 128, H = 64, c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'), img = x.createImageData(W, H), h = new Float32Array(W * H);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { if (j < 6) continue; const v = (j - 6) / (H - 6), u = i / W; let d = 1; for (const gv of [0.2, 0.5, 0.8]) if (Math.abs(v - gv) < 0.035) d = 0; const blk = (Math.abs(((u * 4 + (v > 0.5 ? 0.5 : 0) + v * 0.6) % 1) - 0.5) < 0.04) && v > 0.08 && v < 0.92; if (blk) d = 0.2; h[j * W + i] = d; }
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const hx = h[j * W + ((i + 1) % W)] - h[j * W + ((i + W - 1) % W)], hy = h[Math.min(H - 1, j + 1) * W + i] - h[Math.max(0, j - 1) * W + i], nx = -hx * 1.5, ny = -hy * 1.5, l = Math.hypot(nx, ny, 1), o = (j * W + i) * 4; img.data[o] = (nx / l * 0.5 + 0.5) * 255; img.data[o + 1] = (ny / l * 0.5 + 0.5) * 255; img.data[o + 2] = (1 / l * 0.5 + 0.5) * 255; img.data[o + 3] = 255; }
  x.putImageData(img, 0, 0); return c;
}

// ------------------------------------------------------------------ customisation
// mods are plain JSON: { spoiler, bumperF, bumperR, skirts, bonnet, cage, rim, rimColor, tyre, tyreLetters, finish, color, color2,
// livery, tint, neon, headlight, plate } — every enumerated value is one of the strings listed in MOD_SLOTS[type][slot]; colours are numbers.
export const FINISHES = ['gloss', 'metallic', 'pearl', 'matte', 'chrome', 'satin'];
export const LIVERIES = ['none', 'stripes', 'race', 'flames', 'shards'];
const CAR_SLOTS = { spoiler: ['stock', 'none', 'lip', 'duck', 'wing', 'swan'], bumperF: ['stock', 'sport', 'rugged'], bumperR: ['stock', 'sport', 'rugged'], skirts: ['stock', 'sport', 'wide'], bonnet: ['stock', 'vented', 'scooped', 'carbon'], cage: ['none', 'cage'] };
const PAINT_SLOTS = { finish: FINISHES, color: 'colour', color2: 'colour', livery: LIVERIES };
const OTHER_SLOTS = { tint: ['none', 'light', 'dark', 'limo'], neon: 'colour or null', headlight: ['white', 'xenon', 'yellow'], plate: ['valencia', 'classic', 'vanity'] };
const WHEEL_SLOTS = { rim: ['stock', ...Object.keys(RIMS)], rimColor: 'colour', tyre: ['stock', 'low', 'offroad'], tyreLetters: ['on', 'off'] };
export const MOD_SLOTS = {};
for (const k in VT) { const s = VT[k]; MOD_SLOTS[k] = s.kind === 'car' ? { ...CAR_SLOTS, ...WHEEL_SLOTS, ...PAINT_SLOTS, ...OTHER_SLOTS } : s.kind === 'bike' ? { rimColor: 'colour', tyreLetters: ['on', 'off'], ...PAINT_SLOTS, neon: OTHER_SLOTS.neon, headlight: OTHER_SLOTS.headlight, plate: OTHER_SLOTS.plate } : { ...WHEEL_SLOTS, ...PAINT_SLOTS, ...OTHER_SLOTS }; }
// a modest random set for parked and traffic cars (null for fleet vehicles or most of the time)
export function randomMods(type, rnd = Math.random) {
  const s = VT[type]; if (!s || s.police || s.taxi || s.armored || s.bus || s.lightbar || s.kind === 'bike' || rnd() > 0.35) return null;
  const pk = (a) => a[Math.floor(rnd() * a.length)], m = {}, sporty = ['brigand', 'tempest', 'vireo', 'okami', 'calder'].includes(type);
  if (rnd() < 0.6) { m.rim = pk(s.kind === 'car' ? ['five', 'multi', 'mesh', 'turbine', 'split', 'race', 'deep', 'aero'] : ['steel', 'truck', 'beadlock', 'five']); if (rnd() < 0.4) m.rimColor = pk([0x16171a, 0x3a3c40, 0xc8a040, 0xe8e8ea]); }
  if (s.kind === 'car' && rnd() < 0.45) m.tint = pk(['light', 'dark']);
  if (sporty && s.kind === 'car' && rnd() < 0.3) m.spoiler = pk(['lip', 'duck', 'wing']);
  if (s.kind === 'car' && rnd() < 0.15) m.skirts = 'sport';
  if (rnd() < 0.12) m.finish = pk(['matte', 'satin', 'pearl']);
  if (sporty && rnd() < 0.08) { m.livery = pk(['stripes', 'race']); m.color2 = pk([0xf0f0f0, 0x101114, 0xd8a018]); }
  if (rnd() < 0.05) m.neon = pk([0x20e0ff, 0xff2080, 0x60ff40]);
  if (rnd() < 0.12) m.headlight = 'xenon';
  if (s.kind === 'car' && rnd() < 0.1) m.tyre = 'low';
  return Object.keys(m).length ? m : null;
}
// geometry of one fitted part, built from the type's frame (the closure carGeo returns). key = 'slot:variant'.
// Parts: 2 boot-mounted (moves with the boot), 11 bonnet dressing, 12 skirts, 13/14 bumpers, 16 roof spoiler, 19 cage.
export function modPartGeometry(id, info, key) {
  const f = info && info.frame; if (!f || f.kind === 'box') return null;
  const b = new Soup(16384), [slot, v] = key.split(':'), { s, st, hl, W2, yb, sec, gsec } = f, CARB = M(0x121316, 0.75), DK = M(0x0b0c0e, 0.4);
  if (slot === 'spoiler') {
    const zt = -hl + Math.min(0.25, st.rcR * 0.9), p = sec(zt), y0 = p.H, w = p.cx * 2;
    b.part = 2;
    if (v === 'lip') b.rbox(w - 0.06, 0.028, 0.1, 0.012, 0, y0 + 0.012, zt - 0.02, PAINT, 0.32, 0, 0, 4);
    else if (v === 'duck') { b.rbox(w + 0.02, 0.07, 0.26, 0.02, 0, y0 + 0.025, zt + 0.03, PAINT, 0.36, 0, 0, 4); }
    else if (v === 'wing' || v === 'swan') {
      const yy = y0 + (v === 'swan' ? 0.3 : 0.24), zz = zt + 0.04, ww = Math.min(s.W - 0.16, w + 0.3);
      b.rbox(ww, 0.03, 0.3, 0.012, 0, yy, zz, CARB, 0.12, 0, 0, 4); b.rbox(ww - 0.04, 0.02, 0.12, 0.008, 0, yy + 0.05, zz - 0.13, CARB, 0.3, 0, 0, 4);
      for (const sd of [1, -1]) { b.rbox(0.02, 0.16, 0.42, 0.008, sd * ww / 2, yy + 0.02, zz - 0.02, PAINT, 0, 0, 0, 4);
        if (v === 'wing') b.rbox(0.03, yy - y0, 0.12, 0.01, sd * 0.42, (yy + y0) / 2, zz + 0.02, DK, 0.15, 0, 0, 4);
        else { b.rod(sd * 0.36, y0, zz + 0.12, sd * 0.36, yy + 0.08, zz + 0.04, 0.016, DK, 8); b.rod(sd * 0.36, yy + 0.08, zz + 0.04, sd * 0.36, yy + 0.01, zz - 0.04, 0.014, DK, 8); } }
    }
  } else if (slot === 'bumperF' || slot === 'bumperR') {
    const front = slot === 'bumperF', end = front ? 1 : -1, sport = v === 'sport', low = sport ? CARB : CLAD;
    const prof = sport ? (front ? PROF.sport : PROF.rear) : PROF.truck, nP = prof.length - 1;
    const mats = prof.slice(0, -1).map((p, j) => (sport ? (j < 2 ? low : PAINT) : j < 1 ? DK : CLAD));
    const y0 = front ? f.bumpBot - (sport ? 0.02 : 0.0) : f.ry0 - 0.012, y1 = front ? f.bumpTop + (sport ? 0.0 : 0.02) : f.bumpTopR;
    const xf2 = front ? f.xf : f.xr, zFlank = front ? Math.max(xf2 + f.ra + 0.04, hl - st.rcF - 0.32) : Math.min(xf2 - f.ra - 0.04, -hl + st.rcR + 0.3);
    const bp = bumper(b, sec, { end, zTip: end * hl, zFlank, rc: front ? st.rcF : st.rcR, y0, y1, prof, mats, bulge: sport ? 0.045 : 0.03, nS: 6, nR: 10, nF: 10, hard: [2, nP - 1], part: front ? 13 : 14 });
    const gr = MR(0x4a4e56, 0.7, ATLAS.grille(sport ? 0 : 3));
    if (front) {
      bumperPatch(b, bp, -bp.xe * 0.55, bp.xe * 0.55, 0.16, 0.66, gr, ATLAS.grille(sport ? 0 : 3), 1, 0.004, 6, 3);
      if (sport) { for (const sd of [1, -1]) bumperPatch(b, bp, sd * bp.xe * 0.97, sd * bp.xe * 0.68, 0.2, 0.7, gr, ATLAS.grille(0), 1, 0.004, 3, 3); b.part = 13; b.rbox(bp.xe * 2 + 0.14, 0.022, 0.2, 0.01, 0, y0 + 0.006, hl + 0.03, CARB, 0, 0, 0, 4); }
      else { b.part = 13; b.box(bp.xe * 1.4, 0.03, 0.4, 0, y0 + 0.02, hl - 0.1, STEEL, 0.1); for (const sd of [1, -1]) b.rbox(0.05, 0.05, 0.08, 0.015, sd * bp.xe * 0.55, y0 + 0.06, hl + 0.06, M(0xc81818, 0.6), 0, 0, 0, 4); }
      const [P] = bp.at(0, 0.48); b.part = 13; b.decal([P[0], P[1], P[2] + 0.006], [1, 0, 0], [0, 1, 0], 0.4, 0.11, M(0xe8e8e2, 0.4), ATLAS.plate);
    } else {
      if (sport) { b.part = 14; for (let k = -3; k <= 3; k++) b.box(0.016, 0.12, 0.22, k * 0.17, y0 + 0.05, -hl - 0.02, CARB); bumperPatch(b, bp, -bp.xe * 0.7, bp.xe * 0.7, 0.05, 0.35, MR(0x2a2c30, 0.6, ATLAS.grille(1)), ATLAS.grille(1), -1, 0.004, 5, 2); }
      else { b.part = 14; b.box(bp.xe * 1.2, 0.05, 0.22, 0, y0 + 0.12, -hl - 0.09, STEEL); b.rbox(0.1, 0.1, 0.12, 0.02, 0, y0 + 0.08, -hl - 0.04, DK, 0, 0, 0, 4); }
    }
  } else if (slot === 'skirts') {
    const z0 = f.xr + f.ra + 0.04, z1 = f.xf - f.ra - 0.04, zm = (z0 + z1) / 2, len = z1 - z0, wide = v === 'wide';
    b.part = 12;
    for (const sd of [1, -1]) { const p = surfSide(sec(zm), yb + 0.05, zm, sd), x = p[0] + sd * (wide ? 0.035 : 0.02);
      b.rbox(wide ? 0.08 : 0.05, wide ? 0.14 : 0.09, len, 0.02, x, yb + (wide ? 0.06 : 0.04), zm, PAINT, 0, 0, 0, 4); b.rbox(wide ? 0.11 : 0.07, 0.015, len - 0.04, 0.006, x + sd * 0.01, yb - 0.01, zm, CARB, 0, 0, 0, 4);
      if (wide) for (let k = 0; k < 3; k++) b.box(0.006, 0.05, 0.12, x + sd * 0.042, yb + 0.07, z1 - 0.25 - k * 0.16, MR(0x2a2c30, 0.5, ATLAS.grille(0))); }
  } else if (slot === 'bonnet') {
    const zA = f.hoodZ0 + 0.12, zB = f.hoodZ1 - 0.08, zm = (zA + zB) / 2;
    b.part = 11;
    if (v === 'vented') for (const sd of [1, -1]) { const x = sd * 0.34, z = zA + (zB - zA) * 0.55, p = sec(z), y = p.ty(0.34) + 0.006; b.rbox(0.22, 0.03, 0.34, 0.012, x, y + 0.006, z, PAINT, -0.04, 0, 0, 4); b.decal([x, y + 0.023, z], [-1, 0, 0], [0, 0.12, 1], 0.17, 0.28, MR(0x3a3c40, 0.5, ATLAS.grille(1)), ATLAS.grille(1)); }
    else if (v === 'scooped') { const p = sec(zm), y = p.H; b.rbox(0.5, 0.11, Math.min(0.7, zB - zA), 0.05, 0, y + 0.02, zm, PAINT, -0.05, 0, 0, 4); b.decal([0, y + 0.06, zm + Math.min(0.35, (zB - zA) / 2) + 0.004], [1, 0, 0], [0, 1, 0], 0.4, 0.07, MR(0x1a1b1e, 0.4, ATLAS.grille(0)), ATLAS.grille(0)); }
  } else if (slot === 'cage') {
    const z0 = f.seatZ - 0.42, z1 = f.cowl - 0.2, yT = f.roofIn - 0.05, yL = f.floorY + 0.05, CG = M(0xb8bcc2, 0.75), r = 0.018, g0 = f.gwAt(z0) - 0.06, g1 = f.gwAt(z1) - 0.08;
    b.part = 19;
    for (const sd of [1, -1]) { b.rod(sd * g0, yL, z0, sd * (g0 - 0.06), yT, z0, r, CG, 8); b.rod(sd * (g0 - 0.06), yT, z0, sd * (g1 - 0.1), yT - 0.05, z1 - 0.2, r, CG, 8); b.rod(sd * (g1 - 0.1), yT - 0.05, z1 - 0.2, sd * g1, f.belt - 0.05, z1, r, CG, 8); b.rod(sd * g0, f.belt - 0.12, z0, sd * g1, f.belt - 0.2, z1, r, CG, 8); b.rod(sd * (g0 - 0.06), yT, z0, sd * 0.1, f.belt, z0 - 0.7, r, CG, 8); }
    b.rod(-(g0 - 0.06), yT, z0, g0 - 0.06, yT, z0, r, CG, 8); b.rod(-g0, yL + 0.2, z0, g0 - 0.06, yT, z0, r, CG, 8);
  }
  return b.n ? b.build() : null;
}
// neon underglow strips (unit material colour), under the sills and the bumpers
export function neonGeometry(id) {
  const s = VT[id], g = new Soup(512), W = s.kind === 'bike' ? 0.06 : s.W / 2 - 0.16, L = s.kind === 'bike' ? 0.5 : s.L / 2 - 0.5, y = s.gc + 0.01, m = M(0xffffff, 0);
  for (const sd of [1, -1]) g.box(0.03, 0.015, L * 2, sd * W, y, 0, m);
  if (s.kind !== 'bike') for (const sd of [1, -1]) g.box(W * 1.6, 0.015, 0.03, 0, y, sd * (L + 0.2), m);
  const geo = g.build(); geo.deleteAttribute('aM'); geo.deleteAttribute('uv'); geo.deleteAttribute('color'); return geo;
}
// livery masks (white takes the secondary colour), one 512x256 cell each, drawn as a side view: rear at the left, sill at the bottom
export function paintLiveryAtlas() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const x = c.getContext('2d');
  x.fillStyle = '#000'; x.fillRect(0, 0, 1024, 512); x.fillStyle = '#fff';
  // 1 stripes: twin bands along the flank
  x.fillRect(0, 150, 512, 14); x.fillRect(0, 172, 512, 7);
  // 2 race: roundel with a number and a sill band
  { const X = 512; x.fillRect(X, 214, 512, 24); x.beginPath(); x.arc(X + 270, 130, 56, 0, Math.PI * 2); x.fill(); x.fillStyle = '#000'; x.font = 'bold 66px Arial Black, Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('88', X + 270, 134); x.fillStyle = '#fff'; x.fillRect(X + 360, 196, 140, 10); }
  // 3 flames licking back from the front wheel
  { const Y = 256; x.beginPath(); x.moveTo(512, Y + 120); for (let k = 0; k < 7; k++) { const tip = 150 + k * 28 + (k % 2) * 20, yy = Y + 92 + k * 10; x.quadraticCurveTo(470 - k * 10, yy - 26, 512 - tip, yy - 8 + (k % 3) * 6); x.quadraticCurveTo(440 - k * 8, yy + 4, 470 - k * 4, yy + 12); } x.lineTo(512, Y + 196); x.closePath(); x.fill(); }
  // 4 shards
  { const X = 512, Y = 256; for (let k = 0; k < 9; k++) { const x0 = X + 40 + k * 52; x.beginPath(); x.moveTo(x0, Y + 200); x.lineTo(x0 + 30 + (k % 3) * 12, Y + 70 + (k % 4) * 18); x.lineTo(x0 + 58, Y + 200 - (k % 2) * 30); x.closePath(); x.fill(); } }
  return c;
}
