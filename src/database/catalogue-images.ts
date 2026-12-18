/**
 * Ảnh danh mục tự host: tệp ở public/catalogue, API phục vụ dưới /media
 * (xem main.ts). Nguồn và giấy phép từng ảnh ở public/catalogue/CREDITS.md.
 * Dùng địa chỉ tuyệt đối vì app chỉ hiện ảnh https://, kể cả khi chạy API local.
 */
export const CATALOGUE_MEDIA_BASE =
  'https://travelgo-api.duyhieulab.com/media/catalogue';

export const destinationCoverUrl = (destinationKey: string) =>
  `${CATALOGUE_MEDIA_BASE}/destinations/${destinationKey}.jpg`;

export const placeImageUrl = (placeKey: string) =>
  `${CATALOGUE_MEDIA_BASE}/places/${placeKey}.jpg`;
