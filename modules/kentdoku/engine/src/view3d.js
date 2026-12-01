// Kentdoku - 3B bağlam modeli (three.js)
// Model birimi metredir. x doğu, y yukarı, z güney.

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { OBJExporter } from 'three/addons/exporters/OBJExporter.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { STYLES, ROAD_W, PATH_CLASSES } from './styles.js';
import * as Terrain from './terrain.js';

/* ---------------- arazi ----------------
   ter.on iken zemin karoları yükseklik verisiyle kotlandırılır; bağlam ve tasarım nesneleri araziye oturur.
   Kotlar başlangıç noktasının (geo) kotuna göredir (z0), düşey abartma ter.exag. */
const ter = { on: false, exag: 1, z0: null, ver: 0 };
let terCb = null;
const KY0 = 110574;
const kxOf = (lat) => 111320 * Math.cos(lat * Math.PI / 180);
/** bağlam metresindeki noktanın göreli kotu (m); arazi kapalıysa ya da veri yoksa 0 */
export function tz(x, y) {
  if (!ter.on || !geo || ter.z0 == null) return 0;
  const e = Terrain.sample(geo.lat + y / KY0, geo.lon + x / kxOf(geo.lat));
  return e == null ? 0 : (e - ter.z0) * ter.exag;
}
// çokgenin oturma kotu: köşelerin en düşüğü (eğimde bina gömülür, havada kalmaz)
function baseOfRing(ring) {
  if (!ter.on) return 0;
  let m = Infinity; const step = Math.max(1, Math.floor(ring.length / 12));
  for (let i = 0; i < ring.length; i += step) m = Math.min(m, tz(ring[i][0], ring[i][1]));
  return isFinite(m) ? m : 0;
}
export const baseOf = baseOfRing;
// bağlam metresi kutusu için yükseklik karolarını indir
function ensureBox(x0, y0, x1, y1) {
  if (!ter.on || !geo) return Promise.resolve();
  const kx = kxOf(geo.lat), span = Math.max(x1 - x0, y1 - y0);
  return Terrain.ensure(geo.lon + x0 / kx, geo.lat + y0 / KY0, geo.lon + x1 / kx, geo.lat + y1 / KY0, span > 3000 ? 12 : 14);
}
export const ensureTerrain = ensureBox;
/** arazi aç / kapat, düşey abartma. Başlangıç kotu hazır olunca cb() çağrılır (istemci sahneyi yeniden kurar). */
export function setTerrain(o, cb) {
  ter.on = !!o.on; ter.exag = o.exag || 1; terCb = cb || terCb; ter.ver++;
  clearTiles();
  if (!ter.on || !geo) { tilesNow(); if (terCb) terCb(); return; }
  const v = ter.ver;
  ensureBox(-400, -400, 400, 400).then(() => {
    if (v !== ter.ver) return;
    const e = Terrain.sample(geo.lat, geo.lon);
    ter.z0 = e == null ? 0 : e;
    tilesNow();
    if (terCb) terCb();
  });
}
export const terrainOn = () => ter.on && ter.z0 != null;
export const terrainSample = Terrain.sample;
export const terrainEnsureLL = Terrain.ensure;
export const TERRAIN_SOURCE = Terrain.SOURCE;
// çizgiyi en çok d metrelik parçalara böl (arazide kotu izlesin)
function densify(pts, d, closed) {
  const out = [], n = closed ? pts.length : pts.length - 1;
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]), k = Math.max(1, Math.ceil(L / d));
    for (let j = 0; j < k; j++) out.push([a[0] + (b[0] - a[0]) * j / k, a[1] + (b[1] - a[1]) * j / k]);
  }
  if (!closed) out.push(pts[pts.length - 1]);
  return out;
}
// geometrinin her köşesini araziye oturt (y = kot + dy)
function drape(g, dy) {
  if (!ter.on) return g;
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, tz(p.getX(i), -p.getZ(i)) + dy);
  p.needsUpdate = true; g.computeVertexNormals();
  return g;
}

let renderer, scene, persp, ortho, camera, controls, container, model, sun, size = 1000, isOrtho = false, ro;
let streamMode = false;
const chunkGroups = new Map();

function cleanRing(ring) {
  const pts = ring.map(p => new THREE.Vector2(p[0], p[1]));
  if (pts.length > 1 && pts[0].equals(pts[pts.length - 1])) pts.pop();
  return pts;
}
function shapesOf(mp) {
  const out = [];
  for (const poly of mp) {
    const outer = cleanRing(poly[0]);
    if (outer.length < 3) continue;
    const s = new THREE.Shape(outer);
    for (let i = 1; i < poly.length; i++) {
      const hole = cleanRing(poly[i]);
      if (hole.length >= 3) s.holes.push(new THREE.Path(hole));
    }
    out.push(s);
  }
  return out;
}
function extrude(mp, height, base = 0) {
  const geos = [];
  for (const s of shapesOf(mp)) {
    try {
      const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(0.3, height - base), bevelEnabled: false });
      g.rotateX(-Math.PI / 2);
      if (base) g.translate(0, base, 0);
      geos.push(g);
    } catch (e) { /* bozuk geometri atlanır */ }
  }
  return geos;
}
function flat(mp, y) {
  const geos = [];
  for (const s of shapesOf(mp)) {
    try {
      const g = new THREE.ShapeGeometry(s);
      g.rotateX(-Math.PI / 2);
      g.translate(0, y, 0);
      geos.push(g);
    } catch (e) { /* atla */ }
  }
  return geos;
}
function ribbon(lines, y) {
  const pos = [], nor = [], uv = [];
  for (const { coords, width } of lines) {
    const hw = width / 2;
    for (let i = 0; i < coords.length - 1; i++) {
      const [ax, ay] = coords[i], [bx, by] = coords[i + 1];
      let dx = bx - ax, dy = by - ay;
      const len = Math.hypot(dx, dy);
      if (len < 0.01) continue;
      dx /= len; dy /= len;
      const ex = dx * hw * 0.5, ey = dy * hw * 0.5; // köşelerde boşluk kalmasın
      const px = -dy * hw, py = dx * hw;
      const A = [ax - ex + px, ay - ey + py], B = [ax - ex - px, ay - ey - py], C = [bx + ex - px, by + ey - py], D = [bx + ex + px, by + ey + py];
      for (const q of [A, B, C, A, C, D]) { pos.push(q[0], y, -q[1]); nor.push(0, 1, 0); uv.push(0, 0); }
    }
  }
  if (!pos.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return g;
}
function mesh(geos, color, name, opts = {}) {
  const list = geos.filter(Boolean);
  if (!list.length) return null;
  const g = list.length === 1 ? list[0] : mergeGeometries(list.map(x => (x.index ? x.toNonIndexed() : x)), false);
  list.forEach(x => x !== g && x.dispose());
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({
    color, roughness: 0.92, metalness: 0, side: opts.flat ? THREE.DoubleSide : THREE.FrontSide,
    polygonOffset: !!opts.flat, polygonOffsetFactor: opts.offset || 0, polygonOffsetUnits: opts.offset || 0
  }));
  m.name = name;
  m.castShadow = !opts.flat;
  m.receiveShadow = true;
  return m;
}

