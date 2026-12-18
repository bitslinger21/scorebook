/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import { Module, OnModuleInit } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BullModule } from '@nestjs/bullmq';
import { Transaction } from '../persistence/entities/transaction.entity';
import { AppSetting } from '../persistence/entities/app-setting.entity';
import { PlayerTransactionsSync } from '../persistence/entities/player-transactions-sync.entity';
import { PlayerTransactionsService } from './player-transactions.service';
import { AvailabilityService } from './availability.service';
import { FollowAlertsGateway } from './follow-alerts.gateway';
import { LeagueModule } from '../league/league.module';
import { TransactionsController } from './transactions.controller';
import { TransactionsService } from './transactions.service';
import { TransactionsSource } from './transactions.source';
import { TransactionsIngestService } from './transactions-ingest.service';
import {
  TRANSACTIONS_QUEUE,
  TransactionsIngestProcessor,
  TransactionsIngestScheduler,
} from './transactions-ingest.jobs';

/** The endpoints (§4). */
@Module({
  imports: [
    TypeOrmModule.forFeature([Transaction, PlayerTransactionsSync]),
    LeagueModule,
  ],
  controllers: [TransactionsController],
  providers: [
    TransactionsService,
    PlayerTransactionsService,
    AvailabilityService,
    TransactionsSource,
  ],
  exports: [
    TransactionsService,
    PlayerTransactionsService,
    AvailabilityService,
  ],
})
export class TransactionsModule {}

/** Ingest + schedule (§2); runtime only (not loaded for spec generation). */
@Module({
  imports: [
    TypeOrmModule.forFeature([Transaction, AppSetting]),
    BullModule.registerQueue({ name: TRANSACTIONS_QUEUE }),
    LeagueModule,
    TransactionsModule,
  ],
  providers: [
    TransactionsSource,
    TransactionsIngestService,
    TransactionsIngestScheduler,
    TransactionsIngestProcessor,
    FollowAlertsGateway,
  ],
})
export class TransactionsIngestModule implements OnModuleInit {
  constructor(
    private readonly ingest: TransactionsIngestService,
    private readonly endpoints: TransactionsService,
    private readonly players: PlayerTransactionsService,
    private readonly availability: AvailabilityService,
    private readonly alerts: FollowAlertsGateway,
  ) {}

  onModuleInit(): void {
    this.ingest.onNew = (rows) => void this.alerts.publish(rows);
    this.ingest.onWrite = () => {
      this.endpoints.invalidate();
      this.players.invalidate();
      this.availability.invalidate();
    };
  }
}
