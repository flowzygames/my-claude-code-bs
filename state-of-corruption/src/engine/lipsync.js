// Lip sync: every speaking face is driven by the voice that is actually playing.
//
// A track is opened for a character when a line starts (voice.js: story dialogue, barks, walk-up talk). While the clip
// plays, an AnalyserNode on its source gives the live loudness (how far the mouth opens) and a cheap spectral split
// (low / mid / high band energy, centroid, zero crossings) that picks the mouth shape. The subtitle text is turned into
// a viseme timeline as well; it is warped onto the clip's own loudness envelope (voiced stretches carry the syllables,
// silences the pauses) and blended with the spectral guess, so an "oo" rounds and an "m" closes even in a noisy mix.
// With no audio at all (muted voice volume still plays and is analysed; no recording, or no audio context, is not) the
// text timeline alone, timed to the line, drives the mouth. Between lines the lips rest closed.
//
// Output, per character, refreshed every frame a track is live (read by entities/hero.js and entities/charanim.js):
//   ch.vis = { f: frame, open 0..1, AA, E, O, FV, MBP (shape weights, sum <= 1), emph (stress pulse 0..1), on (speaking) }
//   ch.talk = open (the old envelope, still used by gestures)
//   ch.glance = { x, y, z, f } where the eyes should dart (listeners at the speaker, the speaker at the listener)
// Visemes: MBP closed (m, b, p) | AA open (a) | O round (o, u, w) | E wide (e, i, and the teeth-together s / t) | FV teeth on lip (f, v)
import { G } from '../g.js';

const now = () => performance.now() / 1000;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const sm = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const SHAPES = ['AA', 'E', 'O', 'FV', 'MBP'];

// ---------------------------------------------------------------------------------------------------------------
// text -> viseme units. Spelling rules, not a dictionary: digraphs first, then single letters. Each unit carries the
// mouth shape, how open it is and a relative length; punctuation adds pauses (seconds).
const DIG = [['tch', 'SH', 0.5], ['ee', 'E', 1.25], ['ea', 'E', 1.2], ['ie', 'E', 1.1], ['ei', 'E', 1.1], ['ey', 'E', 1.1], ['ay', 'E', 1.2], ['ai', 'E', 1.2],
  ['oo', 'O', 1.25], ['ou', 'O', 1.2], ['ow', 'O', 1.2], ['ew', 'O', 1.1], ['ue', 'O', 1.1], ['oa', 'O', 1.2], ['oe', 'O', 1.1], ['oi', 'O', 1.2], ['oy', 'O', 1.2],
  ['au', 'O', 1.1], ['aw', 'O', 1.1], ['th', 'TH', 0.5], ['sh', 'SH', 0.55], ['ch', 'SH', 0.55], ['ph', 'FV', 0.6], ['wh', 'W', 0.5], ['qu', 'W', 0.6], ['ck', 'C', 0.4], ['ng', 'C', 0.45]];
const ONE = { a: ['AA', 1], e: ['E', 0.9], i: ['E', 0.85], o: ['O', 1], u: ['AA', 0.85], y: ['E', 0.8], m: ['MBP', 0.7], b: ['MBP', 0.6], p: ['MBP', 0.6], f: ['FV', 0.6], v: ['FV', 0.55],
  w: ['W', 0.5], r: ['W', 0.4], j: ['SH', 0.5], s: ['S', 0.5], z: ['S', 0.45], x: ['S', 0.55], t: ['C', 0.4], d: ['C', 0.4], n: ['C', 0.45], l: ['C', 0.45], k: ['C', 0.4], g: ['C', 0.4], c: ['C', 0.4], h: ['C', 0.3], q: ['C', 0.4] };
