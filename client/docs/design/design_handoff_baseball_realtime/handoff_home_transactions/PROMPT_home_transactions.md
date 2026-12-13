# Home: Transactions section (frontend)

**Rev 5 · Dec 12, 2026** (rev 1 Dec 4 · revs 2–4 Dec 12). **Rev 5 pages the list: up to 20 moves, always in whole days** (§4d), with **Show older** appending the next page; **Trades & signings is the default filter**; the header summarises the first page (§3). Rev 5 replaces rev 4's one-week window. Rev 3 added the **Trades & signings** filter and defines a signing (§3a), matches clubs by **team id** (§2c), and falls back to **initials** for players with no photo (§4c). The design's off-season rows are now **real moves from the API**. Rev 2 moved the spec onto the deployed backend (commit `32622fa`). §10 lists the changes.

Hand this to Claude Code in the **frontend** repo. Design source: `holistic/home-accordion.jsx` (`TransactionsBody` and the `Tx*` / `TX_*` pieces). Preview: `Home - In Season.html` → Season **Off-season** → open Transactions; the **Lockout** switch shows the frozen state. **Port the layout values verbatim; take the data from the API, never from the mock.**

**Depends on** `handoff_home_accordion` rev 4: this is one more section in that accordion and uses its header, summary and right-hand control exactly as specified there.

---

## 0. Blockers: resolve before starting

These are backend/ops items found when the API was verified. **Do not work around them in the frontend.**

1. **The client package doesn't compile.** `@bitslinger21/scorebook-client` **1.0.55** (the generated client that contains these types) has a duplicate key in the `Level` enum (`A` is used for both `'A+'` and `'A'`, error TS1117) and is **not published**. Fix the enum naming on the server/generator side (e.g. `APlus: 'A+'`), regenerate, and publish a new version. Then depend on that version. Note the package name: **`scorebook-client`**, not `baseball-realtime-client` as earlier handoffs said.
2. **`ADMIN_KEY` isn't set in production,** so `PUT /api/league/lockout` answers 403 and the lockout can only be changed in the database. Not needed by this frontend, but needed before the lockout ends.

Nothing else blocks this work.

---

## 1. Where it sits and when it shows
- **Second section on Home:** In the news · **Transactions** · Following · Races · Chases.
- **Visibility comes from `GET /api/league/status`** (`LeagueStatusDto`), never from client date maths:
  - **Shown** when `phase` is `'offseason'` or `'preseason'` (World Series over → Opening Day), **or** `tradeDeadlineWindow` is `true`.
  - **Absent** otherwise: no header at all.
- **Fetch league status first** and hold the section (and the other season-dependent parts of Home) until it resolves, as in the accordion handoff's §5a: no in-season default, no flash of the wrong state. Cache it for the session.
- **Live changes:** listen for the socket event **`league:status`** on the existing **`/realtime`** namespace (payload: the full `LeagueStatusDto`) and apply it. It **does not fire on connect**, so always fetch on load and use the event only for changes.
- Starts **closed** on every load, like every section except In the news.

## 2. Data

### 2a. Which moves
`GET /api/transactions` (`TransactionsApi` in the client), **default filters** (`mlbOnly=true`; types `trade,signing,roster,updown`, i.e. everything except injury). Those defaults already implement the rule "major-league moves plus moves between the majors and the minors, nothing that stays inside the minors". **Don't add client-side filtering of type or level**, and don't request `injury`.

