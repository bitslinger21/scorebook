# Backend: live move events for follow alerts

**Rev 1 · Dec 13, 2026.** Hand this to Claude Code in the **`baseball-realtime` backend** repo. Adds socket events so the app can alert people about moves involving what they follow, on any page, without polling. **Backend only.** Frontend: `handoff_follow_alerts`.

Follows are **device-local** (no accounts), so the server **broadcasts** new moves and status changes and each device matches them against its own follows. Nothing per-user is stored server-side.

## §1 Events (on the existing `/realtime` namespace)
```ts
// emitted after each transactions ingest that stored NEW rows (not re-upserts)
'transactions:new' → { items: TransactionDto[]; at: string }        // same DTO as GET /api/transactions, incl. type, emphasis
// emitted when a player's availability changes (IL / away list on or off, sent down, called up)
'player:status'   → { mlbId: number; status: PlayerStatusDto; at: string }   // PlayerStatusDto from handoff_api_unavailable
```
- Include **every major-league-relevant row** (same filter as the league feed) **plus** injury and away-list rows, which the feeds exclude: the alert rules decide what to show, not the server.
- Elected free agency, releases and non-tenders are included (they're `roster` rows).
- Batch: one `transactions:new` per ingest run, max 200 items; split if larger.
- **No replay on connect.** Add `GET /api/transactions/since?at=ISO` (max 7 days back, newest first, same filter as above) so a device that was offline can catch up on reconnect.
- Ingest cadence: confirm the in-season run is ≤ 60 s and off-season ≤ 5 min (alerts are only as fresh as the ingest). Report the actual values.

## §2 Tests
New rows emit once (re-upserts don't); injury/away rows included; batch split; `since` returns the same filter and respects the 7-day cap; status event fires on IL placement and activation.

## §3 Report
Ingest cadence in and out of season, event payload sizes on a busy day (e.g. a deadline day fixture), and the published client version (regenerate with the event types).

## Definition of done
- [ ] Both socket events live and documented; `GET /api/transactions/since` live.
- [ ] Tests pass; client package regenerated and published; report written.
