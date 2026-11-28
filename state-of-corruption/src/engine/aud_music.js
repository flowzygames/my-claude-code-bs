// Music: four radio stations with written-out song forms, a title theme, an adaptive mission/chase/combat score
// and musical stings. Songs are composed bar by bar from seeded generators and rendered ahead in short chunks on
// OfflineAudioContexts (drums from a JS-synthesized kit, synths from native oscillators, plate/room reverbs,
// ping-pong delay, sidechain pumping and a glue compressor per chunk), then streamed back to back.
import { TAU, rng, BQ, OP, pinkGen, sat, buf, modal, burst, thump, norm, dcBlock, fadeEdges, foldLoop, makeIR, mtof, clamp } from './aud_dsp.js';

export const MSR = 32000; // music render rate (FM radio bandwidth)
const NOTE = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 };
const QUAL = [['maj9', [0, 4, 7, 11, 14]], ['maj7', [0, 4, 7, 11]], ['m7b5', [0, 3, 6, 10]], ['m9', [0, 3, 7, 10, 14]], ['m11', [0, 3, 7, 10, 14, 17]], ['m7', [0, 3, 7, 10]], ['m6', [0, 3, 7, 9]], ['madd9', [0, 3, 7, 14]], ['m', [0, 3, 7]], ['7b9', [0, 4, 7, 10, 13]], ['13', [0, 4, 7, 10, 14, 21]], ['9', [0, 4, 7, 10, 14]], ['7', [0, 4, 7, 10]], ['sus4', [0, 5, 7]], ['sus2', [0, 2, 7]], ['dim', [0, 3, 6]], ['add9', [0, 4, 7, 14]], ['6', [0, 4, 7, 9]], ['', [0, 4, 7]]];
const _ch = new Map();
export function chord(sym) {
  let c = _ch.get(sym); if (c) return c;
  const m = /^([A-G][b#]?)(.*)$/.exec(sym), pc = NOTE[m[1]], q = m[2];
  const iv = (QUAL.find(([k]) => q === k) || QUAL.find(([k]) => k && q.startsWith(k)) || QUAL[QUAL.length - 1])[1];
  c = { sym, pc, iv, minor: iv[1] === 3 }; _ch.set(sym, c); return c;
}
const nearPc = (pc, c) => { const b = c - ((c - pc) % 12 + 12) % 12; return c - b > 6 ? b + 12 : b; };
export function voicing(ch, center = 62, top = 4) {
  const base = nearPc(ch.pc, center - 5);
  return ch.iv.slice(0, top).map((i) => base + i).map((x) => (x > center + 9 ? x - 12 : x)).sort((a, b) => a - b);
}
const bassOf = (ch, lo = 33) => lo + ((ch.pc - lo) % 12 + 12) % 12;
const SCALE = { minor: [0, 2, 3, 5, 7, 8, 10], dorian: [0, 2, 3, 5, 7, 9, 10], major: [0, 2, 4, 5, 7, 9, 11], mixo: [0, 2, 4, 5, 7, 9, 10], hmin: [0, 2, 3, 5, 7, 8, 11], blues: [0, 3, 5, 6, 7, 10] };
function scaleNotes(root, mode, lo, hi) { const s = SCALE[mode] || SCALE.minor, out = []; for (let n = lo; n <= hi; n++) if (s.includes(((n - root) % 12 + 12) % 12)) out.push(n); return out; }
const near = (arr, x) => { let b = arr[0], d = 1e9; for (const v of arr) { const e = Math.abs(v - x); if (e < d) { d = e; b = v; } } return b; };

// ------------------------------------------------------------------ drum kit (rendered once in JS)
const crush = (a, bits) => { const q = Math.pow(2, bits - 1); for (let i = 0; i < a.length; i++) a[i] = Math.round(a[i] * q) / q; return a; };
const satK = (a, k) => { for (let i = 0; i < a.length; i++) a[i] = sat(a[i] * k); return a; };
function metal(o, sr, tau, scale = 1) { const fr = [205.3, 304.4, 369.6, 522.7, 540, 800].map((f) => f * scale), ph = fr.map(() => 0), bp = new BQ('bp', 9500, 1.2, sr), hp = new BQ('hp', 7200, 0.7, sr), k = Math.exp(-1 / (tau * sr)); let e = 1; for (let i = 0; i < o.length; i++) { let s = 0; for (let j = 0; j < 6; j++) { ph[j] += fr[j] / sr; s += (ph[j] % 1) < 0.5 ? 1 : -1; } o[i] += hp.p(bp.p(s / 6)) * e * Math.min(1, i / 8); e *= k; } return o; }
function cymbal(o, sr, r, tau, lo = 400, hi = 9000, n = 40) { for (let k = 0; k < n; k++) { const f = lo * Math.pow(hi / lo, r()); modal(o, 0, f, tau * (0.4 + 0.6 * (1 - Math.log(f / lo) / Math.log(hi / lo))) * (0.7 + 0.6 * r()), 0.06 * Math.pow(lo / f, 0.2), sr, r() * TAU); } return o; }
const KIT = {
  kick_pop: (r, sr) => { const o = buf(0.5, sr); thump(o, 0, sr, 210, 55, 0.012, 0.16, 1); burst(o, 0, sr, r, { dur: 0.01, tau: 0.002, amp: 0.45, f: 3500, type: 'hp' }); return satK(o, 1.5); },
  kick_house: (r, sr) => { const o = buf(0.6, sr); thump(o, 0, sr, 175, 48, 0.011, 0.22, 1); burst(o, 0, sr, r, { dur: 0.008, tau: 0.0015, amp: 0.35, f: 3800, q: 1 }); return satK(o, 1.9); },
  kick_dusty: (r, sr) => { const o = buf(0.55, sr); thump(o, 0, sr, 135, 47, 0.016, 0.2, 1); burst(o, 0, sr, r, { dur: 0.05, tau: 0.03, amp: 0.3, f: 500, type: 'lp', color: 'b' }); new BQ('lp', 3200, 0.7, sr).run(o); return crush(satK(o, 2), 9); },
  kick_jazz: (r, sr) => { const o = buf(0.35, sr); thump(o, 0, sr, 110, 66, 0.01, 0.09, 0.8); burst(o, 0, sr, r, { dur: 0.06, tau: 0.02, amp: 0.3, f: 300, type: 'lp', color: 'p' }); return o; },
  kick_808: (r, sr) => { const o = buf(1.6, sr); thump(o, 0, sr, 125, 44, 0.02, 0.7, 1, 1.6); return satK(o, 1.6); },
  snare_pop: (r, sr) => { const o = buf(0.45, sr); modal(o, 0, 185, 0.06, 0.5, sr); modal(o, 0, 330, 0.04, 0.3, sr); burst(o, 0, sr, r, { dur: 0.35, att: 0.0005, tau: 0.09, amp: 0.9, f: 3500, q: 0.6 }); burst(o, 0, sr, r, { dur: 0.1, tau: 0.03, amp: 0.3, f: 6500, type: 'hp' }); return satK(o, 1.4); },
  snare_dusty: (r, sr) => { const o = buf(0.45, sr); modal(o, 0, 175, 0.07, 0.5, sr); burst(o, 0, sr, r, { dur: 0.35, tau: 0.11, amp: 0.85, f: 5000, type: 'lp', color: 'p' }); burst(o, 0, sr, r, { dur: 0.15, tau: 0.05, amp: 0.4, f: 1500, q: 0.9 }); new BQ('lp', 7000, 0.7, sr).run(o); return crush(satK(o, 2), 9); },
  clap: (r, sr) => { const o = buf(0.4, sr); for (let k = 0; k < 4; k++) burst(o, Math.round(k * 0.0095 * sr), sr, r, { dur: 0.02, tau: 0.005, amp: 0.8, f: 1250, q: 1.4 }); burst(o, Math.round(0.028 * sr), sr, r, { dur: 0.3, tau: 0.08, amp: 0.6, f: 1350, q: 1.1 }); return o; },
  rim: (r, sr) => { const o = buf(0.12, sr); modal(o, 0, 1700, 0.012, 0.6, sr); modal(o, 0, 3400, 0.006, 0.3, sr); burst(o, 0, sr, r, { dur: 0.005, tau: 0.001, amp: 0.5, f: 4000, type: 'hp' }); return o; },
  hat_c: (r, sr) => { const o = buf(0.12, sr); metal(o, sr, 0.022); burst(o, 0, sr, r, { dur: 0.06, tau: 0.012, amp: 0.15, f: 8000, type: 'hp' }); return o; },
  hat_o: (r, sr) => { const o = buf(0.7, sr); metal(o, sr, 0.18); burst(o, 0, sr, r, { dur: 0.5, tau: 0.12, amp: 0.12, f: 8000, type: 'hp' }); return o; },
  shaker: (r, sr) => { const o = buf(0.14, sr); burst(o, 0, sr, r, { dur: 0.13, att: 0.012, tau: 0.035, amp: 0.6, f: 6500, q: 1.2 }); return o; },
  ride: (r, sr) => { const o = buf(2.6, sr); cymbal(o, sr, r, 1.8, 350, 9000, 46); modal(o, 0, 5200, 0.25, 0.08, sr); burst(o, 0, sr, r, { dur: 0.02, tau: 0.004, amp: 0.2, f: 6000, type: 'hp' }); new BQ('hp', 300, 0.7, sr).run(o); return o; },
  brush_tap: (r, sr) => { const o = buf(0.15, sr); burst(o, 0, sr, r, { dur: 0.14, att: 0.002, tau: 0.04, amp: 0.6, f: 3200, q: 0.8, color: 'p' }); return o; },
  brush_sweep: (r, sr) => { const o = buf(0.45, sr); burst(o, 0, sr, r, { dur: 0.42, att: 0.14, tau: 0.12, amp: 0.5, f: 2600, q: 0.7, color: 'p' }); return o; },
  tom_l: (r, sr) => { const o = buf(0.6, sr); thump(o, 0, sr, 150, 95, 0.02, 0.24, 0.9); burst(o, 0, sr, r, { dur: 0.06, tau: 0.02, amp: 0.3, f: 2000, type: 'lp' }); return satK(o, 1.3); },
  tom_h: (r, sr) => { const o = buf(0.5, sr); thump(o, 0, sr, 220, 150, 0.02, 0.2, 0.9); burst(o, 0, sr, r, { dur: 0.05, tau: 0.02, amp: 0.3, f: 2500, type: 'lp' }); return satK(o, 1.3); },
  crash: (r, sr) => { const o = buf(2.8, sr); burst(o, 0, sr, r, { dur: 2.7, att: 0.001, tau: 0.8, amp: 0.55, f: 3800, type: 'hp' }); cymbal(o, sr, r, 1.1, 1800, 9500, 30); new BQ('lp', 11000, 0.7, sr).run(o); return o; },
  taiko: (r, sr) => { const o = buf(1.3, sr); thump(o, 0, sr, 95, 54, 0.02, 0.36, 1, 1.3); burst(o, 0, sr, r, { dur: 0.15, tau: 0.04, amp: 0.5, f: 900, type: 'lp' }); modal(o, 0, 160, 0.2, 0.3, sr); return satK(o, 1.5); },
  timp: (r, sr) => { const o = buf(2.2, sr); thump(o, 0, sr, 92, 86, 0.05, 1.1, 0.9, 2.2); for (const [m, t] of [[1.5, 0.8], [1.98, 0.6], [2.44, 0.4]]) modal(o, 0, 86 * m, t, 0.25, sr, r() * TAU); burst(o, 0, sr, r, { dur: 0.08, tau: 0.02, amp: 0.25, f: 800, type: 'lp' }); return o; },
  snap: (r, sr) => { const o = buf(0.12, sr); burst(o, 0, sr, r, { dur: 0.05, tau: 0.008, amp: 0.8, f: 2300, q: 2 }); burst(o, 0, sr, r, { dur: 0.004, tau: 0.001, amp: 0.4, f: 5000, type: 'hp' }); return o; },
  vinyl: (r, sr) => { const o = buf(4.3, sr), p = pinkGen(r), hp = new BQ('hp', 1800, 0.7, sr); for (let i = 0; i < o.length; i++) o[i] = hp.p(p()) * 0.05; for (let k = 0; k < 260; k++) { const i = Math.floor(r() * (o.length - 20)), a = r() < 0.05 ? 0.6 : 0.12 * r(); for (let m = 0; m < 6; m++) o[i + m] += (r() * 2 - 1) * a * (1 - m / 6); } return foldLoop(o, Math.round(0.3 * sr)); },
};
KIT.rev_crash = (r, sr) => { const c = KIT.crash(r, sr), o = buf(2.2, sr); for (let i = 0; i < o.length; i++) o[i] = c[o.length - 1 - i] * (i / o.length); fadeEdges(o, sr, 0.3, 0.002); return o; };

// ------------------------------------------------------------------ shared buffers & impulse responses
const IRS = { plate: { len: 1.4, rt: 1.4, hiRt: 0.9, pre: 0.012, width: 0.8 }, room: { len: 1.0, rt: 0.6, hiRt: 0.35, pre: 0.006, er: [[0.011, 0.5], [0.017, 0.4], [0.023, 0.3]] }, hall: { len: 2.4, rt: 2.2, hiRt: 1.2, pre: 0.025, width: 0.9 }, club: { len: 1.6, rt: 1.2, hiRt: 0.6, pre: 0.01, er: [[0.015, 0.4], [0.029, 0.3]] }, jazz: { len: 1.6, rt: 1.15, hiRt: 0.55, pre: 0.014, er: [[0.009, 0.4], [0.021, 0.35], [0.033, 0.25]] }, gated: { len: 0.32, rt: 3, hiRt: 2, pre: 0.002 } };
export class MusicLib {
  constructor(mk) { this.mk = mk; this.kit = {}; this.ir = {}; this._noise = null; }
  // mk(channels: Float32Array[], sr) -> AudioBuffer
  drum(name) { let b = this.kit[name]; if (!b) { const a = norm(dcBlock(KIT[name](rng(name.length * 7919 + name.charCodeAt(0)), MSR), MSR, 20), 0.9); b = this.kit[name] = this.mk([a], MSR); } return b; }
  irBuf(name, sr = MSR) { const key = name + sr; let b = this.ir[key]; if (!b) { const [L, Rr] = makeIR(sr, IRS[name] || IRS.plate, name.length * 31); if (name === 'gated') { for (let i = Math.round(0.22 * sr); i < L.length; i++) { const k = Math.max(0, 1 - (i - 0.22 * sr) / (0.04 * sr)); L[i] *= k; Rr[i] *= k; } } b = this.ir[key] = this.mk([L, Rr], sr); } return b; }
  get noise() { if (!this._noise) { const r = rng(99), a = new Float32Array(MSR * 2); for (let i = 0; i < a.length; i++) a[i] = r() * 2 - 1; this._noise = this.mk([a], MSR); } return this._noise; }
  warm(names) { for (const n of names) this.drum(n); }
}

// ------------------------------------------------------------------ composer: instruments + mix bus on any BaseAudioContext
export class Composer {
  // o: { bpm, swing, ir, rev, dly: [steps, fb, mix], sc (sidechain depth 0..1), eq: [lowDb, highDb], comp, gain, lib }
  constructor(ctx, out, t0, o) {
    this.ctx = ctx; this.t0 = t0; this.o = o; this.lib = o.lib; this.spb = 60 / o.bpm / 4; this.swing = o.swing || 0;
    const c = ctx, G = (v = 1) => { const g = c.createGain(); g.gain.value = v; return g; };
    this.G = G;
    const master = this.master = G(o.gain ?? 1);
    let tail = master;
    if (o.eq) { const ls = c.createBiquadFilter(), hs = c.createBiquadFilter(); ls.type = 'lowshelf'; ls.frequency.value = 120; ls.gain.value = o.eq[0]; hs.type = 'highshelf'; hs.frequency.value = 6000; hs.gain.value = o.eq[1]; tail.connect(ls); ls.connect(hs); tail = hs; }
    if (o.comp !== false) { const k = c.createDynamicsCompressor(); k.threshold.value = -16; k.knee.value = 8; k.ratio.value = 3; k.attack.value = 0.012; k.release.value = 0.18; tail.connect(k); tail = k; }
    { const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 24; hp.Q.value = 0.6; tail.connect(hp); tail = hp; }
    tail.connect(out);
    // sends
    this.rev = G(1); if (o.ir) { const cv = c.createConvolver(); cv.normalize = false; cv.buffer = o.ir; const ret = G(o.rev ?? 0.3); this.rev.connect(cv); cv.connect(ret); ret.connect(master); }
    this.dly = G(1);
    if (o.dly) { const [st, fb, mix] = o.dly, dt = st * this.spb, dl = c.createDelay(2), dr = c.createDelay(2), fl = G(fb), fr = G(fb), lp = c.createBiquadFilter(), hp = c.createBiquadFilter(), ret = G(mix);
      dl.delayTime.value = dt; dr.delayTime.value = dt; lp.type = 'lowpass'; lp.frequency.value = 3200; hp.type = 'highpass'; hp.frequency.value = 350;
      this.dly.connect(hp); hp.connect(lp); lp.connect(dl); dl.connect(fl); fl.connect(dr); dr.connect(fr); fr.connect(dl);
      if (c.createStereoPanner) { const pl = c.createStereoPanner(), pr = c.createStereoPanner(); pl.pan.value = -0.7; pr.pan.value = 0.7; dl.connect(pl); dr.connect(pr); pl.connect(ret); pr.connect(ret); } else { dl.connect(ret); dr.connect(ret); }
      ret.connect(master); ret.connect(this.rev); }
    this.sc = G(1); this.sc.connect(master);
    this.bus = {};
    const MIX = o.mix || {}, mkBus = (name, dest, rev, dly) => { const b = G(Math.pow(10, (MIX[name] || 0) / 20)); b.connect(dest); if (rev) { const s = G(rev); b.connect(s); s.connect(this.rev); } if (dly) { const s = G(dly); b.connect(s); s.connect(this.dly); } this.bus[name] = b; return b; };
    const S = o.sends || {};
    mkBus('drums', master, S.drums ?? 0.12, 0); mkBus('snare', master, S.snare ?? 0.35, 0); mkBus('bass', this.sc, 0, 0); mkBus('keys', this.sc, S.keys ?? 0.3, S.keysD ?? 0.08);
    mkBus('pad', this.sc, S.pad ?? 0.45, 0); mkBus('lead', this.sc, S.lead ?? 0.3, S.leadD ?? 0.22); mkBus('arp', this.sc, S.arp ?? 0.2, S.arpD ?? 0.4); mkBus('fx', master, 0.4, 0.2);
    if (o.gated) { const cv = c.createConvolver(); cv.normalize = false; cv.buffer = o.gated; const s = G(0.9); this.bus.snare.connect(s); s.connect(cv); cv.connect(master); }
    // tremolo/autopan on the keys
    if (o.trem && c.createStereoPanner) { const p = c.createStereoPanner(), l = c.createOscillator(), lg = G(o.trem); l.frequency.value = 4.6; l.connect(lg); lg.connect(p.pan); l.start(t0); this.bus.keys.disconnect(); this.bus.keys.connect(p); p.connect(this.sc); const s = G(S.keys ?? 0.3); p.connect(s); s.connect(this.rev); this._lfo = l; }
    if (o.only) for (const k in this.bus) this.bus[k].gain.value = k === o.only ? this.bus[k].gain.value : 0;
    this.end = t0;
  }
  T(bar, step) { const s = Math.floor(step), f = step - s, sw = f ? 0 : this.o.sw8 ? (s % 4 === 2 ? this.swing * 2 : 0) : (s % 2 === 1 ? this.swing : 0); return this.t0 + (bar * 16 + step + sw) * this.spb; }
  _stop(n, t) { this.end = Math.max(this.end, t); n.stop(t); }
  _amp(t, a, d, s, r, dur, peak) { const g = this.ctx.createGain(), p = g.gain; p.setValueAtTime(0, t); p.linearRampToValueAtTime(peak, t + a); p.setTargetAtTime(peak * s, t + a, Math.max(0.005, d / 3)); p.setTargetAtTime(0, t + Math.max(a, dur), Math.max(0.005, r / 3)); return g; }
  osc(type, f, t, end, det = 0) { const o = this.ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); if (det) o.detune.value = det; o.start(t); this._stop(o, end); return o; }
  drum(name, t, v = 1, o = {}) {
    const c = this.ctx, s = c.createBufferSource(); s.buffer = this.lib.drum(name); if (o.rate) s.playbackRate.value = o.rate;
    const g = c.createGain(); g.gain.value = v; s.connect(g);
    if (o.pan && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = o.pan; g.connect(p); p.connect(this.bus[o.bus || 'drums']); } else g.connect(this.bus[o.bus || 'drums']);
    s.start(Math.max(0, t)); this.end = Math.max(this.end, t + s.buffer.duration);
    if (o.duck) this.duck(t);
  }
  duck(t, depth = this.o.sc || 0) { if (!depth) return; const p = this.sc.gain; p.setTargetAtTime(1 - depth, t, 0.004); p.setTargetAtTime(1, t + 0.05, this.spb * 1.1); }
  // ---- bass
  bass(t, n, dur, v = 1, patch = 'saw') {
    const f = mtof(n), end = t + dur + 0.3, c = this.ctx;
    if (patch === 'sub808') { const o = c.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(f * 1.5, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.05); o.start(t); this._stop(o, end + 0.5); const g = this._amp(t, 0.004, 0.6, 0.55, 0.12, dur, 0.55 * v), ws = c.createWaveShaper(); ws.curve = SAT_CURVE; o.connect(ws); ws.connect(g); g.connect(this.bus.bass); return; }
    if (patch === 'upright') { const o = this.osc('triangle', f * 1.015, t, end), o2 = this.osc('sine', f * 2, t, end); o.frequency.exponentialRampToValueAtTime(f, t + 0.05); const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(1400 * v + 300, t); lp.frequency.exponentialRampToValueAtTime(500, t + 0.25); const g = this._amp(t, 0.004, 0.3, 0.32, 0.07, dur, 0.85 * v), g2 = this.G(0.22); o.connect(lp); o2.connect(g2); g2.connect(lp); lp.connect(g); g.connect(this.bus.bass); return; }
    const pl = patch === 'house', o = this.osc('sawtooth', f, t, end), sub = this.osc(pl ? 'sine' : 'square', f / (pl ? 1 : 2), t, end), lp = c.createBiquadFilter();
    lp.type = 'lowpass'; lp.Q.value = pl ? 7 : patch === 'reese' ? 2 : 3.5; const c0 = pl ? 260 : patch === 'reese' ? 420 : 480, c1 = pl ? 2200 : patch === 'reese' ? 900 : 1900;
    lp.frequency.setValueAtTime(c1 * (0.6 + 0.4 * v), t); lp.frequency.exponentialRampToValueAtTime(c0, t + (pl ? 0.12 : 0.25));
    if (patch === 'reese') { const o3 = this.osc('sawtooth', f, t, end, 14); o.detune.value = -14; o3.connect(lp); }
    const sg = this.G(pl ? 0.6 : 0.45), g = this._amp(t, 0.004, 0.2, pl ? 0.5 : 0.75, 0.05, dur, 0.62 * v); o.connect(lp); sub.connect(sg); sg.connect(g); lp.connect(g); g.connect(this.bus.bass);
  }
  // ---- keys: FM electric piano, additive piano, house organ-piano, vibraphone
  keys(t, notes, dur, v = 1, patch = 'ep') {
    const c = this.ctx;
    for (const n of notes) {
      const f = mtof(n), end = t + dur + 1.2;
      if (patch === 'piano') {
        const g = c.createGain(); g.gain.value = v * 0.16; g.connect(this.bus.keys);
        for (let k = 1; k <= 5; k++) { const fk = f * k * Math.sqrt(1 + 0.0004 * k * k); if (fk > 12000) break; const o = this.osc('sine', fk, t, end), e = c.createGain(), p = e.gain, tau = 2.4 / Math.pow(k, 0.8) * (n > 72 ? 0.6 : 1); p.setValueAtTime(0, t); p.linearRampToValueAtTime(1 / Math.pow(k, 1.1) * (k === 1 ? 1 : 0.7 + 0.3 * v), t + 0.003); p.setTargetAtTime(0, t + 0.004, tau / 2.5); p.setTargetAtTime(0, t + dur, 0.08); o.connect(e); e.connect(g); }
        const ns = c.createBufferSource(); ns.buffer = this.lib.noise; const nb = c.createBiquadFilter(); nb.type = 'bandpass'; nb.frequency.value = 2600; const ng = c.createGain(); ng.gain.setValueAtTime(0.25 * v, t); ng.gain.exponentialRampToValueAtTime(0.001, t + 0.03); ns.connect(nb); nb.connect(ng); ng.connect(g); ns.start(t, Math.random()); ns.stop(t + 0.05);
        continue;
      }
      if (patch === 'vibes') { const g = c.createGain(); g.connect(this.bus.keys); const p = g.gain; p.setValueAtTime(0, t); p.linearRampToValueAtTime(0.2 * v, t + 0.002); p.setTargetAtTime(0, t + 0.003, 0.7); p.setTargetAtTime(0, t + dur, 0.15); for (const [m, a] of [[1, 1], [4, 0.2], [10, 0.04]]) { const o = this.osc('sine', f * m, t, end), og = this.G(a); o.connect(og); og.connect(g); } continue; }
      const bright = patch === 'm1', car = this.osc('sine', f, t, end), mod = this.osc('sine', f * (bright ? 3.5 : 1), t, end), mg = c.createGain(), idx = (bright ? 1.5 : 2.2) * v + 0.4;
      mg.gain.setValueAtTime(f * idx, t); mg.gain.setTargetAtTime(f * (bright ? 0.4 : 0.25), t, bright ? 0.12 : 0.35); mod.connect(mg); mg.connect(car.frequency);
      const tine = this.osc('sine', f * 14, t, t + 0.2), tg = c.createGain(); tg.gain.setValueAtTime(f * 0.5 * v, t); tg.gain.exponentialRampToValueAtTime(0.01, t + 0.06); tine.connect(tg); tg.connect(car.frequency);
      const g = c.createGain(), p = g.gain; p.setValueAtTime(0, t); p.linearRampToValueAtTime(0.15 * v, t + 0.003); p.setTargetAtTime(0, t + 0.004, bright ? 0.35 : 1.1); p.setTargetAtTime(0, t + dur, 0.1); car.connect(g); g.connect(this.bus.keys);
    }
  }
  // ---- pads & chords
  pad(t, notes, dur, v = 1, patch = 'super') {
    const c = this.ctx, lp = c.createBiquadFilter(), g = c.createGain(), att = patch === 'strings' ? 0.45 : patch === 'choir' ? 0.8 : patch === 'warm' ? 0.6 : 0.25, rel = patch === 'strings' ? 0.7 : 0.6, end = t + dur + rel * 2;
    lp.type = 'lowpass'; lp.frequency.setValueAtTime(patch === 'super' ? 900 : 700, t); lp.frequency.linearRampToValueAtTime(patch === 'super' ? 3600 : patch === 'strings' ? 2800 : 1500, t + att * 2); lp.Q.value = 0.8;
    const p = g.gain; const pk = (patch === 'super' ? 0.07 : 0.055) * v; p.setValueAtTime(0, t); p.linearRampToValueAtTime(pk, t + att); p.setValueAtTime(pk, t + Math.max(att, dur)); p.linearRampToValueAtTime(0, t + Math.max(att, dur) + rel);
    let pl = null, pr = null; if (c.createStereoPanner) { pl = c.createStereoPanner(); pr = c.createStereoPanner(); pl.pan.value = -0.6; pr.pan.value = 0.6; pl.connect(lp); pr.connect(lp); }
    const dets = patch === 'super' ? [-15, 0, 15] : patch === 'strings' ? [-9, 0, 9] : [-7, 7];
    let k = 0;
    for (const n of notes) for (const d of dets) { const o = this.osc('sawtooth', mtof(n), t, end, d + (k % 2 ? 1.5 : -1.5)); o.connect(pl ? (k++ % 2 ? pl : pr) : lp); }
    if (patch === 'choir') { const f1 = c.createBiquadFilter(), f2 = c.createBiquadFilter(), m = this.G(1); f1.type = f2.type = 'bandpass'; f1.frequency.value = 720; f2.frequency.value = 1150; f1.Q.value = f2.Q.value = 4; lp.connect(f1); lp.connect(f2); f1.connect(m); f2.connect(m); m.connect(g); }
    else lp.connect(g);
    if (patch === 'warm') { for (const n of notes.slice(0, 1)) { const o = this.osc('triangle', mtof(n - 12), t, end); o.connect(lp); } }
    g.connect(this.bus.pad);
  }
  stab(t, notes, dur, v = 1, patch = 'house') {
    const c = this.ctx, lp = c.createBiquadFilter(), brass = patch === 'brass', end = t + dur + 0.6;
    lp.type = 'lowpass'; lp.Q.value = brass ? 1.2 : 4; lp.frequency.setValueAtTime(brass ? 400 : 700, t); lp.frequency.linearRampToValueAtTime(brass ? 2800 : 3400 * v + 800, t + (brass ? 0.06 : 0.008)); lp.frequency.exponentialRampToValueAtTime(brass ? 1300 : 700, t + (brass ? 0.5 : 0.2));
    const g = this._amp(t, brass ? 0.025 : 0.003, brass ? 0.3 : 0.15, brass ? 0.75 : 0.0, 0.12, dur, (brass ? 0.07 : 0.06) * v);
    for (const n of notes) for (const d of brass ? [-8, 0, 8] : [-10, 10]) { const o = this.osc('sawtooth', mtof(n), t, end, d); if (brass) { o.detune.setValueAtTime(d - 35, t); o.detune.linearRampToValueAtTime(d, t + 0.06); } o.connect(lp); }
    lp.connect(g); g.connect(this.bus[brass ? 'lead' : 'keys']);
  }
  // ---- leads
  lead(t, n, dur, v = 1, patch = 'synth', bus = 'lead') {
    const c = this.ctx, f = mtof(n), end = t + dur + 0.5;
    if (patch === 'pluck' || patch === 'bell') {
      const g = c.createGain(), p = g.gain; p.setValueAtTime(0, t); p.linearRampToValueAtTime(0.12 * v, t + 0.003); p.setTargetAtTime(0, t + 0.004, patch === 'bell' ? 0.5 : 0.09); p.setTargetAtTime(0, t + dur + 0.05, 0.04);
      if (patch === 'bell') { const car = this.osc('sine', f, t, end + 1), mod = this.osc('sine', f * 3.5, t, end + 1), mg = c.createGain(); mg.gain.setValueAtTime(f * 2.5 * v, t); mg.gain.setTargetAtTime(f * 0.15, t, 0.15); mod.connect(mg); mg.connect(car.frequency); car.connect(g); }
      else { const o = this.osc('square', f, t, end), lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 2; lp.frequency.setValueAtTime(4500 * v + 600, t); lp.frequency.exponentialRampToValueAtTime(500, t + 0.2); o.connect(lp); lp.connect(g); }
      g.connect(this.bus[bus === 'lead' ? 'arp' : bus]); return;
    }
    const sax = patch === 'sax', tpt = patch === 'trumpet', vox = patch === 'vox', cello = patch === 'cello';
    const o = this.osc('sawtooth', f, t, end), g = this._amp(t, sax || tpt ? 0.035 : vox ? 0.01 : cello ? 0.12 : 0.012, 0.25, sax ? 0.8 : vox ? 0.5 : 0.85, sax ? 0.09 : 0.12, dur, 0.1 * v);
    if (sax || tpt) { o.detune.setValueAtTime(-60, t); o.detune.linearRampToValueAtTime(0, t + 0.06); }
    // delayed vibrato
    const lfo = this.osc('sine', sax ? 5.2 : 5.6, t, end), lg = c.createGain(); lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(vox ? 0 : (sax ? 16 : 12), t + Math.min(dur, 0.45)); lfo.connect(lg); lg.connect(o.detune);
    let src = o;
    if (patch === 'synth') { const o2 = this.osc('square', f * 2, t, end, 7); lg.connect(o2.detune); const m = this.G(1), g2 = this.G(0.3); o.connect(m); o2.connect(g2); g2.connect(m); src = m; }
    const pre = c.createBiquadFilter(); pre.type = 'lowpass'; pre.frequency.value = sax ? 1100 + 2600 * v : tpt ? 3200 : cello ? 1900 : 2900; pre.Q.value = patch === 'synth' ? 1.8 : 0.7; src.connect(pre);
    if (sax || vox || tpt) {
      const F = sax ? [[620, 3, 1], [1250, 4, 0.7], [2600, 5, 0.4]] : tpt ? [[1300, 2.5, 1], [2400, 3, 0.4]] : (n % 2 ? [[800, 6, 1], [1150, 7, 0.7], [2900, 8, 0.3]] : [[450, 6, 1], [800, 7, 0.7], [2830, 8, 0.25]]);
      for (const [ff, q, a] of F) { const bp = c.createBiquadFilter(), ag = this.G(a * (vox ? 2.2 : 1.6)); bp.type = 'bandpass'; bp.frequency.value = ff; bp.Q.value = q; pre.connect(bp); bp.connect(ag); ag.connect(g); }
      if (sax) { const ns = c.createBufferSource(); ns.buffer = this.lib.noise; ns.loop = true; const nb = c.createBiquadFilter(); nb.type = 'bandpass'; nb.frequency.value = 2200; nb.Q.value = 1; const ng = this.G(0.18 * v); ns.connect(nb); nb.connect(ng); ng.connect(g); ns.start(t, Math.random()); this._stop(ns, end); }
    } else if (cello) { const bp = c.createBiquadFilter(); bp.type = 'peaking'; bp.frequency.value = 260; bp.gain.value = 6; pre.connect(bp); bp.connect(g); }
    else pre.connect(g);
    g.connect(this.bus[bus]);
  }
  riser(t, dur, v = 1) {
    const c = this.ctx, ns = c.createBufferSource(); ns.buffer = this.lib.noise; ns.loop = true; const bp = c.createBiquadFilter(), g = c.createGain();
    bp.type = 'bandpass'; bp.Q.value = 2.5; bp.frequency.setValueAtTime(300, t); bp.frequency.exponentialRampToValueAtTime(7000, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.35 * v, t + dur); g.gain.linearRampToValueAtTime(0, t + dur + 0.05);
    ns.connect(bp); bp.connect(g); g.connect(this.bus.fx); ns.start(t); this._stop(ns, t + dur + 0.1);
  }
  scratch(t, v = 1) { const c = this.ctx, o = this.osc('sawtooth', 300, t, t + 0.35), bp = c.createBiquadFilter(), g = c.createGain(); bp.type = 'bandpass'; bp.Q.value = 3; for (let k = 0; k < 4; k++) { const tk = t + k * 0.07; o.frequency.setValueAtTime(k % 2 ? 180 : 520, tk); o.frequency.exponentialRampToValueAtTime(k % 2 ? 520 : 180, tk + 0.06); bp.frequency.setValueAtTime(k % 2 ? 900 : 2200, tk); } g.gain.setValueAtTime(0.12 * v, t); g.gain.setValueAtTime(0, t + 0.3); o.connect(bp); bp.connect(g); g.connect(this.bus.fx); }
  bed(name, t, dur, v = 1) { const c = this.ctx, s = c.createBufferSource(); s.buffer = this.lib.drum(name); s.loop = true; const g = this.G(v); s.connect(g); g.connect(this.master); s.start(t, Math.random() * 2); this._stop(s, t + dur); }
}
const SAT_CURVE = (() => { const n = 1024, a = new Float32Array(n); for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; a[i] = Math.tanh(x * 2.2) / Math.tanh(2.2); } return a; })();

