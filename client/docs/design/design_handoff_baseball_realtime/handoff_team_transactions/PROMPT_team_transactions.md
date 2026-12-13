# Team page: Transactions tab (frontend)

**Rev 2 · Dec 13, 2026** (rev 1 Dec 12). **Rev 2 changes the hero stats in the off-season** (§3): from the World Series to Opening Day there's no 26-man roster and the IL is cleared, so the hero shows 40-man · Free agency · Moves instead. §10 lists the changes.

 Hand this to Claude Code in the **frontend** repo. It moves the team page's **Transactions** tab onto the deployed transactions API (backend commit `32622fa`, Dec 11) and applies the design in `Team Page - Transactions.html` (included). **Frontend only.**

The design file is a **static mock**: its moves, sentences and roster counts are invented. Port the **layout and rules**; take every word of data from the API. Where the mock and this spec differ, **this spec wins** (§9 lists the differences).

Related, already specced: Home's Transactions section (`handoff_home_transactions` rev 5). This tab uses the **same paging rule, headshot rule, emphasis rule and lockout notice**, so share the code.

---

## 0. Blockers: resolve before starting
These are backend/ops items. **Don't work around them in the frontend.**
1. **Client package:** `@bitslinger21/scorebook-client` **1.0.55** doesn't compile (duplicate `Level.A` key, TS1117) and is unpublished. Fix the enum naming at the generator (e.g. `APlus: 'A+'`), regenerate, publish, and depend on the new version. Skip if already done for the Home work.
2. **`ADMIN_KEY`** isn't set in production (needed to end the lockout through `PUT /api/league/lockout`). Not needed by this tab.

## 1. Before building: check the endpoint (report findings)
Call `GET /api/team/117/transactions?season=2026` (Astros) and record:
1. Does it return **minor-league-only moves** (e.g. AA → AAA within the organisation, minor-league signings)? Is there an `mlbOnly` parameter like the league endpoint's, and what's its default?
2. Are **`injury`** moves included by default? (The backend spec says yes for the team endpoint.)
3. Is **`direction`** present on every row, and what does a trade look like for each club (`in` for the receiving club, `out` for the other)?
4. Which months does `season=2026` cover: does it include **Nov–Dec 2026** off-season moves? Where do Jan–Mar moves go (`season=2027`)?
5. Typical row count for a full season with the §2 filters.

If anything below doesn't match the data, follow the data and say so.

