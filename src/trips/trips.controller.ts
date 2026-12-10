import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Header,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { TestAuthService } from '../auth/test-auth.service.js';
import { TripsService } from './trips.service.js';

const uuid = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;

@Controller()
export class TripsController {
  constructor(
    private readonly auth: TestAuthService,
    private readonly trips: TripsService,
  ) {}

  @Get('trips')
  @Header('Cache-Control', 'no-store')
  list(@Headers('authorization') authorization: string | undefined) {
    return this.trips.list(this.auth.userIdFor(authorization));
  }

  @Get('trips/:tripId')
  @Header('Cache-Control', 'no-store')
  read(
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @Headers('authorization') authorization: string | undefined,
  ) {
    return this.trips.read(tripId, this.auth.userIdFor(authorization));
  }

  @Post('trips/:tripId/invites')
  @Header('Cache-Control', 'no-store')
  issueInvite(
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @Headers('authorization') authorization: string | undefined,
    @Body() body: unknown,
  ) {
    const userId = this.auth.userIdFor(authorization);
    if (
      typeof body !== 'object' ||
      body === null ||
      Array.isArray(body) ||
      Object.keys(body).some((key) => key !== 'targetMemberId')
    ) {
      throw new BadRequestException('Dữ liệu lời mời không hợp lệ.');
    }
    const target = 'targetMemberId' in body ? body.targetMemberId : undefined;
    if (
      target !== undefined &&
      (typeof target !== 'string' || !uuid.test(target))
    ) {
      throw new BadRequestException('Thành viên được mời không hợp lệ.');
    }
    return this.trips.issueInvite(
      tripId,
      userId,
      typeof target === 'string' ? target.toLowerCase() : undefined,
    );
  }

  @Delete('trips/:tripId/invites/:inviteId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Header('Cache-Control', 'no-store')
  revokeInvite(
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @Param('inviteId', ParseUUIDPipe) inviteId: string,
    @Headers('authorization') authorization: string | undefined,
  ) {
    return this.trips.revokeInvite(
      tripId,
      inviteId,
      this.auth.userIdFor(authorization),
    );
  }

  @Post('invites/accept')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  acceptInvite(
    @Headers('authorization') authorization: string | undefined,
    @Body() body: unknown,
  ) {
    const userId = this.auth.userIdFor(authorization);
    if (
      typeof body !== 'object' ||
      body === null ||
      Array.isArray(body) ||
      Object.keys(body).length !== 1 ||
      !('token' in body) ||
      typeof body.token !== 'string' ||
      body.token.length > 90
    ) {
      throw new BadRequestException('Dữ liệu lời mời không hợp lệ.');
    }
    return this.trips.acceptInvite(body.token, userId);
  }
}
