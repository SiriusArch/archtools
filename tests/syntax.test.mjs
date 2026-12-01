// Sözdizimi denetimi: her kaynak dosya ayrı ayrı ve yayındaki paketler (build.py çıktısı) derlenebilmeli.
// Paket, dosyaların sırayla birleştirilmesidir; bir dosyadaki hata sonraki bütün modülleri durdurur.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';

const classic = (dir) => (existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.js')).map((f) => join(dir, f)) : []);
const dirs = ['platform/src'].concat(readdirSync('modules').map((m) => join('modules', m, 'src')));

test('kaynak dosyalar (klasik betik) derlenir', () => {
  const files = dirs.flatMap(classic);
  assert.ok(files.length > 20);
  for (const f of files) assert.doesNotThrow(() => new vm.Script(readFileSync(f, 'utf8'), { filename: f }), f);
});

test('yayındaki paketler derlenir', () => {
  const pub = 'public/assets';
  if (!existsSync(pub)) return;
  const files = readdirSync(pub).filter((f) => /^(app|boot|admin|legal)\.[0-9a-f]+\.js$/.test(f));
  assert.ok(files.some((f) => f.startsWith('app.')), 'app paketi yok: python3 build.py');
  for (const f of files) assert.doesNotThrow(() => new vm.Script(readFileSync(join(pub, f), 'utf8'), { filename: f }), f);
});

test('motor kaynakları (ES modülü) derlenir', async () => {
  const dir = 'modules/kentdoku/engine/src';
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.js'))) {
    const src = readFileSync(join(dir, f), 'utf8').replace(/^\s*import[^;]*;\s*$/gm, '').replace(/^\s*export\s+\*\s+as\s+\w+\s+from[^;]*;\s*$/gm, '').replace(/^\s*export\s*\{[^}]*\}\s*from[^;]*;\s*$/gm, '').replace(/\bexport\s+(default\s+)?/g, '').replace(/import\.meta\.url/g, '""');
    assert.doesNotThrow(() => new vm.Script('(async () => {\n' + src + '\n})', { filename: f }), f);
  }
});
