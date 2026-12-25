'use strict';
{
  const $ = (i) => document.getElementById(i);
  const el = (ad, sinif, metin) => {
    const e = document.createElement(ad);
    if (sinif) e.className = sinif;
    if (metin != null) e.textContent = metin;
    return e;
  };
  const DURUM = { bekliyor: 'Bekliyor', gonderiliyor: 'Gönderiliyor', gonderildi: 'Gönderildi', hata: 'Gönderilemedi', belirsiz: 'Belirsiz', ulasmadi: 'Ulaşmadı' };
  const SORUNLU = ['hata', 'belirsiz', 'ulasmadi'];
  let veri = null, dosya = null, zamanlayici = 0, bildirimZ = 0, mailZ = 0;

  function bildir(m) {
    $('bildirim').textContent = m;
    $('bildirim').hidden = false;
    clearTimeout(bildirimZ);
    bildirimZ = setTimeout(() => { $('bildirim').hidden = true; }, 6000);
  }

  async function api(uc, govde, ham) {
    const y = await fetch(`/yonetim/api/${uc}`, govde === undefined ? {} : {
      method: 'POST',
      headers: { 'content-type': ham ? 'application/octet-stream' : 'application/json' },
      body: ham ? govde : JSON.stringify(govde),
    });
    const j = await y.json();
    if (!y.ok) {
      if (y.status === 401 && uc !== 'giris') girisGoster();
      throw new Error(j.hata);
    }
    return j;
  }

  // Düğme işlemi sürerken ikinci kez basılamaz; hata ekranda gösterilir.
  const eylem = (dugme, is) => async () => {
    dugme.disabled = true;
    try { await is(); } catch (e) { bildir(e.message); }
    dugme.disabled = false;
    if (veri) gonderDugmesi();
  };

  // Giriş iki adım: e-postaya kod iste, sonra kodu gir.
  function kodAdimi(acik) {
    $('kodAdimi').hidden = !acik;
    $('yenidenKod').hidden = !acik;
    $('kod').required = acik;
    $('kod').value = '';
    $('girisDugme').textContent = acik ? 'Giriş yap' : 'Kod gönder';
    $('girisHata').textContent = '';
  }

  function girisGoster() {
    clearTimeout(zamanlayici);
    veri = null;
    $('panel').hidden = true;
    $('giris').hidden = false;
    kodAdimi(false);
    $('eposta').focus();
  }

  const bekleyen = () => veri.kisiler.filter((k) => k.durum === 'bekliyor' || k.durum === 'hata').length;
  const mailAlanlari = () => ({ gonderenAd: $('gonderenAd').value, tur: $('tur').value });
  const hatirlanacak = () => veri.kisiler.filter((k) => k.hatirlatilabilir).length;
  const konuYaz = () => { $('konu').value = $('tur').value === 'hatirlatma' ? veri.hatirlatmaKonusu : veri.konu; };
  const tarih = (t) => new Date(t).toLocaleString('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

  function gonderDugmesi() {
    const n = bekleyen();
    $('gonder').textContent = n ? `${n} kişiye gönder` : 'Gönderilecek kimse yok';
    $('gonder').disabled = !n || veri.engeller.length > 0 || veri.is.suruyor;
    const h = hatirlanacak();
    $('hatirlat').textContent = h ? `Açmayan ${h} kişiye hatırlat` : 'Hatırlatılacak kimse yok';
    $('hatirlat').disabled = !h || veri.engeller.length > 0 || veri.is.suruyor;
    $('test').disabled = !veri.testHazir;
  }

  function ciz(v) {
    veri = v;
    $('giris').hidden = true;
    $('panel').hidden = false;
    $('gonderen').textContent = v.gonderen;
    konuYaz();
    $('engeller').hidden = !v.engeller.length;
    $('engeller').replaceChildren(...v.engeller.map((e) => el('li', '', e)));
    const say = (d) => v.kisiler.filter((k) => d.includes(k.durum)).length;
    $('ozet').replaceChildren(...[['Kişi', v.kisiler.length], ['Gönderildi', say(['gonderildi'])], ['Bekliyor', say(['bekliyor', 'gonderiliyor'])], ['Sorunlu', say(SORUNLU)], ['Kutusunu açan', v.kisiler.filter((k) => k.acildi).length]].map(([a, n]) => {
      const d = el('div');
      d.append(el('dt', '', a), el('dd', '', n));
      return d;
    }));
    const { is } = v;
    $('cubuk').hidden = !is.suruyor;
    $('cubuk').max = is.toplam || 1;
    $('cubuk').value = is.biten;
    $('ilerleme').textContent = is.suruyor ? `Gönderiliyor: ${is.biten} / ${is.toplam}. Sunucuyu kapatmayın.`
      : is.sonHata ? `Gönderim durdu: ${is.sonHata}`
      : is.toplam ? `Son ${is.tur === 'hatirlatma' ? 'hatırlatma' : 'gönderim'} bitti: ${is.biten} / ${is.toplam}.`
      : 'İlk e-posta bekleyenlere gider. Hatırlatma, e-posta almış ama kutusunu açmamış olanlara gider (kişi başı 24 saatte en çok bir).';
    tablo();
    gonderDugmesi();
    clearTimeout(zamanlayici);
    if (is.suruyor) zamanlayici = setTimeout(() => api('durum').then(ciz).catch((e) => bildir(e.message)), 1200);
  }

  function tablo() {
    const q = $('ara').value.trim().toLocaleLowerCase('tr');
    const suz = $('suz').value;
    const liste = veri.kisiler.filter((k) => (!q || `${k.ad} ${k.email}`.toLocaleLowerCase('tr').includes(q))
      && (!suz || (suz === 'sorunlu' ? SORUNLU.includes(k.durum) : (suz === 'acti') === Boolean(k.acildi))));
    $('bos').textContent = veri.kisiler.length ? (liste.length > 300 ? `İlk 300 kişi gösteriliyor (toplam ${liste.length}). Aramayı kullanın.` : liste.length ? '' : 'Aramaya ya da süzgece uyan kimse yok.') : 'Henüz kimse yok. Bir CSV yükleyin.';
    $('kisiler').replaceChildren(...liste.slice(0, 300).map(satir));
  }

  function satir(k) {
    const tr = el('tr');
    const kim = el('td');
    kim.append(el('b', '', k.ad || '(adsız)'), el('small', '', k.email));
    const mesaj = el('td', 'mesaj');
    mesaj.append(el('div', '', k.mesaj || 'Genel mesaj'));
    const d = el('td');
    d.append(el('span', `rozet ${k.durum}`, DURUM[k.durum] || k.durum));
    if (k.teslim) d.append(el('small', '', 'Ulaştı'));
    if (k.hata) d.append(el('small', '', k.hata));
    const h = el('td');
    const [ad, sinif, t] = k.acildi ? ['Açtı', 'gonderildi', k.acildi] : k.ziyaret ? ['Linke girdi', '', k.ziyaret] : ['Henüz girmedi', '', null];
    h.append(el('span', `rozet ${sinif}`, ad));
    if (t) h.append(el('small', '', tarih(t)));
    const not = { gonderildi: 'Hatırlatıldı', hata: 'Hatırlatma gitmedi', belirsiz: 'Hatırlatma belirsiz' }[k.hatirlatmaDurum];
    if (not) h.append(el('small', '', `${not}: ${tarih(k.hatirlatma)}`));
    if (k.hatirlatmaHata) h.append(el('small', '', k.hatirlatmaHata));
    const i = el('td', 'islem');
    const dugme = (ad, is) => {
      const b = el('button', '', ad);
      b.type = 'button';
      b.onclick = eylem(b, is);
      i.append(b);
      return b;
    };
    dugme('Linki kopyala', async () => { await navigator.clipboard.writeText(k.link); bildir('Link kopyalandı.'); });
    const ac = el('a', 'bag', 'Aç');
    ac.href = `${k.link}?onizleme=1`; ac.target = '_blank'; ac.rel = 'noopener';
    i.append(ac);
    const g = dugme(['gonderildi', 'belirsiz', 'ulasmadi'].includes(k.durum) ? 'Yeniden gönder' : 'Gönder', async () => {
      const uyari = k.durum === 'belirsiz' ? '\nÖnceki denemenin sonucu belli değil; kişi iki mail alabilir. Önce Brevo kayıtlarına bakın.' : '';
      if (confirm(`${k.email} adresine "${veri.konu}" konulu e-posta gönderilsin mi?${uyari}`)) ciz(await api('gonder', { ...mailAlanlari(), tur: 'asil', token: k.token }));
    });
    g.disabled = veri.engeller.length > 0 || veri.is.suruyor;
    dugme(['hata', 'ulasmadi'].includes(k.durum) ? 'E-postayı düzelt' : 'Düzenle', async () => kisiAc(k)).disabled = veri.is.suruyor;
    dugme('Sil', async () => {
      if (confirm(`${k.email} listeden silinsin mi? Linki artık çalışmaz.`)) ciz(await api('sil', { token: k.token }));
    });
    tr.append(kim, mesaj, d, h, i);
    return tr;
  }

  let duzenlenen = null;
  function kisiAc(k) {
    duzenlenen = k;
    $('kisiBaslik').textContent = k ? 'Kişiyi düzenle' : 'Kişi ekle';
    $('kAd').value = k?.ad || '';
    $('kEmail').value = k?.email || '';
    $('kMesaj').value = k?.mesaj || '';
    $('kisiHata').textContent = '';
    $('kaydetGonder').hidden = !(k && ['hata', 'ulasmadi'].includes(k.durum)) || veri.engeller.length > 0 || veri.is.suruyor;
    $('kisiKutu').showModal();
  }
  $('ekle').onclick = () => kisiAc(null);
  $('vazgec').onclick = () => $('kisiKutu').close();
  $('kisiForm').onsubmit = async (e) => {
    e.preventDefault();
    const email = $('kEmail').value.trim().toLowerCase();
    const gonder = e.submitter === $('kaydetGonder');
    if (duzenlenen && email !== duzenlenen.email && ['gonderildi', 'belirsiz'].includes(duzenlenen.durum)
      && !confirm('E-posta değişiyor. Eski adrese giden link kapanacak ve kişiye yeniden göndermeniz gerekecek. Devam edilsin mi?')) return;
    $('kaydet').disabled = true;
    $('kisiHata').textContent = '';
    try {
      ciz(await api('kisi', { token: duzenlenen?.token, ad: $('kAd').value, email, mesaj: $('kMesaj').value }));
      $('kisiKutu').close();
      mailOnizle();
      bildir('Kaydedildi.');
      if (gonder) {
        const k = veri.kisiler.find((x) => x.email === email);
        if (k) {
          ciz(await api('gonder', { ...mailAlanlari(), tur: 'asil', token: k.token }));
          bildir('Kaydedildi, e-posta yeniden gönderiliyor.');
        }
      }
    } catch (h) {
      if ($('kisiKutu').open) $('kisiHata').textContent = h.message;
      else bildir(h.message);
    }
    $('kaydet').disabled = false;
  };

  function mailOnizle() {
    clearTimeout(mailZ);
    mailZ = setTimeout(async () => {
      try { $('mail').srcdoc = (await api('eposta-onizle', mailAlanlari())).html; } catch (e) { bildir(e.message); }
    }, 300);
  }

  async function ac() {
    const v = await api('durum');
    $('gonderenAd').value = v.ayar.gonderenAd;
    ciz(v);
    mailOnizle();
  }

  async function kodIste() {
    await api('kod', { email: $('eposta').value });
    kodAdimi(true);
    $('kod').focus();
  }
  $('giris').onsubmit = async (e) => {
    e.preventDefault();
    $('girisDugme').disabled = true;
    $('girisHata').textContent = '';
    try {
      if ($('kodAdimi').hidden) await kodIste();
      else {
        await api('giris', { email: $('eposta').value, kod: $('kod').value });
        kodAdimi(false);
        await ac();
      }
    } catch (h) { $('girisHata').textContent = h.message; }
    $('girisDugme').disabled = false;
  };
  $('eposta').oninput = () => { if (!$('kodAdimi').hidden) kodAdimi(false); };
  $('yenidenKod').onclick = async () => {
    try { await kodIste(); } catch (h) { $('girisHata').textContent = h.message; }
  };
  $('cikis').onclick = async () => { await api('cikis', {}); girisGoster(); };

  $('dosya').onchange = async () => {
    const kutu = $('onizleme');
    kutu.hidden = true;
    dosya = $('dosya').files[0];
    if (!dosya) return;
    try {
      const s = await api('onizle', dosya, true);
      kutu.replaceChildren(el('b', '', `${s.yeni} yeni, ${s.guncellenen} güncellenecek kişi. ${s.hatalar.length} satır atlanacak.`));
      for (const [baslik, l] of [['Atlanan satırlar', s.hatalar], ['Notlar', s.uyarilar]]) {
        if (!l.length) continue;
        const u = el('ul');
        u.append(...l.slice(0, 100).map((m) => el('li', '', m)));
        kutu.append(el('p', '', `${baslik} (${l.length})`), u);
      }
      let sil = null;
      if (s.listedeOlmayan) {
        const lb = el('label');
        sil = el('input');
        sil.type = 'checkbox';
        lb.append(sil, ` Dosyada olmayan ${s.listedeOlmayan} kişiyi sil (linkleri kapanır)`);
        kutu.append(lb);
      }
      const b = el('button', 'ana', 'Listeyi kaydet');
      b.type = 'button';
      b.disabled = !s.yeni && !s.guncellenen;
      b.onclick = async () => {
        b.disabled = true;
        try {
          ciz(await api(`ice-aktar${sil?.checked ? '?sil=1' : ''}`, dosya, true));
          kutu.hidden = true;
          $('dosya').value = '';
          mailOnizle();
          bildir('Liste kaydedildi. Her kişiye özel link hazır.');
        } catch (e) { bildir(e.message); b.disabled = false; }
      };
      kutu.append(b);
      kutu.hidden = false;
    } catch (e) { bildir(e.message); $('dosya').value = ''; }
  };

  $('ornek').onclick = (e) => {
    e.preventDefault();
    const a = el('a');
    a.href = URL.createObjectURL(new Blob(['\uFEFFad soyad;email;yeni yıl mesajı\r\nDeniz Yılmaz;deniz@example.com;"Yeni yıl size sağlık ve güzellik getirsin."\r\nMuhammed Enes Arslan;enes@example.com;\r\n'], { type: 'text/csv' }));
    a.download = 'ornek-liste.csv';
    a.click();
    URL.revokeObjectURL(a.href);
  };

  $('gonderenAd').onchange = mailOnizle;
  $('tur').onchange = () => { konuYaz(); mailOnizle(); };
  $('hatirlat').onclick = eylem($('hatirlat'), async () => {
    const n = hatirlanacak();
    if (confirm(`Kutusunu açmayan ${n} kişiye "${veri.hatirlatmaKonusu}" konulu hatırlatma gönderilsin mi? Bu geri alınamaz.`)) ciz(await api('hatirlat', { ...mailAlanlari(), adet: n }));
  });
  $('ara').oninput = tablo;
  $('suz').onchange = tablo;
  $('teslim').onclick = eylem($('teslim'), async () => {
    ciz(await api('teslim', {}));
    const n = veri.kisiler.filter((k) => k.durum === 'ulasmadi').length;
    bildir(n ? `${n} kişiye e-posta ulaşmadı. "E-postası sorunlu olanlar" süzgecinden görebilirsiniz.` : 'Ulaşmayan e-posta görünmüyor. Teslim bilgisi birkaç dakika gecikebilir.');
  });
  // Açık panel, açılmaları yarım dakikada bir tazeler.
  setInterval(() => { if (veri && !veri.is.suruyor && !document.hidden) api('durum').then(ciz).catch(() => {}); }, 30000);
  $('test').onclick = eylem($('test'), async () => {
    await api('test', { ...mailAlanlari(), alici: $('alici').value });
    bildir('Test e-postası Brevo\'ya iletildi. Gelen kutunuzu ve spam klasörünüzü kontrol edin.');
  });
  $('gonder').onclick = eylem($('gonder'), async () => {
    const n = bekleyen();
    if (confirm(`${n} kişiye "${veri.konu}" konulu e-posta gönderilsin mi? Bu geri alınamaz.`)) ciz(await api('gonder', { ...mailAlanlari(), tur: 'asil', adet: n }));
  });

  ac().catch(girisGoster);
}
