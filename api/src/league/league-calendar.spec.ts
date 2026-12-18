/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  ForbiddenException,
  Logger,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AppSetting } from '../persistence/entities/app-setting.entity';
import { Transaction } from '../persistence/entities/transaction.entity';
import { CALENDAR_KEY, LeagueStatusService } from './league-status.service';
import { derivedCalendar } from './league-status.compute';
import { CALENDAR_SEED, withSeed } from './league-calendar.seed';
import { UpsertCalendarEntryDto } from './dtos/league-status.dto';
import { assertAdmin } from './offseason.controller';
import { OffseasonService, type OffseasonSource } from './offseason.service';
import {
  fixtureSeasons2026,
  fixtureWsSchedule2026,
} from '../transactions/__fixtures__/load';

// PROMPT_api_offseason.md §6 (rev 2): the Key dates calendar.

const off = JSON.parse(
  fs.readFileSync(
    path.join(__dirname, '__fixtures__', 'offseason.sample.json'),
    'utf8',
  ),
) as { season2027: unknown; schedule2027: unknown };

const NOW = new Date('2026-12-13T17:00:00Z');

describe('league calendar', () => {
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
    await ds.getRepository(AppSetting).save({
      key: 'league.lockout',
      value: { active: true, since: '2026-12-02', endedAt: null },
      updatedAt: new Date(),
    });
    global.fetch = ((url: string) => {
      const body = url.includes('/seasons/2026')
        ? fixtureSeasons2026()
        : url.includes('/seasons/2027')
          ? { seasons: [off.season2027] }
          : url.includes('gameType=W') && url.includes('season=2026')
            ? fixtureWsSchedule2026()
            : url.includes('gameType=R') && url.includes('2027-03-24')
              ? off.schedule2027
              : url.includes('/seasons/')
                ? { seasons: [] }
                : { dates: [] };
      return Promise.resolve(
        new Response(JSON.stringify(body), { status: 200 }),
      );
    }) as typeof fetch;
    svc = new LeagueStatusService(ds.getRepository(AppSetting));
  });

  afterEach(async () => {
    global.fetch = realFetch;
    await ds.destroy();
  });

  const ledger = async (): Promise<string> =>
    JSON.stringify(
      (await svc.getStatus(NOW)).calendar
        .filter((e) => e.showInLedger)
        .map((e) => [e.date, e.label]),
    );

  it('regression: the ledgers draw exactly the same markers with the seed and the derived dates', async () => {
    const before = await ledger();
    await ds.getRepository(AppSetting).save({
      key: CALENDAR_KEY,
      value: withSeed({}),
      updatedAt: new Date(),
    });
    svc.invalidate();
    expect(await ledger()).toBe(before);
    // and the existing markers keep their defaults
    const s = await svc.getStatus(NOW);
    expect(s.calendar.find((e) => e.id === 'trade-deadline-2026')).toEqual({
      id: 'trade-deadline-2026',
      date: '2026-08-03',
      label: 'Trade deadline · Aug 3',
      note: null,
      status: null,
      approximate: false,
      showInLedger: true,
    });
  });

  it('Key dates for today: the seed, the lockout, and next spring from MLB', async () => {
    await ds.getRepository(AppSetting).save({
      key: CALENDAR_KEY,
      value: withSeed({}),
      updatedAt: new Date(),
    });
    const cal = (await svc.getStatus(NOW)).calendar.filter(
      (e) => e.date >= '2026-11-01',
    );
    expect(cal.map((e) => [e.date, e.label, e.status, e.showInLedger])).toEqual(
      [
        ['2026-11-02', 'Free agents can sign with any club', null, false],
        [
          '2026-11-17',
          '40-man roster deadline · Rule 5 protection',
          null,
          true,
        ],
        ['2026-11-20', 'Non-tender deadline · Nov 20', null, true],
        ['2026-12-02', 'Lockout begins', null, false],
        ['2026-12-09', 'Rule 5 Draft', 'postponed', false],
        ['2027-02-19', 'Spring games begin', null, false],
        ['2027-03-25', 'Opening Day', null, false],
      ],
    );
    expect(cal.find((e) => e.id === 'non-tender-2026')?.note).toBe(
      'Unsigned players not offered a contract become free agents',
    );
  });

  it('Hall of Fame and pitchers & catchers come from the off-season records (one source)', async () => {
    const offseason = new OffseasonService(ds.getRepository(AppSetting), svc, {
      awardRecipients: () => Promise.resolve([]),
      season: () => Promise.resolve(null),
      scheduleDays: () => Promise.resolve([]),
    } as unknown as OffseasonSource);
    await svc.getStatus(NOW); // cached…
    await offseason.setPitchersCatchers('2027-02-09');
    await offseason.setHallOfFame({
      classYear: 2027,
      resultsAt: '2027-01-19T23:00:00Z',
      inductionDate: '2027-07-25',
      onBallot: 27,
      newcomers: 14,
      watch: [],
      elected: null,
    });
    // …and the writes cleared it
    const cal = (await svc.getStatus(NOW)).calendar;
    expect(cal.find((e) => e.id === 'pitchers-catchers-2027')).toMatchObject({
      date: '2027-02-09',
      label: 'Pitchers & catchers report',
      approximate: true,
      showInLedger: false,
    });
    expect(cal.find((e) => e.id === 'hof-results-2027')).toMatchObject({
      date: '2027-01-19',
      label: 'Hall of Fame results',
    });
    await offseason.setPitchersCatchers(null);
    expect(
      (await svc.getStatus(NOW)).calendar.some(
        (e) => e.id === 'pitchers-catchers-2027',
      ),
    ).toBe(false);
  });

  it("in the preseason the season's own Opening Day marker isn't replaced", () => {
    const d = derivedCalendar({
      lockout: { active: false, since: null, endedAt: null },
      hallOfFame: null,
      pitchersCatchers: null,
      spring: {
        season: 2027,
        milestones: [
          { key: 'springGames', date: '2027-02-19' },
          { key: 'openingDay', date: '2027-03-25' },
        ],
      },
      season: 2027,
    });
    expect(d.map((e) => e.id)).toEqual(['spring-games-2027']);
  });

  it('upsert adds or overrides an entry; delete removes it (a built-in one comes back)', async () => {
    let s = await svc.upsertCalendarEntry('rule5-draft-2026', {
      date: '2026-12-09',
      label: 'Rule 5 Draft',
      note: 'Major-league phase canceled',
      status: 'canceled',
    });
    expect(s.calendar.find((e) => e.id === 'rule5-draft-2026')).toMatchObject({
      status: 'canceled',
      note: 'Major-league phase canceled',
      showInLedger: false,
    });
    s = await svc.upsertCalendarEntry('non-tender-2026', {
      date: '2026-11-20',
      label: 'Non-tender deadline · Nov 20',
      note: 'Edited',
      showInLedger: true,
    });
    expect(s.calendar.find((e) => e.id === 'non-tender-2026')?.note).toBe(
      'Edited',
    );
    s = (await svc.deleteCalendarEntry('non-tender-2026'))!;
    expect(s.calendar.find((e) => e.id === 'non-tender-2026')?.note).toBeNull();
    expect(await svc.deleteCalendarEntry('nope')).toBeNull();
  });

  it('the seed is idempotent and never overwrites an edit', () => {
    const once = withSeed({});
    expect(withSeed(once)).toEqual(once);
    expect(Object.keys(once).sort()).toEqual(
      CALENDAR_SEED.map((e) => e.id).sort(),
    );
    const edited = {
      ...once,
      'rule5-draft-2026': {
        ...once['rule5-draft-2026'],
        status: 'canceled' as const,
      },
    };
    expect(withSeed(edited)['rule5-draft-2026'].status).toBe('canceled');
  });
});

