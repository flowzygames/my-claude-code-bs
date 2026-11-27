// Vehicle catalogue + procedural body geometry. Local space: +z forward, +x left, y up, origin on the ground at the centre.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// accel m/s^2, top m/s, brake m/s^2, grip (lateral damping 1/s), gripG (max lateral accel), steer rad
export const VT = {
  brigand: { name: 'Vortex Brigand', cls: 'Muscle', kind: 'car', L: 4.95, W: 1.94, H: 1.30, gc: 0.21, wr: 0.36, wb: 2.9, belt: 0.86, nose: 0.74, tail: 0.84, cowl: 0.62, deck: -1.25, wind: 0.62, rear: 0.9, accel: 10.5, top: 60, brake: 15, grip: 7.2, gripG: 15, steer: 0.6, mass: 1.65, rwd: true, slip: 4.2, health: 1100, price: 42000, scoop: true, tier: 3, colors: [0x1a1a1e, 0x8a1c1c, 0x1c3a6a, 0xd8a028, 0x3a3a3e] },
  calder: { name: 'Calder', cls: 'Sedan', kind: 'car', L: 4.7, W: 1.84, H: 1.44, gc: 0.2, wr: 0.33, wb: 2.75, belt: 0.9, nose: 0.74, tail: 0.92, cowl: 0.82, deck: -1.3, wind: 0.6, rear: 0.62, accel: 6.4, top: 45, brake: 13, grip: 8.5, gripG: 12.5, steer: 0.6, mass: 1.45, slip: 5, health: 900, price: 14000, tier: 1 },
  okami: { name: 'Okami', cls: 'Compact', kind: 'car', L: 4.0, W: 1.74, H: 1.46, gc: 0.2, wr: 0.31, wb: 2.5, belt: 0.9, nose: 0.76, tail: 0.92, cowl: 0.78, deck: -1.55, wind: 0.5, rear: 0.3, accel: 6.8, top: 43, brake: 13.5, grip: 9.2, gripG: 13.5, steer: 0.64, mass: 1.15, slip: 5, health: 800, price: 9500, tier: 1 },
  vesta: { name: 'Vesta Regent', cls: 'Luxury', kind: 'car', L: 5.05, W: 1.92, H: 1.44, gc: 0.2, wr: 0.36, wb: 3.05, belt: 0.92, nose: 0.78, tail: 0.94, cowl: 0.9, deck: -1.45, wind: 0.66, rear: 0.74, accel: 8.2, top: 56, brake: 14.5, grip: 8.6, gripG: 14.5, steer: 0.58, mass: 1.9, slip: 5, health: 1100, price: 68000, tier: 3, colors: [0x101014, 0xe8e8ec, 0x2a2e36, 0x1c2a4a, 0x5a5e66, 0x3a1a1a] },
  tempest: { name: 'Tempest GT', cls: 'Sports', kind: 'car', L: 4.45, W: 1.88, H: 1.24, gc: 0.16, wr: 0.35, wb: 2.6, belt: 0.82, nose: 0.62, tail: 0.86, cowl: 0.55, deck: -1.25, wind: 0.72, rear: 0.85, accel: 12, top: 69, brake: 17, grip: 9.6, gripG: 18.5, steer: 0.6, mass: 1.4, rwd: true, slip: 5, health: 900, price: 125000, spoiler: true, tier: 4, colors: [0xd82a2a, 0xf0c828, 0x1c5ad8, 0xf0f0f0, 0x101014, 0xe86a1c, 0x28a85a] },
  vireo: { name: 'Vireo S', cls: 'Super', kind: 'car', L: 4.55, W: 2.0, H: 1.12, gc: 0.13, wr: 0.36, wb: 2.7, belt: 0.74, nose: 0.5, tail: 0.84, cowl: 0.95, deck: -0.95, wind: 0.85, rear: 0.8, accel: 14.5, top: 83, brake: 20, grip: 10.5, gripG: 22, steer: 0.58, mass: 1.35, rwd: true, slip: 5.5, health: 850, price: 340000, spoiler: true, tier: 5, colors: [0xf0c828, 0xe82a2a, 0x1cc8d8, 0xf0f0f0, 0x8a2ad8, 0x28d86a, 0x101014] },
  mesa: { name: 'Mesa XL', cls: 'SUV', kind: 'car', L: 4.85, W: 1.98, H: 1.8, gc: 0.28, wr: 0.4, wb: 2.9, belt: 1.12, nose: 0.98, tail: 1.1, cowl: 0.95, deck: -2.1, wind: 0.5, rear: 0.25, accel: 7, top: 48, brake: 13, grip: 7.4, gripG: 12, steer: 0.56, mass: 2.2, slip: 4.6, health: 1300, price: 36000, tier: 2 },
  warden: { name: 'Warden', cls: 'Tactical SUV', kind: 'car', L: 5.0, W: 2.02, H: 1.86, gc: 0.3, wr: 0.42, wb: 3.0, belt: 1.16, nose: 1.02, tail: 1.14, cowl: 1.0, deck: -2.15, wind: 0.48, rear: 0.22, accel: 9.5, top: 58, brake: 15, grip: 8, gripG: 14, steer: 0.56, mass: 2.6, slip: 5, health: 1900, price: 0, tier: 9, colors: [0x0c0c10], lightbar: 'hidden' },
  bulldog: { name: 'Bulldog', cls: 'Pickup', kind: 'car', L: 5.4, W: 2.0, H: 1.84, gc: 0.32, wr: 0.42, wb: 3.4, belt: 1.12, nose: 1.02, tail: 1.1, cowl: 1.25, deck: -0.35, wind: 0.42, rear: 0.12, accel: 6.6, top: 44, brake: 12.5, grip: 7, gripG: 11.5, steer: 0.55, mass: 2.3, rwd: true, slip: 4.2, health: 1400, price: 27000, bed: true, tier: 2 },
  cabbie: { name: 'Cabbie', cls: 'Taxi', kind: 'car', L: 4.7, W: 1.84, H: 1.44, gc: 0.2, wr: 0.33, wb: 2.75, belt: 0.9, nose: 0.74, tail: 0.92, cowl: 0.82, deck: -1.3, wind: 0.6, rear: 0.62, accel: 7, top: 47, brake: 13.5, grip: 8.6, gripG: 13, steer: 0.6, mass: 1.5, slip: 5, health: 1000, price: 0, taxi: true, tier: 1, colors: [0xe8b818] },
  cruiser: { name: 'PVPD Cruiser', cls: 'Police', kind: 'car', L: 4.95, W: 1.9, H: 1.46, gc: 0.2, wr: 0.35, wb: 2.95, belt: 0.92, nose: 0.78, tail: 0.94, cowl: 0.88, deck: -1.4, wind: 0.62, rear: 0.68, accel: 10.5, top: 63, brake: 16, grip: 9, gripG: 16.5, steer: 0.6, mass: 1.8, rwd: true, slip: 5, health: 1300, price: 0, lightbar: 'bar', police: true, tier: 9, colors: [0xe8e8ec] },
  packrat: { name: 'Packrat', cls: 'Van', kind: 'box', L: 5.2, W: 2.0, H: 2.1, gc: 0.26, wr: 0.36, wb: 3.2, hood: 0.55, wsl: 0.7, accel: 5.4, top: 39, brake: 11.5, grip: 7, gripG: 10.5, steer: 0.54, mass: 2.4, slip: 4, health: 1300, price: 18000, tier: 1, colors: [0xe8e8e8, 0x2a4a7a, 0x8a8a8a, 0x5a2a1a, 0x1c1c1e, 0xd8d0b8] },
  medic: { name: 'Ambulance', cls: 'Emergency', kind: 'box', L: 5.6, W: 2.1, H: 2.5, gc: 0.28, wr: 0.38, wb: 3.4, hood: 0.6, wsl: 0.7, accel: 6.5, top: 46, brake: 12.5, grip: 7.2, gripG: 11.5, steer: 0.54, mass: 2.8, slip: 4, health: 1500, price: 0, lightbar: 'bar', stripe: 0xd82a2a, tier: 9, colors: [0xf0f0f0] },
  bastion: { name: 'Bastion', cls: 'Armored', kind: 'box', L: 6.2, W: 2.3, H: 2.7, gc: 0.36, wr: 0.48, wb: 3.7, hood: 0.9, wsl: 0.5, accel: 6.2, top: 44, brake: 12, grip: 7, gripG: 11, steer: 0.5, mass: 4.8, slip: 4, health: 2800, price: 0, lightbar: 'bar', police: true, armored: true, tier: 9, colors: [0x1a1e24] },
  atlas: { name: 'Atlas Hauler', cls: 'Truck', kind: 'box', L: 7.4, W: 2.4, H: 3.2, gc: 0.4, wr: 0.48, wb: 4.4, hood: 0.5, wsl: 0.45, cab: 2.1, accel: 3.9, top: 33, brake: 9.5, grip: 6.4, gripG: 9, steer: 0.5, mass: 5.2, slip: 3.6, health: 1800, price: 31000, tier: 2, colors: [0xe8e8e8, 0x2a4a7a, 0xc83a32, 0x3a7a4a, 0xd8a028] },
  metro: { name: 'Metro Bus', cls: 'Bus', kind: 'box', L: 11.2, W: 2.5, H: 3.1, gc: 0.34, wr: 0.48, wb: 6.0, hood: 0.12, wsl: 0.3, bus: true, accel: 3.1, top: 29, brake: 9, grip: 6.2, gripG: 8, steer: 0.5, mass: 9, slip: 3.4, health: 2200, price: 0, tier: 9, colors: [0x2a6a9a, 0xe8e8e8] },
  wasp: { name: 'Wasp 600', cls: 'Motorcycle', kind: 'bike', L: 2.1, W: 0.72, H: 1.15, gc: 0.2, wr: 0.31, wb: 1.42, accel: 13, top: 71, brake: 16, grip: 10, gripG: 17, steer: 0.5, mass: 0.28, rwd: true, slip: 6, health: 500, price: 16000, tier: 2, colors: [0xd82a2a, 0x1c5ad8, 0x101014, 0xf0c828, 0x28a85a, 0xf0f0f0] },
};
export const COMMON_COLORS = [0xe8e8ec, 0xb8bcc2, 0x7a7e86, 0x2a2c32, 0x101014, 0x1c2a4a, 0x8a1c1c, 0x1c4a3a, 0xb8a888, 0x5a3a26, 0x3a5a8a, 0x8a8a6a, 0xd8d0c0, 0x4a1a2a];
for (const k in VT) { const v = VT[k]; v.id = k; v.colors = v.colors || COMMON_COLORS; v.hw = v.W / 2; v.hl = v.L / 2; v.drag = v.accel * 0.08 / (v.top * v.top); }

