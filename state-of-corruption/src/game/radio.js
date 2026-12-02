// Radio talk: DJ links, commercials and news bulletins that play between songs on the four stations.
// Pure data plus a small scheduler; every line here is recorded by tools/voices. Keep the text speakable.

// one host per station, in the order of STATIONS in engine/audio.js
export const DJS = [
  { id: 'SKIP', station: 'VALENCIA FM 98.1', lines: [
    'You\'re locked in to Valencia F M, ninety-eight point one, where the hits never stop and neither does the traffic! I\'m Skip Delgado, and I am legally required to be this happy.',
    'That one goes out to everyone stuck on the Halloran Expressway. Look to your left. Look to your right. One of those people is about to cut you off.',
    'It\'s another beautiful day in Port Valencia! Air quality is yellow, the water is technically swimmable, and the rent is up again. Let\'s dance about it!',
    'Valencia F M traffic. There\'s a car on fire on Crown Avenue. If that\'s your car, congratulations, you\'re on the radio!',
    'Skip Delgado here. My therapist says I use enthusiasm as a shield. I say, here\'s another banger!',
    'Caller number nine wins two tickets to the Valencia Arena! Caller number ten, please stop calling. We talked about this.',
    'Remember, Port Valencia. If you see something, say something. Unless it\'s downtown. Then you saw nothing. More music!',
    'Ninety-eight point one, the sound of the coast, brought to you by the Meridian Group. Meridian. We\'re probably building on your block right now.',
  ] },
  { id: 'DEE', station: 'NARROWS 88.3', lines: [
    'This is Narrows eighty-eight three, the people\'s frequency. Auntie Dee on the dial, broadcasting from above the laundromat, same as always.',
    'Shout out to everybody on Mercy Avenue holding it down. They keep trying to buy this neighborhood. We keep not selling.',
    'Somebody tell the landlord on Hudson Street the heat\'s been out since Tuesday. Yeah, I said it on the radio. Fix it, Gerald.',
    'You know what I miss? When the only thing getting developed around here was talent. Here\'s some of that.',
    'City Hall says crime is down. City Hall also says the bridge toll is temporary. Auntie Dee says turn it up.',
    'If you\'re new to the Narrows, welcome. Tip your bodega man, don\'t park on Thirteenth, and mind your business. That\'s the whole orientation.',
    'Rosa\'s Diner still does the best plate in the city. And no, she is not paying me to say that. She\'s paying me in pie.',
    'Keep your head up and your doors locked. This is eighty-eight three. We\'re still here.',
  ] },
  { id: 'CLOUD', station: 'ELYSIUM 104.5', lines: [
    'This is Elysium, one oh four point five. I am D J Saint Cloud. Breathe in. Breathe out. Now spend.',
    'You are listening to the sound of a velvet rope lifting. For some of you. Not all of you.',
    'Last night at Club Elysium, a man tipped the bartender a wristwatch. That is the energy. Carry it into your day.',
    'Elysium, one oh four five. If you have to ask what the cover charge is, the music is free out here. Enjoy the parking lot.',
    'Mister Hale would like to remind our listeners that Club Elysium is a place of love, light, and absolutely no photography.',
    'I played a set in Monaco once. Nobody clapped. They were too rich to move their hands. Beautiful.',
    'Hydrate. Elevate. Validate your parking. This is Saint Cloud.',
    'This next one is deep. Deeper than your conversation with that girl by the bar. Let it wash over you.',
  ] },
  { id: 'CRANE', station: 'MIDNIGHT BAY 91.9', lines: [
    'Midnight Bay, ninety-one point nine. I\'m Julian Crane. It\'s late, the city\'s wet, and nobody\'s telling the truth. Let\'s have some music.',
    'That was for the night shift. The cab drivers, the nurses, the men waiting in parked cars for reasons they\'d rather not discuss.',
    'I\'ve lived in Port Valencia forty years. The skyline keeps getting taller. The people keep getting shorter. Here\'s a ballad.',
    'They say this city never sleeps. It sleeps. It just keeps one eye open.',
    'If you\'re driving home right now, take the coast road. If you\'re not driving home, well. I won\'t ask.',
    'A listener wrote in to ask if things were better in the old days. No. But the saxophones were closer to the microphone.',
    'This next one was recorded in a single take, in a room that is now a parking structure. Listen while you can.',
    'Midnight Bay. For everyone who\'s still up, and everyone who can\'t afford to stop.',
  ] },
];

