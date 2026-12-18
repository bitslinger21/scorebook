/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import { useSyncExternalStore } from "react";
import { KEEP_DAYS, MAX_ROWS, type FollowAlert, type FollowSetting } from "./followAlerts";

// Follow alerts live on the device with the follows (PROMPT_follow_alerts.md
// §3, §6, §7): the tray rows (7 days, ≤ 30), which moves were already seen
// (so a catch-up never repeats one, or brings back a removed row), the
// server time to catch up from, and the setting. A tiny external store, like
// utils/following.ts, so the bell, the provider and Following → Manage share it.

const KEY = "br-follow-alerts";

interface State {
  items: FollowAlert[]; // newest first
  seen: Record<string, number>; // tx id → when seen (ms), pruned with the rows
  lastAt: string | null; // server time of the last event or catch-up
  setting: FollowSetting;
}

const EMPTY: State = { items: [], seen: {}, lastAt: null, setting: "all" };

function read(): State {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw == null) return EMPTY;
    const p = JSON.parse(raw) as Partial<State>;
    return prune({
      items: Array.isArray(p.items) ? p.items.map((a) => ({ ...a, landed: true })) : [],
      seen: p.seen != null && typeof p.seen === "object" ? p.seen : {},
      lastAt: typeof p.lastAt === "string" ? p.lastAt : null,
      setting: p.setting === "deals" || p.setting === "off" ? p.setting : "all",
    });
  } catch {
    return EMPTY;
  }
}

function prune(s: State, now = Date.now()): State {
  const cut = now - KEEP_DAYS * 86_400_000;
  const items = s.items.filter((a) => new Date(a.at).getTime() >= cut - 86_400_000).slice(0, MAX_ROWS);
  const seen: Record<string, number> = {};
  for (const [id, t] of Object.entries(s.seen)) if (t >= cut - 86_400_000) seen[id] = t;
  return { ...s, items, seen };
}

let state: State = read();
const listeners = new Set<() => void>();

function set(next: State): void {
  state = next;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // In-memory still works for this session.
  }
  for (const l of listeners) l();
}

export const followAlertStore = {
  get: (): State => state,
  subscribe(fn: () => void): () => void {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
  isSeen: (txId: string): boolean => state.seen[txId] != null,
  /** Mark moves seen (whether or not they made an alert). */
  see(txIds: readonly string[]): void {
    if (txIds.length === 0) return;
    const now = Date.now();
    const seen = { ...state.seen };
    for (const id of txIds) seen[id] ??= now;
    set({ ...state, seen });
  },
  /** New rows; a row whose move is already in the tray is skipped. */
  add(alerts: readonly FollowAlert[]): void {
    const keys = new Set(state.items.map((a) => a.key));
    const fresh = alerts.filter((a) => !keys.has(a.key));
    if (fresh.length === 0) return;
    const items = [...fresh, ...state.items].sort((a, b) => b.at.localeCompare(a.at));
    set(prune({ ...state, items }));
  },
  land(key: string): void {
    set({ ...state, items: state.items.map((a) => (a.key === key ? { ...a, landed: true } : a)) });
  },
  markAllRead(): void {
    if (!state.items.some((a) => !a.read)) return;
    set({ ...state, items: state.items.map((a) => (a.read ? a : { ...a, read: true })) });
  },
  remove(key: string): void {
    set({ ...state, items: state.items.filter((a) => a.key !== key) });
  },
  clear(): void {
    set({ ...state, items: state.items.filter((a) => !a.landed) });
  },
  setLastAt(at: string): void {
    if (state.lastAt != null && state.lastAt >= at) return;
    set({ ...state, lastAt: at });
  },
  setSetting(setting: FollowSetting): void {
    set({ ...state, setting });
  },
};

export function useFollowAlertState(): State {
  return useSyncExternalStore(followAlertStore.subscribe, followAlertStore.get);
}

/** The tray's rows under the current setting (landed only). */
export function visibleFollowAlerts(s: State): FollowAlert[] {
  if (s.setting === "off") return [];
  return s.items.filter((a) => a.landed && (s.setting === "all" || a.deal));
}