export function init(el) {
  if (renderer) { attach(el); return; }
  container = el;
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  el.appendChild(renderer.domElement);
  scene = new THREE.Scene();
  persp = new THREE.PerspectiveCamera(35, 1, 1, 50000);
  ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, -20000, 50000);
  scene.add(new THREE.HemisphereLight(0xffffff, 0xb8b2a6, 1.25));
  sun = new THREE.DirectionalLight(0xffffff, 2.1);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.6;
  scene.add(sun, sun.target);
  setCamera(false);
  ro = new ResizeObserver(resize);
  ro.observe(el);
  resize();
}

/** Görünüm DOM'dan çıkıp yeniden oluşturulduğunda tuvali yeni kapsayıcıya taşır */
export function attach(el) {
  if (!renderer || container === el) return;
  container = el;
  el.appendChild(renderer.domElement);
  if (ro) ro.disconnect();
  ro = new ResizeObserver(resize);
  ro.observe(el);
  resize();
}
export const ready = () => !!renderer;

function setCamera(o) {
  isOrtho = o;
  camera = o ? ortho : persp;
  if (controls) controls.dispose();
  controls = new OrbitControls(camera, renderer.domElement);
  controls.maxPolarAngle = Math.PI / 2 - 0.02;
  controls.addEventListener('change', render);
  controls.addEventListener('change', viewChanged);
  resetView();
}
export function setOrtho(o) { setCamera(o); }
export function resetView() {
  const d = size * 1.25;
  camera.position.set(d * 0.72, d * 0.62, d * 0.72);
  controls.target.set(0, 0, 0);
  if (isOrtho) { ortho.zoom = 1; }
  resize();
  controls.update();
  render();
}
function resize() {
  if (!container) return;
  const w = container.clientWidth || 800, h = container.clientHeight || 600;
  renderer.setSize(w, h, false);
  persp.aspect = w / h; persp.updateProjectionMatrix();
  const half = size * 0.78;
  ortho.left = -half * w / h; ortho.right = half * w / h; ortho.top = half; ortho.bottom = -half;
  ortho.updateProjectionMatrix();
  render();
}
const _v3 = new THREE.Vector3();
export function render() {
  if (!renderer || !camera) return;
  // tutamaç ve taslak noktaları: her biri kendi kamera uzaklığına göre ölçeklenir, ekranda hep ≈ 15 px görünür
  if (handleGroup || draftObj) {
    const H = renderer.domElement.clientHeight || 600, tf = 2 * Math.tan((camera.fov || 45) * Math.PI / 360);
    const wpp = (m) => (isOrtho ? (ortho.top - ortho.bottom) / ortho.zoom / H : camera.position.distanceTo(m.getWorldPosition(_v3)) * tf / H);
    [handleGroup, draftObj].forEach(g => g && g.children.forEach(m => { if (m.userData.hk) m.scale.setScalar(wpp(m) * 10 * (m.userData.sz || 1)); }));
  }
  renderer.render(scene, camera);
}

export function build(data, styleKey, skip) {
  const st = STYLES[styleKey] || STYLES.klasik;
  if (model) {
    scene.remove(model);
    model.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
  }
  model = new THREE.Group();
  model.name = 'Kentdoku';
  const { w, h } = data.meta;
  streamMode = !!data.meta.stream; dataMeta = data.meta;
  size = streamMode ? 1500 : Math.max(w, h);
  scene.background = null;
  chunkGroups.clear();
  if (streamMode) {
    scene.add(model);
    dsnGroup = null; simGroup = null;
    sun.position.set(-size * 0.55, size * 0.9, size * 0.35);
    resetView();
    tilesNow();
    return;
  }

  // serbest biçimli alan (meta.poly, yerel metre): zemin çokgen olarak yükseltilir; yoksa dikdörtgen kutu
  const polyGround = data.meta.poly && mesh(extrude([[data.meta.poly.concat([data.meta.poly[0]])]], 3), st.bg, 'Zemin');
  const ground = polyGround || new THREE.Mesh(new THREE.BoxGeometry(w, 3, h), new THREE.MeshStandardMaterial({ color: st.bg, roughness: 1, transparent: true, opacity: 0.55 }));
  ground.position.y = polyGround ? -3 : -1.5; ground.name = 'Zemin'; ground.receiveShadow = true;
  model.add(ground);

  if (ter.on) ground.visible = false;
  const add = m => m && model.add(m);
  if (ter.on) {
    // arazi: binalar kotlarına oturur; yeşil, su ve yollar harita karosunda görünür
    const bG = [];
    for (const b of data.buildings) if (!b.usesParts && !(skip && skip(b))) { const z = baseOfRing(b.mp[0][0]); extrude(b.mp, b.height).forEach(g => { g.translate(0, z, 0); bG.push(g); }); }
    for (const q of data.parts) if (!(skip && skip(q))) { const z = baseOfRing(q.mp[0][0]); extrude(q.mp, q.height, q.minHeight).forEach(g => { g.translate(0, z, 0); bG.push(g); }); }
    add(mesh(bG, st.b3, 'Binalar'));
    scene.add(model);
    dsnGroup = null; simGroup = null;
    sun.position.set(-size * 0.55, size * 0.9, size * 0.35);
    sun.target.position.set(0, 0, 0);
    const sc0 = sun.shadow.camera, e0 = size * 0.8;
    sc0.left = -e0; sc0.right = e0; sc0.top = e0; sc0.bottom = -e0; sc0.near = 1; sc0.far = size * 3;
    sc0.updateProjectionMatrix();
    resetView(); tilesNow();
    return;
  }
  add(mesh(data.green.filter(f => f.kind === 'tarim').flatMap(f => flat(f.mp, 0.02)), st.farm, 'Tarim', { flat: true, offset: -1 }));
  add(mesh(data.green.filter(f => f.kind !== 'tarim').flatMap(f => flat(f.mp, 0.04)), st.green, 'Yesil_Alan', { flat: true, offset: -2 }));
  add(mesh(data.water.flatMap(f => flat(f.mp, 0.06)), st.water, 'Su', { flat: true, offset: -3 }));

  const roadLines = data.roads.filter(r => r.subtype === 'road' && !PATH_CLASSES.has(r.cls)).map(r => ({ coords: r.coords, width: ROAD_W[r.cls] || 4 }));
  const roadColor = st.road.toUpperCase() === st.bg.toUpperCase() || st.road === '#FFFFFF' && st.bg === '#FFFFFF' ? st.casing : st.road;
  add(mesh([ribbon(roadLines, 0.09)], roadColor === st.bg ? '#CFCFCF' : roadColor, 'Yollar', { flat: true, offset: -4 }));
  const pathLines = data.roads.filter(r => r.subtype === 'road' && PATH_CLASSES.has(r.cls)).map(r => ({ coords: r.coords, width: 1.4 }));
  add(mesh([ribbon(pathLines, 0.08)], st.path, 'Yaya_Yollari', { flat: true, offset: -4 }));
  const railLines = data.roads.filter(r => r.subtype === 'rail').map(r => ({ coords: r.coords, width: 2 }));
  add(mesh([ribbon(railLines, 0.11)], st.rail, 'Rayli_Sistem', { flat: true, offset: -5 }));

  const bGeos = [];
  for (const b of data.buildings) if (!b.usesParts && !(skip && skip(b))) bGeos.push(...extrude(b.mp, b.height));
  for (const p of data.parts) if (!(skip && skip(p))) bGeos.push(...extrude(p.mp, p.height, p.minHeight));
  add(mesh(bGeos, st.b3, 'Binalar'));

  scene.add(model);
  dsnGroup = null; simGroup = null;
  sun.position.set(-size * 0.55, size * 0.9, size * 0.35);
  sun.target.position.set(0, 0, 0);
  const sc = sun.shadow.camera, e = size * 0.8;
  sc.left = -e; sc.right = e; sc.top = e; sc.bottom = -e; sc.near = 1; sc.far = size * 3;
  sc.updateProjectionMatrix();
  resetView();
  tilesNow();
}

