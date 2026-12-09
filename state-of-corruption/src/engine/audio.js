// Fully procedural audio. No samples: a JS-synthesized sound bank (aud_bank.js), engine loops built from firing
// pulses through exhaust models, location reverb from generated impulse responses, layered district ambience,
// foley driven by the walk cycle, four produced radio stations, a title theme and an adaptive score (aud_music.js).
//
// Mix: master -> glue compressor -> soft clipper -> out.  Buses: world (pause gate) { sfx { ext (exterior, muffled in
// cars, + location reverb return), veh (player vehicle), own (player foley/weapons) }, amb (beds, muffled) },
// mus -> musFilter -> musOut (radio; DJ talk joins at musFilter), score, sting, ui, and voice.js's voiceBus.
import { G } from '../g.js';
import { clamp, rand, pick, damp } from '../util.js';
import { districtAt, WATER_Y, groundHeight, surfaceAt, platforms, POI } from '../world/map.js';
import { RECIPES, ENGINES, archOf, layerRpms, engineLoop, seedOf } from './aud_bank.js';
import { rng, makeIR, wavBase64 } from './aud_dsp.js';
import { STATIONS, MusicPlayer, ScorePlayer, playSting, MSR, STEM_GAIN } from './aud_music.js';
import * as MUSIC from './aud_music.js';
export { STATIONS };

const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);
const SOS = 343;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const att = (d, ref, k) => 1 / Math.pow(1 + d / ref, k);
const UI = new Set(['click', 'hover', 'select', 'deny', 'buy', 'cash', 'pickup', 'notify', 'objective', 'wanted', 'evade', 'save', 'camera', 'phone', 'register', 'spray', 'repair', 'drink', 'tick', 'checkpoint', 'stunt', 'busted']);
const HORN_OF = { Compact: 'compact', Sedan: 'sedan', Taxi: 'sedan', Luxury: 'lux', Sports: 'lux', Super: 'lux', Muscle: 'sedan', SUV: 'sedan', 'Tactical SUV': 'police', Pickup: 'sedan', Police: 'police', Van: 'bus', Emergency: 'bus', Armored: 'police', Truck: 'truck', Bus: 'bus', Motorcycle: 'bike' };
// location reverbs: impulse response shape and return level
const ENV = {
  street: { ir: { len: 1.8, rt: 1.5, hiRt: 0.6, pre: 0.02, er: [[0.035, 0.5], [0.06, 0.4]], flutter: [0.11, 6, 0.6] }, wet: 0.5 },
  alley: { ir: { len: 1.2, rt: 0.9, hiRt: 0.42, pre: 0.006, er: [[0.012, 0.6], [0.02, 0.5], [0.031, 0.4]], flutter: [0.024, 10, 0.55] }, wet: 0.62 },
  open: { ir: { len: 1.2, rt: 0.8, hiRt: 0.3, pre: 0.05, er: [[0.18, 0.3], [0.42, 0.18]] }, wet: 0.2 },
  tunnel: { ir: { len: 2.6, rt: 2.4, hiRt: 1.2, pre: 0.01, flutter: [0.045, 14, 0.6] }, wet: 0.75 },
  bridge: { ir: { len: 2.2, rt: 1.6, hiRt: 0.6, pre: 0.03, er: [[0.09, 0.35], [0.21, 0.25]], flutter: [0.3, 4, 0.4] }, wet: 0.34 },
  room_s: { ir: { len: 0.7, rt: 0.42, hiRt: 0.22, pre: 0.003, er: [[0.006, 0.6], [0.011, 0.5], [0.017, 0.4]] }, wet: 0.55 },
  room_m: { ir: { len: 1.0, rt: 0.7, hiRt: 0.35, pre: 0.005, er: [[0.01, 0.5], [0.019, 0.45], [0.027, 0.35]] }, wet: 0.55 },
  hall: { ir: { len: 2.0, rt: 1.6, hiRt: 0.8, pre: 0.015, er: [[0.02, 0.4], [0.037, 0.35]] }, wet: 0.6 },
};
// district ambience: bed weights and ambient event rates
const AMB = {
  CROWN: { traffic: 1, crowd: 0.55, birds: 0.15, horns: 1, sirens: 1 },
  MIDTOWN: { traffic: 1, crowd: 0.7, birds: 0.2, horns: 1.2, sirens: 1 },
  NARROWS: { traffic: 0.75, crowd: 0.5, birds: 0.15, horns: 0.8, dogs: 1, sirens: 1.6, gunfar: 1 },
  AZURE: { traffic: 0.5, crowd: 0.6, birds: 0.2, gulls: 1, horns: 0.6 },
  IRONSIDE: { traffic: 0.6, industrial: 0.7, crowd: 0.2, horns: 0.6, sirens: 1, cranes: 0.4, gunfar: 0.6 },
  DOCKS: { traffic: 0.35, industrial: 0.5, harbor: 0.8, gulls: 1, cranes: 1, ships: 1, beeps: 1 },
  AIRPORT: { traffic: 0.35, wind: 0.5, jets: 1 },
  EASTBROOK: { traffic: 0.35, birds: 0.8, dogs: 0.6, crickets: 1, horns: 0.3 },
  VISTA: { traffic: 0.25, birds: 0.9, dogs: 0.5, crickets: 1 },
  BRIDGE: { traffic: 0.5, wind: 1, harbor: 0.4, gulls: 0.4 },
  HILLS: { traffic: 0.2, wind: 0.7, birds: 0.8, crickets: 1, dogs: 0.3 },
  BAY: { wind: 0.6, harbor: 0.7, gulls: 0.6, ships: 0.6 },
  OCEAN: { wind: 0.5, waves: 1, gulls: 0.8 },
};
const EVENTS = {
  horns: { every: [5, 16], dist: [40, 140], vol: 0.22 },
  sirens: { buf: 'ev_siren_far', every: [45, 130], dist: [160, 340], vol: 0.45 },
  dogs: { buf: 'ev_dog', every: [12, 35], dist: [30, 120], vol: 0.5 },
  gulls: { buf: 'ev_gull', every: [6, 16], dist: [15, 80], vol: 0.45, day: 1 },
  cranes: { buf: ['ev_crane', 'ev_container'], every: [5, 14], dist: [40, 160], vol: 0.6 },
  ships: { buf: 'ev_shiphorn', every: [45, 120], dist: [250, 500], vol: 0.85 },
  beeps: { buf: 'ev_beep', every: [20, 50], dist: [30, 100], vol: 0.25 },
  jets: { buf: 'ev_jet', every: [35, 80], dist: [300, 700], vol: 1.1 },
  gunfar: { buf: ['gunfar_pistol', 'gunfar_smg', 'gunfar_rifle'], every: [80, 220], dist: [250, 500], vol: 0.6, night: 1 },
};
// interior room tone, events, floor and reverb by interior kind
const ROOM = {
  diner: { beds: { room: 0.6, sizzle: 0.35, crowd: 0.25 }, ev: [['ev_plates', 3, 7], ['ev_clink', 5, 12]], floor: 'tile', env: 'room_s' },
  safehouse: { beds: { room: 0.4, traffic: 0.1 }, ev: [], floor: 'wood', env: 'room_s' },
  gunshop: { beds: { hvac: 0.5 }, ev: [['range', 4, 10]], floor: 'concrete', env: 'room_s' },
  clothes: { beds: { hvac: 0.4 }, ev: [['ev_clink', 6, 14]], floor: 'wood', env: 'room_s' },
  store: { beds: { room: 0.7 }, ev: [['ev_monitor', 4, 12]], floor: 'tile', env: 'room_s' },
  hospital: { beds: { hvac: 0.6 }, ev: [['ev_monitor', 0.9, 1.1], ['ev_chime', 25, 60]], floor: 'tile', env: 'room_m' },
  police: { beds: { hvac: 0.5, crowd: 0.12 }, ev: [['ev_phone', 6, 16], ['ev_typing', 3, 8], ['ev_squelch', 8, 20]], floor: 'tile', env: 'room_m' },
  club: { beds: { crowd: 0.7 }, ev: [['ev_clink', 2, 6]], floor: 'wood', env: 'hall' },
  bar: { beds: { crowd: 0.45, room: 0.3 }, ev: [['ev_clink', 2, 6]], floor: 'wood', env: 'room_s' },
  office: { beds: { hvac: 0.6 }, ev: [['ev_typing', 2, 6], ['ev_phone', 15, 40]], floor: 'carpet', env: 'room_m' },
  meridian: { beds: { hvac: 0.5, trickle: 0.4 }, ev: [['ev_chime', 20, 50]], floor: 'tile', env: 'hall' },
  dealer: { beds: { hvac: 0.5 }, ev: [['door_close', 15, 40]], floor: 'tile', env: 'hall' },
};
const BEDS = ['traffic', 'crowd', 'birds', 'crickets', 'waves', 'harbor', 'industrial', 'wind', 'rain', 'rainroof', 'room', 'hvac', 'sizzle', 'trickle'];
const WIDE = new Set(['traffic', 'crowd', 'waves', 'wind', 'rain', 'birds']);
const SURF = ['asphalt', 'concrete', 'sand', 'grass', 'water'];
const WALK_ANIMS = new Set(['walk', 'run', 'sprint', 'strafe', 'jog', 'shuffle', 'walkGun', 'runGun']);

// ------------------------------------------------------------------ engine voice: four rpm layers x on/off load
class EngineVoice {
  constructor(A, dest, arch, mask = null) {
    const c = A.ctx; this.A = A; this.c = c; this.arch = arch; this.E = ENGINES[arch]; this.R = layerRpms(this.E);
    this.out = c.createGain(); this.out.gain.value = 0; this.out.connect(dest);
    this.mix = c.createGain(); this.mix.connect(this.out);
    this.L = []; for (let j = 0; j < 4; j++) for (let l = 0; l < 2; l++) { const on = !mask || mask.some(([a, b]) => a === j && b === l); this.L.push({ j, l, on, g: null, src: null, rpm: this.R[j] }); }
    this.w = new Float32Array(8); this._fill(c.currentTime);
  }
  _fill(t) {
    for (const L of this.L) {
      if (!L.on || L.src) continue; const b = this.A.engBuf(this.arch, L.j, L.l); if (!b) continue;
      const c = this.c; L.g = c.createGain(); L.g.gain.value = 0; L.g.connect(this.mix);
      L.src = c.createBufferSource(); L.src.buffer = b.buf; L.src.loop = true; L.src.connect(L.g); L.src.start(t, Math.random() * b.buf.duration); L.rpm = b.rpm; this.A.nLoop++;
    }
  }
  // rpm (engine rpm), load 0..1, gain, rate multiplier (doppler)
  set(t, rpm, load, gain, dop = 1, k = 0.03) {
    if (this.L.some((L) => L.on && !L.src)) this._fill(t);
    const R = this.R, x = Math.log(clamp(rpm, R[0] * 0.5, R[3] * 1.4)), w = this.w; w.fill(0);
    const xs = R.map(Math.log); let i = 0; while (i < 2 && x > xs[i + 1]) i++;
    const f = clamp((x - xs[i]) / (xs[i + 1] - xs[i]), 0, 1), wa = Math.cos(f * Math.PI / 2), wb = Math.sin(f * Math.PI / 2);
    const lon = Math.sin(clamp(load, 0, 1) * Math.PI / 2), loff = Math.cos(clamp(load, 0, 1) * Math.PI / 2);
    for (let n = 0; n < 8; n++) { const L = this.L[n], wr = L.j === i ? wa : L.j === i + 1 ? wb : 0; w[n] = wr * (L.l ? lon : loff); }
    // weight of layers that are missing or masked moves to the closest playing one
    for (let n = 0; n < 8; n++) { const L = this.L[n]; if (w[n] > 0 && !L.src) { let best = -1, bd = 9; for (let m = 0; m < 8; m++) { const M = this.L[m]; if (!M.src) continue; const d = Math.abs(M.j - L.j) + Math.abs(M.l - L.l) * 0.6; if (d < bd) { bd = d; best = m; } } if (best >= 0) w[best] += w[n]; w[n] = 0; } }
    for (let n = 0; n < 8; n++) { const L = this.L[n]; if (!L.src) continue; L.g.gain.setTargetAtTime(w[n], t, k); L.src.playbackRate.setTargetAtTime(clamp(rpm / L.rpm * dop, 0.25, 4), t, k); }
    this.out.gain.setTargetAtTime(gain, t, 0.05);
  }
  stop(t = this.c.currentTime, fade = 0.15) { this.out.gain.setTargetAtTime(0, t, fade / 3); for (const L of this.L) if (L.src) { try { L.src.stop(t + fade * 3); } catch (e) { /* stopped */ } this.A.nLoop--; L.src = null; } const o = this.out; setTimeout(() => { try { o.disconnect(); } catch (e) { /* gone */ } }, fade * 3000 + 300); }
}

