/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import type { TransactionDto } from "@bitslinger21/scorebook-client";
import { TEAMS, type TeamInfo } from "../../utils/teams";

// Alerts for your follows (PROMPT_follow_alerts.md rev 2), the pure part:
// which moves fire, their pill / line / pop-up wording, and same-trade
// grouping. Follows are device-local, so the server broadcasts every
// alertable move and the device matches them here, by id.

export type FollowPillKind = "il" | "back" | "trade" | "claim" | "signing" | "away" | "minors" | "fa";
export interface FollowPill {
  kind: FollowPillKind;
  label: string;
}

export type FollowWho =
  | { kind: "player"; mlbId: number; name: string; teamAbbr: string | null }
  | { kind: "club"; abbr: string; name: string };

export interface FollowAlert {
  /** Group key: one row per move (the same trade → one row). */
  key: string;
  txIds: string[];
  /** When it arrived (live) or the move's date at noon (catch-up). */
  at: string;
  /** false for catch-up: MLB gives the move a date, not a time. */
  timed: boolean;
  who: FollowWho;
  /** Player names in the row (several for one trade). */
  names: string[];
  pill: FollowPill;
  line: string;
  /** Trades & signings class (the setting's middle option). */
  deal: boolean;
  /** Pop-up class: a trade, a new-club signing, a followed club's trade. */
  big: boolean;
  pop: { title: string; sub: string; from: string | null; to: string | null } | null;
  link: { to: string; label: string };
  read: boolean;
  /** false while its pop-up is still showing. */
  landed: boolean;
}

export interface FollowIdSets {
  teams: ReadonlySet<number>;
  players: ReadonlySet<number>;
}

const TEAM_BY_ID = new Map<number, TeamInfo>(Object.values(TEAMS).map((t) => [t.id, t]));
const teamOf = (id: number | null | undefined): TeamInfo | undefined => (id != null ? TEAM_BY_ID.get(id) : undefined);
const nick = (id: number | null | undefined): string | null => teamOf(id)?.short ?? null;

const LEVEL_NAMES: Readonly<Record<string, string>> = {
  AAA: "Triple-A",
  AA: "Double-A",
  "A+": "High-A",
  A: "Single-A",
  ROK: "Rookie",
};
const AWAY_LABEL: Readonly<Record<string, string>> = {
  paternity: "Paternity list",
  bereavement: "Bereavement list",
  restricted: "Restricted list",
};

const playerLink = (id: number, moves: boolean): { to: string; label: string } => ({
  to: moves ? `/player/${id}?tab=history&view=moves` : `/player/${id}`,
  label: moves ? "Moves →" : "Player →",
});

/** "Left oblique strain." after the injured-list phrase → "left oblique strain". */
export function injuryText(description: string): string | null {
  const m = /injured list(?: retroactive to [A-Z][a-z]+ \d{1,2}, \d{4})?\.+\s*(.+?)\.*\s*$/i.exec(description);
  if (m == null || m[1].trim() === "") return null;
  const s = m[1].trim();
  return s.charAt(0).toLowerCase() + s.slice(1);
}

/** The club after the last " to " ("… optioned RHP X to Toledo Mud Hens."). */
function lastTo(description: string): string | null {
  const i = description.lastIndexOf(" to ");
  if (i < 0) return null;
  const s = description.slice(i + 4).replace(/\.+\s*$/, "").trim();
  return s === "" ? null : s;
}

function lastFrom(description: string): string | null {
  const i = description.lastIndexOf(" from ");
  if (i < 0) return null;
  const s = description.slice(i + 6).replace(/\.+\s*$/, "").trim();
  return s === "" ? null : s;
}

/** "From the Cubs for OF Nick Doe and two prospects"; MLB's sentence if it won't split. */
export function tradeSub(tx: TransactionDto): string {
  const m = /^.+? traded .+? to .+? for (.+?)\.*\s*$/.exec(tx.description);
  const from = nick(tx.fromTeam?.id);
  if (m != null && from != null) return `From the ${from} for ${m[1]}`;
  return tx.description;
}

const posName = (tx: TransactionDto): string => [tx.player.pos, tx.player.name].filter(Boolean).join(" ");

/** A waiver claim (MLB's CLW, served as a `roster` move): "… claimed X off waivers from …". */
const isClaim = (tx: TransactionDto): boolean => tx.type === "roster" && /\bclaimed\b.*\bwaivers\b/i.test(tx.description);

type Draft = Omit<FollowAlert, "at" | "timed" | "read" | "landed" | "txIds" | "key">;

