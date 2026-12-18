/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import { BadRequestException, Injectable, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, In, Repository } from 'typeorm';
import { Transaction } from '../persistence/entities/transaction.entity';
import { LeagueStatusService } from '../league/league-status.service';
import { awayEmphasis, direction } from './transactions.classify';
import { deriveUnavailable, isInjuredList } from './availability.compute';
import { isAlertable, SINCE_MAX_DAYS } from './follow-alerts';

const SINCE_MAX_ROWS = 1000;
import {
  LEGACY_TX_TYPES,
  TX_TYPES,
  type Level,
  type AwayList,
  type ServedTxType,
  type TxType,
} from './transactions.types';
import {
  InjuredListDto,
  UnavailableEntryDto,
  TransactionDto,
  TransactionListDto,
  TransactionsSinceDto,
} from './dtos/transaction.dto';

// The transactions endpoints (§4). Read only from rows the ingest stored;
// never calls MLB. Cached 60 s in season / around the deadline, 5 min
// otherwise; the ingest drops the cache when it writes.

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;
const HOT_TTL_MS = 60_000;
const COLD_TTL_MS = 5 * 60_000;
const YMD = /^\d{4}-\d{2}-\d{2}$/;

export type LeagueQuery = {
  from?: string;
  to?: string;
  types?: string;
  mlbOnly?: string;
  limit?: string;
  cursor?: string;
};

export type TeamQuery = {
  season?: string;
  types?: string;
  limit?: string;
  cursor?: string;
};

type Cursor = { d: string; i: string };

export function encodeCursor(c: Cursor): string {
  return Buffer.from(JSON.stringify(c)).toString('base64url');
}

export function decodeCursor(s: string): Cursor {
  try {
    const c = JSON.parse(
      Buffer.from(s, 'base64url').toString('utf8'),
    ) as Cursor;
    if (typeof c.d === 'string' && YMD.test(c.d) && typeof c.i === 'string') {
      return c;
    }
  } catch {
    /* fall through */
  }
  throw new BadRequestException('invalid cursor');
}

export function parseTypes(
  raw: string | undefined,
  fallback: readonly TxType[],
): TxType[] {
  if (raw == null || raw.trim() === '') return [...fallback];
  const out: TxType[] = [];
  for (const part of raw.split(',')) {
    const t = part.trim();
    if (!(TX_TYPES as readonly string[]).includes(t)) {
      throw new BadRequestException(
        `unknown type "${t}"; expected ${TX_TYPES.join(', ')}`,
      );
    }
    out.push(t as TxType);
  }
  return out;
}

function parseLimit(raw: string | undefined): number {
  if (raw == null || raw === '') return DEFAULT_LIMIT;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1) {
    throw new BadRequestException('limit must be a positive integer');
  }
  return Math.min(n, MAX_LIMIT);
}

function parseDate(raw: string | undefined, name: string): string | null {
  if (raw == null || raw === '') return null;
  if (!YMD.test(raw))
    throw new BadRequestException(`${name} must be YYYY-MM-DD`);
  return raw;
}

function parseBool(raw: string | undefined, fallback: boolean): boolean {
  if (raw == null || raw === '') return fallback;
  if (raw === 'true' || raw === '1') return true;
  if (raw === 'false' || raw === '0') return false;
  throw new BadRequestException('mlbOnly must be true or false');
}

function player(r: Transaction): TransactionDto['player'] {
  return {
    mlbId: r.personId,
    name: r.personName,
    pos: r.pos,
    number: r.number,
  };
}

export function toDto(r: Transaction, teamId?: number): TransactionDto {
  const dto: TransactionDto = {
    id: r.id,
    date: r.moveDate,
    type: (r.type ?? (r.awayList != null ? 'away' : null)) as ServedTxType,
    player: player(r),
    fromTeam:
      r.fromTeamId != null
        ? {
            id: r.fromTeamId,
            abbr: r.fromTeamAbbr ?? '',
            level: r.fromLevel as Level | null,
          }
        : null,
    toTeam:
      r.toTeamId != null
        ? {
            id: r.toTeamId,
            abbr: r.toTeamAbbr ?? '',
            level: r.toLevel as Level | null,
          }
        : null,
    description: r.description,
    emphasis: r.emphasis ?? awayEmphasis(r),
    ...(r.type == null && r.awayList != null
      ? { awayList: r.awayList as AwayList }
      : {}),
  };
  if (teamId != null) {
    dto.direction = direction(
      {
        type: r.type as TxType | null,
        typeCode: r.typeCode,
        fromTeamId: r.fromTeamId,
        toTeamId: r.toTeamId,
        fromLevel: r.fromLevel as Level | null,
        toLevel: r.toLevel as Level | null,
        mlbRelevant: r.mlbRelevant,
        statusAction: r.statusAction as
          | 'placed'
          | 'transferred'
          | 'activated'
          | null,
      },
      teamId,
    );
  }
  return dto;
}

