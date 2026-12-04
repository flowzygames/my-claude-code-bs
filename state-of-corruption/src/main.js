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

let last = 0, fpsAcc = 0, fpsN = 0;
G.fps = 60;

function boot() {
  loadSettingsEarly();
  try { const q = window.__QUALITY || new URLSearchParams(location.search).get('q'); if (q) G.settings.quality = q; } catch (e) { /* ignore */ }
  initRenderer();
  installGfxReset(); // a lost graphics context pauses the game and is rebuilt when it comes back (gfxreset.js)
  applyCrowdBudget(G.quality); // how many people and animals this preset can afford (pedtypes.js)
  G.input = new Input(G.renderer.domElement);
  initTextures(G.renderer, G.quality);
  G.col = new Collision();
  G.props = new Props();
  G.map = M;
  const t0 = performance.now();
  G.world = buildCity(G.scene);
  G.chars = new CharBatch(G.scene);
  G.heroes = new Heroes(G.scene); // close-up heads for the named cast (hero.js)
  G.vehicles = new Vehicles(G.scene);
  G.particles = new Particles(G.scene, world);
  G.sky = new Sky(G.scene, G.renderer);
  installGame(); // interiors, pickups, police, hud, audio, missions, economy, menus ... (adds props/colliders before props.build)
  G.props.build(G.scene);
  G.fx = new WorldFx(G.scene, world);
  G.player = new Player();
  G.cam = new Cam(G.camera);
  G.combat = new Combat(G.scene);
  G.peds = new Peds();
  G.traffic = new Traffic();
  // headlights for the player's ride
  G.headlight = new THREE.SpotLight(0xfff0d8, 0, 60, 0.6, 0.55, 1.4); G.scene.add(G.headlight); G.scene.add(G.headlight.target);
  console.log('world ready in', (performance.now() - t0).toFixed(0), 'ms');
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
  fpsAcc += dt; fpsN++; if (fpsAcc > 0.5) { G.fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0; adaptQuality(0.5, G.fps); }
  G.dt = dt; G.frame++;
  const inp = G.input; inp.beginFrame(dt);
  if (G.preUpdate) G.preUpdate(dt);
  const sim = G.mode === 'play' || G.mode === 'cutscene' || G.mode === 'intro' || G.mode === 'menu';
  if (sim && !G.paused && !G.gfxLost) { // (nothing moves while the browser has taken the graphics away: gfxreset.js)
    const sdt = dt * (G.timeScale ?? 1);
    G.time += sdt;
    const t0 = performance.now();
    try { step(sdt); } catch (e) { if ((G.errCount = (G.errCount || 0) + 1) < 20) console.error(e); }
    G.perfStep = (G.perfStep || 0) * 0.95 + (performance.now() - t0) * 0.05;
  } else if (G.sky) { /* frozen world: keep rendering */ }
  if (G.voice) G.voice.update(dt);
  try { if (G.uiUpdate) G.uiUpdate(dt); } catch (e) { if ((G.errCount = (G.errCount || 0) + 1) < 20) console.error(e); }
  // while the pause map is open it draws instead of the paused world (worldmap.js)
  const t1 = performance.now(); if (!G.noRender) { if (G.worldmap && G.worldmap.active) G.worldmap.render(dt); else render(dt); } G.perfDraw = (G.perfDraw || 0) * 0.95 + (performance.now() - t1) * 0.05; // G.noRender: headless behaviour tests skip drawing
  inp.endFrame();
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

boot();
