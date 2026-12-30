'use strict';
/* Collects boxes, cylinders and lathes into one buffer per material, so a furnished room is a handful of draw calls. */
const _c = (h => { const cache = {}; return k => cache[k] || (cache[k] = new THREE.Color(k)); })();

class Geo {
  constructor() { this.b = {}; this.m = new THREE.Matrix4(); this.st = []; this.seed = 1; }
  at(x, y, z, ry = 0, rx = 0, rz = 0) {
    this.st.push(this.m.clone());
    this.m.multiply(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(1, 1, 1)));
    return this;
  }
  pop() { this.m = this.st.pop(); return this; }
  buf(k) { return this.b[k] || (this.b[k] = { p: [], n: [], u: [], c: [] }); }
  vert(B, x, y, z, nx, ny, nz, u, v, r, g, b) {
    const e = this.m.elements;
    B.p.push(e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]);
    B.n.push(e[0] * nx + e[4] * ny + e[8] * nz, e[1] * nx + e[5] * ny + e[9] * nz, e[2] * nx + e[6] * ny + e[10] * nz);
    B.u.push(u, v); B.c.push(r, g, b);
  }
  tint(col, j = 0.12) { const c = _c(col), k = 1 + (hash2(this.seed++, 5) - 0.5) * j * 2; return [c.r * k, c.g * k, c.b * k]; }
  /* four corners, counter-clockwise from outside */
  quad(mat, a, b, c, d, uv, cols) {
    const B = this.buf(mat), ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const P_ = [a, b, c, d];
    for (const i of [0, 1, 2, 0, 2, 3]) this.vert(B, P_[i][0], P_[i][1], P_[i][2], nx, ny, nz, uv[i][0], uv[i][1], cols[i][0], cols[i][1], cols[i][2]);
  }
  /* y is the bottom of the box */
  box(mat, w, h, d, x, y, z, col, j) {
    const t = this.tint(col, j), T = [t, t, t, t], x0 = x - w / 2, x1 = x + w / 2, y1 = y + h, z0 = z - d / 2, z1 = z + d / 2, o = hash2(this.seed, 8) * 3;
    const q = (a, b, c, e, s, r) => this.quad(mat, a, b, c, e, [[o, o], [o + s, o], [o + s, o + r], [o, o + r]], T);
    q([x0, y, z1], [x1, y, z1], [x1, y1, z1], [x0, y1, z1], w, h); q([x1, y, z0], [x0, y, z0], [x0, y1, z0], [x1, y1, z0], w, h);
    q([x1, y, z1], [x1, y, z0], [x1, y1, z0], [x1, y1, z1], d, h); q([x0, y, z0], [x0, y, z1], [x0, y1, z1], [x0, y1, z0], d, h);
    q([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], w, d); q([x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1], w, d);
    return this;
  }
  mesh(mat, g, col, us = 1, vs = 1, j) {
    const t = this.tint(col, j); if (g.index) g = g.toNonIndexed();
    const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv, B = this.buf(mat);
    for (let i = 0; i < p.count; i++) this.vert(B, p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i), u ? u.getX(i) * us : 0, u ? u.getY(i) * vs : 0, t[0], t[1], t[2]);
    return this;
  }
  /* upright cylinder, y at the bottom */
  cyl(mat, rt, rb, h, x, y, z, col, seg = 12, open = false) {
    this.at(x, y + h / 2, z); this.mesh(mat, new THREE.CylinderGeometry(rt, rb, h, seg, 1, open), col, Math.max(1, Math.round(TAU * rb)), h); return this.pop();
  }
  /* cylinder between two points */
  rod(mat, r, a, b, col, seg = 8) {
    const A = new THREE.Vector3(...a), D = new THREE.Vector3(...b).sub(A), L = D.length();
    this.st.push(this.m.clone());
    this.m.multiply(new THREE.Matrix4().compose(A.addScaledVector(D, 0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), D.normalize()), new THREE.Vector3(1, 1, 1)));
    this.mesh(mat, new THREE.CylinderGeometry(r, r, L, seg, 1), col, 1, L); return this.pop();
  }
  ball(mat, r, x, y, z, col, sx = 1, sy = 1, sz = 1, seg = 12) {
    const g = new THREE.SphereGeometry(r, seg, Math.max(6, seg * 0.7 | 0)); g.scale(sx, sy, sz); g.computeVertexNormals();
    this.at(x, y, z); this.mesh(mat, g, col, 2, 1); return this.pop();
  }
  ring(mat, R, r, x, y, z, col, rx = Math.PI / 2, ry = 0, seg = 20) { this.at(x, y, z, ry, rx); this.mesh(mat, new THREE.TorusGeometry(R, r, 6, seg), col, 6, 1); return this.pop(); }
  lathe(mat, pts, x, y, z, col, seg = 20) { this.at(x, y, z); this.mesh(mat, new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), seg), col, 3, 1); return this.pop(); }
  build(mat, bake) {
    const B = this.b[mat]; if (!B) return null;
    const g = new THREE.BufferGeometry(), n = B.p.length / 3;
    g.setAttribute('position', new THREE.Float32BufferAttribute(B.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(B.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(B.u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(B.c, 3));
    const k = new Float32Array(n * 3), o = [0, 0, 0];
    if (bake) for (let i = 0; i < n; i++) { bake(B.p[i * 3], B.p[i * 3 + 1], B.p[i * 3 + 2], B.n[i * 3], B.n[i * 3 + 1], B.n[i * 3 + 2], o); k[i * 3] = o[0]; k[i * 3 + 1] = o[1]; k[i * 3 + 2] = o[2]; }
    g.setAttribute('bake', new THREE.BufferAttribute(k, 3));
    return g;
  }
  /* A group with one mesh per material. */
  group(bake, shadow = true) {
    const G = new THREE.Group();
    for (const k of Object.keys(this.b)) { const m = new THREE.Mesh(this.build(k, bake), MAT[k]); m.castShadow = shadow && k !== 'glow' && k !== 'glass' && k !== 'moon'; m.receiveShadow = k !== 'glow' && k !== 'moon'; m.matKey = k; G.add(m); }
    return G;
  }
}

/* ---- materials ----------------------------------------------------------- */
const MAT = {};
const uAmb = { value: new THREE.Color(0, 0, 0) };          // flat light for things that move between rooms
/* Adds the baked per-vertex light, shaped by the normal map so walls keep their relief in the dark. */
function withBake(m) {
  m.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 bake; varying vec3 vBake; varying vec2 vAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvBake = bake; vAt = (modelMatrix * vec4(position, 1.)).xz;'); Object.assign(s.uniforms, { uHouse, uNear });
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vBake; varying vec2 vAt; uniform float uHouse; uniform vec4 uNear;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nfloat bk = clamp(1.0 + dot(normal - geometryNormal, normalize(vec3(0.5, 0.8, 0.2))) * 1.1, 0.25, 1.9);\ntotalEmissiveRadiance += diffuseColor.rgb * vBake * bk * uHouse * mix(1. - uNear.z, 1., smoothstep(1.5, 7., distance(vAt, uNear.xy)));');
  };
  m.customProgramCacheKey = () => 'bake';
  return m;
}
function makeMaterials(renderer) {
  /* a dim sky-and-lamp surround, so brass and glass have something to reflect */
  const es = new THREE.Scene(), pm = new THREE.PMREMGenerator(renderer), put = (c, w, h, x, y, z) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); es.add(m); };
  es.background = new THREE.Color('#1a0f16'); put('#ffd9c4', 5, 3, -6, 3, -4); put('#ffc98c', 1.6, 2.4, 5, 1, 4); put('#8a5a72', 12, 2, 0, 6, 0); put('#c98a9a', 1, 6, 4, 0, -6);
  const env = pm.fromScene(es, 0.03).texture; pm.dispose();
  const std = (tex, rough, metal, o = {}) => withBake(new THREE.MeshStandardMaterial(Object.assign({ map: TEX[tex].map, normalMap: TEX[tex].normal, roughness: rough, metalness: metal, vertexColors: true }, o)));
  MAT.plaster = std('plaster', 0.8, 0); MAT.marble = std('marble', 0.28, 0.05); MAT.brick = std('brick', 0.9, 0); MAT.concrete = std('concrete', 0.75, 0); MAT.mosaic = std('mosaic', 0.25, 0.05);
  MAT.checker = std('checker', 0.2, 0.08); MAT.parquet = std('parquet', 0.45, 0); MAT.carpet = std('carpet', 0.98, 0); MAT.rubber = std('rubber', 0.85, 0);
  MAT.wood = std('wood', 0.5, 0); MAT.metal = std('metal', 0.38, 0.25); MAT.brass = std('metal', 0.24, 0.8); MAT.cloth = std('cloth', 0.9, 0, { side: THREE.DoubleSide });
  MAT.moon = new THREE.MeshBasicMaterial({ vertexColors: true }); MAT.glow = new THREE.MeshBasicMaterial({ vertexColors: true });
  MAT.glow.onBeforeCompile = s => { Object.assign(s.uniforms, { uHouse, uNear }); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = (modelMatrix * vec4(position, 1.)).xz;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vAt; uniform float uHouse; uniform vec4 uNear;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= 1.7 * uHouse * mix(1. - uNear.z, 1., smoothstep(1.5, 7., distance(vAt, uNear.xy)));'); };
  /* pictures of him, taken once he exists */
  const rt = (w, h) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter }); MAT.shots = { portrait: rt(300, 348), film: rt(580, 250) }; MAT.portrait = withBake(new THREE.MeshStandardMaterial({ map: MAT.shots.portrait.texture, vertexColors: true, roughness: 0.6 })); MAT.film = new THREE.MeshBasicMaterial({ map: MAT.shots.film.texture, vertexColors: true });
  MAT.env = env; MAT.gilt = vaneMaterial(env); MAT.gilt.userData.uAmb.value.setRGB(0.004, 0.003, 0.003);
  for (const k of ['brass', 'metal']) { MAT[k].envMap = env; MAT[k].envMapIntensity = k === 'brass' ? 0.4 : 0.12; }
  MAT.glass = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide, envMap: env, envMapIntensity: 0.5 });
}

