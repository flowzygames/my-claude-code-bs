// Shader sources for the post chain in renderer.js: ambient occlusion and wet-surface reflections from the depth buffer,
// the HDR compose pass (AO, reflections, cloud shadows, heat haze), temporal anti-aliasing, depth of field, motion blur and
// eye adaptation. Everything here works from depth alone: there is no normal or velocity buffer, so normals are rebuilt
// from depth and motion comes from the camera (last frame's view-projection).

// Thin, fast transparent effects (rain, sparks, tracers, lightning) use this blending: normal or additive colour, and
// alpha scaled down where they draw, which the temporal resolve reads as "do not average this pixel away".
export function reactive(m, additive) {
  m.blending = 5; /* CustomBlending */ m.blendEquation = 100; m.blendSrc = 204; m.blendDst = additive ? 201 : 205; m.blendEquationAlpha = 100; m.blendSrcAlpha = 200; m.blendDstAlpha = 205;
  return m;
}

export const VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

// shared depth helpers: tDepth (0..1 window depth), uNear/uFar, uInvProj (unjittered), uInvView (camera.matrixWorld)
const DEPTH = `
uniform sampler2D tDepth; uniform mat4 uInvProj, uInvView, uProj, uView; uniform float uNear, uFar;
float viewZ(float d) { return (uNear * uFar) / ((uFar - uNear) * d - uFar); }
vec3 viewPos(vec2 uv, float d) { vec4 c = vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); vec4 v = uInvProj * c; return v.xyz / v.w; }
vec3 viewPosAt(vec2 uv) { return viewPos(uv, texture2D(tDepth, uv).x); }
vec2 toUv(vec3 p) { vec4 c = uProj * vec4(p, 1.0); return c.xy / c.w * 0.5 + 0.5; }
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
// view-space normal from depth: of the two neighbours on each axis take the one on the same surface
vec3 viewNormal(vec2 uv, vec3 P, vec2 px) {
  vec3 r = viewPosAt(uv + vec2(px.x, 0.0)), l = viewPosAt(uv - vec2(px.x, 0.0)), u = viewPosAt(uv + vec2(0.0, px.y)), d = viewPosAt(uv - vec2(0.0, px.y));
  vec3 dx = abs(r.z - P.z) < abs(P.z - l.z) ? r - P : P - l;
  vec3 dy = abs(u.z - P.z) < abs(P.z - d.z) ? u - P : P - d;
  vec3 n = normalize(cross(dx, dy));
  return dot(n, P) > 0.0 ? -n : n;
}`;

