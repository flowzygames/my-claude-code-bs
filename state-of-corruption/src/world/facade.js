// Facade and ground shaders.
// Buildings are still a handful of quads each, but their walls are drawn by a shader that cuts recessed windows into a
// textured wall, puts a parallax "room" behind every pane (interior mapping), lights rooms individually at night and
// reflects the sky and a fake skyline in the glass. Shop fronts and curtain walls are variants of the same shader.
import * as THREE from 'three';

// uniforms shared by every patched material; updateCityLighting() drives them
export const FX = {
  uNight: { value: 0 }, uDayK: { value: 1 }, uWet: { value: 0 },
  uSkyH: { value: new THREE.Color(0.62, 0.72, 0.82) }, uSkyZ: { value: new THREE.Color(0.22, 0.42, 0.78) },
  uNoise: { value: null },
  uDark: { value: new THREE.Vector4(0, 0, -1, -1) }, // blackout rectangle x0,z0,x1,z1: windows inside it stay dark (game/eventfx.js power cuts)
  // openings into the interiors loaded in place (world/inworld.js): boxes x0,z0,x1,z1 / y0,y1 where facade fragments are not
  // drawn, so the real room shows through its own shop window or doorway instead of the painted one
  uHoleA: { value: Array.from({ length: 16 }, () => new THREE.Vector4(0, 0, -1, -1)) }, uHoleB: { value: Array.from({ length: 16 }, () => new THREE.Vector4(0, -1, 0, 0)) }, uHoleN: { value: 0 },
  // the floors of those interiors (x0,z0,x1,z1): the block's ground slab at kerb height is not drawn over them, so the room's
  // own floor (at street level 0, under the slab) shows
  uCutA: { value: Array.from({ length: 24 }, () => new THREE.Vector4(0, 0, -1, -1)) }, uCutN: { value: 0 },
};
// the ground slab of a block sits at kerb height (map.js CURB); a fragment of it inside a loaded room's floor is dropped
const CUT_GLSL = 'uniform vec4 uCutA[24]; uniform int uCutN;\nbool gCut(vec3 w) { if (abs(w.y - 0.15) > 0.004) return false; for (int i = 0; i < 24; i++) { if (i >= uCutN) break; vec4 a = uCutA[i]; if (w.x > a.x && w.x < a.z && w.z > a.y && w.z < a.w) return true; } return false; }';
// the same for a plain material used for block slabs (concrete)
export function floorCut(mat, key) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uCutA = FX.uCutA; sh.uniforms.uCutN = FX.uCutN;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCW;\n' + CUT_GLSL).replace('#include <color_fragment>', '#include <color_fragment>\nif (uCutN > 0 && gCut(vCW)) discard;');
  };
  mat.customProgramCacheKey = () => 'cut' + key;
  return mat;
}

// Business kinds a shop bay can show through its windows (index = value packed into the aux attribute, see city.js shopfront()).
export const SHOP_KINDS = ['store', 'diner', 'cafe', 'jeweller', 'pawn', 'tattoo', 'laundromat', 'liquor', 'bodega', 'gunshop', 'clothes', 'bar', 'barber', 'pharmacy', 'electronics', 'restaurant', 'books', 'florist', 'gym', 'arcade', 'office', 'lobby', 'hardware', 'salon'];
export const SHOP_KIND = {}; SHOP_KINDS.forEach((k, i) => { SHOP_KIND[k] = i; });

