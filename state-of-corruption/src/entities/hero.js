// Hero heads: high-detail heads for the named cast, swapped onto a character's head transform when it is close to the
// camera or in a cutscene. Each cast member gets a sculpted head (herosdf / herogeo / heromesh), baked skin maps
// (herotex), physical skin / eye / hair shaders (heroshader) and hair, brows, beard, hats and glasses (herohair),
// all built once and cached. This module picks who gets one, drives the face (visemes from the voice envelope,
// expressions, blinks, gaze, saccades) and lights close-ups with a soft-shadowed key, a fill and an eye catchlight.
//
// Interface with the character system (character.js):
//   ch.headNode()  -> THREE.Object3D whose matrixWorld is the head frame (origin at the head pivot on top of the neck,
//                     +Y up the face, +Z out of the face, +X the character's left, scaled by look.height; the eyes sit
//                     at (+-0.0315, 0.085, 0.064)); node.visible and node.userData.frame === G.frame while it is drawn
//   ch.hideHead    -> set true while a hero head is attached; the character system folds its own head, hair, hats,
//                     beard and glasses away
//   ch.talk (0..1 mouth envelope), ch.expr ('neutral' | 'smile' | 'angry' | 'sad' | 'fear' ...), ch.lookAt ({x,y,z})
// Cast members are recognised by ch.isPlayer (Vincent) or ch.look.castId (set by storykit's look()).
import * as THREE from 'three';
import { G } from '../g.js';
import { buildHero, SHAPES } from './heromesh.js';
import { castParams, shadeParams, CAST_IDS } from './heroparams.js';
import { bakeSkin } from './herotex.js';
import { skinMaterial, eyeMaterial, eyeGeometry, lashMaterial, mouthMaterial, teethMaterial, tongueMaterial, DITHER_U } from './heroshader.js';
import { buildHair } from './herohair.js';

const SI = Object.fromEntries(SHAPES.map((s, i) => [s, i]));
const _fwd = new THREE.Vector3(), _away = new THREE.Vector3(), _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _fr = new THREE.Frustum(), _pm = new THREE.Matrix4(), _sp = new THREE.Sphere();
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
// contract: where the eye midpoint sits in the head frame
const EYE_IN_NODE = [0, 0.085, 0.064];

// mouth shapes for speech (weights on the morph targets)
const VIS = {
  AA: { jaw: 0.55, wide: 0.12, loLip: 0.25 }, E: { jaw: 0.3, wide: 0.55, upLip: 0.15 }, I: { jaw: 0.16, wide: 0.85, upLip: 0.12, loLip: 0.1 },
  O: { jaw: 0.42, pucker: 0.6 }, U: { jaw: 0.14, pucker: 0.95 }, MBP: { press: 0.85 }, FV: { fv: 0.95, jaw: 0.06, upLip: 0.12 },
  L: { jaw: 0.32, upLip: 0.12, wide: 0.15 }, CH: { jaw: 0.1, pucker: 0.45, upLip: 0.32, loLip: 0.3 },
};
const VIS_SEQ = ['AA', 'E', 'O', 'I', 'AA', 'MBP', 'E', 'L', 'U', 'FV', 'AA', 'CH', 'E', 'O', 'I', 'MBP'];
// the lip-sync visemes (engine/lipsync.js) as morph weights: f = held whenever the viseme is on, o = scaled by how open
const VKEYS = ['AA', 'E', 'O', 'FV', 'MBP'];
const MOUTH = {
  AA: { f: { wide: 0.04 }, o: { jaw: 0.62, loLip: 0.24, wide: 0.08, upLip: 0.05 } },
  E: { f: { wide: 0.42, upLip: 0.08 }, o: { jaw: 0.3, wide: 0.18, upLip: 0.08, loLip: 0.05 } },
  O: { f: { pucker: 0.55 }, o: { jaw: 0.38, pucker: 0.32 } },
  FV: { f: { fv: 0.95, upLip: 0.1 }, o: { jaw: 0.08 } },
  MBP: { f: { press: 0.85 }, o: {} },
};
const EXPR = {
  neutral: {}, smile: { smile: 0.8, squint: 0.32, browUp: 0.08, wide: 0.1 }, angry: { browDown: 0.9, sneer: 0.28, squint: 0.3, press: 0.25, frown: 0.25 },
  sad: { browIn: 0.85, frown: 0.65, blinkL: 0.18, blinkR: 0.18, press: 0.12 }, fear: { browIn: 0.75, browUp: 0.55, lidUp: 0.55, wide: 0.28, jaw: 0.08 }, // sad holds the lips together
  worried: { browIn: 0.7, browUp: 0.25, frown: 0.2, press: 0.15 }, surprised: { browUp: 0.95, lidUp: 0.8, jaw: 0.32, pucker: 0.2 }, smug: { smile: 0.4, squint: 0.2, browDown: 0.15 },
};

