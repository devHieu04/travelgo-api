import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  Headers,
  NotFoundException,
  Patch,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Repository } from 'typeorm';
import { TestAuthService } from '../auth/test-auth.service.js';
import { User } from './user.entity.js';

@Controller('me')
export class TestProfileController {
  constructor(
    private readonly auth: TestAuthService,
    @InjectRepository(User) private readonly users: Repository<User>,
  ) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  read(@Headers('authorization') authorization: string | undefined) {
    return this.findProfile(this.auth.userIdFor(authorization));
  }

  @Patch()
  @Header('Cache-Control', 'no-store')
  async update(
    @Headers('authorization') authorization: string | undefined,
    @Body() body: unknown,
  ) {
    const id = this.auth.userIdFor(authorization);
    if (
      typeof body !== 'object' ||
      body === null ||
      Array.isArray(body) ||
      Object.keys(body).length !== 1 ||
      !('displayName' in body) ||
      typeof body.displayName !== 'string'
    ) {
      throw new BadRequestException('Chỉ chấp nhận trường họ và tên.');
    }
    const displayName = body.displayName.trim();
    if (!displayName || Array.from(displayName).length > 100) {
      throw new BadRequestException('Họ và tên phải có từ 1 đến 100 ký tự.');
    }
    const updated = await this.users.update({ id }, { displayName });
    if (!updated.affected) throw new NotFoundException('Không tìm thấy hồ sơ.');
    return this.findProfile(id);
  }

  private async findProfile(id: string) {
    const user = await this.users.findOne({
      where: { id },
      select: { id: true, displayName: true, avatarUrl: true },
    });
    if (!user) throw new NotFoundException('Không tìm thấy hồ sơ.');
    return {
      id: user.id,
      displayName: user.displayName,
      avatarUrl: user.avatarUrl,
    };
  }
}
