/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import { useEffect, useMemo, useState } from "react";
import type { ReactElement } from "react";
import { Link } from "react-router-dom";
import { BrandHeader } from "../components/primitives/BrandHeader";
import { PageTitle } from "../components/primitives/PageTitle";
import { TeamDot } from "../components/primitives/TeamDot";
import { Headshot } from "../components/primitives/Headshot";
import { Segmented } from "../components/primitives/Segmented";
import { playersApi } from "../api/baseballApiClient";
import { TEAMS } from "../utils/teams";
import {
  follow,
  unfollow,
  useFollowing,
  MAX_FOLLOWED,
  type FollowedEntity,
} from "../utils/following";
import { ChampionBanner, PlayoffBracket } from "./home/PlayoffBracket";
import { championOf, usePostseason } from "./home/postseason";
import { FollowCard } from "./home/FollowCard";
import { ClipOverlay } from "./home/ClipOverlay";
import { AccSection } from "./home/AccSection";
import { BracketCard } from "./home/BracketCard";
import { NewsDeck, StoryCard, type NewsItem } from "./home/NewsDeck";
import { todayGamesPhoto, type NewsStory } from "./home/newsPhotos";
import { slateSentence, todayIso, useTodaySlate } from "./home/todaySlate";
import { clipKey, playClips, useFollowClips, type FollowRowWire } from "./home/following";
import { useLeagueStatus } from "./home/leagueStatus";
import { localToday, offseasonCardKeys, offseasonSummary, showOffseason, useOffseason } from "./home/offseason";
import { OffseasonBody } from "./home/OffseasonSection";
import { followStatus, usePlayerStatuses, useTeamIlCounts } from "../utils/availability";
import type { StatusPillModel } from "../components/primitives/StatusPill";
import { followIds, txSummary, txWindow, useTransactions, useTxList, type TxFilter } from "./home/transactions";
import { TransactionsBody } from "./home/TransactionsSection";
import { FollowAlertSetting } from "../components/alerts/FollowAlertSetting";
import "./HomePage.css";

// HOME — the app's front door. Answers "what deserves my attention", not
// "show me everything" (that's Games/Standings/Leaders).
// Layout per PROMPT_home_accordion.md: stacked accordion sections — In the
// news, Transactions (PROMPT_home_transactions.md), Following, Races, Chases.

// ── Following — a narrow sticky rail, not a wide tile grid (§A1, A5) ─────

const FOLLOWING_REFRESH_MS = 30_000;
const STATE_ORDER: Record<FollowRowWire["state"], number> = {
  live: 0,
  final: 1,
  scheduled: 2,
  idle: 3,
};

