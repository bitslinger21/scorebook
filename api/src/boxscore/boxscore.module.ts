/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import { Module } from '@nestjs/common';
import { BoxScoreController } from './boxscore.controller';
import { BoxScoreService } from './boxscore.service';
import { MlbApiService } from '../providers/mlb/mlb.service';

@Module({
  controllers: [BoxScoreController],
  providers: [BoxScoreService, MlbApiService],
  exports: [BoxScoreService],
})
export class BoxScoreModule {}
