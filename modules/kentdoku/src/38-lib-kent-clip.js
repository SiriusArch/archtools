/* ==========================================================================
   38-lib-kent-clip.js — serbest biçimli alan için geometri (App.kentClip)
   --------------------------------------------------------------------------
   Veri motoru dikdörtgen indirir; kullanıcı çerçeveyi serbest çokgene (3–8 köşe) çevirdiyse
   alan çokgenin dış kutusu olarak indirilir ve tüm katmanlar burada çokgene kesilir:
     • alanlar (bina, bina parçası, yeşil, su, arazi kullanımı): Sutherland–Hodgman; içbükey çokgen
       kulak kırpma ile üçgenlere ayrılır, her parça ayrı kesilir (parçalar komşudur, dolguda dikiş görünmez)
     • çizgiler (yol, raylı, su çizgisi): kenar kesişimlerinden bölünür, ortası içeride kalan parçalar tutulur
     • noktalar (durak): içeride kalanlar
   Koordinatlar motorun yerel metre düzlemidir (x doğu, y kuzey, merkez 0,0). Saf mantık, arayüzden bağımsız.
   ========================================================================== */
(function () {
  const App = window.App;

  function signedArea(p) { let a = 0; for (let i = 0, n = p.length; i < n; i++) { const q = p[i], r = p[(i + 1) % n]; a += q[0] * r[1] - r[0] * q[1]; } return a / 2; }
  function area(p) { return Math.abs(signedArea(p)); }
  function open(ring) { const n = ring.length; return n > 1 && ring[0][0] === ring[n - 1][0] && ring[0][1] === ring[n - 1][1] ? ring.slice(0, -1) : ring.slice(); }
  function close(ring) { return ring.length ? ring.concat([ring[0].slice()]) : ring; }
  function ccw(p) { return signedArea(p) < 0 ? p.slice().reverse() : p.slice(); }
  function inside(pt, poly) {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i], b = poly[j];
      if ((a[1] > pt[1]) !== (b[1] > pt[1]) && pt[0] < (b[0] - a[0]) * (pt[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c;
    }
    return c;
  }
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  function convex(p) { // p: saat yönü tersine
    for (let i = 0, n = p.length; i < n; i++) if (cross(p[i], p[(i + 1) % n], p[(i + 2) % n]) < -1e-9) return false;
    return true;
  }
  // kulak kırpma (≤ 8 köşe için yeterli); p saat yönü tersine
  function triangulate(p) {
    const idx = p.map((_, i) => i), out = [];
    let guard = 0;
    while (idx.length > 3 && guard++ < 200) {
      let cut = false;
      for (let k = 0; k < idx.length; k++) {
        const i0 = idx[(k + idx.length - 1) % idx.length], i1 = idx[k], i2 = idx[(k + 1) % idx.length];
        const a = p[i0], b = p[i1], c = p[i2];
        if (cross(a, b, c) <= 1e-9) continue; // içbükey köşe kulak olamaz
        let ok = true;
        for (const j of idx) { if (j === i0 || j === i1 || j === i2) continue; if (inside(p[j], [a, b, c])) { ok = false; break; } }
        if (!ok) continue;
        out.push([a, b, c]); idx.splice(k, 1); cut = true; break;
      }
      if (!cut) break;
    }
    if (idx.length === 3) out.push(idx.map((i) => p[i]));
    return out;
  }
  function parts(poly) { const p = ccw(poly); return convex(p) ? [p] : triangulate(p); }

  // Sutherland–Hodgman: halkayı dışbükey (saat yönü tersine) parçaya kes
  function clipRing(ring, cv) {
    let out = open(ring);
    for (let i = 0, n = cv.length; i < n && out.length; i++) {
      const A = cv[i], B = cv[(i + 1) % n], inp = out;
      out = [];
      const ins = (P) => cross(A, B, P) >= 0;
      const hit = (P, Q) => {
        const d1 = cross(A, B, P), d2 = cross(A, B, Q), t = d1 / (d1 - d2);
        return [P[0] + (Q[0] - P[0]) * t, P[1] + (Q[1] - P[1]) * t];
      };
      for (let k = 0; k < inp.length; k++) {
        const P = inp[k], Q = inp[(k + 1) % inp.length], pi = ins(P), qi = ins(Q);
        if (pi && qi) out.push(Q);
        else if (pi && !qi) out.push(hit(P, Q));
        else if (!pi && qi) { out.push(hit(P, Q)); out.push(Q); }
      }
    }
    return out.map((q) => [Math.round(q[0] * 100) / 100, Math.round(q[1] * 100) / 100]);
  }
  // çoklu çokgen (motor biçimi: [[dış halka, delik…], …], halkalar kapalı)
  function clipMP(mp, cps) {
    const res = [];
    for (const poly of mp) {
      for (const cv of cps) {
        const outer = clipRing(poly[0], cv);
        if (outer.length < 3 || area(outer) < 0.25) continue;
        const rings = [close(outer)];
        for (let h = 1; h < poly.length; h++) { const hole = clipRing(poly[h], cv); if (hole.length >= 3 && area(hole) >= 0.25) rings.push(close(hole)); }
        res.push(rings);
      }
    }
    return res;
  }
  function mpArea(mp) { let s = 0; for (const poly of mp) poly.forEach((r, i) => { s += (i ? -1 : 1) * area(open(r)); }); return s; }

  // çizgi kesme: her kenar çokgen kenarlarıyla kesişim noktalarından bölünür
  function segHit(P, Q, A, B) {
    const r = [Q[0] - P[0], Q[1] - P[1]], s = [B[0] - A[0], B[1] - A[1]], den = r[0] * s[1] - r[1] * s[0];
    if (Math.abs(den) < 1e-12) return null;
    const t = ((A[0] - P[0]) * s[1] - (A[1] - P[1]) * s[0]) / den, u = ((A[0] - P[0]) * r[1] - (A[1] - P[1]) * r[0]) / den;
    return t > 1e-9 && t < 1 - 1e-9 && u >= 0 && u <= 1 ? t : null;
  }
  function clipLine(coords, poly) {
    const lines = [];
    let cur = null;
    for (let i = 1; i < coords.length; i++) {
      const P = coords[i - 1], Q = coords[i], ts = [0, 1];
      for (let k = 0; k < poly.length; k++) { const t = segHit(P, Q, poly[k], poly[(k + 1) % poly.length]); if (t !== null) ts.push(t); }
      ts.sort((a, b) => a - b);
      for (let k = 1; k < ts.length; k++) {
        const t0 = ts[k - 1], t1 = ts[k];
        if (t1 - t0 < 1e-9) continue;
        const at = (t) => [Math.round((P[0] + (Q[0] - P[0]) * t) * 100) / 100, Math.round((P[1] + (Q[1] - P[1]) * t) * 100) / 100];
        const mid = at((t0 + t1) / 2);
        if (inside(mid, poly)) {
          const a = at(t0), b = at(t1);
          if (!cur) { cur = [a]; lines.push(cur); }
          cur.push(b);
        } else cur = null;
      }
    }
    return lines.filter((l) => l.length >= 2);
  }

  /* veri motorunun çıktısını çokgene kes. poly: yerel metre köşeleri [[x,y],…] (kapalı değil) */
  function clipData(data, poly) {
    const P = ccw(poly), cps = parts(P), A = area(P);
    const polys = (list) => list.map((f) => { const mp = clipMP(f.mp, cps); return mp.length ? Object.assign({}, f, { mp: mp }) : null; }).filter(Boolean);
    const buildings = data.buildings.map((b) => {
      const mp = clipMP(b.mp, cps);
      if (!mp.length) return null;
      const a = mpArea(mp);
      return a < 1 ? null : Object.assign({}, b, { mp: mp, area: a });
    }).filter(Boolean);
    const lines = (list) => { const out = []; list.forEach((r) => clipLine(r.coords, P).forEach((c) => out.push(Object.assign({}, r, { coords: c })))); return out; };
    return Object.assign({}, data, {
      meta: Object.assign({}, data.meta, { poly: P.map((q) => [Math.round(q[0] * 100) / 100, Math.round(q[1] * 100) / 100]), polyArea: A }),
      buildings: buildings,
      parts: polys(data.parts || []),
      green: polys(data.green || []), water: polys(data.water || []), landuse: polys(data.landuse || []),
      roads: lines(data.roads || []), waterLines: lines(data.waterLines || []),
      stops: (data.stops || []).filter((s) => !s.p || inside(s.p, P))
    });
  }

  App.kentClip = { clipData: clipData, inside: inside, area: area, signedArea: signedArea, triangulate: triangulate, convex: convex, ccw: ccw, clipLine: clipLine, clipMP: clipMP };
})();
