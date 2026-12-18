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
  Optional,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { Transaction } from '../persistence/entities/transaction.entity';
import { LeagueStatusService } from '../league/league-status.service';
import { buildTeamIndex } from './transactions.classify';
import { TransactionsSource } from './transactions.source';
import { TransactionsService } from './transactions.service';
import {
  countUnavailable,
  deriveUnavailable,
  rosterUnavailable,
  STATUS_LIST,
  type UnavailableEntry,
} from './availability.compute';
import type { MlbPersonWithRoster, TeamInfo } from './transactions.types';
import type {
  InjuredListDto,
  PlayerStatusDto,
  UnavailableCountDto,
} from './dtos/transaction.dto';

// Why a player is off the active roster (PROMPT_api_unavailable.md §2–§4).
//  - Where he is now: MLB's 40-man roster status codes (D60/D15/D10/D7, PL,
//    BRV), preferred over the stored moves (§1). Restricted players leave
//    the 40-man, so restricted comes from the moves (major-league
//    placements only). If MLB's roster call fails, everything comes from
//    the moves.
//  - Dates and injury text: from the matching placement move.
//  - Cached 60 s in season / around the deadline, 5 min otherwise; cleared
//    when the ingest writes.

const HOT_TTL_MS = 60_000;
const COLD_TTL_MS = 5 * 60_000;
const TEAMS_TTL_MS = 24 * 3600_000;
export const MAX_BATCH = 50;

const MINOR_LEVELS = new Set(['AAA', 'AA', 'A+', 'A', 'ROK']);

type Cached<T> = { data: T; expiresAt: number };

@Injectable()
export class AvailabilityService {
  private readonly log = new Logger(AvailabilityService.name);
  private readonly teamCache = new Map<number, Cached<UnavailableEntry[]>>();
  private readonly playerCache = new Map<number, Cached<PlayerStatusDto>>();
  private teams: Cached<Map<number, TeamInfo>> | null = null;

  constructor(
    @InjectRepository(Transaction)
    private readonly repo: Repository<Transaction>,
    private readonly transactions: TransactionsService,
    private readonly source: TransactionsSource,
    @Optional() private readonly league?: LeagueStatusService,
  ) {}

  invalidate(): void {
    this.teamCache.clear();
    this.playerCache.clear();
  }

  private async ttl(): Promise<number> {
    const hot = (await this.league?.isHot().catch(() => false)) ?? false;
    return hot ? HOT_TTL_MS : COLD_TTL_MS;
  }

  /** GET /team/:teamId/injured-list */
  async teamList(teamId: number): Promise<InjuredListDto> {
    return { items: await this.team(teamId) };
  }

  /** GET /team/:teamId/injured-list/count */
  async teamCount(teamId: number): Promise<UnavailableCountDto> {
    return countUnavailable(await this.team(teamId));
  }

  private async team(teamId: number): Promise<UnavailableEntry[]> {
    const hit = this.teamCache.get(teamId);
    if (hit != null && Date.now() < hit.expiresAt) return hit.data;
    let data: UnavailableEntry[];
    try {
      const roster = await this.source.fetchRoster(teamId, '40Man');
      const listed = roster
        .filter(
          (p) =>
            p.person?.id != null &&
            p.status?.code != null &&
            STATUS_LIST[p.status.code] != null,
        )
        .map((p) => p.person!.id!);
      const rows = await this.transactions.unavailableRows(teamId, listed);
      const byPerson = new Map<number, Transaction[]>();
      for (const r of rows) {
        const l = byPerson.get(r.personId) ?? [];
        l.push(r);
        byPerson.set(r.personId, l);
      }
      // A listed player with no matching move stored (e.g. placed before
      // the stored history): his roster entry's start date.
      const missing = listed.filter((id) => !byPerson.has(id));
      const entryStart = await this.entryStarts(missing, teamId);
      data = rosterUnavailable(
        roster,
        byPerson,
        deriveUnavailable(rows, teamId),
        teamId,
        (id) => entryStart.get(id) ?? null,
      );
    } catch (err: unknown) {
      this.log.warn(
        `Roster ${teamId} failed, using stored moves: ${String(err)}`,
      );
      data = (await this.transactions.injuredList(teamId)).items;
    }
    this.teamCache.set(teamId, {
      data,
      expiresAt: Date.now() + (await this.ttl()),
    });
    return data;
  }

