/*
 * Copyright (c) 2025-2027 Pete DeLine. All rights reserved.
 *
 * This file is part of Scorebook, proprietary software
 * owned by Pete DeLine.
 */

import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Headers,
  NotFoundException,
  Param,
  Put,
} from '@nestjs/common';
import {
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { LeagueStatusService } from './league-status.service';
import {
  LeagueStatusDto,
  UpdateLockoutDto,
  UpsertCalendarEntryDto,
} from './dtos/league-status.dto';
import { assertAdmin } from './offseason.controller';

const CALENDAR_ID = /^[a-z0-9][a-z0-9-]{0,63}$/;

@ApiTags('League')
@Controller('league')
export class LeagueController {
  constructor(private readonly status: LeagueStatusService) {}

  @Get('status')
  @ApiOperation({
    summary:
      'Season phase, key dates, trade-deadline window, lockout flag and league calendar (cached 5 min). Changes also arrive as the `league:status` socket event on /realtime.',
  })
  @ApiOkResponse({ type: LeagueStatusDto })
  getStatus(): Promise<LeagueStatusDto> {
    return this.status.getStatus();
  }

  @Put('lockout')
  @ApiOperation({
    summary:
      'Admin: set the lockout flag. Requires the x-admin-key header to match ADMIN_KEY; disabled when ADMIN_KEY is unset.',
  })
  @ApiHeader({ name: 'x-admin-key', required: true })
  @ApiOkResponse({ type: LeagueStatusDto })
  async setLockout(
    @Headers('x-admin-key') key: string | undefined,
    @Body() body: UpdateLockoutDto,
  ): Promise<LeagueStatusDto> {
    const admin = process.env.ADMIN_KEY;
    if (admin == null || admin === '' || key !== admin) {
      throw new ForbiddenException();
    }
    return this.status.setLockout({
      active: body.active,
      since: body.since ?? null,
      endedAt: body.endedAt ?? null,
    });
  }

  @Put('calendar/:id')
  @ApiOperation({
    summary:
      "Admin: add or replace a league calendar entry (Home's Key dates; PROMPT_api_offseason.md §6). An id the league already builds (e.g. non-tender-2026) is overridden. Requires x-admin-key.",
  })
  @ApiHeader({ name: 'x-admin-key', required: true })
  @ApiOkResponse({ type: LeagueStatusDto })
  upsertCalendarEntry(
    @Headers('x-admin-key') key: string | undefined,
    @Param('id') id: string,
    @Body() body: UpsertCalendarEntryDto,
  ): Promise<LeagueStatusDto> {
    assertAdmin(key);
    if (!CALENDAR_ID.test(id)) {
      throw new BadRequestException('id: lowercase letters, digits and dashes');
    }
    return this.status.upsertCalendarEntry(id, body);
  }

  @Delete('calendar/:id')
  @ApiOperation({
    summary:
      'Admin: remove a stored calendar entry (a built-in entry it overrode comes back). Requires x-admin-key.',
  })
  @ApiHeader({ name: 'x-admin-key', required: true })
  @ApiOkResponse({ type: LeagueStatusDto })
  async deleteCalendarEntry(
    @Headers('x-admin-key') key: string | undefined,
    @Param('id') id: string,
  ): Promise<LeagueStatusDto> {
    assertAdmin(key);
    const s = await this.status.deleteCalendarEntry(id);
    if (s == null)
      throw new NotFoundException(`No stored calendar entry ${id}`);
    return s;
  }
}
