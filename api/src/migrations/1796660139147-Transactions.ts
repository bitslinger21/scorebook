/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import { MigrationInterface, QueryRunner } from "typeorm";

export class Transactions1796660139147 implements MigrationInterface {
    name = 'Transactions1796660139147'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE \`transaction\` (\`id\` varchar(32) NOT NULL, \`providerId\` int NOT NULL, \`personId\` int NOT NULL, \`personName\` varchar(128) NOT NULL, \`date\` date NOT NULL, \`effectiveDate\` date NULL, \`resolutionDate\` date NULL, \`moveDate\` date NOT NULL, \`typeCode\` varchar(8) NOT NULL, \`typeDesc\` varchar(64) NULL, \`description\` text NOT NULL, \`providerFromTeamId\` int NULL, \`providerToTeamId\` int NULL, \`type\` varchar(8) NULL, \`fromTeamId\` int NULL, \`toTeamId\` int NULL, \`fromTeamAbbr\` varchar(8) NULL, \`toTeamAbbr\` varchar(8) NULL, \`fromLevel\` varchar(4) NULL, \`toLevel\` varchar(4) NULL, \`onFortyMan\` tinyint NOT NULL DEFAULT 0, \`mlbRelevant\` tinyint NOT NULL DEFAULT 0, \`emphasis\` varchar(128) NULL, \`pos\` varchar(8) NULL, \`number\` varchar(8) NULL, \`statusAction\` varchar(12) NULL, \`ilType\` varchar(12) NULL, \`ilSince\` date NULL, \`injury\` varchar(255) NULL, \`raw\` json NOT NULL, \`rawHash\` varchar(40) NOT NULL, \`updatedAt\` datetime NOT NULL, INDEX \`IDX_e2fa3946721d92813dee94c8f5\` (\`providerId\`), INDEX \`IDX_f0693d7b37198f74ceeb0322a9\` (\`personId\`), INDEX \`IDX_f74e18cc3832e2b39ea077a6c8\` (\`date\`), INDEX \`IDX_bce7494f2cfb6c896ef6fe1322\` (\`fromTeamId\`), INDEX \`IDX_524b3682b929445fdf24b989b8\` (\`toTeamId\`), INDEX \`IDX_eac02109b260942a86e6d44961\` (\`mlbRelevant\`, \`moveDate\`), INDEX \`IDX_e4e345f956fc31867e6e2e5849\` (\`moveDate\`, \`id\`), PRIMARY KEY (\`id\`)) ENGINE=InnoDB`);
        await queryRunner.query(`CREATE TABLE \`app_setting\` (\`key\` varchar(64) NOT NULL, \`value\` json NOT NULL, \`updatedAt\` datetime NOT NULL, PRIMARY KEY (\`key\`)) ENGINE=InnoDB`);
        // League status §5: the lockout that began Dec 2, 2026.
        await queryRunner.query(`INSERT INTO \`app_setting\` (\`key\`, \`value\`, \`updatedAt\`) VALUES ('league.lockout', '{"active": true, "since": "2026-12-02", "endedAt": null}', NOW())`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP TABLE \`app_setting\``);
        await queryRunner.query(`DROP INDEX \`IDX_e4e345f956fc31867e6e2e5849\` ON \`transaction\``);
        await queryRunner.query(`DROP INDEX \`IDX_eac02109b260942a86e6d44961\` ON \`transaction\``);
        await queryRunner.query(`DROP INDEX \`IDX_524b3682b929445fdf24b989b8\` ON \`transaction\``);
        await queryRunner.query(`DROP INDEX \`IDX_bce7494f2cfb6c896ef6fe1322\` ON \`transaction\``);
        await queryRunner.query(`DROP INDEX \`IDX_f74e18cc3832e2b39ea077a6c8\` ON \`transaction\``);
        await queryRunner.query(`DROP INDEX \`IDX_f0693d7b37198f74ceeb0322a9\` ON \`transaction\``);
        await queryRunner.query(`DROP INDEX \`IDX_e2fa3946721d92813dee94c8f5\` ON \`transaction\``);
        await queryRunner.query(`DROP TABLE \`transaction\``);
    }

}
