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
  NotFoundException,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AppSetting } from '../persistence/entities/app-setting.entity';
import type { LeagueStatusService } from './league-status.service';
import type { LeagueStatusDto } from './dtos/league-status.dto';
import {
  AddLaborUpdateDto,
  HallOfFameDto,
  SetDateDto,
} from './dtos/offseason.dto';
import { assertAdmin } from './offseason.controller';
import {
  OFFSEASON_KEYS,
  OffseasonService,
  type OffseasonSource,
} from './offseason.service';
import {
  springMilestones,
  type MlbAwardRecipient,
  type ScheduleDay,
} from './offseason.compute';
import type { SeasonDates } from './league-status.compute';

// PROMPT_api_offseason.md §4. Fixtures from §1, no live calls.

type Fixture = {
  awards2026: Record<string, MlbAwardRecipient[]>;
  season2027: SeasonDates;
  schedule2027: {
    dates: {
      date: string;
      games: {
        teams: {
          away: { team: { id: number } };
          home: { team: { id: number } };
        };
      }[];
    }[];
  };
};
const fx = JSON.parse(
  fs.readFileSync(
    path.join(__dirname, '__fixtures__', 'offseason.sample.json'),
    'utf8',
  ),
) as Fixture;

const days: ScheduleDay[] = fx.schedule2027.dates.map((d) => ({
  date: d.date,
  teams: new Set(
    d.games.flatMap((g) => [g.teams.away.team.id, g.teams.home.team.id]),
  ).size,
}));

class FakeSource {
  awards: Record<string, MlbAwardRecipient[]> = { ...fx.awards2026 };
  calls = 0;
  awardRecipients(id: string, season: number): Promise<MlbAwardRecipient[]> {
    this.calls++;
    return Promise.resolve(season === 2026 ? (this.awards[id] ?? []) : []);
  }
  season(season: number): Promise<SeasonDates | null> {
    return Promise.resolve(season === 2027 ? fx.season2027 : null);
  }
  scheduleDays(): Promise<ScheduleDay[]> {
    return Promise.resolve(days);
  }
}

function status(over: Partial<LeagueStatusDto> = {}): LeagueStatusDto {
  return {
    season: 2026,
    phase: 'offseason',
    dates: {
      openingDay: '2026-03-25',
      tradeDeadline: null,
      postseasonStart: '2026-09-28',
      worldSeriesEnd: '2026-10-28',
      lastWorldSeriesEnd: '2026-10-28',
    },
    tradeDeadlineWindow: false,
    lockout: { active: true, since: '2026-12-02', endedAt: null },
    calendar: [],
    ...over,
  };
}

