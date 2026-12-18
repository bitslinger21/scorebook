/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

const REPLAY_DELAY_STORAGE_KEY = "br-replay-delay-ms";
const DEFAULT_REPLAY_DELAY_MS = 0;

export function getReplayDelayMs(): number {
  try {
    const raw = window.localStorage.getItem(REPLAY_DELAY_STORAGE_KEY);
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed > 50) return parsed;
  } catch {
    // ignore
  }

  return DEFAULT_REPLAY_DELAY_MS;
}
