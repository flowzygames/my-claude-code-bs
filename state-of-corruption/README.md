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

To serve it locally instead:

```
npm install
npm run serve      # http://localhost:8080
```

## Controls

| | Keyboard and mouse | Gamepad |
|---|---|---|
| Move / steer | W A S D | Left stick |
| Look / aim | Mouse (right button to aim) | Right stick / LT |
| Sprint (stamina) · Wheelie on a bike | Shift | L3 |
| Jump · Vault · Handbrake | Space | A |
| Dodge roll | Z, or Space while aiming | A while aiming |
| Take / leave cover | Q | RB |
| Enter, exit, interact | F or E | Y |
| Fire · Punch | Left mouse | RT |
| Reload | R | B |
| Weapon wheel (slow motion) · Next weapon | Hold Tab · mouse wheel, 1–8 | Hold LB · X |
| Horn / siren · Radio | H · T | |
| Look behind · Car camera / shoulder swap | C · V | RB · D-pad up |
| Phone (messages, calls) | N | |
| Start a taxi shift | G (in a Cabbie) | |
| Map · Pause | M · Esc | Back · Start |

Touch devices get an on-screen stick, a look area and context buttons, with aim assist. Landscape is recommended. In cutscenes the controls hide; tap to advance a line, or use SKIP.

Click the game to capture the mouse. If the browser refuses (some embedded frames do), the camera follows the car on its own and the arrow keys turn and tilt the view on foot. On a laptop trackpad, set Aim button to Toggle and Aim assist to Light in Settings.

## What is in it

**The city.** About five square kilometres, generated at start-up, with recessed windows and lit rooms behind the glass, shop fronts you can see into, fire escapes, awnings, street furniture and trees: the glass towers of the Crown District, Midtown, the Narrows, Azure Beach with its pier and Ferris wheel, the suburbs of Vista Heights and Eastbrook, the Ironside industrial belt, a container port with gantry cranes and a moored freighter, the Halloran suspension bridge, and Port Valencia International on Calloway Island. Day and night run on a 24-minute cycle with clear skies, overcast, rain, thunderstorms and fog.

**The map.** The pause map is a 3D model of the city drawn by the game's own renderer: district-tinted buildings at their real heights, roads by class, the bridge, water, parks and landmarks, with a lit night version. It opens tilted over you and eases to top-down as you zoom out; V snaps to a flat classic view. Drag (or W A S D) to move, wheel or pinch to zoom, right-drag or Q E to rotate and R F to tilt, click or tap to set a waypoint (a glowing route follows the roads), C to find yourself, 1–5 or the side panel to filter missions, shops, services, activities and events. On a gamepad the left stick moves a cursor, the right stick rotates and tilts, the triggers zoom, A sets a waypoint, X opens the filters, Y finds you, RB toggles 2D and B goes back. The minimap rotates with you or stays north-up, can tilt, opens up with speed and points to what is off its edge (Settings).

**Life.** Traffic follows lanes, stops for signals and pedestrians, honks, swerves around wrecks and panics at gunfire. Pedestrians walk the sidewalks, cross streets, chat, flee, cower or fight back. They are drawn from about fifty kinds of people — office workers and couriers in the Crown District, corner crews and vendors in the Narrows, surfers, skaters, tourists and lifeguards at Azure Beach, dock crews in hi-vis, clubbers and bouncers at night, dog walkers in the suburbs, buskers, street preachers, nurses, delivery riders and more — each with their own clothes, walk, voice and things in their hands, in a mix that follows the district, the hour and the weather. They sit on benches, queue at food carts, smoke outside work, wait for the bus, argue, gossip in pairs about the city and what you have been up to, film your crimes on their phones and drop it all to run when the shooting starts. Pigeons scatter, gulls circle the beach and the quays, strays slink round the dumpsters and dogs pull at their leashes. Street lamps, hydrants, bins and signals break when you drive through them.

