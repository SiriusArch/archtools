/* ==========================================================================
   87-ctl-kent.js — Modül 12 (Kent Dokusu) denetleyicisi
   Motor yükleme, harita bağlama, veri indirme, yeniden çizim, 3B, dışa aktarım, arama.
   ========================================================================== */
(function () {
  const App = window.App;
  const ctl = App.ctl;
  const kent = App.kent;
  const rt = kent.rt;

  const get = () => kent.of(App.store.get());
  const set = (patch) => ctl.dispatch({ type: 'UI', patch: { kent: Object.assign({}, get(), patch) } });
  const bump = (patch) => set(Object.assign({ rev: get().rev + 1 }, patch || {}));
  ctl.kentSet = set;

  /* ---------------- motor ---------------- */
  let enginePromise = null;
  ctl.kentEngine = function () {
    if (!enginePromise) {
      const cfg = App.config && App.config.kent;
      enginePromise = (cfg && cfg.engine ? import(cfg.engine) : Promise.reject(new Error('Kent Dokusu motoru bu derlemede yok')))
        .then(function (m) { rt.eng = m; bump(); return m; })
        .catch(function (e) { enginePromise = null; throw e; });
    }
    return enginePromise;
  };

  /* ---------------- harita ---------------- */
  ctl.kentMapRef = function (el) {
    if (rt.mapEl === el) return;
    rt.mapEl = el;
    if (rt.map) { try { rt.map.remove(); } catch (e) { /* kapsayıcı DOM'dan çıkmış */ } rt.map = null; }
    ctl.kentEngine().then(function (m) {
      if (rt.mapEl !== el || rt.map) return;
      const k = get(), d = kent.dims(k);
      // çerçeve harita merkezinden bağımsızdır (taşınır, köşeden boyutlandırılır): App.kentFrame katmanı; eski motorda geri dönüş
      rt.map = m.createMap(el, { lat: k.lat, lon: k.lon, w: d.w, h: d.h, base: k.base, onMove: function (lat, lon) { if (!(App.kentFrame && App.kentFrame.active())) set({ lat: lat, lon: lon }); } });
      if (App.kentFrame) App.kentFrame.attach(rt.map);
    }).catch(function () { ctl.toast('Harita motoru yüklenemedi. Bağlantınızı kontrol edin.', 'error'); });
  };
  // sol panelden hazır genişlik / oran seçimi: serbest ölçü bu seçime döner
  ctl.kentArea = function (patch) {
    const k = Object.assign({}, get(), patch);
    const w = k.size, h = Math.round(k.size * k.ratio);
    set(Object.assign({}, patch, { w: w, h: h, poly: null, lock: true })); // hazır ölçü seçimi dikdörtgene döner
    if (rt.map) rt.map.setFrame(w, h);
    if (App.kentFrame) App.kentFrame.sync();
  };
  // serbest biçimli alan: köşeler [[lat, lon], …]; merkez ve ölçü dış kutudan
  ctl.kentPoly = function (pts) {
    const b = kent.polyBox(pts);
    set({ poly: pts.map((q) => [q[0], q[1]]), lat: b.lat, lon: b.lon, w: b.w, h: b.h });
  };
  // oran kilidi: kilit açılınca dikdörtgen köşeleri serbest çokgene dönüşür; kilitlenince dış kutuya (dikdörtgene) döner
  ctl.kentLock = function (on) {
    const k = get();
    if (on) { set({ lock: true, poly: null }); return; }
    const d = kent.dims(k), dLat = d.h / 2 / kent.KY, dLon = d.w / 2 / kent.kx(k.lat);
    set({ lock: false, poly: [[k.lat + dLat, k.lon - dLon], [k.lat + dLat, k.lon + dLon], [k.lat - dLat, k.lon + dLon], [k.lat - dLat, k.lon - dLon]] });
  };
  // haritadaki çerçeveden (taşıma / boyutlandırma bitince): merkez ve serbest ölçü
  ctl.kentFrame = function (f) {
    const k = get();
    const patch = {
      lat: f.lat, lon: f.lon,
      w: Math.max(kent.FRAME_MIN, Math.min(kent.FRAME_MAX, Math.round(f.w))),
      h: Math.max(kent.FRAME_MIN, Math.min(kent.FRAME_MAX, Math.round(f.h)))
    };
    if (patch.lat === k.lat && patch.lon === k.lon && patch.w === kent.dims(k).w && patch.h === kent.dims(k).h) return;
    set(patch);
  };
  ctl.kentBase = function (b) { set({ base: b }); if (rt.map) rt.map.setBase(b); };

  /* ---------------- arama ---------------- */
  let searchT = null, searchSeq = 0;
  function runSearch() {
    const q = get().q.trim();
    if (q.length < 3) { set({ results: null, searching: false }); return; }
    const seq = ++searchSeq;
    set({ searching: true });
    ctl.kentEngine().then(function (m) { return m.geocode(q); }).then(function (list) {
      if (seq === searchSeq) set({ results: list.slice(0, 6), searching: false });
    }).catch(function () { if (seq === searchSeq) set({ results: [], searching: false }); });
  }
  ctl.kentQuery = function (v, now) {
    set({ q: v });
    clearTimeout(searchT);
    searchT = setTimeout(runSearch, now ? 0 : 450);
  };
  ctl.kentPick = function (r) {
    clearTimeout(searchT); searchSeq++;
    // sınırsız kipte tasarım görünümü bulunan yere gider (tasarım boşsa başlangıç noktası oraya taşınır)
    if (!get().bounded && ctl.kentDsnGoto) { set({ name: r.name, q: r.name, results: null, searching: false, lat: r.lat, lon: r.lon }); ctl.kentDsnGoto(r.lat, r.lon); return; }
    set({ name: r.name, q: r.name, results: null, searching: false, lat: r.lat, lon: r.lon, view: 'map' });
    if (rt.map) { rt.map.setView(r.lat, r.lon, 16); setTimeout(function () { rt.map.invalidate(); if (App.kentFrame) App.kentFrame.sync(); }, 40); }
  };

  /* ---------------- çizim ---------------- */
  function redraw(k) {
    if (!rt.data || !rt.eng) return;
    const cl = rt.site && rt.site.climate;
    rt.svg = polySVG(rt.eng.buildSVG(rt.data, { style: k.style, layers: k.layers, mode: k.mode, wind: cl ? cl.wind : null, windError: rt.site && !cl ? 'Rüzgar verisi alınamadı' : null, topo: rt.site && rt.site.terrain }), rt.data.meta);
  }
  /* serbest biçimli alan: motorun dikdörtgen kırpma yolunu ve zeminini çokgenle değiştir, çokgen sınırını çiz
     (SVG, PNG, PDF aynı dizgiden üretildiği için hepsine geçer) */
  function polySVG(svg, meta) {
    if (!meta || !meta.poly || !svg) return svg;
    const d = 'M' + meta.poly.map((q) => q[0].toFixed(2) + ' ' + (-q[1]).toFixed(2)).join('L') + 'Z';
    const sw = (Math.max(meta.w, meta.h) / 600).toFixed(2);
    return svg
      .replace(/<clipPath id="kd-cerceve"><rect [^>]*\/><\/clipPath>/, '<clipPath id="kd-cerceve"><path d="' + d + '"/></clipPath>')
      .replace(/<g id="zemin"><rect [^>]*?fill="([^"]*)"\/><\/g>/, '<g id="zemin"><path d="' + d + '" fill="$1"/></g>')
      .replace(/<\/svg>\s*$/, '<path id="alan-siniri" d="' + d + '" fill="none" stroke="#17181B" stroke-width="' + sw + '" stroke-linejoin="round"/></svg>');
  }
  ctl.kentPolySVG = polySVG; // test için
  function change(patch, opts) {
    const k = Object.assign({}, get(), patch);
    redraw(k);
    if (opts && opts.model) rt.dirty3d = true;
    bump(patch);
    if (opts && opts.model && k.view === 'model') ensure3d();
  }
  ctl.kentStyle = function (id) { change({ style: id }, { model: true }); };
  ctl.kentMode = function (id) { change(rt.data && get().view !== 'plan' ? { mode: id, view: 'plan' } : { mode: id }); if (rt.data) setTimeout(ctl.kentFitIfIdle, 30); };
  ctl.kentLayer = function (id) { const l = Object.assign({}, get().layers); l[id] = !l[id]; change({ layers: l }); };

  /* ---------------- veri ---------------- */
  ctl.kentGenerate = function (at) {
    const k0 = get();
    if (k0.busy) return;
    // alanın merkezi: dinamik çerçevede çerçevenin merkezi; eski motorda harita merkezi
    const c = at || (rt.map && !(App.kentFrame && App.kentFrame.active()) ? rt.map.center() : { lat: k0.lat, lon: k0.lon });
    const d = kent.dims(k0);
    const poly = kent.polyOf(k0); // serbest biçim: [[lat, lon], …] ya da null
    const seq = ++rt.seq;
    set({ busy: { title: 'Veri indiriliyor', msg: 'Hazırlanıyor…', frac: 0.02 }, lat: c.lat, lon: c.lon, results: null });
    ctl.kentEngine().then(function (m) {
      return m.loadArea({ lat: c.lat, lon: c.lon, w: d.w, h: d.h }, function (a, n) {
        if (seq === rt.seq) set({ busy: { title: 'Veri indiriliyor', msg: a + ' / ' + n + ' veri parçası', frac: 0.05 + 0.9 * a / n } });
      }).then(function (data) {
        if (seq !== rt.seq) return;
        // serbest biçimli alan: dış kutu indirildi, katmanlar çokgene kesilir; oranlar çokgen alanına göre düzeltilir
        if (poly) {
          const kx = kent.kx(c.lat);
          data = App.kentClip.clipData(data, poly.map((q) => [(q[1] - c.lon) * kx, (q[0] - c.lat) * kent.KY]));
        }
        rt.data = data; rt.areaData = data; rt.site = null; rt.dirty3d = true;
        if (!get().bounded) set({ bounded: true }); // pafta, sınırlı alanla çalışır
        rt.metrics = m.Site.builtMetrics(data);
        if (poly && data.meta.polyArea > 0) {
          const f = data.meta.w * data.meta.h / data.meta.polyArea, mt = rt.metrics;
          mt.coverage *= f; mt.far *= f; mt.green = Math.min(1, mt.green * f); mt.ha = data.meta.polyArea / 10000;
        }
        rt.pz.touched = false;
        redraw(get());
        bump({ busy: null, has: true, view: 'plan' });
        setTimeout(ctl.kentFit, 30);
        if (!data.buildings.length) ctl.toast('Bu alanda bina verisi bulunamadı. Başka bir konum deneyin.');
        m.Site.fetchSite(data.meta.lat, data.meta.lon, data.meta.w, data.meta.h).then(function (site) {
          if (seq !== rt.seq) return;
          rt.site = site;
          const k = get();
          if (k.layers.topo || k.mode === 'ruzgar') redraw(k);
          bump();
        });
      });
    }).catch(function (e) {
      if (seq !== rt.seq) return;
      set({ busy: null });
      ctl.toast((e && e.message) || 'Veri alınırken bir hata oluştu.', 'error');
    });
  };

  /* ---------------- görünüm ---------------- */
  ctl.kentView = function (v) {
    if (get().view === v) return;
    set({ view: v });
    if (v === 'map') setTimeout(function () { if (rt.map) rt.map.invalidate(); }, 40);
    if (v === 'plan') setTimeout(ctl.kentFitIfIdle, 30);
    if (v === 'model') setTimeout(ensure3d, 30);
    if (v === 'tasarim' && ctl.kentDsnOpen) ctl.kentDsnOpen();
  };

  // 2B pafta: kaydır / yakınlaştır (store'a yazılmaz; doğrudan CSSOM)
  ctl.kentApplyPZ = function () {
    const el = rt.paperEl, p = rt.pz;
    if (el) el.style.transform = 'translate(' + p.x + 'px,' + p.y + 'px) scale(' + p.k + ')';
  };
  ctl.kentFit = function () {
    const vp = rt.planEl;
    if (!vp || !rt.data) return;
    const r = vp.getBoundingClientRect(), m = rt.data.meta, p = rt.pz;
    if (!r.width || !r.height) return;
    p.k = Math.min(r.width / m.w, r.height / m.h) * 0.9;
    p.x = -m.w * p.k / 2; p.y = -m.h * p.k / 2; p.touched = false;
    ctl.kentApplyPZ();
  };
  ctl.kentFitIfIdle = function () { if (!rt.pz.touched) ctl.kentFit(); };
  ctl.kentWheel = function (e) {
    if (!rt.data) return;
    e.preventDefault();
    const r = rt.planEl.getBoundingClientRect(), p = rt.pz;
    const mx = e.clientX - r.left - r.width / 2, my = e.clientY - r.top - r.height / 2;
    const nk = Math.min(40, Math.max(0.05, p.k * Math.exp(-e.deltaY * 0.0015)));
    p.x = mx - (mx - p.x) * nk / p.k; p.y = my - (my - p.y) * nk / p.k; p.k = nk; p.touched = true;
    ctl.kentApplyPZ();
  };
  let drag = null;
  ctl.kentDown = function (e) {
    if (!rt.data) return;
    drag = { x: e.clientX - rt.pz.x, y: e.clientY - rt.pz.y };
    try { rt.planEl.setPointerCapture(e.pointerId); } catch (err) { /* yok */ }
    rt.planEl.classList.add('drag');
  };
  ctl.kentDrag = function (e) {
    if (!drag) return;
    rt.pz.x = e.clientX - drag.x; rt.pz.y = e.clientY - drag.y; rt.pz.touched = true;
    ctl.kentApplyPZ();
  };
  ctl.kentUp = function () { drag = null; if (rt.planEl) rt.planEl.classList.remove('drag'); };
  window.addEventListener('resize', function () { if (App.store && App.store.get().ui.module === 'kent' && get().view === 'plan') ctl.kentFitIfIdle(); });

  /* ---------------- 3B ---------------- */
  ctl.kentModelRef = function (el) {
    if (rt.modelEl === el) return;
    rt.modelEl = el;
    if (rt.v3 && rt.v3.ready()) rt.v3.attach(el);
  };
  function ensure3d() {
    // bağlam verisi yoksa yalnız tasarım: boş bir bağlam (tasarımın kutusu) kullanılır
    const data = rt.data || (kent.dsnStub && kent.dsnStub());
    if (!data || !rt.eng || !rt.modelEl) return Promise.resolve(null);
    const first = !rt.v3;
    if (first || rt.dirty3d) set({ busy: { title: '3B model', msg: first ? 'Görüntüleyici yükleniyor…' : 'Binalar yükseltiliyor…', frac: first ? 0.3 : 0.7 } });
    return (rt.v3 ? Promise.resolve(rt.v3) : rt.eng.load3d().then(function (v) { rt.v3 = v; return v; })).then(function (v) {
      return new Promise(function (res) { setTimeout(function () { res(v); }, 30); });
    }).then(function (v) {
      v.init(rt.modelEl);
      const skip = kent.dsnSkip ? kent.dsnSkip() : null, sk = skip ? skip.key : '';
      if (rt.dirty3d || rt.skipKey !== sk || rt.v3Data !== data) { v.build(data, get().style, skip ? skip.fn : null); v.setOrtho(!!get().axo); rt.dirty3d = false; rt.skipKey = sk; rt.v3Data = data; rt.dsn3dKey = null; }
      if (kent.dsn3d) kent.dsn3d(v);
      v.render();
      set({ busy: null });
      return v;
    }).catch(function (e) {
      set({ busy: null });
      ctl.toast('3B görüntüleyici yüklenemedi.', 'error');
      return null;
    });
  }
  ctl.kentEnsure3d = ensure3d;
  ctl.kentAxo = function () { const on = !get().axo; set({ axo: on }); if (rt.v3 && rt.v3.ready()) rt.v3.setOrtho(on); };
  ctl.kentReset3d = function () { if (rt.v3 && rt.v3.ready()) rt.v3.resetView(); };

  /* ---------------- dışa aktarım ---------------- */
  const TR = { 'ç': 'c', 'ğ': 'g', 'ı': 'i', 'ö': 'o', 'ş': 's', 'ü': 'u' };
  function fileBase() {
    const k = get();
    return 'archtools_kent_' + (k.name || k.lat.toFixed(4) + '_' + k.lon.toFixed(4)).toLowerCase().replace(/[çğıöşü]/g, function (c) { return TR[c]; }).replace(/[^a-z0-9._-]+/g, '_').slice(0, 50);
  }
  /* SketchUp: .skp kapalı (lisanslı) bir biçimdir, tarayıcıda yazılamaz. SketchUp'ın doğrudan içe aktardığı COLLADA (.dae)
     üretilir: OBJ çıktısı (üçgenler, metre, Y yukarı) katman adlarıyla ayrı geometrilere ve renkli malzemelere çevrilir. */
  const DAE_COL = { Zemin: '#EDEDEA', Binalar: '#D9D7D2', Yollar: '#BDBDBD', Yaya_Yollari: '#CFCBC2', Rayli_Sistem: '#8A8A8A', Su: '#9CC3DE', Yesil_Alan: '#B5CFA0', Tarim: '#DCD6B0', Tasarim_Binalar: '#E9C46A', Tasarim_Cati: '#C9A24A', Tasarim_Park: '#A9CB92', Tasarim_Otopark: '#C9C9C6', Tasarim_Zon: '#F2E2B5', Tasarim_Yol: '#9A9A97', Tasarim_Agac_Tac: '#6E9B5A', Tasarim_Agac_Govde: '#7A5C44' };
  function objToDae(obj) {
    const lines = obj.split('\n'), V = [], groups = [];
    let g = null;
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i];
      if (l.charCodeAt(0) === 118 && l.charCodeAt(1) === 32) { const t = l.split(' '); V.push(+t[1], +t[2], +t[3]); } // "v "
      else if (l.charCodeAt(0) === 102 && l.charCodeAt(1) === 32) { // "f "
        if (!g) { g = { name: 'Model', idx: [] }; groups.push(g); }
        const t = l.split(' '), a = [];
        for (let j = 1; j < t.length; j++) if (t[j]) { const n = parseInt(t[j], 10); a.push(n < 0 ? V.length / 3 + n : n - 1); }
        for (let j = 1; j + 1 < a.length; j++) g.idx.push(a[0], a[j], a[j + 1]); // çokgeni üçgen yelpazesine böl
      } else if (l.charCodeAt(0) === 111 && l.charCodeAt(1) === 32) { // "o "
        // aynı adlı nesneler (ör. renk gruplarına ayrılmış tasarım binaları) ayrı kimlik alır
        const base = l.slice(2).trim().replace(/[^A-Za-z0-9_]/g, '_') || 'Model';
        let nm = base, n2 = 2;
        while (groups.some((q) => q.name === nm)) nm = base + '_' + n2++;
        g = { name: nm, idx: [], key: base }; groups.push(g);
      }
    }
    const esc = (x) => x.replace(/[^A-Za-z0-9_]/g, '_');
    const rgb = (hx) => [1, 3, 5].map((i) => (parseInt(hx.slice(i, i + 2), 16) / 255).toFixed(3)).join(' ');
    const used = groups.filter((q) => q.idx.length);
    const out = [];
    out.push('<?xml version="1.0" encoding="utf-8"?>',
      '<COLLADA xmlns="http://www.collada.org/2005/11/COLLADASchema" version="1.4.1">',
      '<asset><contributor><authoring_tool>archtools Kent Dokusu</authoring_tool></contributor><created>' + new Date().toISOString() + '</created><unit name="meter" meter="1"/><up_axis>Y_UP</up_axis></asset>',
      '<library_effects>');
    used.forEach((q) => { const n = esc(q.name); out.push('<effect id="fx_' + n + '"><profile_COMMON><technique sid="c"><lambert><diffuse><color>' + rgb(DAE_COL[q.name] || DAE_COL[q.key] || '#D9D7D2') + ' 1</color></diffuse></lambert></technique></profile_COMMON></effect>'); });
    out.push('</library_effects><library_materials>');
    used.forEach((q) => { const n = esc(q.name); out.push('<material id="mat_' + n + '" name="' + n + '"><instance_effect url="#fx_' + n + '"/></material>'); });
    out.push('</library_materials><library_geometries>');
    used.forEach((q) => {
      // her katman yalnızca kullandığı köşeleri taşır (dosya küçük kalır)
      const map = new Map(), P = [], T = new Array(q.idx.length);
      for (let i = 0; i < q.idx.length; i++) {
        const o = q.idx[i]; let n = map.get(o);
        if (n === undefined) { n = map.size; map.set(o, n); P.push(+V[o * 3].toFixed(3), +V[o * 3 + 1].toFixed(3), +V[o * 3 + 2].toFixed(3)); }
        T[i] = n;
      }
      const n = esc(q.name);
      out.push('<geometry id="g_' + n + '" name="' + n + '"><mesh>',
        '<source id="g_' + n + '_p"><float_array id="g_' + n + '_pa" count="' + P.length + '">' + P.join(' ') + '</float_array>',
        '<technique_common><accessor source="#g_' + n + '_pa" count="' + P.length / 3 + '" stride="3"><param name="X" type="float"/><param name="Y" type="float"/><param name="Z" type="float"/></accessor></technique_common></source>',
        '<vertices id="g_' + n + '_v"><input semantic="POSITION" source="#g_' + n + '_p"/></vertices>',
        '<triangles material="m" count="' + T.length / 3 + '"><input semantic="VERTEX" source="#g_' + n + '_v" offset="0"/><p>' + T.join(' ') + '</p></triangles>',
        '</mesh></geometry>');
    });
    out.push('</library_geometries><library_visual_scenes><visual_scene id="Kentdoku" name="Kentdoku">');
    used.forEach((q) => { const n = esc(q.name); out.push('<node id="n_' + n + '" name="' + n + '"><instance_geometry url="#g_' + n + '"><bind_material><technique_common><instance_material symbol="m" target="#mat_' + n + '"/></technique_common></bind_material></instance_geometry></node>'); });
    out.push('</visual_scene></library_visual_scenes><scene><instance_visual_scene url="#Kentdoku"/></scene></COLLADA>');
    return out.join('\n');
  }
  ctl.kentObjToDae = objToDae; // test için

  ctl.kentExport = function (kind) {
    // bağlam verisi yoksa yalnız tasarım (boş bağlam) dışa aktarılır
    const data = rt.data || (kent.dsnStub && kent.dsnStub());
    if (!data || !rt.eng || get().busy) return;
    const X = rt.eng.X, m = data.meta, base = fileBase(), k = get(), topo = rt.data && rt.site && rt.site.terrain;
    // tasarım katmanı: paftaya (SVG/PNG/PDF), DXF ve GeoJSON'a eklenir
    const svg = kent.dsnSVG ? kent.dsnSVG(rt.data ? rt.svg : null, data) : rt.svg;
    const ex = kent.dsnExtra ? kent.dsnExtra(data) : null;
    let job;
    if ((kind === 'svg' || kind === 'png' || kind === 'pdf') && !svg) { ctl.toast('Pafta çıktısı için önce paftayı oluşturun ya da tasarım çizin.', 'error'); return; }
    if (kind === 'svg') job = Promise.resolve(X.download(base + '.svg', X.exportSVG(svg)));
    else if (kind === 'png') job = X.exportPNG(svg, m.w, m.h).then(function (b) { X.download(base + '.png', b); });
    else if (kind === 'pdf' && Math.max(m.w, m.h) * 1000 / k.scale > kent.PDF_MAX_MM) {
      ctl.toast('1:' + k.scale + ' ölçeğinde sayfa ' + Math.round(Math.max(m.w, m.h) * 1000 / k.scale) + ' mm olur; PDF en çok ' + kent.PDF_MAX_MM + ' mm olabilir. Alanı küçültün ya da ölçeği büyütün.', 'error');
      return;
    } else if (kind === 'pdf') {
      set({ busy: { title: 'PDF hazırlanıyor', msg: 'Vektör çizim dönüştürülüyor…', frac: 0.5 } });
      job = new Promise(function (res) { setTimeout(res, 40); }).then(function () { return X.exportPDF(svg, m.w, m.h, k.scale); }).then(function (b) { X.download(base + '_1-' + k.scale + '.pdf', b); });
    } else if (kind === 'dxf') job = Promise.resolve(X.download(base + '.dxf', X.exportDXF(data, { topo: topo, extra: ex && ex.dxf })));
    else if (kind === 'geojson') job = Promise.resolve(X.download(base + '.geojson', X.exportGeoJSON(data, topo, ex && ex.geo)));
    else job = ensure3d().then(function (v) {
      if (!v) throw new Error('3B model hazırlanamadı');
      if (kind === 'obj') return X.download(base + '.obj', v.exportOBJ(), 'text/plain');
      if (kind === 'stl') return v.exportSTL().then(function (buf) { X.download(base + '.stl', new Blob([buf], { type: 'model/stl' })); });
      if (kind === 'skp') return X.download(base + '_sketchup.dae', new Blob([objToDae(v.exportOBJ())], { type: 'model/vnd.collada+xml' }));
      return v.exportGLB().then(function (buf) { X.download(base + '.glb', new Blob([buf], { type: 'model/gltf-binary' })); });
    });
    job.then(function () { set({ busy: null }); ctl.toast(kind === 'skp' ? 'SketchUp dosyası (.dae) indirildi. SketchUp\'ta Dosya › İçe aktar ile açın.' : kind.toUpperCase() + ' dosyası indirildi.', 'success'); })
      .catch(function (e) { set({ busy: null }); ctl.toast('Dışa aktarım başarısız: ' + ((e && e.message) || e), 'error'); });
  };
  ctl.kentShot = function () {
    if (!rt.v3 || !rt.v3.ready() || !rt.eng) return;
    // data: adresi fetch ile okunamaz (CSP connect-src 'self'); elle çözülür
    const bin = atob(rt.v3.snapshot().split(',')[1]), a = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
    rt.eng.X.download(fileBase() + '_3b.png', new Blob([a], { type: 'image/png' }));
  };
})();
