/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import { ApiProperty } from '@nestjs/swagger';

export class PlayerDto {
  @ApiProperty({ example: '660271' })
  mlbId: string;

  @ApiProperty({ example: 'Mookie Betts' })
  fullName: string;

  @ApiProperty({ type: String, example: 'RF', required: false, nullable: true })
  primaryPositionAbbr: string | null;

  @ApiProperty({ type: String, example: 'Right', required: false, nullable: true })
  batSide: string | null;

  @ApiProperty({ type: String, example: 'Right', required: false, nullable: true })
  pitchHand: string | null;

  @ApiProperty({ type: String,
    example: 'Los Angeles Dodgers',
    required: false,
    nullable: true,
  })
  currentTeamName: string | null;
}
