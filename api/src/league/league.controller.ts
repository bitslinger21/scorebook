import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Headers,
  Put,
} from '@nestjs/common';
import {
  ApiHeader,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { LeagueStatusService } from './league-status.service';
import { LeagueStatusDto, UpdateLockoutDto } from './dtos/league-status.dto';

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
}
