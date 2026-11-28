// ACT ONE — HOMECOMING. The prologue (the Castellan job, five years ago) and the first five missions.
// Every spoken line is written as an upper-case speaker id followed by the text, both plain string literals.
import { G } from '../g.js';
import { POI } from '../world/map.js';
import { dist2 } from '../util.js';
import { sting, animOr } from './missions.js';
import { cast, at, lane, face, kb, inside, gangCar, deploy, chase, arriveAndDeploy, scriptedCops, escort } from './storykit.js';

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
      m.onCleanup(() => { G.sky.timeScale = 1 / 60; P.ch.visible = true; G.menus.credit('', ''); G.menus.card.className = 'title-card'; });
      const car = m.vehicle('brigand', second ? hp.park.x : jw.park.x, second ? hp.park.z : jw.park.z, second ? hp.parkYaw : jw.parkYaw, { color: 0x1a1a1e, lights: true, invincible: true });
      P.teleport(car.x + 3, car.z, car.yaw); P.enterVehicle(car, true);

      if (!second) {
        // ---- outside Castellan Jewelers: the wait
        m.cine(true);
        const skipOpen = !!opts.retry;
        const danny = cast(m, 'dannyYoung', car.x, car.z + 2); danny.enterVehicle(car, 2);
        let saint, deke;
        if (!skipOpen) {
          G.menus.titleCard('PORT VALENCIA', 'Five years ago');
          await m.wait(2.4);
          m.shot({ x: car.x - 16, y: 19, z: car.z + 26 }, { x: car.x, y: 1, z: car.z }, { to: { x: car.x - 5.5, y: 1.5, z: car.z + 8.5 }, toLook: { x: car.x + 0.5, y: 1.0, z: car.z - 1 }, dur: 13, fov: 40, fov1: 34, sway: 0.3 });
          await m.fade(0, 1.6);
          G.menus.credit('Crown District · 11:19 PM', 'Castellan Jewelers');
          await m.say('DANNY', 'Scanner\'s quiet. Is it supposed to be this quiet?');
          await m.say('VINCENT', 'It\'s a police scanner, Danny. Not a mood ring.');
          G.menus.credit('', '');
          await m.say('DANNY', 'Three minutes fifty. Saint said four minutes.');
          await m.say('VINCENT', 'Saint says a lot of things. Hands off the dash. Breathe.');
          m.shot({ x: 3.4, y: 1.15, z: 1.5 }, { x: 0, y: 1.0, z: 0.1 }, { ent: car, to: { x: 2.9, y: 1.1, z: 0.6 }, dur: 12, fov: 30, sway: 0.5 });
          await m.say('VINCENT', 'You wanted to see what your big brother does for a living. This is most of it. Waiting.');
          await m.say('DANNY', 'Vin. If something went wrong tonight. Nobody\'s fault, just wrong. You\'d walk away. Right?');
          await m.say('VINCENT', 'Nothing\'s going wrong. I\'m driving.');
          // the alarm
          if (G.audio) G.audio.playAt('glass', jw.door.x, 2, jw.door.z, 1.6); sting('hit');
          saint = cast(m, 'saintYoung', jw.door.x, jw.door.z, jw.faceYaw); deke = cast(m, 'deke', jw.door.x, jw.door.z + 1.2, jw.faceYaw);
          saint.ch.weapon = 'bag'; deke.ch.weapon = 'bag';
          m.shot({ x: jw.door.x + jw.dir.x * 7, y: 1.1, z: jw.door.z + 5 }, { x: jw.door.x, y: 1.5, z: jw.door.z }, { toLook: { x: car.x, y: 1.1, z: car.z }, dur: 2.8, fov: 38, sway: 0.9 });
          m.walk(saint, car.x + 1.7, car.z - 0.6, { run: true, wait: false }); await m.walk(deke, car.x + 1.7, car.z + 1.0, { run: true });
          saint.enterVehicle(car, 1); deke.enterVehicle(car, 3);
          m.shot({ x: -2.8, y: 1.5, z: -6.2 }, { x: 0, y: 0.9, z: 1.5 }, { ent: car, to: { x: -2.2, y: 1.2, z: -5.2 }, dur: 9, fov: 36, sway: 0.8 });
          await m.say('SAINT', 'Vincent! Tell me that engine is warm!');
          await m.say('DANNY', 'They\'re already rolling. Vin, they were rolling before the alarm!');
          await m.say('DISPATCH', 'All units, two-eleven in progress, Castellan Jewelers. Suspects in a black Brigand.', { fx: 'radio' });
          await m.say('VINCENT', 'Then we don\'t stop for coffee. Everybody hold on to something.');
        } else {
          saint = cast(m, 'saintYoung', car.x + 2, car.z); deke = cast(m, 'deke', car.x + 2, car.z + 1); saint.enterVehicle(car, 1); deke.enterVehicle(car, 3);
          await m.fade(0, 0.8);
        }
        m.cine(false); introStage = 1;

        // ---- the run to the docks
        const cops = scriptedCops(m, 2, 70);
        const bail = m.failIf(() => P.vehicle !== car && dist2(P.x, P.z, car.x, car.z) > 25, 'You walked away from your crew.');
        m.chatter([
          kb() ? 'Drive with <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd>. Follow the <b>yellow line</b> on the radar.' : 'Steer with the left thumb. GAS and BRAKE are on the right. Follow the <b>yellow line</b> on the radar.',
          3.5,
          [['SAINT', 'Ha! Listen to that! Four minutes, two bags, and the best wheelman on this coast!'], ['DEKE', 'They got a chopper up, Saint.'], ['SAINT', 'Let them film it. Vin! The docks. Halcyon. The clean car is waiting.']],
          4,
          kb() ? '<kbd>Space</kbd> is the handbrake. Tap it going into a corner to swing the tail round.' : 'DRIFT pulls the handbrake. Tap it going into a corner to swing the tail round.',
          2,
          [['DANNY', 'They knew. How did they know?'], ['SAINT', 'His first night out, and the kid is asking the right question.'], ['VINCENT', 'Danny. Seatbelt. Marcus, less sermon.']],
          6,
          kb() ? 'Hold <kbd>C</kbd> to look behind you.' : 'Hold REAR to look behind you.',
          3,
          [['DANNY', 'Vin, I have to tell you something.'], ['VINCENT', 'Tell me when we\'re not doing ninety.'], ['SAINT', 'That\'s my boy. Eyes up, foot down. I love this. God help me, I love this.']],
          9,
          [['DISPATCH', 'Suspect vehicle eastbound, approaching the port. All units, he is not stopping.', { fx: 'radio' }], ['DEKE', 'He never stops. That\'s the whole point of him.']],
        ]);
        await m.goTo(hp.park, { r: 8, text: 'Get the crew to the <b>switch car</b> at Halcyon Imports, by the docks.', vehicle: car, stop: true });
        m.clearFail(bail); cops.remove();

        // ---- the switch: somebody has to go loud
        m.cine(true); introStage = 2;
        car.x = hp.park.x; car.z = hp.park.z; car.yaw = hp.parkYaw; car.vx = car.vz = 0; car.angVel = 0;
        const sw = m.driven('calder', hp.park.x - 10.5, hp.park.z, hp.parkYaw, { kind: 'hale' }, { color: 0x6a6f78 }); sw.drv.halt(99999); sw.drv.ignoreTraffic = true;
        P.leaveVehicle(true); for (const p of [saint, deke, danny]) p.leaveVehicle(-1);
        const vm = at(hp, 1.0, -1.6), sm = at(hp, 1.0, 1.1), dm = at(hp, 2.1, -3.2), km = at(hp, 2.2, -7.6);
        m.put(P, vm.x, vm.z); m.put(saint, sm.x, sm.z); m.put(danny, dm.x, dm.z); m.put(deke, car.x - 2.6, car.z - 1.9);
        face(P, saint); face(saint, P); face(danny, P);
        m.shot({ x: hp.park.x + 5, y: 1.0, z: hp.park.z + 11 }, { x: hp.park.x - 2, y: 1.3, z: hp.park.z - 2.5 }, { to: { x: hp.park.x + 2.5, y: 1.3, z: hp.park.z + 8 }, dur: 8, fov: 40, sway: 0.5 });
        m.walk(deke, km.x, km.z, { wait: false, then: () => { deke.ch.weapon = 'none'; } });
        await m.say('SAINT', 'Out. Bags in the grey one. Move.', { ch: saint.ch });
        await m.say('DEKE', 'Whole district lit up before we touched the glass, boss. Somebody sang.', { ch: deke.ch });
        await m.talk({ VINCENT: P, SAINT: saint, DANNY: danny }, [
          ['SAINT', 'Somebody did. And we will have that conversation another night.', { shot: 'cu', to: 'VINCENT', expr: 'angry' }],
          ['SAINT', 'Here is tonight. Two cars. One goes quiet. One goes loud, and drags every badge in this city behind it.', { shot: 'ots', to: 'VINCENT', gest: 'point' }],
          ['VINCENT', 'And the loud one doesn\'t come home.', { shot: 'cu', to: 'SAINT' }],
          ['SAINT', 'The loud one needs a driver they will chase to the end of the earth. I only know one.', { shot: 'ots', to: 'VINCENT' }],
          ['DANNY', 'No. No, Vin, don\'t. We all fit in the grey one. We all go.', { shot: 'cu', to: 'VINCENT', expr: 'fear' }],
          ['VINCENT', 'Danny. Get in the car.', { shot: 'ots', to: 'DANNY' }],
          ['DANNY', 'This is my fault.', { shot: 'ecu', to: 'VINCENT', expr: 'fear', gest: '' }],
          ['VINCENT', 'It\'s nobody\'s fault. It\'s the job.', { shot: 'cu', to: 'DANNY' }],
          ['VINCENT', 'He goes to school, Marcus. He never holds a bag again. Say it.', { shot: 'ots', to: 'SAINT', gest: 'point' }],
          ['SAINT', 'On my mother. He\'s my blood now. Same as you.', { shot: 'cu', to: 'VINCENT', expr: 'neutral' }],
          ['SAINT', 'Somebody has to hold the wheel when the music stops, Vin. It was always going to be you.', { shot: 'two', to: 'VINCENT' }],
          ['SAINT', 'I will have a lawyer at the precinct before your prints are dry.', { shot: 'cu', to: 'VINCENT', expr: 'smile' }],
          ['VINCENT', 'Sure you will.', { shot: 'cu', to: 'SAINT', gest: '' }],
        ], { face: false });
        // they leave him there
        m.shot({ x: sw.v.x + 9, y: 1.4, z: sw.v.z + 6 }, { x: sw.v.x, y: 1.1, z: sw.v.z }, { toLook: { x: sw.v.x - 30, y: 1.0, z: sw.v.z }, dur: 6.5, fov: 38, sway: 0.5 });
        m.walk(saint, sw.v.x + 1, sw.v.z - 1.8, { run: false, wait: false }); m.walk(deke, sw.v.x - 1, sw.v.z - 1.8, { wait: false });
        await m.walk(danny, sw.v.x, sw.v.z - 1.9, { timeout: 5 });
        for (const p of [saint, deke, danny]) { p.enterVehicle(sw.v, 1 + [saint, deke, danny].indexOf(p)); }
        sw.drv.haltT = 0; sw.drv.setRoute([{ x: hp.park.x - 120, z: hp.park.z }, { x: hp.park.x - 260, z: hp.park.z }], 17);
        if (G.audio) G.audio.play('wanted', 0.6);
        await m.wait(2.6);
        m.frame('cu', P, null, { dur: 6 });
        await m.say('VINCENT', 'Okay. Loud.', { ch: P.ch });
        P.enterVehicle(car, true);
        m.cine(false);
        m.onCleanup(() => { if (!sw.v.removed) G.vehicles.removeVehicle(sw.v); });
      } else {
        await m.fade(0, 0.8);
      }

      // ---- going loud
      const cops2 = scriptedCops(m, 4, 55);
      const bail2 = m.failIf(() => P.vehicle !== car && dist2(P.x, P.z, car.x, car.z) > 25, 'You were supposed to be the one they chased.');
      const end = { x: 1300, z: 1500 };
      m.chatter([
        'The longer they chase you, the further Danny gets. <b>Make them look at you.</b>',
        3,
        [['DISPATCH', 'Black Brigand northbound from the docks. All units converge. Air One has the eye.', { fx: 'radio' }], ['VINCENT', 'That\'s it. Everybody look at me.']],
        7,
        [['DISPATCH', 'Spike strip going down at Fifteenth and Carver. He is driving straight into it.', { fx: 'radio' }]],
      ]);
      await m.goTo(end, { r: 14, text: 'Go loud. Drag the cops <b>away from the docks</b>.', vehicle: car });
      m.clearFail(bail2);
      // the end of the road
      m.cine(true); cops2.stop();
      car.vx *= 0.2; car.vz *= 0.2; car.handbrake = true; if (G.audio) G.audio.play('crash', 0.8); G.cam.shake(0.8);
      for (const [ox, oz, yw] of [[-15, -3, 1.2], [15, 4, -1.2], [2, -16, 0.4]]) { const c = m.vehicle('cruiser', car.x + ox, car.z + oz, yw, { siren: true, lights: true, owner: 'police' }); c.siren = true; }
      m.orbit({ x: car.x, z: car.z }, { r: 9, r1: 20, h: 1.6, h1: 17, a0: car.yaw + 2.6, a1: car.yaw + 3.6, dur: 15, fov: 38, fov1: 46, lookY: 0.9, sway: 0.2 });
      await m.wait(1.2);
      await m.say('COP', 'Driver! Engine off! Hands out the window! Do it now!', { fx: 'radio' });
      sting('sad');
      await m.say('VINCENT', 'Saint\'s lawyer never showed. Neither did Saint.');
      await m.say('VINCENT', 'I did five years. Danny wrote me forty letters. I answered three.');
      await m.fade(1, 1.4);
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
      G.sky.locked = false; G.sky.timeScale = 1 / 60; G.sky.setTime(8.1); G.sky.setWeather('clear', true, false);
      P.health = P.maxHealth; G.police.clear(); G.hud.setVisible(true);
      const stop = at(depot, 1.6), bx = depot.park.x + depot.dir.x * 2, bz = depot.park.z;
      if (!opts.retry) {
        // the bus pulls in
        P.teleport(stop.x, stop.z, 0); P.ch.visible = false;
        m.cine(true);
        const bus = m.driven('metro', bx, bz - 70, depot.parkYaw, { kind: 'worker' }, { color: 0x2a6a9a }); bus.drv.ignoreTraffic = true; bus.drv.setRoute([{ x: bx, z: bz }], 9);
        m.shot({ x: bx - 6.5, y: 1.2, z: bz + 12 }, { x: bx, y: 2.0, z: bz - 40 }, { toLook: { x: bx - 1, y: 1.6, z: bz }, dur: 9, fov: 36, sway: 0.3 });
        await m.fade(0, 1.4);
        await m.until(() => dist2(bus.v.x, bus.v.z, bx, bz) < 5 || m.skipTalk, 12);
        bus.drv.halt(99999); bus.v.x = bx; bus.v.z = bz; bus.v.vx = bus.v.vz = 0; bus.v.locked = true;
        if (G.audio) G.audio.playAt('door', bx, 1, bz, 0.8);
        await m.wait(0.7);
        m.put(P, stop.x, stop.z, 0); P.ch.visible = true;
        m.frame('cu', P, null, { dur: 8 });
        await m.say('VINCENT', 'Five years. They moved the bus stop, and nothing else.', { ch: P.ch });
        m.cine(false);
      } else {
        const bus = m.vehicle('metro', bx, bz, depot.parkYaw, { color: 0x2a6a9a }); bus.locked = true;
        await m.fade(0, 1.0);
      }
      m.help(kb() ? 'Move with <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd>. Hold <kbd>Shift</kbd> to sprint. Move the mouse to look.' : 'Left thumb moves. Drag the right side of the screen to look around.', 10);
      await m.goTo(at(rp, 2.6), { r: 3.2, text: 'Walk to <b>Rosa\'s Diner</b>.', onFoot: true });

      // ---- the diner: Rosa
      await inside(m, 'diner', rp, async (I, X, Z) => {
        const rosa = cast(m, 'rosa', X + 7, Z + 1.5, Math.PI);
        m.put(P, X + 7, Z + 8.3, Math.PI);
        m.shot({ x: X + 2.2, y: 1.9, z: Z + 8.8 }, { x: X + 7, y: 1.3, z: Z + 2.2 }, { to: { x: X + 3.6, y: 1.7, z: Z + 7.6 }, dur: 10, fov: 44, sway: 0.3 });
        await m.fade(0, 0.6);
        const w = m.walk(P, X + 7.8, Z + 4.6);
        m.stage({ VINCENT: P, ROSA: rosa }, { face: false, noMaster: true });
        await m.d('ROSA', 'Kitchen opens at six. Coffee\'s a dollar. I don\'t break fifties.', { shot: 'hold', gest: '', noTurn: true });
        await w;
        await m.d('VINCENT', 'Still a dollar. You\'re going to go broke, Rosa.', { shot: 'cu' });
        await m.d('ROSA', 'Vincent Cross.', { shot: 'ecu', gest: '', do: () => { rosa.yaw = 0; rosa.ch.yaw = 0; }, pause: 0.5 });
        await m.d('ROSA', 'Five years. Not one phone call. I should throw this mug at your head.', { shot: 'cu', expr: 'angry', gest: 'point' });
        await m.d('VINCENT', 'You\'d miss. You always pull left.', { shot: 'ots' });
        await m.d('ROSA', 'Sit down before I change my mind. You look like they fed you cardboard.', { shot: 'cu', expr: 'smile', after: () => m.seat(P, X + 7.8, Z + 3.85, Math.PI, { y: 0.25 }) });
        await m.d('VINCENT', 'Where\'s Danny? He stopped writing in March. I went by his place. Somebody else\'s name on the bell.', { shot: 'cu' });
        await m.d('ROSA', 'Three weeks ago he came in at closing. Wouldn\'t sit. Kept looking at the window.', { shot: 'ots', expr: 'sad' });
        await m.d('ROSA', 'He said, Rosa, if Vin comes home, tell him I tried to fix it. Then he left his pie. Danny has never once left his pie.', { shot: 'cu', expr: 'sad' });
        await m.d('VINCENT', 'Fix what?', { shot: 'ecu', gest: '' });
        await m.d('ROSA', 'He wouldn\'t say. He keeps the books for that Meridian company. The ones tearing down the waterfront.', { shot: 'ots', gest: 'shrug' });
        await m.d('VINCENT', 'And Dad\'s garage. I saw the sign from the bus.', { shot: 'cu' });
        await m.d('ROSA', 'The bank sold the note to Meridian. Marcus Hale\'s boys run it now. They strip stolen cars where your father fixed mine for free.', { shot: 'cu', expr: 'angry' });
        await m.d('VINCENT', 'Saint.', { shot: 'ecu', gest: '', expr: 'angry' });
        await m.d('ROSA', 'Nobody calls him Marcus anymore. He owns half this city and rents the other half. Do not go over there angry, mijo.', { shot: 'ots', gest: 'point' });
        await m.d('VINCENT', 'I\'m not angry. I just want to see my father\'s car.', { shot: 'cu', expr: 'neutral' });
        await m.d('ROSA', 'That is exactly what your father looked like when he was angry.', { shot: 'ots', gest: 'shake', expr: 'sad' });
      });
      G.economy.earn(150, 'Rosa slipped you some cash');
      m.help(kb() ? 'Stand next to any vehicle and press <kbd>F</kbd> to take it. Or walk — it\'s three blocks.' : 'Stand next to a vehicle and tap ENTER to take it. Or walk — it\'s three blocks.', 10);

      // ---- Cross Auto
      const car = m.vehicle('brigand', gp.park.x + 9, gp.park.z, gp.parkYaw, { color: 0x1a1a1e }); car.locked = true;
      const dk0 = at(gp, 0.3, 1.6), deke = cast(m, 'deke', dk0.x, dk0.z, gp.faceYaw, { anim: 'lean', noFlee: true });
      const g1 = at(gp, 0.8, -2.8), g2 = at(gp, 1.4, 4.4);
      const t1 = m.enemy(g1.x, g1.z, 'hale', 'fists', { health: 70, hostile: false, anim: 'smoke' }), t2 = m.enemy(g2.x, g2.z, 'hale', 'bat', { health: 60, hostile: false });
      t1.yaw = t2.yaw = gp.faceYaw; t1.alertRange = 0; t2.alertRange = 0;
      await m.goTo(at(gp, 6), { r: 7, text: 'Go to <b>Cross Auto</b> on Mercy Ave.' });
      if (P.inVehicle) P.leaveVehicle(true);
      m.cine(true);
      const vp = at(gp, 1.7, -1.3); m.put(P, vp.x, vp.z); face(P, deke); face(deke, P); face(t1, P); face(t2, P);
      m.shot({ x: gp.door.x + 15, y: 2.2, z: gp.door.z + 17 }, { x: gp.door.x, y: 4.6, z: gp.door.z }, { toLook: { x: car.x, y: 0.9, z: car.z }, to: { x: gp.door.x + 13, y: 1.5, z: gp.door.z + 12 }, dur: 7, fov: 38, sway: 0.3 });
      await m.say('VINCENT', 'A seventy-one Brigand. Dad rebuilt that engine twice. I rebuilt it once, and he rebuilt it again to fix what I did.', { ch: P.ch });
      await m.talk({ VINCENT: P, DEKE: deke }, [
        ['DEKE', 'Shop\'s closed, pal. Under new management.', { anim: 'lean' }],
        ['VINCENT', 'The black Brigand. That\'s a Cross family car.'],
        ['DEKE', 'Cross. No kidding. You\'re the wheelman. The one who went loud.', { anim: 'idle', shot: 'cu', expr: 'smile' }],
        ['DEKE', 'Five years I\'ve been hearing about you. Vin would have made that light. Vin never scratched a fender.', { shot: 'ots', gest: 'point' }],
        ['DEKE', 'You know what I think? I think a legend is just a guy who got caught.', { shot: 'low', expr: 'angry' }],
        ['VINCENT', 'You talk a lot for a man standing next to my car.', { shot: 'cu' }],
        ['DEKE', 'Saint said you\'d crawl back. He said be nice. He didn\'t say how nice.', { shot: 'two', gest: 'shrug' }],
        ['VINCENT', 'Then let\'s find out.', { shot: 'ecu', gest: '' }],
      ]);
      m.cine(false);
      deke.stand(animOr('arms', 'idle')); t1.idleAnim = null; t2.idleAnim = null; t1.attack(P); t2.attack(P); t2.showWeapon(true);
      m.radio('DEKE', 'Go on, then. Show the legend how we do customer service.', null);
      m.help(kb() ? '<kbd>Left click</kbd> to throw punches. Stay close and keep swinging.' : 'Tap the red button to throw punches. Stay close.', 8);
      await m.killAll([t1, t2], 'Deal with <u>Hale\'s men</u>.');
      const run = at(gp, 3, 60); deke.goTo(run.x, run.z, true, (p) => G.peds.remove(p), 3);
      m.radio('DEKE', 'Keep it! Keep the car, legend! See how far you get in it!', null);
      car.locked = false;
      m.help(kb() ? 'Drive with <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd>. <kbd>Space</kbd> is the handbrake. <kbd>C</kbd> looks behind.' : 'Steer with the left thumb. GAS and BRAKE are on the right. DRIFT pulls the handbrake.', 12);
      await m.enterVehicle(car, 'Take your father\'s <b>Brigand</b>.');
      car.owner = 'player';
      m.banter([['DEKE', 'Yeah, police? Some psycho just jacked a car at Cross Auto. Black Brigand. He went east. Take your time.', { fx: 'phone' }], ['VINCENT', 'Still starts on the first turn. Hello, old girl.']]);
      await m.wait(1.5); G.police.setLevel(1); G.police.lastSeen.x = P.x; G.police.lastSeen.z = P.z;
      m.help('The stars are your <b>wanted level</b>. Get out of sight and stay there until they stop flashing. More stars means more cops, and they stop asking nicely.', 12);
      await m.loseWanted('Lose the <b>cops</b>.');
      await m.goTo(rp.park, { r: 6, text: 'Drive back to <b>Rosa\'s</b>.', stop: true });
      if (P.inVehicle) P.leaveVehicle(true);

      // ---- the booth
      await inside(m, 'diner', rp, async (I, X, Z) => {
        const rosa = cast(m, 'rosa', X + 12.6, Z + 6.75, Math.PI);
        m.seat(rosa, X + 12.6, Z + 6.75, Math.PI); m.seat(P, X + 12.6, Z + 5.25, 0);
        m.shot({ x: X + 8.4, y: 1.6, z: Z + 8.2 }, { x: X + 12.6, y: 1.0, z: Z + 6.0 }, { to: { x: X + 9.2, y: 1.4, z: Z + 7.4 }, dur: 8, fov: 40, sway: 0.3 });
        await m.fade(0, 0.6); sting('warm');
        await m.talk({ VINCENT: P, ROSA: rosa }, [
          ['ROSA', 'You went over there angry.', { shot: 'hold', gest: '' }],
          ['VINCENT', 'I went over there polite. It didn\'t take.', { shot: 'cu' }],
          ['ROSA', 'Eat. The room upstairs is yours. The lock works. The radiator does not. Coffee is at five.', { shot: 'cu' }],
          ['VINCENT', 'I can\'t pay you yet.', { shot: 'ots' }],
          ['ROSA', 'Did I ask? Your father carried my tab for eleven years. Sit there and be carried.', { shot: 'cu', gest: 'point', expr: 'smile' }],
          ['ROSA', 'Danny has a friend. Skinny boy, talks like a race announcer. Jax. He has a garage in Ironside. If your brother told anybody anything, he told that one.', { shot: 'two' }],
          ['VINCENT', 'Thank you, Rosa.', { shot: 'cu' }],
          ['ROSA', 'Don\'t thank me. Find him. And Vincent. Whatever he tried to fix. Let him tell you himself. Promise me.', { shot: 'ecu', expr: 'sad', gest: '' }],
          ['VINCENT', 'Sure.', { shot: 'cu', gest: 'nod' }],
        ], { face: false });
      });
      m.reward(250, 25);
    } });

  // ====================================================================== 2 · LOOSE THREADS
  def({ id: 'threads', title: 'Loose Threads', sub: 'Ironside', act: 'Act One', passNote: 'Iron Sights Armory will sell to you now.',
    onPass: () => { S.after('threads'); },
    restart() { const p = at(POI.jax, 4); G.player.teleport(p.x, p.z, POI.jax.faceYaw + Math.PI); },
    async run(m) {
      const P = m.P, jp = POI.jax, st = POI.storage;
      const j0 = at(jp, 0.3), jax = cast(m, 'jax', j0.x, j0.z, jp.faceYaw, { anim: 'kneel' });
      if (P.inVehicle) P.leaveVehicle(true);
      m.cine(true); const sp = at(jp, 2.7); m.put(P, sp.x + jp.dir.x * 5, sp.z + jp.dir.z * 5, jp.faceYaw + Math.PI);
      m.shot({ x: sp.x + jp.dir.x * 9 - jp.dir.z * 7, y: 2.4, z: sp.z + jp.dir.z * 9 + jp.dir.x * 7 }, { x: jp.door.x, y: 3.4, z: jp.door.z }, { toLook: { x: j0.x, y: 1.0, z: j0.z }, dur: 6, fov: 40, sway: 0.3 });
      await m.walk(P, sp.x, sp.z, { timeout: 6 });
      await m.talk({ VINCENT: P, JAX: jax }, [
        ['JAX', 'We\'re closed unless you\'re bleeding oil.', { shot: 'hold', gest: '', noTurn: true }],
        ['JAX', 'Oh. Oh, no way. You\'re him. You\'re taller in the stories.', { shot: 'cu', anim: 'idle', expr: 'smile' }],
        ['VINCENT', 'You\'re Jax.'],
        ['JAX', 'Jackson Okoro-Bell. Wrench Works. Best tune in Ironside, worst credit in Port Valencia. Danny talked about you constantly. It was honestly a lot.', { gest: 'wave' }],
        ['VINCENT', 'When did you see him?'],
        ['JAX', 'Three weeks back. He hadn\'t slept. Kept saying the numbers at work were wrong on purpose. Like somebody wanted them wrong.', { expr: 'sad' }],
        ['JAX', 'He gave me a key. Storage unit, U-Lock on Tillman, number fourteen. He said if my brother comes home, he gets this. Nobody else. Not Saint, not cops, not God.', { shot: 'cu' }],
        ['VINCENT', 'You didn\'t look?'],
        ['JAX', 'I fix cars, man. I don\'t open boxes that scare accountants.', { gest: 'shrug' }],
        ['JAX', 'Here. You\'re going to want this. It\'s clean, it\'s registered to a dead guy, and it pulls a little left.', { shot: 'two' }],
        ['VINCENT', 'Everything in this town pulls left.', { shot: 'cu' }],
      ]);
      m.cine(false); G.combat.give('pistol', 48); G.hud.pickupText('P9 Pistol acquired');
      m.help(kb() ? '<kbd>Q</kbd> or the mouse wheel switches weapons. Hold <kbd>Right mouse</kbd> to aim, <kbd>Left mouse</kbd> to fire, <kbd>R</kbd> to reload.' : 'WPN switches weapons. Hold the red button to fire — your aim snaps to the nearest threat.', 12);
      const unit = at(st, 1.5, 14);
      await m.goTo(unit, { r: 3, text: 'Search <b>unit 14</b> at U-Lock Storage.', onFoot: true });
      m.cine(true);
      m.put(P, unit.x, unit.z, st.faceYaw + Math.PI); m.pose(P, 'kneel'); if (G.audio) G.audio.play('door', 0.6);
      m.shot({ x: unit.x + 3.2, y: 1.7, z: unit.z + st.dir.z * 4.2 - 1 }, { x: unit.x, y: 0.9, z: unit.z }, { to: { x: unit.x + 2.2, y: 1.2, z: unit.z + st.dir.z * 3 - 1 }, dur: 9, fov: 38, sway: 0.4 });
      await m.say('VINCENT', 'A laptop. A burner phone. And an envelope with my name on it. He still dots the i with a circle.', { ch: P.ch });
      m.frame('cu', P, null, { dur: 16, dist: 0.9 }); sting('sad');
      await m.say('DANNY', 'Vin. If you are reading this, I was right, and I am sorry. About more than you know.');
      await m.say('DANNY', 'Meridian is washing the Harbor money through City Hall. I have the proof. A reporter named Elena Reyes has half. This laptop is the other half.');
      await m.say('DANNY', 'Do not go to Saint. Whatever he tells you. Whatever he offers. I will explain everything. I should have explained it five years ago.');
      m.frame('ecu', P, null, { dur: 6 });
      await m.say('VINCENT', 'Five years ago you were nineteen, kid. What did you have to explain?', { ch: P.ch });
      m.cine(false);
      // ambush
      const u1 = gangCar(m, 'mesa', st.street.x + 120, st.street.z, -Math.PI / 2, 'hale', ['pistol', 'pistol', 'bat']), u2 = gangCar(m, 'calder', st.street.x - 130, st.street.z, Math.PI / 2, 'hale', ['pistol', 'pistol']);
      arriveAndDeploy(u1, st.street.x + 8, st.street.z); arriveAndDeploy(u2, st.street.x - 8, st.street.z);
      m.banter([['VINCENT', 'Two cars. Somebody was watching the unit.'], ['THUG', 'That\'s him! Saint wants the laptop, and he wants him breathing! Mostly!']]);
      const all = [...u1.crew, ...u2.crew];
      m.objective('<u>Hale\'s men</u> found you. Fight your way out, or run.');
      await m.until(() => all.every((p) => p.dead || p.removed) || dist2(P.x, P.z, st.front.x, st.front.z) > 260);
      await m.loseWanted();
      await m.goTo(at(jp, 3), { r: 4, text: 'Bring the laptop back to <b>Jax</b>.' });
      if (P.inVehicle) P.leaveVehicle(true);
      m.cine(true); m.put(P, sp.x, sp.z, jp.faceYaw + Math.PI); m.pose(jax, 'idle');
      await m.talk({ VINCENT: P, JAX: jax }, [
        ['JAX', 'Okay. Okay. That is military-grade. That is Danny being paranoid. Which, fair.'],
        ['JAX', 'I know a girl. Izzy. She cracks bank apps to relax. Give her a few days and a lot of energy drinks.', { gest: 'shrug' }],
        ['VINCENT', 'Those were Saint\'s people at the storage. They were waiting for me.'],
        ['JAX', 'For three weeks? Man. That\'s a lot of patience, for those guys.', { shot: 'ecu', expr: 'fear', gest: '' }],
        ['JAX', 'Hey. Saint\'s been asking around about you. Friendly. Which, with him, is the scary kind.', { shot: 'cu' }],
        ['VINCENT', 'Then I should go be friendly back.', { shot: 'cu' }],
      ]);
      m.cine(false); m.reward(700, 40); G.economy.flags.gunshop = true;
    } });

  // ====================================================================== 3 · OLD FRIENDS
  def({ id: 'oldfriends', title: 'Old Friends', sub: 'Azure Beach', act: 'Act One',
    onPass: () => { S.after('oldfriends'); },
    restart() { const p = at(POI.elysium, 6); G.player.teleport(p.x, p.z, POI.elysium.faceYaw + Math.PI); },
    async run(m) {
      const P = m.P, ep = POI.elysium, jw = POI.jewel, hp = POI.halcyon;
      if (P.inVehicle) P.leaveVehicle(true);
      G.sky.setTime(21.2); G.sky.locked = true;
      // the door
      m.cine(true);
      const b0 = at(ep, 0.5, 1.3), bouncer = m.ped({ x: b0.x, z: b0.z, yaw: ep.faceYaw, kind: 'hale', name: 'Bouncer', invincible: true, anim: animOr('arms', 'idle') });
      const sp = at(ep, 2.6); m.put(P, sp.x + ep.dir.x * 6, sp.z + ep.dir.z * 6, ep.faceYaw + Math.PI);
      m.shot({ x: sp.x + ep.dir.x * 20, y: 7, z: sp.z + 16 }, { x: ep.door.x, y: 7, z: ep.door.z }, { to: { x: sp.x + ep.dir.x * 12, y: 2.0, z: sp.z + 7 }, toLook: { x: ep.door.x, y: 2.2, z: ep.door.z }, dur: 7, fov: 44, sway: 0.3 });
      await m.say('VINCENT', 'Club Elysium. He always did like a name with a halo on it.', { ch: P.ch });
      await m.walk(P, sp.x, sp.z, { timeout: 6 });
      m.stage({ VINCENT: P, GUARD: bouncer });
      await m.d('GUARD', 'List only, pal.', { shot: 'ots' });
      await m.d('GUARD', 'Oh. Mister Hale said send you straight up. He said you\'d look hungry.', { shot: 'cu' });
      // inside: the white sofa
      const picked = await inside(m, 'club', ep, async (I, X, Z) => {
        for (const p of G.interiors.npcs) if (!p.removed && dist2(p.x, p.z, X + 20.6, Z + 7.4) < 1.6) G.peds.remove(p);
        const saint = cast(m, 'saint', X + 20.6, Z + 7.4, -Math.PI / 2), deke = cast(m, 'deke', X + 19.7, Z + 10.0, -Math.PI / 2, { anim: animOr('arms', 'idle') });
        m.seat(saint, X + 20.6, Z + 7.4, -Math.PI / 2, { y: 0.6 });
        m.put(P, X + 11, Z + 15.4, Math.PI);
        m.shot({ x: X + 6, y: 2.2, z: Z + 15 }, { x: X + 20, y: 1.6, z: Z + 7.4 }, { to: { x: X + 9, y: 1.9, z: Z + 12 }, dur: 9, fov: 42, sway: 0.4 });
        await m.fade(0, 0.6);
        const w = m.walk(P, X + 17.1, Z + 7.5, { timeout: 9 });
        m.stage({ VINCENT: P, SAINT: saint, DEKE: deke }, { face: false, noMaster: true });
        await m.d('SAINT', 'There he is! Somebody turn that down! My brother is home, and I want to hear him say something ungrateful!', { shot: 'hold', gest: 'wave', expr: 'smile', after: () => { if (G.audio) G.audio.setMusic('clubOut'); } });
        await m.d('SAINT', 'Vincent Cross. Five years, and you still walk in like the building owes you money.', { shot: 'cu', to: 'VINCENT' });
        await w;
        await m.d('VINCENT', 'Marcus.', { shot: 'low', to: 'SAINT', gest: '' });
        await m.d('SAINT', 'Saint. Nobody has called me Marcus since my mother passed. God rest her, she would have hated this suit.', { shot: 'ots', to: 'VINCENT' });
        await m.d('VINCENT', 'You said a lawyer. Before my prints were dry.', { shot: 'cu', to: 'SAINT' });
        await m.d('SAINT', 'And I sent one! Brandt\'s people turned him around in the lobby. By the time I found a judge, you had pled out. You pled out, Vin. You never gave me the chance to fight for you.', { shot: 'cu', to: 'VINCENT', gest: 'shrug' });
        await m.d('VINCENT', 'Convenient.', { shot: 'ecu', to: 'SAINT', gest: '' });
        await m.d('SAINT', 'True things usually are. Sit. Drink. You met Deke already. He is still upset about the garage.', { shot: 'two', to: 'VINCENT' });
        await m.d('DEKE', 'I ain\'t upset.', { shot: 'cu', to: 'VINCENT', expr: 'angry', gest: '' });
        await m.d('SAINT', 'He is very upset.', { shot: 'cu', to: 'VINCENT', expr: 'smile', gest: '' });
        await m.d('VINCENT', 'Where\'s Danny?', { shot: 'cu', to: 'SAINT' });
        await m.d('SAINT', 'I kept my word on that boy. School, like I swore. Then a real job with real people. Meridian. He has a desk, Vin. He has a dental plan.', { shot: 'ots', to: 'VINCENT' });
        await m.d('VINCENT', 'He\'s been gone three weeks.', { shot: 'cu', to: 'SAINT' });
        await m.d('SAINT', 'And I have had men looking for three weeks. Quietly. You go kicking doors, and whoever has him gets nervous.', { shot: 'cu', to: 'VINCENT', expr: 'neutral', gest: 'point' });
        await m.d('SAINT', 'Let me do this my way. And while I do, I am short a driver tonight. Castellan Jewelers. Yes. That Castellan. I\'m sentimental.', { shot: 'ots', to: 'VINCENT', expr: 'smile' });
        await m.d('VINCENT', 'You want me to drive the same job that put me away.', { shot: 'low', to: 'SAINT' });
        await m.d('SAINT', 'I want you to finish it. Bring my boys home, and tomorrow we go and find your brother together. Like family.', { shot: 'ecu', to: 'VINCENT', gest: '' });
      });
      void picked;
      G.peds.remove(bouncer);
      // the job
      const car = m.vehicle('vesta', ep.park.x, ep.park.z + 9, ep.parkYaw, { color: 0x101014 });
      const c1 = cast(m, 'deke', ep.park.x + 2.5, ep.park.z + 6, 0, { kind: 'hale', weapon: 'smg' }), c2 = m.ped({ x: ep.park.x + 2.5, z: ep.park.z + 12, kind: 'hale', name: 'Crew', invincible: true, weapon: 'shotgun' });
      await m.enterVehicle(car, 'Get in the <b>crew car</b>.');
      c1.enterVehicle(car, 1); c2.enterVehicle(car, 2);
      m.banter([['DEKE', 'Castellan. Park it out front, and don\'t get creative, legend.'], ['VINCENT', 'How long?'], ['DEKE', 'Four minutes.'], ['VINCENT', 'It\'s always four minutes.']]);
      const lost = m.failIf(() => car.dead || car.exploded, 'The crew car was destroyed.');
      await m.goTo(jw.park, { r: 6, text: 'Drive the crew to <b>Castellan Jewelers</b>.', vehicle: car, stop: true });
      c1.leaveVehicle(-1); c2.leaveVehicle(-1); c1.showWeapon(true); c2.showWeapon(true);
      c1.goTo(jw.door.x, jw.door.z, true, (p) => { p.hidden = true; p.ch.visible = false; }, 1.6); c2.goTo(jw.door.x, jw.door.z + 1, true, (p) => { p.hidden = true; p.ch.visible = false; }, 1.6);
      m.objective('Wait for the crew. <b>Keep the engine running.</b>'); m.timer(24, 'CREW INSIDE');
      const leftF = m.failIf(() => dist2(P.x, P.z, jw.park.x, jw.park.z) > 45, 'You abandoned the crew.');
      await m.wait(4); m.banter([['VINCENT', 'Same street. Same store. Same rain, almost. He thinks that\'s funny.']]);
      await m.wait(5); if (G.audio) G.audio.playAt('glass', jw.door.x, 2, jw.door.z, 1.5);
      await m.wait(6); G.peds.alarm(jw.door.x, jw.door.z, 40, 'gunfire', null); if (G.audio) G.audio.gun('shotgun', jw.door.x, 2, jw.door.z, 1);
      await m.wait(9); m.timer(null);
      for (const c of [c1, c2]) { c.hidden = false; c.ch.visible = true; c.x = jw.door.x; c.z = jw.door.z; c.ch.weapon = 'bag'; c.goTo(car.x, car.z, true, null, 3); }
      G.police.setLevel(3); m.clearFail(leftF);
      await m.until(() => dist2(c1.x, c1.z, car.x, car.z) < 4.5 && dist2(c2.x, c2.z, car.x, car.z) < 4.5 || P.vehicle !== car, 8);
      c1.enterVehicle(car, 1); c2.enterVehicle(car, 2);
      m.chatter([[['DEKE', 'Go! Go, go, go! Every cop in Crown is coming!']], 9, [['DEKE', 'Lose them! What are you doing, sightseeing?'], ['VINCENT', 'Sit back. You\'re fogging my mirror.']]]);
      if (P.vehicle !== car) await m.enterVehicle(car, 'Get back in the <b>crew car</b>.');
      await m.loseWanted('Lose the <b>cops</b>. The bridge roads and alleys are your friends.');
      m.stopChatter(); m.banter([['DEKE', 'Okay. Okay, that was something.'], ['DEKE', 'Don\'t tell Saint I said that.']]);
      await m.goTo(hp.park, { r: 7, text: 'Deliver the crew to <b>Halcyon Imports</b>.', vehicle: car, stop: true });
      m.clearFail(lost); P.leaveVehicle(true); c1.leaveVehicle(-1); c2.leaveVehicle(-1); c1.showWeapon(false);
      const k0 = at(hp, 0.5), dk = c1; m.put(dk, k0.x, k0.z, hp.faceYaw); dk.stand('idle');
      m.cine(true); const kp = at(hp, 2.9); m.put(P, kp.x, kp.z, hp.faceYaw + Math.PI);
      await m.talk({ VINCENT: P, DEKE: dk }, [
        ['DEKE', 'Halcyon. Funny place to end up again, huh?', { shot: 'two' }],
        ['DEKE', 'Four grand. Same as the last driver got. He complained too.', { shot: 'cu', gest: 'shrug' }],
      ], { keep: true });
      const c = await m.choice('THE PAYOFF', [
        { label: 'Take the money. Stay close to Saint.', hint: '+$4,000 · Saint trusts you' },
        { label: '"Keep half. Where is Danny Cross?"', hint: '+$2,000 · Saint is wary · A name' },
        { label: 'Palm a pouch of stones from the bag.', hint: '+$9,500 · Saint will find out' },
      ]);
      if (c === 0) { await m.d('VINCENT', 'Tell Saint the engine is still warm.', { shot: 'cu' }); m.reward(4000, 50); S.addTrust('saint', 25); }
      else if (c === 1) {
        await m.d('VINCENT', 'Keep half. Tell me where Danny Cross is.', { shot: 'cu' });
        await m.d('DEKE', 'You think I know? Nobody tells me nothing.', { shot: 'cu', expr: 'angry' });
        await m.d('DEKE', 'He was asking about the docks. Shipping manifests. The old Russian down there, Petrov. He hates us enough to talk to you.', { shot: 'ots' });
        await m.d('DEKE', 'Now take your two grand and go, before I remember the garage.', { shot: 'cu', gest: 'point' });
        m.reward(2000, 50); S.addTrust('saint', -10); S.flags.pressed = true;
      } else {
        await m.d('VINCENT', 'Pleasure doing business.', { shot: 'cu' });
        m.frame('ecu', P, null, { dur: 5 });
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
      if (P.inVehicle) P.leaveVehicle(true);
      m.cine(true); const sp = at(jp, 2.6); m.put(P, sp.x, sp.z, jp.faceYaw + Math.PI);
      m.frame('profile', jax, null, { dur: 9 });
      await m.say('JAX', 'No. No, I said Friday. Friday is a day. It\'s coming. Okay. Okay. Bye. Love you. I mean, bye.', { ch: jax.ch });
      m.pose(jax, 'idle');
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
      jax.invincible = true; const esc = escort(m, jax);
      const vireo = m.vehicle('vireo', tw.park.x, tw.park.z, tw.parkYaw, { color: 0xd8a028 }); vireo.locked = false;
      const v0 = at(tw, 0.7, 2.4), valet = m.ped({ x: v0.x, z: v0.z, yaw: tw.faceYaw, kind: 'suit', role: 'civ', name: 'Valet', anim: 'idle' });
      m.chatter([4, [['JAX', 'Seabreeze Towers, on Ocean Drive. Rich people, bad locks.'], ['JAX', 'Can I ask you something? Inside. Was it like the movies?'], ['VINCENT', 'Less music.']], 10, [['JAX', 'Danny used to count the days, you know. He had an app. He\'d say, eleven hundred to go. Like it was his sentence.'], ['VINCENT', 'He never said.'], ['JAX', 'Yeah. He doesn\'t say the big stuff. He just carries it around until it gets heavy.']]]);
      await m.goTo(at(tw, 9), { r: 12, text: 'Drive <i>Jax</i> to <b>Seabreeze Towers</b> in Azure Beach.' });
      m.stopChatter();
      m.banter([['JAX', 'That\'s her. Yellow. Oh, she\'s beautiful. Just walk up like you own it. In your heart, you own it.']]);
      await m.enterVehicle(vireo, 'Steal the <b>Vireo</b> from the valet stand.');
      vireo.owner = 'mission'; valet.flee(P.x, P.z); G.police.setLevel(2); G.police.lastSeen.x = P.x; G.police.lastSeen.z = P.z;
      m.failIf(() => vireo.dead || vireo.exploded || vireo.inWater, 'The Vireo was destroyed.');
      m.failIf(() => P.vehicle !== vireo && dist2(P.x, P.z, vireo.x, vireo.z) > 60, 'You abandoned the Vireo.');
      m.timer(210, 'BUYER WAITING'); m.failIf(() => m.timeLeft() <= 0, 'The buyer got tired of waiting.');
      m.objective('Deliver the <b>Vireo</b> to the buyer at Dockside Freight. Lose the cops on the way. <b>Keep it pretty.</b>');
      let lastH = vireo.health, dings = 0, dingT = 0;
      const dingF = m.failIf(() => { dingT -= G.dt; if (vireo.health < lastH - 10) { dings++; if (dingT <= 0) { dingT = 7; m.banter([dings % 2 ? ['JAX', 'That\'s a hundred! Every scratch is a hundred bucks!'] : ['JAX', 'Okay, that one I felt in my actual wallet.']]); } } lastH = vireo.health; return false; }, '');
      m.chatter([2, [['JAX', 'Go, go, go! Oh, I\'m going to cry. Don\'t scratch her.']], 9, [['JAX', 'Camera on Ocean and Third. Smile! No, don\'t smile!']], 14, [['JAX', 'You know the buyer\'s one of Petrov\'s guys? The dock Russians. They pay on time. It\'s the only organised thing about this city.']]]);
      const b = m.blip(fp.park, 'dest', 'Buyer', true), mk = m.marker({ x: fp.park.x, z: fp.park.z, r: 7, color: 0xb8e06a, style: 'pillar', inVehicle: 'only' });
      await m.until(() => dist2(P.x, P.z, fp.park.x, fp.park.z) < 9 && P.vehicle === vireo && vireo.speed < 3 && G.police.level === 0);
      m.unblip(b); m.unmarker(mk); m.timer(null); m.fails.length = 0; void dingF; void esc;
      const clean = vireo.health > vireo.maxHealth * 0.8;
      P.leaveVehicle(true); if (jax.vehicle) jax.leaveVehicle(-1); vireo.locked = true;
      const k0 = at(fp, 0.6), buyer = m.ped({ x: k0.x, z: k0.z, yaw: fp.faceYaw, kind: 'kozak', name: 'Buyer', invincible: true });
      m.cine(true); const pp = at(fp, 2.8, -0.8), jj = at(fp, 2.6, 1.3); m.put(P, pp.x, pp.z); jax.followPlayer = false; m.put(jax, jj.x, jj.z); jax.stand('idle'); face(P, buyer); face(jax, buyer); face(buyer, P);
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
      if (P.inVehicle) P.leaveVehicle(true);
      await inside(m, 'office', lp, async (I, X, Z) => {
        const elena = cast(m, 'elena', X + 6.8, Z + 3.4, 0);
        m.put(P, X + 7, Z + 8.2, Math.PI);
        m.shot({ x: X + 12.4, y: 2.0, z: Z + 8.6 }, { x: X + 6.8, y: 1.3, z: Z + 3.4 }, { to: { x: X + 11.4, y: 1.8, z: Z + 7.6 }, dur: 9, fov: 42, sway: 0.3 });
        await m.fade(0, 0.6);
        const w = m.walk(P, X + 8.9, Z + 4.4, { timeout: 8 });
        m.stage({ VINCENT: P, ELENA: elena }, { noMaster: true });
        await m.d('ELENA', 'If you\'re from Meridian legal, the answer is still no. If you\'re here to break my fingers, the line starts by the copier.', { shot: 'hold' });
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
      });
      const e0 = at(lp, 0.4, 1.2), elena = cast(m, 'elena', e0.x, e0.z, lp.faceYaw, { invincible: false, health: 260 });
      const tail = gangCar(m, 'warden', lp.street.x + 26, lp.street.z + lp.dir.z * -1, Math.PI / 2, 'hale', ['pistol', 'smg', 'pistol']);
      tail.drv.halt(99999);
      const dead = m.failIf(() => elena.dead, 'Elena was killed.');
      m.objective('Take out the <u>men watching Elena</u>.');
      await m.until(() => tail.crew.some((c) => c.hostile && c.state === 'attack') || dist2(P.x, P.z, tail.v.x, tail.v.z) < 11 || tail.v.health < tail.v.maxHealth * 0.9, 20);
      deploy(tail); m.radio('THUG', 'It\'s the brother! He\'s got the reporter!', null);
      await m.killAll(tail.crew, 'Take out the <u>men watching Elena</u>.');
      m.banter([['ELENA', 'There will be more. I can\'t go home and I can\'t stay here.'], ['VINCENT', 'Then you\'re coming with me. Stay close.']]);
      const esc = escort(m, elena);
      m.objective('Get <i>Elena</i> to a vehicle.');
      await m.until(() => P.inVehicle && elena.vehicle === P.vehicle);
      const u1 = gangCar(m, 'mesa', P.x + 150, P.z + 4, -Math.PI / 2, 'hale', ['pistol', 'smg']), u2 = gangCar(m, 'calder', P.x - 160, P.z - 4, Math.PI / 2, 'hale', ['pistol', 'pistol']);
      chase(m, u1); chase(m, u2);
      m.chatter([[['ELENA', 'Behind us! Two cars!'], ['ELENA', 'You drive like you\'re late for your own funeral!'], ['VINCENT', 'Head down.'], ['ELENA', 'I have been shot at in three countries. I know where my head goes!']], 7, [['ELENA', 'Where are we going?'], ['VINCENT', 'A diner in the Narrows.'], ['ELENA', 'A diner. I\'m being hunted by the Mayor\'s private army, and you\'re taking me for pie.'], ['VINCENT', 'It\'s good pie.']]]);
      m.objective('Drive <i>Elena</i> to <b>Rosa\'s Diner</b>. Shake the pursuit.');
      const b = m.blip(rp.park, 'dest', "Rosa's", true);
      await m.until(() => dist2(P.x, P.z, rp.park.x, rp.park.z) < 8 && P.speed < 3 && (elena.vehicle === P.vehicle || dist2(elena.x, elena.z, P.x, P.z) < 12) && [u1, u2].every((u) => u.crew.every((c) => c.dead || dist2(c.x, c.z, P.x, P.z) > 70)));
      m.unblip(b); m.clearFail(dead); m.clearFail(esc); if (P.inVehicle) P.leaveVehicle(true); if (elena.vehicle) elena.leaveVehicle(-1);
      G.peds.remove(elena);
      await inside(m, 'diner', rp, async (I, X, Z) => {
        const rosa = cast(m, 'rosa', X + 10.6, Z + 6.1, Math.PI / 2), el = cast(m, 'elena', X + 12.6, Z + 5.25, 0);
        m.seat(el, X + 12.6, Z + 5.25, 0); m.put(P, X + 10.9, Z + 7.6, 2.2);
        m.shot({ x: X + 7.6, y: 1.7, z: Z + 8.6 }, { x: X + 12, y: 1.1, z: Z + 6 }, { to: { x: X + 8.4, y: 1.5, z: Z + 7.8 }, dur: 8, fov: 42, sway: 0.3 });
        await m.fade(0, 0.6);
        await m.talk({ ELENA: el, VINCENT: P, ROSA: rosa }, [
          ['ROSA', 'Another stray. Does this one eat?', { shot: 'cu', to: 'VINCENT' }],
          ['ELENA', 'Ma\'am, I have not eaten since Tuesday.', { shot: 'cu', to: 'ROSA' }],
          ['ROSA', 'Then you sit. He can stand. He\'s used to it.', { shot: 'two', to: 'ELENA', gest: 'point', after: () => { m.walk(rosa, X + 8.2, Z + 4.4, { wait: false }); } }],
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
