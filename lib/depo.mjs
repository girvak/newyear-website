// Kişi listesi tek bir JSON dosyasında. Yazma atomiktir: yarım dosya oluşmaz.
import { mkdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';

export function depoAc(dizin) {
  mkdirSync(dizin, { recursive: true, mode: 0o700 });
  const dosya = join(dizin, 'kisiler.json');
  let veri = { kisiler: [], ayar: { konu: '', gonderenAd: 'Girişimcilik Vakfı' } };
  try {
    veri = JSON.parse(readFileSync(dosya, 'utf8'));
  } catch (e) {
    // Bozuk dosyayı boş listeyle ezmemek için yalnız "dosya yok" durumu geçilir.
    if (e.code !== 'ENOENT') throw new Error(`${dosya} okunamadı: ${e.message}`);
  }
  const kaydet = () => {
    writeFileSync(`${dosya}.tmp`, JSON.stringify(veri, null, 2), { mode: 0o600 });
    renameSync(`${dosya}.tmp`, dosya);
  };
  return { veri, kaydet, dizin };
}
