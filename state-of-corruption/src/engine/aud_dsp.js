// Offline DSP kit for the procedural sound bank: seeded noise, biquads, modal resonators, envelopes,
// seamless loops, reverb impulse responses and WAV export. Everything here runs in plain JS on Float32Arrays.
export const TAU = Math.PI * 2;

// xorshift32: fast, seedable, good enough for audio noise
export function rng(seed = 1) {
  let x = (seed * 2654435761) | 0 || 0x2545f491;
  return () => { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return (x >>> 0) / 4294967296; };
}
export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const mtof = (n) => 440 * Math.pow(2, (n - 69) / 12);

// RBJ cookbook biquad, transposed direct form II. types: lp hp bp (0 dB peak) notch pk ls hs ap
export class BQ {
  constructor(type, f, q = 0.707, sr = 44100, db = 0) { this.z1 = 0; this.z2 = 0; this.set(type, f, q, sr, db); }
  set(type, f, q = 0.707, sr = 44100, db = 0) {
    const w = TAU * clamp(f, 5, sr * 0.47) / sr, cw = Math.cos(w), sw = Math.sin(w), al = sw / (2 * q), A = Math.pow(10, db / 40);
    let b0, b1, b2, a0, a1, a2;
    switch (type) {
      case 'hp': b0 = (1 + cw) / 2; b1 = -(1 + cw); b2 = b0; a0 = 1 + al; a1 = -2 * cw; a2 = 1 - al; break;
      case 'bp': b0 = al; b1 = 0; b2 = -al; a0 = 1 + al; a1 = -2 * cw; a2 = 1 - al; break;
      case 'notch': b0 = 1; b1 = -2 * cw; b2 = 1; a0 = 1 + al; a1 = -2 * cw; a2 = 1 - al; break;
      case 'ap': b0 = 1 - al; b1 = -2 * cw; b2 = 1 + al; a0 = 1 + al; a1 = -2 * cw; a2 = 1 - al; break;
      case 'pk': b0 = 1 + al * A; b1 = -2 * cw; b2 = 1 - al * A; a0 = 1 + al / A; a1 = -2 * cw; a2 = 1 - al / A; break;
      case 'ls': { const s = 2 * Math.sqrt(A) * al; b0 = A * ((A + 1) - (A - 1) * cw + s); b1 = 2 * A * ((A - 1) - (A + 1) * cw); b2 = A * ((A + 1) - (A - 1) * cw - s); a0 = (A + 1) + (A - 1) * cw + s; a1 = -2 * ((A - 1) + (A + 1) * cw); a2 = (A + 1) + (A - 1) * cw - s; break; }
      case 'hs': { const s = 2 * Math.sqrt(A) * al; b0 = A * ((A + 1) + (A - 1) * cw + s); b1 = -2 * A * ((A - 1) + (A + 1) * cw); b2 = A * ((A + 1) + (A - 1) * cw - s); a0 = (A + 1) - (A - 1) * cw + s; a1 = 2 * ((A - 1) - (A + 1) * cw); a2 = (A + 1) - (A - 1) * cw - s; break; }
      default: b0 = (1 - cw) / 2; b1 = 1 - cw; b2 = b0; a0 = 1 + al; a1 = -2 * cw; a2 = 1 - al;
    }
    this.b0 = b0 / a0; this.b1 = b1 / a0; this.b2 = b2 / a0; this.a1 = a1 / a0; this.a2 = a2 / a0;
    return this;
  }
  p(x) { const y = this.b0 * x + this.z1; this.z1 = this.b1 * x - this.a1 * y + this.z2; this.z2 = this.b2 * x - this.a2 * y; return y; }
  run(a, i0 = 0, i1 = a.length) { for (let i = i0; i < i1; i++) a[i] = this.p(a[i]); return a; }
}
// one-pole low/high pass
export class OP {
  constructor(fc, sr) { this.y = 0; this.set(fc, sr); }
  set(fc, sr) { this.a = 1 - Math.exp(-TAU * fc / sr); return this; }
  lp(x) { return (this.y += this.a * (x - this.y)); }
  hp(x) { return x - (this.y += this.a * (x - this.y)); }
}
// Paul Kellet's economy pink noise
export function pinkGen(r) {
  let b0 = 0, b1 = 0, b2 = 0;
  return () => { const w = r() * 2 - 1; b0 = 0.99765 * b0 + w * 0.099046; b1 = 0.963 * b1 + w * 0.2965164; b2 = 0.57 * b2 + w * 1.0526913; return (b0 + b1 + b2 + w * 0.1848) * 0.2; };
}
export function brownGen(r) { let l = 0; return () => { l = (l + 0.02 * (r() * 2 - 1)) / 1.02; return l * 3.5; }; }
// fast soft clip
export const sat = (x) => (x > 3 ? 1 : x < -3 ? -1 : x * (27 + x * x) / (27 + 9 * x * x));

