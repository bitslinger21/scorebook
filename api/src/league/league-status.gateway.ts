/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import { OnModuleDestroy } from '@nestjs/common';
import {
  OnGatewayInit,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import type { Namespace } from 'socket.io';
import type { Subscription } from 'rxjs';
import { LeagueStatusService } from './league-status.service';

// Broadcasts `league:status` (the full LeagueStatusDto) to every client on
// the /realtime namespace when phase, tradeDeadlineWindow or lockout changes.
@WebSocketGateway({
  namespace: '/realtime',
  cors: { origin: '*', credentials: false },
})
export class LeagueStatusGateway implements OnGatewayInit, OnModuleDestroy {
  @WebSocketServer() private readonly server!: Namespace;
  private sub: Subscription | null = null;

  constructor(private readonly status: LeagueStatusService) {}

  afterInit(): void {
    this.sub = this.status.changes$.subscribe((s) => {
      this.server.emit('league:status', s);
    });
  }

  onModuleDestroy(): void {
    this.sub?.unsubscribe();
  }
}
