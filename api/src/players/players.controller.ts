/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import {
  BadRequestException,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Query,
} from '@nestjs/common';
import {
  ApiExtraModels,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
  getSchemaPath,
} from '@nestjs/swagger';
import {
  AvailabilityService,
  MAX_BATCH,
} from '../transactions/availability.service';
import { PlayerStatusDto } from '../transactions/dtos/transaction.dto';
import { PlayersService } from './players.service';
import { PlayersSearchService } from './players-search.service';
import { BatterOverviewDto } from './dtos/batter-overview.dto';
import { PlayerTeamDto } from './dtos/player-team.dto';
import { PlayerSplitsDto } from './dtos/player-splits.dto';
import { PlayerPitchingDto } from './dtos/player-pitching.dto';
import { PlayerDrilldownDto } from './dtos/player-drilldown.dto';
import { VsPlayerDto } from './dtos/vs-player.dto';
import { PlayerSearchResultDto } from './dtos/player-search-result.dto';

@ApiTags('Players')
@Controller('players')
export class PlayersController {
  constructor(
    private readonly playersService: PlayersService,
    private readonly playersSearchService: PlayersSearchService,
    private readonly availability: AvailabilityService,
  ) {}

  // Must precede ':mlbId' too (PROMPT_api_unavailable.md §3: Home's Following rows).
  @Get('status')
  @ApiOperation({
    summary:
      "Where each player is now (active, on a list, in the minors, unaffiliated), keyed by mlbId; ids MLB doesn't know are left out. At most 50 ids. Cached 60 s in season, 5 min otherwise.",
  })
  @ApiQuery({
    name: 'ids',
    required: true,
    description: 'comma-separated mlbIds (≤ 50)',
  })
  @ApiExtraModels(PlayerStatusDto)
  @ApiOkResponse({
    schema: {
      type: 'object',
      additionalProperties: { $ref: getSchemaPath(PlayerStatusDto) },
    },
  })
  async getStatuses(
    @Query('ids') ids?: string,
  ): Promise<Record<string, PlayerStatusDto>> {
    const parsed = (ids ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s !== '')
      .map(Number);
    if (
      parsed.length === 0 ||
      parsed.some((n) => !Number.isInteger(n) || n <= 0)
    ) {
      throw new BadRequestException('ids must be comma-separated player ids');
    }
    if (parsed.length > MAX_BATCH) {
      throw new BadRequestException(`at most ${MAX_BATCH} ids`);
    }
    return this.availability.statuses([...new Set(parsed)]);
  }

  // Must precede ':mlbId' — otherwise "search" is parsed as an mlbId and 400s.
  @Get('search')
  @ApiQuery({ name: 'q', required: false })
  @ApiQuery({ name: 'season', required: false })
  @ApiOkResponse({ type: [PlayerSearchResultDto] })
  async searchPlayers(
    @Query('q') q?: string,
    @Query('season') season?: string,
  ): Promise<PlayerSearchResultDto[]> {
    const resolvedSeason =
      season != null && season.trim() !== ''
        ? season.trim()
        : String(new Date().getFullYear());
    return this.playersSearchService.search(q ?? '', resolvedSeason);
  }

  @Get(':mlbId')
  @ApiQuery({ name: 'season', required: false })
  async getPlayer(
    @Param('mlbId', ParseIntPipe) mlbId: number,
    @Query('season') season?: string,
  ): Promise<Record<string, unknown>> {
    return await this.playersService.getPlayer(mlbId, season);
  }

  @Get(':mlbId/team')
  @ApiOkResponse({ type: PlayerTeamDto })
  async getPlayerTeam(
    @Param('mlbId', ParseIntPipe) mlbId: number,
  ): Promise<Record<string, unknown>> {
    return await this.playersService.getPlayerTeam(mlbId);
  }

  @Get(':mlbId/overview/batter')
  @ApiQuery({ name: 'range', required: false })
  @ApiOkResponse({ type: BatterOverviewDto })
  async getBatterOverview(
    @Param('mlbId', ParseIntPipe) mlbId: number,
    @Query('range') range?: string,
  ): Promise<BatterOverviewDto> {
    return this.playersService.getBatterOverview(
      mlbId.toString(10),
      range === 'career' ? 'career' : 'season',
    );
  }

  @Get(':mlbId/splits')
  @ApiQuery({ name: 'season', required: false })
  @ApiQuery({ name: 'timeframe', required: false })
  @ApiOkResponse({ type: PlayerSplitsDto })
  async getPlayerSplits(
    @Param('mlbId', ParseIntPipe) mlbId: number,
    @Query('season') season?: string,
    @Query('timeframe') timeframe?: string,
  ): Promise<PlayerSplitsDto> {
    const resolvedSeason =
      season != null && season.trim() !== ''
        ? season.trim()
        : String(new Date().getFullYear());
    const resolvedTimeframe: 'season' | 'career' =
      timeframe === 'career' ? 'career' : 'season';
    return this.playersService.getPlayerSplits(
      mlbId.toString(10),
      resolvedSeason,
      resolvedTimeframe,
    );
  }

  @Get(':mlbId/drilldown')
  @ApiQuery({ name: 'season', required: false })
  @ApiOkResponse({ type: PlayerDrilldownDto })
  async getPlayerDrilldown(
    @Param('mlbId', ParseIntPipe) mlbId: number,
    @Query('season') season?: string,
  ): Promise<PlayerDrilldownDto> {
    const resolvedSeason =
      season != null && season.trim() !== ''
        ? season.trim()
        : String(new Date().getFullYear());
    return this.playersService.getPlayerDrilldown(
      mlbId.toString(10),
      resolvedSeason,
    );
  }

  @Get(':mlbId/pitching')
  @ApiQuery({ name: 'season', required: false })
  @ApiOkResponse({ type: PlayerPitchingDto })
  async getPlayerPitching(
    @Param('mlbId', ParseIntPipe) mlbId: number,
    @Query('season') season?: string,
  ): Promise<PlayerPitchingDto> {
    const resolvedSeason =
      season != null && season.trim() !== ''
        ? season.trim()
        : String(new Date().getFullYear());
    return this.playersService.getPlayerPitching(
      mlbId.toString(10),
      resolvedSeason,
    );
  }

  @Get(':batterId/vs/:pitcherId')
  @ApiOkResponse({ type: VsPlayerDto })
  async getVsPlayer(
    @Param('batterId', ParseIntPipe) batterId: number,
    @Param('pitcherId', ParseIntPipe) pitcherId: number,
  ): Promise<VsPlayerDto> {
    return this.playersService.getVsPlayer(batterId, pitcherId);
  }
}
