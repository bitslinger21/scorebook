/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  Logger,
  ValidationPipe,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { AppSetting } from '../persistence/entities/app-setting.entity';
import { Transaction } from '../persistence/entities/transaction.entity';
import type { LeagueStatusService } from '../league/league-status.service';
import {
  campAvailable,
  campCounts,
  groupOf,
  groupPlayers,
  invitedFromMoves,
  type CampPlayer,
  type InviteRow,
} from './camp.compute';
import { CampService, MAX_BATTLES } from './camp.service';
import { CampReportDatesDto, UpsertBattleDto } from './dtos/team-camp.dto';

// PROMPT_api_spring.md §4. Fixtures from §1, no live calls.

type Roster = {
  person: { id: number; fullName: string };
  jerseyNumber?: string;
  position: { abbreviation: string };
  status: { code: string };
}[];
const fx = JSON.parse(
  fs.readFileSync(
    path.join(__dirname, '__fixtures__', 'camp.sample.json'),
    'utf8',
  ),
) as {
  nri2025: Record<string, Roster>;
  toronto: {
    forty: Roster;
    nri2027: Roster;
    venue: unknown;
    spring2027: unknown;
  };
};

const P = (
  mlbId: number,
  name: string,
  pos: string,
  number: string | null,
  invitee = false,
): CampPlayer => ({
  mlbId,
  name,
  pos,
  number,
  invitee,
  prospectRank: null,
});

describe('camp: grouping, ordering, counts', () => {
  it('positions: pitchers (incl. two-way), catchers, infielders, outfielders (DH)', () => {
    expect(['P', 'RHP', 'LHP', 'TWP'].map(groupOf)).toEqual([
      'P',
      'P',
      'P',
      'P',
    ]);
    expect(groupOf('C')).toBe('C');
    expect(['1B', '2B', '3B', 'SS', 'INF', 'UT'].map(groupOf)).toEqual([
      'IF',
      'IF',
      'IF',
      'IF',
      'IF',
      'IF',
    ]);
    expect(['LF', 'CF', 'RF', 'OF', 'DH'].map(groupOf)).toEqual([
      'OF',
      'OF',
      'OF',
      'OF',
      'OF',
    ]);
  });

  it('40-man first by number, then invitees by name; all four groups present', () => {
    const g = groupPlayers([
      P(1, 'Zed', 'RHP', '45'),
      P(2, 'Amy', 'LHP', '7'),
      P(3, 'Bo', 'P', null, true),
      P(4, 'Al', 'P', null, true),
      P(5, 'Cy', 'P', null),
      P(6, 'Kirk', 'C', '30'),
    ]);
    expect(g.map((x) => x.key)).toEqual(['P', 'C', 'IF', 'OF']);
    expect(g[0].players.map((p) => p.name)).toEqual([
      'Amy',
      'Zed',
      'Cy',
      'Al',
      'Bo',
    ]);
    expect(g[2].players).toEqual([]);
  });

  it('the 2025 invitee lists (Houston, Dodgers) group cleanly', () => {
    for (const id of ['117', '119']) {
      const players = fx.nri2025[id].map((r) =>
        P(r.person.id, r.person.fullName, r.position.abbreviation, null, true),
      );
      const g = groupPlayers(players);
      expect(g.flatMap((x) => x.players)).toHaveLength(players.length);
    }
  });

  it('counts: fortyManOpen = 40 − fortyMan', () => {
    const players = [P(1, 'a', 'P', '1'), P(2, 'b', 'C', '2', true)];
    expect(campCounts(players, 38)).toEqual({
      inCamp: 2,
      invitees: 1,
      fortyMan: 38,
      fortyManOpen: 2,
    });
    expect(campCounts(players, 41).fortyManOpen).toBe(0);
  });
});

