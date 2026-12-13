# Handoff: Backend — a player's career moves

**Dec 12, 2026 · Rev 1 · Backend only.** Hand **`PROMPT_api_player_moves.md`** to Claude Code in the backend repo. It's self-contained.

## What it builds
- **§0** Fixes and publishes the client package (the Dec 11 blocker), if not done yet.
- **§1** Checks MLB's per-player history against live data and saves fixtures.
- **§2** Fetches a player's whole career from MLB the first time his page asks, stores it, refreshes weekly.
- **§3** Two new move types for the minors path: `assignment` (promoted AA → AAA, etc.) and `draft` (amateur draft, Rule 5 picks); re-classifies stored rows.
- **§4** `GET /api/player/:mlbId/transactions`: the whole career, newest first, each row marked `scope: 'mlb' | 'minors'`, injury moves left out by default.

## Guarantees
Home's feed and the team endpoints return exactly what they return today; a regression test proves it.

## Next
The front-end handoff for Player → History → Moves follows once this is built and its report is back.
