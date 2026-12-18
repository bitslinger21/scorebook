/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

// Trimmed real MLB Stats API responses saved during §1 (Dec 2026):
//  transactions.sample.json  /v1/transactions rows, one or two per typeCode
//                            and per description family, plus full trades
//  teams.sample.json         /v1/teams?sportIds=1,11,12,13,14,16 (referenced teams + all MLB clubs)
//  people.sample.json        /v1/people?hydrate=rosterEntries for every fixture player
//  seasons-2026.json         /v1/seasons/2026?sportId=1
//  ws-schedule-2026.json     /v1/schedule?sportId=1&season=2026&gameType=W
// Saved for the player endpoint (PROMPT_api_player_moves.md §1, Dec 13):
//  careers.sample.json       /v1/transactions?playerId=… for Kyle Tucker (663656),
//                            Jeremy Peña (665161), Shohei Ohtani (660271), Codi
//                            Heuer (676051, journeyman), Zach Messinger (684725,
//                            2026 minor-league Rule 5 pick)
//  career-people.sample.json /v1/people/{id}?hydrate=rosterEntries,draft for them
//  career-teams.sample.json  /v1/teams?sportIds=1,11,12,13,14,16&season=Y, 2014–2026,
//                            trimmed to MLB clubs + the clubs those careers name
import * as fs from 'node:fs';
import * as path from 'node:path';
import type {
  MlbPersonWithRoster,
  MlbTeam,
  MlbTransaction,
} from '../transactions.types';

function read<T>(name: string): T {
  return JSON.parse(fs.readFileSync(path.join(__dirname, name), 'utf8')) as T;
}

export const fixtureTransactions = (): MlbTransaction[] =>
  read<{ transactions: MlbTransaction[] }>('transactions.sample.json')
    .transactions;
export const fixtureTeams = (): MlbTeam[] =>
  read<{ teams: MlbTeam[] }>('teams.sample.json').teams;
export const fixturePeople = (): MlbPersonWithRoster[] =>
  read<{ people: MlbPersonWithRoster[] }>('people.sample.json').people;
export const fixtureSeasons2026 = (): unknown => read('seasons-2026.json');
export const fixtureWsSchedule2026 = (): unknown =>
  read('ws-schedule-2026.json');

export const fixtureCareers = (): Record<string, MlbTransaction[]> =>
  read<{ careers: Record<string, MlbTransaction[]> }>('careers.sample.json')
    .careers;
export const fixtureCareerPeople = (): MlbPersonWithRoster[] =>
  read<{ people: MlbPersonWithRoster[] }>('career-people.sample.json').people;
export const fixtureCareerTeams = (): Record<string, MlbTeam[]> =>
  read<{ teamsBySeason: Record<string, MlbTeam[]> }>('career-teams.sample.json')
    .teamsBySeason;
