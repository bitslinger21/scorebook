/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import { Injectable } from '@nestjs/common';
import { MlbApiService } from '../providers/mlb/mlb.service';
import type { MlbLiveFeed } from '../providers/mlb/mlb.types';
import { TeamsMetaService } from '../teams/teams-meta.service';
import { extractSubstitutions, type SubstitutionWire } from './substitutions';

// GameMeta: basic metadata and branding for a game
export type GameMeta = {
  gameId: string;
  gameDate?: string;
  status?: 'live' | 'scheduled' | 'final';
  startTimeUtc?: string | null;

  homeTeamId?: number;
  awayTeamId?: number;
  homeAbbr?: string;
  awayAbbr?: string;
  homeName?: string;
  awayName?: string;

  // Branding for score blocks
  homePrimaryColor?: string;
  awayPrimaryColor?: string;
  homeLogoUrl?: string;
  awayLogoUrl?: string;
};

export type TeamRhe = {
  runs: number;
  hits: number;
  errors: number;
};

export type Linescore = {
  away: TeamRhe;
  home: TeamRhe;
  inningRuns?: {
    away: (number | null)[];
    home: (number | null)[];
  };
};

// What a finished at-bat (or a pitchless play) was, normalised from MLB's
// result.event (mapEventToPlayResult). 'Out' and 'Other' are last resorts.
export type PlayResult =
  | 'Single'
  | 'Double'
  | 'Triple'
  | 'HomeRun'
  | 'Walk'
  | 'IntentionalWalk'
  | 'HitByPitch'
  | 'Strikeout'
  | 'Groundout'
  | 'Flyout'
  | 'PopOut'
  | 'Lineout'
  | 'DoublePlay'
  | 'TriplePlay'
  | 'SacFly'
  | 'SacBunt'
  | 'CatcherInterference'
  | 'Error'
  | 'FieldersChoice'
  | 'CaughtStealing'
  | 'Pickoff'
  | 'StolenBase'
  | 'Out'
  | 'Other';

// Results where the batter is put out (or the play is an out with no batter
// result, like a caught stealing). Consumers that count outs or batted-ball
// outs read this instead of matching names one by one.
export const OUT_RESULTS: ReadonlySet<PlayResult> = new Set<PlayResult>([
  'Strikeout',
  'Groundout',
  'Flyout',
  'PopOut',
  'Lineout',
  'DoublePlay',
  'TriplePlay',
  'SacFly',
  'SacBunt',
  'Out',
]);

// One MLB runner movement (play.runners[]), as sent on the wire.
export type RunnerMove = {
  runnerId: number;
  runnerName?: string;
  start: '1B' | '2B' | '3B' | null; // null = the batter, from home
  end: '1B' | '2B' | '3B' | 'score' | null; // null when put out
  isOut: boolean;
  outBase: string | null;
  playIndex: number | null; // the playEvents index that caused it
  event?: string; // "Stolen Base 2B", "Wild Pitch", "Single", …
  errorCode?: string; // 'E6' / 'E6T' when an error credit caused this move (F-006 A3)
};

type AboutLike = {
  inning?: number;
  halfInning?: 'top' | 'bottom' | string;
  outs?: number;
  atBatIndex?: number;
  playIndex?: number;
  isComplete?: boolean;
};

export type LiveUpdate = {
  gameId: string;
  inning: number;
  half: 'Top' | 'Bottom';
  outs: number;
  count: { balls: number; strikes: number };
  bases: { on1?: boolean; on2?: boolean; on3?: boolean };

  batter?: { id?: number; name?: string };
  pitcher?: { id?: number; name?: string };

  batterId?: string;
  batterName?: string;
  pitcherId?: string;
  pitcherName?: string;

  playResult?: PlayResult;
  // Where the ball went (F-006) — on an at-bat's last frame, when it was put in play.
  spray?: Spray;
  // The fielders under a fielder's choice's 'FC' code ('6-4') — scorecard box only.
  scorebookSub?: string;
  // MLB's runner movements attached to THIS frame (see buildPitchFrames):
  // the moves caused at or after this pitch and before the next one.
  runners?: RunnerMove[];

  creditedHit?: 0 | 1;
  hitKind?: 'GB' | 'LD' | 'FB' | 'PU';
  pitcherOutsRecordedThisPlay?: 0 | 1 | 2 | 3;

  homeScore?: number;
  awayScore?: number;

  description?: string;

  snapshot?: unknown;
  meta?: unknown;

  playKey?: string;

  // schedule-ish meta (optional)
  gameDate?: string;
  homeAbbr?: string;
  awayAbbr?: string;
  homeTeamId?: number;
  awayTeamId?: number;

  // Branding hints (client can map teamId->logo/color, but these let server provide directly)
  homePrimaryColor?: string;
  awayPrimaryColor?: string;
  homeLogoUrl?: string;
  awayLogoUrl?: string;

  homeName?: string;
  awayName?: string;
  status?: 'live' | 'scheduled' | 'final';
  startTimeUtc?: string | null;

  // Season stats for the current matchup (best-effort)
  pitcherEra?: number;
  batterAvg?: number;

  // NEW: lets processor/alerts decide whether to trigger “at-bat” alerts
  isFinalPitchOfAtBat?: boolean;
  // An ABS challenge of this pitch's call, once decided.
  challenge?: AbsChallenge;
  scorebookCode?: string; // e.g. 'K', 'F8', '6-3', '6-4-3'
  // Set when a PRE-EXISTING baserunner (not the current batter) was put out on
  // this play — fielder's choice, caught stealing, pickoff, etc. Distinguishes
  // "runner scored" from "runner was retired" when a base empties with no run,
  // which the client's pure occupancy-diffing can't tell apart on its own.
  runnerOutBase?: '1B' | '2B' | '3B';

  // Who's on each base as of this play — real MLB identity (matchup.postOnFirst/
  // Second/Third), not client-reconstructed. Powers the Bases hover card.
  onBaseFirst?: string;
  onBaseSecond?: string;
  onBaseThird?: string;

  pitchType?: string; // e.g. "4-Seam Fastball"
  pitchTypeCode?: string; // e.g. "FF"
  pitchSpeedMph?: number; // e.g. 97.4
  atBatIndex?: number;
  pitchX?: number;
  pitchZ?: number;
  strikeZoneTop?: number;
  strikeZoneBottom?: number;
  batterGameAB?: number;
  batterGameH?: number;
  batterGameR?: number;
  batterGameRBI?: number;

  linescore?: Linescore;

  homeTeamWinProbability?: number;
  leverageIndex?: number;
};

type MlbRunnerCredit = {
  position?: { code?: string };
  credit?: string; // 'f_assist' | 'f_putout' | 'f_fielded_ball'
};

type MlbRunner = {
  movement?: {
    // Base the runner started this play from — null/absent for the batter
    // (who starts at home); '1B'/'2B'/'3B' for someone already on base. This is
    // how a retired PRE-EXISTING runner (FC, caught stealing, pickoff) is told
    // apart from the batter's own routine out.
    originBase?: string | null;
    outBase?: string | null;
    isOut?: boolean;
    // Running count of outs recorded so far THIS half-inning (1-3), confirmed
    // live against MLB's feed — resets to 1 on the first out of a new half.
    outNumber?: number;
  };
  credits?: MlbRunnerCredit[];
};

// MLB's review of a play or pitch. reviewType 'MJ' is an ABS (automated
// ball-strike) challenge of the plate umpire's call; 'MF' and others are
// manager replay reviews of a play.
type MlbReview = {
  isOverturned?: boolean;
  inProgress?: boolean;
  reviewType?: string;
  challengeTeamId?: number;
};

export type AbsChallenge = 'confirmed' | 'overturned';

// A decided ABS challenge: the call stood ('confirmed') or was reversed.
// Still under review, or not an ABS review → nothing.
function absChallengeOf(r: MlbReview | undefined): AbsChallenge | undefined {
  if (r == null || r.reviewType !== 'MJ' || r.inProgress === true)
    return undefined;
  return r.isOverturned === true ? 'overturned' : 'confirmed';
}

