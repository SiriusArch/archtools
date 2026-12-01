/* ==========================================================================
   39-state-kent-dsn.js — Kent Dokusu tasarım katmanının proje verisi (project.kent)
   --------------------------------------------------------------------------
   project.kent = {
     v: 1,
     origin: { lat, lon } | null,     // yerel metre düzleminin başlangıcı (ilk paftanın merkezi)
     scen: [{ id, name, fav, objs: [...] }],   // senaryolar (tasarım seçenekleri)
     cur: id,                         // açık senaryo
     targets: { far, scr, floors, units, parkRatio, green, eff, mix: { '1+1': % … } },
     hideCtx: false,                  // proje sınırı içindeki mevcut (bağlam) binaları gizle
     funcs: [{ id, label, color }],   // kullanıcının tanımladığı bina işlevleri (hazır işlevlere ek)
     fiz: { a: App.cost varsayımları, meta: { name, by, org, no } }  // fizibilite (90-ctl-kent-fiz.js)
   }
   Nesne türleri (t): site · zone · bld · park · road · parking · tree · treeline · stat · ref · noise
   Ortak alanlar: id, t, name, pts ([[x, y], …] metre), lock, hide. Türlere özgü alanlar 85-ui-kent-dsn.js'te.
   Her değişiklik tek eylemle (KD) geri al geçmişine yazılır; sürükleme sırasında ara durum çalışma zamanındadır.
   Referans görsellerin verisi IndexedDB'de (kent-ref) durur; JSON dışa aktarımına gömülür, otomatik kayda girmez.
   ========================================================================== */
