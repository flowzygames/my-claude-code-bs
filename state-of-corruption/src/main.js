// STATE OF CORRUPTION — entry point and main loop
import * as THREE from 'three';
import { G } from './g.js';
import { initRenderer, render, resize, adaptQuality } from './engine/renderer.js';
import { installGfxReset } from './engine/gfxreset.js';
import { Input } from './engine/input.js';
import { initTextures } from './world/textures.js';
import { Collision } from './world/collision.js';
import { Props } from './world/props.js';
import { buildCity, updateCityLighting, world } from './world/city.js';
import { Sky, WorldFx } from './world/sky.js';
import * as M from './world/map.js';
import { CharBatch } from './entities/character.js';
import { Vehicles } from './entities/vehicles.js';
import { Particles } from './entities/particles.js';
import { Skids } from './entities/skids.js';
import { Player } from './entities/player.js';
import { Cam } from './entities/camera.js';
import { Combat } from './entities/combat.js';
import { Peds } from './entities/peds.js';
import { Traffic } from './entities/traffic.js';
import { Heroes } from './entities/hero.js';
import { installGame } from './game/install.js';
import { applyCrowdBudget } from './entities/pedtypes.js';
import { loadSettingsEarly } from './game/save.js';
import './engine/handheld.js'; // the Handheld preset and its picker (graphics on Auto on a Legion Go or Steam Deck)
import './engine/lite.js'; // the Lite preset and its picker (graphics on Auto on a Chromebook or another weak laptop)

let last = 0, fpsAcc = 0, fpsN = 0, simAcc = 0, drawAcc = 0, bootLd = null, bootN = 0;
G.fps = 60;

// The loading screen, shown before anything is built (the one Menus makes arrives too late to be painted), with the stage
// being built and a bar. boot() hands the page back to the browser between stages, so on a slow machine the bar moves and
// the tab stays alive instead of freezing for the whole build.
function bootScreen() {
  let el = null, lab = null, bar = null;
  try {
    el = document.createElement('div'); el.className = 'loading'; el.style.zIndex = '10000';
    el.innerHTML = '<div class="ld1">STATE OF CORRUPTION</div><div class="ld2">Building Port Valencia</div><div style="margin-top:22px;width:min(320px,60vw);height:4px;border-radius:2px;background:rgba(255,255,255,.14);overflow:hidden"><i style="display:block;height:100%;width:2%;background:#ffb03d;transition:width .25s"></i></div><div class="ldst" style="margin-top:10px;font:600 12px system-ui,sans-serif;letter-spacing:.12em;color:#8b93a1;text-transform:uppercase">Starting up</div>';
    (document.getElementById('ui') || document.body).appendChild(el); lab = el.querySelector('.ldst'); bar = el.querySelector('i');
  } catch (e) { el = null; }
  return { set(text, k) { if (!el) return; lab.textContent = text; bar.style.width = Math.round(k * 100) + '%'; }, done() { if (el) el.remove(); } };
}
// resolves after the browser had a chance to paint (straight away in a hidden tab, where frames do not run)
const painted = () => new Promise((res) => {
  let done = false; const go = () => { if (!done) { done = true; res(); } };
  const post = () => { try { const ch = new MessageChannel(); ch.port1.onmessage = go; ch.port2.postMessage(0); } catch (e) { setTimeout(go, 0); } };
  if (typeof document !== 'undefined' && !document.hidden && typeof requestAnimationFrame === 'function') { requestAnimationFrame(post); setTimeout(go, 250); } else post();
});

