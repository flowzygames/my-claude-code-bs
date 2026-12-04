// Hero heads, part 4: textures. The skin maps are baked on the GPU into the head's UV layout by rasterising the rest
// mesh in UV space and evaluating procedural anatomy at each texel's 3D position: albedo (melanin, blood, lips,
// under-eye, stubble, brows, scalp shadow, freckles), a detail normal map (pores, crow's feet, forehead and neck lines,
// lip lines, follicles, scars) and a packed map (R cavity/AO, G roughness with an oily T-zone, B specular).
// Small shared textures (iris, sclera, lashes, hair strands, brow hairs) are painted once on canvases.
import * as THREE from 'three';
import { GRP } from './heromesh.js';

const NOISE = /* glsl */ `
float h13(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
vec3 h33(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
float vnoise(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h13(i), h13(i + vec3(1,0,0)), f.x), mix(h13(i + vec3(0,1,0)), h13(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h13(i + vec3(0,0,1)), h13(i + vec3(1,0,1)), f.x), mix(h13(i + vec3(0,1,1)), h13(i + vec3(1,1,1)), f.x), f.y), f.z); }
float fbm(vec3 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }
// cellular: x = distance to nearest feature, y = its random id
vec2 cell(vec3 p){ vec3 i = floor(p), f = fract(p); float d = 9.0, id = 0.0;
  for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec3 g = vec3(float(x), float(y), float(z)); vec3 o = h33(i + g); vec3 r = g + o - f; float q = dot(r, r); if (q < d) { d = q; id = h13(i + g + 7.7); } }
  return vec2(sqrt(d), id); }
float groove(float d, float w){ return exp(-d * d / (w * w)); }
`;

const BAKE_VS = /* glsl */ `
in vec3 aT; in vec3 aB; in vec2 aAO;
out vec3 vP; out vec3 vN; out vec3 vT; out vec3 vB; out float vAO; out float vCurv; out float vEar;
in vec4 aMask;
void main(){ vP = position; vN = normal; vT = aT; vB = aB; vAO = aAO.x; vCurv = aAO.y; vEar = aMask.w > 2.5 && aMask.w < 3.5 ? 1.0 : 0.0;
  gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0); }`;

