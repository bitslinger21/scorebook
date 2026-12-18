/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import { useState, useRef, useEffect, useCallback, type ReactElement } from "react";
import { Link } from "react-router-dom";
import type { GameViewDto } from "@bitslinger21/scorebook-client";
import type { PlayUpdate, Spray } from "../../realtime/types";
import type { AtBatState } from "../../components/AtBatCard/atBatTypes";
import type { BatterInfo } from "../../components/AtBatCard/atBatTypes";
import type { DueUpNext } from "./halfInningTransition";
import { Bases } from "../../components/primitives/Bases";
import { Headshot } from "../../components/primitives/Headshot";
import { OrderSpot } from "../../components/primitives/OrderSpot";
import { Pips } from "../../components/primitives/Pips";
import { ScorebookCell } from "../../components/primitives/ScorebookCell";
import { StrikeZone } from "../../components/primitives/StrikeZone";
import type { StrikeZoneDot } from "../../components/primitives/StrikeZone";
import { TeamDot } from "../../components/primitives/TeamDot";
import { TEAMS } from "../../utils/teams";
import { useBatterInfo } from "../../hooks/useBatterInfo";
import { ScorecardStartersSidebar } from "./ScorecardStartersSidebar";
import "./MatchupLeft.css";

function ordinal(n: number): string {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`;
}

const PITCH_COLORS: Record<string, string> = {
  FF: "#dc2626", FA: "#dc2626",
  SI: "#ea580c", FT: "#ea580c",
  SL: "#0891b2",
  CU: "#3b82f6", KC: "#3b82f6",
  CH: "#16a34a",
  FC: "#a3a3a3",
  SW: "#7c3aed", ST: "#7c3aed",
  FS: "#14b8a6",
  KN: "#f59e0b",
};

function pitchColor(code: string): string {
  return PITCH_COLORS[code.toUpperCase()] ?? "#75706a";
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function pitchToPercent(
  pitchX: number,
  pitchZ: number,
  szTop: number,
  szBottom: number,
): { x: number; y: number } {
  const halfPlate = 0.8333;
  const x = 50 + (pitchX / halfPlate) * 27;
  const zRange = szTop - szBottom;
  const y = zRange > 0 ? 12 + ((szTop - pitchZ) / zRange) * 54 : 39;
  return { x: clamp(x, 6, 94), y: clamp(y, 6, 94) };
}

function initials(name: string): string {
  return name.split(" ").map((w) => w[0] ?? "").join("").slice(0, 2).toUpperCase();
}

interface PAData {
  resultCode: string;
  basesReached: number;
  scored: boolean;
  inning: number;
  atBatIndex?: number;
  spray?: Spray; // F-006: where the ball went
}

// The last recorded stop for a runner tracked via runnerFinalBaseByAtBat — and
// whether that stop was a safe advance or a retirement (caught stealing, FC
// force). The map's `base` field is populated either way, so a caller must
// check `isOut` and route to ScorebookCell's `outAt` prop, not `finalBase` —
// otherwise an out renders as if it were a successful advance.
function lastRunnerStop(
  entries: ReadonlyArray<{ base: number; isOut?: boolean }> | undefined,
): { base?: number; isOut: boolean } {
  if (entries == null || entries.length === 0) return { isOut: false };
  const last = entries[entries.length - 1];
  return { base: last.base, isOut: last.isOut === true };
}

// A play that ends without the batter's plate appearance ending — a caught
// stealing or pickoff for the last out, a stolen base as its own play. The
// batter comes back up; it isn't one of his at-bats.
function isNonPA(result: string | undefined): boolean {
  return result === "CaughtStealing" || result === "Pickoff" || result === "StolenBase";
}

// The backend's playResult enum (poller.service.ts → PlayResult). Exact
// values first: substring checks alone misread "DoublePlay" as a double and
// "TriplePlay" as a triple. The substring fallbacks stay for raw strings.
function parsePA(result: string | undefined, inning: number, scorebookCode?: string): PAData {
  const base = (resultCode: string, basesReached: number, scored: boolean): PAData =>
    ({ resultCode, basesReached, scored, inning });
  if (result == null) return base("●", 0, false);
  switch (result) {
    case "Single": return base("1B", 1, false);
    case "Double": return base("2B", 2, false);
    case "Triple": return base("3B", 3, false);
    case "HomeRun": return base("HR", 4, true);
    case "Walk": return base("BB", 1, false);
    case "IntentionalWalk": return base("IBB", 1, false);
    case "HitByPitch": case "HBP": return base("HBP", 1, false);
    case "CatcherInterference": return base("CI", 1, false);
    case "Error": return base(scorebookCode ?? "E", 1, false);
    case "FieldersChoice": return base(scorebookCode ?? "FC", 1, false);
    case "Strikeout": return base(scorebookCode ?? "K", 0, false);
    case "SacFly": return base(scorebookCode ?? "SF", 0, false);
    case "SacBunt": return base(scorebookCode ?? "SH", 0, false);
    case "DoublePlay": return base(scorebookCode ?? "DP", 0, false);
    case "TriplePlay": return base(scorebookCode ?? "TP", 0, false);
    case "Groundout": case "Flyout": case "PopOut": case "Lineout": case "Out":
      // A forceout: the batter is safe at first on a fielder's choice (F-006 A2).
      if (scorebookCode === "FC") return base("FC", 1, false);
      return base(scorebookCode ?? "OUT", 0, false);
  }
  const r = result.toLowerCase().trim();
  if (r.includes("double play")) return base(scorebookCode ?? "DP", 0, false);
  if (r.includes("triple play")) return base(scorebookCode ?? "TP", 0, false);
  if (r.includes("single"))                                                 return base("1B",  1, false);
  if (r.includes("double"))                                                 return base("2B",  2, false);
  if (r.includes("triple"))                                                 return base("3B",  3, false);
  if (r.includes("home run") || r.includes("homerun"))                      return base("HR",  4, true);
  if (r.includes("intentional walk"))                                       return base("IBB", 1, false);
  if (r.includes("walk"))                                                   return base("BB",  1, false);
  if (r.includes("hit by pitch"))                                           return base("HBP", 1, false);
  if (r.includes("error"))                                                  return base("E",   1, false);
  if (r.includes("fielder"))                                                return base(scorebookCode ?? "FC", 1, false);
  if (r.includes("strikeout") || r.includes("struck out"))                  return base(scorebookCode ?? "K", 0, false);
  if (r.includes("out"))                                                    return base(scorebookCode ?? "OUT", 0, false);
  return base("●", 0, false);
}

interface MatchupLeftProps {
  game: GameViewDto;
  latest: PlayUpdate | null;
  currentAtBat: AtBatState | null;
  dueUpNext?: DueUpNext | null;
  completedAtBats: AtBatState[];
  batterInfo: BatterInfo | null;
  orderByBatter?: ReadonlyMap<number, number>;
  lineupsOpen?: boolean;
  onToggleLineups?: () => void;
  allCompletedAtBats?: AtBatState[];
  markerAtBatIndex?: number | null;
  onSeekToBat?: (atBatIndex: number) => void;
  scorecardOpen?: boolean;
  /** The 120ms pre-fade before the scorecard flip, in either direction. */
  scorecardFading?: boolean;
  /** Just back from the scorecard: the full card fades in (PROMPT_scorecard_transition §1). */
  scorecardReturning?: boolean;
  runnerFinalBaseByAtBat?: ReadonlyMap<number, ReadonlyArray<{ base: number; advancedByAtBatIndex?: number; isOut?: boolean }>>;
  /** Who's on each base right now — [1B, 2B, 3B] display names — for the Bases hover card. */
  currentOnBaseNames?: readonly [string | null, string | null, string | null];
}

type TeamMeta = { primaryColorHex?: string | null; logoUrl?: string | null };

export function MatchupLeft({
  game,
  latest,
  currentAtBat,
  dueUpNext = null,
  completedAtBats,
  batterInfo,
  orderByBatter,
  lineupsOpen = false,
  onToggleLineups,
  allCompletedAtBats,
  markerAtBatIndex,
  onSeekToBat,
  scorecardOpen = false,
  scorecardFading = false,
  scorecardReturning = false,
  runnerFinalBaseByAtBat,
  currentOnBaseNames,
}: MatchupLeftProps): ReactElement {
  // Scorebook row selection — null means "live cell selected" (default)
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);

  // Due-up tile slash lines — fixed 3 hook calls (Rules of Hooks; dueUpNext caps at 3
  // batters), each cached by useBatterInfo so this doesn't refetch on every render.
  const dueUpBatter0 = dueUpNext?.batters[0] ?? null;
  const dueUpBatter1 = dueUpNext?.batters[1] ?? null;
  const dueUpBatter2 = dueUpNext?.batters[2] ?? null;
  const { batterInfo: dueUpInfo0 } = useBatterInfo(dueUpBatter0?.batterId ?? null);
  const { batterInfo: dueUpInfo1 } = useBatterInfo(dueUpBatter1?.batterId ?? null);
  const { batterInfo: dueUpInfo2 } = useBatterInfo(dueUpBatter2?.batterId ?? null);
  const dueUpInfoByIdx = [dueUpInfo0, dueUpInfo1, dueUpInfo2];

  // At-bats scroll row: hide scrollbar, show ‹ › chevrons instead
  const atbatsScrollRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const syncChevrons = useCallback(() => {
    const el = atbatsScrollRef.current;
    if (el == null) return;
    setCanScrollLeft(el.scrollLeft > 0);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 1);
  }, []);

  // Live mode: scroll to end when a new cell is added.
  // Recomputed from raw props so this stays above the early return (Rules of Hooks).
  const liveCellCount = allCompletedAtBats == null
    ? completedAtBats.filter((ab) => ab.batterId === latest?.batterId).length
      + (currentAtBat != null ? 1 : 0)
    : 0;
  // totalCellCount covers both modes so the listener effect can re-run when cells first appear.
  const totalCellCount = allCompletedAtBats == null
    ? liveCellCount
    : allCompletedAtBats.filter((ab) => ab.batterId === latest?.batterId).length;

  useEffect(() => {
    const el = atbatsScrollRef.current;
    if (el == null) return;
    el.addEventListener("scroll",    syncChevrons, { passive: true });
    el.addEventListener("scrollend", syncChevrons, { passive: true });
    syncChevrons();
    return () => {
      el.removeEventListener("scroll",    syncChevrons);
      el.removeEventListener("scrollend", syncChevrons);
    };
  // totalCellCount re-runs this effect when cells first appear so syncChevrons
  // sees the real scrollWidth (at mount the scroll div doesn't exist yet).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [syncChevrons, totalCellCount]);
  useEffect(() => {
    if (allCompletedAtBats != null) return;
    const el = atbatsScrollRef.current;
    if (el == null) return;
    el.scrollLeft = el.scrollWidth;
    syncChevrons();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveCellCount]);

  // Scout mode: center the active cell when play head moves.
  useEffect(() => {
    if (allCompletedAtBats == null || markerAtBatIndex == null || latest?.batterId == null) return;
    const el = atbatsScrollRef.current;
    if (el == null) return;
    const scoutABs = allCompletedAtBats.filter((ab) => ab.batterId === latest.batterId);
    const activeIdx = scoutABs.findIndex((ab) => ab.atBatIndex === markerAtBatIndex);
    if (activeIdx < 0) return;
    const CELL_W = 50;
    el.scrollLeft = Math.max(0, activeIdx * CELL_W - el.clientWidth / 2 + 22);
    syncChevrons();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [markerAtBatIndex]);

  // Pre-fade out before a flip; fade back in on the return from the scorecard.
  const motionClass = scorecardFading ? " matchup-left--prefade" : scorecardReturning ? " matchup-left--enter" : "";

  if (latest == null) {
    // Scorecard mode before the first pitch: the starting pitchers (§2).
    if (scorecardOpen) {
      return (
        <div className={`card matchup-left matchup-left--scorecard${motionClass}`}>
          <ScorecardStartersSidebar game={game} />
        </div>
      );
    }
    return (
      <div className={`card matchup-left${motionClass}`}>
        <div className="matchup-left__eyebrow">
          <div className="matchup-left__eyebrow-left">
            <span className="matchup-left__inning num matchup-left__inning--muted">▲ 1</span>
            <Bases on={[false, false, false]} size={26} fill="var(--color-accent)" />
            <div className="matchup-left__count-group">
              {(
                [
                  { l: "BALLS", count: 0, total: 3, color: "var(--color-info)" },
                  { l: "STRIKES", count: 0, total: 2, color: "var(--color-text)" },
                  { l: "OUTS", count: 0, total: 2, color: "var(--color-accent)" },
                ] as const
              ).map((p) => (
                <span key={p.l} className="matchup-left__count-item">
                  <span className="matchup-left__count-label">{p.l}</span>
                  <Pips count={p.count} total={p.total} size={9} gap={5} color={p.color} emptyColor="var(--color-border-strong)" />
                </span>
              ))}
            </div>
          </div>
          <button
            type="button"
            className={`matchup-left__lineups-btn${lineupsOpen ? " matchup-left__lineups-btn--open" : ""}`}
            onClick={onToggleLineups}
          >
            Lineups <span className="matchup-left__lineups-arrow">{lineupsOpen ? "▸" : "▾"}</span>
          </button>
        </div>
        <div className="matchup-left__grid">
          <div className="matchup-left__zone-col">
            <StrikeZone size={240} dots={[]} />
            <div className="matchup-left__empty-hint">Pitches plot here once the game starts</div>
          </div>
          <div className="matchup-left__batter-col">
            <div className="matchup-left__empty">Waiting for updates…</div>
          </div>
        </div>
      </div>
    );
  }

  const { inning, half, balls, strikes, outs, bases, batterName, pitcherName } = latest;

  // Between the 3rd out and the next half's first pitch, the whole in-progress
  // display (count, bases, zone) belongs to the AB that just ended — reset it
  // to the incoming half's blank-slate state the moment the out happens,
  // rather than leaving stale count/zone on screen until the next real pitch.
  const inTransition = dueUpNext != null;
  const displayHalf: "top" | "bottom" = inTransition ? dueUpNext.incomingHalf : half;
  const displayInning = inTransition ? dueUpNext.incomingInning : inning;
  const displayBalls = inTransition ? 0 : balls;
  const displayStrikes = inTransition ? 0 : strikes;
  const displayOuts = inTransition ? 0 : outs;
  const displayBases: [boolean, boolean, boolean] = inTransition
    ? [false, false, false]
    : [bases.on1, bases.on2, bases.on3];

  // Team meta (SDK types it as `object | null`; cast locally)
  const awayMeta = game.awayTeamMeta as TeamMeta | null;
  const homeMeta = game.homeTeamMeta as TeamMeta | null;
  const battingMeta = half === "top" ? awayMeta : homeMeta;
  const battingAbbr = half === "top" ? game.awayAbbr : game.homeAbbr;
  const dueUpMeta = dueUpNext != null
    ? (dueUpNext.teamAbbr === game.awayAbbr ? awayMeta : homeMeta)
    : null;
  const dueUpTeamColor = dueUpMeta?.primaryColorHex ?? "var(--color-text-faint)";
  const batterTeamColor = battingMeta?.primaryColorHex ?? "var(--color-text-faint)";

  // Completed ABs for this batter — keep full AtBatState for zone replay
  const batterId = latest.batterId;
  // A current at-bat that already has its result (Scout's head on its final
  // pitch) is a finished PA: it joins the row as a result cell, not a live one.
  const headDone = currentAtBat?.result != null;
  const doneABs = headDone && currentAtBat != null ? [...completedAtBats, currentAtBat] : completedAtBats;
  const batterCompletedABs: AtBatState[] = batterId != null
    ? doneABs.filter((ab) => ab.batterId === batterId && !isNonPA(ab.result))
    : [];
  // Detect runner-scored: if a batter's gameR is higher in their next AB than this one,
  // they crossed home between the two appearances — mark this AB as scored.
  const batterScoredSet = new Set<number>();
  for (let i = 0; i < batterCompletedABs.length - 1; i++) {
    const cur = batterCompletedABs[i];
    const next = batterCompletedABs[i + 1];
    if (cur.gameR != null && next.gameR != null && next.gameR > cur.gameR) {
      batterScoredSet.add(cur.atBatIndex);
    }
  }
  const batterPAs: PAData[] = batterCompletedABs.map((ab) => {
    const pa = parsePA(ab.result, ab.inning, ab.scorebookCode);
    return { ...pa, scored: pa.scored || batterScoredSet.has(ab.atBatIndex), atBatIndex: ab.atBatIndex, spray: ab.spray };
  });

  // Resolve which AB to display in the zone: selected past AB, or current live AB
  // The finished head at-bat is the row's last cell and the default selection.
  const headInRow = headDone && batterCompletedABs[batterCompletedABs.length - 1] === currentAtBat;
  const liveIdx = batterCompletedABs.length - (headInRow ? 1 : 0);
  const effectiveIdx = selectedIdx != null && selectedIdx < liveIdx ? selectedIdx : liveIdx;
  const zoneAtBat = effectiveIdx < liveIdx ? (batterCompletedABs[effectiveIdx] ?? currentAtBat) : currentAtBat;
  // Rewind context strip (zone column): are we viewing a past AB instead of the live one?
  const isRewound = !inTransition && effectiveIdx < liveIdx && zoneAtBat != null;

  // Build zone dots from the displayed at-bat — cleared during the half-inning
  // transition gap, since the incoming batter hasn't seen a pitch yet.
  const dots: StrikeZoneDot[] = [];
  if (!inTransition && zoneAtBat != null) {
    const szTop = zoneAtBat.strikeZoneTop ?? 3.5;
    const szBottom = zoneAtBat.strikeZoneBottom ?? 1.5;
    for (const p of zoneAtBat.pitches) {
      if (p.pitchX == null || p.pitchZ == null) continue;
      const { x, y } = pitchToPercent(p.pitchX, p.pitchZ, szTop, szBottom);
      dots.push({ x, y, label: p.seq, color: pitchColor(p.pitchTypeCode) });
    }
  }

  // Legend: unique pitch types seen in the displayed AB
  const seenTypes = new Map<string, string>();
  if (!inTransition && zoneAtBat != null) {
    for (const p of zoneAtBat.pitches) {
      if (!seenTypes.has(p.pitchTypeCode)) seenTypes.set(p.pitchTypeCode, p.pitchTypeName);
    }
  }


  // Batter today line
  const gameAB = currentAtBat?.gameAB ?? 0;
  const gameH = currentAtBat?.gameH ?? 0;

  // Slash line from season info
  const avg = batterInfo?.avg ?? "—";
  const obp = batterInfo?.obp ?? "—";
  const slg = batterInfo?.slg ?? "—";

  // Batting-order slot for the current batter
  const orderSlot = batterId != null ? (orderByBatter?.get(batterId) ?? null) : null;

  // Scout mode: full game's ABs for this batter (includes future), for seek-click scorebook
  const scoutBatterABs: AtBatState[] | null = (allCompletedAtBats != null && batterId != null)
    ? allCompletedAtBats.filter((ab) => ab.batterId === batterId && !isNonPA(ab.result))
    : null;
  const scoutScoredSet = new Set<number>();
  if (scoutBatterABs != null) {
    for (let i = 0; i < scoutBatterABs.length - 1; i++) {
      const cur = scoutBatterABs[i];
      const next = scoutBatterABs[i + 1];
      if (cur.gameR != null && next.gameR != null && next.gameR > cur.gameR) {
        scoutScoredSet.add(cur.atBatIndex);
      }
    }
  }

  const showAtBats = batterPAs.length > 0 || currentAtBat != null || (scoutBatterABs != null && scoutBatterABs.length > 0);

  // ── Scorecard sidebar layout ──────────────────────────────────────────────
  if (scorecardOpen) {
    return (
      <div className={`card matchup-left matchup-left--scorecard${motionClass}`}>
        {/* 1. Batter identity */}
        <div className="matchup-left__sc-batter">
          <Headshot
            mlbId={latest.batterId ?? null}
            initials={initials(batterName ?? "—")}
            teamColor={batterTeamColor}
            size={52}
          />
          <div className="matchup-left__batter-text">
            <div className="matchup-left__batter-name-row">
              {orderSlot != null && <OrderSpot n={orderSlot} />}
              {latest.batterId != null
                ? <Link to={`/player/${latest.batterId}`} state={{ fromGame: game.providerGameId }} className="matchup-left__batter-name player-link">{batterName ?? "—"}</Link>
                : <span className="matchup-left__batter-name">{batterName ?? "—"}</span>
              }
            </div>
            {batterInfo != null && (
              <span className="matchup-left__slash">
                {avg}<span className="matchup-left__slash-sep"> / </span>
                {obp}<span className="matchup-left__slash-sep"> / </span>
                {slg}
              </span>
            )}
          </div>
        </div>

        {/* 2. Eyebrow-left — inning / bases / counts */}
        <div className="matchup-left__sc-eyebrow">
          <span className="matchup-left__inning num">
            {half === "top" ? "▲" : "▼"} {inning}
          </span>
          <Bases on={[bases.on1, bases.on2, bases.on3]} size={22} fill="var(--color-accent)" runners={currentOnBaseNames} />
          <div className="matchup-left__count-group">
            {(
              [
                { l: "BALLS", count: balls, total: 3, color: "var(--color-info)" },
                { l: "STRIKES", count: strikes, total: 2, color: "var(--color-text)" },
                { l: "OUTS", count: outs, total: 2, color: "var(--color-accent)" },
              ] as const
            ).map((p) => (
              <span key={p.l} className="matchup-left__count-item">
                <span className="matchup-left__count-label">{p.l}</span>
                <Pips count={p.count} total={p.total} size={8} gap={4} color={p.color} emptyColor="var(--color-border-strong)" />
              </span>
            ))}
          </div>
        </div>

        {/* 3. Strike zone — fills remaining height */}
        <div className="matchup-left__sc-zone">
          <StrikeZone size={240} dots={dots} />
          {seenTypes.size > 0 && (
            <div className="matchup-left__legend">
              {Array.from(seenTypes).map(([code, name]) => (
                <span key={code} className="matchup-left__legend-item" title={name}>
                  <span className="matchup-left__legend-dot" style={{ background: pitchColor(code) }} />
                  {name}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className={`card matchup-left${motionClass}`}>
      {/* Light play-state eyebrow — inning · bases · B/S/O pips | Lineups ▾ (right) */}
      <div className="matchup-left__eyebrow">
        <div className="matchup-left__eyebrow-left">
          <span className="matchup-left__inning num">
            {displayHalf === "top" ? "▲" : "▼"} {displayInning}
          </span>
          <Bases
            on={displayBases}
            size={26}
            fill="var(--color-accent)"
            runners={inTransition ? undefined : currentOnBaseNames}
          />
          <div className="matchup-left__count-group">
            {(
              [
                { l: "BALLS", count: displayBalls, total: 3, color: "var(--color-info)" },
                { l: "STRIKES", count: displayStrikes, total: 2, color: "var(--color-text)" },
                { l: "OUTS", count: displayOuts, total: 2, color: "var(--color-accent)" },
              ] as const
            ).map((p) => (
              <span key={p.l} className="matchup-left__count-item">
                <span className="matchup-left__count-label">{p.l}</span>
                <Pips count={p.count} total={p.total} size={9} gap={5} color={p.color} emptyColor="var(--color-border-strong)" />
              </span>
            ))}
          </div>
        </div>
        <button
          type="button"
          className={`matchup-left__lineups-btn${lineupsOpen ? " matchup-left__lineups-btn--open" : ""}`}
          onClick={onToggleLineups}
        >
          Lineups <span className="matchup-left__lineups-arrow">{lineupsOpen ? "▸" : "▾"}</span>
        </button>
      </div>

      {/* Zone + batter grid */}
      <div className="matchup-left__grid">
        {/* Zone column */}
        <div className="matchup-left__zone-col">
          {/* Rewind context strip — stable 30px height so the zone never jumps between
              its three states: between innings, live, or scrubbed back to a past AB. */}
          {inTransition ? (
            <div className="matchup-left__rewind-strip">
              <span className="matchup-left__rewind-dot matchup-left__rewind-dot--hollow" />
              <span className="matchup-left__rewind-label">Between innings</span>
            </div>
          ) : isRewound ? (
            <div className="matchup-left__rewind-strip matchup-left__rewind-strip--past">
              <span className="matchup-left__rewind-past-text">
                <span className="matchup-left__rewind-past-inn num">{ordinal(zoneAtBat?.inning ?? 0)}</span>
                {" "}{zoneAtBat?.result ?? "—"}
              </span>
              <button type="button" className="matchup-left__rewind-live-btn" onClick={() => setSelectedIdx(null)} title="Back to the live at-bat">
                <span className="matchup-left__rewind-live-dot" />Live
              </button>
            </div>
          ) : (
            <div className="matchup-left__rewind-strip">
              <span className="matchup-left__rewind-dot matchup-left__rewind-dot--live" />
              <span className="matchup-left__rewind-label">Live at-bat</span>
            </div>
          )}
          <StrikeZone size={240} dots={dots} />
          <div className="matchup-left__legend">
            {inTransition ? (
              <span className="matchup-left__legend-empty">No pitches yet this half</span>
            ) : (
              Array.from(seenTypes).map(([code, name]) => (
                <span key={code} className="matchup-left__legend-item" title={name}>
                  <span
                    className="matchup-left__legend-dot"
                    style={{ background: pitchColor(code) }}
                  />
                  {name}
                </span>
              ))
            )}
          </div>
        </div>

        {/* Batter column */}
        <div className="matchup-left__batter-col">
          {dueUpNext != null ? (
            <div className="matchup-left__due-up">
              <div className="matchup-left__due-up-header">
                <TeamDot team={TEAMS[dueUpNext.teamAbbr]} size={22} />
                <span className="matchup-left__due-up-team-name">{TEAMS[dueUpNext.teamAbbr]?.short ?? dueUpNext.teamAbbr} due up</span>
                <span className="matchup-left__due-up-half num">{displayHalf === "top" ? "▲" : "▼"} {ordinal(displayInning)}</span>
              </div>
              <div className="matchup-left__due-up-list">
                {dueUpNext.batters.map((b, i) => {
                  const info = dueUpInfoByIdx[i];
                  return (
                    <div key={b.batterId} className="matchup-left__due-up-row">
                      <Headshot
                        mlbId={b.batterId}
                        initials={initials(b.batterName)}
                        teamColor={dueUpTeamColor}
                        size={68}
                      />
                      <div className="matchup-left__due-up-row-text">
                        <div className="matchup-left__batter-name-row">
                          {b.battingOrderSlot > 0 && <OrderSpot n={b.battingOrderSlot} />}
                          <Link to={`/player/${b.batterId}`} state={{ fromGame: game.providerGameId }} className="matchup-left__batter-name player-link">
                            {b.batterName}
                          </Link>
                        </div>
                        <span className="matchup-left__due-up-row-meta num">
                          {b.position ?? "—"} · {b.todayH}-for-{b.todayAB}
                        </span>
                        <span className="matchup-left__slash">
                          {info?.avg ?? "—"}
                          <span className="matchup-left__slash-sep"> / </span>
                          {info?.obp ?? "—"}
                          <span className="matchup-left__slash-sep"> / </span>
                          {info?.slg ?? "—"}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
              <span className="matchup-left__due-up-footer">Waiting for first pitch</span>
            </div>
          ) : (
          <>
          <span className="matchup-left__at-bat-eyebrow">At bat · {battingAbbr}</span>

          <div className="matchup-left__batter-identity">
            <Headshot
              mlbId={latest.batterId ?? null}
              initials={initials(batterName ?? "—")}
              teamColor={batterTeamColor}
              size={68}
            />
            <div className="matchup-left__batter-text">
              <div className="matchup-left__batter-name-row">
                {orderSlot != null && <OrderSpot n={orderSlot} />}
                {latest.batterId != null
                  ? <Link to={`/player/${latest.batterId}`} state={{ fromGame: game.providerGameId }} className="matchup-left__batter-name player-link">{batterName ?? "—"}</Link>
                  : <span className="matchup-left__batter-name">{batterName ?? "—"}</span>
                }
              </div>
              {latest.batterAvg != null && (
                <span className="matchup-left__batter-meta">
                  .{String(Math.round(latest.batterAvg * 1000)).padStart(3, "0")} AVG
                </span>
              )}
              {batterInfo != null && (
                <span className="matchup-left__slash">
                  {avg}
                  <span className="matchup-left__slash-sep"> / </span>
                  {obp}
                  <span className="matchup-left__slash-sep"> / </span>
                  {slg}
                </span>
              )}
            </div>
          </div>

          <div className="matchup-left__stat-rows">
            {/* Today: summary only — per-AB detail lives in the diamonds below */}
            <div className="matchup-left__stat-row">
              <span className="matchup-left__stat-row-label">Today</span>
              <span className="matchup-left__stat-row-value">
                {gameH}-for-{gameAB}
              </span>
            </div>

            {/* At-bats scorebook row */}
            {showAtBats && (
              <div className="matchup-left__atbats">
                <span className="matchup-left__atbats-label">At-bats</span>
                <div className="matchup-left__atbats-wrap">
                  {canScrollLeft && (
                    <button
                      type="button"
                      className="matchup-left__atbats-chevron matchup-left__atbats-chevron--left"
                      aria-label="Scroll left"
                      onClick={() => {
                        const el = atbatsScrollRef.current;
                        if (!el) return;
                        el.scrollLeft = 0;
                        syncChevrons();
                      }}
                    >‹</button>
                  )}
                <div className="matchup-left__atbats-scroll" ref={atbatsScrollRef}>
                  {scoutBatterABs != null ? (
                    scoutBatterABs.map((ab) => {
                      const isFuture = markerAtBatIndex != null && ab.atBatIndex > markerAtBatIndex;
                      const isCurrent = markerAtBatIndex != null && ab.atBatIndex === markerAtBatIndex;
                      const pa = parsePA(ab.result, ab.inning, ab.scorebookCode);
                      const paScored = pa.scored || scoutScoredSet.has(ab.atBatIndex);
                      const { base: runnerFinal, isOut: runnerOut } = lastRunnerStop(runnerFinalBaseByAtBat?.get(ab.atBatIndex));
                      return (
                        <button
                          key={ab.atBatIndex}
                          type="button"
                          className="matchup-left__scorebook-btn"
                          onClick={() => onSeekToBat?.(ab.atBatIndex)}
                          title={`Inning ${ab.inning} — click to seek`}
                        >
                          <ScorebookCell
                            code={pa.resultCode}
                            reachedOnPA={pa.basesReached}
                            finalBase={runnerOut ? undefined : (runnerFinal ?? pa.basesReached)}
                            outAt={runnerOut ? runnerFinal : undefined}
                            scored={!isFuture && paScored}
                            inning={pa.inning}
                            width={44}
                            muted={isFuture}
                            active={isCurrent}
                            spray={ab.spray}
                          />
                        </button>
                      );
                    })
                  ) : (
                    <>
                      {batterPAs.map((pa, i) => {
                        const { base: runnerFinal, isOut: runnerOut } = lastRunnerStop(
                          pa.atBatIndex != null ? runnerFinalBaseByAtBat?.get(pa.atBatIndex) : undefined,
                        );
                        return (
                          <button
                            key={i}
                            type="button"
                            className="matchup-left__scorebook-btn"
                            onClick={() => setSelectedIdx(i)}
                            title={`Inning ${pa.inning}`}
                          >
                            <ScorebookCell
                              code={pa.resultCode}
                              reachedOnPA={pa.basesReached}
                              finalBase={runnerOut ? undefined : (runnerFinal ?? pa.basesReached)}
                              outAt={runnerOut ? runnerFinal : undefined}
                              scored={pa.scored}
                              inning={pa.inning}
                              width={44}
                              active={effectiveIdx === i}
                              spray={pa.spray}
                            />
                          </button>
                        );
                      })}
                      {currentAtBat != null && !headDone && (
                        <button
                          type="button"
                          className="matchup-left__scorebook-btn"
                          onClick={() => setSelectedIdx(null)}
                          title="Current at-bat"
                        >
                          <ScorebookCell
                            live
                            active={selectedIdx == null}
                            inning={currentAtBat.inning}
                            width={44}
                          />
                        </button>
                      )}
                    </>
                  )}
                </div>
                  {canScrollRight && (
                    <button
                      type="button"
                      className="matchup-left__atbats-chevron matchup-left__atbats-chevron--right"
                      aria-label="Scroll right"
                      onClick={() => {
                        const el = atbatsScrollRef.current;
                        if (!el) return;
                        el.scrollLeft = el.scrollWidth;
                        syncChevrons();
                      }}
                    >›</button>
                  )}
                </div>
              </div>
            )}

            {/* vs [pitcher] */}
            {pitcherName != null && (
              <div className="matchup-left__stat-row">
                <span className="matchup-left__stat-row-label">
                  vs {pitcherName.split(" ").slice(-1)[0]}
                </span>
                <span className="matchup-left__stat-row-value matchup-left__stat-row-value--faint">
                  —
                </span>
              </div>
            )}
          </div>
          </>
          )}
        </div>
      </div>

    </div>
  );
}
