/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import { Column, Entity, PrimaryColumn } from 'typeorm';

// One row per player whose career moves were fetched from MLB
// (PROMPT_api_player_moves.md §2). The moves themselves live in
// `transaction`; this records when they were fetched, and the player's
// draft record, which MLB keeps on the person rather than as a move.
@Entity('player_transactions_sync')
export class PlayerTransactionsSync {
  @PrimaryColumn({ type: 'int' })
  mlbId!: number;

  @Column({ type: 'varchar', length: 128 })
  name!: string;

  @Column({ type: 'datetime' })
  fetchedAt!: Date;

  @Column({ type: 'int' })
  rowCount!: number;

  @Column({ type: 'date', nullable: true })
  earliestDate!: string | null;

  /** MLB's draft record: [{ year, teamId }] (every draft, signed or not). */
  @Column({ type: 'json', nullable: true })
  drafts!: { year: number; teamId: number }[] | null;
}
