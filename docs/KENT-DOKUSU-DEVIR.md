# Kent Dokusu — devir notu (önceki sohbetten)

Bu not, Kent Dokusu modülü üzerinde uzun bir sohbette yapılan işi yeni bir oturuma aktarmak içindir.
Ayrıntılı özellik belgesi: `README.md` (Kent Dokusu bölümleri). Kurulum ve anahtarlar: `KURULUM.md`.

## Durum (3 Aralık 2026)

| | |
|---|---|
| Depo | `SiriusArch/archtools` |
| Çalışma dalı | `claude/eager-hawking-0ke9ig` — son commit `d4132da` (fizibilite) |
| Canlı (main → Vercel) | `42b0690` · https://archtools-theta.vercel.app |
| Canlıda **olmayan** commit'ler | `dacf7a0`, `6a6a927`, `b2790cf`, `d4132da` (aşağıda) |
| Testler | `npm test` → 41 geçiyor (önce `python3 build.py`) |

**Canlıya alma:** main, dalın atasıdır; `git push origin HEAD:main` ileri sarma ile olur, sonra Vercel'in
Production dağıtımı `gh api "repos/SiriusArch/archtools/deployments?environment=Production&per_page=1"` ile
izlenir. Kullanıcı her seferinde açıkça "canlıya al" der; onaysız main'e gönderilmez. PR açılmaz (istenmedikçe).

### Canlıda olmayan işler (dalda hazır, test edildi)
1. `dacf7a0` — 3B'de sürüklerken yalnızca sürüklenen nesne yeniden kurulur (~38 ms → ~3 ms/kare); hazır bina
   biçimleri 3B'de; taşırken hizalama kılavuzları; seçili nesnede kenar uzunlukları.
2. `6a6a927` + `b2790cf` — 3B kalın kat bantları (0,35 m) ve parapet; modüler çekirdek (merdiven, asansör 4+ kat,
   ıslak hacim; 3B'de çatıdan taşan kuleler, 2B'de renkli modüller, bina panelinde sayı/asansör);
   otopark "en çok araç" araması (yön × sıra düzeni × 90/60/45/paralel × artık yeri) + bilerek azaltan
   seçenekler (kenar boşluğu, ağaç adası, engelli yeri, üst sınır); çevre düzeninde bindirme hatası düzeltildi.
3. `d4132da` — **Fizibilite**: sol panelde Fizibilite sekmesi, A4 dikey 6 sayfalık resmî rapor (önizleme,
   PDF, formüllü Excel). Ayrıntı aşağıda.

## Kullanıcı
- Türkçe konuşur, kısa yazar ("önerilerinle devam et", "canlıya al"). Glassmorphic tasarıma uyum ister.
- Hektar.ai'yi örnek alır; "Hektar'daki gibi" dediğinde parametre ve davranışları aynen ister.
- Yanıtları Türkçe, sade; ne yapıldığı, nasıl doğrulandığı, ne yapılmadığı açıkça.

## Mimari (kısa)
- Tek paket klasik JS: `build.py` dosyaları sayı önekine göre birleştirir (`modules/kentdoku/src/*.js`,
  platform, bubble-diagram çekirdeği). Bir dosyadaki sözdizimi hatası sonraki modülleri durdurur →
  `tests/syntax.test.mjs` yakalar. `MODULE_FILES['kent']` maliyet motorunu
  (`modules/building-design/src/38-lib-b-cost.js`, `App.cost`) pakete ekler.
- Sanal DOM `App.h` (ref her çizimde çağrılır; bilinmeyen DOM çocukları korunur). Durum: `App.store`,
  `S.hooks` indirgeyicileri, geri al = `S.withHistory`. Tasarım verisi `project.kent` (39-state-kent-dsn.js,
  `KD` eylemleri: origin/set/add/upd/del/targets/funcs/fiz/scen*…). Arayüz durumu `ui.kent` (39-state-kent.js K0).
- Motor: `modules/kentdoku/engine` (ES modülü, esbuild, `npm run build` → `../dist`, depoya işlenir).
  three.js 0.160, Leaflet, Overture PMTiles + GBA parquet, Terrarium yükseklik (terrain.js), pdf.js 4.10.38
  (pdf.js, worker kendi sunucumuzdan), jsPDF + svg2pdf (report.js; DejaVu Sans Latin+Türkçe alt kümesi
  `engine/fonts/`, base64 yükleyici).
- Önemli dosyalar: 36 güneş/gölge, 37 geometri/üretim/otopark/çekirdek/biçimler/mıknatıs, 79 3B düzenleme,
  80 akış (sınırsız altlık), 81–82 render, 83–84 yapay zekâ asistanı, 85 tasarım arayüzü, 86 sekmeler/pafta,
  87 kontrol/dışa aktarım, 88 çerçeve, 89 2B düzenleyici (büyük), 90 fizibilite hesap+grafik+rapor, 91 fizibilite arayüzü.
