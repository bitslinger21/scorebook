# Handoff: Home accordion + In the news card stack

**Nov 21, 2026 · Rev 1.** Read **`PROMPT_home_accordion.md`**; it is the spec. This README is the index.

## What changes
- Home becomes four stacked accordion sections: **In the news · Following · Races · Chases**. In the news is open on every load; the others start closed and show a one-line summary.
- **In the news** is a one-card stack with photos: edge buttons, dots and swipe move between cards, with a horizontal slide that follows the button.
- **Off-season:** the World Series champion banner leads In the news at full card size; Races and Chases are hidden; Following shows season lines.
- The rows inside Following, Races and Chases are unchanged.

## Gating
| Part | Gated? |
|---|---|
| Accordion layout, deck, slide, off-season state | No |
| News stories with a **photo** and **dek** | **Yes**: needs those two fields from the news feed (§4) |

## Files
| File | Role |
|---|---|
| `PROMPT_home_accordion.md` | The spec |
| `holistic/home-accordion.jsx` | Design source: `HomeAccordionScreen`, `AccSection`, `StoryCard`, `NewsDeck`, `useSlide` |
| `Home - In Season.html` | Preview page: open it in a browser (it loads React and Babel from unpkg) |
| `holistic/home.jsx` | **Reference only, already ported:** `RailRow`, `RaceCard`, `ChaseCard`, `ManagePanel` |
| `holistic/bracket.jsx` | **Reference only, already ported:** `ChampionBanner` |
| `holistic/shared.jsx`, `holistic/home-data.jsx` | Tokens and mock data, so the preview runs |
| `assets/` | Wordmark plus local copies of MLB logos and photos, for the preview only (the app uses MLB's image URLs) |

The preview's foot bar switches News A/B, Season and Sections for review; it is not part of the design.

## The three things most likely to be undone by accident
1. **The edge buttons sit beside the card, not over it.** Over the card, the right one covered the Highlights button.
2. **Every item fills the same slot.** Without it the deck jumps between cards and the stack shows under the shorter champion banner.
3. **The slide follows the button.** Right button slides right, left button slides left. Swipe direction is an open question (prompt §7).

## Mock-only, do not port
The foot control bar, Option B (`NewsList`, rejected), the radio-and-label wiring of controls (a design-canvas workaround: use normal buttons in the app), the local `assets/mlb/…` image copies (use MLB's image URLs), and all `HOME_ACC_*` mock data.
