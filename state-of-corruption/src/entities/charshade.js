// Character shading: GPU skinning from a bone texture (36 bones x 3 texels per row, then 20 parameter texels),
// procedural clothing layers on the body surface, a painted face, eyes, hair and garment shells.
// Patches the built-in materials so lighting, shadows, fog and the project's tone mapping keep working.
import * as THREE from 'three';
import { DITHER_U } from './heroshader.js';

export const BONE_TEXELS = 108, ROW = 128, PARAMS = 20;

// ---------------------------------------------------------------------------------------------------------------
// shared GLSL
const COMMON = /* glsl */`
uniform highp sampler2D tBones;
uniform float uTime;
vec4 cPar(int row, int i) { return texelFetch(tBones, ivec2(${BONE_TEXELS} + i, row), 0); }
float cHash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float cNoise(vec2 p) { vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f); return mix(mix(cHash(i), cHash(i + vec2(1, 0)), u.x), mix(cHash(i + vec2(0, 1)), cHash(i + vec2(1, 1)), u.x), u.y); }
float cFbm(vec2 p) { return 0.55 * cNoise(p) + 0.3 * cNoise(p * 2.03 + 7.1) + 0.15 * cNoise(p * 4.1 + 3.3); }
`;
// clothing coverage, shared by the vertex stage (thickness) and the fragment stage (colour and fabric)
// layer: 0 skin, 1 shirt, 2 jacket, 3 trousers, 4 vest, 5 glove, 6 tights / sock
const LAYERS = /* glsl */`
struct CLay { int layer; float thick; float edge; };
CLay cLayer(vec4 body, vec4 part, int row) {
  CLay o; o.layer = 0; o.thick = 0.0; o.edge = 1.0;
  float y = body.x, ang = body.y, t = body.z, cls = body.w, hand = part.z, head = part.y;
  // subdivision blends the class across the seam between the torso (0) and the legs (2): the band in between came out
  // as 1 (an arm) and wore the shirt's sleeve round the tops of the thighs. Arms never reach below the wrists' height.
  if (cls > 0.5 && cls < 1.5 && y < 0.95) cls = cls > 1.0 ? 2.0 : 0.0;
  vec4 P3 = cPar(row, 3), P4 = cPar(row, 4), P5 = cPar(row, 5), P7 = cPar(row, 7), P10 = cPar(row, 10), P11 = cPar(row, 11), P12 = cPar(row, 12);
  float shirtK = P3.w, jackK = P4.w, pantK = P5.w, vestK = P7.w;
  float sleeve = P10.x, hemY = P10.y, pantLen = P10.z, neck = P10.w, gap = P11.x, jHem = P11.y;
  if (head > 0.5) return o;
  if (hand > 0.5) { if (P12.w > 0.5) { o.layer = 5; o.thick = 0.0025; } return o; }
  float aa = abs(ang);
  if (cls > 1.5) { // legs: trousers down to their length; skirts leave tights or skin
    if (pantK < 4.5 && y > pantLen) { o.layer = 3; o.thick = pantK > 2.5 ? 0.011 : pantK > 0.5 && pantK < 1.5 ? 0.0055 : 0.0045; o.edge = y - pantLen; }
    else if (P11.w > 0.5) { o.layer = 6; o.thick = 0.0008; }
    else if (y < 0.16 && P11.z > 0.5) { o.layer = 6; o.thick = 0.001; }
    return o;
  }
  bool arm = cls > 0.5;
  // jacket (sleeves to the wrist; body from the hem to the collar, open down the front by "gap")
  if (jackK > 0.5) {
    if (arm) { if (t < 0.545) { o.layer = 2; o.thick = 0.0105; o.edge = 0.545 - t; return o; } }
    else {
      float nb = 1.5 + 0.042 * smoothstep(0.0, 2.4, aa); // the base of the neck
      float g = gap * smoothstep(1.13, 1.42, y) + gap * 0.25;
      if (jackK > 5.5) g = 0.0; // hoodie: closed
      if (y > jHem && y < nb + (jackK > 5.5 ? 0.02 : 0.012) && aa > g) { o.layer = 2; o.thick = jackK > 3.5 && jackK < 4.5 ? 0.016 : jackK > 5.5 ? 0.013 : 0.012; o.thick += (jackK > 1.5 && jackK < 2.5) ? 0.006 * smoothstep(1.36, 1.47, y) * smoothstep(0.9, 1.4, aa) * smoothstep(2.6, 1.9, aa) : 0.0; o.edge = min(min((aa - g) * 0.15, y - jHem), nb + (jackK > 5.5 ? 0.02 : 0.012) - y); return o; }
    }
  }
  // vest / armour
  if (vestK > 0.5 && !arm && y > 1.0 && y < 1.47 - 0.05 * smoothstep(0.4, 0.0, aa) && !(vestK > 3.5 && aa > 1.9)) { o.layer = 4; o.thick = vestK > 1.5 && vestK < 2.5 ? 0.032 : vestK > 3.5 ? 0.004 : 0.006; o.edge = y - 1.0; return o; }
  // shirt
  if (shirtK > 0.5) {
    if (arm) { if (t < sleeve && abs(shirtK - 3.0) > 0.5) { o.layer = 1; o.thick = shirtK > 3.5 && shirtK < 4.5 ? 0.008 : 0.0035; o.edge = sleeve - t; return o; } }
    else {
      float nl = 1.5 + 0.042 * smoothstep(0.0, 2.4, aa) + (shirtK > 1.5 && shirtK < 2.5 ? 0.022 : shirtK > 3.5 && shirtK < 4.5 ? 0.012 : 0.004) - neck * max(0.0, 1.0 - aa / 0.34);
      bool tank = shirtK > 2.5 && shirtK < 3.5;
      if (y > hemY && y < nl) { o.layer = 1; o.thick = shirtK > 3.5 && shirtK < 4.5 ? 0.008 : 0.0035; o.edge = min(nl - y, y - hemY); return o; }
    }
  }
  // trousers up to the waist
  if (!arm && y < 1.005 && pantK < 4.5) { o.layer = 3; o.thick = pantK > 2.5 ? 0.009 : 0.005; o.edge = 1.005 - y; return o; }
  if (!arm && y < 1.0 && P11.w > 0.5) { o.layer = 6; o.thick = 0.0008; }
  return o;
}
`;
// skinning: bone rows hold 3x4 matrices (rows of the affine transform)
const SKIN_FN = /* glsl */`
void cSkinXf(int row, vec4 si, vec4 sw, vec3 p, vec3 n, out vec3 P, out vec3 N) {
  P = vec3(0.0); N = vec3(0.0);
  vec4 p4 = vec4(p, 1.0);
  for (int k = 0; k < 4; k++) {
    float w = sw[k]; if (w <= 0.0) continue;
    int b = int(si[k] + 0.5) * 3;
    vec4 r0 = texelFetch(tBones, ivec2(b, row), 0), r1 = texelFetch(tBones, ivec2(b + 1, row), 0), r2 = texelFetch(tBones, ivec2(b + 2, row), 0);
    P += w * vec3(dot(r0, p4), dot(r1, p4), dot(r2, p4));
    N += w * vec3(dot(r0.xyz, n), dot(r1.xyz, n), dot(r2.xyz, n));
  }
}
vec3 cSkinDir(int row, vec4 si, vec4 sw, vec3 d) {
  vec3 o = vec3(0.0);
  for (int k = 0; k < 4; k++) { float w = sw[k]; if (w <= 0.0) continue; int b = int(si[k] + 0.5) * 3; o += w * vec3(dot(texelFetch(tBones, ivec2(b, row), 0).xyz, d), dot(texelFetch(tBones, ivec2(b + 1, row), 0).xyz, d), dot(texelFetch(tBones, ivec2(b + 2, row), 0).xyz, d)); }
  return o;
}
`;