const BAKE_FS = /* glsl */ `
precision highp float;
in vec3 vP; in vec3 vN; in vec3 vT; in vec3 vB; in float vAO; in float vCurv; in float vEar;
layout(location = 0) out vec4 oAlb;
layout(location = 1) out vec4 oNrm;
layout(location = 2) out vec4 oPack;
uniform vec3 uSkin, uLip, uHair, uBrowC, uEye, uNose, uSeedV;
uniform vec4 uMouth;   // y, z, half width, philtrum/upper-lip scale
uniform vec4 uP1;      // age 0..1, redness, stubble, full beard
uniform vec4 uP2;      // freckles, male, oily, melanin (0 light .. 1 deep)
uniform vec4 uHL;      // hairline: front y, temple y, recession, bald top
uniform vec4 uBrow;    // thickness, arch, inner y, length
uniform vec4 uP3;      // moustache, goatee-only, chin y, lip lines
uniform vec4 uScar[3]; // x0 y0 x1 y1 on the face plane (z>0)
uniform float uScarN;
${NOISE}
float lum(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
// ---- region masks (head design space, metres)
float upperBorder(float x){ float hw = uMouth.z, k = clamp(abs(x) / hw, 0.0, 1.0);
  return uMouth.x + (0.0071 * uMouth.w) * pow(max(0.0, 1.0 - k * k), 0.75) + 0.0010 * exp(-pow((abs(x) - 0.0047) / 0.0024, 2.0)) - 0.0007 * exp(-pow(x / 0.0019, 2.0)); }
float lowerBorder(float x){ float k = clamp(abs(x) / (uMouth.z * 0.97), 0.0, 1.0); return uMouth.x - 0.0098 * pow(max(0.0, 1.0 - k * k), 0.55); }
float lipMask(vec3 p, out float border){
  float front = smoothstep(uMouth.y - 0.016, uMouth.y - 0.008, p.z);
  float ub = upperBorder(p.x), lb = lowerBorder(p.x);
  float du = ub - p.y, dl = p.y - lb;
  border = exp(-pow(du / 0.0006, 2.0)) * smoothstep(uMouth.z * 1.02, uMouth.z * 0.6, abs(p.x));
  float m = smoothstep(-0.0003, 0.0004, du) * smoothstep(-0.0004, 0.0006, dl) * smoothstep(uMouth.z * 1.03, uMouth.z * 0.9, abs(p.x));
  return m * front;
}
// hair coverage on the scalp, by azimuth around the skull and height
float hairCover(vec3 p){
  float th = atan(abs(p.x), p.z + 0.075);               // 0 front, pi back
  float front = uHL.x, temple = uHL.y;
  float hy = mix(front, temple, smoothstep(0.0, 0.62, th));          // recession at the temples
  hy = mix(hy, 0.045, smoothstep(0.62, 0.95, th));                   // above the ear
  float burn = smoothstep(1.05, 1.22, th) * smoothstep(1.6, 1.4, th); // the sideburn in front of the ear
  hy = mix(hy, -0.012, burn * smoothstep(0.85, 1.15, th));
  hy = mix(hy, 0.012, smoothstep(1.55, 1.85, th));                    // behind the ear
  hy = mix(hy, -0.072, smoothstep(1.85, 2.6, th));                    // nape
  float wav = (fbm(p * 180.0 + uSeedV) - 0.5) * 0.006;
  float c = smoothstep(hy - 0.002, hy + 0.0055, p.y + wav);
  // a balding top
  c *= 1.0 - uHL.w * smoothstep(0.052, 0.07, p.y + wav * 2.0) * smoothstep(2.2, 1.6, th);
  // never on the ear; a shaved head keeps only a shadow of it
  c *= (1.0 - vEar) * (1.0 - uHL.z);
  return c;
}
float beardRegion(vec3 p){
  float ax = abs(p.x);
  // below a line from the sideburn to beside the nose, above the neck
  float cheekLine = mix(-0.04, -0.012, smoothstep(0.03, 0.065, ax));
  float b = smoothstep(cheekLine + 0.004, cheekLine - 0.008, p.y + (fbm(p * 160.0) - 0.5) * 0.004);
  b *= smoothstep(-0.15, -0.115, p.y);                 // down the throat
  b *= smoothstep(-0.095, -0.075, p.z + 0.02 * smoothstep(-0.04, -0.13, p.y)); // not behind the jaw angle
  // moustache: the upper lip under the nose
  float must = smoothstep(uNose.y - 0.0115, uNose.y - 0.016, p.y) * smoothstep(0.03, 0.022, ax) * step(uMouth.x, p.y) * smoothstep(uMouth.y - 0.02, uMouth.y - 0.01, p.z);
  b = max(b, must);
  return b;
}
float browMask(vec3 p, out vec2 dir){
  float ax = abs(p.x) - uEye.x, y = p.y - uEye.y;              // relative to the eye centre
  float t = clamp((ax + 0.019) / uBrow.w, 0.0, 1.0);          // 0 inner end .. 1 tail
  float cy = uBrow.z + uBrow.y * sin(min(t * 1.25, 1.0) * 3.14159 * 0.85) * 0.006 - t * t * 0.003;
  float th = uBrow.x * mix(1.0, 0.36, t * t) * (0.0075 - 0.002 * t);
  float m = smoothstep(th * 0.6, th * 0.22, abs(y - cy)) * smoothstep(-0.003, 0.002, ax + 0.019) * smoothstep(uBrow.w + 0.001, uBrow.w - 0.006, ax + 0.019);
  m *= smoothstep(-0.012, 0.0, p.z);
  // hair direction: up and out at the head of the brow, along it toward the tail
  vec2 d = normalize(mix(vec2(0.25, 1.0), vec2(1.0, -0.15 - 0.2 * t), smoothstep(0.08, 0.45, t)));
  dir = vec2(d.x * sign(p.x), d.y);
  return m;
}
float scarD(vec3 p){ float d = 1.0; for (int i = 0; i < 3; i++) { if (float(i) >= uScarN) break; vec2 a = uScar[i].xy, b = uScar[i].zw, pa = p.xy - a, ba = b - a; float t = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); d = min(d, length(pa - ba * t)); } return p.z > -0.02 ? d : 1.0; }

// detail height in millimetres (negative = into the skin)
float height(vec3 p, float lipM){
  float ax = abs(p.x), age = uP1.x;
  vec3 q = p * 1000.0; // mm
  // pores: bigger on the nose and cheeks, fine on lids and forehead, none on the lips
  float nose = exp(-pow(ax / 0.016, 2.0) - pow((p.y - uNose.y - 0.004) / 0.018, 2.0));
  float cheek = exp(-pow((ax - 0.038) / 0.02, 2.0) - pow((p.y + 0.03) / 0.022, 2.0));
  float ps = 1.0 + 0.6 * nose + 0.35 * cheek;
  vec2 c = cell(q * 1.9 / ps);
  float pore = -(1.0 - smoothstep(0.0, 0.42 - 0.08 * nose, c.x)) * (0.045 + 0.04 * nose + 0.02 * cheek) * step(0.15, c.y);
  float fine = (vnoise(q * 6.0) - 0.5) * 0.012 + (vnoise(q * 2.2 + 3.1) - 0.5) * 0.02;
  float h = (pore + fine) * (1.0 - lipM);
  // forehead lines
  float fy = p.y - uEye.y;
  float fh = smoothstep(0.022, 0.03, fy) * smoothstep(0.075, 0.055, fy) * smoothstep(0.05, 0.02, ax);
  for (int k = 0; k < 4; k++) { float yk = 0.031 + float(k) * 0.0082 + 0.0016 * sin(p.x * 70.0 + float(k) * 1.7); h -= 0.11 * age * fh * groove(fy - yk, 0.00045 + 0.0002 * age) * (0.6 + 0.4 * vnoise(q * 0.12 + float(k))); }
  // crow's feet from the outer corners
  vec2 oc = vec2(ax - (uEye.x + 0.0165), fy + 0.001);
  float r = length(oc), a = atan(oc.y, oc.x);
  float cf = smoothstep(0.0025, 0.006, r) * smoothstep(0.02, 0.011, r) * smoothstep(1.2, 0.6, abs(a));
  for (int k = 0; k < 5; k++) { float ak = -0.75 + float(k) * 0.36 + 0.08 * sin(r * 300.0 + float(k)); h -= 0.09 * age * cf * groove(sin(a - ak) * r, 0.00035); }
  // under-eye fine lines and the lower lid crease
  float ue = exp(-pow((ax - uEye.x) / 0.011, 2.0)) * smoothstep(-0.006, -0.009, fy) * smoothstep(-0.02, -0.013, fy);
  h -= (0.04 + 0.08 * age) * ue * groove(fy + 0.0115 + 0.0012 * sin(p.x * 400.0), 0.0004);
  h -= 0.05 * age * ue * groove(fy + 0.0145, 0.0005);
  // glabella creases
  h -= (0.04 + 0.09 * age) * groove(ax - 0.0045, 0.0005) * smoothstep(0.004, 0.01, fy) * smoothstep(0.03, 0.02, fy);
  // neck rings
  h -= (0.05 + 0.1 * age) * (groove(p.y + 0.125 + 0.004 * cos(p.x * 40.0), 0.0007) + groove(p.y + 0.145 + 0.004 * cos(p.x * 35.0), 0.0008)) * smoothstep(-0.07, -0.02, p.z);
  // lip lines: fine vertical grooves on the vermilion
  float ll = groove(fract(p.x / 0.00105 + vnoise(q * 0.4) * 0.6) - 0.5, 0.16);
  h -= lipM * (0.012 + 0.03 * uP3.w) * ll;
  h += lipM * (vnoise(q * 1.5) - 0.5) * 0.02;
  // stubble follicles
  float st = (uP1.z + uP1.w) * beardRegion(p) * (1.0 - lipM);
  vec2 fc = cell(q * 1.6 + 11.0);
  h -= st * 0.012 * (1.0 - smoothstep(0.0, 0.3, fc.x)) * step(0.3, fc.y);
  // scars: a pale raised seam with a groove in it
  float sd = scarD(p);
  h += 0.08 * groove(sd, 0.0009) - 0.07 * groove(sd, 0.00035);
  return h;
}

void main(){
  vec3 p = vP, n = normalize(vN);
  float age = uP1.x, red = uP1.y, mel = uP2.w;
  float border; float lipM = lipMask(p, border);
  float ax = abs(p.x), fy = p.y - uEye.y;
  vec3 q = p * 1000.0;
  // ---------------- albedo
  vec3 base = uSkin;
  // melanin and blood variation at three scales
  float blot = fbm(p * 60.0 + uSeedV) - 0.5, mott = fbm(p * 240.0 + 3.0) - 0.5;
  base *= 1.0 + blot * 0.06 + mott * 0.025; // gentle: blotchy skin reads as dirt or bruising at close range
  // blood: cheeks, nose, ears, chin, and around the eyes
  float cheeks = exp(-pow((ax - 0.04) / 0.018, 2.0) - pow((p.y + 0.028) / 0.017, 2.0)) * smoothstep(-0.03, 0.0, p.z);
  float noseR = exp(-pow(ax / 0.012, 2.0) - pow((p.y - uNose.y) / 0.012, 2.0)) * smoothstep(0.0, 0.02, p.z);
  float chin = exp(-pow(ax / 0.016, 2.0) - pow((p.y + 0.1) / 0.012, 2.0)) * smoothstep(-0.01, 0.01, p.z);
  float eyesR = exp(-pow((ax - uEye.x + 0.014) / 0.006, 2.0) - pow(fy / 0.006, 2.0));
  float blood = (0.5 * cheeks + 0.4 * noseR + 0.2 * chin + 0.5 * vEar + 0.12 * eyesR) * (0.6 + 0.8 * red) * (1.0 + 0.5 * (fbm(p * 140.0) - 0.5));
  vec3 bloodTint = mix(vec3(1.0, 0.55, 0.5), vec3(1.0, 0.78, 0.74), mel);
  base = mix(base, base * bloodTint * 1.04, clamp(blood * (1.0 - 0.6 * mel), 0.0, 0.85));
  // forehead and temples a little paler/yellower, neck slightly lighter and less red
  base *= mix(vec3(1.0), vec3(1.02, 1.0, 0.95), smoothstep(0.02, 0.05, fy) * (1.0 - mel * 0.5));
  // under-eye: thin skin over the orbicularis — darker and violet
  float uEyeM = exp(-pow((ax - uEye.x + 0.002) / 0.012, 2.0) - pow((fy + 0.0125) / 0.0045, 2.0)) * smoothstep(-0.01, 0.0, p.z - 0.0);
  base = mix(base, base * mix(vec3(0.86, 0.79, 0.82), vec3(0.87, 0.81, 0.8), mel), clamp(uEyeM * (0.22 + 0.3 * age + 0.15 * mel), 0.0, 0.6)); // a hint, not a black eye
  // upper lids and lid margins slightly darker / pinker
  float lidM = exp(-pow((ax - uEye.x) / 0.013, 2.0) - pow((fy - 0.0075) / 0.0045, 2.0));
  base = mix(base, base * vec3(0.92, 0.84, 0.84), lidM * 0.3);
  // perioral darkening on deeper skin
  float peri = exp(-pow(ax / 0.03, 2.0) - pow((p.y - uMouth.x) / 0.016, 2.0)) * (1.0 - lipM);
  base *= 1.0 - peri * 0.12 * mel;
  // lips: the vermilion, with a lighter roll at the border
  vec3 lip = uLip * (1.0 + (vnoise(q * 0.9) - 0.5) * 0.12);
  lip *= mix(1.0, 0.82, smoothstep(uMouth.x + 0.002, uMouth.x - 0.001, p.y) * smoothstep(uMouth.x - 0.006, uMouth.x - 0.002, p.y)); // shade at the parting
  lip = mix(lip, lip * 0.78, smoothstep(uMouth.y - 0.002, uMouth.y - 0.01, p.z)); // inner lip darker
  base = mix(base, lip, lipM);
  base = mix(base, base * 1.04 + 0.004, border * (1.0 - lipM) * 0.5);
  // freckles and moles
  vec2 fr = cell(q * 0.55 + 5.0);
  float fk = (1.0 - smoothstep(0.08, 0.3, fr.x)) * step(0.55, fr.y) * uP2.x * (0.4 + cheeks + noseR) * smoothstep(-0.02, 0.01, p.z);
  base *= 1.0 - fk * 0.28;
  vec2 ml = cell(q * 0.09 + 9.0);
  base *= 1.0 - (1.0 - smoothstep(0.03, 0.08, ml.x)) * step(0.93, ml.y) * 0.45 * (1.0 - lipM);
  // age spots
  vec2 as = cell(q * 0.12 + 2.0);
  base *= 1.0 - age * age * (1.0 - smoothstep(0.1, 0.4, as.x)) * step(0.7, as.y) * 0.16 * smoothstep(0.0, 0.03, fy);
  // the scalp under the hair: hair-coloured, follicle-dense
  float hc = hairCover(p);
  float edge = smoothstep(0.0, 0.8, hc);
  vec3 scalp = mix(base, uHair * 0.8, (0.5 + 0.5 * smoothstep(0.25, 0.75, vnoise(vec3(q.x * 2.2, q.y * 0.35, q.z * 2.2)))) * mix(0.55, 1.0, edge));
  base = mix(base, scalp, hc);
  // stubble / beard shadow: follicles plus a blue-grey cast
  float br = beardRegion(p) * (1.0 - lipM) * (1.0 - hc * 0.5);
  // style: 0 full, 1 goatee (chin, soul patch, moustache), 2 moustache only
  float aroundMouth = exp(-pow(ax / 0.019, 2.0)) * smoothstep(uMouth.x - 0.05, uMouth.x - 0.03, p.y);
  float mustM = step(uMouth.x + 0.002, p.y) * smoothstep(0.03, 0.022, ax);
  float styleM = uP3.y < 0.5 ? 1.0 : uP3.y < 1.5 ? max(aroundMouth, mustM) : mustM;
  vec2 fc = cell(q * 1.6 + 11.0);
  float dots = (1.0 - smoothstep(0.0, 0.32, fc.x)) * step(0.3, fc.y);
  vec3 hairDark = uHair * 0.6 + vec3(0.004);
  float stub = uP1.z * br;
  base = mix(base, base * mix(vec3(0.84, 0.85, 0.88), vec3(0.92), mel), clamp(stub * 0.6, 0.0, 1.0)); // shadow under the skin
  base = mix(base, hairDark, clamp(stub * (dots * 0.22 + 0.08) + uP1.w * br * styleM * (0.55 + 0.45 * dots), 0.0, 0.95)); // fine, low-contrast dots: a dotted upper lip reads as dirt
  // eyebrows: strands along the hair direction
  vec2 bd; float bm = browMask(p, bd);
  vec2 bp = vec2(dot(p.xy, vec2(bd.y, -bd.x)), dot(p.xy, bd)) * 1000.0; // across, along (mm)
  vec2 sc1 = cell(vec3(bp.x * 3.2, bp.y * 0.42, 1.0)), sc2 = cell(vec3(bp.x * 3.2 + 1.7, bp.y * 0.42 + 0.5, 4.0));
  float strand = max(1.0 - smoothstep(0.08, 0.3, sc1.x), (1.0 - smoothstep(0.08, 0.3, sc2.x)) * 0.8);
  base = mix(base, base * 0.9, bm * 0.5);                      // the skin under the brow is a touch darker
  base = mix(base, uBrowC, clamp(bm * (0.6 + 0.4 * strand), 0.0, 1.0));
  // scars are paler and pinker
  float sd = scarD(p);
  base = mix(base, base * vec3(1.12, 0.98, 0.96) + 0.02, exp(-sd * sd / 0.0000025) * 0.7);
  // concha / ear canal darkness and nostril shadows are left to the cavity map
  oAlb = vec4(base, 1.0);
  // ---------------- normal (tangent space from the 3D height gradient)
  float e = 0.00009;
  vec3 T = normalize(vT), B = normalize(vB);
  float h0 = height(p, lipM), hu = height(p + T * e, lipM), hv = height(p + B * e, lipM);
  float k = 1.0 / (e * 1000.0);
  vec3 nt = normalize(vec3(-(hu - h0) * k, -(hv - h0) * k, 1.0));
  oNrm = vec4(nt * 0.5 + 0.5, 1.0);
  // ---------------- pack: R cavity/AO, G roughness, B specular
  float tz = (exp(-pow(ax / 0.03, 2.0) - pow((fy - 0.04) / 0.02, 2.0)) + exp(-pow(ax / 0.012, 2.0) - pow((p.y - uNose.y + 0.01) / 0.025, 2.0)) * 1.2 + 0.6 * chin) * uP2.z;
  float rough = 0.6 - 0.1 * clamp(tz, 0.0, 1.0) + 0.05 * cheeks + 0.08 * hc + 0.05 * br;
  rough = mix(rough, 0.5, lipM);
  rough += (fbm(p * 300.0) - 0.5) * 0.08 - h0 * 0.6;
  float cav = clamp(vAO, 0.0, 1.0) * (1.0 + clamp(h0 * 3.0, -0.35, 0.0));
  float spec = mix(0.42, 0.46, lipM) * (1.0 - 0.4 * hc) * (1.0 - 0.25 * vEar);
  oPack = vec4(cav, clamp(rough, 0.2, 0.85), spec, 1.0);
}`;

