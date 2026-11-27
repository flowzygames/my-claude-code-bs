// Procedural canvas textures — every surface in Port Valencia is painted at boot. No image assets.
import * as THREE from 'three';
import { RNG } from '../util.js';
import { ROAD_W } from './map.js';

export const TEX = {};
export const SIGN_UV = {};      // name -> {u0,v0,u1,v1}
export const GENERIC_SIGNS = [];
export const BILLBOARD_COUNT = 8;
let ANISO = 4, SIZE = 512;

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function tex(c, { repeat = true, srgb = true, mip = true } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = ANISO;
  t.generateMipmaps = mip;
  t.minFilter = mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  return t;
}
function speckle(ctx, w, h, n, r, a, light = true, dark = true) {
  for (let i = 0; i < n; i++) {
    const v = r.next();
    const l = (light && (!dark || v > 0.5));
    ctx.fillStyle = l ? `rgba(255,255,255,${a * r.next()})` : `rgba(0,0,0,${a * r.next()})`;
    const s = 1 + r.next() * 2;
    ctx.fillRect(r.next() * w, r.next() * h, s, s);
  }
}
function blotches(ctx, w, h, n, r, color, maxR, alpha) {
  for (let i = 0; i < n; i++) {
    const x = r.next() * w, y = r.next() * h, rad = maxR * (0.3 + r.next() * 0.7);
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
    g.addColorStop(0, color.replace('A', (alpha * (0.4 + r.next() * 0.6)).toFixed(3)));
    g.addColorStop(1, color.replace('A', '0'));
    ctx.fillStyle = g; ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    // wrap for tiling
    if (x < rad) { ctx.save(); ctx.translate(w, 0); ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2); ctx.restore(); }
  }
}
function cracks(ctx, w, h, n, r, color) {
  ctx.strokeStyle = color; ctx.lineWidth = 1;
  for (let i = 0; i < n; i++) {
    let x = r.next() * w, y = r.next() * h, a = r.next() * 6.28;
    ctx.beginPath(); ctx.moveTo(x, y);
    const steps = 6 + r.int(0, 14);
    for (let k = 0; k < steps; k++) { a += r.range(-0.7, 0.7); x += Math.cos(a) * 9; y += Math.sin(a) * 9; ctx.lineTo(x, y); }
    ctx.stroke();
  }
}

function asphaltBase(ctx, w, h, r, base = [44, 45, 48]) {
  ctx.fillStyle = `rgb(${base[0]},${base[1]},${base[2]})`; ctx.fillRect(0, 0, w, h);
  blotches(ctx, w, h, 26, r, 'rgba(0,0,0,A)', w * 0.22, 0.25);
  blotches(ctx, w, h, 16, r, 'rgba(120,120,125,A)', w * 0.18, 0.12);
  speckle(ctx, w, h, w * h / 28, r, 0.16);
  cracks(ctx, w, h, 5, r, 'rgba(10,10,12,0.5)');
}

function makeAsphalt() {
  const c = canvas(SIZE, SIZE), ctx = c.getContext('2d'), r = new RNG(11);
  asphaltBase(ctx, SIZE, SIZE, r);
  return tex(c);
}

// Road texture: u across the road (0 = left edge when travelling "up" the texture), v along 12m.
function makeRoadMid(cls) {
  const W = ROAD_W[cls], w = SIZE, h = SIZE / 2, ppm = w / W, r = new RNG(20 + cls);
  const c = canvas(w, h), ctx = c.getContext('2d');
  asphaltBase(ctx, w, h, r);
  const X = (m) => w / 2 + m * ppm;
  // tire wear in lanes
  const lanes = cls === 1 ? [1.75] : cls === 2 ? [1.7, 5.1] : [2.75, 6.25, 9.75];
  for (const l of lanes) for (const s of [-1, 1]) for (const tr of [-0.8, 0.8]) {
    const g = ctx.createLinearGradient(X(s * l + tr) - ppm * 0.5, 0, X(s * l + tr) + ppm * 0.5, 0);
    g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.5, 'rgba(0,0,0,0.16)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g; ctx.fillRect(X(s * l + tr) - ppm * 0.5, 0, ppm, h);
  }
  const line = (m, wd, color, dash) => {
    ctx.fillStyle = color;
    const px = Math.max(2, wd * ppm);
    if (dash) ctx.fillRect(X(m) - px / 2, h * 0.05, px, h * 0.28);
    else ctx.fillRect(X(m) - px / 2, 0, px, h);
  };
  const Y = 'rgba(214,170,48,0.92)', Wt = 'rgba(225,225,220,0.9)', Wd = 'rgba(215,215,210,0.55)';
  if (cls === 1) { line(-0.14, 0.11, Y); line(0.14, 0.11, Y); line(-3.55, 0.09, Wd); line(3.55, 0.09, Wd); }
  else if (cls === 2) { line(-0.16, 0.12, Y); line(0.16, 0.12, Y); line(-3.4, 0.13, Wt, true); line(3.4, 0.13, Wt, true); line(-6.85, 0.09, Wd); line(6.85, 0.09, Wd); }
  else {
    ctx.fillStyle = 'rgba(70,70,72,0.9)'; ctx.fillRect(X(-0.95), 0, 1.9 * ppm, h);
    line(-1.0, 0.13, Y); line(1.0, 0.13, Y);
    ctx.strokeStyle = Y; ctx.lineWidth = 2;
    for (let y = -h; y < h * 2; y += h / 4) { ctx.beginPath(); ctx.moveTo(X(-0.95), y); ctx.lineTo(X(0.95), y + 1.9 * ppm); ctx.stroke(); }
    line(-4.5, 0.14, Wt, true); line(4.5, 0.14, Wt, true); line(-8.0, 0.14, Wt, true); line(8.0, 0.14, Wt, true);
    line(-11.6, 0.14, Wt); line(11.6, 0.14, Wt);
  }
  // wear over paint
  speckle(ctx, w, h, w * h / 60, r, 0.22, false, true);
  return tex(c);
}

