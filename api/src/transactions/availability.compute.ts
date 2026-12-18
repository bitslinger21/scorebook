/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import type { Transaction } from '../persistence/entities/transaction.entity';
import { LEGACY_TX_TYPES } from './transactions.types';

// Why a player is off the active roster (PROMPT_api_unavailable.md §2–§3).
// Pure parts, so they can be tested on fixtures.

export const UNAVAILABLE_LISTS = [
  '60-day',
  '15-day',
  '10-day',
  '7-day', // MLB's concussion list (not in the spec; MLB uses it: 22 major-league placements in 2026)
  'day-to-day', // never in MLB's data (§1); kept for editorial use
  'paternity',
  'bereavement',
  'restricted',
] as const;
export type UnavailableList = (typeof UNAVAILABLE_LISTS)[number];

const IL_LISTS: ReadonlySet<UnavailableList> = new Set([
  '60-day',
  '15-day',
  '10-day',
  '7-day',
  'day-to-day',
]);
export const isInjuredList = (l: UnavailableList): boolean => IL_LISTS.has(l);

/** MLB roster `status.code` → list. A, RM, NYR … mean not on one of these lists. */
export const STATUS_LIST: Readonly<Record<string, UnavailableList>> = {
  D60: '60-day',
  D15: '15-day',
  D10: '10-day',
  D7: '7-day',
  PL: 'paternity',
  BRV: 'bereavement',
  RST: 'restricted',
};

/** Days on the list before the earliest return (`eligibleOn`); null: no minimum. */
const MIN_DAYS: Readonly<Record<UnavailableList, number | null>> = {
  '60-day': 60,
  '15-day': 15,
  '10-day': 10,
  '7-day': 7,
  'day-to-day': null,
  paternity: 3,
  bereavement: 7,
  restricted: null,
};

const ORDER = new Map(UNAVAILABLE_LISTS.map((l, i) => [l, i]));

