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
};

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
  fcRough = uPane.z; fcMetal = 0.0; fcNk = 0.0;
  vec3 wash = wall * vec3(1.0, 0.72, 0.42) * (uNight * 0.11 * smoothstep(11.0, 0.5, vFW.y));
  fcEmi = wash;
  #ifdef FC_NORMAL
  vec3 tn = texture2D(uWallN, wuv).xyz * 2.0 - 1.0; tn.xy *= uWallP.z;
  fcN = normalize(T * tn.x + Bv * tn.y + N * tn.z); fcNk = 1.0;
  #endif
  vec2 id = cell + seed;

  #ifdef FC_CURTAIN
  float sp = uWin.z; float mw = uFrame.a; float fin = 1.0;
  if (vr > 0.5 && vr < 1.5) { sp = 0.05; fin = 2.4; }
  else if (vr > 1.5 && vr < 2.5) sp = min(0.52, sp * 1.9);
  else if (vr > 2.5) { sp *= 0.6; mw *= 0.6; }
  vec3 tn2 = tint / max(max(tint.r, max(tint.g, tint.b)), 0.001);
  vec2 q = pm + vt.xy / vt.z * 0.06;
  float dx = min(pm.x, cs.x - pm.x), dy = min(pm.y, cs.y - pm.y);
  vec3 R = reflect(V, N); R.y += (fh(id + 0.7) - 0.5) * 0.035; R.x += (fh(id + 1.9) - 0.5) * 0.035;
  vec3 refl = fcSky(R, seed);
  float fres = 0.05 + 0.95 * pow(1.0 - vt.z, 4.0);
  if (dx < mw * fin || dy < mw * 0.8 || abs(pm.y - sp * cs.y) < mw * 0.6) {
    alb = mix(vec3(0.30, 0.31, 0.33), tint * 0.5, 0.35); fcRough = 0.42; fcMetal = 0.6; fcN = N; fcNk = 1.0; fcEmi = refl * 0.05; return;
  }
  if (pm.y < sp * cs.y) {
    alb = tint * 0.3; fcRough = 0.25; fcMetal = 0.2; fcN = N; fcNk = 1.0; fcEmi = refl * tn2 * (0.10 + 0.5 * fres); return;
  }
  float fl = fh(vec2(cell.y, seed));
  float litP = uLook.x * (0.3 + 1.5 * fl * step(0.3, fh(vec2(cell.y, seed + 2.0))));
  float on = step(fh(vec2(floor(cell.x / 3.0), cell.y) + seed + 2.2), litP) * step(0.12, fh(id + 2.9)) * smoothstep(0.1, 0.55, uNight + 0.3 * (fh(id + 6.1) - 0.5)) * fcPower();
  vec3 room = vec3(cs.x, cs.y, 7.0 + 5.0 * fh(id + 1.7));
  vec3 inner = fcRoom(q, vt, room, id, on, 0.0);
  float cover = step(0.6, fh(vec2(cell.y, seed + 5.0))) * fh(id + 9.1) * 0.6;
  if (pm.y > cs.y * (1.0 - cover)) inner = vec3(0.75, 0.75, 0.72) * (uDayK * 0.35 + on * 0.7);
  fcEmi = mix(inner * mix(vec3(1.0), tn2, 0.5), refl * mix(vec3(0.8), tn2, 0.85) * (0.6 + 0.3 * fh(id + 15.0)), clamp(fres + uGlass.a, 0.0, 1.0));
  alb = tint * 0.04; fcRough = 0.05; fcMetal = 0.0; fcN = N; fcNk = 1.0;
  return;
  #endif

  #ifdef FC_SHOP
  float hk = fh(id + 0.5);
  float one = step(0.5, vr);                       // variant 1: the whole front is one business (no shutters, one paint colour)
  vec2 aid = mix(id, vec2(seed, 1.0), one);
  if (one > 0.5) hk = 0.2 + 0.8 * hk;
  float H = cs.y, W = cs.x;
  vec3 trim = uTrim.rgb;
  vec3 accent = 0.22 + 0.6 * vec3(fh(aid + 21.0), fh(aid + 22.0), fh(aid + 23.0));
  accent = mix(accent, vec3(dot(accent, vec3(0.33))), 0.4);
  float fascia = 0.72, riser = 0.5;
  vec2 p = pm;
  fcN = N; fcNk = 1.0;
  if (p.y > H - fascia) { alb = accent * (0.75 + 0.25 * smoothstep(H - fascia, H, p.y)); if (p.y < H - fascia + 0.06) alb *= 0.45; fcRough = 0.6; return; }
  if (min(p.x, W - p.x) < 0.17) { alb = mix(accent * 0.6, wall, 0.5) * (0.8 + 0.2 * step(0.03, min(p.x, W - p.x))); fcRough = 0.7; return; }
  if (hk < 0.13) {
    float sl = fract(p.y * 9.0);
    alb = vec3(0.40, 0.42, 0.44) * (0.68 + 0.32 * smoothstep(0.0, 0.55, sl)) * (0.8 + 0.25 * fvn(p * 2.3 + id));
    alb = mix(alb, accent, 0.25 * step(0.6, fh(id + 31.0)));
    fcRough = 0.45; fcMetal = 0.4; return;
  }
  float doorW = 1.05; float dl = hk < 0.56 ? 0.32 : W - 0.32 - doorW;
  bool hasDoor = W > 3.2;
  bool inDoor = hasDoor && p.x > dl && p.x < dl + doorW && p.y < 2.36;
  vec2 w0; vec2 w1;
  if (inDoor) { w0 = vec2(dl + 0.07, 0.08); w1 = vec2(dl + doorW - 0.07, 2.28); }
  else {
    float xa = 0.26, xb = W - 0.26;
    if (hasDoor) { if (hk < 0.56) xa = dl + doorW + 0.08; else xb = dl - 0.08; }
    w0 = vec2(xa, riser); w1 = vec2(xb, H - fascia - 0.1);
  }
  vec2 dIn = min(p - w0, w1 - p);
  if (min(dIn.x, dIn.y) < 0.0) {
    alb = (p.y < riser && !inDoor) ? accent * 0.5 * (0.8 + 0.2 * step(0.5, fract(p.x * 1.6))) : trim;
    fcRough = 0.5; return;
  }
  float rv = inDoor ? 0.06 : 0.12;
  vec2 q = p + vt.xy / vt.z * rv; vec2 dq = min(q - w0, w1 - q);
  // decal coordinates are continuous so the lookup can sit outside the branches
  float di = floor(fh(id + 51.0) * 8.0);
  vec2 dctr = vec2(w0.x + 0.95, w1.y - 0.5);
  vec2 du = (q - (dctr - vec2(0.62, 0.31))) / vec2(1.24, 0.62);
  vec2 duc = clamp(du, 0.0, 1.0);
  vec4 dc = texture2D(uDecal, vec2((mod(di, 4.0) + duc.x) * 0.25, (1.0 - floor(di / 4.0) + duc.y) * 0.5 - 0.0));
  if (min(dq.x, dq.y) < 0.0) { alb = trim * 0.7; return; }
  float open = step(0.22, fh(id + 2.2));
  float on = (mix(0.08, 0.72, open) * smoothstep(0.05, 0.4, uNight) + 0.25 * uDayK * open) * mix(0.05, 1.0, fcPower());
  vec3 room = vec3(W, H - 0.3, 5.0 + 4.0 * fh(id + 1.7));
  vec3 inner = fcRoom(q, vt, room, id, on, 1.0);
  if (inDoor) {
    vec2 dd = (q - w0) / (w1 - w0);
    if (abs(dd.y - 0.47) < 0.014 && dd.x > 0.1 && dd.x < 0.9) { alb = vec3(0.7); fcRough = 0.3; fcMetal = 0.8; return; }
  } else {
    vec2 d1 = p + vt.xy / vt.z * 0.55;
    float dg = d1.x * 2.2; float dii = floor(dg); float dw = fract(dg);
    float dh = riser + 0.25 + 0.9 * fh(vec2(dii, id.x + id.y));
    if (d1.y < dh && dw > 0.14 && dw < 0.86 && fh(vec2(dii, id.y + 31.0)) > 0.3)
      inner = (0.3 + 0.7 * vec3(fh(vec2(dii, id.x + 41.0)), fh(vec2(dii, id.x + 42.0)), fh(vec2(dii, id.x + 43.0)))) * (uDayK * 0.5 + on);
  }
  float sfres = 0.05 + 0.95 * pow(1.0 - vt.z, 4.0);
  vec3 sR = reflect(V, N);
  fcEmi = mix(inner, fcSky(sR, seed) * uGlass.rgb, clamp(sfres + uGlass.a, 0.0, 1.0));
  float dk = dc.a * step(0.0, min(du.x, du.y)) * step(max(du.x, du.y), 1.0) * step(0.4, fh(id + 52.0)) * (inDoor ? 0.0 : 1.0);
  fcEmi = mix(fcEmi, dc.rgb * (uDayK * 0.7 + (di < 3.5 ? 1.7 * smoothstep(0.0, 0.3, uNight) * fcPower() : 0.5 * on)), dk);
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
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aux;\nvarying vec3 vFW; varying vec3 vFN; varying vec4 vFAux; varying vec2 vFUv;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFW = (modelMatrix * vec4(transformed, 1.0)).xyz; vFN = normalize(mat3(modelMatrix) * normal); vFAux = aux; vFUv = uv;');
    let f = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + PARS)
      .replace('#include <color_fragment>', '#include <color_fragment>\nfcFacade(diffuseColor.rgb);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nif (fcNk > 0.5) normal = normalize((viewMatrix * vec4(fcN, 0.0)).xyz);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += fcEmi;');
    if (std) f = f.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = fcRough;').replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = fcMetal;');
    sh.fragmentShader = f;
  };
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
    sh.uniforms.uWet = FX.uWet; sh.uniforms.uNoise = FX.uNoise; sh.uniforms.uSkyH = FX.uSkyH; sh.uniforms.uSkyZ = FX.uSkyZ;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    let f = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uWet; uniform sampler2D uNoise; uniform vec3 uSkyH; uniform vec3 uSkyZ; varying vec3 vGW; float gPud = 0.0; float gDamp = 0.0;')
      .replace('#include <color_fragment>', `#include <color_fragment>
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
