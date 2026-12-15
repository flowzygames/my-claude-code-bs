// Lite: the graphics preset below Low, for school Chromebooks and other weak laptops (a Celeron / Pentium Silver / N100 or a
// MediaTek Kompanio, an integrated GPU, 4 GB of memory, a 1366x768 screen). Kept apart from renderer.js the way handheld.js is:
// the preset is added to QUALITY from here, auto-detection gets a picker, and the renderer calls two hooks (G.liteInit after
// it made the scene, G.litePre before each frame is drawn).
//
// What Lite does, and why (measured on a 4x CPU-throttled Chromium with a software rasteriser; README, "Chromebooks and
// slow laptops"):
//   pixels    one pass straight to the canvas at about half a megapixel (the canvas is stretched to the window by CSS), no
//             multisampling, no post chain; the dynamic resolution controller from handheld.js holds 30 fps by moving the
//             scale between 60 % and 100 % of that
//   lights    every lit pixel used to loop over ~13 point lights and 4 spot lights that exist for cutscenes, interiors,
//             muzzle flashes and torches, nearly all of them dark at any moment. On Lite those lights are taken off the
//             renderer's list and the brightest few are copied into a fixed set of stand-ins (3 point, 1 spot), so every
//             shader is compiled once, for 4 lights, and uploads 4 lights' worth of uniforms per material
//   scene     three.js recomputes the world matrix of every object in the scene graph every frame, hidden or not (5,000
//             objects; a third of the render call's time on a slow CPU). On Lite hidden branches are skipped
//   distance  fog and the far plane at 380 m, the detailed city within 95 m, props, people and cars drawn nearer and simpler
//   density   8 cars, 8 pedestrians, 6 parked cars; shorter spawn and despawn distances
//   sim       nobody outside the view is posed, distant people and traffic think less often, fewer cars around the player
//             are rigid bodies, the minimap redraws 8 times a second, no rooms are built for doors a car drives past (the
//             Lite fields below are read in character.js, peds.js, traffic.js, vehphys.js, vehicles.js, hud.js, hero.js;
//             lod.js and inworld.js have their own Lite rows)
import * as THREE from 'three';
import { G } from '../g.js';
import { QUALITY, presetPickers, gpuInfo } from './renderer.js';

// Settings > Frame rate on Lite: the frame rate the resolution controller holds, the render budget at full scale (pixels)
// and the lowest scale it may drop to. The frame rate comes first: Balanced asks for 40 and gives resolution up for it
// (0.42 MP on a 1366x768 screen is 864x486; its 55 % floor is 475x267), Performance starts lower still.
export const LITE_MODES = {
  performance: { target: 50, budget: 0.3e6, min: 0.6, label: 'Performance (50)' },
  balanced: { target: 40, budget: 0.42e6, min: 0.55, label: 'Balanced (40)' },
  quality: { target: 28, budget: 0.72e6, min: 0.65, label: 'Quality (28)' },
};

QUALITY.lite = {
  ...QUALITY.low, id: 'lite', level: 0, name: 'Lite', lite: true,
  // picture: straight to a low-resolution canvas, no multisampling, no shadow maps, no post chain
  pixelRatio: 1, budget: 0.5e6, lowRes: true, noAA: true, dynRes: true, dynModes: LITE_MODES, post: false, shadows: false, msaa: 0,
  tex: 256, aniso: 1, far: 380, fog: 0.0046, rain: 250,
  lightSlots: { point: 3, spot: 1 }, flatEvery: 20,
  // ambient life (missions spawn what they need on top of this)
  traffic: 8, peds: 8, parked: 6, animals: 4,
  trafficSpawn: [55, 130, 160], trafficGone: [165, 270], parkR: [120, 125, 165], pedGone: [70, 110],
  // characters: metres to the mid and far body tiers, the furthest one drawn, how many may use the detailed tier (two in a
  // cutscene), hair out to charAtt and hats / glasses / garment shells out to charAttFar; nobody outside the view is posed
  charNear: 6, charMid: 13, charFar: 60, charMaxNear: 1, charAtt: 34, charAttFar: 20, heroHeads: 2,
  // vehicles: metres to the low-detail car, how many detailed ones, the radius inside which traffic becomes rigid bodies
  vehLod: 17, vehHi: 3, dynIn: 30, dynOut: 44,
  // interface and streaming
  radarEvery: 0.125,
};

