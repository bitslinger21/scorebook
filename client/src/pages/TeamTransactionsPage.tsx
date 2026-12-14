import '../pages/TeamPage.css';
import './TeamTransactionsPage.css';
import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactElement } from 'react';
import { useLocation, useNavigate, useParams, Link } from 'react-router-dom';
import type { LeagueCalendarEventDto, StandingTeamDto, TransactionDto } from '@bitslinger21/scorebook-client';
import { standingsApi } from '../api/baseballApiClient';
import { BrandHeader } from '../components/primitives/BrandHeader';
import { RouteTabs } from '../components/primitives/RouteTabs';
import { FollowButton } from '../components/primitives/FollowButton';
import { Headshot } from '../components/primitives/Headshot';
import { TxFrozen, TxSentence } from '../components/transactions/TxShared';
import {
  initials,
  monDay,
  pageRange,
  txPaged,
  useLoadWhile,
  useTxPageCount,
  weekday,
  type TxDay,
} from '../components/transactions/txPaging';
import { useLeagueStatus } from './home/leagueStatus';
import {
  activeRosterLimit,
  applyTeamFilter,
  fortyManOpen,
  freeAgency,
  isOffseasonHero,
  isTeamTxShown,
  offseasonSince,
  teamTxMeta,
  teamTxPollMs,
  teamTxSeason,
  useInjuredList,
  useRosterCounts,
  useTeamTransactions,
  type TeamTxFilter,
} from './team/teamTransactions';
import { TEAMS } from '../utils/teams';
import { teamLogo } from '../utils/mlbAssets';
import { getReturnLabel } from '../utils/backLabel';

// Team page · Transactions tab (PROMPT_team_transactions.md). Rows are MLB's
// own sentences from GET /api/team/:teamId/transactions, paged like Home's
// Transactions section (up to 20 moves, whole days).

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_LONG = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const FILTERS: readonly TeamTxFilter[] = ['all', 'injury', 'roster', 'deals'];
const FILTER_LABEL: Record<TeamTxFilter, string> = {
  all: 'All',
  injury: 'Injuries',
  roster: 'Roster',
  deals: 'Trades & signings',
};

const EMPTY: Record<TeamTxFilter, string> = {
  all: 'No moves yet this season.',
  injury: 'No injury moves this season.',
  roster: 'No roster moves this season.',
  deals: 'No trades or free-agent signings this season.',
};

const TAG: Record<TransactionDto['type'], { label: string; cls: string }> = {
  injury: { label: 'Injury', cls: 'injury' },
  trade: { label: 'Trade', cls: 'trade' },
  signing: { label: 'Signing', cls: 'signing' },
  roster: { label: 'Roster', cls: 'roster' },
  updown: { label: 'Roster', cls: 'roster' },
  // not in the team endpoint's defaults (player endpoint types)
  assignment: { label: 'Minors', cls: 'roster' },
  draft: { label: 'Draft', cls: 'roster' },
  away: { label: 'Away list', cls: 'roster' }, // follow-alert event / since only
};

// ── rows ─────────────────────────────────────────────────────────────────────

function TxRow({ r, teamId, teamColor }: { r: TransactionDto; teamId: number; teamColor: string }): ReactElement {
  const meta = teamTxMeta(r, teamId);
  const tag = TAG[r.type];
  const dir = r.direction ?? 'none';
  return (
    <div className="txp__tx">
      {dir === 'none' ? (
        <div className="txp__dir" />
      ) : (
        <div
          className={`txp__dir txp__dir--${dir}`}
          title={dir === 'in' ? 'Added to the active roster' : 'Removed from the active roster'}
        >
          {dir === 'in' ? '+' : '−'}
        </div>
      )}
      {/* Most moves involve fringe players with no MLB photo: initials, not MLB's generic badge. */}
      <div className="txp__shot">
        <Headshot
          mlbId={r.player.mlbId}
          initials={initials(r.player.name)}
          teamColor={teamColor}
          size={30}
          ratio={38 / 30}
          genericFallback={false}
        />
      </div>
      <div className="txp__tx-b">
        <div className="txp__tx-n">
          <Link to={`/player/${r.player.mlbId}`}>{r.player.name}</Link>
        </div>
        {meta !== '' && <div className="txp__tx-m">{meta}</div>}
        <div className="txp__tx-d">
          <TxSentence r={r} />
        </div>
      </div>
      <span className={`txp__tag txp__tag--${tag.cls}`}>{tag.label}</span>
    </div>
  );
}

