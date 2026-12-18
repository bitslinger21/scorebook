/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import { Module } from '@nestjs/common';
import { TeamsMetaService } from './teams-meta.service';
import { TeamsRosterService } from './teams-roster.service';
import { TeamsRecentFormService } from './teams-recent-form.service';
import { TeamsBullpenService } from './teams-bullpen.service';
import { TeamsRosterCountsService } from './teams-roster-counts.service';
import {
  TeamRosterCountsController,
  TeamsController,
} from './teams.controller';
import { BoxScoreModule } from '../boxscore/boxscore.module';
import { MlbModule } from '../providers/mlb/mlb.module';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppSetting } from '../persistence/entities/app-setting.entity';
import { Transaction } from '../persistence/entities/transaction.entity';
import { LeagueModule } from '../league/league.module';
import { CampService } from './camp.service';
import { CampController } from './camp.controller';

@Module({
  imports: [
    BoxScoreModule,
    MlbModule,
    TypeOrmModule.forFeature([AppSetting, Transaction]),
    LeagueModule,
  ],
  controllers: [TeamsController, TeamRosterCountsController, CampController],
  providers: [
    TeamsMetaService,
    TeamsRosterService,
    TeamsRecentFormService,
    TeamsBullpenService,
    TeamsRosterCountsService,
    CampService,
  ],
  exports: [TeamsMetaService],
})
export class TeamsMetaModule {}
