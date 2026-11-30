/* ==========================================================================
   88-ui-kent-frame.js — Kent Dokusu harita katmanı: dinamik çerçeve + cetvel
   --------------------------------------------------------------------------
   • Çerçeve: haritanın üstünde cam görünümlü dikdörtgen. İçinden sürükleyince taşınır,
     köşe ve kenar tutamaçlarından boyutlandırılır. Oran kilidi (varsayılan kilitli, ui.kent.lock) kilitliyken
     tutamaçlar çerçevenin oranını korur (kare kare kalır); kilit açıkken serbestçe dikdörtgene çekilir.
     Shift kilidi o sürükleme için tersine çevirir, Alt merkezden boyutlandırır.
     Ortasında ölçü (G × Y m) ve alan (m², ha) canlı okunur. Ok tuşları 10 m (Shift 50 m) kaydırır.
     Çerçeve harita merkezinden bağımsızdır; "Paftayı oluştur" çerçevenin merkezini ve ölçüsünü kullanır.
   • Cetvel: "Ölç" ile haritaya tıklayarak nokta eklenir; kenar uzunlukları, toplam uzunluk ve
     (3+ noktada) alan gösterilir. İlk noktaya tıklamak ya da Enter alanı kapatır, noktalar sürüklenir,
     Geri al (Backspace) son noktayı siler, Esc eklemeyi bitirir / aracı kapatır.
   • Konum dönüşümleri Leaflet haritasının kendi izdüşümüyle yapılır (motor createMap → map);
     metre ↔ derece dönüşümü veri motoruyla aynıdır (App.kent.KY / kx), böylece çerçeve indirilen alanla birebir örtüşür.
   • Katman DOM'u CSSOM ile konumlanır (katı CSP: satır içi style özniteliği yok). Durum: çerçeve App.store'da
     (ui.kent: lat, lon, w, h); sürükleme sırasında yalnızca yerel (live) tutulur, bırakınca tek eylemle yazılır.
     Cetvel noktaları kalıcı değildir (çalışma zamanı).
   ========================================================================== */