// ------------------------------------------------------------------------------------------------ detection
// A Chromebook, or a desktop / laptop with little memory or few cores and a weak integrated or software GPU.
const WEAK_GPU = /mali|powervr|adreno|videocore|llvmpipe|swiftshader|softpipe|software|basic render|gemini ?lake|jasper ?lake|apollo ?lake|bay ?trail|braswell|cherry ?trail|alder ?lake-n|\b(glk|jsl|apl|byt|bsw|chv|adl-n)\b|intel(\(r\))? u?hd graphics|stoney|radeon(\(tm\))? r[2-7]\b|vega 3\b|radeon(\(tm\))? graphics/i;
const STRONG_GPU = /nvidia|geforce|rtx|gtx|radeon (rx|pro)|iris(\(r\))? (xe|plus|pro)|arc(\(tm\))? a\d|apple m\d/i;
export function isChromeOS(ua) { try { return /\bCrOS\b/.test(ua ?? navigator.userAgent ?? ''); } catch (e) { return false; } }
// ctx: { touch, mem (GB, navigator.deviceMemory), cores, gpu: { renderer, soft, discrete } } and, for tests, ua
export function weakMachine(ctx) {
  const s = (ctx.gpu && ctx.gpu.renderer) || '';
  if (isChromeOS(ctx.ua)) return !(STRONG_GPU.test(s) && ctx.mem >= 8 && ctx.cores >= 8) ? 'chromebook' : ''; // (a high-end Chromebook keeps the normal ladder)
  if (ctx.touch) return ''; // phones and tablets have their own presets
  if (!(ctx.mem <= 4 || ctx.cores <= 4)) return '';
  if (ctx.gpu && ctx.gpu.discrete) return '';
  return WEAK_GPU.test(s) || (ctx.gpu && ctx.gpu.soft) ? 'weak laptop' : '';
}
// (unshift after handheld.js did: a touch Chromebook with a 1280x800 panel is not a gaming handheld. Handheld mode set to
// On by hand still wins.)
presetPickers.unshift((ctx) => { if (G.settings && G.settings.handheld === 'on') return null; const why = weakMachine(ctx); if (!why) return null; G.liteWhy = why; return QUALITY.lite; });

