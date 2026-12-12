import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { CurrentUserId, Public } from '../auth/auth.decorators.js';
import { TripMembersService } from './trip-members.service.js';
import { TripsService } from './trips.service.js';

const uuid = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;

@Controller()
export class TripsController {
  constructor(
    private readonly trips: TripsService,
    private readonly members: TripMembersService,
  ) {}

  @Get('trips')
  @Header('Cache-Control', 'no-store')
  list(@CurrentUserId() userId: string) {
    return this.trips.list(userId);
  }

  @Post('trips')
  @Header('Cache-Control', 'no-store')
  create(@CurrentUserId() userId: string, @Body() body: unknown) {
    return this.trips.create(userId, body);
  }

  @Patch('trips/:tripId')
  @Header('Cache-Control', 'no-store')
  update(
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @CurrentUserId() userId: string,
    @Body() body: unknown,
  ) {
    return this.trips.update(tripId, userId, body);
  }

  @Get('trips/:tripId')
  @Header('Cache-Control', 'no-store')
  read(
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @CurrentUserId() userId: string,
  ) {
    return this.trips.read(tripId, userId);
  }

  @Post('trips/:tripId/invites')
  @Header('Cache-Control', 'no-store')
  issueInvite(
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @CurrentUserId() userId: string,
    @Body() body: unknown,
  ) {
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
    @CurrentUserId() userId: string,
  ) {
    return this.trips.revokeInvite(tripId, inviteId, userId);
  }

  @Post('invites/accept')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  acceptInvite(@CurrentUserId() userId: string, @Body() body: unknown) {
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

  @Get('trips/:tripId/invites')
  @Header('Cache-Control', 'no-store')
  listInvites(
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @CurrentUserId() userId: string,
  ) {
    return this.trips.listInvites(tripId, userId);
  }

  @Public()
  @Get('invites/:token')
  @Header('Cache-Control', 'no-store')
  previewInvite(@Param('token') token: string) {
    if (token.length > 90)
      throw new BadRequestException('Mã lời mời không hợp lệ.');
    return this.trips.previewInvite(token);
  }

  @Get('trips/:tripId/members/:memberId/payee')
  @Header('Cache-Control', 'no-store')
  payee(
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @Param('memberId', ParseUUIDPipe) memberId: string,
    @CurrentUserId() userId: string,
  ) {
    return this.members.payee(tripId, userId, memberId);
  }

  @Post('trips/:tripId/members')
  @Header('Cache-Control', 'no-store')
  addMember(
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @CurrentUserId() userId: string,
    @Body() body: unknown,
  ) {
    return this.members.add(tripId, userId, body);
  }

  @Patch('trips/:tripId/members/:memberId')
  @Header('Cache-Control', 'no-store')
  renameMember(
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @Param('memberId', ParseUUIDPipe) memberId: string,
    @CurrentUserId() userId: string,
    @Body() body: unknown,
  ) {
    return this.members.rename(tripId, userId, memberId, body);
  }

  @Delete('trips/:tripId/members/:memberId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Header('Cache-Control', 'no-store')
  async removeMember(
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @Param('memberId', ParseUUIDPipe) memberId: string,
    @CurrentUserId() userId: string,
  ): Promise<void> {
    await this.members.remove(tripId, userId, memberId);
  }

  @Post('trips/:tripId/leave')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Header('Cache-Control', 'no-store')
  async leave(
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @CurrentUserId() userId: string,
  ): Promise<void> {
    await this.members.leave(tripId, userId);
  }
}
