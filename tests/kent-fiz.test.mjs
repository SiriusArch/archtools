// Kent Dokusu fizibilitesi: maliyet motoru (building-design/38-lib-b-cost.js) Kent Dokusu özetiyle çalışır
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const ctx = { window: { App: {} }, Math, Date, JSON, Object, Array, Number, String, isFinite, Infinity, NaN, Set, Map };
vm.createContext(ctx);
vm.runInContext(readFileSync('modules/building-design/src/38-lib-b-cost.js', 'utf8'), ctx);
const C = ctx.window.App.cost;
const d = { parcelArea: 10800, built: 13944, basementArea: 0, floors: 7, height: 22.8, footprint: 2016, unitTotals: { total: 96, byType: { '1+1': 24, '2+1': 34, '3+1': 24, '4+1': 4, 'Stüdyo (1+0)': 10 }, grossSum: 8000, avgGross: 83 }, unitAreas: { '1+1': 60, '2+1': 95, '3+1': 125, '4+1': 160, 'Stüdyo (1+0)': 38 }, groundCommercialArea: 3360, parkingCap: 64, parkingNeed: 96, openArea: 8784, perimeter: 380, facadeArea: 8600 };

test('fizibilite: maliyet, gelir, kâr, nakit akışı ve duyarlılık hesaplanır', () => {
  const a = C.clamp({ land: { cost: 120e6 }, sales: { base: 85000 } }), r = C.compute(d, a);
  assert.ok(r.total > r.hard && r.hard > 0, 'toplam > yapım');
  assert.ok(Math.abs(r.profit - (r.revenue.net - r.total)) < 1, 'kâr = net gelir − maliyet');
  assert.ok(r.cash.net.length > 24 && r.irr > 0);
  assert.equal(r.revenue.rows.length, 5);
  const sen = C.sensitivity(d, a);
  assert.equal(sen.tornado.length, 6);
  assert.ok(sen.grid.margin[0][4] > sen.grid.margin[4][0], 'ucuz maliyet + yüksek fiyat daha kârlı');
  assert.ok(JSON.stringify(r.changed).includes('land'));
});
