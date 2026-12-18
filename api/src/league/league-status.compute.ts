/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import type { SeasonCalendarConfig } from './league-calendar.config';
import type {
  LeagueCalendarEventDto,
  LeaguePhase,
  LeagueStatusDto,
  LockoutDto,
} from './dtos/league-status.dto';

// Pure league-status rules (§5), kept apart from fetching so they test
// without a network.

const DAY_MS = 24 * 3600_000;
const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

/** The MLB seasons endpoint fields we use. */
export type SeasonDates = {
  seasonId: string;
  springStartDate?: string;
  regularSeasonStartDate?: string;
  allStarDate?: string;
  postSeasonStartDate?: string;
};

/** One World Series game from the schedule (gameType=W). */
export type WsGame = {
  officialDate?: string;
  gamesInSeries?: number;
  status?: { abstractGameState?: string };
  teams?: {
    away?: { leagueRecord?: { wins?: number } };
    home?: { leagueRecord?: { wins?: number } };
  };
};

/** The date of the clinching game, or null while the series is undecided. */
export function worldSeriesEnd(games: readonly WsGame[]): string | null {
  let end: string | null = null;
  for (const g of games) {
    if (g.status?.abstractGameState !== 'Final') continue;
    const need = Math.floor((g.gamesInSeries ?? 7) / 2) + 1;
    const a = g.teams?.away?.leagueRecord?.wins ?? 0;
    const h = g.teams?.home?.leagueRecord?.wins ?? 0;
    if ((a >= need || h >= need) && g.officialDate != null) {
      if (end == null || g.officialDate < end) end = g.officialDate;
    }
  }
  return end;
}

/** The season whose spring training has started (else last year's). */
export function pickSeason(
  today: string,
  seasons: ReadonlyMap<number, SeasonDates>,
): number {
  const y = Number(today.slice(0, 4));
  const cur = seasons.get(y);
  return cur?.springStartDate != null && today >= cur.springStartDate
    ? y
    : y - 1;
}

export function phaseOf(
  today: string,
  d: SeasonDates,
  wsEnd: string | null,
): LeaguePhase {
  if (d.regularSeasonStartDate != null && today < d.regularSeasonStartDate) {
    return 'preseason';
  }
  if (d.postSeasonStartDate != null && today < d.postSeasonStartDate) {
    return 'regular';
  }
  if (wsEnd == null || today <= wsEnd) return 'postseason';
  return 'offseason';
}

/** True from 14 days before to 3 days after the deadline, edges included. */
export function inTradeDeadlineWindow(
  now: Date,
  tradeDeadline: string | null,
): boolean {
  if (tradeDeadline == null) return false;
  const t = Date.parse(tradeDeadline);
  if (Number.isNaN(t)) return false;
  const n = now.getTime();
  return n >= t - 14 * DAY_MS && n <= t + 3 * DAY_MS;
}

function short(ymd: string): string {
  return `${MONTHS[Number(ymd.slice(5, 7)) - 1]} ${Number(ymd.slice(8, 10))}`;
}

/** A calendar entry with the defaults the existing (ledger) dates carry. */
export function calendarEntry(
  e: Pick<LeagueCalendarEventDto, 'id' | 'date' | 'label'> &
    Partial<LeagueCalendarEventDto>,
): LeagueCalendarEventDto {
  return {
    note: null,
    status: null,
    approximate: false,
    showInLedger: true,
    ...e,
  };
}

/**
 * The season's dates from MLB and config: the markers the Transactions
 * ledgers draw (unchanged labels; ids, and `showInLedger: true`).
 */
export function buildCalendar(
  d: SeasonDates,
  cfg: SeasonCalendarConfig | undefined,
  season: number,
): LeagueCalendarEventDto[] {
  const out: LeagueCalendarEventDto[] = [];
  const add = (
    id: string,
    date: string | undefined | null,
    label: string,
  ): void => {
    if (date != null) {
      out.push(
        calendarEntry({
          id: `${id}-${season}`,
          date,
          label: `${label} · ${short(date)}`,
        }),
      );
    }
  };
  add('opening-day', d.regularSeasonStartDate, 'Opening Day');
  add('all-star', d.allStarDate, 'All-Star Game');
  add('postseason', d.postSeasonStartDate, 'Postseason begins');
  const deadline = cfg?.tradeDeadline;
  if (deadline != null)
    add('trade-deadline', deadline.slice(0, 10), 'Trade deadline');
  for (const e of cfg?.events ?? []) out.push(calendarEntry({ ...e }));
  out.sort((a, b) => a.date.localeCompare(b.date));
  return out;
}

/**
 * The full calendar: the season's entries, then the derived ones (lockout,
 * Hall of Fame, spring dates), then the stored editorial entries, which
 * replace an entry with the same id. Oldest first.
 */
export function mergeCalendar(
  base: readonly LeagueCalendarEventDto[],
  derived: readonly LeagueCalendarEventDto[],
  stored: Readonly<Record<string, LeagueCalendarEventDto>>,
): LeagueCalendarEventDto[] {
  const byId = new Map<string, LeagueCalendarEventDto>();
  for (const e of [...base, ...derived]) byId.set(e.id, e);
  for (const [id, e] of Object.entries(stored)) {
    byId.set(id, calendarEntry({ ...e, id }));
  }
  return [...byId.values()].sort(
    (a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id),
  );
}

