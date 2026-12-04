// Set dressing and effects for the random world events (events.js): instanced cones, barriers, police tape, placards,
// light stands and stalls; additive glow sprites; fires that burn, spread smoke and can be hosed down; the water a crew
// sprays; a police helicopter with a searchlight; a dog; and district blackouts. Everything is pooled and cheap.
import * as THREE from 'three';
import { G } from '../g.js';
import * as M from '../world/map.js';
import { TEX } from '../world/textures.js';
import { FX } from '../world/facade.js';
import { rand, clamp, dist2, chance } from '../util.js';

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ'), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();

// one instanced mesh; slots are handed out and returned
class Pool {
  constructor(scene, geo, cap, mat, shadow) {
    const im = this.im = new THREE.InstancedMesh(geo, mat, cap); im.count = 0; im.frustumCulled = false; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    im.castShadow = shadow; im.receiveShadow = true; im.setColorAt(0, _c.set(0xffffff)); scene.add(im);
    this.free = []; this.n = 0; this.cap = cap; this.dirty = false; this.cdirty = false; this.used = 0;
  }
  alloc() { this.used++; if (this.free.length) return this.free.pop(); if (this.n >= this.cap) { this.used--; return -1; } return this.n++; }
  set(i, x, y, z, sx, sy, sz, yaw, pitch = 0, roll = 0) { _e.set(pitch, yaw, roll); _q.setFromEuler(_e); _p.set(x, y, z); _s.set(sx, sy, sz); this.im.setMatrixAt(i, _m.compose(_p, _q, _s)); this.dirty = true; }
  color(i, hex) { this.im.setColorAt(i, _c.setHex(hex)); this.cdirty = true; }
  release(i) { if (i < 0) return; _m.makeScale(0, 0, 0); this.im.setMatrixAt(i, _m); this.free.push(i); this.used--; this.dirty = true; if (this.used === 0) { this.free.length = 0; this.n = 0; } }
  flush() { this.im.count = this.n; this.im.visible = this.n > 0; if (this.dirty) { this.im.instanceMatrix.needsUpdate = true; this.dirty = false; } if (this.cdirty && this.im.instanceColor) { this.im.instanceColor.needsUpdate = true; this.cdirty = false; } }
}

