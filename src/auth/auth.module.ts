import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from '../users/user.entity.js';
import { AuthOtpChallenge } from './auth-otp-challenge.entity.js';
import { AuthSession } from './auth-session.entity.js';
import { AuthController } from './auth.controller.js';
import { AuthGuard } from './auth.guard.js';
import { OtpService } from './otp.service.js';
import { SessionService } from './session.service.js';
import { createSmsSender, SmsSender } from './sms-sender.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([AuthOtpChallenge, AuthSession, User]),
    // Giới hạn theo IP cho các route OTP (ngoài giới hạn theo số điện thoại).
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 20 }]),
  ],
  controllers: [AuthController],
  providers: [
    SessionService,
    OtpService,
    { provide: SmsSender, useFactory: () => createSmsSender(process.env) },
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
  exports: [SessionService],
})
export class AuthModule {}
