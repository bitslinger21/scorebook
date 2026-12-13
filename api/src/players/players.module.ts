import { Module } from '@nestjs/common';
import { PlayersController } from './players.controller';
import { PlayersService } from './players.service';
import { PlayersSearchService } from './players-search.service';
import { MlbModule } from '../providers/mlb/mlb.module';
import { TransactionsModule } from '../transactions/transactions.module';

@Module({
  imports: [MlbModule, TransactionsModule],
  controllers: [PlayersController],
  providers: [PlayersService, PlayersSearchService],
  exports: [PlayersSearchService, PlayersService],
})
export class PlayersModule {}
