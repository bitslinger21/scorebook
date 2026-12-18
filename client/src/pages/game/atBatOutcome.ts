/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import { useEffect, useRef } from "react";
import type { PlayUpdate, RunnerMove } from "../../realtime/types";
import type { AtBatState } from "../../components/AtBatCard/atBatTypes";
import { isRunnerPlay } from "./lineupUtils";

// The at-bat outcome row (PROMPT_ab_outcome.md Part A): when a PA ends, the
// result is told where the viewer is already looking. Everything here is built
// from what's on the wire: the play event, the fielders in its scorebook code,
// where the ball went (spray), and MLB's runner moves.

export interface OutcomeNext {
  batterId: number;
  name: string;
  today: string | null; // "Today 1-for-3"; null before his first at-bat
}

export interface AtBatOutcome {
  text: string; // "Bregman singles to left field"
  detail: string | null; // "Happ scores · Suzuki to 2nd"
  hitTo: "LF" | "CF" | "RF" | null;
  next: OutcomeNext | null;
}

const OUTCOME_HOLD_MS = 6000;

// Below this a hit stayed on the infield: "to left field" would be wrong.
const INFIELD_FT = 150;

const FIELDER: Record<string, string> = {
  "1": "pitcher", "2": "catcher", "3": "first baseman", "4": "second baseman", "5": "third baseman",
  "6": "shortstop", "7": "left fielder", "8": "center fielder", "9": "right fielder",
};
// Where a throw went: "shortstop to first".
const THROW_TO: Record<string, string> = {
  "1": "pitcher", "2": "catcher", "3": "first", "4": "second", "5": "third",
  "6": "shortstop", "7": "left", "8": "center", "9": "right",
};
// Where a caught ball went: "flies out to center field".
const CAUGHT_AT: Record<string, string> = {
  "1": "the pitcher", "2": "the catcher", "3": "first base", "4": "second base", "5": "third base",
  "6": "shortstop", "7": "left field", "8": "center field", "9": "right field",
};
const SUFFIXES = new Set(["jr.", "jr", "sr.", "sr", "ii", "iii", "iv"]);

export function lastNameOf(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  while (parts.length > 1 && SUFFIXES.has(parts[parts.length - 1].toLowerCase())) parts.pop();
  return parts[parts.length - 1];
}

function fieldOf(angle: number): "LF" | "CF" | "RF" {
  return angle < -15 ? "LF" : angle > 15 ? "RF" : "CF";
}

const FIELD_NAME = { LF: "left field", CF: "center field", RF: "right field" } as const;

// "6-4-3" → "shortstop to second to first"; null for anything else.
function throwChain(code: string | undefined): string | null {
  if (code == null || !/^\d(-\d)+$/.test(code)) return null;
  const [first, ...rest] = code.split("-");
  return [FIELDER[first], ...rest.map((p) => THROW_TO[p])].join(" to ");
}

// The fielder digit in F8 / L6 / P4 / 3U.
function caughtBy(code: string | undefined): string | null {
  const m = code != null ? /^[A-Z](\d)$|^(\d)U$/.exec(code) : null;
  return m != null ? CAUGHT_AT[m[1] ?? m[2]] : null;
}

function hitVerb(result: string): string | null {
  switch (result) {
    case "Single": return "singles";
    case "Double": return "doubles";
    case "Triple": return "triples";
    default: return null;
  }
}

