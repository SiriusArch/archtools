/* ==========================================================================
   80-ctl-kent-stream.js — sınırsız altlıkta mevcut dokunun parça parça yüklenmesi
   --------------------------------------------------------------------------
   Alan sınırlandırılmadıysa (ui.kent.bounded = false) tasarım ve 3B görünümleri sınırsızdır: görünen bölgenin
   mevcut binaları, yolları, yeşil ve su alanları 400 m'lik hücreler halinde (tasarım başlangıcına göre ızgara)
   gezdikçe indirilir. Hücre verisi kendi merkezine göre metre cinsindendir; burada tasarım başlangıcının
   düzlemine çevrilir ve birleşik veri (rt.streamData, meta.stream = true) olarak rt.data'ya konur.
   • En yakın hücreler önce, en çok 2 eşzamanlı yükleme; görünür bölge değişince kuyruktaki uzak hücreler düşer.
   • Görünüm 3 km'den genişse yükleme yapılmaz (yalnızca harita altlığı görünür).
   • En çok 140 hücre bellekte tutulur; fazlası görünüm merkezine en uzak olandan atılır.
   • Dinleyiciler: kent.streamListeners (2B bağlam katmanı, 3B parça ekleme).
   ========================================================================== */
(function () {
  const App = window.App;
  const ctl = App.ctl;
  const kent = App.kent;
  const rt = kent.rt;
  const KD = App.kentDesign;

  const CH = 400, MAX_CELLS = 140, PAR = 2, MAX_SPAN = 3000;
  const S = (kent.stream = { CH: CH, origin: null, cells: new Map(), queue: [], active: 0, ver: 0, want: null, err: 0 });
  kent.streamListeners = kent.streamListeners || [];
  const K = () => kent.of(App.store.get());
  const origin = () => KD.of(App.store.get().project).origin;
  kent.isBounded = () => !!K().bounded;

  function reset(o) {
    S.origin = o ? { lat: o.lat, lon: o.lon } : null;
    S.cells = new Map(); S.queue = []; S.ver++; S.active = 0; // eski istekler sonuçlanınca yok sayılır, sayaçtan düşülmez
    rebuild();
  }
  // hücre verisini başlangıç düzlemine çevir
  function convert(d, cx, cy, latc) {
    const f = kent.kx(latc) / kent.kx(S.origin.lat);
    const P = (q) => [Math.round((cx + q[0] * f) * 100) / 100, Math.round((cy + q[1]) * 100) / 100];
    const L = (l) => l.map(P), MP = (mp) => mp.map((pg) => pg.map(L));
    return {
      buildings: d.buildings.map((b) => Object.assign({}, b, { mp: MP(b.mp) })),
      parts: d.parts.map((b) => Object.assign({}, b, { mp: MP(b.mp) })),
      roads: d.roads.map((r) => Object.assign({}, r, { coords: L(r.coords) })),
      green: d.green.map((g) => Object.assign({}, g, { mp: MP(g.mp) })),
      water: d.water.map((g) => Object.assign({}, g, { mp: MP(g.mp) })),
      waterLines: d.waterLines.map((g) => Object.assign({}, g, { coords: L(g.coords) })),
      landuse: d.landuse.map((g) => Object.assign({}, g, { mp: MP(g.mp) })),
      stops: d.stops.map((s) => Object.assign({}, s, { p: P(s.p) })),
      source: d.meta.source,
      box: [cx - CH / 2, cy - CH / 2, cx + CH / 2, cy + CH / 2], // arazi verisi bu kutu için indirilir
    };
  }
  // birleşik veri: hücreler sırayla eklenir (bina kimliğine göre yineleme atılır)
  function rebuild() {
    const out = { buildings: [], parts: [], roads: [], green: [], water: [], waterLines: [], landuse: [], stops: [] };
    const seen = new Set();
    let ext = 600, src = 'Overture Maps';
    S.cells.forEach((c) => {
      if (c.st !== 'ok') return;
      const d = c.data;
      d.buildings.forEach((b) => { if (!seen.has(b.id)) { seen.add(b.id); out.buildings.push(b); } });
      ['parts', 'roads', 'green', 'water', 'waterLines', 'landuse', 'stops'].forEach((k) => { for (const x of d[k]) out[k].push(x); });
      ext = Math.max(ext, Math.abs(c.cx) + CH, Math.abs(c.cy) + CH);
      if (d.source) src = d.source;
    });
    const o = S.origin || { lat: K().lat, lon: K().lon };
    out.meta = { lat: o.lat, lon: o.lon, w: Math.round(ext * 2), h: Math.round(ext * 2), stream: true, source: src };
    rt.streamData = out;
    if (!kent.isBounded()) { rt.data = out; rt.dirty3d = true; }
  }
  kent.streamRebuild = rebuild;
  kent.streamChunks = () => Array.from(S.cells.values()).filter((c) => c.st === 'ok');

  function pump() {
    while (S.active < PAR && S.queue.length) {
      const c = S.queue.shift();
      if (c.st !== 'wait') continue;
      c.st = 'load'; S.active++;
      const ver = S.ver;
      ctl.kentEngine().then((m) => m.loadArea({ lat: c.lat, lon: c.lon, w: CH, h: CH }, function () {})).then((d) => {
        if (ver !== S.ver) return;
        c.data = convert(d, c.cx, c.cy, c.lat); c.st = 'ok'; c.ts = Date.now();
        rebuild();
        kent.streamListeners.forEach((fn) => { try { fn('add', c); } catch (e) { /* dinleyici hatası akışı durdurmaz */ } });
      }).catch(() => { if (ver === S.ver) { c.st = 'err'; S.err++; } }).then(() => {
        if (ver !== S.ver) return;
        S.active--; pump();
        if (!S.active && !S.queue.length) {
          kent.streamListeners.forEach((fn) => { try { fn('idle'); } catch (e) { /* yok */ } });
          ctl.kentSet({ rev: K().rev + 1 }); // alt bilgi (yüklü bina sayısı) güncellensin
        }
      });
    }
  }
  /* görünür bölge (tasarım metresi): x0, y0, x1, y1. Bölgedeki eksik hücreler yakından uzağa sıraya girer. */
  ctl.kentStreamWant = function (x0, y0, x1, y1) {
    if (kent.isBounded()) return;
    const o = origin() || (S.origin ? S.origin : null);
    if (!o) return;
    if (!S.origin || S.origin.lat !== o.lat || S.origin.lon !== o.lon) reset(o);
    if (Math.max(x1 - x0, y1 - y0) > MAX_SPAN) { S.queue = []; return; }
    const pad = CH * 0.5;
    const i0 = Math.floor((x0 - pad) / CH), i1 = Math.floor((x1 + pad) / CH), j0 = Math.floor((y0 - pad) / CH), j1 = Math.floor((y1 + pad) / CH);
    const mx = (x0 + x1) / 2, my = (y0 + y1) / 2, want = [];
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const key = i + ':' + j;
      let c = S.cells.get(key);
      if (!c) {
        const cx = (i + 0.5) * CH, cy = (j + 0.5) * CH;
        c = { key: key, i: i, j: j, cx: cx, cy: cy, lat: S.origin.lat + cy / kent.KY, lon: S.origin.lon + cx / kent.kx(S.origin.lat), st: 'wait' };
        S.cells.set(key, c);
      }
      if (c.st === 'wait') want.push(c);
    }
    want.sort((a, b) => Math.hypot(a.cx - mx, a.cy - my) - Math.hypot(b.cx - mx, b.cy - my));
    // kuyrukta olup artık görünmeyen hücreler bekleme durumunda kalır, sıradan çıkar
    S.queue = want;
    // bellek sınırı: en uzak hücreler atılır
    const ok = Array.from(S.cells.values()).filter((c) => c.st === 'ok');
    if (ok.length > MAX_CELLS) {
      ok.sort((a, b) => Math.hypot(b.cx - mx, b.cy - my) - Math.hypot(a.cx - mx, a.cy - my));
      ok.slice(0, ok.length - MAX_CELLS).forEach((c) => { S.cells.delete(c.key); kent.streamListeners.forEach((fn) => { try { fn('drop', c); } catch (e) { /* yok */ } }); });
      rebuild();
    }
    pump();
  };
  kent.streamBusy = () => S.active > 0 || S.queue.length > 0;
  /* hesap öncesi: kutudaki (tasarım metresi) bütün hücreler yüklenene dek bekle. Görünüm bu arada kuyruğu değiştirirse
     kutu yeniden istenir. Sınırlı alanda ya da kutu 3 km'den büyükse hemen döner. Dönen: { ok, missing } */
  ctl.kentStreamEnsure = function (x0, y0, x1, y1, maxMs) {
    if (kent.isBounded()) return Promise.resolve({ ok: true, missing: 0 });
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, h = Math.min(MAX_SPAN, Math.max(x1 - x0, y1 - y0)) / 2;
    const b = [cx - h, cy - h, cx + h, cy + h], t0 = Date.now(), lim = maxMs || 45000;
    const inBox = () => Array.from(S.cells.values()).filter((c) => c.cx + CH / 2 >= b[0] && c.cx - CH / 2 <= b[2] && c.cy + CH / 2 >= b[1] && c.cy - CH / 2 <= b[3]);
    return new Promise(function (res) {
      (function tick() {
        const L = inBox(), pend = L.filter((c) => c.st === 'wait' || c.st === 'load');
        if (L.length && !pend.length) return res({ ok: true, missing: 0 });
        if (Date.now() - t0 > lim) return res({ ok: false, missing: pend.length });
        if (!L.length || pend.some((c) => c.st === 'wait' && S.queue.indexOf(c) < 0)) ctl.kentStreamWant(b[0], b[1], b[2], b[3]);
        setTimeout(tick, 250);
      })();
    });
  };

  /* sınırlı / sınırsız alan */
  ctl.kentBounded = function (on) {
    const k = K();
    if (!!k.bounded === !!on) return;
    ctl.kentSet({ bounded: !!on });
    if (on) { if (rt.areaData) { rt.data = rt.areaData; rt.dirty3d = true; } else { rt.data = null; } }
    else { rt.data = rt.streamData || null; rt.dirty3d = true; if (k.view === 'plan' || k.view === 'ozet') ctl.kentView('tasarim'); }
    if (App.kentFrame) App.kentFrame.sync();
    if (ctl.kentDsnDraw) ctl.kentDsnDraw();
    if (ctl.kentDsnCtxDirty) ctl.kentDsnCtxDirty();
  };
})();
