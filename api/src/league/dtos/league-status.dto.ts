import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean, IsOptional, Matches, ValidateIf } from 'class-validator';

export const LEAGUE_PHASES = [
  'preseason',
  'regular',
  'postseason',
  'offseason',
] as const;
export type LeaguePhase = (typeof LEAGUE_PHASES)[number];

export class LeagueDatesDto {
  @ApiProperty({ type: String, nullable: true, example: '2026-03-25' })
  openingDay: string | null = null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'ISO datetime with time zone',
    example: '2026-08-03T18:00:00-04:00',
  })
  tradeDeadline: string | null = null;

  @ApiProperty({ type: String, nullable: true, example: '2026-09-28' })
  postseasonStart: string | null = null;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'null until the World Series ends',
    example: '2026-10-28',
  })
  worldSeriesEnd: string | null = null;

  @ApiProperty({
    type: String,
    nullable: true,
    description:
      "The end of the most recent World Series already played: this season's once it's over, else last season's (so it carries through the preseason, when worldSeriesEnd is still null). The off-season began the day after.",
    example: '2026-10-28',
  })
  lastWorldSeriesEnd: string | null = null;
}

export class LockoutDto {
  @ApiProperty() active: boolean = false;
  @ApiProperty({ type: String, nullable: true, example: '2026-12-02' })
  since: string | null = null;
  @ApiProperty({ type: String, nullable: true })
  endedAt: string | null = null;
}

export class LeagueCalendarEventDto {
  @ApiProperty({ example: '2026-11-20' }) date: string = '';
  @ApiProperty({ example: 'Non-tender deadline · Nov 20' }) label: string = '';
}

export class LeagueStatusDto {
  @ApiProperty({ example: 2026 }) season: number = 0;

  @ApiProperty({ enum: LEAGUE_PHASES, enumName: 'LeaguePhase' })
  phase: LeaguePhase = 'offseason';

  @ApiProperty({ type: LeagueDatesDto }) dates: LeagueDatesDto =
    new LeagueDatesDto();

  @ApiProperty({
    description: 'true from 14 days before to 3 days after tradeDeadline',
  })
  tradeDeadlineWindow: boolean = false;

  @ApiProperty({ type: LockoutDto }) lockout: LockoutDto = new LockoutDto();

  @ApiProperty({ type: [LeagueCalendarEventDto] })
  calendar: LeagueCalendarEventDto[] = [];
}

const YMD = /^\d{4}-\d{2}-\d{2}$/;

/** PUT /league/lockout body. */
export class UpdateLockoutDto {
  @ApiProperty() @IsBoolean() active!: boolean;

  @ApiProperty({ type: String, nullable: true, required: false })
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @Matches(YMD)
  since?: string | null;

  @ApiProperty({ type: String, nullable: true, required: false })
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @Matches(YMD)
  endedAt?: string | null;
}