// ---- ambient occlusion: samples of the real depth buffer around each point in a disc on its tangent plane ------------
export const FS_AO = `${DEPTH}
uniform vec2 uPx; uniform float uRadius, uIntensity, uFrame; varying vec2 vUv;
void main(){
  float d = texture2D(tDepth, vUv).x;
  if (d >= 0.99999) { gl_FragColor = vec4(1.0, 1.0, 0.0, 1.0); return; }
  vec3 P = viewPos(vUv, d), N = viewNormal(vUv, P, uPx);
  float z = -P.z;
  vec3 T = normalize(cross(N, abs(N.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0))), B = cross(N, T);
  float rot = ign(gl_FragCoord.xy + uFrame * 5.588238) * 6.2831853;
  float rad = uRadius * (1.0 + z * 0.012), occ = 0.0;
  for (int i = 0; i < AO_SAMPLES; i++) {
    bool big = i >= AO_SAMPLES / 2;
    float t = (float(big ? i - AO_SAMPLES / 2 : i) + 0.5) / float(AO_SAMPLES / 2);
    float rr = big ? rad * 4.5 : rad;
    float a = float(i) * 2.39996323 + rot, r = sqrt(t) * rr;
    vec3 S = P + (T * cos(a) + B * sin(a)) * r + N * (0.05 + r * 0.25);
    vec2 suv = toUv(S);
    if (suv.x < 0.0 || suv.x > 1.0 || suv.y < 0.0 || suv.y > 1.0) continue;
    vec3 Q = viewPosAt(suv), v = Q - P; float dist = length(v);
    occ += max(dot(N, v) / (dist + 1.0e-3) - (big ? 0.2 : 0.12), 0.0) * smoothstep(rr * 2.2, rr * 0.4, dist) * (big ? 0.7 : 1.0);
  }
  float ao = 1.0 - clamp(occ / float(AO_SAMPLES) * uIntensity, 0.0, 1.0);
  ao = mix(ao, 1.0, smoothstep(140.0, 260.0, z));
  gl_FragColor = vec4(ao, z / uFar, 0.0, 1.0);
}`;
// depth-aware separable blur of the AO (r = AO, g = depth / far)
export const FS_AO_BLUR = `uniform sampler2D tSrc; uniform vec2 uDir; varying vec2 vUv;
void main(){
  vec2 c = texture2D(tSrc, vUv).rg; float s = c.r, w = 1.0;
  for (int i = 1; i <= 3; i++) {
    for (int k = -1; k <= 1; k += 2) {
      vec2 o = texture2D(tSrc, vUv + uDir * float(i * k)).rg;
      float ww = exp(-float(i * i) * 0.18) * max(0.0, 1.0 - abs(o.g - c.g) / max(c.g * 0.06, 1.0e-4));
      s += o.r * ww; w += ww;
    }
  }
  gl_FragColor = vec4(s / w, c.g, 0.0, 1.0);
}`;

// ---- reflections in wet streets, puddles and the bay: ray march against the depth buffer along the mirrored view ray --
export const FS_SSR = `${DEPTH}
uniform sampler2D tScene, tNoise; uniform samplerCube tEnv; uniform vec2 uPx; uniform float uWet, uRain, uTime, uWaterY, uFrame, uEnv; uniform vec3 uCam;
varying vec2 vUv;
void main(){
  float d = texture2D(tDepth, vUv).x;
  if (d >= 0.99999) { gl_FragColor = vec4(0.0); return; }
  vec3 P = viewPos(vUv, d);
  vec3 W = (uInvView * vec4(P, 1.0)).xyz;
  vec3 Nw = mat3(uInvView) * viewNormal(vUv, P, uPx);
  if (Nw.y < 0.86) { gl_FragColor = vec4(0.0); return; }
  bool water = abs(W.y - uWaterY) < 0.32;
  // same puddle mask as world/facade.js patchGround()
  vec4 n1 = texture2D(tNoise, W.xz * 0.013), n2 = texture2D(tNoise, W.xz * 0.071 + 0.31);
  float n = n1.r * 0.7 + n2.g * 0.3;
  float pud = smoothstep(0.64 - uWet * 0.1, 0.70 - uWet * 0.1, n) * smoothstep(0.2, 0.6, uWet);
  float damp = uWet * (0.6 + 0.4 * n2.r);
  float k = water ? 0.85 : pud * 0.95 + damp * 0.32;
  if (k < 0.01) { gl_FragColor = vec4(0.0); return; }
  // rain rings and waves wobble the mirror
  vec2 rp = (texture2D(tNoise, W.xz * 0.37 + vec2(uTime * 0.11, -uTime * 0.07)).rg - 0.5);
  vec2 wv = (texture2D(tNoise, W.xz * 0.021 + vec2(uTime * 0.013, uTime * 0.009)).ba - 0.5);
  vec3 Nr = normalize(vec3(0.0, 1.0, 0.0) + vec3(rp.x, 0.0, rp.y) * (water ? 0.05 : (0.012 + 0.05 * uRain) * (1.6 - pud)) + vec3(wv.x, 0.0, wv.y) * (water ? 0.16 : 0.0));
  vec3 Vw = normalize(W - uCam);
  vec3 Rw = reflect(Vw, Nr);
  if (Rw.y < 0.0) Rw.y = -Rw.y * 0.2;
  float fres = 0.03 + 0.97 * pow(1.0 - max(dot(-Vw, Nr), 0.0), 5.0);
  vec3 R = normalize(mat3(uView) * Rw);
  float z0 = -P.z, st = 0.25 + z0 * 0.018, jit = ign(gl_FragCoord.xy + uFrame * 7.31);
  vec3 pos = P + R * st * jit;
  vec2 hit = vec2(-1.0);
  for (int i = 0; i < SSR_STEPS; i++) {
    pos += R * st; st *= SSR_GROW;
    if (pos.z > -uNear) break;
    vec2 uv = toUv(pos);
    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) break;
    float sz = viewZ(texture2D(tDepth, uv).x);
    float dz = sz - pos.z;
    if (dz > 0.0 && dz < st * 3.0 + 0.4 && sz > -uFar * 0.98) {
      vec3 a = pos - R * st, b = pos;
      for (int j = 0; j < 5; j++) { vec3 m = (a + b) * 0.5; if (viewZ(texture2D(tDepth, toUv(m)).x) - m.z > 0.0) b = m; else a = m; }
      hit = toUv(b); break;
    }
  }
  vec3 env = uEnv > 0.5 ? textureCube(tEnv, Rw).rgb * 0.8 : vec3(0.0);
  float fade = 1.0 - smoothstep(0.6 * uFar, uFar, z0);
  if (hit.x < 0.0) { float ae = clamp(k * fres * fade * 0.85, 0.0, 1.0) * uEnv; gl_FragColor = vec4(min(env, vec3(40.0)) * ae, ae); return; }
  vec3 col = texture2D(tScene, hit).rgb;
  float edge = smoothstep(0.0, 0.07, hit.x) * smoothstep(1.0, 0.93, hit.x) * smoothstep(0.0, 0.1, hit.y) * smoothstep(1.0, 0.86, hit.y);
  col = mix(env, col, uEnv > 0.5 ? edge : 1.0);
  float a = clamp(k * fres * (uEnv > 0.5 ? 1.0 : edge) * fade, 0.0, 1.0);
  col = min(col, vec3(40.0));
  gl_FragColor = vec4(col * a, a);
}`;

