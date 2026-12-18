/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import { useEffect, useState } from "react";
import type { LeagueStatusDto } from "@bitslinger21/scorebook-client";
import { leagueApi } from "../../api/baseballApiClient";
import { getSocket } from "../../realtime/useRealtimeGame";
import { readSession, writeSession } from "./sessionCache";

// League status (PROMPT_home_transactions.md §1): season phase, deadline
// window, lockout and calendar, from GET /api/league/status. Fetched on every
// load (the `league:status` socket event does not fire on connect) and kept
// for the session, so a return visit draws the right state at once. Later
// changes arrive as `league:status` on the /realtime namespace.

const CACHE_KEY = "br-home-league-status";

export function useLeagueStatus(): LeagueStatusDto | null {
  const [status, setStatus] = useState<LeagueStatusDto | null>(() => readSession<LeagueStatusDto>(CACHE_KEY));

  useEffect(() => {
    let cancelled = false;
    const apply = (s: LeagueStatusDto): void => {
      if (cancelled) return;
      setStatus(s);
      writeSession(CACHE_KEY, s);
    };
    void leagueApi
      .leagueGetStatus()
      .then((res) => apply(res.data))
      .catch(() => {
        // Keep the session copy, if any; with none, season-dependent parts stay held.
      });
    const socket = getSocket();
    socket.on("league:status", apply);
    return () => {
      cancelled = true;
      socket.off("league:status", apply);
    };
  }, []);

  return status;
}
