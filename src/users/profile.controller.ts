import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  NotFoundException,
  Patch,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import type { DataSource } from 'typeorm';
import { displayNameFrom } from '../auth/auth.controller.js';
import { CurrentUserId } from '../auth/auth.decorators.js';
import { TripStatus } from '../database/enums.js';
import { loadLedger } from '../expenses/load-ledger.js';
import { TripMember } from '../trips/trip-member.entity.js';
import { bankOf, parseBankAccount } from './bank.js';
import { User } from './user.entity.js';

@Controller('me')
export class ProfileController {
  constructor(@InjectDataSource() private readonly db: DataSource) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  read(@CurrentUserId() userId: string) {
    return this.findProfile(userId);
  }

  /**
   * Sửa tên hiển thị và/hoặc tài khoản nhận tiền (`bank`, `null` để xoá).
   * Đổi tên cũng đổi tên ở các chuyến đang dùng đúng tên cũ.
   */
  @Patch()
  @Header('Cache-Control', 'no-store')
  async update(@CurrentUserId() userId: string, @Body() body: unknown) {
    if (
      typeof body !== 'object' ||
      body === null ||
      Array.isArray(body) ||
      Object.keys(body).length === 0 ||
      Object.keys(body).some(
        (key) => !['displayName', 'bank', 'avatarUrl'].includes(key),
      )
    ) {
      throw new BadRequestException(
        'Chỉ sửa được họ tên, ảnh đại diện và tài khoản nhận tiền.',
      );
    }
    const input = body as Record<string, unknown>;
    const displayName =
      'displayName' in input ? displayNameFrom(input.displayName) : undefined;
    const bank = 'bank' in input ? parseBankAccount(input.bank) : undefined;
    await this.db.transaction(async (manager) => {
      const user = await manager.findOneBy(User, { id: userId });
      if (!user) throw new NotFoundException('Không tìm thấy hồ sơ.');
      const changes: Partial<User> = {};
      if ('avatarUrl' in input) {
        const url = input.avatarUrl;
        if (url === null) changes.avatarUrl = null;
        else if (
          typeof url === 'string' &&
          url.length <= 2048 &&
          url.startsWith('https://') &&
          URL.canParse(url) &&
          !new URL(url).username &&
          !new URL(url).password
        )
          changes.avatarUrl = url;
        else throw new BadRequestException('Ảnh cần đường dẫn HTTPS hợp lệ.');
      }
      if (displayName !== undefined) {
        changes.displayName = displayName;
        await manager.update(
          TripMember,
          { userId, displayName: user.displayName },
          { displayName },
        );
      }
      if (bank !== undefined) {
        changes.bankBin = bank?.bin ?? null;
        changes.bankAccountNumber = bank?.accountNumber ?? null;
        changes.bankAccountName = bank?.accountName ?? null;
      }
      await manager.update(User, { id: userId }, changes);
    });
    return this.findProfile(userId);
  }

  /** Thống kê cho trang cá nhân (FE-13). */
  @Get('stats')
  @Header('Cache-Control', 'no-store')
  async stats(@CurrentUserId() userId: string) {
    const memberships = await this.db.manager.find(TripMember, {
      where: { userId },
      relations: { trip: true },
    });
    const today = new Date().toISOString().slice(0, 10);
    let completed = 0;
    let upcoming = 0;
    let totalPaid = 0n;
    for (const membership of memberships) {
      const { trip } = membership;
      if (membership.removedAt || trip.status === TripStatus.Cancelled)
        continue;
      if (trip.startDate) {
        const end = new Date(`${trip.startDate}T00:00:00Z`);
        end.setUTCDate(end.getUTCDate() + trip.daysCount - 1);
        if (end.toISOString().slice(0, 10) < today) completed++;
        else upcoming++;
      } else upcoming++;
      const { balances } = await loadLedger(this.db.manager, trip.id);
      totalPaid += balances.get(membership.id)?.paid ?? 0n;
    }
    return {
      tripCount: memberships.filter((m) => !m.removedAt).length,
      upcomingTripCount: upcoming,
      completedTripCount: completed,
      totalPaid: Number(totalPaid),
    };
  }

  private async findProfile(id: string) {
    const user = await this.db.manager.findOneBy(User, { id });
    if (!user) throw new NotFoundException('Không tìm thấy hồ sơ.');
    return {
      id: user.id,
      displayName: user.displayName,
      phone: user.phone,
      avatarUrl: user.avatarUrl,
      bank: bankOf(user),
    };
  }
}
