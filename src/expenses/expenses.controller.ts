import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { CurrentUserId } from '../auth/auth.decorators.js';
import { ExpensesService } from './expenses.service.js';

@Controller('trips/:tripId')
export class ExpensesController {
  constructor(private readonly expenses: ExpensesService) {}

  @Get('budget')
  @Header('Cache-Control', 'no-store')
  budget(
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @CurrentUserId() userId: string,
  ) {
    return this.expenses.budget(tripId, userId);
  }
  @Get('expenses')
  @Header('Cache-Control', 'no-store')
  list(
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @CurrentUserId() userId: string,
  ) {
    return this.expenses.list(tripId, userId);
  }
  @Post('expenses')
  @Header('Cache-Control', 'no-store')
  add(
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @CurrentUserId() userId: string,
    @Body() body: unknown,
  ) {
    return this.expenses.save(tripId, userId, body);
  }
  @Patch('expenses/:expenseId')
  @Header('Cache-Control', 'no-store')
  update(
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @Param('expenseId', ParseUUIDPipe) expenseId: string,
    @CurrentUserId() userId: string,
    @Body() body: unknown,
  ) {
    return this.expenses.save(tripId, userId, body, expenseId);
  }
}
