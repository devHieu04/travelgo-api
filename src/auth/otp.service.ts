import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { IsNull, MoreThan, QueryFailedError, type DataSource } from 'typeorm';
import { User } from '../users/user.entity.js';
import { AuthOtpChallenge } from './auth-otp-challenge.entity.js';
import { SessionService } from './session.service.js';
import { SmsSender } from './sms-sender.js';

export const OTP_LENGTH = 6;
export const OTP_TTL_MS = 5 * 60 * 1000;
export const OTP_RESEND_AFTER_MS = 60 * 1000;
export const OTP_MAX_ATTEMPTS = 5;
/** Số lần gửi mã tối đa cho một số trong một giờ. */
export const OTP_MAX_PER_HOUR = 5;

export type AuthUser = {
  id: string;
  displayName: string;
  phone: string | null;
  avatarUrl: string | null;
};

export function toAuthUser(user: User): AuthUser {
  return {
    id: user.id,
    displayName: user.displayName,
    phone: user.phone,
    avatarUrl: user.avatarUrl,
  };
}

function otpSecret(env: NodeJS.ProcessEnv): string {
  const secret = env.AUTH_OTP_SECRET;
  if (secret && secret.length >= 32) return secret;
  if (env.NODE_ENV === 'production') {
    throw new Error(
      'AUTH_OTP_SECRET (>= 32 ký tự) là bắt buộc khi production.',
    );
  }
  return 'travelgo-dev-only-otp-secret-not-for-production';
}

function tooManyRequests(code: string, message: string, retryAfterMs: number) {
  return new HttpException(
    {
      statusCode: HttpStatus.TOO_MANY_REQUESTS,
      code,
      message,
      retryAfterSeconds: Math.ceil(retryAfterMs / 1000),
    },
    HttpStatus.TOO_MANY_REQUESTS,
  );
}