// ---- compose: scene x AO + reflections + moving cloud shadows + heat shimmer over hot tarmac ---------------------------
export const FS_COMPOSE = `${DEPTH}
uniform sampler2D tScene, tAO, tSSR, tNoise;
uniform float uAO, uCloud, uCloudCov, uHaze, uTime, uContact, uInsc, uInscK;
uniform vec2 uCloudOff, uPx; uniform vec3 uSunDir, uCam, uSunCol; uniform vec4 uRunway;
varying vec2 vUv;
void main(){
  vec2 uv = vUv;
  float d = texture2D(tDepth, uv).x;
  vec3 W = vec3(0.0);
  bool sky = d >= 0.99999;
  if (!sky) W = (uInvView * vec4(viewPos(uv, d), 1.0)).xyz;
  #ifdef USE_HAZE
  if (!sky && uHaze > 0.001) {
    float dist = length(W - uCam);
    float inR = step(uRunway.x, W.x) * step(W.x, uRunway.z) * step(uRunway.y, W.z) * step(W.z, uRunway.w);
    float k = uHaze * (0.25 + 0.75 * inR) * smoothstep(30.0, 220.0, dist) * smoothstep(9.0, 0.5, W.y - uCam.y + 1.6);
    if (k > 0.001) {
      vec2 w = texture2D(tNoise, W.xz * 0.06 + vec2(0.0, uTime * 0.35)).rg + texture2D(tNoise, W.xz * 0.17 - vec2(uTime * 0.21, 0.0)).gr - 1.0;
      uv += w * 0.0022 * k;
    }
  }
  #endif
  vec3 c = texture2D(tScene, uv).rgb;
  #ifdef USE_AO
  c *= pow(texture2D(tAO, vUv).r, uAO);
  #endif
  #ifdef USE_SSR
  vec4 r = texture2D(tSSR, vUv); c = c * (1.0 - r.a * 0.5) + r.rgb;
  #endif
  float alpha = texture2D(tScene, vUv).a;
  #ifdef USE_CONTACT
  // short screen-space ray toward the sun: crisp contact shadows under cars, at feet and along wall bases that the
  // shadow map is too coarse (and biased) to draw
  if (!sky && uContact > 0.001) {
    vec3 P = viewPos(vUv, d);
    float z = -P.z;
    if (z < 45.0) {
      vec3 L = normalize(mat3(uView) * uSunDir);
      float len = 0.35 + z * 0.012, occ = 0.0, j = ign(gl_FragCoord.xy + uTime * 60.0);
      for (int i = 0; i < 10; i++) {
        vec3 q = P + L * len * (float(i) + j) / 10.0;
        vec2 qu = toUv(q);
        if (qu.x < 0.0 || qu.x > 1.0 || qu.y < 0.0 || qu.y > 1.0) break;
        float dz = viewZ(texture2D(tDepth, qu).x) - q.z;
        if (dz > 0.015 + z * 0.0012 && dz < 0.5) { occ = 1.0; break; }
      }
      c *= 1.0 - uContact * occ * smoothstep(45.0, 25.0, z);
    }
  }
  #endif
  #ifdef USE_INSC
  // aerial perspective toward the sun: warm forward scattering that deepens with distance instead of a flat grey veil
  if (!sky && uInsc > 0.001) {
    vec3 ray = W - uCam; float dist = length(ray); float mu = dot(ray / dist, uSunDir);
    float g = 0.72, ph = (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * mu, 1.5) * 0.08;
    c += uSunCol * ph * (1.0 - exp(-dist * uInscK)) * uInsc;
  }
  #endif
  #ifdef USE_CLOUDSH
  if (!sky && uCloud > 0.001) {
    vec2 q = W.xz + uSunDir.xz / max(uSunDir.y, 0.2) * (700.0 - W.y);
    float m = texture2D(tNoise, q * 0.00042 + uCloudOff).r * 0.68 + texture2D(tNoise, q * 0.0013 + uCloudOff * 1.7).g * 0.32;
    float thr = mix(0.78, 0.28, uCloudCov);
    c *= 1.0 - uCloud * smoothstep(thr, thr + 0.16, m);
  }
  #endif
  gl_FragColor = vec4(c, alpha);
}`;

