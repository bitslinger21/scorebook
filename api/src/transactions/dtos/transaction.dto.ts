/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IL_TYPES,
  LEVELS,
  SERVED_TX_TYPES,
  type AwayList,
  type ServedTxType,
} from '../transactions.types';
import {
  UNAVAILABLE_LISTS,
  type UnavailableList,
} from '../availability.compute';
import type { IlType, Level } from '../transactions.types';

export class TransactionPlayerDto {
  @ApiProperty() mlbId: number = 0;
  @ApiProperty() name: string = '';
  @ApiProperty({ type: String, nullable: true, example: 'RHP' })
  pos: string | null = null;
  @ApiProperty({ type: String, nullable: true, example: '58' })
  number: string | null = null;
}

export class TransactionTeamDto {
  @ApiProperty({ description: 'MLB parent club id' }) id: number = 0;
  @ApiProperty({ example: 'NYM' }) abbr: string = '';
  @ApiProperty({
    enum: LEVELS,
    enumName: 'Level',
    nullable: true,
    description: 'the level the player moved from / to; null if unknown',
  })
  level: Level | null = null;
}

export class TransactionDto {
  @ApiProperty({ example: '934237-623211' }) id: string = '';

  @ApiProperty({
    description: "ISO date: MLB's effectiveDate (its `date` when absent)",
    example: '2026-08-03',
  })
  date: string = '';

  @ApiProperty({
    enum: SERVED_TX_TYPES,
    enumName: 'TransactionType',
    description:
      "'away' (paternity / bereavement / restricted list) only in the follow-alert event and GET /transactions/since",
  })
  type: ServedTxType = 'roster';

  @ApiPropertyOptional({
    enum: ['paternity', 'bereavement', 'restricted'],
    enumName: 'AwayList',
    nullable: true,
    description: "type 'away' only: which list",
  })
  awayList?: AwayList | null;

  @ApiProperty({ type: TransactionPlayerDto })
  player: TransactionPlayerDto = new TransactionPlayerDto();

  @ApiProperty({ type: TransactionTeamDto, nullable: true })
  fromTeam: TransactionTeamDto | null = null;

  @ApiProperty({ type: TransactionTeamDto, nullable: true })
  toTeam: TransactionTeamDto | null = null;

  @ApiPropertyOptional({
    enum: ['in', 'out', 'none'],
    enumName: 'TransactionDirection',
    description: 'Team endpoint only, relative to :teamId',
  })
  direction?: 'in' | 'out' | 'none';

  @ApiProperty({ description: "MLB's sentence, verbatim" })
  description: string = '';

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'a substring of description for the UI to bold',
  })
  emphasis: string | null = null;
}

export class TransactionListDto {
  @ApiProperty({ type: [TransactionDto] }) items: TransactionDto[] = [];
  @ApiProperty({ type: String, nullable: true }) nextCursor: string | null =
    null;
}

/**
 * Why a player is off the active roster (PROMPT_api_unavailable.md §2): an
 * injured list or one of the away lists. Extends the old injured-list entry
 * (every earlier field kept).
 */
export class UnavailableEntryDto {
  @ApiProperty({ type: TransactionPlayerDto })
  player: TransactionPlayerDto = new TransactionPlayerDto();

  @ApiProperty({ enum: UNAVAILABLE_LISTS, enumName: 'UnavailableList' })
  list: UnavailableList = '10-day';

  @ApiProperty({
    enum: IL_TYPES,
    enumName: 'IlType',
    nullable: true,
    description:
      'the injured list; null for the away lists (paternity, bereavement, restricted)',
  })
  ilType: IlType | null = '10-day';

  @ApiProperty({
    description:
      'ISO date the list applies from (the retroactive date when MLB gives one)',
  })
  since: string = '';

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'injured lists only',
    example: 'Right elbow inflammation',
  })
  injury: string | null = null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'club-given or editorial only; MLB publishes none, never computed',
  })
  expectedReturn: string | null = null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      'The EARLIEST date he may come off the list (not an expected return): since + 60/15/10/7 days for the injured lists, + 3 for paternity, + 7 for bereavement; null for restricted and day-to-day',
  })
  eligibleOn: string | null = null;
}

/** @deprecated name kept for older clients: the same shape as UnavailableEntryDto. */
export type InjuredListEntryDto = UnavailableEntryDto;