## 2. Data
- **Source:** `GET /api/team/:teamId/transactions?season={season}` (`TransactionsApi` in the client). Paginate with `limit` (max 200) and `cursor` → `nextCursor` (`null` = last page). Newest first.
- **Which moves:** the same rule as Home, **plus injuries**: major-league moves and moves between the majors and the minors (`mlbOnly=true` if the endpoint has it; otherwise drop rows where neither side is `MLB` and the type isn't `trade`/`signing`/`injury`, and say in the report that you had to), and `injury` moves (placed on, activated from, transferred on the IL; **not** rehab assignments if they come through as separate rows). Nothing that stays inside the minors.
- **Season:** the one in `GET /api/league/status` (`season`). If §1.4 shows the off-season moves after the World Series are filed under the next season, use the season that contains today's date instead, and note it.
- **Refetch** on tab open; poll every 60 s while `phase` is `regular`/`postseason` or `tradeDeadlineWindow` is true, every 5 min otherwise (the server cache matches these).
- **Match clubs by MLB team id**, never by abbreviation (the API sends `SD`, the app uses `SDP`).

```ts
TransactionDto {
  id: string; date: string;                 // YYYY-MM-DD, effective date
  type: 'trade' | 'signing' | 'roster' | 'updown' | 'injury';
  player: { mlbId: number; name: string; pos: string | null; number: string | null };
  fromTeam: { id: number; abbr: string; level: Level | null } | null;
  toTeam:   { id: number; abbr: string; level: Level | null } | null;
  direction: 'in' | 'out' | 'none';         // relative to :teamId — team endpoint only
  description: string;                      // MLB's sentence, verbatim
  emphasis: string | null;                  // substring of description to bold
}
```

## 3. Hero stats (the tab's own)
Right side of the team hero, as in the mock (label 11 / 700 uppercase `textFaint`, value mono 26 / 700, sub 12 `textMuted`, gap 34).

**Which set shows comes from `phase` in `GET /api/league/status`. Never infer it from the roster counts.** (From the end of the World Series to Opening Day, MLB's "active" roster call returns the whole 40-man roster, e.g. `Active roster 40 · of 26` beside `40-man 40`: that's why counts can't decide.)

### 3a. `regular` and `postseason`: four stats
- **Active roster** `26` / `of 26`, **40-man** `39` / `1 open`: from the app's **existing roster data** (active and 40-man rosters). If the app has no 40-man source yet, show Active roster only and report it.
- **On the IL** `4` / `1 on 60-day`: from `GET /api/team/:teamId/injured-list` (count of items; sub = how many are 60-day; omit the sub when 0). Value in `highlightText` (`#7a5c0e`) when > 0.
- **Moves** `11` / `in September`: moves in the **current calendar month** under §2's rules (any type).

### 3b. `offseason` and `preseason` (World Series → Opening Day): three stats
The 26-man roster isn't set until the end of spring, and clubs clear the IL after the season (60-day players return to the 40-man). So **Active roster and On the IL are removed**: no slot, no `—`, no placeholder. They return when `phase` turns `regular`.
1. **40-man** `40` / `0 open`: unchanged. The off-season's key number: every signing, claim and Rule 5 pick needs a 40-man spot.
2. **Free agency** (new): value **`+2/−5`** (mono 26 / 700), **no sub-line**.
   - `+{signed}` in `#3f6b34` (the ledger's "joins" green), `/` in `borderStrong` weight 500, **no spaces around it** (tighten it by `-0.08em` each side), `−{left}` in `textMuted`. Use a true minus sign (U+2212).
   - **Signed** = this club's `signing` moves (free agents on major-league contracts) with `date` after `dates.worldSeriesEnd`, where `toTeam.id` is this club.
   - **Left** = this club's **elected free agency** moves since the same date. MLB files these with the club the player **left** as `toTeam`. Identify them by the phrase "elected free agency" in `description` (it's also the row's `emphasis`). If that proves unreliable, report it rather than guessing.
   - **Always show both signs, zeros included:** `+0/−5`, `+2/−0`, `+0/−0`.
   - Tooltip and accessible label: `{signed} free agents signed, {left} players left in free agency` (singulars when 1).
3. **Moves** `14` / `since the World Series`: moves (§2's rules, any type) with `date` after `dates.worldSeriesEnd`.

### 3c. Lockout
No change to the hero: the 40-man roster is still real and moves are frozen, so the numbers simply hold.

### 3d. Switching
Apply the `league:status` socket event (on the existing `/realtime` namespace; it doesn't fire on connect, so always fetch on load). The set switches live when `phase` changes. Until league status resolves, hold the hero stats (render nothing in that slot) rather than guessing a set.

## 4. Controls bar
Under the team tabs: filter left, month jump right, `1px border` bottom, padding `12px 0`.
- **Filter** (segmented, as the mock): **All · Injuries · Roster · Trades & signings**. Client-side.
  - **Injuries:** `type === 'injury'`.
  - **Roster:** `type` is `roster` or `updown`.
  - **Trades & signings:** `type` is `trade` or `signing`. A **signing** is a free agent signing a major-league contract (incl. re-signing with his old club, players from Japan/Korea); not minor-league deals or draft/amateur signings. Extensions, arbitration and qualifying offers aren't in MLB's feed.
  - **All is the default** on this tab (a club's own fans want the roster churn; Home defaults to Trades & signings because it's league-wide).
  - Changing the filter returns the list to the first page (§5c).
- **Month jump** (mono 11 / 700, letter-spacing 0.06em, `textFaint`; the latest month in `text`): one link per month **that has moves under the current filter**, newest first (`DEC NOV … MAR`). A tap loads pages until that month's first day is shown (§5c) and scrolls to it.

## 5. The ledger
Max width 960, `margin-top 26`.

### 5a. Day
- Grid `122px · 1fr`, gap `0 20px`, padding `16px 0`, `1px #e0dccd` bottom border (none on the last).
- **Date gutter:** mono 13 / 700 `text` (`Sep 11`), weekday below in sans 11 / 600 uppercase `textFaint`, margin-top 3. **Sticky** (`top: 74px`, under the app bar) so a long day keeps its date in view.
- **One date per day**, never repeated per row. Days by the move's effective `date`.
- **Below 820px:** single column, date and weekday on one baseline line above the rows, not sticky.

### 5b. Row
Grid `18px · 30px · 1fr · auto`, gap 12, `align-items start`, padding `8px 10px 8px 0`, radius 8; hover background `surface`.
1. **Direction** from `direction`: `in` → `+` in `#3f6b34`, title `Added to the active roster`; `out` → `−` in `textFaint`, title `Removed from the active roster`; `none` → nothing. Mono 15 / 700, centred, padding-top 5.
2. **Headshot** 30×38: the shared `Headshot` (`size 30`, `ratio 38/30`, `team` = **this page's club** for the band, `initials` from the name). MLB photo by `player.mlbId` **without** the generic-headshot default, so a missing photo errors and **shows initials**. Same rule as everywhere in the app.
3. **Body:**
   - Name, sans 14.5 / 700, links to the player page.
   - Meta line, sans 11 / 600 uppercase letter-spacing 0.05em `textFaint`: `{pos} · #{number}`; drop `· #{number}` when null. When this club's side of the move isn't `MLB` (a minor leaguer in a trade), show the level name instead of the number: `OF · Double-A` (`AAA` Triple-A, `AA` Double-A, `A+` High-A, `A` Single-A, `ROK` Rookie).
   - **`description` verbatim**, sans 13.5 / line-height 1.5 `textMuted`, with the **first occurrence of `emphasis` in 600 `text`**. Never rewrite it or add to it.
4. **Type tag**, right: 11 / 700 uppercase, letter-spacing 0.05em, padding `4px 11px`, radius 999, margin-top 3.

| `type` | Label | Ground | Border | Text |
|---|---|---|---|---|
| `injury` | Injury | `#fbf3df` | `#e6d3a1` | `#7a5c0e` |
| `trade` | Trade | `#e9edf5` | `#bcc8dd` | `#2c4a78` |
| `signing` | Signing | `#eaf1e6` | `#c0d3b6` | `#3f6b34` |
| `roster`, `updown` | Roster | `#efeae0` | `#cfc8b4` | `#5c574f` |

Trades arrive one row per player; show each.

### 5c. Paging: up to 20 moves, whole days (same rule as Home)
- Take days newest first, adding each **whole** day until the total **reaches or passes 20**; the day that crosses 20 is shown in full. Counted after the filter. Example, days of 7, 4, 8, 3, 21, 6 moves → pages `[7,4,8,3]` · `[21]` · `[6]`.
- **Show older** under the ledger (sans 13 / 700 `accent`), then in 600 `textMuted`: `· {n} moves · {dates}` for the page it adds, e.g. `Show older · 21 moves · Aug 2 – 10`. Appends. Hidden at the end. **Back to latest** beside it (`textMuted`) once more than one page shows.
- Load API pages until the shown pages **and the next one** are complete (a day can straddle two API pages: never close a page on the last loaded day while `nextCursor` is set).

### 5d. Calendar markers
- From `LeagueStatusDto.calendar` (`{ date, label }`), e.g. `Trade deadline · Jul 31, 5:00 PM CT`.
- A rule across the ledger **above that day's moves**: 13px brand diamond (outline `accent`, stroke 1.5, filled base), label 11.5 / 700 uppercase letter-spacing 0.09em `textFaint`, then a 1px `borderStrong` line; padding `18px 0`, `1px #e0dccd` bottom.
- Only when that day has rows on the shown pages, and **only under All**.

### 5e. Footer
Sans 12 / 500 `textFaint`, margin-top 20: `{season} season · + joins the active roster, − leaves it`. (No total count: the list is paged.)

## 6. Lockout
When `LeagueStatusDto.lockout.active`, show Home's frozen notice (padlock, `Major-league transactions are frozen`, the same neutral sentence with `lockout.since` as `Mon D`) above the ledger. The ledger is unchanged below it.

## 7. Empty, loading, error
- **Loading:** the bar, then a muted `Loading moves…` line.
- **No moves this season:** `No moves yet this season.`
- **Nothing under a filter:** `No injury moves this season.` · `No roster moves this season.` · `No trades or free-agent signings this season.`
- **Failed:** `Couldn't load transactions.` with a `Try again` link. Never show stale data as current.

## 8. Not in scope
- An **Injuries** card or section beyond this tab's filter (a separate design is coming; it will also cover the restricted, bereavement and paternity lists).
- The player page's Moves view (separate handoffs).
- Retire the older `GET /api/teams/:teamId/transactions` (plural) once this tab no longer uses it; say in the report whether anything else calls it.

## 9. Mock-only, do not port
- **All moves, sentences and counts in the mock are invented**, including editorial lines like "went 4-for-11 on a three-game rehab assignment", contract terms ("one-year contract with a club option") and "Chicago is covering the remainder". Real rows are MLB's own sentences, e.g. from the live feed: `"Milwaukee Brewers traded RHP Garrett Stallings to Houston Astros for C Luis De Leon."`
- **Headshots:** most mock rows show initials because their stored photos were of the wrong players; in the app every row asks MLB by `mlbId`.
- The mock shows the **whole season** with no paging; the app pages (§5c).
- The mock's month links are static; the app builds them from the data (§4).
- The mock's filter has no "back to page 1" behaviour; the app has (§4).
- The **Mock · phase** switch (In season / Off-season) at the bottom of the mock only flips the hero between §3a and §3b; the app takes the phase from league status. The ledger below stays the in-season sample either way.
- Hand-built static HTML and inline scripts; build it from the app's components.

## Acceptance
- [ ] §1 findings reported; the list follows §2 (majors-relevant plus injuries, nothing inside the minors).
- [ ] Hero stats by `phase`: in season Active roster · 40-man · On the IL · Moves (this month); World Series → Opening Day 40-man · Free agency (`+2/−5`) · Moves (since the World Series), with Active roster and On the IL removed; never decided from roster counts.
- [ ] Free agency counts signings to this club and its elected-free-agency departures since the World Series.
- [ ] Filter All (default) · Injuries · Roster · Trades & signings; month jump lists only months with moves under the filter and loads through to the month tapped.
- [ ] Rows: direction from `direction`; photo or initials (never MLB's generic badge); meta line with number or level; MLB's sentence verbatim with `emphasis` bolded; tags as §5b.
- [ ] Paging: 7, 4, 8, 3, 21, 6 → `[7,4,8,3]` · `[21]` · `[6]`; no day split across API pages; Show older / Back to latest work; filter change resets.
- [ ] Calendar markers only over days with rows and only under All.
- [ ] Lockout notice when active; empty, loading and error states as §7.
- [ ] Narrow screens (< 820px) stack the date above the rows.

## 10. Changes from rev 1
1. Hero stats depend on the season `phase` (§3): in season unchanged; World Series → Opening Day shows **40-man · Free agency · Moves (since the World Series)**, removing Active roster and On the IL.
2. New **Free agency** stat, shown as `+signed/−left` with no sub-line, from the transactions feed.
3. Mock gains a phase switch to show both hero sets.