function CalendarMarker({ label }: { label: string }): ReactElement {
  return (
    <div className="txp__marker">
      <svg width="13" height="13" viewBox="0 0 13 13" aria-hidden="true">
        <path d="M6.5 1 12 6.5 6.5 12 1 6.5Z" fill="none" stroke="var(--color-accent)" strokeWidth="1.5" strokeLinejoin="round" />
        <path d="M5 9.6h3v1.4l-1.5 1-1.5-1Z" fill="var(--color-accent)" />
      </svg>
      <span>{label}</span>
    </div>
  );
}

function DayGroup({
  day,
  anchor,
  teamId,
  teamColor,
}: {
  day: TxDay;
  anchor: string | undefined;
  teamId: number;
  teamColor: string;
}): ReactElement {
  return (
    <div className="txp__day" id={anchor}>
      <div className="txp__d-date">
        {monDay(day.date)}
        <span className="txp__d-dow">{weekday(day.date)}</span>
      </div>
      <div className="txp__d-rows">
        {day.rows.map((r) => (
          <TxRow key={r.id} r={r} teamId={teamId} teamColor={teamColor} />
        ))}
      </div>
    </div>
  );
}

const monthAnchor = (monthKey: string): string => `txp-m-${monthKey}`;

// ── page ──────────────────────────────────────────────────────────────────────

