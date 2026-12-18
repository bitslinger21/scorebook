/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppSetting } from '../persistence/entities/app-setting.entity';
import { LeagueStatusService } from './league-status.service';
import { LeagueController } from './league.controller';
import { LeagueStatusGateway } from './league-status.gateway';
import { OffseasonController } from './offseason.controller';
import { OffseasonService, OffseasonSource } from './offseason.service';

@Module({
  imports: [TypeOrmModule.forFeature([AppSetting])],
  controllers: [LeagueController, OffseasonController],
  providers: [LeagueStatusService, OffseasonService, OffseasonSource],
  exports: [LeagueStatusService],
})
export class LeagueModule {}

/** The socket side; runtime only (not loaded for spec generation). */
@Module({
  imports: [LeagueModule],
  providers: [LeagueStatusGateway],
})
export class LeagueRealtimeModule {}
