import {
  BadRequestException,
  Controller,
  Get,
  Header,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Query,
  ServiceUnavailableException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Repository } from 'typeorm';
import { Public } from '../auth/auth.decorators.js';
import { PlaceKind } from '../database/enums.js';
import { Destination } from './destination.entity.js';
import { Place } from './place.entity.js';

const uuid = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;
const filters = new Set(['q', 'destinationId', 'kind', 'limit', 'offset']);

function numberFilter(
  value: unknown,
  fallback: number,
  min: number,
  max: number,
): number {
  if (value === undefined) return fallback;
  if (
    typeof value !== 'string' ||
    !/^\d{1,9}$/.test(value) ||
    Number(value) < min ||
    Number(value) > max
  ) {
    throw new BadRequestException('Giá trị phân trang không hợp lệ.');
  }
  return Number(value);
}

function summary(place: Place) {
  return {
    id: place.id,
    name: place.name,
    rating: place.rating ?? undefined,
    description: place.description ?? undefined,
    sourceUrl: place.sourceUrl,
    dataVerifiedAt: place.dataVerifiedAt,
    kind: place.kind,
    destinationId: place.destinationId,
    destinationName: place.destination.name,
    address: place.address,
    latitude: place.latitude,
    longitude: place.longitude,
    priceMin: place.priceMin,
    priceMax: place.priceMax,
    typicalDurationMinutes: place.typicalDurationMinutes,
    imageUrl: place.imageUrl,
    openingHours: (place.openingHours ?? [])
      .map(({ weekday, opensAt, closesAt }) => ({ weekday, opensAt, closesAt }))
      .sort(
        (a, b) => a.weekday - b.weekday || a.opensAt.localeCompare(b.opensAt),
      ),
  };
}

@Public()
@Controller()
export class CatalogueController {
  constructor(
    @InjectRepository(Destination)
    private readonly destinations: Repository<Destination>,
    @InjectRepository(Place) private readonly places: Repository<Place>,
  ) {}

  @Get('destinations')
  @Header('Access-Control-Allow-Origin', '*')
  async listDestinations() {
    try {
      return await this.destinations.find({
        select: {
          id: true,
          slug: true,
          name: true,
          region: true,
          province: true,
          coverImageUrl: true,
        },
        order: { name: 'ASC', id: 'ASC' },
      });
    } catch {
      throw new ServiceUnavailableException(
        'Danh mục tạm thời không khả dụng.',
      );
    }
  }

  @Get('places')
  @Header('Access-Control-Allow-Origin', '*')
  async listPlaces(@Query() input: Record<string, unknown>) {
    const { q, destinationId, kind } = input;
    if (
      Object.keys(input).some((key) => !filters.has(key)) ||
      (q !== undefined && (typeof q !== 'string' || q.length > 120)) ||
      (destinationId !== undefined &&
        (typeof destinationId !== 'string' || !uuid.test(destinationId))) ||
      (kind !== undefined &&
        !Object.values(PlaceKind).includes(kind as PlaceKind))
    ) {
      throw new BadRequestException('Bộ lọc địa điểm không hợp lệ.');
    }
    const limit = numberFilter(input.limit, 20, 1, 100);
    const offset = numberFilter(input.offset, 0, 0, 1_000_000);
    try {
      const query = this.places
        .createQueryBuilder('place')
        .innerJoinAndSelect('place.destination', 'destination')
        .leftJoinAndSelect('place.openingHours', 'hours');
      if (typeof q === 'string' && q.trim()) {
        query.andWhere(
          '(place.name ILIKE :term OR destination.name ILIKE :term OR place.address ILIKE :term OR place.description ILIKE :term)',
          { term: `%${q.trim().replace(/[\\%_]/g, '\\$&')}%` },
        );
      }
      if (destinationId)
        query.andWhere('place.destinationId = :destinationId', {
          destinationId,
        });
      if (kind) query.andWhere('place.kind = :kind', { kind });
      const [items, total] = await query
        .orderBy('place.name', 'ASC')
        .addOrderBy('place.id', 'ASC')
        .skip(offset)
        .take(limit)
        .getManyAndCount();
      return { items: items.map(summary), total, limit, offset };
    } catch {
      throw new ServiceUnavailableException(
        'Danh mục tạm thời không khả dụng.',
      );
    }
  }

  @Get('places/:placeId')
  @Header('Access-Control-Allow-Origin', '*')
  async place(@Param('placeId', ParseUUIDPipe) id: string) {
    let place: Place | null;
    try {
      place = await this.places.findOne({
        where: { id },
        relations: { destination: true, openingHours: true },
      });
    } catch {
      throw new ServiceUnavailableException(
        'Danh mục tạm thời không khả dụng.',
      );
    }
    if (!place)
      throw new NotFoundException('Không còn địa điểm này trong danh mục.');
    return {
      ...summary(place),
      sourceUrl: place.sourceUrl,
      dataVerifiedAt: place.dataVerifiedAt,
    };
  }
}
