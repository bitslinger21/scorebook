# Home: accordion sections + In the news card stack

**Rev 1 · Nov 21, 2026.** Re-lays out Home as four stacked accordion sections and turns In the news into a one-card stack with photos. Design source: `holistic/home-accordion.jsx` (`HomeAccordionScreen`). Preview page: `Home - In Season.html` at the project root. **Port the layout values verbatim.**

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
- **Off-season:** the **World Series champion banner** first (§3e), then off-season stories. No Today's games card, because there are no games.

**Today's games card:** eyebrow `TODAY`, title `Today's games`, body summarising the slate, e.g. `Seven games are scheduled for today. Three are already over, three are in progress and one has yet to start.` (count finals, live and not-yet-started from today's schedule; write the numbers out in words). The footer link `See the list of games ›` goes to the Games page, sans 13 / 700, `accent`, right-aligned. The photo is any action shot; in the mock it's Kyle Tucker.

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
- **Stack:** behind the current card, one "sheet" per card still to come, **max two**. Each sheet is `surface` + `1px border` + radius `T.r.md` + `0 1px 2px rgba(0,0,0,.05)`, inset **12px per level** on each side and peeking **8px per level** below the card. The stage gets `padding-bottom` = 8 × sheets. On the last card there are no sheets.
- The current card has `box-shadow 0 2px 6px rgba(0,0,0,.06)` and its frame clips the slide (`overflow hidden`, radius `T.r.md`).
- **Edge buttons:** solid strips in the gutters **beside** the card, never over it: 30px wide, full card height, `surfaceAlt` background, `1px border`, radius `T.r.md`, a 9×14 chevron stroke 2 in `textMuted`. Hover: `accentSoft` background, `accent` chevron. The **right** button goes to the next item and the **left** to the previous. **Hide the left button on the first item and the right one on the last.** They're always visible, not hover-revealed, because they sit in empty gutters and touch has no hover.
- **Dots + counter**, centred 12px under the deck: 8px dots (1.5px `textMuted` ring, current filled `text`), each one jumps to its item, then `1 of 3` in mono 12 `textMuted`. Hidden when there's only one item.
- **Swipe:** a horizontal swipe on the card (more than 50px, and more horizontal than vertical by 1.5×) moves one item: swipe left = next, swipe right = previous. Use `touch-action: pan-y` so vertical page scroll still works.
- **Keyboard:** left/right arrows move between items when the deck has focus.

### 3e. Transition: horizontal slide that follows the button
- **Right button → the cards slide to the right:** the current card exits off the right edge (`translateX(0 → 100%)`) while the next one enters from the left (`translateX(-100% → 0)`).
- **Left button → the cards slide to the left:** the current card exits left (`0 → -100%`) while the previous one enters from the right (`100% → 0`).
- **Swipe follows the finger:** swipe left slides left, swipe right slides right. *(Open question, §7.)*
- **Dots:** forward jumps slide right, backward jumps slide left, matching the buttons.
- Duration **380ms**, easing `cubic-bezier(.2,.7,.2,1)`. Both cards are visible for the duration; the frame clips them.
- `prefers-reduced-motion: reduce` → no slide; the card just changes.

### 3f. Champion banner in the deck (off-season)
- Reuse the existing `ChampionBanner` (`holistic/bracket.jsx`, already ported from `handoff_ws_champion`). **No changes to the banner itself.**
- In the deck it **fills the same slot as a story card**: same width and the full slot height (196 in the mock, not its own 156 min-height). Drop its bracket margins (`0 32px 18px`) when it's in the deck.
- It's the first item off-season and moves with the same edge buttons, dots, swipe and slide as any card.

## 4. Data
Each story needs:
`{ id, title, dek, source, publishedAt, url, photo: { mlbId } | { src } | null, clip: { id } | null }`

- **New vs today's In the news:** `dek` and `photo`. The existing rule stands: **title and dek are the source's own words, verbatim and attributed, never rewritten** into our voice.
- **Photo:** where the story is about a player, use MLB's action image (the same service as the champion banner): `https://img.mlbstatic.com/mlb-photos/image/upload/w_760,q_auto:good/v1/people/{mlbId}/action/hero/current`. On error, fall back to the headshot, then to the club logo centred on `surfaceAlt`. **A story with no photo at all still uses the card layout**, with the club logo or a plain `surfaceAlt` panel; never collapse the photo column, or the cards won't line up in the deck.
- **Today's games:** today's schedule, counting `final`, `live` and `scheduled`.
- **Off-season:** the champion data the banner already uses.
- **The `assets/mlb/…` image paths in the design source are local copies for the design canvas only.** The app uses MLB's image URLs.

## 5. Off-season state
Trigger: the season is over, i.e. the same condition that already shows the champion banner (a decided World Series), until opening day.
- In the news: champion banner first, then off-season stories (Gold Gloves etc.).
- **Races and Chases are hidden.** The season is over, so there's nothing to race or chase.
- **Following:** nothing is live; each row shows its season line instead of live tiles, e.g. `2026 World Series champions · 93–69 · 1st AL West`, `World Series MVP · .322 · 16 HR · 68 RBI`, `2026: .326 · 53 HR · 131 RBI`.
- Date line: today's date.

## 6. Not in scope / mock-only, do not port
- **The control bar at the foot of the page** (News A/B, Season, Sections). It's a review tool.
- **Option B** (`NewsList`: two cards with up/down arrows) was **rejected** in favour of the one-card stack. It's kept in the file only for the record.
- **The radio-and-label wiring of the controls.** In the design canvas, clicks didn't reach the page's script, so every control is a native radio or checkbox under a `<label>`, driven by a native `change` listener. **In the app, use ordinary buttons** with normal click handlers. Keep the behaviour, not the wiring.
- All mock data: `HOME_ACC_TODAY`, `HOME_ACC_NEWS_IN`, `HOME_ACC_NEWS_OFF`, `HOME_ACC_FOLLOW_OFF`, and the stories themselves (the Verlander no-hitter and Álvarez trade are invented for the mock).

## 7. Open question
**Swipe direction vs button direction.** Right button = next = slides right, but swipe left = next = slides left (following the finger). The same move slides opposite ways depending on how you trigger it. The design currently has swipes follow the finger; confirm with design before shipping.

## Acceptance
- [ ] Home shows four sections in order: In the news, Following, Races, Chases.
- [ ] Clicking anywhere on a section's header opens or closes it; the chevron rotates 90°.
- [ ] Manage and AL/NL work without toggling their section.
- [ ] Every load opens In the news and closes the other three; reopening the page doesn't restore the last state.
- [ ] A closed section's header shows its summary.
- [ ] In the news shows one card at a time with up to two sheets peeking below; the last card shows none.
- [ ] Every item is the same height; nothing jumps between cards, including the champion banner.
- [ ] Each photo's right edge dissolves into the card with no hard line.
- [ ] The right edge button slides the cards right and the left one slides them left; neither covers the card.
- [ ] The left button is hidden on the first item and the right one on the last.
- [ ] Dots jump to an item, and the counter reads `n of N`.
- [ ] A horizontal swipe changes the card; vertical scrolling over the card still scrolls the page.
- [ ] With reduced motion on, cards change with no slide.
- [ ] ▶ Highlights appears only on stories with a clip and plays it.
- [ ] Titles and deks match the source verbatim, with source and age shown.
- [ ] Off-season: the champion banner leads In the news at full slot size; Races and Chases are hidden; Following shows season lines with nothing live.
