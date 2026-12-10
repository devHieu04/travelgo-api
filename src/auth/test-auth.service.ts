import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import {
  HttpException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import type { Repository } from 'typeorm';
import { User } from '../users/user.entity.js';

const derive = promisify(scrypt);
const sessionLifetime = 8 * 60 * 60 * 1000;
const attemptWindow = 60_000;
const maxEntries = 1024;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const uuidPattern = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const dummyAccount = { salt: randomBytes(16), hash: randomBytes(64) };
type Account = { userId: string; salt: Buffer; hash: Buffer };
type Session = { userId: string; expiresAt: number };
type Attempts = { count: number; expiresAt: number };

export function normalizeTestEmail(value: string): string {
  return value.trim().toLowerCase();
}

export function validTestEmail(value: string): boolean {
  return value.length <= 254 && emailPattern.test(value);
}

function readAccounts(raw: string | undefined): Map<string, Account> {
  const configError = () =>
    new Error('Cấu hình tài khoản thử nghiệm không hợp lệ.');
  let input: unknown;
  try {
    input = JSON.parse(raw ?? '[]');
  } catch {
    throw configError();
  }
  if (!Array.isArray(input) || input.length > 100) throw configError();
  const accounts = new Map<string, Account>();
  for (const account of input) {
    if (
      typeof account?.email !== 'string' ||
      typeof account.userId !== 'string' ||
      typeof account.salt !== 'string' ||
      typeof account.hash !== 'string'
    ) {
      throw configError();
    }
    const email = normalizeTestEmail(account.email);
    if (
      !validTestEmail(email) ||
      !uuidPattern.test(account.userId) ||
      !/^[a-f0-9]{32}$/i.test(account.salt) ||
      !/^[a-f0-9]{128}$/i.test(account.hash) ||
      accounts.has(email)
    ) {
      throw configError();
    }
    accounts.set(email, {
      userId: account.userId.toLowerCase(),
      salt: Buffer.from(account.salt, 'hex'),
      hash: Buffer.from(account.hash, 'hex'),
    });
  }
  return accounts;
}

function rateLimit(): HttpException {
  return new HttpException(
    'Vui lòng thử lại sau.',
    HttpStatus.TOO_MANY_REQUESTS,
  );
}

function digest(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

function credentialKey(header: string | undefined): string {
  const token = header?.match(/^Bearer ([A-Za-z0-9_-]{43})$/i)?.[1];
  if (!token) throw new UnauthorizedException('Phiên không hợp lệ.');
  return digest(token);
}

@Injectable()
export class TestAuthService {
  private readonly accounts: Map<string, Account>;
  private readonly sessions = new Map<string, Session>();
  private readonly attempts = new Map<string, Attempts>();

  constructor(
    config: ConfigService,
    @InjectRepository(User) private readonly users: Repository<User>,
  ) {
    this.accounts = readAccounts(
      config.get<string>('TRAVELGO_TEST_AUTH_ACCOUNTS'),
    );
  }

  async login(email: string, password: string, source: string) {
    this.countAttempt(source);
    const normalizedEmail = normalizeTestEmail(email);
    const account = this.accounts.get(normalizedEmail);
    const verification = account ?? dummyAccount;
    const hash = (await derive(password, verification.salt, 64)) as Buffer;
    if (!timingSafeEqual(hash, verification.hash) || !account) {
      throw new UnauthorizedException('Thông tin đăng nhập không hợp lệ.');
    }
    const user = await this.users.findOneBy({ id: account.userId });
    if (!user?.email || normalizeTestEmail(user.email) !== normalizedEmail) {
      throw new UnauthorizedException('Thông tin đăng nhập không hợp lệ.');
    }
    const now = Date.now();
    for (const [key, session] of this.sessions) {
      if (session.expiresAt <= now) this.sessions.delete(key);
    }
    if (this.sessions.size >= maxEntries) throw rateLimit();
    const accessToken = randomBytes(32).toString('base64url');
    const expiresAt = now + sessionLifetime;
    this.sessions.set(digest(accessToken), { userId: user.id, expiresAt });
    return { accessToken, expiresAt: new Date(expiresAt).toISOString() };
  }

  userIdFor(authorization: string | undefined): string {
    return this.activeSession(credentialKey(authorization)).userId;
  }

  logout(authorization: string | undefined): void {
    const key = credentialKey(authorization);
    this.activeSession(key);
    this.sessions.delete(key);
  }

  private activeSession(key: string): Session {
    const session = this.sessions.get(key);
    if (!session || session.expiresAt <= Date.now()) {
      this.sessions.delete(key);
      throw new UnauthorizedException('Phiên không hợp lệ.');
    }
    return session;
  }

  private countAttempt(source: string): void {
    const now = Date.now();
    for (const [key, attempts] of this.attempts) {
      if (attempts.expiresAt <= now) this.attempts.delete(key);
    }
    const attempts = this.attempts.get(source);
    if (
      (attempts?.count ?? 0) >= 10 ||
      (!attempts && this.attempts.size >= maxEntries)
    ) {
      throw rateLimit();
    }
    this.attempts.set(source, {
      count: (attempts?.count ?? 0) + 1,
      expiresAt: attempts?.expiresAt ?? now + attemptWindow,
    });
  }
}
