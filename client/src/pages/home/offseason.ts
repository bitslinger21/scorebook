/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import type { LeagueCalendarEventDto, LeagueStatusDto, OffseasonDto } from "@bitslinger21/scorebook-client";
import { monDay } from "../../components/transactions/txPaging";
import { leagueApi } from "../../api/baseballApiClient";

// Home · Off-season data (PROMPT_home_offseason.md): GET /api/league/offseason,
// shown World Series → Opening Day. Day counts use the user's local date.

const REFRESH_MS = 15 * 60_000; // the endpoint's own cache

export type SpringMilestone = NonNullable<OffseasonDto["spring"]>["milestones"][number];

export interface OffseasonFeed {
  status: "loading" | "ok" | "error";
  data: OffseasonDto | null;
  reload: () => void;
}

/** Shown while league status says off-season or preseason (§1). */
export function showOffseason(s: LeagueStatusDto | null): boolean {
  return s != null && (s.phase === "offseason" || s.phase === "preseason");
}

export function useOffseason(enabled: boolean): OffseasonFeed {
  const [status, setStatus] = useState<OffseasonFeed["status"]>("loading");
  const [data, setData] = useState<OffseasonDto | null>(null);
  const gen = useRef(0);

  const load = useCallback((showLoading: boolean): void => {
    const my = ++gen.current;
    if (showLoading) setStatus("loading");
    leagueApi
      .offseasonGet()
      .then((res) => {
        if (my !== gen.current) return;
        setData(res.data);
        setStatus("ok");
      })
      .catch(() => {
        // Never show stale counts as current (§4).
        if (my === gen.current) setStatus("error");
      });
  }, []);

  useEffect(() => {
    if (!enabled) return;
    const g = gen;
    load(true);
    const id = window.setInterval(() => load(false), REFRESH_MS);
    return () => {
      g.current++;
      window.clearInterval(id);
    };
  }, [enabled, load]);

  return { status, data, reload: () => load(true) };
}

/** Today as YYYY-MM-DD in the user's time zone. */
export function localToday(now = new Date()): string {
  const p = (n: number): string => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

/** Whole days from `from` to `to` (YYYY-MM-DD). */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to.slice(0, 10)) - Date.parse(from.slice(0, 10))) / 86_400_000);
}

/** "37 days" / "1 day". */
export function dayCount(n: number): string {
  return `${n} ${n === 1 ? "day" : "days"}`;
}

/** The next real (non-approximate) spring milestone after today. */
export function nextMilestone(
  milestones: readonly SpringMilestone[] | undefined,
  today: string,
): SpringMilestone | null {
  return (milestones ?? []).find((m) => !m.approximate && m.date > today) ?? null;
}

/** Lockout day n, counting `since` as day 1 (Dec 2 → Dec 13 is day 12). */
export function lockoutDay(since: string, today: string): number {
  return daysBetween(since, today) + 1;
}

/** The lockout date while one is active: live league status first, then the payload. */
export function activeLockoutSince(s: LeagueStatusDto | null, d: OffseasonDto | null): string | null {
  if (s != null) return s.lockout.active ? (s.lockout.since ?? d?.labor.since ?? null) : null;
  return d?.labor.since ?? null;
}

/** The Hall of Fame card is shown until induction day or Opening Day, whichever comes first. */
export function hallOfFameShown(d: OffseasonDto, today: string): boolean {
  const h = d.hallOfFame;
  if (h == null) return false;
  const openingDay = d.spring?.milestones.find((m) => m.key === "openingDay")?.date;
  return today < h.inductionDate && (openingDay == null || today < openingDay);
}

/** The closed header's summary (§1): up to three parts. */
export function offseasonSummary(feed: OffseasonFeed, s: LeagueStatusDto | null, today: string, now = new Date()): string | null {
  if (feed.status === "loading") return "Loading…";
  if (feed.status === "error" || feed.data == null) return "Couldn't load off-season updates";
  const d = feed.data;
  const since = activeLockoutSince(s, d);
  const parts: string[] = [];
  if (since != null) parts.push(`Lockout day ${lockoutDay(since, today)}`);
  else if (d.awards != null) parts.push(`${d.awards.season} awards`);
  const h = d.hallOfFame;
  if (h != null && hallOfFameShown(d, today)) {
    if (h.elected != null) parts.push(`Hall of Fame: ${h.elected.length} elected`);
    else if (now.getTime() < Date.parse(h.resultsAt)) {
      const n = daysBetween(today, localToday(new Date(h.resultsAt)));
      parts.push(n <= 0 ? "Hall of Fame results today" : `Hall of Fame results in ${dayCount(n)}`);
    }
  }
  const next = nextMilestone(d.spring?.milestones, today);
  if (next != null) parts.push(`${next.label} in ${dayCount(daysBetween(today, next.date))}`);
  return parts.length > 0 ? parts.join(" · ") : null;
}

export type OffseasonCardKey = "labor" | "awards" | "hof" | "spring" | "keydates";

/** Which cards show, in order (§2); empty → the section hides. */
export function offseasonCardKeys(d: OffseasonDto, s: LeagueStatusDto | null, today: string): OffseasonCardKey[] {
  const keys: OffseasonCardKey[] = [];
  if (activeLockoutSince(s, d) != null) keys.push("labor");
  if (d.awards != null) keys.push("awards");
  if (hallOfFameShown(d, today)) keys.push("hof");
  if (d.spring != null && d.spring.milestones.length > 0) keys.push("spring");
  if (keyDates(s).length > 0) keys.push("keydates");
  return keys;
}

/**
 * The Key dates card's rows (rev 2 §3e): league calendar entries from the
 * World Series end through the next Opening Day, oldest first.
 */
export function keyDates(s: LeagueStatusDto | null): LeagueCalendarEventDto[] {
  if (s == null) return [];
  const from = s.dates.lastWorldSeriesEnd ?? s.dates.worldSeriesEnd;
  if (from == null) return [];
  const after = s.calendar.filter((e) => e.date > from);
  const opening = after
    .filter((e) => e.id.startsWith("opening-day-"))
    .map((e) => e.date)
    .sort()[0];
  return after
    .filter((e) => opening == null || e.date <= opening)
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** A label without a trailing " · Nov 20" for its own date (the card shows the date). */
export function keyDateLabel(e: LeagueCalendarEventDto): string {
  const suffix = ` · ${monDay(e.date)}`;
  return e.label.endsWith(suffix) ? e.label.slice(0, -suffix.length) : e.label;
}
