import {
  BadRequestException,
  Body,
  Controller,
  Post,
  Get,
  Header,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Req,
  SetMetadata,
  UseGuards,
} from '@nestjs/common';
import { DataSource, IsNull } from 'typeorm';
import type { Request } from 'express';
import { CurrentUserId, Public } from '../auth/auth.decorators.js';
import { AuthSession } from '../auth/auth-session.entity.js';
import { PlaceKind, UserRole } from '../database/enums.js';
import { Settlement } from '../expenses/settlement.entity.js';
import { sandbox } from '../expenses/sepay-config.js';
import { FundEntry } from '../funds/fund-entry.entity.js';
import { Destination } from '../places/destination.entity.js';
import { Place } from '../places/place.entity.js';
import { Trip } from '../trips/trip.entity.js';
import { readPayload, requireId } from '../trips/trip-access.js';
import { moneyOrNull } from '../trips/trip-input.js';
import { User } from '../users/user.entity.js';
import { AdminGuard } from './admin.guard.js';
import { AdminAudit, PlaceReport } from './admin.entity.js';
import { page, script } from './page.js';

function label(value: unknown, max = 200) {
  if (typeof value !== 'string' || !value.trim() || value.length > max)
    throw new BadRequestException('Nội dung không hợp lệ.');
  return value.trim();
}
function coordinate(value: unknown, max: number) {
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    Math.abs(value) > max
  )
    throw new BadRequestException('Giá trị ngoài phạm vi.');
  return value;
}
function actor(req: Request) {
  return String(req.res?.locals.actor);
}
@Controller()
export class ReportsController {
  constructor(private readonly db: DataSource) {}
  @Post('places/:id/reports')
  async report(
    @Param('id', ParseUUIDPipe) placeId: string,
    @CurrentUserId() userId: string,
    @Body() body: unknown,
  ) {
    const reason = label(readPayload(body, ['reason']).reason, 500);
    if (!(await this.db.manager.existsBy(Place, { id: placeId })))
      throw new NotFoundException();
    await this.db.manager.insert(PlaceReport, { placeId, userId, reason });
    return { success: true };
  }
  @Public()
  @Get('admin')
  @Header('Content-Type', 'text/html; charset=utf-8')
  @Header(
    'Content-Security-Policy',
    "default-src 'none'; script-src 'self'; connect-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'",
  )
  @Header('Cache-Control', 'no-store')
  home() {
    return page;
  }
  @Public()
  @Get('admin/ui.js')
  @Header('Content-Type', 'application/javascript')
  js() {
    return script;
  }
}