/**
 * The club's current injured list from its stored moves: a player is on it
 * when his latest status-defining move is an IL placement or transfer by
 * that club at the major-league level. Rehab assignments don't end a stint;
 * any later move (activated, traded, released, elected free agency…) does.
 */
export function deriveInjuredList(
  rows: readonly Transaction[],
  teamId: number,
): UnavailableEntryDto[] {
  // The injured lists only (the away lists are the availability endpoint's).
  return deriveUnavailable(rows, teamId).filter((e) => isInjuredList(e.list));
}

@Injectable()
export class TransactionsService {
  private readonly cache = new Map<
    string,
    { data: unknown; expiresAt: number }
  >();

  constructor(
    @InjectRepository(Transaction)
    private readonly repo: Repository<Transaction>,
    @Optional() private readonly league?: LeagueStatusService,
  ) {}

  invalidate(): void {
    this.cache.clear();
  }

  private async cached<T>(key: string, load: () => Promise<T>): Promise<T> {
    const hit = this.cache.get(key);
    if (hit != null && Date.now() < hit.expiresAt) return hit.data as T;
    const data = await load();
    const hot = (await this.league?.isHot()) ?? false;
    this.cache.set(key, {
      data,
      expiresAt: Date.now() + (hot ? HOT_TTL_MS : COLD_TTL_MS),
    });
    return data;
  }

  async listLeague(q: LeagueQuery): Promise<TransactionListDto> {
    // Defaults stay the original types (the new ones are opt-in).
    const types = parseTypes(
      q.types,
      LEGACY_TX_TYPES.filter((t) => t !== 'injury'),
    );
    const mlbOnly = parseBool(q.mlbOnly, true);
    const limit = parseLimit(q.limit);
    const from = parseDate(q.from, 'from');
    const to = parseDate(q.to, 'to');
    const cursor =
      q.cursor != null && q.cursor !== '' ? decodeCursor(q.cursor) : null;
    const key = JSON.stringify([
      'league',
      types,
      mlbOnly,
      limit,
      from,
      to,
      cursor,
    ]);
    return this.cached(key, async () => {
      const qb = this.repo
        .createQueryBuilder('t')
        .where('t.type IN (:...types)', { types });
      if (mlbOnly) qb.andWhere('t.mlbRelevant = :rel', { rel: true });
      if (from != null) qb.andWhere('t.moveDate >= :from', { from });
      if (to != null) qb.andWhere('t.moveDate <= :to', { to });
      return this.page(qb, limit, cursor);
    });
  }

  /**
   * GET /transactions/since?at=ISO (PROMPT_api_follow_alerts.md §1): what a
   * device that was offline missed — the follow-alert rows stored or updated
   * since `at` (at most 7 days back), newest first.
   */
  async since(
    atRaw: string | undefined,
    now: Date = new Date(),
  ): Promise<TransactionsSinceDto> {
    const at = atRaw != null && atRaw !== '' ? new Date(atRaw) : null;
    if (at == null || Number.isNaN(at.getTime())) {
      throw new BadRequestException('at must be an ISO datetime');
    }
    const floor = new Date(now.getTime() - SINCE_MAX_DAYS * 24 * 3600_000);
    const from = at < floor ? floor : at;
    const rows = await this.repo
      .createQueryBuilder('t')
      .where('t.updatedAt >= :from', { from })
      .andWhere(
        new Brackets((b) =>
          b
            .where('(t.type IN (:...types) AND t.mlbRelevant = :rel)', {
              types: LEGACY_TX_TYPES,
              rel: true,
            })
            .orWhere(
              '(t.type IS NULL AND t.awayList IS NOT NULL AND t.toLevel = :mlb)',
              {
                mlb: 'MLB',
              },
            ),
        ),
      )
      .orderBy('t.moveDate', 'DESC')
      .addOrderBy('t.id', 'DESC')
      .take(SINCE_MAX_ROWS)
      .getMany();
    return {
      items: rows.filter(isAlertable).map((r) => toDto(r)),
      from: from.toISOString(),
      at: now.toISOString(),
    };
  }

