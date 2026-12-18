/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import type { TransactionDto } from "@bitslinger21/scorebook-client";

// Shared by Home's Transactions section and the team page's Transactions tab
// (PROMPT_home_transactions.md §4d, PROMPT_team_transactions.md §5c): moves
// newest first, grouped by effective date, shown in pages of up to 20 moves
// that never split a day.

/** Moves per list page; the day that crosses it is kept whole. */
export const TX_MAX = 20;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** "Dec 2" from a YYYY-MM-DD (or ISO datetime) without a timezone shift. */
export function monDay(iso: string): string {
  const [, m, d] = iso.slice(0, 10).split("-").map(Number);
  return `${MONTHS[m - 1]} ${d}`;
}

/** "Friday" from a YYYY-MM-DD. */
export function weekday(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return DAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}

/** "Dec 5" for one day, "Nov 18 – 24" within a month, "Nov 25 – Dec 1" across two. */
export function dayRange(from: string, to: string): string {
  const a = monDay(from);
  const b = monDay(to);
  if (a === b) return a;
  return a.split(" ")[0] === b.split(" ")[0] ? `${a} – ${b.split(" ")[1]}` : `${a} – ${b}`;
}

/** "Garrett Stallings" → "GS". */
export function initials(name: string): string {
  return name
    .split(" ")
    .map((w) => w[0])
    .slice(0, 2)
    .join("");
}