function colored(geo, hex) {
  const c = new THREE.Color(hex), g = geo.index ? geo.toNonIndexed() : geo, n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  return g;
}
const box = (w, h, d, x, y, z, hex) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); return colored(g, hex); };
function beam(x0, y0, z0, x1, y1, z1, t, hex) {
  const len = Math.hypot(x1 - x0, y1 - y0, z1 - z0), g = new THREE.BoxGeometry(t, t, len);
  const m = new THREE.Matrix4().lookAt(new THREE.Vector3(x0, y0, z0), new THREE.Vector3(x1, y1, z1), new THREE.Vector3(0, 1, 0));
  g.applyMatrix4(m); g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  return colored(g, hex);
}
// extrude a side profile (x = forward, y = up) across the width
function extrude(shape, width, hex, bev = 0.06) {
  const g = new THREE.ExtrudeGeometry(shape, { depth: Math.max(0.05, width - bev * 2), bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelSegments: 2, steps: 1, curveSegments: 7 });
  g.translate(0, 0, -(width - bev * 2) / 2);
  g.rotateY(-Math.PI / 2);
  return colored(g, hex);
}
function archTo(shape, cx, cy, r, yb) {
  const a0 = Math.asin((yb - cy) / r), dx = Math.cos(a0) * r;
  shape.lineTo(cx - dx, yb); shape.absarc(cx, cy, r, Math.PI - a0, a0, true);
}
const GLASS = 0x0a1016, DARK = 0x16171a, TRIM = 0x24262a;

