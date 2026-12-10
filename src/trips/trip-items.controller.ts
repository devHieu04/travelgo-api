import {
  Body,
  Controller,
  Get,
  Header,
  Headers,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { TestAuthService } from '../auth/test-auth.service.js';
import { TripItemsService } from './trip-items.service.js';

@Controller('trips/:tripId')
export class TripItemsController {
  constructor(
    private readonly auth: TestAuthService,
    private readonly items: TripItemsService,
  ) {}

  @Get('itinerary')
  @Header('Cache-Control', 'no-store')
  itinerary(
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @Headers('authorization') token: string | undefined,
  ) {
    return this.items.itinerary(tripId, this.auth.userIdFor(token));
  }
  @Post('itinerary')
  @Header('Cache-Control', 'no-store')
  addItinerary(
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @Headers('authorization') token: string | undefined,
    @Body() body: unknown,
  ) {
    return this.items.addItineraryPlace(
      tripId,
      this.auth.userIdFor(token),
      body,
    );
  }
  @Patch('itinerary/:itemId')
  @Header('Cache-Control', 'no-store')
  editItinerary(
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Headers('authorization') token: string | undefined,
    @Body() body: unknown,
  ) {
    return this.items.editItinerary(
      tripId,
      itemId,
      this.auth.userIdFor(token),
      body,
    );
  }
  @Get('packing-items')
  @Header('Cache-Control', 'no-store')
  packing(
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @Headers('authorization') token: string | undefined,
  ) {
    return this.items.packing(tripId, this.auth.userIdFor(token));
  }
  @Post('packing-items')
  @Header('Cache-Control', 'no-store')
  addPacking(
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @Headers('authorization') token: string | undefined,
    @Body() body: unknown,
  ) {
    return this.items.addPacking(tripId, this.auth.userIdFor(token), body);
  }
  @Patch('packing-items/:itemId')
  @Header('Cache-Control', 'no-store')
  editPacking(
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Headers('authorization') token: string | undefined,
    @Body() body: unknown,
  ) {
    return this.items.editPacking(
      tripId,
      itemId,
      this.auth.userIdFor(token),
      body,
    );
  }
}