// ------------------------------------------------------------------ a looping buffer that only runs while audible
class Loop {
  constructor(A, name, dest, o = {}) { this.A = A; this.name = name; this.dest = dest; this.g = A.ctx.createGain(); this.g.gain.value = 0; this.g.connect(dest); this.src = null; this.src2 = null; this.lvl = 0; this.quietT = 0; this.wide = !!o.wide; this.rate = 1; }
  set(v, t, k = 0.3, rate = 0) {
    if (v > 0.0015 && !this.src) this._start(t);
    if (this.src) { this.g.gain.setTargetAtTime(v, t, k); if (rate && Math.abs(rate - this.rate) > 0.004) { this.rate = rate; this.src.playbackRate.setTargetAtTime(rate, t, 0.05); if (this.src2) this.src2.playbackRate.setTargetAtTime(rate * 1.003, t, 0.05); } }
    this.quietT = v > 0.0015 ? 0 : this.quietT + (G.dt || 0.016);
    if (this.src && this.quietT > 3) this._stop(t);
  }
  _start(t) {
    const b = this.A.buf(this.name, 0); if (!b) return; const c = this.A.ctx;
    const mk = (pan) => { const s = c.createBufferSource(); s.buffer = b; s.loop = true; if (pan && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = pan; s.connect(p); p.connect(this.g); } else s.connect(this.g); s.start(t, Math.random() * b.duration); this.A.nLoop++; return s; };
    if (this.wide) { this.src = mk(-0.65); this.src2 = mk(0.65); } else this.src = mk(0);
  }
  _stop(t) { for (const s of [this.src, this.src2]) if (s) { try { s.stop(t + 0.05); } catch (e) { /* ended */ } this.A.nLoop--; } this.src = this.src2 = null; this.rate = 1; }
}