/** A followed player's move → its alert, or null when §1 doesn't list it. */
function playerAlert(tx: TransactionDto, newClub: boolean): Draft | null {
  const id = tx.player.mlbId;
  const name = tx.player.name;
  const d = tx.description;
  const toNick = nick(tx.toTeam?.id);
  const club = nick(tx.toTeam?.id ?? tx.fromTeam?.id);
  const who: FollowWho = { kind: "player", mlbId: id, name, teamAbbr: teamOf(tx.toTeam?.id ?? tx.fromTeam?.id)?.abbr ?? null };
  const base = { who, names: [name] };
  switch (tx.type) {
    case "trade": {
      if (toNick == null) return null;
      return {
        ...base,
        pill: { kind: "trade", label: "Trade" },
        line: `traded to the ${toNick}`,
        deal: true,
        big: true,
        pop: { title: `${name} traded to the ${toNick}`, sub: tradeSub(tx), from: teamOf(tx.fromTeam?.id)?.abbr ?? null, to: teamOf(tx.toTeam?.id)?.abbr ?? null },
        link: playerLink(id, true),
      };
    }
    case "signing": {
      if (toNick == null) return null;
      return {
        ...base,
        pill: { kind: "signing", label: "Signing" },
        line: `signed with the ${toNick}`,
        deal: true,
        big: newClub,
        pop: newClub ? { title: `${name} signs with the ${toNick}`, sub: d, from: null, to: teamOf(tx.toTeam?.id)?.abbr ?? null } : null,
        link: playerLink(id, true),
      };
    }
    case "roster": {
      // Rev 3: a claim changes his club, so it pops up like a trade.
      if (isClaim(tx)) {
        if (toNick == null) return null;
        const fromNick = nick(tx.fromTeam?.id);
        return {
          ...base,
          pill: { kind: "claim", label: "Claimed" },
          line: `claimed off waivers by the ${toNick}`,
          deal: true,
          big: true,
          pop: {
            title: `${name} claimed off waivers by the ${toNick}`,
            sub: fromNick != null ? `From the ${fromNick}` : d,
            from: teamOf(tx.fromTeam?.id)?.abbr ?? null,
            to: teamOf(tx.toTeam?.id)?.abbr ?? null,
          },
          link: playerLink(id, true),
        };
      }
      const fa = (line: string): Draft => ({ ...base, pill: { kind: "fa", label: "Free agent" }, line, deal: false, big: false, pop: null, link: playerLink(id, true) });
      if (/elected free agency/i.test(d)) return fa("became a free agent");
      if (/non-tender/i.test(d)) return fa(club != null ? `non-tendered by the ${club}` : "non-tendered");
      if (/\breleased\b/i.test(d)) return fa(club != null ? `released by the ${club}` : "released");
      if (/\bdesignated\b.*\bfor assignment\b/i.test(d)) {
        return {
          ...base,
          pill: { kind: "fa", label: "DFA" },
          line: club != null ? `designated for assignment by the ${club}` : "designated for assignment",
          deal: false,
          big: false,
          pop: null,
          link: playerLink(id, true),
        };
      }
      return null;
    }
    case "updown": {
      if (/\brecalled\b|\bselected the contract\b/i.test(d)) {
        const lvl = tx.fromTeam?.level != null ? LEVEL_NAMES[tx.fromTeam.level] : undefined;
        const from = lvl ?? lastFrom(d);
        return {
          ...base,
          pill: { kind: "back", label: "Called up" },
          line: from != null ? `called up from ${from}` : "called up",
          deal: false,
          big: false,
          pop: null,
          link: playerLink(id, false),
        };
      }
      const optioned = /\boptioned\b/i.test(d);
      if (optioned || /\boutright\b/i.test(d)) {
        const lvl = tx.toTeam?.level != null ? LEVEL_NAMES[tx.toTeam.level] : undefined;
        const to = lastTo(d);
        return {
          ...base,
          pill: { kind: "minors", label: lvl ?? "Minors" },
          line: optioned ? (to != null ? `optioned to ${to}` : "optioned") : to != null ? `sent outright to ${to}` : "sent outright",
          deal: false,
          big: false,
          pop: null,
          link: playerLink(id, false),
        };
      }
      return null;
    }
    case "injury": {
      const hurt = injuryText(d);
      const withHurt = (s: string): string => (hurt != null ? `${s} · ${hurt}` : s);
      const placed = /\bplaced\b.*\bon the (\d+)-day injured list/i.exec(d);
      if (placed != null) {
        const list = `${placed[1]}-day IL`;
        return { ...base, pill: { kind: "il", label: list }, line: withHurt(`placed on the ${list}`), deal: false, big: false, pop: null, link: playerLink(id, false) };
      }
      const moved = /\btransferred\b.*\bto the (\d+)-day injured list/i.exec(d);
      if (moved != null) {
        const list = `${moved[1]}-day IL`;
        return { ...base, pill: { kind: "il", label: list }, line: withHurt(`transferred to the ${list}`), deal: false, big: false, pop: null, link: playerLink(id, false) };
      }
      const back = /\bactivated\b.*\bfrom the (\d+)-day injured list/i.exec(d);
      if (back != null) {
        return { ...base, pill: { kind: "back", label: "Activated" }, line: `activated from the ${back[1]}-day IL`, deal: false, big: false, pop: null, link: playerLink(id, false) };
      }
      return null;
    }
    case "away": {
      const list = tx.awayList ?? null;
      if (list == null) return null;
      const label = AWAY_LABEL[list] ?? `${list} list`;
      if (/\b(activated|reinstated|returned)\b/i.test(d)) {
        return { ...base, pill: { kind: "back", label: "Back" }, line: `back from the ${label.toLowerCase()}`, deal: false, big: false, pop: null, link: playerLink(id, false) };
      }
      return { ...base, pill: { kind: "away", label }, line: `placed on the ${label.toLowerCase()}`, deal: false, big: false, pop: null, link: playerLink(id, false) };
    }
    default:
      return null;
  }
}

