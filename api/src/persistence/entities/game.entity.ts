/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import { Entity, PrimaryGeneratedColumn, Column, Index } from 'typeorm';

@Entity('games')
export class Game {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index({ unique: true })
  @Column()
  providerGameId!: string;

  @Index()
  @Column({ type: 'date' })
  gameDate!: string; // UTC date of game

  @Index()
  @Column({ length: 5 })
  homeAbbr!: string;

  @Index()
  @Column({ length: 5 })
  awayAbbr!: string;

  @Index()
  @Column({ length: 255 })
  homeName!: string;

  @Index()
  @Column({ length: 255 })
  awayName!: string;

  @Column({ type: 'varchar', length: 20 })
  status!: 'scheduled' | 'live' | 'final';

  // 🔹 Change here: 'timestamp' → 'datetime'
  @Column({ type: 'datetime', nullable: true })
  startTimeUtc!: Date | null;

  // we'll fix snapshot next
  @Column({ type: 'simple-json', nullable: true })
  snapshot!: any | null;

  @Column({ type: 'int', nullable: true })
  homeScore: number | null;

  @Column({ type: 'int', nullable: true })
  awayScore: number | null;
}
