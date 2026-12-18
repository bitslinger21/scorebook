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
import {
  batches,
  isAlertable,
  statusPeople,
  SINCE_MAX_DAYS,
} from './follow-alerts';
import { FollowAlertsGateway } from './follow-alerts.gateway';
import type { AvailabilityService } from './availability.service';
import type { ClassifiedTransaction } from './transactions.classify';
import type { MlbTransaction } from './transactions.types';

// PROMPT_api_follow_alerts.md §2. Fixtures only, no live calls.

const TODAY = '2026-12-04';
const away = (
  JSON.parse(
    fs.readFileSync(
      path.join(__dirname, '__fixtures__', 'availability.sample.json'),
      'utf8',
    ),
  ) as { transactions: MlbTransaction[] }
).transactions;

describe('follow alerts: new rows from the ingest', () => {
  let h: Harness;
  let fresh: ClassifiedTransaction[][];

  beforeEach(async () => {
    h = await makeHarness();
    // the Padres' bereavement / restricted moves come through the league ingest
    for (const t of away.filter((t) => t.date >= '2026-02-01'))
      h.source.tx.push(t);
    fresh = [];
    h.ingest.onNew = (rows) => fresh.push([...rows]);
  });

  afterEach(async () => {
    await h.ds.destroy();
  });

  it('emits new rows once; a repeat run and a re-upsert of a changed row emit nothing', async () => {
    await h.ingest.run(TODAY);
    const first = fresh.flat().length;
    expect(first).toBeGreaterThan(50);
    fresh = [];
    await h.ingest.run(TODAY);
    expect(fresh).toEqual([]);
    // MLB edits a recent row's sentence: re-upserted, not new
    const recent = h.source.tx.find(
      (t) => t.date >= '2026-11-28' && t.person != null,
    )!;
    recent.description = `${recent.description} (corrected)`;
    await h.ingest.run(TODAY);
    expect(fresh).toEqual([]);
    expect(
      (
        await h.ds
          .getRepository(Transaction)
          .findOneByOrFail({ id: `${recent.id}-${recent.person!.id}` })
      ).description,
    ).toContain('(corrected)');
    // a brand-new move in the refresh window: emitted, alone
    h.source.tx.push({
      ...recent,
      id: 99999901,
      description: recent.description,
    });
    await h.ingest.run(TODAY);
    expect(fresh.flat().map((r) => r.providerId)).toEqual([99999901]);
  });

  it('the event filter: major-league moves incl. injuries, and away lists; not minor-league moves', async () => {
    await h.ingest.run(TODAY);
    const rows = fresh.flat();
    const alertable = rows.filter(isAlertable);
    const types = new Set(alertable.map((r) => r.type ?? `away:${r.awayList}`));
    expect(types).toContain('injury');
    expect(types).toContain('trade');
    expect(types).toContain('away:bereavement');
    expect(types).toContain('away:restricted');
    // minor-league-only moves (e.g. assignments between levels) stay out
    expect(rows.some((r) => !isAlertable(r) && r.type === 'assignment')).toBe(
      true,
    );
    expect(
      alertable.some((r) => r.type === 'assignment' && !r.mlbRelevant),
    ).toBe(false);
    // the Single-A restricted move (Humberto Cruz) isn't a major-league one
    expect(alertable.some((r) => r.personName === 'Humberto Cruz')).toBe(false);
  });

  it('splits into events of at most 200', () => {
    expect(
      batches(Array.from({ length: 450 }, (_, i) => i)).map((b) => b.length),
    ).toEqual([200, 200, 50]);
    expect(batches([])).toEqual([]);
  });

  it('status changes: IL placement and activation, away lists, options; not trades', async () => {
    await h.ingest.run(TODAY);
    const rows = fresh.flat();
    const people = new Set(statusPeople(rows));
    const placed = rows.find(
      (r) =>
        r.type === 'injury' && r.statusAction === 'placed' && r.mlbRelevant,
    )!;
    const activated = rows.find(
      (r) =>
        r.type === 'injury' && r.statusAction === 'activated' && r.mlbRelevant,
    )!;
    expect(people.has(placed.personId)).toBe(true);
    expect(people.has(activated.personId)).toBe(true);
    expect(people.has(695243)).toBe(true); // Mason Miller, bereavement
    const onlyTraded = rows
      .filter((r) => r.type === 'trade' && r.mlbRelevant)
      .find(
        (t) =>
          !rows.some((o) => o.personId === t.personId && o.type !== 'trade'),
      );
    if (onlyTraded != null) expect(people.has(onlyTraded.personId)).toBe(false);
  });
});

