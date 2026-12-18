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
  ArrayMinSize,
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';

// GET /api/team/:teamId/camp and its admin bodies (PROMPT_api_spring.md).

const YMD = /^\d{4}-\d{2}-\d{2}$/;

export class CampSiteDto {
  @ApiProperty({ example: 'CACTI Park of the Palm Beaches' }) name: string = '';
  @ApiProperty({ example: 'West Palm Beach, FL' }) city: string = '';
}

export class CampCountsDto {
  @ApiProperty({ description: '40-man players plus invitees' }) inCamp: number =
    0;
  @ApiProperty() invitees: number = 0;
  @ApiProperty({ description: "the 40-man (60-day IL players don't count)" })
  fortyMan: number = 0;
  @ApiProperty({ description: '40 − fortyMan' }) fortyManOpen: number = 0;
}

export class CampPlayerDto {
  @ApiProperty() mlbId: number = 0;
  @ApiProperty() name: string = '';
  @ApiProperty({ example: 'RHP' }) pos: string = '';
  @ApiProperty({ type: String, nullable: true }) number: string | null = null;
  @ApiProperty({ description: 'non-roster invitee' }) invitee: boolean = false;
  @ApiProperty({
    type: Number,
    nullable: true,
    description: "always null: MLB's Stats API has no prospect rankings",
  })
  prospectRank: number | null = null;
}

export class CampGroupDto {
  @ApiProperty({ enum: ['P', 'C', 'IF', 'OF'], enumName: 'CampGroupKey' })
  key: 'P' | 'C' | 'IF' | 'OF' = 'P';
  @ApiProperty({ example: 'Pitchers' }) label: string = '';
  @ApiProperty({
    type: [CampPlayerDto],
    description: '40-man first (by number), then invitees (by name)',
  })
  players: CampPlayerDto[] = [];
}

export class CampDateDto {
  @ApiProperty({ example: '2027-02-19' }) date: string = '';
  @ApiProperty({ example: 'First spring game' }) label: string = '';
  @ApiProperty({ description: 'editorial report dates' }) approximate: boolean =
    false;
}

export class CampFirstGameDto {
  @ApiProperty({ example: '2027-02-19' }) date: string = '';
  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      "MLB team id; null for a club outside MLB's list (e.g. a college)",
  })
  opponentId: number | null = null;
  @ApiProperty({ example: 'Washington Nationals' }) opponentName: string = '';
  @ApiProperty({ description: 'true when this club is the home team' })
  home: boolean = false;
}

export class BattleCandidateDto {
  @ApiProperty({ type: Number, nullable: true, required: false })
  @IsOptional()
  @IsInt()
  mlbId?: number | null;

  @ApiProperty() @IsString() @MinLength(1) @MaxLength(80) name!: string;
}

export class CampBattleDto {
  @ApiProperty({ example: 'fifth-starter' }) id: string = '';
  @ApiProperty({ example: 'Fifth starter' }) title: string = '';
  @ApiProperty({ type: [BattleCandidateDto] })
  candidates: BattleCandidateDto[] = [];
}

export class CampDto {
  @ApiProperty({ example: 2027 }) season: number = 0;
  @ApiProperty({ type: CampSiteDto, nullable: true }) site: CampSiteDto | null =
    null;
  @ApiProperty({ type: CampCountsDto }) counts: CampCountsDto =
    new CampCountsDto();
  @ApiProperty({ type: [CampGroupDto] }) groups: CampGroupDto[] = [];
  @ApiProperty({
    type: [CampDateDto],
    description:
      'report dates (editorial, approximate), first and last spring game, Opening Day; oldest first',
  })
  dates: CampDateDto[] = [];
  @ApiProperty({ type: [CampBattleDto] }) battles: CampBattleDto[] = [];
  @ApiProperty({
    type: CampFirstGameDto,
    nullable: true,
    description: 'the first spring game; null until the spring schedule is out',
  })
  firstGame: CampFirstGameDto | null = null;
}

/** PUT /team/:teamId/camp/battles/:id */
export class UpsertBattleDto {
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(80) title!: string;

  @ApiProperty({ type: [BattleCandidateDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(4)
  @ValidateNested({ each: true })
  @Type(() => BattleCandidateDto)
  candidates!: BattleCandidateDto[];
}

/** PUT /team/:teamId/camp/report-dates */
export class CampReportDatesDto {
  @ApiProperty({ required: false, example: '2027-02-09' })
  @IsOptional()
  @Matches(YMD)
  pitchersCatchers?: string;

  @ApiProperty({ required: false, example: '2027-02-14' })
  @IsOptional()
  @Matches(YMD)
  fullSquad?: string;
}
