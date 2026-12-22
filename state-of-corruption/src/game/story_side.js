// SIDE STORIES. Two strands of four missions each, with their own people. Neither gates the ending.
//   SIDEWINDER · Dutch Rennick, three-time Ridgeline champion, now selling tyres in Eastbrook, and the co-driver who sold
//                him out in 1989. Pays money, and Dutch as a getaway driver for the heists.
//   LOW TIDE   · Dez Moreau, a former weatherman with a corruption podcast and forty thousand listeners, chasing the harbor
//                permits from the outside. Ends live on air from the roof of Narrows 88.3.
// Every spoken line is written as an upper-case speaker id followed by the text, both plain string literals.
import { G } from '../g.js';
import { POI } from '../world/map.js';
import { dist2, rand, fmtTime } from '../util.js';
import { sting, animOr } from './missions.js';
import { LOOK, cast as castStory, look as lookStory, at, face, inside, gangCar, pace, chase, arriveAndDeploy, escort, intoVehicle, roadNear, race, beat, stealth, waves, flipCar, viewfinder, viewfinderCount, scriptedCops, walkOff } from './storykit.js';
import { xcast, xlook, place, reach, scene, XLOOK } from './story_heists.js';
import { HX } from './interiors_heist.js';

// the strand's people (same look shape as LOOK in storykit.js)
const SLOOK = {
  dutch: { skin: 0xe8b890, hair: 0xd8d4cc, shirt: 0xf0f0e8, jacket: 0x1c3a7a, pants: 0x3a3a40, shoes: 0x2a1c14, sleeves: true, female: false, height: 1.03, bulk: 1.16, hat: 0x1c3a7a, hatStyle: 'cap', hairStyle: 'short', beard: 'moustache', jacketStyle: 'bomber', belly: 0.8, age: 1, glasses: 'shades', watch: 0xd8b040, eyes: 0x5a7a9a },
  whitcombe: { skin: 0xf4d4b8, hair: 0xe8e8e8, shirt: 0xf8f8f8, jacket: 0x2a3a5a, pants: 0xd8d0b8, shoes: 0x5a3a20, sleeves: true, female: false, height: 1.04, bulk: 0.94, hat: 0, hairStyle: 'slick', jacketStyle: 'suit', age: 1, watch: 0xd8d8d8, eyes: 0x5a7a9a, top: 'shirt' },
  dez: { skin: 0xc68a5c, hair: 0x2a1c10, shirt: 0xd86a28, jacket: 0x3a4a3a, pants: 0x2a2a30, shoes: 0xe8e8e8, sleeves: true, female: false, height: 0.99, bulk: 0.92, hat: 0, hairStyle: 'curly', beard: 'stubble', jacketStyle: 'jacket', glasses: 'clear', pack: 0x5a2a2a, eyes: 0x3a2414 },
  bernie: { skin: 0x5a3620, hair: 0x2a2a2a, shirt: 0xd8c8b0, jacket: 0x6a5a4a, pants: 0x2a2a30, shoes: 0x1c1410, sleeves: true, female: true, longHair: false, height: 0.96, bulk: 1.08, hat: 0, hairStyle: 'bun', glasses: 'clear', jacketStyle: 'cardigan', age: 1, lips: 0x6a2a2a, eyes: 0x2a1a10 },
  dee: { skin: 0x7a4a2c, hair: 0x9a9a98, shirt: 0xc83a6a, jacket: 0x5a2a4a, pants: 0x2a2a30, shoes: 0x2a1c14, sleeves: true, female: true, longHair: false, height: 0.95, bulk: 1.1, hat: 0, hairStyle: 'afro', jacketStyle: 'cardigan', glasses: 'clear', age: 1, lips: 0x8a2a3a, eyes: 0x2a1a10 },
};
const SNAMES = { dutch: 'Dutch', whitcombe: 'Whitcombe', dez: 'Dez', bernie: 'Bernie', dee: 'Dee' };
const scast = (m, id, x, z, yaw = 0, o = {}) => SLOOK[id] ? m.ped({ x, z, yaw, look: { ...SLOOK[id] }, name: SNAMES[id], invincible: true, ...o }) : xcast(m, id, x, z, yaw, o);

export function defineSide(S) {
  Object.assign(XLOOK, SLOOK); // so the heist crew board can cast Dutch too
  for (const k of Object.keys(SLOOK)) if (!LOOK[k]) LOOK[k] = SLOOK[k];
  defineSidewinder(S);
  defineLowTide(S);
}

