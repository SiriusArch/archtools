/* ==========================================================================
   82-ui-kent-render.js — Render paneli ve görüntüleyici (glass)
   Sağda yüzen kart: stil, açıklama, biçime bağlılık, "Bu görünümü render al", senaryonun galerisi.
   Görüntüleyici: paftanın üstünde büyük görsel, önce / sonra, indir, aynı ayarla yeniden, sil.
   ========================================================================== */
(function () {
  const App = window.App;
  const h = App.h;
  const ui = App.ui;
  const kent = App.kent;
  const rt = kent.rt;
  const ctl = () => App.ctl;
  const KR = (ui.kentRender = {});

  const STYLES = [
    ['gunduz', 'Gündüz'], ['aksam', 'Gün batımı'], ['bulutlu', 'Bulutlu'], ['kis', 'Kış'], ['gece', 'Gece'], ['maket', 'Beyaz maket'], ['suluboya', 'Suluboya'],
  ];
  const label = (id) => (STYLES.find((s) => s[0] === id) || [0, id])[1];
  const when = (ts) => new Date(ts).toLocaleString('tr-TR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });

  KR.button = function (state) {
    const rn = kent.of(state).rn || {};
    return { k: 'btn', label: 'Render', icon: 'image', pressed: !!rn.open, onclick: () => ctl().kentRenderToggle(), title: '3B görünümü yapay zekâ ile fotogerçekçi görsele çevir' };
  };

  KR.panel = function (state) {
    const k = kent.of(state), rn = k.rn || {};
    if (!rn.open) return null;
    const c = ctl(), list = c.kentRenders();
    const can3d = !!(rt.data || (App.kentDesign && App.kentDesign.cur(App.kentDesign.of(state.project)).objs.length));
    return h('section', { class: 'ka-panel kr-panel', 'aria-label': 'Render' },
      h('header', { class: 'ka-head' },
        h('div', { class: 'ka-title' }, h('b', {}, 'Render'), h('span', {}, '3B görünümden fotogerçekçi görsel · Stability AI')),
        h('button', { type: 'button', class: 'kd-x', 'aria-label': 'Kapat', onclick: () => c.kentRenderToggle(false) }, '×')),
      h('div', { class: 'ka-list' },
        h('p', { class: 'note' }, 'Kamerayı 3B görünümde ayarlayın; kütleler, yükseklikler ve bakış açısı korunur, malzeme, ışık ve peyzaj eklenir.'),
        h('div', { class: 'kent-chips', role: 'group', 'aria-label': 'Render stili' }, STYLES.map((s) => h('button', { key: s[0], type: 'button', class: 'sgm-b kent-chip' + (rn.style === s[0] ? ' on' : ''), 'aria-pressed': String(rn.style === s[0]), onclick: () => c.kentRenderSet({ style: s[0] }) }, s[1]))),
        h('textarea', { class: 'inp kr-prompt', rows: 3, maxlength: 600, value: rn.prompt || '', keep: true, placeholder: 'İsteğe bağlı: cepheler tuğla ve ahşap, meydanda pazar tezgâhları, yaz akşamı…', 'aria-label': 'Render açıklaması', onchange: (e) => c.kentRenderSet({ prompt: e.target.value.slice(0, 600) }), onkeydown: (e) => e.stopPropagation() }),
        ui.range({ id: 'kr-str', label: 'Biçime bağlılık', value: Math.round((rn.strength || 0.75) * 100), min: 30, max: 95, step: 5, text: '%' + Math.round((rn.strength || 0.75) * 100), onchange: (v) => c.kentRenderSet({ strength: v / 100 }), hint: 'Yüksek: kütleler aynen korunur. Düşük: model daha serbest yorumlar.' }),
        ui.btn(rn.busy ? 'Render alınıyor…' : 'Bu görünümü render al', { icon: 'image', cls: 'btn-primary btn-wide', onclick: () => c.kentRender(), disabled: !!rn.busy || !can3d }),
        !can3d ? h('p', { class: 'note warn' }, 'Önce paftayı oluşturun ya da tasarım çizin.') : null,
        rn.busy ? h('div', { class: 'ka-think' }, h('i', {}), h('i', {}), h('i', {}), 'Görsel üretiliyor; genellikle 10–20 saniye sürer.') : null,
        rn.err ? h('div', { class: 'ka-err', role: 'alert' }, rn.err) : null,
        h('h3', { class: 'kr-h' }, 'Bu senaryonun renderları', h('span', { class: 'count mono' }, String(list.length))),
        list.length ? h('div', { class: 'kr-grid' }, list.map((r) => h('button', { key: r.id, type: 'button', class: 'kr-th' + (rn.view === r.id ? ' on' : ''), title: label(r.style) + ' · ' + when(r.ts) + (r.prompt ? ' · ' + r.prompt : ''), onclick: () => c.kentRenderSet({ view: r.id, cmp: false }) },
          h('img', { src: r.src, alt: label(r.style) + ' render, ' + when(r.ts), loading: 'lazy' }), h('span', {}, label(r.style)))))
          : h('p', { class: 'note' }, 'Henüz render yok. Her render bu senaryoya kaydedilir (yalnızca bu tarayıcıda).')),
      h('p', { class: 'ka-foot' }, 'Görsel yapay zekâ ile üretilir; ayrıntılar tasarımın birebir karşılığı değildir. Görüntü ve açıklama üretim için Stability AI\'a gönderilir.'));
  };

  // büyük görüntüleyici (paftanın üstünde)
  KR.viewer = function (state) {
    const rn = kent.of(state).rn || {};
    if (!rn.open || !rn.view) return null;
    const c = ctl(), rec = (rt.renders && rt.renders.list || []).find((x) => x.id === rn.view);
    if (!rec) return null;
    return h('div', { class: 'kr-view', role: 'dialog', 'aria-label': 'Render görüntüleyici' },
      h('div', { class: 'kr-img' }, h('img', { src: rn.cmp ? rec.before : rec.src, alt: rn.cmp ? 'Render öncesi 3B görünüm' : 'Render' }),
        h('span', { class: 'kr-tag' }, rn.cmp ? 'Önce · 3B görünüm' : 'Sonra · ' + label(rec.style))),
      h('div', { class: 'kr-bar' },
        ui.segmented({ label: 'Karşılaştır', value: rn.cmp ? 'once' : 'sonra', options: [{ v: 'once', label: 'Önce' }, { v: 'sonra', label: 'Sonra' }], onchange: (v) => c.kentRenderSet({ cmp: v === 'once' }) }),
        ui.btn('İndir', { icon: 'download', onclick: () => c.kentRenderSave(rec, rn.cmp ? 'before' : 'after') }),
        ui.btn('Yeniden üret', { icon: 'reset', onclick: () => c.kentRender(rec), disabled: !!rn.busy, title: 'Aynı görünüm ve ayarlarla yeni bir varyasyon' }),
        ui.btn('Sil', { icon: 'trash', onclick: () => c.kentRenderDel(rec.id) }),
        ui.btn('Kapat', { onclick: () => c.kentRenderSet({ view: null }) })),
      rec.prompt ? h('p', { class: 'kr-cap' }, rec.prompt) : null);
  };
})();
