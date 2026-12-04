# Home: accordion sections + In the news card stack

**Rev 4 · Nov 24, 2026** (rev 1 Nov 21 · rev 2–3 Nov 22). **Rev 4 adds the photo rule (§4a): every action shot shows a player who is in the news, and Today's games shows the top story's player.** Rev 3 added the completed bracket card, the circular stack and the no-flicker rules; rev 2 fixed a flash of the wrong season on load. If you already ported an earlier rev, §8 lists the deltas.

Re-lays out Home as four stacked accordion sections and turns In the news into a one-card stack with photos. Design source: `holistic/home-accordion.jsx` (`HomeAccordionScreen`). Preview page: `Home - In Season.html` at the project root. **Port the layout values verbatim.**

The rows inside Following, Races and Chases are **unchanged**: they reuse `RailRow`, `RaceCard`, `ChaseCard` and `ManagePanel` from `holistic/home.jsx` exactly as already ported. The work is the arrangement, the accordion, the news stack, and the off-season state.

**Gating:** the layout and accordion are ungated. **In the news needs two new fields per story** (a photo and a dek, §4), so the stack ships with whatever the news feed can supply; see §4 for the fallback.

---

## 1. Page structure

Top to bottom, inside the page column (`maxWidth 1240`, padding `2px 28px 40px`):

1. `BrandHeader` + `PageTitle` (date), as today.
2. **In the news** (§3)
3. **Following** (the existing follow rows)
4. **Races** (the existing Divisions · Wild card board)
5. **Chases** (the existing Hitting · Pitching board, with its AL/NL switch)

What's hot right now and the day-ahead list are **not on this page**. Today's games is now a card inside In the news (§3a).

Each section has `border-top 1px borderStrong`; the last one also closes with `border-bottom 1px borderStrong`.

## 2. Accordion sections

### Header
- The whole header row toggles the section, not just the chevron.
- Padding `16px 0`, flex, `align-items center`, gap 12.
- **Chevron:** 14×14 SVG, path `M5 3l4 4-4 4`, stroke 2, round caps and joins, `text` colour. Points right when closed and rotates **90°** when open (`transition: transform 160ms ease`).
- **Label:** sans 15 (`HS.md`) / 800, letter-spacing 0.08em, uppercase, `text`.
- **Summary** (after the label): sans 13 (`HS.base`), `textMuted`, single line with ellipsis. It tells the reader what's inside without opening the section:
  - In the news, **only while closed:** `Today's games · 3 items` in-season, or `2026 World Series champions · 2 items` off-season.
  - Following: `8 followed · 4 playing now` (omit the live part when 0; `Nothing followed yet` when empty).
  - Races: the season note, e.g. `9 games left in the regular season`.
  - Chases: `Individual leaders · top three`.
- **Hover and focus:** the label and chevron turn `accent`. Keyboard focus shows a 2px `accent` outline.
- **Right-hand control:** Following shows **Manage** (sans 12 / 600, `accent`); Chases shows the **AL/NL** segmented switch. Each shows only while its section is open, right-aligned in the header row, and **pressing it must not toggle the section**.

### Behaviour
- Open body: `padding-bottom 32`.
- Sections open and close independently; this is **not** a one-open-at-a-time accordion.
- **Every page load starts the same way: In the news open, the other three closed.** Nothing is remembered between visits.
- Accessibility: a native `<details>`/`<summary>` (what the design uses) or a `<button aria-expanded aria-controls>` header. Either is fine.

## 3. In the news: one card + stack

### 3a. Items, in order
- **In-season:** a **Today's games** card first, then the day's stories.
- **Off-season:** the **World Series champion banner** first (§3f), then the **completed playoff bracket** (§3g), then off-season stories. No Today's games card, because there are no games.

