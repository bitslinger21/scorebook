/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import { MigrationInterface, QueryRunner } from 'typeorm';

// PROMPT_api_offseason.md §3: seed the editorial off-season records so Home
// isn't empty on day one (public facts as of Dec 13, 2026). Inserted only
// when missing, so nothing set through the admin endpoints is overwritten.
// Pitchers & catchers stays unset: clubs haven't announced.

const SEED: Record<string, unknown> = {
  'offseason.hallOfFame': {
    classYear: 2027,
    resultsAt: '2027-01-19T23:00:00Z', // 6 PM ET
    inductionDate: '2027-07-25',
    onBallot: 27,
    newcomers: 14,
    watch: [
      { name: 'Buster Posey', note: '1st year' },
      { name: 'Jon Lester', note: '1st year' },
      { name: 'Chase Utley', note: '59.1% last year · 4th year' },
      { name: 'Andy Pettitte', note: '9th of 10 years' },
    ],
    elected: null,
  },
  'offseason.laborUpdates': [
    {
      id: 'seed0001',
      date: '2026-12-02',
      text: 'Owners lock out the players; all major-league transactions frozen',
      sourceUrl: null,
      createdAt: '2026-12-13T00:00:01Z',
    },
    {
      id: 'seed0002',
      date: '2026-12-10',
      text: 'First bargaining session since the lockout began, in New York; no movement on a salary cap',
      sourceUrl: null,
      createdAt: '2026-12-13T00:00:02Z',
    },
    {
      id: 'seed0003',
      date: '2026-12-10',
      text: 'Union rejects a proposal for a shorter season with expanded playoffs',
      sourceUrl: null,
      createdAt: '2026-12-13T00:00:03Z',
    },
  ],
  // MLB's awards API has no vote totals; both 2026 MVPs and Cy Youngs were unanimous.
  'offseason.unanimous': { mvp: true, cyYoung: true },
};

export class OffseasonSeed1797264000000 implements MigrationInterface {
  name = 'OffseasonSeed1797264000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const [key, value] of Object.entries(SEED)) {
      await queryRunner.query(
        'INSERT INTO `app_setting` (`key`, `value`, `updatedAt`) VALUES (?, ?, NOW()) ON DUPLICATE KEY UPDATE `key` = `key`',
        [key, JSON.stringify(value)],
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      "DELETE FROM `app_setting` WHERE `key` IN ('offseason.hallOfFame', 'offseason.laborUpdates', 'offseason.unanimous', 'offseason.pitchersCatchers')",
    );
  }
}