const DILATE_FS = /* glsl */ `
precision highp float;
uniform sampler2D tSrc; uniform vec2 uTexel; varying vec2 vUv;
void main(){
  vec4 c = texture2D(tSrc, vUv);
  if (c.a > 0.5) { gl_FragColor = c; return; }
  vec4 acc = vec4(0.0);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec4 s = texture2D(tSrc, vUv + vec2(float(x), float(y)) * uTexel); if (s.a > 0.5) acc += vec4(s.rgb, 1.0); }
  gl_FragColor = acc.a > 0.0 ? vec4(acc.rgb / acc.a, 1.0) : vec4(0.0);
}`;

// ---------------------------------------------------------------------------------------------------------------
// per-vertex cavity (ambient occlusion from the sculpt) and tangents for the bake
function vertexExtras(H) {
  const g = H.geo, pos = g.attributes.position.array, nrm = g.attributes.normal.array, uv = g.attributes.uv.array, idx = g.index.array, N = H.N;
  const T = new Float32Array(N * 3), B = new Float32Array(N * 3), AO = new Float32Array(N * 2);
  for (let k = 0; k < idx.length; k += 3) {
    const a = idx[k], b = idx[k + 1], c = idx[k + 2];
    const e1x = pos[b * 3] - pos[a * 3], e1y = pos[b * 3 + 1] - pos[a * 3 + 1], e1z = pos[b * 3 + 2] - pos[a * 3 + 2];
    const e2x = pos[c * 3] - pos[a * 3], e2y = pos[c * 3 + 1] - pos[a * 3 + 1], e2z = pos[c * 3 + 2] - pos[a * 3 + 2];
    const du1 = uv[b * 2] - uv[a * 2], dv1 = uv[b * 2 + 1] - uv[a * 2 + 1], du2 = uv[c * 2] - uv[a * 2], dv2 = uv[c * 2 + 1] - uv[a * 2 + 1];
    const det = du1 * dv2 - du2 * dv1; if (Math.abs(det) < 1e-12) continue; const r = 1 / det;
    const tx = (e1x * dv2 - e2x * dv1) * r, ty = (e1y * dv2 - e2y * dv1) * r, tz = (e1z * dv2 - e2z * dv1) * r;
    const bx = (e2x * du1 - e1x * du2) * r, by = (e2y * du1 - e1y * du2) * r, bz = (e2z * du1 - e1z * du2) * r;
    for (const v of [a, b, c]) { T[v * 3] += tx; T[v * 3 + 1] += ty; T[v * 3 + 2] += tz; B[v * 3] += bx; B[v * 3 + 1] += by; B[v * 3 + 2] += bz; }
  }
  // Gram-Schmidt against the normal
  for (let v = 0; v < N; v++) {
    const nx = nrm[v * 3], ny = nrm[v * 3 + 1], nz = nrm[v * 3 + 2];
    let tx = T[v * 3], ty = T[v * 3 + 1], tz = T[v * 3 + 2]; const d = tx * nx + ty * ny + tz * nz; tx -= nx * d; ty -= ny * d; tz -= nz * d; const l = Math.hypot(tx, ty, tz) || 1; T[v * 3] = tx / l; T[v * 3 + 1] = ty / l; T[v * 3 + 2] = tz / l;
    let bx = B[v * 3], by = B[v * 3 + 1], bz = B[v * 3 + 2]; const d2 = bx * nx + by * ny + bz * nz; bx -= nx * d2; by -= ny * d2; bz -= nz * d2; const l2 = Math.hypot(bx, by, bz) || 1; B[v * 3] = bx / l2; B[v * 3 + 1] = by / l2; B[v * 3 + 2] = bz / l2;
  }
  // cavity: how much the sculpt (and the ears) close over each skin vertex
  const clay = H.T.clay, sk = H.seg.ears[1];
  for (let v = 0; v < sk; v++) {
    const px = pos[v * 3], py = pos[v * 3 + 1], pz = pos[v * 3 + 2], nx = nrm[v * 3], ny = nrm[v * 3 + 1], nz = nrm[v * 3 + 2];
    let occ = 0, w = 1;
    if (v < H.nSkin) for (let i = 1; i <= 5; i++) { const hh = 0.0018 * i * i * 0.6; occ += w * Math.max(0, hh - clay.d(px + nx * hh, py + ny * hh, pz + nz * hh)) / hh; w *= 0.7; }
    else if (H.tag[v] === 5) occ = 0.1; else occ = 0.9; // ear relief is shaded by its normals; margins and inner lips are tucked away
    AO[v * 2] = Math.max(0.38, 1 - occ * 0.45); // the sculpt's own shading carries the depth; a strong baked cavity made sunken, bruised sockets
  }
  return { T, B, AO };
}

