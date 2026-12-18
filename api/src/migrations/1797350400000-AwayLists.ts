/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import { MigrationInterface, QueryRunner } from 'typeorm';
import { backfillAwayLists } from '../transactions/transactions.classify';

// PROMPT_api_unavailable.md §2: the paternity / bereavement / restricted
// lists, recorded on the stored status-change rows (type stays null).
export class AwayLists1797350400000 implements MigrationInterface {
  name = 'AwayLists1797350400000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE `transaction` ADD `awayList` varchar(12) NULL',
    );
    const n = await backfillAwayLists((sql, params) =>
      queryRunner.query(sql, params),
    );
    console.log(`AwayLists: ${n} away-list rows recorded`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      "UPDATE `transaction` SET `statusAction` = NULL, `ilSince` = NULL WHERE `awayList` IS NOT NULL AND `statusAction` = 'placed'",
    );
    await queryRunner.query('ALTER TABLE `transaction` DROP COLUMN `awayList`');
  }
}
