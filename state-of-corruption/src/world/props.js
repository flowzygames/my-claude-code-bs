// Street furniture & vegetation: chunked instanced meshes, light glows, traffic signals and breakable props.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { G } from '../g.js';
import { TEX } from './textures.js';
import { groundHeight, nodeList, lightState, DIRS, vHalf, hHalf, V_CLASS, H_CLASS, SIDEWALK } from './map.js';
import { rand, clamp } from '../util.js';

const CHUNK = 500, CELL = 20;
const gkey = (cx, cz) => (cx + 512) + (cz + 512) * 1024;

function colored(geo, hex) {
  const c = new THREE.Color(hex), n = geo.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return geo.index ? geo.toNonIndexed() : geo;
}
const box = (w, h, d, x, y, z, hex, ry = 0) => { const g = new THREE.BoxGeometry(w, h, d); if (ry) g.rotateY(ry); g.translate(x, y, z); return colored(g, hex); };
const cyl = (r0, r1, h, x, y, z, hex, seg = 6) => { const g = new THREE.CylinderGeometry(r0, r1, h, seg); g.translate(x, y, z); return colored(g, hex); };

function makeGeos() {
  const g = {};
  // street lamp: arm points along local +z
  g.lamp = mergeGeometries([cyl(0.07, 0.11, 7.2, 0, 3.6, 0, 0x3a3d42), box(0.1, 0.1, 2.0, 0, 7.15, 0.95, 0x3a3d42), box(0.34, 0.14, 0.8, 0, 7.08, 1.9, 0x2a2c30), cyl(0.2, 0.24, 0.5, 0, 0.25, 0, 0x2e3035)]);
  g.lampDeco = mergeGeometries([cyl(0.08, 0.12, 4.4, 0, 2.2, 0, 0x1e2a24), cyl(0.3, 0.12, 0.5, 0, 4.6, 0, 0x1e2a24), box(0.36, 0.5, 0.36, 0, 4.2, 0, 0xd8d0b0)]);
  const tl = (arm) => mergeGeometries([cyl(0.1, 0.14, 6.4, 0, 3.2, 0, 0x2c2e33), box(0.12, 0.12, arm, 0, 6.2, arm / 2, 0x2c2e33), box(0.36, 1.1, 0.34, 0, 5.75, arm - 0.3, 0x18191c), box(0.36, 1.1, 0.34, 0, 5.75, arm * 0.45, 0x18191c), box(0.3, 0.4, 0.3, 0, 2.6, 0.2, 0x18191c)]);
  g.tlight1 = tl(4.6); g.tlight2 = tl(7.4); g.tlight3 = tl(10.6);
  g.hydrant = mergeGeometries([cyl(0.13, 0.16, 0.6, 0, 0.3, 0, 0xc83228, 8), cyl(0.09, 0.13, 0.16, 0, 0.68, 0, 0xc83228, 8), box(0.46, 0.12, 0.12, 0, 0.42, 0, 0xb02a22)]);
  g.trash = mergeGeometries([cyl(0.3, 0.26, 0.9, 0, 0.45, 0, 0x2f4a3a, 8), cyl(0.32, 0.32, 0.08, 0, 0.92, 0, 0x22362a, 8)]);
  g.bench = mergeGeometries([box(1.8, 0.08, 0.5, 0, 0.45, 0, 0x6e4a2c), box(1.8, 0.5, 0.07, 0, 0.75, -0.24, 0x6e4a2c), box(0.08, 0.45, 0.5, -0.8, 0.22, 0, 0x2a2a2e), box(0.08, 0.45, 0.5, 0.8, 0.22, 0, 0x2a2a2e)]);
  g.mailbox = mergeGeometries([box(0.5, 0.7, 0.5, 0, 0.75, 0, 0x2a4a9a), box(0.12, 0.45, 0.12, 0, 0.2, 0, 0x22283a)]);
  g.newsbox = mergeGeometries([box(0.5, 0.9, 0.42, 0, 0.5, 0, 0xc8a020), box(0.4, 0.3, 0.02, 0, 0.7, 0.22, 0x202428)]);
  g.cone = mergeGeometries([cyl(0.04, 0.2, 0.6, 0, 0.32, 0, 0xff6a1a, 8), box(0.42, 0.04, 0.42, 0, 0.02, 0, 0xff6a1a), cyl(0.09, 0.12, 0.12, 0, 0.36, 0, 0xf0f0f0, 8)]);
  g.barrier = mergeGeometries([box(2.0, 0.24, 0.08, 0, 0.9, 0, 0xf0f0f0), box(2.0, 0.2, 0.08, 0, 0.55, 0, 0xff6a1a), box(0.08, 1.0, 0.5, -0.85, 0.5, 0, 0x8a8a8a), box(0.08, 1.0, 0.5, 0.85, 0.5, 0, 0x8a8a8a)]);
  g.phone = mergeGeometries([box(0.9, 2.2, 0.12, 0, 1.1, -0.4, 0x2a3a5a), box(0.12, 2.2, 0.9, -0.42, 1.1, 0, 0x2a3a5a), box(0.12, 2.2, 0.9, 0.42, 1.1, 0, 0x2a3a5a), box(0.95, 0.12, 0.95, 0, 2.25, 0, 0x1c2840), box(0.3, 0.42, 0.14, 0, 1.3, -0.3, 0x18181c)]);
  g.meter = mergeGeometries([cyl(0.04, 0.04, 1.1, 0, 0.55, 0, 0x6a6e74), box(0.16, 0.28, 0.12, 0, 1.2, 0, 0x4a4e54)]);
  g.sign = mergeGeometries([cyl(0.04, 0.04, 2.6, 0, 1.3, 0, 0x7a7e84), box(0.6, 0.6, 0.04, 0, 2.5, 0.04, 0xc82828)]);
  g.busstop = mergeGeometries([box(3.2, 0.1, 1.4, 0, 2.5, 0, 0x2a3a4a), box(0.08, 2.5, 0.08, -1.5, 1.25, -0.6, 0x5a5e64), box(0.08, 2.5, 0.08, 1.5, 1.25, -0.6, 0x5a5e64), box(3.0, 1.6, 0.05, 0, 1.4, -0.62, 0x8ab0c8), box(2.4, 0.08, 0.4, 0, 0.5, -0.3, 0x6e4a2c)]);
  g.dumpster = mergeGeometries([box(2.2, 1.2, 1.2, 0, 0.7, 0, 0x2a5a3a), box(2.3, 0.1, 1.3, 0, 1.35, 0, 0x1c3a26), box(0.2, 0.2, 0.2, -0.9, 0.1, 0.4, 0x111111), box(0.2, 0.2, 0.2, 0.9, 0.1, 0.4, 0x111111)]);
  g.crate = mergeGeometries([box(1.0, 1.0, 1.0, 0, 0.5, 0, 0x8a6a40), box(1.04, 0.1, 1.04, 0, 0.5, 0, 0x6a4e2c)]);
  g.fence = mergeGeometries([box(4.0, 0.08, 0.06, 0, 1.9, 0, 0x7a7e84), box(4.0, 0.06, 0.06, 0, 0.1, 0, 0x7a7e84), box(0.08, 2.0, 0.08, -2, 1.0, 0, 0x7a7e84), ...[...Array(13)].map((_, i) => box(0.03, 1.8, 0.03, -1.8 + i * 0.3, 1.0, 0, 0x8a8e94))]);
  g.umbrella = mergeGeometries([cyl(0.03, 0.03, 2.2, 0, 1.1, 0, 0xe8e8e8), cyl(0.05, 1.5, 0.5, 0, 2.2, 0, 0xffffff, 8), box(0.7, 0.05, 1.9, 1.0, 0.25, 0.2, 0xf8f0e0)]);
  // trees
  const ico = (r, x, y, z, hex, sy = 1) => { const q = new THREE.IcosahedronGeometry(r, 1); q.scale(1, sy, 1); q.translate(x, y, z); return colored(q, hex); };
  g.tree = mergeGeometries([cyl(0.16, 0.26, 3.2, 0, 1.6, 0, 0x4a3626), ico(2.1, 0, 4.6, 0, 0x3f6a34, 0.9), ico(1.5, 1.0, 5.4, 0.4, 0x4a7a3c, 0.9), ico(1.4, -0.9, 5.2, -0.5, 0x35602e, 0.9)]);
  g.tree2 = mergeGeometries([cyl(0.14, 0.22, 2.4, 0, 1.2, 0, 0x54402c), ico(1.7, 0, 3.6, 0, 0x5a8a3a, 1.25), ico(1.1, 0.3, 5.0, 0.2, 0x6a9a44, 1.1)]);
  g.pine = mergeGeometries([cyl(0.14, 0.22, 2.0, 0, 1.0, 0, 0x4a3626), cyl(0.0, 1.9, 3.0, 0, 3.0, 0, 0x2c5236, 7), cyl(0.0, 1.4, 2.6, 0, 4.8, 0, 0x33603e, 7), cyl(0.0, 0.9, 2.2, 0, 6.4, 0, 0x3a6c46, 7)]);
  g.bush = mergeGeometries([ico(0.8, 0, 0.55, 0, 0x3f6a34, 0.8), ico(0.6, 0.6, 0.45, 0.2, 0x4a7a3c, 0.8)]);
  // palm: bent trunk + fronds
  const palmParts = [];
  for (let i = 0; i < 6; i++) palmParts.push(cyl(0.16 - i * 0.012, 0.18 - i * 0.012, 1.5, Math.sin(i * 0.28) * 0.55, 0.75 + i * 1.45, 0, 0x8a765a, 6));
  const top = { x: Math.sin(6 * 0.28) * 0.55, y: 9.0 };
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + (i % 2) * 0.2, len = 3.3;
    const fg = new THREE.BufferGeometry();
    const p = [], segs = 4;
    for (let s = 0; s < segs; s++) {
      const t0 = s / segs, t1 = (s + 1) / segs;
      const y0 = Math.sin(t0 * 2.0) * 0.9 - t0 * t0 * 2.2, y1 = Math.sin(t1 * 2.0) * 0.9 - t1 * t1 * 2.2;
      const w0 = 0.55 * (1 - t0 * 0.75), w1 = 0.55 * (1 - t1 * 0.75);
      const pts = [[-w0, y0, t0 * len], [w0, y0, t0 * len], [w1, y1, t1 * len], [-w0, y0, t0 * len], [w1, y1, t1 * len], [-w1, y1, t1 * len]];
      for (const q of pts) p.push(q[0], q[1], q[2]);
      for (const q of [pts[0], pts[2], pts[1], pts[3], pts[5], pts[4]]) p.push(q[0], q[1] - 0.01, q[2]);
    }
    fg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 3));
    fg.computeVertexNormals();
    fg.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(p.length / 3 * 2), 2));
    fg.rotateY(a); fg.translate(top.x, top.y, 0);
    palmParts.push(colored(fg, i % 2 ? 0x4c8a3a : 0x3c7a34));
  }
  g.palm = mergeGeometries(palmParts);
  return g;
}

