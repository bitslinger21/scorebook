/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import { MigrationInterface, QueryRunner } from 'typeorm';
import { reclassifyStoredRows } from '../transactions/transactions.classify';

// PROMPT_api_player_moves.md §2–§3: the per-player career sync table, a
// wider `type` column ('assignment' is 10 characters), and the stored
// ASG / R5M rows re-classified as `assignment` / `draft`.
export class PlayerMoves1797177600000 implements MigrationInterface {
  name = 'PlayerMoves1797177600000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'ALTER TABLE `transaction` MODIFY `type` varchar(12) NULL',
    );
    await queryRunner.query(
      'CREATE TABLE `player_transactions_sync` (`mlbId` int NOT NULL, `name` varchar(128) NOT NULL, `fetchedAt` datetime NOT NULL, `rowCount` int NOT NULL, `earliestDate` date NULL, `drafts` json NULL, PRIMARY KEY (`mlbId`)) ENGINE=InnoDB',
    );
    const counts = await reclassifyStoredRows((sql, params) =>
      queryRunner.query(sql, params),
    );
    console.log(
      `PlayerMoves: re-classified ${counts.assignment} assignment, ${counts.draft} draft rows`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE `player_transactions_sync`');
    await queryRunner.query(
      "UPDATE `transaction` SET `type` = NULL, `emphasis` = NULL WHERE `type` IN ('assignment', 'draft')",
    );
    await queryRunner.query(
      'ALTER TABLE `transaction` MODIFY `type` varchar(8) NULL',
    );
  }
}
