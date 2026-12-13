# Backend: player availability (injured list, away lists, sent down)

**Rev 1 · Dec 13, 2026.** Hand this to Claude Code in the **`baseball-realtime` backend** repo. Extends the deployed injured-list work so the app can show **why a player is off the active roster**, on the team page, the player page and Home's Following rows. **Backend only.** Frontend: `handoff_unavailable`.

Builds on `GET /api/team/:teamId/injured-list` (`InjuredListEntryDto`) and the transactions ingest.

---

## §1 Verify (report findings)
1. Which MLB transaction type codes and roster `status` codes mark the **paternity**, **bereavement** and **restricted** lists, and their activations. Today these rows are stored with `type: null` (unserved).
2. Does MLB's roster endpoint give a status per player (e.g. `D10`, `D15`, `D60`, `PL`, `BRV`, `RST`, `MIN`)? If so, prefer it as the source of truth for "where is he now", and use transactions only for dates and injury text.
3. Is there any **expected return** in MLB's data? (If not, `expectedReturn` stays null unless set editorially; never guessed.)
4. Day-to-day: where does it come from today? If it's not in MLB's data, say so (the frontend will only show it when present).

## §2 Extend `InjuredListEntryDto` → `UnavailableEntryDto`
Keep the endpoint path; add fields (backwards compatible):

```ts
type UnavailableEntryDto = {
  player: { mlbId: number; name: string; pos: string | null; number: string | null };
  list: '10-day' | '15-day' | '60-day' | 'day-to-day' | 'paternity' | 'bereavement' | 'restricted';
  ilType: InjuredListEntryDto['ilType'] | null;   // unchanged for IL rows; null for away lists (compat)
  since: string;                     // ISO date the list applies from (retroactive date when given)
  injury: string | null;             // IL / day-to-day only
  expectedReturn: string | null;     // editorial/club-given only; never computed
  eligibleOn: string | null;         // computed: IL → since + 10/15/60 days; paternity → since + 3; bereavement → since + 7; restricted/day-to-day → null
};
// GET /api/team/:teamId/injured-list → { items: UnavailableEntryDto[] }
//   order: 60-day, 15-day, 10-day, day-to-day, then paternity, bereavement, restricted; within a group by since (oldest first)
```
- Classify the three away lists in the ingest (placement and activation), so a player drops off when activated. They stay **out** of the transactions feeds (Home and team Transactions exclude them); they're used only here.
- `eligibleOn` is the **earliest** date he may come off the list; label it that way in docs.

## §3 Player status
```ts
type PlayerStatusDto =
  | { kind: 'active' }
  | { kind: 'unavailable'; entry: UnavailableEntryDto }
  | { kind: 'minors'; level: 'AAA' | 'AA' | 'A+' | 'A' | 'ROK'; teamName: string; since: string; how: 'optioned' | 'outrighted' | 'assigned' };
// GET /api/player/:mlbId/status            → PlayerStatusDto
// GET /api/players/status?ids=1,2,3 (≤ 50)  → { [mlbId]: PlayerStatusDto }   (for Home's Following rows)
```
- `minors` = a player who has played in the majors and is now on a minor-league roster (optioned, outrighted or assigned), so a followed big-leaguer stays followed and shows his level. The app only asks about players it lets you follow (major leaguers), so prospects never come up.
- Cache 60 s in season, 5 min otherwise (same rule as the transactions endpoints); clear on a relevant ingest.

## §4 League-wide count (for Following team rows)
`GET /api/team/:teamId/injured-list` already gives the count. Add `?count=1` → `{ il: number; away: number }` to avoid sending the full list when only the pill is needed. (Or include counts in `/api/teams/summary` if that exists; say which.)

## §5 Tests & report
Fixtures for each list type (placed and activated), retroactive dates, `eligibleOn` math (10/15/60, paternity 3, bereavement 7), a sent-down player, batch status. Report §1 findings and the published client version.

## Definition of done
- [ ] Away lists classified; entries carry `list`, `eligibleOn`; order as §2.
- [ ] `GET /api/player/:mlbId/status` and the batch endpoint live and cached.
- [ ] Count option live.
- [ ] Transactions feeds unchanged (regression test).
- [ ] Client regenerated and published; report written.
