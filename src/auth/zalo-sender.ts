import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import {
  statSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, resolve } from 'node:path';
import { homedir } from 'node:os';
import { ConflictException, ServiceUnavailableException } from '@nestjs/common';
import {
  Zalo,
  ThreadType,
  LoginQRCallbackEventType as Event,
  type Credentials,
  type API,
} from 'zca-js';
import type { SmsSender } from './sms-sender.js';

// One private sender per deployment. Never serialize the SDK or return the session to the UI.
export class ZaloVault {
  private readonly key: Buffer;
  private readonly file: string;
  constructor(env: NodeJS.ProcessEnv) {
    this.key = Buffer.from(env.ZALO_SESSION_KEY ?? '', 'base64');
    if (this.key.length !== 32)
      throw new Error('ZALO_SESSION_KEY cần 32 byte mã hóa base64.');
    this.file = resolve(
      env.ZALO_STATE_DIR || resolve(homedir(), '.travelgo'),
      'zalo.gcm',
    );
  }
  version() {
    return statSync(this.file, { throwIfNoEntry: false })?.ino;
  }
  exists() {
    return existsSync(this.file);
  }
  clear() {
    rmSync(this.file, { force: true });
  }
  save(value: Credentials) {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    const encrypted = Buffer.concat([
      cipher.update(JSON.stringify(value), 'utf8'),
      cipher.final(),
    ]);
    mkdirSync(dirname(this.file), { mode: 0o700, recursive: true });
    const temp = this.file + '.' + randomBytes(8).toString('hex');
    try {
      writeFileSync(temp, Buffer.concat([iv, cipher.getAuthTag(), encrypted]), {
        mode: 0o600,
        flag: 'wx',
      });
      renameSync(temp, this.file);
    } finally {
      rmSync(temp, { force: true });
    }
  }
  read(): Credentials {
    const bytes = readFileSync(this.file);
    const cipher = createDecipheriv(
      'aes-256-gcm',
      this.key,
      bytes.subarray(0, 12),
    );
    cipher.setAuthTag(bytes.subarray(12, 28));
    return JSON.parse(
      Buffer.concat([
        cipher.update(bytes.subarray(28)),
        cipher.final(),
      ]).toString('utf8'),
    ) as Credentials;
  }
}

type Client = Pick<API, 'findUser' | 'sendMessage'>;
type Connector = {
  login: (credentials: Credentials) => Promise<Client>;
  loginQR: (
    options: object,
    callback: NonNullable<Parameters<Zalo['loginQR']>[1]>,
  ) => Promise<Client>;
};
function connect() {
  return new Zalo({ logging: false, checkUpdate: false, selfListen: false });
}
type State =
  | 'offline'
  | 'saved'
  | 'starting'
  | 'waiting'
  | 'scanned'
  | 'connected'
  | 'expired'
  | 'declined'
  | 'failed';
export class ZaloSender implements SmsSender {
  private state: State;
  private qr?: string;
  private epoch = 0;
  private version?: number;
  private abort?: () => unknown;
  private client?: Client;
  private pending?: Promise<Client>;
  constructor(
    private readonly vault: ZaloVault,
    private readonly factory: () => Connector = connect,
  ) {
    this.state = vault.exists() ? 'saved' : 'offline';
  }
  status() {
    return { state: this.state, qr: this.qr };
  }
  disconnect() {
    this.epoch++;
    this.abort?.();
    this.abort = undefined;
    this.pending = undefined;
    this.client = undefined;
    this.qr = undefined;
    this.state = 'offline';
    this.vault.clear();
  }
  start() {
    if (
      this.client ||
      this.pending ||
      this.vault.exists() ||
      ['starting', 'waiting', 'scanned'].includes(this.state)
    )
      throw new ConflictException('Hãy ngắt phiên cũ trước.');
    const epoch = ++this.epoch;
    this.state = 'starting';
    let credentials: Credentials | undefined;
    const timeout = setTimeout(() => {
      if (this.epoch === epoch) {
        this.epoch++;
        this.abort?.();
        this.qr = undefined;
        this.state = 'expired';
      }
    }, 120000);
    timeout.unref();
    void this.factory()
      .loginQR({ language: 'vi' }, (event) => {
        if (epoch !== this.epoch) {
          event.actions?.abort();
          return;
        }
        this.abort = event.actions?.abort;
        switch (event.type) {
          case Event.QRCodeGenerated:
            this.state = 'waiting';
            this.qr = event.data.image;
            break;
          case Event.QRCodeScanned:
            this.qr = undefined;
            this.state = 'scanned';
            break;
          case Event.QRCodeExpired:
          case Event.QRCodeDeclined:
            this.qr = undefined;
            this.state =
              event.type === Event.QRCodeExpired ? 'expired' : 'declined';
            event.actions.abort();
            break;
          case Event.GotLoginInfo:
            credentials = event.data;
            break;
        }
      })
      .then((client) => {
        if (epoch !== this.epoch) return;
        if (!credentials) throw new Error();
        this.vault.save(credentials);
        this.version = this.vault.version();
        this.client = client;
        this.state = 'connected';
      })
      .catch(() => {
        if (
          epoch === this.epoch &&
          this.state !== 'expired' &&
          this.state !== 'declined'
        )
          this.state = 'failed';
      })
      .finally(() => {
        clearTimeout(timeout);
        if (epoch === this.epoch) {
          this.qr = undefined;
          this.abort = undefined;
        }
      });
    return this.status();
  }
  async restore() {
    if (
      this.client &&
      this.version === this.vault.version() &&
      this.version !== undefined
    )
      return this.client;
    this.client = undefined;
    if (this.pending) return this.pending;
    if (!this.vault.exists()) throw new ServiceUnavailableException();
    const epoch = this.epoch;
    const version = this.vault.version();
    this.pending = Promise.resolve()
      .then(() => this.factory().login(this.vault.read()))
      .then((client) => {
        if (
          epoch !== this.epoch ||
          !version ||
          version !== this.vault.version()
        )
          throw new Error();
        this.version = version;
        this.state = 'connected';
        this.client = client;
        return client;
      })
      .catch(() => {
        if (epoch === this.epoch) this.state = 'failed';
        throw new ServiceUnavailableException('Phiên Zalo chưa kết nối được.');
      })
      .finally(() => {
        if (epoch === this.epoch) this.pending = undefined;
      });
    return this.pending;
  }
  async sendOtp(phone: string, code: string) {
    if (!/^\+84[35789]\d{8}$/.test(phone) || !/^\d{6}$/.test(code))
      throw new ServiceUnavailableException();
    const epoch = this.epoch;
    const client = await this.restore();
    try {
      const user = await client.findUser(phone.slice(1));
      if (
        epoch !== this.epoch ||
        this.version !== this.vault.version() ||
        !user?.uid ||
        !/^\d+$/.test(user.uid)
      )
        throw new Error();
      const sent = await client.sendMessage(
        'TravelGo · Mã xác minh của bạn là ' +
          code +
          '. Mã có hiệu lực 5 phút. Không chia sẻ mã với bất kỳ ai. Nếu bạn không yêu cầu mã, hãy bỏ qua tin này.',
        user.uid,
        ThreadType.User,
      );
      if (!sent.message?.msgId) throw new Error();
    } catch {
      if (epoch === this.epoch) {
        this.client = undefined;
        this.state = 'saved';
      }
      throw new ServiceUnavailableException('Không thể gửi mã qua Zalo.');
    }
  }
}
