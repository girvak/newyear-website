// Brevo "gönderildi" dese de e-posta sonradan geri dönebilir. Teslim kayıtları buradan okunur.
const SORUN = {
  hardbounce: 'Adres bulunamadı ya da e-posta reddedildi',
  bounce: 'E-posta geri döndü',
  softbounce: 'Geçici olarak teslim edilemedi (kutu dolu ya da sunucu yanıt vermiyor)',
  blocked: 'Brevo bu adrese göndermeyi engelledi',
  invalid: 'E-posta adresi geçersiz',
  invalidemail: 'E-posta adresi geçersiz',
  error: 'Teslim hatası',
};
const sade = (e) => String(e).toLowerCase().replace(/[_\s]/g, '').replace(/s$/, '');
// Brevo gün sınırını hesabın saatine göre çizer.
const gun = (t) => new Date(t).toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' });

export function teslimKur({ depo, ayar, konu }) {
  let suren = null, son = 0;
  // Henüz teslimi doğrulanmamış gönderimler.
  const bekleyenler = () => depo.veri.kisiler.filter((k) => k.gonderim && !k.teslim && (k.durum === 'gonderildi' || k.durum === 'belirsiz' || k.durum === 'ulasmadi'));

  async function oku() {
    const liste = bekleyenler();
    if (!liste.length) return;
    // En çok 90 gün geriye; saat dilimi farkı için bir gün pay.
    const ilk = Math.max(Math.min(...liste.map((k) => Date.parse(k.gonderim))) - 86400000, Date.now() - 89 * 86400000);
    const olaylar = [];
    for (let sayfa = 0; sayfa < 40; sayfa++) {
      const u = new URL('statistics/events', ayar.brevoAdres);
      u.search = new URLSearchParams({ startDate: gun(ilk), endDate: gun(Date.now()), limit: '2500', offset: String(sayfa * 2500) });
      const y = await fetch(u, { headers: { 'api-key': ayar.brevoAnahtar, accept: 'application/json' }, signal: AbortSignal.timeout(20000) });
      if (!y.ok) throw new Error(`Teslim bilgisi alınamadı (Brevo ${y.status}).`);
      const parca = (await y.json()).events || [];
      olaylar.push(...parca);
      if (parca.length < 2500) break;
    }
    for (const k of liste) {
      // Mesaj kimliği yoksa (yanıt alınamayan gönderim) adres, konu ve zamandan eşleştirilir.
      const benim = olaylar.filter((o) => (k.mesajId ? o.messageId === k.mesajId
        : o.email === k.email && o.subject === (k.konu || konu) && Date.parse(o.date) >= Date.parse(k.gonderim) - 5 * 60000));
      if (!benim.length || !depo.veri.kisiler.includes(k) || k.durum === 'gonderiliyor') continue;
      if (benim.some((o) => ['delivered', 'opened', 'click'].includes(sade(o.event)))) {
        Object.assign(k, { durum: 'gonderildi', teslim: true, hata: '' });
        continue;
      }
      const sorun = benim.find((o) => Object.hasOwn(SORUN, sade(o.event)));
      if (sorun) Object.assign(k, { durum: 'ulasmadi', hata: SORUN[sade(sorun.event)] });
    }
    depo.kaydet();
  }

  return {
    kontrol() {
      suren ||= oku().finally(() => { suren = null; son = Date.now(); });
      return suren;
    },
    // Panel açıkken dakikada en çok bir kez, yanıtı bekletmeden.
    arkadaKontrol() {
      if (ayar.brevoAnahtar && Date.now() - son > 60000 && bekleyenler().length) this.kontrol().catch((e) => console.error(e.message));
    },
  };
}
