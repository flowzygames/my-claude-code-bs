// Renderer, quality presets, adaptive quality and the post-processing chain
// (HDR scene target -> ambient occlusion -> dual-filter bloom -> light shafts -> tone map, grade, flare, grain)
import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { G } from '../g.js';

// pixelRatio is a cap (the device ratio is used when lower). post = HDR pipeline with bloom, grading and anti-aliasing.
export const QUALITY = {
  low: { id: 'low', level: 0, name: 'Low', pixelRatio: 1.5, tex: 256, aniso: 2, shadows: false, shadowMap: 0, shadowRange: 0, post: false, bloom: false, ao: false, shafts: false, env: false, far: 800, fog: 0.0024, rain: 600, traffic: 16, peds: 16, parked: 10, msaa: 0 },
  medium: { id: 'medium', level: 1, name: 'Medium', pixelRatio: 2, tex: 512, aniso: 4, shadows: true, shadowMap: 2048, shadowRange: 90, post: true, bloom: true, ao: false, shafts: true, env: true, far: 1300, fog: 0.00145, rain: 1300, traffic: 24, peds: 26, parked: 14, msaa: 2 },
  high: { id: 'high', level: 2, name: 'High', pixelRatio: 2, tex: 512, aniso: 8, shadows: true, shadowMap: 4096, shadowRange: 150, post: true, bloom: true, ao: true, shafts: true, env: true, far: 2200, fog: 0.00105, rain: 2200, traffic: 32, peds: 36, parked: 17, msaa: 4 },
};
// Phones: the Medium look (sharp, shadowed, bloomed, reflective) with the lighter crowd and a tighter shadow box.
const PHONE = { ...QUALITY.medium, name: 'Medium', shadowMap: 2048, shadowRange: 70, far: 1100, fog: 0.0017, rain: 800, traffic: QUALITY.low.traffic, peds: QUALITY.low.peds, parked: QUALITY.low.parked, phone: true };

export function pickQuality(setting) {
  if (QUALITY[setting]) return { ...QUALITY[setting], auto: false };
  const touch = G.isTouch;
  const small = Math.min(window.innerWidth, window.innerHeight) < 700;
  const mem = navigator.deviceMemory || 8, cores = navigator.hardwareConcurrency || 8;
  if (touch && (mem <= 2 || cores <= 2)) return { ...QUALITY.low, auto: true }; // very old handsets
  if (touch && small) return { ...PHONE, auto: true };
  if (touch) return { ...QUALITY.medium, auto: true };
  return { ...QUALITY.high, auto: true };
}