async function boot() {
  const ld = bootScreen(), T = typeof window !== 'undefined' && window.__TEST, tAll = performance.now();
  const stage = async (text, k, fn) => { ld.set(text, k); await painted(); const t = performance.now(); await fn(); if (T) console.log('[t] boot: ' + text + ' ' + (performance.now() - t).toFixed(0) + ' ms' + (performance.memory ? ', heap ' + (performance.memory.usedJSHeapSize / 1048576).toFixed(0) + ' MB' : '')); };
  loadSettingsEarly();
  if (G.liteMigrate) G.liteMigrate(); // a Chromebook left on Low / Medium / High by hand meets Lite once (lite.js)
  try { const q = window.__QUALITY || new URLSearchParams(location.search).get('q'); if (q) G.settings.quality = q; } catch (e) { /* ignore */ }
  let t0 = 0;
  await stage('Starting the engine', 0.03, () => {
    initRenderer();
    installGfxReset(); // a lost graphics context pauses the game and is rebuilt when it comes back (gfxreset.js)
    applyCrowdBudget(G.quality); // how many people and animals this preset can afford (pedtypes.js)
    G.input = new Input(G.renderer.domElement);
  });
  await stage('Painting textures', 0.08, () => { initTextures(G.renderer, G.quality); });
  await stage('Laying out the streets', 0.2, () => {
    G.col = new Collision();
    G.props = new Props();
    G.map = M;
    t0 = performance.now();
    G.world = buildCity(G.scene);
  });
  await stage('Casting the people', 0.42, () => {
    G.chars = new CharBatch(G.scene);
    G.heroes = new Heroes(G.scene); // close-up heads for the named cast (hero.js)
  });
  await stage('Tuning the cars', 0.5, () => {
    G.vehicles = new Vehicles(G.scene);
    G.particles = new Particles(G.scene, world);
    G.skids = new Skids(G.scene);
    G.sky = new Sky(G.scene, G.renderer);
  });
  await stage('Opening the shops', 0.6, () => {
    installGame(); // interiors, pickups, police, hud, audio, missions, economy, menus ... (adds props/colliders before props.build)
  });
  await stage('Placing street furniture', 0.86, () => {
    G.props.build(G.scene);
    G.fx = new WorldFx(G.scene, world);
  });
  await stage('Waking the city', 0.95, () => {
    G.player = new Player();
    G.cam = new Cam(G.camera);
    G.combat = new Combat(G.scene);
    G.peds = new Peds();
    G.traffic = new Traffic();
    // headlights for the player's ride
    G.headlight = new THREE.SpotLight(0xfff0d8, 0, 60, 0.6, 0.55, 1.4); G.scene.add(G.headlight); G.scene.add(G.headlight.target);
  });
  console.log('world ready in', (performance.now() - t0).toFixed(0), 'ms');
  // Lite and Low: the city's level-of-detail meshes are cut here, behind the bar. Cut over the first minutes of play
  // instead (as the faster presets do, where it takes seconds), a machine slowed four times drew 2.5 times the triangles
  // and twice the draw calls for nearly two minutes after the loading screen.
  if (G.quality.level === 0 && G.gfx && G.gfx.buildLod) await stage('Drawing the skyline', 0.955, () => G.gfx.buildLod(painted, (k) => ld.set('Drawing the skyline', 0.955 + k * 0.015)));
  // Presets that draw straight to the screen (Lite, Low): the shaders of everything shown at the start are compiled here,
  // in the background where the browser can (KHR_parallel_shader_compile), so the bar keeps moving. Otherwise the first
  // frame compiles them all in one go: the longest freeze of the whole start on a slow machine.
  if (!G.quality.post && G.renderer.compileAsync) await stage('Warming up the graphics', 0.97, async () => {
    try {
      if (G.litePre) G.litePre(G.camera, 0); // (Lite's stand-in lights are in place before the shaders are generated for them)
      const seen = new Set(), shown = (o) => { for (let q = o; q; q = q.parent) if (!q.visible) return false; return true; };
      const some = { traverseVisible() {}, traverse(fn) { G.scene.traverse((o) => { const m = o.material; if (!m || Array.isArray(m) || seen.has(m) || !(o.isMesh || o.isPoints || o.isLine || o.isSprite)) return; if (!(o.isInstancedMesh || (o.geometry && o.geometry.isInstancedBufferGeometry) || shown(o))) return; seen.add(m); fn(o); }); } };
      await Promise.race([G.renderer.compileAsync(some, G.camera, G.scene), new Promise((res) => setTimeout(res, 30000))]);
    } catch (e) { console.warn('shader warm-up skipped', e); }
  });
  if (T) console.log('[t] boot: total ' + (performance.now() - tAll).toFixed(0) + ' ms');
  bootLd = ld; // (taken down by frame() once the first frames are on screen)
  if (G.onReady) G.onReady();
  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', () => { if (document.hidden && G.mode === 'play' && G.menus) G.menus.pause(); });
  last = performance.now();
  requestAnimationFrame(frame);
}

function frame(now) {
  requestAnimationFrame(frame);
  if (G.frameGate && G.frameGate(now)) return; // frame cap with even pacing (handheld.js)
  let dt = (now - last) / 1000; last = now;
  if (dt > 0.1) dt = 0.1; if (dt <= 0) dt = 0.001;
  fpsAcc += dt; fpsN++; if (fpsAcc > 0.5) { G.fps = fpsN / fpsAcc; G.simMs = simAcc / fpsN; G.drawMs = drawAcc / fpsN; simAcc = drawAcc = 0; fpsAcc = 0; fpsN = 0; adaptQuality(0.5, G.fps); } // (simMs / drawMs: this half second's average per frame, for the on-screen readout)
  G.dt = dt; G.frame++;
  const inp = G.input; inp.beginFrame(dt);
  if (G.preUpdate) G.preUpdate(dt);
  const sim = G.mode === 'play' || G.mode === 'cutscene' || G.mode === 'intro' || G.mode === 'menu';
  if (sim && !G.paused && !G.gfxLost) { // (nothing moves while the browser has taken the graphics away: gfxreset.js)
    const sdt = dt * (G.timeScale ?? 1);
    G.time += sdt;
    const t0 = performance.now();
    try { step(sdt); } catch (e) { if ((G.errCount = (G.errCount || 0) + 1) < 20) console.error(e); }
    { const ms = performance.now() - t0; simAcc += ms; G.perfStep = (G.perfStep || 0) * 0.95 + ms * 0.05; }
  } else if (G.sky) { /* frozen world: keep rendering */ }
  if (G.voice) G.voice.update(dt);
  try { if (G.uiUpdate) G.uiUpdate(dt); } catch (e) { if ((G.errCount = (G.errCount || 0) + 1) < 20) console.error(e); }
  // while the pause map is open it draws instead of the paused world (worldmap.js)
  const t1 = performance.now(); if (!G.noRender) { if (G.worldmap && G.worldmap.active) G.worldmap.render(dt); else render(dt); } { const ms = performance.now() - t1; drawAcc += ms; G.perfDraw = (G.perfDraw || 0) * 0.95 + ms * 0.05; } // G.noRender: headless behaviour tests skip drawing
  inp.endFrame();
  if (bootLd && ++bootN >= 2) { bootLd.done(); bootLd = null; }
}

