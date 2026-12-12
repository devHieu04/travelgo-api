import {
  BadRequestException,
  Controller,
  Get,
  Header,
  Param,
} from '@nestjs/common';
import { Public } from '../auth/auth.decorators.js';

const tokenPattern =
  /^v1\.[A-Za-z0-9_-]{43}\.(?:all|[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})$/i;

/**
 * Trang https cho link mời gửi qua Zalo/Messenger (app chat không mở được
 * scheme `travelgo://` trực tiếp). Trang mở app; chưa có app thì hướng dẫn.
 */
@Public()
@Controller('i')
export class InviteLinkController {
  @Get(':token')
  @Header('Content-Type', 'text/html; charset=utf-8')
  @Header('Cache-Control', 'no-store')
  @Header('Referrer-Policy', 'no-referrer')
  page(@Param('token') token: string): string {
    // Token chỉ gồm chữ, số, '.', '_', '-' nên chèn vào HTML an toàn.
    if (!tokenPattern.test(token))
      throw new BadRequestException('Link mời không hợp lệ.');
    const deepLink = `travelgo://invite/${token}`;
    return `<!doctype html>
<html lang="vi">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Lời mời TravelGo</title>
<style>
  body { margin: 0; font-family: -apple-system, system-ui, sans-serif; background: #faf8ff; color: #131b2e; }
  main { max-width: 420px; margin: 0 auto; padding: 48px 24px; text-align: center; }
  h1 { color: #00685f; font-size: 30px; margin: 0 0 8px; }
  p { line-height: 1.5; color: #3d4947; }
  a.button { display: block; margin: 24px 0 12px; padding: 16px; border-radius: 28px; background: #00685f; color: #fff; text-decoration: none; font-weight: 700; }
</style>
</head>
<body>
<main>
  <h1>TravelGo</h1>
  <p>Bạn được mời tham gia một chuyến đi. Mở app TravelGo để xem chuyến và tham gia.</p>
  <a class="button" href="${deepLink}">Mở trong app TravelGo</a>
  <p>Chưa có app? Cài TravelGo rồi bấm lại link này.</p>
</main>
<script>location.href = ${JSON.stringify(deepLink)};</script>
</body>
</html>`;
  }
}
