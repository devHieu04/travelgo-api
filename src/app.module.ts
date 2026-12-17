import {
  AdminController,
  ReportsController,
} from './admin/admin.controller.js';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { AuthModule } from './auth/auth.module.js';
import { buildDatabaseOptions } from './database/database.config.js';
import { CatalogueModule } from './places/catalogue.module.js';
import { TripsModule } from './trips/trips.module.js';
import { UsersModule } from './users/users.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    // ConfigModule đã nạp .env vào process.env trước khi factory này chạy.
    TypeOrmModule.forRootAsync({
      useFactory: () => buildDatabaseOptions(process.env),
    }),
    AuthModule,
    UsersModule,
    CatalogueModule,
    TripsModule,
  ],
  controllers: [AppController, AdminController, ReportsController],
  providers: [AppService],
})
export class AppModule {}
