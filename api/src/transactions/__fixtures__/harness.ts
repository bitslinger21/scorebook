// Test harness: an in-memory sqlite DB and a fake MLB source serving the
// §1 fixtures. No network.
import { Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Transaction } from '../../persistence/entities/transaction.entity';
import { AppSetting } from '../../persistence/entities/app-setting.entity';
import { TransactionsIngestService } from '../transactions-ingest.service';
import { TransactionsService } from '../transactions.service';
import type { TransactionsSource } from '../transactions.source';
import type {
  MlbPersonWithRoster,
  MlbTeam,
  MlbTransaction,
} from '../transactions.types';
import { fixturePeople, fixtureTeams, fixtureTransactions } from './load';

export class FakeSource
  implements
    Pick<TransactionsSource, 'fetchTransactions' | 'fetchTeams' | 'fetchPeople'>
{
  tx: MlbTransaction[] = fixtureTransactions();
  teams: MlbTeam[] = fixtureTeams();
  people: MlbPersonWithRoster[] = fixturePeople();
  failTransactions = false;
  failPeople = false;
  calls: string[] = [];

  fetchTransactions(start: string, end: string): Promise<MlbTransaction[]> {
    this.calls.push(`tx ${start}..${end}`);
    if (this.failTransactions) return Promise.reject(new Error('MLB 503'));
    return Promise.resolve(
      this.tx.filter((t) => t.date >= start && t.date <= end),
    );
  }

  fetchTeams(): Promise<MlbTeam[]> {
    return Promise.resolve(this.teams);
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
};

export async function makeHarness(): Promise<Harness> {
  Logger.overrideLogger(['error']);
  process.env.TRANSACTIONS_BACKFILL_FROM = '2026-02-01';
  const ds = new DataSource({
    type: 'sqlite',
    database: ':memory:',
    entities: [Transaction, AppSetting],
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
  ingest.onWrite = () => svc.invalidate();
  return { ds, source, ingest, svc };
}

/** id → rawHash of everything stored. */
export async function snapshot(ds: DataSource): Promise<Map<string, string>> {
  const rows = await ds
    .getRepository(Transaction)
    .find({ select: { id: true, rawHash: true, description: true } });
  return new Map(rows.map((r) => [r.id, `${r.rawHash}|${r.description}`]));
}
