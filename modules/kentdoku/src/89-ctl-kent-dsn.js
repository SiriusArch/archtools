/* ==========================================================================
   89-ctl-kent-dsn.js — Kent Dokusu tasarım düzenleyicisi (2B)
   --------------------------------------------------------------------------
   "Tasarım" görünümü: bağlam paftasının (rt.svg) üstünde, yerel metre düzleminde etkileşimli katman.
   • Görünüm alanı: sanal DOM boş bir kutu verir (ref); kağıt (bağlam SVG'si) ve çizim katmanı (ekran
     koordinatlı SVG) burada elle oluşturulur ve her karede yeniden çizilir (sürükleme akıcı kalsın).
   • Araçlar: seç · kaydır · proje sınırı · üretim zonu · bina · park · yol · otopark · ağaç · ağaç dizisi ·
     istatistik zonu · yıkım (mevcut binayı kaldır) · referans görsel.
     Çokgen: tıklayarak köşe ekle; çift tıklama / Enter / ilk köşeye tıklama kapatır; boşlukta sürüklerseniz dikdörtgen.
     Shift: 15° adımlı açı. Backspace son köşeyi siler, Esc vazgeçer.
   • Seç: tıkla (Shift ekler), sürükle taşı, köşe tutamacı, kenar ortasındaki + köşe ekler, köşeye çift tıklama siler,
     boşlukta sürükleyerek kutu seçimi, ok tuşları 1 m (Shift 10 m), Delete siler, Ctrl+D çoğaltır, Ctrl+A hepsi.
   • Yapışma: tasarım nesnelerinin ve bağlam binalarının köşe, kenar ortası ve kenarlarına (piksel toleransı).
   • Kalıcı her değişiklik tek KD eylemidir (geri al ile döner). Sürükleme ara durumu rt.ed.live'dadır.
   ========================================================================== */
