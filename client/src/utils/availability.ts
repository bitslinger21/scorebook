/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import { useEffect, useMemo, useState } from "react";
import type { PlayerStatusDto, UnavailableEntryDto } from "@bitslinger21/scorebook-client";
import { playersApi, transactionsApi } from "../api/baseballApiClient";
import type { StatusPillModel } from "../components/primitives/StatusPill";
import { monDay } from "../components/transactions/txPaging";

// Availability for the UI (PROMPT_unavailable.md): pills and fact lines from
// GET /team/:id/injured-list, /player/:id/status and /players/status.

export type UnavailableList = UnavailableEntryDto["list"];

const LIST_LABEL: Record<UnavailableList, string> = {
  "60-day": "60-day IL",
  "15-day": "15-day IL",
  "10-day": "10-day IL",
  "7-day": "7-day IL",
  "day-to-day": "Day-to-day",
  paternity: "Paternity list",
  bereavement: "Bereavement list",
  restricted: "Restricted list",
};

const LEVEL_NAME: Record<string, string> = {
  AAA: "Triple-A",
  AA: "Double-A",
  "A+": "High-A",
  A: "Single-A",
  ROK: "Rookie",
};

const HOW: Record<string, string> = { optioned: "Optioned", outrighted: "Outrighted", assigned: "Assigned" };

export const isAwayList = (l: UnavailableList): boolean => l === "paternity" || l === "bereavement" || l === "restricted";

