/* ==========================================================================
   90-ctl-kent-fiz.js — Kent Dokusu fizibilite: senaryo → yapılaşma parametreleri → maliyet / gelir / finansman
   --------------------------------------------------------------------------
   • Girdi: açık senaryonun istatistikleri (D.stats: proje alanı, taban, brüt, net, emsal, TAKS, kat, daire karması,
     otopark) ve bina geometrisi (çevre, cephe, ticari alan, bodrum otopark). Hesap: App.cost (38-lib-b-cost.js,
     yapı tasarımı modülünün maliyet motoru: metraj, dolaylı giderler, arsa, finansman, gelir, NPV, IRR, başabaş,
     kalıntı arsa değeri, duyarlılık, formüllü Excel).
   • Varsayımlar ve rapor künyesi project.kent.fiz'de saklanır (geri al, JSON).
   • Grafikler tek kaynaktan iki biçimde çizilir: uygulama (CSS sınıfları, açık / koyu tema) ve rapor (onaltılık renk,
     gömülü yazı tipi). Rapor A4 dikey SVG sayfalarıdır; önizleme ekranda, PDF motorda (report.js) üretilir.
   • Varsayılan fiyatlar ÖRNEKTİR; rapor ve ekran bunu açıkça yazar.
   ========================================================================== */
