/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Subject } from 'rxjs';
import { AppSetting } from '../persistence/entities/app-setting.entity';
import {
  LEAGUE_CALENDAR,
  OPENING_WEEK_DAYS_BEFORE,
} from './league-calendar.config';
import {
  calendarEntry,
  computeLeagueStatus,
  derivedCalendar,
  isTransactionsBusy,
  pickSeason,
  SeasonDates,
  worldSeriesEnd,
  WsGame,
} from './league-status.compute';
import {
  LeagueCalendarEventDto,
  LeagueStatusDto,
  LockoutDto,
  UpsertCalendarEntryDto,
} from './dtos/league-status.dto';
import {
  OFFSEASON_KEYS,
  springMilestones,
  type ScheduleDay,
} from './offseason.compute';

// GET /league/status (§5). Phase and dates from MLB's seasons data and the
// World Series schedule; trade deadline and calendar from config; lockout
// from the `league.lockout` setting. Checked every 5 min; a change in
// phase, tradeDeadlineWindow or lockout goes out on `changes$`
// (→ socket event `league:status`).

const LOCKOUT_KEY = 'league.lockout';
/** Admin-edited calendar entries, by id (PROMPT_api_offseason.md §6). */
export const CALENDAR_KEY = 'league.calendar';
const CACHE_MS = 5 * 60_000;
const SEASONS_TTL_MS = 6 * 3600_000;
const WS_TTL_MS = 10 * 60_000;
const CHECK_MS = 5 * 60_000;
const DAY_MS = 24 * 3600_000;

function base(): string {
  return (process.env.MLB_API_BASE ?? 'https://statsapi.mlb.com/api').replace(
    /\/+$/,
    '',
  );
}

