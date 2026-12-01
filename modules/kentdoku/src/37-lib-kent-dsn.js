/* ==========================================================================
   37-lib-kent-dsn.js — Kent Dokusu tasarım katmanı: geometri, üretim ve hesap (App.kentDsn)
   --------------------------------------------------------------------------
   Saf mantık (arayüzden ve DOM'dan bağımsız; Node'da test edilir). Koordinatlar tasarımın yerel
   metre düzlemidir: x doğu, y kuzey; başlangıç noktası project.kent.origin (enlem / boylam).

   • G        geometri: alan, ağırlık merkezi, içinde mi, yönlü çerçeve, dışbükey kırpma, içe öteleme
   • subdivide  üretim zonunu ızgara hücrelerine (bloklara) böler; hücreler arası boşluk = yol / geçit
   • typology   bloğa bina yerleştirir: lamel, L, U, avlu (O), nokta bina; kat adedi hedef KAKS'tan
   • units      ayrıntılı bina (tip plan): koridorlu, galerili, kesitli; çekirdek, daire karması
   • parking    açık otopark yerleşimi (tek sıra, çift sıra, çevre) ve katlı / bodrum otopark kapasitesi
   • noise      yol gürültüsü: yayılan ses düzeyi ve hedef dBA'ya düştüğü mesafe
   • stats      senaryo istatistikleri (TAKS, KAKS, brüt / net alan, daire, otopark, yeşil…)
   ========================================================================== */