// ---------------------------------------------------------------------------------------------------------------
// Atmospheric fog for every built-in material: exponential-squared distance fog (clear nearby, total at the far
// plane) whose density thins with altitude, so towers rise out of the haze and the bay sits in it.
const FOG_K = '0.0105'; // 1/m height falloff (e-fold ~95 m)
function patchFogChunks() {
  const C = THREE.ShaderChunk;
  // tone mapping shared by materials drawn straight to the screen and by the final post pass:
  // AgX (graceful highlights, no crushed shadows) plus the saturation and S-curve its flat base rendering lacks
  C.tonemapping_pars_fragment = C.tonemapping_pars_fragment.replace('vec3 CustomToneMapping( vec3 color ) { return color; }', `vec3 CustomToneMapping( vec3 color ) {
  color = AgXToneMapping( color );
  float socL = dot( color, vec3( 0.2126, 0.7152, 0.0722 ) );
  color = max( mix( vec3( socL ), color, 1.32 ), vec3( 0.0 ) );
  vec3 socG = sqrt( color );
  socG = mix( socG, socG * socG * ( 3.0 - 2.0 * socG ), 0.36 );
  return clamp( socG * socG, 0.0, 1.0 );
}`);
  C.fog_pars_vertex = `#ifdef USE_FOG
  varying float vFogDepth;
  varying vec3 vFogRay;
#endif`;
  C.fog_vertex = `#ifdef USE_FOG
  vFogDepth = - mvPosition.z;
  vFogRay = mvPosition.xyz * mat3( viewMatrix );
#endif`;
  C.fog_pars_fragment = `#ifdef USE_FOG
  uniform vec3 fogColor;
  varying float vFogDepth;
  varying vec3 vFogRay;
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear;
    uniform float fogFar;
  #endif
#endif`;
  C.fog_fragment = `#ifdef USE_FOG
  #ifdef FOG_EXP2
    float socDist = length( vFogRay );
    float socT = ${FOG_K} * vFogRay.y;
    float socAvg = exp( - ${FOG_K} * max( cameraPosition.y, 0.0 ) ) * ( abs( socT ) > 0.002 ? ( 1.0 - exp( - socT ) ) / socT : 1.0 );
    float socOD = fogDensity * socDist;
    socOD = ( socOD * socOD + socOD * 0.2 ) * min( socAvg, 1.5 );
    float fogFactor = 1.0 - exp( - socOD );
  #else
    float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
  #endif
  #ifdef TONE_MAPPING
    // drawing straight to the screen: the fog colour arrives display-encoded; grade it like the lit scene and the sky
    vec3 socFog = linearToOutputTexel( vec4( toneMapping( sRGBTransferEOTF( vec4( fogColor, 1.0 ) ).rgb ), 1.0 ) ).rgb;
  #else
    vec3 socFog = fogColor;
  #endif
  gl_FragColor.rgb = mix( gl_FragColor.rgb, socFog, fogFactor );
#endif`;
}
// the same curve for hand-written shaders (ocean): needs vec3 ray (camera -> fragment, world axes) and float density
export const FOG_GLSL = `float socFog(vec3 ray, float density){
  float dist = length(ray); float t = ${FOG_K} * ray.y;
  float avg = exp(-${FOG_K} * max(cameraPosition.y, 0.0)) * (abs(t) > 0.002 ? (1.0 - exp(-t)) / t : 1.0);
  float od = density * dist; od = (od * od + od * 0.2) * min(avg, 1.5);
  return 1.0 - exp(-od);
}`;

