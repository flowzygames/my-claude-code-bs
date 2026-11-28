// Shop sounds, synthesized on the game's own audio graph: keypad beeps, the safe dial, wire snips, lock pins, the
// alarm bell and the entry-delay chirp, the drill, a safe door swinging. Loops keep their own gain so the bell can fade
// with distance once you are back on the street.
import { G } from '../g.js';
import { clamp } from '../util.js';

const A = () => { const a = G.audio; return a && a.ready && a.ctx ? a : null; };
function dest(vol, x, y, z) {
  const a = A(); if (!a) return null;
  if (x !== undefined) return a._dest(x, y, z, vol);
  const k = a.ctx.createGain(); k.gain.value = vol; k.connect(a.sfx); return k;
}
const tone = (dur, type, f0, f1, vol, d, delay = 0, atk = 0.003) => { const a = A(); if (!a || !d) return; a._tone(a.ctx.currentTime + delay, dur, type, f0, f1, vol, d, atk); };
const noise = (dur, type, f0, f1, vol, d, delay = 0, q = 1, color = 'white') => { const a = A(); if (!a || !d) return; a._noise(a.ctx.currentTime + delay, dur, type, f0, f1, vol, d, q, color); };

export const SFX = {
  key(v = 0.5) { const d = dest(v); tone(0.06, 'square', 1450, 1450, 0.12, d); },
  beep(f = 2600, v = 0.5, dur = 0.07) { const d = dest(v); tone(dur, 'square', f, f, 0.14, d); },
  good(v = 0.6) { const d = dest(v); tone(0.08, 'triangle', 880, 880, 0.18, d); tone(0.14, 'triangle', 1320, 1320, 0.18, d, 0.08); },
  bad(v = 0.6) { const d = dest(v); tone(0.22, 'square', 320, 220, 0.16, d); },
  // the dial: a dry tick per number, a heavier clunk at a gate
  tick(near = 0, v = 0.6) { const d = dest(v); noise(0.012, 'highpass', 5200 - near * 2400, 5200 - near * 2400, 0.28 + near * 0.3, d); tone(0.018, 'triangle', 3300 - near * 1500, 3000 - near * 1500, 0.06 + near * 0.12, d); },
  gate(v = 0.8) { const d = dest(v); tone(0.07, 'sine', 240, 120, 0.5, d); noise(0.05, 'lowpass', 1200, 300, 0.45, d, 0, 0.7, 'brown'); },
  slip(v = 0.7) { const d = dest(v); noise(0.18, 'bandpass', 900, 300, 0.4, d, 0, 2); tone(0.12, 'triangle', 600, 300, 0.12, d); },
  pin(v = 0.7) { const d = dest(v); tone(0.025, 'square', 2900, 2400, 0.12, d); noise(0.02, 'highpass', 4500, 4500, 0.3, d); },
  pickBreak(v = 0.8) { const d = dest(v); tone(0.12, 'square', 1500, 300, 0.2, d); noise(0.06, 'highpass', 3000, 6000, 0.5, d); },
  snip(v = 0.8) { const d = dest(v); noise(0.035, 'bandpass', 4200, 2600, 0.6, d, 0, 3); tone(0.05, 'triangle', 1900, 800, 0.14, d); },
  crowbar(v = 0.9) { const d = dest(v); noise(0.25, 'bandpass', 700, 200, 0.7, d, 0, 2, 'brown'); tone(0.2, 'triangle', 420, 160, 0.3, d, 0.05); noise(0.08, 'highpass', 2500, 5000, 0.5, d, 0.22); },
  safeOpen(v = 0.8) { const d = dest(v); noise(0.9, 'bandpass', 300, 900, 0.35, d, 0, 4); tone(0.5, 'sine', 90, 60, 0.4, d, 0.1); tone(0.12, 'triangle', 600, 400, 0.15, d, 0.75); },
  spark(x, y, z) { const d = dest(0.9, x, y, z); noise(0.08, 'highpass', 3000, 7000, 0.6, d); for (let i = 1; i < 4; i++) noise(0.03, 'highpass', 5000, 5000, 0.3, d, i * 0.07); tone(0.06, 'square', 900, 200, 0.1, d); },
  smash(x, y, z) { const a = A(); if (a) a.playAt('glass', x, y, z, 1.0); const d = dest(0.8, x, y, z); noise(0.12, 'lowpass', 1600, 300, 0.6, d); },
  fuse(v = 0.7) { const d = dest(v); tone(0.05, 'square', 3400, 3400, 0.14, d); },
};

// ---- loops: bell (an alarm ringing), chirp (entry delay), drill
class Loop {
  constructor(kind) { this.kind = kind; this.on = false; this.g = null; this.vol = 0; this.t = 0; }
  _make() {
    const a = A(); if (!a || this.g) return !!this.g; const c = a.ctx;
    this.g = c.createGain(); this.g.gain.value = 0; this.g.connect(a.sfx);
    if (this.kind === 'bell') { // a hammer bell: square tone gated by a fast LFO
      const o = c.createOscillator(); o.type = 'square'; o.frequency.value = 1180; const o2 = c.createOscillator(); o2.type = 'square'; o2.frequency.value = 1490;
      const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1300; f.Q.value = 1.6; const am = c.createGain(); am.gain.value = 0.5;
      const lfo = c.createOscillator(); lfo.type = 'square'; lfo.frequency.value = 19; const lg = c.createGain(); lg.gain.value = 0.5; lfo.connect(lg); lg.connect(am.gain);
      o.connect(f); o2.connect(f); f.connect(am); am.connect(this.g); o.start(); o2.start(); lfo.start(); this.nodes = [o, o2, lfo];
    } else if (this.kind === 'drill') {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 150; const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1400;
      const s = c.createBufferSource(); s.buffer = a.white; s.loop = true; const nf = c.createBiquadFilter(); nf.type = 'bandpass'; nf.frequency.value = 3200; nf.Q.value = 2; const ng = c.createGain(); ng.gain.value = 0.35;
      o.connect(f); f.connect(this.g); s.connect(nf); nf.connect(ng); ng.connect(this.g); o.start(); s.start(); this.nodes = [o, s]; this.osc = o; this.nf = nf;
    }
    return true;
  }
  set(on, vol = 1, pitch = 1) {
    this.on = on; const a = A(); if (!a) return; if (on && !this._make()) return; if (!this.g) return;
    const t = a.ctx.currentTime; this.g.gain.setTargetAtTime(on && !G.paused ? vol * (this.kind === 'bell' ? 0.12 : 0.09) : 0, t, 0.05);
    if (this.osc) { this.osc.frequency.setTargetAtTime(150 * pitch, t, 0.08); this.nf.frequency.setTargetAtTime(3200 * pitch, t, 0.08); }
  }
}
export const LOOPS = { bell: new Loop('bell'), drill: new Loop('drill') };
// distance falloff for a loop heard from (x,z)
export function falloff(x, y, z, ref = 18) { const c = G.camera && G.camera.position; if (!c) return 1; const d = Math.hypot(x - c.x, y - c.y, z - c.z); return clamp(1 / (1 + (d / ref) * (d / ref)), 0, 1); }