Date range (`from` / `to`, `YYYY-MM-DD`, inclusive, compared with each move's effective `date`):
- **Off-season / preseason:** `from` = the day after `dates.worldSeriesEnd`; no `to`.
- **Trade-deadline window:** `from` = 14 days before `dates.tradeDeadline`; `to` = 3 days after.

Pagination: `limit` (default 50, quietly capped at 200), `cursor` = the previous response's `nextCursor`; `nextCursor: null` means the last page. Newest first.

### 2b. Freshness
- No socket event exists for transactions: **poll**. Refetch every **5 min** while Home is open in the off-season, every **60 s** in the trade-deadline window (the server cache matches these).
- After a backend deploy the first ingest takes ~1.5 min, during which the list is empty: treat as the empty state (§6), not an error.

### 2c. The fields you use
```ts
TransactionDto {
  id: string;
  date: string;            // YYYY-MM-DD, the EFFECTIVE date
  type: 'trade' | 'signing' | 'roster' | 'updown';   // never null in responses; 'injury' not requested
  player: { mlbId: number; name: string; pos: string | null; number: string | null };
  fromTeam: { id: number; abbr: string; level: Level | null } | null;
  toTeam:   { id: number; abbr: string; level: Level | null } | null;
  description: string;     // MLB's sentence, verbatim
  emphasis: string | null; // a substring of description, lowercase as written there
}
```
- **`description`** is MLB's own sentence and usually begins with the club: `"Milwaukee Brewers traded RHP Garrett Stallings to Houston Astros for C Luis De Leon."` Show it **verbatim**. Never rewrite it or add to it.
- **`emphasis`** is present on every row the feed serves. Bold the **first occurrence** of it inside `description` (case-sensitive match). If it isn't found, show the sentence unbolded. Don't change its case.
- **No deal terms exist** (no years, dollars, extensions, arbitration, qualifying offers, option decisions). Don't design space for them.
- **`player.number`** is null on ~21% of rows: it isn't displayed, so ignore it. **`pos`** has never been null, but render nothing if it is.
- **`fromTeam` is null on every single-club move** (designation, release, signing, elected free agency, claim). For **elected free agency** MLB files the club the player *left* as `toTeam`. That's why the clubs column never claims a direction for one-club rows (§4c).
- **`level`** is null on ~1% of team sides; it isn't displayed, so ignore it.
- **Match clubs by `id`, never by `abbr`.** The API's abbreviations differ from the app's own team list in places (the API sends `SD`; the app's list uses `SDP`). Logos, names, tooltips and the Your follows filter all key on the MLB team id.

## 3. Header
- Label `TRANSACTIONS`, styled by the accordion spec.
- **Summary** (shown open or closed, after the label) describes **the first page under the current filter** (§4d), never the whole range: `Latest: {dates} · {n} {noun}`.
  - Dates: `Mon D – D` (same month), `Mon D – Mon D`, or a single `Mon D` when the page is one day.
  - Noun by filter: Trades & signings → `trade or signing` / `trades & signings`; All → `move` / `moves`; Your follows → `move involving your follows` / `moves involving your follows`.
  - Examples: `Latest: Nov 10 – Dec 1 · 5 trades & signings` · `Latest: Dec 1 · 7 moves`.
  - Locked out: prefix `Frozen · MLB lockout since Dec 2 · ` (date from `lockout.since`, formatted `Mon D`), e.g. `Frozen · MLB lockout since Dec 2 · Latest: Nov 10 – Dec 1 · 5 trades & signings`.
  - Nothing under the filter: `No moves yet` (with the Frozen prefix when locked out).
- **Right-hand control** (only while open): segmented **Trades & signings · All · Your follows**, in that order. **Trades & signings is selected on every load.** Filtering is client-side. Changing the filter returns the list to the first page.
  - **Trades & signings (default):** `type` is `trade` or `signing` (§3a).
  - **All:** every move the feed returns.
  - **Your follows:** `fromTeam.id` or `toTeam.id` is a followed club, or `player.mlbId` is a followed player.

### 3a. What counts as a trade and a signing
- **Trade:** a major-leaguer moving between clubs in a trade or purchase. One row per player who moved; a minor leaguer in the same deal appears only in the sentence.
- **Signing:** **a free agent signing a major-league contract with a club.** That includes re-signing with his old club and players coming from Japan or Korea. It does **not** include minor-league deals (the backend's default filter already drops them), draft or international amateur signings, or contract news: **extensions, arbitration agreements, qualifying offers and option decisions aren't in MLB's feed at all**, so they never appear.
- Players **becoming** free agents (released, elected free agency, non-tendered) are `roster` moves, shown under All, not under Trades & signings.

## 4. Layout
Same vocabulary as the team page's Transactions tab: one heading per day, tinted type chips, calendar events drawn as rules. League-wide, so each row shows clubs instead of the team page's +/− column, and there's no sticky date gutter.

### 4a. Day heading
Above each day's rows: date in mono 12 / 700 `text` (`Nov 20`), then the weekday in sans 11 / 600, letter-spacing 0.06em, uppercase, `textMuted` (`FRIDAY`). Padding `10px 0 4px`, baseline-aligned, gap 8. **One heading per day.** Days are by the move's `date` (effective date), so a move can sit a day or two after it was announced; that's expected.

### 4b. Calendar marker
- Source: `LeagueStatusDto.calendar` (`{ date, label }`, labels display-ready, e.g. `Non-tender deadline · Nov 20`).
- Draw a marker **above its day** when its date falls inside the range shown **and** that day has at least one row. Skip it otherwise (a marker over an empty day reads as missing data). With **Your follows** on, apply the same rule to the filtered rows.
- Look: 10×10 outline diamond (`accent`, stroke 1.5), label in sans 11 / 700, letter-spacing 0.06em, uppercase, `textMuted`, then a 1px `borderStrong` rule filling the line. Margin `12px 0 4px`, gap 8.

### 4c. Row
Grid `30px · minmax(0,1fr) · 64px · 124px`, column-gap 12, `align-items center`, padding `8px 0`, `1px border` top line.
1. **Headshot** 30×38: the app's shared `Headshot` component (`size 30`, `ratio 38/30`, `team` = the row's club for its colour band, `initials` from the name). Load MLB's image **without** the generic-headshot default (`…/w_120,q_auto:best/v1/people/{mlbId}/headshot/67/current`) so a missing photo errors and **shows initials**. Most moves involve fringe players with no MLB photo (8 of the 10 real sample rows); MLB's generic badge repeated down the list reads as broken.
2. **Body:** `player.name` (sans 15 / 700 `text`, links to the player page by `mlbId`) and `pos` (mono 11 `textMuted`) on one baseline-aligned line, gap 7. Below: **`description`**, sans 13, line-height 1.4, `textMuted`, with `emphasis` in **700 `text`** (§2c).
3. **Clubs**, centred:
   - **Both `fromTeam` and `toTeam` present and different:** `from → to`, 18px `TeamDot`s with a mono 12 `→` in `textMuted`; accessible label `"{from club} to {to club}"`.
   - **Only one present, or both the same club** (options, recalls, outrights, selections within one organisation): that club's `TeamDot` alone, no arrow.
   - Each logo's tooltip is the club name.
4. **Type chip**, right-aligned: sans 11 / 700, padding `2px 8px`, radius 999.

| `type` | Label | Ground | Border | Text |
|---|---|---|---|---|
| `trade` | Trade | `#e9edf5` | `#bcc8dd` | `#2c4a78` |
| `signing` | Signing | `#eaf1e6` | `#c0d3b6` | `#3f6b34` |
| `roster` | Roster | `#efeae0` | `#cfc8b4` | `#5c574f` |
| `updown` | Majors ⇄ minors | `#efeae0` | `#cfc8b4` | `#5c574f` |

**Trades arrive as one row per player** (a two-player trade is two rows with the same sentence). Show both; don't merge them.

### 4d. Pages: up to 20 moves, whole days
- **Page size: 20 moves (`TX_MAX`), but a day is never split.** Take days newest first, adding each **whole** day, until the page's total **reaches or passes 20**; the day that crosses 20 is included in full. A single day of 20+ is a page on its own.
- Counted over the rows **after** the current filter.
- Worked example, days newest first with 7, 4, 8, 3, 21, 6 moves:
  - Page 1 = days 1–4 (7+4+8 = 19, still under 20, so day 4's 3 come too: **22**).
  - Page 2 = day 5 alone (**21**).
  - Page 3 = day 6 (**6**).
- **Show older**, under the list (sans 13 / 700 `accent`), then in sans 13 / 600 `textMuted`: `· {n} moves · {dates}` for the page it will add, e.g. `Show older · 21 moves · Dec 5`. A tap **appends** that page below the ones shown. Hidden when no older page exists.
- **Back to latest**, beside it (sans 13 / 700 `textMuted`), only when more than one page is shown; returns to page 1.
- The row of links has a `1px border` top line, padding `10px 0 0`, gap 16.
- Changing the filter (or a new load) starts again at page 1.
- **Loading:** fetch API pages (`limit=200`) until the loaded rows complete the page(s) being shown **plus the next one** (so Show older can name its count and dates): i.e. until a day **after** that page's last day has appeared, or `nextCursor` is null. A day can straddle two API pages, so never close a page on the last loaded day while `nextCursor` is set. No overall count is needed.
- Calendar markers (§4b) only over days on the shown pages that have rows.

## 5. Lockout (frozen) state
From `LeagueStatusDto.lockout`.
- **`active: true`:** a notice is the first thing in the section, above the list. Grid `28px · 1fr`, gap 12, padding `14px 16px`, `surfaceAlt` background, `1px borderStrong` border, radius `T.r.md`, `role="status"`.
  - 22px padlock icon (outline, `text`, stroke 1.8).
  - Title, sans 15 / 700 `text`: `Major-league transactions are frozen`
  - Body, sans 13 / line-height 1.45 `textMuted`, max-width 760: `Owners locked out the players on **{since as Mon D}** after the labor agreement expired. No trades, free-agent signings or 40-man roster moves until a new agreement is reached. The moves below were made before the lockout.`
  - The list below is unchanged (the API already returns nothing after the freeze; the newest move is Dec 1).
  - Header summary as in §3.
- **`active: false` with `endedAt` in the last 7 days:** no notice; instead a calendar-style marker `New labor agreement · {endedAt as Mon D}` above that day (or at the top if that day has no rows yet).
- **Neutral wording only.** State what's frozen and since when; no side-taking.

## 6. Empty, loading and error states
- **Loading:** while league status or the first page is pending, don't render the section (league status) or render the header with no summary and a single muted line `Loading moves…` (transactions).
- **No moves in range:** `No moves yet.` (sans 13 `textMuted`). With the lockout active, the notice still shows above it.
- **Trades & signings with none:** `No trades or free-agent signings yet.`
- **Your follows with no matches:** `No moves involving the teams and players you follow.`
- **Request failed:** keep the section, one line `Couldn't load transactions.` with a `Try again` link. Never show a stale count as current.

## 7. Known data limits (design accordingly, don't "fix")
- **Rule 5 Draft:** this year only the minor-league phase took place (Dec 9; the major-league phase didn't happen during the lockout). Those picks stay inside the minors, so their absence from Home is correct.
- **Untyped MLB moves** (number changes, suspensions, special lists, minor-league assignments) are never served. Correct for Home.
- **Duplicate postings:** MLB occasionally posts one move twice under two ids; both come through. Acceptable for now; don't dedupe client-side.

## 8. Not in scope
- The team page's Transactions tab and Injuries card (separate work; they use `GET /api/team/:teamId/transactions` and `/injured-list`; the older `GET /api/teams/:teamId/transactions` (plural) still feeds today's tab).
- A full league transactions page (Show older covers the range for now).
- Narrow screens below ~640px (not mocked): stack the clubs and chip under the body text. Flag anything that looks off.

## 9. Mock-only, do not port
- The rows in the design are fixtures, not data: `HOME_TX_OFF` holds **real moves copied from the API sample** (Nov 17 – Dec 1, 2026) to show the real sentence style, **plus three invented rows for fictional players (`mock-1`…`mock-3`: Dylan Marsh, Kenta Morioka, Luis Ortega)** so Show older has older trades and signings to reveal (they still appear in the build only if the API returns such moves — never port the fixtures); `HOME_TX_DEADLINE` is **invented** in the same shape. The app always loads rows from the API.
- The Season and Lockout switches in the foot bar (both come from `league/status`).
- Local `assets/mlb/…` images (use MLB's image URLs).
- The **Tx page · 20 / 3 · demo** switch in the foot bar (page size is fixed at 20; 3 exists only to show paging on the small sample).
- The radio-and-label wiring and the hidden checkboxes behind **Show older** / **Back to latest** are design-canvas workarounds; ordinary buttons are fine.

## 10. Changes
### From rev 3 (rev 5; rev 4 was never built)
1. **Pages of up to 20 moves in whole days** (§4d) replace the 5-row fold, `{N} more moves`, 50-row expand and Load more. (Rev 4's one-week window is dropped.)
2. **Show older** appends the next page and names its count and dates; **Back to latest** resets.
3. **Trades & signings is the default** and first in the control: Trades & signings · All · Your follows.
4. Header summary describes the first page under the current filter; no whole-range count, no `600+`.

### From rev 2 (rev 3)
1. **Trades & signings** filter added between All and Your follows; §3a defines a trade and a signing.
2. Clubs matched by **team id**, not abbreviation.
3. Headshots: shared `Headshot` with **initials** when MLB has no photo; no generic-badge default.
4. Design fixtures switched to real API rows for the off-season.

### From rev 1 (rev 2)
1. Real endpoints and types: `GET /api/transactions`, `GET /api/league/status`, socket `league:status` on `/realtime`; package `@bitslinger21/scorebook-client` (after the §0 fix).
2. Visibility from `phase` / `tradeDeadlineWindow`; data range from `worldSeriesEnd` / `tradeDeadline`.
3. Row text is MLB's sentence verbatim with `emphasis` bolded; no deal terms; contract-news examples removed.
4. Clubs column: one logo, no arrow, for one-club and same-organisation moves (MLB files elected free agency under `toTeam`).
5. Calendar markers come from `calendar` and show only over days with rows.
6. New: loading, error and polling rules; fold expands to 50 then pages.
7. Removed: the "Free agency opens five days after the World Series" empty line.

## Acceptance
- [ ] The section appears when `phase` is `offseason` or `preseason`, or `tradeDeadlineWindow` is true; absent otherwise; no flash of the wrong state on load; a `league:status` event shows or hides it live.
- [ ] Rows come only from `GET /api/transactions` with default filters and the §2a date range; nothing invented or filtered further client-side.
- [ ] Each row shows headshot, name + position, MLB's sentence with `emphasis` bold, the clubs (arrow only when two different clubs), and the type chip.
- [ ] Every name links to the player page.
- [ ] One heading per day; calendar markers only above days that have rows.
- [ ] Header summary counts correctly; **Trades & signings** shows only `trade` and `signing`; Your follows filters by club ids and player id; each filter has its own empty line; empty days and their markers disappear.
- [ ] Players without an MLB photo show initials, not MLB's generic badge.
- [ ] Opens on **Trades & signings**.
- [ ] Pages follow §4d: days 7, 4, 8, 3, 21, 6 page as [7,4,8,3] · [21] · [6]; a day is never split, including across API pages.
- [ ] Show older names the next page's count and dates and appends it; hidden at the end; Back to latest resets; changing the filter resets to page 1.
- [ ] Header summary describes the first page under the current filter, with singular forms and single-day dates right.
- [ ] Lockout active: the notice leads with the date from `lockout.since`; the summary says Frozen; earlier moves list below.
- [ ] Polls every 5 min off-season, 60 s in the deadline window; loading, empty and error states as in §6.
