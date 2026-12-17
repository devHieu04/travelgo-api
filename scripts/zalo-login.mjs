import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { ZaloVault, ZaloSender } from '../dist/auth/zalo-sender.js';

const vault = new ZaloVault(process.env);
if (process.argv[2] === 'logout') {
  vault.clear();
  console.log(
    'Đã xóa phiên TravelGo. Kiểm tra và đăng xuất thiết bị trong Zalo.',
  );
  process.exit(0);
}
const sender = new ZaloSender(vault);
const token = randomBytes(32).toString('hex');
const nonce = randomBytes(20).toString('hex');
let host;
let done = false;
const server = createServer((req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'none'; connect-src 'self'; img-src data:; script-src 'nonce-" +
      nonce +
      "'; style-src 'unsafe-inline'; frame-ancestors 'none'; form-action 'none'; base-uri 'none'",
  );
  if (req.headers.host !== host || req.method !== 'GET') {
    res.writeHead(403).end();
    return;
  }
  if (req.url === '/') {
    res
      .writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      .end(page);
    return;
  }
  if (
    req.url !== '/status' ||
    req.headers.authorization !== 'Bearer ' + token
  ) {
    res.writeHead(403).end();
    return;
  }
  const status = sender.status();
  res
    .writeHead(200, { 'Content-Type': 'application/json' })
    .end(JSON.stringify(status));
  if (
    ['connected', 'failed', 'expired', 'declined'].includes(status.state) &&
    !done
  ) {
    done = true;
    const ok = status.state === 'connected';
    console.log(
      ok
        ? 'Đã kết nối Zalo. Phiên đã lưu mã hóa.'
        : 'Không thể kết nối. Thử lại hoặc chạy zalo:logout nếu phiên cũ hết hạn.',
    );
    setTimeout(() => {
      server.close();
      process.exit(ok ? 0 : 1);
    }, 600);
  }
});
const page = `<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>TravelGo · Kết nối Zalo</title><style>
*{box-sizing:border-box}body{margin:0;background:#f1f6f5;color:#143b39;font:16px/1.55 system-ui,sans-serif}
main{max-width:510px;margin:7vh auto;padding:20px}header{font-weight:800;letter-spacing:-1px;font-size:22px;color:#00695d}
section{background:white;border:1px solid #d9e6e3;padding:clamp(20px,5vw,32px);border-radius:24px;margin:16px 0;box-shadow:0 12px 42px #1538320a}
h1{font-size:27px;letter-spacing:-.8px;margin:12px 0 6px}p{margin:8px 0 18px;color:#486664}small{font-size:13px;color:#526966}
input,button{font:inherit;padding:12px 16px;border:1px solid #c6d9d5;border-radius:12px;width:100%;margin:6px 0}
button{background:#00695d;color:white;font-weight:650;cursor:pointer}button:disabled{opacity:.5}#disconnect{background:white;color:#983e32}img{width:245px;max-width:100%;margin:auto;display:block}[hidden]{display:none!important}
#state{font-weight:600;background:#e6f6ef;color:#115844;padding:12px;border-radius:12px}#error{color:#9b3324}label{font-weight:600}
</style><main><header>TravelGo</header><section><small>QUẢN TRỊ · XÁC THỰC</small><h1>Kết nối Zalo</h1>
<p>Dùng tài khoản riêng của TravelGo để gửi mã OTP qua tin nhắn Zalo.</p>
<p id="state" role="status">Đang kết nối…</p><img id="qr" alt="QR đăng nhập Zalo" hidden>
</section><small>Chỉ quét nếu bạn vừa chạy lệnh trên máy này. Trang sẽ ngừng kết nối sau khi hoàn tất. Không chia sẻ ảnh QR.</small></main>
<script nonce="${nonce}">
const token=location.hash.slice(1);
history.replaceState(null,'','/');
const image=document.getElementById('qr'),label=document.getElementById('state');
const labels={starting:'Đang tạo mã…',saved:'Đang khôi phục phiên…',waiting:'Quét bằng Zalo trên điện thoại rồi xác nhận đăng nhập.',scanned:'Vui lòng xác nhận trên điện thoại.',declined:'Đã từ chối đăng nhập.',expired:'Mã hết hạn. Chạy lại lệnh để tạo mã mới.',connected:'Đã lưu phiên mã hóa. Bạn có thể đóng trang này.',failed:'Không kết nối được. Kiểm tra lại phiên và thử lại.'};
async function refresh(){
 try {
 const r=await fetch('/status',{headers:{Authorization:'Bearer '+token},redirect:'error'});
 if(!r.ok)throw Error();
 const {state,qr}=await r.json();
 label.textContent=labels[state]||'Đang kiểm tra…';
 image.hidden=!qr;
 if(qr) image.src='data:image/png;base64,'+qr;else image.removeAttribute('src');
 if(['waiting','starting','scanned','saved'].includes(state))setTimeout(refresh,1100);
 }catch{image.removeAttribute('src');image.hidden=true;label.textContent='Phiên cục bộ đã dừng. Hãy chạy lại lệnh.'}
}
refresh();
</script></html>`;
server.listen(0, '127.0.0.1', () => {
  host = '127.0.0.1:' + server.address().port;
  const url = 'http://' + host + '/#' + token;
  if (vault.exists()) void sender.restore().catch(() => {});
  else sender.start();
  const cmd = process.platform === 'darwin' ? 'open' : 'xdg-open';
  const launch = spawn(cmd, [url], { stdio: 'ignore' });
  launch.on('error', () =>
    console.error('Không mở được trình duyệt mặc định.'),
  );
  console.log('Đã mở trang Zalo cục bộ. Nhấn Ctrl+C để dừng.');
  setTimeout(() => {
    console.error('Đã hết thời gian đăng nhập.');
    process.exit(1);
  }, 145000).unref();
});
