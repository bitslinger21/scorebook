/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import { NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { Transaction } from '../persistence/entities/transaction.entity';
import { PlayerTransactionsSync } from '../persistence/entities/player-transactions-sync.entity';
import { Harness, makeHarness } from './__fixtures__/harness';
import { fixtureCareerTeams, fixtureCareers } from './__fixtures__/load';
import {
  classifyTransaction,
  buildTeamIndex,
  reclassifyStoredRows,
} from './transactions.classify';
import type { TransactionDto } from './dtos/transaction.dto';

// PROMPT_api_player_moves.md §5. Fixtures only, no live calls.

const TODAY = '2026-12-13';
const PENA = 665161;
const TUCKER = 663656;
const MESSINGER = 684725;

describe('player career moves', () => {
  let h: Harness;

  beforeEach(async () => {
    h = await makeHarness();
    h.source.teamsBySeason = fixtureCareerTeams();
  });

  afterEach(async () => {
    await h.ds.destroy();
  });

  const careerCalls = (): string[] =>
    h.source.calls.filter((c) => c.startsWith('career'));

  it('first request fetches and stores the career; a second within 7 days does not call MLB', async () => {
    const first = await h.players.list(PENA, {});
    expect(first.player).toEqual({ mlbId: PENA, name: 'Jeremy Peña' });
    expect(first.items.length).toBeGreaterThan(5);
    expect(careerCalls()).toEqual([`career ${PENA}`]);
    const stored = await h.ds
      .getRepository(Transaction)
      .countBy({ personId: PENA });
    expect(stored).toBeGreaterThan(0);
    const sync = await h.ds
      .getRepository(PlayerTransactionsSync)
      .findOneByOrFail({ mlbId: PENA });
    expect(sync.earliestDate).toBe('2018-06-13');
    expect(sync.drafts).toEqual([
      { year: 2015, teamId: 144 },
      { year: 2018, teamId: 117 },
    ]);

    h.players.invalidate();
    await h.players.list(PENA, {});
    expect(careerCalls()).toHaveLength(1);
  });

  it('refreshes after 7 days', async () => {
    await h.players.list(PENA, {});
    await h.ds
      .getRepository(PlayerTransactionsSync)
      .update(
        { mlbId: PENA },
        { fetchedAt: new Date(Date.now() - 8 * 24 * 3600_000) },
      );
    await h.players.list(PENA, {});
    expect(careerCalls()).toHaveLength(2);
  });

  it('concurrent first requests trigger one fetch', async () => {
    let open!: () => void;
    h.source.gate = new Promise((r) => (open = r));
    const all = Promise.all([
      h.players.list(TUCKER, {}),
      h.players.list(TUCKER, {}),
      h.players.list(TUCKER, { scope: 'mlb' }),
    ]);
    await new Promise((r) => setTimeout(r, 10));
    open();
    const [a, b] = await all;
    expect(careerCalls()).toEqual([`career ${TUCKER}`]);
    expect(a.items).toEqual(b.items);
  });

  it('a first-fetch failure is 503; a refresh failure serves the stored rows', async () => {
    h.source.failCareer = true;
    await expect(h.players.list(PENA, {})).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
    h.source.failCareer = false;
    const ok = await h.players.list(PENA, {});
    await h.ds
      .getRepository(PlayerTransactionsSync)
      .update(
        { mlbId: PENA },
        { fetchedAt: new Date(Date.now() - 8 * 24 * 3600_000) },
      );
    h.source.failCareer = true;
    h.players.invalidate();
    const stale = await h.players.list(PENA, {});
    expect(stale.items).toEqual(ok.items);
  });

  it('an id MLB does not know is 404', async () => {
    await expect(h.players.list(999999999, {})).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('newest first, whole career, no injuries by default; scope matches mlbRelevant', async () => {
    const { items } = await h.players.list(TUCKER, {});
    const dates = items.map((i) => i.date);
    expect(dates).toEqual([...dates].sort().reverse());
    expect(dates.at(-1)).toBe('2015-06-15');
    expect(items.some((i) => i.type === 'injury')).toBe(false);
    const repo = h.ds.getRepository(Transaction);
    for (const it of items) {
      const r = await repo.findOneByOrFail({ id: it.id });
      expect(it.scope).toBe(r.mlbRelevant ? 'mlb' : 'minors');
    }
    const mlb = await h.players.list(TUCKER, { scope: 'mlb' });
    expect(mlb.items.every((i) => i.scope === 'mlb')).toBe(true);
    expect(mlb.items.length).toBeLessThan(items.length);
    const inj = await h.players.list(TUCKER, { types: 'injury' });
    expect(inj.items.length).toBeGreaterThan(0);
    expect(inj.items.every((i) => i.type === 'injury')).toBe(true);
  });

  it('the minor-league path: assignments, the draft-pick signing, a trade with an early-ended roster entry', async () => {
    const { items } = await h.players.list(TUCKER, {});
    const by = (date: string): TransactionDto | undefined =>
      items.find((i) => i.date === date);
    // signed as the 2015 first-round pick: MLB's draft record names HOU 2015
    expect(by('2015-06-15')).toMatchObject({
      type: 'draft',
      emphasis: 'signed',
      scope: 'minors',
    });
    // promoted Rookie → Single-A
    expect(by('2016-04-05')).toMatchObject({
      type: 'assignment',
      scope: 'minors',
      emphasis: 'assigned',
      fromTeam: { id: 117, level: 'ROK' },
      toTeam: { id: 117, level: 'A' },
    });
    // the Dec 2024 trade: his Astros roster entry ended Dec 11, two days early
    expect(by('2024-12-13')).toMatchObject({
      type: 'trade',
      scope: 'mlb',
      fromTeam: { id: 117, level: 'MLB' },
      toTeam: { id: 112, level: 'MLB' },
    });
  });

  it('a signing that is not a draft pick stays a signing (Ohtani, from Japan)', async () => {
    const { items } = await h.players.list(660271, {});
    expect(items.some((i) => i.type === 'draft')).toBe(false);
    expect(items.some((i) => i.type === 'signing')).toBe(true);
  });

  it('classification: R5M → draft (never major-league); rehab stays injury; NUM stays unserved', () => {
    const careers = fixtureCareers();
    const teams = buildTeamIndex(fixtureCareerTeams()['2026']);
    const people = new Map(
      h.source.careerPeople.map((p) => [p.id, p] as const),
    );
    const r5 = careers[String(MESSINGER)].find((t) => t.typeCode === 'R5M')!;
    expect(classifyTransaction(r5, { teams, people })).toMatchObject({
      type: 'draft',
      mlbRelevant: false,
      emphasis: 'Rule 5 Draft',
    });
    const rehab = careers[String(PENA)].find(
      (t) => t.typeCode === 'ASG' && /rehab/.test(t.description ?? ''),
    )!;
    const y = rehab.date.slice(0, 4);
    expect(
      classifyTransaction(rehab, {
        teams: buildTeamIndex(fixtureCareerTeams()[y]),
        people,
      })?.type,
    ).toBe('injury');
    const num = careers[String(PENA)].find((t) => t.typeCode === 'NUM')!;
    expect(
      classifyTransaction(num, {
        teams: buildTeamIndex(fixtureCareerTeams()[num.date.slice(0, 4)]),
        people,
      })?.type,
    ).toBeNull();
  });

  it('duplicate same-day rows collapse on the player endpoint only', async () => {
    await h.players.list(PENA, {});
    const repo = h.ds.getRepository(Transaction);
    const orig = await repo.findOneByOrFail({
      personId: PENA,
      moveDate: '2019-06-27',
    });
    await repo.save({ ...orig, id: `9${orig.id}`, providerId: 9 });
    h.players.invalidate();
    h.svc.invalidate();
    const player = await h.players.list(PENA, {});
    expect(player.items.filter((i) => i.date === '2019-06-27')).toHaveLength(1);
    const league = await h.svc.listLeague({
      mlbOnly: 'false',
      types: 'assignment',
      from: '2019-06-27',
      to: '2019-06-27',
    });
    expect(league.items).toHaveLength(2);
  });
});

describe('re-classifying stored rows (regression)', () => {
  let h: Harness;

  afterEach(async () => {
    await h.ds.destroy();
  });

  it('league and team defaults are byte-identical before and after', async () => {
    h = await makeHarness();
    // the 2026 Rule 5 pick comes through the league ingest
    const r5 = fixtureCareers()[String(MESSINGER)].find(
      (t) => t.typeCode === 'R5M',
    )!;
    h.source.tx.push(r5);
    await h.ingest.run(TODAY);

    // Put the stored rows back as they were before `assignment` / `draft`.
    const repo = h.ds.getRepository(Transaction);
    const typed = await repo.find({
      where: [{ type: 'assignment' }, { type: 'draft' }],
    });
    expect(typed.some((r) => r.type === 'draft')).toBe(true);
    expect(typed.some((r) => r.type === 'assignment')).toBe(true);
    for (const r of typed) {
      await repo.update(
        { id: r.id },
        {
          type: null,
          emphasis: null,
          mlbRelevant: r.typeCode === 'R5M' ? true : r.mlbRelevant,
          fromLevel: r.typeCode === 'R5M' ? 'MLB' : r.fromLevel,
          toLevel: r.typeCode === 'R5M' ? 'MLB' : r.toLevel,
        },
      );
    }

    const results = async (): Promise<string> => {
      h.svc.invalidate();
      const out: unknown[] = [
        await h.svc.listLeague({ limit: '200' }),
        await h.svc.listLeague({
          from: '2026-02-01',
          to: '2026-12-31',
          limit: '200',
        }),
        await h.svc.listLeague({ mlbOnly: 'false', limit: '200' }),
      ];
      for (const team of [117, 115, 147, 121, 143]) {
        out.push(await h.svc.listTeam(team, { season: '2026', limit: '200' }));
        out.push(await h.svc.injuredList(team));
      }
      return JSON.stringify(out);
    };

    const before = await results();
    const counts = await reclassifyStoredRows((sql, params) =>
      h.ds.query(sql, params),
    );
    expect(counts.draft).toBe(1);
    expect(counts.assignment).toBe(
      typed.filter((r) => r.typeCode === 'ASG').length,
    );
    const after = await results();
    expect(after).toBe(before);

    // and the re-typed rows match what the classifier now writes
    const r5Row = await repo.findOneByOrFail({ typeCode: 'R5M' });
    expect(r5Row).toMatchObject({
      type: 'draft',
      mlbRelevant: false,
      emphasis: 'Rule 5 Draft',
    });
  });
});