export function computeLeagueStatus(input: {
  now: Date;
  today: string;
  season: number;
  dates: SeasonDates;
  worldSeriesEnd: string | null;
  /** Last season's World Series end; used until this season's is played. */
  previousWorldSeriesEnd: string | null;
  config: SeasonCalendarConfig | undefined;
  lockout: LockoutDto;
  /** Lockout, Hall of Fame, pitchers & catchers, next spring (§6). */
  derivedCalendar?: readonly LeagueCalendarEventDto[];
  /** Admin-edited entries, by id (§6). */
  storedCalendar?: Readonly<Record<string, LeagueCalendarEventDto>>;
}): LeagueStatusDto {
  const tradeDeadline = input.config?.tradeDeadline ?? null;
  return {
    season: input.season,
    phase: phaseOf(input.today, input.dates, input.worldSeriesEnd),
    dates: {
      openingDay: input.dates.regularSeasonStartDate ?? null,
      tradeDeadline,
      postseasonStart: input.dates.postSeasonStartDate ?? null,
      worldSeriesEnd: input.worldSeriesEnd,
      lastWorldSeriesEnd:
        input.worldSeriesEnd != null && input.worldSeriesEnd <= input.today
          ? input.worldSeriesEnd
          : input.previousWorldSeriesEnd,
    },
    tradeDeadlineWindow: inTradeDeadlineWindow(input.now, tradeDeadline),
    lockout: { ...input.lockout },
    calendar: mergeCalendar(
      buildCalendar(input.dates, input.config, input.season),
      input.derivedCalendar ?? [],
      input.storedCalendar ?? {},
    ),
  };
}

/**
 * Whether transactions ingest runs at the fast cadence (§2): 8 AM to
 * midnight ET, and from the end of the World Series to Dec 31, in the
 * trade-deadline window, or in Opening Day week.
 */
export function isTransactionsBusy(
  now: Date,
  status: LeagueStatusDto,
  nextOpeningDay: string | null,
  openingWeekDaysBefore: number,
): boolean {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const get = (t: string): string =>
    parts.find((p) => p.type === t)?.value ?? '';
  const today = `${get('year')}-${get('month')}-${get('day')}`;
  const hour = Number(get('hour'));
  if (hour < 8) return false;

  const ws = status.dates.worldSeriesEnd;
  if (ws != null && today > ws && today <= `${ws.slice(0, 4)}-12-31`) {
    return true;
  }
  if (status.tradeDeadlineWindow) return true;
  for (const od of [status.dates.openingDay, nextOpeningDay]) {
    if (od == null) continue;
    const start = new Date(
      Date.parse(`${od}T00:00:00Z`) - openingWeekDaysBefore * DAY_MS,
    )
      .toISOString()
      .slice(0, 10);
    if (today >= start && today <= od) return true;
  }
  return false;
}

/** "2027-01-19" in Eastern time from an ISO datetime. */
function etDate(iso: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(iso));
}

/**
 * Calendar entries derived from records the API already keeps, so each
 * fact has one source (PROMPT_api_offseason.md §6): the lockout's start,
 * the Hall of Fame announcement, the approximate pitchers & catchers date,
 * and next spring's dates from MLB. None is drawn in the ledgers.
 */
export function derivedCalendar(input: {
  lockout: LockoutDto;
  hallOfFame: { classYear: number; resultsAt: string } | null;
  pitchersCatchers: string | null;
  /** next spring: MLB's milestones for that season (springGames, openingDay …) */
  spring: {
    season: number;
    milestones: readonly { key: string; date: string }[];
  } | null;
  /** league status's season: its own Opening Day marker is kept */
  season: number;
}): LeagueCalendarEventDto[] {
  const out: LeagueCalendarEventDto[] = [];
  const off = { showInLedger: false };
  if (input.lockout.since != null) {
    // kept as history after the lockout ends
    out.push(
      calendarEntry({
        id: `lockout-${input.lockout.since}`,
        date: input.lockout.since,
        label: 'Lockout begins',
        note: 'Major-league transactions frozen',
        ...off,
      }),
    );
  }
  if (input.hallOfFame != null) {
    out.push(
      calendarEntry({
        id: `hof-results-${input.hallOfFame.classYear}`,
        date: etDate(input.hallOfFame.resultsAt),
        label: 'Hall of Fame results',
        ...off,
      }),
    );
  }
  if (input.pitchersCatchers != null) {
    out.push(
      calendarEntry({
        id: `pitchers-catchers-${input.pitchersCatchers.slice(0, 4)}`,
        date: input.pitchersCatchers,
        label: 'Pitchers & catchers report',
        approximate: true,
        ...off,
      }),
    );
  }
  const sp = input.spring;
  if (sp != null) {
    const games = sp.milestones.find((m) => m.key === 'springGames');
    if (games != null) {
      out.push(
        calendarEntry({
          id: `spring-games-${sp.season}`,
          date: games.date,
          label: 'Spring games begin',
          ...off,
        }),
      );
    }
    const od = sp.milestones.find((m) => m.key === 'openingDay');
    // In the preseason that season's own Opening Day marker (a ledger one)
    // is already in the calendar: don't replace it.
    if (od != null && sp.season > input.season) {
      out.push(
        calendarEntry({
          id: `opening-day-${sp.season}`,
          date: od.date,
          label: 'Opening Day',
          ...off,
        }),
      );
    }
  }
  return out;
}
