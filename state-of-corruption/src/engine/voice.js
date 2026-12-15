// Recorded speech: story dialogue, pedestrian barks and radio chatter.
// Clips are MP3 slices packed as base64 in voice/<pack>.js beside the page and loaded with script tags, so they
// work from file:// and inside sandboxed embeds alike. voice/index.js maps clip keys to packs and durations.
// Everything degrades to silence (subtitles and lip movement still run) when the packs are missing.
// Mouths: every line opens a lip-sync track (lipsync.js) on the speaker; an AnalyserNode on the playing clip drives it.
import { G } from '../g.js';
import { LipSync } from './lipsync.js';
import { clamp } from '../util.js';
import { vnorm, lineKey, barkKey } from './vkey.js';

const now = () => performance.now() / 1000;
// street voices: archetypes (entities/pedtypes.js) give each pedestrian one of the m_* / f_* voices and a pool to fall back on
// every bark voice, for the same-gender fallback in bark()
const STREET_VOICES = ['m1', 'm2', 'm3', 'f1', 'f2', 'f3', 'g1', 'g2', 'g3', 'cop1', 'cop2', 'copf', 'm_young', 'm_mid', 'm_old', 'm_rough', 'm_posh', 'm_bro', 'm_nerd', 'm_deep', 'm_boom', 'f_young', 'f_mid', 'f_old', 'f_rough', 'f_posh', 'f_bright', 'f_dry'];
const POOLS = { copm: ['cop1', 'cop2'], copf: ['copf'], gang: ['g1', 'g2', 'g3'], m: ['m1', 'm2'], f: ['f1', 'f2'],
  mStreet: ['m_young', 'm_mid', 'm_old', 'm_rough', 'm_posh', 'm_bro', 'm_nerd', 'm_deep', 'm_boom'], fStreet: ['f_young', 'f_mid', 'f_old', 'f_rough', 'f_posh', 'f_bright', 'f_dry'] };
const ANY = ['cop1', 'cop2', 'copf', 'g1', 'g2', 'g3', 'm1', 'm2', 'f1', 'f2']; // last resort: a line recorded by some other voice
const CACHE_MAX = 30;

export class Voice {
  constructor() {
    this.index = null; this.packs = {}; this.cache = new Map(); this.cur = null; this.barks = []; this.rad = null; this.enabled = true; this._n = 0; this._want = [];
    this.lip = G.lip = new LipSync();
    if (typeof window === 'undefined') return;
    window.__SOCV_PACK = (name, d) => this._onPack(name, d);
    this._script('index.js').then((ok) => {
      this.index = ok && window.__SOCV_INDEX ? window.__SOCV_INDEX : null;
      if (!this.index) return;
      for (const g of this._want) this.preload(g);
      // street voices load one after another in the background; gang and police voices load when first heard
      // (Lite: not ahead of time. Four 11 MB packs are a lot of memory and decoding for a 4 GB Chromebook; each loads
      // the first time one of its lines is heard)
      const street = G.quality && G.quality.lite ? [] : this.index.groups.filter((g) => /^bk_[mf]\d$/.test(g)); let chain = Promise.resolve(); // the archetype voices (bk_m_young ...) load as those people first appear
      for (const g of street) chain = chain.then(() => this._pack(g));
    });
  }
  get base() { return window.__VOICE_BASE || 'voice/'; }
  get available() { return !!this.index; }
  // true while a recorded dialogue line or radio break is audible (used to duck music and engines)
  get speaking() { return !!(this.cur && this.cur.src); }
  get onAir() { return !!(this.rad && now() - this.rad.t0 < this.rad.dur); }