// ------------------------------------------------------------------------------------------------ lights
// The real point and spot lights never reach the renderer (their layer mask is cleared, which three.js checks before it
// lists a light); each frame the ones that matter most near the camera are copied into the stand-ins.
const _p = new THREE.Vector3(), _t = new THREE.Vector3();
class LiteLights {
  constructor(scene, slots) {
    this.scene = scene; this.real = []; this.pt = []; this.sp = [];
    for (let i = 0; i < slots.point; i++) { const l = new THREE.PointLight(0xffffff, 0, 10, 2); l.name = 'litePoint' + i; l.userData.liteSlot = true; l.position.set(0, -500, 0); this.pt.push(l); }
    for (let i = 0; i < slots.spot; i++) { const l = new THREE.SpotLight(0xffffff, 0, 10, 0.5, 0.5, 2); l.name = 'liteSpot' + i; l.userData.liteSlot = true; l.target.userData.liteSlot = true; l.position.set(0, -500, 0); this.sp.push(l); }
    // every light attached from now on is caught here (lights made by systems that start later, or per room)
    const self = this, add = THREE.Object3D.prototype.add;
    THREE.Object3D.prototype.add = function (...a) { for (let i = 0; i < a.length; i++) { const o = a[i]; if (o && o.isLight) self.take(o); } return add.apply(this, a); };
    scene.traverse((o) => { if (o.isLight) this.take(o); });
    for (const l of [...this.pt, ...this.sp]) { scene.add(l); if (l.target) scene.add(l.target); }
  }
  take(l) {
    if (!(l.isPointLight || l.isSpotLight) || l.userData.liteSlot || l.userData.liteReal) return;
    l.userData.liteReal = true; this.real.push(l);
  }
  // is this light in the game's scene (then it leaves the renderer's list for good), switched on, and under something shown?
  _live(l) {
    let o = l.parent, shown = l.visible; if (!o) return false;
    while (o) { if (o === this.scene) break; if (!o.visible) shown = false; o = o.parent; }
    if (!o) return false; // (a light of some other scene: the map, a weapon preview. Left alone.)
    if (!l._liteOut) { l._liteOut = true; l.layers.disableAll(); l.castShadow = false; }
    return shown && l.intensity > 0;
  }
  update(cam) {
    const R = this.real, cx = cam.position.x, cy = cam.position.y, cz = cam.position.z;
    let np = 0, ns = 0; const P = this._P || (this._P = []), S = this._S || (this._S = []);
    for (let i = R.length - 1; i >= 0; i--) {
      const l = R[i];
      if (!this._live(l)) { l._liteScore = 0; continue; }
      if (l.parent === this.scene) _p.copy(l.position); else l.getWorldPosition(_p);
      const d = Math.hypot(_p.x - cx, _p.y - cy, _p.z - cz), reach = l.distance > 0 ? l.distance : 60;
      if (d > reach + 90) { l._liteScore = 0; continue; } // lights the far room the player is not in
      l._liteScore = l.intensity * (l.isSpotLight ? 0.4 : 1) / (1 + Math.max(0, d - reach * 0.5) * 0.08); l._lx = _p.x; l._ly = _p.y; l._lz = _p.z;
      if (l.isSpotLight) S[ns++] = l; else P[np++] = l;
    }
    P.length = np; S.length = ns;
    if (np > this.pt.length) P.sort((a, b) => b._liteScore - a._liteScore);
    if (ns > this.sp.length) S.sort((a, b) => b._liteScore - a._liteScore);
    for (let i = 0; i < this.pt.length; i++) {
      const s = this.pt[i], l = P[i];
      if (!l) { if (s.intensity !== 0) { s.intensity = 0; s.position.set(0, -500, 0); } continue; }
      s.position.set(l._lx, l._ly, l._lz); s.color.copy(l.color); s.intensity = l.intensity; s.distance = l.distance; s.decay = l.decay;
    }
    for (let i = 0; i < this.sp.length; i++) {
      const s = this.sp[i], l = S[i];
      if (!l) { if (s.intensity !== 0) { s.intensity = 0; s.position.set(0, -500, 0); } continue; }
      s.position.set(l._lx, l._ly, l._lz); s.color.copy(l.color); s.intensity = l.intensity; s.distance = l.distance; s.decay = l.decay; s.angle = l.angle; s.penumbra = l.penumbra;
      if (l.target.parent && l.target.parent !== this.scene) l.target.getWorldPosition(_t); else _t.copy(l.target.position);
      s.target.position.copy(_t);
    }
    this.livePoint = np; this.liveSpot = ns;
  }
}

// ------------------------------------------------------------------------------------------------ scene graph
// World matrices for what is shown only. A hidden branch is left alone and marked, so the frame it is shown again it and
// everything under it is brought up to date. Cameras and other classes with their own updateMatrixWorld keep it.
const BASE = THREE.Object3D.prototype.updateMatrixWorld;
function walk(o, force) {
  if (o.visible === false) { if (o.matrixWorldNeedsUpdate === false) o.matrixWorldNeedsUpdate = true; return; }
  if (o.updateMatrixWorld !== BASE) { o.updateMatrixWorld(force); return; }
  if (o.matrixAutoUpdate) o.updateMatrix();
  if (o.matrixWorldNeedsUpdate || force) {
    if (o.matrixWorldAutoUpdate === true) { if (o.parent === null) o.matrixWorld.copy(o.matrix); else o.matrixWorld.multiplyMatrices(o.parent.matrixWorld, o.matrix); }
    o.matrixWorldNeedsUpdate = false; force = true;
  }
  const ch = o.children;
  for (let i = 0, n = ch.length; i < n; i++) walk(ch[i], force);
}

