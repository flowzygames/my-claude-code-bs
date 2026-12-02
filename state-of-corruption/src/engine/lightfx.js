// Light you can see: soft additive cones under the nearest street lamps and in front of headlights. Brightest in fog and
// rain, faint on a clear night, off by day. Cheap: two instanced draws, refilled a few times a second.
import * as THREE from 'three';
import { G } from '../g.js';
import { groundHeight } from '../world/map.js';

const VS = `attribute float aT; varying float vT; varying vec3 vN, vV, vC; varying float vD;
void main(){
  vT = aT;
  mat4 m = modelMatrix * instanceMatrix;
  vec4 wp = m * vec4(position, 1.0);
  vN = normalize(mat3(m) * normal); vec3 d = cameraPosition - wp.xyz; vD = length(d); vV = d / max(vD, 1.0e-3);
  vC = instanceColor;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const FS = `uniform float uI; varying float vT; varying vec3 vN, vV, vC; varying float vD;
void main(){
  float f = abs(dot(normalize(vN), normalize(vV)));
  float a = pow(f, 2.2) * pow(1.0 - vT, 1.8) * smoothstep(0.0, 0.12, vT + 0.02) * smoothstep(5.0, 16.0, vD) * (1.0 - smoothstep(70.0, 110.0, vD));
  gl_FragColor = vec4(vC * a * uI, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

function cone(seg, alongZ) {
  const g = new THREE.ConeGeometry(1, 1, seg, 4, true);
  g.translate(0, -0.5, 0); // apex at the origin, opening to y = -1
  const p = g.attributes.position, t = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) t[i] = -p.getY(i);
  g.setAttribute('aT', new THREE.BufferAttribute(t, 1));
  if (alongZ) g.rotateX(-Math.PI / 2); // opening along +z
  return g;
}
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _f = new THREE.Vector3();

export class LightFx {
  constructor(scene, q) {
    this.on = !!q.cones; this.q = q;
    this.u = { uI: { value: 0 } };
    const mat = new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
    this.maxL = q.level >= 3 ? 64 : q.level >= 2 ? 44 : 28; this.maxH = q.level >= 2 ? 24 : 12;
    const mk = (geo, n) => { const im = new THREE.InstancedMesh(geo, mat, n); im.count = 0; im.frustumCulled = false; im.renderOrder = 7; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.setColorAt(0, _c.setRGB(1, 1, 1)); im.instanceColor.setUsage(THREE.DynamicDrawUsage); im.visible = false; scene.add(im); return im; };
    this.lamps = mk(cone(18, false), this.maxL); this.heads = mk(cone(14, true), this.maxH * 2);
    this.t = 0; this._near = [];
  }
  update(cam, dt) {
    const sky = G.sky; if (!sky) return;
    const w = sky.w, night = sky.lampsOn, thick = 0.16 + 1.15 * w.fog + 0.75 * w.rain + 0.15 * sky.wetness;
    const I = this.on && !sky.interior ? night * thick : 0;
    this.u.uI.value = I * 0.3;
    if (I < 0.01) { this.lamps.visible = this.heads.visible = false; return; }
    this.t -= dt;
    cam.getWorldDirection(_f);
    const cx = cam.position.x, cz = cam.position.z;
    // street lamps: the closest heads in front of the camera
    if (this.t <= 0 && G.props && G.props.glows) {
      this.t = 0.25;
      const near = this._near; near.length = 0;
      for (const g of G.props.glows) {
        if (!g.pool || !g.alive) continue;
        const dx = g.x - cx, dz = g.z - cz, d2 = dx * dx + dz * dz; if (d2 > 95 * 95 || d2 < 25) continue;
        if (dx * _f.x + dz * _f.z < -12) continue;
        near.push(d2, g);
      }
      const idx = []; for (let i = 0; i < near.length; i += 2) idx.push(i);
      idx.sort((a, b) => near[a] - near[b]);
      let n = 0;
      for (const i of idx) {
        if (n >= this.maxL) break; const g = near[i + 1];
        const h = Math.max(2.5, g.y - (g.gy ?? (g.gy = groundHeight(g.x, g.z))) - 0.2), r = h * (g.size > 6 ? 0.52 : 0.62);
        _p.set(g.x, g.y - 0.15, g.z); _q.identity(); _s.set(r, h, r); _m.compose(_p, _q, _s); this.lamps.setMatrixAt(n, _m);
        this.lamps.setColorAt(n, g.size > 6 ? _c.setRGB(1.0, 0.72, 0.42) : _c.setRGB(1.0, 0.84, 0.62)); n++;
      }
      this.lamps.count = n; this.lamps.visible = n > 0; this.lamps.instanceMatrix.needsUpdate = true; this.lamps.instanceColor.needsUpdate = true;
    }
    // headlights of nearby cars (every frame: they move)
    let n = 0;
    const V = G.vehicles && G.vehicles.list;
    if (V) for (const v of V) {
      if (n >= this.maxH * 2) break;
      if (!v.lights || v.dead || v.exploded) continue;
      const dx = v.x - cx, dz = v.z - cz; if (dx * dx + dz * dz > 80 * 80) continue;
      const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), hl = v.hl || 2.2, hw = (v.hw || 0.9) * 0.68, y = (v.y || 0) + 0.68;
      _e.set(0.07, v.yaw, 0); _q.setFromEuler(_e);
      for (const sd of [-1, 1]) {
        _p.set(v.x + fx * (hl - 0.1) + fz * hw * sd, y, v.z + fz * (hl - 0.1) - fx * hw * sd); _s.set(2.4, 1.5, 15); _m.compose(_p, _q, _s);
        this.heads.setMatrixAt(n, _m); this.heads.setColorAt(n, _c.setRGB(0.95, 0.95, 1.0)); n++;
      }
    }
    this.heads.count = n; this.heads.visible = n > 0; if (n) { this.heads.instanceMatrix.needsUpdate = true; this.heads.instanceColor.needsUpdate = true; }
  }
}