// ---- temporal anti-aliasing: reproject last frame through the camera, clip it to this frame's neighbourhood ----------
export const FS_TAA = `${DEPTH}
uniform sampler2D tCur, tHist; uniform mat4 uPrevVP; uniform vec2 uPx; uniform float uFeedback, uReset;
varying vec2 vUv;
vec3 fin3(vec3 c) { return vec3(isnan(c.r) || isinf(c.r) ? 0.0 : c.r, isnan(c.g) || isinf(c.g) ? 0.0 : c.g, isnan(c.b) || isinf(c.b) ? 0.0 : c.b); }
vec3 tmap(vec3 c) { c = clamp(fin3(c), 0.0, 6.0e4); return c / (1.0 + max(c.r, max(c.g, c.b))); }
vec3 itmap(vec3 c) { return c / max(1.0 - max(c.r, max(c.g, c.b)), 1.0e-3); }
vec3 toY(vec3 c) { return vec3(0.25 * c.r + 0.5 * c.g + 0.25 * c.b, 0.5 * c.r - 0.5 * c.b, -0.25 * c.r + 0.5 * c.g - 0.25 * c.b); }
vec3 fromY(vec3 c) { return vec3(c.x + c.y - c.z, c.x + c.z, c.x - c.y - c.z); }
vec3 hist(vec2 uv) {
  // 5-tap Catmull-Rom: keeps the history sharp instead of blurring it a little more every frame
  vec2 sz = 1.0 / uPx, p = uv * sz, tc = floor(p - 0.5) + 0.5, f = p - tc;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f), w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f);
  vec2 w12 = w1 + w2, o12 = w2 / w12;
  vec2 t0 = (tc - 1.0) * uPx, t3 = (tc + 2.0) * uPx, t12 = (tc + o12) * uPx;
  vec3 r = texture2D(tHist, vec2(t12.x, t0.y)).rgb * (w12.x * w0.y) + texture2D(tHist, vec2(t0.x, t12.y)).rgb * (w0.x * w12.y) + texture2D(tHist, t12).rgb * (w12.x * w12.y) + texture2D(tHist, vec2(t3.x, t12.y)).rgb * (w3.x * w12.y) + texture2D(tHist, vec2(t12.x, t3.y)).rgb * (w12.x * w3.y);
  float ws = w12.x * w0.y + w0.x * w12.y + w12.x * w12.y + w3.x * w12.y + w12.x * w3.y;
  return max(fin3(r / ws), vec3(0.0));
}
void main(){
  vec4 c4 = texture2D(tCur, vUv); vec3 c = tmap(c4.rgb);
  if (uReset > 0.5) { gl_FragColor = vec4(itmap(c), 1.0); return; }
  vec3 m1 = vec3(0.0), m2 = vec3(0.0); float dmin = 1.0; vec2 duv = vUv;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 o = vec2(float(x), float(y)) * uPx;
    vec3 s = toY(x == 0 && y == 0 ? c : tmap(texture2D(tCur, vUv + o).rgb));
    m1 += s; m2 += s * s;
    float dd = texture2D(tDepth, vUv + o).x; if (dd < dmin) { dmin = dd; duv = vUv + o; }
  }
  m1 /= 9.0; vec3 sig = sqrt(max(m2 / 9.0 - m1 * m1, 0.0));
  // where was the closest surface around this pixel last frame
  vec3 wp = (uInvView * vec4(viewPos(duv, dmin), 1.0)).xyz;
  vec4 pc = uPrevVP * vec4(wp, 1.0); vec2 puv = pc.xy / pc.w * 0.5 + 0.5;
  vec2 prev = vUv + (puv - duv);
  float fb = uFeedback;
  if (prev.x < 0.0 || prev.x > 1.0 || prev.y < 0.0 || prev.y > 1.0) fb = 0.0;
  float vpx = length((prev - vUv) / uPx);
  fb *= mix(1.0, 0.82, smoothstep(2.0, 40.0, vpx));
  fb *= mix(0.1, 1.0, pow(clamp(c4.a, 0.0, 1.0), 4.0)); // rain, sparks and tracers mark themselves in alpha: keep them crisp
  vec3 h = toY(tmap(hist(prev)));
  // clip toward the centre of the neighbourhood's colour box
  vec3 lo = m1 - sig * 1.25, hi = m1 + sig * 1.25;
  vec3 cen = 0.5 * (hi + lo), ext = 0.5 * (hi - lo) + 1.0e-4, dv = h - cen, a = abs(dv / ext);
  float ma = max(a.x, max(a.y, a.z));
  if (ma > 1.0) h = cen + dv / ma;
  vec3 o = mix(toY(c), h, fb);
  gl_FragColor = vec4(fin3(itmap(max(fin3(fromY(o)), vec3(0.0)))), 1.0);
}`;

