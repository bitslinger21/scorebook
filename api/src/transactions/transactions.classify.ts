/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import { createHash } from 'node:crypto';
import {
  AwayList,
  IlType,
  Level,
  MlbPersonWithRoster,
  MlbRosterEntry,
  MlbTransaction,
  TeamInfo,
  TxType,
} from './transactions.types';

// Classifies one MLB transaction once, at ingest (§3). Requests never
// re-classify: everything the endpoints need is a stored field.

// ── Type-code mapping ─────────────────────────────────────────────────────
// Built from every typeCode MLB returned for 2026-02-01 → 2026-12-04 (§1).
// 'by-description': one code covering several buckets, split on fixed
// phrases (MLB gives no structured sub-type). null: known code, no bucket.
type CodeRule = TxType | 'by-description' | null;

export const TYPE_CODE_MAP: Readonly<Record<string, CodeRule>> = {
  TR: 'trade', // Trade
  ACQ: 'trade', // Acquired (from an independent league)
  OBT: 'trade', // Obtained (from an independent league)
  PUR: 'trade', // Purchase (from an independent league)
  CP: 'trade', // Contract Purchased (from an independent league)
  SFA: 'signing', // Signed as Free Agent
  SGN: 'signing', // Signed
  CLW: 'roster', // Claimed Off Waivers
  DES: 'roster', // Designated for Assignment
  REL: 'roster', // Released
  DFA: 'roster', // "Declared Free Agency" = elected free agency
  RET: 'roster', // Retired
  RTN: 'roster', // Returned (Rule 5 return)
  OPT: 'updown', // Optioned
  CU: 'updown', // Recalled
  OUT: 'updown', // Outrighted
  SE: 'updown', // Selected (contract selected from the minors)
  SC: 'by-description', // Status Change: injured list, or no bucket
  ASG: 'by-description', // Assigned: rehab assignment (injury), else assignment
  R5M: 'draft', // Rule 5 Draft, minor-league ("AAA") phase
  NUM: null, // Number Change
  SU: null, // Suspension
  LON: null, // Loan (between foreign-league clubs)
};

// Codes whose fromTeam/toTeam name the parent club even when the player
// plays in the minors: their levels come from the player's roster history.
const ORG_LEVEL_CODES = new Set([
  'TR',
  'ACQ',
  'OBT',
  'PUR',
  'CP',
  'SFA',
  'SGN',
  'CLW',
  'RTN',
  'R5M',
]);

// ── Fixed description phrases (listed in the PR report) ───────────────────
const RE_INJURED_LIST = /injured list/i;
const RE_REHAB = /rehab assignment/i;
const RE_MINOR_LEAGUE_CONTRACT = /minor league contract/i;
const RE_PLACED = /\bplaced\b/i;
const RE_TRANSFERRED = /\btransferred\b/i;
const RE_ACTIVATED = /\bactivated\b/i;
const RE_IL_ON = /\bon the (\d+)-day injured list/i;
const RE_IL_TO = /\bto the (\d+)-day injured list/i;
const RE_IL_FROM = /\bfrom the (\d+)-day injured list/i;
const RE_RETRO = /retroactive to ([A-Z][a-z]+) (\d{1,2}), (\d{4})/;
const RE_AWAY_LIST = /\b(paternity|bereavement|restricted) list\b/i;
const RE_IL_SENTENCE_END =
  /injured list(?: retroactive to [A-Z][a-z]+ \d{1,2}, \d{4})?\.+\s*/i;

// The phrase the UI bolds, per type: the first that matches, returned
// exactly as it appears in MLB's sentence.
const EMPHASIS: Readonly<Record<TxType, readonly RegExp[]>> = {
  trade: [/\btraded\b/i, /\bacquired\b/i, /\bobtain\b/i, /\bpurchased\b/i],
  signing: [/\bsigned free agent\b/i, /\bsigned\b/i],
  roster: [
    /\bclaimed\b/i,
    /\bdesignated\b/i,
    /\breleased\b/i,
    /\belected free agency\b/i,
    /\bretired\b/i,
    /\breturned\b/i,
  ],
  updown: [
    /\brecalled\b/i,
    /\boptioned\b/i,
    /\boutright\b/i,
    /\bselected the contract\b/i,
  ],
  injury: [
    /\b(?:on|from|to) the \d+-day injured list\b/i,
    /\brehab assignment\b/i,
    /\binjured list\b/i,
  ],
  assignment: [/\bassigned\b/i, /\bpromoted\b/i, /\binvited non-roster\b/i],
  draft: [/\bRule 5 Draft\b/i, /\bdrafted\b/i, /\bsigned\b/i],
};