// The room behind a shop window. Each kind gets its own walls, floor, ceiling fixtures and a few parallax layers
// (counters, booths, display cases, racks, machines, people) at fixed depths behind the glass.
const SHOP_GLSL = /* glsl */`
const float DEC_A[24] = float[24](1.0, 0.0, 15.0, 0.0, 10.0, 11.0, 12.0, 8.0, 9.0, -1.0, 4.0, 3.0, 13.0, 14.0, 6.0, 7.0, 6.0, 0.0, 0.0, 0.0, 2.0, 0.0, 4.0, 0.0);
const float DEC_B[24] = float[24](2.0, 7.0, 0.0, -1.0, 0.0, 0.0, 1.0, 9.0, 1.0, -1.0, 5.0, 8.0, 0.0, 1.0, 5.0, 0.0, 4.0, 6.0, 6.0, 6.0, 0.0, -1.0, 5.0, 6.0);
float fcR(vec2 p, vec2 a, vec2 b) { return step(a.x, p.x) * step(p.x, b.x) * step(a.y, p.y) * step(p.y, b.y); }
vec3 fcPal(float h) { return 0.5 + 0.5 * cos(6.2832 * (h + vec3(0.0, 0.33, 0.67))); }
// standing figure with its feet at the origin: 2 skin, 1 top, 0.5 legs, 0 none
float fcFig(vec2 p, float hh) {
  vec2 u = p * (1.72 / hh);
  vec2 hd = (u - vec2(0.0, 1.6)) * vec2(1.0, 0.85);
  if (dot(hd, hd) < 0.0118) return 2.0;
  if (abs(u.x) < 0.05 && u.y > 1.42 && u.y < 1.53) return 2.0;
  float sw = 0.21 - max(u.y - 1.32, 0.0) * 1.5;
  if (u.y > 0.8 && u.y < 1.46 && abs(u.x) < sw) return 1.0;
  if (u.y > 0.84 && u.y < 1.36 && abs(abs(u.x) - 0.24) < 0.05) return 2.0 - step(1.0, u.y) ;
  if (u.y > 0.0 && u.y <= 0.82 && abs(abs(u.x) - 0.09) < 0.07) return 0.5;
  return 0.0;
}
vec3 fcFigCol(float f, float h) {
  if (f > 1.5) return mix(vec3(0.80, 0.58, 0.44), vec3(0.30, 0.19, 0.13), fh(vec2(h, 7.0)));
  if (f > 0.75) return mix(vec3(0.10, 0.10, 0.11), fcPal(h) * 0.5 + 0.08, step(0.35, fh(vec2(h, 3.0))));
  return mix(vec3(0.09, 0.11, 0.17), vec3(0.34, 0.29, 0.21), step(0.6, fh(vec2(h, 5.0))));
}
// packed shelves: rows rh high between y0 and y1, items iw wide, sat = colourfulness. a: 1 goods, 0.5 shelf lip
vec4 fcGoods(vec2 p, vec2 id, float iw, float rh, float y0, float y1, float sat) {
  if (p.y < y0 || p.y > y1) return vec4(0.0);
  float r = floor((p.y - y0) / rh), fy = fract((p.y - y0) / rh);
  if (fy < 0.08) return vec4(0.5, 0.5, 0.48, 0.5);
  float c = floor(p.x / iw), fx = fract(p.x / iw);
  float hg = 0.5 + 0.42 * fh(vec2(floor(c / 3.0), r) + id);
  if (fy > 0.08 + hg * 0.9 || fx < 0.1) return vec4(0.0);
  vec3 col = mix(vec3(0.72), fcPal(fh(vec2(floor(c / 3.0), r) + id * 1.3)), sat);
  col *= 0.72 + 0.28 * fh(vec2(c, r + 9.0));
  if (abs(fy - 0.08 - hg * 0.45) < hg * 0.12) col = mix(col, vec3(0.92), 0.5);
  return vec4(col, 1.0);
}
vec4 fcBottles(vec2 p, vec2 id, float y0, float y1) {
  if (p.y < y0 || p.y > y1) return vec4(0.0);
  float rh = 0.42, r = floor((p.y - y0) / rh), fy = (p.y - y0) - r * rh;
  if (fy < 0.035) return vec4(0.42, 0.34, 0.25, 0.5);
  float c = floor(p.x / 0.1), fx = fract(p.x / 0.1) - 0.5;
  float hh = 0.22 + 0.11 * fh(vec2(floor(c / 2.0), r) + id);
  float body = step(abs(fx), 0.36) * step(fy, 0.035 + hh * 0.66), neck = step(abs(fx), 0.12) * step(fy, 0.035 + hh);
  if (body + neck < 0.5) return vec4(0.0);
  float k = fh(vec2(floor(c / 2.0), r) + id + 3.0);
  vec3 col = k < 0.35 ? vec3(0.55, 0.28, 0.06) : k < 0.6 ? vec3(0.10, 0.32, 0.13) : k < 0.85 ? vec3(0.72, 0.78, 0.8) : vec3(0.18, 0.26, 0.58);
  col *= 0.8 + 0.8 * step(0.18, fx) * step(fx, 0.28);
  if (body > 0.5 && abs(fy - 0.035 - hh * 0.34) < hh * 0.12) col = mix(col, vec3(0.9, 0.84, 0.68), 0.75);
  return vec4(col, 1.0);
}
vec4 fcBooks(vec2 p, vec2 id, float y0, float y1) {
  if (p.y < y0 || p.y > y1) return vec4(0.0);
  float rh = 0.38, r = floor((p.y - y0) / rh), fy = (p.y - y0) - r * rh;
  if (fy < 0.03) return vec4(0.36, 0.24, 0.15, 0.5);
  float c = floor(p.x / 0.045 + fh(vec2(r, 3.0)) * 7.0), fx = fract(p.x / 0.045);
  float hh = 0.2 + 0.11 * fh(vec2(c, r) + id);
  if (fy > 0.03 + hh || fx < 0.08) return vec4(0.0);
  vec3 col = mix(vec3(0.5, 0.42, 0.32), fcPal(fh(vec2(c, r + 1.0) + id)) * 0.7, 0.6) * (0.65 + 0.35 * fh(vec2(c, r + 5.0)));
  if (abs(fy - 0.03 - hh * 0.75) < 0.012) col *= 1.6;
  return vec4(col, 1.0);
}
#define LAY(D_) (q + rd.xy / rd.z * (D_))
#define FCLIT(A_, D_) ((A_) * (uDayK * 0.26 * (1.0 - 0.45 * (D_) / room.z) + on * lamp * (0.94 - 0.34 * (D_) / room.z)))
#define PUT(D_, A_, E_) { col = FCLIT(A_, D_) + (E_); zc = (D_); }
#define PERSON(D_, X_, H_, S_) if ((D_) < zc) { vec2 lp_ = LAY(D_); float f_ = fcFig(vec2(lp_.x - (X_), lp_.y), H_); if (f_ > 0.0) PUT(D_, fcFigCol(f_, S_), vec3(0.0)) }
#define SEATED(D_, X_, S_) if ((D_) < zc) { vec2 lp_ = LAY(D_); float f_ = fcFig(vec2(lp_.x - (X_), lp_.y + 0.42), 1.7); if (f_ > 0.75 && lp_.y > 0.5) PUT(D_, fcFigCol(f_, S_), vec3(0.0)) }

vec3 fcShop(vec2 q, vec3 rd, vec3 room, float kind, vec2 id, float on) {
  float h1 = fh(id + 4.4), h2 = fh(id + 8.8), h3 = fh(id + 13.7);
  vec3 ro = vec3(q, 0.0); rd.xy += vec2(0.0001);
  vec3 tm = (step(vec3(0.0), rd) * room - ro) / rd;
  float t = min(tm.x, min(tm.y, tm.z));
  vec3 hp = ro + rd * t;
  float face = (tm.z <= tm.x && tm.z <= tm.y) ? 0.0 : (tm.y <= tm.x ? (rd.y > 0.0 ? 2.0 : 1.0) : 3.0);
  vec2 wp = face > 2.5 ? vec2(hp.z, hp.y) : hp.xy;
  float W = room.x, D = room.z, Hr = room.y;
  // ---- the look of the place: walls, light, floor (0 tile, 1 checker, 2 wood, 3 dark, 4 concrete, 5 carpet), ceiling (0 panels, 1 spots, 2 dark)
  vec3 wc = vec3(0.74, 0.72, 0.66), lamp = vec3(1.0, 0.93, 0.8), fc = vec3(0.6);
  float fl = 0.0, ce = 0.0;
  if (kind < 0.5) { wc = vec3(0.86, 0.87, 0.85); lamp = vec3(1.05, 1.1, 1.15); }
  else if (kind < 1.5) { wc = vec3(0.86, 0.80, 0.64); lamp = vec3(1.15, 0.95, 0.72); fl = 1.0; ce = 2.0; }
  else if (kind < 2.5) { wc = mix(vec3(0.52, 0.38, 0.26), vec3(0.78, 0.74, 0.66), step(0.5, h2)); lamp = vec3(1.2, 0.9, 0.6); fl = 2.0; ce = 2.0; }
  else if (kind < 3.5) { wc = mix(vec3(0.16, 0.13, 0.2), vec3(0.12, 0.16, 0.2), h2); lamp = vec3(1.25, 1.15, 1.0); fl = 5.0; fc = vec3(0.18, 0.12, 0.14); ce = 1.0; }
  else if (kind < 4.5) { wc = vec3(0.62, 0.6, 0.48); lamp = vec3(0.95, 1.05, 0.95); fl = 4.0; }
  else if (kind < 5.5) { wc = vec3(0.12, 0.1, 0.11); lamp = vec3(1.3, 0.5, 0.7); fl = 1.0; ce = 2.0; }
  else if (kind < 6.5) { wc = vec3(0.78, 0.86, 0.92); lamp = vec3(1.0, 1.12, 1.25); }
  else if (kind < 7.5) { wc = vec3(0.55, 0.5, 0.42); lamp = vec3(1.1, 1.02, 0.9); }
  else if (kind < 8.5) { wc = vec3(0.78, 0.74, 0.58); lamp = vec3(1.1, 1.08, 0.95); }
  else if (kind < 9.5) { wc = vec3(0.46, 0.43, 0.37); lamp = vec3(1.05, 1.0, 0.88); fl = 4.0; }
  else if (kind < 10.5) { wc = vec3(0.92, 0.91, 0.89); lamp = vec3(1.2, 1.15, 1.08); fl = 2.0; fc = vec3(0.85, 0.72, 0.56); ce = 1.0; }
  else if (kind < 11.5) { wc = vec3(0.26, 0.16, 0.1); lamp = vec3(1.25, 0.7, 0.32); fl = 2.0; fc = vec3(0.45, 0.3, 0.2); ce = 2.0; }
  else if (kind < 12.5) { wc = vec3(0.88, 0.88, 0.85); lamp = vec3(1.1, 1.1, 1.05); fl = 1.0; }
  else if (kind < 13.5) { wc = vec3(0.94, 0.96, 0.96); lamp = vec3(1.15, 1.2, 1.28); }
  else if (kind < 14.5) { wc = vec3(0.2, 0.22, 0.27); lamp = vec3(0.9, 1.0, 1.25); fl = 3.0; ce = 1.0; }
  else if (kind < 15.5) { wc = h2 < 0.33 ? vec3(0.6, 0.16, 0.12) : h2 < 0.66 ? vec3(0.8, 0.72, 0.56) : vec3(0.2, 0.32, 0.24); lamp = vec3(1.25, 0.85, 0.5); fl = 2.0; fc = vec3(0.5, 0.34, 0.22); ce = 2.0; }
  else if (kind < 16.5) { wc = vec3(0.42, 0.28, 0.18); lamp = vec3(1.2, 0.95, 0.66); fl = 2.0; ce = 2.0; }
  else if (kind < 17.5) { wc = vec3(0.58, 0.7, 0.55); lamp = vec3(1.1, 1.1, 0.95); fl = 4.0; ce = 1.0; }
  else if (kind < 18.5) { wc = vec3(0.3, 0.3, 0.33); lamp = vec3(1.05, 1.1, 1.22); fl = 3.0; }
  else if (kind < 19.5) { wc = vec3(0.05, 0.03, 0.09); lamp = vec3(0.7, 0.3, 1.0); fl = 3.0; ce = 2.0; }
  else if (kind < 20.5) { wc = vec3(0.8, 0.8, 0.76); lamp = vec3(1.05, 1.1, 1.15); fl = 5.0; fc = vec3(0.34, 0.36, 0.4); }
  else if (kind < 21.5) { wc = vec3(0.72, 0.6, 0.46); lamp = vec3(1.25, 0.92, 0.62); fl = 0.0; fc = vec3(0.82, 0.78, 0.72); ce = 2.0; }
  else if (kind < 22.5) { wc = vec3(0.7, 0.68, 0.6); lamp = vec3(1.08, 1.08, 1.0); fl = 4.0; }
  else { wc = vec3(0.96, 0.78, 0.84); lamp = vec3(1.2, 1.08, 1.1); ce = 1.0; }
  lamp *= (0.85 + 0.3 * h3) * (kind < 0.5 || (kind > 5.5 && kind < 6.5) || (kind > 12.5 && kind < 13.5) ? 0.82 : 1.0);
  vec3 c = wc, e = vec3(0.0);
  if (face > 0.5 && face < 1.5) {
    vec2 f = hp.xz;
    if (fl < 0.5) { vec2 g = fract(f * 1.6); c = mix(vec3(0.62), fc, 0.3) * (0.92 + 0.08 * mod(floor(f.x * 1.6) + floor(f.y * 1.6), 2.0)) * (0.8 + 0.2 * step(0.06, min(g.x, g.y))); }
    else if (fl < 1.5) c = mix(vec3(0.06), vec3(0.85, 0.83, 0.78), mod(floor(f.x * 3.3) + floor(f.y * 3.3), 2.0));
    else if (fl < 2.5) c = fc * (0.75 + 0.25 * fh(vec2(floor(f.x * 5.5), floor(f.y * 0.8 + fh(vec2(floor(f.x * 5.5), 1.0)))))) * (0.85 + 0.15 * step(0.08, fract(f.x * 5.5)));
    else if (fl < 3.5) { c = vec3(0.09, 0.09, 0.1) * (0.85 + 0.3 * fh(floor(f * 8.0))); if (kind > 18.5 && kind < 19.5) e = fcPal(fh(floor(f * 6.0))) * 0.5 * step(0.93, fh(floor(f * 6.0) + 3.0)); }
    else if (fl < 4.5) c = vec3(0.5, 0.5, 0.48) * (0.8 + 0.25 * fvn(f * 1.3));
    else c = fc * (0.85 + 0.15 * fh(floor(f * 30.0)));
  } else if (face > 1.5 && face < 2.5) {
    c = wc * 0.6 + 0.12;
    if (ce < 0.5) { vec2 g = fract(vec2(hp.x * 0.55, hp.z * 0.42) + 0.25); float pnl = step(0.3, g.x) * step(g.x, 0.7) * step(0.38, g.y) * step(g.y, 0.62); c = mix(c, vec3(0.9), pnl); e = pnl * lamp * (0.25 + 1.6 * on); }
    else if (ce < 1.5) { vec2 g = fract(vec2(hp.x, hp.z * 0.7)) - 0.5; float sp = step(length(g), 0.09); c *= 0.7; e = sp * lamp * (0.3 + 2.4 * on); }
    else { c *= 0.45; }
  } else {
    // ---- walls: the back wall (face 0) and the two side walls (face 3) share the same dressing in wall coordinates wp
    bool back = face < 0.5;
    vec4 g = vec4(0.0);
    if (kind < 0.5 || (kind > 7.5 && kind < 8.5)) {
      if (back) { float dx = fract(wp.x / 0.8); vec4 gg = fcGoods(wp, id + 2.0, 0.09, 0.32, 0.15, 1.95, 0.95); if (wp.y < 2.05 && wp.y > 0.08) { c = (dx < 0.05 || wp.y < 0.12 || wp.y > 1.98) ? vec3(0.75) : (gg.a > 0.75 ? gg.rgb : vec3(0.85, 0.9, 0.95)); e = (dx >= 0.05 && wp.y >= 0.12 && wp.y <= 1.98) ? (gg.a > 0.75 ? gg.rgb * 0.55 : vec3(0.55, 0.6, 0.66)) * (0.6 + on) : vec3(0.0); } }
      else { g = fcGoods(wp, id, 0.11, 0.38, 0.1, 1.9, 0.9); }
      if (wp.y > 2.3 && wp.y < 2.7) c = mix(vec3(0.15, 0.5, 0.3), vec3(0.7, 0.15, 0.1), step(0.5, h2));
    } else if (kind < 1.5) {
      if (wp.y < 1.08 && wp.y > 0.88) c = vec3(0.62, 0.08, 0.07);
      if (back) {
        if (abs(wp.x - W * 0.5) < W * 0.22 && wp.y > 1.25 && wp.y < 1.95) { c = vec3(0.3, 0.28, 0.25); e = vec3(1.0, 0.7, 0.35) * (0.3 + 0.9 * on); }
        if (wp.y > 2.05 && wp.y < 2.6 && abs(wp.x - W * 0.5) < W * 0.42) { c = vec3(0.06); vec2 m = vec2(wp.x * 7.0, (wp.y - 2.05) * 14.0); if (fract(m.y) > 0.45 && fh(floor(m) + id) > 0.35) { c = vec3(0.9, 0.88, 0.8); e = vec3(0.5, 0.48, 0.42) * on; } }
        if (wp.y < 0.98) c = vec3(0.7, 0.72, 0.75) * (0.8 + 0.2 * step(0.5, fract(wp.x * 2.0)));
      } else if (wp.y > 1.4 && wp.y < 2.1 && fract(wp.x / 1.7) < 0.42) c = fcPal(fh(vec2(floor(wp.x / 1.7), 2.0) + id)) * 0.5;
    } else if (kind < 2.5) {
      if (back) {
        if (wp.y > 1.65 && wp.y < 2.45 && abs(wp.x - W * 0.5) < W * 0.35) { c = vec3(0.07, 0.1, 0.08); vec2 m = vec2(wp.x * 9.0, (wp.y - 1.65) * 12.0); if (fract(m.y) > 0.55 && fh(floor(m) + id) > 0.45) c = vec3(0.85, 0.85, 0.8); }
        g = fcGoods(wp, id, 0.12, 0.3, 1.05, 1.55, 0.35);
      } else if (wp.y < 1.0) c = wc * 0.6;
      else if (wp.y > 1.3 && wp.y < 2.0 && fract(wp.x / 1.4) < 0.5) c = fcPal(fh(vec2(floor(wp.x / 1.4), 1.0) + id)) * 0.55 + 0.1;
    } else if (kind < 3.5) {
      vec2 n = vec2(fract(wp.x / 0.75), wp.y);
      if (wp.y > 1.0 && wp.y < 2.2 && abs(n.x - 0.5) < 0.32 && fract(wp.y / 0.6) > 0.25) { c = vec3(0.85, 0.8, 0.7); e = lamp * (0.35 + 0.9 * on) * (0.6 + 0.4 * fract(wp.y / 0.6)); if (length(vec2(n.x - 0.5, fract(wp.y / 0.6) - 0.5)) < 0.08) e += vec3(1.2, 0.95, 0.5) * (0.4 + on); }
      if (wp.y < 0.9) c = vec3(0.1, 0.07, 0.06);
    } else if (kind < 4.5) {
      if (wp.y > 0.9 && wp.y < 2.6) {
        c = vec3(0.58, 0.48, 0.34) * (0.85 + 0.3 * step(0.8, length(fract(wp * 12.0) - 0.5) * 2.0));
        float gx = fract(wp.x / 1.1), gi = floor(wp.x / 1.1);
        vec2 gp = vec2((gx - 0.5) * 1.1, wp.y - 1.45);
        if (fh(vec2(gi, 4.0) + id) > 0.35 && (length(gp * vec2(1.0, 1.25)) < 0.2 || (abs(gp.x) < 0.035 && gp.y > 0.0 && gp.y < 0.75))) c = fcPal(fh(vec2(gi, 6.0) + id)) * 0.4 + 0.08;
      }
      if (wp.y < 0.9) g = fcGoods(wp, id, 0.3, 0.42, 0.05, 0.9, 0.4);
      if (!back && wp.y > 1.0) { vec2 tv = vec2(fract(wp.x / 0.9), fract((wp.y - 1.0) / 0.6)); if (tv.x > 0.08 && tv.x < 0.92 && tv.y > 0.1 && tv.y < 0.9 && fh(floor(vec2(wp.x / 0.9, wp.y / 0.6)) + id) > 0.5) c = vec3(0.05, 0.06, 0.07); }
    } else if (kind < 5.5) {
      vec2 n = vec2(fract(wp.x / 0.42), fract((wp.y - 0.9) / 0.5));
      if (wp.y > 0.9 && wp.y < 2.4 && n.x > 0.08 && n.y > 0.08) { c = vec3(0.86, 0.82, 0.72); vec2 s = (n - 0.54) * vec2(0.42, 0.5); float h = fh(floor(vec2(wp.x / 0.42, wp.y / 0.5)) + id); if (length(s) < 0.1 + 0.05 * h) c = fcPal(h) * 0.7; else if (abs(s.x + s.y * (h - 0.5)) < 0.015) c = vec3(0.08); }
      if (back && abs(wp.x - W * 0.5) < 0.9 && abs(wp.y - 2.75) < 0.22) { c = vec3(1.0, 0.3, 0.6); e = vec3(1.4, 0.25, 0.7) * (0.5 + on); }
    } else if (kind < 6.5) {
      if (back) {
        if (wp.y < 0.95) { float mx = fract(wp.x / 0.72) - 0.5; c = vec3(0.88, 0.9, 0.92) * step(0.03, 0.5 - abs(mx)); vec2 pp = vec2(mx * 0.72, wp.y - 0.5); float r = length(pp); if (r < 0.24) c = r < 0.19 ? mix(vec3(0.08, 0.1, 0.14), fcPal(fh(vec2(floor(wp.x / 0.72), 1.0) + id)) * 0.6, step(0.45, fh(vec2(floor(wp.x / 0.72), 2.0) + id)) * step(pp.y, 0.02 + 0.04 * sin(pp.x * 30.0))) : vec3(0.6, 0.62, 0.66); if (wp.y > 0.82) c = vec3(0.7, 0.72, 0.75); }
        else if (wp.y > 1.5 && wp.y < 2.2 && fract(wp.x / 2.2) < 0.36) c = fcPal(fh(vec2(floor(wp.x / 2.2), 3.0) + id)) * 0.5 + 0.3;
      } else if (wp.y < 1.9) { float my = wp.y < 0.95 ? wp.y - 0.48 : wp.y - 1.42; float mx = fract(wp.x / 0.76) - 0.5; c = vec3(0.78, 0.8, 0.84) * step(0.03, 0.5 - abs(mx)) * step(0.02, 0.47 - abs(my)); float r = length(vec2(mx * 0.76, my)); if (r < 0.22) c = r < 0.18 ? vec3(0.12, 0.13, 0.16) + fcPal(fh(floor(wp / 0.8) + id)) * 0.15 : vec3(0.85); }
      if (wp.y > 2.3) c = vec3(0.2, 0.45, 0.75);
    } else if (kind < 7.5) {
      g = fcBottles(wp, id, 0.2, 2.3);
      if (!back && wp.x > D * 0.45 && wp.y < 2.1 && wp.y > 0.1) { float dx = fract(wp.x / 0.75); c = dx < 0.05 ? vec3(0.6) : vec3(0.75, 0.85, 0.9); vec4 gg = fcGoods(wp, id, 0.09, 0.4, 0.15, 2.0, 0.8); if (gg.a > 0.75) c = gg.rgb; e = (dx < 0.05 ? vec3(0.0) : c * 0.7 + 0.15) * (0.5 + on); g = vec4(0.0); }
    } else if (kind < 9.5) {
      if (wp.y > 1.0 && wp.y < 2.5) {
        c = vec3(0.52, 0.45, 0.34) * (0.85 + 0.3 * step(0.8, length(fract(wp * 12.0) - 0.5) * 2.0));
        float r = floor((wp.y - 1.0) / 0.32), fy = fract((wp.y - 1.0) / 0.32), x = fract(wp.x / 1.25) * 1.25, hh = fh(vec2(floor(wp.x / 1.25), r) + id);
        if (hh > 0.25 && abs(fy - 0.5) < 0.12 && x > 0.1 && x < 1.15) { c = vec3(0.07, 0.07, 0.08); if (x < 0.38 && fy < 0.55) c = vec3(0.3, 0.18, 0.1); if (x > 0.38 && x < 0.5 && fy < 0.35) c = vec3(0.07); }
      }
      if (wp.y < 0.9) g = fcGoods(wp, id, 0.22, 0.3, 0.05, 0.9, 0.2);
    } else if (kind < 10.5) {
      if (back) { if (wp.y > 0.3 && wp.y < 2.3) { vec2 n = vec2(fract(wp.x / 0.5), fract((wp.y - 0.3) / 0.4)); c = (n.x < 0.06 || n.y < 0.08) ? vec3(0.95) : fcPal(fh(floor(vec2(wp.x / 0.5, wp.y / 0.4)) + id)) * 0.45 + 0.25 * step(0.5, fh(floor(wp / 0.4))); if (n.y > 0.7) c = mix(vec3(0.95), c, 0.4); } }
      else if (wp.y > 0.7 && wp.y < 1.75) { float gi = floor(wp.x / 0.14), gx = fract(wp.x / 0.14); if (gx > 0.12) c = fcPal(fh(vec2(floor(gi / 4.0), 3.0) + id)) * 0.45 + 0.08 + 0.1 * fh(vec2(gi, 1.0)); }
      if (!back && abs(wp.y - 1.78) < 0.025) c = vec3(0.8);
    } else if (kind < 11.5) {
      if (back) {
        if (wp.y > 1.0 && wp.y < 2.4 && abs(wp.x - W * 0.5) < W * 0.42) { c = vec3(0.12, 0.1, 0.09); vec4 b = fcBottles(wp, id, 1.05, 2.35); if (b.a > 0.75) { c = b.rgb; e = b.rgb * vec3(1.2, 0.9, 0.6) * (0.3 + 1.1 * on); } else if (b.a > 0.25) { c = vec3(0.5, 0.36, 0.2); e = vec3(1.0, 0.6, 0.25) * 0.5 * on; } }
        if (wp.y < 1.0) c = vec3(0.18, 0.1, 0.06);
      } else {
        if (wp.y < 1.1) c = vec3(0.2, 0.12, 0.07) * (0.8 + 0.2 * step(0.5, fract(wp.x * 1.5)));
        vec2 sg = vec2(fract(wp.x / 2.6) * 2.6 - 1.3, wp.y - 1.9);
        if (length(sg * vec2(0.6, 1.0)) < 0.26 && abs(length(sg * vec2(0.6, 1.0)) - 0.2) < 0.035) e = fcPal(fh(vec2(floor(wp.x / 2.6), 2.0) + id)) * 1.6 * (0.4 + on);
      }
    } else if (kind < 12.5) {
      if (back && wp.y > 1.0 && wp.y < 1.95) { c = mix(vec3(0.5, 0.56, 0.62), wc, 0.15) + 0.15 * step(0.92, fract(wp.x * 0.7 + wp.y * 0.4)); e = c * 0.15 * on; }
      if (back && wp.y > 0.8 && wp.y < 1.0) g = fcBottles(vec2(wp.x, wp.y + 0.12), id, 0.8, 1.15);
      if (!back && wp.y > 1.2 && wp.y < 2.0 && fract(wp.x / 1.5) < 0.4) c = fcPal(fh(vec2(floor(wp.x / 1.5), 1.0) + id)) * 0.4 + 0.2;
      if (wp.y < 0.12) c = vec3(0.1);
    } else if (kind < 13.5) {
      g = fcGoods(wp, id, 0.1, 0.34, 0.1, 1.85, 0.3);
      if (back && abs(wp.x - W * 0.5) < 0.32 && abs(wp.y - 2.45) < 0.3 && (abs(wp.x - W * 0.5) < 0.1 || abs(wp.y - 2.45) < 0.1)) { c = vec3(0.2, 0.9, 0.35); e = vec3(0.3, 1.6, 0.5) * (0.5 + on); }
    } else if (kind < 14.5) {
      if (back && wp.y > 0.95 && wp.y < 2.45) { vec2 n = vec2(fract(wp.x / 1.0), fract((wp.y - 0.95) / 0.5)); vec2 si = floor(vec2(wp.x / 1.0, (wp.y - 0.95) / 0.5)); if (n.x > 0.05 && n.y > 0.08) { vec3 s = mix(fcPal(fh(si + id)), fcPal(fh(si + id + 1.0)), n.y) * (0.5 + 0.5 * step(0.5, fract(n.x * 3.0 + n.y * 2.0 + fh(si)))); c = s * 0.3; e = s * (0.6 + 0.8 * on); } else c = vec3(0.05); }
      else g = fcGoods(wp, id, 0.24, 0.42, 0.1, 1.9, 0.25);
    } else if (kind < 15.5) {
      if (back) {
        if (h2 < 0.33 && abs(wp.x - W * 0.62) < 0.9 && wp.y < 1.9) { c = vec3(0.55, 0.35, 0.25) * (0.8 + 0.2 * step(0.5, fract(wp.x * 4.0 + step(0.5, fract(wp.y * 6.0)) * 0.5))); vec2 o = vec2(wp.x - W * 0.62, wp.y - 0.95); if (abs(o.x) < 0.55 && o.y < 0.25 && o.y > -0.3 + 0.0 * o.x) { c = vec3(0.2, 0.05, 0.02); e = vec3(1.5, 0.55, 0.15) * (0.5 + on); } }
        else if (abs(wp.x - W * 0.5) < W * 0.25 && wp.y > 1.15 && wp.y < 1.75) { c = vec3(0.3); e = vec3(1.1, 0.8, 0.45) * (0.3 + 0.8 * on); }
        if (wp.y > 2.0 && wp.y < 2.55 && abs(wp.x - W * 0.5) < W * 0.4) { c = mix(vec3(0.06), vec3(0.85, 0.2, 0.12), step(0.5, h1)); vec2 m = vec2(wp.x * 6.0, (wp.y - 2.0) * 12.0); if (fract(m.y) > 0.5 && fh(floor(m) + id) > 0.4) { c = vec3(0.95, 0.9, 0.75); e = vec3(0.4, 0.38, 0.3) * on; } }
      } else if (wp.y > 1.3 && wp.y < 2.0 && fract(wp.x / 1.8) < 0.38) c = fcPal(fh(vec2(floor(wp.x / 1.8), 1.0) + id)) * 0.45 + 0.15;
      if (wp.y < 0.95 && !back) c = wc * 0.55;
    } else if (kind < 16.5) {
      g = fcBooks(wp, id, 0.08, 2.3);
      if (wp.y < 2.32 && g.a < 0.25) c = vec3(0.3, 0.2, 0.12);
    } else if (kind < 17.5) {
      float st = back ? floor(wp.y / 0.4) : 0.0;
      if (wp.y < 1.6 && (back || wp.y < 0.9)) {
        vec2 n = vec2(fract(wp.x / 0.36), fract(wp.y / 0.4)); vec2 bi = floor(vec2(wp.x / 0.36, wp.y / 0.4));
        float bl = length((n - vec2(0.5, 0.62)) * vec2(1.0, 1.25));
        if (n.y < 0.45 && abs(n.x - 0.5) < 0.32) c = vec3(0.45, 0.48, 0.5); // bucket
        else if (bl < 0.36 + 0.1 * fh(bi + id)) c = fh(floor(n * 6.0) + bi) < 0.3 ? vec3(0.15, 0.35, 0.12) : fcPal(fh(bi + id + st)) * 0.65 + 0.15;
      }
      if (wp.y > 1.8 && wp.y < 2.5 && fract(wp.x / 1.1) < 0.6) c = vec3(0.2, 0.42, 0.18) * (0.7 + 0.5 * fh(floor(wp * 9.0)));
    } else if (kind < 18.5) {
      if (back && wp.y > 0.4 && wp.y < 2.3) { c = vec3(0.42, 0.46, 0.5) + 0.12 * step(0.94, fract(wp.x * 0.5 + wp.y * 0.3)); e = c * 0.12 * on; }
      if (!back && wp.y < 1.5) { float x = fract(wp.x / 1.6) * 1.6; float r = floor(wp.y / 0.45), fy = fract(wp.y / 0.45); if (abs(fy - 0.5) < 0.05 && x < 1.5) c = vec3(0.6); if (x < 1.5 && abs(fy - 0.5) < 0.32 && (abs(x - 0.25) < 0.06 || abs(x - 1.25) < 0.06)) c = vec3(0.05); }
      if (!back && wp.y > 1.6 && wp.y < 2.3 && fract(wp.x / 2.0) < 0.5) c = vec3(0.7, 0.12, 0.1);
    } else if (kind < 19.5) {
      float s = fract(wp.y * 0.9 + wp.x * 0.15 * (back ? 1.0 : -1.0));
      if (s < 0.025) e = mix(vec3(1.2, 0.2, 1.0), vec3(0.2, 1.0, 1.4), step(0.5, fract(wp.y * 0.45))) * (0.6 + on);
      if (wp.y > 1.4 && wp.y < 2.2 && fract(wp.x / 1.6) < 0.45) { c = fcPal(fh(vec2(floor(wp.x / 1.6), 4.0) + id)) * 0.4; e += c * (0.6 + on); }
    } else if (kind < 20.5) {
      if (back) {
        if (abs(wp.x - W * 0.5) < 1.0 && abs(wp.y - 2.2) < 0.32) { c = fcPal(h1) * 0.45 + 0.1; if (abs(wp.y - 2.2) < 0.08) c = vec3(0.92); }
        if (wp.y > 0.2 && wp.y < 1.3 && fract(wp.x / 0.55) > 0.06 && abs(wp.x - W * 0.5) > 1.4) c = vec3(0.52, 0.54, 0.56) * (0.8 + 0.2 * step(0.5, fract(wp.y * 3.0)));
      } else if (wp.y > 1.2 && wp.y < 1.95 && fract(wp.x / 1.3) < 0.5) c = mix(vec3(0.9), fcPal(fh(vec2(floor(wp.x / 1.3), 2.0) + id)) * 0.6, 0.6);
      if (wp.y < 0.1) c = vec3(0.2);
    } else if (kind < 21.5) {
      if (wp.y < 1.1) c = vec3(0.32, 0.2, 0.12) * (0.85 + 0.15 * step(0.5, fract(wp.x * 1.2)));
      if (back && abs(wp.x - W * 0.5) < 1.1 && abs(wp.y - 1.95) < 0.3) { c = vec3(0.7, 0.55, 0.25); e = vec3(0.9, 0.7, 0.3) * (0.2 + 0.6 * on) * step(0.6, fh(floor(vec2(wp.x * 12.0, wp.y * 10.0)))); }
      if (!back && wp.y > 1.35 && wp.y < 2.15 && fract(wp.x / 2.0) < 0.42) { c = vec3(0.6, 0.48, 0.25); vec2 n = vec2(fract(wp.x / 2.0) / 0.42, (wp.y - 1.35) / 0.8); if (n.x > 0.08 && n.x < 0.92 && n.y > 0.08 && n.y < 0.92) c = fcPal(fh(vec2(floor(wp.x / 2.0), 9.0) + id)) * 0.3 + 0.15; }
    } else if (kind < 22.5) {
      if (back && wp.y > 0.9 && wp.y < 2.4) { c = vec3(0.6, 0.5, 0.36) * (0.85 + 0.3 * step(0.8, length(fract(wp * 12.0) - 0.5) * 2.0)); vec2 n = fract(wp / vec2(0.3, 0.3)); vec2 ti = floor(wp / 0.3); if (fh(ti + id) > 0.45 && abs(n.x - 0.5) < 0.12 && n.y > 0.15 && n.y < 0.85) c = mix(vec3(0.85, 0.45, 0.08), vec3(0.15, 0.3, 0.6), step(0.5, fh(ti + 2.0))) * (n.y < 0.5 ? 0.6 : 1.0); }
      else g = fcGoods(wp, id, 0.2, 0.36, 0.05, 2.0, 0.7);
    } else {
      if (back && wp.y > 1.15 && wp.y < 2.0) { vec2 n = fract(wp / 0.07); float dot_ = step(length(n - 0.5), 0.32); c = mix(vec3(0.95, 0.9, 0.92), fcPal(fh(floor(wp / 0.07) + id)) * 0.7 + 0.15, dot_ * step(0.5, fract((wp.y - 1.15) / 0.17))); }
      if (!back && wp.y > 1.1 && wp.y < 1.9 && fract(wp.x / 1.2) < 0.55) { c = vec3(0.75, 0.8, 0.85) + 0.1 * step(0.9, fract(wp.x + wp.y)); e = c * 0.1 * on; }
    }
    if (g.a > 0.25) c = g.rgb;
  }
  float zc = hp.z;
  vec3 col = FCLIT(c, zc) + e * (0.7 + 0.3 * step(0.5, on));
  // ---- parallax layers, far to near
  float dC = D - 1.5;
  if (kind < 0.5 || (kind > 7.5 && kind < 8.5) || (kind > 12.5 && kind < 13.5) || (kind > 21.5 && kind < 22.5)) {
    float d = kind < 0.5 ? 2.2 : 1.8;
    if (d < zc) { vec2 lp = LAY(d); float x = fract(lp.x / 2.4) * 2.4; if (x > 0.5 && x < 1.5 && lp.y < (kind > 12.5 && kind < 13.5 ? 1.4 : 1.65)) { vec4 gg = fcGoods(vec2(lp.x * 1.3, lp.y), id + 7.0, 0.1, 0.36, 0.08, 1.7, kind > 12.5 && kind < 13.5 ? 0.3 : 0.9); PUT(d, gg.a > 0.75 ? gg.rgb : (kind > 12.5 && kind < 13.5 ? vec3(0.92) : vec3(0.7, 0.72, 0.74)), vec3(0.0)); } }
    PERSON(2.9, W * (0.25 + 0.5 * h1), 1.62 + 0.2 * h2, h3);
    if ((kind > 7.5 && kind < 8.5) || kind < 0.5) {
      float d2 = 1.0, cx = h2 < 0.5 ? W - 1.2 : 1.2;
      PERSON(1.35, cx, 1.66, h1 + 3.0);
      if (d2 < zc) { vec2 lp = LAY(d2); if (abs(lp.x - cx) < 0.8 && lp.y < 1.0) { vec3 cc = lp.y > 0.94 ? vec3(0.3) : vec3(0.5, 0.5, 0.52) * (0.8 + 0.2 * step(0.5, fract(lp.y * 6.0))); if (lp.y > 0.5 && lp.y < 0.9 && abs(lp.x - cx) < 0.6) cc = fcPal(fh(floor(lp * vec2(10.0, 6.0)) + id)) * 0.6; PUT(d2, cc, vec3(0.0)) } }
    }
  } else if (kind < 1.5 || (kind > 10.5 && kind < 11.5)) {
    bool bar = kind > 1.5;
    PERSON(dC + 0.7, W * (0.3 + 0.4 * h1), 1.68, h2 + 1.0);
    if (dC < zc) { vec2 lp = LAY(dC); if (lp.y < 1.06) { vec3 cc = bar ? vec3(0.22, 0.12, 0.07) * (0.8 + 0.2 * step(0.5, fract(lp.x * 2.5))) : mix(vec3(0.72, 0.74, 0.78), vec3(0.62, 0.08, 0.07), step(0.3, lp.y) * step(lp.y, 0.75) * step(0.5, fract(lp.x * 0.5 + 0.25))); if (lp.y > 0.98) cc = bar ? vec3(0.4, 0.25, 0.14) : vec3(0.85, 0.85, 0.82); if (bar && abs(lp.y - 0.2) < 0.025) cc = vec3(0.8, 0.6, 0.25); PUT(dC, cc, vec3(0.0)) }
      else if (!bar && abs(lp.x - W * 0.62) < 0.45 && lp.y < 1.48) PUT(dC, vec3(0.85, 0.8, 0.7), vec3(1.0, 0.75, 0.45) * (0.3 + 0.9 * on) * step(0.5, fract((lp.y - 1.06) * 6.0)))
      else if (bar && fract(lp.x / 1.6) < 0.12 && lp.y < 1.28) PUT(dC, vec3(0.75, 0.6, 0.3), vec3(0.0)) }
    float ds = dC - 0.5;
    if (ds < zc) { vec2 lp = LAY(ds); float x = fract(lp.x / 0.85) - 0.5; if ((abs(x) < 0.035 && lp.y < 0.72) || (abs(x) < 0.2 && lp.y > 0.68 && lp.y < 0.8)) PUT(ds, lp.y > 0.68 ? (bar ? vec3(0.15, 0.08, 0.05) : vec3(0.7, 0.08, 0.07)) : vec3(0.7, 0.72, 0.75), vec3(0.0)) }
    if (h3 > 0.4) SEATED(ds - 0.15, floor(W * h3 / 0.85) * 0.85 + 0.425, h1 + 5.0);
    // booths or tables along the window, with pendant lamps
    float db = 0.85;
    if (!bar) { SEATED(db + 0.25, 1.15 + floor(h2 * 2.0) * 2.3, h3 + 7.0); }
    if (db < zc) { vec2 lp = LAY(db); float x = fract(lp.x / 2.3) * 2.3;
      if (!bar && (x < 0.5 || x > 1.8) && lp.y < 1.15) PUT(db, lp.y > 1.06 ? vec3(0.85, 0.2, 0.16) : vec3(0.62, 0.08, 0.07) * (0.85 + 0.15 * step(0.45, lp.y)), vec3(0.0))
      else if (x > 0.55 && x < 1.75 && abs(lp.y - 0.76) < 0.035) PUT(db, bar ? vec3(0.3, 0.2, 0.12) : vec3(0.9, 0.88, 0.82), vec3(0.0))
      else if (abs(x - 1.15) < 0.05 && lp.y < 0.75) PUT(db, vec3(0.6), vec3(0.0))
      else if (abs(x - 1.15) < 0.12 && lp.y > Hr - 0.95 && lp.y < Hr - 0.75 && lp.y < Hr - 0.75 - (abs(x - 1.15) - 0.0) * 1.2) PUT(db, vec3(0.3, 0.32, 0.3), lamp * (0.3 + 1.6 * on) * step(lp.y, Hr - 0.9))
      else if (abs(x - 1.15) < 0.008 && lp.y > Hr - 0.8) PUT(db, vec3(0.1), vec3(0.0)) }
  } else if (kind < 2.5 || (kind > 14.5 && kind < 15.5)) {
    bool cafe = kind < 2.5;
    float d0 = cafe ? dC : D - 1.2;
    PERSON(d0 + 0.6, W * (0.35 + 0.3 * h2), 1.66, h1 + 2.0);
    if (d0 < zc) { vec2 lp = LAY(d0); if (lp.y < 1.02) PUT(d0, lp.y > 0.96 ? vec3(0.8, 0.78, 0.74) : vec3(0.36, 0.24, 0.15) * (0.8 + 0.2 * step(0.5, fract(lp.x * 4.0))), vec3(0.0))
      else if (cafe && abs(lp.x - W * 0.3) < 0.28 && lp.y < 1.48) PUT(d0, vec3(0.75, 0.76, 0.8) * (0.7 + 0.3 * step(1.3, lp.y)), vec3(0.0))
      else if (cafe && abs(lp.x - W * 0.65) < 0.6 && lp.y < 1.42) PUT(d0, vec3(0.9, 0.8, 0.65), vec3(1.1, 0.8, 0.45) * (0.35 + 0.9 * on) * step(0.4, fract((lp.y - 1.02) * 5.0))) }
    for (int k = 0; k < 2; k++) {
      float d = k == 0 ? 2.4 : 1.05; float x0 = (k == 0 ? 0.6 : 0.0) + 0.9;
      if (!cafe && k == 0) d = 2.6;
      if (h1 > 0.3 || k == 1) SEATED(d + 0.35, floor(W * fract(h2 + float(k) * 0.37) / 1.9) * 1.9 + x0, h3 + float(k) * 3.0);
      if (d < zc) { vec2 lp = LAY(d); float x = fract((lp.x - x0 + 0.95) / 1.9) * 1.9 - 0.95;
        if (abs(x) < (cafe ? 0.36 : 0.55) && abs(lp.y - 0.75) < 0.03) PUT(d, cafe ? vec3(0.85, 0.82, 0.76) : vec3(0.95, 0.94, 0.9), vec3(0.0))
        else if (!cafe && abs(x) < 0.55 && lp.y > 0.45 && lp.y < 0.75) PUT(d, vec3(0.88, 0.86, 0.82) * (0.8 + 0.2 * fract(lp.y * 3.0)), vec3(0.0))
        else if (abs(x) < 0.04 && lp.y < 0.75) PUT(d, vec3(0.15), vec3(0.0))
        else if (abs(abs(x) - 0.72) < 0.2 && lp.y < 0.95 && (lp.y > 0.42 || abs(abs(x) - 0.72) > 0.16)) PUT(d, cafe ? vec3(0.3, 0.2, 0.12) : vec3(0.45, 0.12, 0.1), vec3(0.0)) }
    }
    float dl = 1.6;
    if (dl < zc) { vec2 lp = LAY(dl); float x = fract(lp.x / 1.3) * 1.3 - 0.65; float y0 = Hr - (cafe ? 1.1 : 0.95);
      if (kind > 14.5 && h2 > 0.66) { vec2 o = vec2(x, lp.y - y0 + 0.1); if (length(o * vec2(1.0, 1.25)) < 0.2) PUT(dl, vec3(0.9, 0.2, 0.12), vec3(1.4, 0.35, 0.15) * (0.4 + on)) else if (abs(x) < 0.006 && lp.y > y0) PUT(dl, vec3(0.1), vec3(0.0)) }
      else if (length(vec2(x, lp.y - y0)) < 0.07) PUT(dl, vec3(1.0, 0.85, 0.6), lamp * (0.6 + 2.0 * on))
      else if (abs(x) < 0.006 && lp.y > y0) PUT(dl, vec3(0.1), vec3(0.0)) }
  } else if (kind < 3.5 || (kind > 3.5 && kind < 4.5) || (kind > 8.5 && kind < 9.5) || (kind > 19.5 && kind < 20.5) || (kind > 20.5 && kind < 21.5)) {
    // counter businesses: a glass case or teller counter, staff behind it, a customer in front
    bool jew = kind < 3.5, gun = kind > 8.5 && kind < 9.5, off = kind > 19.5 && kind < 20.5, lob = kind > 20.5;
    float d0 = jew ? 2.9 : dC;
    PERSON(d0 + 0.65, W * (0.4 + 0.25 * h2), 1.68, off ? h1 + 0.2 : h1 + 4.0);
    if (d0 < zc) { vec2 lp = LAY(d0); float top = lob ? 1.1 : 1.02;
      if (lp.y < top && abs(lp.x - W * 0.5) < W * 0.42) { vec3 cc = lob ? vec3(0.34, 0.2, 0.12) : off ? vec3(0.45, 0.4, 0.34) : vec3(0.12, 0.1, 0.1); vec3 ee = vec3(0.0); if (!off && !lob && lp.y > 0.82) { cc = vec3(0.75, 0.8, 0.82); ee = lamp * (0.4 + 1.1 * on) * (0.5 + 0.5 * step(0.9, fh(floor(lp * 40.0)))); } if (lob && abs(lp.y - 1.0) < 0.03) cc = vec3(0.8, 0.62, 0.25); PUT(d0, cc, ee) }
      else if (off && abs(lp.x - W * 0.5) < W * 0.42 && lp.y < 2.15 && (fract(lp.x / 1.2) < 0.04 || abs(lp.y - 2.12) < 0.04)) PUT(d0, vec3(0.55, 0.58, 0.6), vec3(0.0)) }
    if (jew) { float d1 = 1.35; if (d1 < zc) { vec2 lp = LAY(d1); if (lp.y < 1.08 && fract(lp.x / 2.2) < 0.62) { vec3 cc = vec3(0.1, 0.08, 0.08), ee = vec3(0.0); if (lp.y > 0.88) { cc = vec3(0.8, 0.82, 0.85); ee = lamp * (0.6 + 1.4 * on) * (0.55 + 0.45 * step(0.88, fh(floor(lp * vec2(50.0, 30.0)) + id))); } PUT(d1, cc, ee) } } }
    if (lob) { float d1 = 1.3; if (d1 < zc) { vec2 lp = LAY(d1); float x = fract(lp.x / 2.6) * 2.6 - 1.3; if (abs(x) < 0.45 && lp.y < 0.8 && (lp.y < 0.5 || abs(x) > 0.3)) PUT(d1, mix(vec3(0.5, 0.15, 0.12), vec3(0.2, 0.3, 0.45), step(0.5, h3)), vec3(0.0)) }
      vec2 lp2 = LAY(2.2); if (2.2 < zc && length((lp2 - vec2(W * 0.5, Hr - 0.6)) * vec2(1.0, 1.6)) < 0.42) PUT(2.2, vec3(1.0, 0.9, 0.7), vec3(1.3, 1.0, 0.6) * (0.5 + 1.5 * on) * (0.6 + 0.4 * step(0.5, fract(lp2.x * 9.0)))) }
    if (off) { float d1 = 1.2; if (d1 < zc) { vec2 lp = LAY(d1); float x = fract(lp.x / 1.5) * 1.5; if (x < 0.05 && lp.y < 0.95) PUT(d1, vec3(0.75, 0.76, 0.78), vec3(0.0)) else if (abs(lp.y - 0.85) < 0.03) PUT(d1, vec3(0.6, 0.08, 0.1), vec3(0.0)) } }
    if (!jew && !lob && !off) PERSON(1.5, W * (0.2 + 0.6 * h3), 1.7, h2 + 8.0);
    if (jew && h3 > 0.35) PERSON(1.9, W * (0.25 + 0.5 * h3), 1.62, h2 + 6.0);
  } else if (kind < 5.5) {
    float d = 2.3;
    PERSON(d + 0.35, W * 0.5 + 0.9, 1.7, h1);
    if (d < zc) { vec2 lp = LAY(d); vec2 o = vec2(lp.x - W * 0.45, lp.y); if ((abs(o.x) < 0.9 && o.y > 0.5 && o.y < 0.72) || (o.x > 0.6 && o.x < 0.95 && o.y < 1.25 && o.y > 0.5 + (o.x - 0.6) * 1.4) || (abs(o.x) < 0.08 && o.y < 0.5)) PUT(d, vec3(0.06), vec3(0.0)) }
    SEATED(d + 0.1, W * 0.45 - 0.5, h2 + 3.0);
    float dl = 1.8; vec2 lpl = LAY(dl); if (dl < zc && length(lpl - vec2(W * 0.45 + 0.2, 1.75)) < 0.12) PUT(dl, vec3(1.0), vec3(1.4, 1.3, 1.1) * (0.6 + on));
  } else if (kind < 6.5) {
    PERSON(2.6, W * (0.3 + 0.4 * h1), 1.65, h2);
    float dt = 1.9; if (dt < zc) { vec2 lp = LAY(dt); if (abs(lp.x - W * 0.5) < 1.0 && ((lp.y > 0.82 && lp.y < 0.9) || (abs(abs(lp.x - W * 0.5) - 0.92) < 0.04 && lp.y < 0.85))) PUT(dt, vec3(0.75), vec3(0.0)) else if (abs(lp.x - W * 0.5 + 0.4) < 0.3 && lp.y > 0.9 && lp.y < 1.1) PUT(dt, fcPal(h3) * 0.6 + 0.2, vec3(0.0)) }
    if (h2 > 0.4) SEATED(0.95, W * 0.5 + 0.55, h1 + 2.0);
    float dc = 0.7; if (dc < zc) { vec2 lp = LAY(dc); float x = fract(lp.x / 0.55) - 0.5; vec3 sc = mix(vec3(0.9, 0.45, 0.1), vec3(0.15, 0.35, 0.7), step(0.5, h3)); if (abs(x) < 0.4 && ((lp.y > 0.42 && lp.y < 0.48) || (lp.y > 0.48 && lp.y < 0.86 && abs(x) < 0.38 && lp.y < 0.86 - abs(x) * 0.1))) PUT(dc, sc, vec3(0.0)) else if (abs(abs(x) - 0.33) < 0.025 && lp.y < 0.42) PUT(dc, vec3(0.6), vec3(0.0)) }
  } else if (kind < 7.5) {
    float d = 2.0; if (d < zc) { vec2 lp = LAY(d); if (abs(lp.x - W * 0.45) < W * 0.25 && lp.y < 1.55) { vec4 b = fcBottles(lp, id + 3.0, 0.1, 1.55); PUT(d, b.a > 0.25 ? b.rgb : vec3(0.35, 0.28, 0.2), vec3(0.0)) } }
    PERSON(1.2, h2 < 0.5 ? W - 1.0 : 1.0, 1.7, h1);
    float dc = 0.95, cx = h2 < 0.5 ? W - 1.0 : 1.0; if (dc < zc) { vec2 lp = LAY(dc); if (abs(lp.x - cx) < 0.75 && lp.y < 1.0) PUT(dc, lp.y > 0.95 ? vec3(0.3) : vec3(0.45, 0.4, 0.33), vec3(0.0)) else if (abs(lp.x - cx + 0.4) < 0.18 && lp.y < 1.3) PUT(dc, vec3(0.1), vec3(0.2, 0.8, 0.4) * step(1.08, lp.y) * (0.4 + on)) }
  } else if (kind < 10.5) {
    PERSON(2.8, W * (0.3 + 0.4 * h2), 1.64, h3);
    float dr = 2.1; if (dr < zc) { vec2 lp = LAY(dr); float x = lp.x - W * 0.5; if (abs(x) < W * 0.32) { if (abs(lp.y - 1.75) < 0.02) PUT(dr, vec3(0.8), vec3(0.0)) else if (lp.y > 0.75 && lp.y < 1.72 && fract(lp.x / 0.13) > 0.15) { float gi = floor(lp.x / 0.13); PUT(dr, fcPal(fh(vec2(floor(gi / 3.0), 1.0) + id)) * 0.45 + 0.08, vec3(0.0)) } } }
    for (int k = 0; k < 3; k++) { float d = 0.7 + float(k) * 0.18; float x = W * (0.2 + 0.3 * float(k)) + (h1 - 0.5) * 0.4;
      if (d < zc && fh(id + float(k) * 3.1) > 0.2) { vec2 lp = LAY(d); float f = fcFig(vec2(lp.x - x, lp.y - 0.12), 1.78);
        if (f > 0.0) PUT(d, f > 1.5 ? vec3(0.88, 0.85, 0.8) : (f > 0.75 ? fcPal(fh(id + float(k) * 7.0)) * 0.5 + 0.15 : vec3(0.12, 0.12, 0.15)), vec3(0.0))
        else if (abs(lp.x - x) < 0.025 && lp.y < 0.12) PUT(d, vec3(0.6), vec3(0.0)) } }
  } else if (kind < 12.5) {
    float d = 2.0; vec2 lp = LAY(d);
    for (int k = 0; k < 3; k++) { float x = 0.9 + float(k) * 1.8; if (x > W - 0.6) break; if (k == 1) PERSON(d + 0.3, x + 0.6, 1.72, h1 + 2.0);
      if (k != 1 || h2 > 0.3) SEATED(d - 0.05, x, h3 + float(k));
      if (d < zc) { vec2 o = vec2(lp.x - x, lp.y); if ((abs(o.x) < 0.05 && o.y < 0.42) || (abs(o.x) < 0.22 && o.y < 0.08) || (abs(o.x) < 0.32 && o.y > 0.42 && o.y < 0.62) || (abs(o.x) < 0.26 && o.y > 0.62 && o.y < 1.25)) PUT(d, o.y < 0.42 ? vec3(0.75, 0.76, 0.8) : mix(vec3(0.55, 0.06, 0.06), vec3(0.06), step(0.5, h2)), vec3(0.0)) } }
  } else if (kind < 14.5) {
    float d = 1.5; PERSON(2.2, W * (0.3 + 0.4 * h1), 1.7, h2);
    if (d < zc) { vec2 lp = LAY(d); float x = fract(lp.x / 2.4) * 2.4; if (x > 0.3 && x < 1.9) { if (lp.y < 0.86) PUT(d, vec3(0.88), vec3(0.0)) else if (lp.y < 1.0 && fract(x / 0.4) > 0.3) PUT(d, vec3(0.05), fcPal(fh(vec2(floor(lp.x / 0.4), 2.0) + id)) * (0.5 + on)) } }
  } else if (kind < 16.5) {
    float d = 2.3; if (d < zc) { vec2 lp = LAY(d); if (abs(lp.x - W * 0.5) < W * 0.3 && lp.y < 1.6) { vec4 b = fcBooks(lp, id + 9.0, 0.05, 1.6); PUT(d, b.a > 0.25 ? b.rgb : vec3(0.3, 0.2, 0.12), vec3(0.0)) } }
    PERSON(1.6, W * (0.2 + 0.6 * h3), 1.68, h1);
    float dt = 1.0; if (dt < zc) { vec2 lp = LAY(dt); if (abs(lp.x - W * 0.5) < 0.8) { if (lp.y < 0.75) PUT(dt, vec3(0.3, 0.2, 0.12), vec3(0.0)) else if (lp.y < 0.95 && fh(vec2(floor(lp.x / 0.22), 1.0) + id) > 0.3 && lp.y < 0.78 + 0.17 * fh(vec2(floor(lp.x / 0.22), 2.0))) PUT(dt, fcPal(fh(vec2(floor(lp.x / 0.22), 3.0) + id)) * 0.55, vec3(0.0)) } }
  } else if (kind < 17.5) {
    PERSON(2.0, W * (0.4 + 0.3 * h1), 1.64, h2);
    float d = 0.55; if (d < zc) { vec2 lp = LAY(d); vec2 n = vec2(fract(lp.x / 0.42), lp.y); vec2 bi = vec2(floor(lp.x / 0.42), 0.0);
      if (lp.y < 0.38 && abs(n.x - 0.5) < 0.3) PUT(d, vec3(0.5, 0.52, 0.55), vec3(0.0))
      else if (length((vec2(n.x, lp.y / 0.42) - vec2(0.5, 1.25)) * vec2(1.0, 1.1)) < 0.42 + 0.12 * fh(bi + id)) PUT(d, fh(floor(lp * 14.0)) < 0.3 ? vec3(0.15, 0.35, 0.12) : fcPal(fh(bi + id + 2.0)) * 0.7 + 0.15, vec3(0.0)) }
  } else if (kind < 18.5) {
    float d = 1.4;
    for (int k = 0; k < 3; k++) { float x = 1.0 + float(k) * 1.6; if (x > W - 0.6) break; if (fh(id + float(k)) > 0.35) PERSON(d + 0.2, x, 1.72, h1 + float(k));
      if (d < zc) { vec2 lp = LAY(d); vec2 o = vec2(lp.x - x, lp.y); if ((abs(o.x) < 0.75 && o.y < 0.22) || (abs(o.x + 0.62) < 0.05 && o.y < 1.25) || (abs(o.x + 0.55) < 0.14 && o.y > 1.05 && o.y < 1.3)) PUT(d, vec3(0.08), o.y > 1.1 && abs(o.x + 0.55) < 0.1 ? vec3(0.2, 0.6, 1.0) * (0.4 + on) : vec3(0.0)) } }
  } else if (kind < 19.5) {
    for (int k = 0; k < 2; k++) { float d = k == 0 ? 2.6 : 1.2; float x0 = k == 0 ? 0.6 : 0.2;
      if (k == 1 && h2 > 0.3) PERSON(d - 0.4, floor(W * h3 / 0.95) * 0.95 + x0 + 0.47, 1.66, h1);
      if (d < zc) { vec2 lp = LAY(d); float x = fract((lp.x - x0) / 0.95) * 0.95; vec2 ci = vec2(floor((lp.x - x0) / 0.95), float(k));
        if (x > 0.1 && x < 0.85 && lp.y < 1.85) { vec3 sc = fcPal(fh(ci + id)); vec3 cc = vec3(0.06); vec3 ee = vec3(0.0); if (lp.y > 1.08 && lp.y < 1.5 && x > 0.2 && x < 0.75) { ee = sc * (0.5 + 0.9 * step(0.5, fract(lp.y * 14.0 + x * 3.0))) * (0.6 + on); } if (lp.y > 1.62 && lp.y < 1.8) ee = sc.zxy * (0.7 + on); if (lp.y > 0.92 && lp.y < 1.02) cc = vec3(0.25); PUT(d, cc, ee) } } }
  }
  // a shopper by the window now and then
  if (h1 > 0.55 && kind > 3.5 && !(kind > 9.5 && kind < 10.5)) PERSON(0.75 + h3 * 0.5, W * (0.15 + 0.7 * fh(id + 21.0)), 1.6 + 0.25 * h2, h1 + 11.0);
  return col;
}
`;