// Cap texture: last 9m before an intersection. v=0 (canvas bottom) is the intersection edge.
// u: 0 = left, 1 = right when facing the intersection (approach lanes are on the right half).
function makeRoadCap(cls) {
  const W = ROAD_W[cls], w = SIZE, h = SIZE / 2, ppm = w / W, ppmV = h / 9, r = new RNG(30 + cls);
  const c = canvas(w, h), ctx = c.getContext('2d');
  asphaltBase(ctx, w, h, r);
  const X = (m) => w / 2 + m * ppm, Yv = (m) => h - m * ppmV;
  const Yc = 'rgba(214,170,48,0.92)', Wt = 'rgba(228,228,222,0.92)';
  // centre line down to the stop line
  ctx.fillStyle = Yc;
  const cw = Math.max(2, 0.12 * ppm), off = cls === 3 ? 1.0 : 0.15;
  ctx.fillRect(X(-off) - cw / 2, 0, cw, Yv(4.6)); ctx.fillRect(X(off) - cw / 2, 0, cw, Yv(4.6));
  if (cls === 3) { ctx.fillStyle = 'rgba(70,70,72,0.9)'; ctx.fillRect(X(-0.95), 0, 1.9 * ppm, Yv(4.6)); ctx.fillStyle = Yc; ctx.fillRect(X(-1) - cw / 2, 0, cw, Yv(4.6)); ctx.fillRect(X(1) - cw / 2, 0, cw, Yv(4.6)); }
  // stop line across approach lanes (right half)
  ctx.fillStyle = Wt; ctx.fillRect(X(off), Yv(5.0), X(W / 2 - 0.4) - X(off), 0.45 * ppmV);
  // zebra crossing
  const zw = 0.55;
  for (let m = -W / 2 + 0.4; m < W / 2 - 0.4; m += zw * 2) ctx.fillRect(X(m), Yv(3.9), zw * ppm, 3.0 * ppmV);
  // turn arrows for multi-lane roads
  if (cls >= 2) {
    ctx.fillStyle = 'rgba(228,228,222,0.75)';
    const lanes = cls === 2 ? [1.7, 5.1] : [2.75, 6.25, 9.75];
    for (const l of lanes) { const x = X(l), y = Yv(7.6); ctx.beginPath(); ctx.moveTo(x, y - 14); ctx.lineTo(x - 7, y - 4); ctx.lineTo(x - 2, y - 4); ctx.lineTo(x - 2, y + 14); ctx.lineTo(x + 2, y + 14); ctx.lineTo(x + 2, y - 4); ctx.lineTo(x + 7, y - 4); ctx.closePath(); ctx.fill(); }
  }
  speckle(ctx, w, h, w * h / 50, r, 0.25, false, true);
  return tex(c, { repeat: false });
}

function makeSidewalk() {
  const c = canvas(SIZE, SIZE), ctx = c.getContext('2d'), r = new RNG(41), s = SIZE;
  ctx.fillStyle = 'rgb(150,149,144)'; ctx.fillRect(0, 0, s, s);
  blotches(ctx, s, s, 30, r, 'rgba(0,0,0,A)', s * 0.2, 0.12);
  blotches(ctx, s, s, 20, r, 'rgba(255,255,255,A)', s * 0.2, 0.1);
  speckle(ctx, s, s, s * s / 22, r, 0.12);
  ctx.strokeStyle = 'rgba(60,60,58,0.7)'; ctx.lineWidth = 2;
  for (let i = 0; i <= 2; i++) { ctx.beginPath(); ctx.moveTo(i * s / 2, 0); ctx.lineTo(i * s / 2, s); ctx.stroke(); ctx.beginPath(); ctx.moveTo(0, i * s / 2); ctx.lineTo(s, i * s / 2); ctx.stroke(); }
  for (let i = 0; i < 14; i++) { ctx.fillStyle = `rgba(30,30,30,${0.15 + r.next() * 0.25})`; ctx.beginPath(); ctx.arc(r.next() * s, r.next() * s, 1.5 + r.next() * 2.5, 0, 7); ctx.fill(); }
  cracks(ctx, s, s, 3, r, 'rgba(40,40,40,0.4)');
  return tex(c);
}

function makeNoiseTex(seed, base, opts = {}) {
  const s = opts.size || SIZE / 2, c = canvas(s, s), ctx = c.getContext('2d'), r = new RNG(seed);
  ctx.fillStyle = `rgb(${base[0]},${base[1]},${base[2]})`; ctx.fillRect(0, 0, s, s);
  blotches(ctx, s, s, opts.blot ?? 24, r, 'rgba(0,0,0,A)', s * 0.25, opts.dark ?? 0.15);
  blotches(ctx, s, s, opts.blot ?? 24, r, 'rgba(255,255,255,A)', s * 0.25, opts.light ?? 0.12);
  speckle(ctx, s, s, s * s / (opts.density || 14), r, opts.amp ?? 0.14);
  if (opts.draw) opts.draw(ctx, s, r);
  return tex(c);
}

// ---- building facades. Each returns {map, emissive}. Tile = cols x rows cells.
function facadePair(seed, cols, rows, paintCell, paintBase, litProb) {
  const s = SIZE, c = canvas(s, s), ctx = c.getContext('2d'), e = canvas(s / 2, s / 2), ectx = e.getContext('2d'), r = new RNG(seed);
  const cw = s / cols, ch = s / rows;
  ctx.fillStyle = '#ccc'; ctx.fillRect(0, 0, s, s);
  ectx.fillStyle = '#000'; ectx.fillRect(0, 0, s / 2, s / 2);
  if (paintBase) paintBase(ctx, s, r);
  ectx.save(); ectx.scale(0.5, 0.5);
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const lit = r.next() < litProb;
    ctx.save(); ctx.translate(i * cw, j * ch); ectx.save(); ectx.translate(i * cw, j * ch);
    paintCell(ctx, ectx, cw, ch, r, lit, i, j);
    ctx.restore(); ectx.restore();
  }
  ectx.restore();
  return { map: tex(c), emissive: tex(e) };
}
const LIT_COLORS = ['#ffd9a0', '#ffe6bd', '#fff2d8', '#e4ecff', '#ffcf8a', '#ffe9c4'];
function litFill(r) { return r.chance(0.08) ? '#9fc4ff' : r.pick(LIT_COLORS); }