const POSITIONS = 'RHP|LHP|SHP|TWP|C|1B|2B|3B|SS|OF|LF|CF|RF|DH|IF|INF|UT|P';

const MONTHS: Readonly<Record<string, string>> = {
  January: '01',
  February: '02',
  March: '03',
  April: '04',
  May: '05',
  June: '06',
  July: '07',
  August: '08',
  September: '09',
  October: '10',
  November: '11',
  December: '12',
};

export type StatusAction = 'placed' | 'transferred' | 'activated';

/** Everything stored for one row (one player in one transaction). */
export type ClassifiedTransaction = {
  id: string;
  providerId: number;
  personId: number;
  personName: string;
  date: string;
  effectiveDate: string | null;
  resolutionDate: string | null;
  moveDate: string;
  typeCode: string;
  typeDesc: string | null;
  description: string;
  providerFromTeamId: number | null;
  providerToTeamId: number | null;
  type: TxType | null;
  fromTeamId: number | null;
  toTeamId: number | null;
  fromTeamAbbr: string | null;
  toTeamAbbr: string | null;
  fromLevel: Level | null;
  toLevel: Level | null;
  onFortyMan: boolean;
  mlbRelevant: boolean;
  emphasis: string | null;
  pos: string | null;
  number: string | null;
  statusAction: StatusAction | null;
  ilType: IlType | null;
  /** paternity / bereavement / restricted list moves (type stays null) */
  awayList: AwayList | null;
  ilSince: string | null;
  injury: string | null;
  raw: MlbTransaction;
  rawHash: string;
};

export type ClassifyContext = {
  teams: ReadonlyMap<number, TeamInfo>;
  people: ReadonlyMap<number, MlbPersonWithRoster>;
  /** Called once per row whose typeCode isn't in TYPE_CODE_MAP. */
  onUnmapped?: (typeCode: string, typeDesc: string | null) => void;
  /**
   * How many days before the move a roster entry may have ended and still
   * place the player on the side he left (default 1: the day before, the
   * league ingest's rule). MLB sometimes ends a traded player's entry a few
   * days early (Kyle Tucker's Astros entry ends Dec 11, 2024; the trade is
   * Dec 13); the career fetch uses 7, matching the 7 days the receiving side
   * already looks ahead.
   */
  fromLookbackDays?: number;
};

/** Row key: MLB reuses one transaction id for every player in a trade. */
export function transactionKey(t: MlbTransaction): string | null {
  return t.person?.id != null ? `${t.id}-${t.person.id}` : null;
}

export function rawHash(t: MlbTransaction): string {
  return createHash('sha1').update(JSON.stringify(t)).digest('hex');
}

/** A row is kept when it names a player and touches an MLB organization. */
export function isIngestible(
  t: MlbTransaction,
  teams: ReadonlyMap<number, TeamInfo>,
): boolean {
  if (t.person?.id == null) return false;
  return (
    (t.fromTeam?.id != null && teams.has(t.fromTeam.id)) ||
    (t.toTeam?.id != null && teams.has(t.toTeam.id))
  );
}

