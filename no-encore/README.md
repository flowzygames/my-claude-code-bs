# No Encore

An original first-person comedy stealth game for the browser. You tried to leave Magnus Vane's party early. Now he is coming to find you, because there are four sides to his new album and you have not heard any of them.

![Magnus Vane crossing the atrium under his own follow-spot](docs/atrium.jpg)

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
| `Q` / `G` | Throw a bottle / a camera |
| `Tab` / `Esc` or `P` | What is left to do / pause |

On a phone, drag with the left thumb to move (push past the ring to run) and with the right thumb to look.

## How it works

- **He sees only what his follow-spot falls on.** The cone you see is the cone he uses. White is strolling, amber is curious, pink is chasing you.
- **He hears further than he sees.** Running, doors, wading, broken glass and heavy jobs all carry. Carpet is quieter than marble.
- **The drop covers everything.** The house system plays for 8 seconds in every 48, and the dial at the top counts down to it.
- **He cannot bear anyone else's music.** Play a record and he has to come and take it off. Throw a camera and he has to stop and pose, even in the middle of a chase.
- **Being caught means hearing one side of the album.** He opens more champagne each time, which floods the basement in stages, and what you carried goes on the island in his shoe closet. After side four, the run is over.

There are two ways out: leak the master tape from the roof stage, or drive off in the gold buggy. Item positions and the lift code change every run.

![The garage after side two](docs/garage.jpg)

## Code

| File | |
|---|---|
| `js/map.js` | Rooms, doors, furniture, record players; sight lines, collision and routes |
| `js/game.js` | Rules, items, the player, both endings, difficulty settings (`DIFFS`), his lines (`LINES`) |
| `js/hunter.js` | Vane's senses and behaviour |
| `js/world.js` | Geometry, baked light, champagne, sky, the title scene |
| `js/props.js`, `js/geo.js` | Models and the builder they use |
| `js/textures.js`, `js/audio.js` | Painted surfaces and synthesised sound |
| `js/ui.js`, `js/main.js` | Menus, HUD, input, the frame loop |
