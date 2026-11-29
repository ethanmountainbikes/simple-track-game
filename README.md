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

The fast way to run is a relaxed, even stride. About two steps a second. Tapping faster makes you slower.

- `←` and `→` are the two feet. Alternate them on the beat.
- The first steps after the gun are slower. Wait for the shot.
- Holding a foot key leans you and costs speed.
- `↓` leans for the finish, the hurdles, or the board. `↑` jumps.
- On a touch screen, tap the L and R buttons, or the two halves of the screen. A short tap is a stride.
- `A` and `D` also stride. A gamepad uses the shoulder buttons as the feet. Rebind either in Settings.

The rhythm bar tracks the real stride. The bright band is the moment that foot should plant. Energy matters on the 200m, 400m, and 400m hurdles. An even stride spends little. Mashing empties it and the runner fades. 200m and 400m run the oval, with a bend. 60m, 100m, and the 110m hurdles stay on the straight. Settings has a camera-distance slider. Pinch the screen to change it too.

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
