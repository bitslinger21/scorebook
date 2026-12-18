/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

export type TeamLineScoreDto = {
  runs: number;
  hits: number;
  errors: number;
};

export type BatterLineDto = {
  playerId: number;
  name: string;
  battingOrder?: string | null;
  jerseyNumber?: string | null;
  position?: string | null;

  ab: number;
  r: number;
  h: number;
  rbi: number;
  bb: number;
  so: number;
  hr: number;
};

export type PitcherLineDto = {
  playerId: number;
  name: string;
  jerseyNumber?: string | null;
  position?: string | null;

  ip: string;
  h: number;
  r: number;
  er: number;
  bb: number;
  so: number;

  pitches?: number | null;
  strikes?: number | null;
};

export type BenchPlayerDto = {
  playerId: number;
  name: string;
  jerseyNumber?: string | null;
  position?: string | null;
};

export type BoxScoreSideDto = {
  teamAbbr: string;
  linescore: TeamLineScoreDto;
  batting: readonly BatterLineDto[];
  bench: readonly BenchPlayerDto[];
  pitching: readonly PitcherLineDto[];
};

export type BoxScoreDto = {
  providerGameId: string;
  away: BoxScoreSideDto;
  home: BoxScoreSideDto;
  ts: string;
};

export async function fetchBoxScore(providerGameId: string): Promise<BoxScoreDto> {
  const res = await fetch(`http://localhost:3000/boxscore/${providerGameId}`);
  if (!res.ok) {
    throw new Error(`boxscore failed: ${res.status}`);
  }
  return (await res.json()) as BoxScoreDto;
}