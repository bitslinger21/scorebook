# Handoff: Player page · History → Moves (frontend)

**Dec 13, 2026 · Rev 1 · Frontend only.** Hand **`PROMPT_player_moves.md`** to Claude Code in the frontend repo. It's self-contained.

**Build the backend first:** `handoff_api_player_moves` (the player's career moves endpoint). This front end depends on it.

## What it builds
- A fifth History view, **Moves**, with an All moves / Major league switch.
- **Career path:** the minor-league climb (first year at each level), then each big-league club with its years, the current club highlighted; a Free agent step when he's unsigned.
- **Career moves:** every move newest first, grouped by year; club logos or level badges, MLB's sentence with the key phrase bold, tags (Trade, Signing, Roster, Draft, dashed Minors).
- Career's "Milestones & transactions" card renamed **Milestones**.

## Files
- `PROMPT_player_moves.md`: the spec.
- `Player - History Moves.html`: opens the player page on this view (sample data; the switch at the top flips to a fictional journeyman).
- `holistic/player.jsx`: the design's code (`MovesView`, `mvPath`).
- `holistic/shared.jsx`: shared design components the page needs.
