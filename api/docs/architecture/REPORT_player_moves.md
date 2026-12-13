# Report: a player's career moves (`handoff_api_player_moves` rev 1)

Dec 13, 2026 · backend for Player → History → Moves. Client package **`@bitslinger21/scorebook-client` 1.0.58**.

## What the frontend should know first

1. **No move says "drafted".** MLB has no draft-selection move for these players. A drafted player's first move is a bare `SGN`, for example "Houston Astros signed SS Jeremy Pena." The endpoint serves it as **`type: 'draft'`** (emphasis `signed`) when MLB's draft record for the player names the same club in the same year. For the career path's "Drafted by {club} · {year}", use the `draft` row's `toTeam` and the year of its `date`, not the sentence. Drafts a player didn't sign (Peña: Braves, 2015) aren't moves and don't appear.
2. **Affiliate names aren't in the payload.** `fromTeam` / `toTeam` carry the MLB parent club (`id`, `abbr`) and the `level` (`AAA`…`ROK`), as on the other endpoints. The affiliate's own name ("Corpus Christi Hooks") appears only in `description`. Show the level badge only.
3. **Histories start around 2009–2015, not at the debut.** Verlander (debut 2005) starts in 2015; Rich Hill starts in 2009; Hank Aaron returns `items: []`. Old rows render fine: across Rich Hill's 66 served rows, all have `emphasis` and 17 sides have `level: null`.
4. **Non-roster spring-training invitations are `assignment` with `scope: 'mlb'`.** "Houston Astros invited non-roster SS Jeremy Pena to spring training." and "assigned to Houston Astros" (the major-league camp) have the major-league club on one side, so the spec's rule makes them major-league. They appear under the Major league filter. They are not a debut, and they shouldn't start a career-path club step before the debut (the frontend spec's "the later of the move's season and the debut year" already handles this).
5. **Moves outside MLB organisations aren't stored.** National teams, colleges and All-Star squads (Ohtani's 2014 "assigned to Samurai Japan", Messinger's "Virginia Cavaliers") don't appear. A row needs an MLB club or affiliate on one side.
6. **Rule 5 picks (`R5M`, the minor-league "AAA phase") are `draft`, `scope: 'minors'`, with both levels `null`.** MLB names the two parent clubs; the player's real level would need his roster history, and the stored rows have their levels cleared rather than guessed (§3 below).

## §0 Client package
Already done before this work: the `Level` enum fix shipped as 1.0.56. `ADMIN_KEY` has since been set in production (Dec 13).

## §1 Findings (live MLB data)
- **`/v1/transactions?playerId={id}` with no date range returns the whole career.** `startDate=1900-01-01` returns the same rows. Tucker 50, Peña 52, Ohtani 31, Codi Heuer (journeyman) 62, Zach Messinger (2026 minor-league Rule 5 pick) 16.
- **Draft data is on the person, not in moves:** `/v1/people/{id}?hydrate=rosterEntries,draft` returns `drafts[]` (year, round, pick, club, school), including unsigned drafts. One call per player, together with the roster history the classifier needs.
- **Codes across the five careers:** `SC` 72, `ASG` 68, `NUM` 19, `OPT` 13, `CU` 10, `SE` 8, `SFA` 6, `TR` 5, `DFA` (elected free agency) 4, `SGN` 3, `REL` 1, `R5M` 1, `OUT` 1. No draft-selection code. No Rule 5 major-league-phase code (that phase didn't take place this year).
- **`SGN` in the stored 2026 data:** 582 rows, 571 of them in July (the draft class signing) and 7 in May (veterans on minor-league deals, e.g. Dylan Carlson). None is MLB-relevant. This is why `SGN` isn't simply re-typed as `draft` (point 1 above, and §3).
- **Old rows** use "disabled list" (pre-2019), which the injury rules don't recognise, so those status changes stay untyped. Injuries aren't served by default, so this only matters for `types=injury`.
- **An id MLB doesn't know:** `/v1/people/{id}` answers 404 (the endpoint answers 404 too).

## §2 Career backfill
- New table **`player_transactions_sync`**: `mlbId` (PK), `name`, `fetchedAt`, `rowCount`, `earliestDate`, plus **`drafts`** (json: `[{ year, teamId }]`), which isn't in the spec. It holds the draft record behind point 1.
- **The first request** (or one more than 7 days after the last fetch) waits for the fetch. Concurrent first requests share one fetch. A failed first fetch answers **503**; a failed refresh serves the stored rows and logs.
- **Each move is classified against its own season's clubs** (`/v1/teams` for that year, cached 24 h): affiliates change parent clubs over time, and defunct ones (Tri-City ValleyCats, Greeneville Astros) exist only in old seasons.
- **Rows dated on or after 2026-02-01 are never written by the career fetch.** The league ingest owns them, so the Home and team endpoints can't change. The spec allowed re-upserting them; skipping them is stricter.
- **A deviation for trades:** MLB sometimes ends a traded player's roster entry a few days early. Kyle Tucker's Astros entry ends Dec 11, 2024, while the trade is Dec 13. The classifier looks only at the day before the move, so the trade came out with no levels and `scope: 'minors'`. The career fetch now accepts an entry that ended up to 7 days before, matching the 7 days the receiving side already looks ahead. **The league ingest keeps the 1-day rule** so Home is unchanged; the same gap can affect league-wide trades, and is worth a separate decision.
- **Not done (optional in the spec):** a nightly warm-up of all 40-man rosters. First fetches are quick enough without it (below).

## §3 New types and re-classification
| `type` | From | `scope` |
|---|---|---|
| `assignment` | `ASG` that isn't a rehab assignment (rehab stays `injury`) | `mlb` only with an MLB-level side (not because the player is on the 40-man) |
| `draft` | `R5M`, always; on the player endpoint only, also an `SGN` matching the player's MLB draft record | `minors` |

- **Emphasis:** `assigned`, `promoted`, `invited non-roster` (assignment); `Rule 5 Draft`, `drafted`, `signed` (draft).
- **Migration `PlayerMoves1797177600000`:**
  - widens `transaction.type` to `varchar(12)` (`assignment` is 10 characters);
  - creates the sync table;
  - re-types the stored rows from stored fields only, with no MLB calls.
  
  Locally that's **13,375 `assignment` and 61 `draft`** rows, in about 10 s. Production should be similar. The 61 `R5M` rows had been stored as MLB → MLB and MLB-relevant (the parent clubs). They become not MLB-relevant, with both levels cleared.
- **Defaults pinned:** the league and team endpoints' default type lists are now explicitly the original five (`LEGACY_TX_TYPES`). The new types are opt-in (`types=assignment,draft`). The injured-list calculation ignores them.
- **Unchanged and unserved:** `NUM`, `SU`, `LON`, special lists.

## §4 `GET /api/player/:mlbId/transactions`
- Query parameters: `types` (default: every type except `injury`) and `scope` (`all` | `mlb`).
- Returns `{ player: { mlbId, name }, items, fetchedAt }`: the whole career, newest first, capped at 1,000.
- Items are `TransactionDto` plus `scope`. Same-day duplicates (same date, type, clubs and sentence) are dropped on this endpoint only; Peña's two identical 2021 spring-training invitations become one.
- **Errors:** 400 for a non-numeric id, 404 for an unknown one, 503 when the first fetch fails.
- **Caching:** 10 minutes per player and query, cleared when the league ingest writes or the player's career refreshes.
- **Timings (local, live MLB):** a first fetch takes 0.26–0.46 s, including up to 13 seasons of team lists; a cached request takes 2–4 ms.

| Player | Moves served | Major league | Types |
|---|---|---|---|
| Kyle Tucker | 20 | 12 | assignment 9, updown 7, draft, trade, roster, signing |
| Jeremy Peña | 12 | 5 | assignment 10, draft, updown |
| Codi Heuer | 44 | 29 | updown 22, assignment 12, trade 4, roster 3, signing 2, draft |
| Shohei Ohtani | 6 | 4 | assignment 2, signing 2, roster, updown |
| Zach Messinger | 14 | 4 | assignment 12, draft (Rule 5), signing |

Most of each career that isn't served is injured-list moves, rehab assignments and number changes.

## §5 Tests
66 API tests pass. The 10 new ones, on saved fixtures (careers, people with drafts, team lists 2014–2026), cover:
- **Fetching:** the first request stores the career; a second doesn't call MLB; it refreshes after 7 days; concurrent first requests trigger one fetch.
- **Errors:** a first-fetch failure is 503; a refresh failure serves the stored rows; an unknown id is 404.
- **Classification:**
  - Tucker's draft-pick signing, his Rookie → Single-A promotion, and his Dec 2024 trade with the early-ended roster entry;
  - Ohtani's signing stays `signing`;
  - `R5M` becomes `draft`, rehab stays `injury`, `NUM` stays unserved.
- **Listing:** newest first; `scope` matches `mlbRelevant`; duplicates collapse on the player endpoint but not the league one.
- **Regression:** league defaults (with and without a range, and `mlbOnly=false`), team defaults and injured lists for five clubs are byte-identical before and after the re-classification.

The same check against the real local database also came out byte-identical:
- league feed over fixed ranges (5,180 moves);
- Home's range (601);
- `mlbOnly=false` (10,034);
- team defaults for all 30 clubs × 2 seasons (21,014);
- injured lists.