// body vertex stage: morphs, clothing thickness, skinning
const BODY_VS_DECL = /* glsl */`
attribute float aRow;
attribute vec4 aSkinI, aSkinW, aBody, aPart;
attribute vec3 aFem, aFemN, aFat, aBelly, aJaw, aNose;
varying vec4 cBody; varying vec4 cPart; varying vec2 cUv; varying vec3 cBindN; varying vec3 cWPos;
flat varying int cRow;
${COMMON}${LAYERS}${SKIN_FN}
void cBodySkin(out vec3 P, out vec3 N) {
  int row = int(aRow + 0.5); cRow = row;
  vec4 P0 = cPar(row, 0), P1 = cPar(row, 1), P2 = cPar(row, 2), P6 = cPar(row, 6);
  float fem = P0.w, fat = P1.w, belly = P2.x;
  vec3 p = position + aFem * fem + aFat * fat + aBelly * belly + aJaw * P2.y + aNose * P2.z;
  vec3 n = normalize(normal + aFemN * fem);
  float part = aPart.x;
  if (part > 6.5) p += aJaw * (P6.w > 1.5 ? 0.0 : 1.0); // the boot shaft folds into the collar of a low shoe
  else if (part < 0.5) { CLay L = cLayer(aBody, aPart, row); p += n * L.thick * (0.3 + 0.7 * smoothstep(0.0, 0.016, L.edge)); }
  else if (part > 5.5) p += n * 0.0015;
  if (aPart.y > 0.5 && aBody.x > 1.556 && cPar(row, 14).w > 0.5) { p = vec3(0.0, 1.57, -0.006); n = vec3(0.0, 1.0, 0.0); } // head replaced: fold it into the neck
  #ifdef CHR_DEPTH
  p -= n * 0.024; // the shadow caster sits inside the skin: buildings shade people, a coarse shadow map never blotches a face
  #endif
  cBody = aBody; cPart = aPart; cUv = uv; cBindN = n;
  cSkinXf(row, aSkinI, aSkinW, p, n, P, N);
  cWPos = P;
}
`;

// ---------------------------------------------------------------------------------------------------------------
// fragment: surface
const BODY_FS_DECL = /* glsl */`
varying vec4 cBody; varying vec4 cPart; varying vec2 cUv; varying vec3 cBindN; varying vec3 cWPos;
flat varying int cRow;
${COMMON}${LAYERS}
float cLine(float x, float w) { float f = fwidth(x) + 1e-5; return 1.0 - smoothstep(w, w + f * 1.5, abs(x)); }
float cBand(float x, float a, float b) { float f = fwidth(x) + 1e-5; return smoothstep(a - f, a + f, x) * (1.0 - smoothstep(b - f, b + f, x)); }
// fades a periodic pattern out before it aliases
float cAA(float freqTimesWidth) { return 1.0 - smoothstep(0.25, 0.6, freqTimesWidth); }
vec3 cSurfN; float cRough; float cWrap; float cSheen; float cSpec; vec3 cSSS; float cRim;
vec2 cBump; // height derivatives
float cHt;
void cAddH(float h) { cHt += h; }
// fabric height fields (u, v in metres)
float fJersey(vec2 uv) { vec2 q = uv * vec2(900.0, 700.0); float k = cAA(length(fwidth(q))); return k * 0.5 * (sin(q.x * 6.283) * sin(q.y * 6.283 + sin(q.x * 3.14))); }
float fWeave(vec2 uv) { vec2 q = uv * 650.0; float k = cAA(length(fwidth(q))); return k * 0.5 * (sin(q.x * 6.283) * 0.5 + sin(q.y * 6.283) * 0.5); }
float fTwill(vec2 uv) { vec2 q = uv * 380.0; float k = cAA(length(fwidth(q)) * 1.4); return k * sin((q.x + q.y) * 6.283) * 0.6 + k * 0.25 * cNoise(uv * vec2(60.0, 900.0)); }
float fWool(vec2 uv) { vec2 q = uv * 520.0; float k = cAA(length(fwidth(q)) * 1.2); return k * 0.25 * sin((q.x - q.y) * 6.283) * sin((q.x + q.y) * 3.1); }
float fRib(vec2 uv) { float q = uv.x * 260.0; float k = cAA(fwidth(q)); return k * 0.7 * sin(q * 6.283); }
float fLeather(vec2 uv) { vec2 q = uv * 220.0; float k = cAA(length(fwidth(q))); return k * (cNoise(q) * 0.7 + cNoise(q * 2.7) * 0.3 - 0.5) * 1.2; }
float fRip(vec2 uv) { vec2 q = uv * 140.0; float k = cAA(length(fwidth(q))); vec2 g = abs(fract(q) - 0.5); return k * 0.4 * smoothstep(0.42, 0.5, max(g.x, g.y)); }
`;