// ------------------------------------------------------------------ melody writing
const RHY = [[0, 4, 6, 8, 12], [0, 3, 6, 8, 11, 14], [0, 2, 4, 8, 10, 12], [2, 4, 7, 10, 12], [0, 6, 8, 10, 14], [0, 4, 8, 11, 12, 14], [0, 3, 6, 10], [0, 8, 10, 12, 14], [0, 2, 3, 6, 8, 12], [4, 6, 8, 12, 14]];
// a 2-bar motif, repeated as A A' A A'' over the section and bent to each bar's chord
function writeMelody(seed, prog, bars, root, mode, center, busy = 0) {
  const r = rng(seed), sc = scaleNotes(root, mode, center - 12, center + 12), A = [], out = [];
  const rh = [RHY[Math.floor(r() * RHY.length)], RHY[Math.floor(r() * RHY.length)]];
  if (busy) rh[1] = rh[1].concat([1, 9].filter(() => r() < 0.5)).sort((a, b) => a - b);
  let cur = near(sc, center + Math.round((r() - 0.5) * 6));
  for (let b = 0; b < 2; b++) for (const s of rh[b]) { const step = r() < 0.6 ? (r() < 0.5 ? -1 : 1) : r() < 0.5 ? (r() < 0.5 ? -2 : 2) : 0; const i = clamp(sc.indexOf(cur) + step, 0, sc.length - 1); cur = sc[i] + (Math.abs(sc[i] - center) > 9 ? (sc[i] > center ? -12 : 12) : 0); cur = near(sc, cur); A.push({ b, s, n: cur }); }
  for (let bar = 0; bar < bars; bar++) {
    const ch = chord(prog[bar % prog.length]), tones = []; for (let o = -24; o <= 24; o += 12) for (const iv of ch.iv) tones.push(ch.pc + iv + 60 + o - 60 + Math.floor(center / 12) * 12);
    const ph = A.filter((x) => x.b === bar % 2), cad = bar % 4 === 3;
    for (let k = 0; k < ph.length; k++) {
      const x = ph[k]; if (cad && x.s > 8) break;
      let n = x.n + (bar % 4 === 2 && k === 0 ? (r() < 0.5 ? 2 : 0) : 0);
      if (x.s % 4 === 0 || (cad && k === ph.length - 1)) n = near(tones, n); else n = near(sc, n);
      const nx = k + 1 < ph.length && !(cad && ph[k + 1].s > 8) ? ph[k + 1].s : 16, len = cad && (k + 1 >= ph.length || ph[k + 1].s > 8) ? 16 - x.s - 1 : Math.min(6, nx - x.s);
      out.push({ bar, s: x.s, len: Math.max(1, len) * 0.92, n });
    }
  }
  return out;
}
const RHY_JAZZ = [[0, 2, 4, 6], [0, 3, 6, 8, 10], [2, 4, 6, 10, 12, 14], [0, 2, 4, 6, 8, 10, 12, 14], [4, 6, 8], [0, 6, 10, 12]];