/** A followed club's trade or free-agent signing → its alert. */
function clubAlert(tx: TransactionDto, f: FollowIdSets): Draft | null {
  const to = teamOf(tx.toTeam?.id);
  const from = teamOf(tx.fromTeam?.id);
  const link = (t: TeamInfo): { to: string; label: string } => ({ to: `/team/${t.abbr}/transactions`, label: "Moves →" });
  const who = (t: TeamInfo): FollowWho => ({ kind: "club", abbr: t.abbr, name: t.name });
  if (tx.type === "trade") {
    if (to != null && f.teams.has(to.id)) {
      return {
        who: who(to),
        names: [tx.player.name],
        pill: { kind: "trade", label: "Trade" },
        line: from != null ? `acquired ${posName(tx)} from the ${from.short}` : `acquired ${posName(tx)}`,
        deal: true,
        big: true,
        pop: { title: `${to.short} acquire ${tx.player.name}`, sub: tradeSub(tx), from: from?.abbr ?? null, to: to.abbr },
        link: link(to),
      };
    }
    if (from != null && f.teams.has(from.id)) {
      return {
        who: who(from),
        names: [tx.player.name],
        pill: { kind: "trade", label: "Trade" },
        line: to != null ? `traded ${posName(tx)} to the ${to.short}` : `traded ${posName(tx)}`,
        deal: true,
        big: true,
        pop: { title: to != null ? `${from.short} trade ${tx.player.name} to the ${to.short}` : `${from.short} trade ${tx.player.name}`, sub: tradeSub(tx), from: from.abbr, to: to?.abbr ?? null },
        link: link(from),
      };
    }
    return null;
  }
  if (tx.type === "signing" && to != null && f.teams.has(to.id)) {
    return {
      who: who(to),
      names: [tx.player.name],
      pill: { kind: "signing", label: "Signing" },
      line: `signed ${posName(tx)}`,
      deal: true,
      big: false,
      pop: null,
      link: link(to),
    };
  }
  // Rev 3: a followed club's claims, tray only (clubs make many small ones).
  if (isClaim(tx) && to != null && f.teams.has(to.id)) {
    return {
      who: who(to),
      names: [tx.player.name],
      pill: { kind: "claim", label: "Claimed" },
      line: from != null ? `claimed ${posName(tx)} off waivers from the ${from.short}` : `claimed ${posName(tx)} off waivers`,
      deal: true,
      big: false,
      pop: null,
      link: link(to),
    };
  }
  return null;
}

/** One move: same date and MLB sentence (a trade sends one row per player). */
export const moveKey = (tx: TransactionDto): string => `${tx.date}|${tx.description}`;

export type FollowSetting = "all" | "deals" | "off";

/**
 * A burst of moves (one event or a catch-up) → alerts, grouped per move.
 * `newClub(tx)` says whether a followed player's signing is with a new club
 * (re-signings stay in the tray). A move with a followed player never also
 * gives his club's alert.
 */
