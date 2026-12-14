# Backend: spring training camp roster

**Rev 1 · Dec 13, 2026.** Hand this to Claude Code in the **`baseball-realtime` backend** repo. Feeds the team page's new **Spring** tab. **Backend only.** Frontend: `handoff_team_spring`.

## §1 Verify (report findings)
1. MLB's roster endpoint: does `/api/v1/teams/{id}/roster?rosterType=nonRosterInvitees` (or the name MLB uses; list `/api/v1/rosterTypes`) return each club's **non-roster invitees** for the coming season, and from when (they're announced from January)? Fixtures for two clubs.
2. Does any roster type return the **whole camp** (40-man + invitees) in one call?
3. Spring schedule: `/api/v1/schedule?sportId=1&gameType=S&teamId=…&season=2027`: first and last spring games, opponent and venue. Confirm the spring site name/city (venue of home spring games).
4. Is there any **prospect ranking** in MLB's Stats API? (Expected: no. If not, the `Top-30 prospect` tag is dropped; don't scrape.)

## §2 `GET /api/team/:teamId/camp?season=2027`
```ts
type CampDto = {
  season: number;
  site: { name: string; city: string } | null;        // spring home venue
  counts: { inCamp: number; invitees: number; fortyMan: number; fortyManOpen: number };
  groups: Array<{ key: 'P' | 'C' | 'IF' | 'OF'; label: 'Pitchers' | 'Catchers' | 'Infielders' | 'Outfielders';
                  players: CampPlayer[] }>;               // 40-man first (by number), then invitees (by name)
  dates: Array<{ date: string; label: string; approximate: boolean }>;  // report dates (admin, approximate), first/last spring game, Opening Day
  battles: Array<{ id: string; title: string; candidates: Array<{ mlbId: number | null; name: string }> }>;  // editorial, §3
};
type CampPlayer = { mlbId: number; name: string; pos: string; number: string | null; invitee: boolean; prospectRank: number | null };
```
- Groups: P = all pitchers (incl. two-way players listed once, as pitchers if MLB lists them so), C, IF (1B/2B/3B/SS/INF/UT), OF (LF/CF/RF/OF/DH).
- **Available** once a club has invitees or from Jan 1, whichever is first; through Opening Day. Before/after: `404`.
- Cache 1 h; refresh daily in Jan–Mar.
- **Lockout:** unchanged data; the frontend explains who can report (league status already says a lockout is active).

## §3 Editorial (x-admin-key)
```
PUT    /api/team/:teamId/camp/battles/:id   { title, candidates: [{ mlbId?, name }] }   (≤ 4 battles per club, ≤ 4 candidates)
DELETE /api/team/:teamId/camp/battles/:id
PUT    /api/team/:teamId/camp/report-dates  { pitchersCatchers?: date, fullSquad?: date }   (shown as approximate)
```

## §4 Tests & report
Grouping, ordering, counts (`fortyManOpen = 40 − fortyMan`), availability window, editorial auth/validation. Report §1 findings and the published client version.

## Definition of done
- [ ] `GET /api/team/:teamId/camp` live, cached, documented; editorial endpoints live.
- [ ] Tests pass; client regenerated and published; report written.