const PARS = /* glsl */`
uniform sampler2D uWall;
#ifdef FC_NORMAL
uniform sampler2D uWallN;
#endif
#ifdef FC_SHOP
uniform sampler2D uDecal;
#endif
uniform vec4 uWallP;  // xy tiles per metre, z normal strength, w grime
uniform vec2 uGrid;   // window cells per uv unit
uniform vec2 uCell;   // default cell size (m) for quads without aux data
uniform vec4 uWin;    // width frac, height frac, sill frac, reveal depth (m)
uniform vec4 uGlass;  // rgb tint, a mirror amount
uniform vec4 uTrim;   // rgb surround colour, a width (m)
uniform vec4 uFrame;  // rgb frame colour, a frame width (m)
uniform vec4 uLook;   // lit probability, floor band (m), pier width (m), AC probability
uniform vec4 uPane;   // panes x, panes y, wall roughness, row period (0 = windows on every row)
uniform float uNight; uniform float uDayK; uniform vec3 uSkyH; uniform vec3 uSkyZ; uniform vec4 uDark;
uniform vec4 uHoleA[16]; uniform vec4 uHoleB[16]; uniform int uHoleN;
bool fcHole(vec3 w) { for (int i = 0; i < 16; i++) { if (i >= uHoleN) break; vec4 a = uHoleA[i]; vec4 b = uHoleB[i]; if (w.x > a.x && w.x < a.z && w.z > a.y && w.z < a.w && w.y > b.x && w.y < b.y) return true; } return false; }
varying vec3 vFW; varying vec3 vFN; varying vec4 vFAux; varying vec2 vFUv;
float fcPower() { return 1.0 - step(uDark.x, vFW.x) * step(vFW.x, uDark.z) * step(uDark.y, vFW.z) * step(vFW.z, uDark.w); } // 0 inside a blackout
vec3 fcEmi = vec3(0.0); float fcRough = 0.9; float fcMetal = 0.0; vec3 fcN = vec3(0.0, 1.0, 0.0); float fcNk = 0.0;

float fh(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float fvn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(fh(i), fh(i + vec2(1.0, 0.0)), f.x), mix(fh(i + vec2(0.0, 1.0)), fh(i + vec2(1.0, 1.0)), f.x), f.y); }

// what the glass reflects: sky gradient above a blocky skyline, street below
vec3 fcSky(vec3 R, float seed) {
  float az = atan(R.z, R.x) * 4.0 + seed;
  float c0 = floor(az);
  float skyline = (0.04 + 0.26 * fh(vec2(c0, 3.0))) * step(0.25, fh(vec2(floor(az * 0.37), 7.0)));
  if (R.y < 0.0) return uSkyH * 0.3;
  if (R.y < skyline) { float w = step(0.82, fh(floor(vec2(az * 5.0, R.y * 60.0)))); return uSkyH * 0.42 + uNight * w * vec3(0.32, 0.25, 0.14); }
  return mix(uSkyH, uSkyZ, smoothstep(0.0, 0.75, R.y));
}

// A box room behind the glass. q: entry point (m) in the room's x/y, rd: view ray (z into the room), room: size (m).
vec3 fcRoom(vec2 q, vec3 rd, vec3 room, vec2 id, float on, float kind) {
  vec3 ro = vec3(q, 0.0);
  rd.xy += vec2(0.0001);
  vec3 tm = (step(vec3(0.0), rd) * room - ro) / rd;
  float t = min(tm.x, min(tm.y, tm.z));
  vec3 hp = ro + rd * t;
  float h2 = fh(id + 4.4), h3 = fh(id + 8.8);
  vec3 pal = mix(vec3(0.74, 0.68, 0.58), vec3(0.58, 0.64, 0.70), h2);
  pal = mix(pal, vec3(0.76, 0.56, 0.46), step(0.8, h3));
  vec3 rc; float cl = 0.0;
  if (tm.z <= tm.x && tm.z <= tm.y) {
    rc = pal;
    if (kind < 0.5) {
      float fx = floor(hp.x * 1.4 + h2 * 5.0);
      float top = 0.5 + 1.5 * fh(vec2(fx, id.x + id.y * 3.0));
      if (hp.y < top) rc *= 0.5 + 0.3 * fh(vec2(fx, 2.0 + id.y));
      vec2 pc = abs(hp.xy - vec2(room.x * (0.3 + 0.4 * h3), room.y * 0.64));
      if (pc.x < 0.34 && pc.y < 0.24) rc = mix(vec3(0.2, 0.25, 0.35), vec3(0.6, 0.3, 0.2), h2);
    } else {
      if (h3 < 0.42) { // shelves of packaged goods
        vec2 sg = vec2(hp.x * 3.2, hp.y * 2.6); vec2 si = floor(sg), sf = fract(sg);
        vec3 prod = 0.25 + 0.75 * vec3(fh(si + id), fh(si + id + 3.0), fh(si + id + 7.0));
        rc = mix(rc * 0.6, prod, step(0.18, sf.y) * step(sf.y, 0.86) * step(0.08, sf.x) * step(hp.y, room.y - 0.7));
      } else if (h3 < 0.74) { // clothes rails: a few muted blocks at hanging height
        vec2 sg = vec2(hp.x * 1.1, 0.0); float si = floor(sg.x), sf = fract(sg.x);
        vec3 gar = mix(vec3(0.16, 0.18, 0.24), vec3(0.62, 0.52, 0.42), fh(vec2(si, id.x + id.y)));
        gar = mix(gar, vec3(0.55, 0.16, 0.18), step(0.8, fh(vec2(si, id.y + 5.0))));
        rc = mix(pal * 0.95, gar, step(0.12, sf) * step(sf, 0.88) * step(0.7, hp.y) * step(hp.y, 1.9));
        rc = mix(rc, vec3(0.75), step(1.9, hp.y) * step(hp.y, 1.96));
      } else { // counter and menu board
        rc = pal * 0.9;
        if (hp.y < 1.05) rc = vec3(0.30, 0.20, 0.13) * (0.8 + 0.2 * step(0.5, fract(hp.x * 2.0)));
        vec2 mb = abs(hp.xy - vec2(room.x * 0.5, room.y - 1.05));
        if (mb.x < room.x * 0.32 && mb.y < 0.42) rc = vec3(0.07, 0.08, 0.08) + 0.5 * step(0.55, fh(floor(vec2(hp.x * 9.0, hp.y * 14.0)) + id)) * step(0.3, fract(hp.y * 14.0));
      }
    }
  } else if (tm.y <= tm.x) {
    if (rd.y > 0.0) {
      cl = 1.0;
      vec2 lg = fract(vec2(hp.x * 0.8, hp.z * 0.55) + 0.25);
      rc = vec3(0.42) + step(0.3, lg.x) * step(lg.x, 0.7) * step(0.35, lg.y) * step(lg.y, 0.65) * (0.3 + on * 1.9);
    } else rc = mix(vec3(0.40, 0.31, 0.24), vec3(0.34, 0.35, 0.37), step(0.5, h3)) * (0.8 + 0.2 * step(0.5, fract(hp.x * 1.2)));
  } else {
    rc = pal * 0.8;
    if (kind > 0.5) {
      vec2 sg = vec2(hp.z * 2.4, hp.y * 2.6); vec2 si = floor(sg), sf = fract(sg);
      vec3 prod = 0.25 + 0.75 * vec3(fh(si + id + 11.0), fh(si + id + 13.0), fh(si + id + 17.0));
      if (h3 < 0.42) rc = mix(rc * 0.6, prod, step(0.18, sf.y) * step(sf.y, 0.86) * step(0.1, sf.x) * step(hp.y, room.y - 0.7));
    }
  }
  float fade = 1.0 - 0.55 * clamp(hp.z / room.z, 0.0, 1.0);
  vec3 lamp = mix(vec3(1.0, 0.78, 0.50), vec3(0.82, 0.90, 1.0), step(0.7, h2));
  if (kind > 0.5) lamp = mix(vec3(1.0, 0.92, 0.78), vec3(0.85, 0.93, 1.0), step(0.5, h2));
  return rc * (uDayK * 0.2 * fade + on * lamp * (0.95 + 0.25 * cl) * (0.6 + 0.4 * fade));
}

//__SHOP__
void fcFacade(inout vec3 alb) {
  vec3 tint = alb;
  vec3 N = normalize(vFN);
  vec3 T = vec3(N.z, 0.0, -N.x); float tl = length(T); T = tl > 0.001 ? T / tl : vec3(1.0, 0.0, 0.0);
  vec3 Bv = normalize(cross(N, T));
  vec3 V = normalize(vFW - cameraPosition);
  vec3 vt = vec3(dot(V, T), dot(V, Bv), max(-dot(V, N), 0.05));
  vec2 cs = vFAux.y > 0.0 ? vFAux.yz : uCell;
  vec2 g = vFUv * uGrid; vec2 cell = floor(g); vec2 pm = (g - cell) * cs;
  float seed = floor(vFAux.x * 255.0 + 0.5);
  float vr = vFAux.w;
  float along = dot(vFW, T);
  vec2 wuv = vec2(along, vFW.y) * uWallP.xy;
  vec4 wt = texture2D(uWall, wuv);
  vec3 wall = wt.rgb * tint;
  #ifdef FC_MORTAR
  wall = mix(vec3(0.50, 0.48, 0.45), wall, smoothstep(0.62, 0.92, wt.a));
  #endif
  float hgt = g.y * cs.y;
  float gn = fvn(vec2(along * 0.35 + seed, vFW.y * 0.27));
  float streak = fvn(vec2(along * 2.3 + seed * 3.0, vFW.y * 0.11));
  wall *= 1.0 - uWallP.w * (0.18 * gn + 0.24 * streak * streak);
  wall *= mix(0.72, 1.0, smoothstep(0.0, 1.4, hgt));
  // rising damp and splash-back along the base, with a ragged top edge
  float damp = 1.0 - smoothstep(0.25, 0.75 + 0.6 * fvn(vec2(along * 0.7 + seed, 3.0)), vFW.y);
  wall *= 1.0 - (0.22 + 0.25 * uWallP.w) * damp * (0.6 + 0.4 * fvn(vec2(along * 3.0, vFW.y * 4.0)));
  // broad soot and weathering patches higher up
  wall *= 1.0 - uWallP.w * 0.22 * smoothstep(0.55, 0.85, fvn(vec2(along * 0.12 + seed * 1.7, vFW.y * 0.09)));
  fcRough = uPane.z; fcMetal = 0.0; fcNk = 0.0;
  vec3 wash = wall * vec3(1.0, 0.72, 0.42) * (uNight * 0.11 * smoothstep(11.0, 0.5, vFW.y));
  fcEmi = wash;
  #ifdef FC_NORMAL
  vec3 tn = texture2D(uWallN, wuv).xyz * 2.0 - 1.0; tn.xy *= uWallP.z;
  fcN = normalize(T * tn.x + Bv * tn.y + N * tn.z); fcNk = 1.0;
  #endif
  vec2 id = cell + seed;

  #ifdef FC_CURTAIN
  // curtain-wall systems: 0 plain, 1 deep fins, 2 tall spandrels, 3 slim mullions, 4 ribbon windows with stone bands,
  // 5 fritted glass, 6 two-tone panels, 7 paired vertical fins, 8 bronze mirror glass
  float sp = uWin.z; float mw = uFrame.a; float fin = 1.0; float mir = uGlass.a; float vfin = 0.0;
  vec3 spc = tint * 0.3; float spRough = 0.25; vec3 mull = mix(vec3(0.30, 0.31, 0.33), tint * 0.5, 0.35);
  if (vr > 0.5 && vr < 1.5) { sp = 0.05; fin = 2.4; }
  else if (vr > 1.5 && vr < 2.5) sp = min(0.52, sp * 1.9);
  else if (vr > 2.5 && vr < 3.5) { sp *= 0.6; mw *= 0.6; }
  else if (vr > 3.5 && vr < 4.5) { sp = 0.44; spc = mix(vec3(0.74, 0.72, 0.68), tint * 0.8, 0.25) * (0.92 + 0.08 * fh(vec2(cell.y, 2.0))); spRough = 0.8; mw *= 0.7; mull = vec3(0.16, 0.17, 0.19); }
  else if (vr > 4.5 && vr < 5.5) { sp = 0.12; mir *= 0.75; }
  else if (vr > 5.5 && vr < 6.5) { mir *= 0.85 + 0.4 * step(0.5, fh(id + 31.0)); }
  else if (vr > 6.5 && vr < 7.5) { fin = 1.8; vfin = 1.0; mull = mix(vec3(0.55, 0.52, 0.46), tint * 0.4, 0.2); }
  else if (vr > 7.5 && vr < 8.5) { mir = min(0.85, mir + 0.32); mull = vec3(0.24, 0.2, 0.16); }
  vec3 tn2 = tint / max(max(tint.r, max(tint.g, tint.b)), 0.001);
  if (vr > 7.5 && vr < 8.5) tn2 = vec3(1.0, 0.78, 0.5);
  vec2 q = pm + vt.xy / vt.z * 0.06;
  float dx = min(pm.x, cs.x - pm.x), dy = min(pm.y, cs.y - pm.y);
  // panels are never perfectly flat: each one tilts the reflection a little
  vec3 R = reflect(V, N); R.y += (fh(id + 0.7) - 0.5) * 0.04; R.x += (fh(id + 1.9) - 0.5) * 0.04;
  R.xz += (fvn(vec2(along * 0.9, vFW.y * 0.6) + seed) - 0.5) * 0.02;
  vec3 refl = fcSky(R, seed);
  float fres = 0.05 + 0.95 * pow(1.0 - vt.z, 4.0);
  // rain stains below each spandrel and a darker band at the very base
  float stain = (1.0 - smoothstep(0.0, 0.9, pm.y - sp * cs.y)) * fvn(vec2(along * 6.0, 1.0) + seed) * uWallP.w * 0.6;
  if (vfin > 0.5 && abs(dx - 0.42) < 0.07) { alb = mull * 1.1; fcRough = 0.5; fcMetal = 0.5; fcN = N; fcNk = 1.0; fcEmi = refl * 0.06; return; }
  if (dx < mw * fin || dy < mw * 0.8 || abs(pm.y - sp * cs.y) < mw * 0.6) {
    // mullions and transoms are rounded extrusions: tilt the normal across them so they catch the light
    vec3 bn = dx < mw * fin ? T * sign(cs.x * 0.5 - pm.x) * (1.0 - dx / (mw * fin)) : Bv * sign(cs.y * 0.5 - pm.y) * (1.0 - min(dy, abs(pm.y - sp * cs.y)) / (mw * 0.8));
    alb = mull * (0.9 + 0.1 * fh(id)); fcRough = 0.38; fcMetal = 0.65; fcN = normalize(N - bn * 0.9); fcNk = 1.0; fcEmi = refl * 0.05; return;
  }
  if (pm.y < sp * cs.y) {
    alb = spc * (1.0 - 0.18 * fvn(vec2(along * 2.0, vFW.y * 0.5) + seed)); fcRough = spRough; fcMetal = vr > 3.5 && vr < 4.5 ? 0.0 : 0.2; fcN = N; fcNk = 1.0;
    fcEmi = refl * (vr > 3.5 && vr < 4.5 ? vec3(0.02) : tn2 * (0.10 + 0.5 * fres)); return;
  }
  float fl = fh(vec2(cell.y, seed));
  float litP = uLook.x * (0.3 + 1.5 * fl * step(0.3, fh(vec2(cell.y, seed + 2.0))));
  float on = step(fh(vec2(floor(cell.x / 3.0), cell.y) + seed + 2.2), litP) * step(0.12, fh(id + 2.9)) * smoothstep(0.1, 0.55, uNight + 0.3 * (fh(id + 6.1) - 0.5)) * fcPower();
  vec3 room = vec3(cs.x, cs.y, 7.0 + 5.0 * fh(id + 1.7));
  vec3 inner = fcRoom(q, vt, room, id, on, 0.0);
  float cover = step(0.6, fh(vec2(cell.y, seed + 5.0))) * fh(id + 9.1) * 0.6;
  if (pm.y > cs.y * (1.0 - cover)) inner = vec3(0.75, 0.75, 0.72) * (uDayK * 0.35 + on * 0.7);
  vec3 rc = refl * mix(vec3(0.8), tn2, 0.85) * (0.6 + 0.3 * fh(id + 15.0));
  if (vr > 5.5 && vr < 6.5) rc *= 0.8 + 0.45 * step(0.5, fh(id + 31.0));
  fcEmi = mix(inner * mix(vec3(1.0), tn2, 0.5), rc, clamp(fres + mir, 0.0, 1.0));
  if (vr > 4.5 && vr < 5.5) { vec2 fd = fract(pm * vec2(9.0, 9.0)) - 0.5; float fr = step(length(fd), 0.3) * smoothstep(0.55, 0.95, pm.y / cs.y); fcEmi = mix(fcEmi, vec3(0.72, 0.74, 0.74) * (uDayK * 0.85 + 0.05), fr * 0.8); }
  fcEmi *= 1.0 - stain;
  alb = tint * 0.04; fcRough = 0.05; fcMetal = 0.0; fcN = N; fcNk = 1.0;
  return;
  #endif

  #ifdef FC_SHOP
  // aux.w packs one-business flag (1), door (2: 0 none, 1 left, 2 right, 3 shuttered) and the business kind (x8)
  float code = floor(vr + 0.5);
  float one = mod(code, 2.0), dside = mod(floor(code / 2.0), 4.0), kind = floor(code / 8.0);
  vec2 aid = mix(id, vec2(seed, 1.0), one);
  float H = cs.y, W = cs.x;
  vec3 trim = uTrim.rgb;
  vec3 accent = 0.22 + 0.6 * vec3(fh(aid + 21.0), fh(aid + 22.0), fh(aid + 23.0));
  accent = mix(accent, vec3(dot(accent, vec3(0.33))), 0.4);
  float fascia = 0.72, riser = 0.5;
  vec2 p = pm;
  fcN = N; fcNk = 1.0;
  float grime = fvn(vec2(along * 1.7, p.y * 3.0) + seed);
  if (p.y > H - fascia) { alb = accent * (0.75 + 0.25 * smoothstep(H - fascia, H, p.y)) * (0.9 + 0.1 * grime); if (p.y < H - fascia + 0.06) alb *= 0.45; fcRough = 0.6; return; }
  if (min(p.x, W - p.x) < 0.17) { alb = mix(accent * 0.6, wall, 0.5) * (0.8 + 0.2 * step(0.03, min(p.x, W - p.x))); fcRough = 0.7; return; }
  if (dside > 2.5) {
    float sl = fract(p.y * 9.0);
    alb = vec3(0.40, 0.42, 0.44) * (0.68 + 0.32 * smoothstep(0.0, 0.55, sl)) * (0.75 + 0.3 * fvn(p * 2.3 + id));
    alb = mix(alb, accent, 0.25 * step(0.6, fh(id + 31.0)));
    alb *= 1.0 - 0.35 * smoothstep(0.6, 0.0, p.y) * grime;
    fcRough = 0.45; fcMetal = 0.4; return;
  }
  float doorW = 1.1; float dl = dside < 1.5 ? 0.3 : W - 0.3 - doorW;
  bool hasDoor = dside > 0.5;
  bool inDoor = hasDoor && p.x > dl && p.x < dl + doorW && p.y < 2.4;
  vec2 w0; vec2 w1;
  if (inDoor) { w0 = vec2(dl + 0.09, 0.3); w1 = vec2(dl + doorW - 0.09, 2.3); }
  else {
    float xa = 0.26, xb = W - 0.26;
    if (hasDoor) { if (dside < 1.5) xa = dl + doorW + 0.1; else xb = dl - 0.1; }
    w0 = vec2(xa, riser); w1 = vec2(xb, H - fascia - 0.1);
  }
  vec2 dIn = min(p - w0, w1 - p);
  if (min(dIn.x, dIn.y) < 0.0) {
    if (inDoor && p.y < 0.3 && p.x > dl + 0.04 && p.x < dl + doorW - 0.04) { alb = vec3(0.55, 0.56, 0.58) * (0.85 + 0.15 * fract(p.x * 40.0)); fcRough = 0.35; fcMetal = 0.8; return; }
    alb = (p.y < riser && !inDoor) ? accent * 0.5 * (0.8 + 0.2 * step(0.5, fract(p.x * 1.6))) * (1.0 - 0.3 * grime * smoothstep(0.5, 0.0, p.y)) : (inDoor ? trim * 0.6 + 0.02 : trim);
    fcRough = 0.5; return;
  }
  // window bars on gun shops and most pawn shops
  if (!inDoor && (kind > 8.5 && kind < 9.5 || (kind > 3.5 && kind < 4.5 && fh(id + 61.0) < 0.7)) && fract(p.x / 0.14) < 0.16) { alb = vec3(0.12, 0.12, 0.13); fcRough = 0.5; fcMetal = 0.6; return; }
  float rv = inDoor ? 0.06 : 0.12;
  vec2 q = p + vt.xy / vt.z * rv; vec2 dq = min(q - w0, w1 - q);
  // window sticker / neon: picked by business kind. Atlas is 4 x 4; cells 0-3 and 8-11, 13-15 glow at night
  int ki = int(kind + 0.5);
  float da = DEC_A[ki], db = DEC_B[ki];
  float di = fh(id + 51.0) < 0.5 ? da : db;
  bool glowD = di < 3.5 || (di > 7.5 && di < 11.5) || di > 12.5;
  vec2 dctr = vec2(hasDoor && dside > 1.5 ? w1.x - 0.95 : w0.x + 0.95, min(w1.y - 0.45, w0.y + 1.35 + 0.4 * fh(id + 53.0)));
  vec2 du = (q - (dctr - vec2(0.62, 0.31))) / vec2(1.24, 0.62);
  vec2 duc = clamp(du, 0.0, 1.0);
  vec4 dc = texture2D(uDecal, vec2((mod(di, 4.0) + duc.x) * 0.25, (3.0 - floor(di / 4.0) + duc.y) * 0.25));
  if (min(dq.x, dq.y) < 0.0) { alb = trim * 0.7; return; }
  float lit = step(0.15, fh(id + 2.2));
  float on = (mix(0.1, 0.78, lit) * smoothstep(0.05, 0.4, uNight) + 0.3 * uDayK) * mix(0.05, 1.0, fcPower());
  vec3 room = vec3(W, H - 0.3, 5.0 + 3.5 * fh(id + 1.7));
  vec3 inner = fcShop(q, vt, room, kind, id, on);
  if (inDoor) {
    vec2 dd = (q - w0) / (w1 - w0);
    if (abs(p.y - 1.05) < 0.03 && dd.x > 0.08 && dd.x < 0.92) { alb = vec3(0.75); fcRough = 0.25; fcMetal = 0.9; return; }
    if (dd.x > (dside < 1.5 ? 0.62 : 0.12) && dd.x < (dside < 1.5 ? 0.88 : 0.38) && abs(p.y - 1.5) < 0.09) { alb = vec3(0.9, 0.88, 0.8); fcRough = 0.8; return; }
  }
  // frosted privacy band on the lower glass of laundromats, pharmacies, offices, salons, gyms and barbers
  float frost = (kind > 5.5 && kind < 6.5) || (kind > 11.5 && kind < 13.5) || (kind > 17.5 && kind < 18.5) || (kind > 19.5 && kind < 20.5) || kind > 22.5 ? 1.0 : 0.0;
  if (!inDoor && frost > 0.5 && p.y < riser + 0.55) { inner = mix(vec3(0.82, 0.84, 0.85), accent, step(riser + 0.47, p.y)) * (uDayK * 0.55 + on * 0.9); }
  float sfres = 0.05 + 0.95 * pow(1.0 - vt.z, 4.0);
  vec3 sR = reflect(V, N);
  fcEmi = mix(inner, fcSky(sR, seed) * uGlass.rgb, clamp(sfres + uGlass.a + 0.05 * grime, 0.0, 1.0));
  float dk = dc.a * step(0.0, min(du.x, du.y)) * step(max(du.x, du.y), 1.0) * step(0.3, fh(id + 52.0)) * (inDoor ? 0.0 : 1.0) * step(0.0, di);
  fcEmi = mix(fcEmi, dc.rgb * (uDayK * 0.7 + (glowD ? 1.7 * smoothstep(0.0, 0.3, uNight) * lit * fcPower() : 0.5 * on)), dk);
  alb = vec3(0.02); fcRough = 0.06;
  return;
  #endif

  #if !defined(FC_CURTAIN) && !defined(FC_SHOP)
  vec2 wsz = uWin.xy; float rv = uWin.w;
  float cw = cs.x; float px = pm.x;
  bool arch = false;
  if (vr > 0.5 && vr < 1.5) wsz.x = min(0.86, wsz.x * 1.5);
  else if (vr > 1.5 && vr < 2.5) { cw = cs.x * 0.5; float hf = step(cw, px); px -= hf * cw; id += hf * 0.37; wsz.x = min(0.7, wsz.x * 1.25); }
  else if (vr > 2.5 && vr < 3.5) arch = true;
  float rowOn = 1.0;
  if (uPane.w > 0.5) rowOn = step(abs(mod(cell.y, uPane.w) - 1.0), 0.1);
  if (vr > 8.5) rowOn = 0.0;                       // variant 9: blank wall
  vec2 w0 = vec2(cw * (0.5 - 0.5 * wsz.x), cs.y * uWin.z);
  vec2 w1 = vec2(cw * (0.5 + 0.5 * wsz.x), cs.y * (uWin.z + wsz.y));
  vec2 p = vec2(px, pm.y);
  vec2 dIn = min(p - w0, w1 - p);
  float hole = step(0.0, min(dIn.x, dIn.y)) * rowOn;
  float ar = (w1.x - w0.x) * 0.5; vec2 ac = vec2((w0.x + w1.x) * 0.5, w1.y - ar);
  if (arch && p.y > ac.y && length(p - ac) > ar) hole = 0.0;
  float acK = 0.0;
  if (uLook.w > 0.0 && rowOn > 0.5 && fh(id + 5.1) < uLook.w) { vec2 a = abs(p - vec2((w0.x + w1.x) * 0.5, w0.y + 0.14)); if (a.x < 0.36 && a.y < 0.22) { acK = 1.0; hole = 0.0; } }
  if (uLook.z > 0.0) { float pd = min(pm.x, cs.x - pm.x); float pk = step(pd, uLook.z * 0.5); wall = mix(wall, wall * 1.12 + 0.015, pk); wall *= 1.0 - 0.25 * (1.0 - pk) * smoothstep(uLook.z * 0.5 + 0.12, uLook.z * 0.5, pd); }
  if (uLook.y > 0.0) { float bk = step(pm.y, uLook.y); wall = mix(wall, wall * 1.1 + 0.015, bk); wall *= 1.0 - 0.3 * smoothstep(cs.y - 0.14, cs.y, pm.y); }
  if (hole > 0.5) {
    vec2 q = p + vt.xy / vt.z * rv;
    vec2 dq = min(q - w0, w1 - q);
    bool outside = min(dq.x, dq.y) < 0.0 || (arch && q.y > ac.y && length(q - ac) > ar);
    if (outside) {
      vec3 rn; float sh;
      if (dq.x < dq.y) { rn = q.x < w0.x ? T : -T; sh = 0.78; } else if (q.y < w0.y) { rn = Bv; sh = 1.0; } else { rn = -Bv; sh = 0.55; }
      alb = mix(wall, uTrim.rgb, 0.5) * sh; fcN = normalize(rn + N * 0.15); fcNk = 1.0;
      return;
    }
    vec2 wsize = w1 - w0; vec2 wq = (q - w0) / wsize;
    vec2 fr = fract(wq * uPane.xy); vec2 md = min(fr, 1.0 - fr) * wsize / uPane.xy;
    float fd = min(min(dq.x, dq.y), min(md.x, md.y));
    float headShade = 0.65 + 0.35 * smoothstep(0.0, 0.35, w1.y - q.y);
    fcN = N; fcNk = 1.0;
    #ifdef FC_DERELICT
    if (fh(id + 14.0) < 0.2) { float pl = fract(wq.y * 5.0); alb = vec3(0.34, 0.26, 0.18) * (0.7 + 0.3 * step(0.08, pl)) * (0.8 + 0.3 * fh(vec2(floor(wq.y * 5.0), id.x))) * headShade; fcRough = 0.9; return; }
    #endif
    if (fd < uFrame.a) { alb = uFrame.rgb * headShade; fcRough = 0.55; return; }
    float litP = uLook.x * (0.5 + fh(vec2(cell.y, seed)));
    float on = step(fh(id + 2.2), litP) * smoothstep(0.1, 0.55, uNight + 0.3 * (fh(id + 6.1) - 0.5)) * fcPower();
    vec3 room = vec3(cw, cs.y, 3.5 + 3.0 * fh(id + 1.7));
    vec3 inner = fcRoom(q, vt, room, id, on, 0.0);
    float hb = fh(id + 3.3);
    float cover = step(0.5, hb) * (0.15 + 0.75 * fh(id + 9.1));
    vec3 lampc = vec3(1.0, 0.8, 0.55);
    if (wq.y > 1.0 - cover) {
      float sl = 0.78 + 0.16 * step(0.5, fract(q.y * 16.0));
      vec3 bc = mix(vec3(0.80, 0.78, 0.72), vec3(0.56, 0.62, 0.66), step(0.85, fh(id + 8.8)));
      inner = bc * sl * (uDayK * 0.45 + on * lampc * 0.8);
    } else if (hb < 0.24) {
      float cx = abs(wq.x - 0.5);
      if (cx > 0.3 - 0.1 * hb) {
        vec3 cc = mix(vec3(0.7, 0.3, 0.25), vec3(0.3, 0.4, 0.6), fh(id + 12.0));
        cc = mix(cc, vec3(0.85, 0.82, 0.75), step(0.5, fh(id + 13.0)));
        inner = cc * (0.8 + 0.2 * sin(q.x * 40.0)) * (uDayK * 0.4 + on * lampc * 0.7);
      }
    }
    inner *= headShade;
    float fres = 0.05 + 0.95 * pow(1.0 - vt.z, 4.0);
    vec3 R = reflect(V, N); R.y += (fh(id + 0.7) - 0.5) * 0.04;
    fcEmi = mix(inner, fcSky(R, seed) * uGlass.rgb, clamp(fres + uGlass.a, 0.0, 1.0));
    alb = vec3(0.02); fcRough = 0.06;
    return;
  }
  if (rowOn > 0.5) {
    vec2 dO = max(w0 - p, p - w1); float dist = max(dO.x, dO.y);
    vec3 tc = uTrim.rgb * (0.8 + 0.4 * dot(tint, vec3(0.33)));
    if (!arch && dist < uTrim.a) wall = mix(wall, tc, 0.85);
    if (arch && abs(length(p - ac) - ar - uTrim.a * 0.5) < uTrim.a * 0.5 && p.y > ac.y) wall = mix(wall, tc, 0.85);
    if (p.x > w0.x - 0.1 && p.x < w1.x + 0.1) {
      if (p.y < w0.y && p.y > w0.y - 0.09) wall = tc * 1.08;
      else if (p.y <= w0.y - 0.09 && p.y > w0.y - 0.36) wall *= mix(0.6, 1.0, (w0.y - 0.09 - p.y) / 0.27);
      // rain streaks washed down from the sill
      if (p.y < w0.y - 0.09) { float sx = (p.x - w0.x) / (w1.x - w0.x); float sk = fvn(vec2(p.x * 14.0 + seed, 2.0)) * fvn(vec2(p.x * 31.0, p.y * 0.8 + seed)); wall *= 1.0 - uWallP.w * 1.1 * sk * smoothstep(-0.1, 0.25, min(sx, 1.0 - sx)) * smoothstep(0.0, w0.y * 0.9, p.y); }
    }
    #ifdef FC_SHUTTERS
    float sw = (w1.x - w0.x) * 0.3;
    float sx = max(w0.x - p.x, p.x - w1.x);
    if (sx > 0.03 && sx < 0.03 + sw && p.y > w0.y && p.y < w1.y) {
      vec3 sc = mix(vec3(0.10, 0.16, 0.14), vec3(0.14, 0.10, 0.08), fh(vec2(seed, 3.0)));
      sc = mix(sc, vec3(0.08, 0.10, 0.18), step(0.66, fh(vec2(seed, 4.0))));
      wall = sc * (0.75 + 0.5 * step(0.4, fract(p.y * 9.0)));
    }
    #endif
    if (acK > 0.5) { vec2 a = abs(p - vec2((w0.x + w1.x) * 0.5, w0.y + 0.14)); wall = vec3(0.60, 0.60, 0.57) * (0.72 + 0.28 * step(0.45, fract(p.y * 24.0))) * (0.85 + 0.15 * step(a.x, 0.32)); }
  }
  alb = wall;
  #endif
}
`;