function outcomeText(atBat: AtBatState, play: PlayUpdate, hitTo: AtBatOutcome["hitTo"]): string {
  const who = lastNameOf(atBat.batterName);
  const code = atBat.scorebookCode;
  const toField = hitTo != null ? ` to ${FIELD_NAME[hitTo]}` : "";
  const runnerOut = (play.runners ?? []).find((m) => m.isOut && m.runnerName != null)?.runnerName;
  const chain = throwChain(code);

  const verb = hitVerb(atBat.result ?? "");
  if (verb != null) return `${who} ${verb}${toField}`;

  switch (atBat.result) {
    case "HomeRun": {
      const runs = (play.runners ?? []).filter((m) => m.end === "score" && !m.isOut).length;
      return runs >= 4 ? `${who} hits a grand slam${toField}` : `${who} homers${toField}`;
    }
    case "Walk": return `${who} walks`;
    case "IntentionalWalk": return `${who} is intentionally walked`;
    case "HBP":
    case "HitByPitch": return `${who} is hit by a pitch`;
    case "Strikeout":
      return code === "ꓘ" ? `${who} strikes out looking` : code === "K" ? `${who} strikes out swinging` : `${who} strikes out`;
    case "Groundout": {
      if (code === "FC") return `${who} grounds into a force out`;
      if (chain != null) return `${who} grounds out, ${chain}`;
      const at = caughtBy(code);
      return at != null ? `${who} grounds out to ${at}` : `${who} grounds out`;
    }
    case "Flyout":
    case "Lineout":
    case "PopOut": {
      const did = atBat.result === "Flyout" ? "flies out" : atBat.result === "Lineout" ? "lines out" : "pops out";
      const at = caughtBy(code);
      return at != null ? `${who} ${did} to ${at}` : `${who} ${did}`;
    }
    case "DoublePlay":
    case "TriplePlay": {
      const verbed = atBat.hitKind === "GB" ? "grounds into" : "hits into";
      const what = atBat.result === "DoublePlay" ? "a double play" : "a triple play";
      return `${who} ${verbed} ${what}${chain != null ? `, ${chain}` : ""}`;
    }
    case "SacFly": return `${who} hits a sacrifice fly${toField}`;
    case "SacBunt": return `${who} lays down a sacrifice bunt`;
    case "FieldersChoice": return `${who} reaches on a fielder's choice`;
    case "CatcherInterference": return `${who} reaches on catcher's interference`;
    case "Error": {
      const m = code != null ? /^E(\d)(T?)$/.exec(code) : null;
      if (m == null) return `${who} reaches on an error`;
      return `${who} reaches on a ${m[2] === "T" ? "throwing" : "fielding"} error by the ${FIELDER[m[1]]}`;
    }
    case "CaughtStealing": return `${lastNameOf(runnerOut ?? atBat.batterName)} is caught stealing`;
    case "Pickoff": return `${lastNameOf(runnerOut ?? atBat.batterName)} is picked off`;
    default: return `${who} is out`;
  }
}

const BASE_LABEL = { "1B": "1st", "2B": "2nd", "3B": "3rd" } as const;
const END_RANK: Record<string, number> = { score: 4, "3B": 3, "2B": 2, "1B": 1 };

// "Happ scores · Suzuki to 2nd": each other runner's last stop, lead runner first.
function runnerDetail(atBat: AtBatState, play: PlayUpdate): string[] {
  const last = new Map<number, RunnerMove>();
  const started = new Set<number>();
  for (const m of play.runners ?? []) {
    if (m.start != null) started.add(m.runnerId);
    last.set(m.runnerId, m);
  }
  return [...last.values()]
    // The batter's own advance is the outcome already; thrown out stretching it is news.
    .filter((m) => started.has(m.runnerId) && (m.isOut || m.runnerId !== atBat.batterId) && m.runnerName != null)
    .sort((a, b) => (b.isOut ? -1 : (END_RANK[b.end ?? ""] ?? 0)) - (a.isOut ? -1 : (END_RANK[a.end ?? ""] ?? 0)))
    .flatMap((m) => {
      const who = lastNameOf(m.runnerName ?? "");
      if (m.isOut) {
        const base = m.outBase != null ? BASE_LABEL[m.outBase as keyof typeof BASE_LABEL] : undefined;
        return base != null ? [`${who} out at ${base}`] : [`${who} out`];
      }
      if (m.end === "score") return [`${who} scores`];
      if (m.end == null) return [];
      return [`${who} to ${BASE_LABEL[m.end]}`];
    });
}

export function buildOutcome(
  atBat: AtBatState,
  play: PlayUpdate,
  walkOff: boolean,
  next: OutcomeNext | null,
): AtBatOutcome {
  const spray = atBat.spray;
  const isHit = atBat.result === "HomeRun" || hitVerb(atBat.result ?? "") != null || atBat.result === "SacFly";
  const hitTo = isHit && spray != null && (atBat.result === "HomeRun" || spray.dist >= INFIELD_FT) ? fieldOf(spray.angle) : null;

  const parts: string[] = [];
  if (atBat.result === "HomeRun") {
    if (spray != null) parts.push(`${Math.round(spray.dist)} ft`);
  } else if (!isRunnerPlay(atBat.result)) {
    parts.push(...runnerDetail(atBat, play));
  }
  if (walkOff) parts.push("walk-off");

  return {
    text: outcomeText(atBat, play, hitTo),
    detail: parts.length > 0 ? parts.join(" · ") : null,
    hitTo,
    next,
  };
}

// The outcome row stays up for a held play until OUTCOME_HOLD_MS passes or the
// viewer taps or scrolls (PROMPT_ab_outcome.md A1).
export function useOutcomeHold(active: boolean, onEnd: () => void): void {
  const onEndRef = useRef(onEnd);
  useEffect(() => { onEndRef.current = onEnd; });
  useEffect(() => {
    if (!active) return;
    const end = (): void => onEndRef.current();
    const id = window.setTimeout(end, OUTCOME_HOLD_MS);
    const events = ["pointerdown", "wheel", "touchmove"] as const;
    for (const e of events) window.addEventListener(e, end, { passive: true });
    return () => {
      window.clearTimeout(id);
      for (const e of events) window.removeEventListener(e, end);
    };
  }, [active]);
}
