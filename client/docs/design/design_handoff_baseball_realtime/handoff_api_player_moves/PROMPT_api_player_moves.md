# Backend: a player's career moves (Player → History → Moves)

**Rev 1 · Dec 12, 2026.** Hand this to Claude Code in the **`baseball-realtime` backend** repo. It builds on the transactions feed deployed Dec 11 (commit `32622fa`, report `api/docs/architecture/REPORT_transactions_league_status.md`). **Backend only; no UI work.**

---

## Your task

The player page will get a **Moves** view under History: every transaction in a player's career, newest first, **including his moves inside the minors** (drafted, promoted AA → AAA, Rule 5 pick, and so on). On a player's own page the path through the minors is the story, unlike Home, where minor-league moves are noise.

Today the transactions table starts at 2026-02-01 and leaves most minor-league moves untyped (and so unserved). Add:
1. **Career backfill per player:** fetch a player's full transaction history from MLB on demand and store it.
2. **Two new move types** for the minor-league path: `assignment` and `draft`.
3. **`GET /api/player/:mlbId/transactions`**: the career list.

**Don't change** what `GET /api/transactions` (Home) or the team endpoints return. Their defaults must produce exactly the same results before and after this work.

Work in order: **§0 → §1 → §2 → §3 → §4 → §5 → §6.** One commit series (or PR) per section is fine.

---

## §0 Fix the client package first (blocker carried over)

If not already done since the Dec 11 report:
- `@bitslinger21/scorebook-client` **1.0.55** doesn't compile: the `Level` enum has a duplicate key (`A` for both `'A+'` and `'A'`, TS1117). Fix the enum member naming at the source (e.g. `APlus: 'A+'`) so the generator emits unique keys, regenerate, confirm `tsc` passes on the generated client, and **publish** the new version.
- Note in the report that `ADMIN_KEY` still needs setting in production (ops), so the lockout can be ended through `PUT /api/league/lockout`.

## §1 Verify against live data (report findings)

Using the existing MLB client:
1. Does `/api/v1/transactions?playerId={id}` with **no date range** return the player's **whole career**? If a range is required, what's the widest that works, and does `startDate=1900-01-01` work?
2. Pull the full history for these players and save trimmed fixtures:
   - **Kyle Tucker** (663656): drafted, long minors path, trade(s), free agency.
   - **Jeremy Peña** (665161): drafted, minors, one club.
   - **Shohei Ohtani** (660271): signed from Japan.
   - **A journeyman reliever** with 30+ moves (pick one from the data: many DFAs, claims and options).
   - **One 2026 minor-league Rule 5 pick** (an `R5M` row from Dec 9).
3. List **every `typeCode`** in those histories, especially the draft-related codes (amateur draft selection, signed draft pick, Rule 5 major- and minor-league phases) and the minor-league assignment codes.
4. Confirm how far back histories go and how pre-2008 or very old entries look (missing teams, missing dates).

If anything below doesn't match the data, follow the data and say so.

## §2 Career backfill per player

- Add a table `player_transactions_sync` (`mlbId` PK, `fetchedAt`, `rowCount`, `earliestDate`).
- **On the first request** for a player (§4), or when `fetchedAt` is older than **7 days**: fetch his full history from MLB, map and classify every entry with the **existing** pipeline (§3 adds types), **upsert into the existing `transactions` table** by provider id, then update the sync row. Rows from 2026-02-01 onward are already maintained by the league ingest; upserting them again is harmless (same id).
- **The request waits for the first fetch** (career histories are one call; expected well under 2 s). If the MLB call fails on a first fetch, answer **503** with a JSON error; if it fails on a refresh, serve the stored rows and log the failure.
- Guard against concurrent first requests for the same player (one fetch, others wait for it).
- Optional, recommended: warm the 40-man rosters of all 30 clubs in a nightly job so most player pages never wait.

## §3 Classify the minor-league path

Add two values to the `TransactionType` enum. Rows of these types are **never** `mlbRelevant` unless one side is at the MLB level, so Home and the team endpoints' defaults are unaffected.

| New `type` | Moves | Source codes (confirm in §1) |
|---|---|---|
| `assignment` | a player moved between minor-league levels or affiliates within his organisation (e.g. promoted AA → AAA, assigned to a complex league), spring-training reassignment to minor-league camp | `ASG` rows that aren't rehab assignments (today `type: null`) |
| `draft` | amateur draft selection; signed as a draft pick; Rule 5 Draft picks, **both** phases | the draft-selection codes found in §1; `R5M` (minor-league phase, today unmapped); the major-league-phase code if one appears |

