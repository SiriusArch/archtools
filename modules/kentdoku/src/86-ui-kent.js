/* ==========================================================================
   86-ui-kent.js — Modül 12 arayüzü: Kent Dokusu
   Haritadan seçilen alanın bina, yol, su ve yeşil verisinden vaziyet paftası, analiz haritaları,
   3B bağlam modeli ve alan özeti üretir.
   Sol panel: Konum · Görünüm · Dışa aktar. Pafta: Harita · Pafta · 3B · Özet.
   Harita (Leaflet), SVG pafta ve 3B tuval sanal DOM dışında yaşar; ref ile bağlanır (bkz. 87-ctl-kent.js).
   ========================================================================== */
(function () {
  const App = window.App;
  const h = App.h;
  const ui = App.ui;
  const kent = App.kent;
  const rt = kent.rt;
  const ctl = () => App.ctl;
  const K = (ui.kent = {});

  const nf = (v, d) => Number(v).toLocaleString('tr-TR', { maximumFractionDigits: d || 0, minimumFractionDigits: d || 0 });
  const note = (t, cls) => h('p', { class: 'note' + (cls ? ' ' + cls : '') }, t);

  /* ---------------- skor kadranı ---------------- */
  ui.meterOpts.kent = function (state) {
    const k = kent.of(state), m = rt.metrics, d = rt.data;
    // tasarım görünümünde (ya da tasarımda bina varken istatistik / simülasyon sekmelerinde) kadran tasarımı özetler
    const KD = App.kentDesign, KU = ui.kentDsn;
    if (KD && KU && (k.view === 'tasarim' || k.tab === 'istat' || k.tab === 'sim' || k.tab === 'tasarim')) {
      const kp = KD.of(state.project), cur = KD.cur(kp);
      if (cur.objs.length || k.view === 'tasarim') {
        const s = KU.statsOf(state, cur), tg = kp.targets, chk = App.kentDsn.checkTargets(s, tg), bad = chk.filter((x) => !x.ok);
        return {
          label: 'Emsal / hedef', percent: s.gfa && tg.far ? Math.round(Math.min(1.5, s.far / tg.far) * 100) : null,
          msg: cur.name + ' · ' + nf(s.buildings) + ' bina · ' + nf(s.gfa) + ' m² brüt · ' + nf(s.units) + ' daire',
          chips: [
            { label: 'Emsal', value: nf(s.far, 2), cls: 'dot' },
            { label: 'TAKS', value: nf(s.scr, 2), cls: 'dot' },
            { label: 'Kat', value: nf(s.floors, 1), cls: 'dot' },
            { label: 'Yeşil', value: '%' + nf(s.green * 100), cls: 'dot' },
          ],
          issues: s.gfa ? bad.length : 0, issuesText: bad.map((x) => x.label).join(', '), onIssues: () => ctl().kentSet({ tab: 'istat' }),
        };
      }
    }
    if (!d || !m) return { label: 'Taban alanı oranı', percent: null, msg: k.busy ? k.busy.msg : 'Haritadan bir alan seçip paftayı oluşturun', chips: [], issues: 0 };
    return {
      label: 'Taban alanı oranı', percent: Math.round(m.coverage * 100),
      msg: nf(m.count) + ' bina · ' + d.meta.w + '×' + d.meta.h + ' m · ' + nf(m.ha, 1) + ' hektar',
      chips: [
        { label: 'Bina', value: nf(m.count), cls: 'dot' },
        { label: 'Yoğunluk', value: nf(m.far, 2), cls: 'dot' },
        { label: 'Ort. yükseklik', value: nf(m.meanHeight, 1) + ' m', cls: 'dot' },
        { label: 'Yeşil', value: '%' + nf(m.green * 100), cls: 'dot' },
      ],
      issues: 0, issuesText: '', onIssues: null,
    };
  };

  /* ---------------- sol panel: Konum ---------------- */
  function konumTab(state, k) {
    const c = ctl(), d = kent.dims(k);
    const poly = kent.polyOf(k); // serbest biçimli alan
    const free = !!poly || d.w !== k.size || d.h !== Math.round(k.size * k.ratio); // köşeden boyutlandırılmış
    const res = k.results;
    return [
      ui.section('Konum', h('div', { class: 'sec-box' },
        h('label', { class: 'sr', for: 'kent-q' }, 'Adres, mahalle, şehir ya da koordinat'),
        h('input', { id: 'kent-q', class: 'inp', type: 'search', autocomplete: 'off', placeholder: 'örn. Kaleiçi, Edirne', value: k.q, keep: true,
          oninput: (e) => c.kentQuery(e.target.value), onkeydown: (e) => { if (e.key === 'Enter') c.kentQuery(e.target.value, true); } }),
        k.searching ? note('Aranıyor…') : null,
        res && !res.length ? note('Sonuç bulunamadı. Haritayı sürükleyerek de konum seçebilirsiniz.') : null,
        res && res.length ? h('ul', { class: 'kent-res' }, res.map((r, i) => h('li', { key: i },
          h('button', { type: 'button', class: 'kent-res-b', onclick: () => c.kentPick(r) }, h('b', {}, r.name), h('span', {}, r.label))))) : null,
        note(k.lat.toFixed(5) + '° K, ' + k.lon.toFixed(5) + '° D', 'mono')), null, 'kloc'),
      ui.section('Çalışma alanı', h('div', { class: 'sec-box' },
        ui.segmented({ label: 'Çalışma alanı', wide: true, value: k.bounded ? 'sinirli' : 'sinirsiz', options: [{ v: 'sinirsiz', label: 'Sınırsız', title: 'Çerçeve yok: harita her yöne uzanır, mevcut doku gezdikçe yüklenir' }, { v: 'sinirli', label: 'Sınırlı alan', title: 'Çerçeveyle seçilen alan: pafta, özet ve ölçekli çıktılar' }], onchange: (v) => c.kentBounded(v === 'sinirli') }),
        ui.fld2('Altlık', ui.segmented({ label: 'Tasarım ve 3B altlığı', wide: true, value: k.base3 || 'sokak', options: [{ v: 'sokak', label: 'Sokak' }, { v: 'uydu', label: 'Uydu' }, { v: 'yok', label: 'Yok' }], onchange: (v) => { c.kentSet({ base3: v }); c.kentBase(v === 'yok' ? 'sokak' : v); if (c.kentDsnCtxDirty) c.kentDsnCtxDirty(); if (c.kent3dBase) c.kent3dBase(v); } })),
        ui.fld2('Arazi', ui.segmented({ label: '3B arazi', wide: true, value: k.terrain ? 'acik' : 'duz', options: [{ v: 'acik', label: 'Topoğrafya', title: '3B zemin kotlu; binalar ve tasarım araziye oturur' }, { v: 'duz', label: 'Düz', title: 'Düz zemin (kot 0)' }], onchange: (v) => { c.kentSet({ terrain: v === 'acik' }); if (c.kent3dBase) c.kent3dBase(); if (c.kentDsnDraw) c.kentDsnDraw(); } })),
        !k.terrain ? null : ui.fld2('Abartma', ui.segmented({ label: 'Düşey abartma', wide: true, value: String(k.exag || 1), options: [{ v: '1', label: '1×' }, { v: '1.5', label: '1,5×' }, { v: '2', label: '2×' }, { v: '3', label: '3×' }], onchange: (v) => { c.kentSet({ exag: Number(v) }); if (c.kent3dBase) c.kent3dBase(); } })),
        ui.fld2('Eş yükselti', ui.segmented({ label: 'Eş yükselti eğrileri', wide: true, value: k.contours ? 'acik' : 'kapali', options: [{ v: 'acik', label: 'Göster' }, { v: 'kapali', label: 'Gizle' }], onchange: (v) => { c.kentSet({ contours: v === 'acik' }); if (c.kentDsnDraw) c.kentDsnDraw(); } })),
        ui.fld2('Eğim', ui.segmented({ label: 'Eğim haritası', wide: true, value: k.slope ? 'acik' : 'kapali', options: [{ v: 'acik', label: 'Göster', title: 'Tasarım görünümünde eğim sınıfları: %0–5 · 5–10 · 10–20 · 20–30 · 30+' }, { v: 'kapali', label: 'Gizle' }], onchange: (v) => { c.kentSet({ slope: v === 'acik' }); if (c.kentDsnDraw) c.kentDsnDraw(); } })),
        note('Arazi: Mapzen Terrarium yükseklik karoları (SRTM vb., ≈7–30 m çözünürlük). Eğri aralığı görünen kot farkına göre kendiliğinden seçilir; imleç kotu için Görünüm ▸ Koordinat açılabilir. Ölç aracıyla (M) çizilen çizginin kesit profili, seçili nesnenin zemin kotu panelde görünür.'),
        note(k.bounded ? 'Sınırlı alan: aşağıdaki çerçeveyle seçilen alanın verisi kullanılır; pafta, alan özeti ve ölçekli çıktılar bu alana göredir. Tasarım ve 3B yine sınırsız altlık üzerindedir.' : 'Sınırsız: çerçeve yoktur; harita her yöne uzanır, kaydırdıkça ve yakınlaştırdıkça mevcut binalar parça parça yüklenir (görünüm 3 km\'den genişken yalnızca harita görünür). Pafta ve alan özeti için “Sınırlı alan”a geçin.')), null, 'kmode2'),
      !k.bounded ? null : ui.section('Alan', h('div', { class: 'sec-box' },
        // haritada köşeden boyutlandırılınca ölçü serbest olur: listede "Serbest" görünür, hazır seçime dönülebilir
        ui.fld2('Genişlik', h('select', { id: 'kent-size', class: 'inp', value: free ? 'free' : String(k.size), onchange: (e) => { if (e.target.value !== 'free') c.kentArea({ size: Number(e.target.value) }); } },
          free ? h('option', { key: 'free', value: 'free' }, poly ? 'Serbest biçim · ' + poly.length + ' köşe' : 'Serbest · ' + nf(d.w) + ' × ' + nf(d.h) + ' m') : null,
          kent.SIZES.map((s) => h('option', { key: s, value: String(s) }, s + ' m')))),
        ui.fld2('Oran', ui.segmented({ label: 'Pafta oranı', wide: true, value: free ? null : k.ratio, options: kent.RATIOS, onchange: (v) => c.kentArea(free ? { size: Math.min(3000, Math.max(100, Math.round(d.w / 10) * 10)), ratio: v } : { ratio: v }) })),
        note(poly
          ? 'Çizilecek alan: serbest biçim, ' + poly.length + ' köşe (dış kutu ' + nf(d.w) + ' × ' + nf(d.h) + ' m). Haritada köşeleri ayrı ayrı çekin, kenardaki + ile köşe ekleyin, köşeye çift tıklayarak silin. Veri dış kutu olarak indirilip alana göre kesilir.'
          : 'Çizilecek alan: ' + nf(d.w) + ' × ' + nf(d.h) + ' m · ' + nf(d.w * d.h / 10000, 2) + ' ha. Haritada çerçeveyi sürükleyerek taşıyın, köşe ve kenarlarından boyutlandırın; serbest biçim (üçgen, asimetrik) için haritadaki kilidi açın.'),
        ui.btn(k.has ? 'Paftayı yeniden oluştur' : 'Paftayı oluştur', { icon: 'target', cls: 'btn-primary btn-wide', onclick: () => c.kentGenerate(), disabled: !!k.busy })), d.w + '×' + d.h, 'karea'),
    ];
  }

  /* ---------------- sol panel: Görünüm ---------------- */
  function swatch(id, st, on) {
    const bld = st.bld === 'none' ? st.bldStroke : st.bld;
    return h('button', { key: id, type: 'button', class: 'kent-sw' + (on ? ' on' : ''), 'aria-pressed': String(on), title: st.ad, onclick: () => ctl().kentStyle(id) },
      h('span', { class: 'kent-sw-c', 'aria-hidden': 'true' },
        h('i', { style: { background: st.bg } }), h('i', { style: { background: bld } }), h('i', { style: { background: st.water } })),
      h('span', { class: 'kent-sw-l' }, st.ad));
  }
  function gorunumTab(state, k) {
    const c = ctl(), eng = rt.eng;
    const cur = kent.MODES.find((m) => m[0] === k.mode) || kent.MODES[0];
    return [
      ui.section('Harita türü', h('div', { class: 'sec-box' },
        h('div', { class: 'kent-chips', role: 'group', 'aria-label': 'Harita türü' },
          kent.MODES.map((m) => h('button', { key: m[0], type: 'button', class: 'sgm-b kent-chip' + (m[0] === k.mode ? ' on' : ''), 'aria-pressed': String(m[0] === k.mode), onclick: () => c.kentMode(m[0]) }, m[1]))),
        note(cur[2])), null, 'kmode'),
      ui.section('Pafta stili', h('div', { class: 'sec-box' },
        eng ? h('div', { class: 'kent-sws' }, Object.keys(eng.STYLES).map((id) => swatch(id, eng.STYLES[id], id === k.style))) : note('Stiller yükleniyor…')), null, 'kstyle'),
      ui.section('Katmanlar', h('div', { class: 'sec-box' },
        h('div', { class: 'tgl-row' }, kent.LAYERS.map((l) => ui.toggle({ label: l[1], on: !!k.layers[l[0]], onclick: () => c.kentLayer(l[0]) }))),
        k.layers.topo && rt.data && !(rt.site && rt.site.terrain) ? note(rt.site ? 'Yükseklik verisi alınamadı.' : 'Yükseklik verisi yükleniyor…') : null), null, 'klayers'),
    ];
  }

  /* ---------------- sol panel: Dışa aktar ---------------- */
  function aktarTab(state, k) {
    const c = ctl(), m = rt.data ? rt.data.meta : kent.dims(k);
    const dsn = App.kentDesign ? App.kentDesign.cur(App.kentDesign.of(state.project)).objs.filter((o) => !o.hide).length : 0;
    const off = (!k.has && !dsn) || !!k.busy;
    return [
      App.kentDesign ? ui.section('Tasarım', h('div', { class: 'sec-box' },
        h('div', { class: 'kent-exp' },
          h('button', { type: 'button', class: 'btn kent-exp-b', disabled: !dsn, title: 'İstatistikler, hedefler, bina listesi, daire karması', onclick: () => c.kentStatsXlsx() }, h('b', {}, 'Excel'), h('span', {}, 'istatistik')),
          h('button', { type: 'button', class: 'btn kent-exp-b', disabled: !dsn || !c.kentFizPdf, title: 'Ön fizibilite raporu: A4, resmî biçim, diyagramlı', onclick: () => c.kentFizPdf() }, h('b', {}, 'PDF'), h('span', {}, 'fizibilite')),
          h('button', { type: 'button', class: 'btn kent-exp-b', disabled: !dsn || !c.kentFizXlsx, title: 'Maliyet, gelir ve nakit akışı (formüllü)', onclick: () => c.kentFizXlsx() }, h('b', {}, 'Excel'), h('span', {}, 'fizibilite')),
          h('button', { type: 'button', class: 'btn kent-exp-b', disabled: !dsn, title: 'Tasarım binaları: bina, kat ve kat kütleleri', onclick: () => c.kentIfc() }, h('b', {}, 'IFC'), h('span', {}, 'BIM · IFC4'))),
        note(dsn ? 'Aşağıdaki pafta (SVG, PDF, PNG), DXF, GeoJSON ve 3B (OBJ, SketchUp, STL) çıktıları açık senaryonun tasarımını da içerir; yıkılan mevcut binalar çıkarılır.' : 'Tasarım sekmesinde nesne çizince burada Excel ve IFC çıktısı açılır.')), null, 'kexp-dsn') : null,
      ui.section('Dışa aktar', h('div', { class: 'sec-box' },
        ui.fld2('PDF ölçeği', h('select', { id: 'kent-scale', class: 'inp', value: String(k.scale), onchange: (e) => c.kentSet({ scale: Number(e.target.value) }) },
          kent.SCALES.map((s) => { const big = Math.max(m.w, m.h) * 1000 / s > kent.PDF_MAX_MM; return h('option', { key: s, value: String(s), disabled: big && s !== k.scale }, '1:' + s + (big ? ' — bu alan için sayfa çok büyük' : '')); })),
          Math.max(m.w, m.h) * 1000 / k.scale > kent.PDF_MAX_MM
            ? 'Bu ölçekte sayfa ' + Math.round(m.w * 1000 / k.scale) + ' × ' + Math.round(m.h * 1000 / k.scale) + ' mm olur; PDF en çok ' + kent.PDF_MAX_MM + ' mm olabilir. Alanı küçültün ya da ölçeği büyütün.'
            : 'PDF sayfası: ' + Math.round(m.w * 1000 / k.scale) + ' × ' + Math.round(m.h * 1000 / k.scale) + ' mm'),
        h('div', { class: 'kent-exp' }, kent.EXPORTS.map((x) => h('button', { key: x[0], type: 'button', class: 'btn kent-exp-b', disabled: off, title: x[1] + ' · ' + x[2], onclick: () => c.kentExport(x[0]) },
          h('b', {}, x[1]), h('span', {}, x[2])))),
        note(k.has ? 'Pafta çıktıları (SVG, PDF, PNG) ekrandaki harita türü ve stille iner. Model birimi metredir. SketchUp: .dae dosyasını Dosya › İçe aktar ile açın.' : 'Dışa aktarmak için önce paftayı oluşturun.')), null, 'kexp'),
      ui.section('Veri kaynakları', h('div', { class: 'sec-box' },
        note('Binalar: Overture Maps ve GlobalBuildingAtlas (TU Münih). Yol, su ve yeşil: Overture Maps, © OpenStreetMap katkıcıları. İklim, yükseklik ve hava: Open-Meteo. Deprem: USGS.'),
        note('Bina yükseklikleri uydu görüntüsünden kestirilir ve ticari olmayan kullanım lisansıyla yayımlanmıştır; kesin ölçü gereken işlerde yerinde doğrulayın.')), null, 'ksrc'),
    ];
  }

  K.sidebar = function (state) {
    const k = kent.of(state), c = ctl();
    const tabs = ui.tabsBar([
      { id: 'konum', label: 'Konum' },
      { id: 'gorunum', label: 'Görünüm' },
      { id: 'tasarim', label: 'Tasarım' },
      { id: 'istat', label: 'İstatistik' },
      { id: 'sim', label: 'Simülasyon' },
      { id: 'fiz', label: 'Fizibilite' },
      { id: 'aktar', label: 'Dışa aktar' },
    ], k.tab, (id) => { c.kentSet({ tab: id }); if ((id === 'tasarim' || id === 'istat') && k.view !== 'tasarim' && k.view !== 'model') c.kentView('tasarim'); });
    const KU = ui.kentDsn;
    const body = k.tab === 'gorunum' ? gorunumTab(state, k) : k.tab === 'aktar' ? aktarTab(state, k) : k.tab === 'tasarim' && KU ? KU.tasarimTab(state) : k.tab === 'istat' && KU ? KU.istatistikTab(state) : k.tab === 'sim' && KU ? KU.simTab(state) : k.tab === 'fiz' && ui.kentFiz ? ui.kentFiz.tab(state) : konumTab(state, k);
    return ui.sideShell('sb-kent', 'Kent dokusu paneli', tabs, body);
  };

  /* ---------------- alan özeti ---------------- */
  const dot = (color, label) => h('span', { class: 'kent-lg' }, h('i', { class: 'kent-dot', style: { background: color } }), label);
  function metric(label, value, sub) {
    return h('div', { class: 'kent-metric', key: label }, h('span', { class: 'kent-mk' }, label), h('b', { class: 'kent-mv' }, value), h('span', { class: 'kent-ms' }, sub));
  }
  function ozet(state, k) {
    const eng = rt.eng, S = eng.Site, m = rt.data.meta, bm = rt.metrics, st = rt.site;
    const cl = st && st.climate, t = st && st.terrain;
    const wait = st ? 'veri alınamadı' : 'yükleniyor…';
    const pills = [];
    if (cl) pills.push(cl.koppen.code + ' · ' + cl.koppen.ad, nf(cl.tMean, 1) + ' °C ortalama, ' + nf(cl.rain) + ' mm yağış', 'Hakim rüzgar ' + cl.wind.top);
    pills.push('Yazın ' + S.fmtHours(S.dayLength(m.lat, 172)) + ' gün ışığı');
    if (t) pills.push('Deniz seviyesinden ' + nf(t.center) + ' m');
    if (!st) pills.push('İklim ve arazi verisi yükleniyor…');
    return h('div', { class: 'kent-oz' },
      h('header', { class: 'kent-oz-head' },
        h('h2', { class: 'kent-oz-title' }, k.name || 'Seçili alan'),
        h('span', { class: 'kent-oz-coord mono' }, m.lat.toFixed(4) + ', ' + m.lon.toFixed(4) + ' · ' + m.w + '×' + m.h + ' m')),
      h('div', { class: 'kent-pills' }, pills.map((p, i) => h('span', { key: i, class: 'kent-pill' }, p))),
      h('div', { class: 'kent-cards' },
        h('section', { class: 'kent-card kent-card-wide' }, h('h3', { class: 'panel-title' }, 'İklim' + (cl ? ', ' + cl.year : '')),
          cl ? h('div', { class: 'kent-chart', html: S.climateChart(cl) }) : note(wait),
          cl ? h('div', { class: 'kent-lgs' }, dot('#D8432B', 'Ortalama sıcaklık'), dot('#F4B8A6', 'Günlük aralık'), dot('#BFD3F7', 'Yağış')) : null),
        h('section', { class: 'kent-card' }, h('h3', { class: 'panel-title' }, 'Rüzgar gülü'),
          cl ? h('div', { class: 'kent-chart', html: S.windRose(cl.wind) }) : note(wait),
          cl ? note('Çoğunlukla ' + cl.wind.top + ' yönünden (günlerin %' + nf(cl.wind.topShare * 100) + ' kadarı). Günlük en yüksek hız ortalaması ' + nf(cl.wind.peak) + ' km/sa.') : null),
        h('section', { class: 'kent-card' }, h('h3', { class: 'panel-title' }, 'Güneş yolu'),
          h('div', { class: 'kent-chart', html: S.sunDiagram(m.lat) }),
          h('div', { class: 'kent-lgs' }, dot('#D8432B', '21 Haziran'), dot('#E89B3C', 'Ekinoks'), dot('#2F62D9', '21 Aralık')))),
      h('div', { class: 'kent-metrics' },
        metric('Yapılaşma', nf(bm.count) + ' bina', nf(bm.ha, 1) + ' hektarda'),
        metric('Taban alanı oranı', '%' + nf(bm.coverage * 100), 'TAKS benzeri, alanın tamamına göre'),
        metric('Yapı yoğunluğu', nf(bm.far, 2), 'KAKS benzeri (toplam kat alanı / alan)'),
        metric('Ortalama bina yüksekliği', nf(bm.meanHeight, 1) + ' m', 'en yüksek ' + nf(bm.maxHeight) + ' m'),
        metric('Yeşil alan', '%' + nf(bm.green * 100), 'park, koru ve çim alanlar'),
        metric('Yol ağı', nf(bm.roadKm, 1) + ' km', bm.stops + ' durak'),
        metric('İklim tipi', cl ? cl.koppen.code : '—', cl ? cl.koppen.ad : wait),
        metric('Isıtma · soğutma', cl ? nf(cl.hdd) + ' · ' + nf(cl.cdd) : '—', cl ? 'derece-gün, 18 °C taban' : wait),
        metric('Güneş enerjisi', cl ? nf(cl.solar) + ' kWh/m²' : '—', cl ? 'yıllık, yatay yüzeyde' : wait),
        metric('Arazi', t ? nf(t.relief) + ' m kot farkı' : '—', t ? 'en dik eğim %' + nf(t.grade, 1) + ', zemin ' + nf(t.min) + '–' + nf(t.max) + ' m' : wait),
        metric('Hava kalitesi', st && st.air ? nf(st.air.pm25, 1) + ' µg/m³' : '—', st && st.air ? 'PM2.5, son 92 gün · DSÖ kılavuzunun ' + nf(st.air.pm25 / 5, 1) + ' katı' : wait),
        metric('Deprem geçmişi', st && st.quakes ? nf(st.quakes.count) + ' deprem' : '—', st && st.quakes ? '100 km içinde, M4.5+, 1976 sonrası' : wait)),
      note('Oranlar çizilen alanın tamamına göre hesaplanır; imar durumu yerine geçmez. Bina verisi: ' + m.source + '.'));
  }

  /* ---------------- pafta ---------------- */
  K.board = function (state, d) {
    const k = kent.of(state), c = ctl(), stream = !!(rt.data && rt.data.meta.stream), has = !!rt.data && !stream, view = k.view;
    const cls = (id) => 'kent-view kent-' + id + (view === id ? ' on' : '');
    let overlay = null;
    if (k.busy) {
      overlay = ui.emptyCard(k.busy.title || 'Hazırlanıyor', k.busy.msg || '', [
        h('div', { class: 'kent-bar', role: 'progressbar', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.round((k.busy.frac || 0) * 100) }, h('i', { style: { width: Math.round((k.busy.frac || 0) * 100) + '%' } }))], 'kent-busy');
    } else if (!has && view !== 'map' && view !== 'tasarim' && !(view === 'model' && App.kentDesign && App.kentDesign.cur(App.kentDesign.of(state.project)).objs.length)) {
      overlay = ui.emptyCard('Önce bir alan seçin', 'Haritada konumu bulun, çerçeveyi arsanın üzerine getirin ve paftayı oluşturun.', [
        ui.btn('Haritaya dön', { icon: 'pin', cls: 'btn-primary', onclick: () => c.kentView('map') })]);
    }
    const stage = h('div', { class: 'kent-slot' },
      h('div', { key: 'kv-map', class: cls('map'), ref: (el) => c.kentMapRef(el) }),
      h('div', { key: 'kv-plan', class: cls('plan'), ref: (el) => { rt.planEl = el; }, onwheel: c.kentWheel, onpointerdown: c.kentDown, onpointermove: c.kentDrag, onpointerup: c.kentUp, onpointercancel: c.kentUp },
        h('div', { class: 'kent-paper', ref: (el) => { rt.paperEl = el; c.kentApplyPZ(); }, html: rt.svg || '' })),
      h('div', { key: 'kv-model', class: cls('model'), 'data-tool': k.dtool, ref: (el) => c.kentModelRef(el) }),
      h('div', { key: 'kv-ozet', class: cls('ozet') }, view === 'ozet' && has && rt.eng ? ozet(state, k) : null),
      h('div', { key: 'kv-dsn', class: 'kent-view kent-dsn' + (view === 'tasarim' ? ' on' : ''), tabindex: '0', 'aria-label': 'Tasarım çizim alanı', ref: (el) => c.kentDsnRef(el) }),
      view === 'tasarim' && ui.kentDsn ? h('div', { key: 'kv-dsn-ui', class: 'kd-ui' }, ui.kentDsn.palette(state), ui.kentDsn.hint(state), ui.kentDsn.legend(state), ui.kentDsn.keys(state)) : null,
      view === 'model' && ui.kentDsn ? h('div', { key: 'kv-3d-ui', class: 'kd-ui kd-ui-3d' }, ui.kentDsn.palette(state), ui.kentDsn.hint(state), ui.kentDsn.legend(state), ui.kentDsn.keys(state)) : null,
      ui.kentAi ? h('div', { key: 'kv-ai', class: 'ka-wrap' }, ui.kentAi.panel(state)) : null,
      ui.kentRender ? h('div', { key: 'kv-rn', class: 'ka-wrap' }, ui.kentRender.viewer(state), ui.kentRender.panel(state)) : null,
      ui.kentFiz ? h('div', { key: 'kv-fz', class: 'ka-wrap' }, ui.kentFiz.viewer(state)) : null,
      overlay);

    const m = has ? rt.data.meta : null;
    const hint = view === 'map' ? 'Çerçeveyi sürükleyerek taşıyın, köşelerinden boyutlandırın · Ölç ile uzunluk ve alan ölçün · “Paftayı oluştur” ile veriyi indirin'
      : view === 'plan' ? 'Tekerlek ile yakınlaştırın, sürükleyerek kaydırın · harita türü ve stil sol panelde'
        : view === 'model' ? 'Sol tuş: döndür · sağ tuş: kaydır · tekerlek: yakınlaştır · tasarım nesneleri ve simülasyon renkleri 3B\'de de görünür'
          : view === 'tasarim' ? 'Proje sınırı, üretim zonu, bina, park, yol, otopark ve ağaç çizin · Tasarım, İstatistik ve Simülasyon sekmeleri sol panelde'
          : 'İklim, arazi ve yapılaşma özeti seçili alan için hesaplanır';
    return ui.boardPage(state, d, {
      label: 'Kent dokusu paftası',
      stage: stage,
      scale: stream ? 'Sınırsız · ' + nf(rt.data.buildings.length) + ' mevcut bina yüklü' : m ? nf(rt.data.buildings.length) + ' bina · ' + m.w + '×' + m.h + ' m' : 'Alan seçilmedi',
      foot: h('p', { class: 'board-hint' }, hint),
      tools: [
        { k: 'seg', label: 'Görünüm', value: view, options: [{ v: 'map', label: 'Harita' }, { v: 'plan', label: 'Pafta' }, { v: 'tasarim', label: 'Tasarım' }, { v: 'model', label: '3B' }, { v: 'ozet', label: 'Özet' }], onchange: (v) => c.kentView(v) },
        { k: 'sep' },
        { k: 'btn', label: has ? 'Yeniden oluştur' : 'Paftayı oluştur', icon: 'target', strong: true, onclick: () => { if (!k.bounded && c.kentDsnCenter && view !== 'map') { const cc = c.kentDsnCenter(); c.kentSet({ lat: cc.lat, lon: cc.lon }); setTimeout(() => c.kentGenerate(), 0); } else c.kentGenerate(); }, disabled: !!k.busy, title: k.bounded ? 'Çerçevedeki alanın verisini indir ve çiz' : 'Görünümün ortasında, Konum sekmesindeki ölçüde sınırlı bir alan aç: pafta, alan özeti ve ölçekli çıktılar' },
        view === 'plan' ? { k: 'icon', label: 'Sığdır', icon: 'expand', onclick: () => c.kentFit(), disabled: !has, title: 'Paftayı ekrana sığdır' } : null,
        view === 'tasarim' ? { k: 'icon', label: 'Nesnelere sığdır', icon: 'expand', onclick: () => c.kentDsnFit('obj'), title: 'Nesnelere sığdır (F)' } : null,
        view === 'tasarim' ? { k: 'icon', label: 'Bağlama sığdır', icon: 'fit', onclick: () => c.kentDsnFit('scene'), title: 'Bütün bağlam alanına sığdır' } : null,
        view === 'tasarim' ? { k: 'icon', label: 'Bütün zonlarda üret', icon: 'spark', onclick: () => c.kentGenAll(), title: 'Bütün üretim zonlarında binaları yeniden üret' } : null,
        view === 'tasarim' ? { k: 'icon', label: 'Kısayollar', icon: 'help', onclick: () => c.kentSet({ keys: !k.keys }), pressed: !!k.keys, title: 'Klavye kısayolları (?)' } : null,
        view === 'model' ? { k: 'btn', label: 'Aksonometrik', icon: 'cube', onclick: () => c.kentAxo(), disabled: !has, pressed: !!k.axo, title: 'Perspektif / aksonometrik' } : null,
        view === 'model' ? { k: 'icon', label: 'Görünümü sıfırla', icon: 'reset', onclick: () => c.kentReset3d(), disabled: !has, title: 'Kamerayı başlangıç konumuna al' } : null,
        view === 'model' ? { k: 'icon', label: 'Görüntü al', icon: 'copy', onclick: () => c.kentShot(), disabled: !has, title: '3B görünümü PNG olarak indir' } : null,
        { k: 'sep' },
        { k: 'btn', label: 'Dışa aktar', icon: 'download', onclick: () => c.kentSet({ tab: 'aktar' }), disabled: !has, title: 'SVG, PDF, PNG, DXF, OBJ, SketchUp, STL, GeoJSON' },
        ui.kentAi ? ui.kentAi.button(state) : null,
        ui.kentRender ? ui.kentRender.button(state) : null,
      ],
    });
  };
})();
