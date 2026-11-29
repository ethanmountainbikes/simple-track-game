# Simple Track Game

A side-view athletics meet in the browser. The runner is a physics ragdoll: time your strides and they speed up, mistime them and they stumble or faceplant.

It is a static site. There is no backend and no account. Best marks stay in the browser via `localStorage`.

![A 100m at speed](screenshots/sprint.png)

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

The built site is the `dist/` folder. Any static file server can host it.

## How to play

Alternate strides.

- Keyboard: `A` and `D`, or the left and right arrow keys
- Touch: tap the left half of the screen, then the right half

The rhythm bar shows when the next step is due. Hit the bright band. As you get faster, the steps come quicker and the band gets narrower. Two taps on the same side, or a rushed tap, throw the runner off balance. Keep alternating to stand back up.

Jump with `Space`, `W`, `Up`, or the Jump button.

- **100m** — wait for the gun. Moving during “Set” is a false start. A slow start just costs time.
- **110m Hurdles** — jump a stride or two before each barrier. Clipping one knocks it over, and often the runner too.
- **Long jump** — same run-up, then take off before the board. Cross the line first and the jump is a foul. Distance is measured from the board to the landing.

`R` restarts the event. `Esc` or Back returns to the meet. `M` toggles sound. The sounds are synthesized in the browser.

![110m hurdles, with the next barrier ahead](screenshots/hurdles.png)

![Long jump, in the air over the pit](screenshots/long-jump.png)

## Project layout

The feel knobs live in `src/game/tune.ts` (cadence windows, balance penalties, jump speed, hurdle height). The ragdoll and the stride controller are in `src/game/ragdoll.ts` and `src/game/meet.ts`. Physics is [Matter.js](https://brm.io/matter-js/).

`npm run bot` runs a headless check: a steady 100m finishes upright, mashing one key falls, the hurdles are clearable, and the long jump records a legal distance.
