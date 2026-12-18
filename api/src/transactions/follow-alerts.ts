/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import { LEGACY_TX_TYPES } from './transactions.types';

// Which stored moves the follow-alert events carry (PROMPT_api_follow_alerts.md
// §1). Follows live on each device, so the server broadcasts and the device
// decides what to show.

/** The fields the rules read (a stored row or a freshly classified one). */
export type AlertRow = {
  type: string | null;
  mlbRelevant: boolean;
  awayList: string | null;
  toLevel: string | null;
  personId: number;
  moveDate: string;
  id: string;
};

export const MAX_BATCH = 200;
export const SINCE_MAX_DAYS = 7;

/**
 * Every major-league-relevant move the feeds' types cover (the league
 * feed's filter) plus injury moves, which the feed leaves out — and the
 * away-list moves (paternity / bereavement / restricted) at the major-league
 * level, which are stored untyped. Elected free agency, releases and
 * non-tenders are `roster` moves, so they're in.
 */
export function isAlertable(r: AlertRow): boolean {
  if (r.type != null) {
    return (
      (LEGACY_TX_TYPES as readonly string[]).includes(r.type) && r.mlbRelevant
    );
  }
  return r.awayList != null && r.toLevel === 'MLB';
}

/** Newest first, like the feeds. */
export function newestFirst<T extends AlertRow>(rows: readonly T[]): T[] {
  return [...rows].sort(
    (a, b) => b.moveDate.localeCompare(a.moveDate) || b.id.localeCompare(a.id),
  );
}

/** Split into events of at most `size` items. */
export function batches<T>(items: readonly T[], size = MAX_BATCH): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size)
    out.push(items.slice(i, i + size));
  return out;
}

/**
 * Players whose availability may have changed: on or off an injured list or
 * an away list, sent down or called up (options, outrights, recalls,
 * selections).
 */
export function statusPeople(rows: readonly AlertRow[]): number[] {
  const ids = new Set<number>();
  for (const r of rows) {
    if (!isAlertable(r)) continue;
    if (r.type === 'injury' || r.type === 'updown' || r.awayList != null) {
      ids.add(r.personId);
    }
  }
  return [...ids];
}
