/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import {
  Controller,
  Get,
  NotFoundException,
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
} from '@nestjs/swagger';
import { TransactionsService } from './transactions.service';
import { PlayerTransactionsService } from './player-transactions.service';
import { AvailabilityService } from './availability.service';
import {
  InjuredListDto,
  PlayerStatusDto,
  PlayerTransactionsDto,
  PlayerStatusEventDto,
  TransactionListDto,
  TransactionsNewEventDto,
  TransactionsSinceDto,
  UnavailableCountDto,
} from './dtos/transaction.dto';

// GET /transactions, /team/:teamId/transactions, /team/:teamId/injured-list
// (PROMPT_api_transactions.md §4), /player/:mlbId/transactions
// (PROMPT_api_player_moves.md §4). The older GET /teams/:teamId/transactions
// was retired Dec 13, 2026; the team page hero's counts come from
// GET /team/:teamId/roster-counts (TeamRosterCountsController).

const TYPES_DOC =
  'Comma-separated: trade, signing, roster, updown, injury, assignment, draft';

@ApiTags('Transactions')
// The socket payloads, so the client package carries their types.
@ApiExtraModels(TransactionsNewEventDto, PlayerStatusEventDto)
@Controller()
export class TransactionsController {
  constructor(
    private readonly svc: TransactionsService,
    private readonly players: PlayerTransactionsService,
    private readonly availability: AvailabilityService,
  ) {}

  @Get('transactions')
  @ApiOperation({
    summary:
      'League-wide transactions, newest first. Defaults: mlbOnly=true, every type except injury, limit 50 (max 200).',
  })
  @ApiQuery({ name: 'from', required: false, description: 'YYYY-MM-DD' })
  @ApiQuery({ name: 'to', required: false, description: 'YYYY-MM-DD' })
  @ApiQuery({ name: 'types', required: false, description: TYPES_DOC })
  @ApiQuery({ name: 'mlbOnly', required: false, type: Boolean })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'cursor', required: false })
  @ApiOkResponse({ type: TransactionListDto })
  getLeague(
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('types') types?: string,
    @Query('mlbOnly') mlbOnly?: string,
    @Query('limit') limit?: string,
    @Query('cursor') cursor?: string,
  ): Promise<TransactionListDto> {
    return this.svc.listLeague({ from, to, types, mlbOnly, limit, cursor });
  }

  @Get('transactions/since')
  @ApiOperation({
    summary:
      'Catch-up for follow alerts after being offline: the moves the `transactions:new` socket event carries (major-league-relevant moves, injuries and away-list moves), stored or updated since `at` (at most 7 days back), newest first. The live events are `transactions:new` ({ items, at }) and `player:status` ({ mlbId, status, at }) on /realtime.',
  })
  @ApiQuery({ name: 'at', required: true, description: 'ISO datetime' })
  @ApiOkResponse({ type: TransactionsSinceDto })
  getSince(@Query('at') at?: string): Promise<TransactionsSinceDto> {
    return this.svc.since(at);
  }

  @Get('team/:teamId/transactions')
  @ApiOperation({
    summary:
      "One club's moves at every level, injury moves included, with direction relative to the club.",
  })
  @ApiQuery({ name: 'season', required: false, type: Number })
  @ApiQuery({ name: 'types', required: false, description: TYPES_DOC })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'cursor', required: false })
  @ApiOkResponse({ type: TransactionListDto })
  getTeam(
    @Param('teamId', ParseIntPipe) teamId: number,
    @Query('season') season?: string,
    @Query('types') types?: string,
    @Query('limit') limit?: string,
    @Query('cursor') cursor?: string,
  ): Promise<TransactionListDto> {
    return this.svc.listTeam(teamId, { season, types, limit, cursor });
  }

  @Get('team/:teamId/injured-list')
  @ApiOperation({
    summary:
      "Why a club's players are off the active roster: injured lists (60-day, 15-day, 10-day, 7-day) then the paternity, bereavement and restricted lists, oldest first within each. Each entry has `list` and `eligibleOn` (the earliest return date, not an expected one). Cached 60 s in season, 5 min otherwise.",
  })
  @ApiOkResponse({ type: InjuredListDto })
  getInjuredList(
    @Param('teamId', ParseIntPipe) teamId: number,
  ): Promise<InjuredListDto> {
    return this.availability.teamList(teamId);
  }

  @Get('team/:teamId/injured-list/count')
  @ApiOperation({
    summary:
      "How many of the club's players are on an injured list (il) and on an away list (away), for a pill.",
  })
  @ApiOkResponse({ type: UnavailableCountDto })
  getInjuredListCount(
    @Param('teamId', ParseIntPipe) teamId: number,
  ): Promise<UnavailableCountDto> {
    return this.availability.teamCount(teamId);
  }

  @Get('player/:mlbId/status')
  @ApiOperation({
    summary:
      'Where the player is now: active, unavailable (with the list), in the minors (level, team, since, how) or unaffiliated.',
  })
  @ApiOkResponse({ type: PlayerStatusDto })
  async getPlayerStatus(
    @Param('mlbId', ParseIntPipe) mlbId: number,
  ): Promise<PlayerStatusDto> {
    const s = (await this.availability.statuses([mlbId]))[mlbId];
    if (s == null) throw new NotFoundException(`No MLB player ${mlbId}`);
    return s;
  }

  @Get('player/:mlbId/transactions')
  @ApiOperation({
    summary:
      "A player's whole career of moves, newest first, no pagination. Defaults: every type except injury, scope=all. The first request for a player fetches his career from MLB (about 1–2 s); 503 if that fails, 404 for an id MLB doesn't know.",
  })
  @ApiQuery({ name: 'types', required: false, description: TYPES_DOC })
  @ApiQuery({ name: 'scope', required: false, enum: ['all', 'mlb'] })
  @ApiOkResponse({ type: PlayerTransactionsDto })
  getPlayer(
    @Param('mlbId', ParseIntPipe) mlbId: number,
    @Query('types') types?: string,
    @Query('scope') scope?: string,
  ): Promise<PlayerTransactionsDto> {
    return this.players.list(mlbId, { types, scope });
  }
}