// ---------------------------------------------------------------------------------------------------------------
const VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const FS_PREFILTER = `uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uThreshold, uKnee; varying vec2 vUv;
void main(){
  vec3 c = texture2D(tSrc, vUv + uTexel * vec2(-0.5, -0.5)).rgb + texture2D(tSrc, vUv + uTexel * vec2(0.5, -0.5)).rgb + texture2D(tSrc, vUv + uTexel * vec2(-0.5, 0.5)).rgb + texture2D(tSrc, vUv + uTexel * vec2(0.5, 0.5)).rgb;
  c *= 0.25;
  float br = max(c.r, max(c.g, c.b));
  if (!(br >= 0.0 && br < 1.0e5)) { c = vec3(0.0); br = 0.0; }
  c = min(c, vec3(28.0));
  float soft = clamp(br - uThreshold + uKnee, 0.0, 2.0 * uKnee); soft = soft * soft / (4.0 * uKnee + 1.0e-4);
  float w = max(soft, br - uThreshold) / max(br, 1.0e-4);
  gl_FragColor = vec4(c * w, 1.0);
}`;
const FS_DOWN = `uniform sampler2D tSrc; uniform vec2 uTexel; varying vec2 vUv;
void main(){
  vec3 s = texture2D(tSrc, vUv).rgb * 4.0;
  s += texture2D(tSrc, vUv + uTexel * vec2(-1.0, -1.0)).rgb + texture2D(tSrc, vUv + uTexel * vec2(1.0, -1.0)).rgb + texture2D(tSrc, vUv + uTexel * vec2(-1.0, 1.0)).rgb + texture2D(tSrc, vUv + uTexel * vec2(1.0, 1.0)).rgb;
  gl_FragColor = vec4(s * 0.125, 1.0);
}`;
const FS_UP = `uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uGain; varying vec2 vUv;
void main(){
  vec2 h = uTexel * 0.5;
  vec3 s = texture2D(tSrc, vUv + vec2(-h.x * 2.0, 0.0)).rgb + texture2D(tSrc, vUv + vec2(h.x * 2.0, 0.0)).rgb + texture2D(tSrc, vUv + vec2(0.0, h.y * 2.0)).rgb + texture2D(tSrc, vUv + vec2(0.0, -h.y * 2.0)).rgb;
  s += (texture2D(tSrc, vUv + vec2(-h.x, h.y)).rgb + texture2D(tSrc, vUv + vec2(h.x, h.y)).rgb + texture2D(tSrc, vUv + vec2(h.x, -h.y)).rgb + texture2D(tSrc, vUv + vec2(-h.x, -h.y)).rgb) * 2.0;
  gl_FragColor = vec4(s / 12.0 * uGain, 1.0);
}`;
const FS_SHAFTS = `uniform sampler2D tSrc; uniform vec2 uSun; varying vec2 vUv;
float h12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
void main(){
  vec2 d = uSun - vUv; float j = h12(gl_FragCoord.xy);
  vec3 acc = vec3(0.0); float w = 1.0, tw = 0.0;
  for (int i = 0; i < 18; i++) { float t = (float(i) + j) / 18.0; acc += texture2D(tSrc, vUv + d * t * 0.94).rgb * w; tw += w; w *= 0.92; }
  gl_FragColor = vec4(acc / tw, 1.0);
}`;
const VS_FINAL = `uniform sampler2D tScene; uniform vec2 uSun, uTexel; uniform float uFlare; varying vec2 vUv; varying float vVis;
void main(){
  vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0);
  float v = 0.0;
  if (uFlare > 0.001) {
    for (int i = 0; i < 5; i++) {
      vec2 o = i == 0 ? vec2(0.0) : i == 1 ? vec2(1.5, 0.0) : i == 2 ? vec2(-1.5, 0.0) : i == 3 ? vec2(0.0, 1.5) : vec2(0.0, -1.5);
      vec3 s = texture2D(tScene, clamp(uSun + o * uTexel, 0.002, 0.998)).rgb;
      v += smoothstep(2.5, 9.0, max(s.r, max(s.g, s.b)));
    }
    vec2 e = min(uSun, 1.0 - uSun);
    v = v / 5.0 * smoothstep(-0.02, 0.06, min(e.x, e.y));
  }
  vVis = v;
}`;
const FS_FINAL = `
#include <tonemapping_pars_fragment>
uniform sampler2D tScene, tBloom, tShafts, tAO;
uniform vec2 uTexel, uSun;
uniform float uBloom, uShafts, uAO, uTime, uAspect, uVig, uGrain, uSat, uCon, uFlare;
uniform vec3 uShadowTint, uHighTint, uShaftCol, uFlareCol;
varying vec2 vUv; varying float vVis;
float h12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float lum(vec3 c){ float l = dot(c, vec3(0.299, 0.587, 0.114)); return l / (1.0 + l); }
void main(){
  vec3 c = texture2D(tScene, vUv).rgb;
  #ifdef FXAA
    vec3 nw = texture2D(tScene, vUv + uTexel * vec2(-1.0, -1.0)).rgb, ne = texture2D(tScene, vUv + uTexel * vec2(1.0, -1.0)).rgb, sw = texture2D(tScene, vUv + uTexel * vec2(-1.0, 1.0)).rgb, se = texture2D(tScene, vUv + uTexel * vec2(1.0, 1.0)).rgb;
    float lM = lum(c), lNW = lum(nw), lNE = lum(ne), lSW = lum(sw), lSE = lum(se);
    float lMin = min(lM, min(min(lNW, lNE), min(lSW, lSE))), lMax = max(lM, max(max(lNW, lNE), max(lSW, lSE)));
    vec2 dir = vec2(-((lNW + lNE) - (lSW + lSE)), (lNW + lSW) - (lNE + lSE));
    float red = max((lNW + lNE + lSW + lSE) * 0.03125, 0.0078125);
    dir = clamp(dir / (min(abs(dir.x), abs(dir.y)) + red), -8.0, 8.0) * uTexel;
    vec3 a = 0.5 * (texture2D(tScene, vUv + dir * (1.0 / 3.0 - 0.5)).rgb + texture2D(tScene, vUv + dir * (2.0 / 3.0 - 0.5)).rgb);
    vec3 b = a * 0.5 + 0.25 * (texture2D(tScene, vUv - dir * 0.5).rgb + texture2D(tScene, vUv + dir * 0.5).rgb);
    float lB = lum(b);
    c = (lB < lMin || lB > lMax) ? a : b;
  #endif
  #ifdef USE_AO
    c *= pow(texture2D(tAO, vUv).r, uAO * 2.4);
  #endif
  c += texture2D(tBloom, vUv).rgb * uBloom;
  #ifdef USE_SHAFTS
    c += texture2D(tShafts, vUv).rgb * uShaftCol * uShafts;
  #endif
  // lens flare: glow, streak and ghosts along the sun -> centre axis, only while the disc itself is visible
  float fl = uFlare * vVis;
  if (fl > 0.002) {
    vec2 asp = vec2(uAspect, 1.0), toC = vec2(0.5) - uSun;
    float ds = length((vUv - uSun) * asp);
    vec3 f = uFlareCol * (0.035 / (ds * ds * 28.0 + 0.05));
    f += uFlareCol * vec3(0.55, 0.75, 1.0) * exp(-abs(vUv.y - uSun.y) * 120.0) * exp(-abs(vUv.x - uSun.x) * 2.6) * 0.5;
    f += vec3(1.0, 0.75, 0.5) * smoothstep(0.012, 0.0, abs(ds - 0.34)) * 0.03;
    for (int i = 0; i < 4; i++) {
      float k = i == 0 ? 0.62 : i == 1 ? 1.22 : i == 2 ? 1.58 : 2.05;
      float r = i == 0 ? 0.03 : i == 1 ? 0.085 : i == 2 ? 0.045 : 0.13;
      vec3 tint = i == 0 ? vec3(0.5, 1.0, 0.7) : i == 1 ? vec3(1.0, 0.7, 0.45) : i == 2 ? vec3(0.55, 0.7, 1.0) : vec3(0.9, 0.6, 1.0);
      float d = length((vUv - (uSun + toC * k)) * asp);
      f += tint * smoothstep(r, r * 0.72, d) * (0.4 + 0.6 * smoothstep(r * 0.2, r, d)) * 0.05;
    }
    c += f * fl;
  }
  #ifdef DEBUG_AO
    c = vec3(pow(texture2D(tAO, vUv).r, uAO * 2.4)) * 0.8;
  #endif
  c = max(c, vec3(0.0));
  c = TONEMAP(c);
  c = linearToOutputTexel(vec4(c, 1.0)).rgb;
  // grade in display space: saturation, contrast, split toning, vignette, grain
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  c = mix(vec3(l), c, uSat);
  c = mix(c, c * c * (3.0 - 2.0 * c), uCon);
  c += uShadowTint * (1.0 - l) * (1.0 - l) + uHighTint * l * l;
  vec2 q = (vUv - 0.5) * vec2(mix(1.0, uAspect, 0.35), 1.0);
  c *= 1.0 - uVig * smoothstep(0.38, 1.05, length(q) * 1.35);
  c += (h12(gl_FragCoord.xy + fract(uTime * 7.31) * vec2(131.0, 71.0)) - 0.5) * uGrain;
  gl_FragColor = vec4(c, 1.0);
}`;

