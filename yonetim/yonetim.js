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
  let sablon = null, kirli = false, gorunum = 'genis';

  const SEKMELER = { genel: 'genel', kisiler: 'kisilerSekme', eposta: 'epostaSekme' };
  function sekme(ad) {
    if (!SEKMELER[ad]) ad = 'genel';
    for (const [k, id] of Object.entries(SEKMELER)) {
      $(id).hidden = k !== ad;
      $(`s-${k}`).setAttribute('aria-selected', String(k === ad));
    }
    history.replaceState(null, '', `#${ad}`);
  }

  // Rakamlar 5×7 noktayla çizilir.
  const RAKAM = {
    0: '01110100011001110101110011000101110', 1: '00100011000010000100001000010001110', 2: '01110100010000100010001000100011111',
    3: '11111000100010000010000011000101110', 4: '00010001100101010010111110001000010', 5: '11111100001111000001000011000101110',
    6: '00110010001000011110100011000101110', 7: '11111000010001000100010000100001000', 8: '01110100011000101110100011000101110',
    9: '01110100011000101111000010001001100', '%': '11000110010001000100010001001100011',
  };
  function noktali(metin) {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    const harfler = [...String(metin)];
    svg.setAttribute('viewBox', `0 0 ${harfler.length * 6 - 1} 7`);
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', metin);
    harfler.forEach((h, i) => [...RAKAM[h].replace(/ /g, '')].forEach((d, n) => {
      if (d !== '1') return;
      const c = document.createElementNS(NS, 'circle');
      c.setAttribute('cx', i * 6 + (n % 5) + 0.5);
      c.setAttribute('cy', Math.floor(n / 5) + 0.5);
      c.setAttribute('r', 0.4);
      svg.append(c);
    }));
    return svg;
  }

  function istatistik(v) {
    const say = (f) => v.kisiler.filter(f).length;
    const gonderilen = say((k) => k.durum === 'gonderildi');
    const acan = say((k) => k.acildi);
    $('ozet').replaceChildren(...[
      ['Kişi', v.kisiler.length, ''], ['Gönderildi', gonderilen, 'yesil'], ['Bekliyor', say((k) => k.durum === 'bekliyor' || k.durum === 'gonderiliyor'), 'gri'],
      ['Sorunlu', say((k) => SORUNLU.includes(k.durum)), 'kirmizi'], ['Kutusunu açan', acan, 'altin-n'],
    ].map(([ad, n, renk]) => {
      const d = el('div', `kart ${renk}`);
      const dd = el('dd', 'nokta');
      dd.append(noktali(n));
      d.append(el('dt', '', ad), dd);
      return d;
    }));
    const ulasan = say((k) => k.durum === 'gonderildi' || k.acildi);
    const oran = ulasan ? Math.min(100, Math.round((acan / ulasan) * 100)) : 0;
    $('oran').replaceChildren(noktali(`${oran}%`));
    $('oranNot').textContent = ulasan ? `${ulasan} gönderimden ${acan} kişi kutusunu açtı.` : 'Henüz gönderim yapılmadı.';
    $('oranSerit').style.width = `${oran}%`;
    const tum = v.kisiler.length || 1;
    $('huni').replaceChildren(...[
      ['Gönderildi', gonderilen], ['Ulaştığı doğrulandı', say((k) => k.teslim)], ['Linke girdi', say((k) => k.ziyaret || k.acildi)], ['Kutuyu açtı', acan],
    ].map(([ad, n]) => {
      const li = el('li');
      const serit = el('div', 'serit');
      const dolu = el('span');
      dolu.style.width = `${(n / tum) * 100}%`;
      serit.append(dolu);
      li.append(el('span', '', ad), el('b', '', n), serit);
      return li;
    }));
    const son = v.kisiler.filter((k) => k.acildi).sort((a, b) => b.acildi.localeCompare(a.acildi)).slice(0, 5);
    $('sonAcan').replaceChildren(...(son.length ? son.map((k) => {
      const li = el('li');
      li.append(el('b', '', k.ad || k.email), el('small', '', tarih(k.acildi)));
      return li;
    }) : [el('li', 'ipucu', 'Henüz kimse açmadı.')]));
    const sorunlu = say((k) => SORUNLU.includes(k.durum));
    $('sorunBaslik').textContent = sorunlu ? `${sorunlu} kişide e-posta sorunu var` : 'Sorunlu e-posta yok';
    $('sorunNot').textContent = sorunlu ? 'Adresi düzeltip yeniden gönderebilirsiniz.' : 'Ulaşmayan ya da gönderilemeyen olursa burada görünür.';
    $('sorunGit').hidden = !sorunlu;
    const bekleyenHatirlatma = hatirlanacak();
    $('hatirBaslik').textContent = bekleyenHatirlatma ? `${bekleyenHatirlatma} kişiye hatırlatılabilir` : 'Hatırlatılacak kimse yok';
  }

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
  const tarih = (t) => new Date(t).toLocaleString('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

  function gonderDugmesi() {
    const n = bekleyen();
    $('gonder').textContent = n ? `${n} kişiye gönder` : 'Gönderilecek kimse yok';
    $('gonder').disabled = !n || veri.engeller.length > 0 || veri.is.suruyor || kirli;
    const h = hatirlanacak();
    $('hatirlat').textContent = h ? `Açmayan ${h} kişiye hatırlat` : 'Hatırlatılacak kimse yok';
    $('hatirlat').disabled = !h || veri.engeller.length > 0 || veri.is.suruyor || kirli;
    $('test').disabled = !veri.testHazir || kirli;
    $('sablonKaydet').disabled = !kirli || veri.is.suruyor;
    $('varsayilan').hidden = !sablon?.ozel;
    // Test ve gönderim kaydedilmiş şablonu kullanır.
    $('sablonDurum').textContent = kirli ? 'Kaydedilmedi. Göndermeden önce kaydedin.' : sablon?.ozel ? 'Kaydettiğiniz şablon kullanılıyor.' : 'Varsayılan şablon.';
  }

  function ciz(v) {
    veri = v;
    $('giris').hidden = true;
    $('panel').hidden = false;
    $('gonderen').textContent = v.gonderen;
    $('engeller').hidden = !v.engeller.length;
    $('engeller').replaceChildren(...v.engeller.map((e) => el('li', '', e)));
    istatistik(v);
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

  const IKON = {
    'Linki kopyala': 'M9 9h10v11H9zM5 15V4h10',
    'Sayfasını aç': 'M14 5h5v5M19 5l-8 8M17 14v5H5V7h5',
    'Gönder': 'M4 12 20 4l-5 16-3-7-8-1z',
    'Yeniden gönder': 'M4 12 20 4l-5 16-3-7-8-1z',
    'Düzenle': 'M5 19h4L19 9l-4-4L5 15zM13 7l4 4',
    'E-postayı düzelt': 'M5 19h4L19 9l-4-4L5 15zM13 7l4 4',
    'Sil': 'M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12',
  };
  function ikonlu(e, ad) {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    const yol = document.createElementNS(NS, 'path');
    yol.setAttribute('d', IKON[ad]);
    svg.append(yol);
    e.replaceChildren(svg);
    e.classList.add('ikon');
    e.dataset.ad = ad; // üzerine gelince görünen etiket
    e.setAttribute('aria-label', ad);
  }

  function satir(k) {
    const tr = el('tr');
    const kim = el('td');
    kim.append(el('b', '', k.ad || '(adsız)'), el('small', '', k.email));
    const mesaj = el('td', 'mesaj');
    mesaj.append(el('div', '', k.mesaj || 'Genel mesaj'));
    mesaj.title = k.mesaj || '';
    kim.title = `${k.ad} ${k.email}`;
    const d = el('td');
    d.append(el('span', `rozet ${k.durum}`, DURUM[k.durum] || k.durum));
    if (k.teslim) d.append(el('small', '', 'Ulaştı'));
    if (k.hata) d.append(el('small', '', k.hata));
    if (k.hata) d.title = k.hata;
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
      if (IKON[ad]) ikonlu(b, ad);
      i.append(b);
      return b;
    };
    dugme('Linki kopyala', async () => { await navigator.clipboard.writeText(k.link); bildir('Link kopyalandı.'); });
    const ac = el('a');
    ikonlu(ac, 'Sayfasını aç');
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
      try {
        $('mail').srcdoc = (await api('eposta-onizle', { ...mailAlanlari(), ...(kirli && { html: sablon.html }) })).html;
        $('sablonHata').textContent = '';
      } catch (e) { $('sablonHata').textContent = e.message; }
    }, 300);
  }

  function degisti() {
    kirli = true;
    gonderDugmesi();
  }

  async function sablonYukle() {
    sablon = await api('sablon', { tur: $('tur').value });
    kirli = false;
    sablonCiz();
  }

  function sablonCiz() {
    $('konu').value = sablon.konu;
    $('kaynak').value = sablon.html;
    $('sablonHata').textContent = '';
    goster(gorunum);
    gonderDugmesi();
  }

  function goster(ad) {
    gorunum = ad;
    for (const id of ['genis', 'dar', 'gMetin', 'gHtml']) $(id).setAttribute('aria-pressed', String(id === ad));
    const onizleme = ad === 'genis' || ad === 'dar';
    $('mail').hidden = !onizleme;
    $('mail').classList.toggle('dar', ad === 'dar');
    $('metinler').hidden = ad !== 'gMetin';
    $('htmlAlani').hidden = ad !== 'gHtml';
    if (onizleme) mailOnizle();
    else if (ad === 'gMetin') metinleriCiz();
  }

  // HTML etiketlerine dokunmadan yalnız görünen yazılar kutu kutu düzenlenir.
  const ETIKET = /(<!--[\s\S]*?-->|<(?:style|script|title)\b[\s\S]*?<\/(?:style|script|title)\s*>|<(?:"[^"]*"|'[^']*'|[^'">])*>)/i;
  const coz = (s) => { const t = document.createElement('textarea'); t.innerHTML = s; return t.value; };
  const kodla = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\u00a0/g, '&nbsp;').replace(/\n/g, '<br>');
  function metinleriCiz() {
    const parcalar = sablon.html.split(ETIKET);
    const kutular = [];
    parcalar.forEach((p, i) => {
      if (i % 2 || !/[\p{L}\p{N}]/u.test(coz(p).replace(/\{\{\w+\}\}/g, ''))) return;
      const [, bas, orta, son] = /^(\s*)([\s\S]*?)(\s*)$/.exec(p);
      const t = el('textarea');
      t.value = coz(orta.replace(/\s+/g, ' '));
      t.rows = Math.min(6, Math.ceil(t.value.length / 60) || 1);
      t.setAttribute('aria-label', `Metin ${kutular.length + 1}`);
      t.oninput = () => {
        parcalar[i] = bas + kodla(t.value) + son;
        sablon.html = parcalar.join('');
        $('kaynak').value = sablon.html;
        degisti();
      };
      kutular.push(t);
    });
    $('metinler').replaceChildren(...(kutular.length ? kutular : [el('p', 'ipucu', 'Bu şablonda düzenlenecek metin bulunamadı.')]));
  }

  async function ac() {
    const v = await api('durum');
    $('gonderenAd').value = v.ayar.gonderenAd;
    ciz(v);
    await sablonYukle();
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
  let tur = 'asil';
  async function turSec(yeni) {
    if (yeni !== tur && kirli && !confirm('Kaydedilmemiş değişiklikler silinsin mi?')) { $('tur').value = tur; return; }
    if (yeni === tur && kirli) return;
    tur = yeni;
    $('tur').value = yeni;
    try { await sablonYukle(); } catch (e) { bildir(e.message); }
  }
  $('tur').onchange = () => turSec($('tur').value);
  $('konu').oninput = () => { sablon.konu = $('konu').value; degisti(); };
  $('kaynak').oninput = () => { sablon.html = $('kaynak').value; degisti(); };
  $('sablonDosya').onchange = async () => {
    const f = $('sablonDosya').files[0];
    $('sablonDosya').value = '';
    if (!f) return;
    if (f.size > 300000) return bildir('Dosya 300 KB sınırını aşıyor.');
    sablon.html = await f.text();
    $('kaynak').value = sablon.html;
    degisti();
    goster('genis');
    bildir('Dosya yüklendi. Önizlemeye bakıp kaydedin.');
  };
  const sablonIstegi = async (uc, govde, mesaj) => {
    try {
      const v = await api(uc, govde);
      sablon = v.sablon;
      kirli = false;
      ciz(v);
      sablonCiz();
      bildir(mesaj);
    } catch (e) { $('sablonHata').textContent = e.message; }
  };
  $('sablonKaydet').onclick = () => sablonIstegi('sablon-kaydet', { tur, konu: sablon.konu, html: sablon.html }, 'Kaydedildi. Bundan sonraki e-postalar bu şablonla gidecek.');
  $('varsayilan').onclick = () => {
    if (confirm('Kaydettiğiniz şablon silinip varsayılana dönülsün mü?')) sablonIstegi('sablon-sil', { tur }, 'Varsayılan şablona dönüldü.');
  };
  window.addEventListener('beforeunload', (e) => { if (kirli && veri) e.preventDefault(); });
  $('hatirlat').onclick = eylem($('hatirlat'), async () => {
    const n = hatirlanacak();
    if (confirm(`Kutusunu açmayan ${n} kişiye "${veri.hatirlatmaKonusu}" konulu hatırlatma gönderilsin mi? Bu geri alınamaz.`)) ciz(await api('hatirlat', { ...mailAlanlari(), adet: n }));
  });
  $('ara').oninput = tablo;
  $('suz').onchange = tablo;
  for (const ad of Object.keys(SEKMELER)) $(`s-${ad}`).onclick = () => sekme(ad);
  sekme(location.hash.slice(1));
  $('sorunGit').onclick = () => { $('suz').value = 'sorunlu'; $('ara').value = ''; tablo(); sekme('kisiler'); };
  $('hatirGit').onclick = () => { turSec('hatirlatma'); sekme('eposta'); };
  for (const id of ['genis', 'dar', 'gMetin', 'gHtml']) $(id).onclick = () => goster(id);
  // Dosya sürükleyip bırakma, seçmeyle aynı yoldan yürür.
  for (const olay of ['dragover', 'dragleave', 'drop']) {
    $('birak').addEventListener(olay, (e) => {
      e.preventDefault();
      $('birak').classList.toggle('uzerinde', olay === 'dragover');
      if (olay === 'drop' && e.dataTransfer.files.length) {
        $('dosya').files = e.dataTransfer.files;
        $('dosya').onchange();
      }
    });
  }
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
