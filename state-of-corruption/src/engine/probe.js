// A local reflection probe for car paint, glass and rims: a small cube map of the street around the player (the city's
// merged far meshes, which carry lit windows and neon, plus sky and sea), rendered one face per frame every couple of
// seconds and prefiltered by three's PMREM. Cars then reflect the actual street instead of only the sky.
import * as THREE from 'three';
import { G } from '../g.js';

export class EnvProbe {
  constructor(renderer, q) {
    this.r = renderer; this.size = q.probe; this.on = true;
    this.rt = new THREE.WebGLCubeRenderTarget(this.size, { type: THREE.HalfFloatType, generateMipmaps: false, depthBuffer: true });
    this.cube = new THREE.CubeCamera(0.5, 900, this.rt);
    this.scene = new THREE.Scene(); this.scene.add(this.cube);
    this.sun = new THREE.DirectionalLight(0xffffff, 1); this.sunT = new THREE.Object3D(); this.sun.target = this.sunT; this.hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1); this.amb = new THREE.AmbientLight(0xffffff, 0);
    this.scene.add(this.sun, this.sunT, this.hemi, this.amb);
    this.face = 6; this.wait = 0.5; this.period = q.level >= 3 ? 1.4 : q.level >= 2 ? 2.6 : 4; this.meshes = new Map(); this.assigned = false; this.ready = false;
    this.pos = new THREE.Vector3(1e9, 0, 0);
  }
  _sync(city) {
    const S = G.sky, sc = this.scene;
    if (!this.dome && S) {
      this.dome = new THREE.Mesh(S.dome.geometry, S.dome.material); this.dome.scale.setScalar(800); this.dome.frustumCulled = false; this.dome.renderOrder = -10; sc.add(this.dome);
      this.water = new THREE.Mesh(S.water.geometry, S.water.material); this.water.rotation.copy(S.water.rotation); this.water.position.copy(S.water.position); this.water.frustumCulled = false; sc.add(this.water);
    }
    if (city) for (const ch of city.chunks) {
      if (!ch.mesh || this.meshes.has(ch.mesh)) continue;
      const g = new THREE.BufferGeometry(); for (const k in ch.mesh.geometry.attributes) g.setAttribute(k, ch.mesh.geometry.attributes[k]); g.setIndex(ch.mesh.geometry.index); g.boundingSphere = ch.mesh.geometry.boundingSphere; g.boundingBox = ch.mesh.geometry.boundingBox;
      const m = new THREE.Mesh(g, Array.isArray(ch.mesh.material) ? ch.mesh.material[0] : ch.mesh.material); m.matrixAutoUpdate = false; sc.add(m); this.meshes.set(ch.mesh, m);
    }
    sc.fog = G.scene.fog;
    if (S) {
      this.sun.color.copy(S.sun.color); this.sun.intensity = S.sun.intensity; this.sun.position.copy(S.sun.position); this.sunT.position.copy(S.sun.target.position); this.sunT.updateMatrixWorld();
      this.hemi.color.copy(S.hemi.color); this.hemi.groundColor.copy(S.hemi.groundColor); this.hemi.intensity = S.hemi.intensity; this.amb.color.copy(S.amb.color); this.amb.intensity = S.amb.intensity;
      this.dome.visible = this.water.visible = !S.remoteInterior;
    }
  }
  update(cam, dt, city) {
    const S = G.sky; if (!this.on || !S || S.remoteInterior || (S.inK || 0) > 0.5 || !city) return;
    const P = G.player, v = P && P.vehicle, x = v ? v.x : P ? P.x : cam.position.x, z = v ? v.z : P ? P.z : cam.position.z, y = (v ? v.y : P ? P.y : 0) + 1.4;
    this.wait -= dt;
    if (this.face >= 6) {
      if (this.wait > 0 && Math.hypot(x - this.pos.x, z - this.pos.z) < 30) return;
      this.face = 0; this.wait = this.period; this.pos.set(x, y, z);
      this.cube.position.copy(this.pos); this.cube.updateMatrixWorld(true);
      if (this.dome) this.dome.position.copy(this.pos);
      this._sync(city);
    }
    const r = this.r, cur = r.getRenderTarget();
    if (this.cube.coordinateSystem !== r.coordinateSystem) { this.cube.coordinateSystem = r.coordinateSystem; this.cube.updateCoordinateSystem(); }
    const ac = r.autoClear; r.autoClear = true;
    r.setRenderTarget(this.rt, this.face); r.render(this.scene, this.cube.children[this.face]);
    r.autoClear = ac; r.setRenderTarget(cur);
    this.face++;
    if (this.face >= 6) {
      this.rt.texture.needsPMREMUpdate = true; this.ready = true;
      if (!this.assigned && G.vehicles) {
        this.assigned = true;
        const V = G.vehicles;
        // per-type body and glass materials (vehicles v2) as well as the shared ones
        const mats = [[V.paintMat, 1], [V.glassMat, 1], [V.wheelMat, 1], [V.hubMat, 1]];
        if (V.byType) for (const id in V.byType) { const bt = V.byType[id]; mats.push([bt.bodyMat, 1], [bt.glassMat, 1]); }
        for (const [m, k] of mats) if (m && (m.isMeshStandardMaterial || m.isMeshPhysicalMaterial)) { m.envMap = this.rt.texture; m.envMapIntensity = (m.envMapIntensity || 1) * k; m.needsUpdate = true; }
      }
    }
  }
}
