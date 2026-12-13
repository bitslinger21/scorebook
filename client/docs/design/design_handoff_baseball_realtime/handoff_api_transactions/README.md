# Handoff: Backend — transactions feed + league status

**Dec 4, 2026 · Rev 2 · Backend only.** Hand **`PROMPT_api_transactions.md`** to Claude Code in the `baseball-realtime` backend repo. It's self-contained: it explores the repo, verifies the MLB data, builds, tests, regenerates the client package and reports back.

## What it builds
| PR | What |
|---|---|
| 1 · §2 | Ingest league-wide transactions from the MLB Stats API into a new `transactions` table, backfilled from Feb 1, 2026, refreshed on a schedule |
| 2 · §3 | Classify every move: Trade / Signing / Roster / Majors ⇄ minors / Injury, parent club + level, and whether it touches the majors |
| 3 · §4 | `GET /transactions` (league), `GET /team/:id/transactions`, `GET /team/:id/injured-list` |
| 4 · §5 | `GET /league/status`: season phase, key dates, trade-deadline window, **lockout flag (seeded: active since Dec 2)**, calendar; `league:status` socket event |

Before any of it: **§0 explore the repo** and **§1 check the live MLB data**, with findings reported.

## What it unblocks
The Home Transactions section (next handoff), the team page's Transactions tab and Injuries card, and the Home "What's hot" trade/IL items. League status also lets Home decide in-season vs off-season from the server, which removes the wrong-season flash on load.

## Rev 2 vs rev 1
Rewritten to run unattended in Claude Code: a repo-exploration step, exact table/job/endpoint requirements, concrete test cases, a client-package step, a report-back list and a definition of done. The API shapes are unchanged.