// commercials: each is a list of [voice, text]
export const ADS = [
  [['AD_F', 'Imagine waking up above it all. Harborview Residences, by the Meridian Group. Floor to ceiling glass. Private elevators. And a breathtaking view of the neighborhood we replaced.'], ['AD_F', 'Harborview. You\'ve earned the right to look down.']],
  [['AD_DEEP', 'Do you have what it takes to protect and serve? Can you write a report in under nine hundred words? The Port Valencia Police Department is hiring.'], ['AD_DEEP', 'Great benefits. Flexible ethics. Port Valencia P D. We\'ll get there when we get there.']],
  [['AD_LAW', 'Have you been hit by a car? Did the driver get out, take your wallet, and drive away in a different car? You may be entitled to compensation.'], ['AD_LAW', 'Call Brannigan and Brannigan. One of us is always out on bail. That\'s our guarantee.']],
  [['AD_M', 'Tired? Weak? Legally a liability? Crack open a Redline! Six hundred milligrams of focus in every can!'], ['AD_F', 'Redline is not a food. Do not operate Redline while driving. If your heartbeat becomes audible to others, stop drinking Redline.']],
  [['AD_DEEP', 'Mayor Aldane believes in Port Valencia. He believes in jobs. He believes in safety. He believes in whatever you believe in, and he would love to hear about it at a private dinner.'], ['AD_DEEP', 'Aldane. Four more years. Paid for by Friends of Friends of the Mayor.']],
  [['AD_M', 'Got something you need to keep safe? Something big? Something that isn\'t technically yours? U-Lock Storage, in Ironside. No cameras. No questions. No refunds.']],
  [['AD_F', 'Need a ride? There\'s Hitch. Tap the app, and a stranger with a four point two rating will arrive in a car that smells like pine and regret.'], ['AD_F', 'Hitch. It\'s probably fine.']],
  [['AD_M', 'New paint. New plates. New you. Wrench Works. We don\'t ask where the car\'s been, and you don\'t ask about the smell.']],
  [['AD_DEEP', 'At Iron Sights Armory, we believe every citizen has the right to feel safe. And every citizen standing near them has the right to feel nervous.'], ['AD_DEEP', 'Iron Sights. Come in. Browse. Don\'t point.']],
  [['AD_F', 'Do you lie awake worrying about money, crime, or that sound outside your window? Ask your doctor about Placidol.'], ['AD_M', 'Side effects may include calm, deep calm, a calm so deep your family becomes concerned, and dry mouth.']],
  [['AD_LAW', 'At First Calloway Trust, we treat your money like it\'s our own. Which, after the fees, most of it is.']],
  [['AD_F', 'The Valencia Ledger. Still printing. Still asking. Still getting sued. Subscribe today, while there\'s still a today to subscribe to.']],
  [['AD_M', 'Bay Burger\'s new Triple Harbor Stack! Three patties, two cheeses, and one sauce we are not allowed to describe on the radio.'], ['AD_M', 'Bay Burger. You\'re already in the drive-through.']],
];

