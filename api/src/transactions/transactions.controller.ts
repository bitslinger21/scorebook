import { Controller, Get, Param, ParseIntPipe, Query } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { TransactionsService } from './transactions.service';
import { PlayerTransactionsService } from './player-transactions.service';
import {
  InjuredListDto,
  PlayerTransactionsDto,
  TransactionListDto,
} from './dtos/transaction.dto';

// GET /transactions, /team/:teamId/transactions, /team/:teamId/injured-list
// (PROMPT_api_transactions.md §4), /player/:mlbId/transactions
// (PROMPT_api_player_moves.md §4). The older GET /teams/:teamId/transactions
// was retired Dec 13, 2026; the team page hero's counts come from
// GET /team/:teamId/roster-counts (TeamRosterCountsController).

const TYPES_DOC =
  'Comma-separated: trade, signing, roster, updown, injury, assignment, draft';

@ApiTags('Transactions')
@Controller()
export class TransactionsController {
  constructor(
    private readonly svc: TransactionsService,
    private readonly players: PlayerTransactionsService,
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
      "One club's current injured list, ordered 60-day, 15-day, 10-day, 7-day, day-to-day.",
  })
  @ApiOkResponse({ type: InjuredListDto })
  getInjuredList(
    @Param('teamId', ParseIntPipe) teamId: number,
  ): Promise<InjuredListDto> {
    return this.svc.injuredList(teamId);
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