// the body surface: returns albedo, sets roughness / normal perturbation globals
const BODY_SURFACE = /* glsl */`
vec3 cBodySurface() {
  int row = cRow;
  vec4 P0 = cPar(row, 0), P1 = cPar(row, 1), P2 = cPar(row, 2), P3 = cPar(row, 3), P4 = cPar(row, 4), P5 = cPar(row, 5), P6 = cPar(row, 6), P7 = cPar(row, 7);
  vec4 P10 = cPar(row, 10), P11 = cPar(row, 11), P12 = cPar(row, 12), P15 = cPar(row, 15), P16 = cPar(row, 16), P17 = cPar(row, 17), P18 = cPar(row, 18);
  vec3 skin = P0.rgb, hair = P1.rgb;
  float part = cPart.x, head = cPart.y, side = cPart.w;
  float y = cBody.x, ang = cBody.y, t = cBody.z, cls = cBody.w;
  if (cls > 0.5 && cls < 1.5 && y < 0.95) cls = cls > 1.0 ? 2.0 : 0.0; // the torso-leg seam is not an arm (see cLayer)
  float la = cls > 1.5 ? cUv.x / 0.075 : cUv.x / 0.045; // angle round the limb
  vec3 col = skin; cRough = 0.55; cWrap = 0.0; cSheen = 0.0; cSpec = 0.35; cSSS = vec3(0.0); cRim = 0.35; cHt = 0.0;
  float seed = P18.x;
  // ---------------- eyes
  if (part > 1.5 && part < 2.5) {
    float r = cUv.x; // 0 at the pupil, 1 at the back
    vec3 iris = cPar(row, 8).rgb;
    iris = mix(vec3(dot(iris, vec3(0.3, 0.55, 0.15))), iris, 0.75) * 0.8;
    float az = cUv.y * 6.2832;
    float ir = 0.163, pr = 0.052 + 0.01 * sin(uTime * 0.7 + seed * 9.0);
    float fib = cNoise(vec2(az * 9.0, r * 60.0)) * 0.6 + cNoise(vec2(az * 23.0, r * 20.0)) * 0.4;
    vec3 ic = iris * (0.5 + 0.75 * fib) * mix(1.15, 0.7, smoothstep(pr, ir, r));
    ic = mix(ic, iris * 1.4 + vec3(0.06, 0.04, 0.0), 0.35 * smoothstep(pr * 1.8, pr, r)); // a warmer collarette round the pupil
    vec3 scl = vec3(0.66, 0.62, 0.58) * (0.9 + 0.1 * cNoise(vec2(az * 3.0, r * 9.0)));
    scl = mix(scl, vec3(0.75, 0.45, 0.42), 0.3 * smoothstep(0.22, 0.45, r) * smoothstep(0.55, 0.8, cNoise(vec2(az * 14.0, r * 40.0))));
    float lim = smoothstep(ir - 0.012, ir + 0.006, r);
    col = mix(ic, scl, lim);
    col *= 1.0 - 0.55 * exp(-pow((r - ir) / 0.012, 2.0)); // limbal ring
    col *= 1.0 - smoothstep(pr * 1.05, pr * 0.85, r) * 0.97; // pupil
    col *= mix(0.55, 1.0, smoothstep(0.4, 0.12, r)); // corners in the lids' shade
    cRough = 0.06; cSpec = 1.0; cRim = 0.0; cWrap = 0.4;
    return col;
  }
  // ---------------- teeth
  if (part > 3.5 && part < 4.5) { float g = smoothstep(0.2, 0.0, cUv.y); col = mix(vec3(0.82, 0.78, 0.7), vec3(0.7, 0.35, 0.35), g * 0.8); col *= 0.75 + 0.25 * smoothstep(0.0, 0.25, 0.5 - abs(cUv.x - 0.5)); col *= 0.92 + 0.08 * sin(cUv.x * 60.0); cRough = 0.25; cSpec = 0.6; cRim = 0.0; return col * 0.85; }
  // ---------------- shoes
  if (part > 5.5) {
    float kind = P6.w, sole = cBody.y, hgt = cBody.z;
    vec3 up = P6.rgb;
    bool sneaker = kind < 0.5, boot = kind > 1.5;
    vec3 soleC = sneaker ? vec3(0.86, 0.85, 0.82) : boot ? vec3(0.08, 0.075, 0.07) : vec3(0.1, 0.07, 0.05);
    float sb = smoothstep(0.016, 0.012, hgt) * (part < 6.5 ? 1.0 : 0.0);
    col = mix(up, soleC, sb);
    cRough = sneaker ? 0.6 : boot ? 0.5 : 0.28; cSpec = sneaker ? 0.3 : 0.7;
    if (!sneaker) cAddH(fLeather(cUv * vec2(0.4, 0.3)) * 0.4);
    else cAddH(fWeave(cUv * vec2(0.4, 0.3)) * 0.5);
    // a stitch line above the sole, laces on top of the front
    cAddH(-cLine(hgt - 0.02, 0.0008) * 0.8); col *= 1.0 - cLine(hgt - 0.02, 0.0007) * 0.25;
    float top = smoothstep(0.55, 0.75, cos((cUv.x - 0.25) * 6.2832));
    float lace = top * cBand(cUv.y, 0.35, 0.68) * (0.6 + 0.4 * sin(cUv.y * 140.0)) * 0.6;
    if (part < 6.5) col = mix(col, sneaker ? up * 0.6 + 0.35 : up * 0.5, lace * 0.6);
    col *= 0.9 + 0.1 * cNoise(cUv * 40.0);
    cRim = 0.2;
    return col;
  }
  // ---------------- head and ears: skin with painted features
  bool earP = part > 4.5 && part < 5.5;
  if (head > 0.5 || earP) {
    vec2 h = cUv; float hz = cBody.y; float ax = abs(h.x), sx = sign(h.x);
    vec4 P8 = cPar(row, 8), P9 = cPar(row, 9);
    float age = P2.w, fem = P0.w;
    float mouthIn = cBody.z;
    col = skin;
    float hao = clamp(-cBody.w, 0.0, 1.0);
    // mottling and pores
    float mot = cFbm(h * 90.0 + seed * 17.0);
    col *= 0.94 + 0.12 * mot;
    float pore = cNoise(h * 2200.0) * cAA(length(fwidth(h * 2200.0)));
    cAddH(-pore * 0.035);
    // warmth: cheeks, nose, ears, lips
    float warm = 0.0;
    if (!earP) {
      warm += 0.55 * exp(-pow((ax - 0.042) / 0.018, 2.0) - pow((h.y - 0.05) / 0.02, 2.0)) * step(0.04, hz);
      warm += 0.6 * exp(-pow(ax / 0.012, 2.0) - pow((h.y - 0.045) / 0.012, 2.0)) * step(0.08, hz);
    } else warm = 0.45;
    col = mix(col, col * vec3(1.05, 0.78, 0.72), warm * 0.45);
    if (earP) { float inner = smoothstep(0.75, 0.2, cUv.x); col *= 1.0 - inner * 0.25; cRough = 0.5; cSSS = vec3(0.35, 0.12, 0.06); cWrap = 0.45; return col; }
    // lips
    float bow = 0.0152 - 0.0012 * exp(-pow(ax / 0.003, 2.0)) + 0.0006 * exp(-pow((ax - 0.006) / 0.004, 2.0)) - 0.0045 * smoothstep(0.008, 0.023, ax);
    float lipU = smoothstep(0.0235, 0.0185, ax) * smoothstep(0.0068, 0.0082, h.y) * smoothstep(bow + 0.0008, bow - 0.0006, h.y);
    float lipL = smoothstep(0.0215, 0.016, ax) * smoothstep(0.0082, 0.0068, h.y) * smoothstep(-0.0016 + 0.006 * smoothstep(0.006, 0.02, ax) - 0.0008, -0.0016 + 0.006 * smoothstep(0.006, 0.02, ax) + 0.0008, h.y);
    float lip = max(lipU, lipL) * step(0.075, hz);
    vec3 lipC = mix(skin * vec3(0.9, 0.68, 0.66), P9.rgb, P8.a);
    col = mix(col, lipC, lip * 0.85); cAddH(-cLine(h.y - 0.0075, 0.0004) * 0.3 * smoothstep(0.026, 0.02, ax) * step(0.075, hz));
    // the lip line and the mouth corners
    float ml = exp(-pow((h.y - 0.0075) / 0.0011, 2.0)) * smoothstep(0.026, 0.018, ax) * step(0.075, hz);
    col *= 1.0 - ml * 0.55;
    // mouth interior
    if (mouthIn > 0.001) { float d = mouthIn; col = mix(col, vec3(0.13, 0.03, 0.025) * (0.6 + 0.4 * smoothstep(0.6, 0.2, d)), smoothstep(0.0, 0.05, d)); cRough = 0.3; cWrap = 0.0; cRim = 0.0; }
    // nostrils
    float nos = exp(-pow((ax - 0.0085) / 0.0042, 2.0) - pow((h.y - 0.0335) / 0.0022, 2.0)) * step(0.085, hz);
    col *= 1.0 - nos * 0.7;
    // eyes: lid crease, lashes (upper), a softer lower line
    float ex = ax - 0.0315, ey = h.y - 0.085;
    float wl = 0.0148, u = clamp(ex / wl, -1.0, 1.0), m = max(0.0, 1.0 - u * u);
    float upY = 0.0062 * pow(m, 0.72) * (1.0 - 0.18 * u) + 0.0006, loY = -0.0045 * pow(m, 0.85) * (1.0 + 0.1 * u) - 0.0004;
    float inEye = step(abs(ex), 0.019) * step(0.05, hz);
    float lash = exp(-pow((ey - upY - 0.0007) / (0.0009 + 0.0005 * fem), 2.0)) * smoothstep(1.05, 0.7, abs(u)) * inEye;
    float lowL = exp(-pow((ey - loY + 0.0004) / 0.0006, 2.0)) * smoothstep(1.0, 0.6, abs(u)) * inEye;
    float crease = exp(-pow((ey - upY - 0.0045) / 0.0012, 2.0)) * smoothstep(1.2, 0.5, abs(u)) * inEye;
    float shadow = exp(-pow((ey - 0.003) / 0.008, 2.0)) * smoothstep(0.024, 0.008, abs(ex)) * step(0.05, hz);
    col *= 1.0 - shadow * 0.18; // the eye sits in a soft hollow
    if (cPart.z > 0.5) { // mid / far heads have no eyeballs: paint them
      float inside = smoothstep(0.0, 0.0007, min(ey - loY, upY - ey)) * step(abs(ex), 0.0148) * step(0.05, hz);
      float ir = length(vec2(ex, ey + 0.0004));
      vec3 ec = mix(cPar(row, 8).rgb * 0.7, vec3(0.78, 0.75, 0.7), smoothstep(0.0052, 0.0062, ir));
      ec *= 1.0 - smoothstep(0.0024, 0.0016, ir) * 0.92;
      col = mix(col, ec, inside);
    }
    col = mix(col, vec3(0.05, 0.035, 0.03), lash * (0.85 + 0.1 * fem));
    col *= 1.0 - lowL * 0.35 - crease * 0.22;
    col = mix(col, col * vec3(0.7, 0.62, 0.72), P9.a * smoothstep(0.012, 0.002, ey - upY) * step(0.0, ey - upY) * inEye); // eye shadow
    // brows
    float bk = P15.y; // 0 natural, 1 thin, 2 heavy
    float bw = (bk > 0.5 && bk < 1.5 ? 0.0024 : bk > 1.5 ? 0.0042 : 0.0034) * (1.0 - 0.12 * fem);
    float bt = clamp((ax - 0.012) / 0.046, 0.0, 1.0); // 0 inner end .. 1 tail
    float bc = 0.1012 + 0.004 * sin(bt * 2.6) - 0.0035 * bt * bt + 0.0012 * fem;
    float bwid = bw * mix(1.25, 0.45, bt * bt);
    float bx = smoothstep(0.0105, 0.0135, ax) * smoothstep(0.061, 0.054, ax);
    float bshape = smoothstep(bwid, bwid * 0.3, abs(h.y - bc)) * bx * step(0.05, hz);
    vec2 sq = vec2(ax + (h.y - bc) * mix(0.2, -1.4, bt), h.y);
    float strands = smoothstep(0.3, 0.75, cNoise(vec2(sq.x * 3400.0, sq.y * 260.0 + seed * 9.0))) * cAA(length(fwidth(sq * 3400.0)) * 0.3);
    strands = mix(0.7, strands, cAA(length(fwidth(sq * 3400.0)) * 0.3));
    float brow = bshape * (0.55 + 0.45 * strands);
    vec3 browC = hair * 0.7 + vec3(0.012);
    col = mix(col, browC, brow * 0.88);
    cAddH(brow * 0.35);
    // beard and stubble
    float beardK = P15.x, stub = P15.w;
    float jawZone = smoothstep(0.034, 0.02, h.y) * smoothstep(-0.07, -0.03, h.y) * step(0.0, hz + 0.01) * smoothstep(0.075, 0.06, ax);
    float lipZone = smoothstep(0.03, 0.022, h.y) * smoothstep(0.0095, 0.013, h.y) * smoothstep(0.03, 0.022, ax);
    float cheekZ = smoothstep(0.045, 0.03, h.y) * smoothstep(0.02, 0.04, ax) * smoothstep(0.072, 0.06, ax) * step(0.0, hz);
    float zone = max(jawZone * (1.0 - lip), lipZone);
    zone = max(zone, cheekZ * 0.8);
    float dots = cNoise(h * 3000.0 + seed * 31.0);
    float stubbleA = zone * stub * smoothstep(0.35, 0.7, dots) * cAA(length(fwidth(h * 3000.0)) * 0.5) + zone * stub * 0.3;
    col = mix(col, mix(skin, hair, 0.75) * 0.7, clamp(stubbleA, 0.0, 1.0) * 0.6);
    // age: forehead lines, crow's feet, smile lines
    if (age > 0.01) {
      float fl = sin(h.y * 1100.0) * smoothstep(0.112, 0.12, h.y) * smoothstep(0.15, 0.135, h.y) * smoothstep(0.05, 0.02, ax);
      float cf = sin(atan(ey, ax - 0.047) * 10.0) * smoothstep(0.012, 0.004, length(vec2(ax - 0.05, ey))) * step(0.047, ax);
      float nl = exp(-pow((ax - (0.022 + (0.04 - h.y) * 0.32)) / 0.0018, 2.0)) * smoothstep(0.045, 0.035, h.y) * smoothstep(0.0, 0.01, h.y);
      cAddH(-(max(fl, 0.0) * 0.6 + max(cf, 0.0) * 0.5 + nl * 0.8) * age);
      col *= 1.0 - (nl * 0.12 + max(fl, 0.0) * 0.05) * age;
    }
    // freckles
    if (P15.z > 0.01) { float fr = 0.6 * smoothstep(0.78, 0.86, cNoise(h * 1500.0 + seed * 7.0)) * exp(-pow((h.y - 0.06) / 0.025, 2.0)) * smoothstep(0.065, 0.03, ax); col = mix(col, col * vec3(0.72, 0.55, 0.42), fr * P15.z); }
    col *= 1.0 - hao * 0.5; col = mix(col, col * vec3(1.0, 0.82, 0.78), hao * 0.4); // creases are darker and warmer
    // skin material
    float tz = exp(-pow((h.y - 0.06) / 0.04, 2.0)) * smoothstep(0.03, 0.0, ax); // oily T zone
    cRough = mix(0.56, 0.42, tz) + lip * -0.14 + stubbleA * 0.2; cSpec = 0.32; cWrap = 0.42; cSSS = vec3(0.42, 0.13, 0.05);
    cRim = 0.3;
    if (cPar(row, 18).w > 0.5) { // balaclava: matte knit over all but a slot for the eyes
      float slot = smoothstep(0.004, 0.0, abs(h.y - 0.086) - 0.011) * smoothstep(0.058, 0.05, ax) * step(0.03, hz);
      float knit = cNoise(vec2(h.x * 2600.0, h.y * 1300.0));
      col = mix(skin * (0.9 + 0.12 * knit), vec3(0.42, 0.27, 0.19) * (1.0 - hao * 0.4), slot);
      cAddH((knit - 0.5) * 0.5 * (1.0 - slot)); cRough = mix(0.95, 0.5, slot); cSpec = mix(0.06, 0.3, slot); cWrap = 0.25 * slot; cSSS = vec3(0.3, 0.1, 0.04) * slot; cRim = 0.2;
    }
    return col;
  }
  // ---------------- body: clothing layers
  CLay L = cLayer(cBody, cPart, row);
  int ly = L.layer;
  vec2 fuv = cUv;
  float fold = 0.0;
  if (ly == 0) { // bare skin
    col = skin * (0.95 + 0.08 * cFbm(fuv * 40.0 + seed));
    if (cPar(row, 18).w > 0.5 && cBody.x > 1.4) { cAddH((cNoise(fuv * 1600.0) - 0.5) * 0.4); cRough = 0.95; cSpec = 0.06; cWrap = 0.0; cSSS = vec3(0.0); cRim = 0.2; return col; } // balaclava neck
    if (cPart.z > 0.5) { col = mix(col, col * vec3(1.04, 0.8, 0.76), 0.25 * smoothstep(0.62, 0.7, t)); } // fingertips and knuckles
    cAddH(-cNoise(fuv * 1800.0) * 0.02 * cAA(length(fwidth(fuv * 1800.0))));
    cRough = 0.52; cWrap = 0.42; cSSS = vec3(0.42, 0.13, 0.05); cRim = 0.45;
    return col;
  }
  float edgeShade = 1.0 - 0.3 * smoothstep(0.012, 0.0, L.edge) * smoothstep(-0.002, 0.004, L.edge); // hems turn under
  if (ly == 1) { // shirt
    float k = P3.w; col = P3.rgb; float pat = P17.w;
    if (k > 3.5 && k < 4.5) { cAddH(fRib(fuv) * 0.8); cRough = 0.9; cSheen = 0.3; }
    else if (k > 1.5 && k < 2.5) { cAddH(fWeave(fuv) * 0.4); cRough = 0.75; }
    else { cAddH(fJersey(fuv) * 0.5); cRough = 0.85; cSheen = 0.2; }
    if (pat > 0.5 && pat < 1.5) col *= 0.82 + 0.18 * step(0.5, fract(fuv.x * 55.0)); // stripes
    else if (pat > 1.5 && pat < 2.5) { vec2 g = fract(fuv * 26.0); col *= 0.78 + 0.12 * step(0.5, g.x) + 0.12 * step(0.5, g.y); } // check
    else if (pat > 2.5) { float gx = smoothstep(0.4, 0.38, length((fuv - vec2(0.0, 1.32)) * vec2(1.0, 1.4))); col = mix(col, P7.rgb, gx * step(cls, 0.5) * step(abs(ang), 1.0)); } // chest print
    if (cls < 0.5) {
      if (k > 1.5 && k < 2.5) { // placket and buttons, yoke seam
        float pl = cLine(ang, 0.018); col *= 1.0 - pl * 0.06; cAddH(cLine(abs(ang) - 0.02, 0.003) * -0.6);
        float bt = cLine(ang, 0.012) * cLine(fract(y * 11.0) - 0.5, 0.06 * 11.0 * 0.004 * 20.0); col = mix(col, col * 0.7 + 0.12, bt * 0.6); cAddH(bt * 0.6);
        cAddH(-cLine(y - 1.43 - 0.02 * cos(ang), 0.0015) * 0.6);
        if (side > 0.0) { float pk = cBand(ang, 0.32, 0.62) * cBand(y, 1.33, 1.4); cAddH(-(cLine(ang - 0.32, 0.004) + cLine(ang - 0.62, 0.004) + cLine(y - 1.33, 0.0015)) * pk * 0.0 - cLine(y - 1.4, 0.0012) * cBand(ang, 0.32, 0.62) * 0.6); }
      }
      cAddH(-cLine(abs(ang) - 1.5708, 0.006) * 0.5); // side seams
    } else if (k < 2.5 && k > 1.5) { col *= 1.0 - cLine(t - (P10.x - 0.04), 0.0015) * 0.2; } // cuff
    fold = 1.0;
  } else if (ly == 2) { // jacket
    float k = P4.w; col = P4.rgb;
    bool leather = k > 6.5 && k < 7.5, suit = k > 1.5 && k < 2.5, knit = k > 4.5 && k < 5.5, hood = k > 5.5 && k < 6.5, coat = k > 3.5 && k < 4.5, bomber = k > 2.5 && k < 3.5;
    if (leather) { cAddH(fLeather(fuv) * 0.7); cRough = 0.38; cSpec = 0.8; col *= 0.9 + 0.2 * cFbm(fuv * 30.0); }
    else if (suit || coat) { cAddH(fWool(fuv) * 0.5); cRough = 0.82; cSheen = 0.35; }
    else if (knit) { cAddH(fRib(fuv) * 0.9); cRough = 0.95; cSheen = 0.4; }
    else if (hood) { cAddH(fJersey(fuv * 0.7) * 0.6); cRough = 0.92; cSheen = 0.45; }
    else if (bomber) { cAddH(fWeave(fuv * 0.6) * 0.25); cRough = 0.55; cSpec = 0.55; cSheen = 0.25; }
    else { cAddH(fRip(fuv) * 0.15 + fTwill(fuv * 0.6) * 0.2 + (cNoise(fuv * 300.0) - 0.5) * 0.3); cRough = 0.7; }
    if (cls < 0.5) {
      float g = P11.x * smoothstep(1.13, 1.42, y) + P11.x * 0.25;
      float fe = abs(ang) - g; // distance from the opening
      if (suit || coat) { // lapels fold back along the opening above the top button
        float dart = cLine(abs(ang) - 0.72 - (y - 1.0) * 0.25, 0.012) * cBand(y, 0.95, 1.3); cAddH(-dart * 0.9);
        float btn = cLine(ang - g - 0.05 * sign(ang), 0.02) * cLine(y - 1.12, 0.008); col = mix(col, col * 0.5, btn); cAddH(btn);
        float pf = cBand(abs(ang), 0.55, 1.1) * cLine(y - 1.07, 0.0016); cAddH(-pf * 1.2); // pocket flaps
      } else if (!hood && !knit) { // zip
        float z = cLine(ang, 0.006) * step(P11.x, 0.02); col = mix(col, vec3(0.55, 0.55, 0.58), z * 0.6); cRough = mix(cRough, 0.3, z); cAddH(z * 0.8);
      }
      if (hood) { // kangaroo pocket and drawstrings
        float pk = cBand(y, 1.06, 1.2) * smoothstep(0.85, 0.8, abs(ang) + (y - 1.06) * 2.0); cAddH(-cLine(abs(ang) + (y - 1.06) * 2.0 - 0.82, 0.006) * cBand(y, 1.06, 1.2) - cLine(y - 1.2, 0.0015) * smoothstep(0.7, 0.6, abs(ang)) * 1.0);
        float ds = cLine(abs(ang) - 0.12, 0.012) * cBand(y, 1.36, 1.49); col = mix(col, P3.rgb * 0.9 + 0.08, ds * 0.8); cAddH(ds * 0.6);
        float rib = smoothstep(1.03, 1.02, y) * step(0.0, y - P11.y); col *= 1.0 - rib * 0.08; cAddH(rib * fRib(fuv) * 0.5);
      }
      if (bomber) { float rib = smoothstep(P11.y + 0.04, P11.y + 0.035, y); col *= 1.0 - rib * 0.12; cAddH(rib * fRib(fuv) * 0.9); }
      cAddH(-cLine(abs(ang) - 1.5708, 0.006) * 0.7 - cLine(abs(abs(ang) - 3.14159), 0.004) * 0.5);
    } else {
      float cuff = smoothstep(0.5, 0.51, t); if (bomber || hood) { col *= 1.0 - cuff * 0.12; cAddH(cuff * fRib(fuv) * 0.8); } else if (suit) { float sb = cLine(t - 0.52, 0.002) * step(0.0, la); col = mix(col, col * 0.5, sb); }
      cAddH(-cLine(t - 0.0, 0.003) * 0.6); // shoulder seam
    }
    fold = 1.0;
  } else if (ly == 3) { // trousers
    float k = P5.w; col = P5.rgb;
    bool jeans = k > 0.5 && k < 1.5, suitT = k > 1.5 && k < 2.5, cargo = k > 2.5 && k < 3.5, track = k > 3.5 && k < 4.5;
    if (jeans) {
      cAddH(fTwill(fuv) * 0.7); cRough = 0.82;
      float fade = cFbm(fuv * vec2(8.0, 3.0) + seed) * 0.5 + 0.5 * smoothstep(0.75, 0.45, y) * smoothstep(0.35, 0.55, y) * smoothstep(0.0, 1.0, sin(la)) * step(1.5, cls);
      col *= 0.82 + 0.42 * fade; col = mix(col, col * vec3(0.95, 1.0, 1.12), 0.2);
      float stitch = cLine(abs(sin(la)), 0.03) * step(1.5, cls); col = mix(col, vec3(0.75, 0.55, 0.25), stitch * 0.35);
      if (cls < 0.5) { // pockets and fly on the seat and front of the hips
        float fp = cLine(length(vec2(abs(ang) - 0.62, (y - 1.0) * 6.0)) - 0.26, 0.01) * step(y, 1.0) * step(0.9, y) * step(0.0, cos(ang)); col = mix(col, vec3(0.75, 0.55, 0.25), fp * 0.35); cAddH(-fp * 0.6);
        float bp = cBand(abs(ang), 2.35, 2.85) * cBand(y, 0.88, 0.98); float bpe = (cLine(abs(ang) - 2.35, 0.006) + cLine(abs(ang) - 2.85, 0.006)) * cBand(y, 0.88, 0.98) + cLine(y - 0.88, 0.0015) * cBand(abs(ang), 2.35, 2.85); col = mix(col, vec3(0.75, 0.55, 0.25), clamp(bpe, 0.0, 1.0) * 0.35); cAddH(-bpe * 0.5 + bp * 0.2);
        float fly = cLine(ang - 0.06, 0.006) * cBand(y, 0.88, 0.99); cAddH(-fly * 0.6);
      }
    } else if (suitT) { cAddH(fWool(fuv) * 0.5); cRough = 0.8; cSheen = 0.3; if (cls > 1.5) cAddH(cLine(la - 1.5708, 0.025) * 0.8); }
    else if (cargo) { cAddH(fRip(fuv) * 0.5 + fTwill(fuv) * 0.3); cRough = 0.85; if (cls > 1.5) { float cz = smoothstep(0.55, 0.7, cos(la)); float cp = cz * cBand(y, 0.55, 0.72); cAddH(cp * 0.6 - (cLine(y - 0.55, 0.0015) + cLine(y - 0.72, 0.0015)) * cz); col *= 1.0 - (cLine(y - 0.72, 0.003) * cz) * 0.25; } }
    else if (track) { cAddH(fJersey(fuv) * 0.3); cRough = 0.6; cSheen = 0.5; float st = cLine(la, 0.09) * step(1.5, cls) + cLine(abs(ang) - 1.5708, 0.1) * step(0.5, cls) * step(cls, 1.5) * step(abs(ang), 3.0) * 0.0; col = mix(col, vec3(0.92), st); }
    else { cAddH(fTwill(fuv * 1.3) * 0.4); cRough = 0.8; }
    // waistband
    if (cls < 0.5) { float wb = smoothstep(0.965, 0.97, y); col *= 1.0 - wb * 0.05; cAddH(-cLine(y - 0.968, 0.0012) * 0.8); }
    else cAddH(-cLine(abs(sin(la)), 0.025) * 0.4);
    fold = 1.0;
  } else if (ly == 4) { // vest: hi-vis, tactical, waistcoat
    float k = P7.w; col = P17.rgb;
    if (k > 0.5 && k < 1.5) { // hi-vis with reflective bands
      cAddH(fRip(fuv * 1.5) * 0.3); cRough = 0.7;
      float b = cBand(y, 1.16, 1.2) + cBand(y, 1.06, 1.1) + cLine(abs(ang) - 0.45, 0.04) * step(1.2, y);
      col = mix(col, vec3(0.75, 0.76, 0.78), clamp(b, 0.0, 1.0)); cSpec = mix(0.4, 1.0, clamp(b, 0.0, 1.0)); cRough = mix(0.7, 0.3, clamp(b, 0.0, 1.0));
    } else if (k > 1.5 && k < 2.5) { // armour carrier: webbing rows
      cAddH(fRip(fuv) * 0.6); cRough = 0.75;
      float web = cLine(fract(y * 30.0) - 0.5, 0.08) * cBand(y, 1.04, 1.24) * smoothstep(1.0, 0.6, abs(ang)); col *= 1.0 - web * 0.25; cAddH(-web * 0.4);
      float lab = cBand(y, 1.3, 1.36) * (step(2.3, abs(ang)) + cBand(ang * side, 0.15, 0.6)); col = mix(col, P7.rgb, lab * 0.85);
    } else { cAddH(fWool(fuv) * 0.4); cRough = 0.6; float bt = cLine(ang, 0.012) * cLine(fract(y * 14.0) - 0.5, 0.06); col *= 1.0 - bt * 0.4; }
    fold = 0.5;
  } else if (ly == 5) { col = P12.rgb; cAddH(fLeather(fuv * 2.0) * 0.4); cRough = 0.45; cSpec = 0.6; }
  else if (ly == 6) { col = cls > 1.5 && y < 0.16 && P11.z > 0.5 ? vec3(0.9) * 0.85 + skin * 0.0 : mix(skin, vec3(0.06, 0.05, 0.05), 0.65); cAddH(fJersey(fuv) * 0.2); cRough = 0.6; cSheen = 0.3; }
  // folds at elbows and knees, scaled by how far the joint is bent
  if (fold > 0.0) {
    float wr = 0.0;
    if (cls > 0.5 && cls < 1.5) { float b = side > 0.0 ? P16.x : P16.y; float z = (t - 0.3) / 0.06; float inside = smoothstep(-0.2, 0.8, sin(la)); wr = exp(-z * z) * b * (0.4 + 0.6 * inside) * sin(t * 260.0 + sin(la * 3.0) * 2.0); }
    else if (cls > 1.5) { float b = side > 0.0 ? P16.z : P16.w; float z = (y - 0.5) / 0.06; float back = smoothstep(0.2, -0.6, sin(la)); wr = exp(-z * z) * b * (0.4 + 0.6 * back) * sin(y * 240.0 + sin(la * 3.0) * 2.0); }
    else { wr = 0.25 * exp(-pow((y - 1.04) / 0.04, 2.0)) * sin(y * 200.0 + ang * 4.0) * P16.x * 0.0; }
    cAddH(wr * 4.0 * fold);
    // drag lines from the armpits and bunching at the waist and inside the elbow, whatever the pose
    if (cls < 0.5) { float ap = exp(-pow((y - 1.29) / 0.07, 2.0)) * smoothstep(1.05, 1.5, abs(ang)) * smoothstep(2.2, 1.7, abs(ang)); cAddH(ap * sin((y * 1.0 + abs(ang) * 0.12) * 220.0) * 2.4 * fold); }
    if (cls > 0.5 && cls < 1.5) { float ib = exp(-pow((t - 0.3) / 0.05, 2.0)) * smoothstep(-0.3, 0.9, sin(la)); cAddH(ib * sin(t * 300.0 + la * 2.0) * 1.8 * fold); }
    float drape = cFbm(vec2(ang * 1.5, y * 6.0) + seed) - 0.5; cAddH(drape * 2.2 * fold);
  }
  col *= edgeShade;
  cAddH(-0.8 * smoothstep(0.006, 0.0, L.edge) * smoothstep(-0.001, 0.002, L.edge));
  cRim = 0.3;
  return col;
}
`;

