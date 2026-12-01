'use strict';
/* /api/kent-render — Kent Dokusu 3B görünümünden fotogerçekçi render (Stability AI · Control / Structure). POST, JSON.
   Gövde: { vid, token, image: 'data:image/jpeg;base64,…', prompt, style, strength, seed }
   Yanıt: { ok, image: 'data:image/jpeg;base64,…', seed, filtered }

   Structure uç noktası girdinin biçimini (kütle, perspektif) koruyarak yeni görsel üretir; çıktı çözünürlüğü
   girdiyle aynıdır. Her başarılı üretim 5 Stability kredisi; başarısız üretim ücretsizdir.
   Güvenlik ve maliyet (planlama asistanıyla aynı düzen):
   • Anahtar yalnızca STABILITY_API_KEY ortam değişkeninde; istemciye gitmez.
   • Ziyaretçi kimliği zorunlu (profil deposu yoksa kapalı; yalnızca yerelde KENT_AI_OPEN=1).
   • Sınırlar: ziyaretçi başına saatte KENT_RENDER_PER_HOUR (10), günde KENT_RENDER_PER_DAY (30);
     IP başına saatte 30; site geneli günde KENT_RENDER_DAILY (300).
   • İstem şablonu sunucudadır; kullanıcı yalnızca kısa bir açıklama (en çok 600 karakter) ve hazır stil seçer. */
const { send, fail, guard, ipKey, dayTR } = require('./_lib/http');
const store = require('./_lib/store');
const D = require('./_lib/visitors');

const URL_ = 'https://api.stability.ai/v2beta/stable-image/control/structure';
const MAX_BODY = 4 * 1024 * 1024; // Vercel işlev gövdesi sınırı 4,5 MB
const num = (v, d) => (isFinite(Number(v)) && Number(v) > 0 ? Number(v) : d);

// hazır stiller: istem eki + Stability stil ön ayarı
const STYLES = {
  gunduz: { p: 'bright clear day, soft natural daylight, blue sky with light clouds, crisp shadows', preset: 'photographic' },
  aksam: { p: 'golden hour sunset, warm low sunlight, long soft shadows, glowing windows', preset: 'photographic' },
  bulutlu: { p: 'overcast sky, diffuse soft light, calm muted colors, wet pavement reflections', preset: 'photographic' },
  kis: { p: 'winter day, light snow on roofs and ground, cold clear light, bare trees', preset: 'photographic' },
  gece: { p: 'night scene, illuminated windows, street lights, deep blue sky, ambient city glow', preset: 'cinematic' },
  maket: { p: 'white architectural scale model, white card and wood materials, studio lighting, neutral background, physical maquette', preset: 'enhance' },
  suluboya: { p: 'architectural watercolor illustration, loose ink lines, soft washes, hand drawn presentation style', preset: 'enhance' },
};
const BASE = 'Photorealistic aerial architectural visualization of an urban design proposal in its existing city context. Keep every building volume, height, position and the camera viewpoint exactly as in the input. Realistic facade materials, windows, landscaping with trees and grass, streets with people and cars at small scale, professional architectural rendering.';
const NEG = 'distorted buildings, extra buildings, warped perspective, text, watermark, logo, blurry, low quality, cartoon, deformed';

function decodeImage(s) {
  const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(s || ''));
  if (!m) return null;
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length < 200 || buf.length > 3.5 * 1024 * 1024) return null;
  return { buf: buf, type: 'image/' + m[1] };
}

module.exports = async function handler(req, res) {
  if (Number(req.headers['content-length'] || 0) > MAX_BODY) return fail(res, 413, 'size');
  const cl = req.headers['content-length'];
  req.headers['content-length'] = '0'; // ortak 16 KB denetimini atla (yukarıda 4 MB ile denetlendi)
  const b = guard(req, res);
  req.headers['content-length'] = cl;
  if (!b) return;
  try {
    if (!process.env.STABILITY_API_KEY) return fail(res, 503, 'render_unconfigured');
    const open = process.env.KENT_AI_OPEN === '1';
    if (!store.configured() && !open) return fail(res, 503, 'store_unavailable');
    if (store.configured()) {
      const au = await D.authenticate(b.vid, b.token);
      if (!au.ok) return fail(res, au.status === 403 ? 403 : 401, 'auth');
      const ik = ipKey(req), day = dayTR(Date.now());
      const ok = (await D.limit('rn:vh:' + b.vid, num(process.env.KENT_RENDER_PER_HOUR, 10), 3600))
        && (await D.limit('rn:vd:' + b.vid + ':' + day, num(process.env.KENT_RENDER_PER_DAY, 30), 86400))
        && (await D.limit('rn:ip:' + ik, 30, 3600))
        && (await D.limit('rn:all:' + day, num(process.env.KENT_RENDER_DAILY, 300), 86400));
      if (!ok) return fail(res, 429, 'rate');
    }
    const img = decodeImage(b.image);
    if (!img) return fail(res, 400, 'image');
    const st = STYLES[b.style] || STYLES.gunduz;
    const user = String(b.prompt || '').replace(/[\u0000-\u001f]+/g, ' ').trim().slice(0, 600);
    const strength = Math.max(0.3, Math.min(0.95, Number(b.strength) || 0.75));
    const seed = Number.isInteger(b.seed) && b.seed > 0 && b.seed < 4294967294 ? b.seed : 0;

    const form = new FormData();
    form.append('image', new Blob([img.buf], { type: img.type }), 'view.' + img.type.split('/')[1]);
    form.append('prompt', BASE + ' ' + st.p + '.' + (user ? ' Details: ' + user : ''));
    form.append('negative_prompt', NEG);
    form.append('control_strength', String(strength));
    form.append('output_format', 'jpeg');
    form.append('style_preset', st.preset);
    if (seed) form.append('seed', String(seed));
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 55000);
    let r;
    try {
      r = await fetch(URL_, { method: 'POST', headers: { authorization: 'Bearer ' + process.env.STABILITY_API_KEY, accept: 'application/json', 'stability-client-id': 'archtools-kent-dokusu' }, body: form, signal: ctrl.signal });
    } finally { clearTimeout(t); }
    const j = await r.json().catch(() => ({}));
    if (r.status === 200 && j.image) return send(res, 200, { ok: true, image: 'data:image/jpeg;base64,' + j.image, seed: j.seed || null, filtered: j.finish_reason === 'CONTENT_FILTERED' });
    if (r.status === 403) return fail(res, 422, 'moderated');
    if (r.status === 400 || r.status === 413 || r.status === 422) return fail(res, 400, 'upstream_request');
    if (r.status === 429) return fail(res, 429, 'upstream_rate');
    if (r.status === 401 || r.status === 402) return fail(res, 503, 'render_unconfigured');
    return fail(res, 502, 'upstream');
  } catch (e) {
    return fail(res, e && e.name === 'AbortError' ? 504 : 502, 'upstream');
  }
};
module.exports.STYLES = STYLES;
module.exports.decodeImage = decodeImage;