function step(dt) {
  const P = G.player, cam = G.camera;
  if (G.missions) G.missions.update(dt);
  if (G.cutscene) G.cutscene.update(dt);
  P.update(dt);
  // the player at a non-finite position takes the camera with it (an empty screen): back to the last good spot
  if (Number.isFinite(P.x + P.y + P.z)) { const o = G._pOk || (G._pOk = {}); o.x = P.x; o.y = P.y; o.z = P.z; }
  else if (G._pOk && !P.inVehicle) { P.teleport(G._pOk.x, G._pOk.z, Number.isFinite(P.yaw) ? P.yaw : 0, G._pOk.y); G.physHeals = (G.physHeals || 0) + 1; if (G.physHeals < 4) console.warn('player position was non-finite: put back'); }
  G.combat.update(dt);
  G.peds.update(dt);
  G.traffic.update(dt);
  if (G.police) G.police.update(dt);
  G.vehicles.update(dt);
  if (G.destruction) G.destruction.update(dt); // tyres, fuel and fire, wreck state (destruction.js)
  if (G.activities) G.activities.update(dt);
  if (G.events) G.events.update(dt); // random world events and emergency services (game/events.js)
  if (G.economy) G.economy.update(dt);
  if (G.interiors) G.interiors.update(dt);
  if (G.inworld) G.inworld.update(dt); // interiors in place: streaming, doors, the threshold (world/inworld.js)
  if (G.shops) G.shops.update(dt);
  if (G.modshops) G.modshops.update(dt); // mod shops (game/modshop.js)
  if (G.garage) G.garage.update(dt); // personal vehicles and safehouse garages (game/garage.js)
  if (G.social) G.social.update(dt); // a word with whoever he is standing in front of (game/social.js)
  if (G.taxi) G.taxi.update(dt); // riding in a cab: places the player and the passenger camera (game/taxi.js)
  if (G.pickups) G.pickups.update(dt);
  if (G.markers) G.markers.update(dt);
  G.cam.update(dt);
  const focus = P;
  G.sky.update(dt, cam, focus);
  updateCityLighting(G.sky.remoteInterior ? 0.9 : G.sky.lampsOn, G.sky.wetness);
  G.props.update(dt, G.sky.lampsOn, G.traffic.t);
  G.fx.update(dt, G.time, G.sky);
  G.particles.update(dt, cam);
  G.skids.update(dt);
  G.chars.update(dt, cam);
  G.combat.lateUpdate(dt); // guns into hands at the rig's sockets, decals, scope view
  G.heroes.update(dt, cam); // after the characters have placed their heads
  if (G.pedProps) G.pedProps.update(dt, cam); // held props and printed logos follow the hands posed just above
  if (G.animals) G.animals.update(dt, cam);
  G.vehicles.render(dt, cam);
  // player headlights
  const v = P.vehicle;
  if (v && v.lights && !G.sky.interior) { const hl = G.headlight; hl.intensity = 110 * G.sky.lampsOn; /* enough to light the road without bleaching a shop front */ hl.position.set(v.x + Math.sin(v.yaw) * v.hl * 0.8, v.y + 0.9, v.z + Math.cos(v.yaw) * v.hl * 0.8); hl.target.position.set(v.x + Math.sin(v.yaw) * 30, v.y - 1.5, v.z + Math.cos(v.yaw) * 30); hl.target.updateMatrixWorld(); }
  else G.headlight.intensity = 0;
  if (G.audio) G.audio.update(dt);
}

boot().catch((e) => { console.error(e); try { const l = document.querySelector('.loading .ldst'); if (l) { l.textContent = 'Could not start: ' + (e && e.message ? e.message : e); l.style.color = '#ff6a5a'; } } catch (x) { /* ignore */ } });
