# Alerts for your follows (frontend)

**Rev 3 · Dec 17, 2026** (rev 1 Dec 13, rev 2 Dec 16). **Rev 3 adds waiver claims** (§1, §6): a followed player claimed off waivers counts as a move and pops up, like a trade; a followed club's claims go to the tray. If rev 2 is built, do those rows only. Rev 2 answered the developer's four questions up front (§0) and adds grouping (§3a) and dismiss/clear (§3b). The backend (`transactions:new`, `player:status`, `GET …/transactions/since`) is live; use its real paths. Hand this to Claude Code in the **frontend** repo **after** `handoff_api_follow_alerts` (backend) is built. Extends the shipped alerts (direction C: bell pill, tray, bottom-right pop-up; in-app only) with alerts about **moves involving what you follow**. **Frontend only.**

Design: `Alerts - Follows.html` and `holistic/alerts.jsx` (`FOLLOW_ALERTS`, `TrayCF`, `ToastFollow`, `FollowAlertSetting`).

---

## 0. The four questions, answered
1. **How an alert appears:** all three, by weight. A **pop-up** (the shipped bottom-right card) only for big moves (§2); every follow alert also lands in the **tray** under a new **Your follows** group (§3); the **bell** shows ` · {k} new` (§4). No new surface.
2. **What's in it:** face (headshot or club logo), name, a status pill, one plain line, when, and a link (§1 table, §3). The pop-up adds the from → to logos (§2).
3. **Several followed players:** one alert per player, but **one tray row per trade** when several followed players are in the same trade, and **never more than one pop-up per burst** (§3a).
4. **Dismiss / review missed:** ✕ or Later on the pop-up lands it in the tray; opening the tray marks follow alerts read; rows can be removed one by one or all at once; anything that happened while away is fetched on reconnect and lands in the tray quietly, never as a pop-up (§3b, §7).

## 1. What fires
Match `transactions:new` items and `player:status` events against the device's follows (player by `mlbId`; club by team **id**, never abbreviation).

**Players you follow:**
| Move | Pill | Line (after the name) | Pop-up? |
|---|---|---|---|
| Traded | `Trade` (blue) | `traded to the {Club}` | **Yes** |
| Claimed off waivers (rev 3) | `Claimed` (blue) | `claimed off waivers by the {Club}` | **Yes** (he changes clubs, like a trade) |
| Signs with a club (`signing`) | `Signing` (green) | `signed with the {Club}` | **Yes** if it's a new club; re-signing: tray only |
| Elected free agency · released · non-tendered | `Free agent` (neutral) | `became a free agent` / `released by the {Club}` / `non-tendered by the {Club}` | No |
| DFA'd | `DFA` (neutral) | `designated for assignment by the {Club}` | No |
| Called up / selected | `Called up` (green) | `called up from {Level}` | No |
| Sent down (optioned / outrighted) | level, dashed (`Triple-A`) | `optioned to {Team}` | No |
| IL placed / transferred | `10-day IL` etc. (gold) | `placed on the {list} · {injury}` | No |
| IL activated | `Activated` (green) | `activated from the {list}` | No |
| Paternity / bereavement / restricted on/off | list name (blue-grey) / `Back` (green) | `placed on the {list}` / `back from the {list}` | No |

**Clubs you follow:** their **trades** (`Trade`, line `acquired {pos} {Name} from the {Club}` / `traded {pos} {Name} to the {Club}`; **pop-up yes**) and **free-agent signings** (`Signing`, line `signed {pos} {Name}`; tray only) and **waiver claims** (rev 3: `Claimed`, line `claimed {pos} {Name} off waivers from the {Club}`; tray only). Nothing else for clubs.

