# Report: off-season data for Home (`handoff_api_offseason` rev 1)

Dec 13, 2026 · backend for Home's Off-season section. Client package **`@bitslinger21/scorebook-client` 1.0.60**: `LeagueApi.offseasonGet()`, plus the admin calls (`offseasonSetHallOfFame`, `offseasonAddLaborUpdate`, …).

## What the frontend should know first

1. **Drop the Reliever of the Year row.** The BBWAA's new award isn't in MLB's awards API (none of its 683 awards). MLB's `ALREL` / `NLREL` are its own Mariano Rivera / Trevor Hoffman awards, a different award: 2026 AL is Bryan Baker (TB), not the BBWAA's Louis Varland (TOR). The row is still sent, in order, with `al` and `nl` both `null`, as the spec asks.
2. **`unanimous` is editorial only.** MLB's award records carry no votes. Seeded: MVP `true`, Cy Young `true`; the others are `null`.
3. **Pitchers & catchers is absent until an admin sets it.** It isn't in MLB's data (dates are set per club). When set, it's the first milestone with `approximate: true`.
4. **`spring` carries a `season`** (2027) alongside `milestones`. That's an addition to the spec's shape. `spring` is `null` during the regular season and postseason.

## §0 Prerequisites
**`ADMIN_KEY` is set in production** (since Dec 13; verified: a wrong key gets 403, the right key 200).

## §1 Findings (live MLB data)
| Award | AL id | NL id | 2026 from the API |
|---|---|---|---|
| MVP | `ALMVP` | `NLMVP` | Yordan Alvarez (HOU) · Pete Crow-Armstrong (CHC) ✓ |
| Cy Young | `ALCY` | `NLCY` | Cam Schlittler (NYY) · Jacob Misiorowski (MIL) ✓ |
| Rookie of the Year | `ALROY` | `NLROY` | Kevin McGonigle (DET) · Sal Stewart (CIN) ✓ |
| Manager of the Year | `ALMOY` | `NLMOY` | Will Venable (CWS) · Pat Murphy (MIL) ✓ |
| Reliever of the Year (BBWAA) | none | none | **not in the API** (point 1 above) |

- Every winner comes with an MLB person id (managers too: Venable `461416`, Murphy `580268`) and a club id.
- **Vote totals:** none. A recipient has only `id`, `name`, `season`, `date`, `player` and `team`.
- **2027 season** (`/v1/seasons/2027?sportId=1`):
  - `springStartDate` **2027-02-19**;
  - `regularSeasonStartDate` **2027-03-24**, which is Opening Night;
  - there's no separate Opening Day field.
  
  The schedule shows Mar 24 with 1 game (2 clubs) and Mar 25 with 14 games (28 clubs). So **Opening Day = the first regular-season date on which more than half the clubs play**, and Opening Night = an earlier first date, if any. Spring games begin Feb 19 (16 games).
- **Pitchers-and-catchers report dates aren't in the API.**

## §2 `GET /api/league/offseason`
- **Awards:**
  - **Season:** the one just played. In the off-season that's league status's season; otherwise the one before.
  - **Refresh:** MLB is re-checked daily in Nov–Dec and weekly otherwise. Until any winner is out, it's re-checked with the 15-minute payload cache.
  - **No winners at all:** `awards` is `null`.
- **Spring:** next season's in the off-season, this season's in the preseason, `null` otherwise. Season data is cached 6 h.
- **Labor:**
  - `since` = `lockout.since` while a lockout is active, otherwise `null`.
  - `updates` are newest first (by date, then by when they were added), at most 5.
  - `previousLockoutDays` is 99.
- **Caching:** the payload is cached 15 min, and **any admin write clears it**.

**Today's payload, locally (live MLB):** 0.20 s cold, 2 ms cached.
- `phase`: `offseason`.
- `awards`: season 2026, the rows as in §1. MVP and Cy Young are unanimous; the reliever row has two nulls.
- `hallOfFame`: class 2027; results `2027-01-19T23:00:00Z`; induction 2027-07-25; 27 on the ballot, 14 newcomers. Watch list: Posey (1st year), Lester (1st year), Utley (59.1% last year · 4th year), Pettitte (9th of 10 years). `elected: null`.
- `spring`: 2027 — Spring games begin Feb 19 · Opening Night Mar 24 · Opening Day Mar 25.
- `labor`: since 2026-12-02. Updates: Dec 10 "Union rejects…" · Dec 10 "First bargaining session…" · Dec 2 "Owners lock out the players…".

## §3 Admin endpoints (`x-admin-key`)
**Auth:** 401 without a key; 403 with a wrong key, or while `ADMIN_KEY` is unset. The existing `PUT /league/lockout` still answers 403 for both, unchanged.

| Method | Path | Body | Validation |
|---|---|---|---|
| PUT / DELETE | `/api/league/offseason/hall-of-fame` | HallOfFameDto | `watch` ≤ 6 entries; `resultsAt` an ISO datetime; `inductionDate` YYYY-MM-DD; counts 0–100; `elected` null or ≤ 12 entries, percent 0–100 |
| POST | `/api/league/offseason/labor-updates` | `{ date, text, sourceUrl? }` | `text` 1–140 chars; `sourceUrl` must be http(s) |
| DELETE | `/api/league/offseason/labor-updates/:id` | | unknown id → 404 |
| PUT / DELETE | `/api/league/offseason/pitchers-catchers` | `{ date }` | |
| PUT | `/api/league/offseason/awards/:award/unanimous` | `{ value }` | unknown award → 400 |

