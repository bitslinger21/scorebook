# Player page: History → Moves (frontend)

**Rev 1 · Dec 13, 2026.** Hand this to Claude Code in the **frontend** repo. It adds a **Moves** view to the player page's History tab: the player's whole career of transactions, with a **career path** strip on top. **Frontend only.**

**Depends on the backend handoff `handoff_api_player_moves`** (`GET /api/player/:mlbId/transactions`, new move types `assignment` and `draft`, `scope` on each row). **Don't start until that's deployed and its client package is published.** Read its report first: anything it found in the real data (how far back histories go, null-heavy old rows, odd affiliate names) overrides this spec; say where you followed the data instead.

Design: `Player - History Moves.html` (opens the player page on this view) and `holistic/player.jsx` (`MovesView`, `mvPath`, `HistoryTab`). The design's moves are **sample data** (§9).

---

## 1. Where it sits
- **History tab**, fifth option in its switch: **Game log · Career · vs Team · Postseason · Moves**.
- Right side of the switch row, only on Moves: segmented **All moves · Major league** (sm).
- The Career view's card **"Milestones & transactions"** becomes **"Milestones"**, subtitle `Career timeline · every transaction is under Moves`. Moves is now the only place transactions are listed on the player page.

## 2. Data
- **`GET /api/player/:mlbId/transactions`** (default types: everything except `injury`) → `{ player, items, fetchedAt }`. The whole career, **newest first, no pagination**.
- Each item is a `TransactionDto` plus `scope: 'mlb' | 'minors'`; `type` is `trade | signing | roster | updown | draft | assignment`.
- **The first request for a player can take ~1–2 s** (the backend fetches his career from MLB on first use); show the loading state (§7) rather than an empty one. A **503** on that first fetch is the error state.
- **Debut date** comes from the player's existing bio data (`mlbDebutDate`, already shown in the hero as "Debut"). **Not** from the moves: being added to the 40-man roster isn't a debut.
- Club names and logos: match clubs by **MLB team id**, never by abbreviation (the API sends `SD`, the app uses `SDP`). Affiliates aren't in the app's team list: use the `level` and the team's name from the payload (if the backend's report shows affiliate names aren't in the payload, say so and show the level only).
- Fetch when Moves is first opened; cache for the session (the backend caches 10 min and refreshes a career weekly).

## 3. Career path (card, top)
A row of steps, **built from the moves plus the debut date**:

1. **The climb:** one step per minor-league level the player was **assigned** to before his debut (`type === 'assignment'`, `date < debut`), in level order **Rookie → Single-A → High-A → Double-A → Triple-A**, each showing the **first year** at that level. Levels he skipped don't appear.
2. **Big-league clubs:** walking the moves oldest first, start a new step each time `toTeam.level === 'MLB'` names a **different** club than the current step (trade, signing, waiver claim, selection, recall, draft all count).
   - **Elected free agency never starts a step**: MLB files the club the player **left** as `toTeam`. Identify it by "elected free agency" in `description` (also its `emphasis`).
   - **Season of a move:** a move in **November or December counts toward the next season** (a December trade starts the new club the following year).
   - A step's first year = the later of the move's season and the debut year (so a pre-debut 40-man add doesn't start the club early).
   - A step runs until the season before the next step starts. The **last club is open-ended** (`2024–`) and is the current club.
   - If the player's **latest move is elected free agency**, close the last club at the season before that move's season and add a final **Free agent** step (year = that season).
3. **No debut yet** (a prospect): only the climb; title `Path to the majors`. With a debut: `Career path`.
4. **Trips back to the minors after the debut** (options, outrights, rehab) are **not** steps; they're in the list.

Card:
- Title as above; subtitle `Drafted by {club city} · {year}` from the `draft` row whose description says "drafted" (club city = full name minus the nickname, e.g. `Tampa Bay`). No draft row (international or undrafted signing): `Levels and clubs`.
- Steps share the row equally (`flex: 1`), joined by an 18px `borderStrong` 2px line; radius `md`, padding `10px 12px`.
  - **Level step:** `surfaceAlt` ground, `border`; eyebrow = level name (`Single-A`, `High-A`, `Double-A`, `Triple-A`, `Rookie`).
  - **Club step:** `surface` ground, `border`; 16px `TeamDot` + eyebrow = club short name (`Rays`).
  - **Free agent step:** eyebrow `Free agent`.
  - Year line: mono 18 / 700, tabular: `2018` · `2016–18` · `2019` · `2024–`.
  - **The current step** (open-ended club, or Free agent): `accentSoft` ground, `accent` 33% border, year in `accent`.
- Many clubs: on narrow screens let the row scroll horizontally rather than wrap; never truncate years (club names may ellipsis).

## 4. Career moves (card)
- Title `Career moves`; subtitle `{n} moves · newest first`, plus ` · major-league moves only` under that filter. Singular `1 move`.
- **Grouped by calendar year** of `date`: an 84px year column (mono 15 / 700, padding `14px 0 14px 18px`), rows to its right; `1px border` between years and between rows.
- **Row:** grid `62px · 108px · 1fr · auto`, gap 14, padding `11px 18px 11px 0`, centred.
  1. **Date:** `Mon D`, mono 12 `textMuted`.
  2. **Clubs:** each side is a **20px `TeamDot`** for an MLB club, or a **level badge** for an affiliate (mono 10 / 700 `textMuted`, `surfaceAlt`, 1px `border`, radius 4, min-width 30, height 20; text `AAA`, `AA`, `A+`, `A`, `ROK`). Tooltip = the club's full name. Two different sides: `from → to` with a mono 12 `→` in `textMuted`. One side: just that one.
  3. **`description` verbatim**, sans 14 (13 for `scope: 'minors'`), line-height 1.45, `textMuted`, with the **first occurrence of `emphasis`** in 600 `text`. Never rewrite it.
  4. **Tag:** 10.5 / 700 uppercase, letter-spacing .05em, padding `3px 10px`, radius 999:

| `type` | Label | Ground | Border | Text |
|---|---|---|---|---|
| `trade` | Trade | `#e9edf5` | `#bcc8dd` | `#2c4a78` |
| `signing` | Signing | `#eaf1e6` | `#c0d3b6` | `#3f6b34` |
| `roster`, `updown` | Roster | `#efeae0` | `#cfc8b4` | `#5c574f` |
| `draft` | Draft | `#fbe9dd` | `#e9b9a3` | `#9a3818` |
| `assignment` | Minors | transparent | `#cfc8b4` **dashed** | `#6f685f` |

- **Major league** filter: only `scope === 'mlb'` rows. The career path doesn't change with the filter (it's built from all moves).
- Under the card: `Injured-list moves aren't shown here.` (sans 12 `textFaint`). Injuries get their own design later.
- No paging: even long careers are a few hundred rows. If a career passes **150 rows**, show the newest 150 and a `Show all {n}` link (sans 13 / 700 `accent`) under the card.

