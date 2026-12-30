# No Encore

An original first-person comedy horror game for the browser. The party is over and you are the last guest left in Magnus Vane's mansion. He wants you to hear his whole album. Get out before he finds you.

![Magnus Vane in his great hall, among gold statues of himself](docs/hall.jpg)

Magnus Vane, his house and his music are made up for this game.

## Play

Open `index.html` in a browser, or serve the folder:

```bash
python3 -m http.server 8000   # then visit http://localhost:8000/
```

It plays with touch on a phone, or with keyboard and mouse. No build step and no asset files: every texture, model and sound is made by the code at load. The only library is three.js r149, in `vendor/`. The two fonts come from Google Fonts, with fallbacks if you are offline.

| Keys | |
|---|---|
| `W A S D`, mouse | Move, look |
| `Shift` / `C` | Run / crouch |
| `E` or click | Use. Hold for long jobs |
| `F` | Phone torch |
| `G` | Throw a camera |
| `Esc` or `P` | Pause |

On a phone, drag with the left thumb to move (push past the ring to run) and with the right thumb to look.

## How it works

- **One goal at a time.** It is at the top of the screen, and a gold marker points to the next doorway on the way there. There are eight, ending with the gold buggy.
- **He sees only what his spotlight falls on.** White is strolling, amber is curious, pink is chasing you.
- **He stands among his own statues.** With his light off he takes a pose on an empty plinth and waits. The statues are all gold. He is wearing a teal suit.
- **You can get away.** He roars before he runs, a shut door slows him down, and he only pulls you out of a wardrobe if he was close enough to watch you climb in.
- **He cannot bear anyone else's music.** Play a record and he has to come and stop it. Throw a camera and he has to stop and pose.
- **Three catches and the run is over.** You keep your progress until then.

![With the power cut, the torch shows that one of the statues is not a statue](docs/statue.jpg)

## Code

| File | |
|---|---|
| `js/map.js` | Rooms, doors, furniture, statues; sight lines, collision and routes |
| `js/game.js` | Rules, goals (`STEPS`), the opening, the player, difficulty settings (`DIFFS`), his lines (`LINES`) |
| `js/hunter.js` | Vane's senses and behaviour |
| `js/sculpt.js`, `js/vane.js` | His body, sculpted from solids; his poses, movement and skin |
| `js/world.js` | Geometry, baked light, the escape scene |
| `js/props.js`, `js/geo.js` | Models and the builder they use |
| `js/textures.js`, `js/audio.js` | Painted surfaces and synthesised sound |
| `js/ui.js`, `js/main.js` | Menus, HUD, input, the frame loop and the final picture pass |
