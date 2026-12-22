// ACT TWO — THE MACHINE. Allies, the tower, and the night it all burns.
// Every spoken line is written as an upper-case speaker id followed by the text, both plain string literals.
import { G } from '../g.js';
import { POI } from '../world/map.js';
import { dist2, rand, pick, clamp } from '../util.js';
import { sting, animOr } from './missions.js';
import { cast, look, at, lane, face, kb, inside, gangCar, pace, deploy, chase, arriveAndDeploy, race, scriptedCops, onSet, setKind, exterior, stealth, viewfinder, viewfinderCount, flipCar, scriptedHeli, autopilot, waves, rooftopGunman, beat, opening, greet, toDoor, adopt, adoptProp, backToWork, walkOff, findPerson, companion, skipTo, walkTalk } from './storykit.js';

let ashesStage = 0; // checkpoint inside "Ashes" (survives a retry)

export function defineAct2(S) {
  const def = (d) => G.missions.define(d);

  // ====================================================================== 6 · BLUE WALL
  def({ id: 'bluewall', title: 'Blue Wall', sub: 'Midtown', act: 'Act Two',
    onPass: () => { S.after('bluewall'); },
    restart() { const p = at(POI.cafe, 4); G.player.teleport(p.x, p.z, POI.cafe.faceYaw + Math.PI); },
    async run(m) {
      const P = m.P, cp = POI.cafe, pl = POI.plant, hq = POI.pd1, yard = pl.yard;
      m.onCleanup(() => viewfinder(false));
      // Okafor, leaning on her unmarked car outside Dot's with a coffee (if he walked up to her)
      let okOut = m.giver ? cast(m, 'okafor', cp.front.x, cp.front.z, cp.faceYaw) : null, okHome = okOut ? { x: okOut.x, z: okOut.z, yaw: okOut.homeYaw ?? okOut.yaw } : null;
      if (m.before(1)) {
        if (okOut) { await opening(m, okOut, { name: 'OKAFOR', dist: 1.8 }); await toDoor(m, cp, [okOut]); }
        else await exterior(m, cp, ['Sixth Street', 'Dot\'s Coffee'], { r: 26, h: 10 });
        // Dot's: a booth at the back, a detective with her coffee and a file she should not have
        await onSet(m, 'diner', cp, async (I, X, Z) => {
          const ok = okOut || cast(m, 'okafor', ...I.at(12.6, 6.75), I.yaw(Math.PI));
          m.seat(ok, ...I.at(12.6, 6.75), I.yaw(Math.PI)); m.put(P, ...I.at(7, 8.3), I.yaw(Math.PI));
          m.shot(I.p3(8.6, 1.65, 3.9), I.p3(11.6, 1.1, 6.7), { to: I.p3(9.3, 1.5, 4.2), dur: 9, fov: 46, sway: 0.3, light: ok }); // (this side of the counter: from behind it the coffee machine filled the frame)
          await m.fade(0, 0.6);
          const w = m.walk(P, ...I.at(10.9, 6.0), { timeout: 7 });
          m.stage({ VINCENT: P, OKAFOR: ok }, { face: false, noMaster: true });
          await m.d('OKAFOR', 'Vincent Cross. Grand theft auto, felony evading, accessory to armed robbery. Sit down. If I wanted you in cuffs, I would have sent a younger cop.', { shot: 'hold' });
          await w; m.seat(P, ...I.at(12.6, 5.25), I.yaw(0));
          await m.d('VINCENT', 'Internal Affairs. I thought you people were a rumour.', { shot: 'cu' });
          await m.d('OKAFOR', 'We are four detectives and a broken copier. Half the department wants me transferred. The other half has a pool on when.', { shot: 'cu', gest: 'shrug' });
          await m.d('OKAFOR', 'I worked your case, you know. Five years ago. Junior on the task force.', { shot: 'ots' });
          await m.d('OKAFOR', 'There was an anonymous tip that morning. Nine fourteen, from a payphone. Nobody ever ran it down. Somebody upstairs made sure nobody did.', { shot: 'ecu', gest: '', push: 0.1 });
          await m.d('VINCENT', 'Saint.', { shot: 'ecu', gest: '', expr: 'angry' });
          await m.d('OKAFOR', 'That is what I assumed too.', { shot: 'cu', gest: '' });
          await m.d('OKAFOR', 'Chief Brandt has a bagman. Sergeant Pruitt. Every Thursday, Pruitt takes an envelope from Hale\'s people and carries it home to the Chief like a good dog.', { shot: 'two', expr: 'neutral' });
          await m.d('OKAFOR', 'I cannot tail him. He knows every plate in the motor pool. He does not know you.', { shot: 'cu' });
          await m.d('VINCENT', 'You want a felon to follow a cop.', { shot: 'cu', expr: 'neutral' });
          // she slides her camera across the table
          await m.d('OKAFOR', 'I want one honest photograph in a dishonest town. Stay back. Stay quiet. It is my own camera, so try not to get shot holding it.', { shot: 'ots', gest: 'point', do: () => { ok.ch.weapon = 'phone'; } });
          await m.d('OKAFOR', 'And Cross. Your brother\'s missing-persons report was closed the day it was filed. By the Chief\'s office. Help me, and I open it myself.', { shot: 'ecu', gest: '', push: 0.12, do: () => { ok.ch.weapon = 'none'; } });
          // under the fade she goes back out to her car and her coffee, to wait for the photographs
          m.unpin(ok); if (okHome) { m.put(ok, okHome.x, okHome.z, okHome.yaw); backToWork(ok, 'lean'); ok.ch.weapon = 'cup'; } else { G.peds.remove(ok); okOut = null; }
        }, { keepStaff: true });
        m.checkpoint(1, 'Dot\'s Coffee');
      }
      // ---- the tail: three car lengths, never in his mirror
      if (m.before(2)) {
        const pl0 = lane(hq); const pr = m.driven('cruiser', pl0.x, pl0.z, hq.parkYaw, { look: look('pruitt'), kind: 'cop', role: 'story', faction: 'civ', name: 'Pruitt', invincible: true }, { color: 0x2a2c32, owner: 'mission', invincible: true });
        pr.v.siren = false; pr.drv.halt(99999);
        // up the block from headquarters: the car rolls to a stop at the kerb and the lens finds the garage door
        await m.arrive({ x: hq.park.x - 30, z: hq.park.z }, { r: 9, text: 'Go to <b>PVPD Headquarters</b>. You\'ll need a car.', anyVehicle: true, pull: true });
        // Pruitt comes out of the garage: a long-lens shot from the player's car
        if (P.inVehicle) {
          m.cine(true, { blend: 0.9 }); m.mood('day');
          m.shot({ x: P.x, y: P.y + 1.3, z: P.z }, { x: pr.v.x, y: 1.0, z: pr.v.z }, { lookEnt: pr.v, lookH: 1.1, dur: 4, fov: 18, sway: 0.5, light: null, focus: dist2(P.x, P.z, pr.v.x, pr.v.z) });
          pr.drv.haltT = 0;
          await m.say('OKAFOR', 'Grey unmarked, pulling out now. That is Pruitt. Three car lengths, Cross. He checks his mirrors like a man with a guilty conscience.', { fx: 'phone' });
          m.cine(false);
        } else await m.phone('OKAFOR', [['OKAFOR', 'Grey unmarked, pulling out now. That is Pruitt. Three car lengths, Cross. He checks his mirrors like a man with a guilty conscience.']]);
        pr.drv.haltT = 0; const dest = { x: pl.door.x - 14, z: pl.door.z };
        let arrived = false; pr.drv.driveTo(dest.x, dest.z, 15, () => { arrived = true; });
        pace(m, pr, 15, { near: 70, far: 115, slow: 0.45 });
        const b = m.blip(pr.v, 'target', 'Pruitt', false);
        let sus = 0, far = 0, still = 0, push = 0, warned = 0;
        m.objective('Tail <u>Sgt. Pruitt</u>. Stay out of his mirrors.');
        m.chatter([22, [['VINCENT', 'He\'s not going home.'], ['OKAFOR', 'The power plant. Of course. No cameras, no witnesses, and the turbines cover everything.', { fx: 'phone' }]]]);
        await m.until(() => {
          const v = pr.v, d = dist2(P.x, P.z, v.x, v.z);
          // traffic can box him in for good: after a long standstill he shoulders through
          if (v.speed < 0.7) still += G.dt; else still = 0;
          if (still > 14 && push <= 0) { push = 7; pr.drv.swerveT = 4; } if (push > 0) { push -= G.dt; pr.drv.ignoreTraffic = true; if (push <= 0) { pr.drv.ignoreTraffic = false; still = 0; } }
          // his mirrors: right behind him and close is the worst place to be; side streets and traffic hide you
          const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), rx = P.x - v.x, rz = P.z - v.z, behind = -(rx * fx + rz * fz), lat = Math.abs(rx * fz - rz * fx);
          const inMirror = behind > 0 && behind < 32 && lat < 4.5, close = d < 18;
          const held = v.speed < 2.5 ? 0.35 : 1, gain = ((close ? 0.24 : 0) + (inMirror ? 0.11 * (1 - behind / 32) * (P.speed > v.speed + 3 ? 2 : 1) : 0)) * held; // (rolling up behind him at a light is only traffic)
          sus = gain > 0 ? Math.min(1, sus + gain * G.dt) : Math.max(0, sus - 0.06 * G.dt);
          if (d > 125) far += G.dt; else far = Math.max(0, far - G.dt * 2);
          m.meter((d > 95 ? 'LOSING HIM' : 'PRUITT\'S SUSPICION') + ' · ' + Math.round(d) + ' M', d > 95 ? Math.min(1, far / 11) : sus, d > 95 ? '#7ad0ff' : sus > 0.6 ? '#ff5a3a' : '#ffd23d', sus > 0.6 || d > 95);
          if (sus > 0.55 && warned < 1) { warned = 1; m.banter([['OKAFOR', 'He is looking in his mirror, Cross. Back off.', { fx: 'phone' }]]); }
          if (sus < 0.2 && warned === 1) warned = 0;
          if (sus >= 1) m.fail('Pruitt spotted the tail.'); if (far > 11) m.fail('You lost Pruitt.');
          if (G.police.level > 0) m.fail('You drew police attention.');
          return arrived;
        });
        m.meter(null); m.unblip(b); m.stopChatter();
        m.checkpoint(2, 'Valencia Power & Light');
      }
      // ---- the plant: guards on a beat, a vantage point on the substation side
      const pr = cast(m, 'pruitt', yard.x - 1.5, yard.z, Math.PI / 2, { kind: 'cop', anim: 'talk' });
      const dk = cast(m, 'deke', yard.x + 1.5, yard.z, -Math.PI / 2, { anim: 'talk' });
      const gA = m.enemy(yard.x + 6, yard.z + 5, 'hale', 'smg', { hostile: false, guard: false }), gB = m.enemy(yard.x + 7, yard.z - 6, 'hale', 'pistol', { hostile: false, guard: false }), gC = m.enemy(yard.x - 8, yard.z + 9, 'hale', 'pistol', { hostile: false, guard: false });
      gC.yaw = -Math.PI / 2;
      const sneak = stealth(m, [
        { ped: gA, route: [{ x: yard.x + 6, z: yard.z + 5 }, { x: yard.x - 9, z: yard.z + 6 }] },
        { ped: gB, route: [{ x: yard.x + 7, z: yard.z - 6 }, { x: yard.x + 7, z: yard.z - 17 }] },
        { ped: gC, yaw: -Math.PI / 2 },
      ], { range: 12.5, half: 0.6, onSpotted: () => { m.radio('THUG', 'Somebody\'s in the yard! There! By the transformers!', null); } });
      const spot = { x: pl.door.x + 26, z: pl.door.z + 30 };
      const seen = m.failIf(() => sneak.spotted, 'They saw you before you got the shot.');
      m.help('Guards walk a beat in the yard. Stay out of their <b>sight cones</b>; the meter fills while one can see you. The substation blocks give cover.', 10);
      // the vantage point is just a place on the map: get there unseen and the lens comes up by itself
      await m.arrive(spot, { r: 3.2, text: 'Sneak into the <b>power plant yard</b> and find a vantage point. Stay out of the guards\' sight.', onFoot: true });
      m.clearFail(seen); sneak.stop();
      // ---- the shot: through her long lens
      m.cine(true, { blend: 1.1 }); m.mood('day');
      const lensAt = { x: spot.x, y: P.y + 1.55, z: spot.z };
      viewfinder(true, 'REC'); viewfinderCount(36);
      m.shot(lensAt, { x: yard.x, y: 1.4, z: yard.z }, { fov: 14, toLook: { x: yard.x, y: 1.5, z: yard.z }, fov1: 10, dur: 14, sway: 1.1, light: null, focus: dist2(spot.x, spot.z, yard.x, yard.z) });
      await m.say('DEKE', 'Tell the Chief the harbor permits clear Friday. Lang wants no surprises.', { ch: dk.ch });
      for (let i = 0; i < 2; i++) { dk.ch.weapon = 'phone'; if (G.audio) G.audio.play('camera', 0.8); G.hud.fadeNow(0.6); G.hud.fade(0, 0.25); viewfinderCount(35 - i); await m.wait(0.6); }
      pr.ch.weapon = 'phone'; dk.ch.weapon = 'none';
      await m.say('PRUITT', 'The Chief wants ten more a week. Internal Affairs has a bloodhound sniffing around. That costs.', { ch: pr.ch });
      await m.say('DEKE', 'Everybody has a bloodhound. We have a kennel.', { ch: dk.ch });
      if (G.audio) G.audio.play('camera', 0.8); G.hud.fadeNow(0.6); G.hud.fade(0, 0.25); viewfinderCount(33);
      viewfinder(false);
      m.frame('cu', P, null, { dur: 5 });
      await m.say('VINCENT', 'Smile, Sergeant.');
      m.cine(false); m.mood(null);
      for (const e of [gA, gB, gC]) { if (e.dead) continue; e.hostile = true; e.alertRange = 40; e.attack(P); } m.radio('DEKE', 'Camera! In the yard! That\'s Cross! Drop him!', null);
      const run = { x: yard.x + 40, z: yard.z + 30 }; dk.invincible = true; dk.goTo(run.x, run.z, true, (p) => p.exitOut(), 3); m.later(0.6, () => m.cutaway(dk, { dur: 2.2, lookH: 1.3 })); pr.goTo(run.x - 4, run.z, true, (p) => p.exitOut(), 3);
      m.objective('You\'ve been made. <b>Get out</b> of the yard.');
      await m.until(() => dist2(P.x, P.z, yard.x, yard.z) > 120 || [gA, gB, gC].every((e) => e.dead));
      G.police.setLevel(2); m.radio('PRUITT', 'All units, armed suspect fleeing Valencia Power. Suspect assaulted an officer. Shoot on sight.');
      await m.loseWanted('Brandt\'s cops are on you. <b>Lose them</b>.');
      // she is out by her car where he left her: walk up, and in through the door together
      const okw = okOut && !okOut.removed ? okOut : await findPerson(m, S, 'bluewall', 'okafor', { text: 'Bring the photos to <b>Okafor</b>.' });
      if (okw === okOut) await m.meet(okw, { text: 'Bring the photos to <b>Okafor</b>.', name: 'Okafor' });
      await opening(m, okw, { name: 'OKAFOR', noGreet: true, dist: 1.8 });
      await toDoor(m, cp, [okw], [['OKAFOR', 'Not on the street. Inside.']]);
      await onSet(m, 'diner', cp, async (I, X, Z) => {
        const ok = okw; m.put(ok, ...I.at(12.6, 6.75), I.yaw(Math.PI));
        m.seat(ok, ...I.at(12.6, 6.75), I.yaw(Math.PI)); m.seat(P, ...I.at(12.6, 5.25), I.yaw(0));
        m.shot(I.p3(9.0, 1.5, 7.6), I.p3(12.6, 1.05, 6.0), { to: I.p3(9.6, 1.4, 7.0), dur: 7, fov: 40, sway: 0.3, light: ok });
        await m.fade(0, 0.6);
        m.stage({ VINCENT: P, OKAFOR: ok }, { face: false, noMaster: true });
        await m.d('OKAFOR', 'Tell me you have it.', { shot: 'cu' });
        await m.d('VINCENT', 'Pruitt. Hale\'s lieutenant. An envelope as thick as a phone book. And a chat about harbor permits.', { shot: 'cu', do: () => { P.ch.weapon = 'phone'; m.armed = true; } });
        m.armed = false;
        const c = await m.choice('THE PHOTOGRAPHS', [
          { label: 'Hand them to Okafor.', hint: 'Okafor trusts you · The honest road' },
          { label: 'Give her copies. Sell the originals to Saint.', hint: '+$7,000 · Saint trusts you · Okafor won\'t forget' },
          { label: 'Keep them. Leverage is leverage.', hint: 'Nobody is happy' },
        ]);
        if (c === 0) {
          await m.d('VINCENT', 'They\'re yours. All of them.', { shot: 'cu' });
          await m.d('OKAFOR', 'Then I will say something no cop has ever said to you. Thank you.', { shot: 'cu', expr: 'smile' });
          await m.d('OKAFOR', 'Your brother\'s file is open as of tonight. And Cross. That tip call. I am going to pull the tape.', { shot: 'ecu', expr: 'neutral', gest: '' });
          S.addTrust('okafor', 35); S.flags.photos = 'okafor'; m.reward(1500, 70);
        } else if (c === 1) {
          await m.d('VINCENT', 'Copies. The originals are spoken for.', { shot: 'cu' });
          await m.d('OKAFOR', 'Spoken for. By Hale.', { shot: 'ecu', expr: 'angry', gest: '' });
          await m.d('OKAFOR', 'You are playing both sides of a street with no sidewalk. When it caves in, do not look for my hand.', { shot: 'cu', gest: 'point' });
          S.addTrust('okafor', -30); S.addTrust('saint', 20); S.flags.photos = 'saint'; m.reward(7000, 70);
        } else {
          await m.d('VINCENT', 'I\'ll hold on to them until I know who\'s who.', { shot: 'cu' });
          await m.d('OKAFOR', 'That is the whole trouble with this city. Everybody is holding something.', { shot: 'cu', gest: 'shake' });
          S.addTrust('okafor', -10); S.flags.photos = 'kept'; m.reward(1500, 70);
        }
      }, { keepStaff: true });
    } });

  // ====================================================================== 7 · DOCKSIDE DIPLOMACY
  def({ id: 'dockside', title: 'Dockside Diplomacy', sub: 'Port of Valencia', act: 'Act Two',
    onPass: () => { S.after('dockside'); },
    restart() { const p = at(POI.anchor, 4); G.player.teleport(p.x, p.z, POI.anchor.faceYaw + Math.PI); },
    async run(m) {
      const P = m.P, ap = POI.anchor, yd = POI.yard, cl = yd.clear;
      if (!m.giver) G.sky.setTime(22.5); G.sky.locked = true;
      if (m.before(1)) {
      // Petrov out front, feeding the gulls by day or smoking in the doorway at night; he takes Vincent inside
      const petOut = m.giver ? cast(m, 'petrov', ap.front.x, ap.front.z, ap.faceYaw) : null;
      if (petOut) {
        await opening(m, petOut, { name: 'PETROV', dist: 2.0, rise: true });
        m.stage({ VINCENT: P, PETROV: petOut }, { face: false, noMaster: true });
        await m.d('PETROV', 'Inside, wheelman. Out here the walls have only small ears, but there are many of them.', { shot: 'cu', gest: 'wave' });
        m.unstage(); if (petOut.ch) petOut.ch.weapon = 'none';
        await toDoor(m, ap, [petOut]);
      } else await exterior(m, ap, ['Tanner Street', 'The Rusty Anchor'], { mood: 'night' });
      await onSet(m, 'anchorBack', ap, async (I, X, Z) => {
        G.sky.setTime(22.5); // he came in by day, perhaps; he leaves at night
        // the back room ('backroom': a card table under one bulb, the safe, the desk, crates of something): Petrov in the
        // chair that faces the door, as he has for forty years
        const pet = petOut || cast(m, 'petrov', ...I.at(3.6, 2.45), I.yaw(0.4));
        m.seat(pet, ...I.at(3.6, 2.45), I.yaw(0.4), { y: 0.02 }); m.put(P, ...I.at(4.2, 6.5), I.yaw(Math.PI));
        m.shot(I.p3(7.1, 1.85, 0.9), I.p3(3.9, 1.15, 3.6), { to: I.p3(6.7, 1.65, 1.7), dur: 9, fov: 44, sway: 0.3, light: pet });
        await m.fade(0, 0.6);
        const w = m.walk(P, ...I.at(4.9, 4.85), { timeout: 6 });
        m.stage({ VINCENT: P, PETROV: pet }, { face: false, noMaster: true });
        await m.d('PETROV', 'The wheelman. Come. Dmitri, a glass for the mechanic\'s son.', { shot: 'hold', gest: 'wave', after: () => { if (G.audio) G.audio.play('drink', 0.6); } });
        if (S.flags.cleanVireo) await m.d('PETROV', 'My nephew says you brought him a yellow Vireo without a scratch. In my business, this is a reference.', { shot: 'cu', expr: 'smile' });
        else if (S.flags.pressed) await m.d('PETROV', 'Hale\'s bald one gave you my name, I hear. He has a big mouth for such a small man.', { shot: 'cu', expr: 'smile' });
        await m.d('PETROV', 'I knew your father. Thirty years he fixed my trucks. Never once did he ask what was in them. This is the highest form of friendship.', { shot: 'cu' });
        await w;
        await m.d('VINCENT', 'I\'m told you don\'t like Saint Hale.', { shot: 'cu' });
        await m.d('PETROV', 'Like. Ha. Forty years I ran these docks. I buried two wives and one union from this stool.', { shot: 'ots' });
        await m.d('PETROV', 'Then Meridian buys the port authority, and my permits are under review. Now boys in tight suits unload my ships, and call me grandfather.', { shot: 'cu', expr: 'angry' });
        await m.d('PETROV', 'Tonight a truck leaves the container terminal. Cash for the Mayor. Rifles for Hale. I want this truck.', { shot: 'ecu', gest: '', expr: 'neutral' });
        await m.d('VINCENT', 'And what do I get? Besides a warm feeling.', { shot: 'cu' });
        await m.d('PETROV', 'My friendship. In this city it is worth more than the truck. Also, I know where your brother went, the night he vanished.', { shot: 'two' });
        await m.d('VINCENT', 'Say it now.', { shot: 'ecu', gest: '', expr: 'angry' });
        await m.d('PETROV', 'After. A man should be thirsty when he works.', { shot: 'cu', expr: 'smile', gest: 'shrug' });
      }, { keepStaff: true });
      }
      let truck = null;
      if (m.before(2)) {
      // Petrov's two men are waiting at the gate, smoking in the dark: walk or drive up to them
      const a1 = m.ally(yd.gate.x - 6, yd.gate.z - 3, 'kozak', 'smg', { anim: 'smoke' }), a2 = m.ally(yd.gate.x - 6, yd.gate.z + 3, 'kozak', 'shotgun');
      a1.idleAnim = 'smoke'; a1.yaw = a2.yaw = Math.atan2(-1, 0);
      truck = m.vehicle('atlas', cl.x, cl.z + 4, Math.PI / 2, { color: 0x2a4a7a });
      const E = [];
      for (const [ox, oz, w] of [[-12, -8, 'smg'], [10, -10, 'pistol'], [-16, 10, 'pistol'], [14, 12, 'smg'], [0, -16, 'shotgun'], [22, 0, 'rifle'], [-24, 0, 'pistol'], [4, 16, 'smg']]) { const e = m.enemy(cl.x + ox, cl.z + oz, 'hale', w); e.alertRange = 34; E.push(e); }
      if (m.before(1.5)) {
        await m.meet(a1, { text: 'Meet Petrov\'s men at the <b>container terminal gate</b>.', name: 'Petrov\'s men', r: 9, car: 16 });
        // the terminal at night: cranes, stacked steel, a blue truck under the floodlights
        m.cine(true, { blend: 1.1 }); m.mood('night');
        if (P.inVehicle) P.leaveVehicle(true);
        a1.faceTarget = P; a2.faceTarget = P; m.pose(a1, 'idle');
        m.establish({ x: cl.x, z: cl.z + 4 }, { r: 55, h: 30, r1: 26, h1: 9, dur: 7, lookY: 1.5, a: Math.PI * 1.5, credit: ['Port of Valencia', 'Container Terminal'] });
        await m.wait(3.4); G.menus.credit('', '');
        m.frame('cu', a1, P, { dur: 5 });
        await m.say('KOZAK', 'Eight of them. Two of us. One of you. The old man says that is fair.', { ch: a1.ch });
        m.cine(false); m.mood(null);
        m.checkpoint(1.5, 'Terminal gate');
      }
      m.banter([['KOZAK', 'The old man says we follow you. I say we follow whoever is still standing.'], ['PETROV', 'The truck is in the middle of the yard, wheelman. Blue Atlas. Do not scratch my rifles.', { fx: 'phone' }]]);
      a1.follow(4); a2.follow(5.5);
      m.failIf(() => truck.exploded, 'The truck was destroyed.');
      const helper = m.failIf(() => { for (const a of [a1, a2]) { if (a.dead || a.state === 'attack') continue; const t = E.find((e) => !e.dead && dist2(e.x, e.z, a.x, a.z) < 36 && (e.state === 'attack')); if (t) a.attack(t); } for (const a of [a1, a2]) if (!a.dead && a.state !== 'attack' && a.state !== 'follow') a.follow(4.5); return false; }, '');
      // when they are thinning out, a car of reinforcements comes in from the crane side
      let rein = null;
      const rf = m.failIf(() => {
        if (!rein && m.alive(E) <= 4) {
          rein = gangCar(m, 'mesa', cl.x + 90, cl.z - 40, -Math.PI / 2, 'hale', ['smg', 'shotgun', 'pistol']); arriveAndDeploy(rein, cl.x + 18, cl.z - 8, 22); for (const c of rein.crew) E.push(c);
          // the reinforcements: a black car slewing in between the stacks, doors already open
          beat(m, async () => {
            m.shot({ x: cl.x + 26, y: 2.2, z: cl.z - 16 }, { x: rein.v.x, y: 1.0, z: rein.v.z }, { lookEnt: rein.v, lookH: 1.0, dur: 3.2, fov: 30, fov1: 26, sway: 0.9, light: null });
            await m.say('KOZAK', 'More of them, from the cranes. Left side!', { ch: a1.ch });
            await m.wait(0.8);
            m.frame('cu', P, null, { dur: 2.5, hand: true });
            await m.say('VINCENT', 'Keep their heads down. I\'ll take the car.');
          }).catch(() => {});
          m.help('Reinforcements from the <b>crane side</b>.', 4);
        }
        return false;
      }, '');
      await m.killAll(E, 'Clear out <u>Hale\'s crew</u> guarding the truck.');
      m.clearFail(helper); m.clearFail(rf);
      await m.enterVehicle(truck, 'Take the <b>truck</b>.');
      m.checkpoint(2, 'The blue Atlas');
      } else { truck = P.vehicle && P.vehicle.type === 'atlas' ? P.vehicle : m.vehicle('atlas', P.x + 3, P.z, P.yaw, { color: 0x2a4a7a }); truck.mission = true; if (P.vehicle !== truck) P.enterVehicle(truck, true); }
      const u1 = gangCar(m, 'mesa', yd.gate.x - 120, yd.gate.z - 100, 0, 'hale', ['smg', 'pistol']), u2 = gangCar(m, 'warden', yd.gate.x - 110, yd.gate.z + 110, Math.PI, 'hale', ['smg', 'rifle']);
      chase(m, u1); chase(m, u2);
      // in the cab: the old man on the phone, headlights already swinging in at the gate
      await beat(m, async () => {
        m.carShot(truck, 'driver', { dur: 4, fov: 48 });
        await m.say('PETROV', 'Bring it to Dockside Freight, on Tanner. Unless a man gets other ideas. Men do.', { fx: 'phone' });
        m.shot({ x: yd.gate.x + 6, y: 2.4, z: yd.gate.z + 4 }, { x: u1.v.x, y: 1, z: u1.v.z }, { lookEnt: u1.v, lookH: 1.0, dur: 3, fov: 26, sway: 0.8, light: null });
        await m.say('VINCENT', 'I have one idea, Viktor. It involves not getting shot.');
      }, { stop: true });
      m.chatter([5, [['OKAFOR', 'Cross. I hear you are sitting on a truck full of evidence. The Ninth Precinct has a loading dock. I am only saying.', { fx: 'phone' }]]]);
      await m.wait(3);
      const fp = POI.freight, pd = POI.pd2, ca = POI.crossauto;
      // three places, and people waiting at two of them: Petrov at his gate, Okafor at the precinct's loading dock
      const k0 = at(fp, 0.6), petW = cast(m, 'petrov', k0.x, k0.z, fp.faceYaw, { anim: 'smoke', fresh: true });
      const o0 = at(pd, 1.2, 2.4), okW = cast(m, 'okafor', o0.x, o0.z, pd.faceYaw, { anim: 'lean', fresh: true }); if (okW.ch) okW.ch.weapon = 'cup';
      const pickI = await m.arriveAny([{ ...fp.park, yaw: fp.parkYaw, name: 'Petrov', type: 'dest', color: 0xb8e06a }, { ...pd.park, yaw: pd.parkYaw, name: 'Okafor', type: 'police', color: 0x5a9bff, route: false }, { ...ca.park, yaw: ca.parkYaw, name: 'Keep it', type: 'garage', color: 0xffd23d, route: false }],
        { r: 8, park: true, vehicle: truck, stop: true, text: 'Deliver the truck: <b>Petrov</b> at Dockside Freight, <i>Okafor</i> at the 9th Precinct, or keep it at <b>Cross Auto</b>.' });
      m.fails.length = 0; m.stopChatter();
      for (const u of [u1, u2]) for (const c of u.crew) if (!c.dead && !c.removed && dist2(c.x, c.z, P.x, P.z) > 30) G.peds.remove(c); else if (!c.dead && !c.removed) { c.hostile = false; c.flee(P.x, P.z); }
      m.cine(true, { blend: 1.0 });
      P.leaveVehicle(true); truck.locked = true;
      if (pickI !== 0) walkOff(m, petW); if (pickI !== 1) walkOff(m, okW);
      if (pickI === 0) {
        const pet = petW, pp = at(fp, 2.8); m.pose(pet, 'idle'); pet.faceTarget = P;
        m.frame('wide', pet, P, { dur: 6 }); await m.walk(P, pp.x, pp.z, { timeout: 4 }); face(P, pet);
        await m.talk({ VINCENT: P, PETROV: pet }, [
          ['PETROV', 'Not a scratch. You are your father\'s son.', { shot: 'two', expr: 'smile' }],
          ['PETROV', 'Your brother. The night he vanished, he came to my docks asking for a boat. He was not running from Hale, wheelman.', { shot: 'cu', expr: 'neutral' }],
          ['PETROV', 'A car met him at the gate. White. Expensive. He got in by himself.', { shot: 'ecu', gest: '' }],
          ['VINCENT', 'He got in by himself.', { shot: 'cu', gest: '' }],
          ['PETROV', 'A man gets into a car by himself for two reasons. He trusts the driver. Or the driver knows something.', { shot: 'ots', gest: 'point' }],
        ]);
        m.passNote = 'Petrov\'s crew will stand with you.'; S.addTrust('petrov', 40); S.flags.truck = 'petrov'; m.reward(8000, 90); G.combat.give('smg', 96); G.hud.pickupText('Viper SMG — a gift from Petrov');
      } else if (pickI === 1) {
        // she meets him at the loading dock and walks him in; inside the Ninth, a sergeant pretending not to listen
        m.pose(okW, 'idle'); okW.faceTarget = P; okW.ch.weapon = 'none';
        await toDoor(m, pd, [okW], [['OKAFOR', 'Leave the keys in it. A truck this honest should not be left alone on the street.']]);
        await onSet(m, 'bullpen', pd, async (I, X, Z) => {
          // the squad room ('bullpen': six desks, the board, the captain's glass box): in the aisle between the desks
          const ok = okW; m.put(ok, ...I.at(7.4, 6.0), I.yaw(0)); m.put(P, ...I.at(7.4, 8.0), I.yaw(Math.PI));
          m.shot(I.p3(10.9, 2.2, 10.6), I.p3(7.4, 1.4, 6.6), { to: I.p3(10.2, 1.9, 9.8), dur: 6, fov: 40, sway: 0.3, light: ok });
          await m.fade(0, 0.5);
          await m.talk({ VINCENT: P, OKAFOR: ok }, [
            ['OKAFOR', 'Serial numbers filed off. Cash banded with City Hall wrappers. This is a career, Cross. Mine or theirs.', { shot: 'two' }],
            ['VINCENT', 'Petrov is going to want my head.', { shot: 'cu' }],
            ['OKAFOR', 'Petrov has wanted a lot of heads. He is still mostly a man on a bar stool.', { shot: 'cu', gest: 'shrug' }],
          ]);
        }, { keepStaff: true });
        m.passNote = 'Evidence logged. Okafor owes you.'; S.addTrust('okafor', 30); S.addTrust('petrov', -35); S.flags.truck = 'okafor'; m.reward(2500, 90);
      } else {
        m.frame('cu', P, null, { dur: 6 });
        await m.say('VINCENT', 'Cash and rifles. Nobody\'s friend tonight.', { ch: P.ch });
        m.passNote = 'Cash and rifles. Nobody\'s friend.'; S.addTrust('petrov', -40); S.addTrust('saint', -15); S.flags.truck = 'kept'; m.reward(14000, 90); G.combat.give('rifle', 90); G.hud.pickupText('KR-7 Carbine — from the crates');
      }
      m.cine(false);
    } });

  // ====================================================================== 8 · THE HALLORAN RUN
  def({ id: 'halloran', title: 'The Halloran Run', sub: 'Azure Beach', act: 'Act Two',
    onPass: () => { S.after('halloran'); },
    restart() { const p = at(POI.elysium, 6); G.player.teleport(p.x, p.z, POI.elysium.faceYaw + Math.PI); },
    async run(m) {
      const P = m.P, ep = POI.elysium, pier = { x: -231, z: 938 };
      // walked up at whatever hour: the race is at ten, and the clock jumps there after the briefing
      if (!m.giver) { if (P.inVehicle) P.leaveVehicle(true); G.sky.setTime(22.0); } G.sky.locked = true; G.sky.setWeather('clear', false, true);
      const st = lane(ep, 0), syaw = ep.parkYaw;
      const resumed = !m.before(1);
      // the cars at the kerb are the ones that were idling there when he walked up
      const car = resumed && P.vehicle && P.vehicle.type === 'tempest' ? P.vehicle : adoptProp(m, 'car') || m.vehicle('tempest', ep.park.x, ep.park.z + 8, ep.parkYaw, { color: 0x2a4a9a }); car.locked = !resumed; car.mission = true;
      const svc = adoptProp(m, 'svc') || m.vehicle('vireo', ep.park.x, ep.park.z - 9, ep.parkYaw, { color: 0xf0f0f0 }); svc.locked = true;
      const s0 = at(ep, 1.6, 2.2), k0 = at(ep, 2.4, -2.4);
      const saint = cast(m, 'saint', s0.x, s0.z, ep.faceYaw), kes = cast(m, 'kessler', k0.x, k0.z, ep.faceYaw, { anim: animOr('arms', 'lean') });
      if (!resumed) {
      // Ocean Drive: three cars at the kerb, Saint holding court on the pavement
      await opening(m, saint, { name: 'SAINT', dist: 2.2, mark: m.giver ? null : at(ep, 4.2, 0.2), est: [ep, { r: 30, h: 12, r1: 10, h1: 1.8, dur: 7, lookY: 1.6, a: Math.atan2(ep.dir.x, ep.dir.z) + 0.6 }], estHold: 2.6 });
      kes.faceTarget = P;
      await m.talk({ VINCENT: P, SAINT: saint, KESSLER: kes }, [
        ['SAINT', 'Vin! Come and meet your replacement. Kessler, this is the man whose poster is on your wall.', { shot: 'hold', gest: 'wave', expr: 'smile' }],
        ['KESSLER', 'I don\'t have a poster.', { shot: 'cu', to: 'SAINT' }],
        ['SAINT', 'He has a poster.', { shot: 'cu', to: 'VINCENT', gest: '' }],
        ['KESSLER', 'I\'ve seen your tapes, old man. The Castellan run. You brake early.', { shot: 'ots', to: 'VINCENT', gest: 'point' }],
        ['VINCENT', 'I brake once.', { shot: 'ecu', to: 'KESSLER', gest: '' }],
        ['SAINT', 'Listen to that! I have missed this. Here is the evening. Up Ocean Drive, across the city, over the Halloran, and down onto the island.', { shot: 'two', to: 'VINCENT' }],
        ['SAINT', 'Fifty thousand dollars of my money says Vincent Cross is still the best wheel on this coast.', { shot: 'cu', to: 'VINCENT', gest: 'point' }],
        ['KESSLER', 'And when I win?', { shot: 'cu', to: 'SAINT' }],
        ['SAINT', 'Then I have overpaid for nostalgia. Take the blue one, Vin. Gentlemen. Try not to hit anything I own. That is most things.', { shot: 'cu', to: 'VINCENT', expr: 'smile' }],
      ]);
      // by day the grid waits for dark: a cut to ten o'clock on Ocean Drive, the same cars, the neon on
      if (m.giver) await skipTo(m, 22.0, { credit: ['Ocean Drive', '10:00 PM'], est: [ep, { r: 30, h: 12, r1: 12, h1: 2.2, dur: 6, lookY: 1.6, a: Math.atan2(ep.dir.x, ep.dir.z) - 0.5 }], hold: 2.6 });
      m.cine(false);
      }
      if (!kes.removed) { kes.faceTarget = null; kes.goTo(st.x, st.z, false, null, 1.2); } // he wanders off to his car; the race intro takes him
      car.locked = false;
      if (P.vehicle !== car) await m.enterVehicle(car, 'Get in the blue <b>Tempest</b>.');
      m.checkpoint(1, 'The starting line');
      m.policeOff();
      const cps = [[0, 700], [400, 700], [900, 700], [1300, 700], [1300, 1200], [1300, 1700], [1300, 1935], [1300, 2150]];
      let heat = null; // two cruisers join in on the bridge approach
      const r = await race(m, car, { name: 'THE HALLORAN RUN', start: { x: st.x, z: st.z, yaw: syaw }, cps,
        rivals: [{ type: 'tempest', color: 0xc83a32, speed: 34, ped: { look: look('kessler'), name: 'Kessler' } }, { type: 'vesta', color: 0x101014, speed: 30 }, { type: 'brigand', color: 0x6a6f78, speed: 31 }],
        // the grid: low along the line of idling cars, then Vincent at the wheel
        intro: async (rv) => {
          m.cine(true); m.mood('night'); G.peds.remove(kes);
          const k = rv[0].v; m.carShot(k, 'wheel', { dur: 4, sway: 0.4 });
          await m.say('KESSLER', 'Try to keep up, grandpa.', { fx: 'phone' });
          m.carShot(car, 'driver', { dur: 4, fov: 46, fov1: 40 });
          await m.wait(1.6);
          m.cine(false); m.mood(null);
        },
        onCp: (i, place) => {
          if (i === 1) m.banter([['SAINT', 'Fifty thousand dollars, Vincent! No pressure!', { fx: 'phone' }]]);
          else if (i === 3) m.banter(place === 1 ? [['KESSLER', 'You cut me off! That\'s not racing, that\'s assault!', { fx: 'phone' }], ['VINCENT', 'He\'s fast. He doesn\'t know where the road goes, but he\'s fast.']] : [['KESSLER', 'Eat it, grandpa!', { fx: 'phone' }], ['VINCENT', 'He\'s fast. He doesn\'t know where the road goes, but he\'s fast.']]);
          else if (i === 4) { heat = scriptedCops(m, 2, 70); m.later(1.2, () => { const c = heat.list[0]; if (c && !c.v.removed) m.cutaway(c.v, { dur: 2.4 }); }); m.banter([['DISPATCH', 'Street race on the Halloran, four vehicles eastbound. Units, intercept.', { fx: 'radio' }]]); }
          else if (i === 5) beat(m, async () => { // onto the span: cables strobing past, the sea black below
            m.carShot(car, 'chase', { dur: 2.2, sway: 1.0 }); await m.wait(1.1);
            m.carShot(car, 'driver', { dur: 3, fov: 46 });
            await m.say('SAINT', 'The Halloran! Open her up, Vin! I want to hear it from here!', { fx: 'phone' });
          }, { fast: true }).catch(() => {});
        } });
      if (heat) heat.remove();
      const won = r.place === 1; S.flags.raceWon = won;
      G.hud.bigMessage(won ? 'FIRST' : ['', '', 'SECOND', 'THIRD', 'LAST'][r.place], 'The Halloran Run', won ? '#9fe38a' : '#ffd23d', 3.5);
      // over the line: the island road, the car still singing, Saint on the phone
      await beat(m, async () => {
        m.carShot(car, 'chase', { dur: 3, sway: 0.8 });
        await m.wait(1.2);
        m.carShot(car, 'driver', { dur: 5, fov: 44 });
        if (won) await m.say('SAINT', 'Ha! Did you see that? Kessler, did you see your own face? Vin, don\'t move. I\'m coming to you.', { fx: 'phone' });
        else await m.say('SAINT', 'Hm. Five years is a long time, Vin. Even for you. Stay there. We should talk.', { fx: 'phone' });
      });
      // the pier, later
      await m.fade(1, 0.8);
      m.cine(true); if (P.inVehicle) P.leaveVehicle(true);
      for (const rv of r.rivals) { if (!rv.ped.removed) G.peds.remove(rv.ped); if (!rv.v.removed) G.vehicles.removeVehicle(rv.v); }
      G.sky.setTime(23.4);
      P.teleport(pier.x - 3.4, pier.z + 2.2, -Math.PI / 2); m.mood('night');
      m.put(saint, pier.x - 3.4, pier.z, -Math.PI / 2); saint.faceTarget = null;
      m.seat(saint, pier.x - 3.4, pier.z, -Math.PI / 2, { anim: 'lean' }); m.seat(P, pier.x - 3.4, pier.z + 2.2, -Math.PI / 2, { anim: 'lean' });
      G.menus.credit('Azure Pier', 'Later');
      m.shot({ x: pier.x + 28, y: 8, z: pier.z - 12 }, { x: pier.x - 3, y: 1.6, z: pier.z + 1 }, { to: { x: pier.x + 7, y: 2.3, z: pier.z - 5 }, dur: 9, fov: 42, sway: 0.25 });
      await m.fade(0, 1.2); sting('low');
      await m.wait(2.5); G.menus.credit('', '');
      await m.talk({ VINCENT: P, SAINT: saint }, [
        won ? ['SAINT', 'Twelve and a half thousand. Your cut of my winnings. I told Kessler to go and wash my car.', { shot: 'two' }] : ['SAINT', 'Two thousand, for your trouble. Kessler is insufferable now. I blame you.', { shot: 'two' }],
        S.flags.photos === 'saint' ? ['SAINT', 'And thank you for the photographs. Pruitt looks terrible in all of them. I had one framed.', { shot: 'cu', expr: 'smile' }]
          : S.flags.photos === 'okafor' ? ['SAINT', 'You gave my Sergeant to the Okafor woman. I am not angry, Vin. I am taking notes.', { shot: 'cu', expr: 'neutral' }]
          : ['SAINT', 'I hear you are keeping some photographs of my Sergeant. Smart. Everybody in this city is holding something.', { shot: 'cu' }],
        ['SAINT', 'You know what I see from here? Mine. Mine. Leased. Mine. And that tower. Hers.', { shot: 'cu', gest: 'point' }],
        ['SAINT', 'Victoria Lang thinks I am her dog. She holds my leash, and she holds your brother. Yes. I know where Danny is. I have always known.', { shot: 'ecu', gest: '', expr: 'neutral' }],
        ['VINCENT', 'Say that again.', { shot: 'ecu', gest: '', expr: 'angry' }],
        ['SAINT', 'Easy. He moved her money, Vin. Forty million, somewhere only he can reach. She keeps him breathing until he gives it back. I am what stands between your brother and a deep part of the bay.', { shot: 'ots' }],
        ['SAINT', 'Help me take her off the board. You and me, like it was. Danny walks. You get the garage, the docks, half of everything I have.', { shot: 'cu', expr: 'smile' }],
        ['VINCENT', 'You left me in a cell for five years.', { shot: 'cu' }],
        ['SAINT', 'I did not put you in that cell. One day you are going to ask who did. And you are not going to like the answer.', { shot: 'ecu', gest: '', expr: 'neutral' }],
      ], { face: false, side: -1, keep: true });
      const c = await m.choice('SAINT\'S OFFER', [
        { label: '"I\'m listening."', hint: 'Saint trusts you · A door stays open' },
        { label: '"I\'ll get him out myself."', hint: 'Saint is insulted' },
      ]);
      if (c === 0) {
        await m.d('VINCENT', 'I\'m listening. That\'s all it is.', { shot: 'cu' });
        await m.d('SAINT', 'That is all it ever is. Until it isn\'t.', { shot: 'cu', expr: 'smile' });
        S.addTrust('saint', 20); S.flags.saintDeal = true;
      } else {
        await m.d('VINCENT', 'I\'ll get him out myself. Then I\'m coming back for the garage.', { shot: 'cu', expr: 'angry' });
        await m.d('SAINT', 'There is my wheelman. Straight line, foot down. It is why you always hit the wall.', { shot: 'cu', gest: 'shake' });
        S.addTrust('saint', -15); S.flags.saintDeal = false;
      }
      await m.fade(1, 0.8);
      m.unstage(); G.peds.remove(saint);
      const back = at(ep, 4); P.teleport(back.x, back.z, ep.faceYaw);
      car.x = ep.park.x; car.z = ep.park.z + 8; car.yaw = ep.parkYaw; car.vx = car.vz = 0; car.owner = 'player';
      m.cine(false); await m.fade(0, 0.8);
      m.reward(won ? 12500 : 2000, won ? 90 : 40); m.passNote = won ? 'The blue Tempest is yours.' : 'Saint let you keep the blue Tempest anyway.';
    } });

  // ====================================================================== 9 · GLASS TOWER
  def({ id: 'glasstower', title: 'Glass Tower', sub: 'Crown District', act: 'Act Two',
    onPass: () => { S.after('glasstower'); },
    restart() { const p = at(POI.rosa, 4); G.player.teleport(p.x, p.z, POI.rosa.faceYaw + Math.PI); },
    async run(m) {
      const P = m.P, rp = POI.rosa, mp = POI.meridian;
      if (m.before(1)) {
      // Elena out front of Rosa's, too wired to sit: she says hello and takes him in to Izzy
      const elOut = m.giver ? cast(m, 'elena', rp.front.x, rp.front.z, rp.faceYaw) : null;
      if (elOut) { await opening(m, elOut, { name: 'ELENA', dist: 1.9 }); if (elOut.ch) elOut.ch.weapon = 'none'; await toDoor(m, rp, [elOut]); }
      else if (P.inVehicle) P.leaveVehicle(true);
      await onSet(m, 'diner', rp, async (I, X, Z) => {
        const izzy = cast(m, 'izzy', ...I.at(12.6, 5.25), I.yaw(0)), el = elOut || cast(m, 'elena', ...I.at(12.6, 6.75), I.yaw(Math.PI)), rosa = cast(m, 'rosa', ...I.at(9.4, 4.4), I.yaw(1.2));
        m.seat(izzy, ...I.at(12.6, 5.25), I.yaw(0)); m.seat(el, ...I.at(12.6, 6.75), I.yaw(Math.PI)); m.put(P, ...I.at(10.7, 6.1), I.yaw(Math.PI / 2));
        m.shot(I.p3(7.4, 1.8, 8.6), I.p3(12.2, 1.1, 6), { to: I.p3(8.4, 1.5, 7.6), dur: 8, fov: 42, sway: 0.3 });
        await m.fade(0, 0.6);
        await m.talk({ IZZY: izzy, VINCENT: P, ELENA: el, ROSA: rosa }, [
          ['IZZY', 'So your brother is a genius and a jerk. The ledger isn\'t on the laptop. The laptop is a key. The ledger lives on a server on the forty-first floor of Meridian Tower.', { shot: 'cu', to: 'VINCENT' }],
          ['VINCENT', 'You\'re Izzy.', { shot: 'cu', to: 'IZZY' }],
          ['IZZY', 'No names. But yes.', { shot: 'ecu', to: 'VINCENT', gest: '' }],
          ['ELENA', 'Tonight Lang hosts a fundraiser for Aldane\'s re-election. Atrium level. Donors, champagne, a string quartet playing songs about integrity.', { shot: 'cu', to: 'VINCENT' }],
          ['IZZY', 'There\'s an executive terminal behind the security line. You plug this in. I pull the ledger out over the building\'s own wifi. It\'s almost insulting.', { shot: 'ots', to: 'VINCENT' }],
          ['VINCENT', 'How long?', { shot: 'cu', to: 'IZZY' }],
          ['IZZY', 'Forty seconds. If nobody shoots the terminal. Please don\'t let anybody shoot the terminal.', { shot: 'cu', to: 'VINCENT', gest: 'shrug' }],
          ['ELENA', 'You\'ll need a suit. They will smell the Narrows on that jacket from the valet stand.', { shot: 'cu', to: 'VINCENT', expr: 'smile' }],
          ['ROSA', 'He had a suit. For his father\'s funeral. Buy a new one, mijo. That one has bad memories in the lining.', { shot: 'cu', to: 'VINCENT', expr: 'sad' }],
          ['VINCENT', 'And when they notice me?', { shot: 'cu', to: 'ELENA' }],
          ['ELENA', 'Then you do whatever it is you do, and I write it up as a disturbance.', { shot: 'two', to: 'VINCENT', gest: 'shrug' }],
        ], { face: false });
        G.sky.setTime(20.8); G.sky.locked = true; // the fundraiser is tonight: he leaves the diner in the evening
      });
      G.sky.setTime(20.8); G.sky.locked = true;
      m.checkpoint(1, 'Rosa\'s Diner');
      }
      if (m.before(3)) {
      const formal = () => ['suit', 'white', 'kingpin'].includes(P.outfit);
      if (!formal()) { m.help('Meridian security won\'t let a mechanic\'s jacket through the door. <b>VOLT Atelier</b> across the street sells suits.', 10); const b = m.blip(POI.cloth1.front, 'clothes', 'VOLT Atelier', true); m.objective('Buy a <b>suit</b> at VOLT Atelier (Crown District).'); await m.until(() => formal()); m.unblip(b); }
      if (m.before(2)) {
        // across the street from the tower: roll up and stop, or walk up, and the lens tilts up the glass
        await m.arrive(at(mp, 9), { r: 6, text: 'Go to <b>Meridian Tower</b>.', pull: true });
        // the tower from the pavement: the camera tilts up the glass to the forty-first floor
        m.cine(true, { blend: 1.1 }); m.mood('night');
        if (P.inVehicle) P.leaveVehicle(true);
        const t0 = at(mp, 14, -6);
        m.shot({ x: t0.x, y: 1.4, z: t0.z }, { x: mp.door.x, y: 3, z: mp.door.z }, { toLook: { x: mp.door.x - mp.dir.x * 10, y: 120, z: mp.door.z - mp.dir.z * 10 }, dur: 7, fov: 50, fov1: 44, sway: 0.25, light: null });
        G.menus.credit('Crown District', 'Meridian Tower');
        await m.say('IZZY', 'Forty-first floor. Their whole network, behind one door with a sticky note on it. Walk in like you belong there.', { fx: 'phone' });
        G.menus.credit('', '');
        m.cine(false); m.mood(null);
        m.checkpoint(2, 'Meridian Tower');
      }
      // the revolving door is the trigger; he walks in with the donors
      await m.door(mp, { text: 'Enter <b>Meridian Tower</b>.', r: 2.6 });
      await toDoor(m, mp);
      await m.fade(1, 0.4); m.stopWalks();
      const I = G.interiors.enter(setKind('lobby'), mp, true); m.onCleanup(() => { if (P.interior && P.interior.poi === mp) G.interiors.leave(true); });
      // guests, guards on the rope line, two more walking the floor
      const gx = I.x0, gz = I.z0, guards = [];
      for (let i = 0; i < 12; i++) m.ped({ x: gx + rand(4, I.w - 4), z: gz + rand(14, 30), kind: 'suit', role: 'civ', anim: pick(['talk', 'idle', 'phone', 'talk']), state: 'stand', persist: true });
      const ald0 = { x: gx + I.w / 2 + 5, z: gz + 15 }, aldane = cast(m, 'aldane', ald0.x, ald0.z, Math.PI, { anim: 'talk', role: 'civ' });
      for (const [x, z, w] of [[8, 9, 'pistol'], [I.w - 8, 9, 'pistol'], [I.w / 2 - 4, 6, 'smg'], [I.w / 2 + 4, 6, 'smg']]) { const e = m.enemy(gx + x, gz + z, 'hale', w, { kind: 'suit', hostile: false, guard: false, health: 120 }); e.yaw = 0; guards.push(e); }
      m.cine(false);
      await m.fade(0, 0.6);
      const sneak = stealth(m, [
        { ped: guards[0], route: [{ x: gx + 8, z: gz + 9 }, { x: gx + 8, z: gz + 22 }] },
        { ped: guards[1], route: [{ x: gx + I.w - 8, z: gz + 9 }, { x: gx + I.w - 8, z: gz + 24 }] },
        { ped: guards[2], yaw: Math.PI }, { ped: guards[3], yaw: Math.PI },
      ], { range: 9, half: 0.55, label: 'SECURITY', onSpotted: () => { m.banter([['IZZY', 'They made you. Okay. Plan B is the same as plan A, but louder.', { fx: 'phone' }], ['GUARD', 'Sir! Sir, stop right there!']]); } });
      m.help('Guests give you cover. The guards on the rope line watch the room; the ones on the floor walk a beat. Stay out of their <b>sight cones</b> — or don\'t, and do it the loud way.', 10);
      m.chatter([3, [['ALDANE', 'Friends! Friends. When I look at this harbor, I do not see cranes. I see cradles. I see the future of Port Valencia!'], ['VINCENT', 'That\'s the Mayor. He looks smaller in person.']], 5, [['IZZY', 'Terminal\'s straight ahead, past the rope line. I can see you on their cameras. Nice suit. You look like a divorce lawyer.', { fx: 'phone' }]]]);
      const term = { x: gx + I.w / 2, z: gz + 3.2 };
      // the terminal's screen catches the eye from across the room: reach it
      await m.arrive(term, { r: 2, text: 'Reach the <b>executive terminal</b> behind the security line. Stay unseen if you can.', onFoot: true, cue: 'glint', h: 1.15 });
      m.stopChatter(); sneak.stop();
      const quiet = !sneak.spotted;
      // (not seen: nobody moves until one of them looks round and shouts. They used to come running while Izzy was still talking)
      let raised = false; const raise = () => { if (raised) return; raised = true; for (const e of guards) { e.hostile = true; if (!e.dead && e.state !== 'attack') e.attack(P); } G.peds.alarm(term.x, term.z, 60, 'gunfire', P); aldane.cower(60); };
      aldane.invincible = true; if (!quiet) raise(); else for (const e of guards) if (!e.dead) { e.stand('idle', e.yaw); e.hostile = false; }
      // the drive goes in, the screens wake up, and the room turns round
      await beat(m, async () => {
        P.ch.weapon = 'phone'; m.armed = true;
        m.frame('cu', P, null, { dur: 3, push: 0.08 });
        await m.say('IZZY', 'Plugged in. I\'m pulling it now. Forty seconds. Be boring for forty seconds.', { fx: 'phone' });
        const g0 = guards.find((g) => !g.dead);
        if (g0 && quiet) { face(g0, P); m.frame('cu', g0, P, { dur: 2.5, hand: true }); raise(); g0.stand('idle'); await m.say('GUARD', 'Terminal! Somebody\'s on the terminal! Take him down!', { ch: g0.ch }); }
        m.armed = false; P.ch.weapon = 'none';
      });
      raise(); for (const e of guards) if (!e.dead && e.state !== 'attack') e.attack(P);
      m.objective('Hold the terminal while the <i>ledger uploads</i>.'); m.timer(40, 'UPLOAD');
      // three ways in: the front doors, the left stairwell, the service lift on the right. Izzy calls each one off the cameras.
      const wv = waves(m, [
        { from: { x: gx + I.w / 2, z: gz + I.d - 4 }, car: null, crew: ['pistol', 'smg', 'pistol'], call: [['IZZY', 'Front doors. They are coming in the front like it is a party.', { fx: 'phone' }]], help: 'From the <b>front doors</b>.' },
        { from: { x: gx + 3, z: gz + 18 }, car: null, crew: ['smg', 'shotgun'], call: [['IZZY', 'Left stairwell. Three suits. I can see them on the cameras.', { fx: 'phone' }]], help: 'From the <b>left stairwell</b>.' },
        { from: { x: gx + I.w - 3, z: gz + 16 }, car: null, crew: ['smg', 'pistol', 'shotgun'], call: [['IZZY', 'Service lift, right side. Ding.', { fx: 'phone' }], ['IZZY', 'Halfway. They are sending more suits. Why are there always more suits.', { fx: 'phone' }]], help: 'From the <b>service lift</b>, right.' },
      ], { at: term, first: 8, every: 11, target: P });
      const leftT = m.leash(() => dist2(P.x, P.z, term.x, term.z), 16, 'You left the terminal. The upload was cut.', 'Stay near the <b>terminal</b>. The upload is dropping.', 5);
      const up = m.failIf(() => { m.meter('UPLOAD', 1 - Math.max(0, m.timeLeft()) / 40, '#7ad0ff'); return false; }, '');
      await m.until(() => m.timeLeft() <= 0);
      m.timer(null); wv.stop(); m.clearFail(leftT); m.clearFail(up); m.meter(null);
      await m.fade(1, 0.4); // (behind the black, not before it: they used to drop dead together in front of you)
      for (const u of wv.units) for (const e of u.crew) if (!e.dead) e.damage(9999, null, 'hit');
      for (const e of guards) if (!e.dead) { e.damage(9999, null, 'hit'); }
      G.interiors.leave(true, true);
      // Lang: upstairs, on her own floor, with the city at her back
      await onSet(m, 'exec', mp, async (I2, X, Z) => {
        for (const p of G.interiors.npcs) if (!p.removed) G.peds.remove(p);
        // Lang's floor ('penthouse': glass on two sides, her desk on a rug, the harbour model under glass): she is at the
        // window with the city at her back, and turns from it as he comes in past the model
        const lang = cast(m, 'lang', ...I2.at(11.6, 1.4), I2.yaw(Math.PI)); m.put(P, ...I2.at(12.6, 10.4), I2.yaw(Math.PI));
        m.shot(I2.p3(7.0, 1.55, 6.6), I2.p3(11.6, 1.5, 1.4), { toLook: I2.p3(12.2, 1.5, 5.4), dur: 6, fov: 40, sway: 0.4, light: lang }); sting('low');
        await m.fade(0, 0.5);
        m.walk(P, ...I2.at(12.6, 8.3), { timeout: 4 });
        await m.walk(lang, ...I2.at(12.2, 5.6), { timeout: 7 }); face(lang, P); face(P, lang);
        await m.talk({ VINCENT: P, LANG: lang }, [
          ['LANG', 'Mister Cross. Please. Lower that. You will frighten the cellist.', { shot: 'cu', gest: '' }],
          ['LANG', 'Victoria Lang. You have your father\'s hands, and your brother\'s regrettable initiative.', { shot: 'ots' }],
          ['VINCENT', 'Where is he?', { shot: 'cu', expr: 'angry', push: 0.1 }],
          ['LANG', 'Safe. Fed. Being difficult. Daniel reallocated forty million dollars of project funds to an account I cannot locate. Until he corrects that, he is the most valuable employee I have.', { shot: 'cu', react: true }],
          ['VINCENT', 'Saint told me he was looking for him.', { shot: 'ots' }],
          ['LANG', 'Mister Hale delivered him. To my door, in his own car. I understand they have known each other since Daniel was a boy. It made the conversation easier.', { shot: 'ecu', gest: '', push: 0.08 }],
          ['LANG', 'The ledger you just sent your journalist is encrypted. Daniel holds the key. So you see, we both need him intact. I had hoped we could be adults about this.', { shot: 'two' }],
          ['VINCENT', 'Adults. You have my brother in a box.', { shot: 'cu' }],
          ['LANG', 'I have him in a suite. And before you make me the villain of your evening, ask Daniel why he took a job with people you despise.', { shot: 'low' }],
          ['LANG', 'Ask him about a payphone on Tillman Street.', { shot: 'ecu', gest: '', pause: 0.4, push: 0.15 }],
          ['VINCENT', 'What payphone?', { shot: 'ecu', gest: '', expr: 'neutral' }],
          ['LANG', 'Security will give you thirty seconds. I am told that is sporting. Good night, Mister Cross.', { shot: 'ots', gest: '' }],
        ]);
        G.peds.remove(lang);
      }, { stay: true });
      m.cine(false); await m.fade(0, 0.5);
      m.checkpoint(3, 'Out of the tower');
      }
      G.police.setLevel(4);
      m.radio('DISPATCH', 'All units, armed intruder at Meridian Tower. Chief Brandt authorises lethal force. Repeat, lethal force.');
      await m.loseWanted('Every cop on Brandt\'s payroll is coming. <b>Disappear</b>.');
      await m.phone('ELENA', [['ELENA', 'We got it. Vincent, we got all of it. Izzy is crying. She says it\'s allergies.'], ['ELENA', 'Hold on. Rosa says there are cars outside. Black ones. Vincent, they\'re not parking, they\'re']]);
      if (G.audio) { G.audio.play('glass', 0.9); G.audio.gun('smg', P.x, P.y + 1, P.z, 0.5); }
      m.reward(5000, 110);
    } });

  // ====================================================================== 10 · ASHES
  def({ id: 'ashes', title: 'Ashes', sub: 'The Narrows', act: 'Act Two', passNote: 'Everyone has gone to ground at the Rusty Anchor.',
    onPass: () => { ashesStage = 0; S.after('ashes'); },
    onFail: () => { /* stays available: driving back up to Rosa's starts it again */ },
    restart() { const rp = POI.rosa, hp = POI.hospital; if (ashesStage >= 3) { const p = at(hp, 5); G.player.teleport(p.x, p.z, hp.faceYaw + Math.PI); } else if (ashesStage >= 2) { G.player.teleport(rp.park.x, rp.park.z + 3, rp.parkYaw); } else { const p = lane(POI.meridian, 0); G.player.teleport(p.x, p.z + 4, Math.PI / 2); } },
    async run(m, opts) {
      const P = m.P, rp = POI.rosa, hp = POI.hospital, jp = POI.jax;
      if (!opts.retry) ashesStage = 0;
      G.sky.setTime(23.0); G.sky.locked = true; G.sky.setWeather('rain', true, true); m.policeOff(); G.police.clear();
      let car = null;
      if (ashesStage < 2) {
        if (opts.retry && !P.inVehicle) { const v = m.vehicle('calder', P.x + 3, P.z, Math.PI / 2, { color: 0x3a3a44, parked: false }); P.enterVehicle(v, true); }
        // ---- get there
        if (dist2(P.x, P.z, rp.front.x, rp.front.z) > 70) {
          const T = clamp(dist2(P.x, P.z, rp.front.x, rp.front.z) / 17 + 35, 70, 190);
          m.timer(T, 'ROSA\'S'); const late = m.failIf(() => m.timeLeft() <= 0, 'You were too late.');
          m.objective('Get to <b>Rosa\'s Diner</b>. Now.');
          m.chatter([1, [['VINCENT', 'Pick up. Rosa, pick up.']], 6, [['DISPATCH', 'All units be advised, shots fired on Hudson Street, the Narrows. Units responding. Correction. Stand down. Command says stand down.', { fx: 'radio' }], ['VINCENT', 'Stand down. Brandt is letting it burn.']]]);
          const b = m.blip(rp.park, 'dest', "Rosa's", true);
          await m.until(() => dist2(P.x, P.z, rp.front.x, rp.front.z) < 62);
          m.unblip(b); m.timer(null); m.clearFail(late); m.stopChatter();
        }
        ashesStage = 1;
        // ---- the diner under fire
        const v1 = m.vehicle('mesa', rp.street.x - 9, rp.street.z, 0.5, { color: 0x101014, lights: true }), v2 = m.vehicle('warden', rp.street.x + 10, rp.street.z + 1, -0.6, { color: 0x101014, lights: true }); v1.locked = v2.locked = true;
        const E = [];
        for (const [f, s, w] of [[3.5, -6, 'smg'], [4, 5, 'pistol'], [6.5, -1, 'shotgun'], [7, 9, 'pistol'], [5, -11, 'smg'], [8, 3, 'rifle']]) { const p = at(rp, f, s), e = m.enemy(p.x, p.z, 'hale', w, { hostile: false, guard: false, anim: 'aim' }); e.yaw = rp.faceYaw + Math.PI; e.alertRange = 30; E.push(e); }
        m.cine(true); m.mood('fire');
        const far = at(rp, 30, -24);
        m.shot({ x: far.x, y: 1.4, z: far.z }, { x: rp.door.x, y: 2.2, z: rp.door.z }, { to: { x: far.x - 6 * rp.dir.x + 4, y: 1.7, z: far.z - 6 * rp.dir.z }, dur: 7, fov: 34, fov1: 30, sway: 1.0 }); sting('hit');
        for (let i = 0; i < 5; i++) { const e = E[i % E.length]; if (G.audio) G.audio.gun(i % 2 ? 'smg' : 'pistol', e.x, 1.4, e.z, 1); e.ch.recoil = 1; if (G.audio && i === 2) G.audio.playAt('glass', rp.door.x, 2, rp.door.z, 1.6); await m.wait(0.35); }
        await m.say('THUG', 'Light it up! Saint wants the reporter, and he doesn\'t care what she\'s standing next to!', { ch: E[0].ch });
        m.frame('cu', P, null, { dur: 4, push: 0.2, hand: true });
        await m.say('VINCENT', 'No. No, no, no.');
        m.cine(false); m.mood(null);
        for (const e of E) { e.idleAnim = null; e.hostile = true; e.attack(P); }
        m.leash(() => dist2(P.x, P.z, rp.front.x, rp.front.z), 110, 'You left Rosa and Elena to die.', 'Rosa and Elena need you. <b>Go back.</b>');
        m.objective('Kill the <u>men attacking the diner</u>.');
        await m.until(() => m.alive(E) <= 2);
        const u = gangCar(m, 'calder', rp.street.x + 140, rp.street.z, -Math.PI / 2, 'hale', ['smg', 'shotgun', 'pistol']); arriveAndDeploy(u, rp.street.x + 16, rp.street.z, 24);
        m.radio('THUG', 'He\'s here! Cross is here! Get the other car round!', null);
        await m.killAll([...E, ...u.crew], 'Kill the <u>men attacking the diner</u>.');
        m.fails.length = 0;
        if (P.inVehicle) P.leaveVehicle(true);
        // ---- inside: Rosa is hit
        await onSet(m, 'diner', rp, async (I, X, Z) => {
          m.mood('fire');
          const rosa = cast(m, 'rosa', ...I.at(8.6, 4.9), I.yaw(Math.PI / 2)), el = cast(m, 'elena', ...I.at(9.4, 5.9), I.yaw(-2.4), { anim: 'kneel' });
          m.seat(rosa, ...I.at(8.6, 4.9), I.yaw(Math.PI / 2), { anim: 'dead', y: 0 }); rosa.ch.deathDir = 1; m.seat(el, ...I.at(9.4, 5.9), I.yaw(-2.4), { anim: 'kneel' });
          m.put(P, ...I.at(7, 8.4), I.yaw(Math.PI));
          m.shot(I.p3(11.8, 2.3, 8.4), I.p3(8.8, 0.5, 5.2), { to: I.p3(11, 1.9, 7.6), dur: 8, fov: 40, sway: 0.8 });
          await m.fade(0, 0.5); sting('sad');
          const w = m.walk(P, ...I.at(7.9, 6.0), { run: true, anim: 'kneel', timeout: 4 });
          m.stage({ VINCENT: P, ELENA: el, ROSA: rosa }, { face: false, noMaster: true });
          await m.d('ELENA', 'Vincent! She\'s hit. She pushed me behind the counter, she just', { shot: 'cu', to: 'VINCENT', expr: 'fear' });
          await m.d('ROSA', 'Stop shouting. It is my side. I have had worse from the fryer.', { shot: 'high', to: 'VINCENT', gest: '', expr: 'sad' });
          await w;
          await m.d('VINCENT', 'Rosa. Look at me. Stay with me.', { shot: 'cu', to: 'ROSA', expr: 'fear', gest: '' });
          await m.d('ROSA', 'My floor. Look what they did to my floor.', { shot: 'high', to: 'VINCENT', gest: '' });
          await m.d('ELENA', 'The ambulance says twenty minutes. Dispatch keeps dropping the call.', { shot: 'cu', to: 'VINCENT' });
          await m.d('VINCENT', 'Then we don\'t wait. Get the door.', { shot: 'ecu', to: 'ELENA', gest: '', expr: 'angry' });
        }, { music: 'off' });
        ashesStage = 2;
      }
      if (ashesStage < 3) {
        // ---- the drive to Valencia General
        if (opts.retry && ashesStage === 2) await m.fade(0, 0.6);
        car = P.lastVehicle && !P.lastVehicle.removed && !P.lastVehicle.dead && P.lastVehicle.s.kind !== 'bike' && dist2(P.lastVehicle.x, P.lastVehicle.z, rp.park.x, rp.park.z) < 45 ? P.lastVehicle : m.vehicle('calder', rp.park.x, rp.park.z, rp.parkYaw, { color: 0x3a3a44, parked: false });
        car.locked = false; if (P.vehicle !== car) { if (P.inVehicle) P.leaveVehicle(true); P.enterVehicle(car, true); }
        const rosa = cast(m, 'rosa', car.x, car.z + 2), el = cast(m, 'elena', car.x, car.z - 2); rosa.enterVehicle(car, 1); el.enterVehicle(car, 2);
        m.timer(135, 'ROSA'); m.failIf(() => m.timeLeft() <= 0, 'Rosa didn\'t make it.');
        m.failIf(() => car.dead || car.exploded || car.inWater, 'The car was wrecked.'); m.leash(() => (P.vehicle === car ? 0 : dist2(P.x, P.z, car.x, car.z)), 20, 'You left Rosa in the car.', 'Rosa is in the car. <b>Go back.</b>');
        m.objective('Get <i>Rosa</i> to <b>Valencia General</b>. Fast — and smooth. Every crash costs her.');
        let lastH = car.health, hitT = 0, hits = 0;
        m.failIf(() => { hitT -= G.dt; if (car.health < lastH - 9 && hitT <= 0) { hitT = 2.5; hits++; if (hits < 8) G.hud.timerEnd -= 4; m.help('<b>Easy!</b> Every crash costs Rosa time.', 2); G.cam.shake(0.4); if (hits === 1) m.banter([['ROSA', 'Ay! Who taught you to drive?'], ['VINCENT', 'You did. In the bread van.'], ['ROSA', 'I did, didn\'t I.']]); else if (hits === 3) m.banter([['ELENA', 'She\'s bleeding through the towel! Easy!']]); } lastH = car.health; return false; }, '');
        m.chatter([2, [['ELENA', 'Keep pressure on it. Rosa, talk to me.'], ['ROSA', 'The reporter is bossy. I like her.'], ['VINCENT', 'Don\'t talk.'], ['ROSA', 'First he says stay with me. Then he says don\'t talk. Make up your mind, mijo.']], 12, [['ROSA', 'Vincent. If I don\'t. The thing Danny tried to fix.'], ['VINCENT', 'You tell me at the hospital.'], ['ROSA', 'Stubborn. Like your father. Like both of you.']]]);
        // the ambulance bay: a faint bay outline under the canopy, and the car brakes into it by itself
        await m.arrive(hp.park, { r: 9, park: true, yaw: hp.parkYaw, vehicle: car, stop: true, type: 'hospital', name: 'Valencia General' });
        m.timer(null); m.fails.length = 0; m.stopChatter();
        // ---- the emergency doors
        m.cine(true, { blend: 0.9 });
        const md = cast(m, 'rosa', hp.door.x, hp.door.z, hp.faceYaw, { look: undefined, kind: 'medic', name: 'Nurse' }), md2 = m.ped({ x: hp.door.x + hp.dir.z * 1.5, z: hp.door.z - hp.dir.x * 1.5, yaw: hp.faceYaw, kind: 'medic', invincible: true });
        m.shot({ x: car.x + hp.dir.x * 9 + hp.dir.z * 6, y: 1.5, z: car.z + hp.dir.z * 9 - hp.dir.x * 6 }, { x: car.x, y: 1.2, z: car.z }, { to: { x: car.x + hp.dir.x * 7 + hp.dir.z * 3, y: 1.7, z: car.z + hp.dir.z * 7 - hp.dir.x * 3 }, dur: 8, fov: 38, sway: 0.9 });
        m.walk(md, car.x - hp.dir.x * 1.8, car.z - hp.dir.z * 1.8, { run: true, wait: false }); await m.walk(md2, car.x - hp.dir.x * 1.8 + 1, car.z - hp.dir.z * 1.8 + 1, { run: true, timeout: 5 });
        await m.say('MEDIC', 'Gunshot, left side. We have her. Sir. Sir, let go of the door. We have her.', { ch: md.ch });
        await m.fade(1, 0.9);
        G.peds.remove(rosa); G.peds.remove(el); G.peds.remove(md); G.peds.remove(md2); if (P.inVehicle) P.leaveVehicle(true);
        ashesStage = 3;
      }
      // ---- dawn outside the hospital
      G.sky.setTime(5.6); G.sky.setWeather('cloudy', true, true);
      if (!m.cineOn) m.cine(true); m.mood('dawn');
      const el0 = at(hp, 1.4, 1.2), el = cast(m, 'elena', el0.x, el0.z, hp.faceYaw, { anim: animOr('arms', 'idle') }); const pp = at(hp, 2.6, -0.6); m.put(P, pp.x, pp.z); face(P, el); face(el, P);
      m.shot({ x: pp.x + hp.dir.x * 10 + 3, y: 3.5, z: pp.z + hp.dir.z * 10 + 3 }, { x: hp.door.x, y: 4, z: hp.door.z }, { to: { x: pp.x + hp.dir.x * 5 + 1.5, y: 1.7, z: pp.z + hp.dir.z * 5 + 1.5 }, toLook: { x: el0.x, y: 1.4, z: el0.z }, dur: 7, fov: 40, sway: 0.3 });
      G.menus.credit('Valencia General', '5:40 AM');
      await m.fade(0, 1.2); await m.wait(1.6); G.menus.credit('', '');
      await m.talk({ VINCENT: P, ELENA: el }, [
        ['ELENA', 'She\'s in surgery. They say she is strong. I told them they had no idea.', { shot: 'cu', expr: 'sad' }],
        ['ELENA', 'They knew exactly where I was, Vincent. Nobody followed us that night. I checked. I always check.', { shot: 'ots', expr: 'neutral' }],
      ], { keep: true });
      if (G.audio) G.audio.play('phone', 0.7); await m.wait(1.1); m.pose(P, 'phone');
      await m.d('IZZY', 'Hey. Don\'t talk. Listen. I ran a sweep on everything that has been near that laptop. There is a beacon on your car. The Brigand. It has been pinging a Hale server for nine days.', { fx: 'phone', shot: () => m.frame('cu', P, el, { dur: 14 }) });
      await m.d('IZZY', 'It\'s a shop unit. Cheap. The kind you would buy at exactly one parts counter in Ironside.', { fx: 'phone', shot: () => m.frame('ecu', P, el, { dur: 9 }) });
      await m.d('VINCENT', 'Jax.', { shot: 'hold', gest: '', expr: 'angry' });
      m.unstage(); m.cine(false); walkOff(m, el, hp);
      // ---- Wrench Works
      if (!car || car.removed || dist2(car.x, car.z, P.x, P.z) > 30) m.vehicle('calder', hp.park.x, hp.park.z, hp.parkYaw, { color: 0x3a3a44, parked: false });
      m.chatter([4, [['VINCENT', 'The storage unit. Elena\'s office. Rosa\'s.'], ['VINCENT', 'Every door I opened, they were already standing behind it.']]]);
      // Jax is in the shop doorway in the half-dark, on his knees over a toolbox, and he hears the car before he sees it
      const j0 = at(jp, 0.6, -1.0), jax = cast(m, 'jax', j0.x, j0.z, jp.faceYaw, { anim: 'kneel', fresh: true }); const mk2 = at(jp, 2.8);
      await m.meet(jax, { text: 'Find <b>Jax</b> at Wrench Works.', name: 'Jax', r: 10, car: 18 });
      m.cine(true, { blend: 1.0 }); m.mood('night');
      if (P.inVehicle) P.leaveVehicle(true);
      // from the street, low, as Vincent walks into the light of the shop
      { const c0 = at(jp, 6.5); m.shot({ x: c0.x - jp.dir.z * 5 + jp.dir.x * 2, y: 1.3, z: c0.z + jp.dir.x * 5 + jp.dir.z * 2 }, { x: j0.x, y: 1.0, z: j0.z }, { dur: 6, fov: 36, sway: 0.5 }); }
      const wj = m.walk(P, mk2.x, mk2.z, { timeout: 7 });
      await m.wait(1.4); jax.faceTarget = P;
      if (dist2(P.x, P.z, mk2.x, mk2.z) > 4) await wj;
      await m.talk({ VINCENT: P, JAX: jax }, [
        ['JAX', 'I was going to tell you. I swear to God, Vin. I was going to tell you today.', { shot: 'cu', anim: 'handsup', expr: 'fear' }],
        ['VINCENT', 'Rosa\'s in surgery.', { shot: 'cu', gest: '', expr: 'angry', do: () => { m.walks.length = 0; P.autoMove = null; } }],
        ['JAX', 'I know. I know, I heard. They said nobody gets hurt. They said they only wanted to know where the laptop went.', { shot: 'ots', anim: 'idle' }],
        ['VINCENT', 'Who?', { shot: 'ecu', gest: '' }],
        ['JAX', 'Harborline. It\'s Hale. It was always Hale. They bought my note the week Danny disappeared.', { shot: 'cu', expr: 'sad' }],
        ['JAX', 'Deke came in with my little sister\'s school picture. He just put it on the counter. He didn\'t say anything.', { shot: 'ecu', gest: '' }],
        ['JAX', 'I told them about the storage unit. I put the beacon on your dad\'s car. I gave you a gun, and I prayed you would be faster than them. That\'s all of it. That\'s the whole thing.', { shot: 'two' }],
        ['VINCENT', 'She fed you. Every Sunday. Danny told me.', { shot: 'cu', gest: '' }],
        ['JAX', 'I know.', { shot: 'ecu', gest: '', expr: 'sad' }],
      ], { keep: true });
      const c = await m.choice('JAX', [
        { label: '"Get up. You work for me now."', hint: 'Jax stays, and owes you everything' },
        { label: '"Take your sister and leave Port Valencia."', hint: 'You never see him again' },
      ]);
      if (c === 0) {
        await m.d('VINCENT', 'Get up. You\'re going to pull that beacon off my car and put it on Deke\'s. Then you\'re going to build me something that can go through a wall.', { shot: 'cu' });
        await m.d('JAX', 'You\'re not going to', { shot: 'cu', expr: 'fear', gest: '' });
        await m.d('VINCENT', 'Rosa is going to want to yell at you herself. I\'m not taking that away from her.', { shot: 'two', gest: '' });
        S.flags.jax = 'forgiven'; S.addTrust('rosa', 10);
      } else {
        await m.d('VINCENT', 'Take your sister and go. Tonight. If I see that van in Ironside tomorrow, I stop being Danny\'s brother and start being Saint\'s old partner.', { shot: 'cu', expr: 'angry' });
        await m.d('JAX', 'Vin.', { shot: 'ecu', gest: '', expr: 'sad' });
        await m.d('VINCENT', 'Go.', { shot: 'ecu', gest: '' });
        S.flags.jax = 'gone';
      }
      m.cine(false); m.reward(3500, 120);
    } });
}
void deploy; void kb;