## 5. Same-day duplicates
The backend collapses MLB's duplicate same-day rows on this endpoint. Don't de-duplicate again in the frontend.

## 6. Old history
Very old rows can be thin (no affiliate level, no `emphasis`). Rules: no `emphasis` → plain sentence; a side with `level: null` → the club's `TeamDot` if it's an MLB id, otherwise nothing; never invent a level or a club.

## 7. Empty, loading, error
- **Loading:** the career path card with three pale placeholder steps, then `Loading moves…` (sans 13 `textMuted`) in the list card.
- **No moves on record:** list card body `No moves on record.`; the path card shows what the debut alone gives (a single club step from the hero's current club, if debuted), otherwise is hidden.
- **Major league filter with none:** `No major-league moves yet.`
- **Failed (incl. 503):** `Couldn't load this player's moves.` with a `Try again` link.

## 8. Not in scope
- Injured-list moves (and the restricted / bereavement / paternity lists): a separate injuries design.
- Any change to the other History views beyond the Milestones rename.
- The team page and Home Transactions (separate handoffs).

## 9. Mock-only, do not port
- **All moves in the design are sample data.** Peña's are real in outline (2018 draft by Houston, up through the minors, 2022 debut) but dates, affiliates and sentences are placeholders. **Cal Rutledge is a fictional player** (and so are the players in his trades), there to show a multi-club career path.
- The **Mock · sample career** switch (Jeremy Peña / Cal Rutledge) and the standalone page `Player - History Moves.html`.
- The fake affiliate ids in `player.jsx` (`MV_TEAM(...)`).
- History's switches are hidden native radios with one `change` listener: a design-canvas workaround. Use the app's normal segmented control.

## Acceptance
- [ ] Moves is the fifth History view; All moves / Major league switch beside it; Career's card renamed Milestones.
- [ ] Data from `GET /api/player/:mlbId/transactions`; debut from the bio; loading shown for a slow first fetch; 503 → error state.
- [ ] Career path follows §3. Checks:
  - Peña-like (drafted, minors, debut, one club): `Single-A 2018 → High-A 2019 → Triple-A 2021 → Astros 2022–`.
  - Journeyman (Rays debut 2016, traded to SD Dec 2018, elected FA Nov 2019, signed with CHC Jan 2020, optioned and recalled 2023, traded to HOU Dec 2023): `… Rays 2016–18 → Padres 2019 → Cubs 2020–23 → Astros 2024–`; the 2023 option adds no step.
  - Latest move is elected free agency → last club closes, `Free agent` step follows and is highlighted.
  - No debut → title `Path to the majors`, levels only.
- [ ] List grouped by year, newest first; clubs as logos or level badges; sentence verbatim with emphasis; tags per §4; minors rows quieter; Major league filter keeps only `scope: 'mlb'`.
- [ ] Old thin rows render without invented data; empty / error states per §7.
