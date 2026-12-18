/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import { useCallback, useEffect, useState } from "react";
import type { PlayerTransactionDto } from "@bitslinger21/scorebook-client";
import { transactionsApi } from "../../api/baseballApiClient";
import { TEAMS, type TeamInfo } from "../../utils/teams";

// Player → History → Moves (PROMPT_player_moves.md): the data, the career path
// and the year grouping. Pure apart from the fetch hook.

const TEAM_BY_ID = new Map<number, TeamInfo>(Object.values(TEAMS).map((t) => [t.id, t]));
export const teamById = (id: number | null | undefined): TeamInfo | undefined => (id != null ? TEAM_BY_ID.get(id) : undefined);

export const LEVEL_NAME: Readonly<Record<string, string>> = {
  ROK: "Rookie",
  A: "Single-A",
  "A+": "High-A",
  AA: "Double-A",
  AAA: "Triple-A",
};
const CLIMB = ["ROK", "A", "A+", "AA", "AAA"];

export type PathStep =
  | { kind: "level"; level: string; from: number }
  | { kind: "club"; id: number; from: number; to: number | null }
  | { kind: "fa"; from: number };

const electedFa = (r: PlayerTransactionDto): boolean => /elected free agency/i.test(r.description);

/** A move in November or December counts toward the next season. */
export function moveSeason(iso: string): number {
  const [y, m] = iso.split("-").map(Number);
  return m >= 11 ? y + 1 : y;
}

/**
 * §3: the climb (first year at each minor-league level assigned to before the
 * debut), then one step per big-league club, then Free agent when the latest
 * move is elected free agency. `rows` newest first; `debut` YYYY-MM-DD or null.
 */
export function careerPath(rows: readonly PlayerTransactionDto[], debut: string | null): PathStep[] {
  const old = rows.slice().reverse();
  const first = new Map<string, number>();
  for (const r of old) {
    const l = r.toTeam?.level;
    if (r.type !== "assignment" || l == null || !CLIMB.includes(l) || first.has(l)) continue;
    if (debut != null && r.date >= debut) continue;
    first.set(l, Number(r.date.slice(0, 4)));
  }
  const path: PathStep[] = CLIMB.filter((l) => first.has(l)).map((l) => ({ kind: "level", level: l, from: first.get(l) ?? 0 }));
  if (debut == null) return path;

  const debutYr = Number(debut.slice(0, 4));
  const clubs: { kind: "club"; id: number; from: number; to: number | null }[] = [];
  for (const r of old) {
    if (r.toTeam == null || r.toTeam.level !== "MLB" || electedFa(r)) continue;
    const cur = clubs[clubs.length - 1];
    if (cur != null && cur.id === r.toTeam.id) continue;
    clubs.push({ kind: "club", id: r.toTeam.id, from: Math.max(moveSeason(r.date), debutYr), to: null });
  }
  clubs.forEach((c, i) => { c.to = i + 1 < clubs.length ? clubs[i + 1].from - 1 : null; });
  // A club he left before playing a season there (e.g. a 40-man prospect traded
  // before his debut) would end before it starts: not a step.
  const kept = clubs.filter((c) => c.to == null || c.to >= c.from);
  const latest = rows[0];
  if (kept.length > 0 && latest != null && electedFa(latest)) {
    const s = moveSeason(latest.date);
    kept[kept.length - 1].to = s - 1;
    return [...path, ...kept, { kind: "fa", from: s }];
  }
  return [...path, ...kept];
}

/** `2018` · `2016–18` · `2024–`. */
export function stepYears(s: PathStep): string {
  if (s.kind !== "club") return String(s.from);
  if (s.to == null) return `${s.from}–`;
  if (s.to <= s.from) return String(s.from);
  return `${s.from}–${String(s.to).slice(2)}`;
}

export interface YearGroup {
  year: string;
  rows: PlayerTransactionDto[];
}

export function groupByYear(rows: readonly PlayerTransactionDto[]): YearGroup[] {
  const out: YearGroup[] = [];
  for (const r of rows) {
    const y = r.date.slice(0, 4);
    const g = out[out.length - 1];
    if (g != null && g.year === y) g.rows.push(r);
    else out.push({ year: y, rows: [r] });
  }
  return out;
}

/** "Drafted by Tampa Bay · 2015" from the draft-pick signing (not a Rule 5 pick). */
export function draftedBy(rows: readonly PlayerTransactionDto[]): string | null {
  const d = rows.find((r) => r.type === "draft" && !/rule 5/i.test(r.description) && r.toTeam != null);
  const club = teamById(d?.toTeam?.id);
  if (d == null || club == null) return null;
  const city = club.name.endsWith(` ${club.short}`) ? club.name.slice(0, -club.short.length - 1) : club.name;
  return `Drafted by ${city} · ${d.date.slice(0, 4)}`;
}

// Session cache: the backend caches 10 min and refreshes a career weekly.
const cache = new Map<number, PlayerTransactionDto[]>();

export type MovesState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ok"; rows: PlayerTransactionDto[] };

export function useMoves(mlbId: number | null): { state: MovesState; retry: () => void } {
  const [n, setN] = useState(0);
  const [state, setState] = useState<{ id: number | null; s: MovesState }>({ id: null, s: { status: "loading" } });
  useEffect(() => {
    if (mlbId == null) return;
    const hit = cache.get(mlbId);
    if (hit != null) {
      setState({ id: mlbId, s: { status: "ok", rows: hit } });
      return;
    }
    let cancelled = false;
    setState({ id: mlbId, s: { status: "loading" } });
    transactionsApi
      .transactionsGetPlayer(mlbId)
      .then((res) => {
        const rows = res.data.items ?? [];
        cache.set(mlbId, rows);
        if (!cancelled) setState({ id: mlbId, s: { status: "ok", rows } });
      })
      .catch(() => { if (!cancelled) setState({ id: mlbId, s: { status: "error" } }); });
    return () => { cancelled = true; };
  }, [mlbId, n]);
  const retry = useCallback(() => setN((x) => x + 1), []);
  return { state: state.id === mlbId ? state.s : { status: "loading" }, retry };
}
