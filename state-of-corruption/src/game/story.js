// The story of STATE OF CORRUPTION: opening cinematic, nine story missions, branching trust and three endings.
import { G } from '../g.js';
import { POI } from '../world/map.js';
import * as M from '../world/map.js';
import { dist2, rand, chance, clamp, pick, TAU } from '../util.js';
import { Driver } from '../entities/traffic.js';

const LOOK = {
  rosa: { skin: 0xc68a5c, hair: 0x9a9a98, shirt: 0xf0e8d8, jacket: 0xc8463c, pants: 0x4a2a2a, shoes: 0x2a1c14, sleeves: true, female: true, longHair: false, height: 0.94, bulk: 1.05, hat: 0 },
  jax: { skin: 0x7a4a2c, hair: 0x101010, shirt: 0xd8d0c0, jacket: 0x3a5a78, pants: 0x2a3a5a, shoes: 0x3a2a1a, sleeves: true, female: false, height: 0.98, bulk: 0.95, hat: 0xff8a3d },
  saint: { skin: 0xe0ac80, hair: 0x1a1410, shirt: 0x101014, jacket: 0xf0ece4, pants: 0xf0ece4, shoes: 0xe8e8e8, sleeves: true, female: false, height: 1.05, bulk: 1.14, hat: 0, tie: false },
  deke: { skin: 0xf0c8a0, hair: 0, bald: true, shirt: 0x2a0a0a, jacket: 0x16161a, pants: 0x101014, shoes: 0x101010, sleeves: true, female: false, height: 1.07, bulk: 1.22, hat: 0 },
  elena: { skin: 0xd09a6c, hair: 0x2c1e14, shirt: 0xf0f0f0, jacket: 0x2a6a7a, pants: 0x1c2230, shoes: 0x18181a, sleeves: true, female: true, longHair: true, height: 0.97, bulk: 0.95, hat: 0 },
  okafor: { skin: 0x5a3620, hair: 0x101010, shirt: 0x1c2a4a, jacket: 0xb89a6a, pants: 0x2a2a2e, shoes: 0x18181a, sleeves: true, female: true, longHair: false, height: 1.0, bulk: 1.0, hat: 0 },
  petrov: { skin: 0xf4d4b8, hair: 0xb8b8b8, shirt: 0x4a4030, jacket: 0x2a3a2a, pants: 0x2a2a2e, shoes: 0x2a1c14, sleeves: true, female: false, height: 1.04, bulk: 1.3, hat: 0x3a3a3a },
  danny: { skin: 0xd9a57a, hair: 0x2c1e14, shirt: 0x3a6a4a, jacket: 0, pants: 0x2a3a5a, shoes: 0xe8e8e8, sleeves: true, female: false, height: 0.99, bulk: 0.95, hat: 0 },
  lang: { skin: 0xf4d4b8, hair: 0xd0b070, shirt: 0x101014, jacket: 0xd8c8a0, pants: 0x101014, shoes: 0x101010, sleeves: true, female: true, longHair: true, height: 1.02, bulk: 0.95, hat: 0 },
  pruitt: { skin: 0xf0c8a0, hair: 0x6a4a2a, shirt: 0x1c2a4a, jacket: 0, pants: 0x141c2e, shoes: 0x101010, sleeves: true, female: false, height: 1.02, bulk: 1.25, hat: 0x141c2e },
};
const kb = () => G.input.lastDevice !== 'touch';
const at = (p, fwd = 0, side = 0) => ({ x: p.front.x + p.dir.x * fwd + p.dir.z * side, z: p.front.z + p.dir.z * fwd - p.dir.x * side });
const yawTo = (a, b) => Math.atan2(b.x - a.x, b.z - a.z);
// a spot in the traffic lane nearest a building's entrance (clear of parked cars)
const lane = (p, along = 0) => ({ x: p.street.x - p.dir.x * 1.75 + p.dir.z * along, z: p.street.z - p.dir.z * 1.75 - p.dir.x * along });
const face = (a, b) => { a.yaw = yawTo(a, b); if (a.ch) a.ch.yaw = a.yaw; };

// ---- shared enemy vehicle crews
function gangCar(m, type, x, z, yaw, faction, weapons, color = 0x101014) {
  const r = m.driven(type, x, z, yaw, { kind: faction, role: 'gang', faction, weapon: weapons[0], hostile: true, noFlee: true, aggression: 1, courage: 1, accuracy: 0.4, health: 100, guard: false }, { color });
  const crew = [r.ped];
  for (let i = 1; i < weapons.length; i++) { const p = m.enemy(x, z, faction, weapons[i], { guard: false }); p.enterVehicle(r.v, i); crew.push(p); }
  const u = { v: r.v, drv: r.drv, crew, deployed: false, fireT: 1 };
  r.v.siren = false; return u;
}
function deploy(u, target = G.player) { if (u.deployed) return; u.deployed = true; u.drv.halt(99999); for (const c of u.crew) { if (c.dead || c.removed) continue; if (c.vehicle) c.leaveVehicle(c.seat % 2 === 0 ? 1 : -1); c.attack(target); } }
function chase(m, u) {
  u.drv.pursue(G.player);
  m.failIf(() => {
    if (u.deployed || u.v.removed) return false; const P = G.player, v = u.v;
    if (v.dead || v.inWater || u.crew.every((c) => c.dead)) { deploy(u); return false; }
    const d = dist2(v.x, v.z, P.x, P.z);
    if (d < 15 && P.speed < 4 && v.speed < 7) { deploy(u); return false; }
    if (d < 48) { u.fireT -= G.dt; if (u.fireT <= 0) { u.fireT = rand(0.5, 1.3); const c = u.crew.find((q, i) => i > 0 && !q.dead) || u.crew[0]; if (c && !c.dead && G.col.lineOfSight(v.x, v.y + 1.3, v.z, P.x, P.y + 1.2, P.z)) { c.x = v.x; c.y = v.y; c.z = v.z; c.ch.x = v.x; c.ch.y = v.y; c.ch.z = v.z; G.combat.npcShoot(c, P, c.weapon === 'fists' ? 'pistol' : c.weapon, 0.22); } } }
    return false;
  }, '');
}
function arriveAndDeploy(u, x, z, speed = 22) { u.drv.ignoreTraffic = true; if (!u.drv.driveTo(x, z, speed, () => deploy(u))) deploy(u); }

export class Story {
  constructor() {
    this.done = new Set(); this.flags = {}; this.trust = { saint: 0, okafor: 0, petrov: 0, rosa: 10 }; this.givers = [];
    this._define(); this._givers();
  }
  has(id) { return this.done.has(id); }
  addTrust(who, n) { this.trust[who] = clamp((this.trust[who] || 0) + n, -100, 100); const names = { saint: 'Saint Hale', okafor: 'Det. Okafor', petrov: 'Petrov', rosa: 'Rosa' }; G.hud.notify('TRUST', `${names[who]} ${n > 0 ? 'trusts you more' : 'trusts you less'} (${n > 0 ? '+' : ''}${n}).`, 'rep', 5); }
  progressPct() { const all = ['welcome', 'threads', 'oldfriends', 'papertrail', 'bluewall', 'dockside', 'glasstower', 'keeper', 'finale']; let n = 0; for (const id of all) if (this.done.has(id)) n++; return Math.round(n / all.length * 100); }
  available(id) {
    const d = this.done, h = (x) => d.has(x); if (h(id)) return false;
    switch (id) {
      case 'threads': return h('welcome'); case 'oldfriends': return h('threads'); case 'papertrail': return h('oldfriends');
      case 'bluewall': return h('papertrail'); case 'dockside': return h('papertrail'); case 'glasstower': return h('bluewall') && h('dockside');
      case 'keeper': return h('glasstower'); case 'reckoning': return h('keeper') && this.flags.ending === 'revenge' && !h('finale'); case 'crown': return h('keeper') && this.flags.ending === 'power' && !h('finale'); case 'daylight': return h('keeper') && this.flags.ending === 'redemption' && !h('finale');
      default: return false;
    }
  }
  recap() {
    const r = [], h = (x) => this.done.has(x), f = this.flags;
    if (!h('welcome')) return ['Five years after the Meridian job went wrong, Vincent Cross steps off a bus in the Narrows with nothing but a duffel bag.'];
    r.push('Vincent is home. His brother Danny has been missing for three weeks, and Cross Auto — the family garage — now belongs to Saint Hale\'s people. Rosa gave him a room above the diner.');
    if (h('threads')) r.push('Danny left a laptop and a name in a storage unit: Elena Reyes of the Valencia Ledger. Hale\'s men were waiting for whoever came looking.');
    if (h('oldfriends')) r.push(`Saint Hale — the partner who let Vincent take the fall — runs the city now. Vincent drove one job for him${f.skimmed ? ' and helped himself to a little extra' : f.pressed ? ' and asked questions Saint did not like' : ''}.`);
    if (h('papertrail')) r.push('Elena says Danny was her source inside the Harbor Renewal Project: Meridian money, washed through City Hall. She is hiding at Rosa\'s.');
    if (h('bluewall')) r.push(`Vincent photographed Chief Brandt's bagman taking Hale's money${f.photos === 'okafor' ? ' and handed the proof to Detective Okafor' : f.photos === 'saint' ? ' — then sold the proof back to Saint' : ' and kept the proof for himself'}.`);
    if (h('dockside')) r.push(`He hit Hale's shipment at the container terminal with Petrov's dock crew${f.truck === 'petrov' ? ' and delivered the truck to Petrov' : f.truck === 'okafor' ? ' and turned the truck over as evidence' : ' and kept the truck for himself'}.`);
    if (h('glasstower')) r.push('Inside Meridian Tower, Victoria Lang admitted it: Danny is alive, held as leverage — and Saint is the one who handed him over.');
    if (h('keeper')) r.push('Danny is free. He hid forty million dollars of Meridian\'s dirty money where only he can reach it. Now Vincent has to decide what kind of man came home.');
    if (h('finale')) r.push({ revenge: 'Saint Hale is finished. The Cross brothers drove out of Port Valencia at dawn. The city did not notice.', power: 'Vincent Cross sits where Saint sat. Port Valencia has a new king, and Danny has stopped answering his calls.', redemption: 'The Ledger published everything. Lang, Aldane and Brandt are in custody, and the sign over Cross Auto is lit again.' }[f.ending] || '');
    return r;
  }
  nextLead() {
    const a = (id) => this.available(id);
    if (!this.done.has('welcome')) return 'Find Rosa.';
    if (a('threads')) return 'Jax at Wrench Works (Ironside) was Danny\'s friend. Start there. <b>[J]</b>';
    if (a('oldfriends')) return 'Saint Hale wants to see you at Club Elysium on Ocean Drive. <b>[S]</b>';
    if (a('papertrail')) return 'Elena Reyes at the Valencia Ledger in Midtown knew Danny. <b>[E]</b>';
    if (a('bluewall') && a('dockside')) return 'Two doors: Detective Okafor at Dot\'s Coffee <b>[O]</b>, and Viktor Petrov at the Rusty Anchor by the docks <b>[P]</b>.';
    if (a('bluewall')) return 'Detective Okafor is waiting at Dot\'s Coffee in Midtown. <b>[O]</b>';
    if (a('dockside')) return 'Viktor Petrov drinks at the Rusty Anchor, across from the container terminal. <b>[P]</b>';
    if (a('glasstower')) return 'Elena has a way into Meridian Tower. Talk to her at Rosa\'s. <b>[E]</b>';
    if (a('keeper')) return 'Everyone is gathering at Rosa\'s. It is time to get Danny. <b>[R]</b>';
    if (a('reckoning')) return 'Saint is at his estate in Vista Heights. End it. <b>[!]</b>';
    if (a('crown')) return 'Petrov\'s men are waiting outside Club Elysium. Take the throne. <b>[!]</b>';
    if (a('daylight')) return 'Meet Okafor at the Valencia Ledger before sunrise. <b>[!]</b>';
    return 'The city is yours to roam. Buy property, run jobs, find the last ledger pages.';
  }
  _givers() {
    const add = (id, poi, glyph, color, who) => { const p = at(poi, 2.4); G.markers.add({ x: p.x, z: p.z, r: 1.9, color, style: 'pillar', when: () => this.available(id) && !G.missions.busy && G.mode === 'play', prompt: () => `Talk to ${who} — start “${G.missions.defs.get(id).title}”`, onUse: () => { G.missions.start(id); }, blip: { type: 'mission', glyph, color: '#' + color.toString(16).padStart(6, '0'), far: true }, name: who }); };
    add('threads', POI.jax, 'J', 0xff9a3d, 'Jax'); add('oldfriends', POI.elysium, 'S', 0xff5a8a, 'Saint'); add('papertrail', POI.ledger, 'E', 0x7ad0ff, 'Elena');
    add('bluewall', POI.cafe, 'O', 0x5a9bff, 'Okafor'); add('dockside', POI.anchor, 'P', 0xb8e06a, 'Petrov'); add('glasstower', POI.rosa, 'E', 0x7ad0ff, 'Elena'); add('keeper', POI.rosa, 'R', 0xffd9a0, 'Rosa');
    const fin = (id, pos, glyph) => G.markers.add({ x: pos.x, z: pos.z, r: 3.2, color: 0xff4a3a, style: 'pillar', inVehicle: true, when: () => this.available(id) && !G.missions.busy && G.mode === 'play', prompt: () => `Begin the finale — “${G.missions.defs.get(id).title}”`, onUse: () => G.missions.start(id), blip: { type: 'mission', glyph, color: '#ff4a3a', far: true } });
    fin('reckoning', { x: POI.estate.gate.x, z: POI.estate.gate.z + 16 }, '!'); fin('crown', at(POI.elysium, 14), '!'); fin('daylight', at(POI.ledger, 8), '!');
  }

