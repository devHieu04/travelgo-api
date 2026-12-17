import { afterEach, expect, it, vi } from 'vitest';
import { sandbox } from './sepay-config.js';

afterEach(() => {
  vi.unstubAllEnvs();
});

it('does not enable sandbox without an explicit flag', () => {
  vi.stubEnv('SEPAY_SANDBOX', 'false');
  expect(sandbox()).toBeNull();
});

it('rejects sandbox in production and missing webhook secrets in development', () => {
  vi.stubEnv('SEPAY_SANDBOX', 'true');
  vi.stubEnv('SEPAY_TEST_ACCOUNT', '001');
  vi.stubEnv('SEPAY_WEBHOOK_SECRET', 'test');
  vi.stubEnv('NODE_ENV', 'production');
  expect(sandbox).toThrow();
  vi.stubEnv('NODE_ENV', 'development');
  vi.stubEnv('SEPAY_WEBHOOK_SECRET', '');
  expect(sandbox).toThrow();
});
