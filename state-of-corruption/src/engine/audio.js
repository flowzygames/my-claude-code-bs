// Fully procedural audio: synthesized effects, engines, sirens, ambience and four generative radio stations. No samples.
import { G } from '../g.js';
import { clamp, rand, pick, damp, dist2 } from '../util.js';
import { districtAt, WATER_Y, groundHeight } from '../world/map.js';

const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);

export class GameAudio {
  constructor() {
    this.ctx = null; this.ready = false; this.muted = false;
    this.station = 0; this.musicMode = 'off'; this.seqStep = 0; this.nextT = 0; this.bar = 0; this.trackT = 0; this.track = 0;
    this.voices = []; this.sirenOn = 0; this._last = {}; this.chatT = 28; this.chatEnd = 0; this.duck = 1;
    const unlock = () => { this.init(); if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); this._unmute(); };
    for (const ev of ['pointerdown', 'keydown', 'touchstart']) window.addEventListener(ev, unlock, { passive: true });
  }
  init() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    try { this.ctx = new AC(); } catch (e) { return; }
    const c = this.ctx;
    this.master = c.createGain(); this.comp = c.createDynamicsCompressor(); this.comp.threshold.value = -14; this.comp.ratio.value = 5; this.comp.attack.value = 0.004; this.comp.release.value = 0.2;
    this.master.connect(this.comp); this.comp.connect(c.destination);
    this.sfx = c.createGain(); this.sfx.connect(this.master); this.amb = c.createGain(); this.amb.connect(this.master);
    this.mus = c.createGain(); this.musFilter = c.createBiquadFilter(); this.musFilter.type = 'lowpass'; this.musFilter.frequency.value = 9000; this.mus.connect(this.musFilter); this.musFilter.connect(this.master);
    // noise buffers
    const mk = (secs, color) => { const b = c.createBuffer(1, c.sampleRate * secs, c.sampleRate), d = b.getChannelData(0); let l = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; if (color === 'brown') { l = (l + 0.02 * w) / 1.02; d[i] = l * 3.5; } else d[i] = w; } return b; };
    this.white = mk(2, 'white'); this.brown = mk(3, 'brown');
    // persistent voices
    const loop = (buf, type, freq, q, dest) => { const s = c.createBufferSource(); s.buffer = buf; s.loop = true; const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; const g = c.createGain(); g.gain.value = 0; s.connect(f); f.connect(g); g.connect(dest); s.start(); return { s, f, g }; };
    this.eng = { o1: c.createOscillator(), o2: c.createOscillator(), f: c.createBiquadFilter(), g: c.createGain() };
    this.eng.o1.type = 'sawtooth'; this.eng.o2.type = 'square'; this.eng.f.type = 'lowpass'; this.eng.f.frequency.value = 600; this.eng.g.gain.value = 0;
    const g2 = c.createGain(); g2.gain.value = 0.5; this.eng.o1.connect(this.eng.f); this.eng.o2.connect(g2); g2.connect(this.eng.f); this.eng.f.connect(this.eng.g); this.eng.g.connect(this.sfx); this.eng.o1.start(); this.eng.o2.start();
    this.engNoise = loop(this.brown, 'lowpass', 300, 0.5, this.sfx);
    this.screech = loop(this.white, 'bandpass', 1900, 5, this.sfx);
    this.wind = loop(this.white, 'bandpass', 500, 0.6, this.amb);
    this.rain = loop(this.white, 'highpass', 2200, 0.3, this.amb);
    this.city = loop(this.brown, 'lowpass', 420, 0.3, this.amb);
    this.ocean = loop(this.white, 'lowpass', 700, 0.4, this.amb);
    this.heliN = loop(this.brown, 'lowpass', 900, 0.5, this.amb);
    this.heliLfo = c.createOscillator(); this.heliLfo.type = 'square'; this.heliLfo.frequency.value = 13; const hg = c.createGain(); hg.gain.value = 0; this.heliLfo.connect(hg); hg.connect(this.heliN.g.gain); this.heliLfo.start(); this.heliDepth = hg;
    this.siren = { o: c.createOscillator(), g: c.createGain(), p: c.createStereoPanner ? c.createStereoPanner() : null };
    this.siren.o.type = 'sawtooth'; this.siren.g.gain.value = 0; const sf = c.createBiquadFilter(); sf.type = 'bandpass'; sf.frequency.value = 1100; sf.Q.value = 1.2; this.siren.o.connect(sf); sf.connect(this.siren.g); if (this.siren.p) { this.siren.g.connect(this.siren.p); this.siren.p.connect(this.sfx); } else this.siren.g.connect(this.sfx); this.siren.o.start();
    this.pass = []; for (let i = 0; i < 3; i++) { const o = c.createOscillator(); o.type = 'sawtooth'; const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 320; const g = c.createGain(); g.gain.value = 0; o.connect(f); f.connect(g); g.connect(this.sfx); o.start(); this.pass.push({ o, f, g }); }
    this.cricket = { o: c.createOscillator(), g: c.createGain(), l: c.createOscillator(), lg: c.createGain() };
    this.cricket.o.frequency.value = 4300; this.cricket.g.gain.value = 0; this.cricket.l.type = 'square'; this.cricket.l.frequency.value = 17; this.cricket.lg.gain.value = 0; this.cricket.l.connect(this.cricket.lg); this.cricket.lg.connect(this.cricket.g.gain); this.cricket.o.connect(this.cricket.g); this.cricket.g.connect(this.amb); this.cricket.o.start(); this.cricket.l.start();
    this.ready = true; this.applyVolumes();
  }
  // iPhones mute Web Audio while the ring switch is on silent; ask for the playback session and, as a fallback, keep a silent media element running
  _unmute() {
    if (this._unmuted) return; this._unmuted = true;
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) { /* not supported */ }
    try {
      const ua = navigator.userAgent || '', ios = /iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1); if (!ios) return;
      const n = 2000, b = new Uint8Array(44 + n), dv = new DataView(b.buffer), w = (o, s) => { for (let i = 0; i < s.length; i++) b[o + i] = s.charCodeAt(i); };
      w(0, 'RIFF'); dv.setUint32(4, 36 + n, true); w(8, 'WAVEfmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true); dv.setUint32(24, 8000, true); dv.setUint32(28, 8000, true); dv.setUint16(32, 1, true); dv.setUint16(34, 8, true); w(36, 'data'); dv.setUint32(40, n, true); b.fill(128, 44);
      let bin = ''; for (let i = 0; i < b.length; i++) bin += String.fromCharCode(b[i]);
      const a = document.createElement('audio'); a.setAttribute('x-webkit-airplay', 'deny'); a.loop = true; a.preload = 'auto'; a.src = 'data:audio/wav;base64,' + btoa(bin);
      const go = () => { const p = a.play(); if (p && p.catch) p.catch(() => {}); }; go();
      document.addEventListener('visibilitychange', () => { if (document.hidden) a.pause(); else go(); });
    } catch (e) { /* stay with Web Audio alone */ }
  }
  applyVolumes() { if (!this.ready) return; const s = G.settings; this.master.gain.value = s.master; this.sfx.gain.value = s.sfx; this.amb.gain.value = s.sfx * 0.8; this.mus.gain.value = s.music * 0.55; }

  // ---------------------------------------------------------------- one-shot building blocks
  _env(g, t, a, peak, d) { g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
  _noise(t, dur, type, f0, f1, vol, dest, q = 1, color = 'white') {
    const c = this.ctx, s = c.createBufferSource(); s.buffer = color === 'brown' ? this.brown : this.white; s.loop = true;
    const f = c.createBiquadFilter(); f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = c.createGain(); this._env(g, t, 0.003, vol, dur); s.connect(f); f.connect(g); g.connect(dest); s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }
  _tone(t, dur, type, f0, f1, vol, dest, attack = 0.004) {
    const c = this.ctx, o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    const g = c.createGain(); this._env(g, t, attack, vol, dur); o.connect(g); g.connect(dest); o.start(t); o.stop(t + dur + 0.05); return o;
  }
  _dest(x, y, z, vol, ref = 14) {
    if (!this.ready) return null;
    const cam = G.camera.position, dx = x - cam.x, dy = y - cam.y, dz = z - cam.z, d = Math.hypot(dx, dy, dz);
    const g = vol / (1 + (d / ref) * (d / ref)); if (g < 0.006) return null;
    const c = this.ctx, gn = c.createGain(); gn.gain.value = g;
    if (c.createStereoPanner) { const yaw = G.cam ? G.cam.yaw : 0, rx = -Math.cos(yaw), rz = Math.sin(yaw); const p = c.createStereoPanner(); p.pan.value = clamp((dx * rx + dz * rz) / (d + 4), -0.85, 0.85); gn.connect(p); p.connect(this.sfx); } else gn.connect(this.sfx);
    return gn;
  }
  play(name, vol = 1, rate = 1) { if (!this.ready) return; const k = this.ctx.createGain(); k.gain.value = vol; k.connect(this.sfx); this._sfx(name, k, rate); }
  playAt(name, x, y, z, vol = 1, rate = 1) { const d = this._dest(x, y, z, vol); if (d) this._sfx(name, d, rate); }
  _sfx(name, d, r = 1) {
    const t = this.ctx.currentTime, N = (...a) => this._noise(t + (a[7] || 0), a[0], a[1], a[2], a[3], a[4], d, a[5] ?? 1, a[6]), T = (...a) => this._tone(t + (a[6] || 0), a[0], a[1], a[2] * r, a[3] * r, a[4], d, a[5]);
    switch (name) {
      case 'click': T(0.05, 'square', 900, 600, 0.12); break;
      case 'hover': T(0.03, 'sine', 1400, 1400, 0.05); break;
      case 'select': T(0.09, 'triangle', 660, 990, 0.2); T(0.12, 'triangle', 990, 1320, 0.14, 0.004, 0.07); break;
      case 'deny': T(0.14, 'square', 180, 120, 0.16); break;
      case 'buy': case 'cash': T(0.08, 'triangle', 1320, 1320, 0.18); T(0.2, 'triangle', 1760, 1760, 0.18, 0.004, 0.07); N(0.08, 'highpass', 6000, 6000, 0.08); break;
      case 'pickup': T(0.1, 'sine', 880, 1320, 0.2); break;
      case 'notify': T(0.1, 'sine', 1046, 1046, 0.14); T(0.16, 'sine', 1568, 1568, 0.12, 0.004, 0.1); break;
      case 'objective': T(0.12, 'triangle', 523, 523, 0.14); T(0.2, 'triangle', 784, 784, 0.14, 0.004, 0.1); break;
      case 'wanted': T(0.14, 'square', 392, 392, 0.14); T(0.14, 'square', 330, 330, 0.14, 0.004, 0.16); T(0.3, 'square', 262, 262, 0.14, 0.004, 0.32); break;
      case 'evade': T(0.2, 'triangle', 392, 392, 0.14); T(0.2, 'triangle', 523, 523, 0.14, 0.004, 0.14); T(0.4, 'triangle', 784, 784, 0.14, 0.004, 0.28); break;
      case 'pass': [0, 4, 7, 12, 16].forEach((n, i) => { T(0.5, 'triangle', midi(57 + n), midi(57 + n), 0.16, 0.01, i * 0.11); T(0.5, 'sawtooth', midi(45 + n), midi(45 + n), 0.05, 0.01, i * 0.11); }); T(1.6, 'triangle', midi(76), midi(76), 0.14, 0.02, 0.6); T(1.6, 'triangle', midi(69), midi(69), 0.12, 0.02, 0.6); T(1.6, 'triangle', midi(64), midi(64), 0.1, 0.02, 0.6); break;
      case 'fail': [0, -1, -3, -7].forEach((n, i) => T(0.6, 'sawtooth', midi(57 + n), midi(56.5 + n), 0.1, 0.01, i * 0.22)); break;
      case 'save': T(0.1, 'sine', 660, 660, 0.14); T(0.1, 'sine', 880, 880, 0.14, 0.004, 0.09); T(0.25, 'sine', 1320, 1320, 0.14, 0.004, 0.18); break;
      case 'hurt': N(0.12, 'lowpass', 900, 200, 0.5, 0.7); T(0.12, 'sine', 140, 70, 0.4); break;
      case 'death': T(1.2, 'sawtooth', 110, 40, 0.2, 0.02); N(0.9, 'lowpass', 600, 80, 0.3, 0.7, 'brown'); break;
      case 'busted': N(0.06, 'highpass', 3000, 3000, 0.4); N(0.06, 'highpass', 3000, 3000, 0.4, 1, 'white', 0.14); T(0.5, 'square', 196, 196, 0.1, 0.01, 0.3); break;
      case 'door': N(0.07, 'lowpass', 500, 200, 0.6, 0.7, 'brown'); T(0.06, 'sine', 110, 60, 0.5, 0.004, 0.02); break;
      case 'jump': N(0.08, 'bandpass', 500, 900, 0.2, 1); break;
      case 'land': N(0.09, 'lowpass', 400, 120, 0.5, 0.7, 'brown'); break;
      case 'switch': N(0.03, 'highpass', 3000, 3000, 0.3); T(0.04, 'square', 300, 200, 0.1, 0.002, 0.03); break;
      case 'reload': N(0.04, 'highpass', 2500, 2500, 0.35); T(0.05, 'square', 420, 260, 0.12, 0.002, 0.02); N(0.05, 'bandpass', 1500, 900, 0.3, 2, 'white', 0.3); break;
      case 'reloadEnd': N(0.04, 'highpass', 3500, 3500, 0.4); T(0.05, 'square', 600, 320, 0.14, 0.002, 0.03); break;
      case 'empty': T(0.03, 'square', 1200, 800, 0.14); break;
      case 'whoosh': N(0.18, 'bandpass', 500, 1600, 0.35, 1.2); break;
      case 'whiz': N(0.12, 'bandpass', 3800, 1400, 0.3, 6); break;
      case 'punch': N(0.07, 'lowpass', 800, 200, 0.9, 0.7); T(0.08, 'sine', 160, 60, 0.8); break;
      case 'batHit': N(0.06, 'bandpass', 1200, 500, 0.8, 1.5); T(0.1, 'triangle', 240, 90, 0.8); break;
      case 'bodyHit': N(0.1, 'lowpass', 500, 120, 1, 0.7, 'brown'); T(0.14, 'sine', 110, 45, 1); break;
      case 'grunt': T(0.22, 'sawtooth', 150 * r, 95 * r, 0.3, 0.02); N(0.2, 'bandpass', 800 * r, 500 * r, 0.25, 3); break;
      case 'thud': N(0.12, 'lowpass', 300, 80, 0.9, 0.7, 'brown'); T(0.14, 'sine', 90, 40, 0.8); break;
      case 'bump': N(0.14, 'lowpass', 600, 120, 0.9, 0.7, 'brown'); T(0.16, 'sine', 100, 42, 0.9); N(0.05, 'bandpass', 2400, 1200, 0.3, 2); break;
      case 'crash': N(0.5, 'lowpass', 2800, 200, 1.0, 0.6); N(0.3, 'bandpass', 3400, 900, 0.6, 2); T(0.3, 'sine', 90, 30, 1.0); for (let i = 0; i < 5; i++) N(0.08, 'highpass', 5000, 7000, 0.3, 1, 'white', 0.08 + i * 0.07 * Math.random()); break;
      case 'metalCrash': N(0.3, 'bandpass', 1800, 600, 0.8, 3); T(0.5, 'triangle', 520, 480, 0.3); T(0.4, 'triangle', 783, 760, 0.2); N(0.2, 'lowpass', 400, 100, 0.7, 1, 'brown'); break;
      case 'metalHit': N(0.05, 'bandpass', 2600, 1800, 0.6, 4); T(0.09, 'triangle', 900, 700, 0.25); break;
      case 'ricochet': T(0.22, 'sine', 2600, 900, 0.22); N(0.03, 'highpass', 4000, 4000, 0.3); break;
      case 'clink': T(0.05, 'triangle', 2200, 1800, 0.3); break;
      case 'splash': N(0.6, 'bandpass', 1400, 400, 0.9, 0.8); N(0.3, 'highpass', 4000, 2000, 0.4); break;
      case 'glass': for (let i = 0; i < 6; i++) T(0.12, 'triangle', rand(2400, 5200), rand(2000, 4000), 0.14, 0.002, i * 0.025); N(0.2, 'highpass', 5000, 3000, 0.5); break;
      case 'camera': N(0.03, 'highpass', 4000, 4000, 0.4); N(0.04, 'highpass', 3000, 3000, 0.4, 1, 'white', 0.09); break;
      case 'phone': for (let i = 0; i < 2; i++) { T(0.35, 'sine', 480, 480, 0.12, 0.01, i * 0.6); T(0.35, 'sine', 440, 440, 0.12, 0.01, i * 0.6); } break;
      case 'register': T(0.06, 'square', 1800, 1800, 0.1); N(0.2, 'bandpass', 3000, 1500, 0.3, 2, 'white', 0.05); T(0.3, 'triangle', 2093, 2093, 0.16, 0.004, 0.12); break;
      case 'spray': N(0.9, 'highpass', 3500, 5000, 0.4, 0.7); break;
      case 'repair': for (let i = 0; i < 4; i++) { N(0.05, 'bandpass', 2400, 1600, 0.5, 4, 'white', i * 0.16); T(0.06, 'triangle', 700, 500, 0.2, 0.002, i * 0.16); } break;
      case 'drink': for (let i = 0; i < 3; i++) T(0.08, 'sine', 300 + i * 60, 500 + i * 60, 0.14, 0.01, i * 0.16); break;
      case 'tick': T(0.03, 'square', 1500, 1500, 0.1); break;
      case 'checkpoint': T(0.1, 'triangle', 880, 880, 0.2); T(0.2, 'triangle', 1320, 1320, 0.2, 0.004, 0.08); break;
      case 'stunt': [0, 4, 7, 12].forEach((n, i) => T(0.2, 'square', midi(64 + n), midi(64 + n), 0.1, 0.004, i * 0.07)); break;
      default: break;
    }
  }
  gun(kind, x, y, z, vol = 1) {
    const d = this._dest(x, y, z, vol * 1.3, 26); if (!d) return; const t = this.ctx.currentTime;
    const P = { pistol: [0.14, 2600, 0.95, 150], smg: [0.1, 3200, 0.75, 170], shotgun: [0.34, 1500, 1.25, 85], rifle: [0.2, 2200, 1.05, 120] }[kind] || [0.14, 2600, 0.9, 150];
    this._noise(t, P[0], 'lowpass', P[1] * 2.2, P[1] * 0.18, P[2], d, 0.7);
    this._noise(t, P[0] * 0.35, 'highpass', 3000, 5000, P[2] * 0.5, d);
    this._tone(t, P[0] * 0.8, 'sine', P[3], P[3] * 0.35, P[2] * 0.9, d);
    this._noise(t + 0.03, P[0] * 3.5, 'lowpass', 900, 150, P[2] * 0.16, d, 0.5, 'brown'); // tail
  }
  explosion(x, y, z) {
    const d = this._dest(x, y, z, 2.6, 55); if (!d) return; const t = this.ctx.currentTime;
    this._noise(t, 1.6, 'lowpass', 2600, 60, 1.2, d, 0.5); this._tone(t, 1.3, 'sine', 95, 22, 1.4, d); this._noise(t, 0.25, 'highpass', 2000, 6000, 0.6, d); this._noise(t + 0.1, 2.6, 'lowpass', 500, 60, 0.5, d, 0.5, 'brown');
  }
  thunder(delay = 0.5) { if (!this.ready) return; const t = this.ctx.currentTime + delay, k = this.ctx.createGain(); k.gain.value = 0.9; k.connect(this.amb); this._noise(t, 3.2, 'lowpass', 900, 50, 1.0, k, 0.5, 'brown'); this._noise(t, 0.3, 'lowpass', 3000, 400, 0.6, k, 0.5); this._tone(t, 2, 'sine', 60, 25, 0.6, k); }
  step(surface, vol = 0.3, wade = false) { if (!this.ready) return; const t = this.ctx.currentTime, k = this.ctx.createGain(); k.gain.value = vol; k.connect(this.sfx); if (wade || surface === 4) this._noise(t, 0.16, 'bandpass', 1200, 600, 0.7, k, 0.8); else if (surface === 2) this._noise(t, 0.09, 'bandpass', 900, 500, 0.5, k, 0.6); else if (surface === 3) this._noise(t, 0.07, 'bandpass', 1500, 900, 0.35, k, 0.8); else { this._noise(t, 0.045, 'bandpass', 1900 + Math.random() * 500, 900, 0.5, k, 1.4); this._tone(t, 0.04, 'sine', 130, 70, 0.3, k); } }
  horn(v) { const d = this._dest(v.x, v.y + 1, v.z, 0.9, 22); if (!d) return; const t = this.ctx.currentTime, big = v.mass > 3, f = big ? 190 : v.s.kind === 'bike' ? 520 : 400 + (v.id % 5) * 14; this._tone(t, 0.32, 'square', f, f, 0.22, d, 0.01); this._tone(t, 0.32, 'square', f * 1.26, f * 1.26, 0.18, d, 0.01); }
  heli(x, y, z) { this._heli = { x, y, z, t: G.time }; }

  // ---------------------------------------------------------------- continuous layers
  update(dt) {
    if (!this.ready) return;
    const c = this.ctx, t = c.currentTime, P = G.player, cam = G.camera.position, sky = G.sky;
    const set = (param, v, k = 0.08) => param.setTargetAtTime(v, t, k);
    const inside = !!P.interior, paused = G.paused || G.mode === 'menu';
    // engine of the player's vehicle
    const v = P.vehicle;
    if (v && v.engineOn && !paused) {
      const base = v.s.kind === 'bike' ? 95 : v.mass > 4 ? 38 : v.s.cls === 'Super' || v.s.cls === 'Sports' ? 62 : v.s.cls === 'Muscle' ? 46 : 54;
      const f = base * (0.55 + v.rpm * 2.6);
      set(this.eng.o1.frequency, f, 0.04); set(this.eng.o2.frequency, f * 0.5, 0.04); set(this.eng.f.frequency, 260 + v.rpm * 1700 + Math.abs(v.throttle) * 700, 0.05);
      set(this.eng.g.gain, 0.055 + Math.abs(v.throttle) * 0.07 + v.rpm * 0.03, 0.06); set(this.engNoise.g.gain, 0.05 + v.speed * 0.0035, 0.1); set(this.engNoise.f.frequency, 200 + v.speed * 14, 0.1);
      set(this.screech.g.gain, v.screech * 0.2, 0.04); set(this.screech.f.frequency, 1500 + v.slip * 60 + Math.sin(G.time * 31) * 120, 0.05);
    } else { set(this.eng.g.gain, 0); set(this.engNoise.g.gain, 0); set(this.screech.g.gain, 0); }
    // passing traffic
    let near = this._near || (this._near = []); near.length = 0;
    if (!inside && !paused) for (const o of G.vehicles.list) { if (o === v || !o.awake || o.speed < 2) continue; const d = (o.x - cam.x) ** 2 + (o.z - cam.z) ** 2; if (d < 55 * 55) near.push([d, o]); }
    near.sort((a, b) => a[0] - b[0]);
    for (let i = 0; i < 3; i++) { const pv = this.pass[i], e = near[i]; if (e) { const o = e[1], d = Math.sqrt(e[0]); set(pv.o.frequency, (o.mass > 4 ? 45 : 70) * (0.6 + o.rpm * 2), 0.1); set(pv.f.frequency, 250 + o.speed * 30, 0.1); set(pv.g.gain, clamp(0.11 / (1 + (d / 9) ** 2), 0, 0.09) * (0.5 + o.speed / 25), 0.12); } else set(pv.g.gain, 0, 0.2); }
    // nearest siren
    let sv = null, sd = 200 * 200;
    if (!paused) for (const o of G.vehicles.list) { if (!o.siren || o.dead) continue; const d = (o.x - cam.x) ** 2 + (o.z - cam.z) ** 2; if (d < sd) { sd = d; sv = o; } }
    if (sv) { const d = Math.sqrt(sd), ph = (G.time * (sv.id % 2 ? 0.75 : 3.2)) % 1, wail = sv.id % 2 ? 650 + 550 * Math.sin(ph * Math.PI) : (ph < 0.5 ? 760 : 1020); set(this.siren.o.frequency, wail, 0.03); set(this.siren.g.gain, clamp(0.16 / (1 + (d / 30) ** 2), 0, 0.15) * (inside ? 0.25 : 1), 0.1); if (this.siren.p) { const yaw = G.cam.yaw; this.siren.p.pan.value = clamp(((sv.x - cam.x) * -Math.cos(yaw) + (sv.z - cam.z) * Math.sin(yaw)) / (d + 6), -0.8, 0.8); } } else set(this.siren.g.gain, 0, 0.2);
    // helicopter
    const H = this._heli; if (H && G.time - H.t < 0.3 && !paused) { const d = Math.hypot(H.x - cam.x, H.y - cam.y, H.z - cam.z), g = clamp(0.5 / (1 + (d / 45) ** 2), 0, 0.3) * (inside ? 0.3 : 1); set(this.heliN.g.gain, g * 0.5, 0.1); set(this.heliDepth.gain, g * 0.5, 0.1); } else { set(this.heliN.g.gain, 0, 0.3); set(this.heliDepth.gain, 0, 0.3); }
    // ambience
    const dist = inside ? null : districtAt(cam.x, cam.z), id = dist ? dist.id : '';
    const night = sky ? sky.night : 0, rain = sky ? sky.w.rain : 0;
    const busy = { CROWN: 1, MIDTOWN: 0.9, NARROWS: 0.7, AZURE: 0.6, IRONSIDE: 0.75, DOCKS: 0.7, AIRPORT: 0.6, EASTBROOK: 0.3, VISTA: 0.22, BRIDGE: 0.5 }[id] ?? 0.15;
    set(this.city.g.gain, paused ? 0 : inside ? 0.02 : 0.11 * busy * (1 - night * 0.45), 0.6);
    const coast = inside ? 0 : clamp(1 - Math.min(Math.abs(cam.x + 60), Math.abs(cam.z - 1960), Math.abs(cam.x - 2080)) / 130, 0, 1) * (groundHeight(cam.x, cam.z) < WATER_Y ? 1.3 : 1);
    set(this.ocean.g.gain, paused ? 0 : coast * (0.07 + 0.05 * Math.sin(G.time * 0.55)), 0.4); set(this.ocean.f.frequency, 500 + 300 * Math.sin(G.time * 0.55), 0.4);
    const spd = v ? v.speed : 0;
    set(this.wind.g.gain, paused || inside ? 0 : 0.012 + spd * 0.0016 + (id === 'BRIDGE' || id === 'HILLS' ? 0.03 : 0) + (sky ? sky.w.dark * 0.03 : 0), 0.3); set(this.wind.f.frequency, 380 + spd * 16, 0.3);
    set(this.rain.g.gain, paused ? 0 : rain * (inside ? 0.035 : 0.14), 0.5);
    const cr = !inside && !paused && night > 0.6 && rain < 0.1 && (id === 'VISTA' || id === 'EASTBROOK' || id === 'HILLS') ? 0.012 : 0; set(this.cricket.g.gain, cr, 0.6); set(this.cricket.lg.gain, cr, 0.6);
    // dialogue ducks the music and the engine a little
    const talk = G.voice && G.voice.speaking; this.duck = damp(this.duck, talk ? 0.38 : 1, 6, dt);
    set(this.mus.gain, G.settings.music * 0.55 * this.duck, 0.05); if (talk) { set(this.eng.g.gain, (0.055 + (v ? Math.abs(v.throttle) * 0.07 + v.rpm * 0.03 : 0)) * 0.55, 0.06); }
    // radio / music
    this._music(dt);
  }

  // ---------------------------------------------------------------- generative music
  setMusic(mode) { if (this.musicMode === mode) return; this.musicMode = mode; if (this.ready) { this.nextT = this.ctx.currentTime + 0.08; this.seqStep = 0; } }
  nextStation(dir = 1) {
    this.station = (this.station + dir + STATIONS.length + 1) % (STATIONS.length + 1);
    const off = this.station === STATIONS.length;
    if (G.hud) G.hud.radioName(off ? 'RADIO OFF' : STATIONS[this.station].name, off ? '' : this.trackName());
    if (G.voice) G.voice.stopRadio(); this.chatEnd = 0; this.chatT = rand(14, 30);
    this.seqStep = 0; this.bar = 0; if (this.ready) { this.nextT = this.ctx.currentTime + 0.25; this.play('switch', 0.5); this._noise(this.ctx.currentTime, 0.2, 'bandpass', 2000, 4000, 0.12, this.sfx, 0.6); }
  }
  trackName() { const s = STATIONS[this.station]; return s ? s.tracks[this.track % s.tracks.length] : ''; }
  _music(dt) {
    const c = this.ctx, mode = this.musicMode;
    let st = null, vol = 1, cut = 12000;
    if (mode === 'menu') { st = STATIONS[3]; vol = 0.95; }
    else if (mode === 'club') { st = STATIONS[2]; vol = 1.1; cut = 6000; }
    else if (mode === 'clubOut') { st = STATIONS[2]; vol = 0.4; cut = 320; }
    else if (mode === 'diner') { st = STATIONS[3]; vol = 0.35; cut = 2400; }
    else if (mode === 'radio' && G.settings.radio && this.station < STATIONS.length) { st = STATIONS[this.station]; vol = 0.8; cut = 7000; }
    this.musFilter.frequency.setTargetAtTime(cut, c.currentTime, 0.2);
    // DJ links, commercials and news between songs on the car radio
    const onAir = mode === 'radio' && st && !G.paused, V = G.voice;
    if (V && G.radioShow) {
      if (!onAir) { if (V.rad) V.stopRadio(); this.chatEnd = 0; }
      else { this.chatT -= dt; if (this.chatT <= 0) { if (V.speaking || G.mode !== 'play') this.chatT = 6; else { const lines = G.radioShow.next(this.station, G.story), len = lines ? V.radio(lines) : 0; this.chatT = len > 0 ? len + rand(50, 85) : 25; this.chatEnd = len > 0 ? c.currentTime + len : 0; } } }
      if (onAir && c.currentTime < this.chatEnd) vol *= 0.28;
    }
    if (!st || G.paused && mode !== 'menu') return;
    this.trackT += dt; if (this.trackT > 100) { this.trackT = 0; this.track++; if (mode === 'radio' && G.hud && G.player.inVehicle) G.hud.radioName(st.name, this.trackName()); }
    const spb = 60 / st.bpm / 4;
    if (this.nextT < c.currentTime - 0.3) this.nextT = c.currentTime + 0.05;
    while (this.nextT < c.currentTime + 0.14) {
      const s16 = this.seqStep % 16, bar = Math.floor(this.seqStep / 16);
      const sw = st.swing && (s16 % 2 === 1) ? spb * st.swing : 0;
      st.play(this, this.nextT + sw, s16, bar + this.track * 3, vol, spb);
      this.seqStep++; this.nextT += spb;
    }
  }
  // instruments
  kick(t, v = 1) { const d = this.mus; this._tone(t, 0.22, 'sine', 150, 42, 0.9 * v, d, 0.002); this._noise(t, 0.02, 'highpass', 2000, 2000, 0.2 * v, d); }
  snare(t, v = 1) { const d = this.mus; this._noise(t, 0.16, 'bandpass', 2200, 1500, 0.55 * v, d, 0.8); this._tone(t, 0.1, 'triangle', 220, 150, 0.3 * v, d, 0.002); }
  clap(t, v = 1) { const d = this.mus; for (let i = 0; i < 3; i++) this._noise(t + i * 0.011, 0.09, 'bandpass', 1400, 1200, 0.35 * v, d, 1.2); }
  hat(t, v = 1, open = false) { this._noise(t, open ? 0.22 : 0.035, 'highpass', 8000, 9000, 0.2 * v, this.mus, 0.8); }
  brush(t, v = 1) { this._noise(t, 0.12, 'bandpass', 3500, 2500, 0.12 * v, this.mus, 0.5); }
  bass(t, note, dur, v = 1, type = 'sawtooth', cut = 500) { const c = this.ctx, o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain(); o.type = type; o.frequency.value = midi(note); f.type = 'lowpass'; f.Q.value = 4; f.frequency.setValueAtTime(cut * 3, t); f.frequency.exponentialRampToValueAtTime(cut, t + dur * 0.6); this._env(g, t, 0.005, 0.42 * v, dur); o.connect(f); f.connect(g); g.connect(this.mus); o.start(t); o.stop(t + dur + 0.05); }
  pluck(t, note, dur, v = 1, type = 'square', cut = 2400) { const c = this.ctx, o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain(); o.type = type; o.frequency.value = midi(note); f.type = 'lowpass'; f.frequency.setValueAtTime(cut * 2, t); f.frequency.exponentialRampToValueAtTime(cut * 0.4, t + dur); this._env(g, t, 0.004, 0.16 * v, dur); o.connect(f); f.connect(g); g.connect(this.mus); o.start(t); o.stop(t + dur + 0.05); }
  pad(t, notes, dur, v = 1, cut = 1400) { const c = this.ctx, f = c.createBiquadFilter(), g = c.createGain(); f.type = 'lowpass'; f.frequency.value = cut; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.07 * v, t + dur * 0.3); g.gain.linearRampToValueAtTime(0.0001, t + dur); f.connect(g); g.connect(this.mus); for (const n of notes) for (const det of [-6, 6]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = midi(n); o.detune.value = det; o.connect(f); o.start(t); o.stop(t + dur + 0.05); } }
  keys(t, notes, dur, v = 1) { for (const n of notes) { this._tone(t, dur, 'triangle', midi(n), midi(n), 0.09 * v, this.mus, 0.006); this._tone(t, dur * 0.6, 'sine', midi(n + 12), midi(n + 12), 0.03 * v, this.mus, 0.006); } }
  lead(t, note, dur, v = 1) { const c = this.ctx, o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain(), l = c.createOscillator(), lg = c.createGain(); o.type = 'sawtooth'; o.frequency.value = midi(note); l.frequency.value = 5.2; lg.gain.value = midi(note) * 0.012; l.connect(lg); lg.connect(o.frequency); f.type = 'bandpass'; f.frequency.value = 1300; f.Q.value = 1.6; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.13 * v, t + 0.05); g.gain.setValueAtTime(0.13 * v, t + dur * 0.7); g.gain.linearRampToValueAtTime(0.0001, t + dur); o.connect(f); f.connect(g); g.connect(this.mus); o.start(t); l.start(t); o.stop(t + dur + 0.05); l.stop(t + dur + 0.05); }
}

