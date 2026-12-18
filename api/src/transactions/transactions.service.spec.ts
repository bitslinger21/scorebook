/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import { BadRequestException } from '@nestjs/common';
import { Transaction } from '../persistence/entities/transaction.entity';
import { deriveInjuredList } from './transactions.service';
import { Harness, makeHarness } from './__fixtures__/harness';
import type { TransactionDto } from './dtos/transaction.dto';

const TODAY = '2026-12-04';

describe('transactions endpoints', () => {
  let h: Harness;

  beforeEach(async () => {
    h = await makeHarness();
    await h.ingest.run(TODAY);
  });

  afterEach(async () => {
    await h.ds.destroy();
  });

  async function allPages(
    q: Record<string, string>,
    limit: number,
  ): Promise<TransactionDto[]> {
    const out: TransactionDto[] = [];
    let cursor: string | undefined;
    for (let i = 0; i < 100; i++) {
      const page = await h.svc.listLeague({
        ...q,
        limit: String(limit),
        cursor,
      });
      out.push(...page.items);
      if (page.nextCursor == null) break;
      cursor = page.nextCursor;
    }
    return out;
  }

  it('league endpoint defaults: no injury rows, MLB-relevant only, newest first', async () => {
    const { items } = await h.svc.listLeague({ limit: '200' });
    expect(items.length).toBeGreaterThan(10);
    const repo = h.ds.getRepository(Transaction);
    for (const it of items) {
      expect(it.type).not.toBe('injury');
      const r = await repo.findOneByOrFail({ id: it.id });
      expect(r.mlbRelevant).toBe(true);
    }
    const dates = items.map((i) => i.date);
    expect(dates).toEqual([...dates].sort().reverse());
    // minor-league signing and AAA→AA assignment are not there
    const ids = items.map((i) => i.id);
    expect(ids).not.toContain('884408-615698');
    expect(ids).not.toContain('893868-702474');
    expect(ids).toContain('934237-623211');
    expect(ids).not.toContain('934237-702103'); // the prospect in that trade
  });

  it('mlbOnly=false includes minor-league moves; types=injury includes injuries', async () => {
    const all = await h.svc.listLeague({ mlbOnly: 'false', limit: '200' });
    expect(all.items.map((i) => i.id)).toContain('884408-615698');
    const inj = await h.svc.listLeague({ types: 'injury', limit: '200' });
    expect(inj.items.length).toBeGreaterThan(0);
    expect(inj.items.every((i) => i.type === 'injury')).toBe(true);
  });

  it('filters by date range and types', async () => {
    const aug = await h.svc.listLeague({
      from: '2026-08-01',
      to: '2026-08-31',
      limit: '200',
    });
    expect(aug.items.length).toBeGreaterThan(0);
    expect(
      aug.items.every((i) => i.date >= '2026-08-01' && i.date <= '2026-08-31'),
    ).toBe(true);
    const trades = await h.svc.listLeague({ types: 'trade', limit: '200' });
    expect(trades.items.every((i) => i.type === 'trade')).toBe(true);
    const two = await h.svc.listLeague({ types: 'trade,updown', limit: '200' });
    expect(new Set(two.items.map((i) => i.type))).toEqual(
      new Set(['trade', 'updown']),
    );
  });

  it('rejects unknown types and bad parameters with 400', async () => {
    await expect(h.svc.listLeague({ types: 'trade,rumor' })).rejects.toThrow(
      BadRequestException,
    );
    await expect(h.svc.listLeague({ from: '12/01/2026' })).rejects.toThrow(
      BadRequestException,
    );
    await expect(h.svc.listLeague({ cursor: 'garbage' })).rejects.toThrow(
      BadRequestException,
    );
    await expect(h.svc.listLeague({ limit: '0' })).rejects.toThrow(
      BadRequestException,
    );
  });

  it('caps limit at 200', async () => {
    const { items } = await h.svc.listLeague({
      limit: '5000',
      mlbOnly: 'false',
    });
    expect(items.length).toBeLessThanOrEqual(200);
  });

  it('paginates without gaps or repeats, stable under new inserts', async () => {
    const full = (await h.svc.listLeague({ limit: '200' })).items.map(
      (i) => i.id,
    );
    const first = await h.svc.listLeague({ limit: '4' });
    // a new move lands between page requests
    const repo = h.ds.getRepository(Transaction);
    const src = await repo.findOneByOrFail({ id: '934237-623211' });
    await repo.save({
      ...src,
      id: '999999-623211',
      providerId: 999999,
      date: '2026-12-04',
      moveDate: '2026-12-04',
    });
    h.svc.invalidate();
    const rest: string[] = [];
    let cursor = first.nextCursor;
    while (cursor != null) {
      const page = await h.svc.listLeague({ limit: '4', cursor });
      rest.push(...page.items.map((i) => i.id));
      cursor = page.nextCursor;
    }
    expect([...first.items.map((i) => i.id), ...rest]).toEqual(full);
    // and walking from the top again picks the new move up first
    const again = await allPages({}, 7);
    expect(again[0].id).toBe('999999-623211');
    expect(again.slice(1).map((i) => i.id)).toEqual(full);
  });

  it('team endpoint: a trade is in for one club and out for the other', async () => {
    const mets = await h.svc.listTeam(121, { season: '2026', types: 'trade' });
    const sox = await h.svc.listTeam(145, { season: '2026', types: 'trade' });
    const find = (items: TransactionDto[], id: string) =>
      items.find((i) => i.id === id);
    expect(find(mets.items, '934237-623211')?.direction).toBe('out');
    expect(find(sox.items, '934237-623211')?.direction).toBe('in');
    expect(find(mets.items, '934237-702103')?.direction).toBe('in');
    expect(find(sox.items, '934237-702103')?.direction).toBe('out');
  });

  it('team endpoint includes injury moves and minor-league moves of the club', async () => {
    const lad = await h.svc.listTeam(119, { season: '2026' });
    expect(lad.items.some((i) => i.type === 'injury')).toBe(true);
    const tex = await h.svc.listTeam(140, { season: '2026' });
    expect(tex.items.map((i) => i.id)).toContain('884408-615698');
    // the league endpoint never has `direction`
    const league = await h.svc.listLeague({ limit: '5' });
    expect(league.items.every((i) => i.direction === undefined)).toBe(true);
  });

  it('nulls come back as null, never placeholder strings', async () => {
    const { items } = await h.svc.listLeague({
      mlbOnly: 'false',
      types: 'trade,signing,roster,updown,injury',
      limit: '200',
    });
    for (const i of items) {
      for (const v of [i.player.pos, i.player.number, i.emphasis]) {
        if (v != null) expect(v.trim()).not.toBe('');
      }
      if (i.fromTeam == null) expect(i.fromTeam).toBeNull();
    }
    const des = items.find((i) => i.id === '883660-683568'); // DFA, one club
    expect(des?.fromTeam).toBeNull();
    expect(des?.toTeam?.abbr).toBe('CWS');
  });

  it('injured list from stored moves', async () => {
    const lad = await h.svc.injuredList(119);
    const names = lad.items.map((i) => i.player.name);
    expect(names).toContain('Landon Knack'); // 15 → 60 transfer
    for (const it of lad.items) expect(it.expectedReturn).toBeNull();
    const knack = lad.items.find((i) => i.player.name === 'Landon Knack');
    expect(knack?.ilType).toBe('60-day');
  });
});

