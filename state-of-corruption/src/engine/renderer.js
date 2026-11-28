// Renderer, quality presets and post-processing
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { G } from '../g.js';

export const QUALITY = {
  low: { id: 'low', level: 0, name: 'Low', pixelRatio: 1, tex: 256, aniso: 2, shadows: false, shadowMap: 0, shadowRange: 0, bloom: false, env: false, far: 700, fog: 0.0026, rain: 500, traffic: 16, peds: 16, parked: 10, msaa: 0 },
  medium: { id: 'medium', level: 1, name: 'Medium', pixelRatio: 1.25, tex: 512, aniso: 4, shadows: true, shadowMap: 1024, shadowRange: 70, bloom: true, env: true, far: 1200, fog: 0.0015, rain: 1200, traffic: 24, peds: 26, parked: 14, msaa: 2 },
  high: { id: 'high', level: 2, name: 'High', pixelRatio: 1.75, tex: 512, aniso: 8, shadows: true, shadowMap: 2048, shadowRange: 95, bloom: true, env: true, far: 2000, fog: 0.00105, rain: 2000, traffic: 32, peds: 36, parked: 17, msaa: 4 },
};

export function pickQuality(setting) {
  if (QUALITY[setting]) return QUALITY[setting];
  const touch = G.isTouch;
  const small = Math.min(window.innerWidth, window.innerHeight) < 700;
  if (touch && small) return QUALITY.low;
  if (touch) return QUALITY.medium;
  return QUALITY.high;
}

let composer = null, bloom = null;

export function initRenderer() {
  G.isTouch = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
  const q = G.quality = { ...pickQuality(G.settings.quality) };
  const canvas = document.getElementById('game');
  const r = G.renderer = new THREE.WebGLRenderer({ canvas, antialias: !q.bloom, powerPreference: 'high-performance', stencil: false });
  q.pixelRatio = Math.min(q.pixelRatio, window.devicePixelRatio || 1);
  r.setPixelRatio(q.pixelRatio);
  r.setSize(window.innerWidth, window.innerHeight, false);
  r.outputColorSpace = THREE.SRGBColorSpace;
  r.toneMapping = THREE.ACESFilmicToneMapping;
  r.toneMappingExposure = 1.05;
  r.shadowMap.enabled = q.shadows;
  r.shadowMap.type = THREE.PCFSoftShadowMap;
  G.scene = new THREE.Scene();
  G.camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.35, q.far);
  G.scene.add(G.camera);
  if (q.bloom) {
    const size = r.getDrawingBufferSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: q.msaa });
    composer = new EffectComposer(r, rt);
    composer.addPass(new RenderPass(G.scene, G.camera));
    bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.4, 0.55, 1.0);
    composer.addPass(bloom);
    composer.addPass(new OutputPass());
  }
  G.bloom = bloom;
}

export function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  G.renderer.setPixelRatio(G.quality.pixelRatio);
  G.renderer.setSize(w, h, false);
  G.camera.aspect = w / h; G.camera.updateProjectionMatrix();
  if (composer) { composer.setPixelRatio(G.quality.pixelRatio); composer.setSize(w, h); }
}

export function render(dt) {
  if (composer) {
    if (bloom && G.sky) { const inside = G.sky.interior; bloom.strength = inside ? 0.2 : 0.26 + G.sky.night * 0.3; bloom.threshold = inside ? 1.15 : 1.0 - G.sky.night * 0.1; }
    composer.render(dt);
  } else G.renderer.render(G.scene, G.camera);
}

// Adaptive resolution: back off pixel ratio when the frame rate tanks
let slowT = 0, fastT = 0;
export function adaptQuality(dt, fps) {
  const q = G.quality;
  if (fps < 26) { slowT += dt; fastT = 0; } else if (fps > 50) { fastT += dt; slowT = 0; } else { slowT = Math.max(0, slowT - dt); }
  if (slowT > 4 && q.pixelRatio > 0.6) { q.pixelRatio = Math.max(0.6, q.pixelRatio - 0.2); slowT = 0; resize(); }
}