(function () {
  const App = window.App;
  const S = App.state;
  const D = App.kentDsn;

  let n = 0;
  const uid = (p) => (p || 'o') + Date.now().toString(36).slice(-5) + (n++).toString(36) + Math.random().toString(36).slice(2, 5);

  function defaults() {
    const s = { id: uid('s'), name: 'Senaryo 1', fav: false, objs: [] };
    return { v: 1, origin: null, scen: [s], cur: s.id, targets: D.targetsDefault(), hideCtx: false, funcs: [] };
  }
  function cur(k) { return (k.scen.find((s) => s.id === k.cur) || k.scen[0]); }

  const KD = (App.kentDesign = { defaults: defaults, cur: cur, uid: uid });
  let DEF = null;
  KD.of = function (project) { return project.kent || DEF || (DEF = defaults()); };

  /* ---------------- reducer eklentisi ---------------- */
  // live: kaydırıcı sürüklenirken ara durumlar geçmişe yazılmaz (sürükleme başında tek SNAPSHOT alınır)
  let LIVE = false;
  function withK(state, k) {
    const P = Object.assign({}, state.project, { kent: k });
    return LIVE ? Object.assign({}, state, { project: P }) : S.withHistory(state, P);
  }
  function mapCur(k, fn) { return Object.assign({}, k, { scen: k.scen.map((s) => (s.id === k.cur ? Object.assign({}, s, { objs: fn(s.objs) }) : s)) }); }

  S.hooks.push(function (next, a) {
    if (a.type !== 'KD') return;
    const P = next.project, k = KD.of(P);
    LIVE = !!a.live;
    switch (a.op) {
      case 'origin': return withK(next, Object.assign({}, k, { origin: a.origin }));
      case 'set': return withK(next, mapCur(k, () => a.objs)); // açık senaryonun nesneleri (tamamı)
      case 'add': return withK(next, mapCur(k, (o) => o.concat(a.objs)));
      case 'upd': return withK(next, mapCur(k, (o) => o.map((x) => (a.ids.indexOf(x.id) >= 0 ? Object.assign({}, x, typeof a.patch === 'function' ? a.patch(x) : a.patch) : x))));
      // silinen üretim zonunun ürettiği binalar da gider
      case 'del': return withK(next, mapCur(k, (o) => o.filter((x) => a.ids.indexOf(x.id) < 0 && !(x.zone && a.ids.indexOf(x.zone) >= 0))));
      case 'targets': return withK(next, Object.assign({}, k, { targets: Object.assign({}, k.targets, a.patch) }));
      case 'hideCtx': return withK(next, Object.assign({}, k, { hideCtx: !!a.on }));
      case 'funcs': return withK(next, Object.assign({}, k, { funcs: cleanFuncs(a.funcs) }));
      case 'fiz': return withK(next, Object.assign({}, k, { fiz: cleanFiz(a.fiz) }));
      case 'scenNew': {
        const s = { id: uid('s'), name: a.name || 'Senaryo ' + (k.scen.length + 1), fav: false, objs: a.copy ? JSON.parse(JSON.stringify(cur(k).objs)) : (a.keepSite ? cur(k).objs.filter((o) => o.t === 'site' || o.t === 'ref' || o.t === 'stat').map((o) => JSON.parse(JSON.stringify(o))) : []) };
        return withK(next, Object.assign({}, k, { scen: k.scen.concat([s]), cur: s.id }));
      }
      case 'scenCur': return k.scen.some((s) => s.id === a.id) ? withK(next, Object.assign({}, k, { cur: a.id })) : next;
      case 'scenRen': return withK(next, Object.assign({}, k, { scen: k.scen.map((s) => (s.id === a.id ? Object.assign({}, s, { name: String(a.name || '').slice(0, 60) || s.name }) : s)) }));
      case 'scenFav': return withK(next, Object.assign({}, k, { scen: k.scen.map((s) => (s.id === a.id ? Object.assign({}, s, { fav: !s.fav }) : s)) }));
      case 'scenDel': {
        if (k.scen.length <= 1) return withK(next, mapCur(k, () => []));
        const rest = k.scen.filter((s) => a.ids.indexOf(s.id) < 0);
        if (!rest.length) return next;
        return withK(next, Object.assign({}, k, { scen: rest, cur: rest.some((s) => s.id === k.cur) ? k.cur : rest[0].id }));
      }
      case 'load': return withK(next, a.kent);
      default: return next;
    }
  });

  /* ---------------- JSON uzantısı: extensions.kentDesign ---------------- */
  KD.toExt = function (project) {
    const k = project.kent;
    if (!k || !k.scen.some((s) => s.objs.length)) return {};
    const out = { version: 1, origin: k.origin, current: k.cur, targets: k.targets, hideContext: !!k.hideCtx, functions: k.funcs || [], feasibility: k.fiz || null, scenarios: k.scen.map((s) => ({ id: s.id, name: s.name, favourite: !!s.fav, objects: s.objs })) };
    if (!App.autosaving) {
      out.images = {};
      k.scen.forEach((s) => s.objs.forEach((o) => { if (o.t === 'ref' && o.img && KD.imgs[o.img]) out.images[o.img] = KD.imgs[o.img]; }));
    }
    return { kentDesign: out };
  };
  App.extProviders.push(KD.toExt);

  const num = (v, d) => (v === null || v === undefined || v === '' || !isFinite(Number(v)) ? d : Number(v));
  function cleanPts(p) { return Array.isArray(p) ? p.filter((q) => Array.isArray(q) && q.length >= 2 && isFinite(q[0]) && isFinite(q[1])).map((q) => [Number(q[0]), Number(q[1])]).slice(0, 2000) : []; }
  const TYPES = ['site', 'zone', 'bld', 'park', 'road', 'parking', 'tree', 'treeline', 'stat', 'demo', 'ref', 'noise'];
  const HEX = /^#[0-9a-fA-F]{6}$/;
  function cleanFuncs(list) {
    if (!Array.isArray(list)) return [];
    const seen = new Set(D.FUNCS.map((f) => f.id));
    return list.filter((f) => f && typeof f.id === 'string' && /^u_[a-z0-9]{1,20}$/.test(f.id) && !seen.has(f.id) && (seen.add(f.id), true))
      .slice(0, 40).map((f) => ({ id: f.id, label: String(f.label || 'İşlev').slice(0, 40), color: HEX.test(f.color) ? f.color : '#C9B79C' }));
  }
  KD.cleanFuncs = cleanFuncs;
  // fizibilite varsayımları (App.cost.clamp ile süzülür) ve rapor künyesi
  function cleanFiz(f) {
    if (!f || typeof f !== 'object' || !App.cost) return undefined;
    const m = f.meta && typeof f.meta === 'object' ? f.meta : {}, s = (v) => String(v == null ? '' : v).slice(0, 80);
    return { a: App.cost.clamp(f.a), meta: { name: s(m.name), by: s(m.by), org: s(m.org), no: s(m.no) } };
  }
  function cleanObj(o) {
    if (!o || TYPES.indexOf(o.t) < 0) return null;
    const x = JSON.parse(JSON.stringify(o));
    x.id = String(x.id || uid()).slice(0, 40);
    x.pts = cleanPts(x.pts);
    if (x.holes) x.holes = Array.isArray(x.holes) ? x.holes.map(cleanPts).filter((h) => h.length >= 3) : undefined;
    if (x.t === 'bld') { x.floors = Math.max(1, Math.min(120, Math.round(num(x.floors, 4)))); x.fh = num(x.fh, 3.1); x.gh = num(x.gh, 4.5); if (x.color != null && !HEX.test(x.color)) delete x.color; if (x.func != null) x.func = String(x.func).slice(0, 24); }
    if (x.t === 'tree' && x.pts.length < 1) return null;
    if ((x.t === 'road' || x.t === 'treeline' || x.t === 'noise') && x.pts.length < 2) return null;
    if (['site', 'zone', 'bld', 'park', 'parking', 'stat', 'demo'].indexOf(x.t) >= 0 && x.pts.length < 3) return null;
    if (x.name != null) x.name = String(x.name).slice(0, 80);
    return x;
  }
  App.extImporters = App.extImporters || [];
  App.extImporters.push(function (ext) {
    const x = ext && ext.kentDesign;
    if (!x || !Array.isArray(x.scenarios)) return {};
    if (x.images && typeof x.images === 'object') Object.keys(x.images).forEach((id) => { const v = x.images[id]; if (v && typeof v.src === 'string' && /^data:image\/(png|jpe?g|webp);/.test(v.src)) KD.putImg(id, v); });
    const scen = x.scenarios.slice(0, 40).map((s, i) => ({ id: String(s.id || uid('s')).slice(0, 40), name: String(s.name || 'Senaryo ' + (i + 1)).slice(0, 60), fav: !!s.favourite, objs: (Array.isArray(s.objects) ? s.objects : []).map(cleanObj).filter(Boolean) }));
    if (!scen.length) return {};
    const tg = Object.assign(D.targetsDefault(), x.targets && typeof x.targets === 'object' ? x.targets : {});
    const o = x.origin && isFinite(x.origin.lat) && isFinite(x.origin.lon) ? { lat: Number(x.origin.lat), lon: Number(x.origin.lon) } : null;
    return { kent: { v: 1, origin: o, scen: scen, cur: scen.some((s) => s.id === x.current) ? x.current : scen[0].id, targets: tg, hideCtx: !!x.hideContext, funcs: cleanFuncs(x.functions), fiz: cleanFiz(x.feasibility) } };
  });

  /* ---------------- referans görsel deposu (IndexedDB) ---------------- */
  KD.imgs = {}; // id → { name, w, h, src }
  let dbp = null;
  function db() {
    if (!dbp) dbp = new Promise(function (res, rej) {
      try {
        // 1: referans görseller · 2: render galerisi
        const r = window.indexedDB.open('archtools-kent', 2);
        r.onupgradeneeded = function () { const d = r.result; if (!d.objectStoreNames.contains('ref')) d.createObjectStore('ref'); if (!d.objectStoreNames.contains('render')) d.createObjectStore('render'); };
        r.onsuccess = function () { res(r.result); };
        r.onerror = function () { rej(r.error); };
      } catch (e) { rej(e); }
    });
    return dbp;
  }
  KD.putImg = function (id, v) {
    KD.imgs[id] = v;
    return db().then(function (d) { return new Promise(function (res) { const t = d.transaction('ref', 'readwrite'); t.objectStore('ref').put(v, id); t.oncomplete = res; t.onerror = res; }); }).catch(function () { /* depolama yoksa bellekte kalır */ });
  };
  KD.db = db;
  // açılışta projedeki referans görselleri yükle
  KD.loadImgs = function (project) {
    const k = project && project.kent;
    if (!k) return Promise.resolve();
    const ids = [];
    k.scen.forEach((s) => s.objs.forEach((o) => { if (o.t === 'ref' && o.img && !KD.imgs[o.img]) ids.push(o.img); }));
    if (!ids.length) return Promise.resolve();
    return db().then(function (d) {
      return Promise.all(ids.map((id) => new Promise(function (res) {
        const r = d.transaction('ref').objectStore('ref').get(id);
        r.onsuccess = function () { if (r.result) KD.imgs[id] = r.result; res(); };
        r.onerror = function () { res(); };
      })));
    }).catch(function () {});
  };
})();