function inject(mat, uniforms, std) {
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.uniforms.uNight = FX.uNight; sh.uniforms.uDayK = FX.uDayK; sh.uniforms.uSkyH = FX.uSkyH; sh.uniforms.uSkyZ = FX.uSkyZ; sh.uniforms.uDark = FX.uDark;
    sh.uniforms.uHoleA = FX.uHoleA; sh.uniforms.uHoleB = FX.uHoleB; sh.uniforms.uHoleN = FX.uHoleN;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aux;\nvarying vec3 vFW; varying vec3 vFN; varying vec4 vFAux; varying vec2 vFUv;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFW = (modelMatrix * vec4(transformed, 1.0)).xyz; vFN = normalize(mat3(modelMatrix) * normal); vFAux = aux; vFUv = uv;');
    let f = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + PARS.replace('//__SHOP__', '#ifdef FC_SHOP\n' + SHOP_GLSL + '\n#endif'))
      .replace('#include <color_fragment>', '#include <color_fragment>\nif (uHoleN > 0 && fcHole(vFW)) discard;\nfcFacade(diffuseColor.rgb);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nif (fcNk > 0.5) normal = normalize((viewMatrix * vec4(fcN, 0.0)).xyz);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += fcEmi;');
    if (std) f = f.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = fcRough;').replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = fcMetal;');
    sh.fragmentShader = f;
  };
}

