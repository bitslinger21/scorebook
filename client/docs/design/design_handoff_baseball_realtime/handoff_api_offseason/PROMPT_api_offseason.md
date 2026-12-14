# Backend: off-season data for Home (awards, Hall of Fame, spring dates, labor updates)

**Rev 2 · Dec 13, 2026** (rev 1 earlier today, already built). **Rev 2 adds §6 only: the off-season key-dates calendar.** If rev 1 is built, do §6 alone.

Hand this to Claude Code in the **`baseball-realtime` backend** repo. It adds one read endpoint that feeds Home's new **Off-season** section, plus two small admin endpoints for the parts MLB's API doesn't cover. **Backend only.** The frontend follows in `handoff_home_offseason`.

Builds on the deployed league-status work (`GET /api/league/status`, `PUT /api/league/lockout`, the `x-admin-key` header).

---

## §0 Prerequisites
- **`ADMIN_KEY` must be set in production.** The two admin endpoints below use it, like the lockout endpoint. If it's still unset, stop and report it.
- Client package: regenerate and publish after this work (§5).

## §1 Verify against live data (report findings)
Using the existing MLB client:
1. **Awards:** `/api/v1/awards/{awardId}/recipients?season=2026`. Find the award ids for: AL/NL **MVP**, **Cy Young**, **Rookie of the Year**, **Manager of the Year**, and the new BBWAA **Reliever of the Year** (first given in 2026). List the ids, and say whether each returns the 2026 winner with player id and team. Expected 2026 winners (to check against):
   - MVP: Yordan Alvarez (HOU) · Pete Crow-Armstrong (CHC)
   - Cy Young: Cam Schlittler (NYY) · Jacob Misiorowski (MIL)
   - Rookie: Kevin McGonigle (DET) · Sal Stewart (CIN)
   - Reliever: Louis Varland (TOR) · Mason Miller (SD)
   - Manager: Will Venable (CWS) · Pat Murphy (MIL)
   If Reliever of the Year isn't in MLB's awards API, say so: the frontend will drop that row rather than invent it.
2. **Unanimous:** does the API carry vote totals or first-place votes? If not, `unanimous` is `null` (the editorial override in §3 can set it).
3. **Season dates:** `/api/v1/seasons/2027?sportId=1`. Confirm the spring-training start (**Feb 19, 2027**), Opening Night (**Mar 24**) and Opening Day (**Mar 25**) fields. Pitchers-and-catchers report dates are set per club and not in the API: confirm, and don't invent one.

If anything below doesn't match the data, follow the data and say so.

## §2 `GET /api/league/offseason`
One payload for the whole section. Public, cached **15 min** (labor updates clear the cache on write).

```ts
type OffseasonDto = {
  phase: Phase;                       // from league status, echoed
  awards: {
    season: number;                   // the season just played
    rows: Array<{
      award: 'mvp' | 'cyYoung' | 'rookie' | 'reliever' | 'manager';
      label: string;                  // 'MVP', 'Cy Young', 'Rookie of the Year', 'Reliever of the Year', 'Manager of the Year'
      al: Winner | null; nl: Winner | null;   // null until announced
      unanimous: boolean | null;       // true only when BOTH winners were unanimous
    }>;
  } | null;                           // null until the first winner is announced
  hallOfFame: HallOfFameDto | null;   // from §3; null when nothing is set
  spring: {
    milestones: Array<{ date: string; key: 'pitchersCatchers' | 'springGames' | 'openingNight' | 'openingDay';
                        label: string; approximate: boolean }>;
  } | null;
  labor: {
    since: string | null;             // = lockout.since when a lockout is active, else null
    updates: Array<{ date: string; text: string; sourceUrl: string | null }>;  // newest first, max 5
    previousLockoutDays: 99;          // the 2021–22 lockout, constant, for context
  };
};
type Winner = { name: string; mlbId: number | null; teamId: number | null };   // managers: mlbId of the person if MLB has one
```

- **Awards** from MLB (§1); only the five awards above, in that order. Refresh daily during Nov–Dec, weekly otherwise.
- **Spring** milestones from the seasons endpoint. `pitchersCatchers` is included only if an admin sets it (§3) and is then `approximate: true` with label `Pitchers & catchers report`.
- **Labor** `since` mirrors league status; `updates` come from §3.

## §3 Admin endpoints (editorial; `x-admin-key`)
MLB's API has no Hall of Fame vote or labor news. Two small editorial records, stored in the database:

