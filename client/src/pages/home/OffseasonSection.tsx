/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import type { ReactElement, ReactNode } from "react";
import { Link } from "react-router-dom";
import type {
  AwardRowDto,
  AwardWinnerDto,
  LeagueCalendarEventDto,
  LeagueStatusDto,
  OffseasonDto,
} from "@bitslinger21/scorebook-client";
import { TeamDot } from "../../components/primitives/TeamDot";
import { monDay } from "../../components/transactions/txPaging";
import { teamById } from "./transactions";
import {
  activeLockoutSince,
  daysBetween,
  keyDateLabel,
  keyDates,
  localToday,
  lockoutDay,
  nextMilestone,
  offseasonCardKeys,
  type OffseasonFeed,
} from "./offseason";
import "./OffseasonSection.css";

// Home · Off-season body (PROMPT_home_offseason.md §2–§4), ported from
// holistic/home-accordion.jsx OffSeasonBody / OffLabor / OffAwards / OffHof /
// OffSpring. Everything comes from GET /api/league/offseason.

function Card({
  eyebrow,
  title,
  right,
  tone,
  wide,
  children,
}: {
  eyebrow: string;
  title: ReactNode;
  right?: ReactNode;
  tone?: "alert";
  wide?: boolean;
  children: ReactNode;
}): ReactElement {
  return (
    <article className={`offs__card${tone === "alert" ? " offs__card--alert" : ""}${wide ? " offs__card--wide" : ""}`}>
      <div className="offs__head">
        <span className="offs__eyebrow">{eyebrow}</span>
        <span className="offs__spacer" />
        {right}
      </div>
      <h3 className="offs__title">{title}</h3>
      {children}
    </article>
  );
}

const Num = ({ children }: { children: ReactNode }): ReactElement => <span className="offs__num">{children}</span>;

/** "6 PM ET" from an ISO datetime. */
function etTime(iso: string): string {
  const t = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" })
    .format(new Date(iso))
    .replace(":00", "");
  return `${t} ET`;
}

/** "Jan 19" in Eastern time from an ISO datetime. */
function etMonDay(iso: string): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "short", day: "numeric" }).format(new Date(iso));
}

function LaborCard({ d, since, today }: { d: OffseasonDto; since: string; today: string }): ReactElement {
  const next = nextMilestone(d.spring?.milestones, today);
  return (
    <Card
      tone="alert"
      eyebrow="Labor talks"
      title={
        <>
          Lockout · <Num>Day {lockoutDay(since, today)}</Num>
        </>
      }
      right={
        <span className="offs__note">
          Since {monDay(since)} · last one lasted {d.labor.previousLockoutDays} days
        </span>
      }
    >
      <ol className="offs__updates">
        {d.labor.updates.map((u) => (
          <li key={u.id}>
            <span className="offs__update-date">{monDay(u.date)}</span>
            {u.sourceUrl != null ? (
              <a className="offs__update-text" href={u.sourceUrl} target="_blank" rel="noopener noreferrer">
                {u.text}
              </a>
            ) : (
              <span className="offs__update-text">{u.text}</span>
            )}
          </li>
        ))}
      </ol>
      {next != null && (
        <div className="offs__risk">
          First date at risk:{" "}
          <b>
            {next.label.toLowerCase()}, {monDay(next.date)}
          </b>{" "}
          · <Num>{daysBetween(today, next.date)}</Num> days away
        </div>
      )}
    </Card>
  );
}

function Winner({ w }: { w: AwardWinnerDto | null }): ReactElement {
  if (w == null) return <span className="offs__tba">To be announced</span>;
  const team = teamById(w.teamId);
  return (
    <span className="offs__winner">
      {team != null && (
        <span className="offs__dot" title={team.name}>
          <TeamDot team={team} size={16} />
        </span>
      )}
      {w.mlbId != null ? (
        <Link to={`/player/${w.mlbId}`} className="offs__winner-name">
          {w.name}
        </Link>
      ) : (
        <span className="offs__winner-name">{w.name}</span>
      )}
    </span>
  );
}