function carGeo(s) {
  const hl = s.L / 2, bev = 0.06, yb = s.gc + 0.04, ra = s.wr + 0.075, xf = s.wb / 2 + (s.axle || 0.0), xr = -s.wb / 2 + (s.axle || 0.0);
  const roof = s.H - 0.05, W = s.W;
  const b = new THREE.Shape();
  b.moveTo(-hl + 0.16, yb); archTo(b, xr, s.wr, ra, yb); archTo(b, xf, s.wr, ra, yb);
  b.lineTo(hl - 0.14, yb); b.lineTo(hl - 0.04, yb + 0.2); b.lineTo(hl - 0.05, s.nose * 0.82);
  b.quadraticCurveTo(hl - 0.07, s.nose, hl - 0.4, s.nose + 0.03);
  b.lineTo(s.cowl, s.belt);
  if (s.bed) { b.lineTo(s.deck, s.belt); b.lineTo(s.deck - 0.02, s.tail); b.lineTo(-hl + 0.1, s.tail); }
  else { b.lineTo(s.deck, s.belt); b.lineTo(-hl + 0.34, s.tail + 0.02); b.quadraticCurveTo(-hl + 0.05, s.tail, -hl + 0.04, s.tail - 0.2); }
  b.lineTo(-hl + 0.05, yb + 0.22); b.closePath();
  const paint = [extrude(b, W, 0xffffff, bev)];
  // greenhouse
  const cw = W * 0.8, c = new THREE.Shape();
  c.moveTo(s.deck, s.belt - 0.03); c.lineTo(s.cowl, s.belt - 0.03); c.lineTo(s.cowl - s.wind, roof); c.lineTo(s.deck + s.rear, roof); c.closePath();
  const detail = [extrude(c, cw, GLASS, 0.045)];
  // roof skin + pillars
  const rx0 = s.deck + s.rear, rx1 = s.cowl - s.wind;
  paint.push(box(cw + 0.03, 0.05, rx1 - rx0 + 0.12, 0, roof + 0.03, (rx0 + rx1) / 2, 0xffffff));
  for (const sx of [-1, 1]) {
    const px = sx * (cw / 2 + 0.005);
    paint.push(beam(px, s.belt, s.cowl - 0.02, px * 0.985, roof + 0.02, rx1 + 0.02, 0.085, 0xffffff));
    paint.push(beam(px, s.belt, s.deck + 0.02, px * 0.985, roof + 0.02, rx0 - 0.02, 0.1, 0xffffff));
    const mid = (rx0 + rx1) / 2 - 0.1; if (rx1 - rx0 > 1.3) detail.push(box(0.03, roof - s.belt, 0.09, px, (roof + s.belt) / 2, mid, DARK));
    // mirrors, door seams, handles
    detail.push(box(0.2, 0.1, 0.14, sx * (W / 2 + 0.06), s.belt + 0.06, s.cowl - 0.22, DARK));
    for (const dz of [s.cowl - 0.08, (s.cowl + s.deck) / 2 - 0.1].concat(s.bed ? [] : [s.deck + 0.3])) detail.push(box(0.012, s.belt - yb - 0.24, 0.022, sx * (W / 2 + 0.002), (s.belt + yb) / 2 + 0.05, dz, DARK));
    detail.push(box(0.02, 0.03, 0.16, sx * (W / 2 + 0.008), s.belt - 0.13, (s.cowl + s.deck) / 2 + 0.25, TRIM));
    // head / tail light housings
    detail.push(box(0.36, 0.13, 0.06, sx * (W / 2 - 0.3), s.nose - 0.1, hl - 0.07, 0xc8d0d8));
    detail.push(box(0.34, 0.12, 0.05, sx * (W / 2 - 0.29), s.tail - 0.14, -hl + 0.05, 0x4a0808));
    // rocker
    detail.push(box(0.05, 0.09, s.wb - ra * 2 - 0.1, sx * (W / 2 - 0.02), yb + 0.03, (xf + xr) / 2, DARK));
  }
  // wheel wells, underbody, bumpers, grille, plate, exhaust
  for (const ax of [xf, xr]) detail.push(box(W - 0.2, ra + 0.12, ra * 2 + 0.06, 0, s.wr + 0.08, ax, 0x08080a));
  detail.push(box(W - 0.24, 0.1, s.L - 0.5, 0, yb + 0.02, 0, 0x0c0c0e));
  detail.push(box(W - 0.04, 0.15, 0.16, 0, yb + 0.1, hl - 0.07, DARK)); detail.push(box(W - 0.04, 0.15, 0.16, 0, yb + 0.1, -hl + 0.08, DARK));
  detail.push(box(W * 0.46, s.nose * 0.24, 0.05, 0, s.nose * 0.62, hl - 0.045, 0x0a0a0c));
  detail.push(box(0.42, 0.12, 0.03, 0, yb + 0.26, -hl + 0.035, 0xd8d8d0));
  { const ex = new THREE.CylinderGeometry(0.045, 0.045, 0.22, 8); ex.rotateX(Math.PI / 2); ex.translate(-W / 2 + 0.36, yb + 0.02, -hl + 0.06); detail.push(colored(ex, 0x8a8e94)); }
  if (s.bed) { // pickup bed
    detail.push(box(W - 0.22, 0.05, s.deck + hl - 0.2, 0, s.belt - 0.38, (s.deck - hl) / 2 + 0.02, 0x1a1a1c));
    for (const sx of [-1, 1]) paint.push(box(0.09, s.tail - s.belt + 0.44, s.deck + hl - 0.12, sx * (W / 2 - 0.08), s.belt - 0.16, (s.deck - hl) / 2, 0xffffff));
    paint.push(box(W - 0.1, 0.4, 0.08, 0, s.belt - 0.14, -hl + 0.09, 0xffffff)); detail.push(box(cw, roof - s.belt, 0.05, 0, (roof + s.belt) / 2, s.deck + 0.04, GLASS));
  }
  if (s.scoop) { paint.push(box(0.5, 0.07, 0.8, 0, s.nose + 0.1, (hl + s.cowl) / 2 - 0.1, 0xffffff)); detail.push(box(0.42, 0.05, 0.03, 0, s.nose + 0.1, (hl + s.cowl) / 2 + 0.31, 0x050505)); detail.push(box(0.16, 0.012, s.L * 0.95, 0.3, s.belt + 0.005, 0, 0xe8e8e8)); detail.push(box(0.16, 0.012, s.L * 0.95, -0.3, s.belt + 0.005, 0, 0xe8e8e8)); }
  if (s.spoiler) { paint.push(box(W - 0.2, 0.04, 0.3, 0, s.tail + 0.22, -hl + 0.2, 0xffffff)); for (const sx of [-1, 1]) detail.push(box(0.05, 0.2, 0.1, sx * (W / 2 - 0.4), s.tail + 0.12, -hl + 0.22, DARK)); detail.push(box(W * 0.7, 0.05, 0.3, 0, yb + 0.02, hl - 0.02, 0x0a0a0c)); }
  if (s.taxi) { detail.push(box(0.5, 0.16, 0.22, 0, roof + 0.14, (rx0 + rx1) / 2, 0xf8f0d0)); for (const sx of [-1, 1]) for (let k = 0; k < 9; k++) detail.push(box(0.012, 0.09, 0.09, sx * (W / 2 + 0.004), s.belt - 0.28, -1.0 + k * 0.22 + (k % 2) * 0.0, k % 2 ? 0x101010 : 0xf0f0f0)); }
  if (s.police) { // black-and-white livery: dark hood + trunk + lower doors stripe
    detail.push(box(W - 0.14, 0.02, hl - s.cowl - 0.42, 0, (s.nose + s.belt) / 2 + 0.065, (hl + s.cowl) / 2 - 0.16, 0x101014));
    detail.push(box(W - 0.16, 0.02, s.deck + hl - 0.4, 0, s.belt + 0.012, (s.deck - hl) / 2 + 0.16, 0x101014));
    for (const sx of [-1, 1]) { detail.push(box(0.014, 0.16, 1.9, sx * (W / 2 + 0.003), s.belt - 0.3, 0, 0x1c3a8a)); detail.push(box(0.014, 0.3, 0.5, sx * (W / 2 + 0.003), s.belt - 0.3, 0.2, 0xd8b028)); }
    detail.push(box(W + 0.1, 0.2, 0.2, 0, yb + 0.14, hl + 0.02, 0x101014)); // push bar
  }
  if (s.lightbar === 'bar') detail.push(box(1.12, 0.1, 0.28, 0, roof + 0.11, (rx0 + rx1) / 2 + 0.1, 0x1a1a1e));
  return { paint: mergeGeometries(paint), detail: mergeGeometries(detail), wheels: [[W / 2 - 0.13, xf, true], [-(W / 2 - 0.13), xf, true], [W / 2 - 0.13, xr, false], [-(W / 2 - 0.13), xr, false]], lampsF: [[W / 2 - 0.3, s.nose - 0.1, hl - 0.03], [-(W / 2 - 0.3), s.nose - 0.1, hl - 0.03]], lampsR: [[W / 2 - 0.29, s.tail - 0.14, -hl + 0.02], [-(W / 2 - 0.29), s.tail - 0.14, -hl + 0.02]], bar: s.lightbar ? [0, roof + (s.lightbar === 'bar' ? 0.18 : -0.12), (rx0 + rx1) / 2 + 0.1] : null, wheelW: 0.25, seatY: 0.42, seatX: 0.38, seatZ: (s.cowl + s.deck) / 2 + 0.05 };
}

