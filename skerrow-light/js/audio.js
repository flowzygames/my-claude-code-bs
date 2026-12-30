'use strict';
/* All sound is synthesised here. Nothing is sampled. */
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
    this.sea = mk('lowpass', 260, 0.4, 0.16); this.wind = mk('bandpass', 480, 2.2, 0.03); this.rain = mk('highpass', 2600, 0.3, 0);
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
    if (kind === 'water') { this.tone({ noise: 1, d: 0.32, g: 0.2 * v, filter: 'bandpass', ff: 900, ff2: 350, q: 0.9 }); return; }
    const p = { plank: [180, 0.09], tile: [420, 0.05], slate: [300, 0.06], plate: [520, 0.12], rock: [240, 0.06] }[kind] || [260, 0.06], r = 0.9 + Math.random() * 0.2;
    this.tone({ noise: 1, d: p[1] + 0.03, g: 0.3 * v, filter: 'lowpass', ff: p[0] * 3 * r, ff2: p[0], q: 1 }); this.tone({ f: p[0] * 0.55 * r, f2: p[0] * 0.3, d: p[1] + 0.02, g: 0.16 * v }); if (kind === 'plate') this.tone({ type: 'triangle', f: 640 * r, d: 0.18, g: 0.03 * v });
  },
  hstep(kind) { if (!this.ctx) return; const w = kind === 'water'; this.tone({ noise: 1, d: w ? 0.4 : 0.16, g: w ? 0.9 : 1.1, filter: 'lowpass', ff: w ? 1100 : 420, ff2: 110, to: this.hp }); this.tone({ f: 74, f2: 40, d: 0.2, g: 1.0, to: this.hp }); },
  snip(k = 1) { for (const [at, f] of [[0, 3200], [0.07, 4300]]) { this.tone({ noise: 1, at, d: 0.07, g: 0.75 * k, filter: 'bandpass', ff: f, ff2: f * 1.5, q: 5, to: this.hp }); this.tone({ at, type: 'triangle', f: f * 0.63, d: 0.22, g: 0.1 * k, to: this.hp }); } },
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
  light() { this.tone({ noise: 1, d: 0.3, g: 0.2, filter: 'bandpass', ff: 1300, ff2: 2600, q: 0.8 }); },
  flare() { this.tone({ noise: 1, d: 1.6, g: 0.3, a: 0.05, filter: 'bandpass', ff: 2600, ff2: 1400, q: 0.7 }); },
  splash(v = 1) { this.tone({ noise: 1, d: 0.6, g: 0.34 * v, filter: 'lowpass', ff: 1400, ff2: 220 }); },
  hiss() { this.tone({ noise: 1, d: 3, g: 0.07, a: 1.8, filter: 'bandpass', ff: 3400, ff2: 5200, q: 1.2 }); },
  /* the fog signal: a low reed with the falling grunt at the end */
  horn(len, near) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime, g = c.createGain(), f = c.createBiquadFilter(), sh = c.createWaveShaper(), cv = new Float32Array(256); for (let i = 0; i < 256; i++) cv[i] = Math.tanh((i / 128 - 1) * 2.4); sh.curve = cv; f.type = 'lowpass'; f.frequency.value = near ? 640 : 330; const lv = near ? 0.36 : 0.27;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(lv, t + 0.5); g.gain.setValueAtTime(lv, t + len - 0.9); g.gain.linearRampToValueAtTime(0.0001, t + len); sh.connect(f); f.connect(g); g.connect(this.master); g.connect(this.rev);
    for (const [q, k] of [[92.5, 0.34], [93.4, 0.34], [138.6, 0.22], [185, 0.1]]) { const o = c.createOscillator(), h = c.createGain(); o.type = 'sawtooth'; h.gain.value = k; o.frequency.setValueAtTime(q * 0.96, t); o.frequency.linearRampToValueAtTime(q, t + 0.4); o.frequency.setValueAtTime(q, t + len - 1.3); o.frequency.exponentialRampToValueAtTime(q * 0.62, t + len - 0.5); o.connect(h); h.connect(sh); o.start(t); o.stop(t + len + 0.1); } this.hornG = g;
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
