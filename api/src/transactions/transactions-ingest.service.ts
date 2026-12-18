/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { Between, DataSource, In, Repository } from 'typeorm';
import { Transaction } from '../persistence/entities/transaction.entity';
import { AppSetting } from '../persistence/entities/app-setting.entity';
import {
  buildTeamIndex,
  classifyTransaction,
  ClassifiedTransaction,
  isIngestible,
  rawHash,
  transactionKey,
} from './transactions.classify';
import { TransactionsSource } from './transactions.source';
import type { MlbPersonWithRoster, TeamInfo } from './transactions.types';

// Ingest (§2): league-wide transactions by date window, upserted.
//  - First run backfills from TRANSACTIONS_BACKFILL_FROM (2026-02-01) in
//    month chunks (MLB has no page size; a month is ~9k rows).
//  - Every run re-fetches the last 7 days: changed rows are updated, rows
//    MLB no longer returns in that window are deleted.
//  - Each window is fetched and classified in full before anything is
//    written, then written in one DB transaction: a failure leaves the
//    stored data as it was.

const BACKFILL_MARKER = 'transactions.backfilledThrough';
const REFRESH_DAYS = 7;
const WRITE_BATCH = 500;
const TEAMS_TTL_MS = 24 * 3600_000;

export type WindowResult = {
  start: string;
  end: string;
  fetched: number;
  kept: number;
  written: number;
  deleted: number;
  unmapped: Record<string, number>;
};

