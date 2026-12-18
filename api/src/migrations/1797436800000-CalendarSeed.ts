/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import { MigrationInterface, QueryRunner } from 'typeorm';
import { withSeed } from '../league/league-calendar.seed';

// PROMPT_api_offseason.md §6: seed the editorial Key dates (adds missing
// entries only, so re-running it or running it after admin edits is safe).
export class CalendarSeed1797436800000 implements MigrationInterface {
  name = 'CalendarSeed1797436800000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const rows = (await queryRunner.query(
      "SELECT `value` FROM `app_setting` WHERE `key` = 'league.calendar'",
    )) as { value: unknown }[];
    const raw = rows[0]?.value;
    const stored = (
      typeof raw === 'string' ? JSON.parse(raw) : (raw ?? {})
    ) as Parameters<typeof withSeed>[0];
    await queryRunner.query(
      'INSERT INTO `app_setting` (`key`, `value`, `updatedAt`) VALUES (?, ?, NOW()) ON DUPLICATE KEY UPDATE `value` = VALUES(`value`), `updatedAt` = NOW()',
      ['league.calendar', JSON.stringify(withSeed(stored))],
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      "DELETE FROM `app_setting` WHERE `key` = 'league.calendar'",
    );
  }
}