type MlbPlay = {
  count?: { balls?: number; strikes?: number };
  matchup?: {
    batter?: { id?: number; fullName?: string };
    pitcher?: { id?: number; fullName?: string };
    postOnFirst?: { id?: number; fullName?: string };
    postOnSecond?: { id?: number; fullName?: string };
    postOnThird?: { id?: number; fullName?: string };
  };
  result?: {
    description?: string;
    event?: string;
    homeScore?: number;
    awayScore?: number;
  };
  about?: {
    halfInning?: string;
    inning?: number;
    outs?: number;
    isComplete?: boolean;
    atBatIndex?: number;
    playIndex?: number;
  };
  runners?: MlbRunner[];
  // A review of this play — an ABS challenge of its last pitch lands here.
  reviewDetails?: MlbReview;
  playEvents?: Array<{
    index?: number;
    isPitch?: boolean;
    type?: string;
    // A review of this pitch — an ABS challenge of the ball/strike call.
    reviewDetails?: MlbReview;
    startTime?: string;
    endTime?: string;
    details?: {
      description?: string;
      call?: { code?: string; description?: string };
      isStrike?: boolean;
      isBall?: boolean;
      isInPlay?: boolean;
    };
    count?: { balls?: number; strikes?: number; outs?: number };
    hitData?: {
      trajectory?: string;
      location?: string;
      // MLB hit-chart space: home plate ≈ (125.42, 198.27), y grows downward.
      coordinates?: { coordX?: number; coordY?: number };
      totalDistance?: number;
    };
  }>;
};

// Where a ball in play went (F-006): drawn as the scorebook's spray line.
export type Spray = {
  angle: number; // degrees from straight-away center; −45 = 3B line, +45 = 1B line
  dist: number; // feet
  traj: string; // MLB hitData.trajectory, verbatim
};

// From the at-bat's in-play event; undefined when nothing was put in play or
// MLB has no coordinates for it (never invented).
export function sprayFor(play: MlbPlay): Spray | undefined {
  const ev = [...(play.playEvents ?? [])]
    .reverse()
    .find((e) => e.details?.isInPlay === true);
  const hd = ev?.hitData;
  const x = hd?.coordinates?.coordX;
  const y = hd?.coordinates?.coordY;
  const traj = hd?.trajectory;
  if (typeof x !== 'number' || typeof y !== 'number' || traj == null)
    return undefined;
  const dx = x - 125.42;
  const dy = 198.27 - y;
  const angle = (Math.atan2(dx, dy) * 180) / Math.PI;
  const dist =
    typeof hd?.totalDistance === 'number'
      ? hd.totalDistance
      : Math.hypot(dx, dy) * 2.495;
  return {
    angle: Math.round(angle * 10) / 10,
    dist: Math.round(dist),
    traj,
  };
}

// The error credit behind a runner movement or batter reach (F-006 A3):
// 'E6' for a fielding error, 'E6T' for a throwing error, at the credited
// position — not hitData.location, which is who fielded the ball.
export function errorCodeFor(
  credits:
    | readonly { credit?: string; position?: { code?: string } }[]
    | undefined,
): string | undefined {
  const c = (credits ?? []).find(
    (x) => x.credit === 'f_fielding_error' || x.credit === 'f_throwing_error',
  );
  const pos = c?.position?.code;
  if (c == null || pos == null || pos === '') return undefined;
  return `E${pos}${c.credit === 'f_throwing_error' ? 'T' : ''}`;
}

type PitchFrame = {
  play: MlbPlay;
  pitch: NonNullable<MlbPlay['playEvents']>[number];
  pitchIdxWithinPlay: number;
  pitchCount: { balls?: number; strikes?: number; outs?: number };
  pitchDescription?: string;
  pitchIndex?: number;
  inning: number;
  half: 'Top' | 'Bottom';
  outs: number;
  atBatIndex?: number;
  playIndex?: number;
  isFinalPitchOfAtBat: boolean;
  outsRecordedOnThisPlay: number;
  // An ABS challenge of this pitch's call, once decided.
  challenge?: AbsChallenge;
  // Who's on base as of THIS pitch (see basesAtPitch).
  bases: { on1: boolean; on2: boolean; on3: boolean };
  // Runner movements caused at or after this pitch, before the next one.
  runners: RunnerMove[];
  // The score as of this frame — not the play's final score on every pitch.
  awayScore: number;
  homeScore: number;
  // A play with no pitches (automatic IBB, caught stealing as its own play).
  isPitchless: boolean;
};

type Bases = { on1: boolean; on2: boolean; on3: boolean };
const NO_BASES: Bases = { on1: false, on2: false, on3: false };

// Runners as of one pitch: the bases the at-bat started with, plus every
// runner movement MLB tags with an earlier event of this at-bat (steals,
// wild pitches, pickoffs). The at-bat's own final pitch shows the bases
// after the play, from matchup.postOn* — which also keeps runners who
// didn't move (the play's runner list only has runners who did).
export function basesAtPitch(
  start: Bases,
  play: MlbPlay,
  pitchIndex: number,
  isFinalPitchOfAtBat: boolean,
): Bases {
  // MLB omits a postOn* key when that base is empty.
  const m = play.matchup;
  if (isFinalPitchOfAtBat) {
    return {
      on1: m?.postOnFirst != null,
      on2: m?.postOnSecond != null,
      on3: m?.postOnThird != null,
    };
  }
  const b = { ...start };
  const set = (base: string | null | undefined, v: boolean): void => {
    if (base === '1B') b.on1 = v;
    else if (base === '2B') b.on2 = v;
    else if (base === '3B') b.on3 = v;
  };
  type Move = {
    movement?: { start?: string | null; end?: string | null; isOut?: boolean };
    details?: { playIndex?: number };
  };
  const moves = (Array.isArray(play.runners) ? play.runners : [])
    .map((r) => r as Move)
    .filter(
      (r) =>
        typeof r.details?.playIndex === 'number' &&
        r.details.playIndex < pitchIndex,
    )
    .sort((x, y) => (x.details?.playIndex ?? 0) - (y.details?.playIndex ?? 0));
  for (const r of moves) {
    set(r.movement?.start, false);
    if (r.movement?.isOut !== true) set(r.movement?.end, true);
  }
  return b;
}

function asBase<T extends string>(v: unknown, allowed: readonly T[]): T | null {
  return typeof v === 'string' && (allowed as readonly string[]).includes(v)
    ? (v as T)
    : null;
}

function toRunnerMove(r: unknown): RunnerMove {
  const x = r as {
    movement?: {
      start?: unknown;
      end?: unknown;
      isOut?: boolean;
      outBase?: unknown;
    };
    details?: {
      runner?: { id?: number; fullName?: string };
      playIndex?: number;
      event?: string;
    };
    credits?: { credit?: string; position?: { code?: string } }[];
  };
  return {
    runnerId: x.details?.runner?.id ?? 0,
    runnerName: x.details?.runner?.fullName,
    start: asBase(x.movement?.start, ['1B', '2B', '3B'] as const),
    end: asBase(x.movement?.end, ['1B', '2B', '3B', 'score'] as const),
    isOut: x.movement?.isOut === true,
    outBase:
      typeof x.movement?.outBase === 'string' ? x.movement.outBase : null,
    playIndex:
      typeof x.details?.playIndex === 'number' ? x.details.playIndex : null,
    event: x.details?.event,
    errorCode: errorCodeFor(x.credits),
  };
}

// A completed play's own result score is authoritative for its last frame;
// the running count is the fallback when MLB omits it.
function finalScore(
  p: MlbPlay,
  fallback: { awayScore: number; homeScore: number },
): { awayScore: number; homeScore: number } {
  return {
    awayScore:
      typeof p.result?.awayScore === 'number'
        ? p.result.awayScore
        : fallback.awayScore,
    homeScore:
      typeof p.result?.homeScore === 'number'
        ? p.result.homeScore
        : fallback.homeScore,
  };
}

@Injectable()
export class PollerService {
  constructor(
    private readonly mlb: MlbApiService,
    private readonly teamsMeta: TeamsMetaService,
  ) {}

  /**
   * Track last known outs per game so we can compute pitcherOutsRecordedThisPlay.
   */
  private readonly lastOutsByGame = new Map<
    string,
    { inning: number; half: 'Top' | 'Bottom'; outs: number }
  >();

  private readonly gameMetaCache = new Map<
    string,
    { meta: GameMeta; cachedAtMs: number }
  >();

  private readonly GAME_META_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

  private readonly winProbCache = new Map<
    string,
    {
      data: Array<{
        atBatIndex: number;
        homeTeamWinProbability: number;
        leverageIndex?: number;
      }>;
      fetchedAt: number;
    }
  >();
  private readonly WIN_PROB_TTL_MS = 30_000;

  private async fetchWinProb(gameId: string): Promise<
    Array<{
      atBatIndex: number;
      homeTeamWinProbability: number;
      leverageIndex?: number;
    }>
  > {
    const cached = this.winProbCache.get(gameId);
    if (
      cached != null &&
      Date.now() - cached.fetchedAt < this.WIN_PROB_TTL_MS
    ) {
      return cached.data;
    }
    try {
      const data = await this.mlb.getWinProbability(gameId);
      this.winProbCache.set(gameId, { data, fetchedAt: Date.now() });
      return data;
    } catch {
      return cached?.data ?? [];
    }
  }

