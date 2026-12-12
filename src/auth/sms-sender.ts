import { Logger } from '@nestjs/common';
import { maskPhone } from './phone.js';

/** Gửi tin nhắn OTP. Mỗi nhà cung cấp SMS là một cài đặt của interface này. */
export abstract class SmsSender {
  abstract sendOtp(phone: string, code: string): Promise<void>;
}

/**
 * Chỉ dùng khi phát triển và kiểm thử: không gửi SMS, in mã ra log server.
 * Bị từ chối khi NODE_ENV=production (xem `createSmsSender`).
 */
export class LogSmsSender extends SmsSender {
  private readonly logger = new Logger('SmsSender');

  sendOtp(phone: string, code: string): Promise<void> {
    this.logger.warn(
      `[dev] Mã OTP cho ${maskPhone(phone)} (${phone}): ${code}`,
    );
    return Promise.resolve();
  }
}

/** Chưa cấu hình nhà cung cấp: mọi yêu cầu gửi mã trả 503 SMS_UNAVAILABLE. */
export class DisabledSmsSender extends SmsSender {
  sendOtp(): Promise<void> {
    return Promise.reject(new Error('SMS provider is not configured'));
  }
}

/**
 * SMS_PROVIDER: `log` (mặc định ngoài production) hoặc `none` (mặc định ở
 * production cho tới khi chọn nhà cung cấp SMS thật).
 */
export function createSmsSender(env: NodeJS.ProcessEnv): SmsSender {
  const production = env.NODE_ENV === 'production';
  const provider = env.SMS_PROVIDER ?? (production ? 'none' : 'log');
  if (provider === 'none') {
    new Logger('SmsSender').warn(
      'Chưa cấu hình SMS_PROVIDER: đăng nhập bằng OTP sẽ trả 503.',
    );
    return new DisabledSmsSender();
  }
  if (provider === 'log') {
    if (production) {
      throw new Error(
        'SMS_PROVIDER=log chỉ dùng khi phát triển. Cấu hình nhà cung cấp SMS cho production.',
      );
    }
    return new LogSmsSender();
  }
  throw new Error(`SMS_PROVIDER "${provider}" chưa được hỗ trợ.`);
}