(function () {
  const App = window.App;
  const kent = App.kent;
  const get = () => kent.of(App.store.get());
  const ctl = () => App.ctl;
  const SVGNS = 'http://www.w3.org/2000/svg';
  const nf = (v, d) => Number(v).toLocaleString('tr-TR', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 });

  let api = null, M = null;          // motorun harita API'si ve Leaflet haritası
  let root = null, box = null, labA = null, labB = null, lab = null;
  let tools = null, bRuler = null, bHere = null, bLock = null;
  let live = null;                   // sürükleme sırasında çerçeve { lat, lon, w, h }
  let drag = null;                   // { kind: 'move' | 'n'|'s'|'e'|'w'|'ne'|..., id, ... }
  let rafId = 0;

  /* ---------------- yardımcılar ---------------- */
  function el(tag, cls, parent) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (parent) parent.appendChild(e);
    return e;
  }
  function svg(tag, attrs, parent) {
    const e = document.createElementNS(SVGNS, tag);
    if (attrs) Object.keys(attrs).forEach((k) => e.setAttribute(k, attrs[k]));
    if (parent) parent.appendChild(e);
    return e;
  }
  // Leaflet'in sürükleme / tıklama dinleyicileri harita kapsayıcısındadır: katman öğelerinde olayı yukarı iletme
  function shield(e) {
    ['pointerdown', 'mousedown', 'touchstart', 'click', 'dblclick', 'contextmenu'].forEach((t) => e.addEventListener(t, (ev) => ev.stopPropagation()));
  }
  const ICON = {
    lock: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8.5 10.5V8a3.5 3.5 0 017 0v2.5"/></svg>',
    unlock: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8.5 10.5V8a3.5 3.5 0 016.6-1.6"/></svg>',
    here: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3.2"/><path d="M12 2.5v4M12 17.5v4M2.5 12h4M17.5 12h4"/><rect x="5.5" y="5.5" width="13" height="13" rx="2.5"/></svg>',
    ruler: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2.8" y="8" width="18.4" height="8" rx="2" transform="rotate(-35 12 12)"/><path d="M7.4 13.3l1.3 1.8M10 11.4l2 2.8M12.7 9.6l1.3 1.8M15.3 7.7l2 2.8"/></svg>',
    undo: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 7L4.5 11.5 9 16"/><path d="M5 11.5h9a5 5 0 010 10h-2"/></svg>',
    trash: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13"/></svg>',
    close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>'
  };

  /* ---------------- çerçeve geometrisi ---------------- */
  function current() {
    if (live) return live;
    const k = get(), d = kent.dims(k);
    return { lat: k.lat, lon: k.lon, w: d.w, h: d.h };
  }
  function bounds(f) {
    const dLat = f.h / 2 / kent.KY, dLon = f.w / 2 / kent.kx(f.lat);
    return { n: f.lat + dLat, s: f.lat - dLat, w: f.lon - dLon, e: f.lon + dLon };
  }
  function fromBounds(b) {
    const lat = (b.n + b.s) / 2;
    return { lat: lat, lon: (b.w + b.e) / 2, w: (b.e - b.w) * kent.kx(lat), h: (b.n - b.s) * kent.KY };
  }
  function areaText(w, h) {
    const m2 = w * h;
    return m2 >= 10000 ? nf(m2) + ' m² · ' + nf(m2 / 10000, 2) + ' ha' : nf(m2) + ' m²';
  }

  /* ---------------- çizim ---------------- */
  function schedule() { if (!rafId) rafId = requestAnimationFrame(() => { rafId = 0; draw(); }); }
  function draw() {
    if (!M || !root || !root.isConnected) return;
    const f = current(), b = bounds(f);
    const a = M.latLngToContainerPoint([b.n, b.w]), c = M.latLngToContainerPoint([b.s, b.e]);
    const x = Math.round(a.x), y = Math.round(a.y), w = Math.max(2, Math.round(c.x - a.x)), h = Math.max(2, Math.round(c.y - a.y));
    box.style.transform = 'translate(' + x + 'px,' + y + 'px)';
    box.style.width = w + 'px';
    box.style.height = h + 'px';
    labA.textContent = nf(f.w) + ' × ' + nf(f.h) + ' m';
    labB.textContent = areaText(f.w, f.h);
    box.classList.toggle('kf-sm', w < 170 || h < 84);   // dar çerçevede ölçü çerçevenin altında
    box.classList.toggle('kf-xs', w < 64 || h < 64);    // çok küçükte kenar tutamaçları gizli
    box.classList.toggle('kf-live', !!drag);
    const lock = get().lock !== false;
    if (bLock.dataset.on !== String(lock)) {
      bLock.dataset.on = String(lock);
      bLock.innerHTML = (lock ? ICON.lock : ICON.unlock) + '<span>' + (lock ? 'Oran kilitli' : 'Oran serbest') + '</span>';
      bLock.classList.toggle('on', lock);
      bLock.setAttribute('aria-pressed', String(lock));
      const t = lock ? 'Oran kilitli: köşe ve kenarlar çerçevenin oranını korur (kare kare kalır). Kilidi açmak için tıklayın' : 'Oran serbest: köşe ve kenarlardan dikdörtgene çekilebilir. Kilitlemek için tıklayın';
      bLock.title = t; bLock.setAttribute('aria-label', t);
      box.title = 'Sürükleyerek taşıyın · köşe ve kenarlardan boyutlandırın' + (lock ? ' (oran kilitli; Shift: serbest)' : ' (Shift: oranı koru)') + ' · Alt: merkezden';
    }
    box.setAttribute('aria-label', 'Çizilecek alan: ' + labA.textContent + ', ' + labB.textContent + '. Sürükleyerek taşıyın, köşelerden boyutlandırın, ok tuşlarıyla kaydırın.');
    R.draw();
  }

  /* ---------------- çerçeve etkileşimi ---------------- */
  function pt(e) { const r = M.getContainer().getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  function startDrag(e, kind) {
    if (e.button !== undefined && e.button !== 0) return;
    if (R.on) return;
    e.preventDefault();
    const f = current();
    drag = { kind: kind, id: e.pointerId, p0: pt(e), f0: f, b0: bounds(f), c0: M.latLngToContainerPoint([f.lat, f.lon]), moved: false };
    live = Object.assign({}, f);
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch (err) { /* yok say */ }
    root.classList.add('kf-dragging');
    draw();
  }
  function moveDrag(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const p = pt(e);
    if (!drag.moved && Math.abs(p.x - drag.p0.x) + Math.abs(p.y - drag.p0.y) < 2) return;
    drag.moved = true;
    if (drag.kind === 'move') {
      const ll = M.containerPointToLatLng([drag.c0.x + p.x - drag.p0.x, drag.c0.y + p.y - drag.p0.y]);
      live = { lat: ll.lat, lon: ll.lng, w: drag.f0.w, h: drag.f0.h };
    } else {
      const lock = get().lock !== false;
      live = resize(drag, M.containerPointToLatLng([p.x, p.y]), e.shiftKey ? !lock : lock, e.altKey);
    }
    schedule();
  }
  function resize(d, ll, keepRatio, fromCenter) {
    const k = d.kind, b = Object.assign({}, d.b0), f0 = d.f0;
    const kx = kent.kx(f0.lat), KY = kent.KY;
    const minLon = kent.FRAME_MIN / kx, maxLon = kent.FRAME_MAX / kx, minLat = kent.FRAME_MIN / KY, maxLat = kent.FRAME_MAX / KY;
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    if (fromCenter) {
      // Alt: karşı kenar da simetrik hareket eder, merkez sabit
      if (k.indexOf('e') >= 0 || k.indexOf('w') >= 0) { const hw = clamp(Math.abs(ll.lng - f0.lon), minLon / 2, maxLon / 2); b.w = f0.lon - hw; b.e = f0.lon + hw; }
      if (k.indexOf('n') >= 0 || k.indexOf('s') >= 0) { const hh = clamp(Math.abs(ll.lat - f0.lat), minLat / 2, maxLat / 2); b.s = f0.lat - hh; b.n = f0.lat + hh; }
    } else {
      if (k.indexOf('e') >= 0) b.e = clamp(ll.lng, b.w + minLon, b.w + maxLon);
      if (k.indexOf('w') >= 0) b.w = clamp(ll.lng, b.e - maxLon, b.e - minLon);
      if (k.indexOf('n') >= 0) b.n = clamp(ll.lat, b.s + minLat, b.s + maxLat);
      if (k.indexOf('s') >= 0) b.s = clamp(ll.lat, b.n - maxLat, b.n - minLat);
    }
    let f = fromBounds(b);
    if (keepRatio && k.length === 1) {
      // oran kilitli + kenar: diğer kenar aynı oranda büyür / küçülür, o eksende merkez sabit
      const horiz = k === 'e' || k === 'w';
      let sc = horiz ? f.w / f0.w : f.h / f0.h;
      sc = Math.min(sc, kent.FRAME_MAX / Math.max(f0.w, f0.h));
      sc = Math.max(sc, kent.FRAME_MIN / Math.min(f0.w, f0.h));
      const w = f0.w * sc, h = f0.h * sc, dLon = w / kx, dLat = h / KY;
      if (horiz) {
        if (fromCenter) { b.w = f0.lon - dLon / 2; b.e = f0.lon + dLon / 2; } else if (k === 'e') b.e = b.w + dLon; else b.w = b.e - dLon;
        b.s = f0.lat - dLat / 2; b.n = f0.lat + dLat / 2;
      } else {
        if (fromCenter) { b.s = f0.lat - dLat / 2; b.n = f0.lat + dLat / 2; } else if (k === 'n') b.n = b.s + dLat; else b.s = b.n - dLat;
        b.w = f0.lon - dLon / 2; b.e = f0.lon + dLon / 2;
      }
      return fromBounds(b);
    }
    if (keepRatio && k.length === 2) {
      // oran kilitli + köşe: başlangıç oranı korunur (işaretçinin köşegen üzerindeki izdüşümü); karşı köşe sabit kalır
      const r = f0.h / f0.w, sw = f.w / f0.w, sh = f.h / f0.h;
      const s = (sw * f0.w * f0.w + sh * f0.h * f0.h) / (f0.w * f0.w + f0.h * f0.h);
      let w = f0.w * s, h = f0.h * s;
      const lim = kent.FRAME_MAX / Math.max(f0.w, f0.h); // uzun kenar en çok FRAME_MAX
      if (s > lim) { w = f0.w * lim; h = f0.h * lim; }
      if (Math.min(w, h) < kent.FRAME_MIN) { const m = kent.FRAME_MIN / Math.min(f0.w, f0.h); w = f0.w * m; h = f0.h * m; }
      void r;
      const dLon = w / kx, dLat = h / KY;
      if (fromCenter) { b.w = f0.lon - dLon / 2; b.e = f0.lon + dLon / 2; b.s = f0.lat - dLat / 2; b.n = f0.lat + dLat / 2; }
      else {
        if (k.indexOf('e') >= 0) b.e = b.w + dLon; else b.w = b.e - dLon;
        if (k.indexOf('n') >= 0) b.n = b.s + dLat; else b.s = b.n - dLat;
      }
      f = fromBounds(b);
    }
    return f;
  }
  function endDrag(e) {
    if (!drag || (e && e.pointerId !== drag.id)) return;
    const moved = drag.moved, f = live;
    drag = null; live = null;
    root.classList.remove('kf-dragging');
    if (moved && f) ctl().kentFrame(f);
    draw();
  }
  function keyMove(e) {
    if (R.on) return;
    const step = e.shiftKey ? 50 : 10;
    const v = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
    if (!v) return;
    e.preventDefault(); e.stopPropagation();
    const f = current();
    ctl().kentFrame({ lat: f.lat + v[1] * step / kent.KY, lon: f.lon + v[0] * step / kent.kx(f.lat), w: f.w, h: f.h });
  }
  function bringHere() {
    if (!M) return;
    const c = M.getCenter(), f = current();
    // çerçeve ekrandan büyükse ekrana sığacak kadar küçültülmez; yalnızca taşınır
    ctl().kentFrame({ lat: c.lat, lon: c.lng, w: f.w, h: f.h });
    schedule();
  }

  /* ==========================================================================
     Cetvel (ölçüm aracı)
     ========================================================================== */
  const R = {
    on: false, pts: [], closed: false, adding: false, hover: null, vdrag: null,
    svg: null, gFill: null, gLine: null, gRub: null, gLab: null, gPts: null, panel: null, vals: null, help: null,
    toggle: function () { R.on ? R.off() : R.start(); },
    start: function () {
      if (!M) return;
      R.on = true; R.adding = !R.closed; root.classList.add('km-on'); bRuler.classList.add('on'); bRuler.setAttribute('aria-pressed', 'true');
      if (M.doubleClickZoom) M.doubleClickZoom.disable();
      M.getContainer().style.cursor = 'crosshair';
      R.panel.hidden = false;
      R.draw();
    },
    off: function () {
      R.on = false; R.pts = []; R.closed = false; R.adding = false; R.hover = null;
      root.classList.remove('km-on'); bRuler.classList.remove('on'); bRuler.setAttribute('aria-pressed', 'false');
      if (M && M.doubleClickZoom) M.doubleClickZoom.enable();
      if (M) M.getContainer().style.cursor = '';
      R.panel.hidden = true;
      R.draw();
    },
    clear: function () { R.pts = []; R.closed = false; R.adding = true; R.hover = null; R.draw(); },
    undo: function () {
      if (R.closed) { R.closed = false; R.adding = true; }
      else R.pts.pop();
      if (!R.pts.length) R.adding = true;
      R.draw();
    },
    finish: function () {
      if (R.pts.length >= 3 && !R.closed) R.closed = true;
      R.adding = false; R.hover = null; R.draw();
    },
    // harita tıklaması: nokta ekle (Leaflet click, sürüklemeyle karışmaz)
    click: function (e) {
      if (!R.on) return;
      if (!R.adding) { if (!R.pts.length || R.closed) return; R.adding = true; }
      R.pts.push({ lat: e.latlng.lat, lon: e.latlng.lng });
      R.draw();
    },
    move: function (e) { if (R.on && R.adding && R.pts.length) { R.hover = { lat: e.latlng.lat, lon: e.latlng.lng }; R.drawSoon(); } },
    leave: function () { if (R.hover) { R.hover = null; R.drawSoon(); } },
    drawSoon: function () { schedule(); },

    /* ölçüler: kenar uzunluğu (haversine), alan (yerel düzlem, shoelace) */
    dist: function (a, b) {
      const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r;
      const s = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
      return 2 * 6371008.8 * Math.asin(Math.min(1, Math.sqrt(s)));
    },
    area: function (pts) {
      if (pts.length < 3) return 0;
      const lat0 = pts.reduce((s, p) => s + p.lat, 0) / pts.length, kx = kent.kx(lat0), lon0 = pts[0].lon;
      let a = 0;
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i], q = pts[(i + 1) % pts.length];
        a += ((p.lon - lon0) * kx) * ((q.lat - lat0) * kent.KY) - ((q.lon - lon0) * kx) * ((p.lat - lat0) * kent.KY);
      }
      return Math.abs(a) / 2;
    },
    len: function (m) { return m >= 1000 ? nf(m / 1000, 2) + ' km' : nf(m, m < 100 ? 1 : 0) + ' m'; },

    draw: function () {
      if (!R.svg) return;
      [R.gFill, R.gLine, R.gRub, R.gLab, R.gPts].forEach((g) => { while (g.firstChild) g.removeChild(g.firstChild); });
      const P = R.pts.map((p) => M.latLngToContainerPoint([p.lat, p.lon]));
      const n = P.length;
      let total = 0;
      for (let i = 1; i < n; i++) total += R.dist(R.pts[i - 1], R.pts[i]);
      if (R.closed && n >= 3) total += R.dist(R.pts[n - 1], R.pts[0]);
      const area = n >= 3 ? R.area(R.pts) : 0;
      if (R.on && n) {
        const d = P.map((p, i) => (i ? 'L' : 'M') + p.x.toFixed(1) + ' ' + p.y.toFixed(1)).join('') + (R.closed ? 'Z' : '');
        if (n >= 3) svg('path', { d: P.map((p, i) => (i ? 'L' : 'M') + p.x.toFixed(1) + ' ' + p.y.toFixed(1)).join('') + 'Z', class: 'km-fill' + (R.closed ? '' : ' open') }, R.gFill);
        svg('path', { d: d, class: 'km-halo' }, R.gLine);
        svg('path', { d: d, class: 'km-line' }, R.gLine);
        // açık şekilde: kapanış kenarı (kesikli) ve imleçe giden lastik çizgi
        if (!R.closed && n >= 3) svg('path', { d: 'M' + P[n - 1].x + ' ' + P[n - 1].y + 'L' + P[0].x + ' ' + P[0].y, class: 'km-close' }, R.gRub);
        const hp = R.adding && R.hover ? M.latLngToContainerPoint([R.hover.lat, R.hover.lon]) : null;
        if (hp && Math.hypot(hp.x - P[n - 1].x, hp.y - P[n - 1].y) > 24) { // dokunmatikte imleç yok: sıfır uzunluklu lastik çizgi çizilmez
          svg('path', { d: 'M' + P[n - 1].x + ' ' + P[n - 1].y + 'L' + hp.x + ' ' + hp.y, class: 'km-rub' }, R.gRub);
          R.label((P[n - 1].x + hp.x) / 2, (P[n - 1].y + hp.y) / 2, R.len(R.dist(R.pts[n - 1], R.hover)), 'km-t ghost');
        }
        // kenar etiketleri: kenarın ortasında, şeklin dışına doğru 15 px kaydırılmış kapsül
        const segs = R.closed ? n : n - 1;
        const gx = P.reduce((t, p) => t + p.x, 0) / n, gy = P.reduce((t, p) => t + p.y, 0) / n;
        for (let i = 0; i < segs; i++) {
          const a = P[i], b = P[(i + 1) % n], L = Math.hypot(b.x - a.x, b.y - a.y);
          if (L < 56) continue; // kısa kenarda etiket sığmaz
          const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
          let nx = -(b.y - a.y) / L, ny = (b.x - a.x) / L;
          if (n >= 3 && (mx - gx) * nx + (my - gy) * ny < 0) { nx = -nx; ny = -ny; }
          R.label(mx + nx * 15, my + ny * 15, R.len(R.dist(R.pts[i], R.pts[(i + 1) % n])), 'km-t');
        }
        // alan etiketi (ağırlık merkezine yakın: köşelerin ortalaması)
        if (n >= 3) {
          const cx = P.reduce((s, p) => s + p.x, 0) / n, cy = P.reduce((s, p) => s + p.y, 0) / n;
          R.label(cx, cy, nf(area) + ' m²', 'km-a' + (R.closed ? '' : ' open'));
        }
        // noktalar
        P.forEach((p, i) => {
          const c = svg('circle', { cx: p.x, cy: p.y, r: i === 0 && R.adding && n >= 3 ? 8 : 6, class: 'km-pt' + (i === 0 && R.adding && n >= 3 ? ' first' : ''), 'data-i': i }, R.gPts);
          c.addEventListener('pointerdown', R.vDown);
        });
      }
      // panel
      if (R.on) {
        R.vals.textContent = '';
        const item = (k, v) => { const s = el('span', 'km-v', R.vals); el('i', '', s).textContent = k; el('b', '', s).textContent = v; };
        if (!n) { R.help.textContent = window.matchMedia && window.matchMedia('(pointer: coarse)').matches ? 'Haritaya dokunarak nokta ekleyin' : 'Haritaya tıklayarak nokta ekleyin'; }
        else {
          item(R.closed ? 'Çevre' : 'Uzunluk', R.len(total));
          if (n >= 3) item('Alan', nf(area) + ' m²' + (area >= 10000 ? ' · ' + nf(area / 10000, 2) + ' ha' : ''));
          const touch = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
          R.help.textContent = R.closed ? 'Noktaları sürükleyerek düzeltin' : R.adding ? (n >= 3 ? (touch ? 'Alanı kapatmak için ilk noktaya dokunun' : 'İlk noktaya tıklayın ya da Enter: alanı kapat') : 'Nokta eklemeye devam edin') : 'Nokta eklemek için haritaya ' + (touch ? 'dokunun' : 'tıklayın');
        }
        R.bUndo.disabled = !n; R.bClear.disabled = !n;
      }
    },
    // etiket: yazının ölçüsüne göre kapsül arka plan (haritanın üstünde her altlıkta okunur)
    label: function (x, y, text, cls) {
      const g = svg('g', { class: 'km-lb ' + cls, transform: 'translate(' + x.toFixed(1) + ' ' + y.toFixed(1) + ')' }, R.gLab);
      const r = svg('rect', null, g);
      const t = svg('text', { 'text-anchor': 'middle', 'dominant-baseline': 'central' }, g);
      t.textContent = text;
      let bb = null;
      try { bb = t.getBBox(); } catch (e) { /* görünmüyorsa */ }
      const w = (bb && bb.width ? bb.width : text.length * 7) + 14, h = (bb && bb.height ? bb.height : 14) + 6;
      r.setAttribute('x', (-w / 2).toFixed(1)); r.setAttribute('y', (-h / 2).toFixed(1));
      r.setAttribute('width', w.toFixed(1)); r.setAttribute('height', h.toFixed(1)); r.setAttribute('rx', (h / 2).toFixed(1));
    },
    // nokta sürükleme; ilk noktaya kısa dokunuş (3+ nokta) alanı kapatır
    vDown: function (e) {
      if (!R.on) return;
      e.stopPropagation(); e.preventDefault();
      const i = +e.currentTarget.getAttribute('data-i');
      R.vdrag = { i: i, id: e.pointerId, p0: pt(e), moved: false };
      // noktalar her çizimde yeniden kurulduğundan işaretçi pencereden izlenir
      window.addEventListener('pointermove', R.vMove);
      window.addEventListener('pointerup', R.vUp);
      window.addEventListener('pointercancel', R.vUp);
    },
    vMove: function (e) {
      const v = R.vdrag;
      if (!v || e.pointerId !== v.id) return;
      const p = pt(e);
      if (!v.moved && Math.abs(p.x - v.p0.x) + Math.abs(p.y - v.p0.y) < 3) return;
      v.moved = true;
      const ll = M.containerPointToLatLng([p.x, p.y]);
      R.pts[v.i] = { lat: ll.lat, lon: ll.lng };
      R.hover = null;
      schedule();
    },
    vUp: function (e) {
      const v = R.vdrag;
      if (!v || e.pointerId !== v.id) return;
      R.vdrag = null;
      window.removeEventListener('pointermove', R.vMove);
      window.removeEventListener('pointerup', R.vUp);
      window.removeEventListener('pointercancel', R.vUp);
      if (!v.moved && v.i === 0 && R.adding && R.pts.length >= 3) R.finish();
      else R.draw();
    },
    key: function (e) {
      if (!R.on || !root || !root.isConnected || (App.store.get().ui.module !== 'kent')) return;
      const t = e.target;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      if (e.key === 'Escape') { e.preventDefault(); if (R.adding && R.pts.length) R.finish(); else R.off(); }
      else if (e.key === 'Enter') { e.preventDefault(); R.finish(); }
      else if (e.key === 'Backspace' || e.key === 'Delete') { e.preventDefault(); R.undo(); }
    }
  };

  /* ---------------- katmanın kurulumu ---------------- */
  function build(container) {
    root = el('div', 'kf');
    // ölçüm katmanı (çerçevenin altında değil üstünde: ölçerken çerçeve etkileşimsizdir)
    box = el('div', 'kf-box', root);
    box.tabIndex = 0;
    box.setAttribute('role', 'group');
    el('i', 'kf-ring', box);
    lab = el('div', 'kf-lab', box);
    labA = el('b', '', lab); labB = el('span', '', lab);
    ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'].forEach((k) => {
      const hnd = el('i', 'kf-h kf-' + k + (k.length === 1 ? ' kf-edge' : ''), box);
      hnd.setAttribute('aria-hidden', 'true');
      hnd.addEventListener('pointerdown', (e) => { e.stopPropagation(); startDrag(e, k); });
    });
    box.addEventListener('pointerdown', (e) => startDrag(e, 'move'));
    box.addEventListener('pointermove', moveDrag);
    box.addEventListener('pointerup', endDrag);
    box.addEventListener('pointercancel', endDrag);
    box.addEventListener('lostpointercapture', endDrag);
    box.addEventListener('keydown', keyMove);
    shield(box);

    // cetvel çizimi
    R.svg = svg('svg', { class: 'km', 'aria-hidden': 'true' }, root);
    R.gFill = svg('g', null, R.svg); R.gLine = svg('g', null, R.svg); R.gRub = svg('g', null, R.svg);
    R.gLab = svg('g', null, R.svg); R.gPts = svg('g', null, R.svg);
    shield(R.svg);

    // araç düğmeleri (sağ üst)
    tools = el('div', 'kf-tools', root);
    bHere = el('button', 'kf-t', tools);
    bHere.type = 'button'; bHere.innerHTML = ICON.here; bHere.title = 'Çerçeveyi haritanın ortasına getir';
    bHere.setAttribute('aria-label', 'Çerçeveyi haritanın ortasına getir');
    bHere.addEventListener('click', bringHere);
    bLock = el('button', 'kf-t kf-lock', tools);
    bLock.type = 'button';
    bLock.addEventListener('click', () => ctl().kentSet({ lock: get().lock === false }));
    bRuler = el('button', 'kf-t', tools);
    bRuler.type = 'button'; bRuler.innerHTML = ICON.ruler + '<span>Ölç</span>'; bRuler.title = 'Cetvel: uzunluk ve alan ölç';
    bRuler.setAttribute('aria-label', 'Cetvel: uzunluk ve alan ölç'); bRuler.setAttribute('aria-pressed', 'false');
    bRuler.addEventListener('click', R.toggle);
    shield(tools);

    // cetvel paneli (üst orta)
    R.panel = el('div', 'km-panel', root);
    R.panel.hidden = true;
    R.panel.setAttribute('role', 'status');
    const head = el('div', 'km-head', R.panel);
    el('b', 'km-title', head).textContent = 'Cetvel';
    R.vals = el('div', 'km-vals', head);
    R.help = el('p', 'km-help', R.panel);
    const acts = el('div', 'km-acts', head);
    const mk = (icon, label, fn) => { const b = el('button', 'km-b', acts); b.type = 'button'; b.innerHTML = icon; b.title = label; b.setAttribute('aria-label', label); b.addEventListener('click', fn); return b; };
    R.bUndo = mk(ICON.undo, 'Son noktayı sil (Backspace)', R.undo);
    R.bClear = mk(ICON.trash, 'Ölçümü temizle', R.clear);
    mk(ICON.close, 'Cetveli kapat (Esc)', R.off);
    shield(R.panel);

    container.appendChild(root);
  }

  let keyBound = false;
  App.kentFrame = {
    // motor haritası Leaflet nesnesini veriyorsa dinamik çerçeve etkindir (eski motorda sabit çerçeve kalır)
    active: () => !!(M && root && root.isConnected),
    attach: function (mapApi) {
      if (!mapApi || !mapApi.map) return false;
      if (root) root.remove();
      R.pts = []; R.closed = false; R.on = false; R.adding = false;
      api = mapApi; M = mapApi.map;
      if (api.frameLayer && M.hasLayer(api.frameLayer)) M.removeLayer(api.frameLayer); // motorun sabit (merkeze kilitli) çerçevesi
      build(M.getContainer());
      M.on('move resize viewreset', schedule);
      M.on('zoomstart', () => root && root.classList.add('kf-zooming'));
      M.on('zoomend', () => { if (root) { root.classList.remove('kf-zooming'); draw(); } });
      M.on('click', R.click);
      M.on('mousemove', R.move);
      M.on('mouseout', R.leave);
      if (!keyBound) { // genel dinleyiciler bir kez
        document.addEventListener('keydown', R.key);
        App.store.subscribe(() => { if (!drag && root && root.isConnected) schedule(); });
        keyBound = true;
      }
      draw();
      return true;
    },
    sync: schedule,
    ruler: () => R // test ve hata ayıklama için
  };
})();
