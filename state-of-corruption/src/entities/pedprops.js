// Things people carry: umbrellas, coffee, phones, briefcases, guitars, signs, carts, surfboards, brooms... plus the
// printed logos on uniforms and T-shirts. Each prop type is one instanced mesh; every frame, after the character batch
// has posed everyone, the props are placed from the character's hand and torso frames.
//
// The only coupling to the character renderer is handFrame / torsoFrame below (Character.sockets, written by a small
// hook in CharBatch.update). Point those two functions somewhere else when the character system changes.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { G } from '../g.js';
import { groundHeight } from '../world/map.js';

// ---------------------------------------------------------------------------------------------------------------
// adapter: where are the hands and the torso? Matrices are column-major Float32Array(16), world space, and carry the
// character's height as scale. Hand frame: fingers along -y, the back of the hand along +z (forward when the arm hangs).
// Torso frame: +y up the spine, +z out of the chest, +x toward the character's left.
export function wantSockets(ch) { if (!ch.sockets) ch.sockets = { torso: new Float32Array(16), hand: [new Float32Array(16), new Float32Array(16)], frame: -1 }; return ch.sockets; }
export function handFrame(ch, side) { const s = ch.sockets; return s && s.frame === G.frame ? s.hand[side] : null; } // side: 0 left, 1 right
export function torsoFrame(ch) { const s = ch.sockets; return s && s.frame === G.frame ? s.torso : null; }
// world position of a point in the hand (grip by default); false if the hand was not posed this frame
export function handPoint(ch, side, out, gx = 0, gy = -0.075, gz = 0.012) {
  const m = handFrame(ch, side); if (!m) return false;
  out.x = m[0] * gx + m[4] * gy + m[8] * gz + m[12]; out.y = m[1] * gx + m[5] * gy + m[9] * gz + m[13]; out.z = m[2] * gx + m[6] * gy + m[10] * gz + m[14];
  return true;
}