describe('calendar admin', () => {
  const saved = process.env.ADMIN_KEY;
  afterEach(() => {
    process.env.ADMIN_KEY = saved;
  });

  it('auth: 401 without a key, 403 with a wrong one', () => {
    process.env.ADMIN_KEY = 'k';
    expect(() => assertAdmin(undefined)).toThrow(UnauthorizedException);
    expect(() => assertAdmin('x')).toThrow(ForbiddenException);
    expect(() => assertAdmin('k')).not.toThrow();
  });

  it('validation: a real date, a label, a note ≤ 90, a known status', async () => {
    const pipe = new ValidationPipe({ whitelist: true, transform: true });
    const ok = async (body: unknown): Promise<boolean> =>
      pipe
        .transform(body, { type: 'body', metatype: UpsertCalendarEntryDto })
        .then(() => true)
        .catch(() => false);
    expect(
      await ok({
        date: '2026-12-09',
        label: 'Rule 5 Draft',
        status: 'postponed',
      }),
    ).toBe(true);
    expect(await ok({ date: 'Dec 9', label: 'Rule 5 Draft' })).toBe(false);
    expect(await ok({ date: '2026-12-09', label: '' })).toBe(false);
    expect(
      await ok({ date: '2026-12-09', label: 'x', note: 'n'.repeat(91) }),
    ).toBe(false);
    expect(
      await ok({ date: '2026-12-09', label: 'x', status: 'delayed' }),
    ).toBe(false);
  });
});