export const buf = (sec, sr) => new Float32Array(Math.max(1, Math.round(sec * sr)));
// add a decaying sinusoid (modal resonance) starting at sample i0
export function modal(out, i0, f, tau, amp, sr, phase = 0, glide = 0) {
  const n = Math.min(out.length - i0, Math.ceil(tau * sr * 7)); if (n <= 0) return;
  if (glide) { let ph = phase; const k = Math.exp(-1 / (tau * sr)); let e = amp; for (let i = 0; i < n; i++) { out[i0 + i] += e * Math.sin(ph); ph += TAU * f * (1 + glide * Math.exp(-i / (sr * 0.03))) / sr; e *= k; } return; }
  const w = TAU * f / sr, r = Math.exp(-1 / (tau * sr)), c = 2 * r * Math.cos(w), r2 = r * r;
  let y2 = amp * Math.sin(phase), y1 = amp * r * Math.sin(w + phase);
  out[i0] += y2; if (n > 1) out[i0 + 1] += y1;
  for (let i = 2; i < n; i++) { const y = c * y1 - r2 * y2; out[i0 + i] += y; y2 = y1; y1 = y; }
}
// filtered noise burst with exponential decay; env attack in seconds
export function burst(out, i0, sr, r, { dur = 0.1, att = 0.001, tau = 0.03, amp = 1, f = 2000, q = 0.7, type = 'bp', f1 = 0, color = 'w' } = {}) {
  const n = Math.min(out.length - i0, Math.round(dur * sr)); if (n <= 0) return;
  const bq = new BQ(type, f, q, sr), na = Math.max(1, att * sr), k = Math.exp(-1 / (tau * sr)), gen = color === 'p' ? pinkGen(r) : color === 'b' ? brownGen(r) : null;
  let e = 1;
  for (let i = 0; i < n; i++) {
    if (f1 && (i & 31) === 0) bq.set(type, f * Math.pow(f1 / f, i / n), q, sr);
    const a = i < na ? i / na : (e *= k);
    out[i0 + i] += bq.p(gen ? gen() : r() * 2 - 1) * a * amp;
  }
}
// sine/tri "thump": pitch sweep f0 -> f1 with time constant ts, amplitude decay tau
export function thump(out, i0, sr, f0, f1, ts, tau, amp, dur = tau * 6) {
  const n = Math.min(out.length - i0, Math.round(dur * sr)); let ph = 0; const k = Math.exp(-1 / (tau * sr));
  let e = amp; for (let i = 0; i < n; i++) { const f = f1 + (f0 - f1) * Math.exp(-i / (ts * sr)); ph += TAU * f / sr; const a = i < 24 ? i / 24 : 1; out[i0 + i] += Math.sin(ph) * e * a; e *= k; }
}
export function peak(a) { let m = 0; for (let i = 0; i < a.length; i++) { const v = a[i] < 0 ? -a[i] : a[i]; if (v > m) m = v; } return m; }
export function rms(a) { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * a[i]; return Math.sqrt(s / a.length); }
export function norm(a, p = 0.9) { const m = peak(a); if (m > 1e-9) { const k = p / m; for (let i = 0; i < a.length; i++) a[i] *= k; } return a; }
export function normRms(a, target = 0.2) { const m = rms(a); if (m > 1e-9) { const k = target / m; for (let i = 0; i < a.length; i++) a[i] *= k; } return a; }
export function dcBlock(a, sr, fc = 18) { const h = new OP(fc, sr); for (let i = 0; i < a.length; i++) a[i] = h.hp(a[i]); return a; }
export function fadeEdges(a, sr, fin = 0.002, fout = 0.01) {
  const ni = Math.min(a.length, Math.round(fin * sr)), no = Math.min(a.length, Math.round(fout * sr));
  for (let i = 0; i < ni; i++) a[i] *= i / ni; for (let i = 0; i < no; i++) a[a.length - 1 - i] *= i / no; return a;
}
// a rendered sound of length L + X, folded into a seamless loop of length L (equal-power crossfade of the overhang)
export function foldLoop(a, X) {
  const L = a.length - X, o = new Float32Array(L);
  for (let i = 0; i < L; i++) o[i] = a[i];
  for (let i = 0; i < X; i++) { const t = i / X, gi = Math.sin(t * Math.PI / 2), go = Math.cos(t * Math.PI / 2); o[i] = a[i] * gi + a[L + i] * go; }
  return o;
}
// scatter `count` grains over [t0,t1] seconds, density shaped by env(t01). fn(out, i0, k01) draws one grain
export function scatter(out, sr, r, count, t0, t1, fn, env = null) {
  for (let k = 0; k < count; k++) {
    let u = r(); if (env) { let tries = 0; while (r() > env(u) && tries++ < 8) u = r(); }
    const i0 = Math.round((t0 + (t1 - t0) * u) * sr); if (i0 < out.length) fn(out, i0, u);
  }
}
// delay-line echoes baked into a buffer (for distant guns, ship horns): taps [[sec, gain, lpHz]]
export function echoes(a, sr, taps) {
  const src = a.slice();
  for (const [s, g, lp] of taps) { const d = Math.round(s * sr), f = new OP(lp || 3000, sr); for (let i = 0; i + d < a.length; i++) a[i + d] += f.lp(src[i]) * g; }
  return a;
}

