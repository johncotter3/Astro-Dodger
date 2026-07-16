# Astro Dodger

A fast, browser-based 3D arcade game built with React, Three.js, WebGL, and Web Audio. Thread a salvage craft through falling debris, graze danger to build a score chain, and spend limited boosts and charged shots as the corridor accelerates.

![Astro Dodger start screen](docs/screenshots/start-screen.png)

## Features

- Responsive perspective WebGL gameplay for desktop and mobile
- Matching keyboard and on-screen touch controls, designed for portrait and landscape play
- Automatic primary fire plus a hold-and-release piercing overcharge shot
- Two rechargeable directional boosts with brief contact protection
- Graze, kill, and orb chains that raise the live score multiplier
- Collectible orbs, shield power-ups, layered 3D combat effects, and synthesized sound
- Escalating waves with faster comet enemies and a locally persisted best score
- Two-stage startup that paints the mission console before loading the 3D renderer
- Device-aware controls, safe-area support, automatic background pausing, and remembered sound settings
- No accounts, tracking, backend, or external APIs

## Play

| Action | Keyboard | Touch |
| --- | --- | --- |
| Move | Left/Right arrows or `A`/`D` | Left/right buttons |
| Boost | Up arrow or `W` while moving | Boost button |
| Primary fire | Automatic | Automatic |
| Piercing shot | Hold and release `Space` | Hold and release Charge |
| Pause/resume | `P` | Pause/resume button |
| Start/restart | Enter or page button | Start/restart button |

![Astro Dodger gameplay](docs/screenshots/gameplay.png)

Fly close enough to a meteor without touching it to register a graze. Grazes, meteor breaks, and cyan orbs extend the salvage chain and raise its multiplier; the chain resets after a short quiet window. Each boost cell recharges independently, and a boost gives a brief phase window that can break a meteor on contact. Amber shield pickups grant longer contact protection. A direct unprotected collision ends the run, while the record remains in your browser's local storage.

## Run locally

Requirements: [Node.js](https://nodejs.org/) 20.19 or newer and npm.

```bash
git clone https://github.com/johncotter3/Astro-Dodger.git
cd Astro-Dodger
npm ci
npm run dev
```

Open the local URL printed by Vite, normally `http://localhost:5173`.

## Build and preview

```bash
npm run build
npm run preview
```

The production bundle is written to `dist/`. The committed `vercel.json` also configures Vercel's build output and browser security headers.

## Testing

Install Chromium once for the responsive browser tests:

```bash
npx playwright install chromium
```

Then use the test command that matches your workflow:

| Command | Checks |
| --- | --- |
| `npm test` | Gameplay rules, React state, controls, audio, persistence, and Three.js scene lifecycle |
| `npm run test:coverage` | The unit/integration suite with enforced 100% per-file statement, branch, function, and line coverage |
| `npm run test:e2e` | Builds the production bundle, then runs real Chromium smoke tests at desktop and touch/mobile viewports |
| `npm run test:all` | Enforced coverage plus production-build browser tests |

The HTML coverage report is written to `coverage/index.html`. Pull requests and pushes run the full suite plus `npm audit` through [the CI workflow](.github/workflows/ci.yml).

## Project structure

```text
src/AstroDodger.jsx    Game state, input, audio, and interface
src/rendererLoader.js  Asynchronous boundary for the Three.js renderer chunk
src/threeRenderer.js   Three.js scene, models, lighting, and rendering
src/gameLogic.js       Pure collision, combat, scoring, and progression rules
src/*.test.{js,jsx}    Unit, integration, bootstrap, and renderer tests
src/App.jsx            Application component
src/main.jsx           React entry point
src/styles/index.css   Tailwind layers and global sizing
tests/e2e/             Desktop and mobile Chromium smoke tests
playwright.config.js   Browser projects and preview-server configuration
vercel.json            Vercel build and security-header configuration
```

The animation loop keeps mutable game state in a React ref so each WebGL frame can update without forcing a React render for every object. React paints the mission console first, then loads Three.js as a separate production chunk and brings the flight volume online. Three.js synchronizes the same state to low-poly meshes while React renders the accessible HUD and controls. The app sends no gameplay or personal data over the network.

## Contributing

Bug reports and focused pull requests are welcome. Before opening a pull request:

```bash
npm ci
npx playwright install chromium
npm run test:all
npm audit
```

Do not commit `.env` files, credentials, build output, or dependencies. For security reports, follow [SECURITY.md](SECURITY.md) instead of opening a public issue.

## License

Released under the [MIT License](LICENSE).
