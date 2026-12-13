# Unavailable players: team card, player status line, Following pills (frontend)

**Rev 1 · Dec 13, 2026.** Hand this to Claude Code in the **frontend** repo **after** `handoff_api_unavailable` (backend) is built; read its report first and follow the real data where it differs. **Frontend only.**

There's **no league-wide Injured section on Home** (decided): injuries and absences show where they matter. Design files: `holistic/shared.jsx` (`StatusPill`), `holistic/player.jsx` (`PlayerHero` status line), `holistic/home.jsx` (`RailRow`), `holistic/home-accordion.jsx` (`FOLLOW_STATUS_IN`, mock), `Team Page - Overview v2.html` (Unavailable card), `Player - Status states.html` (all player states).

---

## 1. Status pill (shared component)
One pill wherever a player's status appears. Sans, 700, letter-spacing .03em, radius 999; md 11.5px / padding `4px 9px`, sm 10.5px / `3px 7px`. Optional detail after `·` in weight 500.

| Status | Label | Ground | Border | Text |
|---|---|---|---|---|
| IL | `10-day IL` / `15-day IL` / `60-day IL` | `#fbf3df` | `#e6d3a1` | `#7a5c0e` |
| Day-to-day | `Day-to-day` | same gold | | |
| Away list | `Paternity list` / `Bereavement list` / `Restricted list` | `#e9edf5` | `#bcc8dd` | `#2c4a78` |
| Sent down | level name: `Triple-A`, `Double-A`… | transparent | `#b4ae9b` **dashed** | `#5c574f` |
| Club count | `{n} on IL` | gold | | |

## 2. Team page · "Unavailable" card (Overview)
Replaces the **Injuries** card (same slot, same card chrome; the header link `All transactions →` stays).
- Data: `GET /api/team/:teamId/injured-list`.
- **Group 1 · Injured list** (header `Injured list` / `Return`): 60-day, 15-day, 10-day, then day-to-day.
- **Group 2 · Away from the team** (header `Away from the team` / `Back by`, 14px above): paternity, bereavement, restricted. Hidden when empty.
- Row: 30×38 headshot (shared `Headshot`, photo or initials, club band) · name (13 / 600, links to player) + pill (sm) · meta `{pos} · {injury} · since {Mon D}` (11.5 `textMuted`; day-to-day: `{pos} · {injury} · not on the IL`; away lists: `{pos} · since {Mon D}`) · right column (11.5 / 600 `textFaint`):
  - IL: `expectedReturn` if present (e.g. `Out for season`), else `Eligible {Mon D}` from `eligibleOn`, or `Eligible now` once that date has passed.
  - Day-to-day: `—`.
  - Away: `eligibleOn` as `{Mon D}`; restricted: `Indefinite`.
- **Empty (both groups):** keep the card: `Everyone's available.` In the off-season: `No one is on the injured list — clubs clear it after the season.`
- Team header stat **On the IL** (Transactions tab, in season) is unchanged.

## 3. Player page · status line
- Data: `GET /api/player/:mlbId/status`.
- When not `active`: a line under the name row, gap 10, margin-top 10: **pill (md, with the injury as detail)** + sans 13 `textMuted` facts:
  - IL: `Since {Mon D} · eligible to return {Mon D}` (+ ` · out for the season` when `expectedReturn` says so; or `expected back {…}` when given).
  - Day-to-day: `Since {Mon D} · not on the injured list`.
  - Away: `Since {Mon D} · back by {Mon D}`; restricted: `Since {Mon D}`.
  - Minors: pill = level, detail = team name; facts `{Optioned|Outrighted|Assigned} {Mon D}`; add ` · still followed` only if the user follows him.
- Nothing when active. See `Player - Status states.html`.
- **Today box and "Watch live":** when he's on a list or in the minors, use their existing no-game state (he isn't playing). Day-to-day keeps the normal behaviour.

## 4. Home · Following rows
- Data: `GET /api/players/status?ids=…` for followed players; `?count=1` on each followed club's injured list (or the summary endpoint the backend report names).
- **Player row:** pill (sm) right after the name when not active; the first line of the row shows the facts instead of the usual first tile, e.g. `Right wrist · eligible Sep 24`, `Back by Sep 20`, `Optioned Sep 1 · Sugar Land`. The rest of the row is unchanged.
- **Club row:** `{n} on IL` pill (sm) after the name when n > 0 and it's in season.
- **You keep following a player who's sent down** (you can't add minor leaguers, but a followed big-leaguer stays): his row shows the level pill (`Triple-A`) and his minor-league line if the app has one.
- Off-season: no pills (the IL is cleared; away lists don't apply).

## 5. Not in scope
- A league-wide injury report.
- Major injuries as news: they arrive through In the news like any story (editorial), nothing new here.
- Push alerts for status changes (item #12).

## 6. Mock-only, do not port
- All injuries and away-list entries in the mocks are **invented** to show the states (Peña, Tucker, Dubón and the Astros' list). Photos are initials on the team card because the earlier mock photos were of the wrong players.
- `FOLLOW_STATUS_IN`, the `Player - Status states.html` page, and the mock's `todayState` override.

## Acceptance
- [ ] `StatusPill` matches §1 in all three places.
- [ ] Team card: two groups, order and right-column rules as §2; empty and off-season lines.
- [ ] Player status line per §3 for IL, day-to-day, each away list, minors; nothing when active; Today/Watch live fall back when he's out.
- [ ] Following: player pill and facts line, club IL count in season, followed player sent down keeps his row with the level.
