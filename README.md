# Simple Track Game

A side-view athletics meet in the browser. The runner is a physics ragdoll: time your strides and they speed up, mistime them and they stumble or faceplant. Other lanes have ragdoll rivals who can have a bad race too.

It is a static site. There is no backend and no account. Best marks stay in the browser via `localStorage`.

Play it at [https://ethanmountainbikes.github.io/simple-track-game/](https://ethanmountainbikes.github.io/simple-track-game/). The site is published from the `gh-pages` branch.

![Meet menu](screenshots/menu.png)

## Play locally

```bash
npm install
npm run dev
```

Open the URL Vite prints, usually [http://127.0.0.1:4317](http://127.0.0.1:4317).

To build the static files and preview them:

```bash
npm run build
npm run preview
```

The built site is the `dist/` folder. Any static file server can host it. Pushes to `main` run the GitHub Actions workflow in `.github/workflows/pages.yml`, which publishes `dist` to GitHub Pages.

## How to play

Alternate the feet. The pace bar follows your step rate. The gold band is a full sprint, about five steps a second. Under the band you are slower. Over it you lose balance. Sprinters start in blocks. Energy only drops while you are moving. Older personal bests were cleared for this update; camera, controls, and kit stay.

- `←` and `→` are the two feet. The L and R buttons and the two halves of the screen do the same thing.
- `A` and `D` also stride. A gamepad uses the shoulder buttons. Rebind them in Settings.
- `↑` jumps. `↓` leans. Holding a foot down leans you too.
- Energy drains as you run, more on the 200m and 400m. Empty energy fades your top speed.
- 200m and 400m follow the oval. Each bend matches each straight, 100m in lane 1, and the camera yaws with the bend. 60m and 100m stay on the home straight. The 110m hurdles use that straight and a short run-out to the finish.
- Settings has a camera-distance slider. Pinch to change it too. The stands are empty.

`R` restarts the event. `Esc` or Exit returns to the meet. `M` toggles sound. The sounds are synthesized in the browser.

Events: 60m, 100m, 200m, 400m, 110mH, 400mH, and long jump. Race day runs 60m, the hurdles, and the long jump as a short set. The meet menu cycles a few kits, skin tones, and hairstyles. Running events put named rivals in the lanes behind you and show your place as 1st, 2nd, or 3rd.

- **Running events** — wait for the gun. Moving during “Set” is a false start. A slow start just costs time. The target time on the HUD is there to beat.
- **110mH and 400mH** — jump a stride or two before each barrier. Clipping one knocks it over, and often the runner too.
- **Long jump** — same run-up, then take off before the board. Cross the line first and the jump is a foul. Distance is measured from the board to the landing.

![100m with the field and the stands](screenshots/race.png)

![110m hurdles](screenshots/hurdles.png)

![Long jump](screenshots/long-jump.png)

## Project layout

The feel knobs live in `src/game/tune.ts` (cadence windows, balance penalties, jump speed, hurdle height). The ragdoll and the stride controller are in `src/game/runner.ts` and `src/game/meet.ts`. Physics is [Matter.js](https://brm.io/matter-js/).

`npm run bot` runs a headless check: a steady 100m finishes upright, mashing one side falls, the hurdles are clearable, the long jump records a legal distance, and the longer runs and the 400m hurdles can be finished too.