/* arazi açıkken dışa aktarımda düz zemin kutusu yerine kotlu arazi ağı ('Arazi'):
   sınırlı alanda alan boyunca, sınırsız kipte görünen bölgede (en çok 3 km), ≈ 250 × 250 ızgara */
let dataMeta = null;
function terrainMesh() {
  let x0, y0, x1, y1;
  if (dataMeta && !dataMeta.stream) { x0 = -dataMeta.w / 2; x1 = dataMeta.w / 2; y0 = -dataMeta.h / 2; y1 = dataMeta.h / 2; }
  else { const vi = viewInfo(), r = Math.min(1500, Math.max(150, vi ? vi.r : 500)); x0 = (vi ? vi.x : 0) - r; x1 = (vi ? vi.x : 0) + r; y0 = (vi ? vi.y : 0) - r; y1 = (vi ? vi.y : 0) + r; }
  const cell = Math.max(2, Math.max(x1 - x0, y1 - y0) / 250), nx = Math.round((x1 - x0) / cell), ny = Math.round((y1 - y0) / cell);
  const g = new THREE.PlaneGeometry(x1 - x0, y1 - y0, nx, ny), pa = g.attributes.position, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  for (let i = 0; i < pa.count; i++) pa.setZ(i, tz(cx + pa.getX(i), cy + pa.getY(i)) - 0.05);
  g.rotateX(-Math.PI / 2); g.translate(cx, 0, -cy); g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0xd9d4c7, roughness: 1 }));
  m.name = 'Arazi';
  return m;
}
function withTerrain(fn) {
  if (!ter.on || ter.z0 == null || !model) return fn();
  const z = model.getObjectByName('Zemin'), t = terrainMesh();
  if (z) model.remove(z);
  model.add(t);
  const done = () => { model.remove(t); t.geometry.dispose(); t.material.dispose(); if (z) model.add(z); };
  try { const r = fn(); if (r && r.then) return r.then((v) => { done(); return v; }, (e) => { done(); throw e; }); done(); return r; } catch (e) { done(); throw e; }
}
export function exportOBJ() {
  return withTerrain(() => new OBJExporter().parse(model));
}
export function exportGLB() {
  return withTerrain(() => new Promise((res, rej) => new GLTFExporter().parse(model, r => res(r), e => rej(e), { binary: true })));
}
/** 3B baskı için: yalnızca zemin ve binalar, ikili STL (birim metre) */
export async function exportSTL() {
  const { STLExporter } = await import('three/addons/exporters/STLExporter.js');
  const g = new THREE.Group();
  const T = ter.on && ter.z0 != null ? terrainMesh() : null;
  if (T) g.add(T);
  for (const o of model.children) if ((o.name === 'Zemin' && !T) || o.name === 'Binalar') g.add(o.clone());
  g.updateMatrixWorld(true);
  return new STLExporter().parse(g, { binary: true });
}
export function snapshot() {
  render();
  return renderer.domElement.toDataURL('image/png');
}

/* ==========================================================================
   Tasarım katmanı: senaryo nesneleri (bina, çatı, park, otopark, yol, ağaç, sınır), güneş ve simülasyon
   Koordinatlar bağlam verisinin yerel metresidir (x doğu, y kuzey); sahnede z = −y.
   p = { objs: [...] (zaten bağlam koordinatında), colorOf(o) → '#rrggbb', heightOf(o) → m, parkSpots(o) → [quad…], treePts(o) → [[x,y]…] }
   ========================================================================== */
