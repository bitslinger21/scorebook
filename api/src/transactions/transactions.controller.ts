import { Controller, Get, Param, ParseIntPipe, Query } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { TransactionsService } from './transactions.service';
import { InjuredListDto, TransactionListDto } from './dtos/transaction.dto';

// GET /transactions, /team/:teamId/transactions, /team/:teamId/injured-list
// (PROMPT_api_transactions.md §4). The older GET /teams/:teamId/transactions
// (TeamsController, a live MLB call) is unchanged.

const TYPES_DOC = 'Comma-separated: trade, signing, roster, updown, injury';

@ApiTags('Transactions')
@Controller()
export class TransactionsController {
  constructor(private readonly svc: TransactionsService) {}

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
}
