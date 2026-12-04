import './SchedulePage.css';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactElement } from 'react';
import { useLocation, useNavigate, useParams, Link } from 'react-router-dom';
import type { StandingTeamDto } from '@bitslinger21/scorebook-client';
import { standingsApi } from '../api/baseballApiClient';
import { TEAMS } from '../utils/teams';
import { teamLogoById } from '../utils/mlbAssets';
import { flatDivisions, divShortName, mlbLogoUrl as teamLogoUrl, type DivisionData } from '../utils/teamDirectory';
import { PageTitle } from '../components/primitives/PageTitle';
import { BrandHeader } from '../components/primitives/BrandHeader';
import { ResultChip } from '../components/primitives/ResultChip';
import { getReturnLabel } from '../utils/backLabel';
import { RouteTabs } from '../components/primitives/RouteTabs';

const CURRENT_YEAR = new Date().getFullYear();
const CURRENT_SEASON = String(CURRENT_YEAR);

// ── Types ──────────────────────────────────────────────────────────────────────

interface SeasonGame {
  providerGameId: string | null;
  gameDate: string;
  startTimeUtc: string | null;
  isHome: boolean;
  oppAbbr: string;
  oppName: string;
  oppTeamId: number | null;
  status: 'scheduled' | 'live' | 'final';
  detailedState: string | null;
  teamScore: number | null;
  oppScore: number | null;
  winnerName: string | null;
  loserName: string | null;
  homeProbableName: string | null;
  awayProbableName: string | null;
  currentInning: number | null;
  halfInning: string | null;
}

interface GameWithRecord extends SeasonGame {
  recW: number | null;
  recL: number | null;
}

// ── Helpers ──────────────────────────────────────────────────────────────────

async function fetchSeasonSchedule(teamId: number, season: string): Promise<SeasonGame[]> {
  const url = `/api/games/season?teamId=${teamId}&season=${encodeURIComponent(season)}`;
  const res = await fetch(url);
  if (!res.ok) return [];
  return (await res.json()) as SeasonGame[];
}

function attachRunningRecord(games: SeasonGame[]): GameWithRecord[] {
  const sorted = [...games].sort((a, b) => a.gameDate.localeCompare(b.gameDate));
  let w = 0;
  let l = 0;
  return sorted.map((g) => {
    let recW: number | null = null;
    let recL: number | null = null;
    if (g.status === 'final' && g.teamScore !== null && g.oppScore !== null) {
      if (g.teamScore > g.oppScore) w++;
      else if (g.teamScore < g.oppScore) l++;
      recW = w;
      recL = l;
    }
    return { ...g, recW, recL };
  });
}

function fmtGameDate(gameDate: string): { weekday: string; monthDay: string } {
  const d = new Date(gameDate + 'T12:00:00');
  const weekday = d.toLocaleDateString('en-US', { weekday: 'short' });
  const month = d.toLocaleDateString('en-US', { month: 'short' });
  const day = d.getDate();
  return { weekday, monthDay: `${month} ${day}` };
}

function fmtFirstPitch(utc: string | null): string {
  if (!utc) return 'TBD';
  const d = new Date(utc);
  if (isNaN(d.getTime())) return 'TBD';
  // The viewer's own timezone, unlabelled.
  return d.toLocaleTimeString('en-US', {
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  });
}

function toMonthKey(gameDate: string): string {
  return gameDate.slice(0, 7);
}

function monthLong(key: string): string {
  return new Date(`${key}-01T12:00:00`).toLocaleDateString('en-US', { month: 'long' });
}

function monthShort(key: string): string {
  return new Date(`${key}-01T12:00:00`).toLocaleDateString('en-US', { month: 'short' });
}

function monthSummary(games: GameWithRecord[]): string {
  const finals = games.filter(g => g.status === 'final');
  const total = games.length;
  if (finals.length === 0) {
    const home = games.filter(g => g.isHome).length;
    return `${total} game${total !== 1 ? 's' : ''} · ${home} home`;
  }
  const w = finals.filter(
    g => g.teamScore !== null && g.oppScore !== null && g.teamScore > g.oppScore,
  ).length;
  const l = finals.length - w;
  return `${w}–${l} · ${total} game${total !== 1 ? 's' : ''}`;
}

interface SummaryStats {
  totalW: number; totalL: number;
  homeW: number; homeL: number;
  awayW: number; awayL: number;
  remaining: number;
}

