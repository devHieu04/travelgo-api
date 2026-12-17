import { createSmsSender } from './sms-sender.js';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import {
  LoginQRCallbackEventType as Event,
  type LoginQRCallback,
  ThreadType,
} from 'zca-js';
import { ZaloSender, ZaloVault } from './zalo-sender.js';

const dirs: string[] = [];
afterEach(() => {
  for (const path of dirs.splice(0))
    rmSync(path, { recursive: true, force: true });
});
function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'tg-zalo-'));
  dirs.push(root);
  const env = {
    ZALO_SESSION_KEY: randomBytes(32).toString('base64'),
    ZALO_STATE_DIR: root,
  };
  const vault = new ZaloVault(env);
  const credentials = {
    imei: 'fixture-device',
    cookie: [{ key: 'sid', value: 'private-fixture' }],
    userAgent: 'fixture-browser',
  };
  const client = {
    findUser: vi.fn().mockResolvedValue({ uid: '1234' }),
    sendMessage: vi.fn().mockResolvedValue({ message: { msgId: 1 } }),
  };
  const login = vi.fn().mockResolvedValue(client);
  const actions = { abort: vi.fn(), retry: vi.fn(), saveToFile: vi.fn() };
  let callback!: LoginQRCallback;
  let finish!: () => void;
  const connector = () => ({
    login,
    loginQR: (_opts: object, cb: LoginQRCallback) => {
      callback = cb;
      cb({
        type: Event.QRCodeGenerated,
        data: {
          image: 'testImage',
          code: 'secret',
          options: { enabledCheckOCR: false, enabledMultiLayer: false },
          token: 'private',
        },
        actions,
      });
      return new Promise<typeof client>((resolve) => {
        finish = () => resolve(client);
      });
    },
  });
  const sender = new ZaloSender(vault, connector);
  return {
    root,
    vault,
    sender,
    credentials,
    connector,
    login,
    client,
    actions,
    confirm: () => {
      callback({ type: Event.GotLoginInfo, data: credentials, actions: null });
      finish();
    },
  };
}
it('keeps QR secrets server-side, encrypts credentials and restores once after a restart', async () => {
  const f = fixture();
  expect(f.sender.start()).toEqual({ state: 'waiting', qr: 'testImage' });
  expect(() => f.sender.start()).toThrow();
  f.confirm();
  await vi.waitFor(() => expect(f.sender.status().state).toBe('connected'));
  const file = join(f.root, 'zalo.gcm');
  expect(statSync(file).mode & 0o777).toBe(0o600);
  expect(readFileSync(file).includes('private-fixture')).toBe(false);
  expect(() =>
    new ZaloVault({
      ZALO_STATE_DIR: f.root,
      ZALO_SESSION_KEY: randomBytes(32).toString('base64'),
    }).read(),
  ).toThrow();
  const restarted = new ZaloSender(f.vault, f.connector);
  await Promise.all([
    restarted.sendOtp('+84901234567', '012345'),
    restarted.sendOtp('+84901234568', '456789'),
  ]);
  expect(f.login).toHaveBeenCalledExactlyOnceWith(f.credentials);
  expect(f.client.findUser).toHaveBeenCalledWith('84901234567');
  expect(f.client.sendMessage).toHaveBeenCalledWith(
    expect.stringContaining('012345'),
    '1234',
    ThreadType.User,
  );
  restarted.disconnect();
  expect(f.vault.exists()).toBe(false);
  await expect(restarted.sendOtp('+84901234567', '012345')).rejects.toThrow();
});
it('disconnect invalidates a QR attempt even if the SDK resolves late', async () => {
  const f = fixture();
  f.sender.start();
  f.sender.disconnect();
  f.confirm();
  await new Promise((resolve) => setImmediate(resolve));
  expect(f.actions.abort).toHaveBeenCalled();
  expect(f.vault.exists()).toBe(false);
  expect(f.sender.status().state).toBe('offline');
});
it('never sends to an unresolved recipient or accepts arbitrary message text', async () => {
  const f = fixture();
  f.vault.save(f.credentials);
  f.client.findUser.mockRejectedValue(new Error('private'));
  await expect(f.sender.sendOtp('+84901234567', '123456')).rejects.toThrow(
    'Không thể gửi',
  );
  await expect(f.sender.sendOtp('+84901234567', 'free text')).rejects.toThrow();
  expect(f.client.sendMessage).not.toHaveBeenCalled();
});

it('rejects a malformed test number even if the broader switch is enabled', () => {
  expect(() =>
    createSmsSender({
      SMS_PROVIDER: 'zalo',
      ZALO_TEST_PHONE: 'invalid',
      ZALO_ALLOW_USERS: 'true',
    }),
  ).toThrow(/ZALO_TEST_PHONE/);
});