// ---- depth of field (cutscenes): background blur gathered on a golden-angle disc at half resolution -----------------
export const FS_DOF = `${DEPTH}
uniform sampler2D tColor; uniform vec2 uPx; uniform float uFocus, uAperture, uMaxR;
varying vec2 vUv;
float coc(float d) { float z = -viewZ(d); return clamp((z - uFocus) / max(z, 0.01) * uAperture, -1.0, 1.0); }
void main(){
  float c0 = coc(texture2D(tDepth, vUv).x);
  float R = max(c0, 0.0) * uMaxR;
  vec3 acc = texture2D(tColor, vUv).rgb; float ws = 1.0;
  if (R > 0.5) {
    float rot = ign(gl_FragCoord.xy) * 6.2831853;
    for (int i = 0; i < DOF_SAMPLES; i++) {
      float t = (float(i) + 0.5) / float(DOF_SAMPLES), a = float(i) * 2.39996323 + rot;
      vec2 o = vec2(cos(a), sin(a)) * sqrt(t) * R * uPx;
      vec2 uv = vUv + o;
      float cs = coc(texture2D(tDepth, uv).x);
      // in-focus things in front do not smear into the blurred background behind them
      float w = smoothstep(-0.05, 0.25, cs) * (cs >= c0 * 0.5 ? 1.0 : smoothstep(0.0, c0 * 0.5, cs));
      vec3 s = texture2D(tColor, uv).rgb;
      float l = dot(s, vec3(0.2126, 0.7152, 0.0722));
      w *= 1.0 + 2.5 * smoothstep(1.2, 6.0, l);   // bright points open into discs
      acc += s * w; ws += w;
    }
  }
  gl_FragColor = vec4(acc / ws, c0);
}`;

