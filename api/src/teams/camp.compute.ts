/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

// Spring training camp (PROMPT_api_spring.md §2). Pure parts, so they can be
// tested on fixtures.

export const CAMP_GROUPS = [
  { key: 'P', label: 'Pitchers' },
  { key: 'C', label: 'Catchers' },
  { key: 'IF', label: 'Infielders' },
  { key: 'OF', label: 'Outfielders' },
] as const;
export type CampGroupKey = (typeof CAMP_GROUPS)[number]['key'];

export type CampPlayer = {
  mlbId: number;
  name: string;
  pos: string;
  number: string | null;
  invitee: boolean;
  /** MLB's Stats API has no prospect rankings (§1): always null. */
  prospectRank: number | null;
};

const PITCHERS = new Set(['P', 'RHP', 'LHP', 'SHP', 'TWP']);
const INFIELD = new Set(['1B', '2B', '3B', 'SS', 'INF', 'IF', 'UT']);
const OUTFIELD = new Set(['LF', 'CF', 'RF', 'OF', 'DH']);

/** Pitchers (two-way players as pitchers, as MLB lists them), catchers, infielders, outfielders. */
export function groupOf(pos: string): CampGroupKey {
  const p = pos.toUpperCase();
  if (PITCHERS.has(p)) return 'P';
  if (p === 'C') return 'C';
  if (OUTFIELD.has(p)) return 'OF';
  if (INFIELD.has(p)) return 'IF';
  return 'IF';
}

const byNumber = (a: CampPlayer, b: CampPlayer): number => {
  const n = (p: CampPlayer): number =>
    p.number != null && /^\d+$/.test(p.number)
      ? Number(p.number)
      : Number.POSITIVE_INFINITY;
  return n(a) - n(b) || a.name.localeCompare(b.name);
};

/** The four groups: 40-man first (by number), then invitees (by name). Empty groups kept. */
export function groupPlayers(players: readonly CampPlayer[]): {
  key: CampGroupKey;
  label: string;
  players: CampPlayer[];
}[] {
  return CAMP_GROUPS.map((g) => {
    const mine = players.filter((p) => groupOf(p.pos) === g.key);
    return {
      key: g.key,
      label: g.label,
      players: [
        ...mine.filter((p) => !p.invitee).sort(byNumber),
        ...mine
          .filter((p) => p.invitee)
          .sort((a, b) => a.name.localeCompare(b.name)),
      ],
    };
  });
}

export function campCounts(
  players: readonly CampPlayer[],
  fortyMan: number,
): {
  inCamp: number;
  invitees: number;
  fortyMan: number;
  fortyManOpen: number;
} {
  return {
    inCamp: players.length,
    invitees: players.filter((p) => p.invitee).length,
    fortyMan,
    fortyManOpen: Math.max(0, 40 - fortyMan),
  };
}

/**
 * The camp is shown once the club has invitees or from Jan 1 of the season,
 * whichever is first, through Opening Day.
 */
export function campAvailable(
  today: string,
  season: number,
  hasInvitees: boolean,
  openingDay: string | null,
): boolean {
  if (openingDay != null && today > openingDay) return false;
  return hasInvitees || today >= `${season}-01-01`;
}

/** A stored "invited non-roster … to spring training" move, or a later one of his. */
export type InviteRow = {
  personId: number;
  personName: string;
  pos: string | null;
  moveDate: string;
  providerId: number;
  fromTeamId: number | null;
  toTeamId: number | null;
  typeCode: string;
  description: string;
};

const RE_INVITE = /invited non-roster/i;

/**
 * Invitees from the stored moves: invited by this club for this camp (from
 * Oct 1 of the year before), and not since gone from the organisation
 * (released, traded, claimed, elected free agency) or added to the 40-man
 * (they're in the 40-man list then). Latest invitation wins.
 */
export function invitedFromMoves(
  rows: readonly InviteRow[],
  teamId: number,
  season: number,
  fortyManIds: ReadonlySet<number>,
): Map<number, { name: string; pos: string | null }> {
  const from = `${season - 1}-10-01`;
  const byPerson = new Map<number, InviteRow[]>();
  for (const r of rows) {
    const l = byPerson.get(r.personId) ?? [];
    l.push(r);
    byPerson.set(r.personId, l);
  }
  const out = new Map<number, { name: string; pos: string | null }>();
  for (const [id, list] of byPerson) {
    if (fortyManIds.has(id)) continue;
    const sorted = [...list].sort(
      (a, b) =>
        a.moveDate.localeCompare(b.moveDate) || a.providerId - b.providerId,
    );
    const invite = [...sorted]
      .reverse()
      .find(
        (r) =>
          r.toTeamId === teamId &&
          r.moveDate >= from &&
          RE_INVITE.test(r.description),
      );
    if (invite == null) continue;
    const left = sorted.some(
      (r) =>
        r.moveDate >= invite.moveDate &&
        r !== invite &&
        ((r.fromTeamId === teamId && r.toTeamId !== teamId) ||
          (r.toTeamId === teamId &&
            ['REL', 'DFA', 'RET'].includes(r.typeCode))),
    );
    if (left) continue;
    out.set(id, { name: invite.personName, pos: invite.pos });
  }
  return out;
}
