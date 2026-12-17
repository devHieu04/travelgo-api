import { DataSource, IsNull, MoreThan } from 'typeorm';
import { AuthSession } from '../auth/auth-session.entity.js';
import { hashToken } from '../auth/session.service.js';
import { UserRole } from '../database/enums.js';
import { createHash, timingSafeEqual } from 'node:crypto';
import {
  Injectable,
  UnauthorizedException,
  ForbiddenException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';

function matches(key: string | undefined, supplied: string) {
  if (!key || key.length < 32 || !supplied) return false;
  const hash = (s: string) => createHash('sha256').update(s).digest();
  return timingSafeEqual(hash(key), hash(supplied));
}

// Management credentials must be independent of the OTP channel being bootstrapped.
@Injectable()
export class AdminGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly db: DataSource,
  ) {}
  async canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest<Request>();
    const key = req.get('Authorization')?.match(/^Bearer (\S+)$/)?.[1] ?? '';
    const root = matches(process.env.TRAVELGO_ADMIN_KEY, key);
    let actor = root ? 'admin' : 'operator';
    if (!root && !matches(process.env.TRAVELGO_OPERATOR_KEY, key)) {
      if (!/^[A-Za-z0-9_-]{43}$/.test(key)) throw new UnauthorizedException();
      const session = await this.db.manager.findOneBy(AuthSession, {
        tokenHash: hashToken(key),
        revokedAt: IsNull(),
        expiresAt: MoreThan(new Date()),
        user: { role: UserRole.Admin, disabledAt: IsNull() },
      });
      if (!session) throw new UnauthorizedException();
      actor = 'operator/' + session.userId;
    }
    if (!root && !this.reflector.get<boolean>('operator', context.getHandler()))
      throw new ForbiddenException();
    if (req.res) Object.assign(req.res.locals, { actor });
    return true;
  }
}