// ---- motion blur from camera motion (depth + last frame's view-projection), or a radial speed blur without depth -----
export const FS_MB = `${DEPTH}
uniform sampler2D tColor; uniform mat4 uPrevVP; uniform vec2 uPx, uCenter; uniform float uAmount, uNearMask, uRadial, uAspect;
varying vec2 vUv;
void main(){
  vec2 v;
  #ifdef MB_DEPTH
  float d = texture2D(tDepth, vUv).x;
  vec3 P = viewPos(vUv, d);
  vec3 wp = (uInvView * vec4(P, 1.0)).xyz;
  vec4 pc = uPrevVP * vec4(wp, 1.0); vec2 puv = pc.xy / pc.w * 0.5 + 0.5;
  v = (vUv - puv) * uAmount * smoothstep(uNearMask, uNearMask + 6.0, -P.z);
  #else
  vec2 q = vUv - uCenter; v = q * uRadial * smoothstep(0.1, 0.55, length(q * vec2(uAspect, 1.0)));
  #endif
  float L = length(v); if (L > 0.06) v *= 0.06 / L;
  if (L * 1.0 / max(uPx.x, uPx.y) < 0.8) { gl_FragColor = vec4(texture2D(tColor, vUv).rgb, 1.0); return; }
  float j = ign(gl_FragCoord.xy) - 0.5;
  vec3 acc = vec3(0.0);
  for (int i = 0; i < 8; i++) { float t = (float(i) + 0.5 + j) / 8.0 - 0.5; acc += texture2D(tColor, vUv + v * t).rgb; }
  gl_FragColor = vec4(acc / 8.0, 1.0);
}`;

// ---- eye adaptation: log-average luminance of a sparse grid, then a 1 px exponential follow ---------------------------
export const FS_LUM = `uniform sampler2D tSrc; varying vec2 vUv;
void main(){
  float s = 0.0, w = 0.0;
  for (int y = 0; y < 8; y++) for (int x = 0; x < 12; x++) {
    vec2 uv = (vec2(float(x), float(y)) + 0.5) / vec2(12.0, 8.0);
    float cw = 1.0 - 0.6 * length(uv - 0.5);
    vec3 c = texture2D(tSrc, uv).rgb; float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    if (isnan(l) || isinf(l)) continue;
    s += log(clamp(l, 0.0, 6.0e4) + 0.004) * cw; w += cw;
  }
  gl_FragColor = vec4(w > 0.0 ? s / w : log(0.18), 0.0, 0.0, 1.0);
}`;
export const FS_ADAPT = `uniform sampler2D tCur, tPrev; uniform float uK, uReset; varying vec2 vUv;
void main(){ float c = texture2D(tCur, vec2(0.5)).r, p = texture2D(tPrev, vec2(0.5)).r; if (isnan(p) || isinf(p)) p = c; float o = uReset > 0.5 ? c : mix(p, c, uK); if (isnan(o) || isinf(o)) o = log(0.18); gl_FragColor = vec4(o, 0.0, 0.0, 1.0); }`;

