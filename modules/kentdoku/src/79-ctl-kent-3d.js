/* ==========================================================================
   79-ctl-kent-3d.js — 3B görünümde çizim ve düzenleme
   --------------------------------------------------------------------------
   • Zemin: harita karoları (view3d.setGeo), sınırsız kipte mevcut doku parça parça (addChunk / dropChunk).
   • Çizim: 2B'deki araçların hepsi 3B'de de çalışır; imlecin zemin noktası kullanılır (aynı taslak: rt.ed.draft).
     Sol tık köşe ekler, çift tıklama / Enter bitirir, ilk köşeye tıklamak kapatır, Esc vazgeçer.
   • Seç: nesneye tıkla (Shift ekler) ve sürükleyerek zeminde taşı. Boşlukta sol sürükleme kamerayı döndürür,
     sağ tuş kaydırır, tekerlek yakınlaştırır. Mevcut binaya tıklayınca tasarıma alma / yıkma paneli açılır.
   • Tutamaçlar (tek seçili nesne): köşe, kenar (paralel öteleme), döndürme, bina ve ağaç yüksekliği (koni:
     yukarı-aşağı sürükle → kat), yol genişliği, ağaç aralığı. Sürüklerken ölçü etiketi; bırakınca tek geri-al adımı.
   Geometri işlemleri 2B ile ortaktır (kent.dsnHandles).
   ========================================================================== */
