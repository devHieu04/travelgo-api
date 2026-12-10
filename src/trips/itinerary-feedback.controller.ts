import {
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
  Patch,
  Post,
  Put,
} from '@nestjs/common';
import { TestAuthService } from '../auth/test-auth.service.js';
import { ItineraryFeedbackService } from './itinerary-feedback.service.js';

@Controller('trips/:tripId/itinerary/:itemId')
export class ItineraryFeedbackController {
  constructor(
    private readonly auth: TestAuthService,
    private readonly feedback: ItineraryFeedbackService,
  ) {}

  @Get('feedback')
  @Header('Cache-Control', 'no-store')
  read(
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Headers('authorization') authorization: string | undefined,
  ) {
    return this.feedback.read(
      tripId,
      itemId,
      this.auth.userIdFor(authorization),
    );
  }

  @Put('vote')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Header('Cache-Control', 'no-store')
  vote(
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Headers('authorization') authorization: string | undefined,
    @Body() body: unknown,
  ) {
    return this.feedback.vote(
      tripId,
      itemId,
      this.auth.userIdFor(authorization),
      body,
    );
  }

  @Post('comments')
  @Header('Cache-Control', 'no-store')
  create(
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Headers('authorization') authorization: string | undefined,
    @Body() body: unknown,
  ) {
    return this.feedback.createComment(
      tripId,
      itemId,
      this.auth.userIdFor(authorization),
      body,
    );
  }

  @Patch('comments/:commentId')
  @Header('Cache-Control', 'no-store')
  edit(
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Param('commentId', ParseUUIDPipe) commentId: string,
    @Headers('authorization') authorization: string | undefined,
    @Body() body: unknown,
  ) {
    return this.feedback.editComment(
      tripId,
      itemId,
      commentId,
      this.auth.userIdFor(authorization),
      body,
    );
  }

  @Delete('comments/:commentId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Header('Cache-Control', 'no-store')
  remove(
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Param('commentId', ParseUUIDPipe) commentId: string,
    @Headers('authorization') authorization: string | undefined,
  ) {
    return this.feedback.deleteComment(
      tripId,
      itemId,
      commentId,
      this.auth.userIdFor(authorization),
    );
  }
}
