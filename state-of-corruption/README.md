# STATE OF CORRUPTION

An original 3D open-world crime game that runs in the browser. Port Valencia, 2026: a coastal city owned by a developer, a mayor, a police chief and the man who sold you out.

You are **Vincent Cross**, a getaway driver home after five years away. Your brother is missing, your father's garage has a new sign on it, and your old partner is wearing the city like a ring.

![Main menu](docs/menu.png)

| | |
|---|---|
| ![Driving through Midtown at sunset](docs/driving.png) | ![Rain in the Narrows with two stars](docs/night-rain.png) |
| ![Saint Hale in a Club Elysium cutscene](docs/cutscene.png) | ![The cast](docs/cast.png) |

## Play

Open `index.html` in a desktop or mobile browser. No build step and no server needed — `dist/game.js` and the voice packs in `voice/` are committed. `dist/state-of-corruption.html` is the same game as a single file; it loads the voice packs from `../voice/` and falls back to subtitles alone if they are not there.

`node build.mjs` also writes `dist/state-of-corruption-standalone.html`: one self-contained file (about 24 MB) with the game and every voice pack inlined, which needs nothing else and no network. It is not committed; build it, then copy that one file wherever you want to play. It is the file to use with a controller (see [Controllers and handhelds](#controllers-and-handhelds)).

To serve it locally instead:

```
npm install
npm run serve      # http://localhost:8080
```

## Controls

| | Keyboard and mouse | Controller |
|---|---|---|
| Move / steer | W A S D | Left stick |
| Look / aim | Mouse (right button to aim) | Right stick · LT aims |
| Sprint (stamina) · Wheelie on a bike | Shift | L3 (click to toggle) |
| Jump · Vault | Space | A |
| Dodge roll | Z, or Space while aiming | B, or A while aiming |
| Take / leave cover | Q | RB |
| Enter, exit, interact | F or E | Y |
| Fire · Punch | Left mouse | RT |
| Reload | R | X |
| Weapon wheel (slow motion) · Next weapon | Hold Tab · mouse wheel, 1–8 | Hold LB · tap LB |
| Gas · Brake / reverse · Handbrake | W · S · Space | RT · LT · A |
| Horn / siren · Car camera · Drive-by | H · V · Left mouse | B · X · RB |
| Look behind | C | R3 |
| Phone (messages, calls, car, taxi) | N | D-pad up |
| Hail a free cab (on foot) | H | D-pad down |
| Talk to / provoke whoever you are facing in the street | T / G | D-pad right / left |
| Ride in the back of a cab · take the cab | Hold F by it · tap F twice | Hold Y by it · tap Y twice |
| Radio station | T | D-pad left / right (in a vehicle) |
| Start a taxi shift · Shoulder swap | G (in a Cabbie) · V | D-pad down (in a Cabbie) · D-pad left |
| Map · Pause | M · Esc | View · Menu |

Touch devices get an on-screen stick, a look area and context buttons, with aim assist. Landscape is recommended. In cutscenes the controls hide; tap to advance a line, or use SKIP.

Click the game to capture the mouse. If the browser refuses (some embedded frames do), the camera follows the car on its own and the arrow keys turn and tilt the view on foot. On a laptop trackpad, set Aim button to Toggle and Aim assist to Light in Settings.

## Controllers and handhelds

Every part of the game plays with a controller alone: the title, new game and continue, pause and all of its tabs, every setting, the phone, shops and their minigames, story choices, mission results, cutscenes and the remapping screen. A highlight shows what is selected; the d-pad or left stick moves it (wrapping round lists), **A** selects, **B** goes back, **LB / RB** switch tabs, left and right adjust sliders, the right stick scrolls long pages, and **Menu** (Start) pauses or resumes. In a cutscene **A** moves to the next line and holding **B** skips the scene (a ring fills on the SKIP button).

Xbox and XInput pads (the Legion Go, Steam Deck, ROG Ally, most PC pads), PlayStation and Switch Pro controllers are recognised from the name the browser reports, and every prompt, tutorial and hint switches to that pad's own buttons the moment you touch it — and back to keys when you use the keyboard or mouse. Other pads get neutral glyphs; Settings › Button prompts can force a style.

**Default layout**

| On foot | | Driving | |
|---|---|---|---|
| Left stick | Move | Left stick | Steer |
| Right stick | Look | Right stick | Look |
| LT | Aim | RT | Gas |
| RT | Fire · punch | LT | Brake · reverse |
| RB | Take / leave cover | A | Handbrake |
| LB | Hold: weapon wheel · tap: next weapon | B | Horn · siren |
| X | Reload | X | Camera view |
| Y | Enter a vehicle · interact | Y | Exit |
| A | Jump · vault (roll while aiming) | RB | Drive-by |
| B | Dodge roll | L3 | Wheelie (bike) |
| L3 | Sprint (click to toggle) | R3 | Look behind |
| R3 | Look behind | | |

The d-pad changes with the situation, and a small legend above the radar says what it does right now:

| | On foot | In a vehicle | Inside a shop |
|---|---|---|---|
| Up | Phone | Phone | Phone |
| Down | Hail a cab (jammer near a shop's back door) | Taxi shift in a Cabbie, otherwise camera view | Jammer |
| Left | Shoulder swap (facing somebody: provoke) | Previous station | Scout (cameras and sensors) |
| Right | Ski mask (facing somebody: talk) | Next station | Ski mask |

Inside a shop R3 shouts at the clerk. View opens the map, Menu pauses.

**Settings › Controller & handheld**: button prompts, vibration (off / low / full: gunfire by weapon class, explosions, crashes, kerb strikes, damage and a faint engine idle), look speed per axis, invert vertical look for the pad alone, dead zone and response curve (linear, smooth, precise, fast) for each stick, trigger threshold, handheld mode and interface size. **Remap buttons** opens the layout screen: pick an action, press the button you want, and anything that was on that button swaps over; the d-pad, Menu and View stay fixed. Aim assist (Settings › Aim assist) is tuned for sticks: a snap toward the nearest threat as the gun comes up, slow-down while the reticle is over a target, and a gentle pull only while you are steering or something is moving.

**Handheld mode** turns itself on for a touch screen at a handheld's panel size (1280×800, 2560×1600, or 1920-wide with a controller in use), or pick it in Settings. Menus, the phone, choices and the HUD grow so they read at arm's length on an 8.8-inch 2560×1600 panel or a Steam Deck, and the Handheld graphics preset (also selectable under Graphics quality) is built for a sharp, steady picture on an integrated AMD chip. The scene renders at a resolution set by **Settings › Frame rate** (Performance: 60 fps, 1.3 MP; Balanced, the default: 40 fps, 2.0 MP; Quality: 30 fps, 2.9 MP), drops toward a floor of 75–85 % of that when the frame rate falls short and climbs back with headroom, and is then upscaled to the panel with an edge-adaptive 12-tap filter and sharpened at screen resolution (grain is added after the upscale). Cutscenes always render at full scale. **Frame cap** (Auto / Off / 30 / 40 / 60) paces frames evenly; Auto caps the Handheld preset at its mode's rate, snapped to a whole number of display refreshes where one fits. The preset keeps half-resolution ambient occlusion, screen-space contact shadows, a 2048 sun shadow map with a coarse far cascade, cloud shadows, light shafts, a reflection probe for car paint (with clear-coat), wet-street reflections while the ground is wet, depth of field in cutscenes and 1024 px textures; it drops motion blur and heat haze, and carries lighter crowds. The settings page shows the live render and screen resolution, scale and frame rate (**Performance overlay** puts the same line on screen).

**Playing on a Lenovo Legion Go or Steam Deck**

1. Build once (`npm install`, then `node build.mjs`) and copy `dist/state-of-corruption-standalone.html` to the device (a USB stick or a cloud drive works).
2. Open it in **Edge** or **Chrome** (on a Steam Deck, Chrome from Discover in desktop mode, or added to Steam as a non-Steam game).
3. Go full screen with **F11**, or start the browser in kiosk mode, for example `msedge --kiosk "file:///C:/Games/state-of-corruption-standalone.html" --edge-kiosk-type=fullscreen --autoplay-policy=no-user-gesture-required` or `google-chrome --kiosk --autoplay-policy=no-user-gesture-required "file:///home/deck/state-of-corruption-standalone.html"`. The autoplay flag lets sound start from the controller; without it, browsers wait for one tap on the screen or one key press before they play audio.
4. Press any button on the controllers. On a Legion Go keep them attached (or paired) in XInput mode; on a Steam Deck use the default gamepad layout, not a keyboard-and-mouse template.

The hosted page runs inside another site's frame, and browsers may hide controllers from embedded pages. If the pad does nothing there, the title screen says so; use the standalone file instead.

## Chromebooks and slow laptops

**Lite** is the graphics preset below Low, made for a school Chromebook: a Celeron, Pentium Silver, N100 or MediaTek chip, an integrated GPU, 4 GB of memory and a 1366×768 screen. With **Graphics quality** on **Auto** it is picked for every Chromebook (except one with a strong GPU, 8 GB and eight threads), and for a laptop or desktop without a touch screen that has 4 GB of memory or less, or four threads or fewer, and a weak integrated or software GPU. It is also in the Settings list and at `?q=lite`. A Chromebook that was set to Low, Medium, High or Ultra by hand before Lite existed is moved to Auto once, with a note on screen; pick another preset in Settings to go back.

What Lite changes, largest saving first:

- **Pixels.** One pass straight to the screen at about half a megapixel (943×530 on a 1366×768 screen), stretched to the window by the browser. No multisampling, no shadow maps, no post-processing chain. The resolution controller the Handheld preset uses holds the frame rate chosen in **Settings › Frame rate** (Performance: 40 fps from 0.38 MP; Balanced, the default: 30 fps from 0.5 MP; Quality: 24 fps from 0.72 MP) by dropping to 60 % of that (70 % on Quality) and climbing back when there is headroom.
- **Lights.** Every lit pixel used to loop over the seventeen point and spot lights that exist for cutscenes, interiors, torches and muzzle flashes, nearly all of them dark at any moment, and every shader re-sent them for every material. Lite keeps those lights off the renderer's list and copies the few that matter near the camera into a fixed set of stand-ins: three point lights and one spot light.
- **The scene graph.** World matrices are updated only for what is shown, the detailed meshes of city cells that are not shown wait under one hidden group, and whole cells outside the view or past the far plane draw nothing, near or far.
- **Distance.** Fog and the far plane at 380 m (Low: 800 m); the detailed city within 95 m; props, cars and people drawn nearer and simpler; hair out to 34 m, hats and garment shells to 20 m; nobody outside the view is posed or drawn. The close-up heads of the cast appear in cutscenes only, two at a time.
- **Density.** Eight cars in traffic, eight pedestrians and six parked cars around the player, with shorter spawn and despawn distances, four street animals, and rooms that are not built for the doors a car drives past. Missions still spawn everything they need.
- **Simulation.** Fewer of the cars around the player are full rigid bodies (the player's own car and its physics step are the same on every preset), distant traffic and pedestrians think less often, and the minimap redraws eight times a second.

Start-up builds the city in stages behind a loading screen with a progress bar, so a slow machine shows what it is doing instead of a frozen tab.

To read a number off a friend's machine: **Settings › Performance overlay › On** puts one line at the top left of the screen, for example `Lite (auto) · render 943x530 → window 1366x768 · 31 fps · target 30 · scale 100% · sim 6.4 ms · draw 9.8 ms`: the preset (and whether Auto picked it), the size the scene is drawn at and the window it is stretched to, the frame rate, the controller's target and current scale, and the time the simulation and the renderer's own code took per frame over the last half second.

## What is in it

**The city.** About five square kilometres, generated at start-up, with recessed windows and lit rooms behind the glass, shop fronts you can see into, fire escapes, awnings, street furniture and trees: the glass towers of the Crown District, Midtown, the Narrows, Azure Beach with its pier and Ferris wheel, the suburbs of Vista Heights and Eastbrook, the Ironside industrial belt, a container port with gantry cranes and a moored freighter, the Halloran suspension bridge, and Port Valencia International on Calloway Island. Day and night run on a 24-minute cycle with clear skies, overcast, rain, thunderstorms and fog.

**The map.** The pause map is a 3D model of the city drawn by the game's own renderer: district-tinted buildings at their real heights, roads by class, the bridge, water, parks and landmarks, with a lit night version. It opens tilted over you and eases to top-down as you zoom out; V snaps to a flat classic view. Drag (or W A S D) to move, wheel or pinch to zoom, right-drag or Q E to rotate and R F to tilt, click or tap to set a waypoint (a glowing route follows the roads), C to find yourself, 1–6 or the side panel to filter missions, gun stores, shops, services, activities and events. On a gamepad the left stick moves a cursor, the right stick rotates and tilts, the triggers zoom, A sets a waypoint, X opens the filters, Y finds you, RB toggles 2D and B goes back. The minimap rotates with you or stays north-up, can tilt, opens up with speed and points to what is off its edge (Settings).

**Life.** Traffic drives the road graph on closed-loop control: it holds its lane, keeps a two-second gap, stops on red and decides on amber by stopping distance, takes turns at junctions, waits for oncoming traffic before a left, never blocks the box, overtakes and goes round broken-down cars, unsticks itself with a three-point turn, pulls over for sirens, swerves and brakes from a car about to hit it, bails out and runs from gunfire or a burning car, and spawns and despawns only out of sight. Pedestrians steer round each other and the street furniture, keep to the sidewalks and crossings, and only react to a car they have noticed: they step aside, freeze or dive clear (and some don't make it). They are drawn from about fifty kinds of people — office workers and couriers in the Crown District, corner crews and vendors in the Narrows, surfers, skaters, tourists and lifeguards at Azure Beach, dock crews in hi-vis, clubbers and bouncers at night, dog walkers in the suburbs, buskers, street preachers, nurses, delivery riders and more — each with their own clothes, walk, voice and things in their hands, in a mix that follows the district, the hour and the weather. They sit on benches, queue at food carts, smoke outside work, wait for the bus, argue, gossip in pairs about the city and what you have been up to, shove back when you bump them, gather round a street fight to cheer, film or step in, and when the shooting starts they run, hide behind cars, cower, put their hands up, film it or phone the police. Pigeons scatter, gulls circle the beach and the quays, strays slink round the dumpsters and dogs pull at their leashes. Street lamps, hydrants, bins and signals break when you drive through them.

**Driving.** Seventeen vehicles — muscle car, compacts, sedans, sports and super cars, SUV, pickup, vans, a box truck, a city bus, a motorcycle, taxis and emergency vehicles — on a rigid-body simulation with a slip-based tyre model (one friction ellipse gives wheelspin, ABS, a handbrake that locks the rear and power oversteer), weight transfer you can see in the body roll and pitch, an automatic gearbox the engine note follows, and per-class handling: muscle cars step out, supercars press down at speed, trucks feel their weight, bikes lean. The handling is arcade-sim: the keys turn the car within a tenth of a second and let it go as cleanly, a stick follows a response curve, and a stability control holds the car to the turn you ask for, so there is no lag, no wobble and no snap-spin; tap the handbrake for a slide that comes back by itself. Grip is high (about 1.2–1.5 g in road cars), brakes are strong and the quick cars are quick (sports 0–100 km/h in about 2.8 s, super about 2.2 s). Cars glance off walls, land jumps, rock back onto their wheels, crumple, smoke, burn and explode. Mod-shop upgrades change the numbers. Six stunt ramps are hidden around the map.

**Trouble.** A five-star wanted system. Police see in cones (shorter at night) and hear loud crimes; witnesses phone it in. Pursuit units each get a tactic by star level — tail, PIT, box in, ram, or cut across a junction ahead — and ring a stopped suspect, with officers taking cover behind their own cars and flanking. Lose sight of them and they search outward from where they last saw you along your heading, shown as cones on the radar; stay out of sight and the stars fade. Roadblocks, SWAT trucks, federal SUVs and a helicopter with a searchlight come at higher levels. Gangs and guards fight from cover, reload, flank the cover you are behind, throw what they carry and fall back when hurt; brawlers circle, feint, block, slip and counter. Or pay Jax for a respray.

**Story.** A playable prologue — the job that went wrong five years ago — then fourteen missions and three finales (Revenge, Power, Redemption), each with its own epilogue. Every mission opens and closes with a directed cutscene, there is banter in the car and phone calls between jobs, and the people around you remember what you did with a set of photographs, a stolen truck, a frightened mayor and a friend who sold you out. There are no glowing circles: the people with work for you are out in the city keeping their own hours (Jax under a customer's car, Petrov feeding the gulls, Okafor leaning on her unmarked car with a coffee), and a job starts when you walk or drive up to them, the camera easing out of the game and into the scene. Some call you instead while you are driving. Destinations are just places on the map; the car pulls up by itself when you get there.

**Heists.** Three scores run through the story, one per act, each planned on a cork board in a shut bowling alley by Miriam Vale, the engineer who built two of the three doors: a cash depot in Ironside, a private bank's box room, and the Chief of Police's yacht. Each has two setup missions, a quiet or loud approach that changes the route, the enemies and the set pieces, and a crew picked on the board — a cheap driver, gunman or hacker costs less of the take and fails at a beat. The split is shown on screen.

**Side stories.** *Sidewinder*: four missions with Dutch Rennick, a rally champion with cataracts, and the co-driver who sold him out in 1989. *Low Tide*: four with Dez Moreau, a former weatherman with a corruption podcast, ending live on air from a roof in the Narrows.

**Voices.** Every line is spoken — 8,942 clips, about six and a half hours: the story, phone calls, the four radio stations (hosts, commercials and news that follows the story), dynamic events and walk-up conversations, plus pedestrian, gang and police shouts in 28 street voices. The voices are synthetic: they were generated offline with the open Kokoro speech model (Apache-2.0), not recorded by actors. Faces lip-sync to the clip that is playing (visemes from the sound and the text), blink, and look at whoever is talking.

**Behind almost every door.** Interiors are built inside their real buildings and stream in as you approach, so you walk through the actual door and back out with no loading or teleport: every shopfront has its own interior fitted to its bay (restaurants with a kitchen and a walk-in, bookshops, florists, gyms that leave you fitter, arcades with a playable cabinet and a prize counter, nail salons, offices, check cashing, banks with a stair down to the vault, hotels with a room upstairs to sleep in, cinemas, gas stations, a car lot), and staff doors lead through the stock room to a back door onto the real alley. The bars in the nightlife districts are clubs with a bouncer at the door, a queue, a dance floor, a DJ, a VIP rope and a back office safe. Apartment blocks have a lobby, a lift to every floor and flats behind the doors; houses have bedrooms, a kitchen, a back door to the yard and a car in the carport; warehouses have a roll-up door, racking and a night guard; the fire station and the story's own rooms, Rosa's diner among them, sit in their buildings too. Every shop can be held up or burgled, and the police arrive at the real front door.

**People.** Walk up to anyone in the street and a prompt offers a friendly word or a provoking one. What comes back depends on their job, their temper, the hour, what they can see (a mask, blood, a drawn gun) and what you have already said to them: small talk, a tip about a shop nearby, an apology, a phone in your face, a fist fight, or, if it was a cop, an arrest.

**Getting around.** Valencia Cab Co. runs yellow cabs in every district, day and night, and one is always on its way past you while you are on foot. **Hail** one: with a free cab in sight a prompt appears, and the hail button (H, d-pad down) makes Vincent whistle and wave; the cab pulls over beside him. Or **call** one from the phone: the Taxi tab, or Valencia Cab Co. under Calls. A called cab comes in from out of sight on the quickest clear road (typically 10 to 20 seconds; one that gets held up pushes through or is replaced), shows as a cab icon on the radar even at its edge, stops beside you with a honk and waits about 45 seconds. **Hold** the enter button by it and Vincent walks to the back door, opens it, sits in the back and pulls it shut (a tap never takes the car; tap twice to carjack it, with the usual consequences). The destination menu lists places by kind — your waypoint and the job, a safehouse, the nearest gun store, clothes shop, mod shop, 24/7 store and hospital, places around town — with the fare on every row, or you can pick any point on the map. On the way a fare meter counts up and the ride's buttons stay on screen: **Hurry** (he drives fast and runs lights, for half the fare again), **Skip trip** (pay a little extra: the screen fades and you step out at the far kerb, the clock moved on by the travel time), **Stop here** (pay for the distance covered; hold it instead to jump out without paying), **New destination**, the camera (chase, cinematic cuts, or Vincent's eyes in the back seat) and the radio. The driver is a person: he says hello and grumbles about the traffic, will not take a wanted man (and throws one out), drives off or bails if you point a gun at his cab, hands over the day's takings if you hold it on him at the kerb, and when you run out on a fare he leans on the horn and, more often than not, gets out and phones the police. Stealing a cab still offers the taxi job. The Taxi tab's Places list also sets the GPS.

**Gun stores.** Iron Sights has a store in every district, open 24 hours and on the radar and the map from the start (an orange pistol; the nearest one always sits on the radar's edge, and the map has its own Gun stores filter). Walk in: rifles on the wall behind a glass counter and a clerk who sells handguns, long guns, ammunition and body armour from the first visit, with a workshop for suppressors, magazines, optics, grips, lights, lasers and finishes. Heavy weapons and explosives wait until somebody vouches for you, which also gets you member prices.

**Everything else.** Taxi shifts, diner deliveries, three street races, payphone contracts, store robberies, random street encounters (muggings, gang shootouts, armored cash trucks, police pursuits), 24 ledger pages to find, enterable shops, clubs, clinics and precincts, weapons, outfits, a car dealership, four safehouses with garages, and businesses that pay out every morning.

**Saving.** Pause for **Save Game** and **Load Game** (Load Game is on the title screen too). There is one autosave slot, written after every job, after buying something, every few minutes of free roam and when the tab is closed, and five slots of your own. A save keeps where you stand, the car you are in, the time and the weather along with the story, money, weapons, garage and shops; a save made indoors puts you back on the street outside. Saving by hand is refused during a job and while wanted. **Copy code** turns a save into a line of text and **Enter save code** turns it back, which is how a save moves between computers or survives a browser that does not keep storage (the save screen says so when that is the case). Saves live in the browser's local storage; the save from before slots existed becomes the autosave.

**No art assets.** Every building, vehicle, character, texture, sound effect and song is generated in code; the four radio stations are played live by a small synthesizer. The only shipped media are the voice packs.

## Development

```
npm install
npm run build      # bundle src/ into dist/ (minified)
npm run dev        # rebuild on change, with source maps
```

The source is plain ES modules bundled with esbuild; three.js is the only runtime dependency.

| Path | Contents |
|---|---|
| `src/world/` | Map layout, road graph, procedural textures, city and landmark generation, collision, sky and weather |
| `src/entities/` | Characters, player, vehicles, traffic, pedestrians, police, combat, particles, camera |
| `src/game/` | Mission framework, story, side activities, economy and shops, interiors, saves |
| `src/ui/` | HUD, minimap and GPS, menus, controller navigation (`padnav.js`) and button glyphs (`glyphs.js`) |
| `src/engine/` | Renderer, post-processing and quality presets, input, rumble, the handheld preset, the Lite preset (`lite.js`), audio, music and voice playback |
| `tools/voices/` | Script extraction, casting and the recorder that builds `voice/` |

### Re-recording the voices

Dialogue is found in the source by shape (a speaker id followed by a text literal), so new lines only need recording:

```
node tools/voices/extract.mjs                      # writes tools/voices/script.json
pip install kokoro-onnx numpy                      # plus ffmpeg, and the two Kokoro model files
python tools/voices/synth.py --model MODEL_DIR     # records what is missing, rebuilds voice/
```

Each speaker is a blend of the model's stock voices, set in `tools/voices/cast.json`. A line with no recording still plays as a subtitle.

Each clip is also performed, not just read. `tools/voices/direction.json` gives a line a delivery (neutral, calm, warm, wry, urgent, angry, shout, whisper, scared, sad, pained, drunk, sarcastic) and an intensity; lines without an entry are directed by rules (bark category, `!` and `?!`, ALL-CAPS words, imperatives under fire, a few word cues, the speaker's default). `tools/voices/perform.py` renders the delivery: per-sentence speed and pauses, stressed words, breaths, pitch and contour by PSOLA, whispering by LPC noise resynthesis, vocal effort, compression and drive. Only clips whose direction changed re-record.

```
python tools/voices/direction.py list --who VINCENT                 # what each line will get, and why
python tools/voices/direction.py set "VINCENT|Get in the car." angry 0.6
python tools/voices/measure.py clip.mp3                             # pitch, tone, loudness and artefact checks
```

New screens get controller navigation by registering with `G.padnav.register({ id, priority, active, root, items, back, tabs, hints })` (see the top of `src/ui/padnav.js`); text with key or button hints goes through `glyphs.js` (`{ kbm, pad, touch }` variants with `[[action]]` tokens).

`window.__G.test` exposes a few helpers for poking at the game from the console (`free()`, `car('vireo')`, `arm()`, `tp('elysium')`).

## Notes

- Graphics quality is chosen automatically and can be changed in Settings. Phones start on a sharp, shadowed preset and the game steps resolution and effects down on its own if the frame rate stays low. Chromebooks and other weak laptops start on Lite (see [Chromebooks and slow laptops](#chromebooks-and-slow-laptops)).
- Sound starts after the first click or tap, as browsers require. On an iPhone it plays even with the ring switch on silent.
- This is an original work. Port Valencia, its people, brands and radio stations are fictional.