function boxGeo(s) {
  const hl = s.L / 2, yb = s.gc + 0.04, ra = s.wr + 0.08, W = s.W, xf = hl - s.hood - 0.75 - (s.bus ? 1.4 : 0), xr = xf - s.wb;
  const top = s.H - 0.06, belt = s.bus ? 1.25 : 1.3 + (s.gc - 0.26);
  const cabLen = s.cab || s.L; // cab-only shape for trucks
  const rearX = s.cab ? hl - s.cab : -hl + 0.06;
  const b = new THREE.Shape();
  b.moveTo(rearX, yb);
  if (!s.cab) archTo(b, xr, s.wr, ra, yb);
  archTo(b, xf, s.wr, ra, yb);
  b.lineTo(hl - 0.14, yb); b.lineTo(hl - 0.03, yb + 0.22); b.lineTo(hl - 0.04, belt - 0.32);
  b.lineTo(hl - s.hood * 0.9, belt - 0.02); b.lineTo(hl - s.hood - s.wsl, s.cab ? top - 0.5 : top); b.lineTo(rearX, s.cab ? top - 0.5 : top); b.closePath();
  const paint = [extrude(b, W, 0xffffff, 0.07)], detail = [];
  const wsx0 = hl - s.hood * 0.9, wsx1 = hl - s.hood - s.wsl, wtop = (s.cab ? top - 0.5 : top);
  // windshield (glass slab following the rake)
  { const g = new THREE.BoxGeometry(W * 0.84, 0.03, Math.hypot(wsx0 - wsx1, wtop - 0.28 - belt)); const ang = Math.atan2(wtop - 0.28 - belt, wsx0 - wsx1); g.rotateX(ang); g.translate(0, (belt + wtop - 0.28) / 2 + 0.12, (wsx0 + wsx1) / 2 + 0.1); detail.push(colored(g, GLASS)); }
  for (const sx of [-1, 1]) {
    const px = sx * (W / 2 + 0.012);
    const winL = s.bus ? s.L - s.hood - s.wsl - 1.4 : 1.15;
    detail.push(box(0.02, wtop - belt - 0.42, winL, px, (wtop + belt) / 2 - 0.02, wsx1 - 0.12 - winL / 2, GLASS));
    if (s.bus) for (let k = 1; k < 7; k++) detail.push(box(0.03, wtop - belt - 0.42, 0.07, px, (wtop + belt) / 2 - 0.02, wsx1 - 0.12 - k * winL / 7, 0x3a3e44));
    detail.push(box(0.22, 0.2, 0.12, sx * (W / 2 + 0.12), belt + 0.25, wsx1 + 0.25, DARK));
    detail.push(box(0.4, 0.15, 0.06, sx * (W / 2 - 0.34), belt - 0.5, hl - 0.05, 0xc8d0d8));
    detail.push(box(0.2, 0.36, 0.05, sx * (W / 2 - 0.2), yb + 0.5, -hl + 0.04, 0x4a0808));
    if (!s.bus) detail.push(box(0.012, belt - yb - 0.2, 0.022, sx * (W / 2 + 0.003), (belt + yb) / 2, wsx1 - 1.32, DARK));
    if (s.stripe) detail.push(box(0.016, 0.3, s.L - 1.4, sx * (W / 2 + 0.004), belt - 0.2, -0.5, s.stripe));
  }
  detail.push(box(W - 0.2, ra + 0.14, ra * 2 + 0.06, 0, s.wr + 0.1, xf, 0x08080a)); detail.push(box(W - 0.2, ra + 0.14, ra * 2 + 0.06, 0, s.wr + 0.1, xr, 0x08080a));
  detail.push(box(W - 0.3, 0.14, s.L - 0.5, 0, yb + 0.03, 0, 0x0c0c0e));
  detail.push(box(W - 0.02, 0.2, 0.18, 0, yb + 0.12, hl - 0.06, DARK)); detail.push(box(W - 0.02, 0.2, 0.18, 0, yb + 0.12, -hl + 0.08, DARK));
  detail.push(box(W * 0.5, 0.26, 0.05, 0, belt - 0.5, hl - 0.03, 0x0a0a0c));
  if (s.cab) { // cargo box
    detail.push(box(W, s.H - yb - 0.5, s.L - s.cab - 0.14, 0, (s.H + yb + 0.5) / 2, -hl + (s.L - s.cab) / 2, 0xe4e4e0));
    detail.push(box(W - 0.4, 0.3, s.L - s.cab + 0.3, 0, yb + 0.32, -hl + (s.L - s.cab) / 2 + 0.2, 0x1a1a1c));
    detail.push(box(W + 0.02, 0.25, s.L - s.cab - 0.6, 0, s.H * 0.55, -hl + (s.L - s.cab) / 2, 0xffffff));
  }
  if (s.armored) { detail.push(box(W + 0.14, 0.34, 0.24, 0, yb + 0.22, hl + 0.03, 0x0c0e12)); for (const sx of [-1, 1]) detail.push(box(0.03, 0.5, s.L - 2.6, sx * (W / 2 + 0.01), belt + 0.4, -0.9, 0x2a3038)); detail.push(box(1.0, 0.25, 1.0, 0, top + 0.14, -0.8, 0x14181e)); }
  if (s.stripe) { detail.push(box(W * 0.3, 0.02, 0.3, 0, top + 0.07, -0.6, s.stripe)); detail.push(box(0.1, 0.02, W * 0.4, 0, top + 0.07, -0.6, s.stripe)); }
  if (s.lightbar === 'bar') detail.push(box(1.3, 0.12, 0.3, 0, wtop + 0.1, wsx1 - 0.4, 0x1a1a1e));
  const wx = W / 2 - 0.15, wheels = [[wx, xf, true], [-wx, xf, true], [wx, xr, false], [-wx, xr, false]];
  return { paint: mergeGeometries(paint), detail: mergeGeometries(detail), wheels, lampsF: [[W / 2 - 0.34, belt - 0.5, hl - 0.02], [-(W / 2 - 0.34), belt - 0.5, hl - 0.02]], lampsR: [[W / 2 - 0.2, yb + 0.5, -hl + 0.02], [-(W / 2 - 0.2), yb + 0.5, -hl + 0.02]], bar: s.lightbar ? [0, wtop + 0.19, wsx1 - 0.4] : null, wheelW: 0.3, seatY: 0.8, seatX: 0.5, seatZ: wsx1 - 0.6 };
}

