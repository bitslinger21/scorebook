/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import '../pages/TeamPage.css';
import './TeamSpringPage.css';
import { useCallback, useEffect, useState } from 'react';
import type { ReactElement } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import type { CampDto, CampPlayerDto, StandingTeamDto } from '@bitslinger21/scorebook-client';
import { standingsApi } from '../api/baseballApiClient';
import { BrandHeader } from '../components/primitives/BrandHeader';
import { FollowButton } from '../components/primitives/FollowButton';
import { Headshot } from '../components/primitives/Headshot';
import { initials, monDay } from '../components/transactions/txPaging';
import { useLeagueStatus } from './home/leagueStatus';
import { useCamp } from './team/camp';
import { TeamTabs } from './team/TeamTabs';
import { TEAMS } from '../utils/teams';
import { teamLogo } from '../utils/mlbAssets';
import { getReturnLabel } from '../utils/backLabel';

// Team page · Spring tab (PROMPT_team_spring.md): the camp roster (40-man and
// non-roster invitees by position), roster battles and camp dates, from
// GET /api/team/:teamId/camp. Shown January to Opening Day.

const teamById = (id: number | null): (typeof TEAMS)[string] | undefined =>
  id != null ? Object.values(TEAMS).find((t) => t.id === id) : undefined;

function PlayerTile({ p, teamColor, lockedOut }: { p: CampPlayerDto; teamColor: string; lockedOut: boolean }): ReactElement {
  const meta = [p.pos, p.number != null ? `#${p.number}` : null].filter(Boolean).join(' · ');
  return (
    <div className={`spr__pl${p.invitee ? ' spr__pl--nri' : ''}`}>
      <Headshot mlbId={p.mlbId} initials={initials(p.name)} teamColor={teamColor} size={30} ratio={38 / 30} genericFallback={false} />
      <div className="spr__pl-b">
        <div className="spr__pl-n">
          <Link to={`/player/${p.mlbId}`}>{p.name}</Link>
        </div>
        <div className="spr__pl-m">
          {meta}
          {p.invitee && <span className="spr__tg spr__tg--nri">Invitee</span>}
          {lockedOut && !p.invitee && <span className="spr__tg spr__tg--lock">Locked out</span>}
        </div>
      </div>
    </div>
  );
}

