# Handoff — Scorebook architecture & backend traffic

**As of Oct 17, 2026 · describes the code at `main` @ `4a9e410` (later commits only edit docs).**
Production runs on a DigitalOcean droplet and reaches MLB through a Cloudflare Worker relay — see §8.
Monorepo: `client/` (React) and `api/` (NestJS). Read the repo's `CLAUDE.md`, then
`client/CLAUDE.md` before UI work. Use **yarn**, never npm. Don't commit or push without
an explicit request from the user.

---

## 1. Client — `client/`

- React 19 + TypeScript, Vite 7, React Router 7, Yarn 4. Plain CSS per component.
- Pages: Home, Games, Highlights, Game, Player, Team, Standings, Leaders, Settings.
- **REST** to the API through the generated SDK `@bitslinger21/scorebook-client` (renamed
  Oct 9 from `@bitslinger21/baseball-realtime-client`, which was deleted from GitHub Packages
  Oct 17; same version line) or plain `fetch`.
  Vite proxies `/api` to `localhost:3000`.
- **Realtime (Socket.IO, namespace `/realtime`)** — `client/src/realtime/useRealtimeGame.ts`.
  A browser joins a game room → receives `hydrate` (the game's full pitch list) once, then a
  `play` event per **new or changed** pitch (the newer copy replaces the old one by `playKey`).
  The Games page subscribes to a date the same way (`useRealtimeDailyGames.ts`).
- Panels that poll on their own: the alert bell (`components/alerts/AlertsProvider.tsx`,
  every 30 s), Home's Following cards (30 s), the game page's clip index (60 s).
- Team logos and player photos load in the browser straight from MLB's image CDN — no API cost.
- The scorecard grid is drawn by a plain script, `client/public/scorebook-cell.js`
  (`window.buildScorebookGrid`, `window._cwCellHTML`).

## 2. API — `api/`

- NestJS + TypeScript. One module per feature: Games, Players, Teams, Standings, Leaders,
  Home, Clips, BoxScore, IQ, Alerts, Statcast, SeasonPulse, League, Transactions, plus
  Realtime (Socket.IO gateway).
- **Storage:** MySQL via TypeORM (`docker exec baseball-db …`; password in `api/.env`
  `DB_PASSWORD`). **Redis** backs the BullMQ queues `game-poller` and `daily-poller`.
- **SDK workflow** after any REST surface change: bump `api/package.json` version →
  `yarn client:publish` (needs Docker) → `yarn spec:gen` → `yarn spec:check` → in `client/`,
  `yarn up @bitslinger21/scorebook-client@X`. Socket payload changes don't need it.

### The poller (`api/src/poller/`)
- `poller.service.ts` turns MLB's live feed into **one record per pitch**
  (`buildPitchFrames` → `mapFrameToLiveUpdate`): bases and score *as of that pitch*;
  `isFinalPitchOfAtBat`, `playResult`, `scorebookCode`, `scorebookSub`, `spray` on an
  at-bat's last frame; MLB's runner moves (`runners`) on the pitch they followed. Plays with
  no pitches get one frame.
- `poller.processor.ts` broadcasts every pitch whose fingerprint changed, then feeds
  Home's "What's hot" (`home/hot-events.service.ts`), Baseball IQ insights and clip ingest.
- **Two things start a game's poll:**
  - **Background seeding** — `poller.bootstrap.service.ts` (rewritten Oct 10, `280711f`). A
    reconciler runs at startup and every 5 min: one **15 s** `poll-game` job (repeat key
    `seed:<gamePk>`) for each game that is live, starts within 30 min, or went final within
    the last 30 min **after this process saw it live**; every other `poll-game` job is
    removed. At startup it also removes viewer and daily jobs orphaned by the restart
    (browsers re-join on reconnect).
  - **Viewers** — `realtime/realtime.gateway.ts`: the first browser to join a game adds a
    **3 s** `poll` job (`poller.producer.ts` `upsertGamePoll`); the last one leaving removes it.
- `daily-poller.processor.ts` — while a browser subscribes to a date (Games page): the
  schedule plus each live game's feed. The gateway starts it at **3 s**; after each tick it
  drops to **60 s** unless a game on that date is live, warming up, delayed or starts within
  15 min, and it also drops to 60 s while MLB calls fail (Oct 16, `639e944`).

### MLB request sharing (`providers/mlb/mlb.service.ts`, Oct 16, `639e944`)
- Concurrent identical calls share one request, and a success is kept briefly: schedule by
  date **2.5 s**, postseason series **30 s**, standings and a team's season schedule **60 s**.
  Failures aren't kept. Before this, one Home load built the standings (1 + 30 team-season
  calls) once for each of five endpoints.