export default function TeamTransactionsPage(): ReactElement {
  const { teamAbbr = '' } = useParams<{ teamAbbr: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const abbr = teamAbbr.toUpperCase();
  const team = TEAMS[abbr];
  const teamId = team?.id ?? null;

  const locState = location.state as { from?: string; fromLabel?: string } | null;
  const returnLabel = getReturnLabel(locState?.from, locState?.fromLabel);
  const handleBack = useCallback((): void => {
    if (locState?.from) navigate(locState.from);
    else navigate('/');
  }, [navigate, locState?.from]);

  const status = useLeagueStatus();
  const season = teamTxSeason(status);
  const pollMs = teamTxPollMs(status);

  // The hero's identity (division, venue) from the standings: the league's
  // season, else the one before (a new season has no standings until it starts).
  const standingsSeason = status?.season ?? new Date().getFullYear();
  const [standings, setStandings] = useState<StandingTeamDto[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const get = (y: number): Promise<StandingTeamDto[]> =>
      standingsApi.standingsGetStandings(String(y)).then((res) => res.data ?? []);
    get(standingsSeason)
      .then((list) => (list.some((t) => t.abbr === abbr) ? list : get(standingsSeason - 1)))
      .then((list) => {
        if (!cancelled) setStandings(list);
      })
      .catch(() => {
        if (!cancelled) setStandings([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [standingsSeason, abbr]);

  // §2: refetched on tab open (mount), every page, polled.
  const feed = useTeamTransactions(teamId, season, pollMs);
  const roster = useRosterCounts(teamId);
  // Hero set by phase (§3), never from the roster counts; nothing until league status resolves.
  const off = status != null && isOffseasonHero(status);
  const il = useInjuredList(status != null && !off ? teamId : null, pollMs);
  // Off-season counts run from the World Series; in Jan–Mar that's last calendar year's moves.
  const since = status != null && off ? offseasonSince(status) : null;
  const sinceYear = since != null ? Number(since.slice(0, 4)) : null;
  const prevSeason = sinceYear != null && sinceYear < season ? sinceYear : null;
  const prevFeed = useTeamTransactions(teamId, prevSeason, pollMs);

  const [filter, setFilter] = useState<TeamTxFilter>('all');
  const shownRows = useMemo(() => feed.rows.filter(isTeamTxShown), [feed.rows]);
  const filtered = useMemo(() => applyTeamFilter(shownRows, filter), [shownRows, filter]);
  const pc = useTxPageCount(filter);
  const view = feed.status === 'ok' ? txPaged(filtered, feed.more, pc.count) : null;
  useLoadWhile(feed, view?.needMore ?? false);
  const ready = view?.ready === true;

  // Hero · Moves: this calendar month, any type (§3). Counted once loaded past the 1st.
  const now = new Date();
  const monthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const oldestLoaded = feed.rows.at(-1)?.date;
  const monthLoaded = feed.status === 'ok' && (!feed.more || (oldestLoaded != null && oldestLoaded < `${monthKey}-01`));
  const movesThisMonth = monthLoaded ? shownRows.filter((r) => r.date.startsWith(monthKey)).length : null;

  // Hero · off-season (§3b): Free agency and Moves since the World Series, once every page is in.
  const offLoaded =
    feed.status === 'ok' && !feed.more && (prevSeason == null || (prevFeed.status === 'ok' && !prevFeed.more));
  const offRows = useMemo(
    () => (prevSeason == null ? shownRows : [...shownRows, ...prevFeed.rows.filter(isTeamTxShown)]),
    [shownRows, prevFeed.rows, prevSeason],
  );
  const sinceWs = offLoaded && since != null ? offRows.filter((r) => r.date > since) : null;
  const fa = sinceWs != null && since != null && teamId != null ? freeAgency(sinceWs, teamId, since) : null;
  const faLabel =
    fa == null
      ? null
      : `${fa.signed} ${fa.signed === 1 ? 'free agent' : 'free agents'} signed, ${fa.left} ${fa.left === 1 ? 'player' : 'players'} left in free agency`;

  // Month jump (§4): months with moves under the filter, newest first.
  const months = useMemo(() => {
    const out: string[] = [];
    for (const r of filtered) {
      const m = r.date.slice(0, 7);
      if (out[out.length - 1] !== m) out.push(m);
    }
    return out;
  }, [filtered]);
  const [pendingMonth, setPendingMonth] = useState<string | null>(null);
  const jumpTo = (m: string): void => {
    // Open pages through the one holding the month's first (oldest) day, then scroll to the month.
    let through = 1;
    (view?.pages ?? []).forEach((p, i) => {
      if (p.days.some((d) => d.date.startsWith(m))) through = i + 1;
    });
    pc.showThrough(through);
    setPendingMonth(m);
  };
  useEffect(() => {
    if (pendingMonth == null) return;
    const el = document.getElementById(monthAnchor(pendingMonth));
    if (el != null) {
      el.scrollIntoView({ block: 'start' });
      setPendingMonth(null);
    }
  }, [pendingMonth, pc.count, ready]);

  const myStanding = standings.find((s) => s.abbr === abbr);
  const heroLogoSrc = teamLogo(myStanding?.logoUrl);
  const divPart = (myStanding?.divisionName.match(/East|Central|West/) ?? [''])[0];
  const heroEyebrow = myStanding != null ? `${myStanding.leagueName} ${divPart}` : '';

  if (loading || myStanding == null || teamId == null) {
    return (
      <div className="tp-page">
        <BrandHeader active="teams" iqScope={{ kind: 'team', id: teamAbbr }} iqContext={team?.name} />
        <div className="tp__wrap">
          <div className="tp__loading">{loading ? 'Loading…' : 'Team not found'}</div>
        </div>
      </div>
    );
  }

  const teamColor = team?.primary ?? 'var(--color-border-strong)';
  const frozen = status?.lockout.active === true && status.lockout.since != null ? status.lockout.since : null;

  // Calendar markers (§5d): above a shown day with rows, under All only.
  const calendar: readonly LeagueCalendarEventDto[] =
    filter === 'all' ? (status?.calendar ?? []).filter((c) => c.showInLedger) : [];
  const days = view?.ready === true ? view.shown.flatMap((p) => p.days) : [];
  const seenMonths = new Set<string>();

  let body: ReactElement;
  if (feed.status === 'error') {
    body = (
      <div className="txp__empty">
        Couldn't load transactions.{' '}
        <button type="button" className="txp__link" onClick={feed.reload}>
          Try again
        </button>
      </div>
    );
  } else if (view == null || !view.ready) {
    body = <div className="txp__empty">Loading moves…</div>;
  } else if (days.length === 0) {
    body = <div className="txp__empty">{EMPTY[filter]}</div>;
  } else {
    body = (
      <>
        <div className="txp__led">
          {days.map((d) => {
            const m = d.date.slice(0, 7);
            const first = !seenMonths.has(m);
            seenMonths.add(m);
            return (
              <Fragment key={d.date}>
                {calendar
                  .filter((c) => c.date === d.date)
                  .map((c) => (
                    <CalendarMarker key={c.label} label={c.label} />
                  ))}
                <DayGroup day={d} anchor={first ? monthAnchor(m) : undefined} teamId={teamId} teamColor={teamColor} />
              </Fragment>
            );
          })}
        </div>
        {(view.next != null || pc.count > 1) && (
          <div className="txp__pages">
            {view.next != null && (
              <button type="button" className="txp__more" onClick={pc.showOlder}>
                Show older{' '}
                <span className="txp__more-meta">
                  · {view.next.n} {view.next.n === 1 ? 'move' : 'moves'} · {pageRange(view.next)}
                </span>
              </button>
            )}
            {pc.count > 1 && (
              <button type="button" className="txp__more txp__more--back" onClick={pc.backToLatest}>
                Back to latest
              </button>
            )}
          </div>
        )}
      </>
    );
  }

  return (
    <div className="tp-page">
      <BrandHeader active="teams" iqScope={{ kind: 'team', id: teamAbbr }} iqContext={team?.name} />
      <div className="tp__wrap">
        {returnLabel != null && (
          <button type="button" className="page-title-row__return" onClick={handleBack}>
            ← {returnLabel}
          </button>
        )}
        <div className="tp__hero">
          <div className="tp__hero-logo">
            {heroLogoSrc
              ? <img src={heroLogoSrc} alt={myStanding.displayName} width={96} height={96} style={{ width: 96, height: 96, objectFit: 'contain' }} />
              : <span className="tp__logo-fb" style={{ width: 96, height: 96, fontSize: 42 }}>{abbr.charAt(0)}</span>
            }
          </div>
          <div className="tp__hero-id">
            <h1 className="tp__hero-name">{myStanding.displayName}</h1>
            <FollowButton kind="team" id={abbr} name={myStanding.displayName} />
            <div className="tp__hero-meta">
              <span className="tp__eyebrow">{heroEyebrow}</span>
              {myStanding.venue != null && myStanding.city != null && (
                <span> · {myStanding.venue} · {myStanding.city}</span>
              )}
              <span> · Est. <span className="num">{myStanding.founded ?? '—'}</span></span>
            </div>
          </div>
          {/* Hero stats are this tab's own and follow the season phase (§3). */}
          {status != null && (
            <div className="tp__hero-stats">
              {!off && (
                <div className="tp__hstat">
                  <div className="tp__hstat-l">Active roster</div>
                  <div className="tp__hstat-v num">{roster?.active ?? '—'}</div>
                  <div className="tp__hstat-sub num">of {activeRosterLimit(now)}</div>
                </div>
              )}
              <div className="tp__hstat">
                <div className="tp__hstat-l">40-man</div>
                <div className="tp__hstat-v num">{roster?.fortyMan ?? '—'}</div>
                <div className="tp__hstat-sub num">{roster != null ? `${fortyManOpen(roster.fortyMan)} open` : '\u00a0'}</div>
              </div>
              {!off && (
                <div className="tp__hstat">
                  <div className="tp__hstat-l">On the IL</div>
                  <div className={`tp__hstat-v num${il != null && il.total > 0 ? ' txp__hstat-v--warn' : ''}`}>{il?.total ?? '—'}</div>
                  <div className="tp__hstat-sub num">{il != null && il.sixty > 0 ? `${il.sixty} on 60-day` : '\u00a0'}</div>
                </div>
              )}
              {off && (
                <div className="tp__hstat" title={faLabel ?? undefined}>
                  <div className="tp__hstat-l">Free agency</div>
                  {/* "+2/−5": signed / left in free agency, both signs always, no sub-line (§3b) */}
                  <div className="tp__hstat-v num" aria-label={faLabel ?? undefined}>
                    {fa == null ? (
                      '—'
                    ) : (
                      <>
                        <span className="txp__fa-in">+{fa.signed}</span>
                        <span className="txp__fa-sep">/</span>
                        <span className="txp__fa-out">−{fa.left}</span>
                      </>
                    )}
                  </div>
                </div>
              )}
              <div className="tp__hstat">
                <div className="tp__hstat-l">Moves</div>
                <div className="tp__hstat-v num">{(off ? sinceWs?.length : movesThisMonth) ?? '—'}</div>
                <div className="tp__hstat-sub">{off ? 'since the World Series' : `in ${MONTH_LONG[now.getMonth()]}`}</div>
              </div>
            </div>
          )}
        </div>

        <RouteTabs
          items={[
            { label: 'Overview', to: `/team/${abbr}` },
            { label: 'Schedule', to: `/team/${abbr}/schedule` },
            { label: 'Transactions', to: `/team/${abbr}/transactions` },
          ]}
          activeIndex={2}
        />

        <div className="txp__bar">
          <div className="txp__seg" role="group" aria-label="Filter moves">
            {FILTERS.map((f) => (
              <button
                key={f}
                type="button"
                aria-pressed={filter === f}
                className={filter === f ? 'txp__seg-btn txp__seg-btn--on' : 'txp__seg-btn'}
                onClick={() => setFilter(f)}
              >
                {FILTER_LABEL[f]}
              </button>
            ))}
          </div>
          {months.length > 0 && (
            <nav className="txp__months" aria-label="Jump to month">
              {months.map((m, i) => (
                <button
                  key={m}
                  type="button"
                  className={i === 0 ? 'txp__month txp__month--now' : 'txp__month'}
                  onClick={() => jumpTo(m)}
                >
                  {MONTH_NAMES[Number(m.slice(5, 7)) - 1].toUpperCase()}
                </button>
              ))}
            </nav>
          )}
        </div>

        {frozen != null && (
          <div className="txp__frozen">
            <TxFrozen since={frozen} />
          </div>
        )}

        {body}

        {view?.ready === true && days.length > 0 && (
          <div className="txp__foot">
            {season} season · <span className="num">+</span> joins the active roster, <span className="num">−</span> leaves it
          </div>
        )}
      </div>
    </div>
  );
}