export function buildAlerts(
  txs: readonly TransactionDto[],
  f: FollowIdSets,
  setting: FollowSetting,
  newClub: (tx: TransactionDto) => boolean,
  at: string,
  timed: boolean,
): FollowAlert[] {
  if (setting === "off") return [];
  const byMove = new Map<string, TransactionDto[]>();
  for (const tx of txs) {
    const k = moveKey(tx);
    const l = byMove.get(k) ?? [];
    l.push(tx);
    byMove.set(k, l);
  }
  const out: FollowAlert[] = [];
  for (const [key, rows] of byMove) {
    const when = timed ? at : `${rows[0].date}T12:00:00`;
    const players = rows.filter((r) => f.players.has(r.player.mlbId));
    const make = (d: Draft, ids: string[], k: string): FollowAlert => ({ ...d, key: k, txIds: ids, at: when, timed, read: false, landed: true });
    if (players.length > 0) {
      const drafts = players
        .map((r) => ({ r, d: playerAlert(r, newClub(r)) }))
        .filter((x): x is { r: TransactionDto; d: Draft } => x.d != null && (setting === "all" || x.d.deal));
      if (drafts.length === 0) continue;
      const trades = drafts.filter((x) => x.r.type === "trade");
      if (trades.length > 1) {
        // §3a: one row for several followed players in the same trade.
        const first = trades[0];
        const tos = new Set(trades.map((x) => x.r.toTeam?.id));
        const toNick = nick(first.r.toTeam?.id);
        const names = trades.map((x) => x.r.player.name);
        const more = names.length - 1;
        out.push(
          make(
            {
              ...first.d,
              names,
              line: tos.size === 1 && toNick != null ? `traded to the ${toNick}` : first.r.description,
              pop: first.d.pop != null ? { ...first.d.pop, title: `${first.d.pop.title} · +${more} more` } : null,
            },
            trades.map((x) => x.r.id),
            key,
          ),
        );
      }
      for (const x of drafts) {
        if (trades.length > 1 && x.r.type === "trade") continue;
        out.push(make(x.d, [x.r.id], drafts.length > 1 ? `${key}|${x.r.player.mlbId}` : key));
      }
      continue;
    }
    // Clubs: one row per club per move, naming everyone it acquired (else
    // everyone it sent).
    const byClub = new Map<string, { first: Draft; ids: string[]; acq: TransactionDto[]; sent: TransactionDto[] }>();
    for (const r of rows) {
      const d = clubAlert(r, f);
      if (d == null || d.who.kind !== "club") continue;
      const g = byClub.get(d.who.abbr) ?? { first: d, ids: [], acq: [], sent: [] };
      g.ids.push(r.id);
      if (r.type === "trade" && teamOf(r.toTeam?.id)?.abbr === d.who.abbr) g.acq.push(r);
      else g.sent.push(r);
      byClub.set(d.who.abbr, g);
    }
    for (const [abbr, g] of byClub) {
      const k = byClub.size > 1 ? `${key}|${abbr}` : key;
      if (g.ids.length === 1 || g.first.pill.kind !== "trade") {
        out.push(make(g.first, g.ids, k));
        continue;
      }
      const list = g.acq.length > 0 ? g.acq : g.sent;
      const lead = list[0];
      const club = TEAMS[abbr];
      const other = g.acq.length > 0 ? nick(lead.fromTeam?.id) : nick(lead.toTeam?.id);
      const more = list.length > 1 ? ` · +${list.length - 1} more` : "";
      const line =
        g.acq.length > 0
          ? `acquired ${joinNames(list.map(posName))}${other != null ? ` from the ${other}` : ""}`
          : `traded ${joinNames(list.map(posName))}${other != null ? ` to the ${other}` : ""}`;
      const title =
        g.acq.length > 0
          ? `${club?.short ?? abbr} acquire ${lead.player.name}${more}`
          : `${club?.short ?? abbr} trade ${lead.player.name}${other != null ? ` to the ${other}` : ""}${more}`;
      out.push(
        make(
          { ...g.first, names: list.map((r) => r.player.name), line, pop: g.first.pop != null ? { ...g.first.pop, title } : null },
          g.ids,
          k,
        ),
      );
    }
  }
  return out;
}

/** "A", "A and B", "A, B and C". */
export function joinNames(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** Moves older than this don't alert (a re-stored old row isn't news). */
export const KEEP_DAYS = 7;
export const MAX_ROWS = 30;

export function recentEnough(date: string, now = new Date()): boolean {
  const cut = new Date(now.getTime() - KEEP_DAYS * 86_400_000);
  const ymd = `${cut.getFullYear()}-${String(cut.getMonth() + 1).padStart(2, "0")}-${String(cut.getDate()).padStart(2, "0")}`;
  return date >= ymd;
}

/** `{Today|Yesterday|Mon} · 4:12p` (no time for catch-up). */
export function followWhen(a: Pick<FollowAlert, "at" | "timed">, now = new Date()): string {
  const d = new Date(a.at);
  if (Number.isNaN(d.getTime())) return "";
  const day0 = (x: Date): number => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day0(now) - day0(d)) / 86_400_000);
  const day = diff <= 0 ? "Today" : diff === 1 ? "Yesterday" : d.toLocaleDateString("en-US", { weekday: "short" });
  if (!a.timed) return day;
  const time = d
    .toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })
    .replace(/\s?AM$/, "a")
    .replace(/\s?PM$/, "p");
  return `${day} · ${time}`;
}
