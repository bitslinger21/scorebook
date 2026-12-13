# Site footer: data attribution and disclaimer (frontend)

**Rev 1 · Dec 13, 2026.** Hand this to Claude Code in the **frontend** repo. Adds one footer, the same on **every page** of the app. **Frontend only.** Design: `SiteFooter` in `holistic/shared.jsx`, shown on Home, the player page and the three team pages in the included design files.

## 1. Content
Two lines on the left, one on the right:

```
Data © {year} MLB Advanced Media, L.P. Not affiliated with or endorsed by Major League Baseball or MLB Advanced Media.
Team names, logos and player images are trademarks of their respective owners.                    © {year} Scorebook
```

- `{year}` = the current calendar year, computed at render (never hard-coded).
- Plain text; no links yet (there are no Terms / Privacy / Data sources pages to link to).
- **Keep the wording in one place** (a constants file or i18n string), so it can be changed without touching layout. The wording is provisional until the MLB data-licence terms are checked; they may prescribe exact text.

## 2. Placement
- **Every page and every state**: Home (in season, off-season, lockout), Games, game view, Teams, team page tabs, Standings, Leaders, player page tabs, search results, settings, error and empty pages.
- **Below all page content**, at the bottom of the scrolling page: not fixed, not sticky, never over content.
- Rendered once by the app's page layout/shell, not page by page, so new pages get it automatically.
- **Not** inside modals, drawers, the Baseball IQ panel or the nav drawer.

## 3. Style
- Full-width band: `1px` top border in `border` (`#cfc8b4`), margin-top 8.
- Inner row aligned to the page's content column (same max-width and side padding as the page: 1240 on Home and team pages, 1400 on the player page; side padding 28), padding `18px` top, `26px` bottom.
- Flex row, `align-items: flex-end`, gap 24, wraps: left block `flex: 1 1 420px`; right `© {year} Scorebook` `white-space: nowrap`. On narrow screens the right line wraps under the left block.
- Text: sans 12 / line-height 1.55, `textFaint` (`#6f685f`), no bold, margins 0. Must stay legible (AA contrast on the page background); don't fade it further.
- Semantics: `<footer role="contentinfo">`, two `<p>` on the left.

## 4. Mock-only
- The design repeats the footer by hand in the three static team pages (`.sitefoot`); in the app it's one component in the layout.
- The design pages are mock-ups; only the footer is in scope here.

## Acceptance
- [ ] Footer appears once at the bottom of every page and page state listed in §2, and in none of the overlays.
- [ ] Year is computed; wording comes from one constant.
- [ ] Aligned to each page's content column; wraps cleanly on narrow screens; text legible.
