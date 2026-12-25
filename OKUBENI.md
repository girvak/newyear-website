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
| Varsayılan e-posta konusu | `lib/yonetim.mjs` içindeki `KONU` |
| Kişiler, linkler, gönderim durumu | `data/kisiler.json` (yedekle) |

Panelde **E-posta** sekmesinden konu ve şablon düzenlenip kaydedilebilir. Kaydedilen şablon sunucudaki veri dizininde durur ve `icerik/` altındaki varsayılanın yerine geçer; "Varsayılana dön" onu siler.

## Yayın: https://happynewyear.girisimcilikvakfi.org
Sunucuda nginx zaten başka siteleri yayınlıyor. Uygulama Docker'da yalnız `127.0.0.1:2027` adresinde çalışır; `deploy.sh` nginx'e tek bir dosya (`yeniyil.conf`) ekler ve mevcut sertifikalardan alan adını kapsayanı kullanır.

1. Cloudflare > DNS: `A` kaydı, ad `happynewyear`, değer sunucunun IP'si (ana siteyle aynı ayar).
2. Bu bilgisayardan: `./deploy.sh girvak@sunucu-ip`
3. https://happynewyear.girisimcilikvakfi.org/yonetim açılır. **CSV'yi buraya yükle ve e-postaları buradan gönder**; bilgisayarındaki linkler yayında çalışmaz.

- Güncelleme: `./deploy.sh`. Kişi listesi `veri` biriminde kalır.
- Yedek: `docker compose -p yeniyil cp site:/app/data/kisiler.json ./kisiler-yedek.json`
- `docker compose -p yeniyil down -v` kişi listesini ve linkleri siler.
- Vercel ya da statik barındırma olmaz (kalıcı disk yok). Sunucunun tek kopyası çalışsın.
- Adres gönderimden sonra değişirse gönderilmiş linkler açılmaz.
- `data/` ve `.env` depoya girmez. `icerik/veri.js` indirim kodlarını içerir.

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