function makeGlass() {
  return facadePair(101, 8, 8, (ctx, e, w, h, r, lit) => {
    const v = 150 + r.int(-14, 14);
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, `rgb(${v + 40},${v + 44},${v + 48})`); g.addColorStop(0.75, `rgb(${v - 10},${v - 6},${v})`);
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(60,64,70,0.9)'; ctx.fillRect(0, h * 0.8, w, h * 0.2); // spandrel
    ctx.fillStyle = 'rgba(25,27,30,0.95)'; ctx.fillRect(0, 0, 2, h); ctx.fillRect(0, h - 2, w, 2);
    ctx.fillStyle = 'rgba(255,255,255,0.10)'; ctx.fillRect(3, 2, w * 0.3, h * 0.76);
    if (lit) { e.globalAlpha = 0.55 + r.next() * 0.45; e.fillStyle = litFill(r); e.fillRect(3, 2, w - 4, h * 0.76); e.globalAlpha = 1; if (r.chance(0.4)) { e.fillStyle = 'rgba(0,0,0,0.45)'; e.fillRect(3, 2, (w - 4) * r.range(0.2, 0.6), h * 0.76); } }
  }, null, 0.34);
}
function makeOffice() {
  return facadePair(102, 8, 8, (ctx, e, w, h, r, lit) => {
    ctx.fillStyle = `rgb(${205 + r.int(-6, 6)},${205 + r.int(-6, 6)},${203 + r.int(-6, 6)})`; ctx.fillRect(0, 0, w, h);
    const wy = h * 0.22, wh = h * 0.5;
    const g = ctx.createLinearGradient(0, wy, 0, wy + wh); g.addColorStop(0, 'rgb(88,104,122)'); g.addColorStop(1, 'rgb(40,48,58)');
    ctx.fillStyle = g; ctx.fillRect(3, wy, w - 6, wh);
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(0, wy + wh, w, 3);
    ctx.fillStyle = 'rgba(0,0,0,0.12)'; ctx.fillRect(0, h - 2, w, 2);
    if (lit) { e.globalAlpha = 0.5 + r.next() * 0.5; e.fillStyle = r.chance(0.6) ? '#eef3ff' : litFill(r); e.fillRect(3, wy, w - 6, wh); e.globalAlpha = 1; }
  }, (ctx, s, r) => { }, 0.26);
}
function makeApartment() {
  return facadePair(103, 8, 8, (ctx, e, w, h, r, lit, i) => {
    ctx.fillStyle = `rgb(${212 + r.int(-5, 5)},${210 + r.int(-5, 5)},${206 + r.int(-5, 5)})`; ctx.fillRect(0, 0, w, h);
    const wx = w * 0.22, wy = h * 0.2, ww = w * 0.56, wh = h * 0.52;
    ctx.fillStyle = 'rgb(236,236,232)'; ctx.fillRect(wx - 2, wy - 2, ww + 4, wh + 4);
    const g = ctx.createLinearGradient(0, wy, 0, wy + wh); g.addColorStop(0, 'rgb(84,98,118)'); g.addColorStop(1, 'rgb(38,44,56)');
    ctx.fillStyle = g; ctx.fillRect(wx, wy, ww, wh);
    ctx.fillStyle = 'rgb(236,236,232)'; ctx.fillRect(wx + ww / 2 - 1, wy, 2, wh);
    if (r.chance(0.35)) { ctx.fillStyle = 'rgba(220,210,190,0.55)'; ctx.fillRect(wx, wy, ww * r.range(0.25, 0.5), wh); }
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(wx - 3, wy + wh + 2, ww + 6, 3);
    if (i % 4 === 1) { ctx.strokeStyle = 'rgba(40,40,44,0.9)'; ctx.lineWidth = 1.5; ctx.strokeRect(wx - 6, wy + wh * 0.55, ww + 12, wh * 0.5); for (let k = 0; k < 6; k++) { ctx.beginPath(); ctx.moveTo(wx - 6 + k * (ww + 12) / 5, wy + wh * 0.55); ctx.lineTo(wx - 6 + k * (ww + 12) / 5, wy + wh * 1.05); ctx.stroke(); } }
    else if (r.chance(0.18)) { ctx.fillStyle = 'rgb(180,182,186)'; ctx.fillRect(wx + ww * 0.25, wy + wh + 5, ww * 0.5, h * 0.11); }
    ctx.fillStyle = 'rgba(0,0,0,0.10)'; ctx.fillRect(0, h - 2, w, 2);
    if (lit) { e.globalAlpha = 0.6 + r.next() * 0.4; e.fillStyle = litFill(r); e.fillRect(wx, wy, ww, wh); e.globalAlpha = 1; e.fillStyle = 'rgba(0,0,0,0.5)'; e.fillRect(wx + ww / 2 - 1, wy, 2, wh); if (r.chance(0.3)) e.fillRect(wx, wy, ww * 0.4, wh); }
  }, null, 0.42);
}
function brickBase(ctx, s, r, dirty) {
  ctx.fillStyle = 'rgb(196,186,180)'; ctx.fillRect(0, 0, s, s);
  const bh = s / 64, bw = s / 24;
  for (let y = 0; y < 64; y++) for (let x = -1; x < 25; x++) {
    const v = 180 + r.int(-28, 26);
    ctx.fillStyle = `rgb(${v},${v - 8},${v - 14})`;
    ctx.fillRect(x * bw + (y % 2) * bw / 2 + 1, y * bh + 1, bw - 1.5, bh - 1.5);
  }
  if (dirty) {
    blotches(ctx, s, s, 40, r, 'rgba(20,16,12,A)', s * 0.2, 0.35);
    for (let i = 0; i < 30; i++) { const x = r.next() * s; const g = ctx.createLinearGradient(0, 0, 0, s * r.range(0.2, 0.6)); g.addColorStop(0, 'rgba(15,12,10,0.35)'); g.addColorStop(1, 'rgba(15,12,10,0)'); ctx.fillStyle = g; ctx.fillRect(x, 0, 3 + r.next() * 8, s * 0.6); }
  }
}
function makeBrick(dirty) {
  return facadePair(dirty ? 105 : 104, 8, 8, (ctx, e, w, h, r, lit) => {
    const wx = w * 0.25, wy = h * 0.2, ww = w * 0.5, wh = h * 0.55;
    ctx.fillStyle = 'rgb(214,208,198)'; ctx.fillRect(wx - 3, wy - 5, ww + 6, 5); ctx.fillRect(wx - 4, wy + wh, ww + 8, 4);
    const boarded = dirty && r.chance(0.22), broken = dirty && !boarded && r.chance(0.12);
    if (boarded) {
      ctx.fillStyle = 'rgb(120,96,70)'; ctx.fillRect(wx, wy, ww, wh);
      ctx.strokeStyle = 'rgba(40,28,18,0.8)'; for (let k = 1; k < 5; k++) { ctx.beginPath(); ctx.moveTo(wx, wy + k * wh / 5); ctx.lineTo(wx + ww, wy + k * wh / 5 + r.range(-2, 2)); ctx.stroke(); }
    } else {
      const g = ctx.createLinearGradient(0, wy, 0, wy + wh); g.addColorStop(0, 'rgb(70,82,98)'); g.addColorStop(1, 'rgb(30,35,44)');
      ctx.fillStyle = broken ? 'rgb(14,14,16)' : g; ctx.fillRect(wx, wy, ww, wh);
      ctx.fillStyle = 'rgb(200,196,188)'; ctx.fillRect(wx, wy + wh * 0.48, ww, 2); ctx.fillRect(wx + ww / 2 - 1, wy, 2, wh);
      if (lit && !broken) { e.globalAlpha = 0.5 + r.next() * 0.5; e.fillStyle = litFill(r); e.fillRect(wx, wy, ww, wh); e.globalAlpha = 1; e.fillStyle = 'rgba(0,0,0,0.5)'; e.fillRect(wx, wy + wh * 0.48, ww, 2); if (r.chance(0.35)) e.fillRect(wx, wy, ww, wh * 0.45); }
    }
  }, (ctx, s, r) => brickBase(ctx, s, r, dirty), dirty ? 0.24 : 0.4);
}
function makeIndustrial() {
  return facadePair(106, 4, 4, (ctx, e, w, h, r, lit, i, j) => {
    if (j % 4 !== 1) return;
    const wx = w * 0.12, wy = h * 0.25, ww = w * 0.76, wh = h * 0.4;
    ctx.fillStyle = 'rgb(60,66,70)'; ctx.fillRect(wx - 2, wy - 2, ww + 4, wh + 4);
    for (let a = 0; a < 4; a++) for (let b = 0; b < 2; b++) { const v = 70 + r.int(-20, 40); ctx.fillStyle = `rgb(${v},${v + 8},${v + 14})`; ctx.fillRect(wx + a * ww / 4 + 1, wy + b * wh / 2 + 1, ww / 4 - 2, wh / 2 - 2); }
    if (lit) { e.globalAlpha = 0.5; e.fillStyle = '#e8f0d8'; e.fillRect(wx, wy, ww, wh); e.globalAlpha = 1; }
  }, (ctx, s, r) => {
    ctx.fillStyle = 'rgb(190,192,194)'; ctx.fillRect(0, 0, s, s);
    for (let x = 0; x < s; x += 8) { ctx.fillStyle = 'rgba(0,0,0,0.16)'; ctx.fillRect(x, 0, 3, s); ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fillRect(x + 4, 0, 2, s); }
    for (let y = 0; y < s; y += s / 4) { ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fillRect(0, y, s, 2); }
    for (let i = 0; i < 40; i++) { const x = r.next() * s, y = r.next() * s; const g = ctx.createLinearGradient(0, y, 0, y + s * 0.2); g.addColorStop(0, 'rgba(110,60,25,0.4)'); g.addColorStop(1, 'rgba(110,60,25,0)'); ctx.fillStyle = g; ctx.fillRect(x, y, 2 + r.next() * 5, s * 0.2); }
    blotches(ctx, s, s, 20, r, 'rgba(0,0,0,A)', s * 0.2, 0.2);
  }, 0.5);
}
function makeHouse() {
  return facadePair(107, 4, 2, (ctx, e, w, h, r, lit, i, j) => {
    const wx = w * 0.3, wy = h * 0.28, ww = w * 0.4, wh = h * 0.42;
    ctx.fillStyle = 'rgb(245,245,240)'; ctx.fillRect(wx - 3, wy - 3, ww + 6, wh + 6);
    const g = ctx.createLinearGradient(0, wy, 0, wy + wh); g.addColorStop(0, 'rgb(84,98,118)'); g.addColorStop(1, 'rgb(40,46,58)');
    ctx.fillStyle = g; ctx.fillRect(wx, wy, ww, wh);
    ctx.fillStyle = 'rgb(245,245,240)'; ctx.fillRect(wx + ww / 2 - 1, wy, 2, wh); ctx.fillRect(wx, wy + wh / 2 - 1, ww, 2);
    ctx.fillStyle = 'rgba(70,80,90,0.9)'; ctx.fillRect(wx - w * 0.1, wy, w * 0.08, wh); ctx.fillRect(wx + ww + w * 0.02, wy, w * 0.08, wh);
    if (lit) { e.globalAlpha = 0.6 + r.next() * 0.4; e.fillStyle = litFill(r); e.fillRect(wx, wy, ww, wh); e.globalAlpha = 1; e.fillStyle = 'rgba(0,0,0,0.5)'; e.fillRect(wx + ww / 2 - 1, wy, 2, wh); e.fillRect(wx, wy + wh / 2 - 1, ww, 2); }
  }, (ctx, s, r) => {
    ctx.fillStyle = 'rgb(214,212,206)'; ctx.fillRect(0, 0, s, s);
    for (let y = 0; y < s; y += s / 28) { ctx.fillStyle = 'rgba(0,0,0,0.14)'; ctx.fillRect(0, y, s, 2); ctx.fillStyle = 'rgba(255,255,255,0.2)'; ctx.fillRect(0, y + 2, s, 1); }
    speckle(ctx, s, s, s * s / 40, r, 0.08);
  }, 0.5);
}
// Storefront tile: 16m x 4.2m -> two shops
function makeStorefront() {
  const s = SIZE, c = canvas(s, s / 2), ctx = c.getContext('2d'), e = canvas(s / 2, s / 4), ectx = e.getContext('2d'), r = new RNG(108);
  const H = s / 2;
  ctx.fillStyle = 'rgb(70,70,74)'; ctx.fillRect(0, 0, s, H);
  ectx.fillStyle = '#000'; ectx.fillRect(0, 0, s / 2, s / 4); ectx.scale(0.5, 0.5);
  for (let k = 0; k < 4; k++) {
    const x0 = k * s / 4, w = s / 4;
    ctx.fillStyle = 'rgb(205,203,198)'; ctx.fillRect(x0, 0, w, H * 0.2); // transom / sign band
    ctx.fillStyle = 'rgb(52,52,56)'; ctx.fillRect(x0, H * 0.2, w, H * 0.8);
    // window
    const door = k % 2 === 1;
    const wx = x0 + w * 0.06, wy = H * 0.26, ww = w * (door ? 0.52 : 0.88), wh = H * 0.56;
    const g = ctx.createLinearGradient(0, wy, 0, wy + wh); g.addColorStop(0, 'rgb(96,112,128)'); g.addColorStop(1, 'rgb(34,40,48)');
    ctx.fillStyle = g; ctx.fillRect(wx, wy, ww, wh);
    ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.beginPath(); ctx.moveTo(wx, wy + wh); ctx.lineTo(wx + ww * 0.3, wy); ctx.lineTo(wx + ww * 0.5, wy); ctx.lineTo(wx + ww * 0.2, wy + wh); ctx.fill();
    // displays
    for (let d = 0; d < 4; d++) { ctx.fillStyle = `hsla(${r.int(0, 360)},45%,55%,0.5)`; ctx.fillRect(wx + 6 + d * ww / 4, wy + wh * 0.55, ww / 6, wh * 0.4); }
    ectx.globalAlpha = 0.75; ectx.fillStyle = r.pick(['#fff0d0', '#eaf2ff', '#ffe0b0']); ectx.fillRect(wx, wy, ww, wh); ectx.globalAlpha = 1;
    for (let d = 0; d < 4; d++) { ectx.fillStyle = 'rgba(0,0,0,0.35)'; ectx.fillRect(wx + 6 + d * ww / 4, wy + wh * 0.55, ww / 6, wh * 0.4); }
    if (door) {
      const dx = x0 + w * 0.64, dw = w * 0.28, dy = H * 0.24, dh = H * 0.76;
      ctx.fillStyle = 'rgb(28,30,34)'; ctx.fillRect(dx - 3, dy - 3, dw + 6, dh + 3);
      const g2 = ctx.createLinearGradient(0, dy, 0, dy + dh); g2.addColorStop(0, 'rgb(90,104,118)'); g2.addColorStop(1, 'rgb(40,46,54)');
      ctx.fillStyle = g2; ctx.fillRect(dx, dy, dw, dh - 4);
      ctx.fillStyle = 'rgb(200,200,200)'; ctx.fillRect(dx + dw * 0.8, dy + dh * 0.5, 4, 14);
      ectx.globalAlpha = 0.5; ectx.fillStyle = '#fff0d0'; ectx.fillRect(dx, dy, dw, dh - 4); ectx.globalAlpha = 1;
    }
    ctx.fillStyle = 'rgb(40,40,44)'; ctx.fillRect(x0, H * 0.86, w, H * 0.14);
    ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(x0, 0, 2, H);
  }
  return { map: tex(c), emissive: tex(e) };
}

