import {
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
  Put,
} from '@nestjs/common';
import { CurrentUserId } from '../auth/auth.decorators.js';
import { ItineraryFeedbackService } from './itinerary-feedback.service.js';

@Controller('trips/:tripId/itinerary/:itemId')
export class ItineraryFeedbackController {
  constructor(private readonly feedback: ItineraryFeedbackService) {}

  @Get('feedback')
  @Header('Cache-Control', 'no-store')
  read(
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @CurrentUserId() userId: string,
  ) {
    return this.feedback.read(tripId, itemId, userId);
  }

  @Put('vote')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Header('Cache-Control', 'no-store')
  vote(
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @CurrentUserId() userId: string,
    @Body() body: unknown,
  ) {
    return this.feedback.vote(tripId, itemId, userId, body);
  }

  @Post('comments')
  @Header('Cache-Control', 'no-store')
  create(
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @CurrentUserId() userId: string,
    @Body() body: unknown,
  ) {
    return this.feedback.createComment(tripId, itemId, userId, body);
  }

  @Patch('comments/:commentId')
  @Header('Cache-Control', 'no-store')
  edit(
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Param('commentId', ParseUUIDPipe) commentId: string,
    @CurrentUserId() userId: string,
    @Body() body: unknown,
  ) {
    return this.feedback.editComment(tripId, itemId, commentId, userId, body);
  }

  @Delete('comments/:commentId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Header('Cache-Control', 'no-store')
  remove(
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Param('commentId', ParseUUIDPipe) commentId: string,
    @CurrentUserId() userId: string,
  ) {
    return this.feedback.deleteComment(tripId, itemId, commentId, userId);
  }
}