- `standings.service.ts` keeps a team's wins-by-day 6 h, but an empty one (a failed fetch) only 60 s.
- `home/postseason.service.ts`: after a failed build it serves the last good answer (or
  `active: false`) for 60 s instead of rebuilding on every request.
- Most other MLB calls in `players/`, `teams/`, `leaders/`, `home/` are plain `fetch` to
  `https://statsapi.mlb.com/...`, uncached unless noted in their service.

### Other background work
- **Alert feed** — `alerts/alert-feed.service.ts`, a 30 s timer independent of the poller:
  tonight's schedule + each live game's feed (`getLiveFeedCached`, 20 s TTL) →
  `alert-detect.ts` → `GET /api/alerts/feed`. Rows live in the `alerts` table as `type: 'feed'`.
- **Clip ingest** — `clips/clips.service.ts`, MLB game content at most once a minute per
  polled game, plus a few polls after the final.
- **Daily jobs** — `statcast/statcast.scheduler.ts` (Baseball Savant CSV) and
  `season-pulse/season-pulse.scheduler.ts`, each every 24 h.
- **ESPN** team metadata — `teams/teams-meta.service.ts`, at startup / refresh.
- **Transactions ingest** (Dec 2026, `PROMPT_api_transactions.md`) — `transactions/`,
  BullMQ queue `transactions-ingest`, a tick every 15 min. It runs every tick at busy times
  (8 AM–midnight ET from the World Series end to Dec 31, in the trade-deadline window, and in
  Opening Day week) and otherwise hourly. Each run makes one `/v1/transactions` call (last
  7 days, ~0.2–2 MB), plus `/v1/people?hydrate=rosterEntries` (100 per call) for new or
  changed rows only. The first run backfills from 2026-02-01: 42k rows, ~95 calls,
  ~1.5 min. Rows go to the `transaction` table and are served by `GET /api/transactions`,
  `/api/team/:id/transactions` and `/api/team/:id/injured-list`. Those endpoints never call MLB.
- **League status** — `league/league-status.service.ts`, a 5 min timer: MLB seasons
  (cached 6 h) and the World Series schedule (cached 10 min), plus config
  (`league-calendar.config.ts`) and the `league.lockout` row in `app_setting`.
  `GET /api/league/status` serves it. A change to phase, the deadline window or the lockout
  goes out as the `league:status` socket event on `/realtime`. Editing the lockout:
  `PUT /api/league/lockout` with header `x-admin-key: $ADMIN_KEY`; this is disabled while
  `ADMIN_KEY` is unset.

## 3. External APIs

| Service | Used for | Where |
|---|---|---|
| MLB Stats API (`statsapi.mlb.com`) | Schedule, live feed, win probability, box scores, standings, leaders, rosters, people / career stats, postseason series, video content | `providers/mlb/mlb.service.ts`, `poller/poller.service.ts`, `iq/iq-grounding.service.ts` |
| Baseball Savant | Daily Statcast CSV | `statcast/statcast.service.ts` |
| Anthropic (Claude) | Baseball IQ: Haiku for insights + question classification, Sonnet for answers | `iq/iq.service.ts` |
| ESPN (`site.api.espn.com`) | Team names, colours, logos | `teams/teams-meta.service.ts` |
| Cloudflare Worker `scorebook-mlb` (production only) | Relays every MLB Stats API request (§8) | `providers/mlb/mlb-relay.ts`, `relay/` |