function useFollowingRows(entities: FollowedEntity[]): FollowRowWire[] {
  const [rows, setRows] = useState<FollowRowWire[]>([]);
  const teamAbbrs = entities.filter((e) => e.kind === "team").map((e) => e.id);
  const playerIds = entities.filter((e) => e.kind === "player").map((e) => e.id);
  const key = `${teamAbbrs.join(",")}|${playerIds.join(",")}`;

  useEffect(() => {
    if (entities.length === 0) {
      setRows([]);
      return;
    }
    let cancelled = false;
    const load = (): void => {
      const params = new URLSearchParams();
      if (teamAbbrs.length > 0) params.set("teams", teamAbbrs.join(","));
      if (playerIds.length > 0) params.set("players", playerIds.join(","));
      // Game times on the cards are written in the viewer's own timezone.
      params.set("tz", Intl.DateTimeFormat().resolvedOptions().timeZone);
      void fetch(`/api/home/following?${params.toString()}`)
        .then((res) => (res.ok ? res.json() : Promise.reject(new Error("bad response"))))
        .then((res: { rows: FollowRowWire[] }) => {
          if (!cancelled) setRows(res.rows);
        })
        .catch(() => {
          // Leave the last successfully loaded rows rather than blanking out.
        });
    };
    load();
    const id = window.setInterval(load, FOLLOWING_REFRESH_MS);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return rows;
}

// One panel, two entrances (the "Manage" link when the user follows
// something, "Choose teams and players" from the empty state) — never a
// separate onboarding picker, per spec.
function ManagePanel({ onClose }: { onClose: () => void }): ReactElement {
  const following = useFollowing();
  const [query, setQuery] = useState("");
  const [playerResults, setPlayerResults] = useState<
    { mlbId: number; name: string; teamAbbr: string }[]
  >([]);
  const atCap = following.length >= MAX_FOLLOWED;

  const teamResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q === "") return [];
    return Object.values(TEAMS)
      .filter((t) => t.name.toLowerCase().includes(q) || t.abbr.toLowerCase() === q)
      .slice(0, 5);
  }, [query]);

  useEffect(() => {
    const q = query.trim();
    if (q === "") {
      setPlayerResults([]);
      return;
    }
    let cancelled = false;
    void playersApi
      .playersSearchPlayers(q, String(new Date().getFullYear()))
      .then((res) => {
        if (!cancelled) setPlayerResults(res.data);
      })
      .catch(() => {
        if (!cancelled) setPlayerResults([]);
      });
    return () => {
      cancelled = true;
    };
  }, [query]);

  return (
    <div className="home__manage-backdrop" onClick={onClose}>
      <div className="home__manage-panel" onClick={(e) => e.stopPropagation()}>
        <div className="home__manage-head">
          <span className="home__eyebrow">Following</span>
          <span className="home__manage-count num">{following.length}/{MAX_FOLLOWED}</span>
          <button type="button" className="home__manage-close" aria-label="Close" onClick={onClose}>
            ✕
          </button>
        </div>
        <input
          className="home__manage-search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search teams or players…"
          autoFocus
        />
        {atCap && (
          <div className="home__manage-cap-note">
            You're following {MAX_FOLLOWED} — remove one to add another.
          </div>
        )}
        {query.trim() !== "" && (
          <div className="home__manage-results">
            {teamResults.map((t) => (
              <button
                key={t.abbr}
                type="button"
                className="home__manage-result"
                disabled={atCap}
                onClick={() => {
                  follow({ kind: "team", id: t.abbr, name: t.name });
                  setQuery("");
                }}
              >
                <TeamDot team={t} size={22} />
                <span>{t.name}</span>
              </button>
            ))}
            {playerResults.map((p) => (
              <button
                key={p.mlbId}
                type="button"
                className="home__manage-result"
                disabled={atCap}
                onClick={() => {
                  follow({ kind: "player", id: String(p.mlbId), name: p.name });
                  setQuery("");
                }}
              >
                <Headshot mlbId={p.mlbId} initials={p.name.split(" ").map((w) => w[0]).join("")} teamColor={TEAMS[p.teamAbbr]?.primary ?? "var(--color-border-strong)"} size={22} />
                <span>{p.name}</span>
                <span className="home__manage-result-meta">{p.teamAbbr}</span>
              </button>
            ))}
          </div>
        )}
        <div className="home__manage-list">
          {following.map((e) => (
            <div key={`${e.kind}:${e.id}`} className="home__manage-list-row">
              <span>{e.name}</span>
              <button type="button" className="home__manage-remove" onClick={() => unfollow(e.kind, e.id)}>
                Remove
              </button>
            </div>
          ))}
        </div>
        <FollowAlertSetting />
      </div>
    </div>
  );
}

// ── Races (divisions + wild card) and Chases — SEPARATE sections (§A6) ──
// A team race has a cut line, a deadline and an elimination rule; a chase
// has none of them. Races render as plain columns (no bordered panels —
// the column IS the container); chases keep a light panel per category.

interface RaceTeamRowWire {
  abbr: string;
  displayName: string;
  record: string;
  gamesBack: string;
  holdingSpot?: boolean;
}
interface ChaseRowWire {
  playerName: string;
  teamAbbr: string | null;
  value: string;
}
interface RaceGroupWire {
  title: string;
  note: string;
  clinchedAbbr: string | null;
  kind: "division" | "wildcard";
  rows: RaceTeamRowWire[];
}
interface ChaseGroupWire {
  title: string;
  kind: "chase";
  group: "hitting" | "pitching";
  league?: "AL" | "NL";
  rows: ChaseRowWire[];
}
interface RacesWire {
  mode: "full" | "early";
  note: string;
  divisions: RaceGroupWire[];
  wildCards: RaceGroupWire[];
  chases: ChaseGroupWire[];
}

