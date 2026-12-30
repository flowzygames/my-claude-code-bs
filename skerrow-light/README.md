# Skerrow Light

An original first-person stealth horror game for the browser. You came out to service a dead lighthouse. Something is still trimming the lamp. Get off the rock before the tide takes it.

![The Trimmer crossing the yard](docs/yard.jpg)

## Play

Open `index.html` in a browser, or serve the folder:

```bash
python3 -m http.server 8000   # then visit http://localhost:8000/
```

It plays with touch on a phone, or with keyboard and mouse. No build step and no asset files: every texture, model and sound is made by the code at load. The only library is three.js r149, in `vendor/`.

| Keys | |
|---|---|
| `W A S D`, mouse | Move, look |
| `Shift` / `C` | Run / crouch |
| `E` or click | Use. Hold for long jobs |
| `F` | Torch |
| `Q` / `G` | Throw a bottle / a blue light |
| `Tab` / `Esc` or `P` | What is left to do / pause |

On a phone, drag with the left thumb to move (push past the ring to run) and with the right thumb to look.

## How it works

- **The Trimmer sees only what its beam falls on.** The cone you see is the cone it uses. White is wandering, green is curious, red is hunting you.
- **It hears further than it sees.** Running, doors, wading, broken glass and heavy jobs all carry.
- **The fog horn covers everything.** It sounds for 8 seconds in every 48, and the dial at the top counts down to it.
- **It cannot leave a light burning.** Light a wall lamp or throw a blue light and it has to go and put it out, even in the middle of a chase.
- **Being caught raises the tide.** The boathouse floods in stages, and what you carried is put away on a shelf in the oil store. The fourth time ends the run.

There are two ways off: light the great lamp, or launch the boat. Item positions and the tower's flag code change every run.

![The boathouse at high tide](docs/tide.jpg)

## Code

| File | |
|---|---|
| `js/map.js` | Rooms, doors, furniture, lamps; sight lines, collision and routes |
| `js/game.js` | Rules, items, the player, both endings, difficulty settings (`DIFFS`) |
| `js/hunter.js` | The Trimmer's senses and behaviour |
| `js/world.js` | Geometry, baked light, water, rain, the title scene |
| `js/props.js`, `js/geo.js` | Models and the builder they use |
| `js/textures.js`, `js/audio.js` | Painted surfaces and synthesised sound |
| `js/ui.js`, `js/main.js` | Menus, HUD, input, the frame loop |
