# Astro Dodger

A fast, browser-based 3D arcade game built with React, Three.js, WebGL, Web Audio, and Tailwind CSS. Dodge falling meteors, collect cyan orbs, and shoot obstacles while the game steadily speeds up.

![Astro Dodger start screen](docs/screenshots/start-screen.png)

## Features

- Responsive perspective WebGL gameplay for desktop and mobile
- Keyboard and on-screen touch controls
- Meteor shooting, collectible orbs, shield power-ups, particle effects, and synthesized sound
- Escalating waves with faster comet enemies and a locally persisted best score
- Device-aware controls, safe-area support, automatic background pausing, and remembered sound settings
- No accounts, tracking, backend, or external APIs

## Play

| Action | Keyboard | Touch |
| --- | --- | --- |
| Move | Left/Right arrows or `A`/`D` | Left/right buttons |
| Dash | Up arrow or `W` | Dash button |
| Shoot | Space | Shoot button |
| Pause/resume | `P` | Pause/resume button |
| Start/restart | Enter or page button | Start/restart button |

![Astro Dodger gameplay](docs/screenshots/gameplay.png)

Collect cyan orbs for bonus points. Shooting meteors also awards points. A direct meteor collision ends the run; your best score remains in your browser's local storage.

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
src/threeRenderer.js   Three.js scene, models, lighting, and rendering
src/gameLogic.js       Pure collision, scoring, and progression rules
src/*.test.{js,jsx}    Unit, integration, bootstrap, and renderer tests
src/App.jsx            Application component
src/main.jsx           React entry point
src/styles/index.css   Tailwind layers and global sizing
tests/e2e/             Desktop and mobile Chromium smoke tests
playwright.config.js   Browser projects and preview-server configuration
vercel.json            Vercel build and security-header configuration
```

The animation loop keeps mutable game state in a React ref so each WebGL frame can update without forcing a React render for every object. Three.js synchronizes that state to low-poly meshes while React renders the accessible HUD and controls. The app sends no gameplay or personal data over the network.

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