(function () {
  const App = window.App;
  const ctl = App.ctl;
  const kent = App.kent;
  const rt = kent.rt;
  const KD = App.kentDesign;
  const D = App.kentDsn;
  const G = D.G;
  const C = App.cost;
  if (!C) return;
  const st = () => App.store.get();
  const K = () => kent.of(st());
  const P = () => KD.of(st().project);
  const scen = () => KD.cur(P());

  const nf = (v, d) => (v == null || !isFinite(v) ? '—' : Number(v).toLocaleString('tr-TR', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }));
  const pct = (v, d) => (v == null || !isFinite(v) ? '—' : '%' + nf(v * 100, d == null ? 1 : d));
  const esc = (t) => String(t == null ? '' : t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  // para: tabloda tam, özet kutucuklarında kısaltılmış (bin / mn / mlr)
  function money(v, cur) { return v == null || !isFinite(v) ? '—' : nf(Math.round(v)) + ' ' + (cur || 'TL'); }
  function moneyS(v, cur) {
    if (v == null || !isFinite(v)) return '—';
    const a = Math.abs(v), s = v < 0 ? '−' : '';
    const t = a >= 1e9 ? nf(a / 1e9, 2) + ' mlr' : a >= 1e6 ? nf(a / 1e6, 1) + ' mn' : a >= 1e3 ? nf(a / 1e3, 0) + ' bin' : nf(a);
    return s + t + ' ' + (cur || 'TL');
  }
  kent.fizFmt = { nf: nf, pct: pct, money: money, moneyS: moneyS };

  /* ---------------- veri ---------------- */
  const SEC = { prices: 'birim fiyatlar', preset: 'kalite', soft: 'dolaylı giderler', land: 'arsa', sales: 'satış', finance: 'finansman', targetMargin: 'hedef marj' };
  kent.fizSec = SEC;
  const FIZ0 = () => ({ a: C.defaults(), meta: { name: '', by: '', org: '', no: '' } });
  function fizOf() { const f = P().fiz; return f && f.a ? f : FIZ0(); }
  kent.fizOf = fizOf;
  ctl.kentFizSet = function (fn) {
    const f = fizOf(), a = JSON.parse(JSON.stringify(f.a)), m = Object.assign({}, f.meta);
    fn(a, m);
    App.ctl.dispatch({ type: 'KD', op: 'fiz', fiz: { a: C.clamp(a), meta: m } });
  };
  ctl.kentFizReset = function () { App.ctl.dispatch({ type: 'KD', op: 'fiz', fiz: { a: C.defaults(), meta: fizOf().meta } }); };

  // senaryodan maliyet motorunun tasarım özeti
  function designOf(sc) {
    const kp = P(), objs = sc.objs.filter((o) => !o.hide);
    const s = D.stats(sc.objs, { targets: kp.targets, area: rt.data ? (rt.data.meta.polyArea || rt.data.meta.w * rt.data.meta.h) : 0 });
    const B = objs.filter((o) => o.t === 'bld' && o.lvl !== 'context');
    let per = 0, fac = 0, com = 0, maxF = 0;
    B.forEach((b) => {
      const fa = G.footArea(b), f = Math.max(1, b.floors || 1), L = G.len(b.pts, true) + (b.holes || []).reduce((t, hh) => t + G.len(hh, true), 0);
      per += L; fac += L * D.heightOf(b); maxF = Math.max(maxF, f);
      const fn = b.func || 'konut';
      if (fn === 'karma') com += fa; else if (fn !== 'konut') com += fa * f;
    });
    let bas = 0;
    objs.filter((o) => o.t === 'parking').forEach((o) => { const p = Object.assign(D.parkDefaults(), o.park || {}); if (p.kind === 'bodrum') bas += G.area(o.pts) * Math.max(1, p.levels || 1); });
    const byType = {}, unitAreas = {};
    D.UNIT_TYPES.forEach((u) => { const n = Math.round(s.byType[u.id] || 0); if (n > 0) { byType[u.label || u.id] = n; unitAreas[u.label || u.id] = (u.min + u.max) / 2; } });
    const grossSum = Object.keys(byType).reduce((t, k) => t + byType[k] * unitAreas[k], 0);
    const d = {
      parcelArea: s.siteArea, built: s.gfa, basementArea: bas, floors: Math.max(1, Math.round(s.floors || 1)), height: s.height, footprint: s.foot,
      unitTotals: { total: s.units, byType: byType, grossSum: grossSum, avgGross: s.units ? grossSum / s.units : 0 }, unitAreas: unitAreas,
      groundCommercialArea: com, parkingCap: s.spots, parkingNeed: s.spotsNeed, openArea: Math.max(0, s.siteArea - s.foot), perimeter: per, facadeArea: fac,
    };
    return { d: d, s: s, B: B, maxF: maxF };
  }
  let cache = { key: null, val: null };
  // tam hesap (senaryo ve varsayımlar değişmedikçe önbellekten)
  kent.fizCalc = function () {
    const sc = scen(), f = fizOf(), key = JSON.stringify([sc.id, sc.objs, f.a, P().targets, rt.data ? rt.data.meta.w : 0]);
    if (cache.key === key) return cache.val;
    const x = designOf(sc), a = C.clamp(f.a);
    let res = null, sens = null, err = null;
    try { res = C.compute(x.d, a); sens = C.sensitivity(x.d, a); } catch (e) { err = e; }
    const val = { sc: sc, d: x.d, s: x.s, B: x.B, maxF: x.maxF, a: a, meta: f.meta, res: res, sens: sens, err: err, ok: !!res && x.d.built > 0 };
    cache = { key: key, val: val };
    return val;
  };

  /* ================= grafikler (SVG dizgesi) =================
     mode 'app': sınıflar (styles.shared.css, açık / koyu), mode 'print': onaltılık renk ve gömülü yazı tipi.
     Palet: dataviz varsayılanı (mavi, turuncu, su yeşili, sarı); metin hep metin rengindedir, seri rengi değil. */
  const HEX = { s1: '#257de0', s2: '#f47230', s3: '#00b894', s4: '#f2a600', ink: '#191919', ink2: '#666666', grid: '#e3e3e3', base: '#9a9a9a', surf: '#ffffff', soft: '#f4f6f9' };
  const FF = "DejaVuSans, 'DejaVu Sans', Arial, sans-serif";
  function paint(mode) {
    const pr = mode === 'print';
    return {
      fill: (r, hex) => (hex ? ' fill="' + hex + '"' : pr ? ' fill="' + HEX[r] + '"' : ' class="kfz-f-' + r + '"'),
      stroke: (r, w, dash) => (pr ? ' fill="none" stroke="' + HEX[r] + '"' : ' fill="none" class="kfz-k-' + r + '"') + ' stroke-width="' + (w || 1) + '"' + (dash ? ' stroke-dasharray="' + dash + '"' : ''),
      text: (r, size, weight, anchor) => (pr ? ' fill="' + HEX[r] + '" font-family="' + FF + '"' : ' class="kfz-t-' + r + '"') + ' font-size="' + size + '"' + (weight ? ' font-weight="' + weight + '"' : '') + (anchor ? ' text-anchor="' + anchor + '"' : ''),
    };
  }
  const tip = (t) => '<title>' + esc(t) + '</title>';
  // yatay çubuk listesi: [{ label, value, color?, note? }]; tek seri → gösterge yok, değer satır sonunda
  function hbars(items, o) {
    const p = paint(o.mode), W = o.w, fs = o.fs || 11, row = o.row || fs * 2.1, lw = o.lw || W * 0.36, vw = o.vw || W * 0.2, bw = W - lw - vw - 6;
    const max = Math.max(1e-9, ...items.map((x) => Math.abs(x.value)));
    let s = '';
    items.forEach((x, i) => {
      const y = i * row, w = Math.max(x.value > 0 ? 1.5 : 0, Math.abs(x.value) / max * bw);
      s += '<text x="0" y="' + (y + row * 0.62) + '"' + p.text('ink', fs) + '>' + esc(x.label) + '</text>';
      s += '<rect x="' + lw + '" y="' + (y + row * 0.22) + '" width="' + w.toFixed(2) + '" height="' + (row * 0.56).toFixed(2) + '" rx="' + Math.min(2, row * 0.12) + '"' + p.fill(o.role || 's1', x.color) + '>' + tip(x.label + ': ' + o.fmt(x.value)) + '</rect>';
      s += '<text x="' + W + '" y="' + (y + row * 0.62) + '"' + p.text('ink2', fs * 0.92, null, 'end') + '>' + esc(o.fmt(x.value)) + (x.note ? ' · ' + esc(x.note) : '') + '</text>';
    });
    return { svg: s, h: items.length * row };
  }
  // hedefle karşılaştırma (madde grafiği): çubuk = gerçekleşen, dikey çizgi = hedef
  function bullets(rows, o) {
    const p = paint(o.mode), W = o.w, fs = o.fs || 11, row = o.row || fs * 2.4, lw = W * 0.3, vw = W * 0.24, bw = W - lw - vw - 6;
    let s = '';
    rows.forEach((r, i) => {
      const y = i * row, max = Math.max(r.value, r.target || 0) * 1.15 || 1, w = r.value / max * bw, tx = lw + (r.target || 0) / max * bw;
      s += '<text x="0" y="' + (y + row * 0.6) + '"' + p.text('ink', fs) + '>' + esc(r.label) + '</text>';
      s += '<rect x="' + lw + '" y="' + (y + row * 0.3) + '" width="' + bw + '" height="' + (row * 0.4) + '" rx="1.5"' + p.fill('soft') + '/>';
      s += '<rect x="' + lw + '" y="' + (y + row * 0.3) + '" width="' + Math.max(0.5, w).toFixed(2) + '" height="' + (row * 0.4) + '" rx="1.5"' + p.fill(r.ok === false ? 's2' : 's1') + '>' + tip(r.label + ': ' + r.fmt(r.value) + (r.target ? ' · hedef ' + r.fmt(r.target) : '')) + '</rect>';
      if (r.target) s += '<line x1="' + tx.toFixed(2) + '" x2="' + tx.toFixed(2) + '" y1="' + (y + row * 0.16) + '" y2="' + (y + row * 0.84) + '"' + p.stroke('ink', Math.max(1, fs * 0.16)) + '/>';
      s += '<text x="' + W + '" y="' + (y + row * 0.6) + '"' + p.text('ink2', fs * 0.92, null, 'end') + '>' + esc(r.fmt(r.value) + (r.target ? ' / ' + r.fmt(r.target) : '')) + '</text>';
    });
    return { svg: s, h: rows.length * row };
  }
  // gruplu dikey çubuk: iki seri (gerçekleşen / hedef), gösterge ve seçili etiketler
  function groupBars(cats, series, o) {
    const p = paint(o.mode), W = o.w, H = o.h, fs = o.fs || 11, top = fs * 2.2, bot = fs * 1.8, ph = H - top - bot;
    const max = Math.max(1e-9, ...series.flatMap((sr) => sr.values));
    const gw = W / cats.length, bw = Math.min(gw * 0.34, fs * 2.4);
    let s = '';
    // gösterge
    let lx = 0;
    series.forEach((sr) => { s += '<rect x="' + lx + '" y="' + (fs * 0.25) + '" width="' + fs * 0.8 + '" height="' + fs * 0.8 + '" rx="1"' + p.fill(sr.role) + '/><text x="' + (lx + fs * 1.1) + '" y="' + fs + '"' + p.text('ink2', fs * 0.9) + '>' + esc(sr.name) + '</text>'; lx += fs * 1.6 + sr.name.length * fs * 0.55; });
    s += '<line x1="0" x2="' + W + '" y1="' + (top + ph) + '" y2="' + (top + ph) + '"' + p.stroke('base', 0.8) + '/>';
    cats.forEach((c, i) => {
      const cx = i * gw + gw / 2;
      series.forEach((sr, j) => {
        const v = sr.values[i], hh = v / max * ph, x = cx + (j - series.length / 2) * (bw + 1) + 0.5;
        s += '<rect x="' + x.toFixed(2) + '" y="' + (top + ph - hh).toFixed(2) + '" width="' + bw.toFixed(2) + '" height="' + Math.max(0, hh).toFixed(2) + '" rx="1.2"' + p.fill(sr.role) + '>' + tip(c + ' · ' + sr.name + ': ' + o.fmt(v)) + '</rect>';
        if (j === 0) s += '<text x="' + (x + bw / 2).toFixed(2) + '" y="' + (top + ph - hh - fs * 0.35).toFixed(2) + '"' + p.text('ink2', fs * 0.8, null, 'middle') + '>' + esc(o.fmt(v)) + '</text>';
      });
      s += '<text x="' + cx.toFixed(2) + '" y="' + (top + ph + fs * 1.3) + '"' + p.text('ink', fs * 0.9, null, 'middle') + '>' + esc(c) + '</text>';
    });
    return { svg: s, h: H };
  }
  // aylık net nakit: artı mavi, eksi turuncu (kutupluluk); sıfır çizgisi; 6 ayda bir etiket
  function cashBars(vals, o) {
    const p = paint(o.mode), W0 = o.w, H = o.h, fs = o.fs || 11, top = fs * 0.6, bot = fs * 1.7, ph = H - top - bot, n = vals.length, W = W0 - fs * 5.5;
    const mx = Math.max(1e-9, ...vals.map(Math.abs)), pmax = Math.max(0, ...vals), nmax = Math.max(0, ...vals.map((v) => -v));
    const span = (pmax + nmax) || mx, y0 = top + ph * pmax / span, bw = W / n;
    let s = '';
    vals.forEach((v, i) => {
      const hh = Math.abs(v) / span * ph, x = i * bw + bw * 0.12;
      s += '<rect x="' + x.toFixed(2) + '" y="' + (v >= 0 ? y0 - hh : y0).toFixed(2) + '" width="' + Math.max(0.4, bw * 0.76).toFixed(2) + '" height="' + Math.max(0.2, hh).toFixed(2) + '" rx="' + Math.min(1, bw * 0.2).toFixed(2) + '"' + p.fill(v >= 0 ? 's1' : 's2') + '>' + tip('Ay ' + i + ': ' + o.fmt(v)) + '</rect>';
      if (i % 6 === 0) s += '<text x="' + (i * bw + bw / 2).toFixed(2) + '" y="' + (H - fs * 0.4) + '"' + p.text('ink2', fs * 0.8, null, 'middle') + '>' + i + '</text>';
    });
    s += '<line x1="0" x2="' + W + '" y1="' + y0.toFixed(2) + '" y2="' + y0.toFixed(2) + '"' + p.stroke('base', 0.8) + '/>';
    s += '<text x="' + W0 + '" y="' + (top + fs * 0.7) + '"' + p.text('ink2', fs * 0.8, null, 'end') + '>' + esc(o.fmt(pmax)) + '</text><text x="' + W0 + '" y="' + (top + ph) + '"' + p.text('ink2', fs * 0.8, null, 'end') + '>' + esc(o.fmt(-nmax)) + '</text>';
    return { svg: s, h: H };
  }
  // kümülatif nakit (tek çizgi), sıfır çizgisi, en düşük nokta = en yüksek finansman ihtiyacı
  function cumLine(vals, o) {
    const p = paint(o.mode), W = o.w, H = o.h, fs = o.fs || 11, top = fs * 1.2, bot = fs * 2.8, ph = H - top - bot, n = vals.length;
    const mn = Math.min(0, ...vals), mx = Math.max(0, ...vals), sp = (mx - mn) || 1;
    const X = (i) => (n > 1 ? i / (n - 1) * W : 0), Y = (v) => top + (mx - v) / sp * ph;
    let d = '', im = 0;
    vals.forEach((v, i) => { d += (i ? 'L' : 'M') + X(i).toFixed(2) + ' ' + Y(v).toFixed(2); if (v < vals[im]) im = i; });
    let s = '<line x1="0" x2="' + W + '" y1="' + Y(0).toFixed(2) + '" y2="' + Y(0).toFixed(2) + '"' + p.stroke('base', 0.8) + '/>';
    s += '<path d="' + d + '"' + p.stroke('s1', Math.max(1.2, fs * 0.17)) + ' stroke-linejoin="round"/>';
    s += '<circle cx="' + X(im).toFixed(2) + '" cy="' + Y(vals[im]).toFixed(2) + '" r="' + (fs * 0.35) + '"' + p.fill('s2') + '>' + tip('En düşük: ay ' + im + ' · ' + o.fmt(vals[im])) + '</circle>';
    s += '<text x="' + Math.max(fs * 7, Math.min(W - fs * 7, X(im))).toFixed(2) + '" y="' + Math.min(H - bot + fs * 0.2, Y(vals[im]) + fs * 1.4).toFixed(2) + '"' + p.text('ink2', fs * 0.82, null, 'middle') + '>en yüksek finansman · ay ' + im + ' · ' + esc(o.fmt(vals[im])) + '</text>';
    s += '<text x="' + W + '" y="' + (Y(vals[n - 1]) - fs * 0.5).toFixed(2) + '"' + p.text('ink', fs * 0.85, 'bold', 'end') + '>' + esc(o.fmt(vals[n - 1])) + '</text>';
    for (let i = 0; i < n; i += 6) s += '<text x="' + X(i).toFixed(2) + '" y="' + (H - fs * 0.4) + '"' + p.text('ink2', fs * 0.8, null, 'middle') + '>' + i + '</text>';
    return { svg: s, h: H };
  }
  // duyarlılık (kasırga): ±%10 değişimin kâra etkisi; azalış turuncu, artış mavi, taban çizgisi ortada
  function tornado(rows, o) {
    const p = paint(o.mode), W = o.w, fs = o.fs || 11, row = fs * 2.1, lw = W * 0.3, bw = W - lw, base = rows.length ? rows[0].base : 0;
    const sp = Math.max(1e-9, ...rows.flatMap((r) => [Math.abs(r.low - base), Math.abs(r.high - base)]));
    const cx = lw + bw / 2, k = (bw / 2 - fs * 4) / sp;
    let s = '';
    rows.forEach((r, i) => {
      const y = i * row;
      s += '<text x="0" y="' + (y + row * 0.62) + '"' + p.text('ink', fs) + '>' + esc(r.label) + '</text>';
      [[r.low, '−%10'], [r.high, '+%10']].forEach((q) => {
        const dv = q[0] - base, w = Math.abs(dv) * k, x = dv >= 0 ? cx : cx - w;
        s += '<rect x="' + x.toFixed(2) + '" y="' + (y + row * 0.2) + '" width="' + Math.max(0.3, w).toFixed(2) + '" height="' + (row * 0.6) + '" rx="1"' + p.fill(dv >= 0 ? 's1' : 's2') + '>' + tip(r.label + ' ' + q[1] + ': kâr ' + o.fmt(q[0]) + ' (' + (dv >= 0 ? '+' : '') + o.fmt(dv) + ')') + '</rect>';
        s += '<text x="' + (dv >= 0 ? cx + Math.max(w, 0) + fs * 0.8 : cx - w - fs * 0.8).toFixed(2) + '" y="' + (y + row * 0.62) + '"' + p.text('ink2', fs * 0.8, null, dv >= 0 ? 'start' : 'end') + '>' + (dv >= 0 ? '+' : '') + esc(o.fmt(dv)) + '</text>';
      });
    });
    s += '<line x1="' + cx + '" x2="' + cx + '" y1="0" y2="' + rows.length * row + '"' + p.stroke('base', 0.8) + '/>';
    return { svg: s, h: rows.length * row };
  }
  kent.fizCharts = { hbars: hbars, bullets: bullets, groupBars: groupBars, cashBars: cashBars, cumLine: cumLine, tornado: tornado, paint: paint, HEX: HEX };

  /* ---------------- grafik verileri (ekran ve rapor ortak) ---------------- */
  kent.fizData = function (F) {
    const r = F.res, s = F.s, tg = P().targets, cur = F.a.currency;
    const funcs = kent.funcList ? kent.funcList() : D.FUNCS;
    const byF = funcs.filter((f) => s.byFunc[f.id]).map((f) => ({ label: f.label, value: s.byFunc[f.id], color: f.color, note: pct(s.byFunc[f.id] / (s.gfa || 1), 0) }));
    const mixTot = D.UNIT_TYPES.reduce((t, u) => t + (Number(tg.mix[u.id]) || 0), 0) || 1, uTot = Object.keys(s.byType).reduce((t, k) => t + s.byType[k], 0) || 1;
    const mix = { cats: D.UNIT_TYPES.map((u) => u.label || u.id), real: D.UNIT_TYPES.map((u) => (s.byType[u.id] || 0) / uTot * 100), target: D.UNIT_TYPES.map((u) => (Number(tg.mix[u.id]) || 0) / mixTot * 100) };
    const bul = [
      { label: 'Emsal (KAKS)', value: s.far, target: tg.far, fmt: (v) => nf(v, 2), ok: !tg.far || s.far <= tg.far * 1.001 },
      { label: 'TAKS', value: s.scr, target: tg.scr, fmt: (v) => nf(v, 2), ok: !tg.scr || s.scr <= tg.scr * 1.001 },
      { label: 'Ortalama kat', value: s.floors, target: tg.floors, fmt: (v) => nf(v, 1) },
      { label: 'Yeşil alan oranı', value: s.green, target: tg.green, fmt: (v) => pct(v, 0), ok: !tg.green || s.green >= tg.green * 0.999 },
      { label: 'Otopark / daire', value: s.ratio, target: tg.parkRatio, fmt: (v) => nf(v, 2), ok: !tg.parkRatio || !s.units || s.ratio >= tg.parkRatio * 0.999 },
    ];
    if (!r) return { byF: byF, mix: mix, bul: bul };
    const sub = C.groupSubtotals(r.boq);
    const costs = Object.keys(C.GROUPS).map((g) => ({ label: C.GROUPS[g], value: sub[g] || 0 }))
      .concat(r.softItems.map((x) => ({ label: x.label, value: x.amount })))
      .concat([{ label: 'Arsa ve tapu harcı', value: r.land + r.landTax }, { label: 'Finansman', value: r.finance }]).filter((x) => x.value > 0.5);
    const rev = r.revenue.rows.map((x) => ({ label: x.type + ' (' + nf(x.count) + ')', value: x.amount }))
      .concat(r.revenue.commercial > 0 ? [{ label: 'Ticari ve diğer', value: r.revenue.commercial }] : [])
      .concat(r.revenue.parking > 0 ? [{ label: 'Otopark (' + nf(r.revenue.stalls) + ')', value: r.revenue.parking }] : []);
    return { byF: byF, mix: mix, bul: bul, costs: costs, rev: rev, cash: r.cash, cur: cur, tornado: F.sens ? F.sens.tornado : [] };
  };

  /* ================= rapor sayfaları (A4, mm) ================= */
  const PW = 210, PH = 297, ML = 18, MR = 18, CW = PW - ML - MR;
  function wrap(t, maxW, fs) { const per = Math.max(8, Math.floor(maxW / (fs * 0.53))), out = []; String(t).split('\n').forEach((para) => { let line = ''; para.split(' ').forEach((w) => { if ((line + ' ' + w).trim().length > per) { if (line) out.push(line); line = w; } else line = (line + ' ' + w).trim(); }); out.push(line); }); return out; }
  function textBlock(x, y, t, maxW, fs, role, weight) { const p = paint('print'), L = wrap(t, maxW, fs); return { svg: L.map((l, i) => '<text x="' + x + '" y="' + (y + i * fs * 1.45) + '"' + p.text(role || 'ink', fs, weight) + '>' + esc(l) + '</text>').join(''), h: L.length * fs * 1.45 }; }
  // tablo: cols [{ t, w (mm), a: 'l'|'r' }], rows [[...]] ; bold: satır dizinleri; dönen { svg, h }
  function table(x, y, cols, rows, o) {
    o = o || {};
    const p = paint('print'), fs = o.fs || 2.9, rh = o.rh || 5.4, bold = new Set(o.bold || []);
    let s = '', yy = y;
    s += '<rect x="' + x + '" y="' + yy + '" width="' + cols.reduce((t, c) => t + c.w, 0) + '" height="' + rh + '" fill="#eef2f8"/>';
    let cx = x;
    cols.forEach((c) => { s += '<text x="' + (c.a === 'r' ? cx + c.w - 1.5 : cx + 1.5) + '" y="' + (yy + rh * 0.68) + '"' + p.text('ink', fs * 0.95, 'bold', c.a === 'r' ? 'end' : null) + '>' + esc(c.t) + '</text>'; cx += c.w; });
    yy += rh;
    rows.forEach((r, i) => {
      if (i % 2 === 1) s += '<rect x="' + x + '" y="' + yy + '" width="' + cols.reduce((t, c) => t + c.w, 0) + '" height="' + rh + '" fill="#f8f9fb"/>';
      cx = x;
      cols.forEach((c, j) => { s += '<text x="' + (c.a === 'r' ? cx + c.w - 1.5 : cx + 1.5) + '" y="' + (yy + rh * 0.68) + '"' + p.text('ink', fs, bold.has(i) ? 'bold' : null, c.a === 'r' ? 'end' : null) + '>' + esc(r[j]) + '</text>'; cx += c.w; });
      yy += rh;
    });
    s += '<line x1="' + x + '" x2="' + (x + cols.reduce((t, c) => t + c.w, 0)) + '" y1="' + yy + '" y2="' + yy + '" stroke="#c9ced6" stroke-width="0.3"/>';
    return { svg: s, h: yy - y };
  }
  function heading(y, no, t) { const p = paint('print'); return '<text x="' + ML + '" y="' + y + '"' + p.text('ink', 4.6, 'bold') + '>' + esc((no ? no + '. ' : '') + t) + '</text><line x1="' + ML + '" x2="' + (PW - MR) + '" y1="' + (y + 2) + '" y2="' + (y + 2) + '" stroke="#257de0" stroke-width="0.5"/>'; }
  function sub(y, t) { const p = paint('print'); return '<text x="' + ML + '" y="' + y + '"' + p.text('ink', 3.4, 'bold') + '>' + esc(t) + '</text>'; }
  function frame(F, n, N, body) {
    const p = paint('print'), today = F.date;
    return '<svg xmlns="http://www.w3.org/2000/svg" width="210mm" height="297mm" viewBox="0 0 210 297"><rect width="210" height="297" fill="#ffffff"/>' +
      '<text x="' + ML + '" y="11"' + p.text('ink2', 2.6) + '>ÖN FİZİBİLİTE RAPORU · ' + esc(F.title) + '</text>' +
      '<text x="' + (PW - MR) + '" y="11"' + p.text('ink2', 2.6, null, 'end') + '>' + esc(F.reportNo) + '</text>' +
      '<line x1="' + ML + '" x2="' + (PW - MR) + '" y1="13" y2="13" stroke="#c9ced6" stroke-width="0.3"/>' + body +
      '<line x1="' + ML + '" x2="' + (PW - MR) + '" y1="283" y2="283" stroke="#c9ced6" stroke-width="0.3"/>' +
      '<text x="' + ML + '" y="288"' + p.text('ink2', 2.4) + '>archtools · Kent Dokusu · ' + esc(today) + ' · ' + esc(F.assume) + '</text>' +
      '<text x="' + (PW - MR) + '" y="288"' + p.text('ink2', 2.4, null, 'end') + '>Sayfa ' + n + ' / ' + N + '</text></svg>';
  }
  function kpiBoxes(x, y, items, cols, bw, bh) {
    const p = paint('print');
    let s = '';
    items.forEach((it, i) => {
      const cx = x + (i % cols) * (bw + 3), cy = y + Math.floor(i / cols) * (bh + 3);
      s += '<rect x="' + cx + '" y="' + cy + '" width="' + bw + '" height="' + bh + '" rx="2" fill="#f4f6f9" stroke="#dfe4eb" stroke-width="0.3"/>';
      s += '<text x="' + (cx + 3) + '" y="' + (cy + 5.2) + '"' + p.text('ink2', 2.5) + '>' + esc(it[0]) + '</text>';
      s += '<text x="' + (cx + 3) + '" y="' + (cy + 11.5) + '"' + p.text('ink', 4.4, 'bold') + '>' + esc(it[1]) + '</text>';
      if (it[2]) s += '<text x="' + (cx + 3) + '" y="' + (cy + 15.6) + '"' + p.text('ink2', 2.3) + '>' + esc(it[2]) + '</text>';
    });
    return s;
  }
  // vaziyet planı: tasarım nesneleri kutuya ölçekli; kuzey oku ve çizgisel ölçek
  function planSvg(objs, x, y, w, h) {
    const vis = objs.filter((o) => !o.hide && o.pts && o.pts.length && o.t !== 'ref');
    if (!vis.length) return '';
    const b = G.bbox(vis.flatMap((o) => o.pts)), pad = 6, sc = Math.min((w - 2 * pad) / Math.max(1, b.x1 - b.x0), (h - 2 * pad) / Math.max(1, b.y1 - b.y0));
    const ox = x + (w - (b.x1 - b.x0) * sc) / 2, oy = y + (h + (b.y1 - b.y0) * sc) / 2;
    const T = (q) => (ox + (q[0] - b.x0) * sc).toFixed(2) + ' ' + (oy - (q[1] - b.y0) * sc).toFixed(2);
    const path = (pts, cl) => 'M' + pts.map(T).join('L') + (cl ? 'Z' : '');
    const lw = (m) => Math.max(0.15, m * sc).toFixed(2);
    let s = '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" fill="#fbfbf9" stroke="#dfe4eb" stroke-width="0.3"/>';
    vis.filter((o) => o.t === 'zone').forEach((o) => { s += '<path d="' + path(o.pts, true) + '" fill="#f2e2b5" fill-opacity="0.5" stroke="#c98b1a" stroke-width="0.25" stroke-dasharray="1.2 0.8"/>'; });
    vis.filter((o) => o.t === 'park').forEach((o) => { s += '<path d="' + path(o.pts, true) + '" fill="#b5d3a0" stroke="#5e8c4c" stroke-width="0.2"/>'; });
    vis.filter((o) => o.t === 'parking').forEach((o) => { s += '<path d="' + path(o.pts, true) + '" fill="#d5d5d2" stroke="#8c8c88" stroke-width="0.2"/>'; const L = kent.dsnPark ? kent.dsnPark(o) : null; if (L && L.spots.length && sc > 0.25) s += '<path d="' + L.spots.map((q) => path(q, true)).join('') + '" fill="none" stroke="#ffffff" stroke-width="0.12"/>'; });
    vis.filter((o) => o.t === 'road').forEach((o) => { s += '<path d="' + path(o.pts, false) + '" fill="none" stroke="#a9a9a6" stroke-width="' + lw(o.width || 7) + '" stroke-linecap="round" stroke-linejoin="round"/>'; });
    vis.filter((o) => o.t === 'bld').forEach((o) => {
      s += '<path d="' + path(o.pts, true) + (o.holes || []).map((hh) => path(hh, true)).join('') + '" fill-rule="evenodd" fill="' + (kent.dsnColor ? kent.dsnColor(o, 'func') : '#e9c46a') + '" stroke="#17181b" stroke-width="0.25"/>';
      const c = G.centroid(o.pts);
      if (o.lvl !== 'context') s += '<text x="' + T(c).split(' ')[0] + '" y="' + (parseFloat(T(c).split(' ')[1]) + 1) + '" font-family="' + FF + '" font-size="2.6" font-weight="bold" text-anchor="middle" fill="#17181b">' + o.floors + 'K</text>';
    });
    vis.filter((o) => o.t === 'tree' || o.t === 'treeline').forEach((o) => (o.t === 'tree' ? [o.pts[0]] : D.treeLine(o.pts, o.spacing)).forEach((q) => { const t = T(q).split(' '); s += '<circle cx="' + t[0] + '" cy="' + t[1] + '" r="' + Math.max(0.5, (o.h || 8) * 0.35 * sc).toFixed(2) + '" fill="#6e9b5a" fill-opacity="0.8"/>'; }));
    vis.filter((o) => o.t === 'site').forEach((o) => { s += '<path d="' + path(o.pts, true) + '" fill="none" stroke="#17181b" stroke-width="0.45" stroke-dasharray="2.4 1.2"/>'; });
    // kuzey oku ve ölçek çubuğu
    s += '<g transform="translate(' + (x + w - 8) + ' ' + (y + 9) + ')"><path d="M0 -5L2.4 2.5L0 1.2L-2.4 2.5Z" fill="#17181b"/><text x="0" y="6.5" font-family="' + FF + '" font-size="2.6" text-anchor="middle" fill="#17181b">K</text></g>';
    const nice = [5, 10, 20, 25, 50, 100, 200, 250, 500, 1000].find((m) => m * sc >= w * 0.18) || 1000, bl = nice * sc;
    s += '<g transform="translate(' + (x + 5) + ' ' + (y + h - 5) + ')"><rect x="0" y="-1.2" width="' + (bl / 2).toFixed(2) + '" height="1.2" fill="#17181b"/><rect x="' + (bl / 2).toFixed(2) + '" y="-1.2" width="' + (bl / 2).toFixed(2) + '" height="1.2" fill="#ffffff" stroke="#17181b" stroke-width="0.2"/><text x="0" y="-2.2" font-family="' + FF + '" font-size="2.4" fill="#17181b">0</text><text x="' + bl.toFixed(2) + '" y="-2.2" font-family="' + FF + '" font-size="2.4" text-anchor="end" fill="#17181b">' + nice + ' m</text></g>';
    return s;
  }

  kent.fizPages = function (opt) {
    opt = opt || {};
    const F0 = kent.fizCalc();
    if (!F0.ok) return [];
    const k = K(), r = F0.res, s = F0.s, a = F0.a, cur = a.currency, m = F0.meta || {}, X = kent.fizData(F0), tg = P().targets, p = paint('print');
    const date = new Date().toLocaleDateString('tr-TR', { day: '2-digit', month: 'long', year: 'numeric' });
    const title = (m.name || k.name || F0.sc.name || 'Kentsel tasarım').slice(0, 70);
    const changed = (r.changed || []).length > 0;
    const F = { title: title, date: date, reportNo: m.no ? 'Rapor no: ' + m.no : '', assume: changed ? 'Kullanıcı varsayımları' : 'ÖRNEK varsayımlar' };
    const o = P().origin || (rt.data && rt.data.meta) || { lat: k.lat, lon: k.lon };
    const pages = [];
    const M = (v) => money(v, cur), MS = (v) => moneyS(v, cur);

    /* 1. kapak ve yönetici özeti */
    {
      let b = '';
      b += '<rect x="' + ML + '" y="22" width="' + CW + '" height="34" rx="3" fill="#17181b"/>';
      b += '<text x="' + (ML + 7) + '" y="35"' + p.text('surf', 7.2, 'bold') + '>ÖN FİZİBİLİTE RAPORU</text>';
      b += '<text x="' + (ML + 7) + '" y="43"' + p.text('surf', 3.6) + '>' + esc(title) + '</text>';
      b += '<text x="' + (ML + 7) + '" y="50"' + p.text('surf', 2.8) + '>Kentsel tasarım senaryosu · yapılaşma ve finansal ön değerlendirme · ' + esc(date) + '</text>';
      const kunye = [['Proje', title], ['Konum', (k.name ? k.name + ' · ' : '') + o.lat.toFixed(5) + '° K, ' + o.lon.toFixed(5) + '° D'], ['Senaryo', F0.sc.name], ['Rapor no', m.no || '—'], ['Tarih', date], ['Hazırlayan', m.by || '—'], ['Kurum', m.org || '—'], ['Para birimi', cur], ['Varsayımlar', F.assume + (changed ? ' (' + r.changed.map((c2) => SEC[c2] || c2).join(', ') + ')' : ' — gerçek değerlerle değiştirilmelidir')]];
      b += sub(66, 'Proje künyesi');
      b += table(ML, 69, [{ t: 'Alan', w: 40 }, { t: 'Bilgi', w: CW - 40 }], kunye, { fs: 2.8 }).svg;
      b += sub(129, 'Yönetici özeti');
      b += kpiBoxes(ML, 132, [
        ['Brüt inşaat alanı', nf(s.gfa) + ' m²', 'emsal ' + nf(s.far, 2) + ' · TAKS ' + nf(s.scr, 2)],
        ['Daire', nf(s.units), nf(s.buildings) + ' bina · ort. ' + nf(s.floors, 1) + ' kat'],
        ['Otopark', nf(s.spots) + ' araç', 'ihtiyaç ' + nf(s.spotsNeed)],
        ['Proje alanı', nf(s.siteArea) + ' m²', 'yeşil ' + pct(s.green, 0)],
        ['Toplam maliyet', MS(r.total), nf(r.costPerM2) + ' ' + cur + '/m²'],
        ['Net satış geliri', MS(r.revenue.net), 'KDV ' + (a.sales.vatMode === 'net' ? 'düşülmüş' : 'dahil')],
        ['Kâr', MS(r.profit), 'marj ' + pct(r.margin) + ' · hedef ' + pct(a.targetMargin, 0)],
        ['İç verim oranı (IRR)', r.irr == null ? '—' : pct(r.irr), 'NPV ' + MS(r.npv)],
      ], 4, (CW - 9) / 4, 18);
      const ok = r.margin >= a.targetMargin;
      const verdict = 'Sonuç: Girilen varsayımlarla proje ' + pct(r.margin) + ' kâr marjı veriyor; hedef marj ' + pct(a.targetMargin, 0) + (ok ? ' karşılanıyor.' : ' karşılanmıyor.') +
        (r.breakEven && r.breakEven.pricePerM2 ? ' Başabaş satış fiyatı ' + nf(r.breakEven.pricePerM2) + ' ' + cur + '/m² (mevcut ' + nf(r.breakEven.currentPricePerM2) + ').' : '') +
        (r.residualLand != null ? ' Hedef marjla ödenebilecek en yüksek arsa bedeli (kalıntı değer) ' + MS(r.residualLand) + '.' : '');
      const tb = textBlock(ML + 4, 179, verdict, CW - 8, 3, 'ink');
      b += '<rect x="' + ML + '" y="173" width="' + CW + '" height="' + (tb.h + 6) + '" rx="2" fill="' + (ok ? '#eaf6f1' : '#fdf0e8') + '" stroke="' + (ok ? '#00b894' : '#f47230') + '" stroke-width="0.4"/>' + tb.svg;
      if (opt.shot) b += '<image href="' + opt.shot + '" x="' + ML + '" y="' + (182 + tb.h) + '" width="' + CW + '" height="' + Math.min(80, 270 - 186 - tb.h) + '" preserveAspectRatio="xMidYMid slice"/>';
      else b += planSvg(F0.sc.objs, ML, 182 + tb.h, CW, Math.min(80, 270 - 186 - tb.h));
      const dis = textBlock(ML, 276, C.DISCLAIMER + ' Varsayılan birim fiyatlar örnektir; Bakanlığın yıllık yapı yaklaşık birim maliyetleri ve yerel piyasa değerleriyle güncellenmelidir.', CW, 2.3, 'ink2');
      b += dis.svg;
      pages.push(b);
    }
    /* 2. yapılaşma parametreleri */
    {
      let b = heading(24, 1, 'Yapılaşma parametreleri');
      const rows = [
        ['Proje alanı', nf(s.siteArea) + ' m²', '—'], ['Bina sayısı', nf(s.buildings), '—'], ['Taban alanı', nf(s.foot) + ' m²', '—'],
        ['Brüt inşaat alanı (GFA)', nf(s.gfa) + ' m²', '—'], ['Brüt iç alan (GIA)', nf(s.gia) + ' m²', 'GIA / GFA ' + nf(s.gfa ? s.gia / s.gfa : 0, 2)], ['Net kullanım alanı (NIA)', nf(s.nia) + ' m²', 'NIA / GFA ' + nf(s.eff, 2)],
        ['Emsal (KAKS)', nf(s.far, 2), nf(tg.far, 2)], ['TAKS', nf(s.scr, 2), nf(tg.scr, 2)], ['Ortalama kat', nf(s.floors, 1), nf(tg.floors, 0)], ['En yüksek kat', nf(F0.maxF), '—'],
        ['Ortalama yükseklik', nf(s.height, 1) + ' m', '—'], ['En yüksek yükseklik', nf(s.maxH, 1) + ' m', '—'], ['Daire', nf(s.units), tg.units ? nf(tg.units) : '—'], ['Çekirdek', nf(s.cores || 0), '—'],
        ['Yeşil alan', nf(s.parkArea) + ' m² · ' + pct(s.green, 0), pct(tg.green, 0)], ['Ağaç', nf(s.trees), '—'],
        ['Otopark (açık / yapılı)', nf(s.spotsSurf) + ' / ' + nf(s.spotsStruct), '—'], ['Otopark / daire', nf(s.ratio, 2), nf(tg.parkRatio, 2)], ['Otopark ihtiyacı', nf(s.spotsNeed), '—'],
      ];
      const t = table(ML, 30, [{ t: 'Parametre', w: 70 }, { t: 'Tasarım', w: 54, a: 'r' }, { t: 'Hedef', w: CW - 124, a: 'r' }], rows, { fs: 2.8, rh: 5.2 });
      b += t.svg;
      let y = 30 + t.h + 10;
      b += sub(y, 'Hedeflerle karşılaştırma'); y += 4;
      const bu = bullets(X.bul, { mode: 'print', w: CW, fs: 3 });
      b += '<g transform="translate(' + ML + ' ' + y + ')">' + bu.svg + '</g>'; y += bu.h + 8;
      b += sub(y, 'İşleve göre brüt alan'); y += 3;
      const fb = hbars(X.byF, { mode: 'print', w: CW, fs: 3, fmt: (v) => nf(v) + ' m²' });
      b += '<g transform="translate(' + ML + ' ' + y + ')">' + fb.svg + '</g>';
      pages.push(b);
    }
    /* 3. vaziyet ve program */
    {
      let b = heading(24, 2, 'Vaziyet planı ve program');
      b += planSvg(F0.sc.objs, ML, 30, CW, 108);
      let y = 148;
      b += sub(y, 'Daire karması (gerçekleşen / hedef, %)'); y += 3;
      const gb = groupBars(X.mix.cats, [{ name: 'Gerçekleşen', role: 's1', values: X.mix.real }, { name: 'Hedef', role: 's2', values: X.mix.target }], { mode: 'print', w: CW, h: 42, fs: 3, fmt: (v) => '%' + nf(v, 0) });
      b += '<g transform="translate(' + ML + ' ' + y + ')">' + gb.svg + '</g>'; y += 48;
      b += sub(y, 'Bina listesi'); y += 3;
      const fl = kent.funcLabel || ((id) => id);
      const rowsB = F0.B.slice(0, 14).map((x) => [x.name || 'Bina', fl(x.func), String(x.floors), nf(G.footArea(x)), nf(G.footArea(x) * x.floors), nf(D.heightOf(x), 1)]);
      if (F0.B.length > 14) rowsB.push(['… ve ' + (F0.B.length - 14) + ' bina daha', '', '', '', '', '']);
      b += table(ML, y, [{ t: 'Bina', w: 46 }, { t: 'İşlev', w: 40 }, { t: 'Kat', w: 14, a: 'r' }, { t: 'Taban (m²)', w: 24, a: 'r' }, { t: 'Brüt (m²)', w: 26, a: 'r' }, { t: 'Yük. (m)', w: CW - 150, a: 'r' }], rowsB, { fs: 2.7, rh: 4.9 }).svg;
      pages.push(b);
    }
    /* 4. maliyet */
    {
      let b = heading(24, 3, 'Maliyet (metraj ve dolaylı giderler)');
      const rows = r.boq.map((x) => [x.poz, x.label, nf(x.qty), x.unit, nf(x.price), nf(x.amount)]);
      rows.push(['', 'Doğrudan yapım maliyeti', '', '', '', nf(r.hard)]);
      r.softItems.forEach((x) => rows.push(['', x.label, pct(x.rate, 1), '', '', nf(x.amount)]));
      rows.push(['', 'Arsa bedeli', '', '', '', nf(r.land)], ['', 'Tapu harcı', '', '', '', nf(r.landTax)], ['', 'Finansman gideri (faiz)', '', '', '', nf(r.finance)], ['', 'TOPLAM MALİYET', '', '', '', nf(r.total)]);
      const bi = [r.boq.length, rows.length - 1];
      const t = table(ML, 30, [{ t: 'Poz', w: 12 }, { t: 'Kalem', w: 70 }, { t: 'Miktar', w: 22, a: 'r' }, { t: 'Birim', w: 14 }, { t: 'Birim fiyat', w: 24, a: 'r' }, { t: 'Tutar (' + cur + ')', w: CW - 142, a: 'r' }], rows, { fs: 2.6, rh: 4.8, bold: bi });
      b += t.svg;
      let y = 30 + t.h + 8;
      b += sub(y, 'Maliyet dağılımı'); y += 3;
      const cb = hbars(X.costs, { mode: 'print', w: CW, fs: 2.9, fmt: MS, row: 5.4 });
      b += '<g transform="translate(' + ML + ' ' + y + ')">' + cb.svg + '</g>'; y += cb.h + 4;
      b += textBlock(ML, Math.min(y + 2, 276), 'Birim maliyet ' + nf(r.costPerM2) + ' ' + cur + '/m² (yapım ' + nf(r.hardPerM2) + ' ' + cur + '/m²). Kalite: ' + ((C.PRESETS.find((q) => q.id === a.preset) || {}).label || a.preset) + '.', CW, 2.7, 'ink2').svg;
      pages.push(b);
    }
    /* 5. gelir ve finansman */
    {
      let b = heading(24, 4, 'Satış geliri');
      const rows = r.revenue.rows.map((x) => [x.type, nf(x.count), nf(x.area), nf(x.price), nf(x.amount)]);
      if (r.revenue.commercial > 0) rows.push(['Ticari ve diğer', '', nf(r.revenue.commercialArea), nf(r.revenue.commercialPrice), nf(r.revenue.commercial)]);
      if (r.revenue.parking > 0) rows.push(['Otopark', nf(r.revenue.stalls), '', nf(a.sales.parkingPrice), nf(r.revenue.parking)]);
      rows.push(['Brüt satış', '', nf(r.revenue.sellable), '', nf(r.revenue.gross)], ['KDV', '', '', pct(a.sales.vat, 0), a.sales.vatMode === 'net' ? '−' + nf(r.revenue.vat) : 'dahil'], ['NET SATIŞ GELİRİ', '', '', '', nf(r.revenue.net)]);
      const t = table(ML, 30, [{ t: 'Kalem', w: 52 }, { t: 'Adet', w: 18, a: 'r' }, { t: 'Satılabilir (m²)', w: 32, a: 'r' }, { t: 'Birim fiyat', w: 32, a: 'r' }, { t: 'Tutar (' + cur + ')', w: CW - 134, a: 'r' }], rows, { fs: 2.7, rh: 4.9, bold: [rows.length - 1] });
      b += t.svg;
      let y = 30 + t.h + 10;
      b += heading(y, 5, 'Finansman ve nakit akışı'); y += 6;
      b += kpiBoxes(ML, y, [
        ['Net bugünkü değer (NPV)', MS(r.npv), 'iskonto ' + pct(a.finance.disc, 0) + ' / yıl'],
        ['İç verim oranı (IRR)', r.irr == null ? '—' : pct(r.irr), 'yıllık'],
        ['En yüksek finansman', MS(r.peakFunding), 'özkaynak ' + pct(a.finance.equity, 0)],
        ['Geri ödeme', r.paybackMonth == null ? '—' : r.paybackMonth + '. ay', 'inşaat ' + a.finance.months + ' ay'],
      ], 4, (CW - 9) / 4, 18); y += 24;
      b += sub(y, 'Aylık net nakit akışı (' + cur + ')'); y += 2;
      const cb = cashBars(r.cash.net, { mode: 'print', w: CW, h: 42, fs: 2.8, fmt: MS });
      b += '<g transform="translate(' + ML + ' ' + y + ')">' + cb.svg + '</g>'; y += 46;
      b += sub(y, 'Kümülatif nakit (' + cur + ', finansman dahil)'); y += 2;
      const cl = cumLine(r.cash.cumLev, { mode: 'print', w: CW, h: 42, fs: 2.8, fmt: MS });
      b += '<g transform="translate(' + ML + ' ' + y + ')">' + cl.svg + '</g>'; y += 46;
      b += textBlock(ML, Math.min(y, 274), 'Ay 0: arsa ve proje giderleri; 1–' + a.finance.months + '. aylar: S-eğrisiyle yayılan yapım; satış ' + a.finance.salesStart + '. ayda başlar, ön satış payı ' + pct(a.finance.presale, 0) + '. Kredi faizi yıllık ' + pct(a.finance.rate, 0) + ', ortalama çekili bakiye üzerinden.', CW, 2.6, 'ink2').svg;
      pages.push(b);
    }
    /* 6. duyarlılık, uyarılar, varsayımlar, imza */
    {
      let b = heading(24, 6, 'Duyarlılık');
      b += textBlock(ML, 31, 'Her girdinin ±%10 değişiminin kâra etkisi (taban kâr ' + MS(r.profit) + ').', CW, 2.8, 'ink2').svg;
      const tn = tornado(X.tornado, { mode: 'print', w: CW, fs: 2.9, fmt: MS });
      b += '<g transform="translate(' + ML + ' 35)">' + tn.svg + '</g>';
      let y = 35 + tn.h + 8;
      if (F0.sens) {
        b += sub(y, 'Kâr marjı: maliyet × satış fiyatı değişimi'); y += 3;
        const g = F0.sens.grid, hd = [{ t: 'Maliyet \\ Fiyat', w: 34 }].concat(g.prices.map((x) => ({ t: (x > 0 ? '+' : '') + Math.round(x * 100) + '%', w: (CW - 34) / g.prices.length, a: 'r' })));
        const rowsG = g.costs.map((c2, i) => [(c2 > 0 ? '+' : '') + Math.round(c2 * 100) + '%'].concat(g.margin[i].map((v) => pct(v))));
        const tg2 = table(ML, y, hd, rowsG, { fs: 2.7, rh: 4.9, bold: [2] }); b += tg2.svg; y += tg2.h + 8;
      }
      b += heading(y, 7, 'Uyarılar ve varsayımlar'); y += 7;
      const notes = (r.warnings || []).map((w) => '• ' + (w.text || w.message || w)).concat([
        '• Satış: konut ' + nf(a.sales.base) + ' ' + cur + '/m², ticari ' + nf(a.sales.commercialPrice != null ? a.sales.commercialPrice : a.sales.base) + ' ' + cur + '/m², otopark ' + nf(a.sales.parkingPrice) + ' ' + cur + ' (satılan pay ' + pct(a.sales.parkingShare, 0) + '), KDV ' + pct(a.sales.vat, 0) + '.',
        '• Dolaylı giderler: ' + C.SOFT_DEFS.map((d) => d.label.toLocaleLowerCase('tr') + ' ' + pct(a.soft[d.id], 1)).join(', ') + '.',
        '• Arsa bedeli ' + M(a.land.cost) + ', tapu harcı ' + pct(a.land.tapuHarc, 1) + '. Daire alanları tip ortalamasıdır; net / brüt dönüşümü ve ortak alan payı yaklaşıktır.',
        '• ' + C.DISCLAIMER,
      ]);
      let cut = 0;
      notes.forEach((t2) => { if (y > 226) { cut++; return; } const tb = textBlock(ML, y, t2, CW, 2.7, 'ink'); b += tb.svg; y += tb.h + 1.2; });
      if (cut) { b += textBlock(ML, y, '… ve ' + cut + ' not daha (uygulamadaki Fizibilite sekmesinde).', CW, 2.5, 'ink2').svg; y += 4; }
      y = Math.max(y + 6, 236);
      ['Hazırlayan', 'Kontrol eden', 'Onaylayan'].forEach((lbl, i) => {
        const x = ML + i * (CW / 3);
        b += '<text x="' + x + '" y="' + y + '"' + p.text('ink2', 2.6) + '>' + lbl + '</text>';
        b += '<text x="' + x + '" y="' + (y + 5) + '"' + p.text('ink', 2.9, 'bold') + '>' + esc(i === 0 ? (m.by || '') : '') + '</text>';
        b += '<line x1="' + x + '" x2="' + (x + CW / 3 - 8) + '" y1="' + (y + 22) + '" y2="' + (y + 22) + '" stroke="#9a9a9a" stroke-width="0.3"/>';
        b += '<text x="' + x + '" y="' + (y + 26) + '"' + p.text('ink2', 2.3) + '>İmza · Tarih</text>';
      });
      pages.push(b);
    }
    return pages.map((b, i) => frame(F, i + 1, pages.length, b));
  };

  /* ---------------- eylemler ---------------- */
  function shot() { try { const v = rt.v3; return v && v.ready && v.ready() && v.snapshot && K().view === 'model' ? v.snapshot() : null; } catch (e) { return null; } }
  ctl.kentFizPreview = function (on) {
    const open = on == null ? !(K().fz && K().fz.open) : !!on;
    rt.fizShot = open ? shot() : null;
    ctl.kentSet({ fz: Object.assign({}, K().fz, { open: open }) });
  };
  kent.fizPreviewPages = function () { return kent.fizPages({ shot: rt.fizShot }); };
  function fileName(ext) {
    const TR = { 'ç': 'c', 'ğ': 'g', 'ı': 'i', 'ö': 'o', 'ş': 's', 'ü': 'u' }, m = fizOf().meta || {};
    return 'archtools_fizibilite_' + String(m.name || K().name || scen().name || 'kent').toLocaleLowerCase('tr').replace(/[çğıöşü]/g, (c) => TR[c]).replace(/[^a-z0-9._-]+/g, '_').slice(0, 50) + '.' + ext;
  }
  ctl.kentFizPdf = function () {
    const F = kent.fizCalc();
    if (!F.ok) { ctl.toast('Fizibilite için önce bina çizin ya da üretin (brüt alan 0).', 'error'); return; }
    ctl.kentSet({ busy: { title: 'Fizibilite raporu', msg: 'PDF hazırlanıyor…', frac: 0.4 } });
    const pages = kent.fizPages({ shot: rt.fizShot || shot() });
    ctl.kentEngine().then((m) => m.loadReport()).then((R) => R.pdf(pages, { title: 'Ön fizibilite raporu · ' + ((F.meta && F.meta.name) || K().name || F.sc.name), subject: 'Kent Dokusu ön fizibilite', author: (F.meta && F.meta.by) || 'archtools' }))
      .then((blob) => { ctl.kentSet({ busy: null }); const u = URL.createObjectURL(blob), aEl = document.createElement('a'); aEl.href = u; aEl.download = fileName('pdf'); document.body.appendChild(aEl); aEl.click(); aEl.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000); ctl.toast('Fizibilite raporu (PDF, ' + pages.length + ' sayfa) indirildi.', 'success'); })
      .catch((e) => { ctl.kentSet({ busy: null }); ctl.toast('PDF hazırlanamadı' + (e && e.message ? ': ' + e.message.slice(0, 80) : '') + '.', 'error'); });
  };
  ctl.kentFizXlsx = function () {
    const F = kent.fizCalc();
    if (!F.ok) { ctl.toast('Fizibilite için önce bina çizin ya da üretin.', 'error'); return; }
    if (!App.xlsx) { ctl.toast('Excel yazıcısı bu yayında yok.', 'error'); return; }
    const wb = C.toWorkbook(F.d, F.a, F.res, { name: ((F.meta && F.meta.name) || K().name || 'Kent Dokusu') + ' · ' + F.sc.name, date: new Date().toLocaleDateString('tr-TR'), author: (F.meta && F.meta.by) || 'archtools' });
    App.xlsx.save(App.xlsx.build(wb), fileName('xlsx'));
    ctl.toast('Formüllü fizibilite Excel dosyası indirildi.', 'success');
  };
})();
