/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import { Controller, Get, Param, ParseIntPipe, Query } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { TeamsRosterService, RosterPlayerDto } from './teams-roster.service';
import { TeamsRecentFormService } from './teams-recent-form.service';
import { TeamsBullpenService } from './teams-bullpen.service';
import { TeamsRosterCountsService } from './teams-roster-counts.service';
import { TeamRecentFormDto } from './dtos/team-recent-form.dto';
import { TeamBullpenDto } from './dtos/team-bullpen.dto';
import { TeamRosterCountsDto } from './dtos/team-roster-counts.dto';

@ApiTags('Teams')
@Controller('teams')
export class TeamsController {
  constructor(
    private readonly rosterService: TeamsRosterService,
    private readonly recentFormService: TeamsRecentFormService,
    private readonly bullpenService: TeamsBullpenService,
  ) {}

  @Get(':teamId/roster')
  @ApiQuery({ name: 'season', required: false })
  @ApiOkResponse({ type: [Object] })
  async getRoster(
    @Param('teamId', ParseIntPipe) teamId: number,
    @Query('season') season?: string,
  ): Promise<RosterPlayerDto[]> {
    const resolvedSeason =
      season != null && season.trim() !== ''
        ? season.trim()
        : String(new Date().getFullYear());
    return this.rosterService.getRoster(teamId, resolvedSeason);
  }

  @Get(':teamId/recent-form')
  @ApiQuery({ name: 'count', required: false })
  @ApiOkResponse({ type: TeamRecentFormDto })
  async getRecentForm(
    @Param('teamId', ParseIntPipe) teamId: number,
    @Query('count') count?: string,
  ): Promise<TeamRecentFormDto> {
    const n = count != null ? parseInt(count, 10) : 10;
    const resolvedCount = Number.isFinite(n)
      ? Math.max(1, Math.min(n, 20))
      : 10;
    return this.recentFormService.getRecentForm(teamId, resolvedCount);
  }

  @Get(':teamId/bullpen')
  @ApiOkResponse({ type: TeamBullpenDto })
  async getBullpen(
    @Param('teamId', ParseIntPipe) teamId: number,
  ): Promise<TeamBullpenDto> {
    return this.bullpenService.getBullpenStatus(teamId);
  }
}

// GET /api/team/:teamId/roster-counts — the newer /team/ family (with the
// transactions endpoints); replaces the hero block of the retired
// GET /api/teams/:teamId/transactions.
@ApiTags('Teams')
@Controller('team')
export class TeamRosterCountsController {
  constructor(private readonly counts: TeamsRosterCountsService) {}

  @Get(':teamId/roster-counts')
  @ApiOperation({
    summary:
      "MLB's active and 40-man counts for one club. active is null when MLB has no separate active roster (World Series → spring). Cached 5 min.",
  })
  @ApiOkResponse({ type: TeamRosterCountsDto })
  getRosterCounts(
    @Param('teamId', ParseIntPipe) teamId: number,
  ): Promise<TeamRosterCountsDto> {
    return this.counts.getCounts(teamId);
  }
}
