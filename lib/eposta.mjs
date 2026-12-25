// E-posta gövdesi icerik/eposta.html şablonundan üretilir.
import { readFileSync } from 'node:fs';
import { ilkAd } from './ad.mjs';

export const kacir = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function epostaHazirla(sablonYolu, { ad, mesaj, ozelMesaj, link, kok }) {
  const sablon = readFileSync(sablonYolu, 'utf8');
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