let dsnGroup = null, simGroup = null;
function disposeGroup(g) { if (!g) return; g.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { if (m.map) m.map.dispose(); m.dispose(); }); }); if (g.parent) g.parent.remove(g); }
function lineObj(pts, y, color, closed, dashed) {
  const P = ter.on ? densify(pts, 10, closed) : pts;
  const v = P.map(q => new THREE.Vector3(q[0], y + tz(q[0], q[1]), -q[1]));
  if (closed && v.length) v.push(v[0].clone());
  const g = new THREE.BufferGeometry().setFromPoints(v);
  const m = dashed ? new THREE.LineDashedMaterial({ color, dashSize: 4, gapSize: 2.5 }) : new THREE.LineBasicMaterial({ color });
  const l = new THREE.Line(g, m);
  if (dashed) l.computeLineDistances();
  return l;
}
// yönlü çerçeve (en uzun kenar) — çatı için
function frameOf(pts) {
  let best = 0, ang = 0;
  for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L > best) { best = L; ang = Math.atan2(b[1] - a[1], b[0] - a[0]); } }
  const c = Math.cos(-ang), s = Math.sin(-ang);
  const loc = pts.map(q => [q[0] * c - q[1] * s, q[0] * s + q[1] * c]);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const q of loc) { x0 = Math.min(x0, q[0]); y0 = Math.min(y0, q[1]); x1 = Math.max(x1, q[0]); y1 = Math.max(y1, q[1]); }
  const cw = Math.cos(ang), sw = Math.sin(ang), toW = q => [q[0] * cw - q[1] * sw, q[0] * sw + q[1] * cw];
  return { x0, y0, x1, y1, toW };
}
// beşik ya da tek eğimli çatı: ayak izinin yönlü dikdörtgeni üzerinde
function roofGeo(o, base) {
  const f = frameOf(o.pts), d = f.y1 - f.y0, pitch = (o.pitch || 30) * Math.PI / 180;
  const W = (q, z) => { const w = f.toW(q); return [w[0], z, -w[1]]; };
  const P = [];
  const tri = (a, b, c) => P.push(...a, ...b, ...c);
  const quad = (a, b, c, e) => { tri(a, b, c); tri(a, c, e); };
  if (o.roof === 'gable') {
    const hr = Math.tan(pitch) * d / 2, ym = (f.y0 + f.y1) / 2;
    const A = W([f.x0, f.y0], base), B = W([f.x1, f.y0], base), C = W([f.x1, f.y1], base), E = W([f.x0, f.y1], base);
    const R0 = W([f.x0, ym], base + hr), R1 = W([f.x1, ym], base + hr);
    quad(A, B, R1, R0); quad(C, E, R0, R1); tri(B, C, R1); tri(E, A, R0);
  } else {
    const hr = Math.tan(pitch) * d, lo = o.flip ? f.y1 : f.y0, hi = o.flip ? f.y0 : f.y1;
    const A = W([f.x0, lo], base), B = W([f.x1, lo], base), C = W([f.x1, hi], base + hr), E = W([f.x0, hi], base + hr);
    const C0 = W([f.x1, hi], base), E0 = W([f.x0, hi], base);
    quad(A, B, C, E); quad(C0, E0, E, C); tri(B, C0, C); tri(E0, A, E);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.computeVertexNormals();
  return g;
}
const SLAB = 0.35;
const CORE_COL = { stair: '#D8D6D0', lift: '#A9B3C2', wet: '#B5D3E4' };
// halkayı d metre dışa (d < 0: içe) öteler (köşede gönye, en çok 3 kat)
function offsetRing(r, d) {
  let a2 = 0; for (let i = 0; i < r.length; i++) { const q = r[i], w = r[(i + 1) % r.length]; a2 += q[0] * w[1] - w[0] * q[1]; }
  const sg = a2 > 0 ? 1 : -1, n = r.length, out = [];
  for (let i = 0; i < n; i++) {
    const p0 = r[(i + n - 1) % n], p1 = r[i], p2 = r[(i + 1) % n];
    const e1 = [p1[0] - p0[0], p1[1] - p0[1]], e2 = [p2[0] - p1[0], p2[1] - p1[1]], l1 = Math.hypot(e1[0], e1[1]) || 1, l2 = Math.hypot(e2[0], e2[1]) || 1;
    const n1 = [e1[1] / l1 * sg, -e1[0] / l1 * sg], n2 = [e2[1] / l2 * sg, -e2[0] / l2 * sg];
    let mx = n1[0] + n2[0], my = n1[1] + n2[1]; const ml = Math.hypot(mx, my) || 1; mx /= ml; my /= ml;
    const k = Math.min(3, 1 / Math.max(0.33, mx * n1[0] + my * n1[1]));
    out.push([p1[0] + mx * d * k, p1[1] + my * d * k]);
  }
  return out;
}
// halka boyunca z..z+SLAB şerit (iki üçgen / kenar) → düz konum dizisine eklenir
function bandQuads(r, z, out) {
  for (let i = 0; i < r.length; i++) {
    const a = r[i], b = r[(i + 1) % r.length], z1 = z + SLAB;
    out.push(a[0], z, -a[1], b[0], z, -b[1], b[0], z1, -b[1], a[0], z, -a[1], b[0], z1, -b[1], a[0], z1, -a[1]);
  }
}
function mat(color, o = {}) {
  return new THREE.MeshStandardMaterial(Object.assign({ color, roughness: 0.85, metalness: 0, side: THREE.DoubleSide }, o));
}
/* canlı sürükleme: p.live (sürüklenen kimlikler) verilince sabit nesneler bir kez kurulur (p.staticKey değişmedikçe),
   her karede yalnızca sürüklenen nesneler yeniden kurulur. Sürükleme bitince tam kurulum. */
let liveStatic = null, liveGroup = null;
export function buildDesign(p) {
  if (!model) return;
  if (liveGroup && liveGroup.parent !== model) liveGroup = null;
  if (dsnGroup && dsnGroup.parent !== model) { dsnGroup = null; liveStatic = null; }
  if (p && p.live && p.live.length) {
    const live = new Set(p.live), stObjs = p.objs.filter(o => !live.has(o.id)), lvObjs = p.objs.filter(o => live.has(o.id));
    if (!liveStatic || liveStatic.key !== p.staticKey || !dsnGroup) {
      if (liveGroup) { disposeGroup(liveGroup); liveGroup = null; }
      buildDesignNow(Object.assign({}, p, { objs: stObjs }));
      liveStatic = { key: p.staticKey };
    }
    const st = dsnGroup;
    dsnGroup = liveGroup; buildDesignNow(Object.assign({}, p, { objs: lvObjs })); liveGroup = dsnGroup; if (liveGroup) liveGroup.name = 'Tasarim_Canli';
    dsnGroup = st;
    render();
    return;
  }
  if (liveGroup) { disposeGroup(liveGroup); liveGroup = null; }
  liveStatic = null;
  if (ter.on && p && p.objs && p.objs.length) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    p.objs.forEach(o => (o.pts || []).forEach(q => { x0 = Math.min(x0, q[0]); y0 = Math.min(y0, q[1]); x1 = Math.max(x1, q[0]); y1 = Math.max(y1, q[1]); }));
    const lat0 = geo ? geo.lat : 0;
    if (geo && isFinite(x0) && !(Terrain.has(geo.lat + y0 / KY0, geo.lon + x0 / kxOf(lat0)) && Terrain.has(geo.lat + y1 / KY0, geo.lon + x1 / kxOf(lat0)))) {
      const tok = buildDesign.tok = Symbol('d');
      ensureBox(x0 - 20, y0 - 20, x1 + 20, y1 + 20).then(() => { if (buildDesign.tok === tok) buildDesignNow(p); });
      return;
    }
  }
  buildDesignNow(p);
}
function buildDesignNow(p) {
  if (!model) return;
  disposeGroup(dsnGroup);
  dsnGroup = new THREE.Group();
  dsnGroup.name = 'Tasarim';
  const objs = (p && p.objs) || [], sel = new Set((p && p.sel) || []);
  const tag = (m, o) => { m.userData.id = o.id; return m; };
  const flatOne = (o, y, color, name, off, opacity) => {
    try {
      const ring = ter.on ? densify(o.pts, 12, true) : o.pts;
      const sh = new THREE.Shape(ring.map(q => new THREE.Vector2(q[0], q[1])));
      (o.holes || []).forEach(hh => sh.holes.push(new THREE.Path(hh.map(q => new THREE.Vector2(q[0], q[1])))));
      const g = new THREE.ShapeGeometry(sh); g.rotateX(-Math.PI / 2); g.translate(0, y, 0);
      drape(g, y + 0.35);
      const m = new THREE.Mesh(g, mat(sel.has(o.id) ? '#9DB6EE' : color, { polygonOffset: true, polygonOffsetFactor: off, polygonOffsetUnits: off, transparent: opacity < 1, opacity: opacity }));
      m.name = name; m.receiveShadow = true;
      dsnGroup.add(tag(m, o));
    } catch (e) { /* bozuk çokgen atlanır */ }
  };
  objs.filter(o => o.t === 'zone').forEach(o => flatOne(o, 0.1, '#F2E2B5', 'Tasarim_Zon', -5, 0.55));
  objs.filter(o => o.t === 'stat').forEach(o => flatOne(o, 0.11, '#C9D6F5', 'Tasarim_IstatistikZonu', -5, 0.35));
  objs.filter(o => o.t === 'parking').forEach(o => flatOne(o, 0.13, '#C9C9C6', 'Tasarim_Otopark', -6, 1));
  objs.filter(o => o.t === 'park').forEach(o => flatOne(o, 0.14, '#A9CB92', 'Tasarim_Park', -7, 1));
  objs.filter(o => o.t === 'road').forEach(o => { const g = ribbon([{ coords: ter.on ? densify(o.pts, 8, false) : o.pts, width: o.width || 7 }], 0.16); if (g) drape(g, 0.5); if (g) { const m = new THREE.Mesh(g, mat(sel.has(o.id) ? '#8FA6D8' : '#9A9A97', { polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -8 })); m.name = 'Tasarim_Yol'; m.receiveShadow = true; dsnGroup.add(tag(m, o)); } });
  // park yeri çizgileri
  const spotPts = [];
  objs.filter(o => o.t === 'parking').forEach(o => (p.parkSpots ? p.parkSpots(o) : []).forEach(q => { for (let i = 0; i < q.length; i++) { const a = q[i], b = q[(i + 1) % q.length]; spotPts.push(new THREE.Vector3(a[0], 0.6 + tz(a[0], a[1]), -a[1]), new THREE.Vector3(b[0], 0.6 + tz(b[0], b[1]), -b[1])); } }));
  if (spotPts.length) { const l = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(spotPts), new THREE.LineBasicMaterial({ color: 0xffffff })); l.name = 'Tasarim_ParkYeri'; dsnGroup.add(l); }
  // otopark ağaç adaları: yeşil zemin
  if (p.parkIslands) objs.filter(o => o.t === 'parking').forEach(o => p.parkIslands(o).forEach(q => { flatOne({ id: o.id, pts: q }, 0.2, '#8DB87A', 'Tasarim_Otopark_Ada', -8, 1); }));
  // binalar: her bina ayrı ağ (seçilebilir); kat bantları birleşik
  const bands = [];
  objs.filter(o => o.t === 'bld').forEach(o => {
    const f = Math.max(1, o.floors || 1), gh = o.gh || 4.5, fh = o.fh || 3.1, wallH = gh + (f - 1) * fh;
    const mp = [[o.pts.concat([o.pts[0]])].concat((o.holes || []).map(hh => hh.concat([hh[0]])))];
    const col = sel.has(o.id) ? '#9DB6EE' : (p.colorOf ? p.colorOf(o) : '#E9C46A');
    const z0 = baseOfRing(o.pts), geos = extrude(mp, wallH);
    if (z0) geos.forEach(g => g.translate(0, z0, 0));
    if (geos.length) {
      const g = geos.length === 1 ? geos[0] : mergeGeometries(geos.map(x => (x.index ? x.toNonIndexed() : x)), false);
      const m = new THREE.Mesh(g, mat(col, { side: THREE.FrontSide, transparent: o.lvl === 'volume', opacity: o.lvl === 'volume' ? 0.85 : 1 }));
      m.name = 'Tasarim_Binalar'; m.castShadow = true; m.receiveShadow = true;
      dsnGroup.add(tag(m, o));
    }
    if (o.roof && o.roof !== 'flat') { const m = new THREE.Mesh(roofGeo(o, wallH + z0), mat(col)); m.name = 'Tasarim_Cati'; m.castShadow = true; m.receiveShadow = true; dsnGroup.add(tag(m, o)); }
    // kat bantları (döşeme alınları): cephenin 8 cm dışında 0,35 m yüksekliğinde açık renkli şerit; düz çatıda parapet bandı da
    if (o.lvl !== 'volume' && o.lvl !== 'context') {
      const lv = []; for (let k = 1; k < f; k++) lv.push(z0 + gh + (k - 1) * fh);
      if (!o.roof || o.roof === 'flat') lv.push(z0 + wallH - SLAB);
      [o.pts].concat(o.holes || []).forEach((r, ri) => { const rr = offsetRing(r, ri === 0 ? 0.08 : -0.08); lv.forEach(z => bandQuads(rr, z, bands)); });
    }
    // çekirdek modülleri: çatıdan taşan merdiven / asansör kulesi ve tesisat şaftı (renkli, modüler)
    if (p.coresOf) p.coresOf(o).forEach(c => c.mods.forEach(md => {
      const rise = md.kind === 'lift' ? 3.8 : md.kind === 'stair' ? 3.2 : 1.4, top = z0 + wallH;
      extrude([[md.pts.concat([md.pts[0]])]], top + rise, top - 0.05).forEach(g => { const m = new THREE.Mesh(g, mat(CORE_COL[md.kind] || '#D8D6D0', { side: THREE.FrontSide })); m.name = 'Tasarim_Cekirdek_' + md.kind; m.castShadow = true; m.receiveShadow = true; dsnGroup.add(tag(m, o)); });
    }));
  });
  if (bands.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(bands, 3)); g.computeVertexNormals(); const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0xf4f2ec, roughness: 0.9, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 })); m.name = 'Tasarim_KatBantlari'; m.receiveShadow = true; dsnGroup.add(m); }
  // ağaçlar: nesne başına örnekli ağ (tek ağaç ve ağaç dizisi seçilebilir)
  const crown = new THREE.IcosahedronGeometry(1, 1), trunk = new THREE.CylinderGeometry(0.12, 0.18, 1, 6);
  objs.filter(o => o.t === 'tree' || o.t === 'treeline').forEach(o => {
    const pts = o.t === 'tree' ? [o.pts[0]] : (p.treePts ? p.treePts(o) : []);
    if (!pts.length) return;
    const on = sel.has(o.id);
    const ic = new THREE.InstancedMesh(crown, mat(on ? '#7FA0E8' : '#6E9B5A', { side: THREE.FrontSide, flatShading: true }), pts.length);
    const it = new THREE.InstancedMesh(trunk, mat('#7A5C44', { side: THREE.FrontSide }), pts.length);
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), T = new THREE.Vector3(), h = o.h || 8, r = h * 0.32;
    pts.forEach((q, i) => { const b0 = tz(q[0], q[1]); M.compose(T.set(q[0], b0 + h - r, -q[1]), Q, S.set(r, r * 1.05, r)); ic.setMatrixAt(i, M); M.compose(T.set(q[0], b0 + (h - r) / 2, -q[1]), Q, S.set(1, h - r, 1)); it.setMatrixAt(i, M); });
    ic.castShadow = it.castShadow = true; ic.name = 'Tasarim_Agac_Tac'; it.name = 'Tasarim_Agac_Govde';
    dsnGroup.add(tag(ic, o), tag(it, o));
  });
  // sınırlar
  objs.filter(o => o.t === 'site').forEach(o => { const l = lineObj(o.pts, 0.6, sel.has(o.id) ? 0x2f62d9 : 0x17181b, true, true); l.name = 'Tasarim_Sinir'; dsnGroup.add(tag(l, o)); });
  objs.filter(o => o.t === 'stat').forEach(o => { const l = lineObj(o.pts, 0.5, 0x2f62d9, true, true); l.name = 'Tasarim_IstatistikZonu'; dsnGroup.add(l); });
  objs.filter(o => o.t === 'demo').forEach(o => { const l = lineObj(o.pts, 0.5, 0xc03a22, true, true); l.name = 'Tasarim_Yikim'; dsnGroup.add(tag(l, o)); });
  model.add(dsnGroup);
  render();
}