export const PROP_DEFS = {
  lamp: { r: 0.2, breakable: true, speed: 6, mass: 0.6, light: [0, 7.0, 1.9] },
  lampDeco: { r: 0.2, breakable: true, speed: 5, mass: 0.5, light: [0, 4.2, 0] },
  tlight1: { r: 0.22, breakable: true, speed: 9, mass: 0.9 }, tlight2: { r: 0.22, breakable: true, speed: 9, mass: 0.9 }, tlight3: { r: 0.22, breakable: true, speed: 9, mass: 0.9 },
  hydrant: { r: 0.25, breakable: true, speed: 7, mass: 0.5, water: true },
  trash: { r: 0.32, breakable: true, speed: 2, mass: 0.15 }, bench: { r: 0.7, breakable: true, speed: 5, mass: 0.4 },
  mailbox: { r: 0.3, breakable: true, speed: 4, mass: 0.3 }, newsbox: { r: 0.3, breakable: true, speed: 3, mass: 0.25 },
  cone: { r: 0.2, breakable: true, speed: 0.5, mass: 0.05, soft: true }, barrier: { r: 0.9, breakable: true, speed: 2, mass: 0.2 },
  phone: { r: 0.6, breakable: true, speed: 8, mass: 0.7 }, meter: { r: 0.12, breakable: true, speed: 3, mass: 0.15 },
  sign: { r: 0.12, breakable: true, speed: 3, mass: 0.15 }, busstop: { r: 1.4, breakable: true, speed: 9, mass: 0.9 },
  dumpster: { r: 1.1, breakable: true, speed: 9, mass: 1.2 }, crate: { r: 0.6, breakable: true, speed: 3, mass: 0.3 },
  fence: { r: 0, breakable: false, noCollide: true }, umbrella: { r: 0.15, breakable: true, speed: 1, mass: 0.1 },
  tree: { r: 0.35, breakable: false }, tree2: { r: 0.3, breakable: false }, pine: { r: 0.3, breakable: false }, palm: { r: 0.3, breakable: false },
  bush: { r: 0.5, breakable: false, noCollide: true },
};

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), _e = new THREE.Euler(), _c = new THREE.Color();

