/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import { useEffect, useMemo, useState } from "react";
import type {
  InjuredListDto,
  LeagueStatusDto,
  Level,
  TeamRosterCountsDto,
  TransactionDto,
} from "@bitslinger21/scorebook-client";
import { teamsApi, transactionsApi } from "../../api/baseballApiClient";
import { useTxFeed, type TxFeed, type TxSource } from "../../components/transactions/txPaging";

// Team page · Transactions tab data (PROMPT_team_transactions.md §2–§3).
// Rows from GET /api/team/:teamId/transactions?season=…, all pages (the month
// links need the whole season), polled.

export type TeamTxFilter = "all" | "injury" | "roster" | "deals";

const PAGE = 200; // the API's max page
const HOT_POLL_MS = 60_000;
const COLD_POLL_MS = 5 * 60_000;

/**
 * The season to ask for (§2). The endpoint files moves by calendar year
 * (Jan 1 – Dec 31), while league status keeps last season's number until
 * spring training: in Jan–Feb that would miss the new year's moves, so take
 * the later of the two.
 */
export function teamTxSeason(s: LeagueStatusDto | null, today = new Date()): number {
  const year = today.getFullYear();
  return s != null ? Math.max(s.season, year) : year;
}

export function teamTxPollMs(s: LeagueStatusDto | null): number {
  if (s == null) return COLD_POLL_MS;
  return s.phase === "regular" || s.phase === "postseason" || s.tradeDeadlineWindow ? HOT_POLL_MS : COLD_POLL_MS;
}

const MINOR_LEAGUE_CONTRACT = /minor league contract/i;

/**
 * Which of the team endpoint's moves this tab shows (§2): major-league moves,
 * moves between the majors and the minors, and major-league injury moves;
 * nothing that stays inside the minors.
 *
 * The team endpoint has no `mlbOnly` (the league endpoint does), and it
 * returns the whole organisation, so this is done here, from the levels:
 * - every trade, including minor leaguers dealt to or from the club (their
 *   meta line names their level, §5b);
 * - otherwise a move with a major-league side;
 * - not a rehab assignment (an `injury` row from MLB to a minor-league club);
 * - a free-agent signing with no level unless MLB's sentence says it's a
 *   minor-league contract (the backend's own test for the league feed).
 */
export function isTeamTxShown(r: TransactionDto): boolean {
  const from = r.fromTeam?.level ?? null;
  const to = r.toTeam?.level ?? null;
  if (r.type === "trade") return true;
  if (r.type === "signing" && from == null && to == null) return !MINOR_LEAGUE_CONTRACT.test(r.description);
  if (from !== "MLB" && to !== "MLB") return false;
  const rehab = r.type === "injury" && from === "MLB" && to != null && to !== "MLB";
  return !rehab;
}

export function applyTeamFilter(rows: readonly TransactionDto[], filter: TeamTxFilter): TransactionDto[] {
  if (filter === "injury") return rows.filter((r) => r.type === "injury");
  if (filter === "roster") return rows.filter((r) => r.type === "roster" || r.type === "updown");
  if (filter === "deals") return rows.filter((r) => r.type === "trade" || r.type === "signing");
  return [...rows];
}

/** The season's moves for the club (all pages, eagerly), polled; null team or season → nothing. */
export function useTeamTransactions(teamId: number | null, season: number | null, pollMs: number): TxFeed {
  const source = useMemo<TxSource | null>(
    () =>
      teamId == null || season == null
        ? null
        : {
            key: `${teamId}|${season}`,
            pollMs,
            eager: true,
            page: (c?: string) =>
              transactionsApi.transactionsGetTeam(teamId, season, undefined, PAGE, c).then((r) => r.data),
          },
    [teamId, season, pollMs],
  );
  return useTxFeed(source);
}

const LEVEL_NAME: Record<Level, string> = {
  MLB: "MLB",
  AAA: "Triple-A",
  AA: "Double-A",
  "A+": "High-A",
  A: "Single-A",
  ROK: "Rookie",
};

/**
 * The row's meta line (§5b): `{pos} · #{number}`, or `{pos} · Double-A` when
 * the move is between two clubs and this club's side isn't the majors (a
 * minor leaguer in a trade). Team ids are organisations, so an option or
 * outright has this club on both sides and keeps the number.
 */
