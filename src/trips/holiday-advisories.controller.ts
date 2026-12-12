import {
  Controller,
  Get,
  Header,
  Headers,
  NotFoundException,
  Param,
  ParseUUIDPipe,
} from '@nestjs/common';
import { DataSource, LessThanOrEqual, MoreThanOrEqual } from 'typeorm';
import { TestAuthService } from '../auth/test-auth.service.js';
import { HolidayPeriod } from '../places/holiday-period.entity.js';
import { memberFor } from './trip-access.js';
import { Trip } from './trip.entity.js';

function sourceUrl(raw: string | null): string | null {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    return ['https:', 'http:'].includes(url.protocol) &&
      !url.username &&
      !url.password
      ? url.href
      : null;
  } catch {
    return null;
  }
}

@Controller('trips/:tripId/holiday-advisories')
export class HolidayAdvisoriesController {
  constructor(
    private readonly auth: TestAuthService,
    private readonly database: DataSource,
  ) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  async read(
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @Headers('authorization') authorization: string | undefined,
  ) {
    const userId = this.auth.userIdFor(authorization);
    const manager = this.database.manager;
    await memberFor(manager, tripId, userId);
    const trip = await manager.findOneBy(Trip, { id: tripId });
    if (!trip) throw new NotFoundException('Không tìm thấy chuyến đi.');
    if (!trip.startDate) return { hasStartDate: false, periods: [] };

    const lastDay = new Date(`${trip.startDate}T00:00:00Z`);
    lastDay.setUTCDate(lastDay.getUTCDate() + trip.daysCount - 1);
    const periods = await manager.find(HolidayPeriod, {
      where: {
        startsOn: LessThanOrEqual(lastDay.toISOString().slice(0, 10)),
        endsOn: MoreThanOrEqual(trip.startDate),
      },
      order: { startsOn: 'ASC', name: 'ASC', id: 'ASC' },
    });
    return {
      hasStartDate: true,
      periods: periods.map((period) => {
        const url = sourceUrl(period.sourceUrl);
        return {
          id: period.id,
          name: period.name,
          startsOn: period.startsOn,
          endsOn: period.endsOn,
          surchargePercentMin: url ? period.surchargePercentMin : null,
          surchargePercentMax: url ? period.surchargePercentMax : null,
          note: url ? period.note : null,
          sourceUrl: url,
        };
      }),
    };
  }
}