// A plain city material that also gives way inside the facade holes (world/inworld.js): the painted front door of a house
// and the roll-up door of a warehouse, which the real door of the room loaded behind them replaces.
export function holeOnly(mat, key) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uHoleA = FX.uHoleA; sh.uniforms.uHoleB = FX.uHoleB; sh.uniforms.uHoleN = FX.uHoleN;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vHW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvHW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vHW; uniform vec4 uHoleA[16]; uniform vec4 uHoleB[16]; uniform int uHoleN;\nbool fcHole(vec3 w) { for (int i = 0; i < 16; i++) { if (i >= uHoleN) break; vec4 a = uHoleA[i]; vec4 b = uHoleB[i]; if (w.x > a.x && w.x < a.z && w.z > a.y && w.z < a.w && w.y > b.x && w.y < b.y) return true; } return false; }')
      .replace('#include <color_fragment>', '#include <color_fragment>\nif (uHoleN > 0 && fcHole(vHW)) discard;');
  };
  mat.customProgramCacheKey = () => 'hole' + key;
  return mat;
}

const v4 = (a, b, c, d) => new THREE.Vector4(a, b, c, d);
const col4 = (hex, a) => { const c = new THREE.Color(hex); return new THREE.Vector4(c.r, c.g, c.b, a); };