/** Today as YYYY-MM-DD in the user's time zone. */
export function localToday(now = new Date()): string {
  const p = (n: number): string => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

/** "out for the season" when the club says so (expectedReturn is club-given text or a date). */
function outForSeason(e: UnavailableEntryDto): boolean {
  return e.expectedReturn != null && /season/i.test(e.expectedReturn);
}

function expectedText(e: UnavailableEntryDto): string | null {
  if (e.expectedReturn == null) return null;
  return /^\d{4}-\d{2}-\d{2}$/.test(e.expectedReturn) ? monDay(e.expectedReturn) : e.expectedReturn;
}

export function entryPill(e: UnavailableEntryDto, withDetail = false): StatusPillModel {
  return {
    tone: isAwayList(e.list) ? "away" : "il",
    label: LIST_LABEL[e.list],
    detail: withDetail && !isAwayList(e.list) ? e.injury : null,
    title: [LIST_LABEL[e.list], e.injury, e.eligibleOn != null ? `eligible ${monDay(e.eligibleOn)}` : null]
      .filter((x) => x != null && x !== "")
      .join(" · "),
  };
}

/** Team card right column (§2). */
export function returnText(e: UnavailableEntryDto, today: string): string {
  if (e.list === "restricted") return "Indefinite";
  if (e.list === "day-to-day") return "—";
  if (isAwayList(e.list)) return e.eligibleOn != null ? monDay(e.eligibleOn) : "—";
  const expected = expectedText(e);
  if (expected != null) return outForSeason(e) ? "Out for season" : expected;
  if (e.eligibleOn == null) return "—";
  return e.eligibleOn <= today ? "Eligible now" : `Eligible ${monDay(e.eligibleOn)}`;
}

/** Team card meta line (§2). */
export function entryMeta(e: UnavailableEntryDto): string {
  const pos = e.player.pos;
  if (isAwayList(e.list)) return [pos, `since ${monDay(e.since)}`].filter(Boolean).join(" · ");
  if (e.list === "day-to-day") return [pos, e.injury, "not on the IL"].filter(Boolean).join(" · ");
  return [pos, e.injury, `since ${monDay(e.since)}`].filter(Boolean).join(" · ");
}

/** The player page's status line (§3): pill and facts; null when active or not shown. */
export function playerStatusLine(
  s: PlayerStatusDto | null,
  followed: boolean,
): { pill: StatusPillModel; facts: string } | null {
  if (s == null) return null;
  if (s.kind === "unavailable" && s.entry != null) {
    const e = s.entry;
    const since = `Since ${monDay(e.since)}`;
    let facts: string;
    if (e.list === "day-to-day") facts = `${since} · not on the injured list`;
    else if (e.list === "restricted") facts = since;
    else if (isAwayList(e.list)) facts = e.eligibleOn != null ? `${since} · back by ${monDay(e.eligibleOn)}` : since;
    else {
      const parts = [since];
      if (e.eligibleOn != null) parts.push(`eligible to return ${monDay(e.eligibleOn)}`);
      if (outForSeason(e)) parts.push("out for the season");
      else if (expectedText(e) != null) parts.push(`expected back ${expectedText(e)}`);
      facts = parts.join(" · ");
    }
    return { pill: entryPill(e, true), facts };
  }
  if (s.kind === "minors" && s.level != null) {
    const how = s.how != null ? HOW[s.how] : "Assigned";
    const facts = [s.since != null ? `${how} ${monDay(s.since)}` : how, followed ? "still followed" : null]
      .filter(Boolean)
      .join(" · ");
    return { pill: minorsPill(s), facts };
  }
  return null;
}

export function minorsPill(s: PlayerStatusDto): StatusPillModel {
  return {
    tone: "minors",
    label: LEVEL_NAME[s.level ?? ""] ?? s.level ?? "Minors",
    detail: s.teamName,
    title: s.teamName,
  };
}

/** Following row (§4): the pill (no detail) and the facts that replace the row's first line. */
export function followStatus(s: PlayerStatusDto | undefined): { pill: StatusPillModel; facts: string } | null {
  if (s == null) return null;
  if (s.kind === "unavailable" && s.entry != null) {
    const e = s.entry;
    let facts: string;
    if (e.list === "restricted") facts = `Since ${monDay(e.since)}`;
    else if (isAwayList(e.list)) facts = e.eligibleOn != null ? `Back by ${monDay(e.eligibleOn)}` : `Since ${monDay(e.since)}`;
    else if (e.list === "day-to-day") facts = [e.injury, "not on the IL"].filter(Boolean).join(" · ");
    else {
      const elig = e.eligibleOn != null ? `eligible ${monDay(e.eligibleOn)}` : null;
      facts = [e.injury, elig].filter(Boolean).join(" · ") || LIST_LABEL[e.list];
      facts = facts.charAt(0).toUpperCase() + facts.slice(1);
    }
    return { pill: { ...entryPill(e), detail: null }, facts };
  }
  if (s.kind === "minors" && s.level != null) {
    const how = s.how != null ? HOW[s.how] : "Assigned";
    const facts = [s.since != null ? `${how} ${monDay(s.since)}` : how, s.teamName].filter(Boolean).join(" · ");
    return { pill: { ...minorsPill(s), detail: null }, facts };
  }
  return null;
}

/** GET /player/:mlbId/status */
export function usePlayerStatus(mlbId: number | null): PlayerStatusDto | null {
  const [state, setState] = useState<{ id: number; s: PlayerStatusDto } | null>(null);
  useEffect(() => {
    if (mlbId == null) return;
    let cancelled = false;
    transactionsApi
      .transactionsGetPlayerStatus(mlbId)
      .then((res) => {
        if (!cancelled) setState({ id: mlbId, s: res.data });
      })
      .catch(() => {
        // No line rather than a wrong one.
      });
    return () => {
      cancelled = true;
    };
  }, [mlbId]);
  return state != null && state.id === mlbId ? state.s : null;
}

/** GET /players/status?ids= (≤ 50), keyed by mlbId. */
export function usePlayerStatuses(ids: readonly number[], enabled = true): Record<string, PlayerStatusDto> {
  const key = useMemo(() => [...new Set(ids)].sort((a, b) => a - b).slice(0, 50).join(","), [ids]);
  const [state, setState] = useState<{ key: string; data: Record<string, PlayerStatusDto> } | null>(null);
  useEffect(() => {
    if (!enabled || key === "") return;
    let cancelled = false;
    playersApi
      .playersGetStatuses(key)
      .then((res) => {
        if (!cancelled) setState({ key, data: res.data as Record<string, PlayerStatusDto> });
      })
      .catch(() => {
        // No pills rather than wrong ones.
      });
    return () => {
      cancelled = true;
    };
  }, [key, enabled]);
  return state != null && state.key === key && enabled ? state.data : {};
}

/** GET /team/:id/injured-list/count for each club, keyed by team id. */
export function useTeamIlCounts(teamIds: readonly number[], enabled = true): Record<number, number> {
  const key = useMemo(() => [...new Set(teamIds)].sort((a, b) => a - b).join(","), [teamIds]);
  const [state, setState] = useState<{ key: string; data: Record<number, number> } | null>(null);
  useEffect(() => {
    if (!enabled || key === "") return;
    let cancelled = false;
    const ids = key.split(",").map(Number);
    void Promise.all(
      ids.map((id) =>
        transactionsApi
          .transactionsGetInjuredListCount(id)
          .then((r) => [id, r.data.il] as const)
          .catch(() => null),
      ),
    ).then((rows) => {
      if (cancelled) return;
      const data: Record<number, number> = {};
      for (const r of rows) if (r != null) data[r[0]] = r[1];
      setState({ key, data });
    });
    return () => {
      cancelled = true;
    };
  }, [key, enabled]);
  return state != null && state.key === key && enabled ? state.data : {};
}

/** GET /team/:id/injured-list */
export function useTeamUnavailable(teamId: number | null): { status: "loading" | "ok" | "error"; items: UnavailableEntryDto[] } {
  const [state, setState] = useState<{ id: number; status: "ok" | "error"; items: UnavailableEntryDto[] } | null>(null);
  useEffect(() => {
    if (teamId == null) return;
    let cancelled = false;
    transactionsApi
      .transactionsGetInjuredList(teamId)
      .then((res) => {
        if (!cancelled) setState({ id: teamId, status: "ok", items: res.data.items });
      })
      .catch(() => {
        if (!cancelled) setState({ id: teamId, status: "error", items: [] });
      });
    return () => {
      cancelled = true;
    };
  }, [teamId]);
  return state != null && state.id === teamId ? state : { status: "loading", items: [] };
}
