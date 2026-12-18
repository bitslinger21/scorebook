/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import { Transaction } from '../persistence/entities/transaction.entity';
import { AppSetting } from '../persistence/entities/app-setting.entity';
import { monthChunks } from './transactions-ingest.service';
import { Harness, makeHarness, snapshot } from './__fixtures__/harness';

const TODAY = '2026-12-04';

describe('transactions ingest', () => {
  let h: Harness;

  beforeEach(async () => {
    h = await makeHarness();
  });

  afterEach(async () => {
    await h.ds.destroy();
  });

  const count = (): Promise<number> => h.ds.getRepository(Transaction).count();

  it('splits the backfill at month ends', () => {
    expect(monthChunks('2026-02-01', '2026-04-10')).toEqual([
      ['2026-02-01', '2026-02-28'],
      ['2026-03-01', '2026-03-31'],
      ['2026-04-01', '2026-04-10'],
    ]);
  });

  it('first run backfills from Feb 1, then refreshes the last 7 days', async () => {
    await h.ingest.run(TODAY);
    expect(h.source.calls[0]).toBe('tx 2026-02-01..2026-02-28');
    expect(h.source.calls[h.source.calls.length - 1]).toBe(
      'tx 2026-11-27..2026-12-04',
    );
    const stored = await count();
    expect(stored).toBeGreaterThan(50);
    // person-less rows and rows touching no MLB organization are dropped
    expect(stored).toBeLessThan(h.source.tx.length);
    const marker = await h.ds
      .getRepository(AppSetting)
      .findOneBy({ key: 'transactions.backfilledThrough' });
    expect(marker?.value).toBe(TODAY);
  });

  it('stores resolved fields and the raw provider JSON', async () => {
    await h.ingest.run(TODAY);
    const r = await h.ds
      .getRepository(Transaction)
      .findOneByOrFail({ id: '934237-623211' });
    expect(r.type).toBe('trade');
    expect(r.mlbRelevant).toBe(true);
    expect((r.raw as { id: number }).id).toBe(934237);
  });

  it('a second run is idempotent and only re-fetches the last 7 days', async () => {
    await h.ingest.run(TODAY);
    const before = await snapshot(h.ds);
    h.source.calls = [];
    const results = await h.ingest.run(TODAY);
    expect(h.source.calls).toEqual(['tx 2026-11-27..2026-12-04']);
    expect(results[0].written).toBe(0);
    expect(results[0].deleted).toBe(0);
    expect(await snapshot(h.ds)).toEqual(before);
  });

  it('updates a changed entry', async () => {
    await h.ingest.run(TODAY);
    const t = h.source.tx.find(
      (x) => x.id === 951858 && x.person?.id === 845279,
    );
    if (t == null) throw new Error('fixture row missing');
    t.description = `${t.description} (corrected)`;
    const results = await h.ingest.run(TODAY);
    expect(results[0].written).toBe(1);
    const r = await h.ds
      .getRepository(Transaction)
      .findOneByOrFail({ id: '951858-845279' });
    expect(r.description).toMatch(/\(corrected\)$/);
  });

  it('deletes an entry MLB no longer returns in the 7-day window, and only there', async () => {
    await h.ingest.run(TODAY);
    const n = await count();
    // one row inside the window, one far outside it
    h.source.tx = h.source.tx.filter(
      (x) =>
        !(x.id === 951857 && x.person?.id === 845278) &&
        !(x.id === 883705 && x.person?.id === 660162),
    );
    const results = await h.ingest.run(TODAY);
    expect(results[0].deleted).toBe(1);
    expect(await count()).toBe(n - 1);
    const repo = h.ds.getRepository(Transaction);
    expect(await repo.findOneBy({ id: '951857-845278' })).toBeNull();
    expect(await repo.findOneBy({ id: '883705-660162' })).not.toBeNull();
  });

  it('a failed fetch changes nothing', async () => {
    await h.ingest.run(TODAY);
    const before = await snapshot(h.ds);
    h.source.tx = []; // would delete the window, if it got that far
    h.source.failTransactions = true;
    await expect(h.ingest.run(TODAY)).rejects.toThrow('MLB 503');
    expect(await snapshot(h.ds)).toEqual(before);
  });

  it('a failure after the fetch (people lookup) changes nothing either', async () => {
    await h.ingest.run(TODAY);
    const before = await snapshot(h.ds);
    for (const t of h.source.tx) {
      if (t.date >= '2026-11-27') t.description = `${t.description} x`;
    }
    h.source.failPeople = true;
    await expect(h.ingest.run(TODAY)).rejects.toThrow('MLB 500');
    expect(await snapshot(h.ds)).toEqual(before);
  });

  it('a failed backfill chunk leaves earlier chunks and resumes after them', async () => {
    let n = 0;
    const real = h.source.fetchTransactions.bind(h.source);
    h.source.fetchTransactions = (s: string, e: string) =>
      ++n === 3 ? Promise.reject(new Error('MLB 502')) : real(s, e);
    await expect(h.ingest.run(TODAY)).rejects.toThrow('MLB 502');
    const marker = await h.ds
      .getRepository(AppSetting)
      .findOneBy({ key: 'transactions.backfilledThrough' });
    expect(marker?.value).toBe('2026-03-31');
    h.source.fetchTransactions = real;
    h.source.calls = [];
    await h.ingest.run(TODAY);
    expect(h.source.calls[0]).toBe('tx 2026-04-01..2026-04-30');
  });
});