// ------------------------------------------------------------------------------------------------ hooks
// ------------------------------------------------------------------------------------------------ small things far away
// Fixtures that are always in the scene as many little meshes (the gun-store signs, the mod shops' fronts, the safehouse
// garage doors) are hidden past a distance: each of their meshes was a draw call whenever it fell inside the view.
const FAR_GROUPS = /^(modshop |garage door )/, FAR_PARENTS = /^(gun store signs)$/, _bx = new THREE.Box3(), _bc = new THREE.Vector3(), _bs = new THREE.Sphere();
class FarHide {
  constructor(scene) { this.scene = scene; this.items = []; this.t = 0; this.n = 0; }
  _take(o) { if (o.userData.liteFar) return; o.userData.liteFar = true; _bx.setFromObject(o); if (_bx.isEmpty()) return; _bx.getBoundingSphere(_bs); this.items.push({ o, x: _bs.center.x, z: _bs.center.z, r: _bs.radius + 115 }); }
  update(cam, dt) {
    if ((this.t -= dt) > 0) return; this.t = 0.4;
    if (this.n++ % 8 === 0) for (const o of this.scene.children) { if (FAR_GROUPS.test(o.name)) this._take(o); else if (FAR_PARENTS.test(o.name)) for (const c of o.children) this._take(c); }
    const cx = cam.position.x, cz = cam.position.z;
    for (const it of this.items) { const show = (it.x - cx) ** 2 + (it.z - cz) ** 2 < it.r * it.r; if (it.o.visible !== show) it.o.visible = show; }
  }
}

export const Lite = { lights: null, far: null, on: false };
G.liteDetect = weakMachine; // (tests: G.liteDetect({ ua, touch, mem, cores, gpu: { renderer, soft, discrete } }))
// A Chromebook whose owner picked Low, Medium or High by hand before Lite existed (hunting for frames) is moved to Auto,
// which now means Lite there: once, with a note on screen, and never again after that (settings.liteSeen). main.js calls
// this after the stored settings are read and before a ?q= in the address is applied.
G.liteMigrate = () => {
  try {
    const s = G.settings; if (!s || s.liteSeen || s.handheld === 'on' || !['low', 'medium', 'high', 'ultra'].includes(s.quality)) return;
    const touch = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
    if (weakMachine({ touch, mem: navigator.deviceMemory || 8, cores: navigator.hardwareConcurrency || 8, gpu: gpuInfo() }) !== 'chromebook') return;
    Lite.movedFrom = s.quality; s.quality = 'auto';
  } catch (e) { /* ignore */ }
};
G.liteInit = () => {
  const q = G.quality; if (!q || !q.lite) return;
  Lite.on = true; G.lite = Lite;
  if (q.lightSlots) Lite.lights = new LiteLights(G.scene, q.lightSlots);
  Lite.far = new FarHide(G.scene);
  const scene = G.scene;
  scene.updateMatrixWorld = function (force) { // (an own property: the renderer calls scene.updateMatrixWorld() each frame)
    if (this.matrixAutoUpdate) this.updateMatrix();
    if (this.matrixWorldNeedsUpdate || force) { this.matrixWorld.copy(this.matrix); this.matrixWorldNeedsUpdate = false; force = true; }
    const ch = this.children; for (let i = 0, n = ch.length; i < n; i++) walk(ch[i], force);
  };
  try { document.documentElement.classList.add('lite'); } catch (e) { /* ignore */ }
};
G.litePre = (cam, dt) => {
  if (Lite.lights) Lite.lights.update(cam);
  if (Lite.far) Lite.far.update(cam, dt || 0.016);
  if (!Lite.noted && G.mode === 'play' && G.save && G.hud && G.settings) { // remember that this machine has met Lite (see G.liteMigrate)
    Lite.noted = true;
    if (!G.settings.liteSeen) { G.settings.liteSeen = true; try { G.save.saveSettings(); } catch (e) { /* ignore */ } }
    if (Lite.movedFrom) { try { G.hud.toast('Lite graphics', 'Picked for this Chromebook. Settings has the others.', '#8fd0ff', 6); } catch (e) { /* ignore */ } }
  }
};