// ------------------------------------------------------------------ stations
const PAT = {
  form: (s) => s.split(' ').map((t) => [t[0], parseInt(t.slice(1), 10)]),
};
function song(name, o) { return { name, ...o, sections: PAT.form(o.form) }; }
// prog for a section letter; falls back to the verse progression
const progOf = (S, sec) => S.prog[sec] || S.prog.v || S.prog.a || Object.values(S.prog)[0];

export const STATIONS = [
  { name: 'VALENCIA FM 98.1', style: 'pop', fx: { ir: 'plate', rev: 0.32, dly: [3, 0.38, 0.3], sc: 0.25, eq: [2, 2], sends: { snare: 0.25, pad: 0.45, arpD: 0.45 }, mix: { drums: -4, snare: 2, bass: -3, pad: 2, lead: 10, arp: 4 }, gain: 0.95 },
    songs: [
      song('Neon Causeway — Halogen Youth', { bpm: 104, key: 9, mode: 'minor', seed: 11, form: 'i4 v8 c8 v8 c8 b4 c8 o4', prog: { i: ['Am', 'F', 'C', 'G'], v: ['Am', 'F', 'C', 'G'], c: ['F', 'G', 'Em', 'Am'], b: ['Dm', 'Bb', 'F', 'C'], o: ['Am', 'F', 'C', 'G'] } }),
      song('Ocean Drive, 2AM — The Meridians', { bpm: 98, key: 4, mode: 'minor', seed: 23, form: 'i4 v8 c8 v8 c8 c8 o4', lead: 'bell', prog: { v: ['Em', 'C', 'G', 'D'], c: ['C', 'D', 'Bm', 'Em'], b: ['Am', 'C', 'D', 'D'] } }),
      song('Chrome Hearts — Vanta', { bpm: 110, key: 2, mode: 'minor', seed: 37, form: 'i4 v8 c8 b4 v8 c8 c8 o4', prog: { v: ['Dm', 'Bb', 'Gm', 'A'], c: ['Bb', 'C', 'Dm', 'Dm'], b: ['Gm', 'Bb', 'C', 'A'] } }),
      song('Afterglow Motel — Kiki Marlowe', { bpm: 96, key: 0, mode: 'major', seed: 41, form: 'i4 v8 c8 v8 c8 b4 c8 o4', lead: 'synth', prog: { v: ['C', 'Am', 'F', 'G'], c: ['F', 'G', 'C', 'Am'], b: ['Dm', 'Em', 'F', 'G'] } }),
      song('Palm Static — Cassette Saints', { bpm: 106, key: 7, mode: 'minor', seed: 53, form: 'i4 v8 c8 v8 c8 c8 o4', prog: { v: ['Gm', 'Eb', 'Bb', 'F'], c: ['Eb', 'F', 'Gm', 'Gm'] } }),
      song('Overpass Lovers — Dani Vale', { bpm: 100, key: 5, mode: 'major', seed: 67, form: 'i4 v8 c8 v8 c8 b4 c8 o4', lead: 'bell', prog: { v: ['F', 'Dm', 'Bb', 'C'], c: ['Bb', 'C', 'Am', 'Dm'], b: ['Gm', 'Bb', 'C', 'C'] } }),
      song('Tail Lights Forever — Halogen Youth', { bpm: 112, key: 11, mode: 'minor', seed: 71, form: 'i4 v8 c8 v8 c8 c8 o4', prog: { v: ['Bm', 'G', 'D', 'A'], c: ['G', 'A', 'F#m', 'Bm'] } }),
      song('Sunset Rerun — The Meridians', { bpm: 94, key: 2, mode: 'major', seed: 89, form: 'i4 v8 c8 b4 c8 o4', lead: 'synth', prog: { v: ['D', 'Bm', 'G', 'A'], c: ['G', 'A', 'D', 'Bm'], b: ['Em', 'G', 'A', 'A'] } }),
    ] },
  { name: 'NARROWS 88.3', style: 'hiphop', swing: 0.3, fx: { ir: 'room', rev: 0.22, dly: [4, 0.3, 0.18], sc: 0, eq: [3, -2], trem: 0.25, sends: { snare: 0.18, keys: 0.22, drums: 0.06 }, mix: { drums: -5, snare: 3, bass: -3, keys: 7, lead: 6, fx: 2 }, gain: 1.05 },
    songs: [
      song('Corner Store Hymn — Dez Okoro', { bpm: 86, key: 2, mode: 'dorian', seed: 101, form: 'i4 v8 c8 v8 c8 o4', bassP: 'sub808', hook: 'brass', prog: { v: ['Dm7', 'Gm7', 'Cm7', 'Fm7'], c: ['Dm9', 'Gm7', 'Dm9', 'A7'] } }),
      song('Thirteenth Street — Low Tide', { bpm: 90, key: 9, mode: 'dorian', seed: 113, form: 'i4 v8 c8 v8 c8 o4', bassP: 'upright', hook: 'vibes', prog: { v: ['Am9', 'D9', 'Am9', 'D9'], c: ['Fmaj7', 'E7', 'Am9', 'Am9'] } }),
      song('Rent Due — MC Halfway', { bpm: 92, key: 7, mode: 'minor', seed: 127, form: 'i4 v8 c8 v8 c8 c8 o4', bassP: 'sub808', hook: 'pluck', prog: { v: ['Gm7', 'Gm7', 'Ebmaj7', 'D7'], c: ['Cm7', 'D7', 'Gm7', 'Gm7'] } }),
      song('Dust On The Needle — Prof. Echo', { bpm: 84, key: 5, mode: 'dorian', seed: 131, form: 'i4 v8 c8 b4 c8 o4', bassP: 'upright', hook: 'sax', prog: { v: ['Fm9', 'Bbm7', 'Ebmaj7', 'C7'], c: ['Dbmaj7', 'C7', 'Fm9', 'Fm9'] } }),
      song('Laundromat Sermon — Auntie\'s Kids', { bpm: 88, key: 0, mode: 'dorian', seed: 149, form: 'i4 v8 c8 v8 c8 o4', bassP: 'sub808', hook: 'brass', prog: { v: ['Cm9', 'Fm7', 'Bb7', 'Ebmaj7'], c: ['Abmaj7', 'G7', 'Cm9', 'Cm9'] } }),
      song('No Heat Since Tuesday — Gerald\'s Tenants', { bpm: 94, key: 4, mode: 'minor', seed: 151, form: 'i4 v8 c8 v8 c8 o4', bassP: 'upright', hook: 'pluck', prog: { v: ['Em7', 'Am7', 'Bm7', 'Cmaj7'], c: ['Am7', 'B7', 'Em7', 'Em7'] } }),
      song('Bodega Light — Dez Okoro', { bpm: 82, key: 10, mode: 'dorian', seed: 163, form: 'i4 v8 c8 b4 c8 o4', bassP: 'sub808', hook: 'vibes', prog: { v: ['Bbm9', 'Eb9', 'Bbm9', 'Eb9'], c: ['Gbmaj7', 'F7', 'Bbm9', 'Bbm9'] } }),
      song('Mercy Avenue — Low Tide feat. Rosa', { bpm: 89, key: 11, mode: 'minor', seed: 173, form: 'i4 v8 c8 v8 c8 o4', bassP: 'upright', hook: 'sax', prog: { v: ['Bm7', 'Em7', 'A7', 'Dmaj7'], c: ['Gmaj7', 'F#7', 'Bm7', 'Bm7'] } }),
    ] },
  { name: 'ELYSIUM 104.5', style: 'house', fx: { ir: 'club', rev: 0.3, dly: [3, 0.42, 0.28], sc: 0.62, eq: [3, 2.5], sends: { keys: 0.25, snare: 0.2, pad: 0.5 }, mix: { drums: -5, snare: 4, bass: -3, keys: 18, pad: 9, lead: 14 }, gain: 0.9 },
    songs: [
      song('Velvet Rope — DJ Saint Cloud', { bpm: 124, key: 9, mode: 'minor', seed: 211, form: 'i8 v8 b8 d8 v8 b4 d8 o8', prog: { v: ['Am7', 'Am7', 'Fmaj7', 'G'], d: ['Am7', 'Fmaj7', 'Dm7', 'Em7'], b: ['Fmaj7', 'Fmaj7', 'Dm7', 'Em7'] } }),
      song('Heaven Is Open Late — Lux & Fader', { bpm: 122, key: 5, mode: 'minor', seed: 223, form: 'i8 v8 b8 d8 v8 d8 o8', prog: { v: ['Fm9', 'Fm9', 'Dbmaj7', 'Eb'], d: ['Fm9', 'Dbmaj7', 'Bbm7', 'C7'], b: ['Dbmaj7', 'Dbmaj7', 'Bbm7', 'C7'] } }),
      song('Pink Champagne Riot — Odessa', { bpm: 126, key: 7, mode: 'minor', seed: 227, form: 'i8 v8 b4 d8 v8 b8 d8 o8', prog: { v: ['Gm7', 'Cm7', 'Gm7', 'D7'], d: ['Ebmaj7', 'F', 'Gm7', 'Gm7'], b: ['Ebmaj7', 'Ebmaj7', 'Cm7', 'D7'] } }),
      song('Strobe Sermon — NIGHTSHIFT', { bpm: 125, key: 2, mode: 'minor', seed: 229, form: 'i8 v8 b8 d8 d8 o8', prog: { v: ['Dm9', 'Dm9', 'Bbmaj7', 'C'], d: ['Dm9', 'Bbmaj7', 'Gm7', 'A7'], b: ['Bbmaj7', 'Bbmaj7', 'Gm7', 'A7'] } }),
      song('Guest List Only — Lux & Fader', { bpm: 123, key: 0, mode: 'minor', seed: 233, form: 'i8 v8 b8 d8 v8 d8 o8', prog: { v: ['Cm9', 'Cm9', 'Abmaj7', 'Bb'], d: ['Cm9', 'Abmaj7', 'Fm7', 'G7'] } }),
      song('Marble Floor — Saint Cloud & Vesper', { bpm: 124, key: 4, mode: 'minor', seed: 239, form: 'i8 v8 b8 d8 b4 d8 o8', prog: { v: ['Em9', 'Em9', 'Cmaj7', 'D'], d: ['Em9', 'Cmaj7', 'Am7', 'B7'], b: ['Cmaj7', 'Cmaj7', 'Am7', 'B7'] } }),
      song('Bottle Service — Odessa', { bpm: 127, key: 10, mode: 'minor', seed: 241, form: 'i8 v8 b4 d8 v8 d8 o8', prog: { v: ['Bbm7', 'Ebm7', 'Bbm7', 'F7'], d: ['Gbmaj7', 'Ab', 'Bbm7', 'Bbm7'] } }),
      song('4AM On The Rooftop — NIGHTSHIFT', { bpm: 121, key: 6, mode: 'minor', seed: 251, form: 'i8 v8 b8 d8 d8 o8', prog: { v: ['F#m9', 'F#m9', 'Dmaj7', 'E'], d: ['F#m9', 'Dmaj7', 'Bm7', 'C#7'], b: ['Dmaj7', 'Dmaj7', 'Bm7', 'C#7'] } }),
    ] },
  { name: 'MIDNIGHT BAY 91.9', style: 'jazz', swing: 0.34, fx: { ir: 'jazz', rev: 0.34, dly: null, sc: 0, eq: [1, -1.5], trem: 0, sends: { keys: 0.3, lead: 0.35, drums: 0.15 }, mix: { drums: 3, snare: 7, bass: -8, keys: 2, lead: 14 }, gain: 1.15 },
    songs: [
      song('Blue Hour On Wharf St — The Halloran Trio', { bpm: 76, key: 0, mode: 'dorian', seed: 301, form: 'i4 a8 a8 s8 s8 a8 o4', leadP: 'sax', prog: { a: ['Dm7', 'G7', 'Cmaj7', 'Am7', 'Fmaj7', 'E7', 'Am7', 'Am7'], s: ['Dm7', 'G7', 'Cmaj7', 'Cmaj7', 'Fmaj7', 'E7', 'Am7', 'Am7'] } }),
      song('Smoke Over Azure — Lena Voss Quartet', { bpm: 72, key: 3, mode: 'dorian', seed: 307, form: 'i4 a8 a8 s8 a8 o4', leadP: 'trumpet', prog: { a: ['Cm7', 'F7', 'Bbmaj7', 'Ebmaj7', 'Am7b5', 'D7', 'Gm7', 'Gm7'] } }),
      song('Nobody\'s Clean — Marcus Bell', { bpm: 80, key: 5, mode: 'minor', seed: 311, form: 'i4 a8 s8 s8 a8 o4', leadP: 'sax', prog: { a: ['Fm7', 'Fm7', 'Bbm7', 'C7', 'Fm7', 'Db7', 'C7', 'Fm7'] } }),
      song('Last Ferry Home — The Halloran Trio', { bpm: 70, key: 10, mode: 'major', seed: 313, form: 'i4 a8 a8 s8 a8 o4', leadP: 'vibes', prog: { a: ['Bbmaj7', 'G7', 'Cm7', 'F7', 'Dm7', 'G7', 'Cm7', 'F7'] } }),
      song('Rain On Crown Avenue — Lena Voss Quartet', { bpm: 78, key: 7, mode: 'dorian', seed: 317, form: 'i4 a8 a8 s8 s8 a8 o4', leadP: 'trumpet', prog: { a: ['Am7', 'D7', 'Gmaj7', 'Cmaj7', 'F#m7b5', 'B7', 'Em7', 'Em7'] } }),
      song('The Commissioner Regrets — Marcus Bell', { bpm: 74, key: 2, mode: 'minor', seed: 331, form: 'i4 a8 s8 a8 o4', leadP: 'sax', prog: { a: ['Dm7', 'Dm7', 'Gm7', 'A7', 'Dm7', 'Bb7', 'A7', 'Dm7'] } }),
      song('Neon Reflections — Ellis Kane', { bpm: 82, key: 8, mode: 'major', seed: 337, form: 'i4 a8 a8 s8 a8 o4', leadP: 'vibes', prog: { a: ['Abmaj7', 'Fm7', 'Bbm7', 'Eb7', 'Cm7', 'F7', 'Bbm7', 'Eb7'] } }),
      song('Ledger Of Lies — The Halloran Trio', { bpm: 68, key: 4, mode: 'minor', seed: 347, form: 'i4 a8 s8 s8 a8 o4', leadP: 'trumpet', prog: { a: ['Em7', 'Em7', 'Am7', 'B7', 'Em7', 'C7', 'B7', 'Em7'] } }),
    ] },
];
for (const st of STATIONS) st.tracks = st.songs.map((s) => s.name);

