/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import { BadRequestException } from '@nestjs/common';
import { Transaction } from '../persistence/entities/transaction.entity';
import { Harness, makeHarness } from './__fixtures__/harness';
import { fixtureCareerTeams, fixtureTeams } from './__fixtures__/load';
import {
  backfillAwayLists,
  buildTeamIndex,
  classifyTransaction,
  type ClassifiedTransaction,
} from './transactions.classify';
import {
  countUnavailable,
  deriveUnavailable,
  eligibleOn,
  rosterUnavailable,
  type RosterRow,
} from './availability.compute';
import { AvailabilityService } from './availability.service';
import type { TransactionsSource } from './transactions.source';
import type { MlbPersonWithRoster, MlbTransaction } from './transactions.types';

// PROMPT_api_unavailable.md §5. Fixtures only, no live calls.

const fx = JSON.parse(
  fs.readFileSync(
    path.join(__dirname, '__fixtures__', 'availability.sample.json'),
    'utf8',
  ),
) as { transactions: MlbTransaction[]; padres40Man20260615: RosterRow[] };

const PADRES = 135;
const MILLER = 695243;
const DARVISH = 506433;
const KIMBREL = 518886;
const HCRUZ = 814232;

const teams = buildTeamIndex([
  ...fixtureTeams(),
  ...fixtureCareerTeams()['2026'],
]);
const classify = (t: MlbTransaction): ClassifiedTransaction =>
  classifyTransaction(t, { teams, people: new Map() })!;
const asRow = (c: ClassifiedTransaction): Transaction =>
  ({ ...c, updatedAt: new Date() }) as unknown as Transaction;
const rowsOf = (mlbId: number, until = '9999'): Transaction[] =>
  fx.transactions
    .filter((t) => t.person?.id === mlbId && t.date <= until)
    .map((t) => asRow(classify(t)));

describe('away lists: classification', () => {
  it('placements and activations get awayList and statusAction, and stay untyped', () => {
    const got = fx.transactions.map((t) => {
      const c = classify(t);
      return [c.personName, c.awayList, c.statusAction, c.type, c.ilSince];
    });
    expect(got).toContainEqual([
      'Mason Miller',
      'bereavement',
      'placed',
      null,
      '2026-06-15',
    ]);
    expect(got).toContainEqual([
      'Mason Miller',
      'bereavement',
      'activated',
      null,
      null,
    ]);
    expect(got).toContainEqual([
      'Mason Miller',
      'paternity',
      'placed',
      null,
      '2026-10-06',
    ]);
    expect(got).toContainEqual([
      'Yu Darvish',
      'restricted',
      'placed',
      null,
      '2026-03-25',
    ]);
    expect(got).toContainEqual([
      'Craig Kimbrel',
      'bereavement',
      'activated',
      null,
      null,
    ]);
    expect(got.every((g) => g[3] === null)).toBe(true);
  });

  it('the one-off backfill matches the classifier', async () => {
    const stored = fx.transactions.map((t) => ({
      ...classify(t),
      awayList: null,
      statusAction: /activated/i.test(t.description ?? '') ? 'activated' : null,
      ilSince: null,
    }));
    const updates: unknown[][] = [];
    const n = await backfillAwayLists((sql, params) => {
      if (sql.startsWith('SELECT')) return Promise.resolve(stored);
      updates.push(params ?? []);
      return Promise.resolve([]);
    });
    expect(n).toBe(fx.transactions.length);
    for (const [list, action, since, id] of updates) {
      const c = classify(
        fx.transactions.find((t) => `${t.id}-${t.person?.id}` === id)!,
      );
      expect([list, action, since]).toEqual([
        c.awayList,
        c.statusAction,
        c.ilSince,
      ]);
    }
  });
});