@Injectable()
export class OtpService {
  private readonly secret = otpSecret(process.env);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    private readonly sms: SmsSender,
    private readonly sessions: SessionService,
  ) {}

  hashCode(phone: string, code: string): string {
    return createHmac('sha256', this.secret)
      .update(`${phone}:${code}`)
      .digest('hex');
  }

  async request(phone: string) {
    const { id, code, expiresAt } = await this.dataSource.transaction(
      async (manager) => {
        await manager.query(
          'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
          ['otp:' + phone],
        );
        const challenges = manager.getRepository(AuthOtpChallenge);
        const now = Date.now();
        const recent = await challenges.find({
          where: { phone, createdAt: MoreThan(new Date(now - 60 * 60 * 1000)) },
          order: { createdAt: 'DESC' },
          select: { id: true, createdAt: true },
        });
        const last = recent[0];
        if (last && now - last.createdAt.getTime() < OTP_RESEND_AFTER_MS) {
          throw tooManyRequests(
            'OTP_RESEND_TOO_SOON',
            'Vui lòng chờ trước khi gửi lại mã.',
            OTP_RESEND_AFTER_MS - (now - last.createdAt.getTime()),
          );
        }
        if (recent.length >= OTP_MAX_PER_HOUR) {
          const oldest = recent[recent.length - 1];
          throw tooManyRequests(
            'OTP_HOURLY_LIMIT',
            'Bạn đã yêu cầu quá nhiều mã. Thử lại sau.',
            oldest.createdAt.getTime() + 60 * 60 * 1000 - now,
          );
        }

        const code = randomInt(0, 10 ** OTP_LENGTH)
          .toString()
          .padStart(OTP_LENGTH, '0');
        const expiresAt = new Date(now + OTP_TTL_MS);
        // Mã cũ còn hạn của cùng số không dùng được nữa.
        await challenges.update(
          { phone, consumedAt: IsNull(), expiresAt: MoreThan(new Date(now)) },
          { consumedAt: new Date(now) },
        );
        const inserted = await challenges.insert({
          phone,
          codeHash: this.hashCode(phone, code),
          expiresAt,
        });
        return { id: inserted.identifiers[0].id as string, code, expiresAt };
      },
    );
    const challenges = this.dataSource.getRepository(AuthOtpChallenge);
    try {
      await this.sms.sendOtp(phone, code);
    } catch {
      await challenges.update({ id }, { consumedAt: new Date() });
      throw new ServiceUnavailableException({
        statusCode: HttpStatus.SERVICE_UNAVAILABLE,
        code: 'SMS_UNAVAILABLE',
        message: 'Chưa gửi được mã. Vui lòng thử lại sau.',
      });
    }
    return {
      phone,
      channel: process.env.SMS_PROVIDER === 'zalo' ? 'zalo' : 'dev',
      expiresAt: expiresAt.toISOString(),
      resendAfterSeconds: OTP_RESEND_AFTER_MS / 1000,
    };
  }

  async verify(
    phone: string,
    code: string,
    displayName: string | undefined,
    userAgent?: string,
    consentVersion?: unknown,
  ) {
    const challenges = this.dataSource.getRepository(AuthOtpChallenge);
    const challenge = await challenges.findOne({
      where: {
        phone,
        consumedAt: IsNull(),
        expiresAt: MoreThan(new Date()),
      },
      order: { createdAt: 'DESC' },
    });
    if (!challenge) {
      throw new BadRequestException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: 'OTP_EXPIRED',
        message: 'Mã đã hết hạn. Vui lòng gửi lại mã.',
      });
    }
    if (challenge.attempts >= OTP_MAX_ATTEMPTS) {
      throw tooManyRequests(
        'OTP_LOCKED',
        'Nhập sai quá nhiều lần. Vui lòng gửi lại mã.',
        challenge.expiresAt.getTime() - Date.now(),
      );
    }

    const expected = Buffer.from(challenge.codeHash, 'hex');
    const actual = Buffer.from(this.hashCode(phone, code), 'hex');
    if (!timingSafeEqual(expected, actual)) {
      const updated = await challenges
        .createQueryBuilder()
        .update()
        .set({ attempts: () => 'attempts + 1' })
        .where('id = :id', { id: challenge.id })
        .returning(['attempts'])
        .execute();
      const attempts =
        (updated.raw as { attempts: number }[])[0]?.attempts ??
        challenge.attempts + 1;
      throw new BadRequestException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: 'OTP_INVALID',
        message: 'Mã không đúng.',
        remainingAttempts: Math.max(0, OTP_MAX_ATTEMPTS - attempts),
      });
    }

    const users = this.dataSource.getRepository(User);
    let user = await users.findOneBy({ phone });
    if (user?.disabledAt)
      throw new ForbiddenException('Tài khoản đã tạm khóa.');
    const isNewUser = !user;
    if (!user) {
      if (!displayName) {
        // Mã đúng nhưng số chưa có tài khoản: giữ mã để app hỏi tên rồi gửi lại.
        throw new UnprocessableEntityException({
          statusCode: HttpStatus.UNPROCESSABLE_ENTITY,
          code: 'PROFILE_REQUIRED',
          message: 'Số điện thoại chưa có tài khoản. Nhập tên để đăng ký.',
        });
      }
      if (consentVersion !== 'v1')
        throw new UnprocessableEntityException({
          statusCode: 422,
          code: 'CONSENT_REQUIRED',
          message:
            'Cần đồng ý điều khoản và chính sách bảo mật trước khi tạo tài khoản.',
        });
      user = await this.createUser(phone, displayName);
    }

    const consumed = await challenges.update(
      { id: challenge.id, consumedAt: IsNull() },
      { consumedAt: new Date() },
    );
    if (!consumed.affected) {
      throw new BadRequestException({
        statusCode: HttpStatus.BAD_REQUEST,
        code: 'OTP_EXPIRED',
        message: 'Mã đã được dùng. Vui lòng gửi lại mã.',
      });
    }
    const session = await this.sessions.issue(user.id, userAgent);
    return { ...session, user: toAuthUser(user), isNewUser };
  }

  private async createUser(phone: string, displayName: string): Promise<User> {
    const users = this.dataSource.getRepository(User);
    try {
      return await users.save(
        users.create({
          phone,
          displayName,
          consentAt: new Date(),
          consentVersion: 'v1',
        }),
      );
    } catch (error) {
      // Hai request đăng ký cùng số chạy song song: dùng tài khoản đã tạo.
      if (
        error instanceof QueryFailedError &&
        (error as QueryFailedError & { driverError?: { code?: string } })
          .driverError?.code === '23505'
      ) {
        const existing = await users.findOneBy({ phone });
        if (existing) return existing;
      }
      throw error;
    }
  }
}