// ---- signs atlas (4 x 16 cells, each 4:1)
const SIGN_STYLES = [
  ['#ff3d6e', '#1a0812'], ['#3df0ff', '#06141c'], ['#ffd23d', '#1a1404'], ['#7dff6a', '#07160a'], ['#ff8a3d', '#1c0e04'],
  ['#c98bff', '#12081c'], ['#ffffff', '#101014'], ['#ff5a4a', '#f2ead8'], ['#1a3a6a', '#e8e4d8'], ['#fff3d0', '#7a1c1c'],
];
function makeSigns(names) {
  const W = 2048, H = 2048, cw = 384, ch = 96, c = canvas(W, H), ctx = c.getContext('2d'), r = new RNG(77);
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  const fonts = ['"Bebas Neue","Arial Narrow",Impact,sans-serif', 'Georgia,"Times New Roman",serif', '"Trebuchet MS",Verdana,sans-serif', '"Courier New",monospace', 'Impact,"Arial Black",sans-serif'];
  names.forEach((n, idx) => {
    if (idx >= 105) return;
    const col = idx % 5, row = Math.floor(idx / 5), x = col * cw, y = row * ch;
    const name = n.name, st = n.style || r.pick(SIGN_STYLES);
    ctx.save(); ctx.beginPath(); ctx.rect(x, y, cw, ch); ctx.clip();
    ctx.fillStyle = st[1]; ctx.fillRect(x, y, cw, ch);
    ctx.strokeStyle = st[0]; ctx.globalAlpha = 0.55; ctx.lineWidth = 3; ctx.strokeRect(x + 6, y + 6, cw - 12, ch - 12); ctx.globalAlpha = 1;
    let fs = 60; const font = n.font ?? r.pick(fonts);
    ctx.font = `bold ${fs}px ${font}`;
    while (ctx.measureText(name).width > cw - 36 && fs > 16) { fs -= 4; ctx.font = `bold ${fs}px ${font}`; }
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.shadowColor = st[0]; ctx.shadowBlur = 18; ctx.fillStyle = st[0];
    ctx.fillText(name, x + cw / 2, y + ch / 2 + 3); ctx.shadowBlur = 5; ctx.fillText(name, x + cw / 2, y + ch / 2 + 3);
    ctx.restore();
    SIGN_UV[name] = { u0: x / W, u1: (x + cw) / W, v0: 1 - (y + ch) / H, v1: 1 - y / H };
  });
  return tex(c, { repeat: false });
}

