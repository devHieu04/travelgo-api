import {
  BadRequestException,
  Body,
  Controller,
  Header,
  Headers,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { CurrentSessionId, Public } from './auth.decorators.js';
import { OtpService } from './otp.service.js';
import { normalizeVnPhone } from './phone.js';
import { SessionService } from './session.service.js';

function payload(body: unknown, allowed: readonly string[]) {
  if (
    typeof body !== 'object' ||
    body === null ||
    Array.isArray(body) ||
    Object.keys(body).some((key) => !allowed.includes(key))
  ) {
    throw new BadRequestException('Dữ liệu gửi lên không hợp lệ.');
  }
  return body as Record<string, unknown>;
}

function phoneFrom(value: unknown): string {
  const phone = normalizeVnPhone(value);
  if (!phone) {
    throw new BadRequestException({
      statusCode: HttpStatus.BAD_REQUEST,
      code: 'PHONE_INVALID',
      message: 'Số điện thoại di động Việt Nam không hợp lệ.',
    });
  }
  return phone;
}

export function displayNameFrom(value: unknown): string {
  const name = typeof value === 'string' ? value.trim() : '';
  if (!name || Array.from(name).length > 100) {
    throw new BadRequestException({
      statusCode: HttpStatus.BAD_REQUEST,
      code: 'NAME_INVALID',
      message: 'Họ và tên phải có từ 1 đến 100 ký tự.',
    });
  }
  return name;
}

@Controller('auth')
@UseGuards(ThrottlerGuard)
export class AuthController {
  constructor(
    private readonly otp: OtpService,
    private readonly sessions: SessionService,
  ) {}

  /** Gửi mã OTP 6 số tới số điện thoại (đăng nhập hoặc đăng ký). */
  @Public()
  @Post('otp')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  requestOtp(@Body() body: unknown) {
    const { phone } = payload(body, ['phone']);
    return this.otp.request(phoneFrom(phone));
  }

  /**
   * Xác minh mã và cấp phiên. Số chưa có tài khoản cần `displayName`
   * (màn Đăng ký); thiếu thì trả 422 PROFILE_REQUIRED và giữ nguyên mã.
   */
  @Public()
  @Post('otp/verify')
  @HttpCode(HttpStatus.OK)
  @Header('Cache-Control', 'no-store')
  verifyOtp(
    @Body() body: unknown,
    @Headers('user-agent') userAgent: string | undefined,
  ) {
    const { phone, code, displayName, consentVersion } = payload(body, [
      'phone',
      'code',
      'displayName',
      'consentVersion',
    ]);
    if (typeof code !== 'string' || !/^\d{6}$/.test(code)) {
      throw new BadRequestException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: 'OTP_INVALID',
        message: 'Mã gồm 6 chữ số.',
      });
    }
    return this.otp.verify(
      phoneFrom(phone),
      code,
      displayName === undefined ? undefined : displayNameFrom(displayName),
      userAgent,
      consentVersion,
    );
  }

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Header('Cache-Control', 'no-store')
  async logout(@CurrentSessionId() sessionId: string): Promise<void> {
    await this.sessions.revoke(sessionId);
  }
}