export class GameAudio {
  constructor() {
    this.ctx = null; this.ready = false; this.muted = false;
    this.station = 0; this.musicMode = 'off'; this.seqStep = 0; this.nextT = 0; this.bar = 0; this.trackT = 0; this.track = 0;
    this.voices = []; this.sirenOn = 0; this._last = {}; this.chatT = 28; this.chatEnd = 0; this.duck = 1;
    this._bank = {}; this._lastK = {}; this._eng = {}; this._jobs = []; this._irs = {}; this.nSrc = 0; this.nLoop = 0; this.nMade = 0;
    this._combatT = -99; this._stingT = -9; this._phaseT = -9; this._fsk = 0;
    if (typeof window === 'undefined') return;
    const unlock = () => { this.init(); if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume(); this._unmute(); };
    for (const ev of ['pointerdown', 'keydown', 'touchstart']) window.addEventListener(ev, unlock, { passive: true });
  }
  init() {
    if (this.ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    try { this.ctx = new AC({ latencyHint: 'interactive' }); } catch (e) { try { this.ctx = new AC(); } catch (e2) { return; } }
    this._build();
    document.addEventListener('visibilitychange', () => { if (!this.ctx) return; if (document.hidden) { if (this.ctx.state === 'running') { this._susp = true; this.ctx.suspend(); } } else if (this._susp) { this._susp = false; this.ctx.resume(); } });
  }
  _build() {
    const c = this.ctx, G1 = (v = 1, dest = null) => { const g = c.createGain(); g.gain.value = v; if (dest) g.connect(dest); return g; };
    this.mobile = !!G.isTouch;
    // master chain: glue compressor, then a soft clipper so nothing ever hard-clips
    this.master = G1(1); this.comp = c.createDynamicsCompressor(); this.comp.threshold.value = -12; this.comp.knee.value = 8; this.comp.ratio.value = 2.5; this.comp.attack.value = 0.006; this.comp.release.value = 0.16;
    this.limiter = c.createWaveShaper(); const n = 2048, curve = new Float32Array(n); for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 4 - 2, a = Math.abs(x); curve[i] = Math.sign(x) * (a < 0.7 ? a : 0.7 + 0.28 * Math.tanh((a - 0.7) / 0.28)); } this.limiter.curve = curve; this.limiter.oversample = '2x';
    this.pre = G1(0.5); // the clipper's input range is +-2
    this.master.connect(this.comp); this.comp.connect(this.pre); this.pre.connect(this.limiter); this.post = G1(0.7, c.destination); this.limiter.connect(this.post);
    this.world = G1(1, this.master); this.sfx = G1(1, this.world);
    this.extLP = c.createBiquadFilter(); this.extLP.type = 'lowpass'; this.extLP.frequency.value = 20000; this.extLP.Q.value = 0.5; this.extLP.connect(this.sfx);
    this.ext = G1(1, this.extLP); this.veh = G1(1, this.sfx); this.own = G1(1, this.sfx);
    this.ambLP = c.createBiquadFilter(); this.ambLP.type = 'lowpass'; this.ambLP.frequency.value = 20000; this.ambLP.connect(this.world);
    this.amb = G1(0.8, this.ambLP); this.ui = G1(1, this.master);
    this.mus = G1(0.33); this.musFilter = c.createBiquadFilter(); this.musFilter.type = 'lowpass'; this.musFilter.frequency.value = 12000; this.musOut = G1(1, this.master); this.mus.connect(this.musFilter); this.musFilter.connect(this.musOut);
    this.scoreBus = G1(0.4, this.master); this.stingBus = G1(0.6, this.master);
    // location reverb: two convolvers cross-faded when the surroundings change
    this.revIn = G1(1); this.revOut = G1(1, this.ext); this.conv = [0, 1].map(() => ({ cv: null, g: G1(0, this.revOut), env: null }));
    this.envCur = null; this.envPend = null; this.envN = 0; this.envT = 0; this.convI = 0;
    // legacy noise buffers (UI one-shots)
    const mk = (secs, color) => { const b = c.createBuffer(1, Math.round(c.sampleRate * secs), c.sampleRate), d = b.getChannelData(0); let l = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; if (color === 'brown') { l = (l + 0.02 * w) / 1.02; d[i] = l * 3.5; } else d[i] = w; } return b; };
    this.white = mk(2, 'white'); this.brown = mk(3, 'brown');
    this.music = new MusicPlayer(this); this.scoreP = new ScorePlayer(this);
    this.L = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, fx: 0, fz: 1 };
    this.pv = { v: null, voice: null, tyres: null };
    this.beds = {}; for (const b of BEDS) this.beds[b] = new Loop(this, 'amb_' + b, this.amb, { wide: WIDE.has(b) });
    this.evT = {}; this.roomEvT = []; this.traffic = []; this.sirens = []; this.heliV = null; this.clubs = [];
    this.ready = true; this.applyVolumes();
    this._warm();
    const tick = () => { if (typeof requestAnimationFrame === 'undefined') return; requestAnimationFrame(tick); this._tick(); };
    tick();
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
  applyVolumes() { if (!this.ready) return; const s = G.settings; this.master.gain.value = s.master; this.sfx.gain.value = s.sfx; this.ui.gain.value = s.sfx; this.amb.gain.value = s.sfx * 0.56; this.mus.gain.value = s.music * 0.55; this.scoreBus.gain.value = s.music * 0.6; this.stingBus.gain.value = Math.max(s.music, 0.25) * 0.45; }

  // ---------------------------------------------------------------- sound bank
  _mkBuf(chans, sr) { const b = this.ctx.createBuffer(chans.length, chans[0].length, sr); for (let i = 0; i < chans.length; i++) { if (b.copyToChannel) b.copyToChannel(chans[i], i); else b.getChannelData(i).set(chans[i]); } return b; }
  buf(name, k = null) {
    const R = RECIPES[name]; if (!R || !this.ctx) return null;
    const arr = this._bank[name] || (this._bank[name] = new Array(R.v));
    if (k == null) { k = Math.floor(Math.random() * R.v); if (R.v > 1 && k === this._lastK[name]) k = (k + 1) % R.v; this._lastK[name] = k; }
    let b = arr[k]; if (!b) { const a = R.make(rng(seedOf(name, k)), R.sr, k); b = arr[k] = this._mkBuf([a], R.sr); this.nMade++; }
    return b;
  }
  engBuf(arch, j, l) { const key = arch + j + l, e = this._eng[key]; if (e) return e; if (!this._engQ) this._engQ = new Set(); if (!this._engQ.has(key)) { this._engQ.add(key); this._jobs.unshift(['eng', arch, j, l]); this._boost = 1.5; } return null; }
  _engBuild(arch, j, l) { const key = arch + j + l; if (this._eng[key]) return; const E = ENGINES[arch], rpm = layerRpms(E)[j], o = engineLoop(E, rpm, l, 32000, seedOf(arch, j * 2 + l)); this._eng[key] = { buf: this._mkBuf([o.data], 32000), rpm: o.rpm }; this.nMade++; }
  _warm() {
    const q = this._jobs, add = (n, all = true) => { const R = RECIPES[n]; if (!R) return; for (let k = 0; k < (all ? R.v : 1); k++) q.push(['buf', n, k]); };
    for (const n of ['gun_pistol', 'gun_smg', 'gun_shotgun', 'gun_rifle', 'imp_concrete', 'imp_flesh', 'imp_metal', 'crack', 'whizz', 'punch', 'whoosh', 'fs_asphalt', 'fs_concrete', 'cloth', 'land', 'door_close', 'door_open', 'thump', 'crash_body', 'crunch', 'tyre_squeal', 'tyre_skid', 'roll_road', 'wind_drive', 'amb_traffic', 'amb_crowd', 'amb_birds', 'gunfar_pistol', 'gunfar_smg', 'gunfar_rifle', 'gunfar_shotgun', 'casing', 'mech_shotgun', 'reload_out', 'reload_in', 'dryfire', 'explosion', 'exp_far', 'debris', 'glass_shatter', 'bodyfall', 'grunt', 'pop', 'bov', 'starter', 'horn_sedan', 'horn_compact', 'roll_gravel', 'roll_grass', 'wet_hiss', 'scrape', 'imp_glass', 'imp_wood', 'imp_water', 'imp_dirt', 'ricochet', 'fs_grass', 'fs_sand', 'fs_tile', 'fs_wood', 'fs_metal', 'fs_heel', 'fs_water', 'fs_carpet', 'fs_wet', 'rotor', 'amb_rain', 'amb_rainroof', 'amb_wind', 'amb_waves', 'amb_harbor', 'amb_industrial', 'amb_crickets', 'amb_room', 'amb_hvac', 'ev_dog', 'ev_gull', 'ev_siren_far', 'thunder', 'tune']) add(n);
    for (const a of ['i4', 'v8t', 'v8']) for (let j = 0; j < 4; j++) for (let l = 0; l < 2; l++) q.push(['eng', a, j, l]);
  }
  _runJobs(ms) {
    const t0 = performance.now();
    while (this._jobs.length && performance.now() - t0 < ms) {
      const j = this._jobs.shift();
      try { if (j[0] === 'eng') this._engBuild(j[1], j[2], j[3]); else { const arr = this._bank[j[1]]; if (!arr || !arr[j[2]]) this.buf(j[1], j[2]); } } catch (e) { /* skip a bad recipe */ }
    }
  }
  _tick() {
    if (!this.ready) return;
    const t = this.ctx.currentTime, p = !!G.paused && G.mode !== 'menu';
    if (p !== this._paused) { this._paused = p; this.world.gain.setTargetAtTime(p ? 0 : 1, t, 0.06); this.musOut.gain.setTargetAtTime(p ? 0 : 1, t, 0.06); this.scoreBus.gain.setTargetAtTime(p ? 0 : G.settings.music * 0.6, t, 0.1); }
    if (this._boost > 0) this._boost -= 0.016;
    if (!this._scoreWarm && t > 6 && this._jobs.length < 40) { this._scoreWarm = true; this.scoreP.ensure(); }
    this._runJobs(this._boost > 0 ? 14 : this.mobile ? 2.5 : 4);
  }

  // ---------------------------------------------------------------- playback primitives
  _src(b, rate = 1) { const s = this.ctx.createBufferSource(); s.buffer = b; if (rate !== 1) s.playbackRate.value = rate; this.nSrc++; s.onended = () => { this.nSrc--; try { s.disconnect(); } catch (e) { /* gone */ } }; return s; }
  // non-positional: player-owned sounds (bus defaults to own), optional pan and reverb send
  _own(name, vol = 1, o = {}) {
    if (!this.ready) return null; const b = typeof name === 'string' ? this.buf(name, o.k) : name; if (!b) return null;
    const c = this.ctx, t = c.currentTime + (o.delay || 0), s = this._src(b, (o.rate || 1) * (o.vary ? rand(1 - o.vary, 1 + o.vary) : 1)), g = c.createGain(); g.gain.value = vol; s.connect(g);
    let out = g; if (o.pan && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = o.pan; g.connect(p); out = p; }
    out.connect(o.bus || this.own); if (o.rev) { const sg = c.createGain(); sg.gain.value = o.rev; out.connect(sg); sg.connect(this.revIn); }
    s.start(t, o.offset || 0); if (o.dur) s.stop(t + o.dur); return s;
  }
  // positional one-shot with distance attenuation, air absorption and occlusion behind buildings
  _spot(name, x, y, z, vol = 1, o = {}) {
    if (!this.ready) return null; const L = this.L, dx = x - L.x, dy = y - L.y, dz = z - L.z, d = Math.hypot(dx, dy, dz);
    let g = vol * att(d, o.ref || 10, o.k || 1.4); if (g < 0.004) return null;
    const b = typeof name === 'string' ? this.buf(name, o.k2) : name; if (!b) return null;
    const c = this.ctx, t = c.currentTime + (o.delay || 0) + (o.sos ? d / SOS : 0);
    let cut = d > 25 ? 20000 / (1 + (d - 25) / 70) : 20000, occl = false;
    if (o.occl !== false && d > 6 && G.col && !(G.player && G.player.interior && x > 3000) && !G.col.lineOfSight(L.x, L.y, L.z, x, y, z)) { occl = true; cut = Math.min(cut, 950); g *= 0.55; }
    if (o.lp) cut = Math.min(cut, o.lp);
    const s = this._src(b, (o.rate || 1) * (o.vary ? rand(1 - o.vary, 1 + o.vary) : 1)), gn = c.createGain(); gn.gain.value = g; s.connect(gn); let head = gn;
    if (cut < 16000) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cut; f.Q.value = 0.6; gn.connect(f); head = f; }
    const p = this._panner(x, y, z, o.hrtf); head.connect(p); p.connect(o.bus || this.ext);
    if (o.rev) { const sg = c.createGain(); sg.gain.value = o.rev * (occl ? 1.3 : 1); p.connect(sg); sg.connect(this.revIn); }
    s.start(t, o.offset || 0); if (o.dur) s.stop(t + o.dur);
    return { s, g: gn, d, occl };
  }
  _panner(x, y, z, hrtf = false, c = this.ctx) {
    const p = c.createPanner(); p.panningModel = hrtf && !this.mobile ? 'HRTF' : 'equalpower'; p.distanceModel = 'linear'; p.rolloffFactor = 0; p.refDistance = 1; p.maxDistance = 100000;
    if (p.positionX) { p.positionX.value = x; p.positionY.value = y; p.positionZ.value = z; } else p.setPosition(x, y, z);
    return p;
  }
  _tgt(prm, v, t, k) { if (prm._v !== undefined && Math.abs(v - prm._v) <= Math.abs(prm._v) * 0.02) return; prm._v = v; prm.setTargetAtTime(v, t, k); }
  _moveP(p, x, y, z, t) { if (p.positionX) { p.positionX.setTargetAtTime(x, t, 0.03); p.positionY.setTargetAtTime(y, t, 0.03); p.positionZ.setTargetAtTime(z, t, 0.03); } else p.setPosition(x, y, z); }
  _listener(dt) {
    const cam = G.camera, L = this.L, l = this.ctx.listener, q = cam.quaternion, t = this.ctx.currentTime;
    const x = cam.position.x, y = cam.position.y, z = cam.position.z, k = dt > 0 ? 1 / dt : 0;
    const vx = (x - L.x) * k, vy = (y - L.y) * k, vz = (z - L.z) * k, jump = Math.abs(vx) + Math.abs(vz) > 200;
    L.vx = jump ? 0 : damp(L.vx, vx, 8, dt); L.vy = jump ? 0 : damp(L.vy, vy, 8, dt); L.vz = jump ? 0 : damp(L.vz, vz, 8, dt); L.x = x; L.y = y; L.z = z;
    const fx = -2 * (q.x * q.z + q.w * q.y), fy = -2 * (q.y * q.z - q.w * q.x), fz = -(1 - 2 * (q.x * q.x + q.y * q.y));
    const ux = 2 * (q.x * q.y - q.w * q.z), uy = 1 - 2 * (q.x * q.x + q.z * q.z), uz = 2 * (q.y * q.z + q.w * q.x);
    L.fx = fx; L.fz = fz;
    if (l.positionX) { l.positionX.setValueAtTime(x, t); l.positionY.setValueAtTime(y, t); l.positionZ.setValueAtTime(z, t); l.forwardX.setValueAtTime(fx, t); l.forwardY.setValueAtTime(fy, t); l.forwardZ.setValueAtTime(fz, t); l.upX.setValueAtTime(ux, t); l.upY.setValueAtTime(uy, t); l.upZ.setValueAtTime(uz, t); }
    else { l.setPosition(x, y, z); l.setOrientation(fx, fy, fz, ux, uy, uz); }
  }
  // doppler factor for a source moving at (vx, vz)
  _dop(x, z, vx, vz) { const L = this.L, dx = x - L.x, dz = z - L.z, d = Math.hypot(dx, dz) || 1, vr = ((vx - L.vx) * dx + (vz - L.vz) * dz) / d; return clamp(SOS / (SOS + vr), 0.78, 1.28); }

  // ---------------------------------------------------------------- public one-shots
  play(name, vol = 1, rate = 1) {
    if (!this.ready) return;
    if (UI.has(name) || !this._world(name, null, vol, rate)) { const k = this.ctx.createGain(); k.gain.value = vol; k.connect(this.ui); this._sfx(name, k, rate); }
  }
  playAt(name, x, y, z, vol = 1, rate = 1) {
    if (!this.ready) return;
    if (UI.has(name) || !this._world(name, [x, y, z], vol, rate)) { const d = this._dest(x, y, z, vol); if (d) this._sfx(name, d, rate); }
  }
  // world sounds from the bank. pos null = the player's own. Returns false for names it does not handle.
  _world(name, pos, vol, rate) {
    const P = G.player, own = !pos;
    const S = (n, v, o = {}) => (own ? this._own(n, v * vol, { rev: o.rev ?? 0.2, rate: rate * (o.rate || 1), vary: o.vary ?? 0.04, delay: o.delay, bus: o.bus }) : this._spot(n, pos[0], pos[1], pos[2], v * vol, { ref: o.ref || 8, k: o.k || 1.5, rev: o.rev ?? 0.25, rate: rate * (o.rate || 1), vary: o.vary ?? 0.05, delay: o.delay }));
    switch (name) {
      case 'door': {
        const car = P && (P.vehicle || (P.lastVehicle && Math.hypot(P.lastVehicle.x - P.x, P.lastVehicle.z - P.z) < 5 && !(vol === 0.6 && !P.vehicle)));
        if (car && !pos) { S('door_open', 0.5, { rev: 0.1 }); S('door_close', 0.9, { delay: 0.28, rev: 0.15 }); }
        else { S('door_bldg', 0.75, { rev: 0.3 }); const I = G.interiors && G.interiors.cur, k = I ? I.id : null; if (k === 'store' || k === 'diner' || k === 'clothes' || k === 'gunshop') S('shopbell', 0.35, { delay: 0.05, rev: 0.3 }); }
        return true;
      }
      case 'jump': S('cloth', 0.5); S(this._fsName(P ? P.x : 0, P ? P.z : 0), 0.45, { rate: 1.1 }); return true;
      case 'land': S('land', 0.9); S(this._fsName(P ? P.x : 0, P ? P.z : 0), 0.6); S('cloth', 0.35, { delay: 0.03 }); return true;
      case 'hurt': S('imp_flesh', 0.55); S('grunt', 0.6, { rate: 0.95 }); return true;
      case 'death': S('grunt', 0.8, { rate: 0.85 }); S('bodyfall', 1, { delay: 0.45 }); return true;
      case 'reload': S('reload_out', 0.8, { rev: 0.1 }); return true;
      case 'reloadEnd': S('reload_in', 0.9, { rev: 0.12 }); return true;
      case 'empty': S('dryfire', 0.9, { rev: 0.1 }); return true;
      case 'switch': S('cloth', 0.5); S('dryfire', 0.35, { rate: 0.7, delay: 0.05 }); return true;
      case 'whoosh': S('whoosh', 0.8, { vary: 0.12 }); return true;
      case 'whiz': this._own('whizz', vol * 0.9, { pan: rand(-0.7, 0.7), vary: 0.1, bus: this.ext }); if (Math.random() < 0.6) this._own('crack', vol * 0.6, { pan: rand(-0.5, 0.5), bus: this.ext }); return true;
      case 'punch': S(G.combat && G.combat.cur === 'knife' && own ? 'knife' : 'punch', 1, { vary: 0.08 }); return true;
      case 'batHit': S('bat', 1); return true;
      case 'bodyHit': S('punch', 0.9, { rate: 0.8 }); S('bodyfall', 0.8, { delay: 0.12 }); S('crunch', 0.25, { rate: 1.3 }); return true;
      case 'grunt': S('grunt', 0.8, { rate: rate > 1.2 ? 1.25 : 1, k2: rate > 1.2 ? 2 + (Math.random() < 0.5 ? 1 : 0) : (Math.random() < 0.5 ? 0 : 1) }); S('bodyfall', 0.9, { delay: rand(0.45, 0.75) }); return true;
      case 'thud': S('thump', 0.9); return true;
      case 'bump': S('thump', 0.9 * Math.min(1, vol * 1.5) / Math.max(vol, 0.01)); if (vol > 0.35) S('crunch', 0.5); return true;
      case 'crash': S('crash_body', 1, { ref: 14 }); S('crunch', 0.9, { ref: 14 }); if (vol > 0.5) S('glass_shatter', 0.6 * vol, { ref: 12, delay: 0.02 }); if (vol > 0.7) S('debris', 0.5, { delay: 0.15 }); return true;
      case 'metalCrash': S('crunch', 0.9, { rate: 0.8 }); S('imp_metal', 0.6, { rate: 0.5 }); S('thump', 0.6); return true;
      case 'metalHit': S('imp_metal', 0.8, { ref: 6, vary: 0.08 }); return true;
      case 'ricochet': S('ricochet', 0.8, { vary: 0.1 }); return true;
      case 'clink': S('casing', 0.8, { rate: 0.6, vary: 0.1 }); return true;
      case 'splash': S('imp_water', 1, { rate: 0.55, ref: 12 }); S('fs_water', 0.8, { rate: 0.7 }); S('imp_water', 0.5, { rate: 0.8, delay: 0.1 }); return true;
      case 'glass': S('glass_shatter', 0.9, { ref: 12 }); return true;
      case 'pass': case 'fail': this.sting(name); return true;
      default: return false;
    }
  }
  // the footstep sound set under a point
  _fsName(x, z, P = G.player) {
    if (P && P.interior) { const R = ROOM[P.interior.id]; return 'fs_' + (R ? R.floor : 'tile'); }
    for (let k = 0; k < platforms.length; k++) { const p = platforms[k]; if (x >= p.x0 && x <= p.x1 && z >= p.z0 && z <= p.z1) return x > 3000 ? 'fs_wood' : 'fs_wood'; }
    const s = surfaceAt(x, z), d = districtAt(x, z);
    if (d && d.id === 'BRIDGE' && s !== 0) return 'fs_metal';
    if (s === 4 || groundHeight(x, z) < WATER_Y - 0.15) return 'fs_water';
    return 'fs_' + SURF[s];
  }
  // o (optional): { rate: pitch of the whole report (heavier calibres lower), supp: suppressed (quiet, dull, no far echo) }
  gun(kind, x, y, z, vol = 1, o = null) {
    if (!this.ready) return;
    kind = { pistol: 1, smg: 1, shotgun: 1, rifle: 1 }[kind] ? kind : 'pistol';
    const P = G.player, L = this.L, d = Math.hypot(x - L.x, y - L.y, z - L.z), own = P && Math.hypot(x - P.x, z - P.z) < 2.5;
    const rate = (o && o.rate) || 1, supp = !!(o && o.supp), pump = kind === 'shotgun' && rate > 0.8 && rate < 1.2;
    if (d < 80 && !supp) this._combatT = G.time;
    const wet = this._wet ?? 0.4, farW = own || supp ? 0 : smooth(25, 140, d), nearW = 1 - smooth(supp ? 20 : 70, supp ? 60 : 260, d);
    if (own) {
      if (supp) { this._own('gun_' + kind, vol * 0.3, { rev: 0.25, vary: 0.04, bus: this.own, rate: rate * 0.62 }); this._own('crack', 0.12, { rate: 0.7, vary: 0.1 }); this._own('dryfire', 0.5, { rate: 0.8, delay: 0.01 }); }
      else this._own('gun_' + kind, vol * 0.95, { rev: 1.1, vary: 0.035, bus: this.own, rate });
      if (kind !== 'shotgun') this._own('casing', 0.22, { delay: rand(0.28, 0.5), vary: 0.1, pan: rand(0.1, 0.4) });
      else if (pump) { this._own('mech_shotgun', 0.55, { delay: 0.32, rev: 0.2 }); this._own('casing_shell', 0.25, { delay: 0.75, pan: 0.3 }); }
    } else {
      if (nearW > 0.01) this._spot('gun_' + kind, x, y, z, vol * (supp ? 0.28 : 1.15) * nearW, { ref: supp ? 6 : 16, k: 1.25, rev: supp ? 0.3 : 0.9, vary: 0.04, sos: true, rate: supp ? rate * 0.62 : rate, lp: supp ? 1500 : 0 });
      if (farW > 0.01) this._spot('gunfar_' + kind, x, y, z, vol * 1.1 * farW, { ref: 45, k: 1.0, rev: 0.4 + wet * 0.4, occl: false, vary: 0.05, sos: true, rate });
      if (pump && d < 25) this._spot('mech_shotgun', x, y, z, 0.4, { ref: 4, delay: 0.32 });
    }
  }
  explosion(x, y, z) {
    if (!this.ready) return;
    const L = this.L, d = Math.hypot(x - L.x, y - L.y, z - L.z); this._combatT = G.time + 3;
    const farW = smooth(60, 260, d);
    if (farW < 0.99) this._spot('explosion', x, y, z, 1.6 * (1 - farW), { ref: 30, k: 1.1, rev: 0.7, occl: false, vary: 0.05, sos: true });
    if (farW > 0.01) this._spot('exp_far', x, y, z, 1.6 * farW, { ref: 90, k: 0.9, rev: 0.4, occl: false, sos: true });
    if (d < 120) this._spot('debris', x, y, z, 0.8, { ref: 12, delay: 0.25, rev: 0.3, sos: true });
  }
  thunder(delay = 0.5) {
    if (!this.ready) return; const P = G.player, close = Math.random() < 0.3, inside = P && P.interior;
    const c = this.ctx, s = this._src(this.buf('thunder', close ? 0 : 1 + Math.floor(Math.random() * 2)), rand(0.85, 1.1)), g = c.createGain(); g.gain.value = (close ? 0.8 : 0.6) * (inside ? 0.4 : 1); s.connect(g);
    let out = g; if (c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = rand(-0.6, 0.6); g.connect(p); out = p; }
    if (inside) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 400; out.connect(f); out = f; }
    out.connect(this.amb); s.start(c.currentTime + delay);
  }
  // legacy footstep entry point (player.js). Steps follow the walk cycle in _foley when the animation exposes it.
  step(surface, vol = 0.3, wade = false) {
    if (!this.ready || G.time - this._phaseT < 0.5) return;
    const P = G.player, n = wade ? 'fs_water' : P ? this._fsName(P.x, P.z) : 'fs_' + (SURF[surface] || 'concrete');
    this._own(n, vol * 1.3, { k: Math.floor(Math.random() * 4) + (vol > 0.4 ? 4 : 0), rev: 0.2, vary: 0.05, pan: (this._fsk++ % 2 ? 0.08 : -0.08) });
  }
  horn(v) {
    if (!this.ready || !v || !v.s) return;
    const P = G.player, type = HORN_OF[v.s.cls] || (v.s.kind === 'bike' ? 'bike' : v.mass > 4 ? 'truck' : 'sedan'), rate = 1 + ((v.id || 0) % 5 - 2) * 0.02;
    if (P && P.vehicle === v) { this._hornUntil = this.ctx.currentTime + 0.32; this._hornType = type; return; }
    const dur = rand(0.22, 0.6), r = this._spot('horn_' + type, v.x, v.y + 1, v.z, 0.6, { ref: 14, k: 1.3, rev: 0.4, rate, dur: dur + 0.02, offset: Math.random() * 0.4 });
    if (r) { const t = this.ctx.currentTime, gv = r.g.gain.value, p = r.g.gain; p.setValueAtTime(0, t); p.linearRampToValueAtTime(gv, t + 0.012); p.setValueAtTime(gv, t + dur - 0.03); p.linearRampToValueAtTime(0, t + dur); }
  }
  heli(x, y, z) { this._heli = { x, y, z, t: G.time }; }
  // bullet hitting something: kind world | flesh | metal | glass | wood | water | veh
  impact(kind, x, y, z, vol = 1) {
    if (!this.ready || !kind || kind === 'veh') return;
    let n = kind;
    if (kind === 'world') {
      const gh = groundHeight(x, z);
      if (y - gh < 0.3) { const s = surfaceAt(x, z); n = s === 4 ? 'water' : s === 2 || s === 3 ? 'dirt' : 'concrete'; }
      else { const d = districtAt(x, z), id = d ? d.id : ''; n = (id === 'DOCKS' || id === 'IRONSIDE') && Math.random() < 0.45 ? 'metal' : G.player && G.player.interior && Math.random() < 0.3 ? 'wood' : 'concrete'; }
    }
    const r = this._spot('imp_' + n, x, y, z, vol * 0.85, { ref: 7, k: 1.5, rev: 0.35, vary: 0.08 });
    if (r && (n === 'concrete' || n === 'metal') && Math.random() < 0.08) this._spot('ricochet', x, y, z, 0.5, { ref: 8, delay: 0.01, vary: 0.1 });
  }
  // an NPC shot passing the player: supersonic crack and whizz along the path, then the impact
  bulletPass(sx, sy, sz, ex, ey, ez) {
    if (!this.ready) return; const P = G.player; if (!P) return;
    const hx = P.x, hy = P.y + 1.5, hz = P.z, dx = ex - sx, dy = ey - sy, dz = ez - sz, l2 = dx * dx + dy * dy + dz * dz || 1;
    const u = clamp(((hx - sx) * dx + (hy - sy) * dy + (hz - sz) * dz) / l2, 0, 1.2), px = sx + dx * u, py = sy + dy * u, pz = sz + dz * u, miss = Math.hypot(px - hx, py - hy, pz - hz);
    if (miss < 5) { const v = clamp(1.2 - miss / 5, 0.2, 1); this._spot('crack', px, py, pz, v * 0.9, { ref: 3, k: 1.2, occl: false, rev: 0.4 }); this._spot('whizz', px, py, pz, v * 0.8, { ref: 3, occl: false, vary: 0.12, delay: 0.004 }); }
    // where the round lands: the first wall along its path, else the ground
    const l = Math.sqrt(l2), ux = dx / l, uy = dy / l, uz = dz / l, h = G.col && G.col.raycast(sx, sy, sz, ux, uy, uz, l + 40);
    if (h) this.impact('world', sx + ux * h.t, sy + uy * h.t, sz + uz * h.t, 0.7);
    else if (uy < -0.01) { const tg = (groundHeight(ex, ez) - sy) / uy; if (tg > 0 && tg < l + 40) this.impact('world', sx + ux * tg, groundHeight(sx + ux * tg, sz + uz * tg), sz + uz * tg, 0.7); }
  }
  // vehicle scraping a wall (vehicles.js _bounce): speed along the wall in m/s
  scrape(v, speed) { if (this.pv && v && v === (G.player && G.player.vehicle)) { this.pv.scrT = G.time; this.pv.scrA = Math.max(this.pv.scrA || 0, clamp(speed / 14, 0, 1)); } }
  sting(kind = 'low') {
    if (!this.ready) return; const t = this.ctx.currentTime; if (t - this._stingT < 0.4) return; this._stingT = t;
    try { playSting(this, kind, this.stingBus); } catch (e) { /* audio is optional */ }
  }

  // ---------------------------------------------------------------- legacy one-shot synth (UI and jingles)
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
    const L = this.L, d = Math.hypot(x - L.x, y - L.y, z - L.z), g = vol / (1 + (d / ref) * (d / ref)); if (g < 0.006) return null;
    const c = this.ctx, gn = c.createGain(); gn.gain.value = g; const p = this._panner(x, y, z); gn.connect(p); p.connect(this.ext); return gn;
  }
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
      case 'save': T(0.1, 'sine', 660, 660, 0.14); T(0.1, 'sine', 880, 880, 0.14, 0.004, 0.09); T(0.25, 'sine', 1320, 1320, 0.14, 0.004, 0.18); break;
      case 'busted': N(0.06, 'highpass', 3000, 3000, 0.4); N(0.06, 'highpass', 3000, 3000, 0.4, 1, 'white', 0.14); T(0.5, 'square', 196, 196, 0.1, 0.01, 0.3); break;
      case 'camera': N(0.03, 'highpass', 4000, 4000, 0.4); N(0.04, 'highpass', 3000, 3000, 0.4, 1, 'white', 0.09); break;
      case 'phone': for (let i = 0; i < 2; i++) { T(0.35, 'sine', 480, 480, 0.12, 0.01, i * 0.6); T(0.35, 'sine', 440, 440, 0.12, 0.01, i * 0.6); } break;
      case 'register': T(0.06, 'square', 1800, 1800, 0.1); N(0.2, 'bandpass', 3000, 1500, 0.3, 2, 'white', 0.05); T(0.3, 'triangle', 2093, 2093, 0.16, 0.004, 0.12); break;
      case 'spray': N(0.9, 'highpass', 3500, 5000, 0.4, 0.7); break;
      case 'repair': for (let i = 0; i < 4; i++) { N(0.05, 'bandpass', 2400, 1600, 0.5, 4, 'white', i * 0.16); T(0.06, 'triangle', 700, 500, 0.2, 0.002, i * 0.16); } break;
      case 'drink': for (let i = 0; i < 3; i++) T(0.08, 'sine', 300 + i * 60, 500 + i * 60, 0.14, 0.01, i * 0.16); break;
      case 'tick': T(0.03, 'square', 1500, 1500, 0.1); break;
      case 'whistle': T(0.13, 'sine', 1900, 2900, 0.16, 0.012); N(0.13, 'bandpass', 2600, 3200, 0.05, 6); T(0.3, 'sine', 2500, 3500, 0.2, 0.02, 0.17); T(0.1, 'sine', 3500, 2300, 0.12, 0.006, 0.44); N(0.36, 'bandpass', 3000, 3400, 0.06, 6, 'white', 0.17); break; // hailing a cab (game/taxi.js)
      case 'checkpoint': T(0.1, 'triangle', 880, 880, 0.2); T(0.2, 'triangle', 1320, 1320, 0.2, 0.004, 0.08); break;
      case 'stunt': [0, 4, 7, 12].forEach((n, i) => T(0.2, 'square', midi(64 + n), midi(64 + n), 0.1, 0.004, i * 0.07)); break;
      default: break;
    }
  }

  // ---------------------------------------------------------------- per frame
  update(dt) {
    if (!this.ready) return;
    const t = this.ctx.currentTime, P = G.player, sky = G.sky;
    this._listener(dt);
    const inside = !!P.interior, paused = G.paused || G.mode === 'menu', v = P.vehicle;
    const st = this._st || (this._st = {});
    st.t = t; st.dt = dt; st.inside = inside; st.paused = paused; st.v = v; st.closed = !!(v && v.s.kind !== 'bike');
    st.night = sky ? sky.night : 0; st.rain = sky && sky.w ? sky.w.rain : 0; st.wet = sky ? sky.wetness || 0 : 0; st.dark = sky && sky.w ? sky.w.dark || 0 : 0;
    const dist = inside ? null : districtAt(this.L.x, this.L.z); st.did = dist ? dist.id : '';
    // dialogue ducks music, ambience and the world a little
    const talk = G.voice && G.voice.speaking; this.duck = damp(this.duck, talk ? 0.38 : 1, 6, dt);
    const dk = 0.6 + 0.4 * this.duck;
    this.sfx.gain.setTargetAtTime(G.settings.sfx * (0.8 + 0.2 * this.duck), t, 0.08);
    this.amb.gain.setTargetAtTime(G.settings.sfx * 0.56 * dk * (st.closed ? 0.7 : 1), t, 0.2);
    this._tgt(this.extLP.frequency, st.closed && !paused ? 2600 : 20000, t, 0.15);
    this._tgt(this.ambLP.frequency, st.closed && !paused ? 1500 : 20000, t, 0.2);
    this._vehicle(st);
    this._traffic(st);
    this._sirens(st);
    this._heliUpdate(st);
    this._ambience(st);
    this._foley(st);
    this._envUpdate(st);
    this._score(st);
    this._music(dt);
  }

  // ---------------------------------------------------------------- the player's vehicle
  _vehicle(st) {
    const t = st.t, dt = st.dt, P = G.player, pv = this.pv;
    const v = st.v && !st.paused && !st.v.dead ? st.v : null;
    if (v !== pv.v) this._attach(v, t);
    if (!v) { if (pv.tyres) for (const k in pv.tyres) pv.tyres[k].set(0, t, 0.1); return; }
    const s = v.s, E = ENGINES[pv.arch], frac = clamp(((v.rpm || 0.2) - 0.18) / 0.82, 0, 1.3);
    // throttle -> engine load (reversing counts, braking does not)
    const thr = v.engineOn ? (v.throttle || 0) : 0, fwd = (v.vf ?? v.speed) > 0.5, loadIn = thr > 0.05 ? thr : thr < -0.05 && !fwd ? -thr : 0;
    pv.load = damp(pv.load, loadIn, loadIn > pv.load ? 14 : 9, dt);
    // gear changes: a short torque cut on upshifts, a blip on downshifts
    const gear = v.gear || 1;
    if (gear > pv.gear && pv.load > 0.5) { pv.cutT = 0.13; if (E.turbo && pv.boost > 0.45) { this._own('bov', 0.22 * pv.boost, { k: Math.random() < 0.5 ? 0 : 1, bus: this.veh }); pv.boost *= 0.3; } }
    if (gear < pv.gear && v.speed > 4) pv.blip = 0.18;
    pv.gear = gear; pv.cutT -= dt; pv.blip = Math.max(0, pv.blip - dt * 0.8);
    let load = pv.cutT > 0 ? 0 : pv.load;
    let rpm = E.idle + (E.red - E.idle) * Math.pow(Math.min(frac, 1.08), 1.05) + pv.blip * (E.red - E.idle);
    pv.flare = Math.max(0, pv.flare - dt * 0.9); rpm += pv.flare * (E.red - E.idle) * 0.35;
    // rev limiter bounce when pinned against the redline
    if (frac > 0.985 && thr > 0.8) { const ph = (t * 14) % 1; if (ph < 0.42) { load = 0; rpm *= 0.965; } }
    if (!v.engineOn) { rpm = 0; load = 0; }
    // lift-off crackle for V8 / flat-six / V10, and an air brake for the big diesels
    if ((pv.arch === 'v8' || pv.arch === 'f6' || pv.arch === 'v10') && pv.lastThr > 0.6 && thr < 0.1 && frac > 0.45) { const n = 3 + Math.floor(Math.random() * 5); for (let i = 0; i < n; i++) this._own(Math.random() < 0.12 ? 'bang' : 'pop', rand(0.1, 0.28), { delay: rand(0.05, 0.9), vary: 0.15, bus: this.veh, pan: rand(-0.2, 0.2) }); }
    if (pv.arch === 'v8' && load < 0.1 && frac > 0.35 && Math.random() < dt * 3) this._own('pop', rand(0.05, 0.12), { vary: 0.2, bus: this.veh });
    if ((pv.arch === 'bigd' || pv.arch === 'dsl') && pv.lastSpd > 2.5 && v.speed < 0.6 && t - (pv.airT || 0) > 6) { pv.airT = t; this._own('airbrake', 0.25, { bus: this.veh, rev: 0.2 }); }
    pv.lastThr = thr; pv.lastSpd = v.speed;
    const talk = 0.75 + 0.25 * this.duck;
    if (pv.voice) pv.voice.set(t, Math.max(rpm, 1), load, (v.engineOn ? 0.5 : 0) * talk * (pv.startT > t ? 0 : 1), 1, 0.025);
    // turbo spool and whistle
    if (pv.turbo) { const tg = load * clamp(frac * 1.2, 0, 1); pv.boost = damp(pv.boost, tg, tg > pv.boost ? 1.6 : 4, dt); pv.turbo.o.frequency.setTargetAtTime(2400 + 6200 * pv.boost, t, 0.05); pv.turbo.g.gain.setTargetAtTime(pv.boost * pv.boost * 0.035 * talk, t, 0.05); }
    // tyres: rolling noise by surface, squeal by slip, skid under braking, wet hiss, wind
    const T = pv.tyres, spd = v.speed, ground = v.onGround !== false && !v.inWater, surf = surfaceAt(v.x, v.z), road = surf <= 1, roll = clamp(spd / 30, 0, 1.3), bike = s.kind === 'bike' ? 0.6 : 1;
    const scr = ground ? clamp(v.screech || 0, 0, 1) : 0, brakingStraight = v.braking && Math.abs(v.vl || 0) < 2.2;
    T.road.set(ground && road ? 0.13 * Math.pow(roll, 1.2) * bike : 0, t, 0.08, 0.75 + spd / 70);
    T.gravel.set(ground && surf === 2 ? (0.24 * roll + scr * 0.3) * bike : 0, t, 0.08, 0.8 + spd / 60);
    T.grass.set(ground && surf === 3 ? (0.2 * roll + scr * 0.25) * bike : 0, t, 0.08, 0.8 + spd / 60);
    T.wet.set(ground && road ? st.wet * 0.18 * roll : 0, t, 0.1, 0.9 + spd / 80);
    T.squeal.set(road ? scr * 0.34 * (brakingStraight ? 0.3 : 1) * clamp(spd / 3, 0, 1) : 0, t, 0.04, 0.92 + clamp(v.slip || 0, 0, 12) * 0.012);
    T.skid.set(road ? scr * 0.36 * (brakingStraight ? 1 : 0.25) * clamp(spd / 3, 0, 1) : 0, t, 0.04, 0.9 + spd / 120);
    T.wind.set(clamp(Math.pow(spd / 40, 2) * 0.16 * (bike < 1 ? 1.7 : 1) * (st.closed ? 0.55 : 1), 0, 0.35), t, 0.2, 0.85 + spd / 100);
    const scrA = G.time - (pv.scrT || -9) < 0.15 ? pv.scrA : 0; pv.scrA = (pv.scrA || 0) * Math.exp(-dt * 6); T.scrape.set(scrA * 0.45, t, 0.03, 0.8 + spd / 50);
    // kerbs and potholes: a sudden change of vertical speed while on the ground
    const vy = dt > 0 ? (v.y - pv.lastY) / dt : 0, jolt = Math.abs(vy - pv.lastVy);
    if (ground && pv.wasGround && jolt > 1.4 && spd > 3 && t - pv.thumpT > 0.2) { pv.thumpT = t; this._own('thump', clamp(jolt / 5, 0.15, 0.8), { vary: 0.06, bus: this.veh, rev: 0.1 }); }
    pv.lastY = v.y; pv.lastVy = vy; pv.wasGround = ground;
    // expansion joints on the bridge deck
    if (st.did === 'BRIDGE' && ground && spd > 5) { pv.jointD = (pv.jointD || 0) + spd * dt; if (pv.jointD > 14) { pv.jointD = 0; this._own('joint', clamp(spd / 30, 0.2, 0.7), { rate: clamp(0.8 + spd / 60, 0.8, 1.6), bus: this.veh }); } }
    // the player's horn: sustained while held
    const hornOn = this._hornUntil > t;
    if (hornOn && !pv.horn) { const c = this.ctx, b = this.buf('horn_' + (this._hornType || 'sedan')); if (b) { const s2 = this._src(b), g = c.createGain(); s2.loop = true; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.42, t + 0.015); s2.connect(g); g.connect(this.veh); const sg = c.createGain(); sg.gain.value = 0.3; g.connect(sg); sg.connect(this.revIn); s2.start(t); pv.horn = { s: s2, g }; } }
    else if (!hornOn && pv.horn) { const h = pv.horn; h.g.gain.setTargetAtTime(0, t, 0.02); h.s.stop(t + 0.15); pv.horn = null; }
  }
  _attach(v, t) {
    const pv = this.pv;
    if (pv.voice) { pv.voice.stop(t); pv.voice = null; }
    if (pv.turbo) { const tb = pv.turbo; tb.g.gain.setTargetAtTime(0, t, 0.05); tb.o.stop(t + 0.3); this.nLoop--; pv.turbo = null; }
    if (pv.horn) { pv.horn.s.stop(t + 0.05); pv.horn = null; }
    if (pv.tyres) for (const k in pv.tyres) pv.tyres[k].set(0, t, 0.1);
    pv.v = v; if (!v) return;
    const c = this.ctx, arch = pv.arch = archOf(v.s);
    pv.voice = new EngineVoice(this, this.veh, arch);
    if (!pv.voice.L.some((L) => L.src)) { this._engBuild(arch, 0, 0); this._engBuild(arch, 1, 1); pv.voice._fill(t); }
    pv.load = 0; pv.gear = v.gear || 1; pv.cutT = 0; pv.blip = 0; pv.boost = 0; pv.lastThr = 0; pv.lastSpd = v.speed; pv.lastY = v.y; pv.lastVy = 0; pv.thumpT = 0; pv.wasGround = true; pv.flare = 0; pv.startT = 0;
    if (v.speed < 1 && v.engineOn) { this._own('starter', 0.35, { rate: v.s.kind === 'bike' ? 1.35 : pv.arch === 'bigd' ? 0.75 : 1, bus: this.veh }); pv.startT = t + (v.s.kind === 'bike' ? 0.4 : 0.58); pv.flare = 1; }
    if (ENGINES[arch].turbo) { const o = c.createOscillator(), g = c.createGain(); o.type = 'sine'; o.frequency.value = 2400; g.gain.value = 0; o.connect(g); g.connect(this.veh); o.start(t); this.nLoop++; pv.turbo = { o, g }; }
    if (!pv.tyres) pv.tyres = { road: new Loop(this, 'roll_road', this.veh), gravel: new Loop(this, 'roll_gravel', this.veh), grass: new Loop(this, 'roll_grass', this.veh), wet: new Loop(this, 'wet_hiss', this.veh), squeal: new Loop(this, 'tyre_squeal', this.veh), skid: new Loop(this, 'tyre_skid', this.veh), wind: new Loop(this, 'wind_drive', this.veh), scrape: new Loop(this, 'scrape', this.veh) };
  }

  // ---------------------------------------------------------------- traffic engines with doppler
  _traffic(st) {
    const t = st.t, L = this.L, pvv = st.v, N = this.mobile ? 3 : 4;
    const cand = this._cand || (this._cand = []); cand.length = 0;
    if (!st.inside && !st.paused) for (const o of G.vehicles.list) { if (o === pvv || o.dead || !o.engineOn || (o.parked && !o.driver) || !o.awake && o.speed < 0.1 || !o.s) continue; const d = Math.hypot(o.x - L.x, o.z - L.z); if (d < 75 && (o.speed > 0.5 || d < 28)) cand.push([d, o]); }
    cand.sort((a, b) => a[0] - b[0]);
    const keep = new Set(); for (let i = 0; i < Math.min(cand.length, N + 2); i++) keep.add(cand[i][1]);
    for (const tv of this.traffic) if (tv.v && !keep.has(tv.v)) { tv.voice.stop(t, 0.25); tv.roll.set(0, t, 0.1); tv.v = null; }
    for (let i = 0; i < Math.min(cand.length, N); i++) {
      const o = cand[i][1]; if (this.traffic.some((x) => x.v === o)) continue;
      let tv = this.traffic.find((x) => !x.v);
      if (!tv) { if (this.traffic.length >= N) continue; const c = this.ctx, lp = c.createBiquadFilter(), p = this._panner(o.x, o.y + 0.7, o.z), mixG = c.createGain(); lp.type = 'lowpass'; lp.frequency.value = 18000; mixG.connect(lp); lp.connect(p); p.connect(this.ext); tv = { v: null, lp, p, mix: mixG, voice: null, roll: new Loop(this, 'roll_road', mixG), losT: 0, occl: 0 }; this.traffic.push(tv); }
      tv.v = o; tv.voice = new EngineVoice(this, tv.mix, archOf(o.s), [[0, 0], [2, 1]]); tv.losT = 0;
    }
    for (const tv of this.traffic) {
      if (!tv.v) { tv.roll.set(0, t, 0.1); continue; }
      const o = tv.v, d = Math.hypot(o.x - L.x, o.z - L.z);
      const E = ENGINES[tv.voice.arch], frac = clamp(((o.rpm || 0.2) - 0.18) / 0.82, 0, 1), rpm = E.idle + (E.red - E.idle) * frac * 0.85, load = clamp(Math.abs(o.throttle || 0), 0, 1);
      const dop = this._dop(o.x, o.z, o.vx || 0, o.vz || 0);
      if ((tv.losT -= st.dt) <= 0) { tv.losT = 0.3; tv.occl = d > 8 && G.col && !G.col.lineOfSight(L.x, L.y, L.z, o.x, o.y + 1, o.z) ? 1 : 0; }
      const big = o.mass > 4 ? 1.3 : o.s.kind === 'bike' ? 1.1 : 1, g = att(d, 7, 1.7) * big * (tv.occl ? 0.55 : 1);
      tv.voice.set(t, rpm, load, g * 0.6, dop, 0.06);
      tv.roll.set(g * clamp(o.speed / 25, 0, 1.2) * 0.5, t, 0.1, clamp((0.8 + o.speed / 60) * dop, 0.5, 2));
      this._tgt(tv.lp.frequency, Math.min(tv.occl ? 900 : 20000, d > 20 ? 20000 / (1 + (d - 20) / 50) : 20000), t, 0.1);
      this._moveP(tv.p, o.x, o.y + 0.7, o.z, t);
    }
    // the loudest screeching car nearby
    let sq = null, sb = 0; if (!st.inside && !st.paused) for (const o of G.vehicles.list) { if (o === pvv || !(o.screech > 0.2) || !o.onGround) continue; const d = Math.hypot(o.x - L.x, o.z - L.z); if (d > 60) continue; const s = o.screech * att(d, 10, 1.5); if (s > sb) { sb = s; sq = o; } }
    if (!this.npcSq) { const c = this.ctx, p = this._panner(0, 0, 0), g = c.createGain(); g.connect(p); p.connect(this.ext); this.npcSq = { p, loop: new Loop(this, 'tyre_squeal', g) }; }
    if (sq) this._moveP(this.npcSq.p, sq.x, sq.y + 0.3, sq.z, t);
    this.npcSq.loop.set(sq ? clamp(sb * 0.45, 0, 0.4) : 0, t, 0.05, sq ? 0.9 + (sq.slip || 0) * 0.01 : 0);
  }

  // ---------------------------------------------------------------- sirens: wail / yelp / hi-lo, positional with doppler
  _sirens(st) {
    const t = st.t, L = this.L, list = this._sl || (this._sl = []); list.length = 0;
    if (!st.paused) for (const o of G.vehicles.list) { if (!o.siren || o.dead) continue; const d = Math.hypot(o.x - L.x, o.z - L.z); if (d < 260) list.push([d, o]); }
    list.sort((a, b) => a[0] - b[0]); if (list.length > 2) list.length = 2;
    for (let i = 0; i < 2; i++) {
      let S = this.sirens[i]; const e = list[i];
      if (!e) { if (S) S.g.gain.setTargetAtTime(0, t, 0.15); continue; }
      if (!S) S = this.sirens[i] = this._mkSiren(this.ctx, this.ext);
      const [d, o] = e, ped = (o.s && o.s.cls === 'Emergency'), near = Math.hypot(o.x - G.player.x, o.z - G.player.z) < 40;
      const mode = ped ? 'hilo' : near && ((G.time * 0.21 + o.id * 0.37) % 1) < 0.65 ? 'yelp' : ((G.time / 11 + o.id * 0.5) % 1) < 0.15 ? 'phaser' : 'wail';
      if (mode !== S.mode) this._sirenMode(S, mode, t);
      const dop = this._dop(o.x, o.z, o.vx || 0, o.vz || 0); S.o.detune.setTargetAtTime(1200 * Math.log2(dop), t, 0.05);
      if ((S.losT -= st.dt) <= 0) { S.losT = 0.3; S.occl = d > 10 && G.col && !G.col.lineOfSight(L.x, L.y, L.z, o.x, o.y + 1.6, o.z); }
      S.g.gain.setTargetAtTime(clamp(0.5 * att(d, 22, 1.25), 0, 0.42) * (st.inside ? 0.2 : 1) * (S.occl ? 0.6 : 1), t, 0.08);
      this._tgt(S.lp.frequency, S.occl ? 1100 : d > 40 ? 20000 / (1 + (d - 40) / 60) : 20000, t, 0.1);
      this._moveP(S.p, o.x, o.y + 1.7, o.z, t);
    }
  }
  _sirenMode(S, mode, t) { S.mode = mode; const M = { wail: ['sine', 0.21, 1080, 440], yelp: ['sawtooth', 3.3, 1080, 420], hilo: ['square', 0.85, 800, 160], phaser: ['sawtooth', 11, 1080, 330] }[mode]; S.lfo.type = M[0]; S.lfo.frequency.setValueAtTime(M[1], t); S.o.frequency.setTargetAtTime(M[2], t, 0.02); S.lg.gain.setTargetAtTime(M[3], t, 0.02); }
  _mkSiren(c, dest) {
    const t = c.currentTime, o = c.createOscillator(), lfo = c.createOscillator(), lg = c.createGain(), ws = c.createWaveShaper(), bp = c.createBiquadFilter(), hp = c.createBiquadFilter(), g = c.createGain(), lp = c.createBiquadFilter(), p = this._panner(0, 0, 0, true, c);
    o.type = 'sawtooth'; o.frequency.value = 1080; lfo.frequency.value = 0.21; lg.gain.value = 440; lfo.connect(lg); lg.connect(o.frequency);
    const n = 512, cv = new Float32Array(n); for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; cv[i] = Math.tanh(x * 3); } ws.curve = cv;
    bp.type = 'bandpass'; bp.frequency.value = 1500; bp.Q.value = 0.8; hp.type = 'highpass'; hp.frequency.value = 450; lp.type = 'lowpass'; lp.frequency.value = 20000; g.gain.value = 0;
    o.connect(ws); ws.connect(bp); bp.connect(hp); hp.connect(g); g.connect(lp); lp.connect(p); p.connect(dest); if (c === this.ctx) { const sg = c.createGain(); sg.gain.value = 0.35; p.connect(sg); sg.connect(this.revIn); this.nLoop += 2; }
    o.start(t); lfo.start(t);
    return { o, lfo, lg, g, lp, p, mode: null, losT: 0, occl: false };
  }
  _heliUpdate(st) {
    const H = this._heli, t = st.t, on = H && G.time - H.t < 0.3 && !st.paused;
    if (!this.heliV) { if (!on) return; const c = this.ctx, g = c.createGain(), lp = c.createBiquadFilter(), p = this._panner(H.x, H.y, H.z, true); lp.type = 'lowpass'; lp.frequency.value = 20000; g.connect(lp); lp.connect(p); p.connect(this.ext); this.heliV = { loop: new Loop(this, 'rotor', g), lp, p, lx: H.x, lz: H.z }; }
    const V = this.heliV; if (!on) { V.loop.set(0, t, 0.3); return; }
    const L = this.L, d = Math.hypot(H.x - L.x, H.y - L.y, H.z - L.z), k = st.dt > 0 ? 1 / st.dt : 0, dop = this._dop(H.x, H.z, (H.x - V.lx) * k, (H.z - V.lz) * k); V.lx = H.x; V.lz = H.z;
    V.loop.set(clamp(0.9 * att(d, 30, 1.2), 0, 0.6) * (st.inside ? 0.25 : 1), t, 0.1, clamp(dop, 0.85, 1.15));
    this._tgt(V.lp.frequency, d > 60 ? 20000 / (1 + (d - 60) / 80) : 20000, t, 0.2); this._moveP(V.p, H.x, H.y, H.z, t);
  }

  // ---------------------------------------------------------------- ambience
  // target bed levels for a listening state (pure; also used by the automated checks)
  ambTargets(st, L = this.L) {
    const T = {}; for (const b of BEDS) T[b] = 0;
    if (st.paused) return T;
    if (st.inside) { const R = ROOM[G.player.interior.id] || { beds: { room: 0.5 } }; for (const k in R.beds) T[k] = R.beds[k]; T.rainroof = st.rain * 0.2; return T; }
    const A = AMB[st.did] || { traffic: 0.3 }, night = st.night, day = 1 - night;
    // traffic wash follows the cars actually around, crowd murmur the people
    let cars = 0, peds = 0; if (G.vehicles) for (const o of G.vehicles.list) if (o.speed > 2 && Math.abs(o.x - L.x) < 150 && Math.abs(o.z - L.z) < 150) cars++;
    if (G.peds) for (const p of G.peds.list) if (!p.vehicle && !p.dead && Math.abs(p.x - L.x) < 40 && Math.abs(p.z - L.z) < 40) peds++;
    T.traffic = (A.traffic || 0) * (0.45 + 0.55 * clamp(cars / 10, 0, 1)) * (1 - 0.35 * night) * 0.55;
    T.crowd = (A.crowd || 0) * clamp(peds / 8, 0.15, 1) * (st.did === 'AZURE' ? 0.5 + 0.5 * night : 1 - 0.6 * night) * 0.5;
    T.birds = (A.birds || 0) * day * (1 - st.rain) * 0.5;
    T.crickets = (A.crickets || 0.15) * smooth(0.5, 0.9, night) * (st.rain < 0.1 ? 1 : 0) * 0.4;
    const coast = clamp(1 - Math.min(Math.abs(L.x + 60), Math.abs(L.z - 1960), Math.abs(L.x - 2080)) / 130, 0, 1);
    T.waves = Math.max(A.waves || 0, clamp(1 - Math.abs(L.x + 45) / 110, 0, 1)) * (L.z < 1950 ? 1 : 0.5) * 0.3;
    const quay = clamp(1 - Math.min(Math.abs(L.x - 2015), Math.abs(L.z - 1915) + (L.x < 0 ? 999 : 0)) / 90, 0, 1);
    T.harbor = Math.max((A.harbor || 0) * 0.5, quay * 0.4, coast * 0.1) * 0.8;
    T.industrial = (A.industrial || 0) * 0.45;
    T.wind = ((A.wind || 0.1) * 0.35 + st.dark * 0.15 + st.rain * 0.08) * 0.8;
    T.rain = st.rain * (st.closed ? 0.12 : 0.32); T.rainroof = st.closed ? st.rain * 0.4 : 0;
    return T;
  }
  _ambience(st) {
    const t = st.t, T = this.ambTargets(st);
    for (const b of BEDS) this.beds[b].set(T[b] * (b === 'rain' || b === 'rainroof' ? 1 : 1), t, b === 'rain' || b === 'rainroof' ? 0.6 : 1.2);
    if (st.paused) return;
    // ambient events around the listener
    const L = this.L;
    if (st.inside) {
      const R = ROOM[G.player.interior.id]; if (!R) return; const I = G.player.interior;
      R.ev.forEach((e, i) => {
        if (this.roomEvT[i] == null || this._roomK !== I.id) { this.roomEvT[i] = rand(e[1], e[2]) * 0.5; }
        if ((this.roomEvT[i] -= st.dt) > 0) return; this.roomEvT[i] = rand(e[1], e[2]);
        const x = I.x0 + 1 + ((i * 0.618 + 0.3) % 1) * (I.w - 2), z = I.z0 + 1 + ((i * 0.377 + 0.2) % 1) * (I.d - 4), name = e[0] === 'range' ? pick(['gun_pistol', 'gun_rifle', 'gun_shotgun']) : e[0];
        this._spot(name, x, 1.2, z, e[0] === 'range' ? 0.35 : 0.5, { ref: 4, k: 1.2, rev: 0.6, occl: false, lp: e[0] === 'range' ? 500 : 0, vary: 0.08 });
      });
      this._roomK = I.id; return;
    }
    this._roomK = null;
    const A = AMB[st.did] || {};
    for (const k in EVENTS) {
      const E = EVENTS[k]; let w = A[k] || 0; if (k === 'jets' && !w) w = 0.25; if (k === 'sirens' && !w) w = 0.3;
      if (E.day) w *= 1 - 0.8 * st.night; if (E.night) w *= smooth(0.4, 0.9, st.night);
      if (w <= 0) continue;
      if (this.evT[k] == null) this.evT[k] = rand(E.every[0], E.every[1]) * 0.6;
      if ((this.evT[k] -= st.dt * w) > 0) continue; this.evT[k] = rand(E.every[0], E.every[1]);
      const a = Math.random() * Math.PI * 2, r = rand(E.dist[0], E.dist[1]) * (k === 'jets' && !A.jets ? 2.5 : 1), x = L.x + Math.cos(a) * r, z = L.z + Math.sin(a) * r;
      if (k === 'horns') { const ty = pick(['sedan', 'compact', 'sedan', 'bus', 'truck', 'lux']); this._spot('horn_' + ty, x, 1, z, E.vol, { ref: 20, k: 1.1, rev: 0.6, occl: false, dur: rand(0.2, 0.7), offset: Math.random() * 0.3, rate: rand(0.95, 1.05) }); if (Math.random() < 0.35) this._spot('horn_' + ty, x, 1, z, E.vol, { ref: 20, k: 1.1, rev: 0.6, occl: false, dur: rand(0.15, 0.3), delay: rand(0.5, 0.8) }); continue; }
      const name = Array.isArray(E.buf) ? pick(E.buf) : E.buf;
      this._spot(name, x, k === 'jets' ? 120 : 3, z, E.vol, { ref: 30, k: 1.0, rev: 0.5, occl: false, vary: 0.06 });
    }
    // club bass bleeding out of Elysium and the Neon Lotus
    if (!this.clubs.length && POI.elysium) for (const id of ['elysium', 'lotus']) { const p = POI[id]; if (!p) continue; const c = this.ctx, g = c.createGain(), lp = c.createBiquadFilter(), pn = this._panner(p.door.x, 2, p.door.z); lp.type = 'lowpass'; lp.frequency.value = 500; g.connect(lp); lp.connect(pn); pn.connect(this.ext); this.clubs.push({ p, loop: new Loop(this, 'amb_club', g), lp }); }
    for (const C of this.clubs) { const d = Math.hypot(C.p.door.x - L.x, C.p.door.z - L.z), on = this.musicMode !== 'clubOut' && !G.paused; C.loop.set(on && d < 110 ? 0.85 * att(d, 10, 1.5) * (0.45 + 0.55 * st.night) * (C.p.id === 'lotus' ? 0.7 : 1) : 0, t, 0.4); }
  }

  // ---------------------------------------------------------------- foley: steps on the walk cycle, cloth
  _foley(st) {
    if (st.paused) return;
    const P = G.player, ch = P.ch, L = this.L;
    if (ch && typeof ch.phase === 'number' && !P.vehicle && P.state !== 'swim') {
      const k = Math.floor(ch.phase / Math.PI), sp = Math.hypot(P.vx || 0, P.vz || 0);
      if (this._pk !== undefined && k !== this._pk && P.onGround && sp > 0.8 && WALK_ANIMS.has(ch.anim)) {
        this._phaseT = G.time;
        const run = sp > 3.2, n = this._fsName(P.x, P.z), v = sp > 5.6 ? 0.5 : run ? 0.4 : 0.28;
        this._own(n, v, { k: Math.floor(Math.random() * 4) + (run ? 4 : 0), rev: 0.22, vary: 0.05, pan: this._fsk++ % 2 ? 0.08 : -0.08 });
        if (st.wet > 0.3 && !P.interior && (n === 'fs_asphalt' || n === 'fs_concrete')) this._own('fs_wet', 0.35 * st.wet, { vary: 0.1 });
        if (run && Math.random() < 0.5) this._own('cloth', 0.12 + (sp > 5.6 ? 0.08 : 0), { vary: 0.1 });
      }
      this._pk = k;
    }
    // nearby people
    let n = 0;
    for (const p of G.peds.list) {
      if (n > 7) break; if (p.vehicle || p.dead || !p.ch || p.hidden) continue;
      const d = Math.hypot(p.x - L.x, p.z - L.z); if (d > 18) { p._fsk = undefined; continue; }
      const ph = p.ch.phase; if (typeof ph !== 'number') continue;
      const k = Math.floor(ph / Math.PI); n++;
      if (p._fsk !== undefined && k !== p._fsk && WALK_ANIMS.has(p.ch.anim)) {
        const sp = p.speed || p.ch.speed || 1.4, look = p.ch.look || {}, heavy = p.role === 'cop' || p.kind === 'cop' || p.kind === 'swat';
        let nm = this._fsName(p.x, p.z, null); if (look.female && !heavy && (nm === 'fs_concrete' || nm === 'fs_tile' || nm === 'fs_asphalt')) nm = 'fs_heel';
        if (G.player.interior && p.x > 3000) { const R = ROOM[G.player.interior.id]; nm = look.female && R && R.floor === 'tile' ? 'fs_heel' : 'fs_' + (R ? R.floor : 'tile'); }
        this._spot(nm, p.x, p.y + 0.1, p.z, (sp > 3 ? 0.4 : 0.26) * (heavy ? 1.2 : 1), { ref: 3, k: 2, rev: 0.2, occl: false, vary: 0.06, rate: heavy ? 0.88 : 1, k2: Math.floor(Math.random() * 4) + (sp > 3 ? 4 : 0) });
      }
      p._fsk = k;
    }
  }

  // ---------------------------------------------------------------- location reverb
  _ir(env) { let b = this._irs[env]; if (!b) { const E = ENV[env], o = { ...E.ir }; if (this.mobile) o.len *= 0.6; const [l, r] = makeIR(this.ctx.sampleRate, o, env.length * 17 + 3); b = this._irs[env] = this._mkBuf([l, r], this.ctx.sampleRate); } return b; }
  classifyEnv(x, y, z, did) {
    if (G.player && G.player.interior) { const R = ROOM[G.player.interior.id]; return R ? R.env : 'room_s'; }
    const col = G.col; if (!col) return 'open';
    const up = col.raycast(x, y, z, 0, 1, 0, 30); if (up && up.t < 14) return 'tunnel';
    if (did === 'BRIDGE') return 'bridge';
    const D = []; for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, h = col.raycast(x, y, z, Math.cos(a), 0, Math.sin(a), 60); D.push(h ? h.t : 99); }
    let alley = false; for (let i = 0; i < 4; i++) if (D[i] < 9 && D[i + 4] < 9) alley = true;
    if (alley) return 'alley';
    const hits = D.filter((d) => d < 42).length; return hits >= 3 ? 'street' : 'open';
  }
  _envUpdate(st) {
    if ((this.envT -= st.dt) > 0) return; this.envT = 0.4;
    const P = G.player, env = this.classifyEnv(P.x, P.y + 1.7, P.z, st.did);
    if (env !== this.envCur) { if (env === this.envPend) this.envN++; else { this.envPend = env; this.envN = 1; } if (this.envN >= 2 || !this.envCur || st.inside !== this._envIn) this._setEnv(env, st.t); }
    this._envIn = st.inside;
  }
  _setEnv(env, t) {
    const prev = this.conv[this.convI], next = this.conv[1 - this.convI];
    if (next.env !== env) { const cv = this.ctx.createConvolver(); cv.normalize = false; cv.buffer = this._ir(env); try { if (next.live) this.revIn.disconnect(next.cv); next.cv.disconnect(); } catch (e) { /* first use */ } this.revIn.connect(cv); cv.connect(next.g); next.cv = cv; next.env = env; next.live = true; }
    next.g.gain.cancelScheduledValues(t); prev.g.gain.cancelScheduledValues(t);
    next.g.gain.setTargetAtTime(ENV[env].wet, t, 0.25); prev.g.gain.setTargetAtTime(0, t, 0.25);
    this.convI = 1 - this.convI; this.envCur = env; this._wet = ENV[env].wet; this.envN = 0;
    // the faded-out convolver stops costing CPU once its tail is gone
    const old = prev; clearTimeout(old._off); old._off = setTimeout(() => { if (this.conv[this.convI] !== old && old.cv) { try { this.revIn.disconnect(old.cv); } catch (e) { /* done */ } old.live = false; } }, 3000);
    if (!next.live && next.cv) { try { this.revIn.connect(next.cv); } catch (e) { /* connected */ } } next.live = true;
  }

  // ---------------------------------------------------------------- adaptive score
  _score(st) {
    const pol = G.police, lvl = pol ? pol.level || 0 : 0, seen = !!(pol && (pol.seen || pol.unseenT < 4)), mission = !!(G.missions && G.missions.active), cut = G.mode === 'cutscene';
    const combat = G.time - this._combatT < 7;
    let ten = 0, cha = 0, com = 0;
    if (mission) ten = 0.4; if (lvl >= 1) ten = Math.max(ten, 0.55); if (combat) ten = Math.max(ten, 0.65);
    if (lvl >= 2 && seen) cha = clamp(0.5 + 0.15 * (lvl - 2), 0, 1); else if (lvl >= 1 && st.v && st.v.speed > 14 && seen) cha = 0.4;
    if (combat) com = 1; else if (lvl >= 4 && seen) com = 0.6;
    if (cut) { cha = 0; com = 0; ten = mission ? 0.3 : 0; }
    const m = this.musicMode, radio = (m === 'radio' && G.settings.radio && this.station < STATIONS.length) || m === 'menu' || m === 'club' || m === 'diner' || m === 'clubOut';
    if (radio || st.paused) { ten = cha = com = 0; }
    this._scoreWant = { tension: ten, chase: cha, combat: com };
    this.scoreBus.gain.setTargetAtTime(G.settings.music * 0.62 * (0.55 + 0.45 * this.duck), st.t, 0.2);
    this.scoreP.update(st.dt, this._scoreWant, this.scoreBus);
  }

  // ---------------------------------------------------------------- radio & music programs
  setMusic(mode) { if (this.musicMode === mode) return; this.musicMode = mode; }
  nextStation(dir = 1) {
    this.station = (this.station + dir + STATIONS.length + 1) % (STATIONS.length + 1);
    const off = this.station === STATIONS.length;
    if (G.hud) G.hud.radioName(off ? 'RADIO OFF' : STATIONS[this.station].name, off ? '' : this.trackName());
    this._song = off ? null : this.trackName();
    if (G.voice) G.voice.stopRadio(); this.chatEnd = 0; this.chatT = rand(14, 30);
    if (this.ready) { this.play('click', 0.35); this._own('tune', 0.35, { bus: this.ui }); }
  }
  trackName() { const s = STATIONS[this.station]; return s && this.music ? this.music.trackName(this.station) : s ? s.tracks[0] : ''; }
  _music(dt) {
    const c = this.ctx, mode = this.musicMode, t = c.currentTime;
    let prog = null, vol = 1, cut = 12000;
    if (mode === 'menu') { prog = 'title'; vol = 1.05; cut = 16000; }
    else if (mode === 'club') { prog = 2; vol = 1.2; cut = 9000; }
    else if (mode === 'clubOut') { prog = 2; vol = 0.55; cut = 320; }
    else if (mode === 'diner') { prog = 3; vol = 0.42; cut = 2600; }
    else if (mode === 'radio' && G.settings.radio && this.station < STATIONS.length) { prog = this.station; vol = 0.9; cut = 11000; }
    this._tgt(this.musFilter.frequency, cut, t, 0.2);
    // DJ links, commercials and news between songs on the car radio
    const onAir = mode === 'radio' && prog != null && !G.paused, V = G.voice;
    if (V && G.radioShow) {
      if (!onAir) { if (V.rad) V.stopRadio(); this.chatEnd = 0; }
      else {
        this.chatT -= dt;
        if (this.chatT <= 0) {
          // prefer the seams between songs: the last bars of a song or the intro of the next
          const w = this.music.where(prog, t), seam = w.bar >= songBarsOf(w.song) - 3 || w.bar < 4;
          if (V.speaking || G.mode !== 'play') this.chatT = 6; else if (!seam && this.chatT > -40) { /* wait for the seam */ } else { const lines = G.radioShow.next(this.station, G.story), len = lines ? V.radio(lines) : 0; this.chatT = len > 0 ? len + rand(50, 85) : 25; this.chatEnd = len > 0 ? t + len : 0; }
        }
      }
      if (onAir && t < this.chatEnd) vol *= 0.28;
    }
    this.music.set(prog, this.mus);
    if (prog != null && !(G.paused && mode !== 'menu')) this.music.update();
    this.mus.gain.setTargetAtTime(G.settings.music * 0.55 * this.duck * vol, t, 0.08);
    // new song on the car radio: show its name
    if (prog != null && prog !== 'title') { const nm = this.music.trackName(prog); if (nm !== this._song) { if (this._song && mode === 'radio' && G.hud && G.player.inVehicle) G.hud.radioName(STATIONS[prog].name, nm); this._song = nm; } }
  }

  // ---------------------------------------------------------------- legacy instruments (missions.js falls back to these without sting())
  kick(t, v = 1) { const d = this.stingBus; this._tone(t, 0.22, 'sine', 150, 42, 0.9 * v, d, 0.002); this._noise(t, 0.02, 'highpass', 2000, 2000, 0.2 * v, d); }
  snare(t, v = 1) { const d = this.stingBus; this._noise(t, 0.16, 'bandpass', 2200, 1500, 0.55 * v, d, 0.8); this._tone(t, 0.1, 'triangle', 220, 150, 0.3 * v, d, 0.002); }
  clap(t, v = 1) { for (let i = 0; i < 3; i++) this._noise(t + i * 0.011, 0.09, 'bandpass', 1400, 1200, 0.35 * v, this.stingBus, 1.2); }
  hat(t, v = 1, open = false) { this._noise(t, open ? 0.22 : 0.035, 'highpass', 8000, 9000, 0.2 * v, this.stingBus, 0.8); }
  brush(t, v = 1) { this._noise(t, 0.12, 'bandpass', 3500, 2500, 0.12 * v, this.stingBus, 0.5); }
  bass(t, note, dur, v = 1, type = 'sawtooth', cut = 500) { const c = this.ctx, o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain(); o.type = type; o.frequency.value = midi(note); f.type = 'lowpass'; f.Q.value = 4; f.frequency.setValueAtTime(cut * 3, t); f.frequency.exponentialRampToValueAtTime(cut, t + dur * 0.6); this._env(g, t, 0.005, 0.42 * v, dur); o.connect(f); f.connect(g); g.connect(this.stingBus); o.start(t); o.stop(t + dur + 0.05); }
  pluck(t, note, dur, v = 1, type = 'square', cut = 2400) { const c = this.ctx, o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain(); o.type = type; o.frequency.value = midi(note); f.type = 'lowpass'; f.frequency.setValueAtTime(cut * 2, t); f.frequency.exponentialRampToValueAtTime(cut * 0.4, t + dur); this._env(g, t, 0.004, 0.16 * v, dur); o.connect(f); f.connect(g); g.connect(this.stingBus); o.start(t); o.stop(t + dur + 0.05); }
  pad(t, notes, dur, v = 1, cut = 1400) { const c = this.ctx, f = c.createBiquadFilter(), g = c.createGain(); f.type = 'lowpass'; f.frequency.value = cut; g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.07 * v, t + dur * 0.3); g.gain.linearRampToValueAtTime(0.0001, t + dur); f.connect(g); g.connect(this.stingBus); for (const n of notes) for (const det of [-6, 6]) { const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = midi(n); o.detune.value = det; o.connect(f); o.start(t); o.stop(t + dur + 0.05); } }
  keys(t, notes, dur, v = 1) { for (const n of notes) { this._tone(t, dur, 'triangle', midi(n), midi(n), 0.09 * v, this.stingBus, 0.006); this._tone(t, dur * 0.6, 'sine', midi(n + 12), midi(n + 12), 0.03 * v, this.stingBus, 0.006); } }
  lead(t, note, dur, v = 1) { this.pluck(t, note, dur, v * 0.8, 'sawtooth', 1300); }

  // ---------------------------------------------------------------- offline renders through the real voices and master chain (automated checks)
  _offline(sec, build, sr = this.ctx.sampleRate) {
    const oc = new OfflineAudioContext(2, Math.ceil(sec * sr), sr), comp = oc.createDynamicsCompressor(), pre = oc.createGain(), lim = oc.createWaveShaper(), m = oc.createGain();
    for (const k of ['threshold', 'knee', 'ratio', 'attack', 'release']) comp[k].value = this.comp[k].value; pre.gain.value = 0.5; lim.curve = this.limiter.curve; lim.oversample = '2x';
    m.gain.value = G.settings.master; const po = oc.createGain(); po.gain.value = this.post.gain.value; m.connect(comp); comp.connect(pre); pre.connect(lim); lim.connect(po); po.connect(oc.destination);
    build(oc, m); return oc.startRendering();
  }
  // rev sweep: idle, full-load climb to the redline with two upshift cuts, limiter, lift-off back to idle
  renderEngine(arch, sec = 7) {
    for (let j = 0; j < 4; j++) for (let l = 0; l < 2; l++) this._engBuild(arch, j, l);
    return this._offline(sec, (oc, m) => {
      const bus = oc.createGain(); bus.gain.value = G.settings.sfx; bus.connect(m);
      const proxy = { ctx: oc, engBuf: (a, j, l) => this._eng[a + j + l], nLoop: 0 }, V = new EngineVoice(proxy, bus, arch), E = ENGINES[arch];
      for (let t = 0; t < sec; t += 0.02) {
        let f, load; if (t < 1) { f = 0; load = 0; } else if (t < 4.5) { f = (t - 1) / 3.2; load = 1; } else if (t < 5.2) { f = 1; load = ((t * 14) % 1) < 0.42 ? 0 : 1; } else { f = Math.max(0, 1 - (t - 5.2) / 1.6); load = 0; }
        if (t > 2.2 && t < 2.35) load = 0; if (t > 3.4 && t < 3.55) load = 0;
        V.set(t, E.idle + (E.red - E.idle) * Math.min(f, 1), load, 0.5, 1, 0.025);
      }
    });
  }
  // one shot per weapon in a given location reverb, own perspective
  renderGun(kind, env, sec = 2.2) {
    const b = this.buf('gun_' + kind, 0), ir = this._ir(env);
    return this._offline(sec, (oc, m) => { const bus = oc.createGain(); bus.gain.value = G.settings.sfx; bus.connect(m); const s = oc.createBufferSource(); s.buffer = b; const g = oc.createGain(); g.gain.value = 0.95; s.connect(g); g.connect(bus); const sg = oc.createGain(); sg.gain.value = 1.1; g.connect(sg); const cv = oc.createConvolver(); cv.normalize = false; cv.buffer = ir; const w = oc.createGain(); w.gain.value = ENV[env].wet; sg.connect(cv); cv.connect(w); w.connect(bus); s.start(0.05); });
  }
  renderBuf(name, k = 0, sec = null, vol = 1, env = 'street') {
    const b = this.buf(name, k), ir = this._ir(env);
    return this._offline(sec || b.duration + 1, (oc, m) => { const bus = oc.createGain(); bus.gain.value = G.settings.sfx; bus.connect(m); const s = oc.createBufferSource(); s.buffer = b; const g = oc.createGain(); g.gain.value = vol; s.connect(g); g.connect(bus); const cv = oc.createConvolver(); cv.normalize = false; cv.buffer = ir; const w = oc.createGain(); w.gain.value = ENV[env].wet * 0.6; g.connect(cv); cv.connect(w); w.connect(bus); s.start(0.02); });
  }
  // a police car passing 8 m in front of the listener at 25 m/s, wailing then yelping
  renderSiren(sec = 9) {
    return this._offline(sec, (oc, m) => {
      const bus = oc.createGain(); bus.gain.value = G.settings.sfx; bus.connect(m); const l = oc.listener; if (l.forwardZ) { l.forwardZ.value = -1; l.upY.value = 1; }
      const S = this._mkSiren(oc, bus); this._sirenMode(S, this._testSiren || 'wail', 0);
      for (let t = 0; t < sec; t += 0.02) { const x = -110 + 25 * t, z = -8, d = Math.hypot(x, z), vr = 25 * x / d, dop = clamp(SOS / (SOS + vr), 0.78, 1.28); S.o.detune.setTargetAtTime(1200 * Math.log2(dop), t, 0.05); S.g.gain.setTargetAtTime(clamp(0.5 * att(d, 22, 1.25), 0, 0.42), t, 0.08); S.lp.frequency.setTargetAtTime(d > 40 ? 20000 / (1 + (d - 40) / 60) : 20000, t, 0.1); this._moveP(S.p, x, 1.7, z, t); }
    });
  }
  // a stretch of a station / the title theme, through the radio chain (music volume, car-radio filter)
  renderProgram(prog, bar0, bars, songIdx = 0) {
    const sg = prog === 'title' ? null : STATIONS[prog].songs[songIdx];
    return MusicPlayer.renderStretch(this, prog, bar0, bars, sg).then((buf) => this._offline(buf.duration, (oc, m) => { const s = oc.createBufferSource(); s.buffer = buf; const g = oc.createGain(); g.gain.value = G.settings.music * 0.55 * (prog === 'title' ? 1.05 : 0.9); const f = oc.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = prog === 'title' ? 16000 : 11000; s.connect(g); g.connect(f); f.connect(m); s.start(0); }));
  }
  // the three score stems mixed at given levels, looped for `sec`
  renderScore(lv, sec = 20) {
    const sp = this.scoreP; sp.ensure();
    const wait = () => new Promise((res) => { const k = () => (sp.bufs ? res() : setTimeout(k, 100)); k(); });
    return wait().then(() => this._offline(sec, (oc, m) => { const bus = oc.createGain(); bus.gain.value = G.settings.music * 0.62; bus.connect(m); for (const k of ['tension', 'chase', 'combat']) { const s = oc.createBufferSource(); s.buffer = sp.bufs[k]; s.loop = true; const g = oc.createGain(); g.gain.value = (lv[k] || 0) * STEM_GAIN[k]; s.connect(g); g.connect(bus); s.start(0); } }));
  }
  renderSting(kind, sec = 6) { return this._offline(sec, (oc, m) => { const b = oc.createGain(); b.gain.value = Math.max(G.settings.music, 0.25) * 0.45; b.connect(m); const save = this._stingRev, ctx = this.ctx; this._stingRev = null; this.ctx = oc; try { playSting(this, kind, b); } finally { this.ctx = ctx; this._stingRev = save; } }); }
  // a dialogue clip through the voice bus level (loudness reference)
  renderVoice(buf) { return this._offline(buf.duration + 0.5, (oc, m) => { const s = oc.createBufferSource(); s.buffer = buf; const g = oc.createGain(); g.gain.value = (G.settings.voice ?? 1) * 1.25; s.connect(g); g.connect(m); s.start(0.1); }); }

  // ---------------------------------------------------------------- diagnostics for automated checks
  get _M() { return MUSIC; }
  stats() { return { src: this.nSrc, loops: this.nLoop, made: this.nMade, jobs: this._jobs.length, env: this.envCur, traffic: this.traffic.filter((x) => x.v).length, sirens: this.sirens.filter(Boolean).length, music: this.music ? { prog: this.music.prog, queue: this.music.queue.length, busy: this.music.busy } : null, score: this.scoreP ? { ...this.scoreP.lv, ready: !!this.scoreP.bufs } : null }; }
  // capture the live output for `sec` seconds (ScriptProcessor tap after the limiter). Resolves [L, R] Float32Arrays.
  tap(sec) {
    const c = this.ctx, n = 4096, sp = c.createScriptProcessor(n, 2, 2), need = Math.round(sec * c.sampleRate), L = new Float32Array(need), R = new Float32Array(need); let w = 0;
    return new Promise((res) => { sp.onaudioprocess = (e) => { const a = e.inputBuffer.getChannelData(0), b = e.inputBuffer.getChannelData(1), k = Math.min(a.length, need - w); L.set(a.subarray(0, k), w); R.set(b.subarray(0, k), w); w += k; if (w >= need) { sp.disconnect(); this.post.disconnect(sp); res([L, R]); } }; const z = c.createGain(); z.gain.value = 0; this.post.connect(sp); sp.connect(z); z.connect(c.destination); });
  }
  wav(chans, sr) { return wavBase64(chans, sr); }
}
function songBarsOf(sg) { let n = 0; for (const [, k] of sg.sections) n += k; return n; }
void MSR;
