// Kent Dokusu tasarım katmanı: geometri, üretim, otopark, gürültü, istatistik ve güneş hesapları (DOM gerekmez)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const ctx = { window: { App: {} }, Math, Date, Float32Array, Float64Array, Uint8Array, Map, Set, Array, Object, Number, String, JSON, Infinity, NaN, isFinite };
vm.createContext(ctx);
for (const f of ['modules/kentdoku/src/36-lib-kent-sun.js', 'modules/kentdoku/src/37-lib-kent-dsn.js']) vm.runInContext(readFileSync(f, 'utf8'), ctx, { filename: f });
const D = ctx.window.App.kentDsn, G = D.G, S = ctx.window.App.kentSun;

const rect = (w, h) => [[0, 0], [w, 0], [w, h], [0, h]];
const near = (a, b, tol) => Math.abs(a - b) <= tol;

test('geometri: alan, içe öteleme, kırpma', () => {
  assert.equal(G.area(rect(10, 20)), 200);
  assert.equal(JSON.stringify(G.inset(rect(10, 10), 2)), '[[2,2],[8,2],[8,8],[2,8]]');
  const c = G.clipConvex(rect(10, 10), G.rect(5, -5, 20, 5));
  assert.equal(G.area(c), 25);
  assert.equal(G.selfX([[0, 0], [10, 10], [10, 0], [0, 10]]), true);
});

test('üretim: her tipoloji bina üretir ve hedef emsale yaklaşır', () => {
  const zone = rect(160, 120);
  for (const t of ['lamel', 'L', 'U', 'O', 'nokta']) {
    const r = D.generate(zone, { typs: [t], far: 1.5, fmax: 12 });
    assert.ok(r.buildings.length > 0, t + ' bina üretmeli');
    for (const b of r.buildings) for (const q of b.pts) assert.ok(G.inside(q, [[-0.01, -0.01], [160.01, -0.01], [160.01, 120.01], [-0.01, 120.01]]), t + ' binası zonun içinde olmalı');
    assert.ok(r.report.far > 0.9 && r.report.far < 2.1, t + ' emsal ' + r.report.far);
  }
  const div = D.generate(rect(300, 260), { typs: ['lamel'], far: 2, divide: true, street: 12 });
  assert.ok(div.blocks.length >= 4, 'zon bloklara bölünmeli');
});

test('üretim: yükseklik sınırı aşılmaz', () => {
  const r = D.generate(rect(100, 100), { typs: ['nokta'], far: 6, fmax: 40, maxH: 30 });
  for (const b of r.buildings) assert.ok(D.heightOf(Object.assign({ gh: 4.5, fh: 3.1 }, b)) <= 30 + 3.1, 'yükseklik');
  assert.match(r.report.msg, /ulaşılamadı/);
});

test('tip plan: daire ve çekirdek', () => {
  const u = D.unitsOf({ pts: rect(60, 16), floors: 6, func: 'konut' }, D.typePlanDefaults(), D.targetsDefault().mix, D.UNIT_TYPES);
  assert.ok(u.units > 30 && u.units < 70, 'daire ' + u.units);
  assert.equal(u.cores, 2);
  const sum = Object.values(u.byType).reduce((a, b) => a + b, 0);
  assert.equal(sum, u.units);
});

test('otopark: yerleşimler ve açılar', () => {
  const lot = rect(60, 40);
  const cift = D.parkLayout(lot, { layout: 'cift' }).count, tek = D.parkLayout(lot, { layout: 'tek' }).count;
  assert.ok(cift > tek && tek === 24, 'tek sıra ' + tek + ', çift ' + cift);
  for (const q of D.parkLayout(lot, { layout: 'cevre', angle: 60 }).spots) for (const p of q) assert.ok(p[0] >= -1e-6 && p[0] <= 60 + 1e-6 && p[1] >= -1e-6 && p[1] <= 40 + 1e-6);
  assert.equal(D.parkCount({ pts: rect(50, 50), park: { kind: 'bodrum', levels: 2, perSpot: 25 } }), 200);
});

test('gürültü: trafik ve hız arttıkça mesafe büyür', () => {
  const a = D.noiseDist({ aadt: 5000, speed: 50 }), b = D.noiseDist({ aadt: 40000, speed: 90 });
  assert.ok(a > 10 && b > a, a + ' < ' + b);
  assert.ok(D.noiseAt(D.noiseDefaults(), 10) > D.noiseAt(D.noiseDefaults(), 100));
});

