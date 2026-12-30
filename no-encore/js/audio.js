'use strict';
/* All sound is synthesised here, including every tune. Nothing is sampled. */
const Snd = {
  ctx: null, vol: 0.8, muted: false,
  init() {
    if (this.ctx) { if (this.ctx.state !== 'running') this.ctx.resume(); return; }
    const A = window.AudioContext || window.webkitAudioContext; if (!A) return;
    const c = this.ctx = new A(); c.resume();
    this.comp = c.createDynamicsCompressor(); this.comp.threshold.value = -16; this.comp.ratio.value = 5; this.comp.connect(c.destination);
    this.master = c.createGain(); this.master.gain.value = this.vol; this.master.connect(this.comp);
    const n = c.sampleRate * 2, b = this.noiseBuf = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    const L = c.sampleRate * 1.7 | 0, ir = c.createBuffer(2, L, c.sampleRate); for (let k = 0; k < 2; k++) { const e = ir.getChannelData(k); for (let i = 0; i < L; i++) e[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / L, 3.2); }
    this.rev = c.createConvolver(); this.rev.buffer = ir; const rg = c.createGain(); rg.gain.value = 0.32; this.rev.connect(rg); rg.connect(this.master);
    this.hp = c.createPanner(); this.hp.panningModel = 'HRTF'; this.hp.distanceModel = 'inverse'; this.hp.refDistance = 1.6; this.hp.rolloffFactor = 1.25; this.hp.connect(this.master); const hs = c.createGain(); hs.gain.value = 0.5; this.hp.connect(hs); hs.connect(this.rev);
    this.bed();
  },
  setVol(v) { this.vol = v; if (this.master) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05); },
  noise(loop) { const s = this.ctx.createBufferSource(); s.buffer = this.noiseBuf; s.loop = !!loop; return s; },
  bed() {
    const c = this.ctx, mk = (type, f, q, g) => { const n = this.noise(true), fl = c.createBiquadFilter(), v = c.createGain(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; v.gain.value = g; n.connect(fl); fl.connect(v); v.connect(this.master); n.start(0, Math.random()); return { f: fl, g: v }; };
    this.sea = mk('lowpass', 190, 0.4, 0.1); this.wind = mk('bandpass', 420, 2.2, 0.016); this.rain = mk('highpass', 2600, 0.3, 0);
    const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = 0.09; lg.gain.value = 0.07; lfo.connect(lg); lg.connect(this.sea.g.gain); lfo.start(); const l2 = c.createOscillator(), g2 = c.createGain(); l2.frequency.value = 0.13; g2.gain.value = 170; l2.connect(g2); g2.connect(this.wind.f.frequency); l2.start();
    /* dread: two low strings a hair apart, opened up by the chase */
    this.dread = c.createGain(); this.dread.gain.value = 0; this.dreadF = c.createBiquadFilter(); this.dreadF.type = 'lowpass'; this.dreadF.frequency.value = 140; this.dreadF.connect(this.dread); this.dread.connect(this.master);
    for (const [f, t] of [[55, 'sawtooth'], [58.4, 'sawtooth'], [82.7, 'triangle'], [116.9, 'sawtooth']]) { const o = c.createOscillator(); o.type = t; o.frequency.value = f; o.connect(this.dreadF); o.start(); }
    this.gen = c.createGain(); this.gen.gain.value = 0; const gf = c.createBiquadFilter(); gf.type = 'lowpass'; gf.frequency.value = 210; gf.connect(this.gen); this.gen.connect(this.master); for (const f of [48, 96.6, 145]) { const o = c.createOscillator(); o.type = 'square'; o.frequency.value = f; const g = c.createGain(); g.gain.value = 0.3; o.connect(g); g.connect(gf); o.start(); }
  },
  /* one enveloped tone or burst of filtered noise */
  tone(o) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime + (o.at || 0), g = c.createGain(), s = o.noise ? this.noise() : c.createOscillator(); let out = s;
    if (!o.noise) { s.type = o.type || 'sine'; s.frequency.setValueAtTime(o.f, t); if (o.f2) s.frequency.exponentialRampToValueAtTime(o.f2, t + o.d); }
    if (o.filter) { const f = c.createBiquadFilter(); f.type = o.filter; f.frequency.setValueAtTime(o.ff, t); if (o.ff2) f.frequency.exponentialRampToValueAtTime(o.ff2, t + o.d); f.Q.value = o.q || 1; s.connect(f); out = f; }
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(o.g, t + (o.a || 0.004)); g.gain.exponentialRampToValueAtTime(0.0001, t + o.d); out.connect(g); g.connect(o.to || this.master); if (o.rev !== false && !o.to) g.connect(this.rev); o.noise ? s.start(t, Math.random() * 1.5) : s.start(t); s.stop(t + o.d + 0.05);
  },
  step(kind, v) {
    if (kind === 'water') { this.tone({ noise: 1, d: 0.32, g: 0.2 * v, filter: 'bandpass', ff: 1100, ff2: 420, q: 0.9 }); this.tone({ noise: 1, d: 0.6, g: 0.04 * v, filter: 'highpass', ff: 6000 }); return; }
    const p = { parquet: [190, 0.09], checker: [430, 0.05], marble: [440, 0.05], mosaic: [400, 0.05], carpet: [110, 0.06], rubber: [150, 0.07], concrete: [280, 0.06] }[kind] || [260, 0.06], r = 0.9 + Math.random() * 0.2, soft = kind === 'carpet' ? 0.5 : 1;
    this.tone({ noise: 1, d: p[1] + 0.03, g: 0.3 * v * soft, filter: 'lowpass', ff: p[0] * 3 * r, ff2: p[0], q: 1 }); this.tone({ f: p[0] * 0.55 * r, f2: p[0] * 0.3, d: p[1] + 0.02, g: 0.16 * v * soft });
  },
  /* platform shoes and the tap of the cane */
  hstep(kind) { if (!this.ctx) return; const w = kind === 'water', soft = kind === 'carpet' ? 0.6 : 1; this.tone({ noise: 1, d: w ? 0.4 : 0.09, g: (w ? 0.9 : 1.0) * soft, filter: w ? 'lowpass' : 'bandpass', ff: w ? 1100 : 900, ff2: 260, q: 1.4, to: this.hp }); this.tone({ f: 128, f2: 62, d: 0.13, g: 0.9 * soft, to: this.hp }); this.hn = (this.hn || 0) + 1; if (this.hn % 2) this.tone({ at: 0.11, type: 'triangle', f: 940, f2: 720, d: 0.06, g: 0.4 * soft, to: this.hp }); },
  /* he hums while he looks for you: a little three-note figure, a different one each time */
  snip(k = 1) { const root = 196 * Math.pow(2, [0, 2, 3, 5, 7][(Math.random() * 5) | 0] / 12), tune = [[0, 4, 2], [0, 3, 7], [7, 5, 0], [0, -1, 4]][(Math.random() * 4) | 0]; tune.forEach((n, i) => { const f = root * Math.pow(2, n / 12), d = i === 2 ? 0.5 : 0.24; this.tone({ at: i * 0.2, type: 'sawtooth', f, f2: f * 1.012, d, g: 0.42 * k, a: 0.05, filter: 'bandpass', ff: 640, ff2: 520, q: 1.6, to: this.hp }); this.tone({ at: i * 0.2, type: 'triangle', f, d, g: 0.3 * k, a: 0.05, to: this.hp }); }); },
  /* the arm dragged off a record */
  scratch() { this.tone({ noise: 1, d: 0.3, g: 1.0, filter: 'bandpass', ff: 700, ff2: 3600, q: 3, to: this.hp }); this.tone({ noise: 1, at: 0.2, d: 0.18, g: 0.8, filter: 'bandpass', ff: 3200, ff2: 500, q: 3, to: this.hp }); },
  /* somebody else's song: a cheerful bossa figure, quiet with distance */
  tune(n, v) { const m = [0, 7, 12, 11, 7, 4, 9, 7, 2, 9, 14, 12, 9, 5, 7, 4][n % 16], b = [0, 0, 7, 7, 2, 2, 9, 9][(n >> 1) % 8]; this.tone({ type: 'triangle', f: 392 * Math.pow(2, m / 12), d: 0.26, g: 0.13 * v, filter: 'bandpass', ff: 1500, q: 0.8 }); if (n % 2 === 0) this.tone({ f: 98 * Math.pow(2, b / 12), d: 0.3, g: 0.2 * v }); this.tone({ noise: 1, d: 0.04, g: 0.04 * v, filter: 'highpass', ff: 6000, rev: false }); },
  shutter() { for (const at of [0, 0.05]) this.tone({ noise: 1, at, d: 0.03, g: 0.24, filter: 'bandpass', ff: 3000, q: 2 }); this.tone({ type: 'sine', at: 0.05, f: 2600, f2: 5200, d: 0.35, g: 0.012 }); },
  notice() { this.tone({ type: 'sawtooth', f: 196, f2: 208, d: 0.9, g: 0.1, a: 0.1, filter: 'lowpass', ff: 900 }); this.tone({ type: 'sine', f: 1244, d: 0.7, g: 0.035, a: 0.02 }); },
  sting() { for (const f of [233, 247, 349, 370, 523]) this.tone({ type: 'sawtooth', f, f2: f * 1.06, d: 1.5, g: 0.09, a: 0.01, filter: 'lowpass', ff: 2600, ff2: 500 }); this.tone({ f: 62, f2: 34, d: 1.1, g: 0.6 }); },
  caught() { for (let i = 0; i < 5; i++) this.tone({ noise: 1, at: i * 0.09, d: 0.12, g: 0.6, filter: 'bandpass', ff: 3000 + i * 500, q: 3 }); for (const f of [311, 330, 466, 494, 698, 740]) this.tone({ type: 'sawtooth', f, f2: f * 0.7, d: 1.7, g: 0.1, filter: 'lowpass', ff: 4200, ff2: 300 }); this.tone({ f: 90, f2: 28, d: 1.8, g: 0.8 }); },
  heart(v) { this.tone({ f: 62, f2: 40, d: 0.14, g: 0.5 * v, rev: false }); this.tone({ at: 0.17, f: 54, f2: 36, d: 0.15, g: 0.36 * v, rev: false }); },
  door(v, slow) { const d = slow ? 0.75 : 0.36; this.tone({ type: 'sawtooth', f: 130 + Math.random() * 40, f2: 210, d, g: 0.035 * v, a: 0.06, filter: 'bandpass', ff: 760, ff2: 1300, q: 9 }); this.tone({ noise: 1, at: d * 0.75, d: 0.13, g: 0.3 * v, filter: 'lowpass', ff: 480 }); },
  locked() { for (const at of [0, 0.11]) this.tone({ noise: 1, at, d: 0.06, g: 0.24, filter: 'bandpass', ff: 1500, q: 3 }); this.tone({ f: 140, d: 0.09, g: 0.16 }); },
  unlock() { this.tone({ noise: 1, d: 0.04, g: 0.25, filter: 'bandpass', ff: 2600, q: 4 }); this.tone({ noise: 1, at: 0.14, d: 0.09, g: 0.4, filter: 'bandpass', ff: 900, q: 2 }); this.tone({ at: 0.14, f: 220, d: 0.12, g: 0.18 }); },
  take() { this.tone({ type: 'triangle', f: 520, f2: 780, d: 0.16, g: 0.11 }); this.tone({ noise: 1, d: 0.05, g: 0.08, filter: 'highpass', ff: 2000 }); },
  fit() { this.unlock(); for (const [i, f] of [392, 523, 659].entries()) this.tone({ at: 0.18 + i * 0.09, type: 'triangle', f, d: 0.5, g: 0.09 }); },
  paper() { this.tone({ noise: 1, d: 0.2, g: 0.1, filter: 'highpass', ff: 2400 }); },
  click() { this.tone({ noise: 1, d: 0.03, g: 0.16, filter: 'bandpass', ff: 2400, q: 2, rev: false }); },
  smash() { this.tone({ noise: 1, d: 0.4, g: 0.55, filter: 'highpass', ff: 2200 }); for (let i = 0; i < 6; i++) this.tone({ type: 'triangle', at: Math.random() * 0.16, f: 2000 + Math.random() * 3600, d: 0.2 + Math.random() * 0.3, g: 0.06 }); },
  crate() { for (const at of [0, 0.13, 0.24]) { this.tone({ noise: 1, at, d: 0.17, g: 0.6, filter: 'lowpass', ff: 1500, ff2: 280 }); this.tone({ at, f: 170, f2: 80, d: 0.14, g: 0.4 }); } },
  chain() { for (let i = 0; i < 3; i++) this.tone({ noise: 1, at: i * 0.07, d: 0.07, g: 0.34, filter: 'bandpass', ff: 1700 + Math.random() * 900, q: 4 }); this.tone({ type: 'sawtooth', f: 88, f2: 100, d: 0.3, g: 0.07, filter: 'lowpass', ff: 700 }); },
  crank() { this.tone({ noise: 1, d: 0.12, g: 0.4, filter: 'lowpass', ff: 700 }); this.tone({ type: 'square', f: 58, f2: 44, d: 0.24, g: 0.16, filter: 'lowpass', ff: 300 }); },
  needle() { this.tone({ noise: 1, d: 0.5, g: 0.1, filter: 'highpass', ff: 3000 }); this.tone({ f: 90, f2: 60, d: 0.12, g: 0.2 }); },
  light() { this.tone({ noise: 1, d: 0.3, g: 0.2, filter: 'bandpass', ff: 1300, ff2: 2600, q: 0.8 }); },
  flare() { this.shutter(); },
  splash(v = 1) { this.tone({ noise: 1, d: 0.6, g: 0.34 * v, filter: 'lowpass', ff: 1400, ff2: 220 }); },
  /* the riser before the drop */
  hiss() { this.tone({ noise: 1, d: 3.05, g: 0.1, a: 2.8, filter: 'bandpass', ff: 500, ff2: 7000, q: 1.6 }); this.tone({ type: 'sawtooth', f: 110, f2: 880, d: 3.05, g: 0.05, a: 2.8, filter: 'lowpass', ff: 1800 }); },
  /* the drop: eight seconds of a four-to-the-floor through every wall in the house */
  horn(len, near) {
    if (!this.ctx) return; const c = this.ctx, t0 = c.currentTime, bus = c.createGain(), f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = near ? 5200 : 1100; bus.gain.value = near ? 0.85 : 0.72; bus.gain.setValueAtTime(near ? 0.85 : 0.72, t0 + len - 0.4); bus.gain.linearRampToValueAtTime(0.0001, t0 + len); bus.connect(f); f.connect(this.master); this.hornG = bus; const b = 0.48, bass = [55, 55, 65.4, 55, 73.4, 65.4, 49, 49], stab = [[220, 261.6, 329.6], [196, 246.9, 293.7]];
    for (let i = 0; i < Math.floor(len / b); i++) { const at = i * b; this.tone({ at, f: 150, f2: 42, d: 0.3, g: 0.95, to: bus }); this.tone({ at: at + b / 2, noise: 1, d: 0.06, g: 0.2, filter: 'highpass', ff: 7000, to: bus }); if (i % 2) this.tone({ at, noise: 1, d: 0.14, g: 0.36, filter: 'bandpass', ff: 1500, q: 0.8, to: bus }); for (const k of [0.25, 0.5, 0.75]) this.tone({ at: at + b * k, type: 'sawtooth', f: bass[i % 8], d: 0.13, g: 0.42, filter: 'lowpass', ff: 700, ff2: 160, to: bus }); if (i % 4 === 1 || i % 4 === 2) for (const q of stab[(i >> 2) % 2]) this.tone({ at: at + b * 0.5, type: 'square', f: q, d: 0.16, g: 0.09, filter: 'lowpass', ff: 2200, to: bus }); }
  },
  stopHorn() { if (this.hornG) { try { this.hornG.gain.cancelScheduledValues(0); this.hornG.gain.setTargetAtTime(0, this.ctx.currentTime, 0.1); } catch (e) { /* ended */ } this.hornG = null; } },
  win() { [262, 330, 392, 523, 659, 784].forEach((f, i) => this.tone({ at: i * 0.22, type: 'triangle', f, d: 2.4, g: 0.1, a: 0.04 })); },
  lose() { [196, 185, 147, 98].forEach((f, i) => this.tone({ at: i * 0.5, type: 'sawtooth', f, d: 1.7, g: 0.1, a: 0.05, filter: 'lowpass', ff: 700 })); },
  update(cam, dir, hx, hy, hz, o) {
    if (!this.ctx) return; const c = this.ctx, l = c.listener, t = c.currentTime;
    if (l.positionX) { l.positionX.value = cam.x; l.positionY.value = cam.y; l.positionZ.value = cam.z; l.forwardX.value = dir.x; l.forwardY.value = dir.y; l.forwardZ.value = dir.z; l.upY.value = 1; l.upX.value = 0; l.upZ.value = 0; } else { l.setPosition(cam.x, cam.y, cam.z); l.setOrientation(dir.x, dir.y, dir.z, 0, 1, 0); }
    if (this.hp.positionX) { this.hp.positionX.value = hx; this.hp.positionY.value = hy; this.hp.positionZ.value = hz; } else this.hp.setPosition(hx, hy, hz);
    this.dread.gain.setTargetAtTime(o.dread * 0.17, t, 0.5); this.dreadF.frequency.setTargetAtTime(120 + o.dread * 700, t, 0.4); this.rain.g.gain.setTargetAtTime(o.outside ? 0.05 : 0.004, t, 0.3); this.sea.f.frequency.setTargetAtTime(o.under ? 90 : o.outside ? 520 : 240, t, 0.2); this.gen.gain.setTargetAtTime(o.gen, t, 0.3);
  }
};
