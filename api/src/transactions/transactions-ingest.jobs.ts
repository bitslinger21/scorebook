/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import type { Job, Queue } from 'bullmq';
import { LeagueStatusService } from '../league/league-status.service';
import { TransactionsIngestService } from './transactions-ingest.service';

// Cadence (§2): one BullMQ job scheduler ticks every TRANSACTIONS_FAST_MIN
// (15) minutes. Each tick runs the ingest when it's a busy time (8 AM–
// midnight ET, World Series end → Dec 31, trade-deadline window, Opening Day
// week), otherwise only when TRANSACTIONS_SLOW_MIN (60) minutes have passed
// since the last run.

export const TRANSACTIONS_QUEUE = 'transactions-ingest';
const SCHEDULER_ID = 'transactions-ingest-tick';

function minutes(env: string | undefined, fallback: number): number {
  const n = Number(env);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

@Injectable()
export class TransactionsIngestScheduler implements OnModuleInit {
  private readonly log = new Logger(TransactionsIngestScheduler.name);

  constructor(@InjectQueue(TRANSACTIONS_QUEUE) private readonly queue: Queue) {}

  async onModuleInit(): Promise<void> {
    const every = minutes(process.env.TRANSACTIONS_FAST_MIN, 15) * 60_000;
    await this.queue.upsertJobScheduler(
      SCHEDULER_ID,
      { every },
      {
        name: 'tick',
        data: {},
        opts: { removeOnComplete: true, removeOnFail: 50 },
      },
    );
    this.log.log(`Transactions ingest ticks every ${every / 60_000} min`);
  }
}

@Processor(TRANSACTIONS_QUEUE, { concurrency: 1 })
@Injectable()
export class TransactionsIngestProcessor extends WorkerHost {
  private readonly log = new Logger(TransactionsIngestProcessor.name);
  private lastRunAt: number | null = null;

  constructor(
    private readonly ingest: TransactionsIngestService,
    private readonly league: LeagueStatusService,
  ) {
    super();
  }

  async process(job: Job): Promise<void> {
    if (job.name !== 'tick') return;
    const now = new Date();
    const busy = await this.league.isTransactionsBusy(now).catch(() => false);
    const slowMs = minutes(process.env.TRANSACTIONS_SLOW_MIN, 60) * 60_000;
    // a minute's slack so an hourly run doesn't slip to the next tick
    if (
      !busy &&
      this.lastRunAt != null &&
      now.getTime() - this.lastRunAt < slowMs - 60_000
    ) {
      return;
    }
    this.lastRunAt = now.getTime();
    try {
      await this.ingest.run();
    } catch (err: unknown) {
      // Nothing was written for the failed window; the next tick retries.
      this.log.error(`Transactions ingest failed: ${String(err)}`);
    }
  }
}