  // ---------------------------------------------------------------- game flow
  startMenuScene() {
    const P = G.player; G.mode = 'menu'; G.hud.setVisible(false); G.hud.setCinema(false);
    P.teleport(905, 1010, 0); P.ch.visible = false; P.controlLocked = true; P.godMode = true; G.police.disabled = true;
    G.sky.setTime(20.6); G.sky.setWeather('clear', true, true); G.sky.timeScale = 0;
    let a = rand(0, TAU);
    G.preUpdate = (dt) => { if (G.mode !== 'menu') return; a += dt * 0.022; const r = 560; G.cam.setCine({ x: 880 + Math.cos(a) * r, y: 150 + Math.sin(a * 2.3) * 30, z: 880 + Math.sin(a) * r }, { x: 870, y: 95, z: 860 }, 46); };
    G.menus.showMain();
  }
  _resetWorld() {
    G.preUpdate = null; G.sky.timeScale = 1 / 60; G.sky.locked = false; G.police.disabled = false; G.police.clear();
    const P = G.player; P.controlLocked = false; P.godMode = false; P.ch.visible = true; G.cam.endCine(); G.hud.setCinema(false);
    for (const v of G.vehicles.list.slice()) { if (!v.garage) G.vehicles.removeVehicle(v); } G.peds.clearAmbient(); G.traffic.parked.clear();
  }
  async newGame() {
    this.done.clear(); this.flags = {}; this.trust = { saint: 0, okafor: 0, petrov: 0, rosa: 10 };
    G.save.resetState();
    this._resetWorld(); G.hud.fadeNow(1); G.mode = 'play';
    if (G.audio) G.audio.setMusic('off');
    await G.missions.start('intro', { quiet: true });
    G.hud.setVisible(true);
    G.missions.start('welcome');
  }
  continueGame() {
    this._resetWorld(); G.hud.fadeNow(1); G.mode = 'play';
    if (G.audio) G.audio.setMusic('off');
    G.save.load(); G.hud.setVisible(true);
    setTimeout(() => G.hud.fade(0, 1.2), 300);
    G.hud.toast('PORT VALENCIA', G.economy.title() + ' · ' + this.progressPct() + '% complete', '#ffd23d', 4);
    if (!this.done.has('welcome')) G.missions.start('welcome');
  }
  quitToMenu() { G.missions.abort(); if (G.interiors) G.interiors.leave(true); setTimeout(() => { for (const v of G.vehicles.list.slice()) G.vehicles.removeVehicle(v); G.peds.clearAmbient(); this.startMenuScene(); G.hud.fadeNow(0); }, 50); }