export class Heroes {
  constructor(scene) {
    this.scene = scene; this.assets = new Map(); this.inst = new Map(); this.queue = []; this.busy = null;
    this.maxHeads = 4; this.near = 6; this.stats = { active: 0, built: 0, tris: 0, bytes: 0, drawCalls: 0 };
    this.rig = new HeroRig(scene);
    this.eyeGeo = null; this.t = 0; this.enabled = true;
    G.heroes = this;
  }
  quality() { const lv = G.quality ? G.quality.level : 2; return lv === 0 ? { tex: 512, cheap: true, max: 2, a2c: false } : lv === 1 ? { tex: 1024, cheap: false, max: 3, a2c: false } : { tex: 1024, cheap: false, max: 4, a2c: true }; }
  castOf(c) { if (c.isPlayer) return 'vincent'; const l = c.look; if (!l) return null; const id = l.castId || l.heroId; return id && CAST_IDS.has(id) ? id : null; }
  // the top of this person's hero head (skin, hair, hat) in the head frame, for seating under a car roof (character.js)
  crownOf(c) {
    const id = this.castOf(c), a = id && this.assets.get(id); if (!a) return null;
    if (!a.crown) { // every vertex within 6 cm of the top, in the head frame (character.js keeps the highest few)
      const oy = EYE_IN_NODE[1], oz = EYE_IN_NODE[2] + (a.P.eyeDepth || 0), geos = [a.H.geo, ...a.hair.meshes.map((m) => m.geo)]; let my = -9;
      for (const g of geos) { const p = g.attributes.position.array; for (let i = 1; i < p.length; i += 3) if (p[i] > my) my = p[i]; }
      const out = []; for (const g of geos) { const p = g.attributes.position.array; for (let i = 0; i < p.length; i += 3) if (p[i + 1] > my - 0.06) out.push([p[i], p[i + 1] + oy, p[i + 2] + oz]); }
      a.crown = out;
    }
    return a.crown;
  }
  // ---------------------------------------------------------------------------------------------------------------
  // asset building: one step per frame so a new cast member costs a few short hitches, not one long one
  request(id, look) { if (this.assets.has(id) || this.queue.some((q) => q.id === id) || (this.busy && this.busy.id === id)) return; this.queue.push({ id, look, step: 0 }); }
  _build() {
    if (!this.busy) this.busy = this.queue.shift(); const b = this.busy; if (!b) return;
    const Q = this.quality();
    try {
      if (b.step === 0) { b.P = castParams(b.id, b.look); b.H = buildHero(b.P); b.step = 1; return; }
      if (b.step === 1) { b.maps = bakeSkin(G.renderer, b.H, shadeParams(b.P), Q.tex); b.step = 2; return; }
      if (b.step === 2) {
        b.hair = buildHair(b.H, b.P, { a2c: Q.a2c && this._msaa() });
        const P = b.P, cheap = Q.cheap;
        const mats = [skinMaterial(b.maps, { cheap, scatter: P.scatter, sheen: P.sheenC }), mouthMaterial(), teethMaterial(), tongueMaterial(), lashMaterial({ color: P.lashC ?? 0x120c08, a2c: Q.a2c && this._msaa() })];
        const eyeOpts = { iris: P.iris, iris2: P.iris2, sclera: P.sclera, cheap };
        const geo = b.H.geo; geo.computeBoundingSphere(); geo.boundingSphere.radius += 0.04;
        this.assets.set(b.id, { id: b.id, P, H: b.H, maps: b.maps, mats, eyeOpts, hair: b.hair, bytes: b.maps.bytes, tris: geo.index.count / 3 + (b.hair.tris || 0), used: this.t });
        this.stats.built++; this.busy = null; this._evict();
      }
    } catch (e) { console.error('hero head build failed', b.id, e); this.assets.set(b.id, null); this.busy = null; }
  }
  _msaa() { try { const p = G.gfx && G.gfx.post; return !!(p && p.sceneRT && p.sceneRT.samples > 0); } catch (e) { return false; } }
  // Which of the cast a head is worth having for: the player, whoever is near the camera (or in the scene), nearest first,
  // and no more of them than fit in the cache. Everybody named anywhere in the neighbourhood used to be asked for: with
  // one more of them about than the cache holds, a head was thrown away as another was finished, missed, and built
  // again, for as long as you stood there (Lite holds three: Rosa's Diner in mid-story ran at a twentieth of its speed).
  _ask(cam, cine) {
    const lite = !!(G.quality && G.quality.lite), reach = cine ? 40 : lite ? 0 : 26, W = this._wantL || (this._wantL = []); W.length = 0;
    const m = G.missions && G.missions.active, far = m ? Math.max(reach, lite ? 14 : 34) : reach; // (a job is on: ready for its next scene)
    for (const c of G.chars.list) { const id = this.castOf(c); if (!id || c.visible === false && !c.isPlayer) continue; const d = c.isPlayer ? 0 : Math.hypot(c.x - cam.position.x, c.z - cam.position.z); if (d <= far) W.push({ id, look: c.look, d }); }
    W.sort((a, b) => a.d - b.d); const cap = this._keep(), seen = this._seen || (this._seen = new Set()); seen.clear();
    for (const w of W) { if (seen.size >= cap) break; if (seen.has(w.id)) continue; seen.add(w.id); const a = this.assets.get(w.id); if (a === undefined) this.request(w.id, w.look); else if (a) a.need = this.t; }
    // asked for a while ago and walked off since: not worth building any more
    for (let i = this.queue.length - 1; i >= 0; i--) if (!seen.has(this.queue[i].id) && this.queue[i].id !== 'vincent') this.queue.splice(i, 1);
  }
  _keep() { return G.quality && G.quality.lite ? 4 : 6; }
  _evict() {
    const keep = this._keep(), list = [...this.assets.values()].filter(Boolean); if (list.length <= keep) return;
    const at = (a) => Math.max(a.used || 0, a.need || 0); list.sort((a, b) => at(a) - at(b));
    for (const a of list.slice(0, list.length - keep)) { if (a.id === 'vincent' || [...this.inst.values()].some((i) => i.asset === a)) continue; for (const t of a.maps.targets) t.dispose(); a.H.geo.dispose(); for (const m of a.mats) m.dispose(); this.assets.delete(a.id); }
  }
  // ---------------------------------------------------------------------------------------------------------------
  update(dt, cam) {
    this.t += dt;
    { const p = G.gfx && G.gfx.post; DITHER_U.uDitherOn.value = p && p.taaOn ? 1 : 0; DITHER_U.uDitherT.value = p ? p.frame % 64 : 0; }
    if (!this.enabled || !G.chars) { this._releaseAll(); return; }
    if (G.noRender) { // headless runs: keep building the cast's assets, attach nothing
      this._releaseAll();
      this._ask(cam, G.mode === 'cutscene');
      if (this.queue.length || this.busy) this._build();
      return;
    }
    const Q = this.quality(); this.maxHeads = Q.max;
    const cine = G.mode === 'cutscene' || (G.cam && G.cam.mode === 'cine');
    if (G.quality.lite) this.maxHeads = cine ? Math.min(Q.max, G.quality.heroHeads ?? 2) : 0; // Lite: close-up heads in cutscenes only, two at most; they are still built ahead of the scene (lite.js)
    _pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); _fr.setFromProjectionMatrix(_pm);
    const zoom = clamp(50 / (cam.fov || 50), 0.8, 2.2);
    const want = [];
    for (const c of G.chars.list) {
      const id = this.castOf(c); if (!id) continue;
      const as = this.assets.get(id);
      if (as && c.look.skin !== as.P.skin) { if (!c.look.castId) c.look.castId = id; c.look.skin = as.P.skin; } // the body (neck, chest, hands) wears the head's skin tone
      const node = c.headNode ? c.headNode() : null;
      const live = node && node.visible !== false && node.userData && node.userData.frame === G.frame;
      if (!live) continue;
      node.updateMatrixWorld();
      _v.setFromMatrixPosition(node.matrixWorld);
      const d = _v.distanceTo(cam.position);
      if (d > (cine ? 16 : this.near * zoom)) continue;
      _sp.center.copy(_v); _sp.radius = 0.3; if (!_fr.intersectsSphere(_sp)) continue;
      want.push({ c, id, node, d });
    }
    want.sort((a, b) => a.d - b.d);
    this._ask(cam, cine);
    // the player's head is built first, even before he is near the camera
    if (!this.assets.has('vincent') && G.player && G.player.ch) this.request('vincent', G.player.ch.look);
    if (this.queue.length || this.busy) this._build();
    const keep = new Set();
    for (const w of want) {
      if (keep.size >= this.maxHeads) break;
      const a = this.assets.get(w.id); if (!a) continue;
      keep.add(w.c);
      let I = this.inst.get(w.c);
      if (!I) { I = this._attach(w.c, a); this.inst.set(w.c, I); }
      I.node = w.node; I.d = w.d; a.used = this.t;
    }
    for (const [c, I] of this.inst) if (!keep.has(c)) this._release(c, I);
    // drive and place
    let tris = 0, bytes = 0, calls = 0; let focus = null; cam.getWorldDirection(_fwd);
    for (const [c, I] of this.inst) {
      this._animate(I, c, dt, cine);
      this._place(I);
      tris += I.asset.tris; bytes += I.asset.bytes; calls += I.calls;
      // the subject: the face nearest the lens axis (and the lens)
      _v.set(EYE_IN_NODE[0], EYE_IN_NODE[1], EYE_IN_NODE[2]).applyMatrix4(I.root.matrix); I.eyeW = I.eyeW || new THREE.Vector3(); I.eyeW.copy(_v);
      _v2.copy(_v).sub(cam.position); const dist = _v2.length(); I.off = _fwd.angleTo(_v2) + dist * 0.04;
      // a head seen from behind (the near shoulder of an over-the-shoulder shot) is never the subject: the light and the
      // focus belong to the face the lens can see
      I.away = _away.set(0, 0, 1).transformDirection(I.root.matrix).dot(_v2) > 0; if (I.away) I.off += 1;
      if (!focus || I.off < focus.off) focus = I;
    }
    this.stats.active = this.inst.size; this.stats.tris = tris; this.stats.bytes = bytes; this.stats.drawCalls = calls;
    this.rig.update(dt, cam, cine ? focus : null, this.inst, Q);
    // depth of field: in a close shot, pull focus onto the subject's eyes (G.cam.dofFocus is read by the renderer)
    if (cine && focus && !focus.away && G.cam && G.mode === 'cutscene' && _fwd.angleTo(_v2.copy(focus.eyeW).sub(cam.position)) < 0.32) G.cam.dofFocus = cam.position.distanceTo(focus.eyeW);
  }
  _releaseAll() { for (const [c, I] of this.inst) this._release(c, I); }
  _release(c, I) { c.hideHead = false; this.scene.remove(I.root); for (const e of I.eyes) e.material.dispose(); this.inst.delete(c); }
  _attach(c, a) {
    const P = a.P, root = new THREE.Group(); root.matrixAutoUpdate = false; root.name = 'hero:' + a.id;
    const face = new THREE.Group(); face.position.set(EYE_IN_NODE[0], EYE_IN_NODE[1], EYE_IN_NODE[2] + P.eyeDepth); root.add(face);
    const head = new THREE.Mesh(a.H.geo, a.mats); head.name = 'heroHead'; head.castShadow = !!(G.quality && G.quality.shadows); face.add(head);
    if (!this.eyeGeo) this.eyeGeo = eyeGeometry(G.quality && G.quality.level === 0 ? 24 : 40);
    const eyes = [];
    for (const s of [1, -1]) {
      const m = eyeMaterial(a.eyeOpts); // one per eye (gaze and lid uniforms differ); same program for all
      const e = new THREE.Mesh(this.eyeGeo, m); e.position.set(a.H.L.eye[0] * s, a.H.L.eye[1], a.H.L.eye[2]); e.name = 'heroEye'; face.add(e); eyes.push(e);
    }
    const hair = [];
    for (const h of a.hair.meshes) { const m = new THREE.Mesh(h.geo, h.mat); m.castShadow = !!(G.quality && G.quality.shadows) && h.shadow; m.name = 'heroHair:' + h.name; if (h.mat.userData.depth) m.customDepthMaterial = h.mat.userData.depth; if (h.morph) m.morphTargetInfluences = head.morphTargetInfluences; face.add(m); hair.push(m); }
    this.scene.add(root);
    c.hideHead = true;
    const calls = a.H.geo.groups.length + 2 + a.hair.meshes.length;
    return { c, asset: a, root, face, head, eyes, hair, calls, node: null, d: 0, s: makeState(P), w: new Float32Array(SHAPES.length) };
  }
  _place(I) {
    // head frame, then a tiny bit of life on top (the body's own head motion carries the big moves)
    const s = I.s;
    _e.set(s.nod, s.turn, s.tilt, 'YXZ'); _q.setFromEuler(_e);
    _m.compose(_v.set(0, 0, 0), _q, _v2.set(1, 1, 1));
    I.root.matrix.multiplyMatrices(I.node.matrixWorld, _m);
    I.root.matrixWorldNeedsUpdate = true;
  }
  // ---------------------------------------------------------------------------------------------------------------
  _animate(I, c, dt, cine) {
    const s = I.s, P = I.asset.P, w = I.w;
    w.fill(0);
    // ---- speech (engine/lipsync.js): how open and which viseme, from the voice that is playing. Silent = lips closed.
    const LS = c.vis && c.vis.f >= G.frame - 2 ? c.vis : null, tg = s.tg;
    for (const k in tg) tg[k] = 0;
    if (LS) {
      const open = clamp(LS.open, 0, 1);
      for (const v of VKEYS) { const wv = LS[v]; if (wv > 0.001) { const M = MOUTH[v]; for (const k in M.f) tg[k] += wv * M.f[k]; for (const k in M.o) tg[k] += wv * M.o[k] * open; } }
      tg.jaw = Math.max(tg.jaw, 0.42 * open); // loud enough to hear is open enough to see
      if (LS.emph > s.emph) s.emph = LS.emph;
      if (LS.on && !s.wasOn && Math.random() < 0.45 && s.blink === 0) s.blink = 0.001; // people blink as they start a phrase
      s.wasOn = LS.on;
    } else {
      // something set ch.talk directly (no voice track): open on the envelope, a new viseme on every syllable
      const talk = clamp(c.talk || 0, 0, 1);
      const env = s.env = damp(s.env, talk, 22, dt), rate = (env - s.envPrev) / Math.max(dt, 1e-3); s.envPrev = env;
      if (env > 0.16 && s.low) { s.low = false; s.syl++; s.vis = VIS_SEQ[(s.syl * 7 + (s.seed * 13 | 0)) % VIS_SEQ.length]; if (env > 0.55 || rate > 6) s.emph = 1; }
      if (env < 0.08) s.low = true;
      const V = VIS[s.vis] || VIS.AA, open = Math.pow(env, 0.8);
      for (const k in V) tg[k] += k === 'press' ? V[k] * (1 - open) * 0.8 * (env > 0.02 ? 1 : 0) : V[k] * open;
      s.wasOn = false;
    }
    for (const k in tg) { s.vw[k] = damp(s.vw[k] || 0, tg[k], 30, dt); w[SI[k]] += s.vw[k]; }
    // ---- expression
    const ex = EXPR[c.expr] || EXPR.neutral, base = P.rest || {};
    for (const k of SHAPES) { const t = (ex[k] || 0) + (base[k] || 0); s.ew[k] = damp(s.ew[k] || 0, t, 5, dt); w[SI[k]] += s.ew[k]; }
    // emphasis lifts the brows a moment
    s.emph = Math.max(0, s.emph - dt * 2.2); w[SI.browUp] += 0.32 * s.emph * (c.expr === 'angry' ? 0.3 : 1);
    // ---- blinks: random, sometimes double, always on big gaze shifts
    s.blinkT -= dt;
    if (s.blinkT <= 0) { s.blink = 0.001; s.blinkT = s.double ? 0.18 : 1.6 + Math.random() * 4.2; s.double = !s.double && Math.random() < 0.2; }
    if (s.blink > 0) { s.blink += dt; if (s.blink > 0.17) s.blink = 0; }
    const bl = s.blink > 0 ? Math.sin(Math.PI * Math.min(1, s.blink / 0.17)) : 0;
    // ---- gaze: at the look-at target in head space, else idle wandering; micro-saccades on top
    let gy = 0, gp = 0;
    const LA = c.lookAt || (c.glance && c.glance.f >= G.frame - 2 ? c.glance : null); // a glance: the eyes dart to whoever is talking (lipsync.js)
    if (LA && I.node) {
      _m2.copy(I.root.matrixWorld).invert(); _v.set(LA.x, LA.y, LA.z).applyMatrix4(_m2); // in head frame
      _v.sub(_v2.set(EYE_IN_NODE[0], EYE_IN_NODE[1], EYE_IN_NODE[2]));
      gy = Math.atan2(_v.x, Math.max(0.05, _v.z)); gp = Math.atan2(_v.y, Math.hypot(_v.x, _v.z));
      s.dist = clamp(_v.length(), 0.3, 5);
    } else {
      s.wanderT -= dt; if (s.wanderT <= 0) { s.wanderT = 0.8 + Math.random() * 2.6; s.wy = (Math.random() - 0.5) * 0.35; s.wp = (Math.random() - 0.5) * 0.14 - 0.03; }
      gy = s.wy; gp = s.wp; s.dist = 3;
    }
    s.sacT -= dt; if (s.sacT <= 0) { s.sacT = 0.25 + Math.random() * 0.7; s.sx = (Math.random() - 0.5) * 0.03; s.sy = (Math.random() - 0.5) * 0.022; }
    gy = clamp(gy, -0.5, 0.5) + s.sx; gp = clamp(gp, -0.35, 0.32) + s.sy;
    // eyes snap (saccade) rather than drift
    const big = Math.abs(gy - s.gy) + Math.abs(gp - s.gp) > 0.25; if (big && s.blink === 0 && Math.random() < 0.35) { s.blink = 0.001; }
    s.gy = damp(s.gy, gy, 30, dt); s.gp = damp(s.gp, gp, 30, dt);
    // lids follow the gaze: up opens the upper lid, down lowers it
    w[SI.lidUp] += clamp(s.gp * 2.2, 0, 0.7); const down = clamp(-s.gp * 1.6, 0, 0.45);
    w[SI.blinkL] = clamp(w[SI.blinkL] + down + bl, 0, 1); w[SI.blinkR] = clamp(w[SI.blinkR] + down + bl, 0, 1);
    if (bl > 0.5) w[SI.lidUp] = 0;
    const conv = Math.atan2(0.032, s.dist);
    for (let k = 0; k < 2; k++) {
      const e = I.eyes[k], sg = k === 0 ? 1 : -1;
      e.rotation.set(-s.gp, s.gy - sg * conv * 0.9, 0, 'YXZ'); e.updateMatrix();
      const u = e.material.userData.u; u.uGaze.value.setFromMatrix4(e.matrix);
      const lidW = sg > 0 ? w[SI.blinkL] : w[SI.blinkR];
      u.uLidUp.value = 0.0043 + 0.0028 * w[SI.lidUp] - 0.0105 * lidW; u.uLidLo.value = -0.0052 + 0.0016 * w[SI.squint];
    }
    // ---- head micro-motion
    s.nod = damp(s.nod, 0.03 * s.emph + 0.004 * Math.sin(this.t * 0.7 + s.seed * 9), 9, dt); // a small nod on stressed syllables
    s.turn = 0.006 * Math.sin(this.t * 0.37 + s.seed * 4); s.tilt = 0.006 * Math.sin(this.t * 0.29 + s.seed * 7);
    // apply
    const inf = I.head.morphTargetInfluences;
    for (let k = 0; k < w.length; k++) inf[k] = clamp(w[k], -0.2, 1.1);
    void cine;
  }
}
function makeState(P) { return { env: 0, envPrev: 0, low: true, syl: 0, vis: 'AA', vw: {}, tg: { jaw: 0, wide: 0, loLip: 0, upLip: 0, pucker: 0, fv: 0, press: 0 }, wasOn: false, ew: {}, emph: 0, prevTalk: 0, closeT: 0, blinkT: 1 + Math.random() * 3, blink: 0, double: false, wanderT: 0, wy: 0, wp: 0, sacT: 0, sx: 0, sy: 0, gy: 0, gp: 0, dist: 3, nod: 0, turn: 0, tilt: 0, seed: P.seed || Math.random() }; }

