# Scorebook client

The Scorebook web app, built with React 19, Vite 7, TypeScript and React Router 7. Styling is plain CSS, one file per component. The app calls the API through the generated package `@bitslinger21/scorebook-client`, and gets live updates over Socket.IO.

For the whole project, including the API, configuration and deployment, see the [root README](../README.md).

## Quick start

```bash
cp .env.local.example .env.local   # optional
yarn install
yarn dev                           # http://localhost:5173
```

The dev server forwards `/api` to the API at `localhost:3000`, so start the API first.

## Scripts

| Command | What it does |
|---|---|
| `yarn dev` | Run the dev server |
| `yarn build` | Type-check, then build the production bundle into `dist/` |
| `yarn lint` | ESLint |
| `yarn preview` | Serve the production build |

## Settings (`.env.local`)

| Variable | What it does |
|---|---|
| `VITE_SOCKET_URL` | The live-update socket. Defaults to `http://localhost:3000/realtime`. |
| `VITE_MLB_PLAYER_PHOTOS`, `VITE_MLB_TEAM_LOGOS` | Set to `off` to stop loading images from MLB's CDN. These are read at build time. |

## UI work

The UI follows a design handoff. Before changing anything, read [CLAUDE.md](CLAUDE.md) and `docs/design/design_handoff_baseball_realtime/MIGRATION.md`. Each `handoff_*/PROMPT_*.md` in that folder is the spec for one piece of the UI.

## Code layout

- **`src/pages/`:** one page per route, with its helpers in subfolders (`home/`, `game/`, `team/`, `player/`).
- **`src/components/`:**
  - `primitives/`: the shared building blocks (Headshot, TeamDot, Pill and others);
  - `alerts/`: the alert bell, the tray and the pop-ups;
  - `layout/`: the site header and footer.
- **`src/realtime/`:** the Socket.IO hooks for live games.
- **`src/utils/`:** teams, follows, player availability and formatting.
