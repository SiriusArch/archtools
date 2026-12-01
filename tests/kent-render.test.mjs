// /api/kent-render: yapılandırma, kimlik, görüntü denetimi ve Stability isteğinin biçimi (fetch taklit edilir; ağ yok)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const handler = require('../api/kent-render.js');

let last = null, next = { status: 200, body: { image: 'QUJD', seed: 42, finish_reason: 'SUCCESS' } };
globalThis.fetch = async (url, init) => { last = { url, init }; return { status: next.status, json: async () => next.body }; };

const PNG = 'data:image/png;base64,' + Buffer.alloc(600, 7).toString('base64');
function call(body, headers) {
  const raw = JSON.stringify(body);
  const req = { method: 'POST', headers: Object.assign({ 'x-at': '1', 'content-type': 'application/json', 'content-length': String(Buffer.byteLength(raw)), host: 'x' }, headers || {}), body, socket: { remoteAddress: '1.2.3.4' } };
  return new Promise((res) => { const r = { statusCode: 0, setHeader() {}, end(s) { res({ status: this.statusCode, body: JSON.parse(s) }); } }; handler(req, r); });
}

test('anahtar ve profil deposu yoksa kapalı', async () => {
  delete process.env.STABILITY_API_KEY; delete process.env.KENT_AI_OPEN; delete process.env.AT_STORE;
  assert.equal((await call({ image: PNG })).body.error, 'render_unconfigured');
  process.env.STABILITY_API_KEY = 'sk-test';
  assert.equal((await call({ image: PNG })).body.error, 'store_unavailable');
  process.env.AT_STORE = 'memory'; process.env.IP_SALT = 'x';
  assert.equal((await call({ image: PNG })).status, 401, 'kimlik zorunlu');
  delete process.env.AT_STORE;
});

test('Stability Structure isteği', async () => {
  process.env.KENT_AI_OPEN = '1';
  const r = await call({ image: PNG, prompt: 'tuğla cepheler', style: 'aksam', strength: 2, seed: 7 });
  assert.equal(r.status, 200);
  assert.equal(r.body.image, 'data:image/jpeg;base64,QUJD');
  assert.equal(r.body.seed, 42);
  assert.equal(last.url, 'https://api.stability.ai/v2beta/stable-image/control/structure');
  assert.equal(last.init.headers.authorization, 'Bearer sk-test');
  assert.equal(last.init.headers.accept, 'application/json');
  const f = last.init.body;
  assert.match(f.get('prompt'), /golden hour/); assert.match(f.get('prompt'), /tuğla cepheler/);
  assert.equal(f.get('control_strength'), '0.95', 'güç sınırlanır');
  assert.equal(f.get('output_format'), 'jpeg');
  assert.equal(f.get('style_preset'), 'photographic');
  assert.equal(f.get('seed'), '7');
  assert.ok(f.get('image') instanceof Blob);
});

test('denetimler ve hata eşlemesi', async () => {
  assert.equal((await call({ image: 'data:image/gif;base64,AAAA' })).body.error, 'image');
  assert.equal((await call({ image: PNG }, { 'content-length': String(5 * 1024 * 1024) })).status, 413);
  next = { status: 403, body: { name: 'content_moderation' } }; assert.equal((await call({ image: PNG })).body.error, 'moderated');
  next = { status: 400, body: {} }; assert.equal((await call({ image: PNG })).body.error, 'upstream_request');
  next = { status: 429, body: {} }; assert.equal((await call({ image: PNG })).body.error, 'upstream_rate');
  next = { status: 200, body: { image: 'QUJD', finish_reason: 'CONTENT_FILTERED' } }; assert.equal((await call({ image: PNG })).body.filtered, true);
});
