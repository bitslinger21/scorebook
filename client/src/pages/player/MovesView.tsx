/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import "./MovesView.css";
import { Fragment, useMemo, useState } from "react";
import type { ReactElement } from "react";
import type { PlayerTransactionDto, TransactionDtoFromTeam } from "@bitslinger21/scorebook-client";
import { Card } from "../../components/primitives/Card";
import { TeamDot } from "../../components/primitives/TeamDot";
import { TxSentence } from "../../components/transactions/TxShared";
import { monDay } from "../../components/transactions/txPaging";
import { careerPath, draftedBy, groupByYear, LEVEL_NAME, stepYears, teamById, useMoves, type PathStep } from "./moves";

// Player → History → Moves (PROMPT_player_moves.md): the career path strip and
// every move of the career, grouped by year, newest first.

const TAG: Readonly<Record<string, string>> = {
  trade: "Trade",
  signing: "Signing",
  roster: "Roster",
  updown: "Roster",
  draft: "Draft",
  assignment: "Minors",
};
const SHOW_MAX = 150;

/** One side of a move: the club's logo at MLB level (or unknown level), a level badge for an affiliate. */
function Side({ t }: { t: TransactionDtoFromTeam | null }): ReactElement | null {
  if (t == null) return null;
  const club = teamById(t.id);
  if (t.level == null || t.level === "MLB") {
    if (club == null) return null;
    return <span className="mv__side" title={club.name}><TeamDot team={club} size={20} /></span>;
  }
  const lvl = LEVEL_NAME[t.level] ?? t.level;
  return (
    <span className="mv__lvl" title={club != null ? `${lvl} · ${club.name} affiliate` : lvl}>
      {t.level}
    </span>
  );
}

function Clubs({ r }: { r: PlayerTransactionDto }): ReactElement | null {
  const a = r.fromTeam;
  const b = r.toTeam;
  const same = a != null && b != null && a.id === b.id && a.level === b.level;
  if (a != null && b != null && !same) {
    return (
      <span className="mv__clubs">
        <Side t={a} />
        <span className="mv__arrow">→</span>
        <Side t={b} />
      </span>
    );
  }
  return <Side t={b ?? a} />;
}

function Step({ p, current }: { p: PathStep; current: boolean }): ReactElement {
  const club = p.kind === "club" ? teamById(p.id) : undefined;
  return (
    <div className={`mv__step mv__step--${p.kind}${current ? " mv__step--now" : ""}`}>
      {p.kind === "club" ? (
        <div className="mv__step-club">
          {club != null && <TeamDot team={club} size={16} />}
          <span className="mv__eyebrow">{club?.short ?? "MLB"}</span>
        </div>
      ) : (
        <span className="mv__eyebrow">{p.kind === "fa" ? "Free agent" : LEVEL_NAME[p.level]}</span>
      )}
      <div className="mv__step-yr">{stepYears(p)}</div>
    </div>
  );
}

function PathCard({ path, title, subtitle, loading }: { path: PathStep[]; title: string; subtitle: string; loading?: boolean }): ReactElement {
  return (
    <Card title={title} subtitle={subtitle} className="mv__path-card">
      <div className="mv__path">
        {loading
          ? [0, 1, 2].map((i) => (
              <Fragment key={i}>
                {i > 0 && <div className="mv__join" />}
                <div className="mv__step mv__step--ghost" />
              </Fragment>
            ))
          : path.map((p, i) => (
              <Fragment key={i}>
                {i > 0 && <div className="mv__join" />}
                <Step p={p} current={i === path.length - 1 && (p.kind === "fa" || (p.kind === "club" && p.to == null))} />
              </Fragment>
            ))}
      </div>
    </Card>
  );
}

export function MovesView({
  mlbId,
  scope,
  debut,
  currentTeamId,
}: {
  mlbId: number | null;
  scope: "all" | "mlb";
  /** The bio's mlbDebutDate (YYYY-MM-DD), null before a debut. */
  debut: string | null;
  currentTeamId: number | null;
}): ReactElement {
  const { state, retry } = useMoves(mlbId);
  const [showAll, setShowAll] = useState(false);
  const all = useMemo(() => (state.status === "ok" ? state.rows : []), [state]);
  const rows = useMemo(() => (scope === "mlb" ? all.filter((r) => r.scope === "mlb") : all), [all, scope]);

  if (state.status === "loading") {
    return (
      <div>
        <PathCard path={[]} title="Career path" subtitle="Levels and clubs" loading />
        <Card title="Career moves" padless>
          <div className="mv__msg">Loading moves…</div>
        </Card>
      </div>
    );
  }
  if (state.status === "error") {
    return (
      <Card title="Career moves" padless>
        <div className="mv__msg">
          Couldn't load this player's moves.{" "}
          <button type="button" className="mv__link" onClick={retry}>Try again</button>
        </div>
      </Card>
    );
  }

  let path = careerPath(all, debut);
  // §7: no moves on record → what the debut alone gives.
  if (all.length === 0 && debut != null && currentTeamId != null) {
    path = [{ kind: "club", id: currentTeamId, from: Number(debut.slice(0, 4)), to: null }];
  }
  const debuted = path.some((p) => p.kind === "club" || p.kind === "fa");
  const shown = showAll ? rows : rows.slice(0, SHOW_MAX);
  const years = groupByYear(shown);
  const n = rows.length;

  return (
    <div>
      {path.length > 0 && (
        <PathCard path={path} title={debuted ? "Career path" : "Path to the majors"} subtitle={draftedBy(all) ?? "Levels and clubs"} />
      )}
      <Card
        title="Career moves"
        subtitle={`${n} ${n === 1 ? "move" : "moves"} · newest first${scope === "mlb" ? " · major-league moves only" : ""}`}
        padless
      >
        {years.length === 0 && (
          <div className="mv__msg">{scope === "mlb" && all.length > 0 ? "No major-league moves yet." : "No moves on record."}</div>
        )}
        {years.map((g) => (
          <div key={g.year} className="mv__year">
            <div className="mv__year-n">{g.year}</div>
            <div>
              {g.rows.map((r) => (
                <div key={r.id} className="mv__row">
                  <div className="mv__date">{monDay(r.date)}</div>
                  <div><Clubs r={r} /></div>
                  <div className={`mv__text${r.scope === "minors" ? " mv__text--minors" : ""}`}>
                    <TxSentence r={r} className="mv__em" />
                  </div>
                  <span className={`mv__tag mv__tag--${r.type}`}>{TAG[r.type] ?? "Roster"}</span>
                </div>
              ))}
            </div>
          </div>
        ))}
      </Card>
      {!showAll && n > SHOW_MAX && (
        <button type="button" className="mv__link mv__more" onClick={() => setShowAll(true)}>
          Show all {n}
        </button>
      )}
      <div className="mv__foot">Injured-list moves aren't shown here.</div>
    </div>
  );
}