```ts
// PUT /api/league/offseason/hall-of-fame   (replace)    DELETE … (clear)
type HallOfFameDto = {
  classYear: number;                  // 2027
  resultsAt: string;                  // ISO datetime, e.g. '2027-01-19T23:00:00Z' (6 PM ET)
  inductionDate: string;              // '2027-07-25'
  onBallot: number; newcomers: number;   // 27, 14
  watch: Array<{ name: string; note: string }>;            // e.g. { 'Chase Utley', '59.1% last year · 4th year' }
  elected: Array<{ name: string; percent: number }> | null; // set after the announcement
};

// POST /api/league/offseason/labor-updates      { date, text, sourceUrl? } → adds one
// DELETE /api/league/offseason/labor-updates/:id
// PUT /api/league/offseason/pitchers-catchers   { date } | DELETE  (approximate league-wide date, e.g. '2027-02-09')
// PUT /api/league/offseason/awards/:award/unanimous  { value: boolean }   (override when MLB lacks vote totals)
```

- Validate lengths (labor `text` ≤ 140 chars), dates, and that `watch` has ≤ 6 entries.
- Seed for the first deploy (so Home isn't empty on day one; all public, as of Dec 13, 2026):
  - Hall of Fame: class 2027, results **Jan 19, 2027, 6 PM ET**, induction **Jul 25**, **27** on the ballot, **14** newcomers; watch: Buster Posey (1st year), Jon Lester (1st year), Chase Utley (59.1% last year · 4th year), Andy Pettitte (9th of 10 years).
  - Labor updates: Dec 2 "Owners lock out the players; all major-league transactions frozen" · Dec 10 "First bargaining session since the lockout began, in New York; no movement on a salary cap" · Dec 10 "Union rejects a proposal for a shorter season with expanded playoffs".
  - Unanimous: MVP true, Cy Young true (both MVPs and both Cy Youngs were unanimous in 2026), if §1 finds no vote data.
  - Pitchers & catchers: leave unset (clubs haven't announced).

## §4 Tests
Fixtures from §1, no live calls. Awards mapping incl. a missing award → row with nulls; spring milestones from the seasons fixture; admin auth (401 without key); validation; cache cleared on labor write; `labor.since` null when no lockout.

## §5 Report back
§1 findings (award ids, whether Reliever of the Year and vote totals exist, season-date fields), the final payload for today, and the published client version.

## Definition of done
- [ ] `ADMIN_KEY` confirmed set.
- [ ] `GET /api/league/offseason` live, cached, documented.
- [ ] Admin endpoints live and seeded.
- [ ] Tests pass; client package regenerated and published; §5 report written.
- [ ] (rev 2) Calendar entries extended, admin upsert live, seed applied, ledger unchanged.

## §6 (rev 2) Key-dates calendar
Home's Off-season section gets a **Key dates** card. Its source is the **existing** `LeagueStatusDto.calendar` (the list that already puts trade-deadline and non-tender markers into the Transactions ledger), extended:

```ts
type CalendarEntry = {
  id: string;
  date: string;                 // YYYY-MM-DD
  label: string;                // 'Rule 5 Draft'
  note: string | null;          // one line, ≤ 90 chars
  status: 'postponed' | 'canceled' | null;
  approximate: boolean;         // e.g. pitchers & catchers (varies by club)
  showInLedger: boolean;        // true for the markers the Transactions ledger already draws
};
// PUT /api/league/calendar/:id   (x-admin-key) upsert · DELETE /api/league/calendar/:id
```
- Keep existing entries and the ledger's behaviour unchanged (existing entries get `showInLedger: true`, `note: null`, `status: null`, `approximate: false`).
- **Seed** (all real, 2026–27; add if missing):
  - Nov 2 · `Free agents can sign with any club`
  - Nov 17 · `Rule 5 protection deadline` · note `Last day to add prospects to the 40-man roster`
  - Nov 20 · `Non-tender deadline` · note `Unsigned players not offered a contract become free agents` (exists; add the note)
  - Dec 2 · `Lockout begins` · note `Major-league transactions frozen` (only while the lockout record exists; remove or keep as history after it ends: keep)
  - Dec 9 · `Rule 5 Draft` · note `Minor-league phase held (61 picks); major-league phase postponed` · status `postponed` · `showInLedger: false` (its only rows are minor-league picks, which the ledger excludes)
  - Jan 19, 2027 · `Hall of Fame results`
  - Feb 9, 2027 · `Pitchers & catchers report` · approximate · only if §3's pitchers-and-catchers date is set (keep them in sync: one source)
  - Feb 19 · `Spring games begin`; Mar 25 · `Opening Day` (from the seasons endpoint, §1.3)
- If the major-league Rule 5 phase is rescheduled or canceled after the lockout, an admin updates that entry's `status`/`note`; no code change.
- Tests: ledger output unchanged for existing entries (regression); upsert/delete auth; seed idempotent.