  // ---------------------------------------------------------------- missions
  _define() {
    const S = this, def = (d) => G.missions.define(d);
    const passed = (id) => () => { S.done.add(id); };

    // ====== OPENING CINEMATIC
    def({ id: 'intro', kind: 'side', title: '', async run(m) {
      const P = m.P; m.quietPass = true;
      m.cine(true); G.hud.setVisible(true); G.hud.root.classList.add('cinema');
      G.sky.setTime(23.4); G.sky.setWeather('storm', true, true); G.sky.timeScale = 0;
      P.teleport(905, 760, 0); P.ch.visible = false;
      G.menus.titleCard('PORT VALENCIA', 'Five years ago');
      await m.wait(2.6); if (G.audio) G.audio.setMusic('menu');
      // the getaway: a muscle car hammering down Valencia Blvd with the PVPD behind it
      const car = m.driven('brigand', 905, 500, 0, {}, { color: 0x1a1a1e, lights: true });
      car.drv.setRoute([{ x: 905, z: 700 }, { x: 905, z: 1050 }, { x: 905, z: 1190 }, { x: 760, z: 1196 }, { x: 420, z: 1196 }], 31); car.drv.ignoreTraffic = true; car.v.vz = 20;
      const cops = [];
      for (let i = 0; i < 2; i++) { const c = m.driven('cruiser', 903 + i * 4, 455 - i * 22, 0, { kind: 'cop', role: 'cop', faction: 'police' }, { siren: true, lights: true, owner: 'police' }); c.drv.setRoute([{ x: 903, z: 700 }, { x: 905, z: 1050 }, { x: 905, z: 1190 }, { x: 760, z: 1196 }, { x: 420, z: 1196 }], 31); c.drv.ignoreTraffic = true; c.v.vz = 20; cops.push(c); }
      await m.fade(0, 1.2);
      m.shot({ x: 913, y: 1.1, z: 640 }, { x: 905, y: 1.2, z: 560 }, { fov: 38, toLook: { x: 906, y: 1.0, z: 700 }, dur: 4.2 });
      await m.line('VINCENT', 'Five years ago I was the best wheelman in Port Valencia.', { dur: 3.8 });
      m.shot({ x: 894, y: 14, z: 880 }, { x: 905, y: 1, z: 800 }, { fov: 44, toLook: { x: 905, y: 1, z: 960 }, to: { x: 892, y: 9, z: 900 }, dur: 5 });
      await m.line('VINCENT', 'One vault. Four minutes. And a partner I\'d have taken a bullet for.', { dur: 4.4 });
      m.shot({ x: 930, y: 2.2, z: 1150 }, { x: 905, y: 1.2, z: 1100 }, { fov: 40, toLook: { x: 860, y: 1.0, z: 1196 }, dur: 4.5 });
      await m.line('SAINT', '"Somebody has to take the fall, Vin. Nothing personal."', { dur: 4.2 });
      await m.fade(1, 0.8);
      for (const c of cops) c.v.siren = false;
      G.menus.titleCard('FIVE YEARS LATER', 'Port Valencia · 2026');
      for (const v of [car, ...cops]) { G.vehicles.removeVehicle(v.v); G.peds.remove(v.ped); }
      G.sky.setTime(6.35); G.sky.setWeather('cloudy', true, true); G.sky.timeScale = 1 / 200;
      P.teleport(1300, 1880, 0); P.ch.visible = false;
      await m.wait(3.0);
      await m.fade(0, 1.6);
      // sunrise over the bay and the Halloran Bridge
      m.shot({ x: 1560, y: 30, z: 2330 }, { x: 1300, y: 34, z: 2050 }, { fov: 46, to: { x: 1470, y: 46, z: 2240 }, toLook: { x: 1100, y: 60, z: 1200 }, dur: 9, ease: false });
      G.menus.credit('Port Valencia', 'A city built on water, money and silence');
      await m.line('VINCENT', 'Five years. I told myself I was coming back to bury it.', { dur: 4.4 });
      G.menus.credit('', '');
      P.teleport(520, 900, 0); P.ch.visible = false;
      m.shot({ x: -150, y: 26, z: 1120 }, { x: 300, y: 30, z: 900 }, { fov: 48, to: { x: -60, y: 34, z: 1040 }, toLook: { x: 860, y: 110, z: 860 }, dur: 9, ease: false });
      G.menus.credit('Starring', 'VINCENT CROSS');
      await m.line('VINCENT', 'Instead I find my brother gone. My father\'s garage sold.', { dur: 4.2 });
      G.menus.credit('', '');
      m.shot({ x: 700, y: 150, z: 1250 }, { x: 860, y: 150, z: 850 }, { fov: 42, to: { x: 760, y: 190, z: 1120 }, toLook: { x: 860, y: 220, z: 850 }, dur: 8, ease: false });
      G.menus.titleCard('STATE OF CORRUPTION', 'Port Valencia · 2026', true);
      await m.line('VINCENT', 'And the man who sold me out is wearing the city like a ring.', { dur: 4.6 });
      await m.wait(0.6);
      await m.fade(1, 0.9);
      G.menus.credit('', ''); G.menus.card.className = 'title-card';
      G.hud.root.classList.remove('cinema'); m.cine(false); P.ch.visible = true; G.sky.timeScale = 1 / 60; G.sky.setTime(8.1); G.sky.setWeather('clear', true, false);
      if (G.audio) G.audio.setMusic('off');
    } });

    // ====== 1 · WELCOME HOME
    def({ id: 'welcome', title: 'Welcome Home', sub: 'The Narrows', passNote: 'Safehouse unlocked: the walk-up above Rosa\'s.', onPass: (m) => { passed('welcome')(); G.economy.unlockProperty('safe1'); G.hud.notify('JAX', 'Heard a ghost just walked into Rosa\'s. Come by Wrench Works when you can. It\'s about Danny.', 'phone', 9); },
      restart() { const p = at(POI.busdepot, 3); G.player.teleport(p.x, p.z, POI.busdepot.faceYaw); },
      async run(m, opts) {
        const P = m.P, depot = POI.busdepot, rp = POI.rosa, gp = POI.crossauto;
        if (!opts.retry) { const p = at(depot, 3); P.teleport(p.x, p.z, depot.faceYaw); }
        P.health = P.maxHealth; G.police.clear();
        const bus = m.vehicle('metro', depot.park.x + depot.dir.x * 2, depot.park.z, depot.parkYaw, { color: 0x2a6a9a }); bus.locked = true;
        const rp0 = at(rp, 0.2), rosa = m.ped({ x: rp0.x, z: rp0.z, yaw: rp.faceYaw, look: LOOK.rosa, name: 'Rosa', invincible: true, anim: 'idle' });
        await m.fade(0, 1.4);
        m.help(kb() ? 'Move with <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd>. Hold <kbd>Shift</kbd> to sprint. Move the mouse to look.' : 'Left thumb moves. Drag the right side of the screen to look around.', 10);
        await m.goTo(at(rp, 2.6), { r: 3.2, text: 'Walk to <b>Rosa\'s Diner</b>.', onFoot: true });
        m.cine(true); const sp = at(rp, 2.3); P.teleport(sp.x, sp.z, rp.faceYaw + Math.PI); face(rosa, P);
        await m.talk({ VINCENT: P, ROSA: rosa }, [
          ['ROSA', 'Madre de Dios. Vincent Cross. I thought the bus company made a mistake.'],
          ['VINCENT', 'Hey, Rosa. Place looks the same.'],
          ['ROSA', 'Nothing in this neighborhood is the same. Sit down later. Listen now.'],
          ['ROSA', 'Danny is gone. Three weeks. No call, no note. He was scared of something, mijo.'],
          ['VINCENT', 'And the garage? There\'s a new sign on Dad\'s roof.'],
          ['ROSA', 'A company called Meridian bought the debt. Saint Hale\'s boys run it now. They park stolen cars where your father fixed mine.'],
          ['VINCENT', 'Saint.'],
          ['ROSA', 'He owns this city, Vincent. Don\'t go over there angry.'],
          ['VINCENT', 'I\'m not angry. I just want my father\'s car back.'],
        ]);
        m.cine(false); G.economy.earn(150, 'Rosa slipped you some cash');
        m.help(kb() ? 'Stand next to any vehicle and press <kbd>F</kbd> to take it. Or walk — it\'s three blocks.' : 'Stand next to a vehicle and tap ENTER to take it. Or walk — it\'s three blocks.', 10);
        // the scene at the garage
        const car = m.vehicle('brigand', gp.park.x, gp.park.z, gp.parkYaw, { color: 0x1a1a1e }); car.locked = true;
        const g1 = at(gp, 1.2, -2.2), g2 = at(gp, 1.6, 2.4);
        const t1 = m.enemy(g1.x, g1.z, 'hale', 'fists', { look: LOOK.deke, health: 70, hostile: false, name: 'Deke', anim: 'lean' }), t2 = m.enemy(g2.x, g2.z, 'hale', 'bat', { health: 60, hostile: false, anim: 'smoke' });
        t1.yaw = t2.yaw = gp.faceYaw; t1.alertRange = 0; t2.alertRange = 0;
        await m.goTo(at(gp, 6), { r: 7, text: 'Go to <b>Cross Auto</b> on Mercy Ave.' });
        if (P.inVehicle) P.leaveVehicle(true);
        m.cine(true); const vp = at(gp, 4.6); P.teleport(vp.x, vp.z, gp.faceYaw + Math.PI); face(t1, P); face(t2, P);
        m.shot({ x: vp.x + gp.dir.x * 9 + gp.dir.z * 6, y: 2.2, z: vp.z + gp.dir.z * 9 - gp.dir.x * 6 }, { x: gp.door.x, y: 3.2, z: gp.door.z }, { fov: 40, toLook: { x: car.x, y: 0.8, z: car.z }, dur: 4 });
        await m.line('VINCENT', 'That\'s a \'71 Brigand. My old man rebuilt that engine twice.');
        await m.talk({ VINCENT: P, DEKE: t1 }, [
          ['DEKE', 'Garage is closed, pal. Under new management.'],
          ['VINCENT', 'The black Brigand. It belongs to the Cross family.'],
          ['DEKE', 'Cross... You\'re the brother. The one who did the time.'],
          ['DEKE', 'Saint said you might crawl back. He also said the car stays.'],
          ['VINCENT', 'Then you and I have a problem.'],
        ]);
        m.cine(false); t1.idleAnim = null; t2.idleAnim = null; t1.attack(P); t2.attack(P); t2.showWeapon(true);
        m.help(kb() ? '<kbd>Left click</kbd> to throw punches. Stay close and keep swinging.' : 'Tap the red button to throw punches. Stay close.', 8);
        await m.killAll([t1, t2], 'Deal with <u>Hale\'s men</u>.');
        car.locked = false;
        m.help(kb() ? 'Drive with <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd>. <kbd>Space</kbd> is the handbrake. <kbd>C</kbd> looks behind.' : 'Steer with the left thumb. GAS and BRAKE are on the right. DRIFT pulls the handbrake.', 12);
        await m.enterVehicle(car, 'Take your father\'s <b>Brigand</b>.');
        car.owner = 'player';
        G.hud.subtitle('DEKE', 'Yeah, dispatch? Some psycho just jacked a car at Cross Auto. Black Brigand. Hurry it up.', '#ff6a5a', 5);
        await m.wait(1.5); G.police.setLevel(1); G.police.lastSeen.x = P.x; G.police.lastSeen.z = P.z;
        m.help('The stars are your <b>wanted level</b>. Get out of sight and stay there until they stop flashing. More stars means more cops, and they stop asking nicely.', 12);
        await m.loseWanted('Lose the <b>cops</b>.');
        await m.goTo(rp.park, { r: 6, text: 'Drive back to <b>Rosa\'s</b>.', stop: true });
        if (P.inVehicle) P.leaveVehicle(true);
        m.cine(true); P.teleport(sp.x, sp.z, rp.faceYaw + Math.PI); face(rosa, P);
        await m.talk({ VINCENT: P, ROSA: rosa }, [
          ['ROSA', 'You went over there angry.'],
          ['VINCENT', 'I went over there polite. They were angry.'],
          ['ROSA', 'The room upstairs is yours. Bed, a lock that works, coffee downstairs at five.'],
          ['ROSA', 'Danny\'s friend Jax still works on cars over in Ironside. If anybody knows where your brother went, it\'s that boy.'],
          ['VINCENT', 'Thank you, Rosa.'],
          ['ROSA', 'Don\'t thank me. Find him.'],
        ]);
        m.cine(false); m.reward(250, 25);
      } });

    // ====== 2 · LOOSE THREADS
    def({ id: 'threads', title: 'Loose Threads', sub: 'Ironside', passNote: 'Iron Sights Armory will sell to you now.', onPass: (m) => { passed('threads')(); G.hud.notify('UNKNOWN NUMBER', 'Vin. It\'s been too long. Come see me at Elysium. — S', 'phone', 9); },
      restart() { const p = at(POI.jax, 4); G.player.teleport(p.x, p.z, POI.jax.faceYaw + Math.PI); },
      async run(m) {
        const P = m.P, jp = POI.jax, st = POI.storage;
        const j0 = at(jp, 0.3), jax = m.ped({ x: j0.x, z: j0.z, yaw: jp.faceYaw, look: LOOK.jax, name: 'Jax', invincible: true });
        if (P.inVehicle) P.leaveVehicle(true);
        m.cine(true); const sp = at(jp, 2.5); P.teleport(sp.x, sp.z, jp.faceYaw + Math.PI); face(jax, P);
        await m.talk({ VINCENT: P, JAX: jax }, [
          ['JAX', 'No way. Danny said you\'d come back. I told him he was dreaming.'],
          ['VINCENT', 'When did you see him last?'],
          ['JAX', 'Three weeks ago. He was jumpy. Kept saying the numbers didn\'t add up at work.'],
          ['JAX', 'He rented a unit at U-Lock on Tillman. Number fourteen. Made me swear not to tell anyone but you.'],
          ['VINCENT', 'Work. He was doing books for a contractor.'],
          ['JAX', 'For Meridian, man. The Harbor project. That\'s not a contractor, that\'s a religion.'],
          ['JAX', 'Take this. It\'s clean. Around here that makes it an antique.'],
        ]);
        m.cine(false); G.combat.give('pistol', 48); G.hud.pickupText('P9 Pistol acquired');
        m.help(kb() ? '<kbd>Q</kbd> or the mouse wheel switches weapons. Hold <kbd>Right mouse</kbd> to aim, <kbd>Left mouse</kbd> to fire, <kbd>R</kbd> to reload.' : 'WPN switches weapons. Hold the red button to fire — your aim snaps to the nearest threat.', 12);
        const unit = at(st, 1.5, 14);
        await m.goTo(unit, { r: 3, text: 'Search <b>unit 14</b> at U-Lock Storage.', onFoot: true });
        m.cine(true);
        m.shot({ x: unit.x + 3, y: 1.7, z: unit.z + st.dir.z * 4 - 1 }, { x: unit.x, y: 1.1, z: unit.z }, { fov: 38, to: { x: unit.x + 2.4, y: 1.6, z: unit.z + st.dir.z * 3.4 - 1 }, dur: 6 });
        P.ch.anim = 'kneel'; if (G.audio) G.audio.play('door', 0.6);
        await m.line('VINCENT', 'A laptop. A burner phone. And a note in Danny\'s handwriting.');
        await m.line('DANNY', '"Vin — if you\'re reading this, I was right about Meridian. Elena Reyes at the Ledger has the rest. Don\'t trust anyone who smiles."');
        await m.line('VINCENT', 'Still writing me letters, kid.');
        m.cine(false); P.ch.anim = 'idle';
        // ambush
        const u1 = gangCar(m, 'mesa', st.street.x + 120, st.street.z, -Math.PI / 2, 'hale', ['pistol', 'pistol', 'bat']), u2 = gangCar(m, 'calder', st.street.x - 130, st.street.z, Math.PI / 2, 'hale', ['pistol', 'pistol']);
        arriveAndDeploy(u1, st.street.x + 8, st.street.z); arriveAndDeploy(u2, st.street.x - 8, st.street.z);
        G.hud.subtitle('VINCENT', 'Company. Somebody was watching the unit.', '#e8e8e8', 4);
        const all = [...u1.crew, ...u2.crew];
        m.objective('<u>Hale\'s men</u> found you. Fight your way out.');
        await m.until(() => all.every((p) => p.dead || p.removed) || dist2(P.x, P.z, st.front.x, st.front.z) > 260);
        await m.loseWanted();
        await m.goTo(at(jp, 3), { r: 4, text: 'Bring the laptop back to <b>Jax</b>.' });
        if (P.inVehicle) P.leaveVehicle(true);
        m.cine(true); P.teleport(sp.x, sp.z, jp.faceYaw + Math.PI); face(jax, P);
        await m.talk({ VINCENT: P, JAX: jax }, [
          ['JAX', 'It\'s encrypted. Like, really encrypted. I know a girl. Izzy. She breaks bank apps for fun.'],
          ['VINCENT', 'How long?'],
          ['JAX', 'Couple days. Hey — those guys at the storage place. That was Saint\'s crew?'],
          ['VINCENT', 'His crew, his city, my brother. I think it\'s time I said hello.'],
        ]);
        m.cine(false); m.reward(700, 40); G.economy.flags.gunshop = true;
      } });

    // ====== 3 · OLD FRIENDS
    def({ id: 'oldfriends', title: 'Old Friends', sub: 'Azure Beach', onPass: (m) => { passed('oldfriends')(); G.hud.notify('IZZY', 'jax\'s friend here. laptop\'s half open. one name all over it: ELENA REYES, valencia ledger. go talk to her.', 'phone', 9); },
      restart() { const p = at(POI.elysium, 6); G.player.teleport(p.x, p.z, POI.elysium.faceYaw + Math.PI); },
      async run(m) {
        const P = m.P, ep = POI.elysium, jw = POI.jewel, hp = POI.halcyon;
        if (P.inVehicle) P.leaveVehicle(true);
        G.sky.setTime(21.2); G.sky.locked = true;
        const s0 = at(ep, 0.6), saint = m.ped({ x: s0.x, z: s0.z, yaw: ep.faceYaw, look: LOOK.saint, name: 'Saint', invincible: true });
        const d0 = at(ep, 0.4, 2.2), deke = m.ped({ x: d0.x, z: d0.z, yaw: ep.faceYaw, kind: 'hale', name: 'Bouncer', invincible: true, anim: 'idle' });
        m.cine(true); const sp = at(ep, 3.0); P.teleport(sp.x, sp.z, ep.faceYaw + Math.PI); face(saint, P);
        m.shot({ x: sp.x + ep.dir.x * 14, y: 5, z: sp.z + 12 }, { x: ep.door.x, y: 6, z: ep.door.z }, { fov: 44, to: { x: sp.x + ep.dir.x * 8, y: 2.4, z: sp.z + 6 }, dur: 5 });
        await m.line('VINCENT', 'Club Elysium. He always did like a name with a halo on it.');
        await m.talk({ VINCENT: P, SAINT: saint }, [
          ['SAINT', 'Vincent Cross. Look at you. Five years inside and you still walk like you own the sidewalk.'],
          ['VINCENT', 'You own the sidewalk, Marcus. I hear you own everything.'],
          ['SAINT', 'I held it together while you were away. Somebody had to.'],
          ['VINCENT', 'Where\'s my brother?'],
          ['SAINT', 'Danny? Smart kid. Worked for some people I do business with. I heard he took a vacation.'],
          ['SAINT', 'I\'ll ask around. As a friend. And as a friend, I need a favor tonight.'],
          ['SAINT', 'My driver got himself arrested. Castellan Jewelers, Crown District. The boys go in, you bring them home. Like old times.'],
          ['VINCENT', 'And then you ask around.'],
          ['SAINT', 'Then I ask around.'],
        ]);
        m.cine(false);
        const car = m.vehicle('vesta', ep.park.x, ep.park.z + 9, ep.parkYaw, { color: 0x101014 });
        const c1 = m.ped({ x: ep.park.x + 2.5, z: ep.park.z + 6, kind: 'hale', name: 'Crew', invincible: true, weapon: 'smg' }), c2 = m.ped({ x: ep.park.x + 2.5, z: ep.park.z + 12, kind: 'hale', name: 'Crew', invincible: true, weapon: 'shotgun' });
        await m.enterVehicle(car, 'Get in the <b>crew car</b>.');
        c1.enterVehicle(car, 1); c2.enterVehicle(car, 2);
        G.hud.subtitle('DEKE', 'Castellan Jewelers. Park out front and keep it running, wheelman.', '#ff6a5a', 4.5);
        const lost = m.failIf(() => car.dead || car.exploded, 'The crew car was destroyed.');
        await m.goTo(jw.park, { r: 6, text: 'Drive the crew to <b>Castellan Jewelers</b>.', vehicle: car, stop: true });
        c1.leaveVehicle(-1); c2.leaveVehicle(-1); c1.showWeapon(true); c2.showWeapon(true);
        c1.goTo(jw.door.x, jw.door.z, true, (p) => { p.hidden = true; p.ch.visible = false; }, 1.6); c2.goTo(jw.door.x, jw.door.z + 1, true, (p) => { p.hidden = true; p.ch.visible = false; }, 1.6);
        m.objective('Wait for the crew. <b>Keep the engine running.</b>'); m.timer(24, 'CREW INSIDE');
        const leftF = m.failIf(() => dist2(P.x, P.z, jw.park.x, jw.park.z) > 45, 'You abandoned the crew.');
        await m.wait(9); if (G.audio) G.audio.playAt('glass', jw.door.x, 2, jw.door.z, 1.5);
        await m.wait(6); G.peds.alarm(jw.door.x, jw.door.z, 40, 'gunfire', null); if (G.audio) G.audio.gun('shotgun', jw.door.x, 2, jw.door.z, 1);
        await m.wait(9); m.timer(null);
        for (const c of [c1, c2]) { c.hidden = false; c.ch.visible = true; c.x = jw.door.x; c.z = jw.door.z; c.ch.weapon = 'bag'; c.goTo(car.x, car.z, true, null, 3); }
        G.police.setLevel(3); m.clearFail(leftF);
        await m.until(() => dist2(c1.x, c1.z, car.x, car.z) < 4.5 && dist2(c2.x, c2.z, car.x, car.z) < 4.5 || P.vehicle !== car, 8);
        c1.enterVehicle(car, 1); c2.enterVehicle(car, 2);
        G.hud.subtitle('DEKE', 'Go go GO! Every cop in Crown is coming!', '#ff6a5a', 4);
        if (P.vehicle !== car) await m.enterVehicle(car, 'Get back in the <b>crew car</b>.');
        await m.loseWanted('Lose the <b>cops</b>. The bridge roads and alleys are your friends.');
        await m.goTo(hp.park, { r: 7, text: 'Deliver the crew to <b>Halcyon Imports</b>.', vehicle: car, stop: true });
        m.clearFail(lost); P.leaveVehicle(true); c1.leaveVehicle(-1); c2.leaveVehicle(-1);
        const k0 = at(hp, 0.5), dk = m.ped({ x: k0.x, z: k0.z, yaw: hp.faceYaw, look: LOOK.deke, name: 'Deke', invincible: true });
        m.cine(true); const kp = at(hp, 3); P.teleport(kp.x, kp.z, hp.faceYaw + Math.PI); face(dk, P);
        await m.talk({ VINCENT: P, DEKE: dk }, [
          ['DEKE', 'Not bad. Saint said you used to be something. Here\'s your end.'],
          ['DEKE', 'Four grand. Same as the last driver. Don\'t count it in front of me.'],
        ]);
        const c = await m.choice('THE PAYOFF', [
          { label: 'Take the money. Stay close to Saint.', hint: '+$4,000 · Saint trusts you' },
          { label: '"Tell me where Danny Cross is."', hint: '+$2,000 · Saint is wary · A name' },
          { label: 'Palm a pouch of stones from the bag.', hint: '+$9,500 · Saint will find out' },
        ]);
        if (c === 0) { await m.line('VINCENT', 'Tell Saint I said it\'s good to be home.'); m.reward(4000, 50); S.addTrust('saint', 25); }
        else if (c === 1) { await m.talk({ VINCENT: P, DEKE: dk }, [['VINCENT', 'Keep half. Tell me where Danny Cross is.'], ['DEKE', '...You didn\'t hear it from me. Your brother was asking about the docks. The old Russian, Petrov, hates us enough to talk.'], ['DEKE', 'Now get out of here before I remember I don\'t like you.']]); m.reward(2000, 50); S.addTrust('saint', -10); S.flags.pressed = true; }
        else { await m.line('VINCENT', 'Pleasure doing business.'); await m.line('VINCENT', '(He\'ll count the stones by morning. Let him.)'); m.reward(9500, 50); S.addTrust('saint', -25); S.flags.skimmed = true; }
        m.cine(false);
      } });

    // ====== 4 · PAPER TRAIL
    def({ id: 'papertrail', title: 'Paper Trail', sub: 'Midtown', onPass: (m) => { passed('papertrail')(); G.hud.notify('ELENA', 'Two people you should meet. Det. Nora Okafor — Dot\'s Coffee, she\'s clean. And Viktor Petrov at the Rusty Anchor. He isn\'t.', 'phone', 10); },
      restart() { const p = at(POI.ledger, 5); G.player.teleport(p.x, p.z, POI.ledger.faceYaw + Math.PI); },
      async run(m) {
        const P = m.P, lp = POI.ledger, rp = POI.rosa;
        if (P.inVehicle) P.leaveVehicle(true);
        const e0 = at(lp, 0.4), elena = m.ped({ x: e0.x, z: e0.z, yaw: lp.faceYaw, look: LOOK.elena, name: 'Elena', health: 260 });
        m.cine(true); const sp = at(lp, 2.6); P.teleport(sp.x, sp.z, lp.faceYaw + Math.PI); face(elena, P);
        await m.talk({ VINCENT: P, ELENA: elena }, [
          ['ELENA', 'You\'re the brother. You have his eyes. And his terrible timing.'],
          ['VINCENT', 'Danny said you have the rest of it.'],
          ['ELENA', 'Danny was my source. Forensic accountant on the Harbor Renewal Project. Four hundred million in public money.'],
          ['ELENA', 'He found sixty of it leaving through shell companies. Into Mayor Aldane\'s campaign. Into Chief Brandt\'s pension. All of it managed by Meridian.'],
          ['VINCENT', 'And Saint Hale?'],
          ['ELENA', 'Hale is the muscle. Victoria Lang is the brain. She runs Meridian from the top of that tower and has never been photographed frowning.'],
          ['ELENA', 'Danny was going to give me the ledger. Then he vanished. And since yesterday, that black SUV has been outside my office.'],
          ['VINCENT', 'Then let\'s go introduce ourselves.'],
        ]);
        m.cine(false);
        const tail = gangCar(m, 'warden', lp.street.x + 26, lp.street.z + lp.dir.z * -1, Math.PI / 2, 'hale', ['pistol', 'smg', 'pistol']);
        tail.drv.halt(99999);
        const dead = m.failIf(() => elena.dead, 'Elena was killed.');
        m.objective('Take out the <u>men watching Elena</u>.');
        await m.until(() => tail.crew.some((c) => c.hostile && c.state === 'attack') || dist2(P.x, P.z, tail.v.x, tail.v.z) < 11 || tail.v.health < tail.v.maxHealth * 0.9, 20);
        deploy(tail);
        await m.killAll(tail.crew, 'Take out the <u>men watching Elena</u>.');
        G.hud.subtitle('ELENA', 'There will be more. I can\'t go home and I can\'t stay here.', '#7ad0ff', 4);
        elena.follow(2.6); elena.runSpeed = 6.2;
        m.objective('Get <i>Elena</i> to a vehicle.');
        await m.until(() => P.inVehicle && elena.vehicle === P.vehicle);
        const u1 = gangCar(m, 'mesa', P.x + 150, P.z + 4, -Math.PI / 2, 'hale', ['pistol', 'smg']), u2 = gangCar(m, 'calder', P.x - 160, P.z - 4, Math.PI / 2, 'hale', ['pistol', 'pistol']);
        chase(m, u1); chase(m, u2);
        G.hud.subtitle('ELENA', 'Behind us! Do you know anywhere they won\'t look?', '#7ad0ff', 4);
        await m.wait(2); G.hud.subtitle('VINCENT', 'A diner in the Narrows. Nobody looks at the Narrows.', '#e8e8e8', 4);
        m.objective('Drive <i>Elena</i> to <b>Rosa\'s Diner</b>. Shake the pursuit.');
        const b = m.blip(rp.park, 'dest', "Rosa's", true);
        await m.until(() => dist2(P.x, P.z, rp.park.x, rp.park.z) < 8 && P.speed < 3 && (elena.vehicle === P.vehicle || dist2(elena.x, elena.z, P.x, P.z) < 12) && [u1, u2].every((u) => u.crew.every((c) => c.dead || dist2(c.x, c.z, P.x, P.z) > 70)));
        m.unblip(b); m.clearFail(dead); if (P.inVehicle) P.leaveVehicle(true); if (elena.vehicle) elena.leaveVehicle(-1);
        const rr = at(rp, 0.4); elena.stand('idle'); elena.x = rr.x; elena.z = rr.z; elena.invincible = true;
        m.cine(true); const sp2 = at(rp, 2.6); P.teleport(sp2.x, sp2.z, rp.faceYaw + Math.PI); face(elena, P);
        await m.talk({ VINCENT: P, ELENA: elena }, [
          ['ELENA', 'You drive like the stories said.'],
          ['VINCENT', 'What stories?'],
          ['ELENA', 'Danny\'s. He talked about you like you hung the moon and then crashed it.'],
          ['ELENA', 'I need what\'s on that laptop, Vincent. And you need allies. There\'s a detective who still believes in the badge, and an old gangster who believes in nothing. Start with them.'],
        ]);
        m.cine(false); m.reward(1500, 60);
      } });

    // ====== 5 · BLUE WALL
    def({ id: 'bluewall', title: 'Blue Wall', sub: 'Midtown', onPass: passed('bluewall'),
      restart() { const p = at(POI.cafe, 4); G.player.teleport(p.x, p.z, POI.cafe.faceYaw + Math.PI); },
      async run(m) {
        const P = m.P, cp = POI.cafe, pl = POI.plant, hq = POI.pd1;
        if (P.inVehicle) P.leaveVehicle(true);
        const o0 = at(cp, 0.4), ok = m.ped({ x: o0.x, z: o0.z, yaw: cp.faceYaw, look: LOOK.okafor, name: 'Okafor', invincible: true });
        m.cine(true); const sp = at(cp, 2.6); P.teleport(sp.x, sp.z, cp.faceYaw + Math.PI); face(ok, P);
        await m.talk({ VINCENT: P, OKAFOR: ok }, [
          ['OKAFOR', 'Vincent Cross. Grand theft, evading, accessory to armed robbery. Sit. I\'m not here to arrest you.'],
          ['VINCENT', 'That\'d be a first for this department.'],
          ['OKAFOR', 'Internal Affairs. Which means half this department would like me dead and the other half is taking bets.'],
          ['OKAFOR', 'Chief Brandt has a bagman. Sergeant Pruitt. Every Thursday he collects an envelope from Hale\'s people and drives it to the Chief.'],
          ['OKAFOR', 'I can\'t tail him. He knows every car in the motor pool. He doesn\'t know you.'],
          ['VINCENT', 'You want a felon to photograph a cop.'],
          ['OKAFOR', 'I want one honest picture. Stay back, stay quiet. And Cross — your brother\'s file is on my desk. Help me, and it gets opened.'],
        ]);
        m.cine(false);
        const pl0 = lane(hq); const pr = m.driven('cruiser', pl0.x, pl0.z, hq.parkYaw, { look: LOOK.pruitt, kind: 'cop', role: 'story', faction: 'civ', name: 'Pruitt', invincible: true }, { color: 0x2a2c32, owner: 'mission', invincible: true });
        pr.v.siren = false; pr.drv.halt(99999);
        await m.goTo({ x: hq.park.x - 30, z: hq.park.z }, { r: 9, text: 'Go to <b>PVPD Headquarters</b>. You\'ll need a car.', anyVehicle: true });
        G.hud.subtitle('OKAFOR', 'Grey unmarked cruiser. That\'s Pruitt. Do not let him see you.', '#5a9bff', 5);
        pr.drv.haltT = 0; const dest = { x: pl.door.x - 14, z: pl.door.z };
        let arrived = false; pr.drv.driveTo(dest.x, dest.z, 15, () => { arrived = true; });
        const b = m.blip(pr.v, 'target', 'Pruitt', false);
        let close = 0, far = 0;
        m.objective('Tail <u>Sgt. Pruitt</u>. Not too close, not too far.');
        await m.until(() => {
          const d = dist2(P.x, P.z, pr.v.x, pr.v.z);
          if (d < 20) close += G.dt * 1.5; else close = Math.max(0, close - G.dt);
          if (d > 125) far += G.dt; else far = Math.max(0, far - G.dt * 2);
          if (close > 1.2 && d < 20) G.hud.help('<b>Too close!</b> Back off before he makes you.', 1);
          else if (d > 95) G.hud.help('You\'re <b>losing him</b>. Close the gap.', 1);
          if (close > 4.5) m.fail('Pruitt spotted the tail.'); if (far > 7) m.fail('You lost Pruitt.');
          if (G.police.level > 0) m.fail('You drew police attention.');
          return arrived;
        });
        m.unblip(b);
        // the handoff in the plant yard
        const yard = pl.yard; pr.ped.leaveVehicle(1); pr.ped.goTo(yard.x - 1.5, yard.z, false, (p) => p.stand('talk', Math.PI / 2), 1);
        const dk = m.ped({ x: yard.x + 1.5, z: yard.z, yaw: -Math.PI / 2, look: LOOK.deke, name: 'Deke', invincible: true, anim: 'talk' });
        const g = [m.enemy(yard.x + 6, yard.z + 5, 'hale', 'smg', { hostile: false }), m.enemy(yard.x + 7, yard.z - 6, 'hale', 'pistol', { hostile: false }), m.enemy(yard.x - 8, yard.z + 9, 'hale', 'pistol', { hostile: false })];
        for (const e of g) e.alertRange = 13;
        const spot = { x: pl.door.x + 26, z: pl.door.z + 30 };
        const seen = m.failIf(() => g.some((e) => e.state === 'attack'), 'They saw you before you got the shot.');
        await m.goTo(spot, { r: 2.6, text: 'Sneak into the <b>power plant yard</b> and find a vantage point. Stay away from the guards.', onFoot: true, color: 0x7ad0ff });
        m.clearFail(seen);
        m.cine(true);
        m.shot({ x: spot.x, y: 1.6, z: spot.z }, { x: yard.x, y: 1.3, z: yard.z }, { fov: 16, toLook: { x: yard.x, y: 1.4, z: yard.z }, fov1: 12, dur: 5 });
        await m.line('DEKE', '"Tell the Chief the harbor permits go through Friday. Lang wants no surprises."', { dur: 4 });
        for (let i = 0; i < 3; i++) { if (G.audio) G.audio.play('camera', 0.8); G.hud.fadeNow(0.6); G.hud.fade(0, 0.25); await m.wait(0.7); }
        await m.line('PRUITT', '"The Chief wants ten more a week. Internal Affairs is sniffing around."', { dur: 4 });
        await m.line('VINCENT', 'Got you. Both of you.');
        m.cine(false);
        for (const e of g) { e.hostile = true; e.attack(P); } G.hud.subtitle('DEKE', 'Camera! In the yard — that\'s Cross! Kill him!', '#ff6a5a', 4);
        m.objective('You\'ve been made. <b>Get out</b> of the yard.');
        await m.until(() => dist2(P.x, P.z, yard.x, yard.z) > 120 || g.every((e) => e.dead));
        G.police.setLevel(2); G.hud.subtitle('PRUITT', 'All units, armed suspect fleeing Valencia Power. Shoot on sight.', '#8a9ab8', 5);
        await m.loseWanted('Brandt\'s cops are on you. <b>Lose them</b>.');
        await m.goTo(at(cp, 3), { r: 4, text: 'Bring the photos to <b>Okafor</b>.' });
        if (P.inVehicle) P.leaveVehicle(true);
        m.cine(true); P.teleport(sp.x, sp.z, cp.faceYaw + Math.PI); face(ok, P);
        await m.talk({ VINCENT: P, OKAFOR: ok }, [['OKAFOR', 'Tell me you have it.'], ['VINCENT', 'Pruitt, Hale\'s lieutenant, an envelope, and a conversation about harbor permits.']]);
        const c = await m.choice('THE PHOTOGRAPHS', [
          { label: 'Hand them to Okafor.', hint: 'Okafor trusts you · The honest road' },
          { label: 'Give her copies. Sell the originals to Saint.', hint: '+$7,000 · Saint trusts you · Okafor won\'t forget' },
          { label: 'Keep them. Leverage is leverage.', hint: 'Nobody is happy' },
        ]);
        if (c === 0) { await m.talk({ VINCENT: P, OKAFOR: ok }, [['VINCENT', 'They\'re yours. All of them.'], ['OKAFOR', 'Then I\'ll say something no cop has said to you: thank you. Danny\'s file is open as of tonight.']]); S.addTrust('okafor', 35); S.flags.photos = 'okafor'; m.reward(1500, 70); }
        else if (c === 1) { await m.talk({ VINCENT: P, OKAFOR: ok }, [['VINCENT', 'Copies. The originals are spoken for.'], ['OKAFOR', 'Spoken for. By Hale. You\'re playing both sides of a street with no sidewalk, Cross.']]); S.addTrust('okafor', -30); S.addTrust('saint', 20); S.flags.photos = 'saint'; m.reward(7000, 70); }
        else { await m.talk({ VINCENT: P, OKAFOR: ok }, [['VINCENT', 'I\'ll hold onto them until I know who\'s who.'], ['OKAFOR', 'That\'s the problem with this city. Everybody\'s holding something.']]); S.addTrust('okafor', -10); S.flags.photos = 'kept'; m.reward(1500, 70); }
        m.cine(false);
      } });

    // ====== 6 · DOCKSIDE DIPLOMACY
    def({ id: 'dockside', title: 'Dockside Diplomacy', sub: 'Port of Valencia', onPass: passed('dockside'),
      restart() { const p = at(POI.anchor, 4); G.player.teleport(p.x, p.z, POI.anchor.faceYaw + Math.PI); },
      async run(m) {
        const P = m.P, ap = POI.anchor, yd = POI.yard, cl = yd.clear;
        if (P.inVehicle) P.leaveVehicle(true);
        G.sky.setTime(22.5); G.sky.locked = true;
        const p0 = at(ap, 0.4), pet = m.ped({ x: p0.x, z: p0.z, yaw: ap.faceYaw, look: LOOK.petrov, name: 'Petrov', invincible: true });
        m.cine(true); const sp = at(ap, 2.6); P.teleport(sp.x, sp.z, ap.faceYaw + Math.PI); face(pet, P);
        await m.talk({ VINCENT: P, PETROV: pet }, [
          ['PETROV', 'The wheelman. I remember your father. He fixed my trucks and never once asked what was in them.'],
          ['VINCENT', 'I\'m told you don\'t like Saint Hale.'],
          ['PETROV', 'Forty years I ran these docks. Then Meridian buys the port authority and suddenly my permits are "under review". Hale\'s boys unload my ships now.'],
          ['PETROV', 'Tonight a truck leaves the container terminal. Cash for the Mayor, rifles for Hale. I want it. You want Hale to bleed.'],
          ['VINCENT', 'What do I get besides a warm feeling?'],
          ['PETROV', 'My friendship. In this city that is worth more than the truck. Two of my boys will meet you at the gate.'],
        ]);
        m.cine(false);
        const a1 = m.ally(yd.gate.x - 6, yd.gate.z - 3, 'kozak', 'smg'), a2 = m.ally(yd.gate.x - 6, yd.gate.z + 3, 'kozak', 'shotgun');
        const truck = m.vehicle('atlas', cl.x, cl.z + 4, Math.PI / 2, { color: 0x2a4a7a });
        const E = [];
        for (const [ox, oz, w] of [[-12, -8, 'smg'], [10, -10, 'pistol'], [-16, 10, 'pistol'], [14, 12, 'smg'], [0, -16, 'shotgun'], [22, 0, 'rifle'], [-24, 0, 'pistol'], [4, 16, 'smg']]) { const e = m.enemy(cl.x + ox, cl.z + oz, 'hale', w); e.alertRange = 34; E.push(e); }
        await m.goTo({ x: yd.gate.x - 5, z: yd.gate.z }, { r: 7, text: 'Meet Petrov\'s men at the <b>container terminal gate</b>.' });
        if (P.inVehicle) P.leaveVehicle(true);
        G.hud.subtitle('PETROV', '(radio) My boys follow your lead, wheelman. The truck is in the middle of the yard.', '#b8e06a', 5);
        a1.follow(4); a2.follow(5.5);
        m.failIf(() => truck.exploded, 'The truck was destroyed.');
        const helper = m.failIf(() => { for (const a of [a1, a2]) { if (a.dead || a.state === 'attack') continue; const t = E.find((e) => !e.dead && dist2(e.x, e.z, a.x, a.z) < 36 && (e.state === 'attack')); if (t) a.attack(t); } for (const a of [a1, a2]) if (!a.dead && a.state !== 'attack' && a.state !== 'follow') a.follow(4.5); return false; }, '');
        await m.killAll(E, 'Clear out <u>Hale\'s crew</u> guarding the truck.');
        m.clearFail(helper);
        await m.enterVehicle(truck, 'Take the <b>truck</b>.');
        const u1 = gangCar(m, 'mesa', yd.gate.x - 120, yd.gate.z - 100, 0, 'hale', ['smg', 'pistol']), u2 = gangCar(m, 'warden', yd.gate.x - 110, yd.gate.z + 110, Math.PI, 'hale', ['smg', 'rifle']);
        chase(m, u1); chase(m, u2);
        G.hud.subtitle('PETROV', '(radio) Bring it to Dockside Freight, on Tanner. Unless you have... other ideas.', '#b8e06a', 5);
        await m.wait(3);
        const fp = POI.freight, pd = POI.pd2, ca = POI.crossauto;
        const bs = [m.blip(fp.park, 'dest', 'Petrov', true), m.blip(pd.park, 'police', 'Okafor', false), m.blip(ca.park, 'garage', 'Keep it', false)];
        const ms = [fp.park, pd.park, ca.park].map((p, i) => m.marker({ x: p.x, z: p.z, r: 7, color: [0xb8e06a, 0x5a9bff, 0xffd23d][i], style: 'pillar', inVehicle: 'only' }));
        m.objective('Deliver the truck: <b>Petrov</b> at Dockside Freight, <i>Okafor</i> at the 9th Precinct, or keep it at <b>Cross Auto</b>.');
        let pickI = -1;
        await m.until(() => { if (P.vehicle !== truck || truck.speed > 3) return false; const pts = [fp.park, pd.park, ca.park]; for (let i = 0; i < 3; i++) if (dist2(P.x, P.z, pts[i].x, pts[i].z) < 9) { pickI = i; return true; } return false; });
        for (const b of bs) m.unblip(b); for (const k of ms) m.unmarker(k);
        P.leaveVehicle(true); truck.locked = true;
        if (pickI === 0) { m.passNote = 'Petrov\'s crew will stand with you.'; S.addTrust('petrov', 40); S.flags.truck = 'petrov'; m.reward(8000, 90); G.combat.give('smg', 96); G.hud.pickupText('Viper SMG — a gift from Petrov'); }
        else if (pickI === 1) { m.passNote = 'Evidence logged. Okafor owes you.'; S.addTrust('okafor', 30); S.addTrust('petrov', -35); S.flags.truck = 'okafor'; m.reward(2500, 90); }
        else { m.passNote = 'Cash and rifles. Nobody\'s friend.'; S.addTrust('petrov', -40); S.addTrust('saint', -15); S.flags.truck = 'kept'; m.reward(14000, 90); G.combat.give('rifle', 90); G.hud.pickupText('KR-7 Carbine — from the crates'); }
      } });

    // ====== 7 · GLASS TOWER
    def({ id: 'glasstower', title: 'Glass Tower', sub: 'Crown District', onPass: (m) => { passed('glasstower')(); G.hud.notify('ROSA', 'Everyone is here. The detective, the reporter, even the Russian sent a man. Come home, mijo.', 'phone', 9); },
      restart() { const p = at(POI.rosa, 4); G.player.teleport(p.x, p.z, POI.rosa.faceYaw + Math.PI); },
      async run(m) {
        const P = m.P, rp = POI.rosa, mp = POI.meridian;
        if (P.inVehicle) P.leaveVehicle(true);
        const e0 = at(rp, 0.4), elena = m.ped({ x: e0.x, z: e0.z, yaw: rp.faceYaw, look: LOOK.elena, name: 'Elena', invincible: true });
        m.cine(true); const sp = at(rp, 2.6); P.teleport(sp.x, sp.z, rp.faceYaw + Math.PI); face(elena, P);
        await m.talk({ VINCENT: P, ELENA: elena }, [
          ['ELENA', 'Izzy finished the laptop. The ledger isn\'t on it. Danny moved it to a private server on the forty-first floor of Meridian Tower.'],
          ['ELENA', 'Tonight Lang hosts a fundraiser for Aldane\'s campaign in the lobby atrium. Catering, donors, a string quartet.'],
          ['VINCENT', 'You want me to crash a party.'],
          ['ELENA', 'I want you to walk in the front door like you belong. The service corridor behind the atrium has an executive elevator terminal. Plug this in and the files come to me.'],
          ['VINCENT', 'And when they notice?'],
          ['ELENA', 'Then you do what you do.'],
        ]);
        m.cine(false);
        G.sky.setTime(20.8); G.sky.locked = true;
        const formal = () => ['suit', 'white', 'kingpin'].includes(P.outfit);
        if (!formal()) { m.help('Meridian security won\'t let a mechanic\'s jacket through the door. <b>VOLT Atelier</b> across the street sells suits.', 10); const b = m.blip(POI.cloth1.front, 'clothes', 'VOLT Atelier', true); m.objective('Buy a <b>suit</b> at VOLT Atelier (Crown District).'); await m.until(() => formal()); m.unblip(b); }
        await m.goTo(at(mp, 2.2), { r: 3, text: 'Enter <b>Meridian Tower</b>.', onFoot: true });
        await m.fade(1, 0.4);
        const I = G.interiors.enter('meridian', mp, true); m.onCleanup(() => { if (P.interior && P.interior.id === 'meridian') G.interiors.leave(true); });
        // guests and guards
        const gx = I.x0, gz = I.z0, guards = [];
        for (let i = 0; i < 12; i++) m.ped({ x: gx + rand(4, I.w - 4), z: gz + rand(14, 30), kind: 'suit', role: 'civ', anim: pick(['talk', 'idle', 'phone', 'talk']), state: 'stand', persist: true });
        for (const [x, z, w] of [[8, 9, 'pistol'], [I.w - 8, 9, 'pistol'], [I.w / 2 - 4, 6, 'smg'], [I.w / 2 + 4, 6, 'smg']]) { const e = m.enemy(gx + x, gz + z, 'hale', w, { kind: 'suit', hostile: false, health: 120 }); e.alertRange = 7; e.yaw = 0; guards.push(e); }
        await m.fade(0, 0.6);
        m.help('The atrium is full of donors. The <b>terminal</b> is behind the security line at the back. Guards will react if you get close — or if you draw a weapon.', 9);
        const term = { x: gx + I.w / 2, z: gz + 3.2 };
        await m.goTo(term, { r: 2, text: 'Reach the <b>executive terminal</b> behind the security line.', onFoot: true, color: 0x7ad0ff });
        for (const e of guards) { e.hostile = true; if (!e.dead && e.state !== 'attack') e.attack(P); }
        G.peds.alarm(term.x, term.z, 60, 'gunfire', P);
        m.objective('Hold the terminal while the <i>ledger uploads</i>.'); m.timer(40, 'UPLOAD');
        let wave = 0; const more = [];
        const spawner = m.failIf(() => { const t = m.timeLeft(); if ((t < 30 && wave === 0) || (t < 16 && wave === 1)) { wave++; for (let i = 0; i < 3; i++) { const e = m.enemy(gx + I.w / 2 + rand(-6, 6), gz + I.d - 4, 'hale', pick(['pistol', 'smg', 'shotgun']), { kind: 'suit', guard: false }); e.attack(P); more.push(e); } } return false; }, '');
        const leftT = m.failIf(() => dist2(P.x, P.z, term.x, term.z) > 16, 'You left the terminal. The upload was cut.');
        await m.until(() => m.timeLeft() <= 0);
        m.timer(null); m.clearFail(spawner); m.clearFail(leftT);
        for (const e of [...guards, ...more]) if (!e.dead) { e.damage(9999, null, 'hit'); }
        // Lang
        const lang = m.ped({ x: term.x, z: term.z + 7, yaw: Math.PI, look: LOOK.lang, name: 'Lang', invincible: true });
        m.cine(true); P.teleport(term.x, term.z + 3.6, 0); face(lang, P);
        await m.talk({ VINCENT: P, LANG: lang }, [
          ['LANG', 'Mr. Cross. You have your father\'s hands and your brother\'s lack of manners.'],
          ['VINCENT', 'Victoria Lang. Where is he?'],
          ['LANG', 'Alive. Comfortable. Daniel moved forty million dollars of my money somewhere I can\'t find it. Until he tells me where, he is the most valuable man in Port Valencia.'],
          ['VINCENT', 'Saint said he took a vacation.'],
          ['LANG', 'Marcus Hale delivered your brother to me in the trunk of a car. He was quite proud of it.'],
          ['LANG', 'That upload you just sent your journalist? Encrypted with a key only Daniel knows. So we both need him. Think about that on your way out.'],
          ['LANG', 'Security will give you a thirty-second head start. I\'m told that\'s sporting.'],
        ]);
        m.cine(false); G.peds.remove(lang);
        await m.fade(1, 0.4); G.interiors.leave(true); await m.fade(0, 0.5);
        G.police.setLevel(4);
        G.hud.subtitle('DISPATCH', 'All units, armed intruder at Meridian Tower. Chief Brandt authorizes lethal force.', '#5a9bff', 5);
        await m.loseWanted('Every cop on Brandt\'s payroll is coming. <b>Disappear</b>.');
        m.reward(5000, 110);
      } });

    // ====== 8 · BROTHER'S KEEPER
    def({ id: 'keeper', title: 'Brother\'s Keeper', sub: 'Calloway Island', onPass: passed('keeper'),
      restart() { const p = at(POI.rosa, 4); G.player.teleport(p.x, p.z, POI.rosa.faceYaw + Math.PI); },
      async run(m) {
        const P = m.P, rp = POI.rosa, hg = POI.hangar;
        if (P.inVehicle) P.leaveVehicle(true);
        const r0 = at(rp, 0.4), rosa = m.ped({ x: r0.x, z: r0.z, yaw: rp.faceYaw, look: LOOK.rosa, name: 'Rosa', invincible: true });
        const o0 = at(rp, 0.8, 2.2), ok = m.ped({ x: o0.x, z: o0.z, yaw: rp.faceYaw, look: LOOK.okafor, name: 'Okafor', invincible: true });
        const e0 = at(rp, 0.8, -2.2), el = m.ped({ x: e0.x, z: e0.z, yaw: rp.faceYaw, look: LOOK.elena, name: 'Elena', invincible: true });
        m.cine(true); const sp = at(rp, 3.2); P.teleport(sp.x, sp.z, rp.faceYaw + Math.PI); face(rosa, P); face(ok, P); face(el, P);
        const pet = S.trust.petrov >= 25, cop = S.trust.okafor >= 25;
        await m.talk({ VINCENT: P, ELENA: el, OKAFOR: ok, ROSA: rosa }, [
          ['ELENA', 'Lang wasn\'t lying. The upload is locked. But the server logged where the key was last used: a terminal at Port Valencia International. Hangar Seven.'],
          ['OKAFOR', 'Meridian\'s private hangar. A jet is fueled for a dawn departure. If your brother gets on it, he lands somewhere without extradition.'],
          ['VINCENT', 'Then he doesn\'t get on it.'],
          ['OKAFOR', cop ? 'I can pull the airport patrol for one hour. A gas leak, on paper. That\'s all the badge I have left.' : 'I can\'t help you out there, Cross. After the way you\'ve played this, I\'m not sure I should.'],
          ['ELENA', pet ? 'Petrov called. He says two of his men are already on the island. "For the mechanic\'s son."' : 'You\'ll be alone out there. Petrov isn\'t answering.'],
          ['ROSA', 'Bring him home, Vincent. I\'ll keep the coffee on.'],
        ], { side: 1 });
        m.cine(false);
        G.sky.setTime(3.6); G.sky.locked = true; G.sky.setWeather('fog', false, true);
        if (cop) G.police.disabled = true;
        // bridge blockade
        const bz = 2045, by = M.bridgeHeight(bz);
        const b1 = m.vehicle('mesa', 1296, bz, 1.2, { color: 0x101014 }), b2 = m.vehicle('warden', 1305, bz + 5, -1.3, { color: 0x101014 }); b1.y = b2.y = by;
        const BE = []; for (const [ox, oz, w] of [[-7, 6, 'smg'], [0, 8, 'rifle'], [7, 7, 'pistol'], [-3, 10, 'shotgun']]) { const e = m.enemy(1300 + ox, bz + oz, 'hale', w); e.y = M.bridgeHeight(bz + oz); e.alertRange = 60; e.holdPost = true; BE.push(e); }
        await m.goTo({ x: 1300, z: 1930 }, { r: 12, text: 'Drive to <b>Calloway Island</b> over the Halloran Bridge.', anyVehicle: true });
        G.hud.subtitle('VINCENT', 'Roadblock on the span. Hale knows I\'m coming.', '#e8e8e8', 4);
        m.objective('Break through the <u>blockade</u> on the bridge.');
        await m.until(() => P.z > bz + 40 || BE.every((e) => e.dead));
        // hangar
        const hx = hg.inside.x, hz = hg.inside.z;
        const danny = m.ped({ x: hx - 12, z: hz - 12, yaw: 0, look: LOOK.danny, name: 'Danny', invincible: true, anim: 'tied' }); danny.setState('scripted'); danny.idleAnim = 'tied';
        const HE = [];
        for (const [ox, oz, w] of [[-20, 30, 'rifle'], [18, 32, 'smg'], [0, 40, 'pistol'], [-30, 44, 'smg'], [30, 46, 'rifle'], [-10, 8, 'shotgun'], [12, 6, 'smg'], [22, -6, 'pistol'], [-22, -4, 'rifle'], [0, -10, 'smg'], [-16, 52, 'pistol'], [14, 56, 'pistol']]) { const e = m.enemy(hx + ox, hz + oz, 'hale', w, { accuracy: 0.42 }); e.alertRange = 55; HE.push(e); }
        const allies = [];
        if (pet) { allies.push(m.ally(hx - 60, hz + 70, 'kozak', 'rifle'), m.ally(hx - 56, hz + 74, 'kozak', 'smg')); }
        await m.goTo({ x: hx - 60, z: hz + 80 }, { r: 14, text: 'Reach <b>Hangar 7</b> on the east apron.' });
        if (pet) { G.hud.subtitle('PETROV', '(radio) My boys are with you. Make noise, wheelman.', '#b8e06a', 4); for (const a of allies) a.follow(5); }
        const helper = m.failIf(() => { for (const a of allies) { if (a.dead) continue; if (a.state !== 'attack') { const t = HE.find((e) => !e.dead && dist2(e.x, e.z, a.x, a.z) < 50); if (t) a.attack(t); else if (a.state !== 'follow') a.follow(5); } } return false; }, '');
        await m.killAll(HE, 'Kill <u>Hale\'s men</u> and get to Danny.');
        m.clearFail(helper);
        await m.goTo({ x: danny.x, z: danny.z + 1.6 }, { r: 2.2, text: 'Free <i>Danny</i>.', onFoot: true, color: 0x9fe38a });
        m.cine(true); P.teleport(danny.x, danny.z + 1.9, Math.PI); danny.idleAnim = 'idle'; danny.ch.anim = 'idle'; danny.setState('stand'); face(danny, P);
        await m.talk({ VINCENT: P, DANNY: danny }, [
          ['DANNY', 'Vin? ...You came back. You actually came back.'],
          ['VINCENT', 'I got your letter. All of them. Can you walk?'],
          ['DANNY', 'I can run. They were going to fly me out at sunrise. Lang needs the key, and the key\'s in my head.'],
          ['DANNY', 'Vin, I didn\'t just find the money. I moved it. Forty million. If she gets it back, nobody ever proves anything.'],
          ['VINCENT', 'Tell me in the car. We\'re not out yet.'],
        ]);
        m.cine(false); danny.follow(2.5); danny.runSpeed = 6.4; danny.invincible = false; danny.health = danny.maxHealth = 400;
        m.failIf(() => danny.dead, 'Danny was killed.');
        m.objective('Get <i>Danny</i> into a vehicle.');
        await m.until(() => P.inVehicle && danny.vehicle === P.vehicle);
        const u1 = gangCar(m, 'warden', 1300, 2250, 0, 'hale', ['smg', 'rifle']), u2 = gangCar(m, 'mesa', 1110, 2204, Math.PI / 2, 'hale', ['smg', 'pistol']), u3 = gangCar(m, 'tempest', 1500, 2204, -Math.PI / 2, 'hale', ['smg', 'pistol'], 0x8a1c1c);
        chase(m, u1); chase(m, u2); chase(m, u3);
        G.police.disabled = false;
        m.objective('Take <i>Danny</i> home to <b>Rosa\'s</b>. Lose the pursuit.');
        const b = m.blip(rp.park, 'dest', "Rosa's", true);
        await m.until(() => dist2(P.x, P.z, rp.park.x, rp.park.z) < 8 && P.speed < 3 && G.police.level === 0 && [u1, u2, u3].every((u) => u.crew.every((c) => c.dead || dist2(c.x, c.z, P.x, P.z) > 70)));
        m.unblip(b); if (P.inVehicle) P.leaveVehicle(true); if (danny.vehicle) danny.leaveVehicle(-1);
        G.sky.setTime(6.2); G.sky.setWeather('clear', false, false);
        const dd = at(rp, 0.5); danny.stand('idle'); danny.x = dd.x; danny.z = dd.z; danny.invincible = true;
        m.cine(true); P.teleport(sp.x, sp.z, rp.faceYaw + Math.PI); face(danny, P);
        await m.talk({ VINCENT: P, DANNY: danny }, [
          ['DANNY', 'The escrow opens with my key. Forty million and every transaction that proves where it came from. Aldane, Brandt, Lang, Saint. All of it.'],
          ['DANNY', 'Okafor and Elena can publish at dawn and burn the whole thing down. Or...'],
          ['VINCENT', 'Or.'],
          ['DANNY', 'Or you take the money and the leverage, and you become the thing that replaced Dad\'s sign. Or you forget all of it and just go kill Saint.'],
          ['DANNY', 'I\'m your brother. I\'ll help you carry whichever one you pick. But you pick, Vin.'],
        ]);
        const opts = [{ label: 'REVENGE — Saint Hale dies today.', hint: 'Assault the Hale estate' }];
        const canPower = S.trust.petrov >= 20 || S.trust.saint >= 20, canRed = S.trust.okafor >= 15;
        opts.push({ label: canPower ? 'POWER — Take the throne. The money stays ours.' : 'POWER — (No one would follow you. Earn Petrov\'s or Saint\'s trust.)', hint: canPower ? 'Seize Club Elysium and deal with Lang' : 'Unavailable' });
        opts.push({ label: canRed ? 'REDEMPTION — Give it all to Okafor and the Ledger.' : 'REDEMPTION — (Okafor doesn\'t trust you enough to stake her badge.)', hint: canRed ? 'Protect the story, stop Lang\'s escape' : 'Unavailable' });
        let c = -1; while (c < 0) { c = await m.choice('WHAT KIND OF MAN CAME HOME?', opts); if ((c === 1 && !canPower) || (c === 2 && !canRed)) { if (G.audio) G.audio.play('deny', 0.6); c = -1; } }
        S.flags.ending = ['revenge', 'power', 'redemption'][c];
        await m.line('VINCENT', ['Then I finish what he started five years ago. Stay with Rosa.', 'Dad fixed other people\'s engines his whole life. I\'m done fixing. Call Petrov.', 'Call Okafor. Tell Elena to warm up the presses. We do this in daylight.'][c]);
        await m.line('DANNY', ['...Come back, okay? That\'s all I ever asked.', '...That\'s not what I got out of that hangar for, Vin. But okay.', 'Dad would\'ve liked that one.'][c]);
        m.cine(false); m.reward(6000, 150);
      } });

    // ====== 9a · REVENGE
    def({ id: 'reckoning', title: 'Reckoning', sub: 'Vista Heights', onPass: () => { S.done.add('finale'); }, restart() { G.player.teleport(POI.estate.gate.x, POI.estate.gate.z + 18, Math.PI); },
      async run(m) {
        const P = m.P, es = POI.estate, ct = es.court;
        G.sky.setTime(17.9); G.sky.locked = true; G.sky.setWeather('cloudy', false, true); G.police.disabled = true;
        const E = [];
        for (const [ox, oz, w] of [[-8, 60, 'smg'], [8, 60, 'pistol'], [-20, 30, 'rifle'], [20, 30, 'smg'], [0, 20, 'shotgun'], [-34, 8, 'pistol'], [34, 8, 'rifle'], [-14, 4, 'smg'], [14, 4, 'smg'], [50, 0, 'pistol'], [-50, 14, 'pistol'], [0, 44, 'rifle']]) { const e = m.enemy(ct.x + ox, ct.z + oz, 'hale', w, { accuracy: 0.45 }); e.alertRange = 45; E.push(e); }
        const sc = m.vehicle('vireo', ct.x + 30, ct.z + 4, Math.PI / 2, { color: 0xf0f0f0 }); sc.locked = true;
        G.hud.subtitle('VINCENT', 'Marcus Hale. Five years late.', '#e8e8e8', 4);
        m.objective('Fight through the <u>Hale estate</u>.');
        await m.until(() => m.alive(E) <= 4 || dist2(P.x, P.z, ct.x, ct.z) < 26);
        // Saint runs
        const sd = G.traffic.addDriverPed(sc, 'hale', { look: LOOK.saint, role: 'story', faction: 'hale', name: 'Saint', persist: true, health: 300 }); m.peds.push(sd);
        const drv = new Driver(sc, 'route'); G.traffic.drivers.push(drv); sc.awake = true; sc.parked = false; sc.locked = true; drv.ignoreTraffic = true;
        let escaped = false; drv.driveTo(POI.terminal.park.x, POI.terminal.park.z, 33, () => { escaped = true; });
        G.hud.subtitle('SAINT', 'You should\'ve stayed in your cell, Vin!', '#ff5a8a', 4);
        const b = m.blip(sc, 'target', 'Saint', true);
        m.failIf(() => escaped, 'Saint reached his plane.'); m.failIf(() => dist2(P.x, P.z, sc.x, sc.z) > 520, 'Saint got away.');
        m.objective('<u>Saint</u> is running for the airport. Stop his car.');
        await m.until(() => sc.health < sc.maxHealth * 0.3 || sc.dead || sc.inWater || sd.dead);
        m.fails.length = 0; drv.halt(99999); m.unblip(b);
        if (!sd.dead) { sd.leaveVehicle(1); sd.invincible = true; sd.stand('kneel'); }
        await m.goTo({ x: sd.x, z: sd.z }, { r: 4, text: 'Finish it.', onFoot: true, color: 0xff4a3a });
        m.cine(true); const yy = Math.atan2(sd.x - P.x, sd.z - P.z); P.teleport(sd.x - Math.sin(yy) * 2.4, sd.z - Math.cos(yy) * 2.4, yy); P.y = sd.y; face(sd, P); sd.idleAnim = 'kneel';
        if (!sd.dead) {
          await m.talk({ VINCENT: P, SAINT: sd }, [
            ['SAINT', 'Look at us. Two kids from Tillman Street.'], ['VINCENT', 'You gave them my brother, Marcus. In a trunk.'],
            ['SAINT', 'I gave them a problem so I could keep a city. You\'d have done the same.'], ['VINCENT', 'No. That\'s the difference. That was always the difference.'],
          ], { idle: 'kneel' });
          const c = await m.choice('SAINT HALE', [{ label: 'Pull the trigger.', hint: 'An ending' }, { label: 'Walk away. Leave him for Okafor.', hint: 'A different ending' }]);
          S.flags.saintDead = c === 0;
          if (c === 0) { if (G.audio) G.audio.gun('pistol', P.x, P.y + 1.4, P.z, 1.2); G.hud.fadeNow(0.8); G.hud.fade(0, 0.5); sd.invincible = false; sd.damage(9999, P, 'bullet', 0, 0); await m.wait(1.4); }
          else { await m.line('VINCENT', 'You\'re not worth the bullet. They\'ll read you your rights instead. I hear the food hasn\'t improved.'); }
        } else S.flags.saintDead = true;
        await ending(m, 'revenge');
        m.reward(20000, 300);
      } });

    // ====== 9b · POWER
    def({ id: 'crown', title: 'The Crown', sub: 'Azure Beach', onPass: () => { S.done.add('finale'); G.economy.unlockProperty('elysiumBiz', true); G.economy.unlockProperty('halcyonBiz', true); }, restart() { const p = at(POI.elysium, 16); G.player.teleport(p.x, p.z, POI.elysium.faceYaw + Math.PI); },
      async run(m) {
        const P = m.P, ep = POI.elysium, mp = POI.meridian;
        G.sky.setTime(23.0); G.sky.locked = true; G.police.disabled = true;
        const A = [m.ally(P.x + 3, P.z + 3, 'kozak', 'rifle'), m.ally(P.x - 3, P.z + 3, 'kozak', 'smg'), m.ally(P.x, P.z + 5, 'kozak', 'shotgun')]; A.forEach((a, i) => a.follow(4 + i));
        const E = [];
        for (const [f, s, w] of [[2, -8, 'smg'], [2, 8, 'smg'], [5, -16, 'pistol'], [5, 16, 'rifle'], [1, 0, 'shotgun'], [8, -3, 'pistol'], [8, 5, 'smg'], [3, -22, 'pistol'], [3, 22, 'rifle']]) { const p = at(ep, f, s), e = m.enemy(p.x, p.z, 'hale', w, { accuracy: 0.45 }); e.alertRange = 40; E.push(e); }
        G.hud.subtitle('PETROV', '(radio) Tonight the docks take the beach. After you, wheelman.', '#b8e06a', 4);
        const helper = m.failIf(() => { for (const a of A) { if (a.dead) continue; if (a.state !== 'attack') { const t = [...E].find((e) => !e.dead && dist2(e.x, e.z, a.x, a.z) < 55 && e.state === 'attack'); if (t) a.attack(t); else if (a.state !== 'follow') a.follow(5); } } return false; }, '');
        await m.killAll(E, 'Take <u>Club Elysium</u> from Saint\'s crew.');
        const s0 = at(ep, 1.2), saint = m.enemy(s0.x, s0.z, 'hale', 'rifle', { look: LOOK.saint, name: 'Saint', health: 420, accuracy: 0.55, guard: false });
        const g1 = at(ep, 1.6, -3), g2 = at(ep, 1.6, 3), bg = [m.enemy(g1.x, g1.z, 'hale', 'shotgun', { guard: false, health: 160 }), m.enemy(g2.x, g2.z, 'hale', 'smg', { guard: false, health: 160 })];
        G.hud.subtitle('SAINT', 'You bring dock rats to MY house, Vin?!', '#ff5a8a', 4);
        for (const e of [saint, ...bg]) e.attack(P);
        const b = m.blip(saint, 'target', 'Saint', false);
        await m.killAll([saint, ...bg], 'Kill <u>Saint Hale</u>.');
        m.unblip(b); m.clearFail(helper); S.flags.saintDead = true;
        m.cine(true);
        m.shot({ x: saint.x + ep.dir.x * 5, y: 1.4, z: saint.z + 3 }, { x: saint.x, y: 0.3, z: saint.z }, { fov: 40, to: { x: saint.x + ep.dir.x * 3.5, y: 2.2, z: saint.z + 2 }, dur: 6 });
        await m.line('VINCENT', 'Nothing personal, Marcus. Somebody had to take the fall.');
        m.cine(false);
        await m.goTo(at(mp, 3), { r: 4, text: 'Go to <b>Meridian Tower</b>. Lang is expecting the new management.' });
        if (P.inVehicle) P.leaveVehicle(true);
        const l0 = at(mp, 0.5), lang = m.ped({ x: l0.x, z: l0.z, yaw: mp.faceYaw, look: LOOK.lang, name: 'Lang', invincible: true });
        m.cine(true); const sp = at(mp, 3); P.teleport(sp.x, sp.z, mp.faceYaw + Math.PI); face(lang, P);
        await m.talk({ VINCENT: P, LANG: lang }, [
          ['LANG', 'Marcus is dead, then. He was becoming expensive.'],
          ['VINCENT', 'His streets are mine. His clubs, his warehouses, the docks through Petrov. And I have Danny\'s key.'],
          ['LANG', 'So you have my money and my secrets, and I have a mayor and a police chief. That sounds like the beginning of a partnership.'],
          ['VINCENT', 'Fifty-one percent. And my brother\'s name comes off every list you keep.'],
          ['LANG', 'Welcome to Port Valencia, Mr. Cross. I think you\'ll find it suits you.'],
        ]);
        await ending(m, 'power');
        m.reward(75000, 400);
      } });

    // ====== 9c · REDEMPTION
    def({ id: 'daylight', title: 'Daylight', sub: 'Midtown', onPass: () => { S.done.add('finale'); G.economy.unlockProperty('crossAuto', true); }, restart() { const p = at(POI.ledger, 10); G.player.teleport(p.x, p.z, POI.ledger.faceYaw + Math.PI); },
      async run(m) {
        const P = m.P, lp = POI.ledger, hg = POI.hangar;
        G.sky.setTime(5.2); G.sky.locked = true; G.sky.setWeather('cloudy', false, true); G.police.disabled = true;
        if (P.inVehicle) P.leaveVehicle(true);
        const o0 = at(lp, 1.5, 3), ok = m.ally(o0.x, o0.z, 'civ', 'pistol', { look: LOOK.okafor, name: 'Okafor', health: 500, accuracy: 0.6 });
        m.cine(true); const sp = at(lp, 3.4); P.teleport(sp.x, sp.z, lp.faceYaw + Math.PI); face(ok, P);
        await m.talk({ VINCENT: P, OKAFOR: ok }, [
          ['OKAFOR', 'Elena\'s inside with Danny and the key. Front page, the web, the wire services. Three minutes to push everything.'],
          ['OKAFOR', 'Brandt knows. He\'s sending everyone who owes him, and Hale is sending everyone else.'],
          ['VINCENT', 'Then for three minutes, nobody gets through that door.'],
          ['OKAFOR', 'Never thought I\'d say this to a Cross. Glad you\'re here.'],
        ]);
        m.cine(false); ok.stand('aim'); ok.holdPost = true;
        m.objective('Defend the <b>Valencia Ledger</b> until the story is out.'); m.timer(150, 'PUBLISHING');
        m.failIf(() => ok.dead, 'Detective Okafor was killed.'); m.failIf(() => dist2(P.x, P.z, lp.front.x, lp.front.z) > 80, 'You left the Ledger undefended.');
        let wave = 0; const units = [];
        const sp1 = [[lp.street.x + 150, lp.street.z, -Math.PI / 2], [lp.street.x - 150, lp.street.z, Math.PI / 2], [lp.street.x + 10, lp.street.z + 160, Math.PI], [lp.street.x - 10, lp.street.z + 160, Math.PI]];
        const waves = m.failIf(() => { const t = 150 - m.timeLeft(); const due = Math.floor(t / 26); if (due >= wave && wave < 6) { const s = sp1[wave % 4], cop = wave % 3 === 2; const u = gangCar(m, cop ? 'cruiser' : pick(['mesa', 'warden', 'calder']), s[0], s[1], s[2], cop ? 'police' : 'hale', wave > 2 ? ['smg', 'rifle', 'shotgun'] : ['pistol', 'smg', 'pistol'], cop ? 0xe8e8ec : 0x101014); if (cop) { u.v.siren = true; for (const c of u.crew) { c.faction = 'hale'; } } arriveAndDeploy(u, lp.street.x + rand(-14, 14), lp.street.z, 24); units.push(u); wave++; } for (const u of units) for (const c of u.crew) if (!c.dead && c.state === 'attack' && c.target === P && chance(G.dt * 0.1)) c.target = chance(0.35) ? ok : P; if (!ok.dead && ok.state !== 'attack') { let t = null, bd = 60; for (const u of units) for (const c of u.crew) if (!c.dead && !c.vehicle) { const d = dist2(c.x, c.z, ok.x, ok.z); if (d < bd) { bd = d; t = c; } } if (t) ok.attack(t); } return false; }, '');
        await m.until(() => m.timeLeft() <= 0);
        m.timer(null); m.fails.length = 0; void waves;
        G.hud.toast('THE STORY IS OUT', '"CITY FOR SALE" — The Valencia Ledger', '#7ad0ff', 5);
        await m.wait(2.5);
        G.hud.subtitle('OKAFOR', 'Lang just left the tower in a convoy. If she reaches Hangar Seven she\'s gone for good. Go!', '#5a9bff', 5);
        const mt = POI.meridian;
        const limo = m.driven('vesta', mt.street.x, mt.street.z, Math.PI / 2, { look: LOOK.lang, kind: 'suit', role: 'story', faction: 'hale', name: 'Lang', invincible: true, persist: true }, { color: 0x0c0c10 });
        limo.drv.ignoreTraffic = true; let gone = false; limo.drv.driveTo(hg.door.x, hg.door.z + 14, 25, () => { gone = true; });
        const esc = gangCar(m, 'warden', mt.street.x - 14, mt.street.z, Math.PI / 2, 'hale', ['smg', 'rifle']); esc.drv.ignoreTraffic = true; esc.drv.driveTo(hg.door.x + 10, hg.door.z + 20, 26, () => deploy(esc));
        m.failIf(() => { if (!esc.deployed && !esc.chasing && dist2(P.x, P.z, esc.v.x, esc.v.z) < 40) { esc.chasing = true; chase(m, esc); } return false; }, '');
        m.failIf(() => gone, 'Victoria Lang reached her jet.');
        const b = m.blip(limo.v, 'target', 'Lang', true);
        m.objective('Stop <u>Lang\'s car</u> before it reaches the airport. Wreck it — don\'t kill her.');
        await m.until(() => limo.v.health < limo.v.maxHealth * 0.3 || limo.v.dead || limo.v.inWater || limo.v.speed < 0.5 && limo.v.age > 12 && dist2(P.x, P.z, limo.v.x, limo.v.z) < 9 && limo.drv.stuckT > 0.5);
        m.fails.length = 0; limo.drv.halt(99999); m.unblip(b); limo.v.invincible = true; limo.v.burning = 0; limo.v.health = Math.max(limo.v.health, 120);
        const lang = limo.ped; lang.leaveVehicle(1); lang.stand('handsup');
        await m.goTo({ x: lang.x, z: lang.z }, { r: 5, text: 'Hold <u>Lang</u> for Okafor.', color: 0x5a9bff });
        if (P.inVehicle) P.leaveVehicle(true);
        m.cine(true); const yy = Math.atan2(lang.x - P.x, lang.z - P.z); P.teleport(lang.x - Math.sin(yy) * 2.5, lang.z - Math.cos(yy) * 2.5, yy); P.y = lang.y; face(lang, P);
        await m.talk({ VINCENT: P, LANG: lang }, [
          ['LANG', 'Name a number, Mr. Cross. Any number. I\'ve bought governors for less.'],
          ['VINCENT', 'You bought a city. Read the paper — it\'s being repossessed.'],
          ['LANG', 'They\'ll forget by the next election. They always do.'],
          ['VINCENT', 'Maybe. But you won\'t. Hands where the detective can see them.'],
        ], { idle: 'handsup' });
        await ending(m, 'redemption');
        m.reward(30000, 500);
      } });
  }
}

