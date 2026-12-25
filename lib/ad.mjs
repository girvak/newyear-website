// Ad ve e-posta düzeltme kuralları. CSV, panel, e-posta ve kişinin sayfası aynısını kullanır.
const buyukIlk = (s) => s.charAt(0).toLocaleUpperCase('tr') + s.slice(1);

// "  muhammed ENES  arslan " → "Muhammed Enes Arslan". Karışık yazılanlar (McDonald) korunur.
export function adDuzelt(ad) {
  return String(ad ?? '').replace(/\s+/g, ' ').trim()
    .replace(/[^\s\-.]+/g, (k) => {
      const tekTip = k === k.toLocaleLowerCase('tr') || k === k.toLocaleUpperCase('tr');
      return buyukIlk(tekTip ? k.toLocaleLowerCase('tr') : k);
    });
}

const UNVAN = new Set(['dr', 'prof', 'doç', 'av', 'sn', 'sayın', 'öğr', 'arş']);
// Hitapta yalnız ilk ad kullanılır; "Dr." ya da "M." gibi kısaltmalar atlanır.
export function ilkAd(ad) {
  const kelimeler = adDuzelt(ad).split(' ');
  return kelimeler.find((k) => !k.endsWith('.') && !UNVAN.has(k.toLocaleLowerCase('tr'))) || kelimeler[0];
}

// "<Enes@Ornek.COM>; " → "enes@ornek.com"
export function epostaDuzelt(e) {
  return String(e ?? '').replace(/[\s\u200B-\u200D\uFEFF<>]/g, '').replace(/^mailto:/i, '')
    .replace(/[.,;]+$/, '').replace(/İ/g, 'i').toLowerCase();
}
