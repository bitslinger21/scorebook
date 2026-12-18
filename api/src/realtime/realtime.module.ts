/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import { forwardRef, Module } from '@nestjs/common';
import { RealtimeGateway } from './realtime.gateway';
import { RealtimeController } from './realtime.controller';
import { PollerModule } from '../poller/poller.module';
import { IqModule } from '../iq/iq.module';

@Module({
  imports: [forwardRef(() => PollerModule), IqModule],
  providers: [RealtimeGateway],
  controllers: [RealtimeController], // include only if you added realtime.controller.ts
  exports: [RealtimeGateway], // so other modules (Poller, etc.) can inject it
})
export class RealtimeModule {}