// ---- output upscale: an edge-adaptive 12-tap upscale (after AMD's FSR 1 "EASU") from the render resolution to the screen,
// working on the finished, display-encoded picture. It estimates the local edge direction and length from luma, stretches a
// Lanczos-like kernel along the edge and clamps to the nearest 2x2 texels so it never rings. Cost: 12 taps per screen pixel.
export const FS_EASU = `uniform sampler2D tSrc; uniform vec2 uInSize, uInPx; varying vec2 vUv;
vec3 tap(vec2 p) { return texture2D(tSrc, (p + 0.5) * uInPx).rgb; }
float lu(vec3 c) { return c.g + 0.5 * (c.r + c.b); }
void setF(inout vec2 dir, inout float len, float w, float lA, float lB, float lC, float lD, float lE) {
  float dc = lD - lC, cb = lC - lB, lenX = max(abs(dc), abs(cb)); lenX = lenX > 0.0 ? 1.0 / lenX : 0.0;
  float dirX = lD - lB; dir.x += dirX * w; lenX = clamp(abs(dirX) * lenX, 0.0, 1.0); len += lenX * lenX * w;
  float ec = lE - lC, ca = lC - lA, lenY = max(abs(ec), abs(ca)); lenY = lenY > 0.0 ? 1.0 / lenY : 0.0;
  float dirY = lE - lA; dir.y += dirY * w; lenY = clamp(abs(dirY) * lenY, 0.0, 1.0); len += lenY * lenY * w;
}
void tapW(inout vec3 aC, inout float aW, vec2 off, vec2 dir, vec2 len2, float lob, float clp, vec3 c) {
  vec2 v = vec2(off.x * dir.x + off.y * dir.y, -off.x * dir.y + off.y * dir.x) * len2;
  float d2 = min(dot(v, v), clp);
  float wB = 0.4 * d2 - 1.0, wA = lob * d2 - 1.0; wB *= wB; wA *= wA; wB = 1.5625 * wB - 0.5625;
  float w = wB * wA; aC += c * w; aW += w;
}
void main(){
  vec2 pp = vUv * uInSize - 0.5, fp = floor(pp); pp -= fp;
  vec3 b = tap(fp + vec2(0.0, -1.0)), c = tap(fp + vec2(1.0, -1.0));
  vec3 e = tap(fp + vec2(-1.0, 0.0)), f = tap(fp), g = tap(fp + vec2(1.0, 0.0)), h = tap(fp + vec2(2.0, 0.0));
  vec3 i = tap(fp + vec2(-1.0, 1.0)), j = tap(fp + vec2(0.0, 1.0)), k = tap(fp + vec2(1.0, 1.0)), l = tap(fp + vec2(2.0, 1.0));
  vec3 n = tap(fp + vec2(0.0, 2.0)), o = tap(fp + vec2(1.0, 2.0));
  float bL = lu(b), cL = lu(c), eL = lu(e), fL = lu(f), gL = lu(g), hL = lu(h), iL = lu(i), jL = lu(j), kL = lu(k), lL = lu(l), nL = lu(n), oL = lu(o);
  vec2 dir = vec2(0.0); float len = 0.0;
  setF(dir, len, (1.0 - pp.x) * (1.0 - pp.y), bL, eL, fL, gL, jL);
  setF(dir, len, pp.x * (1.0 - pp.y), cL, fL, gL, hL, kL);
  setF(dir, len, (1.0 - pp.x) * pp.y, fL, iL, jL, kL, nL);
  setF(dir, len, pp.x * pp.y, gL, jL, kL, lL, oL);
  float dr = dot(dir, dir); bool zro = dr < 1.0 / 32768.0; dir = zro ? vec2(1.0, 0.0) : dir * inversesqrt(dr);
  len = len * 0.5; len *= len;
  float stretch = dot(dir, dir) / max(abs(dir.x), abs(dir.y));
  vec2 len2 = vec2(1.0 + (stretch - 1.0) * len, 1.0 - 0.5 * len);
  float lob = 0.5 + (0.21 - 0.5) * len, clp = 1.0 / lob;
  vec3 aC = vec3(0.0); float aW = 0.0;
  tapW(aC, aW, vec2(0.0, -1.0) - pp, dir, len2, lob, clp, b); tapW(aC, aW, vec2(1.0, -1.0) - pp, dir, len2, lob, clp, c);
  tapW(aC, aW, vec2(-1.0, 1.0) - pp, dir, len2, lob, clp, i); tapW(aC, aW, vec2(0.0, 1.0) - pp, dir, len2, lob, clp, j);
  tapW(aC, aW, vec2(0.0, 0.0) - pp, dir, len2, lob, clp, f); tapW(aC, aW, vec2(-1.0, 0.0) - pp, dir, len2, lob, clp, e);
  tapW(aC, aW, vec2(1.0, 1.0) - pp, dir, len2, lob, clp, k); tapW(aC, aW, vec2(2.0, 1.0) - pp, dir, len2, lob, clp, l);
  tapW(aC, aW, vec2(2.0, 0.0) - pp, dir, len2, lob, clp, h); tapW(aC, aW, vec2(1.0, 0.0) - pp, dir, len2, lob, clp, g);
  tapW(aC, aW, vec2(1.0, 2.0) - pp, dir, len2, lob, clp, o); tapW(aC, aW, vec2(0.0, 2.0) - pp, dir, len2, lob, clp, n);
  vec3 mn = min(min(f, g), min(j, k)), mx = max(max(f, g), max(j, k));
  vec3 r = aW > 1.0e-5 ? aC / aW : f;
  gl_FragColor = vec4(clamp(r, mn, mx), 1.0);
}`;
// ---- contrast-adaptive sharpening at screen resolution (after FSR 1 "RCAS"): a 5-tap negative lobe sized per pixel so
// the result never leaves its neighbours' range; then film grain at screen resolution (grain drawn before an upscale
// would be blown up into blotches).
export const FS_RCAS = `uniform sampler2D tSrc; uniform vec2 uPx; uniform float uSharp, uGrain, uTime; varying vec2 vUv;
float h12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
void main(){
  vec3 b = texture2D(tSrc, vUv - vec2(0.0, uPx.y)).rgb, d = texture2D(tSrc, vUv - vec2(uPx.x, 0.0)).rgb, e = texture2D(tSrc, vUv).rgb;
  vec3 f = texture2D(tSrc, vUv + vec2(uPx.x, 0.0)).rgb, h = texture2D(tSrc, vUv + vec2(0.0, uPx.y)).rgb;
  vec3 mn4 = min(min(b, d), min(f, h)), mx4 = max(max(b, d), max(f, h));
  vec3 hitMin = min(mn4, e) / (4.0 * mx4 + 1.0e-4), hitMax = (1.0 - max(mx4, e)) / (4.0 * mn4 - 4.0 - 1.0e-4);
  vec3 lobeRGB = max(-hitMin, hitMax);
  float lobe = max(-0.1875, min(max(lobeRGB.r, max(lobeRGB.g, lobeRGB.b)), 0.0)) * uSharp;
  vec3 c = (lobe * (b + d + f + h) + e) / (4.0 * lobe + 1.0);
  c += (h12(gl_FragCoord.xy + fract(uTime * 7.31) * vec2(131.0, 71.0)) - 0.5) * uGrain;
  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}`;