@Public()
@Controller('admin/api')
@UseGuards(AdminGuard)
export class AdminController {
  constructor(private readonly db: DataSource) {}
  @Get()
  @SetMetadata('operator', true)
  @Header('Cache-Control', 'no-store')
  async overview(@Req() req: Request) {
    const m = this.db.manager;
    const [
      places,
      destinations,
      users,
      reports,
      audit,
      trips,
      funds,
      settlements,
    ] = await Promise.all([
      m.find(Place, { order: { name: 'ASC' } }),
      m.find(Destination, {
        select: { id: true, name: true },
        order: { name: 'ASC' },
      }),
      m.find(User, {
        select: { id: true, displayName: true, role: true, disabledAt: true },
        order: { createdAt: 'DESC' },
      }),
      m.find(PlaceReport, {
        where: { resolvedAt: IsNull() },
        order: { createdAt: 'DESC' },
      }),
      m.find(AdminAudit, { order: { createdAt: 'DESC' }, take: 100 }),
      m.count(Trip),
      m.find(FundEntry, {
        select: {
          tripId: true,
          id: true,
          action: true,
          amount: true,
          createdAt: true,
        },
        take: 100,
        order: { createdAt: 'DESC' },
      }),
      m.find(Settlement, {
        select: {
          id: true,
          tripId: true,
          amount: true,
          settledAt: true,
          deletedAt: true,
        },
        withDeleted: true,
        take: 100,
        order: { settledAt: 'DESC' },
      }),
    ]);
    return {
      actor: actor(req),
      places,
      destinations,
      users,
      reports,
      audit,
      trips,
      funds,
      settlements,
      channel: process.env.SMS_PROVIDER ?? 'default',
      sandbox: !!sandbox(),
    };
  }
  @Post('users/:id')
  async user(
    @Req() req: Request,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: unknown,
  ) {
    const { role, disabled } = readPayload(body, ['role', 'disabled']);
    if (
      typeof disabled !== 'boolean' ||
      (role !== UserRole.Admin && role !== UserRole.User)
    )
      throw new BadRequestException();
    return this.db.transaction(async (m) => {
      const user = await m.findOne(User, {
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!user) throw new NotFoundException();
      await m.update(User, id, {
        role,
        disabledAt: disabled ? new Date() : null,
      });
      if (disabled || role !== user.role)
        await m.update(
          AuthSession,
          { userId: id, revokedAt: IsNull() },
          { revokedAt: new Date() },
        );
      await m.insert(AdminAudit, {
        action: 'user',
        actor: actor(req),
        target: id,
        changes: {
          oldRole: user.role,
          oldDisabled: !!user.disabledAt,
          role,
          disabled,
        },
      });
      return { success: true };
    });
  }
  @Post('places')
  @SetMetadata('operator', true)
  async upsert(@Req() req: Request, @Body() body: unknown) {
    const x = readPayload(body, [
      'id',
      'kind',
      'destinationId',
      'name',
      'address',
      'description',
      'sourceUrl',
      'priceMin',
      'priceMax',
      'rating',
      'latitude',
      'longitude',
      'verified',
    ]);
    const sourceUrl = label(x.sourceUrl, 2048);
    if (
      !URL.canParse(sourceUrl) ||
      new URL(sourceUrl).protocol !== 'https:' ||
      new URL(sourceUrl).username ||
      new URL(sourceUrl).password
    )
      throw new BadRequestException('Cần đường dẫn nguồn HTTPS.');
    const kind = x.kind as PlaceKind;
    const destinationId = requireId(x.destinationId);
    const priceMin = moneyOrNull(x.priceMin, 'Giá từ'),
      priceMax = moneyOrNull(x.priceMax, 'Giá đến');
    const rating = x.rating === null ? null : coordinate(x.rating, 5);
    if (
      (rating !== null && rating < 0) ||
      !Object.values(PlaceKind).includes(kind) ||
      (priceMin !== null && priceMax !== null && priceMin > priceMax)
    )
      throw new BadRequestException();
    const values = {
      name: label(x.name),
      destinationId,
      kind,
      address: label(x.address, 300),
      description: x.description ? label(x.description, 2000) : null,
      sourceUrl,
      priceMin,
      priceMax,
      rating,
      latitude: coordinate(x.latitude, 90),
      longitude: coordinate(x.longitude, 180),
      dataVerifiedAt: x.verified === true ? new Date() : null,
    };
    return this.db.transaction(async (m) => {
      if (!(await m.existsBy(Destination, { id: destinationId })))
        throw new BadRequestException('Điểm đến không hợp lệ.');
      const old = x.id
        ? await m.findOne(Place, {
            where: { id: requireId(x.id) },
            lock: { mode: 'pessimistic_write' },
          })
        : null;
      if (x.id && !old) throw new NotFoundException();
      const saved = await m.save(m.create(Place, { ...values, id: old?.id }));
      await m.save(
        m.create(AdminAudit, {
          actor: actor(req),
          action: old ? 'place.update' : 'place.create',
          target: saved.id,
          changes: { before: old, after: values },
        }),
      );
      return { id: saved.id };
    });
  }
  @Post('reports/:id/resolve')
  @SetMetadata('operator', true)
  async resolve(@Req() req: Request, @Param('id', ParseUUIDPipe) id: string) {
    return this.db.transaction(async (m) => {
      if (
        !(
          await m.update(
            PlaceReport,
            { id, resolvedAt: IsNull() },
            { resolvedAt: new Date() },
          )
        ).affected
      )
        throw new NotFoundException();
      await m.insert(AdminAudit, {
        actor: actor(req),
        action: 'report.resolve',
        target: id,
        changes: {},
      });
      return { success: true };
    });
  }
}
