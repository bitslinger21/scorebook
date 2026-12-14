# Report: spring training camp roster (`handoff_api_spring` rev 1)

Dec 14, 2026. Client package **`@bitslinger21/scorebook-client` 1.0.65**: `TeamsApi.campGet(teamId, season?)`, plus the admin calls.

## What the frontend should know first
1. **Drop the `Top-30 prospect` tag.** MLB's Stats API has no prospect rankings. `draft/prospects` is the amateur draft pool, and the `prospectRank` / `prospects` hydrations return nothing. `prospectRank` is always `null`. Nothing is scraped.
2. **The camp opens early for some clubs.** It's available from Jan 1, or from the club's first invitee if that's earlier. Today (Dec 14), Toronto's 2027 camp is already open (4 invitees), while most clubs answer **404** until Jan 1.
3. **Report dates are editorial.** Pitchers & catchers and full squad are set per club by an admin and marked `approximate`. Without them, `dates` holds the first and final spring games and Opening Day only.

## §1 Findings (live MLB data)
1. **Non-roster invitees:** MLB's roster type is `nonRosterInvitees`, its status code `NRI`. It's unreliable on its own:
   - **Filled for the coming spring:** `season=2027` already lists Toronto's 4, while Houston and the Yankees have none yet.
   - **Filled for 2025,** but capped at exactly **15** for each club checked.
   - **Empty for 2026** for every club, for any date or season parameter.
   
   MLB's own moves are more complete: in 2025 the Astros "invited non-roster … to spring training" 20 players, against 15 on the roster list.
   
   **So invitees = the roster list ∪ the stored invitation moves** for this camp (from Oct 1 of the year before), minus anyone since gone from the club: released, traded or claimed away, or elected free agency. Anyone added to the 40-man appears there instead.
   
   The stored history starts Feb 1, 2026, so January 2026 invitations are missing. From now on the ingest stores them as they're posted.
2. **No roster type returns the whole camp:** `fullRoster` is the whole organisation (about 270 players), and `depthChart` is 40 players. The camp is the 40-man plus the invitees.
3. **Spring schedule** (`gameType=S&teamId=…&season=2027`):
   - Houston plays 30 games, Feb 19 – Mar 21; Toronto 32, Feb 19 – Mar 22.
   - **The spring site** is `teams/{id}?hydrate=springVenue`, giving name, city and state. Houston's is CACTI Park of the Palm Beaches, West Palm Beach, FL; Toronto's is TD Ballpark, Dunedin, FL. It matches the venue of their home spring games.
4. **Prospect rankings:** none (point 1 above).

**Fixtures:** the 2025 invitee lists for Houston and the Dodgers, and Toronto's 40-man, 2027 invitees, spring venue and 2027 spring schedule.

## §2 `GET /api/team/:teamId/camp?season=`
- **Season:** defaults to the coming spring (next season in the off-season, this one in the preseason).
- **Groups:** P (incl. two-way players), C, IF (1B / 2B / 3B / SS / INF / UT), OF (LF / CF / RF / OF / DH). All four are always present. The 40-man comes first by number, then invitees by name.
- **Counts:**
  - `fortyMan` = the 40-man minus the 60-day IL;
  - `fortyManOpen = 40 − fortyMan`;
  - `inCamp` = the 40-man plus the invitees.
- **Dates:** report dates (editorial, `approximate`), the first and final spring game, and Opening Day (from the league calendar, Mar 25, 2027), oldest first.
- **Window:** available from Jan 1 or the club's first invitee, through Opening Day; otherwise **404**.
- **Caching:** 1 h per club and season, cleared by admin writes.
- **Lockout:** the data is unchanged.

**Live example (local, Dec 14), Toronto 2027:**
- 44 in camp: the 40-man (40, none open) plus 4 invitees.
- 25 pitchers, 2 catchers, 7 infielders and 10 outfielders.
- TD Ballpark, Dunedin, FL.
- Spring games Feb 19 – Mar 21, Opening Day Mar 25.
- 0.19 s.

## §3 Editorial (`x-admin-key`)
Auth: 401 without a key, 403 with a wrong one.

| Method | Path | Rules |
|---|---|---|
| PUT | `/api/team/:teamId/camp/battles/:id` | `{ title, candidates: [{ mlbId?, name }] }`; ≤ 4 battles per club (a new 5th is a 400; replacing one is fine), 1–4 candidates; `id` is lowercase letters, digits and dashes |
| DELETE | `/api/team/:teamId/camp/battles/:id` | unknown → 404 |
| PUT | `/api/team/:teamId/camp/report-dates` | `{ pitchersCatchers?, fullSquad? }`, YYYY-MM-DD; shown as approximate |

- **Optional `?season=`:** each route takes one, defaulting to the coming spring.
- **Storage:** one app setting per club and season (`camp.{teamId}.{season}`), so no migration.

## §4 Tests
119 API tests pass, three runs in a row. The 10 new ones cover:
- **Positions and ordering:** the position groups, 40-man by number then invitees by name, and both clubs' 2025 invitee lists grouping cleanly.
- **Counts and the window:** the counts and `fortyManOpen`, and the availability window at its edges.
- **Invitees from the moves:**
  - this camp only, from Oct 1;
  - a player since released or traded drops off;
  - one added to the 40-man moves there.
- **The endpoint (Toronto):** site, counts, groups and dates; 404 outside the window.
- **Editorial:**
  - the battle limit;
  - replace and delete;
  - report dates appearing as approximate;
  - writes clearing the cache;
  - validation.
