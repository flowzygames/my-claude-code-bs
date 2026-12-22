// Pedestrians and NPC AI: civilians with routines, temperaments and reactions; gunmen who use cover, work as a squad
// and lose track of you; allies, police on foot and vehicle occupants.
//  - getting about: steering round people, street furniture, cars and walls lives in pednav.js (Ped._moveTo);
//    sidewalk walkers keep to the ring round their block; people running away pick the open way out
//  - cars: people notice a car coming (seen, or heard late), react after a human delay, hop aside, dive (a ragdoll
//    leap) or freeze; near misses make them jump and shout (Ped._carCheck)
//  - trouble: gunfire makes people scream and run, hide behind cars, cower, put their hands up, film, or phone the
//    police (a real call that feeds police.js crime() when it goes through); panic spreads through a crowd; a fist
//    fight draws a ring of people who cheer, film, call it in, or step in (Ped._react, Peds._brawl)
//  - gunfights and fist fights: see the combat section below; police.js hooks in through p.tactics
// exports for other systems: findCover, canSee (sight and cover tests), TOUGH (archetypes that stand their ground)
import { G } from '../g.js';
import { clamp, damp, dampAngle, wrapAngle, rand, randInt, pick, chance, dist2, rayCylinder, TAU } from '../util.js';
import { Character, randomLook } from './character.js';
import { WEAPONS, PROP_COVER_H } from './combat.js';
import { gangWeapon } from './weapons.js';
import * as M from '../world/map.js';
import { ARCH, pickArch, archLook, archVoice, archTemper, archHold, legacyArch, applyStyle } from './pedtypes.js';
import { LIFE_BARKS } from './pedtalk.js';
import { PedLife, ARCH_BARK } from './pedlife.js';
import { PedProps, wantSockets, tintFor } from './pedprops.js';
import { Animals } from './animals.js';
import { Crowd, steer, fleeHeading, clearance } from './pednav.js';
import { route, jammed, pathTick } from './pathing.js';
import { inView } from './traffic.js';

const _p = { x: 0, z: 0 }, _d = { x: 0, z: 0 }, _n = { x: 0, z: 0 }, _st = { x: 0, z: 0 }, _fh = { x: 0, z: 0 }, _rt = { x: 0, z: 0 };
const _boxes = [], _props = [], _props2 = [], _doors = [];

// Every spoken line in the street. Keys are situations; each array holds plain string literals (they are recorded as voice clips).
const LEGS = { walk: 'idle', run: 'idle', panic: 'idle', sprint: 'idle', runGun: 'aim', walkGun: 'aim' }; // what somebody does who is trying to go but cannot
export const BARKS = {
  // ---- civ: bumped by the player
  bump: ['Hey! Watch it!', 'Excuse you!', 'You blind?', 'Easy, pal.', 'Personal space!', 'Seriously?', 'Watch where you\'re going!', 'Whoa, slow down!', 'Sidewalk\'s big enough for both of us.', 'Rude.', 'Do you mind?', 'What is your problem?'],
  // ---- civ (timid): bumped and apologising anyway
  sorry: ['Sorry! My fault.', 'Oh! Excuse me.', 'Sorry, sorry.', 'Didn\'t see you there.', 'My bad.'],
  // ---- civ (hothead): shoving back after a bump
  shove: ['Touch me again. Go on.', 'You want to try that twice?', 'Back off!', 'Hands to yourself, tough guy.', 'Keep walking.', 'One more time and we have a problem.'],
  // ---- civ: notices a drawn gun
  stare: ['Is that a gun?', 'Whoa, whoa. Easy.', 'I don\'t want any trouble.', 'Okay. Okay. Backing up.', 'Put that away, man.', 'Nope. Not today.', 'He\'s carrying. Don\'t look.'],
  // ---- civ (nosy): filming trouble on a phone
  record: ['This is going straight online.', 'You getting this? I\'m getting this.', 'Hold still, I\'m filming.', 'Port Valencia, everybody.', 'Nobody\'s gonna believe this.', 'Say hi to the internet.'],
  // ---- civ: phoning the police
  callCops: ['Yes, hello? There\'s a man with a gun.', 'I need the police. Right now.', 'Nine-one-one? Somebody\'s shooting.', 'Send somebody! He\'s still here!', 'I\'m looking right at him. Hurry.'],
  // ---- civ: running from gunfire
  flee: ['He\'s got a gun!', 'Run!', 'Oh my god!', 'Somebody call the cops!', 'Get down!', 'Not again!', 'Move, move!', 'Go, go, go!', 'Get out of here!', 'Shooter! Shooter!', 'Leave the bags, just run!', 'This city, I swear!'],
  // ---- civ: cowering at gunpoint
  cower: ['Please don\'t!', 'I have kids!', 'Take whatever you want!', 'Don\'t shoot, don\'t shoot!', 'I didn\'t see anything!', 'Please, I just work here.'],
  // ---- civ: finds a body
  dead: ['Is he... dead?', 'Somebody help!', 'Oh no, oh no...', 'Don\'t look, don\'t look.', 'He\'s not moving.', 'Call an ambulance!'],
  // ---- civ: rubbernecking at a crash or a body
  gawk: ['What happened here?', 'Did you see that?', 'Somebody\'s having a bad day.', 'That\'s coming out of somebody\'s insurance.', 'Look at that mess.', 'I saw the whole thing.', 'Unbelievable.'],
  // ---- civ: kneeling by someone hurt
  help: ['Stay with me, okay?', 'Hey. Hey! Can you hear me?', 'Help\'s coming. Hang on.', 'Don\'t try to move.', 'Somebody get a medic!'],
  // ---- civ: diving out of the way of a car
  dodge: ['Whoa!', 'Jesus!', 'Watch it!', 'Are you crazy?!', 'You almost killed me!', 'Sidewalk! This is a sidewalk!'],
  // ---- civ: small talk between people walking together
  chat: ['...and the rent goes up again.', 'Aldane\'s a crook. Everybody knows it.', 'You see the game last night?', 'Meridian bought the whole block.', 'The Ledger\'s onto something, I\'m telling you.', 'Nice day for it.', 'They\'re tearing down the old cannery.', 'My cousin got a job on the Harbor project.', 'Can\'t park anywhere in this city.', 'I heard Elysium waters the drinks.', 'Third blackout this month in the Narrows.', 'Traffic on the Halloran was murder.', 'They want two grand for a studio. In the Narrows.', 'Saint Hale bought another building. Cash.', 'My brother swears the mayor\'s on the take.', 'You try the new place on Mercy? Overrated.', 'I\'m telling you, the bridge toll is a scam.', 'She said yes. Can you believe it?', 'If the bus is late again, I\'m walking.', 'I don\'t go to Azure after dark anymore.', 'He works nights at the port. Says it\'s weird down there.', 'Coffee first. Then we talk.'],
  // ---- civ: one side of a phone call
  phone: ['No, I said Thursday. Thursday.', 'I\'m on Mercy. Where are you?', 'Tell him I\'ll call back.', 'Uh-huh. Uh-huh. No. Absolutely not.', 'I can\'t hear you, there\'s sirens.', 'Just put it on the card.', 'Mom. Mom. I\'m fine.', 'You\'re breaking up.', 'I\'ll be there in ten.', 'He said what?'],
  // ---- civ: caught in the rain
  rain: ['Perfect. Rain.', 'Should\'ve brought an umbrella.', 'This weather...', 'Every time I wash the car.', 'I\'m soaked.', 'Come on, let\'s get inside.'],
  // ---- civ: hailing a cab
  hail: ['Taxi!', 'Hey! Cab!', 'Over here!', 'Taxi! Come on...'],
  // ---- civ: passing remark to the player (friendly)
  flirt: ['Hey there.', 'Nice jacket.', 'You from around here?', 'Buy me a drink sometime.', 'Looking good.'],
  // ---- civ (hothead): passing remark to the player (hostile)
  insult: ['What are you looking at?', 'Get a job.', 'Keep it moving.', 'Nice face. Shame about the rest.', 'Go back to the Narrows.'],
  // ---- civ: rescued by the player
  thanks: ['Thank you!', 'You saved me!', 'I owe you one.', 'I thought I was done for.', 'Bless you.'],
  // ---- civ: honked at while crossing
  horn: ['Alright, alright!', 'I\'m walking here!', 'Relax!', 'Lean on it a little more, why don\'t you.', 'Yeah, yeah, I heard you.'],
  // ---- civ (hothead): squaring up for a fist fight
  fight: ['You picked the wrong guy!', 'Come on then!', 'Big mistake!', 'You want some?', 'I\'ve been waiting all day for this.', 'Square up!'],

  // ---- driver: nearly hit or sideswiped
  nearmiss: ['Maniac!', 'Learn to drive!', 'Whoa!', 'Watch the road!', 'You trying to kill somebody?', 'Where\'d you get your license?', 'Pick a lane!', 'Eyes up, moron!'],
  // ---- driver: pulled out of their car
  jack: ['My car!', 'Take it! Just don\'t hurt me!', 'Hey! That\'s mine!', 'Are you serious?!', 'I\'m still paying that off!', 'Not the car, come on!', 'My phone\'s in there!'],
  // ---- driver (hothead): getting out to fight after a crash
  rage: ['Get out of the car! Get out!', 'You hit me! You hit me!', 'I\'m gonna break your face!', 'That\'s it. That is it.', 'You\'re paying for that!', 'Come here!'],
  // ---- driver: inspecting the damage after a crash
  crash: ['Look what you did!', 'That\'s a new bumper!', 'Are you blind?', 'I want your insurance. Now.', 'Unbelievable. Un-be-lievable.', 'You came out of nowhere!'],
  // ---- driver: stuck behind someone
  honk: ['Move it!', 'Green means go!', 'Today, pal!', 'Come on, come on!', 'Drive or park, pick one!'],

  // ---- gang (Hale crew): spotting the player
  hale: ['Saint sends his regards!', 'That\'s Cross! Get him!', 'Waste him!', 'You should\'ve stayed gone!', 'Nobody walks out on Saint!', 'Five years wasn\'t long enough, Cross!', 'Saint wants him breathing. Mostly.'],
  // ---- gang (Petrov\'s dock crew): spotting the player
  kozak: ['Wrong docks, friend!', 'Petrov wants his head!', 'Kill him!', 'You are far from home!', 'This pier has an owner!', 'Break his legs first!'],
  // ---- gang (street thugs): spotting the player
  thug: ['Run your pockets!', 'This is our block!', 'Get him!', 'Wrong street, tourist!', 'Nobody\'s coming to help you!'],
  // ---- gang: moving up while the others shoot
  gangCover: ['Cover me!', 'Keep him pinned!', 'I\'m moving, cover!', 'Keep his head down!', 'Going up! Shoot!'],
  // ---- gang: going around the side
  gangFlank: ['Go around! Go around!', 'Take the left side!', 'I\'ll get behind him!', 'Circle him!', 'Cut him off!'],
  // ---- gang: ducking down to reload
  gangReload: ['Reloading!', 'I\'m out! Loading!', 'Changing mags!', 'Hold on, I\'m dry!'],
  // ---- gang: wounded and pulling back
  gangHit: ['I\'m hit!', 'He got me!', 'I\'m bleeding here!', 'Ah! My arm!', 'Took one! Took one!'],
  // ---- gang: lost sight of the target
  gangLost: ['Where\'d he go?', 'I lost him!', 'Anybody see him?', 'He was right there!', 'He\'s gone quiet.'],
  // ---- gang: searching the area
  gangSearch: ['Check behind the cars.', 'Spread out. He\'s close.', 'Look everywhere.', 'He didn\'t just vanish.', 'Come on out, Cross...', 'You take that side.'],
  // ---- gang: found the target again
  gangFound: ['There he is!', 'Got him! Over here!', 'He\'s by the wall!', 'Found him!', 'Eyes on!'],
  // ---- gang: a friend just went down
  gangDown: ['Man down!', 'They got him!', 'We\'re losing guys!', 'He just dropped him!', 'That\'s another one down!'],
  // ---- gang: a grenade lands nearby
  gangGrenade: ['Grenade!', 'Move! Move!', 'Get clear!', 'Bomb!'],
  // ---- gang: last one left alive
  gangPanic: ['Screw this, I\'m out!', 'I\'m not dying for Saint!', 'He killed everybody!', 'Forget this!', 'They\'re all dead!'],
  // ---- gang: taunting from cover
  gangTaunt: ['Come out and play, Cross!', 'You can\'t hide all night!', 'Tired yet?', 'Is that all you got?', 'You\'re boxed in!'],
  // ---- gang: closing in for a brawl
  gangMelee: ['Let\'s dance.', 'Just you and me.', 'I\'m gonna enjoy this.', 'Swing, hero.', 'Stay still!'],

  // ---- cop: commands at gunpoint
  cop: ['PVPD! Freeze!', 'Hands where I can see them!', 'Drop it!', 'Suspect on foot!', 'Stop right there!', 'On the ground, now!', 'Police! Don\'t move!', 'Show me your hands!'],
  // ---- cop: first order to stop, before any chase
  copOrder: ['PVPD! Stop where you are!', 'You. Stay right there.', 'Don\'t make me chase you.', 'Turn around. Slowly.', 'Hands on your head!', 'Last warning!'],
  // ---- cop: sees a drawn gun with no crime yet
  copWeapon: ['Holster that weapon!', 'Sir! Put the gun away!', 'Weapon! He\'s got a weapon!', 'Put it down. Slowly.'],
  // ---- cop: suspect runs
  copChase: ['He\'s running!', 'Suspect fleeing on foot!', 'Stop! Police!', 'In pursuit, on foot!', 'Why do they always run?'],
  // ---- cop: tackling the suspect
  copTackle: ['Got you!', 'Stay down!', 'Stop resisting!', 'You\'re done!'],
  // ---- cop: opening fire
  copShoot: ['Shots fired! Shots fired!', 'Take him down!', 'Officer needs backup!', 'Suspect is armed!', 'Weapons free!', 'Put him down!'],
  // ---- cop: moving to cover
  copCover: ['Taking cover!', 'Get behind the unit!', 'Use the car!', 'Stay low!'],
  // ---- cop: lost the suspect, searching
  copSearch: ['Lost visual.', 'Fan out. Check the alleys.', 'He couldn\'t have gone far.', 'Sweep the block.', 'Anybody got eyes?'],
  // ---- cop: suspect spotted again
  copFound: ['Got eyes on him!', 'Suspect located!', 'There! Move in!', 'Visual! Visual!'],
  // ---- cop: an officer was killed
  copDown: ['Officer down! Officer down!', 'We need a medic here!', 'Ten-ninety-nine! Officer down!'],
  // ---- cop: confronting other armed criminals
  copGang: ['Drop the weapon!', 'PVPD! Put it down!', 'Guns down, all of you!', 'Get on the ground!'],
  // ---- cop (loudspeaker from a cruiser): ordering a driver to stop
  megaphone: ['Driver! Pull over now!', 'This is the PVPD. Stop your vehicle.', 'Kill the engine and step out!', 'Pull it over! You are only making this worse!', 'Stop the car!'],
  // ---- cop (helicopter loudspeaker)
  heli: ['Air One has a visual.', 'Suspect is heading into traffic.', 'Stay on him.', 'We see you. Give it up.'],
  // ---- medic: arriving at a casualty
  medic: ['Give us room!', 'Coming through!', 'Step back, please.', 'We\'ve got a pulse.', 'Let\'s get him on the board.'],

  // ---- mod shop (game/modshop.js): Sal, Narrows. Greeting as the car rolls onto the lift
  modGreetSal: ['Pull it on the lift. Mind the oil, it\'s older than you.', 'Welcome to Sal\'s. We don\'t ask where it came from. We ask for cash.', 'Another one? Park it. Don\'t touch the calendar.', 'Whatever your cousin did to this, I can undo. For a price.', 'If it\'s stolen, it\'s pre-owned. If it\'s hot, it\'s warm. Come in.', 'Easy on the throttle. The floor\'s paid for. The car isn\'t.'],
  // ---- mod shop: Dez, Torque & Temper, Ironside. Greeting
  modGreetTorque: ['Faster, louder or bulletproof? Pick two. Kidding. Pick all three.', 'Torque and Temper. We bring the torque, you bring the temper.', 'Lift\'s free. Opinions cost extra.', 'That engine\'s begging for help. I can hear it from here.', 'Roll it in slow. Last guy drove into the tyre rack. Twice.', 'We build cars for people who get shot at. Don\'t tell me which kind you are.'],
  // ---- mod shop: Marisol, Chrome Coast Customs, Azure Beach. Greeting
  modGreetChrome: ['Oh, honey. We can work with this. Probably.', 'Welcome to Chrome Coast. Shoes off the paint, please.', 'You want it to look expensive without being expensive. Cute.', 'Bring it under the lights. Every flaw is a business opportunity.', 'If nobody turns around when you drive past, we\'ve failed you.', 'We don\'t do subtle. We do noticed.'],
  // ---- mod shop: the car arrives badly damaged
  modGreetWreck: ['What did you hit? Was it a building? It was a building.', 'I\'ve seen tidier car crushers.', 'Did you drive here, or did it fall here?', 'This isn\'t a car. It\'s a confession.', 'Repair first. Then pretty. Then we pray.'],
  // ---- mod shop: any purchase
  modBuy: ['Sold. It\'s already better than when you came in.', 'Done. Try not to scratch it on the way out.', 'Good choice. Your bank disagrees, but your bank doesn\'t drive.', 'Fitted, tightened and only slightly overpriced.', 'Receipt\'s in the glovebox. Don\'t let the cops read it.'],
  // ---- mod shop: paint
  modBuyPaint: ['Fresh coat. Smells like money and solvent.', 'New colour, new you. Same rap sheet.', 'Give it an hour before you drag anybody across the bonnet.', 'Nobody will recognise it. Nobody will forget it, either.'],
  // ---- mod shop: engine, gearbox, brakes, suspension, turbo
  modBuyPerf: ['Now it pulls like it owes somebody money.', 'More horsepower than sense. My favourite combination.', 'Feel that? That\'s the warranty leaving.', 'Don\'t redline it in here. My ears have feelings.', 'She\'ll do zero to arrested in under five.'],
  // ---- mod shop: armour plating, bulletproof tyres
  modBuyArmour: ['Plated. Bullets still hurt your feelings, just not your doors.', 'You\'re going to get shot at, aren\'t you. Don\'t answer that.', 'Heavier, tougher and twice as rude in a fender bender.', 'It\'s not paranoia if they\'re actually shooting.'],
  // ---- mod shop: neon underglow
  modBuyNeon: ['Neon. Because sneaking around was never your thing.', 'Lights up like a pinball machine. Cops love pinball.', 'Underglow. For when the whole block needs to know you\'re here.'],
  // ---- mod shop: rims and tyres
  modBuyWheels: ['New shoes. Try not to kerb them in the first five minutes.', 'Those rims cost more than my first apartment.', 'Balanced, torqued, gorgeous. The wheels, not me. Well.'],
  // ---- mod shop: body kit, spoiler, bonnet, cage
  modBuyBody: ['That wing isn\'t for downforce. It\'s for attitude.', 'Looks fast standing still. Which is where traffic will keep it.', 'Bolted on proper. It won\'t fly off unless you do.'],
  // ---- mod shop: repair
  modRepair: ['Good as new. Well. Good as previously owned.', 'Hammered out, filled, painted. Never happened.', 'Fixed. Please stop hitting things with it.'],
  // ---- mod shop: wash
  modWash: ['Washed. There was a whole ecosystem in those wheel arches.', 'Clean. I won\'t ask what was on the back seat.', 'Shines again. Fingerprints removed, free of charge.'],
  // ---- mod shop: can't afford it
  modBroke: ['That\'s more money than you\'ve got, friend.', 'Cash first, chrome second. That\'s the rule.', 'I love your ambition. I don\'t love your wallet.', 'Come back when you\'ve robbed something bigger.', 'We take cash, cash or cash. You have none of those.'],
  // ---- mod shop: idle chat while you browse
  modIdle: ['Take your time. I bill by the hour anyway.', 'Spin it around, look at it. It\'s not getting any cheaper.', 'Trust me on the tyres. Everybody skips the tyres.', 'Most people regret the paint. Nobody regrets the brakes.', 'Just looking? The coffee\'s two bucks.', 'Go on, get the turbo. Live a little.'],
  // ---- mod shop: leaving without buying anything
  modLeave: ['Window shopping. Classic. Mind the door.', 'Come back when you\'ve made up your mind. Or your money.', 'Nothing? Okay. The car will remember this.'],
  // ---- mod shop: leaving after spending
  modLeaveSpent: ['Pleasure doing business. Drive it like you paid for it.', 'Go show it off. Then bring it back when you wreck it.', 'Don\'t be a stranger. Be a repeat customer.', 'Out you go. Try not to make the news.'],
  // ---- mod shop: a respray just shook off the police
  modHot: ['New colour, new plates, nobody saw nothing.', 'Cops are looking for a different car now. This one\'s never been bad.', 'There. You\'re a stranger again.'],
  // ---- mod shop: turning away a police car at the door
  modNoCop: ['Not a cop car. Get that thing off my driveway.', 'We don\'t do fleet work. We especially don\'t do their fleet.', 'Bring me a cruiser again and I call your mother.'],
  // ---- civ: remarks at a flashy modded car (neon, chrome, liveries, wings, rims)
  carFlashy: ['Nice ride. Did you pay for it, or did it pay for you?', 'Somebody\'s compensating.', 'Okay, that\'s actually clean.', 'Look at this guy. Look at him.', 'Is that a car or a cry for help?', 'Who let the music video out?'],
  // ---- civ: neon underglow at night
  carNeon: ['Is that car... glowing?', 'Turn it down, it\'s a school night.', 'Underglow? In this economy?', 'My eyes. My actual eyes.', 'Great. A lava lamp with wheels.', 'That\'s not subtle. That\'s a lighthouse.'],
  // ---- civ: chrome paint
  carChrome: ['That thing is blinding me!', 'Somebody wrapped a car in a mirror.', 'I can see my whole face in that. I hate it.', 'You could signal ships with that paint.'],
  // ---- civ: slammed suspension
  carLow: ['How do you even get over a speed bump?', 'That\'s low. Like, ankle low.', 'Careful, you\'ll scrape the kerb off.', 'Lowered it so far it\'s practically walking.'],
  // ---- civ: a cheap car wearing expensive mods
  carRice: ['All that money on that car? Respect. Confusion, but respect.', 'Big wing, small engine. Classic.', 'That spoiler is doing a lot of work.', 'Is the wing load-bearing?'],

  // ---- clerk: a customer walks in
  clerkGreet: ['Hey. Let me know if you need anything.', 'Morning.', 'Welcome in.', 'How you doing today?', 'Find everything okay?', 'Be right with you.'],
  // ---- clerk: after a sale
  clerkThanks: ['Thanks. Come again.', 'Have a good one.', 'Take care now.', 'Receipt\'s in the bag.', 'Appreciate it.'],
  // ---- clerk: a gun in their face
  clerkHoldup: ['Whoa, whoa! Okay! Okay!', 'Don\'t shoot! I\'ll do it!', 'Easy! I got a family!', 'Please, man, take it easy!', 'Alright, alright, just stay calm!', 'It\'s not my money! Take it!'],
  // ---- clerk (nervous): fumbling the register
  clerkStall: ['The drawer\'s stuck! I swear it\'s stuck!', 'I\'m going, I\'m going! My hands are shaking!', 'Hang on, it needs the manager key!', 'It won\'t open! Give me a second!'],
  // ---- clerk: handing it over
  clerkComply: ['Here! Take it! Take all of it!', 'That\'s everything in the drawer!', 'It\'s all there, I swear!', 'Take it and go. Please.', 'Okay! I\'m opening it!'],
  // ---- clerk: gives up the safe or alarm code
  clerkCodeKnow: ['Okay, okay! I know it. Don\'t hurt me.', 'Fine! I\'ll write it down for you!', 'The code? Yeah. Yeah, I know it.'],
  // ---- clerk: only the manager knows the code
  clerkCodeManager: ['I don\'t know the code! Only the manager has it!', 'They don\'t trust me with the safe, man!', 'Ask the manager! He\'s in the back!'],
  // ---- clerk: the code is written down somewhere
  clerkCodeNote: ['The manager keeps it on a sticky note. In the office!', 'There\'s a note in the office. I\'ve seen it!'],
  // ---- clerk: nobody can open the safe
  clerkCodeNone: ['Nobody here can open it! It\'s on a timer!', 'It\'s a time lock, man! Nobody can open it!'],
  // ---- clerk (sly): after pressing the panic button
  clerkPanic: ['They\'re already on their way, you know.', 'You hear that? That\'s your ride.', 'Cops\'ll be here any minute, pal.'],
  // ---- clerk (hero): pulls a gun from under the counter
  clerkHero: ['Not today!', 'Get out of my store!', 'You picked the wrong store, pal!', 'I\'ve been robbed four times. Not five!'],
  // ---- clerk: someone wanders into the back during business hours
  clerkTrespass: ['Hey! Staff only back there!', 'You can\'t go back there, sir.', 'Employees only! Out!', 'Hey! I\'m calling somebody!'],
  // ---- clerk: the robber came back without a mask
  clerkRecognise: ['It\'s him! He robbed us!', 'Oh no. Not you again.', 'I know that face! Somebody call the cops!'],
  // ---- clerk: a masked man walks in
  clerkMasked: ['Uh... can I help you?', 'Whoa. Nice mask. Real nice.', 'Please tell me that\'s for a costume party.'],
  // ---- guard: the robbery starts
  guardAlert: ['Security! Drop it!', 'Put the gun down! Now!', 'Don\'t even think about it!', 'Freeze! Hands up!'],
  // ---- guard: surrenders at gunpoint
  guardGiveUp: ['Okay! I\'m out! I\'m out!', 'I don\'t get paid enough for this!', 'Gun\'s down! Gun\'s down!'],
  // ---- guard: keeping an eye on an armed customer
  guardWatch: ['Keep your hands where I can see them.', 'Browsing\'s fine. Touching is not.', 'Have a nice day, sir.'],
  // ---- customer: the hold-up starts
  custScream: ['Oh my god!', 'He\'s got a gun!', 'Don\'t shoot!', 'Everybody down!', 'Get out, get out!'],
  // ---- customer (nosy): filming the robbery
  custFilm: ['I\'m filming this!', 'This is going online, buddy.', 'Say cheese.', 'You\'re gonna be famous, man.'],
  // ---- customer: browsing the shelves
  custBrowse: ['Do they have the big bag?', 'This used to be cheaper.', 'Where do they keep the batteries?', 'Huh. Pretty good price.', 'They moved everything again.'],
  // ---- manager: when the hold-up reaches the office
  mgrCode: ['Fine. Here\'s the combination. Just go.', 'You want the safe? Okay. Okay. I\'ll give you the code.'],
  // ---- manager: won't give up the safe
  mgrRefuse: ['Over my dead body.', 'You\'re not getting the code.', 'Insurance pays for the register. Not the safe.'],
  // ---- cop: answering a shop alarm
  copShop: ['PVPD! Come out with your hands up!', 'We got an alarm at this address!', 'Police! Nobody move!', 'Check the back! Check the back!'],
  // ---- cop: recognises the player from the tape
  copRecognise: ['Hey! That\'s the guy from the tape!', 'Suspect matches the description!', 'That\'s him! From the robbery!'],
  // ---- vincent: shouting during a hold-up
  robShout: ['Open the register! Now!', 'Hands where I can see them!', 'Nobody move!', 'Don\'t make me ask twice!', 'Everybody on the floor!', 'Move it! Now!'],

  // ================================================================ venues (venues.js)
  // ---- restaurant: the host at the door
  restaurantHost: ['Table for one? We have a lovely one by the bathroom.', 'Right this way. Mind the busboy, he bites.', 'Reservation? No? Then it\'s your lucky night.', 'Sit anywhere the floor isn\'t sticky.'],
  // ---- restaurant: the waiter at your table
  restaurantWaiter: ['Kitchen says ten minutes. Kitchen lies.', 'Can I start you with something you can\'t pronounce?', 'Excellent choice. The other one would\'ve killed you.', 'Careful, the plate\'s hot. Everything here is hot.', 'Anything else, or are you just going to stare at me?', 'Chef says thank you. Chef has never said thank you.'],
  // ---- restaurant: diners at their tables
  restaurantDiner: ['They put cilantro in it. On purpose.', 'This is the third time this week. I have a problem.', 'Don\'t look now, that\'s the councilman. With his "niece".', 'If you finish your fries I\'m taking it personally.', 'The good booth was taken. My evening is ruined.', 'Split it? We\'re not splitting it.'],
  // ---- restaurant: the cooks on the line
  kitchenCook: ['Behind! Behind!', 'Two burgers, one pho, a miracle on table six!', 'Who touched my knife?', 'Hands! I need hands!', 'If that ticket\'s wrong, I quit. Again.', 'Corner! Hot pan coming through!'],

  // ---- bookshop: the clerk
  bookshopStaff: ['If you crease a spine, you buy the book.', 'True crime is in the back. Next to the exit, appropriately.', 'We don\'t have it, but we have something sadder.', 'The reading nook is for reading. Mostly.'],
  // ---- bookshop: browsers and readers
  bookshopPatron: ['Shh.', 'Spoiler: the butler was a cop.', 'I just come here for the chair.', 'This one\'s eight hundred pages about a boat. I\'m in.', 'Do they shelve these alphabetically or by vibes?'],

  // ---- florist
  floristStaff: ['Who are we apologising to today?', 'Roses say sorry. Lilies say sorry for your loss. Choose carefully.', 'Don\'t touch the orchids. They know.', 'Funeral or first date? The wrapping is different.'],

  // ---- gym: the trainer at the desk
  gymTrainer: ['First time? Don\'t drop anything on your face.', 'Wipe the bench when you\'re done. We have standards.', 'Day pass is fifteen. Regret is free.', 'Breathe out on the push. You\'re not a balloon.', 'Squat rack is for squats. Not for curls. Not for phone calls.'],
  // ---- gym: people working out
  gymGoer: ['One more. One more. Okay, three more.', 'Is anyone using this? I\'m using it.', 'Leg day. Pray for me.', 'You spotting me or just standing there?', 'My protein shake has a better personality than my ex.', 'Do you even— never mind.'],

  // ---- arcade: the kid at the prize counter
  arcadeStaff: ['Tokens are one for one. The claw machine is rigged. I didn\'t say that.', 'Six hundred tickets gets you the octopus. Nobody\'s ever got the octopus.', 'High score on Neon Run is some guy called "ASS". Every arcade has one.', 'No refunds on regret.'],
  // ---- arcade: players at the cabinets
  arcadePlayer: ['Lag! That was lag!', 'Watch this. Watch. Okay don\'t watch.', 'I\'ve put my rent in this machine.', 'Who taught you to play like that?', 'Player two has entered the game. Player two is going home crying.'],

  // ---- nail salon
  salonTech: ['Relax your hand. It\'s not a gun.', 'Who did your nails last time? I want a name.', 'Pick a colour. Not that one. Never that one.', 'You chew them. I can tell. We don\'t judge. We do judge.'],
  salonClient: ['My sister-in-law is getting married again. Third time. Same dress.', 'I said almond shape. Does this look like an almond?', 'Don\'t tell my husband I come here.', 'Ten more minutes and I\'m a new woman.'],

  // ---- offices: reception and the people at the desks
  officeReception: ['Do you have an appointment? Nobody has an appointment.', 'Take a number. The machine is broken, so just remember one.', 'He\'s in a meeting. He\'s always in a meeting.', 'Sign in, please. Legibly. Lie if you have to.'],
  officeWorker: ['Per my last email.', 'Who took my stapler? This is a crime scene.', 'Circle back? We\'ve circled so much I\'m dizzy.', 'Printer\'s jammed. Printer\'s always jammed.', 'Is it Friday yet? It feels like it should be Friday.'],

  // ---- check cashing
  cashingTeller: ['Next. Slide it under the glass.', 'ID first. Real ID.', 'We charge fourteen percent. You\'re welcome.', 'Don\'t lean on the glass. It\'s bulletproof, not you-proof.'],

  // ---- bank: tellers, the banker, customers
  bankTeller: ['Welcome to the Bank of Valencia. Our rates are criminal.', 'Next customer, please.', 'I\'ll need two forms of ID and your patience.', 'Would you like to hear about our savings account? Nobody ever does.'],
  bankManager: ['Okay! Okay! The keycard, it\'s on my lanyard!', 'The code changes every day. Today it\'s on my desk. Don\'t tell head office.', 'Please. I have three weeks to my pension.', 'Take the card. Take the code. Leave me the dignity.'],
  bankCustomer: ['This line hasn\'t moved since Tuesday.', 'Who still uses a bank? Me, apparently.', 'They charged me a fee for asking about fees.', 'I just want to deposit a cheque. Is that so much to ask?'],

  // ---- hotel
  hotelDesk: ['Welcome to the hotel. Check-in is at three. It\'s always three somewhere.', 'Elevators are for guests. Are you a guest? You could be a guest.', 'Your key card. Don\'t keep it next to your phone, it forgets who you are.', 'Room service until midnight. After midnight, it\'s me with a vending machine.'],
  hotelGuest: ['The minibar wants eleven dollars for peanuts.', 'Our room has a view of another room.', 'Is that a bloodstain or the carpet pattern?', 'We\'re here for the conference. Which one? Doesn\'t matter.'],
  hotelKnock: ['Do not disturb! It says it on the door!', 'If that\'s housekeeping, come back never.', 'Wrong room, buddy.', 'Is that the pizza? Tell me that\'s the pizza.', 'We\'re not here. Nobody is here.'],

  // ---- office tower security
  towerSecurity: ['Badge, please. No badge, no elevator.', 'Who are you here to see? First and last name.', 'The turnstiles are not decorative, sir.', 'Sign the book. Your real name. I said your real name.', 'Hey! Get back here! Over the barrier is still trespassing!'],

  // ---- cinema
  cinemaStaff: ['Large popcorn is a medium with confidence.', 'Screen one. Phones off, or I come in with a flashlight.', 'No outside food. Or inside food that came from outside.', 'Ticket? Ticket. Enjoy the film. I didn\'t.'],
  cinemaPatron: ['Shh!', 'He\'s been in the rain for ninety minutes.', 'Can you move your head? Thanks.', 'I think she\'s the killer. I think everyone\'s the killer.'],

  // ---- nightclubs: the bouncer at the door
  bouncerCheck: ['Not dressed like that.', 'Name? You\'re not on the list. Nobody\'s on the list.', 'It\'s a cover tonight. Or a better jacket.', 'Shoes. Look at your shoes. Now look at me.'],
  bouncerOk: ['Go on in.', 'Enjoy your night. Don\'t make me enjoy mine.', 'You\'re good. Keep it that way.', 'In you go. Bar\'s on the left, trouble\'s on the right.'],
  bouncerRefuse: ['Not tonight.', 'Walk away, friend.', 'Line\'s closed. For you, it\'s always closed.', 'Back of the line. Back of the block, actually.'],
  bouncerIdle: ['Keep the line straight.', 'Phones away when you get to the door.', 'Twenty minutes. Maybe forty. Maybe never.', 'No, I don\'t know who\'s playing. Loud people.'],
  // ---- nightclubs: the queue outside
  clubQueue: ['We\'ve been out here an hour.', 'I know the DJ. Like, I know OF him.', 'If we don\'t get in, we\'re going to Lotus.', 'My feet died twenty minutes ago.', 'Is that guy skipping the line? Who is he?'],
  // ---- nightclubs: inside
  clubBartender: ['What are we drinking?', 'Shout it. I can\'t hear a thing.', 'House cocktail glows in the dark. So will you.', 'Card or cash? Cash. Good answer.', 'Tip jar\'s hungry.'],
  clubPatron: ['This track goes so hard.', 'Is that guy a cop? He\'s dancing like a cop.', 'I lost my friends. I lost my shoe.', 'One more drink and I\'m calling my ex.', 'VIP is where they keep the boring rich people.'],
  clubDancer: ['Woo!', 'Don\'t stop!', 'Who is this DJ? I need to know.', 'Move with it! Move!', 'I\'m not drunk, I\'m interpreting.'],
  clubDJ: ['Port Valencia, make some noise!', 'This one\'s for the night shift!', 'Hands up if you\'re still standing!', 'Last call is a lie, we play till four!'],
  vipBouncer: ['VIP. You\'re not it.', 'Bottle service or bye.', 'Rope stays up unless I say so.', 'Enjoy the VIP, Mr. Big Shot.'],

  // ================================================================ homes and other buildings (buildings.js)
  // ---- through a door you knocked on
  doorAnswer: ['We don\'t want any!', 'Who is it? ...Hello?', 'If you\'re selling something, I have a dog.', 'Not now, I\'m in the bath!', 'Go away, Kevin.', 'Is that the plumber? You\'re three days late.', 'Mom! Somebody\'s at the door! ...MOM!'],
  // ---- residents: woken up, catching you in their home, and with a gun on them
  residentWake: ['Hnnh? Who\'s there?', 'Honey, did you hear that?', 'Is somebody in the kitchen?', 'Whoever you are, I have a bat! I don\'t have a bat!'],
  residentConfront: ['Who are you?! Get out of my house!', 'I\'m calling the police! I\'m calling them right now!', 'That\'s my TV! Put down my TV!', 'Get out! GET OUT!', 'Hello, 911? There\'s a man in my living room!'],
  residentCower: ['Take it! Take whatever you want!', 'Please, my kids are asleep upstairs.', 'Okay, okay. I didn\'t see your face.', 'The good stuff is in the bedroom. Just go.'],
  // ---- the warehouse night guard
  warehouseGuard: ['Hey! Who\'s in here?', 'Base, I\'ve got an intruder in bay two!', 'Freeze! Private property!', 'Nobody gets paid enough for this.'],
  // ---- the church: the priest, the confessional, the poor box
  churchPriest: ['Welcome, my son. Mind the third pew, it wobbles.', 'Light a candle. It helps more than you\'d think.', 'The confessional is open. I have the whole afternoon.', 'We\'re fixing the roof. Donations are welcome. So is a ladder.'],
  confessor: ['Three Hail Marys and stop parking in the hydrant zone.', 'Son, I have heard worse. Not much worse.', 'God forgives. The PVPD is still thinking about it.', 'Go in peace. And maybe go somewhere else for a while.'],
  churchTheft: ['That is the poor box. You are robbing the poor box.', 'I will pray for you. Loudly.', 'Put it back and we\'ll say no more about it. ...No? Fine.'],
  // ---- the fire station
  firefighter: ['You lost? Station\'s not a museum, pal.', 'Coffee\'s fresh. Don\'t touch the chief\'s mug.', 'That axe is for doors. Mostly.', 'If the bell rings, get out of the way.'],

  // ---- car dealer
  dealerSales: ['She runs like a dream. A dream with a check-engine light.', 'Low mileage. The odometer swears.', 'I\'ll throw in the floor mats. Some of them.', 'Congratulations. You\'ve made a decision.'],
};
Object.assign(BARKS, LIFE_BARKS); // street-life categories (pedtalk.js); recorded the same way
const KIND_BY_DISTRICT = { CROWN: ['suit', 'suit', 'civ', 'suit', 'civ'], MIDTOWN: ['civ', 'civ', 'suit', 'civ', 'poor'], AZURE: ['beach', 'club', 'civ', 'beach', 'club'], NARROWS: ['poor', 'poor', 'civ', 'poor', 'worker'], IRONSIDE: ['worker', 'worker', 'poor', 'civ'], DOCKS: ['worker', 'worker', 'worker'], VISTA: ['civ', 'suit', 'civ', 'beach'], EASTBROOK: ['civ', 'civ', 'poor', 'worker'], AIRPORT: ['civ', 'suit', 'civ'] };
const HOLD = { pistol: 14, smg: 12, shotgun: 8, rifle: 22 }; // preferred fighting distance by weapon
const CALM = { walk: 1, idle: 1, group: 1, wait: 1, sit: 1, gawk: 1, act: 1 };
// a witness on the phone: the gun lines only when there was a gun (the rest of callCops fits anything)
const GUN_CALL = { shooting: 1, gunfire: 1, brandish: 1, robbery: 1, shootCop: 1, murder: 1, explosion: 1, killCop: 1 };
const CALL_PLAIN = ['I need the police. Right now.', 'Send somebody! He\'s still here!', 'I\'m looking right at him. Hurry.'];
const LEGACY_CIV = { civ: 1, suit: 1, poor: 1, worker: 1, beach: 1, club: 1 };
const BIG_HOLD = { cart: 1, sign: 1, guitar: 1, rod: 1, surfboard: 1, broom: 1, rake: 1, suitcase: 1 };
// people who square up when shoved, and (in gang turf) sometimes carry something under the jacket
export const TOUGH = { corner: 1, punk: 1, docker: 1, sailor: 1, trucker: 1, mechanic: 1, construction: 1, gymbro: 1, bouncer: 1, laborer: 1, chef: 1 };
const TURF = { NARROWS: 1, IRONSIDE: 1, DOCKS: 1, EASTBROOK: 1 };