// ---------------------------------------------------------------------------------------------------------------
// hair, beards, hats and garments: their own small surface functions (vertex colour channel selects the part)
const ATT_VS_DECL = /* glsl */`
attribute float aRow;
attribute vec4 aSkinI, aSkinW;
attribute vec3 aFem, aFat, aBelly, aTan;
attribute vec4 aAtt;
attribute float aItem; // -1 always drawn; otherwise a bit in the character's item masks (merged hats / beards / garments) // (kind-specific: strand u, strand v, item, flags)
varying vec4 cAtt; varying vec2 cUv; varying vec3 cWPos; varying vec3 cTan;
flat varying int cRow;
${COMMON}${SKIN_FN}
void cAttSkin(out vec3 P, out vec3 N) {
  int row = int(aRow + 0.5); cRow = row;
  vec4 P0 = cPar(row, 0), P1 = cPar(row, 1), P2 = cPar(row, 2);
  vec3 p = position + aFem * P0.w + aFat * P1.w + aBelly * P2.x;
  cAtt = aAtt; cUv = uv;
  if (aItem > -0.5) { vec4 P18 = cPar(row, 18); int m = int((aItem < 31.5 ? P18.y : P18.z) + 0.5), bit = int(aItem + 0.5) & 31; if (((m >> bit) & 1) == 0) { P = vec3(0.0); N = vec3(0.0, 1.0, 0.0); cTan = vec3(1.0, 0.0, 0.0); cWPos = P; return; } }
  cSkinXf(row, aSkinI, aSkinW, p, normal, P, N);
  cTan = cSkinDir(row, aSkinI, aSkinW, aTan);
  cWPos = P;
}
`;
const ATT_FS_DECL = /* glsl */`
varying vec4 cAtt; varying vec2 cUv; varying vec3 cWPos; varying vec3 cTan;
flat varying int cRow;
${COMMON}
float cLine(float x, float w) { float f = fwidth(x) + 1e-5; return 1.0 - smoothstep(w, w + f * 1.5, abs(x)); }
float cAA(float fw) { return 1.0 - smoothstep(0.25, 0.6, fw); }
vec3 cSurfN; float cRough; float cWrap; float cSheen; float cSpec; vec3 cSSS; float cRim; float cHt; float cAniso; float cAlpha; vec3 cHairTint;
void cAddH(float h) { cHt += h; }
float fRib(vec2 uv) { float q = uv.x * 260.0; float k = cAA(fwidth(q)); return k * 0.7 * sin(q * 6.283); }
float fWool(vec2 uv) { vec2 q = uv * 520.0; float k = cAA(length(fwidth(q)) * 1.2); return k * 0.25 * sin((q.x - q.y) * 6.283) * sin((q.x + q.y) * 3.1); }
`;
// kinds (aAtt.z): 0 hair, 1 beard, 2 cap / fabric hat, 3 hard hat / helmet, 4 glasses frame, 5 lens, 6 garment (shirt colour), 7 garment (jacket colour),
// 8 garment (trouser/skirt colour), 9 tie (accent), 10 vest armour (vest colour), 11 pouch, 12 badge/metal, 13 visor (dark), 14 apron
const ATT_SURFACE = /* glsl */`
vec3 cAttSurface() {
  int row = cRow;
  vec4 P0 = cPar(row, 0), P1 = cPar(row, 1), P18 = cPar(row, 18);
  float kind = cAtt.z; vec3 col = vec3(0.5); cRough = 0.7; cWrap = 0.0; cSheen = 0.0; cSpec = 0.4; cSSS = vec3(0.0); cRim = 0.3; cHt = 0.0; cAniso = 0.0; cAlpha = 1.0;
  float seed = P18.x;
  if (kind < 1.5) { // hair and beards: strands along cUv.y, tips at cUv.y -> 1
    vec3 hc = P1.rgb;
    float u = cUv.x, v = cUv.y;
    if (kind > 0.5) { // beards: short hairs in every direction over the skin, thinning out raggedly at the edges
      vec2 q = vec2(u, v * 1.3);
      float d1 = cNoise(q * 900.0), d2 = cNoise(q * 2600.0 + 7.0), kb = cAA(length(fwidth(q * 2600.0)));
      float hs = mix(0.5, 0.45 * d1 + 0.55 * d2, kb);
      col = mix(P0.rgb * 0.5, hc, 0.82) * (0.7 + 0.65 * hs) + vec3(0.01);
      float bt = cAtt.y, en = mix(0.5, d2, kb) * 0.55 + d1 * 0.45;
      cAlpha = smoothstep(0.12, 0.5, (1.0 - bt) + (en - 0.5) * 0.55);
      col = mix(col, P0.rgb * 0.75 + col * 0.25, smoothstep(0.5, 1.0, bt) * 0.4);
      cAddH((hs - 0.5) * 0.7 * kb);
      cRough = 0.62; cSpec = 0.22; cRim = 0.12; cSheen = 0.04; cHairTint = hc * 0.8 + 0.03;
      return col;
    }
    float s1 = cNoise(vec2(u * 520.0, v * 8.0)), s2 = cNoise(vec2(u * 1400.0 + 3.0, v * 14.0));
    float k = cAA(length(fwidth(vec2(u * 1400.0, v))));
    float str = mix(0.5, 0.35 * s1 + 0.65 * s2, k);
    col = hc * (0.62 + 0.75 * str) * mix(0.82, 1.08, smoothstep(0.0, 0.7, v)) ;
    if (kind > 0.5) { col = hc * (0.7 + 0.9 * str) + vec3(0.02); }
    cAddH((str - 0.5) * 0.9 * k);
    float tip = cAtt.y; // 1 near free edges
    float nEnd = cNoise(vec2(u * 2200.0, v * 3.0)) * 0.6 + cNoise(vec2(u * 6000.0, 3.0)) * 0.4;
    cAlpha = smoothstep(nEnd * 0.4 - 0.2, nEnd * 0.4 + 0.16, 1.0 - tip * 0.98);
    col = mix(col, P0.rgb * 0.6 + col * 0.4, smoothstep(0.5, 1.0, tip) * 0.3); // thin hair at the edges lets a little skin through
    cRough = 0.45; cSpec = 0.55; cAniso = 1.0; cRim = 0.5; cSheen = 0.15; cHairTint = hc * 1.5 + 0.05;
    return col;
  }
  vec4 P3 = cPar(row, 3), P4 = cPar(row, 4), P5 = cPar(row, 5), P7 = cPar(row, 7), P17 = cPar(row, 17), P19 = cPar(row, 19);
  if (kind < 2.5) { col = P19.rgb; cAddH(fRib(cUv * 0.5) * (P19.w > 0.5 ? 0.9 : 0.2)); cRough = 0.85; cSheen = 0.3; col *= 0.92 + 0.08 * cNoise(cUv * 300.0); if (cAtt.w > 0.5) { col *= 0.75; cRough = 0.6; } return col; }
  if (kind < 3.5) { col = P19.rgb; cRough = 0.35; cSpec = 0.8; col *= 0.95 + 0.05 * cNoise(cUv * 40.0); return col; }
  if (kind < 4.5) { col = vec3(0.06); cRough = 0.25; cSpec = 0.9; if (cAtt.w > 0.5) { col = vec3(0.045, 0.048, 0.045); cRough = 0.6; cSpec = 0.3; } return col; } // rims; goggle frames and straps
  if (kind < 5.5) { col = cAtt.w > 0.5 ? vec3(0.01) : vec3(0.35, 0.4, 0.42); cRough = 0.03; cSpec = 1.0; cRim = 0.0; return col * (cAtt.w > 0.5 ? 1.0 : 0.25); }
  if (kind < 6.5) { col = P3.rgb; cRough = 0.75; cAddH(cNoise(cUv * 700.0) * 0.2); return col; }
  if (kind < 7.5) { col = P4.rgb; cRough = P4.w > 6.5 ? 0.38 : 0.8; cSheen = 0.3; cAddH(fWool(cUv * vec2(0.08, 1.0)) * 0.5); if (P4.w > 6.5) cSpec = 0.8;
    if (cAtt.w > 1.5) { float st = cLine(cUv.x - 0.12, 0.012) + cLine(cUv.x - 0.9, 0.012); col *= 1.0 - st * 0.12; cAddH(-st * 0.6); col *= 0.94 + 0.06 * smoothstep(0.0, 0.4, cUv.x); }
    return col; }
  if (kind < 8.5) { col = cAtt.w > 0.5 ? P3.rgb : P5.rgb; cRough = 0.75; cSheen = 0.3; cAddH(fWool(cUv) * 0.4); return col; }
  if (kind < 9.5) { col = P17.rgb; cRough = 0.45; cSheen = 0.4; cSpec = 0.6; col *= 0.9 + 0.1 * step(0.5, fract((cUv.x + cUv.y) * 40.0)) * P19.w; return col; }
  if (kind < 10.5) { col = P17.rgb; cRough = 0.75; cAddH(cNoise(cUv * 400.0) * 0.4); return col; }
  if (kind < 11.5) { col = P17.rgb * 0.85; cRough = 0.8; return col; }
  if (kind < 12.5) { col = vec3(0.78, 0.62, 0.3); cRough = 0.25; cSpec = 1.0; return col; }
  if (kind < 13.5) { col = vec3(0.03); cRough = 0.15; cSpec = 0.9; return col; }
  col = cPar(row, 7).rgb; cRough = 0.8; return col;
}
`;