let FSQ = null;
function quad() { if (!FSQ) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2)); FSQ = new THREE.Mesh(g, null); FSQ.frustumCulled = false; } return FSQ; }

// ---------------------------------------------------------------------------------------------------------------
// Bake the three skin maps for a hero. S: shading parameters from heroparams (colours in sRGB hex). The maps live only
// on the GPU, so each bake is remembered and redrawn into the same targets if the browser loses the graphics context
// (rebakeSkins, from gfxreset.js). into: the targets of an earlier bake, to redraw.
const BAKES = [];
export function rebakeSkins(renderer) {
  for (let i = BAKES.length - 1; i >= 0; i--) { const b = BAKES[i]; if (b.targets.some((t) => t._gone)) { BAKES.splice(i, 1); continue; } bakeSkin(renderer, b.H, b.S, b.size, b.targets); }
}
export function bakeSkin(renderer, H, S, size = 1024, into = null) {
  const ex = vertexExtras(H);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', H.geo.attributes.position); g.setAttribute('normal', H.geo.attributes.normal); g.setAttribute('uv', H.geo.attributes.uv);
  g.setAttribute('aMask', H.geo.attributes.aMask);
  g.setAttribute('aT', new THREE.BufferAttribute(ex.T, 3)); g.setAttribute('aB', new THREE.BufferAttribute(ex.B, 3)); g.setAttribute('aAO', new THREE.BufferAttribute(ex.AO, 2));
  // skin group only, minus the lid margins and inner lips (they share uvs with their edges)
  const grp = H.geo.groups.find((q) => q.materialIndex === GRP.SKIN), all = H.geo.index.array, keep = [];
  for (let k = grp.start; k < grp.start + grp.count; k += 3) { const a = all[k], b = all[k + 1], c = all[k + 2]; if (a >= H.seg.strips[0] && a < H.seg.strips[1] || b >= H.seg.strips[0] && b < H.seg.strips[1] || c >= H.seg.strips[0] && c < H.seg.strips[1]) continue; keep.push(a, b, c); }
  g.setIndex(keep);
  const lin = (hex) => new THREE.Color().setHex(hex); // ColorManagement converts sRGB hex to linear
  const L = H.L;
  const u = {
    uSkin: { value: lin(S.skin) }, uLip: { value: lin(S.lip) }, uHair: { value: lin(S.hair) }, uBrowC: { value: lin(S.brow) },
    uEye: { value: new THREE.Vector3(...L.eye) }, uNose: { value: new THREE.Vector3(...L.noseTip) }, uSeedV: { value: new THREE.Vector3(S.seed * 13.1, S.seed * 7.3, S.seed * 3.7) },
    uMouth: { value: new THREE.Vector4(L.mouthY, L.mouthZ, L.mouthW / 2, S.lipU ?? 1) },
    uP1: { value: new THREE.Vector4(S.age01, S.red, S.stubble, S.beard) }, uP2: { value: new THREE.Vector4(S.freckle, S.male, S.oily, S.melanin) },
    uHL: { value: new THREE.Vector4(S.hlFront, S.hlTemple, S.shaved || 0, S.bald) }, uBrow: { value: new THREE.Vector4(S.browThick, S.browArch, S.browY, S.browLen) },
    uP3: { value: new THREE.Vector4(S.moustache, S.goatee, 0, S.lipLines) },
    uScar: { value: [0, 1, 2].map((i) => { const s = (S.scars || [])[i]; return s ? new THREE.Vector4(s[0], s[1], s[2], s[3]) : new THREE.Vector4(); }) }, uScarN: { value: (S.scars || []).length },
  };
  const mat = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: BAKE_VS, fragmentShader: BAKE_FS, uniforms: u, side: THREE.DoubleSide, depthTest: false, depthWrite: false });
  const rt = new THREE.WebGLRenderTarget(size, size, { count: 3, type: THREE.UnsignedByteType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: false });
  const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false;
  const scene = new THREE.Scene(); scene.add(mesh);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const prevRT = renderer.getRenderTarget(), prevClear = renderer.getClearColor(new THREE.Color()), prevA = renderer.getClearAlpha(), prevAuto = renderer.autoClear;
  renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.autoClear = true; renderer.clear(); renderer.render(scene, cam);
  // dilate each map into its gutters, then copy into mipmapped textures
  const dil = new THREE.ShaderMaterial({ vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: DILATE_FS, uniforms: { tSrc: { value: null }, uTexel: { value: new THREE.Vector2(1 / size, 1 / size) } }, depthTest: false, depthWrite: false });
  const q = quad(); q.material = dil; const qs = new THREE.Scene(); qs.add(q);
  const mk = (srgb) => new THREE.WebGLRenderTarget(size, size, { type: THREE.UnsignedByteType, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: true, colorSpace: srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace, anisotropy: 4 });
  const tmpA = new THREE.WebGLRenderTarget(size, size, { type: THREE.UnsignedByteType, depthBuffer: false }), tmpB = tmpA.clone();
  const out = [];
  for (let m = 0; m < 3; m++) {
    const final = into ? into[m] : mk(m === 0), passes = 7; let src = rt.textures[m];
    for (let i = 0; i < passes; i++) { const dst = i === passes - 1 ? final : i % 2 ? tmpB : tmpA; dil.uniforms.tSrc.value = src; renderer.setRenderTarget(dst); renderer.render(qs, cam); src = dst.texture; }
    out.push(final);
  }
  renderer.setRenderTarget(prevRT); renderer.setClearColor(prevClear, prevA); renderer.autoClear = prevAuto;
  rt.dispose(); tmpA.dispose(); tmpB.dispose(); mat.dispose(); dil.dispose(); g.dispose();
  if (!into) { for (const t of out) { const d = t.dispose.bind(t); t.dispose = () => { t._gone = true; d(); }; } BAKES.push({ H, S, size, targets: out }); }
  const [alb, nrm, pack] = out.map((r) => r.texture);
  alb.colorSpace = THREE.SRGBColorSpace;
  return { alb, nrm, pack, targets: out, bytes: size * size * 4 * 3 * 1.33 };
}

