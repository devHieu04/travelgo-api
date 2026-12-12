import {
  Body,
  Controller,
  Get,
  Header,
  Headers,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { TestAuthService } from '../auth/test-auth.service.js';
import { ItinerarySourcesService } from './itinerary-sources.service.js';

@Controller('trips/:tripId')
export class ItinerarySourcesController {
  constructor(
    private readonly auth: TestAuthService,
    private readonly sources: ItinerarySourcesService,
  ) {}

  @Get('itinerary-templates')
  @Header('Cache-Control', 'no-store')
  templates(
    @Param('tripId', ParseUUIDPipe) id: string,
    @Headers('authorization') authorization: string | undefined,
  ) {
    return this.sources.templates(id, this.auth.userIdFor(authorization));
  }

  @Post('itinerary/from-template')
  @Header('Cache-Control', 'no-store')
  apply(
    @Param('tripId', ParseUUIDPipe) id: string,
    @Headers('authorization') authorization: string | undefined,
    @Body() body: unknown,
  ) {
    return this.sources.applyTemplate(
      id,
      this.auth.userIdFor(authorization),
      body,
    );
  }

  @Post('copy')
  @Header('Cache-Control', 'no-store')
  copy(
    @Param('tripId', ParseUUIDPipe) id: string,
    @Headers('authorization') authorization: string | undefined,
    @Body() body: unknown,
  ) {
    return this.sources.copyTrip(id, this.auth.userIdFor(authorization), body);
  }
}