(function () {
  const App = window.App;
  const ctl = App.ctl;
  const kent = App.kent;
  const rt = kent.rt;
  const D = App.kentDsn, G = D.G, KD = App.kentDesign;

  const st = () => App.store.get();
  const K = () => kent.of(st());
  const objs = () => KD.cur(KD.of(st().project)).objs;
  const nf = (v, d) => Number(v).toLocaleString('tr-TR', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 });
  const V = () => (rt.v3 && rt.v3.ready && rt.v3.ready() ? rt.v3 : null);
  const off = () => (kent.dsnOff ? kent.dsnOff() : [0, 0]);
  const toD = (g) => { const o = off(); return [g[0] - o[0], g[1] - o[1]]; };      // bağlam → tasarım
  const toC = (p) => { const o = off(); return [p[0] + o[0], p[1] + o[1]]; };      // tasarım → bağlam

  let ed = null, label = null, bound = false;

  /* ---------------- sahne eşitleme ---------------- */
  // ensure3d'den sonra ve her değişiklikte çağrılır (87-ctl-kent.js → kent.dsn3d)
  kent.dsn3dSync = function (v) {
    if (!v || !v.setGeo) return;
    const k = K(), d = rt.data, o = d ? d.meta : (KD.of(st().project).origin || { lat: k.lat, lon: k.lon });
    const gk = o.lat + ',' + o.lon + ',' + (k.base3 || 'sokak');
    if (rt.geo3Key !== gk) { rt.geo3Key = gk; v.setGeo({ lat: o.lat, lon: o.lon, base: k.base3 || 'sokak' }); }
    // arazi: açılınca / kapanınca / başlangıç ya da abartma değişince sahne kotlarla yeniden kurulur
    const tk = (k.terrain ? 'on' + (k.exag || 1) : 'off') + '|' + gk;
    if (v.setTerrain && rt.ter3Key !== tk) {
      rt.ter3Key = tk;
      const mt = d && !d.meta.stream ? d.meta : null, box = mt ? [-mt.w / 2 - 50, -mt.h / 2 - 50, mt.w / 2 + 50, mt.h / 2 + 50] : null;
      v.setTerrain({ on: !!k.terrain, exag: k.exag || 1 }, function () {
        const go = function () { rt.dirty3d = true; rt.dsn3dKey = null; if (K().view === 'model') ctl.kentEnsure3d(); };
        if (box && k.terrain && v.ensureTerrain) v.ensureTerrain(box[0], box[1], box[2], box[3]).then(go, go); else go();
      });
    }
    // sınırsız kip: yüklenen parçalar sahneye eklenir, atılanlar çıkarılır
    if (d && d.meta.stream && v.addChunk) {
      const have = new Set(v.chunkKeys()), want = kent.streamChunks(), sk = kent.dsnSkip ? kent.dsnSkip() : null;
      want.forEach((c) => { if (!have.has(c.key)) v.addChunk(c.key, c.data, k.style, sk ? sk.fn : null); have.delete(c.key); });
      have.forEach((key) => v.dropChunk(key));
    }
    handles();
    if (!bound) bind(v);
  };
  (kent.streamListeners = kent.streamListeners || []).push(function (ev, c) {
    const v = V();
    if (!v || K().view !== 'model' || !rt.data || !rt.data.meta.stream) return;
    if (ev === 'add') { const sk = kent.dsnSkip ? kent.dsnSkip() : null; v.addChunk(c.key, c.data, K().style, sk ? sk.fn : null); }
    if (ev === 'drop') v.dropChunk(c.key);
  });
  function wantStream(v) {
    if (kent.isBounded() || !v.viewInfo) return;
    const vi = v.viewInfo(); if (!vi) return;
    const c = toD([vi.x, vi.y]), r = Math.min(1500, vi.r * 0.8);
    ctl.kentStreamWant(c[0] - r, c[1] - r, c[0] + r, c[1] + r);
  }
  ctl.kent3dBase = function () { const v = V(); if (v) { rt.geo3Key = null; kent.dsn3dSync(v); } };
  ctl.kent3dFit = function () {
    const v = V(); if (!v) return;
    const sel = K().sel, list = objs().filter((o) => !o.hide && o.pts && o.pts.length && (!sel.length || sel.indexOf(o.id) >= 0));
    if (!list.length) return;
    const b = G.bbox(list.flatMap((o) => o.pts)), c = toC([(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2]);
    v.lookAt(c[0], c[1], Math.max(140, Math.max(b.x1 - b.x0, b.y1 - b.y0) * 2.6));
  };

  /* ---------------- tutamaçlar ---------------- */
  let hlist = [];
  function handles() {
    const v = V(); if (!v || !v.setHandles) return;
    const k = K();
    hlist = [];
    if (k.view === 'model' && k.dtool === 'select' && k.sel.length === 1) {
      const live = kent.dsnApi.liveObjs(), o = live.find((x) => x.id === k.sel[0]);
      if (o && !o.lock) {
        const vi = v.viewInfo(), mpp = vi ? vi.d / 900 : 0.2;
        hlist = kent.dsnHandles.handlesOf(o, mpp * 1.6, '3d').filter((h) => h.kind !== 'fUp' && h.kind !== 'fDn');
        if (o.t === 'bld' || o.t === 'tree' || o.t === 'treeline') {
          const c = o.t === 'bld' ? G.centroid(o.pts) : o.pts[0], H = o.t === 'bld' ? D.heightOf(o) : (o.h || 8);
          hlist.push({ kind: 'height', p: c, z: H + Math.max(2, mpp * 14) });
        }
      }
    }
    v.setHandles(hlist.map((h, i) => { const q = toC(h.p); return { key: String(i), pos: [q[0], q[1], h.z != null ? h.z : 0.6], kind: h.kind }; }));
  }
  App.store && setTimeout(function () { App.store.subscribe(function () { if (K().view === 'model' && !ed) { clearTimeout(handles.t); handles.t = setTimeout(handles, 30); } }); }, 0);

  /* ---------------- etiket ---------------- */
  function showLabel(text, at) {
    const v = V(); if (!v || !rt.modelEl) return;
    if (!label) { label = document.createElement('div'); label.className = 'k3-lab'; }
    if (label.parentNode !== rt.modelEl) rt.modelEl.appendChild(label);
    if (!text) { label.hidden = true; return; }
    const q = v.project(at[0], at[1], at[2] || 0);
    label.hidden = false; label.textContent = text;
    label.style.transform = 'translate(' + Math.round(q[0]) + 'px,' + Math.round(q[1] - 28) + 'px)';
  }

  /* ---------------- çizim taslağı ---------------- */
  ctl.kent3dDraft = function (cursor) {
    const v = V(); if (!v) return;
    const dr = rt.ed.draft;
    if (!dr) { v.setDraft(null); showLabel(null); return; }
    const pts = dr.pts.concat(cursor ? [cursor] : []);
    const T = kent.DTOOLS[dr.t];
    v.setDraft(pts.map(toC), T && T.kind === 'poly' && pts.length > 2);
    if (cursor && dr.pts.length) {
      const a = dr.pts[dr.pts.length - 1], cc = toC([(a[0] + cursor[0]) / 2, (a[1] + cursor[1]) / 2]);
      showLabel(nf(Math.hypot(cursor[0] - a[0], cursor[1] - a[1]), 1) + ' m' + (T.kind === 'poly' && pts.length > 2 ? ' · ' + nf(G.area(pts)) + ' m²' : ''), [cc[0], cc[1], 1]);
    } else showLabel(null);
  };
  function snap3(p, e, v) {
    if (!K().snap || (e && e.altKey)) return p;
    const s = D.snap(p, kent.dsnApi.snapCands(), Math.max(0.5, v.viewInfo().d / 110));
    return s ? s.q.slice() : p;
  }

  /* ---------------- işaretçi ---------------- */
  function stop(e) { e.stopPropagation(); e.preventDefault(); }
  function bind(v) {
    const el = rt.modelEl;
    if (!el || bound) return;
    bound = true;
    v.onView(function () { clearTimeout(bind.t); bind.t = setTimeout(function () { wantStream(v); handles(); }, 200); });
    // yakalama aşamasında: OrbitControls'tan önce karar verilir
    el.addEventListener('pointerdown', down, true);
    el.addEventListener('pointermove', move, true);
    el.addEventListener('pointerup', up, true);
    el.addEventListener('pointercancel', up, true);
    el.addEventListener('dblclick', function (e) { if (rt.ed.draft && K().view === 'model') { stop(e); kent.dsnApi.finish(); ctl.kent3dDraft(); } }, true);
    wantStream(v);
  }
  function down(e) {
    const v = V(); if (!v || K().view !== 'model' || e.button !== 0) return;
    const k = K(), T = kent.DTOOLS[k.dtool];
    const g = v.groundAt(e.clientX, e.clientY); if (!g) return;
    const p = toD(g);
    if (T) {
      stop(e);
      // hazır bina biçimi: tıkla → varsayılan ölçü, sürükle → kutuya sığdır (Shift oranı korur)
      if (k.dtool === 'bld' && k.bshape && k.bshape !== 'serbest' && !rt.ed.draft) {
        v.setControlsEnabled(false);
        ed = { kind: 'shape', a: snap3(p, e, v), sx: e.clientX, sy: e.clientY, id: e.pointerId, moved: false };
        try { rt.modelEl.setPointerCapture(e.pointerId); } catch (err) { /* yok */ }
        return;
      }
      if (T.kind === 'point') { kent.dsnApi.add(kent.dsnApi.make(k.dtool, [snap3(p, e, v)])); return; }
      const q = snap3(p, e, v), dr = rt.ed.draft;
      if (!dr) rt.ed.draft = { t: k.dtool, pts: [q] };
      else {
        const f = dr.pts[0], tol = v.viewInfo().d / 80;
        if (T.kind === 'poly' && dr.pts.length >= 3 && Math.hypot(f[0] - q[0], f[1] - q[1]) <= tol) { kent.dsnApi.finish(); ctl.kent3dDraft(); return; }
        dr.pts.push(q);
      }
      ctl.kent3dDraft(q); kent.dsnApi.schedule();
      return;
    }
    if (k.dtool === 'pan') return;
    // tutamaç
    const hk = v.pickHandle(e.clientX, e.clientY);
    if (hk != null && hlist[+hk]) {
      stop(e);
      const h = hlist[+hk], o = objs().find((x) => x.id === k.sel[0]);
      if (!o) return;
      v.setControlsEnabled(false);
      ed = { kind: 'h', h: h, o0: JSON.parse(JSON.stringify(o)), p0: h.kind === 'height' ? h.p : p, id: e.pointerId, sx: e.clientX, sy: e.clientY, moved: false };
      try { rt.modelEl.setPointerCapture(e.pointerId); } catch (err) { /* yok */ }
      return;
    }
    // tasarım nesnesi
    const pk = v.pickDesign(e.clientX, e.clientY);
    if (pk) {
      stop(e);
      let ids = k.sel.slice();
      if (e.shiftKey) ids = ids.indexOf(pk.id) >= 0 ? ids.filter((x) => x !== pk.id) : ids.concat([pk.id]);
      else if (ids.indexOf(pk.id) < 0) ids = [pk.id];
      ctl.kentSel(ids);
      if (k.tab !== 'tasarim') ctl.kentSet({ tab: 'tasarim' });
      const mov = objs().filter((x) => ids.indexOf(x.id) >= 0 && !x.lock);
      if (mov.length && ids.indexOf(pk.id) >= 0) {
        v.setControlsEnabled(false);
        ed = { kind: 'move', o0: mov.map((x) => JSON.parse(JSON.stringify(x))), p0: p, id: e.pointerId, sx: e.clientX, sy: e.clientY, moved: false };
        try { rt.modelEl.setPointerCapture(e.pointerId); } catch (err) { /* yok */ }
      }
      return;
    }
    // boşluk / mevcut bina: tık mı sürükleme mi (sürükleme kamerayı döndürür)
    ed = { kind: 'click', p: p, sx: e.clientX, sy: e.clientY, shift: e.shiftKey };
  }
  let raf3 = 0, pendE = null;
  function move(e) {
    const v = V(); if (!v || K().view !== 'model') return;
    if (ed && ed.kind !== 'click') stop(e);
    pendE = { clientX: e.clientX, clientY: e.clientY, shiftKey: e.shiftKey, altKey: e.altKey, ctrlKey: e.ctrlKey, preventDefault: function () {}, stopPropagation: function () {}, stopImmediatePropagation: function () {} };
    if (!raf3) raf3 = requestAnimationFrame(function () { raf3 = 0; const pe = pendE; pendE = null; if (pe) moveNow(pe); });
  }
  function flushMove() { if (raf3) { cancelAnimationFrame(raf3); raf3 = 0; const pe = pendE; pendE = null; if (pe) moveNow(pe); } }
  function moveNow(e) {
    const v = V(); if (!v || K().view !== 'model') return;
    if (rt.ed.draft && !ed) { const g = v.groundAt(e.clientX, e.clientY); if (g) ctl.kent3dDraft(snap3(toD(g), e, v)); return; }
    if (!ed) return;
    if (ed.kind === 'click') return;
    stop(e);
    if (!ed.moved && Math.hypot(e.clientX - ed.sx, e.clientY - ed.sy) < 3) return;
    ed.moved = true;
    const g = v.groundAt(e.clientX, e.clientY); if (!g) return;
    const p = toD(g), live = {};
    if (ed.kind === 'shape') {
      const a = ed.a; let w = Math.abs(p[0] - a[0]), hh = Math.abs(p[1] - a[1]);
      if (e.shiftKey) { const m = Math.max(w, hh); w = m; hh = m; }
      const c = [a[0] + Math.sign(p[0] - a[0] || 1) * w / 2, a[1] + Math.sign(p[1] - a[1] || 1) * hh / 2];
      ed.sh = D.shapeAt(K().bshape, c, Math.max(3, w), Math.max(3, hh), 0);
      if (ed.sh) { v.setDraft(ed.sh.pts.map(toC), true); showLabel(nf(Math.max(3, w), 1) + ' × ' + nf(Math.max(3, hh), 1) + ' m', toC(c).concat([2])); }
      return;
    }
    if (ed.kind === 'move') {
      const dx = p[0] - ed.p0[0], dy = p[1] - ed.p0[1];
      ed.o0.forEach((o) => { live[o.id] = kent.dsnHandles.applyHandle(o, { kind: 'move' }, [0, 0], [dx, dy]); });
      const c = toC(G.centroid(live[ed.o0[0].id].pts.length > 2 ? live[ed.o0[0].id].pts : [live[ed.o0[0].id].pts[0], live[ed.o0[0].id].pts[0], live[ed.o0[0].id].pts[0]]));
      showLabel('Δ ' + nf(Math.hypot(dx, dy), 1) + ' m', [c[0], c[1], 2]);
    } else {
      let q = p;
      if (ed.h.kind === 'height') {
        // göreli: imlecin ilk yüksekliğinden farkı kadar değişir; Shift ile dört kat ince
        const H = v.heightAt(e.clientX, e.clientY, toC(ed.h.p)); if (H == null) return;
        if (ed.H0 == null) { ed.H0 = H; ed.B0 = ed.o0.t === 'bld' ? D.heightOf(ed.o0) - (ed.o0.roof && ed.o0.roof !== 'flat' ? D.heightOf(ed.o0) - ((ed.o0.gh || 4.5) + (Math.max(1, ed.o0.floors) - 1) * (ed.o0.fh || 3.1)) : 0) : (ed.o0.h || 8); }
        q = [ed.h.p[0], ed.h.p[1], Math.max(1, ed.B0 + (H - ed.H0) * (e.shiftKey ? 0.25 : 1))];
      }
      else if (ed.h.kind === 'vtx') q = snap3(p, e, v);
      const o = kent.dsnHandles.applyHandle(ed.o0, ed.h, ed.p0, q, e);
      live[o.id] = o;
      const hn = kent.dsnHandles.hint(o, ed.h), at = toC(hn.p);
      showLabel(hn.t, [at[0], at[1], ed.h.kind === 'height' ? (o.t === 'bld' ? D.heightOf(o) : o.h) + 2 : 2]);
    }
    rt.ed.live = live;
    kent.dsn3d(v, true);
    handles();
    kent.dsnApi.schedule();
  }
  function up(e) {
    flushMove();
    const v = V(); if (!v || !ed) return;
    const E = ed; ed = null;
    v.setControlsEnabled(true);
    try { rt.modelEl.releasePointerCapture(e.pointerId); } catch (err) { /* yok */ }
    if (E.kind === 'shape') {
      stop(e); v.setDraft(null); showLabel(null);
      const sh = E.moved && E.sh ? E.sh : D.shapeAt(K().bshape, E.a, 0, 0, 0);
      if (sh && G.area(sh.pts) > 4) { const o = kent.dsnApi.make('bld', sh.pts); if (sh.holes) o.holes = sh.holes; o.shape = K().bshape; kent.dsnApi.add(o); }
      return;
    }
    if (E.kind === 'click') {
      if (Math.hypot(e.clientX - E.sx, e.clientY - E.sy) > 4) return; // kamera döndürüldü
      const ci = kent.dsnApi.hitCtx(E.p);
      if (ci >= 0) { ctl.kentSel(['ctx:' + ci]); ctl.kentSet({ tab: 'tasarim' }); }
      else if (!E.shift && K().sel.length) ctl.kentSel([]);
      return;
    }
    stop(e);
    const live = rt.ed.live; rt.ed.live = null; showLabel(null);
    if (!E.moved || !live) { kent.dsn3d(v, true); return; }
    const ids = Object.keys(live);
    kent.dsnApi.kd({ op: 'upd', ids: ids, patch: (x) => { const L = live[x.id], q = { pts: L.pts, holes: L.holes }; ['w', 'h', 'rot', 'width', 'spacing', 'floors'].forEach((k2) => { if (L[k2] !== undefined && L[k2] !== x[k2]) q[k2] = L[k2]; }); return q; } });
    // üretim zonu taşındıysa binaları da taşınır; biçimi değiştiyse aynı düzenle yeniden üretilir
    const z = E.kind === 'move' ? E.o0.filter((o) => o.t === 'zone') : (E.o0.t === 'zone' ? [E.o0] : []);
    z.forEach((zo) => {
      const gen = objs().filter((o) => o.zone === zo.id && ids.indexOf(o.id) < 0);
      if (!gen.length) return;
      if (E.kind === 'move') { const dx = live[zo.id].pts[0][0] - zo.pts[0][0], dy = live[zo.id].pts[0][1] - zo.pts[0][1]; kent.dsnApi.kd({ op: 'upd', ids: gen.map((o) => o.id), patch: (x) => ({ pts: G.move(x.pts, dx, dy), holes: x.holes ? x.holes.map((hh) => G.move(hh, dx, dy)) : undefined }) }); }
      else ctl.kentGen(zo.id, true);
    });
  }
})();
