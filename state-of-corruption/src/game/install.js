// Wires up the game layer: UI, audio, world markers, police, interiors, missions, story, economy and saves.
import { G } from '../g.js';
import { Hud } from '../ui/hud.js';
import { Menus } from '../ui/menus.js';
import { GameAudio } from '../engine/audio.js';
import { Voice } from '../engine/voice.js';
import { RadioShow } from './radio.js';
import { Markers, Pickups } from './markers.js';
import { Police } from '../entities/police.js';
import { Interiors } from './interiors.js';
import { Missions } from './missions.js';
import { Story } from './story.js';
import { Economy } from './economy.js';
import { Activities } from './activities.js';
import { Save } from './save.js';
import { Shops } from './shops.js';
import { Venues } from './venues.js';
import { Buildings } from './buildings.js';
import { ModShops } from './modshop.js';
import { Garages } from './garage.js';
import { Social } from './social.js';
import { Taxi } from './taxi.js';
import { Events } from './events.js'; // random world events + emergency services (events.js)
import { POI } from '../world/map.js';
import { PadNav } from '../ui/padnav.js';
import { InWorld } from '../world/inworld.js';
import { shopProvider } from './inplace.js';
import { bldgProvider } from './inbldg.js';
import { poiProvider, poiEntry, planPoi } from './inpoi.js';

export function installGame() {
  G.hud = new Hud();
  G.menus = new Menus();
  G.audio = new GameAudio();
  G.voice = new Voice();
  G.radioShow = new RadioShow();
  G.markers = new Markers(G.scene);
  G.pickups = new Pickups(G.scene);
  G.police = new Police(G.scene);
  G.missions = new Missions();
  G.economy = new Economy();
  G.interiors = new Interiors(G.scene);
  G.venues = new Venues(); // what happens inside restaurants, gyms, banks, hotels, clubs... (venues.js)
  G.shops = new Shops(G.scene); // every shop: buying, hold-ups, burglary (shops.js)
  G.buildings = new Buildings(); // every other street door: homes, warehouses, the church, the fire station, the garage (buildings.js)
  G.inworld = new InWorld(G.scene); G.inworld.provide(shopProvider); G.inworld.provide(bldgProvider); G.inworld.provide(poiProvider); G.inpoi = { poiProvider, poiEntry, planPoi }; // rooms built inside their buildings as you walk up (world/inworld.js)
  void G.shops.int; // the shop builder, its atlases and pooled props, made while the game loads rather than at the first door
  G.modshops = new ModShops(G.scene); // car customisation (modshop.js)
  G.garage = new Garages(); // personal vehicles and safehouse garages (garage.js)
  G.social = new Social(); // talking to people in the street (social.js)
  G.taxi = new Taxi(); // Valencia Cab Co.: call a cab from the phone, ride in the back (taxi.js)
  G.story = new Story();
  G.activities = new Activities();
  G.save = new Save();
  G.padnav = new PadNav(); // controller focus and navigation for every screen, rumble, handheld resolution (padnav.js)
  G.uiUpdate = (dt) => { G.hud.update(dt); G.menus.update(dt); G.shops.ui.update(dt); G.modshops.ui.update(dt); G.padnav.update(dt); };
  G.onRespawn = (kind) => { G.shops.onRespawn(kind); const ms = G.missions; if (ms.pendingRetry) { const def = ms.pendingRetry; ms.pendingRetry = null; setTimeout(() => G.menus.failed(def.title, ms.failReason || 'You went down.', () => ms._retry(def), () => { if (def.onFail) def.onFail(); }), 1200); } };
  G.onReady = () => {
    G.activities.placeLedgers();
    G.menus.hideLoading();
    const t = typeof window !== 'undefined' ? window.__TEST : null;
    if (t === 'free' || t === true) { G.test.free(); return; }
    G.story.startMenuScene();
  };
  // helpers for automated playtests and curious players (window.__G.test)
  G.test = {
    free(done = ['welcome'], money = 5000) { const S = G.story; S._resetWorld(); G.save.resetState(); for (const d of done) S.done.add(d); G.economy.owned.add('safe1'); G.economy.flags.gunshop = true; G.player.money = money; const p = POI.rosa; G.player.teleport(p.front.x + p.dir.x * 4, p.front.z + p.dir.z * 4, p.faceYaw); G.mode = 'play'; G.hud.setVisible(true); G.hud.fadeNow(0); G.sky.setTime(10); G.sky.setWeather('clear', true); },
    car(type = 'brigand') { const P = G.player; const v = G.vehicles.spawn(type, P.x + Math.sin(P.yaw) * 5, P.z + Math.cos(P.yaw) * 5, P.yaw, { owner: 'player', persist: true }); P.enterVehicle(v, true); return v; },
    tp(id, fwd = 4) { const p = POI[id]; G.player.teleport(p.front.x + p.dir.x * fwd, p.front.z + p.dir.z * fwd, p.faceYaw + Math.PI); },
    arm() { for (const w of ['bat', 'pistol', 'smg', 'shotgun', 'rifle']) G.combat.give(w, 300); G.combat.give('grenade', 8); G.player.armor = 100; },
    shot(x, y, z, tx, ty, tz, hour, weather) { G.cam.setCine({ x, y, z }, { x: tx, y: ty, z: tz }, 55); if (hour != null) G.sky.setTime(hour); if (weather) G.sky.setWeather(weather, true, true); },
    endShot() { G.cam.endCine(); },
    mission(id) { return G.missions.start(id); },
    shop(id, via = 'front') { const e = G.shops.byId.get(id) || G.shops.list.find((s) => s.kind === id); if (e) G.shops.enter(e, via); return e; },
    // stand outside a shop of a kind (or id), facing its door; open = only one that is open now
    bldg(kind, opts = {}) { const B = G.buildings, e = B.byId.get(kind) || B.list.find((b) => b.kind === kind && (opts.big === undefined || !!b.big === opts.big)); if (!e) return null; B.enter(e, opts); return e; },
    door(id, open = true) { const S = G.shops, e = S.byId.get(id) || S.list.find((s) => s.kind === id && (!open || S.isOpen(s))); if (!e) return null; const f = S.front(e); G.player.teleport(f.x, f.z, e.yaw + Math.PI); return e; },
  };
  G.events = new Events(); // random world events (events.js); adds G.test.event(id, opts)
}
