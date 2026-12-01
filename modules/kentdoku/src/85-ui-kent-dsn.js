/* ==========================================================================
   85-ui-kent-dsn.js — Kent Dokusu tasarım katmanının arayüzü
   --------------------------------------------------------------------------
   • palette(state)   paftanın solunda yüzen cam araç çubuğu (seç, kaydır, çizim araçları, referans görsel)
   • tasarimTab       senaryo şeridi + seçili nesnenin özellikleri (ya da nesne listesi)
   • istatistikTab    senaryo istatistikleri, hedefler ve denetimi, daire karması, işlev dağılımı,
                      istatistik zonları, senaryo karşılaştırma (fark görünümü), Excel çıktısı
   • simTab           güneş ve gölge (mevsim, tarih, saat), doğrudan güneş saati, VSC, yol gürültüsü
   • legend / keys    renk açıklaması ve klavye kısayolları kartı
   Bileşenler uygulamanın ortak denetimlerini (ui.section, ui.fld2, ui.segmented, ui.toggle, ui.btn) kullanır.
   ========================================================================== */
(function () {
  const App = window.App;
  const h = App.h;
  const ui = App.ui;
  const kent = App.kent;
  const rt = kent.rt;
  const D = App.kentDsn, G = D.G, KD = App.kentDesign, SUN = App.kentSun;
  const ctl = () => App.ctl;
  const KU = (ui.kentDsn = {});

  const nf = (v, d) => Number(v || 0).toLocaleString('tr-TR', { maximumFractionDigits: d || 0, minimumFractionDigits: d || 0 });
  const note = (t, cls) => h('p', { class: 'note' + (cls ? ' ' + cls : '') }, t);
  const P = (state) => KD.of(state.project);

  /* ---------------- ikonlar (24×24, çizgi) ---------------- */
  const IC = {
    select: 'M5 3l13 7.5-6 1.5 3.5 6.5-2.5 1.3-3.5-6.6L5 18z',
    pan: 'M12 3v18M3 12h18M12 3l-3 3M12 3l3 3M12 21l-3-3M12 21l3-3M3 12l3-3M3 12l3 3M21 12l-3-3M21 12l-3 3',
    site: 'M4 6l7-3 9 4-2 12-11 2-3-9z',
    zone: 'M4 4h16v16H4zM4 12h16M12 4v16',
    bld: 'M5 21V8l7-4 7 4v13M9 21v-5h6v5M9 10h2M13 10h2M9 13h2M13 13h2',
    park: 'M12 3c-3 0-5 2.5-5 5.5 0 2.5 2 4.5 4 5V21h2v-7.5c2-.5 4-2.5 4-5C17 5.5 15 3 12 3z',
    parking: 'M5 3h14v18H5zM9.5 16V8h3.2a2.4 2.4 0 010 4.8H9.5',
    road: 'M8 3L5 21M16 3l3 18M12 4v3M12 10v4M12 17v3',
    tree: 'M12 2.5a6 6 0 00-6 6c0 3.3 2.7 6 6 6s6-2.7 6-6a6 6 0 00-6-6zM12 14.5V21',
    treeline: 'M5 9a3 3 0 106 0 3 3 0 00-6 0M13 9a3 3 0 106 0 3 3 0 00-6 0M8 12v8M16 12v8M3 20h18',
    stat: 'M4 4h16v16H4zM8 16v-4M12 16V8M16 16v-6',
    demo: 'M5 5l14 14M19 5L5 19M4 9V4h5M20 15v5h-5',
    ref: 'M4 5h16v14H4zM4 15l5-5 4 4 3-3 4 4M15 9h.01',
    measure: 'M3 17L17 3l4 4L7 21zM7 13l2 2M10 10l2 2M13 7l2 2',
  };
  function ico(name) { return h('svg', { viewBox: '0 0 24 24', width: 18, height: 18, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.9, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' }, h('path', { d: IC[name] || IC.select })); }

  /* ---------------- araç çubuğu ---------------- */
  KU.palette = function (state) {
    const k = kent.of(state), c = ctl();
    const T = kent.DTOOLS || {};
    const btn = (id, label, key) => h('button', { key: id, type: 'button', class: 'kd-tb' + (k.dtool === id ? ' on' : ''), 'aria-pressed': String(k.dtool === id), title: label + (key ? ' (' + key + ')' : ''), 'aria-label': label, onclick: () => c.kentTool(id) }, ico(id));
    return h('div', { class: 'kd-pal', role: 'toolbar', 'aria-label': 'Tasarım araçları' },
      btn('select', 'Seç', 'V'), btn('pan', 'Kaydır', 'Boşluk'),
      h('i', { class: 'kd-sep', 'aria-hidden': 'true' }),
      ['site', 'zone', 'bld', 'park', 'parking', 'road', 'tree', 'treeline', 'stat', 'demo'].map((id) => btn(id, T[id] ? T[id].label : id, T[id] ? T[id].key : '')),
      h('i', { class: 'kd-sep', 'aria-hidden': 'true' }),
      btn('measure', 'Ölç', 'M'),
      h('i', { class: 'kd-sep', 'aria-hidden': 'true' }),
      h('label', { class: 'kd-tb', title: 'Referans yükle (PDF, PNG, JPEG, WebP)', 'aria-label': 'Referans görsel ya da PDF yükle' }, ico('ref'),
        h('input', { type: 'file', accept: 'application/pdf,.pdf,image/png,image/jpeg,image/webp', class: 'sr', onchange: (e) => { c.kentRefUpload(e.target.files && e.target.files[0]); e.target.value = ''; } })));
  };

  /* işlev seçici: hazır + kullanıcı işlevleri, en sonda "Yeni işlev…" */
  function funcSel(label, value, onset) {
    const list = kent.funcList();
    return h('label', { class: 'fld2' }, h('span', { class: 'fld2-l' }, label),
      h('select', { class: 'inp', 'aria-label': label, value: value, onchange: (e) => {
        const v = e.target.value;
        if (v !== '__yeni') { onset(v); return; }
        const name = window.prompt('Yeni işlevin adı (ör. Otel, Spor, Kreş):', '');
        const id = name ? ctl().kentFuncNew(name) : null;
        if (id) onset(id); else e.target.value = value;
      } },
        list.map((f) => h('option', { key: f.id, value: f.id }, f.label)),
        h('option', { key: '__yeni', value: '__yeni' }, '+ Yeni işlev…')));
  }
  // seçili bina kullanıcı işlevindeyse: adı ve rengi (o işlevdeki bütün binalar için) düzenlenir
  function customFunc(id) {
    const f = (P(App.store.get()).funcs || []).find((x) => x.id === id);
    if (!f) return null;
    const c = ctl();
    return h('div', { class: 'kd-row kd-ufunc' },
      h('input', { class: 'inp', 'aria-label': 'İşlev adı', value: f.label, keep: true, maxlength: 40, onchange: (e) => { const v = e.target.value.trim(); if (v) c.kentFuncUpd(f.id, { label: v.slice(0, 40) }); } }),
      h('input', { type: 'color', class: 'kd-col', 'aria-label': 'İşlev rengi', value: f.color, keep: true, onchange: (e) => c.kentFuncUpd(f.id, { color: e.target.value }) }),
      ui.btn('', { icon: 'trash', title: 'İşlevi sil (binaları Konut olur)', onclick: () => { if (window.confirm('“' + f.label + '” işlevi silinsin mi? Bu işlevdeki binalar Konut olur.')) c.kentFuncDel(f.id); } }));
  }
  // bina aracının hazır biçimleri (küçük önizlemeli düğmeler)
  function shapeIcon(id) {
    const r = D.shapeAt(id, [0, 0], 0, 0, 0);
    if (!r) return h('svg', { viewBox: '0 0 24 24', width: 22, height: 22, 'aria-hidden': 'true' }, h('path', { d: 'M5 18l3-11 9 2 2 8z', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.6, 'stroke-dasharray': '2 2' }));
    const all = r.pts.concat.apply(r.pts, r.holes || []), b = G.bbox(all), sc = 18 / Math.max(b.x1 - b.x0, b.y1 - b.y0);
    const P2 = (pts) => 'M' + pts.map((q) => (12 + (q[0] - (b.x0 + b.x1) / 2) * sc).toFixed(1) + ' ' + (12 - (q[1] - (b.y0 + b.y1) / 2) * sc).toFixed(1)).join('L') + 'Z';
    return h('svg', { viewBox: '0 0 24 24', width: 22, height: 22, 'aria-hidden': 'true' }, h('path', { d: P2(r.pts) + (r.holes || []).map(P2).join(''), 'fill-rule': 'evenodd', fill: 'currentColor', 'fill-opacity': 0.22, stroke: 'currentColor', 'stroke-width': 1.4, 'stroke-linejoin': 'round' }));
  }
  KU.shapes = function (state) {
    const k = kent.of(state), c = ctl();
    if (k.dtool !== 'bld' || (k.view !== 'tasarim' && k.view !== 'model')) return null;
    return h('div', { class: 'kd-shapes', role: 'toolbar', 'aria-label': 'Bina biçimi' },
      D.SHAPES.map((s) => h('button', { key: s.id, type: 'button', class: 'kd-shp' + ((k.bshape || 'serbest') === s.id ? ' on' : ''), title: s.label + (s.fn ? ' · tıkla: ' + s.w + ' × ' + s.h + ' m, sürükle: kutuya sığdır (Shift oranı korur)' : ' · köşeleri tek tek çiz'), 'aria-pressed': String((k.bshape || 'serbest') === s.id), onclick: () => c.kentSet({ bshape: s.id }) }, shapeIcon(s.id), h('span', {}, s.label))));
  };

  /* araç ipucu şeridi (paftanın üstünde) */
  KU.hint = function (state) {
    const k = kent.of(state), T = kent.DTOOLS && kent.DTOOLS[k.dtool];
    let t;
    if (T) t = T.label + ': ' + T.hint + (T.kind === 'poly' ? ' Köşeleri tıklayın, çift tıklayın ya da Enter ile kapatın; boşlukta sürükleyince dikdörtgen.' : T.kind === 'line' ? ' Çift tıklama ya da Enter bitirir.' : '') + ' Esc vazgeçer.';
    else if (k.dtool === 'pan') t = 'Sürükleyerek kaydırın, tekerlekle yakınlaştırın.';
    else if (k.view === 'model') t = '3B: nesneye tıklayıp sürükleyerek taşıyın · koni tutamacıyla katı artırıp azaltın · köşe, kenar ve halka tutamaçlarıyla biçimlendirip döndürün · boşlukta sol tuş döndürür, sağ tuş kaydırır';
    else t = 'Nesneye tıklayın (Shift ekler), sürükleyerek taşıyın, köşelerden düzenleyin · boşlukta sürükleyince kutu seçimi · mevcut binaya tıklayıp tasarıma alabilir ya da yıkabilirsiniz · ? kısayollar';
    const sh = KU.shapes(state);
    if (sh) return h('div', { class: 'kd-hintw' }, h('div', { class: 'kd-hint' }, t + ' Hazır biçim seçiliyken tıklayınca biçim yerleşir, sürükleyince kutuya sığar.'), sh);
    return h('div', { class: 'kd-hint' }, t);
  };

  /* renk açıklaması */
  KU.legend = function (state) {
    const k = kent.of(state), sim = rt.simRes;
    let title, rows;
    if (sim && sim.kind === 'hours' && k.sim.kind === 'hours') { title = 'Doğrudan güneş (saat)'; rows = kent.dsnHoursLegend(sim.max); }
    else if (sim && sim.kind === 'vsc' && k.sim.kind === 'vsc') { title = 'Dikey gök bileşeni (VSC)'; rows = [[kent.dsnVscCol(30), '≥ %27 · iyi'], [kent.dsnVscCol(20), '%15–27 · orta'], [kent.dsnVscCol(10), '%5–15 · zayıf'], [kent.dsnVscCol(1), '< %5 · çok zayıf']]; }
    else {
      const by = k.colorBy;
      title = { func: 'Bina işlevi', floors: 'Kat adedi', height: 'Yükseklik', typ: 'Tipoloji', lvl: 'Ayrıntı düzeyi', area: 'Taban alanı', none: '' }[by];
      rows = kent.dsnLegend(by);
      // yalnızca kullanılanlar (işlev / tipoloji)
      if (by === 'func' || by === 'typ') {
        const objs = KD.cur(P(state)).objs.filter((o) => o.t === 'bld' && !o.hide);
        const used = new Set(objs.map((o) => (by === 'func' ? kent.dsnColor(o, 'func') : kent.dsnColor(o, 'typ'))));
        rows = rows.filter((r) => used.has(r[0]));
      }
    }
    if (!rows || !rows.length) return null;
    return h('div', { class: 'kd-legend' }, h('b', {}, title), rows.map((r, i) => h('span', { key: i }, h('i', { style: { background: r[0] } }), r[1])));
  };

  /* klavye kısayolları */
  KU.keys = function (state) {
    const k = kent.of(state);
    if (!k.keys) return null;
    const T = kent.DTOOLS || {};
    const row = (a, b) => h('div', { class: 'kd-key', key: a }, h('kbd', {}, a), h('span', {}, b));
    return h('div', { class: 'kd-keys', role: 'dialog', 'aria-label': 'Klavye kısayolları' },
      h('div', { class: 'kd-keys-h' }, h('b', {}, 'Klavye kısayolları'), h('button', { type: 'button', class: 'kd-x', 'aria-label': 'Kapat', onclick: () => ctl().kentSet({ keys: false }) }, '×')),
      h('div', { class: 'kd-keys-g' },
        row('V', 'Seç'), row('Boşluk + sürükle', 'Kaydır'), row('Tekerlek', 'Yakınlaştır'), row('F', 'Seçime / nesnelere sığdır'),
        Object.keys(T).map((id) => row(T[id].key, T[id].label)),
        row('Enter · çift tık', 'Çizimi bitir'), row('Backspace', 'Son köşeyi sil (çizerken)'), row('Esc', 'Vazgeç / seçimi bırak'), row('J', 'Seçili nesnelerin yakın köşelerini birleştir · sürüklerken basılı: güçlü mıknatıs'), row('Alt', 'Sürüklerken yapışmayı kapat'),
        row('Shift', 'Açıyı 15° adımla / seçime ekle'), row('Alt', 'Yapışmayı geçici kapat'),
        row('Delete', 'Seçileni sil'), row('Ctrl + D', 'Çoğalt'), row('Ctrl + A', 'Hepsini seç'), row('Ctrl + L', 'Kilitle / aç'), row('H', 'Gizle'),
        row('Oklar', '1 m kaydır (Shift: 10 m)'), row('Ctrl + Z / Y', 'Geri al / yinele')));
  };

  /* ---------------- ortak sayı girişi ---------------- */
  function num(label, value, o) {
    const id = 'kd-' + (o.id || label.replace(/[^a-z0-9]/gi, '').toLowerCase());
    return ui.fld2(label, h('div', { class: 'kd-numw' }, h('div', { class: 'kd-num' },
      h('input', { id: id, class: 'inp mono', type: 'number', inputmode: 'decimal', min: o.min, max: o.max, step: o.step || 1, value: value == null ? '' : String(Math.round(value * 100) / 100), disabled: !!o.disabled,
        onchange: (e) => { let v = parseFloat(String(e.target.value).replace(',', '.')); if (!isFinite(v)) return; if (o.min != null) v = Math.max(o.min, v); if (o.max != null) v = Math.min(o.max, v); o.set(v); } }),
      o.unit ? h('span', { class: 'kd-unit' }, o.unit) : null),
      // canlı kaydırıcı: sürükledikçe model güncellenir, bırakınca tek geri-al adımı (ctl.kentLive)
      o.min != null && o.max != null && o.slider !== false && !o.disabled ? h('input', { class: 'kd-rng', type: 'range', min: o.min, max: o.max, step: o.step || 1, value: value == null ? o.min : value, keep: true, 'aria-label': label,
        oninput: (e) => { const v = parseFloat(e.target.value); if (isFinite(v)) ctl().kentLive(() => o.set(v)); },
        onchange: () => ctl().kentLive(null, 'end') }) : null), o.hint);
  }
  function sel(label, value, options, set, hint) {
    return ui.fld2(label, h('select', { class: 'inp', value: value, onchange: (e) => set(e.target.value) }, options.map((x) => h('option', { key: x[0], value: x[0] }, x[1]))), hint);
  }
  function kv(rows) { return h('dl', { class: 'kd-kv' }, rows.filter(Boolean).map((r, i) => [h('dt', { key: 'a' + i }, r[0]), h('dd', { key: 'b' + i, class: 'mono' }, r[1])])); }

  /* ---------------- senaryo şeridi ---------------- */
  function scenBar(state) {
    const k = P(state), c = ctl(), cur = KD.cur(k);
    return ui.section('Senaryo', h('div', { class: 'sec-box' },
      h('div', { class: 'kd-scen' },
        h('select', { class: 'inp', 'aria-label': 'Açık senaryo', value: cur.id, onchange: (e) => c.kentScen('scenCur', { id: e.target.value }) },
          k.scen.map((s) => h('option', { key: s.id, value: s.id }, (s.fav ? '★ ' : '') + s.name + ' · ' + s.objs.filter((o) => o.t === 'bld').length + ' bina'))),
        h('button', { type: 'button', class: 'btn kd-ib' + (cur.fav ? ' on' : ''), title: cur.fav ? 'Favorilerden çıkar' : 'Favorilere ekle', 'aria-pressed': String(!!cur.fav), onclick: () => c.kentScen('scenFav', { id: cur.id }) }, cur.fav ? '★' : '☆')),
      h('input', { class: 'inp', 'aria-label': 'Senaryo adı', value: cur.name, keep: true, maxlength: 60, onchange: (e) => c.kentScen('scenRen', { id: cur.id, name: e.target.value }) }),
      h('div', { class: 'kd-row' },
        ui.btn('Kopyala', { icon: 'copy', onclick: () => c.kentScen('scenNew', { copy: true, name: cur.name + ' kopya' }), title: 'Açık senaryonun kopyasını oluştur' }),
        ui.btn('Yeni', { icon: 'plus', onclick: () => c.kentScen('scenNew', { keepSite: true }), title: 'Proje sınırını koruyarak boş senaryo oluştur' }),
        ui.btn('Sil', { icon: 'trash', onclick: () => { if (window.confirm('“' + cur.name + '” senaryosu silinsin mi?' + (k.scen.length <= 1 ? ' (Tek senaryo olduğu için yalnızca içi boşaltılır.)' : ''))) c.kentScen('scenDel', { ids: [cur.id] }); }, title: 'Senaryoyu sil' }))), k.scen.length + ' senaryo', 'kd-scen');
  }

  /* ---------------- nesne özellikleri ---------------- */
  function common(o) {
    const c = ctl();
    return h('div', { class: 'kd-common' },
      h('input', { class: 'inp', 'aria-label': 'Ad', value: o.name || '', keep: true, maxlength: 80, onchange: (e) => c.kentObj(o.id, { name: e.target.value.slice(0, 80) }) }),
      h('div', { class: 'kd-row' },
        ui.toggle({ label: o.lock ? 'Kilitli' : 'Kilitle', on: !!o.lock, onclick: () => c.kentToggle(o.id, 'lock') }),
        ui.toggle({ label: 'Gizle', on: !!o.hide, onclick: () => c.kentToggle(o.id, 'hide') }),
        ui.btn('', { icon: 'copy', title: 'Çoğalt (Ctrl+D)', onclick: () => c.kentDup() }),
        ui.btn('', { icon: 'trash', title: 'Sil (Delete)', onclick: () => c.kentDel(), disabled: !!o.lock })));
  }
  // zemin kotu (arazi verisi yüklüyse): kapalı biçimde köşeler + ağırlık merkezi, çizgide kesit eğimi
  function groundRows(o, closed) {
    if (!kent.terrainAt || !o.pts || !o.pts.length || kent.terrainAt(o.pts[0]) == null) return [];
    if (!closed) {
      if (o.pts.length < 2 || !kent.profileOf) return [];
      const pr = kent.profileOf(o.pts); if (!pr) return [];
      return [['Zemin kotu', nf(pr.lo, 1) + ' – ' + nf(pr.hi, 1) + ' m'], ['Eğim', 'ort. %' + nf(Math.abs(pr.avg), 1) + ' · en dik %' + nf(pr.steep, 1)]];
    }
    const pts = o.pts.concat([G.centroid(o.pts)]), z = pts.map((q) => kent.terrainAt(q)).filter((v) => v != null);
    if (!z.length) return [];
    const lo = Math.min.apply(null, z), hi = Math.max.apply(null, z), b = G.bbox(o.pts), dg = Math.hypot(b.x1 - b.x0, b.y1 - b.y0) || 1;
    return [['Zemin kotu', nf(lo, 1) + ' – ' + nf(hi, 1) + ' m'], ['Kot farkı', nf(hi - lo, 1) + ' m · ≈ %' + nf((hi - lo) / dg * 100, 1)]];
  }
  // ölçüyle boyutlandırma (nesnenin kendi yönünde): uzunluk, derinlik, açı; Oranı koru seçeneği
  function dimsRow(o) {
    if (!o.pts || o.pts.length < 3 || o.lock || o.t === 'ref' || !kent.dsnDims) return null;
    const c = ctl(), d = kent.dsnDims(o), keep = !!(kent.rt.ed && kent.rt.ed.keepRatio);
    return h('div', { class: 'kd-dims' },
      num('Uzunluk', Math.round(d.L * 10) / 10, { min: 1, max: 2000, step: 0.5, unit: 'm', set: (v) => c.kentDims(o.id, { L: v, keep: keep }) }),
      num('Derinlik', Math.round(d.D * 10) / 10, { min: 1, max: 2000, step: 0.5, unit: 'm', set: (v) => c.kentDims(o.id, { D: v, keep: keep }) }),
      num('Açı', Math.round(d.ang * 10) / 10, { min: 0, max: 180, step: 1, unit: '°', set: (v) => c.kentDims(o.id, { ang: v }) }),
      ui.toggle({ label: 'Oranı koru', on: keep, onclick: () => { kent.rt.ed.keepRatio = !keep; c.kentSet({ rev: kent.of(App.store.get()).rev + 1 }); } }));
  }
  function geomInfo(o) {
    const closed = o.pts.length > 2 && o.t !== 'road' && o.t !== 'treeline';
    const gr = o.t === 'ref' ? [] : groundRows(o, closed);
    return closed ? h('div', {}, dimsRow(o), kv([['Alan', nf(G.area(o.pts)) + ' m² · ' + nf(G.area(o.pts) / 10000, 2) + ' ha'], ['Çevre', nf(G.len(o.pts, true), 1) + ' m'], ['Köşe', String(o.pts.length)]].concat(gr))) : kv([['Uzunluk', nf(G.len(o.pts), 1) + ' m'], ['Nokta', String(o.pts.length)]].concat(gr));
  }

  function zonePanel(state, o) {
    const c = ctl(), g = Object.assign(D.genDefaults(), o.gen || {}), set = (p) => c.kentObj(o.id, { gen: Object.assign({}, g, p) });
    const k = kent.of(state), msg = k.genMsg && k.genMsg.zone === o.id ? k.genMsg.rep : null;
    const n = KD.cur(P(state)).objs.filter((x) => x.zone === o.id).length;
    const area = G.area(o.pts);
    return [
      ui.section('Tipolojiler', h('div', { class: 'sec-box' },
        h('div', { class: 'kent-chips', role: 'group', 'aria-label': 'Kullanılabilecek bina tipolojileri' },
          D.TYPOLOGIES.map((t) => { const on = g.typs.indexOf(t.id) >= 0; return h('button', { key: t.id, type: 'button', class: 'sgm-b kent-chip' + (on ? ' on' : ''), 'aria-pressed': String(on), title: t.hint, onclick: () => set({ typs: on ? g.typs.filter((x) => x !== t.id) : g.typs.concat([t.id]) }) }, t.label); })),
        note('Her bloğa, hedef emsale en yakın sonucu veren seçili tipoloji yerleşir.')), null, 'kd-typ'),
      ui.section('Hedefler', h('div', { class: 'sec-box' },
        num('Emsal (KAKS)', g.far, { min: 0.1, max: 12, step: 0.1, set: (v) => set({ far: v }), hint: 'Brüt inşaat alanı / zon alanı → ' + nf(g.far * area) + ' m² hedef' }),
        num('En az kat', g.fmin, { min: 1, max: 60, set: (v) => set({ fmin: Math.round(v), fmax: Math.max(Math.round(v), g.fmax) }) }),
        num('En çok kat', g.fmax, { min: 1, max: 80, set: (v) => set({ fmax: Math.round(v), fmin: Math.min(Math.round(v), g.fmin) }) }),
        num('En yüksek bina', g.maxH, { min: 6, max: 300, step: 0.5, unit: 'm', set: (v) => set({ maxH: v }) }),
        funcSel('İşlev', g.func, (v) => set({ func: v }))), null, 'kd-tg'),
      ui.section('Ölçüler', h('div', { class: 'sec-box' },
        num('Bina derinliği', g.depth, { min: 8, max: 30, step: 0.5, unit: 'm', set: (v) => set({ depth: v }) }),
        num('Nokta bina kenarı', g.point, { min: 10, max: 45, step: 0.5, unit: 'm', set: (v) => set({ point: v }) }),
        num('Blok kenarından çekme', g.setback, { min: 0, max: 30, step: 0.5, unit: 'm', set: (v) => set({ setback: v }) }),
        num('Bloklar arası açıklık', g.gap, { min: 0, max: 3, step: 0.1, unit: '× H', set: (v) => set({ gap: v }), hint: '0: yüksekliğin 0,9 katı (en az 12 m)' }),
        num('Zemin kat yüksekliği', g.gh, { min: 2.6, max: 8, step: 0.1, unit: 'm', set: (v) => set({ gh: v }) }),
        num('Normal kat yüksekliği', g.fh, { min: 2.6, max: 6, step: 0.1, unit: 'm', set: (v) => set({ fh: v }) })), null, 'kd-dim'),
      ui.section('Bölme', h('div', { class: 'sec-box' },
        ui.toggle({ label: 'Üretirken ızgaraya böl', on: !!g.divide, onclick: () => set({ divide: !g.divide }) }),
        num('Yol / geçit genişliği', g.street, { min: 1, max: 50, step: 0.5, unit: 'm', set: (v) => set({ street: v }) }),
        num('Hücre en az', g.cellMin, { min: 30, max: 300, step: 5, unit: 'm', set: (v) => set({ cellMin: v, cellMax: Math.max(v, g.cellMax) }) }),
        num('Hücre en çok', g.cellMax, { min: 30, max: 400, step: 5, unit: 'm', set: (v) => set({ cellMax: v, cellMin: Math.min(v, g.cellMin) }) }),
        ui.btn('Zonu bloklara ayır', { icon: 'grid', onclick: () => c.kentSubdivide(o.id), disabled: !!o.lock, title: 'Her hücre ayrı üretim zonu olur' })), null, 'kd-div'),
      h('div', { class: 'kd-gen', key: 'kd-gen' },
        ui.btn(n ? 'Yeniden üret' : 'Üret', { icon: 'target', cls: 'btn-primary btn-wide', onclick: () => c.kentGen(o.id), disabled: area < 500 }),
        n ? ui.btn('Binaları temizle', { icon: 'trash', onclick: () => c.kentGenClear(o.id) }) : null,
        area < 500 ? note('Zon 500 m²\'den küçük; otomatik üretim yapılamaz, binaları elle çizebilirsiniz.', 'warn') : null,
        msg ? kv([['Bina', String(n)], ['Brüt alan', nf(msg.gfa) + ' m²'], ['Emsal', nf(msg.far, 2) + ' (hedef ' + nf(g.far, 2) + ')'], ['TAKS', nf(msg.scr, 2)], ['Kat', String(msg.floors)]]) : null,
        msg && msg.msg ? note(msg.msg, 'warn') : null),
    ];
  }

  function bldPanel(state, o) {
    const c = ctl(), set = (p) => c.kentObj(o.id, p), tp = Object.assign(D.typePlanDefaults(), o.tp || {});
    const fa = G.footArea(o), H = D.heightOf(o);
    const det = o.lvl === 'detailed';
    const u = det ? D.unitsOf(o, tp, P(state).targets.mix, D.UNIT_TYPES) : null;
    const dm = D.barDims(o.pts);
    return [
      ui.section('Kütle', h('div', { class: 'sec-box' },
        ui.fld2('Kat', h('div', { class: 'kd-numw' }, ui.stepper({ label: 'Kat adedi', value: o.floors, min: 1, max: 80, onchange: (v) => set({ floors: v }) }),
          h('input', { class: 'kd-rng', type: 'range', min: 1, max: 60, step: 1, value: o.floors, keep: true, 'aria-label': 'Kat adedi', oninput: (e) => c.kentLive(() => set({ floors: Number(e.target.value) })), onchange: () => c.kentLive(null, 'end') }))),
        num('Zemin kat yüksekliği', o.gh, { min: 2.6, max: 8, step: 0.1, unit: 'm', set: (v) => set({ gh: v }) }),
        num('Normal kat yüksekliği', o.fh, { min: 2.6, max: 6, step: 0.1, unit: 'm', set: (v) => set({ fh: v }) }),
        ui.fld2('Çatı', ui.segmented({ label: 'Çatı', wide: true, value: o.roof || 'flat', options: [{ v: 'flat', label: 'Düz' }, { v: 'gable', label: 'Beşik' }, { v: 'mono', label: 'Tek eğim' }], onchange: (v) => set({ roof: v }) })),
        o.roof && o.roof !== 'flat' ? num('Çatı eğimi', o.pitch || 30, { min: 5, max: 60, step: 1, unit: '°', set: (v) => set({ pitch: v }) }) : null,
        o.roof === 'mono' ? ui.toggle({ label: 'Eğimi ters çevir', on: !!o.flip, onclick: () => set({ flip: !o.flip }) }) : null,
        funcSel('İşlev', o.func || 'konut', (v) => set({ func: v })),
        customFunc(o.func),
        ui.fld2('Renk', h('div', { class: 'kd-row kd-color' },
          h('input', { type: 'color', class: 'kd-col', 'aria-label': 'Bina rengi', value: o.color || kent.dsnColor(Object.assign({}, o, { color: null }), 'func'), keep: true, onchange: (e) => set({ color: e.target.value }) }),
          o.color ? ui.btn('İşlev rengine dön', { onclick: () => set({ color: undefined }) }) : h('span', { class: 'kd-mut' }, 'İşlev rengi'))),
        kv([['Taban alanı', nf(fa) + ' m²'], ['Brüt alan', nf(fa * o.floors) + ' m²'], ['Yükseklik', nf(H, 1) + ' m'], ['Uzunluk × derinlik', nf(dm.L, 1) + ' × ' + nf(dm.D, 1) + ' m'], o.typ ? ['Tipoloji', (D.TYPOLOGIES.find((t) => t.id === o.typ) || {}).label || o.typ] : null])), null, 'kd-mass'),
      ui.section('Ayrıntı düzeyi', h('div', { class: 'sec-box' },
        ui.segmented({ label: 'Ayrıntı düzeyi', wide: true, value: o.lvl || 'basic', options: [{ v: 'volume', label: 'Nötr', title: 'Yalnız görsel kütle; istatistiğe girer' }, { v: 'basic', label: 'Katlı', title: 'Katlara bölünmüş kütle' }, { v: 'detailed', label: 'Tip plan', title: 'Daire, çekirdek ve koridorla' }, { v: 'context', label: 'Bağlam', title: 'Çevre yapısı; istatistiğe girmez' }], onchange: (v) => set({ lvl: v }) }),
        note(o.lvl === 'context' ? 'Bağlam binası istatistiklere girmez, yalnızca gölge ve görünüm için.' : o.lvl === 'volume' ? 'Nötr kütle: kat çizgisi olmadan gösterilir, alanı istatistiğe sayılır.' : o.lvl === 'detailed' ? 'Tip plan: daire sayısı, çekirdekler ve net alan bina boyutlarından hesaplanır.' : 'Katlı kütle: daire sayısı net alandan ve hedef daire karmasından kestirilir.')), null, 'kd-lvl'),
      det ? ui.section('Tip plan', h('div', { class: 'sec-box' },
        ui.segmented({ label: 'Tip plan', wide: true, value: tp.kind, options: D.TYPE_PLANS.map((t) => ({ v: t.id, label: t.label, title: t.hint })), onchange: (v) => set({ tp: Object.assign({}, tp, { kind: v }) }) }),
        tp.kind === 'koridor' ? num('Koridor genişliği', tp.corr, { min: 1.2, max: 3.5, step: 0.1, unit: 'm', set: (v) => set({ tp: Object.assign({}, tp, { corr: v }) }) }) : null,
        tp.kind === 'galeri' ? num('Galeri genişliği', tp.gal, { min: 1.2, max: 3.5, step: 0.1, unit: 'm', set: (v) => set({ tp: Object.assign({}, tp, { gal: v }) }) }) : null,
        num('Tek yönlü kaçış uzaklığı', tp.evac1, { min: 5, max: 40, unit: 'm', set: (v) => set({ tp: Object.assign({}, tp, { evac1: v }) }), hint: 'Tek kaçış yolu olan yerde en büyük uzaklık' }),
        num('Çift yönlü kaçış uzaklığı', tp.evac2, { min: 10, max: 80, unit: 'm', set: (v) => set({ tp: Object.assign({}, tp, { evac2: v }) }), hint: 'İki kaçış yolu olan yerde en büyük uzaklık' }),
        (() => { const t = D.TYPE_PLANS.find((x) => x.id === tp.kind); return dm.D < t.depth[0] || dm.D > t.depth[1] ? note(t.label + ' tip plan için önerilen derinlik ' + t.depth[0] + '–' + t.depth[1] + ' m; bu bina ' + nf(dm.D, 1) + ' m.', 'warn') : null; })(),
        kv([['Daire', nf(u.units) + ' (' + nf(u.perFloor, 1) + ' / kat)'], ['Çekirdek', String(u.cores)], ['Net alan', nf(u.nia) + ' m²'], ['Ortalama daire', nf(u.avg) + ' m²']]),
        h('div', { class: 'kd-mix' }, D.UNIT_TYPES.map((t) => h('span', { key: t.id }, h('b', {}, String(u.byType[t.id] || 0)), t.label)))), null, 'kd-tp') : null,
      bldCore(o),
      o.zone ? note('Bu bina bir üretim zonuna bağlı; zon yeniden üretilince değişir. Elle düzenlemeyi korumak için zondan ayırın.') : null,
      o.zone ? ui.btn('Zondan ayır', { icon: 'link', onclick: () => set({ zone: undefined }) }) : null,
    ];
  }

  // çekirdek: sayı (otomatik / elle / yok), asansör (otomatik / var / yok), modül özeti
  function bldCore(o) {
    if (o.lvl === 'context' || o.lvl === 'volume') return null;
    const c = ctl(), cf = o.core || {}, set = (q) => c.kentObj(o.id, { core: Object.assign({}, cf, q) });
    const list = kent.dsnCores ? kent.dsnCores(o) : [];
    const lift = list.some((x) => x.mods.some((m) => m.kind === 'lift'));
    return ui.section('Çekirdek', h('div', { class: 'sec-box' },
      ui.fld2('Sayı', ui.segmented({ label: 'Çekirdek sayısı', wide: true, value: cf.n === -1 ? 'yok' : cf.n > 0 ? String(cf.n) : 'oto', options: [{ v: 'oto', label: 'Otomatik', title: 'Tip planda kaçış uzaklığına göre, yoksa her ≈ 40 m için bir' }, { v: '1', label: '1' }, { v: '2', label: '2' }, { v: '3', label: '3' }, { v: 'yok', label: 'Yok' }], onchange: (v) => set({ n: v === 'oto' ? 0 : v === 'yok' ? -1 : Number(v) }) })),
      ui.fld2('Asansör', ui.segmented({ label: 'Asansör', wide: true, value: cf.lift == null ? 'oto' : cf.lift ? 'var' : 'yok', options: [{ v: 'oto', label: 'Otomatik', title: '4 ve daha çok katta' }, { v: 'var', label: 'Var' }, { v: 'yok', label: 'Yok' }], onchange: (v) => set({ lift: v === 'oto' ? null : v === 'var' }) })),
      kv([['Çekirdek', String(list.length)], ['Modüller', list.length ? list[0].mods.map((m) => D.CORE_MODS[m.kind].label).join(' + ') : '—'], ['Asansör', lift ? 'var' : 'yok']]),
      h('div', { class: 'kd-legend kd-legend-in' }, ['stair', 'lift', 'wet'].map((kk) => h('span', { key: kk }, h('i', { class: 'kd-cmk ' + kk }), D.CORE_MODS[kk].label)))), null, 'kd-core');
  }

  function roadPanel(state, o) {
    const c = ctl(), set = (p) => c.kentObj(o.id, p), nz = Object.assign(D.noiseDefaults(), o.noise || {}), setN = (p) => set({ noise: Object.assign({}, nz, p) });
    const dist = D.noiseDist(nz);
    return [
      ui.section('Yol', h('div', { class: 'sec-box' },
        num('Genişlik', o.width || 7, { min: 2, max: 60, step: 0.5, unit: 'm', set: (v) => set({ width: v }) }),
        kv([['Alan', nf(G.len(o.pts) * (o.width || 7)) + ' m²']])), null, 'kd-road'),
      ui.section('Yol gürültüsü', h('div', { class: 'sec-box' },
        ui.toggle({ label: 'Gürültü kaynağı', on: !!nz.on, onclick: () => setN({ on: !nz.on }) }),
        nz.on ? [
          num('Hız sınırı', nz.speed, { id: 'nsp', min: 20, max: 130, step: 10, unit: 'km/sa', set: (v) => setN({ speed: v }) }),
          num('Günlük trafik (YOGT)', nz.aadt, { id: 'nq', min: 100, max: 60000, step: 100, unit: 'araç', set: (v) => setN({ aadt: v }), hint: 'Yıllık ortalama günlük trafik' }),
          num('Ağır taşıt', nz.heavy, { id: 'nhv', min: 0, max: 60, unit: '%', set: (v) => setN({ heavy: v }) }),
          num('Sert zemin', nz.hard, { id: 'nhd', min: 0, max: 100, step: 5, unit: '%', set: (v) => setN({ hard: v }), hint: 'Yol çevresinde beton, asfalt ve su oranı' }),
          num('Hedef eşik', nz.dba, { id: 'ndb', min: 40, max: 75, step: 1, unit: 'dBA', set: (v) => setN({ dba: v }) }),
          kv([['10 m\'de düzey', nf(D.noiseAt(nz, 10), 0) + ' dBA'], ['Eşiğe düştüğü uzaklık', nf(dist) + ' m']]),
          note('Ön tasarım için kaba bir karayolu gürültüsü kestirimidir (yol kenarından uzaklık, zemin türü, hız ve trafik); resmî gürültü haritası yerine geçmez.'),
        ] : note('Açınca yolun iki yanında hedef eşiğin aşıldığı bant gösterilir.')), null, 'kd-noise'),
    ];
  }

  function parkingPanel(state, o) {
    const c = ctl(), p = Object.assign(D.parkDefaults(), o.park || {}), set = (q) => c.kentObj(o.id, { park: Object.assign({}, p, q) });
    const n = D.parkCount(o);
    const ang = D.PARK_ANGLES[p.angle] || D.PARK_ANGLES[90];
    return [ui.section('Otopark', h('div', { class: 'sec-box' },
      sel('Tür', p.kind, D.PARK_TYPES.map((t) => [t.id, t.label]), (v) => set({ kind: v })),
      p.kind === 'acik' ? [
        ui.fld2('Yerleşim', ui.segmented({ label: 'Yerleşim', wide: true, value: p.layout, options: [{ v: 'oto', label: 'Otomatik', title: 'Yön, açı ve sıra düzeni alana göre en çok park yeri verecek biçimde seçilir' }, { v: 'tek', label: 'Tek sıra', title: 'Uzun kenar boyunca, dışarıdan girilen tek sıra' }, { v: 'cift', label: 'Çift sıra', title: 'Aralarında manevra yolu olan sırt sırta sıralar' }, { v: 'cevre', label: 'Çevre', title: 'Kenarlarda birer sıra, ortada çift sıralar' }], onchange: (v) => set({ layout: v }) })),
        p.layout === 'oto' ? (function () { const L = D.parkLayout(o.pts, p); return L.auto ? note('Öncelik en çok araç: ' + { cift: 'çift sıra', cevre: 'çevre', tek: 'tek sıra' }[L.auto.layout] + ' · ' + (L.auto.angle === 0 ? 'paralel' : L.auto.angle + '°') + ' seçildi (yön, açı ve sıra düzeni denenir).') : null; })() : null,
        p.layout === 'oto' ? null : sel('Park açısı', String(p.angle), Object.keys(D.PARK_ANGLES).sort((a, b) => b - a).map((a) => [a, a === '0' ? 'Paralel' : a + '°']), (v) => { const A = D.PARK_ANGLES[v]; set({ angle: Number(v), sd: A.depth, aisle: Math.max(A.aisle, v === '90' ? 6 : A.aisle) }); }),
        // kapasiteyi bilerek azaltan seçenekler
        num('Kenar boşluğu', p.margin || 0, { min: 0, max: 10, step: 0.5, unit: 'm', set: (v) => set({ margin: v }), hint: 'Parsel kenarından yaya / peyzaj payı' }),
        num('Ağaç adası', p.island || 0, { min: 0, max: 20, step: 1, unit: 'yerde 1', set: (v) => set({ island: Math.round(v) }), hint: '0: yok. Ör. 6 → her 6 yerden sonra bir ada' }),
        ui.toggle({ label: 'Engelli yeri (her 50 yerde 1, en az 1)', on: !!p.acc, onclick: () => set({ acc: !p.acc }) }),
        num('Üst sınır', p.cap || 0, { min: 0, max: 5000, step: 1, unit: 'yer', set: (v) => set({ cap: Math.round(v) }), hint: '0: sınırsız (en çok araç)' }),
        num('Park yeri genişliği', p.sw, { min: 2, max: 4, step: 0.1, unit: 'm', set: (v) => set({ sw: v }) }),
        num('Park yeri derinliği', p.sd, { min: 4, max: 7, step: 0.1, unit: 'm', set: (v) => set({ sd: v }) }),
        num('Manevra yolu', p.aisle, { min: ang.aisle, max: 10, step: 0.1, unit: 'm', set: (v) => set({ aisle: v }), hint: p.angle + '° için en az ' + ang.aisle + ' m' }),
      ] : [
        num('Kat sayısı', p.levels, { min: 1, max: 10, set: (v) => set({ levels: Math.round(v) }) }),
        num('Araç başına alan', p.perSpot, { min: 15, max: 40, unit: 'm²', set: (v) => set({ perSpot: v }), hint: 'Rampa ve manevra dahil' }),
      ],
      (function () {
        if (p.kind !== 'acik') return kv([['Park yeri', nf(n)], ['Alan', nf(G.area(o.pts)) + ' m²']]);
        const mx = D.parkLayout(o.pts, Object.assign({}, p, { layout: 'oto', margin: 0, island: 0, acc: false, cap: 0, sw: 2.5, sd: 5, aisle: 6 })).count, L = D.parkLayout(o.pts, p);
        return kv([['Park yeri', nf(n) + (mx > n ? ' / en çok ' + nf(mx) : ' (en çok)')], ['Engelli yeri', nf((L.acc || []).length)], ['Ağaç adası', nf((L.islands || []).length)], ['Yer başına alan', n ? nf(G.area(o.pts) / n, 1) + ' m²' : '—'], ['Alan', nf(G.area(o.pts)) + ' m²']]);
      })())), null, 'kd-lot'];
  }

  function treePanel(state, o) {
    const c = ctl(), set = (p) => c.kentObj(o.id, p);
    if (o.t === 'tree') return [ui.section('Ağaç', h('div', { class: 'sec-box' }, num('Yükseklik', o.h || 8, { min: 2, max: 40, step: 0.5, unit: 'm', set: (v) => set({ h: v }) }), o.ctx ? note('Mevcut ağaç: yüksekliği gerçeğe göre ayarlayın.') : null), null, 'kd-tree')];
    const pts = D.treeLine(o.pts, o.spacing);
    return [ui.section('Ağaç dizisi', h('div', { class: 'sec-box' },
      num('Aralık', o.spacing || 8, { min: 2, max: 40, step: 0.5, unit: 'm', set: (v) => set({ spacing: v }) }),
      num('Yükseklik', o.h || 8, { min: 2, max: 40, step: 0.5, unit: 'm', set: (v) => set({ h: v }) }),
      kv([['Ağaç', String(pts.length)], ['Uzunluk', nf(G.len(o.pts), 1) + ' m']]),
      ui.btn('Tek ağaçlara ayır', { icon: 'grid', onclick: () => { const trees = pts.map((q, i) => ({ id: KD.uid('tree'), t: 'tree', name: (o.name || 'Ağaç') + '.' + (i + 1), pts: [[Math.round(q[0] * 100) / 100, Math.round(q[1] * 100) / 100]], h: o.h || 8 })); App.ctl.dispatch({ type: 'KD', op: 'set', objs: KD.cur(P(App.store.get())).objs.filter((x) => x.id !== o.id).concat(trees) }); c.kentSel(trees.map((t) => t.id)); } })), null, 'kd-tl')];
  }

  function refPanel(state, o) {
    const c = ctl(), set = (p) => c.kentObj(o.id, p), im = KD.imgs[o.img];
    return [ui.section('Referans görsel', h('div', { class: 'sec-box' },
      ui.range({ id: 'kd-rop', label: 'Saydamlık', value: Math.round((o.op == null ? 0.6 : o.op) * 100), min: 5, max: 100, step: 5, text: '%' + Math.round((o.op == null ? 0.6 : o.op) * 100), onchange: (v) => set({ op: v / 100 }) }),
      num('Genişlik', o.w, { min: 5, max: 5000, step: 1, unit: 'm', set: (v) => set({ w: v, h: Math.round(v * (o.h / o.w) * 100) / 100 }), hint: 'Köşedeki tutamaçtan da ölçeklenir' }),
      num('Döndür', o.rot || 0, { min: -180, max: 180, step: 0.5, unit: '°', set: (v) => set({ rot: v }) }),
      im ? null : note('Görsel bu tarayıcıda bulunamadı (başka cihazda yüklenmiş olabilir).', 'warn'),
      note('Referans görsel üretimi etkilemez; bütün senaryolarda iz sürmek ve hizalamak içindir.')), null, 'kd-ref')];
  }

  function statPanel(state, o) {
    const s = D.statsIn(o.pts, KD.cur(P(state)).objs, { targets: P(state).targets });
    return [ui.section('Bu zondaki değerler', h('div', { class: 'sec-box' }, kv([['Alan', nf(s.siteArea) + ' m²'], ['Bina', String(s.buildings)], ['Brüt alan', nf(s.gfa) + ' m²'], ['Emsal', nf(s.far, 2)], ['TAKS', nf(s.scr, 2)], ['Daire', nf(s.units)], ['Park alanı', nf(s.parkArea) + ' m²'], ['Otopark', nf(s.spots)]]), note('Ağırlık merkezi bu zonun içinde kalan nesneler sayılır. Üretimi etkilemez.')), null, 'kd-statz')];
  }

  function ctxPanel(state, i) {
    const c = ctl(), b = rt.data && rt.data.buildings[i];
    if (!b) return [note('Bu bina artık bağlam verisinde yok.')];
    const ring = kent.dsnCtxRing(i), A = ring ? G.area(ring) : 0;
    return [ui.section('Mevcut bina', h('div', { class: 'sec-box' },
      kv([['Taban alanı', nf(A) + ' m²'], ['Yükseklik', nf(b.height || 0, 1) + ' m'], ['Tahmini kat', String(Math.max(1, Math.round(((b.height || 9) - 1.4) / 3.1)))], b.cls ? ['Kullanım', b.cls] : null, ['Kaynak', b.src || (rt.data.meta.source || '—')]]),
      note('Harita verisinden gelen bina doğrudan düzenlenemez. Tasarıma alınca yerine düzenlenebilir bir bina çizilir ve aslı yıkım alanıyla gizlenir.'),
      h('div', { class: 'kd-row' },
        ui.btn('Tasarıma al', { icon: 'plus', cls: 'btn-primary', onclick: () => c.kentCtxToDesign(i, 'design') }),
        ui.btn('Yık', { icon: 'trash', onclick: () => c.kentCtxToDesign(i, 'demo'), title: 'Bu binayı tasarımda kaldır' })),
      ui.btn('Bağlam binası olarak kopyala', { onclick: () => c.kentCtxToDesign(i, 'context'), title: 'Düzenlenebilir ama istatistiğe girmeyen çevre binası' })), null, 'kd-ctx')];
  }

  /* nesne listesi (seçim yokken) */
  function objList(state) {
    const c = ctl(), list = KD.cur(P(state)).objs, groups = {};
    list.forEach((o) => { (groups[o.t] = groups[o.t] || []).push(o); });
    const order = ['site', 'zone', 'bld', 'park', 'parking', 'road', 'tree', 'treeline', 'stat', 'demo', 'ref'];
    const names = kent.DNAMES || {};
    if (!list.length) return [ui.section('Başlarken', h('div', { class: 'sec-box' },
      note('1 · Proje sınırını çizin (S). 2 · İçine bir üretim zonu çizin (Z) ve “Üret”e basın. 3 · Park, yol, otopark ve ağaç ekleyin. 4 · İstatistik sekmesinde hedefleri karşılaştırın; Simülasyon sekmesinde güneş, gölge ve gökyüzü bileşenine bakın.'),
      rt.data ? null : note('Bağlam verisi yüklü değil: Konum sekmesinden paftayı oluşturursanız tasarım mevcut yapıların üstünde görünür ve yapışma, gölge ve yıkım çalışır.', 'warn'),
      ui.btn('Proje sınırı çiz', { icon: 'pin', cls: 'btn-primary btn-wide', onclick: () => c.kentTool('site') })), null, 'kd-start')];
    return [ui.section('Nesneler', h('div', { class: 'sec-box' },
      order.filter((t) => groups[t]).map((t) => h('details', { key: t, class: 'kd-grp', open: t !== 'bld' && t !== 'tree' ? true : null },
        h('summary', {}, names[t] || t, h('span', { class: 'count mono' }, String(groups[t].length))),
        h('ul', { class: 'kd-list' }, groups[t].slice(0, 300).map((o) => h('li', { key: o.id },
          h('button', { type: 'button', class: 'kd-li' + (o.hide ? ' off' : ''), onclick: () => { c.kentSel([o.id]); setTimeout(() => c.kentDsnFit('sel'), 20); } }, o.name || names[o.t]),
          h('button', { type: 'button', class: 'kd-ib', title: o.hide ? 'Göster' : 'Gizle', 'aria-pressed': String(!o.hide), onclick: () => c.kentToggle(o.id, 'hide') }, o.hide ? '◌' : '●'),
          h('button', { type: 'button', class: 'kd-ib', title: o.lock ? 'Kilidi aç' : 'Kilitle', 'aria-pressed': String(!!o.lock), onclick: () => c.kentToggle(o.id, 'lock') }, o.lock ? '■' : '□')))))),
      h('div', { class: 'kd-row' },
        ui.btn('Tümünü göster', { onclick: () => c.kentObj(list.map((o) => o.id), { hide: false }) }),
        ui.btn('Tümünü kilitle', { onclick: () => c.kentObj(list.map((o) => o.id), { lock: true }) }),
        ui.btn('Kilitleri aç', { onclick: () => c.kentObj(list.map((o) => o.id), { lock: false }) }))), list.length + ' nesne', 'kd-objs')];
  }

  function viewOpts(state) {
    const k = kent.of(state), c = ctl(), kp = P(state);
    return ui.section('Görünüm', h('div', { class: 'sec-box' },
      sel('Binaları renklendir', k.colorBy, [['func', 'İşleve göre'], ['floors', 'Kat adedine göre'], ['height', 'Yüksekliğe göre'], ['area', 'Taban alanına göre'], ['typ', 'Tipolojiye göre'], ['lvl', 'Ayrıntı düzeyine göre'], ['none', 'Renksiz']], (v) => c.kentSet({ colorBy: v })),
      h('div', { class: 'tgl-row' },
        ui.toggle({ label: 'Etiketler', on: k.labels, onclick: () => c.kentSet({ labels: !k.labels }) }),
        ui.toggle({ label: 'Tip plan çizgileri', on: k.plans, onclick: () => c.kentSet({ plans: !k.plans }) }),
        ui.toggle({ label: 'Çekirdekler (merdiven, asansör, ıslak hacim)', on: k.cores !== false, onclick: () => c.kentSet({ cores: k.cores === false }) }),
        ui.toggle({ label: 'Gürültü bantları', on: k.noise, onclick: () => c.kentSet({ noise: !k.noise }) }),
        ui.toggle({ label: 'Yapışma', on: k.snap, onclick: () => c.kentSet({ snap: !k.snap }), title: 'Köşe, kenar ortası ve kenarlara yapış (Alt ile geçici kapat)' }),
        ui.toggle({ label: 'Koordinat', on: k.coords, onclick: () => c.kentSet({ coords: !k.coords }) }),
        ui.toggle({ label: 'Sınır içindeki mevcut binaları gizle', on: !!kp.hideCtx, onclick: () => c.kentHideCtx(!kp.hideCtx) })),
      num('Yapışma uzaklığı', k.snapPx, { min: 2, max: 40, unit: 'px', set: (v) => c.kentSet({ snapPx: Math.round(v) }) })), null, 'kd-view');
  }

  KU.tasarimTab = function (state) {
    const k = kent.of(state), list = KD.cur(P(state)).objs;
    const sel = k.sel;
    let body;
    if (sel.length === 1 && sel[0].indexOf('ctx:') === 0) body = ctxPanel(state, Number(sel[0].slice(4)));
    else if (sel.length === 1) {
      const o = list.find((x) => x.id === sel[0]);
      if (!o) body = objList(state);
      else {
        const head = ui.section((kent.DNAMES || {})[o.t] || 'Nesne', h('div', { class: 'sec-box' }, common(o), o.t !== 'tree' && o.t !== 'ref' ? geomInfo(o) : null), o.lock ? 'kilitli' : null, 'kd-head');
        const extra = o.t === 'zone' ? zonePanel(state, o) : o.t === 'bld' ? bldPanel(state, o) : o.t === 'road' ? roadPanel(state, o) : o.t === 'parking' ? parkingPanel(state, o) : o.t === 'tree' || o.t === 'treeline' ? treePanel(state, o) : o.t === 'ref' ? refPanel(state, o) : o.t === 'stat' ? statPanel(state, o)
          : o.t === 'site' ? [note('Proje sınırı tektir; yeniden çizerseniz bunun yerini alır. TAKS, KAKS ve yeşil oranı bu alana göre hesaplanır.')]
            : o.t === 'demo' ? [note('Ağırlık merkezi bu alanda kalan mevcut binalar 2B, 3B ve simülasyonlarda kaldırılır.')]
              : o.t === 'park' ? [note('Park alanı yeşil alan oranına sayılır.')] : [];
        body = [head].concat(extra);
      }
    } else if (sel.length > 1) {
      const os = list.filter((o) => sel.indexOf(o.id) >= 0), bl = os.filter((o) => o.t === 'bld'), c = ctl();
      body = [ui.section(sel.length + ' nesne seçili', h('div', { class: 'sec-box' },
        kv([['Bina', String(bl.length)], ['Toplam taban', nf(bl.reduce((s, b) => s + G.footArea(b), 0)) + ' m²'], ['Toplam brüt', nf(bl.reduce((s, b) => s + G.footArea(b) * b.floors, 0)) + ' m²']]),
        bl.length ? ui.fld2('Kat (hepsi)', ui.stepper({ label: 'Seçili binaların katı', value: Math.round(bl.reduce((s, b) => s + b.floors, 0) / bl.length), min: 1, max: 80, onchange: (v) => c.kentObj(bl.map((b) => b.id), { floors: v }) })) : null,
        bl.length ? funcSel('İşlev (hepsi)', bl[0].func || 'konut', (v) => c.kentObj(bl.map((b) => b.id), { func: v })) : null,
        bl.length ? ui.fld2('Renk (hepsi)', h('div', { class: 'kd-row kd-color' }, h('input', { type: 'color', class: 'kd-col', 'aria-label': 'Seçili binaların rengi', value: bl[0].color || kent.dsnColor(Object.assign({}, bl[0], { color: null }), 'func'), keep: true, onchange: (e) => c.kentObj(bl.map((b) => b.id), { color: e.target.value }) }), ui.btn('İşlev rengine dön', { onclick: () => c.kentObj(bl.map((b) => b.id), { color: undefined }) }))) : null,
        bl.length >= 2 || os.length >= 2 ? ui.btn('Köşeleri birleştir (J)', { icon: 'link', title: 'Seçili nesnelerin yakın köşelerini komşu köşe ve kenarlara birleştirir', onclick: () => c.kentWeld() }) : null,
        bl.length ? ui.segmented({ label: 'Ayrıntı düzeyi', wide: true, value: bl.every((b) => b.lvl === bl[0].lvl) ? bl[0].lvl : null, options: [{ v: 'volume', label: 'Nötr' }, { v: 'basic', label: 'Katlı' }, { v: 'detailed', label: 'Tip plan' }, { v: 'context', label: 'Bağlam' }], onchange: (v) => c.kentObj(bl.map((b) => b.id), { lvl: v }) }) : null,
        h('div', { class: 'kd-row' },
          ui.btn('Kilitle', { onclick: () => c.kentLockSel() }), ui.btn('Gizle', { onclick: () => c.kentHideSel() }),
          ui.btn('Çoğalt', { icon: 'copy', onclick: () => c.kentDup() }), ui.btn('Sil', { icon: 'trash', onclick: () => c.kentDel() }))), null, 'kd-multi')];
    } else body = objList(state);
    return [scenBar(state)].concat(body, [viewOpts(state)]);
  };
  const sel_ = sel;

  /* ---------------- istatistik ---------------- */
  function statCard(label, value, sub, ok) {
    return h('div', { class: 'kent-metric kd-metric' + (ok === true ? ' ok' : ok === false ? ' bad' : ''), key: label }, h('span', { class: 'kent-mk' }, label), h('b', { class: 'kent-mv' }, value), sub ? h('span', { class: 'kent-ms' }, sub) : null);
  }
  function scenStats(state, s) {
    const kp = P(state);
    return D.stats(s.objs, { targets: kp.targets, area: rt.data ? (rt.data.meta.polyArea || rt.data.meta.w * rt.data.meta.h) : 0 });
  }
  KU.statsOf = scenStats;
  const ROWS = [
    ['siteArea', 'Proje alanı', (v) => nf(v) + ' m²'], ['buildings', 'Bina', (v) => nf(v)], ['foot', 'Taban alanı', (v) => nf(v) + ' m²'], ['gfa', 'Brüt alan', (v) => nf(v) + ' m²'],
    ['nia', 'Net alan', (v) => nf(v) + ' m²'], ['far', 'Emsal (KAKS)', (v) => nf(v, 2)], ['scr', 'TAKS', (v) => nf(v, 2)], ['floors', 'Ortalama kat', (v) => nf(v, 1)],
    ['height', 'Ortalama yükseklik', (v) => nf(v, 1) + ' m'], ['units', 'Daire', (v) => nf(v)], ['spots', 'Otopark', (v) => nf(v)], ['ratio', 'Otopark / daire', (v) => nf(v, 2)],
    ['parkArea', 'Park alanı', (v) => nf(v) + ' m²'], ['green', 'Yeşil oranı', (v) => '%' + nf(v * 100)], ['roadArea', 'Yol alanı', (v) => nf(v) + ' m²'], ['trees', 'Ağaç', (v) => nf(v)],
  ];
  KU.ROWS = ROWS;

  KU.istatistikTab = function (state) {
    const kp = P(state), c = ctl(), k = kent.of(state), cur = KD.cur(kp), s = scenStats(state, cur), tg = kp.targets;
    const chk = D.checkTargets(s, tg);
    const site = cur.objs.some((o) => o.t === 'site' && !o.hide);
    const mixTot = D.UNIT_TYPES.reduce((a, t) => a + (Number(tg.mix[t.id]) || 0), 0);
    const statZones = cur.objs.filter((o) => o.t === 'stat' && !o.hide);
    const cmp = k.cmp.filter((id) => kp.scen.some((x) => x.id === id));
    return [
      ui.section('Özet · ' + cur.name, h('div', { class: 'sec-box' },
        site ? null : note('Proje sınırı yok: oranlar ' + (cur.objs.some((o) => o.t === 'zone') ? 'üretim zonlarının toplamına' : 'bağlam alanına') + ' göre hesaplanıyor.', 'warn'),
        h('div', { class: 'kd-metrics' },
          statCard('Brüt alan', nf(s.gfa) + ' m²', 'net ' + nf(s.nia) + ' m² · verim %' + nf(s.eff * 100)),
          statCard('Emsal', nf(s.far, 2), 'hedef ' + nf(tg.far, 2), chk[0].ok),
          statCard('TAKS', nf(s.scr, 2), 'en çok ' + nf(tg.scr, 2), chk[1].ok),
          statCard('Ortalama kat', nf(s.floors, 1), 'en yüksek ' + nf(s.maxH, 1) + ' m', chk[2].ok),
          statCard('Daire', nf(s.units), s.cores ? s.cores + ' çekirdek' : 'net alandan kestirim'),
          statCard('Otopark', nf(s.spots), 'gerekli ' + nf(s.spotsNeed) + ' · açık ' + nf(s.spotsSurf) + ', kapalı ' + nf(s.spotsStruct), chk[4].ok),
          statCard('Yeşil', '%' + nf(s.green * 100), nf(s.parkArea) + ' m² park · ' + nf(s.trees) + ' ağaç', chk[3].ok),
          statCard('Proje alanı', nf(s.siteArea / 10000, 2) + ' ha', nf(s.buildings) + ' bina · yol ' + nf(s.roadArea) + ' m²'))), null, 'kd-sum'),
      ui.section('Hedefler', h('div', { class: 'sec-box' },
        h('ul', { class: 'kd-chk' }, chk.map((x) => h('li', { key: x.k, class: x.ok ? 'ok' : 'bad' }, h('i', { 'aria-hidden': 'true' }, x.ok ? '✓' : '!'), h('span', {}, x.label), h('b', { class: 'mono' }, nf(x.value, x.d) + ' / ' + (x.max ? '≤ ' : x.min ? '≥ ' : '') + nf(x.target, x.d))))),
        num('Hedef emsal', tg.far, { id: 'tfar', min: 0.1, max: 12, step: 0.1, set: (v) => c.kentTargets({ far: v }) }),
        num('En çok TAKS', tg.scr, { id: 'tscr', min: 0.05, max: 1, step: 0.01, set: (v) => c.kentTargets({ scr: v }) }),
        num('Ortalama kat', tg.floors, { id: 'tfl', min: 1, max: 60, step: 0.5, set: (v) => c.kentTargets({ floors: v }) }),
        num('Daire sayısı', tg.units, { id: 'tun', min: 0, max: 100000, step: 1, slider: false, set: (v) => c.kentTargets({ units: Math.round(v) }), hint: '0: denetlenmez' }),
        num('Otopark / daire', tg.parkRatio, { id: 'tpr', min: 0, max: 4, step: 0.05, set: (v) => c.kentTargets({ parkRatio: v }) }),
        num('En az yeşil oranı', tg.green, { id: 'tgr', min: 0, max: 1, step: 0.01, set: (v) => c.kentTargets({ green: v }) }),
        num('Verim (net / brüt)', tg.eff, { id: 'tef', min: 0.5, max: 0.95, step: 0.01, set: (v) => c.kentTargets({ eff: v }), hint: 'Tip planı olmayan binalarda net alan kestirimi' })), null, 'kd-tg2'),
      ui.section('Daire karması', h('div', { class: 'sec-box' },
        h('div', { class: 'kd-mixt' }, D.UNIT_TYPES.map((t) => {
          const want = Number(tg.mix[t.id]) || 0, got = s.units ? (s.byType[t.id] || 0) / s.units * 100 : 0;
          return h('div', { key: t.id, class: 'kd-mixr' },
            h('span', { class: 'kd-mixl' }, t.label, h('small', {}, t.min + '–' + t.max + ' m²')),
            h('span', { class: 'kd-bar2' }, h('i', { class: 'w', style: { width: Math.min(100, want) + '%' } }), h('i', { class: 'g', style: { width: Math.min(100, got) + '%' } })),
            h('input', { class: 'inp mono kd-pct', type: 'number', min: 0, max: 100, step: 1, value: String(want), 'aria-label': t.label + ' hedef yüzdesi', onchange: (e) => { const v = Math.max(0, Math.min(100, Math.round(Number(e.target.value) || 0))); c.kentTargets({ mix: Object.assign({}, tg.mix, { [t.id]: v }) }); } }),
            h('b', { class: 'mono' }, nf(s.byType[t.id] || 0)));
        })),
        mixTot !== 100 ? note('Hedef yüzdelerin toplamı %' + mixTot + '; %100 olmalı (hesapta oranlanır).', 'warn') : note('Üst çubuk hedef, alt çubuk gerçekleşen oran; sağda daire sayısı.'),
        ui.btn('Varsayılana dön', { onclick: () => c.kentTargets({ mix: D.targetsDefault().mix }) })), null, 'kd-mix'),
      ui.section('İşlev dağılımı', h('div', { class: 'sec-box' },
        s.gfa ? h('div', { class: 'kd-fbar' }, kent.funcList().filter((f) => s.byFunc[f.id]).map((f) => h('i', { key: f.id, title: f.label + ' · ' + nf(s.byFunc[f.id]) + ' m²', style: { width: (s.byFunc[f.id] / s.gfa * 100).toFixed(2) + '%', background: f.color } }))) : note('Henüz bina yok.'),
        h('div', { class: 'kd-legend kd-legend-in' }, kent.funcList().filter((f) => s.byFunc[f.id]).map((f) => h('span', { key: f.id }, h('i', { style: { background: f.color } }), f.label + ' %' + nf(s.byFunc[f.id] / s.gfa * 100))))), null, 'kd-func'),
      statZones.length ? ui.section('İstatistik zonları', h('div', { class: 'sec-box' },
        h('table', { class: 'kd-tbl' }, h('thead', {}, h('tr', {}, h('th', {}, 'Zon'), h('th', {}, 'Brüt'), h('th', {}, 'Emsal'), h('th', {}, 'TAKS'), h('th', {}, 'Daire'))),
          h('tbody', {}, statZones.map((z) => { const zs = D.statsIn(z.pts, cur.objs, { targets: tg }); return h('tr', { key: z.id }, h('td', {}, z.name), h('td', { class: 'mono' }, nf(zs.gfa)), h('td', { class: 'mono' }, nf(zs.far, 2)), h('td', { class: 'mono' }, nf(zs.scr, 2)), h('td', { class: 'mono' }, nf(zs.units))); })))), String(statZones.length), 'kd-sz') : null,
      ui.section('Senaryoları karşılaştır', h('div', { class: 'sec-box' },
        h('div', { class: 'tgl-row' }, kp.scen.map((x) => ui.toggle({ label: (x.fav ? '★ ' : '') + x.name, on: cmp.indexOf(x.id) >= 0, onclick: () => c.kentSet({ cmp: cmp.indexOf(x.id) >= 0 ? cmp.filter((i) => i !== x.id) : cmp.concat([x.id]).slice(-10) }) }))),
        cmp.length >= 2 ? [
          h('div', { class: 'kd-row' }, ui.toggle({ label: 'Farkları göster', on: k.diff, onclick: () => c.kentSet({ diff: !k.diff, cmpBase: k.cmpBase || cmp[0] }) }),
            k.diff ? sel_('Temel', k.cmpBase || cmp[0], cmp.map((id) => [id, kp.scen.find((x) => x.id === id).name]), (v) => c.kentSet({ cmpBase: v })) : null),
          cmpTable(state, cmp, k.diff ? (k.cmpBase || cmp[0]) : null),
        ] : note('Karşılaştırmak için en az iki senaryo seçin (en çok 10).'),
        ui.btn('Excel olarak indir', { icon: 'download', onclick: () => c.kentStatsXlsx(), title: 'Açık senaryonun ve seçili senaryoların istatistikleri, bina listesi' })), kp.scen.length + '', 'kd-cmp'),
    ];
  };
  function cmpTable(state, ids, base) {
    const kp = P(state);
    const cols = ids.map((id) => { const sc = kp.scen.find((x) => x.id === id); return { sc: sc, s: scenStats(state, sc) }; });
    const b = base ? cols.find((x) => x.sc.id === base) : null;
    return h('div', { class: 'kd-tblw' }, h('table', { class: 'kd-tbl' },
      h('thead', {}, h('tr', {}, h('th', {}, ''), cols.map((x) => h('th', { key: x.sc.id }, x.sc.name)))),
      h('tbody', {}, ROWS.map((r) => h('tr', { key: r[0] }, h('td', {}, r[1]), cols.map((x) => {
        const v = x.s[r[0]];
        if (b && x !== b) { const d = v - b.s[r[0]]; return h('td', { key: x.sc.id, class: 'mono ' + (d > 1e-9 ? 'up' : d < -1e-9 ? 'down' : '') }, (d > 0 ? '+' : d < 0 ? '−' : '±') + r[2](Math.abs(d)).replace(/^%/, '%')); }
        return h('td', { key: x.sc.id, class: 'mono' + (b === x ? ' base' : '') }, r[2](v));
      }))))));
  }

  /* ---------------- simülasyon ---------------- */
  KU.simTab = function (state) {
    const k = kent.of(state), c = ctl(), s = k.sim, res = rt.simRes && rt.simRes.kind === s.kind ? rt.simRes : null;
    const sp = kent.dsnSunNow(), tz = kent.dsnTz();
    const o = KD.of(state.project).origin || (rt.data && rt.data.meta) || k;
    const dr = SUN.dayRange(o.lat, o.lon, { y: new Date().getFullYear(), m: s.m, d: s.d }, tz);
    const fmtH = (x) => x == null ? '—' : String(Math.floor(x)).padStart(2, '0') + ':' + String(Math.round((x % 1) * 60) % 60).padStart(2, '0');
    const preset = SUN.PRESETS.find((p) => p.m === s.m && p.d === s.d);
    return [
      ui.section('Güneş ve gölge', h('div', { class: 'sec-box' },
        ui.segmented({ label: 'Simülasyon', wide: true, value: s.kind, options: [{ v: 'shadow', label: 'Gölge' }, { v: 'hours', label: 'Güneş saati' }, { v: 'vsc', label: 'VSC' }], onchange: (v) => c.kentSim({ kind: v }) }),
        note(s.kind === 'shadow' ? 'Seçilen tarih ve saatteki gölgeler (tasarım + mevcut binalar). 3B görünümde güneş de bu konuma gelir.' : s.kind === 'hours' ? 'Seçilen günde, saat aralığında zeminin ve cephelerin aldığı doğrudan güneş süresi.' : 'Dikey gök bileşeni: cephenin gördüğü kapalı gökyüzü ışığı. Engelsiz dikey yüzey ≈ %39,6; %27 ve üstü iyi gün ışığı kabul edilir.'),
        ui.fld2('Mevsim', h('div', { class: 'kent-chips' }, SUN.PRESETS.map((p) => h('button', { key: p.id, type: 'button', class: 'sgm-b kent-chip' + (preset && preset.id === p.id ? ' on' : ''), title: p.name, onclick: () => c.kentSim({ m: p.m, d: p.d, season: p.id }) }, p.label)))),
        ui.fld2('Tarih', h('div', { class: 'kd-row' },
          h('input', { class: 'inp mono kd-pct', type: 'number', min: 1, max: 31, value: String(s.d), 'aria-label': 'Gün', onchange: (e) => c.kentSim({ d: Math.max(1, Math.min(31, Math.round(Number(e.target.value) || 1))) }) }),
          h('select', { class: 'inp', value: String(s.m), 'aria-label': 'Ay', onchange: (e) => c.kentSim({ m: Number(e.target.value) }) }, ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'].map((m, i) => h('option', { key: i, value: String(i + 1) }, m))))),
        s.kind === 'shadow' ? ui.range({ id: 'kd-hr', label: 'Saat', value: s.h, min: Math.max(0, Math.floor((dr.rise || 5) * 4) / 4), max: Math.min(24, Math.ceil((dr.set || 20) * 4) / 4), step: 0.25, text: fmtH(s.h), oninput: (v) => c.kentSim({ h: v }) }) : null,
        s.kind === 'hours' ? [
          ui.range({ id: 'kd-h0', label: 'Başlangıç', value: s.h0, min: 0, max: 23, step: 0.5, text: fmtH(s.h0), onchange: (v) => c.kentSim({ h0: Math.min(v, s.h1 - 0.5) }) }),
          ui.range({ id: 'kd-h1', label: 'Bitiş', value: s.h1, min: 1, max: 24, step: 0.5, text: fmtH(s.h1), onchange: (v) => c.kentSim({ h1: Math.max(v, s.h0 + 0.5) }) }),
          sel_('Adım', String(s.step), [['0.25', '15 dakika'], ['0.5', '30 dakika'], ['1', '1 saat']], (v) => c.kentSim({ step: Number(v) })),
        ] : null,
        num('Saat dilimi (UTC+)', tz, { id: 'tz', min: -12, max: 14, step: 0.5, set: (v) => c.kentSim({ tz: v }), hint: 'Gün doğumu ' + fmtH(dr.rise) + ' · batımı ' + fmtH(dr.set) }),
        kv([['Güneş yüksekliği', nf(sp.alt, 1) + '°'], ['Azimut', nf(sp.az, 0) + '° (kuzeyden)']]),
        s.kind !== 'shadow' ? h('div', { class: 'kd-row' },
          ui.btn('Simülasyonu çalıştır', { icon: 'target', cls: 'btn-primary', onclick: () => c.kentSimRun(), disabled: !!k.busy }),
          res ? ui.btn('Temizle', { onclick: () => c.kentSimClear() }) : null) : null,
        res && res.kind === 'hours' ? kv([['Gün boyu olası', nf(res.hours, 1) + ' sa'], ['Zemin ortalaması', nf(res.avg, 1) + ' sa'], ['En az 2 saat güneş alan zemin', '%' + nf(res.share2 * 100)], ['Cephe ortalaması', nf(res.facAvg, 1) + ' sa · ' + nf(res.fac.length) + ' nokta']]) : null,
        res && res.ctxNote ? note(res.ctxNote, 'warn') : null,
        res && res.terrain ? note('Arazi kotları hesaba katıldı: binalar kendi zemin kotunda; gölge eğime göre uzar ya da kısalır, tepeler hem zemini hem cepheleri gölgeler.') : null,
        res && res.kind === 'vsc' ? kv([['Cephe ortalaması', '%' + nf(res.avg, 1)], ['En düşük', '%' + nf(res.min, 1)], ['%27 ve üstü', '%' + nf(res.share27 * 100) + ' nokta'], ['Örnek nokta', nf(res.fac.length)]]) : null,
        s.kind !== 'shadow' ? note('Hesap düz zemin varsayar; binalar prizma (çatı eğimi ufka eklenmez). Mevcut bina yükseklikleri uydu kestirimidir.') : null), null, 'kd-sun'),
      ui.section('Yol gürültüsü', h('div', { class: 'sec-box' },
        ui.toggle({ label: 'Gürültü bantlarını göster', on: k.noise, onclick: () => c.kentSet({ noise: !k.noise }) }),
        (() => { const rd = KD.cur(P(state)).objs.filter((o2) => o2.t === 'road' && o2.noise && o2.noise.on); return rd.length ? kv(rd.map((r) => [r.name, nf(D.noiseAt(r.noise, 10)) + ' dBA · ' + nf(D.noiseDist(r.noise)) + ' m'])) : note('Bir yol seçip “Gürültü kaynağı”nı açın.'); })()), null, 'kd-nz'),
    ];
  };
})();
