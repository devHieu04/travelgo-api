# Triển khai travelgo-api.duyhieulab.com

API chạy chung server với muse-worker, muse-api, muse-zalo và Stalwart (103.28.33.12), nhưng không dùng chung thứ gì của chúng:

| | TravelGo | Ghi chú |
|---|---|---|
| User | `travelgo-api` (chạy API), `travelgo-ci` (nhận bản build) | |
| Thư mục | `/opt/travelgo-api` (releases, Node riêng), `/var/lib/travelgo-api` (phiên Zalo), `/etc/travelgo-api/env` | |
| Node | 24.22.3 riêng trong `/opt/travelgo-api/node` | Node hệ thống (22) để nguyên cho muse-zalo |
| Cổng | `127.0.0.1:8094` | Firewall server đang tắt nên API chỉ nghe trên loopback (`HOST`) |
| Database | `travelgo_api` (user `travelgo_api`) trên Postgres 14 của server | |
| nginx | `sites-enabled/zz-travelgo-api`, chứng chỉ riêng | Chỉ reload sau khi `nginx -t` qua |
| systemd | `travelgo-api.service` | |

DNS: bản ghi A `travelgo-api` → 103.28.33.12, DNS only (Cloudflare), giống `api.duyhieulab.com`.

## Lần đầu

Cần Ansible và collection `community.postgresql` (`ansible-galaxy collection install -r requirements.yml`), cùng khóa SSH `~/.ssh/muse_worker` của user `deploy`.

1. Tạo phiên Zalo gửi OTP: `yarn zalo:login` (xem README chính). Lưu `ZALO_SESSION_KEY` của `.env` đó vào `deploy/secrets/zalo_session_key`, một dòng.
2. Từ `deploy/`: `ansible-playbook playbooks/setup.yml`. Lệnh sinh secrets vào `deploy/secrets/` và liệt kê trong `deploy/SECRETS.txt` (đều gitignored, cần sao lưu ra ngoài máy), tạo khóa SSH cho CI, user, thư mục, Node, database, unit, script release, vhost và chứng chỉ. Chạy lại không sao; phiên Zalo trên server không bị chép đè.
3. `ansible-playbook playbooks/deploy.yml -e seed=true`: build, giao bản đầu tiên và nạp danh mục (điểm đến, địa điểm, lịch trình mẫu, dịp lễ) một lần.
4. GitHub: secret `TRAVELGO_DEPLOY_KEY` = `deploy/secrets/ci_deploy_key`, secret `TRAVELGO_DEPLOY_KNOWN_HOSTS` = dòng host key của server, biến `TRAVELGO_DEPLOY_HOST` = IP server.

## Mỗi lần cập nhật

Push lên `main`: workflow `CI` chạy lint, build, unit test, migration trên Postgres trống, e2e, rồi gửi bản build qua SSH. Pull request chỉ chạy kiểm tra.

Deploy tay từ máy này: `ansible-playbook playbooks/deploy.yml` (từ chối khi còn thay đổi chưa commit).

Cả hai cách đều giao một tarball (`dist/`, `package.json`, `yarn.lock`) cho `/usr/local/sbin/travelgo-api-release` trên server. Script cài dependency production, chạy migration, đổi `current` sang bản mới, khởi động lại và chờ API trả lời. Nếu bản mới không chạy, `current` quay về bản cũ (migration giữ nguyên vì chỉ thêm). Giữ 5 bản gần nhất.

Khóa của CI chỉ chạy được `travelgo-api-ci-entry` (forced command, không shell, không forward) và sudo chỉ cho script release.

## Vận hành

```bash
ssh -i ~/.ssh/muse_worker deploy@103.28.33.12
sudo journalctl -u travelgo-api -f
sudo systemctl restart travelgo-api
ls -l /opt/travelgo-api/current
```

Quay về bản trước: `sudo ln -sfn /opt/travelgo-api/releases/<sha> /opt/travelgo-api/current && sudo systemctl restart travelgo-api`.

Đổi cấu hình (`group_vars/all.yml`, ví dụ `zalo_allow_users`, `cors_origins`) rồi chạy lại `setup.yml`.
