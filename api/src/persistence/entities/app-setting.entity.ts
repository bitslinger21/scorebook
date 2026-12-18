/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import { Column, Entity, PrimaryColumn } from 'typeorm';

// Small runtime-editable settings: the lockout flag (league status §5) and
// the transactions backfill marker.
@Entity('app_setting')
export class AppSetting {
  @PrimaryColumn({ type: 'varchar', length: 64 })
  key!: string;

  @Column({ type: 'json' })
  value!: unknown;

  @Column({ type: 'datetime' })
  updatedAt!: Date;
}
