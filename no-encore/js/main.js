'use strict';
/* Boot, the frame loop, the camera and the picture. */

/* Renders the scene in high range, then adds bloom, grain, a vignette and the tone curve in one go. */
class Post {
  constructor(r, low) {
    this.r = r; this.low = low; this.ok = r.capabilities.isWebGL2 && (r.extensions.has('EXT_color_buffer_float') || r.extensions.has('EXT_color_buffer_half_float')); if (!this.ok) return;
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); this.tri = new THREE.Mesh(g); this.tri.frustumCulled = false; this.sc = new THREE.Scene(); this.sc.add(this.tri);
    const mat = (u, fs, add) => new THREE.ShaderMaterial({ uniforms: u, depthTest: false, depthWrite: false, toneMapped: false, blending: add ? THREE.AdditiveBlending : THREE.NoBlending, transparent: !!add, vertexShader: 'varying vec2 u; void main() { u = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: 'varying vec2 u; uniform sampler2D t; uniform vec2 px;\n' + fs });
    const box = 'vec3 s = texture2D(t, u + px * vec2(-1., -1.)).rgb + texture2D(t, u + px * vec2(1., -1.)).rgb + texture2D(t, u + px * vec2(-1., 1.)).rgb + texture2D(t, u + px * vec2(1., 1.)).rgb;';
    this.pre = mat({ t: { value: null }, px: { value: new THREE.Vector2() } }, `void main() { ${box} s = min(s * .25, vec3(8.)); float l = max(s.r, max(s.g, s.b)); gl_FragColor = vec4(s * smoothstep(.42, 1.3, l), 1.); }`);
    this.dn = mat({ t: { value: null }, px: { value: new THREE.Vector2() } }, `void main() { ${box} gl_FragColor = vec4(s * .125 + texture2D(t, u).rgb * .5, 1.); }`);
    this.up = mat({ t: { value: null }, px: { value: new THREE.Vector2() }, k: { value: 1 } }, `uniform float k; void main() { ${box} gl_FragColor = vec4(s * .25 * k, 1.); }`, true);
    this.fin = mat({ t: { value: null }, px: { value: new THREE.Vector2() }, b: { value: null }, ex: { value: 1 }, tm: { value: 0 }, hot: { value: 0 }, fear: { value: 0 }, wide: { value: 1 } }, `uniform sampler2D b; uniform float ex, tm, hot, fear, wide;
      float h(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      vec3 aces(vec3 c) { c = mat3(.59719, .076, .0284, .35458, .90834, .13383, .04823, .01566, .83777) * c; c = (c * (c + .0245786) - .000090537) / (c * (.983729 * c + .432951) + .238081); return mat3(1.60475, -.10208, -.00327, -.53108, 1.10813, -.07276, -.07367, -.00605, 1.07602) * c; }
      void main() { vec2 q = u - .5; float r2 = dot(q, q); vec2 sp = q * r2 * (.004 + .035 * hot + .006 * fear);
        vec3 c = vec3(texture2D(t, u + sp).r, texture2D(t, u).g, texture2D(t, u - sp).b) + texture2D(b, u).rgb * .55;
        c *= mix(1., smoothstep(.62, .10, r2 * (1. + .5 * fear)), .72); c = mix(c, c * vec3(1.06, .82, .88) + vec3(.05, 0., .012) * smoothstep(.12, .5, r2), hot);
        c = aces(c * ex / .6); float l = dot(c, vec3(.2126, .7152, .0722)); c = mix(vec3(l), c, 1.06); c += vec3(.006, .001, .012) * (1. - smoothstep(0., .25, l));
        c = clamp(c, 0., 1.); c = mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c)); c += (h(u * 713. + fract(tm * 7.13)) - .5) * .042 * (1. - .6 * l); gl_FragColor = vec4(c, 1.); }`);
    this.on = true;
  }
  size(w, h) {
    if (!this.on) return; this.free(); const o = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false }; this.main = new THREE.WebGLRenderTarget(w, h, Object.assign({ samples: this.low ? 2 : 4 }, o)); this.lv = []; for (let i = 0, a = w >> 2, b = h >> 2; i < 5 && a > 6 && b > 6; i++, a >>= 1, b >>= 1) this.lv.push(new THREE.WebGLRenderTarget(a, b, Object.assign({ depthBuffer: false }, o)));
    const gl = this.r.getContext(); this.r.setRenderTarget(this.main); if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) { this.on = false; this.free(); } this.r.setRenderTarget(null);
  }
  free() { if (this.main) { this.main.dispose(); this.lv.forEach(l => l.dispose()); this.main = null; this.lv = []; } }
  pass(m, src, dst, s = 1) { m.uniforms.t.value = src.texture; m.uniforms.px.value.set(s / src.width, s / src.height); this.tri.material = m; this.r.setRenderTarget(dst); this.r.render(this.sc, this.cam); }
  draw(scene, cam, o) {
    const r = this.r, L = this.lv; r.autoClear = true; r.setRenderTarget(this.main); r.render(scene, cam); r.autoClear = false; r.shadowMap.enabled = false;
    this.pass(this.pre, this.main, L[0], 1); for (let i = 1; i < L.length; i++) this.pass(this.dn, L[i - 1], L[i]); for (let i = L.length - 1; i > 0; i--) { this.up.uniforms.k.value = 0.72; this.pass(this.up, L[i], L[i - 1], 1); }
    const f = this.fin.uniforms; f.b.value = L[0].texture; f.ex.value = OPT.bri * 1.3; f.tm.value = o.t % 10; f.hot.value = o.hot; f.fear.value = o.fear; this.pass(this.fin, this.main, null); r.shadowMap.enabled = true; r.autoClear = true;
  }
}

