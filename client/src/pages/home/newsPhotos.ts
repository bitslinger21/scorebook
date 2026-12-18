/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import type { TeamInfo } from "../../utils/teams";
import type { StoryPhoto } from "./NewsDeck";

// Which photo each In the news card shows (PROMPT_home_accordion.md §4a, rev 4):
// every action shot is of a player who is in the news. Nothing random, fixed
// or decorative.

export interface NewsStory {
  id: string;
  /** The player the story is about (the first one its title or dek names); null for team/league stories. */
  player: { mlbId: number; name: string } | null;
  /** The news source's own lead photo, when the feed supplies one. */
  sourcePhoto: { src: string; credit: string } | null;
  /** The club, for a team story's logo fallback. */
  team?: TeamInfo;
}

export interface PickedPhoto {
  photo: StoryPhoto;
  alt: string;
  /** Shown in the footer after the age: "· Photo: {credit}". */
  credit: string | null;
}

const NONE: PickedPhoto = { photo: null, alt: "", credit: null };

/**
 * Today's games → the top story's player's action shot. If the top story has
 * no player, the next story that has one; if none do, a plain panel.
 */
export function todayGamesPhoto(stories: readonly NewsStory[]): PickedPhoto {
  const player = stories.find((s) => s.player != null)?.player;
  return player != null ? { photo: { mlbId: player.mlbId }, alt: `${player.name} in action`, credit: null } : NONE;
}

/**
 * A story's own card. `isTop` = it directly follows Today's games (in-season,
 * first story), which already shows this player's action shot, so it uses the
 * source photo or the player's headshot instead: the same picture never
 * appears on two cards in a row.
 */
export function storyPhoto(story: NewsStory, isTop: boolean): PickedPhoto {
  if (story.sourcePhoto != null) {
    return { photo: { src: story.sourcePhoto.src }, alt: story.player?.name ?? "", credit: story.sourcePhoto.credit };
  }
  if (story.player != null) {
    return isTop
      ? { photo: { mlbId: story.player.mlbId, kind: "headshot", team: story.team }, alt: story.player.name, credit: null }
      : { photo: { mlbId: story.player.mlbId, team: story.team }, alt: `${story.player.name} in action`, credit: null };
  }
  return story.team != null ? { photo: { team: story.team }, alt: "", credit: null } : NONE;
}
