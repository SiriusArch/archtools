/* ==========================================================================
   84-ctl-kent-ai.js — Kent Dokusu planlama asistanı (tarayıcı tarafı)
   --------------------------------------------------------------------------
   Döngü: kullanıcı mesajı → /api/kent-ai (tek model turu) → yanıttaki tool_use blokları burada çalışır →
   tool_result'lar eklenip yeniden çağrılır; model araç istemeyince tur biter.
   • Konuşma (rt.ai.msgs) yalnızca sona eklenerek büyür; asistan blokları (düşünme ve yedek model blokları dahil)
     sunucudan geldiği gibi geri gönderilir.
   • Okuma araçları (get_project, get_context, get_stats, run_simulation, set_view) kendiliğinden çalışır.
     Değiştiren araçlar (add / update / delete / generate / targets / scenario) "Onay iste" kipinde kullanıcıya
     sorulur; reddedilirse modele "reddedildi" sonucu döner. Her değişiklik tek geri-al adımıdır (Ctrl+Z).
   • Kullanıcı verisi (nesne adları vb.) modele araç sonucu olarak gider; şema dışı alanlar ve aralık dışı
     değerler burada süzülür.
   ========================================================================== */
(function () {
  const App = window.App;
  const ctl = App.ctl;
  const kent = App.kent;
  const rt = kent.rt;
  const D = App.kentDsn, G = D.G, KD = App.kentDesign;

  const st = () => App.store.get();
  const K = () => kent.of(st());
  const P = () => KD.of(st().project);
  const scen = () => KD.cur(P());
  const objs = () => scen().objs;
  const setK = (p) => ctl.kentSet(p);
  const kd = (a) => ctl.dispatch(Object.assign({ type: 'KD' }, a));
  const r1 = (v) => Math.round(v * 10) / 10;
  const nf = (v, d) => Number(v || 0).toLocaleString('tr-TR', { maximumFractionDigits: d || 0, minimumFractionDigits: d || 0 });

  const AI = (rt.ai = { msgs: [], items: [], busy: false, ctrl: null, wait: null, seq: 0 });
  const bump = () => { const a = K().ai || {}; setK({ ai: Object.assign({}, a, { rev: (a.rev || 0) + 1 }) }); };
  const item = (o) => { AI.items.push(Object.assign({ id: ++AI.seq }, o)); bump(); return AI.items[AI.items.length - 1]; };

  /* ---------------- sunucu ---------------- */
  const ERR = {
    ai_unconfigured: 'Asistan bu sitede henüz yapılandırılmamış (sunucuda Claude API anahtarı yok).',
    store_unavailable: 'Asistan için ziyaretçi profili gerekiyor; bu sunucuda profil deposu kapalı.',
    auth: 'Asistanı kullanmak için ziyaretçi profili gerekiyor. Sayfayı yenileyip profil formunu doldurun.',
    rate: 'Kullanım sınırına ulaşıldı. Biraz sonra yeniden deneyin.',
    upstream_rate: 'Model şu an yoğun. Biraz sonra yeniden deneyin.',
    size: 'Konuşma çok uzadı. Konuşmayı temizleyip yeniden başlayın.',
    messages: 'Konuşma çok uzadı ya da bozuldu. Konuşmayı temizleyip yeniden başlayın.',
    upstream_request: 'İstek model tarafından kabul edilmedi. Konuşmayı temizleyip yeniden deneyin.',
  };
  function post(signal) {
    const c = App.visit && App.visit.cred ? App.visit.cred() : null;
    const body = { messages: AI.msgs };
    if (c) { body.vid = c.vid; body.token = c.token; }
    return fetch('/api/kent-ai', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-AT': '1' }, body: JSON.stringify(body),
      credentials: 'same-origin', cache: 'no-store', referrerPolicy: 'no-referrer', signal: signal,
    }).then((r) => r.json().then((j) => ({ status: r.status, j: j || {} }), () => ({ status: r.status, j: {} })));
  }

  /* ---------------- durum özeti (her kullanıcı mesajının başına) ---------------- */
  function brief() {
    const k = K(), list = objs(), cnt = {};
    list.forEach((o) => { cnt[o.t] = (cnt[o.t] || 0) + 1; });
    const sel = k.sel.filter((x) => x.indexOf('ctx:') !== 0);
    return '[Uygulama durumu] görünüm: ' + k.view + ' · senaryo: "' + scen().name + '" (' + scen().id + ') · nesneler: ' +
      (Object.keys(cnt).map((t) => t + ' ' + cnt[t]).join(', ') || 'yok') + ' · seçili: ' + (sel.join(', ') || 'yok') +
      ' · bağlam paftası: ' + (rt.data ? rt.data.buildings.length + ' mevcut bina, ' + rt.data.meta.w + '×' + rt.data.meta.h + ' m' : 'yüklü değil');
  }

  /* ---------------- süzgeçler ---------------- */
  const TYPES = ['site', 'zone', 'bld', 'park', 'parking', 'road', 'tree', 'treeline', 'stat', 'demo'];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, Number(v)));
  const isN = (v) => typeof v === 'number' && isFinite(v);
  function cleanPts(p, t) {
    if (!Array.isArray(p)) return null;
    const out = p.filter((q) => Array.isArray(q) && isN(q[0]) && isN(q[1]) && Math.abs(q[0]) < 20000 && Math.abs(q[1]) < 20000).map((q) => [q[0], q[1]]).slice(0, 400);
    const need = t === 'tree' ? 1 : t === 'road' || t === 'treeline' ? 2 : 3;
    if (out.length < need) return null;
    if (need === 3 && (G.area(out) < 1 || G.selfX(out))) return null;
    return t === 'tree' ? out.slice(0, 1) : out;
  }
  const NUM = (a, b) => (v) => (isN(v) ? clamp(v, a, b) : undefined);
  const ENUM = (list) => (v) => (list.indexOf(v) >= 0 ? v : undefined);
  const BOOL = (v) => (typeof v === 'boolean' ? v : undefined);
  const INT = (a, b) => (v) => (isN(v) ? Math.round(clamp(v, a, b)) : undefined);
  const SUB = (spec) => (v) => { if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined; const o = {}; Object.keys(spec).forEach((k) => { if (k in v) { const x = spec[k](v[k]); if (x !== undefined) o[k] = x; } }); return o; };
  const ARR = (list) => (v) => (Array.isArray(v) ? v.filter((x) => list.indexOf(x) >= 0) : undefined);
  const SPEC = {
    common: { lock: BOOL, hide: BOOL },
    bld: { floors: INT(1, 80), gh: NUM(2.6, 8), fh: NUM(2.6, 6), roof: ENUM(['flat', 'gable', 'mono']), pitch: NUM(5, 60), flip: BOOL, func: (v) => (typeof v === 'string' && (kent.funcList ? kent.funcList() : D.FUNCS).some((f) => f.id === v) ? v : undefined), color: (v) => (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v : undefined), lvl: ENUM(['volume', 'basic', 'detailed', 'context']), core: SUB({ n: INT(-1, 12), lift: (v) => (v === null || typeof v === 'boolean' ? v : undefined) }), tp: SUB({ kind: ENUM(['koridor', 'galeri', 'kesitli']), evac1: NUM(5, 40), evac2: NUM(10, 80), corr: NUM(1.2, 3.5), gal: NUM(1.2, 3.5) }) },
    zone: { gen: SUB({ typs: ARR(['lamel', 'L', 'U', 'O', 'nokta']), far: NUM(0.1, 12), fmin: INT(1, 60), fmax: INT(1, 80), maxH: NUM(6, 300), depth: NUM(8, 30), point: NUM(10, 45), setback: NUM(0, 30), gap: NUM(0, 3), gh: NUM(2.6, 8), fh: NUM(2.6, 6), func: ENUM(D.FUNCS.map((f) => f.id)), divide: BOOL, street: NUM(1, 50), cellMin: NUM(30, 300), cellMax: NUM(30, 400) }) },
    road: { width: NUM(2, 60), noise: SUB({ on: BOOL, speed: NUM(20, 130), aadt: NUM(100, 150000), heavy: NUM(0, 60), hard: NUM(0, 100), dba: NUM(40, 75) }) },
    parking: { park: SUB({ kind: ENUM(['acik', 'bodrum', 'katli', 'avlu']), layout: ENUM(['oto', 'tek', 'cift', 'cevre']), angle: (v) => ([0, 30, 45, 60, 75, 90].indexOf(v) >= 0 ? v : undefined), margin: NUM(0, 10), island: INT(0, 20), acc: BOOL, cap: INT(0, 5000), sw: NUM(2, 4), sd: NUM(4, 7), aisle: NUM(3, 10), levels: INT(1, 10), perSpot: NUM(15, 40) }) },
    tree: { h: NUM(2, 40) },
    treeline: { spacing: NUM(2, 40), h: NUM(2, 40) },
  };
  // props süzülür; iç nesneler (gen, park, noise, tp) var olanla alan alan birleştirilir
  function patchOf(o, props) {
    if (!props || typeof props !== 'object') return {};
    const spec = Object.assign({}, SPEC.common, SPEC[o.t] || {}), out = {};
    Object.keys(spec).forEach((k) => {
      if (!(k in props)) return;
      const v = spec[k](props[k]);
      if (v === undefined) return;
      out[k] = v && typeof v === 'object' && !Array.isArray(v) && o[k] && typeof o[k] === 'object' ? Object.assign({}, o[k], v) : v;
    });
    if (out.gen && out.gen.fmin > out.gen.fmax) out.gen.fmax = out.gen.fmin;
    return out;
  }

  /* ---------------- okuma araçları ---------------- */
  function objOut(o) {
    const x = { id: o.id, type: o.t, name: o.name };
    if (o.pts) x.points = o.pts.length > 60 ? o.pts.filter((_, i) => i % Math.ceil(o.pts.length / 60) === 0).map((q) => [r1(q[0]), r1(q[1])]) : o.pts.map((q) => [r1(q[0]), r1(q[1])]);
    const skip = { id: 1, t: 1, name: 1, pts: 1, holes: 1, img: 1 };
    const props = {};
    Object.keys(o).forEach((k) => { if (!skip[k] && o[k] !== undefined) props[k] = o[k]; });
    x.props = props;
    if (o.holes) x.courtyards = o.holes.length;
    if (['site', 'zone', 'park', 'parking', 'stat', 'demo', 'bld'].indexOf(o.t) >= 0) x.area_m2 = Math.round(o.t === 'bld' ? G.footArea(o) : G.area(o.pts));
    if (o.t === 'bld') { x.height_m = r1(D.heightOf(o)); x.gfa_m2 = Math.round(G.footArea(o) * o.floors); }
    if (o.t === 'road' || o.t === 'treeline') x.length_m = r1(G.len(o.pts));
    if (o.t === 'parking') x.spots = D.parkCount(o);
    if (o.t === 'road' && o.noise && o.noise.on) { x.noise_dba_10m = Math.round(D.noiseAt(o.noise, 10)); x.noise_distance_m = D.noiseDist(o.noise); }
    return x;
  }
  const READ = {
    get_project(a) {
      const types = Array.isArray(a.types) && a.types.length ? a.types : null;
      const list = objs().filter((o) => !types || types.indexOf(o.t) >= 0);
      return {
        scenario: { id: scen().id, name: scen().name }, scenarios: P().scen.map((s) => ({ id: s.id, name: s.name, favourite: !!s.fav, objects: s.objs.length })),
        targets: P().targets, functions: (P().funcs || []).map((f) => ({ id: f.id, label: f.label })), selected: K().sel, objects: list.slice(0, 400).map(objOut), truncated: list.length > 400 ? list.length - 400 : 0,
        origin: P().origin ? { lat: P().origin.lat, lon: P().origin.lon } : null,
      };
    },
    get_context() {
      const k = K(), d = rt.data, m = rt.metrics, site = rt.site, cl = site && site.climate;
      const out = { location: { lat: k.lat, lon: k.lon, name: k.name || null }, context_loaded: !!d };
      if (d) {
        out.context = { width_m: d.meta.w, height_m: d.meta.h, existing_buildings: d.buildings.length, source: d.meta.source };
        if (m) Object.assign(out.context, { coverage: r1(m.coverage * 100) / 100, far: Math.round(m.far * 100) / 100, mean_height_m: r1(m.meanHeight), max_height_m: r1(m.maxHeight), green_share: Math.round(m.green * 100) / 100, road_km: r1(m.roadKm), transit_stops: m.stops });
        // tasarım sınırı içindeki mevcut binalar
        const s = objs().find((o) => o.t === 'site' && !o.hide);
        if (s) {
          let n = 0, hs = 0;
          d.buildings.forEach((b, i) => { const r = kent.dsnCtxRing(i); if (r && G.inside(G.centroid(r), s.pts)) { n++; hs += b.height || 0; } });
          out.existing_in_site = { count: n, mean_height_m: n ? r1(hs / n) : 0, hidden_in_design: !!P().hideCtx };
        }
      }
      if (cl) out.climate = { koppen: cl.koppen && cl.koppen.code, mean_temp_c: r1(cl.tMean), rain_mm: Math.round(cl.rain), prevailing_wind: cl.wind && cl.wind.top, solar_kwh_m2: Math.round(cl.solar) };
      if (site && site.terrain) out.terrain = { relief_m: Math.round(site.terrain.relief), max_grade_pct: r1(site.terrain.grade) };
      return out;
    },
    get_stats(a) {
      const ids = Array.isArray(a.scenario_ids) && a.scenario_ids.length ? a.scenario_ids : [scen().id];
      const KU = App.ui.kentDsn, tg = P().targets;
      return {
        scenarios: ids.map((id) => {
          const sc = P().scen.find((s) => s.id === id);
          if (!sc) return { id: id, error: 'bulunamadı' };
          const s = KU.statsOf(st(), sc), o = {};
          ['siteArea', 'buildings', 'foot', 'gfa', 'nia', 'far', 'scr', 'floors', 'height', 'maxH', 'units', 'cores', 'spots', 'spotsNeed', 'ratio', 'parkArea', 'green', 'roadArea', 'trees'].forEach((k) => { o[k] = Math.round(s[k] * 100) / 100; });
          o.units_by_type = s.byType; o.gfa_by_function = Object.fromEntries(Object.entries(s.byFunc).map(([k, v]) => [k, Math.round(v)]));
          o.target_check = D.checkTargets(s, tg).map((c) => ({ target: c.label, value: Math.round(c.value * 100) / 100, wanted: c.target, ok: c.ok }));
          return { id: sc.id, name: sc.name, stats: o };
        }),
        note: 'siteArea: proje sınırı alanı (yoksa zonların toplamı). far = brüt / proje alanı, scr = taban / proje alanı.',
      };
    },
    set_view(a) {
      if (a.color_by) setK({ colorBy: a.color_by });
      if (a.view) ctl.kentView(a.view);
      if (Array.isArray(a.select_ids)) { const ids = a.select_ids.filter((id) => objs().some((o) => o.id === id)); ctl.kentSel(ids); if (ids.length) setTimeout(() => ctl.kentDsnFit('sel'), 60); }
      return { ok: true, view: K().view, color_by: K().colorBy };
    },
    run_simulation(a) {
      const p = { kind: a.kind };
      if (isN(a.month)) p.m = INT(1, 12)(a.month);
      if (isN(a.day)) p.d = INT(1, 31)(a.day);
      if (isN(a.hour)) p.h = clamp(a.hour, 0, 24);
      if (isN(a.from_hour)) p.h0 = clamp(a.from_hour, 0, 23.5);
      if (isN(a.to_hour)) p.h1 = clamp(a.to_hour, 0.5, 24);
      setK({ tab: 'sim' });
      ctl.kentSim(p);
      const sun = kent.dsnSunNow();
      if (a.kind === 'shadow') return { ok: true, date: { month: K().sim.m, day: K().sim.d, hour: K().sim.h }, sun_altitude_deg: r1(sun.alt), sun_azimuth_deg: Math.round(sun.az), note: sun.alt <= 0 ? 'Güneş ufkun altında.' : 'Gölgeler 2B ve 3B görünümde gösteriliyor.' };
      const before = rt.simRes;
      ctl.kentSimRun();
      return new Promise((res) => {
        const t0 = Date.now();
        (function poll() {
          const r = rt.simRes;
          if (r && r !== before && r.kind === a.kind) {
            if (r.kind === 'hours') return res({ ok: true, kind: 'hours', date: { month: K().sim.m, day: K().sim.d }, hours_window: [K().sim.h0, K().sim.h1], possible_hours: r.hours, ground_mean_hours: r1(r.avg), ground_share_with_2h_plus: Math.round(r.share2 * 100) / 100, facade_mean_hours: r1(r.facAvg), facade_points: r.fac.length });
            return res({ ok: true, kind: 'vsc', facade_mean_pct: r1(r.avg), facade_min_pct: r1(r.min), share_at_or_above_27pct: Math.round(r.share27 * 100) / 100, facade_points: r.fac.length, per_building_mean_pct: Object.fromEntries(Object.entries(r.bld || {}).slice(0, 80).map(([k, v]) => [k, r1(v)])) });
          }
          if (Date.now() - t0 > 60000 || (!K().busy && Date.now() - t0 > 1500 && rt.simRes === before)) return res({ ok: false, error: 'Simülasyon tamamlanamadı (bina ya da inceleme alanı yok olabilir).' });
          setTimeout(poll, 150);
        })();
      });
    },
  };

  /* ---------------- değiştiren araçlar ---------------- */
  const NAMES = () => kent.DNAMES || {};
  const WRITE = {
    add_objects(a) {
      const list = Array.isArray(a.objects) ? a.objects.slice(0, 60) : [];
      ctl.kentEnsureOrigin();
      const added = [], errors = [];
      list.forEach((x, i) => {
        if (!x || TYPES.indexOf(x.type) < 0) { errors.push({ index: i, error: 'geçersiz tür' }); return; }
        const p = cleanPts(x.points, x.type);
        if (!p) { errors.push({ index: i, error: 'geçersiz ya da kendini kesen geometri' }); return; }
        const o = kent.dsnMake(x.type, p);
        if (x.name) o.name = String(x.name).slice(0, 80);
        Object.assign(o, patchOf(o, x.props));
        if (o.t === 'site') {
          const old = objs().find((y) => y.t === 'site');
          if (old) { kd({ op: 'upd', ids: [old.id], patch: { pts: o.pts } }); added.push({ id: old.id, type: 'site', replaced: true }); return; }
        }
        kd({ op: 'add', objs: [o] });
        added.push({ id: o.id, type: o.t, name: o.name });
      });
      if (added.length) ctl.kentSel(added.map((x) => x.id));
      if (K().view !== 'tasarim' && K().view !== 'model') ctl.kentView('tasarim');
      return { added: added, errors: errors };
    },
    update_objects(a) {
      const done = [], errors = [];
      (Array.isArray(a.updates) ? a.updates.slice(0, 200) : []).forEach((u) => {
        const o = u && objs().find((x) => x.id === u.id);
        if (!o) { errors.push({ id: u && u.id, error: 'bulunamadı' }); return; }
        if (o.lock) { errors.push({ id: o.id, error: 'kilitli (kullanıcı kilitlemiş)' }); return; }
        const patch = patchOf(o, u.props);
        if (u.name) patch.name = String(u.name).slice(0, 80);
        if (u.points) { const p = cleanPts(u.points, o.t); if (!p) { errors.push({ id: o.id, error: 'geçersiz geometri' }); return; } patch.pts = G.round(['site', 'zone', 'bld', 'park', 'parking', 'stat', 'demo'].indexOf(o.t) >= 0 ? G.ccw(p) : p); }
        if (!Object.keys(patch).length) { errors.push({ id: o.id, error: 'değişecek geçerli alan yok' }); return; }
        kd({ op: 'upd', ids: [o.id], patch: patch });
        done.push(o.id);
      });
      return { updated: done, errors: errors };
    },
    delete_objects(a) {
      const ids = (Array.isArray(a.ids) ? a.ids : []).filter((id) => objs().some((o) => o.id === id && !o.lock));
      if (ids.length) { kd({ op: 'del', ids: ids }); ctl.kentSel([]); }
      return { deleted: ids, skipped: (a.ids || []).filter((id) => ids.indexOf(id) < 0) };
    },
    generate_buildings(a) {
      const z = objs().find((o) => o.id === a.zone_id && o.t === 'zone');
      if (!z) return { error: 'üretim zonu bulunamadı' };
      if (a.params) kd({ op: 'upd', ids: [z.id], patch: patchOf(z, { gen: a.params }) });
      ctl.kentGen(z.id);
      const g = K().genMsg, rep = g && g.zone === z.id ? g.rep : null;
      const n = objs().filter((o) => o.zone === z.id).length;
      return rep ? { buildings: n, zone_area_m2: Math.round(rep.zoneArea), gfa_m2: Math.round(rep.gfa), far_in_zone: Math.round(rep.far * 100) / 100, scr_in_zone: Math.round(rep.scr * 100) / 100, floors: rep.floors, warning: rep.msg || null } : { buildings: n };
    },
    set_targets(a) {
      const t = a.targets || {}, p = {};
      const spec = { far: NUM(0.1, 12), scr: NUM(0.05, 1), floors: NUM(1, 60), units: INT(0, 100000), parkRatio: NUM(0, 4), green: NUM(0, 1), eff: NUM(0.5, 0.95) };
      Object.keys(spec).forEach((k) => { if (k in t) { const v = spec[k](t[k]); if (v !== undefined) p[k] = v; } });
      if (t.mix && typeof t.mix === 'object') { const m = Object.assign({}, P().targets.mix); D.UNIT_TYPES.forEach((u) => { if (isN(t.mix[u.id])) m[u.id] = Math.round(clamp(t.mix[u.id], 0, 100)); }); p.mix = m; }
      if (Object.keys(p).length) ctl.kentTargets(p);
      return { targets: P().targets };
    },
    manage_scenario(a) {
      const id = a.scenario_id || scen().id, exists = P().scen.some((s) => s.id === id);
      if (a.action === 'new') ctl.kentScen('scenNew', { keepSite: true, name: a.name ? String(a.name).slice(0, 60) : undefined });
      else if (a.action === 'copy') ctl.kentScen('scenNew', { copy: true, name: a.name ? String(a.name).slice(0, 60) : scen().name + ' kopya' });
      else if (!exists) return { error: 'senaryo bulunamadı' };
      else if (a.action === 'switch') ctl.kentScen('scenCur', { id: id });
      else if (a.action === 'rename') ctl.kentScen('scenRen', { id: id, name: a.name });
      else if (a.action === 'delete') ctl.kentScen('scenDel', { ids: [id] });
      return { current: { id: scen().id, name: scen().name }, scenarios: P().scen.map((s) => ({ id: s.id, name: s.name })) };
    },
  };

  // onay kartında görünen kısa açıklama
  function describe(name, a) {
    const N = NAMES();
    if (name === 'add_objects') { const c = {}; (a.objects || []).forEach((o) => { c[o.type] = (c[o.type] || 0) + 1; }); return 'Ekle: ' + Object.keys(c).map((t) => c[t] + ' ' + (N[t] || t).toLowerCase()).join(', '); }
    if (name === 'update_objects') { const ids = (a.updates || []).map((u) => u.id), on = objs().filter((o) => ids.indexOf(o.id) >= 0).map((o) => o.name); const keys = Array.from(new Set((a.updates || []).flatMap((u) => Object.keys(u.props || {}).concat(u.points ? ['geometri'] : [])))); return 'Değiştir: ' + (on.slice(0, 4).join(', ') || ids.length + ' nesne') + (on.length > 4 ? ' ve ' + (on.length - 4) + ' nesne daha' : '') + (keys.length ? ' (' + keys.join(', ') + ')' : ''); }
    if (name === 'delete_objects') { const on = objs().filter((o) => (a.ids || []).indexOf(o.id) >= 0).map((o) => o.name); return 'Sil: ' + (on.slice(0, 5).join(', ') || (a.ids || []).length + ' nesne') + (on.length > 5 ? ' ve ' + (on.length - 5) + ' nesne daha' : ''); }
    if (name === 'generate_buildings') { const z = objs().find((o) => o.id === a.zone_id); return (z ? z.name : 'Zon') + ' içinde binaları yeniden üret' + (a.params ? ' (' + Object.keys(a.params).map((k) => k + ': ' + JSON.stringify(a.params[k])).join(', ') + ')' : ''); }
    if (name === 'set_targets') return 'Hedefler: ' + Object.keys(a.targets || {}).map((k) => k + ' ' + JSON.stringify(a.targets[k])).join(', ');
    if (name === 'manage_scenario') return 'Senaryo: ' + { new: 'yeni boş senaryo', copy: 'açık senaryonun kopyası', switch: 'senaryoya geç', rename: 'yeniden adlandır', delete: 'senaryoyu sil' }[a.action] + (a.name ? ' “' + a.name + '”' : '');
    return name;
  }
  const LABEL = { get_project: 'Proje okunuyor', get_context: 'Bağlam okunuyor', get_stats: 'İstatistikler hesaplanıyor', run_simulation: 'Simülasyon çalışıyor', set_view: 'Görünüm ayarlanıyor', add_objects: 'Nesneler ekleniyor', update_objects: 'Nesneler güncelleniyor', delete_objects: 'Nesneler siliniyor', generate_buildings: 'Binalar üretiliyor', set_targets: 'Hedefler güncelleniyor', manage_scenario: 'Senaryo işlemi' };

  function out(v) { let s = JSON.stringify(v); if (s.length > 40000) s = s.slice(0, 40000) + '…(kısaltıldı)'; return s; }
  async function run(tu) {
    const f = READ[tu.name] || WRITE[tu.name];
    if (!f) return { type: 'tool_result', tool_use_id: tu.id, content: 'Bilinmeyen araç: ' + tu.name, is_error: true };
    try {
      const r = await f(tu.input && typeof tu.input === 'object' ? tu.input : {});
      const bad = r && r.error;
      return { type: 'tool_result', tool_use_id: tu.id, content: out(r), is_error: bad ? true : undefined };
    } catch (e) {
      return { type: 'tool_result', tool_use_id: tu.id, content: 'Araç hatası: ' + ((e && e.message) || e), is_error: true };
    }
  }

  /* ---------------- onay ---------------- */
  function approve(list) {
    return new Promise((res) => {
      const it = item({ k: 'approve', lines: list.map((tu) => describe(tu.name, tu.input || {})), state: 'wait' });
      AI.wait = function (dec) { AI.wait = null; it.state = dec === 'no' ? 'no' : 'ok'; if (dec === 'always') setK({ ai: Object.assign({}, K().ai, { mode: 'auto' }) }); bump(); res(dec); };
    });
  }
  ctl.kentAiDecide = function (dec) { if (AI.wait) AI.wait(dec); };

  /* ---------------- tur döngüsü ---------------- */
  async function loop() {
    AI.busy = true; bump();
    const ctrl = (AI.ctrl = new AbortController());
    try {
      for (let step = 0; step < 24; step++) {
        const r = await post(ctrl.signal);
        // hata: konuşma olduğu gibi kalır (art arda kullanıcı iletileri API'de tek tura birleşir)
        if (r.status !== 200 || !r.j.ok) { item({ k: 'error', text: ERR[r.j.error] || ('Asistana ulaşılamadı (' + (r.status || 'ağ') + ').') }); break; }
        const m = r.j.message, content = Array.isArray(m.content) ? m.content : [];
        AI.msgs.push({ role: 'assistant', content: content });
        content.forEach((b) => { if (b.type === 'text' && b.text && b.text.trim()) item({ k: 'assistant', text: b.text }); });
        if (m.stop_reason === 'refusal') { item({ k: 'error', text: 'Model bu isteği yanıtlamadı. Farklı biçimde sorabilirsiniz.' }); break; }
        const tus = content.filter((b) => b.type === 'tool_use');
        if (!tus.length) break;
        if (m.stop_reason === 'max_tokens') { // yarım kalmış araç çağrısı çalıştırılmaz
          AI.msgs.push({ role: 'user', content: tus.map((tu) => ({ type: 'tool_result', tool_use_id: tu.id, content: 'Yanıt uzunluk sınırında kesildi; araç çalıştırılmadı. Daha küçük adımlarla devam et.', is_error: true })) });
          continue;
        }
        const writes = tus.filter((tu) => WRITE[tu.name]);
        let dec = 'ok';
        if (writes.length && (K().ai || {}).mode !== 'auto') dec = await approve(writes);
        if (ctrl.signal.aborted) throw new DOMException('durdu', 'AbortError');
        const results = [];
        for (const tu of tus) {
          if (WRITE[tu.name] && dec === 'no') { results.push({ type: 'tool_result', tool_use_id: tu.id, content: 'Kullanıcı bu değişikliği reddetti; uygulanmadı.' }); continue; }
          const t = item({ k: 'tool', text: LABEL[tu.name] || tu.name, state: 'run' });
          const res = await run(tu);
          t.state = res.is_error ? 'err' : 'ok'; bump();
          results.push(res);
        }
        AI.msgs.push({ role: 'user', content: results });
      }
    } catch (e) {
      // durdurma: bekleyen araç çağrılarına sonuç eklenir ki konuşma geçerli kalsın
      const last = AI.msgs[AI.msgs.length - 1];
      if (last && last.role === 'assistant') {
        const tus = last.content.filter((b) => b.type === 'tool_use');
        if (tus.length) AI.msgs.push({ role: 'user', content: tus.map((tu) => ({ type: 'tool_result', tool_use_id: tu.id, content: 'Kullanıcı durdurdu; çalıştırılmadı.' })) });
      }
      if (AI.wait) { AI.wait = null; const it = AI.items.find((x) => x.k === 'approve' && x.state === 'wait'); if (it) it.state = 'no'; }
      item({ k: 'note', text: e && e.name === 'AbortError' ? 'Durduruldu.' : 'Bağlantı kesildi.' });
    } finally {
      AI.busy = false; AI.ctrl = null; bump();
    }
  }

  ctl.kentAiSend = function (text) {
    const t = String(text || '').trim().slice(0, 4000);
    if (!t || AI.busy) return;
    item({ k: 'user', text: t });
    AI.msgs.push({ role: 'user', content: [{ type: 'text', text: brief() }, { type: 'text', text: t }] });
    loop();
  };
  ctl.kentAiStop = function () { if (AI.ctrl) AI.ctrl.abort(); if (AI.wait) AI.wait('no'); };
  ctl.kentAiClear = function () { if (AI.busy) return; AI.msgs = []; AI.items = []; bump(); };
  ctl.kentAiToggle = function (on) { const a = K().ai || {}, open = on == null ? !a.open : !!on; setK({ ai: Object.assign({}, a, { open: open }) }); if (open && K().rn && K().rn.open && ctl.kentRenderToggle) ctl.kentRenderToggle(false); };
  ctl.kentAiMode = function (m) { setK({ ai: Object.assign({}, K().ai, { mode: m }) }); };

  // test için
  kent.aiTools = { READ: READ, WRITE: WRITE, patchOf: patchOf, cleanPts: cleanPts, describe: describe };
})();
