# Home: Off-season section (frontend)

**Rev 2 · Dec 13, 2026** (rev 1 earlier today, already built). **Rev 2 adds one card, Key dates (§3e).** If rev 1 is built, do §3e and the order change in §2 only. Needs `handoff_api_offseason` rev 2 (§6).

Hand this to Claude Code in the **frontend** repo. Adds an **Off-season** section to Home with four cards: Labor talks, Awards, Hall of Fame, Spring training. **Frontend only.**

**Depends on `handoff_api_offseason`** (`GET /api/league/offseason`). Build that first and read its report: if Reliever of the Year or vote totals aren't available, follow the report (drop the row / the Unanimous tag), never invent them.

Design: `holistic/home-accordion.jsx` (`OffSeasonBody`, `OffLabor`, `OffAwards`, `OffHof`, `OffSpring`, `offSummary`). Open **Home - In Season** in the design, set Season → Off-season, then Lockout → Yes/No.

---

## 1. Where and when
- An accordion section labelled **Off-season**, directly **under In the news**, above Transactions. Same section component and rules as the others (closed on load; only In the news opens by default).
- Shown while league status `phase` is `offseason` or `preseason` (World Series → Opening Day). Hidden in season.
- **Closed summary** (always visible): up to three parts, joined ` · `:
  1. `Lockout day {n}` when a lockout is active, else `{season} awards` when awards exist;
  2. `Hall of Fame results in {n} days` before the results; `Hall of Fame: {k} elected` after; omitted when there's no Hall of Fame record;
  3. `{next milestone label} in {n} days` (the next non-approximate spring milestone).
  e.g. `Lockout day 12 · Hall of Fame results in 37 days · Spring games begin in 68 days`.
- Day counts use the user's local date. **Lockout day** = days since `labor.since`, counting that day as day 1 (Dec 2 → Dec 13 is day 12).

## 2. Layout
- Grid `repeat(auto-fit, minmax(360px, 1fr))`, gap 16, `align-items: start`.
- Order: **Labor talks** (only while locked out) · **Awards** (spans 2 columns where there are ≥ 2) · **Hall of Fame** · **Spring training** · **Key dates** (rev 2). A card whose data is null is left out; the section hides if all four are out.
- Card: `surface`, `1px border`, radius `md`, padding `16px 18px 18px`. Header row: eyebrow (xs uppercase `textMuted`) left, a small note (xs `textMuted`) right. Title sans `lg` 700, margin `6px 0 12px`.

## 3. Cards
### 3a. Labor talks (only while `labor.since` is set)
- **Alert tone:** ground `#fbf3df`, border `#e6d3a1`, eyebrow `#7a5c0e`.
- Title `Lockout · Day {n}` (number mono). Right note: `Since {Mon D} · last one lasted 99 days`.
- Updates, newest first (max 5): grid `52px · 1fr`; date mono sm 700 `#7a5c0e`; text sans base `text`. If an update has `sourceUrl`, the text links to it (opens in a new tab).
- Footer line (top border `#e6d3a1`): `First date at risk: {next milestone label, lowercase}, {Mon D} · {n} days away`.

### 3b. Awards
- Title `{season} award winners`; right note `Voted by the BBWAA`.
- Table, grid `170px · 1fr · 1fr`: header row eyebrows `American League` / `National League`; one row per award in the payload's order; 1px `border` rules between rows.
- Award cell: sans sm 600 `textMuted`, followed by a **`Unanimous`** tag (10px 700 uppercase `accent`) when `unanimous === true`.
- Winner cell: 16px `TeamDot` (team by **id**) + name, sans base 600, ellipsis if too long. Name links to the player page when `mlbId` is set. A null winner shows `To be announced` in `textMuted`.

### 3c. Hall of Fame
- **Before `resultsAt`:** title `Class of {classYear} · results {Mon D} · {time} ET`; right note `in {n} days`. Line: `{onBallot} on the ballot · {newcomers} first-timers · 75% of the vote to get in · inducted {Mon D}`. Then eyebrow `Names to watch` and the `watch` list: name (base 600) left, note (xs `textMuted`) right, 1px rules.
- **After results** (`elected` set): title `Class of {classYear}`; list `elected` with `{percent}%` (mono) on the right; if empty: `No one elected by the writers this year.`
- Hide the card after `inductionDate` or at Opening Day, whichever comes first.

### 3d. Spring training
- Title: `{next milestone label} in {n} days` (next non-approximate milestone); right note while locked out: `Depends on a new labor deal` (`#7a5c0e`, 600).
- List of milestones, grid `84px · 1fr · auto`: date mono sm 700 (`~` prefix when approximate; the next milestone in `accent`), label (700 for the next one), right `{n} days` or `varies by club` when approximate.
- While locked out, under the list: `Dates are MLB's schedule; they hold only if a deal is reached in time.`

### 3e. Key dates (rev 2)
- Source: `LeagueStatusDto.calendar` entries from the World Series end through Opening Day, oldest first.
- Eyebrow `Off-season calendar`, title `Key dates`, right note `Done dates ticked`.
- Row grid `16px · 58px · 1fr`, 1px rules: marker (`✓` done in `textFaint`; `●` the next non-approximate date in `accent`; `○` later), date mono sm 700 (`~` prefix when approximate; done `textFaint`, next `accent`), label (base; 700 for the next one; done `textMuted`) with an optional status tag (`Postponed` / `Canceled`: 10px 700 uppercase, gold `#fbf3df` / `#e6d3a1` / `#7a5c0e`) and the note under it (xs `textMuted`).
- "Done" = the date is today or earlier (user's local date).
- The Transactions ledger's markers are unchanged (only entries with `showInLedger`, only over days that have rows).

## 4. States
- Loading: section header with summary `Loading…`; cards render once data arrives (no skeleton grid needed).
- Error: section summary `Couldn't load off-season updates` and a `Try again` link inside; never show stale counts as current.
- Lockout ends (status event): Labor card disappears live; the summary switches to the awards wording.

## 5. Not in scope
- Editing Hall of Fame / labor content (admin endpoints exist; no admin UI here).
- Pitchers & catchers per club (only the optional league-wide approximate date).
- Push alerts (that's item #12).

## 6. Mock-only, do not port
- `OFF_TODAY` (fixed mock dates) and the hard-coded `HOME_OFF_*` data: the app reads `GET /api/league/offseason` and today's date. The facts in the mock are real as of Dec 13, 2026, for review only.
- The Lockout mock switch now reads "Yes · Dec 13" and the page date "Sunday, December 13".
- Native radio/checkbox wiring in the mock-states bar is a design-canvas workaround.

## Acceptance
- [ ] Section appears only World Series → Opening Day, under In the news, closed on load, with the summary per §1 (lockout day counted from day 1).
- [ ] Cards per §3, in order; null data hides a card; Awards spans 2 columns on wide screens.
- [ ] Labor card only during a lockout, in the alert tone, newest update first, with the first date at risk.
- [ ] Awards matched to teams by id; Unanimous only when the data says so; Reliever row only if the backend has it.
- [ ] Hall of Fame switches from countdown to results after `resultsAt`.
- [ ] Spring title and list follow the next real (non-approximate) milestone.
- [ ] (rev 2) Key dates card: done ticked, next highlighted, Postponed tag and notes; ledger markers unchanged.