function AwardsCard({ awards }: { awards: NonNullable<OffseasonDto["awards"]> }): ReactElement {
  // MLB's API has no BBWAA Reliever of the Year (backend report): that row
  // never has winners, so it's left out rather than shown as "to be announced".
  const rows = awards.rows.filter((r: AwardRowDto) => !(r.award === "reliever" && r.al == null && r.nl == null));
  return (
    <Card wide eyebrow="Awards" title={`${awards.season} award winners`} right={<span className="offs__note">Voted by the BBWAA</span>}>
      <div className="offs__awards" role="table" aria-label={`${awards.season} award winners`}>
        <div className="offs__award-row offs__award-row--head" role="row">
          <span role="columnheader" />
          <span className="offs__eyebrow" role="columnheader">
            American League
          </span>
          <span className="offs__eyebrow" role="columnheader">
            National League
          </span>
        </div>
        {rows.map((r) => (
          <div key={r.award} className="offs__award-row" role="row">
            <span className="offs__award" role="rowheader">
              {r.label}
              {r.unanimous === true && (
                <span className="offs__unanimous" title="Both winners unanimous">
                  Unanimous
                </span>
              )}
            </span>
            <span role="cell">
              <Winner w={r.al} />
            </span>
            <span role="cell">
              <Winner w={r.nl} />
            </span>
          </div>
        ))}
      </div>
    </Card>
  );
}

