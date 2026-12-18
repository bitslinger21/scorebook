/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import { Logger } from '@nestjs/common';
import { WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import type { Namespace } from 'socket.io';
import type { Transaction } from '../persistence/entities/transaction.entity';
import {
  AvailabilityService,
  MAX_BATCH as MAX_STATUS_BATCH,
} from './availability.service';
import {
  batches,
  isAlertable,
  newestFirst,
  statusPeople,
} from './follow-alerts';
import type { ClassifiedTransaction } from './transactions.classify';
import { toDto } from './transactions.service';
import type {
  PlayerStatusEventDto,
  TransactionsNewEventDto,
} from './dtos/transaction.dto';

// Broadcasts on the /realtime namespace (PROMPT_api_follow_alerts.md §1):
//  - `transactions:new` after an ingest stored NEW rows: the alertable ones,
//    newest first, at most 200 per event.
//  - `player:status` for each player whose availability those rows may have
//    changed (IL / away list on or off, sent down, called up).
// No replay on connect: GET /api/transactions/since covers a device that
// was offline.
@WebSocketGateway({
  namespace: '/realtime',
  cors: { origin: '*', credentials: false },
})
export class FollowAlertsGateway {
  private readonly log = new Logger(FollowAlertsGateway.name);
  @WebSocketServer() private readonly server!: Namespace;

  constructor(private readonly availability: AvailabilityService) {}

  /** Called by the ingest with the rows it stored for the first time. */
  async publish(rows: readonly ClassifiedTransaction[]): Promise<void> {
    const at = new Date().toISOString();
    const items = newestFirst(rows.filter(isAlertable)).map((r) =>
      toDto(r as unknown as Transaction),
    );
    for (const batch of batches(items)) {
      const event: TransactionsNewEventDto = { items: batch, at };
      this.server.emit('transactions:new', event);
    }
    const people = statusPeople(rows);
    for (const chunk of batches(people, MAX_STATUS_BATCH)) {
      try {
        const statuses = await this.availability.statuses(chunk);
        for (const id of chunk) {
          const status = statuses[id];
          if (status == null) continue;
          const event: PlayerStatusEventDto = { mlbId: id, status, at };
          this.server.emit('player:status', event);
        }
      } catch (err: unknown) {
        this.log.warn(
          `player:status for ${chunk.length} players failed: ${String(err)}`,
        );
      }
    }
    if (items.length > 0 || people.length > 0) {
      this.log.log(
        `Follow alerts: ${items.length} moves, ${people.length} status changes`,
      );
    }
  }
}
