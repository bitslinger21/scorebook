/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import { Controller, Get, Logger, Param, Query } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Game } from '../persistence/entities/game.entity';
import { GamesService } from './games.service';
import { MlbApiService } from '../providers/mlb/mlb.service';
import { GameDto } from './dtos/game.dto';
import { SeasonGameDto } from './dtos/season-game.dto';
// import { ApiInternalServerErrorResponse, ApiNotFoundResponse, ApiOkResponse } from '@nestjs/swagger/dist/decorators/api-response.decorator';
import {
  ApiInternalServerErrorResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { GameViewDto } from './dtos/game-view.dto';
import { SeriesDto } from './dtos/series.dto';
import { GameLineupsDto } from './dtos/game-lineups.dto';
import { GameLineupsService } from './game-lineups.service';
import { LiveStripDto } from './dtos/live-strip.dto';
import { situationText, type LinescoreLike } from './situation';
import { TeamsMetaService } from '../teams/teams-meta.service';

const toYmd = (d: Date): string => {
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  return `${d.getUTCFullYear()}-${mm}-${dd}`;
};

@ApiTags('games')
@Controller('games')
export class GamesController {
  logger = new Logger('GamesController');
  constructor(
    private readonly gamesService: GamesService,
    private readonly mlbService: MlbApiService,
    private readonly teamsMeta: TeamsMetaService,
    private readonly lineups: GameLineupsService,
  ) {}

  @Get('today')
  @ApiOperation({ summary: 'List games for today' })
  @ApiOkResponse({ type: GameDto, isArray: true })
  @ApiInternalServerErrorResponse()
  async today(): Promise<GameDto[]> {
    const ymd: string = toYmd(new Date());
    const rows = await this.mlbService.getScheduleByDate(ymd);
    return rows;
  }

  @Get(':gameId/live-strip')
  @ApiOperation({
    summary:
      'Live state for the strip above an on-top clip player: score, half-inning and the ' +
      'outs/runners situation. Read from the live feed (cached ~20s).',
  })
  @ApiOkResponse({ type: LiveStripDto })
  @ApiNotFoundResponse()
  async liveStrip(@Param('gameId') gameId: string): Promise<LiveStripDto> {
    const feed = (await this.mlbService.getLiveFeedCached(gameId)) as {
      gameData?: {
        status?: { abstractGameState?: string };
        teams?: {
          away?: { abbreviation?: string };
          home?: { abbreviation?: string };
        };
      };
      liveData?: {
        linescore?: LinescoreLike & {
          isTopInning?: boolean;
          teams?: { away?: { runs?: number }; home?: { runs?: number } };
        };
      };
    };
    const st = feed.gameData?.status?.abstractGameState;
    const state =
      st === 'Final' ? 'final' : st === 'Live' ? 'live' : 'scheduled';
    const ls = feed.liveData?.linescore ?? {};
    return {
      gameId,
      state,
      away: {
        abbr: feed.gameData?.teams?.away?.abbreviation ?? '',
        runs: ls.teams?.away?.runs ?? 0,
      },
      home: {
        abbr: feed.gameData?.teams?.home?.abbreviation ?? '',
        runs: ls.teams?.home?.runs ?? 0,
      },
      inning: ls.currentInning ?? null,
      half:
        ls.currentInning == null
          ? null
          : ls.isTopInning === false
            ? 'bottom'
            : 'top',
      situation: state === 'live' ? situationText(ls) : null,
    };
  }

  @Get('id/:id')
  @ApiOperation({ summary: 'List games by internal ID' })
  @ApiOkResponse({ type: GameDto })
  @ApiNotFoundResponse()
  async findByMyId(@Param('id') myId: string) {
    return this.gamesService.findByInternalId(myId);
  }

  @Get('providerId/:providerGameId')
  @ApiOkResponse({ type: GameViewDto })
  @ApiOperation({ summary: 'List games by provider ID' })
  @ApiNotFoundResponse()
  async findByProviderId(@Param('providerGameId') providerGameId: string) {
    const dto: GameDto =
      await this.gamesService.findByProviderId(providerGameId);
    return {
      ...dto,
      homeTeamMeta: dto.homeAbbr
        ? this.teamsMeta.getByAbbr(dto.homeAbbr)
        : null,
      awayTeamMeta: dto.awayAbbr
        ? this.teamsMeta.getByAbbr(dto.awayAbbr)
        : null,
    };
  }

  @Get('series/:providerGameId')
  @ApiOkResponse({ type: SeriesDto })
  @ApiOperation({
    summary: 'Season series between the two teams in a given game',
  })
  @ApiNotFoundResponse()
  async getSeries(
    @Param('providerGameId') providerGameId: string,
  ): Promise<SeriesDto> {
    return this.gamesService.getSeries(providerGameId);
  }

  @Get('lineups/:providerGameId')
  @ApiOkResponse({ type: GameLineupsDto })
  @ApiOperation({
    summary:
      "Both lineups before first pitch: MLB's official lineup once posted, else a projection (the club's last lineup vs a starter of the same hand as today's opposing probable)",
  })
  async getLineups(
    @Param('providerGameId') providerGameId: string,
  ): Promise<GameLineupsDto> {
    return this.lineups.getLineups(providerGameId);
  }

  @Get('season')
  @ApiQuery({ name: 'season', required: false })
  @ApiQuery({
    name: 'postseason',
    required: false,
    description:
      "true = the team's postseason games too, in date order (for last-N windows)",
  })
  @ApiOkResponse({ type: SeasonGameDto, isArray: true })
  @ApiOperation({
    summary:
      'Full regular-season schedule for a team (plus its postseason games with postseason=true)',
  })
  async seasonSchedule(
    @Query('teamId') teamId: string,
    @Query('season') season?: string,
    @Query('postseason') postseason?: string,
  ): Promise<SeasonGameDto[]> {
    const teamIdNum = parseInt(teamId, 10);
    if (isNaN(teamIdNum)) return [];
    const seasonStr = season ?? String(new Date().getFullYear());
    return postseason === 'true'
      ? this.mlbService.getTeamGamesWithPostseason(teamIdNum, seasonStr)
      : this.mlbService.getSeasonScheduleForTeam(teamIdNum, seasonStr);
  }

  @Get('upcoming')
  @ApiQuery({ name: 'count', required: false })
  @ApiOkResponse({ type: GameDto, isArray: true })
  @ApiOperation({
    summary: 'Next N scheduled regular-season games for a team (Upcoming tab)',
  })
  async upcoming(
    @Query('teamId') teamId: string,
    @Query('count') count?: string,
  ): Promise<GameDto[]> {
    const teamIdNum = parseInt(teamId, 10);
    if (isNaN(teamIdNum)) return [];
    const countNum = count != null ? Math.min(parseInt(count, 10) || 3, 10) : 3;
    return this.mlbService.getUpcomingForTeam(teamIdNum, countNum);
  }

  @Get()
  @ApiQuery({ name: 'date', required: false })
  @ApiOkResponse({ type: GameViewDto, isArray: true })
  @ApiOperation({ summary: 'List games for specific date' })
  @ApiInternalServerErrorResponse()
  async listByDate(@Query('date') date?: string): Promise<GameViewDto[]> {
    const ymd = date || toYmd(new Date());
    this.logger.debug(`Fetching games for date: ${ymd}`);
    const rows = await this.gamesService.listByDate(ymd);
    return rows.map((row) => ({
      ...row,
      homeTeamMeta: row.homeAbbr
        ? this.teamsMeta.getByAbbr(row.homeAbbr)
        : null,
      awayTeamMeta: row.awayAbbr
        ? this.teamsMeta.getByAbbr(row.awayAbbr)
        : null,
    })) as GameViewDto[];
  }
}
