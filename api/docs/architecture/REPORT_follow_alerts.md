# Report: live move events for follow alerts (`handoff_api_follow_alerts` rev 1)

Dec 13, 2026. Client package **`@bitslinger21/scorebook-client` 1.0.63**: the event payload types `TransactionsNewEventDto` and `PlayerStatusEventDto`, and `TransactionsApi.transactionsGetSince(at)`.

## Needs a decision: the ingest isn't as fresh as the spec asks
The spec says alerts need the ingest to run every **60 s or less in season** and **5 min or less off-season**. It actually runs:

| When | Interval |
|---|---|
| 8 AM – midnight ET in the busy windows: World Series end → Dec 31, the trade-deadline window, Opening Week | **15 min** (`TRANSACTIONS_FAST_MIN`) |
| Everything else: the regular season outside the deadline window, Jan–Mar outside Opening Week, overnight | **60 min** (`TRANSACTIONS_SLOW_MIN`) |

So in season, an alert can be up to an hour late, and up to 15 minutes in the busy windows.

Both intervals are environment settings in whole minutes, so 1 minute is possible. But each run fetches a week of MLB transactions through the relay: about 1,440 calls a day at one-minute intervals, plus player look-ups for changed moves. I haven't changed the cadence; it's an ops decision.

## §1 What was built
**`transactions:new`** on `/realtime` sends `{ items: TransactionDto[], at }`.
- **When:** after each ingest that stored rows for the **first** time. A re-upsert of a changed row isn't new, so it never alerts twice.
- **Which moves:** every major-league-relevant move of the feeds' types (the league feed's filter), plus injuries, which the feed leaves out. Elected free agency, releases and non-tenders are `roster` moves, so they're included.
- **Away lists (new type `away`):** paternity, bereavement and restricted moves at the major-league level are included as `type: 'away'`, with `awayList` set and the list phrase as `emphasis` ("bereavement list"). They're still stored untyped, so `GET /api/transactions` and the team feeds never return them (tested).
- **Order and size:** newest first, at most 200 items per event; a larger ingest sends several.

**`player:status`** sends `{ mlbId, status: PlayerStatusDto, at }`, one per player.
- **Which players:** those whose new moves are injured-list (on, off or transferred), away-list (on or off), or majors ⇄ minors (option, outright, recall, selection).
- **The status itself** comes from the availability service after the ingest has written, so it reflects MLB's 40-man roster at that moment. MLB sometimes updates the roster a little after posting the move; the next status request will show the change.

**No replay on connect.** Instead, **`GET /api/transactions/since?at=ISO`** returns `{ items, from, at }`.
- **Which moves:** the same filter as the event, newest first, at most 1,000.
- **"Since" means stored or updated since `at`** (the row's `updatedAt`), not the move's date, so a retroactively dated move posted while the device was offline still comes back. A move MLB edited also comes back, so **devices should drop ids they've already alerted on**.
- **The 7-day cap:** an older `at` is clamped to 7 days ago, and `from` says where it actually started.
- **Next call:** pass the response's `at` (server time) next time. A missing or invalid `at` is a 400.

**Nothing per-user is stored.** Every client receives every event and matches it against its own follows.

## §2 Tests
101 API tests pass, three runs in a row. The 8 new ones cover:
- **Ingest:** new rows emit once; a repeat run emits nothing; a re-upsert of a changed row emits nothing; a brand-new row emits alone.
- **Event filter:** includes injuries, trades and away-list moves (bereavement, restricted); excludes minor-league assignments and a Single-A restricted move.
- **Batching:** 450 split as 200 / 200 / 50.
- **Status events:** fire on an IL placement, an activation and an away list (Mason Miller), but not on a trade alone.
- **The gateway:** `transactions:new` batches newest first, an away move as `type: 'away'` with its emphasis, and one `player:status` per affected player.
- **`since`:**
  - the same filter, newest first;
  - only rows updated since `at`;
  - the 7-day clamp;
  - a 400 for a bad `at`;
  - the feeds still exclude away moves.

## §3 Payload sizes on busy days
The event's moves measured from production's data, as JSON:

| Day | Moves | Events | Size (gzipped) | Per move |
|---|---|---|---|---|
| **Aug 3, 2026 (trade deadline)** | 129 | 1 | **44 KB (7 KB)** | 352 B |
| Jul 31 | 40 | 1 | 13 KB (2 KB) | 335 B |
| Dec 1 (day before the lockout) | 58 | 1 | 17 KB (2 KB) | 306 B |
| Nov 20 (non-tender deadline) | 55 | 1 | 15 KB (2 KB) | 295 B |

These are whole days. Each ingest run carries only the moves new since the previous run, so a real event is a fraction of these. A `player:status` event is about 350 bytes.

## Client
1.0.63 adds `away` to `TransactionType` and an optional `awayList` on `TransactionDto`. The app's two type-label tables (Home Transactions, team Transactions) gained an `away` entry; neither feed returns it.
