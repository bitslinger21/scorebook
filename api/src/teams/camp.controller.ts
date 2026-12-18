/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  Param,
  ParseIntPipe,
  Put,
  Query,
} from '@nestjs/common';
import {
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { assertAdmin } from '../league/offseason.controller';
import { CampService } from './camp.service';
import {
  CampBattleDto,
  CampDto,
  CampReportDatesDto,
  UpsertBattleDto,
} from './dtos/team-camp.dto';

const BATTLE_ID = /^[a-z0-9][a-z0-9-]{0,47}$/;
const ADMIN_HEADER = { name: 'x-admin-key', required: true } as const;

// GET /api/team/:teamId/camp and its editorial endpoints (PROMPT_api_spring.md).
@ApiTags('Teams')
@Controller('team')
export class CampController {
  constructor(private readonly camp: CampService) {}

  @Get(':teamId/camp')
  @ApiOperation({
    summary:
      "A club's spring training camp: the 40-man and non-roster invitees by position, counts, spring site, key dates and editorial roster battles. Available from Jan 1 (or the club's first invitee) through Opening Day, 404 otherwise. Cached 1 h.",
  })
  @ApiQuery({
    name: 'season',
    required: false,
    description: 'default: the coming spring',
  })
  @ApiOkResponse({ type: CampDto })
  get(
    @Param('teamId', ParseIntPipe) teamId: number,
    @Query('season') season?: string,
  ): Promise<CampDto> {
    return this.camp.get(teamId, season);
  }

  @Put(':teamId/camp/battles/:id')
  @ApiOperation({
    summary:
      'Admin: add or replace a roster battle (≤ 4 per club, ≤ 4 candidates).',
  })
  @ApiHeader(ADMIN_HEADER)
  @ApiQuery({ name: 'season', required: false })
  @ApiOkResponse({ type: [CampBattleDto] })
  upsertBattle(
    @Headers('x-admin-key') key: string | undefined,
    @Param('teamId', ParseIntPipe) teamId: number,
    @Param('id') id: string,
    @Body() body: UpsertBattleDto,
    @Query('season') season?: string,
  ): Promise<CampBattleDto[]> {
    assertAdmin(key);
    if (!BATTLE_ID.test(id))
      throw new BadRequestException('id: lowercase letters, digits and dashes');
    return this.camp.upsertBattle(teamId, id, body, season);
  }

  @Delete(':teamId/camp/battles/:id')
  @ApiOperation({ summary: 'Admin: remove a roster battle.' })
  @ApiHeader(ADMIN_HEADER)
  @ApiQuery({ name: 'season', required: false })
  @ApiOkResponse({ type: [CampBattleDto] })
  deleteBattle(
    @Headers('x-admin-key') key: string | undefined,
    @Param('teamId', ParseIntPipe) teamId: number,
    @Param('id') id: string,
    @Query('season') season?: string,
  ): Promise<CampBattleDto[]> {
    assertAdmin(key);
    return this.camp.deleteBattle(teamId, id, season);
  }

  @Put(':teamId/camp/report-dates')
  @ApiOperation({
    summary: 'Admin: set the report dates (shown as approximate).',
  })
  @ApiHeader(ADMIN_HEADER)
  @ApiQuery({ name: 'season', required: false })
  @ApiOkResponse({ type: CampReportDatesDto })
  setReportDates(
    @Headers('x-admin-key') key: string | undefined,
    @Param('teamId', ParseIntPipe) teamId: number,
    @Body() body: CampReportDatesDto,
    @Query('season') season?: string,
  ): Promise<CampReportDatesDto> {
    assertAdmin(key);
    return this.camp.setReportDates(teamId, body, season);
  }
}
