import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TripItemsController } from '../trips/trip-items.controller.js';
import { TripItemsService } from '../trips/trip-items.service.js';
import { TripsController } from '../trips/trips.controller.js';
import { TripsService } from '../trips/trips.service.js';
import { TestProfileController } from '../users/test-profile.controller.js';
import { User } from '../users/user.entity.js';
import { TestAuthController } from './test-auth.controller.js';
import { TestAuthService } from './test-auth.service.js';

export function testAuthEnabled(env: NodeJS.ProcessEnv): boolean {
  return env.NODE_ENV === 'test' && env.TRAVELGO_TEST_AUTH_ENABLED === 'true';
}

@Module({
  imports: [TypeOrmModule.forFeature([User])],
  controllers: [TestAuthController, TestProfileController, TripsController, TripItemsController],
  providers: [TestAuthService, TripsService, TripItemsService],
  exports: [TestAuthService],
})
export class TestAuthModule {}
