/* ==========================================================================
   91-ui-kent-fiz.js — Fizibilite sekmesi ve rapor önizlemesi (glass)
   Sekme: yönetici özeti (kutucuklar), yapılaşma parametreleri ve diyagramlar (Hektar'daki istatistik kategorileri:
   emsal, TAKS, kat, yükseklik, brüt / net / iç alan ve oranları, daire dağılımı, işlev dağılımı, otopark),
   maliyet / gelir / finansman varsayımları, maliyet ve gelir dağılımı, nakit akışı, duyarlılık; rapor künyesi ve
   çıktılar (A4 önizleme, PDF, formüllü Excel). Grafikler 90-ctl-kent-fiz.js'teki çizicilerden gelir.
   ========================================================================== */
(function () {
  const App = window.App;
  const h = App.h;
  const ui = App.ui;
  const kent = App.kent;
  const rt = kent.rt;
  const C = App.cost;
  const ctl = () => App.ctl;
  if (!C) return;
  const KF = (ui.kentFiz = {});
  KF.memo = {};
  const note = (t, cls) => h('p', { class: 'note' + (cls ? ' ' + cls : '') }, t);

  // SVG grafiği kutuya yerleştir (içerik değişmedikçe DOM'a dokunulmaz)
  function chart(key, w, hgt, svg, label) {
    const markup = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 -2 ' + w + ' ' + (hgt + 4) + '" width="100%" role="img" aria-label="' + label.replace(/"/g, '') + '">' + svg + '</svg>';
    return h('div', { key: key, class: 'kfz-chart', ref: (el) => { if (el && el.__m !== markup) { el.__m = markup; el.innerHTML = markup; } } });
  }
  function numIn(label, value, set, o) {
    o = o || {};
    return ui.fld2(label, h('div', { class: 'kd-num' },
      h('input', { class: 'inp mono', type: 'number', inputmode: 'decimal', min: o.min, max: o.max, step: o.step || 1, value: value == null ? '' : String(Math.round(value * 1000) / 1000), 'aria-label': label,
        onchange: (e) => { const v = parseFloat(String(e.target.value).replace(',', '.')); if (isFinite(v)) set(v); } }),
      o.unit ? h('span', { class: 'kd-unit' }, o.unit) : null), o.hint);
  }
  const pctIn = (label, v, set, o) => numIn(label, Math.round(v * 1000) / 10, (x) => set(x / 100), Object.assign({ unit: '%', step: 0.5, min: 0 }, o || {}));
  function tiles(list) { return h('div', { class: 'kfz-tiles' }, list.map((t, i) => h('div', { key: i, class: 'kfz-tile' + (t[3] ? ' ' + t[3] : '') }, h('span', {}, t[0]), h('b', {}, t[1]), t[2] ? h('i', {}, t[2]) : null))); }

  KF.tab = function (state) {
    const c = ctl(), F = kent.fizCalc(), f = kent.fizOf(), a = F.a, m = f.meta || {}, fm = kent.fizFmt, CH = kent.fizCharts;
    const set = (fn) => c.kentFizSet(fn);
    if (!F.ok) return [ui.section('Fizibilite', h('div', { class: 'sec-box' }, note('Fizibilite için senaryoda zemin üstü brüt alanı olan en az bir bina gerekir. Tasarım sekmesinden bina çizin ya da bir üretim zonunda bina üretin.'), ui.btn('Tasarım sekmesine geç', { onclick: () => c.kentSet({ tab: 'tasarim' }) })))];
    const r = F.res, s = F.s, cur = a.currency, X = kent.fizData(F), MS = (v) => fm.moneyS(v, cur);
    const ok = r.margin >= a.targetMargin, changed = (r.changed || []).length > 0;
    const W = 330;
    return [
      ui.section('Yönetici özeti · ' + F.sc.name, h('div', { class: 'sec-box' },
        changed ? null : note('Fiyatlar ÖRNEKTİR: aşağıdaki varsayımlara kendi birim maliyet ve satış değerlerinizi girin.', 'warn'),
        tiles([
          ['Kâr', MS(r.profit), 'marj ' + fm.pct(r.margin) + ' · hedef ' + fm.pct(a.targetMargin, 0), ok ? 'ok' : 'bad'],
          ['İç verim oranı', r.irr == null ? '—' : fm.pct(r.irr), 'NPV ' + MS(r.npv)],
          ['Toplam maliyet', MS(r.total), fm.nf(r.costPerM2) + ' ' + cur + '/m²'],
          ['Net satış geliri', MS(r.revenue.net), fm.nf(r.salePerM2) + ' ' + cur + '/m²'],
          ['Başabaş fiyat', r.breakEven && r.breakEven.pricePerM2 ? fm.nf(r.breakEven.pricePerM2) + ' ' + cur + '/m²' : '—', 'mevcut ' + fm.nf(r.breakEven ? r.breakEven.currentPricePerM2 : 0)],
          ['Kalıntı arsa değeri', MS(r.residualLand), 'hedef marjla ödenebilir'],
          ['En yüksek finansman', MS(r.peakFunding), 'özkaynak ' + fm.pct(a.finance.equity, 0)],
          ['Geri ödeme', r.paybackMonth == null ? '—' : r.paybackMonth + '. ay', 'inşaat ' + a.finance.months + ' ay'],
        ]),
        h('div', { class: 'kd-row kfz-acts' },
          ui.btn('Raporu görüntüle', { icon: 'pdf', cls: 'btn-primary', onclick: () => c.kentFizPreview(true) }),
          ui.btn('PDF', { icon: 'download', onclick: () => c.kentFizPdf(), title: 'Resmî biçimde A4 rapor (6 sayfa, Türkçe yazı tipi gömülü)' }),
          ui.btn('Excel', { icon: 'download', onclick: () => c.kentFizXlsx(), title: 'Canlı formüllü maliyet, gelir ve nakit akışı kitabı' }))), null, 'kfz-sum'),

      ui.section('Yapılaşma parametreleri', h('div', { class: 'sec-box' },
        tiles([
          ['Brüt inşaat (GFA)', fm.nf(s.gfa) + ' m²', 'taban ' + fm.nf(s.foot) + ' m²'], ['Net alan (NIA)', fm.nf(s.nia) + ' m²', 'NIA / GFA ' + fm.nf(s.eff, 2)],
          ['Emsal · TAKS', fm.nf(s.far, 2) + ' · ' + fm.nf(s.scr, 2), 'alan ' + fm.nf(s.siteArea) + ' m²'], ['Kat · yükseklik', fm.nf(s.floors, 1) + ' · ' + fm.nf(s.height, 1) + ' m', 'en yüksek ' + fm.nf(s.maxH, 1) + ' m'],
          ['Daire', fm.nf(s.units), fm.nf(s.buildings) + ' bina'], ['Otopark', fm.nf(s.spots), 'ihtiyaç ' + fm.nf(s.spotsNeed) + ' · ' + fm.nf(s.ratio, 2) + ' / daire'],
        ]),
        h('b', { class: 'kfz-h' }, 'Hedeflerle karşılaştırma'),
        (function () { const g = CH.bullets(X.bul, { mode: 'app', w: W, fs: 11 }); return chart('bul', W, g.h, g.svg, 'Hedeflerle karşılaştırma'); })(),
        h('b', { class: 'kfz-h' }, 'Daire karması · gerçekleşen / hedef'),
        (function () { const g = CH.groupBars(X.mix.cats, [{ name: 'Gerçekleşen', role: 's1', values: X.mix.real }, { name: 'Hedef', role: 's2', values: X.mix.target }], { mode: 'app', w: W, h: 130, fs: 11, fmt: (v) => '%' + fm.nf(v, 0) }); return chart('mix', W, g.h, g.svg, 'Daire karması'); })(),
        X.byF.length ? h('b', { class: 'kfz-h' }, 'İşleve göre brüt alan') : null,
        X.byF.length ? (function () { const g = CH.hbars(X.byF, { mode: 'app', w: W, fs: 11, fmt: (v) => fm.nf(v) + ' m²' }); return chart('fn', W, g.h, g.svg, 'İşleve göre brüt alan'); })() : null), null, 'kfz-par'),

      ui.section('Maliyet ve gelir varsayımları', h('div', { class: 'sec-box' },
        ui.fld2('Kalite', ui.segmented({ label: 'Kalite', wide: true, value: a.preset, options: C.PRESETS.map((p) => ({ v: p.id, label: p.label.replace(' (örnek)', '') })), onchange: (v) => set((x) => { x.preset = v; }) })),
        ui.fld2('Para birimi', h('input', { class: 'inp', value: a.currency, maxlength: 8, keep: true, 'aria-label': 'Para birimi', onchange: (e) => set((x) => { x.currency = e.target.value.trim() || 'TL'; }) })),
        numIn('Arsa bedeli', a.land.cost, (v) => set((x) => { x.land.cost = v; }), { unit: cur, step: 100000, min: 0, hint: 'Kalıntı değer: ' + MS(r.residualLand) }),
        pctIn('Tapu harcı', a.land.tapuHarc, (v) => set((x) => { x.land.tapuHarc = v; }), { max: 20 }),
        numIn('Konut satış fiyatı', a.sales.base, (v) => set((x) => { x.sales.base = v; }), { unit: cur + '/m²', step: 500, min: 0 }),
        numIn('Ticari satış fiyatı', a.sales.commercialPrice != null ? a.sales.commercialPrice : a.sales.base, (v) => set((x) => { x.sales.commercialPrice = v; }), { unit: cur + '/m²', step: 500, min: 0 }),
        numIn('Otopark satış fiyatı', a.sales.parkingPrice, (v) => set((x) => { x.sales.parkingPrice = v; }), { unit: cur + '/yer', step: 50000, min: 0, hint: 'Zorunlu otopark konut fiyatına dahilse 0' }),
        pctIn('Kat primi (her kat)', a.sales.floorPremium, (v) => set((x) => { x.sales.floorPremium = v; }), { max: 10, step: 0.1 }),
        pctIn('KDV', a.sales.vat, (v) => set((x) => { x.sales.vat = v; }), { max: 50, step: 1 }),
        ui.fld2('Fiyatlarda KDV', ui.segmented({ label: 'KDV', wide: true, value: a.sales.vatMode, options: [{ v: 'net', label: 'Dahil (düşülür)' }, { v: 'gross', label: 'Hariç' }], onchange: (v) => set((x) => { x.sales.vatMode = v; }) })),
        h('b', { class: 'kfz-h' }, 'Dolaylı giderler'),
        C.SOFT_DEFS.map((d) => h('div', { key: d.id }, pctIn(d.label, a.soft[d.id], (v) => set((x) => { x.soft[d.id] = v; }), { max: 50, step: 0.5, hint: d.base === 'revenue' ? 'gelirin yüzdesi' : 'yapım maliyetinin yüzdesi' }))),
        h('b', { class: 'kfz-h' }, 'Finansman'),
        pctIn('Kredi faizi (yıllık)', a.finance.rate, (v) => set((x) => { x.finance.rate = v; }), { max: 300, step: 1 }),
        pctIn('Özkaynak payı', a.finance.equity, (v) => set((x) => { x.finance.equity = v; }), { max: 100, step: 5 }),
        numIn('İnşaat süresi', a.finance.months, (v) => set((x) => { x.finance.months = Math.round(v); }), { unit: 'ay', min: 3, max: 120 }),
        numIn('Satış başlangıcı', a.finance.salesStart, (v) => set((x) => { x.finance.salesStart = Math.round(v); }), { unit: '. ay', min: 0, max: 120 }),
        pctIn('Ön satış payı', a.finance.presale, (v) => set((x) => { x.finance.presale = v; }), { max: 100, step: 5 }),
        pctIn('İskonto oranı (NPV)', a.finance.disc, (v) => set((x) => { x.finance.disc = v; }), { max: 300, step: 1 }),
        pctIn('Hedef kâr marjı', a.targetMargin, (v) => set((x) => { x.targetMargin = v; }), { max: 90, step: 1 }),
        h('details', { class: 'kfz-det' }, h('summary', {}, 'Birim maliyetler (metraj kalemleri)'),
          C.CLASSES.map((cl) => h('div', { key: cl.id }, numIn(cl.poz + ' ' + cl.label, C.unitPrice(cl.id, a), (v) => set((x) => { x.prices[cl.id] = v; }), { unit: cur + '/' + cl.unit, step: 100, min: 0, hint: cl.qtyBasis }))),
          ui.btn('Birim maliyetleri sıfırla', { onclick: () => set((x) => { x.prices = {}; }) })),
        ui.btn('Bütün varsayımları ÖRNEK değerlere döndür', { icon: 'reset', onclick: () => { if (window.confirm('Fizibilite varsayımları örnek değerlere dönsün mü?')) c.kentFizReset(); } })), null, 'kfz-var'),

      ui.section('Maliyet, gelir ve nakit akışı', h('div', { class: 'sec-box' },
        h('b', { class: 'kfz-h' }, 'Maliyet dağılımı'),
        (function () { const g = CH.hbars(X.costs, { mode: 'app', w: W, fs: 11, fmt: MS }); return chart('cost', W, g.h, g.svg, 'Maliyet dağılımı'); })(),
        h('b', { class: 'kfz-h' }, 'Gelir bileşimi'),
        (function () { const g = CH.hbars(X.rev, { mode: 'app', w: W, fs: 11, fmt: MS, role: 's3' }); return chart('rev', W, g.h, g.svg, 'Gelir bileşimi'); })(),
        h('b', { class: 'kfz-h' }, 'Aylık net nakit'),
        (function () { const g = CH.cashBars(r.cash.net, { mode: 'app', w: W, h: 120, fs: 11, fmt: MS }); return chart('cash', W, g.h, g.svg, 'Aylık net nakit akışı'); })(),
        h('b', { class: 'kfz-h' }, 'Kümülatif nakit (finansman dahil)'),
        (function () { const g = CH.cumLine(r.cash.cumLev, { mode: 'app', w: W, h: 120, fs: 11, fmt: MS }); return chart('cum', W, g.h, g.svg, 'Kümülatif nakit'); })(),
        h('b', { class: 'kfz-h' }, 'Duyarlılık · ±%10 değişimin kâra etkisi'),
        (function () { const g = CH.tornado(X.tornado, { mode: 'app', w: W, fs: 11, fmt: MS }); return chart('tor', W, g.h, g.svg, 'Duyarlılık'); })(),
        (r.warnings || []).length ? h('details', { class: 'kfz-det' }, h('summary', {}, 'Uyarılar (' + r.warnings.length + ')'), r.warnings.map((w, i) => note(String(w.text || w), 'warn kfz-w' + i))) : null), null, 'kfz-ch'),

      ui.section('Rapor künyesi', h('div', { class: 'sec-box' },
        [['name', 'Proje adı', 'ör. Galata Kentsel Dönüşüm'], ['by', 'Hazırlayan', 'Ad Soyad, unvan'], ['org', 'Kurum', 'Büro / belediye / şirket'], ['no', 'Rapor no', 'ör. 2026-014']].map((q) =>
          h('div', { key: q[0] }, ui.fld2(q[1], h('input', { class: 'inp', value: m[q[0]] || '', placeholder: q[2], maxlength: 80, keep: true, 'aria-label': q[1], onchange: (e) => set((x, mm) => { mm[q[0]] = e.target.value.trim(); }) })))),
        note('Rapor A4 dikeydir: kapak ve yönetici özeti, yapılaşma parametreleri, vaziyet ve program, maliyet (metraj), gelir ve finansman, duyarlılık, uyarılar ve imza alanları. 3B görünümdeyken rapor açılırsa kapakta o görünüm kullanılır.')), null, 'kfz-meta'),
    ];
  };

  /* A4 önizleme (paftanın üstünde) */
  KF.viewer = function (state) {
    const k = kent.of(state);
    if (!k.fz || !k.fz.open) return null;
    const c = ctl(), F = kent.fizCalc();
    if (KF.memo.F !== F || KF.memo.shot !== rt.fizShot) KF.memo = { F: F, shot: rt.fizShot, pages: kent.fizPreviewPages() };
    const pages = KF.memo.pages;
    return h('div', { class: 'kfz-view', role: 'dialog', 'aria-label': 'Fizibilite raporu önizlemesi' },
      h('div', { class: 'kfz-bar' },
        h('b', {}, 'Ön fizibilite raporu · ' + pages.length + ' sayfa'),
        h('div', { class: 'kd-row' },
          ui.btn('PDF indir', { icon: 'download', cls: 'btn-primary', onclick: () => c.kentFizPdf() }),
          ui.btn('Excel', { icon: 'download', onclick: () => c.kentFizXlsx() }),
          h('button', { type: 'button', class: 'kd-x', 'aria-label': 'Kapat', onclick: () => c.kentFizPreview(false) }, '×'))),
      pages.length ? h('div', { class: 'kfz-pages' }, pages.map((p, i) => h('img', { key: 'p' + i + ':' + p.length, class: 'kfz-page', alt: 'Rapor sayfası ' + (i + 1), src: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(p) })))
        : h('p', { class: 'note' }, 'Rapor için senaryoda bina gerekir.'));
  };
})();
