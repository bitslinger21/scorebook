// Shared types for the transactions feed (PROMPT_api_transactions.md).

export const LEVELS = ['MLB', 'AAA', 'AA', 'A+', 'A', 'ROK'] as const;
export type Level = (typeof LEVELS)[number];

export const TX_TYPES = [
  'trade',
  'signing',
  'roster',
  'updown',
  'injury',
] as const;
export type TxType = (typeof TX_TYPES)[number];

// MLB's injured lists. The 7-day list is MLB's concussion IL (also the
// minor-league IL); the spec listed only 10/15/60 + day-to-day.
export const IL_TYPES = [
  '60-day',
  '15-day',
  '10-day',
  '7-day',
  'day-to-day',
] as const;
export type IlType = (typeof IL_TYPES)[number];

// MLB `sport.id` → level.
export const SPORT_LEVEL: Readonly<Record<number, Level>> = {
  1: 'MLB',
  11: 'AAA',
  12: 'AA',
  13: 'A+',
  14: 'A',
  16: 'ROK',
};

/** One entry of GET /api/v1/transactions, as MLB sends it. */
export type MlbTransaction = {
  id: number;
  person?: { id: number; fullName?: string };
  fromTeam?: { id: number; name?: string };
  toTeam?: { id: number; name?: string };
  date: string;
  effectiveDate?: string;
  resolutionDate?: string;
  typeCode: string;
  typeDesc?: string;
  description?: string;
};

/** One team of GET /api/v1/teams?sportIds=… */
export type MlbTeam = {
  id: number;
  name?: string;
  abbreviation?: string;
  parentOrgId?: number;
  sport?: { id: number };
};

export type MlbRosterEntry = {
  jerseyNumber?: string;
  team?: { id: number; parentOrgId?: number };
  startDate?: string;
  endDate?: string | null;
  isActiveFortyMan?: boolean;
};

/** One person of GET /api/v1/people?personIds=…&hydrate=rosterEntries */
export type MlbPersonWithRoster = {
  id: number;
  fullName?: string;
  primaryNumber?: string;
  primaryPosition?: { abbreviation?: string };
  rosterEntries?: MlbRosterEntry[];
};

/** A team as the classifier needs it: its parent club and its level. */
export type TeamInfo = {
  id: number;
  orgId: number; // the MLB parent club (itself for an MLB club)
  orgAbbr: string;
  level: Level | null;
};