// o: { wall:{map,normal}, tile (m), nrm, grime, grid:[x,y], cell:[w,h], win:[w,h,sill,reveal], glass:[hex, mirror], trim:[hex,width], frame:[hex,width],
//      lit, band, pier, ac, panes:[x,y], rough, rows, mode:'curtain'|'shop', mortar, shutters, derelict, decal }
export function facadeMaterial(q, o) {
  const std = q.level >= 1;
  const mat = std ? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0 }) : new THREE.MeshLambertMaterial({ vertexColors: true });
  const defs = {};
  if (o.mode === 'curtain') defs.FC_CURTAIN = 1;
  if (o.mode === 'shop') defs.FC_SHOP = 1;
  if (o.mortar) defs.FC_MORTAR = 1;
  if (o.shutters) defs.FC_SHUTTERS = 1;
  if (o.derelict) defs.FC_DERELICT = 1;
  if (std && o.wall.normal) defs.FC_NORMAL = 1;
  mat.defines = Object.assign(mat.defines || {}, defs);
  const tile = o.tile || 3;
  const u = {
    uWall: { value: o.wall.map }, uWallN: { value: o.wall.normal || null }, uDecal: { value: o.decal || null },
    uWallP: { value: v4(1 / tile, 1 / tile, o.nrm ?? 1, o.grime ?? 0.3) },
    uGrid: { value: new THREE.Vector2(o.grid[0], o.grid[1]) }, uCell: { value: new THREE.Vector2(o.cell[0], o.cell[1]) },
    uWin: { value: v4(...(o.win || [0.5, 0.5, 0.25, 0.2])) },
    uGlass: { value: col4(o.glass ? o.glass[0] : 0xd8ecf4, o.glass ? o.glass[1] : 0.12) },
    uTrim: { value: col4(o.trim ? o.trim[0] : 0xd8d4c8, o.trim ? o.trim[1] : 0.08) },
    uFrame: { value: col4(o.frame ? o.frame[0] : 0xe8e8e4, o.frame ? o.frame[1] : 0.045) },
    uLook: { value: v4(o.lit ?? 0.35, o.band ?? 0, o.pier ?? 0, o.ac ?? 0) },
    uPane: { value: v4(o.panes ? o.panes[0] : 2, o.panes ? o.panes[1] : 2, o.rough ?? 0.9, o.rows ?? 0) },
  };
  inject(mat, u, std);
  mat.customProgramCacheKey = () => 'facade' + (std ? 's' : 'l');
  mat.userData.facade = u;
  return mat;
}

