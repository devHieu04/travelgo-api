import { randomBytes, scryptSync } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import type { Repository } from 'typeorm';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { User } from '../users/user.entity.js';
import { TestAuthService } from './test-auth.service.js';

function setup() {
  const email = 'qa@example.test';
  const password = randomBytes(16).toString('hex');
  const salt = randomBytes(16).toString('hex');
  const userId = '3dd909c9-24bb-4f62-8af7-6af784eac1ea';
  const hash = scryptSync(password, Buffer.from(salt, 'hex'), 64).toString(
    'hex',
  );
  const config = new ConfigService({
    TRAVELGO_TEST_AUTH_ACCOUNTS: JSON.stringify([
      { email, userId, salt, hash },
    ]),
  });
  const findOneBy = vi.fn().mockResolvedValue({ id: userId, email });
  const service = new TestAuthService(config, {
    findOneBy,
  } as unknown as Repository<User>);
  return { service, email, password, userId, findOneBy };
}

afterEach(() => vi.useRealTimers());

describe('TestAuthService', () => {
  it('issues an eight-hour session and revokes it on logout', async () => {
    const { service, email, password, userId } = setup();
    vi.useFakeTimers({ toFake: ['Date'] });
    const result = await service.login(email.toUpperCase(), password, 'local');
    expect(Date.parse(result.expiresAt) - Date.now()).toBe(8 * 60 * 60 * 1000);
    expect(service.userIdFor(`Bearer ${result.accessToken}`)).toBe(userId);
    service.logout(`Bearer ${result.accessToken}`);
    expect(() => service.userIdFor(`Bearer ${result.accessToken}`)).toThrow(
      'Phiên không hợp lệ',
    );
  });

  it('rejects expiration and treats a restarted service as a new session store', async () => {
    const { service, email, password } = setup();
    vi.useFakeTimers({ toFake: ['Date'] });
    const { accessToken, expiresAt } = await service.login(
      email,
      password,
      'local',
    );
    expect(() => setup().service.userIdFor(`Bearer ${accessToken}`)).toThrow(
      'Phiên không hợp lệ',
    );
    vi.setSystemTime(new Date(expiresAt));
    expect(() => service.userIdFor(`Bearer ${accessToken}`)).toThrow(
      'Phiên không hợp lệ',
    );
  });

  it('requires an existing user and limits login attempts', async () => {
    const { service, email, password, findOneBy } = setup();
    findOneBy.mockResolvedValueOnce(null);
    await expect(service.login(email, password, 'local')).rejects.toMatchObject(
      { status: 401 },
    );
    for (let index = 1; index < 10; index++) {
      await expect(
        service.login(email, 'incorrect', 'local'),
      ).rejects.toMatchObject({ status: 401 });
    }
    await expect(service.login(email, password, 'local')).rejects.toMatchObject(
      { status: 429 },
    );
  });
});
