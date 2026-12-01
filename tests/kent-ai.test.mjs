// /api/kent-ai: yapılandırma, kimlik / boyut denetimleri ve model çağrısının biçimi (SDK taklit edilir; ağ yok)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const sdkPath = require.resolve('@anthropic-ai/sdk');
let last = null;
class FakeAPIError extends Error { constructor(s) { super('x'); this.status = s; } }
class Fake {
  constructor(o) { this.opts = o; this.beta = { messages: { create: async (p) => { last = p; if (Fake.fail) throw new FakeAPIError(Fake.fail); return { content: [{ type: 'text', text: 'Merhaba' }], stop_reason: 'end_turn', model: p.model, usage: { input_tokens: 10, output_tokens: 2, cache_read_input_tokens: 0 } }; } } }; }
}
Fake.APIError = FakeAPIError;
require.cache[sdkPath] = { id: sdkPath, filename: sdkPath, loaded: true, exports: Object.assign(Fake, { default: Fake }) };

const handler = require('../api/kent-ai.js');

function call(body, headers) {
  const raw = JSON.stringify(body);
  const req = { method: 'POST', headers: Object.assign({ 'x-at': '1', 'content-type': 'application/json', 'content-length': String(Buffer.byteLength(raw)), host: 'x' }, headers || {}), body: body, socket: { remoteAddress: '1.2.3.4' } };
  return new Promise((res) => {
    const r = { statusCode: 0, headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(s) { res({ status: this.statusCode, body: JSON.parse(s) }); } };
    Promise.resolve(handler(req, r));
  });
}
const msgs = [{ role: 'user', content: [{ type: 'text', text: 'selam' }] }];

test('anahtar yoksa kapalı', async () => {
  delete process.env.ANTHROPIC_API_KEY;
  const r = await call({ messages: msgs });
  assert.equal(r.status, 503); assert.equal(r.body.error, 'ai_unconfigured');
});

test('profil deposu yoksa kapalı; yerelde KENT_AI_OPEN ile açılır', async () => {
  process.env.ANTHROPIC_API_KEY = 'test';
  delete process.env.KENT_AI_OPEN;
  for (const k of ['KV_REST_API_URL', 'KV_REST_API_TOKEN', 'UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN', 'AT_STORE']) delete process.env[k];
  let r = await call({ messages: msgs });
  assert.equal(r.status, 503); assert.equal(r.body.error, 'store_unavailable');
  process.env.KENT_AI_OPEN = '1';
  r = await call({ messages: msgs });
  assert.equal(r.status, 200);
  assert.equal(r.body.message.content[0].text, 'Merhaba');
});

test('model çağrısı: sabit model, sistem istemi, araçlar, yedek model', async () => {
  await call({ messages: msgs, model: 'başka', system: 'kötü', tools: [] });
  assert.equal(last.model, 'claude-opus-5-5');
  assert.match(last.system, /Kent Dokusu/);
  assert.ok(last.tools.length >= 10 && last.tools.some((t) => t.name === 'add_objects'));
  assert.deepEqual(last.betas, ['server-side-fallback-2026-07-01']);
  assert.equal(last.fallbacks, 'default');
  assert.equal(last.output_config.effort, 'medium');
  assert.equal(last.thinking, undefined);
});

test('konuşma denetimi', async () => {
  assert.equal((await call({ messages: [] })).status, 400);
  assert.equal((await call({ messages: [{ role: 'system', content: 'x' }] })).status, 400);
  assert.equal((await call({ messages: [{ role: 'user', content: [{ type: 'image', source: {} }] }] })).status, 400);
  assert.equal((await call({ messages: [{ role: 'user', content: 'a' }, { role: 'assistant', content: 'b' }] })).status, 400, 'son ileti kullanıcının olmalı');
  assert.equal((await call({ messages: msgs }, { 'x-at': '' })).status, 403, 'CSRF başlığı');
  assert.equal((await call({ messages: msgs }, { 'content-length': String(500 * 1024) })).status, 413);
  const ok = await call({ messages: [{ role: 'user', content: 'a' }, { role: 'assistant', content: [{ type: 'thinking', thinking: '', signature: 's' }, { type: 'tool_use', id: 't1', name: 'get_project', input: {} }] }, { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't1', content: '{}' }] }] });
  assert.equal(ok.status, 200, 'araç turu geçer');
  assert.equal(last.messages[1].content[0].type, 'thinking', 'asistan blokları değiştirilmeden iletilir');
});

test('üst akış hataları', async () => {
  Fake.fail = 429; assert.equal((await call({ messages: msgs })).body.error, 'upstream_rate');
  Fake.fail = 500; assert.equal((await call({ messages: msgs })).status, 502);
  Fake.fail = 0;
});

test('profil deposu varken ziyaretçi kimliği zorunlu', async () => {
  process.env.AT_STORE = 'memory'; process.env.IP_SALT = 'x';
  const r = await call({ messages: msgs });
  assert.equal(r.status, 401); assert.equal(r.body.error, 'auth');
  delete process.env.AT_STORE;
});
