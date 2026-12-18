/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import { ApiProperty } from '@nestjs/swagger';

/** MLB's roster counts for one club; nothing decided by season here. */
export class TeamRosterCountsDto {
  @ApiProperty({
    type: Number,
    nullable: true,
    description:
      "Players on MLB's active roster. null when MLB has no separate active roster: its active list is the 40-man roster itself (World Series → spring), never 40 standing in for 26.",
    example: 26,
  })
  active: number | null = null;

  @ApiProperty({
    description:
      "Players on MLB's 40-man roster, not counting the 60-day injured list (MLB lists them there, but they don't take a 40-man spot).",
    example: 39,
  })
  fortyMan: number = 0;
}