// 'crouch' / 'crouchAim' come from the character system; fall back to poses that already exist when they are missing
let _cr = null;
function crouch() {
  if (_cr) return _cr;
  let hide = false, aim = false;
  try { const c = new Character(randomLook()); c.anim = 'crouch'; c.animate(0.016); hide = c.tgt[0] < 0.86; c.anim = 'crouchAim'; c.animate(0.016); aim = c.tgt[0] < 0.86; } catch (e) { /* keep fallbacks */ }
  _cr = { hide: hide ? 'crouch' : 'kneel', aim: aim ? 'crouchAim' : 'aim', aimOk: aim };
  return _cr;
}

// ---------------------------------------------------------------- sight and cover
// Can a shooter at (ox,oy,oz) see target t? Walls, vehicles and big street furniture next to the target all block.
// Returns 1 for a clear view, 0.5 when only head and shoulders show over something low, 0 when hidden.
function sightLine(ox, oy, oz, t, ty, tv) {
  if (!G.col.lineOfSight(ox, oy, oz, t.x, ty, t.z)) return false;
  const dx = t.x - ox, dy = ty - oy, dz = t.z - oz, L = Math.hypot(dx, dy, dz) || 1, ux = dx / L, uy = dy / L, uz = dz / L;
  if (L > 0.8 && G.vehicles.raycast(ox, oy, oz, ux, uy, uz, L - 0.4, tv)) return false;
  const PL = G.props.near(t.x, t.z, 2.4, _props2);
  for (let i = 0; i < PL.length; i++) {
    const q = PL[i], h = PROP_COVER_H[q.type]; if (!h) continue; const r = q.def.r * q.scale; if (r < 0.5) continue;
    const tt = rayCylinder(ox, oy, oz, ux, uy, uz, q.x, q.z, r, q.y, q.y + h); if (tt >= 0 && tt < L - 0.3) return false;
  }
  return true;
}
export function canSee(ox, oy, oz, t) {
  if (G.combat && G.combat.smokeBlocks && G.combat.smokeBlocks(ox, oz, t.x, t.z)) return 0; // combat.js: smoke grenades
  const tv = t.inVehicle ? t.vehicle : (t.vehicle || null);
  if (tv) return sightLine(ox, oy, oz, t, t.y + 1.0, tv) ? 1 : 0;
  if (sightLine(ox, oy, oz, t, t.y + (t.low ? 0.8 : 1.25), null)) return 1;
  return sightLine(ox, oy, oz, t, t.y + (t.low ? (t.aimY ? 1.2 : 1.0) : 1.62), null) ? 0.5 : 0;
}
const _opt = {};
// Best place to hide from a threat at (tx,tz). Returns {x,z (tuck spot), px,pz (firing spot), low, h, kind, ref} or null.
// o: r (search radius), minD/maxD/prefD (distance to threat), ar/ax/az (stay near an anchor), fx/fz/side (flank scoring),
//    away + curD (falling back), bias (preferred vehicle), skip (vehicle to ignore), los (firing spot must see the threat), bad (spot to avoid),
//    fn {nx,nz} (the normal of the cover the threat is behind: only spots off its front, for flanking)
export function findCover(p, tx, tz, ty, o) {
  let best = null, bs = -1e9;
  const y = p.y;
  const score = (x, z, bonus) => {
    const dT = Math.hypot(x - tx, z - tz); if (dT < o.minD || dT > o.maxD) return -1e9;
    const dP = Math.hypot(x - p.x, z - p.z); if (dP > o.r) return -1e9;
    if (o.ar && Math.hypot(x - o.ax, z - o.az) > o.ar) return -1e9;
    if (o.bad && Math.hypot(x - o.bad.x, z - o.bad.z) < 1.6) return -1e9;
    if (o.fn) { const qx = x - tx, qz = z - tz, ql = Math.hypot(qx, qz) || 1; if ((qx * o.fn.nx + qz * o.fn.nz) / ql < -0.2) return -1e9; } // flanking: far enough round that his cover no longer shields him (player.js coverShields)
    let s = bonus - dP - Math.abs(dT - o.prefD) * 0.4;
    if (o.fx !== undefined) { const ux = (x - tx) / dT, uz = (z - tz) / dT; s += (ux * -o.fz + uz * o.fx) * o.side * 13; }
    if (o.away) s += (dT - o.curD) * 0.8;
    return s;
  };
  const ok = (x, z) => !G.col.pointBlocked(x, z, 0.28, y + 0.3, y + 1.6) && Math.abs(M.groundHeight(x, z, y) - y) < 0.9 && !G.peds._claimed(x, z, p);
  const take = (s, x, z, px, pz, low, h, kind, ref) => { bs = s; best = best || {}; best.x = x; best.z = z; best.px = px; best.pz = pz; best.low = low; best.h = h; best.kind = kind; best.ref = ref; };
  // ---- vehicles: crouch on the far side, stand to fire over low ones, lean round the end of tall ones
  const VL = G.vehicles.list, R2 = (o.r + 6) * (o.r + 6);
  for (let i = 0; i < VL.length; i++) {
    const v = VL[i]; if (v === o.skip || v.s.kind === 'bike' || v.burning > 0 || v.speed > 1.5 || v.inWater || v.removed) continue;
    const dx = v.x - p.x, dz = v.z - p.z; if (dx * dx + dz * dz > R2 || Math.abs(v.y - y) > 1.2) continue;
    const c = Math.cos(v.yaw), s = Math.sin(v.yaw); // left = (c,-s), forward = (s,c)
    const ex = tx - v.x, ez = tz - v.z, lf = ex * s + ez * c, ll = ex * c - ez * s;
    const tall = v.s.H > 1.5, bonus = (o.bias === v ? 7 : 0) + (tall ? 2 : 3);
    const side = ll >= 0 ? -1 : 1, end = lf >= 0 ? -1 : 1;
    for (let k = 0; k < 4; k++) {
      let lx, lz, plx, plz;
      if (k < 2) { // along the far side
        if (Math.abs(ll) < 1.0) continue;
        const e = k === 0 ? 1 : -1; lx = side * (v.hw + 0.5); lz = e * (tall ? v.hl - 0.45 : v.hl * 0.55); plx = lx; plz = tall ? e * (v.hl + 0.75) : lz;
      } else { // behind the far end
        if (Math.abs(lf) < 1.0) continue;
        const e = k === 2 ? 1 : -1; lz = end * (v.hl + 0.55); lx = e * v.hw * 0.5; plz = lz; plx = tall ? e * (v.hw + 0.75) : lx;
      }
      const x = v.x + lx * c + lz * s, z = v.z - lx * s + lz * c;
      const sc = score(x, z, bonus); if (sc <= bs) continue;
      if (!ok(x, z)) continue;
      const px = v.x + plx * c + plz * s, pz = v.z - plx * s + plz * c;
      // the body must sit between the threat and the tuck spot
      const hx = x - tx, hy = (y + 0.8) - (ty + 1.3), hz = z - tz, L = Math.hypot(hx, hy, hz) || 1;
      if (G.vehicles.raycast(tx, ty + 1.3, tz, hx / L, hy / L, hz / L, L - 0.25, o.skip) !== v) continue;
      if (tall && G.col.pointBlocked(px, pz, 0.28, y + 0.3, y + 1.6)) continue;
      if (o.los && !G.col.lineOfSight(px, y + 1.6, pz, tx, ty + 1.2, tz)) continue;
      take(sc, x, z, px, pz, !tall, v.s.H, 'veh', v); best.vx = v.x; best.vz = v.z;
    }
  }
  // ---- street furniture
  const PL = G.props.near(p.x, p.z, o.r, _props);
  for (let i = 0; i < PL.length; i++) {
    const q = PL[i], h = PROP_COVER_H[q.type]; if (!h) continue;
    const rr = Math.max(0.3, q.def.r * q.scale), dx = q.x - tx, dz = q.z - tz, d = Math.hypot(dx, dz) || 1, ux = dx / d, uz = dz / d;
    const x = q.x + ux * (rr + 0.45), z = q.z + uz * (rr + 0.45);
    const sc = score(x, z, rr > 0.8 ? 2.5 : rr > 0.5 ? 1 : -3); if (sc <= bs) continue;
    if (!ok(x, z)) continue;
    const low = h < 1.4; let px = x, pz = z;
    if (!low) { const sg = ((p.id + i) & 1) ? 1 : -1; px = x - uz * sg * (rr + 0.55); pz = z + ux * sg * (rr + 0.55); if (G.col.pointBlocked(px, pz, 0.28, y + 0.3, y + 1.6)) continue; }
    if (o.los && !G.col.lineOfSight(px, y + 1.6, pz, tx, ty + 1.2, tz)) continue;
    take(sc, x, z, px, pz, low, h, 'prop', q);
  }
  // ---- walls: tuck beside a corner and lean out, or crouch behind anything waist-high
  const BL = G.col.query(p.x - o.r, p.z - o.r, p.x + o.r, p.z + o.r, _boxes);
  for (let i = 0; i < BL.length; i++) {
    const b = BL[i]; if (b.y0 > y + 0.9 || b.y1 < y + 0.75) continue;
    const lowBox = b.y1 < y + 1.35;
    for (let k = 0; k < 4; k++) {
      const sx = k & 1 ? 1 : -1, sz = k & 2 ? 1 : -1, cx = sx > 0 ? b.x1 : b.x0, cz = sz > 0 ? b.z1 : b.z0;
      if (Math.abs(cx - p.x) > o.r || Math.abs(cz - p.z) > o.r) continue;
      const kx = cx + sx * 0.55, kz = cz + sz * 0.55; // the spot just off the corner
      for (let m = 0; m < 2; m++) {
        if (m === 0 ? b.x1 - b.x0 < 1.3 : b.z1 - b.z0 < 1.3) continue;
        const hx = m === 0 ? cx - sx * 0.8 : cx + sx * 0.5, hz = m === 0 ? cz + sz * 0.5 : cz - sz * 0.8;
        const sc = score(hx, hz, lowBox ? 2.5 : 3.5); if (sc <= bs) continue;
        if (!ok(hx, hz)) continue;
        if (lowBox) {
          if (G.col.lineOfSight(hx, y + 0.75, hz, tx, ty + 1.0, tz)) continue;        // crouching must hide us
          if (!G.col.lineOfSight(hx, y + 1.6, hz, tx, ty + 1.2, tz)) continue;        // standing must clear it
          take(sc, hx, hz, hx, hz, true, b.y1 - y, 'wall', b);
        } else {
          if (G.col.pointBlocked(kx, kz, 0.28, y + 0.3, y + 1.6)) continue;
          if (G.col.lineOfSight(hx, y + 1.45, hz, tx, ty + 1.2, tz)) continue;         // tucked in: hidden
          if (!G.col.lineOfSight(kx, y + 1.45, kz, tx, ty + 1.2, tz)) continue;        // leaning out: can fire
          take(sc, hx, hz, kx, kz, false, 3, 'wall', b);
        }
      }
    }
  }
  return best;
}

const byPlayerHit = (from) => from === G.player || from === 'player';
let PID = 1;
export class Ped {
  constructor(opts = {}) {
    this.id = PID++;
    this.kind = opts.kind || 'civ';
    // who they are: an archetype (pedtypes.js) for civilians, unless the caller dressed them
    let arch = opts.arch ? (typeof opts.arch === 'string' ? ARCH[opts.arch] : opts.arch) : null, legacy = false;
    if (!arch && !opts.look && !opts.noArch && (opts.role || 'civ') === 'civ' && LEGACY_CIV[this.kind]) { const d = M.districtAt(opts.x || 0, opts.z || 0); arch = legacyArch(this.kind, d ? d.id : 'MIDTOWN', G.sky ? G.sky.hour : 12); legacy = !!arch; }
    let look = opts.look; if (!look) { look = randomLook(arch ? arch.base : this.kind); if (arch) archLook(arch, look); }
    this.arch = arch; this.ch = new Character(look);
    this.x = opts.x || 0; this.z = opts.z || 0; this.y = opts.y ?? M.groundHeight(this.x, this.z); this.yaw = opts.yaw ?? rand(0, TAU);
    this.vx = 0; this.vz = 0; this.vy = 0; this.air = false;
    this.role = opts.role || 'civ'; this.faction = opts.faction || 'civ';
    this.health = opts.health ?? (this.role === 'civ' ? 60 : 100); this.maxHealth = this.health; this.armor = opts.armor || 0;
    this.dead = false; this.deadT = 0; this.radius = 0.33;
    this.state = opts.state || 'walk'; this.stateT = 0; this.idleAnim = opts.anim || null;
    this.weapon = opts.weapon || 'fists'; this.accuracy = opts.accuracy ?? 0.45; this.aggression = opts.aggression ?? Math.random() * 0.5; this.courage = opts.courage ?? Math.random();
    this.hostile = !!opts.hostile; this.target = null; this.alertRange = opts.alertRange ?? 26; this.guard = !!opts.guard; this.post = null;
    this.persist = !!opts.persist; this.name = opts.name || null; this.invincible = !!opts.invincible; this.cash = opts.cash ?? (this.role === 'civ' ? randInt(8, 70) : randInt(40, 160));
    this.vehicle = null; this.seat = 0; this.hidden = false;
    this.walkSpeed = rand(1.25, 1.75); this.runSpeed = rand(4.6, 5.6);
    this.block = null; this.corner = 0; this.wdir = 1; this.tx = this.x; this.tz = this.z; this.crossing = false;
    this.fireT = rand(0.4, 1.2); this.burst = 0; this.strafe = 1; this.strafeT = 0; this.losT = 0; this.los = false; this.avoidT = 0; this.avoidDir = 1; this.lastX = this.x; this.lastZ = this.z; this.stuckT = 0;
    this.barkT = rand(0, 20); this.fleeX = 0; this.fleeZ = 0; this.goCb = null; this.goRun = true; this.followDist = 3; this.followPlayer = false; this.criminal = false; this.onDeath = null; this.onAlert = null;
    this.meleeT = 0; this.speedMul = 1; this.gotoTol = 0.6; this.noFlee = !!opts.noFlee; this.dropWeapon = opts.dropWeapon ?? (this.role !== 'civ');
    // temperament decides how a civilian reacts to trouble
    this.temper = opts.temper || (this.courage < 0.28 ? 'timid' : this.aggression > 0.4 && this.courage > 0.5 ? 'hothead' : Math.random() < 0.22 ? 'nosy' : 'normal');
    // combat brain
    this.cs = null; this.csT = 0; this.cover = null; this.coverT = 0; this.lkx = this.x; this.lkz = this.z; this.seenAt = -99; this.suppT = 0; this.evadeT = 0; this.evx = 0; this.evz = 0;
    this.role2 = 'support'; this.flankSide = 1; this.squad = null; this.homeX = undefined; this.homeZ = 0; this.windT = 0; this.backT = 0; this.dodgeCd = 0; this.peeks = 0; this.peekLosT = 0; this.badPeeks = 0;
    this.retreat = false; this.fallback = false; this.fellBack = false; this.advancing = false; this.didFlank = false; this.desperate = false; this.low = false; this.hid = false; this.aimY = 0; this.sp = null; this.spT = 0; this.searchN = 0; this.badCover = null; this.stuckN = 0;
    // street life
    this.leader = null; this.slot = 0; this.actT = rand(4, 14); this.jog = false; this.onPhone = false; this.awareT = rand(0, 0.25); this.diveCd = 0; this.bumpN = 0; this.scareT = 0;
    this.gx = 0; this.gz = 0; this.gawkT = 0; this.gAnim = 'idle'; this.gDist = 5; this.callT = 0; this.sitProp = null; this.crossNode = null; this.crossAxis = 0;
    this.arr = 'approach'; this.arrT = 0; this.tackleCd = 0;
    this.ch.weapon = 'none'; this._syncCh();
    this.act = null; this.actSpec = null; this._pinned = false; this.baseHold = null; this.baseExtra = null;
    if (arch) this._initArch(arch, opts, legacy);
  }
  // archetype: walk, temperament, voice, posture, what they carry
  _initArch(a, opts, legacy) {
    const ch = this.ch, look = ch.look;
    this.walkSpeed = rand(a.walk[0], a.walk[1]); if (!opts.temper) this.temper = archTemper(a);
    this.voice = archVoice(a, !!look.female); this.voicePool = look.female ? a.vf : a.vm;
    ch.style = a.style; ch.styleFn = applyStyle; if (a.limp && chance(a.limp)) ch.limp = true;
    wantSockets(ch);
    if (!opts.noHold) { let h = archHold(a); if (legacy && h && BIG_HOLD[h]) h = null; if (h) { ch.hold = h; ch._tint = tintFor(h); if (h === 'sign') ch._sign = randInt(0, 3); } }
    if (a.foodbag) ch.extra = ['foodbag'];
    this.baseHold = ch.hold || null; this.baseExtra = ch.extra || null; this.homeHold = this.baseHold;
    if (a.jog && !legacy) this.jog = true;
    if (a.id === 'drunk') this.weave = 0.5;
    if (this.voice && G.voice && G.voice.preload) G.voice.preload('bk_' + this.voice);
  }
  // scenes (pedlife.js): a pedestrian takes a part in an Act until it ends or something scares them off
  joinAct(act, s) { this._leaveAct(); this.act = act; this.actSpec = s; if (s.hold !== undefined) { this.ch.hold = s.hold; if (s.hold) this.ch._tint = tintFor(s.hold); } this.vx = this.vz = 0; this.setState('act'); }
  restoreHold() { this.ch.hold = this.baseHold; this.ch.extra = this.baseExtra; this.ch.groundSit = 0; }
  get speed() { return Math.hypot(this.vx, this.vz); }
  headY() { return this.y + (this.ch.anim === 'cower' || this.low ? 0.98 : 1.62) * this.ch.look.height; }
  _syncCh() { const c = this.ch; c.x = this.x; c.y = this.y; c.z = this.z; c.yaw = this.yaw; }
  say(key, force = false) {
    if (!G.hud || this.dead) return false;
    if (!force && (this.barkT > 0 || (G.peds && G.time < G.peds.barkAt))) return false;
    this.barkT = rand(5, 10); if (G.peds) G.peds.barkAt = G.time + 0.7;
    const arr = BARKS[key], text = arr ? pick(arr) : key;
    G.hud.bark(this, text); G.voice?.bark(this, text);
    return true;
  }
  setState(s) { this.state = s; this.stateT = 0; if (this._lkp && this.ch.lookAt === this._lkp) this.ch.lookAt = null; }
  showWeapon(on) { this.ch.weapon = on && this.weapon !== 'fists' ? WEAPONS[this.weapon].shape : 'none'; }

  attack(target) {
    if (target && target.passengers && target.driver !== undefined) target = target.driver || (target.isPlayer ? G.player : null); // hit by a car: go for whoever is driving it
    if (this.dead || target === this || !target || typeof target.damage !== 'function') return; // only people can be fought (not props, fires or empty cars)
    const fresh = this.state !== 'attack' || this.target !== target;
    this.target = target; this.hostile = this.hostile || target === G.player;
    if (fresh) {
      this._leaveAct(); this._dropCover(); this.cs = 'engage'; this.csT = 0; this.coverT = rand(0, 0.5); this.lkx = target.x; this.lkz = target.z; this.seenAt = G.time; this.losSince = G.time; this.los = false; this.losT = rand(0, 0.25);
      this.peeks = 0; this.badPeeks = 0; this.retreat = false; this.advancing = false; this.windT = 0; this.backT = 0; this.sp = null;
      if (this.homeX === undefined) { this.homeX = this.x; this.homeZ = this.z; }
      this.setState('attack');
    }
    this.showWeapon(true); if (this.vehicle && !this.isDriverAI) this.leaveVehicle();
  }
  flee(x, z, time = rand(8, 14), walk = false) { if (this.dead || this.noFlee || this.vehicle) return; this._leaveAct(); if (this.state === 'hide') this._dropCover(); this._dropCall(); this.fleeX = x; this.fleeZ = z; this.setState('flee'); this.fleeTime = time; this.fleeWalk = walk; this.fleeHT = 0; this.fleeThen = null; this.showWeapon(false); }
  cower(time = rand(4, 9)) { if (this.dead || this.noFlee || this.vehicle) return; this._leaveAct(); if (this.state === 'hide') this._dropCover(); this._dropCall(); this.setState('cower'); this.fleeTime = time; this.vx = this.vz = 0; }
  goTo(x, z, run = true, cb = null, tol = 0.6) { this.tx = x; this.tz = z; this.goRun = run; this.goCb = cb; this.gotoTol = tol; this.goMax = Math.max(30, Math.hypot(x - this.x, z - this.z) / (run ? this.runSpeed : this.walkSpeed) * 1.8 + 10); this.setState('goto'); }
  thru(x, z, cb = null) { this.setState('thru'); this.tx = x; this.tz = z; this.goCb = cb; }
  // in at a door e {x, z, dirX, dirZ}, and gone
  // (e.open: a doorway you can see into; they turn aside behind the wall)
  enterDoor(e) {
    const gone = (q) => { q.remove = true; }, k = e.open ? 1.3 : 0.75, x = e.x - e.dirX * k, z = e.z - e.dirZ * k; this._sndDoor = 1;
    this.thru(x, z, e.open ? (q) => q.thru(x - e.dirZ * 2.4, z + e.dirX * 2.4, gone) : gone);
  }
  follow(dist = 3) { this.followDist = dist; this.followPlayer = true; this.setState('follow'); }
  stand(anim = 'idle', yaw = null) { this.setState('stand'); this.idleAnim = anim; if (yaw !== null) this.yaw = yaw; this.vx = this.vz = 0; }
  launch(vx, vy, vz, kind) { if (this.vehicle) return; this._leaveAct(); this.air = true; this.vx = vx; this.vy = vy; this.vz = vz; if (!this.dead) { this.ch.anim = 'ragdoll'; this.ch.actionT = 0; } if (this.ch.startRagdoll) this.ch.startRagdoll({ ix: vx, iy: vy, iz: vz, px: this.x, py: this.y + 0.9, pz: this.z, kind: kind || (vy > 5.5 ? 'explosion' : 'car') }); }
  // stand and look at something: rubbernecking, filming, helping
  gawk(x, z, time = 5, anim = 'idle', dist = 5) { if (this.dead || this.vehicle) return; this._leaveAct(); this.gx = x; this.gz = z; this.gawkT = time; this.gAnim = anim; this.gDist = dist; this.callT = 0; this.setState('gawk'); }
  _leaveAct() { if (this.act) { const a = this.act; this.act = null; this.actSpec = null; this._pinned = false; this.restoreHold(); a.release(this); } if (this.sitProp) { if (this.sitProp.sitter === this) this.sitProp.sitter = null; this.sitProp = null; } this.crossing = false; if (this.ch.gest) this.ch.gest = ''; this.low = false; }
  _dropCover() { this.cover = null; this.low = false; this.hid = false; this.aimY = 0; }

