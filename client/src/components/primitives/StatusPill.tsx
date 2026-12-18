/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import type { ReactElement } from "react";
import "./StatusPill.css";

// One pill wherever a player's (or a club's) availability shows
// (PROMPT_unavailable.md §1): gold for the injured lists and day-to-day,
// navy for the away lists, dashed for a player sent to the minors.

export type StatusTone = "il" | "away" | "minors";

export interface StatusPillModel {
  tone: StatusTone;
  label: string;
  detail?: string | null;
  title?: string | null;
}

export function StatusPill({ s, size = "md" }: { s: StatusPillModel; size?: "md" | "sm" }): ReactElement {
  return (
    <span className={`status-pill status-pill--${s.tone} status-pill--${size}`} title={s.title ?? undefined}>
      {s.label}
      {s.detail != null && s.detail !== "" && <span className="status-pill__detail">· {s.detail}</span>}
    </span>
  );
}
