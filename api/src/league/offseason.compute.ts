/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import type {
  AwardRowDto,
  AwardWinnerDto,
  LaborUpdateDto,
  OffseasonAward,
  OffseasonAwardsDto,
  SpringMilestoneDto,
} from './dtos/offseason.dto';
import type { SeasonDates } from './league-status.compute';

/** The editorial records' app-setting keys (shared with league status's calendar). */
export const OFFSEASON_KEYS = {
  hallOfFame: 'offseason.hallOfFame',
  laborUpdates: 'offseason.laborUpdates',
  pitchersCatchers: 'offseason.pitchersCatchers',
  unanimous: 'offseason.unanimous',
} as const;

// Pure parts of GET /league/offseason (PROMPT_api_offseason.md §2), so they
// can be tested on the §1 fixtures.

/** The five awards, in order, with MLB's award ids (§1). */
export const AWARD_SOURCES: readonly {
  award: OffseasonAward;
  label: string;
  al: string | null;
  nl: string | null;
}[] = [
  { award: 'mvp', label: 'MVP', al: 'ALMVP', nl: 'NLMVP' },
  { award: 'cyYoung', label: 'Cy Young', al: 'ALCY', nl: 'NLCY' },
  { award: 'rookie', label: 'Rookie of the Year', al: 'ALROY', nl: 'NLROY' },
  // The BBWAA's Reliever of the Year (first given in 2026) isn't in MLB's
  // awards API. ALREL/NLREL are MLB's own Rivera/Hoffman awards — a
  // different award (2026 AL: Bryan Baker, not the BBWAA's Louis Varland) —
  // so the row stays empty rather than borrow them.
  { award: 'reliever', label: 'Reliever of the Year', al: null, nl: null },
  { award: 'manager', label: 'Manager of the Year', al: 'ALMOY', nl: 'NLMOY' },
];

/** One entry of /v1/awards/{id}/recipients. */
export type MlbAwardRecipient = {
  id?: string;
  season?: string;
  date?: string;
  team?: { id?: number };
  player?: { id?: number; nameFirstLast?: string; fullName?: string };
};

export function winnerOf(
  recipients: readonly MlbAwardRecipient[] | undefined,
): AwardWinnerDto | null {
  const r = recipients?.[0];
  const name = r?.player?.nameFirstLast ?? r?.player?.fullName;
  if (r == null || name == null || name === '') return null;
  return { name, mlbId: r.player?.id ?? null, teamId: r.team?.id ?? null };
}

/**
 * The award rows for a season; null until any winner is announced.
 * `recipients` maps MLB award id → its recipients that season.
 */
export function buildAwards(
  season: number,
  recipients: ReadonlyMap<string, readonly MlbAwardRecipient[]>,
  unanimous: Partial<Record<OffseasonAward, boolean>>,
): OffseasonAwardsDto | null {
  const rows: AwardRowDto[] = AWARD_SOURCES.map((s) => ({
    award: s.award,
    label: s.label,
    al: s.al != null ? winnerOf(recipients.get(s.al)) : null,
    nl: s.nl != null ? winnerOf(recipients.get(s.nl)) : null,
    unanimous: unanimous[s.award] ?? null,
  }));
  if (rows.every((r) => r.al == null && r.nl == null)) return null;
  return { season, rows };
}

/** One date of the regular-season schedule: how many clubs play. */
export type ScheduleDay = { date: string; teams: number };

/**
 * Spring milestones for a season, from MLB's season dates and the opening
 * days of its schedule. Opening Day is the first regular-season date on
 * which more than half the clubs play; an earlier first date (one or two
 * games) is Opening Night. Pitchers & catchers only when an admin set it.
 */
export function springMilestones(
  dates: SeasonDates | null,
  openingDays: readonly ScheduleDay[],
  pitchersCatchers: string | null,
): SpringMilestoneDto[] {
  const out: SpringMilestoneDto[] = [];
  if (pitchersCatchers != null) {
    out.push({
      date: pitchersCatchers,
      key: 'pitchersCatchers',
      label: 'Pitchers & catchers report',
      approximate: true,
    });
  }
  if (dates?.springStartDate != null) {
    out.push({
      date: dates.springStartDate,
      key: 'springGames',
      label: 'Spring games begin',
      approximate: false,
    });
  }
  const first = dates?.regularSeasonStartDate ?? null;
  const days = [...openingDays].sort((a, b) => a.date.localeCompare(b.date));
  const full = days.find((d) => d.teams > 15)?.date ?? first;
  if (first != null && full != null && first < full) {
    out.push({
      date: first,
      key: 'openingNight',
      label: 'Opening Night',
      approximate: false,
    });
  }
  if (full != null) {
    out.push({
      date: full,
      key: 'openingDay',
      label: 'Opening Day',
      approximate: false,
    });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/** A stored labor update (with its insertion time, for same-day order). */
export type StoredLaborUpdate = LaborUpdateDto & { createdAt: string };

/**
 * Newest first (by date, then by when it was added — insertion order when
 * two were added in the same millisecond), at most 5.
 */
export function latestLaborUpdates(
  stored: readonly StoredLaborUpdate[],
): LaborUpdateDto[] {
  return stored
    .map((u, i) => ({ u, i }))
    .sort(
      (a, b) =>
        b.u.date.localeCompare(a.u.date) ||
        b.u.createdAt.localeCompare(a.u.createdAt) ||
        b.i - a.i,
    )
    .slice(0, 5)
    .map(({ u: { id, date, text, sourceUrl } }) => ({
      id,
      date,
      text,
      sourceUrl,
    }));
}

/** The season whose awards are shown: the one just played. */
export function awardsSeason(phase: string, season: number): number {
  return phase === 'offseason' ? season : season - 1;
}

/** The spring shown: next season's in the off-season, this one's in the preseason. */
export function springSeason(phase: string, season: number): number | null {
  if (phase === 'offseason') return season + 1;
  if (phase === 'preseason') return season;
  return null;
}