Measured MLB response sizes, compressed as Node `fetch` receives them: a finished game's
live feed ≈ **141 KB** (863 KB raw); `winProbability` ≈ **131 KB** (1.09 MB raw).

**What one poll job costs (from the code):**
- the live feed — every poll (uncached);
- win probability — cached 30 s per game, so about once per 30 s however often it's polled;
- **3 schedule calls** (today, yesterday, tomorrow; shared for 2.5 s since Oct 16, so
  otherwise uncached) — only on a poll that finds a new or changed pitch (`findScheduleMeta`). In a live game that is most polls; a finished game's
  polls find nothing and stop after the feed.

## 4. Backend traffic with no clients

**Estimated from the code, not measured.** Assumes a regular-season day: ~15 games of ~3 h
each (~3.5 h seeded, with the 30-min lookahead).

| Source | Per live game | MLB requests / day |
|---|---|---|
| Seeded polls (15 s): feed 4/min + win prob 2/min + schedule ~3 calls × ~2.5 changed polls/min | ~13.5 calls/min | ~42,000 |
| Alert feed: schedule every 30 s + each live game's feed | | ~8,000 |
| Clip ingest: once a minute per live game + a few after the final | | ~3,000 |
| Seed reconciler: schedule for 2 dates every 5 min | | ~600 |
| Statcast, season pulse, ESPN (daily), career lookups | | hundreds |
| **Total** | | **~55,000 requests, roughly 3–4 GB** |
| Claude (in-game insights, at most ~1/min per live game) | | ≤ ~2,700 calls |

**Before the Oct 10 fix it was ~3.5 M MLB requests and ~470 GB a day** — derived from the
measured job rate (~1,200/min, almost all finished games: feed + win probability each) × the
measured response sizes. The old seeding added
a 15 s job per game at every API restart and never removed any: 1,058 had piled up since
December 2025, saturating the 5 workers (~1,200 jobs/min, ~1,000 always waiting) with polls of
long-finished games. **After the seeding fix: 20 jobs/min, 0 waiting** — all of it one open
browser tab's 3 s viewer poll of a finished game; **after the finished-game fix (§6): 0
jobs/min** with that tab still open. On a day with no games, background traffic should be close
to zero — no game is live, so nothing is seeded — but that is inferred from the code, not
measured.

Re-measure (Redis):
```bash
r() { docker exec baseball-redis redis-cli "$@"; }
a=$(r GET bull:game-poller:id); sleep 60; echo "jobs/min: $(( $(r GET bull:game-poller:id) - a ))"
r ZCARD bull:game-poller:repeat; r LLEN bull:game-poller:wait; r ZCARD bull:daily-poller:repeat
```

## 5. Impact of a single client

| Action | Backend cost |
|---|---|
| **Watching a live game** | Adds a 3 s poll: **~23 extra MLB calls a minute** (~20 feeds; win probability is shared through its cache; ~3 more schedule calls as changes are caught sooner), plus one `hydrate` (feed + win probability) on joining. Shared — more viewers of the same game add nothing. Stops itself once the game is final. *Estimated from the code, not measured* |
| Opening a finished game | One `hydrate` (feed + win probability) plus a tick or two of polling before it stops (§6) — verified |
| Opening a page | Rough estimate, not measured: 5–20 MLB calls, many cached 20 s – 6 h; Home and Player are the heaviest |
| **Games page open** | The date's daily poller: every 3 s while a game is live or about to start (1 schedule call + 1 feed per live game → ~180 calls/min with 8 live), otherwise every 60 s (~1 call/min). *From the code* |
| Home's Following cards | Refresh every 30 s; ~1 cached feed call (20 s TTL) per followed live team / player. *From the code* |
| Alert bell (every 30 s) | No MLB calls — served from memory |
| A Baseball IQ question (`POST /iq/ask` or `/iq/query`) | 2 Claude calls + 1–5 MLB calls (grounding, cached 5 min) |
| Logos, photos | None |

