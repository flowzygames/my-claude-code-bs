'use strict';
/* Boot, the frame loop and the camera. */
const Main = {
  scale: 1, slow: 0, view: 'ext',
  quality() { const q = OPT.qua === 'auto' ? (coarse ? 'low' : 'mid') : OPT.qua; return { low: q === 'low', high: q === 'high' }; },
  init() {
    UI.init(); let r; const q = this.q = this.quality();
    try { r = this.r = new THREE.WebGLRenderer({ canvas: $('c'), antialias: !q.low, powerPreference: 'high-performance' }); } catch (e) { $('loadT').textContent = 'This game needs WebGL, and this browser has it turned off.'; $('loadB').hidden = true; return; }
    if (THREE.ColorManagement) { THREE.ColorManagement.legacyMode = false; THREE.ColorManagement.enabled = true; } r.outputEncoding = THREE.sRGBEncoding; r.toneMapping = THREE.ACESFilmicToneMapping; r.shadowMap.enabled = true; r.shadowMap.type = q.low ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap; this.bright();
    this.cam = new THREE.PerspectiveCamera(72, 1, 0.05, 90); this.cam.rotation.order = 'YXZ'; this.ecam = new THREE.PerspectiveCamera(38, 1, 0.5, 700); this.maxRatio = Math.min(devicePixelRatio || 1, q.low ? 1.5 : q.high ? 2 : 1.6); addEventListener('resize', () => this.size()); this.size(); Input.init(); this.load();
  },
  bright() { if (this.r) this.r.toneMappingExposure = OPT.bri * 1.55; },
  size() { const w = innerWidth, h = innerHeight, a = w / h; this.r.setPixelRatio(this.maxRatio * this.scale); this.r.setSize(w, h, false); const v = a > 1 ? 70 : clamp(2 * Math.atan(Math.tan(0.52) / a) * 180 / Math.PI, 70, 92); this.cam.aspect = this.ecam.aspect = a; this.cam.fov = v; this.ecam.fov = a > 1 ? 38 : 44; this.cam.updateProjectionMatrix(); this.ecam.updateProjectionMatrix(); },
  load() {
    const bar = $('loadB').firstElementChild, steps = Object.keys(TEXTURE_RECIPES).length, self = this; let n = 0;
    const run = function* () { for (const _ of buildTextures(self.q.low ? 256 : 512)) yield 0.45 * ++n / steps; makeMaterials(self.r); self.ext = new Exterior(); yield 0.5; const W = G.W = new World(self.q); for (const k of W.build()) yield 0.5 + k * 0.45; self.icons(); yield 0.98; }();
    const tick = () => { const t = performance.now(); let s; do { s = run.next(); } while (!s.done && performance.now() - t < 24); if (!s.done) { bar.style.width = s.value * 100 + '%'; setTimeout(tick, 0); return; } self.ready(); }; const go = () => setTimeout(tick, 0);
    if (document.fonts && document.fonts.load) Promise.race([Promise.all([document.fonts.load('46px "Stardos Stencil"'), document.fonts.load('700 46px "Stardos Stencil"')]), new Promise(r => setTimeout(r, 1500))]).then(go, go); else go();
  },
  ready() { $('loadT').hidden = $('loadB').hidden = true; G.S = null; UI.title(); this.last = performance.now(); requestAnimationFrame(t => this.frame(t)); this.loaded = true; },
  outside(mode) { this.view = 'ext'; this.ext.set(mode); },
  play(cont) {
    Snd.init(); Snd.setVol(OPT.vol); UI.closeAll(); if (!(cont && G.load(store.get('run', null)))) G.start(OPT.diff); UI.show('title', false); UI.show('end', false); UI.show('veil', false); UI.show('hud'); UI.flash(0); this.view = 'in'; Input.reset(); UI.halt = false; Input.lock();
    if (!cont) { UI.timed('toast', coarse ? 'Left thumb moves. Right thumb looks. Crouch to stay quiet.' : 'W A S D to move, mouse to look, C to crouch, E to use.', 6500); setTimeout(() => { if (G.mode === 'play' && G.S.time < 14) UI.timed('toast', 'There is a card on the workbench by the wall.', 5000); }, 7600); }
  },
  /* photographs each item once for the inventory */
  icons() {
    const s = new THREE.Scene(), c = new THREE.PerspectiveCamera(30, 1, 0.01, 20), T = new THREE.WebGLRenderTarget(128, 128), px = new Uint8Array(128 * 128 * 4); s.add(new THREE.HemisphereLight(0xffffff, 0x445048, 1.1)); const d = new THREE.DirectionalLight(0xfff0d8, 2.1); d.position.set(1, 2, 1.6); s.add(d); const tm = this.r.toneMapping; this.r.toneMapping = THREE.NoToneMapping; this.r.setClearColor(0, 0);
    for (const k of Object.keys(ITEM_BUILD)) { if (k === 'note') continue; const g = itemMesh(k); if (k === 'oars') g.rotation.z = -0.6; if (k === 'key' || k === 'pry' || k === 'carbon') g.rotation.set(0.9, 0.5, 0.35); s.add(g); const b = new THREE.Box3().setFromObject(g), m = b.getCenter(new THREE.Vector3()), r = b.getSize(new THREE.Vector3()).length() / 2; c.position.set(m.x + r * 0.9, m.y + r * 1.6, m.z + r * 3.4); c.lookAt(m); this.r.setRenderTarget(T); this.r.clear(); this.r.render(s, c); this.r.readRenderTargetPixels(T, 0, 0, 128, 128, px); s.remove(g); const v = document.createElement('canvas'); v.width = v.height = 128; const x = v.getContext('2d'), im = x.createImageData(128, 128); for (let j = 0; j < 128; j++) for (let i = 0; i < 128; i++) { const a = ((127 - j) * 128 + i) * 4, o = (j * 128 + i) * 4; for (let q = 0; q < 3; q++) im.data[o + q] = Math.pow(px[a + q] / 255, 1 / 2.2) * 255; im.data[o + 3] = px[a + 3]; } x.putImageData(im, 0, 0); UI.icons[k] = v.toDataURL(); }
    this.r.setRenderTarget(null); T.dispose(); this.r.toneMapping = tm; this.r.setClearColor(0x0d1715, 1);
  },
  camera(dt) {
    const p = G.pl, e = G.eye(), c = this.cam, W = G.W; G.shakeV = Math.max(0, G.shakeV - dt * 1.9); const k = G.shakeV * G.shakeV * 0.05, bob = OPT.calm || p.hide ? 0 : clamp(p.speed / 2.3, 0, 1.4) * (p.crouch ? 0.5 : 1), b = p.bob * 4.4;
    c.position.set(e.x + Math.cos(p.yaw) * Math.sin(b * 0.5) * 0.018 * bob, e.y + Math.abs(Math.sin(b * 0.5)) * 0.032 * bob - 0.012, e.z - Math.sin(p.yaw) * Math.sin(b * 0.5) * 0.018 * bob); c.rotation.set(p.pitch + (Math.random() - 0.5) * k, p.yaw + Math.PI + (Math.random() - 0.5) * k, Math.sin(b * 0.5) * 0.004 * bob + (Math.random() - 0.5) * k);
    const fx = Math.sin(p.yaw) * Math.cos(p.pitch), fy = Math.sin(p.pitch), fz = Math.cos(p.yaw) * Math.cos(p.pitch); this.dir = { x: fx, y: fy, z: fz }; this.tk = damp(this.tk || 0, p.torch ? 1 : 0, 16, dt); const rx = -Math.cos(p.yaw), rz = Math.sin(p.yaw);
    W.torch.position.set(e.x + rx * 0.2, e.y - 0.16, e.z + rz * 0.2); W.torch.target.position.set(e.x + fx * 6, e.y + fy * 6, e.z + fz * 6); W.torch.intensity = 2.5 * this.tk; W.spill.position.set(e.x, e.y + 0.1, e.z); W.spill.intensity = p.hide ? 0 : 0.15 + 0.1 * this.tk;
    const m = W.torchModel; if (!m.parent) { this.cam.add(m); W.scene.add(this.cam); } m.visible = this.tk > 0.02 && !p.hide; m.position.set(0.21 + Math.sin(b * 0.5) * 0.008 * bob, -0.2 - (1 - this.tk) * 0.25 + Math.abs(Math.cos(b * 0.5)) * 0.008 * bob, -0.42); m.rotation.set(0.05, 0.1, 0);
  },
  frame(t) {
    requestAnimationFrame(t2 => this.frame(t2)); const raw = (t - this.last) / 1000, dt = clamp(raw, 0.001, 0.05); this.last = t; this.pace(raw); this.tick(dt);
  },
  tick(dt) {
    if (this.view === 'ext') { this.ext.update(dt, this.ecam, this.ecam.aspect); this.r.render(this.ext.scene, this.ecam); if (Snd.ctx) Snd.dread.gain.setTargetAtTime(0, Snd.ctx.currentTime, 0.4); return; }
    if (!UI.halt && !UI.busy) { const i = Input.read(); if (UI.open('latch')) { i.mx = i.my = i.lx = i.ly = 0; } G.step(dt, i); }
    if (this.view !== 'in') return; this.camera(dt); const p = G.pl, H = G.H, R = regionAt(p.x, p.z), g = propById.generator; UI.frame(G, dt); Snd.update(this.cam.position, this.dir, H.x, H.y + 1.7, H.z, { dread: H.mood === 'red' ? 1 : (G.fear || 0) * 0.7 + 0.1, outside: R && (R.open || R.glass), under: p.under, gen: G.S.power ? clamp(1 - Math.hypot(p.x - g.x, p.z - g.z) / 16, 0.02, 1) * 0.16 : 0 }); this.r.render(G.W.scene, this.cam);
  },
  /* lowers the resolution if frames run long, raises it again if there is room */
  pace(raw) { if (raw > 0.2) return; this.avg = lerp(this.avg || 0.016, raw, 0.04); this.pn = (this.pn || 0) + 1; if (this.pn < 70) return; if (this.avg > 0.024 && this.scale > 0.5) { this.scale = Math.max(0.5, this.scale - 0.12); this.size(); this.pn = 0; } else if (this.avg < 0.0145 && this.scale < 1) { this.scale = Math.min(1, this.scale + 0.06); this.size(); this.pn = -120; } }
};
{
  const hot = window.claude && window.claude.hot; if (hot && hot.snapshot) hot.snapshot(() => ({ run: G.mode === 'play' && G.S ? G.save() || store.get('run', null) : store.get('run', null) }));
  const boot = d => { if (d && d.run) store.set('run', d.run); Main.init(); }; if (hot && hot.ready) hot.ready(boot); else boot(hot && hot.data);
}