  /** Start date of each player's current roster entry with this club. */
  private async entryStarts(
    ids: readonly number[],
    teamId: number,
  ): Promise<Map<number, string>> {
    const out = new Map<number, string>();
    if (ids.length === 0) return out;
    for (const p of await this.source.fetchPeople(ids)) {
      const start = currentEntry(p, teamId)?.startDate;
      if (start != null) out.set(p.id, start);
    }
    return out;
  }

  /** GET /player/:mlbId/status and /players/status?ids= */
  async statuses(
    ids: readonly number[],
  ): Promise<Record<string, PlayerStatusDto>> {
    if (ids.length === 0) return {};
    if (ids.length > MAX_BATCH) {
      throw new BadRequestException(`at most ${MAX_BATCH} ids`);
    }
    const out: Record<string, PlayerStatusDto> = {};
    const want: number[] = [];
    for (const id of ids) {
      const hit = this.playerCache.get(id);
      if (hit != null && Date.now() < hit.expiresAt) out[id] = hit.data;
      else want.push(id);
    }
    if (want.length > 0) {
      const people = await this.source.fetchPeopleCurrent(want);
      const teams = await this.teamIndex();
      const ttl = await this.ttl();
      for (const p of people) {
        const s = await this.statusOf(p, teams);
        out[p.id] = s;
        this.playerCache.set(p.id, { data: s, expiresAt: Date.now() + ttl });
      }
    }
    return out;
  }

  private async statusOf(
    p: MlbPersonWithRoster,
    teams: Map<number, TeamInfo>,
  ): Promise<PlayerStatusDto> {
    const none: PlayerStatusDto = {
      kind: 'active',
      entry: null,
      level: null,
      teamName: null,
      since: null,
      how: null,
    };
    const club = p.currentTeam;
    const info = club != null ? teams.get(club.id) : undefined;
    if (club == null || info == null) {
      return { ...none, kind: 'unaffiliated', teamName: club?.name ?? null };
    }
    if (info.level === 'MLB') {
      const entry = (await this.team(club.id)).find(
        (e) => e.player.mlbId === p.id,
      );
      return entry != null ? { ...none, kind: 'unavailable', entry } : none;
    }
    if (info.level == null || !MINOR_LEVELS.has(info.level)) {
      return { ...none, kind: 'unaffiliated', teamName: club.name ?? null };
    }
    // How and when he went down: his latest move to this organisation's minors.
    const rows = await this.repo.find({
      where: {
        personId: p.id,
        toTeamId: info.orgId,
        typeCode: In(['OPT', 'OUT', 'ASG', 'CLW', 'SFA', 'SGN', 'TR']),
      },
      order: { moveDate: 'DESC', providerId: 'DESC' },
    });
    const down = rows.find(
      (r) =>
        r.toLevel !== 'MLB' &&
        r.type !== 'injury' &&
        (r.typeCode === 'OPT' ||
          r.typeCode === 'OUT' ||
          r.type === 'assignment'),
    );
    const how =
      down?.typeCode === 'OPT'
        ? 'optioned'
        : down?.typeCode === 'OUT'
          ? 'outrighted'
          : 'assigned';
    return {
      ...none,
      kind: 'minors',
      level: info.level as PlayerStatusDto['level'],
      teamName: club.name ?? null,
      since: down?.moveDate ?? currentEntry(p, club.id)?.startDate ?? null,
      how,
    };
  }

  private async teamIndex(): Promise<Map<number, TeamInfo>> {
    if (this.teams != null && Date.now() < this.teams.expiresAt) {
      return this.teams.data;
    }
    const season = new Date().getUTCFullYear();
    const data = buildTeamIndex(await this.source.fetchTeams(season));
    this.teams = { data, expiresAt: Date.now() + TEAMS_TTL_MS };
    return data;
  }
}

/** The player's open (or latest) roster entry with a club. */
function currentEntry(
  p: MlbPersonWithRoster,
  teamId: number,
): { startDate?: string } | undefined {
  return [...(p.rosterEntries ?? [])]
    .filter((e) => e.team?.id === teamId && e.startDate != null)
    .sort((a, b) => (b.startDate ?? '').localeCompare(a.startDate ?? ''))[0];
}
