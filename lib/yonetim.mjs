// Yönetim paneli ve API'si. Hediyeler buradan düzenlenmez; yalnız kişiler ve gönderim.
import { createHash, createHmac, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { dirname, join } from 'node:path';
import { readFileSync, writeFileSync } from 'node:fs';
import { kisileriOku, kisiDogrula, csvYaz } from './csv.mjs';
import { epostaHazirla } from './eposta.mjs';
import { teslimKur } from './teslim.mjs';
import { brevoGonder, gonderimKur, GONDEREN } from './gonderim.mjs';

// Panele yalnız bu adresler, e-postalarına gelen tek kullanımlık kodla girebilir.
const YONETICILER = ['info@girisimcilikvakfi.org', 'sevval@girisimcilikvakfi.org'];
const OTURUM_MS = 30 * 24 * 60 * 60 * 1000; // 30 gün
const KONU = 'Birlikte geçirdiğimiz bu güzel yıl için teşekkürler!';
const HATIRLATMA_KONUSU = 'Yeni yıl kutunuz sizi bekliyor';
const HATIRLATMA_ARASI_MS = 24 * 60 * 60 * 1000;
const PENCERE_MS = 15 * 60 * 1000;
const KOD_MS = 10 * 60 * 1000;
const ozet = (s) => createHash('sha256').update(s).digest();

export function yonetimKur({ kok, depo, ayar, icerik }) {
  // İmza anahtarı diskte durur: sunucu yeniden başlayınca ya da güncellenince oturum düşmez.
  const anahtarDosyasi = join(depo.dizin, 'oturum.anahtar');
  try { writeFileSync(anahtarDosyasi, randomBytes(32).toString('hex'), { mode: 0o600, flag: 'wx' }); } catch (e) { if (e.code !== 'EEXIST') throw e; }
  const gizli = readFileSync(anahtarDosyasi, 'utf8');
  const imza = (s) => createHmac('sha256', gizli).update(s).digest('base64url');
  const kodlar = new Map(); // e-posta → { ozet, bitis, hak }
  const sayaclar = new Map();
  // 15 dakikada en çok `sinir` kez; aşılırsa false.
  function izinVar(anahtar, sinir) {
    let s = sayaclar.get(anahtar);
    if (!s || s.bitis < Date.now()) sayaclar.set(anahtar, (s = { sayi: 0, bitis: Date.now() + PENCERE_MS }));
    return ++s.sayi <= sinir;
  }

  const kisiLinki = (k) => `${ayar.genelAdres}/h/${k.token}`;
  const mesajOf = (k) => k.mesaj || icerik().acilisMesaji;
  const hatirlatmaSablonu = join(dirname(ayar.sablon), 'hatirlatma.html');
  // Panelde kaydedilen şablon veri dizininde durur ve o andan sonraki tüm gönderimlerde kullanılır.
  const sablonOf = (tur) => {
    const ozel = depo.veri.sablonlar?.[tur];
    return {
      ozel: Boolean(ozel),
      html: ozel?.html ?? readFileSync(tur === 'hatirlatma' ? hatirlatmaSablonu : ayar.sablon, 'utf8'),
      konu: ozel?.konu ?? (tur === 'hatirlatma' ? HATIRLATMA_KONUSU : KONU),
    };
  };
  const mail = (k, gonderenAd, tur = 'asil', kok = ayar.genelAdres, ek = '', sablon = sablonOf(tur)) => ({
    sender: { email: GONDEREN, name: gonderenAd },
    to: [{ email: k.email, ...(k.ad && { name: k.ad }) }],
    subject: sablon.konu,
    htmlContent: epostaHazirla(sablon.html, { ad: k.ad, mesaj: mesajOf(k), ozelMesaj: k.mesaj, link: kisiLinki(k) + ek, kok }),
  });
  const gonderim = gonderimKur({ depo, ayar, govdeUret: (k, tur) => mail(k, depo.veri.ayar.gonderenAd, tur) });

  const teslim = teslimKur({ depo, ayar, konu: KONU });

  // E-postası gitmiş ama kutusunu açmamış olanlar. Sonucu belirsiz hatırlatma kendiliğinden yinelenmez.
  const hatirlatilabilir = (k) => k.durum === 'gonderildi' && !k.acildi && k.hatirlatmaDurum !== 'belirsiz'
    && (k.hatirlatmaDurum === 'hata' || !k.hatirlatma || Date.now() - Date.parse(k.hatirlatma) >= HATIRLATMA_ARASI_MS);

  // Toplu gönderimi engelleyen eksikler. Boş liste: hazır.
  function engeller() {
    const l = [];
    if (!ayar.brevoAnahtar) l.push('Brevo API anahtarı yok (.env içinde BREVO_API_KEY).');
    if (!/^https:\/\//.test(ayar.genelAdres) || /\/\/(localhost|127\.)/.test(ayar.genelAdres)) l.push('Sitenin yayın adresi yok (.env içinde PUBLIC_URL=https://…). Linkler alıcıda açılmaz.');
    if (icerik().hediyeler.some((h) => (h.kodlar || []).some((x) => x.kod.startsWith('ORNEK-')))) l.push('Hediyelerde hâlâ örnek indirim kodları var (icerik/veri.js içinde ORNEK-…).');
    return l;
  }

  const durum = () => ({
    kisiler: depo.veri.kisiler.map((k) => ({ token: k.token, ad: k.ad, email: k.email, mesaj: k.mesaj, durum: k.durum, hata: k.hata, teslim: k.teslim, gonderim: k.gonderim, ziyaret: k.ziyaret, acildi: k.acildi, hatirlatma: k.hatirlatma, hatirlatmaDurum: k.hatirlatmaDurum, hatirlatmaHata: k.hatirlatmaHata, hatirlatilabilir: hatirlatilabilir(k), link: kisiLinki(k) })),
    ayar: depo.veri.ayar,
    konu: sablonOf('asil').konu,
    hatirlatmaKonusu: sablonOf('hatirlatma').konu,
    gonderen: GONDEREN,
    engeller: engeller(),
    testHazir: Boolean(ayar.brevoAnahtar),
    is: gonderim.is,
    genelMesaj: icerik().acilisMesaji,
  });

  function oturumVar(istek) {
    const c = /(?:^|;\s*)oturum=(\d+)\.([\w-]+)\.([\w-]+)/.exec(istek.headers.cookie || '');
    if (!c || Number(c[1]) < Date.now() || (depo.veri.kapatilan || []).some((x) => x.imza === c[3])) return false;
    if (!YONETICILER.includes(Buffer.from(c[2], 'base64url').toString())) return false;
    const a = Buffer.from(c[3]), b = Buffer.from(imza(`${c[1]}.${c[2]}`));
    return a.length === b.length && timingSafeEqual(a, b);
  }

  async function govdeOku(istek, sinir = 2_000_000) {
    const parcalar = [];
    let boy = 0;
    for await (const p of istek) {
      boy += p.length;
      if (boy > sinir) throw new Hata('Dosya 2 MB sınırını aşıyor.', 413);
      parcalar.push(p);
    }
    return Buffer.concat(parcalar);
  }
  class Hata extends Error { constructor(m, kod = 400) { super(m); this.kod = kod; } }

  return async function (istek, yanit, url, { dosyaGonder, GUVENLIK, surumle }) {
    const yol = url.pathname;
    const json = (veri, kod = 200, ek = {}) => {
      yanit.writeHead(kod, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...GUVENLIK, ...ek });
      yanit.end(JSON.stringify(veri));
    };
    if (!yol.startsWith('/yonetim/api/')) {
      const ad = { '/yonetim': 'index.html', '/yonetim/': 'index.html', '/yonetim/yonetim.css': 'yonetim.css', '/yonetim/yonetim.js': 'yonetim.js' }[yol];
      if (!ad) throw Object.assign(new Error('yok'), { code: 'ENOENT' });
      if (ad !== 'index.html') return dosyaGonder(istek, yanit, join(kok, 'yonetim'), ad);
      const html = surumle(readFileSync(join(kok, 'yonetim', ad), 'utf8'));
      yanit.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', ...GUVENLIK, 'Content-Security-Policy': GUVENLIK['Content-Security-Policy'].replace("img-src 'self'", "img-src 'self' https:") });
      return yanit.end(html);
    }
    const uc = `${istek.method} ${yol.slice('/yonetim/api/'.length)}`;
    try {
      // Başka sitelerden form ile istek atılamasın: POST yalnız JSON ya da ham dosya kabul eder.
      if (istek.method === 'POST' && !/^application\/(json|octet-stream)/.test(istek.headers['content-type'] || '')) throw new Hata('Geçersiz istek.', 415);
      const jsonOku = async () => JSON.parse((await govdeOku(istek)).toString() || '{}');

      if (uc === 'POST kod' || uc === 'POST giris') {
        if (!ayar.brevoAnahtar) throw new Hata('Panel kapalı: sunucuda BREVO_API_KEY tanımlı değil.', 503);
        const ip = (ayar.ipBasligi && String(istek.headers[ayar.ipBasligi] || '').split(',').pop().trim()) || istek.socket.remoteAddress;
        const b = await jsonOku();
        const email = String(b.email || '').trim().toLowerCase();

        if (uc === 'POST kod') {
          if (!izinVar(`kod-ip:${ip}`, 10)) throw new Hata('Çok fazla istek. 15 dakika sonra tekrar deneyin.', 429);
          // Yetkisiz adrese de aynı yanıt: kimlerin yönetici olduğu dışarıdan anlaşılmasın.
          if (!YONETICILER.includes(email)) return json({ tamam: true });
          const eski = kodlar.get(email);
          if (eski && eski.bitis - KOD_MS > Date.now() - 60 * 1000) throw new Hata('Yeni kod için 1 dakika bekleyin.', 429);
          if (!izinVar(`kod:${email}`, 5)) throw new Hata('Çok fazla istek. 15 dakika sonra tekrar deneyin.', 429);
          const kod = String(randomInt(1_000_000)).padStart(6, '0');
          const kayit = { ozet: ozet(kod), bitis: Date.now() + KOD_MS, hak: 5 };
          kodlar.set(email, kayit);
          const s = await brevoGonder({
            adres: ayar.brevoAdres,
            anahtar: ayar.brevoAnahtar,
            govde: {
              sender: { email: GONDEREN, name: 'Girişimcilik Vakfı' },
              to: [{ email }],
              subject: 'Yönetim paneli giriş kodu',
              htmlContent: `<div style="font-family:Arial,sans-serif;color:#35202a"><p>Yeni yıl yönetim paneli giriş kodunuz:</p><p style="font-size:32px;font-weight:bold;letter-spacing:6px;color:#6b0f2a">${kod}</p><p>Kod 10 dakika geçerlidir. Bu isteği siz yapmadıysanız bu e-postayı yok sayın.</p></div>`,
              headers: { idempotencyKey: randomUUID() },
            },
          });
          if (s.durum !== 'gonderildi' && s.durum !== 'belirsiz') {
            kodlar.delete(email);
            console.error(`Giriş kodu gönderilemedi: ${s.hata || s.durum}`);
            throw new Hata('Kod gönderilemedi. Brevo ayarlarını kontrol edin.', 502);
          }
          return json({ tamam: true });
        }

        if (!izinVar(`giris:${ip}`, 20)) throw new Hata('Çok fazla deneme. 15 dakika sonra tekrar deneyin.', 429);
        const kayit = kodlar.get(email);
        if (!kayit || kayit.bitis < Date.now() || kayit.hak <= 0) throw new Hata('Kodun süresi dolmuş ya da geçersiz. Yeni kod isteyin.', 401);
        kayit.hak--;
        if (!timingSafeEqual(ozet(String(b.kod || '').trim()), kayit.ozet)) throw new Hata('Kod yanlış.', 401);
        kodlar.delete(email);
        const veri = `${Date.now() + OTURUM_MS}.${Buffer.from(email).toString('base64url')}`;
        const guvenli = ayar.genelAdres.startsWith('https:') ? '; Secure' : '';
        return json({ tamam: true }, 200, { 'Set-Cookie': `oturum=${veri}.${imza(veri)}; HttpOnly; SameSite=Strict; Path=/yonetim; Max-Age=${OTURUM_MS / 1000}${guvenli}` });
      }
      if (!oturumVar(istek)) throw new Hata('Oturum gerekli.', 401);

      if (uc === 'GET durum') { teslim.arkadaKontrol(); return json(durum()); }
      if (uc === 'POST teslim') {
        if (!ayar.brevoAnahtar) throw new Hata('Brevo API anahtarı yok.');
        await teslim.kontrol();
        return json(durum());
      }
      if (uc === 'POST cikis') {
        // Süresi geçenler listeden düşer; liste büyümez.
        const [, bitis, kapanan] = /oturum=(\d+)\.[\w-]+\.([\w-]+)/.exec(istek.headers.cookie);
        depo.veri.kapatilan = [...(depo.veri.kapatilan || []).filter((x) => x.bitis > Date.now()), { imza: kapanan, bitis: Number(bitis) }];
        depo.kaydet();
      }
      if (uc === 'POST cikis') return json({ tamam: true }, 200, { 'Set-Cookie': 'oturum=; Path=/yonetim; Max-Age=0' });

      if (uc === 'POST onizle' || uc === 'POST ice-aktar') {
        const s = kisileriOku(await govdeOku(istek));
        const eski = new Map(depo.veri.kisiler.map((k) => [k.email, k]));
        const yeniler = new Set(s.kisiler.map((k) => k.email));
        const sayim = {
          yeni: s.kisiler.filter((k) => !eski.has(k.email)).length,
          guncellenen: s.kisiler.filter((k) => eski.has(k.email)).length,
          listedeOlmayan: depo.veri.kisiler.filter((k) => !yeniler.has(k.email)).length,
        };
        if (uc === 'POST onizle') return json({ ...sayim, hatalar: s.hatalar, uyarilar: s.uyarilar, ornek: s.kisiler.slice(0, 5) });
        if (gonderim.is.suruyor) throw new Hata('Gönderim sürerken liste değiştirilemez.', 409);
        // Aynı e-posta aynı linki ve gönderim durumunu korur.
        const liste = url.searchParams.get('sil') === '1' ? depo.veri.kisiler.filter((k) => yeniler.has(k.email)) : [...depo.veri.kisiler];
        for (const k of s.kisiler) {
          const v = eski.get(k.email);
          if (v) Object.assign(v, k);
          else liste.push({ ...k, token: randomBytes(18).toString('base64url'), durum: 'bekliyor', hata: '' });
        }
        depo.veri.kisiler.splice(0, depo.veri.kisiler.length, ...liste);
        depo.kaydet();
        return json({ ...sayim, ...durum() });
      }

      if (uc === 'GET linkler.csv') {
        yanit.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="linkler.csv"', 'Cache-Control': 'no-store', ...GUVENLIK });
        const zaman = (t) => (t ? new Date(t).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul' }) : '');
        return yanit.end(csvYaz([['ad soyad', 'email', 'link', 'durum', 'linke girdi', 'kutuyu açtı', 'hatırlatma'], ...depo.veri.kisiler.map((k) => [k.ad, k.email, kisiLinki(k), k.durum, zaman(k.ziyaret), zaman(k.acildi), k.hatirlatmaDurum === 'gonderildi' ? zaman(k.hatirlatma) : ''])]));
      }

      const b = istek.method === 'POST' ? await jsonOku() : {};
      const gonderenAd = String(b.gonderenAd ?? '').replace(/\s+/g, ' ').trim().slice(0, 70) || 'Girişimcilik Vakfı';
      const bul = () => {
        const k = depo.veri.kisiler.find((x) => x.token === b.token);
        if (!k) throw new Hata('Kişi bulunamadı.', 404);
        return k;
      };
      const ornekKisi = () => depo.veri.kisiler[0] || { ad: 'Deniz Yılmaz', email: '', mesaj: '', token: 'onizleme' };

      const tur = b.tur === 'hatirlatma' ? 'hatirlatma' : 'asil';
      // html verilirse kaydetmeden önizlenir.
      if (uc === 'POST eposta-onizle') {
        const taslak = typeof b.html === 'string' ? { konu: '', html: b.html } : sablonOf(tur);
        return json({ html: mail(b.token ? bul() : ornekKisi(), gonderenAd, tur, '', '', taslak).htmlContent });
      }
      if (uc === 'POST sablon') return json(sablonOf(tur));
      if (uc === 'POST sablon-kaydet' || uc === 'POST sablon-sil') {
        if (gonderim.is.suruyor) throw new Hata('Gönderim sürerken şablon değiştirilemez.', 409);
        if (uc === 'POST sablon-sil') delete depo.veri.sablonlar?.[tur];
        else {
          const konu = String(b.konu ?? '').replace(/\s+/g, ' ').trim();
          const html = String(b.html ?? '');
          if (!konu || konu.length > 200) throw new Hata('Konu boş olamaz ve 200 karakteri geçemez.');
          if (Buffer.byteLength(html) > 300_000) throw new Hata('Şablon 300 KB sınırını aşıyor. Görselleri dosyaya gömmek yerine adresle ekleyin.');
          if (!/<a\b[^>]*href\s*=\s*["']\{\{link\}\}["']/i.test(html)) throw new Hata('Şablonda {{link}} adresine giden bir bağlantı olmalı (<a href="{{link}}">), yoksa kişi kutusuna ulaşamaz.');
          depo.veri.sablonlar = { ...depo.veri.sablonlar, [tur]: { konu, html, zaman: new Date().toISOString() } };
        }
        depo.kaydet();
        return json({ ...durum(), sablon: sablonOf(tur) });
      }

      if (uc === 'POST test') {
        if (!ayar.brevoAnahtar) throw new Hata('Brevo API anahtarı yok.');
        const alici = String(b.alici || '').trim();
        if (!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(alici)) throw new Hata('Test için geçerli bir e-posta yazın.');
        // Test linki gerçek bir kişinin sayfasına gider; açılması onun adına sayılmasın.
        const govde = mail({ ...ornekKisi(), email: alici }, gonderenAd, tur, ayar.genelAdres, '?onizleme=1');
        govde.headers = { idempotencyKey: randomUUID() };
        const s = await brevoGonder({ adres: ayar.brevoAdres, anahtar: ayar.brevoAnahtar, govde });
        if (s.durum !== 'gonderildi') throw new Hata(s.hata || 'Brevo hız sınırı, biraz sonra deneyin.', 502);
        return json({ tamam: true });
      }

      if (uc === 'POST gonder') {
        const e = engeller();
        if (e.length) throw new Hata(e.join(' '), 409);
        if (gonderim.is.suruyor) throw new Hata('Zaten süren bir gönderim var.', 409);
        // token: tek kişi (yeniden gönderim). Yoksa bekleyenler ve hata alanlar.
        const liste = b.token ? [bul()] : depo.veri.kisiler.filter((k) => k.durum === 'bekliyor' || k.durum === 'hata');
        if (!liste.length) throw new Hata('Gönderilecek kimse yok.');
        if (!b.token && b.adet !== liste.length) throw new Hata('Liste değişti. Sayfayı yenileyip tekrar onaylayın.', 409);
        mail(liste[0], gonderenAd); // şablon hatası gönderimden önce görülsün
        Object.assign(depo.veri.ayar, { gonderenAd });
        // Bilerek yeniden gönderim yeni anahtar alır; hata ve belirsizler eskisini korur.
        if (b.token && (liste[0].durum === 'gonderildi' || liste[0].durum === 'ulasmadi')) delete liste[0].anahtar;
        depo.kaydet();
        gonderim.baslat(liste);
        return json(durum());
      }

      if (uc === 'POST hatirlat') {
        const e = engeller();
        if (e.length) throw new Hata(e.join(' '), 409);
        if (gonderim.is.suruyor) throw new Hata('Zaten süren bir gönderim var.', 409);
        const liste = depo.veri.kisiler.filter(hatirlatilabilir);
        if (!liste.length) throw new Hata('Hatırlatılacak kimse yok.');
        if (b.adet !== liste.length) throw new Hata('Liste değişti. Sayfayı yenileyip tekrar onaylayın.', 409);
        mail(liste[0], gonderenAd, 'hatirlatma');
        Object.assign(depo.veri.ayar, { gonderenAd });
        // Başarılı bir hatırlatmadan sonraki yeni anahtar alır; hata alan eskisini korur.
        for (const k of liste) if (k.hatirlatmaDurum === 'gonderildi') delete k.hatirlatmaAnahtar;
        depo.kaydet();
        gonderim.baslat(liste, 'hatirlatma');
        return json(durum());
      }

      if (uc === 'POST kisi') {
        if (gonderim.is.suruyor) throw new Hata('Gönderim sürerken liste değiştirilemez.', 409);
        const yeni = kisiDogrula(b);
        const k = b.token ? bul() : null;
        if (depo.veri.kisiler.some((x) => x !== k && x.email === yeni.email)) throw new Hata('Bu e-posta listede zaten var.', 409);
        const taze = () => ({ token: randomBytes(18).toString('base64url'), durum: 'bekliyor', hata: '' });
        if (!k) depo.veri.kisiler.push({ ...yeni, ...taze() });
        else if (k.email === yeni.email) Object.assign(k, yeni);
        // Adres değiştiyse eski adrese gitmiş link kapanır ve kişi yeniden "bekliyor" olur.
        else depo.veri.kisiler.splice(depo.veri.kisiler.indexOf(k), 1, { ...yeni, ...taze() });
        depo.kaydet();
        return json(durum());
      }

      if (uc === 'POST sil') {
        if (gonderim.is.suruyor) throw new Hata('Gönderim sürerken silinemez.', 409);
        depo.veri.kisiler.splice(depo.veri.kisiler.indexOf(bul()), 1);
        depo.kaydet();
        return json(durum());
      }
      throw new Hata('Bulunamadı.', 404);
    } catch (e) {
      if (!e.kod) console.error(e.message);
      return json({ hata: e.message }, e.kod || 400);
    }
  };
}
