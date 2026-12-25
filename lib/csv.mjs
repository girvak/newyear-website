// CSV okuma ve yazma. Excel'in Türkçe ayarı (noktalı virgül, Windows-1254) da desteklenir.
import { adDuzelt, epostaDuzelt } from './ad.mjs';

const coz = (tampon) => {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(tampon);
  } catch {
    return new TextDecoder('windows-1254').decode(tampon);
  }
};

function satirlar(metin, ayrac) {
  const sonuc = [];
  let satir = [], alan = '', tirnak = false;
  for (let i = 0; i < metin.length; i++) {
    const c = metin[i];
    if (tirnak) {
      if (c !== '"') alan += c;
      else if (metin[i + 1] === '"') { alan += '"'; i++; }
      else tirnak = false;
    } else if (c === '"' && alan === '') tirnak = true;
    else if (c === ayrac) { satir.push(alan); alan = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && metin[i + 1] === '\n') i++;
      satir.push(alan); sonuc.push(satir); satir = []; alan = '';
    } else alan += c;
  }
  if (tirnak) throw new Error('CSV içinde kapanmayan bir tırnak işareti var.');
  if (alan !== '' || satir.length) { satir.push(alan); sonuc.push(satir); }
  return sonuc;
}

const sade = (s) => s.toLocaleLowerCase('tr').replace(/ı/g, 'i').replace(/ş/g, 's').replace(/ğ/g, 'g')
  .replace(/ü/g, 'u').replace(/ö/g, 'o').replace(/ç/g, 'c').replace(/[^a-z]/g, '');

const BASLIK = {
  ad: ['adsoyad', 'adsoyadi', 'ad', 'isim', 'isimsoyisim', 'name', 'fullname'],
  soyad: ['soyad', 'soyadi', 'soyisim', 'surname', 'lastname'],
  email: ['email', 'eposta', 'mail', 'emailadresi', 'epostaadresi'],
  mesaj: ['yeniyilmesaji', 'mesaj', 'yeniyilmesj', 'message'],
};
const EPOSTA = /^[^\s@<>(),;:"]+@[^\s@<>(),;:"]+\.[^\s@<>(),;:".]{2,}$/;

// Panelden tek kişi eklerken de CSV ile aynı kurallar geçerli.
export function kisiDogrula(b) {
  const metin = (v) => String(v ?? '').trim();
  const email = epostaDuzelt(b.email);
  const ad = adDuzelt(b.ad);
  const mesaj = metin(b.mesaj);
  if (!EPOSTA.test(email)) throw new Error('E-posta geçersiz ya da boş.');
  if (!ad) throw new Error('Ad soyad zorunlu.');
  if (ad.length > 80) throw new Error('Ad 80 karakterden uzun.');
  if (mesaj.length > 700) throw new Error('Mesaj 700 karakterden uzun.');
  return { ad, email, mesaj };
}

export function kisileriOku(tampon) {
  const metin = coz(tampon).replace(/^\uFEFF/, '');
  const ilk = metin.split(/\r?\n/, 1)[0];
  const ayrac = [';', ',', '\t'].sort((a, b) => ilk.split(b).length - ilk.split(a).length)[0];
  const [bas, ...govde] = satirlar(metin, ayrac);
  if (!bas) throw new Error('Dosya boş.');
  const basliklar = bas.map(sade);
  const sutun = Object.fromEntries(Object.entries(BASLIK).map(([k, v]) => [k, basliklar.findIndex((b) => v.includes(b))]));
  if (sutun.email < 0) throw new Error('"email" sütunu bulunamadı. İlk satırda: ad soyad, email, yeni yıl mesajı olmalı.');
  if (sutun.ad < 0) throw new Error('"ad soyad" sütunu bulunamadı. İlk satırda: ad soyad, email, yeni yıl mesajı olmalı.');

  const kisiler = [], hatalar = [], uyarilar = [], gorulen = new Set();
  govde.forEach((s, i) => {
    const no = i + 2;
    if (s.every((a) => !a.trim())) return;
    const al = (k) => (sutun[k] >= 0 ? (s[sutun[k]] || '').trim() : '');
    const email = epostaDuzelt(al('email'));
    const ad = adDuzelt([al('ad'), al('soyad')].join(' '));
    const mesaj = al('mesaj');
    if (!EPOSTA.test(email)) return hatalar.push(`${no}. satır: e-posta geçersiz ya da boş (${email || 'boş'}).`);
    if (gorulen.has(email)) return hatalar.push(`${no}. satır: ${email} dosyada daha önce geçiyor, atlandı.`);
    if (!ad) return hatalar.push(`${no}. satır: ad soyad boş (${email}).`);
    if (ad.length > 80) return hatalar.push(`${no}. satır: ad 80 karakterden uzun.`);
    if (mesaj.length > 700) return hatalar.push(`${no}. satır: mesaj 700 karakterden uzun (${mesaj.length}).`);
    gorulen.add(email);
    if (!mesaj) uyarilar.push(`${no}. satır: mesaj yok, genel mesaj kullanılacak.`);
    kisiler.push({ ad, email, mesaj });
  });
  if (kisiler.length > 5000) throw new Error('Tek dosyada en fazla 5000 kişi olabilir.');
  return { kisiler, hatalar, uyarilar };
}

// Formül olarak çalışabilecek hücrelerin başına ' koyar.
export const csvYaz = (tablo) => '\uFEFF' + tablo
  .map((s) => s.map((h) => {
    let v = String(h ?? '');
    if (/^[=+\-@\t\r]/.test(v)) v = `'${v}`;
    return `"${v.replace(/"/g, '""')}"`;
  }).join(';'))
  .join('\r\n');