One viewer of one live game ≈ ~1,400 extra MLB calls an hour (estimate) — about 2.5% of a whole
day's estimated background traffic per game-hour — shared by everyone watching that game. An
open Games page on a busy night can cost more than that.

In production every one of these MLB calls is also a Cloudflare Worker request (§8). The free
plan allows 100,000 a day; the §4 estimate is ~55,000 with no viewers, so a busy regular-season
night with viewers could exceed it.

## 6. Done Oct 10 (committed and pushed)

- **Seeding reconciler** — `280711f`, `api/src/poller/poller.bootstrap.service.ts` (§2/§4).
  A reconciler test (fake queue + schedule) passed: adds live and about-to-start games, no
  churn on a second run, removes stale jobs, keeps a game 30 min after it goes final, then
  drops it. In production the poll rate went from ~1,200 to 20 jobs/min (the remaining 20
  were the finished-game viewer poll the next fix removed).
- **Viewer polls stop on finished games** — `4ad4fd6`, `api/src/poller/poller.processor.ts`.
  A viewer's 3 s `poll` job removes itself once its game is final and every pitch has been
  sent (`hydrate` already gave the viewer the whole game). Seeded `poll-game` jobs keep their
  30-min post-final tail. Verified: an open tab on finished game 849832 re-joined, its poll
  stopped itself within a couple of ticks, and the page still showed all 87 at-bats.

## 6b. Done Oct 16–17 (committed, pushed and deployed)

- **Fewer MLB requests** — `639e944`: request sharing in `mlb.service.ts`, failure back-off
  for postseason and wins-by-day, daily poller drops to 60 s (§2). Verified with a script
  against the real MLB API: 5 concurrent standings builds now cost 31 requests (was ~155), a
  6th right after costs 0. The daily poller's 3 s ↔ 60 s switch was not verified locally.
- **MLB relay** — `ae03379`: `providers/mlb/mlb-relay.ts` + `relay/` (§8).
- **Deploy health check** — `4a9e410`: the workflow now asks the API inside its container
  (`docker exec scorebook-api node -e "fetch('http://localhost:3000/api/health')…"`). The old
  `curl http://localhost/api/health` went through Caddy, which redirects to HTTPS; `curl --fail`
  counts that 308 as success, so it passed with the API down.
- Old SDK package `@bitslinger21/baseball-realtime-client` deleted from GitHub Packages.
- `future.md`: F-007 marked built; F-011, F-012, F-013 added.

## 7. Open items for the next agent

1. **Not yet measured** — the §4 and §5 per-game figures are estimated from the code. To measure,
   count the API's outbound MLB requests during a live game, with and without a viewer (or read
   the Worker's request count in the Cloudflare dashboard, §8).
2. **Worker plan before Opening Day** — upgrade `scorebook-mlb` to the paid Workers plan
   ($5/month, 10 M requests/month) before the regular season, or watch "Requests today" against
   the free 100,000/day (§5). The user's call.
3. **Leaving DigitalOcean** would let the relay be retired — only if a new host passes the test
   in §8. Not planned.

## 8. Production and the MLB relay

**Hosting.** One DigitalOcean droplet, `scorebook-prod` (NYC3), `/opt/scorebook`: Docker Compose
with `scorebook-api` (image `ghcr.io/bitslinger21/scorebook-api:<sha>`), `baseball-db` (MySQL),
`baseball-redis`, `scorebook-caddy` (serves the client build and proxies `/api`; plain HTTP
redirects to HTTPS). Deployed by `.github/workflows/deploy.yml` (manual, input = full commit SHA).

**Why there is a relay.** MLB's servers refuse requests from DigitalOcean addresses: every request
that reaches MLB's origin gets **406 Not Acceptable** (a Spring Boot error body), whatever the
client or headers. Requests answered from MLB's Fastly cache succeed, which made it look
intermittent. Established Oct 16–17 with `x-cache` headers: on the droplet every 406 was
`MISS, MISS` (reached MLB); a fresh NYC3 droplet with no history got 10/10 406; a hosting.com
shared server and Cloudflare both got 200 on `MISS, MISS`. It is not our request volume: an
earlier "10/10 OK after a 10-minute pause" turned out to be cache hits. Symptom in the app: Home
showed the regular-season Races instead of the postseason bracket, because `getPostseason`
returns `active: false` when an MLB call fails.

