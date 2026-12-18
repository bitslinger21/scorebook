/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import { useEffect, useState } from 'react';
import type { GameDto, PlayerPitchingDto, VsPlayerDto, SplitRowDto } from '@bitslinger21/scorebook-client';
import { gamesApi, playersApi } from '../api/baseballApiClient';
import { TEAMS } from '../utils/teams';
import type { TeamInfo } from '../utils/teams';
import { LEAGUE_AVG } from '../utils/leagueAverages';
import type {
  UpcomingGame, Pitcher, H2H, ArsenalEntry, LiveSplits, SplitDisplayRow, StarterInfo, UpcomingStatus,
} from '../pages/player/upcomingTypes';
import type { GameDtoHomeStarterStatus } from '@bitslinger21/scorebook-client';

const CURRENT_SEASON = String(new Date().getFullYear());

// ── formatters ────────────────────────────────────────────────────────────────

function fmt3(n: number): string {
  if (!isFinite(n)) return '.000';
  const s = n.toFixed(3);
  return n >= 1 ? s : s.replace('0.', '.');
}

function fmtDate(ymd: string): string {
  const d = new Date(`${ymd}T12:00:00Z`);
  const day = d.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });
  const md  = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  return `${day} · ${md}`;
}

// null when unknown — the tab drops the time rather than writing "TBD".
function fmtTime(utc: string | null | undefined): string | null {
  if (!utc) return null;
  const d = new Date(utc);
  if (isNaN(d.getTime())) return null;
  // The viewer's own timezone, unlabelled — times read on their clock.
  const parts = new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    minute: '2-digit',
  }).formatToParts(d);
  const h    = parts.find(p => p.type === 'hour')?.value ?? '';
  const m    = parts.find(p => p.type === 'minute')?.value ?? '';
  const ampm = (parts.find(p => p.type === 'dayPeriod')?.value ?? '').toLowerCase().slice(0, 1);
  return `${h}:${m}${ampm}`;
}

function initials(name: string): string {
  return name
    .split(' ')
    .map(w => w[0] ?? '')
    .join('')
    .toUpperCase()
    .slice(0, 2);
}

function ipToDecimal(ip: string | null | undefined): number {
  if (!ip) return 0;
  const [whole, frac = '0'] = ip.split('.');
  return (parseInt(whole ?? '0', 10) + parseInt(frac, 10) / 3);
}

function computeK9(k: number | null | undefined, ip: string | null | undefined): string {
  const dec = ipToDecimal(ip);
  if (dec === 0 || k == null) return '—';
  return ((k / dec) * 9).toFixed(1);
}

function fallbackTeam(abbr: string): TeamInfo {
  return { abbr, id: 0, name: abbr, short: abbr, primary: 'hsl(210 15% 55%)', secondary: '#aaa' };
}

// ── H2H transform ─────────────────────────────────────────────────────────────

function toH2H(dto: VsPlayerDto): H2H | null {
  if (dto.ab === 0) return null;
  const { ab, h, hr, bb, pa, doubles, triples, rbi, k, avg } = dto;
  const obpN = pa > 0 ? (h + bb) / pa : 0;
  const slgN = ab > 0 ? (h + doubles + 2 * triples + 3 * hr) / ab : 0;
  const opsN = obpN + slgN;
  return {
    pa, ab, h, hr, rbi, bb, k,
    avg: avg ?? fmt3(ab > 0 ? h / ab : 0),
    obp: fmt3(obpN),
    slg: fmt3(slgN),
    ops: fmt3(opsN),
    lastFaced: null,
    log: [],
  };
}

// ── Pitcher transform ─────────────────────────────────────────────────────────

interface ProbableStub {
  mlbId?: number | null;
  name?: string | null;
  jerseyNumber?: string | null;
  pitchHand?: string | null;
}

function toPitcher(probable: ProbableStub, pitching: PlayerPitchingDto | null): Pitcher {
  const totals = pitching?.seasonTotals;
  const arsenal: ArsenalEntry[] = (pitching?.arsenal ?? []).map(a => ({
    type: a.pitchName,
    pitchCode: a.pitchCode,
    share: Math.round(a.usage),
    velo: a.avgVelocity != null ? a.avgVelocity.toFixed(1) : '—',
  }));

  const wins   = totals?.wins   ?? null;
  const losses = totals?.losses ?? null;
  const record = (wins != null && losses != null) ? `${wins}–${losses}` : '—';

  const pitchName = probable.name ?? 'TBD';
  const hand = (probable.pitchHand === 'L' || probable.pitchHand === 'R')
    ? probable.pitchHand as 'L' | 'R'
    : 'R';

  const top = arsenal[0];
  const attack = top
    ? `${top.type} (${top.share}% usage) is the primary pitch${hand === 'L' ? ' from the left side' : ''}.`
    : '';

  return {
    name: pitchName,
    throws: hand,
    num: probable.jerseyNumber != null ? parseInt(probable.jerseyNumber, 10) || 0 : 0,
    initials: initials(pitchName),
    mlbId: probable.mlbId ?? null,
    record,
    era:  totals?.era  ?? '—',
    whip: totals?.whip ?? '—',
    k9:   computeK9(totals?.strikeOuts, totals?.inningsPitched),
    ip:   totals?.inningsPitched ?? '—',
    arsenal,
    heat: null,  // no pitcher pitch-location ingest yet — real gap, not a fake placeholder
    attack,
  };
}