  public async fetchGameMeta(gameId: string): Promise<GameMeta> {
    const cached = this.gameMetaCache.get(gameId);
    const nowMs = Date.now();

    if (cached != null && nowMs - cached.cachedAtMs < this.GAME_META_TTL_MS) {
      return cached.meta;
    }

    const feed: MlbLiveFeed = await this.mlb.getLiveFeed(gameId);

    const gd = (feed as unknown as { gameData?: any }).gameData ?? {};
    const teams = gd.teams ?? {};
    const homeTeam = teams.home ?? {};
    const awayTeam = teams.away ?? {};

    const homeAbbr: string | undefined =
      homeTeam.abbreviation ?? homeTeam.teamName ?? undefined;

    const awayAbbr: string | undefined =
      awayTeam.abbreviation ?? awayTeam.teamName ?? undefined;

    const homeTeamId: number | undefined =
      typeof homeTeam.id === 'number' ? homeTeam.id : undefined;

    const awayTeamId: number | undefined =
      typeof awayTeam.id === 'number' ? awayTeam.id : undefined;

    const startTimeUtc: string | null =
      typeof gd.datetime?.dateTime === 'string' ? gd.datetime.dateTime : null;

    const officialDate: string | undefined = gd.datetime?.officialDate;

    const rawState: string | undefined =
      gd.status?.abstractGameState ?? gd.status?.detailedState;

    const status: 'live' | 'scheduled' | 'final' | undefined = rawState
      ?.toLowerCase()
      .includes('final')
      ? 'final'
      : rawState?.toLowerCase().includes('live') ||
          rawState?.toLowerCase().includes('in progress')
        ? 'live'
        : rawState != null
          ? 'scheduled'
          : undefined;

    const homeBranding = this.getBrandingForAbbr(homeAbbr);
    const awayBranding = this.getBrandingForAbbr(awayAbbr);

    const meta: GameMeta = {
      gameId,
      gameDate: officialDate,
      status,
      startTimeUtc,

      homeTeamId,
      awayTeamId,
      homeAbbr,
      awayAbbr,
      homeName: homeTeam.name ?? undefined,
      awayName: awayTeam.name ?? undefined,

      homePrimaryColor: homeBranding?.primaryColor,
      awayPrimaryColor: awayBranding?.primaryColor,
      homeLogoUrl: homeBranding?.logoUrl,
      awayLogoUrl: awayBranding?.logoUrl,
    };

    this.gameMetaCache.set(gameId, { meta, cachedAtMs: nowMs });
    return meta;
  }

  /**
   * Same as fetchLatest, but also returns the history array fetchLatest already
   * computes internally and discards — avoids a second fetchHistory round trip
   * (getLiveFeed + winProbability) for callers that need both, e.g. the Baseball
   * IQ trigger/context builder.
   */
  public async fetchLatestWithHistory(gameId: string): Promise<{
    latest: LiveUpdate;
    history: LiveUpdate[];
    substitutions: SubstitutionWire[];
  }> {
    const { history, substitutions } =
      await this.fetchHistoryWithSubstitutions(gameId);
    if (history.length > 0) {
      return { latest: history[history.length - 1], history, substitutions };
    }
    return {
      latest: await this.fetchLatest(gameId),
      history: [],
      substitutions,
    };
  }

