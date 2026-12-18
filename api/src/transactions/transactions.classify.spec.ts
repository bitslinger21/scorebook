/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import {
  buildTeamIndex,
  classifyTransaction,
  ClassifiedTransaction,
  direction,
  isIngestible,
  TYPE_CODE_MAP,
} from './transactions.classify';
import {
  fixturePeople,
  fixtureTeams,
  fixtureTransactions,
} from './__fixtures__/load';
import type { MlbTransaction } from './transactions.types';

const teams = buildTeamIndex(fixtureTeams());
const people = new Map(fixturePeople().map((p) => [p.id, p]));
const all = fixtureTransactions();

function classify(
  t: MlbTransaction,
  onUnmapped?: (code: string) => void,
): ClassifiedTransaction {
  const c = classifyTransaction(t, { teams, people, onUnmapped });
  if (c == null) throw new Error(`not classifiable: ${t.id}`);
  return c;
}

function row(providerId: number, personId?: number): MlbTransaction {
  const t = all.find(
    (x) =>
      x.id === providerId && (personId == null || x.person?.id === personId),
  );
  if (t == null) throw new Error(`fixture row ${providerId} missing`);
  return t;
}

describe('transactions classification', () => {
  it('maps every type code in the fixture, or logs it as unmapped', () => {
    const logged = new Set<string>();
    for (const t of all.filter((x) => x.person != null)) {
      const c = classify(t, (code) => logged.add(code));
      if (!(t.typeCode in TYPE_CODE_MAP)) {
        expect(logged.has(t.typeCode)).toBe(true);
        expect(c.type).toBeNull();
      }
    }
    expect(logged.size).toBe(0); // every 2026 code is in the table
  });

  it('never guesses an unknown code: type null, logged', () => {
    const logged: string[] = [];
    const c = classify(
      { ...row(883660), typeCode: 'ZZZ', typeDesc: 'New thing' },
      (code) => logged.push(code),
    );
    expect(c.type).toBeNull();
    expect(c.emphasis).toBeNull();
    expect(logged).toEqual(['ZZZ']);
  });

  // §3 "Examples that must hold"
  it('AAA → AA assignment is not MLB-relevant', () => {
    const c = classify(row(893868)); // St. Paul Saints → Wichita Wind Surge
    expect(c.fromLevel).toBe('AAA');
    expect(c.toLevel).toBe('AA');
    expect(c.mlbRelevant).toBe(false);
  });

  it('recalled from AAA to the majors', () => {
    const c = classify(row(893140)); // Nationals recalled Josiah Gray
    expect(c.type).toBe('updown');
    expect(c.fromLevel).toBe('AAA');
    expect(c.toLevel).toBe('MLB');
    expect(c.mlbRelevant).toBe(true);
    expect(c.emphasis).toBe('recalled');
  });

  it('major-league free-agent signing', () => {
    const c = classify(row(883705)); // Angels signed free agent Yoán Moncada
    expect(c.type).toBe('signing');
    expect(c.mlbRelevant).toBe(true);
    expect(c.toTeamId).toBe(108);
  });

  it('minor-league free-agent signing is not MLB-relevant', () => {
    const c = classify(row(884408)); // Rangers: Cal Quantrill, minor league contract
    expect(c.type).toBe('signing');
    expect(c.mlbRelevant).toBe(false);
  });

  it('trade of a major-leaguer for two minor leaguers: one row each', () => {
    const rows = all.filter((t) => t.id === 934237);
    expect(rows).toHaveLength(3);
    const byPerson = new Map(rows.map((t) => [t.person?.id, classify(t)]));
    const brazoban = byPerson.get(623211);
    expect(brazoban?.type).toBe('trade');
    expect(brazoban?.mlbRelevant).toBe(true);
    expect(brazoban?.fromTeamId).toBe(121); // Mets
    expect(brazoban?.toTeamId).toBe(145); // White Sox
    expect(byPerson.get(702103)?.mlbRelevant).toBe(false);
    expect(byPerson.get(805031)?.mlbRelevant).toBe(false);
    // the prospects' levels come from their roster history, not "MLB"
    expect(byPerson.get(702103)?.toLevel).not.toBe('MLB');
    expect(brazoban?.id).toBe('934237-623211');
  });

  it('skips person-less trade rows (cash, PTBNL)', () => {
    const t = all.find((x) => x.id === 883659 && x.person == null);
    expect(t).toBeDefined();
    expect(isIngestible(t as MlbTransaction, teams)).toBe(false);
  });

  it('normalises an affiliate to its parent club', () => {
    const c = classify(row(888607)); // A's optioned Henry Baez to Midland (AA)
    expect(c.type).toBe('updown');
    expect(c.fromTeamId).toBe(133);
    expect(c.toTeamId).toBe(133);
    expect(c.toLevel).toBe('AA');
    expect(c.toTeamAbbr).toBe('ATH');
  });

  it('reads the IL list, retroactive start and injury from status changes', () => {
    const c = classify(row(893397)); // Grissom, 10-day IL retro to Mar 22
    expect(c.type).toBe('injury');
    expect(c.statusAction).toBe('placed');
    expect(c.ilType).toBe('10-day');
    expect(c.ilSince).toBe('2026-03-22');
    expect(c.injury).toBe('Left wrist sprain');
    expect(c.emphasis).toBe('on the 10-day injured list');

    const t = classify(row(903890)); // Knack 15-day → 60-day
    expect(t.statusAction).toBe('transferred');
    expect(t.ilType).toBe('60-day');
    expect(t.injury).toBeNull();

    const seven = classify(row(898397)); // O'Neill, 7-day (concussion) IL
    expect(seven.ilType).toBe('7-day');
    expect(seven.toLevel).toBe('MLB');
  });

  it('a rehab assignment is an injury move, not MLB-relevant', () => {
    const c = classify(row(910266));
    expect(c.type).toBe('injury');
    expect(c.mlbRelevant).toBe(false);
    expect(c.emphasis).toBe('rehab assignment');
  });

  it('status changes with no bucket stay type null', () => {
    expect(classify(row(896880)).type).toBeNull(); // paternity list
    expect(classify(row(893230)).type).toBeNull(); // roster status changed
    expect(classify(row(884161)).type).toBeNull(); // number change
  });

  it('keeps the description verbatim and emphasis a substring of it', () => {
    for (const t of all.filter((x) => x.person != null)) {
      const c = classify(t);
      expect(c.description).toBe(t.description ?? '');
      if (c.emphasis != null) expect(c.description).toContain(c.emphasis);
    }
  });

  it('positions come from the sentence; nothing is placeholder text', () => {
    const c = classify(row(893140));
    expect(c.pos).toBe('RHP');
    for (const t of all.filter((x) => x.person != null)) {
      const r = classify(t);
      for (const v of [r.pos, r.number, r.injury, r.emphasis]) {
        if (v != null) expect(v.trim()).not.toBe('');
      }
    }
  });

  it('direction: a trade is in for one club and out for the other', () => {
    const c = classify(row(934237, 623211));
    expect(direction(c, 145)).toBe('in');
    expect(direction(c, 121)).toBe('out');
    expect(direction(c, 111)).toBe('none');
  });

  it('direction: a minor leaguer in a trade gets no sign; an unknown level keeps it', () => {
    const t = {
      type: 'trade' as const,
      typeCode: 'TR',
      fromTeamId: 117,
      toTeamId: 114,
      mlbRelevant: false,
      statusAction: null,
    };
    // Knorr: Astros' Triple-A to Cleveland's Triple-A
    expect(direction({ ...t, fromLevel: 'AAA', toLevel: 'AAA' }, 117)).toBe(
      'none',
    );
    expect(direction({ ...t, fromLevel: 'AAA', toLevel: 'AAA' }, 114)).toBe(
      'none',
    );
    // a prospect for a major leaguer: only the major-league side moves
    expect(direction({ ...t, fromLevel: 'AA', toLevel: 'MLB' }, 117)).toBe(
      'none',
    );
    expect(direction({ ...t, fromLevel: 'AA', toLevel: 'MLB' }, 114)).toBe(
      'in',
    );
    // levels unknown (MLB filed none): keep the sign
    expect(direction({ ...t, fromLevel: null, toLevel: null }, 117)).toBe(
      'out',
    );
    expect(direction({ ...t, fromLevel: null, toLevel: null }, 114)).toBe('in');
  });

  it('direction: IL placement out, activation in, optioned out, recalled in', () => {
    expect(direction(classify(row(893397)), 108)).toBe('out');
    expect(direction(classify(row(895746)), 115)).toBe('in');
    expect(direction(classify(row(888607)), 133)).toBe('out');
    expect(direction(classify(row(893140)), 120)).toBe('in');
  });
});
