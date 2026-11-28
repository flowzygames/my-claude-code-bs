// Procedural sound bank. Every recipe renders a Float32Array (mono) in plain JS at its own sample rate:
// weapons, bullet impacts, foley, vehicle parts, synthesized engine loops, ambience beds and ambient events.
// GameAudio turns them into AudioBuffers lazily (or from a warm-up queue) and plays them through its buses.
import { TAU, rng, BQ, OP, pinkGen, brownGen, sat, buf, modal, burst, thump, norm, normRms, dcBlock, fadeEdges, foldLoop, scatter, echoes, lerp, clamp } from './aud_dsp.js';

export const HI = 44100, MID = 32000, LO = 22050, VLO = 16000;
const R = (r, a, b) => a + (b - a) * r();
const gauss = (x, w) => Math.exp(-(x * x) / (2 * w * w));
function mix(dst, src, i0 = 0, g = 1) { const n = Math.min(src.length, dst.length - i0); for (let i = 0; i < n; i++) dst[i0 + i] += src[i] * g; return dst; }
function satAll(a, k) { for (let i = 0; i < a.length; i++) a[i] = sat(a[i] * k); return a; }
function lowpass(a, sr, f, q = 0.707, n = 1) { for (let k = 0; k < n; k++) new BQ('lp', f, q, sr).run(a); return a; }
function highpass(a, sr, f, q = 0.707) { return new BQ('hp', f, q, sr).run(a); }
// N-wave / click transient
function click(out, i0, sr, amp, ms = 0.35) { const n = Math.max(2, Math.round(ms * 0.001 * sr)); for (let i = 0; i < n && i0 + i < out.length; i++) out[i0 + i] += amp * (1 - 2 * i / n); }
// a single small metallic / ceramic / glass "tink"
function tink(out, i0, sr, r, f, tau, amp, partials = [1, 2.71, 5.12]) { for (let k = 0; k < partials.length; k++) modal(out, i0, f * partials[k] * R(r, 0.98, 1.02), tau / (1 + k * 0.7), amp / (1 + k * 0.9), sr, r() * TAU); }
function grit(out, i0, sr, r, n, spread, amp, f = 4500) { const t = new Float32Array(Math.round(spread * sr) + 64); for (let k = 0; k < n; k++) { const j = Math.floor(r() * (t.length - 40)); const a = amp * R(r, 0.2, 1); for (let m = 0; m < 6; m++) t[j + m] += (r() * 2 - 1) * a * (1 - m / 6); } new BQ('hp', f, 0.7, sr).run(t); mix(out, t, i0); }

// band-limited periodic tone from a one-cycle wavetable: amp(k) gives the k-th harmonic amplitude
function addTone(o, sr, f, amp, i0 = 0, n = o.length - i0, ph0 = 0) {
  const T = 2048, tab = new Float32Array(T + 1), K = Math.max(1, Math.floor(sr * 0.45 / f));
  for (let k = 1; k <= K; k++) { const a = amp(k); if (!a) continue; for (let j = 0; j <= T; j++) tab[j] += Math.sin(TAU * k * j / T) * a; }
  let ph = ph0 % 1; const d = f / sr;
  for (let i = 0; i < n && i0 + i < o.length; i++) { const x = ph * T, j = x | 0, fr = x - j; o[i0 + i] += tab[j] + (tab[j + 1] - tab[j]) * fr; ph += d; if (ph >= 1) ph -= 1; }
}
// ------------------------------------------------------------------ weapons
const GUN = {
  pistol: { len: 0.6, crack: 0.9, body: 150, bodyTau: 0.03, boom: 0.6, nTau: 0.034, nLp: 5200, k: 2.3, mech: [0.05, 0.22, 3100], tail: 0.22, farLp: 1700 },
  smg: { len: 0.45, crack: 0.75, body: 170, bodyTau: 0.022, boom: 0.45, nTau: 0.024, nLp: 6200, k: 2.1, mech: [0.032, 0.32, 2600], tail: 0.16, farLp: 1900 },
  shotgun: { len: 1.0, crack: 0.75, body: 80, bodyTau: 0.075, boom: 1.05, nTau: 0.08, nLp: 3300, k: 3.0, mech: null, tail: 0.4, farLp: 1100 },
  rifle: { len: 0.75, crack: 1.0, body: 118, bodyTau: 0.042, boom: 0.75, nTau: 0.046, nLp: 7400, k: 2.6, mech: [0.036, 0.18, 3600], tail: 0.28, farLp: 1500 },
};
function gunNear(P, r, sr) {
  const o = buf(P.len, sr);
  // muzzle crack: N-wave plus a few ms of bright noise
  click(o, 0, sr, P.crack, 0.4); burst(o, 0, sr, r, { dur: 0.012, tau: 0.0016, amp: P.crack * 1.2, f: 2600, type: 'hp' });
  // blast: lowpassed noise with a falling cutoff, a pink chest layer and a pitched thump
  burst(o, 0, sr, r, { dur: P.nTau * 9, att: 0.0004, tau: P.nTau, amp: P.boom * 1.6, f: P.nLp, f1: P.nLp * 0.18, type: 'lp', q: 0.6 });
  burst(o, 0, sr, r, { dur: P.nTau * 10, att: 0.001, tau: P.nTau * 1.6, amp: P.boom * 1.1, f: 1100, f1: 220, type: 'lp', color: 'p' });
  thump(o, 0, sr, P.body * 2.4, P.body, 0.005, P.bodyTau, P.boom * 1.3);
  satAll(o, P.k);
  // short outdoor slap baked in; the location reverb adds the rest
  burst(o, Math.round(0.022 * sr), sr, r, { dur: P.tail * 3, att: 0.004, tau: P.tail * 0.5, amp: P.boom * 0.1, f: 1600, f1: 500, type: 'lp' });
  // mechanical action: slide / bolt cycling
  if (P.mech) { const i = Math.round(P.mech[0] * sr * R(r, 0.9, 1.1)); tink(o, i, sr, r, P.mech[2], 0.008, P.mech[1], [1, 1.52, 2.33, 3.1]); burst(o, i, sr, r, { dur: 0.02, tau: 0.003, amp: P.mech[1] * 0.8, f: 4000, type: 'hp' }); }
  dcBlock(o, sr, 25); fadeEdges(o, sr, 0, 0.05);
  return norm(o, 0.97);
}
function gunFar(P, r, sr) {
  const n = gunNear(P, r, sr), o = buf(2.2, sr); mix(o, n, 0, 1);
  lowpass(o, sr, P.farLp, 0.6, 2);
  burst(o, Math.round(0.01 * sr), sr, r, { dur: 1.6, att: 0.03, tau: 0.45, amp: 0.1, f: 500, type: 'lp', color: 'b' });
  echoes(o, sr, [[R(r, 0.16, 0.3), 0.42, 1300], [R(r, 0.45, 0.75), 0.28, 1000], [R(r, 0.85, 1.3), 0.16, 800], [R(r, 1.3, 1.8), 0.08, 700]]);
  dcBlock(o, sr, 25); fadeEdges(o, sr, 0, 0.3); return norm(o, 0.8);
}

// ------------------------------------------------------------------ engine loops
// fire: firing angles (crank degrees over one cycle), banks: exhaust bank per cylinder, pipe: round-trip delay per bank (s)
// res: [[Hz, Q, gain]] exhaust/body resonances, mlp: muffler cutoff, tau: combustion pulse width (on/off load)
const ev = (n, step) => Array.from({ length: n }, (_, i) => i * step);
export const ENGINES = {
  i4: { cyl: 4, fire: [0, 180, 360, 540], banks: [0, 0, 0, 0], idle: 850, red: 6800, pipe: [0.0095], fb: -0.42, res: [[108, 3, 1], [430, 2.5, 0.55], [1380, 3, 0.22]], mlp: 1900, tauOn: 0.0006, tauOff: 0.0013, nz: 0.35, imb: 0.07, rough: 0.05, intake: [1800, 0.22], mech: 0.06, k: 1.5, vol: 0.8 },
  i4s: { cyl: 4, fire: [0, 180, 360, 540], banks: [0, 0, 0, 0], idle: 900, red: 7200, pipe: [0.0078], fb: -0.38, res: [[132, 3, 1], [540, 2.5, 0.6], [1750, 3, 0.25]], mlp: 2300, tauOn: 0.00055, tauOff: 0.0012, nz: 0.4, imb: 0.06, rough: 0.05, intake: [2100, 0.26], mech: 0.07, k: 1.5, vol: 0.72 },
  v8: { cyl: 8, fire: ev(8, 90), banks: [0, 1, 1, 0, 1, 0, 0, 1], idle: 700, red: 6200, pipe: [0.0122, 0.0141], fb: -0.55, res: [[74, 3, 1], [255, 2.5, 0.75], [820, 3, 0.3]], mlp: 1150, tauOn: 0.0007, tauOff: 0.0016, nz: 0.45, imb: 0.12, rough: 0.09, intake: [1250, 0.2], mech: 0.04, k: 2.3, vol: 1.15 },
  v8t: { cyl: 8, fire: ev(8, 90), banks: [0, 1, 1, 0, 1, 0, 0, 1], idle: 680, red: 5600, pipe: [0.0131, 0.0136], fb: -0.5, res: [[68, 3, 1], [230, 2.5, 0.6], [700, 3, 0.25]], mlp: 1250, tauOn: 0.0008, tauOff: 0.0016, nz: 0.4, imb: 0.07, rough: 0.06, intake: [1100, 0.18], mech: 0.05, k: 1.8, vol: 1.0 },
  v12: { cyl: 12, fire: ev(12, 60), banks: ev(12, 1).map((i) => i % 2), idle: 650, red: 6500, pipe: [0.0102, 0.0104], fb: -0.4, res: [[92, 2, 1], [360, 2, 0.5], [1150, 2.5, 0.3]], mlp: 1500, tauOn: 0.0007, tauOff: 0.0014, nz: 0.25, imb: 0.03, rough: 0.025, intake: [1500, 0.14], mech: 0.03, k: 1.25, vol: 0.85 },
  f6: { cyl: 6, fire: ev(6, 120), banks: [0, 1, 0, 1, 0, 1], idle: 900, red: 7800, pipe: [0.0083, 0.0086], fb: -0.48, res: [[122, 3, 1], [570, 3, 0.8], [1720, 3.5, 0.45]], mlp: 2700, tauOn: 0.0005, tauOff: 0.0011, nz: 0.4, imb: 0.05, rough: 0.04, intake: [2400, 0.34], mech: 0.05, k: 1.9, vol: 1.0, turbo: 1 },
  v10: { cyl: 10, fire: ev(10, 72), banks: ev(10, 1).map((i) => i % 2), idle: 1000, red: 8700, pipe: [0.0071, 0.0074], fb: -0.45, res: [[152, 3, 1], [720, 3, 0.8], [2300, 3, 0.5]], mlp: 3500, tauOn: 0.00045, tauOff: 0.001, nz: 0.35, imb: 0.04, rough: 0.035, intake: [2900, 0.42], mech: 0.04, whine: 9.5, k: 2.0, vol: 1.1, turbo: 1 },
  dsl: { cyl: 6, fire: ev(6, 120), banks: [0, 0, 0, 0, 0, 0], idle: 650, red: 3300, pipe: [0.0145], fb: -0.45, res: [[70, 2.5, 1], [245, 2, 0.6], [720, 2, 0.4]], mlp: 1350, tauOn: 0.0009, tauOff: 0.0015, nz: 0.55, imb: 0.05, rough: 0.06, intake: [1400, 0.16], mech: 0.05, clatter: 0.75, k: 1.6, vol: 0.95, turbo: 1 },
  bigd: { cyl: 6, fire: ev(6, 120), banks: [0, 0, 0, 0, 0, 0], idle: 550, red: 2350, pipe: [0.019], fb: -0.5, res: [[56, 2.5, 1], [192, 2, 0.7], [560, 2.5, 0.42]], mlp: 950, tauOn: 0.0011, tauOff: 0.0018, nz: 0.6, imb: 0.06, rough: 0.07, intake: [1100, 0.14], mech: 0.04, clatter: 0.95, k: 1.7, vol: 1.15, turbo: 1 },
  b4: { cyl: 4, fire: [0, 180, 360, 540], banks: [0, 0, 0, 0], idle: 1300, red: 13500, pipe: [0.0042], fb: -0.4, res: [[225, 3, 1], [1100, 3, 0.7], [3200, 3, 0.5]], mlp: 4300, tauOn: 0.00035, tauOff: 0.0008, nz: 0.4, imb: 0.05, rough: 0.05, intake: [3600, 0.4], mech: 0.06, k: 2.2, vol: 0.95 },
  r2: { cyl: 1, two: true, fire: [0], banks: [0], idle: 1800, red: 10500, pipe: [0.0034], fb: 0.62, res: [[240, 4, 1], [1300, 4, 0.8], [3100, 3, 0.5]], mlp: 4000, tauOn: 0.0004, tauOff: 0.0009, nz: 0.6, imb: 0, rough: 0.12, intake: [2600, 0.3], mech: 0.02, k: 2.6, vol: 0.85 },
};
// which archetype a vehicle uses
export function archOf(s) {
  if (!s) return 'i4';
  if (s.kind === 'bike') return /moped|scoot|2t/i.test(s.name || '') ? 'r2' : 'b4';
  switch (s.cls) {
    case 'Muscle': return 'v8';
    case 'Super': return 'v10';
    case 'Sports': return 'f6';
    case 'Luxury': return 'v12';
    case 'SUV': case 'Tactical SUV': case 'Pickup': case 'Police': return 'v8t';
    case 'Van': case 'Emergency': case 'Armored': return 'dsl';
    case 'Truck': case 'Bus': return 'bigd';
    case 'Compact': return 'i4s';
    default: return s.mass > 4 ? 'bigd' : 'i4';
  }
}
// the rpm of each loop layer: four points spaced geometrically from idle to near the redline
export function layerRpms(E) { const a = E.idle, b = E.red * 0.96, q = Math.pow(b / a, 1 / 3); return [a, a * q, a * q * q, b]; }