  public async fetchLatest(gameId: string): Promise<LiveUpdate> {
    const history = await this.fetchHistory(gameId);
    if (history.length > 0) {
      return history[history.length - 1];
    }

    const feed: MlbLiveFeed = await this.mlb.getLiveFeed(gameId);

    // --- optional game metadata (best-effort; depends on your provider types) ---
    const gd = (feed as unknown as { gameData?: any }).gameData ?? {};
    const teams = gd.teams ?? {};
    const homeTeam = teams.home ?? {};
    const awayTeam = teams.away ?? {};

    const homeAbbr: string | undefined =
      homeTeam.abbreviation ?? homeTeam.teamName ?? undefined;

    const awayAbbr: string | undefined =
      awayTeam.abbreviation ?? awayTeam.teamName ?? undefined;

    const homeTeamId: number | undefined =
      typeof homeTeam.id === 'number' ? homeTeam.id : undefined;

    const awayTeamId: number | undefined =
      typeof awayTeam.id === 'number' ? awayTeam.id : undefined;

    const startTimeUtc: string | null =
      typeof gd.datetime?.dateTime === 'string' ? gd.datetime.dateTime : null;

    const officialDate: string | undefined = gd.datetime?.officialDate;

    const rawState: string | undefined =
      gd.status?.abstractGameState ?? gd.status?.detailedState;

    const status: 'live' | 'scheduled' | 'final' | undefined = rawState
      ?.toLowerCase()
      .includes('final')
      ? 'final'
      : rawState?.toLowerCase().includes('live') ||
          rawState?.toLowerCase().includes('in progress')
        ? 'live'
        : rawState != null
          ? 'scheduled'
          : undefined;

    // --- live data ---
    const liveData = (feed as unknown as { liveData?: any }).liveData ?? {};
    const boxscore = liveData.boxscore ?? {};
    const boxTeams = boxscore.teams ?? {};
    const boxHome = boxTeams.home ?? {};
    const boxAway = boxTeams.away ?? {};
    const plays = liveData.plays ?? {};
    const linescore = liveData.linescore ?? {};

    const lsTeams = linescore?.teams ?? {};
    const lsInnings: any[] = Array.isArray(linescore?.innings)
      ? linescore.innings
      : [];

    const rhe: Linescore = {
      away: {
        runs: Number(lsTeams.away?.runs ?? 0),
        hits: Number(lsTeams.away?.hits ?? 0),
        errors: Number(lsTeams.away?.errors ?? 0),
      },
      home: {
        runs: Number(lsTeams.home?.runs ?? 0),
        hits: Number(lsTeams.home?.hits ?? 0),
        errors: Number(lsTeams.home?.errors ?? 0),
      },
      inningRuns: {
        away: lsInnings.map((inn: any) =>
          typeof inn?.away?.runs === 'number'
            ? (inn.away.runs as number)
            : null,
        ),
        home: lsInnings.map((inn: any) =>
          typeof inn?.home?.runs === 'number'
            ? (inn.home.runs as number)
            : null,
        ),
      },
    };

    // Limit to recent plays so memory stays bounded
    const MAX_REPLAY_PLAYS = 250;
    const allPlays: readonly MlbPlay[] = Array.isArray(plays.allPlays)
      ? (plays.allPlays as MlbPlay[]).slice(-MAX_REPLAY_PLAYS)
      : [];

    const frames: PitchFrame[] = this.buildPitchFrames(feed, allPlays);

    // If we have pitch frames, always use the newest (prevents replay/duplication)
    const frame: PitchFrame | null =
      frames.length > 0 ? frames[frames.length - 1] : null;

    // Fallback: if there are no frames (weird), use currentPlay last pitch like before
    const playSource: MlbPlay =
      frame?.play ?? (plays.currentPlay as MlbPlay | undefined) ?? {};

    const currentPlay = playSource;
    const about = currentPlay.about ?? {};
    const result = currentPlay.result ?? {};
    const countFromPlay = currentPlay.count ?? {};

    const inning: number =
      frame?.inning ??
      (typeof about.inning === 'number'
        ? about.inning
        : Number(linescore.currentInning ?? 0) || 0);

    const half: 'Top' | 'Bottom' =
      frame?.half ??
      (about.halfInning === 'top'
        ? 'Top'
        : about.halfInning === 'bottom'
          ? 'Bottom'
          : linescore.isTopInning
            ? 'Top'
            : 'Bottom');

    const outs: number =
      frame?.outs ?? (typeof about.outs === 'number' ? about.outs : 0);

    // Compute outs recorded on this pitch (delta)
    let outsOnPlay: 0 | 1 | 2 | 3 = 0;
    const prev = this.lastOutsByGame.get(gameId);

    if (prev != null && prev.inning === inning && prev.half === half) {
      const delta = outs - prev.outs;
      outsOnPlay = delta >= 3 ? 3 : delta === 2 ? 2 : delta === 1 ? 1 : 0;
    } else {
      outsOnPlay = 0;
    }
    this.lastOutsByGame.set(gameId, { inning, half, outs });

    const pitchCount = frame?.pitchCount ?? {};
    const count = {
      balls: Number(pitchCount.balls ?? countFromPlay.balls ?? 0) || 0,
      strikes: Number(pitchCount.strikes ?? countFromPlay.strikes ?? 0) || 0,
    };

    // Bases: prefer currentPlay.runners movement; fall back to linescore.offense
    const runners = Array.isArray(
      (currentPlay as unknown as { runners?: unknown }).runners,
    )
      ? ((currentPlay as unknown as { runners?: Array<any> }).runners ?? [])
      : [];

    // Deduplicate runners by player ID: keep each runner's LAST movement in the array.
    // currentPlay.runners accumulates all sub-event movements across the PA (WP, SB, then hit).
    // Without dedup, a runner who ends at "third" via WP and then "score" via the hit would
    // leave on3=true even though they scored. Last-entry wins; "score" correctly vacates the base.
    const finalEndByRunner = new Map<number | string, string | null>();
    const anonymousEnds: Array<string> = [];
    for (const r of runners) {
      const runnerId = r?.details?.runner?.id;
      const end: string | null =
        typeof r?.movement?.end === 'string' ? r.movement.end : null;
      if (runnerId != null) {
        finalEndByRunner.set(runnerId, end);
      } else if (end != null) {
        anonymousEnds.push(end);
      }
    }
    const occupied = new Set<number>();
    const addBase = (end: string | null) => {
      if (end === 'first' || end === '1B') occupied.add(1);
      else if (end === 'second' || end === '2B') occupied.add(2);
      else if (end === 'third' || end === '3B') occupied.add(3);
      // "score" / null → runner is off the bases, nothing to add
    };
    for (const end of finalEndByRunner.values()) addBase(end);
    for (const end of anonymousEnds) addBase(end);

    // If runners[] didn't tell us anything, fall back to linescore.offense
    const offense = linescore.offense ?? {};
    const bases = {
      on1: occupied.size > 0 ? occupied.has(1) : offense.first != null,
      on2: occupied.size > 0 ? occupied.has(2) : offense.second != null,
      on3: occupied.size > 0 ? occupied.has(3) : offense.third != null,
    };

    // Batter / pitcher
    const batterInfo = currentPlay.matchup?.batter ?? {};
    const pitcherInfo = currentPlay.matchup?.pitcher ?? {};
    const batter = { id: batterInfo.id, name: batterInfo.fullName };
    const pitcher = { id: pitcherInfo.id, name: pitcherInfo.fullName };

    const batterId: string | undefined =
      batterInfo.id != null ? String(batterInfo.id) : undefined;
    const batterName: string | undefined = batterInfo.fullName;
    const pitcherId: string | undefined =
      pitcherInfo.id != null ? String(pitcherInfo.id) : undefined;
    const pitcherName: string | undefined = pitcherInfo.fullName;

    const batterIdNum: number | undefined =
      typeof batterInfo.id === 'number' ? batterInfo.id : undefined;

    const pitcherIdNum: number | undefined =
      typeof pitcherInfo.id === 'number' ? pitcherInfo.id : undefined;

    const readPlayer = (
      team: any,
      playerId: number | undefined,
    ): any | undefined => {
      if (playerId == null) return undefined;
      const players = team?.players ?? {};
      const key = `ID${playerId}`;
      const p = players?.[key];
      return p != null ? p : undefined;
    };

    const batterFromHome = readPlayer(boxHome, batterIdNum);
    const batterFromAway = readPlayer(boxAway, batterIdNum);
    const batterPlayer = batterFromHome ?? batterFromAway;

    const pitcherFromHome = readPlayer(boxHome, pitcherIdNum);
    const pitcherFromAway = readPlayer(boxAway, pitcherIdNum);
    const pitcherPlayer = pitcherFromHome ?? pitcherFromAway;

    const batterAvgRaw: unknown =
      batterPlayer?.seasonStats?.batting?.avg ??
      batterPlayer?.seasonStats?.batting?.average ??
      undefined;

    const pitcherEraRaw: unknown =
      pitcherPlayer?.seasonStats?.pitching?.era ??
      pitcherPlayer?.seasonStats?.pitching?.earnedRunAverage ??
      undefined;

    const batterAvg: number | undefined =
      typeof batterAvgRaw === 'string'
        ? Number(batterAvgRaw)
        : typeof batterAvgRaw === 'number'
          ? batterAvgRaw
          : undefined;

    const pitcherEra: number | undefined =
      typeof pitcherEraRaw === 'string'
        ? Number(pitcherEraRaw)
        : typeof pitcherEraRaw === 'number'
          ? pitcherEraRaw
          : undefined;

    // Scoreboard (won’t change pitch-by-pitch in replay, but fine for UI)
    const homeScore: number =
      typeof result.homeScore === 'number'
        ? result.homeScore
        : Number(linescore.teams?.home?.runs ?? linescore.home?.runs ?? 0) || 0;

    const awayScore: number =
      typeof result.awayScore === 'number'
        ? result.awayScore
        : Number(linescore.teams?.away?.runs ?? linescore.away?.runs ?? 0) || 0;

    // Only treat playResult as the at-bat result on the FINAL pitch of the at-bat
    const rawEvent: string | undefined =
      frame?.isFinalPitchOfAtBat === true
        ? (result.event ?? undefined)
        : undefined;

    const playResult: LiveUpdate['playResult'] =
      this.mapEventToPlayResult(rawEvent);

    // Compute enriched scorebook code on final pitch only
    const scorebookCode: string | undefined =
      frame?.isFinalPitchOfAtBat === true
        ? this.computeScorebookCode(frame.play)
        : undefined;

    // A pre-existing baserunner (not this batter) put out on this play — FC,
    // caught stealing, pickoff. Lets the client tell "runner scored" apart from
    // "runner was retired" when a base empties with no run recorded.
    const runnerOutBase: LiveUpdate['runnerOutBase'] =
      frame?.isFinalPitchOfAtBat === true
        ? (this.findRetiredBaserunner(frame.play.runners)?.movement
            ?.outBase as LiveUpdate['runnerOutBase'])
        : undefined;

    const onBaseFirst: string | undefined =
      frame?.play.matchup?.postOnFirst?.fullName;
    const onBaseSecond: string | undefined =
      frame?.play.matchup?.postOnSecond?.fullName;
    const onBaseThird: string | undefined =
      frame?.play.matchup?.postOnThird?.fullName;

    const hitKind: 'GB' | 'LD' | 'FB' | 'PU' | undefined =
      frame?.isFinalPitchOfAtBat === true
        ? (() => {
            const inPlayEvent = frame.play.playEvents?.find(
              (e) => e.details?.isInPlay === true,
            );
            const traj = inPlayEvent?.hitData?.trajectory;
            if (traj === 'ground_ball') return 'GB';
            if (traj === 'line_drive') return 'LD';
            if (traj === 'fly_ball') return 'FB';
            if (traj === 'popup') return 'PU';
            return undefined;
          })()
        : undefined;

    const creditedHit: 0 | 1 =
      playResult === 'Single' ||
      playResult === 'Double' ||
      playResult === 'Triple' ||
      playResult === 'HomeRun'
        ? 1
        : 0;

    const description: string | undefined =
      frame?.pitchDescription ?? result.description ?? result.event;

    const atBatIndex: number | undefined =
      frame?.atBatIndex ??
      (typeof about.atBatIndex === 'number' ? about.atBatIndex : undefined);

    const playIndex: number | undefined =
      frame?.playIndex ??
      (typeof about.playIndex === 'number' ? about.playIndex : undefined);

    const pitchIndex: number | undefined = frame?.pitchIndex;

    // Use the pitch event index if available; fall back to the pitch's position within the at-bat
    const pitchKeyPart: string =
      pitchIndex != null
        ? String(pitchIndex)
        : frame != null
          ? String(frame.pitchIdxWithinPlay)
          : playIndex != null
            ? String(playIndex)
            : 'na';

    const playKey: string = [
      inning,
      half,
      atBatIndex ?? 'na',
      pitchKeyPart,
    ].join('-');

    if (process.env.DEBUG_BASES === '1') {
      console.log(
        '[bases]',
        gameId,
        inning,
        half,
        bases,
        'runners=',
        runners.length,
      );
    }
    const homeBranding = this.getBrandingForAbbr(homeAbbr);
    const awayBranding = this.getBrandingForAbbr(awayAbbr);

    // Use the actual frame pitch instead of re-scanning currentPlay
    type PitchEvent = {
      isPitch?: boolean;
      pitchData?: {
        startSpeed?: number;
        pitchType?: string;
        coordinates?: { pX?: number; pZ?: number };
        strikeZoneTop?: number;
        strikeZoneBottom?: number;
      };
      details?: {
        type?: {
          description?: string;
          code?: string;
        };
      };
    };

    // frame?.pitch is the exact pitch event we selected above
    const framePitch: PitchEvent | undefined = frame?.pitch as unknown as
      | PitchEvent
      | undefined;

    const pitchType: string | undefined =
      framePitch?.details?.type?.description ??
      framePitch?.details?.type?.code ??
      framePitch?.pitchData?.pitchType;

    const pitchTypeCode: string | undefined =
      framePitch?.details?.type?.code ?? undefined;

    const pitchSpeedMph: number | undefined =
      typeof framePitch?.pitchData?.startSpeed === 'number'
        ? framePitch.pitchData.startSpeed
        : undefined;

    const pitchX: number | undefined =
      typeof framePitch?.pitchData?.coordinates?.pX === 'number'
        ? framePitch.pitchData.coordinates.pX
        : undefined;
    const pitchZ: number | undefined =
      typeof framePitch?.pitchData?.coordinates?.pZ === 'number'
        ? framePitch.pitchData.coordinates.pZ
        : undefined;
    const strikeZoneTop: number | undefined =
      typeof framePitch?.pitchData?.strikeZoneTop === 'number'
        ? framePitch.pitchData.strikeZoneTop
        : undefined;
    const strikeZoneBottom: number | undefined =
      typeof framePitch?.pitchData?.strikeZoneBottom === 'number'
        ? framePitch.pitchData.strikeZoneBottom
        : undefined;

    const batterGameStats = batterPlayer?.stats?.batting;
    const batterGameAB: number | undefined =
      typeof batterGameStats?.atBats === 'number'
        ? batterGameStats.atBats
        : undefined;
    const batterGameH: number | undefined =
      typeof batterGameStats?.hits === 'number'
        ? batterGameStats.hits
        : undefined;
    const batterGameR: number | undefined =
      typeof batterGameStats?.runs === 'number'
        ? batterGameStats.runs
        : undefined;
    const batterGameRBI: number | undefined =
      typeof batterGameStats?.rbi === 'number'
        ? batterGameStats.rbi
        : undefined;

    return {
      gameId,
      inning,
      half,
      outs,
      count,
      bases,

      batter,
      pitcher,

      batterId,
      batterName,
      pitcherId,
      pitcherName,
      pitcherEra,
      batterAvg,

      playResult,
      creditedHit,
      pitcherOutsRecordedThisPlay: outsOnPlay,

      homeScore,
      awayScore,
      description,

      playKey,

      snapshot: { linescore, currentPlay },
      meta: { gamePk: gameId, ts: Date.now() },

      gameDate: officialDate,
      homeAbbr,
      awayAbbr,
      homeTeamId,
      awayTeamId,
      // Branding hints
      homePrimaryColor: homeBranding?.primaryColor,
      awayPrimaryColor: awayBranding?.primaryColor,
      homeLogoUrl: homeBranding?.logoUrl,
      awayLogoUrl: awayBranding?.logoUrl,
      homeName: homeTeam.name ?? '',
      awayName: awayTeam.name ?? '',
      status,
      startTimeUtc,

      isFinalPitchOfAtBat: frame?.isFinalPitchOfAtBat ?? false,
      challenge: frame?.challenge,
      scorebookCode,
      runnerOutBase,
      onBaseFirst,
      onBaseSecond,
      onBaseThird,
      hitKind,
      pitchType,
      pitchTypeCode,
      pitchSpeedMph,
      atBatIndex,
      pitchX,
      pitchZ,
      strikeZoneTop,
      strikeZoneBottom,
      batterGameAB,
      batterGameH,
      batterGameR,
      batterGameRBI,
      linescore: rhe,
    };
  }

