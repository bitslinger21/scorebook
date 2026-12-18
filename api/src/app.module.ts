/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import { Module } from '@nestjs/common';
import { InfrastructureModule } from './infrastructure/infrastructure.module';
import { RealtimeModule } from './realtime/realtime.module';
import { PollerModule } from './poller/poller.module';
import { PersistenceModule } from './persistence/persistence.module';
import { AlertsModule } from './alerts/alerts.module';
import { GamesModule } from './games/games.module';
import { TeamsMetaModule } from './teams/teams-meta.module';
import { BoxScoreModule } from './boxscore/boxscore.module';
import { PlayersModule } from './players/players.module';
import { StandingsModule } from './standings/standings.module';
import { LeadersModule } from './leaders/leaders.module';
import { HealthModule } from './health/health.module';
import { StatcastModule } from './statcast/statcast.module';
import { IqModule } from './iq/iq.module';
import { SeasonPulseModule } from './season-pulse/season-pulse.module';
import { HomeModule } from './home/home.module';
import { ClipsModule } from './clips/clips.module';
import { LeagueModule, LeagueRealtimeModule } from './league/league.module';
import {
  TransactionsIngestModule,
  TransactionsModule,
} from './transactions/transactions.module';

const isSpecGen = process.env.SPEC_GEN === '1';

// Modules that define controllers / DTOs for the HTTP API
const apiModules = [
  GamesModule,
  AlertsModule,
  PersistenceModule,
  TeamsMetaModule,
  BoxScoreModule,
  PlayersModule,
  StandingsModule,
  LeadersModule,
  HealthModule,
  IqModule,
  HomeModule,
  ClipsModule,
  LeagueModule,
  TransactionsModule,
];

// Modules that cause “side effects” you might want to skip in spec-gen
const runtimeOnlyModules = [
  InfrastructureModule,
  PollerModule,
  RealtimeModule,
  StatcastModule,
  SeasonPulseModule,
  LeagueRealtimeModule,
  TransactionsIngestModule,
];

@Module({
  imports: [...apiModules, ...(isSpecGen ? [] : runtimeOnlyModules)],
})
export class AppModule {}
