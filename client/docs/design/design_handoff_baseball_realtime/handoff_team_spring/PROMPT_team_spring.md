# Team page: Spring tab (frontend)

**Rev 2 · Dec 16, 2026** (rev 1 Dec 13). Rev 2 drops the Top-30 prospect tag: MLB's data has no prospect rankings, and no other source is in scope. Hand this to Claude Code in the **frontend** repo **after** `handoff_api_spring` (backend). Adds a **Spring** tab to the team page. **Frontend only.** Design: `Team Page - Spring.html` (use its **Mock · lockout** switch).

## 1. When
- Tab order: Overview · Schedule · Transactions · **Spring**. Shown only while `GET /api/team/:teamId/camp` returns data (from the first invitations, about January, to Opening Day); hidden otherwise. Tab links on the other team tabs update to match.

## 2. Header stats (this tab's set)
`In camp {inCamp}` / `players invited` · `Invitees {invitees}` / `non-roster` · `40-man {fortyMan}` / `{fortyManOpen} open` · `First game {Mon D}` / `vs {OPP} · {site city}` (omit if no spring schedule yet). Same stat styling as the other tabs.

## 3. Lockout notice
When league status `lockout.active`: a gold notice (`#fbf3df` / `#e6d3a1`, label `Lockout.` in `#7a5c0e`) above the content: `Until a new labor deal, only non-roster invitees and minor leaguers can report. Players on the 40-man roster are locked out of camp, and spring games are on hold.` Every 40-man player gets a neutral `Locked out` tag. The camp-dates box adds `These dates hold only if a deal is reached in time.`

## 4. Camp roster (left, max ~900px)
- Four groups: **Pitchers · Catchers · Infielders · Outfielders**. Group header: label (15 / 700) + mono 12 `textMuted` `{n} in camp · {k} invitees`, 1px rule under.
- Grid `repeat(auto-fill, minmax(230px, 1fr))`, gap 8. Player tile: 30×38 headshot (shared `Headshot`, photo or initials, club band) · name (13.5 / 700, link to player) · meta (11 / 600 uppercase): `{pos} · #{number}` (no number for invitees without one) + tags.
- **40-man players:** solid tile (`surface`, 1px `#e0dccd`). **Invitees:** transparent tile with a **dashed** `borderStrong` border and an `Invitee` tag (dashed). Order: 40-man first, by number; then invitees by name.
- **No prospect tag** (rev 2): there's no ranking source. Remove any prospect-rank code and the `prospectRank` field use.
- Under the groups: `Dashed = non-roster invitee (on a minor-league deal, invited to big-league camp).`

## 5. Right column (340px; stacks under the roster below 980px)
- **Roster battles** box (only if any): eyebrow `Roster battles`, title `Spots up for grabs`; each battle: title (13.5 / 700) and candidates (12.5 `textMuted`, ` · ` separated; invitees with the `Invitee` tag; names link when `mlbId`).
- **Camp dates** box: eyebrow `Camp dates`, title = site (`West Palm Beach, FL`); rows mono date (`~` when approximate) + label.

## 6. Mock-only
- Players are a sample; the invitees (Whitaker, Ocampo, Pell, Reyna, Lind, Barrow, Halley) and the battles are **fictional**; counts and the Feb 14 / Mar 22 dates are illustrative.
- The Mock · lockout switch (the app uses league status).

## Acceptance
- [ ] Tab appears only while camp data exists; header stats per §2.
- [ ] Groups, ordering, solid vs dashed tiles, Invitee tag per §4; no prospect tag.
- [ ] Battles and camp dates per §5; lockout notice and `Locked out` tags only during a lockout.