const RACES_REFRESH_MS = 5 * 60_000;

function useRaces(): RacesWire | null {
  const [data, setData] = useState<RacesWire | null>(null);

  useEffect(() => {
    let cancelled = false;
    const load = (): void => {
      void fetch("/api/home/races")
        .then((res) => (res.ok ? res.json() : Promise.reject(new Error("bad response"))))
        .then((res: RacesWire) => {
          if (!cancelled) setData(res);
        })
        .catch(() => {
          // Leave whatever was last successfully loaded.
        });
    };
    load();
    const id = window.setInterval(load, RACES_REFRESH_MS);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, []);

  return data;
}

function RaceColumn({ race }: { race: RaceGroupWire }): ReactElement {
  // A decided race is ONE LINE: name + green CLINCHED left, logo + full
  // club name right-justified.
  if (race.clinchedAbbr != null) {
    const team = TEAMS[race.clinchedAbbr];
    return (
      <div className="race__group">
        <div className="race__clinched-line">
          <span className="race__clinched-title">{race.title}</span>
          <span className="race__clinched-pill">CLINCHED</span>
          <span className="race__clinched-spacer" />
          {team && <TeamDot team={team} size={18} />}
          <span className="race__clinched-name">{team?.name ?? race.clinchedAbbr}</span>
        </div>
      </div>
    );
  }

  return (
    <div className="race__group">
      <div className="race__group-head">
        <span className="race__group-title">{race.title}</span>
        <span className="race__group-note">{race.note}</span>
      </div>
      {race.rows.map((r) => {
        const team = TEAMS[r.abbr];
        return (
          <div
            key={r.abbr}
            className={`race__row${race.kind === "wildcard" ? (r.holdingSpot ? " race__row--holding" : " race__row--out") : ""}`}
          >
            {/* The tick/logo slots always render (even when empty) — a
                conditionally-omitted grid child shifts every sibling after
                it into the wrong track, which is what squeezed the name
                column down to the logo track's width. */}
            <span className="race__tick" />
            <span className="race__logo-slot">{team && <TeamDot team={team} size={20} />}</span>
            <span className="race__name">{r.displayName}</span>
            <span className="race__record num">{r.record}</span>
            <span className={`race__gb num${r.gamesBack === "IN" ? " race__gb--in" : ""}`}>{r.gamesBack}</span>
          </div>
        );
      })}
    </div>
  );
}

// April quiet mode — six division one-liners, no wild cards, no chases. A
// signed number alone beside a record read as another record, so the
// margin is written as prose.
function EarlySeasonDivisionLine({ race }: { race: RaceGroupWire }): ReactElement {
  const leader = race.rows[0];
  const team = leader != null ? TEAMS[leader.abbr] : undefined;
  return (
    <div className="race__early-row">
      {team && <TeamDot team={team} size={18} />}
      <span className="race__name">{leader?.displayName}</span>
      <span className="race__record num">{leader?.record}</span>
      <span className="race__early-note">{race.note}</span>
    </div>
  );
}

function ChasePanel({ chase }: { chase: ChaseGroupWire }): ReactElement {
  return (
    <div className="chase__panel">
      <div className="chase__panel-head">
        <span className="chase__panel-title">{chase.title}</span>
      </div>
      {chase.rows.map((r, i) => {
        const team = r.teamAbbr != null ? TEAMS[r.teamAbbr] : undefined;
        return (
          <div key={r.playerName} className={`chase__row${i === 0 ? " chase__row--leader" : ""}`}>
            {/* All four slots always render (empty when data's missing) — a
                conditionally-omitted grid child shifts every sibling after
                it into the wrong track. */}
            <span className="chase__logo-slot">{team && <TeamDot team={team} size={18} />}</span>
            <span className="chase__name">{r.playerName}</span>
            <span className="chase__abbr num">{r.teamAbbr ?? ""}</span>
            <span className="chase__value num">{r.value}</span>
          </div>
        );
      })}
    </div>
  );
}

function formatToday(): string {
  return new Date().toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
}

// The day's stories, in deck order. There's no news feed yet, so this is
// empty; when one lands, each story carries its player and source photo and
// storyPhoto() (home/newsPhotos.ts) picks each card's picture (§4a).
const NEWS_STORIES: readonly NewsStory[] = [];

// Every load starts the same way: In the news open, the rest closed (§2).
// Nothing is remembered between visits.
const ACC_OPEN = { news: true, offs: false, tx: false, following: false, races: false, chases: false };

// Trades & signings first, and selected on every load (§3).
const TX_FILTERS: { key: TxFilter; label: string }[] = [
  { key: "deals", label: "Trades & signings" },
  { key: "all", label: "All" },
  { key: "mine", label: "Your follows" },
];
type SectionKey = keyof typeof ACC_OPEN;

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

export default function HomePage(): ReactElement {
  const [open, setOpen] = useState(ACC_OPEN);
  const toggle = (k: SectionKey) => (): void => setOpen((o) => ({ ...o, [k]: !o[k] }));
  const following = useFollowing();
  const followRows = useFollowingRows(following);
  const sortedFollowRows = [...followRows].sort((a, b) => STATE_ORDER[a.state] - STATE_ORDER[b.state]);
  const livePlaying = followRows.filter((r) => r.state === "live").length;
  const [managing, setManaging] = useState(false);
  const followClips = useFollowClips(followRows);
  const [playing, setPlaying] = useState<{ row: FollowRowWire; clipId: string } | null>(null);
  const races = useRaces();
  // Once all 12 berths are clinched the bracket takes Races' slot, and
  // Chases goes with it (PROMPT_postseason_bracket.md §1). Once the World
  // Series is decided it's the off-season (§5): the champion banner leads In
  // the news, and Races and Chases are hidden.
  const { data: postseason, failed: postseasonFailed } = usePostseason();
  const slate = useTodaySlate();
  const bracket = postseason?.active ? postseason.bracket : null;
  const champ = bracket != null ? championOf(bracket) : null;
  // No default season (§5a): it's unknown until the data says, and nothing
  // that depends on it draws an in-season version first. Without the World
  // Series answer, an empty schedule today stands in for "season over".
  const season: "unknown" | "in" | "off" =
    postseason != null
      ? champ != null ? "off" : "in"
      : postseasonFailed && slate != null
        ? slate.final + slate.live + slate.scheduled === 0 ? "off" : "in"
        : "unknown";
  const followedTeams = useMemo(() => new Set(following.filter((f) => f.kind === "team").map((f) => f.id)), [following]);
  // Chases showed both leagues stacked (6 panels per column) — a lot of
  // vertical space for a curated Home section when Leaders already owns
  // "show me everything" (and has this exact League control already).
  const [chaseLeague, setChaseLeague] = useState<"AL" | "NL">("AL");
  // Transactions shows off-season/preseason and in the trade-deadline window,
  // decided by league status alone (§1); held until it's known.
  const leagueStatus = useLeagueStatus();
  const txWin = leagueStatus != null ? txWindow(leagueStatus) : null;
  const txFeed = useTransactions(txWin);
  const txFollows = useMemo(() => followIds(following), [following]);
  const [txFilter, setTxFilter] = useState<TxFilter>("deals");
  const txList = useTxList(txFeed, txFilter, txFollows);
  // Off-season (World Series → Opening Day), from league status (PROMPT_home_offseason.md §1).
  const offShown = showOffseason(leagueStatus);
  const offFeed = useOffseason(offShown);
  const today = localToday();
  // Availability pills on Following rows (PROMPT_unavailable.md §4): not in
  // the off-season, when the IL is cleared and the away lists don't apply.
  const availOn = leagueStatus != null && leagueStatus.phase !== "offseason";
  const followedPlayerIds = useMemo(
    () => following.filter((f) => f.kind === "player").map((f) => Number(f.id)).filter((n) => Number.isFinite(n)),
    [following],
  );
  const followedTeamIds = useMemo(
    () => following.filter((f) => f.kind === "team").map((f) => TEAMS[f.id]?.id).filter((n): n is number => n != null),
    [following],
  );
  const playerStatuses = usePlayerStatuses(followedPlayerIds, availOn);
  const teamIlCounts = useTeamIlCounts(followedTeamIds, availOn);
  const rowStatus = (row: FollowRowWire): { pill: StatusPillModel; facts: string | null } | null => {
    if (!availOn) return null;
    if (row.kind === "player" && row.mlbId != null) return followStatus(playerStatuses[row.mlbId]);
    const teamId = row.kind === "team" ? TEAMS[row.id]?.id : undefined;
    const n = teamId != null ? (teamIlCounts[teamId] ?? 0) : 0;
    return n > 0
      ? { pill: { tone: "il", label: `${n} on IL`, title: `${n} on the injured list` }, facts: null }
      : null;
  };
  // Hidden when no card has data; held (with "Loading…") until the data says.
  const offHasCards = offFeed.status !== "ok" || (offFeed.data != null && offseasonCardKeys(offFeed.data, leagueStatus, today).length > 0);

  const news: NewsItem[] = [];
  if (champ != null && bracket != null) {
    news.push({ id: "champ", node: <ChampionBanner c={champ} followed={followedTeams} /> });
    news.push({ id: "bracket", node: <BracketCard bracket={bracket} champ={champ} /> });
  } else if (season === "in" && slate != null) {
    // Today's games shows the top story's player (§4a); with no stories, a plain panel.
    const todayPhoto = todayGamesPhoto(NEWS_STORIES);
    news.push({
      id: "today",
      node: (
        <StoryCard
          photo={todayPhoto.photo}
          photoAlt={todayPhoto.alt}
          eyebrow="Today"
          title="Today's games"
          body={slateSentence(slate)}
          footer={
            <Link
              to="/games"
              className="story__link"
              onClick={() => {
                // Games remembers the last date it showed (br-selected-date) —
                // a bare link there lands on whatever day was last browsed
                // instead of today, which is what this card promised.
                try {
                  window.localStorage.setItem("br-selected-date", todayIso());
                } catch {
                  // ignore
                }
              }}
            >
              See the list of games ›
            </Link>
          }
        />
      ),
    });
  }
  const newsSummary = open.news || news.length === 0
    ? null
    : `${champ != null ? `${champ.year} World Series champions` : "Today's games"} · ${plural(news.length, "item", "items")}`;

  // Still waiting on the season, or in-season with today's schedule not in yet.
  const newsPending = season === "unknown" || (season === "in" && slate == null);

  const showRaces = season === "in" && (bracket != null || races != null);
  const showChases = season === "in" && bracket == null && races != null && races.mode === "full" && races.chases.length > 0;

  return (
    <>
      <BrandHeader active="home" iqContext="Today across the league" />
      <div className="home-page">
        <PageTitle title="Home" subtitle={formatToday()} />

        <div className="home__sections">
          <AccSection id="news" label="In the news" summary={newsSummary} open={open.news} onToggle={toggle("news")}>
            {/* The placeholder keeps room for the off-season deck's sheet and
                dots (two items: banner + bracket). Until a news feed exists,
                in-season is the one Today's games card. */}
            <NewsDeck items={news} pending={newsPending ? 2 : undefined} />
          </AccSection>

          {offShown && offHasCards && (
            <AccSection
              id="offs"
              label="Off-season"
              summary={offseasonSummary(offFeed, leagueStatus, today)}
              open={open.offs}
              onToggle={toggle("offs")}
            >
              <OffseasonBody feed={offFeed} status={leagueStatus} today={today} />
            </AccSection>
          )}

          {leagueStatus != null && txWin != null && (
            <AccSection
              id="tx"
              label="Transactions"
              summary={txSummary(txFeed, leagueStatus, txFollows, txFilter)}
              right={
                <Segmented
                  items={TX_FILTERS.map((f) => f.label)}
                  active={TX_FILTERS.findIndex((f) => f.key === txFilter)}
                  onClick={(i) => setTxFilter(TX_FILTERS[i].key)}
                  size="sm"
                />
              }
              open={open.tx}
              onToggle={toggle("tx")}
            >
              <TransactionsBody feed={txFeed} list={txList} win={txWin} status={leagueStatus} filter={txFilter} />
            </AccSection>
          )}

          {season !== "unknown" && <AccSection
            id="following"
            label="Following"
            summary={
              following.length === 0
                ? "Nothing followed yet"
                : `${following.length} followed${livePlaying > 0 ? ` · ${livePlaying} playing now` : ""}`
            }
            right={
              following.length > 0 ? (
                <button type="button" className="home__manage" onClick={() => setManaging(true)}>
                  Manage
                </button>
              ) : undefined
            }
            open={open.following}
            onToggle={toggle("following")}
          >
            {following.length === 0 ? (
              <div className="home__follow-empty">
                <p>Follow teams and players to see what's happening with the baseball you care about.</p>
                <button type="button" className="home__follow-empty-btn" onClick={() => setManaging(true)}>
                  Choose teams and players
                </button>
              </div>
            ) : (
              <div className="home__follow-grid">
                {sortedFollowRows.map((row) => {
                  const key = clipKey(row);
                  return (
                    <FollowCard
                      key={`${row.kind}:${row.id}`}
                      row={row}
                      clips={playClips(key != null ? followClips[key] : undefined)}
                      onPlayClip={(id) => setPlaying({ row, clipId: id })}
                      status={rowStatus(row)}
                    />
                  );
                })}
              </div>
            )}
          </AccSection>}
          {managing && <ManagePanel onClose={() => setManaging(false)} />}
          {playing != null && (() => {
            const key = clipKey(playing.row);
            const clips = playClips(key != null ? followClips[key] : undefined);
            if (clips.length === 0) return null;
            return (
              <ClipOverlay
                title={`${playing.row.name} · today`}
                clips={clips}
                activeId={playing.clipId}
                gameId={playing.row.gameId}
                live={playing.row.state === "live"}
                onPick={(clipId) => setPlaying({ row: playing.row, clipId })}
                onClose={() => setPlaying(null)}
              />
            );
          })()}

          {showRaces && (
            <AccSection
              id="races"
              label={bracket != null ? "Postseason" : "Races"}
              summary={bracket != null ? postseason?.note : races?.note}
              open={open.races}
              onToggle={toggle("races")}
            >
              {bracket != null ? (
                <PlayoffBracket bracket={bracket} followedTeams={[...followedTeams]} />
              ) : races != null && races.mode === "early" ? (
                <div className="race__early-grid">
                  {races.divisions.map((r) => (
                    <EarlySeasonDivisionLine key={r.title} race={r} />
                  ))}
                </div>
              ) : races != null ? (
                <div className="race__columns">
                  <div className="race__column-group">
                    {races.divisions.map((r) => (
                      <RaceColumn key={r.title} race={r} />
                    ))}
                  </div>
                  <div className="race__column-rule" />
                  <div className="race__column-group">
                    {races.wildCards.map((r) => (
                      <RaceColumn key={r.title} race={r} />
                    ))}
                  </div>
                </div>
              ) : null}
            </AccSection>
          )}

          {showChases && races != null && (
            <AccSection
              id="chases"
              label="Chases"
              summary="Individual leaders · top three"
              right={
                <Segmented
                  items={["AL", "NL"]}
                  active={chaseLeague === "AL" ? 0 : 1}
                  onClick={(i) => setChaseLeague(i === 0 ? "AL" : "NL")}
                  size="sm"
                />
              }
              open={open.chases}
              onToggle={toggle("chases")}
            >
              <div className="chase__columns">
                <div className="chase__column-group">
                  <span className="chase__column-label">Hitting</span>
                  {races.chases
                    .filter((c) => c.group === "hitting" && c.league === chaseLeague)
                    .map((c) => (
                      <ChasePanel key={c.title} chase={c} />
                    ))}
                </div>
                <div className="race__column-rule" />
                <div className="chase__column-group">
                  <span className="chase__column-label">Pitching</span>
                  {races.chases
                    .filter((c) => c.group === "pitching" && c.league === chaseLeague)
                    .map((c) => (
                      <ChasePanel key={c.title} chase={c} />
                    ))}
                </div>
              </div>
            </AccSection>
          )}
        </div>
      </div>
    </>
  );
}
