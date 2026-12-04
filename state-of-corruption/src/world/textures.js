// Procedural canvas textures — every surface in Port Valencia is painted at boot. No image assets.
// Wall, ground and roof materials come as albedo + generated normal maps; windows and shop fronts are drawn by the facade shader.
import * as THREE from 'three';
import { RNG } from '../util.js';
import { ROAD_W } from './map.js';

export const TEX = {};
export const SIGN_UV = {};      // name -> {u0,v0,u1,v1}
export const GENERIC_SIGNS = [];
export const BILLBOARD_COUNT = 8;
let ANISO = 4, SIZE = 512, HQ = true;

// CPU-backed canvases: these are painted once with thousands of tiny fills and some are read back for normal maps.
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d', { willReadFrequently: true }); return c; }
const T = (label, t0) => { if (typeof window !== 'undefined' && window.__TEST) console.log('[t] ' + label + ' ' + (performance.now() - t0).toFixed(0) + ' ms'); };
function tex(c, { repeat = true, srgb = true, mip = true } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = ANISO;
  t.generateMipmaps = mip;
  t.minFilter = mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  return t;
}
// Tangent-space normal map from a height canvas (or from the luminance of an albedo canvas). Tiles.
function normalFrom(src, strength = 2, opts = {}) {
  if (!HQ) return null;
  const w = src.width, h = src.height, d = src.getContext('2d').getImageData(0, 0, w, h).data;
  const lum = new Float32Array(w * h);
  for (let i = 0, k = 0; i < lum.length; i++, k += 4) lum[i] = (d[k] * 0.35 + d[k + 1] * 0.45 + d[k + 2] * 0.2) / 255;
  if (opts.detail) { // subtract a wrapped box blur (two separable running sums)
    const R = Math.max(2, Math.round(w / 100)), n = 2 * R + 1, tmp = new Float32Array(w * h), blur = new Float32Array(w * h);
    for (let y = 0; y < h; y++) { let s = 0; const o = y * w; for (let x = -R; x <= R; x++) s += lum[o + (x + w) % w]; for (let x = 0; x < w; x++) { tmp[o + x] = s / n; s += lum[o + (x + R + 1) % w] - lum[o + (x - R + w) % w]; } }
    for (let x = 0; x < w; x++) { let s = 0; for (let y = -R; y <= R; y++) s += tmp[((y + h) % h) * w + x]; for (let y = 0; y < h; y++) { blur[y * w + x] = s / n; s += tmp[((y + R + 1) % h) * w + x] - tmp[((y - R + h) % h) * w + x]; } }
    for (let i = 0; i < lum.length; i++) lum[i] -= blur[i];
  }
  const out = canvas(w, h), octx = out.getContext('2d'), img = octx.createImageData(w, h), o = img.data;
  for (let y = 0; y < h; y++) {
    const ym = ((y - 1 + h) % h) * w, yp = ((y + 1) % h) * w, y0 = y * w;
    for (let x = 0; x < w; x++) {
      const xm = (x - 1 + w) % w, xp = (x + 1) % w;
      const dx = (lum[y0 + xp] - lum[y0 + xm]) * strength, dy = (lum[yp + x] - lum[ym + x]) * strength;
      const l = 1 / Math.sqrt(dx * dx + dy * dy + 1), k = (y0 + x) * 4;
      o[k] = (-dx * l * 0.5 + 0.5) * 255; o[k + 1] = (dy * l * 0.5 + 0.5) * 255; o[k + 2] = (l * 0.5 + 0.5) * 255; o[k + 3] = 255;
    }
  }
  octx.putImageData(img, 0, 0);
  return tex(out, { srgb: false, repeat: opts.repeat !== false });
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
    ctx.fillStyle = g;
    // draw wrapped copies so the tile stays seamless
    for (const ox of [0, x < rad ? w : x > w - rad ? -w : null]) { if (ox === null) continue; for (const oy of [0, y < rad ? h : y > h - rad ? -h : null]) { if (oy === null) continue; ctx.save(); ctx.translate(ox, oy); ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2); ctx.restore(); } }
  }
}
function cracks(ctx, w, h, n, r, color, lw = 1, step = 9) {
  ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.lineJoin = 'round';
  for (let i = 0; i < n; i++) {
    let x = r.next() * w, y = r.next() * h, a = r.next() * 6.28;
    ctx.beginPath(); ctx.moveTo(x, y);
    const steps = 6 + r.int(0, 14);
    for (let k = 0; k < steps; k++) {
      a += r.range(-0.7, 0.7); x += Math.cos(a) * step; y += Math.sin(a) * step; ctx.lineTo(x, y);
      if (r.chance(0.12)) { const a2 = a + r.range(-1.2, 1.2); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a2) * step * 1.6, y + Math.sin(a2) * step * 1.6); ctx.moveTo(x, y); }
    }
    ctx.stroke();
  }
}

// ---------------------------------------------------------------- ground
function asphaltBase(ctx, w, h, r, base = [47, 48, 51]) {
  const k = w / 512;
  ctx.fillStyle = `rgb(${base[0]},${base[1]},${base[2]})`; ctx.fillRect(0, 0, w, h);
  blotches(ctx, w, h, 26, r, 'rgba(0,0,0,A)', w * 0.22, 0.26);
  blotches(ctx, w, h, 16, r, 'rgba(128,128,134,A)', w * 0.18, 0.13);
  // aggregate
  speckle(ctx, w, h, w * h / 16, r, 0.11);
  for (let i = 0; i < w * h / 900; i++) { const v = 70 + r.int(0, 60); ctx.fillStyle = `rgba(${v},${v},${v - 4},${0.12 + r.next() * 0.2})`; ctx.fillRect(r.next() * w, r.next() * h, 1.5 * k + r.next() * 1.5 * k, 1.5 * k + r.next() * 1.5 * k); }
  // patch repairs: slightly darker rectangles with tar edges
  for (let i = 0; i < 2; i++) {
    const pw = r.range(0.12, 0.3) * w, ph = r.range(0.08, 0.2) * h, px = r.range(0, w - pw), py = r.range(0, h - ph);
    ctx.fillStyle = `rgba(22,22,25,${r.range(0.2, 0.38)})`; ctx.fillRect(px, py, pw, ph);
    ctx.strokeStyle = 'rgba(8,8,10,0.55)'; ctx.lineWidth = 2 * k; ctx.strokeRect(px, py, pw, ph);
  }
  cracks(ctx, w, h, 5, r, 'rgba(8,8,10,0.6)', Math.max(1, 1.3 * k), 9 * k);
  // tar snakes sealing older cracks
  cracks(ctx, w, h, 2, r, 'rgba(12,12,14,0.75)', 3 * k, 14 * k);
}
function makeAsphalt() {
  const c = canvas(SIZE, SIZE), ctx = c.getContext('2d'), r = new RNG(11);
  asphaltBase(ctx, SIZE, SIZE, r);
  TEX.asphaltN = normalFrom(c, 2.0, { detail: true });
  return tex(c);
}
function wearPaint(ctx, w, h, r, amount) {
  // scuffed, chipped paint: knock holes out of everything drawn so far in this layer
  ctx.save(); ctx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < w * h / 420 * amount; i++) { ctx.fillStyle = `rgba(0,0,0,${0.25 + r.next() * 0.45})`; const s = (1.2 + r.next() * 3.2) * w / 512; ctx.beginPath(); ctx.ellipse(r.next() * w, r.next() * h, s, s * (0.12 + r.next() * 0.3), r.next() * 3.1, 0, 7); ctx.fill(); } // (thin scuffs and chips, not round dots)
  for (let i = 0; i < 22 * amount; i++) { const x = r.next() * w, y = r.next() * h, rad = (4 + r.next() * 18) * w / 512; const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rad); g.addColorStop(0, 'rgba(0,0,0,0.6)'); g.addColorStop(0.5, 'rgba(0,0,0,0.25)'); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = g; ctx.save(); ctx.translate(x, y); ctx.rotate((x * 7.31 + y * 3.17) % 3.14); ctx.scale(1.6, 0.4); ctx.fillRect(-rad, -rad, rad * 2, rad * 2); ctx.restore(); } // worn streaks, stretched
  ctx.restore();
}
// Road texture: u across the road (0 = left edge when travelling "up" the texture), v along 12m.
function makeRoadMid(cls) {
  const W = ROAD_W[cls], w = SIZE, h = SIZE / 2, ppm = w / W, r = new RNG(20 + cls);
  const c = canvas(w, h), ctx = c.getContext('2d');
  asphaltBase(ctx, w, h, r);
  const X = (m) => w / 2 + m * ppm;
  const lanes = cls === 1 ? [1.75] : cls === 2 ? [1.7, 5.1] : [2.75, 6.25, 9.75];
  for (const l of lanes) for (const s of [-1, 1]) {
    // polished wheel tracks, and an oil drip line down the lane centre
    for (const tr of [-0.8, 0.8]) {
      const g = ctx.createLinearGradient(X(s * l + tr) - ppm * 0.55, 0, X(s * l + tr) + ppm * 0.55, 0);
      g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.5, 'rgba(0,0,0,0.2)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g; ctx.fillRect(X(s * l + tr) - ppm * 0.55, 0, ppm * 1.1, h);
    }
    for (let i = 0; i < 9; i++) { const x = X(s * l) + r.range(-0.25, 0.25) * ppm, y = r.next() * h, rad = r.range(2, 7) * w / 512; const g = ctx.createRadialGradient(x, y, 0, x, y, rad); g.addColorStop(0, 'rgba(6,6,8,0.5)'); g.addColorStop(1, 'rgba(6,6,8,0)'); ctx.fillStyle = g; ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2); }
  }
  // gutter grime along both curbs
  for (const s of [0, 1]) { const g = ctx.createLinearGradient(s ? w : 0, 0, s ? w - ppm * 0.9 : ppm * 0.9, 0); g.addColorStop(0, 'rgba(18,16,12,0.5)'); g.addColorStop(1, 'rgba(18,16,12,0)'); ctx.fillStyle = g; ctx.fillRect(s ? w - ppm * 0.9 : 0, 0, ppm * 0.9, h); }
  // paint on its own layer so it can be worn
  const pc = canvas(w, h), p = pc.getContext('2d');
  const line = (m, wd, color, dash) => {
    p.fillStyle = color;
    const px = Math.max(2, wd * ppm);
    if (dash) p.fillRect(X(m) - px / 2, h * 0.05, px, h * 0.28);
    else p.fillRect(X(m) - px / 2, 0, px, h);
  };
  const Y = 'rgba(222,176,46,0.95)', Wt = 'rgba(232,232,226,0.95)', Wd = 'rgba(220,220,214,0.7)';
  if (cls === 1) { line(-0.14, 0.11, Y); line(0.14, 0.11, Y); line(-3.55, 0.09, Wd); line(3.55, 0.09, Wd); }
  else if (cls === 2) { line(-0.16, 0.12, Y); line(0.16, 0.12, Y); line(-3.4, 0.13, Wt, true); line(3.4, 0.13, Wt, true); line(-6.85, 0.09, Wd); line(6.85, 0.09, Wd); }
  else {
    ctx.fillStyle = 'rgba(74,74,76,0.9)'; ctx.fillRect(X(-0.95), 0, 1.9 * ppm, h);
    line(-1.0, 0.13, Y); line(1.0, 0.13, Y);
    p.strokeStyle = Y; p.lineWidth = 2;
    for (let y = -h; y < h * 2; y += h / 4) { p.beginPath(); p.moveTo(X(-0.95), y); p.lineTo(X(0.95), y + 1.9 * ppm); p.stroke(); }
    line(-4.5, 0.14, Wt, true); line(4.5, 0.14, Wt, true); line(-8.0, 0.14, Wt, true); line(8.0, 0.14, Wt, true);
    line(-11.6, 0.14, Wt); line(11.6, 0.14, Wt);
  }
  wearPaint(p, w, h, r, cls === 1 ? 1.2 : 0.8);
  ctx.drawImage(pc, 0, 0);
  speckle(ctx, w, h, w * h / 70, r, 0.2, false, true);
  return tex(c);
}

