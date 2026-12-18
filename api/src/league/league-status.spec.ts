/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import { Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AppSetting } from '../persistence/entities/app-setting.entity';
import { Transaction } from '../persistence/entities/transaction.entity';
import { LeagueStatusService } from './league-status.service';
import {
  inTradeDeadlineWindow,
  isTransactionsBusy,
  worldSeriesEnd,
  WsGame,
} from './league-status.compute';
import type { LeagueStatusDto } from './dtos/league-status.dto';
import {
  fixtureSeasons2026,
  fixtureWsSchedule2026,
} from '../transactions/__fixtures__/load';

const DEADLINE = '2026-08-03T18:00:00-04:00'; // 22:00Z

describe('league status', () => {
  let ds: DataSource;
  let svc: LeagueStatusService;
  const realFetch = global.fetch;

  beforeEach(async () => {
    Logger.overrideLogger(['error']);
    ds = new DataSource({
      type: 'sqlite',
      database: ':memory:',
      entities: [AppSetting, Transaction],
      synchronize: true,
    });
    await ds.initialize();
    // the seed the migration writes
    await ds.getRepository(AppSetting).save({
      key: 'league.lockout',
      value: { active: true, since: '2026-12-02', endedAt: null },
      updatedAt: new Date(),
    });
    global.fetch = ((url: string) => {
      const body = url.includes('/seasons/2026')
        ? fixtureSeasons2026()
        : url.includes('gameType=W') && url.includes('season=2026')
          ? fixtureWsSchedule2026()
          : url.includes('/seasons/')
            ? { seasons: [] }
            : { dates: [] };
      // last season's World Series: the 2026 fixture moved back a year
      const text =
        url.includes('gameType=W') && url.includes('season=2025')
          ? JSON.stringify(fixtureWsSchedule2026()).replaceAll('2026-', '2025-')
          : JSON.stringify(body);
      return Promise.resolve(new Response(text, { status: 200 }));
    }) as typeof fetch;
    svc = new LeagueStatusService(ds.getRepository(AppSetting));
  });

  afterEach(async () => {
    global.fetch = realFetch;
    await ds.destroy();
  });

  it('today (Dec 4, 2026): off-season, lockout active since Dec 2', async () => {
    const s = await svc.getStatus(new Date('2026-12-04T17:00:00Z'));
    expect(s.season).toBe(2026);
    expect(s.phase).toBe('offseason');
    expect(s.lockout).toEqual({
      active: true,
      since: '2026-12-02',
      endedAt: null,
    });
    expect(s.dates).toEqual({
      openingDay: '2026-03-25',
      tradeDeadline: DEADLINE,
      postseasonStart: '2026-09-28',
      worldSeriesEnd: '2026-10-28',
      lastWorldSeriesEnd: '2026-10-28',
    });
    expect(s.tradeDeadlineWindow).toBe(false);
    // The ledgers' markers are exactly what they were before Key dates (§6)…
    expect(
      s.calendar.filter((e) => e.showInLedger).map((e) => e.label),
    ).toEqual([
      'Opening Day · Mar 25',
      'All-Star Game · Jul 14',
      'Trade deadline · Aug 3',
      'Postseason begins · Sep 28',
      '40-man roster deadline · Rule 5 protection',
      'Non-tender deadline · Nov 20',
    ]);
    // …and the calendar also carries the lockout's start, for Key dates.
    expect(s.calendar.find((e) => e.id === 'lockout-2026-12-02')).toMatchObject({
      label: 'Lockout begins',
      showInLedger: false,
    });
  });

  it('phases across the season', async () => {
    const at = async (iso: string): Promise<string> => {
      const fresh = new LeagueStatusService(ds.getRepository(AppSetting));
      return (await fresh.getStatus(new Date(iso))).phase;
    };
    expect(await at('2026-03-01T17:00:00Z')).toBe('preseason');
    expect(await at('2026-06-01T17:00:00Z')).toBe('regular');
    expect(await at('2026-10-28T17:00:00Z')).toBe('postseason');
    expect(await at('2026-10-29T17:00:00Z')).toBe('offseason');
  });

  it("lastWorldSeriesEnd carries last season's through the preseason and season", async () => {
    const last = async (
      iso: string,
    ): Promise<[string, string | null, string | null]> => {
      const fresh = new LeagueStatusService(ds.getRepository(AppSetting));
      const s = await fresh.getStatus(new Date(iso));
      return [s.phase, s.dates.worldSeriesEnd, s.dates.lastWorldSeriesEnd];
    };
    expect(await last('2026-03-01T17:00:00Z')).toEqual([
      'preseason',
      '2026-10-28',
      '2025-10-28',
    ]);
    expect(await last('2026-06-01T17:00:00Z')).toEqual([
      'regular',
      '2026-10-28',
      '2025-10-28',
    ]);
    expect(await last('2026-10-29T17:00:00Z')).toEqual([
      'offseason',
      '2026-10-28',
      '2026-10-28',
    ]);
  });

  it('World Series end is the clinching game, null while undecided', () => {
    const games = (
      fixtureWsSchedule2026() as { dates: { games: WsGame[] }[] }
    ).dates.flatMap((d) => d.games);
    expect(worldSeriesEnd(games)).toBe('2026-10-28');
    expect(worldSeriesEnd(games.slice(0, 4))).toBeNull();
  });

  it('trade-deadline window: exactly 14 days before to 3 days after', () => {
    const t = Date.parse(DEADLINE);
    const day = 24 * 3600_000;
    expect(inTradeDeadlineWindow(new Date(t - 14 * day), DEADLINE)).toBe(true);
    expect(inTradeDeadlineWindow(new Date(t - 14 * day - 1), DEADLINE)).toBe(
      false,
    );
    expect(inTradeDeadlineWindow(new Date(t + 3 * day), DEADLINE)).toBe(true);
    expect(inTradeDeadlineWindow(new Date(t + 3 * day + 1), DEADLINE)).toBe(
      false,
    );
    expect(inTradeDeadlineWindow(new Date(t), null)).toBe(false);
  });

  it('editing the lockout setting emits league:status', async () => {
    const now = new Date();
    await svc.check(now);
    const seen: LeagueStatusDto[] = [];
    svc.changes$.subscribe((s) => seen.push(s));
    await svc.check(now); // nothing changed: no event
    expect(seen).toHaveLength(0);
    await svc.setLockout({
      active: false,
      since: '2026-12-02',
      endedAt: '2027-01-15',
    });
    expect(seen).toHaveLength(1);
    expect(seen[0].lockout).toEqual({
      active: false,
      since: '2026-12-02',
      endedAt: '2027-01-15',
    });
  });

  it('ingest cadence: fast 8 AM–midnight ET after the World Series, hourly overnight', async () => {
    const s = await svc.getStatus(new Date('2026-12-04T17:00:00Z'));
    // Dec 4, noon ET
    expect(
      isTransactionsBusy(new Date('2026-12-04T17:00:00Z'), s, null, 6),
    ).toBe(true);
    // Dec 4, 3 AM ET
    expect(
      isTransactionsBusy(new Date('2026-12-04T08:00:00Z'), s, null, 6),
    ).toBe(false);
    // Opening Day week of next season (Mar 18–24, 2027), 10 AM ET
    const jan = { ...s, dates: { ...s.dates, worldSeriesEnd: '2026-10-28' } };
    expect(
      isTransactionsBusy(
        new Date('2027-03-20T14:00:00Z'),
        jan,
        '2027-03-24',
        6,
      ),
    ).toBe(true);
    expect(
      isTransactionsBusy(
        new Date('2027-02-20T15:00:00Z'),
        jan,
        '2027-03-24',
        6,
      ),
    ).toBe(false);
  });
});
