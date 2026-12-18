/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, MoreThanOrEqual, Repository } from 'typeorm';
import { AppSetting } from '../persistence/entities/app-setting.entity';
import { Transaction } from '../persistence/entities/transaction.entity';
import { LeagueStatusService } from '../league/league-status.service';
import {
  campAvailable,
  campCounts,
  groupPlayers,
  invitedFromMoves,
  type CampPlayer,
} from './camp.compute';
import type {
  CampBattleDto,
  CampDateDto,
  CampDto,
  CampReportDatesDto,
  UpsertBattleDto,
} from './dtos/team-camp.dto';

// GET /api/team/:teamId/camp (PROMPT_api_spring.md §2–§3).
//  - 40-man: MLB's 40-man roster now.
//  - Invitees: MLB's nonRosterInvitees roster for the season (filled for the
//    coming spring and kept for 2025, but empty for 2026) plus the stored
//    "invited non-roster … to spring training" moves, which are more
//    complete (2025 Astros: 20 invited vs 15 on MLB's list) — minus anyone
//    since gone from the club.
//  - Site: the club's springVenue; first/last spring game from the schedule;
//    Opening Day from the league calendar.
//  - Battles and report dates: editorial (x-admin-key), one setting per club
//    and season.
//  - Cached 1 h per club and season; admin writes clear it.

const CACHE_MS = 3600_000;
export const MAX_BATTLES = 4;
const SIXTY_DAY_IL = 'D60';

function base(): string {
  return (process.env.MLB_API_BASE ?? 'https://statsapi.mlb.com/api').replace(
    /\/+$/,
    '',
  );
}

