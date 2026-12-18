/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import type { TypeOrmModuleOptions } from '@nestjs/typeorm';
import { Game } from './entities/game.entity';
import { Alert } from './entities/alert.entity';
import { StatcastBatterSummary } from './entities/statcast-batter-summary.entity';
import { GameInsight } from './entities/game-insight.entity';
import { SeasonPulseSnapshot } from './entities/season-pulse-snapshot.entity';
import { Clip } from './entities/clip.entity';
import { Transaction } from './entities/transaction.entity';
import { AppSetting } from './entities/app-setting.entity';
import { PlayerTransactionsSync } from './entities/player-transactions-sync.entity';

function createTypeOrmOptions(): TypeOrmModuleOptions {
  const engine: string = process.env.DB_ENGINE ?? 'mysql';

  if (engine === 'sqlite') {
    // Spec generation / lightweight mode
    return {
      type: 'sqlite',
      database: ':memory:',
      entities: [
        Game,
        Alert,
        StatcastBatterSummary,
        GameInsight,
        SeasonPulseSnapshot,
        Clip,
        Transaction,
        AppSetting,
        PlayerTransactionsSync,
      ],
      synchronize: false,
    };
  }

  // Normal runtime: MySQL (adjust to match your real config)
  return {
    type: 'mysql',
    host: process.env.DB_HOST ?? 'localhost',
    port: Number(process.env.DB_PORT ?? '3306'),
    username: process.env.DB_USER ?? 'root',
    password: process.env.DB_PASSWORD ?? '',
    database: process.env.DB_NAME ?? 'baseball',
    entities: [
      Game,
      Alert,
      StatcastBatterSummary,
      GameInsight,
      SeasonPulseSnapshot,
      Clip,
      Transaction,
      AppSetting,
      PlayerTransactionsSync,
    ],
    synchronize: false,
  };
}

@Module({
  imports: [
    // Global connection (provides DataSource)
    TypeOrmModule.forRoot(createTypeOrmOptions()),
    // Repositories for your entities
    TypeOrmModule.forFeature([
      Game,
      Alert,
      StatcastBatterSummary,
      GameInsight,
      SeasonPulseSnapshot,
      Clip,
      Transaction,
      AppSetting,
      PlayerTransactionsSync,
    ]),
  ],
  exports: [TypeOrmModule],
})
export class PersistenceModule {}