  private getBrandingForAbbr(
    abbr: string | undefined,
  ): { primaryColor: string; logoUrl: string } | undefined {
    if (abbr == null) return undefined;
    const meta = this.teamsMeta.getByAbbr(abbr);
    if (meta == null) return undefined;
    return {
      primaryColor: meta.primaryColorHex ?? '',
      logoUrl: meta.logoUrl ?? '',
    };
  }

  /** Finds a PRE-EXISTING baserunner (not the current batter) who was put out on
   * this play — fielder's choice, caught stealing, pickoff, etc. `originBase`
   * is null/absent for the batter (who starts every play at home); set to a
   * real base for someone already on it, which is what tells the two apart.
   */
  private findRetiredBaserunner(
    runners: MlbRunner[] | undefined,
  ): MlbRunner | undefined {
    return (runners ?? []).find(
      (r) => r.movement?.isOut === true && r.movement?.originBase != null,
    );
  }

  /** Build a scorebook out-code from the raw MLB play, reaching the highest available tier:
   *  Tier A (fielder-coded): 'K', 'F8', '6-3', '6-4-3', etc.
   *  Tier B (type-only):     'GO', 'FO', 'LO', 'PO'
   *  Tier C (generic):       'OUT'
   *  Returns undefined for non-out events (hits, walks, etc.).
   */
  /** The fielders under a fielder's choice / forceout's 'FC' code (F-006
   * A2): the retired runner's assist → putout chain ('6-4'), or 'N'+'U'
   * when one fielder did it alone. Undefined for any other play, or when no
   * runner was retired (an FC with everyone safe). */
  private computeScorebookSub(play: MlbPlay): string | undefined {
    const v = (play.result?.event ?? '').trim().toLowerCase();
    if (!v.startsWith('fielders choice') && v !== 'forceout') return undefined;
    const out =
      this.findRetiredBaserunner(play.runners) ??
      (play.runners ?? []).find((r) => r.movement?.isOut === true);
    const credits = out?.credits ?? [];
    const pos = (kind: string): string[] =>
      credits
        .filter((c) => c.credit === kind)
        .map((c) => c.position?.code ?? '')
        .filter(Boolean);
    const seq = [...pos('f_assist'), ...pos('f_putout')];
    if (seq.length === 0) return undefined;
    return seq.length === 1 ? `${seq[0]}U` : seq.join('-');
  }

