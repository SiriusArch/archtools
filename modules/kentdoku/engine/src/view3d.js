// Kentdoku - 3B bağlam modeli (three.js)
// Model birimi metredir. x doğu, y yukarı, z güney.

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { OBJExporter } from 'three/addons/exporters/OBJExporter.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { STYLES, ROAD_W, PATH_CLASSES } from './styles.js';

let renderer, scene, persp, ortho, camera, controls, container, model, sun, size = 1000, isOrtho = false, ro;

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
export function render() { if (renderer && camera) renderer.render(scene, camera); }

export function build(data, styleKey, skip) {
  const st = STYLES[styleKey] || STYLES.klasik;
  if (model) {
    scene.remove(model);
    model.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
  }
  model = new THREE.Group();
  model.name = 'Kentdoku';
  const { w, h } = data.meta;
  size = Math.max(w, h);
  scene.background = null;

  // serbest biçimli alan (meta.poly, yerel metre): zemin çokgen olarak yükseltilir; yoksa dikdörtgen kutu
  const polyGround = data.meta.poly && mesh(extrude([[data.meta.poly.concat([data.meta.poly[0]])]], 3), st.bg, 'Zemin');
  const ground = polyGround || new THREE.Mesh(new THREE.BoxGeometry(w, 3, h), new THREE.MeshStandardMaterial({ color: st.bg, roughness: 1 }));
  ground.position.y = polyGround ? -3 : -1.5; ground.name = 'Zemin'; ground.receiveShadow = true;
  model.add(ground);

  const add = m => m && model.add(m);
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
}