// ---------------------------------------------------------------------------------------------------------------
// Close-up lighting. The cutscene rig (missions.js) already places a key and a rim; when a hero head is in a close
// shot this adds a shadow-casting soft spot that takes over most of the key (so the nose, brows and chin throw real
// contact shadows), a fill on the other side at about a quarter, and a small catchlight by the lens for the eyes. Colour
// and strength follow the location (the sky, the interior, the cutscene mood). A gentle teal / warm split is added
// to the grade through the sky's grade hook while the rig is up.
const MOOD_FILL = { night: 0x6a86c8, day: 0xb8c8e0, warm: 0xc89060, neon: 0x7a4ad0, cool: 0x9ab0d8, dawn: 0xa08ac0, storm: 0x5a76b8, fire: 0xa05030 };
class HeroRig {
  constructor(scene) {
    const k = this.key = new THREE.SpotLight(0xfff0e0, 0, 4, 0.36, 0.9, 1.6); k.name = 'heroKey';
    this.shadows = !!(G.quality && G.quality.shadows);
    if (this.shadows) { k.castShadow = true; k.shadow.mapSize.set(1024, 1024); k.shadow.bias = -0.0004; k.shadow.normalBias = 0.004; k.shadow.camera.near = 0.15; k.shadow.camera.far = 4; }
    this.fill = new THREE.PointLight(0x9ab0d8, 0, 4, 1.5); this.fill.name = 'heroFill';
    this.catch = new THREE.PointLight(0xffffff, 0, 2.4, 2); this.catch.name = 'heroCatch';
    for (const l of [k, this.fill, this.catch]) scene.add(l);
    scene.add(k.target);
    this.amt = 0; this.subj = new THREE.Vector3(); this.have = false;
  }
  update(dt, cam, focus, inst, Q) {
    const on = !!focus && (G.mode === 'cutscene' || (G.cam && G.cam.mode === 'cine'));
    this.amt = damp(this.amt, on ? 1 : 0, on ? 3 : 5, dt);
    for (const [, I] of inst) I.head.receiveShadow = this.amt > 0.05 && this.shadows && !Q.cheap;
    if (this.amt < 0.01) { this.amt = 0; this.key.intensity = 0; this.fill.intensity = 0; this.catch.intensity = 0; this.have = false; return; }
    if (focus) {
      _v.set(0, 0, 0).applyMatrix4(focus.head.matrixWorld); // eye midpoint, world
      if (!this.have) { this.subj.copy(_v); this.have = true; } else this.subj.lerp(_v, 1 - Math.exp(-dt * 10));
    }
    const e = this.subj, sky = G.sky, ckey = G.cam && G.cam.key;
    const mood = (G.missions && G.missions.rig && (G.missions.rig.mood || (G.missions.rig.auto && G.missions.rig.auto()))) || 'night';
    const dark = sky ? clamp(Math.max(sky.lampsOn || 0, sky.interior ? 0.62 : 0, 1 - (sky.daylight ?? 1)), 0, 1) : 0.5;
    // camera -> subject direction (horizontal)
    let dx = cam.position.x - e.x, dz = cam.position.z - e.z; const dd = Math.hypot(dx, dz) || 1; dx /= dd; dz /= dd;
    const camDist = cam.position.distanceTo(e), tight = camDist < 1.2;
    // key: take the cutscene key's side if it is up, else 38 degrees round from the lens, above the eyes
    let kx, kz; const keyOn = ckey && ckey.intensity > 0.01;
    if (keyOn) { kx = ckey.position.x - e.x; kz = ckey.position.z - e.z; const l = Math.hypot(kx, kz) || 1; kx /= l; kz /= l; }
    else { const a = 0.66; kx = dx * Math.cos(a) - dz * Math.sin(a); kz = dx * Math.sin(a) + dz * Math.cos(a); }
    const kr = tight ? 0.75 : 1.4;
    this.key.position.set(e.x + kx * kr, e.y + kr * 0.42, e.z + kz * kr); this.key.target.position.copy(e); this.key.target.updateMatrixWorld();
    const keyCol = keyOn ? ckey.color : _c.setHex(sky && sky.interior ? 0xffd9b0 : dark > 0.5 ? 0xffe0c0 : 0xfff2e2);
    this.key.color.copy(keyCol); this.key.distance = 0; this.key.decay = 2;
    // work in illuminance at the face (three's punctual lights fall off as intensity / d^decay)
    const share = 0.7 * this.amt, drives = keyOn && G.cam.cine && G.cam.cine.key < 0;
    let E;
    if (drives) { const dk = Math.max(0.05, ckey.position.distanceTo(e)); E = ckey.intensity / Math.pow(dk, ckey.decay || 2); ckey.intensity *= 1 - share; } // the spot takes over most of the rig's key so its shadows read
    else E = (0.35 + 1.6 * dark) * this.amt;
    const d2 = this.key.position.distanceToSquared(e);
    this.key.intensity = (drives ? E * share * 0.75 : E * 0.6) * d2; // a little under the rig's own key: skin shading carries more light than the old flat faces did
    // fill: opposite side, lower, about a quarter of the key, tinted by the ambient
    const fa = -1.1, fx = dx * Math.cos(fa) - dz * Math.sin(fa), fz = dx * Math.sin(fa) + dz * Math.cos(fa);
    this.fill.position.set(e.x + fx * 1.1, e.y - 0.12, e.z + fz * 1.1); this.fill.distance = 0; this.fill.decay = 2;
    this.fill.color.setHex(MOOD_FILL[mood] || 0x9ab0d8);
    this.fill.intensity = 0.24 * E * this.fill.position.distanceToSquared(e);
    // catchlight: small and weak, just above the lens (its job is the glint in the eyes)
    _v.set(0.05, 0.12, 0).applyQuaternion(cam.quaternion); this.catch.position.copy(cam.position).add(_v); this.catch.distance = 0; this.catch.decay = 2;
    this.catch.color.copy(this.key.color); this.catch.intensity = 0.05 * E * this.catch.position.distanceToSquared(e);
    // a gentle cutscene grade through the sky's grade (recomputed by the sky every frame, so this does not accumulate)
    const g = sky && sky.grade;
    if (g && g.shadowTint && g.highTint) { const a = this.amt * 0.9; g.shadowTint.r += -0.004 * a; g.shadowTint.g += 0.006 * a; g.shadowTint.b += 0.011 * a; g.highTint.r += 0.012 * a; g.highTint.g += 0.004 * a; g.highTint.b -= 0.008 * a; }
  }
}
const _c = new THREE.Color();
