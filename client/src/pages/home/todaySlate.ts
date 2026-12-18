/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import { useEffect, useState } from "react";
import { gamesApi } from "../../api/baseballApiClient";
import { readSession, writeSession } from "./sessionCache";

// The Today's games card in In the news (PROMPT_home_accordion.md §3a):
// today's schedule counted as over / in progress / yet to start.

export interface TodaySlate {
  final: number;
  live: number;
  scheduled: number;
}

const SLATE_REFRESH_MS = 60_000;

export function todayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

const SLATE_CACHE_KEY = "br-home-slate";

function cachedSlate(): TodaySlate | null {
  const c = readSession<{ date: string; slate: TodaySlate }>(SLATE_CACHE_KEY);
  return c != null && c.date === todayIso() ? c.slate : null;
}

// Fetched alongside the postseason data, not after it, so the season resolves
// in one round trip (§5a).
export function useTodaySlate(): TodaySlate | null {
  const [slate, setSlate] = useState<TodaySlate | null>(cachedSlate);

  useEffect(() => {
    let cancelled = false;
    const load = (): void => {
      void gamesApi
        .gamesListByDate(todayIso())
        .then((res) => {
          if (cancelled) return;
          const s: TodaySlate = { final: 0, live: 0, scheduled: 0 };
          for (const g of res.data ?? []) {
            if (g?.status === "final") s.final++;
            else if (g?.status === "live") s.live++;
            else if (g != null) s.scheduled++;
          }
          setSlate(s);
          writeSession(SLATE_CACHE_KEY, { date: todayIso(), slate: s });
        })
        .catch(() => {
          // Leave whatever was last successfully loaded.
        });
    };
    load();
    const id = window.setInterval(load, SLATE_REFRESH_MS);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, []);

  return slate;
}

const WORDS = [
  "zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten",
  "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen", "twenty",
];

function word(n: number): string {
  return WORDS[n] ?? String(n);
}

function cap(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

// "Seven games are scheduled for today. Three are already over, three are in
// progress and one has yet to start." Numbers written out in words.
export function slateSentence(s: TodaySlate): string {
  const total = s.final + s.live + s.scheduled;
  if (total === 0) return "No games are scheduled for today.";
  const first = total === 1 ? "One game is scheduled for today." : `${cap(word(total))} games are scheduled for today.`;

  const buckets: [number, string, string][] = [
    [s.final, "is already over", "are already over"],
    [s.live, "is in progress", "are in progress"],
    [s.scheduled, "has yet to start", "have yet to start"],
  ];
  const parts = buckets.filter(([n]) => n > 0);
  if (parts.length === 1) {
    const [, one, many] = parts[0];
    return `${first} ${total === 1 ? `It ${one}` : `All ${word(total)} ${many}`}.`;
  }
  const phrases = parts.map(([n, one, many]) => `${word(n)} ${n === 1 ? one : many}`);
  const joined = `${phrases.slice(0, -1).join(", ")} and ${phrases[phrases.length - 1]}`;
  return `${first} ${cap(joined)}.`;
}
