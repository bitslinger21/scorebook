/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import "./DailyGamesPage.css";
import { useRealtimeGame } from "../realtime/useRealtimeGame";
import { useRealtimeDailyGames, type DailyGameStatusWire } from "../realtime/useRealtimeDailyGames";

import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { useNavigate } from "react-router-dom";

import type { GameViewDto } from "@bitslinger21/scorebook-client";
import { gamesApi } from "../api/baseballApiClient";
import { PageTitle } from "../components/primitives/PageTitle";
import { BrandHeader } from "../components/primitives/BrandHeader";
import { Segmented } from "../components/primitives/Segmented";
import { BroadcastLine } from "../components/primitives/BroadcastLine";
import { ScoringWidget } from "./dailyGames/ScoringWidget";
import { GameCardFinal } from "./dailyGames/GameCardFinal";
import { GameCardUpcoming } from "./dailyGames/GameCardUpcoming";
import { teamLogo } from "../utils/mlbAssets";

const DATE_STORAGE_KEY = "br-selected-date";

type TeamMeta = {
  displayName?: string | null;
  logoUrl?: string | null;
  primaryColorHex?: string | null;
};

function getTodayIso(): string {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function prettyDate(iso: string): string {
  const parts = iso.split("-");
  const y = Number(parts[0]);
  const m = Number(parts[1]);
  const d = Number(parts[2]);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
}

function getPageTitle(iso: string): string {
  const today = getTodayIso();
  if (iso === today) return "Today's games";
  const dt = new Date(iso + "T12:00:00");
  const selMs = dt.getTime();
  const todayMs = new Date(today + "T12:00:00").getTime();
  const diffDays = Math.round((selMs - todayMs) / 86_400_000);
  if (diffDays === 1) return "Tomorrow's games";
  if (diffDays >= 2 && diffDays <= 6) {
    return `${dt.toLocaleDateString("en-US", { weekday: "long" })}'s games`;
  }
  const weekday = dt.toLocaleDateString("en-US", { weekday: "long" });
  const month = dt.toLocaleDateString("en-US", { month: "long" });
  const day = dt.getDate();
  return `Games for ${weekday}, ${month} ${day}`;
}

function getAwayMeta(g: GameViewDto): TeamMeta | null {
  return (g.awayTeamMeta as TeamMeta | null | undefined) ?? null;
}

function getHomeMeta(g: GameViewDto): TeamMeta | null {
  return (g.homeTeamMeta as TeamMeta | null | undefined) ?? null;
}

function getScores(g: GameViewDto): { away: number | null; home: number | null } {
  const away = typeof (g.awayScore as unknown) === "number" ? (g.awayScore as unknown as number) : null;
  const home = typeof (g.homeScore as unknown) === "number" ? (g.homeScore as unknown as number) : null;

  const ls = g.linescore;
  const away2 = away ?? (typeof (ls?.away?.runs as unknown) === "number" ? (ls!.away!.runs as unknown as number) : null);
  const home2 = home ?? (typeof (ls?.home?.runs as unknown) === "number" ? (ls!.home!.runs as unknown as number) : null);

  return { away: away2, home: home2 };
}

function formatStartTime(g: GameViewDto): string {
  const startTimeUtc = g.startTimeUtc ?? null;
  if (!startTimeUtc) return "—";
  const d = new Date(startTimeUtc);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

function getVenueText(g: GameViewDto): string | null {
  const snapshot = (g.snapshot as Record<string, unknown> | null | undefined) ?? null;
  if (snapshot == null) return null;
  const venue = typeof snapshot.venue === "string" ? snapshot.venue : null;
  const city = typeof snapshot.city === "string" ? snapshot.city : null;
  const state = typeof snapshot.state === "string" ? snapshot.state : null;
  if (venue != null && city != null && state != null) return `${venue} — ${city}, ${state}`;
  if (venue != null && city != null) return `${venue} — ${city}`;
  return venue;
}

function getInningNumber(g: GameViewDto): number | null {
  return typeof (g.inning as unknown) === "number"
    ? (g.inning as unknown as number)
    : typeof (g.currentInning as unknown) === "number"
      ? (g.currentInning as unknown as number)
      : typeof (g.linescore?.currentInning as unknown) === "number"
        ? (g.linescore!.currentInning as unknown as number)
        : null;
}

// Half can arrive on any of several fields depending on which code path populated
// this game object (top-level enum, top-level legacy booleans/strings, or nested
// under linescore) — check every one rather than trusting a single field name.
function getHalf(g: GameViewDto): 'top' | 'bottom' | null {
  const gAny = g as unknown as Record<string, unknown>;
  const ls = (g.linescore ?? null) as Record<string, unknown> | null;

  if (g.half === 'top') return 'top';
  if (g.half === 'bottom') return 'bottom';

  const topLevelHalfInning = gAny.halfInning;
  if (typeof topLevelHalfInning === 'string') {
    const v = topLevelHalfInning.toLowerCase();
    if (v === 'top') return 'top';
    if (v === 'bottom' || v === 'bot') return 'bottom';
  }

  if (typeof gAny.isTopInning === 'boolean') return gAny.isTopInning ? 'top' : 'bottom';

  if (ls != null) {
    if (typeof ls.isTopInning === 'boolean') return ls.isTopInning ? 'top' : 'bottom';
    const nestedHalfInning = ls.inningHalf;
    if (typeof nestedHalfInning === 'string') {
      const v = nestedHalfInning.toLowerCase();
      if (v === 'top') return 'top';
      if (v === 'bottom' || v === 'bot') return 'bottom';
    }
  }

  return null;
}

function ordinal(n: number): string {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`;
}

function mapPhaseToStatus(phase: DailyGameStatusWire["phase"]): string {
  switch (phase) {
    case "LIVE": return "live";
    case "FINAL": return "final";
    case "DELAYED": return "delayed";
    case "POSTPONED": return "postponed";
    case "SUSPENDED": return "suspended";
    case "CANCELLED": return "cancelled";
    default: return "scheduled";
  }
}

function applyDailyOverride(g: GameViewDto, ws: DailyGameStatusWire | undefined): GameViewDto {
  if (ws == null) return g;
  const ls = g.linescore ?? {};
  const forceLiveId = import.meta.env.DEV ? new URLSearchParams(window.location.search).get("forceLive") : null;
  const statusOverridden = forceLiveId != null && g.providerGameId === forceLiveId;
  return {
    ...g,
    status: statusOverridden ? g.status : mapPhaseToStatus(ws.phase) as GameViewDto["status"],
    awayScore: ws.awayScore ?? g.awayScore,
    homeScore: ws.homeScore ?? g.homeScore,
    detailedState: (ws.detailedState ?? (g as unknown as Record<string, unknown>).detailedState) as never,
    inning: (ws.inning ?? (g as unknown as Record<string, unknown>).inning) as never,
    half: (ws.half ?? g.half) as GameViewDto["half"],
    outs: (ws.outs ?? (g as unknown as Record<string, unknown>).outs) as never,
    linescore: {
      ...ls,
      away: { ...(ls.away ?? {}), runs: ws.awayScore ?? ls.away?.runs },
      home: { ...(ls.home ?? {}), runs: ws.homeScore ?? ls.home?.runs },
      currentInning: ws.inning ?? ls.currentInning,
      isTopInning: ws.half === "top" ? true : ws.half === "bottom" ? false : ls.isTopInning,
      inningHalf: ws.half === "top" ? "Top" : ws.half === "bottom" ? "Bottom" : ls.inningHalf,
      outs: ws.outs ?? (ls as unknown as Record<string, unknown>).outs,
    },
  } as unknown as GameViewDto;
}

function withBadgeTestOverrides(g: GameViewDto): GameViewDto {
  if (!import.meta.env.DEV) return g;
  const params = new URLSearchParams(window.location.search);
  const forceLiveId = params.get("forceLive");
  if (forceLiveId != null && g.providerGameId === forceLiveId) {
    return { ...g, status: "live" as GameViewDto["status"] };
  }
  if (params.get("badgeTest") !== "1") return g;
  const providerGameId = g.providerGameId ?? null;
  if (providerGameId == null || providerGameId === "") return g;
  if (providerGameId.endsWith("7") || providerGameId.endsWith("9")) {
    return {
      ...g,
      status: "live" as GameViewDto["status"],
      currentInning: 8,
      isTopInning: true,
      linescore: { away: { runs: 2, hits: 0 }, home: { runs: 3, hits: 7 }, currentInning: 8, inningHalf: "Top", isTopInning: true },
    } as unknown as GameViewDto;
  }
  if (providerGameId.endsWith("1") || providerGameId.endsWith("3")) {
    return {
      ...g,
      status: "live" as GameViewDto["status"],
      currentInning: 10,
      isTopInning: false,
      linescore: { away: { runs: 4, hits: 9 }, home: { runs: 5, hits: 10 }, currentInning: 10, inningHalf: "Bot", isTopInning: false },
    } as unknown as GameViewDto;
  }
  return g;
}

function teamBase(meta: TeamMeta | null, abbr: string | null | undefined) {
  return {
    name: meta?.displayName ?? abbr ?? "?",
    abbr: abbr ?? "?",
    logoUrl: teamLogo(meta?.logoUrl),
    primaryColor: meta?.primaryColorHex ?? "var(--color-text-faint)",
  };
}

export default function DailyGamesPage() {
  const [games, setGames] = useState<readonly GameViewDto[]>([]);
  const [apiHydratedDate, setApiHydratedDate] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [minimizedWidgets, setMinimizedWidgets] = useState<Record<string, boolean>>({});
  const [minimizingWidgets, setMinimizingWidgets] = useState<Record<string, boolean>>({});
  const [restoringWidgets, setRestoringWidgets] = useState<Record<string, boolean>>({});
  const widgetWrapRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const dockChipRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const navigate = useNavigate();

  function handleMinimize(id: string) {
    setMinimizingWidgets(m => ({ ...m, [id]: true }));
    requestAnimationFrame(() => {
      const wrapEl = widgetWrapRefs.current[id];
      const chipEl = dockChipRefs.current[id];
      if (wrapEl && chipEl) {
        const wRect = wrapEl.getBoundingClientRect();
        const cRect = chipEl.getBoundingClientRect();
        wrapEl.style.setProperty('--tw-tx', `${cRect.left - wRect.left}px`);
        wrapEl.style.setProperty('--tw-ty', `${cRect.top  - wRect.top}px`);
        wrapEl.style.setProperty('--tw-sx', `${cRect.width  / wRect.width}`);
        wrapEl.style.setProperty('--tw-sy', `${cRect.height / wRect.height}`);
        wrapEl.classList.add('dgp-widget-wrap--minimizing');
      }
      setTimeout(() => {
        setMinimizedWidgets(m => ({ ...m, [id]: true }));
        setMinimizingWidgets(m => ({ ...m, [id]: false }));
      }, 360);
    });
  }

  function handleRestore(id: string) {
    // Show widget (for measuring) and start chip fade-out via CSS transition
    setRestoringWidgets(m => ({ ...m, [id]: true }));
    setMinimizedWidgets(m => ({ ...m, [id]: false }));
    requestAnimationFrame(() => {
      const wrapEl = widgetWrapRefs.current[id];
      const chipEl = dockChipRefs.current[id];
      if (wrapEl && chipEl) {
        const wRect = wrapEl.getBoundingClientRect();
        const cRect = chipEl.getBoundingClientRect();
        wrapEl.style.setProperty('--tw-tx', `${cRect.left - wRect.left}px`);
        wrapEl.style.setProperty('--tw-ty', `${cRect.top  - wRect.top}px`);
        wrapEl.style.setProperty('--tw-sx', `${cRect.width  / wRect.width}`);
        wrapEl.style.setProperty('--tw-sy', `${cRect.height / wRect.height}`);
        wrapEl.classList.add('dgp-widget-wrap--restoring');
      }
      setTimeout(() => {
        setRestoringWidgets(m => ({ ...m, [id]: false }));
        const wrapEl2 = widgetWrapRefs.current[id];
        if (wrapEl2) wrapEl2.classList.remove('dgp-widget-wrap--restoring');
      }, 360);
    });
  }

  const [selectedDate, setSelectedDate] = useState<string>(() => {
    try {
      const stored = window.localStorage.getItem(DATE_STORAGE_KEY);
      if (stored != null && stored !== "") return stored;
    } catch {
      // ignore
    }
    return getTodayIso();
  });

  useEffect(() => {
    try {
      window.localStorage.setItem(DATE_STORAGE_KEY, selectedDate);
    } catch {
      // ignore
    }
  }, [selectedDate]);

  useEffect((): void => {
    const loadGames = async (): Promise<void> => {
      try {
        setIsLoading(true);
        setError(null);
        setGames([]);
        setApiHydratedDate(null);
        const response = await gamesApi.gamesListByDate(selectedDate);
        setGames(response.data ?? []);
        setApiHydratedDate(selectedDate);
      } catch (e) {
        setError("Failed to load games.");
        console.error(e);
      } finally {
        setIsLoading(false);
      }
    };
    void loadGames();
  }, [selectedDate]);

  const safeGames: readonly GameViewDto[] = (games ?? []).filter(
    (g: GameViewDto | undefined | null): g is GameViewDto => g != null,
  );

  // kept dormant — watching plumbing for future multi-game feature
  useRealtimeGame(null);
  const gameOverrides = useRealtimeDailyGames(selectedDate);

  const displayedGames: readonly GameViewDto[] = useMemo(() => {
    const activeOverrides = apiHydratedDate === selectedDate ? gameOverrides : new Map<string, DailyGameStatusWire>();
    // Badge test must run LAST: applyDailyOverride unconditionally overwrites status/inning
    // from the real-time daily snapshot, which exists for every scheduled game (not just
    // live ones) — running it after withBadgeTestOverrides silently clobbered the fake
    // "live" status the instant the socket delivered its first snapshot.
    return safeGames.map((g) =>
      withBadgeTestOverrides(applyDailyOverride(g, activeOverrides.get(g.providerGameId ?? ""))),
    );
  }, [safeGames, gameOverrides, apiHydratedDate, selectedDate]);

  const liveGames = useMemo(
    () => displayedGames.filter((g) => (g.status as string) === "live"),
    [displayedGames],
  );

  const finalGames = useMemo(
    () => displayedGames.filter((g) => (g.status as string) === "final"),
    [displayedGames],
  );

  const upcomingGames = useMemo(
    () => displayedGames.filter((g) => (g.status as string) !== "live" && (g.status as string) !== "final"),
    [displayedGames],
  );

  const shiftDate = (deltaDays: number): void => {
    const base = selectedDate || getTodayIso();
    const [yearStr, monthStr, dayStr] = base.split("-");
    const year = Number(yearStr);
    const month = Number(monthStr);
    const day = Number(dayStr);
    if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) {
      setSelectedDate(getTodayIso());
      return;
    }
    const d = new Date(year, month - 1, day);
    d.setDate(d.getDate() + deltaDays);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    setSelectedDate(`${yyyy}-${mm}-${dd}`);
  };

  const handleDateChange = (event: ChangeEvent<HTMLInputElement>): void => {
    const value = event.target.value;
    if (value == null || value === "") return;
    setSelectedDate(value);
  };

  const subtitle =
    safeGames.length > 0
      ? `${prettyDate(selectedDate)} · ${safeGames.length} game${safeGames.length === 1 ? "" : "s"}`
      : prettyDate(selectedDate);

  return (
    <>
      <BrandHeader active="games" />
      <section className="page-container">
      <PageTitle
        title={getPageTitle(selectedDate)}
        subtitle={subtitle}
        subtitleRight={
          <div className="date-controls">
            <button type="button" className="join-btn" onClick={() => shiftDate(-1)}>← Prev</button>
            {selectedDate !== getTodayIso() && (
              <button type="button" className="join-btn" onClick={() => setSelectedDate(getTodayIso())}>
                Today
              </button>
            )}
            <input type="date" value={selectedDate} onChange={handleDateChange} />
            <button type="button" className="join-btn" onClick={() => shiftDate(1)}>Next →</button>
          </div>
        }
      />

      {/* Scores | Highlights — two views of one date (PROMPT_highlights_page.md §1). */}
      <div className="daily-games__view-switch">
        <Segmented
          items={["Scores", "Highlights"]}
          active={0}
          onClick={(i) => i === 1 && navigate(`/games/highlights?date=${encodeURIComponent(selectedDate)}`)}
          size="sm"
        />
      </div>

      {isLoading && (
        <div className="status-banner status-banner--loading">Loading games…</div>
      )}
      {error !== null && (
        <div className="status-banner status-banner--error">Failed to load games. Details: {error}</div>
      )}
      {!isLoading && error === null && safeGames.length === 0 && (
        <div className="status-banner status-banner--empty">No games scheduled for this date.</div>
      )}
      <div className="dgp-content">
        {liveGames.length > 0 && (
          <div className="dgp-section">
            <div className="dgp-section__label">Live now · {liveGames.length}</div>
            {liveGames.some(g => { const id = g.providerGameId ?? ''; return minimizedWidgets[id] || minimizingWidgets[id] || restoringWidgets[id]; }) && (
              <div className={`dgp-dock${liveGames.filter(g => { const id = g.providerGameId ?? ''; return minimizedWidgets[id] || minimizingWidgets[id] || restoringWidgets[id]; }).every(g => !!minimizingWidgets[g.providerGameId ?? '']) ? ' dgp-dock--measuring-only' : ''}`}>
                {liveGames.filter(g => { const id = g.providerGameId ?? ''; return minimizedWidgets[id] || minimizingWidgets[id] || restoringWidgets[id]; }).map(g => {
                  const id = g.providerGameId ?? '';
                  const measuring = !!minimizingWidgets[id];
                  const restoring = !!restoringWidgets[id];
                  const scores = getScores(g);
                  const awayMeta = getAwayMeta(g);
                  const homeMeta = getHomeMeta(g);
                  const half: 'top' | 'bottom' | null = getHalf(g);
                  const halfArrow = half === 'top' ? '▲' : half === 'bottom' ? '▼' : '';
                  const inningNum = getInningNumber(g);
                  const halfWord = half === 'top' ? 'Top' : half === 'bottom' ? 'Bottom' : null;
                  const halfInningPhrase = halfWord != null && inningNum != null
                    ? `${halfWord} of the ${ordinal(inningNum)}`
                    : null;
                  const chipAriaLabel =
                    `${g.awayAbbr ?? '?'} ${scores.away ?? '—'}, ${g.homeAbbr ?? '?'} ${scores.home ?? '—'}` +
                    (halfInningPhrase != null ? ` — ${halfInningPhrase.toLowerCase()}.` : '.') +
                    ' Restore widget.';
                  return (
                    <button
                      key={id}
                      ref={el => { dockChipRefs.current[id] = el; }}
                      className="dgp-dock-chip"
                      style={(measuring || restoring) ? { opacity: 0, pointerEvents: 'none' } : undefined}
                      onClick={() => handleRestore(id)}
                      aria-label={chipAriaLabel}
                    >
                      <div className="dgp-dock-chip__teams">
                        <div className="dgp-dock-chip__row dgp-dock-chip__row--away">
                          {teamLogo(awayMeta?.logoUrl) != null && <img src={teamLogo(awayMeta?.logoUrl)!} alt={g.awayAbbr ?? ''} className="dgp-dock-chip__logo" />}
                          <span className="num">{scores.away ?? '—'}</span>
                        </div>
                        <div className="dgp-dock-chip__row dgp-dock-chip__row--home">
                          {teamLogo(homeMeta?.logoUrl) != null && <img src={teamLogo(homeMeta?.logoUrl)!} alt={g.homeAbbr ?? ''} className="dgp-dock-chip__logo dgp-dock-chip__logo--home" />}
                          <span className="num">{scores.home ?? '—'}</span>
                        </div>
                      </div>
                      <div className="dgp-dock-chip__inning" title={halfInningPhrase ?? undefined}>
                        <span className="num">{inningNum ?? '—'}</span>
                        {halfArrow && <span className="dgp-dock-chip__arrow" aria-hidden="true">{halfArrow}</span>}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
            <div className="dgp-grid dgp-grid--live">
              {liveGames.map((g) => {
                const awayMeta = getAwayMeta(g);
                const homeMeta = getHomeMeta(g);
                const scores = getScores(g);
                const ls = g.linescore;
                const half: 'top' | 'bottom' | null = getHalf(g);
                const outs: number =
                  typeof (g.outs as unknown) === 'number' ? (g.outs as unknown as number)
                  : typeof (ls?.outs as unknown) === 'number' ? (ls!.outs as unknown as number)
                  : 0;
                const ws = gameOverrides.get(g.providerGameId ?? '');
                const startUtc = ws?.startTimeUtc ?? (g.startTimeUtc as string | null | undefined) ?? null;
                const elapsedMinutes = startUtc != null
                  ? Math.max(0, Math.floor((Date.now() - new Date(startUtc).getTime()) / 60_000))
                  : null;
                // top = home pitches / away bats; bottom = away pitches / home bats
                const pitcherLogoUrl = teamLogo(half === 'top' ? homeMeta?.logoUrl : half === 'bottom' ? awayMeta?.logoUrl : null);
                const batterLogoUrl  = teamLogo(half === 'top' ? awayMeta?.logoUrl : half === 'bottom' ? homeMeta?.logoUrl : null);
                const pitcher = ws?.pitcherName
                  ? { name: ws.pitcherName, era: ws.pitcherEra ?? null, pc: ws.pitchCount ?? null, logoUrl: pitcherLogoUrl }
                  : null;
                const batter = ws?.batterName
                  ? { name: ws.batterName, avg: ws.batterAvg ?? null, ab: ws.batterAtBats ?? null, h: ws.batterHits ?? null, logoUrl: batterLogoUrl }
                  : null;
                const id = g.providerGameId ?? '';
                if (minimizedWidgets[id] && !minimizingWidgets[id] && !restoringWidgets[id]) return null;
                return (
                  <div
                    key={id}
                    ref={el => { widgetWrapRefs.current[id] = el; }}
                    className="dgp-widget-wrap"
                  >
                    <ScoringWidget
                      away={{ abbr: g.awayAbbr ?? '?', name: awayMeta?.displayName ?? g.awayAbbr ?? '?', logoUrl: awayMeta?.logoUrl ?? null }}
                      home={{ abbr: g.homeAbbr ?? '?', name: homeMeta?.displayName ?? g.homeAbbr ?? '?', logoUrl: homeMeta?.logoUrl ?? null }}
                      awayScore={scores.away}
                      homeScore={scores.home}
                      awayHits={ws?.awayHits ?? null}
                      homeHits={ws?.homeHits ?? null}
                      awayErrors={ws?.awayErrors ?? null}
                      homeErrors={ws?.homeErrors ?? null}
                      inning={getInningNumber(g)}
                      half={half}
                      balls={ws?.balls ?? 0}
                      strikes={ws?.strikes ?? 0}
                      outs={outs}
                      bases={{ first: ws?.on1 ?? false, second: ws?.on2 ?? false, third: ws?.on3 ?? false, runner1: ws?.runner1 ?? null, runner2: ws?.runner2 ?? null, runner3: ws?.runner3 ?? null }}
                      pitcher={pitcher}
                      batter={batter}
                      venue={ws?.venue ?? null}
                      elapsedMinutes={elapsedMinutes}
                      pitchMix={ws?.pitchMix ?? null}
                      winProb={ws?.winProb ?? null}
                      venueCity={ws?.city ?? null}
                      venueState={ws?.state ?? null}
                      fieldCard={ws?.fieldCard ?? null}
                      weather={ws?.weather ?? null}
                      startTimeUtc={ws?.startTimeUtc ?? null}
                      onEnter={() => { if (g.providerGameId != null) navigate(`/game/${g.providerGameId}`, { state: { gameStatus: g.status, from: "/games" } }); }}
                      onMinimize={() => handleMinimize(id)}
                    />
                    {/* TV networks on the left, "Enter game →" on the right. */}
                    <div className="dgp-widget-enter">
                      <BroadcastLine names={g.tvBroadcasts} />
                      <button
                        type="button"
                        className="dgp-widget-enter-btn"
                        onClick={() => { if (g.providerGameId != null) navigate(`/game/${g.providerGameId}`, { state: { gameStatus: g.status, from: "/games" } }); }}
                      >
                        Enter game →
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {finalGames.length > 0 && (
          <div className="dgp-section">
            <div className="dgp-section__label">Final · {finalGames.length}</div>
            <div className="dgp-grid dgp-grid--4">
              {finalGames.map((g) => {
                const scores = getScores(g);
                return (
                  <GameCardFinal
                    key={g.providerGameId}
                    away={{ ...teamBase(getAwayMeta(g), g.awayAbbr), score: scores.away }}
                    home={{ ...teamBase(getHomeMeta(g), g.homeAbbr), score: scores.home }}
                    venue={getVenueText(g)}
                    innings={getInningNumber(g)}
                    onEnter={() => { if (g.providerGameId != null) navigate(`/game/${g.providerGameId}`, { state: { gameStatus: g.status, from: "/games" } }); }}
                  />
                );
              })}
            </div>
          </div>
        )}

        {upcomingGames.length > 0 && (
          <div className="dgp-section">
            <div className="dgp-section__label">Upcoming · {upcomingGames.length}</div>
            <div className="dgp-grid dgp-grid--4">
              {upcomingGames.map((g) => (
                <GameCardUpcoming
                  key={g.providerGameId}
                  away={teamBase(getAwayMeta(g), g.awayAbbr)}
                  home={teamBase(getHomeMeta(g), g.homeAbbr)}
                  startTime={formatStartTime(g)}
                  venue={getVenueText(g)}
                  tvBroadcasts={g.tvBroadcasts}
                  onEnter={() => { if (g.providerGameId != null) navigate(`/game/${g.providerGameId}`, { state: { gameStatus: g.status, from: "/games" } }); }}
                />
              ))}
            </div>
          </div>
        )}
      </div>
      </section>
    </>
  );
}
