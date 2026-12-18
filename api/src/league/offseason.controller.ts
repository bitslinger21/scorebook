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
  Param,
  Post,
  Put,
  UnauthorizedException,
} from '@nestjs/common';
import {
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { OffseasonService } from './offseason.service';
import {
  AddLaborUpdateDto,
  HallOfFameDto,
  OFFSEASON_AWARDS,
  OffseasonAward,
  OffseasonDto,
  SetDateDto,
  SetUnanimousDto,
} from './dtos/offseason.dto';

/**
 * The `x-admin-key` check (§3): 401 without a key, 403 with a wrong one or
 * while ADMIN_KEY is unset.
 */
export function assertAdmin(key: string | undefined): void {
  if (key == null || key === '') throw new UnauthorizedException();
  const admin = process.env.ADMIN_KEY;
  if (admin == null || admin === '' || key !== admin) {
    throw new ForbiddenException();
  }
}

const ADMIN_HEADER = { name: 'x-admin-key', required: true } as const;

@ApiTags('League')
@Controller('league/offseason')
export class OffseasonController {
  constructor(private readonly svc: OffseasonService) {}

  @Get()
  @ApiOperation({
    summary:
      "Home's Off-season section: the season's award winners and spring dates (MLB), the Hall of Fame vote and labor updates (editorial). Cached 15 min.",
  })
  @ApiOkResponse({ type: OffseasonDto })
  get(): Promise<OffseasonDto> {
    return this.svc.get();
  }

  @Put('hall-of-fame')
  @ApiOperation({ summary: 'Admin: replace the Hall of Fame record.' })
  @ApiHeader(ADMIN_HEADER)
  @ApiOkResponse({ type: OffseasonDto })
  setHallOfFame(
    @Headers('x-admin-key') key: string | undefined,
    @Body() body: HallOfFameDto,
  ): Promise<OffseasonDto> {
    assertAdmin(key);
    return this.svc.setHallOfFame(body);
  }

  @Delete('hall-of-fame')
  @ApiOperation({ summary: 'Admin: clear the Hall of Fame record.' })
  @ApiHeader(ADMIN_HEADER)
  @ApiOkResponse({ type: OffseasonDto })
  clearHallOfFame(
    @Headers('x-admin-key') key: string | undefined,
  ): Promise<OffseasonDto> {
    assertAdmin(key);
    return this.svc.clearHallOfFame();
  }

  @Post('labor-updates')
  @ApiOperation({ summary: 'Admin: add a labor update (text ≤ 140 chars).' })
  @ApiHeader(ADMIN_HEADER)
  @ApiOkResponse({ type: OffseasonDto })
  addLaborUpdate(
    @Headers('x-admin-key') key: string | undefined,
    @Body() body: AddLaborUpdateDto,
  ): Promise<OffseasonDto> {
    assertAdmin(key);
    return this.svc.addLaborUpdate(body);
  }

  @Delete('labor-updates/:id')
  @ApiOperation({ summary: 'Admin: remove a labor update.' })
  @ApiHeader(ADMIN_HEADER)
  @ApiOkResponse({ type: OffseasonDto })
  deleteLaborUpdate(
    @Headers('x-admin-key') key: string | undefined,
    @Param('id') id: string,
  ): Promise<OffseasonDto> {
    assertAdmin(key);
    return this.svc.deleteLaborUpdate(id);
  }

  @Put('pitchers-catchers')
  @ApiOperation({
    summary:
      'Admin: set the approximate league-wide pitchers & catchers report date.',
  })
  @ApiHeader(ADMIN_HEADER)
  @ApiOkResponse({ type: OffseasonDto })
  setPitchersCatchers(
    @Headers('x-admin-key') key: string | undefined,
    @Body() body: SetDateDto,
  ): Promise<OffseasonDto> {
    assertAdmin(key);
    return this.svc.setPitchersCatchers(body.date);
  }

  @Delete('pitchers-catchers')
  @ApiOperation({ summary: 'Admin: clear the pitchers & catchers date.' })
  @ApiHeader(ADMIN_HEADER)
  @ApiOkResponse({ type: OffseasonDto })
  clearPitchersCatchers(
    @Headers('x-admin-key') key: string | undefined,
  ): Promise<OffseasonDto> {
    assertAdmin(key);
    return this.svc.setPitchersCatchers(null);
  }

  @Put('awards/:award/unanimous')
  @ApiOperation({
    summary:
      "Admin: set an award's unanimous flag (MLB's API has no vote totals).",
  })
  @ApiHeader(ADMIN_HEADER)
  @ApiOkResponse({ type: OffseasonDto })
  setUnanimous(
    @Headers('x-admin-key') key: string | undefined,
    @Param('award') award: string,
    @Body() body: SetUnanimousDto,
  ): Promise<OffseasonDto> {
    assertAdmin(key);
    if (!(OFFSEASON_AWARDS as readonly string[]).includes(award)) {
      throw new BadRequestException(
        `award must be one of ${OFFSEASON_AWARDS.join(', ')}`,
      );
    }
    return this.svc.setUnanimous(award as OffseasonAward, body.value);
  }
}