function Battles({ camp }: { camp: CampDto }): ReactElement | null {
  if (camp.battles.length === 0) return null;
  const invitees = new Set(camp.groups.flatMap((g) => g.players).filter((p) => p.invitee).map((p) => p.mlbId));
  return (
    <div className="spr__box">
      <div className="spr__box-h">Roster battles</div>
      <div className="spr__box-t">Spots up for grabs</div>
      {camp.battles.map((b) => (
        <div key={b.id} className="spr__bt">
          <div className="spr__bt-h">{b.title}</div>
          <div className="spr__bt-c">
            {b.candidates.map((c, i) => (
              <span key={`${c.name}-${i}`}>
                {i > 0 && ' · '}
                {c.mlbId != null ? <Link to={`/player/${c.mlbId}`}>{c.name}</Link> : c.name}
                {c.mlbId != null && invitees.has(c.mlbId) && <> <span className="spr__tg spr__tg--nri">Invitee</span></>}
              </span>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function CampDates({ camp, lockedOut }: { camp: CampDto; lockedOut: boolean }): ReactElement {
  return (
    <div className="spr__box">
      <div className="spr__box-h">Camp dates</div>
      <div className="spr__box-t">{camp.site?.city ?? 'Spring training'}</div>
      {camp.dates.map((d) => (
        <div key={`${d.date}-${d.label}`} className="spr__kd">
          <span className="spr__kd-d">
            {d.approximate ? '~' : ''}
            {monDay(d.date)}
          </span>
          <span>{d.label}</span>
        </div>
      ))}
      {lockedOut && <div className="spr__legend spr__legend--box">These dates hold only if a deal is reached in time.</div>}
    </div>
  );
}

export default function TeamSpringPage(): ReactElement {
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
  const lockedOut = status?.lockout.active === true;
  const campState = useCamp(teamId);

  // The hero's identity from the standings (the league season, else the one before).
  const standingsSeason = status?.season ?? new Date().getFullYear();
  const [standings, setStandings] = useState<StandingTeamDto[] | null>(null);
  useEffect(() => {
    let cancelled = false;
    const get = (y: number): Promise<StandingTeamDto[]> =>
      standingsApi.standingsGetStandings(String(y)).then((res) => res.data ?? []);
    get(standingsSeason)
      .then((list) => (list.some((t) => t.abbr === abbr) ? list : get(standingsSeason - 1)))
      .then((list) => { if (!cancelled) setStandings(list); })
      .catch(() => { if (!cancelled) setStandings([]); });
    return () => { cancelled = true; };
  }, [standingsSeason, abbr]);

  const myStanding = standings?.find((s) => s.abbr === abbr);
  if (standings == null || teamId == null || myStanding == null) {
    return (
      <div className="tp-page">
        <BrandHeader active="teams" iqScope={{ kind: 'team', id: teamAbbr }} iqContext={team?.name} />
        <div className="tp__wrap">
          <div className="tp__loading">{standings == null ? 'Loading…' : 'Team not found'}</div>
        </div>
      </div>
    );
  }
  const heroLogoSrc = teamLogo(myStanding.logoUrl);
  const divPart = (myStanding.divisionName.match(/East|Central|West/) ?? [''])[0];
  const teamColor = team?.primary ?? 'var(--color-border-strong)';
  const camp = campState.status === 'ok' ? campState.camp : null;
  const fg = camp?.firstGame ?? null;
  const opp = fg != null ? (teamById(fg.opponentId)?.abbr ?? fg.opponentName) : null;
  const siteCity = camp?.site?.city.split(',')[0] ?? null;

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
              : <span className="tp__logo-fb" style={{ width: 96, height: 96, fontSize: 42 }}>{abbr.charAt(0)}</span>}
          </div>
          <div className="tp__hero-id">
            <h1 className="tp__hero-name">{myStanding.displayName}</h1>
            <FollowButton kind="team" id={abbr} name={myStanding.displayName} />
            <div className="tp__hero-meta">
              <span className="tp__eyebrow">{`${myStanding.leagueName} ${divPart}`}</span>
              {myStanding.venue != null && myStanding.city != null && <span> · {myStanding.venue} · {myStanding.city}</span>}
              <span> · Est. <span className="num">{myStanding.founded ?? '—'}</span></span>
            </div>
          </div>
          {/* This tab's own stats (§2). */}
          {camp != null && (
            <div className="tp__hero-stats">
              <div className="tp__hstat">
                <div className="tp__hstat-l">In camp</div>
                <div className="tp__hstat-v num">{camp.counts.inCamp}</div>
                <div className="tp__hstat-sub">players invited</div>
              </div>
              <div className="tp__hstat">
                <div className="tp__hstat-l">Invitees</div>
                <div className="tp__hstat-v num">{camp.counts.invitees}</div>
                <div className="tp__hstat-sub">non-roster</div>
              </div>
              <div className="tp__hstat">
                <div className="tp__hstat-l">40-man</div>
                <div className="tp__hstat-v num">{camp.counts.fortyMan}</div>
                <div className="tp__hstat-sub num">{camp.counts.fortyManOpen} open</div>
              </div>
              {fg != null && (
                <div className="tp__hstat">
                  <div className="tp__hstat-l">First game</div>
                  <div className="tp__hstat-v num">{monDay(fg.date)}</div>
                  <div className="tp__hstat-sub">
                    {fg.home ? 'vs' : 'at'} {opp}
                    {fg.home && siteCity != null ? ` · ${siteCity}` : ''}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <TeamTabs abbr={abbr} active="spring" />

        {campState.status === 'loading' ? (
          <div className="spr__msg">Loading camp…</div>
        ) : campState.status === 'error' ? (
          <div className="spr__msg">Couldn't load the camp roster.</div>
        ) : camp == null ? (
          <div className="spr__msg">No spring camp yet. It opens in January, when clubs announce their non-roster invitees.</div>
        ) : (
          <>
            {lockedOut && (
              <div className="spr__note">
                <b>Lockout.</b> Until a new labor deal, only non-roster invitees and minor leaguers can report. Players on the
                40-man roster are locked out of camp, and spring games are on hold.
              </div>
            )}
            <div className="spr__grid">
              <div>
                {camp.groups
                  .filter((g) => g.players.length > 0)
                  .map((g) => {
                    const k = g.players.filter((p) => p.invitee).length;
                    return (
                      <section key={g.key} className="spr__grp">
                        <div className="spr__grp-h">
                          <b>{g.label}</b>
                          <span>
                            {g.players.length} in camp · {k} {k === 1 ? 'invitee' : 'invitees'}
                          </span>
                        </div>
                        <div className="spr__pls">
                          {g.players.map((p) => (
                            <PlayerTile key={p.mlbId} p={p} teamColor={teamColor} lockedOut={lockedOut} />
                          ))}
                        </div>
                      </section>
                    );
                  })}
                <div className="spr__legend">
                  Dashed = non-roster invitee (on a minor-league deal, invited to big-league camp).
                </div>
              </div>
              <aside className="spr__side">
                <Battles camp={camp} />
                <CampDates camp={camp} lockedOut={lockedOut} />
              </aside>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