export function addDays(ymd: string, days: number): string {
  const [y, m, d] = ymd.slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

export interface TxDay {
  date: string;
  rows: TransactionDto[];
}

export interface TxPage {
  days: TxDay[];
  n: number;
}

export function groupByDay(rows: readonly TransactionDto[]): TxDay[] {
  const days: TxDay[] = [];
  for (const r of rows) {
    const last = days[days.length - 1];
    if (last != null && last.date === r.date) last.rows.push(r);
    else days.push({ date: r.date, rows: [r] });
  }
  return days;
}

/** Rows (newest first) → pages of whole days, each reaching `max` moves or the end. */
export function txPages(rows: readonly TransactionDto[], max = TX_MAX): TxPage[] {
  const pages: TxPage[] = [];
  let cur: TxPage | null = null;
  for (const day of groupByDay(rows)) {
    if (cur == null || cur.n >= max) {
      cur = { days: [], n: 0 };
      pages.push(cur);
    }
    cur.days.push(day);
    cur.n += day.rows.length;
  }
  return pages;
}

/** The page's dates, oldest – newest. */
export function pageRange(p: TxPage): string {
  return dayRange(p.days[p.days.length - 1].date, p.days[0].date);
}

/** What a list shows with `count` pages open. */
export interface TxPaged {
  /** The open pages are complete (false while their rows are still loading). */
  ready: boolean;
  shown: TxPage[];
  /** All complete pages loaded so far (for jumps past the open ones). */
  pages: TxPage[];
  /** What Show older adds; null when nothing older, or while it's still loading. */
  next: TxPage | null;
  /** More API pages are needed before `shown` and `next` are complete. */
  needMore: boolean;
}

/**
 * Pages over `rows` (already filtered, newest first). `more`: older rows
 * exist that aren't loaded yet. A page is only closed once a later (older)
 * day has loaded after it, or the feed has ended: a day can straddle two
 * API pages.
 */
export function txPaged(rows: readonly TransactionDto[], more: boolean, count: number): TxPaged {
  const all = txPages(rows);
  const closed = more ? all.length - 1 : all.length;
  const ready = closed >= count || !more;
  return {
    ready,
    shown: ready ? all.slice(0, count) : [],
    pages: all.slice(0, Math.max(0, closed)),
    next: closed > count ? all[count] : null,
    needMore: more && closed <= count,
  };
}

/** A paged list's open-page count: Show older appends one; a new `resetKey` returns to page 1. */
export interface TxPageCount {
  count: number;
  showOlder: () => void;
  backToLatest: () => void;
  /** Open pages through page `n` (1-based), never closing any. */
  showThrough: (n: number) => void;
}

export function useTxPageCount(resetKey: string): TxPageCount {
  const [count, setCount] = useState(1);
  const [prevKey, setPrevKey] = useState(resetKey);
  if (prevKey !== resetKey) {
    setPrevKey(resetKey);
    setCount(1);
  }
  return {
    count,
    showOlder: useCallback(() => setCount((c) => c + 1), []),
    backToLatest: useCallback(() => setCount(1), []),
    showThrough: useCallback((n: number) => setCount((c) => Math.max(c, n)), []),
  };
}

/** A paginated, newest-first feed of moves, refreshed on a timer. */
export interface TxFeed {
  status: "loading" | "ok" | "error";
  rows: TransactionDto[];
  /** Older rows exist that aren't loaded yet. */
  more: boolean;
  reload: () => void;
  /** Fetch the next API page (no-op while one is in flight or none remain). */
  loadMore: () => void;
}

export interface TxSource {
  /** One API page; `cursor` undefined for the first. */
  page: (cursor?: string) => Promise<{ items: TransactionDto[]; nextCursor: string | null }>;
  /** Changes when the query changes: a fresh load. */
  key: string;
  pollMs: number;
  /** Load every page, not just on request (the team tab's month links need the whole season). */
  eager?: boolean;
}

/**
 * Loads `source` an API page at a time: the first on load, then older ones
 * when the list asks (`loadMore`), or all of them when `eager`. A refresh
 * reloads as deep as the list has been read, so the open pages stay put.
 * `source` null: nothing to load yet.
 */
export function useTxFeed(source: TxSource | null): TxFeed {
  const [status, setStatus] = useState<TxFeed["status"]>("loading");
  const [rows, setRows] = useState<TransactionDto[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const gen = useRef(0);
  const busy = useRef(false);
  const depth = useRef(0);
  useEffect(() => {
    depth.current = rows.length;
  }, [rows]);

  const page = source?.page;
  const key = source?.key;
  const pollMs = source?.pollMs;
  const eager = source?.eager ?? false;
  const pageRef = useRef(page);
  useEffect(() => {
    pageRef.current = page;
  }, [page]);

  const load = useCallback(
    (fresh: boolean): void => {
      const fetchPage = pageRef.current;
      if (fetchPage == null) return;
      const my = ++gen.current;
      busy.current = true;
      if (fresh) {
        setStatus("loading");
        setRows([]);
        setCursor(null);
      }
      void (async () => {
        try {
          const out: TransactionDto[] = [];
          let next: string | null = null;
          const want = fresh ? 1 : depth.current;
          do {
            const res = await fetchPage(next ?? undefined);
            if (my !== gen.current) return;
            out.push(...res.items);
            next = res.nextCursor;
            // Eager: show each page as it lands on a fresh load.
            if (fresh && eager) {
              setRows([...out]);
              setCursor(next);
              setStatus("ok");
            }
          } while (next != null && (eager || out.length < want));
          setRows(out);
          setCursor(next);
          setStatus("ok");
        } catch {
          // Never show stale data as current.
          if (my === gen.current) setStatus("error");
        } finally {
          if (my === gen.current) busy.current = false;
        }
      })();
    },
    [eager],
  );

  // A fresh load when the query changes; the timer refreshes in place.
  useEffect(() => {
    if (key == null) return;
    const g = gen; // cleanup bumps it so an in-flight load is ignored
    load(true);
    return () => {
      g.current++;
    };
  }, [load, key]);
  useEffect(() => {
    if (key == null || pollMs == null) return;
    const id = window.setInterval(() => load(false), pollMs);
    return () => window.clearInterval(id);
  }, [load, key, pollMs]);

  const loadMore = useCallback((): void => {
    const fetchPage = pageRef.current;
    if (fetchPage == null || cursor == null || busy.current) return;
    const my = gen.current;
    busy.current = true;
    void fetchPage(cursor)
      .then((res) => {
        if (my !== gen.current) return;
        setRows((r) => [...r, ...res.items]);
        setCursor(res.nextCursor);
      })
      .catch(() => {
        if (my === gen.current) setStatus("error");
      })
      .finally(() => {
        if (my === gen.current) busy.current = false;
      });
  }, [cursor]);

  return { status, rows, more: cursor != null, reload: () => load(true), loadMore };
}

/** Ask the feed for older pages while the list needs them. */
export function useLoadWhile(feed: TxFeed, needMore: boolean): void {
  const { loadMore } = feed;
  const loaded = feed.rows.length;
  useEffect(() => {
    if (needMore) loadMore();
  }, [needMore, loaded, loadMore]);
}