/* ---------------- bağlam parçaları (sınırsız kip) ---------------- */
export function addChunk(key, d, styleKey, skip) {
  if (!model) return;
  if (ter.on && d.box) {
    const tok = (addChunk.tok = addChunk.tok || {})[key] = Symbol(key);
    ensureBox(d.box[0], d.box[1], d.box[2], d.box[3]).then(() => { if (addChunk.tok[key] === tok) addChunkNow(key, d, styleKey, skip); });
    return;
  }
  addChunkNow(key, d, styleKey, skip);
}
function addChunkNow(key, d, styleKey, skip) {
  if (!model) return;
  dropChunk(key);
  const st = STYLES[styleKey] || STYLES.klasik;
  const g = new THREE.Group(); g.name = 'Baglam_' + key;
  const add = m => m && g.add(m);
  if (!ter.on) {
    add(mesh(d.green.filter(f => f.kind !== 'tarim').flatMap(f => flat(f.mp, 0.04)), st.green, 'Yesil_Alan', { flat: true, offset: -2 }));
    add(mesh(d.water.flatMap(f => flat(f.mp, 0.06)), st.water, 'Su', { flat: true, offset: -3 }));
  }
  const bGeos = [];
  for (const b of d.buildings) if (!b.usesParts && !(skip && skip(b))) { const z = baseOfRing(b.mp[0][0]); extrude(b.mp, b.height).forEach(g => { if (z) g.translate(0, z, 0); bGeos.push(g); }); }
  for (const q of d.parts) if (!(skip && skip(q))) { const z = baseOfRing(q.mp[0][0]); extrude(q.mp, q.height, q.minHeight).forEach(g => { if (z) g.translate(0, z, 0); bGeos.push(g); }); }
  add(mesh(bGeos, st.b3, 'Binalar'));
  chunkGroups.set(key, g);
  model.add(g);
  render();
}
export function dropChunk(key) { if (addChunk.tok) delete addChunk.tok[key]; const g = chunkGroups.get(key); if (g) { disposeGroup(g); chunkGroups.delete(key); render(); } }
export const chunkKeys = () => Array.from(chunkGroups.keys());