(function () {
  const App = window.App;

  /* ======================================================================
     GEOMETRİ
     ====================================================================== */
  const G = {};
  G.sarea = function (p) { let a = 0; for (let i = 0, n = p.length; i < n; i++) { const q = p[i], r = p[(i + 1) % n]; a += q[0] * r[1] - r[0] * q[1]; } return a / 2; };
  G.area = function (p) { return p && p.length > 2 ? Math.abs(G.sarea(p)) : 0; };
  G.ccw = function (p) { return G.sarea(p) < 0 ? p.slice().reverse() : p.slice(); };
  G.centroid = function (p) {
    let a = 0, x = 0, y = 0;
    for (let i = 0, n = p.length; i < n; i++) {
      const q = p[i], r = p[(i + 1) % n], c = q[0] * r[1] - r[0] * q[1];
      a += c; x += (q[0] + r[0]) * c; y += (q[1] + r[1]) * c;
    }
    if (Math.abs(a) < 1e-9) { // dejenere: köşelerin ortalaması
      const s = p.reduce((m, q) => [m[0] + q[0], m[1] + q[1]], [0, 0]);
      return [s[0] / p.length, s[1] / p.length];
    }
    return [x / (3 * a), y / (3 * a)];
  };
  G.inside = function (pt, poly) {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i], b = poly[j];
      if ((a[1] > pt[1]) !== (b[1] > pt[1]) && pt[0] < (b[0] - a[0]) * (pt[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c;
    }
    return c;
  };
  G.len = function (pl, closed) {
    let s = 0;
    for (let i = 0; i + 1 < pl.length; i++) s += Math.hypot(pl[i + 1][0] - pl[i][0], pl[i + 1][1] - pl[i][1]);
    if (closed && pl.length > 2) s += Math.hypot(pl[0][0] - pl[pl.length - 1][0], pl[0][1] - pl[pl.length - 1][1]);
    return s;
  };
  G.bbox = function (pts) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const q of pts) { if (q[0] < x0) x0 = q[0]; if (q[1] < y0) y0 = q[1]; if (q[0] > x1) x1 = q[0]; if (q[1] > y1) y1 = q[1]; }
    return { x0: x0, y0: y0, x1: x1, y1: y1 };
  };
  // noktanın doğru parçasına uzaklığı ve en yakın nokta
  G.segNear = function (p, a, b) {
    const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy;
    let t = L2 ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2 : 0;
    t = Math.max(0, Math.min(1, t));
    const q = [a[0] + t * dx, a[1] + t * dy];
    return { d: Math.hypot(p[0] - q[0], p[1] - q[1]), q: q, t: t };
  };
  // iki doğru parçasının kesişimi (uç noktalar dahil değil)
  G.segX = function (a, b, c, d) {
    const r = [b[0] - a[0], b[1] - a[1]], s = [d[0] - c[0], d[1] - c[1]];
    const den = r[0] * s[1] - r[1] * s[0];
    if (Math.abs(den) < 1e-12) return null;
    const t = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / den, u = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / den;
    return t > 1e-9 && t < 1 - 1e-9 && u > 1e-9 && u < 1 - 1e-9 ? { t: t, u: u, p: [a[0] + t * r[0], a[1] + t * r[1]] } : null;
  };
  // kendini kesiyor mu
  G.selfX = function (p) {
    const n = p.length;
    for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      if (G.segX(p[i], p[(i + 1) % n], p[j], p[(j + 1) % n])) return true;
    }
    return false;
  };
  const rot = (q, c, s) => [q[0] * c - q[1] * s, q[0] * s + q[1] * c];
  /* yönlü çerçeve: en uzun kenar yönü x ekseni olur. toL: dünya → yerel, toW: yerel → dünya.
     Dikdörtgene yakın biçimlerde bloklar ve binalar kenarlara paralel dizilir. */
  G.frame = function (poly, angle) {
    let ang = angle;
    if (ang == null) {
      // en uzun kenar yerine "kenar uzunluğu ağırlıklı baskın yön" (mod 90°): çok köşeli biçimlerde daha kararlı
      const bins = new Float64Array(90);
      for (let i = 0, n = poly.length; i < n; i++) {
        const a = poly[i], b = poly[(i + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (L < 1e-6) continue;
        let d = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI;
        d = ((d % 90) + 90) % 90;
        for (let k = -2; k <= 2; k++) bins[(Math.round(d) + k + 90) % 90] += L * (1 - Math.abs(k) / 3);
      }
      let best = 0;
      for (let i = 1; i < 90; i++) if (bins[i] > bins[best]) best = i;
      ang = best * Math.PI / 180;
      // x ekseni bloğun uzun yönü olsun
      const c0 = Math.cos(-ang), s0 = Math.sin(-ang), b0 = G.bbox(poly.map((q) => rot(q, c0, s0)));
      if (b0.y1 - b0.y0 > b0.x1 - b0.x0) ang += Math.PI / 2;
    }
    const c = Math.cos(-ang), s = Math.sin(-ang), cw = Math.cos(ang), sw = Math.sin(ang);
    const toL = (q) => rot(q, c, s), toW = (q) => rot(q, cw, sw);
    const loc = poly.map(toL);
    return { ang: ang, toL: toL, toW: toW, loc: loc, bb: G.bbox(loc) };
  };
  // Sutherland–Hodgman: halka ∩ dışbükey çokgen (saat yönü tersine)
  G.clipConvex = function (ring, cv) {
    let out = ring.slice();
    for (let i = 0, n = cv.length; i < n && out.length; i++) {
      const A = cv[i], B = cv[(i + 1) % n], inp = out;
      out = [];
      const side = (p) => (B[0] - A[0]) * (p[1] - A[1]) - (B[1] - A[1]) * (p[0] - A[0]);
      for (let j = 0; j < inp.length; j++) {
        const P = inp[j], Q = inp[(j + 1) % inp.length], sp = side(P), sq = side(Q);
        if (sp >= 0) out.push(P);
        if ((sp >= 0) !== (sq >= 0)) { const t = sp / (sp - sq); out.push([P[0] + t * (Q[0] - P[0]), P[1] + t * (Q[1] - P[1])]); }
      }
    }
    return out;
  };
  G.rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  // yatay tarama çizgisinin çokgen içinde kalan aralıkları
  G.scan = function (poly, y) {
    const xs = [];
    for (let i = 0, n = poly.length; i < n; i++) {
      const a = poly[i], b = poly[(i + 1) % n];
      if ((a[1] > y) !== (b[1] > y)) xs.push(a[0] + (y - a[1]) * (b[0] - a[0]) / (b[1] - a[1]));
    }
    xs.sort((p, q) => p - q);
    const out = [];
    for (let i = 0; i + 1 < xs.length; i += 2) out.push([xs[i], xs[i + 1]]);
    return out;
  };
  function andIv(A, B) {
    const out = [];
    for (const a of A) for (const b of B) { const s = Math.max(a[0], b[0]), e = Math.min(a[1], b[1]); if (e > s) out.push([s, e]); }
    return out.sort((p, q) => p[0] - q[0]);
  }
  /* y0–y1 bandında, bandın tamamının çokgen içinde kaldığı x aralıkları (bina şeridi bu aralıklara yerleşir).
     Bant boyunca birkaç tarama çizgisinin kesişimi alınır; bant içinde kalan köşeler de hesaba katılır. */
  G.band = function (poly, y0, y1) {
    const ys = [y0 + 1e-6, (y0 + y1) / 2, y1 - 1e-6];
    for (const q of poly) if (q[1] > y0 && q[1] < y1) ys.push(q[1] - 1e-6, q[1] + 1e-6);
    let iv = G.scan(poly, ys[0]);
    for (let i = 1; i < ys.length && iv.length; i++) iv = andIv(iv, G.scan(poly, ys[i]));
    return iv;
  };
  /* içe öteleme (köşe kesişimli). İçbükey ya da çok dar biçimde sonuç bozulursa null döner. */
  G.inset = function (poly, d) {
    if (!d) return poly.slice();
    const p = G.ccw(poly), n = p.length, lines = [];
    for (let i = 0; i < n; i++) {
      const a = p[i], b = p[(i + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (L < 1e-9) return null;
      const nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L; // saat yönü tersine çokgende iç normal
      lines.push([[a[0] + nx * d, a[1] + ny * d], [b[0] + nx * d, b[1] + ny * d]]);
    }
    const out = [];
    for (let i = 0; i < n; i++) {
      const L1 = lines[(i + n - 1) % n], L2 = lines[i];
      const r = [L1[1][0] - L1[0][0], L1[1][1] - L1[0][1]], s = [L2[1][0] - L2[0][0], L2[1][1] - L2[0][1]];
      const den = r[0] * s[1] - r[1] * s[0];
      if (Math.abs(den) < 1e-9) { out.push(L2[0]); continue; }
      const t = ((L2[0][0] - L1[0][0]) * s[1] - (L2[0][1] - L1[0][1]) * s[0]) / den;
      out.push([L1[0][0] + t * r[0], L1[0][1] + t * r[1]]);
    }
    if (G.sarea(out) <= 0 || G.selfX(out) || G.area(out) < 1) return null;
    // her köşe asıl çokgenin içinde olmalı
    for (const q of out) if (!G.inside(q, p)) return null;
    return out;
  };
  // ayak izi alanı (dış halka − delikler)
  G.footArea = function (o) { return G.area(o.pts) - (o.holes || []).reduce((s, hh) => s + G.area(hh), 0); };
  G.clone = (pts) => pts.map((q) => [q[0], q[1]]);
  G.move = (pts, dx, dy) => pts.map((q) => [q[0] + dx, q[1] + dy]);
  G.round = (pts) => pts.map((q) => [Math.round(q[0] * 100) / 100, Math.round(q[1] * 100) / 100]);
  // kenar dış normali (saat yönü tersine halkada sağ taraf dışarısıdır)
  G.outNormal = function (a, b) { const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[1] - a[1]) / L, -(b[0] - a[0]) / L]; };

  /* ======================================================================
     VARSAYILANLAR
     ====================================================================== */
  // daire tipleri: ad, net alan aralığı (m²) — proje bazında düzenlenebilir
  const UNIT_TYPES = [
    { id: '1+0', label: 'Stüdyo (1+0)', min: 25, max: 40 },
    { id: '1+1', label: '1+1', min: 45, max: 60 },
    { id: '2+1', label: '2+1', min: 75, max: 95 },
    { id: '3+1', label: '3+1', min: 100, max: 130 },
    { id: '4+1', label: '4+1', min: 140, max: 180 },
  ];
  const FUNCS = [
    { id: 'konut', label: 'Konut', color: '#E9C46A' },
    { id: 'karma', label: 'Karma (zemin ticari)', color: '#F4A261' },
    { id: 'ofis', label: 'Ofis', color: '#7EA8D8' },
    { id: 'ticaret', label: 'Ticaret', color: '#E76F51' },
    { id: 'egitim', label: 'Eğitim', color: '#8AB17D' },
    { id: 'saglik', label: 'Sağlık', color: '#B6A6E0' },
    { id: 'sosyal', label: 'Sosyal / kültür', color: '#2A9D8F' },
    { id: 'sanayi', label: 'Sanayi / depo', color: '#9C9A94' },
  ];
  const TYPOLOGIES = [
    { id: 'lamel', label: 'Lamel', hint: 'Paralel uzun bloklar' },
    { id: 'L', label: 'L blok', hint: 'İki kenar boyunca' },
    { id: 'U', label: 'U blok', hint: 'Güneye açık üç kenar' },
    { id: 'O', label: 'Avlulu', hint: 'Bloğu çevreleyen, ortası avlu' },
    { id: 'nokta', label: 'Nokta', hint: 'Kare kule / nokta bloklar' },
  ];
  // açılı park yeri: açı → park yeri derinliği ve en az manevra yolu (m); 90° için yaygın tasarım değerleri
  const PARK_ANGLES = { 0: { depth: 2.3, aisle: 3.5 }, 90: { depth: 5.0, aisle: 6.0 }, 75: { depth: 5.3, aisle: 5.0 }, 60: { depth: 5.2, aisle: 4.0 }, 45: { depth: 4.8, aisle: 3.5 }, 30: { depth: 4.2, aisle: 3.0 } };
  const PARK_TYPES = [
    { id: 'acik', label: 'Açık otopark' },
    { id: 'bodrum', label: 'Bodrum otopark' },
    { id: 'katli', label: 'Katlı otopark' },
    { id: 'avlu', label: 'Yükseltilmiş avlu otoparkı' },
  ];

  function genDefaults() {
    return {
      typs: ['lamel', 'L', 'U'],   // izin verilen tipolojiler
      far: 2.0,                    // hedef KAKS (emsal): brüt alan / zon alanı
      fmin: 4, fmax: 10,           // ortalama kat aralığı
      maxH: 45,                    // en yüksek bina (m)
      depth: 13,                   // bina derinliği (m)
      point: 20,                   // nokta bina kenarı (m)
      setback: 5,                  // blok kenarından çekme (m)
      gap: 0,                      // bloklar arası açıklık katsayısı (0 → yüksekliğe göre)
      gh: 4.5, fh: 3.1,            // zemin ve normal kat yüksekliği (m)
      func: 'konut',
      divide: false, street: 12, cellMin: 60, cellMax: 120, // zon bölme: yol genişliği ve hücre ölçüsü
      seed: 1,
    };
  }
  function targetsDefault() {
    return { far: 2.0, scr: 0.35, floors: 6, units: 0, parkRatio: 1.0, green: 0.3, eff: 0.8, mix: { '1+0': 10, '1+1': 25, '2+1': 35, '3+1': 25, '4+1': 5 } };
  }

  /* ======================================================================
     ZON BÖLME
     ====================================================================== */
  /* zon çokgenini yönlü ızgaraya böler. Hücre kenarı [cellMin, cellMax] aralığından, zonu eşit bölen değer seçilir.
     Hücreler arası "street" kadar boşluk bırakılır. Çıktı: blok çokgenleri (dünya koordinatı), 500 m²'den küçükler atılır. */
  function subdivide(poly, o) {
    const F = G.frame(poly), bb = F.bb, st = Math.max(0, o.street || 0);
    const W = bb.x1 - bb.x0, H = bb.y1 - bb.y0;
    const pick = (span) => {
      const mid = ((o.cellMin || 60) + (o.cellMax || 120)) / 2;
      let n = Math.max(1, Math.round((span + st) / (mid + st)));
      // hücre aralığına sığmıyorsa sayıyı ayarla
      while (n > 1 && (span - st * (n - 1)) / n < (o.cellMin || 60)) n--;
      while ((span - st * (n - 1)) / n > (o.cellMax || 120)) n++;
      return n;
    };
    const nx = pick(W), ny = pick(H), cw = (W - st * (nx - 1)) / nx, ch = (H - st * (ny - 1)) / ny;
    const loc = G.ccw(F.loc), out = [];
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
      const x0 = bb.x0 + i * (cw + st), y0 = bb.y0 + j * (ch + st);
      // çokgen (içbükey olabilir) ∩ hücre (dışbükey): Sutherland–Hodgman
      const c = G.clipConvex(loc, G.rect(x0, y0, x0 + cw, y0 + ch));
      if (c.length >= 3 && G.area(c) >= 500) out.push(c.map(F.toW));
    }
    return out;
  }

  /* ======================================================================
     TİPOLOJİ ÜRETİMİ
     ====================================================================== */
  // basit tekrarlanabilir rastgele sayı (tohumlu)
  function rng(seed) { let s = (seed >>> 0) || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 100000) / 100000; }; }

  // yerel çerçevede şerit (bant) parçalarından bina dikdörtgenleri
  function bars(loc, y0, y1, minLen, maxLen, gapLen) {
    const out = [];
    for (const iv of G.band(loc, y0, y1)) {
      let L = iv[1] - iv[0];
      if (L < minLen) continue;
      // çok uzun şeritler geçitle bölünür
      const n = Math.max(1, Math.ceil((L + gapLen) / (maxLen + gapLen)));
      const seg = (L - gapLen * (n - 1)) / n;
      if (seg < minLen) { out.push(G.rect(iv[0], y0, iv[1], y1)); continue; }
      for (let k = 0; k < n; k++) { const a = iv[0] + k * (seg + gapLen); out.push(G.rect(a, y0, a + seg, y1)); }
    }
    return out;
  }
  // dikey şerit: koordinatları çevirip yatay şerit hesabını kullan
  function vbars(loc, x0, x1, minLen, maxLen, gapLen) {
    const sw = loc.map((q) => [q[1], q[0]]);
    return bars(sw, x0, x1, minLen, maxLen, gapLen).map((r) => r.map((q) => [q[1], q[0]]));
  }
  const rectIn = (r, poly) => r.every((q) => G.inside(q, poly)) && G.inside([(r[0][0] + r[2][0]) / 2, (r[0][1] + r[2][1]) / 2], poly);

  /* bir bloğa tipoloji yerleştir. Dönen: [{ pts, holes?, typ }] (dünya koordinatı). floors: tahmini kat (aralık için). */
  function placeOn(block, typ, o, floors) {
    const ins = G.inset(block, o.setback) || block;
    const F = G.frame(ins), loc = G.ccw(F.loc), bb = F.bb;
    const d = o.depth, H = (o.gh || 4.5) + Math.max(0, floors - 1) * (o.fh || 3.1);
    // bloklar arası açıklık: verilmemişse bina yüksekliği kadar (en az 12 m) — gün ışığı için kaba kural
    const gap = o.gap > 0 ? o.gap * H : Math.max(12, H * 0.9);
    const res = [];
    const add = (r, t) => res.push({ pts: G.ccw(r).map(F.toW), typ: t });
    const W = bb.x1 - bb.x0, Hh = bb.y1 - bb.y0;
    if (typ === 'nokta') {
      const p = o.point || 20, g = Math.max(10, gap * 0.8);
      const nx = Math.max(1, Math.floor((W + g) / (p + g))), ny = Math.max(1, Math.floor((Hh + g) / (p + g)));
      const ox = bb.x0 + (W - (nx * p + (nx - 1) * g)) / 2, oy = bb.y0 + (Hh - (ny * p + (ny - 1) * g)) / 2;
      for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
        const x = ox + i * (p + g), y = oy + j * (p + g), r = G.rect(x, y, x + p, y + p);
        if (rectIn(r, loc)) add(r, typ);
      }
      return res;
    }
    if (typ === 'lamel') {
      // şeritler uzun eksene paralel; blok derinliğine eşit aralıklarla ortalanır
      const pitch = d + gap, n = Math.max(1, Math.floor((Hh + gap) / pitch));
      const oy = bb.y0 + (Hh - (n * d + (n - 1) * gap)) / 2;
      for (let k = 0; k < n; k++) bars(loc, oy + k * pitch, oy + k * pitch + d, 15, 70, 10).forEach((r) => add(r, typ));
      return res;
    }
    if (typ === 'O' || typ === 'U' || typ === 'L') {
      if (W < 2 * d + 8 || Hh < 2 * d + 8) return placeOn(block, 'lamel', o, floors); // avlu için çok dar
      // hangi kenar güneye en çok bakıyor: yerel -y kenarının dünya normali
      const sides = { S: [0, -1], N: [0, 1], W: [-1, 0], E: [1, 0] };
      const southness = (k) => { const n = F.toW(sides[k]); return -n[1]; };
      const order = Object.keys(sides).sort((a, b) => southness(b) - southness(a));
      const open = typ === 'O' ? [] : typ === 'U' ? [order[0]] : [order[0], order[1] === 'N' || order[1] === 'S' ? order[2] : order[1]];
      // L: güneye ve doğu/batıdan birine açık → kuzey + kalan yan kenar
      const has = (k) => open.indexOf(k) < 0;
      /* kenar şeridi: eğik / dikdörtgen olmayan bloklarda kutunun en ucu çokgene yalnızca bir köşede değer.
         Uçtan içeri doğru 1 m adımlarla ilerlenir; şeridin içeride kalan boyu, taranan aralıktaki en uzun boyun
         %70'ine ulaştığı ilk konum seçilir (kenara olabildiğince yakın, yeterince uzun). */
      function edge(fn, lo, span, dir) {
        const cands = [];
        for (let k = 0; k <= Math.max(0, span * 0.3); k += 1) { const a = dir > 0 ? lo + k : lo - k - d; const rs = fn(a, a + d); cands.push({ a: a, rs: rs, L: rs.reduce((s, r) => s + Math.max(Math.hypot(r[1][0] - r[0][0], r[1][1] - r[0][1]), Math.hypot(r[2][0] - r[1][0], r[2][1] - r[1][1])), 0) }); }
        const mx = Math.max(0, ...cands.map((c) => c.L));
        return mx > 0 ? cands.find((c) => c.L >= mx * 0.7) : null;
      }
      const hb = (a, b) => bars(loc, a, b, 12, 200, 0), vb = (a, b) => vbars(loc, a, b, 12, 400, 0);
      const eS = has('S') ? edge(hb, bb.y0, Hh, 1) : null, eN = has('N') ? edge(hb, bb.y1, Hh, -1) : null;
      if (eS) eS.rs.forEach((r) => add(r, typ));
      if (eN) eN.rs.forEach((r) => add(r, typ));
      // düşey kenarlar yatay şeritlerle çakışmasın
      const yLo = eS ? eS.a + d + 0.01 : -Infinity, yHi = eN ? eN.a - 0.01 : Infinity;
      const clipY = (r) => { const yy0 = Math.max(r[0][1], yLo), yy1 = Math.min(r[2][1], yHi); return yy1 - yy0 > 8 ? G.rect(r[0][0], yy0, r[2][0], yy1) : null; };
      const eW = has('W') ? edge(vb, bb.x0, W, 1) : null, eE = has('E') ? edge(vb, bb.x1, W, -1) : null;
      if (eW) eW.rs.map(clipY).filter(Boolean).forEach((r) => add(r, typ));
      if (eE) eE.rs.map(clipY).filter(Boolean).forEach((r) => add(r, typ));
      // tek parça halinde birleşmiş avlulu blok: dış halka − iç halka (dikdörtgene yakın bloklarda)
      if (typ === 'O' && res.length === 4) {
        const outer = G.rect(bb.x0, bb.y0, bb.x1, bb.y1), inner = G.rect(bb.x0 + d, bb.y0 + d, bb.x1 - d, bb.y1 - d);
        if (rectIn(outer.map((q) => [q[0] + (q[0] < (bb.x0 + bb.x1) / 2 ? 0.5 : -0.5), q[1] + (q[1] < (bb.y0 + bb.y1) / 2 ? 0.5 : -0.5)]), loc)) {
          return [{ pts: G.ccw(outer).map(F.toW), holes: [G.ccw(inner).map(F.toW).reverse()], typ: 'O' }];
        }
      }
      return res;
    }
    return res;
  }

  /* zonda üretim: (bölme) → her bloğa izin verilen tipolojilerden en uygun olanı → kat adedi hedef KAKS'a göre.
     Dönen: { buildings: [...], blocks: [...], report: { gfa, far, floors, msg } } */
  function generate(zonePoly, o0) {
    const o = Object.assign(genDefaults(), o0 || {});
    const zoneArea = G.area(zonePoly);
    const blocks = o.divide ? subdivide(zonePoly, o) : [zonePoly];
    const typs = (o.typs && o.typs.length ? o.typs : ['lamel']).filter((t) => TYPOLOGIES.some((x) => x.id === t));
    const maxF = Math.max(1, Math.floor((o.maxH - o.gh) / o.fh) + 1);
    const fHi = Math.max(1, Math.min(o.fmax, maxF)), fLo = Math.max(1, Math.min(o.fmin, fHi));
    const target = o.far * zoneArea;
    const R = rng(o.seed || 1);
    // tahmini kattan yerleşim → gerçek ayak izinden kat → bir kez daha yerleşim (aralık yüksekliğe bağlı)
    let floors = Math.round((fLo + fHi) / 2), layout = [];
    for (let it = 0; it < 3; it++) {
      layout = [];
      blocks.forEach((b, bi) => {
        // her blok için tipolojileri dene; hedef brüt alana en yakın sonucu veren seçilir (eşitlikte sıradaki/rastgele)
        let best = null;
        const share = target * G.area(b) / Math.max(1, blocks.reduce((s, x) => s + G.area(x), 0));
        const cand = typs.slice();
        if (cand.length > 1) cand.sort(() => R() - 0.5);
        for (const t of cand) {
          const p = placeOn(b, t, o, floors);
          if (!p.length) continue;
          const fa = p.reduce((s, x) => s + G.footArea(x), 0);
          const f = Math.max(fLo, Math.min(fHi, Math.round(share / Math.max(1, fa))));
          const err = Math.abs(fa * f - share) / Math.max(1, share);
          if (!best || err < best.err - 0.02) best = { t: t, p: p, fa: fa, f: f, err: err };
        }
        if (best) layout.push({ block: bi, t: best.t, parts: best.p, f: best.f });
      });
      const fa = layout.reduce((s, l) => s + l.parts.reduce((q, x) => q + G.footArea(x), 0), 0);
      const nf = Math.max(fLo, Math.min(fHi, Math.round(target / Math.max(1, fa))));
      if (nf === floors) break;
      floors = nf;
    }
    const buildings = [];
    layout.forEach((l) => l.parts.forEach((p) => {
      // nokta binalar bir kat daha yüksek, lameller bir eksik: siluette hafif çeşitlilik (sınırlar içinde)
      const df = l.t === 'nokta' ? 1 : 0;
      const f = Math.max(1, Math.min(maxF, l.f + df));
      buildings.push({ pts: G.round(p.pts), holes: p.holes ? p.holes.map(G.round) : undefined, floors: f, typ: l.t, block: l.block });
    }));
    const gfa = buildings.reduce((s, b) => s + G.footArea(b) * b.floors, 0);
    const foot = buildings.reduce((s, b) => s + G.footArea(b), 0);
    let msg = '';
    if (!buildings.length) msg = 'Bu zona seçili tipolojilerle bina sığmadı. Çekmeyi ya da derinliği azaltın, başka tipoloji seçin.';
    else if (gfa < target * 0.85) msg = 'Hedef emsale ulaşılamadı (kat sınırı ya da yükseklik sınırı). En yüksek kat ' + fHi + '.';
    else if (gfa > target * 1.15) msg = 'Hedef emsal en az kat sayısıyla aşılıyor; daha küçük ya da az bina gerekebilir.';
    return { buildings: buildings, blocks: blocks, report: { zoneArea: zoneArea, target: target, gfa: gfa, foot: foot, far: gfa / Math.max(1, zoneArea), scr: foot / Math.max(1, zoneArea), floors: floors, msg: msg } };
  }

  /* ======================================================================
     AYRINTILI BİNA (TİP PLAN)
     ====================================================================== */
  const TYPE_PLANS = [
    { id: 'koridor', label: 'Koridorlu', hint: 'Orta koridorun iki yanında daireler', depth: [14, 20], eff: 0.78 },
    { id: 'galeri', label: 'Galerili', hint: 'Dış galeriden girilen tek yönlü daireler', depth: [8, 12], eff: 0.82 },
    { id: 'kesitli', label: 'Kesitli', hint: 'Her merdiven çekirdeğine kat başına iki daire', depth: [10, 15], eff: 0.8 },
  ];
  function typePlanDefaults() { return { kind: 'koridor', corr: 1.8, gal: 1.8, evac1: 15, evac2: 30, module: 3.6 }; }

  /* bina şeridinin uzunluğu (yönlü çerçevede) ve derinliği */
  function barDims(pts) { const F = G.frame(pts); return { L: F.bb.x1 - F.bb.x0, D: F.bb.y1 - F.bb.y0, F: F }; }

  /* tip plan hesabı: kat başına daire sayısı, çekirdek sayısı, net alan. mix: { tip: yüzde }, types: daire tipleri */
  function unitsOf(b, tp, mix, types) {
    const t = TYPE_PLANS.find((x) => x.id === tp.kind) || TYPE_PLANS[0];
    const dm = barDims(b.pts), L = dm.L;
    const foot = G.footArea(b);
    // konut katları: karma işlevde zemin kat ticari
    const resF = Math.max(0, (b.floors || 1) - (b.func === 'karma' ? 1 : 0) - (b.func && b.func !== 'konut' && b.func !== 'karma' ? b.floors : 0));
    // çekirdekler: kaçış uzaklığına göre (koridor/galeride iki yöne kaçış varsa ikiye kadar uzaklık)
    let cores;
    if (t.id === 'kesitli') cores = Math.max(1, Math.round(L / 22));
    else cores = Math.max(1, Math.ceil(Math.max(0, L - 2 * tp.evac1) / Math.max(1, tp.evac2)) + 1);
    if (L < 2 * tp.evac1) cores = 1;
    const coreA = 25; // çekirdek alanı (merdiven + asansör + sahanlık), kat başına
    const nia = Math.max(0, (foot * t.eff - cores * coreA)) * resF;
    // ağırlıklı ortalama daire alanı
    const tot = Object.keys(mix || {}).reduce((s, k) => s + (Number(mix[k]) || 0), 0) || 1;
    let avg = 0;
    types.forEach((u) => { avg += ((Number(mix[u.id]) || 0) / tot) * (u.min + u.max) / 2; });
    avg = avg || 75;
    const n = Math.max(0, Math.floor(nia / avg));
    const byType = {};
    let left = n;
    types.forEach((u, i) => { const c = i === types.length - 1 ? left : Math.round(n * (Number(mix[u.id]) || 0) / tot); byType[u.id] = Math.max(0, Math.min(left, c)); left -= byType[u.id]; });
    const perFloor = resF ? n / resF : 0;
    return { units: n, byType: byType, cores: cores, nia: nia, resFloors: resF, perFloor: perFloor, avg: avg, kind: t.id, L: L, D: dm.D, frame: dm.F };
  }
  /* ======================================================================
     ÇEKİRDEK (düşey dolaşım): merdiven + asansör + ıslak hacim / tesisat şaftı modülleri
     Çekirdek sayısı: binada elle verilmişse (b.core.n), tip planda kaçış uzaklığına göre (u.cores), yoksa her
     ≈ 40 m uzunluk için bir. Asansör 4 ve daha çok katta (b.core.lift ile zorlanabilir). Çekirdek yönlü çerçevede
     bina derinliğinin ortasına (galeride arka kenara) yerleşir; biçimin içine sığmazsa en yakın sığan yere kayar.
     Dönen: [{ pts (çekirdek dörtgeni), mods: [{ kind: 'stair' | 'lift' | 'wet', pts }] }] (dünya koordinatı)
     ====================================================================== */
  const CORE_MODS = { stair: { label: 'Merdiven', w: 2.8 }, lift: { label: 'Asansör', w: 2.3 }, wet: { label: 'Islak hacim / şaft', w: 1.9 } };
  function coresOf(b, u) {
    if (!b || b.t !== 'bld' || b.lvl === 'volume' || b.lvl === 'context' || !b.pts || b.pts.length < 3) return [];
    const floors = b.floors || 1, cf = b.core || {};
    if (cf.n === -1 || (floors < 2 && !(cf.n > 0))) return [];
    const F = G.frame(b.pts), bb = F.bb, L = bb.x1 - bb.x0, Dp = bb.y1 - bb.y0;
    if (L < 6 || Dp < 5) return [];
    const loc = G.ccw(F.loc), holes = (b.holes || []).map((hh) => hh.map(F.toL));
    const lift = cf.lift != null ? !!cf.lift : floors >= 4;
    const kinds = ['stair'].concat(lift ? ['lift'] : []).concat(['wet']);
    const cw = kinds.reduce((s2, k) => s2 + CORE_MODS[k].w, 0), cd = Math.max(3.2, Math.min(6, Dp * 0.45));
    const n = cf.n > 0 ? Math.min(12, Math.round(cf.n)) : (u && u.cores) || Math.max(1, Math.round(L / 40));
    const fits = (x0, y0) => { const r = G.rect(x0, y0, x0 + cw, y0 + cd); return r.every((q) => G.inside(q, loc)) && G.inside([x0 + cw / 2, y0 + cd / 2], loc) && !holes.some((hh) => r.some((q) => G.inside(q, hh)) || G.inside([x0 + cw / 2, y0 + cd / 2], hh)); };
    const out = [];
    for (let c = 0; c < n; c++) {
      const xc = bb.x0 + (c + 0.5) * L / n, yc = u && u.kind === 'galeri' ? bb.y1 - cd / 2 - 0.3 : (bb.y0 + bb.y1) / 2;
      let pos = null;
      for (let r = 0; r <= Math.max(L, Dp) && !pos; r += 1) for (const [dx, dy] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r], [r, r], [-r, r], [r, -r], [-r, -r]]) { if (fits(xc - cw / 2 + dx, yc - cd / 2 + dy)) { pos = [xc - cw / 2 + dx, yc - cd / 2 + dy]; break; } }
      if (!pos || out.some((o) => Math.abs(o.x - pos[0]) < cw && Math.abs(o.y - pos[1]) < cd)) continue;
      const mods = []; let x = pos[0];
      kinds.forEach((k) => { mods.push({ kind: k, pts: G.rect(x, pos[1], x + CORE_MODS[k].w, pos[1] + cd).map(F.toW) }); x += CORE_MODS[k].w; });
      out.push({ x: pos[0], y: pos[1], pts: G.rect(pos[0], pos[1], pos[0] + cw, pos[1] + cd).map(F.toW), mods: mods });
    }
    return out.map((o) => ({ pts: o.pts, mods: o.mods }));
  }

  /* plan çizimi için: daire ayırıcı çizgileri ve çekirdek dikdörtgenleri (dünya koordinatı) */
  function planLines(b, u) {
    if (!u || !u.units || !u.resFloors) return { walls: [], cores: [], corr: [] };
    const F = u.frame, bb = F.bb, L = u.L;
    const perSide = u.kind === 'koridor' ? Math.max(1, Math.round(u.perFloor / 2)) : Math.max(1, Math.round(u.perFloor));
    const walls = [], cores = [], corr = [];
    const step = L / perSide;
    for (let i = 1; i < perSide; i++) { const x = bb.x0 + i * step; walls.push([F.toW([x, bb.y0]), F.toW([x, bb.y1])]); }
    coresOf(b, u).forEach((c) => cores.push(c.pts)); // 3B ile aynı çekirdekler
    if (u.kind === 'koridor') { const y = (bb.y0 + bb.y1) / 2; corr.push([F.toW([bb.x0, y - 0.9]), F.toW([bb.x1, y - 0.9])], [F.toW([bb.x0, y + 0.9]), F.toW([bb.x1, y + 0.9])]); }
    if (u.kind === 'galeri') corr.push([F.toW([bb.x0, bb.y1]), F.toW([bb.x1, bb.y1])]);
    return { walls: walls, cores: cores, corr: corr };
  }

  /* ======================================================================
     HAZIR BİNA BİÇİMLERİ
     Her biçim (w, h) kutusuna, merkezi (0, 0) olacak biçimde üretilir: { pts, holes? }.
     Kol / avlu kalınlığı kutunun kısa kenarına göre ölçeklenir (en az 8, en çok 16 m).
     ====================================================================== */
  function ellipse(w, h, n, f) { const out = []; for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, r = f ? f(a) : 1; out.push([Math.cos(a) * w / 2 * r, Math.sin(a) * h / 2 * r]); } return out; }
  const arm = (w, h) => Math.max(8, Math.min(16, Math.min(w, h) * 0.38));
  const SHAPES = [
    { id: 'serbest', label: 'Serbest', w: 0, h: 0 },
    { id: 'kare', label: 'Kare', w: 22, h: 22, fn: (w, h) => ({ pts: G.rect(-w / 2, -h / 2, w / 2, h / 2) }) },
    { id: 'dikdortgen', label: 'Dikdörtgen', w: 40, h: 14, fn: (w, h) => ({ pts: G.rect(-w / 2, -h / 2, w / 2, h / 2) }) },
    { id: 'silindir', label: 'Silindir', w: 22, h: 22, fn: (w, h) => { const d = Math.min(w, h); return { pts: ellipse(d, d, 36) }; } },
    { id: 'elips', label: 'Elips', w: 36, h: 20, fn: (w, h) => ({ pts: ellipse(w, h, 40) }) },
    { id: 'L', label: 'L', w: 32, h: 32, fn: (w, h) => { const t = arm(w, h), x0 = -w / 2, y0 = -h / 2, x1 = w / 2, y1 = h / 2; return { pts: [[x0, y0], [x1, y0], [x1, y0 + t], [x0 + t, y0 + t], [x0 + t, y1], [x0, y1]] }; } },
    { id: 'U', label: 'U', w: 38, h: 30, fn: (w, h) => { const t = arm(w, h), x0 = -w / 2, y0 = -h / 2, x1 = w / 2, y1 = h / 2; return { pts: [[x0, y0], [x1, y0], [x1, y1], [x1 - t, y1], [x1 - t, y0 + t], [x0 + t, y0 + t], [x0 + t, y1], [x0, y1]] }; } },
    { id: 'T', label: 'T', w: 34, h: 30, fn: (w, h) => { const t = arm(w, h), x0 = -w / 2, y0 = -h / 2, x1 = w / 2, y1 = h / 2; return { pts: [[-t / 2, y0], [t / 2, y0], [t / 2, y1 - t], [x1, y1 - t], [x1, y1], [x0, y1], [x0, y1 - t], [-t / 2, y1 - t]] }; } },
    { id: 'H', label: 'H', w: 38, h: 32, fn: (w, h) => { const t = Math.min(arm(w, h), w / 3.2), c = Math.min(t, h / 3), x0 = -w / 2, y0 = -h / 2, x1 = w / 2, y1 = h / 2; return { pts: [[x0, y0], [x0 + t, y0], [x0 + t, -c / 2], [x1 - t, -c / 2], [x1 - t, y0], [x1, y0], [x1, y1], [x1 - t, y1], [x1 - t, c / 2], [x0 + t, c / 2], [x0 + t, y1], [x0, y1]] }; } },
    { id: 'avlu', label: 'Avlulu', w: 40, h: 40, fn: (w, h) => { const t = arm(w, h); return { pts: G.rect(-w / 2, -h / 2, w / 2, h / 2), holes: w - 2 * t > 4 && h - 2 * t > 4 ? [G.rect(-w / 2 + t, -h / 2 + t, w / 2 - t, h / 2 - t)] : undefined }; } },
    { id: 'ucgen', label: 'Üçgen', w: 30, h: 26, fn: (w, h) => ({ pts: [[-w / 2, -h / 2], [w / 2, -h / 2], [w * 0.12, h / 2]] }) },
    { id: 'altigen', label: 'Altıgen', w: 26, h: 24, fn: (w, h) => ({ pts: ellipse(w, h, 6) }) },
    { id: 'yamuk', label: 'Yamuk', w: 36, h: 18, fn: (w, h) => ({ pts: [[-w / 2, -h / 2], [w / 2, -h / 2], [w * 0.28, h / 2], [-w * 0.42, h / 2]] }) },
    { id: 'kirik', label: 'Kırık', w: 42, h: 24, fn: (w, h) => { const t = Math.min(14, h * 0.55), x0 = -w / 2, y0 = -h / 2, x1 = w / 2, y1 = h / 2; return { pts: [[x0, y0], [x0 + w * 0.45, y0], [x0 + w * 0.55, y1 - t], [x1, y1 - t], [x1, y1], [x0 + w * 0.48, y1], [x0 + w * 0.38, y0 + t], [x0, y0 + t]] }; } },
    { id: 'amorf', label: 'Amorf', w: 34, h: 26, fn: (w, h) => ({ pts: ellipse(w, h, 40, (a) => 0.84 + 0.13 * Math.sin(2 * a + 0.7) + 0.08 * Math.sin(3 * a + 1.9) + 0.05 * Math.sin(5 * a + 0.3)) }) },
    { id: 'kavis', label: 'Kavisli', w: 44, h: 24, fn: (w, h) => {
      // yay biçimli bant: dış ve iç yay, kalınlık arm
      const t = Math.min(arm(w, h), h * 0.6), n = 16, out = [], inn = [];
      for (let i = 0; i <= n; i++) { const u = i / n, x = -w / 2 + u * w, b = 1 - Math.pow(2 * u - 1, 2); out.push([x, -h / 2 + t + b * (h - t)]); inn.push([x, -h / 2 + b * (h - t)]); }
      return { pts: inn.concat(out.reverse()) };
    } },
  ];
  /** biçimi kutuya yerleştir: c merkez, w × h boyut, rot (radyan) */
  function shapeAt(id, c, w, h, rot) {
    const S = SHAPES.find((x) => x.id === id);
    if (!S || !S.fn) return null;
    const r = S.fn(Math.max(3, w || S.w), Math.max(3, h || S.h)), cs = Math.cos(rot || 0), sn = Math.sin(rot || 0);
    const tr = (pts) => G.round(G.ccw(pts.map((q) => [c[0] + q[0] * cs - q[1] * sn, c[1] + q[0] * sn + q[1] * cs])));
    return { pts: tr(r.pts), holes: r.holes ? r.holes.map((hh) => tr(hh).reverse()) : undefined };
  }

  /* ======================================================================
     OTOPARK
     ====================================================================== */
  /* Açık otopark: öncelik parselde en çok araç. Varsayılan ölçüler yönetmelikteki en küçük değerlerdir
     (90°: 2,5 × 5,0 m yer, 6,0 m manevra; paralel: 6,0 × 2,3 m, 3,5 m tek yön). Kullanıcı kapasiteyi bilerek
     azaltan seçenekler ekleyebilir: kenar boşluğu, ağaç adası, engelli yeri, daha geniş yer, üst sınır. */
  function parkDefaults() { return { kind: 'acik', layout: 'oto', angle: 90, sw: 2.5, sd: 5.0, aisle: 6.0, levels: 1, perSpot: 25, margin: 0, island: 0, acc: false, cap: 0 }; }
  const autoCache = new Map();
  function parkAuto(poly, p) {
    const key = JSON.stringify([poly, p.sw, p.sd, p.aisle, p.margin, p.island, p.acc, p.cap]);
    const hit = autoCache.get(key);
    if (hit) return hit;
    // aday yönler: kenar yönleri (+ dik) ve 15° adımlar
    const dirs = [], add = (a) => { a = ((a % Math.PI) + Math.PI) % Math.PI; if (!dirs.some((x) => Math.min(Math.abs(x - a), Math.PI - Math.abs(x - a)) < 0.05)) dirs.push(a); };
    poly.map((a, i) => { const b = poly[(i + 1) % poly.length]; return { L: Math.hypot(b[0] - a[0], b[1] - a[1]), a: Math.atan2(b[1] - a[1], b[0] - a[0]) }; })
      .sort((x, y) => y.L - x.L).slice(0, 6).forEach((e) => { add(e.a); add(e.a + Math.PI / 2); });
    for (let d = 0; d < 180; d += 15) add(d * Math.PI / 180);
    const conf = (rot, lay, ang, phase) => { const A = PARK_ANGLES[ang]; return Object.assign({}, p, { layout: lay, angle: ang, rot: rot, phase: phase, cap: 0, sd: ang === 90 ? p.sd : A.depth, aisle: ang === 90 ? Math.max(p.aisle, 6) : A.aisle }); };
    const score = (r, q) => r.count + (q.angle === 90 ? 0.3 : 0) + (q.layout === 'cift' ? 0.2 : 0) + (q.phase === 'orta' ? 0.05 : 0);
    // 1. aşama: yön × düzen × açı (sıra artığı ortada)
    const top = [];
    for (const rot of dirs) for (const lay of ['cift', 'cevre', 'tek']) for (const ang of [90, 60, 45, 0]) {
      const q = conf(rot, lay, ang, 'orta'), r = parkLayout(poly, q), sc = score(r, q);
      top.push({ sc: sc, q: q, r: r });
    }
    top.sort((a, b) => b.sc - a.sc);
    // 2. aşama: en iyi üç düzende artığın yeri (başta / sonda)
    let best = top[0];
    top.slice(0, 3).forEach((t) => ['bas', 'son'].forEach((ph) => { const q = Object.assign({}, t.q, { phase: ph }), r = parkLayout(poly, q), sc = score(r, q); if (sc > best.sc) best = { sc: sc, q: q, r: r }; }));
    let r = best.r;
    if (p.cap > 0 && r.count > p.cap) r = capSpots(r, p.cap);
    const out = Object.assign({}, r, { auto: { layout: best.q.layout, angle: best.q.angle, rot: best.q.rot, phase: best.q.phase, sd: best.q.sd, aisle: best.q.aisle } });
    autoCache.set(key, out);
    if (autoCache.size > 200) autoCache.delete(autoCache.keys().next().value);
    return out;
  }
  function capSpots(r, cap) { return Object.assign({}, r, { spots: r.spots.slice(0, cap), acc: (r.acc || []).filter((i) => i < cap), count: Math.min(cap, r.count) }); }
  /* tek düzen. Dönen: { spots: [dörtgen…], acc: [engelli yerlerinin sırası], islands: [dörtgen…], aisles, count } */
  function parkLayout(poly, o) {
    const p = Object.assign(parkDefaults(), o || {});
    if (p.layout === 'oto') return parkAuto(poly, p);
    let ring = poly;
    if (p.margin > 0) { const r = G.inset(G.ccw(poly), p.margin); if (!r || r.length < 3 || G.area(r) < 10) return { spots: [], acc: [], islands: [], aisles: [], count: 0 }; ring = r; }
    const a = PARK_ANGLES[p.angle] ? Number(p.angle) : 90, par = a === 0;
    const sd = par ? Math.max(2.0, p.sw === 2.5 ? 2.3 : Math.min(p.sw, 3)) : Math.max(p.sd, a === 90 ? 4 : PARK_ANGLES[a].depth * 0.9);
    const aisle = Math.max(p.aisle, PARK_ANGLES[a].aisle);
    const F = G.frame(ring, p.rot == null ? undefined : p.rot), loc = G.ccw(F.loc), bb = F.bb;
    const rad = a * Math.PI / 180, pitch = par ? 6.0 : p.sw / Math.sin(rad), slant = a === 90 || par ? 0 : sd / Math.tan(rad);
    const spots = [], aisles = [], islands = [], rows = [];
    let k = 0;
    function row(y0, dir) {
      const yA = dir > 0 ? y0 : y0 - sd, yB = dir > 0 ? y0 + sd : y0;
      // alan içinde kalan en geniş aralık: sıra ona ortalanır (kenarda yarım yer artığı kalmasın)
      let xs = bb.x0, xe = bb.x1;
      { const ins = (x) => G.inside([x, (yA + yB) / 2], loc); let a0 = null, best = null; for (let x = bb.x0; x <= bb.x1 + 1e-6; x += 0.5) { if (ins(x)) { if (a0 == null) a0 = x; } else if (a0 != null) { if (!best || x - a0 > best[1] - best[0]) best = [a0, x]; a0 = null; } } if (a0 != null && (!best || bb.x1 - a0 > best[1] - best[0])) best = [a0, bb.x1]; if (best) { const nn = Math.floor((best[1] - best[0] - slant) / pitch + 1e-6); if (nn > 0) { xs = best[0] + (best[1] - best[0] - slant - nn * pitch) / 2; xe = best[1]; } } }
      const rw = [];
      for (let x = xs; x + pitch + slant <= xe + 1e-6; x += pitch) {
        const off = slant;
        const q = dir > 0 ? [[x, yA], [x + pitch, yA], [x + pitch + off, yB], [x + off, yB]] : [[x + off, yA], [x + pitch + off, yA], [x + pitch, yB], [x, yB]];
        const cx = (q[0][0] + q[2][0]) / 2, cy = (q[0][1] + q[2][1]) / 2;
        if (!q.every((pt) => { const dx = cx - pt[0], dy = cy - pt[1], L = Math.hypot(dx, dy) || 1; return G.inside([pt[0] + dx / L * 0.05, pt[1] + dy / L * 0.05], loc); })) continue;
        k++;
        // ağaç adası: her "island" yerden sonra bir yer yeşil ada olur (sayaç sıralar boyunca sürer: oran her yönde aynı)
        if (p.island > 0 && k % (p.island + 1) === 0) { islands.push(q.map(F.toW)); continue; }
        rw.push(spots.length); spots.push(q.map(F.toW));
      }
      if (rw.length) rows.push(rw);
    }
    const mod2 = 2 * sd + aisle, mod1 = sd + aisle, H = bb.y1 - bb.y0;
    const ph = p.phase === 'bas' ? 0 : p.phase === 'son' ? 1 : 0.5;
    if (p.layout === 'tek') {
      row(bb.y0, 1);
    } else if (p.layout === 'cevre') {
      // iki kenar sırası ortak bir manevra yoluna bakar; yer yoksa tek sıra (sıralar üst üste binmez)
      if (H < sd + aisle) { row(bb.y0, 1); return finish(); }
      if (H < 2 * sd + aisle) { row(bb.y0, 1); aisles.push(G.rect(bb.x0, bb.y0 + sd, bb.x1, bb.y1).map(F.toW)); return finish(); }
      row(bb.y0, 1); row(bb.y1, -1);
      if (H < 2 * sd + 2 * aisle + 2 * sd) { aisles.push(G.rect(bb.x0, bb.y0 + sd, bb.x1, bb.y1 - sd).map(F.toW)); return finish(); }
      const inner0 = bb.y0 + sd + aisle, inner1 = bb.y1 - sd - aisle;
      aisles.push(G.rect(bb.x0, bb.y0 + sd, bb.x1, bb.y0 + sd + aisle).map(F.toW), G.rect(bb.x0, bb.y1 - sd - aisle, bb.x1, bb.y1 - sd).map(F.toW));
      const n = Math.floor((inner1 - inner0) / mod2 + 1e-6);
      let y = inner0 + ((inner1 - inner0) - n * mod2 + aisle) * ph;
      for (let i = 0; i < n; i++) { row(y, 1); row(y + 2 * sd, -1); y += mod2; }
    } else {
      // çift sıra modülleri: yer | yol | yer ; artık bant yeterliyse tek sıra + yol
      const n = Math.max(0, Math.floor((H + 1e-6) / mod2));
      let rest = H - n * mod2;
      const extra = rest >= mod1;
      if (extra) rest -= mod1;
      let y = bb.y0 + rest * ph;
      if (extra && ph >= 0.5) { row(y + aisle, 1); aisles.push(G.rect(bb.x0, y, bb.x1, y + aisle).map(F.toW)); y += mod1; }
      for (let i = 0; i < n; i++) {
        row(y, 1);
        aisles.push(G.rect(bb.x0, y + sd, bb.x1, y + sd + aisle).map(F.toW));
        row(y + 2 * sd + aisle, -1);
        y += mod2;
      }
      if (extra && ph < 0.5) { row(y, 1); aisles.push(G.rect(bb.x0, y + sd, bb.x1, y + sd + aisle).map(F.toW)); }
    }
    return finish();
    function finish() {
    // engelli yerleri: her 50 yer için bir (en az 1); sıranın başındaki iki yer birleşip geniş yer olur
    let acc = [];
    if (p.acc && spots.length >= 2) {
      const need = Math.max(1, Math.ceil(spots.length / 50)), drop = new Set();
      for (const rw of rows) { if (acc.length >= need) break; if (rw.length < 2) continue; const i0 = rw[0], i1 = rw[1], A = spots[i0], B = spots[i1]; spots[i0] = [A[0], B[1], B[2], A[3]]; drop.add(i1); acc.push(i0); }
      const map = []; let n2 = 0;
      const kept = spots.filter((q, i) => { map[i] = drop.has(i) ? -1 : n2; if (!drop.has(i)) n2++; return !drop.has(i); });
      acc = acc.map((i) => map[i]);
      spots.length = 0; kept.forEach((q) => spots.push(q));
    }
    let r = { spots: spots, acc: acc, islands: islands, aisles: aisles, count: spots.length };
    if (p.cap > 0 && r.count > p.cap) r = capSpots(r, p.cap);
    return r;
    }
  }
  function parkCount(o) {
    const p = Object.assign(parkDefaults(), o.park || {});
    if (p.kind === 'acik') return parkLayout(o.pts, p).count;
    return Math.floor(G.area(o.pts) * Math.max(1, p.levels) / Math.max(10, p.perSpot));
  }

  /* ======================================================================
     AĞAÇ DİZİSİ
     ====================================================================== */
  function treeLine(pl, spacing) {
    const sp = Math.max(2, spacing || 8), out = [];
    let carry = 0;
    for (let i = 0; i + 1 < pl.length; i++) {
      const a = pl[i], b = pl[i + 1], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      let t = carry;
      while (t <= L + 1e-6) { out.push([a[0] + (b[0] - a[0]) * t / L, a[1] + (b[1] - a[1]) * t / L]); t += sp; }
      carry = t - L;
    }
    return out;
  }

  /* ======================================================================
     YOL GÜRÜLTÜSÜ
     Kaba bir karayolu gürültü kestirimi (CRTN yaklaşımına dayanır):
       L10(18 sa) = 29,1 + 10·log10(Q18) + hız düzeltmesi;   LAeq ≈ L10 − 3
       uzaklık: −10·log10(d'/13,5), d' = yol kenarından mesafe + 3,5
       yumuşak zemin: + 5,2·I·log10(3 / d'), I = yumuşak zemin oranı
     Hedef dBA'ya düştüğü uzaklık ikiye bölmeyle bulunur. Yapı yerleşimi ön tasarımı içindir; resmî gürültü haritası yerine geçmez.
     ====================================================================== */
  function noiseDefaults() { return { speed: 50, aadt: 8000, hard: 50, heavy: 10, dba: 55 }; }
  function noiseAt(o, d) {
    const q18 = Math.max(10, o.aadt * 0.94), V = Math.max(10, o.speed), p = Math.max(0, Math.min(100, o.heavy));
    const L10 = 29.1 + 10 * Math.log10(q18) + 33 * Math.log10(V + 40 + 500 / V) + 10 * Math.log10(1 + 5 * p / V) - 68.8;
    const dd = Math.max(1, d) + 3.5;
    const I = 1 - Math.max(0, Math.min(100, o.hard)) / 100;
    const ground = dd > 3 ? 5.2 * I * Math.log10(3 / dd) : 0;
    return L10 - 3 - 10 * Math.log10(dd / 13.5) + ground;
  }
  function noiseDist(o0) {
    const o = Object.assign(noiseDefaults(), o0 || {});
    if (noiseAt(o, 1) <= o.dba) return 0;
    let a = 1, b = 1000;
    if (noiseAt(o, b) > o.dba) return b;
    for (let i = 0; i < 40; i++) { const m = (a + b) / 2; if (noiseAt(o, m) > o.dba) a = m; else b = m; }
    return Math.round(b);
  }

  /* ======================================================================
     İSTATİSTİK
     ====================================================================== */
  const BLD_TYPES = ['bld'];
  function heightOf(b) {
    const f = Math.max(1, b.floors || 1);
    return (b.gh || 4.5) + (f - 1) * (b.fh || 3.1) + (b.roof && b.roof !== 'flat' ? Math.tan((b.pitch || 30) * Math.PI / 180) * Math.min(8, barDims(b.pts).D / (b.roof === 'gable' ? 2 : 1)) * 0.5 : 0);
  }
  /* senaryo istatistikleri. objs: nesneler; site: proje sınırı alanı (m², yoksa 0 → zonlar ya da bağlam alanı); ctx: { area } */
  function stats(objs, opt) {
    opt = opt || {};
    const types = opt.types || UNIT_TYPES, tg = opt.targets || targetsDefault();
    const vis = objs.filter((o) => !o.hide);
    const site = vis.find((o) => o.t === 'site');
    const zones = vis.filter((o) => o.t === 'zone');
    const siteArea = site ? G.area(site.pts) : zones.length ? zones.reduce((s, z) => s + G.area(z.pts), 0) : (opt.area || 0);
    const B = vis.filter((o) => BLD_TYPES.indexOf(o.t) >= 0 && o.lvl !== 'context');
    let foot = 0, gfa = 0, gia = 0, nia = 0, hSum = 0, fSum = 0, units = 0, cores = 0, maxH = 0;
    const byType = {}, byFunc = {};
    types.forEach((u) => { byType[u.id] = 0; });
    B.forEach((b) => {
      const fa = G.footArea(b), f = Math.max(1, b.floors || 1), H = heightOf(b);
      foot += fa; gfa += fa * f; gia += fa * f * 0.92; hSum += H * fa; fSum += f * fa; maxH = Math.max(maxH, H);
      byFunc[b.func || 'konut'] = (byFunc[b.func || 'konut'] || 0) + fa * f;
      if (b.lvl === 'detailed') {
        const u = unitsOf(b, Object.assign(typePlanDefaults(), b.tp || {}), opt.mix || tg.mix, types);
        units += u.units; cores += u.cores; nia += u.nia + (f - u.resFloors) * fa * 0.85;
        Object.keys(u.byType).forEach((k) => { byType[k] = (byType[k] || 0) + u.byType[k]; });
      } else {
        const e = tg.eff || 0.8;
        nia += fa * f * e;
        // ayrıntısız konut: net alan / ortalama daire alanından kestirim
        const resA = (b.func === 'konut' || !b.func) ? fa * f * e : b.func === 'karma' ? fa * (f - 1) * e : 0;
        if (resA > 0) {
          const mix = opt.mix || tg.mix, tot = Object.keys(mix).reduce((s, k) => s + (Number(mix[k]) || 0), 0) || 1;
          let avg = 0; types.forEach((u) => { avg += ((Number(mix[u.id]) || 0) / tot) * (u.min + u.max) / 2; });
          const n = Math.floor(resA / (avg || 75));
          units += n;
          let left = n;
          types.forEach((u, i) => { const c = i === types.length - 1 ? left : Math.round(n * (Number(mix[u.id]) || 0) / tot); const v = Math.max(0, Math.min(left, c)); byType[u.id] += v; left -= v; });
        }
      }
    });
    const parks = vis.filter((o) => o.t === 'park'), roads = vis.filter((o) => o.t === 'road'), lots = vis.filter((o) => o.t === 'parking');
    const trees = vis.filter((o) => o.t === 'tree').length + vis.filter((o) => o.t === 'treeline').reduce((s, o) => s + treeLine(o.pts, o.spacing).length, 0);
    const parkArea = parks.reduce((s, o) => s + G.area(o.pts), 0);
    const roadArea = roads.reduce((s, o) => s + G.len(o.pts) * (o.width || 7), 0);
    let spotsSurf = 0, spotsStruct = 0;
    lots.forEach((o) => { const n = parkCount(o); if ((o.park && o.park.kind) === 'acik' || !o.park || !o.park.kind) spotsSurf += n; else spotsStruct += n; });
    const zoneArea = zones.reduce((s, z) => s + G.area(z.pts), 0);
    const A = siteArea || 1;
    return {
      siteArea: siteArea, zoneArea: zoneArea, buildings: B.length, foot: foot, gfa: gfa, gia: gia, nia: nia,
      far: siteArea ? gfa / A : 0, scr: siteArea ? foot / A : 0,
      floors: foot ? fSum / foot : 0, height: foot ? hSum / foot : 0, maxH: maxH,
      eff: gfa ? nia / gfa : 0, units: units, byType: byType, byFunc: byFunc, cores: cores,
      parkArea: parkArea, green: siteArea ? parkArea / A : 0, roadArea: roadArea, trees: trees,
      spots: spotsSurf + spotsStruct, spotsSurf: spotsSurf, spotsStruct: spotsStruct,
      spotsNeed: Math.ceil(units * (tg.parkRatio || 0)), ratio: units ? (spotsSurf + spotsStruct) / units : 0,
    };
  }
  /* hedef denetimi: [{ k, label, target, value, ok, fmt }] */
  function checkTargets(s, tg) {
    const near = (v, t, tol) => t ? Math.abs(v - t) / t <= tol : true;
    const out = [
      { k: 'far', label: 'Emsal (KAKS)', target: tg.far, value: s.far, ok: near(s.far, tg.far, 0.1), d: 2 },
      { k: 'scr', label: 'Taban alanı oranı (TAKS)', target: tg.scr, value: s.scr, ok: s.scr <= tg.scr * 1.05, d: 2, max: true },
      { k: 'floors', label: 'Ortalama kat', target: tg.floors, value: s.floors, ok: near(s.floors, tg.floors, 0.2), d: 1 },
      { k: 'green', label: 'Yeşil alan oranı', target: tg.green, value: s.green, ok: s.green >= tg.green * 0.95, d: 2, min: true },
      { k: 'park', label: 'Otopark (yer / daire)', target: tg.parkRatio, value: s.ratio, ok: s.units ? s.ratio >= tg.parkRatio * 0.98 : true, d: 2, min: true },
    ];
    if (tg.units) out.push({ k: 'units', label: 'Daire sayısı', target: tg.units, value: s.units, ok: near(s.units, tg.units, 0.1), d: 0 });
    return out;
  }
  // istatistik zonları: ağırlık merkezi zonun içinde olan nesneler
  function statsIn(zonePts, objs, opt) {
    const sub = objs.filter((o) => o.t !== 'site' && o.t !== 'zone' && o.t !== 'stat' && o.pts && o.pts.length && G.inside(o.pts.length > 2 ? G.centroid(o.pts) : o.pts[0], zonePts));
    const s = stats(sub.concat([{ t: 'site', pts: zonePts }]), opt);
    return s;
  }

  /* ======================================================================
     YAPIŞMA (snap) — nokta, kenar üstü, kenar ortası
     ====================================================================== */
  function snap(p, cands, tol) {
    let best = null;
    for (const c of cands) {
      const pts = c.pts, closed = c.closed;
      for (let i = 0; i < pts.length; i++) {
        const d = Math.hypot(pts[i][0] - p[0], pts[i][1] - p[1]);
        if (d <= tol && (!best || d < best.d - 1e-9 || best.kind !== 'v')) best = { d: d, q: pts[i], kind: 'v' };
      }
      if (best && best.kind === 'v') continue;
      const n = closed ? pts.length : pts.length - 1;
      for (let i = 0; i < n; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length];
        const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], dm = Math.hypot(m[0] - p[0], m[1] - p[1]);
        if (dm <= tol && (!best || dm < best.d)) best = { d: dm, q: m, kind: 'm' };
        const s = G.segNear(p, a, b);
        if (s.d <= tol * 0.7 && (!best || (best.kind === 'e' && s.d < best.d))) best = { d: s.d, q: s.q, kind: 'e' };
      }
    }
    return best;
  }

  /* mıknatıs: taşınan biçimlerin (moving: [{ pts, closed }]) köşeleri diğer köşelere / kenarlara, diğer köşeler de
     taşınan kenarlara yapışır. Dönen: { dx, dy, kind, q } (q: ekranda işaretlenecek temas noktası) ya da null.
     Köşe-köşe teması önceliklidir (uzaklık × 1), köşe-kenar teması × 2 ile karşılaştırılır. */
  function magnet(moving, cands, tol) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, best = null;
    moving.forEach((m) => m.pts.forEach((q) => { x0 = Math.min(x0, q[0]); y0 = Math.min(y0, q[1]); x1 = Math.max(x1, q[0]); y1 = Math.max(y1, q[1]); }));
    x0 -= tol; y0 -= tol; x1 += tol; y1 += tol;
    const near = (q) => q[0] >= x0 && q[0] <= x1 && q[1] >= y0 && q[1] <= y1;
    const consider = (d, w, dx, dy, kind, q) => { if (d <= tol && (!best || d * w < best.s)) best = { s: d * w, dx: dx, dy: dy, kind: kind, q: q }; };
    for (const c of cands) {
      const cp = c.pts; if (!cp || !cp.length) continue;
      let any = false; for (let i = 0; i < cp.length && !any; i++) any = near(cp[i]);
      if (!any) { // uzun kenar kutuyu kesebilir: kaba sınama
        const b = G.bbox(cp); if (b.x1 < x0 || b.x0 > x1 || b.y1 < y0 || b.y0 > y1) continue;
      }
      const cn = c.closed ? cp.length : cp.length - 1;
      for (const m of moving) {
        const mp = m.pts, mn = m.closed ? mp.length : mp.length - 1;
        for (let i = 0; i < mp.length; i++) {
          const v = mp[i];
          for (let j = 0; j < cp.length; j++) { const u = cp[j], d = Math.hypot(u[0] - v[0], u[1] - v[1]); consider(d, 1, u[0] - v[0], u[1] - v[1], 'v', u); }
          for (let j = 0; j < cn; j++) { const sN = G.segNear(v, cp[j], cp[(j + 1) % cp.length]); consider(sN.d, 2, sN.q[0] - v[0], sN.q[1] - v[1], 'e', sN.q); }
        }
        for (let j = 0; j < cp.length; j++) {
          const u = cp[j]; if (!near(u)) continue;
          for (let i = 0; i < mn; i++) { const sN = G.segNear(u, mp[i], mp[(i + 1) % mp.length]); consider(sN.d, 2, u[0] - sN.q[0], u[1] - sN.q[1], 'e', u); }
        }
      }
    }
    return best;
  }

  App.kentDsn = {
    G: G, UNIT_TYPES: UNIT_TYPES, FUNCS: FUNCS, TYPOLOGIES: TYPOLOGIES, TYPE_PLANS: TYPE_PLANS, PARK_ANGLES: PARK_ANGLES, PARK_TYPES: PARK_TYPES,
    genDefaults: genDefaults, targetsDefault: targetsDefault, typePlanDefaults: typePlanDefaults, parkDefaults: parkDefaults, noiseDefaults: noiseDefaults,
    subdivide: subdivide, placeOn: placeOn, generate: generate, unitsOf: unitsOf, planLines: planLines, barDims: barDims,
    parkLayout: parkLayout, parkCount: parkCount, coresOf: coresOf, CORE_MODS: CORE_MODS, SHAPES: SHAPES, shapeAt: shapeAt, magnet: magnet, treeLine: treeLine, noiseAt: noiseAt, noiseDist: noiseDist,
    heightOf: heightOf, stats: stats, statsIn: statsIn, checkTargets: checkTargets, snap: snap,
  };
})();