// ====================================================================== SIDEWINDER
function defineSidewinder(S) {
  const add = (def, o) => S.addMission(def, o);
  const SHOP = place('rennick', 'RENNICK TIRE & LUBE', 15, 4, 'S'), VILLA = place('whitcombe', 'THE WHITCOMBE HOUSE', 5, 1, 'S');
  const backToShop = () => { const p = at(SHOP, 4); G.player.teleport(p.x, p.z, SHOP.faceYaw + Math.PI); };
  const DUTCH = (scene, greet, o = {}) => ({ poi: SHOP, glyph: 'D', color: 0xffb870, who: 'Dutch', fwd: 2.4, side: 2.6, look: 'dutch', scene, greet, ...o });
  // the Ridgeline Road hillclimb, as it was run in 1986
  const HILL = { start: { x: 1500, z: 390, yaw: Math.PI }, cps: [[1500, 200], [1500, 0], [1200, 0], [900, 0], [700, 0], [700, 200], [500, 200]] };

  // ---------------------------------------------------------------- 1 · RETREAD
  add({ id: 'sw_retread', title: 'Retread', sub: 'Eastbrook', act: 'Sidewinder · a side story', passNote: 'Dutch Rennick still holds the Ridgeline record. Just about.',
    onPass: () => S.after('sw_retread'), restart: backToShop,
    async run(m) {
      const P = m.P;
      if (P.inVehicle) P.leaveVehicle(true);
      G.sky.setTime(17.4); G.sky.locked = true;
      const car = m.vehicle('okami', SHOP.park.x, SHOP.park.z, SHOP.parkYaw, { color: 0xf0c828 }); car.locked = true;
      const d0 = at(SHOP, 1.2, 2.6), dutch = scast(m, 'dutch', d0.x, d0.z, SHOP.faceYaw, { anim: 'kneel' });
      // he is under the wheel arch of a yellow Okami, talking to it
      m.cine(true); m.mood('dawn');
      const sp = at(SHOP, 3.8, 0.4); m.put(P, sp.x, sp.z); face(P, dutch);
      m.shot({ x: car.x + SHOP.dir.x * 6 - SHOP.dir.z * 5, y: 1.2, z: car.z + SHOP.dir.z * 6 + SHOP.dir.x * 5 }, { x: dutch.x, y: 0.9, z: dutch.z }, { dur: 6, fov: 36, sway: 0.4, light: dutch });
      await m.say('DUTCH', 'Come on, sweetheart. Come on. You did it for me in eighty-six, you can do it for an old man with a bad back.', { ch: dutch.ch });
      m.pose(dutch, 'idle'); face(dutch, P);
      await m.talk({ VINCENT: P, DUTCH: dutch }, [
        ['DUTCH', 'You\'re the one. Kessler\'s been crying about you all over Eastbrook. The man who brakes once.', { shot: 'cu', gest: 'point' }],
        ['VINCENT', 'Who are you?', { shot: 'cu' }],
        ['DUTCH', 'Dutch Rennick! Three-time Ridgeline champion! Eighty-four, eighty-six, and very nearly eighty-nine.', { shot: 'cu', gest: 'wave', expr: 'smile' }],
        ['VINCENT', 'Very nearly.', { shot: 'cu' }],
        ['DUTCH', 'We\'ll come to that. Meridian is paving the Ridgeline Road in a month. Houses for people who think a hill is a view. I want one more run up it before they do.', { shot: 'ots' }],
        ['VINCENT', 'So run it.', { shot: 'cu' }],
        ['DUTCH', 'Cataracts, Hotshoe. Both eyes. I can see the road fine, I just can\'t see which one of it is real.', { shot: 'cu', gest: 'shrug' }],
        ['DUTCH', 'You drive, I call the notes. One minute and four seconds is the record. My record. Beat it and I\'ll fit you four tyres for free. Miss it and I\'ll fit you four tyres for slightly more.', { shot: 'two', expr: 'smile' }],
      ]);
      m.cine(false); m.mood(null);
      car.locked = false; dutch.invincible = true;
      await m.enterVehicle(car, 'Get in the yellow <b>Okami</b>. Dutch is riding with you.');
      dutch.enterVehicle(car, 1);
      m.chatter([2, [['DUTCH', 'The start\'s at the top of Kessler Street, where the old gas station was. It\'s a frozen yoghurt place now. Everything is a frozen yoghurt place now.'], ['VINCENT', 'Do you always talk this much?'], ['DUTCH', 'In a car? Hotshoe, I am a co-driver at heart. Talking is the job. Driving is the hobby.']]]);
      await reach(m, HILL.start, { r: 12, text: 'Drive to the <b>start line</b> on Kessler Street.', vehicle: car, as: 'arrive' });
      m.stopChatter();
      let t0 = null; const go = m.failIf(() => { if (t0 === null && !P.controlLocked && !m.cineOn && m.data.racing) t0 = G.time; return false; }, ''); m.data.racing = false;
      const r = await race(m, car, { name: 'THE RIDGELINE CLIMB', start: HILL.start, cps: HILL.cps, rivals: [],
        intro: async () => { m.data.racing = true; await scene(m, async () => { m.carShot(car, 'passenger', { dur: 6 }); await m.say('DUTCH', 'Clock starts on green. Listen to me and not your instincts. Your instincts have never been up this hill.', { ch: dutch.ch }); }); },
        onCp: (i) => {
          if (i === 0) m.banter([['DUTCH', 'Left four into the climb. Don\'t lift! Don\'t you dare lift!']]);
          else if (i === 1) {
            // over the crest, the story he has told a thousand times
            scene(m, async () => {
              m.carShot(car, 'chase', { dur: 4 });
              await m.say('DUTCH', 'Crest! Light on the wheel! This is where it happened, eighty-nine. Last stage, two seconds up on the field.', { ch: dutch.ch });
              m.carShot(car, 'passenger', { dur: 6 });
              await m.say('DUTCH', 'My co-driver calls right four, flat. It\'s not a four. It tightens. He knew it tightened. We went into the trees and I came out with a pin in my hip.', { ch: dutch.ch });
              await m.say('VINCENT', 'He made a mistake.');
              await m.say('DUTCH', 'Lyle Whitcombe never made a mistake in his life, Hotshoe. He made a deal.', { ch: dutch.ch });
            }, { fast: true });
          } else if (i === 3) m.banter([['DUTCH', 'Long right, keep it on the paint, the paint is your friend, the gravel is your ex-wife!']]);
          else if (i === 5) m.banter([['DUTCH', 'Last one! Square left, handbrake, now, now, now!']]);
        } });
      const t = G.time - (t0 ?? G.time); void r; m.clearFail(go);
      m.fails.length = 0;
      const beat1 = t < 64;
      await scene(m, async () => {
        m.carShot(car, 'windscreen', { dur: 8 });
        G.hud.bigMessage(fmtTime(t), beat1 ? 'A NEW RECORD' : 'THE RECORD STANDS · 1:04', beat1 ? '#9fe38a' : '#ffd23d', 4);
        if (beat1) { await m.say('DUTCH', 'Under! Hotshoe, we\'re under! Do you know what you just did to me?', { ch: dutch.ch }); await m.say('VINCENT', 'Broke your record.'); await m.say('DUTCH', 'You gave me a reason to get a new one.', { ch: dutch.ch, expr: 'smile' }); }
        else { await m.say('DUTCH', 'Ha! Still mine. Still mine, after forty years. You were close. You were so close I could smell it.', { ch: dutch.ch }); await m.say('VINCENT', 'What does it smell like?'); await m.say('DUTCH', 'Clutch.', { ch: dutch.ch, expr: 'smile' }); }
      }, { stop: true });
      S.flags.swRecord = beat1;
      m.reward(beat1 ? 4000 : 2000, 40);
    } }, { requires: ['halloran'], giver: DUTCH('flat on his back under a yellow Okami, talking to it', [['DUTCH', 'You! The man who brakes once. Come here, I want to look at your hands.']], { anim: 'kneel' }) });

  // ---------------------------------------------------------------- 2 · PINK SLIPS (rings you while you drive)
  add({ id: 'sw_slips', title: 'Pink Slips', sub: 'Midtown', act: 'Sidewinder · a side story', passNote: 'Dutch still owns his shop. Kessler owns a bus pass.',
    onPass: () => S.after('sw_slips'), restart: backToShop,
    async run(m, opts) {
      const P = m.P;
      G.sky.setTime(22.4); G.sky.locked = true;
      if (opts.byPhone) await m.phone('DUTCH', [['DUTCH', 'Hotshoe. Hypothetically. If a man had bet his tyre shop on a race tonight, against a little boy called Kessler.'], ['VINCENT', 'What did you do, Dutch?'], ['DUTCH', 'He said you got lucky on the bridge. I said you could beat him backwards. He said put it in writing. I put it in writing.'], ['DUTCH', 'Crosstown and Valencia, midnight. Please come. I can\'t sell tyres out of a bus shelter.']]);
      else {
        if (P.inVehicle) P.leaveVehicle(true);
        m.cine(true); const d0 = at(SHOP, 1.2, -2), dutch = scast(m, 'dutch', d0.x, d0.z, SHOP.faceYaw, { anim: 'phone' }), sp = at(SHOP, 3.6, -0.4); m.put(P, sp.x, sp.z); face(P, dutch); face(dutch, P);
        await m.talk({ VINCENT: P, DUTCH: dutch }, [
          ['DUTCH', 'Hotshoe. Hypothetically. If a man had bet his tyre shop on a race tonight, against a little boy called Kessler.', { shot: 'two' }],
          ['VINCENT', 'What did you do, Dutch?', { shot: 'cu' }],
          ['DUTCH', 'He said you got lucky on the bridge. I said you could beat him backwards. He said put it in writing. I put it in writing.', { shot: 'cu', gest: 'shrug' }],
          ['DUTCH', 'Crosstown and Valencia, midnight. Please come. I can\'t sell tyres out of a bus shelter.', { shot: 'ecu', gest: '' }],
        ]);
        m.cine(false); walkOff(m, dutch, SHOP);
      }
      const st = { x: 900, z: 1200, yaw: Math.PI / 2 };
      const car = m.vehicle('tempest', st.x - 40, st.z - 6, Math.PI / 2, { color: 0xf0c828 }); car.locked = true;
      m.chatter([3, [['DUTCH', 'I brought you a car. Don\'t ask whose. It\'s fast and the owner is asleep.', { fx: 'phone' }]]]);
      await reach(m, { x: st.x - 40, z: st.z - 2 }, { r: 12, text: 'Meet Dutch at <b>Crosstown and Valencia</b>.', as: 'meet' });
      m.stopChatter(); if (P.inVehicle) P.leaveVehicle(true);
      const kes = castStory(m, 'kessler', st.x - 34, st.z - 9, -Math.PI / 2, { anim: animOr('arms', 'idle') }), dutch = scast(m, 'dutch', st.x - 37, st.z - 9.6, Math.PI / 2);
      await scene(m, async () => {
        m.put(P, st.x - 40, st.z - 9.8, Math.PI / 2); face(kes, P); face(dutch, kes);
        m.stage({ VINCENT: P, KESSLER: kes, DUTCH: dutch });
        await m.d('KESSLER', 'Grandpa brought grandpa. Cute.', { shot: 'cu', to: 'VINCENT' });
        if (S.flags.raceWon) await m.d('VINCENT', 'You still owe Saint a car wash.', { shot: 'cu', to: 'KESSLER' });
        else await m.d('VINCENT', 'You won the bridge. Enjoy it. It was a long time ago.', { shot: 'cu', to: 'KESSLER' });
        await m.d('KESSLER', 'I drive for Mister Whitcombe now. He pays better, and he doesn\'t talk during races.', { shot: 'ots', to: 'VINCENT' });
        await m.d('DUTCH', 'Whitcombe. Of course it\'s Whitcombe. Forty years, and the man still can\'t do his own driving.', { shot: 'cu', to: 'KESSLER', expr: 'angry' });
        await m.d('KESSLER', 'Pink slips. His shop, my car. Try to keep up, old man.', { shot: 'cu', to: 'DUTCH', gest: 'point' });
        m.unstage();
      }, { stop: true });
      walkOff(m, kes); car.locked = false;
      await m.enterVehicle(car, 'Get in the <b>Tempest</b>.');
      dutch.enterVehicle(car, 1); m.policeOff();
      const cps = [[1100, 1200], [1300, 1200], [1300, 900], [1000, 900], [700, 900], [700, 1200], [400, 1200]];
      let flipped = false, raceRivals = [];
      const r = await race(m, car, { name: 'PINK SLIPS', start: st, cps, intro: async (rs) => { raceRivals = rs; },
        rivals: [{ type: 'vireo', color: 0xc83a32, speed: 35, ped: { look: lookStory('kessler'), name: 'Kessler' } }, { type: 'tempest', color: 0x2a2a30, speed: 31 }, { type: 'brigand', color: 0x3a6a4a, speed: 30 }],
        onCp: (i, place) => {
          if (i === 1) m.banter([['DUTCH', 'He\'s in the red one! Watch his mirrors, he moves in the braking zone, it\'s his only trick!']]);
          else if (i === 2) {
            if (!flipped) { flipped = true; scene(m, async () => {
              const rv = raceRivals[2] || raceRivals[1]; if (!rv || rv.v.removed) return;
              m.shot({ x: rv.v.x + 9, y: 1.6, z: rv.v.z + 8 }, { x: rv.v.x, y: 1, z: rv.v.z }, { lookEnt: rv.v, lookH: 0.9, dur: 4, fov: 36, sway: 0.8, light: null });
              await m.wait(0.6); flipCar(m, rv.v, { up: 7.5, push: 6, side: 1 });
              await m.say('DUTCH', 'He put the green one into the kerb! On purpose! That\'s not racing, that\'s a crime!', { fx: 'phone' });
              m.carShot(car, 'passenger', { dur: 4 });
              await m.say('VINCENT', 'We\'re all criminals here, Dutch.');
            }, { fast: true }); }
          } else if (i === 4) m.banter(place === 1 ? [['DUTCH', 'You\'re ahead! You\'re ahead and he knows it, I can see his little face in his mirror!']] : [['DUTCH', 'Inside line at the next one, Hotshoe! He always leaves the inside!']]);
        } });
      m.fails.length = 0;
      if (r.place !== 1) m.fail('Kessler won. Dutch\'s shop goes with him.');
      // the pink slip, and the man who paid for Kessler
      if (P.inVehicle) P.leaveVehicle(true);
      const fin = { x: 400, z: 1200 }, wc = m.vehicle('vesta', fin.x + 8, fin.z + 6, -Math.PI / 2, { color: 0xf0ece4 }); wc.locked = true;
      const whit = scast(m, 'whitcombe', fin.x + 5, fin.z + 8.6, Math.PI);
      const kes2 = castStory(m, 'kessler', fin.x + 2, fin.z + 8, Math.PI);
      await scene(m, async () => {
        m.put(P, fin.x + 1, fin.z + 4.4, 0); if (dutch.vehicle) dutch.leaveVehicle(1); m.put(dutch, fin.x + 3.4, fin.z + 4.2, 0); face(whit, dutch); face(dutch, whit);
        m.stage({ VINCENT: P, DUTCH: dutch, WHITCOMBE: whit, KESSLER: kes2 });
        await m.d('KESSLER', 'Here. It\'s a stupid car anyway.', { shot: 'cu', to: 'VINCENT', gest: '' });
        await m.d('WHITCOMBE', 'Dutch. You look well. For a man who sells tyres.', { shot: 'cu', to: 'DUTCH', expr: 'smile' });
        await m.d('DUTCH', 'Lyle. You look like a man who\'s never had to.', { shot: 'cu', to: 'WHITCOMBE', expr: 'angry' });
        await m.d('WHITCOMBE', 'Who\'s your driver? He corners like somebody\'s chasing him.', { shot: 'ots', to: 'DUTCH' });
        await m.d('VINCENT', 'Somebody usually is.', { shot: 'cu', to: 'WHITCOMBE' });
        await m.d('WHITCOMBE', 'How lovely. Dutch, the Invitational is on the twelfth. One last run up the Ridgeline before we pave it. Bring your boy. Bring your car, if you can find it.', { shot: 'cu', to: 'DUTCH' });
        await m.d('DUTCH', 'My car is in your garage, Lyle.', { shot: 'ecu', to: 'WHITCOMBE', gest: '' });
        await m.d('WHITCOMBE', 'Then I suppose you\'ll be walking.', { shot: 'cu', to: 'DUTCH', expr: 'smile' });
        m.unstage();
      }, { stop: true });
      m.reward(7500, 60); m.passNote = 'Kessler\'s Vireo, by the pink slip. Whitcombe has the championship car.';
    } }, { requires: ['sw_retread'], giver: DUTCH('pacing in front of his shop on the phone, swearing in Dutch', [['DUTCH', 'Hotshoe. Don\'t be angry. Be fast first, then angry.']], { anim: 'phone' }) });

  // ---------------------------------------------------------------- 3 · REPOSSESSION
  add({ id: 'sw_repo', title: 'Repossession', sub: 'Vista Heights', act: 'Sidewinder · a side story', passNote: 'The \'89 car is back in Eastbrook, under a tarp and a very old man.',
    onPass: () => S.after('sw_repo'), restart: backToShop,
    async run(m) {
      const P = m.P, T = G.interiors.T.collection, X = T.x0, Z = T.z0;
      if (P.inVehicle) P.leaveVehicle(true);
      G.sky.setTime(1.4); G.sky.locked = true;
      // Dutch in the back of the shop with the only photograph he kept
      const d0 = at(SHOP, 1.0, 2.2), dutch = scast(m, 'dutch', d0.x, d0.z, SHOP.faceYaw, { anim: 'idle' });
      await scene(m, async () => {
        const sp = at(SHOP, 3.4, 0.6); m.put(P, sp.x, sp.z); face(P, dutch); face(dutch, P); dutch.ch.weapon = 'phone';
        await m.talk({ VINCENT: P, DUTCH: dutch }, [
          ['DUTCH', 'Nineteen eighty-nine. The Comet. Tempest Group B, four hundred horsepower and no seatbelts worth the name.', { shot: 'cu' }],
          ['DUTCH', 'When I went bankrupt, the bank sold her at auction. Lyle bought her for the price of a dinner. He keeps her under his house with the other trophies.', { shot: 'ots', expr: 'sad' }],
          ['VINCENT', 'You want me to steal your own car.', { shot: 'cu' }],
          ['DUTCH', 'I want you to return it. To the right address.', { shot: 'ecu', gest: '', expr: 'smile' }],
        ]);
        dutch.ch.weapon = 'none';
      }, { stop: true });
      walkOff(m, dutch, SHOP);
      await reach(m, at(VILLA, 14), { r: 10, text: 'Drive up to the <b>Whitcombe house</b> in Vista Heights.', as: 'arrive' });
      if (P.inVehicle) P.leaveVehicle(true);
      // the garage door, a keypad, and a man with a torch
      const g1 = m.enemy(at(VILLA, 2, -6).x, at(VILLA, 2, -6).z, 'hale', 'pistol', { kind: 'suit', name: 'Security', hostile: false, guard: false });
      const sn = stealth(m, [{ ped: g1, route: [at(VILLA, 2, -6), at(VILLA, 2, 8)] }], { range: 12, half: 0.6, onSpotted: () => m.radio('GUARD', 'Intruder at the garage! Front of the house!', null) });
      const seen = m.failIf(() => sn.spotted, 'Whitcombe\'s security saw you. The car will be gone by morning.');
      await reach(m, at(VILLA, 1.2, 3.5), { r: 2.4, text: 'Sneak to the <b>garage door</b>.', onFoot: true, as: 'door' });
      m.clearFail(seen); sn.stop();
      // inside the collection
      await m.fade(1, 0.4);
      const I = G.interiors.enter('collection', VILLA, true); m.onCleanup(() => { if (P.interior && P.interior.id === 'collection') G.interiors.leave(true); });
      const cars = T.spots.cars, types = ['vesta', 'vireo', 'brigand', 'tempest', 'calder'], cols = [0x1c2a4a, 0xc83a32, 0x101014, 0xf0c828, 0x3a6a4a];
      for (let i = 0; i < cars.length; i++) { const v = m.vehicle(types[i], cars[i].x, cars[i].z, cars[i].yaw, { color: cols[i] }); v.locked = true; }
      const comet = cars[3];
      m.put(P, X + 15, Z + 15.4, Math.PI); await m.fade(0, 0.5);
      await reach(m, { x: comet.x + 1.6, z: comet.z + 3.2 }, { r: 2.4, text: 'Find the <b>Comet</b>.', onFoot: true, as: 'item' });
      await scene(m, async () => {
        const v = G.vehicles.list.find((q) => q.type === 'tempest' && Math.abs(q.x - comet.x) < 1);
        m.shot({ x: comet.x - 4, y: 0.6, z: comet.z + 5 }, { x: comet.x, y: 0.8, z: comet.z }, { to: { x: comet.x - 3, y: 1.4, z: comet.z + 4 }, dur: 6, fov: 34, sway: 0.3, light: null });
        if (G.audio) G.audio.play('whoosh', 0.6);
        await m.say('VINCENT', 'Hello, Comet.');
        m.shot({ x: X + 15, y: 4.6, z: Z + 16 }, { x: X + 15, y: 4.4, z: Z + 2 }, { dur: 5, fov: 30, sway: 0.2, light: null });
        await m.say('WHITCOMBE', 'Good evening. You\'re on camera, which I\'m sure you know, and the police are on their way, which I\'m sure you expected.', { fx: 'phone' });
        await m.say('WHITCOMBE', 'Tell Dutch that car is the only thing he ever won that he couldn\'t lose. Except, of course, he did.', { fx: 'phone' });
        m.frame('cu', P, null, { dur: 4 });
        await m.say('VINCENT', 'He says hello, Lyle.');
        void v;
      });
      HX.alarmTick('garage', true, 0.1); m.onLate((dt) => HX.alarmTick('garage', true, dt)); m.onCleanup(() => HX.alarmOff('garage'));
      for (const [x, z, w] of [[2, 15, 'pistol'], [28, 15, 'smg'], [15, 17, 'pistol']]) { const e = m.enemy(X + x, Z + z, 'hale', w, { kind: 'suit', name: 'Security', guard: false }); e.attack(P); }
      await m.killAll(G.peds.list.filter((p) => p.hostile && !p.dead && p.x > X - 5 && p.x < X + 40), 'Whitcombe\'s security is coming through the door. <u>Deal with them</u>.');
      await m.fade(1, 0.4);
      G.interiors.leave(true, true); HX.alarmOff('garage');
      for (const v of G.vehicles.list.slice()) if (v.x > X - 5 && v.x < X + 40 && v.z > Z - 5 && v.z < Z + 25) G.vehicles.removeVehicle(v);
      const comet2 = m.vehicle('tempest', VILLA.park.x, VILLA.park.z, VILLA.parkYaw, { color: 0xf0c828, parked: false }); comet2.maxHealth *= 1.3; comet2.health = comet2.maxHealth;
      P.teleport(comet2.x + 2, comet2.z, comet2.yaw); P.enterVehicle(comet2, true);
      await m.fade(0, 0.5);
      G.police.setLevel(2); G.police.lastSeen.x = P.x; G.police.lastSeen.z = P.z;
      const u = gangCar(m, 'mesa', VILLA.street.x - 120, VILLA.street.z, Math.PI / 2, 'hale', ['smg', 'pistol']); chase(m, u); m.later(1.5, () => m.cutaway(u.v, { dur: 2.4 }));
      m.failIf(() => comet2.dead || comet2.exploded || comet2.inWater, 'The Comet is wrecked. Dutch will never speak to you again.');
      m.chatter([4, [['VINCENT', 'Dutch. I have her.'], ['DUTCH', 'Is she all right? Is she in one piece? Don\'t tell me. Tell me. Don\'t tell me.', { fx: 'phone' }], ['VINCENT', 'She pulls left.'], ['DUTCH', 'She always pulled left! She\'s fine! Oh, she\'s fine!', { fx: 'phone' }]]]);
      await m.loseWanted('Lose the <b>cops</b>. Don\'t scratch the Comet.');
      await reach(m, SHOP.park, { r: 7, text: 'Bring the Comet home to <b>Rennick Tire & Lube</b>.', vehicle: comet2, stop: true, as: 'arrive' });
      m.stopChatter(); m.fails.length = 0;
      P.leaveVehicle(true); comet2.locked = true;
      const dutch2 = scast(m, 'dutch', at(SHOP, 1.4, 0).x, at(SHOP, 1.4, 0).z, SHOP.faceYaw);
      await scene(m, async () => {
        const sp = at(SHOP, 3.2, -1.6); m.put(P, sp.x, sp.z); face(P, dutch2);
        m.walk(dutch2, comet2.x + 1.6, comet2.z, { wait: false }); m.shot({ x: comet2.x + 6, y: 1.2, z: comet2.z - 4 }, { x: comet2.x, y: 1.0, z: comet2.z }, { lookEnt: dutch2, lookH: 1.5, dur: 7, fov: 32, sway: 0.4, light: dutch2 });
        await m.say('DUTCH', 'Thirty-seven years. Look at her. She hasn\'t aged a day, and I\'ve aged all of them.', { ch: dutch2.ch, expr: 'sad' });
        m.frame('cu', dutch2, P, { dur: 5 });
        await m.say('DUTCH', 'The Invitational. The twelfth. You and me and the Comet, up the Ridgeline, with Lyle Whitcombe in the other car.', { ch: dutch2.ch });
        await m.say('VINCENT', 'And you call the notes.');
        await m.say('DUTCH', 'Hotshoe. I\'ve been calling them in my sleep for thirty-seven years.', { ch: dutch2.ch, expr: 'smile' });
      }, { stop: true });
      m.reward(5000, 70);
    } }, { requires: ['sw_slips'], giver: DUTCH('polishing a photograph frame with his sleeve on the shop step', [['DUTCH', 'Hotshoe. Ever stolen anything that was already yours?']], { anim: 'idle' }) });

  // ---------------------------------------------------------------- 4 · THE LAST RUN (finale)
  add({ id: 'sw_final', title: 'The Last Run', sub: 'Ridgeline Road', act: 'Sidewinder · a side story', passNote: 'The Comet is yours to drive. Dutch will drive for your crew.',
    onPass: () => { S.flags.dutchCrew = true; S.after('sw_final'); try { G.economy.garage.push({ type: 'tempest', color: 0xf0c828, name: 'The Comet', cls: 'Sports', bought: true }); } catch (e) { /* garage optional */ } },
    restart: backToShop,
    async run(m) {
      const P = m.P, st = { x: 1500, z: 390, yaw: Math.PI };
      if (P.inVehicle) P.leaveVehicle(true);
      G.sky.setTime(6.1); G.sky.locked = true; G.sky.setWeather('clear', true, true);
      const comet = m.vehicle('tempest', st.x - 2, st.z, st.yaw, { color: 0xf0c828, parked: false }); comet.maxHealth *= 1.3; comet.health = comet.maxHealth;
      const dutch = scast(m, 'dutch', st.x - 5, st.z + 4, 0), whit = scast(m, 'whitcombe', st.x + 6, st.z + 5, -2.4), kes = castStory(m, 'kessler', st.x + 7.6, st.z + 3.6, -2.2);
      await reach(m, { x: st.x, z: st.z + 20 }, { r: 12, text: 'The Ridgeline Invitational. Meet Dutch at the <b>start line</b> at dawn.', as: 'meet' });
      if (P.inVehicle) P.leaveVehicle(true);
      // ---- cutscene 1: the start line
      await scene(m, async () => {
        m.put(P, st.x - 2, st.z + 5.4, Math.PI); m.put(dutch, st.x - 0.4, st.z + 5.2, Math.PI / 2); m.put(whit, st.x + 2.6, st.z + 5.4, -Math.PI / 2); m.put(kes, st.x + 4.2, st.z + 4.6, -Math.PI / 2);
        m.establish({ x: st.x, z: st.z }, { r: 30, h: 12, r1: 12, h1: 2.6, dur: 5 });
        await m.wait(2.2);
        m.stage({ VINCENT: P, DUTCH: dutch, WHITCOMBE: whit, KESSLER: kes });
        await m.d('WHITCOMBE', 'The Comet. Well. Somebody\'s been busy. I had the insurance people out, Dutch. Very upsetting for them.', { shot: 'cu', to: 'DUTCH' });
        await m.d('DUTCH', 'You could have given her back, Lyle. Any day in thirty-seven years.', { shot: 'cu', to: 'WHITCOMBE' });
        await m.d('WHITCOMBE', 'And lose the only thing that makes you interesting? I was doing you a favour.', { shot: 'ots', to: 'DUTCH', expr: 'smile' });
        await m.d('VINCENT', 'He called a four that tightened. On purpose.', { shot: 'cu', to: 'WHITCOMBE' });
        await m.d('WHITCOMBE', 'Did he tell you that? He tells it beautifully. He leaves out the part where the other team paid me more than he ever did.', { shot: 'cu', to: 'VINCENT' });
        await m.d('VINCENT', 'He didn\'t leave it out. He called it a deal.', { shot: 'ecu', to: 'WHITCOMBE', gest: '' });
        await m.d('KESSLER', 'Are we racing or are we doing feelings?', { shot: 'cu', to: 'WHITCOMBE', gest: 'shrug' });
        await m.d('WHITCOMBE', 'Racing, Kessler. I\'ll call the notes. I\'ve always been good at the notes.', { shot: 'cu', to: 'DUTCH', expr: 'smile' });
        m.unstage();
      }, { stop: true });
      walkOff(m, whit); walkOff(m, kes);
      comet.locked = false;
      await m.enterVehicle(comet, 'Get in the <b>Comet</b>.');
      dutch.enterVehicle(comet, 1); m.policeOff();
      const cps = [[1500, 200], [1500, 0], [1200, 0], [900, 0], [700, 0], [600, 0], [600, 200], [400, 200]];
      let crashBeat = false;
      const r = await race(m, comet, { name: 'THE RIDGELINE INVITATIONAL', start: st, cps,
        rivals: [{ type: 'vireo', color: 0xf0ece4, speed: 37, ped: { look: lookStory('kessler'), name: 'Kessler' } }, { type: 'tempest', color: 0x1c2a4a, speed: 32 }],
        intro: async () => { await scene(m, async () => { m.carShot(comet, 'passenger', { dur: 5 }); await m.say('DUTCH', 'Thirty-seven years I\'ve been sitting in the wrong seat for this. Drive, Hotshoe. I\'ll tell you where the road goes.', { ch: dutch.ch }); }); },
        onCp: (i) => {
          if (i === 0) m.banter([['DUTCH', 'Left four, don\'t lift! Kessler will brake, he always brakes, he\'s scared of hills!']]);
          // ---- cutscene 2: the crest, and Kessler's elbow
          else if (i === 2 && !crashBeat) { crashBeat = true; scene(m, async () => {
            m.carShot(comet, 'chase', { dur: 4 });
            G.cam.shake(0.5); if (G.audio) G.audio.play('bump', 1);
            await m.say('WHITCOMBE', 'Put him in the trees, Kessler. It\'s tradition.', { fx: 'radio' });
            m.carShot(comet, 'passenger', { dur: 5 });
            await m.say('DUTCH', 'He\'s on the radio! The snake is on the open channel! Lyle! I can hear you, Lyle!', { ch: dutch.ch, expr: 'angry' });
            await m.say('VINCENT', 'Let him talk. Talking is all he\'s got.');
          }, { fast: true }); }
          else if (i === 4) m.banter([['DUTCH', 'Long right onto the plateau. Keep her on the paint. The paint is your friend.']]);
          // ---- the corner from eighty-nine
          else if (i === 5) scene(m, async () => {
            m.carShot(comet, 'passenger', { dur: 5 });
            await m.say('DUTCH', 'Right four, flat.', { ch: dutch.ch, dur: 1.8 });
            m.carShot(comet, 'driver', { dur: 4 });
            await m.say('DUTCH', 'No. No. It tightens. It tightens, Hotshoe. Brake once.', { ch: dutch.ch });
            await m.say('VINCENT', 'I only ever brake once.');
          }, { fast: true });
        } });
      m.fails.length = 0;
      const won = r.place === 1;
      // ---- cutscene 3: the finish
      if (P.inVehicle) P.leaveVehicle(true); if (dutch.vehicle) dutch.leaveVehicle(1);
      const fin = { x: 400, z: 200 }, wc = scast(m, 'whitcombe', fin.x + 5, fin.z + 4, -2.6);
      await scene(m, async () => {
        m.put(P, fin.x + 0.4, fin.z + 3.2, 1.2); m.put(dutch, fin.x + 2, fin.z + 4.2, 1.6); face(wc, dutch); face(dutch, wc);
        m.stage({ VINCENT: P, DUTCH: dutch, WHITCOMBE: wc });
        if (won) {
          G.hud.bigMessage('FIRST', 'The Ridgeline Invitational', '#9fe38a', 3.5); sting('rise');
          await m.d('DUTCH', 'It tightens, Lyle. It always tightened. You knew. You always knew.', { shot: 'cu', to: 'WHITCOMBE' });
          await m.d('WHITCOMBE', 'It\'s a road, Dutch. Next month it\'s a cul-de-sac. Nobody will remember who won anything on it.', { shot: 'cu', to: 'DUTCH' });
          await m.d('DUTCH', 'I will. That was always the trouble with you, Lyle. You thought winning was for other people.', { shot: 'ecu', to: 'WHITCOMBE', gest: '' });
        } else {
          G.hud.bigMessage(['', '', 'SECOND', 'THIRD'][r.place] || 'FINISHED', 'The Ridgeline Invitational', '#ffd23d', 3.5); sting('warm');
          await m.d('WHITCOMBE', 'Second. Again. You Rennicks are very consistent.', { shot: 'cu', to: 'DUTCH', expr: 'smile' });
          await m.d('DUTCH', 'We made the corner, Lyle. Thirty-seven years, and we made the corner. You can keep the rest.', { shot: 'cu', to: 'WHITCOMBE' });
        }
        await m.d('DUTCH', 'Hotshoe. The Comet\'s yours. I can\'t see well enough to deserve her.', { shot: 'cu', to: 'VINCENT', expr: 'sad' });
        await m.d('VINCENT', 'Keep her in the shop. I\'ll come and drive her when I need to remember which way the road goes.', { shot: 'cu', to: 'DUTCH' });
        await m.d('DUTCH', 'And if you ever need a getaway driver who can\'t see but can hear a gearbox lie, you call me. Half price. Family rate.', { shot: 'two', to: 'VINCENT', expr: 'smile' });
        m.unstage();
      }, { stop: true });
      m.reward(won ? 15000 : 8000, 100);
    } }, { requires: ['sw_repo'], giver: DUTCH('sitting on the bonnet of the Comet in the dark, drinking coffee from a thermos', [['DUTCH', 'Can\'t sleep. Neither can she. Shall we go and wake up a hill?']], { anim: 'sit', schedule: 'dawn' }) });
}

