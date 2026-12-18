/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import { useEffect, useState } from "react";
import type { CampDto } from "@bitslinger21/scorebook-client";
import { teamsApi } from "../../api/baseballApiClient";

// The club's spring camp (PROMPT_team_spring.md): GET /api/team/:teamId/camp.
// It answers 404 outside the camp window (before Jan 1 / the first invitee,
// after Opening Day), which hides the Spring tab. Fetched once per club per
// session and shared by every team tab.

export type CampState = { status: "loading" } | { status: "none" } | { status: "error" } | { status: "ok"; camp: CampDto };

const cache = new Map<number, Promise<CampState>>();

function loadCamp(teamId: number): Promise<CampState> {
  let p = cache.get(teamId);
  if (p == null) {
    p = teamsApi
      .campGet(teamId)
      .then((res): CampState => ({ status: "ok", camp: res.data }))
      .catch((err: { response?: { status?: number } }): CampState => {
        if (err.response?.status === 404) return { status: "none" };
        cache.delete(teamId); // a failure isn't remembered
        return { status: "error" };
      });
    cache.set(teamId, p);
  }
  return p;
}

export function useCamp(teamId: number | null): CampState {
  const [state, setState] = useState<{ id: number; s: CampState } | null>(null);
  useEffect(() => {
    if (teamId == null) return;
    let cancelled = false;
    void loadCamp(teamId).then((s) => {
      if (!cancelled) setState({ id: teamId, s });
    });
    return () => {
      cancelled = true;
    };
  }, [teamId]);
  return state != null && state.id === teamId ? state.s : { status: "loading" };
}