// part: [pool, lx (left), y (bottom), lz (forward), sx, sy, sz, colour, yaw, pitch]
export const PARTS = {
  cone: () => [['cone', 0, 0.02, 0, 0.36, 0.72, 0.36, 0xff5a10], ['cyl', 0, 0.36, 0, 0.17, 0.08, 0.17, 0xf2f2f2], ['box', 0, 0, 0, 0.44, 0.04, 0.44, 0x161616]],
  barrier: () => [['box', 0, 0.86, 0, 1.9, 0.2, 0.05, 0xf4f4f0], ['box', 0.55, 0.86, 0.01, 0.32, 0.21, 0.055, 0xd01c18], ['box', -0.55, 0.86, 0.01, 0.32, 0.21, 0.055, 0xd01c18], ['box', 0, 0.48, 0, 1.9, 0.14, 0.05, 0xf08a18],
    ['box', 0.82, 0, 0.12, 0.06, 1.0, 0.06, 0xc8c8c4, 0, -0.22], ['box', 0.82, 0, -0.12, 0.06, 1.0, 0.06, 0xc8c8c4, 0, 0.22], ['box', -0.82, 0, 0.12, 0.06, 1.0, 0.06, 0xc8c8c4, 0, -0.22], ['box', -0.82, 0, -0.12, 0.06, 1.0, 0.06, 0xc8c8c4, 0, 0.22]],
  closed: () => [...PARTS.barrier(), ['box', 0, 1.02, 0.04, 1.1, 0.46, 0.03, 0xf08a18], ['box', 0, 1.12, 0.06, 0.9, 0.12, 0.01, 0x141414]],
  post: () => [['cyl', 0, 0, 0, 0.07, 1.0, 0.07, 0x2a2a2e], ['box', 0, 0, 0, 0.3, 0.05, 0.3, 0x1a1a1c]],
  placard: (col = 0xf0f0e8) => [['cyl', 0.0, 0.9, 0, 0.035, 1.15, 0.035, 0x8a6a40], ['box', 0, 1.75, 0, 0.66, 0.46, 0.03, col], ['box', 0, 1.82, 0.02, 0.5, 0.07, 0.005, 0x1a1a1a], ['box', 0, 1.7, 0.02, 0.4, 0.06, 0.005, 0xb01818]],
  light: () => [['cyl', 0, 0, 0, 0.06, 2.9, 0.06, 0x1c1c1e], ['box', 0.35, 0, 0, 0.05, 1.2, 0.05, 0x1c1c1e, 0, 0, 0.5], ['box', 0, 2.75, 0.05, 0.62, 0.5, 0.34, 0x202024, 0, 0.35], ['box', 0, 2.62, 0.26, 0.52, 0.4, 0.03, 0xfff6e0, 0, 0.35]],
  camera: () => [['cyl', 0, 0, 0, 0.08, 1.4, 0.08, 0x1c1c1e], ['box', 0, 1.4, 0, 0.32, 0.36, 0.62, 0x18181a], ['cyl', 0, 1.55, 0.42, 0.16, 0.24, 0.16, 0x0a0a0c, 0, Math.PI / 2], ['box', 0, 1.82, -0.1, 0.06, 0.06, 2.2, 0x2a2a2e]],
  table: (col = 0xe8e4d8) => [['box', 0, 0.72, 0, 1.8, 0.05, 0.8, col], ['box', 0.8, 0, 0, 0.05, 0.72, 0.7, 0x2a2a2e], ['box', -0.8, 0, 0, 0.05, 0.72, 0.7, 0x2a2a2e]],
  speakers: () => [['box', 0, 0, 0, 0.75, 1.05, 0.62, 0x141416], ['box', 0, 1.05, 0, 0.62, 0.72, 0.52, 0x18181a], ['cyl', 0, 0.42, 0.32, 0.5, 0.04, 0.5, 0x2a2a2c, 0, Math.PI / 2], ['cyl', 0, 1.36, 0.27, 0.36, 0.04, 0.36, 0x2a2a2c, 0, Math.PI / 2]],
  grill: () => [['cyl', 0, 0.78, 0, 0.7, 0.42, 0.7, 0x1a1a1a, 0, 0, Math.PI / 2], ['box', 0.3, 0, 0, 0.05, 0.8, 0.05, 0x2a2a2a], ['box', -0.3, 0, 0, 0.05, 0.8, 0.05, 0x2a2a2a]],
  stall: (col = 0xd03a2a) => [['box', 0, 2.3, 0, 2.6, 0.08, 2.0, col], ['cyl', 1.2, 0, 0.9, 0.06, 2.3, 0.06, 0xd8d8d8], ['cyl', -1.2, 0, 0.9, 0.06, 2.3, 0.06, 0xd8d8d8], ['cyl', 1.2, 0, -0.9, 0.06, 2.3, 0.06, 0xd8d8d8], ['cyl', -1.2, 0, -0.9, 0.06, 2.3, 0.06, 0xd8d8d8], ['box', 0, 0.85, 0.6, 2.3, 0.08, 0.7, 0xc8b89a], ['box', 0, 0, 0.6, 2.2, 0.85, 0.05, col]],
  awning: (col = 0xd84a2a, w = 3.2) => [['box', 0, 2.2, 0.8, w, 0.06, 1.5, col, 0, -0.2], ['box', 0, 1.15, 0.05, w * 0.6, 0.06, 0.4, 0xe8e0c8]],
  atm: () => [['box', 0, 0, 0, 0.78, 1.62, 0.6, 0x5a6068], ['box', 0, 1.0, 0.31, 0.5, 0.36, 0.02, 0x2a6ad8], ['box', 0, 0.72, 0.31, 0.36, 0.12, 0.05, 0x1a1a1a], ['box', 0, 1.42, 0.31, 0.7, 0.14, 0.02, 0x1a4a8a]],
  crate: (col = 0xa8804a) => [['box', 0, 0, 0, 0.6, 0.48, 0.5, col]],
  sofa: (col = 0x6a3a2a) => [['box', 0, 0, 0, 1.9, 0.45, 0.85, col], ['box', 0, 0.45, -0.32, 1.9, 0.45, 0.22, col], ['box', 0.88, 0.45, 0, 0.16, 0.25, 0.85, col], ['box', -0.88, 0.45, 0, 0.16, 0.25, 0.85, col]],
  lamp: () => [['cyl', 0, 0, 0, 0.25, 0.04, 0.25, 0x2a2a2a], ['cyl', 0, 0.04, 0, 0.03, 1.4, 0.03, 0x8a8a7a], ['cone', 0, 1.35, 0, 0.42, 0.32, 0.42, 0xe8dcc0]],
  hydrant: () => [['cyl', 0, 0, 0, 0.26, 0.55, 0.26, 0xc81c18], ['cyl', 0, 0.55, 0, 0.18, 0.12, 0.18, 0xc81c18]],
  puddle: () => [],
  bag: () => [['box', 0, 0, 0, 0.55, 0.32, 0.3, 0x1c1c22]],
  case: () => [['box', 0, 0, 0, 0.46, 0.34, 0.1, 0x2a1c14]],
  ramp: () => [['box', 0, 0.0, 0, 2.4, 0.08, 3.6, 0x4a4e56, 0, -0.22]],
  junction: () => [['box', 0, 0, 0, 0.9, 1.4, 0.5, 0x7a8078], ['box', 0, 1.0, 0.26, 0.5, 0.2, 0.01, 0xf0c818]],
  podium: () => [['box', 0, 0, 0, 0.6, 1.1, 0.45, 0x2a2e3a], ['box', 0, 1.1, 0, 0.7, 0.06, 0.55, 0x2a2e3a]],
  booth: () => [['box', 0, 0, 0, 1.6, 0.95, 0.7, 0x141418], ['box', 0, 0.95, 0, 1.5, 0.05, 0.6, 0x2a2a30], ['box', 0.4, 1.0, 0, 0.42, 0.06, 0.42, 0x3a3a40], ['box', -0.4, 1.0, 0, 0.42, 0.06, 0.42, 0x3a3a40]],
};