export function addDays(ymd: string, n: number): string {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** The earliest date he may come off the list (never an expected return). */
export function eligibleOn(
  list: UnavailableList,
  since: string,
): string | null {
  const n = MIN_DAYS[list];
  return n == null ? null : addDays(since, n);
}

export type UnavailablePlayer = {
  mlbId: number;
  name: string;
  pos: string | null;
  number: string | null;
};

export type UnavailableEntry = {
  player: UnavailablePlayer;
  list: UnavailableList;
  ilType: Exclude<
    UnavailableList,
    'paternity' | 'bereavement' | 'restricted'
  > | null;
  since: string;
  injury: string | null;
  expectedReturn: string | null;
  eligibleOn: string | null;
};

export function makeEntry(
  player: UnavailablePlayer,
  list: UnavailableList,
  since: string,
  injury: string | null,
): UnavailableEntry {
  return {
    player,
    list,
    ilType: isInjuredList(list) ? (list as UnavailableEntry['ilType']) : null,
    since,
    injury: isInjuredList(list) ? injury : null,
    expectedReturn: null,
    eligibleOn: eligibleOn(list, since),
  };
}

/** 60-day, 15-day, 10-day, 7-day, day-to-day, paternity, bereavement, restricted; oldest first within. */
export function sortEntries(entries: UnavailableEntry[]): UnavailableEntry[] {
  return entries.sort(
    (a, b) =>
      (ORDER.get(a.list) ?? 99) - (ORDER.get(b.list) ?? 99) ||
      a.since.localeCompare(b.since) ||
      a.player.name.localeCompare(b.player.name),
  );
}

function playerOf(r: Transaction): UnavailablePlayer {
  return {
    mlbId: r.personId,
    name: r.personName,
    pos: r.pos,
    number: r.number,
  };
}

const byTime = (a: Transaction, b: Transaction): number =>
  a.moveDate.localeCompare(b.moveDate) || a.providerId - b.providerId;

/** A move that defines where the player is (the injured-list rule, plus away-list placements). */
function defines(r: Transaction): boolean {
  return (
    (r.type != null &&
      (LEGACY_TX_TYPES as readonly string[]).includes(r.type) &&
      !(r.type === 'injury' && r.statusAction == null)) ||
    r.statusAction === 'activated' ||
    (r.awayList != null && r.statusAction === 'placed')
  );
}

/** The list a move puts him on, at this club's major-league level; null otherwise. */
function listOf(r: Transaction, teamId: number): UnavailableList | null {
  if (r.toTeamId !== teamId || r.toLevel !== 'MLB') return null;
  if (r.awayList != null && r.statusAction === 'placed') {
    return r.awayList as UnavailableList;
  }
  if (
    r.type === 'injury' &&
    (r.statusAction === 'placed' || r.statusAction === 'transferred') &&
    r.ilType != null
  ) {
    return r.ilType as UnavailableList;
  }
  return null;
}

/** When the current stint on `list` began, and its injury, from one player's moves. */
export function stintFrom(
  rows: readonly Transaction[],
  teamId: number,
  list: UnavailableList,
): { since: string; injury: string | null; player: UnavailablePlayer } | null {
  const sorted = [...rows].sort(byTime);
  for (let i = sorted.length - 1; i >= 0; i--) {
    const r = sorted[i];
    const l = listOf(r, teamId);
    if (l == null) continue;
    const sameKind = isInjuredList(l) === isInjuredList(list);
    if (!sameKind || (!isInjuredList(list) && l !== list)) continue;
    if (isInjuredList(list)) {
      // a transfer (10-day → 60-day) continues the stint begun at the placement
      let placed: Transaction | undefined;
      for (let j = i; j >= 0; j--) {
        const p = sorted[j];
        if (
          p.type === 'injury' &&
          p.toTeamId === teamId &&
          p.statusAction === 'placed'
        ) {
          placed = p;
          break;
        }
        if (!(p.type === 'injury' && p.statusAction === 'transferred')) break;
      }
      return {
        since: placed?.ilSince ?? placed?.moveDate ?? r.moveDate,
        injury: r.injury ?? placed?.injury ?? null,
        player: playerOf(r),
      };
    }
    return {
      since: r.ilSince ?? r.moveDate,
      injury: null,
      player: playerOf(r),
    };
  }
  return null;
}

/**
 * The club's unavailable players from its stored moves alone: a player is
 * on a list when his latest status-defining move put him there, at this
 * club's major-league level. Used for restricted (off the 40-man, so not in
 * the roster call) and as the fallback when MLB's roster call fails.
 */
export function deriveUnavailable(
  rows: readonly Transaction[],
  teamId: number,
): UnavailableEntry[] {
  const byPerson = new Map<number, Transaction[]>();
  for (const r of rows) {
    const l = byPerson.get(r.personId) ?? [];
    l.push(r);
    byPerson.set(r.personId, l);
  }
  const out: UnavailableEntry[] = [];
  for (const list of byPerson.values()) {
    const defining = list.filter(defines).sort(byTime);
    const last = defining[defining.length - 1];
    const l = last != null ? listOf(last, teamId) : null;
    if (l == null) continue;
    const stint = stintFrom(list, teamId, l);
    if (stint == null) continue;
    out.push(makeEntry(stint.player, l, stint.since, stint.injury));
  }
  return sortEntries(out);
}

/** One player of MLB's /teams/{id}/roster?rosterType=40Man. */
export type RosterRow = {
  person?: { id?: number; fullName?: string };
  jerseyNumber?: string;
  position?: { abbreviation?: string };
  status?: { code?: string };
};

/**
 * The club's list from MLB's 40-man roster status codes (where he is now),
 * with dates and injuries from his moves. Restricted players aren't on the
 * 40-man: they come from `derived`. `fallbackSince` supplies a start date
 * for a roster-listed player with no matching move stored.
 */
export function rosterUnavailable(
  roster: readonly RosterRow[],
  rowsByPerson: ReadonlyMap<number, readonly Transaction[]>,
  derived: readonly UnavailableEntry[],
  teamId: number,
  fallbackSince: (mlbId: number) => string | null,
): UnavailableEntry[] {
  const out: UnavailableEntry[] = [];
  const seen = new Set<number>();
  for (const p of roster) {
    const id = p.person?.id;
    const list =
      p.status?.code != null ? STATUS_LIST[p.status.code] : undefined;
    if (id == null || list == null) continue;
    const stint = stintFrom(rowsByPerson.get(id) ?? [], teamId, list);
    const since = stint?.since ?? fallbackSince(id);
    if (since == null) continue;
    const player: UnavailablePlayer = {
      mlbId: id,
      name: p.person?.fullName ?? stint?.player.name ?? '',
      pos: stint?.player.pos ?? p.position?.abbreviation ?? null,
      number:
        p.jerseyNumber != null && p.jerseyNumber !== ''
          ? p.jerseyNumber
          : (stint?.player.number ?? null),
    };
    out.push(makeEntry(player, list, since, stint?.injury ?? null));
    seen.add(id);
  }
  // On the 40-man as active (or absent) but restricted by his moves: restricted.
  const onRoster = new Set(roster.map((p) => p.person?.id));
  for (const e of derived) {
    if (
      e.list === 'restricted' &&
      !seen.has(e.player.mlbId) &&
      !onRoster.has(e.player.mlbId)
    ) {
      out.push(e);
    }
  }
  return sortEntries(out);
}

/** The Following pill's counts. */
export function countUnavailable(entries: readonly UnavailableEntry[]): {
  il: number;
  away: number;
} {
  let il = 0;
  let away = 0;
  for (const e of entries) {
    if (isInjuredList(e.list)) il++;
    else away++;
  }
  return { il, away };
}
