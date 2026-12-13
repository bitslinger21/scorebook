import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IL_TYPES, LEVELS, TX_TYPES } from '../transactions.types';
import type { IlType, Level, TxType } from '../transactions.types';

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

  @ApiProperty({ enum: TX_TYPES, enumName: 'TransactionType' })
  type: TxType = 'roster';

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

export class InjuredListEntryDto {
  @ApiProperty({ type: TransactionPlayerDto })
  player: TransactionPlayerDto = new TransactionPlayerDto();

  @ApiProperty({ enum: IL_TYPES, enumName: 'IlType' })
  ilType: IlType = '10-day';

  @ApiProperty({
    description:
      'ISO date the stint began (retroactive date when MLB gives one)',
  })
  since: string = '';

  @ApiProperty({
    type: String,
    nullable: true,
    example: 'Right elbow inflammation',
  })
  injury: string | null = null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'null: MLB does not publish it',
  })
  expectedReturn: string | null = null;
}

export class InjuredListDto {
  @ApiProperty({ type: [InjuredListEntryDto] })
  items: InjuredListEntryDto[] = [];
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