- **Every write returns** the fresh `OffseasonDto`.
- **Storage:** the records are app settings (like the lockout), so the database needs no new table.
- **Seed:** migration `OffseasonSeed1797264000000` seeds the Hall of Fame record, the three labor updates and the unanimous flags. It only inserts missing settings, so it never overwrites admin edits. Pitchers & catchers stays unset.

## §4 Tests
82 API tests pass. The 13 new ones run on saved fixtures: the 2026 recipients, the 2027 season and the 2027 opening-week schedule. They cover:
- **Awards:** the five rows in order; the winners' names, ids and clubs; the reliever row empty; a missing award gives a null side; no winners gives `awards: null`; awards season by phase.
- **Unanimous:** taken from the editorial setting.
- **Spring:** milestones from the fixtures; a set pitchers-and-catchers date comes first and is `approximate`; no Opening Night when the first date is a full slate; no spring in season.
- **Labor:**
  - `since` mirrors an active lockout and is `null` after one ends;
  - updates are newest first, at most 5;
  - a write clears the cache;
  - an unknown id is 404.
- **Caching:** a second read makes no MLB calls.
- **Hall of Fame:** stored, replaced and cleared.
- **Admin:** auth 401 / 403 / 403-when-unset; validation for labor text length, dates and URLs, and the Hall of Fame watch limit, datetime and ranges.

**A bug the tests caught:** two labor updates with the same date, added within the same millisecond, could sort either way. Ties now fall back to the order they were stored in. The labor test passed 25 runs in a row after the fix.

## §6 (rev 2) Key-dates calendar
Client package **1.0.64**.

**What changed.** `LeagueStatusDto.calendar` entries gain `id`, `note`, `status` (`postponed` | `canceled` | null), `approximate` and `showInLedger`.
- **The existing markers are unchanged:** the same dates and labels, `showInLedger: true`, `note: null`.
- **The ledgers now draw only `showInLedger` entries:** Home Transactions and the team Transactions tab (client change in this release). A regression test shows they draw exactly what they drew before, with the seed and every derived date present.

**Where each date comes from.** Each fact has one source:

| Entry | Source | In the ledgers |
|---|---|---|
| Opening Day, All-Star Game, Postseason begins, Trade deadline (this season) | MLB seasons + config (unchanged) | yes |
| 40-man roster deadline · Rule 5 protection (Nov 17), Non-tender deadline · Nov 20 | config; the seed adds their notes | yes |
| Free agents can sign with any club (Nov 2) | seed | no |
| Rule 5 Draft (Dec 9), `postponed`, "Minor-league phase held (61 picks); major-league phase postponed" | seed | no |
| Lockout begins (Dec 2), "Major-league transactions frozen" | **the lockout record** (`lockout.since`); kept as history after it ends | no |
| Hall of Fame results (Jan 19, 2027) | **the Hall of Fame record** (`resultsAt`, Eastern date) | no |
| Pitchers & catchers report, `approximate` | **the off-season pitchers & catchers date**, only when set; setting or clearing it updates the calendar at once | no |
| Spring games begin (Feb 19), Opening Day (Mar 25, 2027) | MLB: next season's dates, with Opening Day = first date more than half the clubs play | no |

**Where I followed the ledgers rather than the spec's wording.**
- **The two existing November markers keep their ledger labels.** They stay "40-man roster deadline · Rule 5 protection" and "Non-tender deadline · Nov 20", not the spec's "Rule 5 protection deadline" / "Non-tender deadline". Changing the labels would change what the ledgers show, and the spec requires those unchanged. An admin can relabel either one with `PUT`.
- **In the preseason, next spring's Opening Day isn't added.** That season's own ledger marker already covers it. That marker uses MLB's `regularSeasonStartDate`, which for 2027 is Opening Night (Mar 24); it's existing behaviour, left unchanged.

**Admin** (`x-admin-key`; 401 without a key, 403 with a wrong one):
- **`PUT /api/league/calendar/:id`** adds or replaces an entry.
  - Body: `{ date, label, note?, status?, approximate?, showInLedger? }`; `showInLedger` defaults to false.
  - Validation: `note` ≤ 90 characters; `status` must be postponed or canceled; `id` is lowercase letters, digits and dashes.
  - Using a built-in id overrides it.
- **`DELETE /api/league/calendar/:id`** removes a stored entry; a built-in entry it overrode comes back. Unknown → 404.
- **Both return the fresh `LeagueStatusDto`.**
- **No live push:** calendar edits don't send `league:status` (it fires on phase, deadline-window or lockout changes only), so clients pick them up on their next load.

**Seed:** migration `CalendarSeed1797436800000` adds the four editorial entries to the `league.calendar` setting. It only adds missing entries, so re-running it, or running it after admin edits, changes nothing (tested).

**Tests:** 109 API tests pass, three runs in a row. The 8 new ones cover:
- the ledger regression;
- today's Key dates in full;
- Hall of Fame and pitchers & catchers following their records;
- the preseason Opening Day rule;
- upsert, override and delete;
- seed idempotence;
- admin auth and validation.
