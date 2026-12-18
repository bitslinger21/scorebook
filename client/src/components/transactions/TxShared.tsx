/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import type { ReactElement, ReactNode } from "react";
import type { TransactionDto } from "@bitslinger21/scorebook-client";
import { monDay } from "./txPaging";
import "./TxShared.css";

// Components shared by Home's Transactions section and the team page's
// Transactions tab: MLB's sentence with its emphasis, and the lockout notice.

/**
 * MLB's sentence verbatim, with the FIRST occurrence of `emphasis` in bold
 * (case-sensitive); no match → plain. Never rewritten or added to.
 */
export function TxSentence({ r, className }: { r: TransactionDto; className?: string }): ReactNode {
  const s = r.description;
  const e = r.emphasis;
  const i = e != null && e !== "" ? s.indexOf(e) : -1;
  if (e == null || i < 0) return <>{s}</>;
  return (
    <>
      {s.slice(0, i)}
      <b className={className}>{e}</b>
      {s.slice(i + e.length)}
    </>
  );
}

/** The lockout notice: first thing above the list while moves are frozen. Neutral wording only. */
export function TxFrozen({ since }: { since: string }): ReactElement {
  return (
    <div className="tx__frozen" role="status">
      <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true" className="tx__lock">
        <rect x="4.5" y="10.5" width="15" height="10" rx="2" fill="none" stroke="var(--color-text)" strokeWidth="1.8" />
        <path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" fill="none" stroke="var(--color-text)" strokeWidth="1.8" />
      </svg>
      <div>
        <div className="tx__frozen-title">Major-league transactions are frozen</div>
        <div className="tx__frozen-body">
          Owners locked out the players on <b>{monDay(since)}</b> after the labor agreement expired. No trades, free-agent
          signings or 40-man roster moves until a new agreement is reached. The moves below were made before the lockout.
        </div>
      </div>
    </div>
  );
}
