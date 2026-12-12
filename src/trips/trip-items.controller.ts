import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Header,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { CurrentUserId } from '../auth/auth.decorators.js';
import { TripItemsService } from './trip-items.service.js';

@Controller('trips/:tripId')
export class TripItemsController {
  constructor(private readonly items: TripItemsService) {}

  @Get('itinerary')
  @Header('Cache-Control', 'no-store')
  itinerary(
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @CurrentUserId() userId: string,
  ) {
    return this.items.itinerary(tripId, userId);
  }
  @Post('itinerary')
  @Header('Cache-Control', 'no-store')
  addItinerary(
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @CurrentUserId() userId: string,
    @Body() body: unknown,
  ) {
    return this.items.addItineraryPlace(tripId, userId, body);
  }
  @Patch('itinerary/:itemId')
  @Header('Cache-Control', 'no-store')
  editItinerary(
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @CurrentUserId() userId: string,
    @Body() body: unknown,
  ) {
    return this.items.editItinerary(tripId, itemId, userId, body);
  }
  @Get('packing-items')
  @Header('Cache-Control', 'no-store')
  packing(
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @CurrentUserId() userId: string,
  ) {
    return this.items.packing(tripId, userId);
  }
  @Post('packing-items')
  @Header('Cache-Control', 'no-store')
  addPacking(
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @CurrentUserId() userId: string,
    @Body() body: unknown,
  ) {
    return this.items.addPacking(tripId, userId, body);
  }
  @Patch('packing-items/:itemId')
  @Header('Cache-Control', 'no-store')
  editPacking(
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @CurrentUserId() userId: string,
    @Body() body: unknown,
  ) {
    return this.items.editPacking(tripId, itemId, userId, body);
  }

  @Delete('itinerary/:itemId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Header('Cache-Control', 'no-store')
  async removeItinerary(
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @CurrentUserId() userId: string,
  ): Promise<void> {
    await this.items.removeItinerary(tripId, itemId, userId);
  }

  @Delete('packing-items/:itemId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Header('Cache-Control', 'no-store')
  async removePacking(
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @CurrentUserId() userId: string,
  ): Promise<void> {
    await this.items.removePacking(tripId, itemId, userId);
  }
}
