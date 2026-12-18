/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import type { ReactElement } from "react";
import { BrandHeader } from "../components/primitives/BrandHeader";
import { PageTitle } from "../components/primitives/PageTitle";
import { useFollowing } from "../utils/following";
import { PlayoffBracket } from "./home/PlayoffBracket";
import { usePostseason } from "./home/postseason";
import "./PostseasonPage.css";

// The full Postseason bracket on its own page: where Home's compact final
// bracket card links (PROMPT_home_accordion.md §3g). Off-season, Home hides
// its Races slot, so this is the only place the full bracket and its series
// drawer stay reachable.
export default function PostseasonPage(): ReactElement {
  const { data } = usePostseason();
  const following = useFollowing();
  const bracket = data?.active ? data.bracket : null;

  return (
    <>
      <BrandHeader active="home" iqContext="Today across the league" />
      <div className="postseason-page">
        <PageTitle title="Postseason" subtitle={data?.note || undefined} />
        {bracket != null ? (
          <PlayoffBracket bracket={bracket} followedTeams={following.filter((f) => f.kind === "team").map((f) => f.id)} />
        ) : data != null ? (
          <p className="postseason-page__empty">The postseason bracket appears once all twelve spots are clinched.</p>
        ) : null}
      </div>
    </>
  );
}