  // ================================================================ civilians in trouble
  // gunfire or an explosion at (x,z), d metres away; source is who did it (the player, a gunman) if known
  _react(kind, x, z, d, byPlayer, source) {
    const P = G.player, A = this.arch, id = A ? A.id : '', foe = byPlayer ? P : source && source.x !== undefined ? source : null;
    const sx = foe ? foe.x : x, sz = foe ? foe.z : z, r = Math.random();
    this.scareT = rand(6, 10); this.alarmKind = kind === 'explosion' ? 'explosion' : 'shooting'; this.alX = x; this.alZ = z; this._witness(); this.alarmByP = !!byPlayer;
    // armed and up for it: shoot back (gang turf regulars keep something under the jacket)
    if (foe && foe !== this && d < 26 && kind === 'gunfire') {
      if (this.weapon !== 'fists' && this.aggression > 0.6) { this.attack(foe); this.say('thug', true); return 'fight'; }
      if (this.concealed && chance(0.75)) { this._drawConcealed(foe); return 'fight'; }
    }
    const sees = !!foe && d < 34 && G.col.lineOfSight(this.x, this.y + 1.6, this.z, sx, (foe.y || 0) + 1.4, sz);
    const timid = this.temper === 'timid' || this.courage < 0.3 || id === 'retiree';
    // a gun going off right next to you: down on the ground, or hands up and plead
    if (d < 9 && sees) {
      if (timid || r < 0.4) { this.cower(rand(4, 8)); this.say('cower'); return 'cower'; }
      if (byPlayer) { this._handsUp(rand(2.5, 4.5)); this.say(chance(0.5) ? 'cower' : 'stare'); return 'handsup'; }
    }
    // far enough away to feel safe: film it, or phone it in
    if (d > 18 && kind === 'gunfire' && !timid && r < (this.temper === 'nosy' ? 0.75 : 0.16)) {
      if (G.life && (r < 0.35 || this.temper !== 'nosy')) { G.life._film(this, sx, sz, rand(5, 9)); this.say('record'); return 'film'; }
      this.callCops(this.alarmKind, sx, sz); return 'call';
    }
    // something solid close by: get behind it
    if (d < 32 && r < (timid ? 0.5 : 0.36) && this._hideFrom(sx, sz, d)) { this.panicT = 3; return 'hide'; }
    // run, screaming, the open way out; some phone it in once they are clear
    this.flee(sx, sz, rand(7, 12)); this.panicT = kind === 'explosion' ? 6 : rand(3.5, 6); this.fleeThen = chance(timid ? 0.15 : 0.32) ? 'call' : null;
    return 'flee';
  }
  // crouch behind the nearest car, bin or wall that is between us and the trouble
  _hideFrom(tx, tz, d) {
    const o = _opt; o.r = 9; o.minD = Math.min(4, d * 0.6); o.maxD = d + 30; o.prefD = d + 6; o.ar = 0; o.fx = undefined; o.fn = null; o.away = true; o.curD = d; o.bias = null; o.skip = null; o.los = false; o.bad = null; o.side = 1;
    const c = findCover(this, tx, tz, G.player.y, o); if (!c) return false;
    this._leaveAct(); this.cover = c; this.hideX = tx; this.hideZ = tz; this.setState('hide'); this.fleeTime = rand(7, 14); this.say('flee');
    return true;
  }
  // on the phone to the police: what they saw (kind) and where; reported when the call goes through (police.js crime)
  // what was seen, and during which story mission (a call about something from before a mission started is dropped,
  // so a witness phoning in an old incident cannot fail a mission that asks you to keep the police out of it)
  _witness() { this.alarmAt = G.time; this.alarmMs = G.missions ? G.missions.active || null : null; this.alarmEp = G.police ? G.police.epoch : 0; } // alarmEp: a call about something from before the police last stood down (bust, respawn, mission start) is dropped
  callCops(kind = 'shooting', x = G.player.x, z = G.player.z) {
    if (this.dead || this.vehicle) return; this._leaveAct(); this._dropCover(); if (G.time - (this.alarmAt ?? -99) > 45) this._witness();
    // a call takes 3-5 s: dial, say what and where. The caller backs off first and can be stopped (aim at them, hit them)
    this.callKind = kind; this.callX = x; this.callZ = z; this.callDur = rand(3, 5); this.calling = true; this.callBack = rand(1, 1.6);
    this.ch.hold = 'phone'; this.setState('call'); this.say(GUN_CALL[kind] ? 'callCops' : pick(CALL_PLAIN), true);
    if (G.police && G.police.tally) G.police.tally.calls++;
  }
  // the call was cut short (they ran, got hit, saw a gun pointed at them)
  _dropCall() { if (!this.calling) return; this.calling = false; this.ch.hold = this.baseHold; if (G.police && G.police.tally) G.police.tally.stopped++; }
  _callDone() {
    this.calling = false; const P = G.player;
    // a caller who can still see the player tells them where he is now; otherwise where it happened
    const see = !P.dead && Math.hypot(P.x - this.x, P.z - this.z) < 60 && G.col.lineOfSight(this.x, this.y + 1.6, this.z, P.x, P.y + 1.4, P.z);
    const same = !G.missions || (G.missions.active || null) === (this.alarmMs || null);
    if (G.police && !G.police.disabled && same) { if (G.police.report) G.police.report(this.callKind || 'shooting', see ? P.x : this.callX, see ? P.z : this.callZ, this, see); else G.police.crime(this.callKind || 'shooting', this.callX, this.callZ); }
    if (G.peds) G.peds.calls = (G.peds.calls || 0) + 1;
    this.ch.hold = this.baseHold;
  }
  // hands up and facing the gun, then away as soon as it is safe
  _handsUp(t) { this._leaveAct(); this._dropCover(); this.idleAnim = 'handsup'; this.idleTime = t; this.faceYaw = null; this.afterIdle = 'flee'; this.setState('idle'); this.vx = this.vz = 0; this.faceTarget = G.player; }
  // the hard case from the corner pulls what he was carrying
  _drawConcealed(t) { this.weapon = this.concealed; this.concealed = null; this.dropWeapon = true; this.aggression = 1; this.courage = Math.max(this.courage, 0.8); this.attack(t); this.say(this.weapon === 'knife' || this.weapon === 'bat' ? 'fight' : 'thug', true); }
  // shoved: a tough guy turns, fists up, and waits to see if you want it
  _squareUp(t) { this._leaveAct(); this.idleAnim = 'guard'; this.faceTarget = t; this.sqUntil = G.time + rand(2.4, 3.6); this.setState('stand'); this.vx = this.vz = 0; this.say('shove', true); }

  enterVehicle(v, seat = 0) {
    this._leaveAct(); this._navSkipV = null; this._route = null; this._brd = 0;
    if (seat > 0 && v.passengers.some((p) => p !== this && (p.seat || 1) === seat)) seat = this._freeSeat(v); // (somebody is sitting there)
    this.vehicle = v; this.seat = seat; this.hidden = v.s.kind !== 'bike' || seat > 0; this.ch.visible = !this.hidden; this.vx = this.vz = 0;
    if (seat === 0) { v.driver = this; v.hadDriver = true; } else if (!v.passengers.includes(this)) v.passengers.push(this);
    this.ch.anim = 'ride';
  }
  leaveVehicle(side = null) {
    const v = this.vehicle; if (!v) return;
    if (v.driver === this) v.driver = null;
    const i = v.passengers.indexOf(this); if (i >= 0) v.passengers.splice(i, 1);
    const s = side ?? (this.seat === 0 ? 1 : -1);
    v.doorPos(s, _d);
    if (G.col.pointBlocked(_d.x, _d.z, 0.3, v.y + 0.4, v.y + 1.6)) v.doorPos(-s, _d);
    this.x = _d.x; this.z = _d.z; this.y = M.groundHeight(this.x, this.z); this.yaw = v.yaw + (s > 0 ? Math.PI / 2 : -Math.PI / 2);
    this.vehicle = null; this.hidden = false; this.ch.visible = true; this.ch.anim = 'idle'; this._syncCh();
  }
  onVehicleRemoved() { this.vehicle = null; if (!this.persist) this.remove = true; else { this.hidden = false; this.ch.visible = true; } }

