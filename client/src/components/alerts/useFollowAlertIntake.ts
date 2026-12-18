/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import { useEffect, useRef } from "react";
import type { TransactionDto, TransactionsNewEventDto } from "@bitslinger21/scorebook-client";
import { transactionsApi } from "../../api/baseballApiClient";
import { getSocket } from "../../realtime/useRealtimeGame";
import { useFollowing, type FollowedEntity } from "../../utils/following";
import { TEAMS } from "../../utils/teams";
import { buildAlerts, recentEnough, type FollowAlert, type FollowIdSets } from "./followAlerts";
import { followAlertStore } from "./followAlertStore";

// Where follow alerts come from (PROMPT_follow_alerts.md §1, §7):
//  - live: the `transactions:new` socket event on /realtime;
//  - catch-up: GET /api/transactions/since?at={last seen} on app start and
//    on every reconnect. Catch-up rows land in the tray quietly, never as a
//    pop-up.
// A burst gives at most one pop-up (the first big one), and only when
// `canPop()` says nothing else is showing (a live story wins).

function idSets(following: readonly FollowedEntity[]): FollowIdSets {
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

/**
 * Is a followed player's signing with a new club? His club before it is
 * the club on his previous move; re-signing with it is tray-only. Unknown →
 * not new (a missed pop-up beats a wrong one).
 */
async function newClubSignings(txs: readonly TransactionDto[]): Promise<Set<string>> {
  const out = new Set<string>();
  await Promise.all(
    txs.map(async (tx) => {
      try {
        const res = await transactionsApi.transactionsGetPlayer(tx.player.mlbId, "trade,signing,roster", "mlb");
        const items = res.data.items;
        const i = items.findIndex((r) => r.id === tx.id);
        const prev = (i >= 0 ? items.slice(i + 1) : items.filter((r) => r.date < tx.date)).find(
          (r) => (r.toTeam ?? r.fromTeam) != null,
        );
        const prevClub = prev != null ? (prev.toTeam ?? prev.fromTeam)?.id : undefined;
        if (prevClub != null && prevClub !== tx.toTeam?.id) out.add(tx.id);
      } catch {
        // Unknown: tray only.
      }
    }),
  );
  return out;
}

export function useFollowAlertIntake({
  canPop,
  onPop,
  onLanded,
}: {
  canPop: () => boolean;
  onPop: (a: FollowAlert) => void;
  onLanded: () => void;
}): void {
  const following = useFollowing();
  const followRef = useRef(following);
  followRef.current = following;
  const cb = useRef({ canPop, onPop, onLanded });
  cb.current = { canPop, onPop, onLanded };

  useEffect(() => {
    let cancelled = false;
    // One burst at a time, so two can't both claim the same moves.
    let chain: Promise<void> = Promise.resolve();

    const intake = (items: readonly TransactionDto[], at: string, live: boolean): void => {
      chain = chain.then(async () => {
        const fresh = items.filter((t) => !followAlertStore.isSeen(t.id) && recentEnough(t.date));
        followAlertStore.see(items.map((t) => t.id));
        followAlertStore.setLastAt(at);
        const f = idSets(followRef.current);
        const setting = followAlertStore.get().setting;
        if (fresh.length === 0 || setting === "off" || (f.players.size === 0 && f.teams.size === 0)) return;
        const signings = fresh.filter((t) => t.type === "signing" && f.players.has(t.player.mlbId));
        const newClub = live && signings.length > 0 ? await newClubSignings(signings) : new Set<string>();
        if (cancelled) return;
        const alerts = buildAlerts(fresh, f, setting, (t) => newClub.has(t.id), at, live);
        if (alerts.length === 0) return;
        const popper = live ? alerts.find((a) => a.big && a.pop != null) : undefined;
        const pop = popper != null && cb.current.canPop() ? popper : undefined;
        followAlertStore.add(alerts.map((a) => (a === pop ? { ...a, landed: false } : a)));
        if (pop != null) cb.current.onPop(pop);
        // The bell pulses once for what landed now (catch-up lands quietly).
        if (live && alerts.some((a) => a !== pop)) cb.current.onLanded();
      });
    };

    const catchUp = (): void => {
      const last = followAlertStore.get().lastAt;
      if (last == null) {
        // First run: nothing to catch up on; start from now.
        followAlertStore.setLastAt(new Date().toISOString());
        return;
      }
      void transactionsApi
        .transactionsGetSince(last)
        .then((res) => {
          if (!cancelled) intake(res.data.items, res.data.at, false);
        })
        .catch(() => {
          // Try again on the next reconnect.
        });
    };

    const onNew = (ev: TransactionsNewEventDto): void => {
      if (ev?.items != null) intake(ev.items, ev.at ?? new Date().toISOString(), true);
    };

    const socket = getSocket();
    socket.on("transactions:new", onNew);
    socket.on("connect", catchUp);
    if (socket.connected) catchUp();
    return () => {
      cancelled = true;
      socket.off("transactions:new", onNew);
      socket.off("connect", catchUp);
    };
  }, []);
}