- Keep rehab assignments as `injury` (unchanged), number changes (`NUM`), suspensions (`SU`), loans (`LON`) and special lists (restricted, bereavement, paternity) **unserved** (`type: null`) for now. Injuries and special lists will be designed separately.
- `emphasis`: add phrases for the new types (`assigned`, `promoted` if used, `selected`/`drafted`, `Rule 5`), same rule as today (first match, exactly as written).
- **Re-classify the rows already stored** (a one-off migration over the raw JSON): the ~13k `ASG` rows and the 61 `R5M` rows gain their new types.
- Add a field **`scope`** to each stored row: `'mlb'` when the row is `mlbRelevant`, otherwise `'minors'`. (It's the existing `mlbRelevant` flag, exposed for the player endpoint only.)

## §4 `GET /api/player/:mlbId/transactions`

```ts
// GET /api/player/:mlbId/transactions?types=...&scope=all|mlb
//   types: comma-separated TransactionType values; default ALL except injury
//   scope: 'all' (default) | 'mlb' (only scope 'mlb' rows)
// → PlayerTransactionsDto

type PlayerTransactionsDto = {
  player: { mlbId: number; name: string };
  items: PlayerTransactionDto[];   // the WHOLE career, newest first; no pagination
  fetchedAt: string;               // ISO datetime of the last MLB fetch
};

type PlayerTransactionDto = TransactionDto & {
  // TransactionDto's type gains 'assignment' | 'draft'
  scope: 'mlb' | 'minors';
};
```

- `:mlbId` numeric (ParseIntPipe, 400 otherwise). A player with no history returns `items: []`. An id MLB doesn't know returns **404**.
- **Whole career, no pagination** (even long careers are a few hundred rows). Cap at 1,000 and log if exceeded.
- **Injury moves are excluded by default** (the Moves view isn't an injury log; injuries will be their own design). `types=injury` still works for later use.
- **Same-day duplicates:** MLB sometimes posts one move twice under two ids (noted in the Dec 11 report). On this endpoint only, drop a row when another row for the same player has the same `date`, `type`, `fromTeam`, `toTeam` and `description`.
- Cache 10 min per player; clear it when that player's rows change (league ingest or a career refresh).
- Regenerate and publish the client package with `PlayerTransactionsDto`, `PlayerTransactionDto` and the new enum values.

## §5 Tests

No live calls; use the §1 fixtures.
- First request fetches and stores the career; a second within 7 days doesn't call MLB; after 7 days it refreshes; concurrent first requests trigger one fetch.
- A first-fetch MLB failure returns 503; a refresh failure serves stored rows.
- `ASG` (non-rehab) → `assignment`, `scope: 'minors'`; a draft selection and an `R5M` row → `draft`; rehab stays `injury`; `NUM` stays unserved.
- **Regression:** `GET /api/transactions` with default filters and a fixed date range returns **byte-identical** results before and after the re-classification migration; same for `GET /api/team/:teamId/transactions` defaults.
- Duplicate same-day rows are collapsed on the player endpoint only.
- Ordering newest first; `scope` matches `mlbRelevant`.

## §6 Report back

In the commit/PR description: the §1 findings (career-range behaviour, the draft and assignment codes found, how far back history goes), the final mapping for the new types, the re-classification counts, response times for a first fetch and a cached request, the published client version, and anything the frontend should know (null-heavy fields in old history, odd team names for defunct affiliates, etc.).

## Rules
- MLB Stats API only; no scraping.
- Never invent data: unknown codes stay `type: null`, missing fields stay `null`.
- Additive: Home and team endpoint results unchanged (proven by the §5 regression test).
- No UI changes.

## Definition of done
- [ ] Client package compiles and is published (§0).
- [ ] §1 findings and fixtures recorded.
- [ ] Career backfill on first request, refreshed weekly, safe under concurrency.
- [ ] `assignment` and `draft` types live; stored rows re-classified; `scope` exposed.
- [ ] `GET /api/player/:mlbId/transactions` live, documented, cached.
- [ ] §5 tests pass, including the regression test.
- [ ] Client package regenerated and published with the new types.
- [ ] §6 report written.
