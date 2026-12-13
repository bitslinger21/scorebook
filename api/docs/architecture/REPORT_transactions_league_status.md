# Report: transactions feed + league status

**Dec 2026. Implements `PROMPT_api_transactions.md` rev 2.** This file is the §7 report that
the spec asks to go in each PR description. The four parts (§2 ingest, §3 classify, §4
endpoints, §5 league status) were built together in one working tree.

## §0 What the repo already had

- **MLB calls:** plain `fetch` to `statsapi.mlb.com`, in `MlbApiService` and in many
  feature services. Production relays them through a Cloudflare Worker by patching `fetch`
  (`mlb-relay.ts`), so new code gets the relay for free. There is no shared rate limiter or
  retry. New code: `transactions/transactions.source.ts`, which throws on any failure.
- **Mapping:** hand-written mappers in each service, plus `@nestjs/swagger` DTO classes in
  `dtos/`. Followed.
- **Storage:** MySQL via TypeORM 0.3. Entities live in `persistence/entities`. Migrations are
  generated with `typeorm migration:generate` and run by hand (`yarn migration:run`, and
  `migration:run:prod` in production). Spec generation runs on in-memory sqlite.
- **Jobs:** BullMQ. Recurring work uses `upsertJobScheduler` (commit e44e755). Followed.
- **Routes:** controllers with the global `api/` prefix and a global `ValidationPipe`.
  Caching is an in-memory map in each service. Socket.IO namespace is `/realtime`.
- **Client:** `yarn client:build`: `spec:gen` → openapi-generator in Docker →
  `syncClientVersion.js`, which sets the client version to `api/package.json`'s. The package
  is **`@bitslinger21/scorebook-client`**, not the `baseball-realtime-client` the spec names.
- **Tests:** Jest + ts-jest, `*.spec.ts` under `src/`. There were no DB tests before; the new
  ones use in-memory sqlite.
- **Teams:** no table. `MlbApiService.getTeamAbbrById` covers MLB clubs only. The ingest
  builds its own club/affiliate index from `/v1/teams?sportIds=1,11,12,13,14,16`.
