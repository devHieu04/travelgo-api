import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Điền ảnh cho danh mục mẫu đã có trong database: seed chỉ chạy một lần trên
 * server nên dữ liệu cũ cần migration này. Chỉ điền ô còn trống, không đè ảnh
 * nhóm vận hành đã đổi. Tệp ảnh ở public/catalogue, nguồn ở CREDITS.md.
 */
const BASE = 'https://travelgo-api.duyhieulab.com/media/catalogue';

const DESTINATIONS = [
  'da-nang',
  'hoi-an',
  'da-lat',
  'ha-noi',
  'sa-pa',
  'ho-chi-minh',
  'phu-quoc',
];

// [ID địa điểm do seed tạo (stableId), khoá ảnh]
const PLACES: [string, string][] = [
  ['ef1db45e-3bb2-5b32-b90c-8511c16c2e1a', 'my-khe'],
  ['ea3c11af-3a5e-51f2-8685-8730339c60af', 'ba-na'],
  ['9c02c828-e52d-5182-8c18-cee1c4c7bd22', 'nam-danh'],
  ['ab7ad3f4-6fe4-58d7-b5d9-fa3e671135ad', 'ut-tich'],
  ['ce0baf8b-7245-557f-b7da-bfcfd3577603', 'sala'],
  ['6717374f-da41-5f17-94ec-e5e56fd0bac3', 'cho-han'],
  ['8174dd45-68bf-5ab3-82d2-8a324f323dd2', 'cau-rong'],
  ['eb5005ad-4f2b-5e40-aa70-5f54e052813f', 'pho-co'],
  ['4692ae2b-0b80-5e1d-aaad-5fe3dbca8ebf', 'cho-dem'],
  ['ba08d338-3a33-5f96-b011-7081160f15a3', 'pho-cu'],
  ['c1c6da2b-ff36-55c7-8601-f7e3650e658a', 'cao-lau'],
  ['3d37882d-eaa9-5fa5-98f5-e3861b6b4d9d', 'an-bang'],
  ['9c01b5da-04a9-59ad-8e4a-a193fc72bbc5', 'ho-xuan-huong'],
  ['d5b6f546-fd66-581c-b3f7-6576d703da25', 'cho-dem-da-lat'],
  ['659d3727-02ab-57f0-9add-79ffd9fea39d', 'lang-bian'],
  ['8708b116-5788-525b-b8df-029ce61ecfe8', 'lau-ga'],
  ['0719759b-f590-503a-bd0b-c732578f34cf', 'ho-guom'],
  ['79b00896-1349-53f5-a727-b918b4c3aeca', 'van-mieu'],
  ['56d10dc9-e2b9-5fc4-8719-64d7df043a68', 'bun-cha'],
  ['508b28b8-b010-53a2-8ac7-d1aff7b2c22e', 'cafe-giang'],
  ['0694f6c2-121b-57fa-9590-02a190aec3e4', 'fansipan'],
  ['d2649ee9-6c5f-5bc7-946f-73fa011e2475', 'cat-cat'],
  ['90ba113b-89b4-5460-9047-c9ef0444f22e', 'ben-thanh'],
  ['efca0ad0-4b6d-5405-a262-d46e71bcf7c9', 'bui-vien'],
  ['be6b3dd4-8b1b-5fd1-933d-e8f9d2e33fd0', 'com-tam'],
  ['b404ed58-a790-57a0-a7ca-dab18f1ba3e2', 'bai-sao'],
  ['ba4033a8-a5a5-515a-aa74-46e6d28addbb', 'cho-dem-pq'],
];

export class CatalogueImages1797609675424 implements MigrationInterface {
  name = 'CatalogueImages1797609675424';

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const slug of DESTINATIONS)
      await queryRunner.query(
        'UPDATE "destinations" SET "cover_image_url" = $1 WHERE "slug" = $2 AND "cover_image_url" IS NULL',
        [`${BASE}/destinations/${slug}.jpg`, slug],
      );
    for (const [id, key] of PLACES)
      await queryRunner.query(
        'UPDATE "places" SET "image_url" = $1 WHERE "id" = $2 AND "image_url" IS NULL',
        [`${BASE}/places/${key}.jpg`, id],
      );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'UPDATE "destinations" SET "cover_image_url" = NULL WHERE "cover_image_url" LIKE $1',
      [`${BASE}/destinations/%`],
    );
    await queryRunner.query(
      'UPDATE "places" SET "image_url" = NULL WHERE "image_url" LIKE $1',
      [`${BASE}/places/%`],
    );
  }
}