// Closing cinematics
async function ending(m, kind) {
  const P = m.P; if (!m.cineOn) m.cine(true);
  await m.fade(1, 1.2);
  G.police.clear(); G.sky.locked = true; P.ch.visible = false;
  if (G.audio) G.audio.setMusic('menu');
  if (kind === 'revenge') {
    G.sky.setTime(6.3); G.sky.setWeather('clear', true, true); P.teleport(1300, 1700, 0); P.ch.visible = false;
    await m.fade(0, 1.5);
    m.shot({ x: 1340, y: 26, z: 2230 }, { x: 1300, y: 20, z: 2040 }, { fov: 44, to: { x: 1400, y: 60, z: 2330 }, toLook: { x: 1000, y: 80, z: 1100 }, dur: 16, ease: false });
    await m.line('VINCENT', G.story.flags.saintDead ? 'Saint Hale died the way he lived. Certain he was owed something.' : 'They found Saint where I left him. Okafor got her arrest. I got to keep my hands the way they were.', { dur: 5.5 });
    await m.line('VINCENT', 'Lang kept her tower. Aldane kept his podium. The Harbor project broke ground in the spring.', { dur: 5.5 });
    await m.line('VINCENT', 'Danny and I took the Brigand over the Halloran at sunrise and didn\'t look in the mirror.', { dur: 5.5 });
    await m.line('VINCENT', 'I came back to bury the past. I buried one man. The city didn\'t even slow down.', { dur: 5.5 });
    G.menus.titleCard('REVENGE', 'An ending', true);
  } else if (kind === 'power') {
    G.sky.setTime(21.5); G.sky.setWeather('clear', true, true); P.teleport(860, 960, 0); P.ch.visible = false;
    await m.fade(0, 1.5);
    m.shot({ x: 700, y: 120, z: 1100 }, { x: 860, y: 180, z: 850 }, { fov: 40, to: { x: 780, y: 250, z: 960 }, toLook: { x: 600, y: 20, z: 1300 }, dur: 16, ease: false });
    await m.line('VINCENT', 'They gave me an office on the fortieth floor. You can see the Narrows from it, if you lean.', { dur: 5.5 });
    await m.line('VINCENT', 'Petrov has his docks. Lang has her mayor. I have everything Saint had, and a brother who won\'t pick up the phone.', { dur: 6 });
    await m.line('VINCENT', 'Rosa still pours my coffee. She doesn\'t sit down with me anymore.', { dur: 5 });
    await m.line('VINCENT', 'Dad used to say an engine doesn\'t care who turns the key. Turns out a city doesn\'t either.', { dur: 5.5 });
    G.menus.titleCard('POWER', 'An ending', true);
  } else {
    G.sky.setTime(7.4); G.sky.setWeather('clear', true, true); const g = POI.crossauto; P.teleport(g.front.x, g.front.z + 3, 0); P.ch.visible = false;
    await m.fade(0, 1.5);
    m.shot({ x: g.door.x + g.dir.x * 24 + 12, y: 3.2, z: g.door.z + g.dir.z * 24 }, { x: g.door.x, y: 4.2, z: g.door.z }, { fov: 40, to: { x: g.door.x + g.dir.x * 15 + 5, y: 2.2, z: g.door.z + g.dir.z * 15 }, dur: 16 });
    await m.line('NEWS', '"...Mayor Aldane resigned this morning. Chief Brandt and Meridian CEO Victoria Lang were arraigned on sixty-one counts..."', { dur: 6 });
    await m.line('VINCENT', G.story.flags.saintDead ? 'Saint didn\'t live to see the indictments. I don\'t think he\'d have read them anyway.' : 'Saint took a plea. Twenty years. He sends postcards. I don\'t answer.', { dur: 5.5 });
    await m.line('VINCENT', 'The city gave the garage back. Danny does the books. I do the engines. Rosa does the yelling.', { dur: 5.5 });
    await m.line('VINCENT', 'Port Valencia isn\'t clean. It\'s just a little harder to buy. Some mornings that\'s enough.', { dur: 5.5 });
    G.menus.titleCard('REDEMPTION', 'An ending', true);
  }
  await m.wait(3.6);
  G.menus.credit('Thank you for playing', 'STATE OF CORRUPTION');
  await m.wait(5);
  await m.fade(1, 1.2); G.menus.credit('', '');
  G.sky.locked = false; G.sky.setWeather('clear', true, false); G.sky.setTime(9); P.ch.visible = true;
  const rp = POI.rosa, sp = at(rp, 3); P.teleport(sp.x, sp.z, rp.faceYaw);
  m.cine(false); if (G.audio) G.audio.setMusic('off');
  await m.fade(0, 1.2);
  G.hud.notify('EPILOGUE', 'The story is over, but Port Valencia is still yours to roam. Every job, shop and property stays open.', 'info', 10);
}
