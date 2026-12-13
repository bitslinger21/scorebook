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

export function buildCalendar(
  d: SeasonDates,
  cfg: SeasonCalendarConfig | undefined,
): LeagueCalendarEventDto[] {
  const out: LeagueCalendarEventDto[] = [];
  const add = (date: string | undefined | null, label: string): void => {
    if (date != null) out.push({ date, label: `${label} · ${short(date)}` });
  };
  add(d.regularSeasonStartDate, 'Opening Day');
  add(d.allStarDate, 'All-Star Game');
  add(d.postSeasonStartDate, 'Postseason begins');
  const deadline = cfg?.tradeDeadline;
  if (deadline != null) add(deadline.slice(0, 10), 'Trade deadline');
  for (const e of cfg?.events ?? []) out.push({ ...e });
  out.sort((a, b) => a.date.localeCompare(b.date));
  return out;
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
    calendar: buildCalendar(input.dates, input.config),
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