describe('league off-season', () => {
  let ds: DataSource;
  let source: FakeSource;
  let current: LeagueStatusDto;
  let svc: OffseasonService;

  beforeEach(async () => {
    Logger.overrideLogger(['error']);
    ds = new DataSource({
      type: 'sqlite',
      database: ':memory:',
      entities: [AppSetting],
      synchronize: true,
    });
    await ds.initialize();
    source = new FakeSource();
    current = status();
    const league = {
      getStatus: () => Promise.resolve(current),
      invalidate: () => undefined,
    } as unknown as LeagueStatusService;
    svc = new OffseasonService(
      ds.getRepository(AppSetting),
      league,
      source as unknown as OffseasonSource,
    );
  });

  afterEach(async () => {
    await ds.destroy();
  });

  it('awards: the five rows in order, MLB winners, the reliever row empty', async () => {
    const { awards } = await svc.get();
    expect(awards?.season).toBe(2026);
    expect(awards?.rows.map((r) => r.award)).toEqual([
      'mvp',
      'cyYoung',
      'rookie',
      'reliever',
      'manager',
    ]);
    const row = (a: string) => awards!.rows.find((r) => r.award === a)!;
    expect(row('mvp')).toMatchObject({
      label: 'MVP',
      al: { name: 'Yordan Alvarez', mlbId: 670541, teamId: 117 },
      nl: { name: 'Pete Crow-Armstrong', mlbId: 691718, teamId: 112 },
      unanimous: null,
    });
    expect(row('cyYoung').al?.name).toBe('Cam Schlittler');
    expect(row('rookie').nl?.name).toBe('Sal Stewart');
    expect(row('manager')).toMatchObject({
      label: 'Manager of the Year',
      al: { name: 'Will Venable', teamId: 145 },
      nl: { name: 'Pat Murphy', teamId: 158 },
    });
    // the BBWAA reliever award isn't in MLB's API; MLB's ALREL (Bryan Baker) isn't used
    expect(row('reliever')).toMatchObject({
      label: 'Reliever of the Year',
      al: null,
      nl: null,
    });
  });

  it('a missing award gives a row with nulls; no winners at all gives null', async () => {
    delete source.awards.NLROY;
    const { awards } = await svc.get();
    expect(awards!.rows.find((r) => r.award === 'rookie')).toMatchObject({
      al: { name: 'Kevin McGonigle' },
      nl: null,
    });
    current = status({ season: 2027, phase: 'preseason' }); // awards for 2026 → still there
    svc.invalidate();
    expect((await svc.get()).awards?.season).toBe(2026);
    current = status({ season: 2028, phase: 'preseason' }); // 2027 not announced
    svc.invalidate();
    expect((await svc.get()).awards).toBeNull();
  });

  it('unanimous comes from the editorial setting', async () => {
    await svc.setUnanimous('mvp', true);
    const { awards } = await svc.get();
    expect(awards!.rows.find((r) => r.award === 'mvp')!.unanimous).toBe(true);
    expect(
      awards!.rows.find((r) => r.award === 'rookie')!.unanimous,
    ).toBeNull();
  });

  it('spring milestones from the 2027 season and opening schedule', async () => {
    const { spring } = await svc.get();
    expect(spring).toEqual({
      season: 2027,
      milestones: [
        {
          date: '2027-02-19',
          key: 'springGames',
          label: 'Spring games begin',
          approximate: false,
        },
        {
          date: '2027-03-24',
          key: 'openingNight',
          label: 'Opening Night',
          approximate: false,
        },
        {
          date: '2027-03-25',
          key: 'openingDay',
          label: 'Opening Day',
          approximate: false,
        },
      ],
    });
    await svc.setPitchersCatchers('2027-02-09');
    const first = (await svc.get()).spring!.milestones[0];
    expect(first).toEqual({
      date: '2027-02-09',
      key: 'pitchersCatchers',
      label: 'Pitchers & catchers report',
      approximate: true,
    });
    await svc.setPitchersCatchers(null);
    expect((await svc.get()).spring!.milestones).toHaveLength(3);
  });

  it('no Opening Night when the first date is already a full slate', () => {
    const m = springMilestones(
      {
        seasonId: '2028',
        springStartDate: '2028-02-20',
        regularSeasonStartDate: '2028-03-26',
      },
      [{ date: '2028-03-26', teams: 30 }],
      null,
    );
    expect(m.map((x) => x.key)).toEqual(['springGames', 'openingDay']);
  });

  it('no spring during the season', async () => {
    current = status({ phase: 'regular' });
    expect((await svc.get()).spring).toBeNull();
  });

  it('labor: since mirrors an active lockout, null without one; newest first, max 5', async () => {
    expect((await svc.get()).labor).toEqual({
      since: '2026-12-02',
      updates: [],
      previousLockoutDays: 99,
    });
    for (const [date, text] of [
      ['2026-12-02', 'a'],
      ['2026-12-10', 'b'],
      ['2026-12-10', 'c'],
      ['2026-12-11', 'd'],
      ['2026-12-12', 'e'],
      ['2026-12-12', 'f'],
    ]) {
      await svc.addLaborUpdate({ date, text });
    }
    const { labor } = await svc.get();
    expect(labor.updates.map((u) => u.text)).toEqual(['f', 'e', 'd', 'c', 'b']);
    current = status({
      lockout: { active: false, since: '2026-12-02', endedAt: '2027-01-30' },
    });
    svc.invalidate();
    expect((await svc.get()).labor.since).toBeNull();
  });

  it('a labor write clears the cache; deleting an unknown id is 404', async () => {
    const before = await svc.get();
    expect(before.labor.updates).toHaveLength(0);
    const after = await svc.addLaborUpdate({
      date: '2026-12-12',
      text: 'Talks resume',
      sourceUrl: 'https://example.com/a',
    });
    expect(after.labor.updates).toEqual([
      expect.objectContaining({
        text: 'Talks resume',
        sourceUrl: 'https://example.com/a',
      }),
    ]);
    const id = after.labor.updates[0].id;
    expect((await svc.deleteLaborUpdate(id)).labor.updates).toHaveLength(0);
    await expect(svc.deleteLaborUpdate('nope')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('the payload is cached: a second read makes no MLB calls', async () => {
    await svc.get();
    const n = source.calls;
    await svc.get();
    expect(source.calls).toBe(n);
  });

  it('Hall of Fame: stored, replaced, cleared', async () => {
    expect((await svc.get()).hallOfFame).toBeNull();
    const hof = {
      classYear: 2027,
      resultsAt: '2027-01-19T23:00:00Z',
      inductionDate: '2027-07-25',
      onBallot: 27,
      newcomers: 14,
      watch: [{ name: 'Buster Posey', note: '1st year' }],
      elected: null,
    };
    expect((await svc.setHallOfFame(hof)).hallOfFame).toEqual(hof);
    const stored = await ds
      .getRepository(AppSetting)
      .findOneBy({ key: OFFSEASON_KEYS.hallOfFame });
    expect(stored).not.toBeNull();
    expect((await svc.clearHallOfFame()).hallOfFame).toBeNull();
  });
});

describe('admin auth and validation', () => {
  const pipe = new ValidationPipe({ whitelist: true, transform: true });
  const valid = async (metatype: unknown, body: unknown): Promise<boolean> => {
    try {
      await pipe.transform(body, {
        type: 'body',
        metatype: metatype as new () => unknown,
      });
      return true;
    } catch {
      return false;
    }
  };
  const saved = process.env.ADMIN_KEY;
  afterEach(() => {
    process.env.ADMIN_KEY = saved;
  });

  it('401 without a key, 403 with a wrong one or while ADMIN_KEY is unset', () => {
    process.env.ADMIN_KEY = 'secret';
    expect(() => assertAdmin(undefined)).toThrow(UnauthorizedException);
    expect(() => assertAdmin('')).toThrow(UnauthorizedException);
    expect(() => assertAdmin('wrong')).toThrow(ForbiddenException);
    expect(() => assertAdmin('secret')).not.toThrow();
    delete process.env.ADMIN_KEY;
    expect(() => assertAdmin('secret')).toThrow(ForbiddenException);
  });

  it('labor text ≤ 140 chars, a real date, an http(s) source', async () => {
    expect(
      await valid(AddLaborUpdateDto, {
        date: '2026-12-10',
        text: 'x'.repeat(140),
      }),
    ).toBe(true);
    expect(
      await valid(AddLaborUpdateDto, {
        date: '2026-12-10',
        text: 'x'.repeat(141),
      }),
    ).toBe(false);
    expect(await valid(AddLaborUpdateDto, { date: 'Dec 10', text: 'x' })).toBe(
      false,
    );
    expect(
      await valid(AddLaborUpdateDto, { date: '2026-12-10', text: '' }),
    ).toBe(false);
    expect(
      await valid(AddLaborUpdateDto, {
        date: '2026-12-10',
        text: 'x',
        sourceUrl: 'ftp://a.b/c',
      }),
    ).toBe(false);
    expect(await valid(SetDateDto, { date: '2027-02-09' })).toBe(true);
    expect(await valid(SetDateDto, { date: '2027-2-9' })).toBe(false);
  });

  it('Hall of Fame: watch ≤ 6, ISO datetime, numbers in range', async () => {
    const ok = {
      classYear: 2027,
      resultsAt: '2027-01-19T23:00:00Z',
      inductionDate: '2027-07-25',
      onBallot: 27,
      newcomers: 14,
      watch: Array.from({ length: 6 }, (_, i) => ({
        name: `P${i}`,
        note: 'n',
      })),
      elected: null,
    };
    expect(await valid(HallOfFameDto, ok)).toBe(true);
    expect(
      await valid(HallOfFameDto, {
        ...ok,
        watch: [...ok.watch, { name: 'P7', note: 'n' }],
      }),
    ).toBe(false);
    expect(await valid(HallOfFameDto, { ...ok, resultsAt: 'Jan 19' })).toBe(
      false,
    );
    expect(await valid(HallOfFameDto, { ...ok, onBallot: -1 })).toBe(false);
    expect(
      await valid(HallOfFameDto, {
        ...ok,
        elected: [{ name: 'A', percent: 101 }],
      }),
    ).toBe(false);
    expect(
      await valid(HallOfFameDto, {
        ...ok,
        elected: [{ name: 'A', percent: 87.4 }],
      }),
    ).toBe(true);
  });
});
