import { Check, Column, Entity, Index } from 'typeorm';
import { BaseRecord } from '../database/base.entity.js';

/**
 * Một lần gửi mã OTP tới số điện thoại. Mã chỉ lưu dạng HMAC (không lưu mã
 * gốc). Mỗi lần gửi tạo một dòng mới; dòng cũ còn hạn của cùng số bị vô
 * hiệu khi gửi lại. Dùng xong thì đặt `consumed_at`.
 */
@Entity('auth_otp_challenges')
@Index('idx_auth_otp_challenges_phone_created', ['phone', 'createdAt'])
@Check('chk_auth_otp_challenges_attempts', `"attempts" >= 0`)
export class AuthOtpChallenge extends BaseRecord {
  /** Số điện thoại dạng E.164, ví dụ +84901234567. */
  @Column({ type: 'varchar', length: 20 })
  phone!: string;

  /** HMAC-SHA256 của mã, dạng hex. */
  @Column({ type: 'char', length: 64 })
  codeHash!: string;

  @Column({ type: 'smallint', default: 0 })
  attempts!: number;

  @Column({ type: 'timestamptz' })
  expiresAt!: Date;

  @Column({ type: 'timestamptz', nullable: true })
  consumedAt!: Date | null;
}