**Today's games card:** eyebrow `TODAY`, title `Today's games`, body summarising the slate, e.g. `Seven games are scheduled for today. Three are already over, three are in progress and one has yet to start.` (count finals, live and not-yet-started from today's schedule; write the numbers out in words). The footer link `See the list of games ›` goes to the Games page, sans 13 / 700, `accent`, right-aligned. **The photo is the top story's player (§4a)**, not a random or fixed shot.

### 3b. The slot
- **Every item fills one slot of the same size:** `min-height 196px`, and all items in the deck share the height of the tallest. Nothing jumps when the card changes.
- The deck sits inset **38px each side** (`DECK_GUTTER`) to leave room for the edge buttons (§3c).

### 3c. Story card
- Grid `minmax(220px, 300px) · minmax(0,1fr)`, `surface` background, `1px border`, radius `T.r.md`, `overflow hidden`, and `height 100%` of the slot.
- **Photo** (left column): `object-fit cover`, `object-position center 30%`. **Its right edge fades into the card** with a CSS mask on the image (not an overlay):
  `mask-image: linear-gradient(to right, #000 0%, #000 55%, rgba(0,0,0,.75) 70%, rgba(0,0,0,.35) 85%, rgba(0,0,0,0) 100%)` (+ `-webkit-mask-image`). Keep the eased stops; a two-stop fade shows an edge.
- **Text column:** padding `16px 20px 16px 24px`, flex column, gap 6.
  - Top row: eyebrow `IN THE NEWS` (sans 11 / `textMuted`, the app's `Eyebrow`), and on the right the **▶ Highlights** button when the story has a clip.
  - Title: sans 24 (`HS.xl`) / 700, letter-spacing −0.01em, line-height 1.2, `text`.
  - Dek: sans 15 / line-height 1.5, `textMuted`, `max-width 680`.
  - Footer, pushed to the bottom: source (sans 12 / 600, `textMuted`) and age (mono 12, `textMuted`), e.g. `MLB.com  2h`.
- **▶ Highlights button:** padding `4px 10px`, sans 12 / 700, `accent` text, `1px accent` border, radius `T.r.sm`, a 9×10 play triangle; hover fills it `accent` with white text. It plays the story's clip. **Hide it when there's no clip.**

### 3d. Stack, edge buttons, dots, swipe
- **Stack:** behind the current card, sheets peeking out underneath, **one per further card, max two** (so 2 whenever there are 3+ items). The stack is circular (below), so **it never runs out**: every card shows the same sheets. Each sheet is `surface` + `1px border` + radius `T.r.md` + `0 1px 2px rgba(0,0,0,.05)`, inset **12px per level** on each side and peeking **8px per level** below the card. The stage gets `padding-bottom` = 8 × sheets.
- **Circular (rev 3):** past the last item comes the first, and before the first comes the last. Right on item 3 of 3 goes to item 1; left on item 1 goes to item 3. Swipes wrap the same way.
- The current card has `box-shadow 0 2px 6px rgba(0,0,0,.06)` and its frame clips the slide (`overflow hidden`, radius `T.r.md`).
- **Edge buttons:** solid strips in the gutters **beside** the card, never over it: 30px wide, full card height, `surfaceAlt` background, `1px border`, radius `T.r.md`, a 9×14 chevron stroke 2 in `textMuted`. Hover: `accentSoft` background, `accent` chevron. The **right** button goes to the next item and the **left** to the previous. **Both buttons are always shown** whenever there are 2+ items, because the stack wraps (rev 3; rev 1 hid them at the ends). They're always visible, not hover-revealed, because they sit in empty gutters and touch has no hover.
- **Dots + counter**, centred 12px under the deck: 8px dots (1.5px `textMuted` ring, current filled `text`), each one jumps to its item, then `1 of 3` in mono 12 `textMuted`. Hidden when there's only one item.
- **Swipe:** a horizontal swipe on the card (more than 50px, and more horizontal than vertical by 1.5×) moves one item: swipe left = next, swipe right = previous. Use `touch-action: pan-y` so vertical page scroll still works.
- **Keyboard:** left/right arrows move between items when the deck has focus.

### 3e. Transition: horizontal slide that follows the button
- **Right button → the cards slide to the right:** the current card exits off the right edge (`translateX(0 → 100%)`) while the next one enters from the left (`translateX(-100% → 0)`).
- **Left button → the cards slide to the left:** the current card exits left (`0 → -100%`) while the previous one enters from the right (`100% → 0`).
- **Swipe follows the finger:** swipe left slides left, swipe right slides right. *(Open question, §7.)*
- **Wrapping keeps the button's direction:** 3 → 1 on the right button still slides **right**; 1 → 3 on the left button still slides **left**.
- **Dots:** slide the **short way round**: a jump that's shorter going forward slides right, otherwise left. (With 3 items, dot 3 from item 1 slides left, as one step back.)
- Duration **380ms**, easing `cubic-bezier(.2,.7,.2,1)`. Both cards are visible for the duration; the frame clips them.
- `prefers-reduced-motion: reduce` → no slide; the card just changes.
- **No flicker (rev 3).** Rev 2's mock blinked on every slide, and a port can easily do the same. Two rules:
  1. **The slide must be in place on the very first frame that shows the new card.** Decide the direction and the outgoing card *in the same render* that changes the index, not in an effect afterwards. An effect runs after the browser has already painted the new card in its final spot (and hidden the old one) for a frame, then the slide jumps it back to its start: that's the blink.
  2. **Don't remount cards to restart the animation.** Keep each card's element (stable `key` = item id) and restart the slide by changing its animation. The mock alternates between two identical keyframe sets (`nxInRight` / `nxInRightB`, etc.) on every other slide, since a new animation name restarts it on the same element. Remounting reloads the photos, which also flickers.
- **Check it frame by frame:** the first frame after a click shows the incoming card fully off to the side and the outgoing card still in place. Never the incoming card at 0 with nothing behind it.

### 3f. Champion banner in the deck (off-season)
- Reuse the existing `ChampionBanner` (`holistic/bracket.jsx`, already ported from `handoff_ws_champion`). **No changes to the banner itself.**
- In the deck it **fills the same slot as a story card**: same width and the full slot height (196 in the mock, not its own 156 min-height). Drop its bracket margins (`0 32px 18px`) when it's in the deck.
- It's the first item off-season and moves with the same edge buttons, dots, swipe and slide as any card.

### 3g. Completed playoff bracket card (off-season, rev 3)
The **second** off-season item, right after the champion banner. The full Postseason bracket is ~300px tall and can't fit the 196px slot without making every card taller, so this is a **compact finished bracket built for the slot** (`BracketBanner` in the design source). Same data as the full bracket's finished state; nothing here is interactive except the link.

- **Card:** `surface`, `1px border`, radius `T.r.md`, padding `14px 20px`, flex column, gap 10, fills the slot (`height 100%`).
- **Header row** (baseline-aligned, gap 12): eyebrow `2026 POSTSEASON` (sans 11, `textMuted`), title `Final bracket` (sans 18 / 700, `text`), and on the right **`See the full bracket ›`** (sans 13 / 700, `accent`), which opens the full Postseason bracket.
- **Seven mirrored columns,** equal width (`flex: 1 1 0`): `AL WC · ALDS · ALCS · World Series · NLCS · NLDS · NL WC`.
  - Column label, 22px tall: sans 11 / 700, letter-spacing 0.06em, uppercase, centred, `textMuted`; **`World Series` in `highlightText` (gold)**.
  - Wild card and division columns hold **two** series; LCS and World Series hold **one**, vertically centred.
- **Series cell:** height 36 (two 17px rows + borders), `1px border`, radius 4, `surface`; a 1px `border` line between the rows. Each row: padding `0 6px`, gap 5, `TeamDot` 12px, abbreviation (mono 11), and series wins right-aligned (mono 11, tabular).
  - **Winner:** abbreviation and wins **700**, `text`. **Loser:** 500, `textMuted`, and the row at **62% opacity**.
  - **World Series cell is gold:** `highlightSoft` background, border `highlight` at 60%, divider at 27%, the champion's wins in `highlightText`. Gold is the achievement colour, as on the banner.
  - Tooltip: the series result, e.g. `HOU won 4–2`.
- **Pair spacing:** the two series in a column sit 14px apart (column body 86px tall). A single series sits centred.
- **Connectors,** 18px gaps between columns, 1.5px `borderStrong` (one colour, like the full bracket):
  - WC → DS: two straight lines, one per series.
  - DS → CS: an **elbow** (both division series join, one line on to the LCS); mirrored on the NL side.
  - CS → World Series: one straight line.
- **Accessible name** on the card: `2026 postseason bracket. Houston Astros beat the Phillies 4 games to 2 in the World Series.`
- **Narrow screens** (not mocked): below ~760px the seven columns don't fit. Keep the card in the deck and show just the final four columns (ALCS · World Series · NLCS) with the same cells, plus the link. Flag anything that looks off.

## 4. Data
Each story needs:
`{ id, title, dek, source, publishedAt, url, photo: { mlbId } | { src } | null, clip: { id } | null }`

- **New vs today's In the news:** `dek` and `photo`. The existing rule stands: **title and dek are the source's own words, verbatim and attributed, never rewritten** into our voice.
- **Photo:** where the story is about a player, use MLB's action image (the same service as the champion banner): `https://img.mlbstatic.com/mlb-photos/image/upload/w_760,q_auto:good/v1/people/{mlbId}/action/hero/current`. On error, fall back to the headshot, then to the club logo centred on `surfaceAlt`. **A story with no photo at all still uses the card layout**, with the club logo or a plain `surfaceAlt` panel; never collapse the photo column, or the cards won't line up in the deck.
- **Today's games:** today's schedule, counting `final`, `live` and `scheduled`.
- **Off-season:** the champion data the banner already uses.
- **The `assets/mlb/…` image paths in the design source are local copies for the design canvas only.** The app uses MLB's image URLs.

## 4a. Which photo (rev 4)
**Every action shot shows a player who is in the news.** No random, fixed or decorative player photos anywhere in the deck.

- **Each story names its player:** `player: { mlbId, name }`, the player the story is about (the first player its title or dek names). Stories about a team or the whole league have `player: null`.
- **Today's games → the top story's player.** The top story is the first story in the deck after Today's games. Use that player's MLB action shot. Alt text `{name} in action`.
- **A story card → the news source's own lead photo, with its credit,** when the feed supplies one (`sourcePhoto: { src, credit }`). Show the credit in the footer after the age: `MLB.com  2h  · Photo: {credit}` (sans 12, `textMuted`). Otherwise use the action shot of the story's player.
- **The top story's card never uses the action shot,** because Today's games, right before it, already shows that exact picture. It uses the source photo, or if there isn't one, that player's headshot (`…/headshot/67/current`, `object-position center 6%`). **The same picture never appears on two cards in a row.**
- **No player and no source photo:** the club logo centred on `surfaceAlt` for a team story, the league logo for a league-wide one (as in §4).
- **Off-season** there's no Today's games card, so the top story uses its action shot normally.
- **If the top story has no player** (a team or league story), Today's games falls back to the next story that has one; if none do, the league logo.
- **Photos never set the card's height.** The photo column is `position: relative; min-height 168` and the image fills it absolutely (`inset 0`, `object-fit cover`). A tall image (a headshot or source photo) crops; it must not stretch the card past its slot.
- Today's games keeps its photo for the day unless the top story changes.

## 5. Off-season state
Trigger: the season is over, i.e. the same condition that already shows the champion banner (a decided World Series), until opening day.
- In the news: champion banner first, then the completed bracket card (§3g), then off-season stories (Gold Gloves etc.).
- **Races and Chases are hidden.** The season is over, so there's nothing to race or chase.
- **Following:** nothing is live; each row shows its season line instead of live tiles, e.g. `2026 World Series champions · 93–69 · 1st AL West`, `World Series MVP · .322 · 16 HR · 68 RBI`, `2026: .326 · 53 HR · 131 RBI`.
- Date line: today's date.

## 5a. Resolve the season before drawing In the news (rev 2)
**Bug seen in rev 1:** on load, Home drew the in-season deck (Today's games first) and a moment later replaced it with the champion banner. The page was starting from an **in-season default** and correcting itself once the postseason data arrived.

Fix:
- **There is no default season.** The season state (in-season or off-season) is derived from data: the schedule and the World Series result. Until that data has loaded, the state is **unknown**, not in-season.
- **While the state is unknown, In the news shows a placeholder** the same size as the deck: one 196px slot with `surfaceAlt` background and radius `T.r.md`, plus the stack sheets and dots row space, so nothing below it moves when the real deck arrives. No card content, no edge buttons, no slide.
- **When the state resolves, the deck appears with its first item directly**: the champion banner off-season, Today's games in-season. **No slide animation on this first appearance.** The slide is only for moving between items.
- **The same rule applies to everything that depends on the season:** the section summaries (`2026 World Series champions · …` vs `Today's games · …`), whether Races and Chases are shown, and the Following rows (season lines vs live tiles). None of them may render an in-season version first and then switch. While unknown: Races and Chases headers are not drawn, and Following waits with the rest.
- **Load the season inputs together**, not one after another, so the page isn't stuck behind two round trips. If the World Series request fails, fall back to the schedule alone (no games for weeks after the last postseason game means off-season) rather than showing in-season.
- **Cache the last resolved state** (e.g. in memory or session storage) and use it immediately on return visits within the session, then confirm it when the data arrives. Within a season the answer doesn't change, so return visits never show the placeholder.

## 6. Not in scope / mock-only, do not port
- **The control bar at the foot of the page** (News A/B, Season, Sections). It's a review tool.
- **Option B** (`NewsList`: two cards with up/down arrows) was **rejected** in favour of the one-card stack. It's kept in the file only for the record.
- **The radio-and-label wiring of the controls.** In the design canvas, clicks didn't reach the page's script, so every control is a native radio or checkbox under a `<label>`, driven by a native `change` listener. **In the app, use ordinary buttons** with normal click handlers. Keep the behaviour, not the wiring.
- **The Verlander "source photo" in the mock is his MLB headshot standing in** (the design canvas has no news-source images). In the app it's whatever image the feed supplies.
- All mock data: `HOME_ACC_TODAY`, `HOME_ACC_NEWS_IN`, `HOME_ACC_NEWS_OFF`, `HOME_ACC_FOLLOW_OFF`, and the stories themselves (the Verlander no-hitter and Álvarez trade are invented for the mock).

## 7. Open question
**Swipe direction vs button direction.** Right button = next = slides right, but swipe left = next = slides left (following the finger). The same move slides opposite ways depending on how you trigger it. The design currently has swipes follow the finger; confirm with design before shipping.

## 8. Deltas

### From rev 3 (rev 4)
1. Add `player` (and, where the feed has it, `sourcePhoto` with a credit) to each story, and pick photos by the rule in §4a.
2. Today's games shows the top story's player; the top story's own card switches to its source photo or the player's headshot.
3. Make the photo column fill absolutely so a tall image can't stretch the card.

### From rev 2 (rev 3)
1. Add the completed bracket card as the second off-season item (§3g).
2. Make the deck circular: wrap both ways, always show both edge buttons, always show the stack sheets (§3d). Wrapping keeps the button's slide direction; dots go the short way round (§3e).
3. Apply the two no-flicker rules: decide the slide in the same render as the index change, and keep cards mounted (stable keys) while restarting their animation (§3e).

### From rev 1 (rev 2)
1. Remove any in-season default for the season state; add an `unknown` state (§5a).
2. Render the In the news placeholder while `unknown`, and hold back Races/Chases and the season-dependent summaries and Following rows.
3. Suppress the slide on the deck's first appearance.
4. Load the season inputs in parallel and cache the resolved state for the session.

## Acceptance
- [ ] **On load, In the news never shows Today's games and then swaps to the champion banner (or the reverse).** It shows the placeholder slot, then the correct first item, with no slide. Test on a slow network (throttled to Slow 3G).
- [ ] Section summaries, Races/Chases visibility and Following rows never show an in-season version first in the off-season.
- [ ] Home shows four sections in order: In the news, Following, Races, Chases.
- [ ] Clicking anywhere on a section's header opens or closes it; the chevron rotates 90°.
- [ ] Manage and AL/NL work without toggling their section.
- [ ] Every load opens In the news and closes the other three; reopening the page doesn't restore the last state.
- [ ] A closed section's header shows its summary.
- [ ] In the news shows one card at a time with up to two sheets peeking below; the last card shows none.
- [ ] Every item is the same height; nothing jumps between cards, including the champion banner.
- [ ] Each photo's right edge dissolves into the card with no hard line.
- [ ] The right edge button slides the cards right and the left one slides them left; neither covers the card.
- [ ] **The stack is circular:** right on the last item goes to the first and slides right; left on the first goes to the last and slides left. Both edge buttons always show, and the stack always shows its sheets.
- [ ] **No flicker on any slide,** in either direction or when wrapping: checked frame by frame, the incoming card never appears in place before sliding, and photos don't reload.
- [ ] Dots jump to an item, and the counter reads `n of N`.
- [ ] A horizontal swipe changes the card; vertical scrolling over the card still scrolls the page.
- [ ] With reduced motion on, cards change with no slide.
- [ ] ▶ Highlights appears only on stories with a clip and plays it.
- [ ] Titles and deks match the source verbatim, with source and age shown.
- [ ] **Every action shot is of a player in the news.** Today's games shows the top story's player; that story's own card shows its source photo (with credit) or the player's headshot, never the same action shot. No picture appears on two cards in a row.
- [ ] A tall photo crops inside its column; every card stays the slot height.
- [ ] Off-season: the champion banner leads In the news at full slot size, then the **completed bracket** card: seven columns, winners bold, the World Series cell gold, connectors drawn, and **See the full bracket ›** opens the full bracket; Races and Chases are hidden; Following shows season lines with nothing live.
