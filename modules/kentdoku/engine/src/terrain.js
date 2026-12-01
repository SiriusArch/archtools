// archtools · Kent Dokusu - arazi (yükseklik) verisi
// Kaynak: Mapzen / Tilezen "Terrarium" yükseklik karoları (AWS Open Data, anahtar gerekmez):
//   https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{z}/{x}/{y}.png
// Kodlama: yükseklik (m) = R × 256 + G + B / 256 − 32768. Kaynaklar SRTM, GMTED, ETOPO1 vb. (z14 ≈ 7 m/piksel, 41° enlemde).
// Denizde batimetri vardır; kara modeli için −1 m'nin altı −1 m'ye kırpılır.

const URL0 = 'https://elevation-tiles-prod.s3.amazonaws.com/terrarium/';
const ZOOMS = [14, 12, 10];
const MAX_TILES = 220;
const cache = new Map(); // 'z/x/y' → { data: Float32Array(65536) | null, p: Promise }

const lon2t = (lon, z) => (lon + 180) / 360 * 2 ** z;
const lat2t = (lat, z) => { const r = lat * Math.PI / 180; return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * 2 ** z; };

async function decode(blob) {
  const bmp = await createImageBitmap(blob);
  const cv = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(256, 256) : Object.assign(document.createElement('canvas'), { width: 256, height: 256 });
  const cx = cv.getContext('2d', { willReadFrequently: true });
  cx.drawImage(bmp, 0, 0);
  const px = cx.getImageData(0, 0, 256, 256).data, out = new Float32Array(65536);
  for (let i = 0; i < 65536; i++) out[i] = Math.max(-1, px[i * 4] * 256 + px[i * 4 + 1] + px[i * 4 + 2] / 256 - 32768);
  if (bmp.close) bmp.close();
  return out;
}
function load(z, x, y) {
  const n = 2 ** z; x = ((x % n) + n) % n;
  if (y < 0 || y >= n) return Promise.resolve(null);
  const key = z + '/' + x + '/' + y;
  let e = cache.get(key);
  if (e) { cache.delete(key); cache.set(key, e); return e.p; }
  e = { data: null };
  e.p = fetch(URL0 + key + '.png', { mode: 'cors', referrerPolicy: 'no-referrer' })
    .then(r => { if (!r.ok) throw new Error('yükseklik karosu ' + r.status); return r.blob(); })
    .then(decode).then(d => { e.data = d; return d; })
    .catch(() => { cache.delete(key); return null; });
  cache.set(key, e);
  while (cache.size > MAX_TILES) cache.delete(cache.keys().next().value);
  return e.p;
}

/** kutudaki karoları indir (en çok 48 karo; fazlasında daha kaba düzey). Dönen: kullanılan düzey */
export async function ensure(west, south, east, north, zoom = 14) {
  let z = zoom;
  for (;;) {
    const x0 = Math.floor(lon2t(west, z)), x1 = Math.floor(lon2t(east, z)), y0 = Math.floor(lat2t(north, z)), y1 = Math.floor(lat2t(south, z));
    if ((x1 - x0 + 1) * (y1 - y0 + 1) <= 48 || z <= 8) {
      const jobs = [];
      for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) jobs.push(load(z, x, y));
      await Promise.all(jobs);
      return z;
    }
    z -= 2;
  }
}
/** hazır bekleyen (yüklenmiş) karolardan çift doğrusal örnekleme; yoksa null */
export function sample(lat, lon) {
  for (const z of ZOOMS) {
    const tx = lon2t(lon, z), ty = lat2t(lat, z), x = Math.floor(tx), y = Math.floor(ty);
    const e = cache.get(z + '/' + (((x % 2 ** z) + 2 ** z) % 2 ** z) + '/' + y);
    if (!e || !e.data) continue;
    const fx = (tx - x) * 256 - 0.5, fy = (ty - y) * 256 - 0.5;
    const i = Math.max(0, Math.min(255, Math.floor(fx))), j = Math.max(0, Math.min(255, Math.floor(fy)));
    const i1 = Math.min(255, i + 1), j1 = Math.min(255, j + 1), u = Math.max(0, Math.min(1, fx - i)), v = Math.max(0, Math.min(1, fy - j)), d = e.data;
    return (d[j * 256 + i] * (1 - u) + d[j * 256 + i1] * u) * (1 - v) + (d[j1 * 256 + i] * (1 - u) + d[j1 * 256 + i1] * u) * v;
  }
  return null;
}
export const has = (lat, lon) => sample(lat, lon) != null;
export const SOURCE = 'Mapzen Terrarium (AWS Open Data: SRTM, GMTED2010, ETOPO1, ulusal yükseklik modelleri)';