  private computeScorebookCode(play: MlbPlay): string | undefined {
    const event = (play.result?.event ?? '').trim();
    // A bunt out scores like the same out ("Bunt Groundout" → 1-3, "Bunt Pop
    // Out" → P2), so drop the prefix before matching.
    const v = event.toLowerCase().replace(/^bunt /, '');

    // Non-outs — handled by existing playResult path, not here
    if (
      !v ||
      v.includes('single') ||
      v.includes('double') ||
      v.includes('triple') ||
      v.includes('home run') ||
      v.includes('walk') ||
      v.includes('hit by pitch')
    ) {
      return undefined;
    }

    // Errors ("Field Error", "Pickoff Error 1B") — from the error credit:
    // 'E6' fielding, 'E6T' throwing (F-006 A3). hitData.location is who
    // fielded the ball, not who erred — only the fallback.
    if (v.includes('error')) {
      const credited = (play.runners ?? [])
        .map((r) => errorCodeFor(r.credits))
        .find((c) => c != null);
      if (credited != null) return credited;
      const inPlayEvent = play.playEvents?.find(
        (e) => e.details?.isInPlay === true,
      );
      const location = inPlayEvent?.hitData?.location;
      return location ? `E${location}` : 'E';
    }

    // Strikeout — Tier A (no fielder needed for code)
    if (v.includes('strikeout')) {
      // Check last pitch's call code for called (C) vs swinging (S)
      const pitches = play.playEvents ?? [];
      const lastPitch = [...pitches]
        .reverse()
        .find((e) => e.isPitch === true || e.type === 'pitch');
      const callCode = lastPitch?.details?.call?.code ?? '';
      // Called third strike uses 'C'; swinging uses 'S', 'T', 'W', 'F'
      return callCode === 'C' ? 'ꓘ' : 'K';
    }

    // Sacrifice fly / bunt
    if (v.includes('sac fly') || v === 'sac fly') return 'SF';
    if (v.includes('sac bunt') || v.includes('sacrifice bunt')) return 'SH';

    const runners: MlbRunner[] = play.runners ?? [];

    // Helper: build credit sequence [assist1, assist2, ..., putout] from credits array
    const creditSeq = (credits: MlbRunnerCredit[]): string[] => {
      const assists = credits
        .filter((c) => c.credit === 'f_assist')
        .map((c) => c.position?.code ?? '')
        .filter(Boolean);
      const putouts = credits
        .filter((c) => c.credit === 'f_putout')
        .map((c) => c.position?.code ?? '')
        .filter(Boolean);
      return [...assists, ...putouts];
    };

    // "Fielders Choice", "Fielders Choice Out" and "Forceout": the batter's
    // code is FC; the fielders go under it as scorebookSub (F-006 A2).
    if (v.startsWith('fielders choice') || v === 'forceout') return 'FC';

    if (v.includes('caught stealing')) {
      const out = this.findRetiredBaserunner(runners);
      const seq = creditSeq(out?.credits ?? []);
      return seq.length > 0 ? `CS ${seq.join('-')}` : 'CS';
    }

    if (v === 'groundout') {
      const out = runners.find((r) => r.movement?.isOut === true);
      const seq = creditSeq(out?.credits ?? []);
      if (seq.length === 0) return 'GO';
      if (seq.length === 1) return seq[0] + 'U'; // unassisted (e.g. 3U)
      return seq.join('-');
    }

    if (v === 'grounded into dp' || v.includes('double play')) {
      const outs = runners.filter((r) => r.movement?.isOut === true);
      if (outs.length >= 2) {
        // Sort: non-1B base (force out) first, batter at 1B last
        const sorted = [...outs].sort((a, b) => {
          const aBase = a.movement?.outBase ?? '';
          const bBase = b.movement?.outBase ?? '';
          if (aBase === '1B' && bBase !== '1B') return 1;
          if (bBase === '1B' && aBase !== '1B') return -1;
          return 0;
        });
        const seqs = sorted.map((r) => creditSeq(r.credits ?? []));
        // Merge sequences, deduplicating the bridge position
        const merged: string[] = seqs[0] ? [...seqs[0]] : [];
        for (let i = 1; i < seqs.length; i++) {
          const next = seqs[i];
          if (next.length === 0) continue;
          const bridge = merged[merged.length - 1];
          const rest = bridge && next[0] === bridge ? next.slice(1) : next;
          merged.push(...rest);
        }
        if (merged.length >= 2) return merged.join('-');
      }
      // Fall back to single runner's sequence if DP structure unclear
      const out = outs[0];
      const seq = creditSeq(out?.credits ?? []);
      return seq.length >= 2 ? seq.join('-') : 'DP';
    }

    if (v === 'flyout') {
      const out = runners.find((r) => r.movement?.isOut === true);
      const seq = creditSeq(out?.credits ?? []);
      const putout = seq[seq.length - 1];
      return putout ? 'F' + putout : 'FO';
    }

    if (v === 'lineout') {
      const out = runners.find((r) => r.movement?.isOut === true);
      const seq = creditSeq(out?.credits ?? []);
      const putout = seq[seq.length - 1];
      return putout ? 'L' + putout : 'LO';
    }

    if (v === 'pop out') {
      const out = runners.find((r) => r.movement?.isOut === true);
      const seq = creditSeq(out?.credits ?? []);
      const putout = seq[seq.length - 1];
      return putout ? 'P' + putout : 'PO';
    }

    // Foul out — `foul out` in MLB feed; treat like flyout (fielder who caught it)
    if (v.includes('foul out') || v.includes('foul-out')) {
      const out = runners.find((r) => r.movement?.isOut === true);
      const seq = creditSeq(out?.credits ?? []);
      const putout = seq[seq.length - 1];
      return putout ? 'F' + putout : 'FO';
    }

    if (v.includes('out')) return 'OUT';
    return undefined;
  }

  // MLB result.event → PlayResult (PROMPT_bug_fixes_oct9.md A4). Order
  // matters: the compound events ("Sac Fly Double Play", "Strikeout Double
  // Play", "Pickoff Caught Stealing 2B", "Pickoff Error 1B") are matched
  // before their parts.
  mapEventToPlayResult(raw: string | undefined): PlayResult | undefined {
    if (raw == null) return undefined;
    const v: string = raw.toLowerCase().trim();

    if (v.startsWith('sac fly')) return 'SacFly';
    if (v.startsWith('sac bunt')) return 'SacBunt';
    if (v.includes('triple play')) return 'TriplePlay';
    if (v === 'grounded into dp' || v.includes('double play'))
      return 'DoublePlay';
    if (v.includes('catcher interf')) return 'CatcherInterference';
    if (v.startsWith('intent walk') || v === 'intentional walk')
      return 'IntentionalWalk';
    if (v.includes('walk')) return 'Walk';
    if (v.includes('hit by pitch') || v === 'hit_by_pitch') return 'HitByPitch';
    if (
      v.startsWith('pickoff caught stealing') ||
      v.startsWith('caught stealing')
    )
      return 'CaughtStealing';
    if (v.startsWith('pickoff'))
      return v.includes('error') ? 'Error' : 'Pickoff';
    if (v.startsWith('stolen base')) return 'StolenBase';
    if (v.startsWith('fielders choice')) return 'FieldersChoice';
    if (v.includes('error')) return 'Error';
    if (v.includes('single')) return 'Single';
    if (v.includes('double')) return 'Double';
    if (v.includes('triple')) return 'Triple';
    if (v.includes('home run') || v === 'home_run' || v === 'homerun')
      return 'HomeRun';
    if (v.includes('strikeout') || v === 'strike out') return 'Strikeout';
    if (v === 'groundout' || v === 'bunt groundout' || v === 'forceout')
      return 'Groundout';
    if (v === 'flyout') return 'Flyout';
    if (v === 'pop out' || v === 'bunt pop out') return 'PopOut';
    if (v === 'lineout' || v === 'bunt lineout') return 'Lineout';
    if (v.includes('out')) return 'Out';
    return 'Other';
  }