- **Existing transactions code:** `teams/teams-transactions.service.ts` serves
  `GET /api/teams/:teamId/transactions` (plural `teams`). It calls MLB live and feeds the
  current Transactions tab. **Left unchanged** (additive-only rule). *(Dec 13, 2026: since retired; the tab's hero counts now come from `GET /api/team/:teamId/roster-counts`.)* The new team endpoint is
  `GET /api/team/:teamId/transactions` (singular), as the spec names it. Both now exist, and
  the client should move to the new one.

## §1 MLB transactions endpoint: findings (live, Dec 4–9, 2026)

1. **Parameters:** `startDate`/`endDate` take `YYYY-MM-DD` and filter on the entry's
   `date`. **There is no page size and no range cap:** one call for 2026-02-01 → 2026-12-04
   returned all **63,595** entries (26 MB, 4 s). The ingest still chunks the backfill by
   month. `sportId=1` does **not** mean "MLB clubs only": it also returns All-Star rosters
   and drops some affiliate rows, so the ingest fetches everything and filters by team.
   `teamId` works; `playerId` was not needed.
2. **Fields:** as expected: `id`, `person {id, fullName}`, `fromTeam`/`toTeam`
   `{id, name}` (either may be absent), `date`, `effectiveDate` (99.7% of rows),
   `resolutionDate` (80%), `typeCode`, `typeDesc`, `description` (99.7%). **`id` is not
   unique:** a trade has one row per player and side under one id, plus rows with **no
   `person`** for cash, PTBNLs and draft picks (524 rows). The row key is
   `${id}-${person.id}`, which is unique across the season. Person-less rows are skipped.
   **Single-club moves** (IL, DFA, release, signing, elected free agency) put the club in
   `toTeam` only, even when the player is leaving it.
3. **Type codes, Feb 1 → Dec 4:** ASG 30,730 · SC 20,090 · REL 2,032 · SFA 1,983 · NUM 1,847 ·
   OPT 1,549 · CU 1,336 · DFA 937 · TR 656 · DES 593 · SGN 591 · SE 536 · OUT 375 · CLW 159 ·
   RET 63 · ACQ 53 · SU 29 · RTN 14 · OBT 9 · LON 8 · PUR 3 · CP 2. The feed covers every level
   down to college, high-school workouts and the Mexican League. 42k of the 64k rows touch an
   MLB organization; those are the ones stored.
4. **Minor-league teams:** `fromTeam`/`toTeam` name the **affiliate** for assignments,
   options, recalls, IL and releases. `/v1/teams` gives each affiliate's `sport.id` (level)
   and `parentOrgId`. **Trades, signings, waiver claims and indie purchases name only the
   parent club**, even for minor leaguers.
5. **Deal terms:** none, anywhere. No years, dollars, "extension", "arbitration",
   "qualifying offer" or "non-tender" in any 2026 description. Re-signings, extensions,
   arbitration settlements, QO decisions, option decisions and non-tenders **do not appear
   in this feed**. Non-tendered players show up only as "elected free agency" (44 on Nov 20).
6. **Corrections:** Nov 27 → Dec 4, pulled about two days apart: 639 rows both times, none
   changed, added or removed. That's limited evidence; the 7-day refresh handles changes
   anyway. One quirk: MLB sometimes posts the same move twice under two ids (e.g. a "roster
   status changed" row). Both are kept, since they differ at the source.
7. **Now:** Dec 2 → Dec 9 has only minor-league signings, minor-league assignments and
   minor trades. **No major-league signings since the Dec 2 lockout**, as expected. The
   newest MLB-relevant rows are from Dec 1.
8. **Season dates:** `/v1/seasons/2026?sportId=1` gives spring start (Feb 20),
   `regularSeasonStartDate` (Mar 25), `allStarDate`, `postSeasonStartDate` (Sep 28) and a
   *scheduled* `postSeasonEndDate`. **No trade deadline.** The actual World Series end comes
   from `/v1/schedule?gameType=W`: the Final game where a team's series record reaches 4
   wins (Oct 28, 2026).

Fixtures: `src/transactions/__fixtures__/` (89 transactions, the teams and people they
reference, seasons 2026, the 2026 WS schedule).

## Final type-code mapping (`TYPE_CODE_MAP`, `transactions.classify.ts`)

| type | codes |
|---|---|
| `trade` | TR (trade) · ACQ, OBT, PUR, CP (acquired / obtained / purchased from independent leagues) |
| `signing` | SFA (signed as free agent) · SGN (signed) |
| `roster` | CLW (waiver claim) · DES (DFA) · REL (released) · DFA (*= elected free agency*) · RET (retired) · RTN (Rule 5 return) |
| `updown` | CU (recalled) · OPT (optioned) · OUT (outrighted) · SE (contract selected) |
| `injury` | SC rows mentioning "injured list" · ASG rows mentioning "rehab assignment" |
| `null` (known, no bucket) | NUM (number change) · SU (suspension) · LON (foreign-league loan) · ASG otherwise (minor-league assignments, spring invites) · SC otherwise (restricted / paternity / bereavement / temporarily-inactive lists, "roster status changed", bare "activated") |

Any code not in the table → `type: null` plus a warning log naming the code. No 2026 code
was unmapped. Rows with `type: null` are stored but never served.

**Judgment calls** (not spelled out in the spec):
- MLB's `DFA` code means **elected free agency**, not designated for assignment (that's
  `DES`). Mapped to `roster`.
- `CP` "purchased contract of" is a purchase from an independent league, not a 40-man
  selection. Mapped to `trade`, with the acquisitions.

## How MLB level was determined

- **Affiliate named on the row:** its `sport.id` (1 MLB, 11 AAA, 12 AA, 13 A+, 14 A, 16 ROK).
- **Parent club only** (TR, ACQ, OBT, PUR, CP, SFA, SGN, CLW, RTN): from the player's
  `rosterEntries` (`/v1/people?hydrate=rosterEntries`). `fromLevel` comes from the entry
  covering the day before the move. `toLevel` comes from the first entry with the new club
  starting on the move date or within 7 days. An MLB-club entry only counts as `MLB` when
  `isActiveFortyMan` is true, because MLB files a minor leaguer under the parent club
  (status "Traded") while he changes organizations. With no entry: `MLB` if he was on a
  40-man, otherwise `null`.
- **40-man on the move date:** from the same `rosterEntries` (an `isActiveFortyMan` entry
  covering the move date or the day before).
- **`mlbRelevant`:**
  - Rehab assignment → false.
  - SFA → true unless the description says "minor league contract".
  - Otherwise true if `fromLevel` or `toLevel` is MLB, or the player was on a 40-man.
- Checked against deadline day (Aug 3): the major-leaguers come out relevant, and prospects
  like Brandan Bidois (PIT/AAA → MIA/AAA) don't.

## Which date `date` uses

MLB's **`effectiveDate`**, or its `date` when absent. The refresh window and deletion use
MLB's `date`, because that's the field the endpoint filters on. A few rows have an
`effectiveDate` weeks after `date` (a placement announced ahead), so they sort by when the
move takes effect.

## Description phrases used

- **Classification (SC/ASG/SFA, no structured field exists):** "injured list",
  "rehab assignment", "minor league contract". The IL action comes from "activated" /
  "transferred" / "placed". The list comes from "on/to/from the N-day injured list".
  `ilSince` comes from "retroactive to Month D, YYYY". The injury is the text after the IL
  sentence (e.g. "Left wrist sprain").
- **`emphasis`** (first match, returned exactly as written in MLB's sentence):
  - trade: traded, acquired, obtain, purchased
  - signing: signed free agent, signed
  - roster: claimed, designated, released, elected free agency, retired, returned
  - updown: recalled, optioned, outright, selected the contract
  - injury: "on/from/to the N-day injured list", rehab assignment, injured list
  - Every served row got an emphasis in the 2026 backfill. Note that MLB's sentences are
    lowercase ("optioned", not "Optioned to Triple-A"), so the bolded text is too.
- **`pos`** is the position token right before the player's name in the sentence (RHP/LHP
  over MLB's generic "P"), falling back to his primary position.

## What the spec assumes that the data can't support

1. **No contract news:** extensions, re-signings, arbitration, qualifying offers, option
   decisions and non-tenders are absent from the source (§1.5). The `signing` and `roster`
   buckets carry only what MLB publishes.
2. **No day-to-day list:** `ilType: 'day-to-day'` is in the enum, but MLB never publishes it.
3. **7-day IL added:** MLB's 7-day list (concussions; e.g. Tyler O'Neill, Baltimore) is
   real at the major-league level, so `IlType` includes `'7-day'`, ordered after 10-day.
4. **No `expectedReturn`:** it's always `null`; MLB doesn't publish it.
5. **The injured list relies on MLB recording the activation.** It's derived from
   transactions as specified, but MLB sometimes never posts one. Example: Francisco Alvarez
   (NYM) was placed on the 10-day IL May 13 and sent on rehab Jun 1, with nothing after, so
   he still shows on the Mets' list. Fixing that would need the 40-man roster's status
   codes as a cross-check, which is outside "use only ingested rows".
6. **No trade deadline in the API:** `2026-08-03T18:00-04:00` is configured in
   `league/league-calendar.config.ts`. **The date comes from the data** (136 trades that day,
   vs 25 the day before); 6 PM ET is MLB's usual hour. **Please confirm it**, since the
   window edges depend on it. No 2027 deadline is set yet.
7. **Calendar:** only the two entries the spec gives are seeded, plus API dates (Opening
   Day, All-Star Game, Postseason begins) and the trade deadline. Winter Meetings, Rule 5
   Draft and arbitration exchange are **not seeded**: I don't have confirmed dates for them.
   Add them in `league-calendar.config.ts`.
8. **"Admin-editable" lockout:** the repo had no settings pattern beyond env vars, and env
   vars can't change at runtime. So there's a new `app_setting` table (seeded by the
   migration: `active: true, since: 2026-12-02`) and `PUT /api/league/lockout`, guarded by
   an `x-admin-key` header that must match `ADMIN_KEY`. It's disabled while `ADMIN_KEY` is
   unset. There was no auth in the API before this.
9. **`season` before spring training:** `GET /league/status` reports the previous season
   (phase `offseason`) until that year's spring training starts.

## Checks

- 53 Jest tests pass: 37 new in `transactions/` and `league/`, covering every §6 case. No
  network.
- Local MySQL: migration applied; backfill of 42,155 rows from live MLB in ~95 s. A second
  run re-fetched only the last 7 days and wrote nothing.
- Local HTTP check on a spare port: all four GETs answer; `types=rumor` → 400; lockout PUT
  without the key → 403 and with it → 200; the old `/api/teams/:id/transactions` → 200.
- Client regenerated at **1.0.55** (`TransactionsApi`, `LeagueApi`, `TransactionDto`,
  `InjuredListEntryDto`, `LeagueStatusDto`, `Level`, `TransactionType`, `IlType`).
  **Not published.**