// ====================================================================== LOW TIDE
function defineLowTide(S) {
  const add = (def, o) => S.addMission(def, o);
  const STUDIO = place('lowtide', 'NARROWS 88.3', 7, 15, 'N');
  const backToStudio = () => { const p = at(STUDIO, 4); G.player.teleport(p.x, p.z, STUDIO.faceYaw + Math.PI); };
  const DEZ = (scene, greet, o = {}) => ({ poi: STUDIO, glyph: 'Z', color: 0x78e0c8, who: 'Dez', fwd: 2.4, side: 2.2, look: 'dez', scene, greet, ...o });

  // ---------------------------------------------------------------- 1 · DEEP BACKGROUND
  add({ id: 'lt_source', title: 'Deep Background', sub: 'The Narrows', act: 'Low Tide · a side story', passNote: 'Bernadette Oyelaran is somewhere safe. Dez has an episode.',
    onPass: () => S.after('lt_source'), restart: backToStudio,
    async run(m) {
      const P = m.P, cb = POI.cabco;
      if (P.inVehicle) P.leaveVehicle(true);
      G.sky.setTime(21.2); G.sky.locked = true;
      const d0 = at(STUDIO, 1.2, 2), dez = scast(m, 'dez', d0.x, d0.z, STUDIO.faceYaw, { anim: 'talk' });
      await scene(m, async () => {
        const sp = at(STUDIO, 3.6, 0.8); m.put(P, sp.x, sp.z); face(P, dez); face(dez, P); dez.ch.weapon = 'phone';
        m.stage({ VINCENT: P, DEZ: dez });
        await m.d('DEZ', 'This is Low Tide, the podcast about what washes up in Port Valencia, and I\'m standing next to a man who has been in four gunfights this month. Sir, how does that feel?', { shot: 'cu', to: 'VINCENT' });
        await m.d('VINCENT', 'Turn it off.', { shot: 'cu', to: 'DEZ' });
        await m.d('DEZ', 'It\'s off. It was never on. It\'s a habit. Dez Moreau. I used to do the weather on Channel Six, until I said the word cloud-seeding on air and somebody took offence.', { shot: 'cu', to: 'VINCENT', do: () => { dez.ch.weapon = 'none'; } });
        await m.d('DEZ', 'I\'ve got a source. Port Authority, permits office. She\'s seen what Meridian files and what it actually builds, and she\'s scared enough to talk and not scared enough to stop.', { shot: 'ots', to: 'VINCENT' });
        await m.d('VINCENT', 'Why me?', { shot: 'cu', to: 'DEZ' });
        await m.d('DEZ', 'Because last time I met a source in a car park, I got punched by a man named Deke, and I have a theory that he\'s scared of you.', { shot: 'cu', to: 'VINCENT', gest: 'shrug' });
        m.unstage();
      }, { stop: true });
      const car = P.lastVehicle && !P.lastVehicle.removed && !P.lastVehicle.dead && dist2(P.lastVehicle.x, P.lastVehicle.z, P.x, P.z) < 60 ? P.lastVehicle : m.vehicle('calder', STUDIO.park.x, STUDIO.park.z, STUDIO.parkYaw, { color: 0x3a3a44, parked: false });
      car.locked = false; dez.invincible = false; dez.health = dez.maxHealth = 300;
      const esc = escort(m, dez); m.failIf(() => dez.dead, 'Dez was killed.');
      m.objective('Get <i>Dez</i> into a vehicle.');
      await intoVehicle(m, () => P.inVehicle && dez.vehicle === P.vehicle);
      m.chatter([2, [['DEZ', 'Can I ask you questions while you drive? Background only. Off the record. Deep background.'], ['VINCENT', 'No.'], ['DEZ', 'Great. Question one. Do you think the bridge toll is actually temporary?'], ['VINCENT', 'No.'], ['DEZ', 'See, that\'s great tape. Nobody ever says no that confidently. That\'s a clip.']], 10, [['DEZ', 'Forty thousand listeners. Well. Forty thousand downloads. Some of those are my mum on different devices.'], ['VINCENT', 'How many devices does she have?'], ['DEZ', 'She\'s very supportive.']]]);
      const meet = at(cb, 5, 8); // (the kerb: they talk on the pavement, not in the traffic)
      await reach(m, meet, { r: 9, text: 'Drive <i>Dez</i> to the meeting outside the <b>Valencia Cab Co.</b>', anyVehicle: true, as: 'meet' });
      m.stopChatter();
      // ---- the source
      const b0 = at(cb, 0.4, 10.6), bern = scast(m, 'bernie', b0.x, b0.z, cb.faceYaw, { anim: 'smoke', invincible: false, health: 260 });
      if (P.inVehicle) P.leaveVehicle(true); if (dez.vehicle) dez.leaveVehicle(1);
      await scene(m, async () => {
        const sp = at(cb, 1.2, 8.4), dp = at(cb, -0.3, 8.0); m.put(P, sp.x, sp.z); m.put(dez, dp.x, dp.z); face(P, bern); face(bern, P); face(dez, bern);
        m.stage({ VINCENT: P, DEZ: dez, BERNIE: bern });
        await m.d('BERNIE', 'You said one person, Desmond. This is two people, and one of them is the man from the news.', { shot: 'cu', to: 'DEZ' });
        await m.d('DEZ', 'He\'s background. He\'s deep background.', { shot: 'cu', to: 'BERNIE' });
        await m.d('BERNIE', 'Bernadette Oyelaran. Twenty-two years in permits. Meridian files for a park, it builds a parking garage. It files for affordable housing, it builds a marina. Every time, the stamp says approved, and every time, the stamp is mine.', { shot: 'ots', to: 'VINCENT' });
        await m.d('VINCENT', 'Who tells you to stamp?', { shot: 'cu', to: 'BERNIE' });
        await m.d('BERNIE', 'A sergeant called Pruitt brings the files in a box with doughnuts on top. I have not eaten a doughnut since two thousand nineteen.', { shot: 'cu', to: 'VINCENT', expr: 'angry' });
        m.unstage();
      }, { stop: true });
      // ---- the ambush: a car comes round the corner with its lights off
      // (one from each end of the avenue the lot is on, in the right-hand lane, pointing at the meeting)
      const ln = 3.2, u1 = gangCar(m, 'warden', cb.street.x + ln, cb.street.z + 104, Math.PI, 'hale', ['smg', 'pistol', 'smg']), u2 = gangCar(m, 'mesa', cb.street.x - ln, cb.street.z - 125, 0, 'hale', ['pistol', 'shotgun']);
      arriveAndDeploy(u1, cb.street.x + ln, meet.z + 17, 22); arriveAndDeploy(u2, cb.street.x - ln, meet.z - 15, 22); u1.v.lights = u2.v.lights = false; u1.v.noLights = u2.v.noLights = true;
      await scene(m, async () => {
        m.shot({ x: meet.x + 1.5, y: 1.5, z: meet.z + 5.5 }, { x: u1.v.x, y: 1.0, z: u1.v.z }, { lookEnt: u1.v, lookH: 1, dur: 4, fov: 26, sway: 0.9, light: null });
        await m.say('DEZ', 'Is that car supposed to have its lights off? I feel like that car is not supposed to have its lights off.', { ch: dez.ch, expr: 'fear' });
        m.frame('cu', P, null, { dur: 3 });
        await m.say('VINCENT', 'Everybody down.');
      }, { stop: true });
      bern.noFlee = true; const escB = escort(m, bern, 3.2); m.failIf(() => bern.dead, 'Bernadette was killed. So was the story.');
      await m.killAll([...u1.crew, ...u2.crew], 'Hale\'s men want the source. <u>Keep her breathing</u>.');
      m.banter([['BERNIE', 'Twenty-two years. Not one gunfight. Then one podcast.'], ['DEZ', 'In fairness, it\'s a very good podcast.']]);
      m.objective('Get <i>Bernadette</i> and <i>Dez</i> into a vehicle.');
      await intoVehicle(m, () => P.inVehicle && bern.vehicle === P.vehicle && (dez.vehicle === P.vehicle || dez.dead));
      m.chatter([3, [['BERNIE', 'Where are we going?'], ['VINCENT', 'Somewhere with a lock that works.'], ['DEZ', 'My aunt has a spare room in Eastbrook. She\'s very discreet. She\'s also very deaf, which helps.'], ['BERNIE', 'I am going to live with your deaf aunt.'], ['DEZ', 'You\'ll love her. She doesn\'t listen to the podcast.']]]);
      const safe = POI.store4 ? at(POI.store4, 8) : { x: 1400, z: 160 };
      await reach(m, safe, { r: 9, text: 'Drive them to <b>Eastbrook</b>. Lose anybody following.', anyVehicle: true, stop: true, as: 'arrive' });
      await m.loseWanted();
      m.stopChatter(); m.fails.length = 0; void esc; void escB;
      if (P.inVehicle) P.leaveVehicle(true); if (bern.vehicle) bern.leaveVehicle(-1); if (dez.vehicle) dez.leaveVehicle(1);
      await scene(m, async () => {
        m.stage({ VINCENT: P, DEZ: dez, BERNIE: bern });
        await m.d('BERNIE', 'Mister Cross. Thank you. Desmond, I will send you the boxes, but if you put my name in the episode I will stamp you.', { shot: 'cu', to: 'VINCENT' });
        await m.d('DEZ', 'Understood. You\'ll be a voice. A gravelly, mysterious voice.', { shot: 'cu', to: 'BERNIE' });
        await m.d('BERNIE', 'I sound like this.', { shot: 'ecu', to: 'DEZ', gest: '' });
        await m.d('DEZ', 'I\'ll put a filter on it.', { shot: 'cu', to: 'BERNIE', gest: 'shrug' });
        m.unstage();
      }, { stop: true });
      m.reward(3500, 50);
    } }, { requires: ['bluewall'], giver: DEZ('recording himself on his phone outside the laundromat, doing three takes of the same sentence', [['DEZ', 'Oh! You\'re him. Can you say your name for the tape? No? Absolutely fine. Very mysterious.']], { anim: 'phone' }) });

  // ---------------------------------------------------------------- 2 · CHAIN OF CUSTODY (rings you while you drive)
  add({ id: 'lt_chain', title: 'Chain of Custody', sub: 'The Narrows', act: 'Low Tide · a side story', passNote: 'Bernie\'s boxes, out of a police van and into a podcast.',
    onPass: () => S.after('lt_chain'), restart: backToStudio,
    async run(m, opts) {
      const P = m.P, pd = POI.pd2, pl = POI.plant;
      G.sky.setTime(14.2); G.sky.locked = true;
      if (opts.byPhone) await m.phone('DEZ', [['DEZ', 'They raided Bernie\'s flat. While she was at my aunt\'s. They took the boxes, Vincent. All of them.'], ['VINCENT', 'Who did?'], ['DEZ', 'The Ninth Precinct. There\'s a van leaving for the city incinerator right now. They\'re burning the evidence of the evidence.'], ['VINCENT', 'Where\'s the van?'], ['DEZ', 'Coming out of the Ninth on Tillman. White and blue. It has a little police hat on the roof. Please hurry, I can\'t do an episode about ash.']]);
      else {
        if (P.inVehicle) P.leaveVehicle(true);
        const d0 = at(STUDIO, 1.2, 2), dez = scast(m, 'dez', d0.x, d0.z, STUDIO.faceYaw, { anim: 'phone' });
        await scene(m, async () => {
          const sp = at(STUDIO, 3.6, 0.8); m.put(P, sp.x, sp.z); face(P, dez); face(dez, P);
          await m.talk({ VINCENT: P, DEZ: dez }, [
            ['DEZ', 'They raided Bernie\'s flat. While she was at my aunt\'s. They took the boxes, Vincent. All of them.', { shot: 'cu' }],
            ['VINCENT', 'Who did?', { shot: 'cu' }],
            ['DEZ', 'The Ninth Precinct. There\'s a van leaving for the city incinerator right now. They\'re burning the evidence of the evidence.', { shot: 'ots' }],
          ]);
        }, { stop: true });
        walkOff(m, dez);
      }
      if (!P.inVehicle) { const v = m.vehicle('calder', P.x + 3, P.z, P.yaw, { color: 0x3a3a44, parked: false }); P.enterVehicle(v, true); }
      const vs = { x: pd.street.x + 10, z: pd.street.z }, van = m.driven('packrat', vs.x, vs.z, Math.PI / 2, { kind: 'cop', role: 'story', faction: 'civ', name: 'Officer', invincible: true }, { color: 0xe8ecf0 });
      van.drv.ignoreTraffic = true; let gone = false; van.drv.driveTo(pl.front.x - 20, pl.front.z, 15, () => { gone = true; });
      van.v.maxHealth = van.v.health = Math.max(900, van.v.health);
      const esc = m.driven('cruiser', vs.x - 14, vs.z, Math.PI / 2, { kind: 'cop', role: 'cop', faction: 'police', name: 'Escort' }, { owner: 'police' }); esc.drv.ignoreTraffic = true; esc.drv.pursue(van.v); esc.v.siren = false;
      m.later(1.2, () => m.cutaway(van.v, { dur: 2.6 }));
      const b = m.blip(van.v, 'target', 'Evidence van', true);
      pace(m, van, 15);
      m.failIf(() => gone, 'The van reached the incinerator. Bernie\'s boxes are smoke.');
      m.failIf(() => van.v.exploded || van.v.inWater, 'The van burned. So did the boxes.');
      m.objective('Stop the <u>evidence van</u> before it reaches the incinerator in Ironside.');
      let hit = false;
      await m.until(() => { if (!hit && van.v.health < van.v.maxHealth * 0.9) { hit = true; G.police.setLevel(2); esc.v.siren = true; m.radio('DISPATCH', 'Evidence transport under attack, all units, Tillman and Fifth.', 'radio'); } return van.v.health < van.v.maxHealth * 0.4 || (van.v.speed < 0.6 && van.v.age > 10 && dist2(P.x, P.z, van.v.x, van.v.z) < 9 && van.drv.stuckT > 0.5); });
      m.unblip(b); m.fails.length = 0; van.drv.halt(99999); van.v.burning = 0; van.v.health = Math.max(van.v.health, 200);
      const cop = van.ped; cop.leaveVehicle(1);
      if (P.inVehicle) P.leaveVehicle(true);
      await reach(m, { x: van.v.x - Math.sin(van.v.yaw) * 3.4, z: van.v.z - Math.cos(van.v.yaw) * 3.4 }, { r: 2.6, text: 'Get the <b>boxes</b> out of the van.', onFoot: true, as: 'item' });
      await scene(m, async () => {
        face(cop, P); face(P, cop); cop.stand('handsup');
        m.frame('two', cop, P, { dur: 6 });
        await m.say('COP', 'Whoa, whoa. I\'m on my break. Technically. I\'m just driving boxes on my break.', { ch: cop.ch });
        await m.say('VINCENT', 'Do you know what\'s in them?');
        m.frame('cu', cop, P, { dur: 5 });
        await m.say('COP', 'Paper. My sergeant said it\'s paper, and paper burns, and I don\'t ask. I don\'t ask anything. My whole career is not asking.', { ch: cop.ch });
        await m.say('VINCENT', 'Start tomorrow.');
      }, { stop: true });
      cop.flee(P.x, P.z, 20); P.ch.weapon = 'bag';
      G.police.setLevel(2); G.police.lastSeen.x = P.x; G.police.lastSeen.z = P.z;
      m.objective('Get the boxes into a vehicle and <b>lose the cops</b>.');
      await m.until(() => P.inVehicle);
      await m.loseWanted();
      await reach(m, at(STUDIO, 6), { r: 7, text: 'Drive the boxes to <i>Dez</i> at <b>Narrows 88.3</b>.', anyVehicle: true, stop: true, as: 'meet' });
      if (P.inVehicle) P.leaveVehicle(true);
      const dez = scast(m, 'dez', at(STUDIO, 1.4, 1.6).x, at(STUDIO, 1.4, 1.6).z, STUDIO.faceYaw), dee = scast(m, 'dee', at(STUDIO, 0.6, -1.4).x, at(STUDIO, 0.6, -1.4).z, STUDIO.faceYaw, { anim: animOr('arms', 'idle') });
      await scene(m, async () => {
        const sp = at(STUDIO, 3.4, 0.4); m.put(P, sp.x, sp.z); face(P, dez); face(dez, P); face(dee, P);
        m.stage({ VINCENT: P, DEZ: dez, DEE: dee });
        await m.d('DEZ', 'You got them. You actually got them. Do they smell of smoke? Tell me they don\'t smell of smoke.', { shot: 'cu', to: 'VINCENT' });
        await m.d('VINCENT', 'They smell of a policeman\'s break.', { shot: 'cu', to: 'DEZ' });
        await m.d('DEE', 'So this is the man. Desmond talks about you like you\'re the weather.', { shot: 'cu', to: 'VINCENT', expr: 'smile' });
        await m.d('VINCENT', 'You\'re Auntie Dee.', { shot: 'cu', to: 'DEE' });
        await m.d('DEE', 'Narrows eighty-eight three. Still here. Bring those boxes upstairs, baby. Nobody burns paper in my building but me.', { shot: 'two', to: 'VINCENT' });
        m.unstage();
      }, { stop: true });
      m.reward(4000, 50);
    } }, { requires: ['lt_source'], giver: DEZ('on the phone on the laundromat step, chewing his thumbnail', [['DEZ', 'They took the boxes. They took ALL the boxes.']], { anim: 'phone' }) });

  // ---------------------------------------------------------------- 3 · DEAD DROP
  add({ id: 'lt_drop', title: 'Dead Drop', sub: 'Harbor Road', act: 'Low Tide · a side story', passNote: 'A photograph of the money changing hands on the quay.',
    onPass: () => S.after('lt_drop'), restart: backToStudio,
    async run(m) {
      const P = m.P, mp = POI.meridian, Q = { x: 2032, z: 720 };
      m.onCleanup(() => viewfinder(false));
      if (P.inVehicle) P.leaveVehicle(true);
      G.sky.setTime(19.4); G.sky.locked = true;
      const d0 = at(STUDIO, 1.2, 2), dez = scast(m, 'dez', d0.x, d0.z, STUDIO.faceYaw, { anim: 'talk' });
      await scene(m, async () => {
        const sp = at(STUDIO, 3.6, 0.8); m.put(P, sp.x, sp.z); face(P, dez); face(dez, P);
        await m.talk({ VINCENT: P, DEZ: dez }, [
          ['DEZ', 'Bernie\'s boxes are amazing and also useless, because every document says approved and nobody can prove who was paid to say it.', { shot: 'cu' }],
          ['DEZ', 'But every Thursday a courier rides from Meridian Tower to the quay on Harbor Road, and somebody from the harbour master\'s office rides away with a heavier bag.', { shot: 'ots' }],
          ['VINCENT', 'You want a photograph.', { shot: 'cu' }],
          ['DEZ', 'I want the photograph. The one they put on the front of the paper when they finally arrest everybody. Here. It\'s my dad\'s camera. He photographed birds. Please don\'t get it shot.', { shot: 'cu', do: () => { dez.ch.weapon = 'phone'; } }],
        ]);
        dez.ch.weapon = 'none';
      }, { stop: true });
      walkOff(m, dez);
      await reach(m, { x: mp.street.x - 18, z: mp.street.z + 2 }, { r: 14, text: 'Wait for the <u>courier</u> outside <b>Meridian Tower</b>. Bring a car.', anyVehicle: true, as: 'arrive' });
      const c0 = roadNear(mp.door.x + 6, mp.door.z + 22), cur = m.driven('wasp', c0.x, c0.z, Math.PI / 2, { look: S.has('insideman') ? xlook('fisk') : undefined, kind: 'suit', role: 'story', faction: 'civ', name: 'Courier', invincible: true }, { color: 0x1c1c22, invincible: true });
      let arrived = false; cur.drv.ignoreTraffic = true; cur.drv.driveTo(Q.x - 18, Q.z, 15, () => { arrived = true; });
      m.later(0.8, () => m.cutaway(cur.v, { dur: 2.4 }));
      if (S.has('insideman')) m.banter([['VINCENT', 'White helmet. I know that helmet.'], ['DEZ', 'You know the courier? How do you know the courier?', { fx: 'phone' }], ['VINCENT', 'I cloned his phone.'], ['DEZ', 'I\'m not going to ask. I\'m a journalist. I\'m going to ask later.', { fx: 'phone' }]]);
      else m.banter([['VINCENT', 'Black bike. He rides like he\'s being paid by the corner.'], ['DEZ', 'Don\'t lose him. And don\'t get close. And don\'t lose him.', { fx: 'phone' }]]);
      pace(m, cur, 15, { near: 70, far: 115, slow: 0.45 });
      const b = m.blip(cur.v, 'target', 'Courier', false); let far = 0, close = 0;
      m.objective('Tail the <u>courier</u> to the quay. Keep your distance.');
      let stuck = 0;
      await m.until(() => { if (cur.v.speed < 0.6) stuck += G.dt; else stuck = 0; if (stuck > 10) { stuck = 0; cur.drv.haltT = 0; if (!cur.drv.driveTo(Q.x - 18, Q.z, 15, () => { arrived = true; })) arrived = true; } const d = dist2(P.x, P.z, cur.v.x, cur.v.z); if (d < 14) close += G.dt; else close = Math.max(0, close - G.dt); if (d > 120) far += G.dt; else far = Math.max(0, far - G.dt * 2); m.meter(d > 95 ? 'LOSING HIM' : 'TOO CLOSE', d > 95 ? Math.min(1, far / 11) : Math.min(1, close / 5), d > 95 ? '#7ad0ff' : '#ff5a3a', close > 2 || d > 95); return arrived || dist2(cur.v.x, cur.v.z, Q.x - 18, Q.z) < 10 || close > 5 || far > 12; });
      if (close > 5) m.fail('The courier made you.'); if (far > 12) m.fail('You lost the courier.');
      m.meter(null); m.unblip(b); cur.drv.halt(99999);
      // the quay: a vantage point by the crane, a long lens, and a face
      const hm = m.ped({ x: Q.x - 14, z: Q.z + 3, yaw: -Math.PI / 2, kind: 'worker', role: 'story', name: 'Harbour man', invincible: true, anim: 'smoke' });
      const cp = cur.ped; cp.leaveVehicle(1); cp.goTo(Q.x - 15.6, Q.z + 2.4, false, null, 0.6);
      const gds = [m.enemy(Q.x - 10, Q.z - 8, 'hale', 'smg', { hostile: false, guard: false }), m.enemy(Q.x - 20, Q.z + 10, 'hale', 'pistol', { hostile: false, guard: false })];
      const sn = stealth(m, [{ ped: gds[0], route: [{ x: Q.x - 10, z: Q.z - 8 }, { x: Q.x - 10, z: Q.z - 22 }] }, { ped: gds[1], yaw: -Math.PI / 2 }], { range: 12, half: 0.6, onSpotted: () => m.radio('THUG', 'Camera! Guy with a camera!', null) });
      const vp = { x: Q.x - 44, z: Q.z - 18 };
      if (P.inVehicle) P.leaveVehicle(true);
      await reach(m, vp, { r: 3, text: 'Sneak to a <b>vantage point</b> by the crane and get the shot.', onFoot: true, as: 'spot' });
      const spotted = sn.spotted; sn.stop();
      await scene(m, async () => {
        const lens = { x: vp.x, y: 1.6, z: vp.z };
        viewfinder(true, 'REC'); viewfinderCount(12);
        m.shot(lens, { x: Q.x - 15, y: 1.5, z: Q.z + 2.6 }, { fov: 12, fov1: 10, dur: 8, sway: 1.0, light: null, focus: 32 });
        cp.ch.weapon = 'bag';
        await m.say('DEZ', 'Is it happening? Tell me it\'s happening. I can hear you breathing, that means it\'s happening.', { fx: 'phone' });
        for (let i = 0; i < 3; i++) { if (G.audio) G.audio.play('camera', 0.8); G.hud.fadeNow(0.5); G.hud.fade(0, 0.25); viewfinderCount(11 - i); await m.wait(0.5); if (i === 1) { cp.ch.weapon = 'none'; hm.ch.weapon = 'bag'; } }
        await m.say('VINCENT', 'Bag goes from Meridian to the harbour master. Got his face. Got the bag. Got the crane in the back, so nobody can say it\'s somewhere else.');
        viewfinder(false);
        m.shot({ x: Q.x - 18, y: 1.6, z: Q.z - 2 }, { x: vp.x, y: 1.4, z: vp.z }, { dur: 3, fov: 24, sway: 0.8, light: null });
        await m.say('THUG', 'Hey! Hey, birdwatcher!');
      });
      viewfinder(false); void spotted;
      // the quay turns into a gunfight
      for (const g of gds) { g.hostile = true; g.alertRange = 50; g.attack(P); }
      const u = gangCar(m, 'warden', Q.x - 60, Q.z + 200, Math.PI, 'hale', ['smg', 'smg', 'rifle']); arriveAndDeploy(u, Q.x - 22, Q.z - 6, 24); m.later(2, () => m.cutaway(u.v, { dur: 2.4 }));
      cp.invincible = true; cp.goTo(cur.v.x, cur.v.z, true, (p) => { p.enterVehicle(cur.v, 0); cur.drv.haltT = 0; cur.drv.driveTo(Q.x - 200, Q.z, 22); }, 1.2);
      hm.flee(P.x, P.z, 30);
      m.chatter([2, [['DEZ', 'Was that gunfire? Is my dad\'s camera okay? Are you okay? In that order? No, other order!', { fx: 'phone' }]]]);
      await m.killAll([...gds, ...u.crew], 'Hale\'s men are on the quay. <u>Fight your way out</u> with the camera.');
      await m.loseWanted();
      await m.phone('DEZ', [['DEZ', 'Send it. Send it now, before anything happens to you. Not that anything will. Send it.'], ['VINCENT', 'Sent.'], ['DEZ', 'Oh. Oh, that\'s the photograph. That\'s the one. I\'m going to need a bigger microphone.']]);
      m.reward(5000, 60);
    } }, { requires: ['lt_chain'], giver: DEZ('pinning photographs to the laundromat noticeboard between the lost cats', [['DEZ', 'Vincent! How do you feel about birdwatching? Asking for a story.']], { anim: 'idle' }) });

  // ---------------------------------------------------------------- 4 · ON AIR (finale)
  add({ id: 'lt_live', title: 'On Air', sub: 'Narrows 88.3', act: 'Low Tide · a side story', passNote: 'Low Tide went out live on Narrows 88.3. Forty thousand listeners became four hundred thousand.',
    onPass: () => { S.flags.lowTide = true; S.after('lt_live'); }, restart: backToStudio,
    async run(m) {
      const P = m.P, T = G.interiors.T.roof, X = T.x0, Z = T.z0;
      if (P.inVehicle) P.leaveVehicle(true);
      G.sky.setTime(22.6); G.sky.locked = true;
      await m.fade(1, 0.4);
      G.interiors.enter('roof', STUDIO, true); m.onCleanup(() => { if (P.interior && P.interior.id === 'roof') G.interiors.leave(true); });
      m.policeOff(true);
      const dez = scast(m, 'dez', X + 5, Z + 8.4, Math.PI), dee = scast(m, 'dee', X + 3.4, Z + 8.2, Math.PI), bern = scast(m, 'bernie', X + 7, Z + 9.6, Math.PI);
      m.put(P, X + 8.6, Z + 11.4, -0.6);
      // ---- cutscene 1: going live
      m.cine(true); m.mood('night');
      m.establish({ x: X + 8, z: Z + 9 }, { r: 28, h: 16, r1: 11, h1: 3.2, dur: 6 });
      await m.fade(0, 0.8); await m.wait(2.2);
      m.stage({ VINCENT: P, DEZ: dez, DEE: dee, BERNIE: bern });
      await m.d('DEE', 'This is Narrows eighty-eight three, the people\'s frequency, and tonight Auntie Dee is giving the microphone to a nervous young man. Be nice to him.', { shot: 'cu', to: 'DEZ' });
      await m.d('DEZ', 'Hi. This is Low Tide. Usually I\'m in a cupboard. Tonight I\'m on a roof, with a woman from the permits office and a man I\'m not allowed to name.', { shot: 'cu', to: 'DEE', expr: 'fear' });
      await m.d('BERNIE', 'Twenty-two years. Every stamp. I\'ll read them all.', { shot: 'cu', to: 'DEZ' });
      await m.d('VINCENT', 'How long?', { shot: 'cu', to: 'DEE' });
      await m.d('DEE', 'Three minutes, and the whole Narrows hears it. Five, and it\'s on every phone in the city. Somebody will try to switch us off at minute two. Somebody always does.', { shot: 'two', to: 'VINCENT' });
      m.unstage(); m.cine(false); m.mood(null);
      for (const a of [dez, dee, bern]) a.invincible = true;
      m.objective('Hold the roof while <i>Dez</i> broadcasts.'); m.timer(180, 'ON AIR');
      m.chatter([4, [['DEZ', 'Permit four four seven. Filed as a public park. Built as a parking structure. Stamp approved, B. Oyelaran.', { fx: 'radio' }], ['BERNIE', 'I was told the park was underground.', { fx: 'radio' }]], 14, [['DEZ', 'Permit nine one two. Filed as affordable housing. Built as a marina. Is a boat a house? Legally, today, apparently yes.', { fx: 'radio' }]]]);
      // ---- cutscene 2: they come for the transmitter
      await m.wait(28);
      const wv = waves(m, [
        { from: { x: X + 20, z: Z + 15.6 }, crew: ['smg', 'smg'], faction: 'police', call: [['COP', 'Roof door! Go, go!', { fx: 'radio' }]] },
        { from: { x: X + 20, z: Z + 15.6 }, crew: ['rifle', 'smg', 'pistol'], faction: 'police', gap: 22 },
        { from: { x: X + 20, z: Z + 15.6 }, crew: ['smg', 'shotgun'], faction: 'police', gap: 22 },
        { from: { x: X + 20, z: Z + 15.6 }, crew: ['rifle', 'rifle', 'smg'], faction: 'police', gap: 22 },
      ], { at: { x: X + 12, z: Z + 10 }, every: 22, first: 0.5, cutaway: false });
      await scene(m, async () => {
        m.shot({ x: X + 12, y: 3.6, z: Z + 3 }, { x: X + 20, y: 1.6, z: Z + 17 }, { dur: 5, fov: 34, sway: 0.7, light: null });
        await m.say('BRANDT', 'All units. Narrows eighty-eight three is broadcasting stolen city documents. Shut down that transmitter. By any means.', { fx: 'radio' });
        m.frame('cu', dee, P, { dur: 4 });
        await m.say('DEE', 'Harlan Brandt. On my frequency. I\'ve been waiting thirty years for you to call in.', { ch: dee.ch });
        m.frame('cu', P, null, { dur: 3 });
        await m.say('VINCENT', 'Keep reading.');
      });
      HX.alarmTick('roof', true, 0.1); m.onLate((dt) => HX.alarmTick('roof', true, dt)); m.onCleanup(() => HX.alarmOff('roof'));
      // ---- the power cut, two minutes in: a cutaway, then hold
      let cut = false;
      await m.until(() => {
        if (!cut && m.timeLeft() < 70) { cut = true; m.later(0, () => { scene(m, async () => {
          m.shot({ x: X + 14, y: 2.4, z: Z + 6 }, { x: X + 15, y: 6, z: Z + 9.6 }, { dur: 4, fov: 36, sway: 0.5, light: null });
          if (G.audio) G.audio.play('thud', 1);
          await m.say('DEZ', 'We\'re off. We\'re off! They cut the power!', { ch: dez.ch, expr: 'fear' });
          await m.say('DEE', 'The transmitter\'s got a generator, baby. Bought it the year they tried this last time. Pull the cord.', { ch: dee.ch });
          if (G.audio) G.audio.play('repair', 0.7);
          await m.say('DEZ', 'We\'re back! We are back on the air! Hello, Port Valencia, sorry about that, a man with a badge tripped over our democracy.', { ch: dez.ch });
        }).catch(() => {}); }); }
        return m.timeLeft() <= 0;
      });
      m.timer(null); wv.stop(); m.stopChatter();
      // ---- cutscene 3: the sign-off
      await scene(m, async () => {
        for (const u of wv.units) for (const c of u.crew) if (!c.dead && !c.removed) G.peds.remove(c); // (on the cut: they pull back, rather than all dropping dead at once)
        m.put(P, X + 7.6, Z + 10.4, Math.PI); m.stage({ VINCENT: P, DEZ: dez, DEE: dee, BERNIE: bern });
        await m.d('DEZ', 'That was Low Tide, live from the roof of Narrows eighty-eight three. If you heard it, tell somebody. If they already heard it, tell them again.', { shot: 'cu', to: 'DEE' });
        await m.d('DEE', 'Four hundred thousand, Desmond. On my little station.', { shot: 'cu', to: 'DEZ', expr: 'smile' });
        await m.d('BERNIE', 'I would like to go home now and never stamp anything again.', { shot: 'cu', to: 'VINCENT' });
        await m.d('DEZ', 'Vincent. You never told me why you did all this. Off the record.', { shot: 'cu', to: 'VINCENT' });
        await m.d('VINCENT', 'A woman I know feeds people for a dollar a cup. I\'d like her to be able to afford the rent.', { shot: 'cu', to: 'DEZ' });
        await m.d('DEZ', 'That\'s a great clip. I\'m not going to use it. But it\'s a great clip.', { shot: 'two', to: 'VINCENT', expr: 'smile' });
        m.unstage();
      });
      await m.fade(1, 0.5); G.interiors.leave(true); await m.fade(0, 0.6);
      m.reward(12000, 110);
    } }, { requires: ['lt_drop'], giver: DEZ('at the foot of the laundromat stairs with a microphone in each hand', [['DEZ', 'Dee says we can go live from the roof. Tonight. Please say you\'re not busy. You look busy.']], { anim: 'idle' }) });
}
void rand; void sting; void inside; void scriptedCops; void beat; void HX; void roadNear;