function computeStats(games: GameWithRecord[]): SummaryStats {
  let totalW = 0; let totalL = 0;
  let homeW = 0; let homeL = 0;
  let awayW = 0; let awayL = 0;
  let remaining = 0;
  for (const g of games) {
    if (g.status === 'final' && g.teamScore !== null && g.oppScore !== null) {
      const win = g.teamScore > g.oppScore;
      if (win) { totalW++; if (g.isHome) homeW++; else awayW++; }
      else { totalL++; if (g.isHome) homeL++; else awayL++; }
    } else {
      remaining++;
    }
  }
  return { totalW, totalL, homeW, homeL, awayW, awayL, remaining };
}

// ── Sub-components ────────────────────────────────────────────────────────────

function OppLogo({ teamId, abbr }: { teamId: number | null; abbr: string }): ReactElement {
  const src = teamId ? teamLogoById(teamId) : null;
  if (src == null) {
    return (
      <div className="sp__opp-logo sp__opp-logo--fallback">
        {abbr.slice(0, 2)}
      </div>
    );
  }
  return (
    <img
      className="sp__opp-logo"
      src={src}
      alt={abbr}
      width={24}
      height={24}
    />
  );
}

function ResultCell({ game }: { game: GameWithRecord }): ReactElement {
  if (game.status === 'live') {
    const innText =
      game.halfInning && game.currentInning
        ? `${game.halfInning === 'Top' ? '▲' : '▼'} ${ordinalInn(game.currentInning)}`
        : 'LIVE';
    return (
      <div className="sp__res">
        <span className="sp__live-pill">{innText}</span>
        {game.teamScore !== null && game.oppScore !== null && (
          <span className="sp__score num">{game.teamScore}–{game.oppScore}</span>
        )}
      </div>
    );
  }
  if (game.status === 'final' && game.teamScore !== null && game.oppScore !== null) {
    const win = game.teamScore > game.oppScore;
    return (
      <div className="sp__res">
        <ResultChip result={win ? 'W' : 'L'} className="sp__wl" />
        <span className="sp__score num">{game.teamScore}–{game.oppScore}</span>
      </div>
    );
  }
  return <span className="sp__time">{fmtFirstPitch(game.startTimeUtc)}</span>;
}

function ordinalInn(n: number): string {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] ?? s[v] ?? s[0]);
}

function DecisionCell({ game }: { game: GameWithRecord }): ReactElement {
  if (game.status === 'final') {
    if (game.teamScore === null || game.oppScore === null) return <></>;
    const win = game.teamScore > game.oppScore;
    const pitcher = win ? game.winnerName : game.loserName;
    if (!pitcher) return <></>;
    return <span className="sp__decision">{win ? 'W' : 'L'}: {pitcher}</span>;
  }
  const myProb = game.isHome ? game.homeProbableName : game.awayProbableName;
  const oppProb = game.isHome ? game.awayProbableName : game.homeProbableName;
  if (!myProb && !oppProb) {
    return <span className="sp__decision sp__decision--tbd">TBD</span>;
  }
  const parts: string[] = [];
  if (myProb) parts.push(myProb);
  if (oppProb) parts.push(`vs. ${oppProb}`);
  return <span className="sp__decision">{parts.join(' ')}</span>;
}

function GameRow({ game }: { game: GameWithRecord }): ReactElement {
  const { weekday, monthDay } = fmtGameDate(game.gameDate);
  const today = new Date().toISOString().slice(0, 10);
  const isToday = game.gameDate === today;
  const isLive = game.status === 'live';
  const isFut = game.status !== 'final';

  const rowCls = [
    'sp__tr',
    isLive ? 'sp__tr--live' : '',
    isFut && !isLive ? 'sp__tr--fut' : '',
  ].filter(Boolean).join(' ');

  // One link per row, no separate trailing action column — the whole row is
  // already the destination (stretched via ::after), so a visible "Enter
  // game →" column would just repeat what hover + cursor already say.
  const dateContent = (
    <>
      <span className="sp__weekday">{weekday}</span>{' '}
      <b>{monthDay}</b>
      {isToday && !isLive && (
        <span className="sp__today-mark">Today</span>
      )}
    </>
  );

  return (
    <tr className={rowCls} data-game-date={game.gameDate}>
      <td className="sp__td sp__td--date num">
        {game.providerGameId ? (
          <Link to={`/game/${game.providerGameId}`} className="sp__row-link">{dateContent}</Link>
        ) : dateContent}
      </td>
      <td className="sp__td sp__td--opp">
        <div className="sp__opp">
          <span className="sp__vs-at">{game.isHome ? 'vs' : '@'}</span>
          <OppLogo teamId={game.oppTeamId} abbr={game.oppAbbr} />
          <span className="sp__opp-name">{game.oppName}</span>
        </div>
      </td>
      <td className="sp__td sp__td--res">
        <ResultCell game={game} />
      </td>
      <td className="sp__td sp__td--rec num">
        {game.recW !== null && game.recL !== null ? `${game.recW}–${game.recL}` : '—'}
      </td>
      <td className="sp__td sp__td--note">
        <DecisionCell game={game} />
      </td>
    </tr>
  );
}