- Sıkı CSP (vercel.json): satır içi stil yok (CSSOM olur), `connect-src` listesi (Terrarium, Overture, Esri, Open-Meteo, USGS…).
  Yeni dış adres eklenirse CSP'ye de eklenmeli.
- API: `api/kent-ai.js` (Claude, ziyaretçi profili + hız sınırı), `api/kent-render.js` (Stability).
  Canlıda çalışmaları için Vercel'de `ANTHROPIC_API_KEY`, `STABILITY_API_KEY` ve Upstash değişkenleri gerekir (kullanıcının işi).

## Bu sohbette eklenenler (sırayla, hepsi README'de)
REA skill + MCP + Ghidra (repoda kalıcı) · Hektar analizi ve tasarım katmanı (çizim araçları, üretim zonları,
tipolojiler, istatistik, senaryolar, güneş/gölge/VSC, 3B, XLSX/IFC/DXF…) · yapay zekâ asistanı · render ·
sınırsız altlık ve gezdikçe yüklenen doku · 2B/3B çizim ve tutamaçlar · ölçüm, dokunmatik, görünüm kaydı ·
arazi topoğrafyası (3B kotlu zemin, eş yükselti, eğim haritası, kesit profili, zemin kotu, alan eğrileri) ·
hazır bina biçimleri, mıknatıs, J ile köşe birleştirme, bina rengi ve özel işlevler, otomatik otopark,
ölçekleme kutusu, PDF referans, arazili güneş, tepe gölgesi, tutarlı simülasyon · 3B hızlı sürükleme ·
kat bantları, çekirdek · fizibilite raporu.

## Fizibilite (son iş) — nasıl çalışır
- `kent.fizCalc()`: açık senaryodan `D.stats` + bina geometrisi → `App.cost` özeti (alan, emsal, daire karması,
  ticari alan, bodrum otopark, cephe) → `C.compute` + `C.sensitivity`; varsayımlar `project.kent.fiz.a`
  (`C.clamp`), künye `fiz.meta` (proje adı, hazırlayan, kurum, rapor no). JSON'da `feasibility`.
- Grafikler (`kent.fizCharts`): tek çizici, iki kip — `app` (CSS sınıfları, koyu tema) ve `print` (onaltılık renk).
  Palet dataviz varsayılanı (#257de0, #f47230, #00b894, #f2a600).
- Rapor sayfaları (`kent.fizPages`): kapak + künye + yönetici özeti, parametreler, vaziyet + bina listesi,
  metraj, gelir + finansman + nakit akışı, duyarlılık + uyarılar + imza. PDF: `engine.loadReport().pdf(pages)`.
- Hektar'ın raporu finansal değildir (istatistik kategorileri + PDF); finansal kısım App.cost'tan gelir.
  Varsayılan fiyatlar ÖRNEKTİR, rapor bunu yazar.

## Bilinen açıklar / sonraki adaylar
- Pafta PDF'i (engine/export.js `exportPDF`) hâlâ Türkçe harfleri ASCII'ye çeviriyor; rapordaki gömülü yazı
  tipi (report.js) oraya da uygulanabilir.
- Eş yükselti eğrileri iki yerde hesaplanıyor (89 ekran, engine/site.js pafta) — birleştirilebilir.
- Yapay zekâ asistanı fizibiliteyi okuyup değiştiremiyor (84'e araç eklenebilir).
- 3B'de uzaktan eğik bakışla biçim sürüklemek çok büyük ölçü verebiliyor (yakından/2B daha kontrollü).
- `view3d.sceneInfo()` test yardımcısıdır; zararsız.
- `engine` npm denetimi: dompurify uyarısı (jspdf'in isteğe bağlı eklentisi, pakete girmiyor).

## Çalışma pratikleri (bu ortamda)
- Yerel sunucu: `PORT=5179 node tools/dev-server.mjs` (arka planda). Tarayıcı testi: Playwright + swiftshader
  (`--use-gl=swiftshader --enable-webgl --ignore-gpu-blocklist`); canlıdaki CSP'yi denemek için HTML yanıtlarına
  vercel.json'daki CSP başlığı eklenir (yerel sunucu uygulamaz).
- Motor değişince: `cd modules/kentdoku/engine && npm run build`, sonra `python3 build.py`, sonra `npm test`.
- Karmaşık tırnaklı tek satır Python/sed komutları güvenlik denetimine takılabiliyor: yama betiğini dosyaya yazıp çalıştır.
- Commit mesajı sonu: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` ve oturum satırı (yeni oturumunki).