describe('camp: availability window', () => {
  it('from Jan 1 or the first invitee, through Opening Day', () => {
    expect(campAvailable('2026-12-14', 2027, false, '2027-03-25')).toBe(false);
    expect(campAvailable('2026-12-14', 2027, true, '2027-03-25')).toBe(true);
    expect(campAvailable('2027-01-01', 2027, false, '2027-03-25')).toBe(true);
    expect(campAvailable('2027-03-25', 2027, false, '2027-03-25')).toBe(true);
    expect(campAvailable('2027-03-26', 2027, true, '2027-03-25')).toBe(false);
  });
});

describe('camp: invitees from stored moves', () => {
  const row = (o: Partial<InviteRow>): InviteRow => ({
    personId: 1,
    personName: 'Josh Stephan',
    pos: 'RHP',
    moveDate: '2026-11-20',
    providerId: 1,
    fromTeamId: null,
    toTeamId: 141,
    typeCode: 'ASG',
    description:
      'Toronto Blue Jays invited non-roster RHP Josh Stephan to spring training.',
    ...o,
  });

  it('invited for this camp; not before Oct 1; not if since released, traded or on the 40-man', () => {
    const rows = [
      row({}),
      row({ personId: 2, personName: 'Old Invite', moveDate: '2026-02-10' }),
      row({ personId: 3, personName: 'Released' }),
      row({
        personId: 3,
        personName: 'Released',
        moveDate: '2026-12-01',
        providerId: 2,
        typeCode: 'REL',
        description: 'released',
      }),
      row({ personId: 4, personName: 'Traded' }),
      row({
        personId: 4,
        personName: 'Traded',
        moveDate: '2026-12-02',
        providerId: 3,
        typeCode: 'TR',
        fromTeamId: 141,
        toTeamId: 147,
        description: 'traded',
      }),
      row({ personId: 5, personName: 'Added' }),
      row({ personId: 6, personName: 'Other club', toTeamId: 147 }),
    ];
    const got = invitedFromMoves(rows, 141, 2027, new Set([5]));
    expect([...got.keys()]).toEqual([1]);
    expect(got.get(1)).toEqual({ name: 'Josh Stephan', pos: 'RHP' });
  });
});

