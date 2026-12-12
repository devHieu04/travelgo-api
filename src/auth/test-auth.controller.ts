import {
  BadRequestException,
  Body,
  Controller,
  Header,
  Headers,
  HttpCode,
  HttpStatus,
  Ip,
  Post,
} from '@nestjs/common';
import {
  normalizeTestEmail,
  TestAuthService,
  validTestEmail,
} from './test-auth.service.js';

@Controller('test-auth')
export class TestAuthController {
  constructor(private readonly auth: TestAuthService) {}

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  login(@Body() body: unknown, @Ip() source?: string) {
    if (
      typeof body !== 'object' ||
      body === null ||
      Array.isArray(body) ||
      Object.keys(body).length !== 2 ||
      !('email' in body) ||
      !('password' in body)
    ) {
      throw new BadRequestException('Dữ liệu đăng nhập không hợp lệ.');
    }
    const { email, password } = body;
    if (
      typeof email !== 'string' ||
      email.length > 254 ||
      !validTestEmail(normalizeTestEmail(email)) ||
      typeof password !== 'string' ||
      password.length === 0 ||
      password.length > 128
    ) {
      throw new BadRequestException('Dữ liệu đăng nhập không hợp lệ.');
    }
    return this.auth.login(email, password, source ?? 'unknown');
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Header('Cache-Control', 'no-store')
  logout(@Headers('authorization') authorization: string | undefined): void {
    this.auth.logout(authorization);
  }
}