function HallOfFameCard({ h, today, now }: { h: NonNullable<OffseasonDto["hallOfFame"]>; today: string; now: Date }): ReactElement {
  if (h.elected != null) {
    return (
      <Card eyebrow="Hall of Fame" title={`Class of ${h.classYear}`}>
        {h.elected.length === 0 ? (
          <div className="offs__small">No one elected by the writers this year.</div>
        ) : (
          <ul className="offs__list">
            {h.elected.map((e) => (
              <li key={e.name}>
                <span className="offs__list-name">{e.name}</span>
                <span className="offs__spacer" />
                <span className="offs__num offs__pct">{e.percent}%</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    );
  }
  const before = now.getTime() < Date.parse(h.resultsAt);
  const n = daysBetween(today, localToday(new Date(h.resultsAt)));
  return (
    <Card
      eyebrow="Hall of Fame"
      title={`Class of ${h.classYear} · results ${etMonDay(h.resultsAt)} · ${etTime(h.resultsAt)}`}
      right={
        before ? (
          <span className="offs__note">{n <= 0 ? "today" : <>in <Num>{n}</Num> {n === 1 ? "day" : "days"}</>}</span>
        ) : (
          <span className="offs__note">results due</span>
        )
      }
    >
      <div className="offs__small offs__hof-line">
        <Num>{h.onBallot}</Num> on the ballot · <Num>{h.newcomers}</Num> first-timers · 75% of the vote to get in · inducted{" "}
        {monDay(h.inductionDate)}
      </div>
      {h.watch.length > 0 && (
        <>
          <span className="offs__eyebrow">Names to watch</span>
          <ul className="offs__list offs__list--watch">
            {h.watch.map((w) => (
              <li key={w.name}>
                <span className="offs__list-name">{w.name}</span>
                <span className="offs__spacer" />
                <span className="offs__note">{w.note}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}

function SpringCard({ spring, today, lockedOut }: { spring: NonNullable<OffseasonDto["spring"]>; today: string; lockedOut: boolean }): ReactElement {
  const next = nextMilestone(spring.milestones, today);
  return (
    <Card
      eyebrow="Spring training"
      title={
        next != null ? (
          <>
            {next.label} in <Num>{daysBetween(today, next.date)}</Num> {daysBetween(today, next.date) === 1 ? "day" : "days"}
          </>
        ) : (
          "Spring training"
        )
      }
      right={lockedOut ? <span className="offs__note offs__note--alert">Depends on a new labor deal</span> : null}
    >
      <ul className="offs__milestones">
        {spring.milestones.map((m) => {
          const isNext = next != null && m.key === next.key;
          const n = daysBetween(today, m.date);
          return (
            <li key={m.key} className={isNext ? "offs__milestone--next" : undefined}>
              <span className="offs__ms-date">
                {m.approximate ? "~" : ""}
                {monDay(m.date)}
              </span>
              <span className="offs__ms-label">{m.label}</span>
              <span className="offs__note">
                {m.approximate ? "varies by club" : n < 0 ? "passed" : <><Num>{n}</Num> {n === 1 ? "day" : "days"}</>}
              </span>
            </li>
          );
        })}
      </ul>
      {lockedOut && <div className="offs__small offs__spring-foot">Dates are MLB's schedule; they hold only if a deal is reached in time.</div>}
    </Card>
  );
}

const STATUS_LABEL: Record<string, string> = { postponed: "Postponed", canceled: "Canceled" };

/** Key dates (rev 2 §3e): done dates ticked, the next one highlighted. */
function KeyDatesCard({ rows, today }: { rows: readonly LeagueCalendarEventDto[]; today: string }): ReactElement {
  const next = rows.find((r) => !r.approximate && r.date > today);
  return (
    <Card eyebrow="Off-season calendar" title="Key dates" right={<span className="offs__note">Done dates ticked</span>}>
      <ol className="offs__keydates">
        {rows.map((r) => {
          const done = r.date <= today;
          const isNext = next != null && r.id === next.id;
          const cls = done ? " offs__kd--done" : isNext ? " offs__kd--next" : "";
          return (
            <li key={r.id} className={`offs__kd${cls}`}>
              <span className="offs__kd-mark" aria-hidden="true">
                {done ? "✓" : isNext ? "●" : "○"}
              </span>
              <span className="offs__kd-date">
                {r.approximate ? "~" : ""}
                {monDay(r.date)}
              </span>
              <span className="offs__kd-body">
                <span className="offs__kd-label">{keyDateLabel(r)}</span>
                {r.status != null && <span className="offs__kd-status">{STATUS_LABEL[r.status] ?? r.status}</span>}
                {r.note != null && r.note !== "" && <span className="offs__kd-note">{r.note}</span>}
              </span>
            </li>
          );
        })}
      </ol>
    </Card>
  );
}

export function OffseasonBody({
  feed,
  status,
  today,
}: {
  feed: OffseasonFeed;
  status: LeagueStatusDto | null;
  today: string;
}): ReactElement {
  if (feed.status === "error") {
    return (
      <div className="offs__msg">
        Couldn't load off-season updates.{" "}
        <button type="button" className="offs__link" onClick={feed.reload}>
          Try again
        </button>
      </div>
    );
  }
  const d = feed.data;
  if (feed.status === "loading" || d == null) return <div className="offs__msg">Loading…</div>;
  const now = new Date();
  const since = activeLockoutSince(status, d);
  return (
    <div className="offs">
      {offseasonCardKeys(d, status, today).map((k) => {
        if (k === "labor" && since != null) return <LaborCard key={k} d={d} since={since} today={today} />;
        if (k === "awards" && d.awards != null) return <AwardsCard key={k} awards={d.awards} />;
        if (k === "hof" && d.hallOfFame != null) return <HallOfFameCard key={k} h={d.hallOfFame} today={today} now={now} />;
        if (k === "keydates") return <KeyDatesCard key={k} rows={keyDates(status)} today={today} />;
        if (k === "spring" && d.spring != null) {
          return <SpringCard key={k} spring={d.spring} today={today} lockedOut={since != null} />;
        }
        return null;
      })}
    </div>
  );
}