// Cap texture: last 9m before an intersection. v=0 (canvas bottom) is the intersection edge.
// u: 0 = left, 1 = right when facing the intersection (approach lanes are on the right half). variant 0 = zebra, 1 = twin-line crossing.
function makeRoadCap(cls, variant = 0) {
  const W = ROAD_W[cls], w = SIZE, h = SIZE / 2, ppm = w / W, ppmV = h / 9, r = new RNG(30 + cls + variant * 7);
  const c = canvas(w, h), ctx = c.getContext('2d');
  asphaltBase(ctx, w, h, r);
  const pc = canvas(w, h), p = pc.getContext('2d');
  const X = (m) => w / 2 + m * ppm, Yv = (m) => h - m * ppmV;
  const Yc = 'rgba(222,176,46,0.95)', Wt = 'rgba(234,234,228,0.95)';
  p.fillStyle = Yc;
  const cw = Math.max(2, 0.12 * ppm), off = cls === 3 ? 1.0 : 0.15;
  p.fillRect(X(-off) - cw / 2, 0, cw, Yv(4.6)); p.fillRect(X(off) - cw / 2, 0, cw, Yv(4.6));
  if (cls === 3) { ctx.fillStyle = 'rgba(74,74,76,0.9)'; ctx.fillRect(X(-0.95), 0, 1.9 * ppm, Yv(4.6)); p.fillStyle = Yc; p.fillRect(X(-1) - cw / 2, 0, cw, Yv(4.6)); p.fillRect(X(1) - cw / 2, 0, cw, Yv(4.6)); }
  // stop line across approach lanes (right half)
  p.fillStyle = Wt; p.fillRect(X(off), Yv(5.0), X(W / 2 - 0.4) - X(off), 0.45 * ppmV);
  if (variant === 0) {
    const zw = 0.55;
    for (let m = -W / 2 + 0.4; m < W / 2 - 0.4; m += zw * 2) p.fillRect(X(m), Yv(3.9), zw * ppm, 3.0 * ppmV);
  } else {
    p.fillRect(X(-W / 2 + 0.3), Yv(3.9), (W - 0.6) * ppm, 0.3 * ppmV); p.fillRect(X(-W / 2 + 0.3), Yv(1.2), (W - 0.6) * ppm, 0.3 * ppmV);
    p.fillStyle = 'rgba(234,234,228,0.5)'; for (let m = -W / 2 + 0.6; m < W / 2 - 0.6; m += 1.6) { p.save(); p.translate(X(m), Yv(2.4)); p.rotate(-0.6); p.fillRect(-0.12 * ppm, -1.2 * ppmV, 0.24 * ppm, 2.4 * ppmV); p.restore(); }
  }
  // lane edge lines and turn arrows for multi-lane roads
  if (cls >= 2) {
    p.fillStyle = 'rgba(234,234,228,0.85)';
    const lanes = cls === 2 ? [1.7, 5.1] : [2.75, 6.25, 9.75];
    lanes.forEach((l, i) => {
      const x = X(l), y = Yv(7.4), k = w / 512;
      p.beginPath(); p.moveTo(x, y - 15 * k); p.lineTo(x - 7 * k, y - 4 * k); p.lineTo(x - 2 * k, y - 4 * k); p.lineTo(x - 2 * k, y + 14 * k); p.lineTo(x + 2 * k, y + 14 * k); p.lineTo(x + 2 * k, y - 4 * k); p.lineTo(x + 7 * k, y - 4 * k); p.closePath(); p.fill();
      if (i === lanes.length - 1 && variant === 0) { p.beginPath(); p.moveTo(x + 2 * k, y + 2 * k); p.lineTo(x + 12 * k, y - 3 * k); p.lineTo(x + 12 * k, y - 8 * k); p.lineTo(x + 20 * k, y); p.lineTo(x + 12 * k, y + 8 * k); p.lineTo(x + 12 * k, y + 3 * k); p.lineTo(x + 2 * k, y + 8 * k); p.closePath(); p.fill(); }
    });
    for (let i = 0; i < lanes.length; i++) { const m = cls === 2 ? 3.4 : (i === 0 ? 4.5 : 8.0); if (i === lanes.length - 1 && cls === 3) break; p.fillRect(X(m) - cw / 2, 0, cw, Yv(5.4)); if (cls === 2) break; }
  }
  wearPaint(p, w, h, r, 1.0 + variant * 0.6);
  ctx.drawImage(pc, 0, 0);
  // rubber and oil where cars wait at the line
  for (let i = 0; i < 14; i++) { const x = X(r.range(0.6, W / 2 - 0.6)), y = Yv(r.range(5.4, 8.6)), rad = r.range(3, 10) * w / 512; const g = ctx.createRadialGradient(x, y, 0, x, y, rad); g.addColorStop(0, 'rgba(6,6,8,0.45)'); g.addColorStop(1, 'rgba(6,6,8,0)'); ctx.fillStyle = g; ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2); }
  speckle(ctx, w, h, w * h / 60, r, 0.22, false, true);
  return tex(c, { repeat: false });
}

function makeSidewalk() {
  const s = SIZE, c = canvas(s, s), ctx = c.getContext('2d'), r = new RNG(41), n = 3, cs = s / n, k = s / 512;
  ctx.fillStyle = 'rgb(152,151,146)'; ctx.fillRect(0, 0, s, s);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const v = r.int(-9, 9); ctx.fillStyle = v > 0 ? `rgba(255,255,255,${v / 90})` : `rgba(0,0,0,${-v / 70})`; ctx.fillRect(i * cs, j * cs, cs, cs); }
  blotches(ctx, s, s, 30, r, 'rgba(0,0,0,A)', s * 0.2, 0.13);
  blotches(ctx, s, s, 20, r, 'rgba(255,255,255,A)', s * 0.2, 0.1);
  speckle(ctx, s, s, s * s / 14, r, 0.13);
  // broom finish
  ctx.strokeStyle = 'rgba(0,0,0,0.035)'; ctx.lineWidth = 1; for (let y = 0; y < s; y += 3) { ctx.beginPath(); ctx.moveTo(0, y + 0.5); ctx.lineTo(s, y + 0.5); ctx.stroke(); }
  // expansion joints, tooled edges
  for (let i = 0; i <= n; i++) {
    ctx.fillStyle = 'rgba(52,52,50,0.85)'; ctx.fillRect(i * cs - 1.5 * k, 0, 3 * k, s); ctx.fillRect(0, i * cs - 1.5 * k, s, 3 * k);
    ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fillRect(i * cs + 1.5 * k, 0, 2 * k, s); ctx.fillRect(0, i * cs + 1.5 * k, s, 2 * k);
  }
  // gum, stains, cracks
  for (let i = 0; i < 26; i++) { ctx.fillStyle = `rgba(30,30,30,${0.15 + r.next() * 0.3})`; ctx.beginPath(); ctx.arc(r.next() * s, r.next() * s, (1.2 + r.next() * 2.6) * k, 0, 7); ctx.fill(); }
  blotches(ctx, s, s, 5, r, 'rgba(60,40,20,A)', s * 0.09, 0.22);
  cracks(ctx, s, s, 4, r, 'rgba(36,36,36,0.55)', Math.max(1, k), 9 * k);
  TEX.sidewalkN = normalFrom(c, 2.2, { detail: true });
  return tex(c);
}