  private buildPitchFrames(
    feed: MlbLiveFeed,
    allPlays: readonly MlbPlay[],
  ): PitchFrame[] {
    const liveData = (feed as unknown as { liveData?: any }).liveData ?? {};
    const linescore = liveData.linescore ?? {};

    const frames: PitchFrame[] = [];
    // The bases the next at-bat starts with; empty at each new half-inning.
    let startBases: Bases = NO_BASES;
    let halfKey: string | null = null;
    // The score before the current play (carried play to play).
    let awayBefore = 0;
    let homeBefore = 0;

    for (const p of allPlays) {
      const about: AboutLike = (p.about ?? {}) as AboutLike;

      const inning =
        typeof about.inning === 'number'
          ? about.inning
          : Number(linescore.currentInning ?? 0) || 0;

      const half: 'Top' | 'Bottom' =
        about.halfInning === 'top'
          ? 'Top'
          : about.halfInning === 'bottom'
            ? 'Bottom'
            : linescore.isTopInning
              ? 'Top'
              : 'Bottom';

      if (`${inning}-${half}` !== halfKey) {
        halfKey = `${inning}-${half}`;
        startBases = NO_BASES;
      }

      const playEvents = Array.isArray(p.playEvents) ? p.playEvents : [];
      const pitchEvents = playEvents.filter(
        (e) => e?.isPitch === true || e?.type === 'pitch',
      );

      // MLB's per-pitch count.outs reflects outs BEFORE that pitch, so on the
      // pitch that ends a play it never reflects outs the play itself just
      // recorded — confirmed live, it caps at 2 even on the play that ends a
      // half-inning. runners[].movement.outNumber is a running total of outs
      // THIS half-inning as of that runner's movement, so its max across the
      // play is the authoritative "outs after this play resolved" — use it
      // for the play's final pitch frame only (other pitches within the play
      // correctly show pre-pitch outs).
      const runners = Array.isArray(p.runners) ? p.runners : [];
      const outsRecordedOnThisPlay = runners.reduce((max, r) => {
        const mv = r.movement;
        return mv?.isOut === true && typeof mv.outNumber === 'number'
          ? Math.max(max, mv.outNumber)
          : max;
      }, 0);

      // MLB's runner movements, each tagged with the playEvents index that
      // caused it (A5). A pitch frame carries the moves caused at or after
      // that pitch and before the next one (moves before the first pitch ride
      // on the first), so a steal shows on the pitch it followed.
      const moves: RunnerMove[] = runners.map((r) => toRunnerMove(r));
      const pitchIdx = pitchEvents.map((e, i) =>
        typeof e.index === 'number' ? e.index : i,
      );
      const movesFor = (i: number): RunnerMove[] =>
        moves.filter((m) => {
          const at = m.playIndex ?? Number.MAX_SAFE_INTEGER;
          const from = i === 0 ? Number.NEGATIVE_INFINITY : pitchIdx[i];
          const to =
            i === pitchIdx.length - 1
              ? Number.POSITIVE_INFINITY
              : pitchIdx[i + 1];
          return at >= from && at < to;
        });

      // The score as of each frame (A3): the score before this play plus the
      // runs from the moves attached so far. The batting team is the away
      // side in the top half.
      let runsSoFar = 0;
      const scoreAfter = (
        attached: readonly RunnerMove[],
      ): { awayScore: number; homeScore: number } => {
        runsSoFar += attached.filter(
          (m) => m.end === 'score' && !m.isOut,
        ).length;
        return half === 'Top'
          ? { awayScore: awayBefore + runsSoFar, homeScore: homeBefore }
          : { awayScore: awayBefore, homeScore: homeBefore + runsSoFar };
      };

      // A finished play with no pitches (automatic IBB, a caught stealing or
      // pickoff that is its own play) still gets one frame (A1).
      if (pitchEvents.length === 0 && about.isComplete === true) {
        const last = playEvents[playEvents.length - 1] ?? {};
        frames.push({
          play: p,
          pitch: last,
          pitchIdxWithinPlay: 0,
          pitchCount: p.count ?? {},
          pitchDescription: p.result?.description ?? p.result?.event,
          pitchIndex: typeof last.index === 'number' ? last.index : undefined,
          inning,
          half,
          outs:
            outsRecordedOnThisPlay > 0
              ? outsRecordedOnThisPlay
              : typeof about.outs === 'number'
                ? about.outs
                : 0,
          atBatIndex:
            typeof about.atBatIndex === 'number' ? about.atBatIndex : undefined,
          playIndex:
            typeof about.playIndex === 'number' ? about.playIndex : undefined,
          isFinalPitchOfAtBat: true,
          outsRecordedOnThisPlay,
          bases: basesAtPitch(startBases, p, Number.MAX_SAFE_INTEGER, true),
          runners: moves,
          ...finalScore(p, scoreAfter(moves)),
          isPitchless: true,
        });
      }

      for (let i = 0; i < pitchEvents.length; i += 1) {
        const pitch = pitchEvents[i];
        const pitchCount = pitch.count ?? {};
        const isFinalPitchOfAtBat =
          i === pitchEvents.length - 1 && about.isComplete === true;
        const attached = movesFor(i);
        const score = scoreAfter(attached);
        const outs =
          isFinalPitchOfAtBat && outsRecordedOnThisPlay > 0
            ? outsRecordedOnThisPlay
            : typeof pitchCount.outs === 'number'
              ? pitchCount.outs
              : typeof about.outs === 'number'
                ? about.outs
                : 0;

        frames.push({
          play: p,
          pitch,
          pitchIdxWithinPlay: i,
          pitchCount,
          pitchDescription:
            pitch.details?.description ??
            pitch.details?.call?.description ??
            p.result?.description,
          pitchIndex: typeof pitch.index === 'number' ? pitch.index : undefined,
          inning,
          half,
          outs,
          atBatIndex:
            typeof about.atBatIndex === 'number' ? about.atBatIndex : undefined,
          playIndex:
            typeof about.playIndex === 'number' ? about.playIndex : undefined,
          isFinalPitchOfAtBat,
          outsRecordedOnThisPlay,
          // On the pitch itself, or — when the challenged pitch ended the
          // at-bat — on the play.
          challenge:
            absChallengeOf(pitch.reviewDetails) ??
            (isFinalPitchOfAtBat ? absChallengeOf(p.reviewDetails) : undefined),
          bases: basesAtPitch(
            startBases,
            p,
            typeof pitch.index === 'number' ? pitch.index : i,
            isFinalPitchOfAtBat,
          ),
          runners: attached,
          ...(isFinalPitchOfAtBat ? finalScore(p, score) : score),
          isPitchless: false,
        });
      }

      // A finished play (pitches or not — an intentional walk has none)
      // sets the bases and the score the next at-bat starts from.
      if (about.isComplete === true) {
        startBases = basesAtPitch(startBases, p, Number.MAX_SAFE_INTEGER, true);
        const runs = moves.filter((m) => m.end === 'score' && !m.isOut).length;
        const end = finalScore(p, {
          awayScore: awayBefore + (half === 'Top' ? runs : 0),
          homeScore: homeBefore + (half === 'Top' ? 0 : runs),
        });
        awayBefore = end.awayScore;
        homeBefore = end.homeScore;
      }
    }

    return frames;
  }

