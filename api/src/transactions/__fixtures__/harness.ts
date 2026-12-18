/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

// Test harness: an in-memory sqlite DB and a fake MLB source serving the
// §1 fixtures. No network.
import { Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Transaction } from '../../persistence/entities/transaction.entity';
import { AppSetting } from '../../persistence/entities/app-setting.entity';
import { TransactionsIngestService } from '../transactions-ingest.service';
import { TransactionsService } from '../transactions.service';
import { PlayerTransactionsService } from '../player-transactions.service';
import { PlayerTransactionsSync } from '../../persistence/entities/player-transactions-sync.entity';
import type { TransactionsSource } from '../transactions.source';
import type {
  MlbPersonWithRoster,
  MlbTeam,
  MlbTransaction,
} from '../transactions.types';
import {
  fixtureCareerPeople,
  fixtureCareers,
  fixturePeople,
  fixtureTeams,
  fixtureTransactions,
} from './load';

export class FakeSource
  implements
    Pick<
      TransactionsSource,
      | 'fetchTransactions'
      | 'fetchTeams'
      | 'fetchPeople'
      | 'fetchPlayerTransactions'
      | 'fetchPerson'
    >
{
  tx: MlbTransaction[] = fixtureTransactions();
  teams: MlbTeam[] = fixtureTeams();
  people: MlbPersonWithRoster[] = fixturePeople();
  failTransactions = false;
  failPeople = false;
  calls: string[] = [];
  // Player endpoint: careers, people with drafts, teams per season.
  careers: Record<string, MlbTransaction[]> = fixtureCareers();
  careerPeople: MlbPersonWithRoster[] = fixtureCareerPeople();
  /** set → fetchTeams(season) answers from it (player tests) */
  teamsBySeason: Record<string, MlbTeam[]> | null = null;
  failCareer = false;
  /** resolves pending career fetches (concurrency test) */
  gate: Promise<void> | null = null;

  fetchTransactions(start: string, end: string): Promise<MlbTransaction[]> {
    this.calls.push(`tx ${start}..${end}`);
    if (this.failTransactions) return Promise.reject(new Error('MLB 503'));
    return Promise.resolve(
      this.tx.filter((t) => t.date >= start && t.date <= end),
    );
  }

  fetchTeams(season?: number): Promise<MlbTeam[]> {
    if (this.teamsBySeason != null && season != null) {
      return Promise.resolve(this.teamsBySeason[String(season)] ?? []);
    }
    return Promise.resolve(this.teams);
  }

  async fetchPlayerTransactions(mlbId: number): Promise<MlbTransaction[]> {
    this.calls.push(`career ${mlbId}`);
    if (this.gate != null) await this.gate;
    if (this.failCareer) throw new Error('MLB 503');
    return this.careers[String(mlbId)] ?? [];
  }

  fetchPerson(mlbId: number): Promise<MlbPersonWithRoster | null> {
    if (this.failCareer) return Promise.reject(new Error('MLB 503'));
    return Promise.resolve(
      this.careerPeople.find((p) => p.id === mlbId) ??
        (this.careers[String(mlbId)] != null ? { id: mlbId } : null),
    );
  }

  fetchPeople(ids: readonly number[]): Promise<MlbPersonWithRoster[]> {
    if (this.failPeople) return Promise.reject(new Error('MLB 500'));
    const want = new Set(ids);
    return Promise.resolve(this.people.filter((p) => want.has(p.id)));
  }
}

export type Harness = {
  ds: DataSource;
  source: FakeSource;
  ingest: TransactionsIngestService;
  svc: TransactionsService;
  players: PlayerTransactionsService;
};

export async function makeHarness(): Promise<Harness> {
  Logger.overrideLogger(['error']);
  process.env.TRANSACTIONS_BACKFILL_FROM = '2026-02-01';
  const ds = new DataSource({
    type: 'sqlite',
    database: ':memory:',
    entities: [Transaction, AppSetting, PlayerTransactionsSync],
    synchronize: true,
  });
  await ds.initialize();
  const source = new FakeSource();
  const ingest = new TransactionsIngestService(
    ds.getRepository(Transaction),
    ds.getRepository(AppSetting),
    ds,
    source as unknown as TransactionsSource,
  );
  const svc = new TransactionsService(ds.getRepository(Transaction));
  const players = new PlayerTransactionsService(
    ds.getRepository(Transaction),
    ds.getRepository(PlayerTransactionsSync),
    ds,
    source as unknown as TransactionsSource,
  );
  ingest.onWrite = () => {
    svc.invalidate();
    players.invalidate();
  };
  return { ds, source, ingest, svc, players };
}

/** id → rawHash of everything stored. */
export async function snapshot(ds: DataSource): Promise<Map<string, string>> {
  const rows = await ds
    .getRepository(Transaction)
    .find({ select: { id: true, rawHash: true, description: true } });
  return new Map(rows.map((r) => [r.id, `${r.rawHash}|${r.description}`]));
}