- If a player and his club are both followed, one alert (the player's).
- A trade involving several followed players: one alert per player; one pop-up max (the first), the rest in the tray.
- **Lockout:** nothing to fire (moves are frozen); no special state.

## 2. Pop-up (big follow moves only)
Same component, position, countdown, hover-pause and landing behaviour as the shipped pop-up (bottom-right, ~8 s, lands in the tray). Content:
- Eyebrow `Your follows · Trade` (or `· Signing`) in `accent`, time in mono `textMuted`.
- 52px headshot; title sans 17 / 700: `{Name} traded to the {Club}` / `{Name} signs with the {Club}` / `{Club} acquire {Name}`.
- The move as a picture: `from` logo → `to` logo (26px), mono `→`.
- Sub: from MLB's sentence, the part after the clubs (e.g. `From the Cubs for OF Nick Doe and two prospects`); if that can't be split cleanly, show MLB's sentence verbatim.
- Buttons: **See the move →** (primary) · **Later**.
- Never more than one pop-up at a time; a pop-up for a live story (no-hitter etc.) wins and the follow move goes straight to the tray.

## 3. Tray
- New group **Your follows** between **Live stories** and **Earlier tonight**: eyebrow `Your follows`, `{n} new` in `accent` mono when any are unread, right `Last 7 days`.
- Row: 30px face (headshot; club logo for a club) · name (13.5 / 800) + pill (sm) · line (13 `textMuted`, one line, ellipsis) · right: `{Today|Yesterday|Mon} · {time}` mono 11.5 and the link (`Player →` / `Moves →`).
- Unread: 7px `accent` dot before the name; opening the tray marks them read.
- Kept **7 days**, newest first, max 30.
- Empty: the group is hidden.

### 3a. Grouping (rev 2)
- **Same trade, several followed players** (same date and same MLB sentence, or the same trade id if the backend exposes one): **one tray row**: face = the first player's headshot, name line = `Kyle Tucker, Nick Doe`, pill `Trade`, line `traded to the Dodgers` (or MLB's sentence if they went to different clubs). One pop-up for it, naming the first player and `+1 more`.
- **A followed player and his followed club in the same move:** one alert (the player's).
- **Bursts** (several follow alerts from one `transactions:new` event, a busy deadline day, or catch-up): at most **one pop-up** (the first big one; none for catch-up); the bell pulses once; all of them go to the tray individually (apart from same-trade grouping).
- Otherwise no grouping: one row per alert, newest first.

### 3b. Dismissing and reviewing (rev 2)
- **Pop-up:** ✕ or **Later** lands it in the tray immediately; left alone it fades into the tray after ~8 s (hover pauses), as shipped.
- **Read:** opening the tray marks every follow alert read (dots go, `· k new` clears).
- **Remove one:** a ✕ appears on a follow row on hover/focus (always visible on touch); removes it from the tray.
- **Clear all:** a `Clear` link at the right of the **Your follows** header (replacing `Last 7 days` while there are rows; `Last 7 days` moves under it as a caption) removes all follow rows.
- **Older than 7 days** fall off on their own.
- **Missed while away:** §7 catch-up; they arrive read = false, in the tray only, with their real times.

## 4. Bell
The pill keeps `{n} live` and adds ` · {k} new` (mono, `textMuted`) when there are unread follow alerts. With no live stories it reads `{k} new` alone. Pulse once when a follow alert lands, like live stories.

## 5. Tap targets
- Player: the player page. For trades, signings, free agency and DFAs: **History → Moves**; otherwise the default tab (the status line explains it).
- Club: the team page **Transactions** tab.

## 6. Setting
In **Following → Manage**, a radio group **Alerts for your follows**:
- **All moves** (default) — everything in §1.
- **Trades & signings** — only the pop-up-class moves (incl. waiver claims of a followed player) plus signings/re-signings, club signings and club claims.
- **Off** — no follow alerts; live stories unaffected.
Stored on the device with the follows.

## 7. Catch-up
On reconnect (or app start), call `GET /api/transactions/since?at={last seen}` (≤ 7 days) and run the same matching. Catch-up alerts go to the tray only — **never** a pop-up for something that happened while away.

## 8. Mock-only
- All follow moves in the design are **invented** (Tucker's trade matches the Home deadline mock, his IL stint the Following mock; Pressly's trade, Peña's activation and Brown's paternity list are illustrative).
- The static board page and the progress bar frozen at 62%.

## Acceptance
- [ ] Rules per §1, matched by ids; one alert per player; club alerts only for trades and signings.
- [ ] Pop-up only for trades / new-club signings / club trades; live stories take priority; catch-up never pops up.
- [ ] Tray group with unread dots, 7-day retention; bell shows `· k new`.
- [ ] (rev 3) Waiver claims: followed player → pop-up; followed club → tray.
- [ ] (rev 2) Same-trade grouping; one pop-up per burst; remove-one and Clear; catch-up lands quietly.
- [ ] Taps go to Moves / Transactions as §5; setting works and persists.
