/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import type { ReactElement } from "react";
import { Link } from "react-router-dom";
import type { LeagueCalendarEventDto, LeagueStatusDto, TransactionDto } from "@bitslinger21/scorebook-client";
import { Headshot } from "../../components/primitives/Headshot";
import { TeamDot } from "../../components/primitives/TeamDot";
import { initials, monDay, pageRange, weekday, type TxDay, type TxFeed } from "../../components/transactions/txPaging";
import { TxFrozen, TxSentence } from "../../components/transactions/TxShared";
import { teamById, type TxFilter, type TxList, type TxWindow } from "./transactions";
import "./TransactionsSection.css";

// Home Transactions body (PROMPT_home_transactions.md §4–§6), ported from
// holistic/home-accordion.jsx TransactionsBody / TxDay / TxRow / TxClubs /
// TxChip / TxMarker / TxFrozen. Rows are MLB's own sentences from the API.

const CHIP: Record<TransactionDto["type"], string> = {
  trade: "Trade",
  signing: "Signing",
  roster: "Roster",
  updown: "Majors ⇄ minors",
  injury: "Injury", // never requested on Home
  assignment: "Minors", // player endpoint only
  draft: "Draft", // player endpoint only
  away: "Away list", // follow-alert event / since only
};

// Nothing under the filter (§6).
const EMPTY: Record<TxFilter, string> = {
  all: "No moves yet.",
  deals: "No trades or free-agent signings yet.",
  mine: "No moves involving the teams and players you follow.",
};

function Club({ id, abbr }: { id: number; abbr: string }): ReactElement {
  const team = teamById(id);
  if (team == null) return <span className="tx__club-abbr">{abbr}</span>;
  return (
    <span className="tx__club" title={team.name}>
      <TeamDot team={team} size={18} />
    </span>
  );
}

// An arrow only between two DIFFERENT clubs. One-club moves (designations,
// releases, signings, elected free agency — which MLB files under toTeam
// though it's the club he left) and moves within one organisation show one
// logo.
function TxClubs({ r }: { r: TransactionDto }): ReactElement | null {
  const { fromTeam: from, toTeam: to } = r;
  if (from != null && to != null && from.id !== to.id) {
    const name = (t: { id: number; abbr: string }): string => teamById(t.id)?.name ?? t.abbr;
    return (
      <span className="tx__clubs" role="img" aria-label={`${name(from)} to ${name(to)}`}>
        <Club id={from.id} abbr={from.abbr} />
        <span className="tx__arrow" aria-hidden="true">
          →
        </span>
        <Club id={to.id} abbr={to.abbr} />
      </span>
    );
  }
  const one = from ?? to;
  return one != null ? <Club id={one.id} abbr={one.abbr} /> : null;
}

function TxRow({ r }: { r: TransactionDto }): ReactElement {
  const club = teamById((r.toTeam ?? r.fromTeam)?.id);
  return (
    <div className="tx__row">
      {/* Most moves involve fringe players with no MLB photo: initials, not MLB's generic badge. */}
      <Headshot
        mlbId={r.player.mlbId}
        initials={initials(r.player.name)}
        teamColor={club?.primary ?? "var(--color-border-strong)"}
        size={30}
        ratio={38 / 30}
        genericFallback={false}
      />
      <div className="tx__body">
        <div className="tx__who">
          <Link to={`/player/${r.player.mlbId}`} className="tx__name">
            {r.player.name}
          </Link>
          {r.player.pos != null && <span className="tx__pos">{r.player.pos}</span>}
        </div>
        <div className="tx__text"><TxSentence r={r} className="tx__em" /></div>
      </div>
      <div className="tx__clubs-cell">
        <TxClubs r={r} />
      </div>
      <div className="tx__chip-cell">
        <span className={`tx__chip tx__chip--${r.type}`}>{CHIP[r.type]}</span>
      </div>
    </div>
  );
}