export function addDays(ymd: string, days: number): string {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function todayEt(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

/** [start, end] split at month ends. */
export function monthChunks(start: string, end: string): [string, string][] {
  const out: [string, string][] = [];
  let s = start;
  while (s <= end) {
    const d = new Date(`${s}T00:00:00Z`);
    const monthEnd = new Date(
      Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0),
    )
      .toISOString()
      .slice(0, 10);
    const e = monthEnd < end ? monthEnd : end;
    out.push([s, e]);
    s = addDays(e, 1);
  }
  return out;
}

@Injectable()
export class TransactionsIngestService {
  private readonly log = new Logger(TransactionsIngestService.name);
  private readonly teamsCache = new Map<
    number,
    { index: Map<number, TeamInfo>; expiresAt: number }
  >();
  private running = false;
  /** Called after every write, to drop endpoint caches. */
  onWrite: (() => void) | null = null;
  /**
   * Called after a write with the rows stored for the FIRST time (never
   * re-upserts of a changed row), for the follow-alert events
   * (PROMPT_api_follow_alerts.md §1).
   */
  onNew: ((rows: readonly ClassifiedTransaction[]) => void) | null = null;

  constructor(
    @InjectRepository(Transaction)
    private readonly repo: Repository<Transaction>,
    @InjectRepository(AppSetting)
    private readonly settings: Repository<AppSetting>,
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly source: TransactionsSource,
  ) {}

  private backfillFrom(): string {
    return process.env.TRANSACTIONS_BACKFILL_FROM ?? '2026-02-01';
  }

  /** Backfill what's missing, then refresh the last 7 days. */
  async run(today: string = todayEt()): Promise<WindowResult[]> {
    if (this.running) {
      this.log.warn('Transactions ingest already running; skipped');
      return [];
    }
    this.running = true;
    try {
      const refreshStart = addDays(today, -REFRESH_DAYS);
      const marker = await this.getMarker();
      const windows: [string, string][] = [];
      if (marker == null || marker < addDays(refreshStart, -1)) {
        const from = marker == null ? this.backfillFrom() : addDays(marker, 1);
        windows.push(...monthChunks(from, addDays(refreshStart, -1)));
      }
      windows.push([refreshStart, today]);

      const results: WindowResult[] = [];
      for (const [start, end] of windows) {
        results.push(await this.syncWindow(start, end));
        await this.setMarker(end);
      }
      return results;
    } finally {
      this.running = false;
    }
  }

  /** Make the stored rows dated [start, end] match what MLB returns now. */
  async syncWindow(start: string, end: string): Promise<WindowResult> {
    // 1. Fetch + classify everything first. Any throw leaves the DB alone.
    const raw = await this.source.fetchTransactions(start, end);
    const teams = await this.teamIndex(
      Number(start.slice(0, 4)),
      Number(end.slice(0, 4)),
    );
    const rows = new Map<string, (typeof raw)[number]>();
    for (const t of raw) {
      const key = transactionKey(t);
      if (key != null && isIngestible(t, teams)) rows.set(key, t);
    }

    const existing = await this.repo.find({
      select: { id: true, rawHash: true },
      where: { date: Between(start, end) },
    });
    const storedHash = new Map(existing.map((r) => [r.id, r.rawHash]));
    const changed = [...rows.entries()].filter(
      ([key, t]) => storedHash.get(key) !== rawHash(t),
    );

    const personIds = [
      ...new Set(changed.map(([, t]) => t.person?.id as number)),
    ];
    const people = new Map<number, MlbPersonWithRoster>(
      (await this.source.fetchPeople(personIds)).map((p) => [p.id, p]),
    );

    const unmapped: Record<string, number> = {};
    const classified: ClassifiedTransaction[] = [];
    for (const [, t] of changed) {
      const c = classifyTransaction(t, {
        teams,
        people,
        onUnmapped: (code) => {
          unmapped[code] = (unmapped[code] ?? 0) + 1;
        },
      });
      if (c != null) classified.push(c);
    }
    const toDelete = existing.map((r) => r.id).filter((id) => !rows.has(id));

    // 2. Write in one transaction.
    const now = new Date();
    await this.dataSource.transaction(async (m) => {
      const r = m.getRepository(Transaction);
      for (let i = 0; i < classified.length; i += WRITE_BATCH) {
        const batch = classified
          .slice(i, i + WRITE_BATCH)
          .map((c) => r.create({ ...c, updatedAt: now }));
        await r.upsert(batch, ['id']);
      }
      for (let i = 0; i < toDelete.length; i += WRITE_BATCH) {
        await r.delete({ id: In(toDelete.slice(i, i + WRITE_BATCH)) });
      }
    });

    for (const [code, n] of Object.entries(unmapped)) {
      this.log.warn(
        `Unmapped transaction typeCode ${code} (${n} rows): type null`,
      );
    }
    if (classified.length > 0 || toDelete.length > 0) this.onWrite?.();
    const fresh = classified.filter((c) => !storedHash.has(c.id));
    if (fresh.length > 0) this.onNew?.(fresh);
    const result: WindowResult = {
      start,
      end,
      fetched: raw.length,
      kept: rows.size,
      written: classified.length,
      deleted: toDelete.length,
      unmapped,
    };
    this.log.log(
      `Transactions ${start}..${end}: fetched ${result.fetched}, kept ${result.kept}, written ${result.written}, deleted ${result.deleted}`,
    );
    return result;
  }

  private async teamIndex(
    fromSeason: number,
    toSeason: number,
  ): Promise<Map<number, TeamInfo>> {
    const out = new Map<number, TeamInfo>();
    for (let s = fromSeason; s <= toSeason; s++) {
      let hit = this.teamsCache.get(s);
      if (hit == null || Date.now() >= hit.expiresAt) {
        hit = {
          index: buildTeamIndex(await this.source.fetchTeams(s)),
          expiresAt: Date.now() + TEAMS_TTL_MS,
        };
        this.teamsCache.set(s, hit);
      }
      for (const [id, info] of hit.index) out.set(id, info);
    }
    return out;
  }

  private async getMarker(): Promise<string | null> {
    const row = await this.settings.findOne({
      where: { key: BACKFILL_MARKER },
    });
    return typeof row?.value === 'string' ? row.value : null;
  }

  private async setMarker(ymd: string): Promise<void> {
    const prev = await this.getMarker();
    if (prev != null && prev >= ymd) return;
    await this.settings.save({
      key: BACKFILL_MARKER,
      value: ymd,
      updatedAt: new Date(),
    });
  }
}
