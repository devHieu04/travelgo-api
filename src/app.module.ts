import { Module } from '@nestjs/common';
import { ConditionalModule, ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { testAuthEnabled, TestAuthModule } from './auth/test-auth.module.js';
import { buildDatabaseOptions } from './database/database.config.js';
import { CatalogueModule } from './places/catalogue.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    // ConfigModule đã nạp .env vào process.env trước khi factory này chạy.
    TypeOrmModule.forRootAsync({
      useFactory: () => buildDatabaseOptions(process.env),
    }),
    ConditionalModule.registerWhen(TestAuthModule, testAuthEnabled),
    CatalogueModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