// ── starter status transform ──────────────────────────────────────────────────

function toStarterInfo(dto: GameDtoHomeStarterStatus | null | undefined): StarterInfo {
  if (!dto) return { status: 'tbd' };
  if (dto.status === 'confirmed') return { status: 'confirmed' };
  if (dto.status === 'projected') {
    const conf = (dto.confidence ?? 'Low') as 'High' | 'Medium' | 'Low';
    return {
      status: 'projected',
      confidence: conf,
      lastStart: dto.lastStart ?? '—',
      basis: dto.basis ?? '',
    };
  }
  return { status: 'tbd' };
}

// ── lean heuristic ────────────────────────────────────────────────────────────

function computeLean(h2h: H2H | null, pitcherHand: 'R' | 'L'): 'batter' | 'pitcher' | 'even' {
  if (h2h != null && h2h.ab >= 5) {
    const ops = parseFloat(h2h.ops);
    if (ops >= 0.800) return 'batter';
    if (ops <= 0.550) return 'pitcher';
  }
  // light platoon signal: favor batter if pitcher is LHP (typical RHB advantage)
  if (h2h == null && pitcherHand === 'L') return 'batter';
  return 'even';
}

function buildRead(pitcher: Pitcher, h2h: H2H | null, lean: 'batter' | 'pitcher' | 'even'): string {
  if (h2h == null) {
    return `First meeting between these two — ${pitcher.name} is a ${pitcher.throws}HP starter. Projection leans on handedness and pitch-type history.`;
  }
  const dir = lean === 'batter' ? 'batter' : lean === 'pitcher' ? 'pitcher' : 'split evenly';
  return `Career line: ${h2h.avg} AVG · ${h2h.ops} OPS in ${h2h.pa} PA. Edge ${dir}.`;
}

// ── splits transform ──────────────────────────────────────────────────────────

function aggregateSplitRows(rows: SplitRowDto[]): SplitRowDto | null {
  if (rows.length === 0) return null;
  const ab  = rows.reduce((s, r) => s + r.atBats, 0);
  const h   = rows.reduce((s, r) => s + r.hits, 0);
  const hr  = rows.reduce((s, r) => s + r.homeRuns, 0);
  const bb  = rows.reduce((s, r) => s + r.baseOnBalls, 0);
  if (ab === 0) return null;
  const avg  = fmt3(h / ab);
  const pa   = ab + bb; // approx (no HBP/SF)
  const obp  = fmt3(pa > 0 ? (h + bb) / pa : 0);
  // Weight-average SLG since we lack 2B/3B at this level
  const slgSum = rows.reduce((s, r) => s + parseFloat(r.slg || '0') * r.atBats, 0);
  const slg  = fmt3(slgSum / ab);
  const opsN = parseFloat(obp) + parseFloat(slg);
  const ops  = fmt3(opsN);
  return { ...rows[0]!, atBats: ab, hits: h, homeRuns: hr, baseOnBalls: bb, avg, obp, slg, ops };
}

function toDisplayRow(label: string, row: SplitRowDto | null): SplitDisplayRow | null {
  if (!row) return null;
  const ops = parseFloat(row.ops || '0');
  const d   = ops - LEAGUE_AVG.ops;
  const deltaStr = (d >= 0 ? '+' : '') + d.toFixed(3);
  return {
    label,
    line: `${row.avg} / ${row.obp} / ${row.slg}`,
    ops: row.ops,
    delta: deltaStr,
    hot: ops >= 0.720,
  };
}

function buildLiveSplits(rows: SplitRowDto[]): LiveSplits {
  const byCode = new Map(rows.map(r => [r.splitCode, r]));

  const fbRow  = aggregateSplitRows(['vs_ff', 'vs_ft', 'vs_si', 'vs_fc'].flatMap(c => byCode.has(c) ? [byCode.get(c)!] : []));
  const brkRow = aggregateSplitRows(['vs_sl', 'vs_cu'].flatMap(c => byCode.has(c) ? [byCode.get(c)!] : []));
  const osRow  = aggregateSplitRows(['vs_ch', 'vs_fs'].flatMap(c => byCode.has(c) ? [byCode.get(c)!] : []));

  return {
    vsHand: {
      R: toDisplayRow('vs RHP', byCode.get('vr') ?? null),
      L: toDisplayRow('vs LHP', byCode.get('vl') ?? null),
    },
    vsClass: [
      toDisplayRow('vs Fastball', fbRow),
      toDisplayRow('vs Breaking', brkRow),
      toDisplayRow('vs Offspeed', osRow),
    ].filter((r): r is SplitDisplayRow => r != null),
    pitchType: rows.filter(r => r.group === 'pitchType').sort((a, b) => b.atBats - a.atBats),
  };
}

