# TravelGo API

Backend của **TravelGo**, app giúp người "gánh team" lên lịch trình và ngân sách chung cho chuyến đi trong nước của nhóm bạn. App di động ở repo [travelgo-app](https://github.com/devHieu04/travelgo-app).

- NestJS 12 (ESM), TypeScript, Vitest, oxlint
- PostgreSQL + TypeORM, đổi schema bằng migration
- Thiết kế database: [docs/database.md](docs/database.md)

## Tài liệu nghiệp vụ

Dùng chung [bộ BA chính](https://github.com/devHieu04/travelgo-app/tree/main/docs/ba) với app. Xem [đối chiếu yêu cầu với API và giao diện](https://github.com/devHieu04/travelgo-app/blob/main/docs/ba/REVIEW.md) trước khi thay đổi nghiệp vụ.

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
| `SMS_PROVIDER` | `log` (in mã ra log, chỉ khi phát triển) hoặc `none` (trả 503) hoặc `zalo` (tin nhắn Zalo) |
| `DB_*` | Kết nối Postgres |

## API

Mọi route cần header `Authorization: Bearer <token>` trừ những route đánh dấu công khai.

| Nhóm | Route |
|---|---|
| Đăng nhập (công khai) | `POST /auth/otp`, `POST /auth/otp/verify`; `POST /auth/logout` |
| Hồ sơ | `GET /me`, `PATCH /me` (tên, tài khoản nhận tiền), `GET /me/stats` |
| Danh mục (công khai) | `GET /destinations`, `GET /places`, `GET /places/:placeId`; ảnh danh mục ở `GET /media/catalogue/…` |
| Chuyến | `GET/POST /trips`, `GET/PATCH /trips/:tripId`, `POST /trips/:tripId/copy`, `POST /trips/:tripId/leave` |
| Thành viên, link mời | `POST/PATCH/DELETE /trips/:tripId/members…`, `GET/POST/DELETE /trips/:tripId/invites…`, `GET /invites/:token` (xem trước), `POST /invites/accept`, `GET /i/:token` (trang mở app, công khai) |
| Lịch trình | `GET/POST/PATCH/DELETE /trips/:tripId/itinerary…`, `GET /trips/:tripId/itinerary-templates`, `POST /trips/:tripId/itinerary/from-template`, bình chọn và góp ý dưới `/trips/:tripId/itinerary/:itemId/` |
| Hành lý | `GET/POST/PATCH/DELETE /trips/:tripId/packing-items…` |
| Chi tiêu | `GET /trips/:tripId/budget`, `GET/POST/PATCH/DELETE /trips/:tripId/expenses…`, `GET/POST/DELETE /trips/:tripId/settlements…`, `GET /trips/:tripId/members/:memberId/payee` (tài khoản nhận VietQR) |
| Dịp lễ | `GET /trips/:tripId/holiday-advisories` |

## Triển khai

Production: `https://travelgo-api.duyhieulab.com`, chạy cạnh muse-api trên cùng server nhưng tách riêng user, Node, database, cổng và vhost. Push lên `main` thì workflow `CI` tự kiểm tra rồi deploy. Cách dựng server, deploy tay và vận hành: [deploy/README.md](deploy/README.md).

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
public/catalogue/        ảnh điểm đến, địa điểm (nguồn và giấy phép: CREDITS.md)
test/                    e2e (cần database)
docs/database.md         sơ đồ và lý do thiết kế
```

## Chia tiền với SePay Sandbox

Dùng database thử nghiệm riêng. Giao dịch giả lập cập nhật sổ chi của database này ngay cả khi sau đó tắt sandbox. Mỗi môi trường dùng một tài khoản nhận mô phỏng chung cho các cặp thành viên. Không có hoạt động chuyển tiền tới ngân hàng của thành viên.

1. Bật [Test Mode](https://developer.sepay.vn/en/sepay-webhooks/test-mode/bat-dau-nhanh), tạo tài khoản thử và webhook tiền vào. Chọn [HMAC-SHA256](https://developer.sepay.vn/en/sepay-webhooks/xac-thuc), gửi toàn bộ nội dung giao dịch, không yêu cầu mã thanh toán riêng của SePay.
2. Trong .env của API, đặt SEPAY_SANDBOX=true, SEPAY_TEST_ACCOUNT bằng số tài khoản thử (giữ số 0 ở đầu) và SEPAY_WEBHOOK_SECRET bằng khoá HMAC riêng của webhook thử. Không đưa khoá vào app. Chạy `yarn migration:run` và `yarn start:dev`. API từ chối khởi động nếu thiếu cấu hình hoặc bật sandbox trong production.
3. Cấu hình URL HTTPS của API thử nghiệm với đường dẫn `/webhooks/sepay`, hoặc chọn nhận qua [CLI](https://developer.sepay.vn/en/agents/cli/webhook-listen) và chạy `sepay webhook listen --forward localhost:3000/webhooks/sepay` sau khi đăng nhập sandbox.
4. Mở Sổ chi → Thử với SePay Sandbox. Trong Mô phỏng giao dịch, chọn Tiền vào, nhập đúng số tiền VND và dán mã TG làm nội dung. Kiểm tra biên lai và số dư mới. Gửi lại webhook sẽ không tạo thêm khoản trả.

`POST /trips/:tripId/sepay` nhận fromMemberId, toMemberId và amount từ gợi ý trả nợ. Người trả, người nhận hoặc chủ chuyến có thể tạo và theo dõi qua `GET /trips/:tripId/sepay/:id`. Mã hiệu lực 15 phút. Webhook kiểm tra chữ ký trên body gốc, thời gian lệch tối đa 5 phút, chiều tiền vào, tài khoản, mã, số tiền và công nợ. HTTP 200 xác nhận đã xử lý thông báo, kể cả khi bỏ qua giao dịch không khớp. Chỉ trạng thái paid mới có biên lai.

Để kiểm tra không cần tài khoản SePay, dùng DB e2e đã chạy migration và chạy `yarn test:e2e test/sepay.e2e-spec.ts`. Test tự ký payload cục bộ.

## OTP Zalo qua tài khoản thử

Dùng Node 24, Yarn 1 và một tài khoản thử riêng. [zca-js](https://github.com/RFS-ADRENO/zca-js) là thư viện không chính thức. Tài khoản có thể bị hạn chế. Chỉ gửi mã theo yêu cầu người dùng trong Zalo. Không có SMS nhà mạng hay chuyển kênh tự động.

1. Cài phụ thuộc, tạo .env và chạy `bash scripts/zalo-login.sh`. Lệnh trên macOS/Linux mở trang QR tạm thời tại 127.0.0.1. Quét rồi xác nhận bằng tài khoản gửi. Trang dừng sau khi hoàn tất. Chạy lại lệnh để kiểm tra phiên.
2. Đặt `SMS_PROVIDER=zalo`, `ZALO_TEST_PHONE` bằng số thử được phép và `AUTH_OTP_SECRET` bằng chuỗi bí mật ngẫu nhiên tối thiểu 32 ký tự, sau đó khởi động lại API. Chỉ số thử được gửi mã. Cấu hình triển khai cho người dùng yêu cầu xóa số thử và chủ động đặt `ZALO_ALLOW_USERS=true`.
3. Phiên gồm cookie, IMEI và user agent được mã hóa AES-256-GCM trong ~/.travelgo/zalo.gcm (có thể đổi thư mục bằng ZALO_STATE_DIR). Khóa ZALO_SESSION_KEY 32 byte dạng base64 được sinh trong .env khi phát triển. Giữ khóa tách khỏi file phiên và thư mục công khai. Chạy CLI và API dưới cùng tài khoản OS. Trên production cấp khóa riêng qua biến môi trường.
4. Chạy `bash scripts/zalo-login.sh logout` để xóa phiên cục bộ, thu hồi thiết bị trên điện thoại, sau đó đăng nhập lại nếu cần. Khi gửi lỗi, app thông báo và cho thử lại sau thời gian chờ. Không có endpoint web công khai để xem QR hoặc cookie.

## Vận hành giai đoạn 4–9

Chạy `yarn install --frozen-lockfile` và `yarn migration:run` trước khi cập nhật app. Xem [thay đổi cơ sở dữ liệu](docs/database.md). Khi đăng ký mới, gửi `consentVersion: "v1"` sau khi người dùng đánh dấu đồng ý.

- Quỹ nhóm dùng mã QG cho SePay Test Mode và dùng cùng cấu hình webhook với mã TG. Tạo yêu cầu ở màn quỹ, mô phỏng đúng nội dung và số tiền trên tài khoản thử. Giao dịch thủ công do chủ chuyến xác nhận. Khi đóng quỹ, ứng dụng tính phần mỗi người và không thực hiện chuyển khoản.
- Mở [Admin Web](http://localhost:3000/admin) sau khi cấu hình `TRAVELGO_ADMIN_KEY` và khởi động lại API. Tạo khóa riêng bằng `openssl rand -hex 32`. Dùng một khóa khác cho `TRAVELGO_OPERATOR_KEY` nếu cần quyền vận hành. Mỗi khóa tối thiểu 32 ký tự. Giữ khóa trong môi trường máy chủ, chỉ mở trang qua localhost hoặc HTTPS. Không đưa khóa vào app.
- Quyền vận hành cho phép xử lý báo sai, quản lý nguồn địa điểm và đọc lịch sử. Chỉ khóa quản trị cấp cao được thay đổi quyền người dùng hoặc khóa tài khoản. Kết nối Zalo qua CLI riêng.
- Vị trí dùng bộ nhớ của một tiến trình. Trước khi chạy nhiều bản sao API cần kho dùng chung có hạn tự xóa. Nhật ký lưu ảnh nhỏ, cần kiểm tra tải và chính sách lưu trữ trước khi mở rộng.

Kiểm thử với PostgreSQL riêng đã chạy migration bằng `SMS_PROVIDER=none DB_DATABASE=travelgo_e2e yarn test:e2e`. Các kiểm thử SePay ký webhook cục bộ. Tránh chạy kiểm thử trên cơ sở dữ liệu có dữ liệu thật.