function todayEt(now: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/** The fields whose change is announced on the socket. */
function signature(s: LeagueStatusDto): string {
  return JSON.stringify([s.phase, s.tradeDeadlineWindow, s.lockout]);
}

@Injectable()
export class LeagueStatusService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger(LeagueStatusService.name);
  private cache: { data: LeagueStatusDto; expiresAt: number } | null = null;
  private lastGood: LeagueStatusDto | null = null;
  private readonly seasonsCache = new Map<
    number,
    { value: SeasonDates | null; expiresAt: number }
  >();
  private readonly wsCache = new Map<
    number,
    { value: string | null; expiresAt: number }
  >();
  private readonly springCache = new Map<
    number,
    {
      value: {
        season: number;
        milestones: { key: string; date: string }[];
      } | null;
      expiresAt: number;
    }
  >();
  private lastSignature: string | null = null;
  private timer: NodeJS.Timeout | null = null;

  /** Emits the full status whenever phase, window or lockout changes. */
  readonly changes$ = new Subject<LeagueStatusDto>();

  constructor(
    @InjectRepository(AppSetting)
    private readonly settings: Repository<AppSetting>,
  ) {}

  onModuleInit(): void {
    if (process.env.SPEC_GEN === '1' || process.env.JEST_WORKER_ID != null) {
      return;
    }
    const tick = (): void => {
      void this.check().catch((err: unknown) =>
        this.log.warn(`league status check failed: ${String(err)}`),
      );
    };
    tick();
    this.timer = setInterval(tick, CHECK_MS);
  }

  onModuleDestroy(): void {
    if (this.timer != null) clearInterval(this.timer);
  }

  async getStatus(now: Date = new Date()): Promise<LeagueStatusDto> {
    if (this.cache != null && Date.now() < this.cache.expiresAt) {
      return this.cache.data;
    }
    try {
      const data = await this.compute(now);
      this.cache = { data, expiresAt: Date.now() + CACHE_MS };
      this.lastGood = data;
      return data;
    } catch (err: unknown) {
      this.log.warn(`league status failed: ${String(err)}`);
      if (this.lastGood != null) return this.lastGood;
      throw new ServiceUnavailableException('League status unavailable');
    }
  }

  /** Recompute now and announce it if a watched field changed. */
  async check(now: Date = new Date()): Promise<LeagueStatusDto> {
    this.cache = null;
    const s = await this.getStatus(now);
    const sig = signature(s);
    if (this.lastSignature != null && sig !== this.lastSignature) {
      this.changes$.next(s);
    }
    this.lastSignature = sig;
    return s;
  }

  async getLockout(): Promise<LockoutDto> {
    const row = await this.settings.findOne({ where: { key: LOCKOUT_KEY } });
    const v = (row?.value ?? {}) as Partial<LockoutDto>;
    return {
      active: v.active === true,
      since: typeof v.since === 'string' ? v.since : null,
      endedAt: typeof v.endedAt === 'string' ? v.endedAt : null,
    };
  }

  /** Drop the cached status (an editorial record the calendar derives from changed). */
  invalidate(): void {
    this.cache = null;
  }

  /** The stored (admin-edited) calendar entries, by id. */
  async storedCalendar(): Promise<Record<string, LeagueCalendarEventDto>> {
    const row = await this.settings.findOne({ where: { key: CALENDAR_KEY } });
    const v = row?.value;
    return v != null && typeof v === 'object' && !Array.isArray(v)
      ? (v as Record<string, LeagueCalendarEventDto>)
      : {};
  }

  /** PUT /league/calendar/:id: add or replace an entry (it may override a built-in one). */
  async upsertCalendarEntry(
    id: string,
    body: UpsertCalendarEntryDto,
  ): Promise<LeagueStatusDto> {
    const stored = await this.storedCalendar();
    stored[id] = calendarEntry({
      id,
      date: body.date,
      label: body.label,
      note: body.note ?? null,
      status: body.status ?? null,
      approximate: body.approximate ?? false,
      showInLedger: body.showInLedger ?? false,
    });
    await this.settings.save({
      key: CALENDAR_KEY,
      value: stored,
      updatedAt: new Date(),
    });
    this.invalidate();
    return this.getStatus();
  }

  /** DELETE /league/calendar/:id: remove a stored entry (a built-in one it overrode comes back). */
  async deleteCalendarEntry(id: string): Promise<LeagueStatusDto | null> {
    const stored = await this.storedCalendar();
    if (stored[id] == null) return null;
    delete stored[id];
    await this.settings.save({
      key: CALENDAR_KEY,
      value: stored,
      updatedAt: new Date(),
    });
    this.invalidate();
    return this.getStatus();
  }

  /** Admin edit of the lockout flag; announced immediately. */
  async setLockout(v: LockoutDto): Promise<LeagueStatusDto> {
    await this.settings.save({
      key: LOCKOUT_KEY,
      value: { active: v.active, since: v.since, endedAt: v.endedAt },
      updatedAt: new Date(),
    });
    return this.check();
  }

  /** Whether the transactions ingest should run at its fast cadence. */
  async isTransactionsBusy(now: Date = new Date()): Promise<boolean> {
    const status = await this.getStatus(now);
    const next = await this.seasonDates(status.season + 1).catch(() => null);
    return isTransactionsBusy(
      now,
      status,
      next?.regularSeasonStartDate ?? null,
      Number(
        process.env.TRANSACTIONS_OPENING_WEEK_DAYS ?? OPENING_WEEK_DAYS_BEFORE,
      ),
    );
  }

  /** Status uses fast endpoint caches in season and around the deadline. */
  async isHot(): Promise<boolean> {
    try {
      const s = await this.getStatus();
      return (
        s.phase === 'regular' ||
        s.phase === 'postseason' ||
        s.tradeDeadlineWindow
      );
    } catch {
      return false;
    }
  }

  private async compute(now: Date): Promise<LeagueStatusDto> {
    const today = todayEt(now);
    const y = Number(today.slice(0, 4));
    const seasons = new Map<number, SeasonDates>();
    for (const s of [y - 1, y]) {
      const d = await this.seasonDates(s);
      if (d != null) seasons.set(s, d);
    }
    const season = pickSeason(today, seasons);
    const dates = seasons.get(season);
    if (dates == null) throw new Error(`no MLB season data for ${season}`);
    const wsEnd = await this.worldSeriesEnd(season);
    // Until this season's World Series is played (preseason, season), the
    // off-season that's running or just ended began after last season's.
    const previousWorldSeriesEnd =
      wsEnd != null && wsEnd <= today
        ? null
        : await this.worldSeriesEnd(season - 1).catch(() => null);
    const lockout = await this.getLockout();
    // Next spring: next season's in the off-season, this season's before Opening Day.
    const offseason = wsEnd != null && today > wsEnd;
    const preseason =
      dates.regularSeasonStartDate != null &&
      today < dates.regularSeasonStartDate;
    const springSeason = offseason ? season + 1 : preseason ? season : null;
    const hof = await this.setting<{ classYear: number; resultsAt: string }>(
      OFFSEASON_KEYS.hallOfFame,
    );
    return computeLeagueStatus({
      now,
      today,
      season,
      dates,
      worldSeriesEnd: wsEnd,
      previousWorldSeriesEnd,
      config: LEAGUE_CALENDAR[season],
      lockout,
      derivedCalendar: derivedCalendar({
        lockout,
        hallOfFame: hof,
        pitchersCatchers: await this.setting<string>(
          OFFSEASON_KEYS.pitchersCatchers,
        ),
        spring:
          springSeason != null ? await this.nextSpring(springSeason) : null,
        season,
      }),
      storedCalendar: await this.storedCalendar(),
    });
  }

  private async setting<T>(key: string): Promise<T | null> {
    const row = await this.settings.findOne({ where: { key } });
    return row == null ? null : (row.value as T);
  }

  /** Spring games and Opening Day for a season, from MLB (cached with the seasons). */
  private async nextSpring(season: number): Promise<{
    season: number;
    milestones: { key: string; date: string }[];
  } | null> {
    const hit = this.springCache.get(season);
    if (hit != null && Date.now() < hit.expiresAt) return hit.value;
    let value: {
      season: number;
      milestones: { key: string; date: string }[];
    } | null = null;
    try {
      const d = await this.seasonDates(season);
      const first = d?.regularSeasonStartDate;
      let days: ScheduleDay[] = [];
      if (first != null) {
        const end = new Date(Date.parse(`${first}T00:00:00Z`) + 6 * DAY_MS)
          .toISOString()
          .slice(0, 10);
        const res = await fetch(
          `${base()}/v1/schedule?sportId=1&gameType=R&startDate=${first}&endDate=${end}`,
          { cache: 'no-store' },
        );
        if (res.ok) {
          const data = (await res.json()) as {
            dates?: {
              date: string;
              games?: {
                teams?: {
                  away?: { team?: { id?: number } };
                  home?: { team?: { id?: number } };
                };
              }[];
            }[];
          };
          days = (data.dates ?? []).map((day) => {
            const ids = new Set<number>();
            for (const g of day.games ?? []) {
              if (g.teams?.away?.team?.id != null)
                ids.add(g.teams.away.team.id);
              if (g.teams?.home?.team?.id != null)
                ids.add(g.teams.home.team.id);
            }
            return { date: day.date, teams: ids.size };
          });
        }
      }
      value = { season, milestones: springMilestones(d, days, null) };
    } catch (err: unknown) {
      this.log.warn(`Spring ${season} dates failed: ${String(err)}`);
      return hit?.value ?? null;
    }
    this.springCache.set(season, {
      value,
      expiresAt: Date.now() + SEASONS_TTL_MS,
    });
    return value;
  }

  private async seasonDates(season: number): Promise<SeasonDates | null> {
    const hit = this.seasonsCache.get(season);
    if (hit != null && Date.now() < hit.expiresAt) return hit.value;
    const res = await fetch(`${base()}/v1/seasons/${season}?sportId=1`, {
      cache: 'no-store',
    });
    if (!res.ok) throw new Error(`MLB seasons ${res.status}`);
    const data = (await res.json()) as { seasons?: SeasonDates[] };
    const value = data.seasons?.[0] ?? null;
    this.seasonsCache.set(season, {
      value,
      expiresAt: Date.now() + SEASONS_TTL_MS,
    });
    return value;
  }

  private async worldSeriesEnd(season: number): Promise<string | null> {
    const hit = this.wsCache.get(season);
    if (hit != null && Date.now() < hit.expiresAt) return hit.value;
    const res = await fetch(
      `${base()}/v1/schedule?sportId=1&season=${season}&gameType=W`,
      { cache: 'no-store' },
    );
    if (!res.ok) throw new Error(`MLB schedule ${res.status}`);
    const data = (await res.json()) as { dates?: { games?: WsGame[] }[] };
    const games = (data.dates ?? []).flatMap((d) => d.games ?? []);
    const value = worldSeriesEnd(games);
    this.wsCache.set(season, { value, expiresAt: Date.now() + WS_TTL_MS });
    return value;
  }
}
