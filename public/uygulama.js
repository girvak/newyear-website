'use strict';
{
  const $ = (i) => document.getElementById(i);
  const V = window.HEDIYE;
  const az = matchMedia('(prefers-reduced-motion: reduce)');
  const el = (ad, sinif, metin) => {
    const e = document.createElement(ad);
    if (sinif) e.className = sinif;
    if (metin != null) e.textContent = metin;
    return e;
  };

  // Ad boş olabilir (""); kişi sayfasında olup olmadığımız null ile ayrılır.
  let kisi = null;
  let mesaj = '';

  const tokenAl = () => {
    const m = location.pathname.match(/^\/h\/([^/]+)\/?$/);
    return m ? decodeURIComponent(m[1]) : '';
  };

  function etiketYaz(ad) {
    const e = $('etiketAd');
    const kisa = ad.length > 14 ? ad.split(' ')[0] : ad;
    e.textContent = !kisa || kisa.length > 14 ? '2027' : kisa;
    e.style.fontSize = Math.min(26, 155 / Math.max(e.textContent.length, 1)) + 'px';
  }

  // Kişiye özel olmayan sayfa (ana sayfa ve tanınmayan link): ağaç, genel kutlama ve müzik.
  let genel = false;
  // Kar tepesinin yüksekliği ekrana göre değiştiği için yerleşim ölçülerek yapılır:
  // ağaç ve hediyeler kara oturur, not (sol sütun) karın üstünde kalır.
  function yerlestir() {
    const agac = document.querySelector('.buyuk-agac');
    const sutun = document.querySelector('.tebrik');
    const yol = document.querySelector('.tepe:not(.tepe-arka) > path');
    agac.style.transform = sutun.style.transform = '';
    const m = yol.getScreenCTM();
    if (!m) return;
    const boy = yol.getTotalLength();
    const sirt = [];
    for (let i = 0; i <= 600; i++) {
      const p = yol.getPointAtLength((boy * i) / 600);
      if (p.y < 400) sirt.push({ x: p.x * m.a + m.e, y: p.y * m.d + m.f });
    }
    const karY = (x) => sirt.reduce((a, b) => (Math.abs(b.x - x) < Math.abs(a.x - x) ? b : a)).y;

    const a = agac.getBoundingClientRect();
    const taban = a.top + (a.height * (594 + 26)) / 626; // viewBox içinde hediyelerin alt çizgisi
    agac.style.transform = `translateY(${karY(a.left + a.width / 2) + 8 - taban}px)`;

    if (matchMedia('(max-width: 760px)').matches) return;
    const k = sutun.querySelector('.kagit').getBoundingClientRect();
    const not = $('selamNot');
    const alt = not.hidden ? k.bottom : not.getBoundingClientRect().bottom;
    const enYuksek = Math.min(...[0, 0.25, 0.5, 0.75, 1].map((t) => karY(k.left + k.width * t)));
    const isikAlti = 96 - scrollY;
    sutun.style.transform = `translateY(${Math.max(enYuksek - 64 - alt, isikAlti - k.top)}px)`;
  }

  function genelSayfa(taninmadi) {
    genel = true;
    document.title = 'Happy New Year!';
    $('sahne').classList.add('genel');
    document.querySelector('.sahne-icerik').hidden = true;
    $('kutuAlan').hidden = true;
    $('selamlama').hidden = false;
    $('selamNot').hidden = !taninmadi;
    agacCiz();
    yerlestir();
    document.fonts?.ready.then(yerlestir);
    addEventListener('resize', yerlestir);
    muzikHazirla();
  }

  function kisiSayfasi(k) {
    const ad = k.ad || '';
    kisi = ad;
    mesaj = k.mesaj || V.acilisMesaji;
    document.title = 'Happy New Year!';
    $('baslik').textContent = ad ? `Merhaba ${ad}` : 'Merhaba';
    $('alt').textContent = mesaj;
    $('kutuAlan').hidden = false;
    $('sahne').classList.add('hazir');
    $('ac').hidden = false;
    etiketYaz(ad);
    ciz();
    $('ac').focus({ preventScroll: true });
    muzikHazirla();
  }

  function ac() {
    if (kisi === null || $('sahne').classList.contains('acik')) return;
    const kapak = document.querySelector('.kapak');
    if (kapak && !az.matches) {
      kapak.style.animation = 'none';
      kapak.style.transform = 'none';
      void kapak.getBoundingClientRect();
    }
    $('sahne').classList.add('acik');
    // Panelde "kim açtı" bilgisi için; yöneticinin önizlemesi sayılmaz.
    if (!new URLSearchParams(location.search).has('onizleme')) {
      fetch(`/h/${encodeURIComponent(token)}/acildi`, { method: 'POST', keepalive: true }).catch(() => {});
    }
    if (kapak) {
      kapak.style.removeProperty('animation');
      kapak.style.removeProperty('transform');
    }
    $('ac').hidden = true;
    $('gor').hidden = false;
    $('baslik').textContent = kisi ? `İyi yıllar, ${kisi}` : 'İyi yıllar';
    $('alt').textContent = mesaj;
    $('hediyeler').hidden = $('son').hidden = false;
    $('gor').focus({ preventScroll: true });
    $('duyuru').textContent = `Kutu açıldı. ${V.hediyeler.length} ayrıcalık var.`;
    if (!az.matches) setTimeout(patlat, 320);
    muzikBaslat();
  }

  const muzik = $('muzik');
  const sesDugme = $('sesDugme');
  const SES = 0.12;
  let sesAcik = true;
  let fadeId = 0;
  muzik.loop = true;

  const muzikVar = () => kisi !== null || genel;

  function sesYazi() {
    sesDugme.hidden = !muzikVar();
    const caliyor = sesAcik && !muzik.paused;
    sesDugme.classList.toggle('kapali', !caliyor);
    sesDugme.setAttribute('aria-pressed', String(caliyor));
    sesDugme.setAttribute('aria-label', caliyor ? 'Müziği kapat' : 'Müziği aç');
  }

  function soldur(hedef, sonra) {
    clearInterval(fadeId);
    const bas = muzik.volume;
    const t0 = performance.now();
    fadeId = setInterval(() => {
      const k = Math.min(1, (performance.now() - t0) / 700);
      muzik.volume = bas + (hedef - bas) * k;
      if (k >= 1) {
        clearInterval(fadeId);
        if (sonra) sonra();
      }
    }, 40);
  }

  async function muzikBaslat() {
    if (!muzikVar() || !sesAcik) {
      sesYazi();
      return;
    }
    try {
      muzik.muted = false;
      muzik.volume = SES;
      await muzik.play();
    } catch {
      /* Tarayıcı ilk dokunuşu bekleyebilir. */
    }
    sesYazi();
  }

  function muzikHazirla() {
    muzik.preload = 'auto';
    muzik.muted = false;
    sesYazi();
    muzikBaslat();
  }

  function ilkEtkilesim(e) {
    if (e?.target instanceof Node && sesDugme.contains(e.target)) return;
    if (muzikVar() && sesAcik && muzik.paused) muzikBaslat();
  }

  sesDugme.addEventListener('pointerdown', (e) => e.stopPropagation());
  sesDugme.onclick = async (e) => {
    e.stopPropagation();
    if (sesAcik && !muzik.paused) {
      sesAcik = false;
      soldur(0, () => { if (!sesAcik) muzik.pause(); });
      sesYazi();
    } else {
      sesAcik = true;
      await muzikBaslat();
    }
  };

  muzik.addEventListener('ended', () => {
    if (!sesAcik) return;
    muzik.currentTime = 0;
    muzikBaslat();
  });

  muzik.addEventListener('canplay', ilkEtkilesim);
  // Tarayıcılar sesi ancak bir dokunuştan sonra başlatır; telefonlar "parmak kalkınca" sayar.
  for (const olay of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) {
    addEventListener(olay, ilkEtkilesim, { capture: true, passive: true });
  }
  // Sekmeye ya da sayfaya geri dönünce, telefon araması gibi bir kesintiden sonra yeniden başlasın.
  document.addEventListener('visibilitychange', () => { if (!document.hidden) ilkEtkilesim(); });
  addEventListener('pageshow', ilkEtkilesim);
  addEventListener('focus', ilkEtkilesim);
  // Düğme, sesin gerçekten çalıp çalmadığını göstersin.
  muzik.addEventListener('playing', sesYazi);
  muzik.addEventListener('pause', sesYazi);

  const git = (e, odak = e) => {
    odak.focus?.({ preventScroll: true });
    e.scrollIntoView({ behavior: az.matches ? 'auto' : 'smooth', block: 'start' });
  };


  function kart(h) {
    const li = el('li', 'kart');
    const p = el('div', 'paket');
    const l = el('div', 'logoluk' + (h.dolu ? ' dolu' : ''));
    if (/^#[0-9a-f]{6}$/i.test(h.zemin || '')) l.style.background = h.zemin;
    if (h.logo) {
      const i = new Image();
      i.alt = `${h.ad} logosu`;
      i.onerror = () => l.replaceChildren(h.ad);
      i.src = '/logolar/' + h.logo;
      l.append(i);
    } else l.append(h.ad);
    p.append(l);

    const ic = el('div', 'ic');
    ic.append(el('h3', '', h.ad), el('p', 'firsat', h.firsat), el('p', 'tanim', h.neYapar));
    if (h.kosul) ic.append(el('p', 'kosul', h.kosul));
    const ks = el('div', 'kodlar');
    for (const x of h.kodlar || []) {
      const t = el('button', 'kod');
      const s = el('span');
      const y = el('b', '', 'Kopyala');
      t.type = 'button';
      if (x.etiket) s.append(el('small', '', x.etiket));
      s.append(x.kod);
      t.append(s, y);
      t.setAttribute('aria-label', `${h.ad}${x.etiket ? ' ' + x.etiket : ''} kodunu kopyala: ${x.kod}`);
      t.onclick = () => kopyala(x.kod, t, y, s, h.ad);
      ks.append(t);
    }
    if (!(h.kodlar || []).length && h.kodsuz) ks.append(el('div', 'kodsuz', h.kodsuz));
    if (h.linkler?.length) {
      const siteler = el('div', 'siteler');
      for (const l of h.linkler) {
        if (!/^https:\/\//.test(l.url)) continue;
        const a = el('a', 'site', `${l.metin} →`);
        a.href = l.url;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        a.setAttribute('aria-label', `${h.ad}: ${l.metin}`);
        siteler.append(a);
      }
      ks.append(siteler);
    }
    ic.append(ks);
    li.append(p, ic);
    return li;
  }

  function ciz() {
    $('selam').textContent = kisi ? `${kisi}, ayrıcalıklarınız burada` : 'Size özel ayrıcalıklar burada';
    $('kapanis').textContent = V.kapanis;
    $('onizleme').textContent = V.onizlemeNotu || '';
    $('onizleme').hidden = !V.onizlemeNotu;
    $('gruplar').replaceChildren();
    $('gecis').replaceChildren();
    for (const g of V.gruplar) {
      const hs = V.hediyeler.filter((h) => h.grup === g.id);
      if (!hs.length) continue;
      const s = el('section', 'grup');
      const b = el('h2', '', g.baslik);
      const u = el('ul', 'kartlar');
      b.tabIndex = -1;
      b.style.outline = 0;
      u.append(...hs.map(kart));
      s.append(b, el('p', '', g.alt), u);
      $('gruplar').append(s);
      const d = el('button', '', `${g.baslik} (${hs.length})`);
      d.type = 'button';
      d.onclick = () => git(s, b);
      $('gecis').append(d);
    }
  }

  async function kopyala(kod, t, y, s, ad) {
    let oldu = false;
    try {
      await navigator.clipboard.writeText(kod);
      oldu = true;
    } catch {
      const a = el('textarea');
      a.value = kod;
      a.style.cssText = 'position:fixed;top:0;opacity:0';
      document.body.append(a);
      a.select();
      try { oldu = document.execCommand('copy'); } catch {}
      a.remove();
      t.focus({ preventScroll: true });
    }
    if (oldu) {
      t.classList.add('tamam');
      y.textContent = 'Kopyalandı';
      $('duyuru').textContent = `${ad} kodu kopyalandı.`;
      clearTimeout(t.z);
      t.z = setTimeout(() => {
        t.classList.remove('tamam');
        y.textContent = 'Kopyala';
      }, 2600);
    } else {
      getSelection().selectAllChildren(s);
      y.textContent = 'Seçildi';
      $('duyuru').textContent = 'Kod seçildi, elle kopyalayabilirsiniz.';
    }
  }

  function isiklar() {
    const w = innerWidth;
    const n = 2 * Math.max(1, Math.round(w / 520));
    const a = w / n;
    let yol = 'M0 8';
    let top = '';
    for (let i = 0; i < n; i++) {
      yol += `Q${(i + 0.5) * a} 58 ${(i + 1) * a} 8`;
      for (let j = 1; j < 5; j++) {
        const t = j / 5;
        const x = (i + t) * a;
        const y = 8 + 2 * t * (1 - t) * 50;
        const r = ['#ffd27a', '#fff', '#7fe3f1'][(i * 5 + j) % 3];
        top += `<path d="M${x} ${y}v6" stroke="#2c0410" stroke-width="4"/><circle cx="${x}" cy="${y + 11}" r="11" fill="${r}" opacity=".16"/><circle cx="${x}" cy="${y + 11}" r="5" fill="${r}" style="animation-delay:${-(i * 5 + j) * 0.9}s"/>`;
      }
    }
    $('isiklar').innerHTML = `<path d="${yol}" fill="none" stroke="#2c0410" stroke-width="2.2"/>${top}`;
  }

  // Ağaçlar görünen alanın iki kenarından ölçülür; dar ekranda kırpılıp kaybolmaz.
  function agacCiz() {
    const s = Math.max(innerWidth / 1600, ($('sahne').clientHeight * 0.38) / 420);
    const yari = innerWidth / s / 2;
    const dar = yari < 500;
    const sol = dar ? [[28, 0.9], [105, 0.6]] : [[60, 1.25], [165, 0.85], [290, 1.05], [395, 0.7]];
    const sag = dar ? [[105, 0.65], [30, 0.95]] : [[410, 0.75], [300, 1.1], [170, 0.9], [55, 1.3]];
    const uzak = genel
      ? Array.from({ length: Math.ceil((yari * 2) / 74) }, (_, i) => [800 - yari + i * 74 + ((i * 37) % 31), 0.34 + ((i * 7) % 5) * 0.06, 312 + ((i * 13) % 4) * 7])
      : [];
    $('agaclar').innerHTML = [
      ...uzak,
      ...sol.map(([x, o]) => [800 - yari + x, o]),
      ...sag.map(([x, o]) => [800 + yari - x, o]),
    ]
      .map(([x, o, y = 346]) => `<g transform="translate(${x} ${y}) scale(${o})" opacity="${y === 346 ? 1 : 0.6}"><path fill="#4f0a1f" d="M-7-14H7V8H-7zM0-190l34 58H20l32 52H34L66-14H-66L-34-80H-52L-20-132H-34Z"/><path fill="#7b1c37" d="M0-190l-34 58h14l-32 52h18L-66-14H-30L-6-82l-8-4 12-44-6-2Z"/><path fill="#fff" d="M0-190l15 26-9 5-7-4-8 7-7-7ZM-52-80l10-16 14 9 13-7 15 9 14-8 14 7 14-10 10 16H34l-9 6-13-6-12 7-12-7-11 6-11-6Z"/></g>`)
      .join('');
  }

  const tuval = $('hava');
  const c = tuval.getContext('2d');
  let W, H, kar = [], kon = [], toplar = [], son = 0, donuyor = false, gorunur = true;

  function boyut() {
    const o = Math.min(devicePixelRatio || 1, 2);
    W = tuval.clientWidth;
    H = tuval.clientHeight;
    tuval.width = W * o;
    tuval.height = H * o;
    c.setTransform(o, 0, 0, o, 0, 0);
    kar = Array.from({ length: Math.min(70, Math.round(W / 14)) }, () => ({
      x: Math.random() * W,
      y: Math.random() * H,
      r: 1 + Math.random() * 2.2,
      f: Math.random() * 6.3,
    }));
    isiklar();
    agacCiz();
    boya(0);
  }

  // Logolar açılıştan önce yüklensin; toplar boş çıkmasın.
  const logolar = V.hediyeler.map((h) => {
    const img = new Image();
    img.src = `/logolar/${h.logo}`;
    return { img, zemin: h.zemin || '#fff', dolu: h.dolu };
  });

  // Hepsi aynı anda kutudan fırlar, yelpaze gibi açılıp ekranın altından çıkar.
  function toplariAt(x, y) {
    const r = W < 700 ? 22 : 32;
    const yayil = Math.min(W, 1100) * 0.75;
    const n = logolar.length;
    // Her top farklı yüksekliğe çıkar; en yükseği logo hizasına kadar gider.
    const yukseklik = Math.max(y - H * 0.14, 120);
    toplar = logolar.map((l, i) => {
      const pay = 0.45 + ((i * 7) % n) / n * 0.55;
      const hiz = Math.sqrt(2 * 2100 * yukseklik * pay);
      // Tepe noktasında ekran genişliğine yayılmış olsunlar.
      const hedef = (i / Math.max(n - 1, 1) - 0.5) * W * 0.92 + (Math.random() - 0.5) * 40;
      return { ...l, x, y, r, iz: [], t: 0, vx: hedef / (hiz / 2100), vy: -hiz };
    });
    basla();
  }

  // Kuyruk: toptan 100 ms önceki konuma doğru incelip solan tek parça iz.
  function kuyrukCiz(p) {
    const uc = p.iz[0];
    const orta = p.iz[p.iz.length >> 1];
    const dx = p.x - uc.x;
    const dy = p.y - uc.y;
    const boy = Math.hypot(dx, dy);
    if (boy < p.r * 0.6) return;
    const nx = (-dy / boy) * p.r * 0.7;
    const ny = (dx / boy) * p.r * 0.7;
    const g = c.createLinearGradient(p.x, p.y, uc.x, uc.y);
    g.addColorStop(0, 'rgba(255, 255, 255, .7)');
    g.addColorStop(1, 'rgba(255, 255, 255, 0)');
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(p.x + nx, p.y + ny);
    c.quadraticCurveTo(orta.x + nx / 2, orta.y + ny / 2, uc.x, uc.y);
    c.quadraticCurveTo(orta.x - nx / 2, orta.y - ny / 2, p.x - nx, p.y - ny);
    c.fill();
  }

  function topCiz(p, dt) {
    p.t += dt;
    p.iz.push({ x: p.x, y: p.y, t: p.t });
    while (p.iz.length && p.t - p.iz[0].t > 0.1) p.iz.shift();
    p.vy += 2100 * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    if ((p.x < p.r && p.vx < 0) || (p.x > W - p.r && p.vx > 0)) p.vx = -p.vx;
    kuyrukCiz(p);
    c.save();
    c.beginPath();
    c.arc(p.x, p.y, p.r, 0, Math.PI * 2);
    c.fillStyle = p.zemin;
    c.shadowColor = 'rgba(28, 0, 10, .35)';
    c.shadowBlur = 10;
    c.shadowOffsetY = 5;
    c.fill();
    c.shadowColor = 'transparent';
    c.clip();
    const { naturalWidth: w, naturalHeight: h } = p.img;
    if (w && h) {
      // Dolu logolar daireyi kaplar; diğerleri içine sığar.
      const o = p.dolu ? (p.r * 2) / Math.min(w, h) : (p.r * 1.7) / Math.hypot(w, h);
      c.drawImage(p.img, p.x - (w * o) / 2, p.y - (h * o) / 2, w * o, h * o);
    }
    c.restore();
  }

  function patlat() {
    const k = $('kutu').getBoundingClientRect();
    const s = $('sahne').getBoundingClientRect();
    const x = k.left - s.left + k.width * 0.5;
    const y = k.top - s.top + k.height * 0.42;
    kon = Array.from({ length: W < 700 ? 70 : 120 }, (_, i) => {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 1.5;
      const h = 340 + Math.random() * 520;
      return {
        x, y,
        vx: Math.cos(a) * h,
        vy: Math.sin(a) * h,
        d: Math.random() * 6,
        w: 5 + Math.random() * 7,
        r: ['#1ab9d3', '#fff', '#ffd27a', '#f28aa2', '#7fe3f1'][i % 5],
        z: 0,
      };
    });
    toplariAt(x, y);
  }

  function boya(dt) {
    c.clearRect(0, 0, W, H);
    c.fillStyle = '#fff';
    for (const f of kar) {
      f.y += (14 + f.r * 10) * dt;
      f.f += dt;
      f.x += Math.sin(f.f) * 8 * dt;
      if (f.y > H + 4) {
        f.y = -4;
        f.x = Math.random() * W;
      }
      c.globalAlpha = 0.28 + f.r * 0.14;
      c.beginPath();
      c.arc(f.x, f.y, f.r, 0, 6.3);
      c.fill();
    }
    c.globalAlpha = 1;
    for (const p of kon) {
      p.z += dt;
      p.vy += 620 * dt;
      p.vx *= 1 - 0.9 * dt;
      p.vy *= 1 - 0.7 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.d += 5 * dt;
      c.save();
      c.translate(p.x, p.y);
      c.rotate(p.d);
      c.scale(1, Math.cos(p.d * 1.7));
      c.fillStyle = p.r;
      c.fillRect(-p.w / 2, -p.w / 3, p.w, p.w * 0.66);
      c.restore();
    }
    kon = kon.filter((p) => p.y < H + 20 && p.z < 6);
    for (const p of toplar) topCiz(p, dt);
    toplar = toplar.filter((p) => p.y < H + p.r + 150);
  }

  function dongu(t) {
    if (!gorunur || az.matches || document.hidden) {
      donuyor = false;
      return;
    }
    boya(Math.min(0.05, (t - son) / 1000));
    son = t;
    requestAnimationFrame(dongu);
  }

  function basla() {
    if (!donuyor && !az.matches) {
      donuyor = true;
      son = performance.now();
      requestAnimationFrame(dongu);
    }
  }

  let en = 0;
  addEventListener('resize', () => {
    if (innerWidth !== en) {
      en = innerWidth;
      boyut();
    }
  });
  document.addEventListener('visibilitychange', basla);
  az.addEventListener('change', basla);
  const goz = new IntersectionObserver(([e]) => {
    gorunur = e.isIntersecting;
    basla();
  });
  goz.observe($('sahne'));

  $('ac').onclick = ac;
  $('kutu').onclick = ac;
  $('gor').onclick = () => git($('hediyeler'), $('selam'));

  const token = tokenAl();
  if (!token) genelSayfa(false);
  else if (Object.hasOwn(V.kisiler, token)) kisiSayfasi(V.kisiler[token]);
  else genelSayfa(true);

  en = innerWidth;
  boyut();
  basla();
}
