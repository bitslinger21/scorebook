/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import { Column, Entity, Index, PrimaryColumn } from 'typeorm';

// One player in one MLB transaction (PROMPT_api_transactions.md §2–§3).
// MLB reuses a transaction id for every player in a trade, so the key is
// `${providerId}-${personId}`. The resolved fields are written at ingest;
// `raw` keeps MLB's JSON so rows can be re-mapped without re-fetching.
@Entity('transaction')
@Index(['moveDate', 'id'])
@Index(['mlbRelevant', 'moveDate'])
export class Transaction {
  @PrimaryColumn({ type: 'varchar', length: 32 })
  id!: string;

  @Index()
  @Column({ type: 'int' })
  providerId!: number;

  @Index()
  @Column({ type: 'int' })
  personId!: number;

  @Column({ type: 'varchar', length: 128 })
  personName!: string;

  // MLB's `date`: the date the transactions endpoint filters on, so the
  // refresh window is defined on it.
  @Index()
  @Column({ type: 'date' })
  date!: string;

  @Column({ type: 'date', nullable: true })
  effectiveDate!: string | null;

  @Column({ type: 'date', nullable: true })
  resolutionDate!: string | null;

  // effectiveDate ?? date: what the API serves as `date` and sorts by.
  @Column({ type: 'date' })
  moveDate!: string;

  @Column({ type: 'varchar', length: 8 })
  typeCode!: string;

  @Column({ type: 'varchar', length: 64, nullable: true })
  typeDesc!: string | null;

  @Column({ type: 'text' })
  description!: string;

  @Column({ type: 'int', nullable: true })
  providerFromTeamId!: number | null;

  @Column({ type: 'int', nullable: true })
  providerToTeamId!: number | null;

  // ── resolved (§3) ──
  @Column({ type: 'varchar', length: 12, nullable: true })
  type!: string | null;

  @Index()
  @Column({ type: 'int', nullable: true })
  fromTeamId!: number | null;

  @Index()
  @Column({ type: 'int', nullable: true })
  toTeamId!: number | null;

  @Column({ type: 'varchar', length: 8, nullable: true })
  fromTeamAbbr!: string | null;

  @Column({ type: 'varchar', length: 8, nullable: true })
  toTeamAbbr!: string | null;

  @Column({ type: 'varchar', length: 4, nullable: true })
  fromLevel!: string | null;

  @Column({ type: 'varchar', length: 4, nullable: true })
  toLevel!: string | null;

  @Column({ type: 'boolean', default: false })
  onFortyMan!: boolean;

  @Column({ type: 'boolean', default: false })
  mlbRelevant!: boolean;

  @Column({ type: 'varchar', length: 128, nullable: true })
  emphasis!: string | null;

  @Column({ type: 'varchar', length: 8, nullable: true })
  pos!: string | null;

  @Column({ type: 'varchar', length: 8, nullable: true })
  number!: string | null;

  // placed / transferred / activated (status changes only)
  @Column({ type: 'varchar', length: 12, nullable: true })
  statusAction!: string | null;

  @Column({ type: 'varchar', length: 12, nullable: true })
  ilType!: string | null;

  // start of an IL stint, or of an away-list stint (retroactive date when given)
  @Column({ type: 'date', nullable: true })
  ilSince!: string | null;

  // paternity / bereavement / restricted (PROMPT_api_unavailable.md §2)
  @Column({ type: 'varchar', length: 12, nullable: true })
  awayList!: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  injury!: string | null;

  @Column({ type: 'json' })
  raw!: object;

  @Column({ type: 'varchar', length: 40 })
  rawHash!: string;

  @Column({ type: 'datetime' })
  updatedAt!: Date;
}