(function () {
  const App = window.App;
  const ctl = App.ctl;
  const kent = App.kent;
  const rt = kent.rt;
  const D = App.kentDsn, G = D.G, KD = App.kentDesign, SUN = App.kentSun;
  const SVGNS = 'http://www.w3.org/2000/svg';

  const st = () => App.store.get();
  const K = () => kent.of(st());
  const P = () => KD.of(st().project);
  const scen = () => KD.cur(P());
  const objs = () => scen().objs;
  const setK = (patch) => ctl.kentSet(patch);
  const kd = (a) => ctl.dispatch(Object.assign({ type: 'KD', live: !!rt.liveMode }, a));
  /* canlı değişiklik: kaydırıcı ilk kez kıpırdayınca bir geri-al noktası (SNAPSHOT) alınır; sürükleme boyunca
     her değer geçmişe yazılmadan uygulanır; bırakınca (change) oturum kapanır → tek geri-al adımı. */
  ctl.kentLive = function (fn, phase) {
    if (phase !== 'end') {
      if (!rt.liveDrag) { ctl.dispatch({ type: 'SNAPSHOT' }); rt.liveDrag = true; }
      rt.liveMode = true;
      try { fn(); } finally { rt.liveMode = false; }
    } else { rt.liveDrag = false; if (fn) fn(); }
  };
  const nf = (v, d) => Number(v).toLocaleString('tr-TR', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 });

  rt.dz = { k: 1, x: 0, y: 0, touched: false };
  rt.ed = { draft: null, drag: null, hover: null, snap: null, live: null, box: null, space: false, cursor: null };
  rt.simRes = null;

  /* ---------------- nesne tanımları ---------------- */
  const TOOLS = {
    site: { label: 'Proje sınırı', kind: 'poly', key: 'S', hint: 'Projenin dış sınırı. Oranlar (TAKS, KAKS, yeşil) bu alana göre hesaplanır.' },
    zone: { label: 'Üretim zonu', kind: 'poly', key: 'Z', hint: 'İçine otomatik bina üretilen alan. Çizdikten sonra tipoloji ve hedefleri seçip “Üret”e basın.' },
    bld: { label: 'Bina', kind: 'poly', key: 'B', hint: 'Taban izini çizin; kat, kat yüksekliği, çatı ve işlevi sol panelden değiştirin.' },
    park: { label: 'Park', kind: 'poly', key: 'P', hint: 'Yeşil alan. Projenin toplam park alanına sayılır, içine bina üretilmez.' },
    parking: { label: 'Otopark', kind: 'poly', key: 'O', hint: 'Açık otoparkta park yerleri alana yerleştirilir; bodrum ve katlı otoparkta kapasite alandan hesaplanır.' },
    road: { label: 'Yol', kind: 'line', key: 'R', hint: 'Yol orta çizgisini tıklayarak çizin; çift tıklayınca biter. Genişlik ve gürültü sol panelde.' },
    tree: { label: 'Ağaç', kind: 'point', key: 'T', hint: 'Her tıklama bir ağaç diker.' },
    treeline: { label: 'Ağaç dizisi', kind: 'line', key: 'L', hint: 'Bir çizgi çizin; çizgi boyunca aralıklarla ağaç dikilir.' },
    stat: { label: 'İstatistik zonu', kind: 'poly', key: 'I', hint: 'Rapor alanı: içinde kalanların alan ve yoğunluğu ayrıca hesaplanır. Üretimi etkilemez.' },
    measure: { label: 'Ölç', kind: 'line', key: 'M', measure: true, hint: 'Nesne oluşturmadan uzunluk ölçer; ilk noktaya tıklayınca alan da ölçülür. Esc ölçümü siler.' },
    demo: { label: 'Yıkım', kind: 'poly', key: 'Y', hint: 'İçine düşen mevcut (bağlam) binaları tasarımdan kaldırır. Bir binaya tıklayarak da seçebilirsiniz.' },
  };
  const NAMES = { site: 'Proje sınırı', zone: 'Üretim zonu', bld: 'Bina', park: 'Park', parking: 'Otopark', road: 'Yol', tree: 'Ağaç', treeline: 'Ağaç dizisi', stat: 'İstatistik zonu', demo: 'Yıkım alanı', ref: 'Referans görsel' };
  kent.DTOOLS = TOOLS; kent.DNAMES = NAMES;

  function make(t, pts) {
    const n = objs().filter((o) => o.t === t).length + 1;
    const o = { id: KD.uid(t), t: t, name: NAMES[t] + ' ' + n, pts: G.round(pts) };
    if (t === 'bld') Object.assign(o, { floors: 5, gh: 4.5, fh: 3.1, roof: 'flat', pitch: 30, func: 'konut', lvl: 'basic', tp: D.typePlanDefaults() });
    if (t === 'zone') o.gen = D.genDefaults();
    if (t === 'road') Object.assign(o, { width: 7, noise: Object.assign({ on: false }, D.noiseDefaults()) });
    if (t === 'parking') o.park = D.parkDefaults();
    if (t === 'tree') o.h = 8;
    if (t === 'treeline') Object.assign(o, { spacing: 8, h: 8 });
    if (t === 'site' || t === 'zone' || t === 'bld' || t === 'park' || t === 'parking' || t === 'stat' || t === 'demo') o.pts = G.round(G.ccw(pts));
    return o;
  }
  kent.dsnMake = make;

  /* ---------------- koordinatlar ---------------- */
  // tasarım başlangıcının bağlam verisi merkezine göre kayması (m)
  function off() {
    const o = P().origin, d = rt.data;
    if (!o || !d) return [0, 0];
    return [(o.lon - d.meta.lon) * kent.kx(d.meta.lat), (o.lat - d.meta.lat) * kent.KY];
  }
  kent.dsnOff = off;
  // sınırsız (akış) veride bağlam koordinatları tasarım başlangıcına göredir: kayma yok
  function half() { return rt.data && !rt.data.meta.stream ? [rt.data.meta.w / 2, rt.data.meta.h / 2] : [0, 0]; }
  function vpRect() { return rt.dsnEl ? rt.dsnEl.getBoundingClientRect() : { left: 0, top: 0, width: 800, height: 600 }; }
  // tasarım metresi → görünüm alanı pikseli
  function toS(p, R) {
    const r = R || vpRect(), z = rt.dz, o = off(), hh = half();
    return [r.width / 2 + z.x + z.k * (p[0] + o[0] + hh[0]), r.height / 2 + z.y + z.k * (hh[1] - (p[1] + o[1]))];
  }
  function toD(sx, sy, R) {
    const r = R || vpRect(), z = rt.dz, o = off(), hh = half();
    return [(sx - r.width / 2 - z.x) / z.k - hh[0] - o[0], hh[1] - (sy - r.height / 2 - z.y) / z.k - o[1]];
  }
  // bağlam verisi (veri merkezine göre) → tasarım metresi
  const ctxToD = (q) => { const o = off(); return [q[0] - o[0], q[1] - o[1]]; };

  /* ---------------- başlangıç noktası ---------------- */
  function ensureOrigin() {
    if (P().origin) return;
    const k = K(), d = rt.data, poly = kent.polyOf(k), dm = kent.dims(k);
    const o = d ? { lat: d.meta.lat, lon: d.meta.lon, w: d.meta.w, h: d.meta.h } : { lat: k.lat, lon: k.lon, w: dm.w, h: dm.h };
    if (poly) o.poly = poly;
    kd({ op: 'origin', origin: o });
  }

  /* ---------------- görünüm alanı ----------------
     Katmanlar (alttan üste): harita karoları (kd-tiles, <img>) · mevcut doku (kd-ctx, SVG; bağlam koordinatında,
     kaydırınca yalnızca dönüşüm değişir) · çizim katmanı (kd-layer, ekran koordinatı, her karede yeniden). */
  let tilesEl = null, ctxSvg = null, ctxG = null, layer = null, raf = 0;
  ctl.kentDsnRef = function (el) {
    if (!el || rt.dsnEl === el) return;
    rt.dsnEl = el;
    if (!subbed) { subbed = true; App.store.subscribe(function () { if (rt.dsnEl && K().view === 'tasarim') schedule(); }); }
    el.textContent = '';
    tilesEl = document.createElement('div');
    tilesEl.className = 'kd-tiles';
    ctxSvg = document.createElementNS(SVGNS, 'svg');
    ctxSvg.setAttribute('class', 'kd-ctx');
    ctxG = document.createElementNS(SVGNS, 'g');
    ctxSvg.appendChild(ctxG);
    layer = document.createElementNS(SVGNS, 'svg');
    layer.setAttribute('class', 'kd-layer');
    el.appendChild(tilesEl); el.appendChild(ctxSvg); el.appendChild(layer);
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('dblclick', dbl);
    el.addEventListener('wheel', wheel, { passive: false });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    new ResizeObserver(() => { if (!rt.dz.touched) fit(); else schedule(); }).observe(el);
    setTimeout(() => { if (!loadView()) fit(); else schedule(); }, 30);
  };

  /* --- harita karoları (Esri; Web Mercator karoları yerel metre düzlemine yerleştirilir) --- */
  const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services/';
  const tileImgs = new Map();
  const lon2t = (lon, z) => (lon + 180) / 360 * Math.pow(2, z);
  const lat2t = (lat, z) => { const r = lat * Math.PI / 180; return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * Math.pow(2, z); };
  const t2lon = (x, z) => x / Math.pow(2, z) * 360 - 180;
  const t2lat = (y, z) => Math.atan(Math.sinh(Math.PI * (1 - 2 * y / Math.pow(2, z)))) * 180 / Math.PI;
  // görünür alanın tasarım metresi kutusu
  function viewBox(R) { const a = toD(0, 0, R), b = toD(R.width, R.height, R); return { x0: Math.min(a[0], b[0]), x1: Math.max(a[0], b[0]), y0: Math.min(a[1], b[1]), y1: Math.max(a[1], b[1]) }; }
  function geoOrigin() { return P().origin || (rt.data && rt.data.meta) || { lat: K().lat, lon: K().lon }; }

  /* ---------------- arazi: eş yükselti eğrileri ----------------
     Yükseklik karoları (motor: Terrain, Terrarium) görünen alan için indirilir; görünüm ızgarasında (≈14 px) örneklenir,
     kare yürütme (marching squares) ile eğriler çıkarılır. Aralık görünen kot farkına göre 1/2/5/10/20/50/100 m;
     her beşinci eğri kalın (ana eğri) ve kot etiketlidir. */
  const TER = { ver: 0, want: '', busy: false, key: '', svg: '', iv: 0, lo: 0, hi: 0 };
  const IVS = [1, 2, 5, 10, 20, 50, 100, 200];
  function terEng() { return rt.eng && rt.eng.Terrain ? rt.eng.Terrain : null; }
  kent.terrainAt = function (p) { // tasarım metresi → kot (m) ya da null
    const T = terEng(), o = geoOrigin(); if (!T || !o) return null;
    return T.sample(o.lat + p[1] / kent.KY, o.lon + p[0] / kent.kx(o.lat));
  };
  function terEnsure(vb) {
    const T = terEng(), o = geoOrigin(); if (!T || !o) return;
    const span = Math.max(vb.x1 - vb.x0, vb.y1 - vb.y0);
    if (span > 40000) return;
    const kx0 = kent.kx(o.lat), g = 0.25 * span;
    const w = o.lon + (vb.x0 - g) / kx0, e = o.lon + (vb.x1 + g) / kx0, s = o.lat + (vb.y0 - g) / kent.KY, n = o.lat + (vb.y1 + g) / kent.KY;
    const key = [w, s, e, n].map((v) => v.toFixed(4)).join(',');
    if (TER.want === key || TER.busy) return; // meşgulken gelen istek, bitince yeniden çizimde tekrar sorulur
    TER.want = key;
    TER.busy = true;
    T.ensure(w, s, e, n, span > 6000 ? 12 : 14).then(() => { TER.busy = false; TER.ver++; schedule(); if (K().sel.length) ctl.kentSet({ rev: K().rev + 1 }); }, () => { TER.busy = false; });
  }
  // görünüm ızgarası (≈ 14 px): eğriler ve eğim haritası paylaşır
  function terGrid(R) {
    const T = terEng(), o = geoOrigin(); if (!T || !o) return null;
    const key = [R.width, R.height, rt.dz.k, rt.dz.x, rt.dz.y, o.lat, o.lon, TER.ver].join('|');
    if (TER.grid && TER.grid.key === key) return TER.grid;
    const cs = 14, nx = Math.ceil(R.width / cs) + 1, ny = Math.ceil(R.height / cs) + 1, E = new Float32Array(nx * ny), kx0 = kent.kx(o.lat);
    let lo = Infinity, hi = -Infinity;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const p = toD(i * cs, j * cs, R), e = T.sample(o.lat + p[1] / kent.KY, o.lon + p[0] / kx0);
      if (e == null) { E[j * nx + i] = NaN; continue; }
      E[j * nx + i] = e; if (e < lo) lo = e; if (e > hi) hi = e;
    }
    TER.grid = { key: key, E: E, nx: nx, ny: ny, cs: cs, lo: lo, hi: hi };
    return TER.grid;
  }
  /* eğim haritası: hücre eğimi (%), sınıflar 0–5 · 5–10 · 10–20 · 20–30 · 30+ ; yarı saydam görüntü */
  const SLOPE_C = [[0, '#58A55C'], [5, '#C5D65A'], [10, '#F2C14E'], [20, '#E9783E'], [30, '#B8324A']];
  kent.slopeClasses = SLOPE_C;
  function slopeImg(R) {
    const g = terGrid(R); if (!g || !isFinite(g.lo)) return '';
    if (TER.slopeKey === g.key) return TER.slopeSvg;
    const cv = document.createElement('canvas'); cv.width = g.nx - 1; cv.height = g.ny - 1;
    const cx = cv.getContext('2d'), m = g.cs / rt.dz.k, E = g.E;
    const rgb = SLOPE_C.map((c) => [parseInt(c[1].slice(1, 3), 16), parseInt(c[1].slice(3, 5), 16), parseInt(c[1].slice(5, 7), 16)]);
    const im = cx.createImageData(cv.width, cv.height);
    for (let j = 0; j < g.ny - 1; j++) for (let i = 0; i < g.nx - 1; i++) {
      const a = E[j * g.nx + i], b = E[j * g.nx + i + 1], d = E[(j + 1) * g.nx + i], c = E[(j + 1) * g.nx + i + 1], o4 = (j * (g.nx - 1) + i) * 4;
      if (a !== a || b !== b || c !== c || d !== d) continue;
      const sx = ((b - a) + (c - d)) / 2 / m, sy = ((d - a) + (c - b)) / 2 / m, pc = Math.hypot(sx, sy) * 100;
      let k2 = 0; for (let q = SLOPE_C.length - 1; q >= 0; q--) if (pc >= SLOPE_C[q][0]) { k2 = q; break; }
      im.data[o4] = rgb[k2][0]; im.data[o4 + 1] = rgb[k2][1]; im.data[o4 + 2] = rgb[k2][2]; im.data[o4 + 3] = 255;
    }
    cx.putImageData(im, 0, 0);
    TER.slopeKey = g.key;
    TER.slopeSvg = '<image href="' + cv.toDataURL() + '" x="' + (g.cs / 2).toFixed(1) + '" y="' + (g.cs / 2).toFixed(1) + '" width="' + ((g.nx - 1) * g.cs).toFixed(1) + '" height="' + ((g.ny - 1) * g.cs).toFixed(1) + '" preserveAspectRatio="none" opacity="0.42" class="kd-noev kd-slope"/>';
    return TER.slopeSvg;
  }
  function slopeLegend(R) {
    const x = R.width - 168, y = R.height - 44, w = 30;
    return '<g class="kd-noev kd-sleg"><rect x="' + (x - 8) + '" y="' + (y - 18) + '" width="' + (SLOPE_C.length * w + 16) + '" height="44" rx="8" class="kd-sleg-bg"/><text x="' + x + '" y="' + (y - 5) + '" class="kd-sleg-t">Eğim %</text>' +
      SLOPE_C.map((c, i) => '<rect x="' + (x + i * w) + '" y="' + y + '" width="' + w + '" height="8" fill="' + c[1] + '"/><text x="' + (x + i * w) + '" y="' + (y + 20) + '" class="kd-sleg-n">' + c[0] + (i === SLOPE_C.length - 1 ? '+' : '') + '</text>').join('') + '</g>';
  }
  /* ölçüm çizgisinin kesit profili (açık çizgi): mesafeye göre kot, iniş-çıkış, en dik kesim */
  kent.profileOf = function (pts) {
    const L = G.len(pts), n = Math.max(2, Math.min(240, Math.round(L / 2))), out = [];
    let seg = 0, s0 = 0;
    for (let i = 0; i <= n; i++) {
      const t = L * i / n;
      while (seg < pts.length - 2 && s0 + Math.hypot(pts[seg + 1][0] - pts[seg][0], pts[seg + 1][1] - pts[seg][1]) < t) { s0 += Math.hypot(pts[seg + 1][0] - pts[seg][0], pts[seg + 1][1] - pts[seg][1]); seg++; }
      const a = pts[seg], b = pts[seg + 1], sl = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, f = Math.min(1, Math.max(0, (t - s0) / sl));
      const e = kent.terrainAt([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
      if (e == null) return null;
      out.push([t, e]);
    }
    let up = 0, down = 0, steep = 0, lo = Infinity, hi = -Infinity;
    const win = Math.max(1, Math.round(10 / (L / n))); // ≈ 10 m tabanda eğim
    out.forEach((q, i) => { lo = Math.min(lo, q[1]); hi = Math.max(hi, q[1]); if (i) { const d = q[1] - out[i - 1][1]; if (d > 0) up += d; else down -= d; } if (i >= win) steep = Math.max(steep, Math.abs(q[1] - out[i - win][1]) / (q[0] - out[i - win][0]) * 100); });
    return { pts: out, L: L, up: up, down: down, steep: steep, lo: lo, hi: hi, avg: L ? (out[out.length - 1][1] - out[0][1]) / L * 100 : 0 };
  };
  function profilePanel(ms, R) {
    if (!ms || ms.closed || ms.pts.length < 2 || !kent.terrainAt || kent.terrainAt(ms.pts[0]) == null) return '';
    const pr = kent.profileOf(ms.pts); if (!pr || pr.L < 1) return '';
    const W = 320, H = 132, x = 70, y = R.height - H - 34, pw = W - 60, ph = 62, px = x + 44, py = y + 40;
    const span = Math.max(2, pr.hi - pr.lo), lo = pr.lo - span * 0.1, hs = span * 1.2;
    const P = (q) => (px + q[0] / pr.L * pw).toFixed(1) + ' ' + (py + ph - (q[1] - lo) / hs * ph).toFixed(1);
    return '<g class="kd-noev kd-prof"><rect x="' + x + '" y="' + y + '" width="' + W + '" height="' + H + '" rx="12" class="kd-prof-bg"/>' +
      '<text x="' + (x + 12) + '" y="' + (y + 18) + '" class="kd-prof-t">Kesit · ' + nf(pr.L, 0) + ' m · ↗ ' + nf(pr.up, 1) + ' m ↘ ' + nf(pr.down, 1) + ' m</text>' +
      '<text x="' + (x + 12) + '" y="' + (y + 32) + '" class="kd-prof-s">ort. %' + nf(Math.abs(pr.avg), 1) + ' · en dik %' + nf(pr.steep, 1) + '</text>' +
      '<path d="M' + px + ' ' + (py + ph) + 'L' + pr.pts.map(P).join('L') + 'L' + (px + pw) + ' ' + (py + ph) + 'Z" class="kd-prof-a"/>' +
      '<path d="M' + pr.pts.map(P).join('L') + '" class="kd-prof-l"/>' +
      '<text x="' + (px - 5) + '" y="' + (py + 4) + '" class="kd-prof-n" text-anchor="end">' + nf(lo + hs, 0) + '</text>' +
      '<text x="' + (px - 5) + '" y="' + (py + ph) + '" class="kd-prof-n" text-anchor="end">' + nf(lo, 0) + '</text>' +
      '<text x="' + px + '" y="' + (py + ph + 13) + '" class="kd-prof-n">0</text><text x="' + (px + pw) + '" y="' + (py + ph + 13) + '" class="kd-prof-n" text-anchor="end">' + nf(pr.L, 0) + ' m</text></g>';
  }
  function contours(R) {
    const g = terGrid(R); if (!g) return '';
    const key = g.key;
    if (key === TER.key) return TER.svg;
    const cs = g.cs, nx = g.nx, ny = g.ny, E = g.E, lo = g.lo, hi = g.hi;
    TER.key = key; TER.lo = lo; TER.hi = hi;
    if (!isFinite(lo) || hi - lo < 0.5) { TER.svg = ''; TER.iv = 0; return ''; }
    const range = hi - lo;
    let iv = IVS.find((v) => range / v <= 30) || 500;
    // ekranda eğriler en az ~6 px aralıklı olsun (dik yamaçta yoğunlaşmasın)
    TER.iv = iv;
    const minor = [], major = [], labels = [];
    const lerp = (a, b, c) => (c - a) / (b - a);
    for (let lv = Math.ceil(lo / iv) * iv; lv <= hi; lv += iv) {
      const maj = Math.round(lv / iv) % 5 === 0, segs = [];
      for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
        const a = E[j * nx + i], b = E[j * nx + i + 1], c = E[(j + 1) * nx + i + 1], d = E[(j + 1) * nx + i];
        if (a !== a || b !== b || c !== c || d !== d) continue;
        const idx = (a > lv ? 8 : 0) | (b > lv ? 4 : 0) | (c > lv ? 2 : 0) | (d > lv ? 1 : 0);
        if (idx === 0 || idx === 15) continue;
        const x = i * cs, y = j * cs;
        const T0 = [x + cs * lerp(a, b, lv), y], R0 = [x + cs, y + cs * lerp(b, c, lv)], B0 = [x + cs * lerp(d, c, lv), y + cs], L0 = [x, y + cs * lerp(a, d, lv)];
        const add = (p, q) => segs.push('M' + p[0].toFixed(1) + ' ' + p[1].toFixed(1) + 'L' + q[0].toFixed(1) + ' ' + q[1].toFixed(1));
        switch (idx) {
          case 1: case 14: add(L0, B0); break;
          case 2: case 13: add(B0, R0); break;
          case 3: case 12: add(L0, R0); break;
          case 4: case 11: add(T0, R0); break;
          case 6: case 9: add(T0, B0); break;
          case 7: case 8: add(L0, T0); break;
          case 5: add(L0, T0); add(B0, R0); break;
          case 10: add(T0, R0); add(L0, B0); break;
          default: break;
        }
        if (maj && labels.length < 40 && (i * 7 + j * 13 + lv) % 23 === 0 && (idx === 3 || idx === 12 || idx === 6 || idx === 9)) labels.push([idx === 3 || idx === 12 ? (L0[0] + R0[0]) / 2 : (T0[0] + B0[0]) / 2, idx === 3 || idx === 12 ? (L0[1] + R0[1]) / 2 : (T0[1] + B0[1]) / 2, lv]);
      }
      (maj ? major : minor).push(segs.join(''));
    }
    TER.svg = '<g class="kd-noev kd-cont">' + (minor.join('') ? '<path d="' + minor.join('') + '" class="kd-cnt"/>' : '') + (major.join('') ? '<path d="' + major.join('') + '" class="kd-cnt maj"/>' : '') +
      labels.map((q) => '<text x="' + q[0].toFixed(1) + '" y="' + q[1].toFixed(1) + '" class="kd-cnt-l">' + Math.round(q[2]) + '</text>').join('') + '</g>';
    return TER.svg;
  }
  ctl.kentContourInfo = () => ({ iv: TER.iv, lo: TER.lo, hi: TER.hi });
  function tilesSync(R) {
    if (!tilesEl) return;
    const base = K().base3 || 'sokak';
    if (base === 'yok') { tilesEl.textContent = ''; tileImgs.clear(); return; }
    const o = geoOrigin(), kx0 = kent.kx(o.lat), vb = viewBox(R);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    let z = Math.round(Math.log2(156543.03 * Math.cos(o.lat * Math.PI / 180) * rt.dz.k * dpr));
    z = Math.max(3, Math.min(19, z));
    const lonA = o.lon + vb.x0 / kx0, lonB = o.lon + vb.x1 / kx0, latA = o.lat + vb.y0 / kent.KY, latB = o.lat + vb.y1 / kent.KY;
    let tx0, tx1, ty0, ty1;
    for (;;) {
      tx0 = Math.floor(lon2t(lonA, z)); tx1 = Math.floor(lon2t(lonB, z)); ty0 = Math.floor(lat2t(Math.min(85, latB), z)); ty1 = Math.floor(lat2t(Math.max(-85, latA), z));
      if ((tx1 - tx0 + 1) * (ty1 - ty0 + 1) <= 90 || z <= 3) break;
      z--;
    }
    const keep = new Set(), n = Math.pow(2, z);
    const svc = base === 'uydu' ? 'World_Imagery' : 'World_Street_Map';
    for (let x = tx0; x <= tx1; x++) for (let y = ty0; y <= ty1; y++) {
      if (y < 0 || y >= n) continue;
      const xx = ((x % n) + n) % n, key = svc + '/' + z + '/' + y + '/' + xx;
      keep.add(key);
      let im = tileImgs.get(key);
      if (!im) { im = document.createElement('img'); im.alt = ''; im.decoding = 'async'; im.draggable = false; im.referrerPolicy = 'no-referrer'; im.src = ESRI + svc + '/MapServer/tile/' + z + '/' + y + '/' + xx; tileImgs.set(key, im); tilesEl.appendChild(im); }
      // karo köşeleri → tasarım metresi → ekran
      const a = toS([(t2lon(x, z) - o.lon) * kx0, (t2lat(y, z) - o.lat) * kent.KY], R), b = toS([(t2lon(x + 1, z) - o.lon) * kx0, (t2lat(y + 1, z) - o.lat) * kent.KY], R);
      im.style.transform = 'translate(' + a[0].toFixed(1) + 'px,' + a[1].toFixed(1) + 'px)';
      im.style.width = Math.ceil(b[0] - a[0] + 0.6) + 'px'; im.style.height = Math.ceil(b[1] - a[1] + 0.6) + 'px';
    }
    tileImgs.forEach((im, key) => { if (!keep.has(key)) { im.remove(); tileImgs.delete(key); } });
  }

  /* --- mevcut doku (bağlam binaları): veri ya da yıkım değişince yeniden kurulur --- */
  let ctxKey = null;
  function ctxSync(R) {
    if (!ctxSvg) return;
    const d = rt.data, sk = kent.dsnSkip ? kent.dsnSkip() : null;
    const key = (d ? (d.meta.stream ? 's' + d.buildings.length : 'a' + d.meta.lat + d.meta.w) : '-') + '|' + (sk ? sk.key : '') + '|' + (K().base3 || '');
    if (key !== ctxKey) {
      ctxKey = key;
      if (!d) ctxG.innerHTML = '';
      else {
        const f = (q) => q[0].toFixed(1) + ' ' + q[1].toFixed(1);
        let bp = '', gp = '', wp = '';
        for (const b of d.buildings) { if (sk && sk.fn(b)) continue; for (const pg of b.mp) for (const r of pg) bp += 'M' + r.map(f).join('L') + 'Z'; }
        // altlık yokken yeşil ve su da çizilir (harita karoları bunları zaten gösterir)
        if ((K().base3 || 'sokak') === 'yok') {
          for (const g of d.green) for (const pg of g.mp) for (const r of pg) gp += 'M' + r.map(f).join('L') + 'Z';
          for (const g of d.water) for (const pg of g.mp) for (const r of pg) wp += 'M' + r.map(f).join('L') + 'Z';
        }
        ctxG.innerHTML = (gp ? '<path class="kd-cg" d="' + gp + '"/>' : '') + (wp ? '<path class="kd-cw" d="' + wp + '"/>' : '') + '<path class="kd-cb" d="' + bp + '"/>';
      }
    }
    // bağlam koordinatı (x doğu, y kuzey) → ekran: matrix(k, 0, 0, -k, tx, ty)
    const z = rt.dz, hh = half();
    ctxSvg.setAttribute('width', R.width); ctxSvg.setAttribute('height', R.height);
    ctxG.setAttribute('transform', 'matrix(' + z.k + ' 0 0 ' + (-z.k) + ' ' + (R.width / 2 + z.x + z.k * hh[0]).toFixed(2) + ' ' + (R.height / 2 + z.y + z.k * hh[1]).toFixed(2) + ')');
  }
  ctl.kentDsnCtxDirty = function () { ctxKey = null; schedule(); };
  kent.streamListeners.push(function (ev) { if (ev !== 'idle') { ctxKey = null; schedule(); } if (rt.dsnEl && K().view === 'tasarim') schedule(); });

  // arka plan: karolar + doku + akış isteği (gecikmeli)
  let wantT = null;
  function bgSync() {
    if (!rt.dsnEl) return;
    const R = vpRect();
    tilesSync(R); ctxSync(R);
    clearTimeout(wantT);
    wantT = setTimeout(function () { if (!kent.isBounded() && K().view === 'tasarim') { ensureOrigin(); const vb = viewBox(vpRect()); ctl.kentStreamWant(vb.x0, vb.y0, vb.x1, vb.y1); } }, 220);
  }
  // sınırsız kipte bir yere git (arama): tasarım boşsa başlangıç noktası oraya taşınır
  // görünüm merkezinin enlem / boylamı (sınırsız kipten pafta alanı açarken)
  ctl.kentDsnCenter = function () {
    const o = geoOrigin();
    if (!rt.dsnEl) return { lat: o.lat, lon: o.lon };
    const R = vpRect(), c = toD(R.width / 2, R.height / 2, R);
    return { lat: o.lat + c[1] / kent.KY, lon: o.lon + c[0] / kent.kx(o.lat) };
  };
  ctl.kentDsnGoto = function (lat, lon) {
    const o = P().origin, empty = !objs().length;
    if (!o || empty) { kd({ op: 'origin', origin: { lat: lat, lon: lon } }); rt.dz.x = 0; rt.dz.y = 0; rt.dz.k = Math.max(rt.dz.k, 1); }
    else { const R = vpRect(), x = (lon - o.lon) * kent.kx(o.lat), y = (lat - o.lat) * kent.KY; rt.dz.x = -rt.dz.k * x; rt.dz.y = rt.dz.k * y; void R; }
    rt.dz.touched = true;
    if (K().view !== 'tasarim' && K().view !== 'model') ctl.kentView('tasarim');
    schedule();
  };
  function schedule() { if (!raf) raf = requestAnimationFrame(() => { raf = 0; draw(); }); }
  ctl.kentDsnDraw = schedule;
  let subbed = false; // store 99-main.js'te kurulur; abonelik görünüm ilk bağlandığında

  // sığdır: seçim → nesneler → bağlam alanı
  function fit(what) {
    if (!rt.dsnEl) return;
    const r = vpRect();
    if (!r.width || !r.height) return;
    let pts = [];
    const list = objs().filter((o) => !o.hide && o.pts && o.pts.length);
    const sel = K().sel;
    if (what === 'sel' && sel.length) pts = list.filter((o) => sel.indexOf(o.id) >= 0).flatMap((o) => o.pts);
    if (!pts.length && what !== 'scene') pts = list.flatMap((o) => o.pts);
    if (!pts.length && rt.data && !rt.data.meta.stream) { const m = rt.data.meta, o = off(); pts = [[-m.w / 2 - o[0], -m.h / 2 - o[1]], [m.w / 2 - o[0], m.h / 2 - o[1]]]; }
    if (!pts.length) pts = [[-250, -250], [250, 250]];
    const b = G.bbox(pts), w = Math.max(20, b.x1 - b.x0), h = Math.max(20, b.y1 - b.y0);
    const z = rt.dz;
    z.k = Math.min(r.width / w, r.height / h) * 0.86;
    const c = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2], o = off(), hh = half();
    z.x = -z.k * (c[0] + o[0] + hh[0]); z.y = -z.k * (hh[1] - (c[1] + o[1]));
    z.touched = what != null;
    schedule();
  }
  ctl.kentDsnFit = fit;

  /* ---------------- renk ---------------- */
  /* otopark yerleşimi: otomatik düzende son seçilen yön/açı/sıra nesne başına saklanır; sürüklenirken (canlı) arama
     yapılmaz, bu düzen yeni biçime uygulanır. Bırakınca en iyisi yeniden aranır. */
  const parkLast = {};
  function parkL(o) {
    const p = Object.assign(D.parkDefaults(), o.park || {});
    if (p.kind !== 'acik') return null;
    const live = rt.ed.live && rt.ed.live[o.id];
    if (live && p.layout === 'oto' && parkLast[o.id]) return D.parkLayout(o.pts, Object.assign({}, p, parkLast[o.id]));
    const L = D.parkLayout(o.pts, p);
    if (L.auto) parkLast[o.id] = L.auto;
    return L;
  }
  kent.dsnPark = parkL;
  // bina çekirdekleri (tip planlıysa kaçış uzaklığına göre)
  function coreOf(o) {
    if (o.t !== 'bld') return [];
    const u = o.lvl === 'detailed' ? D.unitsOf(o, Object.assign(D.typePlanDefaults(), o.tp || {}), P().targets.mix, D.UNIT_TYPES) : null;
    return D.coresOf(o, u);
  }
  kent.dsnCores = coreOf;
  /* işlevler: hazır listeye kullanıcının tanımladıkları eklenir (project.kent.funcs) */
  function funcList() { return D.FUNCS.concat(P().funcs || []); }
  const funcOf = (id) => funcList().find((f) => f.id === id);
  kent.funcList = funcList;
  kent.funcLabel = (id) => (funcOf(id) || {}).label || id || 'Konut';
  const FPAL = ['#6C8EBF', '#C77DBA', '#D4A373', '#5FA8A0', '#B5838D', '#8D99AE', '#E5989B', '#90BE6D', '#F9C74F', '#577590'];
  ctl.kentFuncNew = function (label) {
    const name = String(label || '').trim().slice(0, 40);
    if (!name) return null;
    const ex = funcList().find((f) => f.label.toLocaleLowerCase('tr') === name.toLocaleLowerCase('tr'));
    if (ex) return ex.id;
    const list = (P().funcs || []).slice(), id = 'u_' + Date.now().toString(36).slice(-6) + Math.random().toString(36).slice(2, 4);
    list.push({ id: id, label: name, color: FPAL[list.length % FPAL.length] });
    kd({ op: 'funcs', funcs: list });
    return id;
  };
  ctl.kentFuncUpd = function (id, patch) { kd({ op: 'funcs', funcs: (P().funcs || []).map((f) => (f.id === id ? Object.assign({}, f, patch) : f)) }); };
  ctl.kentFuncDel = function (id) {
    const used = objs().filter((o) => o.func === id).map((o) => o.id);
    if (used.length) kd({ op: 'upd', ids: used, patch: { func: 'konut' } });
    kd({ op: 'funcs', funcs: (P().funcs || []).filter((f) => f.id !== id) });
  };
  const RAMP = ['#F1EEDF', '#F6D98B', '#F2B55E', '#E8894A', '#D45B3C', '#A23B3B', '#6E2B3E'];
  const TYP_COL = { lamel: '#7EA8D8', L: '#8AB17D', U: '#E9C46A', O: '#E76F51', nokta: '#B6A6E0' };
  const LVL_COL = { basic: '#E9C46A', detailed: '#F4A261', volume: '#D9D5CC', context: '#BDBAB2' };
  function ramp(t) { t = Math.max(0, Math.min(0.9999, t)); return RAMP[Math.floor(t * RAMP.length)]; }
  function bldColor(b, by) {
    if (b.lvl === 'context') return '#CFCCC4';
    if (by === 'floors') return ramp((b.floors - 1) / 14);
    if (by === 'height') return ramp(D.heightOf(b) / 60);
    if (by === 'typ') return TYP_COL[b.typ] || '#D9D5CC';
    if (by === 'lvl') return LVL_COL[b.lvl] || '#E9C46A';
    if (by === 'area') return ramp(G.footArea(b) / 2500);
    if (b.color && (by === 'func' || by === 'none')) return b.color; // kullanıcının verdiği renk
    if (by === 'none') return '#E6E2D8';
    return (funcOf(b.func) || {}).color || '#E9C46A';
  }
  kent.dsnColor = bldColor;
  kent.dsnLegend = function (by) {
    if (by === 'floors') return RAMP.map((c, i) => [c, i === 0 ? '1–2 kat' : i === RAMP.length - 1 ? '13+ kat' : Math.round(i * 14 / RAMP.length) + 1 + '–' + Math.round((i + 1) * 14 / RAMP.length) + ' kat']);
    if (by === 'height') return RAMP.map((c, i) => [c, Math.round(i * 60 / RAMP.length) + '–' + Math.round((i + 1) * 60 / RAMP.length) + ' m']);
    if (by === 'area') return RAMP.map((c, i) => [c, nf(i * 2500 / RAMP.length) + '–' + nf((i + 1) * 2500 / RAMP.length) + ' m²']);
    if (by === 'typ') return D.TYPOLOGIES.map((t) => [TYP_COL[t.id], t.label]).concat([['#D9D5CC', 'Elle çizilen']]);
    if (by === 'lvl') return [[LVL_COL.basic, 'Kütle (katlı)'], [LVL_COL.detailed, 'Ayrıntılı (tip plan)'], [LVL_COL.volume, 'Nötr kütle'], [LVL_COL.context, 'Bağlam']];
    if (by === 'none') return [];
    const rows = funcList().map((f) => [f.color, f.label]);
    // elle renk verilmiş binalar: renk başına bir satır (adlarıyla)
    const byCol = {};
    objs().filter((o) => o.t === 'bld' && o.color && !o.hide).forEach((o) => { (byCol[o.color] = byCol[o.color] || []).push(o.name || 'Bina'); });
    Object.keys(byCol).forEach((c) => rows.push([c, byCol[c].slice(0, 2).join(', ') + (byCol[c].length > 2 ? ' +' + (byCol[c].length - 2) : '')]));
    return rows;
  };

  /* ---------------- çizim ---------------- */
  function liveObjs() {
    const L = rt.ed.live;
    if (!L) return objs();
    return objs().map((o) => L[o.id] || o);
  }
  kent.dsnLive = liveObjs;
  function path(pts, R, close) {
    let s = '';
    for (let i = 0; i < pts.length; i++) { const q = toS(pts[i], R); s += (i ? 'L' : 'M') + q[0].toFixed(1) + ' ' + q[1].toFixed(1); }
    return s + (close ? 'Z' : '');
  }
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function draw() {
    if (!layer || !rt.dsnEl) return;
    bgSync();
    const R = vpRect(), k = K(), z = rt.dz, sel = k.sel, list = liveObjs(), by = k.colorBy;
    layer.setAttribute('width', R.width); layer.setAttribute('height', R.height);
    layer.setAttribute('viewBox', '0 0 ' + R.width + ' ' + R.height);
    const out = [];
    const S = (o) => sel.indexOf(o.id) >= 0;
    const vis = list.filter((o) => !o.hide);
    // simülasyon ısı haritası (zemin)
    const sim = rt.simRes;
    if (sim && sim.img && k.sim.kind === sim.kind) {
      const a = toS([sim.grid.x0, sim.grid.y0 + sim.grid.ny * sim.grid.cell], R), b = toS([sim.grid.x0 + sim.grid.nx * sim.grid.cell, sim.grid.y0], R);
      out.push('<image href="' + sim.img + '" x="' + a[0].toFixed(1) + '" y="' + a[1].toFixed(1) + '" width="' + (b[0] - a[0]).toFixed(1) + '" height="' + (b[1] - a[1]).toFixed(1) + '" preserveAspectRatio="none" opacity="0.78" class="kd-noev"/>');
    }
    // referans görseller (en altta)
    vis.filter((o) => o.t === 'ref').forEach((o) => {
      const im = KD.imgs[o.img];
      const c = toS(o.pts[0], R), w = (o.w || 100) * z.k, h = (o.h || 100) * z.k;
      if (im) out.push('<g transform="translate(' + c[0].toFixed(1) + ' ' + c[1].toFixed(1) + ') rotate(' + (-(o.rot || 0)) + ')" opacity="' + (o.op == null ? 0.6 : o.op) + '"><image href="' + im.src + '" x="' + (-w / 2).toFixed(1) + '" y="' + (-h / 2).toFixed(1) + '" width="' + w.toFixed(1) + '" height="' + h.toFixed(1) + '" preserveAspectRatio="none"/></g>');
      out.push('<g transform="translate(' + c[0].toFixed(1) + ' ' + c[1].toFixed(1) + ') rotate(' + (-(o.rot || 0)) + ')"><rect x="' + (-w / 2).toFixed(1) + '" y="' + (-h / 2).toFixed(1) + '" width="' + w.toFixed(1) + '" height="' + h.toFixed(1) + '" class="kd-ref' + (S(o) ? ' sel' : '') + '"/></g>');
    });
    if (kent.isBounded()) {
      const kk = K(), go = geoOrigin(), pl = kent.polyOf(kk), dm = kent.dims(kk), kx0 = kent.kx(go.lat);
      const fp = pl ? pl.map((q) => [(q[1] - go.lon) * kx0, (q[0] - go.lat) * kent.KY]) : (function () { const cx = (kk.lon - go.lon) * kx0, cy = (kk.lat - go.lat) * kent.KY; return G.rect(cx - dm.w / 2, cy - dm.h / 2, cx + dm.w / 2, cy + dm.h / 2); })();
      out.push('<path d="' + path(fp, R, true) + '" class="kd-frame"/>');
    }
    // arazi: eğim haritası ve eş yükselti eğrileri
    if (k.contours || k.slope || k.terrain) terEnsure(viewBox(R));
    if (k.slope) out.push(slopeImg(R));
    if (k.contours) out.push(contours(R));
    vis.filter((o) => o.t === 'demo').forEach((o) => out.push('<path d="' + path(o.pts, R, true) + '" class="kd-demo' + (S(o) ? ' sel' : '') + '"/>'));
    // proje sınırı, zonlar, istatistik zonları
    vis.filter((o) => o.t === 'site').forEach((o) => out.push('<path d="' + path(o.pts, R, true) + '" class="kd-site' + (S(o) ? ' sel' : '') + '"/>'));
    vis.filter((o) => o.t === 'zone').forEach((o) => out.push('<path d="' + path(o.pts, R, true) + '" class="kd-zone' + (S(o) ? ' sel' : '') + '"/>'));
    vis.filter((o) => o.t === 'stat').forEach((o) => out.push('<path d="' + path(o.pts, R, true) + '" class="kd-stat' + (S(o) ? ' sel' : '') + '"/>'));
    // gürültü bantları
    if (k.noise) vis.filter((o) => o.t === 'road' && o.noise && o.noise.on).forEach((o) => {
      const dd = D.noiseDist(o.noise);
      if (dd > 0) out.push('<path d="' + path(o.pts, R, false) + '" class="kd-noise" stroke-width="' + (2 * (dd + (o.width || 7) / 2) * z.k).toFixed(1) + '"/>');
    });
    // park, otopark, yol
    vis.filter((o) => o.t === 'park').forEach((o) => out.push('<path d="' + path(o.pts, R, true) + '" class="kd-park' + (S(o) ? ' sel' : '') + '"/>'));
    vis.filter((o) => o.t === 'parking').forEach((o) => {
      out.push('<path d="' + path(o.pts, R, true) + '" class="kd-lot' + (S(o) ? ' sel' : '') + '"/>');
      const p = Object.assign(D.parkDefaults(), o.park || {});
      if (p.kind === 'acik' && z.k > 0.25) {
        const L = parkL(o);
        let d = '', ax = '', ar = '';
        L.spots.forEach((q) => { d += path(q, R, true); });
        // manevra yolu: kesikli eksen ve yön okları (açılı park tek yönlüdür, 90° çift yönlü)
        const ang = L.auto ? L.auto.angle : p.angle, one = ang !== 90;
        L.aisles.forEach((a) => {
          const m0 = [(a[0][0] + a[3][0]) / 2, (a[0][1] + a[3][1]) / 2], m1 = [(a[1][0] + a[2][0]) / 2, (a[1][1] + a[2][1]) / 2], len = Math.hypot(m1[0] - m0[0], m1[1] - m0[1]);
          ax += path([m0, m1], R, false);
          if (z.k > 0.6 && len > 12) {
            const ux = (m1[0] - m0[0]) / len, uy = (m1[1] - m0[1]) / len, sz = 1.6;
            for (let t = 8; t < len - 4; t += 18) {
              const c0 = [m0[0] + ux * t, m0[1] + uy * t];
              const lane = one ? 0 : Math.hypot(a[3][0] - a[0][0], a[3][1] - a[0][1]) / 4; // çift yönde her şeride bir ok
              [1].concat(one ? [] : [-1]).forEach((sg) => { const cc = [c0[0] - uy * lane * sg, c0[1] + ux * lane * sg], tip = [cc[0] + ux * sz * sg, cc[1] + uy * sz * sg], bk = [cc[0] - ux * sz * sg, cc[1] - uy * sz * sg]; ar += path([[bk[0] - uy * sz, bk[1] + ux * sz], tip, [bk[0] + uy * sz, bk[1] - ux * sz]], R, false); });
            }
          }
        });
        const sw = Math.max(0.7, Math.min(1.6, z.k * 0.12)).toFixed(2);
        out.push('<path d="' + d + '" class="kd-spot" stroke-width="' + sw + '"/>');
        if (L.acc && L.acc.length) out.push('<path d="' + L.acc.map((i) => path(L.spots[i], R, true)).join('') + '" class="kd-acc"/>');
        if (L.islands && L.islands.length) out.push('<path d="' + L.islands.map((q) => path(q, R, true)).join('') + '" class="kd-isl"/>');
        if (ax) out.push('<path d="' + ax + '" class="kd-aisle"/>');
        if (ar) out.push('<path d="' + ar + '" class="kd-arrow"/>');
      }
    });
    vis.filter((o) => o.t === 'road').forEach((o) => {
      out.push('<path d="' + path(o.pts, R, false) + '" class="kd-road' + (S(o) ? ' sel' : '') + '" stroke-width="' + Math.max(2, (o.width || 7) * z.k).toFixed(1) + '"/>');
      out.push('<path d="' + path(o.pts, R, false) + '" class="kd-road-c"/>');
    });
    // simülasyon gölgesi (anlık)
    if (k.sim.kind === 'shadow' && rt.shadow2d) {
      let d = '';
      rt.shadow2d.forEach((q) => { d += path(q, R, true); }); // parçalar aynı yöne çevrilmiştir (nonzero dolguda birbirini silmez)
      out.push('<g opacity="0.28" class="kd-noev"><path d="' + d + '" fill="#1d2433"/></g>');
    }
    // binalar
    const showPlans = k.plans && z.k > 1.2;
    vis.filter((o) => o.t === 'bld').forEach((o) => {
      let d = path(o.pts, R, true);
      (o.holes || []).forEach((hh) => { d += path(hh, R, true); });
      const col = sim && sim.kind === 'vsc' && sim.bld && sim.bld[o.id] != null ? vscCol(sim.bld[o.id]) : bldColor(o, by);
      out.push('<path d="' + d + '" fill="' + col + '" fill-rule="evenodd" class="kd-bld' + (o.lvl === 'context' ? ' ctx' : '') + (o.lvl === 'volume' ? ' vol' : '') + (S(o) ? ' sel' : '') + '"/>');
      if (showPlans && o.lvl === 'detailed') {
        const u = D.unitsOf(o, Object.assign(D.typePlanDefaults(), o.tp || {}), P().targets.mix, D.UNIT_TYPES), pl = D.planLines(o, u);
        let w = '';
        pl.walls.concat(pl.corr).forEach((s) => { w += path(s, R, false); });
        out.push('<path d="' + w + '" class="kd-plan"/>');
      }
      // çekirdek modülleri: merdiven / asansör / ıslak hacim
      if (k.cores && z.k > 0.9 && o.lvl !== 'context' && o.lvl !== 'volume') coreOf(o).forEach((c) => c.mods.forEach((md) => out.push('<path d="' + path(md.pts, R, true) + '" class="kd-cm ' + md.kind + '"/>')));
    });
    // ağaçlar
    const tr = (p, hgt, s) => { const q = toS(p, R), r = Math.max(2.5, (hgt || 8) * 0.35 * z.k); return '<circle cx="' + q[0].toFixed(1) + '" cy="' + q[1].toFixed(1) + '" r="' + r.toFixed(1) + '" class="kd-tree' + (s ? ' sel' : '') + '"/>'; };
    vis.filter((o) => o.t === 'tree').forEach((o) => out.push(tr(o.pts[0], o.h, S(o))));
    vis.filter((o) => o.t === 'treeline').forEach((o) => {
      out.push('<path d="' + path(o.pts, R, false) + '" class="kd-tl' + (S(o) ? ' sel' : '') + '"/>');
      D.treeLine(o.pts, o.spacing).forEach((p) => out.push(tr(p, o.h, false)));
    });
    // cephe simülasyon noktaları
    if (sim && sim.fac && k.sim.kind === sim.kind && z.k > 0.6) {
      sim.fac.forEach((f) => { const q = toS([f.x, f.y], R); out.push('<circle cx="' + q[0].toFixed(1) + '" cy="' + q[1].toFixed(1) + '" r="' + Math.max(1.6, Math.min(4, z.k * 1.1)).toFixed(1) + '" fill="' + (sim.kind === 'vsc' ? vscCol(f.v) : hoursCol(f.v, sim.max)) + '" class="kd-fac"/>'); });
    }
    // etiketler
    if (k.labels && z.k > 0.45) {
      vis.filter((o) => o.t === 'bld').forEach((o) => {
        const c = toS(G.centroid(o.pts), R);
        out.push('<text x="' + c[0].toFixed(1) + '" y="' + (c[1] + 4).toFixed(1) + '" class="kd-lbl">' + (o.lvl === 'context' ? '' : o.floors + 'K') + '</text>');
      });
      vis.filter((o) => o.t === 'parking').forEach((o) => { const c = toS(G.centroid(o.pts), R); out.push('<text x="' + c[0].toFixed(1) + '" y="' + (c[1] + 4).toFixed(1) + '" class="kd-lbl kd-lbl-s">P ' + (function () { const L = parkL(o); return L ? L.count : D.parkCount(o); })() + '</text>'); });
      vis.filter((o) => o.t === 'zone' || o.t === 'stat').forEach((o) => { const c = toS(G.centroid(o.pts), R); out.push('<text x="' + c[0].toFixed(1) + '" y="' + (c[1] - 10).toFixed(1) + '" class="kd-lbl kd-lbl-z">' + esc(o.name) + '</text>'); });
    }
    // seçim tutamaçları
    if (k.dtool === 'select' && sel.length === 1) {
      const o = list.find((x) => x.id === sel[0]);
      let drewBox = false;
      if (o) handlesOf(o, 1 / z.k, '2d').sort((a, b) => (a.kind === 'sc' ? -1 : 0) - (b.kind === 'sc' ? -1 : 0)).forEach((hd) => {
        const q = toS(hd.p, R), X = q[0].toFixed(1), Y = q[1].toFixed(1);
        if (hd.kind === 'sc') { if (!drewBox) { drewBox = true; out.push('<path d="' + path(hd.box, R, true) + '" class="kd-scbox"/>'); } out.push('<rect x="' + (q[0] - 4.5).toFixed(1) + '" y="' + (q[1] - 4.5).toFixed(1) + '" width="9" height="9" class="kd-sc"/>'); }
        else if (hd.kind === 'vtx' || hd.kind === 'refScale') out.push('<rect x="' + (q[0] - 5.5).toFixed(1) + '" y="' + (q[1] - 5.5).toFixed(1) + '" width="11" height="11" rx="3" class="kd-vtx"/>');
        else if (hd.kind === 'mid') out.push('<g class="kd-mid" transform="translate(' + X + ' ' + Y + ')"><circle r="7"/><path d="M-3.5 0H3.5M0 -3.5V3.5"/></g>');
        else if (hd.kind === 'rot') { const c = toS(rotCenter(o), R); out.push('<path d="M' + c[0].toFixed(1) + ' ' + c[1].toFixed(1) + 'L' + X + ' ' + Y + '" class="kd-rotl"/><g class="kd-rot" transform="translate(' + X + ' ' + Y + ')"><circle r="8"/><path d="M-3.6 1.6A4 4 0 1 0 -1.8 -3.4M-1.8 -3.4L-4.6 -3.6M-1.8 -3.4L-2.2 -0.6"/></g>'); }
        else if (hd.kind === 'fUp' || hd.kind === 'fDn') out.push('<g class="kd-fl" transform="translate(' + X + ' ' + Y + ')"><circle r="9"/><path d="' + (hd.kind === 'fUp' ? 'M-4 0H4M0 -4V4' : 'M-4 0H4') + '"/></g>');
        else if (hd.kind === 'w') out.push('<g class="kd-wh" transform="translate(' + X + ' ' + Y + ')"><circle r="6"/></g>');
        else if (hd.kind === 'sp') out.push('<g class="kd-sph" transform="translate(' + X + ' ' + Y + ')"><circle r="7"/><path d="M-3 0H3"/></g>');
      });
      // seçili nesnenin kenar uzunlukları (ekranda yeterince uzun kenarlarda, kenarın iç yanında: ölçek kutusuna binmez)
      const fbE = o && o.pts && o.pts.length > 1 ? G.frame(o.pts).bb : null;
      if (o && o.pts && o.t !== 'ref' && o.t !== 'tree' && fbE && (fbE.x1 - fbE.x0) * z.k >= 90 && (!isPoly(o) || (fbE.y1 - fbE.y0) * z.k >= 90)) {
        const cl = isPoly(o), ne = cl ? o.pts.length : o.pts.length - 1, ccw = !cl || G.sarea(o.pts) > 0;
        for (let i = 0; i < ne; i++) {
          const a = o.pts[i], b2 = o.pts[(i + 1) % o.pts.length], L = Math.hypot(b2[0] - a[0], b2[1] - a[1]);
          if (L * z.k < 56) continue;
          const nn = G.outNormal(a, b2), sg = ccw ? -1 : 1, off2 = 17 / z.k, q = toS([(a[0] + b2[0]) / 2 + nn[0] * off2 * sg, (a[1] + b2[1]) / 2 + nn[1] * off2 * sg], R);
          out.push('<text x="' + q[0].toFixed(1) + '" y="' + (q[1] + 4).toFixed(1) + '" class="kd-dim kd-edge">' + nf(L, 1) + '</text>');
        }
      }
      if (rt.ed.hint) { const hp = toS(rt.ed.hint.p, R); out.push('<text x="' + hp[0].toFixed(1) + '" y="' + (hp[1] - 14).toFixed(1) + '" class="kd-dim">' + esc(rt.ed.hint.t) + '</text>'); }
    }
    // kutu seçimi
    const bx = rt.ed.box;
    if (bx) out.push('<rect x="' + Math.min(bx.a[0], bx.b[0]).toFixed(1) + '" y="' + Math.min(bx.a[1], bx.b[1]).toFixed(1) + '" width="' + Math.abs(bx.b[0] - bx.a[0]).toFixed(1) + '" height="' + Math.abs(bx.b[1] - bx.a[1]).toFixed(1) + '" class="kd-box' + (bx.b[0] < bx.a[0] ? ' touch' : '') + '"/>');
    // ölçüm (kalıcı değil): her kenarın uzunluğu, toplam ve kapalıysa alan
    const ms = rt.ed.measure || (rt.ed.draft && TOOLS[rt.ed.draft.t] && TOOLS[rt.ed.draft.t].measure ? { pts: rt.ed.draft.pts.concat(rt.ed.cursor ? [rt.ed.cursor] : []), live: true } : null);
    if (ms && ms.pts.length >= 2) {
      out.push('<path d="' + path(ms.pts, R, ms.closed) + '" class="kd-meas"/>');
      const n = ms.closed ? ms.pts.length : ms.pts.length - 1;
      for (let i = 0; i < n; i++) { const a = ms.pts[i], b = ms.pts[(i + 1) % ms.pts.length], q = toS([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], R); out.push('<text x="' + q[0].toFixed(1) + '" y="' + (q[1] - 7).toFixed(1) + '" class="kd-dim">' + nf(Math.hypot(b[0] - a[0], b[1] - a[1]), 1) + ' m</text>'); }
      ms.pts.forEach((p2) => { const q = toS(p2, R); out.push('<circle cx="' + q[0].toFixed(1) + '" cy="' + q[1].toFixed(1) + '" r="3.5" class="kd-dv"/>'); });
      if (!ms.live && (k.contours || k.slope || k.terrain)) out.push(profilePanel(ms, R));
      const last = toS(ms.pts[ms.pts.length - 1], R), tot = G.len(ms.pts, ms.closed);
      out.push('<text x="' + (last[0] + 10).toFixed(1) + '" y="' + (last[1] + 18).toFixed(1) + '" class="kd-dim kd-dim-l">Σ ' + nf(tot, 1) + ' m' + (ms.closed && ms.pts.length > 2 ? ' · ' + nf(G.area(ms.pts)) + ' m² (' + nf(G.area(ms.pts) / 10000, 2) + ' ha)' : '') + '</text>');
    }
    // çizim taslağı
    const dr = rt.ed.draft;
    if (dr && !(TOOLS[dr.t] && TOOLS[dr.t].measure)) {
      const T = TOOLS[dr.t], cur = rt.ed.cursor;
      const pts = dr.pts.concat(cur ? [cur] : []);
      if (T.kind === 'poly' && pts.length >= 2) out.push('<path d="' + path(pts, R, pts.length > 2) + '" class="kd-draft"/>');
      if (T.kind === 'line' && pts.length >= 2) out.push('<path d="' + path(pts, R, false) + '" class="kd-draft' + (dr.t === 'road' ? ' road' : '') + '"' + (dr.t === 'road' ? ' stroke-width="' + Math.max(2, 7 * z.k).toFixed(1) + '"' : '') + '/>');
      dr.pts.forEach((p, i) => { const q = toS(p, R); out.push('<circle cx="' + q[0].toFixed(1) + '" cy="' + q[1].toFixed(1) + '" r="' + (i === 0 ? 6 : 4) + '" class="kd-dv' + (i === 0 ? ' first' : '') + '"/>'); });
      if (cur && dr.pts.length) {
        const a = dr.pts[dr.pts.length - 1], q = toS([(a[0] + cur[0]) / 2, (a[1] + cur[1]) / 2], R);
        out.push('<text x="' + q[0].toFixed(1) + '" y="' + (q[1] - 8).toFixed(1) + '" class="kd-dim">' + nf(Math.hypot(cur[0] - a[0], cur[1] - a[1]), 1) + ' m</text>');
      }
      if (T.kind === 'poly' && pts.length >= 3) {
        const c = toS(G.centroid(pts), R);
        out.push('<text x="' + c[0].toFixed(1) + '" y="' + c[1].toFixed(1) + '" class="kd-dim">' + nf(G.area(pts)) + ' m²</text>');
      }
    }
    // hizalama kılavuzları
    if (rt.ed.guides && rt.ed.drag) rt.ed.guides.forEach((g) => out.push('<path d="' + path(g, R, false) + '" class="kd-guide"/>'));
    // yapışma işareti
    const sn = rt.ed.snap;
    if (sn) { const q = toS(sn.q, R); out.push('<g class="kd-snap" transform="translate(' + q[0].toFixed(1) + ' ' + q[1].toFixed(1) + ')">' + (sn.kind === 'v' ? '<rect x="-6" y="-6" width="12" height="12"/>' : sn.kind === 'm' ? '<path d="M0 -7L7 0L0 7L-7 0Z"/>' : '<path d="M-6 -6L6 6M6 -6L-6 6"/>') + '</g>'); }
    // koordinat
    if (k.coords && rt.ed.cursor) {
      const c = rt.ed.cursor, o = P().origin || (rt.data && rt.data.meta);
      const txt = o ? (o.lat + c[1] / kent.KY).toFixed(6) + ', ' + (o.lon + c[0] / kent.kx(o.lat)).toFixed(6) + ' · ' : '';
      const el = (k.contours || k.terrain) && kent.terrainAt ? kent.terrainAt(c) : null;
      out.push('<text x="12" y="' + (R.height - 12) + '" class="kd-coord">' + txt + 'x ' + nf(c[0], 1) + ' · y ' + nf(c[1], 1) + ' m' + (el == null ? '' : ' · kot ' + nf(el, 1) + ' m') + '</text>');
    }
    if (k.slope) out.push(slopeLegend(R));
    layer.innerHTML = out.join('');
    rt.dsnEl.dataset.tool = k.dtool;
    rt.dsnEl.classList.toggle('kd-panning', !!(rt.ed.drag && rt.ed.drag.kind === 'pan'));
  }
  function vscCol(v) { return v >= 27 ? '#3B8E5A' : v >= 15 ? '#E9C46A' : v >= 5 ? '#E8894A' : '#B03A3A'; }
  function hoursCol(v, max) { return ramp(v / Math.max(1, max)); }
  kent.dsnVscCol = vscCol;

  /* ---------------- vurma testi ---------------- */
  const TOL = 8;
  const ORDER = { tree: 9, treeline: 8, bld: 7, road: 6, parking: 5, park: 4, demo: 3.5, stat: 3, zone: 2, site: 1, ref: 0 };
  function hitObj(p, list) {
    const tol = TOL / rt.dz.k;
    let best = null;
    for (const o of list) {
      if (o.hide) continue;
      let hit = false;
      if (o.t === 'tree') hit = Math.hypot(o.pts[0][0] - p[0], o.pts[0][1] - p[1]) <= Math.max(tol, (o.h || 8) * 0.35);
      else if (o.t === 'road' || o.t === 'treeline') { for (let i = 0; i + 1 < o.pts.length && !hit; i++) hit = G.segNear(p, o.pts[i], o.pts[i + 1]).d <= Math.max(tol, (o.t === 'road' ? (o.width || 7) / 2 : 0)); }
      else if (o.t === 'ref') { const c = o.pts[0], a = (o.rot || 0) * Math.PI / 180, dx = p[0] - c[0], dy = p[1] - c[1], lx = dx * Math.cos(-a) - dy * Math.sin(-a), ly = dx * Math.sin(-a) + dy * Math.cos(-a); hit = Math.abs(lx) <= (o.w || 100) / 2 && Math.abs(ly) <= (o.h || 100) / 2; }
      else if (o.t === 'site' || o.t === 'zone' || o.t === 'stat' || o.t === 'demo') {
        // büyük alanlar: kenara yakınsa ya da içinde (içte daha düşük öncelik)
        let edge = false;
        for (let i = 0; i < o.pts.length && !edge; i++) edge = G.segNear(p, o.pts[i], o.pts[(i + 1) % o.pts.length]).d <= tol;
        hit = edge || G.inside(p, o.pts);
        if (hit && edge) { const sc = ORDER[o.t] + 5; if (!best || sc > best.sc) best = { o: o, sc: sc }; continue; }
      } else hit = G.inside(p, o.pts) && !(o.holes || []).some((hh) => G.inside(p, hh));
      if (hit) { const sc = ORDER[o.t] || 0; if (!best || sc > best.sc) best = { o: o, sc: sc }; }
    }
    return best ? best.o : null;
  }
  /* ---------------- tutamaçlar (2B ve 3B ortak) ----------------
     handlesOf(o, mpp): tasarım metresinde tutamaç listesi; mpp = ekranda 1 pikselin metre karşılığı.
       vtx  köşe (sürükle; çift tıklama siler)      mid   kenar ortası: yeni köşe ekle (2B)
       edge kenar: paralel ötele (2B'de kenar çizgisi, 3B'de kenar ortası)   rot  döndür
       fUp / fDn  kat + / − (2B, bina)               w     yol genişliği       sp   ağaç dizisi aralığı
       refScale   referans görsel ölçeği
     applyHandle(o0, h, p0, p, e): tutamaç sürüklenince nesnenin yeni hâli (o0 değişmez). */
  const isPoly = (o) => ['site', 'zone', 'bld', 'park', 'parking', 'stat', 'demo'].indexOf(o.t) >= 0;
  function rotCenter(o) { return o.t === 'ref' || o.t === 'tree' ? o.pts[0] : isPoly(o) ? G.centroid(o.pts) : (function () { const b = G.bbox(o.pts); return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2]; })(); }
  function handlesOf(o, mpp, mode) {
    const H = [];
    if (!o || o.lock) return H;
    if (o.t === 'ref') {
      const c = o.pts[0], a = (o.rot || 0) * Math.PI / 180, w = o.w || 100, hh = o.h || 100;
      H.push({ kind: 'refScale', p: [c[0] + (w / 2) * Math.cos(a) + (hh / 2) * Math.sin(a), c[1] + (w / 2) * Math.sin(a) - (hh / 2) * Math.cos(a)] });
      H.push({ kind: 'rot', p: [c[0] - Math.sin(a) * (hh / 2 + 26 * mpp), c[1] + Math.cos(a) * (hh / 2 + 26 * mpp)] });
      return H;
    }
    if (o.t === 'tree') return H;
    const closed = isPoly(o), n = closed ? o.pts.length : o.pts.length - 1;
    /* ölçekleme kutusu: nesnenin kendi yönündeki çerçevesi; ekranda en az 64 px olacak kadar açılır.
       Böylece uzaktan bakınca küçülen nesne de köşe / kenar tutamaçlarıyla rahatça boyutlandırılır. */
    const F = G.frame(o.pts), fb = F.bb, w = fb.x1 - fb.x0, hh0 = fb.y1 - fb.y0, ext = Math.max(w, hh0) / mpp;
    const compact = ext < 44, wide = o.pts.length >= 2;
    if (wide && o.pts.length >= 2) {
      const ex = Math.max(0, (64 * mpp - w) / 2) + 9 * mpp, ey = Math.max(0, (64 * mpp - hh0) / 2) + 9 * mpp;
      const X = [fb.x0 - ex, (fb.x0 + fb.x1) / 2, fb.x1 + ex], Y = [fb.y0 - ey, (fb.y0 + fb.y1) / 2, fb.y1 + ey], A = [fb.x1, null, fb.x0], B = [fb.y1, null, fb.y0];
      const lineLike = hh0 < 0.5; // tek doğrultulu çizgi: yalnız uzunluk yönünde
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
        if (i === 1 && j === 1) continue;
        if (lineLike && j !== 1) continue;
        if (mode === '3d' && (i === 1 || j === 1) && !lineLike) continue; // 3B'de yalnız köşeler
        if (!lineLike && (i === 1 || j === 1) && ext < 70) continue;     // küçükken kenar ortaları yok
        H.push({ kind: 'sc', p: F.toW([X[i], Y[j]]), ang: F.ang, c: [X[i], Y[j]], a: [i === 1 ? (fb.x0 + fb.x1) / 2 : A[i], j === 1 ? (fb.y0 + fb.y1) / 2 : B[j]], mx: i !== 1, my: j !== 1, box: [F.toW([fb.x0 - ex, fb.y0 - ey]), F.toW([fb.x1 + ex, fb.y0 - ey]), F.toW([fb.x1 + ex, fb.y1 + ey]), F.toW([fb.x0 - ex, fb.y1 + ey])] });
      }
    }
    if (!compact) {
      o.pts.forEach((p, i) => H.push({ kind: 'vtx', i: i, p: p }));
      for (let i = 0; i < n; i++) {
        const a = o.pts[i], b = o.pts[(i + 1) % o.pts.length], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        if (Math.hypot(b[0] - a[0], b[1] - a[1]) / mpp < 26) continue; // kısa kenarda orta tutamaç köşelere biner
        if (mode === '3d') { if (closed) H.push({ kind: 'edge', i: i, p: m }); }
        else H.push({ kind: 'mid', i: i, p: m });
      }
    }
    // döndürme: nesnenin üstünde (kuzeyde) sabit piksel uzaklıkta
    const c = rotCenter(o), bb = G.bbox(o.pts);
    H.push({ kind: 'rot', p: [c[0], bb.y1 + 26 * mpp], c: c });
    if (o.t === 'bld' && mode !== '3d') { const q = G.centroid(o.pts), dy = compact ? -(hh0 / 2 + 24 * mpp) : -16 * mpp; H.push({ kind: 'fDn', p: [q[0] - 22 * mpp, q[1] + dy] }, { kind: 'fUp', p: [q[0] + 22 * mpp, q[1] + dy] }); }
    if (o.t === 'road' && o.pts.length >= 2) {
      const a = o.pts[0], b = o.pts[1], nn = G.outNormal(a, b), m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], w = (o.width || 7) / 2;
      H.push({ kind: 'w', p: [m[0] - nn[0] * w, m[1] - nn[1] * w], sgn: -1 }, { kind: 'w', p: [m[0] + nn[0] * w, m[1] + nn[1] * w], sgn: 1 });
    }
    if (o.t === 'treeline') { const tp = D.treeLine(o.pts, o.spacing); if (tp.length >= 2) H.push({ kind: 'sp', p: tp[1] }); }
    return H;
  }
  function rotPts(pts, c, a) { const cs = Math.cos(a), sn = Math.sin(a); return pts.map((q) => [c[0] + (q[0] - c[0]) * cs - (q[1] - c[1]) * sn, c[1] + (q[0] - c[0]) * sn + (q[1] - c[1]) * cs]); }
  function applyHandle(o0, h, p0, p, e) {
    const o = JSON.parse(JSON.stringify(o0));
    if (h.kind === 'vtx') o.pts[h.i] = p.slice();
    else if (h.kind === 'edge') {
      const n = o.pts.length, a = o0.pts[h.i], b = o0.pts[(h.i + 1) % n], nn = G.outNormal(a, b);
      const t = (p[0] - p0[0]) * nn[0] + (p[1] - p0[1]) * nn[1];
      o.pts[h.i] = [a[0] + nn[0] * t, a[1] + nn[1] * t]; o.pts[(h.i + 1) % n] = [b[0] + nn[0] * t, b[1] + nn[1] * t];
    } else if (h.kind === 'rot') {
      const c = rotCenter(o0);
      let da = Math.atan2(p[1] - c[1], p[0] - c[0]) - Math.atan2(p0[1] - c[1], p0[0] - c[0]);
      if (e && e.shiftKey) da = Math.round(da / (Math.PI / 12)) * (Math.PI / 12); // Shift: 15° adım
      if (o.t === 'ref') o.rot = Math.round(((o0.rot || 0) + da * 180 / Math.PI) * 10) / 10;
      else { o.pts = rotPts(o0.pts, c, da); if (o0.holes) o.holes = o0.holes.map((hh) => rotPts(hh, c, da)); }
    } else if (h.kind === 'w') {
      o.width = Math.round(Math.max(2, Math.min(60, 2 * G.segNear(p, o0.pts[0], o0.pts[1]).d)) * 10) / 10;
    } else if (h.kind === 'sp') {
      const a = o0.pts[0], b = o0.pts[1], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      o.spacing = Math.round(Math.max(2, Math.min(40, ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / L)) * 10) / 10;
    } else if (h.kind === 'refScale') {
      const c = o0.pts[0], d0 = Math.hypot(p0[0] - c[0], p0[1] - c[1]), d1 = Math.hypot(p[0] - c[0], p[1] - c[1]), f = Math.max(0.05, d1 / Math.max(1e-6, d0));
      o.w = Math.max(5, o0.w * f); o.h = Math.max(5, o0.h * f);
    } else if (h.kind === 'height') {
      // 3B: yükseklik tutamacı; p[2] = istenen yükseklik (m)
      const f = Math.round((p[2] - (o0.gh || 4.5)) / (o0.fh || 3.1)) + 1;
      if (o.t === 'bld') o.floors = Math.max(1, Math.min(80, f));
      else if (o.t === 'tree' || o.t === 'treeline') o.h = Math.max(2, Math.min(40, Math.round(p[2] * 2) / 2));
    } else if (h.kind === 'sc') {
      // ölçekleme: karşı köşe / kenar sabit; Shift ya da daire / kare biçimde oran korunur
      const F = G.frame(o0.pts, h.ang), pl = F.toL(p), a = h.a, c = h.c;
      let sx = h.mx ? (pl[0] - a[0]) / ((c[0] - a[0]) || 1e-9) : 1, sy = h.my ? (pl[1] - a[1]) / ((c[1] - a[1]) || 1e-9) : 1;
      const keep = (e && e.shiftKey) || ['silindir', 'kare', 'altigen'].indexOf(o0.shape) >= 0;
      if (keep && h.mx && h.my) { const s = (sx + sy) / 2; sx = s; sy = s; } else if (keep) { if (h.mx) sy = sx; else sx = sy; }
      sx = Math.max(0.02, sx); sy = Math.max(0.02, sy);
      const tr = (pts) => pts.map((q) => { const l = F.toL(q); return F.toW([a[0] + (l[0] - a[0]) * sx, a[1] + (l[1] - a[1]) * sy]); });
      o.pts = tr(o0.pts); if (o0.holes) o.holes = o0.holes.map(tr);
      if (o.t === 'ref') { o.w = o0.w * sx; o.h = o0.h * sy; }
    } else if (h.kind === 'move') { const dx = p[0] - p0[0], dy = p[1] - p0[1]; o.pts = G.move(o0.pts, dx, dy); if (o0.holes) o.holes = o0.holes.map((hh) => G.move(hh, dx, dy)); }
    if (o.pts && isPoly(o)) o.pts = G.round(o.pts);
    return o;
  }
  // sürüklerken canlı ölçü yazısı
  function handleHint(o, h) {
    if (h.kind === 'rot') { const c = rotCenter(o); return { p: c, t: o.t === 'ref' ? nf(o.rot || 0, 1) + '°' : 'döndür' }; }
    if (h.kind === 'w') return { p: o.pts[0], t: 'genişlik ' + nf(o.width, 1) + ' m' };
    if (h.kind === 'sc') { const F = G.frame(o.pts, h.ang), b = F.bb; return { p: G.centroid(o.pts.length > 2 ? o.pts : o.pts.concat([o.pts[0]])), t: nf(b.x1 - b.x0, 1) + ' × ' + nf(b.y1 - b.y0, 1) + ' m' + (isPoly(o) ? ' · ' + nf(G.area(o.pts)) + ' m²' : '') }; }
    if (h.kind === 'sp') return { p: o.pts[0], t: 'aralık ' + nf(o.spacing, 1) + ' m · ' + D.treeLine(o.pts, o.spacing).length + ' ağaç' };
    if (h.kind === 'height') return { p: o.pts[0], t: o.t === 'bld' ? o.floors + ' kat · ' + nf(D.heightOf(o), 1) + ' m' : nf(o.h, 1) + ' m' };
    if (isPoly(o)) return { p: G.centroid(o.pts), t: nf(G.area(o.pts)) + ' m²' };
    return { p: o.pts[0], t: nf(G.len(o.pts), 1) + ' m' };
  }
  /* ölçüyle boyutlandırma: nesnenin kendi yönündeki uzunluk (L), derinlik (D) ve açı */
  ctl.kentDims = function (id, q) {
    const o = objs().find((x) => x.id === id); if (!o || o.lock || !o.pts || o.pts.length < 2) return;
    const F = G.frame(o.pts), b = F.bb, L = b.x1 - b.x0, Dp = b.y1 - b.y0, cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
    let sx = q.L != null && L > 1e-6 ? q.L / L : 1, sy = q.D != null && Dp > 1e-6 ? q.D / Dp : 1;
    if (q.keep) { if (q.L != null) sy = sx; else if (q.D != null) sx = sy; }
    let pts = o.pts.map((p) => { const l = F.toL(p); return F.toW([cx + (l[0] - cx) * sx, cy + (l[1] - cy) * sy]); });
    let holes = o.holes ? o.holes.map((hh) => hh.map((p) => { const l = F.toL(p); return F.toW([cx + (l[0] - cx) * sx, cy + (l[1] - cy) * sy]); })) : undefined;
    if (q.ang != null) { const c = rotCenter(Object.assign({}, o, { pts: pts })), da = (q.ang * Math.PI / 180) - F.ang; pts = rotPts(pts, c, da); if (holes) holes = holes.map((hh) => rotPts(hh, c, da)); }
    kd({ op: 'upd', ids: [id], patch: { pts: G.round(pts), holes: holes } });
  };
  kent.dsnDims = function (o) { const F = G.frame(o.pts), b = F.bb; return { L: b.x1 - b.x0, D: b.y1 - b.y0, ang: ((F.ang * 180 / Math.PI) % 180 + 180) % 180 }; };
  kent.dsnHandles = { handlesOf: handlesOf, applyHandle: applyHandle, rotCenter: rotCenter, isPoly: isPoly, hint: handleHint };
  function hitHandle(p, o) {
    const tol = (rt.ed.touchPt || rt.ed.lastTouch ? 20 : 12) / rt.dz.k;
    if (!o) return null;
    let best = null;
    handlesOf(o, 1 / rt.dz.k, '2d').forEach((h) => { const d = Math.hypot(h.p[0] - p[0], h.p[1] - p[1]); if (d <= tol && (!best || d < best.d)) best = Object.assign({ d: d }, h); });
    if (best) return best;
    // kenar çizgisinin kendisi: paralel öteleme
    if (!o.lock && isPoly(o) && G.bbox(o.pts).x1 - G.bbox(o.pts).x0 > 44 / rt.dz.k) for (let i = 0; i < o.pts.length; i++) { const a = o.pts[i], b = o.pts[(i + 1) % o.pts.length]; if (G.segNear(p, a, b).d <= 7 / rt.dz.k) return { kind: 'edge', i: i, p: p }; }
    return null;
  }
  // bağlam binası vurma (tasarım metresinde)
  function hitCtx(p) {
    if (!rt.data) return -1;
    const o = off(), q = [p[0] + o[0], p[1] + o[1]], B = rt.data.buildings;
    for (let i = B.length - 1; i >= 0; i--) { const r = B[i].mp && B[i].mp[0] && B[i].mp[0][0]; if (r && G.inside(q, r)) return i; }
    return -1;
  }
  kent.dsnCtxRing = function (i) { const b = rt.data && rt.data.buildings[i]; const r = b && b.mp && b.mp[0] && b.mp[0][0]; return r ? r.map(ctxToD) : null; };

  /* ---------------- yapışma ---------------- */
  function snapCands(excludeId) {
    const out = [];
    const ex = Array.isArray(excludeId) ? excludeId : [excludeId];
    objs().forEach((o) => { if (ex.indexOf(o.id) < 0 && !o.hide && o.pts && o.t !== 'ref') out.push({ pts: o.pts, closed: o.t !== 'road' && o.t !== 'treeline' && o.t !== 'tree' }); });
    if (rt.data) {
      const R = vpRect(), a = toD(0, 0, R), b = toD(R.width, R.height, R), o = off();
      const x0 = Math.min(a[0], b[0]) + o[0], x1 = Math.max(a[0], b[0]) + o[0], y0 = Math.min(a[1], b[1]) + o[1], y1 = Math.max(a[1], b[1]) + o[1];
      for (const B of rt.data.buildings) {
        const r = B.mp && B.mp[0] && B.mp[0][0];
        if (!r || r.length < 3) continue;
        const q = r[0];
        if (q[0] < x0 - 80 || q[0] > x1 + 80 || q[1] < y0 - 80 || q[1] > y1 + 80) continue;
        out.push({ pts: r.map(ctxToD), closed: true });
        if (out.length > 4000) break;
      }
    }
    return out;
  }
  function snapPt(p, e, prev, excludeId) {
    rt.ed.snap = null;
    let q = p;
    if (e && e.shiftKey && prev) { // 15° açı adımı
      const dx = p[0] - prev[0], dy = p[1] - prev[1], L = Math.hypot(dx, dy), a = Math.round(Math.atan2(dy, dx) / (Math.PI / 12)) * (Math.PI / 12);
      return [prev[0] + L * Math.cos(a), prev[1] + L * Math.sin(a)];
    }
    if (K().snap && !(e && e.altKey)) {
      const s = D.snap(p, snapCands(excludeId), K().snapPx / rt.dz.k);
      if (s) { rt.ed.snap = s; q = s.q.slice(); }
    }
    return q;
  }

  /* hizalama: taşınan nesnelerin ortak kutusunun x0 / xc / x1 ve y0 / yc / y1 değerleri, diğer (görünür, tasarım)
     nesnelerin kutularındakilere tolerans içindeyse eşitlenir; her eksende en yakın tek hiza. Dönen çizgiler kılavuzdur. */
  function alignGuides(dg, dx, dy, tol) {
    const pts = dg.o0.filter((o) => o.pts).flatMap((o) => o.pts);
    if (!pts.length) return { dx: 0, dy: 0, lines: null };
    const b = G.bbox(pts), X = [b.x0 + dx, (b.x0 + b.x1) / 2 + dx, b.x1 + dx], Y = [b.y0 + dy, (b.y0 + b.y1) / 2 + dy, b.y1 + dy];
    let bx = null, by = null;
    objs().forEach((o) => {
      if (o.hide || !o.pts || o.pts.length < 2 || o.t === 'ref' || dg.ids.indexOf(o.id) >= 0) return;
      const c = G.bbox(o.pts), cx = [c.x0, (c.x0 + c.x1) / 2, c.x1], cy = [c.y0, (c.y0 + c.y1) / 2, c.y1];
      X.forEach((x) => cx.forEach((t) => { const d = t - x; if (Math.abs(d) <= tol && (!bx || Math.abs(d) < Math.abs(bx.d))) bx = { d: d, at: t, c: c }; }));
      Y.forEach((y) => cy.forEach((t) => { const d = t - y; if (Math.abs(d) <= tol && (!by || Math.abs(d) < Math.abs(by.d))) by = { d: d, at: t, c: c }; }));
    });
    const lines = [];
    const ny0 = b.y0 + dy + (by ? by.d : 0), ny1 = b.y1 + dy + (by ? by.d : 0), nx0 = b.x0 + dx + (bx ? bx.d : 0), nx1 = b.x1 + dx + (bx ? bx.d : 0);
    if (bx) lines.push([[bx.at, Math.min(ny0, bx.c.y0) - 4], [bx.at, Math.max(ny1, bx.c.y1) + 4]]);
    if (by) lines.push([[Math.min(nx0, by.c.x0) - 4, by.at], [Math.max(nx1, by.c.x1) + 4, by.at]]);
    return { dx: bx ? bx.d : 0, dy: by ? by.d : 0, lines: lines.length ? lines : null };
  }

  /* ---------------- işaretçi ---------------- */
  function ev(e) { const r = vpRect(); return { s: [e.clientX - r.left, e.clientY - r.top], R: r }; }
  function selSet(ids) { setK({ sel: ids }); }
  /* dokunmatik: iki parmak kaydırır ve yakınlaştırır. İkinci parmak gelince birinci parmağın başlattığı işlem
     (sürükleme, kutu seçimi) bırakılır; taslağa az önce eklenen nokta geri alınır. */
  const touches = new Map();
  function pinchStart() {
    const t = Array.from(touches.values()), z = rt.dz;
    rt.ed.pinch = { d0: Math.hypot(t[0][0] - t[1][0], t[0][1] - t[1][1]) || 1, c0: [(t[0][0] + t[1][0]) / 2, (t[0][1] + t[1][1]) / 2], z0: { k: z.k, x: z.x, y: z.y } };
    if (rt.ed.drag && rt.ed.drag.kind === 'draw' && rt.ed.draft && rt.ed.draft.pts.length === 1) rt.ed.draft = null;
    else if (rt.ed.touchPt && rt.ed.draft && rt.ed.draft.pts.length > 1) rt.ed.draft.pts.pop();
    rt.ed.drag = null; rt.ed.live = null; rt.ed.box = null; rt.ed.touchPt = false;
    schedule();
  }
  function pinchMove() {
    const pz = rt.ed.pinch, t = Array.from(touches.values()); if (!pz || t.length < 2) return;
    const R = vpRect(), d = Math.hypot(t[0][0] - t[1][0], t[0][1] - t[1][1]), c = [(t[0][0] + t[1][0]) / 2, (t[0][1] + t[1][1]) / 2];
    const z = rt.dz, nk = Math.min(60, Math.max(0.02, pz.z0.k * d / pz.d0));
    // başlangıçta iki parmağın ortasındaki nokta, şimdi parmakların ortasında kalır
    const mx0 = pz.c0[0] - R.width / 2, my0 = pz.c0[1] - R.height / 2, mx = c[0] - R.width / 2, my = c[1] - R.height / 2;
    z.x = mx - (mx0 - pz.z0.x) * nk / pz.z0.k; z.y = my - (my0 - pz.z0.y) * nk / pz.z0.k; z.k = nk; z.touched = true;
    schedule();
  }
  function down(e) {
    if (!rt.dsnEl) return;
    if (e.pointerType === 'touch') { const r0 = vpRect(); touches.set(e.pointerId, [e.clientX - r0.left, e.clientY - r0.top]); if (touches.size === 2) { pinchStart(); return; } if (touches.size > 2) return; }
    const { s, R } = ev(e), p = toD(s[0], s[1], R), k = K();
    rt.ed.lastTouch = e.pointerType === 'touch';
    rt.dsnEl.focus({ preventScroll: true });
    try { rt.dsnEl.setPointerCapture(e.pointerId); } catch (err) { /* yok */ }
    // kaydır: orta tuş, sağ tuş, boşluk + sürükle ya da kaydır aracı
    if (e.button === 1 || e.button === 2 || rt.ed.space || k.dtool === 'pan') { rt.ed.drag = { kind: 'pan', s0: s, z0: { x: rt.dz.x, y: rt.dz.y } }; schedule(); return; }
    if (e.button !== 0) return;
    const T = TOOLS[k.dtool];
    if (T) {
      ensureOrigin();
      if (T.kind === 'point') { const q = snapPt(p, e); add(make(k.dtool, [q])); return; }
      const dr = rt.ed.draft;
      const prev = dr && dr.pts.length ? dr.pts[dr.pts.length - 1] : null;
      const q = snapPt(p, e, prev);
      if (!dr) { if (T.measure) rt.ed.measure = null; rt.ed.draft = { t: k.dtool, pts: [q], s0: s, rect: T.kind === 'poly', shape: k.dtool === 'bld' && k.bshape && k.bshape !== 'serbest' ? k.bshape : null }; rt.ed.drag = { kind: 'draw', s0: s }; rt.ed.touchPt = e.pointerType === 'touch'; schedule(); return; }
      rt.ed.touchPt = e.pointerType === 'touch';
      // ilk köşeye tıklama kapatır (ölçümde alan ölçülür)
      if ((T.kind === 'poly' || T.measure) && dr.pts.length >= 3) { const f = toS(dr.pts[0], R); if (Math.hypot(f[0] - s[0], f[1] - s[1]) <= 10) { if (T.measure) dr.closed = true; finish(); return; } }
      dr.pts.push(q); dr.rect = false; schedule();
      return;
    }
    // seç aracı
    const list = liveObjs(), cur1 = k.sel.length === 1 ? list.find((o) => o.id === k.sel[0]) : null;
    const hd = cur1 ? hitHandle(p, cur1) : null;
    if (hd) {
      if (hd.kind === 'fUp' || hd.kind === 'fDn') { kd({ op: 'upd', ids: [cur1.id], patch: { floors: Math.max(1, Math.min(80, cur1.floors + (hd.kind === 'fUp' ? 1 : -1))) } }); return; }
      const o = JSON.parse(JSON.stringify(cur1));
      if (hd.kind === 'mid') { o.pts.splice(hd.i + 1, 0, p.slice()); hd.kind = 'vtx'; hd.i = hd.i + 1; }
      rt.ed.drag = { kind: 'h', h: hd, id: o.id, o0: o, s0: s, p0: p, moved: false };
      rt.ed.live = {}; rt.ed.live[o.id] = o;
      rt.dsnEl.dataset.h = hd.kind;
      schedule();
      return;
    }
    const o = hitObj(p, list);
    if (o) {
      let ids = k.sel.slice();
      if (e.shiftKey) ids = ids.indexOf(o.id) >= 0 ? ids.filter((x) => x !== o.id) : ids.concat([o.id]);
      else if (ids.indexOf(o.id) < 0) ids = [o.id];
      if (ids.join() !== k.sel.join()) selSet(ids);
      if (ids.indexOf(o.id) >= 0) {
        const movable = list.filter((x) => ids.indexOf(x.id) >= 0 && !x.lock);
        if (movable.length) rt.ed.drag = { kind: 'move', ids: movable.map((x) => x.id), o0: movable.map((x) => JSON.parse(JSON.stringify(x))), s0: s, p0: p, moved: false };
      }
      if (k.tab !== 'tasarim') setK({ tab: 'tasarim' });
      schedule();
      return;
    }
    // bağlam binası
    const ci = hitCtx(p);
    if (ci >= 0 && !e.shiftKey) { selSet(['ctx:' + ci]); if (k.tab !== 'tasarim') setK({ tab: 'tasarim' }); rt.ed.drag = { kind: 'box', s0: s, add: false, tiny: true }; return; }
    // boşluk: kutu seçimi
    rt.ed.drag = { kind: 'box', s0: s, add: e.shiftKey };
    if (!e.shiftKey && k.sel.length) selSet([]);
  }
  function move(e) {
    if (e.pointerType === 'touch' && touches.has(e.pointerId)) { const r0 = vpRect(); touches.set(e.pointerId, [e.clientX - r0.left, e.clientY - r0.top]); if (rt.ed.pinch) { pinchMove(); return; } }
    const { s, R } = ev(e), p = toD(s[0], s[1], R), k = K(), dg = rt.ed.drag;
    if (dg && dg.kind === 'pan') { rt.dz.x = dg.z0.x + s[0] - dg.s0[0]; rt.dz.y = dg.z0.y + s[1] - dg.s0[1]; rt.dz.touched = true; schedule(); return; }
    const T = TOOLS[k.dtool];
    if (T) {
      const dr = rt.ed.draft;
      // dikdörtgen: ilk basışta sürükleme
      if (dg && dg.kind === 'draw' && dr && dr.shape && Math.hypot(s[0] - dg.s0[0], s[1] - dg.s0[1]) > 6) {
        // hazır biçim: sürüklenen kutuya sığdırılır; Shift en-boy oranını korur (kare, daire)
        const a = dr.a || dr.pts[0], b = snapPt(p, null);
        let w = Math.abs(b[0] - a[0]), hh = Math.abs(b[1] - a[1]);
        if (e.shiftKey) { const m = Math.max(w, hh); w = m; hh = m; }
        const c = [a[0] + Math.sign(b[0] - a[0] || 1) * w / 2, a[1] + Math.sign(b[1] - a[1] || 1) * hh / 2], sh = D.shapeAt(dr.shape, c, Math.max(3, w), Math.max(3, hh), 0);
        rt.ed.cursor = null;
        rt.ed.draft = { t: dr.t, pts: sh.pts, holes: sh.holes, a: a, shape: dr.shape, rect: true, dragging: true, closed: true };
        schedule(); return;
      }
      if (dg && dg.kind === 'draw' && dr && dr.rect && Math.hypot(s[0] - dg.s0[0], s[1] - dg.s0[1]) > 6 && T.kind === 'poly') {
        const a = dr.pts[0], b = snapPt(p, null);
        rt.ed.rectPts = [[a[0], a[1]], [b[0], a[1]], [b[0], b[1]], [a[0], b[1]]];
        rt.ed.cursor = null;
        rt.ed.draft = { t: dr.t, pts: rt.ed.rectPts.slice(0, 4), rect: true, dragging: true };
        schedule(); return;
      }
      const prev = dr && dr.pts.length ? dr.pts[dr.pts.length - 1] : null;
      rt.ed.cursor = snapPt(p, e, prev);
      schedule(); return;
    }
    rt.ed.cursor = p;
    if (!dg) { if (k.coords) schedule(); return; }
    if (dg.kind === 'box') { if (Math.hypot(s[0] - dg.s0[0], s[1] - dg.s0[1]) > 4) { rt.ed.box = { a: dg.s0, b: s }; schedule(); } return; }
    if (!dg.moved && Math.hypot(s[0] - dg.s0[0], s[1] - dg.s0[1]) < 3) return;
    dg.moved = true;
    if (dg.kind === 'move') {
      // mıknatıs: taşınan nesnelerin tüm köşe ve kenarları diğer nesnelere yapışır (J basılıyken üç kat güçlü; Alt kapatır)
      let dx = p[0] - dg.p0[0], dy = p[1] - dg.p0[1];
      rt.ed.snap = null;
      if (K().snap && !e.altKey && !e.shiftKey) {
        const mv = dg.o0.filter((o) => o.pts && o.t !== 'ref').map((o) => ({ pts: G.move(o.pts, dx, dy), closed: isPoly(o) }));
        const cands = snapCands(dg.ids);
        const mg = mv.length && mv.reduce((n, m) => n + m.pts.length, 0) <= 400 ? D.magnet(mv, cands, K().snapPx / rt.dz.k * (rt.ed.weld ? 3 : 1)) : null;
        if (mg) { dx += mg.dx; dy += mg.dy; rt.ed.snap = { q: mg.q, kind: mg.kind === 'v' ? 'v' : 'e' }; }
        // temas yoksa hizalama kılavuzları: taşınanların kutusunun kenar ve ortası, diğer tasarım nesnelerininkine hizalanır
        else {
          const al = alignGuides(dg, dx, dy, K().snapPx / rt.dz.k);
          dx += al.dx; dy += al.dy; rt.ed.guides = al.lines;
        }
      }
      if (!K().snap || e.altKey || e.shiftKey || rt.ed.snap) rt.ed.guides = null;
      rt.ed.live = {};
      dg.o0.forEach((o) => { const n = Object.assign({}, o, { pts: G.move(o.pts, dx, dy) }); if (o.holes) n.holes = o.holes.map((hh) => G.move(hh, dx, dy)); rt.ed.live[o.id] = n; });
    } else if (dg.kind === 'h') {
      let q = p;
      if (dg.h.kind === 'vtx') { const n = dg.o0.pts.length; q = snapPt(p, e, dg.o0.pts[(dg.h.i + n - 1) % n], dg.o0.id); }
      const o = applyHandle(dg.o0, dg.h, dg.p0, q, e);
      rt.ed.live = {}; rt.ed.live[o.id] = o;
      rt.ed.hint = handleHint(o, dg.h);
    }
    schedule();
  }
  function up(e) {
    if (e.pointerType === 'touch') { touches.delete(e.pointerId); if (rt.ed.pinch) { if (touches.size < 2) rt.ed.pinch = null; saveView(); return; } }
    const dg = rt.ed.drag, k = K();
    rt.ed.drag = null;
    try { rt.dsnEl.releasePointerCapture(e.pointerId); } catch (err) { /* yok */ }
    if (!dg) return;
    if (dg.kind === 'pan') { schedule(); saveView(); return; }
    if (dg.kind === 'draw') {
      const dr = rt.ed.draft;
      if (dr && dr.shape) { // hazır biçim: sürüklenmişse kutuya, tıklanmışsa varsayılan ölçüde
        rt.ed.draft = null; rt.ed.rectPts = null;
        const sh = dr.dragging ? { pts: dr.pts, holes: dr.holes } : D.shapeAt(dr.shape, dr.pts[0], 0, 0, 0);
        if (sh && G.area(sh.pts) > 4) { const o = make('bld', sh.pts); if (sh.holes) o.holes = sh.holes; o.shape = dr.shape; add(o); }
        schedule();
        return;
      }
      if (dr && dr.rect && dr.dragging) { // sürüklenen dikdörtgen
        const pts = rt.ed.rectPts;
        rt.ed.draft = null; rt.ed.rectPts = null;
        if (pts && G.area(pts) > 4) add(make(dr.t, pts));
        schedule();
      }
      return;
    }
    if (dg.kind === 'box') {
      const bx = rt.ed.box;
      rt.ed.box = null;
      if (bx) {
        const R = vpRect(), a = toD(bx.a[0], bx.a[1], R), b = toD(bx.b[0], bx.b[1], R), touch = bx.b[0] < bx.a[0];
        const x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), y0 = Math.min(a[1], b[1]), y1 = Math.max(a[1], b[1]);
        const inb = (q) => q[0] >= x0 && q[0] <= x1 && q[1] >= y0 && q[1] <= y1;
        const ids = objs().filter((o) => !o.hide && o.pts && o.pts.length && (touch ? o.pts.some(inb) : o.pts.every(inb))).map((o) => o.id);
        selSet(dg.add ? Array.from(new Set(k.sel.concat(ids))) : ids);
      }
      schedule();
      return;
    }
    const live = rt.ed.live;
    rt.ed.live = null; rt.ed.snap = null; rt.ed.guides = null;
    if (!dg.moved || !live) { schedule(); return; }
    // tek eylemle kaydet
    const ids = Object.keys(live);
    rt.ed.hint = null; if (rt.dsnEl) delete rt.dsnEl.dataset.h;
    kd({ op: 'upd', ids: ids, patch: (x) => { const L = live[x.id], q = { pts: L.pts, holes: L.holes }; ['w', 'h', 'rot', 'width', 'spacing', 'floors'].forEach((k2) => { if (L[k2] !== undefined && L[k2] !== x[k2]) q[k2] = L[k2]; }); return q; } });
    if (rt.ed.weld && dg.kind === 'move') ctl.kentWeld(ids);
    if (dg.kind === 'h' && live[dg.id] && live[dg.id].t === 'zone' && objs().some((x) => x.zone === dg.id) && dg.h.kind !== 'move') ctl.kentGen(dg.id, true);
    // taşınan / değişen üretim zonunun binaları: zon taşındıysa binalar da taşınır
    if (dg.kind === 'move') {
      const zs = dg.o0.filter((o) => o.t === 'zone');
      if (zs.length) {
        const dx = live[zs[0].id].pts[0][0] - zs[0].pts[0][0], dy = live[zs[0].id].pts[0][1] - zs[0].pts[0][1];
        const zids = zs.map((z) => z.id);
        const gen = objs().filter((o) => o.zone && zids.indexOf(o.zone) >= 0 && ids.indexOf(o.id) < 0).map((o) => o.id);
        if (gen.length) kd({ op: 'upd', ids: gen, patch: (x) => ({ pts: G.move(x.pts, dx, dy), holes: x.holes ? x.holes.map((hh) => G.move(hh, dx, dy)) : undefined }) });
      }
    }
    schedule();
  }
  function dbl(e) {
    const { s, R } = ev(e), p = toD(s[0], s[1], R), k = K();
    if (rt.ed.draft) { finish(); return; }
    if (k.dtool !== 'select' || k.sel.length !== 1) return;
    const o = objs().find((x) => x.id === k.sel[0]);
    const hd = o && hitHandle(p, o);
    if (hd && hd.kind === 'vtx') {
      const min = o.t === 'road' || o.t === 'treeline' ? 2 : 3;
      if (o.pts.length > min) kd({ op: 'upd', ids: [o.id], patch: { pts: o.pts.filter((_, i) => i !== hd.i) } });
    }
  }
  /* görünüm kaydı (kişisel kolaylık): tasarım başlangıcı aynıysa sayfa yenilenince aynı yerde açılır */
  const VIEW_KEY = 'archtools.kent.view';
  let saveT = null;
  function saveView() {
    clearTimeout(saveT);
    saveT = setTimeout(function () { try { const o = geoOrigin(); if (o) window.localStorage.setItem(VIEW_KEY, JSON.stringify({ lat: o.lat, lon: o.lon, k: rt.dz.k, x: rt.dz.x, y: rt.dz.y })); } catch (err) { /* depolama yok */ } }, 400);
  }
  function loadView() {
    try {
      // tasarım boşken başlangıç noktası kayda girmez: o zaman haritanın konumu (ui.kent lat / lon) karşılaştırılır
      const v = JSON.parse(window.localStorage.getItem(VIEW_KEY) || 'null'), o = geoOrigin();
      if (!v || !o || Math.abs(v.lat - o.lat) > 1e-7 || Math.abs(v.lon - o.lon) > 1e-7 || !(v.k > 0)) return false;
      Object.assign(rt.dz, { k: v.k, x: v.x, y: v.y, touched: true });
      return true;
    } catch (err) { return false; }
  }
  function wheel(e) {
    e.preventDefault();
    const { s, R } = ev(e), z = rt.dz;
    const nk = Math.min(60, Math.max(0.02, z.k * Math.exp(-e.deltaY * 0.0015)));
    const mx = s[0] - R.width / 2, my = s[1] - R.height / 2;
    z.x = mx - (mx - z.x) * nk / z.k; z.y = my - (my - z.y) * nk / z.k; z.k = nk; z.touched = true;
    schedule(); saveView();
  }

  /* ---------------- taslağı bitir ---------------- */
  function finish() {
    const dr = rt.ed.draft;
    rt.ed.draft = null; rt.ed.cursor = null; rt.ed.snap = null;
    if (!dr) return;
    const T = TOOLS[dr.t];
    // art arda aynı nokta (çift tıklamanın ilk tıklaması) atılır
    const pts = dr.pts.filter((q, i) => i === 0 || Math.hypot(q[0] - dr.pts[i - 1][0], q[1] - dr.pts[i - 1][1]) > 0.05);
    if (T.measure) { rt.ed.measure = pts.length >= 2 ? { pts: pts, closed: !!dr.closed } : null; schedule(); return; }
    if (T.kind === 'poly') {
      if (pts.length < 3 || G.area(pts) < 4) { ctl.toast('Alan için en az üç köşe gerekir.'); schedule(); return; }
      if (G.selfX(pts)) { ctl.toast('Kenarları kesişen biçim çizilemez.', 'error'); schedule(); return; }
    } else if (pts.length < 2) { schedule(); return; }
    add(make(dr.t, pts));
  }
  function add(o) {
    if (o.t === 'site' && objs().some((x) => x.t === 'site')) {
      // tek proje sınırı: eskisinin yerine geçer
      const old = objs().find((x) => x.t === 'site');
      kd({ op: 'upd', ids: [old.id], patch: { pts: o.pts } });
      selSet([old.id]);
    } else {
      kd({ op: 'add', objs: [o] });
      selSet([o.id]);
    }
    if (o.t !== 'tree') setK({ dtool: 'select', tab: 'tasarim' });
    schedule();
  }
  ctl.kentDsnAdd = function (o) { ensureOrigin(); add(o); };
  ctl.kentEnsureOrigin = ensureOrigin;
  // 3B düzenleyici (79-ctl-kent-3d.js) aynı taslak, yapışma ve vurma işlevlerini kullanır
  kent.dsnApi = { finish: function () { finish(); }, snapCands: snapCands, hitCtx: hitCtx, liveObjs: liveObjs, schedule: schedule, kd: kd, make: make, add: function (o) { ensureOrigin(); add(o); } };

  /* ---------------- araç ve klavye ---------------- */
  ctl.kentTool = function (t) {
    rt.ed.draft = null; rt.ed.cursor = null; rt.ed.snap = null;
    setK({ dtool: t, sel: t === 'select' ? K().sel : [] });
    if (t !== 'select' && t !== 'pan' && TOOLS[t]) setK({ tab: 'tasarim' });
    schedule();
  };
  function typing(e) { const tg = (e.target && e.target.tagName) || ''; return tg === 'INPUT' || tg === 'TEXTAREA' || tg === 'SELECT' || (e.target && e.target.isContentEditable); }
  document.addEventListener('keydown', function (e) {
    const s0 = st();
    if (s0.ui.module !== 'kent' || (K().view !== 'tasarim' && K().view !== 'model') || typing(e)) return;
    const k = K(), mod = e.ctrlKey || e.metaKey, key = e.key;
    if (key === ' ' && K().view === 'tasarim') { rt.ed.space = true; e.preventDefault(); return; }
    // J: sürüklerken güçlü mıknatıs; değilken seçili nesnelerin yakın köşelerini komşularına kaynak et
    if (key.toLowerCase() === 'j' && !mod) { if (rt.ed.drag) { rt.ed.weld = true; return; } if (!e.repeat && k.sel.length) { ctl.kentWeld(); return; } }
    if (rt.ed.draft) {
      if (key === 'Enter') { e.preventDefault(); finish(); if (ctl.kent3dDraft) ctl.kent3dDraft(); return; }
      if (key === 'Escape') { e.preventDefault(); rt.ed.draft = null; schedule(); if (ctl.kent3dDraft) ctl.kent3dDraft(); return; }
      if (key === 'Backspace') { e.preventDefault(); rt.ed.draft.pts.pop(); if (!rt.ed.draft.pts.length) rt.ed.draft = null; schedule(); if (ctl.kent3dDraft) ctl.kent3dDraft(); return; }
    }
    if (key === 'Escape' && rt.ed.measure) { rt.ed.measure = null; schedule(); return; }
    if (key === 'Escape') { if (k.dtool !== 'select') ctl.kentTool('select'); else if (k.sel.length) selSet([]); else if (k.keys) setK({ keys: false }); return; }
    if ((key === 'Delete' || key === 'Backspace') && k.sel.length) { e.preventDefault(); ctl.kentDel(); return; }
    if (mod && key.toLowerCase() === 'd') { e.preventDefault(); ctl.kentDup(); return; }
    if (mod && key.toLowerCase() === 'a') { e.preventDefault(); selSet(objs().filter((o) => !o.hide).map((o) => o.id)); return; }
    if (mod && key.toLowerCase() === 'l') { e.preventDefault(); ctl.kentLockSel(); return; }
    if (mod) return;
    if (key.indexOf('Arrow') === 0 && k.sel.length) {
      e.preventDefault();
      const st2 = e.shiftKey ? 10 : 1, dx = key === 'ArrowLeft' ? -st2 : key === 'ArrowRight' ? st2 : 0, dy = key === 'ArrowDown' ? -st2 : key === 'ArrowUp' ? st2 : 0;
      const ids = objs().filter((o) => k.sel.indexOf(o.id) >= 0 && !o.lock).map((o) => o.id);
      if (ids.length) kd({ op: 'upd', ids: ids, patch: (x) => ({ pts: G.move(x.pts, dx, dy), holes: x.holes ? x.holes.map((hh) => G.move(hh, dx, dy)) : undefined }) });
      return;
    }
    const lk = key.toLowerCase();
    if (lk === 'v') { ctl.kentTool('select'); return; }
    if (lk === 'h' && e.shiftKey === false && k.sel.length) { ctl.kentHideSel(); return; }
    if (lk === 'f') { if (K().view === 'model') { if (ctl.kent3dFit) ctl.kent3dFit(); } else fit(k.sel.length ? 'sel' : 'obj'); return; }
    if (key === '?') { setK({ keys: !k.keys }); return; }
    const t = Object.keys(TOOLS).find((x) => TOOLS[x].key.toLowerCase() === lk);
    if (t) ctl.kentTool(t);
  });
  document.addEventListener('keyup', function (e) { if (e.key === ' ') rt.ed.space = false; if (e.key.toLowerCase() === 'j') rt.ed.weld = false; });
  /* köşe kaynağı: seçili nesnelerin her köşesi, tolerans içindeki en yakın komşu köşeye (yoksa komşu kenara) taşınır.
     Böylece iki birim arasında boşluk ya da bindirme kalmadan kenarlar teğet olur. Tek geri alma adımı. */
  ctl.kentWeld = function (ids0, tolM) {
    const ids = (ids0 || K().sel).filter((x) => x.indexOf('ctx:') !== 0);
    const mine = objs().filter((o) => ids.indexOf(o.id) >= 0 && !o.lock && o.pts && o.t !== 'ref' && o.t !== 'tree');
    if (!mine.length) return 0;
    const tol = tolM || Math.max(1.5, 16 / rt.dz.k);
    const others = snapCands(mine.map((o) => o.id));
    let moved = 0;
    const patches = {};
    mine.forEach((o) => {
      const pts = o.pts.map((v) => {
        let best = null;
        others.forEach((c) => {
          c.pts.forEach((u) => { const d = Math.hypot(u[0] - v[0], u[1] - v[1]); if (d <= tol && (!best || best.e || d < best.d)) best = { d: d, q: u, e: false }; });
          const n = c.closed ? c.pts.length : c.pts.length - 1;
          for (let i = 0; i < n; i++) { const sN = G.segNear(v, c.pts[i], c.pts[(i + 1) % c.pts.length]); if (sN.d <= tol * 0.8 && (!best || (best.e && sN.d < best.d))) best = { d: sN.d, q: sN.q, e: true }; }
        });
        if (best && best.d > 1e-6) { moved++; return [Math.round(best.q[0] * 1000) / 1000, Math.round(best.q[1] * 1000) / 1000]; }
        return v;
      });
      // art arda çakışan köşeler tekleşir; biçim bozulursa (kendini kesen, çok küçük) o nesne değişmez
      const cl = pts.filter((q, i) => { const r = pts[(i + pts.length - 1) % pts.length]; return i === 0 && !isPoly(o) ? true : Math.hypot(q[0] - r[0], q[1] - r[1]) > 0.01; });
      if (isPoly(o) && (cl.length < 3 || G.selfX(cl) || G.area(cl) < 1)) return;
      patches[o.id] = cl;
    });
    const pid = Object.keys(patches);
    if (pid.length && moved) kd({ op: 'upd', ids: pid, patch: (x) => ({ pts: patches[x.id] }) });
    ctl.toast(moved ? moved + ' köşe komşu nesnelere birleştirildi.' : 'Yakında birleştirilecek köşe yok (tolerans ' + nf(tol, 1) + ' m).', moved ? 'success' : undefined);
    schedule();
    return moved;
  };

  /* ---------------- seçim işlemleri ---------------- */
  ctl.kentDel = function () {
    const ids = K().sel.filter((x) => x.indexOf('ctx:') !== 0);
    if (!ids.length) return;
    const locked = objs().filter((o) => ids.indexOf(o.id) >= 0 && o.lock);
    const go = ids.filter((id) => !locked.some((o) => o.id === id));
    if (!go.length) { ctl.toast('Kilitli nesneler silinemez.'); return; }
    kd({ op: 'del', ids: go });
    selSet([]);
  };
  ctl.kentDup = function () {
    const sel = K().sel, src = objs().filter((o) => sel.indexOf(o.id) >= 0);
    if (!src.length) return;
    const map = {};
    const copies = src.map((o) => { const c = JSON.parse(JSON.stringify(o)); c.id = KD.uid(o.t); map[o.id] = c.id; c.name = (o.name || NAMES[o.t]) + ' kopya'; c.pts = G.move(c.pts, 10, -10); if (c.holes) c.holes = c.holes.map((hh) => G.move(hh, 10, -10)); c.lock = false; return c; });
    copies.forEach((c) => { if (c.zone && map[c.zone]) c.zone = map[c.zone]; else if (c.zone && !map[c.zone]) delete c.zone; });
    kd({ op: 'add', objs: copies });
    selSet(copies.map((c) => c.id));
  };
  ctl.kentLockSel = function () {
    const ids = K().sel.filter((x) => x.indexOf('ctx:') !== 0);
    if (!ids.length) return;
    const all = objs().filter((o) => ids.indexOf(o.id) >= 0).every((o) => o.lock);
    kd({ op: 'upd', ids: ids, patch: { lock: !all } });
  };
  ctl.kentHideSel = function () {
    const ids = K().sel.filter((x) => x.indexOf('ctx:') !== 0);
    if (!ids.length) return;
    kd({ op: 'upd', ids: ids, patch: { hide: true } });
    selSet([]);
  };
  ctl.kentObj = function (id, patch) {
    const ids = Array.isArray(id) ? id : [id];
    kd({ op: 'upd', ids: ids, patch: patch });
    // üretim zonunun parametreleri değişti: binalar aynı düzenle (tohum) hemen yeniden üretilir
    if (patch && typeof patch === 'object' && patch.gen) ids.forEach((zid) => { const z = objs().find((o) => o.id === zid && o.t === 'zone'); if (z && objs().some((o) => o.zone === zid)) ctl.kentGen(zid, true); });
  };
  ctl.kentSel = function (ids) { selSet(ids); };
  ctl.kentToggle = function (id, key) { const o = objs().find((x) => x.id === id); if (o) kd({ op: 'upd', ids: [id], patch: { [key]: !o[key] } }); };

  /* ---------------- üretim ---------------- */
  // keep: aynı tohumla (parametre ya da biçim değişince yerleşim düzeni korunur); yoksa yeni varyasyon
  ctl.kentGen = function (zid, keep) {
    const z = objs().find((o) => o.id === zid);
    if (!z) return;
    const o = Object.assign(D.genDefaults(), z.gen || {});
    if (!o.typs || !o.typs.length) { ctl.toast('En az bir tipoloji seçin.', 'error'); return; }
    if (!keep) o.seed = (o.seed || 1) + 1;
    const r = D.generate(z.pts, o);
    const rest = objs().filter((x) => x.zone !== zid);
    const mk = (b, i) => ({ id: KD.uid('b'), t: 'bld', name: 'Bina ' + z.name.replace(/[^0-9]/g, '') + '.' + (i + 1), zone: zid, pts: b.pts, holes: b.holes, floors: b.floors, gh: o.gh, fh: o.fh, roof: 'flat', pitch: 30, func: o.func, lvl: 'basic', typ: b.typ, tp: D.typePlanDefaults() });
    kd({ op: 'set', objs: rest.map((x) => (x.id === zid ? Object.assign({}, x, { gen: Object.assign({}, x.gen, { seed: o.seed }) }) : x)).concat(r.buildings.map(mk)) });
    setK({ genMsg: { zone: zid, rep: r.report } });
    if (!r.buildings.length) ctl.toast(r.report.msg, 'error');
    else if (!keep) ctl.toast(r.buildings.length + ' bina üretildi · emsal ' + nf(r.report.far, 2) + ' · ' + r.report.floors + ' kat', 'success');
  };
  ctl.kentGenClear = function (zid) { kd({ op: 'set', objs: objs().filter((x) => x.zone !== zid) }); setK({ genMsg: null }); };
  // zonu bölgeye ayır: her blok ayrı üretim zonu olur
  ctl.kentSubdivide = function (zid) {
    const z = objs().find((o) => o.id === zid);
    if (!z) return;
    const o = Object.assign(D.genDefaults(), z.gen || {});
    const blocks = D.subdivide(z.pts, o);
    if (blocks.length < 2) { ctl.toast('Zon bu hücre ölçüsüyle bölünemedi; hücre ölçüsünü küçültün.', 'error'); return; }
    const rest = objs().filter((x) => x.id !== zid && x.zone !== zid);
    const nz = blocks.map((b, i) => ({ id: KD.uid('zone'), t: 'zone', name: z.name + '.' + (i + 1), pts: G.round(G.ccw(b)), gen: Object.assign({}, o, { divide: false }) }));
    kd({ op: 'set', objs: rest.concat(nz) });
    selSet(nz.map((x) => x.id));
    ctl.toast('Zon ' + blocks.length + ' bloğa bölündü.', 'success');
  };
  // bütün zonlarda üret
  ctl.kentGenAll = function () { objs().filter((o) => o.t === 'zone' && !o.hide).forEach((z) => ctl.kentGen(z.id)); };

  /* ---------------- bina dönüşümleri ---------------- */
  ctl.kentCtxToDesign = function (i, mode) {
    const ring = kent.dsnCtxRing(i), b = rt.data && rt.data.buildings[i];
    if (!ring) return;
    ensureOrigin();
    const pts = G.round(G.ccw(ring.slice(0, ring.length > 3 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1] ? -1 : undefined)));
    const fl = Math.max(1, Math.round(((b.height || 9) - 1.4) / 3.1));
    const o = make('bld', pts);
    Object.assign(o, { floors: fl, name: 'Mevcut bina ' + (i + 1), lvl: mode === 'context' ? 'context' : 'basic' });
    const demo = make('demo', pts.map((q) => q.slice()));
    demo.name = 'Yıkım · mevcut bina ' + (i + 1);
    kd({ op: 'add', objs: mode === 'demo' ? [demo] : [demo, o] });
    selSet([mode === 'demo' ? demo.id : o.id]);
  };

  /* ---------------- referans görsel ---------------- */
  // referans görseli yerleştir: widthM verilirse gerçek boyut (ölçekli pafta), yoksa ekranın %60'ı (en çok 400 m)
  function placeRef(name, src, pw, ph, widthM) {
    const id = KD.uid('img');
    KD.putImg(id, { name: name, w: pw, h: ph, src: src });
    ensureOrigin();
    const R = vpRect(), c = toD(R.width / 2, R.height / 2, R), w = widthM || Math.min(400, (R.width * 0.6) / rt.dz.k);
    const o = { id: KD.uid('ref'), t: 'ref', name: name.replace(/\.[^.]+$/, '').slice(0, 40) || 'Referans', img: id, pts: [c], w: Math.round(w * 10) / 10, h: Math.round(w * ph / pw * 10) / 10, rot: 0, op: 0.6 };
    add(o);
    if (widthM) fit('sel');
  }
  /* PDF: sayfa seçilir (çok sayfalıysa), görsele çevrilir; ölçek verilirse (ör. 1000 → 1/1000) gerçek boyutta yerleşir */
  function pdfUpload(file) {
    if (file.size > 40 * 1024 * 1024) { ctl.toast('PDF 40 MB\'tan büyük olamaz.', 'error'); return; }
    setK({ busy: { title: 'PDF', msg: 'Sayfa hazırlanıyor…', frac: 0.3 } });
    let M = null, buf = null;
    file.arrayBuffer().then(function (b) { buf = b; return ctl.kentEngine(); }).then(function (m) { return m.loadPdf(); }).then(function (pm) { M = pm; return M.info(buf); }).then(function (inf) {
      let page = 1;
      if (inf.count > 1) {
        setK({ busy: null });
        const a = window.prompt('PDF ' + inf.count + ' sayfa. Hangi sayfa referans olsun? (1–' + inf.count + ')', '1');
        if (a === null) return null;
        page = Math.max(1, Math.min(inf.count, parseInt(a, 10) || 1));
        setK({ busy: { title: 'PDF', msg: page + '. sayfa çiziliyor…', frac: 0.6 } });
      }
      return M.render(buf, page, 3000);
    }).then(function (r) {
      setK({ busy: null });
      if (!r) return;
      const a = window.prompt('Paftanın ölçeği 1/… (ör. 1000, 500). Bilinmiyorsa boş bırakın; ekrana sığdırılır, köşe tutamaçlarıyla ölçeklenir.\nSayfa: ' + Math.round(r.mmW) + ' × ' + Math.round(r.mmH) + ' mm', '');
      const sc = a ? parseFloat(String(a).replace(/^1\s*[/:]\s*/, '').replace(',', '.')) : NaN;
      placeRef(file.name, r.src, r.w, r.h, isFinite(sc) && sc > 0 && sc <= 100000 ? r.mmW * sc / 1000 : null);
      ctl.toast(isFinite(sc) && sc > 0 ? 'PDF 1/' + sc + ' ölçekte yerleştirildi (' + nf(r.mmW * sc / 1000, 1) + ' m genişlik). Taşıyıp döndürerek altlığa oturtun.' : 'PDF yerleştirildi. Ölçek tutamaçlarıyla boyutlandırın.', 'success');
    }).catch(function (err) {
      setK({ busy: null });
      ctl.toast('PDF açılamadı' + (err && err.message ? ': ' + err.message.slice(0, 80) : '') + '. Parola korumalı ya da bozuk olabilir.', 'error');
    });
  }
  ctl.kentRefUpload = function (file) {
    if (!file) return;
    if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) { pdfUpload(file); return; }
    if (!/^image\/(png|jpe?g|webp)$/.test(file.type)) { ctl.toast('Desteklenen biçimler: PDF, PNG, JPEG, WebP.', 'error'); return; }
    if (file.size > 15 * 1024 * 1024) { ctl.toast('Görsel 15 MB\'tan büyük olamaz.', 'error'); return; }
    const fr = new FileReader();
    fr.onload = function () {
      const img = new Image();
      img.onload = function () {
        // çok büyük görseller küçültülür (bellek ve kayıt)
        const max = 3000, sc = Math.min(1, max / Math.max(img.width, img.height));
        let src = fr.result;
        if (sc < 1) { const cv = document.createElement('canvas'); cv.width = Math.round(img.width * sc); cv.height = Math.round(img.height * sc); cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height); src = cv.toDataURL('image/jpeg', 0.86); }
        placeRef(file.name, src, img.width, img.height, null);
      };
      img.src = fr.result;
    };
    fr.readAsDataURL(file);
  };

  /* ---------------- simülasyon ---------------- */
  // engel prizmaları: tasarım binaları + (yıkılmamış) bağlam binaları, tasarım metresinde
  function prisms(withCtx) {
    const vis = objs().filter((o) => !o.hide);
    const out = [];
    vis.filter((o) => o.t === 'bld').forEach((b) => out.push({ id: b.id, pts: b.pts, holes: b.holes, z0: 0, z1: D.heightOf(b), b: b }));
    if (withCtx && rt.data) {
      const demo = vis.filter((o) => o.t === 'demo'), site = P().hideCtx ? vis.find((o) => o.t === 'site') : null;
      rt.data.buildings.forEach((b) => {
        if (b.usesParts) return;
        (b.mp || []).forEach((poly) => {
          const r = poly[0];
          if (!r || r.length < 3) return;
          const rd = r.map(ctxToD), c = G.centroid(rd);
          if (demo.some((d) => G.inside(c, d.pts)) || (site && G.inside(c, site.pts))) return;
          out.push({ pts: rd, z0: 0, z1: b.height || 9, ctx: true });
        });
      });
      (rt.data.parts || []).forEach((p) => (p.mp || []).forEach((poly) => { const r = poly[0]; if (r && r.length >= 3) out.push({ pts: r.map(ctxToD), z0: p.minHeight || 0, z1: p.height || 9, ctx: true }); }));
    }
    return out;
  }
  kent.dsnPrisms = prisms;
  /* arazi açıksa (Konum ▸ Arazi: Topoğrafya) simülasyon kotlu çalışır: zemin işlevi ve prizmaların oturma kotu.
     Yükseklik verisi yoksa null (düz zemin). */
  function simGround(pr) {
    if (!K().terrain || !kent.terrainAt) return null;
    const c0 = kent.terrainAt([0, 0]);
    if (c0 == null) return null;
    const gz = (q) => { const e = kent.terrainAt(q); return e == null ? c0 : e; };
    if (pr) pr.forEach((q) => { let m = Infinity; const st = Math.max(1, Math.floor(q.pts.length / 10)); for (let i = 0; i < q.pts.length; i += st) m = Math.min(m, gz(q.pts[i])); q.e = isFinite(m) ? m : c0; });
    return gz;
  }
  // inceleme alanının yükseklik karoları (arazi açıkken)
  function terEnsureBox(b) {
    const T = terEng(), o = geoOrigin();
    if (!K().terrain || !T || !o) return Promise.resolve();
    const kx0 = kent.kx(o.lat), g = 450;
    return T.ensure(o.lon + (b.x0 - g) / kx0, o.lat + (b.y0 - g) / kent.KY, o.lon + (b.x1 + g) / kx0, o.lat + (b.y1 + g) / kent.KY, 14).catch(() => null);
  }
  function simDate() { const s = K().sim; return { y: new Date().getFullYear(), m: s.m, d: s.d }; }
  function simTz() { const s = K().sim, o = P().origin || (rt.data && rt.data.meta) || K(); return s.tz != null ? s.tz : SUN.guessTz(o.lon); }
  kent.dsnTz = simTz;
  function originLL() { const o = P().origin || (rt.data && rt.data.meta); return o ? { lat: o.lat, lon: o.lon } : { lat: K().lat, lon: K().lon }; }
  kent.dsnSunNow = function () { const s = K().sim, o = originLL(); return SUN.pos(o.lat, o.lon, SUN.utc(simDate(), s.h, simTz())); };
  // anlık gölge (2B)
  ctl.kentShadow = function () {
    const k = K();
    if (k.sim.kind !== 'shadow') { rt.shadow2d = null; return; }
    const s = kent.dsnSunNow();
    if (s.alt <= 0.5) { rt.shadow2d = []; schedule(); return; }
    const pr = prisms(true), out = [], gz = simGround(pr);
    // görünür alan çevresindeki prizmalar
    pr.forEach((q) => SUN.shadowPieces(q, s, gz).forEach((pc) => { if (G.area(pc) > 0.01) out.push(G.ccw(pc)); }));
    rt.shadow2d = out;
    schedule();
    if (rt.v3 && rt.v3.setSun) { rt.v3.setSun(s.alt, s.az); }
  };
  // güneş saati ve VSC
  ctl.kentSimRun = function () {
    const k = K(), kind = k.sim.kind;
    if (kind === 'shadow') { ctl.kentShadow(); return; }
    const vis = objs().filter((o) => !o.hide);
    const site = vis.find((o) => o.t === 'site'), blds = vis.filter((o) => o.t === 'bld' && o.lvl !== 'context');
    if (kind === 'vsc' && !blds.length) { ctl.toast('VSC için önce bina çizin ya da üretin.', 'error'); return; }
    setK({ busy: { title: kind === 'vsc' ? 'Gökyüzü bileşeni' : 'Güneşlenme süresi', msg: K().terrain ? 'Arazi kotları alınıyor…' : 'Hesaplanıyor…', frac: 0.4 } });
    const pts0 = vis.filter((x) => x.pts && x.t !== 'ref').flatMap((x) => x.pts);
    // mevcut doku: inceleme alanı + 250 m (gölge ve ufuk erimi) yüklenmeden hesap başlamaz; sonuç her çalıştırmada aynı
    let ctxNote = null;
    const b0 = pts0.length ? G.bbox(pts0) : null;
    const ctxReady = b0 && ctl.kentStreamEnsure && !kent.isBounded() ? (setK({ busy: { title: kind === 'vsc' ? 'Gökyüzü bileşeni' : 'Güneşlenme süresi', msg: 'Çevredeki binalar yükleniyor…', frac: 0.2 } }), ctl.kentStreamEnsure(b0.x0 - 250, b0.y0 - 250, b0.x1 + 250, b0.y1 + 250)).then(function (r) { if (!r.ok) ctxNote = r.missing + ' bağlam hücresi zamanında yüklenemedi; çevre binaları eksik olabilir.'; }) : Promise.resolve();
    ctxReady.then(function () { if (K().terrain) setK({ busy: { title: kind === 'vsc' ? 'Gökyüzü bileşeni' : 'Güneşlenme süresi', msg: 'Arazi kotları alınıyor…', frac: 0.4 } }); return b0 ? terEnsureBox(b0) : null; }).then(function () { setK({ busy: { title: kind === 'vsc' ? 'Gökyüzü bileşeni' : 'Güneşlenme süresi', msg: 'Hesaplanıyor…', frac: 0.6 } }); return new Promise(function (r) { setTimeout(r, 40); }); }).then(function () {
      try {
        const o = originLL(), tz = simTz(), date = simDate();
        const pr = prisms(true), gz = simGround(pr);
        const res = { kind: kind };
        // inceleme alanı: proje sınırı, yoksa tasarım nesnelerinin kutusu (+30 m), yoksa görünen bağlam alanı
        let area = site ? site.pts : null;
        if (!area) {
          const pts = vis.filter((x) => x.pts && x.t !== 'ref').flatMap((x) => x.pts);
          if (pts.length) { const b = G.bbox(pts); area = G.rect(b.x0 - 30, b.y0 - 30, b.x1 + 30, b.y1 + 30); }
          else if (rt.data) { const m = rt.data.meta, of = off(); area = G.rect(-m.w / 2 - of[0], -m.h / 2 - of[1], m.w / 2 - of[0], m.h / 2 - of[1]); }
        }
        if (!area) throw new Error('İnceleme alanı yok: proje sınırı çizin.');
        if (kind === 'hours') {
          const T = SUN.times(o.lat, o.lon, date, k.sim.h0, k.sim.h1, k.sim.step, tz);
          const b = G.bbox(area), A = (b.x1 - b.x0) * (b.y1 - b.y0);
          const cell = Math.max(1, Math.sqrt(A / 50000));
          const grid = { x0: b.x0, y0: b.y0, cell: cell, nx: Math.max(1, Math.ceil((b.x1 - b.x0) / cell)), ny: Math.max(1, Math.ceil((b.y1 - b.y0) / cell)) };
          // maske: alan içinde ve bina içinde olmayan hücreler
          const mask = new Uint8Array(grid.nx * grid.ny);
          const blIn = pr.filter((q) => !q.ctx);
          for (let j = 0; j < grid.ny; j++) for (let i = 0; i < grid.nx; i++) {
            const pt = [grid.x0 + (i + 0.5) * cell, grid.y0 + (j + 0.5) * cell];
            if (G.inside(pt, area) && !pr.some((q) => q.z0 <= 0 && G.inside(pt, q.pts))) mask[j * grid.nx + i] = 1;
          }
          grid.mask = mask;
          const hrs = SUN.sunHoursGrid(grid, pr, T, k.sim.step, gz);
          const total = T.filter((t) => t.alt > 0.5).length * k.sim.step;
          let sum = 0, n = 0, two = 0;
          for (let i = 0; i < hrs.length; i++) if (mask[i]) { sum += hrs[i]; n++; if (hrs[i] >= 2) two++; }
          res.grid = grid; res.max = total; res.avg = n ? sum / n : 0; res.share2 = n ? two / n : 0;
          res.img = heatImg(grid, hrs, mask, total);
          // cephe güneş saati
          const fac = [];
          blIn.slice(0, 120).forEach((q) => SUN.facadeSamples(q.b, { spacing: 4, maxFloors: 6 }).forEach((s) => { if (fac.length < 6000) { const hz = SUN.horizon([s.x, s.y], s.z + (gz ? q.e : 0), pr, 72, 400, q, gz); fac.push({ x: s.x, y: s.y, z: s.z, v: SUN.facadeSunHours(hz, [s.nx, s.ny], T, k.sim.step), b: q.id }); } }));
          res.fac = fac;
          res.facAvg = fac.length ? fac.reduce((s2, f) => s2 + f.v, 0) / fac.length : 0;
          res.hours = total;
        } else {
          const fac = [], per = {};
          blds.slice(0, 150).forEach((b) => {
            const q = pr.find((x) => x.id === b.id);
            SUN.facadeSamples(b, { spacing: 4, maxFloors: 5 }).forEach((s) => { if (fac.length < 7000) { const hz = SUN.horizon([s.x, s.y], s.z + (gz && q ? q.e : 0), pr, 72, 300, q, gz); const v = SUN.vsc(hz, [s.nx, s.ny]); fac.push({ x: s.x, y: s.y, z: s.z, v: v, b: b.id, f: s.f }); (per[b.id] = per[b.id] || []).push(v); } });
          });
          res.fac = fac; res.bld = {};
          Object.keys(per).forEach((id) => { const a = per[id]; res.bld[id] = a.reduce((s2, x) => s2 + x, 0) / a.length; });
          res.avg = fac.length ? fac.reduce((s2, f) => s2 + f.v, 0) / fac.length : 0;
          res.min = fac.length ? Math.min.apply(null, fac.map((f) => f.v)) : 0;
          res.share27 = fac.length ? fac.filter((f) => f.v >= 27).length / fac.length : 0;
        }
        res.terrain = !!gz; res.ctxNote = ctxNote;
        rt.simRes = res;
        setK({ busy: null, sim: Object.assign({}, K().sim, { run: K().sim.run + 1 }) });
        rt.dsn3dKey = null; if (rt.v3 && rt.v3.ready && rt.v3.ready()) kent.dsn3d(rt.v3);
        schedule();
      } catch (err) {
        setK({ busy: null });
        ctl.toast((err && err.message) || 'Simülasyon başarısız.', 'error');
      }
    });
  };
  ctl.kentSimClear = function () { rt.simRes = null; rt.shadow2d = null; rt.dsn3dKey = null; if (rt.v3 && rt.v3.setSim) rt.v3.setSim(null); setK({ sim: Object.assign({}, K().sim, { run: K().sim.run + 1 }) }); schedule(); };
  ctl.kentSim = function (patch) {
    const s = Object.assign({}, K().sim, patch);
    setK({ sim: s });
    if (s.kind === 'shadow') ctl.kentShadow(); else rt.shadow2d = null;
    if (rt.simRes && rt.simRes.kind !== s.kind) { rt.simRes = null; rt.dsn3dKey = null; if (rt.v3 && rt.v3.setSim) rt.v3.setSim(null); }
    if (rt.v3 && rt.v3.setSun) { const sp = kent.dsnSunNow(); rt.v3.setSun(sp.alt, sp.az); }
    schedule();
  };
  function heatImg(grid, hrs, mask, max) {
    const cv = document.createElement('canvas');
    cv.width = grid.nx; cv.height = grid.ny;
    const cx = cv.getContext('2d'), im = cx.createImageData(grid.nx, grid.ny);
    const hex = (c) => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
    const cols = RAMP.slice().reverse().map(hex); // gölge koyu, güneş açık
    for (let j = 0; j < grid.ny; j++) for (let i = 0; i < grid.nx; i++) {
      const src = j * grid.nx + i, dst = ((grid.ny - 1 - j) * grid.nx + i) * 4;
      if (!mask[src]) { im.data[dst + 3] = 0; continue; }
      const t = Math.max(0, Math.min(0.9999, hrs[src] / Math.max(0.01, max))), c = cols[Math.floor(t * cols.length)];
      im.data[dst] = c[0]; im.data[dst + 1] = c[1]; im.data[dst + 2] = c[2]; im.data[dst + 3] = 210;
    }
    cx.putImageData(im, 0, 0);
    return cv.toDataURL('image/png');
  }
  kent.dsnHoursLegend = function (max) { const c = RAMP.slice().reverse(); return c.map((x, i) => [x, nf(i * max / c.length, 1) + '–' + nf((i + 1) * max / c.length, 1) + ' sa']); };

  /* ---------------- dışa aktarım ---------------- */
  const DXF_L = [['T_PROJE_SINIRI', 7], ['T_URETIM_ZONU', 2], ['T_BINALAR', 1], ['T_BAGLAM_BINALARI', 8], ['T_PARK', 3], ['T_OTOPARK', 9], ['T_PARK_YERLERI', 8], ['T_YOLLAR', 251], ['T_AGACLAR', 94], ['T_ISTATISTIK_ZONU', 5], ['T_YIKIM', 1], ['T_KAT_CIZGILERI', 252]];
  kent.dsnExtra = function () {
    const vis = objs().filter((o) => !o.hide && o.t !== 'ref');
    if (!vis.length) return null;
    const of = rt.data ? off() : [0, 0], mv = (pts) => pts.map((q) => [q[0] + of[0], q[1] + of[1]]);
    const sk = kent.dsnSkip(), items = [], feats = [];
    const fn = kent.funcLabel;
    vis.forEach((o) => {
      const P2 = mv(o.pts);
      if (o.t === 'bld') {
        const H = D.heightOf(o), lay = o.lvl === 'context' ? 'T_BAGLAM_BINALARI' : 'T_BINALAR';
        items.push({ layer: lay, pts: P2, closed: true, thickness: H });
        (o.holes || []).forEach((hh) => items.push({ layer: lay, pts: mv(hh), closed: true, thickness: H }));
        if (o.lvl !== 'context') for (let f = 1; f < o.floors; f++) items.push({ layer: 'T_KAT_CIZGILERI', pts: P2, closed: true, elev: (o.gh || 4.5) + (f - 1) * (o.fh || 3.1) });
        feats.push({ kind: 'poly', rings: [P2].concat((o.holes || []).map(mv)), props: { katman: 'tasarim_bina', ad: o.name, renk: bldColor(o, 'func'), kat: o.floors, yukseklik_m: +H.toFixed(2), taban_alani_m2: Math.round(G.footArea(o)), brut_alan_m2: Math.round(G.footArea(o) * o.floors), islev: fn(o.func), duzey: o.lvl, tipoloji: o.typ || null, senaryo: scen().name } });
      } else if (o.t === 'road') {
        items.push({ layer: 'T_YOLLAR', pts: P2, closed: false, width: o.width || 7 });
        feats.push({ kind: 'line', pts: P2, props: { katman: 'tasarim_yol', ad: o.name, genislik_m: o.width || 7, gurultu_dba_10m: o.noise && o.noise.on ? Math.round(D.noiseAt(o.noise, 10)) : null, senaryo: scen().name } });
      } else if (o.t === 'tree') {
        items.push({ layer: 'T_AGACLAR', pts: [P2[0], [P2[0][0] + 0.01, P2[0][1]]], closed: false });
        feats.push({ kind: 'point', pts: P2, props: { katman: 'tasarim_agac', yukseklik_m: o.h || 8 } });
      } else if (o.t === 'treeline') {
        items.push({ layer: 'T_AGACLAR', pts: P2, closed: false });
        D.treeLine(P2, o.spacing).forEach((q) => feats.push({ kind: 'point', pts: [q], props: { katman: 'tasarim_agac', yukseklik_m: o.h || 8 } }));
      } else {
        const lay = { site: 'T_PROJE_SINIRI', zone: 'T_URETIM_ZONU', park: 'T_PARK', parking: 'T_OTOPARK', stat: 'T_ISTATISTIK_ZONU', demo: 'T_YIKIM' }[o.t];
        if (!lay) return;
        items.push({ layer: lay, pts: P2, closed: true });
        const props = { katman: 'tasarim_' + { site: 'proje_siniri', zone: 'uretim_zonu', park: 'park', parking: 'otopark', stat: 'istatistik_zonu', demo: 'yikim' }[o.t], ad: o.name, alan_m2: Math.round(G.area(o.pts)), senaryo: scen().name };
        if (o.t === 'parking') {
          props.park_yeri = D.parkCount(o);
          const p = Object.assign(D.parkDefaults(), o.park || {});
          if (p.kind === 'acik') D.parkLayout(o.pts, p).spots.forEach((q) => items.push({ layer: 'T_PARK_YERLERI', pts: mv(q), closed: true }));
        }
        feats.push({ kind: 'poly', rings: [P2], props: props });
      }
    });
    return { dxf: { layers: DXF_L, items: items, skip: sk ? sk.fn : null }, geo: { features: feats, skip: sk ? sk.fn : null } };
  };
  /* paftaya (SVG) tasarım katmanı: bağlam SVG'sinin koordinatında (x doğu, y = −kuzey, metre) */
  kent.dsnSVG = function (svg, data) {
    const vis = objs().filter((o) => !o.hide && o.t !== 'ref');
    if (!vis.length) return svg;
    const m = data.meta, of = rt.data ? off() : [0, 0], k = K();
    const sw = Math.max(m.w, m.h) / 900;
    const d = (pts, close) => 'M' + pts.map((q) => (q[0] + of[0]).toFixed(2) + ' ' + (-(q[1] + of[1])).toFixed(2)).join('L') + (close ? 'Z' : '');
    const out = ['<g id="tasarim">'];
    const sk = kent.dsnSkip();
    if (sk && rt.data) rt.data.buildings.forEach((b) => { if (sk.fn(b)) (b.mp || []).forEach((pg) => { const r = pg[0]; if (r) out.push('<path d="M' + r.map((q) => q[0].toFixed(2) + ' ' + (-q[1]).toFixed(2)).join('L') + 'Z" fill="#FFFFFF" stroke="#C03A22" stroke-width="' + (sw * 0.6).toFixed(2) + '" stroke-dasharray="' + (sw * 3).toFixed(2) + ' ' + (sw * 2).toFixed(2) + '"/>'); }); });
    vis.filter((o) => o.t === 'zone').forEach((o) => out.push('<path d="' + d(o.pts, true) + '" fill="#F2E2B5" fill-opacity="0.5" stroke="#C98B1A" stroke-width="' + sw.toFixed(2) + '" stroke-dasharray="' + (sw * 5).toFixed(2) + ' ' + (sw * 3).toFixed(2) + '"/>'));
    vis.filter((o) => o.t === 'park').forEach((o) => out.push('<path d="' + d(o.pts, true) + '" fill="#B5D3A0" stroke="#5E8C4C" stroke-width="' + sw.toFixed(2) + '"/>'));
    vis.filter((o) => o.t === 'parking').forEach((o) => {
      out.push('<path d="' + d(o.pts, true) + '" fill="#D5D5D2" stroke="#8C8C88" stroke-width="' + sw.toFixed(2) + '"/>');
      const p = Object.assign(D.parkDefaults(), o.park || {});
      if (p.kind === 'acik') out.push('<path d="' + D.parkLayout(o.pts, p).spots.map((q) => d(q, true)).join('') + '" fill="none" stroke="#FFFFFF" stroke-width="' + (sw * 0.5).toFixed(2) + '"/>');
    });
    vis.filter((o) => o.t === 'road').forEach((o) => out.push('<path d="' + d(o.pts, false) + '" fill="none" stroke="#9A9A97" stroke-width="' + (o.width || 7) + '" stroke-linecap="round" stroke-linejoin="round"/>'));
    vis.filter((o) => o.t === 'bld').forEach((o) => out.push('<path d="' + d(o.pts, true) + (o.holes || []).map((hh) => d(hh, true)).join('') + '" fill-rule="evenodd" fill="' + bldColor(o, k.colorBy) + '" stroke="#17181B" stroke-width="' + (sw * 1.1).toFixed(2) + '"/>'));
    const tr = (q, hh) => '<circle cx="' + (q[0] + of[0]).toFixed(2) + '" cy="' + (-(q[1] + of[1])).toFixed(2) + '" r="' + ((hh || 8) * 0.35).toFixed(2) + '" fill="#6E9B5A" fill-opacity="0.75" stroke="#3E6B33" stroke-width="' + (sw * 0.5).toFixed(2) + '"/>';
    vis.filter((o) => o.t === 'tree').forEach((o) => out.push(tr(o.pts[0], o.h)));
    vis.filter((o) => o.t === 'treeline').forEach((o) => D.treeLine(o.pts, o.spacing).forEach((q) => out.push(tr(q, o.h))));
    vis.filter((o) => o.t === 'site').forEach((o) => out.push('<path d="' + d(o.pts, true) + '" fill="none" stroke="#17181B" stroke-width="' + (sw * 2).toFixed(2) + '" stroke-dasharray="' + (sw * 8).toFixed(2) + ' ' + (sw * 4).toFixed(2) + '"/>'));
    if (k.labels) vis.filter((o) => o.t === 'bld' && o.lvl !== 'context').forEach((o) => { const c = G.centroid(o.pts); out.push('<text x="' + (c[0] + of[0]).toFixed(2) + '" y="' + (-(c[1] + of[1]) + sw * 3).toFixed(2) + '" font-family="Arial" font-weight="700" font-size="' + (sw * 9).toFixed(2) + '" text-anchor="middle" fill="#17181B">' + o.floors + 'K</text>'); });
    out.push('</g>');
    if (!svg) return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="' + (-m.w / 2) + ' ' + (-m.h / 2) + ' ' + m.w + ' ' + m.h + '" width="' + m.w + '" height="' + m.h + '"><rect x="' + (-m.w / 2) + '" y="' + (-m.h / 2) + '" width="' + m.w + '" height="' + m.h + '" fill="#FFFFFF"/>' + out.join('') + '</svg>';
    return svg.replace(/<\/svg>\s*$/, out.join('') + '</svg>');
  };

  /* Excel: özet, hedefler, binalar, daire karması, senaryo karşılaştırması */
  ctl.kentStatsXlsx = function () {
    const kp = P(), k = K(), cur = scen(), U = App.ui.kentDsn;
    const ids = k.cmp.filter((id) => kp.scen.some((x) => x.id === id));
    const list = (ids.length ? ids : [cur.id]).map((id) => kp.scen.find((x) => x.id === id));
    if (ids.length && ids.indexOf(cur.id) < 0) list.unshift(cur);
    const S = list.map((sc) => ({ sc: sc, s: U.statsOf(st(), sc) }));
    const name = (cur.name || 'senaryo').toLowerCase().replace(/[^a-z0-9ğüşıöç]+/gi, '_').slice(0, 30);
    const H = { b: true, fill: '#EDEDEA' };
    const rowsSum = [[{ v: 'Gösterge', s: H }].concat(S.map((x) => ({ v: x.sc.name, s: H })))].concat(U.ROWS.map((r) => [r[1]].concat(S.map((x) => (r[0] === 'green' ? Math.round(x.s[r[0]] * 1000) / 10 : Math.round(x.s[r[0]] * 100) / 100)))));
    const s0 = S[0].s, chk = D.checkTargets(s0, kp.targets);
    const rowsTg = [[{ v: 'Hedef', s: H }, { v: 'Hedef değer', s: H }, { v: 'Gerçekleşen', s: H }, { v: 'Durum', s: H }]].concat(chk.map((c) => [c.label, c.target, Math.round(c.value * 100) / 100, c.ok ? 'Tamam' : 'Sağlanmıyor']));
    const rowsB = [[{ v: 'Bina', s: H }, { v: 'İşlev', s: H }, { v: 'Düzey', s: H }, { v: 'Tipoloji', s: H }, { v: 'Kat', s: H }, { v: 'Yükseklik (m)', s: H }, { v: 'Taban (m²)', s: H }, { v: 'Brüt (m²)', s: H }, { v: 'Daire', s: H }, { v: 'Çekirdek', s: H }]];
    cur.objs.filter((o) => o.t === 'bld' && !o.hide).forEach((o, i) => {
      const fa = Math.round(G.footArea(o)), det = o.lvl === 'detailed' ? D.unitsOf(o, Object.assign(D.typePlanDefaults(), o.tp || {}), kp.targets.mix, D.UNIT_TYPES) : null;
      rowsB.push([o.name || 'Bina ' + (i + 1), kent.funcLabel(o.func), { volume: 'Nötr', basic: 'Katlı', detailed: 'Tip plan', context: 'Bağlam' }[o.lvl] || o.lvl, (D.TYPOLOGIES.find((t) => t.id === o.typ) || {}).label || '', o.floors, Math.round(D.heightOf(o) * 10) / 10, fa, { f: 'G' + (rowsB.length + 1) + '*E' + (rowsB.length + 1), v: fa * o.floors }, det ? det.units : '', det ? det.cores : '']);
    });
    const n = rowsB.length;
    if (n > 1) rowsB.push([{ v: 'Toplam', s: { b: true } }, '', '', '', '', '', { f: 'SUM(G2:G' + n + ')', s: { b: true } }, { f: 'SUM(H2:H' + n + ')', s: { b: true } }, { f: 'SUM(I2:I' + n + ')', s: { b: true } }, '']);
    const rowsM = [[{ v: 'Daire tipi', s: H }, { v: 'Alan aralığı (m²)', s: H }, { v: 'Hedef %', s: H }, { v: 'Daire', s: H }, { v: 'Gerçekleşen %', s: H }]].concat(D.UNIT_TYPES.map((t) => [t.label, t.min + '–' + t.max, Number(kp.targets.mix[t.id]) || 0, s0.byType[t.id] || 0, s0.units ? Math.round((s0.byType[t.id] || 0) / s0.units * 1000) / 10 : 0]));
    const wb = { title: 'Kent Dokusu · ' + cur.name, sheets: [
      { name: 'Özet', cols: [28].concat(S.map(() => 18)), rows: rowsSum, freeze: { row: 1, col: 1 } },
      { name: 'Hedefler', cols: [30, 14, 14, 16], rows: rowsTg, freeze: { row: 1 } },
      { name: 'Binalar', cols: [22, 18, 12, 12, 8, 14, 12, 12, 10, 10], rows: rowsB, freeze: { row: 1 }, autofilter: n > 1 ? 'A1:J' + n : null },
      { name: 'Daire karması', cols: [18, 18, 12, 10, 16], rows: rowsM, freeze: { row: 1 } },
    ] };
    try {
      if (App.xlsx) { App.xlsx.save(App.xlsx.build(wb), 'archtools_kent_' + name + '.xlsx'); ctl.toast('Excel dosyası indirildi.', 'success'); return; }
    } catch (e) { /* CSV'ye düş */ }
    const csv = rowsSum.map((r) => r.map((c) => { const v = c && typeof c === 'object' ? c.v : c; return '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"'; }).join(';')).join('\r\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv' })); a.download = 'archtools_kent_' + name + '.csv'; document.body.appendChild(a); a.click(); a.remove();
    ctl.toast('Excel yazıcısı bu derlemede yok; CSV indirildi.');
  };

  /* IFC4 (ISO 10303-21): tasarım binaları — her bina IfcBuilding, her kat IfcBuildingStorey + kat kütlesi (IfcBuildingElementProxy, çekme katı) */
  ctl.kentIfc = function () {
    const bl = objs().filter((o) => o.t === 'bld' && !o.hide && o.lvl !== 'context');
    if (!bl.length) { ctl.toast('IFC için önce tasarımda bina çizin ya da üretin.', 'error'); return; }
    const L = [];
    let id = 0;
    const E = (s) => { id++; L.push('#' + id + '=' + s + ';'); return '#' + id; };
    const g = () => { const c = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$'; let x = ''; for (let i = 0; i < 22; i++) x += c[Math.floor(Math.random() * (i === 0 ? 4 : 64))]; return "'" + x + "'"; };
    const str = (t) => "'" + String(t || '').replace(/\\/g, '\\\\').replace(/'/g, "''").replace(/[^\x20-\x7E]/g, (ch) => '\\X2\\' + ch.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0') + '\\X0\\') + "'";
    const r = (n) => { const v = Math.round(n * 1000) / 1000; return Number.isInteger(v) ? v.toFixed(1) : String(v); };
    const pt = (x, y, z) => E('IFCCARTESIANPOINT((' + r(x) + ',' + r(y) + (z == null ? '' : ',' + r(z)) + '))');
    const dirZ = E('IFCDIRECTION((0.,0.,1.))'), dirX = E('IFCDIRECTION((1.,0.,0.))');
    const o0 = pt(0, 0, 0);
    const ax = (z) => E('IFCAXIS2PLACEMENT3D(' + (z ? pt(0, 0, z) : o0) + ',' + dirZ + ',' + dirX + ')');
    const org = E("IFCORGANIZATION($,'archtools',$,$,$)"), per = E("IFCPERSON($,$,'archtools',$,$,$,$,$)");
    const po = E('IFCPERSONANDORGANIZATION(' + per + ',' + org + ',$)'), app = E('IFCAPPLICATION(' + org + ",'1','archtools Kent Dokusu','archtools')");
    const own = E('IFCOWNERHISTORY(' + po + ',' + app + ',$,.ADDED.,$,$,$,' + Math.floor(Date.now() / 1000) + ')');
    const units = E('IFCUNITASSIGNMENT((' + [E('IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)'), E('IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.)'), E('IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.)'), E('IFCSIUNIT(*,.PLANEANGLEUNIT.,$,.RADIAN.)')].join(',') + '))');
    const ctx = E("IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05," + ax() + ",$)");
    const body = E("IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Body','Model',*,*,*,*," + ctx + ",$,.MODEL_VIEW.,$)");
    const proj = E('IFCPROJECT(' + g() + ',' + own + ',' + str('Kent Dokusu · ' + scen().name) + ',$,$,$,$,(' + ctx + '),' + units + ')');
    const o = P().origin || (rt.data && rt.data.meta) || K();
    const dms = (v) => { const a = Math.abs(v), d = Math.floor(a), m = Math.floor((a - d) * 60), s = Math.floor(((a - d) * 60 - m) * 60), f = Math.round(((((a - d) * 60 - m) * 60) - s) * 1e6); const sg = v < 0 ? -1 : 1; return '(' + [sg * d, sg * m, sg * s, sg * f].join(',') + ')'; };
    const sitePl = E('IFCLOCALPLACEMENT($,' + ax() + ')');
    const site = E('IFCSITE(' + g() + ',' + own + ',' + str('Arsa') + ',$,$,' + sitePl + ',$,$,.ELEMENT.,' + dms(o.lat) + ',' + dms(o.lon) + ',0.,$,$)');
    E('IFCRELAGGREGATES(' + g() + ',' + own + ',$,$,' + proj + ',(' + site + '))');
    const blds = [];
    bl.forEach((b, bi) => {
      const bPl = E('IFCLOCALPLACEMENT(' + sitePl + ',' + ax() + ')');
      const B = E('IFCBUILDING(' + g() + ',' + own + ',' + str(b.name || 'Bina ' + (bi + 1)) + ',' + str((D.FUNCS.find((f) => f.id === b.func) || {}).label || '') + ',$,' + bPl + ',$,$,.ELEMENT.,$,$,$)');
      blds.push(B);
      const ring = G.ccw(b.pts);
      const poly = E('IFCPOLYLINE((' + ring.concat([ring[0]]).map((q) => pt(q[0], q[1])).join(',') + '))');
      const holes = (b.holes || []).map((hh) => { const rr = G.ccw(hh).reverse(); return E('IFCPOLYLINE((' + rr.concat([rr[0]]).map((q) => pt(q[0], q[1])).join(',') + '))'); });
      const prof = holes.length ? E("IFCARBITRARYPROFILEDEFWITHVOIDS(.AREA.,$," + poly + ",(" + holes.join(',') + "))") : E("IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$," + poly + ")");
      const storeys = [];
      let z = 0;
      for (let f = 0; f < b.floors; f++) {
        const fh = f === 0 ? (b.gh || 4.5) : (b.fh || 3.1);
        const sPl = E('IFCLOCALPLACEMENT(' + bPl + ',' + ax(z) + ')');
        const St = E('IFCBUILDINGSTOREY(' + g() + ',' + own + ',' + str((f === 0 ? 'Zemin kat' : f + '. kat')) + ',$,$,' + sPl + ',$,$,.ELEMENT.,' + r(z) + ')');
        storeys.push(St);
        const solid = E('IFCEXTRUDEDAREASOLID(' + prof + ',' + ax() + ',' + dirZ + ',' + r(fh) + ')');
        const rep = E("IFCPRODUCTDEFINITIONSHAPE($,$,(" + E("IFCSHAPEREPRESENTATION(" + body + ",'Body','SweptSolid',(" + solid + "))") + "))");
        const ePl = E('IFCLOCALPLACEMENT(' + sPl + ',' + ax() + ')');
        const el = E('IFCBUILDINGELEMENTPROXY(' + g() + ',' + own + ',' + str('Kat kütlesi') + ',$,$,' + ePl + ',' + rep + ',$,.ELEMENT.)');
        E('IFCRELCONTAINEDINSPATIALSTRUCTURE(' + g() + ',' + own + ',$,$,(' + el + '),' + St + ')');
        z += fh;
      }
      E('IFCRELAGGREGATES(' + g() + ',' + own + ',$,$,' + B + ',(' + storeys.join(',') + '))');
      const fa = G.footArea(b);
      const props = [['TabanAlani', fa], ['BrutAlan', fa * b.floors], ['KatAdedi', b.floors], ['Yukseklik', D.heightOf(b)]].map((p) => E('IFCPROPERTYSINGLEVALUE(' + str(p[0]) + ',$,IFCREAL(' + r(p[1]) + '),$)'));
      const ps = E('IFCPROPERTYSET(' + g() + ',' + own + ",'archtools_KentDokusu',$,(" + props.join(',') + '))');
      E('IFCRELDEFINESBYPROPERTIES(' + g() + ',' + own + ',$,$,(' + B + '),' + ps + ')');
    });
    E('IFCRELAGGREGATES(' + g() + ',' + own + ',$,$,' + site + ',(' + blds.join(',') + '))');
    const now = new Date().toISOString().slice(0, 19);
    const txt = "ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION(('ViewDefinition [ReferenceView_V1.2]'),'2;1');\nFILE_NAME('kent_dokusu.ifc','" + now + "',('archtools'),('archtools'),'archtools Kent Dokusu','archtools','');\nFILE_SCHEMA(('IFC4'));\nENDSEC;\nDATA;\n" + L.join('\n') + "\nENDSEC;\nEND-ISO-10303-21;\n";
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([txt], { type: 'application/x-step' })); a.download = 'archtools_kent_' + (scen().name || 'tasarim').toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 30) + '.ifc';
    document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
    ctl.toast('IFC dosyası indirildi (' + bl.length + ' bina).', 'success');
  };

  /* ---------------- senaryolar ---------------- */
  /* ---------------- 3B bağlantısı ---------------- */
  // bağlam verisi yokken 3B için boş bağlam: tasarımın kutusu (+%20)
  let stubKey = null, stub = null;
  kent.dsnStub = function () {
    const list = objs().filter((o) => !o.hide && o.pts && o.pts.length && o.t !== 'ref');
    if (!list.length) return null;
    const b = G.bbox(list.flatMap((o) => o.pts)), o = P().origin || { lat: K().lat, lon: K().lon };
    const w = Math.max(100, Math.ceil(Math.max(Math.abs(b.x0), Math.abs(b.x1)) * 2.4)), h = Math.max(100, Math.ceil(Math.max(Math.abs(b.y0), Math.abs(b.y1)) * 2.4));
    const key = w + 'x' + h;
    if (stubKey !== key) { stubKey = key; stub = { meta: { lat: o.lat, lon: o.lon, w: w, h: h, source: 'yalnız tasarım' }, buildings: [], parts: [], roads: [], green: [], water: [], waterLines: [], landuse: [], stops: [] }; }
    return stub;
  };
  // yıkılan (ya da sınır içinde gizlenen) bağlam binaları
  kent.dsnSkip = function () {
    if (!rt.data) return null;
    const vis = objs().filter((o) => !o.hide), demo = vis.filter((o) => o.t === 'demo'), site = P().hideCtx ? vis.find((o) => o.t === 'site') : null;
    if (!demo.length && !site) return null;
    const of = off(), polys = demo.map((d) => d.pts.map((q) => [q[0] + of[0], q[1] + of[1]]));
    const sp = site ? site.pts.map((q) => [q[0] + of[0], q[1] + of[1]]) : null;
    return {
      key: JSON.stringify([polys, sp]).length + ':' + polys.length + ':' + (sp ? sp.length + ':' + sp[0].join() : '') + ':' + polys.map((p) => p[0].join()).join('|'),
      fn: function (b) { const r = b.mp && b.mp[0] && b.mp[0][0]; if (!r) return false; const c = G.centroid(r); return polys.some((p) => G.inside(c, p)) || !!(sp && G.inside(c, sp)); },
    };
  };
  // tasarım nesnelerini (bağlam koordinatına kaydırarak) 3B'ye ver
  // force: sürükleme sırasında canlı (rt.ed.live) nesnelerle her karede yeniden kur
  const arrIds = new WeakMap(); let arrN = 0;
  const arrId = (a) => { if (!arrIds.has(a)) arrIds.set(a, ++arrN); return arrIds.get(a); };
  kent.dsn3d = function (v, force) {
    if (!v || !v.buildDesign) return;
    // canlı sürükleme: yalnızca sürüklenen nesneler her karede yeniden kurulur
    if (force && rt.ed.live && Object.keys(rt.ed.live).length) {
      const of0 = rt.data ? off() : [0, 0], k0 = K(), ids = Object.keys(rt.ed.live), sim0 = rt.simRes;
      const mv0 = (pts) => pts.map((q) => [q[0] + of0[0], q[1] + of0[1]]);
      v.buildDesign({
        live: ids, staticKey: ids.join(',') + '|' + arrId(objs()) + '|' + k0.colorBy + '|' + k0.sel.join(',') + '|' + (sim0 ? sim0.kind + k0.sim.run : ''),
        sel: k0.view === 'model' ? k0.sel : [],
        objs: liveObjs().filter((o) => !o.hide && o.t !== 'ref').map((o) => Object.assign({}, o, { pts: mv0(o.pts), holes: o.holes ? o.holes.map(mv0) : undefined })),
        colorOf: (o) => (sim0 && sim0.kind === 'vsc' && sim0.bld && sim0.bld[o.id] != null ? vscCol(sim0.bld[o.id]) : bldColor(o, k0.colorBy)),
        heightOf: D.heightOf,
        parkSpots: (o) => { const L = parkL(o); return L ? L.spots : []; },
        treePts: (o) => D.treeLine(o.pts, o.spacing),
        coresOf: K().cores ? coreOf : null,
        parkIslands: (o) => { const L = parkL(o); return L ? L.islands || [] : []; },
      });
      rt.dsn3dKey = null; // bırakınca tam kurulum
      return;
    }
    const of = rt.data ? off() : [0, 0], k = K(), list = liveObjs().filter((o) => !o.hide && o.t !== 'ref');
    const key = JSON.stringify([of, k.colorBy, list.length, k.sel]) + scen().id + ':' + (st().project.kent ? JSON.stringify(scen().objs).length : 0) + (rt.simRes && rt.simRes.kind === 'vsc' ? ':v' + k.sim.run : '');
    if (force || rt.dsn3dKey !== key) {
      rt.dsn3dKey = key;
      const mv = (pts) => pts.map((q) => [q[0] + of[0], q[1] + of[1]]);
      const sim = rt.simRes;
      v.buildDesign({
        sel: k.view === 'model' ? k.sel : [],
        objs: list.map((o) => Object.assign({}, o, { pts: mv(o.pts), holes: o.holes ? o.holes.map(mv) : undefined })),
        colorOf: (o) => (sim && sim.kind === 'vsc' && sim.bld && sim.bld[o.id] != null ? vscCol(sim.bld[o.id]) : bldColor(o, k.colorBy)),
        heightOf: D.heightOf,
        parkSpots: (o) => { const L = parkL(o); return L ? L.spots : []; },
        treePts: (o) => D.treeLine(o.pts, o.spacing),
        coresOf: K().cores ? coreOf : null,
        parkIslands: (o) => { const L = parkL(o); return L ? L.islands || [] : []; },
      });
      v.setSim(rt.simRes && rt.simRes.kind === k.sim.kind ? rt.simRes : null, of, (x) => (rt.simRes.kind === 'vsc' ? vscCol(x) : hoursCol(x, rt.simRes.max)));
    }
    if (k.sim.kind === 'shadow' || rt.simRes) { const sp = kent.dsnSunNow(); v.setSun(sp.alt, sp.az); }
    if (!force && kent.dsn3dSync) kent.dsn3dSync(v);
  };
  function sync3d() {
    if (K().view !== 'model' || !rt.v3 || !rt.v3.ready || !rt.v3.ready()) return;
    const sk = kent.dsnSkip(), key = sk ? sk.key : '';
    if (key !== (rt.skipKey || '') || (!rt.data && kent.dsnStub() !== rt.v3Data)) { ctl.kentEnsure3d(); return; }
    kent.dsn3d(rt.v3);
  }
  let sub3d = false;
  function hook3d() { if (sub3d || !App.store) return; sub3d = true; App.store.subscribe(function () { if (K().view === 'model') { clearTimeout(hook3d.t); hook3d.t = setTimeout(sync3d, 60); } }); }
  setTimeout(hook3d, 0);
  // açılışta (otomatik kayıttan) referans görsellerin verisi IndexedDB'den yüklenir
  setTimeout(function () { if (App.store) KD.loadImgs(App.store.get().project).then(schedule); }, 0);

  ctl.kentScen = function (op, a) {
    kd(Object.assign({ op: op }, a || {}));
    selSet([]);
    rt.simRes = null; rt.shadow2d = null;
    schedule();
  };
  ctl.kentTargets = function (patch) { kd({ op: 'targets', patch: patch }); };
  ctl.kentHideCtx = function (on) { kd({ op: 'hideCtx', on: on }); };
  ctl.kentDsnOpen = function () {
    if (!kent.isBounded()) { ensureOrigin(); setTimeout(() => { if (!rt.dz.touched && !loadView()) fit(); else schedule(); }, 40); return; }
    // sayfa yenilendikten sonra: tasarımın konumunda bağlam verisi yoksa harita oraya gider
    const o = P().origin;
    if (o && !rt.data) {
      const patch = { lat: o.lat, lon: o.lon };
      if (o.w && o.h) Object.assign(patch, { w: o.w, h: o.h });
      setK(patch);
    }
    setTimeout(() => fit(), 40);
  };
})();