describe('away lists: who is on one', () => {
  it('eligibleOn: IL + 60/15/10/7, paternity + 3, bereavement + 7, restricted none', () => {
    expect(eligibleOn('60-day', '2026-04-01')).toBe('2026-05-31');
    expect(eligibleOn('15-day', '2026-03-22')).toBe('2026-04-06');
    expect(eligibleOn('10-day', '2026-03-22')).toBe('2026-04-01');
    expect(eligibleOn('7-day', '2026-04-09')).toBe('2026-04-16');
    expect(eligibleOn('paternity', '2026-10-06')).toBe('2026-10-09');
    expect(eligibleOn('bereavement', '2026-06-15')).toBe('2026-06-22');
    expect(eligibleOn('restricted', '2026-03-25')).toBeNull();
    expect(eligibleOn('day-to-day', '2026-03-25')).toBeNull();
  });

  it('from stored moves: on while the latest move is a placement, off once activated', () => {
    // June 16: Miller on bereavement, Darvish restricted
    const june = [
      ...rowsOf(MILLER, '2026-06-16'),
      ...rowsOf(DARVISH, '2026-06-16'),
    ];
    expect(
      deriveUnavailable(june, PADRES).map((e) => [
        e.player.name,
        e.list,
        e.since,
        e.eligibleOn,
      ]),
    ).toEqual([
      ['Mason Miller', 'bereavement', '2026-06-15', '2026-06-22'],
      ['Yu Darvish', 'restricted', '2026-03-25', null],
    ]);
    // after both activations: nobody
    expect(
      deriveUnavailable([...rowsOf(MILLER), ...rowsOf(DARVISH)], PADRES),
    ).toEqual([]);
    // Kimbrel's bereavement is Kansas City's, not the Padres'
    expect(deriveUnavailable(rowsOf(KIMBREL, '2026-09-20'), PADRES)).toEqual(
      [],
    );
    expect(deriveUnavailable(rowsOf(KIMBREL, '2026-09-20'), 118)).toHaveLength(
      1,
    );
  });

  it("a minor leaguer's restricted list isn't the club's", () => {
    expect(deriveUnavailable(rowsOf(HCRUZ), PADRES)).toEqual([]);
  });

  it("from MLB's roster codes (Padres, Jun 15): every list, with dates from the moves", () => {
    const byPerson = new Map<number, Transaction[]>([
      [MILLER, rowsOf(MILLER, '2026-06-15')],
      [DARVISH, rowsOf(DARVISH, '2026-06-15')],
    ]);
    const derived = deriveUnavailable([...byPerson.values()].flat(), PADRES);
    const list = rosterUnavailable(
      fx.padres40Man20260615,
      byPerson,
      derived,
      PADRES,
      () => '2026-06-01', // players with no stored move: their roster entry's start
    );
    const lists = list.map((e) => e.list);
    // ordered: injured lists (60, 15, 10, 7), then away lists
    expect(lists).toEqual([
      '60-day',
      '60-day',
      '60-day',
      '60-day',
      '15-day',
      '15-day',
      '15-day',
      '10-day',
      '10-day',
      '7-day',
      '7-day',
      'bereavement',
      'restricted',
    ]);
    const miller = list.find((e) => e.player.mlbId === MILLER)!;
    expect(miller).toMatchObject({
      list: 'bereavement',
      ilType: null,
      since: '2026-06-15',
      injury: null,
      eligibleOn: '2026-06-22',
      expectedReturn: null,
    });
    // Darvish is off the 40-man while restricted: he comes from his moves
    expect(list.find((e) => e.player.mlbId === DARVISH)?.list).toBe(
      'restricted',
    );
    expect(countUnavailable(list)).toEqual({ il: 11, away: 2 });
  });

  it('the roster wins: an "A" on the roster drops a stale stored list', () => {
    const rows = rowsOf(MILLER, '2026-06-15'); // stored: still on bereavement
    const roster: RosterRow[] = [
      {
        person: { id: MILLER, fullName: 'Mason Miller' },
        status: { code: 'A' },
      },
    ];
    const list = rosterUnavailable(
      roster,
      new Map([[MILLER, rows]]),
      deriveUnavailable(rows, PADRES),
      PADRES,
      () => null,
    );
    expect(list).toEqual([]);
  });
});