export function engineLoop(E, rpm, load, sr, seed) {
  const r = rng(seed), stroke = E.two ? 360 : 720, Tc = (stroke / 360) * 60 / rpm;
  const nc = Math.max(3, Math.round(0.7 / Tc)), L = Math.round(nc * Tc * sr), nb = E.pipe.length;
  const exc = []; for (let b = 0; b < nb; b++) exc.push(new Float32Array(L));
  const imb = E.fire.map(() => 1 + (r() * 2 - 1) * E.imb);
  const ts = Math.max(1.5, lerp(E.tauOn, E.tauOff, 1 - load) * sr * (rpm > 0.6 * E.red ? 0.85 : 1)), span = Math.ceil(ts * 7);
  const idleK = rpm < E.idle * 1.4 ? 1.8 : 1, aLoad = load > 0.5 ? 1 : 0.28;
  const mech = new Float32Array(L);
  for (let c = 0; c < nc; c++) for (let k = 0; k < E.cyl; k++) {
    const t = c * Tc + (E.fire[k] / stroke) * Tc + (r() - 0.5) * Tc * 0.004;
    const i0 = Math.round(t * sr), A = imb[k] * (1 + (r() * 2 - 1) * E.rough * idleK) * aLoad, e = exc[E.banks[k]];
    for (let j = 0; j < span; j++) { const x = j / ts; e[(i0 + j) % L] += A * (x * Math.exp(1 - x) + E.nz * (r() * 2 - 1) * Math.exp(-x * 0.4)); }
    // valve train ticks and diesel injector knock
    if (E.mech) { const ti = (i0 + Math.round(Tc * sr * 0.37)) % L; for (let j = 0; j < 12; j++) mech[(ti + j) % L] += (r() * 2 - 1) * E.mech * 0.6 * (1 - j / 12); }
    if (E.clatter) { const tmp = new Float32Array(Math.round(0.012 * sr)); tink(tmp, 0, sr, r, R(r, 1900, 2300), 0.0028, E.clatter * (0.55 + 0.45 * load) * idleK * 0.6, [1, 1.63, 2.9]); for (let j = 0; j < tmp.length; j++) mech[(i0 + j) % L] += tmp[j]; }
  }
  // exhaust: a comb (pipe round trip) with a damped loop per bank; two passes so the loop is periodic and seamless
  const out = new Float32Array(L);
  for (let b = 0; b < nb; b++) {
    const D = Math.max(2, Math.round(E.pipe[b] * sr)), line = new Float32Array(D), damp = new OP(2400, sr), e = exc[b]; let w = 0;
    for (let pass = 0; pass < 2; pass++) for (let i = 0; i < L; i++) { const y = e[i] + E.fb * damp.lp(line[w]); line[w] = y; w = (w + 1) % D; if (pass) out[i] += y; }
  }
  const res = E.res.map(([f, q, g]) => [new BQ('bp', f, q, sr), g]), mlp = new BQ('lp', E.mlp * (0.65 + 0.6 * load), 0.8, sr), mlp2 = new BQ('lp', E.mlp * 1.6, 0.6, sr);
  const inBQ = new BQ('bp', E.intake[0], 1.4, sr), hp = new OP(28, sr), pk = new BQ('pk', E.res[0][0] * 2, 1, sr, 3);
  const res2 = new Float32Array(L);
  for (let pass = 0; pass < 2; pass++) for (let i = 0; i < L; i++) {
    const x = out[i]; let y = x * 0.35; for (let k = 0; k < res.length; k++) y += res[k][0].p(x) * res[k][1];
    y = mlp2.p(mlp.p(y)); y = pk.p(y);
    const intake = inBQ.p(x + (r() * 2 - 1) * 0.3) * E.intake[1] * (0.25 + 0.75 * load) * (0.6 + 0.6 * rpm / E.red);
    const v = hp.hp(sat((y + intake) * E.k) + mech[i]);
    if (pass) res2[i] = v;
  }
  if (E.whine) { const f = Math.round((rpm / 60) * E.whine * (L / sr)) / (L / sr); for (let i = 0; i < L; i++) res2[i] += Math.sin(TAU * f * i / sr) * 0.035 * (0.5 + 0.5 * load) * (rpm / E.red); }
  return { data: normRms(res2, E.vol * (load > 0.5 ? 0.21 : 0.12) * (0.75 + 0.25 * rpm / E.red)), rpm: (stroke / 360) * 60 * nc * sr / L / 1 };
}

// ------------------------------------------------------------------ footsteps
const FS = {
  asphalt: { f: 1600, q: 0.9, tau: 0.012, amp: 0.8, grit: [6, 4200, 0.25], th: [110, 0.02, 0.35] },
  concrete: { f: 2400, q: 1.0, tau: 0.009, amp: 0.85, grit: [5, 5200, 0.22], th: [135, 0.018, 0.32] },
  wood: { modes: [[220, 0.05, 0.5], [560, 0.03, 0.32], [1150, 0.015, 0.18]], f: 900, q: 1, tau: 0.01, amp: 0.4, th: [95, 0.03, 0.4] },
  metal: { modes: [[380, 0.12, 0.25], [950, 0.08, 0.22], [1850, 0.05, 0.16], [3100, 0.03, 0.1]], f: 2000, q: 1, tau: 0.008, amp: 0.45, th: [120, 0.02, 0.3] },
  grass: { soft: 1, f: 1700, type: 'lp', tau: 0.06, att: 0.015, amp: 0.55, grit: [14, 3000, 0.08], th: [80, 0.03, 0.15] },
  sand: { soft: 1, f: 1100, tau: 0.05, att: 0.01, amp: 0.45, grit: [28, 2600, 0.14], th: [85, 0.03, 0.2] },
  water: { water: 1 },
  tile: { f: 3000, q: 1.2, tau: 0.004, amp: 0.75, modes: [[2600, 0.012, 0.25], [4900, 0.008, 0.15]], th: [160, 0.015, 0.3] },
  carpet: { soft: 1, f: 600, type: 'lp', tau: 0.02, amp: 0.6, th: [90, 0.03, 0.5] },
  heel: { f: 4000, q: 1.5, tau: 0.003, amp: 0.7, modes: [[3200, 0.008, 0.3], [5500, 0.006, 0.18]], th: [180, 0.01, 0.2] },
};
function footstep(S, r, sr, run) {
  const o = buf(0.32, sr), A = run ? 1.35 : 1;
  const hit = (i0, g) => {
    if (S.water) { burst(o, i0, sr, r, { dur: 0.25, att: 0.004, tau: 0.07, amp: 0.7 * g, f: 1300, f1: 500, q: 0.8 }); for (let k = 0; k < 5; k++) { const j = i0 + Math.round(R(r, 0.01, 0.12) * sr); modal(o, j, R(r, 500, 900), 0.015, 0.12 * g, sr, 0, R(r, -0.6, -0.3)); } burst(o, i0, sr, r, { dur: 0.28, att: 0.03, tau: 0.08, amp: 0.25 * g, f: 600, type: 'lp', color: 'p' }); return; }
    burst(o, i0, sr, r, { dur: S.tau * 8 + (S.att || 0), att: S.att || 0.0008, tau: S.tau * (run ? 1.2 : 1), amp: S.amp * g, f: S.f * R(r, 0.85, 1.15), q: S.q || 0.8, type: S.type || 'bp', color: S.soft ? 'p' : 'w' });
    if (S.modes) for (const [f, t, a] of S.modes) modal(o, i0, f * R(r, 0.94, 1.06), t, a * g, sr, r() * TAU);
    if (S.grit) grit(o, i0, sr, r, Math.round(S.grit[0] * (run ? 1.6 : 1)), S.soft ? 0.1 : 0.04, S.grit[2] * g, S.grit[1]);
    if (S.th) thump(o, i0, sr, S.th[0] * 1.6, S.th[0], 0.004, S.th[1], S.th[2] * g);
  };
  hit(0, A); hit(Math.round(R(r, run ? 0.045 : 0.06, run ? 0.065 : 0.09) * sr), 0.38 * A);
  if (run && !S.water) burst(o, Math.round(0.02 * sr), sr, r, { dur: 0.08, att: 0.01, tau: 0.025, amp: 0.15, f: 3000, q: 0.7, color: S.soft ? 'p' : 'w' });
  dcBlock(o, sr, 40); fadeEdges(o, sr, 0.0005, 0.03); return norm(o, 0.8);
}

