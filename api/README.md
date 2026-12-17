# Scorebook API

The Scorebook backend. It is built with NestJS on TypeORM (MySQL), runs its background jobs on BullMQ (Redis), and sends live updates over Socket.IO on the `/realtime` namespace. Every REST route is under `/api`.

For the whole project, including setup, configuration and deployment, see the [root README](../README.md).

## Quick start

```bash
cp .env.example .env      # fill in the DB_* and REDIS_* values
yarn install
yarn db:up && yarn redis:up
yarn migration:run
yarn start:dev            # http://localhost:3000
```

- **Health check:** `GET /api/health` checks MySQL and Redis.
- **API docs:** Swagger is served at `/docs`.

## Scripts

| Command | What it does |
|---|---|
| `yarn start:dev` | Run in watch mode |
| `yarn build` / `yarn start:prod` | Build and run the compiled API |
| `yarn test` | Unit tests (Jest) |
| `yarn lint` | ESLint, with fixes applied |
| `yarn migration:run` / `yarn migration:revert` | Apply or undo migrations |
| `yarn migration:create` | Start a new migration |
| `yarn spec:gen` / `yarn spec:check` | Write the OpenAPI spec, or check that it's current |
| `yarn client:publish` | Regenerate and publish `@bitslinger21/scorebook-client` (needs Docker and `just`) |

After any change to an endpoint or response shape, bump `version` in `package.json` and run `yarn client:publish`. Then update the package in `client/`.

## Code layout

- **`src/`:** one module per feature, for example `games/`, `players/`, `teams/`, `league/`, `transactions/`, `alerts/` and `realtime/`.
- **`src/poller/`:** follows live games from the MLB Stats API.
- **`src/migrations/`:** the database migrations.
- **`docs/architecture/`:** the architecture overview (`HANDOFF_scorebook_architecture.md`) and a report for each feature.
