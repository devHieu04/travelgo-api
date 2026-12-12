# TravelGo API

Backend của **TravelGo**, app giúp người "gánh team" lên lịch trình và ngân sách chung cho chuyến đi trong nước của nhóm bạn. App di động ở repo [travelgo-app](https://github.com/devHieu04/travelgo-app).

- NestJS 12 (ESM), TypeScript, Vitest, oxlint
- PostgreSQL + TypeORM, đổi schema bằng migration
- Thiết kế database: [docs/database.md](docs/database.md)

## Chạy trên máy

Cần Node 24 (`nvm use` đọc `.nvmrc`), Yarn 1 và Docker.

```bash
nvm use
yarn install
cp .env.example .env
yarn db:up            # Postgres 17 trong docker, cổng DB_PORT (mặc định 5432)
yarn migration:run
yarn seed             # dữ liệu mẫu: điểm đến, địa điểm, lịch trình mẫu, dịp lễ
yarn start:dev        # http://localhost:3000
```

Nếu máy đã có Postgres chạy ở 5432, đổi `DB_PORT` trong `.env` (ví dụ 5433) trước `yarn db:up`.

Khi phát triển, `SMS_PROVIDER=log` in mã OTP ra log của `yarn start:dev` (dòng `[dev] Mã OTP cho …`), nên đăng nhập được mà không cần gửi SMS thật.

### Biến môi trường

| Biến | Ý nghĩa |
|---|---|
| `PORT` | Cổng API (mặc định 3000) |
| `CORS_ORIGINS` | Origin của bản web được gọi API, cách nhau bằng dấu phẩy. App di động không cần |
| `AUTH_OTP_SECRET` | Khoá HMAC cho mã OTP, ≥ 32 ký tự. Bắt buộc khi production |
| `SMS_PROVIDER` | `log` (in mã ra log, chỉ khi phát triển) hoặc `none` (chưa gửi SMS, route gửi mã trả 503) |
| `DB_*` | Kết nối Postgres |

## API

Mọi route cần header `Authorization: Bearer <token>` trừ những route đánh dấu công khai.

| Nhóm | Route |
|---|---|
| Đăng nhập (công khai) | `POST /auth/otp`, `POST /auth/otp/verify`; `POST /auth/logout` |
| Hồ sơ | `GET /me`, `PATCH /me` (tên, tài khoản nhận tiền), `GET /me/stats` |
| Danh mục (công khai) | `GET /destinations`, `GET /places`, `GET /places/:placeId` |
| Chuyến | `GET/POST /trips`, `GET/PATCH /trips/:tripId`, `POST /trips/:tripId/copy`, `POST /trips/:tripId/leave` |
| Thành viên, link mời | `POST/PATCH/DELETE /trips/:tripId/members…`, `GET/POST/DELETE /trips/:tripId/invites…`, `GET /invites/:token` (xem trước), `POST /invites/accept`, `GET /i/:token` (trang mở app, công khai) |
| Lịch trình | `GET/POST/PATCH/DELETE /trips/:tripId/itinerary…`, `GET /trips/:tripId/itinerary-templates`, `POST /trips/:tripId/itinerary/from-template`, bình chọn và góp ý dưới `/trips/:tripId/itinerary/:itemId/` |
| Hành lý | `GET/POST/PATCH/DELETE /trips/:tripId/packing-items…` |
| Chi tiêu | `GET /trips/:tripId/budget`, `GET/POST/PATCH/DELETE /trips/:tripId/expenses…`, `GET/POST/DELETE /trips/:tripId/settlements…`, `GET /trips/:tripId/members/:memberId/payee` (tài khoản nhận VietQR) |
| Dịp lễ | `GET /trips/:tripId/holiday-advisories` |

## Lệnh

| Lệnh | Việc |
|---|---|
| `yarn start:dev` | Chạy API, tự tải lại khi sửa code |
| `yarn build` | Build ra `dist/` |
| `yarn test` / `yarn test:e2e` | Unit test / e2e (e2e cần database) |
| `yarn lint` / `yarn format` | oxlint / prettier |
| `yarn db:up` / `yarn db:down` | Bật / tắt Postgres trong docker |
| `yarn seed` | Nạp dữ liệu mẫu cho dev (chạy lại nhiều lần vẫn ra cùng dữ liệu; từ chối khi `NODE_ENV=production`) |
| `yarn migration:generate src/database/migrations/TenMigration` | Sinh migration từ thay đổi của entity |
| `yarn migration:run` / `yarn migration:revert` | Chạy / lùi migration |
| `yarn migration:show` | Xem migration nào đã chạy |
| `yarn migration:run:prod` | Chạy migration từ `dist/` khi deploy |

Các lệnh migration build trước rồi gọi TypeORM CLI trên `dist/database/data-source.js`, vì dự án là ESM và entity dùng decorator.

## Cấu trúc

```
src/
  auth/                  OTP, phiên đăng nhập, guard toàn cục
  database/              cấu hình TypeORM, naming strategy, migration, seed
  users/                 users, hồ sơ, tài khoản nhận tiền
  places/                destinations, places, giờ mở cửa, dịp lễ
  itinerary-templates/   lịch trình mẫu do team biên soạn
  trips/                 chuyến đi, thành viên, link mời, lịch trình, bình chọn, đồ mang theo
  expenses/              khoản chi, phần chia, sổ nợ, chuyển khoản trả nợ
test/                    e2e (cần database)
docs/database.md         sơ đồ và lý do thiết kế
```
