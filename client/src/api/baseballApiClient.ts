/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import {
  BoxscoreApi,
  Configuration,
  GamesApi,
  LeagueApi,
  PlayersApi,
  StandingsApi,
  TeamsApi,
  TransactionsApi,
} from '@bitslinger21/scorebook-client';

const configuration: Configuration = new Configuration({
  // Pattern A: same-origin, API mounted under /api
  basePath: '/api',
});

// Export typed API instances here
export const gamesApi: GamesApi = new GamesApi(configuration);
export const boxScoreApi = new BoxscoreApi(configuration);
export const standingsApi: StandingsApi = new StandingsApi(configuration);
export const playersApi: PlayersApi = new PlayersApi(configuration);
export const leagueApi: LeagueApi = new LeagueApi(configuration);
export const transactionsApi: TransactionsApi = new TransactionsApi(configuration);export const teamsApi: TeamsApi = new TeamsApi(configuration);