// chord helpers (midi roots)
const CH = { Am: [57, 60, 64], F: [53, 57, 60], C: [48, 52, 55], G: [55, 59, 62], Dm: [50, 53, 57], Em: [52, 55, 59], E: [52, 56, 59], Bb: [58, 62, 65], Am7: [57, 60, 64, 67], Dm7: [50, 53, 57, 60], G7: [55, 59, 62, 65], Cmaj7: [48, 52, 55, 59], Fmaj7: [53, 57, 60, 64], E7: [52, 56, 59, 62], Gm7: [55, 58, 62, 65], Cm7: [48, 51, 55, 58], Fm7: [53, 56, 60, 63], Bb7: [58, 62, 65, 68], Ebmaj7: [51, 55, 58, 62] };
const PENT = [0, 3, 5, 7, 10, 12, 15];
let jazzNote = 4, jazzRest = 0;
export const STATIONS = [
  { name: 'VALENCIA FM 98.1', bpm: 104, tracks: ['Neon Causeway — Halogen Youth', 'Ocean Drive, 2AM — The Meridians', 'Chrome Hearts — Vanta', 'Afterglow Motel — Kiki Marlowe'],
    play(a, t, s, bar, v, spb) {
      const prog = [[CH.Am, CH.F, CH.C, CH.G], [CH.Dm, CH.Bb, CH.F, CH.C], [CH.F, CH.G, CH.Em, CH.Am]][Math.floor(bar / 8) % 3], ch = prog[bar % 4], root = ch[0] - 24;
      if (s % 4 === 0) a.kick(t, v); if (s % 8 === 4) a.snare(t, 0.8 * v); if (s % 2 === 0) a.hat(t, (s % 4 === 2 ? 0.7 : 0.4) * v);
      if (s % 2 === 0) a.bass(t, root + (s % 8 === 6 ? 12 : 0), spb * 1.8, 0.8 * v, 'sawtooth', 420);
      if (s === 0) a.pad(t, ch.map((n) => n + 12), spb * 16, v, 1600);
      const arp = [0, 1, 2, 1, 0, 2, 1, 2]; if (bar % 8 >= 2) a.pluck(t, ch[arp[s % 8]] + 24 + (s % 16 >= 8 ? 12 : 0) * (bar % 2), spb * 1.5, 0.7 * v, 'square', 2600);
      if (bar % 8 >= 4 && s % 4 === 0) { const mel = [0, 2, 1, 2][Math.floor(s / 4)]; a.lead(t, ch[mel] + 24, spb * 3.4, 0.45 * v); }
    } },
  { name: 'NARROWS 88.3', bpm: 86, swing: 0.34, tracks: ['Corner Store Hymn — Dez Okoro', 'Thirteenth Street — Low Tide', 'Rent Due — MC Halfway', 'Dust On The Needle — Prof. Echo'],
    play(a, t, s, bar, v, spb) {
      const prog = [CH.Dm7, CH.Gm7, CH.Cm7, CH.Fm7], ch = prog[Math.floor(bar / 2) % 4], root = ch[0] - 24;
      const k = [1, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0][s], sn = s === 4 || s === 12;
      if (k) a.kick(t, 1.1 * v); if (sn) { a.snare(t, 0.9 * v); a.clap(t, 0.4 * v); } if (s % 2 === 0 || s === 15) a.hat(t, (s % 4 === 0 ? 0.5 : 0.3) * v);
      if (s === 0 || s === 7 || s === 10) a.bass(t, root + (s === 10 ? 7 : 0), spb * (s === 0 ? 5 : 2.5), 1.0 * v, 'sine', 300);
      if (s === 0 && bar % 2 === 0) a.keys(t, ch.map((n) => n + 12), spb * 14, v); if (s === 6 && bar % 2 === 1) a.keys(t, ch.map((n) => n + 12), spb * 6, 0.7 * v);
      if (bar % 4 === 3 && s % 3 === 0) a.pluck(t, ch[s % 4] + 24, spb * 2, 0.5 * v, 'triangle', 1800);
      if (s === 0) a._noise(t, spb * 16, 'highpass', 5000, 5000, 0.012 * v, a.mus, 0.5);
    } },
  { name: 'ELYSIUM 104.5', bpm: 124, tracks: ['Velvet Rope — DJ Saint Cloud', 'Heaven Is Open Late — Lux & Fader', 'Pink Champagne Riot — Odessa', 'Strobe Sermon — NIGHTSHIFT'],
    play(a, t, s, bar, v, spb) {
      const prog = [CH.Am, CH.Am, CH.F, CH.G], ch = prog[bar % 4], root = ch[0] - 24, build = bar % 16 >= 12;
      if (s % 4 === 0) a.kick(t, 1.15 * v); if (s % 4 === 2) a.hat(t, 0.7 * v, true); if (s % 8 === 4) a.clap(t, 0.8 * v); if (s % 2 === 1) a.hat(t, 0.25 * v);
      if (s % 4 !== 0) a.bass(t, root + (s % 4 === 3 ? 12 : 0), spb * 0.9, 0.8 * v, 'square', 380);
      if ([3, 6, 11, 14].includes(s)) a.pluck(t, ch[0] + 12, spb * 1.2, 0.9 * v, 'sawtooth', 1800), a.pluck(t, ch[1] + 12, spb * 1.2, 0.9 * v, 'sawtooth', 1800), a.pluck(t, ch[2] + 12, spb * 1.2, 0.9 * v, 'sawtooth', 1800);
      if (build && s % 2 === 0) a.snare(t, (0.2 + (bar % 4) * 0.12 + s / 60) * v);
      if (bar % 8 >= 4 && s % 4 === 2) a.pluck(t, ch[(s / 2) % 3 | 0] + 36, spb * 2, 0.5 * v, 'square', 3200);
    } },
  { name: 'MIDNIGHT BAY 91.9', bpm: 76, swing: 0.3, tracks: ['Blue Hour On Wharf St — The Halloran Trio', 'Smoke Over Azure — Lena Voss Quartet', 'Nobody\'s Clean — Marcus Bell', 'Last Ferry Home — The Halloran Trio'],
    play(a, t, s, bar, v, spb) {
      const prog = [CH.Dm7, CH.G7, CH.Cmaj7, CH.Am7, CH.Fmaj7, CH.E7, CH.Am7, CH.Am7], ch = prog[bar % 8], root = ch[0] - 24;
      if (s % 4 === 0) { const walk = [0, ch[1] - ch[0], ch[2] - ch[0], bar % 2 ? 10 : 11][s / 4]; a.bass(t, root + walk, spb * 3.6, 0.85 * v, 'triangle', 260); }
      if (s % 4 === 0 || s % 4 === 3) a.brush(t, (s % 8 === 4 ? 1.2 : 0.7) * v); if (s === 4 || s === 12) a.hat(t, 0.3 * v);
      if (s === 0) a.keys(t, ch.map((n) => n + 12), spb * 10, 0.8 * v); if (s === 10 && bar % 2) a.keys(t, ch.map((n) => n + 12), spb * 4, 0.5 * v);
      // wandering muted horn
      if (s % 2 === 0) { if (jazzRest > 0) jazzRest--; else if (Math.random() < 0.55) { jazzNote = clamp(jazzNote + pick([-2, -1, -1, 1, 1, 2]), 0, PENT.length - 1); const len = pick([2, 2, 4, 6]); a.lead(t, 69 + PENT[jazzNote] - (bar % 8 === 5 ? 1 : 0), spb * len * 0.95, 0.5 * v); jazzRest = len / 2 - 1; } else if (Math.random() < 0.3) jazzRest = 2; }
    } },
];
void damp; void dist2;
