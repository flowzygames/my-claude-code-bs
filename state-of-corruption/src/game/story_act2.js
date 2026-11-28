// ACT TWO — THE MACHINE. Allies, the tower, and the night it all burns.
// Every spoken line is written as an upper-case speaker id followed by the text, both plain string literals.
import { G } from '../g.js';
import { POI } from '../world/map.js';
import { dist2, rand, pick, clamp } from '../util.js';
import { sting, animOr } from './missions.js';
import { cast, look, at, lane, face, kb, inside, gangCar, deploy, chase, arriveAndDeploy, race } from './storykit.js';

let ashesStage = 0; // checkpoint inside "Ashes" (survives a retry)

export function defineAct2(S) {
  const def = (d) => G.missions.define(d);

  // ====================================================================== 6 · BLUE WALL
  def({ id: 'bluewall', title: 'Blue Wall', sub: 'Midtown', act: 'Act Two',
    onPass: () => { S.after('bluewall'); },
    restart() { const p = at(POI.cafe, 4); G.player.teleport(p.x, p.z, POI.cafe.faceYaw + Math.PI); },
    async run(m) {
      const P = m.P, cp = POI.cafe, pl = POI.plant, hq = POI.pd1;
      if (P.inVehicle) P.leaveVehicle(true);
      await inside(m, 'diner', cp, async (I, X, Z) => {
        const ok = cast(m, 'okafor', X + 12.6, Z + 6.75, Math.PI);
        m.seat(ok, X + 12.6, Z + 6.75, Math.PI); m.put(P, X + 7, Z + 8.3, Math.PI);
        m.shot({ x: X + 7.4, y: 1.7, z: Z + 2.6 }, { x: X + 12.4, y: 1.1, z: Z + 6.6 }, { to: { x: X + 8.6, y: 1.5, z: Z + 3.6 }, dur: 9, fov: 40, sway: 0.3 });
        await m.fade(0, 0.6);
        const w = m.walk(P, X + 10.9, Z + 6.0, { timeout: 7 });
        m.stage({ VINCENT: P, OKAFOR: ok }, { face: false, noMaster: true });
        await m.d('OKAFOR', 'Vincent Cross. Grand theft auto, felony evading, accessory to armed robbery. Sit down. If I wanted you in cuffs, I would have sent a younger cop.', { shot: 'hold' });
        await w; m.seat(P, X + 12.6, Z + 5.25, 0);
        await m.d('VINCENT', 'Internal Affairs. I thought you people were a rumour.', { shot: 'cu' });
        await m.d('OKAFOR', 'We are four detectives and a broken copier. Half the department wants me transferred. The other half has a pool on when.', { shot: 'cu', gest: 'shrug' });
        await m.d('OKAFOR', 'I worked your case, you know. Five years ago. Junior on the task force.', { shot: 'ots' });
        await m.d('OKAFOR', 'There was an anonymous tip that morning. Nine fourteen, from a payphone. Nobody ever ran it down. Somebody upstairs made sure nobody did.', { shot: 'ecu', gest: '' });
        await m.d('VINCENT', 'Saint.', { shot: 'ecu', gest: '', expr: 'angry' });
        await m.d('OKAFOR', 'That is what I assumed too.', { shot: 'cu', gest: '' });
        await m.d('OKAFOR', 'Chief Brandt has a bagman. Sergeant Pruitt. Every Thursday, Pruitt takes an envelope from Hale\'s people and carries it home to the Chief like a good dog.', { shot: 'two', expr: 'neutral' });
        await m.d('OKAFOR', 'I cannot tail him. He knows every plate in the motor pool. He does not know you.', { shot: 'cu' });
        await m.d('VINCENT', 'You want a felon to follow a cop.', { shot: 'cu', expr: 'neutral' });
        await m.d('OKAFOR', 'I want one honest photograph in a dishonest town. Stay back. Stay quiet. It is my own camera, so try not to get shot holding it.', { shot: 'ots', gest: 'point' });
        await m.d('OKAFOR', 'And Cross. Your brother\'s missing-persons report was closed the day it was filed. By the Chief\'s office. Help me, and I open it myself.', { shot: 'ecu', gest: '' });
      }, { keepStaff: true });
      const pl0 = lane(hq); const pr = m.driven('cruiser', pl0.x, pl0.z, hq.parkYaw, { look: look('pruitt'), kind: 'cop', role: 'story', faction: 'civ', name: 'Pruitt', invincible: true }, { color: 0x2a2c32, owner: 'mission', invincible: true });
      pr.v.siren = false; pr.drv.halt(99999);
      await m.goTo({ x: hq.park.x - 30, z: hq.park.z }, { r: 9, text: 'Go to <b>PVPD Headquarters</b>. You\'ll need a car.', anyVehicle: true });
      await m.phone('OKAFOR', [['OKAFOR', 'Grey unmarked, pulling out now. That is Pruitt. Three car lengths, Cross. He checks his mirrors like a man with a guilty conscience.']]);
      pr.drv.haltT = 0; const dest = { x: pl.door.x - 14, z: pl.door.z };
      let arrived = false; pr.drv.driveTo(dest.x, dest.z, 15, () => { arrived = true; });
      const b = m.blip(pr.v, 'target', 'Pruitt', false);
      let close = 0, far = 0, still = 0, push = 0;
      m.objective('Tail <u>Sgt. Pruitt</u>. Not too close, not too far.');
      m.chatter([22, [['VINCENT', 'He\'s heading into Ironside.'], ['OKAFOR', 'The power plant. Of course. No cameras, no witnesses, and the turbines cover everything.', { fx: 'phone' }]]]);
      await m.until(() => {
        const d = dist2(P.x, P.z, pr.v.x, pr.v.z);
        // traffic can box him in for good: after a long standstill he shoulders through
        if (pr.v.speed < 0.7) still += G.dt; else still = 0;
        if (still > 14 && push <= 0) { push = 7; pr.drv.swerveT = 4; } if (push > 0) { push -= G.dt; pr.drv.ignoreTraffic = true; if (push <= 0) { pr.drv.ignoreTraffic = false; still = 0; } }
        if (d < 20) close += G.dt * 1.5; else close = Math.max(0, close - G.dt);
        if (d > 125) far += G.dt; else far = Math.max(0, far - G.dt * 2);
        if (close > 1.2 && d < 20) G.hud.help('<b>Too close!</b> Back off before he makes you.', 1);
        else if (d > 95) G.hud.help('You\'re <b>losing him</b>. Close the gap.', 1);
        if (close > 4.5) m.fail('Pruitt spotted the tail.'); if (far > 7) m.fail('You lost Pruitt.');
        if (G.police.level > 0) m.fail('You drew police attention.');
        return arrived;
      });
      m.unblip(b); m.stopChatter();
      // the handoff in the plant yard
      const yard = pl.yard; pr.ped.leaveVehicle(1); pr.ped.goTo(yard.x - 1.5, yard.z, false, (p) => p.stand('talk', Math.PI / 2), 1);
      const dk = cast(m, 'deke', yard.x + 1.5, yard.z, -Math.PI / 2, { anim: 'talk' });
      const g = [m.enemy(yard.x + 6, yard.z + 5, 'hale', 'smg', { hostile: false }), m.enemy(yard.x + 7, yard.z - 6, 'hale', 'pistol', { hostile: false }), m.enemy(yard.x - 8, yard.z + 9, 'hale', 'pistol', { hostile: false })];
      for (const e of g) e.alertRange = 13;
      const spot = { x: pl.door.x + 26, z: pl.door.z + 30 };
      const seen = m.failIf(() => g.some((e) => e.state === 'attack'), 'They saw you before you got the shot.');
      await m.goTo(spot, { r: 2.6, text: 'Sneak into the <b>power plant yard</b> and find a vantage point. Stay away from the guards.', onFoot: true, color: 0x7ad0ff });
      m.clearFail(seen);
      m.cine(true);
      m.shot({ x: spot.x, y: 1.6, z: spot.z }, { x: yard.x, y: 1.3, z: yard.z }, { fov: 16, toLook: { x: yard.x, y: 1.4, z: yard.z }, fov1: 11, dur: 14, sway: 1.1 });
      await m.say('DEKE', 'Tell the Chief the harbor permits clear Friday. Lang wants no surprises.', { ch: dk.ch });
      for (let i = 0; i < 2; i++) { if (G.audio) G.audio.play('camera', 0.8); G.hud.fadeNow(0.6); G.hud.fade(0, 0.25); await m.wait(0.6); }
      await m.say('PRUITT', 'The Chief wants ten more a week. Internal Affairs has a bloodhound sniffing around. That costs.', { ch: pr.ped.ch });
      await m.say('DEKE', 'Everybody has a bloodhound. We have a kennel.', { ch: dk.ch });
      if (G.audio) G.audio.play('camera', 0.8); G.hud.fadeNow(0.6); G.hud.fade(0, 0.25);
      await m.say('VINCENT', 'Smile, Sergeant.');
      m.cine(false);
      for (const e of g) { e.hostile = true; e.attack(P); } m.radio('DEKE', 'Camera! In the yard! That\'s Cross! Drop him!', null);
      const run = { x: yard.x + 40, z: yard.z + 30 }; dk.invincible = true; dk.goTo(run.x, run.z, true, (p) => G.peds.remove(p), 3);
      m.objective('You\'ve been made. <b>Get out</b> of the yard.');
      await m.until(() => dist2(P.x, P.z, yard.x, yard.z) > 120 || g.every((e) => e.dead));
      G.police.setLevel(2); m.radio('PRUITT', 'All units, armed suspect fleeing Valencia Power. Suspect assaulted an officer. Shoot on sight.');
      await m.loseWanted('Brandt\'s cops are on you. <b>Lose them</b>.');
      await m.goTo(at(cp, 3), { r: 4, text: 'Bring the photos to <b>Okafor</b>.' });
      if (P.inVehicle) P.leaveVehicle(true);
      await inside(m, 'diner', cp, async (I, X, Z) => {
        const ok = cast(m, 'okafor', X + 12.6, Z + 6.75, Math.PI);
        m.seat(ok, X + 12.6, Z + 6.75, Math.PI); m.seat(P, X + 12.6, Z + 5.25, 0);
        m.shot({ x: X + 9.0, y: 1.5, z: Z + 7.6 }, { x: X + 12.6, y: 1.05, z: Z + 6.0 }, { to: { x: X + 9.6, y: 1.4, z: Z + 7.0 }, dur: 7, fov: 40, sway: 0.3 });
        await m.fade(0, 0.6);
        m.stage({ VINCENT: P, OKAFOR: ok }, { face: false, noMaster: true });
        await m.d('OKAFOR', 'Tell me you have it.', { shot: 'cu' });
        await m.d('VINCENT', 'Pruitt. Hale\'s lieutenant. An envelope as thick as a phone book. And a chat about harbor permits.', { shot: 'cu' });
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
      if (P.inVehicle) P.leaveVehicle(true);
      G.sky.setTime(22.5); G.sky.locked = true;
      await inside(m, 'bar', ap, async (I, X, Z) => {
        for (const p of G.interiors.npcs) if (!p.removed && dist2(p.x, p.z, X + 4.6, Z + 3.5) < 1.0) G.peds.remove(p);
        const pet = cast(m, 'petrov', X + 4.6, Z + 3.5, 0);
        m.seat(pet, X + 4.6, Z + 3.5, 0, { y: 0.26 }); m.put(P, X + 6, Z + 7.4, Math.PI);
        m.shot({ x: X + 10.6, y: 1.8, z: Z + 7.8 }, { x: X + 4.6, y: 1.2, z: Z + 3.5 }, { to: { x: X + 9.4, y: 1.6, z: Z + 6.8 }, dur: 9, fov: 42, sway: 0.3 });
        await m.fade(0, 0.6);
        const w = m.walk(P, X + 5.6, Z + 5.4, { timeout: 6 });
        m.stage({ VINCENT: P, PETROV: pet }, { face: false, noMaster: true });
        await m.d('PETROV', 'The wheelman. Come. Dmitri, a glass for the mechanic\'s son.', { shot: 'hold', gest: 'wave' });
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
      const a1 = m.ally(yd.gate.x - 6, yd.gate.z - 3, 'kozak', 'smg'), a2 = m.ally(yd.gate.x - 6, yd.gate.z + 3, 'kozak', 'shotgun');
      const truck = m.vehicle('atlas', cl.x, cl.z + 4, Math.PI / 2, { color: 0x2a4a7a });
      const E = [];
      for (const [ox, oz, w] of [[-12, -8, 'smg'], [10, -10, 'pistol'], [-16, 10, 'pistol'], [14, 12, 'smg'], [0, -16, 'shotgun'], [22, 0, 'rifle'], [-24, 0, 'pistol'], [4, 16, 'smg']]) { const e = m.enemy(cl.x + ox, cl.z + oz, 'hale', w); e.alertRange = 34; E.push(e); }
      await m.goTo({ x: yd.gate.x - 5, z: yd.gate.z }, { r: 7, text: 'Meet Petrov\'s men at the <b>container terminal gate</b>.' });
      if (P.inVehicle) P.leaveVehicle(true);
      m.banter([['KOZAK', 'The old man says we follow you. I say we follow whoever is still standing.'], ['PETROV', 'The truck is in the middle of the yard, wheelman. Blue Atlas. Do not scratch my rifles.', { fx: 'phone' }]]);
      a1.follow(4); a2.follow(5.5);
      m.failIf(() => truck.exploded, 'The truck was destroyed.');
      const helper = m.failIf(() => { for (const a of [a1, a2]) { if (a.dead || a.state === 'attack') continue; const t = E.find((e) => !e.dead && dist2(e.x, e.z, a.x, a.z) < 36 && (e.state === 'attack')); if (t) a.attack(t); } for (const a of [a1, a2]) if (!a.dead && a.state !== 'attack' && a.state !== 'follow') a.follow(4.5); return false; }, '');
      await m.killAll(E, 'Clear out <u>Hale\'s crew</u> guarding the truck.');
      m.clearFail(helper);
      await m.enterVehicle(truck, 'Take the <b>truck</b>.');
      const u1 = gangCar(m, 'mesa', yd.gate.x - 120, yd.gate.z - 100, 0, 'hale', ['smg', 'pistol']), u2 = gangCar(m, 'warden', yd.gate.x - 110, yd.gate.z + 110, Math.PI, 'hale', ['smg', 'rifle']);
      chase(m, u1); chase(m, u2);
      m.chatter([[['PETROV', 'Bring it to Dockside Freight, on Tanner. Unless a man gets other ideas. Men do.', { fx: 'phone' }]], 5, [['OKAFOR', 'Cross. I hear you are sitting on a truck full of evidence. The Ninth Precinct has a loading dock. I am only saying.', { fx: 'phone' }]]]);
      await m.wait(3);
      const fp = POI.freight, pd = POI.pd2, ca = POI.crossauto;
      const bs = [m.blip(fp.park, 'dest', 'Petrov', true), m.blip(pd.park, 'police', 'Okafor', false), m.blip(ca.park, 'garage', 'Keep it', false)];
      const ms = [fp.park, pd.park, ca.park].map((p, i) => m.marker({ x: p.x, z: p.z, r: 7, color: [0xb8e06a, 0x5a9bff, 0xffd23d][i], style: 'pillar', inVehicle: 'only' }));
      m.objective('Deliver the truck: <b>Petrov</b> at Dockside Freight, <i>Okafor</i> at the 9th Precinct, or keep it at <b>Cross Auto</b>.');
      let pickI = -1;
      await m.until(() => { if (P.vehicle !== truck || truck.speed > 3) return false; const pts = [fp.park, pd.park, ca.park]; for (let i = 0; i < 3; i++) if (dist2(P.x, P.z, pts[i].x, pts[i].z) < 9) { pickI = i; return true; } return false; });
      for (const b of bs) m.unblip(b); for (const k of ms) m.unmarker(k);
      m.fails.length = 0; m.stopChatter(); P.leaveVehicle(true); truck.locked = true;
      for (const u of [u1, u2]) for (const c of u.crew) if (!c.dead && !c.removed) G.peds.remove(c);
      m.cine(true);
      if (pickI === 0) {
        const k0 = at(fp, 0.6), pet = cast(m, 'petrov', k0.x, k0.z, fp.faceYaw); const pp = at(fp, 2.8); m.put(P, pp.x, pp.z);
        await m.talk({ VINCENT: P, PETROV: pet }, [
          ['PETROV', 'Not a scratch. You are your father\'s son.', { shot: 'two', expr: 'smile' }],
          ['PETROV', 'Your brother. The night he vanished, he came to my docks asking for a boat. He was not running from Hale, wheelman.', { shot: 'cu', expr: 'neutral' }],
          ['PETROV', 'A car met him at the gate. White. Expensive. He got in by himself.', { shot: 'ecu', gest: '' }],
          ['VINCENT', 'He got in by himself.', { shot: 'cu', gest: '' }],
          ['PETROV', 'A man gets into a car by himself for two reasons. He trusts the driver. Or the driver knows something.', { shot: 'ots', gest: 'point' }],
        ]);
        m.passNote = 'Petrov\'s crew will stand with you.'; S.addTrust('petrov', 40); S.flags.truck = 'petrov'; m.reward(8000, 90); G.combat.give('smg', 96); G.hud.pickupText('Viper SMG — a gift from Petrov');
      } else if (pickI === 1) {
        const k0 = at(pd, 0.6), ok = cast(m, 'okafor', k0.x, k0.z, pd.faceYaw); const pp = at(pd, 2.8); m.put(P, pp.x, pp.z);
        await m.talk({ VINCENT: P, OKAFOR: ok }, [
          ['OKAFOR', 'Serial numbers filed off. Cash banded with City Hall wrappers. This is a career, Cross. Mine or theirs.', { shot: 'two' }],
          ['VINCENT', 'Petrov is going to want my head.', { shot: 'cu' }],
          ['OKAFOR', 'Petrov has wanted a lot of heads. He is still mostly a man on a bar stool.', { shot: 'cu', gest: 'shrug' }],
        ]);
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
      if (P.inVehicle) P.leaveVehicle(true);
      G.sky.setTime(22.0); G.sky.locked = true; G.sky.setWeather('clear', false, true);
      const st = lane(ep, 0), syaw = ep.parkYaw;
      const car = m.vehicle('tempest', ep.park.x, ep.park.z + 8, ep.parkYaw, { color: 0x2a4a9a }); car.locked = true;
      const svc = m.vehicle('vireo', ep.park.x, ep.park.z - 9, ep.parkYaw, { color: 0xf0f0f0 }); svc.locked = true;
      const s0 = at(ep, 1.6, 2.2), k0 = at(ep, 2.4, -2.4);
      const saint = cast(m, 'saint', s0.x, s0.z, ep.faceYaw), kes = cast(m, 'kessler', k0.x, k0.z, ep.faceYaw, { anim: animOr('arms', 'lean') });
      m.cine(true); const sp = at(ep, 4.2, 0.2); m.put(P, sp.x, sp.z, ep.faceYaw + Math.PI);
      m.shot({ x: sp.x + ep.dir.x * 11, y: 1.3, z: sp.z + 11 }, { x: s0.x, y: 1.5, z: s0.z }, { to: { x: sp.x + ep.dir.x * 8, y: 1.5, z: sp.z + 7 }, dur: 6, fov: 40, sway: 0.4 });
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
      m.cine(false); G.peds.remove(kes);
      car.locked = false;
      await m.enterVehicle(car, 'Get in the blue <b>Tempest</b>.');
      m.policeOff();
      const cps = [[0, 700], [400, 700], [900, 700], [1300, 700], [1300, 1200], [1300, 1700], [1300, 1935], [1300, 2150]];
      const r = await race(m, car, { name: 'THE HALLORAN RUN', start: { x: st.x, z: st.z, yaw: syaw }, cps,
        rivals: [{ type: 'tempest', color: 0xc83a32, speed: 34, ped: { look: look('kessler'), name: 'Kessler' } }, { type: 'vesta', color: 0x101014, speed: 30 }, { type: 'brigand', color: 0x6a6f78, speed: 31 }],
        onCp: (i, place) => {
          if (i === 1) m.banter([['SAINT', 'Fifty thousand dollars, Vincent! No pressure!', { fx: 'phone' }]]);
          else if (i === 3) m.banter(place === 1 ? [['KESSLER', 'You cut me off! That\'s not racing, that\'s assault!', { fx: 'phone' }], ['VINCENT', 'He\'s fast. He doesn\'t know where the road goes, but he\'s fast.']] : [['KESSLER', 'Eat it, grandpa!', { fx: 'phone' }], ['VINCENT', 'He\'s fast. He doesn\'t know where the road goes, but he\'s fast.']]);
          else if (i === 5) m.banter([['SAINT', 'The Halloran! Open her up, Vin! I want to hear it from here!', { fx: 'phone' }]]);
        } });
      const won = r.place === 1; S.flags.raceWon = won;
      G.hud.bigMessage(won ? 'FIRST' : ['', '', 'SECOND', 'THIRD', 'LAST'][r.place], 'The Halloran Run', won ? '#9fe38a' : '#ffd23d', 3.5);
      await m.banter(won ? [['SAINT', 'Ha! Did you see that? Kessler, did you see your own face? Vin, don\'t move. I\'m coming to you.', { fx: 'phone' }]] : [['SAINT', 'Hm. Five years is a long time, Vin. Even for you. Stay there. We should talk.', { fx: 'phone' }]]);
      // the pier, later
      await m.fade(1, 0.8);
      m.cine(true); if (P.inVehicle) P.leaveVehicle(true);
      for (const rv of r.rivals) { if (!rv.ped.removed) G.peds.remove(rv.ped); if (!rv.v.removed) G.vehicles.removeVehicle(rv.v); }
      G.sky.setTime(23.4);
      P.teleport(pier.x - 3.4, pier.z + 2.2, -Math.PI / 2);
      m.put(saint, pier.x - 3.4, pier.z, -Math.PI / 2); saint.faceTarget = null;
      m.seat(saint, pier.x - 3.4, pier.z, -Math.PI / 2, { anim: 'lean' }); m.seat(P, pier.x - 3.4, pier.z + 2.2, -Math.PI / 2, { anim: 'lean' });
      G.menus.credit('Azure Pier', 'Later');
      m.shot({ x: pier.x + 28, y: 8, z: pier.z - 12 }, { x: pier.x - 3, y: 1.6, z: pier.z + 1 }, { to: { x: pier.x + 7, y: 2.3, z: pier.z - 5 }, dur: 9, fov: 42, sway: 0.25 });
      await m.fade(0, 1.2); sting('low');
      await m.wait(2.5); G.menus.credit('', '');
      await m.talk({ VINCENT: P, SAINT: saint }, [
        won ? ['SAINT', 'Twelve and a half thousand. Your cut of my winnings. I told Kessler to go and wash my car.', { shot: 'two' }] : ['SAINT', 'Two thousand, for your trouble. Kessler is insufferable now. I blame you.', { shot: 'two' }],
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
      if (P.inVehicle) P.leaveVehicle(true);
      await inside(m, 'diner', rp, async (I, X, Z) => {
        const izzy = cast(m, 'izzy', X + 12.6, Z + 5.25, 0), el = cast(m, 'elena', X + 12.6, Z + 6.75, Math.PI), rosa = cast(m, 'rosa', X + 9.4, Z + 4.4, 1.2);
        m.seat(izzy, X + 12.6, Z + 5.25, 0); m.seat(el, X + 12.6, Z + 6.75, Math.PI); m.put(P, X + 10.7, Z + 6.1, Math.PI / 2);
        m.shot({ x: X + 7.4, y: 1.8, z: Z + 8.6 }, { x: X + 12.2, y: 1.1, z: Z + 6 }, { to: { x: X + 8.4, y: 1.5, z: Z + 7.6 }, dur: 8, fov: 42, sway: 0.3 });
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
      });
      G.sky.setTime(20.8); G.sky.locked = true;
      const formal = () => ['suit', 'white', 'kingpin'].includes(P.outfit);
      if (!formal()) { m.help('Meridian security won\'t let a mechanic\'s jacket through the door. <b>VOLT Atelier</b> across the street sells suits.', 10); const b = m.blip(POI.cloth1.front, 'clothes', 'VOLT Atelier', true); m.objective('Buy a <b>suit</b> at VOLT Atelier (Crown District).'); await m.until(() => formal()); m.unblip(b); }
      await m.goTo(at(mp, 2.2), { r: 3, text: 'Enter <b>Meridian Tower</b>.', onFoot: true });
      await m.fade(1, 0.4);
      const I = G.interiors.enter('meridian', mp, true); m.onCleanup(() => { if (P.interior && P.interior.id === 'meridian') G.interiors.leave(true); });
      // guests and guards
      const gx = I.x0, gz = I.z0, guards = [];
      for (let i = 0; i < 12; i++) m.ped({ x: gx + rand(4, I.w - 4), z: gz + rand(14, 30), kind: 'suit', role: 'civ', anim: pick(['talk', 'idle', 'phone', 'talk']), state: 'stand', persist: true });
      const ald0 = { x: gx + I.w / 2 + 5, z: gz + 15 }, aldane = cast(m, 'aldane', ald0.x, ald0.z, Math.PI, { anim: 'talk', role: 'civ' });
      for (const [x, z, w] of [[8, 9, 'pistol'], [I.w - 8, 9, 'pistol'], [I.w / 2 - 4, 6, 'smg'], [I.w / 2 + 4, 6, 'smg']]) { const e = m.enemy(gx + x, gz + z, 'hale', w, { kind: 'suit', hostile: false, health: 120 }); e.alertRange = 7; e.yaw = 0; guards.push(e); }
      await m.fade(0, 0.6);
      m.help('The atrium is full of donors. The <b>terminal</b> is behind the security line at the back. Guards will react if you get close — or if you draw a weapon.', 9);
      m.chatter([3, [['ALDANE', 'Friends! Friends. When I look at this harbor, I do not see cranes. I see cradles. I see the future of Port Valencia!'], ['VINCENT', 'That\'s the Mayor. He looks smaller in person.']], 5, [['IZZY', 'Terminal\'s straight ahead, past the rope line. I can see you on their cameras. Nice suit. You look like a divorce lawyer.', { fx: 'phone' }]]]);
      const term = { x: gx + I.w / 2, z: gz + 3.2 };
      await m.goTo(term, { r: 2, text: 'Reach the <b>executive terminal</b> behind the security line.', onFoot: true, color: 0x7ad0ff });
      m.stopChatter();
      for (const e of guards) { e.hostile = true; if (!e.dead && e.state !== 'attack') e.attack(P); }
      G.peds.alarm(term.x, term.z, 60, 'gunfire', P); aldane.invincible = true; aldane.cower(60);
      m.banter([['IZZY', 'Plugged in. I\'m pulling it now. Forty seconds. Be boring for forty seconds.', { fx: 'phone' }], ['GUARD', 'Terminal! Somebody\'s on the terminal! Take him down!']]);
      m.objective('Hold the terminal while the <i>ledger uploads</i>.'); m.timer(40, 'UPLOAD');
      let wave = 0; const more = [];
      const spawner = m.failIf(() => { const t = m.timeLeft(); if ((t < 30 && wave === 0) || (t < 16 && wave === 1)) { wave++; for (let i = 0; i < 3; i++) { const e = m.enemy(gx + I.w / 2 + rand(-6, 6), gz + I.d - 4, 'hale', pick(['pistol', 'smg', 'shotgun']), { kind: 'suit', guard: false }); e.attack(P); more.push(e); } if (wave === 2) m.banter([['IZZY', 'Halfway. They are sending more suits. Why are there always more suits.', { fx: 'phone' }]]); } return false; }, '');
      const leftT = m.failIf(() => dist2(P.x, P.z, term.x, term.z) > 16, 'You left the terminal. The upload was cut.');
      await m.until(() => m.timeLeft() <= 0);
      m.timer(null); m.clearFail(spawner); m.clearFail(leftT);
      for (const e of [...guards, ...more]) if (!e.dead) { e.damage(9999, null, 'hit'); }
      // Lang
      m.cine(true);
      const lang = cast(m, 'lang', term.x, term.z + 12, Math.PI); m.put(P, term.x, term.z + 3.4, 0); face(lang, P);
      m.shot({ x: term.x - 5, y: 1.5, z: term.z + 4.5 }, { x: term.x, y: 1.5, z: term.z + 12 }, { toLook: { x: term.x, y: 1.5, z: term.z + 7.4 }, dur: 5, fov: 40, sway: 0.4 }); sting('low');
      await m.walk(lang, term.x, term.z + 6.6, { timeout: 7 });
      await m.talk({ VINCENT: P, LANG: lang }, [
        ['LANG', 'Mister Cross. Please. Lower that. You will frighten the cellist.', { shot: 'cu', gest: '' }],
        ['LANG', 'Victoria Lang. You have your father\'s hands, and your brother\'s regrettable initiative.', { shot: 'ots' }],
        ['VINCENT', 'Where is he?', { shot: 'cu', expr: 'angry' }],
        ['LANG', 'Safe. Fed. Being difficult. Daniel reallocated forty million dollars of project funds to an account I cannot locate. Until he corrects that, he is the most valuable employee I have.', { shot: 'cu' }],
        ['VINCENT', 'Saint told me he was looking for him.', { shot: 'ots' }],
        ['LANG', 'Mister Hale delivered him. To my door, in his own car. I understand they have known each other since Daniel was a boy. It made the conversation easier.', { shot: 'ecu', gest: '' }],
        ['LANG', 'The ledger you just sent your journalist is encrypted. Daniel holds the key. So you see, we both need him intact. I had hoped we could be adults about this.', { shot: 'two' }],
        ['VINCENT', 'Adults. You have my brother in a box.', { shot: 'cu' }],
        ['LANG', 'I have him in a suite. And before you make me the villain of your evening, ask Daniel why he took a job with people you despise.', { shot: 'cu' }],
        ['LANG', 'Ask him about a payphone on Tillman Street.', { shot: 'ecu', gest: '', pause: 0.4 }],
        ['VINCENT', 'What payphone?', { shot: 'ecu', gest: '', expr: 'neutral' }],
        ['LANG', 'Security will give you thirty seconds. I am told that is sporting. Good night, Mister Cross.', { shot: 'ots', gest: '' }],
      ]);
      m.cine(false); G.peds.remove(lang);
      await m.fade(1, 0.4); G.interiors.leave(true); await m.fade(0, 0.5);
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
    onFail: () => { /* stays available from the marker by Rosa's */ },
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
        m.cine(true);
        const far = at(rp, 30, -24);
        m.shot({ x: far.x, y: 1.4, z: far.z }, { x: rp.door.x, y: 2.2, z: rp.door.z }, { to: { x: far.x - 6 * rp.dir.x + 4, y: 1.7, z: far.z - 6 * rp.dir.z }, dur: 7, fov: 34, fov1: 30, sway: 1.0 }); sting('hit');
        for (let i = 0; i < 5; i++) { const e = E[i % E.length]; if (G.audio) G.audio.gun(i % 2 ? 'smg' : 'pistol', e.x, 1.4, e.z, 1); e.ch.recoil = 1; if (G.audio && i === 2) G.audio.playAt('glass', rp.door.x, 2, rp.door.z, 1.6); await m.wait(0.35); }
        await m.say('THUG', 'Light it up! Saint wants the reporter, and he doesn\'t care what she\'s standing next to!', { ch: E[0].ch });
        await m.say('VINCENT', 'No. No, no, no.');
        m.cine(false);
        for (const e of E) { e.idleAnim = null; e.hostile = true; e.attack(P); }
        m.failIf(() => dist2(P.x, P.z, rp.front.x, rp.front.z) > 110, 'You left Rosa and Elena to die.');
        m.objective('Kill the <u>men attacking the diner</u>.');
        await m.until(() => m.alive(E) <= 2);
        const u = gangCar(m, 'calder', rp.street.x + 140, rp.street.z, -Math.PI / 2, 'hale', ['smg', 'shotgun', 'pistol']); arriveAndDeploy(u, rp.street.x + 16, rp.street.z, 24);
        m.radio('THUG', 'He\'s here! Cross is here! Get the other car round!', null);
        await m.killAll([...E, ...u.crew], 'Kill the <u>men attacking the diner</u>.');
        m.fails.length = 0;
        if (P.inVehicle) P.leaveVehicle(true);
        // ---- inside: Rosa is hit
        await inside(m, 'diner', rp, async (I, X, Z) => {
          const rosa = cast(m, 'rosa', X + 8.6, Z + 4.9, Math.PI / 2), el = cast(m, 'elena', X + 9.4, Z + 5.9, -2.4, { anim: 'kneel' });
          m.seat(rosa, X + 8.6, Z + 4.9, Math.PI / 2, { anim: 'dead', y: 0 }); rosa.ch.deathDir = 1; m.seat(el, X + 9.4, Z + 5.9, -2.4, { anim: 'kneel' });
          m.put(P, X + 7, Z + 8.4, Math.PI);
          m.shot({ x: X + 11.8, y: 2.3, z: Z + 8.4 }, { x: X + 8.8, y: 0.5, z: Z + 5.2 }, { to: { x: X + 11, y: 1.9, z: Z + 7.6 }, dur: 8, fov: 40, sway: 0.8 });
          await m.fade(0, 0.5); sting('sad');
          const w = m.walk(P, X + 7.9, Z + 6.0, { run: true, anim: 'kneel', timeout: 4 });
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
        m.timer(125, 'ROSA'); m.failIf(() => m.timeLeft() <= 0, 'Rosa didn\'t make it.');
        m.failIf(() => car.dead || car.exploded || car.inWater, 'The car was wrecked.'); m.failIf(() => P.vehicle !== car && dist2(P.x, P.z, car.x, car.z) > 20, 'You left Rosa in the car.');
        m.objective('Get <i>Rosa</i> to <b>Valencia General</b>. Fast — and smooth. Every crash costs her.');
        let lastH = car.health, hitT = 0, hits = 0;
        m.failIf(() => { hitT -= G.dt; if (car.health < lastH - 9 && hitT <= 0) { hitT = 2.5; hits++; G.hud.timerEnd -= 6; G.cam.shake(0.4); if (hits === 1) m.banter([['ROSA', 'Ay! Who taught you to drive?'], ['VINCENT', 'You did. In the bread van.'], ['ROSA', 'I did, didn\'t I.']]); else if (hits === 3) m.banter([['ELENA', 'She\'s bleeding through the towel! Easy!']]); } lastH = car.health; return false; }, '');
        m.chatter([2, [['ELENA', 'Keep pressure on it. Rosa, talk to me.'], ['ROSA', 'The reporter is bossy. I like her.'], ['VINCENT', 'Don\'t talk.'], ['ROSA', 'First he says stay with me. Then he says don\'t talk. Make up your mind, mijo.']], 12, [['ROSA', 'Vincent. If I don\'t. The thing Danny tried to fix.'], ['VINCENT', 'You tell me at the hospital.'], ['ROSA', 'Stubborn. Like your father. Like both of you.']]]);
        const b = m.blip(hp.park, 'hospital', 'Valencia General', true), mk = m.marker({ x: hp.park.x, z: hp.park.z, r: 8, color: 0xff5a5a, style: 'pillar', inVehicle: 'only' });
        await m.until(() => dist2(P.x, P.z, hp.park.x, hp.park.z) < 10 && P.vehicle === car && car.speed < 4);
        m.unblip(b); m.unmarker(mk); m.timer(null); m.fails.length = 0; m.stopChatter();
        // ---- the emergency doors
        m.cine(true);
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
      if (!m.cineOn) m.cine(true);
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
      m.unstage(); m.cine(false); G.peds.remove(el);
      // ---- Wrench Works
      if (!car || car.removed || dist2(car.x, car.z, P.x, P.z) > 30) m.vehicle('calder', hp.park.x, hp.park.z, hp.parkYaw, { color: 0x3a3a44, parked: false });
      m.chatter([4, [['VINCENT', 'The storage unit. Elena\'s office. Rosa\'s.'], ['VINCENT', 'Every door I opened, they were already standing behind it.']]]);
      await m.goTo(at(jp, 5), { r: 6, text: 'Go to <b>Wrench Works</b>.' });
      if (P.inVehicle) P.leaveVehicle(true);
      m.cine(true);
      const j0 = at(jp, 0.6, -1.0), jax = cast(m, 'jax', j0.x, j0.z, jp.faceYaw, { anim: 'kneel' }); const sp = at(jp, 6.5), mk2 = at(jp, 2.8);
      m.put(P, sp.x, sp.z, jp.faceYaw + Math.PI);
      m.shot({ x: sp.x - jp.dir.z * 5 + jp.dir.x * 2, y: 1.3, z: sp.z + jp.dir.x * 5 + jp.dir.z * 2 }, { x: j0.x, y: 1.0, z: j0.z }, { dur: 6, fov: 36, sway: 0.5 });
      m.walk(P, mk2.x, mk2.z, { timeout: 6 });
      await m.wait(1.4);
      await m.talk({ VINCENT: P, JAX: jax }, [
        ['JAX', 'I was going to tell you. I swear to God, Vin. I was going to tell you today.', { shot: 'cu', anim: 'handsup', expr: 'fear' }],
        ['VINCENT', 'Rosa\'s in surgery.', { shot: 'cu', gest: '', expr: 'angry', do: () => { m.put(P, mk2.x, mk2.z); m.walks.length = 0; P.autoMove = null; } }],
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
