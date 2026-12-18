/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import { ApiProperty } from '@nestjs/swagger';
import {
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';

const YMD = /^\d{4}-\d{2}-\d{2}$/;

export const LEAGUE_PHASES = [
  'preseason',
  'regular',
  'postseason',
  'offseason',
] as const;
export type LeaguePhase = (typeof LEAGUE_PHASES)[number];

export class LeagueDatesDto {
  @ApiProperty({ type: String, nullable: true, example: '2026-03-25' })
  openingDay: string | null = null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'ISO datetime with time zone',
    example: '2026-08-03T18:00:00-04:00',
  })
  tradeDeadline: string | null = null;

  @ApiProperty({ type: String, nullable: true, example: '2026-09-28' })
  postseasonStart: string | null = null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'null until the World Series ends',
    example: '2026-10-28',
  })
  worldSeriesEnd: string | null = null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      "The end of the most recent World Series already played: this season's once it's over, else last season's (so it carries through the preseason, when worldSeriesEnd is still null). The off-season began the day after.",
    example: '2026-10-28',
  })
  lastWorldSeriesEnd: string | null = null;
}

export class LockoutDto {
  @ApiProperty() active: boolean = false;
  @ApiProperty({ type: String, nullable: true, example: '2026-12-02' })
  since: string | null = null;
  @ApiProperty({ type: String, nullable: true })
  endedAt: string | null = null;
}

export const CALENDAR_STATUSES = ['postponed', 'canceled'] as const;
export type CalendarStatus = (typeof CALENDAR_STATUSES)[number];

/**
 * One league date (PROMPT_api_offseason.md §6). The Transactions ledgers
 * draw only `showInLedger` entries; Home's Key dates card shows them all.
 */
export class LeagueCalendarEventDto {
  @ApiProperty({ example: 'non-tender-2026' }) id: string = '';
  @ApiProperty({ example: '2026-11-20' }) date: string = '';
  @ApiProperty({ example: 'Non-tender deadline · Nov 20' }) label: string = '';
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'one line, ≤ 90 characters',
  })
  note: string | null = null;
  @ApiProperty({
    enum: CALENDAR_STATUSES,
    enumName: 'CalendarStatus',
    nullable: true,
  })
  status: CalendarStatus | null = null;
  @ApiProperty({ description: 'e.g. pitchers & catchers (varies by club)' })
  approximate: boolean = false;
  @ApiProperty({
    description:
      'true for the markers the Transactions ledgers draw (the dates that existed before the Key dates card)',
  })
  showInLedger: boolean = true;
}

/** PUT /league/calendar/:id body. */
export class UpsertCalendarEntryDto {
  @ApiProperty({ example: '2026-12-09' }) @Matches(YMD) date!: string;

  @ApiProperty({ example: 'Rule 5 Draft' })
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  label!: string;

  @ApiProperty({ type: String, nullable: true, required: false, maxLength: 90 })
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsString()
  @MaxLength(90)
  note?: string | null;

  @ApiProperty({
    enum: CALENDAR_STATUSES,
    enumName: 'CalendarStatus',
    nullable: true,
    required: false,
  })
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsIn(CALENDAR_STATUSES)
  status?: CalendarStatus | null;

  @ApiProperty({ required: false })
  @IsOptional()
  @IsBoolean()
  approximate?: boolean;

  @ApiProperty({ required: false, description: 'default false' })
  @IsOptional()
  @IsBoolean()
  showInLedger?: boolean;
}

export class LeagueStatusDto {
  @ApiProperty({ example: 2026 }) season: number = 0;

  @ApiProperty({ enum: LEAGUE_PHASES, enumName: 'LeaguePhase' })
  phase: LeaguePhase = 'offseason';

  @ApiProperty({ type: LeagueDatesDto }) dates: LeagueDatesDto =
    new LeagueDatesDto();

  @ApiProperty({
    description: 'true from 14 days before to 3 days after tradeDeadline',
  })
  tradeDeadlineWindow: boolean = false;

  @ApiProperty({ type: LockoutDto }) lockout: LockoutDto = new LockoutDto();

  @ApiProperty({ type: [LeagueCalendarEventDto] })
  calendar: LeagueCalendarEventDto[] = [];
}

/** PUT /league/lockout body. */
export class UpdateLockoutDto {
  @ApiProperty() @IsBoolean() active!: boolean;

  @ApiProperty({ type: String, nullable: true, required: false })
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @Matches(YMD)
  since?: string | null;

  @ApiProperty({ type: String, nullable: true, required: false })
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @Matches(YMD)
  endedAt?: string | null;
}
