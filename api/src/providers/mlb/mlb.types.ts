/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

export type MlbLiveFeed = {
  gameData?: {
    datetime?: {
      dateTime?: string; // ISO, e.g. "2025-11-30T18:10:00Z"
    };
    teams?: {
      home?: {
        abbreviation?: string; // "HOU"
        teamName?: string; // "Houston"
        name?: string; // "Houston Astros"
      };
      away?: {
        abbreviation?: string; // "TOR"
        teamName?: string; // "Toronto"
        name?: string; // "Toronto Blue Jays"
      };
    };
  };
  liveData?: {
    linescore?: {
      currentInning?: number;
      isTopInning?: boolean;
      outs?: number;
      balls?: number;
      strikes?: number;
      offense?: {
        first?: unknown;
        second?: unknown;
        third?: unknown;
      };

      // Score fields (MLB uses different formats depending on endpoint)
      teams?: {
        home?: { runs?: number };
        away?: { runs?: number };
      };

      // Older format fallback
      home?: { runs?: number };
      away?: { runs?: number };
    };

    plays?: {
      currentPlay?: {
        count?: {
          balls?: number;
          strikes?: number;
        };
        matchup?: {
          batter?: { id?: number; fullName?: string };
          pitcher?: { id?: number; fullName?: string };
        };
        result?: {
          description?: string;
          event?: string;
          homeScore?: number;
          awayScore?: number;
        };
        about?: {
          halfInning?: string; // "top" | "bottom" | others
          inning?: number;
          outs?: number;
          isComplete?: boolean;
          atBatIndex?: number;
        };
      };

      // Full play list – used for "replay" mode
      allPlays?: Array<{
        count?: {
          balls?: number;
          strikes?: number;
        };
        matchup?: {
          batter?: { id?: number; fullName?: string };
          pitcher?: { id?: number; fullName?: string };
        };
        result?: {
          description?: string;
          event?: string;
          homeScore?: number;
          awayScore?: number;
        };
        about?: {
          halfInning?: string; // "top" | "bottom" | others
          inning?: number;
          outs?: number;
          isComplete?: boolean;
          atBatIndex?: number;
        };
      }>;
    };
  };
};