  damage(amount, from = null, kind = 'hit', dx = 0, dz = 0) {
    if (this.dead || this.invincible) return;
    if (kind === 'melee' && this.blockT > 0 && from && from.x !== undefined && !(from === G.player && G.combat && G.combat.meleeHeavy)) { // a blow taken on the guard
      const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), ax = from.x - this.x, az = from.z - this.z, al = Math.hypot(ax, az) || 1;
      if ((fx * ax + fz * az) / al > 0.35) { amount *= 0.25; this.blockT = 0; this.ch.anim = 'guard'; if (G.peds) G.peds.blocks = (G.peds.blocks || 0) + 1; if (G.audio) G.audio.playAt('punch', this.x, this.y + 1.3, this.z, 0.35); }
    }
    if (this.armor > 0) { const a = Math.min(this.armor, amount * 0.7); this.armor -= a; amount -= a; }
    const byPlayer = from === G.player || from === 'player';
    // the people on the player's side (a companion, somebody the story knows): a stray round of his own barely counts, and
    // being caught in the crossfire does not turn them on anybody, least of all on him
    const friend = this.followPlayer || this.faction === 'ally' || (!!this.person && !this.hostile) || (this.role === 'story' && !this.hostile);
    if (friend && byPlayer && kind !== 'car') amount *= this.followPlayer ? 0.07 : 0.2; else if (friend && this.followPlayer && this.weapon === 'fists' && kind === 'bullet') amount *= 0.45; // (whoever he is getting out of there keeps her head down)
    this.health -= amount; this.ch.hitT = 0.25;
    if (byPlayer) { this.lastHitByPlayer = true; this.hitByPT = G.time; }
    if (this.health <= 0) { this.die(from, kind, dx, dz); return; }
    if (kind === 'melee' && this.role === 'civ' && G.peds && byPlayerHit(from)) G.peds.noteBrawl(this);
    if (kind === 'melee' || kind === 'car') { // rocked: a light blow only sometimes breaks a swing that is already coming (fighters trade)
      const big = kind === 'car' || amount > 22 || (from === G.player && G.combat && G.combat.meleeHeavy);
      const keep = !big && this.windT > 0 && chance(0.4); // takes it and lands his own
      if (!this.ch._rag && !keep) { this.ch.anim = 'stagger'; this.ch.actionT = 0; this.stagT = big ? 0.45 : 0.28; this.vx += dx * 3; this.vz += dz * 3; }
      if (!keep) { this.windT = 0; this.combo = 0; }
    }
    else if (kind === 'bullet') { // a hit makes anyone flinch and duck
      this.suppT = Math.max(this.suppT, rand(1.2, 2.2)); this.fireT = Math.max(this.fireT, 0.45);
      if (!this.vehicle && !this.ch._rag && chance(0.55)) { this.ch.anim = 'stagger'; this.ch.actionT = 0; this.stagT = 0.22; }
    }
    if (byPlayer) {
      if (this.onAlert) { const f = this.onAlert; this.onAlert = null; f(this); }
      if (this.role === 'civ' && this.state !== 'attack') {
        const tough = (this.arch && TOUGH[this.arch.id]) || this.temper === 'hothead';
        if (this.concealed && (kind === 'melee' || kind === 'bullet') && chance(0.8)) this._drawConcealed(G.player); // what he had under the jacket comes out
        else if ((this.aggression > 0.72 || this.weapon !== 'fists' || (tough && amount < 30 && this.health > this.maxHealth * 0.35)) && kind === 'melee') { this.attack(G.player); this.say('fight', true); }
        else if (kind === 'melee' && this.temper !== 'timid' && chance(0.3)) { this.flee(G.player.x, G.player.z, rand(4, 7)); this.alarmKind = 'assault'; this._witness(); this.say('flee'); } // runs (whoever saw it may call: police.js)
        else { this.flee(G.player.x, G.player.z); this.say('flee'); }
      } else if (friend) { /* a look, no more */ }
      else if (this.role !== 'civ' && this.state !== 'attack' && this.faction !== 'ally') { this.attack(G.player); G.peds.rally(this, G.player); }
      else if (this.state === 'attack' && this.target === G.player && !this.los) { this.lkx = G.player.x; this.lkz = G.player.z; if (this.cs === 'search') this.cs = 'hunt'; } // a hit tells them where you are
    } else if (friend && this.weapon === 'fists') this.duckT = G.time + rand(1.5, 3); // unarmed: head down and stay close (_follow)
    else if (from && from !== this && from.x !== undefined && this.role !== 'civ' && this.state !== 'attack' && from.faction !== this.faction) this.attack(from);
  }
  die(from, kind, dx = 0, dz = 0) {
    if (this.dead) return;
    this._leaveAct(); this._dropCover(); if (this.squad) this.squad.deaths = (this.squad.deaths || 0) + 1;
    this.dead = true; this.health = 0; this.deadT = 0; this.state = 'dead'; this.target = null;
    const byPlayer = from === G.player || from === 'player';
    if (this.vehicle) { const v = this.vehicle; if (v.driver === this) { v.throttle = 0; v.brakeIn = 0.6; v.steerIn = rand(-0.3, 0.3); if (v.ai) { if (v.ai.release) v.ai.release(); v.ai = null; } v.hornT = 0; } }
    else {
      this.ch.anim = 'dead'; this.ch.deathDir = (dx * Math.sin(this.yaw) + dz * Math.cos(this.yaw)) > 0 ? -1 : 1; this.ch.weapon = 'none';
      if (kind === 'explosion' || kind === 'car') { /* launched by caller (launch() feeds the ragdoll) */ if (this.ch.startRagdoll) this.ch.startRagdoll({ ix: dx, iy: 0.5, iz: dz, kind }); }
      else { this.vx = dx * 2; this.vz = dz * 2; const h = this.lastHit && G.time - this.lastHit.t < 0.25 ? this.lastHit : null, k = kind === 'melee' ? 'melee' : kind === 'fall' ? 'fall' : 'bullet', sp = k === 'melee' ? 3.2 : k === 'fall' ? 0.5 : 4.2; if (this.ch.startRagdoll && this.ch.startRagdoll({ ix: dx * sp, iy: 0.3, iz: dz * sp, px: h ? h.x : this.x, py: h ? h.y : this.y + 1.3, pz: h ? h.z : this.z, kind: k })) { this.vx = this.vz = 0; } }
    }
    if (G.audio && !this.vehicle) G.audio.playAt('grunt', this.x, this.y + 1.5, this.z, 0.7, this.ch.look.female ? 1.5 : 1);
    if (byPlayer) {
      G.combat.stats.kills++;
      if (G.police) G.police.crime(this.role === 'cop' ? 'killCop' : (this.hostile || this.criminal) ? 'gangKill' : 'murder', this.x, this.z);
      if (G.economy && (this.hostile || this.criminal)) G.economy.addRep(this.role === 'cop' ? 0 : 4);
    }
    if (!this.vehicle && G.pickups) {
      if (this.cash > 0 && (this.role !== 'cop')) G.pickups.drop('cash', this.x + rand(-0.5, 0.5), this.z + rand(-0.5, 0.5), this.cash);
      if (this.dropWeapon && this.weapon !== 'fists' && WEAPONS[this.weapon].ranged && chance(0.75)) G.pickups.drop('ammo', this.x + rand(-0.6, 0.6), this.z + rand(-0.6, 0.6), randInt(8, 24), this.weapon);
      if (this.role === 'cop' && chance(0.3)) G.pickups.drop('armor', this.x, this.z, 35);
    }
    if (this.onDeath) { try { this.onDeath(this, from); } catch (e) { console.error(e); } }
    if (G.missions) G.missions.emit('pedDied', this);
    if (byPlayer || kind !== 'car') { G.peds._body = this; G.peds.alarm(this.x, this.z, 22, 'body', from); G.peds._body = null; }
  }

  // walk toward a point: a path round buildings and through doors when the straight way is shut (pathing.js), and round
  // people, street furniture and cars on the way (pednav.js); returns the distance left to the point itself.
  // direct: no path-finding (running from something, a step back)
  _moveTo(tx, tz, speed, dt, face = true, direct = false) {
    let dx = tx - this.x, dz = tz - this.z; const left = Math.hypot(dx, dz) || 0.001; let d = left;
    let sp = speed * this.speedMul;
    if (this._near && !direct && left > 1.2 && (this.persist || this.state !== 'walk' || this._pd < 50)) {
      this._way = route(this, tx, tz, _rt, dt);
      dx = _rt.x - this.x; dz = _rt.z - this.z; d = Math.hypot(dx, dz) || 0.001;
      // no headway although nothing showed on the straight line (a knot of props, a car): have a path found
      if (G.time - (this._pgAt || 0) > 0.3) { this._pgT = 0; this._pgx = this.x; this._pgz = this.z; } this._pgAt = G.time; this._pgT += dt;
      if (this._pgT > 0.9) { if (sp > 0.8 && Math.hypot(this.x - this._pgx, this.z - this._pgz) < sp * 0.25) { jammed(this); this._jamN = (this._jamN || 0) + 1; if (this._jamN >= 2 && G.col.pointBlocked(this.x, this.z, 0.24, this.y + 0.45, this.y + 1.5)) { this._jamN = 0; this._unwedge(); } } else this._jamN = 0; this._pgT = 0; this._pgx = this.x; this._pgz = this.z; }
    }
    dx /= d; dz /= d;
    if (this._near && sp > 0.3 && d > 0.12) { sp *= steer(this, dx, dz, d, sp, dt, _st); dx = _st.x; dz = _st.z; }
    if (this.avoidT > 0) { this.avoidT -= dt; const a = this.avoidDir * 1.25, c = Math.cos(a), s = Math.sin(a); const nx = dx * c - dz * s, nz = dx * s + dz * c; dx = nx; dz = nz; }
    else if (this.weave && this.state === 'walk') { const a = this.weave * Math.sin(G.time * 0.8 + this.id * 1.7), c = Math.cos(a), s = Math.sin(a); const nx = dx * c - dz * s, nz = dx * s + dz * c; dx = nx; dz = nz; } // a drunk's line home
    this.vx = damp(this.vx, dx * sp, 9, dt); this.vz = damp(this.vz, dz * sp, 9, dt);
    if (face) this.yaw = dampAngle(this.yaw, Math.atan2(dx, dz), 9, dt);
    return left;
  }
  // caught between a bench and its table, a counter and a wall (somebody who was sitting there and got up): step over
  // to the nearest floor there is, like anyone would
  _unwedge() {
    const I = G.inworld, room = I ? I.at(this.x, this.z, this.y) : null;
    // right inside something solid (thrown there, or let out of a car against a wall): out to the nearest open ground,
    // on the player's side of it if there is a choice
    if (!room && G.col.pointBlocked(this.x, this.z, 0.04, this.y + 0.6, this.y + 1.4)) {
      const P = G.player; let bx = 0, bz = 0, bs = 1e9;
      for (let r = 0.4; r < 14 && bs > r; r += 0.4) for (let k = 0; k < 16; k++) {
        const a = k / 16 * TAU, x = this.x + Math.sin(a) * r, z = this.z + Math.cos(a) * r; if (G.col.pointBlocked(x, z, 0.36, this.y + 0.3, this.y + 1.6)) continue;
        const gy = M.groundHeight(x, z, this.y + 0.6); if (Math.abs(gy - this.y) > 1.2 || gy < M.waterAt(x, z) - 0.3) continue;
        const sc = r + Math.min(6, Math.hypot(x - P.x, z - P.z) * 0.08); if (sc < bs) { bs = sc; bx = x; bz = z; }
      }
      if (bs < 1e9) { this.x = bx; this.z = bz; this.y = M.groundHeight(bx, bz, this.y + 0.6); this._route = null; this._syncCh(); return true; }
    }
    for (let r = 0.4; r < 2.7; r += 0.22) for (let k = 0; k < 14; k++) {
      const a = k / 14 * TAU + this.id, x = this.x + Math.sin(a) * r, z = this.z + Math.cos(a) * r;
      if (G.col.pointBlocked(x, z, 0.3, this.y + 0.3, this.y + 1.6) || (I && I.at(x, z, this.y) !== room) || !G.col.lineOfSight(this.x, this.y + 1.3, this.z, x, this.y + 1.3, z)) continue;
      this._in = { wait: 0, tx: x, tz: z, hide: 0, gone: 1, then: null, sp: 1.5 }; this._route = null; return true;
    }
    return false;
  }
  // Leave for good: keep going, away from the player, until nobody can see them go
  exitOut() {
    const P = G.player, d = Math.hypot(this.x - P.x, this.z - P.z); if (this.removed) return;
    if (d > 85 || !inView(this.x, this.y, this.z, 85)) { this.remove = true; return; }
    if (this._outN > 8) { this.persist = false; this.role = 'civ'; this.hostile = false; this.block = null; this.setState('walk'); return; } this._outN = (this._outN || 0) + 1;
    const a = Math.atan2(this.x - P.x, this.z - P.z); let b = null, bs = -1e9;
    for (let k = 0; k < 14; k++) { const q = a + (k & 1 ? 1 : -1) * (k >> 1) * 0.35, x = this.x + Math.sin(q) * 30, z = this.z + Math.cos(q) * 30; if (G.col.pointBlocked(x, z, 0.4)) continue; const s = (inView(x, this.y, z, 85) ? 0 : 6) - (k >> 1); if (s > bs) { bs = s; b = { x, z }; } }
    if (!b) b = { x: this.x + Math.sin(a) * 30, z: this.z + Math.cos(a) * 30 };
    this.goTo(b.x, b.z, this.goRun, (p) => p.exitOut(), 2.5);
  }
  // Arrive through a door, a stairwell or a lift: from behind the nearest wall to (x, z) and in to it at a run, one after
  // another (wait: seconds before this one shows). then() once inside. Where no wall is near he is simply there.
  comeIn(x, z, wait = 0, then = null) {
    // (the nearest wall that hides him from the camera: not a potted tree)
    let b = null, bs = 1e9;
    for (let k = 0; k < 16; k++) { const a = k / 16 * TAU, ux = Math.sin(a), uz = Math.cos(a); for (let r = 0.5; r < 9; r += 0.25) if (G.col.pointBlocked(x + ux * r, z + uz * r, 0.05, this.y + 0.6, this.y + 1.6)) { const s = r + (inView(x + ux * (r + 0.9), this.y, z + uz * (r + 0.9)) ? 20 : 0); if (s < bs) { bs = s; b = { ux, uz, r }; } break; } }
    if (!b) { if (then) then(this); return; }
    this._in = { wait, tx: x, tz: z, hide: 0.9, gone: 0, then }; this.x = x + b.ux * (b.r + 0.9); this.z = z + b.uz * (b.r + 0.9); this.yaw = Math.atan2(-b.ux, -b.uz); this.ch.visible = false; this._syncCh();
  }
  _comeIn(dt) {
    const q = this._in, ch = this.ch; q.wait -= dt; if (this.dead) { this._in = null; ch.visible = true; return; }
    if (q.wait > 0) { this.vx = this.vz = 0; this._syncCh(); return; }
    const dx = q.tx - this.x, dz = q.tz - this.z, d = Math.hypot(dx, dz), sp = q.sp || this.runSpeed;
    if (d < (q.sp ? 0.05 : 0.2)) { this._in = null; ch.visible = true; if (q.then) q.then(this); return; }
    this.vx = dx / d * sp; this.vz = dz / d * sp; const s = Math.min(d, sp * dt); this.x += dx / d * s; this.z += dz / d * s; q.gone += s; this.yaw = Math.atan2(dx, dz);
    ch.visible = q.gone > q.hide * 0.55; ch.anim = q.sp ? 'walk' : this.weapon !== 'fists' ? 'runGun' : 'run'; ch.speed = sp; this._syncCh();
  }
  _halt(dt, k = 10) { this.vx = damp(this.vx, 0, k, dt); this.vz = damp(this.vz, 0, k, dt); }
  // ---- a companion. Keeps a place of their own behind the player's shoulder (nobody stands inside anybody), matches
  // his pace, stops when he stops, gets out of his way, and gets into the car by a door with a free seat behind it.
  // Left behind (a jump, a lift, a door that shut) they come back along the way he went, out of sight, never into a wall.
  _follow(dt) {
    const P = G.player, t = this.followTarget || P, ch = this.ch, v = (t.inVehicle || t.vehicle) ? t.vehicle : null;
    // (a motorcycle takes one on the back; anybody else waits for a car)
    if (v && !v.dead && (v.s.kind !== 'bike' || !v.passengers.some((q) => q !== this))) return this._board(v, dt);
    if (v && !v.dead && !G.peds._bikeTip && t === P && G.hud) { G.peds._bikeTip = true; G.hud.help('Only room for one on the back. The rest need a <b>car</b>.', 5); }
    this._brd = 0;
    const d = Math.hypot(t.x - this.x, t.z - this.z), ts = Math.hypot(t.vx || 0, t.vz || 0), lvl = Math.abs(t.y - this.y);
    // our place in the file: 1st behind the right shoulder, 2nd behind the left, and so on
    if ((this._slT = (this._slT || 0) - dt) <= 0) { this._slT = 1; let n = 0; for (const p of G.peds.list) { if (p === this) break; if (!p.dead && p.followPlayer && !p.followTarget && !p.vehicle) n++; } this._sl = n; }
    // his gun is up: "behind him" is behind the gun, whichever way his feet go, and nobody stands or wanders in front of it
    const gun = t === P && !P.interiorNoWeapons && (P.aiming || G.time - (P.lastShotT ?? -99) < 1.4), n = this._sl || 0; let side = n % 2 ? 1 : -1;
    if (gun) {
      const f = this._fy = G.cam.yaw, sx = Math.sin(f), sz = Math.cos(f), rx = this.x - t.x, rz = this.z - t.z, ah = rx * sx + rz * sz, la = rx * sz - rz * sx; side = la >= 0 ? -1 : 1; if (G.time < (this._gsT || 0) && Math.abs(la) < 1) side = this._gs;
      if (ah > -0.2 && ah < 32 && Math.abs(la) < 1.25 + ah * 0.045) {
        const at = (k) => [this.x + sz * k * 2.4 - sx * 1.2, this.z - sx * k * 2.4 - sz * 1.2]; let q = at(-side); if (G.col.pointBlocked(q[0], q[1], 0.35, this.y + 0.4, this.y + 1.6)) { side = -side; q = at(-side); }
        if (this._gs !== side || G.time > (this._gsT || 0)) { this._gs = side; this._gsT = G.time + 1; } // (one way or the other, not both)
        this._fgo = true; this._moveTo(q[0], q[1], 5.4, dt, true, true); return 'run';
      }
    } else if (ts > 1.2) this._fy = Math.atan2(t.vx, t.vz); else if (this._fy === undefined) this._fy = t.yaw;
    const row = 1 + (n >> 1), D = this.followDist, a = this._fy + Math.PI + side * (0.5 / row), r = D * (0.85 + 0.45 * (row - 1));
    let gx = t.x + Math.sin(a) * r, gz = t.z + Math.cos(a) * r;
    if (d > 8 || G.col.pointBlocked(gx, gz, 0.35, this.y + 0.4, this.y + 1.6)) { gx = t.x; gz = t.z; }
    // lost: out of reach for a while and nobody looking
    const lost = d > 38 || (d > 14 && this._way === false) || lvl > 2.6;
    this._lostT = lost ? (this._lostT || 0) + dt : 0;
    if (this._lostT > (d > 70 ? 0.8 : 3) && !P.remote && this._catchUp(t, d)) return 'idle';
    const dg = Math.hypot(gx - this.x, gz - this.z), go = this._fgo ? d > D * 0.8 || dg > 1.6 && ts > 1 : d > D + 0.9 || (ts > 1.5 && dg > 1.3);
    this._fgo = go;
    if (!go) {
      // too close while he is coming at us: step out of the way
      if (d < 1.0 && ts > 0.8) { const s = ((this.x - t.x) * Math.cos(this._fy) - (this.z - t.z) * Math.sin(this._fy)) > 0 ? 1 : -1; this._moveTo(this.x + Math.cos(this._fy) * s * 2, this.z - Math.sin(this._fy) * s * 2, 2.6, dt, true, true); return 'walk'; }
      this._halt(dt, 8);
      if (G.time < (this.duckT || 0) || (this.weapon === 'fists' && G.time - (G.peds.lastShotT || -99) < 2.5 && Math.hypot(G.peds.lastShotX - this.x, G.peds.lastShotZ - this.z) < 40)) return 'cower'; // shots: down
      // standing by: turn to him, then have a look round now and then rather than stare
      if ((this._lookT = (this._lookT || 0) - dt) <= 0) { this._lookT = rand(3, 7); this._lookY = chance(0.55) ? null : t.yaw + rand(-1.6, 1.6); }
      const want = this._lookY == null ? Math.atan2(t.x - this.x, t.z - this.z) : this._lookY; if (Math.abs(wrapAngle(want - this.yaw)) > 0.5) this.yaw = dampAngle(this.yaw, want, 3.5, dt);
      return this.idleAnim || 'idle';
    }
    const far = d > 12 ? this.runSpeed * 1.35 : d > 6 ? Math.max(this.runSpeed, ts * 1.12) : clamp(ts + (dg - 0.6) * 1.3, this.walkSpeed * 0.9, Math.max(this.runSpeed, ts * 1.05));
    this._moveTo(gx, gz, far, dt);
    return far > 5.6 ? 'sprint' : far > 2.7 ? 'run' : 'walk';
  }
  // back in his tracks: the nearest point of the player's own trail that he has not got in view
  _catchUp(t, d) {
    const T = G.player.trail; if (!T || t !== G.player) return false;
    for (let i = 3; i < T.length; i++) {
      const q = T[i], dq = Math.hypot(q.x - t.x, q.z - t.z); if (dq < 7) continue; if (dq > Math.min(28, d - 6)) break;
      if (Math.abs(q.y - t.y) > 2.2 || G.col.pointBlocked(q.x, q.z, 0.35, q.y + 0.4, q.y + 1.6) || inView(q.x, q.y + 1, q.z) || (d < 70 && inView(this.x, this.y + 1, this.z))) continue;
      this.x = q.x; this.z = q.z; this.y = q.y; this.vx = this.vz = 0; this._route = null; this._lostT = 0; this._way = true; return true;
    }
    return false;
  }
  _freeSeat(v) { const g = G.vehicles.geo && G.vehicles.geo[v.type], n = g && g.seats ? g.seats.length : 4; for (let s = 1; s < Math.max(2, n); s++) if (!v.passengers.some((p) => p !== this && (p.seat || 1) === s)) return s; return Math.max(1, v.passengers.length + 1); }
  _board(v, dt) {
    const s = this._freeSeat(v), sd = s % 2 ? -1 : 1, back = s >= 2; v.doorPos(sd, _d); if (back) { _d.x -= Math.sin(v.yaw) * 0.85; _d.z -= Math.cos(v.yaw) * 0.85; }
    const d = Math.hypot(_d.x - this.x, _d.z - this.z), dv = Math.hypot(v.x - this.x, v.z - this.z);
    if (this._brd > 0) { // reaching for the handle, ducking in
      this._brd -= dt; this.vx = this.vz = 0; this.yaw = dampAngle(this.yaw, v.yaw + (sd > 0 ? -Math.PI / 2 : Math.PI / 2), 14, dt);
      if (this._brd <= 0 || v.speed > 1.5) { this._brd = 0; this.enterVehicle(v, s); if (G.audio && dv < 25) G.audio.playAt('door', this.x, this.y + 1, this.z, 0.5); }
      return 'enterCar';
    }
    // he pulls away with somebody at the door: they are aboard; left standing well behind: aboard once he slows and is not looking
    if (v.speed > 2.5 && dv < 7) { this.enterVehicle(v, s); return 'ride'; }
    this._lostT = dv > 26 ? (this._lostT || 0) + dt : 0;
    if (this._lostT > 2.5 && !inView(this.x, this.y + 1, this.z)) { this._lostT = 0; this.enterVehicle(v, s); return 'ride'; }
    if (d < 0.75 || (dv < v.hl + 1.6 && this.stateT > 9)) { this._brd = 0.62; this.ch.anim = 'enterCar'; this.ch.actionT = 0; this.ch.actionLen = 0.7; this.ch.carSide = sd; return 'enterCar'; }
    this._navSkipV = d < 3 ? v : null; this._moveTo(_d.x, _d.z, dv > 5 ? this.runSpeed * 1.2 : this.runSpeed * 0.8, dt); return 'run';
  }
  // true once a mover has made no headway for a couple of seconds
  _stuck(dt) {
    this.stuckT += dt; if (this.stuckT < 1.1) return false;
    const m = Math.hypot(this.x - this.lastX, this.z - this.lastZ); this.lastX = this.x; this.lastZ = this.z; this.stuckT = 0;
    if (m < 0.45) { this.stuckN++; return this.stuckN >= 2; }
    this.stuckN = 0; return false;
  }
  _integrate(dt, near) {
    const ox = this.x, oz = this.z;
    let nx = this.x + this.vx * dt, nz = this.z + this.vz * dt;
    if (near) {
      // bodies do not pass through each other: whoever is moving gives way to someone planted
      const C = G.peds.crowd;
      if (C && !this._pinned) {
        const N = C.near(nx, nz, 0.7);
        for (let i = 0; i < N.length; i++) {
          const q = N[i]; if (q === this || q.dead || q.air || q.vehicle) continue;
          const rx = nx - q.x, rz = nz - q.z, r2 = rx * rx + rz * rz, R = (this.leader === q || q.leader === this || (this.leader && q.leader === this.leader)) ? 0.46 : 0.58;
          if (r2 >= R * R || r2 < 1e-6 || Math.abs(q.y - this.y) > 1.2) continue;
          const r = Math.sqrt(r2), k = (R - r) * (q._pinned || q.state === 'sit' || q.downT > 0 || q.ch.physBusy ? 1 : 0.5); nx += rx / r * k; nz += rz / r * k;
        }
      }
      const gh = M.groundHeight(nx, nz, this.y);
      if (gh - this.y > 0.62 || gh < M.waterAt(nx, nz) - 0.5) { nx = this.x; nz = this.z; this.avoidT = 0.7; this.avoidDir = chance(0.5) ? 1 : -1; }
      _p.x = nx; _p.z = nz;
      const hitW = G.col.resolveCircle(_p, this.radius, this.y + 0.4, this.y + 1.7);
      G.props.resolveCircle(_p, this.radius * 0.7);
      const hv = G.vehicles.collideCircle(_p, this.radius, this.y);
      this.x = _p.x; this.z = _p.z;
      if (hv) {
        const s = G.vehicles.hitSpeed;
        if (s > 3.2) { this._runOver(hv, s); return; }
        if (this.avoidT <= 0) { this.avoidT = 0.8; const lx = Math.cos(hv.yaw), lz = -Math.sin(hv.yaw); this.avoidDir = ((this.x - hv.x) * lx + (this.z - hv.z) * lz) > 0 ? -1 : 1; }
      }
      if (hitW && this.avoidT <= 0) { const moved = Math.hypot(this.x - ox, this.z - oz), want = Math.hypot(this.vx, this.vz) * dt; if (moved < want * 0.45) { this.avoidT = rand(0.5, 0.9); this.avoidDir = chance(0.5) ? 1 : -1; } }
      this.y = damp(this.y, M.groundHeight(this.x, this.z, this.y), 20, dt);
    } else { this.x = nx; this.z = nz; this.y = M.groundHeight(nx, nz, this.y); }
  }
  _runOver(v, s) {
    const byPlayer = v.isPlayer; this._carDmgT = G.time; this._diving = null;
    const dmg = (s - 2) * 7 * clamp(v.mass, 0.6, 3);
    const nx = G.vehicles.hitNx, nz = G.vehicles.hitNz;
    // the car feels the bump (physapi.js pedHit); the character physics decides stumble / bonnet / under (charphys.js)
    const hit = G.phys ? G.phys.pedHit(this, v, s, nx, nz) : null;
    const phys = this.ch && this.ch.carHit ? this.ch.carHit(v, s, nx, nz) : false;
    if (phys) this._leaveAct();
    else { if (hit) this.launch(hit.vx, hit.vy, hit.vz); else this.launch(v.vx * 0.75 + nx * 3, clamp(s * 0.28, 2, 7), v.vz * 0.75 + nz * 3); if (hit && this.ch && this.ch.startRagdoll) this.ch.startRagdoll(hit.opts); }
    if (G.audio) G.audio.playAt('bodyHit', this.x, this.y + 1, this.z, clamp(s / 14, 0.4, 1));
    if (G.particles) G.particles.burst('puff', this.x, this.y + 1, this.z, 4, 2);
    this.damage(dmg, byPlayer ? G.player : v.driver, 'car', nx, nz);
    if (!hit) { v.vx *= 0.96; v.vz *= 0.96; } v.damage(4);
    if (byPlayer && G.cam) G.cam.shake(0.25);
    if (byPlayer && G.police && !this.dead) G.police.crime(this.role === 'cop' ? 'hitCop' : 'hitPed', this.x, this.z);
  }
  // sprint a few metres in a direction (grenades, cars bearing down)
  _evade(ex, ez, t = 0.5) { const l = Math.hypot(ex, ez) || 1; this.evx = ex / l; this.evz = ez / l; this.evadeT = t; }
  // ---- cars bearing down. A person only reacts to a car they have noticed: one in front of them is seen at once,
  // one behind is heard (late, and not by someone on the phone or wearing headphones). After a human reaction time
  // they step aside if there is time, dive if there is not, and sometimes freeze. Dives are real ragdoll leaps
  // (charphys.js), so a late one still gets clipped by the bumper.
  _alertness() {
    let a = 1; const A = this.arch, id = A ? A.id : '';
    if (this.onPhone || this.ch.hold === 'phone' || this.idleAnim === 'phone' || this.idleAnim === 'text' || this.ch.hold === 'film') a *= 0.5;
    if (this.ch.look && this.ch.look.headphones) a *= 0.45;
    if (id === 'drunk' || this.weave) a *= 0.4; else if (id === 'retiree' || id === 'homeless') a *= 0.7;
    if (this.state === 'act' || this.state === 'sit' || this.state === 'gawk' || this.state === 'group') a *= 0.75;
    if (this.state === 'attack' || this.state === 'flee' || this.role === 'cop') a *= 1.25;
    return a;
  }
  _carCheck(pdist) {
    if (this.diveCd > 0 || this.role === 'story' || this.state === 'scripted' || this.state === 'sit' || this._pinned || this.invincible || this.noDodge) return;
    const VL = G.vehicles.list, now = G.time;
    let thr = null, tt = 9, tlat = 0, tux = 0, tuz = 0;
    for (let i = 0; i < VL.length; i++) {
      const v = VL[i], sp = v.speed; if (sp < 4.5) continue;
      const dx = this.x - v.x, dz = this.z - v.z; if (Math.abs(dx) > 34 || Math.abs(dz) > 34 || Math.abs(v.y - this.y) > 2) continue;
      const ux = v.vx / sp, uz = v.vz / sp, along = dx * ux + dz * uz;
      if (along < 0) { // just went by: a fast one close enough to feel the wind makes people jump and shout after it
        if (along > -7 && sp > 11 && Math.abs(dz * ux - dx * uz) < v.hw + 1.4 && G.time - (this.startleT || -99) > 6 && this.role === 'civ' && this.state !== 'attack' && this.state !== 'flee' && !this.ch.physBusy) {
          this.startleT = G.time; if (this.ch.physHit) this.ch.physHit({ kind: 'push', dx: -uz * Math.sign(dz * ux - dx * uz), dy: 0, dz: ux * Math.sign(dz * ux - dx * uz), dv: 0.6, flinch: true });
          this.say(this._carBark(), true); if (this.state in CALM && this.state !== 'sit' && !this.act) this._idleAt(this.temper === 'hothead' ? 'argue' : chance(0.5) ? 'shrug' : 'idle', rand(1, 2), Math.atan2(v.x - this.x, v.z - this.z));
          if (G.peds) G.peds.startles = (G.peds.startles || 0) + 1;
        }
        continue;
      }
      const t = (along - v.hl - 0.3) / sp; if (t > 2.4) continue;
      // where we will be across its path when it gets here (people crossing walk into it)
      const lat = (dz * ux - dx * uz) + (this.vz * ux - this.vx * uz) * Math.max(0, t) * 0.8;
      if (Math.abs(lat) > v.hw + 0.6 || t > tt) continue;
      thr = v; tt = Math.max(0, t); tlat = lat; tux = ux; tuz = uz;
    }
    if (!thr) { this._carSeen = null; return; }
    const v = thr;
    // have we noticed it?
    if (this._carSeen !== v) {
      const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), ex = v.x - this.x, ez = v.z - this.z, el = Math.hypot(ex, ez) || 1, look = (fx * ex + fz * ez) / el;
      const al = this._alertness(), loud = (v.speed > 13 ? 0.35 : 0.2) + (v.hornT > 0 || v.siren ? 0.5 : 0);
      const rate = look > 0.35 ? 9 * Math.min(1, al * 1.1) : look > -0.15 ? 3.5 * Math.min(1, al * 1.1) : loud * al * 4.5 * (el < 25 ? 1 : 0.5); // noticing, per second: ahead at once, the edge of vision soon, behind only when heard
      if (!chance(1 - Math.exp(-rate * 0.12))) return;
      this._carSeen = v; this._carSeenAt = now; this._carReact = rand(0.16, 0.38) + (al < 0.6 ? 0.25 : 0) + (this.arch && (this.arch.id === 'retiree' || this.arch.id === 'drunk') ? 0.2 : 0);
      this._carFreeze = chance(this.temper === 'timid' ? 0.2 : this.arch && this.arch.id === 'retiree' ? 0.25 : this.temper === 'hothead' ? 0.04 : 0.09);
      this._glanceT = 0; this.ch.lookAt = this._lkp || (this._lkp = { x: 0, y: 0, z: 0 });
    }
    if (this.ch.lookAt === this._lkp) { this._lkp.x = v.x; this._lkp.y = v.y + 1; this._lkp.z = v.z; }
    if (now - this._carSeenAt < this._carReact) { this.awareT = 0.05; return; } // still taking it in
    this.diveCd = 1.8; this.awareT = 0.05;
    const civ = this.role === 'civ' && this.state !== 'attack';
    if (this._carFreeze || tt < 0.22) { // rooted to the spot: brace for it
      if (civ) { this.say('cower', true); this.ch.anim = 'cower'; this.vx = this.vz = 0; this.stagT = Math.min(0.9, tt + 0.4); }
      return;
    }
    // which way: away from the middle of its path, unless that side is blocked and the other is not
    let sg = tlat >= 0 ? 1 : -1; const need = v.hw + 0.7 - Math.abs(tlat);
    const sx = -tuz * sg, sz = tux * sg;
    if (clearance(this, sx, sz, 2.6, v) < 1.2 && clearance(this, -sx, -sz, 2.6, v) > 2.0 && Math.abs(tlat) < v.hw * 0.7) sg = -sg;
    const ex = -tuz * sg, ez = tux * sg;
    if (tt > 1.25 && need < 2.2) { this._evade(ex, ez, Math.min(0.9, need / 4.5 + 0.35)); this._dodged = v; if (civ && chance(0.6)) this.say(this._carBark()); return; } // time to hop out of the way
    this._dive(ex, ez, v, civ);
  }
  // what they shout after a car: on the sidewalk, that it is a sidewalk; in the road, about the driving
  _carBark() { return M.isRoad(this.x, this.z) ? 'nearmiss' : 'dodge'; }
  // a leap out of the way: athletic people and fighters roll, everyone else throws themselves down (an active ragdoll)
  _dive(ux, uz, v, civ) {
    const A = this.arch, ath = this.state === 'attack' || this.role === 'cop' || this.role === 'gang' || (A && (A.jog || A.id === 'gymbro' || A.id === 'courier' || A.id === 'skater' || A.id === 'surfer')) || this.runSpeed > 5.4;
    this._leaveAct(); this._dodged = v; if (civ) this.say(this._carBark(), true);
    if (ath || !this.ch.startRagdoll) { this.yaw = Math.atan2(ux, uz); this._evade(ux, uz, 0.6); this._roll = 0.6; this.ch.anim = 'roll'; this.ch.actionT = 0; this.ch.actionLen = 0.6; return; }
    const k = rand(3.8, 4.8) * (A && A.id === 'retiree' ? 0.75 : 1);
    if (this.ch.startRagdoll({ kind: 'car', ix: ux * k, iy: rand(1.7, 2.4), iz: uz * k })) { this._diving = v; this.vx = this.vz = 0; this.evadeT = 0; this._dodged = null; return; }
    this._evade(ux, uz, 0.55);
  }
  // a body on the ground or mid-dive is struck by a car (charphys.js reports it): the car does the damage
  _ragCarHit(v, s) {
    if (this.dead || this.invincible || G.time - (this._carDmgT || -9) < 0.8 || s < 3) return;
    this._carDmgT = G.time; this._diving = null;
    const by = v.isPlayer ? G.player : v.driver, dx = this.x - v.x, dz = this.z - v.z, l = Math.hypot(dx, dz) || 1;
    this.damage((s - 2) * 6 * clamp(v.mass || 1, 0.6, 3), by, 'car', dx / l, dz / l);
    if (v.isPlayer && G.police && !this.dead) G.police.crime(this.role === 'cop' ? 'hitCop' : 'hitPed', this.x, this.z);
  }
  // back on their feet after a dive or a hop aside: shaken, angry, or gone
  _afterDive(v) {
    const P = G.player; if (this.dead || this.role !== 'civ' || this.state === 'attack') return;
    const mine = v && v.isPlayer;
    if (this.temper === 'timid' || chance(0.25)) { this.flee(v ? v.x : P.x, v ? v.z : P.z, rand(4, 8)); this.say(this._carBark(), true); return; }
    if (mine && this.temper === 'hothead' && P.inVehicle && P.vehicle.speed < 2 && Math.hypot(P.x - this.x, P.z - this.z) < 14) { this.attack(P); this.say('rage', true); return; }
    this._idleAt(chance(0.5) ? 'argue' : 'shrug', rand(1.5, 3), v ? Math.atan2(v.x - this.x, v.z - this.z) : null);
    this.say(this._carBark(), true);
  }

  update(dt, near, pdist) {
    const ch = this.ch, P = G.player; let real = -1; this._near = near; this._pd = pdist;
    // a fight that cannot end because one of them is inside a wall: looked at once a second or so
    if ((this.hostile || this.persist) && !this.vehicle && !this.hidden && (this._solT = (this._solT || Math.random()) - dt) < 0) { this._solT = 0.9 + Math.random() * 0.4; if (!this.ragdoll && this.state !== 'scripted' && this.state !== 'down' && G.col.pointBlocked(this.x, this.z, 0.04, this.y + 0.6, this.y + 1.4)) { this._solN = (this._solN || 0) + 1; if (this._solN >= 2) { this._solN = 0; this._unwedge(); } } else this._solN = 0; }
    if (this._joinAt && G.time > this._joinAt) { const t = this._joinT; this._joinAt = 0; if (!this.dead && this.state !== 'attack' && t && !t.dead) { this.attack(t); if (this.onAlert) { const f = this.onAlert; this.onAlert = null; f(this); } } } // the call reaches him
    if (this.reloadT > 0 && this.state !== 'attack') { this.reloadT = 0; this.clip = this._clipOf(); ch.reload = undefined; this.rushing = false; this.rushT = 0; } // a fight ended from outside (police.js stands units down)
    this.stateT += dt; if (this.barkT > 0) this.barkT -= dt; if (this.diveCd > 0) this.diveCd -= dt; if (this.dodgeCd > 0) this.dodgeCd -= dt; if (this.scareT > 0) this.scareT -= dt; if (this.tackleCd > 0) this.tackleCd -= dt; if (this.panicT > 0) this.panicT -= dt;
    if (this._in) { this._comeIn(dt); return; }
    if (this.vehicle) { const v = this.vehicle; this.x = v.x; this.y = v.y; this.z = v.z; this.yaw = v.yaw; if (!this.hidden) { ch.x = v.x - Math.sin(v.yaw) * 0.32; ch.z = v.z - Math.cos(v.yaw) * 0.32; ch.y = v.y + 0.28; ch.yaw = v.yaw; ch.anim = this.dead ? 'dead' : 'ride'; } else { ch.x = this.x; ch.z = this.z; ch.y = this.y; } if (this.dead) this.deadT += dt; return; }
    if (ch.physBusy && !this.dead) { // charphys.js owns the body: follow it, and pick the AI up again once it is back on its feet
      const r = ch.ragdollPos(); if (r) { this.x = r.x; this.z = r.z; this.y = r.y; if (r.yaw !== undefined) this.yaw = r.yaw; }
      this.vx = this.vz = this.vy = 0; this.air = false; this.downT = 0; this.stagT = 0; this._phys = true; return;
    }
    if (this._phys) { this._phys = false; if (this._diving) { const v = this._diving; this._diving = null; this._afterDive(v); } else if (!this.dead && this.role === 'civ' && this.state !== 'attack') this.flee(P.x, P.z); }
    if (this.ch.ragdoll && (this.air || this.dead || this.downT > 0)) { const r = this.ch.ragdollPos(); if (r) { this.x = r.x; this.z = r.z; } }
    if (this.air && this.ch.ragdolling) { // the ragdoll carries the body; land when it does
      this.x = this.ch._rag.x; this.z = this.ch._rag.z; this.y = Math.max(M.groundHeight(this.x, this.z, this.y), M.waterAt(this.x, this.z) - 1.4);
      if (this.ch._rag.t > 0.6 && (this.ch._rag.calm > 0.25 || this.ch._rag.t > 2.2)) { this.air = false; this.vx = this.vz = this.vy = 0; if (!this.dead) this.downT = 1.0; ch.anim = 'dead'; ch.deathDir = 1; }
      return;
    }
    if (this.air) {
      this.vy -= 19 * dt; this.x += this.vx * dt; this.z += this.vz * dt; this.y += this.vy * dt;
      _p.x = this.x; _p.z = this.z; if (G.col.resolveCircle(_p, this.radius, this.y + 0.3, this.y + 1.2)) { this.vx *= 0.3; this.vz *= 0.3; } this.x = _p.x; this.z = _p.z;
      const gh = Math.max(M.groundHeight(this.x, this.z, this.y), M.waterAt(this.x, this.z) - 1.4);
      if (this.y <= gh) { this.y = gh; this.air = false; this.vy = 0; if (!this.dead) { this.downT = 1.2; ch.anim = 'dead'; ch.deathDir = 1; } else { ch.anim = 'dead'; } this.vx *= 0.3; this.vz *= 0.3; }
      this._syncCh(); return;
    }
    if (this.dead && this.ch.ragdoll) { this.deadT += dt; this.vx = this.vz = 0; this.y = Math.max(M.groundHeight(this.x, this.z, this.y), M.waterAt(this.x, this.z) - 1.2); return; }
    if (this.dead) { this.deadT += dt; this.vx = damp(this.vx, 0, 6, dt); this.vz = damp(this.vz, 0, 6, dt); this.x += this.vx * dt; this.z += this.vz * dt; this.y = Math.max(M.groundHeight(this.x, this.z, this.y), M.waterAt(this.x, this.z) - 1.2); this._syncCh(); return; }
    if (this.downT > 0) { this.downT -= dt; this.vx = this.vz = 0; if (this.downT <= 0) { if (ch.ragdoll) { const r = ch.ragdollPos(); this.x = r.x; this.z = r.z; this.y = M.groundHeight(this.x, this.z, this.y); ch.x = this.x; ch.z = this.z; ch.y = this.y; ch.stopRagdoll(0.4); } ch.anim = 'stagger'; ch.actionT = 0; this.stagT = 0.4; if (this.role === 'civ' && this.state !== 'attack') this.flee(P.x, P.z); } this._syncCh(); return; }
    if (this.stagT > 0) { this.stagT -= dt; this.vx = damp(this.vx, 0, 6, dt); this.vz = damp(this.vz, 0, 6, dt); this._integrate(dt, near); this._syncCh(); return; }
    if (this.evadeT > 0) { // diving clear
      this.evadeT -= dt; this._moveTo(this.x + this.evx * 6, this.z + this.evz * 6, this.runSpeed * 1.3, dt, true, true); this._integrate(dt, near);
      if (!this.dead && !this.air) { if (this._roll > 0) { this._roll -= dt; ch.anim = 'roll'; } else ch.anim = 'sprint'; ch.speed = this.speed; }
      if (this.evadeT <= 0) { this._roll = 0; if (this._dodged) { const v = this._dodged; this._dodged = null; if (this.role === 'civ' && this.state !== 'attack' && this.state !== 'flee' && this.state !== 'cower') this._afterDive(v); } }
      this._syncCh(); return;
    }
    if (near) { this.awareT -= dt; if (this.awareT <= 0) { this.awareT = 0.12; this._carCheck(pdist); } }
    if (this._glanceT > 0) { this._glanceT -= dt; const L = this._lkp; if (this._glanceT <= 0 || this.state !== 'walk') { this._glanceT = 0; if (ch.lookAt === L) ch.lookAt = null; } else if (ch.lookAt === L) { L.x = P.x; L.y = P.y + 1.6; L.z = P.z; } }

    let anim = 'idle';
    switch (this.state) {
      case 'walk': anim = this._walk(dt, near, pdist); break;
      case 'stand': {
        this._halt(dt); anim = this.idleAnim || 'idle'; if (this.faceTarget) this.yaw = dampAngle(this.yaw, Math.atan2(this.faceTarget.x - this.x, this.faceTarget.z - this.z), 6, dt); if (this.guard) this._guardLook(dt, pdist);
        if (this.sqUntil) { // squared up: crowd him and it is on; walk away and he lets it go with a word
          if (pdist < 1.7 && this.stateT > 0.8 && !P.inVehicle) { this.sqUntil = 0; this.faceTarget = null; this.attack(P); this.say('fight', true); }
          else if (G.time > this.sqUntil) { this.sqUntil = 0; this.faceTarget = null; this.idleAnim = null; if (pdist < 9) this.say('insult', true); this.block = null; this.setState('walk'); }
        }
        break;
      }
      case 'scripted': { anim = this.idleAnim || (/^(walk|run|sprint|jog|runGun|walkGun|panic)$/.test(ch.anim) ? 'idle' : ch.anim); this.vx = this.vz = 0; break; } // (held in place: never left running on the spot)
      case 'idle': { this._halt(dt); anim = this.idleAnim || 'idle'; if (this.faceYaw !== undefined && this.faceYaw !== null) this.yaw = dampAngle(this.yaw, this.faceYaw, 5, dt); if (this.faceTarget && this.afterIdle) this.yaw = dampAngle(this.yaw, Math.atan2(this.faceTarget.x - this.x, this.faceTarget.z - this.z), 6, dt);
        if (this.stateT > this.idleTime) { this.faceYaw = null; this.block = null; this.idleAnim = null; this.faceTarget = null; const then = this.afterIdle; this.afterIdle = null; if (then === 'flee') { this.flee(P.x, P.z, rand(6, 10)); this.panicT = 3; } else this.setState('walk'); } break; }
      case 'flee': { // run the open way out, away from the trouble (pednav.js), looking back now and then
        if (near && this.stateT > 1 && this._stuck(dt)) { this.stuckN = 0; this.cower(rand(4, 8)); break; } // nowhere left to run: down in the corner
        let dx = this.x - this.fleeX, dz = this.z - this.fleeZ; const d = Math.hypot(dx, dz) || 1;
        if (near) { this.fleeHT -= dt; if (this.fleeHT <= 0) { this.fleeHT = rand(0.45, 0.8); fleeHeading(this, this.fleeX, this.fleeZ, _fh); this.fhx = _fh.x; this.fhz = _fh.z; } dx = this.fhx; dz = this.fhz; } else { dx /= d; dz /= d; }
        this._moveTo(this.x + dx * 10, this.z + dz * 10, this.fleeWalk ? this.walkSpeed * 1.5 : this.runSpeed, dt, true, true); anim = this.fleeWalk ? 'walk' : this.panicT > 0 ? 'panic' : 'run';
        ch.lookAt = this.stateT < 1.2 || (this.stateT % 3.2 > 2.6) ? (this._lkp || (this._lkp = { x: 0, y: 0, z: 0 })) : null; if (ch.lookAt) { ch.lookAt.x = this.fleeX; ch.lookAt.y = this.y + 1.4; ch.lookAt.z = this.fleeZ; }
        const wc = this.wantCall && G.time - this.wantCall.t < 25 ? this.wantCall : null; // police.js: a witness who means to phone it in, once clear
        if (this.stateT > (wc ? Math.min(this.fleeTime || 10, 3.5) : this.fleeThen === 'call' ? Math.min(this.fleeTime || 10, 5) : this.fleeTime || 10) || d > 85) { this.block = null; if (wc && !this.dead) { this.wantCall = null; this.fleeThen = null; this.callCops(wc.type, wc.x, wc.z); } else if (this.fleeThen === 'call' && !this.dead) { this.fleeThen = null; this.callCops(this.alarmKind || 'shooting', this.fleeX, this.fleeZ); } else this.setState('walk'); }
        break;
      }
      case 'hide': { // behind a car or a bin, down low, until the shooting stops
        const c = this.cover; if (!c) { this.flee(this.hideX, this.hideZ); break; }
        const dd = Math.hypot(c.x - this.x, c.z - this.z), quiet = G.time - (G.peds.lastShotT || -99);
        if (dd > 0.45 && this.stateT < 6) { this._moveTo(c.x, c.z, this.runSpeed, dt); anim = 'panic'; }
        else { this._halt(dt, 12); this.yaw = dampAngle(this.yaw, Math.atan2(this.hideX - this.x, this.hideZ - this.z), 5, dt); anim = 'cower'; if (pdist < 12 && chance(dt * 0.3)) this.say('cower'); }
        const close = pdist < 5 && !P.inVehicle;
        if (close || (c.kind === 'veh' && !this._coverValid(c)) || (this.stateT > this.fleeTime && quiet > 3.5) || this.stateT > 30) {
          this._dropCover(); if (close && chance(0.5)) { this.cower(rand(3, 6)); this.say('cower', true); } else { this.flee(this.hideX, this.hideZ, rand(6, 10)); this.fleeThen = chance(0.35) ? 'call' : null; }
        }
        break;
      }
      case 'call': { // phoning it in: a few steps back first, then half turned away, glancing back at the scene
        if (this.stateT < (this.callBack || 0) && pdist < 14) { const ax = this.x - P.x, az = this.z - P.z, al = Math.hypot(ax, az) || 1; this._moveTo(this.x + ax / al * 4, this.z + az / al * 4, this.walkSpeed * 1.3, dt, true, true); anim = 'walk'; }
        else { this._halt(dt); anim = 'phone'; this.yaw = dampAngle(this.yaw, Math.atan2(this.callX - this.x, this.callZ - this.z) + 0.9, 3, dt); }
        if (chance(dt * 0.2) && pdist < 15) this.say(GUN_CALL[this.callKind] ? 'callCops' : pick(CALL_PLAIN));
        if (pdist < 6 && !P.inVehicle && P.ch.weapon !== 'none') { this._dropCall(); this.flee(P.x, P.z, rand(6, 10)); this.panicT = 3; this.say('flee', true); break; } // he is coming over: run
        // a gun pointed at them: the phone comes down
        if (P.aiming && !P.inVehicle && pdist < 30 && G.combat && G.combat.current().ranged) { const ax = this.x - P.x, az = this.z - P.z, al = Math.hypot(ax, az) || 1; if ((ax * Math.sin(P.yaw) + az * Math.cos(P.yaw)) / al > 0.9 && G.col.lineOfSight(P.x, P.y + 1.4, P.z, this.x, this.y + 1.4, this.z)) { this._dropCall(); this.scareT = rand(6, 9); if (pdist < 9) { this._handsUp(rand(2.5, 4)); this.say('cower', true); } else { this.flee(P.x, P.z, rand(6, 10)); this.panicT = 3; this.say('stare', true); } break; } }
        if (this.stateT > this.callDur) { this._callDone(); this.block = null; this.setState('walk'); }
        break;
      }
      case 'cower': { anim = 'cower'; this.vx = this.vz = 0; if (this.stateT > (this.fleeTime || 6)) { this.flee(P.x, P.z, 6); } if (chance(dt * 0.25) && pdist < 6) this.say('cower'); break; }
      case 'goto': {
        const d = this._moveTo(this.tx, this.tz, this.goRun ? this.runSpeed : this.walkSpeed, dt); anim = this.goRun ? 'run' : 'walk';
        if (this.guard && this.hostile) { this._guardLook(dt, pdist); if (this.state !== 'goto') return; }
        if (d < this.gotoTol || this.stateT > (this.goMax || 30)) { const cb = this.goCb; this.goCb = null; this.vx = this.vz = 0; this.setState('stand'); if (cb) cb(this); }
        break;
      }
      case 'thru': { // the last step in at a door (or the first one out): straight through it, the wall and the glass do not count
        const dx = this.tx - this.x, dz = this.tz - this.z, d = Math.hypot(dx, dz), st = Math.min(d, this.walkSpeed * dt); this.vx = this.vz = 0;
        if (d > 1e-3) { this.x += dx / d * st; this.z += dz / d * st; this.yaw = dampAngle(this.yaw, Math.atan2(dx, dz), 10, dt); }
        this.y = damp(this.y, M.groundHeight(this.x, this.z, this.y), 20, dt); ch.anim = 'walk'; ch.speed = this.walkSpeed; this._syncCh();
        if (d - st < 0.05 || this.stateT > 4) { const cb = this.goCb; this.goCb = null; this.setState('stand'); if (cb) cb(this); }
        return;
      }
      case 'follow': anim = this._follow(dt); if (this.vehicle) return; break;
      case 'attack': anim = this._attack(dt, pdist, near); break;
      case 'arrest': anim = this._arrest(dt, pdist); break;
      case 'act': {
        if (!this.act || this.act.done) { if (this.act) { this.act = null; this.restoreHold(); } this.block = null; this.setState('walk'); break; }
        anim = this.act.tick(this, dt, pdist);
        if (this._pinned && this.state === 'act') { this.vx = this.vz = 0; ch.anim = anim; ch.speed = 0; this._syncCh(); return; }
        break;
      }
      case 'group': anim = this._group(dt, pdist); break;
      case 'wait': anim = this._waitCross(dt); break;
      case 'gawk': {
        const dd = Math.hypot(this.gx - this.x, this.gz - this.z);
        if (dd > this.gDist + 0.9) { this._moveTo(this.gx, this.gz, this.walkSpeed * 1.35, dt); anim = 'walk'; }
        else { this._halt(dt); this.yaw = dampAngle(this.yaw, Math.atan2(this.gx - this.x, this.gz - this.z), 6, dt); anim = this.gAnim; }
        if (this.callT > 0 && this.stateT > this.callT) { this.callT = 0; this.callCops(this.alarmKind || 'shooting', this.gx, this.gz); break; }
        if (this.stateT > this.gawkT) { this.block = null; this.setState('walk'); if (this._disperse) { this._disperse = false; if (chance(0.45)) this.say('disperse'); } }
        break;
      }
      case 'sit': {
        const q = this.sitProp; this.vx = this.vz = 0; anim = 'sit';
        if (!q || !q.alive || this.stateT > this.idleTime) { this._leaveAct(); this.block = null; this.setState('walk'); break; }
        this.x = q.x + Math.sin(q.yaw) * 0.12; this.z = q.z + Math.cos(q.yaw) * 0.12; this.yaw = q.yaw; this.y = q.y;
        if (pdist < 7 && chance(dt * 0.03)) this.say(this.onPhone ? 'phone' : 'chat');
        ch.anim = anim; ch.speed = 0; this._syncCh(); return;
      }
      default: break;
    }
    if (this.perch) { const B = this.perch; this.x = clamp(this.x + this.vx * dt, B.x0 + 0.4, B.x1 - 0.4); this.z = clamp(this.z + this.vz * dt, B.z0 + 0.4, B.z1 - 0.4); this.y = B.y; if (this.state !== 'attack') this.vx = this.vz = 0; } else {
      const ox = this.x, oz = this.z; this._integrate(dt, near); const want = Math.hypot(this.vx, this.vz);
      // legs only go while the ground does: up against a wall, a desk or a crowd they stand and look for a way, not run on the spot
      if (near && dt > 0 && want > 0.7 && LEGS[anim]) { this._go = damp(this._go === undefined ? want : this._go, Math.hypot(this.x - ox, this.z - oz) / dt, 9, dt); if (this._go < want * 0.22) this._noGo = (this._noGo || 0) + dt; else if (this._go > want * 0.45) this._noGo = 0; if (this._noGo > 0.2) { anim = LEGS[anim]; real = this._go; } }
      else { this._go = undefined; this._noGo = 0; }
    }
    if (this.dead || this.air) { this._syncCh(); return; }
    if (ch.anim !== 'punch' || ch.actionT > 0.35) ch.anim = anim;
    ch.speed = real >= 0 ? real : Math.hypot(this.vx, this.vz);
    this._syncCh();
  }
  // ---- on guard. Awareness builds while they can see you (faster close up, head on, when you run or carry a gun) and
  // fades when they cannot: first a turned head, then they square up and come a few steps to look, and only then the
  // alarm. A comrade lying dead in sight, or a shot, does the same. Between times they are people with a dull job.
  _guardLook(dt, pdist) {
    if (!this.hostile) return;
    const P = G.player; if (P.dead) return;
    this.losT -= dt;
    if (this.losT <= 0) {
      this.losT = 0.2; const R = this.alertRange; let gain = 0;
      if (pdist < R) {
        const off = Math.abs(wrapAngle(Math.atan2(P.x - this.x, P.z - this.z) - this.yaw));
        if ((off < 1.9 || pdist < 7) && G.col.lineOfSight(this.x, this.y + 1.5, this.z, P.x, P.y + 1.2, P.z)) {
          const k = 1 - pdist / R, gun = !P.inVehicle && P.ch.weapon && P.ch.weapon !== 'none' && P.ch.weapon !== 'phone';
          gain = pdist < 4.5 ? 8 : (off < 1.25 ? 1 : 0.45) * (0.5 + 2.8 * k * k) * (P.crouched ? 0.5 : 1) * (P.speed > 4 ? 1.35 : P.speed < 0.5 ? 0.8 : 1) * (gun ? 1.5 : 1) * ((this._warn || 0) > G.time ? 1.7 : 1);
        }
      }
      this.aw = clamp((this.aw || 0) + (gain || ((this._warn || 0) > G.time ? -0.05 : -0.16)) * 0.2, 0, 1); if (gain) { this.awx = P.x; this.awz = P.z; }
      if (this.aw >= 1) { this.aw = 0; this.ch.lookAt = null; this.attack(P); G.peds.rally(this, P); this.say(this.faction in BARKS ? this.faction : 'thug', true); if (this.onAlert) { const f = this.onAlert; this.onAlert = null; f(this); } return; }
      if ((this._bodyT = (this._bodyT || rand(0, 1)) - 0.2) <= 0) { // one of theirs, down?
        this._bodyT = 0.9; for (const q of G.peds.list) { if (!q.dead || q.faction !== this.faction || q === this || q.deadT > 90 || (q._seenBy && q._seenBy[this.id])) continue; const d = dist2(q.x, q.z, this.x, this.z); if (d > 17 || Math.abs(wrapAngle(Math.atan2(q.x - this.x, q.z - this.z) - this.yaw)) > 1.5 && d > 4 || !G.col.lineOfSight(this.x, this.y + 1.5, this.z, q.x, q.y + 0.6, q.z)) continue;
          (q._seenBy || (q._seenBy = {}))[this.id] = 1; this.say('gangDown', true); this.aw = Math.max(this.aw, 0.62); this.awx = q.x; this.awz = q.z; if (this.homeX === undefined) { this.homeX = this.x; this.homeZ = this.z; } if (!this.holdPost && !this.perch && d > 1.8) { this._invT = G.time + 9; this._gBack = G.time + rand(9, 14); this.goTo(q.x, q.z, true, (p) => { if (p.state === 'stand') { p.idleAnim = 'kneel'; p._gK = G.time + 2.2; } }, 1.3); } for (const g of G.peds.list) if (g.guard && g.hostile && !g.dead && g.faction === this.faction && dist2(g.x, g.z, this.x, this.z) < 32) { g._warn = G.time + 40; g.aw = Math.max(g.aw || 0, 0.4); if (g !== this) { g.awx = q.x; g.awz = q.z; } } break; }
      }
    }
    const aw = this.aw || 0, ch = this.ch;
    if (aw > 0.16) { const L = this._lkp || (this._lkp = { x: 0, y: 0, z: 0 }); L.x = this.awx; L.y = this.y + 1.4; L.z = this.awz; if (!ch.lookAt) ch.lookAt = L; } else if (ch.lookAt === this._lkp) ch.lookAt = null;
    if (this.state !== 'stand') return;
    if (aw > 0.36 && this.awx !== undefined) {
      if (this._gK) { if (G.time > this._gK) { this._gK = 0; if (this.idleAnim === 'kneel') this.idleAnim = 'idle'; this.awx = this.x + rand(-12, 12); this.awz = this.z + rand(-12, 12); this.say('gangSearch'); } return; }
      if (!this.faceTarget) this.yaw = dampAngle(this.yaw, Math.atan2(this.awx - this.x, this.awz - this.z), 5, dt);
      if (!this._alert) { this._alert = true; this._idleWas = this.idleAnim; if (/smoke|phone|lean|talk|arms/.test(this.idleAnim || '')) this.idleAnim = 'idle'; this.showWeapon(true); }
      // come and look
      if (aw > 0.55 && !this.holdPost && !this.perch && G.time > (this._invT || 0)) { const d = dist2(this.awx, this.awz, this.x, this.z); if (d > 6) { this._invT = G.time + 9; if (this.homeX === undefined) { this.homeX = this.x; this.homeZ = this.z; } const k = Math.min(0.75, 9 / d); if (chance(0.5)) this.say('gangSearch'); this.goTo(this.x + (this.awx - this.x) * k, this.z + (this.awz - this.z) * k, false, null, 1); this._gBack = G.time + rand(5, 8); } }
      return;
    }
    if (this._gK && G.time > this._gK) { this._gK = 0; if (this.idleAnim === 'kneel') this.idleAnim = 'idle'; this._gy = this.yaw + rand(1.5, 3); this.say('gangSearch'); }
    if (this._alert && aw < 0.12) { this._alert = false; this.idleAnim = this._idleWas; this.showWeapon(false); }
    if (this._gBack && G.time > this._gBack && aw < 0.3) { this._gBack = 0; if (dist2(this.x, this.z, this.homeX, this.homeZ) > 1.5) { this.goTo(this.homeX, this.homeZ, false, null, 0.8); return; } }
    this._guardIdle(dt);
  }
  // a look the other way, a turn round the post, a word with the next man
  _guardIdle(dt) {
    if (this.faceTarget || this.holdPost || this.perch || this.sqUntil || G.mode !== 'play' || this._alert) return;
    if (this._gy !== undefined) this.yaw = dampAngle(this.yaw, this._gy, 2.2, dt);
    if ((this._gT = (this._gT ?? rand(2, 9)) - dt) > 0) return; this._gT = rand(5, 13);
    if (this.homeX === undefined) { this.homeX = this.x; this.homeZ = this.z; this.homeYaw = this.yaw; }
    const hy = this.homeYaw ?? this.yaw, r = Math.random();
    let mate = null; for (const q of G.peds.list) if (q !== this && q.guard && q.hostile && !q.dead && q.faction === this.faction && q.state === 'stand' && dist2(q.x, q.z, this.x, this.z) < 3.8) { mate = q; break; }
    if (mate && r < 0.4) { this._gy = Math.atan2(mate.x - this.x, mate.z - this.z); mate._gy = this._gy + Math.PI; if (!this._gA) { this._gA = this.idleAnim || 'idle'; } this.idleAnim = 'talk'; this._gT = rand(4, 8); return; }
    if (this._gA) { this.idleAnim = this._gA; this._gA = null; }
    if (r < 0.52) { this._gy = hy + rand(-1.3, 1.3); return; }
    if (r < 0.68) { this._gA = this.idleAnim || 'idle'; this.idleAnim = pick(['arms', 'arms', 'smoke', 'phone']); this._gT = rand(5, 9); return; }
    for (let k = 0; k < 6; k++) { const a = rand(0, TAU), d = rand(1.8, 4.6), x = this.homeX + Math.sin(a) * d, z = this.homeZ + Math.cos(a) * d; if (G.col.pointBlocked(x, z, 0.45, this.y + 0.3, this.y + 1.6) || !G.col.lineOfSight(this.x, this.y + 0.9, this.z, x, this.y + 0.9, z) || Math.abs(M.groundHeight(x, z, this.y) - this.y) > 0.4) continue; const w = this.walkSpeed; this.goTo(x, z, false, (p) => { p._gy = hy + rand(-0.9, 0.9); }, 0.4); void w; break; }
  }

  // ================================================================ combat
  // Gunfights: gangs, mission goons, guards, armed civilians and police on foot all run this. Combat states (cs):
  //   engage  look for cover; fight in the open until one turns up    move   run to the chosen cover (snap shots)
  //   hide    tucked in behind it: waiting for a firing slot, reloading, bounding forward when it is our job
  //   peek    up over low cover or leaning out at the edge, firing     blind  gun over the top without looking
  //   throw   a grenade or a molotov (only fighters issued one)        rush   charging, firing on the move
  //   open    no cover worth having: strafe and shoot                  hunt / search  go to the last sighting, sweep
  // Peds._squads() groups fighters by side and enemy and hands out jobs (assault, flank, support), firing slots, attack
  // tokens (only two or three fighters at a time are really aiming at the player; the rest suppress), the grenade
  // timer, and flanks round cover the player has dug in behind. Each fighter carries a magazine and reloads, ideally in
  // cover; accuracy settles over the first seconds on a target and is poor on the move (_aimK).
  // Hooks for other systems (police.js adds police tactics this way):
  //   p.tactics = { cover(p, o)  adjust the cover-search options before each search (see findCover),
  //                 think(p, dt) return true to take over this tick (put the pose in p.tacAnim) }
  //   p.holdPost (stay within 5 m of home), p.coverBias (a vehicle to prefer), G.police.searchPoint (hunting a suspect),
  //   G.peds.tokenCap = (squad, rangedCount) => n   how many of a squad may aim to hit the player at once (squad.key
  //   is 'faction>P', e.g. 'police>P'); return 0 / undefined for the default of 2 (3 for six or more)
  _bark(gang, cop) { return this.say(this.role === 'cop' ? cop : gang); }
  _endAttack() {
    this.target = null; this._dropCover(); this.showWeapon(false); this.cs = null; this.squad = null; if ((this.role === 'civ' && !this.persist && !this.guard) || (this.role === 'cop' && G.police && G.police.level === 0)) this.hostile = false; // (a street scuffle that is over is over, and an officer who has stood down is no target)
    this.rushing = false; this.rushT = 0; this.reflank = null; this.wantThrow = false; this.hasTok = false; this.blockT = 0; this.windT = 0; if (this.reloadT > 0) { this.reloadT = 0; this.clip = this._clipOf(); } this.ch.reload = undefined;
    if (this.followPlayer) this.setState('follow');
    else if (this.beat) { this.block = null; this.setState(this.leader ? 'group' : 'walk'); }
    else if (this.role === 'cop' || this.persist || this.guard) {
      if (this.guard && this.homeX !== undefined && Math.hypot(this.x - this.homeX, this.z - this.homeZ) > 3) this.goTo(this.homeX, this.homeZ, false, null, 1.2); else this.setState('stand');
    } else { this.block = null; this.setState('walk'); }
    return 'idle';
  }
  // refresh what we know: do we see the target, where was it last, has our cover been flanked
  _look(t, d) {
    const now = G.time, c = this.cover, inCover = c && (this.cs === 'hide' || this.cs === 'peek' || this.cs === 'blind');
    const ox = inCover ? c.px : this.x, oz = inCover ? c.pz : this.z, oy = this.y + (inCover && c.low ? 1.62 : 1.5);
    const see = d < 110 ? canSee(ox, oy, oz, t) : 0, s = this.squad;
    this.losQ = see || 1;
    if (see) {
      if (!this.los) { // eyes back on: the aim starts over, unless he only ducked for a moment and the target has not moved far
        if (now - this.seenAt > 4) this._bark('gangFound', 'copFound');
        if (now - this.seenAt > 1.2) this.losSince = now - (now - this.seenAt < 6 && Math.hypot(t.x - this.lkx, t.z - this.lkz) < 4 ? Math.min(this.aimMem || 0, 1.6) * 0.75 : 0);
      }
      this.los = true; this.lkx = t.x; this.lkz = t.z; this.seenAt = now;
      if (s) { s.lkx = t.x; s.lkz = t.z; s.seenAt = now; }
    } else {
      if (this.los) this.aimMem = now - this.losSince;
      this.los = false;
      if (s && s.seenAt > this.seenAt + 0.8) { this.lkx = s.lkx; this.lkz = s.lkz; this.seenAt = s.seenAt - 0.8; } // a squadmate called it out
    }
    this._losT = this.los ? now - this.losSince : -1;
    if (inCover) { // is the thing we are hiding behind still between us and them?
      let open;
      if (c.kind === 'prop') { const q = c.ref, ax = c.x - q.x, az = c.z - q.z, bx = q.x - t.x, bz = q.z - t.z; open = (ax * bx + az * bz) < 0.45 * Math.hypot(ax, az) * Math.hypot(bx, bz); }
      else open = d < 60 && canSee(c.x, this.y + (c.low ? 0.8 : 1.4), c.z, t);
      c.flankN = open ? (c.flankN || 0) + 1 : 0; c.flanked = c.flankN >= 2;
      if (c.flanked && !c.called) { c.called = true; this._bark('gangFlank', 'copCover'); }
    }
  }
  // ---- a gunman on a roof (perch: the roof's box and height). He works the edge that looks down on the target: steps up
  // to it and shoots, drops back out of sight to reload or when shot at, tries another stretch of it when he sees nothing.
  _perchFight(dt, t, d, w) {
    const B = this.perch, ch = this.ch, now = G.time, reloading = this._reloadTick(dt); if (this.suppT > 0) this.suppT -= dt;
    const want = Math.atan2(t.x - this.x, t.z - this.z), cl = (v, a, b) => Math.max(a, Math.min(b, v)), I = 0.55;
    if (this.clip === undefined) this.clip = this._clipOf();
    if (!B.pt || now > B.until || (!this.los && now > B.try)) {
      B.up = !(B.up && this.los) && !reloading && !(this.suppT > 0.4); B.until = now + (B.up ? rand(2.2, 4) : rand(0.9, 1.8)); B.try = now + rand(1.6, 2.6);
      if (B.up || !B.pt) { // the stretch of parapet with the best look at him, not far from the last one
        let bs = -1e9, b = null; for (let k = 0; k < 7; k++) {
          const a = want + (k ? rand(-1.3, 1.3) : 0), L = 40, ex = cl(this.x + Math.sin(a) * L, B.x0 + I, B.x1 - I), ez = cl(this.z + Math.cos(a) * L, B.z0 + I, B.z1 - I);
          const go = Math.hypot(ex - this.x, ez - this.z), m = go > 9 ? 9 / go : 1, x = this.x + (ex - this.x) * m, z = this.z + (ez - this.z) * m;
          const sc = (canSee(x, B.y + 1.5, z, t) ? 10 : 0) - Math.hypot(x - this.x, z - this.z) * 0.35 + rand(0, 1); if (sc > bs) { bs = sc; b = { x, z }; }
        }
        B.pt = b;
      }
    }
    const cx = (B.x0 + B.x1) / 2, cz = (B.z0 + B.z1) / 2, cd = Math.hypot(cx - B.pt.x, cz - B.pt.z) || 1, bk = B.up ? 0 : Math.min(1.7, cd);
    const gx = B.pt.x + (cx - B.pt.x) / cd * bk, gz = B.pt.z + (cz - B.pt.z) / cd * bk, dx = gx - this.x, dz = gz - this.z, dd = Math.hypot(dx, dz);
    const sp = dd > 0.2 ? Math.min(2.9, dd * 4) : 0; this.vx = damp(this.vx, sp ? dx / dd * sp : 0, 10, dt); this.vz = damp(this.vz, sp ? dz / dd * sp : 0, 10, dt);
    this.yaw = dampAngle(this.yaw, want, 10, dt); ch.aimPitch = clamp(Math.atan2((t.y + 1.1) - (this.y + 1.4), Math.max(1, d)), -0.9, 0.6);
    this.low = !B.up && dd < 0.5; if (B.up && dd < 0.5) this._fire(dt, t, w, want, 1, false);
    return dd > 0.35 ? 'strafe' : this.low ? 'coverLow' : 'aim';
  }
  _coverValid(c) {
    if (c.kind === 'veh') { const v = c.ref; if (v.removed || v.burning > 0 || v.speed > 2.5 || Math.abs(v.x - c.vx) + Math.abs(v.z - c.vz) > 0.9) return false; }
    else if (c.kind === 'prop') { if (!c.ref.alive) return false; }
    return true;
  }
  _seekCover(t, kd, prefD) {
    const o = _opt, sq = this.squad;
    o.r = this.holdPost ? 5 : 17; o.minD = this.holdPost ? 0 : Math.min(6, prefD * 0.5); o.maxD = Math.max(prefD + 24, 50); o.prefD = prefD; o.ar = 0; o.fx = undefined; o.away = false; o.curD = kd; o.fn = null;
    o.bias = this.coverBias || null; o.skip = t.inVehicle ? t.vehicle : (t.vehicle || null); o.los = this.los || (sq && G.time - sq.seenAt < 1.5); o.bad = this.badCover; o.side = 1;
    if (this.holdPost) { o.ax = this.homeX ?? this.x; o.az = this.homeZ; o.ar = 5.5; o.maxD = 400; }
    else if (this.retreat) { o.away = true; o.minD = Math.min(kd + 2, 42); o.maxD = kd + 28; o.prefD = kd + 10; o.r = 24; o.los = false; }
    else if (this.advancing) { o.maxD = Math.max(7, kd - 3); o.prefD = Math.max(7, kd - 9); o.r = 20; }
    else if (this.reflank) { o.fn = this.reflank; o.prefD = Math.max(8, Math.min(prefD, 16)); o.minD = 5; o.r = 30; o.los = true; if (sq) { o.fx = sq.fx; o.fz = sq.fz; o.side = this.flankSide; } } // round the side of the car he is hiding behind
    else if (this.role2 === 'flank' && sq && !this.didFlank) { o.fx = sq.fx; o.fz = sq.fz; o.side = this.flankSide; o.prefD = Math.max(9, prefD * 0.8); o.r = 28; }
    if (this.tactics && this.tactics.cover) this.tactics.cover(this, o); // police.js and friends adjust the search
    return findCover(this, this.lkx, this.lkz, t.y, o);
  }
  _attack(dt, pdist, near) {
    const t = this.target;
    if (!t || t.dead || t.removed) return this._endAttack();
    const dx = t.x - this.x, dz = t.z - this.z, d = Math.hypot(dx, dz), w = WEAPONS[this.weapon] || WEAPONS.fists;
    this.losT -= dt; if (this.losT <= 0) { this.losT = 0.26 + (this.id % 5) * 0.02; this._look(t, d); }
    if (this.tactics && this.tactics.think && this.tactics.think(this, dt)) return this.tacAnim || 'aim';
    if (w.melee) { this.low = false; return this._melee(dt, t, d, w, dx, dz); }
    if (this.perch) return this._perchFight(dt, t, d, w);
    return this._gunfight(dt, t, d, w, near);
  }
  // ---- shooting. How well a fighter shoots right now: the aim settles over the first seconds on a target, is poor on
  // the move or when hurt, and only the fighters holding one of the squad's attack tokens are really trying to hit
  // the player; the others fire to keep his head down (rounds that crack past and chip the cover beside him).
  _aimK(t) {
    const w = WEAPONS[this.weapon] || WEAPONS.pistol, ramp = w.cls === 'rifle' ? 1.3 : w.cls === 'shotgun' ? 0.9 : w.cls === 'smg' ? 1.5 : 1.8;
    let k = clamp(0.3 + 0.7 * (G.time - (this.losSince || 0)) / ramp, 0.3, 1);
    if (this.speed > 1.3) k *= 0.5;
    if (t === G.player && this.squad && this.squad.tokens && !this.hasTok) k *= 0.5;
    if (this.health < this.maxHealth * 0.4) k *= 0.8;
    return k;
  }
  _clipOf() { const w = WEAPONS[this.weapon]; return w && w.clip ? Math.max(2, Math.round(w.clip * (w.cls === 'pistol' ? 1 : 0.85))) : 12; }
  _startReload() {
    const w = WEAPONS[this.weapon]; if (!w || !w.ranged || this.reloadT > 0) return;
    this.reloadLen = this.reloadT = (w.reload || 1.6) * rand(1.15, 1.5); this.burst = 0;
    if (chance(0.6)) this._bark('gangReload', 'copCover');
    if (this.squad) this.squad.suppressUntil = Math.max(this.squad.suppressUntil, G.time + 1.6); // cover me
  }
  _reloadTick(dt) {
    if (!(this.reloadT > 0)) return false;
    this.reloadT -= dt; this.ch.reload = clamp(1 - this.reloadT / this.reloadLen, 0, 1);
    if (this.reloadT <= 0) { this.reloadT = 0; this.clip = this._clipOf(); this.ch.reload = undefined; return false; }
    return true;
  }
  // one trigger pull (or a blind burst toward the last known spot), then the wait before the next
  _fire(dt, t, w, want, acc, quick) {
    this.fireT -= dt;
    if (this.reloadT > 0 || this.fireT > 0 || Math.abs(wrapAngle(want - this.yaw)) > 0.35) return;
    if (this.clip === undefined) this.clip = this._clipOf();
    if (this.clip <= 0) { this._startReload(); return; }
    const k = this._aimK(t); this.aimKv = k;
    if (this.los) G.combat.npcShoot(this, t, this.weapon, this.accuracy * acc * k * (this.losQ || 1)); // half as likely to hit someone mostly behind a car
    else G.combat.npcBlindFire(this, this.lkx, t.y + 1.1, this.lkz, this.weapon);
    this.clip--;
    if (w.auto) { if (this.burst <= 0) this.burst = randInt(3, 5); this.burst--; this.fireT = this.burst > 0 ? w.rate * 1.3 : quick ? rand(0.85, 1.5) : rand(1.2, 2.4); }
    else this.fireT = w.rate * (quick ? rand(2.0, 3.4) : rand(2.4, 4.2));
    if (this.clip <= 0) this.fireT = Math.max(this.fireT, 0.3);
  }
  // fighting with nothing to hide behind: close to a useful range, keep moving sideways
  _openFight(dt, t, d, w, want, kd) {
    const ch = this.ch, far = Math.min(24, w.range * 0.6);
    this.strafeT -= dt; if (this.strafeT <= 0) { this.strafeT = rand(1.2, 3); this.strafe = chance(0.5) ? 1 : -1; if (chance(0.25)) this.strafe = 0; }
    if (!this.los || d > far) {
      if (this.holdPost && kd < 45) { this._halt(dt); this.yaw = dampAngle(this.yaw, want, 10, dt); return 'aim'; }
      if (kd < 2.5) { this._halt(dt); this.yaw = dampAngle(this.yaw, want, 10, dt); return 'aim'; }
      this._moveTo(this.lkx, this.lkz, this.runSpeed, dt, true); return 'runGun';
    }
    const fx = (t.x - this.x) / d, fz = (t.z - this.z) / d, sx = -fz * this.strafe, sz = fx * this.strafe;
    let mx = sx * 1.6, mz = sz * 1.6;
    if (d < 6) { mx -= fx * 2.4; mz -= fz * 2.4; }
    if (this.reloadT > 0) { mx = sx * 2.6 - fx * 1.2; mz = sz * 2.6 - fz * 1.2; } // reloading in the open: back off sideways
    if (this.holdPost) { mx *= 0.3; mz *= 0.3; }
    this.vx = damp(this.vx, mx, 8, dt); this.vz = damp(this.vz, mz, 8, dt); this.yaw = dampAngle(this.yaw, want, 12, dt);
    ch.aimPitch = clamp(Math.atan2((t.y + 1.1) - (this.y + 1.4), d), -0.6, 0.6);
    this._fire(dt, t, w, want, 1, false);
    return Math.hypot(mx, mz) > 0.5 ? 'strafe' : 'aim';
  }
  // which side of us the cover's edge is (for the lean and the blind-fire pose): +1 right, -1 left of facing the threat
  _coverSide(c, want) { const rx = -Math.cos(want), rz = Math.sin(want), s = (c.px - c.x) * rx + (c.pz - c.z) * rz; return Math.abs(s) < 0.15 ? (this.id & 1 ? 1 : -1) : s > 0 ? 1 : -1; }
  // a grenade or a molotov at where the target was last seen, on a real arc (combat.js npcThrow)
  _throwAt(t) {
    const kind = this.nadeKind || 'frag'; this.nades--;
    const tx = this.lkx + rand(-1.4, 1.4), tz = this.lkz + rand(-1.4, 1.4), ty = M.groundHeight(tx, tz, this.y);
    const ox = this.x + Math.sin(this.yaw) * 0.3, oy = this.y + 1.7, oz = this.z + Math.cos(this.yaw) * 0.3, dx = tx - ox, dz = tz - oz, dh = Math.hypot(dx, dz);
    const T = clamp(dh / 13 + 0.35, 0.6, 1.9), g = 18, vx = dx / T, vz = dz / T, vy = (ty + 0.1 - oy + 0.5 * g * T * T) / T;
    if (G.combat.npcThrow) G.combat.npcThrow(this, kind, ox, oy, oz, vx, vy, vz); else if (kind === 'frag' && G.combat.throwGrenade) G.combat.throwGrenade(ox, oy, oz, vx, vy, vz, this);
    if (G.peds) G.peds.thrown = (G.peds.thrown || 0) + 1;
  }
  _gunfight(dt, t, d, w, near) {
    const ch = this.ch, P = G.player, sq = this.squad, now = G.time, CR = crouch();
    const kdx = this.lkx - this.x, kdz = this.lkz - this.z, kd = Math.hypot(kdx, kdz) || 0.001;
    const want = this.los ? Math.atan2(t.x - this.x, t.z - this.z) : Math.atan2(kdx, kdz), unseen = now - this.seenAt, prefD = HOLD[this.weapon] || (WEAPONS[this.weapon] && WEAPONS[this.weapon].hold) || 14;
    this.suppT -= dt; this.coverT -= dt; this.csT -= dt; if (this.rushT > 0) this.rushT -= dt;
    this.low = false; this.hid = false; this.aimY = 0;
    if (this.clip === undefined) this.clip = this._clipOf();
    const reloading = this._reloadTick(dt);
    // targets tearing past in a car, or fights too far away to matter: no cover play
    if (!near || (t.inVehicle && t.vehicle.speed > 6)) { if (this.cover) this._dropCover(); this.cs = 'engage'; return this._openFight(dt, t, d, w, want, kd); }
    const huntAfter = this.holdPost || this.desperate ? 1e9 : this.role2 === 'support' ? 6.5 : 3.2;
    const isCopOnP = this.role === 'cop' && t === P && G.police && G.police.searchPoint;
    // wounded: break contact once and find somewhere further back
    if (!this.fellBack && this.health < this.maxHealth * 0.4 && !this.holdPost && !this.rushing && this.cs !== 'hunt' && this.cs !== 'search') {
      this.fellBack = true; this.fallback = true; this.retreat = true; this._bark('gangHit', 'copCover'); this._dropCover(); this.cs = 'engage'; this.coverT = 0; if (!this.arch) this.ch.style = { injured: 0.75, injuredSide: chance(0.5) ? 1 : -1 }; // hobbling, a hand on the wound
    }
    // charging: the last man standing, or someone who caught the target reloading in the open
    if ((this.rushing || this.rushT > 0) && this.cs !== 'throw') {
      if (this.cover) this._dropCover(); this.cs = 'rush';
      if (d > 4.5) { this._moveTo(t.x, t.z, this.runSpeed * 1.08, dt); if (this.los) { this.yaw = dampAngle(this.yaw, want, 10, dt); this._fire(dt, t, w, want, 0.75, true); } return 'runGun'; }
      this._halt(dt, 10); this.yaw = dampAngle(this.yaw, want, 12, dt); this._fire(dt, t, w, want, 1, true); if (!this.rushing && this.rushT <= 0) this.cs = 'engage'; return 'aim';
    }
    // a grenade in hand: stop, wind up, lob it
    if (this.wantThrow && this.nades > 0 && this.cs !== 'move' && this.cs !== 'throw' && !reloading && kd > 7 && kd < 34) {
      this.wantThrow = false; this.cs = 'throw'; this.csT = 0.62; ch.anim = 'throw'; ch.actionT = 0; this._bark('gangGrenade', 'copCover'); this.vx = this.vz = 0;
    }
    let anim = 'aim';
    switch (this.cs) {
      case 'throw': {
        this._halt(dt, 12); this.yaw = dampAngle(this.yaw, Math.atan2(kdx, kdz), 12, dt); anim = 'throw';
        if (this.csT <= 0.18 && !this.thrown) { this.thrown = true; this._throwAt(t); }
        if (this.csT <= 0) { this.thrown = false; this.cs = this.cover && this._coverValid(this.cover) ? 'hide' : 'engage'; this.csT = rand(0.6, 1.2); }
        break;
      }
      case 'move': {
        const c = this.cover; if (!c || !this._coverValid(c)) { this._dropCover(); this.cs = 'engage'; this.coverT = 0; anim = 'run'; break; }
        const fast = this.advancing || this.retreat || this.reflank;
        const dd = this._moveTo(c.x, c.z, this.runSpeed * (fast ? 1.15 : 1), dt); anim = fast ? 'sprint' : 'runGun';
        if (dd < 0.6) { this.cs = 'hide'; this.csT = rand(0.5, 1.2); if (this.advancing) this.csT = 0.3; if (this.reflank) this.csT = 0.15; this.advancing = false; this.retreat = false; this.reflank = null; if (this.role2 === 'flank') this.didFlank = true; this.vx *= 0.3; this.vz *= 0.3; }
        else if (this.csT <= 0 || this._stuck(dt)) { this.badCover = { x: c.x, z: c.z }; this._dropCover(); this.advancing = false; this.retreat = false; this.reflank = null; this.cs = 'open'; this.csT = 2; }
        else if (this.los && d < 17 && !this.retreat && !fast) { this.yaw = dampAngle(this.yaw, want, 6, dt); this._fire(dt, t, w, want, 0.6, true); anim = 'runGun'; } // snap shots on the run
        break;
      }
      case 'hide': {
        const c = this.cover; if (!c || !this._coverValid(c) || c.flanked) { if (c) this.badCover = { x: c.x, z: c.z }; this._dropCover(); this.cs = 'engage'; this.coverT = 0; break; }
        const dd = Math.hypot(c.x - this.x, c.z - this.z); if (dd > 0.3) this._moveTo(c.x, c.z, Math.min(2.6, dd * 4), dt, false); else this._halt(dt, 14);
        this.yaw = dampAngle(this.yaw, want, 8, dt);
        this.low = true; this.hid = c.kind !== 'wall'; ch.coverSide = this._coverSide(c, want); anim = c.low ? 'coverLow' : 'cover';
        if (unseen > huntAfter) { this.cs = 'hunt'; this._bark('gangLost', 'copSearch'); break; }
        if (!reloading && this.clip < this._clipOf() * 0.35) { this._startReload(); break; } // top up while it is quiet
        if (this.csT > 0 || reloading) break;
        if (this.suppT > 0) { // pinned: stick the gun over the top and fire blind, or stay down
          if (this.clip > 0 && unseen < 4 && chance(0.5)) { this.cs = 'blind'; this.csT = rand(0.8, 1.4); this.fireT = rand(0.05, 0.2); this.burst = 0; } else this.csT = rand(0.3, 0.6);
          break;
        }
        // between bursts: bound forward if it is our job, otherwise pop out when a firing slot is free
        if (this.role2 === 'assault' && this.peeks >= 2 && kd > prefD + 3 && !this.fallback && !this.holdPost && (!sq || now > sq.advUntil) && G.peds.coverBudget > 0) {
          G.peds.coverBudget--; this.peeks = 0; this.advancing = true;
          const c2 = this._seekCover(t, kd, prefD);
          if (c2) { this.cover = c2; this.cs = 'move'; this.csT = 7; this.stuckN = 0; this.stuckT = 0; if (sq) { sq.advUntil = now + 3.5; sq.suppressUntil = now + 2.6; } this._bark('gangCover', 'copCover'); break; }
          this.advancing = false;
        }
        if (!sq || sq.peekers < sq.slots || now < sq.suppressUntil) { if (sq) sq.peekers++; this.cs = 'peek'; this.csT = rand(1.5, 2.8) * (this.desperate ? 0.6 : 1); this.peekLosT = 0; this.burst = 0; this.fireT = Math.max(this.fireT, rand(0.25, 0.5)); }
        else if (sq && chance(0.25) && this.clip > 0 && unseen < 3) { this.cs = 'blind'; this.csT = rand(0.7, 1.1); this.fireT = rand(0.05, 0.2); this.burst = 0; } // no slot: some noise over the top anyway
        else this.csT = 0.3;
        break;
      }
      case 'blind': { // tucked in, gun up over or round the cover, not looking
        const c = this.cover; if (!c || !this._coverValid(c) || c.flanked || reloading) { this.cs = c && !c.flanked ? 'hide' : 'engage'; if (this.cs === 'engage') this._dropCover(); break; }
        this._halt(dt, 14); this.yaw = dampAngle(this.yaw, want, 8, dt); this.low = true; this.hid = c.kind !== 'wall'; ch.coverSide = this._coverSide(c, want); anim = 'blindfire';
        this.fireT -= dt;
        if (this.fireT <= 0 && this.clip > 0) {
          const ox = c.px, oz = c.pz, see = canSee(ox, this.y + 1.4, oz, t);
          if (see) G.combat.npcShoot(this, t, this.weapon, this.accuracy * 0.12); else G.combat.npcBlindFire(this, this.lkx, t.y + 1.1, this.lkz, this.weapon);
          this.clip--; this.fireT = w.auto ? w.rate * 1.6 : w.rate * rand(1.8, 2.8);
        }
        if (this.csT <= 0 || this.clip <= 0) { this.cs = 'hide'; this.csT = rand(0.6, 1.4); }
        break;
      }
      case 'peek': {
        const c = this.cover; if (!c || !this._coverValid(c) || c.flanked) { if (c) this.badCover = { x: c.x, z: c.z }; this._dropCover(); this.cs = 'engage'; this.coverT = 0; break; }
        if (reloading) { this.cs = 'hide'; break; }
        const dd = Math.hypot(c.px - this.x, c.pz - this.z);
        if (dd > 0.25) { this._moveTo(c.px, c.pz, Math.min(3.2, dd * 5 + 0.6), dt, false); anim = 'strafe'; } else this._halt(dt, 14);
        this.yaw = dampAngle(this.yaw, want, 12, dt); ch.coverSide = this._coverSide(c, want);
        if (c.low && c.h < 1.05 && CR.aimOk) { anim = dd > 0.25 ? 'strafe' : 'coverPeekLow'; this.low = true; this.aimY = 1.05; } else { this.aimY = c.low ? 1.52 : 1.25; if (dd <= 0.25) anim = c.low ? 'aim' : 'coverPeek'; }
        ch.aimPitch = clamp(Math.atan2((t.y + 1.1) - (this.y + 1.4), Math.max(1, d)), -0.6, 0.6);
        if (dd < 0.7 && (this.los || unseen < 3)) this._fire(dt, t, w, want, 1, true);
        if (this.los) this.peekLosT = 0; else this.peekLosT += dt;
        if (this.csT <= 0 || this.suppT > 0.5 || this.peekLosT > 1.6 || this.clip <= 0) {
          this.peeks++;
          if (this.peekLosT > 1.6) { // nothing to shoot at from here
            if (unseen > huntAfter) { this.cs = 'hunt'; this._bark('gangLost', 'copSearch'); break; }
            if (++this.badPeeks >= 2 && !this.holdPost) { this.badPeeks = 0; this.badCover = { x: c.x, z: c.z }; this._dropCover(); this.cs = 'engage'; this.coverT = 0; break; }
          } else this.badPeeks = 0;
          this.cs = 'hide'; this.csT = rand(0.9, 2.0) * (this.fallback || this.desperate ? 1.8 : 1) + (this.suppT > 0 ? 0.5 : 0);
          if (this.clip <= 0) this._startReload(); else if (chance(0.16)) this._bark(this.desperate ? 'gangPanic' : 'gangTaunt', 'copCover');
        }
        break;
      }
      case 'hunt': { // go and look where they were last seen
        if (this.los) { this.cs = 'engage'; this.coverT = 0; break; }
        let hx = this.lkx, hz = this.lkz;
        if (isCopOnP) { const s = G.police.searchPoint(this, _n); hx = s.x; hz = s.z; }
        const dd = this._moveTo(hx, hz, this.runSpeed * 0.92, dt); anim = 'runGun';
        if (dd < 2.6 || this._stuck(dt)) { this.cs = 'search'; this.csT = rand(16, 24); this.sx = hx; this.sz = hz; this.sp = null; this.spT = 0; this.searchN = 0; this.stuckN = 0; this._bark('gangSearch', 'copSearch'); }
        break;
      }
      case 'search': { // sweep outward around that spot, weapon up
        if (this.los) { this.cs = 'engage'; this.coverT = 0; break; }
        if (isCopOnP) { const s = G.police.searchPoint(this, _n); if (Math.hypot(s.x - this.sx, s.z - this.sz) > 9) { this.sx = s.x; this.sz = s.z; this.sp = null; } }
        this.spT -= dt;
        if (!this.sp || this.spT <= 0) {
          this.spT = rand(4, 7); this.searchN++; this.sp = this.sp || { x: 0, z: 0 };
          for (let k = 0; k < 5; k++) { const a = rand(0, TAU), r = rand(3, 5 + Math.min(12, this.searchN * 2.5)); this.sp.x = this.sx + Math.cos(a) * r; this.sp.z = this.sz + Math.sin(a) * r; if (!G.col.pointBlocked(this.sp.x, this.sp.z, 0.4, this.y + 0.3, this.y + 1.6)) break; }
        }
        const dd = Math.hypot(this.sp.x - this.x, this.sp.z - this.z);
        if (dd > 1.2) { this._moveTo(this.sp.x, this.sp.z, this.walkSpeed * 1.5, dt); anim = 'walkGun'; }
        else { this._halt(dt); this.yaw += Math.sin(now * 1.7 + this.id) * 1.6 * dt; anim = 'aim'; }
        if (this.csT <= 0 && !(isCopOnP && G.police.level > 0)) { this._bark('gangLost', 'copSearch'); return this._endAttack(); }
        break;
      }
      case 'open': {
        anim = this._openFight(dt, t, d, w, want, kd);
        if (unseen > huntAfter && kd < 3) { this.cs = 'search'; this.csT = rand(14, 20); this.sx = this.lkx; this.sz = this.lkz; this.sp = null; this.spT = 0; this.searchN = 0; this._bark('gangSearch', 'copSearch'); }
        else if (this.csT <= 0) this.cs = 'engage';
        break;
      }
      default: { // 'engage': look for cover; fight in the open until one turns up
        this.cs = 'engage';
        anim = this._openFight(dt, t, d, w, want, kd);
        if (unseen > huntAfter && !this.los) { this.cs = 'hunt'; this._bark('gangLost', 'copSearch'); break; }
        if (this.coverT <= 0 && G.peds.coverBudget > 0) {
          G.peds.coverBudget--; this.coverT = rand(1.8, 2.8);
          const c = this._seekCover(t, kd, prefD);
          if (c) {
            this.cover = c; this.cs = 'move'; this.csT = 7; this.stuckN = 0; this.stuckT = 0; this.lastX = this.x; this.lastZ = this.z;
            if ((this.role2 === 'flank' && !this.didFlank) || this.reflank) { this._bark('gangFlank', 'copCover'); if (sq) sq.suppressUntil = Math.max(sq.suppressUntil, now + 3); }
            else if (this.role === 'cop' && chance(0.4)) this.say('copCover');
          } else { this.retreat = false; this.advancing = false; this.reflank = null; if (this.role2 === 'flank') this.didFlank = true; this.cs = 'open'; this.csT = rand(2.2, 3.6); if (this.fallback && !this.noFlee && this.courage < 0.6) { this.flee(this.lkx, this.lkz, 12); return 'run'; } }
        }
        break;
      }
    }
    return anim;
  }
  // ---- fists, bats and knives. Brawlers take turns on the player: one steps in, the rest circle. A fighter in a duel
  // circles with his guard up, feints, throws short combos with a readable wind-up, blocks or slips the player's swings
  // and counters straight after. Skill (archetype, gang or not) sets how often he reads you.
  _meleeSkill() { const A = this.arch, id = A ? A.id : ''; if (this.role === 'gang') return rand(0.45, 0.8); if (this.role === 'cop') return 0.55; if (id === 'bouncer' || id === 'gymbro' || id === 'corner' || id === 'docker') return rand(0.5, 0.75); return this.temper === 'hothead' ? rand(0.3, 0.55) : rand(0.15, 0.4); }
  _strike(w, first) {
    const ch = this.ch; ch.anim = 'punch'; ch.actionT = 0; ch.punchSide *= -1;
    if (!w.blade && (w.id === 'fists' || w.fist)) ch.melee = first && this.melSkill > 0.55 && chance(0.25) ? 'kick' : ['jab', 'cross', 'hook', 'uppercut'][Math.min(3, this.combo)];
    this.windT = first ? rand(0.26, 0.34) : rand(0.17, 0.22); // the first one is telegraphed, follow-ups come quicker
    this.feint = first && chance(0.12 + this.melSkill * 0.15) ? this.windT * 0.45 : 0;
  }
  _melee(dt, t, d, w, dx, dz) {
    const ch = this.ch, P = G.player, sq = this.squad, now = G.time;
    const want = Math.atan2(dx, dz), ux = dx / (d || 1), uz = dz / (d || 1);
    this.meleeT -= dt; if (this.blockT > 0) this.blockT -= dt; if (this.counterT > 0) this.counterT -= dt;
    if (this.melSkill === undefined) this.melSkill = this._meleeSkill();
    const tv = t.inVehicle ? t.vehicle : null, reach = 1.35 + (tv ? tv.hw + 0.8 : 0);
    if (this.windT > 0) { // swing in progress: it lands at the end of the wind-up if they are still there
      this.windT -= dt; this._halt(dt, 12); this.yaw = dampAngle(this.yaw, want, 10, dt);
      if (this.feint && this.windT < this.feint) { this.feint = 0; this.windT = 0; this.combo = 0; ch.anim = 'guard'; this.backT = rand(0.25, 0.45); this.meleeT = rand(0.2, 0.5); if (G.peds) G.peds.feints = (G.peds.feints || 0) + 1; return 'guard'; } // pulled it: a feint
      if (this.windT <= 0) {
        G.combat._meleeStrike(this, w, false); if (this.role === 'civ' && t === P && G.peds) G.peds.noteBrawl(this);
        this.strikeN = (this.strikeN || 0) + 1; // (pedlife.js resolves blows between two pedestrians from this count)
        this.combo = (this.combo || 0) + 1;
        if (this.combo < (this.comboMax || 1) && d < reach + 0.5 && !tv) { this._strike(w, false); return 'guard'; } // keep the combo going
        this.combo = 0; this.backT = rand(0.3, 0.6); this.circleT = chance(0.6) ? rand(0.3, 0.9) : 0;
        if (sq) { sq.meleeGap = now + rand(0.9, 1.7); if (sq.meleeOwner === this) sq.meleeUntil = Math.min(sq.meleeUntil, now + 0.6); }
      }
      return 'guard';
    }
    if (tv) { // battering a car
      if (d > reach) { this._moveTo(t.x, t.z, this.runSpeed, dt); return 'run'; }
      this._halt(dt, 12); this.yaw = dampAngle(this.yaw, want, 12, dt);
      if (this.meleeT <= 0) { this.meleeT = w.rate + rand(0.25, 0.7); ch.anim = 'punch'; ch.actionT = 0; ch.punchSide *= -1; if (tv.speed < 3 && this.role === 'cop' && G.police) G.police.tryDragOut(this, tv); else tv.damage(8); }
      return 'guard';
    }
    // the player is swinging at us: block it, slip it, or take it
    if (t === P && P.ch.anim === 'punch' && P.ch.actionT < 0.15 && d < 2.7 && this.dodgeCd <= 0) {
      this.dodgeCd = 0.85; const r = Math.random(), sk = this.melSkill, heavy = G.combat && G.combat.meleeHeavy;
      if (!heavy && r < sk * 0.38) { this.blockT = 0.5; this.counterT = chance(sk) ? 0.42 : 0; ch.anim = 'guard'; this.vx = -ux * 1.2; this.vz = -uz * 1.2; return 'guard'; }
      if (r < sk * 0.38 + 0.08 + sk * 0.22) { // slip: back or to the side
        const sd = chance(0.5) ? 1 : -1, back = chance(0.45); this.vx = back ? -ux * 5.2 : -uz * sd * 4.4 - ux * 1.2; this.vz = back ? -uz * 5.2 : ux * sd * 4.4 - uz * 1.2; this.backT = 0.26;
        this.counterT = chance(sk * 0.8) ? 0.5 : 0; if (G.peds) G.peds.slips = (G.peds.slips || 0) + 1; return 'guard';
      }
    }
    if (this.backT > 0) { this.backT -= dt; if (Math.hypot(this.vx, this.vz) < 2.4) { this.vx = damp(this.vx, -ux * 2.2, 8, dt); this.vz = damp(this.vz, -uz * 2.2, 8, dt); } this.yaw = dampAngle(this.yaw, want, 12, dt); return 'guard'; }
    // punish a swing that missed or a guard that dropped: step in while he recovers
    if (t === P && P.ch.anim === 'punch' && P.ch.actionT > 0.22 && P.ch.actionT < 0.5 && d < reach + 0.5 && this.meleeT < 0.7 && !this.counterT && chance(dt * 7 * this.melSkill)) { this.combo = 0; this.comboMax = chance(this.melSkill) ? 2 : 1; this._strike(w, false); this.windT = 0.18; this.meleeT = w.rate + rand(0.5, 0.9); if (G.peds) G.peds.counters = (G.peds.counters || 0) + 1; return 'guard'; }
    // a counter straight after a block or a slip
    if (this.counterT > 0 && this.counterT < 0.3 && d < reach + 0.6) { this.counterT = 0; this.combo = 0; this.comboMax = 1 + (chance(this.melSkill) ? 1 : 0); this._strike(w, false); this.windT = 0.16; if (G.peds) G.peds.counters = (G.peds.counters || 0) + 1; return 'guard'; }
    // whose turn is it?
    let myTurn = true;
    if (sq && sq.melee > 1) {
      const o = sq.meleeOwner;
      if (!o || o === this || o.dead || o.state !== 'attack' || o.squad !== sq || now > sq.meleeUntil) { if (o !== this && d < 8) { sq.meleeOwner = this; sq.meleeUntil = now + rand(2.4, 3.8); } }
      myTurn = sq.meleeOwner === this;
    }
    // circle just out of reach, guard up: everyone waiting their turn, and a duellist between exchanges
    if (this.circleT > 0) this.circleT -= dt;
    if ((!myTurn && d < 7) || (this.circleT > 0 && d < 4)) {
      this.strafeT -= dt; if (this.strafeT <= 0) { this.strafeT = rand(1.2, 3); this.strafe = chance(0.5) ? 1 : -1; if (chance(0.12)) this.say('gangMelee'); }
      const ring = myTurn ? 2.3 : 2.9 + (this.id % 3) * 0.35, rad = (d - ring) * 1.6;
      this.vx = damp(this.vx, -uz * this.strafe * 1.5 + ux * rad, 7, dt); this.vz = damp(this.vz, ux * this.strafe * 1.5 + uz * rad, 7, dt); this.yaw = dampAngle(this.yaw, want, 10, dt);
      return 'guard';
    }
    if (d > reach) { this._moveTo(t.x, t.z, d < 3 ? 2.6 : this.runSpeed, dt); return d < 3 ? 'walk' : 'run'; }
    this._halt(dt, 12); this.yaw = dampAngle(this.yaw, want, 12, dt);
    if (this.meleeT <= 0 && !(sq && now < sq.meleeGap)) { this.meleeT = w.rate + rand(0.6, 1.2); this.combo = 0; this.comboMax = 1 + (chance(0.35 + this.melSkill * 0.4) ? 1 : 0) + (chance(this.melSkill * 0.5) ? 1 : 0); this._strike(w, true); }
    return 'guard';
  }
  // police on foot at one star: order, then cuff a suspect who stops or run down one who does not
  _arrest(dt, pdist) {
    const P = G.player; if (P.dead) { this.setState('stand'); return 'idle'; }
    const d = pdist;
    if (P.inVehicle) { const v = P.vehicle; this.arr = 'approach'; if (d > v.hw + 1.7) { this._moveTo(v.x, v.z, this.runSpeed, dt); return 'run'; } this.vx = this.vz = 0; this.yaw = Math.atan2(v.x - this.x, v.z - this.z); if (v.speed < 2.5) G.police.tryDragOut(this, v); return 'aim'; }
    const face = Math.atan2(P.x - this.x, P.z - this.z), psp = P.speed;
    if (G.police && !G.police.seen && d > 9 && G.police.searchPoint) { // nobody has eyes on the suspect: sweep the area
      const s = G.police.searchPoint(this, _n), dd = Math.hypot(s.x - this.x, s.z - this.z); this.arr = 'approach';
      if (dd > 1.6) { this._moveTo(s.x, s.z, dd > 12 ? this.runSpeed : this.walkSpeed * 1.5, dt); return dd > 12 ? 'run' : 'walk'; }
      this._halt(dt); this.yaw += Math.sin(G.time * 1.6 + this.id) * 1.5 * dt; if (chance(dt * 0.08)) this.say('copSearch'); return 'aim';
    }
    this.arrT += dt;
    if (this.arr === 'approach') {
      if (d > 8) { this._moveTo(P.x, P.z, this.runSpeed, dt); return 'run'; }
      this.arr = 'order'; this.arrT = 0; this.say('copOrder', true);
    }
    if (this.arr === 'order') { // gun up, give them a moment to comply
      this._halt(dt, 12); this.yaw = dampAngle(this.yaw, face, 12, dt);
      if (psp > 3.2 || d > 12) { this.arr = 'chase'; this.arrT = 0; this.say('copChase', true); }
      else if (this.arrT > 1.6 && psp < 1.6) { this.arr = 'cuff'; this.arrT = 0; }
      else if (this.arrT > 4) { this.arrT = 2; this.say('cop'); }
      return 'aim';
    }
    if (this.arr === 'chase') {
      if (d > 1.7) { this._moveTo(P.x, P.z, this.runSpeed * 1.12, dt); if (d < 12 && chance(dt * 0.3)) this.say('copChase'); if (psp < 1.2 && d < 7) { this.arr = 'cuff'; this.arrT = 0; } return d < 6 ? 'run' : 'sprint'; }
      if (psp > 2.4 && this.tackleCd <= 0 && P.state === 'foot') { // bring a runner down
        this.tackleCd = 5; this.say('copTackle', true); this.ch.anim = 'punch'; this.ch.actionT = 0;
        const s = Math.sin(face), c = Math.cos(face); P.knockDown(s * 3.5, c * 3.5, 5, this);
      }
      this.arr = 'cuff'; this.arrT = 0;
    }
    // cuff
    if (d > 2.2) { if (psp > 3.2 && this.arrT > 0.8) { this.arr = 'chase'; this.say('copChase'); } this._moveTo(P.x, P.z, Math.min(this.runSpeed, 2.2 + d), dt); return d > 5 ? 'run' : 'walk'; }
    this._halt(dt, 12); this.yaw = dampAngle(this.yaw, face, 12, dt);
    if (G.police) G.police.arresting(this, dt);
    return 'aim';
  }

  // ================================================================ street life
  _corner(b, k, out) { const m = 1.9; out.x = (k === 0 || k === 3) ? b.x0 + m : b.x1 - m; out.z = (k === 0 || k === 1) ? b.z0 + m : b.z1 - m; return out; }
  // unit vector from the kerb toward the buildings at our spot on the sidewalk ring
  _inward(out) {
    const b = this.block; if (!b) { out.x = 0; out.z = 0; return out; }
    const a = this.x - b.x0, c = b.x1 - this.x, e = this.z - b.z0, f = b.z1 - this.z, m = Math.min(a, c, e, f);
    out.x = m === a ? 1 : m === c ? -1 : 0; out.z = out.x ? 0 : m === e ? 1 : -1; return out;
  }
  _walk(dt, near, pdist) {
    if (this.zone) return this._walkZone(dt, near, pdist);
    if (!this.block) this._pickRoute();
    if (!this.block) return 'idle';
    const rain = G.sky ? G.sky.w.rain : 0;
    let sp = this.walkSpeed; if (this.jog) sp = this.arch ? this.walkSpeed : 3.3; else if (rain > 0.5) sp *= this.ch.hold === 'umbrella' ? 1.08 : 1.55; if (this.crossing) sp *= 1.25;
    if (this.jog && pdist < 4 && this.barkT <= 0 && chance(dt * 2)) this.say('jogger');
    let gx = this.tx, gz = this.tz;
    if (!this.crossing && this._ringPoint(_n) > 1.4) { gx = _n.x + clamp(this.tx - _n.x, -3, 3); gz = _n.z + clamp(this.tz - _n.z, -3, 3); } // wandered off the sidewalk: rejoin it, a few metres on
    this._moveTo(gx, gz, sp, dt); const d = Math.hypot(this.tx - this.x, this.tz - this.z);
    if (d < 1.0) this._nextCorner();
    if (near) {
      this.actT -= dt; if (this.actT <= 0) { this.actT = rand(6, 15); this._ambient(pdist, rain); }
      // a glance at the player passing close by (longer if he is armed, bloody or in something flashy)
      if (pdist < 5.5 && !this.ch.lookAt && !this._glanceT && chance(dt * 0.9)) { const P = G.player, fx = Math.sin(this.yaw), fz = Math.cos(this.yaw); if ((P.x - this.x) * fx + (P.z - this.z) * fz > 0) { this._glanceT = rand(0.8, 2.2) * (P.ch.weapon !== 'none' || P.health < 45 ? 1.8 : 1); this.ch.lookAt = this._lkp || (this._lkp = { x: 0, y: 0, z: 0 }); } }
      // boxed in (a knot of tables, signs and people): turn round and go back the way we came, like anyone would
      if (this.stateT > 1) { const moved = Math.hypot(this.x - this.lastX, this.z - this.lastZ); if (moved < 0.25 * this.stateT && this.stateT > 3) { if (this.crossing) this._nextCorner(); else { this.wdir = -this.wdir; this.corner = (this.corner + this.wdir + 4) % 4; this._setTarget(); } } if (this.stateT > 3) { this.stateT = 1; this.lastX = this.x; this.lastZ = this.z; } }
    }
    return sp > 2.6 ? 'run' : 'walk';
  }
  // the beach, the boardwalk, the pier and the park have no blocks to walk round: wander between points instead
  _walkZone(dt, near, pdist) {
    const Z = this.zone, rain = G.sky ? G.sky.w.rain : 0;
    if (this.ztx === undefined || Math.hypot(this.ztx - this.x, this.ztz - this.z) < 1.2) {
      if (this.ztx !== undefined && !this.jog && chance(0.35)) { this.ztx = undefined; this._idleAt(pick(['idle', 'idle', 'phone', 'arms']), rand(4, 12), Z.look ?? null); return 'idle'; }
      if (Z.axis === 'z') { this.ztz = clamp(this.z + (chance(0.5) ? 1 : -1) * rand(25, 110), Z.z0, Z.z1); this.ztx = rand(Z.x0, Z.x1); }
      else if (Z.axis === 'x') { this.ztx = clamp(this.x + (chance(0.5) ? 1 : -1) * rand(20, 80), Z.x0, Z.x1); this.ztz = rand(Z.z0, Z.z1); }
      else { this.ztx = clamp(this.x + rand(-40, 40), Z.x0, Z.x1); this.ztz = clamp(this.z + rand(-40, 40), Z.z0, Z.z1); }
      if (Z.avoid && Math.abs(this.ztz - Z.avoid) < 16) this.ztz = Z.avoid + (this.ztz < Z.avoid ? -17 : 17);
      this.lastX = this.x; this.lastZ = this.z; this.stuckT = 0;
    }
    let sp = this.walkSpeed; if (!this.jog && rain > 0.5) sp *= this.ch.hold === 'umbrella' ? 1.08 : 1.55;
    this._moveTo(this.ztx, this.ztz, sp, dt);
    if (this.jog && pdist < 4 && this.barkT <= 0 && chance(dt * 2)) this.say('jogger');
    if (near) { this.actT -= dt; if (this.actT <= 0) { this.actT = rand(6, 15); this._ambient(pdist, rain); } if (this._stuck(dt)) { this.ztx = undefined; this.stuckN = 0; } }
    return sp > 2.6 ? 'run' : 'walk';
  }
  _idleAt(anim, time, yaw = null) { this.idleAnim = anim; this.idleTime = time; this.faceYaw = yaw; this.setState('idle'); }
  // every so often a walker does something other than walk
  _ambient(pdist, rain) {
    if (this.state !== 'walk' || this.jog || this.crossing || this.role !== 'civ' || this.beat) return;
    if (this.followers) { if (chance(0.3)) this._idleAt('talk', rand(6, 12)); return; } // a group stops to talk
    const r = Math.random(), inw = this._inward(_n), A = this.arch, P = G.player;
    if (A) { // things only some people do
      const id = A.id;
      if (id === 'drunk' && r < 0.45) { if (pdist < 16) this.say('drunk'); this._idleAt(chance(0.25) ? 'kneel' : 'idle', rand(3, 8)); return; }
      if (id === 'influencer' && r < 0.5) { if (pdist < 18) this.say('vlog'); this._idleAt('talk', rand(5, 10), P && chance(0.5) ? Math.atan2(this.x - P.x, this.z - P.z) : null); return; }
      if (id === 'homeless' && pdist < 10 && r < 0.6) { this.say('homeless'); this._idleAt('idle', rand(3, 6), Math.atan2(P.x - this.x, P.z - this.z)); return; }
      if (id === 'tourist' && this.ch.hold === 'camera' && r < 0.4) { if (pdist < 16) this.say('photo'); this._idleAt('idle', rand(3, 6), this.yaw + rand(-1.2, 1.2)); return; }
      if (id === 'dogwalker' && r < 0.3) { if (pdist < 14) this.say('dogwalk'); this._idleAt('idle', rand(4, 9), this.dog ? Math.atan2(this.dog.x - this.x, this.dog.z - this.z) : null); return; }
      if (id === 'office' && r < 0.12 && G.sky && G.sky.hour > 11.5 && G.sky.hour < 14 && pdist < 12) this.say('lunch');
      if ((id === 'courier' || id === 'delivery' || id === 'postal') && r < 0.5) { if (pdist < 12 && chance(0.5)) this.say('delivery'); return; } // no time to stop
    }
    if (rain > 0.5 && r < 0.35 && inw.x + inw.z !== 0) { // wait it out against the buildings
      const x = this.x + inw.x * 1.5, z = this.z + inw.z * 1.5, yaw = Math.atan2(-inw.x, -inw.z);
      if (!G.col.pointBlocked(x, z, 0.4)) { this.say('rain'); this.goTo(x, z, true, (p) => p._idleAt('idle', rand(14, 35), yaw), 0.7); this.goRun = true; return; }
    }
    if (r < 0.3) { // a free bench?
      const PL = G.props.near(this.x, this.z, 9, _props);
      for (let i = 0; i < PL.length; i++) { const q = PL[i]; if (q.type !== 'bench' || (q.sitter && !q.sitter.dead && !q.sitter.removed && q.sitter.sitProp === q)) continue; if (Math.hypot(q.x - this.x, q.z - this.z) > 9) continue;
        q.sitter = this; this.sitProp = q;
        this.goTo(q.x + Math.sin(q.yaw) * 0.9, q.z + Math.cos(q.yaw) * 0.9, false, (p) => { if (p.sitProp === q && q.alive) { p.idleTime = rand(15, 45); p.setState('sit'); } else { p._leaveAct(); p.block = null; p.setState('walk'); } }, 0.8);
        return; }
    }
    if (r < 0.39 && pdist > 11) { // in at a door: a shop, an office, home
      const e = G.peds._streetDoor(this.x, this.z, 16, 14, 1e9);
      if (e) { G.peds.stat.in++; const f = (p) => { if (Math.hypot(p.x - e.x, p.z - e.z) < 2.4) p.enterDoor(e); else { p.block = null; p.setState('walk'); } }; this.goTo(e.x + e.dirX * 1.4, e.z + e.dirZ * 1.4, false, f, 0.7); return; }
    }
    if (r < 0.47 && inw.x + inw.z !== 0) { // window shopping
      const x = this.x + inw.x * 1.1, z = this.z + inw.z * 1.1;
      if (!G.col.pointBlocked(x, z, 0.4)) { const yaw = Math.atan2(inw.x, inw.z); this.goTo(x, z, false, (p) => p._idleAt('idle', rand(4, 9), yaw), 0.6); return; }
    }
    if (r < 0.54) { this.say(A && (A.id === 'exec' || A.id === 'lawyer') ? 'execPhone' : 'phone'); this._idleAt('phone', rand(6, 14)); return; }
    if (r < 0.59) { this._idleAt('smoke', rand(8, 15)); return; }
    if (r < 0.63 && G.traffic && G.traffic.hail && G.traffic.hail(this)) return;
    if (pdist < 6) this.say(this.onPhone ? 'phone' : this.temper === 'hothead' && chance(0.25) ? 'insult' : this.temper === 'nosy' && chance(0.2) ? 'flirt' : A && ARCH_BARK[A.id] && chance(0.5) ? ARCH_BARK[A.id] : 'chat');
  }
  // walking with friends: hold a place beside the leader, stop when they stop
  _group(dt, pdist) {
    const L = this.leader;
    if (!L || L.dead || L.removed || L.vehicle || !(L.state in CALM || L.state === 'goto')) { this.leader = null; this.block = null; this.setState('walk'); return 'idle'; }
    const s = Math.sin(L.yaw), c = Math.cos(L.yaw);
    const gx = L.x + c * this.slot - s * 0.4, gz = L.z - s * this.slot - c * 0.4, dd = Math.hypot(gx - this.x, gz - this.z), ls = L.speed;
    if (pdist < 12 && chance(dt * 0.1)) (chance(0.5) ? this : L).say('chat');
    if (dd > 14) { this.leader = null; this.block = null; this.setState('walk'); return 'idle'; }
    if (ls > 0.4 || dd > 1.0) { const sp = clamp(ls * 0.95 + dd * 1.4, 0.5, 3.4); this._moveTo(gx, gz, sp, dt); if (ls > 0.4 && dd < 1.2) this.yaw = dampAngle(this.yaw, L.yaw, 6, dt); return sp > 2.6 ? 'run' : 'walk'; }
    this._halt(dt); this.yaw = dampAngle(this.yaw, Math.atan2(L.x - this.x, L.z - this.z), 5, dt);
    return L.state === 'idle' && L.idleAnim === 'talk' ? 'talk' : 'idle';
  }
  // at the kerb: cross on the walk phase, or when the road is empty where there is no signal
  _waitCross(dt) {
    this._halt(dt); this.yaw = dampAngle(this.yaw, Math.atan2(this.tx - this.x, this.tz - this.z), 5, dt);
    const n = this.crossNode; let go = this.stateT > 30 || !n;
    if (!go && this.stateT > 0.4) {
      if (n.hasLight) { let p = (G.traffic.t + ((n.i + n.j) & 1) * 13) % M.LIGHT_CYCLE; if (this.crossAxis === 1) p = (p + 13) % M.LIGHT_CYCLE; go = p >= 12.3 && p < 21; }
      else { go = true; const VL = G.vehicles.list, mx = (this.x + this.tx) / 2, mz = (this.z + this.tz) / 2; for (let i = 0; i < VL.length; i++) { const v = VL[i]; if (v.speed > 3 && Math.abs(v.x - mx) < 18 && Math.abs(v.z - mz) < 18) { go = false; break; } } if (this.stateT > 7) go = true; }
    }
    if (go) { this.crossing = true; this.setState('walk'); this.lastX = this.x; this.lastZ = this.z; }
    return 'idle';
  }
  // the nearest point on the sidewalk line round our block (1.9 m in from the kerb); returns how far off it we are
  _ringPoint(out) {
    const b = this.block; if (!b) { out.x = this.x; out.z = this.z; return 0; }
    const m = 1.9, X0 = b.x0 + m, X1 = b.x1 - m, Z0 = b.z0 + m, Z1 = b.z1 - m;
    let cx = clamp(this.x, X0, X1), cz = clamp(this.z, Z0, Z1);
    if (cx === this.x && cz === this.z) { const l = this.x - X0, r = X1 - this.x, t = this.z - Z0, bb = Z1 - this.z, mm = Math.min(l, r, t, bb); if (mm === l) cx = X0; else if (mm === r) cx = X1; else if (mm === t) cz = Z0; else cz = Z1; }
    out.x = cx; out.z = cz; return Math.hypot(cx - this.x, cz - this.z);
  }
  _pickRoute() {
    let b = M.blockAtPos(this.x, this.z);
    if (!b) { const bi = clamp(Math.floor(this.x / M.PITCH), 0, 19), bj = clamp(Math.floor(this.z / M.PITCH), 0, 18); b = M.blockAt(bi, bj); }
    this.block = b; if (!b) { this.setState('stand'); return; }
    // walk along the side of the ring we are nearest (side s runs from corner s to corner s + 1), never across the block
    const m = 1.9, l = Math.abs(this.x - (b.x0 + m)), r = Math.abs(b.x1 - m - this.x), t = Math.abs(this.z - (b.z0 + m)), bb = Math.abs(b.z1 - m - this.z), mm = Math.min(l, r, t, bb);
    const side = mm === t ? 0 : mm === r ? 1 : mm === bb ? 2 : 3;
    this.wdir = chance(0.5) ? 1 : -1; this.corner = this.wdir > 0 ? (side + 1) % 4 : side;
    this._setTarget();
  }
  _setTarget() { this._corner(this.block, this.corner, _d); this.tx = _d.x + rand(-0.9, 0.9); this.tz = _d.z + rand(-0.9, 0.9); this.stateT = 0; this.lastX = this.x; this.lastZ = this.z; }
  _nextCorner() {
    const b = this.block, k = this.corner;
    this.crossing = false;
    if (b && chance(0.38)) { // cross the street to a neighbouring block
      const bi = Math.floor((b.x0 + 20) / M.PITCH), bj = Math.floor((b.z0 + 20) / M.PITCH), bi1 = Math.floor((b.x1 - 20) / M.PITCH), bj1 = Math.floor((b.z1 - 20) / M.PITCH);
      const opts = [];
      if (k === 1 || k === 2) opts.push([bi1 + 1, k === 1 ? bj : bj1, k === 1 ? 0 : 3]); // east
      if (k === 0 || k === 3) opts.push([bi - 1, k === 0 ? bj : bj1, k === 0 ? 1 : 2]); // west
      if (k === 0 || k === 1) opts.push([k === 0 ? bi : bi1, bj - 1, k === 0 ? 3 : 2]); // north
      if (k === 2 || k === 3) opts.push([k === 3 ? bi : bi1, bj1 + 1, k === 3 ? 0 : 1]); // south
      const o = pick(opts), nb = o ? M.blockAt(o[0], o[1]) : null;
      if (nb && nb !== b && nb.special !== 'estate' && nb.special !== 'yard' && nb.special !== 'plant' && o[1] <= 18) {
        this.block = nb; this.corner = o[2]; this.wdir = chance(0.5) ? 1 : -1; this._setTarget();
        // most people wait for the signal; the impatient just go
        this.crossAxis = Math.abs(this.tx - this.x) > Math.abs(this.tz - this.z) ? 0 : 1;
        this.crossNode = M.nearestNode((this.x + this.tx) / 2, (this.z + this.tz) / 2);
        if (this.state === 'walk' && this.role === 'civ' && !this.jog && !(this.temper === 'hothead' && chance(0.6))) this.setState('wait'); else this.crossing = true;
        return;
      }
    }
    this.corner = (k + this.wdir + 4) % 4; this._setTarget();
  }
}

