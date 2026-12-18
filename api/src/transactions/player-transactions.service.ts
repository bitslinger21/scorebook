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
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { Transaction } from '../persistence/entities/transaction.entity';
import { PlayerTransactionsSync } from '../persistence/entities/player-transactions-sync.entity';
import {
  buildTeamIndex,
  ClassifiedTransaction,
  classifyTransaction,
  isIngestible,
  transactionKey,
} from './transactions.classify';
import { TransactionsSource } from './transactions.source';
import { parseTypes, toDto } from './transactions.service';
import { TX_TYPES, type TeamInfo, type TxType } from './transactions.types';
import {
  PlayerTransactionDto,
  PlayerTransactionsDto,
} from './dtos/transaction.dto';

// A player's career of moves (PROMPT_api_player_moves.md §2, §4).
//  - The first request for a player (or one whose fetch is over 7 days old)
//    fetches his whole history from MLB, classifies it with the league
//    ingest's pipeline and stores it in `transaction`. Rows dated on or
//    after the league ingest's start (2026-02-01) belong to that ingest and
//    are never written here, so Home and the team endpoints can't change.
//  - Concurrent first requests share one fetch.
//  - Served from the stored rows, cached 10 min per player and query.

const REFRESH_MS = 7 * 24 * 3600_000;
const CACHE_MS = 10 * 60_000;
const TEAMS_TTL_MS = 24 * 3600_000;
const MAX_ROWS = 1000;
const WRITE_BATCH = 500;
/** See ClassifyContext.fromLookbackDays. */
const CAREER_LOOKBACK_DAYS = 7;

export type PlayerQuery = { types?: string; scope?: string };

type Drafts = { year: number; teamId: number }[];

function leagueIngestFrom(): string {
  return process.env.TRANSACTIONS_BACKFILL_FROM ?? '2026-02-01';
}

function parseScope(raw: string | undefined): 'all' | 'mlb' {
  if (raw == null || raw === '' || raw === 'all') return 'all';
  if (raw === 'mlb') return 'mlb';
  throw new BadRequestException("scope must be 'all' or 'mlb'");
}

/**
 * The type served on this endpoint. MLB files a drafted player's signing as
 * a plain `SGN` "signed" move; it is a draft-pick signing when the player's
 * MLB draft record names the same club in the same year. Stored rows keep
 * `signing`, so the league and team endpoints are unchanged.
 */
export function playerMoveType(
  r: Pick<Transaction, 'type' | 'typeCode' | 'toTeamId' | 'moveDate'>,
  drafts: Drafts | null,
): TxType | null {
  const type = r.type as TxType | null;
  if (
    type === 'signing' &&
    r.typeCode === 'SGN' &&
    r.toTeamId != null &&
    (drafts ?? []).some(
      (d) =>
        d.teamId === r.toTeamId && d.year === Number(r.moveDate.slice(0, 4)),
    )
  ) {
    return 'draft';
  }
  return type;
}

@Injectable()
export class PlayerTransactionsService {
  private readonly log = new Logger(PlayerTransactionsService.name);
  private readonly inflight = new Map<
    number,
    Promise<PlayerTransactionsSync>
  >();
  private readonly cache = new Map<
    string,
    { data: PlayerTransactionsDto; expiresAt: number }
  >();
  private readonly teamsCache = new Map<
    number,
    { index: Map<number, TeamInfo>; expiresAt: number }
  >();

  constructor(
    @InjectRepository(Transaction)
    private readonly repo: Repository<Transaction>,
    @InjectRepository(PlayerTransactionsSync)
    private readonly syncs: Repository<PlayerTransactionsSync>,
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly source: TransactionsSource,
  ) {}

  /** Drop cached responses: one player's, or everyone's (league ingest writes). */
  invalidate(mlbId?: number): void {
    if (mlbId == null) {
      this.cache.clear();
      return;
    }
    for (const k of this.cache.keys()) {
      if (k.startsWith(`${mlbId}|`)) this.cache.delete(k);
    }
  }

  async list(mlbId: number, q: PlayerQuery): Promise<PlayerTransactionsDto> {
    const types = parseTypes(
      q.types,
      TX_TYPES.filter((t) => t !== 'injury'),
    );
    const scope = parseScope(q.scope);
    const sync = await this.ensureSynced(mlbId);
    const key = `${mlbId}|${types.join(',')}|${scope}`;
    const hit = this.cache.get(key);
    if (hit != null && Date.now() < hit.expiresAt) return hit.data;

    const rows = await this.repo.find({
      where: { personId: mlbId },
      order: { moveDate: 'DESC', id: 'DESC' },
    });
    const items: PlayerTransactionDto[] = [];
    const seen = new Set<string>();
    for (const r of rows) {
      const type = playerMoveType(r, sync.drafts);
      if (type == null || !types.includes(type)) continue;
      if (scope === 'mlb' && !r.mlbRelevant) continue;
      // MLB sometimes posts one move twice under two ids (§4): keep one.
      const dup = [
        r.moveDate,
        type,
        r.fromTeamId,
        r.toTeamId,
        r.description,
      ].join('|');
      if (seen.has(dup)) continue;
      seen.add(dup);
      items.push({
        ...toDto(r),
        type,
        scope: r.mlbRelevant ? 'mlb' : 'minors',
      });
    }
    if (items.length > MAX_ROWS) {
      this.log.warn(
        `Player ${mlbId}: ${items.length} moves, capped at ${MAX_ROWS}`,
      );
      items.length = MAX_ROWS;
    }
    const data: PlayerTransactionsDto = {
      player: { mlbId, name: sync.name },
      items,
      fetchedAt: sync.fetchedAt.toISOString(),
    };
    this.cache.set(key, { data, expiresAt: Date.now() + CACHE_MS });
    return data;
  }

