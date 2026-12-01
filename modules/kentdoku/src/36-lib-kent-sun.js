/* ==========================================================================
   36-lib-kent-sun.js — güneş, gölge ve gökyüzü hesapları (App.kentSun)
   --------------------------------------------------------------------------
   Saf mantık (DOM yok). Yerel metre düzlemi: x doğu, y kuzey. Engeller "prizma"dır:
   { pts: dış halka, holes?, z0: taban, z1: tepe } (bağlam binaları ve tasarım binaları).

   • pos(lat, lon, ms)       güneş yüksekliği ve azimutu (NOAA yaklaşımı; azimut kuzeyden saat yönünde)
   • shadowPieces(prism, s)  prizmanın düz zemine düşen gölgesi: ayak izi + her kenarın süpürdüğü dörtgen
   • sunHoursGrid(...)       zemindeki ızgara noktalarında doğrudan güneş saati (gölge çokgenleriyle, hızlı)
   • horizon(p, z, prisms)   bir noktadan her yöndeki engel ufku (yükseklik açısı) — 5° adımlarla
   • facadeSamples(b)        bina cephelerinde örnek noktaları (kat ortası, ~3 m aralık) ve dış normaller
   • vsc(hz, normal)         dikey gök bileşeni (CIE kapalı gök): engelsiz dikey yüzeyde ≈ %39,6
   • facadeSunHours(...)     cephe noktasında güneşin cepheye vurduğu ve ufkun üstünde olduğu saatler
   ========================================================================== */
