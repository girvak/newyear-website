# Yeni yıl hediye sitesi

Kişiye özel linkle açılan hediye sayfası, yönetim paneli ve Brevo ile e-posta gönderimi.
Ek paket yok; Node 20.12 veya üstü yeterli.

## Kendi bilgisayarında
1. `.env` içinde `BREVO_API_KEY` olmalı (yoksa `.env.example` dosyasını kopyala). `PUBLIC_URL` boş kalsın.
   Panel girişi: e-postaya gelen 6 haneli kod. Yöneticiler `info@` ve `sevval@girisimcilikvakfi.org` (`lib/yonetim.mjs`); kod `info@` adresinden gider.
2. `npm start`, sonra ekranda yazan adres; panel `/yonetim`.

## Gönderimden önce
- [ ] `icerik/veri.js` içindeki kodları ve bağlantıları girişimlerin sitesinde dene.
- [ ] Brevo'da `info@girisimcilikvakfi.org` göndericisini doğrula, alan adının SPF/DKIM kayıtlarını ekle.
- [ ] Brevo planının günlük gönderim sınırı listeye yetiyor mu, bak.
- [ ] Panelden kendine test gönder; linki telefonda aç.

## Dosyalar
| Ne | Nerede |
|---|---|
| Girişimler, indirimler, kodlar, genel mesaj | `icerik/veri.js` |
| E-posta şablonu (`{{selam}} {{ad}} {{ozel_not}} {{link}} {{kok}}`) | `icerik/eposta.html` |
| E-posta konusu (sabit) | `lib/yonetim.mjs` içindeki `KONU` |
| Kişiler, linkler, gönderim durumu | `data/kisiler.json` (yedekle) |

## Yayın: https://happynewyear.girisimcilikvakfi.org
Gerekenler: Docker kurulu bir Linux sunucu (sabit IP, 80 ve 443 açık).

1. Cloudflare > DNS: `A` kaydı, ad `happynewyear`, değer sunucunun IP'si. İlk sertifika alınana kadar **DNS only** (gri bulut) olsun.
2. Proje klasörünü sunucuya kopyala (`data/`, `.env`, `yeniyil-hediye/` hariç).
3. Sunucuda `.env` oluştur: `BREVO_API_KEY` yeterli; adres `compose.yaml` içinde hazır.
4. `docker compose up -d --build`
5. https://happynewyear.girisimcilikvakfi.org/yonetim açılır. **CSV'yi buraya yükle ve e-postaları buradan gönder**; bilgisayarındaki linkler yayında çalışmaz.

- Güncelleme: dosyaları kopyala, 4. adımı tekrarla. Kişi listesi `veri` biriminde kalır.
- Yedek: `docker compose cp site:/app/data/kisiler.json ./kisiler-yedek.json`
- `docker compose down -v` kişi listesini ve linkleri siler.
- Vercel ya da statik barındırma olmaz (kalıcı disk yok). Sunucunun tek kopyası çalışsın.
- Adres gönderimden sonra değişirse gönderilmiş linkler açılmaz.
- `data/` ve `.env` depoya girmez. `icerik/veri.js` kodları içerdiği için depo özel olmalı.

## Gönderim durumları
- **Gönderildi**: Brevo kabul etti (teslim ve açılma bilgisi Brevo panelinde).
- **Hata**: gitmedi; "Gönder" ile yeniden denenir.
- **Belirsiz**: yanıt alınamadı, gitmiş olabilir. Toplu gönderim bunlara dokunmaz; Brevo kayıtlarına bakıp tek tek gönder.

## Kim açtı?
Paneldeki "Kutu" sütunu: **Henüz girmedi**, **Linke girdi** (sayfa yüklendi), **Açtı** (kutuya tıkladı). İlk zamanlar tutulur.
Bazı kurumsal e-posta filtreleri linkleri kendisi ziyaret eder; "Linke girdi" bu yüzden kesin sayılmaz. Panelden "Aç" ve test e-postası linkleri sayılmaz.

## Hatırlatma ve tek kişi

- **Hatırlatma:** E-postası gitmiş ama kutusunu açmamış kişilere gider. Aynı kişiye 24 saatte en çok bir kez. Metni `icerik/hatirlatma.html` dosyasında.
- **Kişi ekle / Düzenle:** E-postayı değiştirirseniz eski link kapanır ve kişi yeniden "Bekliyor" olur.

## Adlar ve ulaşmayan e-postalar

- **Ad soyad zorunlu.** Boşluklar temizlenir, baş harfler büyütülür. E-postada ve sayfada yalnız ilk ad kullanılır.
- **E-posta** küçük harfe çevrilir, boşlukları temizlenir.
- **Gönderilemedi:** Brevo e-postayı kabul etmedi. **Ulaşmadı:** kabul etti ama sonradan geri döndü. Panel açıkken teslim bilgisi kendiliğinden tazelenir; "Teslimi kontrol et" ile de bakılır.
- Sorunlu kişide "E-postayı düzelt" → "Kaydet ve gönder".

## Yayına kurma

`./deploy.sh kullanici@sunucu-ip` (sonraki güncellemelerde yalnız `./deploy.sh`). Sunucuya SSH erişimi, açık 80/443 portları ve alan adını sunucuya gösteren bir DNS kaydı gerekir.

## İndirim kodları

Gerçek kodlar `icerik/veri.js` dosyasındadır ve depoya konmaz. Depoyu yeni indirdiyseniz `icerik/veri.ornek.js` dosyasını `icerik/veri.js` adıyla kopyalayıp doldurun.