  /** The player's sync row, fetching his career first when missing or stale. */
  async ensureSynced(mlbId: number): Promise<PlayerTransactionsSync> {
    const existing = await this.syncs.findOneBy({ mlbId });
    if (
      existing != null &&
      Date.now() - new Date(existing.fetchedAt).getTime() < REFRESH_MS
    ) {
      return existing;
    }
    let pending = this.inflight.get(mlbId);
    if (pending == null) {
      pending = this.fetchCareer(mlbId).finally(() =>
        this.inflight.delete(mlbId),
      );
      this.inflight.set(mlbId, pending);
    }
    try {
      return await pending;
    } catch (err: unknown) {
      if (err instanceof NotFoundException) throw err;
      if (existing != null) {
        // A failed refresh serves what's stored.
        this.log.warn(`Career refresh for ${mlbId} failed: ${String(err)}`);
        return existing;
      }
      this.log.warn(`Career fetch for ${mlbId} failed: ${String(err)}`);
      throw new ServiceUnavailableException(
        "Couldn't fetch this player's moves from MLB; try again shortly",
      );
    }
  }

  private async fetchCareer(mlbId: number): Promise<PlayerTransactionsSync> {
    const started = Date.now();
    const person = await this.source.fetchPerson(mlbId);
    if (person == null) throw new NotFoundException(`No MLB player ${mlbId}`);
    const raw = await this.source.fetchPlayerTransactions(mlbId);

    // Each move is classified against its own season's clubs: affiliates
    // change parent clubs, and defunct ones only exist in old seasons.
    const seasons = [
      ...new Set(raw.map((t) => Number((t.date ?? '').slice(0, 4)))),
    ].filter((y) => y > 1900);
    const indexes = new Map<number, Map<number, TeamInfo>>();
    await Promise.all(
      seasons.map(async (y) => indexes.set(y, await this.teamIndex(y))),
    );
    const people = new Map([[mlbId, person]]);
    const classified: ClassifiedTransaction[] = [];
    for (const t of raw) {
      if (t.person?.id !== mlbId || transactionKey(t) == null) continue;
      const teams = indexes.get(Number(t.date.slice(0, 4)));
      if (teams == null || !isIngestible(t, teams)) continue;
      const c = classifyTransaction(t, {
        teams,
        people,
        fromLookbackDays: CAREER_LOOKBACK_DAYS,
      });
      if (c != null) classified.push(c);
    }

    // The league ingest owns everything from its start date on.
    const from = leagueIngestFrom();
    const stored = new Map(
      (
        await this.repo.find({
          select: { id: true, rawHash: true },
          where: { personId: mlbId },
        })
      ).map((r) => [r.id, r.rawHash]),
    );
    const toWrite = classified.filter(
      (c) => c.date < from && stored.get(c.id) !== c.rawHash,
    );
    const now = new Date();
    if (toWrite.length > 0) {
      await this.dataSource.transaction(async (m) => {
        const r = m.getRepository(Transaction);
        for (let i = 0; i < toWrite.length; i += WRITE_BATCH) {
          await r.upsert(
            toWrite
              .slice(i, i + WRITE_BATCH)
              .map((c) => r.create({ ...c, updatedAt: now })),
            ['id'],
          );
        }
      });
    }

    const drafts: Drafts = (person.drafts ?? [])
      .map((d) => ({ year: Number(d.year), teamId: d.team?.id ?? NaN }))
      .filter((d) => Number.isInteger(d.year) && Number.isInteger(d.teamId));
    const dates = classified.map((c) => c.moveDate).sort();
    const sync = await this.syncs.save({
      mlbId,
      name: person.fullName ?? '',
      fetchedAt: now,
      rowCount: classified.length,
      earliestDate: dates[0] ?? null,
      drafts,
    });
    this.invalidate(mlbId);
    this.log.log(
      `Career ${mlbId}: ${raw.length} from MLB, ${classified.length} kept, ${toWrite.length} written in ${Date.now() - started} ms`,
    );
    return sync;
  }

  private async teamIndex(season: number): Promise<Map<number, TeamInfo>> {
    const hit = this.teamsCache.get(season);
    if (hit != null && Date.now() < hit.expiresAt) return hit.index;
    const index = buildTeamIndex(await this.source.fetchTeams(season));
    this.teamsCache.set(season, {
      index,
      expiresAt: Date.now() + TEAMS_TTL_MS,
    });
    return index;
  }
}