interface MonthSectionProps {
  mk: string;
  games: GameWithRecord[];
  isOpen: boolean;
  onToggle: (key: string) => void;
  sectionRef: (el: HTMLElement | null) => void;
}

function MonthSection({
  mk, games, isOpen, onToggle, sectionRef,
}: MonthSectionProps): ReactElement {
  return (
    <section
      className={`sp__mo${isOpen ? ' sp__mo--open' : ''}`}
      id={`m-${mk}`}
      ref={sectionRef}
    >
      <button
        type="button"
        className="sp__mo-hd"
        aria-expanded={isOpen}
        onClick={() => onToggle(mk)}
      >
        <span className="sp__mo-caret">▸</span>
        <h2 className="sp__mo-title">{monthLong(mk)}</h2>
        <span className="sp__mo-sub num">{monthSummary(games)}</span>
      </button>
      {isOpen && (
        <div className="sp__mo-body">
          <div className="sp__table-wrap">
            <table className="sp__table">
              <thead>
                <tr>
                  <th className="sp__th sp__th--date">Date</th>
                  <th className="sp__th">Opponent</th>
                  <th className="sp__th sp__th--res">Result</th>
                  <th className="sp__th sp__th--rec">Record</th>
                  <th className="sp__th sp__th--note">Decision</th>
                </tr>
              </thead>
              <tbody>
                {games.map((g, i) => (
                  <GameRow key={`${g.gameDate}-${g.oppAbbr}-${i}`} game={g} />
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}

interface TeamSwitcherProps {
  currentAbbr: string;
  displayName: string;
  divisions: DivisionData[];
  onSelect: (abbr: string) => void;
}

function TeamSwitcher({ currentAbbr, displayName, divisions, onSelect }: TeamSwitcherProps): ReactElement {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const activeRowRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  useEffect(() => {
    if (open) activeRowRef.current?.scrollIntoView({ block: 'nearest' });
  }, [open]);

  return (
    <div className="sp__tmswitch" ref={wrapRef}>
      <button
        type="button"
        ref={triggerRef}
        className="sp__season-team sp__tmswitch-trigger"
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((o) => !o)}
      >
        {displayName}
        <span className={`sp__tmswitch-arrow${open ? ' sp__tmswitch-arrow--open' : ''}`}>▾</span>
      </button>
      {open && (
        <div className="sp__tmmenu" role="menu">
          {divisions.map((div) => (
            <div key={div.divisionName} className="sp__tmmenu-group">
              <div className="sp__tmmenu-hd">{divShortName(div.divisionName)}</div>
              {div.teams.map((t) => {
                const isCurrent = t.abbr === currentAbbr;
                return (
                  <button
                    key={t.abbr}
                    ref={isCurrent ? activeRowRef : undefined}
                    type="button"
                    role="menuitem"
                    className="sp__tmrow"
                    aria-current={isCurrent ? 'true' : undefined}
                    onClick={() => { setOpen(false); onSelect(t.abbr); }}
                  >
                    {teamLogoUrl(t.abbr) != null
                      ? <img className="sp__tmrow-logo" src={teamLogoUrl(t.abbr)!} alt="" width={20} height={20} />
                      : <span className="sp__tmrow-logo" />}
                    <span className="sp__tmrow-name">{TEAMS[t.abbr]?.short ?? t.displayName}</span>
                    {isCurrent && <span className="sp__tmrow-dot" />}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────

export default function SchedulePage(): ReactElement {
  const { teamAbbr = '' } = useParams<{ teamAbbr: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const abbr = teamAbbr.toUpperCase();

  // Same instance-vs-nav rule as the team Overview page ("only when entered
  // from a player") — the Overview/Schedule tab strip already covers "back to
  // overview" navigation, so this no longer hardcodes that as the return.
  const locState = location.state as { from?: string; fromLabel?: string } | null;
  const returnLabel = getReturnLabel(locState?.from, locState?.fromLabel);
  const handleBack = useCallback(() => {
    if (locState?.from) navigate(locState.from);
    else navigate(`/team/${abbr}`);
  }, [navigate, abbr, locState?.from]);

  const handleSelectTeam = useCallback((nextAbbr: string) => {
    navigate(`/team/${nextAbbr}/schedule`);
  }, [navigate]);

  const todayMonthKey = new Date().toISOString().slice(0, 7);

  const [myTeam, setMyTeam] = useState<StandingTeamDto | null>(null);
  const [allStandings, setAllStandings] = useState<StandingTeamDto[]>([]);
  const [games, setGames] = useState<GameWithRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [season, setSeason] = useState(CURRENT_SEASON);
  const [openMonths, setOpenMonths] = useState<Set<string>>(new Set());

  const sectionRefs = useRef<Map<string, HTMLElement>>(new Map());
  const didScrollRef = useRef(false);
  const scrollTargetRef = useRef(todayMonthKey);
  const hdrRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    didScrollRef.current = false;

    async function load(): Promise<void> {
      setLoading(true);
      setGames([]);
      try {
        const standingsResp = await standingsApi.standingsGetStandings(CURRENT_SEASON);
        if (cancelled) return;
        const standingsList = standingsResp.data ?? [];
        const team = standingsList.find(s => s.abbr === abbr) ?? null;
        setMyTeam(team);
        setAllStandings(standingsList);

        const teamId = TEAMS[abbr]?.id ?? null;

        if (teamId) {
          const rawGames = await fetchSeasonSchedule(teamId, season);
          if (cancelled) return;
          const withRecord = attachRunningRecord(rawGames);

          // Default open month: current month for the live season, first month otherwise
          const sorted = [...rawGames].sort((a, b) => a.gameDate.localeCompare(b.gameDate));
          const defaultMonth =
            season === CURRENT_SEASON
              ? todayMonthKey
              : (sorted[0]?.gameDate.slice(0, 7) ?? todayMonthKey);

          scrollTargetRef.current = defaultMonth;
          setGames(withRecord);
          setOpenMonths(new Set([defaultMonth]));
        }
      } catch {
        // silently handle load errors
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void load();
    return () => { cancelled = true; };
  }, [abbr, season]);

  // Measure sticky header height → --hh custom property
  useEffect(() => {
    const hdr = hdrRef.current;
    if (!hdr) return;
    const measure = () => {
      document.documentElement.style.setProperty('--hh', `${hdr.offsetHeight}px`);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(hdr);
    return () => ro.disconnect();
  }, []);

  // Scroll `el`'s top to just below the sticky header — `scroll-margin-top`
  // handled that for free under `scrollIntoView`, but a manual
  // `window.scrollTo` does not, so it's applied by hand here.
  const scrollElementToTop = useCallback((el: HTMLElement) => {
    const headerOffset = hdrRef.current?.offsetHeight ?? 0;
    // Plain positional scrollTo, not the options-object form with
    // behavior:'smooth' — that's a silent no-op in some real environments
    // (PROMPT_home_layout.md PR B); the two-arg form can't carry a
    // `behavior` flag at all, so there's nothing for it to silently drop.
    window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - headerOffset);
  }, []);

  // Scroll to target month once per load — landing on the ROW closest to
  // today, not just the section's top, which only guarantees the right
  // MONTH (a September section whose first game is the 9th would otherwise
  // land on the 9th, not today).
  useEffect(() => {
    if (loading || didScrollRef.current) return;
    didScrollRef.current = true;
    requestAnimationFrame(() => {
      const el = sectionRefs.current.get(scrollTargetRef.current);
      if (el == null) return;
      const todayIso = new Date().toISOString().slice(0, 10);
      const rows = Array.from(el.querySelectorAll<HTMLElement>('[data-game-date]'));
      const target = rows.find(r => (r.dataset.gameDate ?? '') >= todayIso) ?? rows[rows.length - 1] ?? el;
      scrollElementToTop(target);
    });
  }, [loading, scrollElementToTop]);

  const monthKeys = Array.from(
    new Map(games.map(g => [toMonthKey(g.gameDate), true])).keys(),
  ).sort();

  const stats = computeStats(games);

  const toggleMonth = useCallback((key: string) => {
    setOpenMonths(prev => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  const handleChipClick = useCallback((key: string) => {
    setOpenMonths(prev => new Set([...prev, key]));
    requestAnimationFrame(() => {
      const el = sectionRefs.current.get(key);
      if (el) scrollElementToTop(el);
    });
  }, [scrollElementToTop]);

  const displayName = myTeam?.displayName ?? abbr;
  const mlbTeamId = TEAMS[abbr]?.id ?? null;
  const mlbLogoUrl = mlbTeamId ? teamLogoById(mlbTeamId) : null;
  const switcherDivisions = useMemo(() => flatDivisions(allStandings), [allStandings]);

  const yearOptions = [CURRENT_YEAR - 1, CURRENT_YEAR, CURRENT_YEAR + 1];

  return (
    <div className="sp__page">
      <header className="sp__hdr" ref={hdrRef}>
        <BrandHeader active="teams" iqScope={{ kind: "team", id: teamAbbr }} iqContext={TEAMS[teamAbbr.toUpperCase()]?.name} />
        <div className="sp__hdr-inner">
          <PageTitle title="Schedule" returnTo={returnLabel != null ? { label: returnLabel, onClick: handleBack } : undefined} />

          <div className="sp__phead">
            <div className="sp__phead-id">
              {mlbLogoUrl && (
                <img
                  className="sp__team-logo"
                  src={mlbLogoUrl}
                  alt={displayName}
                  width={42}
                  height={42}
                />
              )}
              <div>
                {/* Season picker: team switcher + selectable years, bare mono */}
                <div className="sp__season-picker">
                  <TeamSwitcher
                    currentAbbr={abbr}
                    displayName={displayName}
                    divisions={switcherDivisions}
                    onSelect={handleSelectTeam}
                  />
                  {yearOptions.map(y => (
                    <button
                      key={y}
                      type="button"
                      className={`sp__season-btn num${season === String(y) ? ' sp__season-btn--on' : ''}`}
                      aria-current={season === String(y) ? 'true' : undefined}
                      onClick={() => setSeason(String(y))}
                    >
                      {y}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <div className="sp__psum">
              <div className="sp__ps">
                <div className="sp__ps-l">Record</div>
                <div className="sp__ps-v num">{stats.totalW}–{stats.totalL}</div>
              </div>
              <div className="sp__ps">
                <div className="sp__ps-l">Home</div>
                <div className="sp__ps-v num">{stats.homeW}–{stats.homeL}</div>
              </div>
              <div className="sp__ps">
                <div className="sp__ps-l">Away</div>
                <div className="sp__ps-v num">{stats.awayW}–{stats.awayL}</div>
              </div>
              <div className="sp__ps">
                <div className="sp__ps-l">Remaining</div>
                <div className="sp__ps-v num">{stats.remaining}</div>
              </div>
            </div>
          </div>

          <RouteTabs
            items={[
              { label: 'Overview', to: `/team/${abbr}` },
              { label: 'Schedule', to: `/team/${abbr}/schedule` },
              { label: 'Transactions', to: `/team/${abbr}/transactions` },
            ]}
            activeIndex={1}
          />

          {/* Control bar: month chips only, left-aligned */}
          <div className="sp__bar">
            <div className="sp__month-chips">
              {monthKeys.map(key => (
                <button
                  key={key}
                  type="button"
                  className={`sp__month-chip num${season === CURRENT_SEASON && key === todayMonthKey ? ' sp__month-chip--on' : ''}`}
                  aria-current={season === CURRENT_SEASON && key === todayMonthKey ? 'true' : undefined}
                  onClick={() => handleChipClick(key)}
                >
                  {monthShort(key)}
                </button>
              ))}
            </div>
          </div>
        </div>
      </header>

      <div className="sp__wrap">
        {loading ? (
          <div className="sp__skel">
            {[...Array(8)].map((_, i) => (
              <div key={i} className="sp__skel-row" />
            ))}
          </div>
        ) : games.length === 0 ? (
          <div className="sp__empty">
            <p className="sp__empty-msg">
              {Number(season) > CURRENT_YEAR
                ? 'No schedule published yet for this season.'
                : 'No games found for this season.'}
            </p>
          </div>
        ) : (
          <div className="sp__sections">
            {monthKeys.map(key => {
              const monthGames = games.filter(g => toMonthKey(g.gameDate) === key);
              return (
                <MonthSection
                  key={key}
                  mk={key}
                  games={monthGames}
                  isOpen={openMonths.has(key)}
                  onToggle={toggleMonth}
                  sectionRef={(el) => {
                    if (el) sectionRefs.current.set(key, el);
                    else sectionRefs.current.delete(key);
                  }}
                />
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
