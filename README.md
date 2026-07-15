# Astro Dodger

A fast, browser-based arcade game built with React, Canvas, Web Audio, and Tailwind CSS. Dodge falling meteors, collect cyan orbs, and shoot obstacles while the game steadily speeds up.

![Astro Dodger start screen](docs/screenshots/start-screen.png)

## Features

- Responsive canvas gameplay for desktop and mobile
- Keyboard and on-screen touch controls
- Meteor shooting, collectible orbs, particle effects, and synthesized sound
- Increasing difficulty and a locally persisted best score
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

## Project structure

```text
src/AstroDodger.jsx    Game state, input, audio, rendering, and UI
src/App.jsx            Application component
src/main.jsx           React entry point
src/styles/index.css   Tailwind layers and global sizing
vercel.json            Vercel build and security-header configuration
```

The animation loop keeps mutable game state in a React ref so each canvas frame can update without forcing a React render for every object. React state mirrors the score and screen modes used by the surrounding interface. The app sends no gameplay or personal data over the network.

## Contributing

Bug reports and focused pull requests are welcome. Before opening a pull request:

```bash
npm ci
npm run build
npm audit
```

Do not commit `.env` files, credentials, build output, or dependencies. For security reports, follow [SECURITY.md](SECURITY.md) instead of opening a public issue.

## License

Released under the [MIT License](LICENSE).
