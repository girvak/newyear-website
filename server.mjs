import http from 'node:http';
import { createReadStream, readFileSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { createHash, randomBytes } from 'node:crypto';
import { depoAc } from './lib/depo.mjs';
import { ilkAd } from './lib/ad.mjs';
import { yonetimKur } from './lib/yonetim.mjs';

const kok = fileURLToPath(new URL('.', import.meta.url));
try { process.loadEnvFile(join(kok, '.env')); } catch (e) { if (e.code !== 'ENOENT') throw e; }

const ortam = process.env;
let kapi = Number(ortam.PORT) || 2027;
const adresiSabit = Boolean(ortam.PUBLIC_URL);
const ayar = {
  genelAdres: (ortam.PUBLIC_URL || '').replace(/\/+$/, ''),
  // Önde vekil sunucu varsa gerçek ziyaretçi adresini taşıyan başlık (giriş denemesi sınırı için).
  ipBasligi: (ortam.PROXY_IP_BASLIGI || '').toLowerCase(),
  brevoAnahtar: ortam.BREVO_API_KEY || '',
  brevoAdres: ortam.BREVO_URL || 'https://api.brevo.com/v3/smtp/email',
  sablon: join(kok, 'icerik', 'eposta.html'),
};
if (adresiSabit && !/^https?:\/\/[^/]+$/.test(ayar.genelAdres)) throw new Error('PUBLIC_URL "https://alanadi.org" biçiminde olmalı.');

// Hediye listesi (indirim kodları) herkese açık klasörde durmaz; her istekte yeniden okunur.
function icerik() {
  const kutu = { window: {} };
  vm.runInNewContext(readFileSync(join(kok, 'icerik', 'veri.js'), 'utf8'), kutu);
  return JSON.parse(JSON.stringify(kutu.window.HEDIYE));
}

// Kod dosyası eksik ya da bozuksa boş sayfa yayınlamak yerine hiç açılma.
try { icerik(); } catch (e) { throw new Error(`icerik/veri.js okunamadı: ${e.message}`); }

const depo = depoAc(ortam.VERI_DIZINI || join(kok, 'data'));
const yonetim = yonetimKur({ kok, depo, ayar, icerik });

const TUR = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.woff2': 'font/woff2', '.mp3': 'audio/mpeg',
};
// Sayfaya sızan yabancı bir betik çalışamaz ve dışarıya veri gönderemez.
// Görsel istisnası: paneldeki e-posta önizlemesi logoyu vakfın sitesinden yükler.
const csp = (ek = '') => `default-src 'self'; script-src 'self'${ek}; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https://girisimcilikvakfi.org; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'`;
const GUVENLIK = { 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY', 'X-Robots-Tag': 'noindex, nofollow', 'Content-Security-Policy': csp() };

// Takip: linke ilk giriş (ziyaret) ve kutuyu ilk açış (acildi). Yalnız ilk seferde diske yazılır.
function isaretle(k, alan) {
  if (!k || k[alan]) return;
  k[alan] = new Date().toISOString();
  depo.kaydet();
}

// Kişinin sayfasına yalnız kendi adı, mesajı ve hediyeler gömülür.
// Stil ve betik adresine içeriğin özeti eklenir: Cloudflare ve tarayıcı eski kopyayı kullanamaz.
const surumle = (html) => html.replace(/(href|src)="(\/stil\.css|\/uygulama\.js|\/yonetim\/yonetim\.(?:css|js))"/g, (_, oz, yol) => {
  const dosya = join(kok, yol.startsWith('/yonetim/') ? '' : 'public', yol);
  return `${oz}="${yol}?v=${createHash('sha256').update(readFileSync(dosya)).digest('hex').slice(0, 10)}"`;
});

function sayfa(token, izle, nonce) {
  const v = icerik();
  const kayitli = depo.veri.kisiler.find((k) => k.token === token);
  if (izle) isaretle(kayitli, 'ziyaret');
  // Örnek kişiler yalnız kendi bilgisayarında çalışır: yayında gerçek kodlara kapı açmasın.
  const ornek = !adresiSabit && host === 'localhost' && Object.hasOwn(v.kisiler || {}, token) ? v.kisiler[token] : null;
  const kisi = kayitli ? { ad: ilkAd(kayitli.ad), mesaj: kayitli.mesaj } : ornek;
  const veri = kisi
    ? { ...v, kisiler: { [token]: kisi } }
    : { kisiler: {}, hediyeler: [], gruplar: [], acilisMesaji: '' };
  const gomulu = JSON.stringify(veri).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  const html = surumle(readFileSync(join(kok, 'public', 'index.html'), 'utf8'));
  return html.replace('<script src="/veri.js"></script>', () => `<script nonce="${nonce}">window.HEDIYE=${gomulu}</script>`);
}

// Safari sesi yalnız parça istekleri (Range) desteklenirse çalar.
async function dosyaGonder(istek, yanit, klasor, yol) {
  const dosya = normalize(join(klasor, yol));
  if (!dosya.startsWith(klasor + sep)) throw new Error('klasör dışı');
  const bilgi = await stat(dosya);
  if (!bilgi.isFile()) throw new Error('dosya değil');
  const bas = { 'Content-Type': TUR[extname(dosya)] || 'application/octet-stream', 'Cache-Control': 'no-cache', 'Accept-Ranges': 'bytes', ...GUVENLIK };
  const m = /^bytes=(\d*)-(\d*)$/.exec(istek.headers.range || '');
  let kod = 200, a = 0, b = bilgi.size - 1;
  if (m && (m[1] || m[2])) {
    a = m[1] ? Number(m[1]) : Math.max(bilgi.size - Number(m[2]), 0);
    if (m[1] && m[2]) b = Math.min(Number(m[2]), b);
    if (a > b) { yanit.writeHead(416, { 'Content-Range': `bytes */${bilgi.size}` }); return yanit.end(); }
    kod = 206;
    bas['Content-Range'] = `bytes ${a}-${b}/${bilgi.size}`;
  }
  bas['Content-Length'] = b - a + 1;
  yanit.writeHead(kod, bas);
  if (istek.method === 'HEAD' || bilgi.size === 0) return yanit.end();
  createReadStream(dosya, { start: a, end: b }).pipe(yanit);
}

const sunucu = http.createServer(async (istek, yanit) => {
  try {
    const url = new URL(istek.url, 'http://x');
    const yol = decodeURIComponent(url.pathname);
    if (yol === '/yonetim' || yol.startsWith('/yonetim/')) return await yonetim(istek, yanit, url, { dosyaGonder, GUVENLIK, surumle });
    const a = /^\/h\/([^/]+)\/acildi$/.exec(yol);
    if (a && istek.method === 'POST') {
      isaretle(depo.veri.kisiler.find((k) => k.token === a[1]), 'acildi');
      yanit.writeHead(204, GUVENLIK);
      return yanit.end();
    }
    if (istek.method !== 'GET' && istek.method !== 'HEAD') {
      yanit.writeHead(405, { Allow: 'GET, HEAD', ...GUVENLIK });
      return yanit.end();
    }
    const m = /^\/h\/([^/]+)\/?$/.exec(yol);
    if (m || yol === '/' || yol === '/index.html') {
      const nonce = randomBytes(16).toString('base64');
      // Gövde başlıktan önce hazırlanır: hata olursa boş "200" gitmesin.
      // ?onizleme: yöneticinin kendi bakışı sayılmaz.
      const govde = sayfa(m ? m[1] : '', istek.method === 'GET' && !url.searchParams.has('onizleme'), nonce);
      yanit.writeHead(200, { 'Content-Type': TUR['.html'], 'Cache-Control': 'no-store', ...GUVENLIK, 'Content-Security-Policy': csp(` 'nonce-${nonce}'`) });
      return yanit.end(govde);
    }
    await dosyaGonder(istek, yanit, join(kok, 'public'), yol);
  } catch (e) {
    if (!['ENOENT', 'ENOTDIR'].includes(e.code)) console.error(e.message);
    if (yanit.headersSent) return yanit.end();
    yanit.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    yanit.end('Bulunamadı');
  }
});

const host = ortam.HOST || 'localhost';
sunucu.on('error', (e) => {
  if (e.code === 'EADDRINUSE' && !ortam.PORT && kapi < 2047) sunucu.listen(++kapi, host);
  else { console.error(e.message); process.exit(1); }
});
sunucu.on('listening', () => {
  if (!adresiSabit) ayar.genelAdres = `http://localhost:${kapi}`;
  console.log(`Site açık: http://localhost:${kapi}/`);
  console.log(`Yönetim:   http://localhost:${kapi}/yonetim${ayar.brevoAnahtar ? '' : '  (kapalı: .env içinde BREVO_API_KEY yok)'}`);
});
sunucu.listen(kapi, host);