test('istatistik ve hedef denetimi', () => {
  const objs = [{ t: 'site', pts: rect(100, 100) }, { t: 'bld', pts: rect(20, 50), floors: 5, gh: 4.5, fh: 3.1, func: 'konut', lvl: 'basic' }, { t: 'park', pts: G.rect(50, 0, 100, 40) }];
  const s = D.stats(objs, {});
  assert.equal(s.siteArea, 10000); assert.equal(s.foot, 1000); assert.equal(s.gfa, 5000);
  assert.ok(near(s.far, 0.5, 1e-9) && near(s.scr, 0.1, 1e-9) && near(s.green, 0.2, 1e-9));
  const chk = D.checkTargets(s, D.targetsDefault());
  assert.equal(chk.find((c) => c.k === 'scr').ok, true);
  assert.equal(chk.find((c) => c.k === 'far').ok, false);
});

test('güneş: konum, gölge ve VSC', () => {
  const jun = S.pos(41.01, 28.97, S.utc({ y: 2026, m: 6, d: 21 }, 13.1, 3));
  assert.ok(near(jun.alt, 72.4, 1) && near(jun.az, 180, 10), 'haziran öğlen ' + jun.alt);
  const dec = S.pos(41.01, 28.97, S.utc({ y: 2026, m: 12, d: 21 }, 12, 3));
  assert.ok(near(dec.alt, 25, 1.5), 'aralık öğlen ' + dec.alt);
  // 30 m yüksek kutu, güneş güneyden 45°: gölge 30 m kuzeye uzanır
  const pcs = S.shadowPieces({ pts: rect(10, 10), z0: 0, z1: 30 }, { alt: 45, az: 180 });
  const ys = pcs.flat().map((q) => q[1]);
  assert.ok(near(Math.max(...ys), 40, 1e-6));
  assert.ok(near(S.vsc(S.horizon([0, 0], 1.5, [], 72), [0, -1]), 39.6, 0.6), 'engelsiz VSC');
  const wall = { pts: [[-50, -12], [50, -12], [50, -10], [-50, -10]], z0: 0, z1: 20 };
  assert.ok(S.vsc(S.horizon([0, 0], 1.5, [wall], 72), [0, -1]) < 15, 'karşı duvar VSC düşürür');
  const T = S.times(41, 29, { y: 2026, m: 3, d: 20 }, 6, 19, 0.5, 3);
  const g = { x0: -40, y0: -40, cell: 2, nx: 40, ny: 40 };
  const h = S.sunHoursGrid(g, [{ pts: rect(20, 20), z0: 0, z1: 30 }], T, 0.5);
  const at = (x, y) => h[Math.floor((y - g.y0) / 2) * g.nx + Math.floor((x - g.x0) / 2)];
  assert.ok(at(10, 25) < at(10, -5), 'binanın kuzeyi güneyinden az güneş alır');
});

test('hazır bina biçimleri: geçerli, kendini kesmeyen, kutuya sığan', () => {
  for (const s of D.SHAPES.filter((x) => x.fn)) {
    const r = D.shapeAt(s.id, [100, 50], 30, 20, 0.4);
    assert.ok(r.pts.length >= 3 && G.area(r.pts) > 50, s.id + ' alanı');
    assert.equal(G.selfX(r.pts), false, s.id + ' kendini kesmemeli');
    for (const hh of r.holes || []) for (const q of hh) assert.ok(G.inside(q, r.pts), s.id + ' avlusu içte');
  }
  const c = D.shapeAt('silindir', [0, 0], 20, 20, 0);
  assert.ok(near(G.area(c.pts), Math.PI * 100, 8), 'silindir ≈ πr²');
});

test('mıknatıs: köşe-köşe teması, aynı doğrultudaki kenarda bindirme bırakmaz', () => {
  const m = D.magnet([{ pts: [[29.4, -119.4], [48, -119.4], [48, -100.6], [29.4, -100.6]], closed: true }], [{ pts: [[0, -120], [30, -120], [30, -100], [0, -100]], closed: true }], 2);
  assert.equal(m.kind, 'v');
  assert.ok(near(29.4 + m.dx, 30, 1e-9) && near(-119.4 + m.dy, -120, 1e-9));
  assert.equal(D.magnet([{ pts: rect(10, 10), closed: true }], [{ pts: [[50, 50], [60, 50], [60, 60]], closed: true }], 2), null);
});