function todayEt(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

type RosterRow = {
  person?: { id?: number; fullName?: string };
  jerseyNumber?: string;
  position?: { abbreviation?: string };
  status?: { code?: string };
};

type Editorial = {
  battles: Record<
    string,
    { title: string; candidates: CampBattleDto['candidates'] }
  >;
  reportDates: { pitchersCatchers?: string; fullSquad?: string };
};

const settingKey = (teamId: number, season: number): string =>
  `camp.${teamId}.${season}`;

@Injectable()
export class CampService {
  private readonly log = new Logger(CampService.name);
  private readonly cache = new Map<
    string,
    { data: CampDto | null; expiresAt: number }
  >();

  constructor(
    @InjectRepository(Transaction)
    private readonly repo: Repository<Transaction>,
    @InjectRepository(AppSetting)
    private readonly settings: Repository<AppSetting>,
    private readonly league: LeagueStatusService,
  ) {}

  /** The camp season: next spring's in the off-season, this one's in the preseason. */
  async campSeason(
    raw?: string,
  ): Promise<{ season: number; openingDay: string | null }> {
    const s = await this.league.getStatus();
    let season: number;
    if (raw != null && raw !== '') {
      season = Number(raw);
      if (!Number.isInteger(season) || season < 1900 || season > 3000) {
        throw new BadRequestException('season must be a year');
      }
    } else {
      season = s.phase === 'offseason' ? s.season + 1 : s.season;
    }
    const opening =
      s.calendar.find((e) => e.id === `opening-day-${season}`)?.date ??
      (season === s.season ? s.dates.openingDay : null);
    return { season, openingDay: opening };
  }

  async get(
    teamId: number,
    seasonRaw?: string,
    now = new Date(),
  ): Promise<CampDto> {
    const { season, openingDay } = await this.campSeason(seasonRaw);
    const key = `${teamId}|${season}`;
    const hit = this.cache.get(key);
    let data: CampDto | null;
    if (hit != null && Date.now() < hit.expiresAt) data = hit.data;
    else {
      data = await this.build(teamId, season, openingDay, todayEt(now));
      this.cache.set(key, { data, expiresAt: Date.now() + CACHE_MS });
    }
    if (data == null) {
      throw new NotFoundException(
        `No ${season} camp for team ${teamId} yet (from Jan 1 or the first invitee, through Opening Day)`,
      );
    }
    return data;
  }

  /** null when outside the camp window. */
  private async build(
    teamId: number,
    season: number,
    openingDay: string | null,
    today: string,
  ): Promise<CampDto | null> {
    const [forty, nri, site, spring] = await Promise.all([
      this.roster(teamId, '40Man', null),
      this.roster(teamId, 'nonRosterInvitees', season).catch(
        () => [] as RosterRow[],
      ),
      this.site(teamId).catch(() => null),
      this.springGames(teamId, season).catch(() => null),
    ]);
    const fortyIds = new Set(
      forty.map((p) => p.person?.id).filter((id): id is number => id != null),
    );
    const invited = invitedFromMoves(
      await this.inviteRows(teamId, season),
      teamId,
      season,
      fortyIds,
    );
    for (const p of nri) {
      const id = p.person?.id;
      if (id != null && !fortyIds.has(id) && !invited.has(id)) {
        invited.set(id, {
          name: p.person?.fullName ?? '',
          pos: p.position?.abbreviation ?? null,
        });
      }
    }
    if (!campAvailable(today, season, invited.size > 0, openingDay))
      return null;

    const nriById = new Map(nri.map((p) => [p.person?.id, p]));
    const players: CampPlayer[] = [
      ...forty
        .filter((p) => p.person?.id != null)
        .map((p) => ({
          mlbId: p.person!.id!,
          name: p.person?.fullName ?? '',
          pos: p.position?.abbreviation ?? '',
          number:
            p.jerseyNumber != null && p.jerseyNumber !== ''
              ? p.jerseyNumber
              : null,
          invitee: false,
          prospectRank: null,
        })),
      ...[...invited].map(([id, v]) => {
        const r = nriById.get(id);
        return {
          mlbId: id,
          name: r?.person?.fullName ?? v.name,
          pos: r?.position?.abbreviation ?? v.pos ?? '',
          number:
            r?.jerseyNumber != null && r.jerseyNumber !== ''
              ? r.jerseyNumber
              : null,
          invitee: true,
          prospectRank: null,
        };
      }),
    ];
    const fortyMan = forty.filter(
      (p) => p.status?.code !== SIXTY_DAY_IL,
    ).length;
    const ed = await this.editorial(teamId, season);
    const dates: CampDateDto[] = [];
    if (ed.reportDates.pitchersCatchers != null) {
      dates.push({
        date: ed.reportDates.pitchersCatchers,
        label: 'Pitchers & catchers report',
        approximate: true,
      });
    }
    if (ed.reportDates.fullSquad != null) {
      dates.push({
        date: ed.reportDates.fullSquad,
        label: 'Full squad reports',
        approximate: true,
      });
    }
    if (spring?.first != null)
      dates.push({
        date: spring.first,
        label: 'First spring game',
        approximate: false,
      });
    if (spring?.last != null)
      dates.push({
        date: spring.last,
        label: 'Final spring game',
        approximate: false,
      });
    if (openingDay != null)
      dates.push({
        date: openingDay,
        label: 'Opening Day',
        approximate: false,
      });
    dates.sort((a, b) => a.date.localeCompare(b.date));
    return {
      season,
      site,
      counts: campCounts(players, fortyMan),
      groups: groupPlayers(players),
      dates,
      battles: Object.entries(ed.battles).map(([id, b]) => ({ id, ...b })),
      firstGame: spring?.firstGame ?? null,
    };
  }

  /** The stored moves of everyone this club invited for this camp. */
  private async inviteRows(
    teamId: number,
    season: number,
  ): Promise<Transaction[]> {
    const from = `${season - 1}-10-01`;
    const invited = await this.repo
      .createQueryBuilder('t')
      .select('DISTINCT t.personId', 'personId')
      .where('t.toTeamId = :team', { team: teamId })
      .andWhere('t.moveDate >= :from', { from })
      .andWhere('t.description LIKE :inv', { inv: '%invited non-roster%' })
      .getRawMany<{ personId: number }>();
    const ids = invited.map((r) => Number(r.personId));
    if (ids.length === 0) return [];
    return this.repo.find({
      where: { personId: In(ids), moveDate: MoreThanOrEqual(from) },
    });
  }

  private async roster(
    teamId: number,
    rosterType: '40Man' | 'nonRosterInvitees',
    season: number | null,
  ): Promise<RosterRow[]> {
    const url = `${base()}/v1/teams/${teamId}/roster?rosterType=${rosterType}${season != null ? `&season=${season}` : ''}`;
    const res = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(`MLB roster ${res.status}`);
    const body = (await res.json()) as { roster?: RosterRow[] };
    return Array.isArray(body.roster) ? body.roster : [];
  }

  private async site(
    teamId: number,
  ): Promise<{ name: string; city: string } | null> {
    const res = await fetch(
      `${base()}/v1/teams/${teamId}?hydrate=springVenue`,
      {
        headers: { Accept: 'application/json' },
      },
    );
    if (!res.ok) throw new Error(`MLB team ${res.status}`);
    const body = (await res.json()) as {
      teams?: {
        springVenue?: {
          name?: string;
          location?: { city?: string; stateAbbrev?: string };
        };
      }[];
    };
    const v = body.teams?.[0]?.springVenue;
    if (v?.name == null) return null;
    const city = [v.location?.city, v.location?.stateAbbrev]
      .filter(Boolean)
      .join(', ');
    return { name: v.name, city };
  }

  private async springGames(
    teamId: number,
    season: number,
  ): Promise<{
    first: string | null;
    last: string | null;
    firstGame: CampDto['firstGame'];
  }> {
    const res = await fetch(
      `${base()}/v1/schedule?sportId=1&gameType=S&teamId=${teamId}&season=${season}`,
      { headers: { Accept: 'application/json' } },
    );
    if (!res.ok) throw new Error(`MLB schedule ${res.status}`);
    type Side = { team?: { id?: number; name?: string } };
    const body = (await res.json()) as {
      dates?: {
        date: string;
        games?: { teams?: { away?: Side; home?: Side } }[];
      }[];
    };
    const days = [...(body.dates ?? [])].sort((a, b) =>
      a.date.localeCompare(b.date),
    );
    // A split-squad first day has two games: prefer the one at the club's
    // own spring site (the header reads "vs {OPP} · {site city}").
    const firstDay = days[0]?.games ?? [];
    const g =
      firstDay.find((x) => x.teams?.home?.team?.id === teamId) ?? firstDay[0];
    let firstGame: CampDto['firstGame'] = null;
    if (g != null) {
      const home = g.teams?.home?.team?.id === teamId;
      const opp = home ? g.teams?.away?.team : g.teams?.home?.team;
      firstGame = {
        date: days[0].date,
        opponentId: opp?.id ?? null,
        opponentName: opp?.name ?? '',
        home,
      };
    }
    return {
      first: days[0]?.date ?? null,
      last: days[days.length - 1]?.date ?? null,
      firstGame,
    };
  }

  // ── editorial (§3) ──

  private async editorial(teamId: number, season: number): Promise<Editorial> {
    const row = await this.settings.findOne({
      where: { key: settingKey(teamId, season) },
    });
    const v = (row?.value ?? {}) as Partial<Editorial>;
    return { battles: v.battles ?? {}, reportDates: v.reportDates ?? {} };
  }

  private async saveEditorial(
    teamId: number,
    season: number,
    e: Editorial,
  ): Promise<void> {
    await this.settings.save({
      key: settingKey(teamId, season),
      value: e,
      updatedAt: new Date(),
    });
    this.cache.delete(`${teamId}|${season}`);
  }

  async upsertBattle(
    teamId: number,
    id: string,
    body: UpsertBattleDto,
    seasonRaw?: string,
  ): Promise<CampBattleDto[]> {
    const { season } = await this.campSeason(seasonRaw);
    const ed = await this.editorial(teamId, season);
    if (
      ed.battles[id] == null &&
      Object.keys(ed.battles).length >= MAX_BATTLES
    ) {
      throw new BadRequestException(`at most ${MAX_BATTLES} battles per club`);
    }
    ed.battles[id] = {
      title: body.title,
      candidates: body.candidates.map((c) => ({
        mlbId: c.mlbId ?? null,
        name: c.name,
      })),
    };
    await this.saveEditorial(teamId, season, ed);
    return Object.entries(ed.battles).map(([bid, b]) => ({ id: bid, ...b }));
  }

  async deleteBattle(
    teamId: number,
    id: string,
    seasonRaw?: string,
  ): Promise<CampBattleDto[]> {
    const { season } = await this.campSeason(seasonRaw);
    const ed = await this.editorial(teamId, season);
    if (ed.battles[id] == null) throw new NotFoundException(`No battle ${id}`);
    delete ed.battles[id];
    await this.saveEditorial(teamId, season, ed);
    return Object.entries(ed.battles).map(([bid, b]) => ({ id: bid, ...b }));
  }

  async setReportDates(
    teamId: number,
    body: CampReportDatesDto,
    seasonRaw?: string,
  ): Promise<CampReportDatesDto> {
    const { season } = await this.campSeason(seasonRaw);
    const ed = await this.editorial(teamId, season);
    ed.reportDates = {
      ...(body.pitchersCatchers != null
        ? { pitchersCatchers: body.pitchersCatchers }
        : {}),
      ...(body.fullSquad != null ? { fullSquad: body.fullSquad } : {}),
    };
    await this.saveEditorial(teamId, season, ed);
    return ed.reportDates;
  }
}