// news bulletins. `when(S)` receives the story object (S.done is a Set of finished mission ids, S.flags the choices made).
// Items with no `when` are evergreen; the story bulletins at the end are in story order and the newest one airs first.
export const NEWS = [
  { id: 'toll', lines: [['NEWS', 'Valencia News Radio. The city council has voted to extend the temporary Halloran Bridge toll for a nineteenth consecutive year. A spokesperson called the toll, quote, practically a tradition.']] },
  { id: 'gulls', lines: [['NEWS', 'Valencia News Radio. Azure Pier was closed for an hour this morning after a seagull stole a tourist\'s car keys. The gull remains at large. The tourist remains at the pier.']] },
  { id: 'rent', lines: [['NEWS', 'Valencia News Radio. A new study finds the average Port Valencia resident now spends sixty percent of their income on rent, and the other sixty percent on parking.']] },
  { id: 'crime', lines: [['NEWS', 'Valencia News Radio. Police Chief Brandt announced today that crime is down eleven percent. Asked how the figure was calculated, the chief ended the press conference.']] },
  { id: 'heat', lines: [['NEWS', 'Valencia News Radio. Forecasters expect sunshine, followed by rain, followed by an apology. Carry a jacket. Carry an umbrella. Carry on.']] },
  { id: 's_castellan', when: (S) => S.done.has('oldfriends'), lines: [['NEWS', 'Valencia News Radio. Castellan Jewelers in the Crown District was robbed last night, for the second time in five years. The owner told reporters he is, quote, starting to take it personally.']] },
  { id: 's_vireo', when: (S) => S.done.has('borrowed'), lines: [['NEWS', 'Valencia News Radio. A sports car worth more than most apartments was stolen in broad daylight yesterday. The owner described the thief as, quote, fast.']] },
  // ---- heists and side stories (story_heists.js, story_side.js)
  { id: 's_corvane_truck', when: (S) => S.done.has('armour'), lines: [['NEWS', 'Valencia News Radio. An armoured truck belonging to Corvane Armored was stolen from outside a Foundry Street convenience store last night. The guards were inside at the time, arguing about pickles.']] },
  { id: 's_corvane', when: (S) => S.done.has('countinghouse'), lines: [['NEWS', 'Valencia News Radio. Armed men raided the Corvane Armored depot in Ironside overnight. Corvane insists that nothing of value was taken, and has declined to explain what, in that case, it keeps in a vault.']] },
  { id: 's_ledger', when: (S) => S.done.has('papertrail'), lines: [['NEWS', 'Valencia News Radio. Shots were fired inside the offices of the Valencia Ledger last night. The paper says it will publish tomorrow as normal, with a few more holes than usual.']] },
  { id: 's_lowtide_van', when: (S) => S.done.has('lt_chain'), lines: [['NEWS', 'Valencia News Radio. A police van carrying evidence to the city incinerator was forced off the road on Tillman Street. The department says the boxes contained, quote, nothing important, which is why they were being burned.']] },
  { id: 's_docks', when: (S) => S.done.has('dockside'), lines: [['NEWS', 'Valencia News Radio. A gun battle at the Port of Valencia container yard left several men dead overnight. Police Chief Harlan Brandt called it an isolated dispute between forklift operators.']] },
  { id: 's_race', when: (S) => S.done.has('halloran'), lines: [['NEWS', 'Valencia News Radio. An illegal street race shut down the Halloran Bridge last night. Police say they are reviewing the footage, mostly because it is extremely good.']] },
  { id: 's_drill', when: (S) => S.done.has('hotwork'), lines: [['NEWS', 'Valencia News Radio. A four-ton core drill has been stolen from the Harbor Renewal site on the quay. Meridian says construction will not be delayed. Construction has not started.']] },
  { id: 's_calloway', when: (S) => S.done.has('deposit'), lines: [['NEWS', 'Valencia News Radio. The First Calloway Trust was robbed last night. The bank will not say which deposit boxes were opened. Three city councilmen have since cancelled their appearances, citing, quote, a sudden interest in fishing.']] },
  { id: 's_pinkslips', when: (S) => S.done.has('sw_slips'), lines: [['NEWS', 'Valencia News Radio. Residents of the Crosstown report an illegal street race for, quote, pink slips. A tyre shop in Eastbrook briefly changed hands and then changed back. The owner has asked us to mention his alignment special.']] },
  { id: 's_ridgeline', when: (S) => S.done.has('sw_final'), lines: [['NEWS', 'Valencia News Radio. The final Ridgeline Invitational, run before the road is paved for Meridian homes, ended in a protest from the organiser, Lyle Whitcombe. Race officials say the result stands. So, they add, does the corner.']] },
  { id: 's_tower', when: (S) => S.done.has('glasstower'), lines: [['NEWS', 'Valencia News Radio. A fundraiser at Meridian Tower ended early last night after what the company called a minor security matter. Guests were asked to leave by the stairs.']] },
  { id: 's_diner', when: (S) => S.done.has('ashes'), lines: [['NEWS', 'Valencia News Radio. Rosa\'s Diner, a Narrows landmark for thirty years, was shot up last night by armed men. The owner is in stable condition. Callers to this station say officers were ordered to stand down. The department has no comment.']] },
  { id: 's_catering', when: (S) => S.done.has('guestlist'), lines: [['NEWS', 'Valencia News Radio. A catering van was hijacked on Ocean Drive on the eve of the Police Benevolent gala. Eight hundred vol-au-vents were recovered. Seven hundred and ninety-nine were recovered.']] },
  { id: 's_yacht', when: (S) => S.done.has('probablecause'), lines: [['NEWS', 'Valencia News Radio. Shots were fired at Chief Brandt\'s charity gala aboard his yacht, Probable Cause, last night. The Chief\'s office stresses that the Chief was not seasick. The yacht has never left the pier.']] },
  { id: 's_lowtide', when: (S) => S.done.has('lt_live'), lines: [['NEWS', 'Valencia News Radio. A podcast broadcast live on Narrows eighty-eight three last night has been downloaded four hundred thousand times. Chief Brandt has called it, quote, an act of war. The podcast has called him back.']] },
  { id: 's_mayor', when: (S) => S.done.has('honor'), lines: [['NEWS', 'Valencia News Radio. Mayor Thomas Aldane missed a ribbon-cutting on Azure Pier last night after his car was forced off the road. His office says the Mayor is resting, and will not be taking questions. Possibly ever.']] },
  { id: 's_hangar', when: (S) => S.done.has('keeper'), lines: [['NEWS', 'Valencia News Radio. Gunfire was reported overnight at Port Valencia International, near a private hangar leased to the Meridian Group. The airport described the incident as a gas leak. Witnesses described the gas as very loud.']] },
  { id: 's_end_revenge', when: (S) => S.done.has('finale') && S.flags.ending === 'revenge', lines: [['NEWS', 'Valencia News Radio. Marcus Hale, the nightclub owner long rumoured to run this city\'s underworld, is dead. Police have no suspects. Nobody we called seemed surprised.']] },
  { id: 's_end_power', when: (S) => S.done.has('finale') && S.flags.ending === 'power', lines: [['NEWS', 'Valencia News Radio. Club Elysium reopened last night under new management. Asked who the new owner is, staff would say only that he drives himself.']] },
  { id: 's_end_redemption', when: (S) => S.done.has('finale') && S.flags.ending === 'redemption', lines: [['NEWS', 'Valencia News Radio. The Valencia Ledger has published what it calls the Meridian ledger. The Mayor has resigned. Chief Brandt and Victoria Lang are in custody. On Narrows eighty-eight three, Auntie Dee called it, quote, about time.']] },
];

export class RadioShow {
  constructor() { this.used = new Set(); this.n = 0; this.heard = new Set(); }
  _pick(list, tag) {
    let pool = []; for (let i = 0; i < list.length; i++) if (!this.used.has(tag + i)) pool.push(i);
    if (!pool.length) { for (let i = 0; i < list.length; i++) this.used.delete(tag + i); pool = list.map((_, i) => i); }
    const i = pool[Math.floor(Math.random() * pool.length)]; this.used.add(tag + i); return list[i];
  }
  // next break for a station: a list of [who, text]
  next(station, story) {
    const dj = DJS[station]; if (!dj) return null;
    const n = this.n++, link = () => [[dj.id, this._pick(dj.lines, 'd' + station + '_')]];
    if (n % 3 === 1) return this._pick(ADS, 'a');
    if (n % 3 === 2) {
      const fresh = NEWS.filter((x) => !this.heard.has(x.id) && (!x.when || (story && x.when(story))));
      // story bulletins first, most recent last in the list
      const item = fresh.filter((x) => x.when).pop() || fresh[Math.floor(Math.random() * fresh.length)];
      if (item) { this.heard.add(item.id); return item.lines; }
    }
    return link();
  }
}
