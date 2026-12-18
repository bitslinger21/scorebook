/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import { Module } from '@nestjs/common';
import { MlbApiService } from './mlb.service';

@Module({
  providers: [MlbApiService],
  exports: [MlbApiService],
})
export class MlbModule {}
