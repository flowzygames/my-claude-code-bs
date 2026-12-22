// ACT THREE — THE RECKONING. The Mayor, the hangar, the truth about the phone call, and three ways to end it.
// Every spoken line is written as an upper-case speaker id followed by the text, both plain string literals.
import { G } from '../g.js';
import { POI } from '../world/map.js';
import * as M from '../world/map.js';
import { dist2, rand, chance, pick, clamp } from '../util.js';
import { sting, animOr } from './missions.js';
import { cast, look, at, face, inside, gangCar, pace, deploy, chase, arriveAndDeploy, crewDriver, escort, intoVehicle, roadNear, onSet, autopilot, flipCar, scriptedHeli, waves, beat, opening, greet, toDoor, adopt, adoptProp, backToWork, findPerson, companion, skipTo, walkTalk, reel } from './storykit.js';

// the turnout on Ocean Drive below Cape Light, and the rock itself
const TURNOUT = { x: 2, z: 1876 }, ROCK = { x: -56, z: 1893 };

export function defineAct3(S) {
  const def = (d) => G.missions.define(d);
  const backToTurnout = (P, car) => { P.teleport(TURNOUT.x - 4, TURNOUT.z + 3, Math.PI / 2); if (car && !car.removed) { car.x = TURNOUT.x; car.z = TURNOUT.z; car.y = M.groundHeight(car.x, car.z); car.vx = car.vz = 0; } };

  // ====================================================================== 11 · HIS HONOR
  def({ id: 'honor', title: 'His Honor', sub: 'Midtown', act: 'Act Three',
    onPass: () => { S.after('honor'); },
    restart() { const p = at(POI.anchor, 4); G.player.teleport(p.x, p.z, POI.anchor.faceYaw + Math.PI); },
    async run(m) {
      const P = m.P, ap = POI.anchor, ch = POI.cityhall;
      let ald = null;
      if (m.before(1)) {
      // Elena smoking outside the Anchor, waiting for him: a word on the step, and in to the others
      const elOut = m.giver ? cast(m, 'elena', ap.front.x, ap.front.z, ap.faceYaw) : null;
      if (elOut) { await opening(m, elOut, { name: 'ELENA', dist: 1.9 }); await toDoor(m, ap, [elOut]); }
      else if (P.inVehicle) P.leaveVehicle(true);
      await onSet(m, 'anchorBack', ap, async (I, X, Z) => {
        // round the card table in the back room: Petrov in his chair, Elena and Okafor standing, Vincent by the door side
        const pet = cast(m, 'petrov', ...I.at(3.6, 2.45), I.yaw(0.4)), el = elOut || cast(m, 'elena', ...I.at(5.9, 3.9), I.yaw(-1.33)), ok = cast(m, 'okafor', ...I.at(6.1, 5.25), I.yaw(-2.07), { anim: 'idle' }); if (ok.ch) ok.ch.gest = 'arms';
        if (elOut) { m.put(elOut, ...I.at(5.9, 3.9), I.yaw(-1.33)); m.pose(elOut, 'idle'); if (elOut.ch) elOut.ch.weapon = 'none'; }
        m.seat(pet, ...I.at(3.6, 2.45), I.yaw(0.4), { y: 0.02 }); m.put(P, ...I.at(4.1, 5.2), I.yaw(3.05));
        m.shot(I.p3(0.9, 1.9, 4.6), I.p3(4.8, 1.2, 4.0), { to: I.p3(1.3, 1.6, 4.1), dur: 8, fov: 44, sway: 0.3 });
        await m.fade(0, 0.6);
        await m.talk({ VINCENT: P, ELENA: el, PETROV: pet, OKAFOR: ok }, [
          ['ELENA', 'The ledger is real, and it is locked. Without Danny\'s key it is forty gigabytes of noise.', { shot: 'cu', to: 'VINCENT' }],
          ['OKAFOR', 'And nobody will say where he is being held. I have leaned on everyone I can lean on without a warrant.', { shot: 'cu', to: 'VINCENT' }],
          ['PETROV', 'You lean on the wrong people. You lean on the strong. Lean on the weak one.', { shot: 'cu', to: 'OKAFOR', gest: 'point' }],
          ['ELENA', 'Aldane.', { shot: 'ecu', to: 'PETROV', gest: '' }],
          ['PETROV', 'The Mayor has never held his water in his life. Forty years ago he was a customs clerk. He cried when I raised my voice.', { shot: 'ots', to: 'VINCENT', expr: 'smile' }],
          ['OKAFOR', 'I did not hear this. For the record, I am in the bathroom.', { shot: 'cu', to: 'PETROV', gest: 'shake' }],
          ['ELENA', 'He leaves City Hall at nine for a ribbon-cutting on the pier. One car, and one of Hale\'s for an escort.', { shot: 'cu', to: 'VINCENT' }],
          ['VINCENT', 'I\'m not hurting him.', { shot: 'cu', to: 'PETROV' }],
          ['PETROV', 'Who said hurt? Take him for a drive. You are a very frightening driver.', { shot: 'two', to: 'VINCENT', gest: 'shrug', expr: 'smile' }],
        ], { face: false });
        // they talked until morning: he comes out into a clear one, an hour before the Mayor's car leaves
        G.sky.setTime(8.7); G.sky.locked = true; G.sky.setWeather('clear', true, true);
      }, { keepStaff: true });
      m.checkpoint(1, 'The Rusty Anchor');
      } else { G.sky.setTime(8.7); G.sky.locked = true; G.sky.setWeather('clear', false, true); }
      if (m.before(2)) {
      // ---- City Hall
      const sx = ch.door.x, sz = 698.2;
      await m.arrive({ x: sx + 70, z: 701.8 }, { r: 12, text: 'Get to <b>City Hall</b> before the Mayor leaves. Bring a car that can take a hit.', anyVehicle: true });
      const limo = m.driven('vesta', sx, sz, -Math.PI / 2, { kind: 'suit', role: 'story', faction: 'civ', name: 'Chauffeur', invincible: true }, { color: 0x0c0c10 });
      ald = cast(m, 'aldane', sx, sz + 3, 0, { invincible: true, noFlee: true }); ald.enterVehicle(limo.v, 2);
      limo.drv.ignoreTraffic = true; let gone = false; limo.drv.driveTo(4, 950, 15, () => { gone = true; });
      const esc = gangCar(m, 'warden', sx + 16, sz, -Math.PI / 2, 'hale', ['smg', 'pistol']); esc.drv.ignoreTraffic = true; esc.drv.driveTo(4, 938, 15.5, () => deploy(esc));
      m.failIf(() => { if (!esc.deployed && !esc.chasing && (dist2(P.x, P.z, esc.v.x, esc.v.z) < 26 || limo.v.health < limo.v.maxHealth * 0.85)) { esc.chasing = true; chase(m, esc); } return false; }, '');
      pace(m, [limo, esc], 15);
      m.failIf(() => gone, 'The Mayor reached his ribbon-cutting. He is surrounded by cameras now.');
      m.failIf(() => limo.v.exploded || limo.v.inWater || ald.dead, 'The Mayor is dead. So is your only lead.');
      const b = m.blip(limo.v, 'target', 'The Mayor', true);
      // City Hall steps: the Mayor folds himself into the back of the Vesta, the escort noses out behind
      await beat(m, async () => {
        m.shot({ x: sx + 14, y: 2.6, z: sz + 12 }, { x: sx, y: 1.2, z: sz }, { lookEnt: limo.v, lookH: 1.1, dur: 4, fov: 30, sway: 0.4, light: null });
        await m.say('ALDANE', 'Ribbon, scissors, smile, home by ten. Drive on, Harold.', { ch: ald.ch });
        if (P.inVehicle) m.carShot(P.vehicle, 'driver', { dur: 3, fov: 44 }); else m.frame('cu', P, null, { dur: 3 });
        await m.say('VINCENT', 'Home by ten. Somebody should tell Harold.');
      }, { stop: true });
      m.objective('Stop the <u>Mayor\'s car</u>. Ram it off the road — don\'t blow it up.');
      await m.until(() => limo.v.health < limo.v.maxHealth * 0.4 || limo.v.dead || (limo.v.speed < 0.6 && limo.v.age > 10 && dist2(P.x, P.z, limo.v.x, limo.v.z) < 9 && limo.drv.stuckT > 0.5));
      m.unblip(b); limo.drv.halt(99999); limo.v.invincible = true; limo.v.burning = 0; limo.v.health = Math.max(limo.v.health, 150);
      ald.leaveVehicle(1); ald.stand('handsup');
      if (!esc.deployed) deploy(esc);
      await beat(m, async () => {
        m.frame('cu', ald, null, { dur: 3, hand: true, push: 0.12 });
        await m.say('ALDANE', 'Don\'t shoot! I\'m the Mayor! I have a ribbon-cutting!', { ch: ald.ch });
        const e0 = esc.crew.find((c) => !c.dead);
        if (e0) { m.shot({ x: ald.x + 1.5, y: 1.4, z: ald.z + 1.5 }, { x: e0.x, y: 1.4, z: e0.z }, { lookEnt: e0, lookH: 1.4, dur: 2.2, fov: 30, sway: 1.0, light: null }); await m.wait(1.4); }
      }, { stop: true });
      if (m.alive(esc.crew) > 0) await m.killAll(esc.crew, 'Deal with the Mayor\'s <u>escort</u>.');
      m.fails.length = 0;
      m.failIf(() => ald.dead, 'The Mayor is dead. So is your only lead.');
      const escM = escort(m, ald, 2.4); ald.runSpeed = 6.5;
      m.objective('Get <i>the Mayor</i> into a vehicle.');
      await intoVehicle(m, () => P.inVehicle && ald.vehicle === P.vehicle);
      m.checkpoint(2, 'His Honor, in the passenger seat');
      } else {
        ald = cast(m, 'aldane', P.x + 2, P.z, 0, { invincible: true, noFlee: true }); m.failIf(() => ald.dead, 'The Mayor is dead. So is your only lead.');
        if (!P.vehicle) G.test.car('mesa'); ald.enterVehicle(P.vehicle, 1); escort(m, ald, 2.4); ald.runSpeed = 6.5;
      }
      if (m.before(3)) {
      // ---- the drive
      G.police.setLevel(3); G.police.lastSeen.x = P.x; G.police.lastSeen.z = P.z;
      let stage = 0, shown = -1, lastH = P.vehicle.health, lastV = P.vehicle; m.data.fear = 0;
      m.banter([['ALDANE', 'Do you have any idea who I am? This is kidnapping! This is a felony!'], ['VINCENT', 'Where is Danny Cross?'], ['ALDANE', 'I don\'t know any Danny. Watch the bus! Watch the bus!']]);
      m.help('He will talk when he is frightened enough. <b>Speed, jumps and near-misses</b> all work. Crashing works too, but he bruises.', 10);
      await m.until(() => {
        const v = P.vehicle; if (!v || ald.vehicle !== v) { if (shown !== -2) { shown = -2; m.objective('Get <i>the Mayor</i> back into a vehicle.'); } return false; }
        let fear = m.data.fear;
        if (v !== lastV) { lastV = v; lastH = v.health; }
        const sp = v.speed;
        fear += clamp((sp - 19) * 0.36, 0, 7) * G.dt; if (!v.onGround) fear += 14 * G.dt; if (v.health < lastH - 8) fear += 6; lastH = v.health;
        if (sp < 8) fear = Math.max(stage * 25, fear - 1.2 * G.dt);
        m.data.fear = fear;
        const pct = Math.min(100, Math.floor(fear / 5) * 5);
        if (pct !== shown) { shown = pct; m.objective(`Take <i>the Mayor</i> for a drive. Scare the truth out of him. Fear <b>${pct}%</b>`); }
        m.meter('THE MAYOR\'S NERVE', 1 - Math.min(1, fear / 100), fear > 75 ? '#ff5a3a' : '#ffd23d', fear > 75);
        if (fear >= 25 && stage === 0) { stage = 1; m.banter([['ALDANE', 'I will have your license for this!'], ['VINCENT', 'I don\'t have a license.'], ['ALDANE', 'Oh, God.']]); }
        else if (fear >= 50 && stage === 1) { stage = 2; m.banter([['ALDANE', 'Slow down! I get carsick! I have a condition!'], ['VINCENT', 'Then talk faster.']]); }
        else if (fear >= 75 && stage === 2) { stage = 3; m.banter([['ALDANE', 'Lang! It\'s Lang, she handles all of that! I only sign things! I sign things and I wave!']]); }
        return fear >= 100;
      });
      m.meter(null);
      // he breaks: inside the car, the road still going by
      { const v = P.vehicle, fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), rd = roadNear(v.x + fx * 160, v.z + fz * 160);
        const ap = autopilot(m, v, { to: rd, speed: Math.max(14, Math.min(24, v.speed)) });
        m.cine(true);
        m.carShot(v, 'passenger', { dur: 6, sway: 1.0, fov: 52, fov1: 44 });
        await m.say('ALDANE', 'The airport! Hangar Seven! He\'s at Hangar Seven! Please, the brakes, use the brakes!', { ch: ald.ch });
        m.carShot(v, 'driver', { dur: 4, sway: 0.7 });
        await m.say('VINCENT', 'There it is.');
        m.carShot(v, 'chase', { dur: 2.5, sway: 0.8 }); await m.wait(1.2);
        ap.stop(); m.cine(false); }
      m.checkpoint(3, 'Hangar Seven');
      }
      m.chatter([4, [['ALDANE', 'Where are we going? Tell me we are going somewhere with lawyers.'], ['VINCENT', 'Somewhere with a view.'], ['ALDANE', 'I have seen the view. I approved the view. There is a plaque.']],
        5, S.flags.photos === 'okafor' ? [['ALDANE', 'Brandt said there were photographs. Pruitt and an envelope. That was you. Of course that was you.'], ['VINCENT', 'Smile, Your Honor.']]
          : [['ALDANE', 'Whatever Hale is paying you, I can double it. The city can double it.'], ['VINCENT', 'The city already paid. Ask the diner.']],
        5, [['ALDANE', 'Do you know what it is like, being the only honest man in a room full of thieves?'], ['VINCENT', 'No. Do you?'], ['ALDANE', 'Fair.']]]);
      await m.loseWanted('Lose the <b>cops</b>. The Mayor has more to say.');
      // the turnout: the car pulls in off the road by itself, and the scene on the rock picks up from there
      await m.arrive(TURNOUT, { r: 8, text: 'Take <i>the Mayor</i> to the turnout below <b>Cape Light</b>.', anyVehicle: true, pull: true });
      const car = P.vehicle; m.fails.length = 0;
      // ---- Cape Light
      await m.fade(1, 0.6); m.cine(true); m.mood('dawn');
      if (P.inVehicle) P.leaveVehicle(true); if (ald.vehicle) ald.leaveVehicle(-1); ald.followPlayer = false;
      G.sky.setTime(18.9);
      m.put(P, ROCK.x + 7.2, ROCK.z + 6.4); m.seat(ald, ROCK.x + 9.2, ROCK.z + 8.2, 0, { anim: 'kneel' }); face(P, ald); ald.yaw = Math.atan2(P.x - ald.x, P.z - ald.z); m.pins.get(ald).yaw = ald.yaw;
      m.orbit({ x: ROCK.x + 8, z: ROCK.z + 7, y: 0.8 }, { r: 26, r1: 9, h: 9, h1: 2.0, a0: 0.9, a1: 0.35, dur: 8, fov: 42, lookY: 1.2, sway: 0.2 });
      await m.fade(0, 1.0); sting('low');
      await m.wait(2.2);
      await m.talk({ VINCENT: P, ALDANE: ald }, [
        ['ALDANE', 'Hangar Seven. Meridian\'s private apron. There is a jet. She is moving him tomorrow at dawn. Somewhere with no extradition and very good banking.', { shot: 'high', expr: 'fear' }],
        ['VINCENT', 'Why dawn?', { shot: 'low' }],
        ['ALDANE', 'Because that is when the Chief pulls the airport patrol. It is all arranged. It is always all arranged!', { shot: 'cu', expr: 'fear' }],
        ['ALDANE', 'I never wanted any of this. I wanted a library named after me.', { shot: 'ecu', gest: '', expr: 'sad' }],
        ['VINCENT', 'Who told Hale\'s people to hit the diner?', { shot: 'cu', expr: 'angry' }],
        ['ALDANE', 'Nobody told them not to. That is how it works. Nobody ever says yes. We just stop saying no.', { shot: 'high', gest: 'shake' }],
        ['VINCENT', 'Elena. You get that?', { shot: 'cu', gest: '', anim: 'phone' }],
        ['ELENA', 'Every word. He should really stop talking. Don\'t tell him I said that.', { fx: 'phone', shot: 'hold' }],
      ], { face: false, keep: true });
      m.pose(P, 'idle');
      const c = await m.choice('THE MAYOR', [
        { label: 'Leave him here. It\'s four miles to a road.', hint: 'He walks home' },
        { label: 'Call Okafor. Protective custody.', hint: 'Okafor trusts you · A witness' },
        { label: 'Call Petrov. For old times.', hint: 'Petrov trusts you · A mayor in a pocket' },
      ]);
      if (c === 0) { await m.d('VINCENT', 'Start walking, Your Honor.', { shot: 'low' }); await m.d('ALDANE', 'It is four miles to a road! I am wearing loafers!', { shot: 'high', expr: 'fear' }); S.flags.mayor = 'left'; }
      else if (c === 1) { await m.d('VINCENT', 'A detective is coming for you. A real one. Tell her what you told me, and you might see that library.', { shot: 'low' }); await m.d('ALDANE', 'Yes. Yes! Custody. I love custody.', { shot: 'high', expr: 'smile' }); S.flags.mayor = 'okafor'; S.addTrust('okafor', 15); }
      else { await m.d('VINCENT', 'An old friend of yours from the customs house is sending a car.', { shot: 'low' }); await m.d('ALDANE', 'Petrov? No. No, not him. He remembers things!', { shot: 'high', expr: 'fear' }); S.flags.mayor = 'petrov'; S.addTrust('petrov', 15); }
      await m.fade(1, 0.8); m.unstage(); G.peds.remove(ald); G.sky.setTime(19.2);
      backToTurnout(P, car);
      m.cine(false); await m.fade(0, 0.8);
      m.reward(4000, 130);
    } });

  // ====================================================================== 12 · BROTHER'S KEEPER
  def({ id: 'keeper', title: 'Brother\'s Keeper', sub: 'Calloway Island', act: 'Act Three',
    onPass: () => { S.after('keeper'); },
    restart() { const p = at(POI.anchor, 4); G.player.teleport(p.x, p.z, POI.anchor.faceYaw + Math.PI); },
    async run(m) {
      const P = m.P, ap = POI.anchor, hg = POI.hangar;
      const pet = S.trust.petrov >= 25, cop = S.trust.okafor >= 25, jx = S.flags.jax === 'forgiven';
      if (m.before(1)) {
      // Okafor on the kerb outside the Anchor with a coffee: he walked up to her, or she rang him and he drove over
      let okOut = m.giver ? cast(m, 'okafor', ap.front.x, ap.front.z, ap.faceYaw) : null;
      if (!okOut && m.via === 'phone') okOut = await findPerson(m, S, 'keeper', 'okafor', { text: 'Meet <i>Okafor</i> outside the <b>Rusty Anchor</b>.', greet: S.people.greetFor('keeper') });
      if (okOut) { await opening(m, okOut, { name: 'OKAFOR', dist: 1.8 }); if (okOut.ch) okOut.ch.weapon = 'none'; await toDoor(m, ap, [okOut]); }
      else if (P.inVehicle) P.leaveVehicle(true);
      await onSet(m, 'anchorBack', ap, async (I, X, Z) => {
        G.sky.setTime(3.5); // whatever the hour outside, in here it is half past three in the morning
        // the back room at half past three: Petrov at the table with a map on a napkin, the others standing round it
        const ok = okOut || cast(m, 'okafor', ...I.at(5.9, 3.8), I.yaw(-1.4)), el = cast(m, 'elena', ...I.at(6.2, 5.3), I.yaw(-2.1)), pv = cast(m, 'petrov', ...I.at(3.6, 2.45), I.yaw(0.4));
        if (okOut) { m.put(okOut, ...I.at(5.9, 3.8), I.yaw(-1.4)); m.pose(okOut, 'idle'); }
        const jax = jx ? cast(m, 'jax', ...I.at(2.2, 5.3), I.yaw(2.0)) : null;
        // Jax's tank is parked out front by the time anyone comes out
        if (jx) { const tank = m.vehicle('bastion', ap.park.x, ap.park.z, ap.parkYaw, { color: 0x2a2c30, parked: false }); tank.maxHealth *= 1.8; tank.health = tank.maxHealth; tank.locked = false; }
        m.seat(pv, ...I.at(3.6, 2.45), I.yaw(0.4), { y: 0.02 }); m.put(P, ...I.at(4.2, 5.4), I.yaw(Math.PI));
        m.shot(I.p3(1.0, 1.9, 3.2), I.p3(4.6, 1.2, 4.4), { to: I.p3(1.4, 1.6, 3.6), dur: 8, fov: 44, sway: 0.3 });
        G.menus.credit('The Rusty Anchor', '3:30 AM');
        await m.fade(0, 0.6); await m.wait(1.2); G.menus.credit('', '');
        const A = { VINCENT: P, OKAFOR: ok, ELENA: el, PETROV: pv }; if (jax) A.JAX = jax;
        await m.talk(A, [
          ['OKAFOR', 'Hangar Seven. East apron. One jet, fuelled, flight plan filed for six in the morning to a country that does not return my calls.', { shot: 'cu', to: 'VINCENT' }],
          cop ? ['OKAFOR', 'I can pull the airport patrol for one hour. A gas leak, on paper. After that I am a detective with no badge, and a very good story.', { shot: 'ots', to: 'VINCENT' }] : ['OKAFOR', 'I cannot help you out there, Cross. After the way you have played this, I am not sure I should. I will have an ambulance waiting. That is all.', { shot: 'ots', to: 'VINCENT', expr: 'angry' }],
          pet ? ['PETROV', 'Two of my boys are already on the island. Fishing. They are terrible fishermen.', { shot: 'cu', to: 'VINCENT', expr: 'smile' }] : ['PETROV', 'My boys stay home tonight, wheelman. You know why. A man who keeps a truck keeps his own company.', { shot: 'cu', to: 'VINCENT' }],
          jx ? ['JAX', 'I built you the thing. She is ugly, she is heavy, and she will go through a roadblock like it owes her money. She\'s out front.', { shot: 'cu', to: 'VINCENT' }] : ['ELENA', 'There will be a roadblock on the bridge. Hale knows we talked to the Mayor. Take something heavy.', { shot: 'cu', to: 'VINCENT' }],
          ...(S.flags.mayor === 'petrov' ? [['PETROV', 'The Mayor is in my cellar, eating my pickles. He sends his regards. He does not mean them.', { shot: 'cu', to: 'VINCENT', expr: 'smile' }]] : S.flags.mayor === 'okafor' ? [['OKAFOR', 'And Aldane is talking. To a stenographer, a priest and anybody else who will sit still.', { shot: 'cu', to: 'VINCENT' }]] : []),
          ['ELENA', 'Rosa is awake. She told the nurse to tell me to tell you. Danny\'s pie is still in the fridge.', { shot: 'cu', to: 'VINCENT', expr: 'smile' }],
          ['VINCENT', 'Then let\'s go and get him his pie.', { shot: 'two', to: 'ELENA', gest: '' }],
        ], { face: false });
      }, { keepStaff: true });
      }
      G.sky.setTime(3.6); G.sky.locked = true; G.sky.setWeather('fog', false, true);
      if (cop) m.policeOff();
      if (jx && m.before(1)) m.help('Jax left <b>the Tank</b> out front. It is slow, and it does not care what is in front of it.', 9);
      // bridge blockade
      const bz = 2045, by = M.bridgeHeight(bz);
      const b1 = m.vehicle('mesa', 1296, bz, 1.2, { color: 0x101014 }), b2 = m.vehicle('warden', 1305, bz + 5, -1.3, { color: 0x101014 }); b1.y = b2.y = by;
      const BE = []; for (const [ox, oz, w] of [[-7, 6, 'smg'], [0, 8, 'rifle'], [7, 7, 'pistol'], [-3, 10, 'shotgun']]) { const e = m.enemy(1300 + ox, bz + oz, 'hale', w); e.y = M.bridgeHeight(bz + oz); e.alertRange = 60; e.holdPost = true; BE.push(e); }
      if (m.before(2)) {
      m.chatter([6, [['VINCENT', 'Five years I thought about what I\'d say to him. Now I can\'t think of one word.']]]);
      await m.arrive({ x: 1300, z: 1930 }, { r: 12, text: 'Drive to <b>Calloway Island</b> over the Halloran Bridge.', anyVehicle: true });
      m.stopChatter();
      m.checkpoint(1, 'The Halloran Bridge');
      // the span in the fog: two cars across both lanes, muzzle flashes behind them
      if (P.inVehicle) { const v = P.vehicle;
        m.cine(true); m.mood('storm');
        m.shot({ x: 1300 - 9, y: by + 2.2, z: bz + 18 }, { x: 1300, y: by + 1.2, z: bz }, { to: { x: 1300 - 7, y: by + 1.8, z: bz + 14 }, dur: 4, fov: 34, sway: 0.6, light: null, focus: 18 });
        await m.say('VINCENT', 'So he knows I\'m coming. Saves knocking.');
        m.carShot(v, 'dash', { dur: 3, fov: 48 });
        await m.say('THUG', 'That\'s him! Light him up! Nobody gets across!', { fx: 'radio' });
        m.cine(false); m.mood(null);
      } else m.banter([['VINCENT', 'So he knows I\'m coming. Saves knocking.'], ['THUG', 'That\'s him! Light him up! Nobody gets across!']]);
      m.help('Hit the blockade <b>fast</b>. Something heavy goes straight through.', 6);
      // ram one at speed and it goes over the rail side
      const rams = m.failIf(() => { const v = P.vehicle; if (!v) return false; for (const b of [b1, b2]) { if (b.flipped || b.removed) continue; if (dist2(v.x, v.z, b.x, b.z) < (v.s.L + b.s.L) / 2 + 0.6 && v.speed > 13) { b.flipped = true; flipCar(m, b, { burn: true, up: 7.5, push: 7, side: v.x > b.x ? -1 : 1 }); G.cam.shake(0.9); } } return false; }, '');
      m.objective('Break through the <u>blockade</u> on the bridge.');
      await m.until(() => P.z > bz + 40 || BE.every((e) => e.dead));
      m.clearFail(rams);
      m.checkpoint(2, 'Calloway Island');
      }
      // hangar
      const hx = hg.inside.x, hz = hg.inside.z;
      // (the open floor at the back, past the jet's nose: by the boarding stairs the talk played inside the wing)
      const danny = cast(m, 'danny', hx + 2, hz - 19, 0, { anim: 'tied' }); danny.setState('scripted'); danny.idleAnim = 'tied';
      const HE = [];
      if (m.before(3)) {
      for (const [ox, oz, w] of [[-20, 30, 'rifle'], [18, 32, 'smg'], [0, 40, 'pistol'], [-30, 44, 'smg'], [30, 46, 'rifle'], [-10, 8, 'shotgun'], [12, 6, 'smg'], [22, -6, 'pistol'], [-22, -4, 'rifle'], [0, -10, 'smg'], [-16, 52, 'pistol'], [14, 56, 'pistol']]) { const e = m.enemy(hx + ox, hz + oz, 'hale', w, { accuracy: 0.42 }); e.alertRange = 55; HE.push(e); }
      const allies = [];
      if (pet) { allies.push(m.ally(hx - 60, hz + 70, 'kozak', 'rifle'), m.ally(hx - 56, hz + 74, 'kozak', 'smg')); }
      await m.arrive({ x: hx - 60, z: hz + 80 }, { r: 14, text: 'Reach <b>Hangar 7</b> on the east apron.', pull: true });
      // over the apron in the fog: the jet with its door open, the men on the tarmac, the tied figure inside
      await beat(m, async () => {
        m.establish({ x: hx, z: hz }, { r: 70, h: 32, r1: 34, h1: 9, dur: 7, lookY: 2, a: Math.atan2(-60, 80), credit: ['Calloway Island', 'Hangar 7'] });
        await m.wait(3.2); G.menus.credit('', '');
        m.frame('cu', P, null, { dur: 3.5, push: 0.1 });
        if (pet) await m.say('KOZAK', 'The old man says make noise, wheelman. We are good at noise.');
        else await m.say('VINCENT', 'A dozen of them, and one of me. Dad would say I was overstaffed.');
      }, { stop: true, mood: 'storm' });
      if (pet) for (const a of allies) a.follow(5);
      const helper = m.failIf(() => { for (const a of allies) { if (a.dead) continue; if (a.state !== 'attack') { const t = HE.find((e) => !e.dead && dist2(e.x, e.z, a.x, a.z) < 50); if (t) a.attack(t); else if (a.state !== 'follow') a.follow(5); } } return false; }, '');
      await m.killAll(HE, 'Kill <u>Hale\'s men</u> and get to Danny.');
      m.clearFail(helper);
      m.checkpoint(3, 'Hangar Seven');
      }
      // Danny, tied to a chair at the back of the hangar: walk up to him
      await m.meet(danny, { text: 'Free <i>Danny</i>.', name: 'Danny', color: 0x9fe38a, r: 4, car: -1 });
      // ---- the truth
      m.cine(true, { blend: 1.0 }); m.mood('cool');
      m.frame('two', danny, P, { dur: 7 });
      await m.walk(P, danny.x + 0.3, danny.z + 1.9, { timeout: 4, yaw: Math.PI, anim: 'kneel' });
      // the reveal plays on faces: Danny looking up at the brother he has not seen in five years, then Vincent
      danny.lookTo = P; if (danny.ch) danny.ch.lookAt = { x: P.x, y: (P.y || 0) + 1.1, z: P.z };
      m.frame('cu', danny, P, { dur: 7, push: 0.12 });
      await m.say('DANNY', 'Vin? You came back. You actually came back.', { ch: danny.ch });
      m.frame('cu', P, danny, { dur: 6, push: 0.06 });
      await m.say('VINCENT', 'I got your letter. Can you walk?', { ch: P.ch });
      if (danny.ch) danny.ch.lookAt = null;
      danny.setState('stand'); m.pose(danny, 'idle'); m.pose(P, 'idle'); face(danny, P);
      m.frame('cu', danny, P, { dur: 5, push: 0.06 });
      await m.say('DANNY', 'I can run. Vin, listen. Before anything else, I have to', { ch: danny.ch });
      const sx = danny.x + 7, sz = danny.z + 1.6, ox = danny.x + 9.2, oz = danny.z + 13; // he comes in between the jet's nose and the crates
      const saint = cast(m, 'saint', ox, oz, Math.PI), g1 = m.enemy(ox - 1.4, oz + 2.4, 'hale', 'smg', { hostile: false, guard: false, health: 140 }), g2 = m.enemy(ox + 1.3, oz + 2.8, 'hale', 'shotgun', { hostile: false, guard: false, health: 140 });
      g1.alertRange = g2.alertRange = 0; g1.invincible = g2.invincible = true;
      const sw = m.walk(saint, sx, sz, { timeout: 8 }); g1.goTo(sx + 2.6, sz - 1.9, false, null, 0.6); g2.goTo(sx + 2.2, sz + 2.6, false, null, 0.6);
      m.shot({ x: danny.x + 1.6, y: 1.35, z: danny.z - 1.7 }, { x: ox, y: 1.5, z: oz }, { toLook: { x: sx, y: 1.5, z: sz }, dur: 6, fov: 34, sway: 0.5 }); sting('hit');
      await m.say('SAINT', 'Let him finish, Vincent. He has been rehearsing it for five years.', { ch: saint.ch });
      await sw; face(saint, P); face(P, saint); face(danny, saint);
      await m.talk({ VINCENT: P, SAINT: saint, DANNY: danny }, [
        ['VINCENT', 'Marcus.', { shot: 'cu', to: 'SAINT', gest: '', expr: 'angry' }],
        ['SAINT', 'I told you there would come a day you would ask who put you in that cell. I wanted to be here for it.', { shot: 'cu', to: 'VINCENT' }],
        ['SAINT', 'Tillman Street. The payphone outside the laundromat. Nine fourteen in the morning, the day of the Castellan job.', { shot: 'low', to: 'VINCENT', gest: 'point' }],
        ['SAINT', 'A boy calls the police. He says, there is going to be a robbery. Please. Just stop it. Nobody has to get hurt.', { shot: 'ecu', to: 'DANNY', gest: '' }],
        ['DANNY', 'Stop.', { shot: 'ecu', to: 'SAINT', gest: '', expr: 'fear' }],
        ['SAINT', 'Nineteen years old. Scared that his big brother was going to die behind a wheel. He thought they would park a cruiser out front, and I would call it off.', { shot: 'cu', to: 'VINCENT' }],
        ['SAINT', 'I don\'t call things off.', { shot: 'ecu', to: 'VINCENT', gest: '', pause: 0.3 }],
        ['VINCENT', 'Danny.', { shot: 'ecu', to: 'DANNY', gest: '', expr: 'sad' }],
        ['DANNY', 'I was going to tell you. Every letter. I wrote it forty times, and I sent you the weather.', { shot: 'cu', to: 'VINCENT', expr: 'sad' }],
        ['SAINT', 'I have kept that secret for five years, Vin. I gave him work. I kept him close. That is the most loyal thing anyone has ever done for you. And you came home calling me a traitor.', { shot: 'ots', to: 'VINCENT', gest: 'shrug' }],
        ['VINCENT', 'You kept him on a leash.', { shot: 'cu', to: 'SAINT', expr: 'angry' }],
        ['SAINT', 'I kept him alive. Lang wanted her money and a shallow grave. I am the only reason there is a jet.', { shot: 'cu', to: 'VINCENT', expr: 'angry' }],
        ['SAINT', 'Take him. Go on. Take your brother home, and look at him across a table. Then come and see me, and tell me who your family is.', { shot: 'low', to: 'VINCENT', expr: 'neutral' }],
      ], { face: false });
      m.shot({ x: sx - 3.6, y: 1.4, z: sz - 3 }, { x: sx, y: 1.5, z: sz }, { toLook: { x: ox, y: 1.5, z: oz }, dur: 5, fov: 38, sway: 0.5 });
      m.walk(saint, ox, oz, { wait: false, timeout: 9 });
      await m.say('SAINT', 'Deke. Let them run a little. Then bring me the accountant.', { ch: saint.ch });
      m.cine(false);
      if (!saint.removed) saint.goTo(ox + 1, oz + 34, true, (p) => p.exitOut(), 2);
      for (const g of [g1, g2]) { g.invincible = false; g.hostile = true; g.attack(P); }
      danny.invincible = false; danny.health = danny.maxHealth = 400;
      m.failIf(() => danny.dead, 'Danny was killed.');
      const escD = escort(m, danny, 2.5); danny.runSpeed = 6.4;
      m.objective('Get <i>Danny</i> into a vehicle.');
      await intoVehicle(m, () => P.inVehicle && danny.vehicle === P.vehicle, { x: hx + 34, z: hz + 22, yaw: Math.PI / 2 }, 'warden');
      // Brandt's air unit comes in low over the apron: no wanted level, just a searchlight that will not let go
      const air = scriptedHeli(m, () => P, { h: 36, r: 22, from: Math.PI });
      await beat(m, async () => {
        const v = P.vehicle;
        m.carShot(v, 'windscreen', { dur: 4 });
        await m.say('DISPATCH', 'Air unit is over the island. Brandt wants a visual on the Cross brothers.', { fx: 'radio' });
        m.shot({ x: v.x + 3, y: v.y + 1.2, z: v.z + 3 }, { x: air.pos.x, y: air.pos.y, z: air.pos.z }, { dur: 3, fov: 40, sway: 0.9, light: null });
        await m.say('DANNY', 'Vin. Vin, that is a helicopter.', { ch: danny.ch });
        m.carShot(v, 'driver', { dur: 3 });
        await m.say('VINCENT', 'They finally sent somebody who can keep up.');
      }, { stop: true, mood: 'storm' });
      const u1 = gangCar(m, 'warden', 1300, 2250, 0, 'hale', ['smg', 'rifle']), u2 = gangCar(m, 'mesa', 1110, 2204, Math.PI / 2, 'hale', ['smg', 'pistol']), u3 = gangCar(m, 'tempest', 1500, 2204, -Math.PI / 2, 'hale', ['smg', 'pistol'], 0x8a1c1c);
      chase(m, u1); chase(m, u2); chase(m, u3);
      m.policeOff(false);
      m.chatter([3, [['DANNY', 'Vin. Say something.'], ['VINCENT', 'Get down.'], ['DANNY', 'Please.'], ['VINCENT', 'Not now, Danny.']], 14, [['DEKE', 'Legend! Saint says bring back the accountant. He didn\'t say nothing about you!', { fx: 'radio' }]]]);
      m.objective('Take <i>Danny</i> to the <b>Rusty Anchor</b>. Lose the pursuit.');
      // the Anchor's kerb: the car pulls into the bay out front and Elena comes out of the door to meet them
      await m.arrive(ap.park, { r: 9, park: true, yaw: ap.parkYaw, stop: true, name: 'Rusty Anchor', also: () => G.police.level === 0 && (danny.vehicle === P.vehicle || dist2(danny.x, danny.z, P.x, P.z) < 12) && [u1, u2, u3].every((u) => u.crew.every((c) => c.dead || dist2(c.x, c.z, P.x, P.z) > 70)) });
      m.fails.length = 0; void escD; air.stop(); G.sky.setWeather('cloudy', false, false);
      m.cine(true, { blend: 1.0 });
      if (P.inVehicle) P.leaveVehicle(true); if (danny.vehicle) danny.leaveVehicle(-1);
      const dd = at(ap, 2.2, -2.4), ee = at(ap, 0.6, 0.4), el = cast(m, 'elena', ap.door.x, ap.door.z, ap.faceYaw, { fresh: true }), vv = at(ap, 3.0, 1.6);
      danny.followPlayer = false; danny.invincible = true;
      m.frame('wide', danny, P, { dur: 7 });
      m.walk(el, ee.x, ee.z, { timeout: 4 }); m.walk(danny, dd.x, dd.z, { timeout: 4, anim: 'idle' }); await m.walk(P, vv.x, vv.z, { timeout: 4 });
      face(danny, P); face(P, danny);
      await m.talk({ DANNY: danny, VINCENT: P, ELENA: el }, [
        ['DANNY', 'I\'m sorry.', { shot: 'cu', to: 'VINCENT', expr: 'sad', gest: '' }],
        ['VINCENT', 'Go inside. Eat something.', { shot: 'back', to: 'ELENA', gest: '', after: () => { m.walk(P, ee.x + 1.4, ee.z + 0.6, { wait: false, timeout: 4 }); } }],
        ['ELENA', 'Give him a minute.', { shot: 'cu', to: 'DANNY' }],
        ['DANNY', 'I have given him five years.', { shot: 'ecu', to: 'ELENA', gest: '' }],
      ], { face: false });
      m.cine(false); m.reward(6000, 150);
    } });

  // ====================================================================== 13 · FORTY LETTERS
  def({ id: 'letters', title: 'Forty Letters', sub: 'Cape Light', act: 'Act Three',
    onPass: () => { S.after('letters'); },
    restart() { const p = at(POI.anchor, 4); G.player.teleport(p.x, p.z, POI.anchor.faceYaw + Math.PI); },
    async run(m) {
      const P = m.P, ap = POI.anchor, jx = S.flags.jax === 'forgiven';
      // walked up to him at whatever hour: the drive to Cape Light is at dawn, and the clock goes there once they are in the car
      if (!m.giver) { if (P.inVehicle) P.leaveVehicle(true); G.sky.setTime(5.9); G.sky.setWeather('clear', true, true); } G.sky.locked = true; m.policeOff(); G.police.clear();
      const car = adoptProp(m, 'car') || m.vehicle('brigand', ap.park.x, ap.park.z, ap.parkYaw, { color: 0x1a1a1e, parked: false }); car.locked = false; car.owner = 'player';
      const d0 = at(ap, 3.4, 3), danny = cast(m, 'danny', d0.x, d0.z, ap.faceYaw, { anim: 'lean' });
      // Danny leaning on the Brigand at the kerb; he hears the footsteps and doesn't turn round straight away
      await opening(m, danny, { name: 'DANNY', dist: 2.0, notice: false, mark: m.giver ? null : at(ap, 3.4, 0.6), first: m.giver ? null : () => { m.shot({ x: d0.x + ap.dir.x * 7 + 3, y: 1.4, z: d0.z + ap.dir.z * 7 + 4 }, { x: d0.x, y: 1.4, z: d0.z }, { to: { x: d0.x + ap.dir.x * 5 + 2, y: 1.5, z: d0.z + ap.dir.z * 5 + 3 }, dur: 6, fov: 38, sway: 0.3 }); } });
      if (!m.giver) m.shot({ x: d0.x + ap.dir.x * 7 + 3, y: 1.4, z: d0.z + ap.dir.z * 7 + 4 }, { x: d0.x, y: 1.4, z: d0.z }, { to: { x: d0.x + ap.dir.x * 5 + 2, y: 1.5, z: d0.z + ap.dir.z * 5 + 3 }, dur: 6, fov: 38, sway: 0.3 });
      sting('sad'); face(P, danny);
      await m.talk({ VINCENT: P, DANNY: danny }, [
        ['DANNY', 'You\'re not sleeping either.', { shot: 'hold', gest: '' }],
        jx ? ['DANNY', 'Jax brought the Brigand back. He says the beacon is on Deke\'s truck now. He wouldn\'t look at me.', { shot: 'cu' }] : ['DANNY', 'Somebody left the Brigand out front, with the keys in it. There was a note. It just says, sorry.', { shot: 'cu' }],
        ['VINCENT', 'Get in.', { shot: 'cu', gest: '' }],
        ['DANNY', 'Where are we going?', { shot: 'ots' }],
        ['VINCENT', 'Dad\'s spot.', { shot: 'ecu', gest: '' }],
      ], { face: false });
      // a genuine time skip if he came by day: the same kerb, the same car, just before sunrise
      if (m.giver) await skipTo(m, 5.9, { credit: ['The Rusty Anchor', '5:50 AM'], weather: 'clear', within: 1.5 });
      m.cine(false);
      // walk-and-talk to the car; the rest of it comes out on the road
      danny.idleAnim = 'idle'; const esc = walkTalk(m, danny, [['DANNY', 'You still drive with both hands at ten and two?'], ['VINCENT', 'I drive with whatever\'s free.']], 2.4);
      await m.enterVehicle(car, 'Get in the <b>Brigand</b>.');
      await m.until(() => danny.vehicle === car || P.vehicle !== car, 6); if (!danny.vehicle) danny.enterVehicle(car, 1);
      m.failIf(() => car.dead || car.exploded || car.inWater, 'The Brigand is gone.'); m.leash(() => (P.vehicle === car ? 0 : dist2(P.x, P.z, car.x, car.z)), 40, 'You left Danny in the car.', 'Danny is in the car. <b>Go back.</b>');
      m.objective('Drive <i>Danny</i> to the turnout below <b>Cape Light</b>. Take your time.');
      const conv = m.banter([
        3,
        ['DANNY', 'I was nineteen, and I thought I was smarter than everyone.'],
        ['DANNY', 'Saint kept saying, family business, Danny. Time you rode along. And you had that look. The one Dad had before the stroke. Like you had already agreed to die at work.'],
        ['DANNY', 'So I called. I thought, a cruiser out front, Saint walks away, and you come home angry at nobody.'],
        ['VINCENT', 'And instead.'],
        ['DANNY', 'Instead he went anyway. And you looked at me in that car and said, it\'s nobody\'s fault, it\'s the job.'],
        4,
        ['DANNY', 'He found out inside a month. Brandt\'s people pulled the tape. Saint played it for me in his office. My own voice.'],
        ['DANNY', 'He said, your brother can do five years hating me, or five years hating you. Pick. And I picked. I let you hate him.'],
        ['VINCENT', 'So you went to work for them.'],
        ['DANNY', 'I went to work for them so I could take them apart. It took four years to find the money. Forty million. I moved it in one night.'],
        ['DANNY', 'I thought, if I burn the whole thing down, maybe the call stops being the worst thing I ever did.'],
        ['VINCENT', 'Did it?'],
        ['DANNY', 'No.'],
      ]);
      // the turnout: no marker, just the place; the car pulls off the road by itself and the engine ticks
      await m.arrive(TURNOUT, { r: 9, vehicle: car, stop: true, pull: true, name: 'Cape Light' });
      m.objective('Hear <i>Danny</i> out.');
      await m.until(() => !m.sys.talking, 90); await conv;
      m.fails.length = 0; void esc;
      // parked at the turnout with the engine ticking, the sky going pink over the water
      m.cine(true); m.mood('dawn');
      m.carShot(car, 'windscreen', { dur: 9, fov: 32, fov1: 28 });
      await m.wait(1.4);
      m.carShot(car, 'driver', { dur: 8 });
      await m.say('VINCENT', 'Dad taught me to drive on this road. I put the bread van in that ditch.');
      m.carShot(car, 'passenger', { dur: 7 });
      await m.say('DANNY', 'He told that story every Christmas.', { ch: danny.ch });
      m.carShot(car, 'dash', { dur: 9 });
      await m.say('VINCENT', 'He told it wrong. He was laughing so hard he forgot to brake.');
      await m.wait(0.8);
      m.carShot(car, 'front', { dur: 6, sway: 0.2 });
      await m.wait(1.6);
      // ---- the rock, sunrise
      await m.fade(1, 0.8); m.cine(true); m.mood('dawn');
      P.leaveVehicle(true); if (danny.vehicle) danny.leaveVehicle(-1); danny.followPlayer = false;
      G.sky.setTime(6.5);
      m.seat(P, ROCK.x - 9.6, ROCK.z + 1.2, -Math.PI / 2, { anim: 'idle' }); m.seat(danny, ROCK.x - 9.6, ROCK.z - 1.1, -Math.PI / 2, { anim: 'idle' });
      m.orbit({ x: ROCK.x - 9, z: ROCK.z, y: 0.8 }, { r: 30, r1: 12, h: 12, h1: 2.4, a0: -2.2, a1: -1.7, dur: 10, fov: 42, lookY: 1.4, sway: 0.15 });
      G.menus.credit('Cape Light', 'Sunrise');
      await m.fade(0, 1.4); sting('warm'); await m.wait(3); G.menus.credit('', '');
      await m.talk({ VINCENT: P, DANNY: danny }, [
        ['VINCENT', 'I did five years thinking my best friend sold me out. I had it all built. Every day. It was the only furniture in the room.', { shot: 'two', gest: '' }],
        ['VINCENT', 'Now I find out it was my kid brother, with a quarter, trying to save my life.', { shot: 'cu', gest: '' }],
        ['DANNY', 'I am so sorry, Vin.', { shot: 'cu', expr: 'sad', gest: '' }],
        ['VINCENT', 'I know. I would have been dead by thirty, Danny. Saint was getting bigger, and I was getting faster. That only ends one way.', { shot: 'ecu', gest: '' }],
        ['VINCENT', 'You cost me five years. You probably bought me forty. I don\'t know what to do with that. I\'m going to be angry for a while.', { shot: 'profile' }],
        ['DANNY', 'How long?', { shot: 'cu' }],
        ['VINCENT', 'Until about lunch.', { shot: 'cu', expr: 'smile', gest: '' }],
        ['DANNY', 'Okay.', { shot: 'ecu', expr: 'smile', gest: '' }],
        ['DANNY', 'The key is in my head. Forty million dollars, and every wire that proves where it came from. Aldane. Brandt. Lang. Saint.', { shot: 'two', expr: 'neutral' }],
        ['DANNY', 'Okafor and Elena can publish, and burn it all down. Or we keep it. The money, the leverage, the whole city on a string. Or you forget all of it, and go and finish things with Saint.', { shot: 'cu' }],
        ['DANNY', 'I have made every big choice in this family for five years, and I was wrong every time. This one is yours.', { shot: 'ecu', gest: '' }],
      ], { face: false, side: -1, keep: true, eyeLine: true }); // side by side looking out to sea: singles from along the line between them, the water behind
      const opts = [{ label: 'REVENGE — Saint Hale answers for all of it.', hint: 'Assault the Hale estate' }];
      const canPower = S.trust.petrov >= 20 || S.trust.saint >= 20, canRed = S.trust.okafor >= 15;
      opts.push({ label: canPower ? 'POWER — Take the throne. The money stays ours.' : 'POWER — (No one would follow you. Earn Petrov\'s or Saint\'s trust.)', hint: canPower ? 'Seize Club Elysium and deal with Lang' : 'Unavailable' });
      opts.push({ label: canRed ? 'REDEMPTION — Give it all to Okafor and the Ledger.' : 'REDEMPTION — (Okafor doesn\'t trust you enough to stake her badge.)', hint: canRed ? 'Protect the story, stop Lang\'s escape' : 'Unavailable' });
      let c = -1; while (c < 0) { c = await m.choice('WHAT KIND OF MAN CAME HOME?', opts); if ((c === 1 && !canPower) || (c === 2 && !canRed)) { if (G.audio) G.audio.play('deny', 0.6); c = -1; } }
      S.flags.ending = ['revenge', 'power', 'redemption'][c];
      if (c === 0) { await m.d('VINCENT', 'He doesn\'t get to keep what he built on you. Stay with Rosa.', { shot: 'cu', expr: 'angry' }); await m.d('DANNY', 'Come back. That is all I ever wanted from any of this. Come back.', { shot: 'cu', expr: 'sad' }); }
      else if (c === 1) { await m.d('VINCENT', 'Dad fixed other people\'s engines for forty years, and died owing the bank. I\'m done fixing. Call Petrov.', { shot: 'cu' }); await m.d('DANNY', 'That is not why I got out of that hangar, Vin. But okay. Okay.', { shot: 'ecu', expr: 'sad', gest: '' }); }
      else { await m.d('VINCENT', 'Call Okafor. Tell Elena to warm up the presses. We do this in daylight.', { shot: 'cu' }); await m.d('DANNY', 'Dad would have liked that one.', { shot: 'cu', expr: 'smile' }); await m.d('VINCENT', 'Dad would have asked what it pays.', { shot: 'two', expr: 'smile', gest: '' }); }
      await m.fade(1, 0.9); m.unstage(); G.peds.remove(danny);
      backToTurnout(P, car);
      m.cine(false); await m.fade(0, 0.9);
      m.reward(2000, 100); m.passNote = { revenge: 'Saint is at his estate in Vista Heights.', power: 'Petrov\'s men will meet you outside Club Elysium.', redemption: 'Okafor is waiting at the Valencia Ledger.' }[S.flags.ending];
    } });

  // closing credits and the hand-back to free roam, shared by the three endings (no dialogue in here)
  async function credits(m, title) {
    const P = m.P;
    G.menus.titleCard(title, 'An ending', true);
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
  async function epilogueOpen(m) {
    const P = m.P; if (!m.cineOn) m.cine(true);
    await m.fade(1, 1.2);
    G.police.clear(); G.sky.locked = true; P.ch.visible = false;
    if (P.inVehicle) P.leaveVehicle(true); P.ch.visible = false;
    if (G.audio) G.audio.setMusic('menu');
  }

  // ====================================================================== 14a · RECKONING (revenge)
  def({ id: 'reckoning', title: 'Reckoning', sub: 'Vista Heights', act: 'Finale',
    onPass: () => { S.done.add('finale'); S.headline('finale', S.flags.saintDead ? 'Marcus "Saint" Hale found dead on the airport road. Police call it "gang-related".' : 'Marcus "Saint" Hale arrested after a gun battle at his Vista Heights estate.', 20); },
    restart() { G.player.teleport(POI.estate.gate.x, POI.estate.gate.z + 18, Math.PI); },
    async run(m) {
      const P = m.P, es = POI.estate, ct = es.court, jx = S.flags.jax === 'forgiven';
      G.sky.setTime(17.9); G.sky.locked = true; G.sky.setWeather('cloudy', false, true); m.policeOff();
      const E = [];
      const sc = m.vehicle('vireo', ct.x + 30, ct.z + 4, Math.PI / 2, { color: 0xf0f0f0 }); sc.locked = true;
      if (m.before(1)) {
      for (const [ox, oz, w] of [[-8, 60, 'smg'], [8, 60, 'pistol'], [-20, 30, 'rifle'], [20, 30, 'smg'], [0, 20, 'shotgun'], [-34, 8, 'pistol'], [34, 8, 'rifle'], [-14, 4, 'smg'], [14, 4, 'smg'], [50, 0, 'pistol'], [-50, 14, 'pistol'], [0, 44, 'rifle']]) { const e = m.enemy(ct.x + ox, ct.z + oz, 'hale', w, { accuracy: 0.45 }); e.alertRange = 45; E.push(e); }
      // the hill at sunset: the house, the lawns, the men on the terrace
      m.cine(true); m.mood('dawn');
      m.establish({ x: es.house.x, z: es.house.z }, { r: 70, h: 34, r1: 40, h1: 12, dur: 7, lookY: 4, a: Math.PI, credit: ['Vista Heights', 'The Hale Estate'] });
      await m.wait(4); G.menus.credit('', '');
      m.cine(false); m.mood(null);
      m.banter(jx ? [['VINCENT', 'Vista Heights. He always said he would die on a hill.'], ['JAX', 'Beacon\'s on Deke\'s truck, like you said. He is home. They are all home. Vin. Make it count.', { fx: 'phone' }]] : [['VINCENT', 'Vista Heights. He always said he would die on a hill.']]);
      m.objective('Fight through the <u>Hale estate</u>.');
      await m.until(() => m.alive(E) <= 4 || dist2(P.x, P.z, ct.x, ct.z) < 26);
      m.checkpoint(1, 'The terrace');
      }
      // Saint runs
      const cd = crewDriver(m, sc, { kind: 'hale', look: look('saint'), faction: 'hale', name: 'Saint', health: 300 }), sd = cd.ped, drv = cd.drv; sc.locked = true;
      let escaped = false; drv.driveTo(POI.terminal.park.x, POI.terminal.park.z, 33, () => { escaped = true; });
      // the white car tears out of the garage under the terrace
      await beat(m, async () => {
        m.shot({ x: sc.x - 9, y: 2.2, z: sc.z + 7 }, { x: sc.x, y: 1, z: sc.z }, { lookEnt: sc, lookH: 1.0, dur: 3.5, fov: 34, sway: 0.9, light: null });
        await m.say('SAINT', 'You should have stayed in your cell, Vin! It was the safest place I could put you!', { fx: 'radio' });
        if (P.inVehicle) m.carShot(P.vehicle, 'driver', { dur: 2.5 }); else m.frame('cu', P, null, { dur: 2.5, push: 0.15 });
        await m.wait(1.2);
      }, { mood: 'dawn' });
      const b = m.blip(sc, 'target', 'Saint', true);
      pace(m, { v: sc, drv }, 33, { near: 110, far: 380 });
      m.failIf(() => escaped, 'Saint reached his plane.'); m.failIf(() => dist2(P.x, P.z, sc.x, sc.z) > 520, 'Saint got away.');
      m.objective('<u>Saint</u> is running for the airport. Stop his car.');
      m.later(9, () => { const t = POI.terminal.park; m.cutaway({ x: t.x, z: t.z, y: 0 }, { dur: 2.4, lookH: 3 }); m.banter([['VINCENT', 'He has a plane waiting. Of course he has a plane waiting.']]); });
      await m.until(() => sc.health < sc.maxHealth * 0.3 || sc.dead || sc.inWater || sd.dead);
      m.fails.length = 0; drv.halt(99999); m.unblip(b);
      if (!sd.dead) { sd.leaveVehicle(1); sd.invincible = true; sd.stand('kneel'); }
      if (!sd.dead) await beat(m, async () => {
        m.shot({ x: sd.x + 4, y: 0.9, z: sd.z + 3 }, { x: sd.x, y: 0.9, z: sd.z }, { lookEnt: sd, lookH: 1.0, dur: 4, fov: 30, fov1: 26, sway: 0.6, light: sd });
        await m.wait(1.4);
        await m.say('SAINT', 'Careful, Vin. You always did drive like you had somewhere better to be.', { ch: sd.ch });
      }, { mood: 'dawn' });
      // Saint on his knees by the wreck: get out and walk up to him
      if (!sd.dead) await m.meet(sd, { text: 'Finish it.', name: 'Saint', color: 0xff4a3a, r: 4.5, car: -1 });
      m.cine(true, { blend: 1.0 }); m.mood('dawn'); const yy = Math.atan2(sd.x - P.x, sd.z - P.z);
      await m.walk(P, sd.x - Math.sin(yy) * 2.4, sd.z - Math.cos(yy) * 2.4, { timeout: 3, yaw: yy });
      if (!sd.dead) {
        m.seat(sd, sd.x, sd.z, yy + Math.PI, { anim: 'kneel', y: sd.y }); sting('low');
        await m.talk({ VINCENT: P, SAINT: sd }, [
          ['SAINT', 'Look at us. Two kids from Tillman Street. Same block as that payphone. Isn\'t that something.', { shot: 'high' }],
          ['VINCENT', 'You held it over him for five years.', { shot: 'low', expr: 'angry' }],
          ['SAINT', 'I held him together! I held this whole city together! Somebody has to be the sin, so that everybody else can feel clean!', { shot: 'cu', expr: 'angry' }],
          ['SAINT', 'You know why they call me Saint? Because I never once lied about what I am.', { shot: 'ecu', gest: '' }],
          ['VINCENT', 'You told me you were my brother.', { shot: 'cu', gest: '' }],
          ['SAINT', 'That one I believed.', { shot: 'ecu', gest: '', expr: 'sad', pause: 0.4 }],
        ], { face: false, keep: true });
        const c = await m.choice('SAINT HALE', [{ label: 'Pull the trigger.', hint: 'An ending' }, { label: 'Walk away. Leave him for Okafor.', hint: 'A different ending' }]);
        S.flags.saintDead = c === 0;
        if (c === 0) { m.unpin(sd, 'kneel'); if (G.audio) G.audio.gun('pistol', P.x, P.y + 1.4, P.z, 1.2); G.hud.fadeNow(0.8); G.hud.fade(0, 0.5); sd.invincible = false; sd.damage(9999, P, 'bullet', 0, 0); await m.wait(1.6); }
        else { await m.d('VINCENT', 'You don\'t get to be a martyr, Marcus. You get a public defender. I hear they are very busy.', { shot: 'low' }); }
      } else S.flags.saintDead = true;
      // ---- epilogue
      await epilogueOpen(m);
      G.sky.setTime(6.3); G.sky.setWeather('clear', true, true); P.teleport(1300, 1700, 0); P.ch.visible = false;
      await m.fade(0, 1.5); sting('sad');
      // the bridge at sunrise, the tower, the Narrows waking up
      await reel(m, [
        () => m.shot({ x: 1340, y: 26, z: 2230 }, { x: 1300, y: 20, z: 2040 }, { fov: 44, to: { x: 1380, y: 48, z: 2300 }, toLook: { x: 1100, y: 70, z: 1500 }, dur: 11, ease: false, sway: 0.15, kind: 'aerial' }),
        () => m.establish(POI.meridian, { r: 70, h: 60, r1: 40, h1: 90, lookY: 40, lookY0: 20, dur: 10, fov: 46 }),
        () => m.establish(POI.rosa, { r: 30, h: 14, r1: 14, h1: 4, dur: 10, lookY: 2.4 }),
      ], [
        S.flags.saintDead ? ['VINCENT', 'Marcus Hale died on the airport road, still explaining himself.'] : ['VINCENT', 'They found Saint where I left him. Okafor got her arrest. I got to keep my hands the way they were.'],
        ['VINCENT', 'Lang kept her tower. Aldane kept his podium. The Harbor project broke ground in the spring.'],
        S.flags.mayor === 'left' ? ['VINCENT', 'Aldane walked the four miles. He tells it now as a story about courage.'] : null,
        ['VINCENT', 'Danny and I took the Brigand over the Halloran at sunrise. He drove. I let him.'],
        jx ? ['VINCENT', 'Jax sends pictures of the garage. He is painting it the wrong blue. Rosa says to leave him alone.'] : null,
        ['VINCENT', 'I came home to bury one man. The city didn\'t even slow down to watch.'],
      ]);
      await credits(m, 'REVENGE');
      m.reward(20000, 300);
    } });

  // ====================================================================== 14b · THE CROWN (power)
  def({ id: 'crown', title: 'The Crown', sub: 'Azure Beach', act: 'Finale',
    onPass: () => { S.done.add('finale'); G.economy.unlockProperty('elysiumBiz', true); G.economy.unlockProperty('halcyonBiz', true); S.headline('finale', 'Shooting at Club Elysium. Meridian Development announces "a new strategic partner".', 20); },
    restart() { const p = at(POI.elysium, 16); G.player.teleport(p.x, p.z, POI.elysium.faceYaw + Math.PI); },
    async run(m) {
      const P = m.P, ep = POI.elysium, mp = POI.meridian;
      if (!m.giver) G.sky.setTime(23.0); G.sky.locked = true; m.policeOff();
      if (m.before(1)) {
      // Petrov's crew are the men he walked up to down the block; they arm up and fall in behind him
      const toAlly = (p, weapon) => { adopt(m, p, { invincible: false }); p.role = 'gang'; p.faction = 'ally'; p.weapon = weapon; p.accuracy = 0.5; p.health = p.maxHealth = 220; p.noFlee = true; p.hostile = false; p.blip = false; p.showWeapon(true); return p; };
      const lead = m.giver && m.giver.ped && !m.giver.ped.removed ? m.giver.ped : null;
      let A;
      if (lead) {
        await opening(m, lead, { name: 'KOZAK', dist: 2.2 });
        const crew = [lead, ...(m.giver.extras || []).filter((p) => !p.removed)].slice(0, 3);
        A = crew.map((p, i) => toAlly(p, ['rifle', 'smg', 'shotgun'][i]));
        while (A.length < 3) A.push(m.ally(P.x + 3 - A.length * 3, P.z + 3, 'kozak', ['rifle', 'smg', 'shotgun'][A.length]));
        // the war starts at eleven: a cut to the club at night if he came by day
        await skipTo(m, 23.0, { within: 1.5 });
      } else A = [m.ally(P.x + 3, P.z + 3, 'kozak', 'rifle'), m.ally(P.x - 3, P.z + 3, 'kozak', 'smg'), m.ally(P.x, P.z + 5, 'kozak', 'shotgun')];
      A.forEach((a, i) => a.follow(4 + i));
      const E = [];
      for (const [f, s, w] of [[2, -8, 'smg'], [2, 8, 'smg'], [5, -16, 'pistol'], [5, 16, 'rifle'], [1, 0, 'shotgun'], [8, -3, 'pistol'], [8, 5, 'smg'], [3, -22, 'pistol'], [3, 22, 'rifle']]) { const p = at(ep, f, s), e = m.enemy(p.x, p.z, 'hale', w, { accuracy: 0.45 }); e.alertRange = 40; E.push(e); }
      const club = async () => {
        m.establish(ep, { r: 40, h: 16, r1: 16, h1: 2.4, dur: 6, lookY: 3, credit: ['Ocean Drive', 'Club Elysium'] });
        await m.say('PETROV', 'Tonight the docks take the beach. After you, wheelman.', { fx: 'phone' });
        G.menus.credit('', '');
        m.frame('cu', A[0], P, { dur: 3 });
        await m.say('KOZAK', 'For the old man. And for the overtime.', { ch: A[0].ch });
      };
      // already in the scene from the walk-up: cut to the club (Saint's men only now in view), then back to play
      if (m.cineOn) { m.mood('neon'); await club(); m.cine(false); } else await beat(m, club, { stop: true, mood: 'neon' });
      const helper = m.failIf(() => { for (const a of A) { if (a.dead) continue; if (a.state !== 'attack') { const t = [...E].find((e) => !e.dead && dist2(e.x, e.z, a.x, a.z) < 55 && e.state === 'attack'); if (t) a.attack(t); else if (a.state !== 'follow') a.follow(5); } } return false; }, '');
      await m.killAll(E, 'Take <u>Club Elysium</u> from Saint\'s crew.');
      const s0 = at(ep, 1.2), saint = m.enemy(s0.x, s0.z, 'hale', 'rifle', { look: look('saint'), name: 'Saint', health: 420, accuracy: 0.55, guard: false });
      const g1 = at(ep, 1.6, -3), g2 = at(ep, 1.6, 3), bg = [m.enemy(g1.x, g1.z, 'hale', 'shotgun', { guard: false, health: 160 }), m.enemy(g2.x, g2.z, 'hale', 'smg', { guard: false, health: 160 })];
      await beat(m, async () => {
        face(saint, P); // (out of the door, towards the street: the camera goes where he looks)
        m.frame('low', saint, null, { dur: 4, push: 0.1 });
        await m.say('SAINT', 'You bring dock rats to my house, Vin? My house?', { ch: saint.ch });
        m.frame('cu', P, null, { dur: 2.5 });
        await m.wait(1.0);
      }, { mood: 'neon' });
      for (const e of [saint, ...bg]) e.attack(P);
      const b = m.blip(saint, 'target', 'Saint', false);
      await m.killAll([saint, ...bg], 'Kill <u>Saint Hale</u>.');
      m.unblip(b); m.clearFail(helper); S.flags.saintDead = true;
      m.cine(true);
      m.shot({ x: saint.x + ep.dir.x * 5, y: 1.4, z: saint.z + 3 }, { x: saint.x, y: 0.3, z: saint.z }, { fov: 40, to: { x: saint.x + ep.dir.x * 3.5, y: 2.2, z: saint.z + 2 }, dur: 9, sway: 0.5 }); sting('low');
      await m.say('VINCENT', 'Somebody has to hold the wheel when the music stops, Marcus. You taught me that.');
      m.cine(false);
      m.checkpoint(1, 'Club Elysium');
      }
      // the tower's front door is the trigger: walk in like the new management
      await m.door(mp, { text: 'Go to <b>Meridian Tower</b>. Lang is expecting the new management.', r: 2.6 });
      await toDoor(m, mp);
      // the top floor: she has already poured two glasses
      await onSet(m, 'exec', mp, async (I, X, Z) => {
      for (const p of G.interiors.npcs) if (!p.removed) G.peds.remove(p);
      // in front of her desk, between the visitors' chairs, two glasses already on the blotter
      const lang = cast(m, 'lang', ...I.at(15, 6.9), I.yaw(0)); m.put(P, ...I.at(15, 9.8), I.yaw(Math.PI)); face(lang, P);
      m.shot(I.p3(19.0, 2.2, 10.4), I.p3(15, 1.5, 7.6), { to: I.p3(18.2, 1.9, 9.6), dur: 7, fov: 40, sway: 0.3, light: lang });
      await m.fade(0, 0.5); if (G.audio) G.audio.play('clink', 0.5);
      await m.talk({ VINCENT: P, LANG: lang }, [
        ['LANG', 'Marcus is dead, then. He was becoming expensive.', { shot: 'two' }],
        ['VINCENT', 'His streets are mine. His clubs, his warehouses, the docks through Petrov. And I have Danny\'s key.', { shot: 'cu' }],
        ['LANG', 'So you have my money and my secrets, and I have a mayor and a police chief. That sounds like the beginning of a partnership.', { shot: 'cu' }],
        ['VINCENT', 'Fifty-one percent. And my brother\'s name comes off every list you keep.', { shot: 'ots', gest: 'point' }],
        ['LANG', 'Welcome to Port Valencia, Mister Cross. I think you will find it suits you.', { shot: 'ecu', gest: '', expr: 'smile', push: 0.12 }],
      ]);
      }, { stay: true });
      // ---- epilogue
      await epilogueOpen(m);
      G.sky.setTime(21.5); G.sky.setWeather('clear', true, true); P.teleport(860, 960, 0); P.ch.visible = false;
      await m.fade(0, 1.5); sting('low');
      // the tower at night, the docks, the club, and last of all the diner he can't go into any more
      await reel(m, [
        () => m.shot({ x: 700, y: 120, z: 1100 }, { x: 860, y: 180, z: 850 }, { fov: 40, to: { x: 760, y: 190, z: 1000 }, toLook: { x: 860, y: 200, z: 850 }, dur: 10, ease: false, sway: 0.15, kind: 'aerial' }),
        () => m.establish(POI.halcyon, { r: 40, h: 20, r1: 18, h1: 6, dur: 9, lookY: 2 }),
        () => m.establish(POI.elysium, { r: 36, h: 14, r1: 15, h1: 3, dur: 9, lookY: 3 }),
        () => m.establish(POI.rosa, { r: 28, h: 10, r1: 12, h1: 2.6, dur: 10, lookY: 2.2 }),
      ], [
        ['VINCENT', 'They gave me an office on the fortieth floor. You can see the Narrows from it, if you lean.'],
        ['VINCENT', 'Petrov has his docks. Lang has her mayor. I have everything Saint had. Including the look on his face.'],
        ['VINCENT', 'Danny took a job in another city. He writes every week. I have answered three.'],
        S.flags.jax === 'gone' ? ['VINCENT', 'Jax never came back. Rosa still sets out his plate on Sundays.'] : null,
        ['VINCENT', 'Rosa still pours my coffee. She doesn\'t sit down with me any more.'],
        ['VINCENT', 'Dad used to say an engine doesn\'t care who turns the key. It turns out a city doesn\'t either.'],
      ]);
      await credits(m, 'POWER');
      m.reward(75000, 400);
    } });

  // ====================================================================== 14c · DAYLIGHT (redemption)
  def({ id: 'daylight', title: 'Daylight', sub: 'Midtown', act: 'Finale',
    onPass: () => { S.done.add('finale'); G.economy.unlockProperty('crossAuto', true); S.headline('finale', 'CITY FOR SALE: the Ledger publishes the Meridian papers. Mayor resigns. Chief Brandt in custody.', 20); },
    restart() { const p = at(POI.ledger, 10); G.player.teleport(p.x, p.z, POI.ledger.faceYaw + Math.PI); },
    async run(m) {
      const P = m.P, lp = POI.ledger, hg = POI.hangar;
      const living = !!m.giver || m.via === 'phone';
      if (!living) { G.sky.setTime(5.2); G.sky.setWeather('cloudy', false, true); if (P.inVehicle) P.leaveVehicle(true); } G.sky.locked = true; m.policeOff();
      const o0 = at(lp, 1.5, 3);
      // Okafor on the Ledger steps, leaning on her car (walked up to, or found after her call); she arms up for the fight
      let ok = m.giver && m.giver.ped && !m.giver.ped.removed ? adopt(m, m.giver.ped) : null;
      if (!ok && m.via === 'phone' && m.before(1)) ok = await findPerson(m, S, 'daylight', 'okafor', { text: 'Meet <i>Okafor</i> at the <b>Valencia Ledger</b>.' });
      if (ok) { ok.role = 'gang'; ok.faction = 'ally'; ok.weapon = 'pistol'; ok.accuracy = 0.6; ok.health = ok.maxHealth = 850; ok.invincible = false; ok.noFlee = true; ok.hostile = false; ok.blip = false; }
      else ok = m.ally(o0.x, o0.z, 'civ', 'pistol', { look: look('okafor'), name: 'Okafor', health: 850, accuracy: 0.6 });
      if (m.before(1)) {
      if (living) {
        await opening(m, ok, { name: 'OKAFOR', dist: 1.9, noGreet: true });
        // before sunrise, when Brandt changes shifts: if he came early, she sends him off to sleep in his shoes
        const gap = Math.abs(((5.2 - G.sky.hour + 36) % 24) - 12);
        if (12 - gap > 1.5) { await m.say('OKAFOR', 'Not yet. Before sunrise, when Brandt changes shifts. Go and sleep in your shoes.', { ch: ok.ch }); await skipTo(m, 5.2, { credit: ['The Valencia Ledger', '5:10 AM'], weather: 'cloudy' }); }
        ok.showWeapon(true); m.mood('dawn');
      } else {
        m.cine(true); m.mood('dawn'); const sp = at(lp, 3.4); m.put(P, sp.x, sp.z, lp.faceYaw + Math.PI); face(ok, P);
        m.shot({ x: sp.x + lp.dir.x * 14 + 8, y: 6, z: sp.z + lp.dir.z * 14 }, { x: lp.door.x, y: 8, z: lp.door.z }, { to: { x: sp.x + lp.dir.x * 7 + 3, y: 1.8, z: sp.z + lp.dir.z * 7 }, toLook: { x: o0.x, y: 1.5, z: o0.z }, dur: 6, fov: 42, sway: 0.3 });
      }
      await m.talk({ VINCENT: P, OKAFOR: ok }, [
        ['OKAFOR', 'Elena is inside with Danny and the key. The front page, the web, the wire services. Three minutes to push all of it.', { shot: 'hold' }],
        ['OKAFOR', 'Brandt knows. He is sending everyone who owes him. Hale is sending everyone else.', { shot: 'cu' }],
        ['VINCENT', 'Then for three minutes, nobody gets through that door.', { shot: 'cu' }],
        ['OKAFOR', 'I never thought I would say this to a Cross. I am glad you are here.', { shot: 'two', expr: 'smile' }],
      ]);
      m.cine(false); ok.stand('aim'); ok.holdPost = true;
      m.objective('Defend the <b>Valencia Ledger</b> until the story is out.'); m.timer(150, 'PUBLISHING');
      m.failIf(() => ok.dead, 'Detective Okafor was killed.'); m.leash(() => dist2(P.x, P.z, lp.front.x, lp.front.z), 80, 'You left the Ledger undefended.', 'The <b>Ledger</b> is undefended. <b>Go back.</b>');
      // six attacks from four directions; Okafor calls each one as it comes round the corner
      const E1 = { x: lp.street.x + 150, z: lp.street.z, yaw: -Math.PI / 2 }, W1 = { x: lp.street.x - 150, z: lp.street.z, yaw: Math.PI / 2 }, N1 = { x: lp.street.x + 10, z: lp.street.z + 160, yaw: Math.PI }, N2 = { x: lp.street.x - 10, z: lp.street.z + 160, yaw: Math.PI };
      const wv = waves(m, [
        { from: E1, car: 'mesa', crew: ['pistol', 'smg', 'pistol'], call: [['OKAFOR', 'Car from the east. Two, maybe three inside.']], help: 'From the <b>east</b>.' },
        { from: W1, car: 'calder', crew: ['pistol', 'smg', 'pistol'], call: [['OKAFOR', 'West end of the block! Behind the bus shelter!']], help: 'From the <b>west</b>.' },
        { from: N1, car: 'cruiser', cop: true, faction: 'police', color: 0xe8e8ec, crew: ['pistol', 'smg', 'pistol'], call: [['OKAFOR', 'That is a patrol car. Those are not patrolmen.']], help: 'A <b>patrol car</b> from the north. Brandt\'s men.' },
        { from: N2, car: 'warden', crew: ['smg', 'rifle', 'shotgun'], call: [['OKAFOR', 'North side. They are coming down from Sixth.']], help: 'From the <b>north</b>.' },
        { from: E1, car: 'warden', crew: ['smg', 'rifle', 'shotgun'], call: [['OKAFOR', 'East again. Heavier this time. Rifles.']], help: 'From the <b>east</b>, with rifles.' },
        { from: W1, car: 'cruiser', cop: true, faction: 'police', color: 0xe8e8ec, crew: ['smg', 'rifle', 'shotgun'], call: [['OKAFOR', 'Last push, Cross. Everything they have left.']], help: 'The <b>last push</b>, from the west.' },
      ], { at: { x: lp.street.x, z: lp.street.z }, first: 2, every: 24, spread: 14, onWave: (i, w) => { if (w.cop) { const u = wv.units[wv.units.length - 1]; if (u) for (const c of u.crew) c.faction = 'hale'; } } });
      let said = 0;
      m.failIf(() => {
        const t = 150 - m.timeLeft();
        m.meter('PUBLISHED', Math.min(1, t / 150), '#7ad0ff');
        if (t > 30 && said === 0) { said = 1; m.banter([['ELENA', 'Front page is up. Pushing the documents now. Do not let them cut the power!', { fx: 'phone' }]]); }
        else if (t > 62 && said === 1) {
          said = 2;
          // the Chief of Police, on an open channel, in the middle of the gunfight
          beat(m, async () => {
            m.shot({ x: lp.street.x + 6, y: 1.6, z: lp.street.z + 8 }, { x: lp.street.x - 20, y: 1.2, z: lp.street.z }, { dur: 4, fov: 36, sway: 1.0, light: null });
            await m.say('BRANDT', 'This is Chief Harlan Brandt. That building is harbouring fugitives. You have one minute to send out the Cross brothers.', { fx: 'radio' });
            m.frame('cu', ok, P, { dur: 4, hand: true });
            await m.say('OKAFOR', 'That is the Chief of Police ordering a hit on an open channel. Elena, tell me you are recording.', { ch: ok.ch });
            await m.say('ELENA', 'Since Tuesday.', { fx: 'phone' });
          }, { mood: 'dawn' }).catch(() => {});
        }
        else if (t > 110 && said === 2) { said = 3; m.banter([['DANNY', 'Ninety percent. Vin, the wire services are picking it up. It\'s out. It\'s getting out.', { fx: 'phone' }]]); }
        for (const u of wv.units) for (const c of u.crew) if (!c.dead && c.state === 'attack' && c.target === P && chance(G.dt * 0.1)) c.target = chance(0.35) ? ok : P;
        if (!ok.dead && ok.state !== 'attack') { let tg = null, bd = 60; for (const u of wv.units) for (const c of u.crew) if (!c.dead && !c.vehicle) { const d = dist2(c.x, c.z, ok.x, ok.z); if (d < bd) { bd = d; tg = c; } } if (tg) ok.attack(tg); }
        return false;
      }, '');
      await m.until(() => m.timeLeft() <= 0);
      m.timer(null); m.fails.length = 0; wv.stop(); m.meter(null);
      m.checkpoint(1, 'The story is out');
      }
      G.hud.toast('THE STORY IS OUT', '"CITY FOR SALE" — The Valencia Ledger', '#7ad0ff', 5); sting('rise');
      await beat(m, async () => {
        m.establish(lp, { r: 36, h: 18, r1: 18, h1: 3, dur: 5, lookY: 5 });
        await m.say('DANNY', 'Every name is out, Vin. Mine too. I put mine in.', { fx: 'phone' });
        m.frame('cu', P, null, { dur: 3, push: 0.1 });
        await m.say('VINCENT', 'Then let\'s go and get the last name.');
      }, { mood: 'dawn' });
      await m.wait(2.5);

      const mt = POI.meridian;
      const limo = m.driven('vesta', mt.street.x, mt.street.z, Math.PI / 2, { look: look('lang'), kind: 'suit', role: 'story', faction: 'hale', name: 'Lang', invincible: true, persist: true }, { color: 0x0c0c10 });
      limo.drv.ignoreTraffic = true; let gone = false; limo.drv.driveTo(hg.door.x, hg.door.z + 14, 25, () => { gone = true; });
      const esc = gangCar(m, 'warden', mt.street.x - 14, mt.street.z, Math.PI / 2, 'hale', ['smg', 'rifle']); esc.drv.ignoreTraffic = true; esc.drv.driveTo(hg.door.x + 10, hg.door.z + 20, 26, () => deploy(esc));
      m.failIf(() => { if (!esc.deployed && !esc.chasing && dist2(P.x, P.z, esc.v.x, esc.v.z) < 40) { esc.chasing = true; chase(m, esc); } return false; }, '');
      pace(m, [limo, esc], 25, { near: 100, far: 340, slow: 0.36 });
      m.failIf(() => gone, 'Victoria Lang reached her jet.');
      // the tower's garage door: a black Vesta and an escort pulling out into the dawn
      await beat(m, async () => {
        m.shot({ x: mt.street.x + 12, y: 3, z: mt.street.z + 10 }, { x: limo.v.x, y: 1, z: limo.v.z }, { lookEnt: limo.v, lookH: 1.0, dur: 4, fov: 30, sway: 0.4, light: null });
        await m.say('OKAFOR', 'Lang just left the tower in a convoy. If she reaches Hangar Seven, she is gone for good. Go!', { fx: 'phone' });
      }, { mood: 'dawn' });
      const b = m.blip(limo.v, 'target', 'Lang', true);
      m.objective('Stop <u>Lang\'s car</u> before it reaches the airport. Wreck it — don\'t kill her.');
      await m.until(() => limo.v.health < limo.v.maxHealth * 0.3 || limo.v.dead || limo.v.inWater || limo.v.speed < 0.5 && limo.v.age > 12 && dist2(P.x, P.z, limo.v.x, limo.v.z) < 9 && limo.drv.stuckT > 0.5);
      m.fails.length = 0; limo.drv.halt(99999); m.unblip(b); limo.v.invincible = true; limo.v.burning = 0; limo.v.health = Math.max(limo.v.health, 120);
      const lang = limo.ped; lang.leaveVehicle(1); lang.stand('handsup');
      // Lang on the tarmac beside her wreck, hands up: walk (or pull) up to her
      await m.meet(lang, { text: 'Hold <u>Lang</u> for Okafor.', name: 'Lang', color: 0x5a9bff, r: 6, car: 14 });
      m.cine(true, { blend: 1.0 });
      if (P.inVehicle) P.leaveVehicle(true);
      { const yy = Math.atan2(lang.x - P.x, lang.z - P.z); m.frame('two', lang, P, { dur: 6 }); await m.walk(P, lang.x - Math.sin(yy) * 2.5, lang.z - Math.cos(yy) * 2.5, { timeout: 4, yaw: yy }); face(lang, P); }
      await m.talk({ VINCENT: P, LANG: lang }, [
        ['LANG', 'Name a number, Mister Cross. Any number. I have bought governors for less.', { shot: 'cu', anim: 'handsup' }],
        ['VINCENT', 'You bought a city. Read the paper. It\'s being repossessed.', { shot: 'cu' }],
        ['LANG', 'They will forget by the next election. They always do.', { shot: 'ecu', gest: '', anim: 'handsup' }],
        ['VINCENT', 'Maybe. But you won\'t. Hands where the detective can see them.', { shot: 'two' }],
      ], { face: false });
      // ---- epilogue
      await epilogueOpen(m);
      G.sky.setTime(7.4); G.sky.setWeather('clear', true, true); const g = POI.crossauto; P.teleport(g.front.x, g.front.z + 3, 0); P.ch.visible = false;
      await m.fade(0, 1.5); sting('warm');
      // the paper on the street, the diner, and home: the garage with the shutter up
      await reel(m, [
        () => m.establish(POI.ledger, { r: 34, h: 16, r1: 15, h1: 3, dur: 10, lookY: 3 }),
        () => m.establish(POI.rosa, { r: 28, h: 10, r1: 12, h1: 2.6, dur: 10, lookY: 2.2 }),
        () => m.shot({ x: g.door.x + g.dir.x * 24 + 12, y: 3.2, z: g.door.z + g.dir.z * 24 }, { x: g.door.x, y: 4.2, z: g.door.z }, { fov: 40, to: { x: g.door.x + g.dir.x * 15 + 5, y: 2.2, z: g.door.z + g.dir.z * 15 }, dur: 12, sway: 0.15 }),
      ], [
        ['NEWS', 'Mayor Thomas Aldane resigned this morning. Police Chief Harlan Brandt and Meridian chief executive Victoria Lang were arraigned on sixty-one counts.', { fx: 'radio' }],
        ['VINCENT', 'Saint took a plea. Twenty years. He sends postcards. I don\'t answer. I keep them, though.'],
        ['VINCENT', 'The city gave the garage back. Danny does the books. I do the engines. Rosa does the yelling.'],
        S.flags.photos === 'okafor' ? ['VINCENT', 'Okafor framed the picture of Pruitt and his envelope. It hangs over her desk.'] : null,
        S.flags.jax === 'forgiven' ? ['VINCENT', 'Jax works the front. Rosa makes him wash dishes on Sundays. He says it\'s the best deal he ever got.'] : null,
        ['VINCENT', 'Port Valencia isn\'t clean. It\'s just a little harder to buy. Some mornings, that\'s enough.'],
      ]);
      await credits(m, 'REDEMPTION');
      m.reward(30000, 500);
    } });
}
void roadNear;