const GLOW_N = 320;
const GLOW_VS = `attribute float size; varying vec3 vC; varying float vFog; uniform float uScale; uniform float fogDensity;
  void main(){ vC=color; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_Position=projectionMatrix*mv; float d=-mv.z; gl_PointSize=clamp(size*uScale/d, 1.5, 120.0); vFog=exp(-fogDensity*fogDensity*d*d*0.3); }`;
const GLOW_FS = `uniform sampler2D map; varying vec3 vC; varying float vFog;
  void main(){ vec4 t=texture2D(map,gl_PointCoord); gl_FragColor=vec4(vC*t.a*vFog, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class EvFx {
  constructor(scene) {
    this.scene = scene;
    const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    this.pools = { box: new Pool(scene, new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), 640, mat, true), cyl: new Pool(scene, new THREE.CylinderGeometry(0.5, 0.5, 1, 9).translate(0, 0.5, 0), 220, mat, true), cone: new Pool(scene, new THREE.ConeGeometry(0.5, 1, 10).translate(0, 0.5, 0), 110, mat, false) };
    this.props = [];
    // additive glow sprites (film lights, string lights, phone torches, truck awnings)
    const g = new THREE.BufferGeometry(); this.gPos = new Float32Array(GLOW_N * 3).fill(-9999); this.gCol = new Float32Array(GLOW_N * 3); this.gSize = new Float32Array(GLOW_N);
    g.setAttribute('position', new THREE.BufferAttribute(this.gPos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('color', new THREE.BufferAttribute(this.gCol, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('size', new THREE.BufferAttribute(this.gSize, 1).setUsage(THREE.DynamicDrawUsage));
    this.glowMat = new THREE.ShaderMaterial({ uniforms: { map: { value: TEX.glow }, uScale: { value: 600 }, fogDensity: { value: 0.001 } }, vertexShader: GLOW_VS, fragmentShader: GLOW_FS, vertexColors: true, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
    this.glowPts = new THREE.Points(g, this.glowMat); this.glowPts.frustumCulled = false; this.glowPts.renderOrder = 6; g.setDrawRange(0, 0); scene.add(this.glowPts);
    this.glows = []; this.gFree = []; this.gN = 0; this.gDirty = false;
    // water sheets (burst main, hosed-down street)
    this.puddles = [];
    this.fires = []; this.heli = null; this.dogs = [];
    this.dark = null; // blackout state
  }
  get lq() { return G.quality.level; }

  // ---------------------------------------------------------------- props
  // place a composite at (x, z) facing yaw. o: { y, follow: ped|vehicle, fo: {lx, ly, lz, yaw} }
  add(parts, x, z, yaw = 0, o = {}) {
    if (typeof parts === 'string') parts = PARTS[parts]();
    const pr = { parts: [], x, z, y: o.y ?? M.groundHeight(x, z), yaw, pitch: 0, follow: o.follow || null, fo: o.fo || null, alive: true };
    for (const q of parts) { const P = this.pools[q[0]], i = P.alloc(); if (i < 0) continue; P.color(i, q[7]); pr.parts.push({ P, i, q }); }
    this._place(pr); this.props.push(pr); return pr;
  }
  move(pr, x, z, yaw = pr.yaw, y = null) { pr.x = x; pr.z = z; pr.yaw = yaw; pr.y = y ?? M.groundHeight(x, z); this._place(pr); }
  _place(pr) {
    const c = Math.cos(pr.yaw), s = Math.sin(pr.yaw);
    for (const p of pr.parts) { const q = p.q; p.P.set(p.i, pr.x + q[1] * c + q[3] * s, pr.y + q[2], pr.z - q[1] * s + q[3] * c, q[4], q[5], q[6], pr.yaw + (q[8] || 0), (q[9] || 0) + (pr.pitch || 0), q[10] || 0); }
  }
  remove(pr) { if (!pr || !pr.alive) return; pr.alive = false; for (const p of pr.parts) p.P.release(p.i); const i = this.props.indexOf(pr); if (i >= 0) this.props.splice(i, 1); }
  // a strip of police tape on posts through the points (closed loop if loop)
  tape(pts, loop = false, col = 0xf2d21a) {
    const parts = [], n = pts.length, ax = pts[0].x, az = pts[0].z, ay = M.groundHeight(ax, az);
    for (let k = 0; k < n; k++) { const a = pts[k]; parts.push(['cyl', a.x - ax, M.groundHeight(a.x, a.z) - ay, a.z - az, 0.06, 1.0, 0.06, 0x2a2a2e]); }
    for (let k = 0; k < (loop ? n : n - 1); k++) {
      const a = pts[k], b = pts[(k + 1) % n], dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz); if (L < 0.2) continue;
      const mx = (a.x + b.x) / 2 - ax, mz = (a.z + b.z) / 2 - az, yaw = Math.atan2(dx, dz);
      parts.push(['box', mx, 0.88, mz, 0.012, 0.08, L, col, yaw], ['box', mx, 0.5, mz, 0.012, 0.08, L, col, yaw]);
    }
    // parts carry world-aligned offsets: build with yaw 0
    return this.add(parts, ax, az, 0, { y: ay });
  }
  // glow sprite; returns a handle you can move
  glow(x, y, z, hex, size = 2) {
    const i = this.gFree.length ? this.gFree.pop() : this.gN < GLOW_N ? this.gN++ : -1; if (i < 0) return null;
    _c.setHex(hex); const h = { i, x, y, z, r: _c.r, g: _c.g, b: _c.b, size, k: 1, alive: true }; this.glows.push(h); this._glowSet(h); return h;
  }
  glowMove(h, x, y, z) { if (!h || !h.alive) return; h.x = x; h.y = y; h.z = z; this._glowSet(h); }
  glowScale(h, k) { if (!h || !h.alive) return; h.k = k; this._glowSet(h); }
  _glowSet(h) { const i = h.i * 3; this.gPos[i] = h.x; this.gPos[i + 1] = h.y; this.gPos[i + 2] = h.z; this.gCol[i] = h.r * h.k; this.gCol[i + 1] = h.g * h.k; this.gCol[i + 2] = h.b * h.k; this.gSize[h.i] = h.size; this.gDirty = true; }
  unglow(h) { if (!h || !h.alive) return; h.alive = false; this.gPos[h.i * 3 + 1] = -9999; this.gFree.push(h.i); this.gDirty = true; const k = this.glows.indexOf(h); if (k >= 0) this.glows.splice(k, 1); if (!this.glows.length) { this.gFree.length = 0; this.gN = 0; } }
  // lights strung between two points, sagging in the middle
  string(a, b, n = 10, h = 4.2, cols = [0xffd890, 0xff8a6a, 0x8ad0ff, 0xffe8a0]) {
    const out = []; for (let k = 0; k <= n; k++) { const t = k / n, x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t, y = M.groundHeight(x, z) + h - Math.sin(t * Math.PI) * 0.8; const g = this.glow(x, y, z, cols[k % cols.length], 0.55); if (g) out.push(g); } return out;
  }
  puddle(x, z, w, d, yaw = 0) {
    const geo = new THREE.PlaneGeometry(1, 1); geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({ color: 0x5a7486, roughness: 0.04, metalness: 0.55, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const m = new THREE.Mesh(geo, mat); m.position.set(x, M.groundHeight(x, z) + 0.05, z); m.rotation.y = yaw; m.scale.set(0.01, 1, 0.01); m.renderOrder = 2; this.scene.add(m);
    const p = { m, x, z, w, d, k: 0, want: 1 }; this.puddles.push(p); return p;
  }
  unpuddle(p) { if (!p) return; p.want = 0; p.drop = true; }

  // ---------------------------------------------------------------- fire
  // a fire at (x,y,z): size ~1 car, ~1.4 window, heat 0..1 grows toward 1 until hosed down.
  fire(x, y, z, size = 1, o = {}) {
    const f = { x, y, z, size, heat: o.heat ?? 0.35, grow: o.grow ?? 0.05, out: false, steam: 0, t: 0, emT: 0, follow: o.follow || null, oy: o.oy || 0, window: !!o.window, nx: o.nx || 0, nz: o.nz || 0, burnR: o.burnR ?? size * 1.4, hosed: 0, owner: o.owner || null, wreck: o.wreck || null, life: o.life || 0 };
    this.fires.push(f); return f;
  }
  douse(f, amount) { if (!f || f.out) return; f.heat -= amount; f.hosed = 0.4; if (f.heat <= 0) { f.heat = 0; f.out = true; f.steam = 7; if (f.wreck && !f.wreck.removed) { if (f.wreck.exploded) f.wreck.removeT = Math.min(f.wreck.removeT || 40, 45); else f.wreck.burning = 0; } } }
  _fires(dt) {
    const cam = G.camera.position, P = G.player, PS = G.particles, lq = this.lq;
    for (let i = this.fires.length - 1; i >= 0; i--) {
      const f = this.fires[i]; f.t += dt; if (f.hosed > 0) f.hosed -= dt;
      if (f.owner && f.owner.dead && Math.hypot(f.x - cam.x, f.z - cam.z) > 260) { this.fires.splice(i, 1); continue; } // an ended event's fire nobody is watching
      if (f.wreck && f.wreck.exploded && !f.wreck._svcBoom && !f.out && f.heat < 0.8) { f.wreck._svcBoom = true; f.heat = 0.9; } // it went up before the crew got there
      if (f.follow) { if (f.follow.removed) { this.fires.splice(i, 1); continue; } f.x = f.follow.x; f.z = f.follow.z; f.y = f.follow.y + f.oy; }
      if (f.life && f.t > f.life && !f.out) { f.out = true; f.steam = 3; }
      if (f.out) { f.steam -= dt; if (PS && f.steam > 0) { f.emT -= dt; if (f.emT <= 0) { f.emT = 0.12; PS.spawn('smoke', f.x + rand(-0.4, 0.4), f.y + 0.4, f.z + rand(-0.4, 0.4), rand(-0.3, 0.3), rand(1.2, 2.2), rand(-0.3, 0.3), f.size * 1.2); } } if (f.steam <= 0) this.fires.splice(i, 1); continue; }
      if (f.hosed <= 0) f.heat = Math.min(1, f.heat + f.grow * dt);
      const d = Math.hypot(f.x - cam.x, f.z - cam.z); if (!PS || d > 260) continue;
      const h = f.heat, lod = d > 120 ? 0.35 : d > 60 ? 0.65 : 1, rate = (lq === 0 ? 10 : lq === 1 ? 18 : 26) * lod * (0.35 + h) * Math.sqrt(f.size);
      f.emT += dt * rate;
      while (f.emT >= 1) {
        f.emT -= 1; const s = f.size * (0.5 + h * 0.7);
        const ox = rand(-0.45, 0.45) * f.size, oz = rand(-0.45, 0.45) * f.size;
        if (chance(0.72)) PS.spawn('fire', f.x + ox + f.nx * 0.3, f.y + rand(0, 0.3), f.z + oz + f.nz * 0.3, rand(-0.3, 0.3) + f.nx * 0.8, rand(1.6, 3.4) * (0.6 + h * 0.5), rand(-0.3, 0.3) + f.nz * 0.8, s);
        if (chance(0.34)) PS.spawn('smokeDark', f.x + ox * 0.6 + f.nx * 0.6, f.y + 1 + h, f.z + oz * 0.6 + f.nz * 0.6, rand(-0.3, 0.3) + f.nx * 0.5, rand(1.6, 2.8), rand(-0.3, 0.3) + f.nz * 0.5, s * 1.3);
        if (chance(0.08)) PS.spawn('ember', f.x + ox, f.y + 0.5, f.z + oz, rand(-1, 1), rand(2, 4.5), rand(-1, 1));
      }
      // standing in it hurts
      if (!P.inVehicle && !P.dead && Math.abs(P.y - f.y) < 2.6 && dist2(P.x, P.z, f.x, f.z) < f.burnR * h) P.damage(14 * dt, null, 'fire');
    }
  }
  // a crew member hosing a fire: water arcs from the nozzle (none at Low)
  spray(ped, f, dt) {
    if (!f || f.out) return;
    this.douse(f, dt * 0.075);
    const PS = G.particles, cam = G.camera.position; if (!PS || this.lq === 0 || dist2(ped.x, ped.z, cam.x, cam.z) > 110) return;
    ped._hoseT = (ped._hoseT || 0) + dt * (this.lq === 1 ? 26 : 44);
    const nx = ped.x + Math.sin(ped.yaw) * 0.6, nz = ped.z + Math.cos(ped.yaw) * 0.6, ny = ped.y + 1.25;
    const tx = f.x, tz = f.z, ty = f.y + 0.4, dx = tx - nx, dz = tz - nz, d = Math.hypot(dx, dz) || 1, hv = 11.5, T = d / hv, vy = (ty - ny + 0.5 * 12 * T * T) / T;
    while (ped._hoseT >= 1) { ped._hoseT -= 1; PS.spawn('water', nx, ny, nz, dx / d * hv + rand(-0.6, 0.6), vy + rand(-0.6, 0.6), dz / d * hv + rand(-0.6, 0.6), 0.8); if (chance(0.25)) PS.spawn('mist', tx + rand(-1, 1), ty + rand(0, 1), tz + rand(-1, 1), rand(-1, 1), 1, rand(-1, 1)); }
  }

  // ---------------------------------------------------------------- police helicopter (raid events): body, rotor, searchlight cone and pool
  heliOn(x, z) {
    if (!this.heli) {
      const g = new THREE.Group(), dark = new THREE.MeshLambertMaterial({ color: 0x1a2a4a }), white = new THREE.MeshLambertMaterial({ color: 0xe8e8ec });
      const body = new THREE.Mesh(new THREE.SphereGeometry(1.45, 10, 8), dark); body.scale.set(1, 0.95, 1.9); g.add(body);
      const tail = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.4, 5), dark); tail.position.set(0, 0.3, -4.4); g.add(tail);
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.4, 0.8), white); fin.position.set(0, 0.9, -6.6); g.add(fin);
      for (const s of [-1, 1]) { const sk = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 4), dark); sk.position.set(s * 1.2, -1.7, 0.2); g.add(sk); }
      const rotor = new THREE.Mesh(new THREE.BoxGeometry(11, 0.06, 0.4), new THREE.MeshBasicMaterial({ color: 0x0a0a0c, transparent: true, opacity: 0.7 })); rotor.position.y = 1.6; g.add(rotor); const r2 = rotor.clone(); r2.rotation.y = Math.PI / 2; rotor.add(r2);
      const cone = new THREE.Mesh(new THREE.ConeGeometry(6, 50, 14, 1, true), new THREE.MeshBasicMaterial({ color: 0xdfeaff, transparent: true, opacity: 0.08, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
      cone.geometry.translate(0, -25, 0); this.scene.add(cone);
      const pg = new THREE.PlaneGeometry(1, 1); pg.rotateX(-Math.PI / 2);
      const pool = new THREE.Mesh(pg, new THREE.MeshBasicMaterial({ map: TEX.glow, color: 0xe8f0ff, transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })); pool.renderOrder = 3; this.scene.add(pool);
      g.visible = false; this.scene.add(g); this.heli = { g, rotor, cone, pool, x, y: 90, z, ang: 0, tx: x, tz: z, sx: x, sz: z, on: false };
    }
    const H = this.heli; H.on = true; H.leave = false; H.g.visible = true; H.cone.visible = true; H.pool.visible = true; const a = rand(0, 6.28); H.x = x + Math.cos(a) * 240; H.z = z + Math.sin(a) * 240; H.y = 90; H.tx = x; H.tz = z; H.sx = x; H.sz = z; return H;
  }
  heliOff() { if (this.heli) this.heli.leave = true; }
  _heli(dt) {
    const H = this.heli; if (!H || !H.on) return;
    H.ang += dt * 0.28; const P = G.player;
    let gx, gz; if (H.leave) { gx = H.x + (H.x - P.x); gz = H.z + (H.z - P.z); } else { gx = H.tx + Math.cos(H.ang) * 36; gz = H.tz + Math.sin(H.ang) * 36; }
    const k = 1 - Math.exp(-dt * 0.7); H.x += (gx - H.x) * k; H.z += (gz - H.z) * k; H.y += ((H.leave ? 140 : Math.max(M.groundHeight(H.x, H.z), 0) + 48) - H.y) * (1 - Math.exp(-dt * 0.6));
    const ks = 1 - Math.exp(-dt * 2.5), sx = H.spot ? H.spot.x : H.tx + Math.sin(G.time * 0.7) * 5, sz = H.spot ? H.spot.z : H.tz + Math.cos(G.time * 0.53) * 5; H.sx += (sx - H.sx) * ks; H.sz += (sz - H.sz) * ks;
    H.g.position.set(H.x, H.y, H.z); H.g.rotation.set(0.12, Math.atan2(H.sx - H.x, H.sz - H.z), 0); H.rotor.rotation.y += dt * 38;
    const night = G.sky ? G.sky.lampsOn : 0;
    H.cone.position.set(H.x, H.y - 1, H.z); H.cone.lookAt(H.sx, 0, H.sz); H.cone.rotateX(-Math.PI / 2); H.cone.material.opacity = 0.025 + 0.08 * night; H.cone.visible = night > 0.15 && !H.leave;
    const gy = M.groundHeight(H.sx, H.sz); H.pool.position.set(H.sx, gy + 0.08, H.sz); H.pool.scale.set(16, 1, 16); H.pool.material.opacity = (H.leave ? 0 : 0.85) * night; H.pool.visible = night > 0.15;
    if (G.audio) G.audio.heli(H.x, H.y, H.z, true);
    if (H.leave && dist2(H.x, H.z, P.x, P.z) > 380) { H.on = false; H.g.visible = false; H.cone.visible = false; H.pool.visible = false; }
  }

  // ---------------------------------------------------------------- a dog (box-built, four swinging legs)
  dog(x, z, col = 0x8a5a2a) {
    const g = new THREE.Group(), m = new THREE.MeshLambertMaterial({ color: col }), dk = new THREE.MeshLambertMaterial({ color: 0x2a1a10 }), wh = new THREE.MeshLambertMaterial({ color: 0xe8e0d0 });
    const box = (w, h, d, x0, y0, z0, mat) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); b.position.set(x0, y0, z0); b.castShadow = true; g.add(b); return b; };
    box(0.32, 0.3, 0.75, 0, 0.5, 0, m); box(0.24, 0.24, 0.3, 0, 0.72, 0.45, m); box(0.14, 0.12, 0.16, 0, 0.66, 0.66, wh); box(0.06, 0.05, 0.04, 0, 0.7, 0.75, dk);
    for (const s of [-1, 1]) box(0.06, 0.14, 0.08, s * 0.1, 0.89, 0.42, dk);
    box(0.25, 0.08, 0.05, 0, 0.6, 0.3, new THREE.MeshLambertMaterial({ color: 0xc81c28 })); // collar
    const tail = box(0.05, 0.05, 0.3, 0, 0.64, -0.48, m); tail.rotation.x = -0.6;
    const legs = []; for (const [lx, lz] of [[0.11, 0.28], [-0.11, 0.28], [0.11, -0.28], [-0.11, -0.28]]) { const L = new THREE.Group(); L.position.set(lx, 0.42, lz); const b = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.42, 0.08), m); b.position.y = -0.21; b.castShadow = true; L.add(b); g.add(L); legs.push(L); }
    this.scene.add(g); const d = { g, legs, tail, x, z, y: M.groundHeight(x, z), yaw: rand(0, 6.28), vx: 0, vz: 0, phase: 0, removed: false, barkT: 2 };
    this.dogs.push(d); this._dogPose(d); return d;
  }
  dogMove(d, tx, tz, speed, dt) {
    const dx = tx - d.x, dz = tz - d.z, l = Math.hypot(dx, dz);
    const want = l > 0.4 ? speed : 0; const ux = l > 0.01 ? dx / l : 0, uz = l > 0.01 ? dz / l : 0;
    d.vx += (ux * want - d.vx) * Math.min(1, dt * 6); d.vz += (uz * want - d.vz) * Math.min(1, dt * 6);
    const nx = d.x + d.vx * dt, nz = d.z + d.vz * dt; const pt = { x: nx, z: nz }; G.col.resolveCircle(pt, 0.3, d.y + 0.2, d.y + 0.8); d.x = pt.x; d.z = pt.z; d.y = M.groundHeight(d.x, d.z);
    const sp = Math.hypot(d.vx, d.vz); if (sp > 0.2) d.yaw = Math.atan2(d.vx, d.vz); d.phase += sp * dt * 5.5; return l;
  }
  _dogPose(d) { const sp = Math.hypot(d.vx, d.vz); d.g.position.set(d.x, d.y, d.z); d.g.rotation.y = d.yaw; d.legs.forEach((L, i) => { L.rotation.x = sp > 0.1 ? Math.sin(d.phase + (i === 0 || i === 3 ? 0 : Math.PI)) * 0.7 : 0; }); d.tail.rotation.y = Math.sin(G.time * (sp > 0.1 ? 14 : 6)) * 0.6; }
  undog(d) { if (!d || d.removed) return; d.removed = true; this.scene.remove(d.g); d.g.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); const i = this.dogs.indexOf(d); if (i >= 0) this.dogs.splice(i, 1); }

  // ---------------------------------------------------------------- blackout: street lamps, their light pools, traffic signals and windows go dark in a rectangle
  blackout(x0, z0, x1, z1) {
    this.lightsOn(); const Pr = G.props; if (!Pr || !Pr.glowPoints) return;
    const D = this.dark = { x0, z0, x1, z1, glows: [], sigs: [] };
    const pos = Pr.glowPoints.geometry.attributes.position;
    for (const g of Pr.glows) { if (!g.alive || g.x < x0 || g.x > x1 || g.z < z0 || g.z > z1) continue; D.glows.push(g); pos.setY(g.index, -9999); if (g.poolMesh) { _m.makeScale(0, 0, 0); g.poolMesh.setMatrixAt(g.poolIndex, _m); g.poolMesh.instanceMatrix.needsUpdate = true; } }
    pos.needsUpdate = true;
    for (const s of Pr.signals) { if (s.x < x0 || s.x > x1 || s.z < z0 || s.z > z1) continue; D.sigs.push([s, s.dead]); s.dead = true; s.state = -1; } Pr._sigPhase = -1;
    if (FX.uDark) FX.uDark.value.set(x0, z0, x1, z1);
  }
  lightsOn() {
    const D = this.dark; if (!D) return; this.dark = null; const Pr = G.props;
    const pos = Pr.glowPoints.geometry.attributes.position;
    for (const g of D.glows) { if (!g.alive) continue; pos.setY(g.index, g.y); if (g.poolMesh) { _p.set(g.x, M.groundHeight(g.x, g.z) + 0.04, g.z); _s.set(15, 1, 15); _q.identity(); g.poolMesh.setMatrixAt(g.poolIndex, _m.compose(_p, _q, _s)); g.poolMesh.instanceMatrix.needsUpdate = true; } }
    pos.needsUpdate = true;
    for (const [s, was] of D.sigs) { s.dead = was; s.state = -1; } Pr._sigPhase = -1;
    if (FX.uDark) FX.uDark.value.set(0, 0, -1, -1);
  }

  update(dt) {
    // composites that ride on someone
    for (const pr of this.props) {
      const f = pr.follow; if (!f) continue; if (f.removed) continue;
      const fo = pr.fo || {}, c = Math.cos(f.yaw), s = Math.sin(f.yaw), lx = fo.lx || 0, lz = fo.lz || 0;
      pr.x = f.x + lx * c + lz * s; pr.z = f.z - lx * s + lz * c; pr.y = (f.y ?? M.groundHeight(pr.x, pr.z)) + (fo.ly || 0); pr.yaw = f.yaw + (fo.yaw || 0); pr.pitch = fo.pitch || 0; this._place(pr);
    }
    for (const k in this.pools) this.pools[k].flush();
    if (this.gDirty) { const A = this.glowPts.geometry.attributes; A.position.needsUpdate = true; A.color.needsUpdate = true; A.size.needsUpdate = true; this.gDirty = false; }
    this.glowPts.geometry.setDrawRange(0, this.gN); this.glowPts.visible = this.gN > 0;
    this.glowMat.uniforms.uScale.value = (G.gfx ? G.gfx.renderH : G.renderer.domElement.height) * 0.55; if (G.scene.fog) this.glowMat.uniforms.fogDensity.value = G.scene.fog.density || 0.001;
    for (let i = this.puddles.length - 1; i >= 0; i--) { const p = this.puddles[i]; p.k += (p.want - p.k) * Math.min(1, dt * 0.25); p.m.scale.set(Math.max(0.01, p.w * Math.min(1, p.k * 1.4)), 1, Math.max(0.01, p.d * Math.min(1, p.k * 1.4))); p.m.material.opacity = 0.62 * p.k; if (p.drop && p.k < 0.03) { this.scene.remove(p.m); p.m.geometry.dispose(); p.m.material.dispose(); this.puddles.splice(i, 1); } }
    this._fires(dt);
    this._heli(dt);
    for (const d of this.dogs) this._dogPose(d);
  }
  // everything owned by events, for leak checks
  counts() { return { box: this.pools.box.used, cyl: this.pools.cyl.used, cone: this.pools.cone.used, glows: this.glows.length, fires: this.fires.length, puddles: this.puddles.length, dogs: this.dogs.length, props: this.props.length }; }
}
