import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CatalogueController } from './catalogue.controller.js';
import { Destination } from './destination.entity.js';
import { Place } from './place.entity.js';

@Module({
  imports: [TypeOrmModule.forFeature([Destination, Place])],
  controllers: [CatalogueController],
})
export class CatalogueModule {}
