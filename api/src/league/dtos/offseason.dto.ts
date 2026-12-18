/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsISO8601,
  IsNumber,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { LEAGUE_PHASES, type LeaguePhase } from './league-status.dto';

// GET /api/league/offseason and its admin bodies (PROMPT_api_offseason.md).

export const OFFSEASON_AWARDS = [
  'mvp',
  'cyYoung',
  'rookie',
  'reliever',
  'manager',
] as const;
export type OffseasonAward = (typeof OFFSEASON_AWARDS)[number];

export const SPRING_KEYS = [
  'pitchersCatchers',
  'springGames',
  'openingNight',
  'openingDay',
] as const;
export type SpringKey = (typeof SPRING_KEYS)[number];

const YMD = /^\d{4}-\d{2}-\d{2}$/;

export class AwardWinnerDto {
  @ApiProperty({ example: 'Yordan Alvarez' }) name: string = '';
  @ApiProperty({
    type: Number,
    nullable: true,
    description: "MLB person id (a manager's too, when MLB has one)",
  })
  mlbId: number | null = null;
  @ApiProperty({ type: Number, nullable: true, description: 'MLB club id' })
  teamId: number | null = null;
}

export class AwardRowDto {
  @ApiProperty({ enum: OFFSEASON_AWARDS, enumName: 'OffseasonAward' })
  award: OffseasonAward = 'mvp';
  @ApiProperty({ example: 'MVP' }) label: string = '';
  @ApiProperty({ type: AwardWinnerDto, nullable: true })
  al: AwardWinnerDto | null = null;
  @ApiProperty({ type: AwardWinnerDto, nullable: true })
  nl: AwardWinnerDto | null = null;
  @ApiProperty({
    type: Boolean,
    nullable: true,
    description:
      "true only when both winners were unanimous. MLB's API has no vote totals, so this is the editorial setting; null when unset.",
  })
  unanimous: boolean | null = null;
}

export class OffseasonAwardsDto {
  @ApiProperty({ description: 'The season just played', example: 2026 })
  season: number = 0;
  @ApiProperty({ type: [AwardRowDto] }) rows: AwardRowDto[] = [];
}

export class HallOfFameWatchDto {
  @ApiProperty({ example: 'Chase Utley' })
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  name!: string;

  @ApiProperty({ example: '59.1% last year · 4th year' })
  @IsString()
  @MaxLength(80)
  note!: string;
}

export class HallOfFameElectedDto {
  @ApiProperty({ example: 'Buster Posey' })
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  name!: string;

  @ApiProperty({ example: 87.4 })
  @IsNumber()
  @Min(0)
  @Max(100)
  percent!: number;
}

/** PUT /league/offseason/hall-of-fame body, and the stored record. */
export class HallOfFameDto {
  @ApiProperty({ example: 2027 })
  @IsInt()
  @Min(1936)
  @Max(3000)
  classYear!: number;

  @ApiProperty({
    description: 'ISO datetime of the announcement',
    example: '2027-01-19T23:00:00Z',
  })
  @IsISO8601({ strict: true })
  resultsAt!: string;

  @ApiProperty({ example: '2027-07-25' })
  @Matches(YMD)
  inductionDate!: string;

  @ApiProperty({ example: 27 }) @IsInt() @Min(0) @Max(100) onBallot!: number;
  @ApiProperty({ example: 14 }) @IsInt() @Min(0) @Max(100) newcomers!: number;

  @ApiProperty({ type: [HallOfFameWatchDto] })
  @IsArray()
  @ArrayMaxSize(6)
  @ValidateNested({ each: true })
  @Type(() => HallOfFameWatchDto)
  watch!: HallOfFameWatchDto[];

  @ApiProperty({
    type: [HallOfFameElectedDto],
    nullable: true,
    description: 'set after the announcement',
  })
  @ValidateIf((_, v) => v !== null)
  @IsArray()
  @ArrayMaxSize(12)
  @ValidateNested({ each: true })
  @Type(() => HallOfFameElectedDto)
  elected!: HallOfFameElectedDto[] | null;
}

export class SpringMilestoneDto {
  @ApiProperty({ example: '2027-02-19' }) date: string = '';
  @ApiProperty({ enum: SPRING_KEYS, enumName: 'SpringMilestoneKey' })
  key: SpringKey = 'springGames';
  @ApiProperty({ example: 'Spring games begin' }) label: string = '';
  @ApiProperty({
    description:
      'true for an editorial, league-wide estimate (pitchers & catchers)',
  })
  approximate: boolean = false;
}

export class OffseasonSpringDto {
  @ApiProperty({ example: 2027 }) season: number = 0;
  @ApiProperty({ type: [SpringMilestoneDto] })
  milestones: SpringMilestoneDto[] = [];
}

export class LaborUpdateDto {
  @ApiProperty({ example: 'a1b2c3d4' }) id: string = '';
  @ApiProperty({ example: '2026-12-10' }) date: string = '';
  @ApiProperty({ example: 'First bargaining session since the lockout began' })
  text: string = '';
  @ApiProperty({ type: String, nullable: true })
  sourceUrl: string | null = null;
}

export class OffseasonLaborDto {
  @ApiProperty({
    type: String,
    nullable: true,
    description: 'lockout.since while a lockout is active, else null',
  })
  since: string | null = null;
  @ApiProperty({
    type: [LaborUpdateDto],
    description: 'newest first, at most 5',
  })
  updates: LaborUpdateDto[] = [];
  @ApiProperty({
    description: 'Length of the 2021–22 lockout, for context',
    example: 99,
  })
  previousLockoutDays: number = 99;
}

export class OffseasonDto {
  @ApiProperty({ enum: LEAGUE_PHASES, enumName: 'LeaguePhase' })
  phase: LeaguePhase = 'offseason';
  @ApiProperty({
    type: OffseasonAwardsDto,
    nullable: true,
    description: 'null until the first winner is announced',
  })
  awards: OffseasonAwardsDto | null = null;
  @ApiProperty({ type: HallOfFameDto, nullable: true })
  hallOfFame: HallOfFameDto | null = null;
  @ApiProperty({
    type: OffseasonSpringDto,
    nullable: true,
    description:
      'the next spring; null during the regular season and postseason',
  })
  spring: OffseasonSpringDto | null = null;
  @ApiProperty({ type: OffseasonLaborDto })
  labor: OffseasonLaborDto = new OffseasonLaborDto();
}

// ── admin bodies ──

export class AddLaborUpdateDto {
  @ApiProperty({ example: '2026-12-10' }) @Matches(YMD) date!: string;

  @ApiProperty({ maxLength: 140 })
  @IsString()
  @MinLength(1)
  @MaxLength(140)
  text!: string;

  @ApiProperty({ type: String, nullable: true, required: false })
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @IsUrl({ require_protocol: true, protocols: ['http', 'https'] })
  @MaxLength(500)
  sourceUrl?: string | null;
}

export class SetDateDto {
  @ApiProperty({ example: '2027-02-09' }) @Matches(YMD) date!: string;
}

export class SetUnanimousDto {
  @ApiProperty() @IsBoolean() value!: boolean;
}
