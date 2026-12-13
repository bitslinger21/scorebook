# Handoff: Unavailable players (frontend)

**Dec 13, 2026 · Rev 1 · Frontend only.** Hand **`PROMPT_unavailable.md`** to Claude Code in the frontend repo **after** `handoff_api_unavailable` (backend).

No league-wide Injured section. Instead, one status pill shown where it matters:
- **Team page:** the Injuries card becomes **Unavailable** — injured list (with eligible-to-return dates) and a new "Away from the team" group (paternity / bereavement / restricted).
- **Player page:** a status line under the name (IL, day-to-day, away list, or sent to the minors).
- **Home · Following:** a pill on followed players who are out, an IL count on followed clubs, and followed players who are sent down stay followed with their level.

## Files
- `PROMPT_unavailable.md`: the spec.
- `Team Page - Overview v2.html`, `Player - Status states.html`, `holistic/*.jsx`: the design.