/* ---- baked light --------------------------------------------------------- */
const STATIC_LIGHTS = [];
const addStatic = (x, y, z, col, k, r, sight = true) => STATIC_LIGHTS.push({ x, y, z, c: _c(col), k, r, sight });
/* does a piece of furniture stand between a light and a point? */
function propShade(near, l, x, y, z) {
  for (const p of near) {
    const dx = p.x - x, dz = p.z - z, lx = l.x - x, lz = l.z - z, L = Math.hypot(lx, lz); if (L < 0.2 || (Math.abs(dx) < p.hx + 0.02 && Math.abs(dz) < p.hz + 0.02) || (Math.abs(p.x - l.x) < p.hx + 0.02 && Math.abs(p.z - l.z) < p.hz + 0.02)) continue;
    if (!segBox(x, z, l.x, l.z, p)) continue; const t = clamp((dx * lx + dz * lz) / (L * L) - Math.min(p.hx, p.hz) / L, 0, 1), h = lerp(y, l.y, t); if (h < p.h) return 0.22;
  }
  return 1;
}
function bakeAt(R, propAO, solid) {
  const a = R.amb, [rx, rz, rw, rh] = R.r, near = STATIC_LIGHTS.filter(l => l.x > rx * C - l.r && l.x < (rx + rw) * C + l.r && l.z > rz * C - l.r && l.z < (rz + rh) * C + l.r), props = solid ? PROPS.filter(p => p.solid && p.h > 0.4 && p.region === R) : [];
  return (x, y, z, nx, ny, nz, o) => {
    let ao = 1; if (propAO) ao = 1.25 * lerp(0.42, 1, clamp(y / 0.7, 0, 1));
    const h = (0.72 + 0.38 * ny) * ao; o[0] = a[0] * h; o[1] = a[1] * h; o[2] = a[2] * h; const px = x + nx * 0.08, pz = z + nz * 0.08;
    for (const l of near) {
      const dx = l.x - x, dy = l.y - y, dz = l.z - z, d = Math.hypot(dx, dy, dz); if (d > l.r) continue;
      const nl = (dx * nx + dy * ny + dz * nz) / (d + 0.01) * 0.82 + 0.18; if (nl <= 0) continue;
      const LL = Math.hypot(l.x - px, l.z - pz); if (l.sight && LL > 0.1 && castGrid(l.x, l.z, px, pz, null) < LL - 0.05) continue;
      const f = 1.75 * l.k * nl * (1 - d / l.r) ** 1.8 * ao / (0.75 + d * 0.22) * (props.length ? propShade(props, l, px, y, pz) : 1); o[0] += l.c.r * f; o[1] += l.c.g * f; o[2] += l.c.b * f;
    }
  };
}