// arrangement intensity by section letter
const ENERGY = { i: 0.35, v: 0.7, c: 1, b: 0.45, o: 0.3, d: 1, a: 0.75, s: 0.9 };

// ---- bar writers per style. S: { song, sec, secBar, secLen, prog, ch, chNext, bar (song bar), r, mel, e }
const BAR = {
  pop(C, S, b) {
    const { sec, secBar, secLen, ch, e, song: sg } = S, root = bassOf(ch, 33), last = secBar === secLen - 1, intro = sec === 'i' || sec === 'o', brk = sec === 'b';
    const kick = !brk && !(intro && secBar < 2), full = sec === 'c';
    for (let s = 0; s < 16; s++) {
      const t = C.T(b, s);
      if (kick && s % 4 === 0) C.drum('kick_pop', t, 0.95, { duck: 1 });
      if (kick && s === 14 && full && secBar % 2) C.drum('kick_pop', t, 0.6);
      if (!brk && !intro && (s === 4 || s === 12)) { C.drum('snare_pop', t, 0.85, { bus: 'snare' }); if (full) C.drum('clap', t, 0.45, { bus: 'snare' }); }
      if (!brk && (s % 2 === 0 || (full && s % 2))) C.drum('hat_c', t, (s % 4 === 2 ? 0.55 : 0.32) * (full ? 1 : 0.85), { pan: 0.25 });
      if (full && s % 4 === 2) C.drum('hat_o', t, 0.18, { pan: -0.2 });
      if (!intro && !brk && s % 2 === 0) C.bass(t, root + (s % 4 === 2 ? 12 : 0), C.spb * 1.7, 0.85, 'saw');
      if (intro && s % 4 === 0 && secBar >= 2) C.bass(t, root, C.spb * 3.6, 0.6, 'saw');
    }
    if (secBar === 0 && (full || (sec === 'v' && S.secIdx > 1))) C.drum('crash', C.T(b, 0), 0.45);
    C.pad(C.T(b, 0), voicing(ch, 64, 4), C.spb * 16, (full ? 1 : brk ? 0.9 : 0.55) * e, 'super');
    // arpeggio through the dotted-eighth delay
    if (sec !== 'i' || secBar >= 2) { const v = voicing(ch, 72, 3), arp = [0, 1, 2, 1, 0, 2, 1, 2]; for (let s = 0; s < 16; s += brk || sec === 'v' ? 2 : 1) C.lead(C.T(b, s), v[arp[(s >> (brk ? 1 : 0)) % 8]] + (s >= 8 && secBar % 2 ? 12 : 0), C.spb * 1.4, 0.55 * (full ? 1 : 0.7), 'pluck', 'arp'); }
    // melody: hook on the chorus, a quieter counter-line in the second verse
    if ((full || (sec === 'v' && S.secIdx > 1) || brk) && S.mel) for (const m of S.mel) if (m.bar === secBar) C.lead(C.T(b, m.s), m.n, m.len * C.spb, full ? 0.95 : 0.6, full ? (sg.lead || 'synth') : 'bell');
    if (last && sec === 'v' && S.nextSec === 'c') { C.riser(C.T(b, 0), C.spb * 16, 0.8); for (let s = 8; s < 16; s += 2) C.drum(s < 12 ? 'tom_h' : 'tom_l', C.T(b, s), 0.6); }
    if (last && brk) C.drum('rev_crash', C.T(b, 16) - 2.2, 0.5, { bus: 'fx' });
  },
  hiphop(C, S, b) {
    const { sec, secBar, ch, e, song: sg } = S, root = bassOf(ch, 31), intro = sec === 'i' || sec === 'o', brk = sec === 'b', r = S.r;
    const K = [[0, 7, 10], [0, 3, 10, 11], [0, 7, 9, 14], [0, 6, 10]][(sg.seed + (secBar % 2)) % 4];
    if (secBar === 0 || b === 0) C.bed('vinyl', C.T(b, 0), C.spb * 16 * (S.secLen - secBar) + 0.2, 0.22);
    for (let s = 0; s < 16; s++) {
      const t = C.T(b, s);
      if (!intro && !brk && K.includes(s)) C.drum('kick_dusty', t, s ? 0.8 : 1);
      if (!intro && !brk && (s === 4 || s === 12)) { C.drum('snare_dusty', t, 0.9, { bus: 'snare' }); if (sec === 'c') C.drum('clap', t + 0.012, 0.3, { bus: 'snare' }); }
      if (s % 2 === 0 || (r() < 0.12 && !intro)) C.drum('hat_c', t, (s % 4 === 0 ? 0.42 : 0.28) * (0.8 + 0.4 * r()) * (intro ? 0.6 : 1), { pan: 0.2 });
      if (!intro && !brk && (s === 0 || s === 10 || (s === 7 && r() < 0.5))) C.bass(t, root + (s === 10 && r() < 0.4 ? 7 : 0), C.spb * (s === 0 ? 6 : 3), 0.95, sg.bassP);
    }
    // Rhodes comping: chord on 1, a push on the and-of-2, ghost on 3e
    const v = voicing(ch, 62, 4);
    C.keys(C.T(b, 0), v, C.spb * (intro ? 14 : 5), (intro ? 0.6 : 0.75) * e, 'ep');
    if (!intro) C.keys(C.T(b, 6), v, C.spb * 4, 0.5 * e, 'ep');
    if (sec === 'c' || brk) { const hk = sg.hook; if (S.mel) for (const m of S.mel) if (m.bar === secBar) { if (hk === 'brass') { if (m.s % 4 === 0 || m.s % 4 === 2) C.stab(C.T(b, m.s), [m.n - 12, m.n], m.len * C.spb * 0.6, 0.8, 'brass'); } else if (hk === 'vibes') C.keys(C.T(b, m.s), [m.n], m.len * C.spb, 0.8, 'vibes'); else C.lead(C.T(b, m.s), m.n, m.len * C.spb, hk === 'sax' ? 0.8 : 0.9, hk === 'sax' ? 'sax' : 'pluck'); } }
    if (sec === 'c' && secBar === S.secLen - 1) C.scratch(C.T(b, 12), 0.9);
  },
  house(C, S, b) {
    const { sec, secBar, secLen, ch, e } = S, root = bassOf(ch, 33), intro = sec === 'i' || sec === 'o', brk = sec === 'b', drop = sec === 'd', last = secBar === secLen - 1;
    const kick = !brk;
    for (let s = 0; s < 16; s++) {
      const t = C.T(b, s);
      if (kick && s % 4 === 0) C.drum('kick_house', t, 1, { duck: 1 });
      if (!brk && !(intro && secBar < 4) && (s === 4 || s === 12)) C.drum('clap', t, 0.6, { bus: 'snare' });
      if (!brk && s % 4 === 2) C.drum('hat_o', t, intro ? 0.22 : 0.32, { pan: -0.15 });
      if (!brk && !intro) C.drum('hat_c', t, s % 2 ? 0.14 : 0.22, { pan: 0.3 });
      if ((drop || sec === 'v') && s % 2 === 1) C.drum('shaker', t, 0.22, { pan: -0.35 });
      if (!brk && !(intro && secBar < 4) && s % 4 !== 0 && (s % 4 === 2 || drop)) C.bass(t, root + (s % 4 === 3 ? 12 : 0), C.spb * 0.9, 0.85, 'house');
      if (brk && last && s >= 8) C.drum('snare_pop', t, 0.2 + (s - 8) * 0.07, { bus: 'snare' });
    }
    if (brk && last) for (let s = 0; s < 8; s += 2) C.drum('snare_pop', C.T(b, s), 0.15 + s * 0.03, { bus: 'snare' });
    const v = voicing(ch, 62, 4), stabs = drop ? [3, 6, 11, 14] : [3, 11];
    if (!intro || secBar >= 4) for (const s of stabs) C.stab(C.T(b, s), v, C.spb * 1.2, (drop ? 1 : 0.7), 'house');
    if (brk || drop) C.pad(C.T(b, 0), voicing(ch, 66, 4), C.spb * 16, (brk ? 1 : 0.55) * e, 'warm');
    if ((drop || brk) && S.mel) for (const m of S.mel) if (m.bar === secBar && (m.s % 2 === 0)) C.lead(C.T(b, m.s), m.n, Math.min(3, m.len) * C.spb, 0.85, 'vox');
    if (secBar === 0 && drop) C.drum('crash', C.T(b, 0), 0.4);
    if (brk && last) { C.riser(C.T(b, 0), C.spb * 16, 1); C.drum('rev_crash', C.T(b, 16) - 2.2, 0.55, { bus: 'fx' }); }
  },
  jazz(C, S, b) {
    const { sec, secBar, ch, chNext, e, song: sg, r } = S, intro = sec === 'i', outro = sec === 'o';
    // ride: spang-a-lang, hi-hat foot on 2 and 4, brushes
    for (let s = 0; s < 16; s += 2) {
      const t = C.T(b, s);
      if (!intro) { if (s % 4 === 0 || s % 8 === 6) C.drum('ride', t, (s % 8 === 0 ? 0.32 : 0.26) * (0.8 + 0.4 * r()), { pan: 0.3 }); }
      if (s === 4 || s === 12) { if (!intro) C.drum('hat_c', t, 0.16, { pan: 0.3, rate: 0.8 }); C.drum('brush_tap', t, intro ? 0.15 : 0.3, { bus: 'snare', pan: -0.15 }); }
      if (s % 4 === 0) C.drum('brush_sweep', t, 0.14, { bus: 'snare', pan: -0.2 });
      if (!intro && s % 4 === 0 && r() < 0.3) C.drum('kick_jazz', t, 0.35);
    }
    // walking bass
    if (!intro) {
      const tgt = bassOf(chNext, 36), tones = [bassOf(ch, 36), bassOf(ch, 36) + ch.iv[1], bassOf(ch, 36) + ch.iv[2]];
      const line = [tones[0], r() < 0.5 ? tones[1] : tones[0] + 2, tones[2], tgt + (r() < 0.5 ? -1 : 1)];
      for (let k = 0; k < 4; k++) C.bass(C.T(b, k * 4), line[k], C.spb * 3.6, 0.9 * (k ? 0.85 : 1), 'upright');
    }
    // comping: rootless voicings on Charleston-style syncopations
    const v = voicing(ch, 61, 4).slice(1).concat([voicing(ch, 61, 5)[4] || voicing(ch, 61, 4)[0] + 12]);
    const comp = [[0, 6], [2, 10], [0, 7, 12], [6, 14], [3, 10]][Math.floor(r() * 5)];
    for (const s of comp) C.keys(C.T(b, s), v, C.spb * (s === 0 ? 5 : 3), (intro ? 0.7 : 0.55) * e, 'piano');
    // head melody on A sections, improvised solo on the S sections
    const lp = sg.leadP || 'sax';
    const play = (t, n, len, vel) => (lp === 'vibes' ? C.keys(t, [n], len, vel, 'vibes') : C.lead(t, n, len, vel, lp));
    if (sec === 'a' && S.mel) for (const m of S.mel) if (m.bar === secBar) play(C.T(b, m.s), m.n, m.len * C.spb, 0.85);
    if (sec === 's' || outro) {
      const sc = scaleNotes(sg.key, sg.mode, 60, 82), rh = RHY_JAZZ[Math.floor(r() * RHY_JAZZ.length)]; let cur = S.jz ?? near(sc, 70);
      if (secBar % 4 !== 3 || r() < 0.3) for (const s of rh) { cur = sc[clamp(sc.indexOf(near(sc, cur)) + (r() < 0.75 ? (r() < 0.5 ? -1 : 1) : (r() < 0.5 ? -2 : 3)), 0, sc.length - 1)]; const n = s % 4 === 0 ? near([ch.pc + ch.iv[1], ch.pc + ch.iv[2], ch.pc + ch.iv[3] || ch.pc].flatMap((p) => [p + 60, p + 72]), cur) : cur; play(C.T(b, s), n, C.spb * (s === rh[rh.length - 1] ? 3 : 1.8), outro ? 0.5 : 0.75); cur = n; }
      S.jzOut = cur;
    }
  },
};