describe('deriveInjuredList', () => {
  let seq = 1;
  function mv(p: Partial<Transaction>): Transaction {
    const n = seq++;
    return {
      id: `${n}-${p.personId ?? 1}`,
      providerId: n,
      personId: 1,
      personName: 'Player',
      date: p.moveDate ?? '2026-05-01',
      effectiveDate: null,
      resolutionDate: null,
      moveDate: '2026-05-01',
      typeCode: 'SC',
      typeDesc: null,
      description: '',
      providerFromTeamId: null,
      providerToTeamId: 119,
      type: 'injury',
      fromTeamId: null,
      toTeamId: 119,
      fromTeamAbbr: null,
      toTeamAbbr: 'LAD',
      fromLevel: null,
      toLevel: 'MLB',
      onFortyMan: true,
      mlbRelevant: true,
      emphasis: null,
      pos: 'RHP',
      number: null,
      statusAction: 'placed',
      ilType: '15-day',
      ilSince: null,
      injury: null,
      raw: {},
      rawHash: '',
      updatedAt: new Date(),
      ...p,
    } as Transaction;
  }

  it('orders 60 → 15 → 10 → 7 and drops activated players', () => {
    const rows = [
      mv({
        personId: 1,
        personName: 'Ten',
        ilType: '10-day',
        moveDate: '2026-05-01',
        ilSince: '2026-04-29',
      }),
      mv({
        personId: 2,
        personName: 'Sixty',
        ilType: '15-day',
        moveDate: '2026-04-01',
        injury: 'Right elbow inflammation',
      }),
      mv({
        personId: 2,
        personName: 'Sixty',
        statusAction: 'transferred',
        ilType: '60-day',
        moveDate: '2026-05-10',
      }),
      mv({
        personId: 3,
        personName: 'Fifteen',
        ilType: '15-day',
        moveDate: '2026-05-02',
      }),
      mv({
        personId: 4,
        personName: 'Seven',
        ilType: '7-day',
        moveDate: '2026-05-03',
      }),
      mv({
        personId: 5,
        personName: 'Back',
        ilType: '10-day',
        moveDate: '2026-04-01',
      }),
      mv({
        personId: 5,
        personName: 'Back',
        statusAction: 'activated',
        ilType: '10-day',
        moveDate: '2026-04-12',
      }),
      // rehab assignment does not end the stint
      mv({
        personId: 3,
        personName: 'Fifteen',
        typeCode: 'ASG',
        statusAction: null,
        ilType: null,
        moveDate: '2026-05-20',
        mlbRelevant: false,
      }),
      // released while on the IL: off the list
      mv({
        personId: 6,
        personName: 'Gone',
        ilType: '60-day',
        moveDate: '2026-04-01',
      }),
      mv({
        personId: 6,
        personName: 'Gone',
        type: 'roster',
        typeCode: 'REL',
        statusAction: null,
        ilType: null,
        moveDate: '2026-06-01',
      }),
      // a minor-league IL stint is not the club's injured list
      mv({
        personId: 7,
        personName: 'Farm',
        ilType: '7-day',
        toLevel: 'AAA',
        moveDate: '2026-05-05',
      }),
    ];
    const list = deriveInjuredList(rows, 119);
    expect(list.map((i) => [i.player.name, i.ilType])).toEqual([
      ['Sixty', '60-day'],
      ['Fifteen', '15-day'],
      ['Ten', '10-day'],
      ['Seven', '7-day'],
    ]);
    const sixty = list[0];
    expect(sixty.since).toBe('2026-04-01'); // the original placement
    expect(sixty.injury).toBe('Right elbow inflammation');
    expect(list[2].since).toBe('2026-04-29'); // retroactive date
    expect(list[1].injury).toBeNull();
    expect(list.every((i) => i.expectedReturn === null)).toBe(true);
  });

  it("another club's injured list doesn't include him", () => {
    const rows = [mv({ personId: 9, personName: 'Other', toTeamId: 147 })];
    expect(deriveInjuredList(rows, 119)).toEqual([]);
  });
});