const post = { on: false, bloomOn: true, aoOn: false, shaftsOn: false, levels: 6, mips: [], sceneRT: null, shaftRT: null, quad: null, m: {}, gtao: null };
const bloomState = { strength: 0.5, threshold: 1.0, knee: 0.6 }; // exposed as G.bloom
const _size = new THREE.Vector2(), _v = new THREE.Vector3(), _fwd = new THREE.Vector3();
let basePR = 1;

function makeRT(w, h, extra) { return new THREE.WebGLRenderTarget(Math.max(1, w), Math.max(1, h), { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, stencilBuffer: false, generateMipmaps: false, ...extra }); }
function mat(fs, uniforms, extra) { return new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms, depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending, ...extra }); }

function buildPost() {
  const r = G.renderer, q = G.quality;
  r.getDrawingBufferSize(_size);
  const w = _size.x, h = _size.y;
  let samples = Math.min(q.msaa, r.capabilities.maxSamples || 0);
  try { if (window.__MSAA != null) samples = Math.min(+window.__MSAA, r.capabilities.maxSamples || 0); } catch (e) { /* ignore */ }
  const complete = (rt) => { const gl = r.getContext(); r.setRenderTarget(rt); const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE; r.setRenderTarget(null); return ok; };
  const scene = () => { const extra = { samples, depthBuffer: true }; if (q.ao) { extra.depthTexture = new THREE.DepthTexture(w, h); extra.depthTexture.type = THREE.UnsignedIntType; } return makeRT(w, h, extra); };
  post.mips = []; let mw = w >> 1, mh = h >> 1;
  for (let i = 0; i < post.levels; i++) { post.mips.push(makeRT(mw, mh)); mw = Math.max(2, mw >> 1); mh = Math.max(2, mh >> 1); }
  // some mobile GPUs refuse float targets, or multisampled float targets: probe instead of drawing into a dead buffer
  if (!complete(post.mips[0])) throw new Error('half-float render targets are not renderable');
  post.sceneRT = scene();
  if (samples > 0 && !complete(post.sceneRT)) { post.sceneRT.dispose(); samples = 0; post.sceneRT = scene(); }
  if (!complete(post.sceneRT)) throw new Error('HDR scene target is not renderable');
  post.shaftRT = q.shafts ? makeRT(post.mips[1].width, post.mips[1].height) : null;
  post.quad = new FullScreenQuad(null);
  const tex = (v = null) => ({ value: v });
  post.m.pre = mat(FS_PREFILTER, { tSrc: tex(), uTexel: { value: new THREE.Vector2() }, uThreshold: { value: 1 }, uKnee: { value: 0.5 } });
  post.m.down = mat(FS_DOWN, { tSrc: tex(), uTexel: { value: new THREE.Vector2() } });
  post.m.up = mat(FS_UP, { tSrc: tex(), uTexel: { value: new THREE.Vector2() }, uGain: { value: 1 } }, { blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true });
  post.m.shafts = mat(FS_SHAFTS, { tSrc: tex(), uSun: { value: new THREE.Vector2(0.5, 0.5) } });
  const defines = { TONEMAP: 'CustomToneMapping' };
  if (samples === 0) defines.FXAA = 1;
  if (q.ao) defines.USE_AO = 1;
  if (q.shafts) defines.USE_SHAFTS = 1;
  post.m.fin = new THREE.ShaderMaterial({
    vertexShader: VS_FINAL, fragmentShader: FS_FINAL, defines, depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending,
    uniforms: {
      tScene: tex(), tBloom: tex(), tShafts: tex(), tAO: tex(), toneMappingExposure: { value: 1 },
      uTexel: { value: new THREE.Vector2() }, uSun: { value: new THREE.Vector2(0.5, 0.5) }, uBloom: { value: 0.1 }, uShafts: { value: 0 }, uAO: { value: 0.9 }, uTime: { value: 0 }, uAspect: { value: 1 },
      uVig: { value: 0.14 }, uGrain: { value: 0.012 }, uSat: { value: 1.0 }, uCon: { value: 0.04 }, uFlare: { value: 0 },
      uShadowTint: { value: new THREE.Color(0, 0, 0) }, uHighTint: { value: new THREE.Color(0, 0, 0) }, uShaftCol: { value: new THREE.Color(1, 1, 1) }, uFlareCol: { value: new THREE.Color(1, 0.9, 0.75) },
    },
  });
  if (q.ao) {
    try {
      const g = post.gtao = new GTAOPass(G.scene, G.camera, w >> 1, h >> 1, { depthTexture: post.sceneRT.depthTexture },
        { radius: 2.4, distanceExponent: 1.0, thickness: 2.2, scale: 1.5, samples: 8, distanceFallOff: 1, screenSpaceRadius: false },
        { lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, radiusExponent: 1.2, rings: 2, samples: 8 });
      g.output = GTAOPass.OUTPUT.Off; g.setSize(w >> 1, h >> 1);
      post.aoOn = true;
    } catch (e) { post.gtao = null; post.aoOn = false; console.warn('ambient occlusion unavailable', e); }
  }
  post.shaftsOn = !!q.shafts; post.bloomOn = !!q.bloom; post.on = true;
}
function sizePost() {
  if (!post.sceneRT) return;
  const r = G.renderer; r.getDrawingBufferSize(_size);
  const w = _size.x, h = _size.y;
  post.sceneRT.setSize(w, h);
  let mw = w >> 1, mh = h >> 1;
  for (const m of post.mips) { m.setSize(Math.max(1, mw), Math.max(1, mh)); mw = Math.max(2, mw >> 1); mh = Math.max(2, mh >> 1); }
  if (post.shaftRT) post.shaftRT.setSize(post.mips[1].width, post.mips[1].height);
  if (post.gtao) post.gtao.setSize(Math.max(1, w >> 1), Math.max(1, h >> 1));
}