(function () {
  const App = window.App;
  const D2R = Math.PI / 180, R2D = 180 / Math.PI;

  /* ---------------- güneş konumu (NOAA) ---------------- */
  function pos(lat, lon, ms) {
    const jd = ms / 86400000 + 2440587.5, T = (jd - 2451545) / 36525;
    const L0 = (280.46646 + T * (36000.76983 + T * 0.0003032)) % 360;
    const M = 357.52911 + T * (35999.05029 - 0.0001537 * T);
    const e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T);
    const C = Math.sin(M * D2R) * (1.914602 - T * (0.004817 + 0.000014 * T)) + Math.sin(2 * M * D2R) * (0.019993 - 0.000101 * T) + Math.sin(3 * M * D2R) * 0.000289;
    const lam = L0 + C - 0.00569 - 0.00478 * Math.sin((125.04 - 1934.136 * T) * D2R);
    const eps0 = 23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - T * 0.001813))) / 60) / 60;
    const eps = eps0 + 0.00256 * Math.cos((125.04 - 1934.136 * T) * D2R);
    const decl = Math.asin(Math.sin(eps * D2R) * Math.sin(lam * D2R));
    const y = Math.tan(eps * D2R / 2) ** 2;
    const eqt = 4 * R2D * (y * Math.sin(2 * L0 * D2R) - 2 * e * Math.sin(M * D2R) + 4 * e * y * Math.sin(M * D2R) * Math.cos(2 * L0 * D2R) - 0.5 * y * y * Math.sin(4 * L0 * D2R) - 1.25 * e * e * Math.sin(2 * M * D2R));
    const d = new Date(ms), mins = d.getUTCHours() * 60 + d.getUTCMinutes() + d.getUTCSeconds() / 60;
    let ha = (mins + eqt + 4 * lon) / 4 - 180;
    if (ha < -180) ha += 360;
    const la = lat * D2R, H = ha * D2R;
    const cz = Math.sin(la) * Math.sin(decl) + Math.cos(la) * Math.cos(decl) * Math.cos(H);
    const zen = Math.acos(Math.max(-1, Math.min(1, cz)));
    let az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(la) - Math.tan(decl) * Math.cos(la)) * R2D + 180;
    az = (az + 360) % 360;
    return { alt: 90 - zen * R2D, az: az };
  }
  // güneşe doğru birim vektör (x doğu, y kuzey, z yukarı)
  function dir(s) { const a = s.alt * D2R, z = s.az * D2R; return [Math.sin(z) * Math.cos(a), Math.cos(z) * Math.cos(a), Math.sin(a)]; }
  /* yerel saat → UTC ms. tz: saat dilimi (saat). Tarih: { y, m (1–12), d }, h: ondalık saat */
  function utc(date, h, tz) { return Date.UTC(date.y, date.m - 1, date.d, 0, 0, 0) + (h - tz) * 3600000; }
  // varsayılan saat dilimi: tarayıcınınki boylama yakınsa o, değilse boylamdan
  function guessTz(lon) {
    const br = -new Date().getTimezoneOffset() / 60;
    return (Math.abs(br - lon / 15) <= 1.5 ? br : Math.round(lon / 15)) || 0;
  }
  // gün doğumu / batımı (yaklaşık, 6 dk adımla)
  function dayRange(lat, lon, date, tz) {
    let rise = null, set = null;
    for (let h = 0; h <= 24; h += 0.1) { const a = pos(lat, lon, utc(date, h, tz)).alt; if (a > 0 && rise == null) rise = h; if (a > 0) set = h; }
    return { rise: rise, set: set };
  }
  const PRESETS = [
    { id: 'ilkbahar', label: 'İlkbahar', name: '20 Mart ekinoksu', m: 3, d: 20 },
    { id: 'yaz', label: 'Yaz', name: '21 Haziran gündönümü', m: 6, d: 21 },
    { id: 'sonbahar', label: 'Sonbahar', name: '23 Eylül ekinoksu', m: 9, d: 23 },
    { id: 'kis', label: 'Kış', name: '21 Aralık gündönümü', m: 12, d: 21 },
  ];

  /* ---------------- gölge ---------------- */
  /* düz zemine (z=0) düşen gölge: ayak izi + her kenarın tepe noktalarının izdüşümüyle oluşan dörtgen.
     Parçaların birleşimi gerçek gölgedir (içbükey biçimlerde de doğru). Delikler gölgede kalır (avlu da gölgelenir). */
  /* arazide (gz: [x, y] → zemin kotu, m; pr.e: binanın oturduğu kot): her köşenin izdüşümü, gölge ucunun düştüğü
     yerin kotuna göre birkaç adımda çözülür (yokuş aşağı uzar, yokuş yukarı kısalır). Tepelerin kendi gölgesi yoktur. */
  function shadowPieces(pr, s, gz) {
    if (s.alt <= 0.5) return [];
    if (gz && pr.e != null) return shadowPiecesT(pr, s, gz);
    const top = (pr.z1) / Math.tan(s.alt * D2R), bot = Math.max(0, pr.z0 || 0) / Math.tan(s.alt * D2R);
    const az = s.az * D2R, ux = -Math.sin(az), uy = -Math.cos(az); // güneşin tersine
    const out = [];
    const ring = pr.pts;
    if (!(pr.z0 > 0)) out.push(ring);
    for (let i = 0, n = ring.length; i < n; i++) {
      const a = ring[i], b = ring[(i + 1) % n];
      out.push([[a[0] + ux * bot, a[1] + uy * bot], [b[0] + ux * bot, b[1] + uy * bot], [b[0] + ux * top, b[1] + uy * top], [a[0] + ux * top, a[1] + uy * top]]);
    }
    return out;
  }
  function shadowPiecesT(pr, s, gz) {
    const tn = Math.tan(s.alt * D2R), az = s.az * D2R, ux = -Math.sin(az), uy = -Math.cos(az);
    const proj = (a, Z) => {
      let t = Math.max(0, (Z - gz(a)) / tn);
      for (let k = 0; k < 4; k++) { const g = gz([a[0] + ux * t, a[1] + uy * t]); const t2 = Math.max(0, (Z - g) / tn); if (Math.abs(t2 - t) < 0.2) { t = t2; break; } t = Math.min(t2, t * 3 + 50); }
      return [a[0] + ux * t, a[1] + uy * t];
    };
    const ring = pr.pts, zt = pr.e + pr.z1, zb = pr.e + Math.max(0, pr.z0 || 0), out = [];
    const T = ring.map((a) => proj(a, zt)), B = pr.z0 > 0 ? ring.map((a) => proj(a, zb)) : ring;
    if (!(pr.z0 > 0)) out.push(ring);
    for (let i = 0, n = ring.length; i < n; i++) { const j = (i + 1) % n; out.push([B[i], B[j], T[j], T[i]]); }
    return out;
  }
  function inPoly(x, y, p) {
    let c = false;
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
      const a = p[i], b = p[j];
      if ((a[1] > y) !== (b[1] > y) && x < (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]) + a[0]) c = !c;
    }
    return c;
  }
  function bboxOf(p) { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const q of p) { if (q[0] < x0) x0 = q[0]; if (q[1] < y0) y0 = q[1]; if (q[0] > x1) x1 = q[0]; if (q[1] > y1) y1 = q[1]; } return [x0, y0, x1, y1]; }

  /* zeminde doğrudan güneş saati.
     grid: { x0, y0, cell, nx, ny, mask?: Uint8Array (1 → hesapla) }, prisms, times: [{ alt, az }], step (saat)
     Dönen: Float32Array (her hücre için saat). Her zaman adımında gölge parçaları kovalara (bucket) dağıtılır. */
  /* arazinin kendi ufku (zemin ızgarası için): kaba ızgarada (en çok ≈ 2500 nokta) 36 yönde, 1,5 km'ye dek artan
     adımlarla zemin örneklenir. Dönen: { at(i, j, azDeg) → ufuk açısı (radyan) } */
  function terrainHorizonGrid(grid, gz) {
    const N = grid.nx * grid.ny, f = Math.max(1, Math.ceil(Math.sqrt(N / 2500))), cx = Math.ceil(grid.nx / f), cy = Math.ceil(grid.ny / f), nd = 36;
    const H = new Float32Array(cx * cy * nd);
    for (let J = 0; J < cy; J++) for (let I = 0; I < cx; I++) {
      const x = grid.x0 + (Math.min(grid.nx - 1, I * f + (f >> 1)) + 0.5) * grid.cell, y = grid.y0 + (Math.min(grid.ny - 1, J * f + (f >> 1)) + 0.5) * grid.cell;
      const z = gz([x, y]) + 1.5;
      for (let k = 0; k < nd; k++) {
        const a = k * 2 * Math.PI / nd, dx = Math.sin(a), dy = Math.cos(a);
        let best = 0;
        for (let d = 15; d <= 1500; d *= 1.3) { const ang = Math.atan2(gz([x + dx * d, y + dy * d]) - z, d); if (ang > best) best = ang; }
        H[(J * cx + I) * nd + k] = best;
      }
    }
    return { at: function (i, j, az) { const o = (Math.min(cy - 1, Math.floor(j / f)) * cx + Math.min(cx - 1, Math.floor(i / f))) * nd, t = ((az % 360) + 360) % 360 / 360 * nd, k0 = Math.floor(t) % nd, k1 = (k0 + 1) % nd, u = t - Math.floor(t); return H[o + k0] * (1 - u) + H[o + k1] * u; } };
  }
  function sunHoursGrid(grid, prisms, times, step, gz) {
    const N = grid.nx * grid.ny, out = new Float32Array(N), cell = grid.cell;
    const TH = gz ? terrainHorizonGrid(grid, gz) : null;
    const B = Math.max(8, cell * 8); // kova ölçüsü (m)
    for (const s of times) {
      if (s.alt <= 0.5) continue;
      const pieces = [];
      for (const pr of prisms) for (const p of shadowPieces(pr, s, gz)) pieces.push({ p: p, b: bboxOf(p) });
      // kovalar
      const buckets = new Map();
      for (let k = 0; k < pieces.length; k++) {
        const b = pieces[k].b;
        const i0 = Math.floor((b[0] - grid.x0) / B), i1 = Math.floor((b[2] - grid.x0) / B), j0 = Math.floor((b[1] - grid.y0) / B), j1 = Math.floor((b[3] - grid.y0) / B);
        for (let i = Math.max(-1, i0); i <= Math.min(Math.ceil(grid.nx * cell / B) + 1, i1); i++) for (let j = Math.max(-1, j0); j <= Math.min(Math.ceil(grid.ny * cell / B) + 1, j1); j++) {
          const key = i * 100003 + j;
          let a = buckets.get(key); if (!a) { a = []; buckets.set(key, a); } a.push(k);
        }
      }
      for (let j = 0; j < grid.ny; j++) for (let i = 0; i < grid.nx; i++) {
        const idx = j * grid.nx + i;
        if (grid.mask && !grid.mask[idx]) continue;
        const x = grid.x0 + (i + 0.5) * cell, y = grid.y0 + (j + 0.5) * cell;
        if (TH && s.alt * D2R <= TH.at(i, j, s.az)) continue; // tepenin gölgesinde
        const list = buckets.get(Math.floor((x - grid.x0) / B) * 100003 + Math.floor((y - grid.y0) / B));
        let lit = true;
        if (list) for (const k of list) { const pc = pieces[k], b = pc.b; if (x < b[0] || x > b[2] || y < b[1] || y > b[3]) continue; if (inPoly(x, y, pc.p)) { lit = false; break; } }
        if (lit) out[idx] += step;
      }
    }
    return out;
  }

  /* ---------------- ufuk ve cephe ---------------- */
  /* p noktasından (yükseklik z) az yönündeki ışının engel prizmalarıyla kesişiminden en büyük yükseklik açısı.
     36 ya da 72 yön; prizmanın her kenarıyla 2B ışın kesişimi (en yakın değil, en dik açılı olan alınır). */
  /* gz verilirse z ve prizma tepeleri mutlak kottur (pr.e + pr.z1); arazinin kendisi de ufku kapatır
     (her yönde 400 m'ye dek artan adımlarla zemin örneklenir). */
  function horizon(p, z, prisms, nDir, maxD, skip, gz) {
    const n = nDir || 72, hz = new Float32Array(n), md = maxD || 400;
    for (let k = 0; k < n; k++) {
      const a = k * 2 * Math.PI / n, dx = Math.sin(a), dy = Math.cos(a);
      let best = 0;
      for (const pr of prisms) {
        if (pr === skip) continue;
        const b = pr.bb || (pr.bb = bboxOf(pr.pts));
        // ışın kutuyla kesişmiyorsa atla (kaba)
        const tx0 = dx ? (b[0] - p[0]) / dx : -Infinity, tx1 = dx ? (b[2] - p[0]) / dx : Infinity;
        const ty0 = dy ? (b[1] - p[1]) / dy : -Infinity, ty1 = dy ? (b[3] - p[1]) / dy : Infinity;
        const tmin = Math.max(Math.min(tx0, tx1), Math.min(ty0, ty1)), tmax = Math.min(Math.max(tx0, tx1), Math.max(ty0, ty1));
        if (!dx && (p[0] < b[0] || p[0] > b[2])) continue;
        if (!dy && (p[1] < b[1] || p[1] > b[3])) continue;
        if (tmax < 0.05 || tmin > tmax || tmin > md) continue;
        const rings = [pr.pts].concat(pr.holes || []);
        for (const r of rings) for (let i = 0, m = r.length; i < m; i++) {
          const A = r[i], Bq = r[(i + 1) % m];
          const ex = Bq[0] - A[0], ey = Bq[1] - A[1], den = dx * ey - dy * ex;
          if (Math.abs(den) < 1e-12) continue;
          const t = ((A[0] - p[0]) * ey - (A[1] - p[1]) * ex) / den, u = ((A[0] - p[0]) * dy - (A[1] - p[1]) * dx) / den;
          if (t < 0.05 || t > md || u < 0 || u > 1) continue;
          const ang = Math.atan2((gz && pr.e != null ? pr.e : 0) + pr.z1 - z, t);
          if (ang > best) best = ang;
        }
      }
      if (gz) for (let d = 12; d <= md; d *= 1.35) { const g = gz([p[0] + dx * d, p[1] + dy * d]); const ang = Math.atan2(g - z, d); if (ang > best) best = ang; }
      hz[k] = best;
    }
    return hz;
  }
  function hzAt(hz, azDeg) { const n = hz.length, f = ((azDeg % 360) + 360) % 360 / 360 * n, i = Math.floor(f) % n, j = (i + 1) % n, t = f - Math.floor(f); return hz[i] * (1 - t) + hz[j] * t; }

  /* dikey gök bileşeni (CIE standart kapalı gök, parlaklık ∝ (1 + 2 sin α)). Engelsiz dikey yüzey ≈ %39,6.
     Normalleştirme: engelsiz yatay düzlemin aldığı = %100. */
  let VSC_NORM = 0;
  function vscRaw(hz, nx, ny, nDir) {
    const n = nDir || hz.length, dA = 3 * D2R;
    let s = 0;
    for (let k = 0; k < n; k++) {
      const az = k * 2 * Math.PI / n, dx = Math.sin(az), dy = Math.cos(az), cphi = dx * nx + dy * ny;
      if (cphi <= 0) continue;
      const h0 = hz ? hz[k] : 0;
      for (let a = dA / 2; a < Math.PI / 2; a += dA) {
        if (a < h0) continue;
        const L = (1 + 2 * Math.sin(a)) / 3;
        s += L * Math.cos(a) * cphi * Math.cos(a) * dA; // dikey yüzeye geliş · katı açı (cos α dα dφ)
      }
    }
    return s * (2 * Math.PI / n);
  }
  function vsc(hz, normal) {
    if (!VSC_NORM) { // yatay düzlem, engelsiz: ∫ L sinα cosα dα dφ
      let s = 0; const dA = 3 * D2R, n = 72;
      for (let k = 0; k < n; k++) for (let a = dA / 2; a < Math.PI / 2; a += dA) s += (1 + 2 * Math.sin(a)) / 3 * Math.sin(a) * Math.cos(a) * dA;
      VSC_NORM = s * (2 * Math.PI / n);
    }
    return 100 * vscRaw(hz, normal[0], normal[1], hz.length) / VSC_NORM;
  }

  /* cephe örnekleri: her kenar boyunca ~spacing m, her kat ortasında (en çok maxFloors kat örneklenir) */
  function facadeSamples(b, o) {
    o = o || {};
    const sp = o.spacing || 3, out = [];
    const ring = b.pts, n = ring.length;
    // saat yönü tersine halkada dış normal sağdadır
    let sa = 0; for (let i = 0; i < n; i++) { const q = ring[i], r = ring[(i + 1) % n]; sa += q[0] * r[1] - r[0] * q[1]; }
    const ccw = sa > 0;
    const floors = Math.max(1, b.floors || 1), gh = b.gh || 4.5, fh = b.fh || 3.1;
    const fstep = Math.max(1, Math.ceil(floors / (o.maxFloors || 12)));
    for (let i = 0; i < n; i++) {
      const A = ring[i], B = ring[(i + 1) % n], L = Math.hypot(B[0] - A[0], B[1] - A[1]);
      if (L < 1) continue;
      let nx = (B[1] - A[1]) / L, ny = -(B[0] - A[0]) / L;
      if (!ccw) { nx = -nx; ny = -ny; }
      const m = Math.max(1, Math.round(L / sp));
      for (let s = 0; s < m; s++) {
        const t = (s + 0.5) / m, x = A[0] + (B[0] - A[0]) * t + nx * 0.3, y = A[1] + (B[1] - A[1]) * t + ny * 0.3;
        for (let f = 0; f < floors; f += fstep) {
          const z = f === 0 ? gh * 0.5 : gh + (f - 1) * fh + fh * 0.5;
          out.push({ x: x, y: y, z: z, nx: nx, ny: ny, edge: i, t0: s / m, t1: (s + 1) / m, f: f, f1: Math.min(floors, f + fstep) });
        }
      }
    }
    return out;
  }
  function facadeSunHours(hz, nrm, times, step) {
    let h = 0;
    for (const s of times) {
      if (s.alt <= 0.5) continue;
      const d = dir(s);
      if (d[0] * nrm[0] + d[1] * nrm[1] <= 0.02) continue; // güneş cephenin arkasında
      if (s.alt * D2R > hzAt(hz, s.az)) h += step;
    }
    return h;
  }
  /* zaman dizisi: tarih, saat aralığı, adım (saat) */
  function times(lat, lon, date, h0, h1, step, tz) {
    const out = [];
    for (let h = h0 + step / 2; h < h1; h += step) out.push(Object.assign({ h: h }, pos(lat, lon, utc(date, h, tz))));
    return out;
  }

  App.kentSun = { pos: pos, dir: dir, utc: utc, guessTz: guessTz, dayRange: dayRange, PRESETS: PRESETS, shadowPieces: shadowPieces, sunHoursGrid: sunHoursGrid, horizon: horizon, hzAt: hzAt, vsc: vsc, facadeSamples: facadeSamples, facadeSunHours: facadeSunHours, times: times };
})();