// lighting hooks: wrapped, warm-shifted diffuse for skin; extra street-lamp light; rim
const HAIR_SPEC = /* glsl */`
vec3 cHairSpec(vec3 n, vec3 l, vec3 v) {
  vec3 t = normalize((viewMatrix * vec4(cTan, 0.0)).xyz + 1e-5);
  vec3 h = normalize(l + v);
  vec3 t1 = normalize(t + n * 0.12), t2 = normalize(t - n * 0.1);
  float a = dot(t1, h), b = dot(t2, h);
  float s1 = pow(sqrt(max(0.0, 1.0 - a * a)), 90.0), s2 = pow(sqrt(max(0.0, 1.0 - b * b)), 24.0);
  return vec3(0.16) * s1 + cHairTint * 0.22 * s2;
}
`;
const LIGHT_HOOK = /* glsl */`
vec3 cWrapIrr(vec3 n, vec3 l, vec3 lc) {
  float d = dot(n, l);
  vec3 w = vec3(cWrap) * (vec3(1.0) + cSSS * 1.6);
  vec3 r = clamp((vec3(d) + w) / (vec3(1.0) + w), 0.0, 1.0);
  return r * r * (1.0 + cWrap * 0.4) * lc;
}
`;

function patchCommon(s, decl) {
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + decl);
}