function bikeGeo(s) {
  const paint = [], detail = [], fw = 0.72, rw = -0.7, wr = s.wr;
  paint.push(box(0.26, 0.24, 0.62, 0, 0.84, 0.16, 0xffffff)); // tank
  paint.push(box(0.22, 0.18, 0.5, 0, 0.72, -0.62, 0xffffff)); // tail
  paint.push(box(0.3, 0.3, 0.2, 0, 0.92, 0.6, 0xffffff)); // fairing
  detail.push(box(0.26, 0.06, 0.56, 0, 0.82, -0.36, 0x101012)); // seat
  detail.push(box(0.3, 0.34, 0.5, 0, 0.5, 0.05, 0x2a2c30)); // engine
  detail.push(beam(0, 0.95, 0.56, 0, wr, fw, 0.09, 0x9a9ea4)); // fork
  detail.push(beam(0, 0.55, -0.2, 0, wr, rw, 0.08, 0x3a3c40)); // swingarm
  detail.push(box(0.64, 0.04, 0.04, 0, 1.04, 0.5, 0x1a1a1c)); // bars
  detail.push(box(0.3, 0.16, 0.06, 0, 1.05, 0.66, 0x0a1016)); // screen
  { const ex = new THREE.CylinderGeometry(0.05, 0.06, 0.7, 8); ex.rotateX(Math.PI / 2 - 0.15); ex.translate(-0.16, 0.42, -0.5); detail.push(colored(ex, 0x9a9ea4)); }
  detail.push(box(0.14, 0.1, 0.05, 0, 0.92, 0.72, 0xc8d0d8)); detail.push(box(0.12, 0.06, 0.04, 0, 0.74, -0.88, 0x4a0808));
  return { paint: mergeGeometries(paint), detail: mergeGeometries(detail), wheels: [[0, fw, true], [0, rw, false]], lampsF: [[0, 0.92, 0.75]], lampsR: [[0, 0.74, -0.9]], bar: null, wheelW: 0.13, seatY: 0.34, seatX: 0, seatZ: -0.32 };
}

export function buildVehicleGeometry(id) {
  const s = VT[id];
  const g = s.kind === 'car' ? carGeo(s) : s.kind === 'box' ? boxGeo(s) : bikeGeo(s);
  g.paint.computeBoundingSphere(); g.detail.computeBoundingSphere();
  return g;
}
export function wheelGeometry() {
  const tire = new THREE.CylinderGeometry(1, 1, 1, 16); tire.rotateZ(Math.PI / 2);
  const hub = new THREE.CylinderGeometry(0.62, 0.62, 1.04, 10); hub.rotateZ(Math.PI / 2);
  const parts = [colored(tire, 0x121214), colored(hub, 0x9a9ea6)];
  for (let k = 0; k < 5; k++) { const sp = new THREE.BoxGeometry(1.06, 0.16, 1.1); sp.rotateX(k / 5 * Math.PI); parts.push(colored(sp, 0x55585e)); }
  return mergeGeometries(parts);
}
