import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from '../users/user.entity.js';
import { TestAuthController } from './test-auth.controller.js';
import { TestAuthService } from './test-auth.service.js';

export function testAuthEnabled(env: NodeJS.ProcessEnv): boolean {
  return env.NODE_ENV === 'test' && env.TRAVELGO_TEST_AUTH_ENABLED === 'true';
}

@Module({
  imports: [TypeOrmModule.forFeature([User])],
  controllers: [TestAuthController],
  providers: [TestAuthService],
  exports: [TestAuthService],
})
export class TestAuthModule {}