describe('player status and the team endpoint', () => {
  let h: Harness;
  let svc: AvailabilityService;
  let people: MlbPersonWithRoster[];
  let roster: RosterRow[];
  let rosterFails: boolean;

  beforeEach(async () => {
    h = await makeHarness();
    await h.ingest.run('2026-12-04');
    people = [];
    roster = [];
    rosterFails = false;
    const source = {
      fetchRoster: () =>
        rosterFails
          ? Promise.reject(new Error('MLB 503'))
          : Promise.resolve(roster),
      fetchPeopleCurrent: (ids: readonly number[]) =>
        Promise.resolve(people.filter((p) => ids.includes(p.id))),
      fetchPeople: () => Promise.resolve([]),
      fetchTeams: () =>
        Promise.resolve([...fixtureTeams(), ...fixtureCareerTeams()['2026']]),
    } as unknown as TransactionsSource;
    svc = new AvailabilityService(
      h.ds.getRepository(Transaction),
      h.svc,
      source,
    );
  });

  afterEach(async () => {
    await h.ds.destroy();
  });

  it('active, unavailable (with the entry), minors (optioned), unaffiliated', async () => {
    const repo = h.ds.getRepository(Transaction);
    const opt = await repo.findOneByOrFail({ typeCode: 'OPT' });
    const affiliate = fixtureTeams().find(
      (t) => t.id === opt.providerToTeamId,
    )!;
    roster = [
      { person: { id: 1, fullName: 'On The IL' }, status: { code: 'D15' } },
      { person: { id: 2, fullName: 'Active Guy' }, status: { code: 'A' } },
    ];
    people = [
      {
        id: 1,
        currentTeam: { id: 119, name: 'Los Angeles Dodgers' },
        rosterEntries: [{ team: { id: 119 }, startDate: '2026-05-01' }],
      },
      { id: 2, currentTeam: { id: 119, name: 'Los Angeles Dodgers' } },
      {
        id: opt.personId,
        currentTeam: { id: affiliate.id, name: affiliate.name },
      },
      { id: 4 },
    ];
    svc['source'].fetchPeople = () =>
      Promise.resolve([
        {
          id: 1,
          rosterEntries: [{ team: { id: 119 }, startDate: '2026-05-01' }],
        },
      ]);
    const s = await svc.statuses([1, 2, opt.personId, 4]);
    expect(s[1]).toMatchObject({
      kind: 'unavailable',
      entry: { list: '15-day', since: '2026-05-01', eligibleOn: '2026-05-16' },
    });
    expect(s[2]).toMatchObject({ kind: 'active', entry: null });
    expect(s[opt.personId]).toMatchObject({
      kind: 'minors',
      how: 'optioned',
      since: opt.moveDate,
      teamName: affiliate.name,
    });
    expect(s[4]).toMatchObject({ kind: 'unaffiliated', teamName: null });
  });

  it('batch: at most 50 ids', async () => {
    await expect(
      svc.statuses(Array.from({ length: 51 }, (_, i) => i + 1)),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it("falls back to the stored moves when MLB's roster call fails", async () => {
    rosterFails = true;
    const viaMoves = (await h.svc.injuredList(119)).items;
    expect((await svc.teamList(119)).items).toEqual(viaMoves);
    expect(viaMoves.map((e) => e.player.name)).toContain('Landon Knack');
  });
});

describe('transactions feeds unchanged by the away-list backfill (regression)', () => {
  it('league and team defaults are byte-identical before and after', async () => {
    const h = await makeHarness();
    for (const t of fx.transactions) h.source.tx.push(t);
    await h.ingest.run('2026-12-04');
    const repo = h.ds.getRepository(Transaction);
    // put the away-list rows back as stored before this work
    const away = await repo.find({ where: { typeCode: 'SC' } });
    for (const r of away.filter((x) => x.awayList != null)) {
      await repo.update(
        { id: r.id },
        {
          awayList: null,
          ilSince: null,
          statusAction: r.statusAction === 'activated' ? 'activated' : null,
        },
      );
    }
    const results = async (): Promise<string> => {
      h.svc.invalidate();
      const out: unknown[] = [
        await h.svc.listLeague({ limit: '200' }),
        await h.svc.listLeague({ mlbOnly: 'false', limit: '200' }),
      ];
      for (const team of [135, 118, 119, 117]) {
        out.push(await h.svc.listTeam(team, { season: '2026', limit: '200' }));
      }
      return JSON.stringify(out);
    };
    const before = await results();
    const n = await backfillAwayLists((sql, params) => h.ds.query(sql, params));
    expect(n).toBeGreaterThan(0);
    expect(await results()).toBe(before);
    await h.ds.destroy();
  });
});
