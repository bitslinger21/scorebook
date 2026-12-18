/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomBytes } from 'node:crypto';
import { Repository } from 'typeorm';
import { AppSetting } from '../persistence/entities/app-setting.entity';
import { LeagueStatusService } from './league-status.service';
import type { SeasonDates } from './league-status.compute';
import {
  AWARD_SOURCES,
  OFFSEASON_KEYS,
  awardsSeason,
  buildAwards,
  latestLaborUpdates,
  MlbAwardRecipient,
  ScheduleDay,
  springMilestones,
  springSeason,
  StoredLaborUpdate,
} from './offseason.compute';
import type {
  AddLaborUpdateDto,
  HallOfFameDto,
  OffseasonAward,
  OffseasonDto,
} from './dtos/offseason.dto';

// GET /league/offseason (PROMPT_api_offseason.md §2–§3): MLB's awards and
// season dates, plus editorial records MLB doesn't have (Hall of Fame vote,
// labor updates, an approximate pitchers & catchers date, unanimous flags),
// kept as app settings like the lockout. The payload is cached 15 min; any
// admin write clears it.

const CACHE_MS = 15 * 60_000;
const DAY_MS = 24 * 3600_000;
const SEASON_TTL_MS = 6 * 3600_000;

export { OFFSEASON_KEYS };

function base(): string {
  return (process.env.MLB_API_BASE ?? 'https://statsapi.mlb.com/api').replace(
    /\/+$/,
    '',
  );
}