// ---------------------------------------------------------------------------------------------------------------
// small painted textures, shared by every hero
const CACHE = {};
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
function rnd(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 100000) / 100000; }; }

// iris: radial fibres, crypts, a darker limbal ring and collarette; colour is applied in the shader (this is greyscale
// detail in R, pigment variation in G, and a mask in B)
export function irisTexture() {
  if (CACHE.iris) return CACHE.iris;
  const S = 512, [c, x] = canvas(S, S), R = rnd(7), cx = S / 2;
  const img = x.createImageData(S, S), d = img.data;
  const fib = new Float32Array(720); for (let i = 0; i < 720; i++) fib[i] = R();
  for (let y = 0; y < S; y++) for (let X = 0; X < S; X++) {
    const dx = (X - cx) / cx, dy = (y - cx) / cx, r = Math.hypot(dx, dy), a = (Math.atan2(dy, dx) / (Math.PI * 2) + 1) % 1;
    const fi = Math.floor(a * 720), ff = a * 720 - fi, f = fib[fi] * (1 - ff) + fib[(fi + 1) % 720] * ff;
    const fi2 = Math.floor(a * 180), f2 = fib[(fi2 * 7) % 720];
    let v = 0.55 + 0.25 * (f - 0.5) + 0.15 * (f2 - 0.5) * Math.sin(r * 30 + f * 6);
    const collar = Math.exp(-((r - 0.42) ** 2) / 0.004); v += 0.18 * collar * (0.6 + 0.4 * Math.sin(a * 60 + f * 3));
    const crypt = Math.max(0, Math.sin(a * 40 + f2 * 4) * Math.sin(r * 18 + f * 3)) ** 6; v -= 0.18 * crypt * (r > 0.45 && r < 0.85 ? 1 : 0);
    const limbal = Math.exp(-((r - 0.97) ** 2) / 0.0035);
    v *= 1 - 0.6 * limbal;
    const pig = 0.5 + 0.5 * Math.sin(r * 9 + f * 2) * (r < 0.45 ? 1 : 0.3);
    const o = (y * S + X) * 4; d[o] = Math.max(0, Math.min(255, v * 255)); d[o + 1] = pig * 255; d[o + 2] = (r < 1 ? 255 : 0) * Math.min(1, (1.0 - r) * 30 + 0.0); d[o + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; t.anisotropy = 4; CACHE.iris = t; return t;
}
// sclera: off-white with faint veins converging on the cornea from the corners
export function scleraTexture() {
  if (CACHE.sclera) return CACHE.sclera;
  const W = 512, Hh = 256, [c, x] = canvas(W, Hh), R = rnd(19);
  // equirectangular around the eye's forward axis: u = azimuth, v = angle from the cornea (0) to the back (1)
  const g = x.createLinearGradient(0, 0, 0, Hh); g.addColorStop(0, '#f2eee8'); g.addColorStop(0.35, '#ece4dc'); g.addColorStop(0.7, '#e2d2c8'); g.addColorStop(1, '#d6c0b4');
  x.fillStyle = g; x.fillRect(0, 0, W, Hh);
  x.lineCap = 'round';
  for (let i = 0; i < 70; i++) {
    let u = R() * W, v = Hh * (0.75 + R() * 0.25), a = -Math.PI / 2 + (R() - 0.5) * 0.6;
    const side = Math.abs(((u / W) % 0.5) - 0.25) < 0.17 ? 1 : 0.35; // more veins in the corners
    x.strokeStyle = `rgba(${170 + R() * 40},${40 + R() * 30},${40 + R() * 25},${(0.12 + R() * 0.28) * side})`;
    let w = 1.2 + R() * 1.6;
    for (let s = 0; s < 14; s++) {
      x.lineWidth = w; x.beginPath(); x.moveTo(u, v);
      a += (R() - 0.5) * 0.7; const l = 6 + R() * 10; u += Math.cos(a) * l * 0.6; v += Math.sin(a) * l;
      x.lineTo(u, v); x.stroke(); w *= 0.86; if (v < Hh * 0.2) break;
      if (R() < 0.18) { x.save(); x.lineWidth = w * 0.6; x.beginPath(); x.moveTo(u, v); x.lineTo(u + (R() - 0.5) * 30, v - R() * 22); x.stroke(); x.restore(); }
    }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.flipY = false; CACHE.sclera = t; return t;
}
// lashes: tapered curved hairs on transparent (upper in v 0..0.5, lower in 0.5..1); alpha in A
export function lashTexture() {
  if (CACHE.lash) return CACHE.lash;
  const W = 512, Hh = 128, [c, x] = canvas(W, Hh), R = rnd(23);
  x.clearRect(0, 0, W, Hh); x.lineCap = 'round';
  for (const half of [0, 1]) {
    const y0 = half * Hh / 2, h = Hh / 2;
    // lashes grow in little clumps whose tips meet
    const clumps = half ? 16 : 58;
    for (let k = 0; k < clumps; k++) {
      const cu = (k + 0.5) / clumps * W + (R() - 0.5) * 6, n = half ? 2 + (R() * 2 | 0) : 3 + (R() * 3 | 0), len = h * (half ? 0.45 + R() * 0.35 : 0.7 + R() * 0.3), tipX = cu + (R() - 0.5) * 6;
      for (let i = 0; i < n; i++) {
        const u0 = cu + (R() - 0.5) * (W / clumps) * 1.6, bend = (R() - 0.3) * 4;
        x.globalAlpha = half ? 0.45 + R() * 0.3 : 0.85 + R() * 0.15;
        const segs = 8;
        for (let s = 0; s < segs; s++) {
          const t0 = s / segs, t1 = (s + 1) / segs, f0 = t0 * t0, f1 = t1 * t1;
          x.strokeStyle = `rgba(14,10,8,${Math.min(1, (1 - t0) * 2.2)})`;
          x.lineWidth = (half ? 1.5 : 2.8) * (1 - 0.75 * t0) + 0.35;
          x.beginPath(); x.moveTo(u0 + (tipX - u0) * f0 + bend * t0, y0 + 1 + t0 * len); x.lineTo(u0 + (tipX - u0) * f1 + bend * t1, y0 + 1 + t1 * len); x.stroke();
        }
      }
    }
  }
  x.globalAlpha = 1;
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.anisotropy = 4; t.flipY = false; CACHE.lash = t; return t;
}
// hair strands for cards: many fine tapered strands in clumps. RGB = per-strand shade (grey, multiplied by the hair
// colour), A = coverage. u runs across the card, v from root (0) to tip (1).
export function hairTexture(kind = 'straight') {
  const key = 'hair_' + kind; if (CACHE[key]) return CACHE[key];
  const W = 512, Hh = 512, [c, x] = canvas(W, Hh), R = rnd(kind === 'curly' ? 41 : kind === 'coarse' ? 43 : 31);
  x.clearRect(0, 0, W, Hh); x.lineCap = 'round';
  const curly = kind === 'curly', coarse = kind === 'coarse';
  const clumps = curly ? 30 : 34;
  // a dark under-coat so the card reads as a lock, not a comb
  for (let i = 0; i < 260; i++) { const u0 = R() * W; x.strokeStyle = `rgba(60,60,60,${0.25 + R() * 0.25})`; x.lineWidth = 3 + R() * 3; x.beginPath(); x.moveTo(u0, 0); x.lineTo(u0 + (R() - 0.5) * 20, Hh * (0.55 + R() * 0.4)); x.stroke(); }
  for (let k = 0; k < clumps; k++) {
    const cu = (k + 0.5) / clumps * W + (R() - 0.5) * 8, n = curly ? 30 : 46;
    for (let i = 0; i < n; i++) {
      const u0 = cu + (R() - 0.5) * (W / clumps) * 1.4, len = Hh * (0.6 + R() * 0.4), shade = 0.45 + R() * 0.55;
      const w0 = (coarse ? 2.2 : curly ? 2.0 : 1.3) * (0.6 + R() * 0.6);
      const amp = curly ? 6 + R() * 6 : 1.5 + R() * 2.5, freq = curly ? 0.05 + R() * 0.03 : 0.008 + R() * 0.01, ph = R() * 6;
      const segs = 24; let px = u0, py = 0;
      for (let s = 1; s <= segs; s++) {
        const t = s / segs, y = t * len, xx = u0 + Math.sin(y * freq * 6.28 + ph) * amp * (curly ? 1 : t) + (cu - u0) * t * 0.35;
        const a = Math.min(1, (1 - t) * 3) * (0.75 + 0.25 * shade);
        x.strokeStyle = `rgba(${Math.round(255 * shade)},${Math.round(255 * shade)},${Math.round(255 * shade)},${a})`; x.lineWidth = w0 * (1 - 0.7 * t);
        x.beginPath(); x.moveTo(px, py); x.lineTo(xx, y); x.stroke(); px = xx; py = y;
      }
    }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.anisotropy = 8; t.flipY = false; CACHE[key] = t; return t;
}
// fine tapered hairs for brows / beard cards (same channel layout as hairTexture)
export function fineHairTexture() {
  if (CACHE.fine) return CACHE.fine;
  const W = 256, Hh = 256, [c, x] = canvas(W, Hh), R = rnd(57); x.lineCap = 'round';
  for (let i = 0; i < 90; i++) {
    const u0 = R() * W, len = Hh * (0.45 + R() * 0.55), sh = 0.5 + R() * 0.5, bend = (R() - 0.5) * 30;
    for (let s = 0; s < 10; s++) { const t0 = s / 10, t1 = (s + 1) / 10; x.strokeStyle = `rgba(${255 * sh | 0},${255 * sh | 0},${255 * sh | 0},${Math.min(1, (1 - t0) * 2.5)})`; x.lineWidth = 3.2 * (1 - t0) + 0.6; x.beginPath(); x.moveTo(u0 + bend * t0 * t0, t0 * len); x.lineTo(u0 + bend * t1 * t1, t1 * len); x.stroke(); }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.anisotropy = 4; t.flipY = false; CACHE.fine = t; return t;
}
export { NOISE };