/* ---------------- harita karoları (zemin) ---------------- */
const ESRI3 = 'https://server.arcgisonline.com/ArcGIS/rest/services/';
let geo = null, tileGroup = null, tileT = null;
const tileMeshes = new Map(), texLoader = new THREE.TextureLoader();
texLoader.setCrossOrigin('anonymous');
const lon2t = (lon, z) => (lon + 180) / 360 * 2 ** z;
const lat2t = (lat, z) => { const r = lat * Math.PI / 180; return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * 2 ** z; };
const t2lon = (x, z) => x / 2 ** z * 360 - 180;
const t2lat = (y, z) => Math.atan(Math.sinh(Math.PI * (1 - 2 * y / 2 ** z))) * 180 / Math.PI;
/** zemin altlığı: o = { lat, lon } (bağlam koordinatlarının başlangıcı), base: sokak · uydu · yok */
export function setGeo(o) { geo = o; tilesNow(); }
const SHADOW_MAT = new THREE.ShadowMaterial({ opacity: 0.32, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
function tilesNow() { clearTimeout(tileT); tileT = setTimeout(updateTiles, 60); }
function clearTiles() { tileMeshes.forEach((m) => { if (tileGroup) tileGroup.remove(m); m.geometry.dispose(); if (m.material.map) m.material.map.dispose(); m.material.dispose(); }); tileMeshes.clear(); }
function viewChanged() { tilesNow(); if (viewCb) viewCb(); }
let viewCb = null;
export function onView(fn) { viewCb = fn; }
/** görünen alanın kabaca yarıçapı ve merkezi (bağlam metresi; y kuzey) */
export function viewInfo() {
  if (!controls) return null;
  const t = controls.target, d = camera.position.distanceTo(t);
  return { x: t.x, y: -t.z, r: isOrtho ? (ortho.top - ortho.bottom) / ortho.zoom : d * 1.6, d: d };
}
function updateTiles() {
  if (!scene || !geo || !controls) return;
  if (!tileGroup) { tileGroup = new THREE.Group(); tileGroup.name = 'Altlik'; scene.add(tileGroup); }
  if (ter.on && !updateTiles.busy) {
    // önce yükseklik karoları: görünen alanın kotları hazır olunca karo ağları kurulur
    const vi0 = viewInfo(), R0 = Math.min(6000, Math.max(200, vi0.r));
    updateTiles.busy = true;
    ensureBox(vi0.x - R0, vi0.y - R0, vi0.x + R0, vi0.y + R0).then(() => { updateTiles.busy = false; updateTilesNow(); }, () => { updateTiles.busy = false; });
    return;
  }
  updateTilesNow();
}
function updateTilesNow() {
  if (!scene || !geo || !controls || !tileGroup) return;
  if (geo.base === 'yok' && !ter.on) { clearTiles(); render(); return; }
  const vi = viewInfo(), kx = 111320 * Math.cos(geo.lat * Math.PI / 180), KY0 = 110574;
  const R = Math.min(6000, Math.max(200, vi.r));
  // çözünürlük: görünen yarıçapa göre (~ 8 karo boyu)
  let z = Math.round(Math.log2(156543.03 * Math.cos(geo.lat * Math.PI / 180) * 4096 / (R * 2)));
  z = Math.max(10, Math.min(18, z));
  const lonA = geo.lon + (vi.x - R) / kx, lonB = geo.lon + (vi.x + R) / kx, latA = geo.lat + (vi.y - R) / KY0, latB = geo.lat + (vi.y + R) / KY0;
  let x0, x1, y0, y1;
  for (;;) { x0 = Math.floor(lon2t(lonA, z)); x1 = Math.floor(lon2t(lonB, z)); y0 = Math.floor(lat2t(latB, z)); y1 = Math.floor(lat2t(latA, z)); if ((x1 - x0 + 1) * (y1 - y0 + 1) <= 64 || z <= 10) break; z--; }
  const svc = geo.base === 'uydu' ? 'World_Imagery' : 'World_Street_Map', kp = (geo.base === 'yok' ? 'Gri' : svc) + (ter.on ? '_t' + ter.ver : ''), keep = new Set();
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) {
    const key = kp + '/' + z + '/' + y + '/' + x;
    keep.add(key);
    if (tileMeshes.has(key)) continue;
    const ax = (t2lon(x, z) - geo.lon) * kx, bx = (t2lon(x + 1, z) - geo.lon) * kx, ay = (t2lat(y, z) - geo.lat) * KY0, by = (t2lat(y + 1, z) - geo.lat) * KY0;
    const seg = ter.on ? 24 : 1, pg = new THREE.PlaneGeometry(bx - ax, ay - by, seg, seg);
    if (ter.on) { const pa = pg.attributes.position, cx0 = (ax + bx) / 2, cy0 = (ay + by) / 2; for (let i = 0; i < pa.count; i++) pa.setZ(i, tz(cx0 + pa.getX(i), cy0 + pa.getY(i))); pa.needsUpdate = true; pg.computeVertexNormals(); }
    const m = new THREE.Mesh(pg, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: !!ter.on, polygonOffset: true, polygonOffsetFactor: 4, polygonOffsetUnits: 4 }));
    m.rotateX(-Math.PI / 2); m.position.set((ax + bx) / 2, -0.4, -(ay + by) / 2); m.renderOrder = -1; m.userData.z = z; m.userData.ter = ter.ver;
    // arazide gölge karoya düşer: aynı ağ üzerinde yalnızca gölgeyi çizen saydam katman (karo rengi değişmez)
    if (ter.on) { const sh = new THREE.Mesh(pg, SHADOW_MAT); sh.receiveShadow = true; sh.renderOrder = 0; sh.userData.shadowOf = true; m.add(sh); }
    if (geo.base === 'yok') { m.material.color.set(0xdcdcd8); m.material.opacity = 1; tileMeshes.set(key, m); tileGroup.add(m); continue; }
    texLoader.load(ESRI3 + svc + '/MapServer/tile/' + z + '/' + y + '/' + x, (tex) => { tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; m.material.map = tex; m.material.opacity = 1; m.material.needsUpdate = true; render(); });
    tileMeshes.set(key, m); tileGroup.add(m);
  }
  tileMeshes.forEach((m, key) => { if (!keep.has(key)) { tileGroup.remove(m); m.geometry.dispose(); if (m.material.map) m.material.map.dispose(); m.material.dispose(); tileMeshes.delete(key); } });
  // gölge kamerası görüşü izler
  if (streamMode && sun) { const e = Math.min(1500, R); sun.target.position.set(vi.x, 0, -vi.y); const sc = sun.shadow.camera; sc.left = -e; sc.right = e; sc.top = e; sc.bottom = -e; sc.far = e * 6; sc.updateProjectionMatrix(); setSunDir(); }
  render();
}

