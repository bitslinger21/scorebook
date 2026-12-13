# Backend: transactions feed + league status

**Rev 2 · Dec 4, 2026** (rev 1 earlier today). Rev 2 is written to be handed straight to Claude Code: it says how to work in the repo, what to build, how to test it, and what "done" means, with no design files needed.

---

## Your task

You are working in the **`baseball-realtime` backend**. It ingests MLB data from the MLB Stats API, maps it to domain types, serves REST + socket.io, and publishes a generated TypeScript client, **`@bitslinger21/baseball-realtime-client`**, that the frontend uses.

Add two things the frontend needs:
1. **A transactions feed:** every MLB transaction, ingested, stored, classified, and served through REST endpoints (league-wide and per team), plus a club's current injured-list state.
2. **A league status endpoint:** the season phase, key dates, whether the trade-deadline window is open, whether a lockout is in effect, and league calendar events.

**This is backend work only. Don't build or change any UI.**

Work in this order: **§0 explore → §1 verify the source → §2 ingest → §3 classify → §4 endpoints → §5 league status → §6 tests → §7 client + report.** Each of §2–§5 is one PR (or one commit series if the repo doesn't use PRs). Don't start §2 until §0 and §1 are done.

---

## §0 Explore the repo first (no code changes)

Before writing anything, find and note (in the first PR description):
- How the existing code **calls the MLB Stats API** (the HTTP client, base URL, rate limiting, retries, caching). **Reuse it.**
- How existing data is **mapped to domain types** (mapper/DTO conventions, naming, folder layout). **Follow the same pattern.**
- The **database / storage layer**: ORM or query layer, how migrations are written and run.
- How **scheduled jobs** run today (cron, interval, queue). Reuse that mechanism.
- How **REST routes** are declared, validated, cached and documented, and how **socket.io events** are emitted.
- How the **client package is generated and version-bumped** (script, OpenAPI spec, codegen).
- The **test setup**: framework, fixtures, how external HTTP is mocked.
- Whether a **teams table / mapping** already exists (MLB team ids, abbreviations, parent clubs for affiliates). Reuse it.

If the repo already has anything named transactions, injuries, roster or league status, **read it first and extend it** rather than adding a parallel version. Say what you found.

---

## §1 Verify the source against live data (report findings)

Use the MLB Stats API transactions endpoint (`https://statsapi.mlb.com/api/v1/transactions`) through the existing client. Make real requests and record:
1. **Parameters that work:** `startDate`/`endDate` (format), `teamId`, `sportId`, `playerId`; the largest date range returned in one call; any pagination.
2. **The fields on each entry.** Expected (confirm, don't assume): an id, `person { id, fullName }`, `fromTeam` / `toTeam` (id, name; may be absent), `date`, `effectiveDate`, `resolutionDate`, `typeCode`, `typeDesc`, `description`.
3. **Every `typeCode` / `typeDesc` pair** over 2026-02-01 → today. Save them; §3's mapping is built from this list.
4. **Minor-league teams:** do `fromTeam`/`toTeam` identify the affiliate (and can you get its level and parent club from the teams endpoint, e.g. `sport.id`, `parentOrgId`), or only the parent club?
5. **Deal terms:** do years/dollars appear anywhere structured, or only inside `description`? (Expected: description only.)
6. **Corrections:** pull the same past week twice, a day apart if you can, and note whether entries change or disappear.
7. **Now:** what it returns for 2026-12-02 → today. A lockout began Dec 2, 2026, so expect few or no major-league moves.
8. Which **season dates** the API provides (e.g. `/api/v1/seasons/2026?sportId=1`): opening day, postseason start/end, and whether the trade deadline is there.

**Save a trimmed sample response as a test fixture** (§6). If anything below contradicts what you find, **follow the data and explain the difference** in the PR.

---

## §2 Ingest and store (PR 1)

- Add a **`transactions` table** (migration) keyed by the provider's id. Store the mapped fields (below) **and the raw provider JSON** for each row, so it can be re-mapped later without re-fetching.
- Add a **scheduled job** that fetches league-wide transactions by date window and **upserts** them.
  - **Backfill** from 2026-02-01 to today on first run (chunk by the max range found in §1).
  - **Each run re-fetches the last 7 days.** Update changed rows; delete rows in that window the provider no longer returns.
  - **Cadence** (configurable, defaults):
    - every **15 minutes**, 8 AM to midnight ET, from the end of the World Series to Dec 31, during the trade-deadline window (§5), and in Opening Day week;
    - **hourly** at all other times.
- **A failed run must leave existing data untouched** and log the error. No partial deletes.
- Store the **resolved fields from §3** on each row when it's written, so requests never re-classify.

**PR title:** `Transactions: ingest and store league-wide moves`

---

## §3 Classify every move (PR 2)

The frontend **never parses English**. Add these resolved fields to every row:

| Field | Values | Rule |
|---|---|---|
| `type` | `trade`, `signing`, `roster`, `updown`, `injury`, or `null` | from the type-code mapping below |
| `fromTeamId`, `toTeamId` | the **MLB parent club** id, or null | normalise affiliates to their parent club |
| `fromLevel`, `toLevel` | `MLB`, `AAA`, `AA`, `A+`, `A`, `ROK`, or null | the actual level of each side |
| `mlbRelevant` | boolean | rule below |
| `emphasis` | a substring of `description`, or null | optional in v1, see below |

**Type mapping.** Build it as a **lookup table in code** from the §1 type-code list, using these buckets:

| `type` | Moves |
|---|---|
| `trade` | traded; acquired; player to be named later completed |
| `signing` | signed a **major-league** contract as a free agent; re-signed; contract extension; agreed to terms / avoided arbitration |
| `roster` | qualifying offer accepted or declined; option exercised or declined; non-tendered; released; designated for assignment; claimed off waivers; retired |
| `updown` | recalled / called up; optioned; outrighted; contract selected / added to the 40-man roster from the minors |
| `injury` | placed on, activated from, or transferred on the injured list; rehab assignment |

- **Unmapped codes → `type: null`, logged with the code. Never guess.**
- If one code covers several buckets (e.g. a generic "status change"), split on structured fields first; only fall back to matching fixed phrases in `description` if nothing structured exists, and list those phrases in the PR.

**`mlbRelevant`: "major-league moves, plus moves between the majors and the minors; nothing that stays inside the minors."**
- **true** if `fromLevel` or `toLevel` is `MLB`, **or** the player was on a 40-man roster on the move date, **or** it's a `signing` to a major-league contract.
- **false** for: minor-league signings and releases; moves between two minor-league levels; trades where no 40-man player moves; rehab assignments.
- If §1 shows levels can't be determined, use **40-man membership on the move date** (from the roster endpoint, `rosterType=40Man`) and say so.

**Description.** Keep MLB's `description` **verbatim**. `emphasis` is the phrase the UI bolds ("Traded", "Optioned to Triple-A"), picked from a small per-type phrase list matched against the description; `null` when nothing matches. **Never rewrite the sentence or add deal terms that aren't in it.**

**Examples that must hold** (as tests, §6):
- AAA → AA assignment: `mlbRelevant: false`.
- Recalled from AAA to the majors: `type: 'updown'`, `toLevel: 'MLB'`, `mlbRelevant: true`.
- Major-league free-agent signing: `type: 'signing'`, `mlbRelevant: true`.
- Minor-league free-agent signing: `mlbRelevant: false`.
- Trade of a major-leaguer for two minor leaguers: one `trade` row per player as the source provides; the major-leaguer's row is `mlbRelevant: true`.

**PR title:** `Transactions: classify type, MLB relevance, clubs and levels`

---

## §4 Endpoints (PR 3)

```ts
// League-wide
// GET /transactions?from=YYYY-MM-DD&to=YYYY-MM-DD&types=trade,signing,roster,updown&mlbOnly=true&limit=50&cursor=...
// Defaults: mlbOnly=true; types = all EXCEPT injury; limit 50 (max 200); newest first.

// One club (its own moves at every level it's involved in, injury moves included)
// GET /team/:teamId/transactions?season=2026&types=...&limit=50&cursor=...

// One club's current injured list
// GET /team/:teamId/injured-list

type TransactionDto = {
  id: string;
  date: string;                       // ISO date: the move's effective date (say which field you used)
  type: 'trade' | 'signing' | 'roster' | 'updown' | 'injury';
  player: { mlbId: number; name: string; pos: string | null; number: string | null };
  fromTeam: { id: number; abbr: string; level: Level | null } | null;
  toTeam:   { id: number; abbr: string; level: Level | null } | null;
  direction?: 'in' | 'out' | 'none'; // ONLY on the team endpoint, relative to :teamId
  description: string;                // MLB's sentence, verbatim
  emphasis: string | null;
};
type Level = 'MLB' | 'AAA' | 'AA' | 'A+' | 'A' | 'ROK';
// list response: { items: TransactionDto[]; nextCursor: string | null }

type InjuredListEntryDto = {
  player: { mlbId: number; name: string; pos: string | null; number: string | null };
  ilType: '10-day' | '15-day' | '60-day' | 'day-to-day';
  since: string;                      // ISO date
  injury: string | null;              // e.g. "right elbow inflammation"; null if not given
  expectedReturn: string | null;      // null if unknown — never placeholder text
};
// GET /team/:teamId/injured-list → { items: InjuredListEntryDto[] } ordered 60-day, 15-day, 10-day, day-to-day
```

- **`direction`** (team endpoint): `in` = the move adds the player to that club's active roster (activated, recalled, selected, acquired, signed); `out` = removes him (placed on IL, optioned, DFA'd, released, traded away); `none` otherwise. Resolve it server-side.
- A trade appears for **both** clubs on the team endpoint: `in` for one, `out` for the other.
- **Injured list** is derived from each player's latest `injury` move for that club; a player activated or released drops off.
- `types` filter validates against the enum (400 on unknown values). Cursor pagination is stable under new inserts.
- **Cache:** 60 s when the league status (§5) says `regular`, `postseason`, or the trade-deadline window is open; 5 min otherwise.
- Use **only** rows ingested by §2; endpoints never call MLB directly.

**PR title:** `Transactions: league and team endpoints, injured-list state`

---

## §5 League status (PR 4, can run in parallel with §2–§4)

```ts
// GET /league/status
type LeagueStatusDto = {
  season: number;
  phase: 'preseason' | 'regular' | 'postseason' | 'offseason';
  dates: {
    openingDay: string | null;
    tradeDeadline: string | null;        // ISO datetime with time zone
    postseasonStart: string | null;
    worldSeriesEnd: string | null;       // null until the World Series ends
  };
  tradeDeadlineWindow: boolean;          // true from 14 days before to 3 days after tradeDeadline
  lockout: { active: boolean; since: string | null; endedAt: string | null };
  calendar: Array<{ date: string; label: string }>; // display-ready, e.g. "Non-tender deadline · Nov 20"
};
```

- **`phase` and dates** come from the MLB seasons data where §1 found them. `offseason` = after `worldSeriesEnd` until spring training; `preseason` = spring training until `openingDay`.
- **Trade deadline:** from the API if §1 found it, otherwise a config value per season.
- **`lockout` is configuration, not ingest** (the API doesn't report labor status). Add an admin-editable setting (follow the repo's existing config/settings pattern) with `active`, `since`, `endedAt`. **Seed it now: `active: true, since: '2026-12-02'`.**
- **`calendar`:** seeded from config per season (non-tender deadline, 40-man roster deadline, Winter Meetings, Rule 5 Draft, arbitration exchange, trade deadline), plus any dates the API provides. For 2026 seed at least: `2026-11-17` "40-man roster deadline · Rule 5 protection", `2026-11-20` "Non-tender deadline · Nov 20".
- **Socket event** `league:status` with the full DTO whenever `phase`, `tradeDeadlineWindow` or `lockout` changes (check at least every 5 min, and immediately when the setting is edited).
- Cache 5 min.

**PR title:** `League status: season phase, key dates, lockout flag, calendar`

---

## §6 Tests (in each PR)

Follow the repo's existing test setup; **no live network calls in tests**, use the §1 fixtures.
- **Ingest:** first run backfills; a second run is idempotent (no duplicates); a changed entry is updated; a removed entry in the 7-day window is deleted; a failed fetch changes nothing.
- **Classification:** every type code in the fixture maps (or is logged as unmapped); the five examples in §3 pass.
- **Endpoints:** league endpoint excludes `injury` and non-`mlbRelevant` rows by default; date range and `types` filters work; pagination is stable; a trade shows `in` for one club and `out` for the other; the injured list orders 60 → 15 → 10 → day-to-day and drops activated players; nulls come back as `null`, never placeholder strings.
- **League status:** today's fixture returns `phase: 'offseason'` and `lockout.active: true, since: '2026-12-02'`; `tradeDeadlineWindow` is true exactly from 14 days before to 3 days after the deadline (test both edges); editing the lockout setting emits `league:status`.

---

## §7 Client package and report

- **Regenerate and version-bump `@bitslinger21/baseball-realtime-client`** in every PR that changes the wire schema, using the repo's existing script. Export `TransactionDto`, `InjuredListEntryDto`, `LeagueStatusDto` and the `Level` type.
- Add the new endpoints to whatever API docs the repo keeps.
- **In each PR description, report:** the §1 findings (or a link to the first PR's), the final type-code mapping table, how MLB level was determined, which date field `date` uses, any description phrases used for classification or `emphasis`, and **anything this spec assumes that the data can't support.**

---

## Rules for the whole job
- **MLB Stats API only.** No scraping mlb.com pages, no third-party or rumour feeds, no Statcast.
- **Never invent data.** Unknown type codes, missing positions, deal terms, injury details or return dates are `null`, never guessed or filled with placeholder text.
- **Additive only.** Don't change existing DTOs, endpoints or mappers except to reuse shared pieces (e.g. a teams mapping).
- **No UI changes.**

## Definition of done
- [ ] §0 and §1 findings recorded; fixtures saved.
- [ ] `transactions` table backfilled from 2026-02-01 and refreshing on schedule.
- [ ] Every row classified; unmapped codes logged, not guessed.
- [ ] `GET /transactions`, `GET /team/:teamId/transactions`, `GET /team/:teamId/injured-list` and `GET /league/status` live and documented.
- [ ] Lockout setting seeded (`active` since 2026-12-02) and `league:status` emitted on change.
- [ ] All §6 tests pass.
- [ ] Client package regenerated and version-bumped, with the new types exported.
- [ ] PR descriptions include the §7 report.