export function initRenderer() {
  G.isTouch = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
  patchFogChunks();
  const q = G.quality = pickQuality(G.settings.quality);
  const canvas = document.getElementById('game');
  const r = G.renderer = new THREE.WebGLRenderer({ canvas, antialias: !q.post, powerPreference: 'high-performance', stencil: false, alpha: false });
  // sharp on dense screens, but within a pixel budget: a tablet or 4K laptop at 2x would otherwise draw 5+ megapixels of HDR
  const dpr = window.devicePixelRatio || 1, area = Math.max(1, window.innerWidth * window.innerHeight), budget = q.level === 2 ? 3.8e6 : q.level === 1 ? 2.6e6 : 1.6e6;
  basePR = q.pixelRatio = Math.max(Math.min(1, dpr), Math.min(q.pixelRatio, dpr, Math.sqrt(budget / area)));
  r.setPixelRatio(q.pixelRatio);
  r.setSize(window.innerWidth, window.innerHeight, false);
  r.outputColorSpace = THREE.SRGBColorSpace;
  r.toneMapping = THREE.CustomToneMapping;
  r.toneMappingExposure = 1.0;
  r.shadowMap.enabled = q.shadows;
  r.shadowMap.type = THREE.PCFSoftShadowMap;
  r.setClearColor(0x000000, 1);
  r.info.autoReset = false;
  G.scene = new THREE.Scene();
  G.camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.35, q.far);
  G.scene.add(G.camera);
  // the HDR chain needs float colour buffers; without them fall back to drawing straight to the screen
  if (q.post && !(r.extensions.has('EXT_color_buffer_float') || r.extensions.has('EXT_color_buffer_half_float'))) { q.post = q.bloom = q.ao = q.shafts = false; }
  if (q.post) { try { buildPost(); } catch (e) { console.warn('post-processing unavailable', e); post.on = false; for (const m of post.mips) m.dispose(); if (post.sceneRT) post.sceneRT.dispose(); post.mips = []; post.sceneRT = null; r.setRenderTarget(null); q.post = q.bloom = q.ao = q.shafts = false; } }
  G.bloom = bloomState;
  buildLadder();
  try { if (window.__NOADAPT) G.noAdapt = true; } catch (e) { /* ignore */ }
  G.gfx = { post, adapt, reset: resetAdapt, tick: adaptQuality, get passes() { return describePasses(); }, tonemap(name) { if (post.m.fin) { post.m.fin.defines.TONEMAP = name; post.m.fin.needsUpdate = true; } }, debugAO(on) { if (post.m.fin) { if (on) post.m.fin.defines.DEBUG_AO = 1; else delete post.m.fin.defines.DEBUG_AO; post.m.fin.needsUpdate = true; } } };
}