/* ---------------- 3B düzenleme yardımcıları ---------------- */
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
function setRay(cx, cy) { const r = renderer.domElement.getBoundingClientRect(); ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1); ray.setFromCamera(ndc, camera); return r; }
/** imlecin altındaki zemin noktası (bağlam metresi [x, y]) */
export function groundAt(cx, cy, h = 0) {
  if (!renderer) return null;
  setRay(cx, cy);
  if (ter.on && tileGroup && tileGroup.children.length) { const hit = ray.intersectObjects(tileGroup.children, false)[0]; if (hit) return [hit.point.x, -hit.point.z]; }
  const pt = new THREE.Vector3();
  if (!ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -h), pt)) return null;
  return [pt.x, -pt.z];
}
/** düşey düzlemde (anchor noktasından geçen, kameraya bakan) imlecin yüksekliği */
export function heightAt(cx, cy, anchor) {
  setRay(cx, cy);
  const n = new THREE.Vector3().subVectors(camera.position, new THREE.Vector3(anchor[0], 0, -anchor[1])); n.y = 0;
  if (n.lengthSq() < 1e-6) return null;
  n.normalize();
  const pl = new THREE.Plane().setFromNormalAndCoplanarPoint(n, new THREE.Vector3(anchor[0], 0, -anchor[1])), pt = new THREE.Vector3();
  return ray.ray.intersectPlane(pl, pt) ? pt.y : null;
}
/** imlecin altındaki tasarım nesnesi kimliği */
export function pickDesign(cx, cy) {
  if (!dsnGroup) return null;
  setRay(cx, cy);
  ray.params.Line.threshold = Math.max(1, viewInfo().d / 300);
  const hit = ray.intersectObjects(dsnGroup.children.concat(liveGroup ? liveGroup.children : []), false).sort((a, b) => a.distance - b.distance).find(h => h.object.userData.id);
  return hit ? { id: hit.object.userData.id, point: [hit.point.x, -hit.point.z, hit.point.y] } : null;
}
let handleGroup = null, draftObj = null;
/** tutamaçlar: [{ key, pos: [x, y, z], kind }] (bağlam metresi) */
export function setHandles(list) {
  if (!scene) return;
  if (handleGroup) { disposeGroup(handleGroup); handleGroup = null; }
  if (!list || !list.length) { render(); return; }
  handleGroup = new THREE.Group(); handleGroup.name = 'Tutamaclar';
  const col = { vtx: 0xffffff, edge: 0xdfe7fb, rot: 0x2f62d9, height: 0x17181b, w: 0xffffff, sp: 0xffffff, move: 0x2f62d9, sc: 0x2f62d9 };
  list.forEach(h => {
    const geo2 = h.kind === 'height' ? new THREE.ConeGeometry(0.9, 2.2, 16) : h.kind === 'edge' ? new THREE.BoxGeometry(1.3, 1.3, 1.3) : h.kind === 'sc' ? new THREE.BoxGeometry(1.1, 1.1, 1.1) : h.kind === 'rot' ? new THREE.TorusGeometry(0.9, 0.28, 8, 24) : new THREE.SphereGeometry(0.75, 16, 12);
    const m = new THREE.Mesh(geo2, new THREE.MeshBasicMaterial({ color: col[h.kind] || 0xffffff, depthTest: false, transparent: true, opacity: 0.95 }));
    const rim = new THREE.Mesh(geo2, new THREE.MeshBasicMaterial({ color: 0x2f62d9, depthTest: false, wireframe: true, transparent: true, opacity: 0.8 }));
    m.add(rim);
    if (h.kind === 'rot') m.rotation.x = Math.PI / 2;
    m.position.set(h.pos[0], (h.pos[2] || 0.6) + (h.abs ? 0 : tz(h.pos[0], h.pos[1])), -h.pos[1]);
    m.renderOrder = 999; rim.renderOrder = 1000;
    m.userData.hk = h.key; m.userData.sz = h.kind === 'height' ? 1.3 : 1;
    handleGroup.add(m);
  });
  scene.add(handleGroup);
  render();
}
export function pickHandle(cx, cy) {
  if (!handleGroup) return null;
  setRay(cx, cy);
  const hit = ray.intersectObjects(handleGroup.children, true)[0];
  if (hit) { let o = hit.object; while (o && !o.userData.hk) o = o.parent; if (o) return o.userData.hk; }
  // ışın değmediyse ekranda en yakın tutamaç (18 px içinde): uzaktan da rahat tutulur
  const r = renderer.domElement.getBoundingClientRect();
  let best = null;
  handleGroup.children.forEach(m => {
    if (!m.userData.hk) return;
    const v = m.getWorldPosition(_v3).project(camera);
    if (v.z > 1) return;
    const d = Math.hypot(r.left + (v.x + 1) / 2 * r.width - cx, r.top + (1 - v.y) / 2 * r.height - cy);
    if (d <= 18 && (!best || d < best.d)) best = { d: d, k: m.userData.hk };
  });
  return best ? best.k : null;
}
/** çizim taslağı: noktalar (bağlam metresi), kapalı mı */
export function setDraft(pts, closed) {
  if (draftObj) { disposeGroup(draftObj); draftObj = null; }
  if (pts && pts.length) {
    draftObj = new THREE.Group();
    if (pts.length >= 2) { const l = lineObj(pts, 0.5, 0x2f62d9, !!closed, false); l.material.depthTest = false; l.renderOrder = 998; draftObj.add(l); }
    pts.forEach((q, i) => { const m = new THREE.Mesh(new THREE.SphereGeometry(i === 0 ? 0.9 : 0.6, 12, 10), new THREE.MeshBasicMaterial({ color: i === 0 ? 0x2f62d9 : 0xffffff, depthTest: false })); m.position.set(q[0], 0.6 + tz(q[0], q[1]), -q[1]); m.renderOrder = 999; m.userData.hk = 'draft'; m.userData.sz = 1; draftObj.add(m); });
    scene.add(draftObj);
    void 0; // ölçek render() içinde (ekranda sabit boyut)
  }
  render();
}
export function setControlsEnabled(on) { if (controls) controls.enabled = !!on; }
/** bağlam metresindeki 3B noktanın kapsayıcı içindeki ekran konumu */
export function project(x, y, z) {
  const v = new THREE.Vector3(x, (z || 0) + tz(x, y), -y).project(camera), r = renderer.domElement.getBoundingClientRect();
  return [(v.x + 1) / 2 * r.width, (1 - v.y) / 2 * r.height, v.z < 1];
}
/** kamerayı bir noktaya (bağlam metresi) taşı */
export function lookAt(x, y, dist) {
  const off = new THREE.Vector3().subVectors(camera.position, controls.target);
  if (dist) off.setLength(dist);
  controls.target.set(x, 0, -y); camera.position.copy(controls.target).add(off);
  controls.update(); render(); viewChanged();
}