// unit kind -> [shape, openness]
const KIND = { AA: ['AA', 1], E: ['E', 0.62], O: ['O', 0.72], MBP: ['MBP', 0], FV: ['FV', 0.1], W: ['O', 0.32], SH: ['O', 0.3], S: ['E', 0.16], TH: ['E', 0.2], C: ['E', 0.24] };
const PAUSE = { ',': 0.15, ';': 0.2, ':': 0.2, '.': 0.3, '!': 0.3, '?': 0.3 };
export function textUnits(text) {
  const out = []; const s = String(text || '').toLowerCase().replace(/[’']/g, '');
  let i = 0, word = 0;
  while (i < s.length) {
    const ch = s[i];
    if (PAUSE[ch] !== undefined) { out.push({ k: '_', u: 0, p: PAUSE[ch] }); i++; word = 0; continue; }
    if (ch === '-' && s[i + 1] === '-') { out.push({ k: '_', u: 0, p: 0.2 }); i += 2; continue; }
    if (!/[a-z]/.test(ch)) { if (word) out.push({ k: 'gap', u: 0.12, p: 0 }); word = 0; i++; continue; }
    // silent final e ("drive", "make") and doubled consonants
    if (ch === 'e' && word >= 2 && !/[a-z]/.test(s[i + 1] || ' ') && !/[aeiouy]/.test(s[i - 1])) { i++; continue; }
    if (i > 0 && s[i - 1] === ch && !/[aeiou]/.test(ch)) { i++; continue; }
    let hit = null; for (const d of DIG) if (s.startsWith(d[0], i)) { hit = d; break; }
    if (hit) { out.push({ k: hit[1], u: hit[2], p: 0 }); i += hit[0].length; word++; continue; }
    const o = ONE[ch]; if (o) out.push({ k: o[0], u: o[1], p: 0 });
    i++; word++;
  }
  return out;
}
// a timeline over `speech` seconds of voiced time (pauses are kept separately): segments [t0, t1, shape, open]
function timeline(units, dur, withPauses) {
  let U = 0, Pz = 0; for (const x of units) { U += x.u; Pz += withPauses ? x.p : 0; }
  const speech = Math.max(0.25, dur - Pz - 0.05), k = U > 0 ? speech / U : 0;
  const seg = []; let t = 0.03;
  for (const x of units) {
    if (x.k === '_') { if (withPauses) { seg.push([t, t + x.p, 'rest', 0]); t += x.p; } continue; }
    const d = x.u * k; if (d <= 0) continue;
    const K = x.k === 'gap' ? ['E', 0.12] : KIND[x.k]; seg.push([t, t + d, K[0], K[1]]); t += d;
  }
  return { seg, end: t };
}
function segAt(T, t) { const s = T.seg; let lo = 0, hi = s.length - 1; if (hi < 0) return null; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (s[m][0] <= t) lo = m; else hi = m - 1; } return s[lo]; }

// procedural talk for people who chatter with no recording (ambient conversations in the street): syllables in words,
// words in phrases, closures between them. Deterministic in (time, seed); returns { open, shape }.
const _bab = { open: 0, shape: 'AA' };
const hash = (x) => { const s = Math.sin(x * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
export function babble(T, seed = 0) {
  const ph = Math.floor((T + seed * 13) / 2.6), pt = (T + seed * 13) - ph * 2.6, hp = hash(ph + seed * 7);
  if (pt > 1.7 + hp * 0.7) { _bab.open = 0; _bab.shape = 'MBP'; return _bab; } // a breath between phrases
  const syl = Math.floor(pt * 4.6), st = pt * 4.6 - syl, h = hash(syl * 3.1 + ph * 17.3 + seed);
  if (h < 0.16) { _bab.open = 0; _bab.shape = 'MBP'; return _bab; }
  _bab.shape = h < 0.42 ? 'AA' : h < 0.62 ? 'E' : h < 0.8 ? 'O' : h < 0.9 ? 'FV' : 'E';
  _bab.open = (_bab.shape === 'FV' ? 0.15 : 0.35 + 0.65 * hash(h * 91)) * Math.sin(Math.PI * st);
  return _bab;
}

// ---------------------------------------------------------------------------------------------------------------
class Track {
  constructor(ch, o) {
    this.ch = ch; this.acc = 0; this.wait = !!o.wait; this.dur = Math.max(0.3, o.dur || 1); this.rate = o.rate || 1; this.text = o.text || '';
    this.units = textUnits(this.text); this.T = timeline(this.units, this.dur, true);
    this.env = null; this.cumV = null; this.Tv = null; this.vTot = 0;
    if (o.env) this.setEnv(o.env);
    this.an = null; this.td = null; this.fd = null; this.bin = 0; this.actx = null; this.ctx0 = 0; this.off = 0;
    this.peak = 0.12; this.cent = o.fem ? 1500 : 1250; this.open = 0; this.w = { AA: 0, E: 0, O: 0, FV: 0, MBP: 0 }; this.emph = 0; this.lastEmph = -9; this.lvlPrev = 0;
    this.end = 0; this.listener = null; this.dartT = 0.4 + Math.random() * 0.6; this.dart = false;
  }
  // the clip's loudness envelope (30 values a second, hex digits) -> voiced time warp for the text timeline
  setEnv(env) {
    const n = env.length; if (!n) return; const a = new Float32Array(n); let mx = 0; for (let i = 0; i < n; i++) { a[i] = parseInt(env[i], 16) / 15; if (a[i] > mx) mx = a[i]; }
    const gate = Math.max(0.08, mx * 0.16), cum = new Float32Array(n + 1);
    for (let i = 0; i < n; i++) cum[i + 1] = cum[i] + (a[i] > gate ? 1 / 30 : 0);
    this.env = a; this.envMax = mx || 1; this.cumV = cum; this.vTot = cum[n];
    if (this.vTot > 0.1) this.Tv = timeline(this.units, this.vTot + 0.05, false);
  }
  // clip time: on the audio clock once the clip plays (so the mouth and the sound share one clock); until then (or with
  // no audio at all) on frame time, like the subtitle it goes with; a bark waits for its sound
  el() { return this.actx ? this.off + (this.actx.currentTime - this.ctx0) * this.rate : this.wait ? -1 : this.acc * this.rate; }
  envAt(t) { const e = this.env; if (!e) return -1; const x = t * 30, i = Math.floor(x); if (i < 0) return 0; if (i >= e.length - 1) return i < e.length ? e[i] / this.envMax : 0; const f = x - i; return (e[i] * (1 - f) + e[i + 1] * f) / this.envMax; }
  // the text segment for clip time t: on the voiced-time warp when the envelope is known, else on the plain timeline
  textAt(t) {
    if (this.Tv) { const x = t * 30, i = clamp(Math.floor(x), 0, this.cumV.length - 2), f = clamp(x - i, 0, 1), c = this.cumV[i] + (this.cumV[i + 1] - this.cumV[i]) * f; return segAt(this.Tv, c); }
    return segAt(this.T, t);
  }
}

export class LipSync {
  constructor() { this.tracks = new Map(); this.stats = { tracks: 0, live: 0, ms: 0 }; }
  // a line starts. o: { text, dur (seconds of clip), env (loudness string), rate, wait (no motion until the sound starts), fem }
  begin(ch, o = {}) {
    if (!ch) return null;
    const old = this.tracks.get(ch); const tr = new Track(ch, o);
    if (old) { tr.open = old.open; for (const k of SHAPES) tr.w[k] = old.w[k]; }
    else if (ch._blinkT !== undefined && Math.random() < 0.4) ch._blinkT = Math.min(ch._blinkT, 0.05 + Math.random() * 0.12); // a blink as the phrase starts (charanim.js face)
    this.tracks.set(ch, tr); return tr;
  }
  // the clip is decoded and playing from `off` seconds in: analyse it live, and time it on the audio clock from here on
  attach(ch, analyser, env, off = 0) {
    const tr = this.tracks.get(ch); if (!tr || !analyser) return;
    if (env && !tr.env) tr.setEnv(env);
    tr.an = analyser; tr.td = new Float32Array(analyser.fftSize); tr.fd = new Float32Array(analyser.frequencyBinCount); tr.bin = analyser.context.sampleRate / analyser.fftSize;
    tr.actx = analyser.context; tr.ctx0 = tr.actx.currentTime; tr.off = off;
  }
  // the line is over (or cut): the mouth settles to rest over a few frames
  end(ch) { const tr = this.tracks.get(ch); if (tr && !tr.end) tr.end = now(); }
  speaking(ch) { const tr = this.tracks.get(ch); return !!(tr && !tr.end); }
  // an analyser to insert between a voice source and its gain
  analyser(ctx) { try { const a = ctx.createAnalyser(); a.fftSize = 1024; a.smoothingTimeConstant = 0; return a; } catch (e) { return null; } }

  update(dt) {
    const t0 = performance.now(), tn = now(), A = G.audio, running = !!(A && A.ctx && A.ctx.state !== 'closed'); // a suspended context holds its last block: the mouth holds too
    let live = 0;
    for (const [ch, tr] of this.tracks) {
      if (!ch || ch.dead) { this.tracks.delete(ch); continue; }
      const el = tr.el(); if (!tr.actx && !tr.wait) tr.acc += dt;
      if (!tr.end && el > tr.dur + 0.08) tr.end = tn;
      const fading = tr.end > 0, fadeT = fading ? tn - tr.end : 0;
      if (fading && fadeT > 0.35) { this.tracks.delete(ch); if (ch.vis) { ch.vis.open = 0; ch.vis.on = false; for (const k of SHAPES) ch.vis[k] = 0; ch.vis.f = G.frame; } ch.talk = 0; continue; }
      // ---- targets
      let open = 0; const w = _w; w.AA = w.E = w.O = w.FV = w.MBP = 0;
      if (!fading && el >= 0) {
        const seg = tr.textAt(el), tShape = seg ? seg[2] : 'rest', tOpen = seg ? seg[3] : 0;
        let lvl = -1, spec = null, fric = 0;
        if (tr.an && running) { const f = this._features(tr, dt); if (f) { lvl = f.lvl; spec = f; fric = f.fric; live++; } }
        if (lvl < 0) { const e = tr.envAt(el); lvl = e >= 0 ? Math.pow(sm(0.12, 0.95, e), 1.2) : -1; }
        if (lvl < 0) open = tOpen; // text alone: open as the timeline says
        else open = lvl * (tShape === 'MBP' ? 0.25 : tShape === 'FV' ? 0.45 : 1);
        // shape: the text's viseme, blended with the spectral guess when the audio is live
        if (tShape !== 'rest' && w[tShape] !== undefined) w[tShape] += spec ? 0.6 : 1;
        if (spec) { const r = spec.round, wi = spec.wide, op = Math.max(0, 1 - r - wi); w.O += 0.4 * r; w.E += 0.4 * wi; w.AA += 0.4 * op; w.FV += 0.6 * fric; }
        if (open < 0.08 && el > 0.05 && el < tr.dur - 0.05) w.MBP += (0.08 - open) / 0.08 * 0.8; // lips meet in the gaps between syllables
        // stress: a fast rise to a loud syllable nods the head and lifts the brows a touch
        const rise = (lvl - tr.lvlPrev) / Math.max(dt, 1e-3); tr.lvlPrev = Math.max(0, lvl);
        if (lvl > 0.62 && rise > 5 && tn - tr.lastEmph > 0.32) { tr.emph = 1; tr.lastEmph = tn; }
      }
      let tot = 0; for (const k of SHAPES) tot += w[k]; if (tot > 1) for (const k of SHAPES) w[k] /= tot;
      // ---- smoothing: quick to open, a little slower to close; shapes cross-fade in ~50 ms
      const ka = 1 - Math.exp(-dt / 0.026), kr = 1 - Math.exp(-dt / (fading ? 0.07 : 0.045)), kw = 1 - Math.exp(-dt / 0.05);
      tr.open += (open - tr.open) * (open > tr.open ? ka : kr);
      for (const k of SHAPES) tr.w[k] += (w[k] - tr.w[k]) * kw;
      tr.emph = Math.max(0, tr.emph - dt * 3.2);
      const V = ch.vis || (ch.vis = { f: 0, open: 0, AA: 0, E: 0, O: 0, FV: 0, MBP: 0, emph: 0, on: false });
      V.f = G.frame; V.open = tr.open; for (const k of SHAPES) V[k] = tr.w[k]; V.emph = tr.emph; V.on = !fading;
      ch.talk = tr.open;
      if (!fading) this._eyes(ch, tr, dt, el);
    }
    this.stats.tracks = this.tracks.size; this.stats.live = live; this.stats.ms = this.stats.ms * 0.9 + (performance.now() - t0) * 0.1;
  }
  // live spectral features from the analyser: loudness (against the line's own peak), round / wide from the centroid,
  // fricative energy from the top band and the zero-crossing rate
  _features(tr, dt) {
    const an = tr.an, td = tr.td, fd = tr.fd; try { an.getFloatTimeDomainData(td); an.getFloatFrequencyData(fd); } catch (e) { return null; }
    let ss = 0, zc = 0, prev = td[0]; for (let i = 0; i < td.length; i++) { const x = td[i]; ss += x * x; if ((x >= 0) !== (prev >= 0)) zc++; prev = x; }
    const rms = Math.sqrt(ss / td.length), zcr = zc / td.length;
    const b = tr.bin, iL0 = Math.max(1, Math.round(120 / b)), iL1 = Math.round(900 / b), iM1 = Math.round(2600 / b), iH1 = Math.min(fd.length - 1, Math.round(7500 / b));
    let lo = 0, mi = 0, hi = 0, cw = 0, cs = 0;
    for (let i = iL0; i <= iH1; i++) { const db = fd[i]; if (!(db > -140)) continue; const p = Math.pow(10, db * 0.1); if (i < iL1) lo += p; else if (i < iM1) mi += p; else hi += p; if (i < iM1 + 20) { cw += p; cs += p * i * b; } }
    const tot = lo + mi + hi + 1e-12, cent = cw > 0 ? cs / cw : tr.cent;
    // loudness against a slowly falling peak, gated
    tr.peak = Math.max(rms, tr.peak * Math.exp(-dt / 2.5), 0.02);
    const rel = rms / tr.peak, lvl = Math.pow(sm(0.1, 0.9, rel), 1.2); // the loudest syllables open fully, the rest in proportion
    const voiced = (lo + mi) / tot, fric = sm(0.28, 0.6, hi / tot) * sm(0.1, 0.22, zcr) * sm(0.03, 0.12, rel) * (1 - sm(0.55, 0.8, voiced));
    // vowel colour: centroid against this speaker's running mean (adapts to the voice)
    if (lvl > 0.3 && voiced > 0.6) tr.cent += (cent - tr.cent) * (1 - Math.exp(-dt / 1.2));
    const r = cent / tr.cent;
    return { lvl, fric, round: sm(0.95, 0.72, r) * (1 - fric), wide: sm(1.08, 1.4, r) * (1 - fric) };
  }
  // eye darts: the speaker looks at whoever they are talking to now and then; listeners watch the speaker
  _eyes(ch, tr, dt, el) {
    if (!tr.listener || tr.listener.dead || !(tr.lt > 0)) { tr.listener = this._listener(ch); tr.lt = 2; } tr.lt -= dt;
    const L = tr.listener; if (!L) return;
    const eyeOf = (c, o) => { o.x = c.x; o.z = c.z; o.y = (c.y || 0) + 1.65 * (c.look ? c.look.height || 1 : 1); if (c._headNode && c._headNode.userData.frame >= G.frame - 1) { const e = c._headNode.matrix.elements; o.x = e[12] + e[4] * 0.085; o.y = e[13] + e[5] * 0.085; o.z = e[14] + e[6] * 0.085; } o.f = G.frame; return o; };
    // the listener's eyes go to the speaker
    if (!L.lookAt) L.glance = eyeOf(ch, L.glance || {});
    // the speaker darts to the listener for a beat, then back (drivers mostly keep their eyes on the road)
    tr.dartT -= dt; if (tr.dartT <= 0) { tr.dart = !tr.dart; const drv = ch.anim === 'drive'; tr.dartT = tr.dart ? 0.45 + Math.random() * (drv ? 0.5 : 1.2) : 0.6 + Math.random() * (drv ? 1.8 : 1.0); }
    if (tr.dart && !ch.lookAt) ch.glance = eyeOf(L, ch.glance || {}); else if (ch.glance) ch.glance.f = -1;
    void el;
  }
  // who is being spoken to: someone in the same vehicle, else the nearest person in front within a few metres
  _listener(ch) {
    const list = G.chars && G.chars.list; if (!list) return null;
    let best = null, bd = 1e9; const fx = Math.sin(ch.yaw || 0), fz = Math.cos(ch.yaw || 0);
    for (const c of list) {
      if (c === ch || c.dead || (!c.visible && !c._seat)) continue;
      const dx = c.x - ch.x, dz = c.z - ch.z, d2 = dx * dx + dz * dz; if (d2 > 16) continue;
      const same = ch._seat && c._seat && ch._seatF === c._seatF && d2 < 4;
      const score = d2 - (same ? 10 : 0) + ((dx * fx + dz * fz) < 0 && !same ? 6 : 0);
      if (score < bd) { bd = score; best = c; }
    }
    return best;
  }
}
const _w = { AA: 0, E: 0, O: 0, FV: 0, MBP: 0 };