// ------------------------------------------------------------------ recipes: name -> { sr, v (variants), loop, make(r, sr, k) }
export const RECIPES = {};
const def = (name, sr, v, make, loop = false) => { RECIPES[name] = { sr, v, make, loop }; };
for (const k in GUN) { def('gun_' + k, HI, 3, (r, sr) => gunNear(GUN[k], r, sr)); def('gunfar_' + k, LO, 2, (r, sr) => gunFar(GUN[k], r, sr)); }
for (const k in FS) def('fs_' + k, MID, 8, (r, sr, i) => footstep(FS[k], r, sr, i >= 4));
def('fs_wet', MID, 3, (r, sr) => { const o = buf(0.2, sr); burst(o, 0, sr, r, { dur: 0.15, att: 0.002, tau: 0.03, amp: 0.6, f: 1700, q: 0.9 }); for (let k = 0; k < 3; k++) modal(o, Math.round(R(r, 0.005, 0.06) * sr), R(r, 700, 1300), 0.01, 0.15, sr, 0, -0.4); return norm(dcBlock(o, sr), 0.7); });

// --- weapon handling
def('mech_shotgun', HI, 2, (r, sr) => { const o = buf(0.5, sr); const clack = (i, a) => { tink(o, i, sr, r, R(r, 1050, 1250), 0.02, a, [1, 2.1, 3.7, 5.3]); burst(o, i, sr, r, { dur: 0.03, tau: 0.006, amp: a, f: 2600, q: 0.9 }); thump(o, i, sr, 300, 170, 0.004, 0.02, a * 0.6); }; clack(0, 0.8); burst(o, Math.round(0.07 * sr), sr, r, { dur: 0.08, att: 0.03, tau: 0.02, amp: 0.25, f: 1500, q: 1.1 }); clack(Math.round(R(r, 0.16, 0.2) * sr), 1); return norm(dcBlock(o, sr), 0.85); });
def('casing', HI, 4, (r, sr) => { const o = buf(0.5, sr); let t = 0, a = 0.7; const f = R(r, 4200, 6200); for (let k = 0; k < 4; k++) { tink(o, Math.round(t * sr), sr, r, f * R(r, 0.97, 1.03), 0.05, a, [1, 1.58, 2.71]); t += R(r, 0.06, 0.12) * (1 - k * 0.2); a *= 0.5; } return norm(dcBlock(o, sr), 0.6); });
def('casing_shell', HI, 2, (r, sr) => { const o = buf(0.35, sr); burst(o, 0, sr, r, { dur: 0.04, tau: 0.008, amp: 0.7, f: 1200, q: 1.5 }); burst(o, Math.round(0.11 * sr), sr, r, { dur: 0.03, tau: 0.006, amp: 0.35, f: 1400, q: 1.5 }); modal(o, 0, 850, 0.015, 0.2, sr); return norm(o, 0.5); });
def('dryfire', HI, 2, (r, sr) => { const o = buf(0.08, sr); tink(o, 0, sr, r, R(r, 2100, 2500), 0.005, 0.8, [1, 2.2, 4.1]); burst(o, 0, sr, r, { dur: 0.01, tau: 0.002, amp: 0.6, f: 5000, type: 'hp' }); return norm(o, 0.7); });
def('reload_out', HI, 2, (r, sr) => { const o = buf(0.3, sr); tink(o, 0, sr, r, 2600, 0.006, 0.6, [1, 1.8, 3.3]); burst(o, Math.round(0.03 * sr), sr, r, { dur: 0.1, att: 0.02, tau: 0.03, amp: 0.4, f: 1800, q: 1.2 }); burst(o, Math.round(0.12 * sr), sr, r, { dur: 0.15, att: 0.03, tau: 0.04, amp: 0.25, f: 1200, q: 0.6, color: 'p' }); return norm(dcBlock(o, sr), 0.6); });
def('reload_in', HI, 2, (r, sr) => { const o = buf(0.45, sr); tink(o, 0, sr, r, 1450, 0.012, 0.8, [1, 2.0, 3.0, 4.4]); thump(o, 0, sr, 260, 150, 0.003, 0.015, 0.5); burst(o, 0, sr, r, { dur: 0.02, tau: 0.004, amp: 0.6, f: 3000, q: 1 }); const j = Math.round(R(r, 0.22, 0.28) * sr); burst(o, j, sr, r, { dur: 0.05, att: 0.01, tau: 0.01, amp: 0.3, f: 2200, q: 1.3 }); tink(o, j + Math.round(0.04 * sr), sr, r, 2300, 0.01, 0.9, [1, 1.7, 2.6, 3.9]); return norm(dcBlock(o, sr), 0.65); });
def('crack', HI, 3, (r, sr) => { const o = buf(0.2, sr); click(o, 0, sr, 1, 0.35); burst(o, 0, sr, r, { dur: 0.03, tau: 0.004, amp: 0.8, f: 4500, type: 'hp' }); burst(o, Math.round(0.002 * sr), sr, r, { dur: 0.15, att: 0.002, tau: 0.035, amp: 0.15, f: 2500, f1: 1200, q: 1 }); return norm(dcBlock(o, sr), 0.9); });
def('whizz', HI, 3, (r, sr) => { const o = buf(0.35, sr), n = o.length, bq = new BQ('bp', 3500, 4, sr), f0 = R(r, 3200, 4200), f1 = R(r, 1000, 1500); for (let i = 0; i < n; i++) { const u = i / n; if ((i & 15) === 0) bq.set('bp', f0 * Math.pow(f1 / f0, u), 5, sr); o[i] = bq.p(r() * 2 - 1) * gauss(u - 0.35, 0.16) * (1 + 0.4 * Math.sin(TAU * 70 * i / sr)); } return norm(o, 0.7); });
// --- bullet impacts
def('imp_concrete', HI, 3, (r, sr) => { const o = buf(0.4, sr); click(o, 0, sr, 0.6, 0.3); burst(o, 0, sr, r, { dur: 0.03, tau: 0.003, amp: 0.9, f: 3500, type: 'hp' }); grit(o, Math.round(0.002 * sr), sr, r, 10, 0.05, 0.35, 3500); burst(o, 0, sr, r, { dur: 0.25, att: 0.002, tau: 0.04, amp: 0.4, f: 1100, q: 0.8, color: 'p' }); thump(o, 0, sr, 400, 200, 0.004, 0.02, 0.3); return norm(dcBlock(o, sr), 0.85); });
def('imp_metal', HI, 3, (r, sr) => { const o = buf(0.7, sr); click(o, 0, sr, 0.7, 0.2); const f = R(r, 1000, 1600); for (const [m, t, a] of [[1, 0.25, 0.4], [2.3, 0.15, 0.35], [3.9, 0.09, 0.25], [5.6, 0.05, 0.2], [7.7, 0.03, 0.1]]) modal(o, 0, f * m * R(r, 0.97, 1.03), t * R(r, 0.6, 1.2), a, sr, r() * TAU); burst(o, 0, sr, r, { dur: 0.02, tau: 0.003, amp: 0.7, f: 6000, type: 'hp' }); if (r() < 0.5) modal(o, Math.round(0.01 * sr), R(r, 2400, 3400), 0.12, 0.15, sr, 0, -0.35); return norm(dcBlock(o, sr), 0.8); });
def('imp_glass', HI, 2, (r, sr) => { const o = buf(0.6, sr); burst(o, 0, sr, r, { dur: 0.04, tau: 0.006, amp: 0.9, f: 4000, type: 'hp' }); scatter(o, sr, r, 26, 0, 0.3, (a, i) => tink(a, i, sr, r, R(r, 3000, 9000), R(r, 0.01, 0.05), R(r, 0.05, 0.25), [1, 1.9]), (u) => Math.exp(-u * 3)); return norm(dcBlock(o, sr), 0.8); });
def('imp_flesh', HI, 3, (r, sr) => { const o = buf(0.3, sr); thump(o, 0, sr, 160, 70, 0.006, 0.03, 0.9); burst(o, 0, sr, r, { dur: 0.08, att: 0.0005, tau: 0.018, amp: 0.8, f: 1800, type: 'lp' }); burst(o, Math.round(0.004 * sr), sr, r, { dur: 0.12, att: 0.005, tau: 0.04, amp: 0.35, f: 650, q: 2 }); return norm(dcBlock(o, sr), 0.85); });
def('imp_wood', HI, 2, (r, sr) => { const o = buf(0.35, sr); for (const [f, t, a] of [[R(r, 280, 360), 0.05, 0.6], [R(r, 700, 860), 0.03, 0.4], [R(r, 1400, 1700), 0.015, 0.25]]) modal(o, 0, f, t, a, sr, r() * TAU); burst(o, 0, sr, r, { dur: 0.03, tau: 0.004, amp: 0.6, f: 2500, q: 0.8 }); grit(o, 0, sr, r, 8, 0.06, 0.2, 3000); return norm(dcBlock(o, sr), 0.8); });
def('imp_water', HI, 2, (r, sr) => { const o = buf(0.45, sr); burst(o, 0, sr, r, { dur: 0.2, att: 0.002, tau: 0.05, amp: 0.7, f: 1300, f1: 600, q: 0.9 }); for (let k = 0; k < 6; k++) modal(o, Math.round(R(r, 0.01, 0.2) * sr), R(r, 450, 900), R(r, 0.01, 0.03), 0.15, sr, 0, -0.5); return norm(dcBlock(o, sr), 0.75); });
def('imp_dirt', HI, 2, (r, sr) => { const o = buf(0.35, sr); thump(o, 0, sr, 220, 90, 0.005, 0.02, 0.6); burst(o, 0, sr, r, { dur: 0.15, att: 0.001, tau: 0.03, amp: 0.6, f: 1500, type: 'lp', color: 'p' }); grit(o, Math.round(0.01 * sr), sr, r, 18, 0.15, 0.15, 2000); return norm(dcBlock(o, sr), 0.8); });
def('ricochet', HI, 3, (r, sr) => { const o = buf(0.6, sr); click(o, 0, sr, 0.5); burst(o, 0, sr, r, { dur: 0.02, tau: 0.003, amp: 0.6, f: 4000, type: 'hp' }); const f0 = R(r, 2800, 3800), f1 = f0 * R(r, 0.45, 0.6); let ph = 0; for (let i = Math.round(0.005 * sr); i < o.length; i++) { const u = i / o.length; ph += TAU * (f0 + (f1 - f0) * u + 40 * Math.sin(TAU * 13 * i / sr)) / sr; o[i] += Math.sin(ph) * 0.35 * Math.exp(-u * 5) * Math.min(1, u * 40); } burst(o, 0, sr, r, { dur: 0.4, att: 0.005, tau: 0.1, amp: 0.12, f: 3000, q: 3 }); return norm(o, 0.7); });
// --- explosions & weather
function explosionRec(r, sr, far) {
  const o = buf(4.2, sr);
  burst(o, 0, sr, r, { dur: 0.6, att: 0.0005, tau: 0.08, amp: 2, f: 5200, f1: 300, type: 'lp', q: 0.5 });
  thump(o, 0, sr, 110, 30, 0.05, 0.9, 1.7, 3.5);
  burst(o, Math.round(0.01 * sr), sr, r, { dur: 4, att: 0.03, tau: 1.1, amp: 1.1, f: 420, f1: 60, type: 'lp', color: 'b', q: 0.6 });
  scatter(o, sr, r, 90, 0.04, 1.4, (a, i, u) => burst(a, i, sr, r, { dur: 0.01, tau: 0.002, amp: R(r, 0.1, 0.4) * (1 - u), f: R(r, 2000, 6000), type: 'hp' }), (u) => Math.exp(-u * 2.5));
  satAll(o, 1.8);
  if (far) { lowpass(o, sr, 900, 0.6, 2); echoes(o, sr, [[0.3, 0.4, 700], [0.8, 0.25, 500], [1.5, 0.14, 400]]); }
  dcBlock(o, sr, 18); fadeEdges(o, sr, 0, 0.4); return norm(o, 0.98);
}
def('explosion', LO, 2, (r, sr) => explosionRec(r, sr, false));
def('exp_far', LO, 1, (r, sr) => explosionRec(r, sr, true));
def('debris', MID, 3, (r, sr) => { const o = buf(2.4, sr); scatter(o, sr, r, 45, 0.25, 2.2, (a, i, u) => tink(a, i, sr, r, R(r, 900, 5200), R(r, 0.02, 0.09), R(r, 0.05, 0.3) * (1 - u * 0.6)), (u) => Math.exp(-u * 1.8)); scatter(o, sr, r, 30, 0.15, 2.0, (a, i, u) => { thump(a, i, sr, R(r, 250, 420), R(r, 140, 220), 0.003, 0.02, R(r, 0.1, 0.35) * (1 - u * 0.5)); burst(a, i, sr, r, { dur: 0.03, tau: 0.006, amp: 0.2, f: 1500, type: 'lp' }); }, (u) => Math.exp(-u * 1.5)); fadeEdges(o, sr, 0.01, 0.2); return norm(dcBlock(o, sr), 0.6); });
def('thunder', LO, 3, (r, sr, k) => {
  const o = buf(7.5, sr);
  if (k === 0) { burst(o, 0, sr, r, { dur: 0.4, att: 0.002, tau: 0.06, amp: 1.2, f: 3000, f1: 800, type: 'lp' }); scatter(o, sr, r, 40, 0, 0.3, (a, i) => burst(a, i, sr, r, { dur: 0.02, tau: 0.004, amp: R(r, 0.2, 0.6), f: R(r, 1500, 4000), type: 'hp' })); }
  scatter(o, sr, r, 34, 0.05, 5.2, (a, i, u) => burst(a, i, sr, r, { dur: 1.6, att: R(r, 0.02, 0.2), tau: R(r, 0.25, 0.8), amp: R(r, 0.25, 0.8) * (1 - u * 0.6), f: R(r, 250, 700), f1: R(r, 70, 150), type: 'lp', color: 'b', q: 0.6 }), (u) => Math.exp(-u * 1.2));
  thump(o, 0, sr, 60, 24, 0.4, 2, 0.8, 6);
  satAll(o, 1.3); fadeEdges(o, sr, 0.005, 1.2); return norm(dcBlock(o, sr, 15), 0.95);
});
// --- melee & bodies
def('punch', HI, 3, (r, sr) => { const o = buf(0.28, sr); thump(o, 0, sr, 150, 70, 0.006, 0.025, 0.9); burst(o, 0, sr, r, { dur: 0.05, att: 0.0003, tau: 0.012, amp: 0.95, f: 2600, type: 'lp' }); burst(o, Math.round(0.003 * sr), sr, r, { dur: 0.1, att: 0.004, tau: 0.03, amp: 0.3, f: 800, q: 1.8 }); satAll(o, 1.6); return norm(dcBlock(o, sr), 0.9); });
def('bat', HI, 2, (r, sr) => { const o = buf(0.35, sr); for (const [f, t, a] of [[R(r, 380, 450), 0.04, 0.6], [R(r, 900, 1050), 0.025, 0.4], [R(r, 1800, 2100), 0.012, 0.2]]) modal(o, 0, f, t, a, sr, r() * TAU); thump(o, 0, sr, 170, 85, 0.006, 0.03, 0.8); burst(o, 0, sr, r, { dur: 0.05, tau: 0.01, amp: 0.7, f: 2200, type: 'lp' }); satAll(o, 1.4); return norm(dcBlock(o, sr), 0.9); });
def('knife', HI, 2, (r, sr) => { const o = buf(0.3, sr); burst(o, 0, sr, r, { dur: 0.12, att: 0.04, tau: 0.03, amp: 0.5, f: 3200, f1: 1700, q: 1.3 }); burst(o, Math.round(0.07 * sr), sr, r, { dur: 0.03, tau: 0.005, amp: 0.6, f: 5000, type: 'hp' }); burst(o, Math.round(0.075 * sr), sr, r, { dur: 0.12, att: 0.005, tau: 0.03, amp: 0.5, f: 700, q: 2 }); thump(o, Math.round(0.07 * sr), sr, 140, 80, 0.005, 0.02, 0.5); return norm(dcBlock(o, sr), 0.85); });
def('whoosh', HI, 3, (r, sr) => { const o = buf(0.3, sr), n = o.length, bq = new BQ('bp', 500, 1.2, sr), f0 = R(r, 350, 500), f1 = R(r, 1300, 1900); for (let i = 0; i < n; i++) { const u = i / n; if ((i & 15) === 0) bq.set('bp', f0 * Math.pow(f1 / f0, u), 1.3, sr); o[i] = bq.p(r() * 2 - 1) * gauss(u - 0.42, 0.17); } return norm(o, 0.7); });
def('bodyfall', MID, 3, (r, sr) => { const o = buf(0.8, sr); const hit = (i, a) => { thump(o, i, sr, 85, 48, 0.01, 0.07, a); burst(o, i, sr, r, { dur: 0.15, att: 0.002, tau: 0.04, amp: a * 0.7, f: 450, type: 'lp', color: 'b' }); burst(o, i, sr, r, { dur: 0.1, att: 0.01, tau: 0.03, amp: a * 0.25, f: 1800, q: 0.7, color: 'p' }); }; hit(0, 1); hit(Math.round(R(r, 0.1, 0.16) * sr), 0.45); hit(Math.round(R(r, 0.25, 0.35) * sr), 0.22); if (r() < 0.5) tink(o, Math.round(0.05 * sr), sr, r, R(r, 1300, 1800), 0.03, 0.12); return norm(dcBlock(o, sr), 0.85); });
def('cloth', MID, 4, (r, sr) => { const o = buf(0.3, sr); burst(o, 0, sr, r, { dur: 0.28, att: R(r, 0.02, 0.06), tau: R(r, 0.04, 0.08), amp: 0.5, f: R(r, 1400, 2200), q: 0.6, color: 'p' }); grit(o, Math.round(0.02 * sr), sr, r, 14, 0.15, 0.06, 3500); return norm(o, 0.6); });
def('land', MID, 2, (r, sr) => { const o = buf(0.4, sr); thump(o, 0, sr, 110, 60, 0.008, 0.05, 1); burst(o, 0, sr, r, { dur: 0.12, tau: 0.03, amp: 0.7, f: 900, type: 'lp', color: 'p' }); burst(o, 0, sr, r, { dur: 0.02, tau: 0.004, amp: 0.4, f: 3000, q: 1 }); burst(o, Math.round(0.03 * sr), sr, r, { dur: 0.2, att: 0.02, tau: 0.05, amp: 0.25, f: 1800, q: 0.6, color: 'p' }); return norm(dcBlock(o, sr), 0.8); });
def('grunt', MID, 4, (r, sr, k) => { const o = buf(0.35, sr), n = o.length, f0 = k < 2 ? R(r, 105, 135) : R(r, 190, 240); const fs = [[R(r, 550, 700), 6], [R(r, 1000, 1250), 7], [2400, 8]].map(([f, q]) => new BQ('bp', f, q, sr)); let ph = 0; for (let i = 0; i < n; i++) { const u = i / n, f = f0 * (1.15 - 0.3 * u); ph += f / sr; const g = (ph % 1) * 2 - 1, src = g + (r() * 2 - 1) * 0.25, env = Math.min(1, u * 25) * Math.exp(-u * 4); o[i] = (fs[0].p(src) + fs[1].p(src) * 0.7 + fs[2].p(src) * 0.3) * env; } return norm(o, 0.75); });
// --- vehicles
def('door_close', MID, 2, (r, sr) => { const o = buf(0.5, sr); thump(o, 0, sr, 95, 55, 0.008, 0.06, 1); burst(o, 0, sr, r, { dur: 0.1, tau: 0.025, amp: 0.8, f: 1200, type: 'lp' }); tink(o, Math.round(0.004 * sr), sr, r, R(r, 1900, 2300), 0.012, 0.35, [1, 1.7, 3.1]); scatter(o, sr, r, 6, 0.02, 0.12, (a, i) => tink(a, i, sr, r, R(r, 1500, 3500), 0.008, 0.06)); return norm(dcBlock(o, sr), 0.85); });
def('door_open', MID, 2, (r, sr) => { const o = buf(0.4, sr); tink(o, 0, sr, r, R(r, 2300, 2700), 0.01, 0.5, [1, 1.6, 2.9]); thump(o, Math.round(0.015 * sr), sr, 160, 100, 0.005, 0.02, 0.35); burst(o, Math.round(0.03 * sr), sr, r, { dur: 0.2, att: 0.04, tau: 0.05, amp: 0.15, f: 900, q: 0.8, color: 'p' }); return norm(dcBlock(o, sr), 0.6); });
def('door_bldg', MID, 2, (r, sr) => { const o = buf(0.9, sr); let ph = 0; const f0 = R(r, 330, 420); for (let i = 0; i < Math.round(0.35 * sr); i++) { const u = i / (0.35 * sr); ph += TAU * f0 * (1 + 0.12 * u + 0.03 * Math.sin(TAU * 9 * u)) / sr; o[i] += (Math.sin(ph) + 0.3 * Math.sin(ph * 2.02)) * 0.08 * Math.sin(Math.PI * u) * (0.6 + 0.4 * Math.sin(TAU * 31 * u)); } const j = Math.round(0.42 * sr); thump(o, j, sr, 90, 60, 0.01, 0.06, 0.9); burst(o, j, sr, r, { dur: 0.12, tau: 0.03, amp: 0.6, f: 900, type: 'lp' }); tink(o, j + Math.round(0.01 * sr), sr, r, 2100, 0.012, 0.3); return norm(dcBlock(o, sr), 0.75); });
def('shopbell', HI, 1, (r, sr) => { const o = buf(1.4, sr); for (const t of [0, 0.09]) for (const [f, a] of [[2093, 0.5], [2637, 0.35], [3322, 0.2]]) modal(o, Math.round(t * sr), f * R(r, 0.99, 1.01), 0.35, a, sr, r() * TAU); return norm(o, 0.5); });
def('crash_body', MID, 3, (r, sr) => { const o = buf(0.7, sr); thump(o, 0, sr, 100, 45, 0.012, 0.1, 1.3); burst(o, 0, sr, r, { dur: 0.25, att: 0.0005, tau: 0.05, amp: 1, f: 3200, f1: 400, type: 'lp' }); burst(o, Math.round(0.005 * sr), sr, r, { dur: 0.35, att: 0.005, tau: 0.08, amp: 0.5, f: 1200, q: 0.9 }); satAll(o, 2); return norm(dcBlock(o, sr), 0.95); });
def('crunch', MID, 3, (r, sr) => { const o = buf(0.7, sr); scatter(o, sr, r, 70, 0, 0.5, (a, i, u) => { modal(a, i, R(r, 280, 3400), R(r, 0.005, 0.04), R(r, 0.1, 0.4) * (1 - u * 0.7), sr, r() * TAU); if (r() < 0.4) burst(a, i, sr, r, { dur: 0.01, tau: 0.002, amp: 0.3, f: 3000, type: 'hp' }); }, (u) => Math.exp(-u * 3)); burst(o, 0, sr, r, { dur: 0.5, att: 0.003, tau: 0.12, amp: 0.4, f: 1500, q: 0.7 }); satAll(o, 1.5); return norm(dcBlock(o, sr), 0.85); });
def('glass_shatter', HI, 2, (r, sr) => { const o = buf(1.3, sr); burst(o, 0, sr, r, { dur: 0.08, tau: 0.02, amp: 1, f: 2500, type: 'hp' }); scatter(o, sr, r, 130, 0, 0.9, (a, i, u) => tink(a, i, sr, r, R(r, 2500, 9500), R(r, 0.01, 0.08), R(r, 0.04, 0.22) * (1 - u * 0.6), [1, 1.7, 2.9]), (u) => Math.exp(-u * 3)); scatter(o, sr, r, 40, 0.3, 1.2, (a, i) => tink(a, i, sr, r, R(r, 3000, 8000), R(r, 0.01, 0.05), R(r, 0.03, 0.12), [1, 2.3])); return norm(dcBlock(o, sr), 0.8); });
def('thump', MID, 3, (r, sr) => { const o = buf(0.45, sr); thump(o, 0, sr, 80, 46, 0.01, 0.07, 1); for (const [f, t, a] of [[R(r, 280, 330), 0.03, 0.3], [R(r, 620, 700), 0.02, 0.18]]) modal(o, 0, f, t, a, sr); modal(o, Math.round(0.02 * sr), R(r, 850, 1000), 0.08, 0.05, sr, 0, -0.2); burst(o, 0, sr, r, { dur: 0.12, tau: 0.03, amp: 0.5, f: 500, type: 'lp', color: 'b' }); return norm(dcBlock(o, sr), 0.85); });
def('pop', MID, 6, (r, sr) => { const o = buf(0.14, sr); burst(o, 0, sr, r, { dur: 0.04, att: 0.0002, tau: 0.006, amp: 1, f: R(r, 2200, 3600), type: 'lp' }); thump(o, 0, sr, R(r, 200, 260), 90, 0.003, 0.012, 0.8); satAll(o, 2.5); return norm(dcBlock(o, sr, 40), 0.9); });
def('bang', MID, 2, (r, sr) => { const o = buf(0.5, sr); burst(o, 0, sr, r, { dur: 0.12, att: 0.0002, tau: 0.022, amp: 1.4, f: 2000, type: 'lp' }); thump(o, 0, sr, 130, 60, 0.004, 0.04, 1.1); satAll(o, 2.4); echoes(o, sr, [[0.11, 0.25, 1500], [0.24, 0.12, 1000]]); return norm(dcBlock(o, sr, 30), 0.95); });
def('bov', MID, 2, (r, sr, k) => { const o = buf(0.55, sr), n = o.length, bq = new BQ('bp', 4200, 1.2, sr); for (let i = 0; i < n; i++) { const u = i / n; if ((i & 15) === 0) bq.set('bp', 4200 - 1800 * u, 1.1, sr); const flut = k ? 0.55 + 0.45 * Math.sin(TAU * 26 * i / sr) : 1; o[i] = bq.p(r() * 2 - 1) * Math.min(1, u * 60) * Math.exp(-u * 5) * flut; } return norm(o, 0.6); });
def('airbrake', MID, 1, (r, sr) => { const o = buf(1.1, sr); burst(o, 0, sr, r, { dur: 1.05, att: 0.004, tau: 0.35, amp: 1, f: 3200, q: 0.5, f1: 2400 }); thump(o, 0, sr, 120, 70, 0.005, 0.03, 0.3); return norm(o, 0.6); });
def('joint', MID, 2, (r, sr) => { const o = buf(0.4, sr); for (const t of [0, R(r, 0.075, 0.1)]) { const i = Math.round(t * sr); thump(o, i, sr, 90, 55, 0.006, 0.04, 0.8); tink(o, i, sr, r, R(r, 480, 560), 0.04, 0.25, [1, 2.4]); } return norm(dcBlock(o, sr), 0.8); });
def('starter', MID, 2, (r, sr) => { const o = buf(0.95, sr), n = Math.round(0.65 * sr); let ph = 0; const bp = new BQ('bp', 900, 1.5, sr); for (let i = 0; i < n; i++) { const u = i / n; ph += TAU * (160 + 30 * u) / sr; const comp = 0.55 + 0.45 * Math.sin(TAU * R(r, 8.5, 8.6) * i / sr); o[i] = (Math.sin(ph) * 0.4 + Math.sin(ph * 3) * 0.2 + bp.p(r() * 2 - 1) * 0.5) * comp * Math.min(1, u * 20); } burst(o, n - Math.round(0.03 * sr), sr, r, { dur: 0.3, att: 0.01, tau: 0.08, amp: 0.8, f: 900, type: 'lp' }); thump(o, n, sr, 120, 60, 0.01, 0.06, 0.5); return norm(dcBlock(o, sr), 0.7); });
// --- loops
const loopRec = (name, sr, sec, fold, make) => def(name, sr, 1, (r, s) => { const o = make(r, s, buf(sec + fold, s)); return foldLoop(o, Math.round(fold * s)); }, true);
loopRec('tyre_squeal', MID, 2.2, 0.2, (r, sr, o) => { let f = 1100, ph = [0, 0, 0], ch = 0; const lpc = new OP(35, sr), bq = new BQ('bp', 2100, 2, sr); for (let i = 0; i < o.length; i++) { if ((i & 255) === 0) f = clamp(f + (r() - 0.5) * 60, 850, 1400); ch = lpc.lp(r() * 2 - 1); const am = 0.6 + 2.2 * Math.abs(ch); ph[0] += TAU * f / sr; ph[1] += TAU * f * 2.02 / sr; ph[2] += TAU * f * 3.1 / sr; o[i] = (Math.sin(ph[0]) + 0.45 * Math.sin(ph[1]) + 0.18 * Math.sin(ph[2])) * am * 0.5 + bq.p(r() * 2 - 1) * 0.35 * am; } return normRms(o, 0.25); });
loopRec('tyre_skid', MID, 2.2, 0.2, (r, sr, o) => { let f = 620, ph = 0; const lpc = new OP(22, sr), bq = new BQ('bp', 750, 1.4, sr), bq2 = new BQ('bp', 1700, 1.5, sr); for (let i = 0; i < o.length; i++) { if ((i & 255) === 0) f = clamp(f + (r() - 0.5) * 50, 480, 760); const am = 0.4 + 2.6 * Math.abs(lpc.lp(r() * 2 - 1)); ph += TAU * f / sr; const n = r() * 2 - 1; o[i] = (Math.sin(ph) * 0.35 + bq.p(n) * 0.8 + bq2.p(n) * 0.4) * am; } return normRms(o, 0.25); });
loopRec('roll_road', LO, 3, 0.3, (r, sr, o) => { const p = pinkGen(r), b = brownGen(r), lp = new BQ('lp', 900, 0.7, sr), cav = new BQ('bp', 230, 4, sr), lb = new BQ('lp', 120, 0.7, sr); for (let i = 0; i < o.length; i++) { const x = p(); o[i] = lp.p(x) * 0.6 + cav.p(x) * 1.2 + lb.p(b()) * 0.5; } return normRms(o, 0.2); });
loopRec('roll_gravel', MID, 2.6, 0.25, (r, sr, o) => { scatter(o, sr, r, 1400, 0, o.length / sr, (a, i) => { const g = R(r, 0.05, 0.4); for (let m = 0; m < 10; m++) if (i + m < a.length) a[i + m] += (r() * 2 - 1) * g * (1 - m / 10); }); new BQ('bp', 2600, 0.6, sr).run(o); const b = brownGen(r), lb = new BQ('lp', 200, 0.7, sr); for (let i = 0; i < o.length; i++) o[i] += lb.p(b()) * 0.25; return normRms(o, 0.2); });
loopRec('roll_grass', LO, 2.6, 0.25, (r, sr, o) => { const p = pinkGen(r), lp = new BQ('lp', 1300, 0.6, sr), am = new OP(4, sr); for (let i = 0; i < o.length; i++) o[i] = lp.p(p()) * (0.5 + 1.5 * Math.abs(am.lp(r() * 2 - 1)) * 3); grit(o, 0, sr, r, 300, o.length / sr - 0.05, 0.05, 2500); return normRms(o, 0.2); });
loopRec('wet_hiss', MID, 2.2, 0.2, (r, sr, o) => { const hp = new BQ('hp', 2400, 0.7, sr), bp = new BQ('bp', 5200, 0.8, sr), am = new OP(9, sr); for (let i = 0; i < o.length; i++) { const n = r() * 2 - 1; o[i] = (hp.p(n) * 0.6 + bp.p(n) * 0.6) * (0.6 + 2.5 * Math.abs(am.lp(r() * 2 - 1))); } return normRms(o, 0.2); });
loopRec('wind_drive', LO, 3.2, 0.3, (r, sr, o) => { const bq = new BQ('bp', 600, 0.8, sr), b = brownGen(r), lb = new BQ('lp', 90, 0.7, sr), w = new OP(0.7, sr), bf = new OP(6, sr); let c = 600; for (let i = 0; i < o.length; i++) { if ((i & 63) === 0) { c = clamp(c + (r() - 0.5) * 40, 380, 900); bq.set('bp', c, 0.8, sr); } o[i] = bq.p(r() * 2 - 1) * (0.6 + 1.6 * Math.abs(w.lp(r() * 2 - 1)) * 8) + lb.p(b()) * (0.5 + 4 * Math.abs(bf.lp(r() * 2 - 1))); } return normRms(o, 0.2); });
loopRec('scrape', MID, 2.2, 0.2, (r, sr, o) => { const bs = [[1300, 0.6], [2400, 0.5], [3650, 0.35], [5100, 0.25]].map(([f, g]) => [new BQ('bp', f, 14, sr), g]), slip = new OP(60, sr); for (let i = 0; i < o.length; i++) { const n = r() * 2 - 1, am = Math.max(0, slip.lp(r() * 2 - 1)) * 10; let y = 0; for (const [b, g] of bs) y += b.p(n) * g; o[i] = y * am * 4 + n * 0.05 * am; } grit(o, 0, sr, r, 160, o.length / sr - 0.05, 0.4, 3000); return normRms(o, 0.25); });
loopRec('rotor', LO, 1, 0.06, (r, sr, o) => { const P = Math.round(sr), bpf = 21; for (let k = 0; k * P / bpf < o.length; k++) { const i = Math.round(k * P / bpf); burst(o, i, sr, r, { dur: 0.04, att: 0.002, tau: 0.009, amp: 1, f: 900, type: 'lp' }); thump(o, i, sr, 90, 60, 0.004, 0.015, 0.6, 0.04); } const p = pinkGen(r), lp = new BQ('lp', 700, 0.7, sr); for (let i = 0; i < o.length; i++) { const t = i / sr; o[i] += lp.p(p()) * 0.5 + Math.sin(TAU * 111 * t) * 0.06 + Math.sin(TAU * 1103 * t) * 0.015 + Math.sin(TAU * 5200 * t) * 0.006; } return normRms(o, 0.25); });
const HORNS = { compact: [[440, 1], [554, 0.8]], sedan: [[370, 1], [466, 0.85]], lux: [[311, 1], [392, 0.8], [466, 0.6]], truck: [[131, 1], [165, 0.8], [196, 0.6]], bus: [[220, 1], [277, 0.8]], bike: [[523, 1]], police: [[196, 1], [247, 0.9]] };
for (const h in HORNS) def('horn_' + h, HI, 1, (r, sr) => { const o = buf(1, sr), n = o.length, big = h === 'truck' || h === 'police'; for (const [f, a] of HORNS[h]) addTone(o, sr, f, (k) => a * (Math.sin(Math.PI * k * 0.35) / k) * (big ? 1 : 1 / Math.sqrt(k)), 0, n, r()); const bp = new BQ('pk', big ? 900 : 2300, 1.4, sr, 8), lp = new BQ('lp', big ? 3500 : 5500, 0.7, sr); for (let pass = 0; pass < 2; pass++) for (let i = 0; i < n; i++) { const y = lp.p(bp.p(o[i])); if (pass) o[i] = sat(y * 0.8); } if (big) { const bq = new BQ('bp', 1200, 0.8, sr); for (let i = 0; i < n; i++) o[i] += bq.p(r() * 2 - 1) * 0.04; } return normRms(o, 0.25); }, true);
// --- ambience beds (seamless loops)
loopRec('amb_traffic', LO, 14, 1.0, (r, sr, o) => {
  const b = brownGen(r), p = pinkGen(r), lp = new BQ('lp', 520, 0.6, sr), w = new OP(0.3, sr);
  for (let i = 0; i < o.length; i++) o[i] = lp.p(b() * 0.7 + p() * 0.3) * (0.7 + 3 * Math.abs(w.lp(r() * 2 - 1)));
  const T = o.length / sr;
  for (let k = 0; k < 9; k++) { // distant cars passing by
    const c = R(r, 1, T - 1), wd = R(r, 0.9, 2.2), f0 = R(r, 700, 1100), amp = R(r, 0.3, 0.9), e0 = R(r, 55, 110);
    const i0 = Math.max(0, Math.round((c - wd * 2.5) * sr)), i1 = Math.min(o.length, Math.round((c + wd * 2.5) * sr)); const bq = new BQ('bp', f0, 1.2, sr); let ph = 0;
    for (let i = i0; i < i1; i++) { const u = (i / sr - c) / wd; if ((i & 31) === 0) bq.set('bp', f0 * (1 - 0.12 * Math.tanh(u)), 1.2, sr); ph += TAU * e0 * (1 - 0.06 * Math.tanh(u)) / sr; o[i] += (bq.p(r() * 2 - 1) * 0.8 + ((ph / TAU) % 1 - 0.5) * 0.25) * amp * gauss(u, 0.7); }
  }
  lowpass(o, sr, 1400, 0.7); return normRms(o, 0.2);
});
loopRec('amb_crowd', VLO, 11, 1.0, (r, sr, o) => {
  const voices = 11;
  for (let v = 0; v < voices; v++) {
    const male = r() < 0.55, f0 = male ? R(r, 95, 140) : R(r, 175, 240), g = R(r, 0.3, 1), f1 = new BQ('bp', 500, 5, sr), f2 = new BQ('bp', 1500, 6, sr); let t = R(r, 0, 1), ph = 0;
    while (t < o.length / sr) {
      if (r() < 0.12) { t += R(r, 0.5, 1.6); continue; }
      const dur = R(r, 0.08, 0.24), i0 = Math.round(t * sr), n = Math.round(dur * sr); f1.set('bp', R(r, 300, 800), 5, sr); f2.set('bp', R(r, 900, 2300), 6, sr); const bend = R(r, -0.15, 0.12);
      for (let i = 0; i < n && i0 + i < o.length; i++) { const u = i / n; ph += f0 * (1 + bend * u) / sr; const s = (ph % 1) * 2 - 1, env = Math.min(1, u * 8) * Math.min(1, (1 - u) * 5), x = s + (r() * 2 - 1) * (u < 0.15 ? 0.8 : 0.15); o[i0 + i] += (f1.p(x) + f2.p(x) * 0.6) * env * g; }
      t += dur + R(r, 0.02, 0.12);
    }
  }
  const D = Math.round(0.071 * sr), D2 = Math.round(0.113 * sr), s = o.slice(); for (let i = 0; i < o.length; i++) { o[i] += (i >= D ? s[i - D] * 0.35 : 0) + (i >= D2 ? s[i - D2] * 0.25 : 0); }
  lowpass(o, sr, 3200, 0.7); highpass(o, sr, 140); return normRms(o, 0.2);
});
loopRec('amb_birds', LO, 14, 0.5, (r, sr, o) => {
  const T = o.length / sr, chirp = (i0, f0, f1, dur, amp, fm = 0) => { const n = Math.round(dur * sr); let ph = 0; for (let i = 0; i < n && i0 + i < o.length; i++) { const u = i / n, f = f0 + (f1 - f0) * u + fm * Math.sin(TAU * 32 * i / sr) * f0 * 0.06; ph += TAU * f / sr; o[i0 + i] += (Math.sin(ph) + 0.15 * Math.sin(2 * ph)) * Math.sin(Math.PI * u) * amp; } };
  for (let k = 0; k < 16; k++) { const t = R(r, 0, T - 1), a = R(r, 0.15, 0.6), sp = r(); if (sp < 0.45) { const n = 3 + Math.floor(r() * 4), f = R(r, 3600, 5200); for (let j = 0; j < n; j++) chirp(Math.round((t + j * R(r, 0.08, 0.12)) * sr), f * R(r, 0.95, 1.05), f * R(r, 0.7, 0.8), R(r, 0.04, 0.07), a); } else if (sp < 0.7) chirp(Math.round(t * sr), R(r, 2600, 3400), R(r, 3400, 4200), R(r, 0.4, 0.7), a * 0.6, 1); else { let tt = t; for (let j = 0; j < 4; j++) { const f = R(r, 2000, 3500); chirp(Math.round(tt * sr), f, f * R(r, 0.85, 1.2), R(r, 0.1, 0.2), a * 0.8); tt += R(r, 0.15, 0.28); } } }
  highpass(o, sr, 1500); return normRms(o, 0.12);
});
loopRec('amb_crickets', LO, 8, 0.4, (r, sr, o) => {
  const T = o.length / sr;
  for (let c = 0; c < 4; c++) { const f = R(r, 4100, 5200), rate = R(r, 0.45, 0.9), a = R(r, 0.3, 1); for (let t = R(r, 0, 0.5); t < T; t += rate * R(r, 0.92, 1.08)) for (let p = 0; p < 4; p++) { const i0 = Math.round((t + p * 0.022) * sr), n = Math.round(0.013 * sr); for (let i = 0; i < n && i0 + i < o.length; i++) o[i0 + i] += Math.sin(TAU * f * i / sr) * Math.sin(Math.PI * i / n) * a; } }
  const bq = new BQ('bp', 4600, 6, sr); for (let i = 0; i < o.length; i++) o[i] += bq.p(r() * 2 - 1) * 0.15 * (0.5 + 0.5 * Math.sin(TAU * 29 * i / sr)); return normRms(o, 0.1);
});
loopRec('amb_waves', LO, 18, 1.5, (r, sr, o) => {
  const b = brownGen(r), p = pinkGen(r), lb = new BQ('lp', 380, 0.6, sr), lp = new BQ('lp', 1100, 0.6, sr), sw = new OP(0.15, sr); const T = o.length / sr;
  for (let i = 0; i < o.length; i++) o[i] = (lb.p(b()) * 0.6 + lp.p(p()) * 0.25) * (0.6 + 2 * Math.abs(sw.lp(r() * 2 - 1)) * 4);
  for (let t = R(r, 0.5, 2); t < T + 4; t += R(r, 6, 9)) {
    const c = t % T, build = Math.round(2.2 * sr), ic = Math.round(c * sr), bq = new BQ('lp', 300, 0.7, sr);
    for (let j = -build; j < 0; j++) { const i = (ic + j + o.length) % o.length, u = 1 + j / build; if ((j & 31) === 0) bq.set('lp', 300 + 800 * u, 0.7, sr); o[i] += bq.p(r() * 2 - 1) * u * u * 0.7; }
    const tmp = buf(4.5, sr); burst(tmp, 0, sr, r, { dur: 1.5, att: 0.05, tau: 0.35, amp: 1.1, f: 2400, type: 'lp', q: 0.5 }); burst(tmp, 0, sr, r, { dur: 1.2, att: 0.03, tau: 0.3, amp: 0.6, f: 300, type: 'lp', color: 'b' }); burst(tmp, Math.round(0.2 * sr), sr, r, { dur: 4.2, att: 0.3, tau: 1.3, amp: 0.45, f: 4200, q: 0.5 }); scatter(tmp, sr, r, 600, 0.3, 4, (a, i, u) => { const g = R(r, 0.02, 0.12) * (1 - u); for (let m = 0; m < 4; m++) if (i + m < a.length) a[i + m] += (r() * 2 - 1) * g; });
    for (let j = 0; j < tmp.length; j++) o[(ic + j) % o.length] += tmp[j];
  }
  return normRms(o, 0.2);
});
loopRec('amb_harbor', LO, 12, 1.0, (r, sr, o) => {
  const b = brownGen(r), lb = new BQ('lp', 220, 0.6, sr), sw = new OP(0.25, sr), T = o.length / sr;
  for (let i = 0; i < o.length; i++) o[i] = lb.p(b()) * (0.4 + 3 * Math.abs(sw.lp(r() * 2 - 1)));
  scatter(o, sr, r, 34, 0, T - 0.3, (a, i) => burst(a, i, sr, r, { dur: 0.25, att: R(r, 0.005, 0.02), tau: R(r, 0.04, 0.1), amp: R(r, 0.3, 0.7), f: R(r, 350, 900), q: 1.2 }));
  for (let k = 0; k < 2; k++) { const i0 = Math.round(R(r, 0.5, T - 2) * sr), n = Math.round(R(r, 0.6, 1.1) * sr), f = R(r, 110, 220), bq = new BQ('bp', 650, 3, sr); let ph = 0; for (let i = 0; i < n; i++) { const u = i / n; ph += (f * (1 + 0.1 * Math.sin(TAU * 3 * u)) + (r() - 0.5) * 30) / sr; o[i0 + i] += bq.p((ph % 1) * 2 - 1) * Math.sin(Math.PI * u) * 0.25; } }
  tink(o, Math.round(R(r, 1, T - 3) * sr), sr, r, 820, 1.2, 0.08, [1, 2.02, 3.1, 4.2]);
  return normRms(o, 0.18);
});
loopRec('amb_industrial', LO, 10, 0.8, (r, sr, o) => {
  const p = pinkGen(r), f1 = new BQ('bp', 350, 0.7, sr), f2 = new BQ('bp', 1100, 1, sr);
  for (let i = 0; i < o.length; i++) { const t = i / sr; o[i] = Math.sin(TAU * 60 * t) * 0.12 + Math.sin(TAU * 120.3 * t) * 0.09 + Math.sin(TAU * 180 * t) * 0.04 + Math.sin(TAU * 240.6 * t) * 0.02 + f1.p(p()) * 0.5 + f2.p(p()) * 0.15; }
  for (let t = 0.3; t < o.length / sr - 0.5; t += 0.8) thump(o, Math.round(t * sr), sr, 110, 70, 0.005, 0.05, 0.25);
  for (let t = 1.2; t < o.length / sr - 1; t += 2.4) tink(o, Math.round(t * sr), sr, r, R(r, 280, 340), 0.2, 0.12, [1, 2.4, 4.1]);
  lowpass(o, sr, 2500); return normRms(o, 0.18);
});
loopRec('amb_wind', LO, 14, 1.0, (r, sr, o) => {
  const bq = new BQ('bp', 500, 0.9, sr), wh = new BQ('bp', 1700, 25, sr), g = new OP(0.35, sr), b = brownGen(r), lb = new BQ('lp', 110, 0.7, sr); let c = 500, cw = 1700;
  for (let i = 0; i < o.length; i++) { if ((i & 63) === 0) { c = clamp(c + (r() - 0.5) * 30, 280, 950); cw = clamp(cw + (r() - 0.5) * 25, 1300, 2300); bq.set('bp', c, 0.9, sr); wh.set('bp', cw, 25, sr); } const gust = 0.3 + 3.5 * Math.abs(g.lp(r() * 2 - 1)) * 4, n = r() * 2 - 1; o[i] = (bq.p(n) + wh.p(n) * 0.5) * gust + lb.p(b()) * 0.4 * gust; }
  return normRms(o, 0.18);
});
loopRec('amb_rain', MID, 6, 0.5, (r, sr, o) => {
  const p = pinkGen(r), hp = new BQ('hp', 1500, 0.7, sr); for (let i = 0; i < o.length; i++) o[i] = hp.p(p()) * 0.35;
  scatter(o, sr, r, 2600, 0, o.length / sr - 0.02, (a, i) => { a[i] += (r() * 2 - 1) * 0.5; modal(a, i, R(r, 2000, 7000), R(r, 0.002, 0.006), R(r, 0.03, 0.15), sr); });
  scatter(o, sr, r, 120, 0, o.length / sr - 0.05, (a, i) => burst(a, i, sr, r, { dur: 0.03, tau: 0.008, amp: R(r, 0.1, 0.3), f: R(r, 800, 1600), q: 1.5 }));
  return normRms(o, 0.2);
});
loopRec('amb_rainroof', MID, 6, 0.5, (r, sr, o) => {
  const b = brownGen(r), lb = new BQ('lp', 200, 0.7, sr); for (let i = 0; i < o.length; i++) o[i] = lb.p(b()) * 0.3;
  scatter(o, sr, r, 2200, 0, o.length / sr - 0.04, (a, i) => { burst(a, i, sr, r, { dur: 0.03, tau: R(r, 0.004, 0.012), amp: R(r, 0.1, 0.45), f: R(r, 900, 2600), q: 1.4 }); modal(a, i, R(r, 160, 260), 0.012, R(r, 0.03, 0.1), sr); });
  return normRms(o, 0.2);
});
loopRec('amb_room', LO, 6, 0.5, (r, sr, o) => { const p = pinkGen(r), lp = new BQ('lp', 480, 0.7, sr), bp = new BQ('bp', 1200, 2, sr); for (let i = 0; i < o.length; i++) { const t = i / sr; o[i] = lp.p(p()) * 0.6 + bp.p(p()) * 0.05 + Math.sin(TAU * 60 * t) * 0.05 + Math.sin(TAU * 120 * t) * 0.07 + Math.sin(TAU * 180 * t) * 0.02; } return normRms(o, 0.12); });
loopRec('amb_hvac', LO, 6, 0.5, (r, sr, o) => { const p = pinkGen(r), lp = new BQ('lp', 750, 0.7, sr), am = new OP(0.5, sr); for (let i = 0; i < o.length; i++) { const t = i / sr; o[i] = lp.p(p()) * (0.8 + 0.4 * am.lp(r() * 2 - 1)) + Math.sin(TAU * 115 * t) * 0.04 + Math.sin(TAU * 230 * t) * 0.02; } return normRms(o, 0.12); });
loopRec('amb_sizzle', MID, 5, 0.4, (r, sr, o) => { const hp = new BQ('hp', 4200, 0.7, sr), sw = new OP(0.4, sr); for (let i = 0; i < o.length; i++) o[i] = hp.p(r() * 2 - 1) * 0.15 * (0.7 + 2 * Math.abs(sw.lp(r() * 2 - 1))); scatter(o, sr, r, 1900, 0, o.length / sr - 0.01, (a, i) => { const g = R(r, 0.05, 0.4); for (let m = 0; m < 5; m++) if (i + m < a.length) a[i + m] += (r() * 2 - 1) * g; }); highpass(o, sr, 1800); return normRms(o, 0.12); });
loopRec('amb_trickle', LO, 6, 0.5, (r, sr, o) => { const bq = new BQ('bp', 900, 1.5, sr); let c = 900; for (let i = 0; i < o.length; i++) { if ((i & 63) === 0) { c = clamp(c + (r() - 0.5) * 80, 500, 1500); bq.set('bp', c, 1.5, sr); } o[i] = bq.p(r() * 2 - 1) * 0.4; } scatter(o, sr, r, 160, 0, o.length / sr - 0.05, (a, i) => modal(a, i, R(r, 500, 1300), R(r, 0.01, 0.03), 0.12, sr, 0, -0.5)); return normRms(o, 0.12); });
loopRec('amb_club', LO, 3.871, 0.0, (r, sr, o) => {
  const beat = o.length / 8, bq = new BQ('lp', 160, 1, sr);
  for (let k = 0; k < 8; k++) { const i0 = Math.round(k * beat); thump(o, i0, sr, 140, 48, 0.01, 0.11, 1, 0.5); if (k % 2) burst(o, i0, sr, r, { dur: 0.15, tau: 0.04, amp: 0.25, f: 900, type: 'lp' }); const j0 = Math.round(i0 + beat / 2), n = Math.round(beat * 0.4), f = [55, 55, 65.4, 49][k >> 1]; for (let i = 0; i < n; i++) o[j0 + i] += bq.p(((i * f / sr) % 1) * 2 - 1) * 0.6 * (1 - i / n); }
  lowpass(o, sr, 320, 0.7, 2); return normRms(o, 0.22);
});
// --- ambient events
def('ev_dog', MID, 3, (r, sr) => { const o = buf(1.4, sr), fs = [[700, 4], [1600, 5], [2800, 5]].map(([f, q]) => new BQ('bp', f * R(r, 0.9, 1.1), q, sr)); let t = 0; const nb = 2 + Math.floor(r() * 2); for (let b = 0; b < nb; b++) { const n = Math.round(R(r, 0.11, 0.18) * sr), i0 = Math.round(t * sr), f0 = R(r, 380, 560); let ph = 0; for (let i = 0; i < n && i0 + i < o.length; i++) { const u = i / n; ph += f0 * (0.8 + 0.5 * Math.sin(Math.PI * u)) / sr; const x = ((ph % 1) * 2 - 1) * 0.7 + (r() * 2 - 1) * 0.5, env = Math.min(1, u * 30) * Math.pow(1 - u, 1.5); o[i0 + i] += (fs[0].p(x) + fs[1].p(x) * 0.7 + fs[2].p(x) * 0.3) * env; } t += R(r, 0.28, 0.45); } return norm(o, 0.7); });
def('ev_gull', MID, 3, (r, sr) => { const o = buf(2, sr), bp = new BQ('bp', 2600, 1.8, sr); let t = 0; const nc = 3 + Math.floor(r() * 3); for (let c = 0; c < nc; c++) { const long = c === 0, n = Math.round((long ? R(r, 0.3, 0.42) : R(r, 0.1, 0.16)) * sr), i0 = Math.round(t * sr), fp = R(r, 1500, 1900) * (1 - c * 0.05); let ph = 0; for (let i = 0; i < n && i0 + i < o.length; i++) { const u = i / n, f = long ? (u < 0.2 ? lerp(900, fp, u / 0.2) : lerp(fp, fp * 0.65, (u - 0.2) / 0.8)) : fp * (1 - 0.3 * u); ph += f / sr; const s = (ph % 1) < 0.5 ? 1 : -1, x = s * (1 + 0.3 * Math.sin(TAU * 62 * i / sr)), env = Math.min(1, u * 20) * Math.min(1, (1 - u) * 8); o[i0 + i] += bp.p(x) * env; } t += n / sr + R(r, 0.06, 0.14); } return norm(o, 0.6); });
def('ev_shiphorn', LO, 1, (r, sr) => { const o = buf(7, sr), n = Math.round(3.6 * sr); for (const [f, a] of [[82, 1], [110, 0.5]]) addTone(o, sr, f, (k) => (k <= 24 ? a / Math.pow(k, 0.75) : 0), 0, n, r()); for (let i = 0; i < n; i++) { const t = i / sr; o[i] *= Math.min(1, t / 0.3) * Math.min(1, (3.6 - t) / 0.7); } new BQ('pk', 380, 1, sr, 6).run(o); lowpass(o, sr, 1500); echoes(o, sr, [[1.1, 0.35, 900], [2.3, 0.2, 700]]); fadeEdges(o, sr, 0.01, 0.5); return norm(o, 0.8); });
def('ev_crane', MID, 2, (r, sr) => { const o = buf(2.2, sr); scatter(o, sr, r, 40, 0, 0.8, (a, i) => tink(a, i, sr, r, R(r, 1500, 4000), 0.02, R(r, 0.05, 0.2))); const j = Math.round(R(r, 0.7, 0.9) * sr); for (const [f, t] of [[180, 0.6], [430, 0.4], [910, 0.25], [1700, 0.15]]) modal(o, j, f * R(r, 0.95, 1.05), t, 0.4, sr, r() * TAU); thump(o, j, sr, 90, 55, 0.01, 0.08, 0.6); return norm(dcBlock(o, sr), 0.8); });
def('ev_container', LO, 2, (r, sr) => { const o = buf(3.5, sr); thump(o, 0, sr, 75, 40, 0.02, 0.3, 1); for (const [f, t] of [[140, 1], [310, 0.7], [520, 0.5], [870, 0.3]]) modal(o, 0, f * R(r, 0.95, 1.05), t, 0.35, sr, r() * TAU); burst(o, 0, sr, r, { dur: 0.2, tau: 0.05, amp: 0.6, f: 1500, type: 'lp' }); echoes(o, sr, [[0.4, 0.3, 800], [0.9, 0.15, 600]]); return norm(dcBlock(o, sr), 0.85); });
def('ev_beep', MID, 1, (r, sr) => { const o = buf(3.6, sr); for (let k = 0; k < 4; k++) { const i0 = Math.round(k * 0.9 * sr), n = Math.round(0.45 * sr); for (let i = 0; i < n; i++) { const t = i / sr; o[i0 + i] += (Math.sin(TAU * 1050 * t) + 0.3 * Math.sin(TAU * 3150 * t)) * Math.min(1, i / 200) * Math.min(1, (n - i) / 200); } } return norm(o, 0.5); });
def('ev_jet', LO, 1, (r, sr) => { const o = buf(14, sr), n = o.length, p = pinkGen(r), b = brownGen(r), lp = new BQ('lp', 600, 0.6, sr), lb = new BQ('lp', 150, 0.7, sr); let ph = 0; for (let i = 0; i < n; i++) { const u = i / n; if ((i & 63) === 0) lp.set('lp', 600 + 2600 * gauss(u - 0.45, 0.15), 0.6, sr); const env = gauss(u - 0.45, 0.2); ph += TAU * 3300 * (1 + 0.06 * Math.tanh((0.45 - u) * 8)) / sr; o[i] = (lp.p(p()) + lb.p(b()) * 0.8 + Math.sin(ph) * 0.05 * gauss(u - 0.43, 0.08)) * env; } return norm(o, 0.85); });
def('ev_siren_far', LO, 2, (r, sr, k) => { const o = buf(9, sr), n = o.length, bq = new BQ('bp', 1200, 1, sr); let ph = 0; const per = k ? 0.3 : 4.5; for (let i = 0; i < n; i++) { const t = i / sr, u = i / n, w = k ? ((t / per) % 1) : 0.5 - 0.5 * Math.cos(TAU * t / per); ph += (650 + 800 * w) * (1 + 0.03 * Math.tanh((0.5 - u) * 6)) / sr; o[i] = bq.p((ph % 1) * 2 - 1) * gauss(u - 0.5, 0.2); } lowpass(o, sr, 2200); echoes(o, sr, [[0.35, 0.3, 1500], [0.8, 0.15, 1200]]); return norm(o, 0.7); });
def('ev_plates', HI, 3, (r, sr) => { const o = buf(0.7, sr); const nh = 2 + Math.floor(r() * 4); for (let k = 0; k < nh; k++) { const i = Math.round(R(r, 0, 0.45) * sr); if (r() < 0.6) tink(o, i, sr, r, R(r, 2200, 4200), R(r, 0.03, 0.08), R(r, 0.3, 0.7), [1, 2.32, 3.9]); else tink(o, i, sr, r, R(r, 3200, 6500), 0.02, R(r, 0.2, 0.4), [1, 1.6, 2.7]); } return norm(o, 0.6); });
def('ev_phone', MID, 1, (r, sr) => { const o = buf(2.2, sr); for (let s = 0; s < 32; s++) { const i = Math.round(s * 0.05 * sr), f = s % 2 ? 1150 : 1220; for (const [m, a] of [[1, 0.5], [2.76, 0.25], [5.4, 0.1]]) modal(o, i, f * m, 0.12, a, sr); } return norm(o, 0.55); });
def('ev_typing', HI, 2, (r, sr) => { const o = buf(1.6, sr); let t = 0; while (t < 1.4) { const i = Math.round(t * sr), a = r() < 0.12 ? 0.9 : R(r, 0.3, 0.6); burst(o, i, sr, r, { dur: 0.01, tau: 0.0015, amp: a, f: 4000, type: 'hp' }); modal(o, i, R(r, 1800, 3000), 0.004, a * 0.3, sr); thump(o, i, sr, 300, 220, 0.002, 0.008, a * 0.2, 0.03); t += R(r, 0.06, 0.18) + (r() < 0.1 ? 0.3 : 0); } return norm(o, 0.5); });
def('ev_monitor', HI, 1, (r, sr) => { const o = buf(0.2, sr); for (let i = 0; i < Math.round(0.12 * sr); i++) { const t = i / sr; o[i] = (Math.sin(TAU * 1000 * t) + 0.08 * Math.sin(TAU * 3000 * t)) * Math.min(1, i / 100) * Math.min(1, (0.12 * sr - i) / 300); } return norm(o, 0.4); });
def('ev_chime', MID, 1, (r, sr) => { const o = buf(2.4, sr); for (const [t, f] of [[0, 659.3], [0.45, 523.3]]) for (const [m, a] of [[1, 0.6], [2, 0.2], [3.01, 0.1]]) modal(o, Math.round(t * sr), f * m, 0.9, a, sr); return norm(o, 0.5); });
def('ev_clink', HI, 2, (r, sr) => { const o = buf(0.5, sr); tink(o, 0, sr, r, R(r, 2900, 3400), 0.15, 0.6, [1, 1.88, 2.6]); if (r() < 0.6) tink(o, Math.round(R(r, 0.08, 0.2) * sr), sr, r, R(r, 3100, 3600), 0.1, 0.25, [1, 1.9]); return norm(o, 0.5); });
def('ev_squelch', MID, 2, (r, sr) => { const o = buf(1.1, sr); burst(o, 0, sr, r, { dur: 0.1, tau: 0.03, amp: 0.4, f: 2500, type: 'hp' }); for (let i = 0; i < Math.round(0.06 * sr); i++) o[Math.round(0.05 * sr) + i] += Math.sin(TAU * 1250 * i / sr) * 0.3; const f1 = new BQ('bp', 800, 4, sr), f2 = new BQ('bp', 1800, 4, sr), i0 = Math.round(0.15 * sr), n = Math.round(0.7 * sr); let ph = 0; for (let i = 0; i < n; i++) { const u = i / n; if ((i & 511) === 0) { f1.set('bp', R(r, 500, 900), 4, sr); f2.set('bp', R(r, 1200, 2200), 4, sr); } ph += 130 / sr; const x = ((ph % 1) * 2 - 1) * 0.4 + (r() * 2 - 1) * 0.6, am = 0.5 + 0.5 * Math.sin(TAU * 5.5 * i / sr); o[i0 + i] += (f1.p(x) + f2.p(x)) * am * Math.min(1, (1 - u) * 6); } burst(o, i0 + n, sr, r, { dur: 0.08, tau: 0.02, amp: 0.4, f: 2500, type: 'hp' }); return norm(o, 0.5); });
// soft UI "riser" for radio tuning
def('tune', MID, 2, (r, sr) => { const o = buf(0.5, sr), n = o.length, bq = new BQ('bp', 1200, 3, sr); let ph = 0; for (let i = 0; i < n; i++) { const u = i / n; if ((i & 31) === 0) bq.set('bp', 600 + 3500 * u * u, 2, sr); ph += (700 + 1800 * Math.sin(TAU * u * 3)) / sr; o[i] = (bq.p(r() * 2 - 1) * 0.8 + Math.sin(TAU * ph) * 0.12 * (0.5 + 0.5 * Math.sin(TAU * 23 * u))) * Math.sin(Math.PI * u); } return norm(o, 0.45); });

// seed from a name
export function seedOf(s, k = 0) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h ^ (k * 0x9e3779b1)) >>> 0; }
