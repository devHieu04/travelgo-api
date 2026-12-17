import { Check, Column, Entity } from 'typeorm';
import { BaseRecord } from '../database/base.entity.js';
import { UserRole } from '../database/enums.js';

/**
 * Tài khoản đăng nhập. Demo hiện đăng nhập bằng OTP số điện thoại nên
 * `phone` là định danh chính; `email` để dành cho cách đăng nhập khác.
 * Bảng OTP / phiên đăng nhập sẽ thêm ở PR auth.
 */
@Entity('users')
@Check('chk_users_contact', `"phone" IS NOT NULL OR "email" IS NOT NULL`)
@Check(
  'chk_users_bank_complete',
  `("bank_bin" IS NULL) = ("bank_account_number" IS NULL) AND ("bank_bin" IS NULL) = ("bank_account_name" IS NULL)`,
)
export class User extends BaseRecord {
  @Column({ type: 'varchar', length: 100 })
  displayName!: string;
  @Column({ type: 'timestamptz', nullable: true }) disabledAt!: Date | null;

  /** Số điện thoại dạng E.164, ví dụ +84901234567. */
  @Column({ type: 'varchar', length: 20, unique: true, nullable: true })
  phone!: string | null;

  /** Lưu chữ thường; ứng dụng chuẩn hoá trước khi ghi. */
  @Column({ type: 'varchar', length: 254, unique: true, nullable: true })
  email!: string | null;

  @Column({ type: 'text', nullable: true })
  avatarUrl!: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  consentAt!: Date | null;

  @Column({ type: 'varchar', length: 32, nullable: true })
  consentVersion!: string | null;

  /**
   * Tài khoản nhận tiền để bạn cùng chuyến quét VietQR khi quyết toán.
   * `bank_bin` là mã BIN 6 số theo NAPAS; tên chủ tài khoản viết hoa không dấu.
   * App không chuyển tiền và không kết nối ngân hàng.
   */
  @Column({ type: 'char', length: 6, nullable: true })
  bankBin!: string | null;

  @Column({ type: 'varchar', length: 19, nullable: true })
  bankAccountNumber!: string | null;

  @Column({ type: 'varchar', length: 50, nullable: true })
  bankAccountName!: string | null;

  @Column({
    type: 'enum',
    enum: UserRole,
    enumName: 'user_role',
    default: UserRole.User,
  })
  role!: UserRole;
}