test('otopark: otomatik düzen elle seçilenlerden az yer vermez, yerler alan içinde', () => {
  const lot = [[0, 0], [62, 8], [55, 48], [-4, 40]];
  const auto = D.parkLayout(lot, Object.assign(D.parkDefaults(), { layout: 'oto' }));
  for (const lay of ['cift', 'tek', 'cevre']) assert.ok(auto.count >= D.parkLayout(lot, Object.assign(D.parkDefaults(), { layout: lay })).count, lay);
  assert.ok(auto.auto && auto.auto.angle && auto.auto.layout);
  for (const q of auto.spots) { const c = G.centroid(q); assert.ok(G.inside(c, G.ccw(lot))); }
});

test('güneş: arazide gölge yokuş aşağı uzar', () => {
  const pr = { pts: rect(10, 10), z0: 0, z1: 20, e: 100 };
  const s = { alt: 45, az: 180 }; // güney: gölge kuzeye
  const tip = (gz) => Math.max(...S.shadowPieces(pr, s, gz).flat().map((q) => q[1]));
  const flat = tip(() => 100), down = tip((q) => 100 - Math.max(0, q[1] - 10) * 0.3);
  assert.ok(near(flat, 30, 0.5), 'düzde 20 m');
  assert.ok(down > flat + 5, 'yokuş aşağı daha uzun: ' + down);
});

test('güneş: tepenin arkasındaki zemin akşam güneşi almaz', () => {
  const grid = { x0: 0, y0: 0, cell: 10, nx: 4, ny: 1 };
  const hill = (q) => (q[0] < -100 && q[0] > -400 ? 200 : 0); // batıda 200 m'lik sırt
  const evening = [{ alt: 10, az: 270 }], noon = [{ alt: 60, az: 180 }];
  assert.equal(S.sunHoursGrid(grid, [], evening, 1, hill)[0], 0, 'batı güneşi sırtın arkasında');
  assert.equal(S.sunHoursGrid(grid, [], noon, 1, hill)[0], 1, 'öğlen güneş alır');
  assert.equal(S.sunHoursGrid(grid, [], evening, 1, null)[0], 1, 'arazisiz hep güneş');
});

test('çekirdek: binanın içinde, kat sayısına göre asansör, elle sayı', () => {
  const b = (pts, f, x) => Object.assign({ t: 'bld', pts: pts, floors: f, lvl: 'basic' }, x || {});
  const lam = [[0, 0], [60, 0], [60, 14], [0, 14]];
  const c8 = D.coresOf(b(lam, 8));
  assert.equal(c8.length, 2);
  assert.equal(JSON.stringify(c8[0].mods.map((m) => m.kind)), '["stair","lift","wet"]');
  for (const c of c8) for (const q of c.pts) assert.ok(G.inside(q, [[-0.01, -0.01], [60.01, -0.01], [60.01, 14.01], [-0.01, 14.01]]));
  assert.equal(JSON.stringify(D.coresOf(b(lam, 3))[0].mods.map((m) => m.kind)), '["stair","wet"]');
  assert.equal(D.coresOf(b(lam, 8, { core: { n: 3 } })).length, 3);
  assert.equal(D.coresOf(b(lam, 8, { core: { n: -1 } })).length, 0);
  const A = D.shapeAt('avlu', [0, 0], 0, 0, 0), ca = D.coresOf(b(A.pts, 6, { holes: A.holes }));
  assert.ok(ca.length >= 1 && ca.every((c) => !c.pts.some((q) => G.inside(q, A.holes[0]))), 'avluya düşmez');
});

test('otopark: en çok araç önce, seçenekler kapasiteyi azaltır, yerler üst üste binmez', () => {
  const lot = [[0, 0], [60, 0], [60, 60], [0, 60]], strip = [[0, 0], [80, 0], [80, 9], [0, 9]];
  const minD = (sp) => { let m = Infinity; for (let i = 0; i < sp.length; i++) for (let j = i + 1; j < sp.length; j++) { const a = G.centroid(sp[i]), c = G.centroid(sp[j]); m = Math.min(m, Math.hypot(a[0] - c[0], a[1] - c[1])); } return m; };
  const full = D.parkLayout(lot, { layout: 'oto' });
  assert.equal(full.count, 168);
  const red = D.parkLayout(lot, { layout: 'oto', island: 6, acc: true, margin: 1.5 });
  assert.ok(red.count < full.count && red.islands.length > 0 && red.acc.length >= 1);
  assert.equal(D.parkLayout(lot, { layout: 'oto', cap: 50 }).count, 50);
  const s = D.parkLayout(strip, { layout: 'oto' });
  assert.equal(s.count, 32, 'dar şerit: tek sıra');
  assert.ok(minD(s.spots) >= 2.49 && minD(full.spots) >= 2.49, 'bindirme yok');
});
