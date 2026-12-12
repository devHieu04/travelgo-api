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
import { ExpensesService } from './expenses.service.js';
import { SettlementsService } from './settlements.service.js';

@Controller('trips/:tripId')
export class ExpensesController {
  constructor(
    private readonly expenses: ExpensesService,
    private readonly settlements: SettlementsService,
  ) {}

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

  @Delete('expenses/:expenseId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Header('Cache-Control', 'no-store')
  async remove(
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @Param('expenseId', ParseUUIDPipe) expenseId: string,
    @CurrentUserId() userId: string,
  ): Promise<void> {
    await this.expenses.remove(tripId, userId, expenseId);
  }

  @Get('settlements')
  @Header('Cache-Control', 'no-store')
  listSettlements(
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @CurrentUserId() userId: string,
  ) {
    return this.settlements.list(tripId, userId);
  }

  @Post('settlements')
  @Header('Cache-Control', 'no-store')
  recordSettlement(
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @CurrentUserId() userId: string,
    @Body() body: unknown,
  ) {
    return this.settlements.record(tripId, userId, body);
  }

  @Delete('settlements/:settlementId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Header('Cache-Control', 'no-store')
  async undoSettlement(
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @Param('settlementId', ParseUUIDPipe) settlementId: string,
    @CurrentUserId() userId: string,
  ): Promise<void> {
    await this.settlements.undo(tripId, userId, settlementId);
  }
}
