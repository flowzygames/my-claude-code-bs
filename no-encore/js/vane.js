'use strict';
/* How Magnus Vane looks and moves. Limbs are aimed by direction, legs by where the feet land, so he never slides. */
const uHouse = { value: 1 }, uNear = { value: new THREE.Vector4(0, -99, 0, 0) };      // house lights; and where he is, because they dim around him

/* velvet, cracked gilding, combed hair and sequins, all worked out per pixel from his rest pose */
function vaneMaterial(env) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, envMap: env, envMapIntensity: 0.5, roughness: 0.6, metalness: 0 });
  m.userData = { uAmb: { value: new THREE.Color(0.05, 0.04, 0.045) }, uUnder: { value: new THREE.Color(0, 0, 0) }, uRim: { value: 0.35 }, uEye: { value: new THREE.Color(1, 0.9, 0.7) } };
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, m.userData, { uHouse }); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float kin; attribute vec3 bake; flat varying float vKin; varying vec3 vRest, vBake;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvKin = kin; vRest = position; vBake = bake;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
flat varying float vKin; varying vec3 vRest, vBake; uniform vec3 uAmb, uUnder, uEye; uniform float uRim, uHouse;
vec3 h3(vec3 p){ p = vec3(dot(p, vec3(127.1,311.7,74.7)), dot(p, vec3(269.5,183.3,246.1)), dot(p, vec3(113.5,271.9,124.6))); return fract(sin(p) * 43758.5453); }
float vn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(mix(h3(i).x,h3(i+vec3(1,0,0)).x,f.x),mix(h3(i+vec3(0,1,0)).x,h3(i+vec3(1,1,0)).x,f.x),f.y),mix(mix(h3(i+vec3(0,0,1)).x,h3(i+vec3(1,0,1)).x,f.x),mix(h3(i+vec3(0,1,1)).x,h3(i+vec3(1,1,1)).x,f.x),f.y),f.z); }
vec2 crackle(vec3 p){ vec3 i = floor(p), f = fract(p); float a = 9., b = 9.; for (int x=-1;x<=1;x++) for (int y=-1;y<=1;y++) for (int z=-1;z<=1;z++){ vec3 g = vec3(x,y,z), r = g + h3(i+g) - f; float d = dot(r,r); if (d < a) { b = a; a = d; } else if (d < b) b = d; } return vec2(sqrt(b) - sqrt(a), a); }
vec3 bump(vec3 n, vec3 v, float h){ vec3 dx = dFdx(v), dy = dFdy(v), r1 = cross(dy, n), r2 = cross(n, dx); float d = dot(dx, r1); vec3 g = sign(d) * (dFdx(h) * r1 + dFdy(h) * r2); return normalize(abs(d) * n - g); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
float K = floor(vKin + 0.5), rgh = 0.85, mtl = 0., bh = 0.; vec3 em = vec3(0.);
if (K == 0.) { float w = vn(vRest * 9.), pt = smoothstep(.075, .03, abs(fract(vRest.x * 30. + .5) - .5)); diffuseColor.rgb *= .6 + .6 * w; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.50, .34, .12), pt * .55); bh = vn(vRest * 260.) * .0006; rgh = .92 - .25 * pt; }
else if (K == 1.) { float ink = smoothstep(.10, .02, dot(vColor.rgb, vec3(.3, .5, .2))); vec2 c = crackle(vRest * 62. + vn(vRest * 30.) * 1.4); float big = vn(vRest * 26.) * .7 + vn(vRest * 60.) * .3, flake = smoothstep(.53, .66, big), line = (1. - smoothstep(.02, .10, c.x)) * smoothstep(.3, .6, vn(vRest * 14. + 7.)); vec3 skin = vec3(.30, .25, .25); diffuseColor.rgb = mix(diffuseColor.rgb, skin, flake * .82); diffuseColor.rgb *= 1. - .85 * line; mtl = .78 * (1. - flake) * (1. - line); rgh = mix(.34, .78, max(flake, line)) + .12 * vn(vRest * 180.); bh = -line * .0011 - flake * .0004 + vn(vRest * 150.) * .0002; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.012, .008, .01), ink); mtl *= 1. - ink; rgh = mix(rgh, .5, ink); }
else if (K == 2.) { float a = atan(vRest.x, vRest.y - 2.04) * 60. + vRest.z * 60. + vn(vRest * 40.) * 3.; float s = sin(a) * .5 + sin(a * 2.7 + 1.) * .3; diffuseColor.rgb *= .62 + .38 * s; bh = s * .0009; rgh = .42; mtl = .25; }
else if (K == 3.) { vec3 q = h3(floor(vRest * 210.)); mtl = .85; rgh = .22 + .3 * q.x; diffuseColor.rgb *= .55 + .9 * q.y; bh = q.z * .0011; }
else if (K == 4.) { mtl = .8; rgh = .3; }
else if (K == 5.) { rgh = .95; }
else if (K == 6.) { rgh = .22; }
else { em = vColor.rgb * uEye; }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = rgh;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = mtl;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nif (bh != 0.) normal = bump(normal, -vViewPosition, bh);')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
vec3 up = normalize((viewMatrix * vec4(0., 1., 0., 0.)).xyz); float hemi = .55 + .45 * dot(normal, up), rim = pow(1. - clamp(dot(normal, normalize(vViewPosition)), 0., 1.), 3.);
totalEmissiveRadiance += em + diffuseColor.rgb * (vBake * uHouse + uAmb * hemi + uAmb * rim * 7. * uRim + uUnder * max(0., -dot(normal, up) * .9 + .35));`);
  };
  m.customProgramCacheKey = () => 'vane'; return m;
}

const V3 = (x, y, z) => new THREE.Vector3(x, y, z), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _e = new THREE.Euler();
/* Poses. a and f are the directions of the upper arm and forearm, x pointing outward. c curls the fingers, t turns the forearm. */
const BASE = { drop: 0, side: 0, lean: 0.1, hunch: 0.16, roll: 0, twist: 0, nod: 0, tilt: 0, jaw: 0.04, La: [0.2, -1, 0.02], Lf: [0.05, -1, 0.3], Lc: 0.5, Lt: 0, Ra: [0.2, -1, 0.02], Rf: [0.05, -1, 0.3], Rc: 0.5, Rt: 0, wide: 0 };
const POSES = {
  walk: {}, listen: { lean: 0.02, hunch: 0.05, tilt: 0.42, twist: 0.2, Ra: [0.5, -0.5, 0.45], Rf: [-0.25, 1, 0.05], Rc: 0.1, Rt: 0.6, jaw: 0.1 },
  search: { drop: 0.16, lean: 0.36, hunch: 0.34, nod: -0.4, tilt: -0.22, La: [0.35, -0.8, 0.45], Lf: [0.05, -0.25, 1], Lc: 0.25, Ra: [0.35, -0.8, 0.45], Rf: [0.05, -0.1, 1], Rc: 0.25, jaw: 0.12 },
  chase: { drop: 0.13, lean: 0.42, hunch: 0.22, nod: -0.5, jaw: 0.42, La: [0.3, -0.25, 1], Lf: [0.05, 0.3, 1], Lc: 0.35, Lt: -1.2, Ra: [0.3, -0.1, 1], Rf: [0.0, 0.42, 1], Rc: 0.35, Rt: 1.2 },
  glam: { lean: -0.12, hunch: -0.08, roll: 0.1, side: 0.07, tilt: 0.24, jaw: 0.16, wide: 0.12, La: [0.6, 0.95, 0.05], Lf: [-0.1, 1, 0.12], Lc: 0.05, Ra: [0.9, -0.6, -0.12], Rf: [-0.9, -0.35, 0.35], Rc: 0.7 },
  star: { lean: -0.06, hunch: -0.04, roll: -0.05, side: -0.05, tilt: -0.12, wide: 0.1, La: [0.75, 0.45, 0.2], Lf: [0.35, 1, 0.15], Lc: 0, Ra: [0.75, 0.45, 0.2], Rf: [0.35, 1, 0.15], Rc: 0, jaw: 0.02 },
  bow: { lean: 0.42, hunch: 0.3, nod: -0.55, La: [0.7, -0.4, 0.5], Lf: [0.8, 0.15, 0.6], Lc: 0.1, Ra: [0.35, -0.9, 0.2], Rf: [-1, -0.05, 0.35], Rc: 0.3, jaw: 0.02 },
  reach: { lean: 0.05, hunch: 0.1, twist: -0.18, La: [0.25, 0.05, 1], Lf: [0.05, 0.25, 1], Lc: 0.05, Lt: -1.3, Ra: [0.5, -0.8, -0.1], Rf: [-0.3, -0.5, 0.6], Rc: 0.6, jaw: 0.02 },
  peer: { drop: 0.3, lean: 0.5, hunch: 0.42, nod: -0.86, tilt: 0.3, jaw: 0.14, La: [0.5, -0.35, 0.8], Lf: [0.1, 0.55, 0.9], Lc: 0.15, Lt: -1.2, Ra: [0.5, -0.35, 0.8], Rf: [0.1, 0.55, 0.9], Rc: 0.15, Rt: 1.2 },
  grab: { drop: 0.24, lean: 0.34, hunch: 0.28, nod: -0.6, jaw: 1, La: [0.75, 0.1, 0.9], Lf: [-0.12, 0.5, 1], Lc: 0.45, Lt: -1.3, Ra: [0.75, 0.1, 0.9], Rf: [-0.12, 0.5, 1], Rc: 0.45, Rt: 1.3 }
};
const FROZEN = ['glam', 'star', 'bow', 'reach'];

class VaneRig {
  constructor() { this.bones = BONES.map(([n]) => { const b = new THREE.Bone(); b.name = n; return b; }); BONES.forEach(([n, p], i) => { const b = this.bones[i]; if (p) { this.bones[BI[p]].add(b); b.position.copy(BP[n]).sub(BP[p]); } else b.position.copy(BP[n]); }); this.Q = {}; this.p = JSON.parse(JSON.stringify(BASE)); this.ph = 0; this.k = 0; this.t = 0; this.look = [0, 0]; }
  set(n, q) { const par = BONES[BI[n]][1]; this.Q[n] = (this.Q[n] || new THREE.Quaternion()).copy(q); const b = this.bones[BI[n]]; if (par) b.quaternion.copy(this.Q[par]).invert().multiply(q); else b.quaternion.copy(q); }
  eu(n, x, y, z) { this.set(n, _q2.setFromEuler(_e.set(x, y, z, 'YXZ'))); }
  /* ease every number of the pose towards the wanted one */
  ease(name, r, dt) { const T = Object.assign({}, BASE, POSES[name]), k = dt === null ? 1 : 1 - Math.exp(-r * dt); for (const i in T) { const v = T[i]; if (Array.isArray(v)) for (let j = 0; j < 3; j++) this.p[i][j] += (v[j] - this.p[i][j]) * k; else this.p[i] += (v - this.p[i]) * k; } }
  /* moved: metres walked since last time. o: {speed, pose, yaw, pitch, shake, still} */
  update(dt, moved, o) {
    const p = this.p; this.t += dt || 0; if (o.pose) this.ease(o.pose, o.rate || 7, dt); const run = clamp((o.speed - 1.9) / 1.4, 0, 1), S = lerp(1.25, 2.1, run); this.ph = (this.ph + moved / S) % 1; this.k = dt === null ? 0 : damp(this.k, clamp(o.speed / 0.9, 0, 1), 8, dt); const k = this.k, w = this.ph * TAU, t = this.t, br = o.still ? 0 : Math.sin(t * 1.9) * 0.012;
    const bob = (Math.cos(w * 2) * 0.026 - 0.03) * k * (1 + run), sh = o.shake || 0, js = f => sh ? (hash2((t * 47) | 0, f) - 0.5) * sh : 0, hy = 1.16 - p.drop + bob - p.wide * 0.05, hx = p.side + Math.sin(w) * 0.028 * k; this.bones[0].position.set(hx, hy, -p.lean * 0.12);
    const tw = Math.sin(w) * 0.16 * k; this.eu('hips', p.lean * 0.35 + 0.04 * k, tw * 0.8, p.roll * 0.6 + Math.sin(w) * 0.045 * k); this.eu('spine', p.lean * 0.7, p.twist * 0.4, p.roll * 0.3); this.eu('chest', p.lean + p.hunch + br, p.twist - tw, -p.roll * 0.3 - Math.sin(w) * 0.03 * k);
    this.look[0] = o.yaw || 0; this.look[1] = o.pitch || 0; const total = p.lean + p.hunch, tick = o.still ? 0 : (hash2((t * 0.7) | 0, 3) > 0.72 ? (hash2((t * 9) | 0, 5) - 0.5) * 0.12 : 0); this.eu('neck', total * 0.75 + p.nod * 0.35, this.look[0] * 0.45, p.tilt * 0.35); this.eu('head', total + p.nod + this.look[1] + js(1), this.look[0] + js(2) + tick, p.tilt + tick * 1.6 + js(3)); this.set('jaw', _q.copy(this.Q.head).multiply(_q2.setFromEuler(_e.set(p.jaw * 0.62 + (sh ? js(4) : 0), 0, 0, 'YXZ'))));
    for (const [n, s, f] of [['L', 1, 0], ['R', -1, 0.5]]) {
      /* arms */ const sw = Math.sin((this.ph + f) * TAU) * 0.34 * k * (1 - run * 0.6), a = p[n + 'a'], fo = p[n + 'f'], d0 = V3(s * SA, -CA, 0), up = V3(a[0] * s, a[1], a[2] - sw).normalize(), fr = V3(fo[0] * s, fo[1], fo[2] - sw * 1.3).normalize(), C = this.Q.chest, ur = Math.sin(t * 7 + f * 5) * 0.03 * run;
      up.y += ur; this.set('ua' + n, _q.copy(C).multiply(_q2.setFromUnitVectors(d0, up.normalize()))); const fq = new THREE.Quaternion().setFromUnitVectors(d0, fr), tq = new THREE.Quaternion().setFromAxisAngle(fr, p[n + 't'] || 0); this.set('fa' + n, _q.copy(C).multiply(tq).multiply(fq)); this.set('ha' + n, _q.copy(this.Q['fa' + n]).multiply(_q2.setFromAxisAngle(V3(0, 0, 1), -s * p[n + 'c'] * 0.35))); this.set('fi' + n, _q.copy(this.Q['ha' + n]).multiply(_q2.setFromAxisAngle(V3(0, 0, 1), -s * (p[n + 'c'] + (o.still ? 0 : Math.sin(t * 3.1 + f * 4) * 0.06)))));
      /* legs: the planted foot stays put on the floor */ const u = (this.ph + f) % 1, st = 0.58, half = S * st * 0.5; let z, y = 0, pt = 0; if (u < st) { z = lerp(half, -half, u / st); pt = u > 0.42 ? (u - 0.42) / 0.16 * 0.5 : 0; } else { const q = (u - st) / (1 - st); z = lerp(-half, half, smooth(q)); y = Math.sin(q * Math.PI) * lerp(0.15, 0.24, run); pt = lerp(0.5, -0.25, q); }
      const ax = s * (0.1 + p.wide), T = V3(ax, 0.17 + y * k + (pt > 0 ? pt * 0.07 * k : 0), z * k - 0.012), J = BP['th' + n].clone().sub(BP.hips).applyQuaternion(this.Q.hips).add(this.bones[0].position), D = T.clone().sub(J), L1 = 0.471, L2 = 0.481, L = Math.min(D.length(), L1 + L2 - 0.004); D.normalize(); const ca = clamp((L1 * L1 + L * L - L2 * L2) / (2 * L1 * L), -1, 1), pole = V3(s * 0.12, 0, 1); pole.addScaledVector(D, -pole.dot(D)).normalize();
      const kn = J.clone().addScaledVector(D, L1 * ca).addScaledVector(pole, L1 * Math.sqrt(1 - ca * ca)), an = J.clone().addScaledVector(D, L); this.set('th' + n, _q.setFromUnitVectors(BP['sh' + n].clone().sub(BP['th' + n]).normalize(), kn.clone().sub(J).normalize())); this.set('sh' + n, _q.setFromUnitVectors(BP['ft' + n].clone().sub(BP['sh' + n]).normalize(), an.sub(kn).normalize())); this.eu('ft' + n, pt * k, s * 0.12, 0);
      this.eu('ta' + n, p.lean * 0.2 + 0.1 * k + 0.35 * run + Math.sin(w * 2 + f * 3) * 0.05 * k, 0, s * 0.02);
    }
  }
  pose(name) { this.ease(name, 1, null); this.ph = 0; this.update(null, 0, { speed: 0, still: 1 }); }
  /* the sculpt with the bones applied once: for statues */
  freeze(D) {
    const wm = this.bones.map(() => new THREE.Matrix4()); BONES.forEach(([n, p], i) => { const b = this.bones[i], m = new THREE.Matrix4().compose(b.position, b.quaternion, V3(1, 1, 1)); p ? wm[i].multiplyMatrices(wm[BI[p]], m) : wm[i].copy(m); }); const M = wm.map((m, i) => m.clone().multiply(new THREE.Matrix4().makeTranslation(-BONES[i][2], -BONES[i][3], -BONES[i][4])));
    const n = D.kin.length, P = new Float32Array(n * 3), N = new Float32Array(n * 3), v = V3(0, 0, 0), a = V3(0, 0, 0); for (let i = 0; i < n; i++) { let x = 0, y = 0, z = 0, nx = 0, ny = 0, nz = 0; for (let j = 0; j < 4; j++) { const w = D.sw[i * 4 + j]; if (!w) continue; const m = M[D.si[i * 4 + j]]; v.fromArray(D.pos, i * 3).applyMatrix4(m); a.fromArray(D.nor, i * 3).transformDirection(m); x += v.x * w; y += v.y * w; z += v.z * w; nx += a.x * w; ny += a.y * w; nz += a.z * w; } P.set([x, y, z], i * 3); N.set([nx, ny, nz], i * 3); } return { P, N };
  }
}
/* the living one */
class VaneModel extends VaneRig {
  constructor(D, env) {
    super(); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(D.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(D.nor, 3)); g.setAttribute('color', new THREE.BufferAttribute(D.col, 3)); g.setAttribute('kin', new THREE.BufferAttribute(D.kin, 1)); g.setAttribute('bake', new THREE.BufferAttribute(new Float32Array(D.pos.length), 3)); g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(D.si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(D.sw, 4)); g.setIndex(D.idx);
    this.mat = vaneMaterial(env); this.root = new THREE.Group(); const m = this.mesh = new THREE.SkinnedMesh(g, this.mat); m.frustumCulled = false; m.castShadow = m.receiveShadow = true; m.add(this.bones[0]); this.root.add(m); m.updateMatrixWorld(true); m.bind(new THREE.Skeleton(this.bones));
    this.glassMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }); const d = new THREE.Mesh(new THREE.CircleGeometry(0.08, 24), this.glassMat), ch = this.bones[BI.chest], at = LAMP_AT.clone().sub(BP.chest); d.position.copy(at).z -= 0.012; d.rotation.x = 0.12; ch.add(d); this.glow = glowSprite(1.5); this.glow.position.copy(at).z += 0.05; ch.add(this.glow); this.eyes = [-1, 1].map(s => { const e = glowSprite(0.05, 0xffe0a0, 0.5); e.position.set(s * 0.0305, HY + 0.0075, HZ + 0.09).sub(BP.head); this.bones[BI.head].add(e); return e; });
  }
  light(col, k, amb) { this.glassMat.color.copy(col).multiplyScalar(k > 0.01 ? 0.7 + k * 1.6 : 0.03); this.glow.material.color.copy(col); this.glow.material.opacity = 0.7 * k; const u = this.mat.userData; u.uUnder.value.copy(col).multiplyScalar(0.10 * k); if (amb) u.uAmb.value.copy(amb); u.uEye.value.setRGB(1.6, 1.25, 0.8); }
}
const VANE = { D: null };
/* gold copies in fixed poses, with the same silhouette as him, lamp and all */
const STATUE = { D: null, geo: {}, get(pose) { if (this.geo[pose]) return this.geo[pose]; const r = new VaneRig(); r.pose(pose); const f = r.freeze(this.D), n = this.D.kin.length, c = new Float32Array(n * 3), k = new Float32Array(n), g = _c(VC.gold); for (let i = 0; i < n; i++) { const q = this.D.kin[i], s = q === 5 || q === 0 ? 0.62 : 0.85; c.set([g.r * s, g.g * s, g.b * s], i * 3); k[i] = q === 2 ? 4 : q === 0 || q >= 5 ? 4 : q; } return this.geo[pose] = { P: f.P, N: f.N, c, k, idx: this.D.idx }; } };
