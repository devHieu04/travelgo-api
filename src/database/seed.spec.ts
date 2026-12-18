import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  CATALOGUE_MEDIA_BASE,
  destinationCoverUrl,
} from './catalogue-images.js';
import { Region } from './enums.js';
import { DESTINATIONS, HOLIDAYS, TEMPLATES } from './seed-data.js';
import { stableId } from './seed.js';

describe('seed data', () => {
  it('builds stable RFC 4122 style UUIDs', () => {
    expect(stableId('place:da-nang:my-khe')).toBe(
      stableId('place:da-nang:my-khe'),
    );
    expect(stableId('a')).not.toBe(stableId('b'));
    expect(stableId('a')).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });

  it('covers all three regions and has an overnight opening slot', () => {
    expect(new Set(DESTINATIONS.map((d) => d.region))).toEqual(
      new Set(Object.values(Region)),
    );
    const overnight = DESTINATIONS.flatMap((d) => d.places).some(
      (p) => p.hours && p.hours !== 'always' && p.hours.close <= p.hours.open,
    );
    expect(overnight).toBe(true);
  });

  it('only references places of the template destination', () => {
    for (const template of TEMPLATES) {
      const destination = DESTINATIONS.find(
        (d) => d.key === template.destination,
      );
      expect(destination).toBeDefined();
      expect(template.days.length).toBeGreaterThan(0);
      for (const day of template.days)
        for (const [time, ref] of day) {
          expect(time).toMatch(/^\d{2}:\d{2}$/);
          // Khoá viết thường có gạch nối là địa điểm; còn lại là tiêu đề tự do.
          if (/^[a-z0-9-]+$/.test(ref))
            expect(destination!.places.map((p) => p.key)).toContain(ref);
        }
    }
  });

  it('gives every holiday a source and a valid range', () => {
    for (const holiday of HOLIDAYS) {
      expect(holiday.sourceUrl).toMatch(/^https:\/\//);
      expect(holiday.endsOn >= holiday.startsOn).toBe(true);
      expect(holiday.surchargePercentMin).toBeLessThanOrEqual(
        holiday.surchargePercentMax,
      );
    }
  });
});

describe('catalogue images', () => {
  const root = join(import.meta.dirname, '..', '..');
  const credits = readFileSync(
    join(root, 'public', 'catalogue', 'CREDITS.md'),
    'utf8',
  );
  const migration = readFileSync(
    join(import.meta.dirname, 'migrations', '1797609675424-CatalogueImages.ts'),
    'utf8',
  );

  it('has a credited photo for every seeded destination and place', () => {
    const files = [
      ...DESTINATIONS.map((d) => `destinations/${d.key}.jpg`),
      ...DESTINATIONS.flatMap((d) =>
        d.places.map((p) => `places/${p.key}.jpg`),
      ),
    ];
    // Ảnh địa điểm đặt theo khoá: khoá phải không trùng giữa các điểm đến.
    expect(new Set(files).size).toBe(files.length);
    for (const file of files) {
      expect(existsSync(join(root, 'public', 'catalogue', file))).toBe(true);
      expect(credits).toContain(`| ${file} |`);
    }
    expect(destinationCoverUrl('hoi-an')).toMatch(
      /^https:\/\/.+\/media\/catalogue\/destinations\/hoi-an\.jpg$/,
    );
  });

  it('fills existing databases with the same seeded place IDs', () => {
    for (const destination of DESTINATIONS) {
      expect(migration).toContain(`'${destination.key}'`);
      for (const place of destination.places)
        expect(migration).toContain(
          `['${stableId(`place:${destination.key}:${place.key}`)}', '${place.key}']`,
        );
    }
    expect(migration).toContain(`'${CATALOGUE_MEDIA_BASE}'`);
  });
});
