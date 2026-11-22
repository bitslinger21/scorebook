# Game view: at-bat outcome in the pitch-by-pitch + feed-badge label placement

**Rev 1 · Oct 31, 2026.** Two independent changes; port them as two PRs. Both are ungated: they use only feed data the app already has (`isFinalPitchOfAtBat`, the normalized play event, runner movement, the per-pitch score).

Design reference: `review-game-v2.html`. Use the dashed **"Mock: at-bat just ended"** button above the two columns. It cycles through **single → grand slam → off**. Code: `holistic/game-v2.jsx` → `PitchByPitchV2` / `LivePitchTable`, and `holistic/shared.jsx` → `ScorebookCell`. **Port the layout values verbatim.**

---

## Part A · At-bat outcome row in the pitch-by-pitch

**Problem.** When an at-bat ends, the canvas currently shows the next batter at once, so the result can only be found in Earlier at-bats. A viewer following pitch by pitch has to look away to learn what happened.

**Fix.** The finished at-bat **stays in the canvas** and its pitch table closes with an outcome row. The viewer reads the result where they are already looking.

### A1. When it shows
- **Trigger:** the pitch with `isFinalPitchOfAtBat` arrives (the same signal Oct 19 used to close the at-bat).
- **Ends:** the next batter's **first pitch** arrives, or a pinch-hitter / lineup refresh re-inits the at-bat. Then the canvas swaps to the new batter and the finished at-bat drops to the top of Earlier at-bats, as it does today.
- **Amends Oct 19.** The pre-staged next batter no longer takes the canvas header the moment the at-bat ends. He is named in the `UP NEXT` line (A3) until his first pitch.
- **3rd out (not game-ending):** the outcome row shows. Then the half-inning transition (Due Up) takes over on its existing trigger. No `UP NEXT` line, because the Due Up tile owns that job.
- **Game-ending play** (walk-off, or the 3rd out with the game decided): the outcome row shows with **no `UP NEXT` line**. **Hold it for 6s, or until the viewer taps or scrolls, then hand off to Scout** as Oct 19 specifies. Without the hold, the biggest play of the game is the one the viewer never sees in the feed.

### A2. Canvas header (the finished at-bat)
- The `LIVE` pill is **removed**.
- The badge changes from the empty rust-dashed live cell to the **finished** `ScorebookCell` (`codeIn`, 44px, built from the result as in Earlier at-bats). Example: `1B` on the first-base path, or `HR` with the green fill.
- The summary changes to the finished form, e.g. `Single to LF · 1-1`.
- Everything else in the header (inning, team logo, order spot, name link) is unchanged. The canvas keeps its rust left edge until the swap.

### A3. Outcome row (closes the pitch table)
The last pitch row keeps its `positive` tone. Below it, one full-width row (`colSpan` 6) with no label (the word "RESULT" was tried and dropped):
- Container: `margin-top 6`, **`border-top 2px solid ink`**, padding `10px 0 2px 12px`, flex, `align-items center`, `flex-wrap wrap`, column-gap 10, row-gap 6.
- **Outcome**, sans 15 / 700, `text`: a plain-language sentence. `Bregman singles to left field`, `Bregman hits a grand slam to left field`, `Freeman strikes out swinging`, `Peña grounds out, shortstop to first`.
- **Detail**, sans 13, `textMuted` (optional): runner movement and hit facts. `Happ scores · Suzuki to 2nd`, `425 ft · walk-off`. Leave it out when there is nothing to say (a bases-empty K).
- **Scoring chip** (only when runs scored): the **same pill** as Earlier at-bats, `N run(s) score │ HOU 8 – 6 CHC`, in `positiveSoft` with a `positive` border at 20%, the label sans 11 / 700 `positive`, and the score mono 11 / 600 `text`, standard dash format.

**`UP NEXT` line** (not after a 3rd out or game-ending play):
- `margin-top 10`, padding `8px 0 0 12px`, **`border-top 1px dashed borderStrong`**, flex, gap 8, sans 13 `textMuted`.
- Soft `UP NEXT` pill (same style as `DUE UP`, 10px), `OrderSpot`, the batter's name 600 `text`, then `· Today 1-for-3`.
- The next batter comes from the existing pre-stage logic (lineup cycle, preferring MLB `linescore.offense`).

### A4. Scroll
When the outcome row lands, the canvas's own scroller jumps to the bottom (`scrollTop = scrollHeight`) so the row is in view, because a long at-bat may have pushed it below the fold. **Respect the Live follow/break rule:** if the viewer has broken follow (the Jump-to-live pill is showing), don't scroll.

