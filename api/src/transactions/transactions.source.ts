/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import { Injectable } from '@nestjs/common';
import type { RosterRow } from './availability.compute';
import type {
  MlbPersonWithRoster,
  MlbTeam,
  MlbTransaction,
} from './transactions.types';

// The MLB Stats API calls the transactions ingest makes. Plain fetch against
// statsapi.mlb.com, like the rest of the API (the relay in mlb-relay.ts
// rewrites these in production). Every failure throws, so a failed ingest
// run stops before it writes anything.

const PEOPLE_BATCH = 100;

function base(): string {
  return (process.env.MLB_API_BASE ?? 'https://statsapi.mlb.com/api').replace(
    /\/+$/,
    '',
  );
}

async function getJson(url: string): Promise<Record<string, unknown>> {
  const res = await fetch(url, {
    cache: 'no-store',
    headers: { Accept: 'application/json' },
  });
  if (!res.ok) throw new Error(`MLB ${res.status} for ${url}`);
  return (await res.json()) as Record<string, unknown>;
}

@Injectable()
export class TransactionsSource {
  /** Every transaction, all levels, with `date` in [start, end]. No paging. */
  async fetchTransactions(
    start: string,
    end: string,
  ): Promise<MlbTransaction[]> {
    const data = await getJson(
      `${base()}/v1/transactions?startDate=${start}&endDate=${end}`,
    );
    if (!Array.isArray(data.transactions)) {
      throw new Error('MLB transactions: no transactions array');
    }
    return data.transactions as MlbTransaction[];
  }

  /** MLB clubs and their affiliates (AAA → Rookie) for one season. */
  async fetchTeams(season: number): Promise<MlbTeam[]> {
    const data = await getJson(
      `${base()}/v1/teams?sportIds=1,11,12,13,14,16&season=${season}`,
    );
    if (!Array.isArray(data.teams)) throw new Error('MLB teams: no teams');
    return data.teams as MlbTeam[];
  }

  /** One player's whole career of moves (no date range: MLB returns all of it). */
  async fetchPlayerTransactions(mlbId: number): Promise<MlbTransaction[]> {
    const data = await getJson(`${base()}/v1/transactions?playerId=${mlbId}`);
    if (!Array.isArray(data.transactions)) {
      throw new Error('MLB transactions: no transactions array');
    }
    return data.transactions as MlbTransaction[];
  }

  /**
   * One player with his roster history and draft record; null when MLB
   * doesn't know the id (404).
   */
  async fetchPerson(mlbId: number): Promise<MlbPersonWithRoster | null> {
    const url = `${base()}/v1/people/${mlbId}?hydrate=rosterEntries,draft`;
    const res = await fetch(url, {
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`MLB ${res.status} for ${url}`);
    const data = (await res.json()) as { people?: MlbPersonWithRoster[] };
    return data.people?.[0] ?? null;
  }

  /** One club's roster of a type (status code per player). */
  async fetchRoster(
    teamId: number,
    rosterType: '40Man' | 'active',
  ): Promise<RosterRow[]> {
    const data = await getJson(
      `${base()}/v1/teams/${teamId}/roster?rosterType=${rosterType}`,
    );
    if (!Array.isArray(data.roster)) throw new Error('MLB roster: no roster');
    return data.roster as RosterRow[];
  }

  /** People with their current club and roster history (availability). */
  async fetchPeopleCurrent(
    ids: readonly number[],
  ): Promise<MlbPersonWithRoster[]> {
    const out: MlbPersonWithRoster[] = [];
    for (let i = 0; i < ids.length; i += PEOPLE_BATCH) {
      const batch = ids.slice(i, i + PEOPLE_BATCH);
      const url = `${base()}/v1/people?personIds=${batch.join(',')}&hydrate=currentTeam,rosterEntries`;
      const res = await fetch(url, {
        cache: 'no-store',
        headers: { Accept: 'application/json' },
      });
      // MLB answers 404 when no id in the batch exists (unknown ids in a
      // larger batch are simply left out).
      if (res.status === 404) continue;
      if (!res.ok) throw new Error(`MLB ${res.status} for ${url}`);
      const data = (await res.json()) as { people?: MlbPersonWithRoster[] };
      if (Array.isArray(data.people)) out.push(...data.people);
    }
    return out;
  }

  /** People with their roster history (40-man status and level by date). */
  async fetchPeople(ids: readonly number[]): Promise<MlbPersonWithRoster[]> {
    const out: MlbPersonWithRoster[] = [];
    for (let i = 0; i < ids.length; i += PEOPLE_BATCH) {
      const batch = ids.slice(i, i + PEOPLE_BATCH);
      const data = await getJson(
        `${base()}/v1/people?personIds=${batch.join(',')}&hydrate=rosterEntries`,
      );
      if (Array.isArray(data.people)) {
        out.push(...(data.people as MlbPersonWithRoster[]));
      }
    }
    return out;
  }
}