export function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  G.renderer.setPixelRatio(G.quality.pixelRatio);
  G.renderer.setSize(w, h, false);
  G.camera.aspect = w / h; G.camera.updateProjectionMatrix();
  sizePost();
}

function describePasses() {
  const p = ['scene' + (post.on && post.sceneRT ? ' (HDR, msaa ' + post.sceneRT.samples + ')' : ' (direct)')];
  if (G.quality.shadows && !G.quality.shadowsOff) p.unshift('shadow map ' + G.quality.shadowMap);
  if (post.on) { if (post.aoOn && post.gtao) p.push('gtao half-res + denoise'); if (post.bloomOn) p.push('bloom ' + post.levels + ' mips'); if (post.shaftsOn) p.push('light shafts (when the sun is in view)'); p.push('tone map + grade' + (post.m.fin.defines.FXAA ? ' + fxaa' : '')); }
  return p;
}

function pass(material, target, src, texelW, texelH) {
  const r = G.renderer;
  if (src) material.uniforms.tSrc.value = src;
  if (texelW && material.uniforms.uTexel) material.uniforms.uTexel.value.set(1 / texelW, 1 / texelH);
  post.quad.material = material;
  r.setRenderTarget(target);
  post.quad.render(r);
}

export function render(dt) {
  const r = G.renderer, sky = G.sky, cam = G.camera;
  r.info.reset();
  const gr = sky && sky.grade;
  if (gr) r.toneMappingExposure = gr.exposure;
  if (!post.on) { r.setRenderTarget(null); r.render(G.scene, cam); G.drawCalls = r.info.render.calls; G.tris = r.info.render.triangles; return; }
  // 1. scene into the HDR target
  r.setRenderTarget(post.sceneRT); r.autoClear = true;
  r.render(G.scene, cam);
  G.drawCalls = r.info.render.calls; G.tris = r.info.render.triangles;
  r.autoClear = false;
  const S = post.sceneRT, M = post.mips, f = post.m.fin.uniforms;
  // 2. ambient occlusion from the depth buffer (half resolution)
  const aoOn = post.aoOn && !!post.gtao;
  if (aoOn) { const sm = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false; post.gtao.render(r, null, S); r.shadowMap.autoUpdate = sm; f.tAO.value = post.gtao.pdRenderTarget.texture; }
  f.uAO.value = aoOn ? (gr ? gr.ao : 0.9) : 0;
  // 3. bloom: threshold, blur down, blur back up accumulating
  if (post.bloomOn) {
    const inside = sky && sky.interior, night = sky ? sky.night : 0;
    const pu = post.m.pre.uniforms; pu.uThreshold.value = bloomState.threshold = inside ? 1.25 : 1.22 - night * 0.36; pu.uKnee.value = bloomState.knee;
    bloomState.strength = inside ? 0.3 : 0.5 + night * 0.4 + (sky ? sky.w.fog * 0.25 + sky.w.rain * 0.2 : 0);
    r.setClearColor(0x000000, 1);
    pass(post.m.pre, M[0], S.texture, S.width, S.height);
    for (let i = 1; i < M.length; i++) pass(post.m.down, M[i], M[i - 1].texture, M[i - 1].width, M[i - 1].height);
    // 4. light shafts from the thresholded image, smeared toward the sun
    let shaft = 0;
    if (post.shaftsOn && sky && sky.sunScreen) {
      const ss = sky.sunScreen; shaft = ss.shafts;
      if (shaft > 0.01) { post.m.shafts.uniforms.uSun.value.set(ss.x, ss.y); pass(post.m.shafts, post.shaftRT, M[1].texture); f.tShafts.value = post.shaftRT.texture; if (ss.color) f.uShaftCol.value.copy(ss.color); }
    }
    f.uShafts.value = shaft;
    for (let i = M.length - 1; i > 0; i--) { post.m.up.uniforms.uGain.value = 1.0; pass(post.m.up, M[i - 1], M[i].texture, M[i].width, M[i].height); }
    f.tBloom.value = M[0].texture; f.uBloom.value = bloomState.strength / M.length;
  } else { f.uBloom.value = 0; f.uShafts.value = 0; f.tBloom.value = M[0].texture; }
  // 5. composite, tone map, grade
  f.tScene.value = S.texture; f.uTexel.value.set(1 / S.width, 1 / S.height); f.uAspect.value = S.width / S.height; f.uTime.value = (f.uTime.value + dt) % 1000;
  f.toneMappingExposure.value = r.toneMappingExposure;
  if (gr) { f.uSat.value = gr.sat; f.uCon.value = gr.contrast; f.uVig.value = gr.vignette; f.uShadowTint.value.copy(gr.shadowTint); f.uHighTint.value.copy(gr.highTint); f.uGrain.value = gr.grain; }
  if (sky && sky.sunScreen) { f.uSun.value.set(sky.sunScreen.x, sky.sunScreen.y); f.uFlare.value = sky.sunScreen.flare; if (sky.sunScreen.color) f.uFlareCol.value.copy(sky.sunScreen.color); } else f.uFlare.value = 0;
  post.quad.material = post.m.fin;
  r.setRenderTarget(null);
  post.quad.render(r);
  r.autoClear = true;
}