// The body material. kind: 'body' | 'att'
export function charMaterial(kind, low, opts = {}) {
  const lambert = !!low;
  const mat = lambert ? new THREE.MeshLambertMaterial({ color: 0xffffff }) : new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, metalness: 0, envMapIntensity: 0.45 });
  if (opts.alphaTest) { mat.alphaTest = opts.alphaTest; mat.alphaToCoverage = true; }
  if (opts.side) mat.side = opts.side;
  const U = opts.uniforms;
  mat.onBeforeCompile = (s) => {
    s.uniforms.tBones = U.tBones; s.uniforms.uTime = U.uTime;
    const body = kind === 'body';
    patchCommon(s, body ? BODY_VS_DECL : ATT_VS_DECL);
    s.vertexShader = s.vertexShader
      .replace('#include <beginnormal_vertex>', `vec3 cP, objectNormal; ${body ? 'cBodySkin' : 'cAttSkin'}(cP, objectNormal);`)
      .replace('#include <begin_vertex>', 'vec3 transformed = cP;');
    let f = s.fragmentShader;
    f = f.replace('#include <common>', '#include <common>\n' + (body ? BODY_FS_DECL + BODY_SURFACE : ATT_FS_DECL + ATT_SURFACE + HAIR_SPEC) + LIGHT_HOOK);
    // surface colour
    f = f.replace('#include <color_fragment>', `vec3 cAlb = ${body ? 'cBodySurface' : 'cAttSurface'}(); diffuseColor.rgb = cAlb;${body ? '' : ' diffuseColor.a = cAlpha;'}`);
    // cut-out hair and lashes: the per-frame dither the temporal AA resolves into a soft edge (heroshader.js)
    if (!body && opts.alphaTest) {
      s.uniforms.uDitherOn = DITHER_U.uDitherOn; s.uniforms.uDitherT = DITHER_U.uDitherT;
      f = f.replace('#include <common>', '#include <common>\nuniform float uDitherOn, uDitherT;').replace('#include <alphatest_fragment>', `if ( uDitherOn > 0.5 ) { float dn = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) + uDitherT * 0.618034 ); if ( diffuseColor.a < mix( 0.08, 0.92, dn ) ) discard; } else if ( diffuseColor.a < ${opts.alphaTest.toFixed(3)} ) discard;`);
    }
    // normal perturbation from the procedural height field (derivative bump mapping)
    const bump = `{
      vec3 cdx = dFdx(-vViewPosition), cdy = dFdy(-vViewPosition);
      float hx = dFdx(cHt) * 0.00032, hy = dFdy(cHt) * 0.00032;
      vec3 r1 = cross(cdy, normal), r2 = cross(normal, cdx); float det = dot(cdx, r1);
      vec3 g = sign(det) * (hx * r1 + hy * r2);
      normal = normalize(abs(det) * normal - g);
    }`;
    f = f.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + bump);
    if (!lambert) {
      f = f.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = cRough;');
      // skin: wrapped warm diffuse in the direct lights
      f = f.replace('vec3 diffuseBRDF = BRDF_Lambert( material.diffuseContribution );', 'vec3 diffuseBRDF = BRDF_Lambert( material.diffuseContribution ); irradiance = mix(irradiance, cWrapIrr(geometryNormal, directLight.direction, directLight.color), step(0.001, cWrap));');
      f = f.replace('reflectedLight.directSpecular += irradiance * specularBRDF * material.multiScatteringCompensation;', body ? 'reflectedLight.directSpecular += saturate( dot( geometryNormal, directLight.direction ) ) * directLight.color * specularBRDF * material.multiScatteringCompensation * cSpec * 2.0;'
        : 'if (cAniso > 0.5) reflectedLight.directSpecular += cHairSpec(geometryNormal, directLight.direction, geometryViewDir) * directLight.color * saturate(dot(geometryNormal, directLight.direction) * 0.7 + 0.3); else reflectedLight.directSpecular += saturate( dot( geometryNormal, directLight.direction ) ) * directLight.color * specularBRDF * material.multiScatteringCompensation * cSpec * 2.0;');
    } else {
      f = f.replace('vec3 irradiance = dotNL * directLight.color;', 'vec3 irradiance = cWrap > 0.001 ? cWrapIrr(geometryNormal, directLight.direction, directLight.color) : dotNL * directLight.color;');
    }
    // street lamp (per character, from the parameter row) and a rim that keeps silhouettes readable in the dark
    f = f.replace('#include <aomap_fragment>', `#include <aomap_fragment>
    {
      vec4 L13 = cPar(cRow, 13), L14 = cPar(cRow, 14);
      if (L13.w > 0.001) {
        vec3 lw = L13.xyz - cWPos; float ld = length(lw); vec3 lv = (viewMatrix * vec4(lw / max(ld, 1e-4), 0.0)).xyz;
        float att = L13.w / (1.0 + ld * ld * 0.09) * smoothstep(16.0, 9.0, ld);
        vec3 irr = (cWrap > 0.001 ? cWrapIrr(normal, lv, L14.rgb) : vec3(saturate(dot(normal, lv))) * L14.rgb) * att;
        reflectedLight.directDiffuse += irr * diffuseColor.rgb * RECIPROCAL_PI * 2.2;
        vec3 hv = normalize(lv + normalize(vViewPosition)); reflectedLight.directSpecular += irr * pow(saturate(dot(normal, hv)), 2.0 / max(0.02, cRough * cRough * cRough) ) * cSpec * 0.06;
      }
      float nv = saturate(dot(normal, normalize(vViewPosition)));
      float rim = pow(1.0 - nv, 3.0) * cRim;
      vec3 amb = ambientLightColor;
      #if NUM_HEMI_LIGHTS > 0
        amb += hemisphereLights[0].skyColor * 0.6;
      #endif
      reflectedLight.indirectDiffuse += rim * amb * mix(vec3(0.6), diffuseColor.rgb * 1.6 + 0.1, 0.6) * 0.5;
      reflectedLight.indirectDiffuse += cSheen * pow(1.0 - nv, 2.0) * amb * diffuseColor.rgb * 0.8;
    }`);
    s.fragmentShader = f;
  };
  mat.customProgramCacheKey = () => 'chr2-' + kind + (lambert ? '-l' : '-s') + (opts.alphaTest ? '-a' : '');
  return mat;
}
// shadow casting: the same skinning
export function charDepthMaterial(kind, U) {
  const m = new THREE.MeshDepthMaterial();
  m.defines = { CHR_DEPTH: 1 };
  m.onBeforeCompile = (s) => {
    s.uniforms.tBones = U.tBones; s.uniforms.uTime = U.uTime;
    const strip = (d) => d.replace('flat varying int cRow;', 'int cRow;').replace(/varying /g, '');
    patchCommon(s, strip(kind === 'body' ? BODY_VS_DECL : ATT_VS_DECL));
    s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', `vec3 cP, cN; ${kind === 'body' ? 'cBodySkin' : 'cAttSkin'}(cP, cN); vec3 transformed = cP;`);
  };
  m.customProgramCacheKey = () => 'chr2-depth-' + kind;
  return m;
}