export class Props {
  constructor() {
    this.list = [];
    this.grid = new Map();
    this.debris = [];
    this.glows = [];   // {x,y,z,r,g,b,size,alive,type}
    this.signals = []; // traffic signal heads
    this.payphones = [];
    this.geos = null;
    this._out = [];
  }
  add(type, x, z, yaw = 0, scale = 1, y = null) {
    const d = PROP_DEFS[type];
    const p = { type, x, z, y: y ?? groundHeight(x, z), yaw, scale, alive: true, def: d, mesh: null, index: -1, glow: null };
    this.list.push(p);
    if (!d.noCollide) {
      const k = gkey(Math.floor(x / CELL), Math.floor(z / CELL));
      let a = this.grid.get(k); if (!a) { a = []; this.grid.set(k, a); } a.push(p);
    }
    if (d.light) {
      const c = Math.cos(yaw), s = Math.sin(yaw), l = d.light;
      p.glow = this.addGlow(x + l[0] * c + l[2] * s, p.y + l[1], z - l[0] * s + l[2] * c, type === 'lampDeco' ? 0xffd9a0 : 0xffc98a, type === 'lampDeco' ? 5 : 7, true);
    }
    if (type === 'phone') this.payphones.push(p);
    return p;
  }
  addGlow(x, y, z, hex, size = 6, pool = false) {
    const c = new THREE.Color(hex);
    const g = { x, y, z, r: c.r, g: c.g, b: c.b, size, pool, alive: true, index: this.glows.length };
    this.glows.push(g); return g;
  }
  near(x, z, r, out = this._out) {
    out.length = 0;
    const cx0 = Math.floor((x - r) / CELL), cx1 = Math.floor((x + r) / CELL), cz0 = Math.floor((z - r) / CELL), cz1 = Math.floor((z + r) / CELL);
    for (let cz = cz0; cz <= cz1; cz++) for (let cx = cx0; cx <= cx1; cx++) {
      const a = this.grid.get(gkey(cx, cz)); if (!a) continue;
      for (let i = 0; i < a.length; i++) if (a[i].alive) out.push(a[i]);
    }
    return out;
  }
  // push a circle out of solid props
  resolveCircle(p, r) {
    const list = this.near(p.x, p.z, r + 1.5);
    let hit = false;
    for (let i = 0; i < list.length; i++) {
      const o = list[i], rr = r + o.def.r * o.scale;
      const dx = p.x - o.x, dz = p.z - o.z, d2 = dx * dx + dz * dz;
      if (d2 < rr * rr && d2 > 1e-6) { const d = Math.sqrt(d2); p.x += dx / d * (rr - d); p.z += dz / d * (rr - d); hit = true; }
    }
    return hit;
  }