const Main = {
  scale: 1, view: 'hall', hot: 0, time: 0,
  quality() { const q = OPT.qua === 'auto' ? (coarse ? 'low' : 'mid') : OPT.qua; return { low: q === 'low', high: q === 'high' }; },
  init() {
    UI.init(); let r; const q = this.q = this.quality();
    try { r = this.r = new THREE.WebGLRenderer({ canvas: $('c'), antialias: false, powerPreference: 'high-performance' }); } catch (e) { $('loadT').textContent = 'This game needs WebGL, and this browser has it turned off.'; $('loadB').hidden = true; return; }
    if (THREE.ColorManagement) { THREE.ColorManagement.legacyMode = false; THREE.ColorManagement.enabled = true; } r.outputEncoding = THREE.sRGBEncoding; r.shadowMap.enabled = true; r.shadowMap.type = q.low ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
    this.post = new Post(r, q.low); this.tone(); this.bright();
    this.cam = new THREE.PerspectiveCamera(72, 1, 0.05, 60); this.cam.rotation.order = 'YXZ'; this.ecam = new THREE.PerspectiveCamera(38, 1, 0.5, 700); this.maxRatio = Math.min(devicePixelRatio || 1, q.low ? 1.5 : q.high ? 2 : 1.6); addEventListener('resize', () => this.size()); this.size(); Input.init(); this.load();
  },
  /* the tone curve lives in the last pass; without it, in every material */
  tone() { const on = !!this.post.on; this.r.toneMapping = on ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping; $('vig').hidden = on; },
  bright() { if (this.r) this.r.toneMappingExposure = OPT.bri * 1.3; },
  size() { const w = innerWidth, h = innerHeight, a = w / h, was = this.post.on; this.r.setPixelRatio(this.maxRatio * this.scale); this.r.setSize(w, h, false); this.post.size(this.r.domElement.width, this.r.domElement.height); if (was !== this.post.on) this.tone(); this.fov = a > 1 ? 70 : clamp(2 * Math.atan(Math.tan(0.52) / a) * 180 / Math.PI, 70, 92); this.cam.aspect = this.ecam.aspect = a; this.cam.fov = this.fov; this.ecam.fov = a > 1 ? 38 : 44; this.cam.updateProjectionMatrix(); this.ecam.updateProjectionMatrix(); },
  load() {
    const bar = $('loadB').firstElementChild, steps = Object.keys(TEXTURE_RECIPES).length, self = this, low = this.q.low; let n = 0;
    const run = function* () {
      for (const _ of buildTextures(low ? 256 : 512)) yield 0.35 * ++n / steps; makeMaterials(self.r); $('loadT').textContent = 'Sculpting the host'; yield 0.36; VANE.D = sculptVane(low ? 0.0066 : 0.005); yield 0.5; STATUE.D = sculptVane(low ? 0.0132 : 0.0085); $('loadT').textContent = 'Polishing his statues'; yield 0.58;
      const W = G.W = new World(self.q); for (const k of W.build()) yield 0.58 + k * 0.34; W.portraits(self.r); self.ext = new Exterior(); yield 0.96; self.icons(); yield 0.98;
    }();
    const tick = () => { const t = performance.now(); let s; do { s = run.next(); } while (!s.done && performance.now() - t < 24); if (!s.done) { bar.style.width = s.value * 100 + '%'; setTimeout(tick, 0); return; } self.ready(); }; const go = () => setTimeout(tick, 0);
    if (document.fonts && document.fonts.load) Promise.race([Promise.all([document.fonts.load('48px "Limelight"')]), new Promise(r => setTimeout(r, 1500))]).then(go, go); else go();
  },
  ready() { $('loadT').hidden = $('loadB').hidden = true; G.S = null; UI.title(); this.last = performance.now(); requestAnimationFrame(t => this.frame(t)); this.loaded = true; },
  /* what plays behind the title and the last screen: his hall, or the drive if you got away */
  outside(mode) { this.view = mode === 'away' ? 'ext' : 'hall'; G.W.scene.add(G.W.vane.root); if (mode === 'away') this.ext.set(mode); else this.st = { t: 0, n: mode === 'over' ? 2 : 0, over: mode === 'over' }; },
  play(cont) {
    Snd.init(); Snd.setVol(OPT.vol); UI.closeAll(); this.cam.clearViewOffset(); G.W.scene.add(G.W.vane.root); if (!(cont && G.load(store.get('run', null)))) G.start(OPT.diff); UI.show('title', false); UI.show('end', false); UI.show('veil', false); UI.show('hud'); UI.black(0); this.view = 'in'; Input.reset(); UI.halt = false; Input.lock();
  },
  /* He stands in the dark hall. Every time the lights fail he is nearer. */
  hall(dt) {
    const s = this.st, W = G.W, m = W.vane, c = this.cam, w = innerWidth, h = innerHeight, wide = w > h; s.t += dt; const P_ = [[2.9, 'walk'], [2.05, 'reach'], [1.25, 'grab']], len = 7.5; if (!s.over && s.t > len) { s.t = 0; s.n = (s.n + 1) % 3; }
    const [d, pose] = P_[s.n], x = 9.6 * C, z = 9.55 * C, px = x + d + (wide ? 0 : 0.5), near = 1.32; W.stutter = !s.over && (s.t > len - 0.55 || s.t < 0.3) ? 0.2 : 0; const off = W.stutter && !UI.calm ? (s.t > len - 0.25 || s.t < 0.12 ? 0 : 1) : 1;
    c.fov = this.fov * 0.8; c.position.set(x + Math.sin(this.time * 0.21) * 0.06, near + Math.sin(this.time * 0.33) * 0.03, z + Math.cos(this.time * 0.17) * 0.06); c.lookAt(px, near + 0.42 + (3 - d) * 0.08, z); c.setViewOffset(w, h, wide ? -w * 0.17 : 0, wide ? 0 : h * 0.17, w, h);
    m.root.visible = true; m.root.position.set(px, 0, z); m.root.rotation.y = -Math.PI / 2; m.update(dt, 0, { speed: 0, pose, yaw: Math.sin(this.time * 0.4) * 0.05, pitch: 0.1 + (3 - d) * 0.07, still: false, rate: 40, shake: 0 }); if (!this.sm) this.sm = { col: BEAM.white.clone(), amb: new THREE.Color(0.030, 0.022, 0.026) }; m.light(this.sm.col, 0.5 * off, this.sm.amb);
    W.beam.position.set(px - 0.4, 2.42, z); W.beam.target.position.set(px - 4, 0.6, z + 1.4); W.beam.color.copy(this.sm.col); W.beam.intensity = 2.2 * off; W.shaft.visible = false; W.torch.intensity = 0; W.torch.shadow.autoUpdate = false; W.spill.position.set(x + 0.5, 1.0, z - 0.6); W.spill.intensity = 0.75 * off; if (W.torchModel.parent) W.torchModel.visible = false;
    W.update(dt, c.position, null, { x: px, z, dist: 6.5, hidden: false }, null); uHouse.value *= off; W.cull(x, z); if (Snd.ctx) Snd.dread.gain.setTargetAtTime(0.05, Snd.ctx.currentTime, 0.4);
  },
  /* photographs each item once for the inventory */
  icons() {
    const s = new THREE.Scene(), c = new THREE.PerspectiveCamera(30, 1, 0.01, 20), T = new THREE.WebGLRenderTarget(128, 128), px = new Uint8Array(128 * 128 * 4); s.add(new THREE.HemisphereLight(0xffffff, 0x445048, 1.1)); const d = new THREE.DirectionalLight(0xfff0d8, 2.1); d.position.set(1, 2, 1.6); s.add(d); const tm = this.r.toneMapping; this.r.toneMapping = THREE.NoToneMapping; this.r.setClearColor(0, 0);
    for (const k of Object.keys(ITEM_BUILD)) { const g = itemMesh(k); if (['key', 'pry'].includes(k)) g.rotation.set(0.9, 0.4, 0.2); s.add(g); const b = new THREE.Box3().setFromObject(g), m = b.getCenter(new THREE.Vector3()), r = b.getSize(new THREE.Vector3()).length() / 2; c.position.set(m.x + r * 0.9, m.y + r * 1.6, m.z + r * 3.4); c.lookAt(m); this.r.setRenderTarget(T); this.r.clear(); this.r.render(s, c); this.r.readRenderTargetPixels(T, 0, 0, 128, 128, px); s.remove(g); const v = document.createElement('canvas'); v.width = v.height = 128; const x = v.getContext('2d'), im = x.createImageData(128, 128); for (let j = 0; j < 128; j++) for (let i = 0; i < 128; i++) { const a = ((127 - j) * 128 + i) * 4, o = (j * 128 + i) * 4; for (let q = 0; q < 3; q++) im.data[o + q] = Math.pow(px[a + q] / 255, 1 / 2.2) * 255; im.data[o + 3] = px[a + 3]; } x.putImageData(im, 0, 0); UI.icons[k] = v.toDataURL(); }
    this.r.setRenderTarget(null); T.dispose(); this.r.toneMapping = tm; this.r.setClearColor(FOG, 1);
  },
  camera(dt) {
    const p = G.pl, e = G.eye(), c = this.cam, W = G.W; G.shakeV = Math.max(0, G.shakeV - dt * 1.9); const k = G.shakeV * G.shakeV * 0.05, bob = OPT.calm || p.hide ? 0 : clamp(p.speed / 2.3, 0, 1.4) * (p.crouch ? 0.5 : 1), b = p.bob * 4.4;
    /* the view tightens on his face when he has you, and widens when you run */
    const want = this.fov * (G.cut ? (OPT.calm ? 0.85 : 0.62) : G.intro && G.intro.n === 3 ? 0.86 : !OPT.calm && G.H.state === 'chase' && p.running ? 1.08 : 1); c.fov = damp(c.fov, want, G.cut ? 9 : 3, dt); c.updateProjectionMatrix();
    c.position.set(e.x + Math.cos(p.yaw) * Math.sin(b * 0.5) * 0.018 * bob, e.y + Math.abs(Math.sin(b * 0.5)) * 0.032 * bob - 0.012, e.z - Math.sin(p.yaw) * Math.sin(b * 0.5) * 0.018 * bob); c.rotation.set(p.pitch + (Math.random() - 0.5) * k, p.yaw + Math.PI + (Math.random() - 0.5) * k, Math.sin(b * 0.5) * 0.004 * bob + (Math.random() - 0.5) * k); c.updateMatrixWorld(true);
    const fx = Math.sin(p.yaw) * Math.cos(p.pitch), fy = Math.sin(p.pitch), fz = Math.cos(p.yaw) * Math.cos(p.pitch); this.dir = { x: fx, y: fy, z: fz }; this.tk = damp(this.tk || 0, p.torch ? 1 : 0, 16, dt); const rx = -Math.cos(p.yaw), rz = Math.sin(p.yaw);
    W.torch.position.set(e.x + rx * 0.2, e.y - 0.16, e.z + rz * 0.2); W.torch.target.position.set(e.x + fx * 6, e.y + fy * 6, e.z + fz * 6); W.torch.intensity = 1.45 * this.tk; W.torch.shadow.autoUpdate = this.tk > 0.02; W.spill.position.set(e.x, e.y + 0.1, e.z); W.spill.intensity = G.cut ? 0.7 : p.hide ? 0 : 0.15 + 0.1 * this.tk;
    const m = W.torchModel; if (!m.parent) { this.cam.add(m); W.scene.add(this.cam); } m.visible = this.tk > 0.02 && !p.hide; m.position.set(0.2 + Math.sin(b * 0.5) * 0.008 * bob, -0.155 - (1 - this.tk) * 0.3 + Math.abs(Math.cos(b * 0.5)) * 0.008 * bob, -0.42); m.rotation.set(-0.1, -0.12, 0.04);
  },
  draw(scene, cam, dt) {
    const H = G.H, in_ = this.view === 'in', hot = in_ && (H.mood === 'pink') ? 1 : 0; this.hot = damp(this.hot, OPT.calm ? hot * 0.4 : hot, 5, dt); if (this.post.on) this.post.draw(scene, cam, { t: this.time, hot: this.hot, fear: in_ ? clamp(G.fear || 0, 0, 1) : 0 }); else { this.r.setRenderTarget(null); this.r.render(scene, cam); }
  },
  frame(t) {
    requestAnimationFrame(t2 => this.frame(t2)); const raw = (t - this.last) / 1000, dt = clamp(raw, 0.001, 0.05); this.last = t; this.pace(raw); this.tick(dt);
  },
  tick(dt) {
    this.time += dt; if (this.view === 'ext') { this.ext.update(dt, this.ecam, this.ecam.aspect); if (Snd.ctx) Snd.dread.gain.setTargetAtTime(0, Snd.ctx.currentTime, 0.4); this.draw(this.ext.scene, this.ecam, dt); return; } if (this.view === 'hall') { this.hall(dt); this.draw(G.W.scene, this.cam, dt); return; }
    if (!UI.halt) G.step(dt, Input.read()); if (this.view !== 'in') return; this.camera(dt); const p = G.pl, H = G.H; G.W.cull(p.x, p.z); UI.frame(G); Snd.update(this.cam.position, this.dir, H.x, 1.9, H.z, { dread: H.mood === 'pink' ? 1 : (G.fear || 0) * 0.7 + 0.12, shut: !!p.hide }); this.draw(G.W.scene, this.cam, dt);
  },
  /* lowers the resolution if frames run long, then drops the extra passes; raises it again if there is room */
  pace(raw) { if (raw > 0.2) return; this.avg = lerp(this.avg || 0.016, raw, 0.04); this.pn = (this.pn || 0) + 1; if (this.pn < 70) return; const min = this.post.on ? 0.62 : 0.5; if (this.avg > 0.024 && this.scale > min) { this.scale = Math.max(min, this.scale - 0.12); this.size(); this.pn = 0; } else if (this.avg > 0.03 && this.post.on) { this.post.free(); this.post.on = false; this.tone(); this.size(); this.pn = -60; } else if (this.avg < 0.0145 && this.scale < 1) { this.scale = Math.min(1, this.scale + 0.06); this.size(); this.pn = -120; } }
};
{
  const hot = window.claude && window.claude.hot; if (hot && hot.snapshot) hot.snapshot(() => ({ run: G.mode === 'play' && G.S ? G.save() || store.get('run', null) : store.get('run', null) }));
  const boot = d => { if (d && d.run) store.set('run', d.run); Main.init(); }; if (hot && hot.ready) hot.ready(boot); else boot(hot && hot.data);
}
