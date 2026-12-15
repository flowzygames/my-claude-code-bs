// Renderer, quality presets, adaptive quality and the post-processing chain:
// HDR scene (+ depth) -> ambient occlusion, wet/water reflections -> compose (AO, reflections, cloud shadows, heat haze)
// -> temporal AA -> depth of field / motion blur -> eye adaptation, dual-filter bloom, light shafts -> AgX tone map,
// grade, flare, sharpen, grain. The static world's draw budget (city LOD, prop culling) lives in lod.js.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { G } from '../g.js';
import { VS, FS_AO, FS_AO_BLUR, FS_SSR, FS_COMPOSE, FS_TAA, FS_DOF, FS_MB, FS_LUM, FS_ADAPT, FS_EASU, FS_RCAS } from './postfx.js';
import { CityLOD, PropCull, SHADOW_LAYER } from './lod.js';
import { LightFx, LampShadow } from './lightfx.js';
import { EnvProbe } from './probe.js';
import { TEX } from '../world/textures.js';

// pixelRatio is a cap (the device ratio is used when lower); budget caps drawn pixels. post = HDR pipeline.
// depth: scene depth texture (AO, reflections, TAA, DOF, motion blur, cloud shadows). ao: 0 off, 1 half-res 8 taps, 2 half 12, 3 full 16.
// ssr: 0 off, 1 half-res 14 steps, 2 half 22, 3 half 32. aa: 'native' | 'fxaa' | 'taa'. mb: 'cam' (depth) | 'radial' | ''.
// cascade: a second, wide shadow map for the far field. probe: local reflection cube size for cars (0 = sky only).
export const QUALITY = {
  low: { id: 'low', level: 0, name: 'Low', pixelRatio: 1.5, budget: 1.6e6, tex: 256, aniso: 2, shadows: false, shadowMap: 0, shadowRange: 0, shadowSoft: 1, cascade: 0, post: false, bloom: false, ao: 0, ssr: 0, shafts: false, env: false, depth: false, aa: 'native', mb: '', dof: false, clouds: false, haze: false, adapt: false, cones: false, probe: 0, far: 800, fog: 0.0024, rain: 600, traffic: 16, peds: 16, parked: 10, msaa: 0 },
  medium: { id: 'medium', level: 1, name: 'Medium', pixelRatio: 2, budget: 2.6e6, tex: 512, aniso: 4, shadows: true, shadowMap: 2048, shadowRange: 95, shadowSoft: 1.6, cascade: 0, post: true, bloom: true, ao: 1, ssr: 1, shafts: true, env: true, depth: true, aa: 'taa', mb: 'cam', dof: true, clouds: true, haze: true, adapt: true, cones: true, probe: 32, far: 1500, fog: 0.00112, rain: 1300, traffic: 24, peds: 26, parked: 14, msaa: 0 },
  high: { id: 'high', level: 2, name: 'High', pixelRatio: 2, budget: 3.8e6, tex: 1024, aniso: 8, shadows: true, shadowMap: 4096, shadowRange: 150, shadowSoft: 2.2, cascade: 2048, cascadeRange: 620, post: true, bloom: true, ao: 2, ssr: 2, shafts: true, env: true, depth: true, aa: 'taa', mb: 'cam', dof: true, clouds: true, haze: true, adapt: true, cones: true, probe: 64, contact: true, far: 2600, fog: 0.00068, rain: 2200, traffic: 34, peds: 40, parked: 18, msaa: 0 },
  ultra: { id: 'ultra', level: 3, name: 'Ultra', pixelRatio: 2, budget: 6.2e6, tex: 1024, aniso: 16, shadows: true, shadowMap: 4096, shadowRange: 120, shadowSoft: 2.6, cascade: 4096, cascadeRange: 900, post: true, bloom: true, ao: 3, ssr: 3, shafts: true, env: true, depth: true, aa: 'taa', mb: 'cam', dof: true, clouds: true, haze: true, adapt: true, cones: true, probe: 128, lens: true, contact: true, far: 3400, fog: 0.00054, rain: 2600, traffic: 44, peds: 52, parked: 22, msaa: 0 },
};
// Phones: the Medium look without the depth-driven passes (bandwidth), MSAA + FXAA, a lighter crowd and a tighter shadow box.
const PHONE = { ...QUALITY.medium, name: 'Medium', shadowMap: 2048, shadowRange: 70, shadowSoft: 1.3, depth: false, ao: 0, ssr: 0, aa: 'fxaa', mb: 'radial', dof: false, clouds: false, haze: false, cones: true, probe: 0, far: 1100, fog: 0.0015, rain: 800, traffic: QUALITY.low.traffic, peds: QUALITY.low.peds, parked: QUALITY.low.parked, msaa: 2, phone: true };

// What GPU is this? WEBGL_debug_renderer_info where the browser exposes it.
export function gpuInfo() {
  if (gpuInfo.cache) return gpuInfo.cache;
  let s = '';
  try {
    const c = document.createElement('canvas'), gl = c.getContext('webgl2') || c.getContext('webgl');
    if (gl) { const e = gl.getExtension('WEBGL_debug_renderer_info'); s = String(e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)); const lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext(); }
  } catch (e) { /* ignore */ }
  const soft = /swiftshader|llvmpipe|software|basic render/i.test(s);
  const apple = /apple m\d|apple gpu/i.test(s) && !/apple a\d/i.test(s);
  const discrete = /nvidia|geforce|rtx|gtx|quadro|radeon (rx|pro)|radeon\s*\d{3,4}m?\b|rx\s*\d{3,4}|arc a\d|arc\(tm\) a/i.test(s) && !/radeon\(tm\) graphics|vega \d+ graphics/i.test(s);
  const integrated = /intel|uhd|iris|radeon\(tm\) graphics|vega|mali|adreno|powervr|apple a\d/i.test(s);
  return (gpuInfo.cache = { renderer: s, soft, apple, discrete, integrated });
}

// Ultra paints its textures at 1024 like High: 2048 multiplies boot time by ~30 (canvas painting + normal maps in JS).
// ?tex=2048 (or window.__TEX) opts in.
function texOverride(q) { try { const t = +(window.__TEX || new URLSearchParams(location.search).get('tex')); if (t >= 256 && t <= 4096) q.tex = t; } catch (e) { /* ignore */ } return q; }
// WebKit (Safari, WKWebView): ANGLE on Metal. Multisampled half-float targets are avoided there (FXAA instead).
export function isAppleWebKit() { try { const ua = navigator.userAgent || ''; return /AppleWebKit/.test(ua) && !/Chrome|Chromium|Edg|CriOS|FxiOS|Android/.test(ua); } catch (e) { return false; } }
// Platform presets can be added here: each picker gets { touch, small, mem, cores, gpu, apple } and returns a preset or null.
export const presetPickers = [];
export function pickQuality(setting) { const q = texOverride(pickQuality0(setting)); if (isAppleWebKit() && q.msaa) q.msaa = 0; return q; }
function pickQuality0(setting) {
  if (QUALITY[setting]) return { ...QUALITY[setting], auto: false };
  const touch = G.isTouch;
  const small = Math.min(window.innerWidth, window.innerHeight) < 700;
  const mem = navigator.deviceMemory || 8, cores = navigator.hardwareConcurrency || 8;
  const g = gpuInfo(), ctx = { touch, small, mem, cores, gpu: g, apple: isAppleWebKit() };
  for (const f of presetPickers) { const p = f(ctx); if (p) return { ...p, auto: true }; }
  if (touch && (mem <= 2 || cores <= 2)) return { ...QUALITY.low, auto: true }; // very old handsets
  if (touch && small) return { ...PHONE, auto: true };
  if (touch) return { ...QUALITY.medium, auto: true };
  // desktop: discrete GPUs and Apple silicon get Ultra; integrated Intel/AMD get High (the ladder steps down from there)
  if (!g.soft && (g.discrete || g.apple)) return { ...QUALITY.ultra, auto: true };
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
  // Two-cascade sun shadows: the sun (directional light 0) carries the sharp near map, a second, unlit directional light
  // carries a wide far map. Past the near box (and fading in across its last tenth) the far map takes over.
  const L = C.lights_fragment_begin, a = L.indexOf('#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )');
  if (a >= 0 && L.indexOf('directionalLightShadow = directionalLightShadows[ i ];') > a) {
    C.lights_fragment_begin = L.replace(/directLight\.color \*= \( directLight\.visible && receiveShadow \) \? getShadow\( directionalShadowMap\[ i \], directionalLightShadow\.shadowMapSize, directionalLightShadow\.shadowIntensity, directionalLightShadow\.shadowBias, directionalLightShadow\.shadowRadius, vDirectionalShadowCoord\[ i \] \) : 1\.0;/,
      `#if NUM_DIR_LIGHT_SHADOWS == 2
      if ( UNROLLED_LOOP_INDEX == 0 && directLight.visible && receiveShadow ) {
        vec3 socSc = vDirectionalShadowCoord[ 0 ].xyz / vDirectionalShadowCoord[ 0 ].w;
        vec2 socE = min( socSc.xy, 1.0 - socSc.xy );
        float socIn = smoothstep( 0.0, 0.08, min( socE.x, socE.y ) ) * step( socSc.z, 1.0 );
        float socNear = socIn > 0.001 ? getShadow( directionalShadowMap[ 0 ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ 0 ] ) : 1.0;
        DirectionalLightShadow socF = directionalLightShadows[ 1 ];
        float socFar = socIn < 0.999 ? getShadow( directionalShadowMap[ 1 ], socF.shadowMapSize, socF.shadowIntensity, socF.shadowBias, socF.shadowRadius, vDirectionalShadowCoord[ 1 ] ) : 1.0;
        directLight.color *= mix( socFar, socNear, socIn );
      }
      #else
      directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow( directionalShadowMap[ i ], directionalLightShadow.shadowMapSize, directionalLightShadow.shadowIntensity, directionalLightShadow.shadowBias, directionalLightShadow.shadowRadius, vDirectionalShadowCoord[ i ] ) : 1.0;
      #endif`);
    patchFogChunks.cascade = C.lights_fragment_begin !== L;
  }
}
// the same curve for hand-written shaders (ocean): needs vec3 ray (camera -> fragment, world axes) and float density
export const FOG_GLSL = `float socFog(vec3 ray, float density){
  float dist = length(ray); float t = ${FOG_K} * ray.y;
  float avg = exp(-${FOG_K} * max(cameraPosition.y, 0.0)) * (abs(t) > 0.002 ? (1.0 - exp(-t)) / t : 1.0);
  float od = density * dist; od = (od * od + od * 0.2) * min(avg, 1.5);
  return 1.0 - exp(-od);
}`;