**How it works.**
- `api/src/providers/mlb/mlb-relay.ts`, installed first thing in `main.ts`: when
  `MLB_RELAY_URL` and `MLB_RELAY_KEY` are both set, it wraps `fetch` so every
  `https://statsapi.mlb.com/...` request goes to the relay with header `x-relay-key`. Unset
  (local dev), nothing changes.
- `relay/mlb-relay-worker.js` — the Worker `scorebook-mlb`
  (`https://scorebook-mlb.petedeline.workers.dev`, Cloudflare free plan): forwards
  `GET /api/...` to `statsapi.mlb.com` only; wrong or missing key → 403. Response header
  `x-relay-upstream-cache` carries MLB's `x-cache`. Redeploy from `relay/` with
  `yarn dlx wrangler deploy`; set the key with `yarn dlx wrangler secret put RELAY_KEY` (the
  prompt asks for the **value**; the name is the argument).

**Config that is not in git** (a rebuilt droplet needs it again):
- `/opt/scorebook/docker-compose.yml`, `api` service `environment:` —
  `MLB_RELAY_URL: https://scorebook-mlb.petedeline.workers.dev` and
  `MLB_RELAY_KEY: ${MLB_RELAY_KEY}`.
- `/opt/scorebook/.env` — `MLB_RELAY_KEY=<64 hex chars>`, no quotes, nothing after it. It must
  equal the Worker's `RELAY_KEY` secret. The user keeps the key.
- `/opt/scorebook/docker-compose.yml`, `api` service `environment:` — `ADMIN_KEY: ${ADMIN_KEY}`;
  `/opt/scorebook/.env` — `ADMIN_KEY=<key>` (e.g. `openssl rand -hex 32`), no quotes. Unset, the
  admin endpoint `PUT /api/league/lockout` answers 403. Apply with
  `cd /opt/scorebook && docker compose --env-file .env --env-file deploy.env up -d --no-deps api`.
  End a lockout with `curl -X PUT https://<host>/api/league/lockout -H "x-admin-key: <key>"
  -H "content-type: application/json" -d '{"active":false,"endedAt":"YYYY-MM-DD"}'`; the reply
  is the new league status, and connected clients get it as `league:status`. The user keeps the key.

**Diagnosing MLB failures in production** (on the droplet):
- `docker compose logs api --since 10m | grep -E "406|403|failed"`.
  **403** = the relay rejected the key (the API is using the relay; the keys differ).
  **406** = MLB refused the request (the relay is off, or MLB now refuses Cloudflare too).
- Compare keys without printing them:
  `docker exec scorebook-api node -e 'const k=process.env.MLB_RELAY_KEY??"";console.log(require("crypto").createHash("sha256").update(k).digest("hex").slice(0,12), k.length)'`
  — length must be 64. (On Oct 17 a stray `%`, zsh's no-trailing-newline marker copied from
  `cat` output, made it 65.)
- Check the bracket from inside the container (Caddy redirects `http://localhost`):
  `docker exec scorebook-api node -e 'fetch("http://localhost:3000/api/home/postseason").then(r=>r.text()).then(t=>console.log(t.slice(0,120)))'`.
- Test whether a host can reach MLB directly — ask for dates no one has cached, so each request
  reaches MLB, and look for `200` with `x-cache: MISS, MISS` (a `?_=random` parameter does
  **not** bypass MLB's cache):
  ```bash
  for d in 03 05 07 09 11; do
    curl -4 -s -D - -o /dev/null "https://statsapi.mlb.com/api/v1/schedule?sportId=1&hydrate=team,linescore,probablePitcher&date=2026-06-$d" |
      grep -iE "^HTTP|x-cache:" | tr -d '\r' | paste -sd' ' -
  done
  ```