// ---------------------------------------------------------------------------------------------------------------
// Adaptive quality. Sustained low frame rate walks down a ladder (resolution first on dense screens, then effects);
// sustained headroom walks back up. A rung that proved too slow twice is not tried again this session.
const adapt = { slow: 0, fast: 0, step: 0, grace: 8, ladder: [], fails: [], cool: 0 };
function buildLadder() {
  const q = G.quality, L = [{}];
  const res = (k) => ({ pr: k }), fx = (o) => o;
  if (!q.auto) { for (const k of [0.85, 0.72, 0.6]) L.push(res(k)); } // an explicit preset only ever trades resolution
  else if (basePR > 1.3) {
    L.push(res(0.85), res(0.72));
    if (q.ao) L.push(fx({ ao: false }));
    if (q.shafts) L.push(fx({ shafts: false }));
    L.push(res(0.62));
    if (q.shadows) L.push(fx({ shadows: false }));
    if (q.bloom) L.push(fx({ bloom: false }));
    L.push(res(0.52));
  } else {
    if (q.ao) L.push(fx({ ao: false }));
    if (q.shafts) L.push(fx({ shafts: false }));
    L.push(res(0.85));
    if (q.shadows) L.push(fx({ shadows: false }));
    L.push(res(0.72));
    if (q.bloom) L.push(fx({ bloom: false }));
    L.push(res(0.6));
  }
  adapt.ladder = L; adapt.fails = L.map(() => 0); adapt.step = 0;
}
function applyStep(n) {
  const q = G.quality, st = { pr: 1, ao: true, shafts: true, shadows: true, bloom: true };
  for (let i = 0; i <= n; i++) Object.assign(st, adapt.ladder[i]);
  adapt.step = n;
  const pr = Math.max(Math.min(basePR, 0.7), basePR * st.pr);
  post.aoOn = !!q.ao && st.ao && !!post.gtao; post.shaftsOn = !!q.shafts && st.shafts; post.bloomOn = !!q.bloom && st.bloom;
  q.shadowsOff = !st.shadows; // read by the sky: the sun stops casting
  if (Math.abs(pr - q.pixelRatio) > 0.01) { q.pixelRatio = pr; resize(); }
}
function resetAdapt() { adapt.slow = adapt.fast = 0; adapt.grace = 4; applyStep(0); }
export function adaptQuality(dt, fps) {
  if (G.noAdapt || G.noRender || G.paused || document.hidden || !adapt.ladder.length) { adapt.slow = adapt.fast = 0; return; }
  if (adapt.grace > 0) { adapt.grace -= dt; return; }
  if (fps < 27) { adapt.slow += dt; adapt.fast = 0; } else if (fps > 52) { adapt.fast += dt; adapt.slow = Math.max(0, adapt.slow - dt); } else { adapt.slow = Math.max(0, adapt.slow - dt * 0.5); adapt.fast = 0; }
  if (adapt.slow > 4 && adapt.step < adapt.ladder.length - 1) {
    adapt.fails[adapt.step]++; adapt.slow = 0; adapt.fast = 0; adapt.grace = 2.5;
    applyStep(adapt.step + 1);
  } else if (adapt.step > 0 && adapt.fails[adapt.step - 1] < 2 && adapt.fast > (adapt.fails[adapt.step - 1] ? 40 : 14)) {
    adapt.fast = 0; adapt.slow = 0; adapt.grace = 2.5;
    applyStep(adapt.step - 1);
  }
}
