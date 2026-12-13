# Handoff: Home Transactions section (frontend)

**Dec 12, 2026 · Rev 5** (rev 1 Dec 4 · revs 2–4 Dec 12). Built against the **deployed backend** (commit `32622fa`). Rev 5 pages the list: **up to 20 moves, always in whole days**, with **Show older**, opening on **Trades & signings**. It replaces rev 4 (never built). Rev 3 added that filter, id-matching for clubs, and initials for players without a photo.

## Before you start (prompt §0)
1. **Fix and publish the client package.** `@bitslinger21/scorebook-client` 1.0.55 doesn't compile (duplicate `Level.A` key) and isn't published. Backend/generator fix, then a new version.
2. **Set `ADMIN_KEY` in production** so the lockout can be ended through the admin endpoint (not needed by this frontend, needed before the lockout ends).

## What it builds
A Home section, second after In the news, listing major-league moves plus moves between the majors and the minors, from `GET /api/transactions`. It shows during the off-season/preseason and the trade-deadline window (from `GET /api/league/status` and the `league:status` socket event), and leads with a frozen notice while the lockout is on, which it is now (since Dec 2).

## Files
| File | Role |
|---|---|
| `PROMPT_home_transactions.md` | The spec |
| `holistic/home-accordion.jsx` | Design source: `TransactionsBody`, `TxDay`, `TxRow`, `TxClubs`, `TxChip`, `TxMarker`, `TxFrozen`, `txInvolves` |
| `Home - In Season.html` | Preview: Season → Off-season, open Transactions; the Lockout switch shows the frozen state |
| `holistic/home.jsx`, `bracket.jsx`, `shared.jsx`, `home-data.jsx`, `assets/` | Only so the preview runs |

## Most likely to go wrong
1. **Using the mock's sentences.** Real rows are MLB's own sentences with no deal terms; the mock's are invented.
2. **Assuming in-season on load.** Fetch league status first.
3. **An arrow on one-club moves.** MLB files elected free agency under `toTeam`, so one-club rows show one logo and no arrow.
4. **Waiting for a transactions socket event.** There isn't one; poll.
5. **Matching clubs by abbreviation.** The API and the app disagree (`SD` vs `SDP`); use the team id.