describe('follow alerts: the gateway', () => {
  it('emits transactions:new in batches and player:status for status changes', async () => {
    const h = await makeHarness();
    const fresh: ClassifiedTransaction[] = [];
    h.ingest.onNew = (rows) => fresh.push(...rows);
    for (const t of away.filter((t) => t.date >= '2026-02-01'))
      h.source.tx.push(t);
    await h.ingest.run(TODAY);
    const emitted: [string, unknown][] = [];
    const availability = {
      statuses: (ids: number[]) =>
        Promise.resolve(
          Object.fromEntries(
            ids.map((id) => [
              id,
              {
                kind: 'active',
                entry: null,
                level: null,
                teamName: null,
                since: null,
                how: null,
              },
            ]),
          ),
        ),
    } as unknown as AvailabilityService;
    const gw = new FollowAlertsGateway(availability);
    (
      gw as unknown as { server: { emit: (e: string, p: unknown) => void } }
    ).server = {
      emit: (e, p) => emitted.push([e, p]),
    };
    await gw.publish(fresh);
    const moves = emitted
      .filter(([e]) => e === 'transactions:new')
      .map(
        ([, p]) =>
          p as {
            items: { type: string; date: string; awayList?: string }[];
            at: string;
          },
      );
    const items = moves.flatMap((m) => m.items);
    expect(items.length).toBe(fresh.filter(isAlertable).length);
    expect(moves.every((m) => m.items.length <= 200)).toBe(true);
    expect(items.map((i) => i.date)).toEqual(
      [...items.map((i) => i.date)].sort().reverse(),
    );
    // away moves carry type 'away' and their list, with the list phrase bold
    const bereavement = items.find((i) => i.awayList === 'bereavement') as
      | { type: string; emphasis: string }
      | undefined;
    expect(bereavement).toMatchObject({
      type: 'away',
      emphasis: 'bereavement list',
    });
    const statuses = emitted.filter(([e]) => e === 'player:status');
    expect(statuses.length).toBe(statusPeople(fresh).length);
    expect(statuses[0][1]).toMatchObject({ status: { kind: 'active' } });
    await h.ds.destroy();
  });
});

describe('GET /transactions/since', () => {
  let h: Harness;

  beforeEach(async () => {
    h = await makeHarness();
    for (const t of away.filter((t) => t.date >= '2026-02-01'))
      h.source.tx.push(t);
    await h.ingest.run(TODAY);
  });

  afterEach(async () => {
    await h.ds.destroy();
  });

  it('the same filter as the event, newest first', async () => {
    const now = new Date();
    const res = await h.svc.since(
      new Date(now.getTime() - 3600_000).toISOString(),
      now,
    );
    expect(res.items.length).toBeGreaterThan(0);
    const repo = h.ds.getRepository(Transaction);
    for (const it of res.items.slice(0, 40)) {
      expect(isAlertable(await repo.findOneByOrFail({ id: it.id }))).toBe(true);
    }
    expect(res.items.some((i) => i.type === 'injury')).toBe(true);
    expect(res.items.some((i) => i.type === 'away')).toBe(true);
    const dates = res.items.map((i) => i.date);
    expect(dates).toEqual([...dates].sort().reverse());
    expect(res.at).toBe(now.toISOString());
  });

  it('only rows stored or updated since `at`; at most 7 days back; a bad `at` is 400', async () => {
    const now = new Date();
    const repo = h.ds.getRepository(Transaction);
    // everything was stored a month ago except one row
    await repo
      .createQueryBuilder()
      .update()
      .set({ updatedAt: new Date(now.getTime() - 30 * 86_400_000) })
      .execute();
    const one = (
      await h.svc.since(new Date(now.getTime() - 3600_000).toISOString(), now)
    ).items;
    expect(one).toEqual([]);
    const row = (
      await repo.find({ where: { type: 'trade', mlbRelevant: true }, take: 1 })
    )[0];
    await repo.update(
      { id: row.id },
      { updatedAt: new Date(now.getTime() - 2 * 86_400_000) },
    );
    const res = await h.svc.since(
      new Date(now.getTime() - 60 * 86_400_000).toISOString(),
      now,
    );
    expect(res.items.map((i) => i.id)).toEqual([row.id]);
    expect(Date.parse(res.from)).toBe(
      now.getTime() - SINCE_MAX_DAYS * 86_400_000,
    );
    await expect(h.svc.since('yesterday', now)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(h.svc.since(undefined, now)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('the feeds still leave away-list moves out', async () => {
    const all = await h.svc.listLeague({ mlbOnly: 'false', limit: '200' });
    expect(all.items.some((i) => i.type === 'away')).toBe(false);
    const team = await h.svc.listTeam(135, { season: '2026', limit: '200' });
    expect(team.items.some((i) => i.type === 'away')).toBe(false);
  });
});