function makeBillboards() {
  const W = 1024, H = 1024, cw = 512, ch = 256, c = canvas(W, H), ctx = c.getContext('2d');
  const cell = (i) => ({ x: (i % 2) * cw, y: Math.floor(i / 2) * ch });
  const title = (t, x, y, size, color, font = '"Bebas Neue",Impact,"Arial Narrow",sans-serif', align = 'left') => { ctx.font = `bold ${size}px ${font}`; ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = 'alphabetic'; ctx.fillText(t, x, y); };
  const grad = (x, y, a, b) => { const g = ctx.createLinearGradient(x, y, x + cw, y + ch); g.addColorStop(0, a); g.addColorStop(1, b); ctx.fillStyle = g; ctx.fillRect(x, y, cw, ch); };
  const clip = (i, fn) => { const { x, y } = cell(i); ctx.save(); ctx.beginPath(); ctx.rect(x, y, cw, ch); ctx.clip(); fn(x, y); ctx.restore(); };
  clip(0, (x, y) => { // Aldane campaign
    grad(x, y, '#0d2a52', '#1a4c8a');
    ctx.fillStyle = '#c8322e'; ctx.fillRect(x, y + ch - 46, cw, 46);
    ctx.fillStyle = '#e8d2b8'; ctx.beginPath(); ctx.arc(x + 90, y + 98, 44, 0, 7); ctx.fill();
    ctx.fillStyle = '#5a5f6a'; ctx.beginPath(); ctx.arc(x + 90, y + 76, 46, Math.PI, 0); ctx.fill();
    ctx.fillStyle = '#18243a'; ctx.beginPath(); ctx.moveTo(x + 10, y + ch - 46); ctx.quadraticCurveTo(x + 90, y + 110, x + 170, y + ch - 46); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(x + 78, y + 150); ctx.lineTo(x + 102, y + 150); ctx.lineTo(x + 90, y + 190); ctx.fill();
    title('ALDANE', x + 196, y + 104, 96, '#fff'); title('FOR GOVERNOR', x + 198, y + 150, 46, '#ffd23d');
    title('A CLEANER VALENCIA', x + cw / 2, y + ch - 12, 34, '#fff', undefined, 'center');
  });
  clip(1, (x, y) => { // Meridian
    grad(x, y, '#0a0c10', '#1c2430');
    ctx.strokeStyle = '#d8b46a'; ctx.lineWidth = 3;
    for (let k = 0; k < 5; k++) { ctx.beginPath(); ctx.moveTo(x + 60 + k * 22, y + ch - 30); ctx.lineTo(x + 60 + k * 22, y + 120 - k * 20 + (k > 2 ? (k - 2) * 44 : 0)); ctx.stroke(); }
    title('MERIDIAN', x + 196, y + 120, 92, '#d8b46a'); title('BUILDING TOMORROW. TODAY.', x + 198, y + 160, 30, '#cfd6e0');
    title('MERIDIAN HOLDINGS GROUP', x + 198, y + 214, 22, '#7a8698');
  });
  clip(2, (x, y) => { // Volt cola
    grad(x, y, '#ffcf1a', '#ff7a1a');
    ctx.fillStyle = '#161616'; ctx.beginPath(); ctx.moveTo(x + 120, y + 20); ctx.lineTo(x + 60, y + 140); ctx.lineTo(x + 110, y + 140); ctx.lineTo(x + 70, y + 240); ctx.lineTo(x + 170, y + 110); ctx.lineTo(x + 120, y + 110); ctx.lineTo(x + 160, y + 20); ctx.fill();
    title('VOLT', x + 200, y + 140, 150, '#161616', 'Impact,"Arial Black",sans-serif'); title('COLA  ·  FEEL THE SURGE', x + 204, y + 196, 34, '#161616');
  });
  clip(3, (x, y) => { // Apex Motors
    grad(x, y, '#101114', '#3a0d0d');
    ctx.fillStyle = '#e32828'; ctx.beginPath(); ctx.moveTo(x + 30, y + 190); ctx.lineTo(x + 90, y + 150); ctx.lineTo(x + 190, y + 136); ctx.lineTo(x + 260, y + 150); ctx.lineTo(x + 330, y + 160); ctx.lineTo(x + 340, y + 190); ctx.fill();
    ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(x + 100, y + 192, 22, 0, 7); ctx.arc(x + 280, y + 192, 22, 0, 7); ctx.fill();
    title('APEX MOTORS', x + cw - 20, y + 84, 76, '#fff', undefined, 'right'); title('ZERO TO LEGEND', x + cw - 22, y + 124, 34, '#e32828', undefined, 'right');
    title('STERLING AVE · MIDTOWN', x + cw - 22, y + 234, 22, '#9aa', undefined, 'right');
  });
  clip(4, (x, y) => { // Elysium
    grad(x, y, '#1a0630', '#ff2d78');
    for (let k = 0; k < 40; k++) { ctx.fillStyle = `rgba(255,255,255,${Math.random() * 0.5})`; ctx.fillRect(x + Math.random() * cw, y + Math.random() * ch, 2, 2); }
    title('CLUB ELYSIUM', x + cw / 2, y + 130, 104, '#fff', undefined, 'center'); title('HEAVEN IS OPEN LATE', x + cw / 2, y + 180, 38, '#ffd6ea', undefined, 'center');
    title('OCEAN DRIVE · AZURE BEACH', x + cw / 2, y + 226, 22, '#ffd6ea', undefined, 'center');
  });
  clip(5, (x, y) => { // PVX
    grad(x, y, '#6ec3ff', '#dff3ff');
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(x + 40, y + 150); ctx.lineTo(x + 260, y + 90); ctx.lineTo(x + 300, y + 96); ctx.lineTo(x + 150, y + 160); ctx.fill();
    ctx.beginPath(); ctx.moveTo(x + 150, y + 124); ctx.lineTo(x + 120, y + 60); ctx.lineTo(x + 146, y + 60); ctx.lineTo(x + 200, y + 110); ctx.fill();
    title('FLY CALLOWAY', x + cw - 20, y + 190, 72, '#0d3a6a', undefined, 'right'); title('PORT VALENCIA INTERNATIONAL · PVX', x + cw - 22, y + 228, 24, '#0d3a6a', undefined, 'right');
  });
  clip(6, (x, y) => { // Ledger
    ctx.fillStyle = '#efe9da'; ctx.fillRect(x, y, cw, ch);
    title('The Valencia Ledger', x + cw / 2, y + 110, 60, '#16161a', 'Georgia,"Times New Roman",serif', 'center');
    ctx.fillStyle = '#16161a'; ctx.fillRect(x + 40, y + 130, cw - 80, 3);
    title('THE TRUTH. DAILY.', x + cw / 2, y + 180, 40, '#a8231c', undefined, 'center');
    title('"Who watches City Hall? We do."', x + cw / 2, y + 222, 24, '#444', 'Georgia,serif', 'center');
  });
  clip(7, (x, y) => { // Harbor Renewal
    grad(x, y, '#0c3a3a', '#14806a');
    ctx.fillStyle = 'rgba(255,255,255,0.14)'; for (let k = 0; k < 9; k++) ctx.fillRect(x + 20 + k * 30, y + ch - 40 - (k * 37 % 90), 22, 40 + (k * 37 % 90));
    title('HARBOR RENEWAL', x + cw - 20, y + 96, 72, '#fff', undefined, 'right'); title('PROJECT', x + cw - 20, y + 150, 60, '#9ff0d0', undefined, 'right');
    title('COMING 2027 · A MERIDIAN–CITY PARTNERSHIP', x + cw - 22, y + 196, 21, '#d0efe6', undefined, 'right');
    title('"Progress has a price."', x + cw - 22, y + 232, 22, '#9ff0d0', 'Georgia,serif', 'right');
  });
  return tex(c, { repeat: false });
}

