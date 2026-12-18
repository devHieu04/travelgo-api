import 'dotenv/config';
import { createHash } from 'node:crypto';
import { DataSource, In, IsNull, type EntityManager } from 'typeorm';
import { ItineraryTemplateItem } from '../itinerary-templates/itinerary-template-item.entity.js';
import { ItineraryTemplate } from '../itinerary-templates/itinerary-template.entity.js';
import { Destination } from '../places/destination.entity.js';
import { HolidayPeriod } from '../places/holiday-period.entity.js';
import { PlaceOpeningHour } from '../places/place-opening-hour.entity.js';
import { Place } from '../places/place.entity.js';
import { destinationCoverUrl, placeImageUrl } from './catalogue-images.js';
import { buildDatabaseOptions } from './database.config.js';
import { TemplateStatus } from './enums.js';
import { DESTINATIONS, HOLIDAYS, TEMPLATES } from './seed-data.js';

// Các nguồn giới thiệu điểm đến, không xác nhận giá và khung giờ mẫu.
const sources: Record<string, string> = {
  'Cầu Rồng': 'https://danangfantasticity.com/cay-cau-da-nang/cau-rong',
  'Phố cổ Hội An': 'https://whc.unesco.org/en/list/948/',
};

/** UUID cố định từ một khoá, để chạy seed nhiều lần vẫn ra cùng ID. */
export function stableId(key: string): string {
  const hex = createHash('sha1').update(`travelgo-seed:${key}`).digest('hex');
  const variant = ((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/** Điền ảnh địa điểm khi còn trống, kể cả địa điểm đã được xác minh. */
function fillPlaceImage(manager: EntityManager, placeId: string, key: string) {
  return manager.update(
    Place,
    { id: placeId, imageUrl: IsNull() },
    { imageUrl: placeImageUrl(key) },
  );
}

export async function seed(manager: EntityManager) {
  const placeIds = new Map<string, string>();
  for (const destination of DESTINATIONS) {
    const destinationId = stableId(`destination:${destination.key}`);
    await manager.upsert(
      Destination,
      {
        id: destinationId,
        slug: destination.key,
        name: destination.name,
        region: destination.region,
        province: destination.province,
        description: destination.description,
        latitude: destination.latitude,
        longitude: destination.longitude,
      },
      ['id'],
    );
    // Chỉ điền ảnh khi còn trống: không đè ảnh nhóm vận hành đã đổi.
    await manager.update(
      Destination,
      { id: destinationId, coverImageUrl: IsNull() },
      { coverImageUrl: destinationCoverUrl(destination.key) },
    );
    for (const place of destination.places) {
      const placeId = stableId(`place:${destination.key}:${place.key}`);
      placeIds.set(`${destination.key}:${place.key}`, placeId);
      const current = await manager.findOneBy(Place, { id: placeId });
      if (current?.sourceUrl || current?.dataVerifiedAt) {
        await fillPlaceImage(manager, placeId, place.key);
        continue;
      }
      await manager.upsert(
        Place,
        {
          id: placeId,
          sourceUrl: sources[place.name] ?? null,
          destinationId,
          kind: place.kind,
          name: place.name,
          address: place.address,
          latitude: place.latitude,
          longitude: place.longitude,
          priceMin: place.priceMin,
          priceMax: place.priceMax,
          typicalDurationMinutes: place.durationMinutes,
        },
        ['id'],
      );
      await fillPlaceImage(manager, placeId, place.key);
      await manager.delete(PlaceOpeningHour, { placeId });
      if (place.hours) {
        const [opensAt, closesAt] =
          place.hours === 'always'
            ? ['00:00', '00:00']
            : [place.hours.open, place.hours.close];
        await manager.insert(
          PlaceOpeningHour,
          [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({
            id: stableId(`hours:${placeId}:${weekday}`),
            placeId,
            weekday,
            opensAt,
            closesAt,
          })),
        );
      }
    }
  }

  const now = new Date();
  for (const template of TEMPLATES) {
    const templateId = stableId(`template:${template.key}`);
    await manager.upsert(
      ItineraryTemplate,
      {
        id: templateId,
        destinationId: stableId(`destination:${template.destination}`),
        slug: template.key,
        title: template.title,
        daysCount: template.days.length,
        summary: template.summary,
        estCostPerPerson: template.estCostPerPerson,
        status: TemplateStatus.Published,
        publishedAt: now,
        lastReviewedAt: now,
      },
      ['id'],
    );
    const items = template.days.flatMap((day, dayOffset) =>
      day.map(([startTime, ref, minutes, cost], position) => {
        const placeId = placeIds.get(`${template.destination}:${ref}`) ?? null;
        const place = DESTINATIONS.find(
          (d) => d.key === template.destination,
        )?.places.find((candidate) => candidate.key === ref);
        return {
          id: stableId(
            `template-item:${template.key}:${dayOffset + 1}:${position + 1}`,
          ),
          templateId,
          dayIndex: dayOffset + 1,
          position: position + 1,
          placeId,
          title: place?.name ?? ref,
          startTime,
          durationMinutes: minutes,
          estCostPerPerson: cost,
        };
      }),
    );
    await manager.upsert(ItineraryTemplateItem, items, ['id']);
    // Mục đã bỏ khỏi mẫu ở lần seed trước.
    const keep = items.map((item) => item.id);
    const stale = await manager.find(ItineraryTemplateItem, {
      where: { templateId },
      select: { id: true },
    });
    const staleIds = stale.map((s) => s.id).filter((id) => !keep.includes(id));
    if (staleIds.length)
      await manager.delete(ItineraryTemplateItem, { id: In(staleIds) });
  }

  for (const holiday of HOLIDAYS) {
    await manager.upsert(
      HolidayPeriod,
      {
        id: stableId(`holiday:${holiday.key}`),
        name: holiday.name,
        startsOn: holiday.startsOn,
        endsOn: holiday.endsOn,
        surchargePercentMin: holiday.surchargePercentMin,
        surchargePercentMax: holiday.surchargePercentMax,
        note: holiday.note,
        sourceUrl: holiday.sourceUrl,
      },
      ['id'],
    );
  }

  return {
    destinations: DESTINATIONS.length,
    places: placeIds.size,
    templates: TEMPLATES.length,
    holidays: HOLIDAYS.length,
  };
}

async function main() {
  if (
    process.env.NODE_ENV === 'production' &&
    process.env.SEED_ALLOW_PRODUCTION !== 'true'
  ) {
    throw new Error(
      'Không seed dữ liệu mẫu vào production. Đặt SEED_ALLOW_PRODUCTION=true nếu thật sự cần.',
    );
  }
  const dataSource = new DataSource(buildDatabaseOptions(process.env));
  await dataSource.initialize();
  try {
    const counts = await dataSource.transaction((manager) => seed(manager));
    console.log('Đã seed:', counts);
  } finally {
    await dataSource.destroy();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await main();
}
