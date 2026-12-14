# Handoff: Backend — off-season data for Home

**Dec 13, 2026 · Rev 2 · Backend only.** Rev 2 adds §6, the key-dates calendar (extends league status `calendar`, admin upsert, seeded with the real 2026–27 dates). If rev 1 is built, do §6 only. Hand **`PROMPT_api_offseason.md`** to Claude Code in the backend repo. Build this **before** `handoff_home_offseason` (frontend).

Adds `GET /api/league/offseason`: the 2026 award winners (from MLB), spring-training and Opening Day dates (from MLB), and two editorial records MLB's API doesn't have — the Hall of Fame vote and labor-talk updates — set through admin endpoints (needs `ADMIN_KEY`). Seeds today's real facts so Home isn't empty on day one.
