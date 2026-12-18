/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import type { LeagueCalendarEventDto } from './dtos/league-status.dto';

// The editorial Key dates seeded for 2026–27 (PROMPT_api_offseason.md §6),
// all public facts. Dates derived from other records (lockout, Hall of Fame,
// pitchers & catchers, next spring) aren't seeded: they come from those
// records, so each has one source.
//
// The two existing ledger markers (Rule 5 protection, non-tender) gain their
// notes but keep their ledger labels, so the Transactions ledgers draw
// exactly what they drew before.
export const CALENDAR_SEED: readonly LeagueCalendarEventDto[] = [
  {
    id: 'free-agency-2026',
    date: '2026-11-02',
    label: 'Free agents can sign with any club',
    note: null,
    status: null,
    approximate: false,
    showInLedger: false,
  },
  {
    id: 'rule5-protection-2026',
    date: '2026-11-17',
    label: '40-man roster deadline · Rule 5 protection',
    note: 'Last day to add prospects to the 40-man roster',
    status: null,
    approximate: false,
    showInLedger: true,
  },
  {
    id: 'non-tender-2026',
    date: '2026-11-20',
    label: 'Non-tender deadline · Nov 20',
    note: 'Unsigned players not offered a contract become free agents',
    status: null,
    approximate: false,
    showInLedger: true,
  },
  {
    id: 'rule5-draft-2026',
    date: '2026-12-09',
    label: 'Rule 5 Draft',
    note: 'Minor-league phase held (61 picks); major-league phase postponed',
    status: 'postponed',
    approximate: false,
    // its only moves are minor-league picks, which the ledgers leave out
    showInLedger: false,
  },
];

/** The stored entries with any missing seed entry added (never overwrites an edit). */
export function withSeed(
  stored: Readonly<Record<string, LeagueCalendarEventDto>>,
): Record<string, LeagueCalendarEventDto> {
  const out = { ...stored };
  for (const e of CALENDAR_SEED) if (out[e.id] == null) out[e.id] = { ...e };
  return out;
}