// ---- reverb impulse responses: three band-limited decays, early reflections and optional flutter echo
// o: { len, rt (RT60 s), hiRt, loRt, pre (s), er: [[s, g]], flutter: [period, count, g], width, damp }
export function makeIR(sr, o, seed = 7) {
  const r = rng(seed), len = Math.round((o.len || 1.5) * sr), L = new Float32Array(len), R = new Float32Array(len);
  const rt = o.rt || 1.2, hiRt = o.hiRt || rt * 0.45, loRt = o.loRt || rt * 1.1, pre = Math.round((o.pre || 0.01) * sr), width = o.width ?? 1;
  const kM = Math.exp(-6.9 / (rt * sr)), kH = Math.exp(-6.9 / (hiRt * sr)), kL = Math.exp(-6.9 / (loRt * sr));
  const fl = new OP(250, sr), fh = new OP(3200, sr), fl2 = new OP(250, sr), fh2 = new OP(3200, sr);
  let eM = 1, eH = 1, eL = 1;
  const att = Math.round(0.006 * sr);
  for (let i = pre; i < len; i++) {
    const nl = r() * 2 - 1, nr = r() * 2 - 1, m = nl * width + nr * (1 - width), wR = nr * width + nl * (1 - width);
    const lo1 = fl.lp(m), hi1 = m - fh.lp(m), mid1 = m - lo1 - hi1, lo2 = fl2.lp(wR), hi2 = wR - fh2.lp(wR), mid2 = wR - lo2 - hi2;
    const a = i - pre < att ? (i - pre) / att : 1;
    L[i] = (lo1 * eL + mid1 * eM + hi1 * eH) * a; R[i] = (lo2 * eL + mid2 * eM + hi2 * eH) * a;
    eM *= kM; eH *= kH; eL *= kL;
  }
  const tap = (s, g, pan) => { const i = Math.round(s * sr); if (i >= len - 64) return; const f = new OP(o.erLp || 5000, sr); for (let j = 0; j < 48; j++) { const v = f.lp(j < 3 ? (r() * 2 - 1) : 0) * g * 3; L[i + j] += v * (1 - pan); R[i + j] += v * (1 + pan); } };
  if (o.er) for (const [s, g] of o.er) tap(s, g * (0.7 + r() * 0.6), (r() - 0.5) * 0.8);
  if (o.flutter) { const [p, n, g] = o.flutter; for (let k = 1; k <= n; k++) tap(k * p * (0.97 + r() * 0.06), g * Math.pow(0.72, k), k % 2 ? -0.5 : 0.5); }
  // normalise to unit energy so the ConvolverNode wet level is set by the return gain alone
  let e = 0; for (let i = 0; i < len; i++) e += L[i] * L[i] + R[i] * R[i];
  const k = 1 / Math.sqrt(e / 2 + 1e-9) * 0.5; for (let i = 0; i < len; i++) { L[i] *= k; R[i] *= k; }
  fadeEdges(L, sr, 0, 0.05); fadeEdges(R, sr, 0, 0.05);
  return [L, R];
}

// 16-bit PCM WAV, base64 encoded (used by the automated audio checks)
export function wavBase64(chans, sr) {
  const n = chans[0].length, ch = chans.length, bytes = 44 + n * ch * 2, b = new Uint8Array(bytes), dv = new DataView(b.buffer);
  const w = (o, s) => { for (let i = 0; i < s.length; i++) b[o + i] = s.charCodeAt(i); };
  w(0, 'RIFF'); dv.setUint32(4, bytes - 8, true); w(8, 'WAVEfmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, ch, true);
  dv.setUint32(24, sr, true); dv.setUint32(28, sr * ch * 2, true); dv.setUint16(32, ch * 2, true); dv.setUint16(34, 16, true); w(36, 'data'); dv.setUint32(40, n * ch * 2, true);
  let o = 44; for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) { const v = Math.max(-1, Math.min(1, chans[c][i])); dv.setInt16(o, v < 0 ? v * 32768 : v * 32767, true); o += 2; }
  let s = ''; const CH = 0x8000; for (let i = 0; i < b.length; i += CH) s += String.fromCharCode.apply(null, b.subarray(i, i + CH));
  return btoa(s);
}
