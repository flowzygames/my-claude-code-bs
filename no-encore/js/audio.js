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
  /* the arm dragged off a record */
  scratch() { this.tone({ noise: 1, d: 0.3, g: 1.0, filter: 'bandpass', ff: 700, ff2: 3600, q: 3, to: this.hp }); this.tone({ noise: 1, at: 0.2, d: 0.18, g: 0.8, filter: 'bandpass', ff: 3200, ff2: 500, q: 3, to: this.hp }); },
  /* somebody else's song: a cheerful bossa figure, quiet with distance */
  tune(n, v) { const m = [0, 7, 12, 11, 7, 4, 9, 7, 2, 9, 14, 12, 9, 5, 7, 4][n % 16], b = [0, 0, 7, 7, 2, 2, 9, 9][(n >> 1) % 8]; this.tone({ type: 'triangle', f: 392 * Math.pow(2, m / 12), d: 0.26, g: 0.13 * v, filter: 'bandpass', ff: 1500, q: 0.8 }); if (n % 2 === 0) this.tone({ f: 98 * Math.pow(2, b / 12), d: 0.3, g: 0.2 * v }); this.tone({ noise: 1, d: 0.04, g: 0.04 * v, filter: 'highpass', ff: 6000, rev: false }); },
  shutter() { for (const at of [0, 0.05]) this.tone({ noise: 1, at, d: 0.03, g: 0.24, filter: 'bandpass', ff: 3000, q: 2 }); this.tone({ type: 'sine', at: 0.05, f: 2600, f2: 5200, d: 0.35, g: 0.012 }); },
  notice() { this.tone({ type: 'sawtooth', f: 196, f2: 208, d: 0.9, g: 0.1, a: 0.1, filter: 'lowpass', ff: 900 }); this.tone({ type: 'sine', f: 1244, d: 0.7, g: 0.035, a: 0.02 }); },
  sting() { for (const f of [233, 247, 349, 370, 523]) this.tone({ type: 'sawtooth', f, f2: f * 1.06, d: 1.5, g: 0.09, a: 0.01, filter: 'lowpass', ff: 2600, ff2: 500 }); this.tone({ f: 62, f2: 34, d: 1.1, g: 0.6 }); },
  caught() { this.shriek(1.15); for (const f of [311, 330, 466, 494]) this.tone({ type: 'sawtooth', f, f2: f * 0.7, d: 1.7, g: 0.1, filter: 'lowpass', ff: 4200, ff2: 300 }); this.tone({ f: 90, f2: 28, d: 1.8, g: 0.8 }); },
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
  /* a voice made of buzz and three vowels' worth of filters */
  voice(o) { if (!this.ctx) return; const c = this.ctx, t = c.currentTime + (o.at || 0), g = c.createGain(), n = o.n || 1; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(o.g, t + (o.a || 0.02)); g.gain.setValueAtTime(o.g, t + o.d * 0.6); g.gain.exponentialRampToValueAtTime(0.0001, t + o.d); for (let k = 0; k < n; k++) { const s = c.createOscillator(); s.type = 'sawtooth'; const f = o.f * (1 + (k - (n - 1) / 2) * 0.031); s.frequency.setValueAtTime(f, t); s.frequency.linearRampToValueAtTime((o.f2 || o.f) * (f / o.f), t + o.d); if (o.vib) { const l = c.createOscillator(), lg = c.createGain(); l.frequency.value = o.vib; lg.gain.value = o.f * 0.035; l.connect(lg); lg.connect(s.frequency); l.start(t); l.stop(t + o.d); } for (const [ff, q, a] of o.v) { const b = c.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = ff; b.Q.value = q; const bg = c.createGain(); bg.gain.value = a / Math.sqrt(n); s.connect(b); b.connect(bg); bg.connect(g); } s.start(t); s.stop(t + o.d + 0.05); } g.connect(o.to || this.hp); },
  hum(k = 1) { const root = 110 * Math.pow(2, [0, 2, 3, 5][(Math.random() * 4) | 0] / 12), M = [[320, 5, 1.4], [820, 7, 0.35], [2300, 9, 0.08]], tune = [[0, 3, 2, -2], [0, 7, 6, 3], [7, 3, 0, 1], [0, -1, 3, 2]][(Math.random() * 4) | 0]; tune.forEach((n, i) => this.voice({ at: i * 0.34, f: root * Math.pow(2, n / 12), d: i === 3 ? 0.95 : 0.38, g: 0.6 * k, a: 0.06, vib: 5.2, v: M })); },
  laugh(k = 1) { const A = [[720, 6, 1], [1180, 8, 0.7], [2600, 9, 0.3]], n = 4 + (Math.random() * 3 | 0); for (let i = 0; i < n; i++) this.voice({ at: i * 0.15, f: 178 - i * 9 + Math.random() * 14, f2: 132 - i * 6, d: 0.13, g: 0.75 * k, a: 0.012, n: 2, v: A }); },
  shriek(k = 1) { const A = [[900, 4, 1.1], [1500, 5, 1], [2900, 6, 0.8]], to = this.master; this.voice({ f: 410, f2: 640, d: 1.15, g: 0.42 * k, a: 0.012, n: 5, vib: 27, v: A, to }); this.voice({ f: 205, f2: 150, d: 1.2, g: 0.4 * k, a: 0.012, n: 4, vib: 19, v: A, to }); this.tone({ noise: 1, d: 0.9, g: 0.42 * k, filter: 'bandpass', ff: 2400, ff2: 900, q: 0.7 }); for (const f of [622, 659, 932, 988]) this.tone({ type: 'sawtooth', f, f2: f * 1.12, d: 1.0, g: 0.07 * k, filter: 'lowpass', ff: 5200, ff2: 900 }); this.tone({ f: 74, f2: 27, d: 1.4, g: 0.9 * k }); },
  zap() { for (let i = 0; i < 6; i++) this.tone({ noise: 1, at: Math.random() * 0.8, d: 0.05, g: 0.16, filter: 'bandpass', ff: 4200, q: 1.4 }); this.tone({ type: 'sawtooth', f: 100, f2: 40, d: 1.1, g: 0.14, filter: 'lowpass', ff: 420 }); },
  goal() { [440, 587, 740].forEach((f, i) => this.tone({ at: i * 0.08, type: 'triangle', f, d: 0.6, g: 0.08 })); },
  engine() { for (let i = 0; i < 16; i++) this.tone({ at: i * 0.07, type: 'square', f: 52 + i * 3, d: 0.09, g: 0.18, filter: 'lowpass', ff: 420 }); },
  /* the chase: a drum and a low string that tighten the closer he is */
  beat(n, v, near) { this.tone({ f: 120, f2: 38, d: 0.2, g: 0.62 * v }); const b = [41.2, 41.2, 43.7, 41.2, 49, 43.7, 41.2, 38.9][n % 8]; this.tone({ at: 0.0, type: 'sawtooth', f: b * 2, d: 0.17, g: 0.2 * v, filter: 'lowpass', ff: 500 + near * 1400, ff2: 120 }); if (n % 2) this.tone({ noise: 1, d: 0.07, g: 0.13 * v, filter: 'highpass', ff: 5000 }); if (n % 8 === 6 || (near > 0.6 && n % 4 === 2)) for (const q of [622, 659]) this.tone({ type: 'sawtooth', f: q, d: 0.22, g: 0.055 * v, filter: 'lowpass', ff: 3000 }); },
  win() { [262, 330, 392, 523, 659, 784].forEach((f, i) => this.tone({ at: i * 0.22, type: 'triangle', f, d: 2.4, g: 0.1, a: 0.04 })); },
  lose() { [196, 185, 147, 98].forEach((f, i) => this.tone({ at: i * 0.5, type: 'sawtooth', f, d: 1.7, g: 0.1, a: 0.05, filter: 'lowpass', ff: 700 })); },
  update(cam, dir, hx, hy, hz, o) {
    if (!this.ctx) return; const c = this.ctx, l = c.listener, t = c.currentTime;
    if (l.positionX) { l.positionX.value = cam.x; l.positionY.value = cam.y; l.positionZ.value = cam.z; l.forwardX.value = dir.x; l.forwardY.value = dir.y; l.forwardZ.value = dir.z; l.upY.value = 1; l.upX.value = 0; l.upZ.value = 0; } else { l.setPosition(cam.x, cam.y, cam.z); l.setOrientation(dir.x, dir.y, dir.z, 0, 1, 0); }
    if (this.hp.positionX) { this.hp.positionX.value = hx; this.hp.positionY.value = hy; this.hp.positionZ.value = hz; } else this.hp.setPosition(hx, hy, hz);
    this.dread.gain.setTargetAtTime(o.dread * 0.17, t, 0.5); this.dreadF.frequency.setTargetAtTime(120 + o.dread * 700, t, 0.4); this.sea.f.frequency.setTargetAtTime(o.shut ? 110 : 220, t, 0.2); 
  }
};