export class Peds {
  constructor() {
    this.list = []; this.spawnT = 0; this.ambientCap = G.quality.peds; this.enabled = true; this.density = 1;
    this.crowd = new Crowd(); // who is standing where, for steering (pednav.js)
    this.squads = new Map(); this.squadT = 0; this.coverBudget = 2; this.barkAt = 0; this.scanT = 0; this.nadeT = 0; this.bodyT = 3; this._body = null;
    // crowd: target is how many ambient people should be around right now; crowdScale backs off when frames drop
    this.target = 0; this.ambientNow = 0; this.crowdScale = 1; this.slowT = 0; this.fastT = 0; this.frameN = 0; this.cullT = 0;
    this._due = []; this._jumpT = 0; this._jumped = false; this.stat = { in: 0, out: 0 }; // reactions waiting their moment (alarm); a free hand to fill the street after a jump across town; people through street doors
    this.life = new PedLife(); G.barks = BARKS; // (tests and tools look lines up by category)
    try { G.pedProps = new PedProps(G.scene); } catch (e) { console.error('pedprops', e); }
    try { G.animals = new Animals(G.scene); } catch (e) { console.error('animals', e); }
  }
  spawn(opts) {
    const p = new Ped(opts); this.list.push(p); G.chars.add(p.ch); if (!p.persist && !p.vehicle) this.ambientNow++;
    if (opts.weapon && opts.showWeapon) p.showWeapon(true);
    return p;
  }
  // hostile / allied gunman helper
  spawnEnemy(x, z, faction = 'hale', weapon = 'pistol', opts = {}) {
    const tier = { fists: 0.3, bat: 0.3, knife: 0.3, pistol: 0.42, smg: 0.4, shotgun: 0.5, rifle: 0.55 }[weapon] ?? 0.4;
    weapon = gangWeapon(faction, weapon); // weapons.js: each crew's taste in guns
    const p = this.spawn({ x, z, kind: faction === 'police' ? 'cop' : faction, role: 'gang', faction, weapon, hostile: true, guard: true, persist: true, state: 'stand', accuracy: tier, health: 100, aggression: 1, courage: 1, noFlee: true, showWeapon: true, ...opts });
    // a few carry something to throw: frags with the Kozaks and Hale's crew, molotovs on the street (opts.nades overrides)
    const NADE = { kozak: ['frag', 0.3], hale: ['frag', 0.22], street: ['molotov', 0.25], thug: ['molotov', 0.25] }[faction];
    if (opts.nades !== undefined) { p.nades = opts.nades; p.nadeKind = opts.nadeKind || 'frag'; } else if (NADE && WEAPONS[weapon] && WEAPONS[weapon].ranged && chance(NADE[1])) { p.nades = 1; p.nadeKind = NADE[0]; }
    return p;
  }
  remove(p) { const i = this.list.indexOf(p); if (i >= 0) this.list.splice(i, 1); G.chars.remove(p.ch); p.removed = true; p._leaveAct(); if (p.vehicle) { const v = p.vehicle; if (v.driver === p) v.driver = null; const k = v.passengers.indexOf(p); if (k >= 0) v.passengers.splice(k, 1); } }
  clearAround(x, z, r) { for (const p of this.list.slice()) if (!p.persist && !p.vehicle && dist2(p.x, p.z, x, z) < r) this.remove(p); }
  clearAmbient() { for (const p of this.list.slice()) if (!p.persist && !p.vehicle) this.remove(p); }
  // nearby allies of an alerted guard join the fight
  rally(src, target) { for (const p of this.list) { if (p === src || p.dead || p.role === 'story' || p.followPlayer || p.person || p.faction !== src.faction || p.state === 'attack') continue; if (dist2(p.x, p.z, src.x, src.z) < 45 && (p.hostile || p.role === 'cop' || p.role === 'gang')) { if (p.guard && target === G.player) { if (!p._joinAt) { p._joinAt = G.time + rand(0.15, 0.7) + dist2(p.x, p.z, src.x, src.z) * 0.012; p._joinT = target; } continue; } p.attack(target); if (p.onAlert) { const f = p.onAlert; p.onAlert = null; f(p); } } } }
  // is another fighter already using this spot?
  _claimed(x, z, self) { const L = this.list; for (let i = 0; i < L.length; i++) { const p = L[i], c = p.cover; if (!c || p === self || p.dead) continue; if (Math.abs(c.x - x) < 1.3 && Math.abs(c.z - z) < 1.3) return true; } return false; }