function makeGraffiti() {
  const W = 1024, H = 512, c = canvas(W, H), ctx = c.getContext('2d'), r = new RNG(9);
  const tags = ['NRW', 'VLNC', 'SAINT LIES', 'K9', 'NO KINGS', 'DANNY WAS HERE', '13TH', 'RUST'];
  const cols = ['#ff3d6e', '#3df0ff', '#ffd23d', '#7dff6a', '#ffffff', '#ff8a3d', '#c98bff', '#e8e8e8'];
  tags.forEach((t, i) => {
    const x = (i % 4) * 256, y = Math.floor(i / 4) * 256;
    ctx.save(); ctx.translate(x + 128, y + 128); ctx.rotate(r.range(-0.18, 0.18));
    let fs = 90; ctx.font = `italic bold ${fs}px "Trebuchet MS",Impact,sans-serif`;
    while (ctx.measureText(t).width > 230) { fs -= 4; ctx.font = `italic bold ${fs}px "Trebuchet MS",Impact,sans-serif`; }
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(0,0,0,0.85)'; ctx.lineWidth = 12; ctx.strokeText(t, 0, 0);
    ctx.fillStyle = cols[i]; ctx.fillText(t, 0, 0);
    ctx.strokeStyle = 'rgba(255,255,255,0.6)'; ctx.lineWidth = 2; ctx.strokeText(t, -2, -2);
    for (let k = 0; k < 5; k++) { ctx.fillStyle = cols[i]; ctx.globalAlpha = 0.7; ctx.fillRect(r.range(-100, 100), fs * 0.3, 3, r.range(10, 50)); }
    ctx.restore();
  });
  return tex(c, { repeat: false });
}