function makeNoiseTex(seed, base, opts = {}) {
  const s = opts.size || SIZE / 2, c = canvas(s, s), ctx = c.getContext('2d'), r = new RNG(seed);
  ctx.fillStyle = `rgb(${base[0]},${base[1]},${base[2]})`; ctx.fillRect(0, 0, s, s);
  blotches(ctx, s, s, opts.blot ?? 24, r, 'rgba(0,0,0,A)', s * 0.25, opts.dark ?? 0.15);
  blotches(ctx, s, s, opts.blot ?? 24, r, 'rgba(255,255,255,A)', s * 0.25, opts.light ?? 0.12);
  speckle(ctx, s, s, s * s / (opts.density || 14), r, opts.amp ?? 0.14);
  if (opts.draw) opts.draw(ctx, s, r);
  const t = tex(c);
  if (opts.normal) t.userData.normal = normalFrom(c, opts.normal * 1.3, { detail: true });
  return t;
}
// Tiling value noise (R = large blobs, G = fine detail) used by shaders for puddles, damp and grime.
function makeNoise() {
  const s = 256, c = canvas(s, s), ctx = c.getContext('2d'), img = ctx.createImageData(s, s), d = img.data, r = new RNG(1234);
  const oct = (n) => { const g = new Float32Array(n * n); for (let i = 0; i < g.length; i++) g[i] = r.next(); return (x, y) => { const fx = x / s * n, fy = y / s * n, x0 = Math.floor(fx), y0 = Math.floor(fy); let tx = fx - x0, ty = fy - y0; tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty); const a = g[(y0 % n) * n + (x0 % n)], b = g[(y0 % n) * n + ((x0 + 1) % n)], cc = g[((y0 + 1) % n) * n + (x0 % n)], dd = g[((y0 + 1) % n) * n + ((x0 + 1) % n)]; return a + (b - a) * tx + (cc - a) * ty + (a - b - cc + dd) * tx * ty; }; };
  const o4 = oct(4), o8 = oct(8), o16 = oct(16), o32 = oct(32), o64 = oct(64);
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
    const k = (y * s + x) * 4;
    d[k] = (o4(x, y) * 0.5 + o8(x, y) * 0.3 + o16(x, y) * 0.2) * 255;
    d[k + 1] = (o16(x, y) * 0.4 + o32(x, y) * 0.35 + o64(x, y) * 0.25) * 255;
    d[k + 2] = o8(x, y) * 255; d[k + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return tex(c, { srgb: false });
}