  // something loud or ugly happened at (x,z). kind: gunfire | explosion | body | crash
  alarm(x, z, radius, kind, source) {
    const P = G.player, byPlayer = source === P || source === 'player';
    if (G.animals && (kind === 'gunfire' || kind === 'explosion' || kind === 'crash')) G.animals.scare(x, z, kind === 'explosion' ? 90 : kind === 'crash' ? 25 : 55);
    const ax = Math.sin(P.yaw), az = Math.cos(P.yaw), body = this._body;
    if (kind === 'gunfire' || kind === 'explosion') { this.lastShotT = G.time; this.lastShotX = x; this.lastShotZ = z; }
    let screams = 0;
    for (const p of this.list) {
      if (p.dead || p.vehicle || p.air) continue;
      const d = dist2(p.x, p.z, x, z); if (d > radius) continue;
      if (p.state === 'attack') { // fighters: hear where the shots came from, duck when rounds pass close
        if (kind === 'gunfire' && byPlayer && p.target === P) {
          if (!p.los) { p.lkx = x; p.lkz = z; if (p.cs === 'search') p.cs = 'hunt'; }
          const rx = p.x - P.x, rz = p.z - P.z; if (rx * ax + rz * az > 0 && Math.abs(rx * az - rz * ax) < 1.7) p.suppT = Math.max(p.suppT, rand(0.9, 1.6));
        }
        continue;
      }
      if (p.role === 'civ' && p.state !== 'scripted' && p.state !== 'follow') {
        if (kind === 'crash') { if (d < 20 && (p.state === 'walk' || p.state === 'idle') && p.temper !== 'timid' && chance(0.35)) { p.gawk(x, z, rand(3, 7), 'idle', Math.max(6, d * 0.8)); p.say('gawk'); } continue; }
        if (p.state === 'flee' || p.state === 'cower' || p.state === 'hide' || p.state === 'call') { if ((kind === 'gunfire' || kind === 'explosion') && d < 30) { p.panicT = Math.max(p.panicT || 0, 3); if (p.state === 'call' && d < 22) { p.flee(x, z); p.fleeThen = 'call'; } } continue; }
        if (p.state === 'attack' || (p.state === 'idle' && p.afterIdle)) continue;
        if (kind === 'body') {
          if (d > 14 || (body && p.sawBody === body)) continue; p.sawBody = body;
          const armedNear = byPlayer && dist2(P.x, P.z, x, z) < 16;
          if (armedNear || p.temper === 'timid') { p.flee(armedNear ? P.x : x, armedNear ? P.z : z); p.panicT = armedNear ? 4 : 2; if (screams++ < 2) p.say('dead', true); else if (chance(0.35)) p.say('dead'); if (armedNear && chance(0.3)) p.fleeThen = 'call'; p.alarmByP = !!byPlayer; p.alarmKind = 'murder'; p._witness(); }
          else if (body && !body.helper && p.temper !== 'hothead' && chance(0.5)) { body.helper = p; p.gawk(x, z, rand(7, 12), 'kneel', 1.1); p.say('help', true); }
          else if (p.temper === 'nosy') { if (G.life && chance(0.6)) { G.life._film(p, x, z, rand(6, 12)); p.say('record'); } else { p.gawk(x, z, rand(6, 12), 'phone', Math.max(4, d)); p.say('dead'); } } // phone up and recording, or phoning it in
          else if (chance(0.6)) { p.gawk(x, z, rand(4, 9), 'idle', 4.5); if (chance(0.5)) p.say(chance(0.5) ? 'dead' : 'gawk'); }
          continue;
        }
        // gunfire and explosions: heads snap round first; then, each in their own time (sound travels, some freeze, some are
        // on the phone), the first few scream and everyone does what their nature says (Ped._react)
        if (p._reactDue) { if (d < p._reactDue.d - 8) { p._reactDue.x = x; p._reactDue.z = z; p._reactDue.d = d; p._reactDue.at = Math.min(p._reactDue.at, G.time + 0.15); } continue; }
        const late = 0.1 + d * 0.009 + Math.random() * (p.temper === 'timid' ? 0.25 : 0.5) + (p.onPhone || p.state === 'act' ? 0.25 : 0) + (kind === 'explosion' ? -0.1 : 0);
        p._reactDue = { at: G.time + Math.max(0.05, late), kind, x, z, d, byPlayer, src: source && source !== 'player' ? source : null, scream: screams < 3 && d < 30 }; if (p._reactDue.scream) screams++;
        this._due.push(p);
        if (p.state !== 'act' || !p._pinned) { p.vx *= 0.3; p.vz *= 0.3; } p.ch.lookAt = p._lkp || (p._lkp = { x: 0, y: 0, z: 0 }); p._lkp.x = x; p._lkp.y = 1.4; p._lkp.z = z; p._startle = 1;
      } else if (p.guard && p.hostile && p.state === 'stand' && byPlayer && d < 55 && kind !== 'body' && kind !== 'crash') { p.attack(P); if (p.onAlert) { const f = p.onAlert; p.onAlert = null; f(p); } }
    }
    if (G.traffic && kind !== 'crash' && !(kind === 'body' && !source)) G.traffic.alarm(x, z, radius * 0.8, kind);
    if (G.police && source && source !== P && source !== 'player' && source.faction && source.faction !== 'police' && kind === 'gunfire') G.police.noteCriminal(source);
  }
  // the reactions put off by alarm(), as their moment comes
  _reactions() {
    const Q = this._due; if (!Q.length) return; const now = G.time;
    for (let i = Q.length - 1; i >= 0; i--) {
      const p = Q[i], r = p._reactDue; if (r && r.at > now && !p.dead && !p.removed) continue;
      Q.splice(i, 1); p._reactDue = null; if (!r || p.dead || p.removed || p.vehicle || p.air || p.role !== 'civ' || p.state === 'scripted' || p.state === 'attack' || p.state === 'flee') continue;
      if (p.ch.lookAt === p._lkp) p.ch.lookAt = null;
      const what = p._react(r.kind, r.x, r.z, Math.hypot(p.x - r.x, p.z - r.z), r.byPlayer, r.src);
      if (what === 'flee' || what === 'hide') { if (r.scream) p.say('flee', true); else if (chance(0.25)) p.say('flee'); }
    }
  }
  onHorn(v) {
    for (const p of this.list) { if (p.dead || p.vehicle || p.role !== 'civ') continue; const dx = p.x - v.x, dz = p.z - v.z; if (dx * dx + dz * dz > 144) continue; const f = dx * Math.sin(v.yaw) + dz * Math.cos(v.yaw); if (f > 0 && (p.state === 'walk' || p.state === 'wait')) { p.avoidT = 0.9; p.avoidDir = ((dx * Math.cos(v.yaw) - dz * Math.sin(v.yaw)) > 0) ? -1 : 1; p.speedMul = 1.8; setTimeout(() => { p.speedMul = 1; }, 1500); if (chance(0.3)) p.say('horn'); } }
    if (G.traffic && G.traffic.onHorn) G.traffic.onHorn(v);
  }
  ejectDriver(v, byPlayer) {
    const d = v.driver; if (!d || d === 'player') return null;
    const dead = d.dead;
    d.leaveVehicle(1); if (byPlayer) { d.jackedV = v; d.jackedT = G.time; } // police.js: the owner is the first to phone it in
    if (dead) { d.ch.anim = 'dead'; d.deadT = 0; return d; }
    d.ch.anim = 'stagger'; d.ch.actionT = 0; d.stagT = 0.5;
    if (byPlayer) {
      if (d.role === 'cop') { d.attack(G.player); }
      else if (d.aggression > 0.75 || d.role === 'gang' || (d.temper === 'hothead' && chance(0.7))) { d.attack(G.player); d.say('fight', true); }
      else if (d.temper === 'timid' && chance(0.6)) { d.cower(rand(2, 4)); d.say('cower', true); }
      else { d.flee(v.x, v.z); d.say('jack', true); }
    }
    return d;
  }
  // push a moving circle (the player) out of people; they react according to who they are
  pushApart(p, r, self) {
    const spd = self.speed;
    for (const o of this.list) {
      if (o.dead || o.vehicle || o.air || o.state === 'sit' || o._pinned) continue;
      const dx = p.x - o.x, dz = p.z - o.z, rr = r + o.radius, d2 = dx * dx + dz * dz;
      if (d2 >= rr * rr || d2 < 1e-6 || Math.abs(o.y - self.y) > 1.5) continue;
      const d = Math.sqrt(d2), push = rr - d;
      p.x += dx / d * push * 0.6; p.z += dz / d * push * 0.6; o.x -= dx / d * push * 0.4; o.z -= dz / d * push * 0.4;
      if (spd > 1.1 && o.role === 'civ' && (o.state in CALM || o.state === 'goto' || o.state === 'stand') && G.time > (o.bumpAt || 0) && self === G.player) this._bumped(o, -dx / d, -dz / d, spd);
    }
  }
  // the player walked or ran into someone: the body takes the shove (charphys.js), then it depends who they are
  _bumped(o, ux, uz, spd) {
    const P = G.player, hard = spd > 4.2, A = o.arch, tough = (A && TOUGH[A.id]) || o.temper === 'hothead', frail = (A && (A.id === 'retiree' || A.id === 'drunk')) || o.temper === 'timid';
    o.bumpAt = G.time + 1.4; const again = G.time - (o.lastBumpT || -99) < 20; o.lastBumpT = G.time; o.bumpN = again ? o.bumpN + 1 : 1;
    if (o.ch.physHit) o.ch.physHit({ kind: 'push', dx: ux, dy: 0, dz: uz, dv: hard ? (frail ? 3.2 : tough ? 1.4 : 2.4) : (tough ? 0.35 : frail ? 1.1 : 0.7), spin: rand(-0.6, 0.6), from: P });
    else if (hard) { o.ch.anim = 'stagger'; o.ch.actionT = 0; o.stagT = 0.4; }
    if (hard) { o.vx = ux * 1.6; o.vz = uz * 1.6; }
    if (o.state === 'stand' && o.sqUntil) { o.sqUntil = 0; o.faceTarget = null; o.attack(P); o.say('fight', true); return; } // shoved while squared up
    if (G.peds) G.peds.bumps = (G.peds.bumps || 0) + 1;
    if (tough && !frail) {
      if (o.bumpN >= 2 || (hard && o.temper === 'hothead' && chance(0.5))) { o.attack(P); o.say('fight', true); }
      else if (hard || chance(0.6)) o._squareUp(P);
      else o.say('shove', true);
      return;
    }
    if (frail) { o.say('sorry', true); if (hard && chance(0.5)) { o.flee(P.x, P.z, rand(2, 4), true); } return; }
    // everyone else: a look, a word, and on their way (or a shrug if you barrelled through)
    o.say(o.bumpN >= 2 || hard ? (chance(0.5) ? 'insult' : 'bump') : chance(0.75) ? 'bump' : 'sorry', true);
    if (o.state !== 'goto' && !o.act && chance(hard ? 0.7 : 0.4)) o._idleAt(hard ? (chance(0.5) ? 'argue' : 'arms') : 'shrug', rand(1.2, 2.4), Math.atan2(P.x - o.x, P.z - o.z));
  }
  nearest(x, z, maxD, filter) { let b = null, bd = maxD * maxD; for (const p of this.list) { if (filter && !filter(p)) continue; const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < bd) { bd = d; b = p; } } return b; }

  // where the next person turns up: a sidewalk, or the boardwalk, the beach, the pier or the park when they are close
  _zoneFor(P, hour, rain) {
    const Z = this._zones || (this._zones = (() => { const pk = M.POI.park && M.POI.park.block; return {
      board: { x0: -21, x1: -12.5, z0: 6, z1: 1900, axis: 'z', look: -Math.PI / 2, place: 'board' },
      beach: { x0: -56, x1: -31, z0: 12, z1: 1880, look: -Math.PI / 2, place: 'beach', avoid: 950 },
      pier: { x0: -186, x1: -42, z0: 944.5, z1: 955.5, axis: 'x', place: 'pier' },
      park: pk ? { x0: pk.x0 + 7, x1: pk.x1 - 7, z0: pk.z0 + 7, z1: pk.z1 - 7, place: 'park' } : null,
    }; })());
    const W = []; let tot = 0; const add = (z, w) => { if (z && w > 0) { W.push(z, w); tot += w; } };
    const day = hour > 7 && hour < 19.5;
    if (P.x < 140 && P.z > -20 && P.z < 1930) { add(Z.board, 2.4); add(Z.beach, day && rain < 0.3 ? 2.6 : 0.12); if (Math.abs(P.z - 950) < 170) add(Z.pier, 1.6); }
    if (Z.park && P.x > Z.park.x0 - 140 && P.x < Z.park.x1 + 140 && P.z > Z.park.z0 - 140 && P.z < Z.park.z1 + 140) add(Z.park, day ? 1.6 : 0.3);
    if (!tot) return null;
    const street = P.x < -9 ? 0.6 : 3; let r = Math.random() * (tot + street); if (r < street) return null; r -= street;
    for (let i = 0; i < W.length; i += 2) { r -= W[i + 1]; if (r <= 0) return W[i]; } return null;
  }
  // a street door near the player that people can use right now: a shop or building entrance whose room is not built
  // (there the painted door is the whole of it), some way off
  _streetDoor(x, z, r, dMin, dMax) {
    const S = G.shops, P = G.player; if (!S || !S.nearby) return null;
    const L = S.nearby(x, z, r, _doors), sh = G.inworld ? G.inworld.shells : null; let n = 0, best = null;
    for (const e of L) {
      if (e.poi || e.dirX === undefined) continue; const d = Math.hypot(e.x - P.x, e.z - P.z); if (d < dMin || d > dMax) continue;
      if (sh && sh.has('s:' + e.id)) continue; if (S.isOpen && !S.isOpen(e)) continue;
      const fx = e.x + e.dirX * 1.1, fz = e.z + e.dirZ * 1.1; if (G.col.pointBlocked(fx, fz, 0.3)) continue;
      n++; if (Math.random() < 1 / n) best = e;
    }
    return best;
  }
  _visibleSpot(x, z, fill) {
    const P = G.player, cam = G.cam, d = dist2(x, z, P.x, P.z); if (d < (fill ? 24 : 34) || d > (G.quality.lite ? 82 : 115)) return false;
    if (fill) return true; if (d >= 62) return d > (G.quality.lite ? 72 : 98) || !inView(x, M.groundHeight(x, z), z); const fx = Math.sin(cam.yaw), fz = Math.cos(cam.yaw); return ((x - P.x) * fx + (z - P.z) * fz) / d <= 0.25;
  }
  _spawnZone(Z, fill, hour, rain) {
    const P = G.player;
    for (let tries = 0; tries < 5; tries++) {
      let x = rand(Z.x0, Z.x1), z = clamp(P.z + rand(-110, 110), Z.z0, Z.z1); if (Z.axis === 'x') x = clamp(P.x + rand(-110, 110), Z.x0, Z.x1);
      if (Z.avoid && Math.abs(z - Z.avoid) < 16) continue;
      if (!this._visibleSpot(x, z, fill) || G.col.pointBlocked(x, z, 0.4) || M.groundHeight(x, z) < M.WATER_Y + 0.2 || (G.inworld && G.inworld.at(x, z))) continue;
      const a = pickArch(Z.place === 'park' ? ((M.districtAt(x, z) || {}).id || 'MIDTOWN') : 'AZURE', hour, rain, Z.place, (A) => !A.acts.includes('vend') && A.id !== 'bouncer' && A.id !== 'lifeguard', true);
      const p = this.spawn({ x, z, arch: a, role: 'civ', state: 'walk' }); p.zone = Z;
      if (a.dog && G.animals) G.animals.addDog(p);
      if (!a.jog && !a.dog && chance(0.28)) { const n = chance(0.3) ? 2 : 1; p.followers = n; p.walkSpeed = Math.min(p.walkSpeed, rand(1.0, 1.3)); for (let k = 0; k < n; k++) { const sl = (k === 0 ? 1 : -1) * 0.88, q = this.spawn({ x: x + sl * 0.7, z: z + 0.5 * (k + 1), arch: chance(0.6) ? a : pickArch('AZURE', hour, rain, Z.place, (A) => !A.jog && A.acts.includes('chat')), role: 'civ', state: 'group' }); q.leader = p; q.slot = sl; q.zone = Z; q.jog = false; } }
      return p;
    }
    return null;
  }
  _spawnAmbient(fill = false) {
    const P = G.player, hour = G.sky ? G.sky.hour : 12, rain = G.sky ? G.sky.w.rain : 0;
    const Z = this._zoneFor(P, hour, rain); if (Z) return this._spawnZone(Z, fill, hour, rain);
    const bi0 = Math.floor(P.x / M.PITCH), bj0 = Math.floor(P.z / M.PITCH);
    for (let tries = 0; tries < 6; tries++) {
      const b = M.blockAt(bi0 + randInt(-1, 1), bj0 + randInt(-1, 1));
      if (!b || b.special === 'estate' || b.special === 'yard' || b.special === 'plant' || b.district.id === 'AIRPORT' && b.special !== 'terminal') continue;
      // a point on the sidewalk ring
      const side = randInt(0, 3), t = Math.random(), m = 1.9;
      let x, z;
      if (side === 0) { x = b.x0 + m + t * (b.x1 - b.x0 - 2 * m); z = b.z0 + m; } else if (side === 2) { x = b.x0 + m + t * (b.x1 - b.x0 - 2 * m); z = b.z1 - m; } else if (side === 3) { x = b.x0 + m; z = b.z0 + m + t * (b.z1 - b.z0 - 2 * m); } else { x = b.x1 - m; z = b.z0 + m + t * (b.z1 - b.z0 - 2 * m); }
      // out of a doorway onto the pavement: that is allowed to be seen
      const door = !fill && hour > 6 && hour < 23 && chance(0.45) ? this._streetDoor(P.x, P.z, G.quality.lite ? 60 : 85, 20, 95) : null;
      if (door) { x = door.x - door.dirX * 0.6; z = door.z - door.dirZ * 0.6; if (this.crowd.near(x, z, 2).length) continue; }
      else { if (!this._visibleSpot(x, z, fill)) continue; if (G.col.pointBlocked(x, z, 0.4)) continue; }
      const dist = b.district.id;
      if (door) { const p = this.spawn({ x, z, role: 'civ', state: 'walk', arch: pickArch(dist, hour, rain, 'street', (A) => !A.jog && !A.dog, true) }); p.yaw = p.ch.yaw = Math.atan2(door.dirX, door.dirZ); this.stat.out++; p.thru(door.x + door.dirX * 1.5, door.z + door.dirZ * 1.5, (q) => { if (chance(0.2)) q._idleAt(chance(0.5) ? 'phone' : 'idle', rand(2, 5)); else { q.block = null; q.setState('walk'); } }); return p; }
      const o = { x, z, role: 'civ', state: 'walk' };
      const r = Math.random();
      if (dist === 'NARROWS' && r < 0.1) { o.kind = 'poor'; o.arch = ARCH.corner; o.noHold = true; o.weapon = gangWeapon('street', chance(0.45) ? 'pistol' : chance(0.5) ? 'knife' : 'bat'); o.aggression = rand(0.55, 1); o.courage = 1; o.cash = randInt(60, 220); }
      else if ((dist === 'CROWN' || dist === 'MIDTOWN' || dist === 'AZURE') && r < 0.035) { o.kind = 'cop'; o.role = 'cop'; o.faction = 'police'; o.weapon = 'pistol'; o.health = 110; o.accuracy = 0.45; o.beat = true; }
      else { o.arch = pickArch(dist, hour, rain, 'street', null, true); if (r > 0.9) { o.state = 'idle'; o.anim = pick(['phone', 'smoke', 'lean', 'talk', 'idle']); } }
      const p = this.spawn(o);
      if (TURF[dist] && p.arch && TOUGH[p.arch.id] && !o.weapon && chance(p.temper === 'hothead' ? 0.45 : 0.22)) p.concealed = gangWeapon('street', chance(0.65) ? 'pistol' : chance(0.5) ? 'knife' : 'bat');
      if (o.state === 'idle') { p.idleTime = rand(12, 40); return p; }
      if (o.beat) { p.walkSpeed = 1.3; p.beat = true; if (chance(0.5)) { const q = this.spawn({ ...o, x: x + 0.9, z: z + 0.4, state: 'group' }); q.leader = p; q.slot = 0.9; q.beat = true; } return p; }
      if (o.weapon) return p;
      const a = p.arch;
      if (a && a.dog && G.animals) { G.animals.addDog(p); return p; }
      // who are they today?
      if (a && !a.jog && r > 0.6 && r < 0.82 && a.acts.includes('chat')) { // friends walking together
        const n = chance(0.3) ? 2 : 1; p.followers = n; p.walkSpeed = Math.min(p.walkSpeed, rand(1.15, 1.45));
        for (let k = 0; k < n; k++) { const sl = (k === 0 ? 1 : -1) * 0.88; const q = this.spawn({ x: x + sl * 0.7, z: z + 0.5 * (k + 1), arch: chance(0.65) ? a : pickArch(dist, hour, rain, 'street', (A) => !A.jog && A.acts.includes('chat')), role: 'civ', state: 'group' }); q.leader = p; q.slot = sl; q.jog = false; }
      } else if (r < 0.1 && !p.ch.hold) { p.onPhone = true; p.ch.hold = p.baseHold = 'phone'; }
      return p;
    }
    return null;
  }
  // frames dropping for a while: thin the crowd a little; plenty of headroom: bring it back
  _crowdAuto(dt) {
    const q = G.quality; if (!q || q.level < 1 || !q.auto || G.noAdapt || G.noRender || G.paused || (typeof document !== 'undefined' && document.hidden)) return;
    const fps = G.fps || 60;
    if (fps < 25) { this.slowT += dt; this.fastT = 0; if (this.slowT > 5) { this.slowT = 0; this.crowdScale = Math.max(0.45, this.crowdScale - 0.12); } }
    else if (fps > 48) { this.fastT += dt; this.slowT = Math.max(0, this.slowT - dt); if (this.fastT > 20 && this.crowdScale < 1) { this.fastT = 0; this.crowdScale = Math.min(1, this.crowdScale + 0.1); } }
    else { this.slowT = Math.max(0, this.slowT - dt * 0.5); this.fastT = 0; }
  }
  // too many people for the moment (night falling, the crowd backing off): drop someone out of sight
  // done with a scene (storykit.js walkOff, the end of a mission): off down the street, or in at a door, like anyone would.
  // In a room they stay where they stand. Taken away for good once nobody is looking (update).
  sendOff(p, to = null) {
    const P = G.player; if (!p || p.removed) return;
    if (p.dead || p.vehicle || p.hidden || (G.hud && G.hud.fadeV > 0.9) || Math.hypot(p.x - P.x, p.z - P.z) > 60) { this.remove(p); return; }
    p.leaving = P.interior ? 2 : 1; p.persist = false; p.hostile = false; p.followPlayer = false; p.target = null; p.faceTarget = null; p.lookTo = null; p.scene = null; p.block = null; p.person = null; p.onAlert = null;
    if (p.ch) { p.ch.gest = ''; p.ch.lookAt = null; p.ch.weapon = 'none'; }
    if (p.leaving === 2) { if (p.state !== 'sit') p.stand('idle'); } else if (to && Math.hypot(p.x - to.x, p.z - to.z) < 30) { if (to.dirX === undefined) p.goTo(to.x, to.z, false, (q) => { q.remove = true; }); else p.goTo(to.x + to.dirX * 1.2, to.z + to.dirZ * 1.2, false, (q) => { if (Math.hypot(q.x - to.x, q.z - to.z) < 2.6) q.enterDoor(to); else q.setState('walk'); }, 0.6); } else p.setState('walk');
  }
  _cull() {
    const P = G.player, cam = G.cam, fx = Math.sin(cam.yaw), fz = Math.cos(cam.yaw); let best = null, bd = 55;
    for (const p of this.list) { if (p.persist || p.vehicle || p.act || p.state !== 'walk' || p.followers || p.leader) continue; const dx = p.x - P.x, dz = p.z - P.z, d = Math.hypot(dx, dz); if (d < bd || (dx * fx + dz * fz) > 0) continue; bd = d; best = p; }
    if (best) this.remove(best);
  }
  // sort fighters into squads (same side, same enemy) and hand out jobs
  _squads() {
    const S = this.squads, P = G.player;
    for (const s of S.values()) { s.n = 0; s.members.length = 0; }
    for (const p of this.list) {
      if (p.dead || p.state !== 'attack' || !p.target || p.vehicle) { p.squad = null; continue; }
      const t = p.target, key = p.faction + '>' + (t === P ? 'P' : (t.faction || 'x'));
      let s = S.get(key); if (!s) { s = { key, members: [], n: 0, max: 0, last: 0, lkx: p.lkx, lkz: p.lkz, seenAt: -99, fx: 0, fz: 1, slots: 1, peekers: 0, melee: 0, meleeOwner: null, meleeUntil: 0, meleeGap: 0, advUntil: 0, suppressUntil: 0 }; S.set(key, s); }
      s.members.push(p); p.squad = s;
    }
    for (const [key, s] of S) {
      const Mb = s.members, n = Mb.length;
      if (!n) { S.delete(key); continue; }
      if (s.deaths) { s.deaths = 0; const m = pick(Mb); m.say(m.role === 'cop' ? 'copDown' : 'gangDown', true); }
      s.max = Math.max(s.max, n); s.last = n; s.n = n;
      let cx = 0, cz = 0, ranged = 0, peek = 0, melee = 0;
      for (const p of Mb) { cx += p.x; cz += p.z; if ((WEAPONS[p.weapon] || WEAPONS.fists).melee) melee++; else ranged++; if (p.cs === 'peek') peek++; }
      cx /= n; cz /= n; const bx = s.lkx - cx, bz = s.lkz - cz, bl = Math.hypot(bx, bz) || 1; s.fx = bx / bl; s.fz = bz / bl;
      s.peekers = peek; s.melee = melee; s.slots = Math.max(1, Math.ceil(ranged * 0.6));
      if (s.rolesN !== ranged) { // someone joined or fell: closest go forward, next go round the side, the rest pin the target down
        s.rolesN = ranged;
        const R = Mb.filter((p) => !(WEAPONS[p.weapon] || WEAPONS.fists).melee).sort((a, b) => dist2(a.x, a.z, s.lkx, s.lkz) - dist2(b.x, b.z, s.lkx, s.lkz));
        const nAss = ranged >= 2 ? Math.max(1, Math.floor(ranged / 3)) : ranged === 1 ? 1 : 0, nFl = ranged >= 5 ? 2 : ranged >= 3 ? 1 : 0;
        R.forEach((p, i) => { p.role2 = i < nAss ? 'assault' : i < nAss + nFl ? 'flank' : 'support'; if (p.role2 === 'flank') p.flankSide = (i - nAss) % 2 === 0 ? ((p.x - cx) * -s.fz + (p.z - cz) * s.fx >= 0 ? 1 : -1) : -1; if (p.holdPost) p.role2 = 'support'; });
      }
      // the last one standing: loses heart and runs, or (the hard ones) charges
      if (n === 1 && s.max >= 3) { const m = Mb[0]; if (!m.desperate && m.role !== 'cop' && m.faction !== 'ally') { m.desperate = true; if (!m.noFlee && m.courage < 0.85) { m.say('gangPanic', true); m.flee(s.lkx, s.lkz, 14); } else if (!(WEAPONS[m.weapon] || WEAPONS.fists).melee && !m.holdPost) { m.rushing = true; m.say('gangTaunt', true); } } }
      if (key.endsWith('>P') && ranged) this._squadVsPlayer(s, Mb, ranged);
    }
  }
  // panic is catching: people near someone running and screaming start running too, from the same thing
  _panicSpread() {
    const C = this.crowd;
    for (const p of this.list) {
      if (!(p.panicT > 0) || p.state !== 'flee' || p.dead || p.vehicle) continue;
      const N = C.near(p.x, p.z, 7);
      for (const q of N) {
        if (q === p || q.dead || q.role !== 'civ' || !(q.state in CALM) || q.state === 'gawk' || q.scareT > 0 || q.persist) continue;
        const dx = q.x - p.x, dz = q.z - p.z; if (dx * dx + dz * dz > 49) continue;
        q.scareT = rand(5, 8); q.alarmKind = p.alarmKind;
        if (q.temper === 'nosy' && chance(0.4)) { q.gawk(p.fleeX, p.fleeZ, rand(2, 4), 'idle', Math.max(8, Math.hypot(q.x - p.fleeX, q.z - p.fleeZ))); if (chance(0.3)) q.say('gawk'); continue; }
        q.flee(p.fleeX, p.fleeZ, rand(5, 9)); q.panicT = p.panicT * 0.6; if (chance(0.15)) q.say('flee');
      }
    }
  }
  // the player in a fist fight in the street: people stop, form a ring, cheer, film; a hard case may step in for the
  // underdog, and someone calls it in
  _brawl(dt) {
    const P = G.player, B = this.brawl;
    if (!B) return;
    const live = G.time - B.t < 5 && !P.dead && !P.inVehicle && !P.interior && !(G.police && G.police.level >= 2);
    if (!live) { for (const q of B.crowd) if (!q.dead && !q.removed && q.state === 'gawk') { q.gawkT = Math.min(q.gawkT, q.stateT + rand(0.5, 2.5)); q._disperse = true; } this.brawl = null; return; }
    B.age += dt; B.x += (P.x - B.x) * Math.min(1, dt * 2); B.z += (P.z - B.z) * Math.min(1, dt * 2);
    B.scanT -= dt; if (B.scanT > 0) return; B.scanT = 0.6;
    for (let i = B.crowd.length - 1; i >= 0; i--) { const q = B.crowd[i]; if (q.dead || q.removed || q.state !== 'gawk') B.crowd.splice(i, 1); }
    if (B.crowd.length < 7 && G.life) {
      for (const q of G.life.recruitMany(B.x, B.z, 32, 3)) {
        if (q.temper === 'timid') { if (chance(0.5)) { q.flee(B.x, B.z, rand(3, 5), true); q.say('stare'); } continue; }
        const r = Math.random(), anim = q.temper === 'nosy' && r < 0.45 ? 'film' : r < 0.4 ? 'clap' : r < 0.65 ? 'argue' : r < 0.8 ? 'point' : 'arms';
        if (anim === 'film') G.life._film(q, B.x, B.z, rand(8, 16)); else q.gawk(B.x, B.z, rand(9, 18), anim, rand(3.6, 5.4));
        q.gawkT = Math.max(q.gawkT, 8); B.crowd.push(q); if (chance(0.5)) q.say('fightCrowd');
      }
    }
    for (const q of B.crowd) if (q.state === 'gawk' && chance(0.12) && q.barkT <= 0) q.say('fightCrowd');
    // somebody calls it in
    if (!B.called && B.age > 6 && B.crowd.length) { const q = B.crowd.find((c) => c.temper !== 'nosy' && c.temper !== 'hothead') || null; if (q) { B.called = true; q.alarmByP = true; q._witness(); q.callCops('assault', P.x, P.z); } }
    // a hard case steps in when the other guy is getting beaten
    if (!B.hero && B.age > 4 && B.victim && !B.victim.dead && B.victim.health < B.victim.maxHealth * 0.6) {
      const q = B.crowd.find((c) => c.state === 'gawk' && (c.temper === 'hothead' || (c.arch && TOUGH[c.arch.id])) && c.courage > 0.45);
      if (q) { B.hero = q; q.attack(P); q.say('fight', true); }
    }
  }
  // a punch thrown (by or at the player) starts or feeds the brawl watcher
  noteBrawl(victim) {
    const P = G.player; if (P.inVehicle) return;
    if (G.combat && G.combat.current && G.combat.current().ranged && P.ch.weapon !== 'none') return; // a gun out is not a fist fight
    if (!this.brawl) this.brawl = { t: G.time, age: 0, x: P.x, z: P.z, crowd: [], scanT: 0.3, victim: null, hero: null, called: false };
    this.brawl.t = G.time; if (victim && victim.role === 'civ' && !this.brawl.victim) this.brawl.victim = victim;
  }
  // a squad against the player: who gets to aim (attack tokens), who goes round the side when he digs in behind cover,
  // who lobs a grenade in, who charges when he stops to reload
  _squadVsPlayer(s, Mb, ranged) {
    const P = G.player, now = G.time, cap = (this.tokenCap && this.tokenCap(s, ranged)) || (ranged >= 6 ? 3 : 2); s.tokens = true; // G.peds.tokenCap(squad, n): another system (police.js) may set how many aim at once
    let have = 0;
    for (const p of Mb) { if (p.hasTok && (now > p.tokUntil || (!p.los && now - p.seenAt > 1.5) || p.reloadT > 0)) { p.hasTok = false; p.tokCd = now + rand(1.2, 2.6); } if (p.hasTok) have++; }
    // whoever has him flanked (his cover does not shield him from there) gets to aim first, then the rest in turn
    const flanked = (p) => P.cover && P.coverShields && !P.coverShields(p.x, p.z);
    for (let pass = 0; pass < 2; pass++) for (let i = 0; i < Mb.length && have < cap; i++) { const p = Mb[(i + (this.frameN % Mb.length)) % Mb.length]; if (pass === 0 && !flanked(p)) continue; if (!p.hasTok && p.los && now > (p.tokCd || 0) && !(WEAPONS[p.weapon] || WEAPONS.fists).melee && !(p.reloadT > 0)) { p.hasTok = true; p.tokUntil = now + rand(2.8, 4.5); have++; } }
    const C = P.cover && !P.inVehicle ? P.cover : null; s.pinT = C ? (s.pinT || 0) + 0.33 : 0;
    // dug in: send someone round the side of whatever he is behind
    if (C && s.pinT > 3.5 && now > (s.flankAt || 0) && ranged >= 2) {
      let best = null, bs = -1e9;
      for (const p of Mb) { if (p.holdPost || p.rushing || p.reflank || p.desperate || p.health < p.maxHealth * 0.45 || (WEAPONS[p.weapon] || WEAPONS.fists).melee || p.cs === 'move' || p.cs === 'throw') continue; const sc = (p.role2 === 'flank' ? 4 : p.role2 === 'support' ? 2 : 0) - Math.hypot(p.x - P.x, p.z - P.z) * 0.05 + Math.random(); if (sc > bs) { bs = sc; best = p; } }
      if (best) { best.reflank = { nx: C.nx, nz: C.nz }; best.role2 = 'flank'; best.didFlank = false; best._dropCover(); best.cs = 'engage'; best.coverT = 0; s.flankAt = now + rand(8, 12); s.flanks = (s.flanks || 0) + 1; }
    }
    // still dug in: someone with a grenade lobs it in (one at a time, not often)
    if (C && s.pinT > 5 && now > (s.nadeAt || 0)) {
      const m = Mb.find((p) => p.nades > 0 && !p.wantThrow && p.cs !== 'move' && p.cs !== 'throw' && !(p.reloadT > 0) && Math.hypot(p.x - P.x, p.z - P.z) > 9 && Math.hypot(p.x - P.x, p.z - P.z) < 32 && Mb.every((q) => q === p || Math.hypot(q.x - P.x, q.z - P.z) > 7));
      if (m) { m.wantThrow = true; s.nadeAt = now + rand(20, 30); }
    }
    // caught reloading or out of breath in the open, close by: the nearest assault man pushes in
    if (G.combat && G.combat.reloadT > 0 && !P.cover && now > (s.rushAt || 0)) {
      const m = Mb.find((p) => p.role2 === 'assault' && !p.holdPost && !p.rushing && p.health > p.maxHealth * 0.5 && p.los && Math.hypot(p.x - P.x, p.z - P.z) < 16);
      if (m) { m.rushT = rand(1.6, 2.4); s.rushAt = now + 6; m._bark('gangTaunt', 'copCover'); }
    }
  }
  // civilians notice a drawn gun; officers do too
  _weaponScan() {
    const P = G.player; if (P.inVehicle || P.dead || P.controlLocked || !G.combat || !G.combat.current().ranged || P.ch.weapon === 'none') return;
    const aim = P.aiming, fx = Math.sin(P.yaw), fz = Math.cos(P.yaw), R = aim ? 15 : 6.5;
    let crime = false;
    for (const p of this.list) {
      if (p.dead || p.vehicle || p.air || p.scareT > 0 || !(p.state in CALM) || p.hostile) continue;
      const dx = p.x - P.x, dz = p.z - P.z, d = Math.hypot(dx, dz); if (d > R || d < 0.01) continue;
      if (aim) { if (d > 4 && (dx * fx + dz * fz) / d < 0.86) continue; } else if (Math.abs(wrapAngle(Math.atan2(-dx, -dz) - p.yaw)) > 1.5) continue;
      if (!G.col.lineOfSight(p.x, p.y + 1.5, p.z, P.x, P.y + 1.3, P.z)) continue;
      p.scareT = rand(7, 12);
      if (p.role === 'cop') { if (aim) crime = true; else p.say('copWeapon', true); continue; }
      if (p.role !== 'civ') continue;
      if (aim) {
        crime = true;
        if (p.weapon !== 'fists' && p.aggression > 0.6) { p.attack(P); p.say('thug', true); }
        else if (p.temper === 'timid' || (d < 5 && chance(0.5))) { p.cower(rand(3, 6)); p.say('cower', true); }
        else if (d < 8) { p._handsUp(rand(2.5, 5)); p.say(chance(0.5) ? 'cower' : 'stare', true); }
        else if (p.temper === 'nosy' && d > 9) { if (G.life) G.life._film(p, P.x, P.z, rand(4, 7)); else p.gawk(P.x, P.z, rand(4, 7), 'phone', d); p.say('record'); }
        else { p.flee(P.x, P.z, rand(6, 10)); p.say(chance(0.5) ? 'stare' : 'flee'); }
      } else if (p.temper === 'timid') { p.flee(P.x, P.z, rand(3, 5), true); p.say('stare'); }
      else if (p.temper === 'nosy') { p.gawk(P.x, P.z, rand(2.5, 4), 'idle', Math.max(5, d)); p.say('stare'); }
      else if (p.temper === 'normal' && chance(0.5)) { p.flee(P.x, P.z, rand(2, 3.5), true); p.say('stare'); }
    }
    if (crime && G.police) G.police.crime('brandish', P.x, P.z);
  }
  // everyone near a live grenade runs from it
  _grenades() {
    const GR = G.combat ? G.combat.grenades : null; if (!GR || !GR.length) return;
    for (const g of GR) {
      if (g.t > 1.7) continue;
      for (const p of this.list) {
        if (p.dead || p.vehicle || p.air || p.evadeT > 0 || p.state === 'scripted' || p.role === 'story') continue;
        const dx = p.x - g.x, dz = p.z - g.z; if (dx * dx + dz * dz > 64) continue;
        p._evade(dx || 0.1, dz, Math.min(1.5, g.t + 0.2)); p._dropCover(); if (p.state === 'attack') { p.cs = 'engage'; p.coverT = 0.5; p._bark('gangGrenade', 'copCover'); } else if (p.role === 'civ') p.flee(g.x, g.z, 8);
      }
    }
  }
  // bodies left in the street bring an ambulance
  _bodies() {
    const P = G.player; if (!G.police || !G.police.medicCall || G.police.level > 1 || P.remote) return;
    let called = false;
    for (const p of this.list) {
      if (!p.dead || p.vehicle || p.deadT > 70 || p.y < M.WATER_Y) continue;
      const d = dist2(p.x, p.z, P.x, P.z); if (d > 120) continue;
      // people who come across a body later notice it too
      if (d < 70 && p.deadT > 2 && G.police.level === 0) { this._body = p; this.alarm(p.x, p.z, 13, 'body', null); this._body = null; }
      if (called || p.medicCalled || p.deadT < 8 || p.role === 'cop' && G.police.level > 0) continue;
      if (G.police.medicCall(p)) { p.medicCalled = true; called = true; }
    }
  }

  update(dt) {
    const P = G.player, L = this.list;
    this.coverBudget = 2;
    this.squadT -= dt; if (this.squadT <= 0) { this.squadT = 0.33; this._squads(); }
    this.scanT -= dt; if (this.scanT <= 0) { this.scanT = 0.4; this._weaponScan(); }
    this.nadeT -= dt; if (this.nadeT <= 0) { this.nadeT = 0.15; this._grenades(); }
    this.bodyT -= dt; if (this.bodyT <= 0) { this.bodyT = 3; this._bodies(); }
    this.panicT2 = (this.panicT2 || 0) - dt; if (this.panicT2 <= 0) { this.panicT2 = 0.4; this._panicSpread(); }
    if (this.brawl) this._brawl(dt);
    if (this._due.length) this._reactions();
    // population control: how busy this part of the city is at this hour, in this weather
    if ((P.x - (this._px ?? 1e9)) ** 2 + (P.z - (this._pz ?? 1e9)) ** 2 > 3600) { this._jumped = true; this.spawnT = 0; } this._px = P.x; this._pz = P.z;
    this.frameN++; this.spawnT -= dt;
    let ambient = 0; for (const p of L) if (!p.persist && !p.vehicle) ambient++; this.ambientNow = ambient;
    { const hour = G.sky ? G.sky.hour : 12, rain = G.sky ? G.sky.w.rain : 0, d = M.districtAt(P.x, P.z), did = d ? d.id : '';
      let dens = (hour > 7 && hour < 21 ? 1 : hour >= 21 || hour < 1 ? 0.62 : hour < 5 ? 0.24 : 0.5) * (1 - rain * 0.45) * this.density;
      if (did === 'CROWN') { if (hour > 11.5 && hour < 14) dens *= 1.3; else if (hour > 19 || hour < 6) dens *= 0.45; else if (hour > 7.5 && hour < 9.5 || hour > 17 && hour < 19) dens *= 1.1; } // lunch hour and the commute
      if (did === 'AZURE') { if (hour >= 20 || hour < 3) dens = Math.max(dens, 0.95); else if (hour > 10 && hour < 18 && rain < 0.3) dens *= 1.15; } // nightlife; the beach on a sunny afternoon
      if (did === 'IRONSIDE' || did === 'DOCKS') dens *= hour > 6 && hour < 18 ? 0.6 : 0.3; if (did === 'VISTA' || did === 'EASTBROOK') dens *= 0.55; if (did === 'AIRPORT') dens *= 0.4;
      if (did === 'BAY' || did === 'OCEAN' || did === 'HILLS' || did === 'BRIDGE') dens *= 0.3;
      if (G.quality.crowd === 'phone') dens = Math.min(dens, 1); // phones and Low keep their old ceiling
      this.target = P.remote ? 0 : Math.max(2, Math.round(this.ambientCap * dens * this.crowdScale)); }
    if (this.enabled && this.spawnT <= 0 && !P.remote) {
      this.spawnT = 0.25;
      const reserve = Math.max(0, Math.round(this.target * 0.3) - (this.life ? this.life.count : 0)), want = this.target - reserve, fill = ambient < this.target * 0.35 && !!G.hud && G.hud.fadeV > 0.6;
      // just put down in another part of town: its street is peopled there and then, not a few at a time in plain sight
      if (this._jumped) { this._jumped = false; this._jumpT = G.time + 0.05; for (let k = 0, n = Math.min(26, Math.round(want * 0.85) - ambient); k < n; k++) this._spawnAmbient(true); }
      const per = Math.max(1, Math.min(4, Math.round(this.ambientCap / 38)));
      for (let k = 0; k < per && ambient + k < want; k++) this._spawnAmbient(fill);
      if (ambient > this.target * 1.3 + 4) { this.cullT -= 0.25; if (this.cullT <= 0) { this.cullT = 1; this._cull(); } }
    }
    this._crowdAuto(dt);
    if (this.life) { try { this.life.update(dt); } catch (e) { if ((G.errCount = (G.errCount || 0) + 1) < 20) console.error(e); } }
    const cyaw = G.cam ? G.cam.yaw : 0, fx = Math.sin(cyaw), fz = Math.cos(cyaw);
    this.crowd.build(L, P.x, P.z, 80); pathTick();
    const CP = G.chars && G.chars.phys; if (CP && !CP.onVehicleImpact) { const byCh = this._byCh || (this._byCh = new WeakMap()); CP.onVehicleImpact = (v, e) => { let p = byCh.get(e.ch); if (!p) { p = this.list.find((q) => q.ch === e.ch); if (p) byCh.set(e.ch, p); } if (p && !p.removed) p._ragCarHit(v, e.speed); }; }
    const QL = G.quality, goneB = QL.pedGone ? QL.pedGone[0] : 95, goneA = QL.pedGone ? QL.pedGone[1] : 150, lod2 = QL.lite ? 28 : 45, lod4 = QL.lite ? 52 : 75; // (Lite: a smaller bubble of ambient people, lite.js)
    for (let i = L.length - 1; i >= 0; i--) {
      const p = L[i];
      const dx = p.x - P.x, dz = p.z - P.z, d = Math.hypot(dx, dz);
      if (p.remove) { this.remove(p); continue; }
      if (p.leaving && (G.hud.fadeV > 0.95 || d > 55 || (p.leaving === 2 && !P.interior) || (d > (p.leaving === 2 ? 5 : 12) && !p.dead && !inView(p.x, p.y + 1, p.z)))) { this.remove(p); continue; } // done with their scene, and nobody is looking (sendOff)
      if (!p.persist && !p.vehicle) {
        if (d > goneA || (d > goneB && (dx * fx + dz * fz) < 0) || (p.dead && p.deadT > 40 && d > 30) || (p.dead && p.deadT > 120)) { if (!p.dead && (p.calling || p.wantCall || p.fleeThen === 'call') && G.police && G.police.offCall) G.police.offCall(p); this.remove(p); continue; } // a witness who walks out of range still makes the call
        if (P.remote && d > 60) { this.remove(p); continue; }
      } else if (p.dead && p.persist && p.deadT > 60 && d > 60 && !p.keepBody) { this.remove(p); continue; }
      // simulation LOD: calm people far away think less often
      let n = 1; if (!p.persist && !p.vehicle && p.role !== 'cop' && (p.state in CALM || p.state === 'flee') && !p.air && !(p.evadeT > 0) && !(p.stagT > 0) && !(p.downT > 0)) n = d > lod4 ? 4 : d > lod2 ? 2 : 1;
      if (n > 1) { p._simAcc = (p._simAcc || 0) + dt; if ((this.frameN + p.id) % n) continue; const sdt = Math.min(0.3, p._simAcc); p._simAcc = 0; p.update(sdt, d < 75, d); }
      else { p._simAcc = 0; p.update(dt, d < 75 || (p.persist && d < 170), d); }
    }
  }
}