function addDays(ymd: string, n: number): string {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Awards refresh daily in Nov–Dec (when they're announced), weekly otherwise. */
export function awardsTtlMs(now: Date): number {
  const m = now.getUTCMonth();
  return m === 10 || m === 11 ? DAY_MS : 7 * DAY_MS;
}

/** The MLB calls (overridable in tests). */
@Injectable()
export class OffseasonSource {
  private async get(url: string): Promise<Record<string, unknown>> {
    const res = await fetch(url, {
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) throw new Error(`MLB ${res.status} for ${url}`);
    return (await res.json()) as Record<string, unknown>;
  }

  async awardRecipients(
    awardId: string,
    season: number,
  ): Promise<MlbAwardRecipient[]> {
    const d = await this.get(
      `${base()}/v1/awards/${awardId}/recipients?season=${season}`,
    );
    return Array.isArray(d.awards) ? (d.awards as MlbAwardRecipient[]) : [];
  }

  async season(season: number): Promise<SeasonDates | null> {
    const d = await this.get(`${base()}/v1/seasons/${season}?sportId=1`);
    return Array.isArray(d.seasons)
      ? ((d.seasons[0] as SeasonDates | undefined) ?? null)
      : null;
  }

  /** Regular-season dates in [start, end] with how many clubs play. */
  async scheduleDays(start: string, end: string): Promise<ScheduleDay[]> {
    const d = await this.get(
      `${base()}/v1/schedule?sportId=1&gameType=R&startDate=${start}&endDate=${end}`,
    );
    const dates = Array.isArray(d.dates)
      ? (d.dates as {
          date: string;
          games?: {
            teams?: {
              away?: { team?: { id?: number } };
              home?: { team?: { id?: number } };
            };
          }[];
        }[])
      : [];
    return dates.map((day) => {
      const ids = new Set<number>();
      for (const g of day.games ?? []) {
        const a = g.teams?.away?.team?.id;
        const h = g.teams?.home?.team?.id;
        if (a != null) ids.add(a);
        if (h != null) ids.add(h);
      }
      return { date: day.date, teams: ids.size };
    });
  }
}

@Injectable()
export class OffseasonService {
  private readonly log = new Logger(OffseasonService.name);
  private cache: { data: OffseasonDto; expiresAt: number } | null = null;
  private readonly awardsCache = new Map<
    number,
    { recipients: Map<string, MlbAwardRecipient[]>; expiresAt: number }
  >();
  private readonly springCache = new Map<
    number,
    { dates: SeasonDates | null; days: ScheduleDay[]; expiresAt: number }
  >();

  constructor(
    @InjectRepository(AppSetting)
    private readonly settings: Repository<AppSetting>,
    private readonly status: LeagueStatusService,
    private readonly source: OffseasonSource,
  ) {}

  invalidate(): void {
    this.cache = null;
  }

  async get(now: Date = new Date()): Promise<OffseasonDto> {
    if (this.cache != null && Date.now() < this.cache.expiresAt) {
      return this.cache.data;
    }
    const s = await this.status.getStatus(now);
    const unanimous = await this.read<Partial<Record<OffseasonAward, boolean>>>(
      OFFSEASON_KEYS.unanimous,
      {},
    );
    const aSeason = awardsSeason(s.phase, s.season);
    const recipients = await this.recipients(aSeason, now);
    const sSeason = springSeason(s.phase, s.season);
    let spring: OffseasonDto['spring'] = null;
    if (sSeason != null) {
      const sd = await this.spring(sSeason);
      const pc = await this.read<string | null>(
        OFFSEASON_KEYS.pitchersCatchers,
        null,
      );
      const milestones = springMilestones(sd.dates, sd.days, pc);
      spring = milestones.length > 0 ? { season: sSeason, milestones } : null;
    }
    const data: OffseasonDto = {
      phase: s.phase,
      awards:
        recipients != null ? buildAwards(aSeason, recipients, unanimous) : null,
      hallOfFame: await this.read<HallOfFameDto | null>(
        OFFSEASON_KEYS.hallOfFame,
        null,
      ),
      spring,
      labor: {
        since: s.lockout.active ? s.lockout.since : null,
        updates: latestLaborUpdates(
          await this.read<StoredLaborUpdate[]>(OFFSEASON_KEYS.laborUpdates, []),
        ),
        previousLockoutDays: 99,
      },
    };
    this.cache = { data, expiresAt: Date.now() + CACHE_MS };
    return data;
  }

  // ── admin (§3) ──

  async setHallOfFame(v: HallOfFameDto): Promise<OffseasonDto> {
    await this.write(OFFSEASON_KEYS.hallOfFame, {
      classYear: v.classYear,
      resultsAt: v.resultsAt,
      inductionDate: v.inductionDate,
      onBallot: v.onBallot,
      newcomers: v.newcomers,
      watch: v.watch.map((w) => ({ name: w.name, note: w.note })),
      elected:
        v.elected?.map((e) => ({ name: e.name, percent: e.percent })) ?? null,
    });
    return this.get();
  }

  async clearHallOfFame(): Promise<OffseasonDto> {
    await this.remove(OFFSEASON_KEYS.hallOfFame);
    return this.get();
  }

  async addLaborUpdate(v: AddLaborUpdateDto): Promise<OffseasonDto> {
    const list = await this.read<StoredLaborUpdate[]>(
      OFFSEASON_KEYS.laborUpdates,
      [],
    );
    list.push({
      id: randomBytes(4).toString('hex'),
      date: v.date,
      text: v.text,
      sourceUrl: v.sourceUrl ?? null,
      createdAt: new Date().toISOString(),
    });
    await this.write(OFFSEASON_KEYS.laborUpdates, list);
    return this.get();
  }

  async deleteLaborUpdate(id: string): Promise<OffseasonDto> {
    const list = await this.read<StoredLaborUpdate[]>(
      OFFSEASON_KEYS.laborUpdates,
      [],
    );
    const next = list.filter((u) => u.id !== id);
    if (next.length === list.length) {
      throw new NotFoundException(`No labor update ${id}`);
    }
    await this.write(OFFSEASON_KEYS.laborUpdates, next);
    return this.get();
  }

  async setPitchersCatchers(date: string | null): Promise<OffseasonDto> {
    if (date == null) await this.remove(OFFSEASON_KEYS.pitchersCatchers);
    else await this.write(OFFSEASON_KEYS.pitchersCatchers, date);
    return this.get();
  }

  async setUnanimous(
    award: OffseasonAward,
    value: boolean,
  ): Promise<OffseasonDto> {
    const map = await this.read<Partial<Record<OffseasonAward, boolean>>>(
      OFFSEASON_KEYS.unanimous,
      {},
    );
    map[award] = value;
    await this.write(OFFSEASON_KEYS.unanimous, map);
    return this.get();
  }

  // ── MLB, cached ──

  private async recipients(
    season: number,
    now: Date,
  ): Promise<Map<string, MlbAwardRecipient[]> | null> {
    const hit = this.awardsCache.get(season);
    if (hit != null && Date.now() < hit.expiresAt) return hit.recipients;
    try {
      const ids = AWARD_SOURCES.flatMap((a) => [a.al, a.nl]).filter(
        (id): id is string => id != null,
      );
      const lists = await Promise.all(
        ids.map((id) => this.source.awardRecipients(id, season)),
      );
      const recipients = new Map(ids.map((id, i) => [id, lists[i]]));
      // Until a winner is out, check again with the payload (15 min).
      const any = lists.some((l) => l.length > 0);
      this.awardsCache.set(season, {
        recipients,
        expiresAt: Date.now() + (any ? awardsTtlMs(now) : CACHE_MS),
      });
      return recipients;
    } catch (err: unknown) {
      this.log.warn(`Awards ${season} failed: ${String(err)}`);
      return hit?.recipients ?? null;
    }
  }

  private async spring(
    season: number,
  ): Promise<{ dates: SeasonDates | null; days: ScheduleDay[] }> {
    const hit = this.springCache.get(season);
    if (hit != null && Date.now() < hit.expiresAt) return hit;
    try {
      const dates = await this.source.season(season);
      const first = dates?.regularSeasonStartDate;
      const days =
        first != null
          ? await this.source.scheduleDays(first, addDays(first, 6))
          : [];
      const v = { dates, days, expiresAt: Date.now() + SEASON_TTL_MS };
      this.springCache.set(season, v);
      return v;
    } catch (err: unknown) {
      this.log.warn(`Spring ${season} failed: ${String(err)}`);
      return hit ?? { dates: null, days: [] };
    }
  }

  // ── settings ──

  private async read<T>(key: string, fallback: T): Promise<T> {
    const row = await this.settings.findOne({ where: { key } });
    return row == null ? fallback : (row.value as T);
  }

  private async write(key: string, value: unknown): Promise<void> {
    await this.settings.save({
      key,
      value: value as object,
      updatedAt: new Date(),
    });
    this.invalidate();
    this.status.invalidate(); // the calendar derives Hall of Fame and pitchers & catchers
  }

  private async remove(key: string): Promise<void> {
    await this.settings.delete({ key });
    this.invalidate();
    this.status.invalidate();
  }
}