function radial(size, stops) {
  const c = canvas(size, size), ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [o, col] of stops) g.addColorStop(o, col);
  ctx.fillStyle = g; ctx.fillRect(0, 0, size, size);
  return tex(c, { repeat: false });
}
function makeSmoke() {
  const s = 128, c = canvas(s, s), ctx = c.getContext('2d'), r = new RNG(5);
  for (let i = 0; i < 26; i++) {
    const x = s / 2 + r.range(-26, 26), y = s / 2 + r.range(-26, 26), rad = r.range(14, 34);
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad); g.addColorStop(0, 'rgba(255,255,255,0.22)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, s, s);
  }
  return tex(c, { repeat: false });
}

export function initTextures(renderer, quality) {
  ANISO = Math.min(quality.aniso, renderer.capabilities.getMaxAnisotropy());
  SIZE = quality.tex;
  TEX.asphalt = makeAsphalt();
  TEX.roadMid = [null, makeRoadMid(1), makeRoadMid(2), makeRoadMid(3)];
  TEX.roadCap = [null, makeRoadCap(1), makeRoadCap(2), makeRoadCap(3)];
  TEX.sidewalk = makeSidewalk();
  TEX.glass = makeGlass(); TEX.office = makeOffice(); TEX.apartment = makeApartment();
  TEX.brick = makeBrick(false); TEX.oldbrick = makeBrick(true); TEX.industrial = makeIndustrial();
  TEX.house = makeHouse(); TEX.storefront = makeStorefront();
  TEX.roof = makeNoiseTex(50, [150, 150, 148], { amp: 0.25, density: 8 });
  TEX.concrete = makeNoiseTex(51, [200, 200, 198], { amp: 0.1, draw: (ctx, s) => { ctx.strokeStyle = 'rgba(0,0,0,0.18)'; ctx.lineWidth = 1.5; ctx.strokeRect(0, 0, s, s); ctx.beginPath(); ctx.moveTo(0, s / 2); ctx.lineTo(s, s / 2); ctx.stroke(); } });
  TEX.metal = makeNoiseTex(52, [210, 210, 210], { amp: 0.06, draw: (ctx, s, r) => { for (let x = 0; x < s; x += s / 16) { ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.fillRect(x, 0, s / 48, s); ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fillRect(x + s / 32, 0, s / 64, s); } for (let i = 0; i < 12; i++) { ctx.fillStyle = 'rgba(90,50,20,0.25)'; ctx.fillRect(r.next() * s, r.next() * s, 2 + r.next() * 4, 10 + r.next() * 40); } } });
  TEX.grass = makeNoiseTex(53, [88, 122, 62], { amp: 0.22, density: 5, dark: 0.22, light: 0.14, draw: (ctx, s, r) => { for (let i = 0; i < 900; i++) { ctx.strokeStyle = `rgba(${40 + r.int(0, 70)},${90 + r.int(0, 70)},${30 + r.int(0, 30)},0.5)`; const x = r.next() * s, y = r.next() * s; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + r.range(-2, 2), y - r.range(2, 6)); ctx.stroke(); } } });
  TEX.sand = makeNoiseTex(54, [222, 204, 160], { amp: 0.1, density: 6, draw: (ctx, s, r) => { ctx.strokeStyle = 'rgba(150,130,90,0.15)'; ctx.lineWidth = 2; for (let y = 0; y < s; y += 14) { ctx.beginPath(); for (let x = 0; x <= s; x += 8) ctx.lineTo(x, y + Math.sin(x * 0.05 + y) * 3); ctx.stroke(); } } });
  TEX.dirt = makeNoiseTex(55, [128, 108, 84], { amp: 0.2, density: 6, dark: 0.25 });
  TEX.wood = makeNoiseTex(56, [150, 118, 84], { amp: 0.1, draw: (ctx, s, r) => { for (let x = 0; x < s; x += s / 8) { ctx.fillStyle = `rgba(0,0,0,${0.05 + r.next() * 0.15})`; ctx.fillRect(x, 0, s / 8, s); ctx.fillStyle = 'rgba(30,20,10,0.7)'; ctx.fillRect(x, 0, 2, s); } for (let i = 0; i < 200; i++) { ctx.fillStyle = 'rgba(60,40,20,0.2)'; ctx.fillRect(r.next() * s, r.next() * s, 1, 10 + r.next() * 30); } } });
  TEX.tarmac = makeNoiseTex(57, [72, 74, 78], { amp: 0.14, draw: (ctx, s) => { ctx.strokeStyle = 'rgba(20,20,22,0.6)'; ctx.lineWidth = 2; ctx.strokeRect(0, 0, s, s); } });
  TEX.storeSigns = null;
  TEX.billboards = makeBillboards();
  TEX.graffiti = makeGraffiti();
  TEX.glow = radial(64, [[0, 'rgba(255,255,255,1)'], [0.25, 'rgba(255,255,255,0.55)'], [0.6, 'rgba(255,255,255,0.12)'], [1, 'rgba(255,255,255,0)']]);
  TEX.soft = radial(64, [[0, 'rgba(255,255,255,0.9)'], [0.5, 'rgba(255,255,255,0.35)'], [1, 'rgba(255,255,255,0)']]);
  TEX.blob = radial(64, [[0, 'rgba(0,0,0,0.75)'], [0.55, 'rgba(0,0,0,0.45)'], [1, 'rgba(0,0,0,0)']]);
  TEX.smoke = makeSmoke();
}

