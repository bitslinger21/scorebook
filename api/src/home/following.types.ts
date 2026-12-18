/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

export type FollowState = 'live' | 'final' | 'scheduled' | 'idle';

// One layer of a Following card (PROMPT_video_clips.md §3a): a label plus two
// content lines, rendered at a fixed height so cycling never moves the rail.
export interface FollowFace {
  label: 'TODAY' | 'SEASON' | 'NEXT GAME';
  lines: [string, string];
}

export interface FollowRow {
  kind: 'team' | 'player';
  id: string; // team abbr, or player mlbId as a string
  name: string;
  teamAbbr: string | null; // the entity's own team, for the logo/dot
  // `state` decides the card's live leading edge; the state itself is told by
  // the TODAY layer. Order: TODAY, SEASON, then NEXT GAME when there's a game
  // today. The client inserts today's video layers right after TODAY.
  state: FollowState;
  faces: FollowFace[];
  gameId: string | null;
  // Today's game's two clubs, away first — so a clip's score can be written
  // in full ("NYY 7 – 2 TOR") on the card.
  game: { awayAbbr: string; homeAbbr: string } | null;
  mlbId: number | null;
}
