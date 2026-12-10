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
import { ExpensesService } from './expenses.service.js';

@Controller('trips/:tripId')
export class ExpensesController {
  constructor(
    private readonly auth: TestAuthService,
    private readonly expenses: ExpensesService,
  ) {}

  @Get('budget')
  @Header('Cache-Control', 'no-store')
  budget(
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @Headers('authorization') token: string | undefined,
  ) {
    return this.expenses.budget(tripId, this.auth.userIdFor(token));
  }
  @Get('expenses')
  @Header('Cache-Control', 'no-store')
  list(
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @Headers('authorization') token: string | undefined,
  ) {
    return this.expenses.list(tripId, this.auth.userIdFor(token));
  }
  @Post('expenses')
  @Header('Cache-Control', 'no-store')
  add(
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @Headers('authorization') token: string | undefined,
    @Body() body: unknown,
  ) {
    return this.expenses.save(tripId, this.auth.userIdFor(token), body);
  }
  @Patch('expenses/:expenseId')
  @Header('Cache-Control', 'no-store')
  update(
    @Param('tripId', ParseUUIDPipe) tripId: string,
    @Param('expenseId', ParseUUIDPipe) expenseId: string,
    @Headers('authorization') token: string | undefined,
    @Body() body: unknown,
  ) {
    return this.expenses.save(
      tripId,
      this.auth.userIdFor(token),
      body,
      expenseId,
    );
  }
}