// ---------------------------------------------------------------------------------------------------------------
// printed logos and signs: one canvas atlas, 4 x 8 cells of 2:1
export const LOGOS = { lifeguard: 0, security: 1, ems: 2, emsc: 3, hitch: 4, dashr: 5, swift: 6, post: 7, port: 8, staff: 9, meridian: 10, meridianbuild: 11, tides: 12, tidesf: 13, redline: 14, iheart: 15, wrench: 16, greenway: 17, eatwell: 18, citywork: 19, parking: 20, badge: 21, sign1: 22, sign2: 23, sign3: 24, sign4: 25, stripes: 26 };
const CW = 256, CH = 128;
function drawAtlas() {
  const c = document.createElement('canvas'); c.width = CW * 4; c.height = CH * 8; const g = c.getContext('2d');
  const cell = (i, fn) => { const x = (i % 4) * CW, y = Math.floor(i / 4) * CH; g.save(); g.translate(x, y); g.beginPath(); g.rect(0, 0, CW, CH); g.clip(); fn(g); g.restore(); };
  const text = (g, s, size, col, y = CH / 2, font = 'bold', x = CW / 2) => { g.fillStyle = col; g.font = `${font} ${size}px Arial, Helvetica, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; let w = g.measureText(s).width, k = Math.min(1, (CW - 20) / w); g.save(); g.translate(x, y); g.scale(k, 1); g.fillText(s, 0, 0); g.restore(); };
  const rr = (g, x, y, w, h, r, col) => { g.fillStyle = col; g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.fill(); };
  const stripes = (g, col, ys) => { g.fillStyle = col; for (const y of ys) g.fillRect(0, y, CW, 14); };
  cell(0, (g) => { g.fillStyle = '#fff'; g.fillRect(110, 8, 36, 64); g.fillRect(96, 22, 64, 36); text(g, 'LIFEGUARD', 40, '#fff', 100); });
  cell(1, (g) => text(g, 'SECURITY', 56, '#f2f2f2'));
  cell(2, (g) => { stripes(g, '#d8dce0', [8, 106]); text(g, 'VALENCIA EMS', 44, '#fff'); });
  cell(3, (g) => { g.fillStyle = '#3a7ad8'; for (let k = 0; k < 3; k++) { g.save(); g.translate(128, 64); g.rotate(k * Math.PI / 3); g.fillRect(-12, -46, 24, 92); g.restore(); } g.fillStyle = '#fff'; g.fillRect(124, 34, 8, 60); });
  cell(4, (g) => { rr(g, 28, 14, 200, 100, 50, '#8a2ad8'); text(g, 'hitch', 64, '#fff', 62, 'bold italic'); });
  cell(5, (g) => { rr(g, 10, 10, 236, 108, 14, '#ff7a1a'); text(g, 'DASHR', 72, '#fff', 66, 'bold italic'); });
  cell(6, (g) => { text(g, 'SWIFT', 64, '#ffd23d', 48, 'bold italic'); text(g, 'COURIER CO.', 26, '#fff', 98); });
  cell(7, (g) => { g.fillStyle = '#c83a32'; g.fillRect(0, 96, CW, 14); text(g, 'VALENCIA POST', 38, '#1c2438', 52); });
  cell(8, (g) => { stripes(g, '#dfe3e6', [6, 108]); text(g, 'PORT OF VALENCIA', 36, '#1c1c22'); });
  cell(9, (g) => text(g, 'STAFF', 70, '#f0f0f0'));
  cell(10, (g) => { g.fillStyle = '#c8d8e8'; g.beginPath(); g.moveTo(40, 96); g.lineTo(64, 30); g.lineTo(88, 96); g.fill(); text(g, 'MERIDIAN', 40, '#e8eef4', 64, 'bold', 160); });
  cell(11, (g) => { stripes(g, '#dfe3e6', [6, 108]); text(g, 'MERIDIAN', 44, '#1c1c22', 50); text(g, 'DEVELOPMENT', 26, '#1c1c22', 86); });
  cell(12, (g) => { text(g, 'TIDES', 50, '#f4f4f0', 32); text(g, '23', 80, '#f4f4f0', 92); });
  cell(13, (g) => { g.strokeStyle = '#f4f4f0'; g.lineWidth = 12; g.beginPath(); for (let x = 60; x <= 196; x += 4) g.lineTo(x, 70 + Math.sin(x / 14) * 16); g.stroke(); text(g, 'TIDES', 30, '#f4f4f0', 22); });
  cell(14, (g) => { g.fillStyle = '#e82a2a'; g.beginPath(); g.moveTo(20, 100); g.lineTo(60, 20); g.lineTo(80, 20); g.lineTo(40, 100); g.fill(); text(g, 'REDLINE', 52, '#f4f4f4', 64, 'bold italic', 150); });
  cell(15, (g) => { g.fillStyle = '#2a8a4a'; for (let k = 0; k < 5; k++) { g.save(); g.translate(46, 44); g.rotate(-1.2 + k * 0.6); g.fillRect(0, -5, 38, 10); g.restore(); } g.fillStyle = '#8a5a2a'; g.fillRect(42, 44, 8, 60); text(g, 'PORT', 40, '#1c1c22', 46, 'bold', 160); text(g, 'VALENCIA', 34, '#c83a32', 90, 'bold', 160); });
  cell(16, (g) => { text(g, 'WRENCH', 46, '#ff8a3d', 44); text(g, 'WORKS', 46, '#f4f4f0', 92); });
  cell(17, (g) => { text(g, 'GREENWAY', 40, '#d8f0c8', 46); text(g, 'LAWN & GARDEN', 22, '#d8f0c8', 90); });
  cell(18, (g) => { text(g, 'EL REY', 54, '#c83a32', 50); text(g, 'TACOS', 30, '#1c1c22', 96); });
  cell(19, (g) => { stripes(g, '#dfe3e6', [6, 108]); text(g, 'CITY WORKS', 44, '#1c1c22'); });
  cell(20, (g) => { stripes(g, '#dfe3e6', [6, 108]); text(g, 'PARKING', 46, '#1c1c22', 52); text(g, 'ENFORCEMENT', 22, '#1c1c22', 86); });
  cell(21, (g) => { rr(g, 64, 4, 128, 120, 8, '#f4f4f0'); g.fillStyle = '#8aa0b8'; g.fillRect(80, 20, 44, 50); g.fillStyle = '#c83a32'; g.fillRect(64, 100, 128, 20); g.fillStyle = '#3a3a3a'; g.fillRect(132, 26, 46, 8); g.fillRect(132, 44, 40, 8); });
  const sign = (i, a, b) => cell(i, (g) => { g.fillStyle = '#f4f0e4'; g.fillRect(0, 0, CW, CH); g.strokeStyle = '#1c1c22'; g.lineWidth = 4; g.strokeRect(6, 6, CW - 12, CH - 12); text(g, a, 40, '#1c1c22', b ? 42 : 64); if (b) text(g, b, 40, '#a81c1c', 90); });
  sign(22, 'THE END', 'IS NEAR'); sign(23, 'REPENT', 'MERIDIAN'); sign(24, 'WHERE IS', 'THE $60M?'); sign(25, 'THE TOWERS', 'WILL FALL');
  cell(26, (g) => stripes(g, '#e4e8ea', [20, 94]));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

// ---------------------------------------------------------------------------------------------------------------
// prop geometry. parts: [shape, sx, sy, sz, x, y, z, colour, rx, ry, rz]
function part(s, sx, sy, sz, x, y, z, hex, rx = 0, ry = 0, rz = 0) {
  let g;
  if (s === 'box') g = new THREE.BoxGeometry(sx, sy, sz);
  else if (s === 'cyl') g = new THREE.CylinderGeometry(sx, sz, sy, 8);
  else if (s === 'cone') g = new THREE.ConeGeometry(sx, sy, 10, 1, true);
  else if (s === 'sph') { g = new THREE.SphereGeometry(0.5, 8, 6); g.scale(sx, sy, sz); }
  else if (s === 'tor') g = new THREE.TorusGeometry(sx, sy, 6, 14);
  if (rx || ry || rz) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)));
  g.translate(x, y, z);
  const q = g.index ? g.toNonIndexed() : g; q.deleteAttribute('uv');
  const c = new THREE.Color(hex), n = q.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  q.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return q;
}
const K = 0x16161a, W = 0xf0eee8;
// mode: hand (hand frame) | up (hand point, upright, facing the body) | mid (between both hands, upright) | torso | ground (at the feet)
// side: 0 left / 1 right hand. far: hide beyond this camera distance. tint: per-person colour. shadow: casts a shadow.
const DEFS = {
  phone: { mode: 'hand', side: 1, far: 26, parts: [['box', 0.012, 0.14, 0.07, 0.012, -0.075, 0.012, 0x101014]] },
  selfie: { mode: 'hand', side: 1, far: 40, parts: [['cyl', 0.008, 0.5, 0.008, 0, -0.32, 0.0, 0x2a2a2e], ['box', 0.075, 0.012, 0.14, 0, -0.58, 0, 0x101014, 0, 0, 0]] },
  cup: { mode: 'up', side: 1, far: 30, parts: [['cyl', 0.038, 0.13, 0.032, 0, 0.03, 0, 0xf0ebe0], ['cyl', 0.039, 0.035, 0.039, 0, 0.025, 0, 0x8a5a3a], ['cyl', 0.04, 0.012, 0.04, 0, 0.1, 0, 0x2a2a2e]] },
  can: { mode: 'up', side: 1, far: 26, tint: true, parts: [['cyl', 0.03, 0.11, 0.03, 0, 0.025, 0, 0xffffff], ['cyl', 0.028, 0.01, 0.028, 0, 0.085, 0, 0xc0c4c8]] },
  bottle: { mode: 'up', side: 1, far: 26, parts: [['cyl', 0.045, 0.2, 0.05, 0, 0.0, 0, 0x8a6a40], ['cyl', 0.014, 0.08, 0.02, 0, 0.13, 0, 0x2a4a2a]] },
  drink: { mode: 'up', side: 1, far: 26, tint: true, parts: [['cyl', 0.045, 0.14, 0.035, 0, 0.03, 0, 0xffffff], ['cyl', 0.005, 0.12, 0.005, 0.015, 0.13, 0, 0xffffff]] },
  icecream: { mode: 'up', side: 1, far: 22, parts: [['cone', 0.03, 0.11, 0.03, 0, 0.0, 0, 0xc89a5a, Math.PI, 0, 0], ['sph', 0.075, 0.07, 0.075, 0, 0.07, 0, 0xf4d8e0]] },
  shaker: { mode: 'up', side: 1, far: 26, tint: true, parts: [['cyl', 0.04, 0.2, 0.04, 0, 0.05, 0, 0xffffff], ['cyl', 0.042, 0.04, 0.042, 0, 0.16, 0, 0x1c1c22]] },
  tray: { mode: 'mid', far: 30, parts: [['box', 0.3, 0.02, 0.22, 0, 0.0, 0.03, 0xb89a6a], ['cyl', 0.035, 0.12, 0.03, -0.07, 0.07, 0.0, W], ['cyl', 0.035, 0.12, 0.03, 0.07, 0.07, 0.0, W], ['cyl', 0.035, 0.12, 0.03, -0.07, 0.07, 0.08, W], ['cyl', 0.035, 0.12, 0.03, 0.07, 0.07, 0.08, W]] },
  briefcase: { mode: 'up', side: 1, far: 50, parts: [['box', 0.09, 0.3, 0.42, 0, -0.2, 0, 0x2a1c14], ['box', 0.02, 0.05, 0.12, 0, -0.03, 0, 0x1a1410], ['box', 0.094, 0.02, 0.1, 0, -0.08, 0.12, 0xc8a850]] },
  laptop: { mode: 'up', side: 1, far: 45, parts: [['box', 0.07, 0.28, 0.38, 0, -0.18, 0, 0x2a2a30], ['box', 0.05, 0.06, 0.02, 0, -0.03, 0, 0x1c1c22]] },
  suitcase: { mode: 'up', side: 1, far: 55, tint: true, parts: [['box', 0.24, 0.55, 0.38, 0, -0.62, -0.22, 0xffffff, 0.45, 0, 0], ['cyl', 0.01, 0.42, 0.01, 0, -0.2, -0.05, 0x8a8a8a, 0.45, 0, 0]] },
  shopbag: { mode: 'up', side: 0, far: 45, tint: true, parts: [['box', 0.12, 0.3, 0.26, 0, -0.22, 0, 0xffffff], ['box', 0.01, 0.08, 0.12, 0, -0.05, 0, 0xe8e8e8]] },
  grocery: { mode: 'up', side: 0, far: 40, parts: [['box', 0.22, 0.32, 0.26, -0.1, -0.02, 0.06, 0xb08a5a], ['sph', 0.12, 0.12, 0.1, -0.12, 0.16, 0.04, 0x4a8a3a], ['cyl', 0.03, 0.18, 0.03, -0.04, 0.18, 0.08, 0xe8d8a0]] },
  tote: { mode: 'up', side: 0, far: 40, tint: true, parts: [['box', 0.06, 0.36, 0.32, 0, -0.26, 0, 0xffffff], ['box', 0.01, 0.12, 0.08, 0, -0.05, 0, 0xffffff]] },
  lunchbox: { mode: 'up', side: 1, far: 40, parts: [['box', 0.12, 0.18, 0.26, 0, -0.14, 0, 0x2a4a8a], ['box', 0.02, 0.04, 0.1, 0, -0.03, 0, 0x1c1c22]] },
  parcel: { mode: 'mid', far: 45, parts: [['box', 0.38, 0.26, 0.3, 0, 0.0, 0.06, 0xb08a5a], ['box', 0.39, 0.03, 0.31, 0, 0.0, 0.06, 0xd8c890]] },
  camera: { mode: 'up', side: 1, far: 30, parts: [['box', 0.14, 0.09, 0.07, -0.05, 0.03, 0.05, 0x1c1c22], ['cyl', 0.03, 0.07, 0.03, -0.05, 0.03, 0.11, 0x2a2a30, Math.PI / 2, 0, 0]] },
  map: { mode: 'mid', far: 35, parts: [['box', 0.46, 0.32, 0.01, 0, 0.04, 0.05, 0xe8e0c8, -0.5, 0, 0]] },
  newspaper: { mode: 'mid', far: 35, parts: [['box', 0.4, 0.3, 0.012, 0, 0.06, 0.05, 0xdcd8cc, -0.35, 0, 0], ['box', 0.3, 0.04, 0.013, 0, 0.14, 0.048, 0x2a2a2e, -0.35, 0, 0]] },
  book: { mode: 'hand', side: 0, far: 26, tint: true, parts: [['box', 0.04, 0.22, 0.16, 0.03, -0.08, 0.04, 0xffffff]] },
  clipboard: { mode: 'hand', side: 0, far: 30, parts: [['box', 0.01, 0.3, 0.22, 0.03, -0.1, 0.06, 0x8a6a40], ['box', 0.012, 0.24, 0.19, 0.036, -0.1, 0.06, 0xf4f4f0]] },
  radio: { mode: 'hand', side: 1, far: 24, parts: [['box', 0.03, 0.13, 0.06, 0.02, -0.07, 0.01, 0x1c1c22], ['cyl', 0.006, 0.08, 0.006, 0.02, 0.03, 0.02, 0x1c1c22]] },
  wrench: { mode: 'hand', side: 1, far: 24, parts: [['box', 0.012, 0.3, 0.03, 0.0, -0.12, 0.012, 0x9a9ea4], ['box', 0.014, 0.05, 0.06, 0.0, -0.28, 0.012, 0x9a9ea4]] },
  rag: { mode: 'up', side: 0, far: 22, parts: [['box', 0.02, 0.22, 0.14, 0, -0.12, 0, 0xc83a32]] },
  ticketer: { mode: 'hand', side: 0, far: 24, parts: [['box', 0.04, 0.16, 0.08, 0.03, -0.08, 0.04, 0xd8d8d0], ['box', 0.042, 0.05, 0.06, 0.03, -0.04, 0.04, 0x2a2a30]] },
  cig: { mode: 'hand', side: 1, far: 14, parts: [['cyl', 0.005, 0.08, 0.005, 0.0, -0.13, 0.02, 0xf4f4f0, 1.2, 0, 0]] },
  foam: { mode: 'hand', side: 1, far: 45, parts: [['box', 0.06, 0.32, 0.22, 0, -0.2, 0, 0x1c6a8a], ['box', 0.06, 0.2, 0.06, 0, -0.42, 0.06, 0x1c6a8a]] },
  buoy: { mode: 'up', side: 1, far: 50, parts: [['cyl', 0.07, 0.6, 0.07, 0, -0.32, 0.05, 0xe83a2a], ['box', 0.02, 0.06, 0.08, 0, -0.02, 0, 0x1c1c22]] },
  cane: { mode: 'up', side: 1, far: 40, parts: [['cyl', 0.012, 0.86, 0.014, 0.0, -0.43, 0.06, 0x3a2a1a, 0.06, 0, 0], ['cyl', 0.016, 0.12, 0.016, 0.0, 0.0, 0.0, 0x3a2a1a, 0, 0, Math.PI / 2]] },
  umbShaft: { mode: 'up', side: 1, far: 90, parts: [['cyl', 0.01, 0.95, 0.01, 0, 0.42, 0, 0x2a2a2e], ['cyl', 0.016, 0.1, 0.016, 0, -0.08, 0.03, 0x1c1c22, 0.5, 0, 0]] },
  umbTop: { mode: 'up', side: 1, far: 110, tint: true, shadow: true, parts: [['cone', 0.58, 0.26, 0.58, 0, 0.82, 0, 0xffffff], ['cyl', 0.012, 0.06, 0.012, 0, 0.98, 0, 0x2a2a2e]] },
  guitar: { mode: 'torso', far: 55, parts: [['sph', 0.34, 0.42, 0.11, 0.08, 0.12, 0.2, 0x8a4a1c, 0, 0, -0.95], ['sph', 0.27, 0.3, 0.1, 0.0, 0.21, 0.205, 0x8a4a1c, 0, 0, -0.95], ['cyl', 0.04, 0.012, 0.04, 0.03, 0.17, 0.26, 0x1c1c22, Math.PI / 2, 0, 0], ['box', 0.05, 0.62, 0.025, -0.2, 0.38, 0.215, 0x3a2a1a, 0, 0, -0.95]] },
  sign: { mode: 'mid', far: 70, parts: [['cyl', 0.012, 0.5, 0.012, -0.16, 0.2, 0.0, 0x8a6a40], ['cyl', 0.012, 0.5, 0.012, 0.16, 0.2, 0.0, 0x8a6a40], ['box', 0.72, 0.38, 0.02, 0, 0.52, 0.0, 0xf4f0e4]] },
  broom: { mode: 'mid', far: 45, parts: [['cyl', 0.014, 1.25, 0.014, 0, -0.5, 0.36, 0xc8a060, 0.62, 0, 0], ['box', 0.36, 0.1, 0.06, 0, -1.02, 0.66, 0x2a2a2e, 0.62, 0, 0], ['box', 0.34, 0.1, 0.05, 0, -1.09, 0.7, 0xd8b030, 0.62, 0, 0]] },
  rake: { mode: 'mid', far: 45, parts: [['cyl', 0.014, 1.3, 0.014, 0, -0.5, 0.36, 0xc8a060, 0.62, 0, 0], ['box', 0.46, 0.04, 0.04, 0, -1.04, 0.68, 0x5a5e64, 0.62, 0, 0]] },
  rod: { mode: 'mid', far: 60, parts: [['cyl', 0.008, 2.3, 0.014, 0, 0.62, 0.92, 0x2a2a2e, 0.95, 0, 0], ['cyl', 0.03, 0.06, 0.03, 0.04, 0.0, 0.08, 0x8a8e94, 0, 0, Math.PI / 2], ['cyl', 0.002, 1.6, 0.002, 0, 0.45, 1.86, 0xe8e8e8]] },
  surfboard: { mode: 'torso', far: 90, tint: true, shadow: true, parts: [['sph', 0.06, 0.5, 2.0, -0.24, 0.16, -0.05, 0xffffff], ['sph', 0.062, 0.06, 1.95, -0.24, 0.16, -0.05, 0x2a2a2e]] },
  mat: { mode: 'torso', far: 45, tint: true, parts: [['cyl', 0.07, 0.62, 0.07, 0.22, 0.22, 0.0, 0xffffff, Math.PI / 2, 0, 0]] },
  foodbag: { mode: 'torso', far: 70, parts: [['box', 0.38, 0.4, 0.3, 0, 0.27, -0.27, 0xff7a1a], ['box', 0.39, 0.02, 0.31, 0, 0.475, -0.27, 0x1c1c22]] },
  cart: { mode: 'ground', far: 80, shadow: true, parts: [['box', 0.52, 0.02, 0.8, 0, 0.42, 0.95, 0x9a9ea4], ['box', 0.52, 0.46, 0.02, 0, 0.65, 0.55, 0x9a9ea4], ['box', 0.52, 0.5, 0.02, 0, 0.67, 1.35, 0x9a9ea4], ['box', 0.02, 0.46, 0.8, 0.26, 0.65, 0.95, 0x9a9ea4], ['box', 0.02, 0.46, 0.8, -0.26, 0.65, 0.95, 0x9a9ea4], ['cyl', 0.015, 0.56, 0.015, 0, 0.95, 0.5, 0x2a4a8a, 0, 0, Math.PI / 2], ['sph', 0.42, 0.34, 0.6, 0, 0.82, 0.95, 0x2a2a30], ['sph', 0.3, 0.26, 0.3, 0.06, 1.0, 0.82, 0x4a3a2a], ['box', 0.02, 0.38, 0.02, 0.22, 0.2, 0.62, 0x5a5e64], ['box', 0.02, 0.38, 0.02, -0.22, 0.2, 0.62, 0x5a5e64], ['box', 0.02, 0.38, 0.02, 0.22, 0.2, 1.3, 0x5a5e64], ['box', 0.02, 0.38, 0.02, -0.22, 0.2, 1.3, 0x5a5e64], ['cyl', 0.05, 0.03, 0.05, 0.22, 0.05, 0.62, K, 0, 0, Math.PI / 2], ['cyl', 0.05, 0.03, 0.05, -0.22, 0.05, 0.62, K, 0, 0, Math.PI / 2], ['cyl', 0.05, 0.03, 0.05, 0.22, 0.05, 1.3, K, 0, 0, Math.PI / 2], ['cyl', 0.05, 0.03, 0.05, -0.22, 0.05, 1.3, K, 0, 0, Math.PI / 2]] },
  case: { mode: 'ground', far: 50, parts: [['box', 1.0, 0.1, 0.4, 0.15, 0.05, 1.05, 0x1c1c22], ['box', 0.92, 0.02, 0.34, 0.15, 0.1, 1.05, 0x8a1c2a], ['box', 1.0, 0.05, 0.4, 0.15, 0.2, 0.75, 0x1c1c22, 1.2, 0, 0], ['cyl', 0.04, 0.01, 0.04, 0.0, 0.115, 1.05, 0xd8c060], ['cyl', 0.04, 0.01, 0.04, 0.22, 0.115, 1.1, 0xd8c060]] },
  tyre: { mode: 'ground', far: 50, parts: [['tor', 0.3, 0.1, 0, 0.62, 0.38, 0.15, 0x16161a, 0, 0.4, 0], ['cyl', 0.2, 0.1, 0.2, 0.62, 0.38, 0.15, 0x9a9ea4, Math.PI / 2, 0, 0.4], ['box', 0.2, 0.16, 0.36, -0.5, 0.08, 0.45, 0xc83a32]] },
  burrito: { mode: 'up', side: 1, far: 22, parts: [['cyl', 0.04, 0.18, 0.04, 0, 0.04, 0.02, 0xe8d8b0, 0.3, 0, 0], ['cyl', 0.042, 0.08, 0.042, 0, -0.01, 0.0, 0xd8d8d8, 0.3, 0, 0]] },
  leashH: { mode: 'up', side: 1, far: 30, parts: [['box', 0.03, 0.08, 0.03, 0, -0.02, 0, 0xc83a32]] },
};
// what a held item is made of, and any second item that goes with it
const HOLD_PARTS = { umbrella: ['umbShaft', 'umbTop'], coffee: ['cup'], phone: ['phone'], film: ['phone'], selfie: ['selfie'], camera: ['camera'], briefcase: ['briefcase'], laptop: ['laptop'], suitcase: ['suitcase'], shopbag: ['shopbag'], grocery: ['grocery'], tote: ['tote'], tray: ['tray'], parcel: ['parcel'], guitar: ['guitar'], sign: ['sign'], cart: ['cart'], broom: ['broom'], rake: ['rake'], surfboard: ['surfboard'], mat: ['mat'], clipboard: ['clipboard'], rod: ['rod'], can: ['can'], bottle: ['bottle'], drink: ['drink'], icecream: ['icecream'], map: ['map'], book: ['book'], newspaper: ['newspaper'], cane: ['cane'], lunchbox: ['lunchbox'], radio: ['radio'], wrench: ['wrench'], rag: ['rag'], shaker: ['shaker'], foam: ['foam'], buoy: ['buoy'], ticketer: ['ticketer'], cig: ['cig'], burrito: ['burrito'], leash: ['leashH'] };
export const HOLDABLE = Object.keys(HOLD_PARTS);
const TINTS = { umbTop: [0x1c1c22, 0x1c1c22, 0xc83a32, 0x2a4a8a, 0x2a6a3a, 0xd8a028, 0x8a2ad8, 0xe8e8e8, 0x3a3a42], shopbag: [0xf4f0e0, 0xc83a32, 0x1c1c22, 0xd8c8a0, 0xff3d9e, 0x2a6a8a], can: [0xc83a32, 0x2a6ad8, 0x2ac86a, 0xffd23d, 0xe8e8e8], drink: [0xff3d9e, 0x3df0ff, 0xffd23d, 0xf4f4f4], shaker: [0x1c1c22, 0xe8e8e8, 0xc83a32], suitcase: [0x1c1c22, 0x2a4a8a, 0xc83a32, 0x8a8a8a, 0x5a3a2a], tote: [0xd8c8a0, 0xf4f0e0, 0x2a2a30], book: [0xc83a32, 0x2a4a8a, 0x2a6a3a, 0xd8a028], surfboard: [0xf4f4f0, 0xffd23d, 0x3df0ff, 0xff7a5a, 0xc8e4f4], mat: [0x8a2ad8, 0x2ac86a, 0x3df0ff, 0xff3d9e] };

const _m = new THREE.Matrix4(), _o = new THREE.Matrix4(), _r = new THREE.Matrix4(), _c = new THREE.Color(), _sv = new THREE.Vector3(), _v = { x: 0, y: 0, z: 0 }, _v2 = { x: 0, y: 0, z: 0 };

export class PedProps {
  constructor(scene) {
    const q = G.quality, low = q.level === 0;
    this.cap = Math.max(60, Math.min(260, (q.maxChars || 110)));
    const mat = low ? new THREE.MeshLambertMaterial({ vertexColors: true }) : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.05, envMapIntensity: 0.4 });
    this.R = {}; this.list = [];
    for (const [id, d] of Object.entries(DEFS)) {
      const geo = mergeGeometries(d.parts.map((p) => part(...p))); geo.computeBoundingSphere();
      const n = id === 'umbShaft' || id === 'umbTop' || id === 'phone' || id === 'cup' ? this.cap : Math.min(this.cap, 60);
      const im = new THREE.InstancedMesh(geo, mat, n); im.count = 0; im.frustumCulled = false; im.castShadow = !!d.shadow && q.shadows; im.receiveShadow = false;
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      if (d.tint) { im.setColorAt(0, _c.set(0xffffff)); im.instanceColor.setUsage(THREE.DynamicDrawUsage); }
      scene.add(im);
      const r = { id, d, im, n: 0, cap: n, L: new THREE.Matrix4() }; this.R[id] = r; this.list.push(r);
    }
    // logos: curved decal strips on the torso, instanced, cell picked per instance
    this.atlas = drawAtlas();
    const lm = new THREE.MeshLambertMaterial({ map: this.atlas, transparent: true, alphaTest: 0.35, depthWrite: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    lm.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aCell;').replace('#include <uv_vertex>', '#include <uv_vertex>\n#ifdef USE_MAP\nvMapUv = vMapUv * vec2(0.25, 0.125) + aCell;\n#endif');
    };
    lm.customProgramCacheKey = () => 'pedlogo';
    const curved = (w, h, bend) => { const g = new THREE.PlaneGeometry(w, h, 6, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i); p.setZ(i, -bend * x * x); } g.computeVertexNormals(); return g; };
    const mk = (geo, n) => { const cell = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2); cell.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('aCell', cell); const im = new THREE.InstancedMesh(geo, lm, n); im.count = 0; im.frustumCulled = false; im.castShadow = false; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(im); return { im, cell, n: 0, cap: n }; };
    this.logoN = Math.min(this.cap, 160);
    this.logo = mk(curved(1, 0.5, 0.45), this.logoN);       // printed on cloth, about a hand span wide per unit
    this.flat = mk(new THREE.PlaneGeometry(1, 0.5), 60);     // placards, bag panels
    for (const r of this.list) r.L.identity();
    this.on = true;
  }
  _put(r, m, tint) {
    if (r.n >= r.cap) return;
    r.im.setMatrixAt(r.n, m); if (r.d.tint) r.im.setColorAt(r.n, _c.setHex(tint || 0xffffff)); r.n++;
  }
  _logo(L, m, cellId) { if (L.n >= L.cap || cellId === undefined) return; L.im.setMatrixAt(L.n, m); L.cell.setXY(L.n, (cellId % 4) * 0.25, 1 - (Math.floor(cellId / 4) + 1) * 0.125); L.n++; }
  // place prop r for character ch; returns false if the character was not posed this frame
  _place(r, ch, cx, cz) {
    const d = r.d;
    if (d.mode === 'hand') { const h = handFrame(ch, d.side); if (!h) return false; _m.fromArray(h); this._put(r, _m, ch._tint); return true; }
    if (d.mode === 'torso') { const t = torsoFrame(ch); if (!t) return false; _m.fromArray(t); this._put(r, _m, ch._tint); return true; }
    const h = ch.look.height || 1;
    if (d.mode === 'ground') { _o.makeRotationY(ch.yaw); _o.elements[12] = ch.x; _o.elements[13] = ch.y; _o.elements[14] = ch.z; this._put(r, _o, ch._tint); return true; }
    if (d.mode === 'up') { if (!handPoint(ch, d.side, _v)) return false; }
    else { if (!handPoint(ch, 0, _v) || !handPoint(ch, 1, _v2)) return false; _v.x = (_v.x + _v2.x) / 2; _v.y = (_v.y + _v2.y) / 2; _v.z = (_v.z + _v2.z) / 2; }
    _o.makeRotationY(ch.yaw); if (h !== 1) _o.scale(_sv.set(h, h, h));
    _o.elements[12] = _v.x; _o.elements[13] = _v.y; _o.elements[14] = _v.z;
    this._put(r, _o, ch._tint); return true;
  }
  // printed logo on the torso. side 1 = back, 0 = front
  _print(ch, id, back) {
    const t = torsoFrame(ch); if (!t) return; const cid = LOGOS[id]; if (cid === undefined) return;
    const lk = ch.look, bulk = lk.bulk || 1, fem = !!lk.female, dzs = 0.8 + 0.2 * bulk, bw = bulk * (fem ? 0.96 : 1);
    const jk = lk.jacket || 0, js = jk ? (lk.jacketStyle || (lk.tie ? 'suit' : 'jacket')) : '', closed = js === 'hoodie' || js === 'sweater';
    const zOff = (closed ? 0.01 : jk ? 0.022 : 0) + (lk.vest ? 0.03 : 0) + 0.004;
    _m.fromArray(t);
    if (back) {
      const z = -(0.112 * dzs * (closed ? 1.09 : 1) + zOff), y = 0.34, w = 0.27 * bw;
      _o.makeRotationY(Math.PI); _o.scale(_sv.set(w, w, w)); _o.elements[12] = 0; _o.elements[13] = y; _o.elements[14] = z;
    } else {
      const z = (fem ? 0.112 : 0.12) * dzs * (closed ? 1.09 : 1) + zOff, y = fem ? 0.42 : 0.38, w = 0.15 * bw;
      _o.makeScale(w, w, w); _o.elements[12] = (id === 'emsc' || id === 'tidesf' || id === 'hitch') ? 0.07 * bw : 0; _o.elements[13] = y; _o.elements[14] = z;
    }
    _r.multiplyMatrices(_m, _o); this._logo(this.logo, _r, cid);
  }
  update(dt, cam) {
    if (!this.on) return;
    for (const r of this.list) r.n = 0; this.logo.n = 0; this.flat.n = 0;
    const P = G.player, cx = cam.position.x, cz = cam.position.z, inside = P && P.interior;
    const L = G.peds ? G.peds.list : [];
    for (let i = 0; i < L.length; i++) {
      const p = L[i], ch = p.ch; if (!ch || !ch.visible || p.hidden || p.removed) continue;
      if (!ch.sockets || ch.sockets.frame !== G.frame) continue;
      if (inside && p.x < 3000) continue;
      const dx = ch.x - cx, dz = ch.z - cz, d2 = dx * dx + dz * dz;
      const dead = p.dead || ch.anim === 'dead' || ch.anim === 'ragdoll';
      const hold = dead ? null : ch.hold;
      if (hold) {
        const parts = HOLD_PARTS[hold];
        if (parts) for (let k = 0; k < parts.length; k++) { const r = this.R[parts[k]]; if (d2 > r.d.far * r.d.far) continue; this._place(r, ch, cx, cz); }
        if (hold === 'sign' && d2 < 4900 && ch._sign !== undefined && handPoint(ch, 0, _v) && handPoint(ch, 1, _v2)) { // the placard's message, front and back
          const h = ch.look.height || 1; _o.makeRotationY(ch.yaw); _o.scale(_sv.set(0.66 * h, 0.66 * h, 0.66 * h)); _o.elements[12] = (_v.x + _v2.x) / 2 + Math.sin(ch.yaw) * 0.012; _o.elements[13] = (_v.y + _v2.y) / 2 + 0.52 * h; _o.elements[14] = (_v.z + _v2.z) / 2 + Math.cos(ch.yaw) * 0.012;
          this._logo(this.flat, _o, LOGOS['sign' + (1 + (ch._sign & 3))]);
          _o.makeRotationY(ch.yaw + Math.PI); _o.scale(_sv.set(0.66 * h, 0.66 * h, 0.66 * h)); _o.elements[12] = (_v.x + _v2.x) / 2 - Math.sin(ch.yaw) * 0.012; _o.elements[13] = (_v.y + _v2.y) / 2 + 0.52 * h; _o.elements[14] = (_v.z + _v2.z) / 2 - Math.cos(ch.yaw) * 0.012;
          this._logo(this.flat, _o, LOGOS['sign' + (1 + (ch._sign & 3))]);
        }
      }
      const ex = ch.extra; if (ex && !dead) for (let k = 0; k < ex.length; k++) { const r = this.R[ex[k]]; if (!r || d2 > r.d.far * r.d.far) continue; this._place(r, ch, cx, cz); if (ex[k] === 'foodbag' && d2 < 1600 && torsoFrame(ch)) { _m.fromArray(torsoFrame(ch)); _o.makeRotationY(Math.PI); _o.scale(_sv.set(0.36, 0.36, 0.36)); _o.elements[12] = 0; _o.elements[13] = 0.27; _o.elements[14] = -0.423; _r.multiplyMatrices(_m, _o); this._logo(this.flat, _r, LOGOS.dashr); } }
      const pr = ch.look.print;
      if (pr && d2 < 1600 && !ch.look.bareChest) { if (pr.back) this._print(ch, pr.back, true); if (pr.front && d2 < 625) this._print(ch, pr.front, false); }
      if (ch.look.lanyard && d2 < 400 && !dead) this._print(ch, 'badge', false);
    }
    for (const r of this.list) { const im = r.im; im.count = r.n; im.visible = r.n > 0; if (r.n) { im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; } }
    for (const L2 of [this.logo, this.flat]) { L2.im.count = L2.n; L2.im.visible = L2.n > 0; if (L2.n) { L2.im.instanceMatrix.needsUpdate = true; L2.cell.needsUpdate = true; } }
  }
}
export function tintFor(hold) { const T = TINTS[HOLD_PARTS[hold] ? HOLD_PARTS[hold][HOLD_PARTS[hold].length - 1] : hold] || TINTS[hold]; return T ? T[Math.floor(Math.random() * T.length)] : 0xffffff; }
void groundHeight;
