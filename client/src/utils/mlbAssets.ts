/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

// Switches for the MLB-owned images the browser loads directly from MLB's CDN:
// player photos (img.mlbstatic.com) and team logos (www.mlbstatic.com).
// Stats data is unaffected — that comes from the API.
//
// Both default ON. Set either to "off" at build time to stop loading it
// (Vite bakes these in, so changing one means a rebuild):
//
//   VITE_MLB_PLAYER_PHOTOS=off   → initials / empty thumbnail / club logo
//   VITE_MLB_TEAM_LOGOS=off      → letter-marks
//
// They're separate because the rights are: photos are MLBAM copyright plus
// player likeness (MLBPA); logos are club/MLB trademarks.

function enabled(value: string | undefined): boolean {
  return value?.trim().toLowerCase() !== 'off';
}

export const MLB_PLAYER_PHOTOS: boolean = enabled(import.meta.env.VITE_MLB_PLAYER_PHOTOS);
export const MLB_TEAM_LOGOS: boolean = enabled(import.meta.env.VITE_MLB_TEAM_LOGOS);

// Every team-logo URL passes through here before it reaches an <img>: null when
// logos are off (or there's no URL), so each caller's letter-mark fallback shows.
export function teamLogo(url: unknown): string | null {
  return MLB_TEAM_LOGOS && typeof url === 'string' && url.length > 0 ? url : null;
}

export function teamLogoById(teamId: number | null | undefined): string | null {
  return teamId != null ? teamLogo(`https://www.mlbstatic.com/team-logos/${teamId}.svg`) : null;
}
