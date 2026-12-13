import { BadRequestException, Injectable, Optional } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, In, Repository } from 'typeorm';
import { Transaction } from '../persistence/entities/transaction.entity';
import { LeagueStatusService } from '../league/league-status.service';
import { direction } from './transactions.classify';
import {
  IL_TYPES,
  LEGACY_TX_TYPES,
  TX_TYPES,
  type IlType,
  type Level,
  type TxType,
} from './transactions.types';
import {
  InjuredListDto,
  InjuredListEntryDto,
  TransactionDto,
  TransactionListDto,
} from './dtos/transaction.dto';

// The transactions endpoints (§4). Read only from rows the ingest stored;
// never calls MLB. Cached 60 s in season / around the deadline, 5 min
// otherwise; the ingest drops the cache when it writes.

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;
const HOT_TTL_MS = 60_000;
const COLD_TTL_MS = 5 * 60_000;
const YMD = /^\d{4}-\d{2}-\d{2}$/;
const IL_ORDER: Readonly<Record<IlType, number>> = Object.fromEntries(
  IL_TYPES.map((t, i) => [t, i]),
) as Record<IlType, number>;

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
    type: r.type as TxType,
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
    emphasis: r.emphasis,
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
): InjuredListEntryDto[] {
  const byPerson = new Map<number, Transaction[]>();
  for (const r of rows) {
    const list = byPerson.get(r.personId) ?? [];
    list.push(r);
    byPerson.set(r.personId, list);
  }
  const out: InjuredListEntryDto[] = [];
  for (const list of byPerson.values()) {
    const defining = list
      .filter(
        (r) =>
          (r.type != null &&
            (LEGACY_TX_TYPES as readonly string[]).includes(r.type) &&
            !(r.type === 'injury' && r.statusAction == null)) ||
          r.statusAction === 'activated',
      )
      .sort(
        (a, b) =>
          a.moveDate.localeCompare(b.moveDate) || a.providerId - b.providerId,
      );
    const last = defining[defining.length - 1];
    if (
      last == null ||
      last.type !== 'injury' ||
      (last.statusAction !== 'placed' && last.statusAction !== 'transferred') ||
      last.toTeamId !== teamId ||
      last.toLevel !== 'MLB' ||
      last.ilType == null
    ) {
      continue;
    }
    // The stint began at the latest placement on or before this move.
    let placed: Transaction | undefined;
    for (let i = defining.length - 1; i >= 0; i--) {
      if (defining[i].statusAction === 'placed') {
        placed = defining[i];
        break;
      }
      if (defining[i].statusAction !== 'transferred') break;
    }
    out.push({
      player: player(last),
      ilType: last.ilType as IlType,
      since: placed?.ilSince ?? placed?.moveDate ?? last.moveDate,
      injury: last.injury ?? placed?.injury ?? null,
      expectedReturn: null,
    });
  }
  out.sort(
    (a, b) =>
      IL_ORDER[a.ilType] - IL_ORDER[b.ilType] ||
      a.since.localeCompare(b.since) ||
      a.player.name.localeCompare(b.player.name),
  );
  return out;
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

  async injuredList(teamId: number): Promise<InjuredListDto> {
    return this.cached(JSON.stringify(['il', teamId]), async () => {
      const since = new Date(Date.now() - 400 * 24 * 3600_000)
        .toISOString()
        .slice(0, 10);
      const candidates = await this.repo
        .createQueryBuilder('t')
        .select('DISTINCT t.personId', 'personId')
        .where('t.type = :inj', { inj: 'injury' })
        .andWhere('t.toTeamId = :team', { team: teamId })
        .andWhere('t.toLevel = :mlb', { mlb: 'MLB' })
        .andWhere('t.statusAction IN (:...acts)', {
          acts: ['placed', 'transferred'],
        })
        .andWhere('t.moveDate >= :since', { since })
        .getRawMany<{ personId: number }>();
      const ids = candidates.map((c) => Number(c.personId));
      if (ids.length === 0) return { items: [] };
      const rows = await this.repo.find({ where: { personId: In(ids) } });
      return { items: deriveInjuredList(rows, teamId) };
    });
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
