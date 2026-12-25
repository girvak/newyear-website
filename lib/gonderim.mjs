// Brevo ile tek tek gönderim. Aynı kişiye iki kez gitmemesi için:
// gönderimden önce durum ve idempotencyKey diske yazılır; sonucu bilinmeyenler kendiliğinden yinelenmez.
import { randomUUID } from 'node:crypto';

export const GONDEREN = 'info@girisimcilikvakfi.org';
const bekle = (ms) => new Promise((r) => setTimeout(r, ms));

export async function brevoGonder({ adres, anahtar, govde }) {
  let y;
  try {
    y = await fetch(adres, {
      method: 'POST',
      headers: { 'api-key': anahtar, accept: 'application/json', 'content-type': 'application/json' },
      body: JSON.stringify(govde),
      signal: AbortSignal.timeout(20000),
    });
  } catch (e) {
    return { durum: 'belirsiz', hata: `Brevo'dan yanıt alınamadı (${e.name}). Brevo kayıtlarından kontrol edin.` };
  }
  const j = await y.json().catch(() => ({}));
  if (y.ok) return { durum: 'gonderildi', mesajId: j.messageId || '' };
  if (j.code === 'duplicate_parameter') return { durum: 'gonderildi', mesajId: '' };
  if (y.status === 429) return { durum: 'sinir', sure: Number(y.headers.get('x-sib-ratelimit-reset')) || 30 };
  if (y.status >= 500) return { durum: 'belirsiz', hata: `Brevo sunucu hatası (${y.status}).` };
  return { durum: 'hata', hata: `${y.status}: ${j.message || j.code || 'bilinmeyen hata'}`, durdur: y.status === 401 || y.status === 403 };
}

// Asıl e-posta ve hatırlatma ayrı alanlarda izlenir; biri ötekinin durumunu bozmaz.
const ALAN = {
  asil: { durum: 'durum', hata: 'hata', anahtar: 'anahtar', zaman: 'gonderim' },
  hatirlatma: { durum: 'hatirlatmaDurum', hata: 'hatirlatmaHata', anahtar: 'hatirlatmaAnahtar', zaman: 'hatirlatma' },
};

export function gonderimKur({ depo, ayar, govdeUret }) {
  const is = { suruyor: false, toplam: 0, biten: 0, sonHata: '' };

  // Sunucu gönderim ortasında kapandıysa sonuç bilinmiyor demektir.
  for (const k of depo.veri.kisiler) {
    for (const a of Object.values(ALAN)) if (k[a.durum] === 'gonderiliyor') Object.assign(k, { [a.durum]: 'belirsiz', [a.hata]: 'Gönderim sırasında sunucu kapandı.' });
  }
  depo.kaydet();

  async function calistir(liste, tur) {
    const a = ALAN[tur];
    try {
      for (const k of liste) {
        if (!depo.veri.kisiler.includes(k)) { is.biten++; continue; } // bu arada silinmiş
        if (tur === 'hatirlatma' && k.acildi) { is.biten++; continue; } // kuyruktayken açmış
        k[a.anahtar] ||= randomUUID();
        Object.assign(k, { [a.durum]: 'gonderiliyor', [a.hata]: '', [a.zaman]: new Date().toISOString() });
        if (tur === 'asil') Object.assign(k, { teslim: false, mesajId: '' });
        depo.kaydet();
        let s;
        try {
          const govde = govdeUret(k, tur);
          govde.headers = { idempotencyKey: k[a.anahtar] };
          if (tur === 'asil') k.konu = govde.subject; // konu sonradan değişse de teslim kaydı eşleşsin
          for (let deneme = 0; deneme < 4; deneme++) {
            s = await brevoGonder({ adres: ayar.brevoAdres, anahtar: ayar.brevoAnahtar, govde });
            if (s.durum !== 'sinir') break;
            await bekle(Math.min(s.sure, 120) * 1000);
          }
          if (s.durum === 'sinir') s = { durum: 'hata', hata: 'Brevo hız sınırı aşıldı, sonra yeniden deneyin.', durdur: true };
        } catch (e) {
          s = { durum: 'hata', hata: e.message, durdur: true };
        }
        Object.assign(k, { [a.durum]: s.durum, [a.hata]: s.hata || '', [a.zaman]: new Date().toISOString() });
        if (tur === 'asil') k.mesajId = s.mesajId || '';
        depo.kaydet();
        is.biten++;
        if (s.durdur) { is.sonHata = s.hata; break; }
        await bekle(120);
      }
    } finally {
      is.suruyor = false;
    }
  }

  return {
    is,
    baslat(liste, tur = 'asil') {
      if (is.suruyor) throw new Error('Zaten süren bir gönderim var.');
      Object.assign(is, { suruyor: true, tur, toplam: liste.length, biten: 0, sonHata: '' });
      calistir(liste, tur).catch((e) => { is.sonHata = e.message; });
    },
  };
}