/** güneşi tarih / saate göre konumla (yükseklik ve azimut derece; azimut kuzeyden saat yönünde) */
let sunAA = null;
function setSunDir() {
  if (!sun || !sunAA) return;
  const a = Math.max(-5, sunAA[0]) * Math.PI / 180, z = sunAA[1] * Math.PI / 180, d = size * 1.5, t = sun.target.position;
  sun.position.set(t.x + Math.sin(z) * Math.cos(a) * d, Math.max(0.02, Math.sin(a)) * d, t.z - Math.cos(z) * Math.cos(a) * d);
  sun.intensity = sunAA[0] > 0 ? 2.1 : 0.15;
}
export function setSun(alt, az) {
  if (!sun) return;
  sunAA = [alt, az];
  setSunDir();
  render();
}
/** simülasyon sonucu: zemin ısı haritası (görsel) ve cephe noktaları (renkli küçük kutular). shift: tasarım → bağlam kayması */
export function setSim(res, shift, colorOf) {
  disposeGroup(simGroup); simGroup = null;
  if (!res || !model) { render(); return; }
  simGroup = new THREE.Group(); simGroup.name = 'Simulasyon';
  const sx = shift ? shift[0] : 0, sy = shift ? shift[1] : 0;
  if (res.img && res.grid) {
    const g = res.grid, w = g.nx * g.cell, h = g.ny * g.cell;
    const tex = new THREE.TextureLoader().load(res.img, () => render());
    tex.colorSpace = THREE.SRGBColorSpace; tex.magFilter = THREE.NearestFilter;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -10, polygonOffsetUnits: -10 }));
    m.rotateX(-Math.PI / 2);
    m.position.set(g.x0 + sx + w / 2, 0.25 + tz(g.x0 + sx + w / 2, g.y0 + sy + h / 2), -(g.y0 + sy + h / 2));
    simGroup.add(m);
  }
  if (res.fac && res.fac.length) {
    const geo = new THREE.BoxGeometry(1.4, 1.4, 1.4);
    const im = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color: 0xffffff }), res.fac.length);
    const M = new THREE.Matrix4(), C = new THREE.Color();
    res.fac.forEach((f, i) => { M.makeTranslation(f.x + sx, f.z + tz(f.x + sx, f.y + sy), -(f.y + sy)); im.setMatrixAt(i, M); im.setColorAt(i, C.set(colorOf ? colorOf(f.v) : '#ffffff')); });
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    simGroup.add(im);
  }
  model.add(simGroup);
  render();
}
/** test ve hata ayıklama: sahne özeti */
export function sceneInfo() {
  let shadowLayers = 0;
  if (tileGroup) tileGroup.children.forEach(m => m.children.forEach(c => { if (c.userData.shadowOf) shadowLayers++; }));
  return { tiles: tileMeshes.size, shadowLayers: shadowLayers, terrain: ter.on && ter.z0 != null, sun: sunAA, shadowMap: !!(renderer && renderer.shadowMap.enabled), sunCast: !!(sun && sun.castShadow), sunI: sun ? sun.intensity : 0 };
}
