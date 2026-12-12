import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { CurrentUserId } from '../auth/auth.decorators.js';
import { ItinerarySourcesService } from './itinerary-sources.service.js';

@Controller('trips/:tripId')
export class ItinerarySourcesController {
  constructor(private readonly sources: ItinerarySourcesService) {}

  @Get('itinerary-templates')
  @Header('Cache-Control', 'no-store')
  templates(
    @Param('tripId', ParseUUIDPipe) id: string,
    @CurrentUserId() userId: string,
  ) {
    return this.sources.templates(id, userId);
  }

  @Post('itinerary/from-template')
  @Header('Cache-Control', 'no-store')
  apply(
    @Param('tripId', ParseUUIDPipe) id: string,
    @CurrentUserId() userId: string,
    @Body() body: unknown,
  ) {
    return this.sources.applyTemplate(id, userId, body);
  }

  @Post('copy')
  @Header('Cache-Control', 'no-store')
  copy(
    @Param('tripId', ParseUUIDPipe) id: string,
    @CurrentUserId() userId: string,
    @Body() body: unknown,
  ) {
    return this.sources.copyTrip(id, userId, body);
  }
}
