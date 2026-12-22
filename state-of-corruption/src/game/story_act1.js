// ACT ONE — HOMECOMING. The prologue (the Castellan job, five years ago) and the first five missions.
// Every spoken line is written as an upper-case speaker id followed by the text, both plain string literals.
import { G } from '../g.js';
import { POI, groundHeight } from '../world/map.js';
import { dist2 } from '../util.js';
import { sting, animOr } from './missions.js';
import { cast, at, lane, face, inside, gangCar, deploy, chase, arriveAndDeploy, scriptedCops, escort, intoVehicle, autopilot, scriptedHeli, rooftopGunman, flipCar, onSet, exterior, beat, opening, greet, toDoor, adopt, adoptProp, walkTalk, backToWork } from './storykit.js';

let introStage = 0; // checkpoint inside the prologue (survives a retry)

export function defineAct1(S) {
  const def = (d) => G.missions.define(d);

  // ====================================================================== PROLOGUE · THE CASTELLAN JOB
  def({ id: 'intro', kind: 'side', story: true, title: 'The Castellan Job',
    onPass: () => { introStage = 0; G.hud.setVisible(true); S.chain('welcome', 0.1); },
    onFail: () => { introStage = 0; G.hud.setVisible(true); G.hud.fadeNow(1); S.chain('welcome', 0.1); },
    async run(m, opts) {
      const P = m.P, jw = POI.jewel, hp = POI.halcyon; m.quietPass = true;
      const second = !!opts.retry && introStage >= 2;
      G.hud.setVisible(true); m.policeOff(); m.god = true; P.godMode = true; P.health = P.maxHealth;
      G.sky.setTime(23.3); G.sky.setWeather('storm', true, true); G.sky.timeScale = 0; G.sky.locked = true;
      if (G.audio) G.audio.setMusic('off');
      m.onCleanup(() => { G.sky.timeScale = 1 / 60; P.ch.visible = true; G.menus.credit('', ''); G.menus.card.className = 'title-card'; if (G.timeScale < 1) G.timeScale = 1; });
      const car = m.vehicle('brigand', second ? hp.park.x : jw.park.x, second ? hp.park.z : jw.park.z, second ? hp.parkYaw : jw.parkYaw, { color: 0x1a1a1e, lights: true, invincible: true });
      P.teleport(car.x + 3, car.z, car.yaw); P.enterVehicle(car, true);

      if (!second) {
        // ---- outside Castellan Jewelers: the wait
        m.cine(true); m.mood('storm');
        const skipOpen = !!opts.retry;
        // Danny rides up front for the wait; the crew piles into the back
        const danny = cast(m, 'dannyYoung', car.x, car.z + 2); danny.enterVehicle(car, 1);
        let saint, deke;
        if (!skipOpen) {
          G.menus.titleCard('PORT VALENCIA', 'Five years ago');
          await m.wait(2.4);
          // down out of the storm, onto one black car with its engine running
          m.establish({ x: car.x, z: car.z }, { r: 46, h: 26, r1: 8.5, h1: 2.4, a: car.yaw + 2.5, sweep: 0.55, dur: 12, lookY: 1.0, lookY0: 2, fov: 46, fov1: 36 });
          await m.fade(0, 1.6);
          G.menus.credit('Crown District · 11:19 PM', 'Castellan Jewelers');
          await m.wait(3.4);
          m.carShot(car, 'windscreen', { dur: 14 });
          await m.say('DANNY', 'Scanner\'s quiet. Is it supposed to be this quiet?', { ch: danny.ch });
          G.menus.credit('', '');
          m.carShot(car, 'driver', { dur: 8 });
          await m.say('VINCENT', 'It\'s a police scanner, Danny. Not a mood ring.');
          m.carShot(car, 'passenger', { dur: 8 });
          await m.say('DANNY', 'Three minutes fifty. Saint said four minutes.', { ch: danny.ch });
          m.carShot(car, 'driver', { dur: 8, fov: 40 });
          await m.say('VINCENT', 'Saint says a lot of things. Hands off the dash. Breathe.');
          m.carShot(car, 'dash', { dur: 14 });
          await m.say('VINCENT', 'You wanted to see what your big brother does for a living. This is most of it. Waiting.');
          m.carShot(car, 'passenger', { dur: 10, fov: 44, fov1: 36 });
          await m.say('DANNY', 'Vin. If something went wrong tonight. Nobody\'s fault, just wrong. You\'d walk away. Right?', { ch: danny.ch });
          m.carShot(car, 'side', { dur: 7 });
          await m.say('VINCENT', 'Nothing\'s going wrong. I\'m driving.');
          // the alarm
          if (G.audio) G.audio.playAt('glass', jw.door.x, 2, jw.door.z, 1.6); sting('hit');
          saint = cast(m, 'saintYoung', jw.door.x, jw.door.z, jw.faceYaw); deke = cast(m, 'deke', jw.door.x, jw.door.z + 1.2, jw.faceYaw);
          saint.ch.weapon = 'bag'; deke.ch.weapon = 'bag';
          // handheld from across the street as they come out of the glass, then running with Saint
          m.shot({ x: jw.door.x + jw.dir.x * 7, y: 1.1, z: jw.door.z + 5 }, { x: jw.door.x, y: 1.5, z: jw.door.z }, { toLook: { x: car.x, y: 1.1, z: car.z }, dur: 2.8, fov: 38, sway: 1.2, light: null });
          const sr = m.walk(saint, car.x + 1.7, car.z - 0.6, { run: true }); const dr = m.walk(deke, car.x + 1.7, car.z + 1.0, { run: true });
          await m.wait(0.9);
          m.track(saint, { side: -1, dist: 3.2, ahead: 3.4, fov: 40, sway: 1.2 });
          await m.say('SAINT', 'Vincent! Tell me that engine is warm!', { ch: saint.ch });
          await sr; await dr;
          // cut on the doors: they are in, and the scanner explodes
          saint.enterVehicle(car, 2); deke.enterVehicle(car, 3);
          m.carShot(car, 'windscreen', { dur: 8, fov: 34 });
          await m.say('DANNY', 'They\'re already rolling. Vin, they were rolling before the alarm!', { ch: danny.ch });
          m.carShot(car, 'dash', { dur: 8 });
          await m.say('DISPATCH', 'All units, two-eleven in progress, Castellan Jewelers. Suspects in a black Brigand.', { fx: 'radio' });
          m.carShot(car, 'driver', { dur: 6, fov: 42, fov1: 32 });
          await m.say('VINCENT', 'Then we don\'t stop for coffee. Everybody hold on to something.');
          // the launch: the car takes off under the camera
          const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw), ap = autopilot(m, car, { route: [{ x: car.x + fx * 30, z: car.z + fz * 30 }, { x: car.x + fx * 70, z: car.z + fz * 70 }], speed: 20 });
          if (G.audio) G.audio.play('whoosh', 0.8);
          m.carShot(car, 'wheel', { dur: 2.2, sway: 0.6 });
          await m.wait(1.3);
          m.shot({ x: car.x + fx * 26 - fz * 4, y: 1.0, z: car.z + fz * 26 + fx * 4 }, { x: car.x, y: 0.9, z: car.z }, { lookEnt: car, lookH: 0.9, dur: 3, fov: 34, sway: 0.7, light: null });
          await m.wait(1.6); ap.stop();
        } else {
          saint = cast(m, 'saintYoung', car.x + 2, car.z); deke = cast(m, 'deke', car.x + 2, car.z + 1); saint.enterVehicle(car, 2); deke.enterVehicle(car, 3);
          await m.fade(0, 0.8);
        }
        m.cine(false); introStage = 1;

        // ---- the run to the docks
        const cops = scriptedCops(m, 2, 70); let air = null;
        const bail = m.leash(() => (P.vehicle === car ? 0 : dist2(P.x, P.z, car.x, car.z)), 25, 'You walked away from your crew.', 'Your crew is in the car. <b>Go back.</b>');
        m.chatter([
          { kbm: 'Drive with [[key:KeyW]][[key:KeyA]][[key:KeyS]][[key:KeyD]]. Follow the <b>yellow line</b> on the radar.', pad: 'Steer with [[LS]], [[car:gas]] gas, [[car:brake]] brake. Follow the <b>yellow line</b> on the radar.', touch: 'Steer with the left thumb. GAS and BRAKE are on the right. Follow the <b>yellow line</b> on the radar.' },
          3.5,
          [['SAINT', 'Ha! Listen to that! Four minutes, two bags, and the best wheelman on this coast!']],
          () => { air = scriptedHeli(m, () => P, { h: 44, r: 28, from: car.yaw + Math.PI }); },
          [['DEKE', 'They got a chopper up, Saint.'], ['SAINT', 'Let them film it. Vin! The docks. Halcyon. The clean car is waiting.']],
          4,
          { kbm: '[[key:Space]] is the handbrake. Tap it going into a corner to swing the tail round.', pad: '[[car:handbrake]] is the handbrake. Tap it going into a corner to swing the tail round.', touch: 'DRIFT pulls the handbrake. Tap it going into a corner to swing the tail round.' },
          2,
          [['DANNY', 'They knew. How did they know?'], ['SAINT', 'His first night out, and the kid is asking the right question.'], ['VINCENT', 'Danny. Seatbelt. Marcus, less sermon.']],
          6,
          { kbm: 'Hold [[key:KeyC]] to look behind you.', pad: 'Hold [[car:lookBack]] to look behind you.', touch: 'Hold REAR to look behind you.' },
          3,
          [['DANNY', 'Vin, I have to tell you something.'], ['VINCENT', 'Tell me when we\'re not doing ninety.'], ['SAINT', 'That\'s my boy. Eyes up, foot down. I love this. God help me, I love this.']],
          9,
          [['DISPATCH', 'Suspect vehicle eastbound, approaching the port. All units, he is not stopping.', { fx: 'radio' }], ['DEKE', 'He never stops. That\'s the whole point of him.']],
        ]);
        // the warehouse: the car brakes into the kerb by itself and the scene picks up from the follow camera
        await m.arrive(hp.park, { r: 8, text: 'Get the crew to the <b>switch car</b> at Halcyon Imports, by the docks.', vehicle: car, stop: true, park: true, yaw: hp.parkYaw });
        m.clearFail(bail); cops.remove(); if (air) air.stop();

        // ---- the switch: somebody has to go loud
        m.cine(true, { blend: 1.2 }); introStage = 2; m.mood('storm');
        car.vx = car.vz = 0; car.angVel = 0;
        const sw = m.driven('calder', hp.park.x - 10.5, hp.park.z, hp.parkYaw, { kind: 'hale' }, { color: 0x6a6f78 }); sw.drv.halt(99999); sw.drv.ignoreTraffic = true;
        P.leaveVehicle(true); for (const p of [saint, deke, danny]) p.leaveVehicle(-1);
        const vm = at(hp, 1.0, -1.6), sm = at(hp, 1.0, 1.1), dm = at(hp, 2.1, -3.2), km = at(hp, 2.2, -7.6);
        // wide and wet: the warehouse, two cars nose to tail, the crew spilling out into the rain and onto their marks
        m.establish(hp, { r: 30, h: 13, r1: 12, h1: 2.6, dur: 7, lookY: 1.2, sweep: 0.25 });
        m.walk(P, vm.x, vm.z, { timeout: 3 }); m.walk(saint, sm.x, sm.z, { timeout: 3 }); m.walk(danny, dm.x, dm.z, { timeout: 3 });
        const dw = m.walk(deke, km.x, km.z, { wait: false, then: () => { deke.ch.weapon = 'none'; m.pose(deke, animOr('lean', 'idle')); } });
        await m.say('SAINT', 'Out. Bags in the grey one. Move.', { ch: saint.ch });
        face(P, saint); face(saint, P); face(danny, P);
        await Promise.race([dw, m.wait(2.2)]); deke.faceTarget = P; // he says it once he has stopped and turned round, not over his shoulder on the move
        m.frame('cu', deke, P, { dur: 6 });
        await m.say('DEKE', 'Whole district lit up before we touched the glass, boss. Somebody sang.', { ch: deke.ch });
        // Saint hands the bag off to Deke and turns on Vincent
        saint.ch.weapon = 'none';
        await m.talk({ VINCENT: P, SAINT: saint, DANNY: danny }, [
          ['SAINT', 'Somebody did. And we will have that conversation another night.', { shot: 'cu', to: 'VINCENT', expr: 'angry', push: 0.1 }],
          ['SAINT', 'Here is tonight. Two cars. One goes quiet. One goes loud, and drags every badge in this city behind it.', { shot: 'ots', to: 'VINCENT', gest: 'point' }],
          ['VINCENT', 'And the loud one doesn\'t come home.', { shot: 'cu', to: 'SAINT' }],
          ['SAINT', 'The loud one needs a driver they will chase to the end of the earth. I only know one.', { shot: 'two', to: 'VINCENT' }],
          ['DANNY', 'No. No, Vin, don\'t. We all fit in the grey one. We all go.', { shot: 'cu', to: 'VINCENT', expr: 'fear' }],
          ['VINCENT', 'Danny. Get in the car.', { shot: 'ots', to: 'DANNY' }],
          ['DANNY', 'This is my fault.', { shot: 'ecu', to: 'VINCENT', expr: 'fear', gest: '', push: 0.15 }],
          ['VINCENT', 'It\'s nobody\'s fault. It\'s the job.', { shot: 'cu', to: 'DANNY' }],
          ['VINCENT', 'He goes to school, Marcus. He never holds a bag again. Say it.', { shot: 'ots', to: 'SAINT', gest: 'point' }],
          ['SAINT', 'On my mother. He\'s my blood now. Same as you.', { shot: 'cu', to: 'VINCENT', expr: 'neutral' }],
          ['SAINT', 'Somebody has to hold the wheel when the music stops, Vin. It was always going to be you.', { shot: 'low', to: 'VINCENT' }],
          ['SAINT', 'I will have a lawyer at the precinct before your prints are dry.', { shot: 'cu', to: 'VINCENT', expr: 'smile' }],
          ['VINCENT', 'Sure you will.', { shot: 'ecu', to: 'SAINT', gest: '' }],
        ], { face: false });
        // they leave him there: hold on Vincent while the grey car pulls away behind him
        m.walk(saint, sw.v.x + 1, sw.v.z - 1.8, { run: false, wait: false }); m.walk(deke, sw.v.x - 1, sw.v.z - 1.8, { wait: false });
        m.shot({ x: sw.v.x + 9, y: 1.4, z: sw.v.z + 6 }, { x: sw.v.x, y: 1.1, z: sw.v.z }, { toLook: { x: sw.v.x - 30, y: 1.0, z: sw.v.z }, dur: 6.5, fov: 38, sway: 0.5, light: danny });
        await m.walk(danny, sw.v.x, sw.v.z - 1.9, { timeout: 5 });
        for (const p of [saint, deke, danny]) { p.enterVehicle(sw.v, 1 + [saint, deke, danny].indexOf(p)); }
        sw.drv.haltT = 0; sw.drv.setRoute([{ x: hp.park.x - 120, z: hp.park.z }, { x: hp.park.x - 260, z: hp.park.z }], 17);
        if (G.audio) G.audio.play('wanted', 0.6);
        m.frame('back', P, sw.v.driver && sw.v.driver.ch ? sw.v.driver : null, { dur: 4, still: true });
        await m.wait(1.9);
        m.frame('cu', P, null, { dur: 6, push: 0.18 });
        await m.say('VINCENT', 'Okay. Loud.', { ch: P.ch });
        P.enterVehicle(car, true);
        m.cine(false);
        m.onCleanup(() => { if (!sw.v.removed) G.vehicles.removeVehicle(sw.v); });
      } else {
        await m.fade(0, 0.8);
      }

      // ---- going loud: every siren in the city, and Air One overhead
      const cops2 = scriptedCops(m, 4, 55);
      const air2 = scriptedHeli(m, () => P, { h: 40, r: 24, from: car.yaw + 2 });
      const bail2 = m.leash(() => (P.vehicle === car ? 0 : dist2(P.x, P.z, car.x, car.z)), 25, 'You were supposed to be the one they chased.', 'You are the one they chase. <b>Get back in the car.</b>');
      const end = { x: 1300, z: 1500 };
      m.chatter([
        'The longer they chase you, the further Danny gets. <b>Make them look at you.</b>',
        3,
        [['DISPATCH', 'Black Brigand northbound from the docks. All units converge. Air One has the eye.', { fx: 'radio' }], ['VINCENT', 'That\'s it. Everybody look at me.']],
        7,
        [['DISPATCH', 'Spike strip going down at Fifteenth and Carver. He is driving straight into it.', { fx: 'radio' }]],
      ]);
      await m.arrive(end, { r: 14, text: 'Go loud. Drag the cops <b>away from the docks</b>.', vehicle: car });
      m.clearFail(bail2);
      // the end of the road: the car slews into the blockade in slow motion
      m.cine(true); cops2.stop(); m.mood('storm');
      car.vx *= 0.35; car.vz *= 0.35; car.angVel += 1.6; car.handbrake = true; if (G.audio) G.audio.play('crash', 0.8); G.cam.shake(0.8);
      for (const [ox, oz, yw] of [[-15, -3, 1.2], [15, 4, -1.2], [2, -16, 0.4]]) { const c = m.vehicle('cruiser', car.x + ox, car.z + oz, yw, { siren: true, lights: true, owner: 'police' }); c.siren = true; }
      G.timeScale = 0.3;
      m.carShot(car, 'wheel', { dur: 3, sway: 0.9 });
      await m.wait(0.55);
      G.timeScale = 1;
      m.orbit({ x: car.x, z: car.z }, { r: 9, r1: 20, h: 1.6, h1: 17, a0: car.yaw + 2.6, a1: car.yaw + 3.6, dur: 15, fov: 38, fov1: 46, lookY: 0.9, sway: 0.2 });
      await m.wait(1.2);
      await m.say('COP', 'Driver! Engine off! Hands out the window! Do it now!', { fx: 'radio' });
      sting('sad');
      m.carShot(car, 'side', { dur: 7, fov: 30, fov1: 25 });
      await m.say('VINCENT', 'Saint\'s lawyer never showed. Neither did Saint.');
      // through the glass, the red and blue crawling over his face, pushing in as he says it
      m.carShot(car, 'windscreen', { dur: 7, fov: 30, fov1: 22 });
      await m.say('VINCENT', 'I did five years. Danny wrote me forty letters. I answered three.');
      await m.fade(1, 1.4); air2.stop();
      P.leaveVehicle(true); P.ch.visible = false;
      for (const p of m.peds) if (!p.removed) G.peds.remove(p);
      for (const v of m.vehicles) if (!v.removed) G.vehicles.removeVehicle(v);

      // ---- five years later: the city, and the title
      G.menus.titleCard('FIVE YEARS LATER', 'Port Valencia · 2026');
      if (G.audio) G.audio.setMusic('menu'); sting('title');
      G.sky.setTime(6.35); G.sky.setWeather('cloudy', true, true); G.sky.timeScale = 1 / 200;
      P.teleport(1300, 1880, 0); P.ch.visible = false;
      await m.wait(3.0);
      await m.fade(0, 1.6);
      m.shot({ x: 1560, y: 30, z: 2330 }, { x: 1300, y: 34, z: 2050 }, { fov: 46, to: { x: 1470, y: 46, z: 2240 }, toLook: { x: 1100, y: 60, z: 1200 }, dur: 9, ease: false, sway: 0.15 });
      G.menus.credit('Port Valencia', 'A city built on water, money and silence');
      await m.say('VINCENT', 'The letters stopped in March.', { dur: 4.2 });
      G.menus.credit('', '');
      P.teleport(520, 900, 0); P.ch.visible = false;
      m.shot({ x: -150, y: 26, z: 1120 }, { x: 300, y: 30, z: 900 }, { fov: 48, to: { x: -60, y: 34, z: 1040 }, toLook: { x: 860, y: 110, z: 860 }, dur: 9, ease: false, sway: 0.15 });
      G.menus.credit('A story of', 'Brothers, debts and a getaway car');
      await m.say('VINCENT', 'Danny never missed a week. Not once in five years. Then nothing.', { dur: 4.6 });
      G.menus.credit('', '');
      m.shot({ x: 700, y: 150, z: 1250 }, { x: 860, y: 150, z: 850 }, { fov: 42, to: { x: 760, y: 190, z: 1120 }, toLook: { x: 860, y: 220, z: 850 }, dur: 8, ease: false, sway: 0.15 });
      G.menus.titleCard('STATE OF CORRUPTION', 'Port Valencia · 2026', true);
      await m.say('VINCENT', 'So I came home to ask this city what it did with my brother.', { dur: 4.8 });
      await m.wait(0.6);
      await m.fade(1, 0.9);
      G.menus.credit('', ''); G.menus.card.className = 'title-card';
      m.cine(false); P.ch.visible = true;
      if (G.audio) G.audio.setMusic('off');
    } });

  // ====================================================================== 1 · WELCOME HOME
  def({ id: 'welcome', title: 'Welcome Home', sub: 'The Narrows', act: 'Act One', passNote: 'Safehouse unlocked: the walk-up above Rosa\'s.',
    onPass: () => { S.after('welcome'); G.economy.unlockProperty('safe1'); },
    restart() { const p = at(POI.busdepot, 1.6); G.player.teleport(p.x, p.z, 0); },
    async run(m, opts) {
      const P = m.P, depot = POI.busdepot, rp = POI.rosa, gp = POI.crossauto;
      G.sky.locked = false; G.sky.timeScale = 1 / 60; if (m.before(1)) G.sky.setTime(8.1); G.sky.setWeather('clear', true, false);
      P.health = P.maxHealth; G.police.clear(); G.hud.setVisible(true);
      const stop = at(depot, 1.6), bx = depot.park.x + depot.dir.x * 2, bz = depot.park.z;
      if (m.before(1)) {
        if (!opts.retry) {
          // the bus pulls in
          P.teleport(stop.x, stop.z, 0); P.ch.visible = false;
          m.cine(true);
          const fx0 = Math.sin(depot.parkYaw), fz0 = Math.cos(depot.parkYaw), sx0 = depot.dir.x, sz0 = depot.dir.z;
          const bus = m.driven('metro', bx - fx0 * 40, bz - fz0 * 40, depot.parkYaw, { kind: 'worker' }, { color: 0x2a6a9a }); bus.drv.ignoreTraffic = true; bus.drv.setRoute([{ x: bx, z: bz }], 10);
          // open on movement: low in the far lane, the bus rolling at us down a street that goes on for blocks, the lens
          // panning with it as it pulls in to the kerb
          const c0 = { x: bx + fx0 * 15 - sx0 * 2.5, y: groundHeight(bx, bz) + 0.7, z: bz + fz0 * 15 - sz0 * 2.5 };
          m.shot(c0, { x: bus.v.x, y: 1.6, z: bus.v.z }, { to: { x: c0.x - sx0 * 0.6 - fx0 * 1.4, y: c0.y + 0.55, z: c0.z - sz0 * 0.6 - fz0 * 1.4 }, lookEnt: bus.v, lookH: 1.7, dur: 6.5, fov: 34, sway: 0.4, light: null, kind: 'establish' });
          m.credit('The Narrows', 'Five years later', 3.6);
          await m.fade(0, 1.0);
          await m.until(() => dist2(bus.v.x, bus.v.z, bx, bz) < 5 || m.skipTalk, 5.5);
          bus.drv.halt(99999); bus.v.x = bx; bus.v.z = bz; bus.v.vx = bus.v.vz = 0; bus.v.locked = true;
          if (G.audio) G.audio.playAt('door', bx, 1, bz, 0.8);
          await m.wait(0.35);
          // he steps down off the bus and looks at the street he grew up on
          const off = { x: stop.x - depot.dir.x * 1.4, z: stop.z - depot.dir.z * 1.4 };
          m.put(P, off.x, off.z, Math.atan2(depot.dir.x, depot.dir.z)); P.ch.visible = true;
          m.frame('low', P, null, { dur: 7 });
          // two steps out onto the pavement, and he turns to look back up the street he grew up on (and the close-up gets
          // the whole street behind him instead of the depot wall)
          await m.walk(P, stop.x + depot.dir.x * 0.6, stop.z + depot.dir.z * 0.6, { timeout: 3 });
          m._pTurn = { x: P.x - fx0 * 30, z: P.z - fz0 * 30 }; await m.wait(0.5);
          m.frame('cu', P, null, { dur: 8, push: 0.1 });
          await m.say('VINCENT', 'Five years. They moved the bus stop, and nothing else.', { ch: P.ch });
          m.cine(false);
        } else {
          const bus = m.vehicle('metro', bx, bz, depot.parkYaw, { color: 0x2a6a9a }); bus.locked = true;
          await m.fade(0, 1.0);
        }
        m.help({ kbm: 'Move with [[key:KeyW]][[key:KeyA]][[key:KeyS]][[key:KeyD]]. Hold [[key:ShiftLeft]] to sprint. Move the mouse to look.', pad: 'Move with [[LS]] and look with [[RS]]. Click [[foot:sprint]] to sprint.', touch: 'Left thumb moves. Drag the right side of the screen to look around.' }, 10);
        // the diner's door is the trigger: he reaches it, the camera falls in beside him, and he pushes in
        await m.door(rp, { text: 'Walk to <b>Rosa\'s Diner</b>.', r: 3 });
        await toDoor(m, rp);

        // ---- the diner: Rosa is behind the counter; he takes the stool in front of her
        await onSet(m, 'diner', rp, async (I, X, Z) => {
          const rosa = cast(m, 'rosa', ...I.at(7, 1.5), I.yaw(Math.PI));
          m.put(P, ...I.at(7, 8.3), I.yaw(Math.PI));
          m.shot(I.p3(2.2, 1.9, 8.8), I.p3(7, 1.3, 2.2), { to: I.p3(3.6, 1.7, 7.6), dur: 10, fov: 44, sway: 0.3, light: rosa });
          await m.fade(0, 0.6);
          const w = m.walk(P, ...I.at(7.8, 4.6));
          m.stage({ VINCENT: P, ROSA: rosa }, { face: false, noMaster: true });
          await m.d('ROSA', 'Kitchen opens at six. Coffee\'s a dollar. I don\'t break fifties.', { shot: 'hold', gest: '', noTurn: true });
          await w;
          m.track(P, { side: 1, dist: 2.2, ahead: -0.4, fov: 30, dur: 6 });
          await m.d('VINCENT', 'Still a dollar. You\'re going to go broke, Rosa.', { shot: 'hold' });
          // she turns round at the voice
          await m.d('ROSA', 'Vincent Cross.', { shot: 'ecu', gest: '', do: () => { rosa.yaw = I.yaw(0); rosa.ch.yaw = rosa.yaw; if (G.audio) G.audio.play('clink', 0.6); }, pause: 0.5, push: 0.12 });
          await m.d('ROSA', 'Five years. Not one phone call. I should throw this mug at your head.', { shot: 'cu', expr: 'angry', gest: 'point' });
          await m.d('VINCENT', 'You\'d miss. You always pull left.', { shot: 'ots' });
          await m.d('ROSA', 'Sit down before I change my mind. You look like they fed you cardboard.', { shot: 'cu', expr: 'smile', after: () => { m.seat(P, ...I.at(7.8, 3.85), I.yaw(Math.PI), { y: 0.25 }); if (G.audio) G.audio.play('drink', 0.5); } });
          await m.d('VINCENT', 'Where\'s Danny? He stopped writing in March. I went by his place. Somebody else\'s name on the bell.', { shot: 'two' });
          await m.d('ROSA', 'Three weeks ago he came in at closing. Wouldn\'t sit. Kept looking at the window.', { shot: 'ots', expr: 'sad' });
          await m.d('ROSA', 'He said, Rosa, if Vin comes home, tell him I tried to fix it. Then he left his pie. Danny has never once left his pie.', { shot: 'cu', expr: 'sad', push: 0.1 });
          await m.d('VINCENT', 'Fix what?', { shot: 'ecu', gest: '' });
          await m.d('ROSA', 'He wouldn\'t say. He keeps the books for that Meridian company. The ones tearing down the waterfront.', { shot: 'ots', gest: 'shrug' });
          await m.d('VINCENT', 'And Dad\'s garage. I saw the sign from the bus.', { shot: 'cu' });
          await m.d('ROSA', 'The bank sold the note to Meridian. Marcus Hale\'s boys run it now. They strip stolen cars where your father fixed mine for free.', { shot: 'cu', expr: 'angry' });
          await m.d('VINCENT', 'Saint.', { shot: 'ecu', gest: '', expr: 'angry', push: 0.15 });
          await m.d('ROSA', 'Nobody calls him Marcus anymore. He owns half this city and rents the other half. Do not go over there angry, mijo.', { shot: 'ots', gest: 'point' });
          await m.d('VINCENT', 'I\'m not angry. I just want to see my father\'s car.', { shot: 'cu', expr: 'neutral' });
          await m.d('ROSA', 'That is exactly what your father looked like when he was angry.', { shot: 'two', gest: 'shake', expr: 'sad' });
        });
        G.economy.earn(150, 'Rosa slipped you some cash');
        m.checkpoint(1, 'Rosa\'s Diner');
      }
      m.help({ kbm: 'Stand next to any vehicle and press [[key:KeyF]] to take it. Or walk — it\'s three blocks.', pad: 'Stand next to any vehicle and press [[foot:action]] to take it. Or walk — it\'s three blocks.', touch: 'Stand next to a vehicle and tap ENTER to take it. Or walk — it\'s three blocks.' }, 10);

      // ---- Cross Auto
      let car = null;
      if (m.before(2)) {
        car = m.vehicle('brigand', gp.park.x + 9, gp.park.z, gp.parkYaw, { color: 0x1a1a1e }); car.locked = true;
        const dk0 = at(gp, 0.3, 1.6), deke = cast(m, 'deke', dk0.x, dk0.z, gp.faceYaw, { anim: 'lean', noFlee: true });
        const g1 = at(gp, 0.8, -2.8), g2 = at(gp, 1.4, 4.4);
        const t1 = m.enemy(g1.x, g1.z, 'hale', 'fists', { health: 70, hostile: false, anim: 'smoke' }), t2 = m.enemy(g2.x, g2.z, 'hale', 'bat', { health: 60, hostile: false });
        t1.yaw = t2.yaw = gp.faceYaw; t1.alertRange = 0; t2.alertRange = 0;
        // an invisible volume across the forecourt: walk or drive into it and the scene picks up where he stands
        await m.arrive(at(gp, 6), { r: 10, text: 'Go to <b>Cross Auto</b> on Mercy Ave.', pull: true });
        m.cine(true, { blend: 1.1 });
        if (P.inVehicle) P.leaveVehicle(true);
        const vp = at(gp, 1.7, -1.3), wk = m.walk(P, vp.x, vp.z, { timeout: 8 });
        // over his shoulder as he walks up to his father's car, Deke leaning on it like he paid for it
        m.frame('back', P, deke, { dur: 10, still: true }); G.menus.credit('Mercy Avenue', 'Cross Auto');
        deke.faceTarget = P; t1.faceTarget = P; t2.faceTarget = P;
        await m.say('VINCENT', 'A seventy-one Brigand. Dad rebuilt that engine twice. I rebuilt it once, and he rebuilt it again to fix what I did.', { ch: P.ch });
        G.menus.credit('', '');
        await wk; face(P, deke);
        await m.talk({ VINCENT: P, DEKE: deke }, [
          ['DEKE', 'Shop\'s closed, pal. Under new management.', { anim: 'lean', shot: 'low' }],
          ['VINCENT', 'You\'re leaning on a Cross family car.', { shot: 'ots' }],
          ['DEKE', 'Cross. No kidding. You\'re the wheelman. The one who went loud.', { anim: 'idle', shot: 'cu', expr: 'smile' }],
          ['DEKE', 'Five years I\'ve been hearing about you. Vin would have made that light. Vin never scratched a fender.', { shot: 'ots', gest: 'point' }],
          ['DEKE', 'You know what I think? I think a legend is just a guy who got caught.', { shot: 'low', expr: 'angry', push: 0.1 }],
          ['VINCENT', 'You talk a lot for a man standing next to my car.', { shot: 'cu' }],
          ['DEKE', 'Saint said you\'d crawl back. He said be nice. He didn\'t say how nice.', { shot: 'two', gest: 'shrug' }],
          ['VINCENT', 'Then let\'s find out.', { shot: 'ecu', gest: '', push: 0.18 }],
        ]);
        // his own car stands down the block from the start of the fight (so it does not appear when he runs for it)
        const route = [at(gp, 4, 16), at(gp, 6.5, 42), at(gp, 4.5, 72)], dc = m.vehicle('mesa', route[2].x, route[2].z, gp.faceYaw + Math.PI / 2, { color: 0x101014 }); dc.locked = true;
        m.cine(false);
        deke.stand(animOr('arms', 'idle')); t1.idleAnim = null; t2.idleAnim = null; t1.attack(P); t2.attack(P); t2.showWeapon(true);
        m.radio('DEKE', 'Go on, then. Show the legend how we do customer service.', null);
        m.help({ kbm: '[[key:LMB]] to throw punches. Stay close and keep swinging.', pad: '[[foot:fire]] to throw punches. Stay close and keep swinging.', touch: 'Tap the red button to throw punches. Stay close.' }, 8);
        await m.killAll([t1, t2], 'Deal with <u>Hale\'s men</u>.');
        // Deke bolts for his own car down the block: a short foot chase, if you want it
        let leg = 0; const nextLeg = () => { if (deke.removed) return; if (leg < route.length) { const q = route[leg++]; deke.goTo(q.x, q.z, true, nextLeg, 1.2); } };
        deke.runSpeed = 5.3; nextLeg(); car.locked = false;
        m.radio('DEKE', 'Keep it! Keep the car, legend! See how far you get in it!', null);
        const db = m.blip(deke, 'target', 'Deke', false);
        m.objective('<u>Deke</u> is running for his car. <b>Catch him</b> — or let him go and take the Brigand.');
        m.help({ kbm: 'Hold [[key:ShiftLeft]] to sprint.', pad: 'Click [[foot:sprint]] to sprint.', touch: 'Push the stick all the way to sprint.' }, 5);
        await m.until(() => dist2(P.x, P.z, deke.x, deke.z) < 2.3 || leg >= route.length && deke.state !== 'goto' || P.vehicle === car, 30);
        m.unblip(db);
        if (dist2(P.x, P.z, deke.x, deke.z) < 2.6 && !P.inVehicle) {
          // caught him against his own car door
          m.cine(true);
          deke.stand('cower'); face(deke, P); face(P, deke);
          m.stage({ VINCENT: P, DEKE: deke }, { face: false });
          await m.d('DEKE', 'Okay! Okay. Keys are in it. They\'re always in it. Saint says nobody\'s stupid enough.', { shot: 'high', expr: 'fear', anim: 'cower' });
          await m.d('VINCENT', 'Tell Saint I said hello. Tell him I\'m home.', { shot: 'low', gest: 'point', push: 0.12 });
          m.unstage(); m.cine(false);
          deke.stand('idle'); deke.goTo(route[2].x + 60, route[2].z + 40, true, (p) => p.exitOut(), 3);
          m.reward(300, 15); G.hud.toast('CAUGHT DEKE', '+$300', '#9fe38a', 2.5); S.flags.caughtDeke = true;
        } else if (!deke.removed) { deke.goTo(route[2].x + 60, route[2].z + 40, true, (p) => p.exitOut(), 3); }
        m.help({ kbm: 'Drive with [[key:KeyW]][[key:KeyA]][[key:KeyS]][[key:KeyD]]. [[key:Space]] is the handbrake. [[key:KeyC]] looks behind.', pad: '[[car:gas]] gas, [[car:brake]] brake, [[car:handbrake]] handbrake. [[car:lookBack]] looks behind.', touch: 'Steer with the left thumb. GAS and BRAKE are on the right. DRIFT pulls the handbrake.' }, 12);
        await m.enterVehicle(car, 'Take your father\'s <b>Brigand</b>.');
        car.owner = 'player';
        m.checkpoint(2, 'Your father\'s car');
        m.banter([['DEKE', 'Yeah, police? Some psycho just jacked a car at Cross Auto. Black Brigand. He went east. Take your time.', { fx: 'phone' }], ['VINCENT', 'Still starts on the first turn. Hello, old girl.']]);
        await m.wait(1.5);
      } else car = P.vehicle;
      G.police.setLevel(1); G.police.lastSeen.x = P.x; G.police.lastSeen.z = P.z;
      m.help('The stars are your <b>wanted level</b>. Get out of sight and stay there until they stop flashing. More stars means more cops, and they stop asking nicely.', 12);
      await m.loseWanted('Lose the <b>cops</b>.');
      // pull up outside: a faint parking bay on the kerb, the car eases in, and he walks in through the door
      await m.arrive(rp.park, { r: 6, text: 'Drive back to <b>Rosa\'s</b>.', stop: true, park: true, yaw: rp.parkYaw });
      await toDoor(m, rp);

      // ---- the booth: she slides a plate across and sits down opposite him
      await onSet(m, 'diner', rp, async (I, X, Z) => {
        const rosa = cast(m, 'rosa', ...I.at(9.6, 4.4), I.yaw(Math.PI / 2));
        m.seat(P, ...I.at(12.6, 5.25), I.yaw(0));
        m.shot(I.p3(8.4, 1.6, 8.2), I.p3(12.6, 1.0, 6.0), { to: I.p3(9.2, 1.4, 7.4), dur: 8, fov: 40, sway: 0.3, light: P });
        await m.fade(0, 0.6); sting('warm');
        await m.walk(rosa, ...I.at(11.4, 6.9), { timeout: 4 });
        if (G.audio) G.audio.play('clink', 0.5);
        m.seat(rosa, ...I.at(12.6, 6.75), I.yaw(Math.PI));
        await m.talk({ VINCENT: P, ROSA: rosa }, [
          ['ROSA', 'You went over there angry.', { shot: 'two', gest: '' }],
          ['VINCENT', 'I went over there polite. It didn\'t take.', { shot: 'cu' }],
          ['ROSA', 'Eat. The room upstairs is yours. The lock works. The radiator does not. Coffee is at five.', { shot: 'ots' }],
          ['VINCENT', 'I can\'t pay you yet.', { shot: 'cu' }],
          ['ROSA', 'Did I ask? Your father carried my tab for eleven years. Sit there and be carried.', { shot: 'cu', gest: 'point', expr: 'smile' }],
          ['ROSA', 'Danny has a friend. Skinny boy, talks like a race announcer. Jax. He has a garage in Ironside. If your brother told anybody anything, he told that one.', { shot: 'ots' }],
          ['VINCENT', 'Thank you, Rosa.', { shot: 'cu' }],
          ['ROSA', 'Don\'t thank me. Find him. And Vincent. Whatever he tried to fix. Let him tell you himself. Promise me.', { shot: 'ecu', expr: 'sad', gest: '', push: 0.12 }],
          ['VINCENT', 'Sure.', { shot: 'cu', gest: 'nod' }],
        ], { face: false });
      });
      m.reward(250, 25); void car;
    } });

  // ====================================================================== 2 · LOOSE THREADS
  def({ id: 'threads', title: 'Loose Threads', sub: 'Ironside', act: 'Act One', passNote: 'Iron Sights will sell you the heavy stock now, at member prices.',
    onPass: () => { S.after('threads'); },
    restart() { const p = at(POI.jax, 4); G.player.teleport(p.x, p.z, POI.jax.faceYaw + Math.PI); },
    async run(m) {
      const P = m.P, jp = POI.jax, st = POI.storage, sp = at(jp, 2.7), unit = at(st, 1.5, 14);
      let jax = null;
      if (m.before(1)) {
        // Jax, on his knees at somebody's front wheel; he does not look up until he hears the voice
        const j0 = at(jp, 0.3); jax = cast(m, 'jax', j0.x, j0.z, jp.faceYaw, { anim: 'kneel' });
        await opening(m, jax, { name: 'JAX', notice: false, dist: 2.1, mark: m.giver ? null : sp, est: [jp, { r: 26, h: 9, r1: 11, h1: 1.9, dur: 7, lookY: 1.2, credit: ['Ironside', 'Wrench Works'] }], estHold: 3.2 });
        m.frame('profile', jax, null, { dur: 6 });
        await m.talk({ VINCENT: P, JAX: jax }, [
          ['JAX', 'We\'re closed unless you\'re bleeding oil.', { shot: 'hold', gest: '', noTurn: true }],
          ['JAX', 'Oh. Oh, no way. You\'re him. You\'re taller in the stories.', { shot: 'cu', anim: 'idle', expr: 'smile' }],
          ['VINCENT', 'You\'re Jax.', { shot: 'ots' }],
          ['JAX', 'Jackson Okoro-Bell. Wrench Works. Best tune in Ironside, worst credit in Port Valencia. Danny talked about you constantly. It was honestly a lot.', { gest: 'wave', shot: 'two' }],
          ['VINCENT', 'When did you see him?', { shot: 'cu' }],
          ['JAX', 'Three weeks back. He hadn\'t slept. Kept saying the numbers at work were wrong on purpose. Like somebody wanted them wrong.', { expr: 'sad', shot: 'ots' }],
          ['JAX', 'He gave me a key. Storage unit, U-Lock on Tillman, number fourteen. He said if my brother comes home, he gets this. Nobody else. Not Saint, not cops, not God.', { shot: 'cu', push: 0.08 }],
          ['VINCENT', 'You didn\'t look?', { shot: 'cu' }],
          ['JAX', 'I fix cars, man. I don\'t open boxes that scare accountants.', { gest: 'shrug', shot: 'cu' }],
          // he digs a pistol out of a toolbox and holds it out grip first
          ['JAX', 'Here. You\'re going to want this. It\'s clean, it\'s registered to a dead guy, and it pulls a little left.', { shot: 'two', gest: '', do: () => { jax.ch.weapon = 'pistol'; } }],
          ['VINCENT', 'Everything in this town pulls left.', { shot: 'cu', do: () => { jax.ch.weapon = 'none'; m.armed = true; P.ch.weapon = 'pistol'; } }],
        ]);
        m.armed = false;
        m.cine(false); G.combat.give('pistol', 48); G.hud.pickupText('P9 Pistol acquired');
        backToWork(jax, 'kneel');
        m.help({ kbm: '[[key:Digit1]]–[[key:Digit8]] or the mouse wheel switches weapons. Hold [[key:RMB]] to aim, [[key:LMB]] to fire, [[key:KeyR]] to reload.', pad: 'Tap [[foot:wheel]] for the next weapon, hold it for the wheel. Hold [[foot:aim]] to aim, [[foot:fire]] to fire, [[foot:reload]] to reload.', touch: 'WPN switches weapons. Hold the red button to fire — your aim snaps to the nearest threat.' }, 12);
        // Tillman Street is a drive: if his own car is not close by, Jax lends him the shop runabout
        { const lv = P.lastVehicle; if (!lv || lv.removed || lv.dead || dist2(lv.x, lv.z, P.x, P.z) > 60) { const lp = at(jp, 7, -6); const loan = m.vehicle('calder', lp.x, lp.z, jp.faceYaw + Math.PI / 2, { color: 0x3a5a78 }); loan.locked = false; loan.owner = 'player'; m.banter([['JAX', 'Take the blue Calder out front. It\'s a loaner. Everything in here is a loaner, technically.']]); } }
        // the shutter of unit 14 is the trigger; its padlock catches the light as he comes down the row
        await m.arrive(unit, { r: 2.4, text: 'Search <b>unit 14</b> at U-Lock Storage.', onFoot: true, cue: 'glint', h: 1.05 });
        // ---- the unit: shutter up, the letter
        m.cine(true, { blend: 0.9 });
        m.walk(P, unit.x, unit.z, { timeout: 1.6, yaw: st.faceYaw + Math.PI, anim: 'kneel' }); if (G.audio) G.audio.play('door', 0.6);
        // out on the row, the shutter going up and him kneeling into the dark of the unit, the camera drifting in
        { const ax = st.dir.z, az = -st.dir.x; m.shot({ x: unit.x + st.dir.x * 4.2 + ax * 2.6, y: 1.6, z: unit.z + st.dir.z * 4.2 + az * 2.6 }, { x: unit.x, y: 0.9, z: unit.z }, { to: { x: unit.x + st.dir.x * 3.0 + ax * 1.8, y: 1.3, z: unit.z + st.dir.z * 3.0 + az * 1.8 }, dur: 9, fov: 36, sway: 0.4, light: P, comp: { a: P, sx: 0.12, sy: 0.02 } }); }
        await m.say('VINCENT', 'My name on the envelope. He still dots the i with a circle.', { ch: P.ch });
        // over his shoulder, down onto the letter in his hands
        { const fx = Math.sin(P.yaw), fz = Math.cos(P.yaw), lx = fz, lz = -fx, by = P.y;
          m.shot({ x: P.x - fx * 0.95 + lx * 0.8, y: by + 1.45, z: P.z - fz * 0.95 + lz * 0.8 }, { x: P.x + fx * 0.45, y: by + 0.7, z: P.z + fz * 0.45 }, { to: { x: P.x - fx * 0.8 + lx * 0.72, y: by + 1.38, z: P.z - fz * 0.8 + lz * 0.72 }, dur: 9, fov: 36, sway: 0.3, light: P, focus: 1.0 }); } // over his shoulder, not over the crown of his head
        P.ch.weapon = 'phone'; m.armed = true; sting('sad');
        await m.say('DANNY', 'Vin. If you are reading this, I was right, and I am sorry. About more than you know.');
        m.frame('cu', P, null, { dur: 16, dist: 0.9, push: 0.12 });
        await m.say('DANNY', 'Meridian is washing the Harbor money through City Hall. I have the proof. A reporter named Elena Reyes has half. This laptop is the other half.');
        m.frame('profile', P, null, { dur: 10, push: 0.06 }); // a new angle for the second half of the letter
        await m.say('DANNY', 'Do not go to Saint. Whatever he tells you. Whatever he offers. I will explain everything. I should have explained it five years ago.');
        m.frame('ecu', P, null, { dur: 6, push: 0.1 });
        await m.say('VINCENT', 'Five years ago you were nineteen, kid. What did you have to explain?', { ch: P.ch });
        m.armed = false; P.ch.weapon = 'none';
        m.cine(false); m.pose(P, 'idle');
        m.checkpoint(1, 'U-Lock Storage');
      }
      // ---- the ambush: two cars down Tillman, and a pair of rifles on the roof
      if (m.before(2)) {
        const u1 = gangCar(m, 'mesa', st.street.x + 120, st.street.z, -Math.PI / 2, 'hale', ['pistol', 'pistol', 'bat']), u2 = gangCar(m, 'calder', st.street.x - 130, st.street.z, Math.PI / 2, 'hale', ['pistol', 'pistol']);
        arriveAndDeploy(u1, st.street.x + 8, st.street.z); arriveAndDeploy(u2, st.street.x - 8, st.street.z);
        const roof = [rooftopGunman(m, at(st, -3, 4).x, at(st, -3, 4).z, 'rifle'), rooftopGunman(m, at(st, -3, 24).x, at(st, -3, 24).z, 'pistol')].filter(Boolean);
        for (const r of roof) r.attack(P);
        m.cine(true);
        m.shot({ x: unit.x + st.dir.x * 3 - st.dir.z * 2, y: 1.5, z: unit.z + st.dir.z * 3 + st.dir.x * 2 }, { x: u1.v.x, y: 1.0, z: u1.v.z }, { lookEnt: u1.v, lookH: 1.0, dur: 3, fov: 30, sway: 1.0, light: null });
        await m.wait(1.6);
        if (roof.length) { const r0 = roof[0]; m.shot({ x: P.x + st.dir.x * 1.5, y: P.y + 1.2, z: P.z + st.dir.z * 1.5 }, { x: r0.x, y: r0.y + 1.4, z: r0.z }, { lookEnt: r0, lookH: 1.2, dur: 2.5, fov: 30, sway: 1.1, light: null }); await m.say('THUG', 'That\'s him! Saint wants the laptop, and he wants him breathing! Mostly!', { ch: r0.ch }); }
        m.cine(false);
        m.banter([['VINCENT', 'Somebody paid a lot of men to sit on one storage unit.']]);
        const all = [...u1.crew, ...u2.crew, ...roof];
        m.objective('<u>Hale\'s men</u> found you. Fight your way out, or run.');
        m.help('Gunmen on the <b>roof</b>. Get under cover, or put the building between you and them.', 6);
        await m.until(() => all.every((p) => p.dead || p.removed) || dist2(P.x, P.z, st.front.x, st.front.z) > 260);
        m.checkpoint(2, 'Out of Tillman Street');
      }
      await m.loseWanted();
      // Jax is back at work at the garage: find him, walk up, and the scene starts where he is
      const j1 = at(jp, 0.6, 1.2); if (!jax || jax.removed) jax = cast(m, 'jax', j1.x, j1.z, jp.faceYaw, { anim: 'kneel' });
      await m.meet(jax, { text: 'Bring the laptop back to <b>Jax</b>.', name: 'Jax' });
      await opening(m, jax, { name: 'JAX', rise: true, noGreet: true, dist: 1.9 });
      await m.talk({ VINCENT: P, JAX: jax }, [
        ['JAX', 'Okay. Okay. That is military-grade. That is Danny being paranoid. Which, fair.', { do: () => { jax.ch.weapon = 'phone'; } }],
        ['JAX', 'I know a girl. Izzy. She cracks bank apps to relax. Give her a few days and a lot of energy drinks.', { gest: 'shrug' }],
        ['VINCENT', 'Saint had men sitting on that unit.'],
        ['JAX', 'For three weeks? Man. That\'s a lot of patience, for those guys.', { shot: 'ecu', expr: 'fear', gest: '' }],
        ['JAX', 'Hey. Saint\'s been asking around about you. Friendly. Which, with him, is the scary kind.', { shot: 'cu' }],
        ['VINCENT', 'Then I should go be friendly back.', { shot: 'cu', push: 0.1 }],
      ]);
      m.cine(false); m.reward(700, 40); G.economy.flags.gunshop = true;
    } });

  // ====================================================================== 3 · OLD FRIENDS
  def({ id: 'oldfriends', title: 'Old Friends', sub: 'Azure Beach', act: 'Act One',
    onPass: () => { S.after('oldfriends'); },
    restart() { const p = at(POI.elysium, 6); G.player.teleport(p.x, p.z, POI.elysium.faceYaw + Math.PI); },
    async run(m) {
      const P = m.P, ep = POI.elysium, jw = POI.jewel, hp = POI.halcyon;
      // walked up to the door at whatever hour it is; the night falls inside, where nobody can see the sky
      if (!m.giver) { G.sky.setTime(m.before(1) ? 21.2 : 21.6); } G.sky.locked = true;
      let car = null, c1 = null, c2 = null;
      const crew = (v) => { c1 = cast(m, 'deke', v.x + 2.5, v.z + 2, 0, { kind: 'hale', weapon: 'smg' }); c2 = m.ped({ x: v.x + 2.5, z: v.z - 2, kind: 'hale', name: 'Crew', invincible: true, weapon: 'shotgun' }); };
      if (m.before(1)) {
        // the door: neon, a queue, a bouncer built like a vending machine (out there already, if he walked up to him)
        const b0 = at(ep, 0.5, 1.3), bouncer = m.giver && m.giver.ped ? adopt(m, m.giver.ped) : m.ped({ x: b0.x, z: b0.z, yaw: ep.faceYaw, kind: 'hale', name: 'Bouncer', invincible: true, anim: 'idle' });
        if (bouncer.ch) bouncer.ch.gest = 'arms';
        if (!m.giver || !(m.giver.extras || []).length) for (let i = 0; i < 4; i++) { const q = at(ep, 1.4 + i * 0.1, -2.2 - i * 0.9); m.ped({ x: q.x, z: q.z, yaw: ep.faceYaw + Math.PI / 2, kind: 'club', anim: i % 2 ? 'phone' : 'talk', state: 'stand' }); }
        const sp = at(ep, 2.6);
        await opening(m, bouncer, { name: 'GUARD', mark: sp, wait: false, notice: false, noGreet: true, est: [ep, { r: 34, h: 14, r1: 13, h1: 2.0, dur: 8, lookY: 3.4, lookY0: 8, fov: 46, credit: ['Ocean Drive', 'Club Elysium'] }], estHold: 2.6,
          first: () => m.track(P, { side: -1, dist: 2.6, ahead: 2.2, fov: 34 }) });
        const wk = m.walks.length ? m.until(() => !m.walks.length, 8) : Promise.resolve();
        if (!m.giver) m.track(P, { side: -1, dist: 2.6, ahead: 2.2, fov: 34 });
        await m.say('VINCENT', 'Club Elysium. He always did like a name with a halo on it.', { ch: P.ch });
        await wk; face(P, bouncer); bouncer.faceTarget = P;
        m.stage({ VINCENT: P, GUARD: bouncer });
        await m.d('GUARD', 'List only, pal.', { shot: 'low' });
        await m.d('GUARD', 'Oh. Mister Hale said send you straight up. He said you\'d look hungry.', { shot: 'ots', gest: 'wave' });
        // inside: across the dance floor to the white sofa
        await onSet(m, 'vip', ep, async (I, X, Z) => {
          // under the fade: the doorman goes back to his door, and by the time Vincent comes out it is night
          G.peds.remove(bouncer); G.sky.setTime(21.2);
          car = m.vehicle('vesta', ep.park.x, ep.park.z + 9, ep.parkYaw, { color: 0x101014 }); crew(car);
          // Saint's room over the dance floor (the 'vip' room: U-sofa round a low table, the bar, one-way glass on the floor
          // below): Saint holds court from the side sofa, Deke props up the bar, Vincent comes in by the door
          const saint = cast(m, 'saint', ...I.at(2.6, 4.6), I.yaw(Math.PI / 2)), deke = cast(m, 'deke', ...I.at(7.9, 2.6), I.yaw(-1.2), { anim: 'idle' }); if (deke.ch) deke.ch.gest = 'arms';
          m.seat(saint, ...I.at(2.6, 4.6), I.yaw(Math.PI / 2), { y: 0.06 });
          m.put(P, ...I.at(5.0, 7.4), I.yaw(Math.PI));
          // the room, wide, Saint holding court on the sofa as the door opens (framed on him, whatever the room's layout)
          m.frame('wide', saint, P, { dur: 9 });
          await m.fade(0, 0.6);
          const w = m.walk(P, ...I.at(4.1, 5.85), { timeout: 6 });
          m.stage({ VINCENT: P, SAINT: saint, DEKE: deke }, { face: false, noMaster: true });
          await m.d('SAINT', 'There he is! Somebody turn that down! My brother is home, and I want to hear him say something ungrateful!', { shot: 'hold', gest: 'wave', expr: 'smile', after: () => { if (G.audio) G.audio.setMusic('clubOut'); } });
          // from the glass, Vincent walking in past the table with Saint at the edge of frame
          m.frame('two', P, saint, { dur: 6 });
          await m.d('SAINT', 'Vincent Cross. Five years, and you still walk in like the building owes you money.', { shot: 'hold', to: 'VINCENT' });
          await w; face(P, saint); face(deke, P);
          await m.d('VINCENT', 'Marcus.', { shot: 'low', to: 'SAINT', gest: '', push: 0.1 });
          await m.d('SAINT', 'Saint. Nobody has called me Marcus since my mother passed. God rest her, she would have hated this suit.', { shot: 'ots', to: 'VINCENT' });
          await m.d('VINCENT', 'You said a lawyer. Before my prints were dry.', { shot: 'cu', to: 'SAINT' });
          await m.d('SAINT', 'And I sent one! Brandt\'s people turned him around in the lobby. By the time I found a judge, you had pled out. You pled out, Vin. You never gave me the chance to fight for you.', { shot: 'cu', to: 'VINCENT', gest: 'shrug', react: true });
          await m.d('VINCENT', 'Convenient.', { shot: 'ecu', to: 'SAINT', gest: '', push: 0.1 });
          // he pours two glasses and holds one out
          await m.d('SAINT', 'True things usually are. Sit. Drink. You met Deke already. He is still upset about the garage.', { shot: 'two', to: 'VINCENT', do: () => { if (G.audio) G.audio.play('drink', 0.6); } });
          await m.d('DEKE', 'I ain\'t upset.', { shot: 'cu', to: 'VINCENT', expr: 'angry', gest: '' });
          await m.d('SAINT', 'He is very upset.', { shot: 'cu', to: 'VINCENT', expr: 'smile', gest: '' });
          await m.d('VINCENT', 'Where\'s Danny?', { shot: 'cu', to: 'SAINT', push: 0.08 });
          await m.d('SAINT', 'I kept my word on that boy. School, like I swore. Then a real job with real people. Meridian. He has a desk, Vin. He has a dental plan.', { shot: 'ots', to: 'VINCENT' });
          await m.d('VINCENT', 'He\'s been gone three weeks.', { shot: 'cu', to: 'SAINT' });
          await m.d('SAINT', 'And I have had men looking for three weeks. Quietly. You go kicking doors, and whoever has him gets nervous.', { shot: 'cu', to: 'VINCENT', expr: 'neutral', gest: 'point' });
          await m.d('SAINT', 'Let me do this my way. And while I do, I am short a driver tonight. Castellan Jewelers. Yes. That Castellan. I\'m sentimental.', { shot: 'two', to: 'VINCENT', expr: 'smile' });
          await m.d('VINCENT', 'You want me to drive the same job that put me away.', { shot: 'low', to: 'SAINT' });
          await m.d('SAINT', 'I want you to finish it. Bring my boys home, and tomorrow we go and find your brother together. Like family.', { shot: 'ecu', to: 'VINCENT', gest: '', push: 0.16 });
        });
        m.checkpoint(1, 'Club Elysium');
      } else {
        car = P.vehicle && P.vehicle.type === 'vesta' ? P.vehicle : m.vehicle('vesta', P.x + 3, P.z, P.yaw, { color: 0x101014 });
        car.mission = true; crew(car);
      }
      // ---- the job
      if (m.before(2)) {
        await m.enterVehicle(car, 'Get in the <b>crew car</b>.');
        c1.enterVehicle(car, 1); c2.enterVehicle(car, 2);
        m.banter([['DEKE', 'Castellan. Park it out front, and don\'t get creative, legend.'], ['VINCENT', 'How long?'], ['DEKE', 'Four minutes.'], ['VINCENT', 'It\'s always four minutes.']]);
        const lost = m.failIf(() => car.dead || car.exploded, 'The crew car was destroyed.');
        // a faint bay painted on the kerb outside the jeweller's: roll in and the car settles into it by itself
        await m.arrive(jw.park, { r: 6, text: 'Drive the crew to <b>Castellan Jewelers</b>.', vehicle: car, stop: true, park: true, yaw: jw.parkYaw });
        // they go in; the camera stays with the car and the empty street
        m.cine(true, { blend: 1.0 });
        c1.leaveVehicle(-1); c2.leaveVehicle(-1); c1.showWeapon(true); c2.showWeapon(true);
        c1.goTo(jw.door.x, jw.door.z, true, (p) => { p.hidden = true; p.ch.visible = false; }, 1.6); c2.goTo(jw.door.x, jw.door.z + 1, true, (p) => { p.hidden = true; p.ch.visible = false; }, 1.6);
        m.carShot(car, 'side', { dur: 5, fov: 34 });
        await m.wait(1.2);
        m.shot({ x: car.x + jw.dir.x * 3, y: 1.1, z: car.z + jw.dir.z * 3 }, { x: jw.door.x, y: 1.4, z: jw.door.z }, { lookEnt: c1, lookH: 1.3, dur: 3.5, fov: 34, sway: 0.6, light: null });
        await m.wait(2.4);
        m.cine(false);
        m.objective('Wait for the crew. <b>Keep the engine running.</b>'); m.timer(26, 'CREW INSIDE');
        const leftF = m.leash(() => dist2(P.x, P.z, jw.park.x, jw.park.z), 45, 'You abandoned the crew.', 'The crew is still inside. <b>Go back.</b>');
        await m.wait(4); m.banter([['VINCENT', 'Same street. Same store. Same rain, almost. He thinks that\'s funny.']]);
        // a patrol car rolls by at walking pace: sit tight or the job is blown
        const fx = Math.sin(car.yaw), fz = Math.cos(car.yaw);
        const pc = m.driven('cruiser', car.x - fx * 70 - fz * 3.5, car.z - fz * 70 + fx * 3.5, car.yaw, { kind: 'cop', role: 'cop', faction: 'police' }, { owner: 'police', siren: false, lights: false });
        pc.drv.ignoreTraffic = true; pc.drv.setRoute([{ x: car.x - fz * 3.5, z: car.z + fx * 3.5 }, { x: car.x + fx * 120 - fz * 3.5, z: car.z + fz * 120 + fx * 3.5 }], 5);
        m.banter([['VINCENT', 'Patrol car. Eyes front. You are a man waiting for his wife.']]);
        m.cutaway(pc.v, { dur: 2.6, lookH: 1.0 });
        m.help('A <b>patrol car</b> is crawling past. Don\'t move, don\'t honk, don\'t draw a gun.', 5);
        let moved = false; const sx = car.x, sz = car.z;
        const pf = m.failIf(() => { if (dist2(pc.v.x, pc.v.z, car.x, car.z) < 26 && (dist2(car.x, car.z, sx, sz) > 2.5 || (P.lastShotT && G.time - P.lastShotT < 0.3))) moved = true; return moved; }, 'You spooked the patrol car. The job is blown.');
        await m.wait(5); if (G.audio) G.audio.playAt('glass', jw.door.x, 2, jw.door.z, 1.5);
        await m.wait(6); m.clearFail(pf); G.peds.alarm(jw.door.x, jw.door.z, 40, 'gunfire', null); if (G.audio) G.audio.gun('shotgun', jw.door.x, 2, jw.door.z, 1);
        if (!pc.v.removed) { pc.drv.halt(99999); pc.v.siren = true; }
        await m.wait(9); m.timer(null);
        [c1, c2].forEach((c, i) => { const q = at(jw, i ? -0.7 : 0.5, i ? -0.55 : 0.45); m.put(c, q.x, q.z, jw.faceYaw); c.hidden = false; c.ch.visible = true; c.ch.weapon = 'bag'; c.goTo(car.x, car.z, true, null, 3); }); // just outside the doors, one behind the other
        G.police.setLevel(3); m.clearFail(leftF);
        // the doors bang open: bags, a shotgun, the alarm, and a patrol car lighting up down the block
        await beat(m, async () => {
          const q = at(jw, 5.4, 5.2); m.shot({ x: q.x, y: 1.35, z: q.z }, { x: c1.x, y: 1.3, z: c1.z }, { lookEnt: c1, lookH: 1.25, dur: 4, fov: 34, sway: 1.2, light: null }); // from the kerb: the doors behind them, the pair of them running for the car
          await m.say('DEKE', 'Go! Go, go, go! Every cop in Crown is coming!', { ch: c1.ch });
          if (!pc.v.removed) { m.shot({ x: car.x - fz * 2.2, y: 1.3, z: car.z + fx * 2.2 }, { x: pc.v.x, y: 1.1, z: pc.v.z }, { lookEnt: pc.v, lookH: 1.0, dur: 2.4, fov: 30, sway: 0.9, light: null }); await m.wait(1.4); }
          m.carShot(car, 'driver', { dur: 3, fov: 44 });
          await m.say('VINCENT', 'Five years, and it is still four minutes.');
        });
        await m.until(() => dist2(c1.x, c1.z, car.x, car.z) < 4.5 && dist2(c2.x, c2.z, car.x, car.z) < 4.5 || P.vehicle !== car, 8);
        c1.enterVehicle(car, 1); c2.enterVehicle(car, 2);
        m.chatter([4, [['DEKE', 'Lose them! What are you doing, sightseeing?'], ['VINCENT', 'Sit back. You\'re fogging my mirror.']]]);
        if (P.vehicle !== car) await m.enterVehicle(car, 'Get back in the <b>crew car</b>.');
        await m.loseWanted('Lose the <b>cops</b>. The bridge roads and alleys are your friends.');
        m.stopChatter(); m.clearFail(lost);
        m.checkpoint(2, 'Clean getaway');
        m.chatter([[['DEKE', 'Okay. Okay, that was something.'], ['DEKE', 'Don\'t tell Saint I said that.']], 3,
          S.flags.caughtDeke ? [['DEKE', 'You know you chased me down Mercy Avenue like a dog.'], ['VINCENT', 'You ran like one.'], ['DEKE', 'I had a cramp.']]
            : [['DEKE', 'That thing at the garage. I let you take the car, you know. I could have stopped you.'], ['VINCENT', 'Sure you could.']],
          3, [['DEKE', 'Saint talks about you like you\'re his kid brother. Like you\'re coming back for my chair.'], ['VINCENT', 'Keep the chair, Deke.'], ['DEKE', 'Yeah? Then what do you want?'], ['VINCENT', 'My brother. And for you to stop touching the radio.']]]);
      } else { c1.enterVehicle(car, 1); c2.enterVehicle(car, 2); if (P.vehicle !== car) await m.enterVehicle(car, 'Get in the <b>crew car</b>.'); }
      const lost2 = m.failIf(() => car.dead || car.exploded, 'The crew car was destroyed.');
      await m.arrive(hp.park, { r: 7, text: 'Deliver the crew to <b>Halcyon Imports</b>.', vehicle: car, stop: true, park: true, yaw: hp.parkYaw });
      m.clearFail(lost2);
      // out of the car and onto the pavement, the camera easing out of the follow view into a two-shot
      m.cine(true, { blend: 1.0 });
      P.leaveVehicle(true); c1.leaveVehicle(-1); c2.leaveVehicle(-1); c1.showWeapon(false);
      const k0 = at(hp, 0.5), dk = c1, kp = at(hp, 2.9);
      m.frame('wide', dk, P, { dur: 6 });
      m.walk(dk, k0.x, k0.z, { timeout: 4, yaw: hp.faceYaw, anim: 'idle' }); await m.walk(P, kp.x, kp.z, { timeout: 4 });
      face(P, dk); face(dk, P);
      await m.talk({ VINCENT: P, DEKE: dk }, [
        ['DEKE', 'Halcyon. Funny place to end up again, huh?', { shot: 'two' }],
        ['DEKE', 'Four grand. Same as the last driver got. He complained too.', { shot: 'cu', gest: 'shrug', do: () => { dk.ch.weapon = 'phone'; } }],
      ], { keep: true });
      const c = await m.choice('THE PAYOFF', [
        { label: 'Take the money. Stay close to Saint.', hint: '+$4,000 · Saint trusts you' },
        { label: '"Keep half. Where is Danny Cross?"', hint: '+$2,000 · Saint is wary · A name' },
        { label: 'Palm a pouch of stones from the bag.', hint: '+$9,500 · Saint will find out' },
      ]);
      dk.ch.weapon = 'none';
      if (c === 0) { await m.d('VINCENT', 'Tell Saint the engine is still warm.', { shot: 'cu' }); m.reward(4000, 50); S.addTrust('saint', 25); }
      else if (c === 1) {
        await m.d('VINCENT', 'Keep half. Tell me where Danny Cross is.', { shot: 'cu' });
        await m.d('DEKE', 'You think I know? Nobody tells me nothing.', { shot: 'cu', expr: 'angry' });
        await m.d('DEKE', 'He was asking about the docks. Shipping manifests. The old Russian down there, Petrov. He hates us enough to talk to you.', { shot: 'ots' });
        await m.d('DEKE', 'Now take your two grand and go, before I remember the garage.', { shot: 'cu', gest: 'point', push: 0.1 });
        m.reward(2000, 50); S.addTrust('saint', -10); S.flags.pressed = true;
      } else {
        await m.d('VINCENT', 'Pleasure doing business.', { shot: 'cu' });
        m.frame('ecu', P, null, { dur: 5, push: 0.12 });
        await m.say('VINCENT', 'He\'ll count the stones by morning. Let him count.');
        m.reward(9500, 50); S.addTrust('saint', -25); S.flags.skimmed = true;
      }
      m.cine(false);
    } });

  // ====================================================================== 4 · BORROWED TIME
  def({ id: 'borrowed', title: 'Borrowed Time', sub: 'Ironside', act: 'Act One', passNote: 'The Brigand is tuned and waiting at Wrench Works.',
    onPass: () => { S.after('borrowed'); },
    restart() { const p = at(POI.jax, 4); G.player.teleport(p.x, p.z, POI.jax.faceYaw + Math.PI); },
    async run(m) {
      const P = m.P, jp = POI.jax, tw = POI.safe3, fp = POI.freight;
      const j0 = at(jp, 0.4, 1.5), jax = cast(m, 'jax', j0.x, j0.z, jp.faceYaw + 1.2, { anim: 'phone' });
      let vireo = null, esc = null;
      if (m.before(1)) {
      // Jax pacing the forecourt on the phone: he finishes the call before he sees who is standing there
      const sp = at(jp, 2.6);
      jax.ch.weapon = 'phone';
      await opening(m, jax, { name: 'JAX', notice: false, noGreet: true, wait: false, mark: m.giver ? null : sp, dist: 2.0, first: () => m.frame('profile', jax, null, { dur: 9, push: 0.08 }) });
      await m.say('JAX', 'No. No, I said Friday. Friday is a day. It\'s coming. Okay. Okay. Bye. Love you. I mean, bye.', { ch: jax.ch });
      await m.until(() => !m.walks.length, 6);
      m.pose(jax, 'idle'); jax.ch.weapon = 'none'; jax.faceTarget = P; face(P, jax);
      await greet(m, jax, 'JAX'); // what kind of day it has been, now that he has hung up
      await m.talk({ VINCENT: P, JAX: jax }, [
        ['VINCENT', 'Bad time?', { shot: 'two' }],
        ['JAX', 'It\'s the bank. Well. It was the bank. Then the bank sold my loan to an outfit called Harborline, and Harborline has a guy named Tony with a hammer.', { shot: 'cu', gest: 'shrug' }],
        ['VINCENT', 'How much?'],
        ['JAX', 'This month? Nine grand. Which I don\'t have. What I do have is a buyer for a Vireo. Cash, no questions, tonight.'],
        ['VINCENT', 'You don\'t have a Vireo.', { shot: 'cu' }],
        ['JAX', 'No. But the valet at Seabreeze Towers has, like, four. And I happen to know the best wheelman in Port Valencia.', { expr: 'smile', gest: 'point' }],
        ['VINCENT', 'You\'ve known him five minutes.'],
        ['JAX', 'And already it\'s the most important relationship in my life. Come on. I\'ll ride shotgun. I\'m great company. I know every speed camera in Azure.', { shot: 'two', gest: 'wave' }],
      ]);
      m.cine(false);
      jax.invincible = true; esc = escort(m, jax);
      vireo = m.vehicle('vireo', tw.park.x, tw.park.z, tw.parkYaw, { color: 0xd8a028 }); vireo.locked = false;
      const v0 = at(tw, 0.7, 2.4), valet = m.ped({ x: v0.x, z: v0.z, yaw: tw.faceYaw, kind: 'suit', role: 'civ', name: 'Valet', anim: 'idle' });
      // walk-and-talk: he falls in beside Vincent on the way to the car, and keeps going once they are rolling
      m.chatter([0.6, [['JAX', 'I call shotgun. I always call shotgun. Danny never once let me have it.'], ['VINCENT', 'Danny drives like a bus.'], ['JAX', 'Danny drives like a bus that is worried about you.']],
        3, [['JAX', 'Seabreeze Towers, on Ocean Drive. Rich people, bad locks.'], ['JAX', 'Can I ask you something? Inside. Was it like the movies?'], ['VINCENT', 'Less music.']], 10, [['JAX', 'Danny used to count the days, you know. He had an app. He\'d say, eleven hundred to go. Like it was his sentence.'], ['VINCENT', 'He never said.'], ['JAX', 'Yeah. He doesn\'t say the big stuff. He just carries it around until it gets heavy.']]]);
      await m.arrive(at(tw, 9), { r: 12, text: 'Drive <i>Jax</i> to <b>Seabreeze Towers</b> in Azure Beach.', pull: true });
      m.stopChatter();
      if (P.inVehicle && jax.vehicle === P.vehicle) {
        // in the car across the street, both of them looking at the same yellow car
        m.cine(true); const cv = P.vehicle;
        m.carShot(cv, 'passenger', { dur: 8 });
        await m.say('JAX', 'That\'s her. Yellow. Oh, she\'s beautiful. Just walk up like you own it. In your heart, you own it.', { ch: jax.ch });
        m.shot({ x: cv.x + Math.sin(cv.yaw) * 1.2, y: cv.y + 1.25, z: cv.z + Math.cos(cv.yaw) * 1.2 }, { x: vireo.x, y: 0.8, z: vireo.z }, { dur: 4, fov: 22, fov1: 18, sway: 0.4, light: null, focus: dist2(cv.x, cv.z, vireo.x, vireo.z) });
        await m.wait(2.2);
        m.cine(false);
      } else m.banter([['JAX', 'That\'s her. Yellow. Oh, she\'s beautiful. Just walk up like you own it. In your heart, you own it.']]);
      await m.enterVehicle(vireo, 'Steal the <b>Vireo</b> from the valet stand.');
      vireo.owner = 'mission';
      // the valet comes running out of the lobby as the engine catches
      await beat(m, async () => {
        valet.goTo(vireo.x + Math.cos(vireo.yaw) * 2.5, vireo.z - Math.sin(vireo.yaw) * 2.5, true, null, 1);
        m.frame('cu', valet, null, { dur: 3, hand: true, push: 0.1 });
        await m.say('VALET', 'Hey! Hey, that is not your car! That is Mister Dandridge\'s car!', { ch: valet.ch });
        m.carShot(vireo, 'wheel', { dur: 2.4, sway: 0.5 }); if (G.audio) G.audio.play('whoosh', 0.7);
        await m.say('JAX', 'Go, go, go! Oh, I\'m going to cry. Don\'t scratch her.', { ch: jax.ch });
      }, { stop: true });
      valet.flee(P.x, P.z); G.police.setLevel(2); G.police.lastSeen.x = P.x; G.police.lastSeen.z = P.z;
      m.checkpoint(1, 'Seabreeze Towers');
      } else {
        vireo = P.vehicle && P.vehicle.type === 'vireo' ? P.vehicle : m.vehicle('vireo', P.x + 3, P.z, P.yaw, { color: 0xd8a028 }); vireo.owner = 'mission';
        if (P.vehicle !== vireo) { P.enterVehicle(vireo, true); } jax.invincible = true; jax.enterVehicle(vireo, 1); esc = escort(m, jax);
        G.police.setLevel(2); G.police.lastSeen.x = P.x; G.police.lastSeen.z = P.z;
      }
      m.failIf(() => vireo.dead || vireo.exploded || vireo.inWater, 'The Vireo was destroyed.');
      m.leash(() => (P.vehicle === vireo ? 0 : dist2(P.x, P.z, vireo.x, vireo.z)), 60, 'You abandoned the Vireo.', 'You are leaving the <b>Vireo</b> behind.');
      m.timer(240, 'BUYER WAITING'); m.failIf(() => m.timeLeft() <= 0, 'The buyer got tired of waiting.');
      m.objective('Deliver the <b>Vireo</b> to the buyer at Dockside Freight. Lose the cops on the way. <b>Keep it pretty.</b>');
      let lastH = vireo.health, dings = 0, dingT = 0;
      const dingF = m.failIf(() => { dingT -= G.dt; if (vireo.health < lastH - 10) { dings++; if (dingT <= 0) { dingT = 7; m.banter([dings % 2 ? ['JAX', 'That\'s a hundred! Every scratch is a hundred bucks!'] : ['JAX', 'Okay, that one I felt in my actual wallet.']]); } } lastH = vireo.health; return false; }, '');
      m.chatter([6, [['JAX', 'Camera on Ocean and Third. Smile! No, don\'t smile!']], 14, [['JAX', 'You know the buyer\'s one of Petrov\'s guys? The dock Russians. They pay on time. It\'s the only organised thing about this city.']]]);
      // the buyer is already out there, smoking at the gate of Dockside Freight; the bay on the kerb is his
      const k0 = at(fp, 0.6), buyer = m.ped({ x: k0.x, z: k0.z, yaw: fp.faceYaw, kind: 'kozak', name: 'Buyer', invincible: true, anim: 'smoke', persist: true });
      await m.arrive(fp.park, { r: 8, park: true, yaw: fp.parkYaw, vehicle: vireo, stop: true, name: 'Buyer', also: () => G.police.level === 0 });
      m.timer(null); m.fails.length = 0; void dingF; void esc;
      const clean = vireo.health > vireo.maxHealth * 0.8;
      m.cine(true, { blend: 1.0 });
      P.leaveVehicle(true); if (jax.vehicle) jax.leaveVehicle(-1); vireo.locked = true; jax.followPlayer = false;
      const pp = at(fp, 2.8, -0.8), jj = at(fp, 2.6, 1.3);
      buyer.faceTarget = P; m.pose(buyer, 'idle');
      m.frame('wide', buyer, P, { dur: 6 });
      m.walk(jax, jj.x, jj.z, { timeout: 4 }); await m.walk(P, pp.x, pp.z, { timeout: 4 });
      jax.stand('idle'); face(P, buyer); face(jax, buyer); face(buyer, P);
      await m.talk({ VINCENT: P, KOZAK: buyer, JAX: jax }, [
        clean ? ['KOZAK', 'Not a mark on her. The old man will want to meet the driver.', { shot: 'cu', to: 'VINCENT' }] : ['KOZAK', 'She has seen things tonight. I take a little off, for the fender.', { shot: 'cu', to: 'VINCENT' }],
        ['JAX', 'Nine grand. I\'m a free man until the first of the month. Vin, I owe you. Like, actually.', { shot: 'cu', to: 'VINCENT', expr: 'smile' }],
        ['VINCENT', 'Who\'s Harborline, Jax?', { shot: 'ots', to: 'JAX' }],
        ['JAX', 'Just a company. They buy debts. Half of Ironside pays them now.', { shot: 'ecu', to: 'VINCENT', expr: 'fear', gest: '' }],
        ['JAX', 'Hey. Leave the Brigand with me tonight. She\'s running rich, I can hear it. I\'ll sort her out. No charge. It\'s the least I can do.', { shot: 'cu', to: 'VINCENT' }],
        ['VINCENT', 'You touch the timing, I\'ll know.', { shot: 'cu', to: 'JAX' }],
        ['JAX', 'I would never. I\'m just going to look at the timing.', { shot: 'two', to: 'VINCENT', gest: 'shrug' }],
      ], { face: false });
      m.cine(false);
      m.reward(clean ? 3000 : 1800, 45); S.flags.cleanVireo = clean;
    } });

  // ====================================================================== 5 · PAPER TRAIL
  def({ id: 'papertrail', title: 'Paper Trail', sub: 'Midtown', act: 'Act One',
    onPass: () => { S.after('papertrail'); },
    restart() { const p = at(POI.ledger, 5); G.player.teleport(p.x, p.z, POI.ledger.faceYaw + Math.PI); },
    async run(m) {
      const P = m.P, lp = POI.ledger, rp = POI.rosa;
      let elena = null;
      if (m.before(1)) {
      // the black Warden is already across the street, engine running, when he gets there
      const tail = gangCar(m, 'warden', lp.street.x + 26, lp.street.z + lp.dir.z * -1, Math.PI / 2, 'hale', ['pistol', 'smg', 'pistol']);
      tail.drv.halt(99999);
      // Elena on the Ledger steps, on the phone or smoking, depending on the hour: walk up and she does the talking
      const out = m.giver ? cast(m, 'elena', lp.front.x, lp.front.z, lp.faceYaw) : null;
      if (out) {
        await opening(m, out, { name: 'ELENA', dist: 1.9, noGreet: true });
        m.stage({ VINCENT: P, ELENA: out }, { face: false, noMaster: true });
        if (out.idleAnim === 'phone') await m.d('ELENA', 'No, I will not hold. I have been holding since Tuesday.', { shot: 'cu', gest: '', after: () => { m.pose(out, 'idle'); out.ch.weapon = 'none'; } });
        else await m.d('ELENA', 'I quit in March. Then somebody parked a black Warden across the street.', { shot: 'cu', gest: '', after: () => m.pose(out, 'idle') });
        await m.d('VINCENT', 'Elena Reyes?', { shot: 'ots' });
        await m.d('ELENA', 'Not out here. Don\'t look at the car across the street. Look at me, and walk inside like you are delivering a sandwich.', { shot: 'cu', gest: 'point' });
        m.unstage();
        await toDoor(m, lp, [out]);
      } else await exterior(m, lp, ['Midtown', 'The Valencia Ledger'], { r: 40, h: 22, r1: 16, h1: 3, lookY: 6 });
      // the city desk: phones, paper, one reporter who has not slept
      await onSet(m, 'newsroom', lp, async (I, X, Z) => {
        const desk = out || cast(m, 'elena', ...I.at(6.8, 3.4), I.yaw(0));
        if (out) { m.put(out, ...I.at(6.8, 3.4), I.yaw(0)); m.pose(out, 'idle'); }
        m.put(P, ...I.at(7, 8.2), I.yaw(Math.PI));
        desk.ch.weapon = out ? 'none' : 'phone';
        m.shot(I.p3(12.4, 2.0, 8.6), I.p3(6.8, 1.3, 3.4), { to: I.p3(11.4, 1.8, 7.6), dur: 9, fov: 42, sway: 0.3, light: desk });
        await m.fade(0, 0.6);
        const w = m.walk(P, ...I.at(8.9, 4.4), { timeout: 8 });
        m.stage({ VINCENT: P, ELENA: desk }, { noMaster: true });
        if (!out) await m.d('ELENA', 'If you\'re from Meridian legal, the answer is still no. If you\'re here to break my fingers, the line starts by the copier.', { shot: 'hold' });
        else await m.d('ELENA', 'Sit anywhere that isn\'t paper. So, nowhere. Stand.', { shot: 'hold', gest: 'shrug' });
        desk.ch.weapon = 'none';
        await w;
        await m.d('VINCENT', 'Danny Cross sent me.', { shot: 'cu' });
        await m.d('ELENA', 'You\'re the brother. He said you were taller.', { shot: 'cu', expr: 'smile' });
        await m.d('VINCENT', 'I\'m getting that a lot.', { shot: 'ots' });
        await m.d('ELENA', 'Elena Reyes. I cover City Hall, which in this town is the crime beat. Your brother was my source.', { shot: 'two' });
        await m.d('ELENA', 'The Harbor Renewal Project. Four hundred million in public money to rebuild the waterfront. Danny was reconciling the accounts for Meridian.', { shot: 'cu' });
        await m.d('ELENA', 'He found sixty million walking out the back. Shell companies. Consulting fees. Mayor Aldane\'s campaign. Chief Brandt\'s retirement fund.', { shot: 'ots', gest: 'point' });
        await m.d('VINCENT', 'And Saint Hale.', { shot: 'cu' });
        await m.d('ELENA', 'Hale is the fist. Victoria Lang is the arm. She runs Meridian from the top of that tower, and nobody has ever photographed her frowning.', { shot: 'cu' });
        await m.d('ELENA', 'Danny was bringing me the full ledger three weeks ago. He never showed. And since Tuesday there has been a black Warden across the street with its engine running.', { shot: 'ots', expr: 'fear' });
        await m.d('VINCENT', 'How many?', { shot: 'cu' });
        await m.d('ELENA', 'Three. One of them waves.', { shot: 'cu', gest: 'shrug', expr: 'neutral' });
        await m.d('VINCENT', 'Get your bag. We\'re leaving by the front.', { shot: 'ots' });
        await m.d('ELENA', 'That is a terrible plan.', { shot: 'cu' });
        await m.d('VINCENT', 'I didn\'t say it was a plan.', { shot: 'two', gest: '' });
        // under the fade: she is at his shoulder on the front steps when the door opens
        const e0 = at(lp, 0.4, 1.2);
        if (out) { m.put(out, e0.x, e0.z, lp.faceYaw); out.invincible = false; out.health = out.maxHealth = 260; elena = out; } else G.peds.remove(desk);
        const pe = at(lp, 1.4, 0.2); m.put(P, pe.x, pe.z, lp.faceYaw);
      }, { stay: true });
      const e0 = at(lp, 0.4, 1.2); if (!elena) elena = cast(m, 'elena', e0.x, e0.z, lp.faceYaw, { invincible: false, health: 260, fresh: true });
      const dead = m.failIf(() => elena.dead, 'Elena was killed.');
      // out of the door and straight onto the black Warden across the street, engine running
      m.mood('day');
      m.shot({ x: e0.x + lp.dir.x * 1.2 - lp.dir.z * 1.5, y: 1.55, z: e0.z + lp.dir.z * 1.2 + lp.dir.x * 1.5 }, { x: tail.v.x, y: 1.1, z: tail.v.z }, { dur: 4, fov: 24, fov1: 20, sway: 0.5, light: null, focus: dist2(e0.x, e0.z, tail.v.x, tail.v.z) });
      await m.fade(0, 0.5);
      await m.say('ELENA', 'Watch. He waves.', { ch: elena.ch });
      m.cine(false);
      m.objective('Take out the <u>men watching Elena</u>.');
      await m.until(() => tail.crew.some((c) => c.hostile && c.state === 'attack') || dist2(P.x, P.z, tail.v.x, tail.v.z) < 11 || tail.v.health < tail.v.maxHealth * 0.9, 20);
      deploy(tail); m.radio('THUG', 'It\'s the brother! He\'s got the reporter!', null);
      await m.killAll(tail.crew, 'Take out the <u>men watching Elena</u>.');
      m.clearFail(dead);
      m.checkpoint(1, 'Outside the Ledger');
      } else { elena = cast(m, 'elena', P.x + 1.5, P.z + 1, P.yaw, { invincible: false, health: 260 }); }
      const dead = m.failIf(() => elena.dead, 'Elena was killed.');
      m.banter([['ELENA', 'There will be more. I can\'t go home and I can\'t stay here.'], ['VINCENT', 'Then you\'re coming with me. Stay close.']]);
      const esc = escort(m, elena);
      m.objective('Get <i>Elena</i> to a vehicle.');
      await intoVehicle(m, () => P.inVehicle && elena.vehicle === P.vehicle);
      // she is barely in the seat when two more cars come round the corner
      await beat(m, async () => {
        const v = P.vehicle;
        m.carShot(v, 'passenger', { dur: 3, fov: 50 });
        await m.say('ELENA', 'You said we were leaving by the front.', { ch: elena.ch });
        m.carShot(v, 'driver', { dur: 3 });
        await m.say('VINCENT', 'We did.');
      }, { stop: true });
      const u1 = gangCar(m, 'mesa', P.x + 150, P.z + 4, -Math.PI / 2, 'hale', ['pistol', 'smg']), u2 = gangCar(m, 'calder', P.x - 160, P.z - 4, Math.PI / 2, 'hale', ['pistol', 'pistol']);
      chase(m, u1); chase(m, u2);
      m.later(2.5, () => m.cutaway(u1.v, { dur: 2.6 })); // a look back at the first car coming round
      // the first car that takes enough punishment at speed goes over
      let flipped = false;
      m.failIf(() => { if (flipped) return false; for (const u of [u1, u2]) { const v = u.v; if (!v.removed && !v.dead && v.health < v.maxHealth * 0.5 && v.speed > 9 && dist2(v.x, v.z, P.x, P.z) < 45) { flipped = true; flipCar(m, v, { burn: true, side: Math.random() < 0.5 ? 1 : -1 }); m.cutaway(v, { dur: 2.2, lookH: 0.8 }); m.banter([['ELENA', 'Did that car just. Okay. Okay, I am writing that down.']]); } } return false; }, '');
      m.chatter([[['ELENA', 'Behind us! Two cars!'], ['ELENA', 'You drive like you\'re late for your own funeral!'], ['VINCENT', 'Head down.'], ['ELENA', 'I have been shot at in three countries. I know where my head goes!']], 7, [['ELENA', 'Where are we going?'], ['VINCENT', 'A diner in the Narrows.'], ['ELENA', 'A diner. I\'m being hunted by the Mayor\'s private army, and you\'re taking me for pie.'], ['VINCENT', 'It\'s good pie.']]]);
      m.objective('Drive <i>Elena</i> to <b>Rosa\'s Diner</b>. Shake the pursuit.');
      await m.arrive(rp.park, { r: 8, park: true, yaw: rp.parkYaw, stop: true, name: 'Rosa\'s', also: () => (elena.vehicle === P.vehicle || dist2(elena.x, elena.z, P.x, P.z) < 12) && [u1, u2].every((u) => u.crew.every((c) => c.dead || dist2(c.x, c.z, P.x, P.z) > 70)) });
      m.clearFail(dead); m.clearFail(esc);
      // out of the car and in through the door together
      await toDoor(m, rp, [elena]);
      await onSet(m, 'diner', rp, async (I, X, Z) => {
        G.peds.remove(elena);
        const rosa = cast(m, 'rosa', ...I.at(10.6, 6.1), I.yaw(Math.PI / 2)), el = cast(m, 'elena', ...I.at(12.6, 5.25), I.yaw(0), { fresh: true });
        m.seat(el, ...I.at(12.6, 5.25), I.yaw(0)); m.put(P, ...I.at(10.9, 7.6), I.yaw(2.2));
        m.shot(I.p3(7.6, 1.7, 8.6), I.p3(12, 1.1, 6), { to: I.p3(8.4, 1.5, 7.8), dur: 8, fov: 42, sway: 0.3 });
        await m.fade(0, 0.6);
        await m.talk({ ELENA: el, VINCENT: P, ROSA: rosa }, [
          ['ROSA', 'Another stray. Does this one eat?', { shot: 'cu', to: 'VINCENT' }],
          ['ELENA', 'Ma\'am, I have not eaten since Tuesday.', { shot: 'cu', to: 'ROSA' }],
          ['ROSA', 'Then you sit. He can stand. He\'s used to it.', { shot: 'two', to: 'ELENA', gest: 'point', after: () => { m.walk(rosa, ...I.at(8.2, 4.4), { wait: false }); } }],
          ['ELENA', 'Danny talked about you. Constantly. Like you hung the moon and then crashed it.', { shot: 'cu', to: 'VINCENT', expr: 'smile' }],
          ['ELENA', 'But he would never talk about the night you went away. I\'m a reporter. I notice the hole in a story.', { shot: 'ecu', to: 'VINCENT', expr: 'neutral', gest: '' }],
          ['VINCENT', 'There\'s no hole. A job went bad.', { shot: 'cu', to: 'ELENA' }],
          ['ELENA', 'Mm. I need what\'s on that laptop. And you need people. There\'s a detective, Nora Okafor, Internal Affairs. The last honest badge downtown.', { shot: 'cu', to: 'VINCENT' }],
          ['ELENA', 'And there\'s Viktor Petrov, who ran the docks before Meridian did, and is honest about nothing.', { shot: 'ots', to: 'VINCENT' }],
          ['VINCENT', 'A cop and a gangster.', { shot: 'cu', to: 'ELENA' }],
          ['ELENA', 'Welcome to coalition politics.', { shot: 'cu', to: 'VINCENT', gest: 'shrug', expr: 'smile' }],
        ], { face: false });
      });
      m.reward(1500, 60);
    } });
}
void lane;
