# Report: player availability (`handoff_api_unavailable` rev 1)

Dec 13, 2026 · backend for why a player is off the active roster. Client package **`@bitslinger21/scorebook-client` 1.0.62**. **Don't use 1.0.61:** its new `MinorLevel` enum had the same `A+`/`A` duplicate key as `Level` in 1.0.55, so it doesn't compile.

## What the frontend should know first
1. **New lists.**
   - **`7-day`** is a list value the spec didn't have. It's MLB's concussion list: 22 major-league placements in 2026. Its `eligibleOn` is since + 7.
   - **`day-to-day`** never appears in MLB's data. It's kept in the enum for editorial use, but the API won't send it.
2. **A new status kind, `unaffiliated`.** The spec's union has no case for a player outside every MLB organisation: a free agent (MLB sends no `currentTeam`; `teamName` is `null`) or one at a club outside MLB's system (`teamName` set).
3. **`PlayerStatusDto` is one flat shape.** It has `kind` plus `entry`, `level`, `teamName`, `since` and `how`; the fields that don't belong to the kind are `null`. Swagger can't describe the spec's discriminated union cleanly.
4. **The count is its own route:** `GET /api/team/:teamId/injured-list/count` → `{ il, away }`, not `?count=1` on the list. One URL returning two different shapes can't be typed in the generated client, and there's no `/api/teams/summary` to put the counts in.
5. **`expectedReturn` is always `null`.** MLB publishes none (§1). `eligibleOn` is the earliest possible return, not an expected one.
6. **In the off-season every list is empty.** MLB lists every player as Active (and clubs clear the IL), so expect empty lists until spring.

## §1 Findings (live MLB data)
1. **Away-list moves are status changes (`SC`) with fixed wording:** "placed X on the {paternity|bereavement|restricted} list" and "activated X from the … list". The stored 2026 history (plus career backfills) has paternity 50 on / 46 off, bereavement 24 / 25, and restricted 27 / 32: **204 rows**, all `type: null` until now.
2. **MLB's roster gives a status per player**, as `status.code`:

   | Code | Meaning |
   |---|---|
   | `A` | Active |
   | `RM` | Reassigned to the minors (optioned) |
   | `D60` / `D15` / `D10` / `D7` | Injured lists |
   | `PL` | Paternity |
   | `BRV` | Bereavement |
   | `RST` | Restricted |
   | `NYR` | Not yet reported |

   For example, the Padres' 40-man on Jun 15, 2026: 26 A, 6 RM, D60 4, D15 3, D10 2, D7 2, BRV 1.
   - **A restricted major leaguer leaves the 40-man,** so he's not in `rosterType=40Man`.
   - **`fullRoster` isn't a substitute:** it covers the whole organisation (252 players, with minor-league IL and development lists), and its only restricted player was a minor leaguer.
   - **So:** the 40-man codes are the source of truth for the injured lists, paternity and bereavement. Restricted comes from the stored moves, limited to placements at the major-league level.
3. **No expected return anywhere** in MLB's data (moves, roster, people).
4. **No day-to-day anywhere:** 0 of 42k stored moves mention it, and there's no roster code for it.

## §2 `GET /api/team/:teamId/injured-list` → `{ items: UnavailableEntryDto[] }`
- **Same path, more fields.** `InjuredListEntryDto` became `UnavailableEntryDto`. Every old field is kept; `list` and `eligibleOn` are new. `ilType` is `null` for the away lists.
- **Order:** 60-day, 15-day, 10-day, 7-day, (day-to-day), paternity, bereavement, restricted. Oldest `since` first within each.
- **`since`** comes from the matching placement move (the retroactive date when MLB gives one; the start of the stint across a 10 → 60-day transfer). With no matching move stored, it's the start of his current roster entry.
- **`eligibleOn`** = since + 60 / 15 / 10 / 7 days for the injured lists, + 3 for paternity, + 7 for bereavement, `null` for restricted.
- **Fallback:** if MLB's roster call fails, the list comes entirely from the stored moves, using the same rules.
- **Caching:** 60 s in season or around the deadline, 5 min otherwise. Cleared when the ingest writes.

**Classifying the away lists.** Their moves now record `awayList` and `statusAction` (placed / activated), with `ilSince` as the start date. They **stay untyped**, so the Home and team transactions feeds can't change.
- **Migration `AwayLists1797350400000`:** adds the column and backfills 204 rows locally.
- **Regression:** a test proves the league and team defaults are byte-identical before and after the backfill.

## §3 Player status
- **Endpoints:**
  - `GET /api/player/:mlbId/status` → `PlayerStatusDto` (404 for an id MLB doesn't know);
  - `GET /api/players/status?ids=…` (≤ 50; more is a 400) → `{ [mlbId]: PlayerStatusDto }`. Unknown ids are left out.
- **How a status is worked out:**
  - **Club:** from MLB's `currentTeam`.
  - **Major-league club:** `unavailable` (with the entry) when he's on that club's list, otherwise `active`.
  - **Affiliate:** `minors`. `level` and `teamName` are the affiliate's. `since` and `how` come from his latest move to that organisation's minors: `OPT` → optioned, `OUT` → outrighted, an assignment → assigned. Without a stored move, `since` is the start of his roster entry and `how` is assigned.
  
  Live example: Shawn Ross → minors, AAA Buffalo Bisons, outrighted 2026-11-30.
- **Caching:** 60 s / 5 min per player, as above.
- **Routing:** the batch route lives in `PlayersController`, ahead of `players/:mlbId`. Otherwise `status` would be parsed as an id and fail with a 400. The existing `search` route has the same note.

## §4 Count
`GET /api/team/:teamId/injured-list/count` → `{ il, away }`, from the same cached list. Point 4 above explains why it's a route rather than `?count=1`.

## §5 Tests
93 API tests pass, three runs in a row. The 11 new ones use real rows saved from MLB:
- Mason Miller's bereavement and paternity stints;
- Yu Darvish's restricted stint;
- Craig Kimbrel's bereavement;
- Humberto Cruz's minor-league restricted stint;
- the Padres' Jun 15 40-man roster.

They cover:
- **Classification and backfill:** every list placed and activated stays untyped, and the backfill matches the classifier.
- **`eligibleOn`:** 60 / 15 / 10 / 7, paternity 3, bereavement 7, restricted none.
- **Who's on a list:**
  - on while placed, off once activated;
  - another club's list isn't counted;
  - a minor leaguer's restricted list isn't the club's.
- **The roster path:** all 13 Padres entries in order, Miller's bereavement dates, Darvish via his moves, and counts `{ il: 11, away: 2 }`. An `A` on the roster drops a stale stored list.
- **Player status:** active / unavailable / minors (optioned) / unaffiliated; the batch limit; the fallback when MLB's roster call fails.
- **Regression:** the transactions feeds are byte-identical after the backfill.

**Also fixed:**
- **Unknown ids:** MLB answers 404 when a people request names only unknown ids. The client now treats that as "no such player", so the endpoint gives 404, not 500.
- **The `A+` collision** is fixed for every level enum. Spec generation now fails if any enum would produce duplicate member names.
- **The team page's "On the IL" hero** counts injured lists only, now that the endpoint also returns the away lists.
