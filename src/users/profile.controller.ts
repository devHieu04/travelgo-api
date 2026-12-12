import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  NotFoundException,
  Patch,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Repository } from 'typeorm';
import { displayNameFrom } from '../auth/auth.controller.js';
import { CurrentUserId } from '../auth/auth.decorators.js';
import { User } from './user.entity.js';

@Controller('me')
export class ProfileController {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
  ) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  read(@CurrentUserId() userId: string) {
    return this.findProfile(userId);
  }

  @Patch()
  @Header('Cache-Control', 'no-store')
  async update(@CurrentUserId() userId: string, @Body() body: unknown) {
    if (
      typeof body !== 'object' ||
      body === null ||
      Array.isArray(body) ||
      Object.keys(body).length !== 1 ||
      !('displayName' in body)
    ) {
      throw new BadRequestException('Chỉ chấp nhận trường họ và tên.');
    }
    const displayName = displayNameFrom(body.displayName);
    const updated = await this.users.update({ id: userId }, { displayName });
    if (!updated.affected) throw new NotFoundException('Không tìm thấy hồ sơ.');
    return this.findProfile(userId);
  }

  private async findProfile(id: string) {
    const user = await this.users.findOne({
      where: { id },
      select: { id: true, displayName: true, phone: true, avatarUrl: true },
    });
    if (!user) throw new NotFoundException('Không tìm thấy hồ sơ.');
    return {
      id: user.id,
      displayName: user.displayName,
      phone: user.phone,
      avatarUrl: user.avatarUrl,
    };
  }
}