// ---- title theme and score stems: fixed pieces written out bar by bar
export const TITLE = { name: 'State of Corruption (Main Theme)', bpm: 84, key: 9, mode: 'minor', seed: 909, form: 'i4 a8 b8 a8 b8 o4', fx: { ir: 'hall', rev: 0.42, dly: [6, 0.3, 0.14], sc: 0, eq: [2, 0.5], sends: { keys: 0.4, lead: 0.4, snare: 0.5, drums: 0.25, pad: 0.55 }, mix: { drums: -9, bass: -9, pad: 11, keys: 4, lead: 4 }, gain: 1.1 },
  prog: { i: ['Am', 'Am', 'F', 'E'], a: ['Am', 'F', 'C', 'E', 'Am', 'F', 'Dm', 'E'], b: ['F', 'G', 'Am', 'Am', 'F', 'G', 'E', 'E'], o: ['Am', 'F', 'E', 'Am'] } };
TITLE.sections = PAT.form(TITLE.form);
const TITLE_MOTIF = [[0, 76, 6], [6, 74, 2], [8, 72, 4], [12, 71, 4]];
function titleBar(C, S, b) {
  const { sec, secBar, ch } = S, root = bassOf(ch, 33), intro = sec === 'i', outro = sec === 'o', big = sec === 'b';
  // piano ostinato: root-fifth-octave in eighths
  const v = voicing(ch, 57, 3);
  for (let s = 0; s < 16; s += 2) C.keys(C.T(b, s), [s % 4 === 0 ? v[0] : s % 8 === 2 ? v[1] : v[2]], C.spb * 2.2, (s % 8 === 0 ? 0.75 : 0.55) * (outro ? 0.7 : 1), 'piano');
  C.pad(C.T(b, 0), voicing(ch, 60, 4), C.spb * 16, intro ? 0.7 : big ? 1.1 : 0.9, big ? 'choir' : 'strings');
  if (!intro) { C.bass(C.T(b, 0), root, C.spb * 14, 0.8, 'sub808'); }
  if (!intro && !outro) {
    for (let s = 0; s < 16; s++) { const t = C.T(b, s); if (s === 0 || (big && s === 10)) C.drum(big ? 'kick_808' : 'kick_pop', t, big ? 0.9 : 0.6); if (s === 8) C.drum(big ? 'snare_pop' : 'rim', t, big ? 0.7 : 0.5, { bus: 'snare' }); if (big && s % 2 === 0) C.drum('hat_c', t, 0.18, { pan: 0.25 }); }
    if (big && secBar % 4 === 0) C.drum('taiko', C.T(b, 0), 0.7);
    if (big && secBar === 0) C.drum('crash', C.T(b, 0), 0.4);
  }
  // the theme: a falling four-note figure, answered by the cello in the B section
  if (sec === 'a' || outro) { const tr = [0, -2, 0, -4][secBar % 4]; if (secBar % 2 === 0) for (const [s, n, l] of TITLE_MOTIF) C.keys(C.T(b, s), [n + tr], C.spb * l, 0.85, 'piano'); }
  if (big) { const M = [[[0, 69, 8], [8, 72, 4], [12, 71, 4]], [[0, 69, 12]], [[0, 76, 6], [6, 74, 2], [8, 72, 4], [12, 71, 4]], [[0, 69, 14]]][secBar % 4]; for (const [s, n, l] of M) C.lead(C.T(b, s), n - 12, C.spb * l, 0.9, 'cello'); }
  if (sec === 'a' && secBar === S.secLen - 1) C.riser(C.T(b, 0), C.spb * 16, 0.6);
}
export const SCORE = { bpm: 100, bars: 8, prog: ['Dm', 'Dm', 'Bb', 'Bb', 'Gm', 'Gm', 'A', 'A'], fx: { ir: 'hall', rev: 0.35, dly: [3, 0.25, 0.12], sc: 0, eq: [2, 0], sends: { drums: 0.18, snare: 0.4, pad: 0.5, lead: 0.3 }, gain: 1 } };
function scoreBar(layer, C, b) {
  const ch = chord(SCORE.prog[b]), root = bassOf(ch, 26), r = rng(b * 13 + layer.length);
  if (layer === 'tension') {
    if (b % 4 === 0) { C.pad(C.T(b, 0), [38, 45], C.spb * 64, 1.1, 'strings'); C.pad(C.T(b, 0), [74, 81], C.spb * 64, 0.4, 'strings'); }
    for (let s = 0; s < 16; s += 2) C.drum('hat_c', C.T(b, s), 0.08 + (s % 4 ? 0 : 0.04), { pan: 0.4 });
    C.drum('kick_jazz', C.T(b, 0), 0.7); C.drum('kick_jazz', C.T(b, 3), 0.45);
    if (b % 2 === 0) C.keys(C.T(b, 0), [root + 12], C.spb * 14, 0.7, 'piano');
    if (r() < 0.6) C.lead(C.T(b, 8 + Math.floor(r() * 4) * 2), 74 + [0, 3, 7, 10][Math.floor(r() * 4)], C.spb * 6, 0.35, 'bell');
  } else if (layer === 'chase') {
    const pat = [0, 0, 12, 0, 0, 3, 0, 7, 0, 0, 12, 0, 5, 0, 3, 0];
    for (let s = 0; s < 16; s++) { const t = C.T(b, s); C.bass(t, root + 12 + pat[s] % 12 + (ch.minor || pat[s] !== 3 ? 0 : 1), C.spb * 0.8, s % 4 === 0 ? 0.9 : 0.65, 'reese'); C.drum('hat_c', t, s % 4 === 2 ? 0.3 : 0.16, { pan: 0.3 }); if ([0, 3, 6, 10, 13].includes(s)) C.drum(s % 2 ? 'tom_h' : 'tom_l', t, 0.45, { pan: s % 2 ? 0.3 : -0.3 }); }
    C.drum('snare_pop', C.T(b, 4), 0.5, { bus: 'snare' }); C.drum('snare_pop', C.T(b, 12), 0.55, { bus: 'snare' });
    for (let s = 0; s < 16; s += 2) C.stab(C.T(b, s), voicing(ch, 62, 3), C.spb * 0.7, 0.35, 'brass');
  } else {
    for (const s of [0, 6, 8, 11]) C.drum('kick_808', C.T(b, s), s ? 0.75 : 1);
    C.drum('snare_pop', C.T(b, 4), 0.85, { bus: 'snare' }); C.drum('snare_pop', C.T(b, 12), 0.85, { bus: 'snare' }); C.drum('clap', C.T(b, 12), 0.4, { bus: 'snare' });
    C.drum('taiko', C.T(b, 0), 0.9); if (b % 2) C.drum('taiko', C.T(b, 14), 0.6);
    if (b % 4 === 0) C.drum('crash', C.T(b, 0), 0.4);
    for (const [s, l] of [[0, 3], [3, 3], [6, 2], [10, 4]]) C.stab(C.T(b, s), voicing(ch, 60, 4), C.spb * l, 0.9, 'brass');
    C.bass(C.T(b, 0), root, C.spb * 7, 0.85, 'sub808'); C.bass(C.T(b, 8), root + (b % 2 ? 3 : 0), C.spb * 7, 0.8, 'sub808');
  }
}