export function buildSignAtlas(poiNames) {
  const generic = ['LUCKY 8 LIQUOR', 'PAWN & LOAN', 'EL REY TACOS', 'NAILS', 'CHECK CASHING', 'BODEGA', 'LAVANDERIA', 'GOLDEN WOK', 'BARBER', 'VINYL VAULT', 'MOTEL', 'FARMACIA', 'TATTOO', 'BAIL BONDS', "BIG TONY'S PIZZA", 'CAFE AURA', 'SUSHI KO', 'BANK OF VALENCIA', 'HOTEL MIRAMAR', 'IRON TEMPLE GYM', 'ORBIT ARCADE', 'BOOKS', 'FLORIST', 'ELECTRONICS', 'HARDWARE', 'DONUTS', 'BAYSIDE BAGELS', 'PHO SAIGON', 'CASH 4 GOLD', 'DISCOUNT TIRES', 'MINI MART', 'CELL REPAIR', 'FISH MARKET', 'DELI', 'ESPRESSO', 'COCKTAILS', 'CINEMA'];
  const list = poiNames.map((n) => ({ name: n })).concat(generic.map((n) => ({ name: n })));
  // fixed looks for story locations
  const fix = { "ROSA'S DINER": ['#ff5a4a', '#f2ead8'], 'CLUB ELYSIUM': ['#ff3df0', '#12041c'], 'CROSS AUTO': ['#ffd23d', '#12233a'], 'MERIDIAN': ['#d8b46a', '#0a0c10'], 'QUIKSTOP 24/7': ['#ffffff', '#1a7a44'], 'IRON SIGHTS': ['#ffb03d', '#161412'], 'APEX MOTORS': ['#ff3838', '#0c0c0e'], 'WRENCH WORKS': ['#ff8a3d', '#16100a'], 'NEON LOTUS': ['#3df0ff', '#1a0624'], 'THE RUSTY ANCHOR': ['#ffc98a', '#1c1008'] };
  for (const l of list) { if (fix[l.name]) { l.style = fix[l.name]; l.font = '"Bebas Neue","Arial Narrow",Impact,sans-serif'; } if (l.name.startsWith('PVPD')) { l.style = ['#ffffff', '#14284a']; } if (/CLINIC|GENERAL|MEDICAL/.test(l.name)) l.style = ['#e03030', '#f4f4f0']; }
  GENERIC_SIGNS.length = 0; generic.forEach((g) => GENERIC_SIGNS.push(g));
  TEX.signs = makeSigns(list);
}
