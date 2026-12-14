# Handoff: Home · Off-season section (frontend)

**Dec 13, 2026 · Rev 2 · Frontend only.** Rev 2 adds a fifth card, **Key dates** (the off-season calendar: Rule 5 protection, non-tender, lockout, Rule 5 Draft — postponed — Hall of Fame, spring, Opening Day). If rev 1 is built, do §3e only. Hand **`PROMPT_home_offseason.md`** to Claude Code in the frontend repo **after** `handoff_api_offseason` (backend) is built.

Adds an **Off-season** section under In the news, World Series → Opening Day, with four cards: **Labor talks** (while locked out), **Awards** (2026 winners, AL/NL), **Hall of Fame** (countdown, then results), **Spring training** (countdown to the next date). The closed header summarises it: `Lockout day 12 · Hall of Fame results in 37 days · Spring games begin in 68 days`.

## Files
- `PROMPT_home_offseason.md`: the spec.
- `holistic/home-accordion.jsx`: the design's code.
