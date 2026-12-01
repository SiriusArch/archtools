/* ==========================================================================
   81-ctl-kent-render.js — 3B görünümden yapay zekâ render'ı (Stability AI · Structure)
   --------------------------------------------------------------------------
   • Görüntü: 3B tuvalin o anki karesi (saydam zemin açık gök rengine oturtulur), en uzun kenar 1536 px,
     en-boy oranı 1:2,5–2,5:1 aralığına ortadan kırpılır, JPEG olarak /api/kent-render'a gider.
   • Sonuçlar senaryo başına galeride tutulur (IndexedDB 'render'; otomatik kayda ve JSON'a girmez).
     Her kayıt: { id, scen, ts, style, prompt, strength, seed, src, before } — before: gönderilen görüntü.
   ========================================================================== */
(function () {
  const App = window.App;
  const ctl = App.ctl;
  const kent = App.kent;
  const rt = kent.rt;
  const KD = App.kentDesign;

  const K = () => kent.of(App.store.get());
  const scenId = () => KD.cur(KD.of(App.store.get().project)).id;
  const RN = () => K().rn || {};
  const setRn = (p) => ctl.kentSet({ rn: Object.assign({}, RN(), p, { rev: (RN().rev || 0) + 1 }) });

  const R = (rt.renders = { list: [], loaded: false });
  const ERR = {
    render_unconfigured: 'Render bu sitede henüz yapılandırılmamış (sunucuda Stability AI anahtarı yok ya da kredisi bitmiş).',
    store_unavailable: 'Render için ziyaretçi profili gerekiyor; bu sunucuda profil deposu kapalı.',
    auth: 'Render için ziyaretçi profili gerekiyor. Sayfayı yenileyip profil formunu doldurun.',
    rate: 'Render sınırına ulaşıldı (saatte / günde). Daha sonra yeniden deneyin.',
    upstream_rate: 'Render hizmeti şu an yoğun. Bir dakika sonra yeniden deneyin.',
    moderated: 'İstek render hizmetinin içerik denetimine takıldı (ücret alınmadı). Açıklamayı değiştirip deneyin.',
    image: 'Görüntü alınamadı. 3B görünümü yeniden açıp deneyin.',
    upstream_request: 'Render hizmeti isteği kabul etmedi (görüntü ölçüsü ya da açıklama). Pencereyi daha dengeli bir orana getirip deneyin.',
    size: 'Görüntü çok büyük.',
  };

  /* ---------------- galeri deposu ---------------- */
  function tx(mode, fn) {
    return KD.db().then((d) => new Promise((res, rej) => { const t = d.transaction('render', mode); const r = fn(t.objectStore('render')); t.oncomplete = () => res(r && r.result); t.onerror = () => rej(t.error); }));
  }
  function load() {
    if (R.loaded) return Promise.resolve();
    return tx('readonly', (s) => s.getAll()).then((all) => { R.list = (all || []).sort((a, b) => b.ts - a.ts); R.loaded = true; setRn({}); }).catch(() => { R.loaded = true; });
  }
  ctl.kentRenders = function () { load(); return R.list.filter((x) => x.scen === scenId()); };

  /* ---------------- 3B görüntüsü ---------------- */
  function capture() {
    const v = rt.v3;
    if (!v || !v.ready || !v.ready()) return Promise.reject(new Error('3B görünüm hazır değil.'));
    const url = v.snapshot();
    return new Promise((res, rej) => {
      const im = new Image();
      im.onload = function () {
        let w = im.width, h = im.height, sx = 0, sy = 0;
        // oran sınırı 2,5: fazlası ortadan kırpılır
        if (w / h > 2.5) { const nw = Math.round(h * 2.5); sx = Math.round((w - nw) / 2); w = nw; }
        if (h / w > 2.5) { const nh = Math.round(w * 2.5); sy = Math.round((h - nh) / 2); h = nh; }
        const sc = Math.min(1, 1536 / Math.max(w, h));
        const cw = Math.max(64, Math.round(w * sc)), ch = Math.max(64, Math.round(h * sc));
        const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
        const c = cv.getContext('2d');
        const g = c.createLinearGradient(0, 0, 0, ch); g.addColorStop(0, '#CFE0F2'); g.addColorStop(1, '#F1F3F5'); // açık gök
        c.fillStyle = g; c.fillRect(0, 0, cw, ch);
        c.drawImage(im, sx, sy, w, h, 0, 0, cw, ch);
        res(cv.toDataURL('image/jpeg', 0.9));
      };
      im.onerror = () => rej(new Error('Görüntü alınamadı.'));
      im.src = url;
    });
  }

  /* ---------------- render ---------------- */
  ctl.kentRender = function (again) {
    const rn = RN();
    if (rn.busy) return;
    const k = K();
    const go = () => {
      setRn({ busy: true, err: null });
      const src = again && again.before ? Promise.resolve(again.before) : capture();
      src.then((before) => {
        const c = App.visit && App.visit.cred ? App.visit.cred() : null;
        const body = { image: before, prompt: again ? again.prompt : rn.prompt, style: again ? again.style : rn.style, strength: again ? again.strength : rn.strength };
        if (c) { body.vid = c.vid; body.token = c.token; }
        return fetch('/api/kent-render', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-AT': '1' }, body: JSON.stringify(body), credentials: 'same-origin', cache: 'no-store', referrerPolicy: 'no-referrer' })
          .then((r) => r.json().then((j) => ({ status: r.status, j: j || {} }), () => ({ status: r.status, j: {} })))
          .then((r) => {
            if (r.status !== 200 || !r.j.ok) throw new Error(ERR[r.j.error] || 'Render alınamadı (' + (r.status || 'ağ') + ').');
            const rec = { id: KD.uid('rn'), scen: scenId(), ts: Date.now(), style: body.style, prompt: body.prompt, strength: body.strength, seed: r.j.seed, src: r.j.image, before: before, filtered: !!r.j.filtered };
            R.list.unshift(rec);
            tx('readwrite', (s) => s.put(rec, rec.id)).catch(() => {});
            setRn({ busy: false, view: rec.id, cmp: false });
            if (rec.filtered) ctl.toast('Görselin bir kısmı içerik denetimi nedeniyle bulanıklaştırıldı.');
          });
      }).catch((e) => { setRn({ busy: false, err: (e && e.message) || 'Render alınamadı.' }); });
    };
    if (k.view !== 'model' && !(again && again.before)) { ctl.kentView('model'); setTimeout(go, 1200); } else go();
  };
  ctl.kentRenderDel = function (id) {
    R.list = R.list.filter((x) => x.id !== id);
    tx('readwrite', (s) => s.delete(id)).catch(() => {});
    setRn({ view: RN().view === id ? null : RN().view });
  };
  ctl.kentRenderSet = setRn;
  ctl.kentRenderToggle = function (on) {
    const open = on == null ? !RN().open : !!on;
    setRn({ open: open });
    if (open) { load(); if (K().ai && K().ai.open) ctl.kentAiToggle(false); if (K().view !== 'model') ctl.kentView('model'); }
  };
  ctl.kentRenderSave = function (rec, which) {
    const a = document.createElement('a');
    a.href = which === 'before' ? rec.before : rec.src;
    a.download = 'archtools_render_' + new Date(rec.ts).toISOString().slice(0, 16).replace(/[:T]/g, '-') + (which === 'before' ? '_once' : '') + '.jpg';
    document.body.appendChild(a); a.click(); a.remove();
  };
})();