export class InjuredListDto {
  @ApiProperty({
    type: [UnavailableEntryDto],
    description:
      'Ordered 60-day, 15-day, 10-day, 7-day, day-to-day, paternity, bereavement, restricted; oldest first within each',
  })
  items: UnavailableEntryDto[] = [];
}

export class UnavailableCountDto {
  @ApiProperty({ description: 'on an injured list' }) il: number = 0;
  @ApiProperty({
    description: 'on the paternity, bereavement or restricted list',
  })
  away: number = 0;
}

export const PLAYER_STATUS_KINDS = [
  'active',
  'unavailable',
  'minors',
  'unaffiliated',
] as const;

/**
 * Where a player is now (§3). One shape for every kind (the fields of the
 * other kinds are null):
 *  - active: on his club's active roster.
 *  - unavailable: `entry` says which list.
 *  - minors: on a minor-league roster (`level`, `teamName`, `since`, `how`).
 *  - unaffiliated: not in an MLB organization — a free agent (`teamName`
 *    null) or a club outside MLB's system. Not in the spec; MLB's data has
 *    these and they're neither active nor in the minors.
 */
export class PlayerStatusDto {
  @ApiProperty({ enum: PLAYER_STATUS_KINDS, enumName: 'PlayerStatusKind' })
  kind: (typeof PLAYER_STATUS_KINDS)[number] = 'active';

  @ApiProperty({ type: UnavailableEntryDto, nullable: true })
  entry: UnavailableEntryDto | null = null;

  @ApiProperty({
    enum: ['AAA', 'AA', 'A+', 'A', 'ROK'],
    enumName: 'MinorLevel',
    nullable: true,
  })
  level: 'AAA' | 'AA' | 'A+' | 'A' | 'ROK' | null = null;

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'Sugar Land Space Cowboys',
  })
  teamName: string | null = null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'minors: ISO date he went down',
  })
  since: string | null = null;

  @ApiProperty({
    enum: ['optioned', 'outrighted', 'assigned'],
    enumName: 'MinorsHow',
    nullable: true,
  })
  how: 'optioned' | 'outrighted' | 'assigned' | null = null;
}

// ── Player endpoint (PROMPT_api_player_moves.md §4) ──────────────────────────

export class PlayerTransactionDto extends TransactionDto {
  @ApiProperty({
    enum: ['mlb', 'minors'],
    enumName: 'TransactionScope',
    description:
      "'mlb' for a major-league move (the row is MLB-relevant), else 'minors'",
  })
  scope: 'mlb' | 'minors' = 'minors';
}

export class PlayerTransactionsPlayerDto {
  @ApiProperty() mlbId: number = 0;
  @ApiProperty() name: string = '';
}

export class PlayerTransactionsDto {
  @ApiProperty({ type: PlayerTransactionsPlayerDto })
  player: PlayerTransactionsPlayerDto = new PlayerTransactionsPlayerDto();

  @ApiProperty({
    type: [PlayerTransactionDto],
    description: 'The whole career, newest first; no pagination',
  })
  items: PlayerTransactionDto[] = [];

  @ApiProperty({ description: 'ISO datetime of the last fetch from MLB' })
  fetchedAt: string = '';
}

// ── Follow-alert socket events (PROMPT_api_follow_alerts.md §1) ─────────────
// Payloads of `transactions:new` and `player:status` on /realtime, and of
// GET /transactions/since. Declared here so the client package has the types.

export class TransactionsNewEventDto {
  @ApiProperty({
    type: [TransactionDto],
    description: 'newest first, at most 200 (one ingest can send several)',
  })
  items: TransactionDto[] = [];
  @ApiProperty({ description: 'ISO datetime the event was sent' }) at: string =
    '';
}

export class PlayerStatusEventDto {
  @ApiProperty() mlbId: number = 0;
  @ApiProperty({ type: PlayerStatusDto }) status: PlayerStatusDto =
    new PlayerStatusDto();
  @ApiProperty({ description: 'ISO datetime the event was sent' }) at: string =
    '';
}

export class TransactionsSinceDto {
  @ApiProperty({
    type: [TransactionDto],
    description:
      'moves stored or updated since `from`, newest first (the event filter); a device drops ids it has already seen',
  })
  items: TransactionDto[] = [];
  @ApiProperty({
    description: 'the effective start (`at`, or 7 days ago if older)',
  })
  from: string = '';
  @ApiProperty({ description: 'server time now: pass it as `at` next time' })
  at: string = '';
}
