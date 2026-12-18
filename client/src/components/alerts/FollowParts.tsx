/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import type { KeyboardEvent, ReactElement } from "react";
import { TEAMS } from "../../utils/teams";
import { Headshot } from "../primitives/Headshot";
import { TeamDot } from "../primitives/TeamDot";
import { AlertX } from "./AlertParts";
import { followWhen, type FollowAlert, type FollowPill, type FollowWho } from "./followAlerts";

// Follow-alert pieces (FaFace, FaPill and the tray row of TrayCF in
// holistic/alerts.jsx).

export function FollowFace({ who, size = 30 }: { who: FollowWho; size?: number }): ReactElement {
  if (who.kind === "club") {
    const t = TEAMS[who.abbr];
    return (
      <span className="al-fface" style={{ width: size, height: size }}>
        {t != null && <TeamDot team={t} size={size - 4} />}
      </span>
    );
  }
  const initials = who.name
    .split(" ")
    .map((w) => w[0])
    .join("")
    .slice(0, 2);
  const color = who.teamAbbr != null ? (TEAMS[who.teamAbbr]?.primary ?? "#888") : "#888";
  return <Headshot mlbId={who.mlbId} initials={initials} teamColor={color} size={size} ratio={size >= 52 ? 1.2 : 1.25} />;
}

export function FollowPillTag({ p }: { p: FollowPill }): ReactElement {
  return <span className={`al-fpill al-fpill--${p.kind}`}>{p.label}</span>;
}

export function FollowRow({
  a,
  onGo,
  onRemove,
}: {
  a: FollowAlert;
  onGo: (a: FollowAlert) => void;
  onRemove: (a: FollowAlert) => void;
}): ReactElement {
  const name = a.who.kind === "club" ? a.who.name : a.names.join(", ");
  const onKey = (e: KeyboardEvent): void => {
    if (e.target !== e.currentTarget) return;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onGo(a);
    }
  };
  return (
    <div className="al-frow" role="link" tabIndex={0} onClick={() => onGo(a)} onKeyDown={onKey}>
      <FollowFace who={a.who} />
      <div className="al-frow__main">
        <div className="al-frow__top">
          {!a.read && <span className="al-frow__dot" aria-label="New" />}
          <b className="al-frow__name">{name}</b>
          <FollowPillTag p={a.pill} />
        </div>
        <div className="al-frow__line">{a.line}</div>
      </div>
      <div className="al-frow__right">
        <div className="al-frow__when num">{followWhen(a)}</div>
        <span className="al-link">{a.link.label}</span>
      </div>
      <span className="al-frow__x" onClick={(e) => e.stopPropagation()}>
        <AlertX onClick={() => onRemove(a)} />
      </span>
    </div>
  );
}
