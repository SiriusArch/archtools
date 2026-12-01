/* ==========================================================================
   39-state-kent.js — Modül 12 (Kent Dokusu) durumu
   Arayüz durumu state.ui.kent içinde durur (UI eylemiyle yamalanır; geri-al geçmişine girmez).
   İndirilen veri, SVG çıktısı, harita ve 3B nesneleri serileştirilemez; App.kent.rt içinde tutulur.
   Hesap motoru (harita, veri, çizim, dışa aktarım) ayrı bir ES modülüdür ve yalnızca bu modül
   açıldığında yüklenir: App.config.kent.engine (build.py enjekte eder).
   ========================================================================== */
(function () {
  const App = window.App;

  const K0 = {
    tab: 'konum',          // sol panel sekmesi: konum · gorunum · aktar
    view: 'tasarim',       // görünüm: map · plan · tasarim · model · ozet (açılışta sınırsız tasarım)
    bounded: false,        // alan sınırlandırıldı mı: false → sınırsız altlık, mevcut doku gezdikçe yüklenir (80-ctl-kent-stream.js)
    base3: 'sokak',        // tasarım / 3B altlığı: sokak · uydu · yok
    lat: 41.0256, lon: 28.9741, name: '',
    size: 750, ratio: 1,   // hazır genişlik (m) ve yükseklik/genişlik oranı (sol panel seçimi)
    w: 0, h: 0,            // çerçevenin serbest ölçüsü (m); 0 → size/ratio'dan türetilir. Haritada köşeden boyutlandırınca yazılır
    poly: null,            // serbest biçimli alan köşeleri [[lat, lon], …] (kilit açıkken); lat/lon/w/h bunun dış kutusudur
    lock: true,            // oran kilidi: kilitliyken tutamaçlar çerçevenin oranını (kareyse kareyi) korur; açıkken serbest boyutlandırılır
    base: 'sokak',         // altlık: sokak · uydu
    style: 'arch', mode: 'plan',
    layers: { binalar: true, yollar: true, yaya: true, ray: true, su: true, yesil: true, topo: false, pafta: true },
    scale: 2000,           // PDF ölçeği
    axo: false,
    q: '', results: null, searching: false,
    busy: null,            // { title, msg, frac }
    has: false,            // veri yüklendi mi
    rev: 0,                // çalışma zamanı verisi değişince yeniden çizim tetikler
    // ---- tasarım katmanı (85-ui-kent-dsn.js, 89-ctl-kent-dsn.js) ----
    dtool: 'select',       // çizim aracı: select · pan · site · zone · bld · park · road · parking · tree · treeline · stat · demo
    sel: [],               // seçili nesne kimlikleri (bağlam binası: 'ctx:<i>')
    colorBy: 'func',       // binaları renklendir: func · floors · height · typ · lvl · none
    labels: true, plans: true, cores: true, snap: true, snapPx: 10, coords: false, keys: false,
    noise: true,           // yol gürültü bantları
    bshape: 'serbest',
    fz: { open: false },   // fizibilite raporu önizlemesi     // bina aracının hazır biçimi (37-lib-kent-dsn.js SHAPES)
    terrain: true, exag: 1, contours: true, slope: false, // arazi: 3B kotlu zemin, düşey abartma, 2B eş yükselti eğrileri, eğim haritası
    cmp: [], cmpBase: null, diff: false, // senaryo karşılaştırma
    sim: { kind: 'shadow', season: 'ilkbahar', m: 3, d: 20, h: 12, h0: 8, h1: 18, step: 0.5, tz: null, run: 0 },
    genMsg: null,          // son üretimin raporu
    ai: { open: false, mode: 'ask', rev: 0 }, // yapay zekâ asistanı paneli: açık mı, değişiklikler onaylı mı (ask) doğrudan mı (auto)
    rn: { open: false, style: 'gunduz', prompt: '', strength: 0.75, busy: false, view: null, cmp: false, rev: 0 } // render paneli
  };

  const SIZES = [100, 150, 200, 250, 300, 500, 750, 1000, 1500, 2000, 3000];
  const RATIOS = [{ v: 1, label: 'Kare' }, { v: 0.7071, label: 'Yatay' }, { v: 1.4142, label: 'Dikey' }];
  const SCALES = [200, 500, 1000, 2000, 5000, 10000];
  const PDF_MAX_MM = 5080; // PDF sayfa sınırı (200 inç); daha büyük sayfa üretilemez
  const LAYERS = [['binalar', 'Binalar'], ['yollar', 'Yollar'], ['yaya', 'Yaya yolları'], ['ray', 'Raylı sistem'], ['su', 'Su'], ['yesil', 'Yeşil alan'], ['topo', 'Eşyükselti'], ['pafta', 'Ölçek ve kuzey']];
  const MODES = [
    ['plan', 'Vaziyet', 'Seçtiğiniz stilde sade vaziyet planı.'],
    ['yukseklik', 'Yükseklik', 'Binalar yüksekliğe göre renklendirilir.'],
    ['kat', 'Kat adedi', 'Yükseklikten hesaplanan yaklaşık kat sayısı (3,2 m kat yüksekliği varsayımı).'],
    ['taban', 'Taban alanı', 'Binalar taban alanı büyüklüğüne göre renklendirilir.'],
    ['islev', 'Bina işlevi', 'Konut, ticaret, eğitim gibi kullanım türleri; etiketlenmemiş binalar gri görünür.'],
    ['ulasim', 'Ulaşım', 'Yol kademelenmesi, yaya ağı, raylı sistem ve duraklar.'],
    ['arazi', 'Arazi kullanımı', 'Park, konut alanı, eğitim, tarım gibi alan kullanımları.'],
    ['gunes', 'Güneş yolu', 'Enleme göre gündönümü ve ekinoks güneş yörüngeleri.'],
    ['ruzgar', 'Rüzgar gülü', 'Geçen yılın günlük hakim rüzgar yönleri.']
  ];
  const EXPORTS = [
    ['svg', 'SVG', 'Illustrator'], ['pdf', 'PDF', 'ölçekli vektör'], ['png', 'PNG', '4000 px'], ['dxf', 'DXF', 'AutoCAD · Rhino'],
    ['obj', 'OBJ', '3B model'], ['skp', 'SketchUp', 'DAE · SketchUp\'ta açılır'], ['stl', 'STL', '3B baskı'], ['geojson', 'GeoJSON', 'QGIS']
  ];

  App.kent = {
    K0: K0, SIZES: SIZES, RATIOS: RATIOS, SCALES: SCALES, PDF_MAX_MM: PDF_MAX_MM, LAYERS: LAYERS, MODES: MODES, EXPORTS: EXPORTS,
    of: function (state) { const k = state.ui.kent; return k ? k : K0; },
    dims: function (k) { return k.w > 0 && k.h > 0 ? { w: Math.round(k.w), h: Math.round(k.h) } : { w: k.size, h: Math.round(k.size * k.ratio) }; },
    FRAME_MIN: 50, FRAME_MAX: 3000, // çerçeve kenarı sınırları (m)
    POLY_MIN: 3, POLY_MAX: 8, // serbest biçim köşe sayısı
    polyOf: function (k) { return k.lock === false && k.poly && k.poly.length >= 3 ? k.poly : null; },
    // köşelerin dış kutusu: merkez ve metre ölçüsü (indirilecek dikdörtgen); yukarı yuvarlanır ki çokgen kutunun içinde kalsın
    polyBox: function (pts) {
      let n = -90, s = 90, e = -180, w = 180;
      pts.forEach((q) => { n = Math.max(n, q[0]); s = Math.min(s, q[0]); e = Math.max(e, q[1]); w = Math.min(w, q[1]); });
      const lat = (n + s) / 2;
      return { lat: lat, lon: (e + w) / 2, w: Math.ceil((e - w) * 111320 * Math.cos(lat * Math.PI / 180)) + 1, h: Math.ceil((n - s) * 110574) + 1 };
    },
    // metre ↔ derece (veri motoruyla aynı yaklaşım: data.js loadArea)
    KY: 110574,
    kx: function (lat) { return 111320 * Math.cos(lat * Math.PI / 180); },
    // çalışma zamanı: motor, harita, veri, çıktı, 3B, kaydır/yakınlaştır
    rt: { eng: null, map: null, mapEl: null, modelEl: null, planEl: null, paperEl: null, data: null, metrics: null, site: null, svg: '', v3: null, dirty3d: true, seq: 0, pz: { k: 1, x: 0, y: 0, touched: false } }
  };
})();
