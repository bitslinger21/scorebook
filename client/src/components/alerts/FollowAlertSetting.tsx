/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import type { ReactElement } from "react";
import type { FollowSetting } from "./followAlerts";
import { followAlertStore, useFollowAlertState } from "./followAlertStore";
import "./Alerts.css";

// Following → Manage: Alerts for your follows (PROMPT_follow_alerts.md §6).
// Stored on the device with the follows.
const OPTIONS: readonly [FollowSetting, string, string][] = [
  ["all", "All moves", "Trades, signings, call-ups, send-downs, injured list and other lists."],
  ["deals", "Trades & signings", "Only when someone you follow is traded or signs, or a club you follow makes a trade or signing."],
  ["off", "Off", "No alerts for your follows. Live stories still arrive."],
];

export function FollowAlertSetting(): ReactElement {
  const { setting } = useFollowAlertState();
  return (
    <div className="fa-setting">
      <div className="fa-setting__title">Alerts for your follows</div>
      <div role="radiogroup" aria-label="Alerts for your follows">
        {OPTIONS.map(([v, l, d]) => (
          <label key={v} className="fa-opt">
            <input
              type="radio"
              name="fa-setting"
              value={v}
              checked={setting === v}
              onChange={() => followAlertStore.setSetting(v)}
            />
            <span className="fa-dot" />
            <span>
              <span className="fa-opt__l">{l}</span>
              <span className="fa-opt__d">{d}</span>
            </span>
          </label>
        ))}
      </div>
    </div>
  );
}