// ------------------------------------------------------------------ program bookkeeping
const barDur = (bpm) => 240 / bpm;
// startRendering as a promise on both the standard and the old webkit OfflineAudioContext
const renderP = (oc) => new Promise((res, rej) => { oc.oncomplete = (e) => res(e.renderedBuffer); try { const p = oc.startRendering(); if (p && p.then) p.then(res, rej); } catch (e) { rej(e); } });
function songBars(sg) { let n = 0; for (const [, k] of sg.sections) n += k; return n; }
export function songLen(sg) { return songBars(sg) * barDur(sg.bpm); }
// locate bar `bar` of a song: section letter, bar in section, section index
function locate(sg, bar) { let a = 0, i = 0; for (const [l, k] of sg.sections) { if (bar < a + k) return { sec: l, secBar: bar - a, secLen: k, secIdx: i, next: (sg.sections[i + 1] || ['o'])[0] }; a += k; i++; } return null; }
function melFor(sg, sec, len) {
  sg._mel = sg._mel || {}; const key = sec + len; if (sg._mel[key]) return sg._mel[key];
  const prog = progOf(sg, sec), style = sg.style;
  const center = style === 'house' ? 74 : style === 'jazz' ? 70 : sec === 'c' || sec === 'd' ? 74 : 69;
  return (sg._mel[key] = writeMelody(sg.seed * 7 + sec.charCodeAt(0), prog, len, sg.key, sg.mode, center, sec === 'c' ? 1 : 0));
}
// render bars [bar0, bar1) of a song into a Composer
export function composeSong(C, sg, style, bar0, bar1) {
  for (let bar = bar0; bar < bar1; bar++) {
    const L = locate(sg, bar); if (!L) break;
    const prog = progOf(sg, L.sec), Lnext = locate(sg, bar + 1), progN = Lnext ? progOf(sg, Lnext.sec) : prog;
    const S = { song: sg, sec: L.sec, secBar: L.secBar, secLen: L.secLen, secIdx: L.secIdx, nextSec: L.next, ch: chord(prog[L.secBar % prog.length]), chNext: chord(progN[(Lnext ? Lnext.secBar : 0) % progN.length]), bar, r: rng(sg.seed * 1009 + bar * 31), e: ENERGY[L.sec] ?? 0.7 };
    S.mel = melFor(sg, L.sec, L.secLen);
    if (style === 'jazz') { S.jz = sg._jz; BAR.jazz(C, S, bar - bar0); sg._jz = S.jzOut; } else if (style === 'title') titleBar(C, S, bar - bar0); else BAR[style](C, S, bar - bar0);
  }
}
for (const st of STATIONS) for (const sg of st.songs) sg.style = st.style;
TITLE.style = 'title';