  build(scene) {
    const geos = this.geos = makeGeos();
    this.mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.matDS = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    const groups = new Map();
    for (const p of this.list) {
      const k = p.type + '|' + Math.floor(p.x / CHUNK) + '|' + Math.floor(p.z / CHUNK);
      let a = groups.get(k); if (!a) { a = []; groups.set(k, a); } a.push(p);
    }
    this.root = new THREE.Group(); this.root.name = 'props'; scene.add(this.root);
    const shadowTypes = new Set(['tree', 'tree2', 'pine', 'palm', 'lamp', 'busstop', 'dumpster', 'phone']);
    for (const [k, arr] of groups) {
      const type = k.split('|')[0];
      const im = new THREE.InstancedMesh(geos[type], type === 'palm' ? this.matDS : this.mat, arr.length);
      im.castShadow = shadowTypes.has(type) && G.quality.shadows; im.receiveShadow = false;
      arr.forEach((p, i) => { p.mesh = im; p.index = i; this._setMatrix(p); });
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere(); im.computeBoundingBox();
      im.matrixAutoUpdate = false;
      this.root.add(im);
    }
    this._buildGlows(scene);
    this._buildSignals(scene);
    // debris pool
    for (let i = 0; i < 24; i++) {
      const m = new THREE.Mesh(geos.trash, this.mat); m.visible = false; m.castShadow = G.quality.shadows; scene.add(m);
      this.debris.push({ mesh: m, active: false, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, rz: 0, life: 0, rest: 0 });
    }
  }
  _setMatrix(p) {
    _q.setFromEuler(_e.set(0, p.yaw, 0)); _s.set(p.scale, p.scale, p.scale); _p.set(p.x, p.y, p.z);
    p.mesh.setMatrixAt(p.index, _m.compose(_p, _q, _s));
  }
  _buildGlows(scene) {
    const n = this.glows.length;
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), size = new Float32Array(n);
    let pools = 0;
    this.glows.forEach((g, i) => { pos[i * 3] = g.x; pos[i * 3 + 1] = g.y; pos[i * 3 + 2] = g.z; col[i * 3] = g.r; col[i * 3 + 1] = g.g; col[i * 3 + 2] = g.b; size[i] = g.size; if (g.pool) pools++; });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('size', new THREE.BufferAttribute(size, 1));
    this.glowMat = new THREE.ShaderMaterial({
      uniforms: { map: { value: TEX.glow }, uNight: { value: 0 }, uScale: { value: 600 }, fogColor: { value: new THREE.Color() }, fogDensity: { value: 0.001 } },
      vertexShader: `attribute float size; varying vec3 vC; varying float vFog; uniform float uScale; uniform float fogDensity;
        void main(){ vC=color; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_Position=projectionMatrix*mv; float d=-mv.z; gl_PointSize=clamp(size*uScale/d, 1.5, 90.0); vFog=exp(-fogDensity*fogDensity*d*d*0.35); }`,
      fragmentShader: `uniform sampler2D map; uniform float uNight; varying vec3 vC; varying float vFog;
        void main(){ vec4 t=texture2D(map,gl_PointCoord); gl_FragColor=vec4(vC*t.a*uNight*1.6*vFog, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
      vertexColors: true, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
    });
    this.glowPoints = new THREE.Points(geo, this.glowMat);
    this.glowPoints.frustumCulled = false; this.glowPoints.renderOrder = 5;
    scene.add(this.glowPoints);
    // light pools on the ground under street lamps
    const pg = new THREE.PlaneGeometry(1, 1); pg.rotateX(-Math.PI / 2);
    this.poolMat = new THREE.MeshBasicMaterial({ map: TEX.glow, color: 0xffc27a, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const byChunk = new Map();
    for (const g of this.glows) { if (!g.pool) continue; const k = Math.floor(g.x / CHUNK) + '|' + Math.floor(g.z / CHUNK); let a = byChunk.get(k); if (!a) { a = []; byChunk.set(k, a); } a.push(g); }
    this.poolMeshes = [];
    for (const [, arr] of byChunk) {
      const im = new THREE.InstancedMesh(pg, this.poolMat, arr.length);
      arr.forEach((g, i) => { _p.set(g.x, groundHeight(g.x, g.z) + 0.04, g.z); _s.set(15, 1, 15); _q.identity(); im.setMatrixAt(i, _m.compose(_p, _q, _s)); g.poolMesh = im; g.poolIndex = i; });
      im.computeBoundingSphere(); im.matrixAutoUpdate = false; im.renderOrder = 2; im.visible = false;
      scene.add(im); this.poolMeshes.push(im);
    }
  }
  killGlow(g) {
    if (!g || !g.alive) return; g.alive = false;
    const a = this.glowPoints.geometry.attributes.position; a.setY(g.index, -9999); a.needsUpdate = true;
    if (g.poolMesh) { _m.makeScale(0, 0, 0); g.poolMesh.setMatrixAt(g.poolIndex, _m); g.poolMesh.instanceMatrix.needsUpdate = true; }
  }
  // Traffic signals: a lamp triple per approach
  _buildSignals(scene) {
    const heads = this.signals;
    const n = heads.length * 3;
    const geo = new THREE.SphereGeometry(0.15, 8, 6);
    this.signalMat = new THREE.MeshBasicMaterial({ toneMapped: false });
    const im = this.signalMesh = new THREE.InstancedMesh(geo, this.signalMat, Math.max(1, n));
    heads.forEach((h, i) => {
      for (let k = 0; k < 3; k++) { _p.set(h.x, h.y + 0.36 - k * 0.36, h.z); _q.identity(); _s.set(1, 1, 1); im.setMatrixAt(i * 3 + k, _m.compose(_p, _q, _s)); im.setColorAt(i * 3 + k, _c.setRGB(0.05, 0.05, 0.05)); }
    });
    im.frustumCulled = false; im.matrixAutoUpdate = false;
    scene.add(im);
    this._sigPhase = -1;
  }
  addSignal(x, y, z, node, axis, prop) { this.signals.push({ x, y, z, node, axis, prop, state: -1 }); }

  // Knock a breakable prop over (hit by a vehicle or explosion)
  knock(p, vx, vz, power = 1) {
    if (!p.alive || !p.def.breakable) return false;
    p.alive = false;
    _m.makeScale(0, 0, 0); p.mesh.setMatrixAt(p.index, _m); p.mesh.instanceMatrix.needsUpdate = true;
    if (p.glow) this.killGlow(p.glow);
    for (const s of this.signals) if (s.prop === p) s.dead = true;
    let d = this.debris.find((q) => !q.active);
    if (!d) { d = this.debris.reduce((a, b) => (a.life > b.life ? a : b)); }
    d.active = true; d.life = 0; d.rest = 0;
    d.mesh.geometry = this.geos[p.type]; d.mesh.visible = true; d.mesh.material = this.mat;
    d.mesh.position.set(p.x, p.y + 0.05, p.z); d.mesh.rotation.set(0, p.yaw, 0); d.mesh.scale.setScalar(p.scale);
    const light = 1 / Math.max(0.2, p.def.mass);
    const sp = Math.hypot(vx, vz);
    d.vx = vx * 0.55 * Math.min(1.4, light * 0.6) + rand(-1, 1); d.vz = vz * 0.55 * Math.min(1.4, light * 0.6) + rand(-1, 1);
    d.vy = Math.min(7, 1.5 + sp * 0.18 * Math.min(2, light)) * power;
    const tall = p.type.startsWith('lamp') || p.type.startsWith('tlight') || p.type === 'sign' || p.type === 'meter';
    d.tall = tall; d.fall = 0;
    d.fallAxisX = sp > 0.1 ? vz / sp : 1; d.fallAxisZ = sp > 0.1 ? -vx / sp : 0;
    d.rx = tall ? 0 : rand(-6, 6); d.rz = tall ? 0 : rand(-6, 6); d.ry = rand(-3, 3);
    if (tall) { d.vx *= 0.25; d.vz *= 0.25; d.vy = 0; }
    if (p.def.water && G.particles) G.particles.addEmitter({ type: 'water', x: p.x, y: p.y + 0.2, z: p.z, life: 18 });
    if (G.audio) G.audio.playAt(tall ? 'metalCrash' : 'thud', p.x, p.y + 1, p.z, 0.8);
    if (G.particles) G.particles.burst('spark', p.x, p.y + 0.6, p.z, 8, 4);
    return true;
  }
  explodeNear(x, z, r) {
    const list = this.near(x, z, r).slice();
    for (const p of list) { const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz) || 1; if (d < r) this.knock(p, dx / d * 12, dz / d * 12, 1.4); }
  }

  update(dt, night, traffT) {
    // debris physics
    for (const d of this.debris) {
      if (!d.active) continue;
      d.life += dt;
      const m = d.mesh;
      if (d.tall) {
        // topple like a felled pole
        if (d.fall < Math.PI / 2 - 0.04) { d.fallV = (d.fallV || 1.2) + dt * 5 * Math.sin(Math.max(0.15, d.fall)); d.fall = Math.min(Math.PI / 2 - 0.03, d.fall + d.fallV * dt); if (d.fall >= Math.PI / 2 - 0.04 && G.audio) G.audio.playAt('metalCrash', m.position.x, 1, m.position.z, 0.6); }
        _q.setFromAxisAngle(_p.set(d.fallAxisX, 0, d.fallAxisZ).normalize(), d.fall);
        m.quaternion.copy(_q);
        m.position.x += d.vx * dt; m.position.z += d.vz * dt; d.vx *= 0.96; d.vz *= 0.96;
      } else {
        d.vy -= 20 * dt;
        m.position.x += d.vx * dt; m.position.y += d.vy * dt; m.position.z += d.vz * dt;
        m.rotation.x += d.rx * dt; m.rotation.y += d.ry * dt; m.rotation.z += d.rz * dt;
        const gh = groundHeight(m.position.x, m.position.z) + 0.25;
        if (m.position.y < gh) { m.position.y = gh; if (Math.abs(d.vy) > 2.5 && G.audio) G.audio.playAt('thud', m.position.x, 1, m.position.z, 0.4); d.vy = -d.vy * 0.35; d.vx *= 0.7; d.vz *= 0.7; d.rx *= 0.6; d.rz *= 0.6; d.ry *= 0.6; if (Math.abs(d.vy) < 0.8) { d.vy = 0; d.rx *= 0.5; d.rz *= 0.5; } }
      }
      if (d.life > 40) { d.active = false; m.visible = false; d.fallV = 0; }
    }
    // night lighting
    const n = clamp(night, 0, 1);
    this.glowMat.uniforms.uNight.value = n;
    if (G.scene.fog) { this.glowMat.uniforms.fogDensity.value = G.scene.fog.density || 0.001; }
    this.glowMat.uniforms.uScale.value = G.renderer.domElement.height * 0.55;
    this.poolMat.opacity = n * (0.34 + (G.sky ? G.sky.wetness * 0.3 : 0));
    const pv = n > 0.02;
    for (const pm of this.poolMeshes) pm.visible = pv;
    // traffic signals: refresh colours when the phase changes
    const ph = Math.floor(traffT * 2);
    if (ph !== this._sigPhase && this.signalMesh) {
      this._sigPhase = ph;
      const im = this.signalMesh; let dirty = false;
      for (let i = 0; i < this.signals.length; i++) {
        const s = this.signals[i]; const st = s.dead ? 3 : lightState(s.node, s.axis, traffT);
        if (st === s.state) continue; s.state = st; dirty = true;
        im.setColorAt(i * 3, st === 2 ? _c.setRGB(3.2, 0.12, 0.08) : _c.setRGB(0.1, 0.02, 0.02));
        im.setColorAt(i * 3 + 1, st === 1 ? _c.setRGB(3.0, 1.9, 0.1) : _c.setRGB(0.1, 0.07, 0.01));
        im.setColorAt(i * 3 + 2, st === 0 ? _c.setRGB(0.15, 3.0, 0.5) : _c.setRGB(0.01, 0.1, 0.03));
      }
      if (dirty) im.instanceColor.needsUpdate = true;
    }
  }
}
