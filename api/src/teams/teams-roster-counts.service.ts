/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { TeamRosterCountsDto } from './dtos/team-roster-counts.dto';

// GET /api/team/:teamId/roster-counts: MLB's active and 40-man counts for
// the team page hero. It only reports MLB's numbers; what the hero shows
// (and the 26/28 limit, open spots) is the front end's, by season phase.
// Cached 5 min per club: these change a few times a day at most.

const CACHE_MS = 5 * 60_000;
const SIXTY_DAY_IL = 'D60';

type RosterEntry = { person?: { id?: number }; status?: { code?: string } };

/**
 * Counts from MLB's two lists. When the active list is exactly the 40-man
 * list (the same players), MLB has no separate active roster — it does
 * this from the end of the season to spring — so `active` is null rather
 * than the 40-man count.
 */
export function rosterCounts(
  active: readonly RosterEntry[],
  fortyMan: readonly RosterEntry[],
): TeamRosterCountsDto {
  const ids = (list: readonly RosterEntry[]): Set<number> =>
    new Set(
      list.map((e) => e.person?.id).filter((id): id is number => id != null),
    );
  const a = ids(active);
  const f = ids(fortyMan);
  const same =
    a.size > 0 && a.size === f.size && [...a].every((id) => f.has(id));
  return {
    active: same ? null : a.size,
    fortyMan: fortyMan.filter((e) => e.status?.code !== SIXTY_DAY_IL).length,
  };
}

@Injectable()
export class TeamsRosterCountsService {
  private readonly cache = new Map<
    number,
    { data: TeamRosterCountsDto; expiresAt: number }
  >();

  async getCounts(teamId: number): Promise<TeamRosterCountsDto> {
    const hit = this.cache.get(teamId);
    if (hit != null && Date.now() < hit.expiresAt) return hit.data;
    try {
      const [active, fortyMan] = await Promise.all([
        this.roster(teamId, 'active'),
        this.roster(teamId, '40Man'),
      ]);
      const data = rosterCounts(active, fortyMan);
      this.cache.set(teamId, { data, expiresAt: Date.now() + CACHE_MS });
      return data;
    } catch {
      throw new ServiceUnavailableException(
        "Couldn't get roster counts from MLB",
      );
    }
  }

  private async roster(
    teamId: number,
    rosterType: 'active' | '40Man',
  ): Promise<RosterEntry[]> {
    const url = `https://statsapi.mlb.com/api/v1/teams/${teamId}/roster?rosterType=${rosterType}`;
    const res = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(`MLB roster API ${res.status}`);
    const body = (await res.json()) as { roster?: RosterEntry[] };
    return Array.isArray(body.roster) ? body.roster : [];
  }
}