  private mapFrameToLiveUpdate(
    gameId: string,
    feed: MlbLiveFeed,
    frame: PitchFrame,
  ): LiveUpdate {
    const gd = (feed as unknown as { gameData?: any }).gameData ?? {};
    const teams = gd.teams ?? {};
    const homeTeam = teams.home ?? {};
    const awayTeam = teams.away ?? {};

    const liveData = (feed as unknown as { liveData?: any }).liveData ?? {};
    const boxscore = liveData.boxscore ?? {};
    const boxTeams = boxscore.teams ?? {};
    const boxHome = boxTeams.home ?? {};
    const boxAway = boxTeams.away ?? {};
    const linescore = liveData.linescore ?? {};

    const result = frame.play.result ?? {};
    const about = frame.play.about ?? {};
    const countFromPlay = frame.play.count ?? {};
    const pitchCount = frame.pitchCount ?? {};

    const inning = frame.inning;
    const half = frame.half;
    const outs = frame.outs;

    const count = {
      balls: Number(pitchCount.balls ?? countFromPlay.balls ?? 0) || 0,
      strikes: Number(pitchCount.strikes ?? countFromPlay.strikes ?? 0) || 0,
    };

    // As of THIS pitch — not the at-bat's end state for every pitch, and
    // never the game's current runners (buildPitchFrames / basesAtPitch).
    const bases = frame.bases;

    const batterInfo = frame.play.matchup?.batter ?? {};
    const pitcherInfo = frame.play.matchup?.pitcher ?? {};

    const batter = { id: batterInfo.id, name: batterInfo.fullName };
    const pitcher = { id: pitcherInfo.id, name: pitcherInfo.fullName };

    const batterId: string | undefined =
      batterInfo.id != null ? String(batterInfo.id) : undefined;
    const batterName: string | undefined = batterInfo.fullName;
    const pitcherId: string | undefined =
      pitcherInfo.id != null ? String(pitcherInfo.id) : undefined;
    const pitcherName: string | undefined = pitcherInfo.fullName;

    const batterIdNum: number | undefined =
      typeof batterInfo.id === 'number' ? batterInfo.id : undefined;
    const pitcherIdNum: number | undefined =
      typeof pitcherInfo.id === 'number' ? pitcherInfo.id : undefined;

    const readPlayer = (
      team: any,
      playerId: number | undefined,
    ): any | undefined => {
      if (playerId == null) return undefined;
      const players = team?.players ?? {};
      const key = `ID${playerId}`;
      const p = players?.[key];
      return p != null ? p : undefined;
    };

    const batterPlayer =
      readPlayer(boxHome, batterIdNum) ?? readPlayer(boxAway, batterIdNum);
    const pitcherPlayer =
      readPlayer(boxHome, pitcherIdNum) ?? readPlayer(boxAway, pitcherIdNum);

    const batterAvgRaw: unknown =
      batterPlayer?.seasonStats?.batting?.avg ??
      batterPlayer?.seasonStats?.batting?.average ??
      undefined;

    const pitcherEraRaw: unknown =
      pitcherPlayer?.seasonStats?.pitching?.era ??
      pitcherPlayer?.seasonStats?.pitching?.earnedRunAverage ??
      undefined;

    const batterAvg: number | undefined =
      typeof batterAvgRaw === 'string'
        ? Number(batterAvgRaw)
        : typeof batterAvgRaw === 'number'
          ? batterAvgRaw
          : undefined;

    const pitcherEra: number | undefined =
      typeof pitcherEraRaw === 'string'
        ? Number(pitcherEraRaw)
        : typeof pitcherEraRaw === 'number'
          ? pitcherEraRaw
          : undefined;

    // As of this frame (A3) — not the play's final score on every pitch.
    const homeScore: number = frame.homeScore;
    const awayScore: number = frame.awayScore;

    const description: string | undefined =
      frame.pitchDescription ?? result.description ?? result.event;

    const atBatIndex: number | undefined =
      frame.atBatIndex ??
      (typeof about.atBatIndex === 'number' ? about.atBatIndex : undefined);

    const playIndex: number | undefined =
      frame.playIndex ??
      (typeof about.playIndex === 'number' ? about.playIndex : undefined);

    const pitchIndex: number | undefined = frame.pitchIndex;

    const pitchKeyPart: string =
      pitchIndex != null
        ? String(pitchIndex)
        : String(frame.pitchIdxWithinPlay);

    const playKey: string = [
      inning,
      half,
      atBatIndex ?? 'na',
      playIndex ?? 'na',
      pitchKeyPart,
    ].join('-');

    const lsTeams = linescore?.teams ?? {};
    const lsInnings2: any[] = Array.isArray(linescore?.innings)
      ? linescore.innings
      : [];
    const rhe: Linescore = {
      away: {
        runs: Number(lsTeams.away?.runs ?? 0),
        hits: Number(lsTeams.away?.hits ?? 0),
        errors: Number(lsTeams.away?.errors ?? 0),
      },
      home: {
        runs: Number(lsTeams.home?.runs ?? 0),
        hits: Number(lsTeams.home?.hits ?? 0),
        errors: Number(lsTeams.home?.errors ?? 0),
      },
      inningRuns: {
        away: lsInnings2.map((inn: any) =>
          typeof inn?.away?.runs === 'number'
            ? (inn.away.runs as number)
            : null,
        ),
        home: lsInnings2.map((inn: any) =>
          typeof inn?.home?.runs === 'number'
            ? (inn.home.runs as number)
            : null,
        ),
      },
    };

    type PitchEvent = {
      pitchData?: {
        startSpeed?: number;
        pitchType?: string;
        coordinates?: { pX?: number; pZ?: number };
        strikeZoneTop?: number;
        strikeZoneBottom?: number;
      };
      details?: {
        type?: {
          description?: string;
          code?: string;
        };
      };
    };

    const framePitch: PitchEvent | undefined = frame.pitch as unknown as
      | PitchEvent
      | undefined;

    const pitchType: string | undefined =
      framePitch?.details?.type?.description ??
      framePitch?.details?.type?.code ??
      framePitch?.pitchData?.pitchType;

    const pitchTypeCode: string | undefined =
      framePitch?.details?.type?.code ?? undefined;

    const pitchSpeedMph: number | undefined =
      typeof framePitch?.pitchData?.startSpeed === 'number'
        ? framePitch.pitchData.startSpeed
        : undefined;

    const pitchX: number | undefined =
      typeof framePitch?.pitchData?.coordinates?.pX === 'number'
        ? framePitch.pitchData.coordinates.pX
        : undefined;
    const pitchZ: number | undefined =
      typeof framePitch?.pitchData?.coordinates?.pZ === 'number'
        ? framePitch.pitchData.coordinates.pZ
        : undefined;
    const strikeZoneTop: number | undefined =
      typeof framePitch?.pitchData?.strikeZoneTop === 'number'
        ? framePitch.pitchData.strikeZoneTop
        : undefined;
    const strikeZoneBottom: number | undefined =
      typeof framePitch?.pitchData?.strikeZoneBottom === 'number'
        ? framePitch.pitchData.strikeZoneBottom
        : undefined;

    const batterGameStats = batterPlayer?.stats?.batting;
    const batterGameAB: number | undefined =
      typeof batterGameStats?.atBats === 'number'
        ? batterGameStats.atBats
        : undefined;
    const batterGameH: number | undefined =
      typeof batterGameStats?.hits === 'number'
        ? batterGameStats.hits
        : undefined;
    const batterGameR: number | undefined =
      typeof batterGameStats?.runs === 'number'
        ? batterGameStats.runs
        : undefined;
    const batterGameRBI: number | undefined =
      typeof batterGameStats?.rbi === 'number'
        ? batterGameStats.rbi
        : undefined;

    const rawState: string | undefined =
      gd.status?.abstractGameState ?? gd.status?.detailedState;

    const status: 'live' | 'scheduled' | 'final' | undefined = rawState
      ?.toLowerCase()
      .includes('final')
      ? 'final'
      : rawState?.toLowerCase().includes('live') ||
          rawState?.toLowerCase().includes('in progress')
        ? 'live'
        : rawState != null
          ? 'scheduled'
          : undefined;

    const ts: string =
      typeof (frame.pitch as any)?.startTime === 'string'
        ? (frame.pitch as any).startTime
        : typeof (frame.pitch as any)?.endTime === 'string'
          ? (frame.pitch as any).endTime
          : new Date().toISOString();

    // Same gating/derivation as fetchLatest — playResult only means anything
    // on the final pitch of the at-bat, and creditedHit/outs-this-play must
    // be derived from it here too. This was previously hardcoded to 0/0,
    // which silently zeroed every real hit rebuilt via fetchHistory (the
    // per-tick emit path slices straight from this array) — no-hitter
    // trackers reading creditedHit never saw a hit even after one happened.
    const playResult: LiveUpdate['playResult'] = this.mapEventToPlayResult(
      frame.isFinalPitchOfAtBat === true ? (result.event ?? undefined) : undefined,
    );

    const creditedHit: 0 | 1 =
      playResult === 'Single' ||
      playResult === 'Double' ||
      playResult === 'Triple' ||
      playResult === 'HomeRun'
        ? 1
        : 0;

    const pitcherOutsRecordedThisPlay: 0 | 1 | 2 | 3 =
      frame.isFinalPitchOfAtBat === true
        ? (Math.min(3, Math.max(0, frame.outsRecordedOnThisPlay)) as 0 | 1 | 2 | 3)
        : 0;

    return {
      gameId,
      inning,
      half,
      outs,
      count,
      bases,
      batter,
      pitcher,
      batterId,
      batterName,
      pitcherId,
      pitcherName,
      pitcherEra,
      batterAvg,
      playResult,
      creditedHit,
      pitcherOutsRecordedThisPlay,
      homeScore,
      awayScore,
      description,
      playKey,
      snapshot: { linescore, currentPlay: frame.play },
      meta: { gamePk: gameId, ts: Date.now() },
      gameDate: gd.datetime?.officialDate,
      homeAbbr: homeTeam.abbreviation ?? homeTeam.teamName ?? undefined,
      awayAbbr: awayTeam.abbreviation ?? awayTeam.teamName ?? undefined,
      homeTeamId: typeof homeTeam.id === 'number' ? homeTeam.id : undefined,
      awayTeamId: typeof awayTeam.id === 'number' ? awayTeam.id : undefined,
      homeName: homeTeam.name ?? '',
      awayName: awayTeam.name ?? '',
      status,
      startTimeUtc:
        typeof gd.datetime?.dateTime === 'string' ? gd.datetime.dateTime : null,
      isFinalPitchOfAtBat: frame.isFinalPitchOfAtBat,
      challenge: frame.challenge,
      runners: frame.runners,
      scorebookCode:
        frame.isFinalPitchOfAtBat === true
          ? this.computeScorebookCode(frame.play)
          : undefined,
      // F-006: the fielders under an FC, and where the ball went.
      scorebookSub:
        frame.isFinalPitchOfAtBat === true
          ? this.computeScorebookSub(frame.play)
          : undefined,
      spray:
        frame.isFinalPitchOfAtBat === true ? sprayFor(frame.play) : undefined,
      runnerOutBase:
        frame.isFinalPitchOfAtBat === true
          ? (this.findRetiredBaserunner(frame.play.runners)?.movement
              ?.outBase as LiveUpdate['runnerOutBase'])
          : undefined,
      onBaseFirst: frame.play.matchup?.postOnFirst?.fullName,
      onBaseSecond: frame.play.matchup?.postOnSecond?.fullName,
      onBaseThird: frame.play.matchup?.postOnThird?.fullName,
      pitchType,
      pitchTypeCode,
      pitchSpeedMph,
      atBatIndex,
      pitchX,
      pitchZ,
      strikeZoneTop,
      strikeZoneBottom,
      batterGameAB,
      batterGameH,
      batterGameR,
      batterGameRBI,
      linescore: rhe,
    };
  }

  public async fetchHistory(gameId: string): Promise<LiveUpdate[]> {
    return (await this.fetchHistoryWithSubstitutions(gameId)).history;
  }

  /** Pitch history plus the feed's substitution events, from one feed fetch. */
  public async fetchHistoryWithSubstitutions(gameId: string): Promise<{
    history: LiveUpdate[];
    substitutions: SubstitutionWire[];
  }> {
    const [feed, winProbArray] = await Promise.all([
      this.mlb.getLiveFeed(gameId),
      this.fetchWinProb(gameId),
    ]);

    const winProbByAtBat = new Map(winProbArray.map((e) => [e.atBatIndex, e]));

    const liveData = (feed as unknown as { liveData?: any }).liveData ?? {};
    const plays = liveData.plays ?? {};

    const allPlays: readonly MlbPlay[] = Array.isArray(plays.allPlays)
      ? (plays.allPlays as MlbPlay[])
      : [];

    const frames: PitchFrame[] = this.buildPitchFrames(feed, allPlays);

    const history = frames.map((frame) => {
      const wp =
        frame.atBatIndex != null
          ? winProbByAtBat.get(frame.atBatIndex)
          : undefined;
      const base = this.mapFrameToLiveUpdate(gameId, feed, frame);
      return {
        ...base,
        homeTeamWinProbability: wp?.homeTeamWinProbability,
        leverageIndex: wp?.leverageIndex,
      };
    });
    return { history, substitutions: extractSubstitutions(feed) };
  }
}
