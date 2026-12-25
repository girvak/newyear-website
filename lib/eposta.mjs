// E-posta gövdesi şablondan üretilir: panelde kaydedilen ya da icerik/ altındaki varsayılan.
import { ilkAd } from './ad.mjs';

export const kacir = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function epostaHazirla(sablon, { ad, mesaj, ozelMesaj, link, kok }) {
  if (!sablon.includes('{{link}}')) throw new Error('E-posta şablonunda {{link}} yok; kişiler hediyesine ulaşamaz.');
  const degerler = {
    selam: kacir(ad ? `Merhaba ${ilkAd(ad)},` : 'Merhaba,'),
    ad: kacir(ilkAd(ad)),
    mesaj: kacir(mesaj).replace(/\r?\n/g, '<br>'),
    // Yalnız CSV'de mesajı olan kişide görünür.
    ozel_not: ozelMesaj
      ? `<p style="margin:0 0 16px;padding:14px 0;text-align:center;font-style:italic;border-top:1px solid #e6d5c9;border-bottom:1px solid #e6d5c9;">${kacir(ozelMesaj).replace(/\r?\n/g, '<br>')}</p>`
      : '',
    link: kacir(link),
    kok: kacir(kok),
  };
  // Tek geçiş: kişinin mesajında {{...}} yazsa da yeniden işlenmez.
  return sablon.replace(/\{\{(\w+)\}\}/g, (tam, k) => (Object.hasOwn(degerler, k) ? degerler[k] : tam));
}
