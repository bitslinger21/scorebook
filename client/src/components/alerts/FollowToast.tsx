/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import type { ReactElement } from "react";
import { TEAMS } from "../../utils/teams";
import { TeamDot } from "../primitives/TeamDot";
import { AlertX } from "./AlertParts";
import { FollowFace } from "./FollowParts";
import { followWhen, type FollowAlert } from "./followAlerts";

// The pop-up for a big follow move (ToastFollow, PROMPT_follow_alerts.md §2):
// the shipped pop-up's frame, countdown and landing, with the move itself as
// the picture (from logo → to logo).
export function FollowToast({
  a,
  life,
  leaving,
  onHover,
  onClose,
  onAct,
}: {
  a: FollowAlert;
  life: number;
  leaving: boolean;
  onHover: (on: boolean) => void;
  onClose: () => void;
  onAct: () => void;
}): ReactElement | null {
  if (a.pop == null) return null;
  const from = a.pop.from != null ? TEAMS[a.pop.from] : undefined;
  const to = a.pop.to != null ? TEAMS[a.pop.to] : undefined;
  return (
    <div
      role="status"
      className={`al-toast${leaving ? " al-toast--leaving" : ""}`}
      onMouseEnter={() => onHover(true)}
      onMouseLeave={() => onHover(false)}
    >
      <div className="al-toast__head">
        <span className="al-eyebrow al-eyebrow--accent">Your follows · {a.pill.label}</span>
        <span className="al-toast__when num">{followWhen(a).replace(/^Today · /, "")}</span>
        <span className="al-toast__x">
          <AlertX onClick={onClose} />
        </span>
      </div>
      <div className="al-toast__body">
        <FollowFace who={a.who} size={52} />
        <div className="al-toast__main">
          <div className="al-toast__title">{a.pop.title}</div>
          {(from != null || to != null) && (
            <div className="al-fmove">
              {from != null && <TeamDot team={from} size={26} />}
              {from != null && to != null && <span className="al-fmove__arrow num">→</span>}
              {to != null && <TeamDot team={to} size={26} />}
            </div>
          )}
          <div className="al-toast__sub">{a.pop.sub}</div>
        </div>
      </div>
      <div className="al-toast__actions">
        <button type="button" className="al-toast__go" onClick={onAct}>
          See the move →
        </button>
        <button type="button" className="al-toast__later" onClick={onClose}>
          Later
        </button>
      </div>
      <div className="al-toast__life">
        <div className="al-toast__life-fill" style={{ width: `${Math.max(0, life) * 100}%` }} />
      </div>
    </div>
  );
}
