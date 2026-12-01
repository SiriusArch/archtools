/* ==========================================================================
   83-ui-kent-ai.js — Kent Dokusu planlama asistanı paneli (glass)
   Paftanın sağında yüzen sohbet kartı: iletiler, araç adımları, onay kartları, kip seçimi
   ("Onay iste" / "Doğrudan uygula"), örnek istekler. Yanıt metni HTML olarak yorumlanmaz:
   yalnızca paragraf, madde ve **kalın** biçimi sanal DOM ile kurulur.
   ========================================================================== */
(function () {
  const App = window.App;
  const h = App.h;
  const ui = App.ui;
  const kent = App.kent;
  const rt = kent.rt;
  const ctl = () => App.ctl;
  const KA = (ui.kentAi = {});

  const EXAMPLES = [
    'Proje sınırının içine 2,5 emsalli, en çok 8 katlı bir konut zonu yerleştir ve binaları üret.',
    'Bu senaryoyu kopyala, kopyada nokta blokları dene ve iki senaryoyu emsal, TAKS ve daire sayısıyla karşılaştır.',
    '21 Aralık için güneşlenme süresini hesapla; en az güneş alan yerleri ve iyileştirme önerilerini söyle.',
    'Hedeflerimi tutturmak için ne değişmeli? Önce istatistiklere bak.',
  ];

  // **kalın** ve satır içi `kod` (yalnızca metin düğümleri)
  function inline(t) {
    const out = [];
    const re = /\*\*([^*]+)\*\*|`([^`]+)`/g;
    let i = 0, m;
    while ((m = re.exec(t))) { if (m.index > i) out.push(t.slice(i, m.index)); out.push(m[1] != null ? h('b', {}, m[1]) : h('code', {}, m[2])); i = m.index + m[0].length; }
    if (i < t.length) out.push(t.slice(i));
    return out;
  }
  function rich(text) {
    const blocks = String(text).replace(/\r/g, '').split(/\n{2,}/);
    return blocks.map((b, bi) => {
      const lines = b.split('\n').filter((l) => l.trim());
      if (lines.length && lines.every((l) => /^\s*([-*•]|\d+[.)])\s+/.test(l))) {
        const ord = /^\s*\d/.test(lines[0]);
        return h(ord ? 'ol' : 'ul', { key: bi }, lines.map((l, li) => h('li', { key: li }, inline(l.replace(/^\s*([-*•]|\d+[.)])\s+/, '')))));
      }
      if (lines.length === 1 && /^#{1,4}\s/.test(lines[0])) return h('p', { key: bi, class: 'ka-h' }, inline(lines[0].replace(/^#+\s*/, '')));
      return h('p', { key: bi }, lines.map((l, li) => [li ? h('br', { key: 'br' + li }) : null, inline(l.replace(/^#+\s*/, ''))]));
    });
  }

  KA.button = function (state) {
    const a = kent.of(state).ai || {};
    return { k: 'btn', label: 'Asistan', icon: 'spark', pressed: !!a.open, onclick: () => ctl().kentAiToggle(), title: 'Planlama asistanı (yapay zekâ)' };
  };

  KA.panel = function (state) {
    const k = kent.of(state), a = k.ai || {};
    if (!a.open) return null;
    const AI = rt.ai || { items: [], busy: false };
    const c = ctl();
    let input = null;
    const send = () => { if (input && input.value.trim()) { c.kentAiSend(input.value); input.value = ''; } };
    const items = AI.items.map((it) => {
      if (it.k === 'user') return h('div', { key: it.id, class: 'ka-msg ka-user' }, it.text);
      if (it.k === 'assistant') return h('div', { key: it.id, class: 'ka-msg ka-bot' }, rich(it.text));
      if (it.k === 'tool') return h('div', { key: it.id, class: 'ka-tool ' + it.state }, h('i', { 'aria-hidden': 'true' }, it.state === 'run' ? '…' : it.state === 'err' ? '!' : '✓'), it.text);
      if (it.k === 'approve') return h('div', { key: it.id, class: 'ka-ok ' + it.state, role: 'group', 'aria-label': 'Değişiklik onayı' },
        h('b', {}, it.state === 'wait' ? 'Asistan şu değişiklikleri yapmak istiyor:' : it.state === 'ok' ? 'Uygulandı' : 'Reddedildi'),
        h('ul', {}, it.lines.map((l, i) => h('li', { key: i }, l))),
        it.state === 'wait' ? h('div', { class: 'kd-row' },
          ui.btn('Uygula', { cls: 'btn-primary', onclick: () => c.kentAiDecide('ok') }),
          ui.btn('Reddet', { onclick: () => c.kentAiDecide('no') }),
          ui.btn('Hep uygula', { onclick: () => c.kentAiDecide('always'), title: 'Bundan sonraki değişiklikleri sormadan uygula' })) : null);
      if (it.k === 'error') return h('div', { key: it.id, class: 'ka-err', role: 'alert' }, it.text);
      return h('div', { key: it.id, class: 'ka-note' }, it.text);
    });
    return h('section', { class: 'ka-panel', 'aria-label': 'Planlama asistanı' },
      h('header', { class: 'ka-head' },
        h('div', { class: 'ka-title' }, h('b', {}, 'Planlama asistanı'), h('span', {}, 'Claude · tasarımınızı okur ve düzenler')),
        h('button', { type: 'button', class: 'kd-x', 'aria-label': 'Kapat', onclick: () => c.kentAiToggle(false) }, '×')),
      h('div', { class: 'ka-mode' },
        ui.segmented({ label: 'Değişiklikler', wide: true, value: a.mode || 'ask', options: [{ v: 'ask', label: 'Onay iste', title: 'Her değişiklikten önce sorulur' }, { v: 'auto', label: 'Doğrudan uygula', title: 'Değişiklikler sormadan uygulanır (Ctrl+Z ile geri alınır)' }], onchange: (v) => c.kentAiMode(v) })),
      h('div', { class: 'ka-list', 'aria-live': 'polite', ref: (el) => { if (el && el.__n !== AI.items.length) { el.__n = AI.items.length; setTimeout(() => { el.scrollTop = el.scrollHeight; }, 0); } } },
        AI.items.length ? items : h('div', { class: 'ka-empty' },
          h('p', {}, 'Sitenizi sorun, bir fikri deneyin ya da tasarımı değiştirmesini isteyin. Asistan çizimi, istatistikleri ve simülasyonları kullanır; değişiklikler geri alınabilir.'),
          EXAMPLES.map((e, i) => h('button', { key: i, type: 'button', class: 'ka-ex', onclick: () => c.kentAiSend(e) }, e))),
        AI.busy && !AI.wait ? h('div', { class: 'ka-think', key: 'think' }, h('i', {}), h('i', {}), h('i', {}), 'Düşünüyor…') : null),
      h('div', { class: 'ka-in' },
        h('textarea', { class: 'inp', rows: 2, maxlength: 4000, placeholder: 'Asistana yazın… (Enter gönderir, Shift+Enter yeni satır)', 'aria-label': 'Asistana ileti', ref: (el) => { input = el; }, keep: true,
          onkeydown: (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } e.stopPropagation(); } }),
        h('div', { class: 'kd-row' },
          AI.busy ? ui.btn('Durdur', { onclick: () => c.kentAiStop() }) : ui.btn('Gönder', { cls: 'btn-primary', icon: 'send', onclick: send }),
          ui.btn('Temizle', { onclick: () => c.kentAiClear(), disabled: AI.busy || !AI.items.length, title: 'Konuşmayı sil' }))),
      h('p', { class: 'ka-foot' }, 'Yapay zekâ hata yapabilir; sayıları istatistik sekmesinden doğrulayın. İletileriniz ve tasarım verisi yanıt için Anthropic\'e gönderilir.'));
  };
})();