**Driving.** Seventeen vehicles — muscle car, compacts, sedans, sports and super cars, SUV, pickup, vans, a box truck, a city bus, a motorcycle, taxis and emergency vehicles — each with its own body, cabin, lights, acceleration, grip and weight. Cars crumple, smoke, burn and explode. Six stunt ramps are hidden around the map.

**Trouble.** A five-star wanted system with witnesses, pursuit cars that deploy officers, roadblocks, SWAT trucks, federal SUVs and a helicopter with a searchlight. Break line of sight to lose them, or pay Jax for a respray.

**Story.** A playable prologue — the job that went wrong five years ago — then fourteen missions and three finales (Revenge, Power, Redemption), each with its own epilogue. Every mission opens and closes with a directed cutscene, there is banter in the car and phone calls between jobs, and the people around you remember what you did with a set of photographs, a stolen truck, a frightened mayor and a friend who sold you out. There are no glowing circles: the people with work for you are out in the city keeping their own hours (Jax under a customer's car, Petrov feeding the gulls, Okafor leaning on her unmarked car with a coffee), and a job starts when you walk or drive up to them, the camera easing out of the game and into the scene. Some call you instead while you are driving. Destinations are just places on the map; the car pulls up by itself when you get there.

**Heists.** Three scores run through the story, one per act, each planned on a cork board in a shut bowling alley by Miriam Vale, the engineer who built two of the three doors: a cash depot in Ironside, a private bank's box room, and the Chief of Police's yacht. Each has two setup missions, a quiet or loud approach that changes the route, the enemies and the set pieces, and a crew picked on the board — a cheap driver, gunman or hacker costs less of the take and fails at a beat. The split is shown on screen.

**Side stories.** *Sidewinder*: four missions with Dutch Rennick, a rally champion with cataracts, and the co-driver who sold him out in 1989. *Low Tide*: four with Dez Moreau, a former weatherman with a corruption podcast, ending live on air from a roof in the Narrows.

**Voices.** Every line of dialogue is spoken — about 570 lines across 22 parts — along with pedestrian, gang and police shouts, and the four radio stations have hosts, commercials and news that follows the story. The voices are synthetic: they were generated offline with the open Kokoro speech model (Apache-2.0), not recorded by actors. Mouths move with the audio.

**Behind almost every door.** Walk into a shop door and you are inside: every shopfront has its own generated interior (restaurants with a kitchen and a walk-in, bookshops, florists, gyms that leave you fitter, arcades with a playable cabinet and a prize counter, nail salons, offices, check cashing, banks with a vault level, hotels with a room upstairs to sleep in, cinemas, gas stations, a car lot) and the bars in the nightlife districts are clubs with a bouncer, a queue, a dance floor, a DJ, a VIP rope and a back office safe. Apartment blocks have a lobby, a corridor on every floor and flats behind the doors; houses have bedrooms, a kitchen and a car in the garage; warehouses have racking and a night guard; there is a church, a fire station and a car park you can drive into. Every shop can be held up or burgled.

**Everything else.** Taxi shifts, diner deliveries, three street races, payphone contracts, store robberies, random street encounters (muggings, gang shootouts, armored cash trucks, police pursuits), 24 ledger pages to find, enterable shops, clubs, clinics and precincts, weapons, outfits, a car dealership, four safehouses with garages, and businesses that pay out every morning. Progress saves to the browser.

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
| `src/ui/` | HUD, minimap and GPS, menus |
| `src/engine/` | Renderer, post-processing and quality presets, input, audio, music and voice playback |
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

`window.__G.test` exposes a few helpers for poking at the game from the console (`free()`, `car('vireo')`, `arm()`, `tp('elysium')`).

## Notes

- Graphics quality is chosen automatically and can be changed in Settings. Phones start on a sharp, shadowed preset and the game steps resolution and effects down on its own if the frame rate stays low.
- Sound starts after the first click or tap, as browsers require. On an iPhone it plays even with the ring switch on silent.
- This is an original work. Port Valencia, its people, brands and radio stations are fictional.