describe('camp: the endpoint (Toronto, 2027)', () => {
  let ds: DataSource;
  let svc: CampService;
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
    global.fetch = ((url: string) => {
      const body = url.includes('rosterType=40Man')
        ? { roster: fx.toronto.forty }
        : url.includes('rosterType=nonRosterInvitees')
          ? { roster: fx.toronto.nri2027 }
          : url.includes('hydrate=springVenue')
            ? fx.toronto.venue
            : url.includes('gameType=S')
              ? fx.toronto.spring2027
              : {};
      return Promise.resolve(
        new Response(JSON.stringify(body), { status: 200 }),
      );
    }) as typeof fetch;
    const league = {
      getStatus: () =>
        Promise.resolve({
          season: 2026,
          phase: 'offseason',
          dates: { openingDay: '2026-03-25' },
          calendar: [{ id: 'opening-day-2027', date: '2027-03-25' }],
        }),
    } as unknown as LeagueStatusService;
    svc = new CampService(
      ds.getRepository(Transaction),
      ds.getRepository(AppSetting),
      league,
    );
  });

  afterEach(async () => {
    global.fetch = realFetch;
    await ds.destroy();
  });

  it('the camp: site, counts, groups, dates', async () => {
    const c = await svc.get(141, undefined, new Date('2026-12-14T17:00:00Z'));
    expect(c.season).toBe(2027);
    expect(c.site).toEqual({ name: 'TD Ballpark', city: 'Dunedin, FL' });
    expect(c.counts).toEqual({
      inCamp: 44,
      invitees: 4,
      fortyMan: 40,
      fortyManOpen: 0,
    });
    expect(c.groups.map((g) => g.key)).toEqual(['P', 'C', 'IF', 'OF']);
    expect(
      c.groups.flatMap((g) => g.players).filter((p) => p.invitee),
    ).toHaveLength(4);
    expect(
      c.groups.flatMap((g) => g.players).every((p) => p.prospectRank === null),
    ).toBe(true);
    expect(c.firstGame).toEqual({
      date: '2027-02-19',
      opponentId: 147,
      opponentName: 'New York Yankees',
      home: true,
    });
    expect(c.dates.map((d) => [d.date, d.label])).toEqual([
      ['2027-02-19', 'First spring game'],
      ['2027-03-21', 'Final spring game'],
      ['2027-03-25', 'Opening Day'],
    ]);
  });

  it('404 before the window when the club has no invitees; after Opening Day', async () => {
    global.fetch = ((url: string) =>
      Promise.resolve(
        new Response(
          JSON.stringify(
            url.includes('rosterType=40Man')
              ? { roster: fx.toronto.forty }
              : url.includes('nonRoster')
                ? { roster: [] }
                : {},
          ),
          { status: 200 },
        ),
      )) as typeof fetch;
    await expect(
      svc.get(117, undefined, new Date('2026-12-14T17:00:00Z')),
    ).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      svc.get(141, undefined, new Date('2027-03-30T17:00:00Z')),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('editorial: battles (≤ 4) and report dates show in the camp', async () => {
    const now = new Date('2026-12-14T17:00:00Z');
    await svc.get(141, undefined, now); // cached…
    for (let i = 1; i <= MAX_BATTLES; i++) {
      await svc.upsertBattle(141, `b${i}`, {
        title: `Battle ${i}`,
        candidates: [{ name: 'A' }, { mlbId: 5, name: 'B' }],
      });
    }
    await expect(
      svc.upsertBattle(141, 'b5', { title: 'x', candidates: [{ name: 'A' }] }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await svc.upsertBattle(141, 'b1', {
      title: 'Fifth starter',
      candidates: [{ name: 'A' }],
    }); // replace is fine
    await svc.setReportDates(141, {
      pitchersCatchers: '2027-02-09',
      fullSquad: '2027-02-14',
    });
    const c = await svc.get(141, undefined, now); // …and the writes cleared it
    expect(c.battles.map((b) => b.title)).toEqual([
      'Fifth starter',
      'Battle 2',
      'Battle 3',
      'Battle 4',
    ]);
    expect(c.battles[0].candidates).toEqual([{ mlbId: null, name: 'A' }]);
    expect(c.dates.slice(0, 2)).toEqual([
      {
        date: '2027-02-09',
        label: 'Pitchers & catchers report',
        approximate: true,
      },
      { date: '2027-02-14', label: 'Full squad reports', approximate: true },
    ]);
    await svc.deleteBattle(141, 'b2');
    await expect(svc.deleteBattle(141, 'nope')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('validation: ≤ 4 candidates, a title, real dates', async () => {
    const pipe = new ValidationPipe({ whitelist: true, transform: true });
    const ok = (metatype: unknown, body: unknown): Promise<boolean> =>
      pipe
        .transform(body, {
          type: 'body',
          metatype: metatype as new () => unknown,
        })
        .then(
          () => true,
          () => false,
        );
    expect(
      await ok(UpsertBattleDto, {
        title: 'Closer',
        candidates: [{ name: 'A' }],
      }),
    ).toBe(true);
    expect(
      await ok(UpsertBattleDto, {
        title: 'Closer',
        candidates: Array.from({ length: 5 }, (_, i) => ({ name: `P${i}` })),
      }),
    ).toBe(false);
    expect(
      await ok(UpsertBattleDto, { title: '', candidates: [{ name: 'A' }] }),
    ).toBe(false);
    expect(await ok(UpsertBattleDto, { title: 'x', candidates: [] })).toBe(
      false,
    );
    expect(
      await ok(CampReportDatesDto, { pitchersCatchers: '2027-02-09' }),
    ).toBe(true);
    expect(await ok(CampReportDatesDto, { fullSquad: 'Feb 14' })).toBe(false);
  });
});
