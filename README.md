# Scorebook

Live MLB baseball, followed pitch by pitch. Scorebook shows the day's games, a live game view with a strike zone, a pitch-by-pitch feed and a scorebook card, plus pages for players and teams. It also has standings, leaders, transactions, the off-season calendar, and alerts for the players and clubs you follow.

**Live site:** <https://scorebook.pdeline.com>

## Repository layout

| Path | What it is |
|---|---|
| `client/` | The web app: React 19, Vite 7, TypeScript, React Router 7, with plain CSS per component |
| `api/` | The backend: NestJS on TypeORM (MySQL), BullMQ on Redis, and Socket.IO for live updates. All routes are under `/api`. |
| `relay/` | A Cloudflare Worker the production API uses to reach the MLB Stats API (see the architecture doc) |
| `client/docs/design/` | Design handoffs. Each `handoff_*/PROMPT_*.md` is the spec for one piece of UI. |
| `api/docs/architecture/` | The architecture overview and a report for each backend feature |

All game, player and team data comes from the public MLB Stats API. Statcast numbers come from Baseball Savant.

## Prerequisites

- **Node.js 22**
- **Yarn 4**, through Corepack (`corepack enable`). Use yarn, not npm.
- **Docker**, for local MySQL and Redis.
- [`just`](https://github.com/casey/just), only if you regenerate the API client (see below). That also needs Docker.

## Running it locally

### 1. Start MySQL and Redis, then the API

```bash
cd api
cp .env.example .env      # then fill in the DB_* and REDIS_* values
yarn install
yarn db:up                # MySQL in Docker
yarn redis:up             # Redis in Docker
yarn migration:run        # create or upgrade the schema
yarn start:dev            # API on http://localhost:3000, in watch mode
```

- **Health check:** `GET http://localhost:3000/api/health` reports whether MySQL and Redis are reachable.
- **API docs:** Swagger is served at <http://localhost:3000/docs>.

### 2. Start the client

```bash
cd client
cp .env.local.example .env.local   # optional: the defaults point at the local API
yarn install
yarn dev                           # http://localhost:5173
```

Vite forwards `/api` to `localhost:3000`. The live socket connects to `VITE_SOCKET_URL`, which defaults to `http://localhost:3000/realtime`.

## Configuration

The API reads `api/.env`. See `api/.env.example` for every setting.

| Variable | What it does |
|---|---|
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | MySQL connection |
| `REDIS_HOST`, `REDIS_PORT`, `REDIS_DB` | Redis for the BullMQ queues |
| `ADMIN_KEY` | Turns on the editorial endpoints (lockout, calendar, spring camp). Callers send it in the `x-admin-key` header. Leave it unset to turn those endpoints off. |
| `MLB_RELAY_URL`, `MLB_RELAY_KEY` | Production only. Sends MLB requests through the relay Worker. |
| `TRANSACTIONS_FAST_MIN`, `TRANSACTIONS_SLOW_MIN` | How often the transactions ingest runs, in minutes |

The client reads `client/.env.local`. See `client/.env.local.example`.

Never commit `.env` files or keys.

## Common tasks

| Task | Command |
|---|---|
| API tests | `cd api && yarn test` |
| API lint | `cd api && yarn lint` |
| Client type-check and production build | `cd client && yarn build` |
| Client lint | `cd client && yarn lint` |
| New database migration | `cd api && yarn migration:create` |

### Updating the API client package

The client calls the API through a generated TypeScript package, `@bitslinger21/scorebook-client`. Whenever a REST endpoint or response shape changes:

1. Bump `version` in `api/package.json`.
2. Run `cd api && yarn client:publish`. It regenerates the OpenAPI spec, then builds and publishes the package (needs Docker).
3. Run `yarn spec:gen && yarn spec:check`.
4. Run `cd client && yarn up @bitslinger21/scorebook-client@<version>`.

Socket event changes don't need a new package.

## Deployment

Production runs on one DigitalOcean droplet with Docker Compose behind Caddy.

1. A push to `main` runs **CI** (`.github/workflows/ci.yml`), which tests and builds the API, builds the client, and pushes the API's Docker image.
2. The **deploy** workflow (`.github/workflows/deploy.yml`) is started by hand with the image tag, the full commit SHA:
   ```bash
   gh workflow run deploy.yml -f image_tag=<commit sha>
   ```
   The deploy runs migrations, switches the API and the frontend over, and checks `/api/health`. If anything fails, it rolls back.

`api/docs/architecture/HANDOFF_scorebook_architecture.md` covers the hosting setup and why the MLB relay exists.

## Working on the UI

The UI follows a design handoff. Before changing anything in `client/`, read `client/CLAUDE.md` and `client/docs/design/design_handoff_baseball_realtime/MIGRATION.md`.

## Copyright and Licensing

Copyright © 2025-2027 Pete DeLine. All rights reserved.

Scorebook is proprietary software owned and independently developed by Pete DeLine.

All original source code, software architecture, designs, and documentation are proprietary. No permission is granted to use, copy, modify, distribute, sublicense, or commercialize these materials without the prior written consent of the copyright owner.

Third-party software and dependencies remain subject to their respective licenses.

See [LICENSE](LICENSE) for licensing terms.

Data © MLB Advanced Media, L.P. Scorebook is not affiliated with or endorsed by Major League Baseball or MLB Advanced Media.