function TxMarker({ label }: { label: string }): ReactElement {
  return (
    <div className="tx__marker">
      <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
        <path d="M5 0.8 L9.2 5 L5 9.2 L0.8 5 Z" fill="none" stroke="var(--color-accent)" strokeWidth="1.5" />
      </svg>
      <span className="tx__marker-label">{label}</span>
      <span className="tx__marker-rule" />
    </div>
  );
}

function TxDayGroup({ day, markers }: { day: TxDay; markers: readonly LeagueCalendarEventDto[] }): ReactElement {
  return (
    <div>
      {markers.map((m) => (
        <TxMarker key={m.label} label={m.label} />
      ))}
      <div className="tx__day">
        <span className="tx__day-date">{monDay(day.date)}</span>
        <span className="tx__day-dow">{weekday(day.date)}</span>
      </div>
      {day.rows.map((r) => (
        <TxRow key={r.id} r={r} />
      ))}
    </div>
  );
}

const DAY_MS = 24 * 3600_000;

export function TransactionsBody({
  feed,
  list,
  win,
  status,
  filter,
}: {
  feed: TxFeed;
  list: TxList;
  win: TxWindow;
  status: LeagueStatusDto;
  filter: TxFilter;
}): ReactElement {
  const { view, count } = list;

  const frozen = status.lockout.active && status.lockout.since != null ? status.lockout.since : null;
  const notice = frozen != null ? <TxFrozen since={frozen} /> : null;

  if (view == null || !view.ready) {
    return (
      <div className="tx">
        {notice}
        {feed.status === "error" ? (
          <div className="tx__note">
            Couldn't load transactions.{" "}
            <button type="button" className="tx__link" onClick={feed.reload}>
              Try again
            </button>
          </div>
        ) : (
          <div className="tx__note">Loading moves…</div>
        )}
      </div>
    );
  }

  const days = view.shown.flatMap((p) => p.days);

  // Calendar markers only above shown days that have rows (§4b).
  const inWindow = (d: string): boolean => (win.from == null || d >= win.from) && (win.to == null || d <= win.to);
  // Only the ledger's own markers (the Key dates card shows the rest).
  const markers: LeagueCalendarEventDto[] = status.calendar.filter((c) => c.showInLedger && inWindow(c.date));
  // A lockout that ended in the last week reads as a marker on its day (§5).
  const ended = status.lockout.endedAt;
  let endMarker: LeagueCalendarEventDto | null = null;
  if (!status.lockout.active && ended != null && Date.now() - Date.parse(`${ended}T12:00:00Z`) <= 7 * DAY_MS) {
    endMarker = {
      id: `labor-agreement-${ended}`,
      date: ended,
      label: `New labor agreement · ${monDay(ended)}`,
      note: null,
      status: null,
      approximate: false,
      showInLedger: true,
    };
    markers.push(endMarker);
  }
  const markersFor = (date: string): LeagueCalendarEventDto[] => markers.filter((m) => m.date === date);
  const endOnTop = endMarker != null && !days.some((d) => d.date === endMarker.date);
  const next = view.next;

  return (
    <div className="tx">
      {notice}
      {endOnTop && endMarker != null && <TxMarker label={endMarker.label} />}
      {days.length === 0 ? (
        <div className="tx__note">{EMPTY[filter]}</div>
      ) : (
        days.map((d) => <TxDayGroup key={d.date} day={d} markers={markersFor(d.date)} />)
      )}
      {(next != null || count > 1) && (
        <div className="tx__pages">
          {next != null && (
            <button type="button" className="tx__more" onClick={list.showOlder}>
              Show older{" "}
              <span className="tx__more-meta">
                · {next.n} {next.n === 1 ? "move" : "moves"} · {pageRange(next)}
              </span>
            </button>
          )}
          {count > 1 && (
            <button type="button" className="tx__more tx__more--back" onClick={list.backToLatest}>
              Back to latest
            </button>
          )}
        </div>
      )}
    </div>
  );
}
