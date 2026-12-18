/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import type { ReactElement } from "react";
import { RouteTabs } from "../../components/primitives/RouteTabs";
import { TEAMS } from "../../utils/teams";
import { useCamp } from "./camp";

export type TeamTab = "overview" | "schedule" | "transactions" | "spring";

/**
 * The team page's tabs: Overview · Schedule · Transactions · Spring. Spring
 * shows only while the club's camp exists (January to Opening Day;
 * PROMPT_team_spring.md §1).
 */
export function TeamTabs({ abbr, active }: { abbr: string; active: TeamTab }): ReactElement {
  const camp = useCamp(TEAMS[abbr]?.id ?? null);
  const items: { key: TeamTab; label: string; to: string }[] = [
    { key: "overview", label: "Overview", to: `/team/${abbr}` },
    { key: "schedule", label: "Schedule", to: `/team/${abbr}/schedule` },
    { key: "transactions", label: "Transactions", to: `/team/${abbr}/transactions` },
  ];
  if (camp.status === "ok" || active === "spring") {
    items.push({ key: "spring", label: "Spring", to: `/team/${abbr}/spring` });
  }
  return <RouteTabs items={items} activeIndex={items.findIndex((i) => i.key === active)} />;
}