// ------------------------------------------------------------------ streaming player
// Programs: station index 0..3 or 'title'. Each station has a virtual clock so tuning in lands mid-song, like real radio.
export class MusicPlayer {
  constructor(A) {
    this.A = A; this.prog = null; this.tok = 0; this.queue = []; this.busy = false; this.lib = null; this.next = null; this.failed = 0; this.sr = A.mobile ? 24000 : MSR;
    this.offset = STATIONS.map(() => Math.random() * 4000); this.gain = null;
    this.order = STATIONS.map((st, i) => { const r = rng(1234 + i * 77 + Math.floor(Math.random() * 1000)), o = st.songs.map((_, k) => k); for (let k = o.length - 1; k > 0; k--) { const j = Math.floor(r() * (k + 1)); [o[k], o[j]] = [o[j], o[k]]; } return o; });
  }
  get ctx() { return this.A.ctx; }
  _lib() { if (!this.lib) this.lib = new MusicLib((ch, sr) => this.A._mkBuf(ch, sr)); return this.lib; }
  // the song list for a program
  songs(prog) { return prog === 'title' ? [TITLE] : this.order[prog].map((k) => STATIONS[prog].songs[k]); }
  // where a station is at audio time t: { song, idx, bar, barStart (ctx time) }
  where(prog, t) {
    const list = this.songs(prog); let total = 0; for (const s of list) total += songLen(s);
    let p = prog === 'title' ? (t - (this.titleT0 ?? t)) % total : (t + this.offset[prog]) % total; if (p < 0) p += total;
    for (let i = 0; i < list.length; i++) { const L = songLen(list[i]); if (p < L) { const bd = barDur(list[i].bpm), bar = Math.floor(p / bd); return { song: list[i], idx: i, bar, barStart: t - (p - bar * bd) }; } p -= L; }
    return { song: list[0], idx: 0, bar: 0, barStart: t };
  }
  trackName(prog) { if (prog == null || prog === 'title') return ''; return this.where(prog, this.ctx.currentTime).song.name; }
  set(prog, out) {
    if (prog === this.prog && out === this.out) return;
    this.stop(0.25); this.prog = prog; this.out = out; if (prog == null) return;
    const t = this.ctx.currentTime;
    if (prog === 'title') this.titleT0 = t;
    const w = this.where(prog, t + 0.4);
    this.tok++; this.next = { song: w.song, idx: w.idx, bar: w.bar, at: w.barStart, first: true };
    this.gain = this.ctx.createGain(); this.gain.gain.value = 1; this.gain.connect(out);
  }
  stop(fade = 0.3) {
    const t = this.ctx.currentTime;
    if (this.gain) { const g = this.gain; g.gain.setTargetAtTime(0, t, fade / 3); setTimeout(() => { try { g.disconnect(); } catch (e) { /* gone */ } }, fade * 1000 + 400); }
    for (const q of this.queue) { try { q.src.stop(t + fade + 0.1); } catch (e) { /* not started */ } }
    this.queue.length = 0; this.gain = null; this.prog = null; this.tok++; this.next = null;
  }
  update() {
    const t = this.ctx.currentTime;
    for (let i = this.queue.length - 1; i >= 0; i--) if (this.queue[i].end < t - 0.5) this.queue.splice(i, 1);
    if (this.prog == null || this.busy || !this.next) return;
    const lastEnd = this.queue.length ? this.queue[this.queue.length - 1].at + this.queue[this.queue.length - 1].len : 0;
    if (this.queue.length && lastEnd - t > 10) return; // far enough ahead
    this._render();
  }
  // chunk plan: from next.bar up to the next 4-bar boundary inside the section (or the song end)
  _plan(n) {
    const sg = n.song, L = locate(sg, n.bar); if (!L) return null;
    let k = Math.min(4 - (L.secBar % 4), L.secLen - L.secBar); if (n.first && k > 2 && L.secBar % 4) k = Math.min(k, 2);
    return { bars: k, dur: k * barDur(sg.bpm) };
  }
  _fx(prog, lib, sr = MSR) { const f = prog === 'title' ? TITLE.fx : STATIONS[prog].fx; return { ...f, bpm: 0, ir: f.ir ? lib.irBuf(f.ir, sr) : null, gated: prog === 0 ? lib.irBuf('gated', sr) : null, sw8: prog !== 'title' && STATIONS[prog].style === 'jazz', lib }; }
  _render() {
    const n = this.next, plan = this._plan(n); if (!plan) return;
    const tok = this.tok, prog = this.prog, lib = this._lib(), sg = n.song, tail = 2.6;
    // advance the cursor now so the next chunk can be planned while this one renders
    const nb = n.bar + plan.bars; let nxt;
    if (nb >= songBars(sg)) { const list = this.songs(prog), idx = (n.idx + 1) % list.length; nxt = { song: list[idx], idx, bar: 0, at: n.at + plan.dur }; } else nxt = { song: sg, idx: n.idx, bar: nb, at: n.at + plan.dur };
    this.next = nxt;
    const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const style = prog === 'title' ? 'title' : STATIONS[prog].style, live = !OAC || this.failed > 2, lite = (this.slow || 0) >= 2, sr = lite ? 22050 : this.sr, fx = this._fx(prog, lib, live ? this.ctx.sampleRate : sr);
    if (lite) { fx.ir = null; fx.gated = null; }
    const go = (ctx, out, t0) => { const C = new Composer(ctx, out, t0, { ...fx, bpm: sg.bpm, swing: STATIONS[prog] ? STATIONS[prog].swing : 0 }); composeSong(C, sg, style, n.bar, n.bar + plan.bars); return C; };
    if (live) { // live fallback: schedule straight into the real context
      const at = Math.max(n.at, this.ctx.currentTime + 0.05); go(this.ctx, this.gain, at); this.queue.push({ src: { stop() {} }, at, len: plan.dur, end: at + plan.dur + tail }); return;
    }
    this.busy = true;
    let oc; const t0 = performance.now(); try { oc = new OAC(2, Math.ceil((plan.dur + tail) * sr), sr); go(oc, oc.destination, 0); } catch (e) { this.busy = false; this.failed++; return; }
    const done = (b) => {
      this.busy = false;
      // a device that renders slower than about twice real time drops to the lite chain (no convolution, lower rate)
      const ratio = (performance.now() - t0) / 1000 / plan.dur; this.slow = ratio > 0.5 ? Math.min(4, (this.slow || 0) + 1) : ratio < 0.15 ? Math.max(0, (this.slow || 0) - 1) : (this.slow || 0);
      if (tok !== this.tok || !b || !this.gain) return;
      const c = this.ctx, src = c.createBufferSource(); src.buffer = b; src.connect(this.gain);
      const now = c.currentTime + 0.03, at = n.at;
      if (at >= now) src.start(at); else { const off = now - at; if (off >= plan.dur) { this.next = { ...this.next, at: Math.max(this.next.at, now) }; return; } src.start(now, off); }
      this.queue.push({ src, at, len: plan.dur, end: at + b.duration, song: sg, bar: n.bar });
      if (this.onChunk) this.onChunk(prog, sg, n.bar, at);
    };
    renderP(oc).then(done, () => { this.busy = false; this.failed++; });
  }
  // render a whole stretch offline in one go (tests): returns Promise<AudioBuffer>
  static renderStretch(A, prog, bar0, bars, song = null, only = null) {
    const P = A.music, lib = P._lib(), sg = song || P.songs(prog)[0], OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext, dur = bars * barDur(sg.bpm) + 2.5;
    const oc = new OAC(2, Math.ceil(dur * MSR), MSR), style = prog === 'title' ? 'title' : STATIONS[prog].style, fx = P._fx(prog, lib);
    const C = new Composer(oc, oc.destination, 0, { ...fx, bpm: sg.bpm, swing: STATIONS[prog] ? STATIONS[prog].swing : 0, only }); composeSong(C, sg, style, bar0, bar0 + bars);
    return renderP(oc);
  }
}