// Roads, sidewalks and yards: large-scale tonal variation, damp darkening and puddles that mirror the sky when it rains.
export function patchGround(mat, o = {}) {
  const std = !!mat.isMeshStandardMaterial;
  mat.defines = Object.assign(mat.defines || {}, { G_PUD: (o.puddles ?? 1).toFixed(2), G_REFL: (o.refl ?? (std ? 0.3 : 1)).toFixed(2), G_VAR: (o.vary ?? 0.28).toFixed(2) });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uWet = FX.uWet; sh.uniforms.uNoise = FX.uNoise; sh.uniforms.uSkyH = FX.uSkyH; sh.uniforms.uSkyZ = FX.uSkyZ; sh.uniforms.uCutA = FX.uCutA; sh.uniforms.uCutN = FX.uCutN;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    let f = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uWet; uniform sampler2D uNoise; uniform vec3 uSkyH; uniform vec3 uSkyZ; varying vec3 vGW; float gPud = 0.0; float gDamp = 0.0;\n' + CUT_GLSL)
      .replace('#include <color_fragment>', `#include <color_fragment>
      if (uCutN > 0 && gCut(vGW)) discard;
      { vec4 n1 = texture2D(uNoise, vGW.xz * 0.013); vec4 n2 = texture2D(uNoise, vGW.xz * 0.071 + 0.31);
        float n = n1.r * 0.7 + n2.g * 0.3;
        gPud = smoothstep(0.64 - uWet * 0.1, 0.70 - uWet * 0.1, n) * smoothstep(0.2, 0.6, uWet) * G_PUD;
        gDamp = uWet * (0.6 + 0.4 * n2.r);
        diffuseColor.rgb *= (1.0 - G_VAR * 0.5) + G_VAR * n1.b;
        diffuseColor.rgb *= mix(1.0, 0.5, gDamp) * (1.0 - 0.35 * gPud); }`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(mix(normal, nonPerturbedNormal, gPud));')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      { vec3 Vw = normalize(vGW - cameraPosition); float fr = pow(1.0 - max(-Vw.y, 0.0), 5.0);
        vec3 sky = mix(uSkyH, uSkyZ, smoothstep(0.0, 0.7, -Vw.y));
        totalEmissiveRadiance += sky * (0.02 + 0.55 * fr) * (gPud * 0.8 + gDamp * 0.05) * G_REFL; }`);
    if (std) f = f.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.5, gDamp * 0.85); roughnessFactor = mix(roughnessFactor, 0.1, gPud);');
    sh.fragmentShader = f;
  };
  mat.customProgramCacheKey = () => 'ground' + (std ? 's' : 'l');
  return mat;
}