function addDays(ymd: string, days: number): string {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function covers(e: MlbRosterEntry, ymd: string): boolean {
  return (
    e.startDate != null &&
    e.startDate <= ymd &&
    (e.endDate == null || ymd <= e.endDate)
  );
}

/** The entry overlaps [from, to] (inclusive). */
function overlaps(e: MlbRosterEntry, from: string, to: string): boolean {
  return (
    e.startDate != null &&
    e.startDate <= to &&
    (e.endDate == null || e.endDate >= from)
  );
}

function entryOrg(
  e: MlbRosterEntry,
  teams: ReadonlyMap<number, TeamInfo>,
): number | null {
  if (e.team?.id == null) return null;
  return teams.get(e.team.id)?.orgId ?? e.team.parentOrgId ?? e.team.id;
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function ilTypeOf(days: string | undefined): IlType | null {
  if (days === '60') return '60-day';
  if (days === '15') return '15-day';
  if (days === '10') return '10-day';
  if (days === '7') return '7-day';
  return null; // "full-season" (minors) or absent
}

function parseRetro(description: string): string | null {
  const m = RE_RETRO.exec(description);
  const mm = m != null ? MONTHS[m[1]] : undefined;
  if (m == null || mm == null) return null;
  return `${m[3]}-${mm}-${m[2].padStart(2, '0')}`;
}

/** The injury MLB appends after the IL sentence, verbatim; null if none. */
function parseInjury(description: string): string | null {
  const m = RE_IL_SENTENCE_END.exec(description);
  if (m == null) return null;
  const rest = description
    .slice(m.index + m[0].length)
    .trim()
    .replace(/\.+$/, '')
    .trim();
  return rest.length > 0 ? rest : null;
}

export function emphasisOf(
  type: TxType | null,
  description: string,
): string | null {
  if (type == null) return null;
  for (const re of EMPHASIS[type]) {
    const m = re.exec(description);
    if (m != null) return m[0];
  }
  return null;
}

function positionOf(
  description: string,
  name: string,
  person: MlbPersonWithRoster | undefined,
): string | null {
  if (name !== '') {
    const m = new RegExp(`\\b(${POSITIONS})\\s+${escapeRe(name)}`).exec(
      description,
    );
    if (m != null) return m[1];
  }
  const p = person?.primaryPosition?.abbreviation;
  return p != null && p !== '' ? p : null;
}

export function classifyTransaction(
  t: MlbTransaction,
  ctx: ClassifyContext,
): ClassifiedTransaction | null {
  const id = transactionKey(t);
  if (id == null || t.person == null) return null;
  const description = t.description ?? '';
  const moveDate = t.effectiveDate ?? t.date;
  const person = ctx.people.get(t.person.id);
  const name = t.person.fullName ?? person?.fullName ?? '';

  // Type
  let rule: CodeRule | undefined = TYPE_CODE_MAP[t.typeCode];
  if (rule === undefined) {
    ctx.onUnmapped?.(t.typeCode, t.typeDesc ?? null);
    rule = null;
  }
  let type: TxType | null = null;
  let statusAction: StatusAction | null = null;
  let ilType: IlType | null = null;
  let ilSince: string | null = null;
  let injury: string | null = null;
  let awayList: AwayList | null = null;
  const rehab = t.typeCode === 'ASG' && RE_REHAB.test(description);
  if (rule === 'by-description') {
    if (t.typeCode === 'SC') {
      if (RE_ACTIVATED.test(description)) statusAction = 'activated';
      else if (RE_TRANSFERRED.test(description)) statusAction = 'transferred';
      else if (RE_PLACED.test(description)) statusAction = 'placed';
      if (RE_INJURED_LIST.test(description)) {
        type = 'injury';
        const days =
          statusAction === 'placed'
            ? RE_IL_ON.exec(description)?.[1]
            : statusAction === 'transferred'
              ? RE_IL_TO.exec(description)?.[1]
              : RE_IL_FROM.exec(description)?.[1];
        ilType = ilTypeOf(days);
        if (statusAction === 'placed') {
          ilSince = parseRetro(description) ?? moveDate;
        }
        injury = parseInjury(description);
      } else if (RE_AWAY_LIST.test(description)) {
        // paternity / bereavement / restricted lists (PROMPT_api_unavailable
        // §2): placed on / activated from, kept untyped so the transactions
        // feeds don't change; used only by the availability endpoints.
        awayList = (
          RE_AWAY_LIST.exec(description)?.[1] ?? ''
        ).toLowerCase() as AwayList;
        if (statusAction === 'transferred') statusAction = null;
        if (statusAction === 'placed') {
          ilSince = parseRetro(description) ?? moveDate;
        }
      } else if (statusAction !== 'activated') {
        // "roster status changed" and the like
        statusAction = null;
      }
    } else if (rehab) {
      type = 'injury';
    } else {
      type = 'assignment';
    }
  } else {
    type = rule;
  }

  // Clubs: the MLB parent club of each side.
  const from =
    t.fromTeam?.id != null ? ctx.teams.get(t.fromTeam.id) : undefined;
  const to = t.toTeam?.id != null ? ctx.teams.get(t.toTeam.id) : undefined;

  // 40-man on the move date (the day before counts: a traded player's entry
  // with his old club ends the day before the trade).
  const entries = person?.rosterEntries ?? [];
  const prevDay = addDays(moveDate, -1);
  const lookFrom = addDays(moveDate, -Math.max(1, ctx.fromLookbackDays ?? 1));
  const onFortyMan = entries.some(
    (e) =>
      e.isActiveFortyMan === true &&
      (covers(e, moveDate) || overlaps(e, lookFrom, prevDay)),
  );

  // Levels
  let fromLevel: Level | null = from?.level ?? null;
  let toLevel: Level | null = to?.level ?? null;
  if (ORG_LEVEL_CODES.has(t.typeCode)) {
    const levelOf = (e: MlbRosterEntry | undefined): Level | null =>
      e?.team?.id != null ? (ctx.teams.get(e.team.id)?.level ?? null) : null;
    const fallback = (side: TeamInfo | undefined): Level | null =>
      side?.level === 'MLB' && onFortyMan ? 'MLB' : null;
    // MLB files a minor leaguer under the parent club while he changes
    // organizations (status "Traded", off the 40-man). Such an entry says
    // nothing about his level, so only a 40-man entry counts as MLB.
    const placesHim = (e: MlbRosterEntry): boolean =>
      levelOf(e) !== 'MLB' || e.isActiveFortyMan === true;
    if (from != null) {
      const before = entries
        .filter(
          (e) =>
            entryOrg(e, ctx.teams) === from.orgId &&
            overlaps(e, lookFrom, prevDay) &&
            placesHim(e),
        )
        .sort((a, b) =>
          (b.endDate ?? '9999').localeCompare(a.endDate ?? '9999'),
        )[0];
      fromLevel = before != null ? levelOf(before) : fallback(from);
    }
    if (to != null) {
      const after = entries
        .filter(
          (e) =>
            entryOrg(e, ctx.teams) === to.orgId &&
            e.startDate != null &&
            placesHim(e) &&
            (covers(e, moveDate) ||
              (e.startDate >= moveDate && e.startDate <= addDays(moveDate, 7))),
        )
        .sort((a, b) => (a.startDate ?? '').localeCompare(b.startDate ?? ''));
      toLevel = after.length > 0 ? levelOf(after[0]) : fallback(to);
    }
  }

  // MLB relevance (§3)
  let mlbRelevant: boolean;
  if (rehab) mlbRelevant = false;
  else if (t.typeCode === 'R5M') {
    // the Rule 5 Draft's minor-league phase: never a major-league move
    mlbRelevant = false;
  } else if (type === 'assignment') {
    // between levels: major-league only with a side at the MLB level, not
    // because he's on the 40-man (PROMPT_api_player_moves §3)
    mlbRelevant = fromLevel === 'MLB' || toLevel === 'MLB';
  } else if (t.typeCode === 'SFA') {
    mlbRelevant = !RE_MINOR_LEAGUE_CONTRACT.test(description);
    if (!mlbRelevant) toLevel = toLevel === 'MLB' ? null : toLevel;
  } else {
    mlbRelevant = fromLevel === 'MLB' || toLevel === 'MLB' || onFortyMan;
  }

  // Jersey number at the time, from the roster entry covering the move.
  const club = to?.orgId ?? from?.orgId ?? null;
  const entryNow =
    entries.find(
      (e) => covers(e, moveDate) && entryOrg(e, ctx.teams) === club,
    ) ?? entries.find((e) => covers(e, moveDate));
  const number =
    entryNow?.jerseyNumber != null && entryNow.jerseyNumber !== ''
      ? entryNow.jerseyNumber
      : null;

  return {
    id,
    providerId: t.id,
    personId: t.person.id,
    personName: name,
    date: t.date,
    effectiveDate: t.effectiveDate ?? null,
    resolutionDate: t.resolutionDate ?? null,
    moveDate,
    typeCode: t.typeCode,
    typeDesc: t.typeDesc ?? null,
    description,
    providerFromTeamId: t.fromTeam?.id ?? null,
    providerToTeamId: t.toTeam?.id ?? null,
    type,
    fromTeamId: from?.orgId ?? null,
    toTeamId: to?.orgId ?? null,
    fromTeamAbbr: from?.orgAbbr ?? null,
    toTeamAbbr: to?.orgAbbr ?? null,
    fromLevel,
    toLevel,
    onFortyMan,
    mlbRelevant,
    emphasis: emphasisOf(type, description),
    pos: positionOf(description, name, person),
    number,
    statusAction,
    ilType,
    awayList,
    ilSince,
    injury,
    raw: t,
    rawHash: rawHash(t),
  };
}

/** Teams list (sportIds=1,11,12,13,14,16) → id → parent club + level. */
export function buildTeamIndex(
  teams: readonly {
    id: number;
    abbreviation?: string;
    parentOrgId?: number;
    sport?: { id: number };
  }[],
): Map<number, TeamInfo> {
  const LEVEL: Record<number, Level> = {
    1: 'MLB',
    11: 'AAA',
    12: 'AA',
    13: 'A+',
    14: 'A',
    16: 'ROK',
  };
  const abbrById = new Map<number, string>();
  for (const t of teams) {
    if (t.sport?.id === 1) abbrById.set(t.id, t.abbreviation ?? '');
  }
  const out = new Map<number, TeamInfo>();
  for (const t of teams) {
    const level = t.sport?.id != null ? (LEVEL[t.sport.id] ?? null) : null;
    const orgId = level === 'MLB' ? t.id : t.parentOrgId;
    if (orgId == null || !abbrById.has(orgId)) continue;
    out.set(t.id, {
      id: t.id,
      orgId,
      orgAbbr: abbrById.get(orgId) ?? '',
      level,
    });
  }
  return out;
}

export type Direction = 'in' | 'out' | 'none';

/** The stored fields `direction` needs. */
export type DirectionInput = Pick<
  ClassifiedTransaction,
  | 'type'
  | 'typeCode'
  | 'fromTeamId'
  | 'toTeamId'
  | 'fromLevel'
  | 'toLevel'
  | 'mlbRelevant'
  | 'statusAction'
>;

/**
 * Relative to one club (§4): `in` adds the player to its major-league roster,
 * `out` removes him, `none` otherwise. From stored fields only.
 */
export function direction(r: DirectionInput, teamId: number): Direction {
  const isTo = r.toTeamId === teamId;
  const isFrom = r.fromTeamId === teamId;
  if (!isTo && !isFrom) return 'none';
  // Between two clubs (trades, claims, Rule 5 returns), a sign only when this
  // club's side is the majors: a minor leaguer dealt to or from it doesn't
  // join or leave its active roster. An unknown level keeps the sign.
  const between = (): Direction => {
    if (isTo && !isFrom)
      return r.toLevel == null || r.toLevel === 'MLB' ? 'in' : 'none';
    if (isFrom && !isTo)
      return r.fromLevel == null || r.fromLevel === 'MLB' ? 'out' : 'none';
    return 'none';
  };
  switch (r.type) {
    case 'trade':
      return between();
    case 'signing':
      return isTo && r.mlbRelevant ? 'in' : 'none';
    case 'updown':
      if (r.typeCode === 'CU' || r.typeCode === 'SE') return 'in';
      if (r.typeCode === 'OPT' || r.typeCode === 'OUT') return 'out';
      return 'none';
    case 'roster':
      if (r.typeCode === 'CLW' || r.typeCode === 'RTN') return between();
      // Released, DFA'd, elected free agency, retired: only a move off the
      // major-league side of the club counts as `out`.
      return r.toLevel === 'MLB' || r.fromLevel === 'MLB' ? 'out' : 'none';
    case 'injury': {
      const mlb = r.toLevel === 'MLB' || r.fromLevel === 'MLB';
      if (!mlb) return 'none';
      if (r.statusAction === 'placed') return 'out';
      if (r.statusAction === 'activated') return 'in';
      return 'none';
    }
    default:
      return 'none';
  }
}

/**
 * The one-off re-classification of rows stored before `assignment` and
 * `draft` existed (PROMPT_api_player_moves.md §3), from stored fields only
 * (no MLB calls), matching what classifyTransaction now produces:
 *  - ASG rows left untyped (non-rehab) → `assignment`; major-league only
 *    with a side at the MLB level.
 *  - R5M rows → `draft`, never major-league. Their stored levels were the
 *    parent clubs' (MLB → MLB); the real levels would need each player's
 *    roster history, so they're cleared rather than guessed.
 * `query` runs one SQL statement with `?` parameters (MySQL and sqlite).
 */
export async function reclassifyStoredRows(
  query: (sql: string, params?: unknown[]) => Promise<unknown>,
): Promise<{ assignment: number; draft: number }> {
  const rows = (await query(
    "SELECT `id`, `typeCode`, `description`, `fromLevel`, `toLevel` FROM `transaction` WHERE `type` IS NULL AND `typeCode` IN ('ASG', 'R5M')",
  )) as {
    id: string;
    typeCode: string;
    description: string;
    fromLevel: string | null;
    toLevel: string | null;
  }[];
  const counts = { assignment: 0, draft: 0 };
  for (const r of rows) {
    if (r.typeCode === 'ASG') {
      if (RE_REHAB.test(r.description)) continue; // already `injury`
      await query(
        'UPDATE `transaction` SET `type` = ?, `mlbRelevant` = ?, `emphasis` = ? WHERE `id` = ?',
        [
          'assignment',
          r.fromLevel === 'MLB' || r.toLevel === 'MLB' ? 1 : 0,
          emphasisOf('assignment', r.description),
          r.id,
        ],
      );
      counts.assignment++;
    } else {
      await query(
        'UPDATE `transaction` SET `type` = ?, `mlbRelevant` = 0, `fromLevel` = NULL, `toLevel` = NULL, `emphasis` = ? WHERE `id` = ?',
        ['draft', emphasisOf('draft', r.description), r.id],
      );
      counts.draft++;
    }
  }
  return counts;
}

/**
 * The one-off backfill of `awayList` (PROMPT_api_unavailable.md §2) on
 * stored SC rows, from their own sentences, matching classifyTransaction:
 * the list, placed/activated, and the start date (retroactive when given).
 * `type` stays null, so no transactions feed changes.
 */
export async function backfillAwayLists(
  query: (sql: string, params?: unknown[]) => Promise<unknown>,
): Promise<number> {
  const rows = (await query(
    "SELECT `id`, `description`, `moveDate`, `statusAction` FROM `transaction` WHERE `typeCode` = 'SC' AND `type` IS NULL AND `awayList` IS NULL",
  )) as {
    id: string;
    description: string;
    moveDate: string | Date;
    statusAction: string | null;
  }[];
  let n = 0;
  for (const r of rows) {
    const m = RE_AWAY_LIST.exec(r.description);
    if (m == null || RE_INJURED_LIST.test(r.description)) continue;
    const action = RE_ACTIVATED.test(r.description)
      ? 'activated'
      : RE_PLACED.test(r.description)
        ? 'placed'
        : null;
    const moveDate =
      r.moveDate instanceof Date
        ? r.moveDate.toISOString().slice(0, 10)
        : String(r.moveDate).slice(0, 10);
    const since =
      action === 'placed' ? (parseRetro(r.description) ?? moveDate) : null;
    await query(
      'UPDATE `transaction` SET `awayList` = ?, `statusAction` = ?, `ilSince` = ? WHERE `id` = ?',
      [m[1].toLowerCase(), action, since, r.id],
    );
    n++;
  }
  return n;
}

/** The phrase to bold in an away-list move: "paternity list" etc., as written. */
export function awayEmphasis(r: {
  awayList: string | null;
  description: string;
}): string | null {
  if (r.awayList == null) return null;
  return RE_AWAY_LIST.exec(r.description)?.[0] ?? null;
}