  _script(file) {
    // the standalone build inlines every pack as an inert <script type="text/plain" data-socv="file"> block at the end
    // of the page; a pack is only parsed and decoded when it is first needed, so start-up stays fast
    if (window.__VOICE_INLINE) return this._inline(file);
    return new Promise((res) => {
      try { const s = document.createElement('script'); s.src = this.base + file; s.async = true; s.onload = () => res(true); s.onerror = () => res(false); document.head.appendChild(s); } catch (e) { res(false); }
    });
  }
  _inline(file) {
    return new Promise((res) => {
      const run = () => {
        const blk = document.querySelector(`script[data-socv="${file}"]`); if (!blk) { res(false); return; }
        setTimeout(() => { try { const s = document.createElement('script'); s.textContent = blk.textContent; blk.remove(); document.head.appendChild(s); s.remove(); res(true); } catch (e) { res(false); } }, 0);
      };
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run, { once: true }); else run(); // the blocks follow the game script
    });
  }
  _pack(name) {
    let p = this.packs[name]; if (p) return p.promise;
    p = this.packs[name] = { name, u8: null, map: null, keys: null };
    p.promise = new Promise((res) => { p.res = res; });
    this._script(name + '.js').then((ok) => { if (!ok || (!p.map && !p.decoding)) { p.failed = true; p.res(null); } }); // (decoding: _onPack is still turning the pack into bytes)
    return p.promise;
  }
  _onPack(name, d) {
    const p = this.packs[name] || (this.packs[name] = { name });
    // base64 -> bytes in slices between frames: a pack is up to 11 MB, and decoding one in a single go froze a slow
    // laptop for most of a second (a few hundred KB at a time is a millisecond or two)
    const done = (ok) => { p.decoding = false; if (!ok) p.map = null; p.res(p.map ? p : null); };
    if (!p.res) p.promise = new Promise((res) => { p.res = res; });
    p.decoding = true;
    try {
      const src = d.d, L = src.length, pad = src.endsWith('==') ? 2 : src.endsWith('=') ? 1 : 0, u8 = new Uint8Array(Math.floor(L / 4) * 3 - pad), STEP = 349524; // (a multiple of 4)
      let at = 0, o = 0;
      const fin = () => { p.u8 = u8; p.keys = d.k; p.map = new Map(); for (let i = 0; i < d.k.length; i++) p.map.set(d.k[i], { o: d.o[i], n: d.o[i + 1] - d.o[i], env: d.e[i], i }); done(true); };
      const step = () => {
        try {
          const t0 = now();
          do { const bin = atob(src.slice(at, at + STEP)); for (let i = 0; i < bin.length; i++) u8[o++] = bin.charCodeAt(i); at += STEP; } while (at < L && now() - t0 < 0.003);
          if (at < L) setTimeout(step, 0); else fin();
        } catch (e) { done(false); }
      };
      if (L <= STEP * 2) { const bin = atob(src); for (let i = 0; i < bin.length; i++) u8[o++] = bin.charCodeAt(i); fin(); } else step();
    } catch (e) { done(false); }
  }
  // start fetching a pack (a mission id, 'common' or 'radio'); safe to call for unknown names
  preload(group) {
    if (!this.index) { if (!this._want.includes(group)) this._want.push(group); return; }
    if (this.index.groups.includes(group)) this._pack(group);
  }
  _clip(group, key, single) {
    const hit = this.cache.get(key); if (hit) { this.cache.delete(key); this.cache.set(key, hit); return hit; }
    const pr = this._pack(group).then((p) => {
      const A = G.audio, m = p && p.map.get(key);
      if (!m || !A || !A.ctx) { this.cache.delete(key); return null; }
      const ab = p.u8.buffer.slice(m.o, m.o + m.n);
      return new Promise((res) => {
        try { const r = A.ctx.decodeAudioData(ab, (buf) => res({ buf, env: m.env }), () => res(null)); if (r && r.catch) r.catch(() => {}); } catch (e) { res(null); }
      }).then((c) => { if (!c) this.cache.delete(key); else if (!single) for (let j = m.i + 1; j <= m.i + 2 && j < p.keys.length; j++) if (!this.cache.has(p.keys[j])) this._clip(group, p.keys[j], true); return c; });
    });
    this.cache.set(key, pr);
    if (this.cache.size > CACHE_MAX) this.cache.delete(this.cache.keys().next().value);
    return pr;
  }
  // a clip's loudness envelope, when its pack is already loaded (no decoding needed)
  _env(group, key) { const p = this.packs[group], m = p && p.map && p.map.get(key); return m ? m.env : null; }
  bus() {
    const A = G.audio; if (!A.voiceBus) { A.voiceBus = A.ctx.createGain(); A.voiceBus.connect(A.master); }
    A.voiceBus.gain.value = (G.settings.voice ?? 1) * 1.25; return A.voiceBus;
  }
  // phone / police radio / megaphone colouring
  _fx(node, kind) {
    if (!kind) return node;
    const c = G.audio.ctx, hp = c.createBiquadFilter(), lp = c.createBiquadFilter(), g = c.createGain();
    hp.type = 'highpass'; lp.type = 'lowpass';
    if (kind === 'phone') { hp.frequency.value = 480; lp.frequency.value = 2900; g.gain.value = 1.5; }
    else if (kind === 'mega') { hp.frequency.value = 620; lp.frequency.value = 2600; g.gain.value = 1.9; }
    else { hp.frequency.value = 700; lp.frequency.value = 2400; g.gain.value = 1.7; }
    node.connect(hp); hp.connect(lp);
    if (kind !== 'phone' && c.createWaveShaper) {
      const ws = c.createWaveShaper(), n = 256, curve = new Float32Array(n); for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; curve[i] = Math.tanh(x * 3.2); }
      ws.curve = curve; lp.connect(ws); ws.connect(g);
    } else lp.connect(g);
    if (kind === 'mega' && c.createDelay) { const d = c.createDelay(0.5), fb = c.createGain(); d.delayTime.value = 0.11; fb.gain.value = 0.28; g.connect(d); d.connect(fb); fb.connect(d); const out = c.createGain(); g.connect(out); d.connect(out); return out; }
    return g;
  }

  // ---- story dialogue. Returns the clip length in seconds, or 0 when there is no recording for this line.
  say(who, text, ch, opts) {
    this.stop();
    const ix = this.index, e = ix && this.enabled ? ix.keys[lineKey(who, text)] : null;
    const fem = !!(ch && ch.look && ch.look.female);
    if (!e) { // no recording: the lips follow the text for a plausible time
      if (ch) { this.cur = { ch, t0: now(), dur: 0.5 + vnorm(text).split(' ').length * 0.3, env: null, src: null, acc: 0 }; this.lip.begin(ch, { text, dur: this.cur.dur, fem }); }
      return 0;
    }
    const key = lineKey(who, text), group = ix.groups[e[0]];
    const dur = e[1] / 1000, tok = this.cur = { ch, t0: now(), dur, env: null, src: null, fx: (opts && opts.fx) || (ix.fx && ix.fx[who]) || null, vol: (opts && opts.vol) || 1 };
    if (ch) this.lip.begin(ch, { text, dur, env: this._env(group, key), fem });
    this._clip(group, key).then((c) => {
      if (c && ch && this.cur === tok) { const tr = this.lip.tracks.get(ch); if (tr && !tr.env && c.env) tr.setEnv(c.env); }
      const A = G.audio; if (!c || this.cur !== tok || !A || !A.ready || G.paused) return;
      const el = now() - tok.t0; if (el > dur - 0.3) return;
      tok.env = c.env;
      try {
        const ctx = A.ctx, src = ctx.createBufferSource(), g = ctx.createGain(), an = ch ? this.lip.analyser(ctx) : null; src.buffer = c.buf; g.gain.value = tok.vol;
        if (an) { src.connect(an); an.connect(g); } else src.connect(g); // the analyser taps the clip before the volume, so a muted voice still moves the lips
        const off = el > 0.05 ? el : 0; this._fx(g, tok.fx).connect(this.bus()); src.start(0, off); tok.src = src; tok.ctx0 = ctx.currentTime; tok.off = off;
        if (an) this.lip.attach(ch, an, c.env, off);
      } catch (err) { /* stay silent */ }
    }, () => {});
    return dur;
  }
  stop() {
    const t = this.cur; if (!t) return;
    if (t.src) { try { t.src.stop(); } catch (e) { /* already ended */ } }
    if (t.ch) { t.ch.talk = 0; this.lip.end(t.ch); }
    this.cur = null;
  }

  // ---- pedestrian, gang and police barks: positional, never interrupt dialogue
  _voices(ped) {
    if (!ped._vp) {
      const f = !!(ped.ch && ped.ch.look && ped.ch.look.female), cop = ped.role === 'cop' || ped.kind === 'cop' || ped.kind === 'swat';
      if (ped.voice && !cop) { const own = [ped.voice, ...(ped.voicePool || []).filter((v) => v !== ped.voice)]; ped._vp = [...own, ...(f ? POOLS.fStreet : POOLS.mStreet).filter((v) => !own.includes(v)), ...(f ? POOLS.f : POOLS.m), ...ANY]; return ped._vp; }
      const pool = cop ? (f ? POOLS.copf : POOLS.copm) : f ? POOLS.f : (ped.role && ped.role !== 'civ') ? POOLS.gang : POOLS.m, k = this._n++ % pool.length;
      ped._vp = [pool[k], ...pool.filter((v, i) => i !== k), ...(f ? POOLS.f : POOLS.m), ...ANY];
    }
    return ped._vp;
  }
  // voices: optional list to use instead of the pedestrian's own (a conversation line is recorded by one voice only)
  bark(ped, text, voices = null) {
    // when the line cannot be heard (no recording, no audio yet, too many at once) the speaker's lips still follow the text
    const mute = () => { if (ped && ped.ch && !G.paused && !this.lip.speaking(ped.ch)) this.lip.begin(ped.ch, { text, dur: 0.4 + vnorm(text).split(' ').length * 0.28, fem: !!(ped.ch.look && ped.ch.look.female) }); return false; };
    const ix = this.index, A = G.audio; if (!ped) return false; if (!ix || !this.enabled || !A || !A.ready || G.paused) return mute();
    const t0 = now(); if (this.barks.length >= (voices ? 3 : 2)) return mute();
    let key = null, e = null; for (const v of voices || this._voices(ped)) { const k = barkKey(v, text); if (ix.keys[k]) { key = k; e = ix.keys[k]; break; } }
    if (!key) { // each street line is recorded in a few voices only: take one of the same gender, then any
      const fem = !!(ped.ch && ped.ch.look && ped.ch.look.female);
      for (const pass of [0, 1]) { for (const v of STREET_VOICES) { if (pass === 0 && /^f|copf/.test(v) !== fem) continue; const k = barkKey(v, text); if (ix.keys[k]) { key = k; e = ix.keys[k]; break; } } if (key) break; }
    }
    if (!key) return mute();
    const loud = !!(ix.fxk && ix.fxk[key]), far = loud ? 4 : 1; // loudspeakers and the helicopter carry much further
    const cam = G.camera.position, d = Math.hypot(ped.x - cam.x, ped.z - cam.z); if (d > 34 * far) return mute();
    // a bark heard again is never quite the same take: up to +-3% speed and pitch, lips follow at the same rate
    const rate = 1 + (Math.random() - 0.5) * 0.06, b = { ch: ped.ch, t0, dur: e[1] / 1000 / rate, env: null, rate }; this.barks.push(b);
    const grp = ix.groups[e[0]];
    if (ped.ch) this.lip.begin(ped.ch, { text, dur: e[1] / 1000, rate, wait: true, env: this._env(grp, key), fem: !!(ped.ch.look && ped.ch.look.female) }); // the lips wait for the sound (attach)
    this._clip(grp, key, true).then((c) => {
      if (!c || G.paused || now() - b.t0 > 0.6) { if (b.ch) this.lip.end(b.ch); return; }
      b.env = c.env;
      try {
        const ctx = A.ctx, src = ctx.createBufferSource(), g = ctx.createGain(), dd = Math.hypot(ped.x - cam.x, ped.z - cam.z), an = b.ch ? this.lip.analyser(ctx) : null; src.buffer = c.buf;
        g.gain.value = clamp(1.2 / (1 + (dd / (10 * far)) ** 2), 0, 1) * (this.speaking ? 0.4 : 1) * (G.player && G.player.interior && !ped.interior ? 0.3 : 1);
        src.playbackRate.value = rate; let out = g; if (an) { src.connect(an); an.connect(g); this.lip.attach(b.ch, an, c.env); } else src.connect(g); b.ctx0 = ctx.currentTime;
        if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(), yaw = G.cam ? G.cam.yaw : 0; p.pan.value = clamp(((ped.x - cam.x) * -Math.cos(yaw) + (ped.z - cam.z) * Math.sin(yaw)) / (dd + 4), -0.8, 0.8); g.connect(p); out = p; }
        this._fx(out, ix.fxk && ix.fxk[key]).connect(this.bus()); src.start();
      } catch (err) { /* stay silent */ }
    }, () => {});
    return true;
  }

  // length in seconds of a recorded bark line for this voice, or 0
  clipLen(voice, text) { const e = this.index && this.index.keys[barkKey(voice, text)]; return e ? e[1] / 1000 : 0; }

  // ---- radio breaks: a list of [who, text] lines played back to back through the car radio. Returns total seconds.
  radio(lines) {
    const ix = this.index, A = G.audio; if (!ix || !this.enabled || !A || !A.ready) return 0;
    this.stopRadio();
    const tok = this.rad = { srcs: [], t0: now(), dur: 0 }; let at = 0.35, any = false;
    for (const [who, text] of lines) {
      const key = lineKey(who, text), e = ix.keys[key]; if (!e) continue;
      const start = at, len = e[1] / 1000; at += len + 0.32; any = true;
      this._clip(ix.groups[e[0]], key, true).then((c) => {
        if (!c || this.rad !== tok) return;
        try {
          const ctx = A.ctx, off = now() - tok.t0 - start; if (off > len - 0.3) return;
          const src = ctx.createBufferSource(), g = ctx.createGain(); src.buffer = c.buf; g.gain.value = 1.15 * (G.settings.music ?? 1);
          src.connect(g); g.connect(A.musFilter); if (off >= 0) src.start(0, off); else src.start(ctx.currentTime - off);
          tok.srcs.push(src);
        } catch (err) { /* stay silent */ }
      }, () => {});
    }
    if (!any) { this.rad = null; return 0; }
    tok.dur = at; return at;
  }
  stopRadio() { const r = this.rad; if (!r) return; for (const s of r.srcs) { try { s.stop(); } catch (e) { /* ended */ } } this.rad = null; }

  // mouths are driven by the lip-sync tracks opened in say() / bark(): live analysis of the playing clip, else the
  // clip's loudness envelope with the text's visemes, else the text alone (lipsync.js)
  update(dt) {
    const n = now(), t = this.cur;
    if (t) {
      const A = G.audio; if (t.acc !== undefined) t.acc += dt;
      const el = t.src && A && A.ctx ? t.off + A.ctx.currentTime - t.ctx0 : t.acc !== undefined ? t.acc : n - t.t0; // a playing line on the audio clock, a silent one on frame time
      if (G.paused && t.src) this.stop();
      else if (el >= t.dur + 0.05) { if (t.ch) this.lip.end(t.ch); this.cur = null; }
    }
    const AC = G.audio && G.audio.ctx;
    for (let i = this.barks.length - 1; i >= 0; i--) { const b = this.barks[i], el = b.ctx0 !== undefined && AC ? AC.currentTime - b.ctx0 : n - b.t0 - 0.6; if (el >= b.dur) { if (b.ch) this.lip.end(b.ch); this.barks.splice(i, 1); } }
    if (this.rad && (G.paused || n - this.rad.t0 > this.rad.dur + 0.5)) this.stopRadio();
    this.lip.update(dt);
  }
}