// ── main transform ────────────────────────────────────────────────────────────

async function fetchUpcomingGames(
  batterId: number,
): Promise<{ games: UpcomingGame[]; splits: LiveSplits | null; status: UpcomingStatus | null }> {
  // Step 1: team lookup
  const teamResp = await playersApi.playersGetPlayerTeam(batterId);
  const teamId = teamResp.data.teamId ?? null;
  if (teamId == null) return { games: [], splits: null, status: null };

  // Step 2+3: the tab's state, upcoming schedule + batter splits in parallel
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const [statusResp, gamesResp, splitsResp] = await Promise.all([
    fetch(`/api/home/upcoming-status/${teamId}?tz=${encodeURIComponent(tz)}`)
      .then((r) => (r.ok ? (r.json() as Promise<UpcomingStatus>) : null))
      .catch(() => null),
    gamesApi.gamesUpcoming(String(teamId), '3'),
    playersApi.playersGetPlayerSplits(batterId, CURRENT_SEASON, 'season').catch(() => null),
  ]);

  // A game whose opponent is still a pair ("ATL/PHI") isn't a matchup yet —
  // the status endpoint reports it as "waiting" instead.
  const gameList: GameDto[] = (gamesResp.data ?? []).filter((game) => {
    const isHome = (game.homeTeamId as unknown as number | null) === teamId;
    return !(isHome ? game.awayAbbr : game.homeAbbr)?.includes('/');
  });
  const splits = splitsResp != null ? buildLiveSplits(splitsResp.data.splits) : null;

  if (gameList.length === 0) return { games: [], splits, status: statusResp };

  // Step 4: for each game, fetch pitcher pitching + H2H in parallel
  const upcomingGames = await Promise.all(
    gameList.map(async (game, idx): Promise<UpcomingGame> => {
      const gameTeamId = game.homeTeamId as unknown as number | null;
      const isHome = gameTeamId === teamId;
      const oppAbbr  = isHome ? (game.awayAbbr ?? '') : (game.homeAbbr ?? '');
      const opp: TeamInfo = TEAMS[oppAbbr] ?? fallbackTeam(oppAbbr);

      const probable = (isHome ? game.awayProbable : game.homeProbable) ?? null;
      const starterStatus = (isHome ? game.awayStarterStatus : game.homeStarterStatus) ?? null;
      const pitcherMlbId = probable?.mlbId ?? null;

      let pitching: PlayerPitchingDto | null = null;
      let vsDto: VsPlayerDto | null = null;

      if (pitcherMlbId != null) {
        [pitching, vsDto] = await Promise.all([
          playersApi
            .playersGetPlayerPitching(pitcherMlbId, CURRENT_SEASON)
            .then(r => r.data)
            .catch(() => null),
          playersApi
            .playersGetVsPlayer(batterId, pitcherMlbId)
            .then(r => r.data)
            .catch(() => null),
        ]);
      }

      const pitcher = probable != null ? toPitcher(probable, pitching) : null;
      const h2h     = vsDto != null ? toH2H(vsDto) : null;
      const lean    = pitcher != null ? computeLean(h2h, pitcher.throws) : 'even';
      const starter = toStarterInfo(starterStatus);

      return {
        id: game.providerGameId ?? `game-${idx}`,
        date: fmtDate(game.gameDate ?? ''),
        time: fmtTime(game.startTimeUtc),
        home: isHome,
        opp,
        venue: game.venue ?? null,
        pitcher,
        h2h,
        lean,
        read: pitcher != null ? buildRead(pitcher, h2h, lean) : '',
        starter,
      };
    }),
  );

  return { games: upcomingGames, splits, status: statusResp };
}

// ── hook ──────────────────────────────────────────────────────────────────────

export function useUpcomingGames(batterId: number | null): {
  games: UpcomingGame[];
  splits: LiveSplits | null;
  status: UpcomingStatus | null;
  loading: boolean;
  error: string | null;
} {
  const [status,  setStatus]  = useState<UpcomingStatus | null>(null);
  const [games,   setGames]   = useState<UpcomingGame[]>([]);
  const [splits,  setSplits]  = useState<LiveSplits | null>(null);
  const [loading, setLoading] = useState(false);
  const [error,   setError]   = useState<string | null>(null);

  useEffect(() => {
    if (batterId == null) {
      setGames([]);
      setSplits(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);

    fetchUpcomingGames(batterId)
      .then(({ games: g, splits: s, status: st }) => {
        if (cancelled) return;
        setStatus(st);
        setGames(g);
        setSplits(s);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Failed to load upcoming games');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => { cancelled = true; };
  }, [batterId]);

  return { games, splits, status, loading, error };
}
