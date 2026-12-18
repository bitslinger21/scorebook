/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import { useMemo } from "react";
import type { LeagueStatusDto, TransactionDto } from "@bitslinger21/scorebook-client";
import { transactionsApi } from "../../api/baseballApiClient";
import { TEAMS, type TeamInfo } from "../../utils/teams";
import type { FollowedEntity } from "../../utils/following";
import {
  addDays,
  monDay,
  pageRange,
  txPaged,
  useLoadWhile,
  useTxFeed,
  useTxPageCount,
  type TxFeed,
  type TxPage,
  type TxPaged,
  type TxSource,
} from "../../components/transactions/txPaging";

// Home Transactions data (PROMPT_home_transactions.md §2). Rows come only from
// GET /api/transactions with its default filters (major-league moves plus
// majors ⇄ minors, no injuries); nothing is filtered further here except the
// header's own Trades & signings / All / Your follows control.

export type TxFilter = "all" | "deals" | "mine";

export interface TxWindow {
  mode: "off" | "deadline";
  from: string | null; // YYYY-MM-DD, inclusive
  to: string | null;
}

const PAGE = 200; // the API's max page
const OFF_POLL_MS = 5 * 60_000;
const DEADLINE_POLL_MS = 60_000;

/**
 * Whether the section shows, and over which dates (§1, §2a). From league
 * status only, never from the client's clock.
 */
export function txWindow(s: LeagueStatusDto): TxWindow | null {
  if (s.tradeDeadlineWindow && s.dates.tradeDeadline != null) {
    return { mode: "deadline", from: addDays(s.dates.tradeDeadline, -14), to: addDays(s.dates.tradeDeadline, 3) };
  }
  if (s.phase === "offseason" || s.phase === "preseason") {
    // In the preseason this season's worldSeriesEnd is null: the off-season began after last season's.
    // (worldSeriesEnd: an API from before lastWorldSeriesEnd existed.)
    const ws = s.dates.lastWorldSeriesEnd ?? s.dates.worldSeriesEnd;
    return { mode: "off", from: ws != null ? addDays(ws, 1) : null, to: null };
  }
  return null;
}

/** The range's moves, newest first, an API page at a time; polled (§2b). */
export function useTransactions(w: TxWindow | null): TxFeed {
  const from = w?.from ?? undefined;
  const to = w?.to ?? undefined;
  const pollMs = w == null ? null : w.mode === "deadline" ? DEADLINE_POLL_MS : OFF_POLL_MS;
  const source = useMemo<TxSource | null>(
    () =>
      pollMs == null
        ? null
        : {
            key: `${from ?? ""}|${to ?? ""}`,
            pollMs,
            page: (c?: string) =>
              transactionsApi.transactionsGetLeague(from, to, undefined, undefined, PAGE, c).then((r) => r.data),
          },
    [from, to, pollMs],
  );
  return useTxFeed(source);
}

export interface TxList {
  view: TxPaged | null; // null until the feed has loaded
  count: number;
  showOlder: () => void;
  backToLatest: () => void;
}

/**
 * Pages shown under the filter (§4d), held by Home so the header summary
 * fills in while the section is closed. Show older appends a page; changing
 * the filter returns to page 1; older API pages load when needed.
 */
export function useTxList(feed: TxFeed, filter: TxFilter, f: FollowIds): TxList {
  const pc = useTxPageCount(filter);
  const view = feed.status === "ok" ? txPaged(applyFilter(feed.rows, filter, f), feed.more, pc.count) : null;
  useLoadWhile(feed, view?.needMore ?? false);
  return { view, count: pc.count, showOlder: pc.showOlder, backToLatest: pc.backToLatest };
}

// ── Clubs and follows: always by MLB team id, never by abbreviation ─────────
// (the API sends "SD" where other sources say "SDP"; ids agree everywhere).

const TEAM_BY_ID = new Map<number, TeamInfo>(Object.values(TEAMS).map((t) => [t.id, t]));

export function teamById(id: number | null | undefined): TeamInfo | undefined {
  return id != null ? TEAM_BY_ID.get(id) : undefined;
}

export interface FollowIds {
  teams: Set<number>;
  players: Set<number>;
}

export function followIds(following: readonly FollowedEntity[]): FollowIds {
  const teams = new Set<number>();
  const players = new Set<number>();
  for (const f of following) {
    if (f.kind === "team") {
      const id = TEAMS[f.id]?.id;
      if (id != null) teams.add(id);
    } else {
      const id = Number(f.id);
      if (Number.isFinite(id)) players.add(id);
    }
  }
  return { teams, players };
}

/** Your follows: a followed club on either side, or the player himself. */
export function involves(r: TransactionDto, f: FollowIds): boolean {
  return (
    (r.fromTeam != null && f.teams.has(r.fromTeam.id)) ||
    (r.toTeam != null && f.teams.has(r.toTeam.id)) ||
    f.players.has(r.player.mlbId)
  );
}

export function applyFilter(rows: readonly TransactionDto[], filter: TxFilter, f: FollowIds): TransactionDto[] {
  if (filter === "deals") return rows.filter((r) => r.type === "trade" || r.type === "signing");
  if (filter === "mine") return rows.filter((r) => involves(r, f));
  return [...rows];
}

const NOUN: Record<TxFilter, [string, string]> = {
  deals: ["trade or signing", "trades & signings"],
  all: ["move", "moves"],
  mine: ["move involving your follows", "moves involving your follows"],
};

/** The header summary (§3): the first page under the filter; null while loading or after a failure. */
export function txSummary(feed: TxFeed, s: LeagueStatusDto, f: FollowIds, filter: TxFilter): string | null {
  if (feed.status !== "ok") return null;
  const view = txPaged(applyFilter(feed.rows, filter, f), feed.more, 1);
  if (!view.ready) return null;
  const lock = s.lockout.active && s.lockout.since != null ? `Frozen · MLB lockout since ${monDay(s.lockout.since)}` : null;
  const first: TxPage | undefined = view.shown.at(0);
  const latest =
    first != null ? [`Latest: ${pageRange(first)}`, `${first.n} ${NOUN[filter][first.n === 1 ? 0 : 1]}`] : ["No moves yet"];
  return [lock, ...latest].filter((x) => x != null).join(" · ");
}
