# STATE OF CORRUPTION

An original 3D open-world crime game that runs in the browser. Port Valencia, 2026: a coastal city owned by a developer, a mayor, a police chief and the man who sold you out.

You are **Vincent Cross**, a getaway driver home after five years away. Your brother is missing, your father's garage has a new sign on it, and your old partner is wearing the city like a ring.

![Main menu](docs/menu.png)

| | |
|---|---|
| ![Driving through Midtown](docs/driving.png) | ![Rain in the Narrows with two stars](docs/night-rain.png) |

![Azure Pier at dusk](docs/pier.png)

## Play

Open `index.html` in a desktop or mobile browser. No build step and no server needed — `dist/game.js` is committed. `dist/state-of-corruption.html` is the same game as a single self-contained file.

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
| Sprint | Shift | LB |
| Jump · Handbrake | Space | A |
| Enter, exit, interact | F or E | Y |
| Fire · Punch | Left mouse | RT |
| Reload | R | B |
| Switch weapon | Q, mouse wheel, 1–8 | X |
| Horn / siren · Radio | H · T | |
| Look behind · Camera distance | C · V | RB |
| Start a taxi shift | G (in a Cabbie) | |
| Map · Pause | M · Esc | Back · Start |

Touch devices get an on-screen stick, a look area and context buttons, with aim assist. Landscape is recommended.

If the browser refuses mouse capture (some embedded frames do), the camera follows the car on its own and the arrow keys turn the view on foot.

## What is in it

**The city.** About five square kilometres, generated at start-up: the glass towers of the Crown District, Midtown, the Narrows, Azure Beach with its pier and Ferris wheel, the suburbs of Vista Heights and Eastbrook, the Ironside industrial belt, a container port with gantry cranes and a moored freighter, the Halloran suspension bridge, and Port Valencia International on Calloway Island. Day and night run on a 24-minute cycle with clear skies, overcast, rain, thunderstorms and fog.

**Life.** Traffic follows lanes, stops for signals and pedestrians, honks, swerves around wrecks and panics at gunfire. Pedestrians walk the sidewalks, cross streets, chat, flee, cower or fight back. Street lamps, hydrants, bins and signals break when you drive through them.

**Driving.** Seventeen vehicles — muscle car, compacts, sedans, sports and super cars, SUV, pickup, vans, a box truck, a city bus, a motorcycle, taxis and emergency vehicles — each with its own acceleration, grip and weight. Cars take damage, smoke, burn and explode. Six stunt ramps are hidden around the map.

**Trouble.** A five-star wanted system with witnesses, pursuit cars that deploy officers, roadblocks, SWAT trucks, federal SUVs and a helicopter with a searchlight. Break line of sight to lose them, or pay Jax for a respray.

**Story.** An opening cinematic and nine missions with in-engine dialogue scenes. Three people can come to trust you — or not — and what you do with a set of photographs and a stolen truck decides which of the three endings (Revenge, Power, Redemption) are open to you.

**Everything else.** Taxi shifts, diner deliveries, three street races, payphone contracts, store robberies, random street encounters (muggings, gang shootouts, armored cash trucks, police pursuits), 24 ledger pages to find, enterable shops, clubs, clinics and precincts, weapons, outfits, a car dealership, four safehouses with garages, and businesses that pay out every morning. Progress saves to the browser.

**No assets.** Every building, vehicle, character, texture and sound is generated in code. Four radio stations are played live by a small synthesizer.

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
| `src/engine/` | Renderer and quality presets, input, audio and music |

`window.__G.test` exposes a few helpers for poking at the game from the console (`free()`, `car('vireo')`, `arm()`, `tp('elysium')`).

## Notes

- Graphics quality is chosen automatically (Low on phones) and can be changed in Settings; the game also lowers its resolution on its own if the frame rate drops.
- Sound starts after the first click or tap, as browsers require.
- This is an original work. Port Valencia, its people, brands and radio stations are fictional.
