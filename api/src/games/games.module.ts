/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import { Module } from '@nestjs/common';
import { GamesService } from './games.service';
import { GameLineupsService } from './game-lineups.service';
import { GamesController } from './games.controller';
import { MlbModule } from '../providers/mlb/mlb.module';
import { PersistenceModule } from '../persistence/persistence.module';
import { TeamsMetaModule } from '../teams/teams-meta.module';

@Module({
  imports: [MlbModule, PersistenceModule, TeamsMetaModule],
  providers: [GamesService, GameLineupsService],
  controllers: [GamesController],
  exports: [GamesService],
})
export class GamesModule {}