// ---------------------------------------------------------------------------------------------------------------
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
  for (int i = 0; i < 24; i++) { float t = (float(i) + j) / 24.0; acc += texture2D(tSrc, vUv + d * t * 0.96).rgb * w; tw += w; w *= 0.93; }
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
uniform sampler2D tScene, tBloom, tShafts, tDof, tAdapt, tDirt;
uniform vec2 uTexel, uSun;
uniform float uBloom, uShafts, uTime, uAspect, uVig, uGrain, uSat, uCon, uFlare, uDusk, uSharp, uDof, uAdaptK, uKey, uAdaptOn, uCA, uDirt;
uniform vec3 uShadowTint, uHighTint, uShaftCol, uFlareCol, uLift, uGamma, uGain;
varying vec2 vUv; varying float vVis;
float h12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float lum(vec3 c){ float l = dot(c, vec3(0.299, 0.587, 0.114)); return l / (1.0 + l); }
vec3 fin3(vec3 c) { return vec3(isnan(c.r) || isinf(c.r) ? 0.0 : c.r, isnan(c.g) || isinf(c.g) ? 0.0 : c.g, isnan(c.b) || isinf(c.b) ? 0.0 : c.b); }
void main(){
  vec3 c = fin3(texture2D(tScene, vUv).rgb);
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
  #ifdef SHARPEN
  {  // contrast-limited sharpening of the temporally resolved image: never overshoots its four neighbours
    vec3 n = texture2D(tScene, vUv + vec2(0.0, uTexel.y)).rgb, s = texture2D(tScene, vUv - vec2(0.0, uTexel.y)).rgb, e = texture2D(tScene, vUv + vec2(uTexel.x, 0.0)).rgb, w = texture2D(tScene, vUv - vec2(uTexel.x, 0.0)).rgb;
    vec3 mn = min(c, min(min(n, s), min(e, w))), mx = max(c, max(max(n, s), max(e, w)));
    vec3 sh = c + (c - (n + s + e + w) * 0.25) * uSharp;
    c = clamp(sh, mn, mx);
  }
  #endif
  if (uDof > 0.001) { vec4 d = texture2D(tDof, vUv); c = mix(c, d.rgb, smoothstep(0.03, 0.3, d.a) * uDof); }
  #ifdef LENS
  {  // a little lateral colour toward the frame edges
    vec2 o = (vUv - 0.5) * dot(vUv - 0.5, vUv - 0.5) * uCA;
    c.r = mix(c.r, texture2D(tScene, vUv - o).r, 0.85); c.b = mix(c.b, texture2D(tScene, vUv + o).b, 0.85);
  }
  #endif
  c = fin3(c); vec3 bl = fin3(texture2D(tBloom, vUv).rgb) * uBloom;
  c += bl;
  #ifdef LENS
  {  // smudges on the lens light up around bright lights
    vec2 du = vUv * vec2(uAspect, 1.0);
    float dirt = smoothstep(0.52, 0.86, texture2D(tDirt, du * 0.33 + 0.17).r) * 0.7 + smoothstep(0.6, 0.9, texture2D(tDirt, du * 0.9 + 0.41).g) * 0.5;
    c += bl * dirt * uDirt;
  }
  #endif
  #ifdef USE_SHAFTS
    c += texture2D(tShafts, vUv).rgb * uShaftCol * uShafts;
  #endif
  // lens flare: glow, streak, starburst and ghosts along the sun -> centre axis, only while the disc itself is visible
  float fl = uFlare * vVis;
  if (fl > 0.002) {
    vec2 asp = vec2(uAspect, 1.0), toC = vec2(0.5) - uSun;
    vec2 dv = (vUv - uSun) * asp; float ds = length(dv);
    vec3 f = uFlareCol * (0.035 / (ds * ds * 28.0 + 0.05));
    f += uFlareCol * vec3(0.55, 0.75, 1.0) * exp(-abs(vUv.y - uSun.y) * 120.0) * exp(-abs(vUv.x - uSun.x) * (2.6 - uDusk * 1.2)) * (0.5 + uDusk * 0.5);
    float ang = atan(dv.y, dv.x);
    f += uFlareCol * pow(abs(cos(ang * 4.0 + 0.3)), 60.0) * exp(-ds * 7.0) * (0.25 + 0.5 * uDusk);
    f += uFlareCol * pow(abs(cos(ang * 3.0 + 1.1)), 90.0) * exp(-ds * 10.0) * 0.18;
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
  c = max(c, vec3(0.0));
  // eye adaptation around the art-directed exposure: a dark room opens up, a bright street settles
  if (uAdaptOn > 0.5) { float la = texture2D(tAdapt, vec2(0.5)).r; float ad = isnan(la) || isinf(la) ? uKey : exp(la); c *= clamp(pow(uKey / max(ad, 1.0e-3), uAdaptK), 0.7, 1.5); }
  c = TONEMAP(c);
  c = sRGBTransferOETF(vec4(c, 1.0)).rgb; // display-encoded on the screen and in the 8-bit target the upscaler reads
  // grade in display space: lift / gamma / gain, saturation, contrast, split toning, vignette, grain
  c = pow(max(c * uGain + uLift * (1.0 - c), vec3(0.0)), 1.0 / uGamma);
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  c = mix(vec3(l), c, uSat);
  c = mix(c, c * c * (3.0 - 2.0 * c), uCon);
  c += uShadowTint * (1.0 - l) * (1.0 - l) + uHighTint * l * l;
  vec2 q = (vUv - 0.5) * vec2(mix(1.0, uAspect, 0.35), 1.0);
  c *= 1.0 - uVig * smoothstep(0.38, 1.05, length(q) * 1.35);
  c += (h12(gl_FragCoord.xy + fract(uTime * 7.31) * vec2(131.0, 71.0)) - 0.5) * uGrain;
  gl_FragColor = vec4(c, 1.0);
}`;

const post = { on: false, bloomOn: true, aoOn: false, ssrOn: false, shaftsOn: false, taaOn: false, levels: 6, mips: [], sceneRT: null, shaftRT: null, quad: null, m: {}, rt: {}, taaI: 0, frame: 0, reset: true, prevVP: new THREE.Matrix4(), dofAmt: 0, mbAmt: 0, exposure: 1 };
const bloomState = { strength: 0.5, threshold: 1.0, knee: 0.6 }; // exposed as G.bloom
const _size = new THREE.Vector2(), _v = new THREE.Vector3(), _proj = new THREE.Matrix4(), _projInv = new THREE.Matrix4(), _vp = new THREE.Matrix4(), _lastCam = new THREE.Vector3(1e9, 0, 0), _lastDir = new THREE.Vector3(0, 0, -1);
const HALTON = [[0.5, 0.3333], [0.25, 0.6667], [0.75, 0.1111], [0.125, 0.4444], [0.625, 0.7778], [0.375, 0.2222], [0.875, 0.5556], [0.0625, 0.8889]];
let basePR = 1;
const lod = { city: null, props: null, fx: null, probe: null, lamp: null, tried: false };

// The picture is rendered at the internal resolution (q.pixelRatio x CSS size) and drawn to a canvas at the output
// resolution; when the two differ the last passes upscale (edge-adaptive) and sharpen at screen resolution.
function internalSize(out) { const q = G.quality; out.set(Math.max(1, Math.floor(window.innerWidth * q.pixelRatio)), Math.max(1, Math.floor(window.innerHeight * q.pixelRatio))); return out; }
function outRatio() {
  const q = G.quality; if (!post.on || q.upscale === false) return q.pixelRatio;
  const dpr = window.devicePixelRatio || 1, area = Math.max(1, window.innerWidth * window.innerHeight);
  return Math.max(q.pixelRatio, Math.min(dpr, Math.sqrt((q.outBudget || 4.2e6) / area)));
}
function makeRT(w, h, extra) { return new THREE.WebGLRenderTarget(Math.max(1, w), Math.max(1, h), { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, stencilBuffer: false, generateMipmaps: false, ...extra }); }
function mat(fs, uniforms, extra) { return new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms, depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending, ...extra }); }
const depthU = () => ({ tDepth: { value: null }, uInvProj: { value: new THREE.Matrix4() }, uInvView: { value: new THREE.Matrix4() }, uProj: { value: new THREE.Matrix4() }, uView: { value: new THREE.Matrix4() }, uNear: { value: 0.35 }, uFar: { value: 1000 } });

function buildPost() {
  const r = G.renderer, q = G.quality;
  internalSize(_size);
  const w = _size.x, h = _size.y;
  let samples = Math.min(q.msaa, r.capabilities.maxSamples || 0);
  try { if (window.__MSAA != null) samples = Math.min(+window.__MSAA, r.capabilities.maxSamples || 0); } catch (e) { /* ignore */ }
  const complete = (rt) => { const gl = r.getContext(); r.setRenderTarget(rt); const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE; r.setRenderTarget(null); return ok; };
  const scene = () => { const extra = { samples, depthBuffer: true }; if (q.depth) { extra.depthTexture = new THREE.DepthTexture(w, h); extra.depthTexture.type = THREE.UnsignedIntType; } return makeRT(w, h, extra); };
  post.mips = []; let mw = w >> 1, mh = h >> 1;
  for (let i = 0; i < post.levels; i++) { post.mips.push(makeRT(mw, mh)); mw = Math.max(2, mw >> 1); mh = Math.max(2, mh >> 1); }
  // some mobile GPUs refuse float targets, or multisampled float targets: probe instead of drawing into a dead buffer
  if (!complete(post.mips[0])) throw new Error('half-float render targets are not renderable');
  post.sceneRT = scene();
  if (samples > 0 && !complete(post.sceneRT)) { post.sceneRT.dispose(); samples = 0; post.sceneRT = scene(); }
  // Alpha-to-coverage needs a multisampled target; the HDR target here has none, so hair cards and other cut-out edges would
  // step. Instead the edge's coverage (from the alpha gradient across the pixel) is dithered per pixel; the temporal
  // resolve, whose sub-pixel jitter moves the edge every frame, averages the dither into a soft edge.
  if (samples === 0 && !patchFogChunks.a2c) {
    patchFogChunks.a2c = true;
    THREE.ShaderChunk.alphatest_fragment = THREE.ShaderChunk.alphatest_fragment.replace(/diffuseColor\.a = smoothstep\( alphaTest, alphaTest \+ fwidth\( diffuseColor\.a \), diffuseColor\.a \);\s*if \( diffuseColor\.a == 0\.0 \) discard;/,
      `float socCov = clamp( ( diffuseColor.a - alphaTest ) / max( fwidth( diffuseColor.a ), 1.0e-4 ) * 0.5 + 0.5, 0.0, 1.0 );
	if ( socCov <= fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) ) discard;
	diffuseColor.a = 1.0;`);
  }
  if (!complete(post.sceneRT)) throw new Error('HDR scene target is not renderable');
  post.shaftRT = q.shafts ? makeRT(post.mips[1].width, post.mips[1].height) : null;
  post.quad = new FullScreenQuad(null);
  const tex = (v = null) => ({ value: v }), v2 = () => ({ value: new THREE.Vector2() });
  const D = !!post.sceneRT.depthTexture, R = post.rt;
  const half = (k = 1) => [Math.max(1, w >> k), Math.max(1, h >> k)];
  if (D && q.ao) {
    const [aw, ah] = q.ao >= 3 ? [w, h] : half();
    R.ao = makeRT(aw, ah); R.ao2 = makeRT(aw, ah);
    post.m.ao = mat(FS_AO, { ...depthU(), uPx: v2(), uRadius: { value: q.ao >= 3 ? 1.3 : 1.15 }, uIntensity: { value: 2.2 }, uFrame: { value: 0 } }); post.m.ao.defines = { AO_SAMPLES: q.ao >= 3 ? 16 : q.ao >= 2 ? 12 : 8 };
    post.m.aoBlur = mat(FS_AO_BLUR, { tSrc: tex(), uDir: v2() });
  }
  if (D && q.ssr) {
    const [sw, sh] = half();
    R.ssr = makeRT(sw, sh);
    post.m.ssr = mat(FS_SSR, { ...depthU(), tScene: tex(), tNoise: tex(), tEnv: tex(), uEnv: { value: 0 }, uPx: v2(), uWet: { value: 0 }, uRain: { value: 0 }, uTime: { value: 0 }, uWaterY: { value: -0.6 }, uFrame: { value: 0 }, uCam: { value: new THREE.Vector3() } });
    post.m.ssr.defines = { SSR_STEPS: q.ssr >= 3 ? 40 : q.ssr >= 2 ? 28 : 18, SSR_GROW: q.ssr >= 3 ? '1.09' : q.ssr >= 2 ? '1.13' : '1.2' };
  }
  if (D) {
    const defs = { USE_INSC: 1 }; if (R.ao) defs.USE_AO = 1; if (R.ssr) defs.USE_SSR = 1; if (q.clouds) defs.USE_CLOUDSH = 1; if (q.haze) defs.USE_HAZE = 1; if (q.contact) defs.USE_CONTACT = 1;
    post.m.comp = mat(FS_COMPOSE, { ...depthU(), tScene: tex(), tAO: tex(), tSSR: tex(), tNoise: tex(), uAO: { value: 1 }, uCloud: { value: 0 }, uCloudCov: { value: 0.3 }, uHaze: { value: 0 }, uTime: { value: 0 }, uCloudOff: v2(), uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uCam: { value: new THREE.Vector3() }, uRunway: { value: new THREE.Vector4(640, 2395, 1960, 2500) }, uContact: { value: 0 }, uInsc: { value: 0 }, uInscK: { value: 0.0012 }, uSunCol: { value: new THREE.Color() }, uPx: v2() });
    post.m.comp.defines = defs;
    R.comp = makeRT(w, h);
  }
  if (D && q.aa === 'taa') {
    R.taa = [makeRT(w, h), makeRT(w, h)];
    post.m.taa = mat(FS_TAA, { ...depthU(), tCur: tex(), tHist: tex(), uPrevVP: { value: new THREE.Matrix4() }, uPx: v2(), uFeedback: { value: 0.9 }, uReset: { value: 1 } });
    post.taaOn = true;
  }
  if (D && q.dof) {
    const [dw, dh] = half();
    R.dof = makeRT(dw, dh);
    post.m.dof = mat(FS_DOF, { ...depthU(), tColor: tex(), uPx: v2(), uFocus: { value: 3 }, uAperture: { value: 1 }, uMaxR: { value: 8 } });
    post.m.dof.defines = { DOF_SAMPLES: q.level >= 3 ? 48 : q.level >= 2 ? 36 : 24 };
  }
  if (q.mb) {
    if (!R.taa) R.mb = makeRT(w, h);
    post.m.mb = mat(FS_MB, { ...depthU(), tColor: tex(), uPrevVP: { value: new THREE.Matrix4() }, uPx: v2(), uCenter: { value: new THREE.Vector2(0.5, 0.42) }, uAmount: { value: 0 }, uNearMask: { value: 8 }, uRadial: { value: 0 }, uAspect: { value: 1 } });
    if (D && q.mb === 'cam') post.m.mb.defines = { MB_DEPTH: 1 };
  }
  if (q.adapt) {
    const f = { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter };
    R.lum = makeRT(1, 1, f); R.adapt = [makeRT(1, 1, f), makeRT(1, 1, f)];
    if (!complete(R.lum)) { for (const t of [R.lum, ...R.adapt]) t.dispose(); R.lum = null; R.adapt = null; }
    else { post.m.lum = mat(FS_LUM, { tSrc: tex() }); post.m.adapt = mat(FS_ADAPT, { tCur: tex(), tPrev: tex(), uK: { value: 0.05 }, uReset: { value: 1 } }); post.adaptI = 0; }
  }
  post.m.pre = mat(FS_PREFILTER, { tSrc: tex(), uTexel: v2(), uThreshold: { value: 1 }, uKnee: { value: 0.5 } });
  post.m.down = mat(FS_DOWN, { tSrc: tex(), uTexel: v2() });
  post.m.up = mat(FS_UP, { tSrc: tex(), uTexel: v2(), uGain: { value: 1 } }, { blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true });
  post.m.shafts = mat(FS_SHAFTS, { tSrc: tex(), uSun: { value: new THREE.Vector2(0.5, 0.5) } });
  const defines = { TONEMAP: 'CustomToneMapping' };
  if (samples === 0 && !post.taaOn) defines.FXAA = 1;
  if (post.taaOn) defines.SHARPEN = 1;
  if (q.lens) defines.LENS = 1;
  if (q.shafts) defines.USE_SHAFTS = 1;
  post.m.fin = new THREE.ShaderMaterial({
    vertexShader: VS_FINAL, fragmentShader: FS_FINAL, defines, depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending,
    uniforms: {
      tScene: tex(), tBloom: tex(), tShafts: tex(), tDof: tex(), tAdapt: tex(), tDirt: tex(), toneMappingExposure: { value: 1 }, uCA: { value: 0.006 }, uDirt: { value: 2.2 },
      uTexel: v2(), uSun: { value: new THREE.Vector2(0.5, 0.5) }, uBloom: { value: 0.1 }, uShafts: { value: 0 }, uTime: { value: 0 }, uAspect: { value: 1 },
      uVig: { value: 0.14 }, uGrain: { value: 0.012 }, uSat: { value: 1.0 }, uCon: { value: 0.04 }, uFlare: { value: 0 }, uDusk: { value: 0 }, uSharp: { value: q.level >= 3 ? 0.55 : 0.45 }, uDof: { value: 0 }, uAdaptK: { value: 0.4 }, uKey: { value: 0.16 }, uAdaptOn: { value: 0 },
      uShadowTint: { value: new THREE.Color(0, 0, 0) }, uHighTint: { value: new THREE.Color(0, 0, 0) }, uShaftCol: { value: new THREE.Color(1, 1, 1) }, uFlareCol: { value: new THREE.Color(1, 0.9, 0.75) },
      uLift: { value: new THREE.Vector3(0, 0, 0) }, uGamma: { value: new THREE.Vector3(1, 1, 1) }, uGain: { value: new THREE.Vector3(1, 1, 1) },
    },
  });
  for (const k in post.m) post.m[k].name = { ao: 'ssao', aoBlur: 'ssao blur', ssr: 'reflections', comp: 'compose', taa: 'temporal aa', dof: 'depth of field', mb: 'motion blur', lum: 'luminance', adapt: 'adaptation', pre: 'bloom prefilter', down: 'bloom down', up: 'bloom up', shafts: 'light shafts', fin: 'tone map + grade' }[k] || k;
  post.aoOn = !!R.ao; post.ssrOn = !!R.ssr; post.shaftsOn = !!q.shafts; post.bloomOn = !!q.bloom; post.cloudsOn = !!q.clouds; post.on = true; post.reset = true;
}
function sizePost() {
  if (!post.sceneRT) return;
  const r = G.renderer; internalSize(_size);
  const w = _size.x, h = _size.y, R = post.rt, q = G.quality;
  post.sceneRT.setSize(w, h);
  let mw = w >> 1, mh = h >> 1;
  for (const m of post.mips) { m.setSize(Math.max(1, mw), Math.max(1, mh)); mw = Math.max(2, mw >> 1); mh = Math.max(2, mh >> 1); }
  if (post.shaftRT) post.shaftRT.setSize(post.mips[1].width, post.mips[1].height);
  const hw = Math.max(1, w >> 1), hh = Math.max(1, h >> 1);
  if (R.ao) { const aw = q.ao >= 3 ? w : hw, ah = q.ao >= 3 ? h : hh; R.ao.setSize(aw, ah); R.ao2.setSize(aw, ah); }
  if (R.ssr) R.ssr.setSize(hw, hh);
  if (R.comp) R.comp.setSize(w, h);
  if (R.taa) { R.taa[0].setSize(w, h); R.taa[1].setSize(w, h); }
  if (R.dof) R.dof.setSize(hw, hh);
  if (R.mb) R.mb.setSize(w, h);
  sizeUpscale(w, h);
  post.reset = true;
}
// output upscale targets: an 8-bit copy of the finished picture at render resolution and the upscaled one at screen size
function sizeUpscale(w, h) {
  const r = G.renderer, R = post.rt; r.getDrawingBufferSize(_v2);
  const ow = _v2.x, oh = _v2.y, need = post.on && (ow > w * 1.03 || oh > h * 1.03);
  post.up = need; post.outW = ow; post.outH = oh;
  if (!need) return;
  const b8 = { type: THREE.UnsignedByteType };
  if (!R.ldr) { R.ldr = makeRT(w, h, b8); R.up = makeRT(ow, oh, b8); post.m.easu = mat(FS_EASU, { tSrc: { value: null }, uInSize: { value: new THREE.Vector2() }, uInPx: { value: new THREE.Vector2() } }); post.m.rcas = mat(FS_RCAS, { tSrc: { value: null }, uPx: { value: new THREE.Vector2() }, uSharp: { value: 0.8 }, uGrain: { value: 0.01 }, uTime: { value: 0 } }); post.m.easu.name = 'upscale (edge-adaptive)'; post.m.rcas.name = 'sharpen + grain (screen)'; }
  R.ldr.setSize(w, h); R.up.setSize(ow, oh);
}
const _v2 = new THREE.Vector2();

export function initRenderer() {
  G.isTouch = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
  patchFogChunks();
  const q = G.quality = pickQuality(G.settings.quality);
  if (q.cascade && !patchFogChunks.cascade) q.cascade = 0;
  const canvas = document.getElementById('game');
  const r = G.renderer = new THREE.WebGLRenderer({ canvas, antialias: !q.post && !q.noAA, powerPreference: 'high-performance', stencil: false, alpha: false });
  // three.js submits an instanced batch with no instances in it (and a mesh with an empty draw range) like any other
  // draw: program, uniforms, buffers, then a call that draws nothing. The pooled batches (each car model's body, glass and
  // wheels, glows, decals, tyre marks...) are mostly empty at any moment: about a fifth of a frame's draw calls. Skip them.
  { const draw = r.renderBufferDirect.bind(r); r.renderBufferDirect = function (camera, scene, geometry, material, object, group) { if (object.isInstancedMesh ? object.count === 0 : geometry.drawRange.count === 0) return; draw(camera, scene, geometry, material, object, group); }; }
  // sharp on dense screens, but within a pixel budget: a tablet or 4K laptop at 2x would otherwise draw 5+ megapixels of HDR
  const dpr = window.devicePixelRatio || 1, area = Math.max(1, window.innerWidth * window.innerHeight), budget = q.budget || 2.6e6;
  basePR = q.pixelRatio = Math.max(Math.min(1, dpr), Math.min(q.pixelRatio, dpr, Math.sqrt(budget / area)));
  if (q.lowRes) basePR = q.pixelRatio = Math.max(0.3, Math.min(dpr, Math.sqrt(budget / area))); // Lite: below the screen's resolution, stretched by CSS (lite.js)
  r.setPixelRatio(q.pixelRatio);
  r.setSize(window.innerWidth, window.innerHeight, false);
  r.outputColorSpace = THREE.SRGBColorSpace;
  r.toneMapping = THREE.CustomToneMapping;
  r.toneMappingExposure = 1.0;
  r.shadowMap.enabled = q.shadows;
  r.shadowMap.type = THREE.PCFShadowMap;
  r.setClearColor(0x000000, 1);
  r.info.autoReset = false;
  G.scene = new THREE.Scene();
  G.camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.35, q.far);
  G.scene.add(G.camera);
  // the HDR chain needs float colour buffers; without them fall back to drawing straight to the screen
  if (q.post && !(r.extensions.has('EXT_color_buffer_float') || r.extensions.has('EXT_color_buffer_half_float'))) { q.post = q.bloom = q.shafts = false; q.ao = q.ssr = 0; q.depth = false; }
  if (q.post) { try { buildPost(); resize(); } catch (e) { console.warn('post-processing unavailable', e); post.on = false; for (const m of post.mips) m.dispose(); if (post.sceneRT) post.sceneRT.dispose(); post.mips = []; post.sceneRT = null; r.setRenderTarget(null); q.post = q.bloom = q.shafts = false; q.ao = q.ssr = 0; } }
  G.bloom = bloomState;
  G.post = PostAPI;
  buildLadder();
  try { if (window.__NOADAPT) G.noAdapt = true; } catch (e) { /* ignore */ }
  G.gfx = {
    post, adapt, lod, reset: resetAdapt, tick: (dt, fps) => adaptQuality(dt, fps, true), get passes() { return describePasses(); }, gpu: gpuInfo(),
    setPerfMode, get perfMode() { return perfMode(); },
    tonemap(name) { if (post.m.fin) { post.m.fin.defines.TONEMAP = name; post.m.fin.needsUpdate = true; } },
    debugAO(on) { post.debugAO = !!on; },
    finishLod() { if (lod.city && !lod.city.done) lod.city.step(1e9); return !!(lod.city && lod.city.done); },
    // Cut the city's level-of-detail meshes now, in slices, handing the page back to the browser between them (pause) so a
    // loading bar keeps moving. The slow presets do this behind the loading screen (main.js): left to the first minutes of
    // play, a few milliseconds a frame, every chunk not yet cut is drawn whole.
    async buildLod(pause, onStep) {
      lodStep(G.camera, 0); const L = lod.city; if (!L || L.done) return;
      const n0 = L.queue.length || 1;
      for (let i = 0; i < 5000 && !L.done; i++) { L.step(40); if (onStep) onStep(1 - L.queue.length / n0); await pause(); }
    },
    // the height in pixels of the picture the scene is drawn into (screen-sized point sprites scale by it)
    get renderH() { return post.sceneRT ? post.sceneRT.height : G.renderer.domElement.height; },
    get renderW() { return post.sceneRT ? post.sceneRT.width : G.renderer.domElement.width; },
    get outputSize() { return [G.renderer.domElement.width, G.renderer.domElement.height]; },
    get upscaling() { return !!post.up; },
    passPixels, memory: gpuMemory,
    pinScale(k) { if (G.dynRes && G.dynRes.pin) G.dynRes.pin(k); },
  };
  if (q.lite && G.liteInit) G.liteInit(); // stand-in lights, world matrices for what is shown only (lite.js)
}

// after the browser gave a lost context back: the targets are re-made and the history (TAA, eye adaptation, SSR) starts
// over instead of blending with nothing (gfxreset.js)
export function resetPostAfterLoss() { post.reset = true; post.adaptReset = true; post.ssrClear = false; post.dofFocus = 0; _lastCam.set(1e9, 0, 0); sizePost(); }

export function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  G.renderer.setPixelRatio(outRatio());
  G.renderer.setSize(w, h, false);
  G.camera.aspect = w / h; G.camera.updateProjectionMatrix();
  sizePost();
}

function describePasses() {
  const q = G.quality, R = post.rt;
  const p = ['scene' + (post.on && post.sceneRT ? ' (HDR' + (post.sceneRT.samples ? ', msaa ' + post.sceneRT.samples : '') + (post.sceneRT.depthTexture ? ', depth' : '') + ')' : ' (direct)')];
  if (q.shadows && !q.shadowsOff) p.unshift('shadow map ' + q.shadowMap + (q.cascade && G.sky && G.sky.sun2 && G.sky.sun2.castShadow ? ' + far cascade ' + q.cascade : ''));
  if (lod.city) p.unshift('city lod ' + (lod.city.done ? 'ready' : 'building'));
  if (lod.probe && lod.probe.on) p.unshift('reflection probe ' + lod.probe.size);
  if (lod.lamp && lod.lamp.light.intensity > 0) p.unshift('street lamp spot light + shadow ' + lod.lamp.light.shadow.mapSize.x);
  if (post.on) {
    if (post.aoOn && R.ao) p.push('ssao ' + (q.ao >= 3 ? 'full' : 'half') + '-res ' + post.m.ao.defines.AO_SAMPLES + ' taps + blur');
    if (post.ssrOn && R.ssr) p.push('screen-space reflections (wet ground, water) ' + post.m.ssr.defines.SSR_STEPS + ' steps');
    if (post.m.comp) p.push('compose' + (post.cloudsOn ? ' + cloud shadows' : '') + (q.haze ? ' + heat haze' : ''));
    if (post.taaOn) p.push('temporal aa + sharpen');
    if (post.m.dof) p.push('depth of field (cutscenes)');
    if (post.m.mb) p.push('motion blur (' + q.mb + ')');
    if (post.rt.adapt) p.push('eye adaptation');
    if (post.bloomOn) p.push('bloom ' + post.levels + ' mips');
    if (post.shaftsOn) p.push('light shafts (when the sun is in view)');
    p.push('tone map + grade' + (post.m.fin.defines.FXAA ? ' + fxaa' : ''));
  }
  return p;
}

function pass(material, target, src, texelW, texelH) {
  const r = G.renderer;
  if (src && material.uniforms.tSrc) material.uniforms.tSrc.value = src;
  if (texelW && material.uniforms.uTexel) material.uniforms.uTexel.value.set(1 / texelW, 1 / texelH);
  post.quad.material = material;
  r.setRenderTarget(target);
  post.quad.render(r);
  if (post.rec) post.rec.push([material.name || 'pass', target ? target.width * target.height : r.domElement.width * r.domElement.height]);
}
// pixels shaded per pass in the last frame (G.gfx.passPixels()): [name, pixels] in drawing order, plus the total
function passPixels() {
  const L = (post.recLast || []).slice(), q = G.quality, S = post.sceneRT;
  if (q.shadows && !q.shadowsOff && G.sky && G.sky.sun.castShadow) L.unshift(['shadow map (depth)', q.shadowMap * q.shadowMap]);
  if (lod.lamp && lod.lamp.light.intensity > 0 && lod.lamp.light.castShadow) L.unshift(['street lamp shadow (depth)', lod.lamp.light.shadow.mapSize.x ** 2]);
  if (G.sky && G.sky.sun2 && G.sky.sun2.castShadow) L.unshift(['far cascade (every ' + (q.level >= 3 ? 4 : 8) + ' frames)', Math.round(q.cascade * q.cascade / (q.level >= 3 ? 4 : 8))]);
  if (S) L.splice(L.findIndex((x) => !/shadow|cascade/.test(x[0])), 0, ['scene (HDR + depth)', S.width * S.height]);
  else L.push(['scene (straight to the canvas)', G.renderer.domElement.width * G.renderer.domElement.height]);
  const total = L.reduce((a, x) => a + x[1], 0);
  return { internal: S ? S.width + 'x' + S.height : G.renderer.domElement.width + 'x' + G.renderer.domElement.height, output: G.renderer.domElement.width + 'x' + G.renderer.domElement.height, passes: L.map((x) => x[0] + ' ' + (x[1] / 1e6).toFixed(3) + ' MP'), totalMP: +(total / 1e6).toFixed(2) };
}
// rough GPU memory of render targets, textures and geometry (MB)
function gpuMemory() {
  const rts = new Set(), add = (t) => { if (t && t.isRenderTarget) rts.add(t); };
  add(post.sceneRT); add(post.shaftRT); post.mips.forEach(add);
  for (const k in post.rt) { const v = post.rt[k]; if (Array.isArray(v)) v.forEach(add); else add(v); }
  let rtB = 0; for (const t of rts) { const bpp = t.texture.type === THREE.HalfFloatType ? 8 : 4; rtB += t.width * t.height * (bpp + (t.depthTexture ? 4 : 0)) * (t.samples > 1 ? t.samples : 1); }
  let shB = 0; G.scene.traverse((o) => { if (o.isLight && o.shadow && o.shadow.map) shB += o.shadow.map.width * o.shadow.map.height * 4; });
  const tex = new Set(), geo = new Set();
  const addT = (m) => { for (const k in m) { const v = m[k]; if (v && v.isTexture) tex.add(v); } if (m.uniforms) for (const k in m.uniforms) { const v = m.uniforms[k].value; if (v && v.isTexture) tex.add(v); } };
  G.scene.traverse((o) => { if (o.geometry) geo.add(o.geometry); const m = o.material; if (m) (Array.isArray(m) ? m : [m]).forEach(addT); });
  for (const k in TEX) { const v = TEX[k]; if (v && v.isTexture) tex.add(v); }
  let txB = 0; for (const t of tex) { if (t.isRenderTargetTexture) continue; const im = t.image; if (!im) continue; const w = im.width || 0, h = im.height || 0, d = im.depth || 1; txB += w * h * d * 4 * (t.generateMipmaps !== false && !t.isDataTexture ? 1.33 : 1) * (t.isCubeTexture ? 6 : 1); }
  let gB = 0; for (const g of geo) { for (const k in g.attributes) { const a = g.attributes[k]; gB += a.array ? a.array.byteLength : 0; } if (g.index) gB += g.index.array.byteLength; }
  const MB = (b) => +(b / 1048576).toFixed(1);
  return { renderTargetsMB: MB(rtB), shadowMapsMB: MB(shB), texturesMB: MB(txB), textureCount: tex.size, geometryMB: MB(gB), geometries: geo.size };
}
function setDepthU(u, cam) {
  u.tDepth.value = post.sceneRT.depthTexture; u.uInvProj.value.copy(_projInv); u.uProj.value.copy(_proj); u.uView.value.copy(cam.matrixWorldInverse); u.uInvView.value.copy(cam.matrixWorld); u.uNear.value = cam.near; u.uFar.value = cam.far;
}

// the static world's budget (built over the first frames once the city and props exist)
function lodStep(cam, dt) {
  if (!lod.tried && G.world && G.world.chunks && G.props && G.props.root && G.sky) {
    lod.tried = true;
    try { lod.city = new CityLOD(G.world, G.quality); } catch (e) { console.warn('city lod unavailable', e); }
    try { lod.props = new PropCull(G.props, G.scene, G.quality); } catch (e) { console.warn('prop culling unavailable', e); }
    try { lod.fx = new LightFx(G.scene, G.quality); } catch (e) { console.warn('light cones unavailable', e); }
    try { if (G.quality.post) lod.lamp = new LampShadow(G.scene, G.quality); } catch (e) { console.warn('lamp light unavailable', e); }
    try { if (G.quality.probe) lod.probe = new EnvProbe(G.renderer, G.quality); } catch (e) { console.warn('reflection probe unavailable', e); }
    const sh = G.sky.sun.shadow; sh.camera.layers.set(0); sh.camera.layers.enable(SHADOW_LAYER);
    // the far cascade draws only the merged city casters, prop shadow sets and landmarks (layer 1), not people and cars
    if (G.sky.sun2) {
      G.sky.sun2.shadow.camera.layers.set(SHADOW_LAYER);
      const chunks = new Set(G.world.chunks.values());
      for (const g of G.world.root.children) if (!chunks.has(g) && g !== (lod.city && lod.city.far)) g.traverse((o) => { if (o.castShadow) o.layers.enable(SHADOW_LAYER); });
    }
  }
  if (lod.city) lod.city.update(cam);
  if (lod.props) lod.props.update(cam, dt);
  if (lod.fx) lod.fx.update(cam, dt);
  if (lod.lamp) lod.lamp.update(cam, dt);
  if (lod.probe) lod.probe.update(cam, dt, lod.city);
}

// ---- safety net against a screen that goes one flat colour while the game runs on underneath (a non-finite number in a
// light, the exposure or the screen effects' history makes every pixel black, or the night grade's blue). Lights with a
// non-finite setting are put right every frame; and once a second a few pixels of the finished frame are read: a picture
// that stays one flat colour for three seconds of normal play gets the lights, exposure and history started over.
const _lights = []; let _lightsT = 0, _flatN = 0, _chkT = 0; const _px = new Uint8Array(4);
function sanitizeLights(dt) {
  if ((_lightsT -= dt) <= 0) { _lightsT = 2; _lights.length = 0; G.scene.traverse((o) => { if (o.isLight) _lights.push(o); }); }
  for (const l of _lights) {
    if (!Number.isFinite(l.intensity)) { l.intensity = 0; G.lightHeals = (G.lightHeals || 0) + 1; }
    const p = l.position; if (!Number.isFinite(p.x + p.y + p.z)) { p.set(0, -500, 0); l.intensity = 0; G.lightHeals = (G.lightHeals || 0) + 1; }
    const c = l.color; if (!Number.isFinite(c.r + c.g + c.b)) { c.setRGB(1, 1, 1); G.lightHeals = (G.lightHeals || 0) + 1; }
    if (l.distance !== undefined && !Number.isFinite(l.distance)) l.distance = 0;
  }
}
function flatWatch(r, dt) {
  // (reading pixels back makes the frame wait for the GPU: a hitch on a weak one. Without the post chain there is no
  // exposure or screen history to go wrong, lights and exposure are checked every frame anyway, so the look is rare there)
  if ((_chkT -= dt) > 0) return; _chkT = G.quality.flatEvery || (post.on ? 1 : 12);
  const gl = r.getContext(); if (gl.isContextLost()) return;
  const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight; let mn = 765, mx = 0, sum = 0;
  for (const [u, v] of [[0.2, 0.25], [0.5, 0.5], [0.8, 0.3], [0.3, 0.75], [0.75, 0.8]]) { gl.readPixels(Math.floor(W * u), Math.floor(H * v), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, _px); const t = _px[0] + _px[1] + _px[2]; mn = Math.min(mn, t); mx = Math.max(mx, t); sum += t; }
  const normal = G.mode === 'play' && !(G.hud && G.hud.fadeV > 0.3) && !(G.inworld && G.inworld.lift && G.inworld.lift.R);
  _flatN = mx - mn < 6 && normal ? _flatN + 1 : 0;
  if (_flatN >= 3) { _flatN = 0; rescueScreen(); }
}
export function rescueScreen() {
  G.screenRescues = (G.screenRescues || 0) + 1; if (G.screenRescues < 4) console.warn('the picture stayed flat: lights, exposure and screen history started over');
  post.exposure = G.sky && G.sky.grade && Number.isFinite(G.sky.grade.exposure) ? G.sky.grade.exposure : 1; post.reset = true; post.adaptReset = true; post.ssrClear = false;
  for (const l of _lights) { if (!Number.isFinite(l.intensity)) l.intensity = 0; }
  if (G.cam && G.cam._heal) G.cam._heal();
}

export function render(dt) {
  const r = G.renderer, sky = G.sky, cam = G.camera, q = G.quality;
  r.info.reset();
  try { sanitizeLights(dt || 0.016); } catch (e) { /* ignore */ }
  const gr = sky && sky.grade;
  // exposure follows the grade smoothly (cuts between a dark room and the street ease in instead of popping)
  // (exposure is smoothed frame to frame, so one non-finite value would stay for good: every pixel black, or the night
  // grade's blue. Start it over from the grade.)
  if (!(dt >= 0 && dt < 1)) dt = 1 / 60;
  if (!Number.isFinite(post.exposure) || post.exposure <= 0) post.exposure = gr && Number.isFinite(gr.exposure) && gr.exposure > 0 ? gr.exposure : 1;
  if (gr && !(Number.isFinite(gr.exposure) && gr.exposure > 0)) gr.exposure = 1;
  if (gr) { const k = 1 - Math.exp(-dt / (gr.exposure > post.exposure ? 0.45 : 0.9)); post.exposure += (gr.exposure - post.exposure) * (post.reset ? 1 : k); post.gradeExp = 1 + ((GO.o.exposure ?? 1) - 1) * GO.w; r.toneMappingExposure = post.exposure * post.gradeExp; }
  try { lodStep(cam, dt); } catch (e) { if ((G.errCount = (G.errCount || 0) + 1) < 20) console.error(e); }
  if (q.lite && G.litePre) G.litePre(cam, dt);
  if (!post.on) { r.setRenderTarget(null); r.render(G.scene, cam); G.drawCalls = r.info.render.calls; G.tris = r.info.render.triangles; try { flatWatch(r, dt); } catch (e) { /* ignore */ } return; }
  const S = post.sceneRT, M = post.mips, f = post.m.fin.uniforms, R = post.rt, D = !!S.depthTexture;
  post.frame++; post.recLast = post.rec; post.rec = [];
  // camera cut (teleport, cutscene shot change): drop the history
  cam.updateMatrixWorld();
  cam.getWorldDirection(_v);
  if (cam.position.distanceToSquared(_lastCam) > 15 * 15 || _v.dot(_lastDir) < 0.8) post.reset = true;
  _lastCam.copy(cam.position); _lastDir.copy(_v);
  // 1. scene into the HDR target (sub-pixel jitter for the temporal resolve)
  _proj.copy(cam.projectionMatrix); _projInv.copy(cam.projectionMatrixInverse);
  if (post.taaOn) { const h = HALTON[post.frame % 8], e = cam.projectionMatrix.elements; e[8] += (h[0] - 0.5) * 2 / S.width; e[9] += (h[1] - 0.5) * 2 / S.height; }
  r.setRenderTarget(S); r.autoClear = true;
  r.render(G.scene, cam);
  if (post.taaOn) { cam.projectionMatrix.copy(_proj); }
  G.drawCalls = r.info.render.calls; G.tris = r.info.render.triangles;
  r.autoClear = false;
  r.setClearColor(0x000000, 1);
  const wet = sky ? sky.wetness : 0, t = sky ? sky.t : 0;
  let src = S.texture;
  // 2. ambient occlusion (from depth, normals rebuilt from depth)
  const aoOn = post.aoOn && R.ao && D;
  if (aoOn) {
    const u = post.m.ao.uniforms; setDepthU(u, cam); u.uPx.value.set(1 / S.width, 1 / S.height); u.uFrame.value = post.taaOn ? post.frame % 64 : 0; u.uIntensity.value = 2.2;
    pass(post.m.ao, R.ao);
    const b = post.m.aoBlur.uniforms;
    b.uDir.value.set(1 / R.ao.width, 0); pass(post.m.aoBlur, R.ao2, R.ao.texture);
    b.uDir.value.set(0, 1 / R.ao.height); pass(post.m.aoBlur, R.ao, R.ao2.texture);
  }
  // 3. reflections in wet ground and water
  const ssrOn = post.ssrOn && R.ssr && D && sky && !sky.interior && !(q.ssrWet && wet < 0.04); // (handheld: only while the ground is wet)
  if (ssrOn) {
    const u = post.m.ssr.uniforms; setDepthU(u, cam); u.tScene.value = S.texture; u.tNoise.value = TEX.noise || null; u.uPx.value.set(1 / S.width, 1 / S.height);
    const pr = lod.probe && lod.probe.ready && lod.probe.on ? lod.probe.rt.texture : null; u.tEnv.value = pr; u.uEnv.value = pr ? 1 : 0;
    u.uWet.value = wet; u.uRain.value = sky.w.rain; u.uTime.value = t; u.uFrame.value = post.taaOn ? post.frame % 64 : 0; u.uCam.value.copy(cam.position);
    pass(post.m.ssr, R.ssr);
  }
  // 4. compose
  if (post.m.comp && D) {
    const u = post.m.comp.uniforms; setDepthU(u, cam);
    u.tScene.value = src; u.tAO.value = R.ao ? R.ao.texture : null; u.tSSR.value = R.ssr ? R.ssr.texture : null; u.tNoise.value = TEX.noise || null;
    u.uAO.value = aoOn ? (gr ? gr.ao : 0.9) * 1.35 : 0; u.uTime.value = t; u.uCam.value.copy(cam.position);
    if (!ssrOn && R.ssr && !post.ssrClear) { r.setClearColor(0x000000, 0); r.setRenderTarget(R.ssr); r.clear(); r.setClearColor(0x000000, 1); post.ssrClear = true; }
    if (ssrOn) post.ssrClear = false;
    let cl = 0, hz = 0;
    if (sky && !sky.interior) {
      const w = sky.w, sunUp = sky.u.uSunUp.value;
      cl = post.cloudsOn ? 0.4 * sky.daylight * sunUp * (1 - w.fog) * smoothstep(0.06, 0.3, w.cloud) * (1 - smoothstep(0.82, 1.0, w.cloud)) : 0;
      hz = q.haze ? sky.daylight * smoothstep(0.35, 0.8, sky.sunDir.y) * (1 - w.cloud) * (1 - wet) : 0;
      u.uCloudCov.value = w.cloud; u.uCloudOff.value.copy(sky.windOff).multiplyScalar(1.0); u.uSunDir.value.copy(sky.sunDir);
    }
    u.uCloud.value = cl; u.uHaze.value = hz;
    const sunK = sky && !sky.interior ? sky.u.uSunUp.value * sky.daylight * (1 - sky.w.cloud * sky.w.cloud * 0.8) : 0;
    u.uContact.value = q.contact && sky && sky.sun.castShadow ? 0.42 * sunK : 0;
    u.uInsc.value = sky && !sky.interior ? (0.25 + 0.55 * sky.dusk) * sunK * (1 - sky.w.fog * 0.5) : 0; u.uInscK.value = 0.0009 + (sky ? sky.w.fog * 0.004 : 0);
    if (sky) u.uSunCol.value.copy(sky.sunColor);
    pass(post.m.comp, R.comp); src = R.comp.texture;
  }
  // 5. temporal anti-aliasing
  if (post.taaOn) {
    const cur = R.taa[post.taaI], hist = R.taa[1 - post.taaI], u = post.m.taa.uniforms; setDepthU(u, cam);
    u.tCur.value = src; u.tHist.value = hist.texture; u.uPrevVP.value.copy(post.prevVP); u.uPx.value.set(1 / S.width, 1 / S.height); u.uReset.value = post.reset ? 1 : 0;
    pass(post.m.taa, cur); src = cur.texture; post.taaI = 1 - post.taaI;
  }
  // 6. depth of field in cutscenes (G.cam.dofFocus, metres)
  const focus = G.cam && G.cam.dofFocus, dofWant = post.m.dof && G.mode === 'cutscene' && focus > 0 ? 1 : 0;
  post.dofAmt += (dofWant - post.dofAmt) * (1 - Math.exp(-dt * 4));
  if (post.dofAmt < 0.01 && !dofWant) post.dofAmt = 0;
  f.uDof.value = 0;
  if (post.dofAmt > 0 && R.dof) {
    const u = post.m.dof.uniforms; setDepthU(u, cam);
    // focus pulls glide (log-distance, ~G.cam.dofPull s); a camera cut snaps
    const want = focus > 0 ? focus : (post.dofFocus || 4);
    if (!post.dofFocus || post.reset) post.dofFocus = want;
    else { const pull = (G.cam && G.cam.dofPull) || 0.45; post.dofFocus = Math.exp(Math.log(post.dofFocus) + (Math.log(want) - Math.log(post.dofFocus)) * (1 - Math.exp(-dt / Math.max(0.05, pull) * 2.2))); }
    const fd = post.dofFocus, ap = G.cam && G.cam.dofAperture > 0 ? G.cam.dofAperture : (fd < 3 ? 1.6 : fd < 8 ? 1.15 : 0.8);
    u.tColor.value = src; u.uPx.value.set(1 / R.dof.width, 1 / R.dof.height); u.uFocus.value = fd; u.uAperture.value = ap; u.uMaxR.value = R.dof.height * (q.level >= 3 ? 0.03 : 0.024);
    pass(post.m.dof, R.dof); f.tDof.value = R.dof.texture; f.uDof.value = post.dofAmt;
  }
  // 7. motion blur at speed (camera velocity; G.cam.speedBlur 0..1, else the player's vehicle speed)
  if (post.m.mb) {
    const P = G.player, v = P && P.vehicle;
    let want = G.cam && G.cam.speedBlur != null ? G.cam.speedBlur : v ? smoothstep(16, 46, Math.abs(v.speed || 0)) : 0;
    if (G.mode !== 'play' && !(G.cam && G.cam.speedBlur != null)) want = 0;
    post.mbAmt += (want - post.mbAmt) * (1 - Math.exp(-dt * 3));
    if (post.mbAmt > 0.02 && !post.reset) {
      const u = post.m.mb.uniforms, out = R.taa ? R.comp : R.mb;
      if (D) setDepthU(u, cam);
      u.tColor.value = src; u.uPrevVP.value.copy(post.prevVP); u.uPx.value.set(1 / S.width, 1 / S.height); u.uAspect.value = S.width / S.height;
      u.uAmount.value = post.mbAmt * 0.55; u.uRadial.value = post.mbAmt * 0.035;
      u.uNearMask.value = v ? cam.position.distanceTo(_v.set(v.x, v.y, v.z)) + (v.hl || 2.4) + 1.5 : 2;
      if (out) { pass(post.m.mb, out); src = out.texture; }
    }
  }
  // 8. eye adaptation
  if (R.adapt) {
    post.m.lum.uniforms.tSrc.value = src; pass(post.m.lum, R.lum);
    const a = post.m.adapt.uniforms, o = R.adapt[post.adaptI], p = R.adapt[1 - post.adaptI];
    a.tCur.value = R.lum.texture; a.tPrev.value = p.texture; a.uK.value = 1 - Math.exp(-dt * 1.4); a.uReset.value = post.adaptReset === false ? 0 : 1; post.adaptReset = false;
    pass(post.m.adapt, o); post.adaptI = 1 - post.adaptI;
    f.tAdapt.value = o.texture; f.uAdaptOn.value = 1;
    f.uKey.value = sky && sky.interior ? 0.14 : 0.1 + 0.06 * (sky ? sky.daylight : 1);
  } else f.uAdaptOn.value = 0;
  // 9. bloom: threshold, blur down, blur back up accumulating
  if (post.bloomOn) {
    const inside = sky && sky.interior, night = sky ? sky.night : 0;
    const pu = post.m.pre.uniforms; pu.uThreshold.value = bloomState.threshold = (inside ? 1.4 : 1.45 - night * 0.42) / Math.max(0.6, post.gradeExp || 1); pu.uKnee.value = bloomState.knee = 0.45;
    bloomState.strength = inside ? 0.28 : 0.42 + night * 0.4 + (sky ? sky.w.fog * 0.3 + sky.w.rain * 0.22 : 0);
    pass(post.m.pre, M[0], src, S.width, S.height);
    for (let i = 1; i < M.length; i++) pass(post.m.down, M[i], M[i - 1].texture, M[i - 1].width, M[i - 1].height);
    // 10. light shafts from the thresholded image, smeared toward the sun
    let shaft = 0;
    if (post.shaftsOn && sky && sky.sunScreen) {
      const ss = sky.sunScreen; shaft = ss.shafts;
      if (shaft > 0.01) { post.m.shafts.uniforms.uSun.value.set(ss.x, ss.y); pass(post.m.shafts, post.shaftRT, M[1].texture); f.tShafts.value = post.shaftRT.texture; if (ss.color) f.uShaftCol.value.copy(ss.color); }
    }
    f.uShafts.value = shaft;
    for (let i = M.length - 1; i > 0; i--) { post.m.up.uniforms.uGain.value = 1.0; pass(post.m.up, M[i - 1], M[i].texture, M[i].width, M[i].height); }
    f.tBloom.value = M[0].texture; f.uBloom.value = bloomState.strength / M.length;
  } else { f.uBloom.value = 0; f.uShafts.value = 0; f.tBloom.value = M[0].texture; }
  // 11. composite, tone map, grade
  f.tScene.value = src; f.uTexel.value.set(1 / S.width, 1 / S.height); f.uAspect.value = S.width / S.height; f.uTime.value = (f.uTime.value + dt) % 1000;
  f.toneMappingExposure.value = r.toneMappingExposure;
  if (gr) {
    f.uSat.value = gr.sat; f.uCon.value = gr.contrast; f.uVig.value = gr.vignette; f.uShadowTint.value.copy(gr.shadowTint); f.uHighTint.value.copy(gr.highTint); f.uGrain.value = gr.grain;
    if (gr.lift) { f.uLift.value.copy(gr.lift); f.uGamma.value.copy(gr.gamma); f.uGain.value.copy(gr.gain); }
  }
  applyGradeOverride(f, dt);
  if (sky && sky.sunScreen) { f.uSun.value.set(sky.sunScreen.x, sky.sunScreen.y); f.uFlare.value = sky.sunScreen.flare; f.uDusk.value = sky.dusk || 0; if (sky.sunScreen.color) f.uFlareCol.value.copy(sky.sunScreen.color); } else f.uFlare.value = 0;
  if (post.m.fin.defines.LENS) { f.tDirt.value = TEX.noise || null; }
  if (post.debugAO && R.ao) { f.tScene.value = R.ao.texture; }
  // 12. at a render resolution below the screen's: the graded picture goes to an 8-bit target, is upscaled along its
  // edges to the screen and sharpened there, with the grain added at screen resolution
  const up = post.up && R.ldr && !post.debugAO, grain = f.uGrain.value;
  f.uSharp.value = up ? 0 : q.level >= 3 ? 0.55 : 0.45; if (up) f.uGrain.value = 0;
  pass(post.m.fin, up ? R.ldr : null);
  if (up) {
    const e = post.m.easu.uniforms; e.uInSize.value.set(R.ldr.width, R.ldr.height); e.uInPx.value.set(1 / R.ldr.width, 1 / R.ldr.height);
    pass(post.m.easu, R.up, R.ldr.texture);
    const c = post.m.rcas.uniforms; c.uPx.value.set(1 / R.up.width, 1 / R.up.height); c.uGrain.value = grain; c.uTime.value = f.uTime.value; c.uSharp.value = q.rcas != null ? q.rcas : 0.8;
    pass(post.m.rcas, null, R.up.texture);
  }
  try { flatWatch(r, dt); } catch (e) { /* ignore */ }
  r.autoClear = true;
  // last frame's (unjittered) view-projection for reprojection
  post.prevVP.multiplyMatrices(_proj, cam.matrixWorldInverse);
  post.reset = false;
}
// ---------------------------------------------------------------------------------------------------------------
// Scripted grade (cutscenes): G.post.setGrade({ exposure, lift, gamma, gain, sat, contrast, vignette, shadowTint,
// highTint, bloom, grain }, fadeSeconds) blends over the time-of-day grade; G.post.clearGrade(fadeSeconds) hands back.
// lift/gamma/gain/tints take [r,g,b] or one number; exposure and bloom are multipliers; the rest replace the value.
const GO = { o: {}, w: 0, target: 0, fade: 0.6 };
const _gv = new THREE.Vector3();
function v3(x, d) { return x == null ? null : Array.isArray(x) ? _gv.set(x[0], x[1], x[2]) : typeof x === 'number' ? _gv.set(x, x, x) : x.isColor ? _gv.set(x.r, x.g, x.b) : _gv.set(x.x, x.y, x.z); }
function applyGradeOverride(f, dt) {
  GO.w += (GO.target - GO.w) * Math.min(1, dt / Math.max(0.02, GO.fade) * 3); if (!Number.isFinite(GO.w)) GO.w = GO.target || 0;
  if (Math.abs(GO.w - GO.target) < 0.002) GO.w = GO.target;
  const w = GO.w, o = GO.o; if (w <= 0) return;
  const mixN = (u, k) => { if (o[k] != null) u.value += (o[k] - u.value) * w; };
  mixN(f.uSat, 'sat'); mixN(f.uCon, 'contrast'); mixN(f.uVig, 'vignette'); mixN(f.uGrain, 'grain');
  const mixV = (u, k) => { const v = v3(o[k]); if (v) u.value.lerp(v, w); };
  mixV(f.uLift, 'lift'); mixV(f.uGamma, 'gamma'); mixV(f.uGain, 'gain');
  for (const [u, k] of [[f.uShadowTint, 'shadowTint'], [f.uHighTint, 'highTint']]) { const v = v3(o[k]); if (v) { u.value.r += (v.x - u.value.r) * w; u.value.g += (v.y - u.value.g) * w; u.value.b += (v.z - u.value.b) * w; } }
  if (o.bloom != null) f.uBloom.value *= 1 + (o.bloom - 1) * w;
}
export const PostAPI = {
  setGrade(o = {}, fade = 0.6) { GO.o = { ...o }; GO.target = 1; GO.fade = fade; if (fade <= 0) GO.w = 1; },
  clearGrade(fade = 0.8) { GO.target = 0; GO.fade = fade; if (fade <= 0) GO.w = 0; },
  get grade() { return { ...GO.o, weight: GO.w }; },
};

function smoothstep(a, b, x) { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }

// ---------------------------------------------------------------------------------------------------------------
// Adaptive quality. Sustained low frame rate walks down a ladder (resolution first on dense screens, then effects);
// sustained headroom walks back up. A rung that proved too slow twice is not tried again this session.
// Settings > Frame rate: 'performance' aims at 60 fps, 'balanced' at 40+, 'quality' only steps down below ~26.
const MODES = { performance: { lo: 50, hi: 58 }, balanced: { lo: 33, hi: 54 }, quality: { lo: 25, hi: 50 } };
function perfMode() { const m = G.settings && G.settings.perfMode; return MODES[m] ? m : 'balanced'; }
function setPerfMode(m) { if (!MODES[m]) return; if (G.settings) G.settings.perfMode = m; adapt.slow = adapt.fast = 0; adapt.grace = Math.max(adapt.grace, 2); }
const adapt = { slow: 0, fast: 0, step: 0, grace: 8, ladder: [], fails: [], cool: 0, warm: 0 };
function buildLadder() {
  const q = G.quality, L = [{}];
  const res = (k) => ({ pr: k }), fx = (o) => o;
  if (!q.auto) { for (const k of [0.85, 0.72, 0.6]) L.push(res(k)); } // an explicit preset only ever trades resolution
  else if (q.level >= 2) {
    if (basePR > 1.2) L.push(res(0.88));
    if (q.probe) L.push(fx({ probe: false }));
    L.push(fx({ lod: 0.8, cones: false }));
    if (basePR > 1.2) L.push(res(0.76));
    if (q.ao) L.push(fx({ ao: false }));
    if (q.cascade) L.push(fx({ cascade: false }));
    L.push(res(basePR > 1.2 ? 0.66 : 0.88));
    if (q.ssr) L.push(fx({ ssr: false, clouds: false }));
    L.push(fx({ lod: 0.65 }));
    if (q.shafts) L.push(fx({ shafts: false }));
    L.push(res(basePR > 1.2 ? 0.58 : 0.78));
    if (q.shadows) L.push(fx({ shadows: false }));
    L.push(res(basePR > 1.2 ? 0.5 : 0.68));
  } else if (basePR > 1.3) {
    L.push(res(0.85), res(0.72));
    if (q.ao) L.push(fx({ ao: false }));
    if (q.shafts) L.push(fx({ shafts: false }));
    L.push(fx({ lod: 0.75, cones: false }));
    L.push(res(0.62));
    if (q.ssr) L.push(fx({ ssr: false, clouds: false }));
    if (q.shadows) L.push(fx({ shadows: false }));
    if (q.bloom) L.push(fx({ bloom: false }));
    L.push(res(0.52));
  } else {
    if (q.ao) L.push(fx({ ao: false }));
    if (q.shafts) L.push(fx({ shafts: false }));
    L.push(fx({ lod: 0.75, cones: false }));
    L.push(res(0.85));
    if (q.ssr) L.push(fx({ ssr: false, clouds: false }));
    if (q.shadows) L.push(fx({ shadows: false }));
    L.push(res(0.72));
    if (q.bloom) L.push(fx({ bloom: false }));
    L.push(res(0.6));
  }
  adapt.ladder = L; adapt.fails = L.map(() => 0); adapt.step = 0;
}
function applyStep(n) {
  const q = G.quality, st = { pr: 1, ao: true, ssr: true, clouds: true, shafts: true, shadows: true, bloom: true, probe: true, cones: true, cascade: true, lod: 1 };
  for (let i = 0; i <= n; i++) Object.assign(st, adapt.ladder[i]);
  adapt.step = n;
  const pr = Math.max(Math.min(basePR, 0.7), basePR * st.pr);
  post.aoOn = !!q.ao && st.ao && !!post.rt.ao; post.ssrOn = !!q.ssr && st.ssr && !!post.rt.ssr; post.cloudsOn = !!q.clouds && st.clouds; post.shaftsOn = !!q.shafts && st.shafts; post.bloomOn = !!q.bloom && st.bloom;
  q.shadowsOff = !st.shadows; // read by the sky: the sun stops casting
  q.cascadeOff = !st.cascade;
  G.lodScale = st.lod;
  if (lod.probe) lod.probe.on = st.probe; if (lod.fx) lod.fx.on = st.cones;
  if (Math.abs(pr - q.pixelRatio) > 0.01) { q.pixelRatio = pr; resize(); }
}
function resetAdapt() { adapt.slow = adapt.fast = 0; adapt.grace = 4; applyStep(0); }
export function adaptQuality(dt, fps, synthetic = false) {
  if (!adapt.ladder.length || (!synthetic && (G.noAdapt || G.noRender || G.paused || document.hidden))) { adapt.slow = adapt.fast = 0; return; }
  // the first seconds after load compile shaders and stream the city LOD: judge only frames after that settles
  if (!lod.city || !lod.city.done || G.mode === 'boot') { adapt.slow = adapt.fast = 0; adapt.grace = Math.max(adapt.grace, 3); return; }
  if (adapt.grace > 0) { adapt.grace -= dt; return; }
  const M = MODES[perfMode()];
  if (fps < M.lo) { adapt.slow += dt * (fps < M.lo * 0.6 ? 1.5 : 1); adapt.fast = 0; } else if (fps > M.hi) { adapt.fast += dt; adapt.slow = Math.max(0, adapt.slow - dt); } else { adapt.slow = Math.max(0, adapt.slow - dt * 0.5); adapt.fast = 0; }
  if (adapt.slow > 4 && adapt.step < adapt.ladder.length - 1) {
    adapt.fails[adapt.step]++; adapt.slow = 0; adapt.fast = 0; adapt.grace = 2.5;
    applyStep(adapt.step + 1);
  } else if (adapt.step > 0 && adapt.fails[adapt.step - 1] < 2 && adapt.fast > (adapt.fails[adapt.step - 1] ? 40 : 14)) {
    adapt.fast = 0; adapt.slow = 0; adapt.grace = 2.5;
    applyStep(adapt.step - 1);
  }
}
