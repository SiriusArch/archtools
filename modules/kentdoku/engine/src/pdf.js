// archtools · Kent Dokusu - PDF'i referans görsele çevirme (pdf.js, kendi sunucumuzdan; eval kapalı)
// Worker dosyası build.mjs tarafından dist'e içerik özetli adla kopyalanır (__PDFW__).
/* global __PDFW__ */
let lib = null;
async function pdfjs() {
  if (!lib) {
    lib = await import('pdfjs-dist/build/pdf.mjs');
    lib.GlobalWorkerOptions.workerSrc = new URL('./' + __PDFW__, import.meta.url).href;
  }
  return lib;
}
/** PDF'in sayfa sayısı ve her sayfanın boyutu (mm) */
export async function info(buf) {
  const P = await pdfjs();
  const doc = await P.getDocument({ data: new Uint8Array(buf.slice(0)), isEvalSupported: false }).promise;
  const pages = [];
  for (let i = 1; i <= Math.min(doc.numPages, 50); i++) { const v = (await doc.getPage(i)).getViewport({ scale: 1 }); pages.push({ w: v.width * 25.4 / 72, h: v.height * 25.4 / 72 }); }
  await doc.destroy();
  return { pages: pages, count: doc.numPages };
}
/** sayfayı görsele çevir: en uzun kenar en çok maxPx. Dönen: { src (PNG data URL), w, h (px), mmW, mmH } */
export async function render(buf, page = 1, maxPx = 3000) {
  const P = await pdfjs();
  const doc = await P.getDocument({ data: new Uint8Array(buf.slice(0)), isEvalSupported: false }).promise;
  const pg = await doc.getPage(Math.max(1, Math.min(doc.numPages, page)));
  const v1 = pg.getViewport({ scale: 1 }), sc = Math.min(6, maxPx / Math.max(v1.width, v1.height)), v = pg.getViewport({ scale: sc });
  const cv = document.createElement('canvas'); cv.width = Math.round(v.width); cv.height = Math.round(v.height);
  const cx = cv.getContext('2d'); cx.fillStyle = '#FFFFFF'; cx.fillRect(0, 0, cv.width, cv.height);
  await pg.render({ canvasContext: cx, viewport: v }).promise;
  const out = { src: cv.toDataURL('image/png'), w: cv.width, h: cv.height, mmW: v1.width * 25.4 / 72, mmH: v1.height * 25.4 / 72 };
  await doc.destroy();
  return out;
}
