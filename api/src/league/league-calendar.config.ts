/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

// League dates the MLB Stats API doesn't provide (PROMPT_api_transactions.md
// §5). The seasons endpoint gives spring training, Opening Day, the
// All-Star Game and the postseason; the trade deadline and the off-season
// roster dates come from here.

export type SeasonCalendarConfig = {
  /** ISO datetime with zone, or null when not known. */
  tradeDeadline: string | null;
  /** Display-ready entries, shown as given (in the Transactions ledgers too). */
  events: { id: string; date: string; label: string }[];
};

export const LEAGUE_CALENDAR: Readonly<Record<number, SeasonCalendarConfig>> = {
  2026: {
    // Not in the API. Aug 3 is the date of the 2026 deadline-day trade
    // spike in MLB's transactions (136 trades, vs 25 the day before); the
    // 6 PM ET time is MLB's usual deadline hour. Confirm before relying on
    // the window edges.
    tradeDeadline: '2026-08-03T18:00:00-04:00',
    events: [
      {
        id: 'rule5-protection-2026',
        date: '2026-11-17',
        label: '40-man roster deadline · Rule 5 protection',
      },
      {
        id: 'non-tender-2026',
        date: '2026-11-20',
        label: 'Non-tender deadline · Nov 20',
      },
    ],
  },
};

/** Busy-season ingest cadence windows (§2), configurable by env. */
export const OPENING_WEEK_DAYS_BEFORE = 6;