// ------------------------------------------------------------------ adaptive score: three synchronised 8-bar stems
export const STEM_GAIN = { tension: 1.3, chase: 0.85, combat: 0.5 };
export class ScorePlayer {
  constructor(A) { this.A = A; this.bufs = null; this.busy = false; this.srcs = null; this.g = {}; this.idleT = 0; this.lv = { tension: 0, chase: 0, combat: 0 }; }
  ensure() {
    if (this.bufs || this.busy) return; const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext; if (!OAC) return;
    this.busy = true; const lib = this.A.music._lib(), dur = SCORE.bars * barDur(SCORE.bpm), tail = 3, out = {}, SR = 24000;
    const jobs = ['tension', 'chase', 'combat'].map((layer) => {
      const oc = new OAC(2, Math.ceil((dur + tail) * SR), SR), C = new Composer(oc, oc.destination, 0, { ...SCORE.fx, bpm: SCORE.bpm, ir: lib.irBuf(SCORE.fx.ir, SR), lib });
      for (let b = 0; b < SCORE.bars; b++) scoreBar(layer, C, b);
      return renderP(oc).then((buf) => { // fold the reverb tail back over the start so the stem loops seamlessly
        const n = Math.round(dur * SR), ch = [0, 1].map((c) => { const d = buf.getChannelData(c), o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = d[i]; for (let i = n; i < d.length; i++) o[i - n] += d[i]; return o; });
        out[layer] = this.A._mkBuf(ch, SR);
      });
    });
    Promise.all(jobs).then(() => { this.bufs = out; this.busy = false; }, () => { this.busy = false; });
  }
  // levels: { tension, chase, combat } targets 0..1
  update(dt, want, out) {
    const t = this.A.ctx.currentTime, any = want.tension + want.chase + want.combat > 0.001;
    if (any) this.ensure();
    if (!this.bufs) return;
    if (any && !this.srcs) {
      this.srcs = {}; const at = t + 0.05;
      for (const k of ['tension', 'chase', 'combat']) { const s = this.A.ctx.createBufferSource(), g = this.A.ctx.createGain(); s.buffer = this.bufs[k]; s.loop = true; g.gain.value = 0; s.connect(g); g.connect(out); s.start(at); this.srcs[k] = s; this.g[k] = g; }
    }
    if (!this.srcs) return;
    let sum = 0;
    for (const k of ['tension', 'chase', 'combat']) {
      const w = want[k], up = w > this.lv[k]; this.lv[k] += (w - this.lv[k]) * Math.min(1, dt * (up ? 0.9 : 0.3)); if (this.lv[k] < 0.002) this.lv[k] = 0;
      this.g[k].gain.setTargetAtTime(this.lv[k] * STEM_GAIN[k], t, 0.1); sum += this.lv[k];
    }
    this.idleT = sum > 0 ? 0 : this.idleT + dt;
    if (this.idleT > 8) { for (const k in this.srcs) { try { this.srcs[k].stop(); this.g[k].disconnect(); } catch (e) { /* ended */ } } this.srcs = null; }
  }
}

// ------------------------------------------------------------------ stings: short live cues on the real context
export function playSting(A, kind, out) {
  const lib = A.music._lib(), c = A.ctx, t = c.currentTime + 0.04;
  if (!A._stingRev) A._stingRev = lib.irBuf('hall', c.sampleRate);
  const C = new Composer(c, out, t, { bpm: 80, ir: A._stingRev, rev: 0.45, dly: null, sc: 0, comp: false, lib, sends: { pad: 0.6, keys: 0.45, lead: 0.4, drums: 0.3, snare: 0.4 }, gain: { sad: 2.6, warm: 1.7, low: 1.4 }[kind] || 0.95 });
  switch (kind) {
    case 'hit': C.drum('taiko', t, 1); C.drum('kick_808', t, 0.8); C.drum('crash', t, 0.5); C.stab(t, [45, 52, 57, 60], 1.4, 1, 'brass'); C.bass(t, 33, 2.4, 0.9, 'sub808'); C.pad(t + 0.02, [45, 52, 60], 3.2, 0.9, 'strings'); break;
    case 'warm': C.pad(t, [48, 55, 60, 64], 5, 0.9, 'strings'); C.keys(t + 0.3, [72], 2.5, 0.7, 'piano'); C.keys(t + 0.9, [76], 2.5, 0.6, 'piano'); C.keys(t + 1.5, [79], 3, 0.6, 'piano'); C.bass(t, 36, 4.5, 0.6, 'sub808'); break;
    case 'sad': C.pad(t, [45, 52, 57, 60], 6, 0.8, 'strings'); C.keys(t + 0.4, [69], 3, 0.7, 'piano'); C.keys(t + 1.5, [67], 3, 0.6, 'piano'); C.keys(t + 2.6, [64], 4, 0.6, 'piano'); C.lead(t + 0.8, 57, 4, 0.6, 'cello'); break;
    case 'rise': C.pad(t, [40, 47], 3.5, 0.8, 'strings'); C.pad(t + 1.3, [41, 48, 53], 3.2, 0.9, 'strings'); C.riser(t, 2.8, 1); C.drum('rev_crash', t + 0.7, 0.6, { bus: 'fx' }); C.drum('timp', t + 2.85, 0.8); C.drum('crash', t + 2.9, 0.45); break;
    case 'title': C.drum('taiko', t, 1); C.drum('kick_808', t, 0.9); C.drum('crash', t, 0.5); C.pad(t, [33, 45, 52, 57], 7, 1, 'strings'); C.pad(t + 0.5, [57, 64, 69], 6, 0.8, 'choir'); C.bass(t, 33, 6, 0.9, 'sub808'); for (const [d, n, l] of [[1.2, 76, 0.9], [1.85, 74, 0.35], [2.1, 72, 0.6], [2.7, 71, 2.5]]) C.keys(t + d, [n], l, 0.85, 'piano'); C.lead(t + 3, 45, 3.5, 0.7, 'cello'); break;
    case 'pass': C.drum('kick_808', t, 0.8); C.drum('crash', t, 0.4); C.stab(t, [57, 61, 64, 69], 0.35, 1, 'brass'); C.stab(t + 0.38, [59, 62, 66, 71], 0.3, 1, 'brass'); C.stab(t + 0.72, [62, 66, 69, 74], 2.2, 1.1, 'brass'); C.drum('taiko', t + 0.72, 0.8); C.drum('crash', t + 0.72, 0.45); C.bass(t + 0.72, 38, 2.5, 0.9, 'sub808'); C.pad(t + 0.72, [50, 57, 62, 66], 3, 0.8, 'strings'); break;
    case 'fail': C.drum('timp', t, 0.9); C.pad(t, [45, 48, 52], 3.5, 0.9, 'strings'); C.stab(t, [45, 48, 51], 1.6, 0.8, 'brass'); C.bass(t, 33, 3, 0.8, 'sub808'); C.keys(t + 0.6, [63], 2.5, 0.6, 'piano'); break;
    default: C.pad(t, [38, 45, 50], 4.5, 0.9, 'strings'); C.bass(t, 26, 3.5, 0.9, 'reese'); C.drum('timp', t, 0.6); C.lead(t + 0.5, 50, 3, 0.5, 'cello');
  }
  return C;
}
void OP; void buf;