export function teamTxMeta(r: TransactionDto, teamId: number): string {
  const between = r.fromTeam != null && r.toTeam != null && r.fromTeam.id !== r.toTeam.id;
  const side = !between ? null : r.toTeam?.id === teamId ? r.toTeam : r.fromTeam?.id === teamId ? r.fromTeam : null;
  const level = side?.level ?? null;
  const tail = level != null && level !== "MLB" ? LEVEL_NAME[level] : r.player.number != null ? `#${r.player.number}` : null;
  return [r.player.pos, tail].filter((x) => x != null && x !== "").join(" · ");
}

// ── Hero (§3) ───────────────────────────────────────────────────────────────

export type RosterCounts = TeamRosterCountsDto;

/**
 * MLB's active and 40-man counts (GET /api/team/:teamId/roster-counts).
 * `active` is null when MLB has no separate active roster; the hero decides
 * what to show from the season phase, not from these numbers.
 */
export function useRosterCounts(teamId: number | null): RosterCounts | null {
  const [counts, setCounts] = useState<{ teamId: number; data: RosterCounts } | null>(null);
  useEffect(() => {
    if (teamId == null) return;
    let cancelled = false;
    void teamsApi
      .teamRosterCountsGetRosterCounts(teamId)
      .then((res) => {
        if (!cancelled) setCounts({ teamId, data: res.data });
      })
      .catch(() => {
        // Leave the counts as dashes.
      });
    return () => {
      cancelled = true;
    };
  }, [teamId]);
  return counts != null && counts.teamId === teamId ? counts.data : null;
}

/** The active-roster limit: 26, or 28 in September (an MLB rule, not a count). */
export function activeRosterLimit(today = new Date()): number {
  return today.getMonth() === 8 ? 28 : 26;
}

/** Open 40-man spots. */
export function fortyManOpen(fortyMan: number): number {
  return Math.max(0, 40 - fortyMan);
}

export interface IlCounts {
  total: number;
  sixty: number;
}

export function useInjuredList(teamId: number | null, pollMs: number): IlCounts | null {
  const [il, setIl] = useState<{ teamId: number; data: IlCounts } | null>(null);
  useEffect(() => {
    if (teamId == null) return;
    let cancelled = false;
    const load = (): void => {
      void transactionsApi
        .transactionsGetInjuredList(teamId)
        .then((res) => {
          // Injured lists only: the endpoint also returns the away lists
          // (paternity, bereavement, restricted), which aren't "On the IL".
          const items = (res.data as InjuredListDto).items.filter((i) => i.ilType != null);
          if (!cancelled)
            setIl({ teamId, data: { total: items.length, sixty: items.filter((i) => i.ilType === "60-day").length } });
        })
        .catch(() => {
          // Keep the last count; a dash if none.
        });
    };
    load();
    const id = window.setInterval(load, pollMs);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [teamId, pollMs]);
  return il != null && il.teamId === teamId ? il.data : null;
}

// ── Off-season hero (§3b) ───────────────────────────────────────────────────

/** World Series → Opening Day: the hero shows 40-man · Free agency · Moves. */
export function isOffseasonHero(s: LeagueStatusDto): boolean {
  return s.phase === "offseason" || s.phase === "preseason";
}

/**
 * The World Series the off-season counts from. `worldSeriesEnd` is this
 * season's, null through the preseason; `lastWorldSeriesEnd` carries last
 * season's then.
 */
export function offseasonSince(s: LeagueStatusDto): string | null {
  return s.dates.lastWorldSeriesEnd ?? s.dates.worldSeriesEnd;
}

const ELECTED_FREE_AGENCY = /elected free agency/i;

export interface FreeAgency {
  signed: number;
  left: number;
}

/**
 * Free agency since the World Series (§3b), over the tab's rows (§2, so
 * major-league signings and major-league players only): signings to this
 * club, and elected free agency (MLB files the club he LEFT as `toTeam`).
 */
export function freeAgency(rows: readonly TransactionDto[], teamId: number, since: string): FreeAgency {
  let signed = 0;
  let left = 0;
  for (const r of rows) {
    if (r.date <= since || r.toTeam?.id !== teamId) continue;
    if (r.type === "signing") signed++;
    else if (ELECTED_FREE_AGENCY.test(r.description)) left++;
  }
  return { signed, left };
}