### A5. Data
| Field | Source |
|---|---|
| Outcome sentence | the normalized play event + fielder(s) (the same data F-005 / F-006 use for out codes). Write it in the present tense with the batter's last name. |
| Detail | MLB `runners[]` for movement (`X scores`, `Y to 2nd`) + `hitData.totalDistance` for HRs. Add `walk-off` when it applies. |
| Scoring chip | runs on the play + the score after the play (already on the wire per pitch, BUG-024). |
| Up next | the existing pre-stage. |

### A6. Scout mode
The **same row**, shown when the replay marker sits on an at-bat's final pitch. In Scout, `UP NEXT` names whoever actually batted next (known, not projected). No hold timer and no Scout handoff, because you are already in Scout. *(Not mocked in Scout; it's the same component.)*

### A7. Acceptance
- [ ] When an at-bat ends, the finished at-bat stays in the canvas with an outcome row under its last pitch.
- [ ] There's no "RESULT" label. The row starts with the outcome sentence above a 2px ink rule.
- [ ] The header loses `LIVE`, and the badge shows the finished result.
- [ ] The green scoring chip appears only when runs scored, and it matches the Earlier at-bats chip exactly.
- [ ] `UP NEXT` names the next batter, except after a 3rd out (Due Up takes over) or a game-ending play.
- [ ] On the next batter's first pitch, the canvas swaps and the finished at-bat is first in Earlier at-bats.
- [ ] A walk-off holds the row for about 6s or until a tap or scroll, then goes to Scout.
- [ ] The row scrolls into view unless follow has been broken.
- [ ] Scout shows the same row on an at-bat's final pitch.

Mock-only, do not port: the "Mock: at-bat just ended" button and the `ENDED` sample table. The grand-slam sample is a **visual sample only**: the mock has runners on 1st & 2nd, so a real slam there is impossible.

---

## Part B · Feed-badge result label placement (`ScorebookCell codeIn`)

**Problem.** In the 44px feed badge (Earlier at-bats + canvas header), the result code was offset outward at 14px and landed **on the base itself** (e.g. `1B` sat on first base).

**Fix: where the code goes.**
- **Batter reached base:** the code sits **outside the diamond, next to the base path his own plate appearance ended on**, centred on that path's midpoint with a clear gap.
  - `1B`, `BB`, `IBB`, `HBP`, reached on error / FC → the **home → 1st** path.
  - `2B` → the **1st → 2nd** path.
  - `3B` → the **2nd → 3rd** path.
- **Home run:** centred in the diamond.
- **Out (`K`, `6-3`, `F8`, `L8`…):** centred in the diamond.

**Fix: the geometry** (diamond viewBox 0 0 44 44, points home 22,41 · 1st 41,22 · 2nd 22,3 · 3rd 3,22):
- Start at the segment midpoint, and move outward along the segment's normal (1st path ↘, 2nd ↗, 3rd ↖).
- **Offset = 2 (half the 4-unit stroke) + 2.5 (gap) + the label box's half-extent along the 45° normal**, where `halfExtent = ((0.6·fs·len)/2 + (0.72·fs)/2) / √2`. This keeps the box's **nearest corner**, not its centre, 2.5 units off the stroke, so `1B` and `HBP` get the same visual gap.
- **Size:** 11 units for 1–2 characters, 10 for 3+. Centred codes (HR, outs) keep 14 / 11.
- **Style:** mono 700, letter-spacing −0.02em, ink (muted when the cell is muted), with a 2.6 stroke halo in the cell's background colour (`paint-order: stroke`).
- The `<svg>` needs **`overflow: visible`** in `codeIn` mode, because outside labels extend past the diamond's box. 2B and 3B labels reach the cell edge. If that ever clips in a tighter container, widen the badge rather than shrinking the text.

**Scope.** Only the compact feed badge (`codeIn`). The batter-card row and the scorecard grid keep their code below the diamond / in the foul ground (F-006), unchanged.

### B · Acceptance
- [ ] `1B` / `BB` / `HBP` sit beside the home → 1st path, not on the base, with a visible gap from the line.
- [ ] `2B` sits beside the 1st → 2nd path, and `3B` beside the 2nd → 3rd path.
- [ ] `HR` and every out code are centred in the diamond.
- [ ] Nothing is clipped in Earlier at-bats or the canvas header.