export function exportOBJ() {
  return new OBJExporter().parse(model);
}
export function exportGLB() {
  return new Promise((res, rej) => new GLTFExporter().parse(model, r => res(r), e => rej(e), { binary: true }));
}
/** 3B baskı için: yalnızca zemin ve binalar, ikili STL (birim metre) */
export async function exportSTL() {
  const { STLExporter } = await import('three/addons/exporters/STLExporter.js');
  const g = new THREE.Group();
  for (const o of model.children) if (o.name === 'Zemin' || o.name === 'Binalar') g.add(o.clone());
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
  const v = pts.map(q => new THREE.Vector3(q[0], y, -q[1]));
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
function mat(color, o = {}) {
  return new THREE.MeshStandardMaterial(Object.assign({ color, roughness: 0.85, metalness: 0, side: THREE.DoubleSide }, o));
}
export function buildDesign(p) {
  if (!model) return;
  disposeGroup(dsnGroup);
  dsnGroup = new THREE.Group();
  dsnGroup.name = 'Tasarim';
  const objs = (p && p.objs) || [];
  const flatMesh = (rings, y, color, name, off) => {
    const geos = [];
    for (const r of rings) { try { const s = new THREE.Shape(r.pts.map(q => new THREE.Vector2(q[0], q[1]))); (r.holes || []).forEach(hh => s.holes.push(new THREE.Path(hh.map(q => new THREE.Vector2(q[0], q[1]))))); const g = new THREE.ShapeGeometry(s); g.rotateX(-Math.PI / 2); g.translate(0, y, 0); geos.push(g); } catch (e) { /* atla */ } }
    if (!geos.length) return;
    const g = geos.length === 1 ? geos[0] : mergeGeometries(geos.map(x => (x.index ? x.toNonIndexed() : x)), false);
    const m = new THREE.Mesh(g, mat(color, { polygonOffset: true, polygonOffsetFactor: off || -6, polygonOffsetUnits: off || -6 }));
    m.name = name; m.receiveShadow = true;
    dsnGroup.add(m);
  };
  // zemin nesneleri
  flatMesh(objs.filter(o => o.t === 'park'), 0.14, '#A9CB92', 'Tasarim_Park', -7);
  flatMesh(objs.filter(o => o.t === 'parking'), 0.13, '#C9C9C6', 'Tasarim_Otopark', -6);
  flatMesh(objs.filter(o => o.t === 'zone'), 0.1, '#F2E2B5', 'Tasarim_Zon', -5);
  const rd = objs.filter(o => o.t === 'road').map(o => ({ coords: o.pts, width: o.width || 7 }));
  const rg = ribbon(rd, 0.16);
  if (rg) { const m = new THREE.Mesh(rg, mat('#9A9A97', { polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -8 })); m.name = 'Tasarim_Yol'; m.receiveShadow = true; dsnGroup.add(m); }
  // park yeri çizgileri
  const spotPts = [];
  objs.filter(o => o.t === 'parking').forEach(o => (p.parkSpots ? p.parkSpots(o) : []).forEach(q => { for (let i = 0; i < q.length; i++) { const a = q[i], b = q[(i + 1) % q.length]; spotPts.push(new THREE.Vector3(a[0], 0.2, -a[1]), new THREE.Vector3(b[0], 0.2, -b[1])); } }));
  if (spotPts.length) { const l = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(spotPts), new THREE.LineBasicMaterial({ color: 0xffffff })); l.name = 'Tasarim_ParkYeri'; dsnGroup.add(l); }
  // binalar: renk gruplarına göre birleştirilir
  const byCol = new Map(), roofs = [], floorLines = [];
  objs.filter(o => o.t === 'bld').forEach(o => {
    const f = Math.max(1, o.floors || 1), gh = o.gh || 4.5, fh = o.fh || 3.1;
    const wallH = gh + (f - 1) * fh;
    const mp = [[o.pts.concat([o.pts[0]])].concat((o.holes || []).map(hh => hh.concat([hh[0]])))];
    const col = p.colorOf ? p.colorOf(o) : '#E9C46A';
    const geos = extrude(mp, wallH);
    if (!byCol.has(col)) byCol.set(col, []);
    byCol.get(col).push(...geos);
    if (o.roof && o.roof !== 'flat') roofs.push({ g: roofGeo(o, wallH), col });
    if (o.lvl !== 'volume' && o.lvl !== 'context') for (let k = 1; k < f; k++) { const z = gh + (k - 1) * fh; for (let i = 0; i < o.pts.length; i++) { const a = o.pts[i], b = o.pts[(i + 1) % o.pts.length]; floorLines.push(new THREE.Vector3(a[0], z, -a[1]), new THREE.Vector3(b[0], z, -b[1])); } }
  });
  byCol.forEach((geos, col) => {
    if (!geos.length) return;
    const g = geos.length === 1 ? geos[0] : mergeGeometries(geos.map(x => (x.index ? x.toNonIndexed() : x)), false);
    const m = new THREE.Mesh(g, mat(col, { side: THREE.FrontSide }));
    m.name = 'Tasarim_Binalar'; m.castShadow = true; m.receiveShadow = true;
    dsnGroup.add(m);
  });
  roofs.forEach(r => { const m = new THREE.Mesh(r.g, mat(r.col)); m.name = 'Tasarim_Cati'; m.castShadow = true; m.receiveShadow = true; dsnGroup.add(m); });
  if (floorLines.length) { const l = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(floorLines), new THREE.LineBasicMaterial({ color: 0x17181b, transparent: true, opacity: 0.35 })); l.name = 'Tasarim_KatCizgileri'; dsnGroup.add(l); }
  // ağaçlar (örnekli)
  const trees = [];
  objs.forEach(o => { if (o.t === 'tree') trees.push([o.pts[0][0], o.pts[0][1], o.h || 8]); if (o.t === 'treeline') (p.treePts ? p.treePts(o) : []).forEach(q => trees.push([q[0], q[1], o.h || 8])); });
  if (trees.length) {
    const crown = new THREE.IcosahedronGeometry(1, 1), trunk = new THREE.CylinderGeometry(0.12, 0.18, 1, 6);
    const ic = new THREE.InstancedMesh(crown, mat('#6E9B5A', { side: THREE.FrontSide, flatShading: true }), trees.length);
    const it = new THREE.InstancedMesh(trunk, mat('#7A5C44', { side: THREE.FrontSide }), trees.length);
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), T = new THREE.Vector3();
    trees.forEach((t, i) => {
      const h = t[2], r = h * 0.32;
      M.compose(T.set(t[0], h - r, -t[1]), Q, S.set(r, r * 1.05, r)); ic.setMatrixAt(i, M);
      M.compose(T.set(t[0], (h - r) / 2, -t[1]), Q, S.set(1, h - r, 1)); it.setMatrixAt(i, M);
    });
    ic.castShadow = it.castShadow = true; ic.name = 'Tasarim_Agac_Tac'; it.name = 'Tasarim_Agac_Govde';
    dsnGroup.add(ic, it);
  }
  // sınır ve zonlar
  objs.filter(o => o.t === 'site').forEach(o => { const l = lineObj(o.pts, 0.6, 0x17181b, true, true); l.name = 'Tasarim_Sinir'; dsnGroup.add(l); });
  objs.filter(o => o.t === 'stat').forEach(o => { const l = lineObj(o.pts, 0.5, 0x2f62d9, true, true); l.name = 'Tasarim_IstatistikZonu'; dsnGroup.add(l); });
  model.add(dsnGroup);
  render();
}
/** güneşi tarih / saate göre konumla (yükseklik ve azimut derece; azimut kuzeyden saat yönünde) */
export function setSun(alt, az) {
  if (!sun) return;
  const a = Math.max(-5, alt) * Math.PI / 180, z = az * Math.PI / 180, d = size * 1.5;
  sun.position.set(Math.sin(z) * Math.cos(a) * d, Math.max(0.02, Math.sin(a)) * d, -Math.cos(z) * Math.cos(a) * d);
  sun.intensity = alt > 0 ? 2.1 : 0.15;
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
    m.position.set(g.x0 + sx + w / 2, 0.25, -(g.y0 + sy + h / 2));
    simGroup.add(m);
  }
  if (res.fac && res.fac.length) {
    const geo = new THREE.BoxGeometry(1.4, 1.4, 1.4);
    const im = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color: 0xffffff }), res.fac.length);
    const M = new THREE.Matrix4(), C = new THREE.Color();
    res.fac.forEach((f, i) => { M.makeTranslation(f.x + sx, f.z, -(f.y + sy)); im.setMatrixAt(i, M); im.setColorAt(i, C.set(colorOf ? colorOf(f.v) : '#ffffff')); });
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    simGroup.add(im);
  }
  model.add(simGroup);
  render();
}