  async listTeam(teamId: number, q: TeamQuery): Promise<TransactionListDto> {
    const types = parseTypes(q.types, LEGACY_TX_TYPES);
    const limit = parseLimit(q.limit);
    const season =
      q.season != null && q.season !== ''
        ? Number(q.season)
        : Number(new Date().toISOString().slice(0, 4));
    if (!Number.isInteger(season) || season < 1900 || season > 3000) {
      throw new BadRequestException('season must be a year');
    }
    const cursor =
      q.cursor != null && q.cursor !== '' ? decodeCursor(q.cursor) : null;
    const key = JSON.stringify(['team', teamId, types, limit, season, cursor]);
    return this.cached(key, async () => {
      const qb = this.repo
        .createQueryBuilder('t')
        .where('t.type IN (:...types)', { types })
        .andWhere(
          new Brackets((b) =>
            b
              .where('t.fromTeamId = :team', { team: teamId })
              .orWhere('t.toTeamId = :team', { team: teamId }),
          ),
        )
        .andWhere('t.moveDate >= :start AND t.moveDate <= :end', {
          start: `${season}-01-01`,
          end: `${season}-12-31`,
        });
      return this.page(qb, limit, cursor, teamId);
    });
  }

  /**
   * The club's unavailable players from its stored moves alone (injured and
   * away lists). The availability service prefers MLB's roster status codes
   * and falls back to this.
   */
  async injuredList(teamId: number): Promise<InjuredListDto> {
    return this.cached(JSON.stringify(['il', teamId]), async () => ({
      items: deriveUnavailable(await this.unavailableRows(teamId), teamId),
    }));
  }

  /** Every stored move of the players placed on a list by this club in the last 400 days. */
  async unavailableRows(
    teamId: number,
    extraIds: readonly number[] = [],
  ): Promise<Transaction[]> {
    const since = new Date(Date.now() - 400 * 24 * 3600_000)
      .toISOString()
      .slice(0, 10);
    const candidates = await this.repo
      .createQueryBuilder('t')
      .select('DISTINCT t.personId', 'personId')
      .where('t.toTeamId = :team', { team: teamId })
      .andWhere('t.toLevel = :mlb', { mlb: 'MLB' })
      .andWhere(
        new Brackets((b) =>
          b
            .where('(t.type = :inj AND t.statusAction IN (:...acts))', {
              inj: 'injury',
              acts: ['placed', 'transferred'],
            })
            .orWhere('(t.awayList IS NOT NULL AND t.statusAction = :placed)', {
              placed: 'placed',
            }),
        ),
      )
      .andWhere('t.moveDate >= :since', { since })
      .getRawMany<{ personId: number }>();
    const ids = [
      ...new Set([...candidates.map((c) => Number(c.personId)), ...extraIds]),
    ];
    if (ids.length === 0) return [];
    return this.repo.find({ where: { personId: In(ids) } });
  }

  private async page(
    qb: ReturnType<Repository<Transaction>['createQueryBuilder']>,
    limit: number,
    cursor: Cursor | null,
    teamId?: number,
  ): Promise<TransactionListDto> {
    if (cursor != null) {
      qb.andWhere(
        new Brackets((b) =>
          b
            .where('t.moveDate < :cd', { cd: cursor.d })
            .orWhere('(t.moveDate = :cd AND t.id < :ci)', {
              cd: cursor.d,
              ci: cursor.i,
            }),
        ),
      );
    }
    const rows = await qb
      .orderBy('t.moveDate', 'DESC')
      .addOrderBy('t.id', 'DESC')
      .take(limit + 1)
      .getMany();
    const items = rows.slice(0, limit);
    const last = items[items.length - 1];
    return {
      items: items.map((r) => toDto(r, teamId)),
      nextCursor:
        rows.length > limit && last != null
          ? encodeCursor({ d: last.moveDate, i: last.id })
          : null,
    };
  }
}
