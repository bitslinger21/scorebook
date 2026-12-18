/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import { Fragment } from "react";
import type { ReactElement } from "react";
import { Link } from "react-router-dom";
import { TeamDot } from "../../components/primitives/TeamDot";
import { teamInfo, type PostseasonBracketWire, type PostseasonChampion, type PostseasonSeriesWire, type PostseasonSideWire } from "./postseason";
import "./BracketCard.css";

// The completed bracket as the second off-season card in In the news
// (PROMPT_home_accordion.md §3g). The full bracket is ~300px tall, so this is
// a compact finished bracket built for the 196px slot: the same seven
// mirrored columns, each series two rows of logo · abbr · wins. Layout values
// are the design's (`BracketBanner`), verbatim.

const MB = { row: 17, gap: 14, head: 22, gapW: 18 };
const CELL = MB.row * 2 + 2; // two rows + borders
const BODY = CELL * 2 + MB.gap; // a pair of series
const MID = (BODY - CELL) / 2; // top of a single, centred series
const CENTRES = [CELL / 2, CELL + MB.gap + CELL / 2, BODY / 2]; // pair centres, single centre

type GapKind = "straight2" | "straight1" | "elbow";

function MiniTeam({ side, gold }: { side: PostseasonSideWire; gold: boolean }): ReactElement {
  const won = !side.eliminated;
  const abbr = side.team?.abbr ?? "";
  return (
    <div className={`mb__team${won ? " mb__team--won" : ""}${won && gold ? " mb__team--gold" : ""}`}>
      {side.team != null ? <TeamDot team={teamInfo(abbr, side.team.id)} size={12} /> : <span className="mb__dot-slot" />}
      <span className="mb__abbr">{abbr}</span>
      <span className="mb__spacer" />
      <span className="mb__wins num">{side.wins}</span>
    </div>
  );
}

function resultOf(s: PostseasonSeriesWire): string {
  const [win, lose] = s.high.eliminated ? [s.low, s.high] : [s.high, s.low];
  return `${win.team?.abbr ?? ""} won ${win.wins}–${lose.wins}`;
}

function MiniSeries({ s, top, gold = false }: { s: PostseasonSeriesWire; top: number; gold?: boolean }): ReactElement {
  return (
    <div className={`mb__series${gold ? " mb__series--gold" : ""}`} style={{ top }} title={resultOf(s)}>
      <MiniTeam side={s.high} gold={gold} />
      <div className="mb__divider" />
      <MiniTeam side={s.low} gold={gold} />
    </div>
  );
}

// The connector between two columns; `mirror` for the NL side.
function MiniGap({ kind, mirror = false, outer = false }: { kind: GapKind; mirror?: boolean; outer?: boolean }): ReactElement {
  const W = MB.gapW;
  const m = W / 2;
  const [c0, c1, c2] = CENTRES;
  const d =
    kind === "straight2"
      ? `M0 ${c0} H${W} M0 ${c1} H${W}`
      : kind === "straight1"
        ? `M0 ${c2} H${W}`
        : mirror
          ? `M${W} ${c0} H${m} V${c1} H${W} M${m} ${c2} H0`
          : `M0 ${c0} H${m} V${c1} H0 M${m} ${c2} H${W}`;
  return (
    <svg className={`mb__gap${outer ? " mb__outer" : ""}`} aria-hidden="true" width={W} height={BODY} viewBox={`0 0 ${W} ${BODY}`}>
      <path d={d} fill="none" stroke="var(--color-border-strong)" strokeWidth="1.5" />
    </svg>
  );
}

export function BracketCard({ bracket, champ }: { bracket: PostseasonBracketWire; champ: PostseasonChampion }): ReactElement {
  const one = (s: PostseasonSeriesWire | null): PostseasonSeriesWire[] => (s != null ? [s] : []);
  // `outer`: the wild card and division rounds, dropped on narrow screens
  // so the final four columns still fit the slot.
  const cols = [
    { label: "AL WC", series: bracket.alwc, outer: true },
    { label: "ALDS", series: bracket.alds, outer: true },
    { label: "ALCS", series: one(bracket.alcs), outer: false },
    { label: "World Series", series: one(bracket.ws), outer: false, ws: true },
    { label: "NLCS", series: one(bracket.nlcs), outer: false },
    { label: "NLDS", series: bracket.nlds, outer: true },
    { label: "NL WC", series: bracket.nlwc, outer: true },
  ];
  const gaps: { kind: GapKind; mirror?: boolean; outer?: boolean }[] = [
    { kind: "straight2", outer: true },
    { kind: "elbow", outer: true },
    { kind: "straight1" },
    { kind: "straight1" },
    { kind: "elbow", mirror: true, outer: true },
    { kind: "straight2", outer: true },
  ];
  const champName = teamInfo(champ.team.abbr, champ.team.id).name;
  const oppShort = teamInfo(champ.opp.abbr, champ.opp.id).short;

  return (
    <article
      className="mb"
      aria-label={`${champ.year} postseason bracket. ${champName} beat the ${oppShort} ${champ.w} games to ${champ.l} in the World Series.`}
    >
      <div className="mb__head">
        <span className="mb__eyebrow">{champ.year} Postseason</span>
        <span className="mb__title">Final bracket</span>
        <span className="mb__spacer" />
        <Link to="/postseason" className="mb__link">
          See the full bracket ›
        </Link>
      </div>
      <div className="mb__row">
        {cols.map((c, i) => (
          <Fragment key={c.label}>
            {i > 0 && <MiniGap {...gaps[i - 1]} />}
            <div className={`mb__col${c.outer ? " mb__outer" : ""}`}>
              <div className={`mb__label${c.ws ? " mb__label--ws" : ""}`}>{c.label}</div>
              <div className="mb__body">
                {c.series.length === 2
                  ? c.series.map((s, k) => <MiniSeries key={s.id} s={s} top={k * (CELL + MB.gap)} />)
                  : c.series.map((s) => <MiniSeries key={s.id} s={s} top={MID} gold={c.ws === true} />)}
              </div>
            </div>
          </Fragment>
        ))}
      </div>
    </article>
  );
}
