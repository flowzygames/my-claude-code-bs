// ACT THREE — THE RECKONING. The Mayor, the hangar, the truth about the phone call, and three ways to end it.
// Every spoken line is written as an upper-case speaker id followed by the text, both plain string literals.
import { G } from '../g.js';
import { POI } from '../world/map.js';
import * as M from '../world/map.js';
import { dist2, rand, chance, pick, clamp } from '../util.js';
import { sting, animOr } from './missions.js';
import { cast, look, at, face, inside, gangCar, deploy, chase, arriveAndDeploy, crewDriver, escort, roadNear } from './storykit.js';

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
      if (P.inVehicle) P.leaveVehicle(true);
      await inside(m, 'bar', ap, async (I, X, Z) => {
        for (const p of G.interiors.npcs) if (!p.removed && (dist2(p.x, p.z, X + 4.6, Z + 3.5) < 1.0 || dist2(p.x, p.z, X + 9.9, Z + 7.2) < 1.2)) G.peds.remove(p);
        const pet = cast(m, 'petrov', X + 4.6, Z + 3.5, 0), el = cast(m, 'elena', X + 6.6, Z + 5.0, -1.9), ok = cast(m, 'okafor', X + 8.4, Z + 6.6, -2.4, { anim: animOr('arms', 'idle') });
        m.seat(pet, X + 4.6, Z + 3.5, 0, { y: 0.26 }); m.put(P, X + 5.0, Z + 6.3, 2.9);
        m.shot({ x: X + 10.8, y: 1.9, z: Z + 3.6 }, { x: X + 5.6, y: 1.2, z: Z + 5 }, { to: { x: X + 10.2, y: 1.6, z: Z + 4.6 }, dur: 8, fov: 44, sway: 0.3 });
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
      }, { keepStaff: true });
      G.sky.setTime(8.7); G.sky.locked = true; G.sky.setWeather('clear', false, true);
      // ---- City Hall
      const sx = ch.door.x, sz = 698.2;
      await m.goTo({ x: sx + 70, z: 701.8 }, { r: 12, text: 'Get to <b>City Hall</b> before the Mayor leaves. Bring a car that can take a hit.', anyVehicle: true });
      const limo = m.driven('vesta', sx, sz, -Math.PI / 2, { kind: 'suit', role: 'story', faction: 'civ', name: 'Chauffeur', invincible: true }, { color: 0x0c0c10 });
      const ald = cast(m, 'aldane', sx, sz + 3, 0, { invincible: true, noFlee: true }); ald.enterVehicle(limo.v, 2);
      limo.drv.ignoreTraffic = true; let gone = false; limo.drv.driveTo(4, 950, 15, () => { gone = true; });
      const esc = gangCar(m, 'warden', sx + 16, sz, -Math.PI / 2, 'hale', ['smg', 'pistol']); esc.drv.ignoreTraffic = true; esc.drv.driveTo(4, 938, 15.5, () => deploy(esc));
      m.failIf(() => { if (!esc.deployed && !esc.chasing && (dist2(P.x, P.z, esc.v.x, esc.v.z) < 26 || limo.v.health < limo.v.maxHealth * 0.85)) { esc.chasing = true; chase(m, esc); } return false; }, '');
      m.failIf(() => gone, 'The Mayor reached his ribbon-cutting. He is surrounded by cameras now.');
      m.failIf(() => limo.v.exploded || limo.v.inWater || ald.dead, 'The Mayor is dead. So is your only lead.');
      const b = m.blip(limo.v, 'target', 'The Mayor', true);
      m.banter([['ALDANE', 'Ribbon, scissors, smile, home by ten. Drive on, Harold.'], ['VINCENT', 'There he goes. One black Vesta, one babysitter.']]);
      m.objective('Stop the <u>Mayor\'s car</u>. Ram it off the road — don\'t blow it up.');
      await m.until(() => limo.v.health < limo.v.maxHealth * 0.4 || limo.v.dead || (limo.v.speed < 0.6 && limo.v.age > 10 && dist2(P.x, P.z, limo.v.x, limo.v.z) < 9 && limo.drv.stuckT > 0.5));
      m.unblip(b); limo.drv.halt(99999); limo.v.invincible = true; limo.v.burning = 0; limo.v.health = Math.max(limo.v.health, 150);
      ald.leaveVehicle(1); ald.stand('handsup');
      if (!esc.deployed) deploy(esc);
      m.banter([['ALDANE', 'Don\'t shoot! I\'m the Mayor! I have a ribbon-cutting!']]);
      if (m.alive(esc.crew) > 0) await m.killAll(esc.crew, 'Deal with the Mayor\'s <u>escort</u>.');
      m.fails.length = 0;
      m.failIf(() => ald.dead, 'The Mayor is dead. So is your only lead.');
      const escM = escort(m, ald, 2.4); ald.runSpeed = 6.5;
      m.objective('Get <i>the Mayor</i> into a vehicle.');
      await m.until(() => P.inVehicle && ald.vehicle === P.vehicle);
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
        if (fear >= 25 && stage === 0) { stage = 1; m.banter([['ALDANE', 'I will have your license for this!'], ['VINCENT', 'I don\'t have a license.'], ['ALDANE', 'Oh, God.']]); }
        else if (fear >= 50 && stage === 1) { stage = 2; m.banter([['ALDANE', 'Slow down! I get carsick! I have a condition!'], ['VINCENT', 'Then talk faster.']]); }
        else if (fear >= 75 && stage === 2) { stage = 3; m.banter([['ALDANE', 'Lang! It\'s Lang, she handles all of that! I only sign things! I sign things and I wave!']]); }
        return fear >= 100;
      });
      await m.banter([['ALDANE', 'The airport! Hangar Seven! He\'s at Hangar Seven! Please, the brakes, use the brakes!'], ['VINCENT', 'There it is.']]);
      await m.loseWanted('Lose the <b>cops</b>. The Mayor has more to say.');
      await m.goTo(TURNOUT, { r: 8, text: 'Take <i>the Mayor</i> to the turnout below <b>Cape Light</b>.', anyVehicle: true });
      const car = P.vehicle; m.fails.length = 0; void escM;
      // ---- Cape Light
      await m.fade(1, 0.6); m.cine(true);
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
      if (P.inVehicle) P.leaveVehicle(true);
      const pet = S.trust.petrov >= 25, cop = S.trust.okafor >= 25, jx = S.flags.jax === 'forgiven';
      await inside(m, 'bar', ap, async (I, X, Z) => {
        for (const p of G.interiors.npcs) if (!p.removed && (dist2(p.x, p.z, X + 4.6, Z + 3.5) < 1.0 || dist2(p.x, p.z, X + 9.9, Z + 7.2) < 1.2)) G.peds.remove(p);
        const ok = cast(m, 'okafor', X + 6.8, Z + 4.8, -2.2), el = cast(m, 'elena', X + 8.6, Z + 6.2, -2.3), pv = cast(m, 'petrov', X + 4.6, Z + 3.5, 0);
        const jax = jx ? cast(m, 'jax', X + 9.6, Z + 7.6, -2.6) : null;
        m.seat(pv, X + 4.6, Z + 3.5, 0, { y: 0.26 }); m.put(P, X + 5.2, Z + 6.4, 2.6);
        m.shot({ x: X + 10.8, y: 1.9, z: Z + 3.4 }, { x: X + 6, y: 1.2, z: Z + 5.2 }, { to: { x: X + 10.2, y: 1.6, z: Z + 4.4 }, dur: 8, fov: 44, sway: 0.3 });
        G.menus.credit('The Rusty Anchor', '3:30 AM');
        await m.fade(0, 0.6); await m.wait(1.2); G.menus.credit('', '');
        const A = { VINCENT: P, OKAFOR: ok, ELENA: el, PETROV: pv }; if (jax) A.JAX = jax;
        await m.talk(A, [
          ['OKAFOR', 'Hangar Seven. East apron. One jet, fuelled, flight plan filed for six in the morning to a country that does not return my calls.', { shot: 'cu', to: 'VINCENT' }],
          cop ? ['OKAFOR', 'I can pull the airport patrol for one hour. A gas leak, on paper. After that I am a detective with no badge, and a very good story.', { shot: 'ots', to: 'VINCENT' }] : ['OKAFOR', 'I cannot help you out there, Cross. After the way you have played this, I am not sure I should. I will have an ambulance waiting. That is all.', { shot: 'ots', to: 'VINCENT', expr: 'angry' }],
          pet ? ['PETROV', 'Two of my boys are already on the island. Fishing. They are terrible fishermen.', { shot: 'cu', to: 'VINCENT', expr: 'smile' }] : ['PETROV', 'My boys stay home tonight, wheelman. You know why. A man who keeps a truck keeps his own company.', { shot: 'cu', to: 'VINCENT' }],
          jx ? ['JAX', 'I built you the thing. She is ugly, she is heavy, and she will go through a roadblock like it owes her money. She\'s out front.', { shot: 'cu', to: 'VINCENT' }] : ['ELENA', 'There will be a roadblock on the bridge. Hale knows we talked to the Mayor. Take something heavy.', { shot: 'cu', to: 'VINCENT' }],
          ['ELENA', 'Rosa is awake. She told the nurse to tell me to tell you. Danny\'s pie is still in the fridge.', { shot: 'cu', to: 'VINCENT', expr: 'smile' }],
          ['VINCENT', 'Then let\'s go and get him his pie.', { shot: 'two', to: 'ELENA', gest: '' }],
        ], { face: false });
      }, { keepStaff: true });
      G.sky.setTime(3.6); G.sky.locked = true; G.sky.setWeather('fog', false, true);
      if (cop) m.policeOff();
      if (jx) { const tank = m.vehicle('bastion', ap.park.x, ap.park.z, ap.parkYaw, { color: 0x2a2c30, parked: false }); tank.maxHealth *= 1.8; tank.health = tank.maxHealth; tank.locked = false; m.help('Jax left <b>the Tank</b> out front. It is slow, and it does not care what is in front of it.', 9); }
      // bridge blockade
      const bz = 2045, by = M.bridgeHeight(bz);
      const b1 = m.vehicle('mesa', 1296, bz, 1.2, { color: 0x101014 }), b2 = m.vehicle('warden', 1305, bz + 5, -1.3, { color: 0x101014 }); b1.y = b2.y = by;
      const BE = []; for (const [ox, oz, w] of [[-7, 6, 'smg'], [0, 8, 'rifle'], [7, 7, 'pistol'], [-3, 10, 'shotgun']]) { const e = m.enemy(1300 + ox, bz + oz, 'hale', w); e.y = M.bridgeHeight(bz + oz); e.alertRange = 60; e.holdPost = true; BE.push(e); }
      m.chatter([6, [['VINCENT', 'Five years I thought about what I\'d say to him. Now I can\'t think of one word.']]]);
      await m.goTo({ x: 1300, z: 1930 }, { r: 12, text: 'Drive to <b>Calloway Island</b> over the Halloran Bridge.', anyVehicle: true });
      m.stopChatter(); m.banter([['VINCENT', 'Roadblock on the span. Hale knows I\'m coming.'], ['THUG', 'That\'s him! Light him up! Nobody gets across!']]);
      m.objective('Break through the <u>blockade</u> on the bridge.');
      await m.until(() => P.z > bz + 40 || BE.every((e) => e.dead));
      // hangar
      const hx = hg.inside.x, hz = hg.inside.z;
      const danny = cast(m, 'danny', hx - 12, hz - 12, 0, { anim: 'tied' }); danny.setState('scripted'); danny.idleAnim = 'tied';
      const HE = [];
      for (const [ox, oz, w] of [[-20, 30, 'rifle'], [18, 32, 'smg'], [0, 40, 'pistol'], [-30, 44, 'smg'], [30, 46, 'rifle'], [-10, 8, 'shotgun'], [12, 6, 'smg'], [22, -6, 'pistol'], [-22, -4, 'rifle'], [0, -10, 'smg'], [-16, 52, 'pistol'], [14, 56, 'pistol']]) { const e = m.enemy(hx + ox, hz + oz, 'hale', w, { accuracy: 0.42 }); e.alertRange = 55; HE.push(e); }
      const allies = [];
      if (pet) { allies.push(m.ally(hx - 60, hz + 70, 'kozak', 'rifle'), m.ally(hx - 56, hz + 74, 'kozak', 'smg')); }
      await m.goTo({ x: hx - 60, z: hz + 80 }, { r: 14, text: 'Reach <b>Hangar 7</b> on the east apron.' });
      if (pet) { m.banter([['KOZAK', 'The old man says make noise, wheelman. We are good at noise.']]); for (const a of allies) a.follow(5); }
      else m.banter([['VINCENT', 'A dozen of them, and one of me. Dad would say I was overstaffed.']]);
      const helper = m.failIf(() => { for (const a of allies) { if (a.dead) continue; if (a.state !== 'attack') { const t = HE.find((e) => !e.dead && dist2(e.x, e.z, a.x, a.z) < 50); if (t) a.attack(t); else if (a.state !== 'follow') a.follow(5); } } return false; }, '');
      await m.killAll(HE, 'Kill <u>Hale\'s men</u> and get to Danny.');
      m.clearFail(helper);
      await m.goTo({ x: danny.x, z: danny.z + 1.6 }, { r: 2.2, text: 'Free <i>Danny</i>.', onFoot: true, color: 0x9fe38a });
      // ---- the truth
      m.cine(true);
      m.put(P, danny.x + 0.3, danny.z + 1.9, Math.PI); m.pose(P, 'kneel');
      m.frame('two', danny, P, { dur: 7 });
      await m.say('DANNY', 'Vin? You came back. You actually came back.', { ch: danny.ch });
      await m.say('VINCENT', 'I got your letter. Can you walk?', { ch: P.ch });
      danny.setState('stand'); m.pose(danny, 'idle'); m.pose(P, 'idle'); face(danny, P);
      await m.say('DANNY', 'I can run. Vin, listen. Before anything else, I have to', { ch: danny.ch });
      const sx = danny.x + 6.5, sz = danny.z + 8.5;
      const saint = cast(m, 'saint', sx, sz + 9, Math.PI), g1 = m.enemy(sx - 2.2, sz + 10.5, 'hale', 'smg', { hostile: false, guard: false, health: 140 }), g2 = m.enemy(sx + 2.4, sz + 10.8, 'hale', 'shotgun', { hostile: false, guard: false, health: 140 });
      g1.alertRange = g2.alertRange = 0; g1.invincible = g2.invincible = true;
      const sw = m.walk(saint, sx, sz, { timeout: 8 }); g1.goTo(sx - 2.2, sz + 2, false, null, 0.6); g2.goTo(sx + 2.4, sz + 2.4, false, null, 0.6);
      m.shot({ x: danny.x - 1.5, y: 1.3, z: danny.z - 2.2 }, { x: sx, y: 1.5, z: sz + 10 }, { toLook: { x: sx, y: 1.5, z: sz }, dur: 6, fov: 34, sway: 0.5 }); sting('hit');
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
      m.shot({ x: sx + 5, y: 1.4, z: sz - 3 }, { x: sx, y: 1.5, z: sz }, { toLook: { x: sx, y: 1.5, z: sz + 12 }, dur: 5, fov: 38, sway: 0.5 });
      m.walk(saint, sx, sz + 16, { wait: false, timeout: 9, then: () => { if (!saint.removed) G.peds.remove(saint); } });
      await m.say('SAINT', 'Deke. Let them run a little. Then bring me the accountant.', { ch: saint.ch });
      m.cine(false);
      if (!saint.removed) saint.goTo(sx, sz + 30, true, (p) => G.peds.remove(p), 2);
      for (const g of [g1, g2]) { g.invincible = false; g.hostile = true; g.attack(P); }
      danny.invincible = false; danny.health = danny.maxHealth = 400;
      m.failIf(() => danny.dead, 'Danny was killed.');
      const escD = escort(m, danny, 2.5); danny.runSpeed = 6.4;
      m.objective('Get <i>Danny</i> into a vehicle.');
      await m.until(() => P.inVehicle && danny.vehicle === P.vehicle);
      const u1 = gangCar(m, 'warden', 1300, 2250, 0, 'hale', ['smg', 'rifle']), u2 = gangCar(m, 'mesa', 1110, 2204, Math.PI / 2, 'hale', ['smg', 'pistol']), u3 = gangCar(m, 'tempest', 1500, 2204, -Math.PI / 2, 'hale', ['smg', 'pistol'], 0x8a1c1c);
      chase(m, u1); chase(m, u2); chase(m, u3);
      m.policeOff(false);
      m.chatter([3, [['DANNY', 'Vin. Say something.'], ['VINCENT', 'Get down.'], ['DANNY', 'Please.'], ['VINCENT', 'Not now, Danny.']], 14, [['DEKE', 'Legend! Saint says bring back the accountant. He didn\'t say nothing about you!', { fx: 'radio' }]]]);
      m.objective('Take <i>Danny</i> to the <b>Rusty Anchor</b>. Lose the pursuit.');
      const b = m.blip(ap.park, 'dest', 'Rusty Anchor', true);
      await m.until(() => dist2(P.x, P.z, ap.park.x, ap.park.z) < 9 && P.speed < 3 && G.police.level === 0 && (danny.vehicle === P.vehicle || dist2(danny.x, danny.z, P.x, P.z) < 12) && [u1, u2, u3].every((u) => u.crew.every((c) => c.dead || dist2(c.x, c.z, P.x, P.z) > 70)));
      m.unblip(b); m.fails.length = 0; void escD; if (P.inVehicle) P.leaveVehicle(true); if (danny.vehicle) danny.leaveVehicle(-1);
      G.sky.setTime(5.2); G.sky.setWeather('cloudy', false, false);
      m.cine(true);
      const dd = at(ap, 2.2, -2.4), ee = at(ap, 0.6, 0.4), el = cast(m, 'elena', ee.x, ee.z, ap.faceYaw), vv = at(ap, 3.0, 1.6);
      danny.followPlayer = false; danny.invincible = true; m.put(danny, dd.x, dd.z); danny.stand('idle'); m.put(P, vv.x, vv.z); face(danny, P); P.yaw = ap.faceYaw + Math.PI; P.ch.yaw = P.yaw;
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
      if (P.inVehicle) P.leaveVehicle(true);
      G.sky.setTime(5.9); G.sky.locked = true; G.sky.setWeather('clear', true, true); m.policeOff(); G.police.clear();
      const car = m.vehicle('brigand', ap.park.x, ap.park.z, ap.parkYaw, { color: 0x1a1a1e, parked: false }); car.locked = false; car.owner = 'player';
      const d0 = at(ap, 3.4, 3), danny = cast(m, 'danny', d0.x, d0.z, ap.faceYaw, { anim: 'lean' });
      m.cine(true); const sp = at(ap, 3.4, 0.6); m.put(P, sp.x, sp.z); face(P, danny);
      m.shot({ x: d0.x + ap.dir.x * 7 + 3, y: 1.4, z: d0.z + ap.dir.z * 7 + 4 }, { x: d0.x, y: 1.4, z: d0.z }, { to: { x: d0.x + ap.dir.x * 5 + 2, y: 1.5, z: d0.z + ap.dir.z * 5 + 3 }, dur: 6, fov: 38, sway: 0.3 }); sting('sad');
      await m.talk({ VINCENT: P, DANNY: danny }, [
        ['DANNY', 'You\'re not sleeping either.', { shot: 'hold', gest: '' }],
        jx ? ['DANNY', 'Jax brought the Brigand back. He says the beacon is on Deke\'s truck now. He wouldn\'t look at me.', { shot: 'cu' }] : ['DANNY', 'Somebody left the Brigand out front, with the keys in it. There was a note. It just says, sorry.', { shot: 'cu' }],
        ['VINCENT', 'Get in.', { shot: 'cu', gest: '' }],
        ['DANNY', 'Where are we going?', { shot: 'ots' }],
        ['VINCENT', 'Dad\'s spot.', { shot: 'ecu', gest: '' }],
      ], { face: false });
      m.cine(false);
      danny.idleAnim = 'idle'; const esc = escort(m, danny, 2.4);
      await m.enterVehicle(car, 'Get in the <b>Brigand</b>.');
      await m.until(() => danny.vehicle === car || P.vehicle !== car, 6); if (!danny.vehicle) danny.enterVehicle(car, 1);
      m.failIf(() => car.dead || car.exploded || car.inWater, 'The Brigand is gone.'); m.failIf(() => P.vehicle !== car && dist2(P.x, P.z, car.x, car.z) > 40, 'You left Danny in the car.');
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
        5,
        ['VINCENT', 'Dad taught me to drive on this road. I put the bread van in that ditch.'],
        ['DANNY', 'He told that story every Christmas.'],
        ['VINCENT', 'He told it wrong. He was laughing so hard he forgot to brake.'],
      ]);
      const b = m.blip(TURNOUT, 'dest', 'Cape Light', true), mk = m.marker({ x: TURNOUT.x, z: TURNOUT.z, r: 8, color: 0x9fe38a, style: 'pillar', inVehicle: 'only' });
      await m.until(() => dist2(P.x, P.z, TURNOUT.x, TURNOUT.z) < 10 && P.vehicle === car && car.speed < 3);
      m.unblip(b); m.unmarker(mk); m.objective('Hear <i>Danny</i> out.');
      await m.until(() => !m.sys.talking, 90); await conv;
      m.fails.length = 0; void esc;
      // ---- the rock, sunrise
      await m.fade(1, 0.8); m.cine(true);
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
      ], { face: false, side: -1, keep: true });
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
      for (const [ox, oz, w] of [[-8, 60, 'smg'], [8, 60, 'pistol'], [-20, 30, 'rifle'], [20, 30, 'smg'], [0, 20, 'shotgun'], [-34, 8, 'pistol'], [34, 8, 'rifle'], [-14, 4, 'smg'], [14, 4, 'smg'], [50, 0, 'pistol'], [-50, 14, 'pistol'], [0, 44, 'rifle']]) { const e = m.enemy(ct.x + ox, ct.z + oz, 'hale', w, { accuracy: 0.45 }); e.alertRange = 45; E.push(e); }
      const sc = m.vehicle('vireo', ct.x + 30, ct.z + 4, Math.PI / 2, { color: 0xf0f0f0 }); sc.locked = true;
      m.banter(jx ? [['VINCENT', 'Vista Heights. He always said he would die on a hill.'], ['JAX', 'Beacon\'s on Deke\'s truck, like you said. He is home. They are all home. Vin. Make it count.', { fx: 'phone' }]] : [['VINCENT', 'Vista Heights. He always said he would die on a hill.']]);
      m.objective('Fight through the <u>Hale estate</u>.');
      await m.until(() => m.alive(E) <= 4 || dist2(P.x, P.z, ct.x, ct.z) < 26);
      // Saint runs
      const cd = crewDriver(m, sc, { kind: 'hale', look: look('saint'), faction: 'hale', name: 'Saint', health: 300 }), sd = cd.ped, drv = cd.drv; sc.locked = true;
      let escaped = false; drv.driveTo(POI.terminal.park.x, POI.terminal.park.z, 33, () => { escaped = true; });
      m.radio('SAINT', 'You should have stayed in your cell, Vin! It was the safest place I could put you!', null);
      const b = m.blip(sc, 'target', 'Saint', true);
      m.failIf(() => escaped, 'Saint reached his plane.'); m.failIf(() => dist2(P.x, P.z, sc.x, sc.z) > 520, 'Saint got away.');
      m.objective('<u>Saint</u> is running for the airport. Stop his car.');
      await m.until(() => sc.health < sc.maxHealth * 0.3 || sc.dead || sc.inWater || sd.dead);
      m.fails.length = 0; drv.halt(99999); m.unblip(b);
      if (!sd.dead) { sd.leaveVehicle(1); sd.invincible = true; sd.stand('kneel'); }
      await m.goTo({ x: sd.x, z: sd.z }, { r: 4, text: 'Finish it.', onFoot: true, color: 0xff4a3a });
      m.cine(true); const yy = Math.atan2(sd.x - P.x, sd.z - P.z); m.put(P, sd.x - Math.sin(yy) * 2.4, sd.z - Math.cos(yy) * 2.4, yy, sd.y);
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
      m.shot({ x: 1340, y: 26, z: 2230 }, { x: 1300, y: 20, z: 2040 }, { fov: 44, to: { x: 1400, y: 60, z: 2330 }, toLook: { x: 1000, y: 80, z: 1100 }, dur: 22, ease: false, sway: 0.15 });
      if (S.flags.saintDead) await m.say('VINCENT', 'Marcus Hale died on the airport road, still explaining himself.');
      else await m.say('VINCENT', 'They found Saint where I left him. Okafor got her arrest. I got to keep my hands the way they were.');
      await m.say('VINCENT', 'Lang kept her tower. Aldane kept his podium. The Harbor project broke ground in the spring.');
      await m.say('VINCENT', 'Danny and I took the Brigand over the Halloran at sunrise. He drove. I let him.');
      if (jx) await m.say('VINCENT', 'Jax sends pictures of the garage. He is painting it the wrong blue. Rosa says to leave him alone.');
      await m.say('VINCENT', 'I came home to bury one man. The city didn\'t even slow down to watch.');
      await credits(m, 'REVENGE');
      m.reward(20000, 300);
    } });

  // ====================================================================== 14b · THE CROWN (power)
  def({ id: 'crown', title: 'The Crown', sub: 'Azure Beach', act: 'Finale',
    onPass: () => { S.done.add('finale'); G.economy.unlockProperty('elysiumBiz', true); G.economy.unlockProperty('halcyonBiz', true); S.headline('finale', 'Shooting at Club Elysium. Meridian Development announces "a new strategic partner".', 20); },
    restart() { const p = at(POI.elysium, 16); G.player.teleport(p.x, p.z, POI.elysium.faceYaw + Math.PI); },
    async run(m) {
      const P = m.P, ep = POI.elysium, mp = POI.meridian;
      G.sky.setTime(23.0); G.sky.locked = true; m.policeOff();
      const A = [m.ally(P.x + 3, P.z + 3, 'kozak', 'rifle'), m.ally(P.x - 3, P.z + 3, 'kozak', 'smg'), m.ally(P.x, P.z + 5, 'kozak', 'shotgun')]; A.forEach((a, i) => a.follow(4 + i));
      const E = [];
      for (const [f, s, w] of [[2, -8, 'smg'], [2, 8, 'smg'], [5, -16, 'pistol'], [5, 16, 'rifle'], [1, 0, 'shotgun'], [8, -3, 'pistol'], [8, 5, 'smg'], [3, -22, 'pistol'], [3, 22, 'rifle']]) { const p = at(ep, f, s), e = m.enemy(p.x, p.z, 'hale', w, { accuracy: 0.45 }); e.alertRange = 40; E.push(e); }
      m.banter([['PETROV', 'Tonight the docks take the beach. After you, wheelman.', { fx: 'phone' }], ['KOZAK', 'For the old man. And for the overtime.']]);
      const helper = m.failIf(() => { for (const a of A) { if (a.dead) continue; if (a.state !== 'attack') { const t = [...E].find((e) => !e.dead && dist2(e.x, e.z, a.x, a.z) < 55 && e.state === 'attack'); if (t) a.attack(t); else if (a.state !== 'follow') a.follow(5); } } return false; }, '');
      await m.killAll(E, 'Take <u>Club Elysium</u> from Saint\'s crew.');
      const s0 = at(ep, 1.2), saint = m.enemy(s0.x, s0.z, 'hale', 'rifle', { look: look('saint'), name: 'Saint', health: 420, accuracy: 0.55, guard: false });
      const g1 = at(ep, 1.6, -3), g2 = at(ep, 1.6, 3), bg = [m.enemy(g1.x, g1.z, 'hale', 'shotgun', { guard: false, health: 160 }), m.enemy(g2.x, g2.z, 'hale', 'smg', { guard: false, health: 160 })];
      m.radio('SAINT', 'You bring dock rats to my house, Vin? My house?', null);
      for (const e of [saint, ...bg]) e.attack(P);
      const b = m.blip(saint, 'target', 'Saint', false);
      await m.killAll([saint, ...bg], 'Kill <u>Saint Hale</u>.');
      m.unblip(b); m.clearFail(helper); S.flags.saintDead = true;
      m.cine(true);
      m.shot({ x: saint.x + ep.dir.x * 5, y: 1.4, z: saint.z + 3 }, { x: saint.x, y: 0.3, z: saint.z }, { fov: 40, to: { x: saint.x + ep.dir.x * 3.5, y: 2.2, z: saint.z + 2 }, dur: 9, sway: 0.5 }); sting('low');
      await m.say('VINCENT', 'Somebody has to hold the wheel when the music stops, Marcus. You taught me that.');
      m.cine(false);
      await m.goTo(at(mp, 3), { r: 4, text: 'Go to <b>Meridian Tower</b>. Lang is expecting the new management.' });
      if (P.inVehicle) P.leaveVehicle(true);
      const l0 = at(mp, 0.5), lang = cast(m, 'lang', l0.x, l0.z, mp.faceYaw);
      m.cine(true); const sp = at(mp, 3); m.put(P, sp.x, sp.z, mp.faceYaw + Math.PI);
      await m.talk({ VINCENT: P, LANG: lang }, [
        ['LANG', 'Marcus is dead, then. He was becoming expensive.', { shot: 'two' }],
        ['VINCENT', 'His streets are mine. His clubs, his warehouses, the docks through Petrov. And I have Danny\'s key.', { shot: 'cu' }],
        ['LANG', 'So you have my money and my secrets, and I have a mayor and a police chief. That sounds like the beginning of a partnership.', { shot: 'cu' }],
        ['VINCENT', 'Fifty-one percent. And my brother\'s name comes off every list you keep.', { shot: 'ots', gest: 'point' }],
        ['LANG', 'Welcome to Port Valencia, Mister Cross. I think you will find it suits you.', { shot: 'ecu', gest: '', expr: 'smile' }],
      ]);
      // ---- epilogue
      await epilogueOpen(m);
      G.sky.setTime(21.5); G.sky.setWeather('clear', true, true); P.teleport(860, 960, 0); P.ch.visible = false;
      await m.fade(0, 1.5); sting('low');
      m.shot({ x: 700, y: 120, z: 1100 }, { x: 860, y: 180, z: 850 }, { fov: 40, to: { x: 780, y: 250, z: 960 }, toLook: { x: 600, y: 20, z: 1300 }, dur: 24, ease: false, sway: 0.15 });
      await m.say('VINCENT', 'They gave me an office on the fortieth floor. You can see the Narrows from it, if you lean.');
      await m.say('VINCENT', 'Petrov has his docks. Lang has her mayor. I have everything Saint had. Including the look on his face.');
      await m.say('VINCENT', 'Danny took a job in another city. He writes every week. I have answered three.');
      await m.say('VINCENT', 'Rosa still pours my coffee. She doesn\'t sit down with me any more.');
      await m.say('VINCENT', 'Dad used to say an engine doesn\'t care who turns the key. It turns out a city doesn\'t either.');
      await credits(m, 'POWER');
      m.reward(75000, 400);
    } });

  // ====================================================================== 14c · DAYLIGHT (redemption)
  def({ id: 'daylight', title: 'Daylight', sub: 'Midtown', act: 'Finale',
    onPass: () => { S.done.add('finale'); G.economy.unlockProperty('crossAuto', true); S.headline('finale', 'CITY FOR SALE: the Ledger publishes the Meridian papers. Mayor resigns. Chief Brandt in custody.', 20); },
    restart() { const p = at(POI.ledger, 10); G.player.teleport(p.x, p.z, POI.ledger.faceYaw + Math.PI); },
    async run(m) {
      const P = m.P, lp = POI.ledger, hg = POI.hangar;
      G.sky.setTime(5.2); G.sky.locked = true; G.sky.setWeather('cloudy', false, true); m.policeOff();
      if (P.inVehicle) P.leaveVehicle(true);
      const o0 = at(lp, 1.5, 3), ok = m.ally(o0.x, o0.z, 'civ', 'pistol', { look: look('okafor'), name: 'Okafor', health: 500, accuracy: 0.6 });
      m.cine(true); const sp = at(lp, 3.4); m.put(P, sp.x, sp.z, lp.faceYaw + Math.PI); face(ok, P);
      m.shot({ x: sp.x + lp.dir.x * 14 + 8, y: 6, z: sp.z + lp.dir.z * 14 }, { x: lp.door.x, y: 8, z: lp.door.z }, { to: { x: sp.x + lp.dir.x * 7 + 3, y: 1.8, z: sp.z + lp.dir.z * 7 }, toLook: { x: o0.x, y: 1.5, z: o0.z }, dur: 6, fov: 42, sway: 0.3 });
      await m.talk({ VINCENT: P, OKAFOR: ok }, [
        ['OKAFOR', 'Elena is inside with Danny and the key. The front page, the web, the wire services. Three minutes to push all of it.', { shot: 'hold' }],
        ['OKAFOR', 'Brandt knows. He is sending everyone who owes him. Hale is sending everyone else.', { shot: 'cu' }],
        ['VINCENT', 'Then for three minutes, nobody gets through that door.', { shot: 'cu' }],
        ['OKAFOR', 'I never thought I would say this to a Cross. I am glad you are here.', { shot: 'two', expr: 'smile' }],
      ]);
      m.cine(false); ok.stand('aim'); ok.holdPost = true;
      m.objective('Defend the <b>Valencia Ledger</b> until the story is out.'); m.timer(150, 'PUBLISHING');
      m.failIf(() => ok.dead, 'Detective Okafor was killed.'); m.failIf(() => dist2(P.x, P.z, lp.front.x, lp.front.z) > 80, 'You left the Ledger undefended.');
      let wave = 0, said = 0; const units = [];
      const sp1 = [[lp.street.x + 150, lp.street.z, -Math.PI / 2], [lp.street.x - 150, lp.street.z, Math.PI / 2], [lp.street.x + 10, lp.street.z + 160, Math.PI], [lp.street.x - 10, lp.street.z + 160, Math.PI]];
      m.failIf(() => {
        const t = 150 - m.timeLeft(); const due = Math.floor(t / 26);
        if (due >= wave && wave < 6) { const s = sp1[wave % 4], cop = wave % 3 === 2; const u = gangCar(m, cop ? 'cruiser' : pick(['mesa', 'warden', 'calder']), s[0], s[1], s[2], cop ? 'police' : 'hale', wave > 2 ? ['smg', 'rifle', 'shotgun'] : ['pistol', 'smg', 'pistol'], cop ? 0xe8e8ec : 0x101014); if (cop) { u.v.siren = true; for (const c of u.crew) { c.faction = 'hale'; } } arriveAndDeploy(u, lp.street.x + rand(-14, 14), lp.street.z, 24); units.push(u); wave++; }
        if (t > 30 && said === 0) { said = 1; m.banter([['ELENA', 'Front page is up. Pushing the documents now. Do not let them cut the power!', { fx: 'phone' }]]); }
        else if (t > 62 && said === 1) { said = 2; m.banter([['BRANDT', 'This is Chief Harlan Brandt. That building is harbouring fugitives. You have one minute to send out the Cross brothers.', { fx: 'radio' }], ['OKAFOR', 'That is the Chief of Police ordering a hit on an open channel. Elena, tell me you are recording.'], ['ELENA', 'Since Tuesday.', { fx: 'phone' }]]); }
        else if (t > 110 && said === 2) { said = 3; m.banter([['DANNY', 'Ninety percent. Vin, the wire services are picking it up. It\'s out. It\'s getting out.', { fx: 'phone' }]]); }
        for (const u of units) for (const c of u.crew) if (!c.dead && c.state === 'attack' && c.target === P && chance(G.dt * 0.1)) c.target = chance(0.35) ? ok : P;
        if (!ok.dead && ok.state !== 'attack') { let tg = null, bd = 60; for (const u of units) for (const c of u.crew) if (!c.dead && !c.vehicle) { const d = dist2(c.x, c.z, ok.x, ok.z); if (d < bd) { bd = d; tg = c; } } if (tg) ok.attack(tg); }
        return false;
      }, '');
      await m.until(() => m.timeLeft() <= 0);
      m.timer(null); m.fails.length = 0;
      G.hud.toast('THE STORY IS OUT', '"CITY FOR SALE" — The Valencia Ledger', '#7ad0ff', 5); sting('rise');
      await m.wait(2.5);
      m.banter([['OKAFOR', 'Lang just left the tower in a convoy. If she reaches Hangar Seven, she is gone for good. Go!']]);
      const mt = POI.meridian;
      const limo = m.driven('vesta', mt.street.x, mt.street.z, Math.PI / 2, { look: look('lang'), kind: 'suit', role: 'story', faction: 'hale', name: 'Lang', invincible: true, persist: true }, { color: 0x0c0c10 });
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
      m.cine(true); const yy = Math.atan2(lang.x - P.x, lang.z - P.z); m.put(P, lang.x - Math.sin(yy) * 2.5, lang.z - Math.cos(yy) * 2.5, yy, lang.y); face(lang, P);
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
      m.shot({ x: g.door.x + g.dir.x * 24 + 12, y: 3.2, z: g.door.z + g.dir.z * 24 }, { x: g.door.x, y: 4.2, z: g.door.z }, { fov: 40, to: { x: g.door.x + g.dir.x * 15 + 5, y: 2.2, z: g.door.z + g.dir.z * 15 }, dur: 24, sway: 0.15 });
      await m.say('NEWS', 'Mayor Thomas Aldane resigned this morning. Police Chief Harlan Brandt and Meridian chief executive Victoria Lang were arraigned on sixty-one counts.', { fx: 'radio' });
      await m.say('VINCENT', 'Saint took a plea. Twenty years. He sends postcards. I don\'t answer. I keep them, though.');
      await m.say('VINCENT', 'The city gave the garage back. Danny does the books. I do the engines. Rosa does the yelling.');
      if (S.flags.jax === 'forgiven') await m.say('VINCENT', 'Jax works the front. Rosa makes him wash dishes on Sundays. He says it\'s the best deal he ever got.');
      await m.say('VINCENT', 'Port Valencia isn\'t clean. It\'s just a little harder to buy. Some mornings, that\'s enough.');
      await credits(m, 'REDEMPTION');
      m.reward(30000, 500);
    } });
}
void roadNear;