// ---------------------------------------------------------------- wall materials (neutral, tinted per building by vertex colour)
// Brick: alpha carries a mortar mask (bricks 1.0, joints ~0.55) so the shader can keep mortar grey under any tint.
function makeBrickWall(seed, dirty) {
  const s = SIZE, c = canvas(s, s), ctx = c.getContext('2d'), hc = canvas(s, s), h = hc.getContext('2d'), r = new RNG(seed);
  const cols = 13, rows = 40, bw = s / cols, bh = s / rows, m = Math.max(1, s / 512 * 1.7);
  ctx.fillStyle = 'rgba(206,202,194,0.55)'; ctx.fillRect(0, 0, s, s);
  h.fillStyle = 'rgb(70,70,70)'; h.fillRect(0, 0, s, s);
  for (let y = 0; y < rows; y++) for (let x = -1; x <= cols; x++) {
    let v = 178 + r.int(-26, 30); if (r.chance(0.07)) v -= 44; if (dirty && r.chance(0.06)) v -= 30;
    const px = x * bw + (y % 2) * bw / 2 + m / 2, py = y * bh + m / 2;
    ctx.fillStyle = `rgb(${v},${v - 6 - r.int(0, 6)},${v - 12 - r.int(0, 8)})`;
    ctx.fillRect(px, py, bw - m, bh - m);
    const hv = 150 + r.int(-18, 30); h.fillStyle = `rgb(${hv},${hv},${hv})`; h.fillRect(px, py, bw - m, bh - m);
  }
  ctx.save(); ctx.globalCompositeOperation = 'source-atop';
  speckle(ctx, s, s, s * s / 30, r, 0.16);
  blotches(ctx, s, s, 16, r, 'rgba(255,255,255,A)', s * 0.2, 0.08);
  blotches(ctx, s, s, 12, r, 'rgba(0,0,0,A)', s * 0.22, dirty ? 0.2 : 0.07);
  if (dirty) {
    for (let i = 0; i < 26; i++) { const x = r.next() * s, y0 = r.next() * s, len = s * r.range(0.15, 0.5); const g = ctx.createLinearGradient(0, y0, 0, y0 + len); g.addColorStop(0, 'rgba(15,12,10,0.34)'); g.addColorStop(1, 'rgba(15,12,10,0)'); ctx.fillStyle = g; ctx.fillRect(x, y0, 3 + r.next() * 9, len); }
    blotches(ctx, s, s, 8, r, 'rgba(235,232,224,A)', s * 0.12, 0.22); // efflorescence
  }
  ctx.restore();
  speckle(h, s, s, s * s / 40, r, 0.12);
  return { map: tex(c), normal: normalFrom(hc, 2.6) };
}
function makeConcretePanel() {
  const s = SIZE, c = canvas(s, s), ctx = c.getContext('2d'), r = new RNG(61), k = s / 512;
  ctx.fillStyle = 'rgb(200,200,196)'; ctx.fillRect(0, 0, s, s);
  blotches(ctx, s, s, 12, r, 'rgba(0,0,0,A)', s * 0.3, 0.05);
  blotches(ctx, s, s, 8, r, 'rgba(255,255,255,A)', s * 0.3, 0.04);
  speckle(ctx, s, s, s * s / 18, r, 0.1);
  for (let i = 0; i < 260; i++) { ctx.fillStyle = `rgba(40,40,40,${0.12 + r.next() * 0.3})`; ctx.beginPath(); ctx.arc(r.next() * s, r.next() * s, (0.6 + r.next() * 1.4) * k, 0, 7); ctx.fill(); }
  // panel joints (2 x 2 per tile) and form-tie holes
  for (let i = 0; i <= 2; i++) { ctx.fillStyle = 'rgba(40,40,42,0.7)'; ctx.fillRect(i * s / 2 - 1.5 * k, 0, 3 * k, s); ctx.fillRect(0, i * s / 2 - 1.5 * k, s, 3 * k); ctx.fillStyle = 'rgba(255,255,255,0.14)'; ctx.fillRect(i * s / 2 + 1.5 * k, 0, 1.5 * k, s); ctx.fillRect(0, i * s / 2 + 1.5 * k, s, 1.5 * k); }
  for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) for (const [ox, oy] of [[0.2, 0.25], [0.8, 0.25], [0.2, 0.75], [0.8, 0.75]]) { ctx.fillStyle = 'rgba(30,30,32,0.55)'; ctx.beginPath(); ctx.arc((i + ox) * s / 2, (j + oy) * s / 2, 3 * k, 0, 7); ctx.fill(); }
  // rain streaks from the joints
  for (let i = 0; i < 22; i++) { const x = r.next() * s, y0 = r.pick([0, s / 2]) + 2, len = s * r.range(0.1, 0.4); const g = ctx.createLinearGradient(0, y0, 0, y0 + len); g.addColorStop(0, 'rgba(30,28,24,0.22)'); g.addColorStop(1, 'rgba(30,28,24,0)'); ctx.fillStyle = g; ctx.fillRect(x, y0, 2 + r.next() * 7, len); }
  return { map: tex(c), normal: normalFrom(c, 2.0, { detail: true }) };
}
function makeStucco() {
  const s = SIZE, c = canvas(s, s), ctx = c.getContext('2d'), r = new RNG(62), k = s / 512;
  ctx.fillStyle = 'rgb(210,208,203)'; ctx.fillRect(0, 0, s, s);
  blotches(ctx, s, s, 12, r, 'rgba(0,0,0,A)', s * 0.3, 0.05);
  blotches(ctx, s, s, 12, r, 'rgba(255,255,255,A)', s * 0.3, 0.045);
  speckle(ctx, s, s, s * s / 5, r, 0.09);
  for (let i = 0; i < 500; i++) { ctx.fillStyle = `rgba(${r.chance(0.5) ? '255,255,255' : '0,0,0'},${0.02 + r.next() * 0.04})`; ctx.beginPath(); ctx.ellipse(r.next() * s, r.next() * s, (2 + r.next() * 5) * k, (1 + r.next() * 2) * k, r.next() * 3.1, 0, 7); ctx.fill(); }
  cracks(ctx, s, s, 3, r, 'rgba(70,66,60,0.35)', Math.max(1, k), 10 * k);
  for (let i = 0; i < 10; i++) { const x = r.next() * s, y0 = r.next() * s, len = s * r.range(0.1, 0.35); const g = ctx.createLinearGradient(0, y0, 0, y0 + len); g.addColorStop(0, 'rgba(40,34,28,0.16)'); g.addColorStop(1, 'rgba(40,34,28,0)'); ctx.fillStyle = g; ctx.fillRect(x, y0, 3 + r.next() * 8, len); }
  return { map: tex(c), normal: normalFrom(c, 2.0, { detail: true }) };
}
function makeSiding() {
  const s = SIZE, c = canvas(s, s), ctx = c.getContext('2d'), hc = canvas(s, s), h = hc.getContext('2d'), r = new RNG(63), n = 15, bh = s / n;
  ctx.fillStyle = 'rgb(214,212,206)'; ctx.fillRect(0, 0, s, s);
  for (let i = 0; i < n; i++) {
    const y = i * bh, g = ctx.createLinearGradient(0, y, 0, y + bh); g.addColorStop(0, 'rgba(255,255,255,0.16)'); g.addColorStop(0.75, 'rgba(0,0,0,0.02)'); g.addColorStop(1, 'rgba(0,0,0,0.38)');
    ctx.fillStyle = g; ctx.fillRect(0, y, s, bh);
    const hg = h.createLinearGradient(0, y, 0, y + bh); hg.addColorStop(0, 'rgb(90,90,90)'); hg.addColorStop(0.9, 'rgb(190,190,190)'); hg.addColorStop(1, 'rgb(60,60,60)'); h.fillStyle = hg; h.fillRect(0, y, s, bh);
    // butt joints
    for (let k = 0; k < 2; k++) { const x = r.next() * s; ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.fillRect(x, y, 1.5, bh); }
  }
  speckle(ctx, s, s, s * s / 40, r, 0.07);
  for (let i = 0; i < 300; i++) { ctx.fillStyle = 'rgba(0,0,0,0.05)'; ctx.fillRect(r.next() * s, r.next() * s, 10 + r.next() * 40, 1); }
  return { map: tex(c), normal: normalFrom(hc, 2.4) };
}
function makeCorrugated() {
  const s = SIZE, c = canvas(s, s), ctx = c.getContext('2d'), hc = canvas(s, s), h = hc.getContext('2d'), r = new RNG(64), n = 20, rw = s / n;
  ctx.fillStyle = 'rgb(196,198,200)'; ctx.fillRect(0, 0, s, s);
  for (let i = 0; i < n; i++) {
    const x = i * rw, g = ctx.createLinearGradient(x, 0, x + rw, 0); g.addColorStop(0, 'rgba(0,0,0,0.26)'); g.addColorStop(0.35, 'rgba(255,255,255,0.16)'); g.addColorStop(0.65, 'rgba(255,255,255,0.05)'); g.addColorStop(1, 'rgba(0,0,0,0.26)');
    ctx.fillStyle = g; ctx.fillRect(x, 0, rw, s);
    const hg = h.createLinearGradient(x, 0, x + rw, 0); hg.addColorStop(0, 'rgb(60,60,60)'); hg.addColorStop(0.5, 'rgb(200,200,200)'); hg.addColorStop(1, 'rgb(60,60,60)'); h.fillStyle = hg; h.fillRect(x, 0, rw, s);
  }
  for (let j = 0; j < 4; j++) { ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fillRect(0, j * s / 4, s, 2); ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fillRect(0, j * s / 4 + 2, s, 2); for (let i = 0; i < n; i += 2) { ctx.fillStyle = 'rgba(40,40,44,0.6)'; ctx.fillRect(i * rw + rw / 2 - 1, j * s / 4 + 7, 2.5, 2.5); } }
  for (let i = 0; i < 46; i++) { const x = r.next() * s, y = r.next() * s, len = s * r.range(0.06, 0.24); const g = ctx.createLinearGradient(0, y, 0, y + len); g.addColorStop(0, 'rgba(120,62,24,0.42)'); g.addColorStop(1, 'rgba(120,62,24,0)'); ctx.fillStyle = g; ctx.fillRect(x, y, 2 + r.next() * 5, len); }
  blotches(ctx, s, s, 20, r, 'rgba(0,0,0,A)', s * 0.2, 0.18);
  return { map: tex(c), normal: normalFrom(hc, 2.2) };
}
function makeStoneBlocks() {
  const s = SIZE, c = canvas(s, s), ctx = c.getContext('2d'), hc = canvas(s, s), h = hc.getContext('2d'), r = new RNG(65), rows = 6, bh = s / rows, k = s / 512;
  ctx.fillStyle = 'rgb(150,148,142)'; ctx.fillRect(0, 0, s, s); h.fillStyle = 'rgb(50,50,50)'; h.fillRect(0, 0, s, s);
  for (let j = 0; j < rows; j++) { const cols = 3; const bw = s / cols; for (let i = -1; i <= cols; i++) { const x = i * bw + (j % 2) * bw / 2 + 2 * k, y = j * bh + 2 * k, v = 205 + r.int(-12, 12); ctx.fillStyle = `rgb(${v},${v - 2},${v - 6})`; ctx.fillRect(x, y, bw - 4 * k, bh - 4 * k); h.fillStyle = 'rgb(190,190,190)'; h.fillRect(x + 2 * k, y + 2 * k, bw - 8 * k, bh - 8 * k); h.fillStyle = 'rgb(120,120,120)'; h.strokeStyle = 'rgb(120,120,120)'; h.lineWidth = 2 * k; h.strokeRect(x + k, y + k, bw - 6 * k, bh - 6 * k); } }
  speckle(ctx, s, s, s * s / 12, r, 0.09);
  blotches(ctx, s, s, 20, r, 'rgba(0,0,0,A)', s * 0.25, 0.1);
  for (let i = 0; i < 14; i++) { const x = r.next() * s, y0 = Math.floor(r.next() * rows) * bh, len = bh * r.range(0.5, 1.6); const g = ctx.createLinearGradient(0, y0, 0, y0 + len); g.addColorStop(0, 'rgba(30,28,24,0.2)'); g.addColorStop(1, 'rgba(30,28,24,0)'); ctx.fillStyle = g; ctx.fillRect(x, y0, 3 + r.next() * 7, len); }
  return { map: tex(c), normal: normalFrom(hc, 2.4) };
}
function makeShingles() {
  const s = SIZE / 2, c = canvas(s, s), ctx = c.getContext('2d'), hc = canvas(s, s), h = hc.getContext('2d'), r = new RNG(66), rows = 12, rh = s / rows, cols = 8, cw = s / cols;
  ctx.fillStyle = 'rgb(150,150,148)'; ctx.fillRect(0, 0, s, s);
  for (let j = 0; j < rows; j++) for (let i = -1; i <= cols; i++) {
    const x = i * cw + (j % 2) * cw / 2, y = j * rh, v = 168 + r.int(-22, 22);
    ctx.fillStyle = `rgb(${v},${v},${v - 3})`; ctx.fillRect(x + 0.5, y, cw - 1, rh);
    const g = ctx.createLinearGradient(0, y, 0, y + rh); g.addColorStop(0, 'rgba(0,0,0,0.3)'); g.addColorStop(0.25, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(255,255,255,0.08)'); ctx.fillStyle = g; ctx.fillRect(x, y, cw, rh);
    const hg = h.createLinearGradient(0, y, 0, y + rh); hg.addColorStop(0, 'rgb(60,60,60)'); hg.addColorStop(0.2, 'rgb(130,130,130)'); hg.addColorStop(1, 'rgb(200,200,200)'); h.fillStyle = hg; h.fillRect(x + 0.5, y, cw - 1, rh);
  }
  speckle(ctx, s, s, s * s / 10, r, 0.12);
  const t = tex(c); t.userData.normal = normalFrom(hc, 2.0); return t;
}

// ---------------------------------------------------------------- decals
// Road / sidewalk decal atlas, 4 x 4 cells with alpha.
export const DECAL = { manhole: 0, grate: 1, oil: 2, patch: 3, cracks: 4, tar: 5, tactile: 6, cover: 7, bus: 8, slow: 9, arrow: 10, bike: 11, skid: 12, stain: 13, litter: 14, leaves: 15 };
function makeDecals() {
  const S = SIZE >= 512 ? 1024 : 512, cs = S / 4, c = canvas(S, S), ctx = c.getContext('2d'), r = new RNG(88), k = cs / 256;
  const cell = (i, fn) => { ctx.save(); ctx.translate((i % 4) * cs, Math.floor(i / 4) * cs); ctx.beginPath(); ctx.rect(0, 0, cs, cs); ctx.clip(); fn(); ctx.restore(); };
  const soft = (x, y, rad, col, a) => { const g = ctx.createRadialGradient(x, y, 0, x, y, rad); g.addColorStop(0, col.replace('A', a)); g.addColorStop(1, col.replace('A', '0')); ctx.fillStyle = g; ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2); };
  cell(0, () => { // manhole
    const m = cs / 2; soft(m, m, cs * 0.5, 'rgba(10,10,12,A)', 0.5);
    ctx.fillStyle = 'rgb(58,56,54)'; ctx.beginPath(); ctx.arc(m, m, cs * 0.4, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgb(84,80,74)'; ctx.beginPath(); ctx.arc(m, m, cs * 0.35, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(30,28,26,0.9)'; ctx.lineWidth = 5 * k;
    for (let a = 0; a < 12; a++) { ctx.beginPath(); ctx.moveTo(m + Math.cos(a * 0.524) * cs * 0.1, m + Math.sin(a * 0.524) * cs * 0.1); ctx.lineTo(m + Math.cos(a * 0.524) * cs * 0.32, m + Math.sin(a * 0.524) * cs * 0.32); ctx.stroke(); }
    ctx.beginPath(); ctx.arc(m, m, cs * 0.2, 0, 7); ctx.stroke(); ctx.beginPath(); ctx.arc(m, m, cs * 0.07, 0, 7); ctx.stroke();
    ctx.fillStyle = 'rgba(120,70,30,0.25)'; ctx.beginPath(); ctx.arc(m + cs * 0.1, m - cs * 0.08, cs * 0.16, 0, 7); ctx.fill();
  });
  cell(1, () => { // storm drain grate
    ctx.fillStyle = 'rgb(64,62,60)'; ctx.fillRect(cs * 0.12, cs * 0.3, cs * 0.76, cs * 0.4);
    ctx.fillStyle = 'rgb(8,8,10)'; for (let i = 0; i < 7; i++) ctx.fillRect(cs * 0.17 + i * cs * 0.098, cs * 0.34, cs * 0.055, cs * 0.32);
    ctx.strokeStyle = 'rgb(40,38,36)'; ctx.lineWidth = 4 * k; ctx.strokeRect(cs * 0.12, cs * 0.3, cs * 0.76, cs * 0.4);
    soft(cs * 0.5, cs * 0.5, cs * 0.5, 'rgba(20,16,10,A)', 0.35);
  });
  cell(2, () => { for (let i = 0; i < 9; i++) soft(cs * r.range(0.3, 0.7), cs * r.range(0.3, 0.7), cs * r.range(0.08, 0.26), 'rgba(6,6,8,A)', 0.55); soft(cs * 0.5, cs * 0.5, cs * 0.16, 'rgba(60,40,90,A)', 0.2); });
  cell(3, () => { ctx.fillStyle = 'rgba(24,24,27,0.36)'; ctx.fillRect(cs * 0.08, cs * 0.14, cs * 0.84, cs * 0.72); ctx.strokeStyle = 'rgba(6,6,8,0.5)'; ctx.lineWidth = 6 * k; ctx.strokeRect(cs * 0.08, cs * 0.14, cs * 0.84, cs * 0.72); for (let i = 0; i < 500; i++) { ctx.fillStyle = `rgba(${r.int(60, 120)},${r.int(60, 120)},${r.int(60, 120)},0.25)`; ctx.fillRect(cs * r.range(0.1, 0.9), cs * r.range(0.16, 0.84), 1.5, 1.5); } });
  cell(4, () => { ctx.save(); cracks(ctx, cs, cs, 5, r, 'rgba(6,6,8,0.8)', 1.6 * k, 10 * k); ctx.restore(); });
  cell(5, () => { ctx.save(); cracks(ctx, cs, cs, 3, r, 'rgba(8,8,10,0.85)', 5 * k, 16 * k); ctx.restore(); });
  cell(6, () => { ctx.fillStyle = 'rgba(214,170,40,0.95)'; ctx.fillRect(cs * 0.06, cs * 0.06, cs * 0.88, cs * 0.88); ctx.fillStyle = 'rgba(160,120,20,0.8)'; for (let j = 0; j < 7; j++) for (let i = 0; i < 7; i++) { ctx.beginPath(); ctx.arc(cs * (0.14 + i * 0.12), cs * (0.14 + j * 0.12), cs * 0.032, 0, 7); ctx.fill(); } ctx.fillStyle = 'rgba(255,240,170,0.6)'; for (let j = 0; j < 7; j++) for (let i = 0; i < 7; i++) { ctx.beginPath(); ctx.arc(cs * (0.134 + i * 0.12), cs * (0.134 + j * 0.12), cs * 0.016, 0, 7); ctx.fill(); } soft(cs * 0.5, cs * 0.5, cs * 0.5, 'rgba(30,24,10,A)', 0.25); });
  cell(7, () => { ctx.fillStyle = 'rgb(70,70,72)'; ctx.fillRect(cs * 0.18, cs * 0.18, cs * 0.64, cs * 0.64); ctx.strokeStyle = 'rgb(34,34,36)'; ctx.lineWidth = 5 * k; ctx.strokeRect(cs * 0.18, cs * 0.18, cs * 0.64, cs * 0.64); ctx.lineWidth = 2 * k; for (let i = 1; i < 6; i++) { ctx.beginPath(); ctx.moveTo(cs * 0.18, cs * (0.18 + i * 0.107)); ctx.lineTo(cs * 0.82, cs * (0.18 + i * 0.107)); ctx.stroke(); ctx.beginPath(); ctx.moveTo(cs * (0.18 + i * 0.107), cs * 0.18); ctx.lineTo(cs * (0.18 + i * 0.107), cs * 0.82); ctx.stroke(); } });
  const word = (i, t) => cell(i, () => { ctx.fillStyle = 'rgba(232,232,226,0.92)'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.save(); ctx.translate(cs / 2, cs / 2); ctx.scale(0.62, 1.9); ctx.font = `bold ${cs * 0.4}px "Arial Narrow",Arial,sans-serif`; ctx.fillText(t, 0, 0); ctx.restore(); ctx.save(); ctx.globalCompositeOperation = 'destination-out'; for (let q = 0; q < 900; q++) { ctx.fillStyle = `rgba(0,0,0,${0.3 + r.next() * 0.5})`; ctx.fillRect(r.next() * cs, r.next() * cs, 1 + r.next() * 3, 1 + r.next() * 3); } ctx.restore(); });
  word(8, 'BUS'); word(9, 'SLOW');
  cell(10, () => { ctx.fillStyle = 'rgba(232,232,226,0.9)'; const m = cs / 2; ctx.beginPath(); ctx.moveTo(m, cs * 0.08); ctx.lineTo(m - cs * 0.18, cs * 0.34); ctx.lineTo(m - cs * 0.06, cs * 0.34); ctx.lineTo(m - cs * 0.06, cs * 0.92); ctx.lineTo(m + cs * 0.06, cs * 0.92); ctx.lineTo(m + cs * 0.06, cs * 0.34); ctx.lineTo(m + cs * 0.18, cs * 0.34); ctx.closePath(); ctx.fill(); });
  cell(11, () => { ctx.strokeStyle = 'rgba(232,232,226,0.9)'; ctx.lineWidth = 9 * k; ctx.beginPath(); ctx.arc(cs * 0.3, cs * 0.62, cs * 0.15, 0, 7); ctx.stroke(); ctx.beginPath(); ctx.arc(cs * 0.7, cs * 0.62, cs * 0.15, 0, 7); ctx.stroke(); ctx.beginPath(); ctx.moveTo(cs * 0.3, cs * 0.62); ctx.lineTo(cs * 0.46, cs * 0.36); ctx.lineTo(cs * 0.64, cs * 0.36); ctx.lineTo(cs * 0.7, cs * 0.62); ctx.moveTo(cs * 0.46, cs * 0.36); ctx.lineTo(cs * 0.52, cs * 0.62); ctx.lineTo(cs * 0.3, cs * 0.62); ctx.stroke(); });
  cell(12, () => { for (const ox of [0.36, 0.62]) { const g = ctx.createLinearGradient(0, 0, 0, cs); g.addColorStop(0, 'rgba(5,5,6,0)'); g.addColorStop(0.3, 'rgba(5,5,6,0.6)'); g.addColorStop(0.85, 'rgba(5,5,6,0.45)'); g.addColorStop(1, 'rgba(5,5,6,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(cs * ox, 0); ctx.bezierCurveTo(cs * (ox + 0.12), cs * 0.4, cs * (ox - 0.1), cs * 0.7, cs * (ox + 0.04), cs); ctx.lineTo(cs * (ox + 0.1), cs); ctx.bezierCurveTo(cs * (ox - 0.04), cs * 0.7, cs * (ox + 0.18), cs * 0.4, cs * (ox + 0.06), 0); ctx.fill(); } });
  cell(13, () => { for (let i = 0; i < 7; i++) soft(cs * r.range(0.25, 0.75), cs * r.range(0.25, 0.75), cs * r.range(0.14, 0.3), 'rgba(26,22,16,A)', 0.4); });
  cell(14, () => { for (let i = 0; i < 16; i++) { ctx.save(); ctx.translate(cs * r.range(0.1, 0.9), cs * r.range(0.1, 0.9)); ctx.rotate(r.next() * 6.3); ctx.fillStyle = r.pick(['rgba(226,222,210,0.9)', 'rgba(200,190,160,0.9)', 'rgba(180,60,50,0.85)', 'rgba(60,110,170,0.85)', 'rgba(230,200,60,0.85)']); ctx.fillRect(0, 0, cs * r.range(0.03, 0.09), cs * r.range(0.02, 0.06)); ctx.restore(); } });
  cell(15, () => { for (let i = 0; i < 46; i++) { ctx.save(); ctx.translate(cs * r.range(0.05, 0.95), cs * r.range(0.05, 0.95)); ctx.rotate(r.next() * 6.3); ctx.fillStyle = r.pick(['rgba(120,90,30,0.85)', 'rgba(150,110,40,0.85)', 'rgba(90,100,40,0.85)', 'rgba(130,70,30,0.85)']); ctx.beginPath(); ctx.ellipse(0, 0, cs * 0.022, cs * 0.011, 0, 0, 7); ctx.fill(); ctx.restore(); } });
  return tex(c, { repeat: false });
}
// Shop-window decals, 4 x 4 cells with alpha. Neon cells (0-3, 8-11, 13-15) glow at night; the others are stickers and posters.
function makeShopDecals() {
  const W = SIZE >= 512 ? 1024 : 512, H = W, cw = W / 4, ch = H / 4, c = canvas(W, H), ctx = c.getContext('2d');
  const cell = (i, fn) => { ctx.save(); ctx.translate((i % 4) * cw, Math.floor(i / 4) * ch); fn(); ctx.restore(); };
  const fit = (t, size, font) => { let fs = ch * size; ctx.font = `bold ${fs}px ${font}`; while (ctx.measureText(t).width > cw * 0.74 && fs > 8) { fs -= 2; ctx.font = `bold ${fs}px ${font}`; } return fs; };
  const neon = (t, col, size = 0.5, box = true) => { ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; fit(t, size, '"Trebuchet MS",Verdana,sans-serif'); ctx.shadowColor = col; ctx.shadowBlur = cw * 0.08; ctx.strokeStyle = col; ctx.lineWidth = cw * 0.02; ctx.lineJoin = 'round'; if (box) ctx.strokeRect(cw * 0.1, ch * 0.18, cw * 0.8, ch * 0.64); ctx.fillStyle = '#fff'; ctx.fillText(t, cw / 2, ch / 2 + 2); ctx.fillStyle = col; ctx.globalAlpha = 0.6; ctx.fillText(t, cw / 2, ch / 2 + 2); ctx.globalAlpha = 1; ctx.shadowBlur = 0; };
  const neonFit = (t, col) => { fit(t, 0.42, '"Trebuchet MS",Verdana,sans-serif'); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.shadowColor = col; ctx.shadowBlur = cw * 0.07; ctx.strokeStyle = col; ctx.lineWidth = cw * 0.018; ctx.strokeRect(cw * 0.06, ch * 0.2, cw * 0.88, ch * 0.6); ctx.fillStyle = '#fff'; ctx.fillText(t, cw / 2, ch / 2 + 2); ctx.fillStyle = col; ctx.globalAlpha = 0.6; ctx.fillText(t, cw / 2, ch / 2 + 2); ctx.globalAlpha = 1; ctx.shadowBlur = 0; };
  cell(0, () => neon('OPEN', '#ff3b4e'));
  cell(1, () => neon('24 HR', '#3df0ff', 0.42));
  cell(2, () => neon('ATM', '#6dff7a'));
  cell(3, () => neon('BAR', '#ffb03d'));
  const tag = (t, bg, fg, size = 0.46) => { ctx.fillStyle = bg; ctx.fillRect(cw * 0.08, ch * 0.16, cw * 0.84, ch * 0.68); ctx.fillStyle = fg; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; fit(t, size, 'Impact,"Arial Black",sans-serif'); ctx.fillText(t, cw / 2, ch / 2 + 2); };
  cell(4, () => tag('SALE', '#d8261c', '#fff'));
  cell(5, () => tag('50% OFF', '#ffd23d', '#16161a', 0.36));
  cell(6, () => tag('NEW', '#1c6ad8', '#fff'));
  cell(7, () => { ctx.fillStyle = '#f4f0e6'; ctx.fillRect(cw * 0.2, ch * 0.1, cw * 0.6, ch * 0.8); ctx.fillStyle = '#16161a'; ctx.fillRect(cw * 0.3, ch * 0.16, cw * 0.4, ch * 0.08); for (let i = 0; i < 6; i++) ctx.fillRect(cw * 0.26, ch * (0.32 + i * 0.09), cw * (0.48 - (i % 3) * 0.08), ch * 0.04); });
  cell(8, () => neonFit('COLD BEER', '#3db8ff'));
  cell(9, () => neonFit('LOTTO', '#ffd23d'));
  cell(10, () => neonFit('WE BUY GOLD', '#ffcf5a'));
  cell(11, () => neonFit('TATTOO', '#ff3df0'));
  cell(12, () => { tag('WASH & FOLD', '#2a7ad8', '#fff', 0.3); });
  cell(13, () => neonFit('CUTS', '#ff4040'));
  cell(14, () => neonFit('RX', '#4dff7a'));
  cell(15, () => neonFit('ESPRESSO', '#ffb46a'));
  return tex(c, { repeat: false });
}
// Foliage / bark: left half leaf clumps, right half bark. Neutral so vertex colours pick the species.
function makeFoliage() {
  const S = SIZE, c = canvas(S, S / 2), ctx = c.getContext('2d'), r = new RNG(93), h = S / 2, w = S / 2;
  ctx.fillStyle = 'rgb(118,122,112)'; ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < w * h / 26; i++) {
    const v = 110 + r.int(0, 140), x = r.next() * w, y = r.next() * h, l = (2 + r.next() * 4) * S / 512;
    ctx.save(); ctx.translate(x, y); ctx.rotate(r.next() * 6.3); ctx.fillStyle = `rgba(${v - 8},${v},${v - 22},${0.5 + r.next() * 0.45})`; ctx.beginPath(); ctx.ellipse(0, 0, l, l * 0.45, 0, 0, 7); ctx.fill(); ctx.restore();
  }
  blotches(ctx, w, h, 22, r, 'rgba(0,0,0,A)', w * 0.2, 0.38);
  blotches(ctx, w, h, 14, r, 'rgba(255,255,220,A)', w * 0.16, 0.2);
  ctx.save(); ctx.translate(w, 0);
  ctx.fillStyle = 'rgb(176,170,160)'; ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 90; i++) { const x = r.next() * w; ctx.fillStyle = `rgba(0,0,0,${0.1 + r.next() * 0.3})`; ctx.fillRect(x, 0, 1 + r.next() * 3, h); ctx.fillStyle = `rgba(255,255,255,${0.04 + r.next() * 0.1})`; ctx.fillRect(x + 3, 0, 1 + r.next() * 2, h); }
  for (let i = 0; i < 200; i++) { ctx.fillStyle = 'rgba(0,0,0,0.2)'; ctx.fillRect(r.next() * w, r.next() * h, 2 + r.next() * 10, 1.5); }
  ctx.fillStyle = '#fff'; ctx.fillRect(w * 0.78, h * 0.78, w * 0.22, h * 0.22); // plain corner for pots, posts and petals
  ctx.restore();
  return tex(c, { repeat: false });
}

// ---------------------------------------------------------------- signs atlas (6 x 24 cells, each 4:1)
const SIGN_STYLES = [
  ['#ff3d6e', '#1a0812'], ['#3df0ff', '#06141c'], ['#ffd23d', '#1a1404'], ['#7dff6a', '#07160a'], ['#ff8a3d', '#1c0e04'],
  ['#c98bff', '#12081c'], ['#ffffff', '#101014'], ['#ff5a4a', '#f2ead8'], ['#1a3a6a', '#e8e4d8'], ['#fff3d0', '#7a1c1c'],
  ['#f4f0e6', '#1f4a3a'], ['#16161a', '#f0c030'], ['#ffffff', '#b8261c'], ['#f8e8c0', '#2a2018'],
];
function makeSigns(names) {
  const W = SIZE >= 512 ? 2048 : 1024, H = W, cw = W / 6, ch = H / 24, c = canvas(W, H), ctx = c.getContext('2d'), r = new RNG(77), k = W / 2048;
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  const fonts = ['"Bebas Neue","Arial Narrow",Impact,sans-serif', 'Georgia,"Times New Roman",serif', '"Trebuchet MS",Verdana,sans-serif', '"Courier New",monospace', 'Impact,"Arial Black",sans-serif'];
  names.forEach((n, idx) => {
    if (idx >= 144) return;
    const col = idx % 6, row = Math.floor(idx / 6), x = col * cw, y = row * ch;
    const name = n.name, st = n.style || r.pick(SIGN_STYLES);
    ctx.save(); ctx.beginPath(); ctx.rect(x, y, cw, ch); ctx.clip();
    const bg = ctx.createLinearGradient(0, y, 0, y + ch); bg.addColorStop(0, st[1]); bg.addColorStop(1, st[1]);
    ctx.fillStyle = bg; ctx.fillRect(x, y, cw, ch);
    ctx.fillStyle = 'rgba(255,255,255,0.05)'; ctx.fillRect(x, y, cw, ch * 0.45);
    ctx.strokeStyle = st[0]; ctx.globalAlpha = 0.7; ctx.lineWidth = 3 * k; ctx.shadowColor = st[0]; ctx.shadowBlur = 8 * k; ctx.strokeRect(x + 6 * k, y + 6 * k, cw - 12 * k, ch - 12 * k); ctx.shadowBlur = 0; ctx.globalAlpha = 1;
    let fs = 54 * k; const font = n.font ?? r.pick(fonts);
    ctx.font = `bold ${fs}px ${font}`;
    while (ctx.measureText(name).width > cw - 34 * k && fs > 12 * k) { fs -= 3 * k; ctx.font = `bold ${fs}px ${font}`; }
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.shadowColor = st[0]; ctx.shadowBlur = 16 * k; ctx.fillStyle = st[0];
    ctx.fillText(name, x + cw / 2, y + ch / 2 + 3 * k); ctx.shadowBlur = 5 * k; ctx.fillText(name, x + cw / 2, y + ch / 2 + 3 * k);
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
  SIZE = quality.tex; HQ = quality.level >= 1;
  const t0 = performance.now();
  TEX.noise = makeNoise();
  TEX.asphalt = makeAsphalt();
  TEX.roadMid = [null, makeRoadMid(1), makeRoadMid(2), makeRoadMid(3)];
  TEX.roadCap = [null, makeRoadCap(1), makeRoadCap(2), makeRoadCap(3)];
  TEX.roadCapB = [null, makeRoadCap(1, 1), makeRoadCap(2, 1), makeRoadCap(3, 1)];
  TEX.sidewalk = makeSidewalk();
  TEX.wall = { brick: makeBrickWall(104, false), oldbrick: makeBrickWall(105, true), panel: makeConcretePanel(), stucco: makeStucco(), siding: makeSiding(), corrugated: makeCorrugated(), stone: makeStoneBlocks() };
  TEX.roof = makeNoiseTex(50, [150, 150, 148], { amp: 0.25, density: 6, normal: 1.6, draw: (ctx, s, r) => { ctx.strokeStyle = 'rgba(0,0,0,0.22)'; ctx.lineWidth = 2; for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.moveTo(0, (i + 0.5) * s / 3); ctx.lineTo(s, (i + 0.5) * s / 3); ctx.stroke(); } blotches(ctx, s, s, 6, r, 'rgba(20,18,14,A)', s * 0.2, 0.3); } });
  TEX.shingle = makeShingles();
  TEX.concrete = makeNoiseTex(51, [200, 200, 198], { amp: 0.1, normal: 1.4, draw: (ctx, s, r) => { ctx.strokeStyle = 'rgba(0,0,0,0.2)'; ctx.lineWidth = 1.5; ctx.strokeRect(0, 0, s, s); ctx.beginPath(); ctx.moveTo(0, s / 2); ctx.lineTo(s, s / 2); ctx.stroke(); for (let i = 0; i < 120; i++) { ctx.fillStyle = `rgba(40,40,40,${0.1 + r.next() * 0.25})`; ctx.beginPath(); ctx.arc(r.next() * s, r.next() * s, 0.6 + r.next() * 1.2, 0, 7); ctx.fill(); } } });
  TEX.metal = makeNoiseTex(52, [210, 210, 210], { amp: 0.06, normal: 1.6, draw: (ctx, s, r) => { for (let x = 0; x < s; x += s / 16) { ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.fillRect(x, 0, s / 48, s); ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fillRect(x + s / 32, 0, s / 64, s); } for (let i = 0; i < 12; i++) { ctx.fillStyle = 'rgba(90,50,20,0.25)'; ctx.fillRect(r.next() * s, r.next() * s, 2 + r.next() * 4, 10 + r.next() * 40); } } });
  TEX.grass = makeNoiseTex(53, [84, 118, 58], { size: SIZE, amp: 0.2, density: 5, dark: 0.24, light: 0.14, normal: 1.2, draw: (ctx, s, r) => {
    for (let i = 0; i < s * s / 60; i++) { ctx.strokeStyle = `rgba(${36 + r.int(0, 80)},${84 + r.int(0, 80)},${24 + r.int(0, 36)},0.55)`; ctx.lineWidth = 1 + r.next(); const x = r.next() * s, y = r.next() * s; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + r.range(-3, 3), y - r.range(3, 8)); ctx.stroke(); }
    blotches(ctx, s, s, 9, r, 'rgba(150,140,70,A)', s * 0.12, 0.22); blotches(ctx, s, s, 8, r, 'rgba(30,60,20,A)', s * 0.16, 0.3);
    for (let i = 0; i < 60; i++) { ctx.fillStyle = r.chance(0.5) ? 'rgba(240,240,220,0.7)' : 'rgba(240,210,70,0.7)'; ctx.fillRect(r.next() * s, r.next() * s, 1.5, 1.5); }
  } });
  TEX.sand = makeNoiseTex(54, [224, 206, 162], { size: SIZE, amp: 0.1, density: 5, normal: 1.6, draw: (ctx, s, r) => {
    ctx.lineWidth = 2; for (let y = 0; y < s; y += 11) { ctx.strokeStyle = `rgba(150,128,88,${0.1 + r.next() * 0.12})`; ctx.beginPath(); const ph = r.next() * 6; for (let x = 0; x <= s; x += 8) ctx.lineTo(x, y + Math.sin(x / s * 6.283 * 3 + ph) * 3); ctx.stroke(); ctx.strokeStyle = 'rgba(255,248,220,0.1)'; ctx.beginPath(); for (let x = 0; x <= s; x += 8) ctx.lineTo(x, y + 3 + Math.sin(x / s * 6.283 * 3 + ph) * 3); ctx.stroke(); }
    for (let i = 0; i < 70; i++) { ctx.fillStyle = `rgba(110,92,64,${0.2 + r.next() * 0.25})`; ctx.beginPath(); ctx.ellipse(r.next() * s, r.next() * s, 3 + r.next() * 3, 2 + r.next() * 2, r.next() * 3, 0, 7); ctx.fill(); }
    for (let i = 0; i < 50; i++) { ctx.fillStyle = 'rgba(250,246,236,0.8)'; ctx.fillRect(r.next() * s, r.next() * s, 1.5, 1.5); }
  } });
  TEX.dirt = makeNoiseTex(55, [128, 108, 84], { amp: 0.2, density: 6, dark: 0.25, normal: 1.8, draw: (ctx, s, r) => { for (let i = 0; i < 90; i++) { ctx.fillStyle = `rgba(${90 + r.int(0, 60)},${86 + r.int(0, 50)},${76 + r.int(0, 40)},0.6)`; ctx.beginPath(); ctx.ellipse(r.next() * s, r.next() * s, 1 + r.next() * 3, 1 + r.next() * 2, r.next() * 3, 0, 7); ctx.fill(); } blotches(ctx, s, s, 6, r, 'rgba(70,90,40,A)', s * 0.12, 0.25); } });
  TEX.wood = makeNoiseTex(56, [150, 118, 84], { amp: 0.1, normal: 1.8, draw: (ctx, s, r) => { for (let x = 0; x < s; x += s / 8) { ctx.fillStyle = `rgba(0,0,0,${0.05 + r.next() * 0.15})`; ctx.fillRect(x, 0, s / 8, s); ctx.fillStyle = 'rgba(30,20,10,0.75)'; ctx.fillRect(x, 0, 2, s); } for (let i = 0; i < 260; i++) { ctx.fillStyle = 'rgba(60,40,20,0.2)'; ctx.fillRect(r.next() * s, r.next() * s, 1, 10 + r.next() * 30); } for (let i = 0; i < 16; i++) { ctx.fillStyle = 'rgba(40,26,14,0.5)'; ctx.beginPath(); ctx.arc(r.next() * s, r.next() * s, 1.5, 0, 7); ctx.fill(); } } });
  TEX.tarmac = makeNoiseTex(57, [72, 74, 78], { amp: 0.14, normal: 1.6, draw: (ctx, s, r) => { ctx.strokeStyle = 'rgba(20,20,22,0.6)'; ctx.lineWidth = 2; ctx.strokeRect(0, 0, s, s); cracks(ctx, s, s, 2, r, 'rgba(12,12,14,0.5)', 1, 8); blotches(ctx, s, s, 5, r, 'rgba(8,8,10,A)', s * 0.14, 0.35); } });
  TEX.storeSigns = null;
  TEX.decals = makeDecals();
  TEX.shopDecals = makeShopDecals();
  TEX.foliage = makeFoliage();
  TEX.billboards = makeBillboards();
  TEX.graffiti = makeGraffiti();
  TEX.glow = radial(64, [[0, 'rgba(255,255,255,1)'], [0.25, 'rgba(255,255,255,0.55)'], [0.6, 'rgba(255,255,255,0.12)'], [1, 'rgba(255,255,255,0)']]);
  TEX.soft = radial(64, [[0, 'rgba(255,255,255,0.9)'], [0.5, 'rgba(255,255,255,0.35)'], [1, 'rgba(255,255,255,0)']]);
  TEX.blob = radial(64, [[0, 'rgba(0,0,0,0.75)'], [0.55, 'rgba(0,0,0,0.45)'], [1, 'rgba(0,0,0,0)']]);
  TEX.smoke = makeSmoke();
  T('textures', t0);
}

// Fictional businesses by the kind of shop they are (the kind picks what the window shows; see facade.js SHOP_KINDS).
export const SHOP_NAMES = {
  store: ['DAILY MART'], diner: ['STARLITE DINER', 'SUNNY SIDE GRILL'],
  cafe: ['CAFE AURA', 'ESPRESSO', 'DONUTS', 'BAYSIDE BAGELS', 'GRIND HOUSE', 'DAILY CRUMB'],
  jeweller: ['GILT & GEM', 'LUXE TIME', 'GOLD COAST JEWELRY'], pawn: ['PAWN & LOAN', 'CASH 4 GOLD', 'GOLDEN HOCK', 'SECOND CHANCE PAWN'],
  tattoo: ['TATTOO', 'INK & IRON', 'BLACK ANCHOR INK'], laundromat: ['LAVANDERIA', 'SUDS CITY', 'SPIN CYCLE'],
  liquor: ['LUCKY 8 LIQUOR', 'BOTTLE KING', 'HARBOR SPIRITS', 'CORNER CORK'], bodega: ['BODEGA', 'MINI MART', 'DELI', 'FISH MARKET'],
  clothes: ['THREADS', 'DENIM DEPOT', 'KICKS', 'BOUTIQUE NOVA', 'SURF SHACK'], bar: ['COCKTAILS', 'THE TIDE POOL', 'LAST CALL', 'SALT & LIME', 'THE BRASS RAIL'],
  barber: ['BARBER', 'CLEAN CUTS', 'KINGS BARBER'], pharmacy: ['FARMACIA', 'CITY DRUG', 'WELLCARE PHARMACY'],
  electronics: ['ELECTRONICS', 'CELL REPAIR', 'PIXEL PLANET', 'FONE ZONE'],
  restaurant: ['EL REY TACOS', 'GOLDEN WOK', "BIG TONY'S PIZZA", 'SUSHI KO', 'PHO SAIGON', 'BURGER BARN', 'NOODLE BAR', 'CURRY HOUSE'],
  books: ['BOOKS', 'VINYL VAULT', 'PAGE TURNER', 'COMIC CRYPT'], florist: ['FLORIST', 'PETAL & STEM'], gym: ['IRON TEMPLE GYM', 'PULSE FITNESS'],
  arcade: ['ORBIT ARCADE', 'PIXEL PALACE'], office: ['CHECK CASHING', 'BAIL BONDS', 'BANK OF VALENCIA', 'TAX & NOTARY', 'TRAVEL AGENCY', 'BAYVIEW REALTY'],
  lobby: ['HOTEL MIRAMAR', 'MOTEL', 'CINEMA'], hardware: ['HARDWARE', 'DISCOUNT TIRES', 'BOLT & NUT'], salon: ['NAILS', 'SALON BELLA', 'LASH LOUNGE'],
};
export const SIGN_KIND = {}; // sign text -> shop kind
for (const k in SHOP_NAMES) for (const n of SHOP_NAMES[k]) SIGN_KIND[n] = k;
// fictional companies whose names crown the towers
export const TOWER_LOGOS = ['HALCYON', 'VANTAGE BANK', 'NORTHWIND', 'ORIEL GROUP', 'CASTELLAN TRUST', 'BAYVIEW CAPITAL', 'SOLANO', 'KESTREL'];
export function buildSignAtlas(poiNames) {
  const generic = [];
  for (const k in SHOP_NAMES) for (const n of SHOP_NAMES[k]) generic.push(n);
  const seen = new Set(), list = [];
  for (const n of [...poiNames, ...generic, ...TOWER_LOGOS]) { if (seen.has(n)) continue; seen.add(n); list.push({ name: n }); }
  // fixed looks for story locations and the tower crowns
  const fix = { "ROSA'S DINER": ['#ff5a4a', '#f2ead8'], 'CLUB ELYSIUM': ['#ff3df0', '#12041c'], 'CROSS AUTO': ['#ffd23d', '#12233a'], 'MERIDIAN': ['#d8b46a', '#0a0c10'], 'QUIKSTOP 24/7': ['#ffffff', '#1a7a44'], 'IRON SIGHTS': ['#ffb03d', '#161412'], 'APEX MOTORS': ['#ff3838', '#0c0c0e'], 'WRENCH WORKS': ['#ff8a3d', '#16100a'], 'NEON LOTUS': ['#3df0ff', '#1a0624'], 'THE RUSTY ANCHOR': ['#ffc98a', '#1c1008'] };
  const logo = [['#ffffff', '#0c1018'], ['#9fd8ff', '#06101a'], ['#ffd88a', '#120c04'], ['#ff6a5a', '#0c0606']];
  for (const l of list) { if (fix[l.name]) { l.style = fix[l.name]; l.font = '"Bebas Neue","Arial Narrow",Impact,sans-serif'; } if (l.name.startsWith('PVPD')) { l.style = ['#ffffff', '#14284a']; } if (/CLINIC|GENERAL|MEDICAL/.test(l.name)) l.style = ['#e03030', '#f4f4f0']; const li = TOWER_LOGOS.indexOf(l.name); if (li >= 0) { l.style = logo[li % 4]; l.font = '"Trebuchet MS",Verdana,sans-serif'; } }
  GENERIC_SIGNS.length = 0; generic.forEach((g) => GENERIC_SIGNS.push(g));
  TEX.signs = makeSigns(list);
}

// ---------------------------------------------------------------- interiors (painted on first use by interiors.js)
// Neutral surfaces tinted per room by vertex colour, plus painted window views (city / sea, day / night).
export function makeInteriorTextures() {
  if (TEX.int) return TEX.int;
  const t0 = performance.now(), I = {}, S = Math.max(256, Math.min(SIZE, 1024));
  const paint = (seed, fn, nrm = 0, size = S) => { const c = canvas(size, size), ctx = c.getContext('2d'), r = new RNG(seed); fn(ctx, size, r); const t = tex(c); if (nrm) t.userData.normal = normalFrom(c, nrm); return t; };
  // 4 x 4 tiles per texture with grout; checker alternates black and white
  const tiles = (checker) => (ctx, s, r) => {
    const n = 4, ts = s / n, g = Math.max(1, s / 256);
    ctx.fillStyle = 'rgb(120,120,116)'; ctx.fillRect(0, 0, s, s);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const dk = checker && (i + j) % 2; const v = dk ? 26 + r.int(0, 10) : 222 + r.int(-10, 8); ctx.fillStyle = 'rgb(' + v + ',' + v + ',' + (v - (dk ? 0 : 4)) + ')'; ctx.fillRect(i * ts + g, j * ts + g, ts - 2 * g, ts - 2 * g); }
    ctx.save(); ctx.globalCompositeOperation = 'source-atop'; speckle(ctx, s, s, s * s / 40, r, 0.06); blotches(ctx, s, s, 6, r, 'rgba(0,0,0,A)', s * 0.25, 0.06); ctx.restore();
    for (let i = 0; i < 4; i++) { ctx.strokeStyle = 'rgba(0,0,0,0.18)'; ctx.lineWidth = 0.8 * g; ctx.beginPath(); let x = r.next() * s, y = r.next() * s; ctx.moveTo(x, y); for (let k = 0; k < 5; k++) { x += r.range(-14, 14) * g; y += r.range(-14, 14) * g; ctx.lineTo(x, y); } ctx.stroke(); }
  };
  I.tile = paint(301, tiles(false), 1.6); I.checker = paint(302, tiles(true), 1.6);
  I.carpet = paint(303, (ctx, s, r) => { ctx.fillStyle = 'rgb(150,150,150)'; ctx.fillRect(0, 0, s, s); for (let i = 0; i < s * s / 3; i++) { const v = 110 + r.int(0, 90); ctx.fillStyle = 'rgba(' + v + ',' + v + ',' + v + ',0.5)'; ctx.fillRect(r.next() * s, r.next() * s, 1.5, 1.5); } ctx.strokeStyle = 'rgba(0,0,0,0.08)'; ctx.lineWidth = s / 128; for (let k = 0; k < 4; k++) { ctx.beginPath(); ctx.moveTo(0, k * s / 4); ctx.lineTo(s, k * s / 4); ctx.moveTo(k * s / 4, 0); ctx.lineTo(k * s / 4, s); ctx.stroke(); } blotches(ctx, s, s, 10, r, 'rgba(0,0,0,A)', s * 0.2, 0.06); }, 0.9);
  I.plaster = paint(304, (ctx, s, r) => { ctx.fillStyle = 'rgb(214,212,206)'; ctx.fillRect(0, 0, s, s); blotches(ctx, s, s, 30, r, 'rgba(0,0,0,A)', s * 0.18, 0.035); blotches(ctx, s, s, 30, r, 'rgba(255,255,255,A)', s * 0.18, 0.05); speckle(ctx, s, s, s * s / 30, r, 0.05); for (let i = 0; i < 3; i++) { ctx.strokeStyle = 'rgba(60,50,40,0.12)'; ctx.lineWidth = 1; ctx.beginPath(); let x = r.next() * s, y = r.next() * s; ctx.moveTo(x, y); for (let k = 0; k < 6; k++) { x += r.range(-10, 10); y += r.range(4, 16); ctx.lineTo(x, y); } ctx.stroke(); } }, 0.8);
  I.wallpaper = paint(305, (ctx, s, r) => { ctx.fillStyle = 'rgb(222,214,196)'; ctx.fillRect(0, 0, s, s); const n = 8, sw = s / n; for (let i = 0; i < n; i++) { ctx.fillStyle = i % 2 ? 'rgba(150,120,90,0.16)' : 'rgba(255,255,255,0.08)'; ctx.fillRect(i * sw, 0, sw * 0.5, s); } ctx.fillStyle = 'rgba(140,100,80,0.22)'; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const x = (i + 0.75) * sw, y = (j + 0.5 + (i % 2) * 0.5) * sw; ctx.beginPath(); ctx.ellipse(x, y, sw * 0.12, sw * 0.2, 0, 0, 7); ctx.fill(); ctx.beginPath(); ctx.ellipse(x, y - sw * 0.25, sw * 0.05, sw * 0.08, 0, 0, 7); ctx.fill(); } blotches(ctx, s, s, 12, r, 'rgba(90,70,40,A)', s * 0.2, 0.06); });
  I.ceiling = paint(306, (ctx, s, r) => { ctx.fillStyle = 'rgb(226,224,218)'; ctx.fillRect(0, 0, s, s); speckle(ctx, s, s, s * s / 8, r, 0.12, false, true); ctx.fillStyle = 'rgb(180,180,176)'; const n = 2, ts = s / n, g = Math.max(2, s / 128); for (let k = 0; k <= n; k++) { ctx.fillRect(k * ts - g / 2, 0, g, s); ctx.fillRect(0, k * ts - g / 2, s, g); } blotches(ctx, s, s, 3, r, 'rgba(150,120,60,A)', s * 0.1, 0.08); }, 1.0);
  I.marble = paint(307, (ctx, s, r) => { ctx.fillStyle = 'rgb(232,230,226)'; ctx.fillRect(0, 0, s, s); blotches(ctx, s, s, 20, r, 'rgba(120,120,125,A)', s * 0.3, 0.05); for (let i = 0; i < 14; i++) { ctx.strokeStyle = 'rgba(90,90,100,' + (0.12 + r.next() * 0.25) + ')'; ctx.lineWidth = 0.6 + r.next() * 2; ctx.beginPath(); let x = r.next() * s, y = 0; ctx.moveTo(x, y); while (y < s) { x += r.range(-18, 18); y += r.range(8, 26); ctx.lineTo(x, y); } ctx.stroke(); } ctx.strokeStyle = 'rgba(60,60,60,0.35)'; ctx.lineWidth = Math.max(1, s / 300); ctx.strokeRect(0, 0, s, s); }, 1.0);
  I.wood = paint(308, (ctx, s, r) => { const n = 6, pw = s / n; for (let i = 0; i < n; i++) { const v = 150 + r.int(-30, 25); ctx.fillStyle = 'rgb(' + v + ',' + (v * 0.74 | 0) + ',' + (v * 0.5 | 0) + ')'; ctx.fillRect(i * pw, 0, pw, s); for (let k = 0; k < 40; k++) { ctx.fillStyle = 'rgba(60,36,18,' + (0.05 + r.next() * 0.12) + ')'; ctx.fillRect(i * pw + r.next() * pw, 0, 1 + r.next() * 2, s); } ctx.fillStyle = 'rgba(30,18,8,0.7)'; ctx.fillRect(i * pw, 0, Math.max(1, s / 300), s); const cut = r.next() * s; ctx.fillRect(i * pw, cut, pw, Math.max(1, s / 300)); } blotches(ctx, s, s, 10, r, 'rgba(0,0,0,A)', s * 0.15, 0.06); }, 1.2);
  // window views: 2:1, u spans 32 m of wall
  const view = (night, sea) => {
    const W = Math.min(1024, S * 2), H = W / 2, c = canvas(W, H), ctx = c.getContext('2d'), r = new RNG(sea ? 410 : 400);
    const sk = ctx.createLinearGradient(0, 0, 0, H);
    if (night) { sk.addColorStop(0, '#05070f'); sk.addColorStop(0.55, '#141a30'); sk.addColorStop(0.7, '#3a2a3a'); sk.addColorStop(1, '#0a0a10'); } else { sk.addColorStop(0, '#5a8ccc'); sk.addColorStop(0.6, '#a8c8e4'); sk.addColorStop(1, '#d8dcdc'); }
    ctx.fillStyle = sk; ctx.fillRect(0, 0, W, H);
    const hz = H * (sea ? 0.6 : 0.72);
    if (sea) {
      const sg = ctx.createLinearGradient(0, hz, 0, H); if (night) { sg.addColorStop(0, '#0c1424'); sg.addColorStop(1, '#03060c'); } else { sg.addColorStop(0, '#5f8fb0'); sg.addColorStop(1, '#2a5a7a'); }
      ctx.fillStyle = sg; ctx.fillRect(0, hz, W, H - hz);
      for (let i = 0; i < 260; i++) { ctx.fillStyle = night ? 'rgba(160,170,220,0.18)' : 'rgba(255,255,255,0.35)'; const y = hz + Math.pow(r.next(), 2) * (H - hz); ctx.fillRect(r.next() * W, y, 4 + r.next() * 14, 1); }
      for (let i = 0; i < 4; i++) { const x = r.next() * W, y = hz + 4 + r.next() * 12; ctx.fillStyle = night ? '#ffd890' : '#f4f4f0'; ctx.fillRect(x, y, 6, 2); }
      if (!night) for (let i = 0; i < 6; i++) { ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.beginPath(); ctx.ellipse(r.next() * W, H * r.range(0.1, 0.4), W * r.range(0.04, 0.1), H * 0.025, 0, 0, 7); ctx.fill(); }
    } else {
      for (let layer = 0; layer < 3; layer++) {
        const base = hz + layer * H * 0.06, n = 22 + layer * 10;
        for (let i = 0; i < n; i++) {
          const bw = W * r.range(0.025, 0.07) * (1 + layer * 0.3), x = r.next() * W, bh = H * r.range(0.12, 0.55) * (1 - layer * 0.18);
          const v = night ? 10 + layer * 6 : 200 - layer * 22 + r.int(-14, 14);
          ctx.fillStyle = night ? 'rgb(' + v + ',' + (v + 2) + ',' + (v + 8) + ')' : 'rgb(' + (v - 10) + ',' + (v - 2) + ',' + (v + 12) + ')'; ctx.fillRect(x, base - bh, bw, bh + H);
          const wr = Math.max(2, W / 400), rows = Math.floor(bh / (wr * 3)), cols = Math.floor(bw / (wr * 2.5));
          for (let a = 0; a < cols; a++) for (let b = 0; b < rows; b++) { const lit = night ? r.chance(0.28) : r.chance(0.5); if (!lit) continue; ctx.fillStyle = night ? (r.chance(0.8) ? 'rgba(255,214,150,0.85)' : 'rgba(190,220,255,0.8)') : 'rgba(' + (90 + layer * 10) + ',' + (115 + layer * 10) + ',' + (140 + layer * 8) + ',0.75)'; ctx.fillRect(x + a * wr * 2.5 + wr * 0.6, base - bh + b * wr * 3 + wr, wr * 1.3, wr * 1.6); }
          if (night && bh > H * 0.4 && r.chance(0.5)) { ctx.fillStyle = '#ff3020'; ctx.fillRect(x + bw / 2 - 1, base - bh - 3, 3, 3); }
        }
      }
      ctx.fillStyle = night ? '#07080c' : '#9aa0a6'; ctx.fillRect(0, hz + H * 0.17, W, H);
    }
    return tex(c, { repeat: true });
  };
  I.viewDay = view(false, false); I.viewNight = view(true, false); I.seaDay = view(false, true); I.seaNight = view(true, true);
  T('interior textures', t0);
  return (TEX.int = I);
}
