import { createHash, randomBytes } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, MoreThan, type Repository } from 'typeorm';
import { AuthSession } from './auth-session.entity.js';

/** Phiên có hạn 30 ngày; hết hạn thì đăng nhập lại bằng OTP. */
export const SESSION_LIFETIME_MS = 30 * 24 * 60 * 60 * 1000;
/** Chỉ ghi `last_used_at` khi đã cũ hơn mức này, để không ghi DB mỗi request. */
const LAST_USED_RESOLUTION_MS = 10 * 60 * 1000;

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export type ResolvedSession = { sessionId: string; userId: string };

@Injectable()
export class SessionService {
  constructor(
    @InjectRepository(AuthSession)
    private readonly sessions: Repository<AuthSession>,
  ) {}

  async issue(
    userId: string,
    userAgent?: string,
  ): Promise<{ accessToken: string; expiresAt: string }> {
    const accessToken = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + SESSION_LIFETIME_MS);
    await this.sessions.insert({
      userId,
      tokenHash: hashToken(accessToken),
      expiresAt,
      userAgent: userAgent?.slice(0, 200) ?? null,
    });
    return { accessToken, expiresAt: expiresAt.toISOString() };
  }

  async resolve(token: string): Promise<ResolvedSession | null> {
    const now = new Date();
    const session = await this.sessions.findOne({
      where: {
        tokenHash: hashToken(token),
        revokedAt: IsNull(),
        user: { disabledAt: IsNull() },
        expiresAt: MoreThan(now),
      },
      select: { id: true, userId: true, lastUsedAt: true },
    });
    if (!session) return null;
    if (
      !session.lastUsedAt ||
      now.getTime() - session.lastUsedAt.getTime() > LAST_USED_RESOLUTION_MS
    ) {
      await this.sessions.update({ id: session.id }, { lastUsedAt: now });
    }
    return { sessionId: session.id, userId: session.userId };
  }

  async revoke(sessionId: string): Promise<void> {
    await this.sessions.update(
      { id: sessionId, revokedAt: IsNull() },
      { revokedAt: new Date() },
    );
  }
}
